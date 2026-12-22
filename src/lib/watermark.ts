export interface WatermarkSettings {
  posX: number; // right margin in px
  posY: number; // bottom margin in px
  size: number; // square sparkle template size in px
  strength: number; // 0..150 (%)
  smoothSeam: boolean;
}

export interface TargetRegion {
  rx: number;
  ry: number;
  rw: number;
  rh: number;
}

export interface DetectionResult {
  detected: boolean;
  confidence: number;
  settings: Pick<WatermarkSettings, 'posX' | 'posY' | 'size'>;
  region: TargetRegion;
}

export type PreviewMode = 'cleaned' | 'original' | 'split';

/**
 * Peak center opacity of the captured-style white Gemini sparkle alpha template.
 * Calibrated in the 0.75–0.85 range matching typical Gemini / Nano Banana / Veo marks.
 */
export const BASE_SPARKLE_ALPHA = 0.78;

/**
 * Default calibration matching the reference 48×48 preset for ≤1024px media.
 */
export const DEFAULT_SETTINGS: WatermarkSettings = {
  posX: 32,
  posY: 32,
  size: 48,
  strength: 100,
  smoothSeam: false,
};

/**
 * Returns the reference dimension-based watermark preset (equivalent to bg_48 / bg_96):
 * - max(w, h) > 1024 → 96px template, 64px right/bottom margin
 * - max(w, h) ≤ 1024 → 48px template, 32px right/bottom margin
 * For smaller images/videos (< 480px min dim), scales proportionally so it stays inside the frame.
 */
export function getDimensionPreset(
  width: number,
  height: number,
): Pick<WatermarkSettings, 'posX' | 'posY' | 'size'> {
  if (!width || !height) {
    return { posX: DEFAULT_SETTINGS.posX, posY: DEFAULT_SETTINGS.posY, size: DEFAULT_SETTINGS.size };
  }
  const maxDim = Math.max(width, height);
  const minDim = Math.min(width, height);

  if (maxDim > 1024) {
    const scale = minDim < 720 ? minDim / 720 : 1;
    return {
      size: Math.max(24, Math.round(96 * scale)),
      posX: Math.max(8, Math.round(64 * scale)),
      posY: Math.max(8, Math.round(64 * scale)),
    };
  }

  const scale = minDim < 480 ? Math.max(0.45, minDim / 480) : 1;
  return {
    size: Math.max(20, Math.round(48 * scale)),
    posX: Math.max(6, Math.round(32 * scale)),
    posY: Math.max(6, Math.round(32 * scale)),
  };
}

/**
 * Evaluates whether normalized point (nx, ny) in [-1, 1]^2 lies inside the four-pointed
 * concave quadratic Bézier sparkle with control factor `ctrl`.
 */
function insideSparkleNormalized(nx: number, ny: number, ctrl: number): boolean {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  if (ax + ay > 1.0) return false;
  // Curve Q0: (0, 1) -> (ctrl, ctrl) -> (1, 0)
  // x(t) = (1 - 2*ctrl) t^2 + 2*ctrl t
  const a = 1 - 2 * ctrl;
  const b = 2 * ctrl;
  let t: number;
  if (Math.abs(a) < 1e-6) {
    t = ax / b;
  } else {
    const disc = b * b + 4 * a * ax;
    t = (-b + Math.sqrt(Math.max(0, disc))) / (2 * a);
  }
  if (t < 0) t = 0;
  if (t > 1) t = 1;
  const mt = 1 - t;
  const yt = mt * mt * 1 + 2 * mt * t * ctrl; // + t*t*0
  return ay <= yt;
}

/**
 * Builds a supersampled 8×8 antialiased sparkle alpha template (equivalent to deriving
 * alpha = max(R, G, B) / 255 from captured bg_48.png / bg_96.png templates).
 */
function buildSparkleAlphaTemplate(
  templateSize: number,
  ctrl = 0.14,
  peakAlpha = BASE_SPARKLE_ALPHA,
): Float32Array {
  const alpha = new Float32Array(templateSize * templateSize);
  const subSamples = 8;
  const invSub = 1 / subSamples;
  const invTotal = 1 / (subSamples * subSamples);
  const half = templateSize / 2;

  for (let y = 0; y < templateSize; y++) {
    for (let x = 0; x < templateSize; x++) {
      let hits = 0;
      for (let sy = 0; sy < subSamples; sy++) {
        const ny = (y + (sy + 0.5) * invSub - half) / half;
        for (let sx = 0; sx < subSamples; sx++) {
          const nx = (x + (sx + 0.5) * invSub - half) / half;
          if (insideSparkleNormalized(nx, ny, ctrl)) {
            hits++;
          }
        }
      }
      if (hits > 0) {
        // Exact coverage-weighted alpha matching a white sparkle blended on pure black:
        // alpha = max(R,G,B)/255
        alpha[y * templateSize + x] = hits * invTotal * peakAlpha;
      }
    }
  }
  return alpha;
}

// Lazily generated canonical alpha templates (equivalent to bg_48.png and bg_96.png)
let template48: Float32Array | null = null;
let template96: Float32Array | null = null;
const resampledCache = new Map<string, Float32Array>();

/**
 * Returns the canonical 48×48 or 96×96 sparkle alpha map (values in [0, BASE_SPARKLE_ALPHA]).
 */
export function getCanonicalAlphaTemplate(baseSize: 48 | 96): Float32Array {
  if (baseSize === 96) {
    if (!template96) template96 = buildSparkleAlphaTemplate(96);
    return template96;
  }
  if (!template48) template48 = buildSparkleAlphaTemplate(48);
  return template48;
}

/**
 * Bilinearly resamples the appropriate canonical template (48 or 96) to (targetW × targetH).
 */
export function resampleAlphaTemplate(targetW: number, targetH: number): Float32Array {
  const key = `${targetW}x${targetH}`;
  const cached = resampledCache.get(key);
  if (cached) return cached;

  const baseSize: 48 | 96 = Math.max(targetW, targetH) > 64 ? 96 : 48;
  const src = getCanonicalAlphaTemplate(baseSize);
  const dst = new Float32Array(targetW * targetH);

  // Exact fast path when dimensions match canonical template
  if (targetW === baseSize && targetH === baseSize) {
    dst.set(src);
    if (resampledCache.size > 64) resampledCache.clear();
    resampledCache.set(key, dst);
    return dst;
  }

  const scaleX = baseSize / targetW;
  const scaleY = baseSize / targetH;

  for (let y = 0; y < targetH; y++) {
    const sy = Math.max(0, Math.min(baseSize - 1, (y + 0.5) * scaleY - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(baseSize - 1, y0 + 1);
    const fy = sy - y0;
    const row0 = y0 * baseSize;
    const row1 = y1 * baseSize;

    for (let x = 0; x < targetW; x++) {
      const sx = Math.max(0, Math.min(baseSize - 1, (x + 0.5) * scaleX - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(baseSize - 1, x0 + 1);
      const fx = sx - x0;

      const v00 = src[row0 + x0];
      const v10 = src[row0 + x1];
      const v01 = src[row1 + x0];
      const v11 = src[row1 + x1];

      const top = v00 + (v10 - v00) * fx;
      const bot = v01 + (v11 - v01) * fx;
      dst[y * targetW + x] = top + (bot - top) * fy;
    }
  }

  if (resampledCache.size > 64) resampledCache.clear();
  resampledCache.set(key, dst);
  return dst;
}

/**
 * Stamps the canonical sparkle alpha template onto a CanvasRenderingContext2D using exact
 * forward alpha blending: Watermarked = Original * (1 - a) + 255 * a.
 */
export function drawSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  alphaScale = BASE_SPARKLE_ALPHA,
): void {
  const size = Math.max(4, Math.round(r * 2));
  const rx = Math.round(cx - size / 2);
  const ry = Math.round(cy - size / 2);
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const x0 = Math.max(0, rx);
  const y0 = Math.max(0, ry);
  const x1 = Math.min(w, rx + size);
  const y1 = Math.min(h, ry + size);
  const rw = x1 - x0;
  const rh = y1 - y0;
  if (rw <= 0 || rh <= 0) return;

  const tpl = resampleAlphaTemplate(size, size);
  const imgData = ctx.getImageData(x0, y0, rw, rh);
  const data = imgData.data;
  const factor = alphaScale / BASE_SPARKLE_ALPHA;

  for (let y = 0; y < rh; y++) {
    const ty = y + (y0 - ry);
    for (let x = 0; x < rw; x++) {
      const tx = x + (x0 - rx);
      const a = Math.min(0.99, Math.max(0, tpl[ty * size + tx] * factor));
      if (a < 0.002) continue;
      const idx = (y * rw + x) * 4;
      const inv = 1 - a;
      data[idx] = Math.round(data[idx] * inv + 255 * a);
      data[idx + 1] = Math.round(data[idx + 1] * inv + 255 * a);
      data[idx + 2] = Math.round(data[idx + 2] * inv + 255 * a);
    }
  }

  ctx.putImageData(imgData, x0, y0);
}

/**
 * Generates an optional 1024×1024 architectural sunset sample with the canonical bottom-right
 * Gemini sparkle blended via forward alpha compositing (only loaded when user clicks Load Sample).
 */
export function generateSampleCanvas(target: HTMLCanvasElement): { width: number; height: number } {
  const w = 1024;
  const h = 1024;
  target.width = w;
  target.height = h;
  const ctx = target.getContext('2d');
  if (!ctx) return { width: w, height: h };

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#F59E0B');
  grad.addColorStop(0.5, '#C2410C');
  grad.addColorStop(1, '#1E293B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#FEF3C7';
  ctx.beginPath();
  ctx.arc(w * 0.36, h * 0.34, 150, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#7C2D12';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.72);
  ctx.quadraticCurveTo(w * 0.35, h * 0.56, w, h * 0.78);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1E1B18';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.86);
  ctx.quadraticCurveTo(w * 0.6, h * 0.74, w, h * 0.9);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Reference 1024×1024 preset: 48px sparkle, 32px right & bottom margins
  drawSparkle(ctx, w - 32 - 24, h - 32 - 24, 24, BASE_SPARKLE_ALPHA);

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

/**
 * Computes luminance gradient magnitude (Sobel-like central differences) for template matching.
 */
function computeGradientMap(buf: Float32Array, w: number, h: number): { gx: Float32Array; gy: Float32Array; mag: Float32Array } {
  const gx = new Float32Array(w * h);
  const gy = new Float32Array(w * h);
  const mag = new Float32Array(w * h);

  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const dx = (buf[idx + 1] - buf[idx - 1]) * 0.5;
      const dy = (buf[idx + w] - buf[idx - w]) * 0.5;
      gx[idx] = dx;
      gy[idx] = dy;
      mag[idx] = Math.hypot(dx, dy);
    }
  }
  return { gx, gy, mag };
}

// Cache template gradients by size
const tplGradCache = new Map<number, { alpha: Float32Array; gx: Float32Array; gy: Float32Array; mag: Float32Array; magNorm: number; meanAlpha: number; alphaVar: number }>();

function getTemplateFeatures(size: number) {
  const cached = tplGradCache.get(size);
  if (cached) return cached;

  const alpha = resampleAlphaTemplate(size, size);
  const { gx, gy, mag } = computeGradientMap(alpha, size, size);

  let magSumSq = 0;
  let alphaSum = 0;
  const n = size * size;
  for (let i = 0; i < n; i++) {
    magSumSq += mag[i] * mag[i];
    alphaSum += alpha[i];
  }
  const meanAlpha = alphaSum / n;
  let alphaVar = 0;
  for (let i = 0; i < n; i++) {
    const d = alpha[i] - meanAlpha;
    alphaVar += d * d;
  }

  const feat = { alpha, gx, gy, mag, magNorm: Math.sqrt(magSumSq) || 1e-6, meanAlpha, alphaVar: alphaVar || 1e-6 };
  if (tplGradCache.size > 48) tplGradCache.clear();
  tplGradCache.set(size, feat);
  return feat;
}

/**
 * Evaluates a candidate watermark position (rx, ry) and size using dual-polarity scoring:
 * 1) Gradient magnitude correlation between image luminance edges and template alpha edges.
 * 2) Dual-polarity unblend residual: verifies unblending reduces bright sparkle energy / variance.
 */
function scoreCandidate(
  lum: Float32Array,
  imgGrad: { gx: Float32Array; gy: Float32Array; mag: Float32Array },
  w: number,
  h: number,
  rx: number,
  ry: number,
  size: number,
): number {
  if (rx < 0 || ry < 0 || rx + size > w || ry + size > h) return -1;

  const tpl = getTemplateFeatures(size);
  const n = size * size;

  // 1) Normalized cross-correlation of gradient magnitudes & directional edge alignment
  let dotMag = 0;
  let dotDir = 0;
  let imgMagSq = 0;
  let sumLum = 0;
  let sumUnblend = 0;
  let sumUnblendSq = 0;
  let sumLumSq = 0;
  let sumBgDiffAlpha = 0;
  let sumBgDiffSq = 0;
  let bgMean = 0;
  let bgCount = 0;

  // Fast clean outer-corner estimate using zero-alpha corners of the box
  for (let y = 0; y < size; y++) {
    const iy = ry + y;
    const iRow = iy * w;
    const tRow = y * size;
    for (let x = 0; x < size; x++) {
      if (tpl.alpha[tRow + x] < 0.002) {
        bgMean += lum[iRow + rx + x];
        bgCount++;
      }
    }
  }
  bgMean = bgCount > 0 ? bgMean / bgCount : 128;

  for (let y = 0; y < size; y++) {
    const iy = ry + y;
    const iRow = iy * w;
    const tRow = y * size;
    for (let x = 0; x < size; x++) {
      const iIdx = iRow + rx + x;
      const tIdx = tRow + x;
      const l = lum[iIdx];
      const a = tpl.alpha[tIdx];

      // Gradient correlation (ignore outer 1px border of box where template gradient is 0)
      const im = imgGrad.mag[iIdx];
      const tm = tpl.mag[tIdx];
      dotMag += im * tm;
      dotDir += imgGrad.gx[iIdx] * tpl.gx[tIdx] + imgGrad.gy[iIdx] * tpl.gy[tIdx];
      imgMagSq += im * im;

      // Dual-polarity energy & variance reduction check
      sumLum += l;
      sumLumSq += l * l;

      const u = a >= 0.002 ? Math.max(0, Math.min(255, (l - 255 * a) / (1 - a))) : l;
      sumUnblend += u;
      sumUnblendSq += u * u;

      const diff = l - bgMean;
      sumBgDiffAlpha += diff * (a - tpl.meanAlpha);
      sumBgDiffSq += diff * diff;
    }
  }

  const imgMagNorm = Math.sqrt(imgMagSq) || 1e-6;
  const magCorr = dotMag / (imgMagNorm * tpl.magNorm);
  const dirCorr = dotDir / (imgMagNorm * tpl.magNorm); // positive when inside is brighter than outside

  // Spatial correlation with bright sparkle shape (must be positive — rejects dark inverted marks)
  const shapeCorr = sumBgDiffAlpha / Math.sqrt((sumBgDiffSq || 1e-6) * tpl.alphaVar);
  if (shapeCorr <= 0.12) return -1;

  const meanOrig = sumLum / n;
  const varOrig = Math.max(0, sumLumSq / n - meanOrig * meanOrig);
  const meanUnb = sumUnblend / n;
  const varUnb = Math.max(0, sumUnblendSq / n - meanUnb * meanUnb);

  // Fractional variance drop after inverse unblending (positive when watermark truly disappears)
  const varReduction = varOrig > 1 ? Math.max(-1, Math.min(1, (varOrig - varUnb) / varOrig)) : 0;

  // Dual-polarity combined score: emphasize exact edge/gradient alignment over box-size variance
  return 0.44 * Math.max(0, magCorr) + 0.36 * Math.max(0, dirCorr) + 0.15 * Math.max(0, shapeCorr) + 0.05 * Math.max(0, varReduction);
}

/**
 * Automatically locates the bottom-right sparkle watermark on an image or video frame canvas.
 * Searches around the reference dimension preset (0.6×–1.6×) in the bottom-right quadrant
 * using gradient correlation and dual-polarity unblend variance reduction.
 */
export function autoDetectWatermark(sourceCanvas: HTMLCanvasElement): DetectionResult {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const preset = getDimensionPreset(w, h);

  if (w < 64 || h < 64) {
    return {
      detected: false,
      confidence: 0,
      settings: preset,
      region: computeTargetRegion(w, h, preset),
    };
  }

  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      detected: false,
      confidence: 0,
      settings: preset,
      region: computeTargetRegion(w, h, preset),
    };
  }

  // Search focused bottom-right corner window (fast on large images & video first frame)
  const roiW = Math.min(w, Math.max(180, Math.round(preset.size * 2.2) + preset.posX + 48));
  const roiH = Math.min(h, Math.max(180, Math.round(preset.size * 2.2) + preset.posY + 48));
  const roiX = w - roiW;
  const roiY = h - roiH;

  const imgData = ctx.getImageData(roiX, roiY, roiW, roiH).data;
  const lum = new Float32Array(roiW * roiH);
  for (let i = 0; i < roiW * roiH; i++) {
    const p = i * 4;
    lum[i] = 0.299 * imgData[p] + 0.587 * imgData[p + 1] + 0.114 * imgData[p + 2];
  }
  const imgGrad = computeGradientMap(lum, roiW, roiH);

  // Build candidate sizes around dimension preset (0.6× to 1.6×)
  const multipliers = [0.6, 0.75, 0.88, 1.0, 1.15, 1.32, 1.5, 1.6];
  const sizeSet = new Set<number>([preset.size]);
  for (const m of multipliers) {
    const s = Math.round(preset.size * m);
    if (s >= 20 && s <= Math.min(roiW - 2, roiH - 2, 220)) {
      sizeSet.add(s);
    }
  }

  let bestScore = -1;
  let bestSize = preset.size;
  let bestRx = roiW - preset.posX - preset.size;
  let bestRy = roiH - preset.posY - preset.size;

  // Coarse search over bottom-right ROI with finer step to avoid missing shifted marks
  const coarseStep = Math.max(2, Math.round(preset.size / 14));
  for (const size of sizeSet) {
    const maxRx = roiW - size;
    const maxRy = roiH - size;
    // Check preset location directly first
    const pRx = roiW - preset.posX - size;
    const pRy = roiH - preset.posY - size;
    if (pRx >= 0 && pRy >= 0 && pRx <= maxRx && pRy <= maxRy) {
      const s = scoreCandidate(lum, imgGrad, roiW, roiH, pRx, pRy, size);
      if (s > bestScore) {
        bestScore = s;
        bestSize = size;
        bestRx = pRx;
        bestRy = pRy;
      }
    }

    for (let ry = 0; ry <= maxRy; ry += coarseStep) {
      for (let rx = 0; rx <= maxRx; rx += coarseStep) {
        const s = scoreCandidate(lum, imgGrad, roiW, roiH, rx, ry, size);
        if (s > bestScore) {
          bestScore = s;
          bestSize = size;
          bestRx = rx;
          bestRy = ry;
        }
      }
    }
  }

  // Fine 1px position & 1px size refinement around best coarse candidate
  const fineSizes: number[] = [];
  for (let ds = -3; ds <= 3; ds++) {
    const s = bestSize + ds;
    if (s >= 20 && s <= Math.min(roiW - 2, roiH - 2, 220)) {
      fineSizes.push(s);
    }
  }
  const centerRx = bestRx;
  const centerRy = bestRy;
  const radius = Math.min(6, coarseStep + 1);

  for (const size of fineSizes) {
    for (let dy = -radius; dy <= radius; dy++) {
      const ry = centerRy + dy;
      if (ry < 0 || ry + size > roiH) continue;
      for (let dx = -radius; dx <= radius; dx++) {
        const rx = centerRx + dx;
        if (rx < 0 || rx + size > roiW) continue;
        const s = scoreCandidate(lum, imgGrad, roiW, roiH, rx, ry, size);
        if (s > bestScore) {
          bestScore = s;
          bestSize = size;
          bestRx = rx;
          bestRy = ry;
        }
      }
    }
  }

  // Threshold tuned to accept genuine codec-compressed video frames while rejecting unmarked media
  const CONFIDENCE_THRESHOLD = 0.36;
  if (bestScore >= CONFIDENCE_THRESHOLD) {
    const posX = Math.max(4, roiW - bestRx - bestSize);
    const posY = Math.max(4, roiH - bestRy - bestSize);
    const found = { posX, posY, size: bestSize };
    return {
      detected: true,
      confidence: Math.min(1, bestScore),
      settings: found,
      region: computeTargetRegion(w, h, found),
    };
  }

  return {
    detected: false,
    confidence: Math.max(0, bestScore),
    settings: preset,
    region: computeTargetRegion(w, h, preset),
  };
}

/**
 * Estimates a clean local background color at (x, y) inside the target box by bilinearly
 * blending the nearest clean border pixels on the 4 sides of the target box.
 * Used ONLY as a guard if inverse unblending would drop below 0 (template mismatch / JPEG ringing).
 */
function sampleLocalBgEstimate(
  data: Uint8ClampedArray,
  boxW: number,
  boxH: number,
  ox: number,
  oy: number,
  rw: number,
  rh: number,
  x: number,
  y: number,
): [number, number, number] {
  const ltX = Math.max(0, ox - 2);
  const rtX = Math.min(boxW - 1, ox + rw + 1);
  const tpY = Math.max(0, oy - 2);
  const btY = Math.min(boxH - 1, oy + rh + 1);

  const bx = ox + x;
  const by = oy + y;

  const pLt = (by * boxW + ltX) * 4;
  const pRt = (by * boxW + rtX) * 4;
  const pTp = (tpY * boxW + bx) * 4;
  const pBt = (btY * boxW + bx) * 4;

  const wx = Math.max(0, Math.min(1, (x + 0.5) / rw));
  const wy = Math.max(0, Math.min(1, (y + 0.5) / rh));

  const horizR = data[pLt] * (1 - wx) + data[pRt] * wx;
  const horizG = data[pLt + 1] * (1 - wx) + data[pRt + 1] * wx;
  const horizB = data[pLt + 2] * (1 - wx) + data[pRt + 2] * wx;

  const vertR = data[pTp] * (1 - wy) + data[pBt] * wy;
  const vertG = data[pTp + 1] * (1 - wy) + data[pBt + 1] * wy;
  const vertB = data[pTp + 2] * (1 - wy) + data[pBt + 2] * wy;

  return [
    0.5 * (horizR + vertR),
    0.5 * (horizG + vertG),
    0.5 * (horizB + vertB),
  ];
}

/**
 * Removes the bottom-right white sparkle watermark using exact inverse alpha unblending
 * (equivalent to ishara-madu/gemini-watermark-remover):
 *
 *   Watermarked = Original * (1 - a) + 255 * a
 *   Original    = clamp((Watermarked - 255 * a) / (1 - a)), skipping a < 0.002
 *
 * Preserves sharp underlying image/video texture with zero blur. Includes a non-black guard:
 * if inverse unblending would go below 0 due to template mismatch or compression ringing,
 * blends smoothly toward the local clean background estimate instead of clamping to black.
 */
export function applyWatermarkRemovalToContext(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  settings: WatermarkSettings,
): TargetRegion {
  const region = computeTargetRegion(w, h, settings);
  const { rx, ry, rw, rh } = region;
  if (rw <= 0 || rh <= 0 || settings.strength <= 0) return region;

  const alphaMap = resampleAlphaTemplate(rw, rh);
  const strengthScale = settings.strength / 100;

  // Read small padded box around target region so clean border pixels are available for guards
  const pad = 4;
  const boxX = Math.max(0, rx - pad);
  const boxY = Math.max(0, ry - pad);
  const boxW = Math.min(w - boxX, rw + pad * 2);
  const boxH = Math.min(h - boxY, rh + pad * 2);
  const ox = rx - boxX;
  const oy = ry - boxY;

  const imgData = ctx.getImageData(boxX, boxY, boxW, boxH);
  const data = imgData.data;

  // Keep a read-only snapshot for border sampling & optional tiny halo seam feather
  const srcCopy = new Uint8ClampedArray(data);

  // Measure local clean border RGB stats so the guard catches both dark ghosts AND
  // YUV 4:2:0 chroma-amplified discoloration (e.g. [14,37,10] on [34,25,24]) on flat
  // backgrounds without touching sharp textured gradients.
  let bSumR = 0, bSumG = 0, bSumB = 0;
  let bSqR = 0, bSqG = 0, bSqB = 0;
  let borderCount = 0;
  const collectBorder = (bx: number, by: number) => {
    const p = (by * boxW + bx) * 4;
    const r = srcCopy[p], g = srcCopy[p + 1], b = srcCopy[p + 2];
    bSumR += r; bSumG += g; bSumB += b;
    bSqR += r * r; bSqG += g * g; bSqB += b * b;
    borderCount++;
  };
  for (let x = 0; x < boxW; x++) {
    if (oy >= 2) collectBorder(x, Math.max(0, oy - 2));
    if (oy + rh + 1 < boxH) collectBorder(x, oy + rh + 1);
  }
  for (let y = oy; y < oy + rh; y++) {
    if (ox >= 2) collectBorder(Math.max(0, ox - 2), y);
    if (ox + rw + 1 < boxW) collectBorder(ox + rw + 1, y);
  }

  const invCount = borderCount > 0 ? 1 / borderCount : 0;
  const bMeanR = bSumR * invCount;
  const bMeanG = bSumG * invCount;
  const bMeanB = bSumB * invCount;
  const bStdR = borderCount > 0 ? Math.sqrt(Math.max(0, bSqR * invCount - bMeanR * bMeanR)) : 20;
  const bStdG = borderCount > 0 ? Math.sqrt(Math.max(0, bSqG * invCount - bMeanG * bMeanG)) : 20;
  const bStdB = borderCount > 0 ? Math.sqrt(Math.max(0, bSqB * invCount - bMeanB * bMeanB)) : 20;
  const maxBorderStd = Math.max(bStdR, bStdG, bStdB);

  // Per-channel adaptive tolerance:
  // - Flat dark/uniform regions (std ~ 0-2): tight ~3 levels so 1/(1-a) YUV amplification is caught
  // - High-contrast textures (std > 15): generous margin so real detail stays 100% pure unblended
  const channelMargin = Math.max(3, maxBorderStd * 2.0);
  const borderLumMean = 0.299 * bMeanR + 0.587 * bMeanG + 0.114 * bMeanB;
  const darkDropMargin = Math.max(4, maxBorderStd * 1.8);

  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      const aRaw = alphaMap[y * rw + x] * strengthScale;
      if (aRaw < 0.002) continue;

      const a = aRaw > 0.99 ? 0.99 : aRaw;
      const inv = 1 - a;
      const whiteContrib = 255 * a;

      const idx = ((oy + y) * boxW + (ox + x)) * 4;
      const wR = srcCopy[idx];
      const wG = srcCopy[idx + 1];
      const wB = srcCopy[idx + 2];

      let uR = (wR - whiteContrib) / inv;
      let uG = (wG - whiteContrib) / inv;
      let uB = (wB - whiteContrib) / inv;

      const [bgR, bgG, bgB] = sampleLocalBgEstimate(srcCopy, boxW, boxH, ox, oy, rw, rh, x, y);
      const minVal = Math.min(uR, uG, uB);
      const uLum = 0.299 * uR + 0.587 * uG + 0.114 * uB;
      const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
      const maxChannelDev = Math.max(
        Math.abs(uR - bgR),
        Math.abs(uG - bgG),
        Math.abs(uB - bgB),
      );
      const dropBelowBg = bgLum - uLum;

      if (minVal <= 0) {
        // Pure-negative over-subtraction: recover cleanly from local background (no black ghost)
        uR = bgR;
        uG = bgG;
        uB = bgB;
      } else if (maxBorderStd < 10 && maxChannelDev > channelMargin) {
        // On smooth/flat backgrounds (e.g. YUV 4:2:0 video dusk ridge), 1/(1-a) amplifies tiny
        // codec chroma/luma errors into dark/brown/green sparkle ghosts. Recover cleanly toward
        // the local background estimate, taking precedence over the softer darkDropMargin blend.
        const excess = maxChannelDev - channelMargin;
        const blend = Math.min(1, (settings.smoothSeam ? 0.85 : 0.75) + excess / 4);
        uR = uR * (1 - blend) + bgR * blend;
        uG = uG * (1 - blend) + bgG * blend;
        uB = uB * (1 - blend) + bgB * blend;
      } else if (uLum < borderLumMean - darkDropMargin && dropBelowBg > darkDropMargin) {
        // Positive-but-too-dark ghost ring (e.g. actual alpha < template alpha on dark bg)
        const blend = Math.min(1, 0.70 + (dropBelowBg - darkDropMargin) / 6);
        uR = uR * (1 - blend) + bgR * blend;
        uG = uG * (1 - blend) + bgG * blend;
        uB = uB * (1 - blend) + bgB * blend;
      } else if (minVal <= 0.5) {
        const blend = 0.5 * (1 - minVal / 0.5);
        uR = uR * (1 - blend) + bgR * blend;
        uG = uG * (1 - blend) + bgG * blend;
        uB = uB * (1 - blend) + bgB * blend;
      }

      // Optional outer anti-aliased edge-ring feather for lossy JPG / WebP / video 4:2:0 halos
      if (settings.smoothSeam && aRaw >= 0.002 && aRaw < 0.14) {
        const t = 1 - aRaw / 0.14;
        const seamBlend = (maxBorderStd < 10 ? 0.75 : 0.30) * t;
        uR = uR * (1 - seamBlend) + bgR * seamBlend;
        uG = uG * (1 - seamBlend) + bgG * seamBlend;
        uB = uB * (1 - seamBlend) + bgB * seamBlend;
      }

      data[idx] = clampByte(uR);
      data[idx + 1] = clampByte(uG);
      data[idx + 2] = clampByte(uB);
    }
  }

  ctx.putImageData(imgData, boxX, boxY);
  return region;
}

/**
 * Performs exact inverse alpha unblending on a canvas pair (original -> cleaned).
 */
export function applyWatermarkRemoval(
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

  return applyWatermarkRemovalToContext(cCtx, w, h, settings);
}

// Backwards-compatible aliases used by existing video/image modules during transition
export const applyWatermarkHealingToContext = applyWatermarkRemovalToContext;
export const applyWatermarkHealing = applyWatermarkRemoval;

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
