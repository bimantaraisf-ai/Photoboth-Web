import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  Check,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CameraDeviceInfo,
  CapturedSlotPhoto,
  FilterId,
  FrameCategory,
  FrameId,
  LayoutCategory,
  LayoutId,
  RenderedStrip,
  ThemeAccentId,
  TimerSeconds,
} from '../types/photobooth';
import type {
  FaceArEffectId,
  VirtualBackgroundId,
  VisionModelLoadingState,
} from '../types/visionEffects';
import {
  BACKGROUND_LIST,
  FACE_AR_LIST,
} from '../types/visionEffects';
import {
  FILTER_LIST,
  FRAME_LIST,
  LAYOUT_LIST,
  LAYOUT_SPECS,
} from '../utils/layoutMath';
import {
  renderFrameSwatchDataUrl,
  renderStripToDataUrl,
} from '../utils/canvasRenderer';
import { THEME_ACCENT_SPECS } from '../utils/themeAccents';

export type ActiveHudPopover =
  | null
  | 'layout'
  | 'frame'
  | 'timer'
  | 'filter'
  | 'background'
  | 'ar-effect'
  | 'strips'
  | 'camera'
  | 'gallery';

interface HudPopoversProps {
  activePopover: ActiveHudPopover;
  onClose: () => void;
  themeAccent: ThemeAccentId;
  // Session config
  totalStrips: number;
  currentStripNumber: number;
  layoutId: LayoutId;
  filterId: FilterId;
  frameId: FrameId;
  timerSeconds: TimerSeconds;
  caption: string;
  includeDate: boolean;
  dateText: string;
  customOverlayDataUrl: string | null;
  currentSlots: Array<CapturedSlotPhoto | null>;
  completedStrips: RenderedStrip[];
  isMidSession: boolean;
  isCapturingSequence: boolean;
  // Virtual Background & AR Effects
  selectedBackground: VirtualBackgroundId;
  onChangeBackground: (id: VirtualBackgroundId) => void;
  customBackgroundDataUrl: string | null;
  onUploadCustomBackground: (file: File) => void;
  onClearCustomBackground: () => void;
  selectedArEffect: FaceArEffectId;
  onChangeArEffect: (id: FaceArEffectId) => void;
  visionLoadingState: VisionModelLoadingState;
  visionLoadingMessage: string | null;
  onRetryVisionModel: () => void;
  // Camera source controls
  cameraDevices: CameraDeviceInfo[];
  selectedCameraId: string;
  cameraEnabled: boolean;
  onSelectCameraDevice: (deviceId: string) => void;
  onRefreshCameraDevices: () => void;
  onToggleCameraEnabled: () => void;
  // Session mutators
  onChangeTotalStrips: (count: number) => void;
  onChangeLayout: (id: LayoutId) => void;
  onChangeFilter: (id: FilterId) => void;
  onChangeFrame: (id: FrameId) => void;
  onChangeTimer: (sec: TimerSeconds) => void;
  onChangeCaption: (val: string) => void;
  onChangeIncludeDate: (val: boolean) => void;
  onUploadCustomOverlay: (file: File) => void;
  onClearCustomOverlay: () => void;
  // Gallery / manual upload & slot retake
  onTriggerUpload: (slotIndex?: number) => void;
  onRequestRetakeSlot: (slotIndex: number) => void;
  onOpenReview: () => void;
}

const LAYOUT_CATEGORY_LABELS: Array<{ id: LayoutCategory; label: string }> = [
  { id: 'strip', label: 'Strip 2×6"' },
  { id: '4r', label: '4R 4×6"' },
  { id: 'pocket', label: 'Pocket 3×4"' },
];

const FRAME_CATEGORY_LABELS: Array<{ id: FrameCategory; label: string }> = [
  { id: 'solid', label: 'Solid / Pastel' },
  { id: 'floral', label: 'Bunga' },
  { id: 'abstract', label: 'Abstrak' },
  { id: 'custom', label: 'Custom PNG' },
];

const POPOVER_TITLES: Record<Exclude<ActiveHudPopover, null>, string> = {
  layout: 'Layout Cetak 300 DPI',
  frame: 'Template Frame & Teks',
  timer: 'Timer Hitung Mundur',
  filter: 'Filter Warna Real-Time',
  background: 'Latar Belakang Virtual (AI Cutout)',
  'ar-effect': 'Aksesoris Wajah AR Live',
  strips: 'Jumlah Strip per Sesi',
  camera: 'Sumber Kamera (HP / DSLR)',
  gallery: 'Pose & Upload Foto Manual',
};

export const HudPopovers: React.FC<HudPopoversProps> = ({
  activePopover,
  onClose,
  themeAccent,
  totalStrips,
  currentStripNumber,
  layoutId,
  filterId,
  frameId,
  timerSeconds,
  caption,
  includeDate,
  dateText,
  customOverlayDataUrl,
  currentSlots,
  completedStrips,
  isMidSession,
  isCapturingSequence,
  selectedBackground,
  onChangeBackground,
  customBackgroundDataUrl,
  onUploadCustomBackground,
  onClearCustomBackground,
  selectedArEffect,
  onChangeArEffect,
  visionLoadingState,
  visionLoadingMessage,
  onRetryVisionModel,
  cameraDevices,
  selectedCameraId,
  cameraEnabled,
  onSelectCameraDevice,
  onRefreshCameraDevices,
  onToggleCameraEnabled,
  onChangeTotalStrips,
  onChangeLayout,
  onChangeFilter,
  onChangeFrame,
  onChangeTimer,
  onChangeCaption,
  onChangeIncludeDate,
  onUploadCustomOverlay,
  onClearCustomOverlay,
  onTriggerUpload,
  onRequestRetakeSlot,
  onOpenReview,
}) => {
  const accent = THEME_ACCENT_SPECS[themeAccent] ?? THEME_ACCENT_SPECS.gold;
  const activeLayout = LAYOUT_SPECS[layoutId];
  const [layoutCategory, setLayoutCategory] = useState<LayoutCategory>(
    activeLayout.category,
  );
  const [frameCategory, setFrameCategory] = useState<FrameCategory>('solid');
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const overlayInputRef = useRef<HTMLInputElement | null>(null);
  const bgUploadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setLayoutCategory(LAYOUT_SPECS[layoutId].category);
  }, [layoutId]);

  const frameSwatches = useMemo(() => {
    const map: Record<string, string> = {};
    if (typeof document === 'undefined') return map;
    for (const frame of FRAME_LIST) {
      if (frame.id !== 'custom-png') {
        map[frame.id] = renderFrameSwatchDataUrl(frame.id);
      }
    }
    return map;
  }, []);

  // Only render live mini preview when the Frame popover is actually open
  useEffect(() => {
    if (activePopover !== 'frame') return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const url = await renderStripToDataUrl({
          layoutId,
          frameId,
          filterId,
          photos: currentSlots,
          caption,
          includeDate,
          dateText,
          customOverlayDataUrl,
          scale: 0.24,
        });
        if (!cancelled) setPreviewDataUrl(url);
      } catch {
        // Ignore transient preview errors
      }
    }, 90);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    activePopover,
    layoutId,
    frameId,
    filterId,
    currentSlots,
    caption,
    includeDate,
    dateText,
    customOverlayDataUrl,
  ]);

  // Close on Escape
  useEffect(() => {
    if (!activePopover) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activePopover, onClose]);

  if (!activePopover) return null;

  const layoutsInCategory = LAYOUT_LIST.filter((l) => l.category === layoutCategory);
  const framesInCategory = FRAME_LIST.filter(
    (f) => f.category === frameCategory && f.id !== 'custom-png',
  );
  const filledCount = currentSlots.filter(Boolean).length;
  const isStripFull = filledCount >= activeLayout.slotCount;

  const isTopAnchored = activePopover === 'camera';
  const isBottomAnchored = activePopover === 'strips' || activePopover === 'gallery';

  const positionClasses = isTopAnchored
    ? 'bottom-0 inset-x-0 w-full sm:bottom-auto sm:top-[72px] sm:left-auto sm:right-5 sm:w-[360px]'
    : isBottomAnchored
      ? 'bottom-0 inset-x-0 w-full sm:bottom-[104px] sm:inset-x-auto ' +
        (activePopover === 'strips' ? 'sm:left-5 sm:right-auto' : 'sm:right-5 sm:left-auto') +
        ' sm:w-[420px]'
      : 'bottom-0 inset-x-0 w-full sm:bottom-auto sm:inset-x-auto sm:left-auto sm:top-1/2 sm:-translate-y-1/2 sm:right-[88px] sm:w-[420px]';

  return (
    <div
      className="fixed inset-0 z-30 bg-black/20 backdrop-blur-[1px]"
      onClick={onClose}
      data-testid="hud-popover-backdrop"
    >
      <div
        role="dialog"
        aria-label={POPOVER_TITLES[activePopover]}
        data-testid={`hud-popover-${activePopover}`}
        onClick={(e) => e.stopPropagation()}
        className={`absolute ${positionClasses} max-h-[75dvh] sm:max-h-[68dvh] flex flex-col backdrop-blur-xl bg-white/95 border-t sm:border border-zinc-200/90 text-zinc-900 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden`}
      >
        {/* Mobile bottom sheet drag handle */}
        <div className="w-10 h-1 rounded-full bg-zinc-300 mx-auto mt-2.5 sm:hidden shrink-0" />
        {/* Popover Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-zinc-200/80 shrink-0">
          <h2 className="text-sm font-semibold text-zinc-900 tracking-tight truncate">
            {POPOVER_TITLES[activePopover]}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Tutup ${POPOVER_TITLES[activePopover]}`}
            className="w-9 h-9 rounded-xl bg-zinc-100 hover:bg-zinc-200/80 text-zinc-700 flex items-center justify-center transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Popover Scrollable Body */}
        <div className="p-4 overflow-y-auto flex flex-col gap-4">
          {/* 1. LAYOUT POPOVER */}
          {activePopover === 'layout' && (
            <>
              <div className="flex items-center justify-between text-xs text-zinc-500 tabular-nums">
                <span>Ukuran aktif: {activeLayout.name}</span>
                <span className="font-mono">
                  {activeLayout.width}×{activeLayout.height} px
                </span>
              </div>

              <div
                className="grid grid-cols-3 gap-1 p-1 bg-zinc-100/80 rounded-xl border border-zinc-200/60"
                role="tablist"
                aria-label="Kategori Layout"
              >
                {LAYOUT_CATEGORY_LABELS.map((cat) => {
                  const active = layoutCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setLayoutCategory(cat.id)}
                      className={`min-h-[40px] rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                        active
                          ? `${accent.buttonBg} ${accent.buttonText}`
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {layoutsInCategory.map((spec) => {
                  const active = layoutId === spec.id;
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      disabled={isMidSession && !active}
                      onClick={() => {
                        onChangeLayout(spec.id);
                        onClose();
                      }}
                      aria-pressed={active}
                      className={`min-h-[56px] px-3 py-2.5 rounded-xl border text-left transition flex flex-col justify-center ${
                        active
                          ? accent.activeGlass
                          : 'bg-zinc-50 border-zinc-200/80 text-zinc-800 hover:bg-zinc-100 disabled:opacity-40'
                      }`}
                    >
                      <span className="text-xs font-semibold">{spec.shortLabel}</span>
                      <span className="text-[11px] font-mono text-zinc-500 mt-0.5 tabular-nums">
                        {spec.sizeLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              {isMidSession && (
                <p className="text-xs text-zinc-500">
                  Layout terkunci selama sesi berlangsung agar semua strip konsisten saat dicetak 4R.
                </p>
              )}
            </>
          )}

          {/* 2. FRAME & CAPTION POPOVER */}
          {activePopover === 'frame' && (
            <>
              <input
                ref={overlayInputRef}
                type="file"
                accept="image/png"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onUploadCustomOverlay(file);
                    onChangeFrame('custom-png');
                  }
                }}
                className="sr-only"
                aria-label="Upload Overlay Frame PNG Transparan"
              />

              <div
                className="grid grid-cols-4 gap-1 p-1 bg-zinc-100/80 rounded-xl border border-zinc-200/60"
                role="tablist"
                aria-label="Kategori Frame"
              >
                {FRAME_CATEGORY_LABELS.map((cat) => {
                  const active = frameCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFrameCategory(cat.id)}
                      className={`min-h-[38px] px-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                        active
                          ? `${accent.buttonBg} ${accent.buttonText}`
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {frameCategory !== 'custom' ? (
                <div className="grid grid-cols-3 gap-2">
                  {framesInCategory.map((frame) => {
                    const active = frameId === frame.id;
                    return (
                      <button
                        key={frame.id}
                        type="button"
                        onClick={() => onChangeFrame(frame.id)}
                        aria-pressed={active}
                        className={`p-2 rounded-xl border transition flex flex-col items-center gap-1.5 ${
                          active
                            ? accent.activeGlass
                            : 'bg-zinc-50 border-zinc-200/80 text-zinc-800 hover:bg-zinc-100'
                        }`}
                      >
                        <div className="w-full aspect-[3/4] rounded-lg overflow-hidden bg-zinc-100 border border-zinc-200">
                          {frameSwatches[frame.id] ? (
                            <img
                              src={frameSwatches[frame.id]}
                              alt={frame.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div
                              className="w-full h-full"
                              style={{ backgroundColor: frame.baseColor }}
                            />
                          )}
                        </div>
                        <span className="text-[11px] font-medium text-center leading-tight line-clamp-1">
                          {frame.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 p-3.5 flex flex-col gap-3">
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    Unggah overlay PNG transparan ({activeLayout.width}×{activeLayout.height} px) agar muncul di atas foto.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => overlayInputRef.current?.click()}
                      className={`min-h-[42px] px-4 rounded-xl ${accent.buttonBg} ${accent.buttonText} text-xs font-semibold flex items-center gap-2 transition`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {customOverlayDataUrl ? 'Ganti PNG Overlay' : 'Pilih PNG Overlay'}
                      </span>
                    </button>
                    {customOverlayDataUrl && (
                      <button
                        type="button"
                        onClick={onClearCustomOverlay}
                        className="min-h-[42px] px-3 rounded-xl bg-zinc-100 hover:bg-rose-50 text-rose-600 border border-zinc-200 text-xs font-medium flex items-center gap-1.5 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Caption, Date & Live Mini Preview */}
              <div className="border-t border-zinc-200/80 pt-3 grid grid-cols-[1fr_82px] gap-3 items-start">
                <div className="flex flex-col gap-2.5 min-w-0">
                  <label className="block">
                    <span className="text-xs font-medium text-zinc-700 block mb-1">
                      Teks Bawah Frame
                    </span>
                    <input
                      type="text"
                      value={caption}
                      maxLength={48}
                      onChange={(e) => onChangeCaption(e.target.value)}
                      placeholder="Contoh: The Wedding of Andi & Sinta"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-zinc-50 border border-zinc-300 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900"
                    />
                  </label>
                  <label className="flex items-center gap-2 min-h-[34px] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeDate}
                      onChange={(e) => onChangeIncludeDate(e.target.checked)}
                      className="w-4 h-4 accent-zinc-900 rounded cursor-pointer"
                    />
                    <span className="text-xs text-zinc-700">
                      Tanggal otomatis ({dateText})
                    </span>
                  </label>
                </div>

                <div className="flex flex-col items-center gap-1">
                  <div className="w-[82px] h-[120px] rounded-xl bg-zinc-100 border border-zinc-200 flex items-center justify-center p-1 overflow-hidden">
                    {previewDataUrl ? (
                      <img
                        src={previewDataUrl}
                        alt="Pratinjau Frame Strip"
                        referrerPolicy="no-referrer"
                        className="max-h-full max-w-full object-contain rounded"
                      />
                    ) : (
                      <span className="text-[10px] text-zinc-400">Memuat...</span>
                    )}
                  </div>
                  <span className="text-[10px] text-zinc-500">Pratinjau</span>
                </div>
              </div>
            </>
          )}

          {/* 3. TIMER POPOVER */}
          {activePopover === 'timer' && (
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Pilih Timer">
              {(
                [
                  { sec: 0, label: 'Tanpa Timer', desc: 'Instan' },
                  { sec: 3, label: '3 Detik', desc: 'Standar' },
                  { sec: 5, label: '5 Detik', desc: 'Santai' },
                ] as Array<{ sec: TimerSeconds; label: string; desc: string }>
              ).map((opt) => {
                const active = timerSeconds === opt.sec;
                return (
                  <button
                    key={opt.sec}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      onChangeTimer(opt.sec);
                      onClose();
                    }}
                    className={`min-h-[60px] px-2 py-2.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition ${
                      active
                        ? accent.activeGlass
                        : 'bg-zinc-50 border-zinc-200/80 text-zinc-800 hover:bg-zinc-100'
                    }`}
                  >
                    <span className="text-xs font-semibold">{opt.label}</span>
                    <span className="text-[11px] text-zinc-500">{opt.desc}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* 4. FILTER POPOVER */}
          {activePopover === 'filter' && (
            <div
              className="grid grid-cols-2 sm:grid-cols-3 gap-2"
              role="group"
              aria-label="Pilih Live Filter"
            >
              {FILTER_LIST.map((f) => {
                const active = filterId === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeFilter(f.id)}
                    className={`min-h-[48px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2.5 transition ${
                      active
                        ? accent.activeGlass
                        : 'bg-zinc-50 border-zinc-200/80 text-zinc-800 hover:bg-zinc-100'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-5 h-5 rounded-full shrink-0 border border-zinc-300"
                      style={{ background: f.swatchGradient }}
                    />
                    <span className="truncate">{f.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* VIRTUAL BACKGROUND POPOVER */}
          {activePopover === 'background' && (
            <div className="flex flex-col gap-3">
              <input
                ref={bgUploadInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onUploadCustomBackground(file);
                    onChangeBackground('custom');
                  }
                  e.target.value = '';
                }}
              />

              {visionLoadingState === 'loading' && (
                <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 text-xs">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0 text-sky-600" />
                  <span>{visionLoadingMessage || 'Menyiapkan model segmentasi AI...'}</span>
                </div>
              )}

              {visionLoadingState === 'error' && (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>Gagal memuat model segmentasi (cek internet)</span>
                  </div>
                  <button
                    type="button"
                    onClick={onRetryVisionModel}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-[11px] transition shrink-0"
                  >
                    Coba Lagi
                  </button>
                </div>
              )}

              <div
                className="grid grid-cols-2 gap-2 max-h-[360px] overflow-y-auto pr-1"
                role="group"
                aria-label="Pilih Virtual Background"
              >
                {BACKGROUND_LIST.map((bg) => {
                  const active = selectedBackground === bg.id;

                  if (bg.id === 'custom') {
                    return (
                      <div
                        key={bg.id}
                        className={`col-span-2 p-3 rounded-xl border flex flex-col gap-2 transition ${
                          active
                            ? accent.activeGlass
                            : 'bg-zinc-50 border-zinc-200/80 text-zinc-800 hover:bg-zinc-100'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => {
                              if (customBackgroundDataUrl) {
                                onChangeBackground('custom');
                              } else {
                                bgUploadInputRef.current?.click();
                              }
                            }}
                            className="flex items-center gap-2 text-left min-w-0"
                          >
                            <div className="w-9 h-9 rounded-lg bg-zinc-100 border border-zinc-200 flex items-center justify-center shrink-0 overflow-hidden">
                              {customBackgroundDataUrl ? (
                                <img
                                  src={customBackgroundDataUrl}
                                  alt="Custom Backdrop"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Upload className="w-4 h-4 text-zinc-600" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-zinc-900 truncate">
                                {bg.name}
                              </p>
                              <p className="text-[11px] text-zinc-500 truncate">
                                {customBackgroundDataUrl
                                  ? 'Backdrop kustom aktif'
                                  : 'Unggah file gambar dari HP/PC'}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => bgUploadInputRef.current?.click()}
                              className="px-2.5 py-1 rounded-lg bg-zinc-200 hover:bg-zinc-300 text-zinc-800 text-[11px] font-medium transition"
                            >
                              {customBackgroundDataUrl ? 'Ganti' : 'Pilih File'}
                            </button>
                            {customBackgroundDataUrl && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClearCustomBackground();
                                  if (selectedBackground === 'custom') {
                                    onChangeBackground('none');
                                  }
                                }}
                                aria-label="Hapus Custom Backdrop"
                                className="p-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={bg.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeBackground(bg.id)}
                      className={`p-2.5 rounded-xl border text-left flex flex-col gap-1.5 transition ${
                        active
                          ? accent.activeGlass
                          : 'bg-zinc-50 border-zinc-200/80 text-zinc-800 hover:bg-zinc-100'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div
                          className="w-7 h-7 rounded-lg border border-zinc-300 shrink-0 flex items-center justify-center"
                          style={{
                            background:
                              bg.gradientCss ??
                              bg.colorHex ??
                              (bg.id === 'none'
                                ? 'rgba(0, 0, 0, 0.05)'
                                : undefined),
                          }}
                        >
                          {bg.id === 'none' && (
                            <span className="text-[11px] text-zinc-500 font-mono">✕</span>
                          )}
                          {bg.id === 'blur' && (
                            <Sparkles className="w-3.5 h-3.5 text-zinc-700" />
                          )}
                        </div>
                        {active && (
                          <div className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </div>
                        )}
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-zinc-900 truncate">{bg.shortLabel}</p>
                        <p className="text-[10px] text-zinc-500 line-clamp-1">{bg.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* AR FACE EFFECT POPOVER */}
          {activePopover === 'ar-effect' && (
            <div className="flex flex-col gap-3">
              {visionLoadingState === 'loading' && (
                <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 text-xs">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0 text-sky-600" />
                  <span>{visionLoadingMessage || 'Menyiapkan model aksesoris wajah AI...'}</span>
                </div>
              )}

              {visionLoadingState === 'error' && (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>Gagal memuat model wajah (cek internet)</span>
                  </div>
                  <button
                    type="button"
                    onClick={onRetryVisionModel}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-[11px] transition shrink-0"
                  >
                    Coba Lagi
                  </button>
                </div>
              )}

              <div
                className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[360px] overflow-y-auto pr-1"
                role="group"
                aria-label="Pilih Aksesoris AR"
              >
                {FACE_AR_LIST.map((ar) => {
                  const active = selectedArEffect === ar.id;
                  return (
                    <button
                      key={ar.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeArEffect(ar.id)}
                      className={`min-h-[72px] p-2.5 rounded-xl border text-center flex flex-col items-center justify-center gap-1 transition relative ${
                        active
                          ? accent.activeGlass
                          : 'bg-zinc-50 border-zinc-200/80 text-zinc-800 hover:bg-zinc-100'
                      }`}
                    >
                      {active && (
                        <div className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </div>
                      )}
                      <span className="text-2xl leading-none" role="img" aria-hidden="true">
                        {ar.previewIcon}
                      </span>
                      <p className="text-xs font-semibold text-zinc-900 leading-tight truncate max-w-full">
                        {ar.shortLabel}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5. STRIP COUNT POPOVER */}
          {activePopover === 'strips' && (
            <>
              <p className="text-xs text-zinc-600">
                Pilih berapa lembar strip yang akan difoto dalam 1 sesi pelanggan:
              </p>
              <div
                className="grid grid-cols-6 gap-2"
                role="group"
                aria-label="Pilih Jumlah Strip"
              >
                {[1, 2, 3, 4, 5, 6].map((num) => {
                  const active = totalStrips === num;
                  const disabled = isMidSession && num < currentStripNumber;
                  return (
                    <button
                      key={num}
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      aria-label={`${num} Strip`}
                      onClick={() => {
                        onChangeTotalStrips(num);
                        onClose();
                      }}
                      className={`min-h-[48px] rounded-xl border text-sm font-mono font-bold tabular-nums transition ${
                        active
                          ? `${accent.buttonBg} ${accent.buttonText} border-transparent`
                          : 'bg-zinc-50 border-zinc-200/80 text-zinc-800 hover:bg-zinc-100 disabled:opacity-35'
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-zinc-500 tabular-nums">
                Sedang di Strip {currentStripNumber} dari {totalStrips}. Semua strip otomatis ter-backup di IndexedDB.
              </p>
            </>
          )}

          {/* 6. CAMERA SOURCE (DSLR / MIRRORLESS / WEBCAM / HP) POPOVER */}
          {activePopover === 'camera' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={onToggleCameraEnabled}
                  className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${
                    cameraEnabled
                      ? 'bg-zinc-100 hover:bg-zinc-200 border border-zinc-300 text-zinc-800'
                      : 'bg-rose-600 hover:bg-rose-500 text-white'
                  }`}
                >
                  {cameraEnabled ? (
                    <>
                      <Camera className="w-4 h-4" />
                      <span>Kamera Aktif (Matikan)</span>
                    </>
                  ) : (
                    <>
                      <CameraOff className="w-4 h-4" />
                      <span>Kamera Mati (Nyalakan)</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onRefreshCameraDevices}
                  aria-label="Muat Ulang Daftar Kamera"
                  className="min-h-[42px] px-3 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-300 text-xs font-medium text-zinc-800 flex items-center gap-1.5 transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Deteksi</span>
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onSelectCameraDevice('');
                    onClose();
                  }}
                  className={`min-h-[46px] px-3.5 py-2 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition ${
                    !selectedCameraId
                      ? accent.activeGlass
                      : 'bg-zinc-50 border-zinc-200/80 text-zinc-800 hover:bg-zinc-100'
                  }`}
                >
                  <div>
                    <p className="font-semibold text-zinc-900">Otomatis (Kamera Default HP/Laptop)</p>
                    <p className="text-[11px] text-zinc-500">Mengikuti tombol Flip Depan/Belakang</p>
                  </div>
                  {!selectedCameraId && <Check className="w-4 h-4 shrink-0" />}
                </button>

                {cameraDevices.length === 0 ? (
                  <p className="text-xs text-zinc-500 px-2 py-3 text-center">
                    Belum ada perangkat video terdeteksi. Hubungkan DSLR / Capture Card / Webcam lalu ketuk Deteksi.
                  </p>
                ) : (
                  cameraDevices.map((dev) => {
                    const active = selectedCameraId === dev.deviceId;
                    const kindLabel =
                      dev.kind === 'external'
                        ? 'DSLR / Eksternal · Mirror otomatis Off'
                        : dev.kind === 'back'
                          ? 'Kamera Belakang · Mirror otomatis Off'
                          : 'Kamera Depan · Mirror otomatis On';
                    return (
                      <button
                        key={dev.deviceId}
                        type="button"
                        onClick={() => {
                          onSelectCameraDevice(dev.deviceId);
                          onClose();
                        }}
                        className={`min-h-[48px] px-3.5 py-2 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition ${
                          active
                            ? accent.activeGlass
                            : 'bg-zinc-50 border-zinc-200/80 text-zinc-800 hover:bg-zinc-100'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-zinc-900 truncate">{dev.label}</p>
                          <p className="text-[11px] text-zinc-500 truncate">{kindLabel}</p>
                        </div>
                        {active && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>
            </>
          )}

          {/* 7. GALLERY / UPLOAD MANUAL & SLOT RETAKE POPOVER */}
          {activePopover === 'gallery' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onTriggerUpload(undefined);
                    onClose();
                  }}
                  className={`flex-1 min-h-[46px] px-4 rounded-xl ${accent.buttonBg} ${accent.buttonText} text-xs font-semibold flex items-center justify-center gap-2 transition`}
                >
                  <ImagePlus className="w-4 h-4" />
                  <span>Upload Foto dari Galeri</span>
                </button>
                {isStripFull && !isCapturingSequence && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenReview();
                    }}
                    className="min-h-[46px] px-4 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-300 text-zinc-800 text-xs font-semibold transition whitespace-nowrap"
                  >
                    Preview Strip
                  </button>
                )}
              </div>

              <div>
                <p className="text-xs font-semibold text-zinc-800 mb-2 tabular-nums">
                  Slot Strip {currentStripNumber} ({filledCount}/{activeLayout.slotCount} Pose)
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {Array.from({ length: activeLayout.slotCount }, (_, idx) => {
                    const photo = currentSlots[idx];
                    return (
                      <div
                        key={idx}
                        className="rounded-xl overflow-hidden bg-zinc-50 border border-zinc-200 flex flex-col"
                      >
                        <div className="aspect-[4/3] bg-zinc-100 flex items-center justify-center overflow-hidden">
                          {photo ? (
                            <img
                              src={photo.dataUrl}
                              alt={`Pose ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              style={{
                                transform: photo.mirrored ? 'scaleX(-1)' : 'none',
                              }}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-xs text-zinc-400">Kosong</span>
                          )}
                        </div>
                        <div className="flex items-center justify-between px-2.5 py-1.5 border-t border-zinc-200">
                          <span className="text-[11px] font-medium text-zinc-700 tabular-nums">
                            Pose {idx + 1}
                          </span>
                          {photo ? (
                            <button
                              type="button"
                              disabled={isCapturingSequence}
                              onClick={() => {
                                onRequestRetakeSlot(idx);
                                onClose();
                              }}
                              aria-label={`Retake Pose ${idx + 1}`}
                              className="min-h-[32px] px-2 rounded-lg bg-zinc-200 hover:bg-zinc-300 text-[11px] font-semibold text-zinc-800 flex items-center gap-1 transition"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Retake</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isCapturingSequence}
                              onClick={() => {
                                onTriggerUpload(idx);
                                onClose();
                              }}
                              aria-label={`Upload untuk Pose ${idx + 1}`}
                              className="min-h-[32px] px-2 rounded-lg bg-zinc-200 hover:bg-zinc-300 text-[11px] font-medium text-zinc-800 transition"
                            >
                              Upload
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {completedStrips.length > 0 && (
                <div className="border-t border-zinc-200/80 pt-3">
                  <p className="text-xs font-semibold text-zinc-800 mb-2 tabular-nums">
                    Strip Selesai di Sesi Ini ({completedStrips.length}/{totalStrips})
                  </p>
                  <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                    {completedStrips.map((st) => (
                      <div
                        key={st.id}
                        className="shrink-0 bg-zinc-100 border border-zinc-200 rounded-xl p-1.5 flex flex-col items-center gap-1"
                      >
                        <img
                          src={st.dataUrl}
                          alt={`Strip ${st.stripIndex}`}
                          referrerPolicy="no-referrer"
                          className="h-24 w-auto object-contain rounded"
                        />
                        <span className="text-[10px] text-zinc-600 tabular-nums">
                          Strip {st.stripIndex}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
