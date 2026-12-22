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
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * 0.14, -r * 0.14, r, 0);
  ctx.quadraticCurveTo(r * 0.14, r * 0.14, 0, r);
  ctx.quadraticCurveTo(-r * 0.14, r * 0.14, -r, 0);
  ctx.quadraticCurveTo(-r * 0.14, -r * 0.14, 0, -r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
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

// Reused offscreen mask canvas to avoid repeated allocations during slider drags
let cachedMaskCanvas: HTMLCanvasElement | null = null;

function getMaskAlphaData(rw: number, rh: number): Uint8ClampedArray | null {
  if (!cachedMaskCanvas) {
    cachedMaskCanvas = document.createElement('canvas');
  }
  cachedMaskCanvas.width = rw;
  cachedMaskCanvas.height = rh;
  const mCtx = cachedMaskCanvas.getContext('2d', { willReadFrequently: true });
  if (!mCtx) return null;

  mCtx.clearRect(0, 0, rw, rh);
  const cx = rw / 2;
  const cy = rh / 2;
  const r = Math.min(rw, rh) / 2;
  drawSparkle(mCtx, cx, cy, r, 1.0);
  return mCtx.getImageData(0, 0, rw, rh).data;
}

/**
 * Performs mathematical inverse alpha unblending directly on a CanvasRenderingContext2D.
 * Highly optimized for per-frame processing in video playback and export.
 */
export function applyAlphaUnblendToContext(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  settings: WatermarkSettings,
): TargetRegion {
  const region = computeTargetRegion(w, h, settings);
  const strengthFactor = settings.strength / 100;
  const { rx, ry, rw, rh } = region;

  if (rw > 0 && rh > 0 && strengthFactor > 0) {
    const imgData = ctx.getImageData(rx, ry, rw, rh);
    const data = imgData.data;
    const maskData = getMaskAlphaData(rw, rh);

    if (maskData) {
      for (let i = 0; i < data.length; i += 4) {
        const m = maskData[i + 3] / 255;
        if (m <= 0.004) continue;

        const maskAlpha = Math.min(0.92, m * BASE_SPARKLE_ALPHA * strengthFactor);
        const inv = 1.0 - maskAlpha;
        if (inv > 0.05) {
          const whiteContribution = 255 * maskAlpha;
          data[i] = clampByte((data[i] - whiteContribution) / inv);
          data[i + 1] = clampByte((data[i + 1] - whiteContribution) / inv);
          data[i + 2] = clampByte((data[i + 2] - whiteContribution) / inv);
        }
      }

      // Optional subtle seam-smoothing pass for JPEG/video compression halos along the star edge
      if (settings.smoothSeam && rw > 2 && rh > 2) {
        const copy = new Uint8ClampedArray(data);
        for (let y = 1; y < rh - 1; y++) {
          for (let x = 1; x < rw - 1; x++) {
            const p = (y * rw + x) * 4;
            const m = maskData[p + 3] / 255;
            if (m <= 0.02 || m >= 0.92) continue;

            // Gently blend boundary edge pixels with unmasked or neighbor average
            const blend = 0.42;
            const nUp = ((y - 1) * rw + x) * 4;
            const nDn = ((y + 1) * rw + x) * 4;
            const nLt = (y * rw + (x - 1)) * 4;
            const nRt = (y * rw + (x + 1)) * 4;

            for (let ch = 0; ch < 3; ch++) {
              const avg = (copy[nUp + ch] + copy[nDn + ch] + copy[nLt + ch] + copy[nRt + ch]) * 0.25;
              data[p + ch] = clampByte(copy[p + ch] * (1 - blend) + avg * blend);
            }
          }
        }
      }

      ctx.putImageData(imgData, rx, ry);
    }
  }

  return region;
}

/**
 * Performs mathematical inverse alpha unblending in the bottom-right target region.
 * Uses the exact antialiased sparkle mask to invert C_obs = a*255 + (1-a)*C_orig.
 */
export function applyAlphaUnblend(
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

  return applyAlphaUnblendToContext(cCtx, w, h, settings);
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
