import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  AlertCircle,
  CloudUpload,
  Download,
  Film,
  Info,
  MoveHorizontal,
  Pause,
  Play,
  RotateCcw,
  Upload,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import {
  applyWatermarkRemovalToContext,
  computeTargetRegion,
  formatBytes,
  getDimensionPreset,
  renderCornerLoupes,
  type PreviewMode,
  type WatermarkSettings,
} from '../lib/watermark';
import { useContainedSize } from '../lib/useContainedSize';
import {
  detectWatermarkOnVideo,
  formatDuration,
  generateSampleVideo,
  getSupportedVideoMimeType,
  inspectVideoAudio,
  isWebCodecsSupported,
  VideoExportSession,
  type ExportProgress,
  type VideoMetadata,
} from '../lib/videoProcessor';

interface VideoPreset {
  id: 'veo' | 'gemini' | 'nanobanana';
  label: string;
  settings: WatermarkSettings;
}

const VIDEO_PRESETS: VideoPreset[] = [
  {
    id: 'gemini',
    label: 'Gemini / Imagen',
    settings: { posX: 32, posY: 32, size: 48, strength: 100, smoothSeam: false },
  },
  {
    id: 'nanobanana',
    label: 'Nano Banana',
    settings: { posX: 64, posY: 64, size: 96, strength: 100, smoothSeam: false },
  },
  {
    id: 'veo',
    label: 'Veo / Flow',
    settings: { posX: 32, posY: 32, size: 48, strength: 100, smoothSeam: true },
  },
];

const PREVIEW_TABS: { mode: PreviewMode; label: string }[] = [
  { mode: 'cleaned', label: 'Cleaned' },
  { mode: 'original', label: 'Original' },
  { mode: 'split', label: 'Split' },
];

export function VideoWorkbench() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeBeforeRef = useRef<HTMLCanvasElement | null>(null);
  const loupeAfterRef = useRef<HTMLCanvasElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const offscreenOriginalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const exportSessionRef = useRef<VideoExportSession | null>(null);
  const draggingSplitRef = useRef(false);
  const autoDetectedForSrcRef = useRef<string>('');

  const [previewMode, setPreviewMode] = useState<PreviewMode>('cleaned');
  const [splitPercent, setSplitPercent] = useState<number>(50);
  const [settings, setSettings] = useState<WatermarkSettings>({
    posX: 32,
    posY: 32,
    size: 48,
    strength: 100,
    smoothSeam: true,
  });
  const [activePreset, setActivePreset] = useState<string>('veo');
  const [videoSrc, setVideoSrc] = useState<string>('');
  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileStatus, setFileStatus] = useState<string>('Processed 100% locally in your browser');
  const [showReticle, setShowReticle] = useState<boolean>(true);
  const [isGeneratingSample, setIsGeneratingSample] = useState<boolean>(false);

  const [exportProgress, setExportProgress] = useState<ExportProgress>({
    status: 'idle',
    percent: 0,
    currentTime: 0,
    totalTime: 0,
  });

  const bestMime = getSupportedVideoMimeType();
  const webCodecsAvailable = isWebCodecsSupported();

  const renderCurrentFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = mainCanvasRef.current;
    if (!video || !canvas || video.readyState < 2) return;

    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return;

    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    if (!offscreenOriginalCanvasRef.current) {
      offscreenOriginalCanvasRef.current = document.createElement('canvas');
    }
    const oCanvas = offscreenOriginalCanvasRef.current;
    if (oCanvas.width !== w || oCanvas.height !== h) {
      oCanvas.width = w;
      oCanvas.height = h;
    }
    const oCtx = oCanvas.getContext('2d');
    if (oCtx) {
      oCtx.drawImage(video, 0, 0, w, h);
    }

    ctx.clearRect(0, 0, w, h);

    if (previewMode === 'original') {
      ctx.drawImage(video, 0, 0, w, h);
    } else if (previewMode === 'cleaned') {
      ctx.drawImage(video, 0, 0, w, h);
      applyWatermarkRemovalToContext(ctx, w, h, settings);
    } else {
      ctx.drawImage(video, 0, 0, w, h);
      applyWatermarkRemovalToContext(ctx, w, h, settings);

      const splitX = Math.round(w * (splitPercent / 100));
      if (splitX > 0 && oCtx) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, splitX, h);
        ctx.clip();
        ctx.drawImage(oCanvas, 0, 0);
        ctx.restore();
      }
    }

    if (loupeBeforeRef.current && loupeAfterRef.current && oCanvas) {
      const region = computeTargetRegion(w, h, settings);
      renderCornerLoupes(
        loupeBeforeRef.current,
        loupeAfterRef.current,
        oCanvas,
        canvas,
        region,
        w,
        h,
      );
    }
  }, [previewMode, settings, splitPercent]);

  // Run multi-frame auto-detection across the video (called once per loaded video URL)
  const runVideoAutoDetect = useCallback(
    async (url: string, labelName: string, w: number, h: number) => {
      if (autoDetectedForSrcRef.current === url) return;
      autoDetectedForSrcRef.current = url;
      setFileStatus(`${labelName} · Scanning frames for watermark…`);

      const detection = await detectWatermarkOnVideo(url, w, h);
      // Guard against stale async completion if user replaced the video
      if (autoDetectedForSrcRef.current !== url) return;

      setSettings((prev) => ({
        ...prev,
        posX: detection.settings.posX,
        posY: detection.settings.posY,
        size: detection.settings.size,
        strength: 100,
      }));
      setActivePreset(detection.detected ? 'auto' : 'veo');

      if (detection.detected) {
        const pct = Math.round(detection.confidence * 100);
        setFileStatus(
          `Auto-detected (${detection.settings.posX}, ${detection.settings.posY}) · ${detection.settings.size}px · ${pct}% — drag sliders to fine-tune`,
        );
      } else {
        setFileStatus(
          `Could not detect watermark (${detection.framesSampled} frames checked) — using default preset (${detection.settings.size}px @ ${detection.settings.posX}, ${detection.settings.posY})`,
        );
      }
    },
    [],
  );

  // Trigger preview render once video data is available
  const handleVideoLoadedData = useCallback(() => {
    renderCurrentFrame();
  }, [renderCurrentFrame]);

  useEffect(() => {
    let active = true;
    const loop = () => {
      if (!active) return;
      if (videoRef.current && !videoRef.current.paused && !videoRef.current.ended) {
        renderCurrentFrame();
        setCurrentTime(videoRef.current.currentTime);
      }
      animationFrameRef.current = requestAnimationFrame(loop);
    };
    animationFrameRef.current = requestAnimationFrame(loop);
    return () => {
      active = false;
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [renderCurrentFrame]);

  useEffect(() => {
    if (videoRef.current && videoRef.current.paused && videoRef.current.readyState >= 2) {
      renderCurrentFrame();
    }
  }, [settings, previewMode, splitPercent, renderCurrentFrame]);

  const loadVideoFile = useCallback(
    async (file: File) => {
      setFileError(null);
      const validTypes = ['video/mp4', 'video/webm', 'video/quicktime'];
      const validExts = /\.(mp4|webm|mov)$/i;
      if (!validTypes.includes(file.type) && !validExts.test(file.name)) {
        setFileError('Unsupported file type. Please upload an MP4, WebM, or MOV video.');
        return;
      }

      if (videoSrc && videoSrc.startsWith('blob:')) {
        URL.revokeObjectURL(videoSrc);
      }
      if (exportProgress.outputUrl && exportProgress.outputUrl.startsWith('blob:')) {
        URL.revokeObjectURL(exportProgress.outputUrl);
      }

      const url = URL.createObjectURL(file);
      autoDetectedForSrcRef.current = '';
      setVideoSrc(url);
      setFileStatus(`${file.name} · Loading video metadata…`);
      setExportProgress({ status: 'idle', percent: 0, currentTime: 0, totalTime: 0 });

      const tempVideo = document.createElement('video');
      tempVideo.src = url;
      tempVideo.preload = 'metadata';

      tempVideo.onloadedmetadata = async () => {
        const hasAudio = await inspectVideoAudio(tempVideo);
        const vw = tempVideo.videoWidth;
        const vh = tempVideo.videoHeight;
        setDuration(tempVideo.duration || 0);
        setMetadata({
          name: file.name,
          width: vw,
          height: vh,
          duration: tempVideo.duration || 0,
          size: file.size,
          type: file.type || 'video/mp4',
          hasAudio,
        });
        if (videoRef.current) {
          videoRef.current.currentTime = 0;
          setCurrentTime(0);
        }
        // Sample multiple decoded frames across the video for reliable detection
        void runVideoAutoDetect(url, file.name, vw, vh);
      };

      tempVideo.onerror = () => {
        setFileError(
          'Could not decode this video in this browser. MOV files with HEVC or ProRes codecs may need H.264 or WebM.',
        );
      };
    },
    [videoSrc, exportProgress.outputUrl, runVideoAutoDetect],
  );

  const handleLoadSample = async () => {
    setIsGeneratingSample(true);
    setFileError(null);
    try {
      const { file } = await generateSampleVideo();
      await loadVideoFile(file);
    } catch {
      setFileError('Could not generate sample video in this browser.');
    } finally {
      setIsGeneratingSample(false);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragOver(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadVideoFile(file);
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadVideoFile(file);
    e.target.value = '';
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused || video.ended) {
      video.play().catch(() => {});
      setIsPlaying(true);
    } else {
      video.pause();
      setIsPlaying(false);
      renderCurrentFrame();
    }
  };

  const handleSeek = (time: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = time;
    setCurrentTime(time);
    renderCurrentFrame();
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = (idx + dir + PREVIEW_TABS.length) % PREVIEW_TABS.length;
    setPreviewMode(PREVIEW_TABS[nextIdx].mode);
    document.getElementById(`vtab-${PREVIEW_TABS[nextIdx].mode}`)?.focus();
  };

  const handleSliderChange = (key: keyof WatermarkSettings, value: number) => {
    setActivePreset('custom');
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const applyPreset = (preset: VideoPreset) => {
    setActivePreset(preset.id);
    setSettings(preset.settings);
  };

  const handleReset = () => {
    if (metadata) {
      const p = getDimensionPreset(metadata.width, metadata.height);
      setActivePreset(p.size === 96 ? 'nanobanana' : 'veo');
      setSettings({ ...p, strength: 100, smoothSeam: true });
    } else {
      setActivePreset('veo');
      setSettings(VIDEO_PRESETS[2].settings);
    }
  };

  const updateSplitFromPointer = (clientX: number) => {
    const box = stageBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    setSplitPercent(Math.round(pct * 10) / 10);
  };

  const handleStagePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (previewMode !== 'split' || !videoSrc) return;
    draggingSplitRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSplitFromPointer(e.clientX);
  };

  const handleStagePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (previewMode !== 'split' || !draggingSplitRef.current) return;
    updateSplitFromPointer(e.clientX);
  };

  const handleStagePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingSplitRef.current) return;
    draggingSplitRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleStartExport = async () => {
    if (!videoSrc || !metadata) return;
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
      setIsPlaying(false);
    }

    const session = new VideoExportSession(
      videoSrc,
      metadata.name,
      settings,
      (prog) => setExportProgress(prog),
    );
    exportSessionRef.current = session;

    try {
      await session.start();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Video export failed.';
      setExportProgress({
        status: 'error',
        percent: 0,
        currentTime: 0,
        totalTime: metadata.duration,
        errorMessage: msg,
      });
    }
  };

  const handleCancelExport = () => {
    if (exportSessionRef.current) {
      exportSessionRef.current.cancel();
      exportSessionRef.current = null;
    }
  };

  const handleDownloadExport = () => {
    if (!exportProgress.outputUrl || !exportProgress.outputName) return;
    const link = document.createElement('a');
    link.href = exportProgress.outputUrl;
    link.download = exportProgress.outputName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const targetW = metadata?.width || 1280;
  const targetH = metadata?.height || 720;
  const region = computeTargetRegion(targetW, targetH, settings);
  const reticleStyle = {
    left: `${(region.rx / targetW) * 100}%`,
    top: `${(region.ry / targetH) * 100}%`,
    width: `${Math.max(1.5, (region.rw / targetW) * 100)}%`,
    height: `${Math.max(1.5, (region.rh / targetH) * 100)}%`,
  };

  const containedSize = useContainedSize(
    stageContainerRef,
    targetW,
    targetH,
    460,
    Boolean(videoSrc),
  );

  const maxPosX = Math.max(120, Math.min(400, Math.round(targetW * 0.28)));
  const maxPosY = Math.max(120, Math.min(400, Math.round(targetH * 0.28)));
  const maxSize = Math.max(140, Math.min(320, Math.round(Math.min(targetW, targetH) * 0.28)));

  return (
    <div className="workbench-grid">
      {/* Hidden video element driving preview frames */}
      {videoSrc && (
        <video
          ref={videoRef}
          src={videoSrc}
          playsInline
          muted={isMuted}
          crossOrigin="anonymous"
          onLoadedData={handleVideoLoadedData}
          onEnded={() => {
            setIsPlaying(false);
            renderCurrentFrame();
          }}
          onSeeked={renderCurrentFrame}
          className="sr-only"
        />
      )}

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
        onChange={handleFileInputChange}
        className="sr-only"
      />

      {/* LEFT: Video Preview / Drop Zone */}
      <div className="flex flex-col gap-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Video preview mode"
            className="inline-flex items-center p-0.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant gap-0.5"
          >
            {PREVIEW_TABS.map((tab, idx) => {
              const selected = previewMode === tab.mode;
              return (
                <button
                  key={tab.mode}
                  role="tab"
                  id={`vtab-${tab.mode}`}
                  type="button"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setPreviewMode(tab.mode)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`px-3 py-1 rounded-[4px] font-label text-[13px] font-semibold transition-colors duration-state-change whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                    selected
                      ? 'bg-white text-light-on-surface border border-light-outline-variant'
                      : 'border border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums whitespace-nowrap">
              {metadata
                ? `${metadata.width} × ${metadata.height} px · ${formatDuration(metadata.duration)} · ${formatBytes(metadata.size)}`
                : 'No video loaded'}
            </span>
            <button
              type="button"
              onClick={handleLoadSample}
              disabled={isGeneratingSample}
              className="px-2.5 py-1 rounded-sm bg-[#FFFBFA] border border-light-outline-variant text-light-on-surface font-label text-[12px] font-semibold hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              {isGeneratingSample ? 'Generating…' : 'Load Sample'}
            </button>
          </div>
        </div>

        {/* Drop Zone / Preview Stage */}
        <div
          ref={stageContainerRef}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`relative rounded-md overflow-hidden transition-colors duration-state-change ${
            videoSrc
              ? isDragOver
                ? 'bg-light-secondary-container/40 border border-light-secondary p-3 flex flex-col items-center justify-center'
                : 'bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col items-center justify-center'
              : isDragOver
                ? 'bg-light-secondary-container/40 border-2 border-dashed border-light-secondary min-h-[360px] flex items-center justify-center cursor-pointer'
                : 'bg-[#FFFBFA] border-2 border-dashed border-light-outline hover:border-light-primary/60 hover:bg-light-surface-container-low/60 min-h-[360px] flex items-center justify-center cursor-pointer'
          }`}
          onClick={!videoSrc ? () => fileInputRef.current?.click() : undefined}
          role={!videoSrc ? 'button' : undefined}
          tabIndex={!videoSrc ? 0 : undefined}
          aria-label={!videoSrc ? 'Drop MP4, WebM or MOV video here or click to browse files' : undefined}
          onKeyDown={
            !videoSrc
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }
              : undefined
          }
        >
          {!videoSrc ? (
            <div className="flex flex-col items-center justify-center gap-2 p-8 text-center">
              <div className="w-11 h-11 rounded-md bg-light-surface-container-low border border-light-outline-variant flex items-center justify-center text-light-secondary mb-1">
                <Film className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="font-headline text-[16px] font-semibold text-light-on-surface">
                Drop MP4, WebM or MOV video here
              </p>
              <p className="font-body text-[13px] text-light-on-surface-variant">
                or click to browse files · Processed 100% locally
              </p>
              {fileError && (
                <p className="font-body text-[13px] text-light-error mt-1">{fileError}</p>
              )}
            </div>
          ) : (
            <>
              {isDragOver && (
                <div className="pointer-events-none absolute inset-3 z-20 rounded-md border-2 border-dashed border-light-secondary bg-white/90 flex flex-col items-center justify-center gap-1">
                  <CloudUpload className="w-7 h-7 text-light-secondary" aria-hidden="true" />
                  <span className="font-headline text-[15px] font-semibold text-light-on-surface">
                    Drop video to replace &amp; auto-detect
                  </span>
                </div>
              )}

              <div
                ref={stageBoxRef}
                onPointerDown={handleStagePointerDown}
                onPointerMove={handleStagePointerMove}
                onPointerUp={handleStagePointerUp}
                onPointerCancel={handleStagePointerUp}
                style={
                  containedSize
                    ? { width: `${containedSize.width}px`, height: `${containedSize.height}px` }
                    : { aspectRatio: `${targetW} / ${targetH}`, maxHeight: '436px' }
                }
                className={`relative shrink-0 max-w-full rounded-[4px] overflow-hidden border border-light-outline-variant bg-white select-none ${
                  previewMode === 'split' ? 'cursor-ew-resize touch-none' : ''
                }`}
              >
                <canvas
                  ref={mainCanvasRef}
                  className="w-full h-full block"
                  aria-label="Live video preview with alpha unblending"
                />

                {previewMode === 'split' && (
                  <div
                    className="pointer-events-none absolute inset-y-0 w-0.5 bg-light-primary"
                    style={{ left: `${splitPercent}%` }}
                  >
                    <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 px-1 py-1 rounded-full bg-light-primary text-white flex items-center justify-center">
                      <MoveHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    </div>
                  </div>
                )}

                {showReticle && (
                  <div
                    className="pointer-events-none absolute border-2 border-light-secondary rounded-[2px]"
                    style={reticleStyle}
                    aria-hidden="true"
                  />
                )}
              </div>
            </>
          )}
        </div>

        {/* Playback Controls */}
        {videoSrc && (
          <div className="px-3 py-2 rounded-sm bg-[#FFFBFA] border border-light-outline-variant flex flex-col gap-2">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause video' : 'Play video'}
                className="inline-flex items-center justify-center w-7 h-7 rounded-[4px] bg-light-primary-container text-white hover:bg-light-primary transition-colors duration-state-change shrink-0"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={() => setIsMuted((prev) => !prev)}
                aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                className="inline-flex items-center justify-center w-7 h-7 rounded-[4px] bg-white border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low shrink-0"
              >
                {isMuted ? (
                  <VolumeX className="w-3.5 h-3.5 text-light-on-surface-variant" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-light-primary" />
                )}
              </button>

              <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums shrink-0">
                {formatDuration(currentTime)}
              </span>

              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.05}
                value={currentTime}
                onChange={(e) => handleSeek(parseFloat(e.target.value))}
                aria-label="Seek video time"
                className="studio-slider flex-1"
              />

              <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums shrink-0">
                {formatDuration(duration)}
              </span>
            </div>

            {previewMode === 'split' && (
              <div className="flex items-center gap-3 pt-1 border-t border-light-outline-variant">
                <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-light-on-surface-variant shrink-0">
                  Original
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={0.5}
                  value={splitPercent}
                  onChange={(e) => setSplitPercent(parseFloat(e.target.value))}
                  aria-label="Split preview position"
                  className="studio-slider flex-1"
                />
                <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-light-on-surface-variant shrink-0">
                  Cleaned
                </span>
              </div>
            )}
          </div>
        )}

        {/* Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-sm bg-[#FFFBFA] border border-light-outline-variant">
          <span
            className={`font-body text-[13px] leading-[18px] min-w-0 truncate ${
              fileError ? 'text-light-error' : 'text-light-on-surface-variant'
            }`}
          >
            {fileError || fileStatus}
          </span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-white border border-light-outline-variant text-light-on-surface font-label text-[12px] font-semibold hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <Upload className="w-3.5 h-3.5 text-light-primary" aria-hidden="true" />
            <span>{videoSrc ? 'Replace Video' : 'Browse File'}</span>
          </button>
        </div>

        {metadata && metadata.duration > 150 && (
          <div className="p-2.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant flex items-center gap-2 text-[13px] text-light-on-surface-variant">
            <AlertCircle className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
            <span>
              Export runs locally in real time and takes approximately {formatDuration(metadata.duration)}.
            </span>
          </div>
        )}
      </div>

      {/* RIGHT: Loupe (4x) + Calibration + Export */}
      <div className="flex flex-col gap-4 min-w-0">
        <article className="rounded-md bg-[#FFFBFA] border border-light-outline-variant p-5 flex flex-col gap-3">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-[15px] leading-[20px] font-semibold text-light-on-surface">
              Bottom-Right Loupe (4×)
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-mono text-[11px] font-medium tabular-nums">
              400%
            </span>
          </header>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-light-on-surface-variant">
                Before
              </span>
              <div className="aspect-square rounded-sm overflow-hidden border border-light-outline-variant bg-light-surface-container-low flex items-center justify-center">
                {videoSrc ? (
                  <canvas
                    ref={loupeBeforeRef}
                    width={160}
                    height={160}
                    className="w-full h-full block"
                    aria-label="Video corner before watermark removal"
                  />
                ) : (
                  <span className="font-mono text-[11px] text-light-on-surface-variant/70">
                    Empty
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-light-secondary">
                After (Unblended)
              </span>
              <div className="aspect-square rounded-sm overflow-hidden border border-light-secondary/60 bg-light-surface-container-low flex items-center justify-center">
                {videoSrc ? (
                  <canvas
                    ref={loupeAfterRef}
                    width={160}
                    height={160}
                    className="w-full h-full block"
                    aria-label="Video corner after watermark removal"
                  />
                ) : (
                  <span className="font-mono text-[11px] text-light-on-surface-variant/70">
                    Empty
                  </span>
                )}
              </div>
            </div>
          </div>
        </article>

        <article className="rounded-md bg-[#FFFBFA] border border-light-outline-variant p-5 flex flex-col gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-[15px] leading-[20px] font-semibold text-light-on-surface">
              Calibration
            </h2>
            <button
              type="button"
              onClick={handleReset}
              disabled={!videoSrc}
              className="inline-flex items-center gap-1 font-label text-[12px] font-semibold text-light-primary hover:underline disabled:opacity-40 disabled:no-underline"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </header>

          <div className="flex flex-wrap items-center gap-2">
            {VIDEO_PRESETS.map((preset) => {
              const isActive = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={!videoSrc}
                  aria-pressed={isActive}
                  onClick={() => applyPreset(preset)}
                  className={`px-3 py-1 rounded-full border font-label text-[12px] font-semibold transition-colors duration-state-change whitespace-nowrap disabled:opacity-45 ${
                    isActive && videoSrc
                      ? 'bg-light-primary text-white border-light-primary'
                      : 'bg-white text-light-on-surface-variant border-light-outline-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
            {videoSrc && activePreset === 'auto' && (
              <span className="px-2.5 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container font-mono text-[11px] font-medium">
                Auto-Detected
              </span>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-light-on-surface-variant">
                  Position X (Right)
                </span>
                <span className="font-mono text-[12px] text-light-primary tabular-nums">
                  {settings.posX} px
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={maxPosX}
                step={1}
                disabled={!videoSrc}
                value={Math.min(settings.posX, maxPosX)}
                onChange={(e) => handleSliderChange('posX', parseInt(e.target.value, 10))}
                className="studio-slider w-full"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-light-on-surface-variant">
                  Position Y (Bottom)
                </span>
                <span className="font-mono text-[12px] text-light-primary tabular-nums">
                  {settings.posY} px
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={maxPosY}
                step={1}
                disabled={!videoSrc}
                value={Math.min(settings.posY, maxPosY)}
                onChange={(e) => handleSliderChange('posY', parseInt(e.target.value, 10))}
                className="studio-slider w-full"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-light-on-surface-variant">
                  Watermark Size
                </span>
                <span className="font-mono text-[12px] text-light-primary tabular-nums">
                  {settings.size} px
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={maxSize}
                step={1}
                disabled={!videoSrc}
                value={Math.min(settings.size, maxSize)}
                onChange={(e) => handleSliderChange('size', parseInt(e.target.value, 10))}
                className="studio-slider w-full"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-light-on-surface-variant">
                  Removal Strength
                </span>
                <span className="font-mono text-[12px] text-light-primary tabular-nums">
                  {settings.strength}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={150}
                step={1}
                disabled={!videoSrc}
                value={settings.strength}
                onChange={(e) => handleSliderChange('strength', parseInt(e.target.value, 10))}
                className="studio-slider w-full"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-body text-[13px] text-light-on-surface-variant hover:text-light-on-surface">
                <input
                  type="checkbox"
                  disabled={!videoSrc}
                  checked={settings.smoothSeam}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, smoothSeam: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 rounded-[3px] border-light-outline accent-light-primary disabled:opacity-45"
                />
                <span>Smooth edge seam</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer font-body text-[13px] text-light-on-surface-variant hover:text-light-on-surface">
                <input
                  type="checkbox"
                  disabled={!videoSrc}
                  checked={showReticle}
                  onChange={(e) => setShowReticle(e.target.checked)}
                  className="w-3.5 h-3.5 rounded-[3px] border-light-outline accent-light-secondary disabled:opacity-45"
                />
                <span>Show target box</span>
              </label>
            </div>
          </div>

          <div className="pt-3 border-t border-light-outline-variant flex flex-col gap-2">
            {exportProgress.status === 'processing' ||
            exportProgress.status === 'preparing' ||
            exportProgress.status === 'finishing' ? (
              <div className="flex flex-col gap-2 p-3 rounded-sm bg-white border border-light-outline-variant">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-headline font-semibold text-light-on-surface">
                    {exportProgress.status === 'preparing'
                      ? 'Preparing stream…'
                      : exportProgress.status === 'finishing'
                        ? 'Finalizing video…'
                        : `Exporting (${exportProgress.percent}%)`}
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelExport}
                    className="inline-flex items-center gap-1 text-light-error font-label text-[12px] font-semibold hover:underline"
                  >
                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Cancel</span>
                  </button>
                </div>

                <div className="w-full h-1.5 rounded-full bg-light-outline-variant/60 overflow-hidden">
                  <div
                    className="h-full bg-light-primary transition-all duration-150"
                    style={{ width: `${exportProgress.percent}%` }}
                  />
                </div>

                <div className="flex items-center justify-between font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                  <span>
                    {formatDuration(exportProgress.currentTime)} / {formatDuration(exportProgress.totalTime)}
                  </span>
                  <span>Local encoding</span>
                </div>
              </div>
            ) : exportProgress.status === 'completed' ? (
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={handleDownloadExport}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-sm bg-light-secondary text-white font-label text-[14px] font-semibold hover:opacity-90 transition-opacity"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Download Clean Video ({exportProgress.outputFormat?.toUpperCase()})</span>
                </button>
                <p className="font-mono text-[11px] text-light-secondary text-center tabular-nums">
                  {exportProgress.outputName} ·{' '}
                  {exportProgress.outputBytes ? formatBytes(exportProgress.outputBytes) : ''}
                  {exportProgress.preservedAudio === false ? ' · No audio track detected' : ''}
                </p>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleStartExport}
                disabled={!videoSrc || !metadata}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-sm bg-light-primary-container text-white font-label text-[14px] font-semibold hover:bg-light-primary disabled:opacity-45 disabled:cursor-not-allowed transition-colors duration-state-change"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Process &amp; Export Clean Video</span>
              </button>
            )}

            {exportProgress.status === 'error' && (
              <p className="font-body text-[12px] text-light-error text-center">
                {exportProgress.errorMessage || 'Export failed.'}
              </p>
            )}
          </div>

          <div className="p-2.5 rounded-sm bg-white border border-light-outline-variant flex flex-col gap-1 text-[12px] leading-[17px] text-light-on-surface-variant">
            <div className="flex items-center gap-1.5 text-light-on-surface font-label font-semibold">
              <Info className="w-3.5 h-3.5 text-light-primary shrink-0" aria-hidden="true" />
              <span>Browser Video Notes</span>
            </div>
            <p>
              Exports as <strong className="text-light-on-surface">{bestMime.label}</strong> at
              real-time playback speed using inverse alpha unblending (WebCodecs:{' '}
              {webCodecsAvailable ? 'available' : 'fallback'}). Audio is preserved where browser
              capture allows; HEVC/ProRes MOV files may require H.264/WebM.
            </p>
          </div>
        </article>
      </div>
    </div>
  );
}
