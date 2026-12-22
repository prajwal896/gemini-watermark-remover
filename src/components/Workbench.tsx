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
import { VideoWorkbench } from './VideoWorkbench';
import {
  applyWatermarkHealing,
  computeTargetRegion,
  DEFAULT_SETTINGS,
  exportCanvasAsPng,
  formatBytes,
  generateSampleCanvas,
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
  const [activePreset, setActivePreset] = useState<ModelPreset['id'] | 'custom'>('gemini');
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: 1024,
    height: 1024,
  });
  const [sourceFilename, setSourceFilename] = useState<string>('gemini-sample.png');
  const [fileStatus, setFileStatus] = useState<string>('Sample Gemini image loaded · Processed locally');
  const [fileError, setFileError] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [downloadFeedback, setDownloadFeedback] = useState<string>(
    'Exports at original resolution · Lossless PNG',
  );
  const [showReticle, setShowReticle] = useState<boolean>(true);
  const [imageVersion, setImageVersion] = useState<number>(0);

  // Lazily initialize offscreen canvases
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
    if (imageVersion === 0) return;
    const { original, cleaned } = ensureBuffers();
    if (!original.width || !original.height) return;

    const region = applyWatermarkHealing(original, cleaned, settings);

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
  }, [imageVersion, settings, ensureBuffers, previewMode, splitPercent]);

  const loadSampleImage = useCallback(() => {
    const { original } = ensureBuffers();
    const { width, height } = generateSampleCanvas(original);
    setDimensions({ width, height });
    setSourceFilename('gemini-sample.png');
    setSettings(DEFAULT_SETTINGS);
    setActivePreset('gemini');
    setFileError(false);
    setFileStatus('Sample Gemini image loaded · Processed locally');
    setDownloadFeedback('Exports at original resolution · Lossless PNG');
    setImageVersion((v) => v + 1);
  }, [ensureBuffers]);

  // Load sample image on initial mount
  useEffect(() => {
    loadSampleImage();
  }, [loadSampleImage]);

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
        setFileError(false);
        setFileStatus(`${file.name} · Processed locally`);
        setDownloadFeedback('Exports at original resolution · Lossless PNG');
        setImageVersion((v) => v + 1);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        setFileError(true);
        setFileStatus('Could not decode this image. Try another PNG, JPG, or WebP file.');
      };
      img.src = objectUrl;
    },
    [ensureBuffers],
  );

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    processFile(file);
    // Reset value so re-selecting the same file triggers onChange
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
    const nextBtn = document.getElementById(`tab-${PREVIEW_TABS[nextIdx].mode}`);
    nextBtn?.focus();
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
    setActivePreset('gemini');
    setSettings(DEFAULT_SETTINGS);
  };

  const handleDownload = async () => {
    const { cleaned } = ensureBuffers();
    if (!cleaned.width || !cleaned.height || isExporting) return;

    setIsExporting(true);
    try {
      const result = await exportCanvasAsPng(cleaned, sourceFilename);
      setDownloadFeedback(
        `Saved ${result.filename} (${result.width} × ${result.height} px · ${formatBytes(result.bytes)})`,
      );
    } catch {
      setDownloadFeedback('Export failed in this browser. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  // Interactive pointer drag for the Split divider right on the preview canvas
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

  // Compute exact overlay reticle coordinates relative to the image's native dimensions
  const region = computeTargetRegion(dimensions.width, dimensions.height, settings);
  const reticleStyle = {
    left: `${(region.rx / Math.max(1, dimensions.width)) * 100}%`,
    top: `${(region.ry / Math.max(1, dimensions.height)) * 100}%`,
    width: `${Math.max(1.5, (region.rw / Math.max(1, dimensions.width)) * 100)}%`,
    height: `${Math.max(1.5, (region.rh / Math.max(1, dimensions.height)) * 100)}%`,
  };

  // Dynamic upper bounds for very high-resolution images while keeping exact Stitch defaults on 1024px
  const maxPosX = Math.max(96, Math.min(400, Math.round(dimensions.width * 0.25)));
  const maxPosY = Math.max(96, Math.min(400, Math.round(dimensions.height * 0.25)));
  const maxSize = Math.max(128, Math.min(320, Math.round(Math.min(dimensions.width, dimensions.height) * 0.25)));

  return (
    <section id="workbench" className="max-w-6xl mx-auto px-page-margin pt-gutter-xl pb-section">
      {/* Hero Intro */}
      <div className="flex flex-col gap-gutter-md mb-gutter-xl max-w-3xl">
        <div className="inline-flex flex-wrap items-center gap-gutter-sm">
          <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container font-body text-label-md">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>100% Client-Side</span>
          </span>
          <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant font-body text-label-md">
            <span>Free · No Signup · Zero Server Upload</span>
          </span>
        </div>

        <h1 className="font-display text-display-lg-mobile md:text-display-lg text-light-on-surface text-balance">
          Remove Gemini &amp; Nano Banana Watermarks Privately
        </h1>

        <p className="font-body text-body-lg text-light-on-surface-variant text-pretty max-w-prose">
          Drop any PNG, JPG, WebP image or MP4, WebM, MOV video to remove the bottom-right sparkle
          watermark directly in your browser using edge-aware Laplace inpainting and
          gradient-preserving healing—no files ever sent to a server.
        </p>
      </div>

      {/* Mode Switch: Image vs Video Workbench */}
      <div className="flex items-center gap-gutter-sm mb-gutter-lg">
        <div
          role="tablist"
          aria-label="Media format switch"
          className="inline-flex items-center p-1 rounded-md bg-light-surface-container border border-light-outline-variant gap-1"
        >
          <button
            role="tab"
            type="button"
            aria-selected={mediaMode === 'image'}
            onClick={() => setMediaMode('image')}
            className={`inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded-sm font-body text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
              mediaMode === 'image'
                ? 'bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant shadow-xs'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <ImageIcon className="w-4 h-4 text-light-primary" aria-hidden="true" />
            <span>Image Mode</span>
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={mediaMode === 'video'}
            onClick={() => setMediaMode('video')}
            className={`inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded-sm font-body text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
              mediaMode === 'video'
                ? 'bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant shadow-xs'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <Film className="w-4 h-4 text-light-secondary" aria-hidden="true" />
            <span>Video Mode</span>
            <span className="ml-1 px-1.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-mono text-mono-sm">
              Veo / Flow
            </span>
          </button>
        </div>
      </div>

      {mediaMode === 'video' ? (
        <VideoWorkbench />
      ) : (
        /* Two-Column Studio Workbench */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Left Column: Dropzone & Before/After Preview Canvas */}
        <div className="lg:col-span-7 flex flex-col gap-gutter-md">
          <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
            {/* Workbench Toolbar */}
            <div className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
              <div
                role="tablist"
                aria-label="Preview mode"
                className="inline-flex items-center p-gutter-xs rounded-md bg-light-surface-container border border-light-outline-variant gap-gutter-xs"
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
                  {dimensions.width} × {dimensions.height} px
                </span>
                <button
                  type="button"
                  onClick={loadSampleImage}
                  className="px-gutter-sm py-1.5 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-label-md hover:bg-light-surface-container transition-colors duration-state-change whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  Load Sample
                </button>
              </div>
            </div>

            {/* Interactive Preview Stage */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`relative p-gutter-md flex flex-col items-center justify-center min-h-[340px] sm:min-h-[420px] transition-colors duration-state-change ${
                isDragOver ? 'bg-light-secondary-container/40' : 'bg-light-surface-container-high'
              }`}
            >
              {/* Drag overlay hint */}
              {isDragOver && (
                <div className="pointer-events-none absolute inset-3 z-20 rounded-md border-2 border-dashed border-light-secondary bg-light-surface-container-lowest/90 flex flex-col items-center justify-center gap-gutter-xs">
                  <CloudUpload className="w-8 h-8 text-light-secondary" aria-hidden="true" />
                  <span className="font-headline text-title-md text-light-on-surface">
                    Drop image to process locally
                  </span>
                </div>
              )}

              {/* Aspect-locked image frame so reticle & split divider align accurately on any ratio */}
              <div
                ref={stageBoxRef}
                onPointerDown={handleStagePointerDown}
                onPointerMove={handleStagePointerMove}
                onPointerUp={handleStagePointerUp}
                onPointerCancel={handleStagePointerUp}
                style={{ aspectRatio: `${dimensions.width} / ${dimensions.height}` }}
                className={`relative w-full max-w-xl max-h-[540px] rounded-sm overflow-hidden border border-light-outline-variant bg-light-surface-container-lowest select-none ${
                  previewMode === 'split' ? 'cursor-ew-resize touch-none' : ''
                }`}
              >
                <canvas
                  ref={mainCanvasRef}
                  className="w-full h-full block"
                  aria-label="Before and after watermark removal preview"
                />

                {/* Split Divider Overlay (shown in Split mode) */}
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

                {/* Bottom-right target reticle */}
                {showReticle && (
                  <div
                    className="pointer-events-none absolute border-2 border-light-secondary rounded-sm"
                    style={reticleStyle}
                    aria-hidden="true"
                  />
                )}
              </div>

              {/* Split slider control (only visible in Split tab) */}
              {previewMode === 'split' && (
                <div className="w-full max-w-xl mt-gutter-md flex items-center gap-gutter-md">
                  <span className="font-body text-label-md text-light-on-surface-variant shrink-0">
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
                  <span className="font-body text-label-md text-light-on-surface-variant shrink-0">
                    Cleaned
                  </span>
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
                      Drag &amp; drop PNG, JPG, or WebP
                    </span>
                    <span
                      className={`font-body text-body-sm truncate ${
                        fileError ? 'text-light-error' : 'text-light-on-surface-variant'
                      }`}
                    >
                      {fileStatus}
                    </span>
                  </div>
                </div>

                <label className="shrink-0 cursor-pointer inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2.5 rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap focus-within:ring-2 focus-within:ring-light-primary focus-within:ring-offset-2">
                  <Upload className="w-[18px] h-[18px]" aria-hidden="true" />
                  <span>Upload Image</span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Zoomed Corner Loupe + Calibration Sliders + PNG Export */}
        <div className="lg:col-span-5 flex flex-col gap-gutter-md">
          {/* Zoomed Bottom-Right Corner Loupe Card */}
          <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <header className="flex items-start justify-between gap-gutter-sm">
              <div className="min-w-0 flex-1">
                <h2 className="font-body text-title-md text-light-on-surface">
                  Bottom-Right Loupe (4×)
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant text-balance">
                  Inspect pixel recovery before saving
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
                <div className="aspect-square rounded-sm overflow-hidden border border-light-outline-variant bg-light-surface-container-low">
                  <canvas
                    ref={loupeBeforeRef}
                    width={160}
                    height={160}
                    className="w-full h-full block"
                    aria-label="Zoomed corner before watermark removal"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-md text-light-secondary">
                  After (Healed)
                </span>
                <div className="aspect-square rounded-sm overflow-hidden border border-light-secondary bg-light-surface-container-low">
                  <canvas
                    ref={loupeAfterRef}
                    width={160}
                    height={160}
                    className="w-full h-full block"
                    aria-label="Zoomed corner after watermark removal"
                  />
                </div>
              </div>
            </div>
          </article>

          {/* Calibration Sliders Card */}
          <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-body text-title-md text-light-on-surface">Calibration</h2>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-gutter-xs shrink-0 px-gutter-sm py-1 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-body text-label-md hover:bg-light-surface-container transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            </header>

            {/* Model Presets */}
            <div className="flex flex-wrap items-center gap-gutter-xs">
              {MODEL_PRESETS.map((preset) => {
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

              {/* Subtle optional controls for JPG edge smoothing & target box visibility */}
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
                  <span>Smooth edge seam (JPG/WebP)</span>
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

            {/* Download Action */}
            <div className="pt-gutter-sm border-t border-light-outline-variant flex flex-col gap-gutter-sm">
              <button
                type="button"
                onClick={handleDownload}
                disabled={isExporting}
                className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container disabled:opacity-70 transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2"
              >
                <Download className="w-5 h-5" aria-hidden="true" />
                <span>{isExporting ? 'Exporting PNG…' : 'Download Clean PNG'}</span>
              </button>
              <p className="font-body text-body-sm text-light-secondary text-center min-h-5">
                {downloadFeedback}
              </p>
            </div>
          </article>
        </div>
      </div>
    )}
  </section>
  );
}
