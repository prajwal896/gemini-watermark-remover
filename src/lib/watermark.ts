export interface WatermarkSettings {
  posX: number;
  posY: number;
  size: number;
  strength: number; // 0..150 (%)
  smoothSeam: boolean;
}

export interface TargetRegion {
  rx: number;
  ry: number;
  rw: number;
  rh: number;
}

export type PreviewMode = 'cleaned' | 'original' | 'split';

export const BASE_SPARKLE_ALPHA = 0.72;

export const DEFAULT_SETTINGS: WatermarkSettings = {
  posX: 24,
  posY: 24,
  size: 48,
  strength: 100,
  smoothSeam: false,
};

function drawSparkleWithControl(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  ctrl: number,
  alpha: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * ctrl, -r * ctrl, r, 0);
  ctx.quadraticCurveTo(r * ctrl, r * ctrl, 0, r);
  ctx.quadraticCurveTo(-r * ctrl, r * ctrl, -r, 0);
  ctx.quadraticCurveTo(-r * ctrl, -r * ctrl, 0, -r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Draws a four-pointed quadratic Bézier sparkle matching the Gemini / Nano Banana corner mark.
 */
export function drawSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  alpha: number,
): void {
  drawSparkleWithControl(ctx, cx, cy, r, 0.14, alpha);
}

/**
 * Generates the built-in 1024×1024 architectural sunset sample with a simulated
 * bottom-right Gemini sparkle watermark for immediate zero-upload testing.
 */
export function generateSampleCanvas(target: HTMLCanvasElement): { width: number; height: number } {
  const w = 1024;
  const h = 1024;
  target.width = w;
  target.height = h;
  const ctx = target.getContext('2d');
  if (!ctx) return { width: w, height: h };

  // Warm architectural sunset gradient backdrop
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#F59E0B');
  grad.addColorStop(0.5, '#C2410C');
  grad.addColorStop(1, '#1E293B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Geometric sun
  ctx.fillStyle = '#FEF3C7';
  ctx.beginPath();
  ctx.arc(w * 0.36, h * 0.34, 150, 0, Math.PI * 2);
  ctx.fill();

  // Midground dune ridge
  ctx.fillStyle = '#7C2D12';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.72);
  ctx.quadraticCurveTo(w * 0.35, h * 0.56, w, h * 0.78);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Foreground dusk ridge
  ctx.fillStyle = '#1E1B18';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.86);
  ctx.quadraticCurveTo(w * 0.6, h * 0.74, w, h * 0.9);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Imprint simulated bottom-right Gemini sparkle watermark
  // Center (976, 976), radius 24 -> fits posX=24, posY=24, size=48
  drawSparkle(ctx, w - 48, h - 48, 24, BASE_SPARKLE_ALPHA);

  return { width: w, height: h };
}

/**
 * Computes the clamped pixel bounding box of the bottom-right sparkle target region.
 */
export function computeTargetRegion(
  imgWidth: number,
  imgHeight: number,
  settings: Pick<WatermarkSettings, 'posX' | 'posY' | 'size'>,
): TargetRegion {
  const rx = Math.max(0, Math.round(imgWidth - settings.posX - settings.size));
  const ry = Math.max(0, Math.round(imgHeight - settings.posY - settings.size));
  const rw = Math.max(0, Math.min(Math.round(settings.size), imgWidth - rx));
  const rh = Math.max(0, Math.min(Math.round(settings.size), imgHeight - ry));
  return { rx, ry, rw, rh };
}

// Reused offscreen mask canvas to minimize GC allocations during slider drags & video frames
let sharedMaskCanvas: HTMLCanvasElement | null = null;

function edt1d(
  f: Float32Array,
  d: Float32Array,
  v: Int32Array,
  z: Float32Array,
  n: number,
): void {
  const INF = 1e9;
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;

  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }

  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

function computeSquaredDistanceField(
  binaryMask: Uint8Array,
  width: number,
  height: number,
): Float32Array {
  const INF = 1e9;
  const count = width * height;
  const distSq = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    distSq[i] = binaryMask[i] ? 0 : INF;
  }

  const maxDim = Math.max(width, height);
  const f = new Float32Array(maxDim);
  const d = new Float32Array(maxDim);
  const v = new Int32Array(maxDim);
  const z = new Float32Array(maxDim + 1);

  // Column pass
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) f[y] = distSq[y * width + x];
    edt1d(f, d, v, z, height);
    for (let y = 0; y < height; y++) distSq[y * width + x] = d[y];
  }

  // Row pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) f[x] = distSq[row + x];
    edt1d(f, d, v, z, width);
    for (let x = 0; x < width; x++) distSq[row + x] = d[x];
  }

  return distSq;
}

/**
 * Removes the bottom-right sparkle watermark directly on a CanvasRenderingContext2D using
 * exact rasterized mask dilation, 100% solid interior replacement, outer-only clean-ring
 * feathering, and SOR Laplace harmonic inpainting.
 *
 * Why there is zero residual edge halo or dark ghost:
 * 1. Rasterizes the exact sparkle curve (slightly fuller control=0.18 to cover Gemini/Veo
 *    shape variance) in the exact Canvas 2D coordinate space (zero 0.5px offset).
 * 2. Computes true Euclidean distance transform (Felzenszwalb-Huttenlocher EDT) from every
 *    anti-aliased sparkle pixel (alpha > 0).
 * 3. Sets mask = 1.0 (100% replacement — zero blend with original watermark pixels!) for
 *    every pixel within `dilatePx` (~25% of radius at default strength, +2px with smoothSeam).
 * 4. Places the Hermite smoothstep feather strictly OUTSIDE `dilatePx`, blending only into
 *    genuinely clean unmasked background pixels.
 * 5. Seeds the hole exclusively from `mask === 0` pixels via 8-ray inverse-distance-squared
 *    interpolation, then solves Laplace harmonic diffusion (SOR omega=1.72) so gradients
 *    continue seamlessly across the healed corner.
 * 6. Enforces the harmonic maximum-principle clamp `[minSurround - 1, maxSurround + 1]`
 *    so the output can never show a dark ghost or bright overshoot.
 */
export function applyWatermarkHealingToContext(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  settings: WatermarkSettings,
): TargetRegion {
  const region = computeTargetRegion(w, h, settings);
  const { rx, ry, rw, rh } = region;
  if (rw <= 0 || rh <= 0 || settings.strength <= 0) return region;

  const localR = Math.min(rw, rh) / 2;
  const strengthFactor = settings.strength / 100;
  const extraPx = settings.smoothSeam ? 2 : 0;

  // True pixel dilation beyond every anti-aliased sparkle edge pixel
  const dilatePx = Math.max(4, Math.round(localR * (0.10 + 0.15 * strengthFactor))) + extraPx;
  const featherPx = Math.max(3, Math.round(localR * 0.14)) + extraPx;
  const outerR = dilatePx + featherPx;

  // Context box padding guarantees a clean outer ring outside both dilation and feather zones
  const pad = Math.max(12, outerR + 6);
  const boxX = Math.max(0, rx - pad);
  const boxY = Math.max(0, ry - pad);
  const boxW = Math.min(w - boxX, rw + pad * 2);
  const boxH = Math.min(h - boxY, rh + pad * 2);

  if (boxW <= 2 || boxH <= 2) return region;

  const imgData = ctx.getImageData(boxX, boxY, boxW, boxH);
  const data = imgData.data;

  const localCx = (rx + rw / 2) - boxX;
  const localCy = (ry + rh / 2) - boxY;

  // Step 1: Rasterize sparkle mask in exact Canvas coordinate space
  if (!sharedMaskCanvas) {
    sharedMaskCanvas = document.createElement('canvas');
  }
  sharedMaskCanvas.width = boxW;
  sharedMaskCanvas.height = boxH;
  const mCtx = sharedMaskCanvas.getContext('2d', { willReadFrequently: true });
  if (!mCtx) return region;

  mCtx.clearRect(0, 0, boxW, boxH);
  // Control 0.18 covers the exact 0.14 sample sparkle plus slightly fuller Gemini/Veo marks
  drawSparkleWithControl(mCtx, localCx, localCy, localR, 0.18, 1.0);
  const maskPixels = mCtx.getImageData(0, 0, boxW, boxH).data;

  const pixelCount = boxW * boxH;
  const rawBinary = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    if (maskPixels[i * 4 + 3] > 0) {
      rawBinary[i] = 1;
    }
  }

  // Step 2: True Euclidean distance transform from all sparkle pixels
  const distSq = computeSquaredDistanceField(rawBinary, boxW, boxH);
  const mask = new Float32Array(pixelCount);
  const isSolid = new Uint8Array(pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    const dist = Math.sqrt(distSq[i]);
    if (dist <= dilatePx) {
      // 100% replacement zone — zero partial blend with watermarked pixels
      mask[i] = 1.0;
      isSolid[i] = 1;
    } else if (dist < outerR) {
      // Feather zone strictly outside the dilated sparkle mask
      const t = (outerR - dist) / featherPx;
      mask[i] = 3 * t * t - 2 * t * t * t;
    } else {
      mask[i] = 0.0;
    }
  }

  // Step 3: Sample baseline strictly from genuinely clean background (mask === 0)
  let minSurroundR = 255;
  let minSurroundG = 255;
  let minSurroundB = 255;
  let maxSurroundR = 0;
  let maxSurroundG = 0;
  let maxSurroundB = 0;
  let sumSurroundR = 0;
  let sumSurroundG = 0;
  let sumSurroundB = 0;
  let countSurround = 0;

  for (let p = 0; p < pixelCount; p++) {
    if (mask[p] === 0) {
      const idx = p * 4;
      const rVal = data[idx];
      const gVal = data[idx + 1];
      const bVal = data[idx + 2];
      if (rVal < minSurroundR) minSurroundR = rVal;
      if (gVal < minSurroundG) minSurroundG = gVal;
      if (bVal < minSurroundB) minSurroundB = bVal;
      if (rVal > maxSurroundR) maxSurroundR = rVal;
      if (gVal > maxSurroundG) maxSurroundG = gVal;
      if (bVal > maxSurroundB) maxSurroundB = bVal;
      sumSurroundR += rVal;
      sumSurroundG += gVal;
      sumSurroundB += bVal;
      countSurround++;
    }
  }

  if (countSurround === 0) return region;

  const avgSurroundR = sumSurroundR / countSurround;
  const avgSurroundG = sumSurroundG / countSurround;
  const avgSurroundB = sumSurroundB / countSurround;

  // Step 4: 8-directional ray-cast seed exclusively from clean background pixels (mask === 0)
  const inpR = new Float32Array(pixelCount);
  const inpG = new Float32Array(pixelCount);
  const inpB = new Float32Array(pixelCount);

  const DIRS = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [1, -1], [-1, 1], [1, 1],
  ];

  for (let y = 0; y < boxH; y++) {
    const rowOffset = y * boxW;
    for (let x = 0; x < boxW; x++) {
      const p = rowOffset + x;
      const idx = p * 4;

      if (mask[p] === 0) {
        inpR[p] = data[idx];
        inpG[p] = data[idx + 1];
        inpB[p] = data[idx + 2];
      } else {
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let sumW = 0;

        for (let d = 0; d < 8; d++) {
          const vx = DIRS[d][0];
          const vy = DIRS[d][1];
          for (let step = 1; ; step++) {
            const nx = x + vx * step;
            const ny = y + vy * step;
            if (nx < 0 || nx >= boxW || ny < 0 || ny >= boxH) break;
            const np = ny * boxW + nx;
            if (mask[np] === 0) {
              const nIdx = np * 4;
              const wVal = 1.0 / (step * step);
              sumR += data[nIdx] * wVal;
              sumG += data[nIdx + 1] * wVal;
              sumB += data[nIdx + 2] * wVal;
              sumW += wVal;
              break;
            }
          }
        }

        if (sumW > 0) {
          inpR[p] = sumR / sumW;
          inpG[p] = sumG / sumW;
          inpB[p] = sumB / sumW;
        } else {
          inpR[p] = avgSurroundR;
          inpG[p] = avgSurroundG;
          inpB[p] = avgSurroundB;
        }
      }
    }
  }

  // Step 5: Successive Over-Relaxation (SOR) Laplace harmonic diffusion (nabla^2 C = 0)
  // Converges rapidly to preserve exact linear and diagonal gradients with zero flat patches
  const omega = 1.72;
  const iterations = settings.smoothSeam ? 50 : 40;

  for (let iter = 0; iter < iterations; iter++) {
    for (let y = 0; y < boxH; y++) {
      const rowOffset = y * boxW;
      const yUp = y > 0 ? y - 1 : 0;
      const yDn = y < boxH - 1 ? y + 1 : boxH - 1;
      for (let x = 0; x < boxW; x++) {
        const p = rowOffset + x;
        if (mask[p] <= 0) continue;

        const xLt = x > 0 ? x - 1 : 0;
        const xRt = x < boxW - 1 ? x + 1 : boxW - 1;
        const pLt = rowOffset + xLt;
        const pRt = rowOffset + xRt;
        const pUp = yUp * boxW + x;
        const pDn = yDn * boxW + x;

        const avgR = 0.25 * (inpR[pLt] + inpR[pRt] + inpR[pUp] + inpR[pDn]);
        const avgG = 0.25 * (inpG[pLt] + inpG[pRt] + inpG[pUp] + inpG[pDn]);
        const avgB = 0.25 * (inpB[pLt] + inpB[pRt] + inpB[pUp] + inpB[pDn]);

        inpR[p] = inpR[p] + omega * (avgR - inpR[p]);
        inpG[p] = inpG[p] + omega * (avgG - inpG[p]);
        inpB[p] = inpB[p] + omega * (avgB - inpB[p]);
      }
    }
  }

  // Step 6: Composite back with 100% solid interior replacement & strict boundary clamp
  const guardMinR = Math.max(0, minSurroundR - 1);
  const guardMinG = Math.max(0, minSurroundG - 1);
  const guardMinB = Math.max(0, minSurroundB - 1);
  const guardMaxR = Math.min(255, maxSurroundR + 1);
  const guardMaxG = Math.min(255, maxSurroundG + 1);
  const guardMaxB = Math.min(255, maxSurroundB + 1);

  for (let p = 0; p < pixelCount; p++) {
    const m = mask[p];
    if (m <= 0) continue;

    const idx = p * 4;
    let resR: number;
    let resG: number;
    let resB: number;

    if (isSolid[p]) {
      // Strictly 100% healed value inside dilated mask — never mixes with watermarked pixel
      resR = inpR[p];
      resG = inpG[p];
      resB = inpB[p];
    } else {
      // Feather strictly in clean outer ring
      resR = (1 - m) * data[idx] + m * inpR[p];
      resG = (1 - m) * data[idx + 1] + m * inpG[p];
      resB = (1 - m) * data[idx + 2] + m * inpB[p];
    }

    if (resR < guardMinR) resR = guardMinR;
    else if (resR > guardMaxR) resR = guardMaxR;

    if (resG < guardMinG) resG = guardMinG;
    else if (resG > guardMaxG) resG = guardMaxG;

    if (resB < guardMinB) resB = guardMinB;
    else if (resB > guardMaxB) resB = guardMaxB;

    data[idx] = clampByte(resR);
    data[idx + 1] = clampByte(resG);
    data[idx + 2] = clampByte(resB);
  }

  ctx.putImageData(imgData, boxX, boxY);
  return region;
}

/**
 * Performs watermark healing on a canvas pair (original -> cleaned).
 */
export function applyWatermarkHealing(
  originalCanvas: HTMLCanvasElement,
  cleanedCanvas: HTMLCanvasElement,
  settings: WatermarkSettings,
): TargetRegion {
  const w = originalCanvas.width;
  const h = originalCanvas.height;
  if (!w || !h) return computeTargetRegion(w, h, settings);

  if (cleanedCanvas.width !== w || cleanedCanvas.height !== h) {
    cleanedCanvas.width = w;
    cleanedCanvas.height = h;
  }

  const cCtx = cleanedCanvas.getContext('2d', { willReadFrequently: true });
  if (!cCtx) return computeTargetRegion(w, h, settings);

  cCtx.clearRect(0, 0, w, h);
  cCtx.drawImage(originalCanvas, 0, 0);

  return applyWatermarkHealingToContext(cCtx, w, h, settings);
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

/**
 * Renders the main preview stage (Cleaned, Original, or Split comparison).
 */
export function renderMainStage(
  mainCanvas: HTMLCanvasElement,
  originalCanvas: HTMLCanvasElement,
  cleanedCanvas: HTMLCanvasElement,
  mode: PreviewMode,
  splitPercent: number,
): void {
  const w = originalCanvas.width;
  const h = originalCanvas.height;
  if (!w || !h) return;

  if (mainCanvas.width !== w || mainCanvas.height !== h) {
    mainCanvas.width = w;
    mainCanvas.height = h;
  }

  const ctx = mainCanvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);

  if (mode === 'original') {
    ctx.drawImage(originalCanvas, 0, 0);
  } else if (mode === 'cleaned') {
    ctx.drawImage(cleanedCanvas, 0, 0);
  } else {
    const splitX = Math.round(w * (splitPercent / 100));
    ctx.drawImage(cleanedCanvas, 0, 0);
    if (splitX > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, h);
      ctx.clip();
      ctx.drawImage(originalCanvas, 0, 0);
      ctx.restore();
    }
  }
}

/**
 * Renders synchronized 4× zoomed corner inspection loupes with crisp pixel rendering.
 */
export function renderCornerLoupes(
  beforeCanvas: HTMLCanvasElement,
  afterCanvas: HTMLCanvasElement,
  originalSource: CanvasImageSource,
  cleanedSource: CanvasImageSource,
  region: TargetRegion,
  sourceWidth?: number,
  sourceHeight?: number,
): void {
  const w = sourceWidth ?? (originalSource as HTMLCanvasElement).width ?? 0;
  const h = sourceHeight ?? (originalSource as HTMLCanvasElement).height ?? 0;
  if (!w || !h) return;

  const pad = Math.max(12, Math.round(Math.max(region.rw, region.rh) * 0.3));
  const sx = Math.max(0, region.rx - pad);
  const sy = Math.max(0, region.ry - pad);
  const sw = Math.min(w - sx, region.rw + pad * 2);
  const sh = Math.min(h - sy, region.rh + pad * 2);

  const bCtx = beforeCanvas.getContext('2d');
  const aCtx = afterCanvas.getContext('2d');
  if (!bCtx || !aCtx) return;

  bCtx.clearRect(0, 0, beforeCanvas.width, beforeCanvas.height);
  aCtx.clearRect(0, 0, afterCanvas.width, afterCanvas.height);
  bCtx.imageSmoothingEnabled = false;
  aCtx.imageSmoothingEnabled = false;

  if (sw > 0 && sh > 0) {
    bCtx.drawImage(originalSource, sx, sy, sw, sh, 0, 0, beforeCanvas.width, beforeCanvas.height);
    aCtx.drawImage(cleanedSource, sx, sy, sw, sh, 0, 0, afterCanvas.width, afterCanvas.height);
  }
}

/**
 * Exports the cleaned canvas as a real lossless PNG download at original resolution.
 */
export function exportCanvasAsPng(
  canvas: HTMLCanvasElement,
  originalFilename: string,
): Promise<{ width: number; height: number; filename: string; bytes: number }> {
  const baseName = originalFilename
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'image';
  const outName = `${baseName}-sparkleclear.png`;

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Could not encode PNG output in this browser.'));
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = outName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        // Defer URL revocation slightly so browsers complete the download stream
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        resolve({
          width: canvas.width,
          height: canvas.height,
          filename: outName,
          bytes: blob.size,
        });
      },
      'image/png',
    );
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
