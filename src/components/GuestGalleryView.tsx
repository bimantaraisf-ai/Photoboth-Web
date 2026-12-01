import React, { useState } from 'react';
import { AlertCircle, Check, Download, Film, Loader2, RefreshCw, Share2, Sparkles } from 'lucide-react';
import type { GalleryPayload } from '../types/photobooth';
import { detectImageMimeFromBytes, triggerBlobDownload } from '../utils/canvasRenderer';
import { getGuestImageCandidateUrls } from '../utils/galleryCodec';

interface GuestGalleryViewProps {
  payload: GalleryPayload | null;
}

const GUEST_FETCH_TIMEOUT_MS = 15_000;

async function fetchValidatedImageBlob(urls: string[]): Promise<Blob | null> {
  for (const candidate of urls) {
    const controller = new AbortController();
    const timerId = window.setTimeout(() => controller.abort(), GUEST_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(candidate, {
        mode: 'cors',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) continue;

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      // Reject ISP HTML block pages (e.g., Internet Positif returning HTTP 200 text/html)
      if (contentType && !contentType.startsWith('image/')) continue;

      const arrayBuffer = await response.arrayBuffer();
      if (arrayBuffer.byteLength < 64) continue;

      const detectedMime = detectImageMimeFromBytes(new Uint8Array(arrayBuffer));
      if (!detectedMime) continue;

      return new Blob([arrayBuffer], { type: detectedMime });
    } catch {
      // Try next CDN fallback candidate
    } finally {
      window.clearTimeout(timerId);
    }
  }
  return null;
}

function extensionFromMime(mime: string): string {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/gif') return 'gif';
  return 'png';
}

export const GuestGalleryView: React.FC<GuestGalleryViewProps> = ({ payload }) => {
  // Photo Strips state
  const [downloadingIndex, setDownloadingIndex] = useState<number | null>(null);
  const [downloadedIndices, setDownloadedIndices] = useState<Record<number, boolean>>({});
  const [candidateIndexMap, setCandidateIndexMap] = useState<Record<number, number>>({});
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const [imageDims, setImageDims] = useState<Record<number, { w: number; h: number }>>({});
  const [downloadErrorMap, setDownloadErrorMap] = useState<Record<number, string>>({});

  // Animasi GIFs state
  const [downloadingGifIndex, setDownloadingGifIndex] = useState<number | null>(null);
  const [downloadedGifIndices, setDownloadedGifIndices] = useState<Record<number, boolean>>({});
  const [candidateGifIndexMap, setCandidateGifIndexMap] = useState<Record<number, number>>({});
  const [failedGifs, setFailedGifs] = useState<Record<number, boolean>>({});
  const [gifDims, setGifDims] = useState<Record<number, { w: number; h: number }>>({});
  const [downloadGifErrorMap, setDownloadGifErrorMap] = useState<Record<number, string>>({});

  const getOrderedCandidates = (originalUrl: string, idx: number, isGif = false): string[] => {
    const all = getGuestImageCandidateUrls(originalUrl);
    const activeIdx = isGif ? (candidateGifIndexMap[idx] ?? 0) : (candidateIndexMap[idx] ?? 0);
    if (activeIdx <= 0 || activeIdx >= all.length) return all;
    return [all[activeIdx], ...all.filter((_, i) => i !== activeIdx)];
  };

  const handleImageError = (originalUrl: string, idx: number) => {
    const candidates = getGuestImageCandidateUrls(originalUrl);
    const currentIdx = candidateIndexMap[idx] ?? 0;
    const nextIdx = currentIdx + 1;

    if (nextIdx < candidates.length) {
      setCandidateIndexMap((prev) => ({ ...prev, [idx]: nextIdx }));
    } else {
      setFailedImages((prev) => ({ ...prev, [idx]: true }));
    }
  };

  const handleGifError = (originalUrl: string, idx: number) => {
    const candidates = getGuestImageCandidateUrls(originalUrl);
    const currentIdx = candidateGifIndexMap[idx] ?? 0;
    const nextIdx = currentIdx + 1;

    if (nextIdx < candidates.length) {
      setCandidateGifIndexMap((prev) => ({ ...prev, [idx]: nextIdx }));
    } else {
      setFailedGifs((prev) => ({ ...prev, [idx]: true }));
    }
  };

  const handleRetryImage = (idx: number) => {
    setFailedImages((prev) => ({ ...prev, [idx]: false }));
    setCandidateIndexMap((prev) => ({ ...prev, [idx]: 0 }));
    setDownloadErrorMap((prev) => {
      const next = { ...prev };
      delete next[idx];
      return next;
    });
  };

  const handleRetryGif = (idx: number) => {
    setFailedGifs((prev) => ({ ...prev, [idx]: false }));
    setCandidateGifIndexMap((prev) => ({ ...prev, [idx]: 0 }));
    setDownloadGifErrorMap((prev) => {
      const next = { ...prev };
      delete next[idx];
      return next;
    });
  };

  const handleSavePhoto = async (originalUrl: string, idx: number) => {
    setDownloadingIndex(idx);
    setDownloadErrorMap((prev) => {
      const next = { ...prev };
      delete next[idx];
      return next;
    });

    try {
      const candidates = getOrderedCandidates(originalUrl, idx, false);
      const blob = await fetchValidatedImageBlob(candidates);

      if (blob) {
        const ext = extensionFromMime(blob.type);
        const filename = `LensaBooth-Photo-Strip-${idx + 1}.${ext}`;
        triggerBlobDownload(blob, filename);
        setDownloadedIndices((prev) => ({ ...prev, [idx]: true }));
        return;
      }

      setDownloadErrorMap((prev) => ({
        ...prev,
        [idx]:
          'Gagal mengunduh otomatis di jaringan ini. Coba ketuk Bagikan/Simpan atau tekan lama gambar di atas lalu pilih "Download gambar".',
      }));
    } finally {
      setDownloadingIndex(null);
    }
  };

  const handleSaveGif = async (originalUrl: string, idx: number) => {
    setDownloadingGifIndex(idx);
    setDownloadGifErrorMap((prev) => {
      const next = { ...prev };
      delete next[idx];
      return next;
    });

    try {
      const candidates = getOrderedCandidates(originalUrl, idx, true);
      const blob = await fetchValidatedImageBlob(candidates);

      if (blob) {
        const filename = `LensaBooth-Animasi-${idx + 1}.gif`;
        triggerBlobDownload(blob, filename);
        setDownloadedGifIndices((prev) => ({ ...prev, [idx]: true }));
        return;
      }

      setDownloadGifErrorMap((prev) => ({
        ...prev,
        [idx]:
          'Gagal mengunduh GIF otomatis. Coba ketuk Bagikan atau tekan lama gambar animasi lalu pilih "Download gambar".',
      }));
    } finally {
      setDownloadingGifIndex(null);
    }
  };

  const handleSharePhoto = async (originalUrl: string, idx: number) => {
    setDownloadingIndex(idx);
    try {
      const candidates = getOrderedCandidates(originalUrl, idx, false);
      const blob = await fetchValidatedImageBlob(candidates);
      if (!blob) {
        setDownloadErrorMap((prev) => ({
          ...prev,
          [idx]: 'Foto belum dapat diambil dari jaringan. Periksa koneksi lalu coba lagi.',
        }));
        return;
      }

      const ext = extensionFromMime(blob.type);
      const file = new File([blob], `LensaBooth-Photo-Strip-${idx + 1}.${ext}`, {
        type: blob.type || 'image/png',
      });

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: payload?.t || 'Photo Strip LensaBooth',
          files: [file],
        });
        setDownloadedIndices((prev) => ({ ...prev, [idx]: true }));
      } else {
        triggerBlobDownload(blob, file.name);
        setDownloadedIndices((prev) => ({ ...prev, [idx]: true }));
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    } finally {
      setDownloadingIndex(null);
    }
  };

  const handleShareGif = async (originalUrl: string, idx: number) => {
    setDownloadingGifIndex(idx);
    try {
      const candidates = getOrderedCandidates(originalUrl, idx, true);
      const blob = await fetchValidatedImageBlob(candidates);
      if (!blob) {
        setDownloadGifErrorMap((prev) => ({
          ...prev,
          [idx]: 'GIF belum dapat diambil dari jaringan. Periksa koneksi lalu coba lagi.',
        }));
        return;
      }

      const file = new File([blob], `LensaBooth-Animasi-${idx + 1}.gif`, {
        type: 'image/gif',
      });

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: `${payload?.t || 'LensaBooth'} — Animasi GIF`,
          files: [file],
        });
        setDownloadedGifIndices((prev) => ({ ...prev, [idx]: true }));
      } else {
        triggerBlobDownload(blob, file.name);
        setDownloadedGifIndices((prev) => ({ ...prev, [idx]: true }));
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    } finally {
      setDownloadingGifIndex(null);
    }
  };

  const hasStrips = Boolean(payload && Array.isArray(payload.u) && payload.u.length > 0);
  const hasGifs = Boolean(payload && Array.isArray(payload.g) && payload.g.length > 0);

  if (!payload || (!hasStrips && !hasGifs)) {
    return (
      <main
        data-testid="guest-gallery-error"
        className="min-h-screen bg-[#F9F9F8] text-zinc-900 flex items-center justify-center p-6"
      >
        <div className="max-w-sm w-full bg-white border border-zinc-200 rounded-3xl p-7 text-center shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-zinc-900">
            Tautan Galeri Tidak Valid
          </h1>
          <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
            QR Code atau tautan foto yang dibuka sudah kedaluwarsa atau rusak. Silakan pindai ulang QR Code di layar booth.
          </p>
        </div>
      </main>
    );
  }

  const supportsNativeFileShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const countSummary = [
    hasStrips && payload.u ? `${payload.u.length} Photo Strip` : '',
    hasGifs && payload.g ? `${payload.g.length} Animasi GIF` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <main
      data-testid="guest-gallery-view"
      className="min-h-screen bg-[#F9F9F8] text-zinc-900 pb-16"
    >
      {/* Clean minimal gallery paper header */}
      <header className="sticky top-0 z-20 bg-[#F9F9F8]/90 backdrop-blur-md border-b border-zinc-200/80 px-5 py-4">
        <div className="max-w-lg mx-auto flex items-baseline justify-between gap-4">
          <span className="font-serif text-lg font-semibold tracking-tight text-zinc-900 truncate">
            {payload.t || 'Galeri Foto Anda'}
          </span>
          <span className="text-xs font-mono text-zinc-500 whitespace-nowrap shrink-0 tabular-nums">
            {countSummary}
            {payload.d ? ` · ${payload.d}` : ''}
          </span>
        </div>
      </header>

      {/* Main content */}
      <div className="max-w-lg mx-auto px-4 pt-6 flex flex-col gap-8">
        <div className="text-center px-2">
          <h1 className="font-serif text-2xl font-semibold text-zinc-900 tracking-tight">
            {payload.t || 'Terima Kasih Sudah Berfoto'}
          </h1>
          <p className="text-sm text-zinc-600 mt-1.5">
            Unduh Photo Strip beresolusi 300 DPI dan Animasi GIF Anda ke galeri HP melalui tombol di bawah.
          </p>
        </div>

        {/* SECTION 1: PHOTO STRIP */}
        {hasStrips && payload.u && (
          <section aria-label="Daftar Photo Strip" className="flex flex-col gap-6">
            <div className="flex items-center gap-2 border-b border-zinc-200 pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Photo Strip ({payload.u.length})
              </span>
            </div>

            {payload.u.map((originalUrl, idx) => {
              const candidates = getGuestImageCandidateUrls(originalUrl);
              const candidateIdx = candidateIndexMap[idx] ?? 0;
              const activeSrc = candidates[candidateIdx] ?? originalUrl;

              const isDownloading = downloadingIndex === idx;
              const isSaved = Boolean(downloadedIndices[idx]);
              const hasFailed = Boolean(failedImages[idx]);
              const dims = imageDims[idx];
              const downloadErr = downloadErrorMap[idx];

              return (
                <article
                  key={`strip-${idx}-${originalUrl}`}
                  className="bg-white border border-zinc-200/90 rounded-3xl p-4 shadow-sm flex flex-col gap-4"
                >
                  <div className="flex items-center justify-between px-1 text-xs text-zinc-500 tabular-nums">
                    <span className="font-semibold text-zinc-800 text-sm">
                      Photo Strip {idx + 1}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600 font-mono text-[11px]">
                      {dims ? `${dims.w}×${dims.h} px · 300 DPI` : 'Resolusi Cetak 300 DPI'}
                    </span>
                  </div>

                  <div className="w-full rounded-2xl bg-zinc-100 overflow-hidden flex items-center justify-center min-h-[260px] p-3">
                    {hasFailed ? (
                      <div className="text-center p-6 flex flex-col items-center gap-3">
                        <div>
                          <p className="text-sm font-medium text-zinc-700">
                            Foto belum dapat dimuat
                          </p>
                          <p className="text-xs text-zinc-500 mt-1 max-w-xs">
                            Koneksi seluler mungkin sedang terganggu atau masa aktif tautan foto telah berakhir.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRetryImage(idx)}
                          className="min-h-[42px] px-4 rounded-xl bg-zinc-900 text-white text-xs font-semibold flex items-center gap-2 hover:bg-zinc-800 transition"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Coba Muat Ulang</span>
                        </button>
                      </div>
                    ) : (
                      <img
                        key={activeSrc}
                        src={activeSrc}
                        alt={`Photo Strip ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        onLoad={(e) => {
                          const img = e.currentTarget;
                          if (img.naturalWidth && img.naturalHeight) {
                            setImageDims((prev) => ({
                              ...prev,
                              [idx]: { w: img.naturalWidth, h: img.naturalHeight },
                            }));
                          }
                        }}
                        onError={() => handleImageError(originalUrl, idx)}
                        className="max-h-[54vh] max-w-full w-auto h-auto object-contain rounded-xl shadow-md"
                      />
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isDownloading}
                      onClick={() => handleSavePhoto(originalUrl, idx)}
                      className="flex-1 min-h-[50px] px-5 py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition"
                    >
                      {isDownloading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Mengunduh Foto...</span>
                        </>
                      ) : isSaved ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-400" />
                          <span>Simpan Foto Lagi</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-4 h-4" />
                          <span>Simpan Foto</span>
                        </>
                      )}
                    </button>

                    {supportsNativeFileShare && (
                      <button
                        type="button"
                        disabled={isDownloading}
                        onClick={() => handleSharePhoto(originalUrl, idx)}
                        aria-label={`Bagikan Photo Strip ${idx + 1}`}
                        className="min-h-[50px] px-4 rounded-2xl bg-zinc-100 hover:bg-zinc-200 disabled:opacity-50 text-zinc-900 font-semibold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition shrink-0"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>Bagikan</span>
                      </button>
                    )}
                  </div>

                  {downloadErr && (
                    <p
                      role="alert"
                      className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 leading-relaxed"
                    >
                      {downloadErr}
                    </p>
                  )}
                </article>
              );
            })}
          </section>
        )}

        {/* SECTION 2: ANIMASI GIF */}
        {hasGifs && payload.g && (
          <section aria-label="Daftar Animasi GIF" className="flex flex-col gap-6">
            <div className="flex items-center gap-2 border-b border-zinc-200 pb-2">
              <Sparkles className="w-4 h-4 text-rose-500" />
              <span className="text-xs font-bold uppercase tracking-wider text-rose-600">
                Animasi GIF ({payload.g.length})
              </span>
            </div>

            {payload.g.map((originalUrl, gIdx) => {
              const candidates = getGuestImageCandidateUrls(originalUrl);
              const candidateIdx = candidateGifIndexMap[gIdx] ?? 0;
              const activeSrc = candidates[candidateIdx] ?? originalUrl;

              const isDownloading = downloadingGifIndex === gIdx;
              const isSaved = Boolean(downloadedGifIndices[gIdx]);
              const hasFailed = Boolean(failedGifs[gIdx]);
              const dims = gifDims[gIdx];
              const downloadErr = downloadGifErrorMap[gIdx];

              return (
                <article
                  key={`gif-${gIdx}-${originalUrl}`}
                  className="bg-white border border-rose-200 rounded-3xl p-4 shadow-sm flex flex-col gap-4"
                >
                  <div className="flex items-center justify-between px-1 text-xs text-zinc-500 tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <Film className="w-4 h-4 text-rose-600" />
                      <span className="font-semibold text-zinc-900 text-sm">
                        Animasi GIF{payload.g && payload.g.length > 1 ? ` ${gIdx + 1}` : ''}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-600 font-mono text-[11px] font-semibold">
                      {dims ? `${dims.w}×${dims.h} px · GIF Looping` : 'Animasi Looping'}
                    </span>
                  </div>

                  <div className="w-full rounded-2xl bg-zinc-950 overflow-hidden flex items-center justify-center min-h-[260px] p-3 relative">
                    {hasFailed ? (
                      <div className="text-center p-6 flex flex-col items-center gap-3">
                        <div>
                          <p className="text-sm font-medium text-zinc-300">
                            Animasi GIF belum dapat dimuat
                          </p>
                          <p className="text-xs text-zinc-400 mt-1 max-w-xs">
                            Koneksi seluler mungkin sedang terganggu atau masa aktif tautan telah berakhir.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRetryGif(gIdx)}
                          className="min-h-[42px] px-4 rounded-xl bg-white text-zinc-900 text-xs font-semibold flex items-center gap-2 hover:bg-zinc-200 transition"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Coba Muat Ulang</span>
                        </button>
                      </div>
                    ) : (
                      <img
                        key={activeSrc}
                        src={activeSrc}
                        alt={`Animasi GIF ${gIdx + 1}`}
                        referrerPolicy="no-referrer"
                        onLoad={(e) => {
                          const img = e.currentTarget;
                          if (img.naturalWidth && img.naturalHeight) {
                            setGifDims((prev) => ({
                              ...prev,
                              [gIdx]: { w: img.naturalWidth, h: img.naturalHeight },
                            }));
                          }
                        }}
                        onError={() => handleGifError(originalUrl, gIdx)}
                        className="max-h-[54vh] max-w-full w-auto h-auto object-contain rounded-xl shadow-md"
                      />
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isDownloading}
                      onClick={() => handleSaveGif(originalUrl, gIdx)}
                      className="flex-1 min-h-[50px] px-5 py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition shadow-sm"
                    >
                      {isDownloading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Mengunduh GIF...</span>
                        </>
                      ) : isSaved ? (
                        <>
                          <Check className="w-4 h-4 text-white" />
                          <span>Simpan GIF Lagi</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-4 h-4" />
                          <span>Simpan GIF</span>
                        </>
                      )}
                    </button>

                    {supportsNativeFileShare && (
                      <button
                        type="button"
                        disabled={isDownloading}
                        onClick={() => handleShareGif(originalUrl, gIdx)}
                        aria-label={`Bagikan Animasi GIF ${gIdx + 1}`}
                        className="min-h-[50px] px-4 rounded-2xl bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 font-semibold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition shrink-0"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>Bagikan</span>
                      </button>
                    )}
                  </div>

                  {downloadErr && (
                    <p
                      role="alert"
                      className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 leading-relaxed"
                    >
                      {downloadErr}
                    </p>
                  )}
                </article>
              );
            })}
          </section>
        )}

        <footer className="text-center pt-4 pb-6 text-xs text-zinc-500">
          LensaBooth · Simpan foto & GIF segera sebelum tautan otomatis kedaluwarsa.
        </footer>
      </div>
    </main>
  );
};
