import {
  applyWatermarkRemovalToContext,
  autoDetectWatermark,
  BASE_SPARKLE_ALPHA,
  computeTargetRegion,
  drawSparkle,
  getDimensionPreset,
  type DetectionResult,
  type WatermarkSettings,
} from './watermark';

export interface SupportedVideoMime {
  mimeType: string;
  extension: 'mp4' | 'webm';
  label: string;
}

export interface VideoMetadata {
  name: string;
  width: number;
  height: number;
  duration: number; // in seconds
  size: number; // in bytes
  type: string;
  hasAudio: boolean;
}

export interface ExportProgress {
  status: 'idle' | 'preparing' | 'processing' | 'finishing' | 'completed' | 'cancelled' | 'error';
  percent: number;
  currentTime: number;
  totalTime: number;
  errorMessage?: string;
  outputUrl?: string;
  outputName?: string;
  outputBytes?: number;
  outputFormat?: 'mp4' | 'webm';
  preservedAudio?: boolean;
}

/**
 * Returns whether WebCodecs is supported in the current browser.
 */
export function isWebCodecsSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'VideoDecoder' in window &&
    'VideoEncoder' in window
  );
}

/**
 * Detects the best video recording MIME type supported by the browser MediaRecorder.
 */
export function getSupportedVideoMimeType(): SupportedVideoMime {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/webm', extension: 'webm', label: 'WebM (Default)' };
  }

  const candidates: SupportedVideoMime[] = [
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4', label: 'MP4 (H.264 / AAC)' },
    { mimeType: 'video/mp4;codecs=avc1', extension: 'mp4', label: 'MP4 (H.264)' },
    { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm', label: 'WebM (VP9 / Opus)' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm', label: 'WebM (VP8 / Opus)' },
    { mimeType: 'video/webm', extension: 'webm', label: 'WebM (Standard)' },
  ];

  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) {
        return c;
      }
    } catch {
      // Ignore unsupported query errors
    }
  }

  return { mimeType: 'video/webm', extension: 'webm', label: 'WebM (Fallback)' };
}

/**
 * Formats seconds into MM:SS or HH:MM:SS.
 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Detects if a video file has an audio track using browser media stream detection.
 */
export async function inspectVideoAudio(video: HTMLVideoElement): Promise<boolean> {
  try {
    const videoWithCapture = video as HTMLVideoElement & {
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    };
    if (typeof videoWithCapture.captureStream === 'function') {
      const stream = videoWithCapture.captureStream();
      return stream.getAudioTracks().length > 0;
    }
    if (typeof videoWithCapture.mozCaptureStream === 'function') {
      const stream = videoWithCapture.mozCaptureStream();
      return stream.getAudioTracks().length > 0;
    }
  } catch {
    // MediaStream capture might require user interaction or playback in some browsers
  }

  // Fallback check on webkitAudioDecodedByteCount if available
  const v = video as HTMLVideoElement & { webkitAudioDecodedByteCount?: number };
  if (typeof v.webkitAudioDecodedByteCount === 'number') {
    return v.webkitAudioDecodedByteCount > 0;
  }

  return true; // Assume present until audio capture is attempted
}

export interface VideoDetectionResult extends DetectionResult {
  framesSampled: number;
  framesDetected: number;
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Samples multiple decoded frames across a video (avoiding blank/fade-in t=0 frames),
 * runs autoDetectWatermark on each, and returns the median (posX, posY, size) with best confidence.
 */
export async function detectWatermarkOnVideo(
  videoUrl: string,
  fallbackWidth = 0,
  fallbackHeight = 0,
): Promise<VideoDetectionResult> {
  const video = document.createElement('video');
  video.src = videoUrl;
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.preload = 'auto';

  const cleanup = () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('metadata timeout')), 6000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('video decode error'));
      };
    });

    const w = video.videoWidth || fallbackWidth;
    const h = video.videoHeight || fallbackHeight;
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;

    if (!w || !h) {
      const preset = getDimensionPreset(fallbackWidth, fallbackHeight);
      return {
        detected: false,
        confidence: 0,
        settings: preset,
        region: computeTargetRegion(fallbackWidth, fallbackHeight, preset),
        framesSampled: 0,
        framesDetected: 0,
      };
    }

    const fractions = [0.12, 0.28, 0.5, 0.72, 0.88];
    const timestamps =
      duration > 0.35
        ? fractions.map((f) => Math.max(0.05, Math.min(duration - 0.08, duration * f)))
        : [0];

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      const preset = getDimensionPreset(w, h);
      return {
        detected: false,
        confidence: 0,
        settings: preset,
        region: computeTargetRegion(w, h, preset),
        framesSampled: 0,
        framesDetected: 0,
      };
    }

    const detections: DetectionResult[] = [];
    let bestAny: DetectionResult | null = null;
    let framesSampled = 0;

    for (const ts of timestamps) {
      const sought = await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          video.removeEventListener('seeked', onSeeked);
          video.removeEventListener('loadeddata', onLoadedData);
          resolve(ok);
        };
        const timer = window.setTimeout(() => finish(video.readyState >= 2), 2000);
        const onSeeked = () => finish(true);
        const onLoadedData = () => {
          if (ts === 0) finish(true);
        };
        video.addEventListener('seeked', onSeeked);
        video.addEventListener('loadeddata', onLoadedData);
        try {
          if (ts === 0 && video.readyState >= 2) {
            finish(true);
          } else {
            video.currentTime = ts;
          }
        } catch {
          finish(video.readyState >= 2);
        }
      });

      if (!sought || video.readyState < 2) continue;

      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(video, 0, 0, w, h);
      const det = autoDetectWatermark(canvas);
      framesSampled++;

      if (!bestAny || det.confidence > bestAny.confidence) {
        bestAny = det;
      }
      if (det.detected) {
        detections.push(det);
      }
    }

    if (detections.length > 0) {
      const posX = medianOf(detections.map((d) => d.settings.posX));
      const posY = medianOf(detections.map((d) => d.settings.posY));
      const size = medianOf(detections.map((d) => d.settings.size));
      const bestConf = Math.max(...detections.map((d) => d.confidence));
      const settings = { posX, posY, size };
      return {
        detected: true,
        confidence: bestConf,
        settings,
        region: computeTargetRegion(w, h, settings),
        framesSampled,
        framesDetected: detections.length,
      };
    }

    const preset = getDimensionPreset(w, h);
    return {
      detected: false,
      confidence: bestAny?.confidence ?? 0,
      settings: preset,
      region: computeTargetRegion(w, h, preset),
      framesSampled,
      framesDetected: 0,
    };
  } catch {
    const preset = getDimensionPreset(fallbackWidth, fallbackHeight);
    return {
      detected: false,
      confidence: 0,
      settings: preset,
      region: computeTargetRegion(fallbackWidth, fallbackHeight, preset),
      framesSampled: 0,
      framesDetected: 0,
    };
  } finally {
    cleanup();
  }
}

/**
 * Generates an in-memory 3-second animated sample video (with a bottom-right Gemini sparkle watermark)
 * so users can test video watermark removal immediately with one click.
 */
export async function generateSampleVideo(): Promise<{ file: File; objectUrl: string }> {
  const canvas = document.createElement('canvas');
  const w = 720;
  const h = 720;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const fps = 30;
  const durationSec = 3.2;
  const totalFrames = Math.round(durationSec * fps);

  const stream = canvas.captureStream(fps);
  const bestMime = getSupportedVideoMimeType();
  const chunks: Blob[] = [];

  const recorder = new MediaRecorder(stream, {
    mimeType: bestMime.mimeType,
    videoBitsPerSecond: 6000000,
  });

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const recordingPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: bestMime.mimeType }));
    };
    recorder.onerror = () => reject(new Error('Sample video generation failed.'));
  });

  recorder.start();

  // Render animated frames: moving sunset, geometric sun, dunes, and watermark
  for (let frame = 0; frame < totalFrames; frame++) {
    const t = frame / totalFrames;
    const sunY = h * 0.36 + Math.sin(t * Math.PI * 2) * 20;

    // Animated sunset gradient
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#F59E0B');
    grad.addColorStop(0.5, '#C2410C');
    grad.addColorStop(1, '#1E293B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Glowing sun
    ctx.fillStyle = '#FEF3C7';
    ctx.beginPath();
    ctx.arc(w * 0.38 + Math.cos(t * Math.PI) * 30, sunY, 110, 0, Math.PI * 2);
    ctx.fill();

    // Moving dunes
    ctx.fillStyle = '#7C2D12';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.quadraticCurveTo(w * 0.35 + Math.sin(t * Math.PI * 2) * 20, h * 0.58, w, h * 0.76);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#1E1B18';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.86);
    ctx.quadraticCurveTo(w * 0.6, h * 0.76, w, h * 0.9);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Simulated bottom-right watermark (48px template, 32px margin)
    drawSparkle(ctx, w - 32 - 24, h - 32 - 24, 24, BASE_SPARKLE_ALPHA);

    // Subtle frame timestamp counter for visual proof of motion
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.font = '14px monospace';
    ctx.fillText(`Veo Sample · ${(frame / fps).toFixed(2)}s`, 24, 36);

    // Brief sleep to allow MediaRecorder time-slicing
    await new Promise((r) => setTimeout(r, 1000 / fps));
  }

  recorder.stop();
  stream.getTracks().forEach((track) => track.stop());

  const blob = await recordingPromise;
  const filename = `sample-veo-gemini.${bestMime.extension}`;
  const file = new File([blob], filename, { type: bestMime.mimeType });
  const objectUrl = URL.createObjectURL(blob);

  return { file, objectUrl };
}

/**
 * Controller class to export cleaned video frame-by-frame with audio preservation and cancelability.
 */
export class VideoExportSession {
  private videoEl: HTMLVideoElement | null = null;
  private canvasEl: HTMLCanvasElement | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private audioContext: AudioContext | null = null;
  private isCancelled = false;
  private streamToCleanup: MediaStream | null = null;
  private animationFrameId: number | null = null;

  constructor(
    private sourceUrl: string,
    private originalFilename: string,
    private settings: WatermarkSettings,
    private onProgress: (progress: ExportProgress) => void,
  ) {}

  public cancel(): void {
    this.isCancelled = true;
    this.cleanup();
    this.onProgress({
      status: 'cancelled',
      percent: 0,
      currentTime: 0,
      totalTime: 0,
    });
  }

  private cleanup(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // Ignore
      }
    }
    if (this.videoEl) {
      this.videoEl.pause();
      this.videoEl.removeAttribute('src');
      this.videoEl.load();
      this.videoEl = null;
    }
    if (this.streamToCleanup) {
      this.streamToCleanup.getTracks().forEach((t) => t.stop());
      this.streamToCleanup = null;
    }
    if (this.audioContext && this.audioContext.state !== 'closed') {
      try {
        this.audioContext.close();
      } catch {
        // Ignore
      }
      this.audioContext = null;
    }
  }

  public async start(): Promise<void> {
    this.onProgress({
      status: 'preparing',
      percent: 0,
      currentTime: 0,
      totalTime: 0,
    });

    const video = document.createElement('video');
    this.videoEl = video;
    video.src = this.sourceUrl;
    video.crossOrigin = 'anonymous';
    video.playsInline = true;
    video.preload = 'auto';

    // Wait for video metadata
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () =>
        reject(new Error('Cannot decode this video file in this browser (codec may be unsupported).'));
    });

    if (this.isCancelled) return;

    const width = video.videoWidth;
    const height = video.videoHeight;
    const duration = video.duration || 1;

    if (!width || !height) {
      throw new Error('Video dimensions could not be read.');
    }

    const canvas = document.createElement('canvas');
    this.canvasEl = canvas;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Could not create Canvas 2D context.');

    // Prepare media stream from canvas
    const fps = 30;
    const canvasStream = canvas.captureStream(fps);
    this.streamToCleanup = canvasStream;

    let preservedAudio = false;

    // Attempt audio capture from video element
    try {
      const videoWithCapture = video as HTMLVideoElement & {
        captureStream?: () => MediaStream;
        mozCaptureStream?: () => MediaStream;
      };
      const directStream = videoWithCapture.captureStream?.() || videoWithCapture.mozCaptureStream?.();
      const directAudioTracks = directStream?.getAudioTracks();

      if (directAudioTracks && directAudioTracks.length > 0) {
        canvasStream.addTrack(directAudioTracks[0]);
        preservedAudio = true;
      } else if (
        typeof window !== 'undefined' &&
        (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)
      ) {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.audioContext = new AudioCtx();
        const sourceNode = this.audioContext.createMediaElementSource(video);
        const destNode = this.audioContext.createMediaStreamDestination();
        sourceNode.connect(destNode);

        // Keep speakers quiet during export
        const gain = this.audioContext.createGain();
        gain.gain.value = 0;
        sourceNode.connect(gain);
        gain.connect(this.audioContext.destination);

        const tracks = destNode.stream.getAudioTracks();
        if (tracks.length > 0) {
          canvasStream.addTrack(tracks[0]);
          preservedAudio = true;
        }
      }
    } catch (err) {
      console.warn('Audio capture bypassed or not permitted:', err);
      preservedAudio = false;
    }

    const bestMime = getSupportedVideoMimeType();
    const recordedChunks: Blob[] = [];

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(canvasStream, {
        mimeType: bestMime.mimeType,
        videoBitsPerSecond: Math.max(2500000, width * height * 4),
      });
    } catch {
      recorder = new MediaRecorder(canvasStream);
    }
    this.mediaRecorder = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    };

    const completionPromise = new Promise<{
      blob: Blob;
      outputName: string;
      format: 'mp4' | 'webm';
    }>((resolve, reject) => {
      recorder.onstop = () => {
        const baseName = this.originalFilename
          .replace(/\.[^/.]+$/, '')
          .replace(/[^a-zA-Z0-9_-]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'video';
        const outName = `${baseName}-sparkleclear.${bestMime.extension}`;
        const finalBlob = new Blob(recordedChunks, { type: bestMime.mimeType });
        resolve({
          blob: finalBlob,
          outputName: outName,
          format: bestMime.extension,
        });
      };
      recorder.onerror = () => reject(new Error('MediaRecorder encountered an error during recording.'));
    });

    recorder.start(250);

    video.currentTime = 0;
    video.muted = false;

    try {
      await video.play();
    } catch {
      // In some browsers, video.play() requires muted = true if not triggered in direct sync user event
      video.muted = true;
      await video.play();
    }

    this.onProgress({
      status: 'processing',
      percent: 0,
      currentTime: 0,
      totalTime: duration,
      outputFormat: bestMime.extension,
      preservedAudio,
    });

    // Frame processing loop
    const processFrame = () => {
      if (this.isCancelled) return;

      if (!video.paused && !video.ended) {
        ctx.drawImage(video, 0, 0, width, height);
        applyWatermarkRemovalToContext(ctx, width, height, this.settings);

        const current = video.currentTime;
        const pct = Math.min(99, Math.round((current / duration) * 100));

        this.onProgress({
          status: 'processing',
          percent: pct,
          currentTime: current,
          totalTime: duration,
          outputFormat: bestMime.extension,
          preservedAudio,
        });

        this.animationFrameId = requestAnimationFrame(processFrame);
      }
    };

    this.animationFrameId = requestAnimationFrame(processFrame);

    await new Promise<void>((resolve, reject) => {
      video.onended = () => resolve();
      video.onerror = () => reject(new Error('Playback error occurred during export processing.'));
    });

    if (this.isCancelled) return;

    this.onProgress({
      status: 'finishing',
      percent: 100,
      currentTime: duration,
      totalTime: duration,
      outputFormat: bestMime.extension,
      preservedAudio,
    });

    recorder.stop();
    const result = await completionPromise;

    this.cleanup();

    const outputUrl = URL.createObjectURL(result.blob);

    this.onProgress({
      status: 'completed',
      percent: 100,
      currentTime: duration,
      totalTime: duration,
      outputUrl,
      outputName: result.outputName,
      outputBytes: result.blob.size,
      outputFormat: result.format,
      preservedAudio,
    });
  }
}
