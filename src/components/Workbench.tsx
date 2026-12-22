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
  CloudUpload,
  Download,
  Film,
  Image as ImageIcon,
  MoveHorizontal,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { MODEL_PRESETS, type ModelPreset } from '../data/content';
import { useContainedSize } from '../lib/useContainedSize';
import { VideoWorkbench } from './VideoWorkbench';
import {
  applyWatermarkRemoval,
  autoDetectWatermark,
  computeTargetRegion,
  DEFAULT_SETTINGS,
  exportCanvasAsPng,
  formatBytes,
  generateSampleCanvas,
  getDimensionPreset,
  renderCornerLoupes,
  renderMainStage,
  type PreviewMode,
  type WatermarkSettings,
} from '../lib/watermark';

const PREVIEW_TABS: { mode: PreviewMode; label: string }[] = [
  { mode: 'cleaned', label: 'Cleaned' },
  { mode: 'original', label: 'Original' },
  { mode: 'split', label: 'Split' },
];

export function Workbench() {
  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeBeforeRef = useRef<HTMLCanvasElement | null>(null);
  const loupeAfterRef = useRef<HTMLCanvasElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Offscreen full-resolution buffers (never downscaled)
  const originalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cleanedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingSplitRef = useRef(false);

  const [mediaMode, setMediaMode] = useState<'image' | 'video'>('image');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('cleaned');
  const [splitPercent, setSplitPercent] = useState<number>(50);
  const [settings, setSettings] = useState<WatermarkSettings>(DEFAULT_SETTINGS);
  const [activePreset, setActivePreset] = useState<ModelPreset['id'] | 'auto' | 'custom'>('gemini');
  const [hasImage, setHasImage] = useState<boolean>(false);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: 1024,
    height: 1024,
  });
  const [sourceFilename, setSourceFilename] = useState<string>('');
  const [fileStatus, setFileStatus] = useState<string>('Processed 100% locally in your browser');
  const [fileError, setFileError] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [downloadFeedback, setDownloadFeedback] = useState<string>(
    'Exports at original resolution · Lossless PNG',
  );
  const [showReticle, setShowReticle] = useState<boolean>(true);
  const [imageVersion, setImageVersion] = useState<number>(0);

  const ensureBuffers = useCallback(() => {
    if (!originalCanvasRef.current) {
      originalCanvasRef.current = document.createElement('canvas');
    }
    if (!cleanedCanvasRef.current) {
      cleanedCanvasRef.current = document.createElement('canvas');
    }
    return {
      original: originalCanvasRef.current,
      cleaned: cleanedCanvasRef.current,
    };
  }, []);

  // Recompute cleaned canvas + loupes whenever source image or calibration settings change
  useEffect(() => {
    if (!hasImage || imageVersion === 0) return;
    const { original, cleaned } = ensureBuffers();
    if (!original.width || !original.height) return;

    const region = applyWatermarkRemoval(original, cleaned, settings);

    if (mainCanvasRef.current) {
      renderMainStage(mainCanvasRef.current, original, cleaned, previewMode, splitPercent);
    }
    if (loupeBeforeRef.current && loupeAfterRef.current) {
      renderCornerLoupes(
        loupeBeforeRef.current,
        loupeAfterRef.current,
        original,
        cleaned,
        region,
      );
    }
  }, [hasImage, imageVersion, settings, ensureBuffers, previewMode, splitPercent]);

  const runDetectionOnOriginal = useCallback(
    (original: HTMLCanvasElement, labelPrefix: string) => {
      const detection = autoDetectWatermark(original);
      setSettings((prev) => ({
        ...prev,
        posX: detection.settings.posX,
        posY: detection.settings.posY,
        size: detection.settings.size,
        strength: 100,
      }));
      setActivePreset(detection.detected ? 'auto' : 'gemini');
      setFileError(false);
      if (detection.detected) {
        const pct = Math.round(detection.confidence * 100);
        setFileStatus(
          `Auto-detected (${detection.settings.posX}, ${detection.settings.posY}) · ${detection.settings.size}px · ${pct}% — drag sliders to fine-tune`,
        );
      } else {
        setFileStatus(
          `${labelPrefix} · Could not detect watermark — using default preset (${detection.settings.size}px @ ${detection.settings.posX}, ${detection.settings.posY})`,
        );
      }
    },
    [],
  );

  const loadSampleImage = useCallback(() => {
    const { original } = ensureBuffers();
    const { width, height } = generateSampleCanvas(original);
    setDimensions({ width, height });
    setSourceFilename('gemini-sample.png');
    setHasImage(true);
    setDownloadFeedback('Exports at original resolution · Lossless PNG');
    runDetectionOnOriginal(original, 'Sample loaded');
    setImageVersion((v) => v + 1);
  }, [ensureBuffers, runDetectionOnOriginal]);

  const processFile = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      const validType = /^image\/(png|jpeg|webp)$/i.test(file.type);
      const validExt = /\.(png|jpe?g|webp)$/i.test(file.name);
      if (!validType && !validExt) {
        setFileError(true);
        setFileStatus('Please choose a PNG, JPG, or WebP image.');
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const { original } = ensureBuffers();
        original.width = img.naturalWidth;
        original.height = img.naturalHeight;
        const ctx = original.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, img.naturalWidth, img.naturalHeight);
          ctx.drawImage(img, 0, 0);
        }
        URL.revokeObjectURL(objectUrl);

        setDimensions({ width: img.naturalWidth, height: img.naturalHeight });
        setSourceFilename(file.name);
        setHasImage(true);
        setDownloadFeedback('Exports at original resolution · Lossless PNG');
        runDetectionOnOriginal(original, file.name);
        setImageVersion((v) => v + 1);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        setFileError(true);
        setFileStatus('Could not decode this image. Try another PNG, JPG, or WebP file.');
      };
      img.src = objectUrl;
    },
    [ensureBuffers, runDetectionOnOriginal],
  );

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    processFile(file);
    e.target.value = '';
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
    processFile(file);
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = (idx + dir + PREVIEW_TABS.length) % PREVIEW_TABS.length;
    setPreviewMode(PREVIEW_TABS[nextIdx].mode);
    document.getElementById(`tab-${PREVIEW_TABS[nextIdx].mode}`)?.focus();
  };

  const handleSliderChange = (key: keyof Omit<WatermarkSettings, 'smoothSeam'>, value: number) => {
    setActivePreset('custom');
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const applyPreset = (preset: ModelPreset) => {
    setActivePreset(preset.id);
    setSettings((prev) => ({
      ...prev,
      ...preset.settings,
    }));
  };

  const handleReset = () => {
    if (hasImage) {
      const dimPreset = getDimensionPreset(dimensions.width, dimensions.height);
      setActivePreset(dimPreset.size === 96 ? 'nanobanana' : 'gemini');
      setSettings({ ...dimPreset, strength: 100, smoothSeam: false });
      setFileStatus(
        `Reset to ${dimPreset.size}px template at (${dimPreset.posX}, ${dimPreset.posY})`,
      );
    } else {
      setActivePreset('gemini');
      setSettings(DEFAULT_SETTINGS);
    }
  };

  const handleDownload = async () => {
    if (!hasImage) return;
    const { cleaned } = ensureBuffers();
    if (!cleaned.width || !cleaned.height || isExporting) return;

    setIsExporting(true);
    try {
      const result = await exportCanvasAsPng(cleaned, sourceFilename || 'image.png');
      setDownloadFeedback(
        `Saved ${result.filename} (${result.width} × ${result.height} px · ${formatBytes(result.bytes)})`,
      );
    } catch {
      setDownloadFeedback('Export failed in this browser. Please try again.');
    } finally {
      setIsExporting(false);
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
    if (previewMode !== 'split' || !hasImage) return;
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

  const region = computeTargetRegion(dimensions.width, dimensions.height, settings);
  const reticleStyle = {
    left: `${(region.rx / Math.max(1, dimensions.width)) * 100}%`,
    top: `${(region.ry / Math.max(1, dimensions.height)) * 100}%`,
    width: `${Math.max(1.5, (region.rw / Math.max(1, dimensions.width)) * 100)}%`,
    height: `${Math.max(1.5, (region.rh / Math.max(1, dimensions.height)) * 100)}%`,
  };

  const containedSize = useContainedSize(
    stageContainerRef,
    dimensions.width,
    dimensions.height,
    480,
    hasImage && mediaMode === 'image',
  );

  const maxPosX = Math.max(120, Math.min(400, Math.round(dimensions.width * 0.28)));
  const maxPosY = Math.max(120, Math.min(400, Math.round(dimensions.height * 0.28)));
  const maxSize = Math.max(140, Math.min(320, Math.round(Math.min(dimensions.width, dimensions.height) * 0.28)));

  return (
    <section id="workbench" className="max-w-[1200px] mx-auto px-6 pt-8 pb-14">
      {/* Compact Left-Aligned Stitch Hero */}
      <div className="flex flex-col gap-3 mb-6 max-w-[760px]">
        <div className="inline-flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-mono text-[12px] font-medium">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>100% Client-Side</span>
          </span>
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FFFBFA] border border-light-outline-variant text-light-on-surface-variant font-mono text-[12px] font-medium">
            Free · No Signup · Zero Server Upload
          </span>
        </div>

        <h1 className="font-display text-[32px] leading-[38px] md:text-[40px] md:leading-[48px] font-bold tracking-[-0.025em] text-light-on-surface text-balance">
          Remove Gemini &amp; Nano Banana Watermarks Privately
        </h1>

        <p className="font-body text-[16px] leading-[24px] text-light-on-surface-variant max-w-[64ch]">
          Drop any PNG, JPG, WebP image or MP4, WebM, MOV video to remove the bottom-right sparkle
          via exact mathematical alpha unblending in your browser—zero blur, zero uploads.
        </p>
      </div>

      {/* Main Flat White Stitch Tool Card */}
      <div className="rounded-md bg-white border border-light-outline-variant p-6">
        {/* Top Row: Segmented Image / Video Mode Switch */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-6 border-b border-light-outline-variant">
          <div
            role="tablist"
            aria-label="Media format switch"
            className="inline-flex items-center p-1 rounded-sm bg-light-surface-container-low border border-light-outline-variant gap-1"
          >
            <button
              role="tab"
              type="button"
              aria-selected={mediaMode === 'image'}
              onClick={() => setMediaMode('image')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] font-label text-[13px] font-semibold transition-colors duration-state-change whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                mediaMode === 'image'
                  ? 'bg-white text-light-on-surface border border-light-outline-variant'
                  : 'border border-transparent text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 text-light-primary" aria-hidden="true" />
              <span>Image Mode</span>
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={mediaMode === 'video'}
              onClick={() => setMediaMode('video')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] font-label text-[13px] font-semibold transition-colors duration-state-change whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                mediaMode === 'video'
                  ? 'bg-white text-light-on-surface border border-light-outline-variant'
                  : 'border border-transparent text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <Film className="w-3.5 h-3.5 text-light-secondary" aria-hidden="true" />
              <span>Video Mode</span>
              <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-mono text-[10px] leading-none font-medium">
                Veo / Flow
              </span>
            </button>
          </div>

          <span className="font-mono text-[12px] text-light-on-surface-variant hidden sm:inline">
            {mediaMode === 'image'
              ? 'Alpha unblending · Auto-detect enabled'
              : 'Frame-by-frame local processing'}
          </span>
        </div>

        {mediaMode === 'video' ? (
          <VideoWorkbench />
        ) : (
          /* 7fr / 5fr Flat Studio Grid */
          <div className="workbench-grid">
            {/* LEFT: Preview Column */}
            <div className="flex flex-col gap-3 min-w-0">
              {/* Preview Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="tablist"
                  aria-label="Preview mode"
                  className="inline-flex items-center p-0.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant gap-0.5"
                >
                  {PREVIEW_TABS.map((tab, idx) => {
                    const selected = previewMode === tab.mode;
                    return (
                      <button
                        key={tab.mode}
                        role="tab"
                        id={`tab-${tab.mode}`}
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
                    {hasImage ? `${dimensions.width} × ${dimensions.height} px` : 'No image loaded'}
                  </span>
                  <button
                    type="button"
                    onClick={loadSampleImage}
                    className="px-2.5 py-1 rounded-sm bg-[#FFFBFA] border border-light-outline-variant text-light-on-surface font-label text-[12px] font-semibold hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                  >
                    Load Sample
                  </button>
                </div>
              </div>

              {/* Hidden file input reused by drop zone and replace button */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="sr-only"
              />

              {/* Preview Stage / Empty Drop Zone */}
              <div
                ref={stageContainerRef}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`relative rounded-md overflow-hidden transition-colors duration-state-change ${
                  hasImage
                    ? isDragOver
                      ? 'bg-light-secondary-container/40 border border-light-secondary p-3 flex flex-col items-center justify-center'
                      : 'bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col items-center justify-center'
                    : isDragOver
                      ? 'bg-light-secondary-container/40 border-2 border-dashed border-light-secondary min-h-[360px] flex items-center justify-center cursor-pointer'
                      : 'bg-[#FFFBFA] border-2 border-dashed border-light-outline hover:border-light-primary/60 hover:bg-light-surface-container-low/60 min-h-[360px] flex items-center justify-center cursor-pointer'
                }`}
                onClick={!hasImage ? () => fileInputRef.current?.click() : undefined}
                role={!hasImage ? 'button' : undefined}
                tabIndex={!hasImage ? 0 : undefined}
                aria-label={!hasImage ? 'Drop PNG, JPG or WebP image here or click to browse files' : undefined}
                onKeyDown={
                  !hasImage
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }
                    : undefined
                }
              >
                {!hasImage ? (
                  <div className="flex flex-col items-center justify-center gap-2 p-8 text-center">
                    <div className="w-11 h-11 rounded-md bg-light-surface-container-low border border-light-outline-variant flex items-center justify-center text-light-primary mb-1">
                      <CloudUpload className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <p className="font-headline text-[16px] font-semibold text-light-on-surface">
                      Drop PNG, JPG or WebP image here
                    </p>
                    <p className="font-body text-[13px] text-light-on-surface-variant">
                      or click to browse files · Processed 100% locally
                    </p>
                    {fileError && (
                      <p className="font-body text-[13px] text-light-error mt-1">{fileStatus}</p>
                    )}
                  </div>
                ) : (
                  <>
                    {isDragOver && (
                      <div className="pointer-events-none absolute inset-3 z-20 rounded-md border-2 border-dashed border-light-secondary bg-white/90 flex flex-col items-center justify-center gap-1">
                        <CloudUpload className="w-7 h-7 text-light-secondary" aria-hidden="true" />
                        <span className="font-headline text-[15px] font-semibold text-light-on-surface">
                          Drop image to replace &amp; auto-detect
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
                          : { aspectRatio: `${dimensions.width} / ${dimensions.height}`, maxHeight: '456px' }
                      }
                      className={`relative shrink-0 max-w-full rounded-[4px] overflow-hidden border border-light-outline-variant bg-white select-none ${
                        previewMode === 'split' ? 'cursor-ew-resize touch-none' : ''
                      }`}
                    >
                      <canvas
                        ref={mainCanvasRef}
                        className="w-full h-full block"
                        aria-label="Before and after watermark removal preview"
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

              {/* Split slider control */}
              {hasImage && previewMode === 'split' && (
                <div className="flex items-center gap-3 px-1">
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
                    aria-label="Before and after split position"
                    className="studio-slider flex-1"
                  />
                  <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-light-on-surface-variant shrink-0">
                    Cleaned
                  </span>
                </div>
              )}

              {/* Compact Status Line & Replace Trigger */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-sm bg-[#FFFBFA] border border-light-outline-variant">
                <span
                  className={`font-body text-[13px] leading-[18px] min-w-0 truncate ${
                    fileError ? 'text-light-error' : 'text-light-on-surface-variant'
                  }`}
                >
                  {fileStatus}
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-white border border-light-outline-variant text-light-on-surface font-label text-[12px] font-semibold hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  <Upload className="w-3.5 h-3.5 text-light-primary" aria-hidden="true" />
                  <span>{hasImage ? 'Replace Image' : 'Browse File'}</span>
                </button>
              </div>
            </div>

            {/* RIGHT: Loupe (4x) + Calibration */}
            <div className="flex flex-col gap-4 min-w-0">
              {/* Bottom-Right Loupe (4x) */}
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
                      {hasImage ? (
                        <canvas
                          ref={loupeBeforeRef}
                          width={160}
                          height={160}
                          className="w-full h-full block"
                          aria-label="Zoomed corner before watermark removal"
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
                      {hasImage ? (
                        <canvas
                          ref={loupeAfterRef}
                          width={160}
                          height={160}
                          className="w-full h-full block"
                          aria-label="Zoomed corner after watermark removal"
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

              {/* Calibration Card */}
              <article className="rounded-md bg-[#FFFBFA] border border-light-outline-variant p-5 flex flex-col gap-4">
                <header className="flex items-center justify-between gap-2">
                  <h2 className="font-headline text-[15px] leading-[20px] font-semibold text-light-on-surface">
                    Calibration
                  </h2>
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={!hasImage}
                    className="inline-flex items-center gap-1 font-label text-[12px] font-semibold text-light-primary hover:underline disabled:opacity-40 disabled:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-sm"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                </header>

                {/* Preset Pills */}
                <div className="flex flex-wrap items-center gap-2">
                  {MODEL_PRESETS.map((preset) => {
                    const isActive = activePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={!hasImage}
                        aria-pressed={isActive}
                        onClick={() => applyPreset(preset)}
                        className={`px-3 py-1 rounded-full border font-label text-[12px] font-semibold transition-colors duration-state-change whitespace-nowrap disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                          isActive && hasImage
                            ? 'bg-light-primary text-white border-light-primary'
                            : 'bg-white text-light-on-surface-variant border-light-outline-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  {hasImage && activePreset === 'auto' && (
                    <span className="px-2.5 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container font-mono text-[11px] font-medium">
                      Auto-Detected
                    </span>
                  )}
                </div>

                {/* Sliders */}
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
                      disabled={!hasImage}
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
                      disabled={!hasImage}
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
                      disabled={!hasImage}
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
                      disabled={!hasImage}
                      value={settings.strength}
                      onChange={(e) => handleSliderChange('strength', parseInt(e.target.value, 10))}
                      className="studio-slider w-full"
                    />
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-body text-[13px] text-light-on-surface-variant hover:text-light-on-surface">
                      <input
                        type="checkbox"
                        disabled={!hasImage}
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
                        disabled={!hasImage}
                        checked={showReticle}
                        onChange={(e) => setShowReticle(e.target.checked)}
                        className="w-3.5 h-3.5 rounded-[3px] border-light-outline accent-light-secondary disabled:opacity-45"
                      />
                      <span>Show target box</span>
                    </label>
                  </div>
                </div>

                {/* Download CTA */}
                <div className="pt-3 border-t border-light-outline-variant flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={handleDownload}
                    disabled={!hasImage || isExporting}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-sm bg-light-primary-container text-white font-label text-[14px] font-semibold hover:bg-light-primary disabled:opacity-45 disabled:cursor-not-allowed transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>{isExporting ? 'Exporting PNG…' : 'Download Clean PNG'}</span>
                  </button>
                  <p className="font-mono text-[11px] text-light-on-surface-variant text-center">
                    {downloadFeedback}
                  </p>
                </div>
              </article>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
