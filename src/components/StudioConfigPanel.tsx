import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import type {
  CapturedSlotPhoto,
  FilterId,
  FrameCategory,
  FrameId,
  LayoutCategory,
  LayoutId,
  TimerSeconds,
} from '../types/photobooth';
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

interface StudioConfigPanelProps {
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
  isMidSession: boolean;
  onChangeTotalStrips: (count: number) => void;
  onChangeLayout: (id: LayoutId) => void;
  onChangeFilter: (id: FilterId) => void;
  onChangeFrame: (id: FrameId) => void;
  onChangeTimer: (sec: TimerSeconds) => void;
  onChangeCaption: (text: string) => void;
  onChangeIncludeDate: (val: boolean) => void;
  onUploadCustomOverlay: (file: File) => void;
  onClearCustomOverlay: () => void;
}

const STRIP_COUNTS = [1, 2, 3, 4, 5, 6] as const;

const LAYOUT_CATEGORIES: Array<{ id: LayoutCategory; label: string }> = [
  { id: 'strip', label: 'Strip 2×6"' },
  { id: '4r', label: '4R 4×6"' },
  { id: 'pocket', label: 'Pocket 3×4"' },
];

const FRAME_CATEGORIES: Array<{ id: FrameCategory; label: string }> = [
  { id: 'solid', label: 'Solid / Pastel' },
  { id: 'floral', label: 'Bunga' },
  { id: 'abstract', label: 'Abstrak' },
  { id: 'custom', label: 'Custom PNG' },
];

export const StudioConfigPanel: React.FC<StudioConfigPanelProps> = ({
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
  isMidSession,
  onChangeTotalStrips,
  onChangeLayout,
  onChangeFilter,
  onChangeFrame,
  onChangeTimer,
  onChangeCaption,
  onChangeIncludeDate,
  onUploadCustomOverlay,
  onClearCustomOverlay,
}) => {
  const activeLayout = LAYOUT_SPECS[layoutId];
  const [layoutCategory, setLayoutCategory] = useState<LayoutCategory>(activeLayout.category);
  const [frameCategory, setFrameCategory] = useState<FrameCategory>('solid');
  const [livePreviewUrl, setLivePreviewUrl] = useState<string>('');
  const customInputRef = useRef<HTMLInputElement | null>(null);

  // Keep layout category tab synced when layoutId changes externally
  useEffect(() => {
    setLayoutCategory(LAYOUT_SPECS[layoutId].category);
  }, [layoutId]);

  // Pre-render procedural frame swatches once on mount (zero CORS, crisp Canvas artwork)
  const frameSwatches = useMemo(() => {
    const map: Partial<Record<FrameId, string>> = {};
    if (typeof document === 'undefined') return map;
    for (const frame of FRAME_LIST) {
      if (frame.id !== 'custom-png') {
        map[frame.id] = renderFrameSwatchDataUrl(frame.id);
      }
    }
    return map;
  }, []);

  // Debounced live strip preview canvas render
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const preview = await renderStripToDataUrl({
          layoutId,
          frameId,
          filterId,
          photos: currentSlots,
          caption,
          includeDate,
          dateText,
          customOverlayDataUrl,
          scale: 0.3,
        });
        if (!cancelled) setLivePreviewUrl(preview);
      } catch {
        // Ignore transient preview errors
      }
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    layoutId,
    frameId,
    filterId,
    currentSlots,
    caption,
    includeDate,
    dateText,
    customOverlayDataUrl,
  ]);

  const layoutsInCategory = LAYOUT_LIST.filter((l) => l.category === layoutCategory);
  const framesInCategory = FRAME_LIST.filter((f) => f.category === frameCategory);

  const handleLayoutCatClick = (cat: LayoutCategory) => {
    setLayoutCategory(cat);
    const firstInCat = LAYOUT_LIST.find((l) => l.category === cat);
    if (firstInCat && LAYOUT_SPECS[layoutId].category !== cat) {
      onChangeLayout(firstInCat.id);
    }
  };

  return (
    <aside
      aria-label="Pengaturan Sesi & Template Frame"
      className="flex flex-col gap-6 bg-white border border-zinc-200/90 rounded-2xl p-4 sm:p-5 text-zinc-900 shadow-sm"
    >
      {/* 1. Jumlah Strip & Timer (full-width rows for generous touch targets & zero label clipping) */}
      <div className="flex flex-col gap-4">
        <div>
          <div className="flex items-baseline justify-between mb-2">
            <h2 className="text-sm font-semibold text-white">Jumlah Strip</h2>
            <span className="text-xs text-zinc-400 tabular-nums">
              {totalStrips} strip / sesi
            </span>
          </div>
          <div className="grid grid-cols-6 gap-1.5" role="group" aria-label="Pilih Jumlah Strip">
            {STRIP_COUNTS.map((count) => {
              const disabled = isMidSession && count < currentStripNumber;
              const active = totalStrips === count;
              return (
                <button
                  key={count}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChangeTotalStrips(count)}
                  aria-label={`${count} Strip`}
                  aria-pressed={active}
                  className={`min-h-[44px] rounded-xl text-sm font-semibold tabular-nums transition whitespace-nowrap ${
                    active
                      ? 'bg-white text-zinc-950'
                      : 'bg-[#111113] text-zinc-300 border border-zinc-800 hover:border-zinc-600 disabled:opacity-35 disabled:cursor-not-allowed'
                  }`}
                >
                  {count}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex items-baseline justify-between mb-2">
            <h2 className="text-sm font-semibold text-white">Timer Hitung Mundur</h2>
            <span className="text-xs text-zinc-400 tabular-nums">
              {timerSeconds === 0 ? 'Instan' : `${timerSeconds} detik`}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Pilih Timer">
            {([0, 3, 5] as TimerSeconds[]).map((sec) => {
              const active = timerSeconds === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onChangeTimer(sec)}
                  aria-pressed={active}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                    active
                      ? 'bg-white text-zinc-950'
                      : 'bg-[#111113] text-zinc-300 border border-zinc-800 hover:border-zinc-600'
                  }`}
                >
                  {sec === 0 ? 'Tanpa Timer' : `${sec} Detik`}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <hr className="border-zinc-800/80" />

      {/* 2. Layout 300 DPI */}
      <div>
        <div className="flex items-baseline justify-between mb-2.5">
          <h2 className="text-sm font-semibold text-white">Layout Cetak 300 DPI</h2>
          <span className="text-xs font-mono text-zinc-400 tabular-nums">
            {activeLayout.width}×{activeLayout.height} px
          </span>
        </div>

        {/* Category segmented switcher */}
        <div
          className="grid grid-cols-3 gap-1 p-1 bg-[#111113] rounded-xl border border-zinc-800/90 mb-3"
          role="tablist"
          aria-label="Kategori Layout"
        >
          {LAYOUT_CATEGORIES.map((cat) => {
            const active = layoutCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                disabled={isMidSession}
                onClick={() => handleLayoutCatClick(cat.id)}
                className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition whitespace-nowrap disabled:opacity-45 ${
                  active
                    ? 'bg-zinc-800 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {layoutsInCategory.map((item) => {
            const active = layoutId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={isMidSession}
                onClick={() => onChangeLayout(item.id)}
                aria-pressed={active}
                className={`min-h-[54px] px-3 py-2 rounded-xl text-left transition flex flex-col justify-center disabled:opacity-45 ${
                  active
                    ? 'bg-white text-zinc-950'
                    : 'bg-[#111113] text-zinc-200 border border-zinc-800 hover:border-zinc-600'
                }`}
              >
                <span className="text-xs font-semibold whitespace-nowrap truncate">
                  {item.shortLabel}
                </span>
                <span
                  className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                    active ? 'text-zinc-600' : 'text-zinc-500'
                  }`}
                >
                  {item.sizeLabel}
                </span>
              </button>
            );
          })}
        </div>
        {isMidSession && (
          <p className="text-xs text-zinc-500 mt-2">
            Layout dikunci selama sesi multi-strip berlangsung agar semua strip konsisten saat dicetak.
          </p>
        )}
      </div>

      <hr className="border-zinc-800/80" />

      {/* 3. Live Filter */}
      <div>
        <h2 className="text-sm font-semibold text-white mb-2.5">Live Filter</h2>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Pilih Live Filter">
          {FILTER_LIST.map((f) => {
            const active = filterId === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onChangeFilter(f.id)}
                aria-pressed={active}
                className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition ${
                  active
                    ? 'bg-white text-zinc-950 font-semibold'
                    : 'bg-[#111113] text-zinc-300 border border-zinc-800 hover:border-zinc-600'
                }`}
              >
                <span
                  aria-hidden="true"
                  style={{ background: f.swatchGradient }}
                  className="w-4 h-4 rounded-full border border-black/20 shrink-0"
                />
                <span className="truncate">{f.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <hr className="border-zinc-800/80" />

      {/* 4. Template Frame Prosedural & Custom PNG */}
      <div>
        <h2 className="text-sm font-semibold text-white mb-2.5">Template Frame</h2>
        <div
          className="grid grid-cols-4 gap-1 p-1 bg-[#111113] rounded-xl border border-zinc-800/90 mb-3"
          role="tablist"
          aria-label="Kategori Frame"
        >
          {FRAME_CATEGORIES.map((cat) => {
            const active = frameCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setFrameCategory(cat.id);
                  if (cat.id === 'custom') {
                    onChangeFrame('custom-png');
                  }
                }}
                className={`min-h-[40px] px-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap truncate ${
                  active
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {frameCategory !== 'custom' ? (
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {framesInCategory.map((frame) => {
              const active = frameId === frame.id;
              const thumb = frameSwatches[frame.id];
              return (
                <button
                  key={frame.id}
                  type="button"
                  onClick={() => onChangeFrame(frame.id)}
                  aria-pressed={active}
                  className={`p-1.5 rounded-xl border transition flex flex-col items-center gap-1.5 ${
                    active
                      ? 'border-rose-500 bg-rose-500/10'
                      : 'border-zinc-800 bg-[#111113] hover:border-zinc-600'
                  }`}
                >
                  <div className="w-full aspect-[3/4] rounded-lg overflow-hidden bg-zinc-900 border border-white/10">
                    {thumb ? (
                      <img
                        src={thumb}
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
                  <span className="text-[11px] font-medium text-zinc-200 leading-tight text-center line-clamp-1">
                    {frame.name}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="bg-[#111113] border border-zinc-800 rounded-xl p-3.5 flex flex-col gap-3">
            <input
              ref={customInputRef}
              type="file"
              accept="image/png"
              className="sr-only"
              aria-label="Upload Frame PNG Transparan"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onUploadCustomOverlay(file);
                  onChangeFrame('custom-png');
                }
              }}
            />
            <p className="text-xs text-zinc-400 leading-relaxed">
              Unggah file overlay PNG transparan dengan rasio sesuai layout aktif ({activeLayout.width}×{activeLayout.height} px).
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => customInputRef.current?.click()}
                className="min-h-[44px] px-4 rounded-xl bg-white text-zinc-950 font-semibold text-xs flex items-center gap-2 hover:bg-zinc-200 transition whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4" />
                <span>{customOverlayDataUrl ? 'Ganti PNG Overlay' : 'Pilih Frame PNG'}</span>
              </button>
              {customOverlayDataUrl && (
                <button
                  type="button"
                  onClick={onClearCustomOverlay}
                  className="min-h-[44px] px-3.5 rounded-xl bg-zinc-800 text-zinc-200 hover:text-white text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Hapus Overlay</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <hr className="border-zinc-800/80" />

      {/* 5. Caption, Tanggal & Live Strip Preview */}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_132px] gap-4 items-start">
        <div className="flex flex-col gap-3">
          <div>
            <label htmlFor="frame-caption-input" className="block text-sm font-semibold text-white mb-1.5">
              Teks Bawah Frame
            </label>
            <input
              id="frame-caption-input"
              type="text"
              maxLength={60}
              value={caption}
              onChange={(e) => onChangeCaption(e.target.value)}
              placeholder="Contoh: Wisuda & Sahabat"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#111113] border border-zinc-800 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400"
            />
          </div>

          <label className="flex items-center gap-3 min-h-[44px] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeDate}
              onChange={(e) => onChangeIncludeDate(e.target.checked)}
              className="w-5 h-5 rounded accent-rose-600 cursor-pointer"
            />
            <span className="text-sm text-zinc-300">
              Sertakan tanggal otomatis ({dateText})
            </span>
          </label>
        </div>

        {/* Live Rendered Mini Preview */}
        <div className="flex flex-col items-center">
          <div className="w-[120px] sm:w-[132px] rounded-xl overflow-hidden bg-[#111113] border border-zinc-800 p-1.5 flex items-center justify-center">
            {livePreviewUrl ? (
              <img
                src={livePreviewUrl}
                alt="Pratinjau Strip Langsung"
                referrerPolicy="no-referrer"
                data-testid="live-strip-preview"
                className="w-full h-auto max-h-[220px] object-contain rounded-lg"
              />
            ) : (
              <div className="w-full aspect-[1/2] bg-zinc-900 rounded-lg" />
            )}
          </div>
          <span className="text-[11px] text-zinc-500 mt-1.5">Pratinjau Frame</span>
        </div>
      </div>
    </aside>
  );
};
