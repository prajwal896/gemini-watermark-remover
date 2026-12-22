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
  ShieldCheck,
  Upload,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import {
  applyWatermarkHealingToContext,
  computeTargetRegion,
  formatBytes,
  renderCornerLoupes,
  type PreviewMode,
  type WatermarkSettings,
} from '../lib/watermark';
import {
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
  id: string;
  label: string;
  settings: WatermarkSettings;
}

const VIDEO_PRESETS: VideoPreset[] = [
  {
    id: 'veo',
    label: 'Veo / Flow (Video)',
    settings: { posX: 24, posY: 24, size: 48, strength: 100, smoothSeam: true },
  },
  {
    id: 'gemini',
    label: 'Gemini / Imagen',
    settings: { posX: 24, posY: 24, size: 48, strength: 100, smoothSeam: false },
  },
  {
    id: 'nanobanana',
    label: 'Nano Banana',
    settings: { posX: 18, posY: 18, size: 40, strength: 110, smoothSeam: true },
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
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const offscreenOriginalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const exportSessionRef = useRef<VideoExportSession | null>(null);
  const draggingSplitRef = useRef(false);

  const [previewMode, setPreviewMode] = useState<PreviewMode>('cleaned');
  const [splitPercent, setSplitPercent] = useState<number>(50);
  const [settings, setSettings] = useState<WatermarkSettings>({
    posX: 24,
    posY: 24,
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
  const [fileStatus, setFileStatus] = useState<string>('No video loaded');
  const [showReticle, setShowReticle] = useState<boolean>(true);
  const [isGeneratingSample, setIsGeneratingSample] = useState<boolean>(false);

  // Export states
  const [exportProgress, setExportProgress] = useState<ExportProgress>({
    status: 'idle',
    percent: 0,
    currentTime: 0,
    totalTime: 0,
  });

  const bestMime = getSupportedVideoMimeType();
  const webCodecsAvailable = isWebCodecsSupported();

  // Draw current video frame to main canvas and update 4x loupe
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

    // Ensure offscreen original frame buffer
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
      applyWatermarkHealingToContext(ctx, w, h, settings);
    } else {
      // Split mode
      ctx.drawImage(video, 0, 0, w, h);
      applyWatermarkHealingToContext(ctx, w, h, settings);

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

    // Update loupe canvases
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

  // Video playback continuous rendering loop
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

  // Re-render frame when paused and calibration sliders change
  useEffect(() => {
    if (videoRef.current && videoRef.current.paused) {
      renderCurrentFrame();
    }
  }, [settings, previewMode, splitPercent, renderCurrentFrame]);

  // Load a video file into the player
  const loadVideoFile = useCallback(
    async (file: File) => {
      setFileError(null);

      // Validate video format
      const validTypes = ['video/mp4', 'video/webm', 'video/quicktime'];
      const validExts = /\.(mp4|webm|mov)$/i;
      if (!validTypes.includes(file.type) && !validExts.test(file.name)) {
        setFileError('Unsupported file type. Please upload an MP4, WebM, or MOV video.');
        return;
      }

      // Clean up previous blob URL
      if (videoSrc && videoSrc.startsWith('blob:')) {
        URL.revokeObjectURL(videoSrc);
      }
      if (exportProgress.outputUrl && exportProgress.outputUrl.startsWith('blob:')) {
        URL.revokeObjectURL(exportProgress.outputUrl);
      }

      const url = URL.createObjectURL(file);
      setVideoSrc(url);
      setFileStatus(`${file.name} · Loaded locally`);
      setExportProgress({ status: 'idle', percent: 0, currentTime: 0, totalTime: 0 });

      // Create temporary video element to extract metadata safely
      const tempVideo = document.createElement('video');
      tempVideo.src = url;
      tempVideo.preload = 'metadata';

      tempVideo.onloadedmetadata = async () => {
        const hasAudio = await inspectVideoAudio(tempVideo);
        setDuration(tempVideo.duration || 0);
        setMetadata({
          name: file.name,
          width: tempVideo.videoWidth,
          height: tempVideo.videoHeight,
          duration: tempVideo.duration || 0,
          size: file.size,
          type: file.type || 'video/mp4',
          hasAudio,
        });

        // Set dimensions on main player once ready
        if (videoRef.current) {
          videoRef.current.currentTime = 0;
          setCurrentTime(0);
        }
      };

      tempVideo.onerror = () => {
        setFileError(
          'Could not decode this video in this browser. MOV files with HEVC or Apple ProRes codecs may need to be remuxed/converted to standard H.264 or WebM.',
        );
      };
    },
    [videoSrc, exportProgress.outputUrl],
  );

  // Load sample video
  const handleLoadSample = async () => {
    setIsGeneratingSample(true);
    setFileError(null);
    try {
      const { file } = await generateSampleVideo();
      await loadVideoFile(file);
      setActivePreset('veo');
      setSettings(VIDEO_PRESETS[0].settings);
      setFileStatus('Sample Veo video generated · Ready for preview');
    } catch {
      setFileError('Could not generate sample video in this browser.');
    } finally {
      setIsGeneratingSample(false);
    }
  };

  // Drag and drop handlers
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

  // Play / Pause toggle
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

  // Video scrubber seek
  const handleSeek = (time: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = time;
    setCurrentTime(time);
    renderCurrentFrame();
  };

  // Tab navigation
  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = (idx + dir + PREVIEW_TABS.length) % PREVIEW_TABS.length;
    setPreviewMode(PREVIEW_TABS[nextIdx].mode);
    document.getElementById(`vtab-${PREVIEW_TABS[nextIdx].mode}`)?.focus();
  };

  // Calibration slider change
  const handleSliderChange = (key: keyof WatermarkSettings, value: number) => {
    setActivePreset('custom');
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const applyPreset = (preset: VideoPreset) => {
    setActivePreset(preset.id);
    setSettings(preset.settings);
  };

  const handleReset = () => {
    setActivePreset('veo');
    setSettings(VIDEO_PRESETS[0].settings);
  };

  // Interactive pointer drag for the Split divider on the canvas
  const updateSplitFromPointer = (clientX: number) => {
    const box = stageBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    setSplitPercent(Math.round(pct * 10) / 10);
  };

  const handleStagePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (previewMode !== 'split') return;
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

  // Export start
  const handleStartExport = async () => {
    if (!videoSrc || !metadata) return;

    // Pause preview player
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

  // Export cancel
  const handleCancelExport = () => {
    if (exportSessionRef.current) {
      exportSessionRef.current.cancel();
      exportSessionRef.current = null;
    }
  };

  // Download export
  const handleDownloadExport = () => {
    if (!exportProgress.outputUrl || !exportProgress.outputName) return;
    const link = document.createElement('a');
    link.href = exportProgress.outputUrl;
    link.download = exportProgress.outputName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Target box overlay style
  const targetW = metadata?.width || 1280;
  const targetH = metadata?.height || 720;
  const region = computeTargetRegion(targetW, targetH, settings);
  const reticleStyle = {
    left: `${(region.rx / targetW) * 100}%`,
    top: `${(region.ry / targetH) * 100}%`,
    width: `${Math.max(1.5, (region.rw / targetW) * 100)}%`,
    height: `${Math.max(1.5, (region.rh / targetH) * 100)}%`,
  };

  // Max slider ranges
  const maxPosX = Math.max(96, Math.min(400, Math.round(targetW * 0.25)));
  const maxPosY = Math.max(96, Math.min(400, Math.round(targetH * 0.25)));
  const maxSize = Math.max(128, Math.min(320, Math.round(Math.min(targetW, targetH) * 0.25)));

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Hidden real video element for preview playback */}
      {videoSrc && (
        <video
          ref={videoRef}
          src={videoSrc}
          playsInline
          muted={isMuted}
          crossOrigin="anonymous"
          onEnded={() => {
            setIsPlaying(false);
            renderCurrentFrame();
          }}
          onSeeked={renderCurrentFrame}
          className="sr-only"
        />
      )}

      {/* Two-Column Video Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Left Column: Dropzone, Canvas Preview Stage & Playback Controls */}
        <div className="lg:col-span-7 flex flex-col gap-gutter-md">
          <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
            {/* Workbench Toolbar */}
            <div className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
              <div
                role="tablist"
                aria-label="Video preview mode"
                className="inline-flex items-center p-gutter-xs rounded-md bg-light-surface-container border border-light-outline-variant gap-gutter-xs"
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
                      className={`px-gutter-md py-1.5 rounded-sm font-body text-label-lg transition-colors duration-state-change whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                        selected
                          ? 'bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant'
                          : 'border border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-gutter-sm">
                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                  {metadata
                    ? `${metadata.width} × ${metadata.height} px · ${formatDuration(metadata.duration)}`
                    : 'No video'}
                </span>
                <button
                  type="button"
                  onClick={handleLoadSample}
                  disabled={isGeneratingSample}
                  className="px-gutter-sm py-1.5 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-label-md hover:bg-light-surface-container transition-colors duration-state-change whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-60"
                >
                  {isGeneratingSample ? 'Generating…' : 'Load Sample Video'}
                </button>
              </div>
            </div>

            {/* Interactive Video Preview Stage */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`relative p-gutter-md flex flex-col items-center justify-center min-h-[340px] sm:min-h-[420px] transition-colors duration-state-change ${
                isDragOver ? 'bg-light-secondary-container/40' : 'bg-light-surface-container-high'
              }`}
            >
              {isDragOver && (
                <div className="pointer-events-none absolute inset-3 z-20 rounded-md border-2 border-dashed border-light-secondary bg-light-surface-container-lowest/90 flex flex-col items-center justify-center gap-gutter-xs">
                  <CloudUpload className="w-8 h-8 text-light-secondary" aria-hidden="true" />
                  <span className="font-headline text-title-md text-light-on-surface">
                    Drop MP4, WebM, or MOV to strip watermark locally
                  </span>
                </div>
              )}

              {/* Stage Box */}
              <div
                ref={stageBoxRef}
                onPointerDown={handleStagePointerDown}
                onPointerMove={handleStagePointerMove}
                onPointerUp={handleStagePointerUp}
                onPointerCancel={handleStagePointerUp}
                style={{
                  aspectRatio: metadata ? `${metadata.width} / ${metadata.height}` : '16 / 9',
                }}
                className={`relative w-full max-w-xl max-h-[500px] rounded-sm overflow-hidden border border-light-outline-variant bg-light-surface-container-lowest select-none flex items-center justify-center ${
                  previewMode === 'split' ? 'cursor-ew-resize touch-none' : ''
                }`}
              >
                {videoSrc ? (
                  <>
                    <canvas
                      ref={mainCanvasRef}
                      className="w-full h-full block object-contain"
                      aria-label="Live video preview with watermark healing"
                    />

                    {/* Split Divider Overlay */}
                    {previewMode === 'split' && (
                      <div
                        className="pointer-events-none absolute inset-y-0 w-0.5 bg-light-primary"
                        style={{ left: `${splitPercent}%` }}
                      >
                        <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 px-1.5 py-1 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center shadow-sm">
                          <MoveHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                        </div>
                      </div>
                    )}

                    {/* Target Reticle */}
                    {showReticle && (
                      <div
                        className="pointer-events-none absolute border-2 border-light-secondary rounded-sm"
                        style={reticleStyle}
                        aria-hidden="true"
                      />
                    )}
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-gutter-sm p-gutter-lg text-center">
                    <Film className="w-12 h-12 text-light-outline" aria-hidden="true" />
                    <span className="font-headline text-title-md text-light-on-surface">
                      Drop an MP4, WebM, or MOV video here
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant max-w-sm">
                      strip the bottom-right Gemini or Veo sparkle watermark entirely inside your browser
                    </span>
                  </div>
                )}
              </div>

              {/* Video Playback Controls Bar */}
              {videoSrc && (
                <div className="w-full max-w-xl mt-gutter-md p-gutter-sm rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs">
                  {/* Scrubber */}
                  <div className="flex items-center gap-gutter-sm">
                    <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums min-w-[42px] text-right">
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
                    <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums min-w-[42px]">
                      {formatDuration(duration)}
                    </span>
                  </div>

                  {/* Play / Pause, Mute, and Split controls */}
                  <div className="flex items-center justify-between gap-gutter-sm pt-1">
                    <div className="flex items-center gap-gutter-xs">
                      <button
                        type="button"
                        onClick={togglePlay}
                        aria-label={isPlaying ? 'Pause video' : 'Play video'}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      >
                        {isPlaying ? (
                          <Pause className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Play className="w-4 h-4 ml-0.5" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsMuted((prev) => !prev)}
                        aria-label={isMuted ? 'Unmute video audio' : 'Mute video audio'}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      >
                        {isMuted ? (
                          <VolumeX className="w-4 h-4 text-light-on-surface-variant" aria-hidden="true" />
                        ) : (
                          <Volume2 className="w-4 h-4 text-light-primary" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    {previewMode === 'split' && (
                      <div className="flex items-center gap-gutter-sm text-body-sm text-light-on-surface-variant">
                        <span>Original</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={splitPercent}
                          onChange={(e) => setSplitPercent(parseFloat(e.target.value))}
                          aria-label="Split preview position"
                          className="studio-slider w-28"
                        />
                        <span>Cleaned</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Drag-and-drop prompt bar */}
              <div className="w-full max-w-xl mt-gutter-md flex flex-col sm:flex-row items-center justify-between gap-gutter-md p-gutter-md rounded-md bg-light-surface-container-lowest border border-dashed border-light-outline">
                <div className="flex items-center gap-gutter-sm min-w-0">
                  <CloudUpload
                    className={`w-[22px] h-[22px] shrink-0 ${
                      fileError ? 'text-light-error' : 'text-light-primary'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="flex flex-col min-w-0">
                    <span className="font-body text-label-lg text-light-on-surface">
                      Drag &amp; drop MP4, WebM, or MOV
                    </span>
                    <span
                      className={`font-body text-body-sm truncate ${
                        fileError ? 'text-light-error' : 'text-light-on-surface-variant'
                      }`}
                    >
                      {fileError || fileStatus}
                    </span>
                  </div>
                </div>

                <label className="shrink-0 cursor-pointer inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2.5 rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap focus-within:ring-2 focus-within:ring-light-primary focus-within:ring-offset-2">
                  <Upload className="w-[18px] h-[18px]" aria-hidden="true" />
                  <span>Upload Video</span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                    onChange={handleFileInputChange}
                    className="sr-only"
                  />
                </label>
              </div>

              {/* Long video duration warning if over 2.5 minutes */}
              {metadata && metadata.duration > 150 && (
                <div className="w-full max-w-xl mt-gutter-sm p-gutter-sm rounded-sm bg-light-surface-container border border-light-outline-variant flex items-center gap-gutter-sm text-body-sm text-light-on-surface-variant">
                  <AlertCircle className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                  <span>
                    This video is {formatDuration(metadata.duration)} long. Because processing is 100%
                    client-side in the browser, export takes approximately the full duration of playback.
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Zoomed Loupe + Video Calibration Sliders + Export / Download */}
        <div className="lg:col-span-5 flex flex-col gap-gutter-md">
          {/* Zoomed Corner Loupe Card */}
          <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <header className="flex items-start justify-between gap-gutter-sm">
              <div className="min-w-0 flex-1">
                <h2 className="font-body text-title-md text-light-on-surface">
                  Bottom-Right Loupe (4×)
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant text-balance">
                  Live frame healing inspection
                </p>
              </div>
              <span className="shrink-0 px-gutter-sm py-1 rounded-sm bg-light-secondary-container text-light-on-secondary-container font-mono text-mono-sm tabular-nums">
                400%
              </span>
            </header>

            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-md text-light-on-surface-variant">
                  Before (Watermark)
                </span>
                <div className="aspect-square rounded-sm overflow-hidden border border-light-outline-variant bg-light-surface-container-low flex items-center justify-center">
                  <canvas
                    ref={loupeBeforeRef}
                    width={160}
                    height={160}
                    className="w-full h-full block"
                    aria-label="Video corner before watermark removal"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-md text-light-secondary">
                  After (Healed)
                </span>
                <div className="aspect-square rounded-sm overflow-hidden border border-light-secondary bg-light-surface-container-low flex items-center justify-center">
                  <canvas
                    ref={loupeAfterRef}
                    width={160}
                    height={160}
                    className="w-full h-full block"
                    aria-label="Video corner after watermark removal"
                  />
                </div>
              </div>
            </div>
          </article>

          {/* Video Calibration Sliders Card */}
          <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-body text-title-md text-light-on-surface">Video Calibration</h2>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-gutter-xs shrink-0 px-gutter-sm py-1 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-body text-label-md hover:bg-light-surface-container transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            </header>

            {/* Presets */}
            <div className="flex flex-wrap items-center gap-gutter-xs">
              {VIDEO_PRESETS.map((preset) => {
                const isActive = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => applyPreset(preset)}
                    className={`px-gutter-sm py-1 rounded-sm border font-body text-label-md transition-colors duration-state-change whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                      isActive
                        ? 'bg-light-surface-container text-light-on-surface border-light-outline'
                        : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant hover:bg-light-surface-container hover:text-light-on-surface'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Sliders */}
            <div className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-body text-label-md text-light-on-surface">
                    Position X (Right Margin)
                  </span>
                  <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                    {settings.posX} px
                  </span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={maxPosX}
                  step={1}
                  value={Math.min(settings.posX, maxPosX)}
                  onChange={(e) => handleSliderChange('posX', parseInt(e.target.value, 10))}
                  className="studio-slider w-full"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-body text-label-md text-light-on-surface">
                    Position Y (Bottom Margin)
                  </span>
                  <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                    {settings.posY} px
                  </span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={maxPosY}
                  step={1}
                  value={Math.min(settings.posY, maxPosY)}
                  onChange={(e) => handleSliderChange('posY', parseInt(e.target.value, 10))}
                  className="studio-slider w-full"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-body text-label-md text-light-on-surface">
                    Watermark Size
                  </span>
                  <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                    {settings.size} px
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={maxSize}
                  step={1}
                  value={Math.min(settings.size, maxSize)}
                  onChange={(e) => handleSliderChange('size', parseInt(e.target.value, 10))}
                  className="studio-slider w-full"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-body text-label-md text-light-on-surface">
                    Removal Strength
                  </span>
                  <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                    {settings.strength}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={150}
                  step={1}
                  value={settings.strength}
                  onChange={(e) => handleSliderChange('strength', parseInt(e.target.value, 10))}
                  className="studio-slider w-full"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-1">
                <label className="inline-flex items-center gap-gutter-xs cursor-pointer font-body text-body-sm text-light-on-surface-variant hover:text-light-on-surface">
                  <input
                    type="checkbox"
                    checked={settings.smoothSeam}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, smoothSeam: e.target.checked }))
                    }
                    className="w-4 h-4 rounded-sm border-light-outline text-light-primary accent-light-primary focus-visible:ring-2 focus-visible:ring-light-primary"
                  />
                  <span>Smooth video compression halos</span>
                </label>

                <label className="inline-flex items-center gap-gutter-xs cursor-pointer font-body text-body-sm text-light-on-surface-variant hover:text-light-on-surface">
                  <input
                    type="checkbox"
                    checked={showReticle}
                    onChange={(e) => setShowReticle(e.target.checked)}
                    className="w-4 h-4 rounded-sm border-light-outline text-light-secondary accent-light-secondary focus-visible:ring-2 focus-visible:ring-light-secondary"
                  />
                  <span>Show target box</span>
                </label>
              </div>
            </div>

            {/* Video Export Card & Progress Controls */}
            <div className="pt-gutter-sm border-t border-light-outline-variant flex flex-col gap-gutter-sm">
              {exportProgress.status === 'processing' || exportProgress.status === 'preparing' || exportProgress.status === 'finishing' ? (
                <div className="flex flex-col gap-gutter-sm p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant">
                  <div className="flex items-center justify-between">
                    <span className="font-headline text-title-md text-light-on-surface">
                      {exportProgress.status === 'preparing'
                        ? 'Preparing video stream…'
                        : exportProgress.status === 'finishing'
                          ? 'Finalizing video file…'
                          : `Exporting frame-by-frame (${exportProgress.percent}%)`}
                    </span>
                    <button
                      type="button"
                      onClick={handleCancelExport}
                      className="inline-flex items-center gap-1 text-light-error font-body text-label-md hover:underline"
                    >
                      <XCircle className="w-4 h-4" aria-hidden="true" />
                      <span>Cancel</span>
                    </button>
                  </div>

                  {/* Progress bar */}
                  <div className="w-full h-2.5 rounded-full bg-light-surface-container-high overflow-hidden">
                    <div
                      className="h-full bg-light-primary transition-all duration-150 ease-out"
                      style={{ width: `${exportProgress.percent}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-mono-sm font-mono text-light-on-surface-variant tabular-nums">
                    <span>
                      {formatDuration(exportProgress.currentTime)} / {formatDuration(exportProgress.totalTime)}
                    </span>
                    <span>100% Client-Side Encoding</span>
                  </div>
                </div>
              ) : exportProgress.status === 'completed' ? (
                <div className="flex flex-col gap-gutter-sm">
                  <button
                    type="button"
                    onClick={handleDownloadExport}
                    className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 rounded-md bg-light-secondary text-light-on-secondary font-body text-label-lg hover:opacity-90 transition-opacity duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary focus-visible:ring-offset-2"
                  >
                    <Download className="w-5 h-5" aria-hidden="true" />
                    <span>Download Clean Video ({exportProgress.outputFormat?.toUpperCase()})</span>
                  </button>

                  <div className="flex flex-col items-center gap-0.5 text-center">
                    <p className="font-mono text-mono-sm text-light-secondary tabular-nums">
                      {exportProgress.outputName} · {exportProgress.outputBytes ? formatBytes(exportProgress.outputBytes) : ''}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setExportProgress({
                          status: 'idle',
                          percent: 0,
                          currentTime: 0,
                          totalTime: 0,
                        })
                      }
                      className="text-body-sm text-light-primary hover:underline mt-1"
                    >
                      Export again with new calibration
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleStartExport}
                  disabled={!videoSrc || !metadata}
                  className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container disabled:opacity-50 transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2"
                >
                  <Download className="w-5 h-5" aria-hidden="true" />
                  <span>Process &amp; Export Cleaned Video</span>
                </button>
              )}

              {exportProgress.status === 'error' && (
                <p className="font-body text-body-sm text-light-error text-center">
                  {exportProgress.errorMessage || 'Export failed. Please try again.'}
                </p>
              )}
            </div>

            {/* Honest Technical Limitations & Browser Notes */}
            <div className="p-gutter-sm rounded-sm bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1.5 text-body-sm text-light-on-surface-variant">
              <div className="flex items-center gap-gutter-xs text-light-on-surface font-headline text-label-md">
                <Info className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                <span>Browser Video Processing Details</span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-xs">
                <li>
                  <strong>Output Format:</strong> {bestMime.label} (determined by your browser&apos;s MediaRecorder codec support).
                </li>
                <li>
                  <strong>Audio Track:</strong> Preserved where allowed by your browser via WebAudio/captureStream routing. Never uploaded.
                </li>
                <li>
                  <strong>Processing Speed:</strong> Real-time frame processing (runs at playback speed locally).
                </li>
                <li>
                  <strong>Engine:</strong> HTML5 Canvas edge-aware Laplace inpainting with MediaRecorder (WebCodecs support: {webCodecsAvailable ? 'Active' : 'Fallback mode'}).
                </li>
              </ul>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
