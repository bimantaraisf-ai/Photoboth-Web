import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Settings } from 'lucide-react';
import type {
  BackupSessionRecord,
  CameraDeviceInfo,
  CapturedSlotPhoto,
  FilterId,
  FrameId,
  LayoutId,
  OperatorSettings,
  RenderedGif,
  RenderedStrip,
  TimerSeconds,
} from './types/photobooth';
import { formatIndonesianDate, LAYOUT_SPECS } from './utils/layoutMath';
import { decodeGalleryPayload } from './utils/galleryCodec';
import { generateGifFromSlotPhotos } from './utils/gifGenerator';
import {
  renderStripToDataUrl,
  triggerDataUrlDownload,
} from './utils/canvasRenderer';
import {
  requestPersistentStorage,
  saveSessionBackup,
} from './utils/indexedDbBackup';
import {
  compressBrandImageToDataUrl,
  loadOperatorSettings,
  saveOperatorSettings,
} from './utils/settingsStorage';
import { listVideoInputDevices } from './utils/cameraDevices';
import { useWakeLock } from './hooks/useWakeLock';
import { CameraStage } from './components/CameraStage';
import { AttractScreen } from './components/AttractScreen';
import { StripReviewModal } from './components/StripReviewModal';
import { SessionCompleteView } from './components/SessionCompleteView';
import {
  OperatorSettingsModal,
  type OperatorSettingsTab,
} from './components/OperatorSettingsModal';
import { OperatorPinModal } from './components/OperatorPinModal';
import { GuestGalleryView } from './components/GuestGalleryView';
import { PrintSheetPortal } from './components/PrintSheetPortal';

function createSessionId(): string {
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  // Check immediately if opened in Guest Gallery Mode (?g=...) or ?autostart=1
  const { guestParam, autoStartParam } = useMemo(() => {
    if (typeof window === 'undefined') {
      return { guestParam: null, autoStartParam: false };
    }
    const params = new URLSearchParams(window.location.search);
    return {
      guestParam: params.get('g'),
      autoStartParam: params.get('autostart') === '1',
    };
  }, []);

  const isGuestMode = guestParam !== null;
  const decodedGuestPayload = useMemo(
    () => (guestParam !== null ? decodeGalleryPayload(guestParam) : null),
    [guestParam],
  );

  // Keep Android screen awake only in Booth mode (never in Guest View)
  useWakeLock(!isGuestMode);

  // Operator settings, camera devices & persistent storage status
  const [settings, setSettings] = useState<OperatorSettings>(() =>
    loadOperatorSettings(),
  );
  const [cameraDevices, setCameraDevices] = useState<CameraDeviceInfo[]>([]);
  const [storagePersisted, setStoragePersisted] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [settingsInitialTab, setSettingsInitialTab] =
    useState<OperatorSettingsTab>('branding');
  const [pinModalOpen, setPinModalOpen] = useState<boolean>(false);
  const [pendingSettingsTab, setPendingSettingsTab] =
    useState<OperatorSettingsTab>('branding');

  const handleRequestOpenOperatorSettings = useCallback(
    (tab: OperatorSettingsTab = 'branding') => {
      if (settings.operatorPin && settings.operatorPin.trim().length > 0) {
        setPendingSettingsTab(tab);
        setPinModalOpen(true);
      } else {
        setSettingsInitialTab(tab);
        setSettingsOpen(true);
      }
    },
    [settings.operatorPin],
  );

  const handlePinSuccess = useCallback(() => {
    setPinModalOpen(false);
    setSettingsInitialTab(pendingSettingsTab);
    setSettingsOpen(true);
  }, [pendingSettingsTab]);

  // Attract Screen active state (starts active if enabled in settings unless ?autostart=1)
  const [attractVisible, setAttractVisible] = useState<boolean>(() => {
    if (autoStartParam) return false;
    return loadOperatorSettings().attractScreenEnabled;
  });

  // Studio session configuration
  const [sessionId, setSessionId] = useState<string>(() => createSessionId());
  const [totalStrips, setTotalStrips] = useState<number>(2);
  const [layoutId, setLayoutId] = useState<LayoutId>('strip-3');
  const [filterId, setFilterId] = useState<FilterId>('normal');
  const [frameId, setFrameId] = useState<FrameId>('solid-white');
  const [timerSeconds, setTimerSeconds] = useState<TimerSeconds>(3);
  const [caption, setCaption] = useState<string>(() => {
    const initial = loadOperatorSettings();
    return initial.syncEventCaptionToStrip
      ? initial.eventTitle || initial.studioDefaultCaption
      : initial.studioDefaultCaption;
  });
  const [includeDate, setIncludeDate] = useState<boolean>(true);
  const [customOverlayDataUrl, setCustomOverlayDataUrl] = useState<string | null>(
    null,
  );

  // Multi-strip capture progress state
  const [currentStripNumber, setCurrentStripNumber] = useState<number>(1);
  const [slots, setSlots] = useState<Array<CapturedSlotPhoto | null>>(() =>
    Array(LAYOUT_SPECS['strip-3'].slotCount).fill(null),
  );
  const [retakeTargetIndex, setRetakeTargetIndex] = useState<number | null>(null);
  const [completedStrips, setCompletedStrips] = useState<RenderedStrip[]>([]);
  const [completedGifs, setCompletedGifs] = useState<RenderedGif[]>([]);
  const [reviewingStrip, setReviewingStrip] = useState<RenderedStrip | null>(null);
  const [isRenderingStrip, setIsRenderingStrip] = useState<boolean>(false);
  const [sessionFinished, setSessionFinished] = useState<boolean>(false);

  // Print portal state
  const [printSheetUrls, setPrintSheetUrls] = useState<string[]>([]);
  const [printCopyCount, setPrintCopyCount] = useState<number>(1);

  const dateText = useMemo(() => formatIndonesianDate(), []);
  const activeLayout = LAYOUT_SPECS[layoutId];
  const isMidSession =
    completedStrips.length > 0 || slots.some((slot) => slot !== null);

  // Detect all connected videoinput devices (front, back, USB webcam, DSLR/Mirrorless capture)
  const refreshCameraDevices = useCallback(async () => {
    const list = await listVideoInputDevices();
    setCameraDevices(list);
  }, []);

  useEffect(() => {
    if (isGuestMode) return;
    requestPersistentStorage().then((ok) => setStoragePersisted(ok));
    refreshCameraDevices();

    const mediaDevices = navigator.mediaDevices;
    if (mediaDevices && typeof mediaDevices.addEventListener === 'function') {
      const onDeviceChange = () => {
        refreshCameraDevices();
      };
      mediaDevices.addEventListener('devicechange', onDeviceChange);
      return () => {
        mediaDevices.removeEventListener('devicechange', onDeviceChange);
      };
    }
  }, [isGuestMode, refreshCameraDevices]);

  // Ref to avoid duplicate auto-review triggers when user explicitly closes modal
  const lastAutoReviewedSignatureRef = useRef<string>('');

  // Render full 300 DPI strip preview
  const buildCurrentStripRender = useCallback(
    async (slotArray: Array<CapturedSlotPhoto | null>): Promise<RenderedStrip> => {
      setIsRenderingStrip(true);
      try {
        const dataUrl = await renderStripToDataUrl({
          layoutId,
          frameId,
          filterId,
          photos: slotArray,
          caption,
          includeDate,
          dateText,
          customOverlayDataUrl,
          scale: 1, // Exact 300 DPI
        });

        return {
          id: `strip-${sessionId}-${currentStripNumber}-${Date.now()}`,
          stripIndex: currentStripNumber,
          layoutId,
          frameId,
          filterId,
          caption,
          includeDate,
          dateText,
          width: activeLayout.width,
          height: activeLayout.height,
          dataUrl,
          createdAt: Date.now(),
        };
      } finally {
        setIsRenderingStrip(false);
      }
    },
    [
      layoutId,
      frameId,
      filterId,
      caption,
      includeDate,
      dateText,
      customOverlayDataUrl,
      sessionId,
      currentStripNumber,
      activeLayout.width,
      activeLayout.height,
    ],
  );

  // Auto-open review modal once all slots of current strip are filled
  useEffect(() => {
    if (isGuestMode || sessionFinished) return;
    const allFilled =
      slots.length === activeLayout.slotCount && slots.every((s) => s !== null);
    if (!allFilled) return;

    const sig = slots.map((s) => s?.id).join('|');
    if (sig === lastAutoReviewedSignatureRef.current) return;
    lastAutoReviewedSignatureRef.current = sig;

    buildCurrentStripRender(slots)
      .then((rendered) => {
        setReviewingStrip(rendered);
      })
      .catch(() => {});
  }, [
    isGuestMode,
    sessionFinished,
    slots,
    activeLayout.slotCount,
    buildCurrentStripRender,
  ]);

  const handleChangeLayout = (nextId: LayoutId) => {
    if (isMidSession) return;
    setLayoutId(nextId);
    setSlots(Array(LAYOUT_SPECS[nextId].slotCount).fill(null));
    setRetakeTargetIndex(null);
    lastAutoReviewedSignatureRef.current = '';
  };

  const handleCaptureSlot = useCallback(
    (slotIndex: number, photo: CapturedSlotPhoto) => {
      setSlots((prev) => {
        const next = [...prev];
        next[slotIndex] = photo;
        return next;
      });
      setRetakeTargetIndex((curr) => (curr === slotIndex ? null : curr));
    },
    [],
  );

  const handleUploadFilesToSlots = useCallback(
    async (fileList: FileList, explicitSlotIndex?: number) => {
      const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
      if (files.length === 0) return;

      const readAsDataUrl = async (file: File) => {
        try {
          // Downscale massive 12-48MP phone uploads safely to 1600px (above 300 DPI slot requirements)
          return await compressBrandImageToDataUrl(file, 1600);
        } catch {
          return new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
            reader.readAsDataURL(file);
          });
        }
      };

      const dataUrls = await Promise.all(files.map(readAsDataUrl));

      setSlots((prev) => {
        const next = [...prev];

        if (typeof explicitSlotIndex === 'number') {
          next[explicitSlotIndex] = {
            id: `upload-${Date.now()}-${explicitSlotIndex}`,
            dataUrl: dataUrls[0],
            mirrored: false,
            filterId,
            exposureEv: 0,
            source: 'upload',
            capturedAt: Date.now(),
          };
          return next;
        }

        let fileCursor = 0;
        for (let i = 0; i < next.length && fileCursor < dataUrls.length; i++) {
          if (!next[i]) {
            next[i] = {
              id: `upload-${Date.now()}-${i}-${fileCursor}`,
              dataUrl: dataUrls[fileCursor],
              mirrored: false,
              filterId,
              exposureEv: 0,
              source: 'upload',
              capturedAt: Date.now(),
            };
            fileCursor++;
          }
        }

        // If all slots were already full, overwrite from slot 0
        if (fileCursor === 0) {
          for (let i = 0; i < next.length && i < dataUrls.length; i++) {
            next[i] = {
              id: `upload-${Date.now()}-${i}`,
              dataUrl: dataUrls[i],
              mirrored: false,
              filterId,
              exposureEv: 0,
              source: 'upload',
              capturedAt: Date.now(),
            };
          }
        }

        return next;
      });

      setRetakeTargetIndex(null);
    },
    [filterId],
  );

  const handleOpenManualReview = async () => {
    const rendered = await buildCurrentStripRender(slots);
    setReviewingStrip(rendered);
  };

  const isConfirmingRef = useRef<boolean>(false);

  const handleConfirmStrip = async () => {
    if (isConfirmingRef.current) return;
    isConfirmingRef.current = true;
    setIsRenderingStrip(true);

    try {
      const confirmedStrip = reviewingStrip ?? (await buildCurrentStripRender(slots));
      const nextCompleted = [...completedStrips, confirmedStrip];
      setCompletedStrips(nextCompleted);

      // Auto-generate looping animated GIF from current strip raw poses if enabled
      const validPhotos = slots.filter((s): s is CapturedSlotPhoto => Boolean(s));
      let newGif: RenderedGif | null = null;
      if (settings.autoGifEnabled && validPhotos.length > 0) {
        try {
          newGif = await generateGifFromSlotPhotos({
            photos: validPhotos,
            layoutId,
            filterId,
            speed: settings.gifSpeed,
            stripIndex: currentStripNumber,
            sessionId,
          });
        } catch (err) {
          console.error('Gagal menghasilkan animasi GIF:', err);
        }
      }
      const nextGifs = newGif ? [...completedGifs, newGif] : completedGifs;
      if (newGif) {
        setCompletedGifs(nextGifs);
      }

      // Silent background auto-backup to IndexedDB (includes both strips and GIFs)
      const backupRecord: BackupSessionRecord = {
        id: sessionId,
        createdAt: nextCompleted[0]?.createdAt ?? Date.now(),
        layoutId,
        layoutName: activeLayout.name,
        frameId,
        caption,
        stripCount: nextCompleted.length,
        strips: nextCompleted.map((s) => ({
          id: s.id,
          stripIndex: s.stripIndex,
          width: s.width,
          height: s.height,
          dataUrl: s.dataUrl,
          createdAt: s.createdAt,
        })),
        gifs: nextGifs.map((g) => ({
          id: g.id,
          stripIndex: g.stripIndex,
          width: g.width,
          height: g.height,
          dataUrl: g.dataUrl,
          createdAt: g.createdAt,
        })),
      };
      saveSessionBackup(backupRecord).catch(() => {});

      // Optional Operator Auto-Download to Downloads folder
      if (settings.autoDownloadToDevice) {
        triggerDataUrlDownload(
          confirmedStrip.dataUrl,
          `LensaBooth-${sessionId.slice(-5)}-Strip-${confirmedStrip.stripIndex}.png`,
        );
        if (newGif) {
          triggerDataUrlDownload(
            newGif.dataUrl,
            `LensaBooth-${sessionId.slice(-5)}-Animasi-${newGif.stripIndex}.gif`,
          );
        }
      }

      setReviewingStrip(null);
      setSlots(Array(activeLayout.slotCount).fill(null));
      setRetakeTargetIndex(null);
      lastAutoReviewedSignatureRef.current = '';

      if (currentStripNumber < totalStrips) {
        setCurrentStripNumber((n) => n + 1);
      } else {
        setSessionFinished(true);
      }
    } finally {
      isConfirmingRef.current = false;
      setIsRenderingStrip(false);
    }
  };

  const handleStartNewSession = () => {
    setSessionId(createSessionId());
    setCurrentStripNumber(1);
    setCompletedStrips([]);
    setCompletedGifs([]);
    setReviewingStrip(null);
    setSessionFinished(false);
    setSlots(Array(activeLayout.slotCount).fill(null));
    setRetakeTargetIndex(null);
    lastAutoReviewedSignatureRef.current = '';
    setPrintSheetUrls([]);
    if (settings.attractScreenEnabled) {
      setAttractVisible(true);
    }
  };

  const handleUploadCustomOverlay = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomOverlayDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSettings = (next: OperatorSettings) => {
    const attractJustEnabled =
      !settings.attractScreenEnabled && next.attractScreenEnabled;
    setSettings(next);
    saveOperatorSettings(next);

    if (next.syncEventCaptionToStrip && next.eventTitle.trim()) {
      setCaption(next.eventTitle.trim());
    }
    if (!next.attractScreenEnabled) {
      setAttractVisible(false);
    } else if (attractJustEnabled && !isMidSession && !sessionFinished) {
      setAttractVisible(true);
    }
  };

  const handleSelectPreferredCamera = useCallback((deviceId: string) => {
    setSettings((prev) => {
      const next = { ...prev, preferredCameraDeviceId: deviceId };
      saveOperatorSettings(next);
      return next;
    });
  }, []);

  const handleSyncPrintSheets = useCallback((urls: string[], copies: number) => {
    setPrintSheetUrls(urls);
    setPrintCopyCount(copies);
  }, []);

  // Guest View (?g=...) hides 100% of booth/camera/operator UI
  if (isGuestMode) {
    return <GuestGalleryView payload={decodedGuestPayload} />;
  }

  return (
    <>
      <div className="no-print">
        {!sessionFinished ? (
          <main className="relative h-dvh w-screen overflow-hidden bg-[#F7F8FA]">
            <CameraStage
              settings={settings}
              layout={activeLayout}
              layoutId={layoutId}
              filterId={filterId}
              frameId={frameId}
              timerSeconds={timerSeconds}
              caption={caption}
              includeDate={includeDate}
              dateText={dateText}
              customOverlayDataUrl={customOverlayDataUrl}
              currentStripNumber={currentStripNumber}
              totalStrips={totalStrips}
              slots={slots}
              completedStrips={completedStrips}
              isMidSession={isMidSession}
              retakeTargetIndex={retakeTargetIndex}
              cameraDevices={cameraDevices}
              isRemoteShutterBlocked={
                settingsOpen ||
                pinModalOpen ||
                Boolean(reviewingStrip) ||
                (settings.attractScreenEnabled && attractVisible)
              }
              onRefreshCameraDevices={refreshCameraDevices}
              onSelectPreferredCamera={handleSelectPreferredCamera}
              onOpenOperatorSettings={() => handleRequestOpenOperatorSettings('branding')}
              onShowAttractScreen={
                settings.attractScreenEnabled
                  ? () => setAttractVisible(true)
                  : undefined
              }
              onChangeTotalStrips={setTotalStrips}
              onChangeLayout={handleChangeLayout}
              onChangeFilter={setFilterId}
              onChangeFrame={setFrameId}
              onChangeTimer={setTimerSeconds}
              onChangeCaption={setCaption}
              onChangeIncludeDate={setIncludeDate}
              onUploadCustomOverlay={handleUploadCustomOverlay}
              onClearCustomOverlay={() => {
                setCustomOverlayDataUrl(null);
                setFrameId('solid-white');
              }}
              onCaptureSlot={handleCaptureSlot}
              onRequestRetakeSlot={(idx) => {
                setReviewingStrip(null);
                setRetakeTargetIndex(idx);
              }}
              onCancelRetake={() => setRetakeTargetIndex(null)}
              onUploadFilesToSlots={handleUploadFilesToSlots}
              onOpenReview={handleOpenManualReview}
            />

            {/* Optional Wedding / Event Frosted Glass Attract Screen */}
            {settings.attractScreenEnabled && attractVisible && (
              <AttractScreen
                settings={settings}
                dateText={dateText}
                onStart={() => setAttractVisible(false)}
                onOpenOperatorSettings={() => handleRequestOpenOperatorSettings('branding')}
              />
            )}
          </main>
        ) : (
          <div className="min-h-screen bg-[#F7F8FA] text-zinc-900 flex flex-col">
            <header className="sticky top-0 z-30 backdrop-blur-md bg-white/92 border-b border-zinc-200/90 text-zinc-900 shadow-xs">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={handleStartNewSession}
                  className="flex items-center gap-2.5 text-left min-w-0"
                >
                  {settings.eventLogoDataUrl && (
                    <img
                      src={settings.eventLogoDataUrl}
                      alt={settings.eventTitle}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-lg object-cover border border-zinc-200 shrink-0"
                    />
                  )}
                  <span className="font-serif text-base sm:text-lg font-semibold tracking-tight text-zinc-900 truncate">
                    {settings.eventTitle || 'LensaBooth'}
                  </span>
                </button>

                <div className="hidden sm:flex items-center gap-2 text-xs text-zinc-500 tabular-nums whitespace-nowrap">
                  <span>Selesai Sesi</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeLayout.name}</span>
                  <span aria-hidden="true">·</span>
                  <span>300 DPI</span>
                </div>

                <button
                  type="button"
                  onClick={() => handleRequestOpenOperatorSettings('branding')}
                  aria-label="Buka Pengaturan Operator"
                  className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-200/80 text-zinc-800 text-xs font-medium flex items-center gap-2 transition whitespace-nowrap shrink-0"
                >
                  <Settings className="w-4 h-4" />
                  <span className="hidden sm:inline">Operator</span>
                </button>
              </div>
            </header>

            <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
              <SessionCompleteView
                strips={completedStrips}
                gifs={completedGifs}
                layoutId={layoutId}
                settings={settings}
                onStartNewSession={handleStartNewSession}
                onOpenOperatorSettings={(tab = 'imgbb') => handleRequestOpenOperatorSettings(tab)}
                onSyncPrintSheets={handleSyncPrintSheets}
              />
            </main>
          </div>
        )}

        {/* Intermission Preview Modal between strips */}
        {reviewingStrip && !sessionFinished && (
          <StripReviewModal
            strip={reviewingStrip}
            layout={activeLayout}
            currentStripNumber={currentStripNumber}
            totalStrips={totalStrips}
            isRendering={isRenderingStrip}
            onRetakeSlot={(idx) => {
              setReviewingStrip(null);
              setRetakeTargetIndex(idx);
            }}
            onConfirmStrip={handleConfirmStrip}
            onCloseBackToCamera={() => setReviewingStrip(null)}
          />
        )}

        {/* Operator PIN Verification Modal */}
        <OperatorPinModal
          isOpen={pinModalOpen}
          expectedPin={settings.operatorPin}
          onSuccess={handlePinSuccess}
          onClose={() => setPinModalOpen(false)}
        />

        {/* Operator Settings Modal (Branding & DSLR, ImgBB QR, IndexedDB Backup) */}
        <OperatorSettingsModal
          isOpen={settingsOpen}
          initialTab={settingsInitialTab}
          settings={settings}
          storagePersisted={storagePersisted}
          cameraDevices={cameraDevices}
          onRefreshCameraDevices={refreshCameraDevices}
          onSaveSettings={handleSaveSettings}
          onClose={() => setSettingsOpen(false)}
        />
      </div>

      {/* Dedicated 4R Print Portal (visible only in @media print) */}
      <PrintSheetPortal
        sheetDataUrls={printSheetUrls}
        copyCount={printCopyCount}
      />
    </>
  );
}
