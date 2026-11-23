import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Minus,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Scissors,
  Settings,
  Share2,
  Sparkles,
} from 'lucide-react';
import type {
  LayoutId,
  OperatorSettings,
  Print4RMode,
  RenderedGif,
  RenderedStrip,
  UploadedGifResult,
  UploadedStripResult,
} from '../types/photobooth';
import { buildPrint4RPlan, LAYOUT_SPECS } from '../utils/layoutMath';
import {
  dataUrlToFile,
  renderPrint4RSheetToDataUrl,
  triggerDataUrlDownload,
} from '../utils/canvasRenderer';
import { uploadAllMediaToImgBB } from '../utils/imgbbClient';
import { buildGalleryUrl } from '../utils/galleryCodec';
import { QrCodeCanvas } from './QrCodeCanvas';

interface SessionCompleteViewProps {
  strips: RenderedStrip[];
  gifs?: RenderedGif[];
  layoutId: LayoutId;
  settings: OperatorSettings;
  onStartNewSession: () => void;
  onOpenOperatorSettings: (tab?: 'branding' | 'imgbb' | 'backup') => void;
  onSyncPrintSheets: (sheetUrls: string[], copyCount: number) => void;
}

export const SessionCompleteView: React.FC<SessionCompleteViewProps> = ({
  strips,
  gifs = [],
  layoutId,
  settings,
  onStartNewSession,
  onOpenOperatorSettings,
  onSyncPrintSheets,
}) => {
  const layoutSpec = LAYOUT_SPECS[layoutId];
  const supportsModeSwitch = layoutSpec.category !== '4r';

  const [printMode, setPrintMode] = useState<Print4RMode>(
    strips.length > 1 ? 'pair' : 'duplicate',
  );
  const [showCutLines, setShowCutLines] = useState<boolean>(true);
  const [copyCount, setCopyCount] = useState<number>(1);
  const [sheetPreviews, setSheetPreviews] = useState<
    Array<{ label: string; dataUrl: string }>
  >([]);
  const [isComposingPrint, setIsComposingPrint] = useState<boolean>(false);
  const [printNotice, setPrintNotice] = useState<string | null>(null);

  // ImgBB & QR state
  const [isUploadingQr, setIsUploadingQr] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedResults, setUploadedResults] = useState<UploadedStripResult[]>([]);
  const [uploadedGifs, setUploadedGifs] = useState<UploadedGifResult[]>([]);
  const [mediaTab, setMediaTab] = useState<'all' | 'strips' | 'gifs'>('all');
  const [qrTab, setQrTab] = useState<'single' | 'per-strip'>('single');
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  const printPlan = useMemo(
    () =>
      buildPrint4RPlan(
        strips.map((s) => ({ stripIndex: s.stripIndex, dataUrl: s.dataUrl })),
        layoutId,
        printMode,
      ),
    [strips, layoutId, printMode],
  );

  // Render 300 DPI 4R print sheets whenever plan or cut lines change
  useEffect(() => {
    let cancelled = false;
    setIsComposingPrint(true);

    Promise.all(
      printPlan.map(async (item) => ({
        label: item.label,
        dataUrl: await renderPrint4RSheetToDataUrl(item, showCutLines),
      })),
    )
      .then((rendered) => {
        if (!cancelled) {
          setSheetPreviews(rendered);
          onSyncPrintSheets(
            rendered.map((r) => r.dataUrl),
            copyCount,
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPrintNotice('Gagal menyusun lembar cetak 4R.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsComposingPrint(false);
      });

    return () => {
      cancelled = true;
    };
  }, [printPlan, showCutLines, copyCount, onSyncPrintSheets]);

  const galleryUrl = useMemo(() => {
    if (uploadedResults.length === 0 && uploadedGifs.length === 0) return '';
    const firstStrip = strips[0];
    return buildGalleryUrl(settings.publicAppUrl, {
      u: uploadedResults.map((r) => r.url),
      g: uploadedGifs.length > 0 ? uploadedGifs.map((r) => r.url) : undefined,
      t: firstStrip?.caption || undefined,
      d: firstStrip?.includeDate ? firstStrip.dateText : undefined,
    });
  }, [uploadedResults, uploadedGifs, strips, settings.publicAppUrl]);

  const handleShareToPrinterApp = async () => {
    setPrintNotice(null);
    if (sheetPreviews.length === 0) return;

    const files: File[] = [];
    for (let copy = 1; copy <= copyCount; copy++) {
      sheetPreviews.forEach((sheet, idx) => {
        const suffix = copyCount > 1 ? `-copy${copy}` : '';
        files.push(
          dataUrlToFile(sheet.dataUrl, `LensaBooth-4R-lembar${idx + 1}${suffix}.png`),
        );
      });
    }

    const canNativeShareFiles =
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files });

    if (canNativeShareFiles) {
      try {
        await navigator.share({
          title: 'Cetak 4R LensaBooth',
          text: `Lembar cetak 4R (${files.length} halaman)`,
          files,
        });
        setPrintNotice(`Berhasil dikirim ke aplikasi printer (${files.length} file 4R).`);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
    }

    // Fallback for desktop or browsers without Web Share File support
    sheetPreviews.forEach((sheet, idx) => {
      triggerDataUrlDownload(sheet.dataUrl, `LensaBooth-4R-lembar${idx + 1}.png`);
    });
    setPrintNotice(
      'Browser ini belum mendukung Web Share File langsung ke app printer. File 4R (1200×1800 px) telah diunduh otomatis untuk dicetak.',
    );
  };

  const handleAndroidPrint = () => {
    setPrintNotice(null);
    onSyncPrintSheets(
      sheetPreviews.map((s) => s.dataUrl),
      copyCount,
    );
    window.setTimeout(() => {
      window.print();
    }, 60);
  };

  const handleUploadAndGenerateQr = async () => {
    setUploadError(null);
    if (!settings.imgbbApiKey.trim()) {
      setUploadError(
        'ImgBB API Key belum diisi. Silakan masukkan API Key di Pengaturan Operator terlebih dahulu.',
      );
      return;
    }

    setIsUploadingQr(true);
    try {
      const { stripResults, gifResults } = await uploadAllMediaToImgBB(
        strips,
        gifs,
        settings.imgbbApiKey,
        settings.imgbbExpiration,
      );
      setUploadedResults(stripResults);
      setUploadedGifs(gifResults);
      setQrTab('single');
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Gagal mengunggah foto dan animasi GIF ke ImgBB. Periksa koneksi internet dan API Key Anda.',
      );
    } finally {
      setIsUploadingQr(false);
    }
  };

  const handleCopyGalleryLink = async () => {
    if (!galleryUrl) return;
    try {
      await navigator.clipboard.writeText(galleryUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  };

  const expirationLabel =
    settings.imgbbExpiration === 900
      ? '15 menit'
      : settings.imgbbExpiration === 3600
        ? '1 jam'
        : '24 jam';

  return (
    <div className="flex flex-col gap-8" data-testid="session-complete-view">
      {/* Top completion header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-zinc-800/90 pb-5">
        <div>
          <p className="text-xs font-mono text-zinc-400 tabular-nums">
            Sesi Selesai · {strips.length} Strip · {layoutSpec.name} ({layoutSpec.width}×{layoutSpec.height} px · 300 DPI)
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mt-1.5">
            Semua Foto Siap Cetak & Unduh
          </h1>
        </div>
        <button
          type="button"
          onClick={onStartNewSession}
          className="min-h-[48px] px-5 py-2.5 rounded-xl bg-white text-zinc-950 font-semibold text-sm hover:bg-zinc-200 active:scale-[0.98] transition flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Mulai Sesi Baru</span>
        </button>
      </div>

      {/* Section 1: All Rendered Strips & GIFs in this Session */}
      <section aria-label="Daftar Semua Strip dan Animasi GIF Hasil Sesi">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-3.5">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-semibold text-white">
              Hasil Sesi Ini ({strips.length} Strip{gifs.length > 0 ? ` + ${gifs.length} GIF` : ''})
            </h2>
            {gifs.length > 0 && (
              <div
                className="inline-flex p-0.5 rounded-lg bg-[#111113] border border-zinc-800 text-xs"
                role="group"
                aria-label="Filter Tampilan Media"
              >
                <button
                  type="button"
                  onClick={() => setMediaTab('all')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                    mediaTab === 'all'
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Semua ({strips.length + gifs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMediaTab('strips')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                    mediaTab === 'strips'
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Strip ({strips.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMediaTab('gifs')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                    mediaTab === 'gifs'
                      ? 'bg-rose-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  GIF ({gifs.length})
                </button>
              </div>
            )}
          </div>
          <span className="text-xs text-zinc-400">
            Tersimpan otomatis di backup lokal perangkat
          </span>
        </div>

        {/* Photo Strips Grid */}
        {(mediaTab === 'all' || mediaTab === 'strips') && (
          <div className="flex flex-col gap-2">
            {mediaTab === 'all' && gifs.length > 0 && (
              <span className="text-xs font-semibold text-zinc-300">
                Photo Strip Cetak 300 DPI ({strips.length})
              </span>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {strips.map((strip) => (
                <div
                  key={strip.id}
                  className="bg-[#18181B] border border-zinc-800/90 rounded-2xl p-3 flex flex-col gap-3"
                >
                  <div className="flex-1 flex items-center justify-center bg-[#0F0F12] rounded-xl p-2 min-h-[190px]">
                    <img
                      src={strip.dataUrl}
                      alt={`Strip ${strip.stripIndex} dari ${strips.length}`}
                      referrerPolicy="no-referrer"
                      className="max-h-[240px] w-auto object-contain rounded-md shadow-md"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-300 tabular-nums">
                      Strip {strip.stripIndex}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDataUrlDownload(
                          strip.dataUrl,
                          `LensaBooth-Strip-${strip.stripIndex}.png`,
                        )
                      }
                      aria-label={`Download Strip ${strip.stripIndex}`}
                      className="min-h-[38px] px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PNG</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Looping Animated GIFs Grid */}
        {gifs.length > 0 && (mediaTab === 'all' || mediaTab === 'gifs') && (
          <div className={`flex flex-col gap-2 ${mediaTab === 'all' ? 'mt-4' : ''}`}>
            {mediaTab === 'all' && (
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-rose-500" />
                <span className="text-xs font-semibold text-rose-200">
                  Animasi GIF Looping ({gifs.length})
                </span>
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {gifs.map((gif) => (
                <div
                  key={gif.id}
                  className="bg-[#18181B] border border-rose-500/25 rounded-2xl p-3 flex flex-col gap-3 relative overflow-hidden"
                >
                  <div className="flex-1 flex flex-col items-center justify-center bg-[#0F0F12] rounded-xl p-2 min-h-[190px] relative">
                    <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-rose-600/90 text-white text-[10px] font-semibold flex items-center gap-1 shadow-sm backdrop-blur-sm z-10">
                      <Film className="w-2.5 h-2.5" />
                      <span>GIF</span>
                    </div>
                    <img
                      src={gif.dataUrl}
                      alt={`Animasi GIF Strip ${gif.stripIndex}`}
                      referrerPolicy="no-referrer"
                      className="max-h-[240px] w-auto object-contain rounded-md shadow-md"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-medium text-zinc-300 tabular-nums block truncate">
                        Animasi GIF {gif.stripIndex}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500 block truncate">
                        {gif.width}×{gif.height} px
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDataUrlDownload(
                          gif.dataUrl,
                          `LensaBooth-Animasi-${gif.stripIndex}.gif`,
                        )
                      }
                      aria-label={`Download GIF Strip ${gif.stripIndex}`}
                      className="min-h-[38px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>GIF</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Section 2 & 3: 2-column Print 4R + 1 QR Gallery */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Column A: Cetak Foto 4R Android */}
        <section
          aria-label="Cetak Foto 4R Android"
          className="bg-[#18181B] border border-zinc-800/90 rounded-2xl p-5 flex flex-col gap-5"
        >
          <div>
            <h2 className="text-lg font-semibold text-white">Cetak Foto 4R (4×6 Inci)</h2>
            <p className="text-xs text-zinc-400 mt-1 tabular-nums">
              Penyusun lembar cetak otomatis 1200×1800 px · {sheetPreviews.length} lembar × {copyCount} copy = {sheetPreviews.length * copyCount} halaman cetak
            </p>
          </div>

          {/* Mode & Cutline controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {supportsModeSwitch && (
              <div
                className="inline-flex p-1 rounded-xl bg-[#111113] border border-zinc-800"
                role="group"
                aria-label="Mode Susunan 4R"
              >
                <button
                  type="button"
                  onClick={() => setPrintMode('duplicate')}
                  aria-pressed={printMode === 'duplicate'}
                  className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                    printMode === 'duplicate'
                      ? 'bg-white text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Mode Duplikat (2×)
                </button>
                <button
                  type="button"
                  onClick={() => setPrintMode('pair')}
                  aria-pressed={printMode === 'pair'}
                  className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                    printMode === 'pair'
                      ? 'bg-white text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Mode Pasangan
                </button>
              </div>
            )}

            {supportsModeSwitch && (
              <label className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl bg-[#111113] border border-zinc-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showCutLines}
                  onChange={(e) => setShowCutLines(e.target.checked)}
                  className="w-4 h-4 accent-rose-600"
                />
                <Scissors className="w-3.5 h-3.5 text-zinc-400" />
                <span className="text-xs font-medium text-zinc-200 whitespace-nowrap">
                  Garis Potong Tipis
                </span>
              </label>
            )}
          </div>

          {/* 4R Sheet Visual Previews */}
          <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
            {isComposingPrint ? (
              <div className="w-full h-[220px] rounded-xl bg-[#111113] border border-zinc-800 flex items-center justify-center gap-2 text-xs text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Menyusun lembar cetak 4R...</span>
              </div>
            ) : (
              sheetPreviews.map((sheet, idx) => (
                <div
                  key={idx}
                  className="shrink-0 bg-[#111113] border border-zinc-800 rounded-xl p-2.5 flex flex-col items-center gap-2"
                >
                  <img
                    src={sheet.dataUrl}
                    alt={sheet.label}
                    referrerPolicy="no-referrer"
                    data-testid={`print-sheet-preview-${idx + 1}`}
                    className="h-[210px] w-auto object-contain rounded-md bg-white shadow"
                  />
                  <span className="text-[11px] text-zinc-400 max-w-[160px] truncate tabular-nums">
                    {sheet.label}
                  </span>
                </div>
              ))
            )}
          </div>

          {/* Copy Count Selector */}
          <div className="flex items-center justify-between bg-[#111113] border border-zinc-800 rounded-xl px-4 py-2.5">
            <div>
              <p className="text-sm font-semibold text-white">Jumlah Copy</p>
              <p className="text-xs text-zinc-400">Per lembar cetak 4R</p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setCopyCount((c) => Math.max(1, c - 1))}
                aria-label="Kurangi Jumlah Copy"
                className="w-11 h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white flex items-center justify-center transition"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span
                data-testid="print-copy-count"
                className="w-8 text-center font-mono text-lg font-semibold text-white tabular-nums"
              >
                {copyCount}
              </span>
              <button
                type="button"
                onClick={() => setCopyCount((c) => Math.min(10, c + 1))}
                aria-label="Tambah Jumlah Copy"
                className="w-11 h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white flex items-center justify-center transition"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Two Print Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleShareToPrinterApp}
              disabled={isComposingPrint || sheetPreviews.length === 0}
              className="min-h-[52px] px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition whitespace-nowrap"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span>Kirim ke App Printer</span>
            </button>

            <button
              type="button"
              onClick={handleAndroidPrint}
              disabled={isComposingPrint || sheetPreviews.length === 0}
              className="min-h-[52px] px-4 py-3 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-50 text-zinc-950 font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition whitespace-nowrap"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Cetak via Android Print</span>
            </button>
          </div>

          {printNotice && (
            <p className="text-xs text-zinc-300 bg-[#111113] border border-zinc-800 rounded-xl p-3 leading-relaxed">
              {printNotice}
            </p>
          )}
        </section>

        {/* Column B: Scan 1 QR Code untuk Semua Strip & GIF */}
        <section
          aria-label="Scan 1 QR Code untuk Semua Strip dan GIF"
          className="bg-[#18181B] border border-zinc-800/90 rounded-2xl p-5 flex flex-col gap-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Scan 1 QR untuk Strip & GIF
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Unggah paralel ke ImgBB · Hapus otomatis {expirationLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenOperatorSettings('imgbb')}
              aria-label="Atur ImgBB API Key"
              className="min-h-[40px] px-3 rounded-xl bg-[#111113] border border-zinc-800 hover:border-zinc-600 text-xs font-medium text-zinc-300 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Atur ImgBB</span>
            </button>
          </div>

          {uploadedResults.length === 0 && uploadedGifs.length === 0 ? (
            <div className="bg-[#111113] border border-zinc-800 rounded-2xl p-6 flex flex-col items-center text-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                <QrCode className="w-7 h-7 text-zinc-300" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">
                  Buat 1 QR Code Galeri Pelanggan
                </p>
                <p className="text-xs text-zinc-400 mt-1 max-w-sm leading-relaxed">
                  Seluruh {strips.length} strip {gifs.length > 0 ? `dan ${gifs.length} animasi GIF ` : ''}akan diunggah paralel ke ImgBB dan digabung ke 1 tautan galeri mobile yang bisa langsung di-scan pelanggan.
                </p>
              </div>

              <button
                type="button"
                onClick={handleUploadAndGenerateQr}
                disabled={isUploadingQr}
                data-testid="upload-qr-button"
                className="min-h-[52px] px-6 py-3 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-zinc-950 font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition whitespace-nowrap"
              >
                {isUploadingQr ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      Mengunggah {strips.length} Strip{gifs.length > 0 ? ` & ${gifs.length} GIF` : ''}...
                    </span>
                  </>
                ) : (
                  <>
                    <QrCode className="w-4 h-4" />
                    <span>Upload & Tampilkan 1 QR</span>
                  </>
                )}
              </button>

              {uploadError && (
                <div
                  role="alert"
                  className="w-full text-left bg-rose-950/50 border border-rose-500/40 rounded-xl p-3.5 text-xs text-rose-200 flex flex-col gap-2.5"
                >
                  <p>{uploadError}</p>
                  {!settings.imgbbApiKey.trim() && (
                    <button
                      type="button"
                      onClick={() => onOpenOperatorSettings('imgbb')}
                      className="self-start min-h-[38px] px-3.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition"
                    >
                      Buka Pengaturan ImgBB
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Tab switcher: 1 QR Semua Media vs Cadangan QR Per Item */}
              <div
                className="grid grid-cols-2 gap-1 p-1 bg-[#111113] rounded-xl border border-zinc-800"
                role="tablist"
                aria-label="Mode QR Code"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={qrTab === 'single'}
                  onClick={() => setQrTab('single')}
                  className={`min-h-[42px] rounded-lg text-xs font-semibold transition ${
                    qrTab === 'single'
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  1 QR Semua Media ({uploadedResults.length + uploadedGifs.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={qrTab === 'per-strip'}
                  onClick={() => setQrTab('per-strip')}
                  className={`min-h-[42px] rounded-lg text-xs font-semibold transition ${
                    qrTab === 'per-strip'
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  QR Per Item (Cadangan)
                </button>
              </div>

              {qrTab === 'single' ? (
                <div className="bg-[#111113] border border-zinc-800 rounded-2xl p-5 flex flex-col items-center gap-4">
                  <QrCodeCanvas
                    value={galleryUrl}
                    size={220}
                    label="QR Code Galeri Semua Strip dan Animasi GIF"
                  />
                  <p className="text-xs text-zinc-400 text-center max-w-xs leading-relaxed">
                    Arahkan kamera HP pelanggan ke QR Code di atas untuk membuka galeri dan mengunduh semua {uploadedResults.length} strip foto{uploadedGifs.length > 0 ? ` sekaligus ${uploadedGifs.length} file animasi GIF` : ''} dari 1 tautan yang sama.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 w-full">
                    <button
                      type="button"
                      onClick={handleCopyGalleryLink}
                      className="min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold flex items-center gap-2 transition whitespace-nowrap"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-400" />
                          <span>Link Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>Salin Link Galeri</span>
                        </>
                      )}
                    </button>
                    <a
                      href={galleryUrl}
                      className="min-h-[44px] px-4 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold flex items-center gap-2 transition whitespace-nowrap"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Buka Galeri</span>
                    </a>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {uploadedResults.map((res) => (
                    <div
                      key={`strip-${res.stripIndex}`}
                      className="bg-[#111113] border border-zinc-800 rounded-2xl p-4 flex flex-col items-center gap-3"
                    >
                      <span className="text-xs font-semibold text-zinc-200">
                        Photo Strip {res.stripIndex}
                      </span>
                      <QrCodeCanvas
                        value={res.url}
                        size={150}
                        label={`QR Code Strip ${res.stripIndex}`}
                      />
                      <a
                        href={res.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-zinc-400 hover:text-white underline underline-offset-4"
                      >
                        Buka Foto Langsung
                      </a>
                    </div>
                  ))}

                  {uploadedGifs.map((res) => (
                    <div
                      key={`gif-${res.stripIndex}`}
                      className="bg-[#111113] border border-rose-500/25 rounded-2xl p-4 flex flex-col items-center gap-3"
                    >
                      <div className="flex items-center gap-1.5">
                        <Sparkles className="w-3 h-3 text-rose-500" />
                        <span className="text-xs font-semibold text-rose-200">
                          Animasi GIF {res.stripIndex}
                        </span>
                      </div>
                      <QrCodeCanvas
                        value={res.url}
                        size={150}
                        label={`QR Code Animasi GIF ${res.stripIndex}`}
                      />
                      <a
                        href={res.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-rose-300 hover:text-rose-100 underline underline-offset-4"
                      >
                        Buka GIF Langsung
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
