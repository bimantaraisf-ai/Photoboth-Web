import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Camera,
  Download,
  Eye,
  EyeOff,
  Film,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  BackupSessionRecord,
  CameraDeviceInfo,
  ImgBBExpirationSeconds,
  OperatorSettings,
} from '../types/photobooth';
import {
  compressBrandImageToDataUrl,
  getDefaultPublicAppUrl,
} from '../utils/settingsStorage';
import {
  buildAllBackupsZip,
  clearAllBackups,
  computeBackupStats,
  deleteSessionBackup,
  listSessionBackups,
} from '../utils/indexedDbBackup';
import {
  dataUrlToFile,
  triggerBlobDownload,
  triggerDataUrlDownload,
} from '../utils/canvasRenderer';
import { THEME_ACCENT_LIST } from '../utils/themeAccents';

export type OperatorSettingsTab = 'branding' | 'imgbb' | 'backup';

interface OperatorSettingsModalProps {
  isOpen: boolean;
  initialTab: OperatorSettingsTab;
  settings: OperatorSettings;
  storagePersisted: boolean;
  cameraDevices: CameraDeviceInfo[];
  onRefreshCameraDevices: () => void;
  onSaveSettings: (next: OperatorSettings) => void;
  onClose: () => void;
}

export const OperatorSettingsModal: React.FC<OperatorSettingsModalProps> = ({
  isOpen,
  initialTab,
  settings,
  storagePersisted,
  cameraDevices,
  onRefreshCameraDevices,
  onSaveSettings,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<OperatorSettingsTab>(initialTab);
  const [draft, setDraft] = useState<OperatorSettings>(settings);
  const [showApiKey, setShowApiKey] = useState<boolean>(false);
  const [showPin, setShowPin] = useState<boolean>(false);
  const [savedToast, setSavedToast] = useState<boolean>(false);
  const [logoUploadError, setLogoUploadError] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const cameraBgInputRef = useRef<HTMLInputElement | null>(null);
  const attractBgInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Backup history state
  const [sessions, setSessions] = useState<BackupSessionRecord[]>([]);
  const [loadingBackups, setLoadingBackups] = useState<boolean>(false);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [previewSession, setPreviewSession] = useState<BackupSessionRecord | null>(
    null,
  );
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Double-confirmation state for clearing all history
  const [clearStep, setClearStep] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setDraft(settings);
      setClearStep(0);
      setShareFeedback(null);
      setLogoUploadError(null);
      onRefreshCameraDevices();
      window.setTimeout(() => dialogRef.current?.focus(), 0);
    } else {
      // Release potentially large IndexedDB Base64 arrays when modal closes
      setSessions([]);
      setPreviewSession(null);
    }
  }, [isOpen, initialTab, settings, onRefreshCameraDevices]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const refreshBackups = useCallback(async () => {
    setLoadingBackups(true);
    try {
      const list = await listSessionBackups();
      setSessions(list);
    } catch {
      setSessions([]);
    } finally {
      setLoadingBackups(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && activeTab === 'backup') {
      refreshBackups();
    }
  }, [isOpen, activeTab, refreshBackups]);

  if (!isOpen) return null;

  const stats = computeBackupStats(sessions);

  const commitSettings = (nextDraft: OperatorSettings) => {
    const cleanedUrl = nextDraft.publicAppUrl.trim() || getDefaultPublicAppUrl();
    const cleanedTitle = nextDraft.eventTitle.trim() || 'LensaBooth Studio';
    const next: OperatorSettings = {
      ...nextDraft,
      eventTitle: cleanedTitle,
      eventSubtitle: nextDraft.eventSubtitle.trim(),
      eventDate: nextDraft.eventDate.trim(),
      studioDefaultCaption: nextDraft.syncEventCaptionToStrip
        ? cleanedTitle
        : nextDraft.studioDefaultCaption.trim() || cleanedTitle,
      imgbbApiKey: nextDraft.imgbbApiKey.trim(),
      publicAppUrl: cleanedUrl,
      operatorPin: nextDraft.operatorPin.trim(),
    };
    onSaveSettings(next);
    setDraft(next);
    setSavedToast(true);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setSavedToast(false);
    }, 2000);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    commitSettings(draft);
  };

  const handleUploadEventLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoUploadError(null);
    try {
      const dataUrl = await compressBrandImageToDataUrl(file, 960);
      setDraft((d) => ({ ...d, eventLogoDataUrl: dataUrl }));
    } catch (err) {
      setLogoUploadError(
        err instanceof Error ? err.message : 'Gagal memproses gambar acara.',
      );
    }
  };

  const handleUploadCameraBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressBrandImageToDataUrl(file, 1280);
      setDraft((d) => ({ ...d, cameraScreenWallpaperDataUrl: dataUrl }));
    } catch (err) {
      console.warn('Gagal memproses wallpaper kamera:', err);
    }
  };

  const handleUploadAttractBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressBrandImageToDataUrl(file, 1280);
      setDraft((d) => ({ ...d, attractBackgroundDataUrl: dataUrl }));
    } catch (err) {
      console.warn('Gagal memproses background layar depan:', err);
    }
  };

  const handleToggleAutoDownload = (checked: boolean) => {
    const next = { ...draft, autoDownloadToDevice: checked };
    setDraft(next);
    onSaveSettings(next);
  };

  const handleDownloadAllZip = async () => {
    if (sessions.length === 0 || isExportingZip) return;
    setIsExportingZip(true);
    try {
      const blob = await buildAllBackupsZip(sessions);
      const stamp = new Date().toISOString().slice(0, 10);
      triggerBlobDownload(blob, `LensaBooth-Backup-${stamp}.zip`);
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleShareSessionToWhatsApp = async (session: BackupSessionRecord) => {
    setShareFeedback(null);
    const files = session.strips.map((strip) =>
      dataUrlToFile(strip.dataUrl, `LensaBooth-Strip-${strip.stripIndex}.png`),
    );
    if (session.gifs) {
      session.gifs.forEach((gif) => {
        files.push(
          dataUrlToFile(gif.dataUrl, `LensaBooth-Animasi-${gif.stripIndex}.gif`),
        );
      });
    }

    const canShare =
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files });

    if (canShare) {
      try {
        await navigator.share({
          title: session.caption || 'Foto LensaBooth',
          text: `Foto sesi photobooth (${session.strips.length} strip${session.gifs?.length ? ` + ${session.gifs.length} GIF` : ''})`,
          files,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }

    session.strips.forEach((strip) => {
      triggerDataUrlDownload(strip.dataUrl, `LensaBooth-Strip-${strip.stripIndex}.png`);
    });
    if (session.gifs) {
      session.gifs.forEach((gif) => {
        triggerDataUrlDownload(gif.dataUrl, `LensaBooth-Animasi-${gif.stripIndex}.gif`);
      });
    }
    setShareFeedback(
      `Browser ini belum mendukung share file langsung ke WhatsApp. ${session.strips.length} file PNG${session.gifs?.length ? ` dan ${session.gifs.length} GIF` : ''} telah diunduh ke perangkat.`,
    );
  };

  const handleDeleteSingleSession = async (id: string) => {
    await deleteSessionBackup(id);
    if (previewSession?.id === id) setPreviewSession(null);
    await refreshBackups();
  };

  const handleConfirmClearAll = async () => {
    if (clearStep === 0) {
      setClearStep(1);
      return;
    }
    if (clearStep === 1) {
      setClearStep(2);
      return;
    }
    await clearAllBackups();
    setClearStep(0);
    setPreviewSession(null);
    await refreshBackups();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="operator-settings-title"
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-2xl bg-white border border-zinc-200 rounded-3xl overflow-hidden shadow-2xl my-auto flex flex-col max-h-[90vh] focus:outline-none"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-zinc-200 shrink-0">
          <div>
            <h2 id="operator-settings-title" className="text-lg font-bold text-zinc-900">
              Pengaturan Operator
            </h2>
            <p className="text-xs text-zinc-500">
              Branding Acara, Kamera DSLR/Eksternal, ImgBB QR, dan Backup Lokal
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Pengaturan Operator"
            className="w-11 h-11 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 flex items-center justify-center transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3-Tab Bar */}
        <div
          className="grid grid-cols-3 gap-1 p-1.5 mx-5 mt-4 bg-zinc-100 rounded-xl border border-zinc-200 shrink-0"
          role="tablist"
          aria-label="Tab Pengaturan Operator"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'branding'}
            onClick={() => setActiveTab('branding')}
            className={`min-h-[44px] px-2 rounded-lg text-[11px] sm:text-xs font-semibold transition ${
              activeTab === 'branding'
                ? 'bg-zinc-900 text-white shadow-xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            Tampilan & Branding Acara
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'imgbb'}
            onClick={() => setActiveTab('imgbb')}
            className={`min-h-[44px] px-2 rounded-lg text-[11px] sm:text-xs font-semibold transition ${
              activeTab === 'imgbb'
                ? 'bg-zinc-900 text-white shadow-xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            ImgBB & QR Galeri
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'backup'}
            onClick={() => setActiveTab('backup')}
            className={`min-h-[44px] px-2 rounded-lg text-[11px] sm:text-xs font-semibold transition ${
              activeTab === 'backup'
                ? 'bg-zinc-900 text-white shadow-xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            Riwayat & Backup
          </button>
        </div>

        {/* Scrollable Tab Content */}
        <div className="p-5 overflow-y-auto flex-1">
          {activeTab === 'branding' ? (
            <form onSubmit={handleSave} className="flex flex-col gap-5">
              {/* Event Title, Subtitle & Event Date */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="event-title-input"
                    className="block text-sm font-semibold text-zinc-800 mb-1.5"
                  >
                    Nama Acara / Pengantin
                  </label>
                  <input
                    id="event-title-input"
                    type="text"
                    maxLength={60}
                    value={draft.eventTitle}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, eventTitle: e.target.value }))
                    }
                    placeholder="The Wedding of Andi & Sinta"
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-zinc-50 border border-zinc-300 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="event-subtitle-input"
                    className="block text-sm font-semibold text-zinc-800 mb-1.5"
                  >
                    Subjudul / Lokasi
                  </label>
                  <input
                    id="event-subtitle-input"
                    type="text"
                    maxLength={60}
                    value={draft.eventSubtitle}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, eventSubtitle: e.target.value }))
                    }
                    placeholder="Grand Ballroom Hotel Mulia"
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-zinc-50 border border-zinc-300 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="event-date-input"
                    className="block text-sm font-semibold text-zinc-800 mb-1.5"
                  >
                    Tanggal Acara
                  </label>
                  <input
                    id="event-date-input"
                    type="text"
                    maxLength={40}
                    value={draft.eventDate}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, eventDate: e.target.value }))
                    }
                    placeholder="Minggu, 24 Nov 2026"
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-zinc-50 border border-zinc-300 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900"
                  />
                </div>
              </div>

              {/* Event Logo / Couple Photo Upload */}
              <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadEventLogo}
                  className="sr-only"
                  aria-label="Upload Logo atau Foto Acara"
                />

                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-16 h-16 rounded-2xl bg-zinc-100 border border-zinc-300 overflow-hidden flex items-center justify-center shrink-0">
                    {draft.eventLogoDataUrl ? (
                      <img
                        src={draft.eventLogoDataUrl}
                        alt="Pratinjau Logo atau Foto Acara"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Camera className="w-6 h-6 text-zinc-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-900">
                      Logo / Avatar Acara
                    </p>
                    <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
                      Tampil di Bar Atas kamera dan judul acara.
                    </p>
                    {logoUploadError && (
                      <p className="text-xs text-rose-600 mt-1">{logoUploadError}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap shadow-sm"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{draft.eventLogoDataUrl ? 'Ganti Foto' : 'Upload PNG/JPG'}</span>
                  </button>
                  {draft.eventLogoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, eventLogoDataUrl: null }))}
                      aria-label="Hapus Logo Acara"
                      className="min-h-[42px] w-10 rounded-xl bg-zinc-100 hover:bg-rose-50 text-rose-600 border border-zinc-200 flex items-center justify-center transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Custom Camera Screen Wallpaper (Layar Foto Utama) */}
              <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <input
                  ref={cameraBgInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadCameraBg}
                  className="sr-only"
                  aria-label="Upload Wallpaper Layar Foto Utama"
                />

                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-16 h-16 rounded-2xl bg-zinc-100 border border-zinc-300 overflow-hidden flex items-center justify-center shrink-0">
                    {draft.cameraScreenWallpaperDataUrl ? (
                      <img
                        src={draft.cameraScreenWallpaperDataUrl}
                        alt="Wallpaper Layar Kamera"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-zinc-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-900">
                      Wallpaper Layar Foto Utama
                    </p>
                    <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
                      Latar belakang sekeliling kotak viewfinder kamera. Kosongkan untuk latar putih/abu solid minimalis.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => cameraBgInputRef.current?.click()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap shadow-sm"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{draft.cameraScreenWallpaperDataUrl ? 'Ganti Wallpaper' : 'Upload Wallpaper'}</span>
                  </button>
                  {draft.cameraScreenWallpaperDataUrl && (
                    <button
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, cameraScreenWallpaperDataUrl: null }))}
                      aria-label="Reset Wallpaper Kamera ke Polos"
                      className="min-h-[42px] px-3 rounded-xl bg-zinc-100 hover:bg-rose-50 text-rose-600 border border-zinc-200 text-xs font-medium transition"
                    >
                      Reset Polos
                    </button>
                  )}
                </div>
              </div>

              {/* Custom Attract Screen Wallpaper (Layar Depan) */}
              <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <input
                  ref={attractBgInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadAttractBg}
                  className="sr-only"
                  aria-label="Upload Wallpaper Layar Depan"
                />

                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-16 h-16 rounded-2xl bg-zinc-100 border border-zinc-300 overflow-hidden flex items-center justify-center shrink-0">
                    {draft.attractBackgroundDataUrl ? (
                      <img
                        src={draft.attractBackgroundDataUrl}
                        alt="Wallpaper Layar Depan"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-zinc-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-900">
                      Foto Layar Depan (Attract Screen)
                    </p>
                    <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
                      Foto full-screen pada layar pembuka (seperti referensi Page 1.jpg).
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => attractBgInputRef.current?.click()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap shadow-sm"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{draft.attractBackgroundDataUrl ? 'Ganti Foto' : 'Upload Foto'}</span>
                  </button>
                  {draft.attractBackgroundDataUrl && (
                    <button
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, attractBackgroundDataUrl: null }))}
                      aria-label="Reset Foto Layar Depan"
                      className="min-h-[42px] px-3 rounded-xl bg-zinc-100 hover:bg-rose-50 text-rose-600 border border-zinc-200 text-xs font-medium transition"
                    >
                      Reset Default
                    </button>
                  )}
                </div>
              </div>

              {/* Theme Accent Selector */}
              <div>
                <span className="block text-sm font-semibold text-zinc-800 mb-2">
                  Warna Aksen Tema Antarmuka
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {THEME_ACCENT_LIST.map((theme) => {
                    const active = draft.themeAccent === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setDraft((d) => ({ ...d, themeAccent: theme.id }))
                        }
                        className={`min-h-[64px] p-3 rounded-xl border text-left transition flex flex-col justify-between gap-2 ${
                          active
                            ? 'bg-zinc-900 text-white border-zinc-900 shadow-sm'
                            : 'bg-zinc-50 border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="w-4 h-4 rounded-full border border-zinc-300 shrink-0"
                            style={{ backgroundColor: theme.swatchHex }}
                          />
                          <span className="text-xs font-semibold truncate">
                            {theme.name}
                          </span>
                        </div>
                        <span className={`text-[11px] leading-tight line-clamp-1 ${active ? 'text-zinc-300' : 'text-zinc-500'}`}>
                          {theme.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Toggles: Attract Screen & Auto Sync Strip Caption */}
              <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-4 flex flex-col gap-3.5">
                <label className="flex items-center justify-between gap-4 min-h-[44px] cursor-pointer select-none">
                  <div>
                    <p className="text-sm font-semibold text-zinc-900">
                      Layar Sambutan (Attract Screen)
                    </p>
                    <p className="text-xs text-zinc-500">
                      Tampilkan layar pembuka elegan berisi foto & judul acara sebelum sesi foto dimulai
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.attractScreenEnabled}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        attractScreenEnabled: e.target.checked,
                      }))
                    }
                    className="w-5 h-5 accent-zinc-900 shrink-0 cursor-pointer"
                  />
                </label>

                <hr className="border-zinc-200" />

                <label className="flex items-center justify-between gap-4 min-h-[44px] cursor-pointer select-none">
                  <div>
                    <p className="text-sm font-semibold text-zinc-900">
                      Isi Otomatis Teks Bawah Strip
                    </p>
                    <p className="text-xs text-zinc-500">
                      Sinkronkan Nama Acara di atas langsung sebagai teks footer pada hasil cetak strip 300 DPI
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.syncEventCaptionToStrip}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        syncEventCaptionToStrip: e.target.checked,
                      }))
                    }
                    className="w-5 h-5 accent-zinc-900 shrink-0 cursor-pointer"
                  />
                </label>
              </div>

              {/* Auto-GIF Generation & Animation Speed */}
              <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-4 flex flex-col gap-3.5">
                <label className="flex items-center justify-between gap-4 min-h-[44px] cursor-pointer select-none">
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-rose-500" />
                      <p className="text-sm font-semibold text-zinc-900">
                        Pembuatan Animasi GIF Otomatis (Auto-GIF)
                      </p>
                    </div>
                    <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                      Otomatis merangkai rangkaian pose dalam satu sesi menjadi 1 file animasi GIF looping beresolusi optimal (600px, 1–2 MB, pure-JS).
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.autoGifEnabled}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        autoGifEnabled: e.target.checked,
                      }))
                    }
                    className="w-5 h-5 accent-rose-600 shrink-0 cursor-pointer"
                  />
                </label>

                {draft.autoGifEnabled && (
                  <div className="pt-3 border-t border-zinc-200 flex flex-col gap-2">
                    <span className="text-xs font-semibold text-zinc-700">
                      Kecepatan & Mode Animasi GIF
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, gifSpeed: 'normal' }))}
                        className={`min-h-[46px] p-2.5 rounded-xl border text-left transition flex flex-col justify-center ${
                          draft.gifSpeed === 'normal'
                            ? 'bg-zinc-900 border-zinc-900 text-white shadow-xs'
                            : 'bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        <span className={`text-xs font-semibold ${draft.gifSpeed === 'normal' ? 'text-white' : 'text-zinc-900'}`}>Normal (~600ms)</span>
                        <span className={`text-[10px] ${draft.gifSpeed === 'normal' ? 'text-zinc-300' : 'text-zinc-500'}`}>Ritme santai alami</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, gifSpeed: 'fast' }))}
                        className={`min-h-[46px] p-2.5 rounded-xl border text-left transition flex flex-col justify-center ${
                          draft.gifSpeed === 'fast'
                            ? 'bg-zinc-900 border-zinc-900 text-white shadow-xs'
                            : 'bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        <span className={`text-xs font-semibold ${draft.gifSpeed === 'fast' ? 'text-white' : 'text-zinc-900'}`}>Cepat (~300ms)</span>
                        <span className={`text-[10px] ${draft.gifSpeed === 'fast' ? 'text-zinc-300' : 'text-zinc-500'}`}>Ritme cepat dinamis</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, gifSpeed: 'boomerang' }))}
                        className={`min-h-[46px] p-2.5 rounded-xl border text-left transition flex flex-col justify-center ${
                          draft.gifSpeed === 'boomerang'
                            ? 'bg-zinc-900 border-zinc-900 text-white shadow-xs'
                            : 'bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        <span className={`text-xs font-semibold ${draft.gifSpeed === 'boomerang' ? 'text-white' : 'text-zinc-900'}`}>Boomerang</span>
                        <span className={`text-[10px] ${draft.gifSpeed === 'boomerang' ? 'text-zinc-300' : 'text-zinc-500'}`}>Maju mundur bolak-balik</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* External Camera / DSLR Dropdown */}
              <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-4 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="camera-source-select"
                    className="text-sm font-semibold text-zinc-900"
                  >
                    Pilih Sumber Kamera (HP / Webcam / DSLR)
                  </label>
                  <button
                    type="button"
                    onClick={onRefreshCameraDevices}
                    className="text-xs text-zinc-600 hover:text-zinc-900 flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Refresh Kamera</span>
                  </button>
                </div>

                <select
                  id="camera-source-select"
                  value={draft.preferredCameraDeviceId}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      preferredCameraDeviceId: e.target.value,
                    }))
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-white border border-zinc-300 text-sm text-zinc-900 focus:outline-none focus:border-zinc-900"
                >
                  <option value="">Otomatis (Kamera Default Depan / Belakang)</option>
                  {cameraDevices.map((dev) => (
                    <option key={dev.deviceId} value={dev.deviceId}>
                      {dev.label}{' '}
                      {dev.kind === 'external'
                        ? '(DSLR / Eksternal)'
                        : dev.kind === 'back'
                          ? '(Belakang)'
                          : '(Depan)'}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-zinc-500">
                  Mendukung DSLR / Mirrorless via HDMI Capture Card atau Webcam Utility. Mirror otomatis dimatikan saat kamera belakang atau DSLR dipilih.
                </p>
              </div>

              {/* Mode Pengambilan Foto Default (Auto vs Manual) */}
              <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-4 flex flex-col gap-2.5">
                <span className="text-sm font-semibold text-zinc-900">
                  Mode Pengambilan Foto Default
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, captureMode: 'auto' }))}
                    className={`min-h-[46px] p-3 rounded-xl border text-left transition flex flex-col justify-center ${
                      draft.captureMode === 'auto'
                        ? 'bg-zinc-900 border-zinc-900 text-white shadow-xs'
                        : 'bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    <span className={`text-xs font-semibold ${draft.captureMode === 'auto' ? 'text-white' : 'text-zinc-900'}`}>
                      Otomatis Beruntun
                    </span>
                    <span className={`text-[10px] ${draft.captureMode === 'auto' ? 'text-zinc-300' : 'text-zinc-500'}`}>
                      1x tekan shutter untuk seluruh pose
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, captureMode: 'manual' }))}
                    className={`min-h-[46px] p-3 rounded-xl border text-left transition flex flex-col justify-center ${
                      draft.captureMode === 'manual'
                        ? 'bg-zinc-900 border-zinc-900 text-white shadow-xs'
                        : 'bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    <span className={`text-xs font-semibold ${draft.captureMode === 'manual' ? 'text-white' : 'text-zinc-900'}`}>
                      Manual Per Pose
                    </span>
                    <span className={`text-[10px] ${draft.captureMode === 'manual' ? 'text-zinc-300' : 'text-zinc-500'}`}>
                      Jepret 1 pose lalu siap lagi di live camera
                    </span>
                  </button>
                </div>
                <p className="text-xs text-zinc-500">
                  Mode ini juga dapat diganti langsung secara cepat lewat tombol toggle di layar kamera.
                </p>
              </div>

              {/* Suara Nada Jepret & Hitung Mundur */}
              <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-4">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-zinc-100 flex items-center justify-center text-zinc-700 shrink-0">
                      {draft.soundEffectsEnabled ? (
                        <Volume2 className="w-4 h-4 text-zinc-900" />
                      ) : (
                        <VolumeX className="w-4 h-4 text-zinc-400" />
                      )}
                    </div>
                    <div>
                      <span className="text-sm font-semibold text-zinc-900 block">
                        Suara Nada Jepret & Hitung Mundur
                      </span>
                      <p className="text-xs text-zinc-500">
                        Klik mekanik shutter DSLR & beep hitung mundur (Web Audio API offline tanpa jeda).
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.soundEffectsEnabled}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        soundEffectsEnabled: e.target.checked,
                      }))
                    }
                    className="w-5 h-5 accent-rose-600 shrink-0 cursor-pointer"
                  />
                </label>
              </div>

              {/* Keamanan Operator (PIN / Password) */}
              <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-4 flex flex-col gap-2.5">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-zinc-700" />
                  <label
                    htmlFor="operator-pin-input"
                    className="text-sm font-semibold text-zinc-900"
                  >
                    Keamanan Operator (PIN / Password)
                  </label>
                </div>
                <div className="relative">
                  <input
                    id="operator-pin-input"
                    type={showPin ? 'text' : 'password'}
                    maxLength={20}
                    value={draft.operatorPin}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, operatorPin: e.target.value }))
                    }
                    placeholder="Kosongkan jika tidak ingin dikunci (bebas)"
                    className="w-full min-h-[46px] pl-3.5 pr-11 rounded-xl bg-white border border-zinc-300 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    aria-label={showPin ? 'Sembunyikan PIN' : 'Lihat PIN'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 p-1"
                  >
                    {showPin ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span>
                    Jika diisi, modal verifikasi PIN akan muncul saat membuka Pengaturan atau tombol Operator.
                  </span>
                  {draft.operatorPin.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, operatorPin: '' }))}
                      className="text-rose-600 hover:text-rose-700 font-medium whitespace-nowrap ml-2"
                    >
                      Hapus PIN
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs text-emerald-600 font-medium">
                  {savedToast ? 'Tampilan & branding acara tersimpan.' : ''}
                </span>
                <button
                  type="submit"
                  className="min-h-[48px] px-6 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-sm transition whitespace-nowrap shadow-sm"
                >
                  Simpan Pengaturan
                </button>
              </div>
            </form>
          ) : activeTab === 'imgbb' ? (
            <form onSubmit={handleSave} className="flex flex-col gap-5">
              {/* ImgBB API Key */}
              <div>
                <label
                  htmlFor="imgbb-api-key-input"
                  className="block text-sm font-semibold text-zinc-800 mb-1.5"
                >
                  ImgBB API Key
                </label>
                <div className="relative flex items-center">
                  <input
                    id="imgbb-api-key-input"
                    type={showApiKey ? 'text' : 'password'}
                    value={draft.imgbbApiKey}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, imgbbApiKey: e.target.value }))
                    }
                    placeholder="Tempel ImgBB API Key Anda di sini"
                    autoComplete="off"
                    className="w-full min-h-[46px] pl-3.5 pr-12 rounded-xl bg-zinc-50 border border-zinc-300 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    aria-label={showApiKey ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
                    className="absolute right-1 w-10 h-10 rounded-lg text-zinc-500 hover:text-zinc-900 flex items-center justify-center"
                  >
                    {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-xs text-zinc-500 mt-1.5">
                  Disimpan aman di localStorage perangkat ini untuk unggah langsung dari browser ke ImgBB.
                </p>
              </div>

              {/* Durasi Hapus Otomatis */}
              <div>
                <span className="block text-sm font-semibold text-zinc-800 mb-2">
                  Durasi Hapus Otomatis Foto Cloud
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { sec: 900, label: '15 Menit' },
                      { sec: 3600, label: '1 Jam' },
                      { sec: 86400, label: '24 Jam' },
                    ] as Array<{ sec: ImgBBExpirationSeconds; label: string }>
                  ).map((opt) => {
                    const active = draft.imgbbExpiration === opt.sec;
                    return (
                      <button
                        key={opt.sec}
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({ ...d, imgbbExpiration: opt.sec }))
                        }
                        aria-pressed={active}
                        className={`min-h-[44px] rounded-xl text-xs font-semibold transition ${
                          active
                            ? 'bg-zinc-900 text-white shadow-xs'
                            : 'bg-white text-zinc-700 border border-zinc-300 hover:bg-zinc-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Public App URL */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="public-app-url-input"
                    className="text-sm font-semibold text-zinc-800"
                  >
                    Public App URL
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        publicAppUrl: getDefaultPublicAppUrl(),
                      }))
                    }
                    className="text-xs text-zinc-600 hover:text-zinc-900 flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Gunakan URL Saat Ini</span>
                  </button>
                </div>
                <input
                  id="public-app-url-input"
                  type="url"
                  value={draft.publicAppUrl}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, publicAppUrl: e.target.value }))
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-zinc-50 border border-zinc-300 text-xs sm:text-sm text-zinc-900 font-mono focus:outline-none focus:border-zinc-900"
                />
                <p className="text-xs text-zinc-500 mt-1.5">
                  URL tujuan QR Code pelanggan. Default otomatis memakai alamat aktif browser saat ini.
                </p>
              </div>

              {/* Default Studio Caption */}
              <div>
                <label
                  htmlFor="default-caption-input"
                  className="block text-sm font-semibold text-zinc-800 mb-1.5"
                >
                  Caption Default Studio
                </label>
                <input
                  id="default-caption-input"
                  type="text"
                  maxLength={60}
                  value={draft.studioDefaultCaption}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, studioDefaultCaption: e.target.value }))
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-zinc-50 border border-zinc-300 text-sm text-zinc-900 focus:outline-none focus:border-zinc-900"
                />
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <span className="text-xs text-emerald-600 font-medium">
                  {savedToast ? 'Pengaturan tersimpan.' : ''}
                </span>
                <button
                  type="submit"
                  className="min-h-[48px] px-6 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-sm transition whitespace-nowrap shadow-sm"
                >
                  Simpan Pengaturan
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-col gap-5">
              {/* Storage summary & Auto-download toggle */}
              <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-4 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-zinc-100 border border-zinc-200 flex items-center justify-center">
                      <HardDrive className="w-5 h-5 text-zinc-700" />
                    </div>
                    <div>
                      <p
                        className="text-sm font-semibold text-zinc-900 tabular-nums"
                        data-testid="backup-strip-count"
                      >
                        {stats.stripCount} Foto Tersimpan · {stats.sessionCount} Sesi
                      </p>
                      <p className="text-xs text-zinc-500 tabular-nums">
                        Estimasi {stats.estimatedMB} MB di IndexedDB ·{' '}
                        {storagePersisted
                          ? 'Penyimpanan Persisten Aktif'
                          : 'Penyimpanan Standar Browser'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleDownloadAllZip}
                    disabled={sessions.length === 0 || isExportingZip}
                    className="min-h-[44px] px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-45 text-white font-semibold text-xs flex items-center gap-2 transition whitespace-nowrap shrink-0 shadow-sm"
                  >
                    {isExportingZip ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Membuat ZIP...</span>
                      </>
                    ) : (
                      <>
                        <Archive className="w-4 h-4" />
                        <span>Download Semua Backup (.ZIP)</span>
                      </>
                    )}
                  </button>
                </div>

                <hr className="border-zinc-200" />

                <label className="flex items-center justify-between gap-4 min-h-[44px] cursor-pointer select-none">
                  <div>
                    <p className="text-sm font-medium text-zinc-900">
                      Auto-Download ke folder Downloads
                    </p>
                    <p className="text-xs text-zinc-500">
                      Unduh otomatis file PNG setiap kali 1 strip selesai dirender
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.autoDownloadToDevice}
                    onChange={(e) => handleToggleAutoDownload(e.target.checked)}
                    className="w-5 h-5 accent-zinc-900 shrink-0 cursor-pointer"
                  />
                </label>
              </div>

              {shareFeedback && (
                <p className="text-xs text-zinc-700 bg-zinc-100 border border-zinc-200 rounded-xl p-3">
                  {shareFeedback}
                </p>
              )}

              {/* Session List */}
              {loadingBackups ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Memuat riwayat backup...</span>
                </div>
              ) : sessions.length === 0 ? (
                <div className="py-10 text-center bg-zinc-50 border border-zinc-200 rounded-2xl px-4">
                  <p className="text-sm font-medium text-zinc-700">
                    Belum ada riwayat foto tersimpan
                  </p>
                  <p className="text-xs text-zinc-500 mt-1">
                    Setiap strip yang selesai difoto akan otomatis di-backup ke IndexedDB perangkat ini.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {sessions.map((session) => (
                    <div
                      key={session.id}
                      className="bg-zinc-50 border border-zinc-200 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {session.strips[0] && (
                          <img
                            src={session.strips[0].dataUrl}
                            alt={`Thumbnail ${session.layoutName}`}
                            referrerPolicy="no-referrer"
                            className="w-12 h-16 object-contain rounded-lg bg-zinc-100 border border-zinc-200 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-zinc-900 truncate">
                            {session.caption || session.layoutName}
                          </p>
                          <p className="text-xs text-zinc-500 tabular-nums mt-0.5">
                            {new Date(session.createdAt).toLocaleString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            · {session.layoutName} · {session.strips.length} strip
                            {session.gifs && session.gifs.length > 0 ? ` · ${session.gifs.length} GIF` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewSession(session)}
                          className="min-h-[40px] px-3 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 text-zinc-800 text-xs font-medium transition whitespace-nowrap"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => handleShareSessionToWhatsApp(session)}
                          className="min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap shadow-xs"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>Share WA</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSingleSession(session.id)}
                          aria-label={`Hapus sesi ${session.caption || session.layoutName}`}
                          className="min-h-[40px] w-10 rounded-xl bg-zinc-100 hover:bg-rose-50 border border-zinc-200 hover:border-rose-300 text-zinc-500 hover:text-rose-600 flex items-center justify-center transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Preview Drawer inside modal */}
              {previewSession && (
                <div className="bg-zinc-100 border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-zinc-900">
                      Pratinjau Sesi · {previewSession.strips.length} Strip
                      {previewSession.gifs && previewSession.gifs.length > 0
                        ? ` · ${previewSession.gifs.length} Animasi GIF`
                        : ''}
                    </p>
                    <button
                      type="button"
                      onClick={() => setPreviewSession(null)}
                      className="text-xs text-zinc-500 hover:text-zinc-900"
                    >
                      Tutup Pratinjau
                    </button>
                  </div>
                  <div className="flex gap-3 overflow-x-auto pb-1">
                    {previewSession.strips.map((st) => (
                      <div key={st.id} className="flex flex-col items-center gap-1.5 shrink-0">
                        <img
                          src={st.dataUrl}
                          alt={`Strip ${st.stripIndex}`}
                          referrerPolicy="no-referrer"
                          className="h-44 w-auto object-contain rounded-lg bg-zinc-50 border border-zinc-200 shrink-0"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            triggerDataUrlDownload(
                              st.dataUrl,
                              `LensaBooth-Strip-${st.stripIndex}.png`,
                            )
                          }
                          className="text-[10px] text-zinc-700 hover:text-zinc-900 flex items-center gap-1 bg-white border border-zinc-200 px-2 py-1 rounded-md"
                        >
                          <Download className="w-3 h-3" /> Unduh PNG
                        </button>
                      </div>
                    ))}
                    {previewSession.gifs &&
                      previewSession.gifs.map((g) => (
                        <div key={g.id} className="flex flex-col items-center gap-1.5 shrink-0">
                          <div className="relative">
                            <img
                              src={g.dataUrl}
                              alt={`Animasi GIF ${g.stripIndex}`}
                              referrerPolicy="no-referrer"
                              className="h-44 w-auto object-contain rounded-lg bg-zinc-50 border border-rose-300 shrink-0"
                            />
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-rose-600 text-[9px] font-semibold text-white">
                              GIF
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              triggerDataUrlDownload(
                                g.dataUrl,
                                `LensaBooth-Animasi-${g.stripIndex}.gif`,
                              )
                            }
                            className="text-[10px] text-rose-600 hover:text-rose-800 flex items-center gap-1 bg-rose-50 border border-rose-200 px-2 py-1 rounded-md"
                          >
                            <Download className="w-3 h-3" /> Unduh GIF
                          </button>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* Double-Confirmation Clear All History */}
              {sessions.length > 0 && (
                <div className="border-t border-zinc-200 pt-4">
                  {clearStep === 0 && (
                    <button
                      type="button"
                      onClick={handleConfirmClearAll}
                      className="min-h-[44px] px-4 rounded-xl bg-zinc-100 hover:bg-rose-50 border border-zinc-200 hover:border-rose-300 text-rose-600 text-xs font-semibold flex items-center gap-2 transition"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Hapus Semua Riwayat Backup</span>
                    </button>
                  )}

                  {clearStep === 1 && (
                    <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-col gap-3">
                      <p className="text-xs text-rose-800 leading-relaxed">
                        Konfirmasi 1 dari 2: Anda akan menghapus permanen seluruh {stats.stripCount} foto backup dari perangkat ini. Pastikan Anda sudah mengunduh arsip .ZIP jika diperlukan.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleConfirmClearAll}
                          className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition"
                        >
                          Lanjut ke Konfirmasi Akhir
                        </button>
                        <button
                          type="button"
                          onClick={() => setClearStep(0)}
                          className="min-h-[42px] px-4 rounded-xl bg-zinc-200 hover:bg-zinc-300 text-zinc-800 text-xs font-medium"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}

                  {clearStep === 2 && (
                    <div className="bg-rose-100 border border-rose-300 rounded-2xl p-4 flex flex-col gap-3">
                      <p className="text-xs font-semibold text-rose-900">
                        Konfirmasi 2 dari 2 (Final): Hapus permanen semua riwayat? Tindakan ini tidak bisa dibatalkan.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleConfirmClearAll}
                          className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition"
                        >
                          Ya, Hapus Permanen Semua Foto
                        </button>
                        <button
                          type="button"
                          onClick={() => setClearStep(0)}
                          className="min-h-[42px] px-4 rounded-xl bg-white hover:bg-zinc-100 border border-rose-300 text-zinc-800 text-xs font-medium transition"
                        >
                          Batalkan
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
