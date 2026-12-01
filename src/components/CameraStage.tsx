import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Contrast,
  Eye,
  FlipHorizontal2,
  Frame,
  ImagePlus,
  Layers,
  LayoutGrid,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  Settings,
  Smile,
  Sparkles,
  Square,
  Sun,
  Timer,
  Video,
} from 'lucide-react';
import type {
  CameraDeviceInfo,
  CapturedSlotPhoto,
  CaptureMode,
  FilterId,
  FrameId,
  LayoutId,
  LayoutSpec,
  OperatorSettings,
  RenderedStrip,
  TimerSeconds,
} from '../types/photobooth';
import type {
  FaceArEffectId,
  VirtualBackgroundId,
  VisionModelLoadingState,
} from '../types/visionEffects';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { VisionEffectsService } from '../services/visionEffectsService';
import { compositeCameraFrame } from '../utils/liveEffectsRenderer';
import {
  buildCombinedFilterCss,
  computeCoverCrop,
  computeViewfinderMaskBox,
  FILTER_SPECS,
  getLayoutSlotAspectRatio,
} from '../utils/layoutMath';
import {
  classifyVideoInputDevice,
  shouldAutoDisableMirror,
} from '../utils/cameraDevices';
import { THEME_ACCENT_SPECS } from '../utils/themeAccents';
import {
  compressBrandImageToDataUrl,
  isRemoteShutterAllowed,
  resolveCaptureTargets,
} from '../utils/settingsStorage';
import {
  disposeAudioContext,
  playCountdownBeep,
  playShutterSound,
  unlockAudio,
} from '../utils/soundEffects';
import { type ActiveHudPopover, HudPopovers } from './HudPopovers';

interface CameraStageProps {
  settings: OperatorSettings;
  layout: LayoutSpec;
  layoutId: LayoutId;
  filterId: FilterId;
  frameId: FrameId;
  timerSeconds: TimerSeconds;
  caption: string;
  includeDate: boolean;
  dateText: string;
  customOverlayDataUrl: string | null;
  currentStripNumber: number;
  totalStrips: number;
  slots: Array<CapturedSlotPhoto | null>;
  completedStrips: RenderedStrip[];
  isMidSession: boolean;
  retakeTargetIndex: number | null;
  cameraDevices: CameraDeviceInfo[];
  isRemoteShutterBlocked?: boolean;
  onRefreshCameraDevices: () => void;
  onSelectPreferredCamera: (deviceId: string) => void;
  onOpenOperatorSettings: () => void;
  onShowAttractScreen?: () => void;
  onChangeTotalStrips: (count: number) => void;
  onChangeLayout: (id: LayoutId) => void;
  onChangeFilter: (id: FilterId) => void;
  onChangeFrame: (id: FrameId) => void;
  onChangeTimer: (sec: TimerSeconds) => void;
  onChangeCaption: (val: string) => void;
  onChangeIncludeDate: (val: boolean) => void;
  onUploadCustomOverlay: (file: File) => void;
  onClearCustomOverlay: () => void;
  onCaptureSlot: (slotIndex: number, photo: CapturedSlotPhoto) => void;
  onRequestRetakeSlot: (slotIndex: number) => void;
  onCancelRetake: () => void;
  onUploadFilesToSlots: (files: FileList, targetSlotIndex?: number) => void;
  onOpenReview: () => void;
}

interface ExtendedTrackCapabilities extends MediaTrackCapabilities {
  exposureCompensation?: { min: number; max: number; step?: number };
  focusMode?: string[];
  pointsOfInterest?: boolean;
  zoom?: { min: number; max: number; step?: number };
}

interface FocusOverlayState {
  x: number;
  y: number;
  key: number;
}

export const CameraStage: React.FC<CameraStageProps> = ({
  settings,
  layout,
  layoutId,
  filterId,
  frameId,
  timerSeconds,
  caption,
  includeDate,
  dateText,
  customOverlayDataUrl,
  currentStripNumber,
  totalStrips,
  slots,
  completedStrips,
  isMidSession,
  retakeTargetIndex,
  cameraDevices,
  isRemoteShutterBlocked = false,
  onRefreshCameraDevices,
  onSelectPreferredCamera,
  onOpenOperatorSettings,
  onShowAttractScreen,
  onChangeTotalStrips,
  onChangeLayout,
  onChangeFilter,
  onChangeFrame,
  onChangeTimer,
  onChangeCaption,
  onChangeIncludeDate,
  onUploadCustomOverlay,
  onClearCustomOverlay,
  onCaptureSlot,
  onRequestRetakeSlot,
  onCancelRetake,
  onUploadFilesToSlots,
  onOpenReview,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetSlotRef = useRef<number | undefined>(undefined);
  const captureRunIdRef = useRef<number>(0);
  const flashTimerRef = useRef<number | null>(null);
  const focusHideTimerRef = useRef<number | null>(null);

  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));

  const [cameraEnabled, setCameraEnabled] = useState<boolean>(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [mirrored, setMirrored] = useState<boolean>(true);
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Floating HUD popover state
  const [activePopover, setActivePopover] = useState<ActiveHudPopover>(null);

  // Tap-to-focus & Exposure compensation state (hardware if supported, else smooth CSS + Canvas)
  const [focusOverlay, setFocusOverlay] = useState<FocusOverlayState | null>(null);
  const [hwExposureCaps, setHwExposureCaps] = useState<{
    min: number;
    max: number;
    step: number;
  } | null>(null);
  const [hwFocusSupported, setHwFocusSupported] = useState<boolean>(false);
  const [exposureValue, setExposureValue] = useState<number>(0);

  // Capture sequence state
  const [currentCaptureMode, setCurrentCaptureMode] = useState<CaptureMode>(
    settings.captureMode || 'auto',
  );
  const [isCapturingSequence, setIsCapturingSequence] = useState<boolean>(false);
  const [countdownValue, setCountdownValue] = useState<number | null>(null);
  const [activePoseLabel, setActivePoseLabel] = useState<string | null>(null);
  const [flashKey, setFlashKey] = useState<number>(0);
  const [flashVisible, setFlashVisible] = useState<boolean>(false);

  // Virtual Background & AR Face Accessories state
  const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchInferenceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchPersonCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hasRenderedCompositeRef = useRef<boolean>(false);
  const hasValidMaskRef = useRef<boolean>(false);
  const lastDetectedLandmarksRef = useRef<NormalizedLandmark[][]>([]);
  const animFrameIdRef = useRef<number | null>(null);
  const customBgImageRef = useRef<HTMLImageElement | null>(null);

  const [selectedBackground, setSelectedBackground] = useState<VirtualBackgroundId>('none');
  const [selectedArEffect, setSelectedArEffect] = useState<FaceArEffectId>('none');
  const [viewfinderMode, setViewfinderMode] = useState<'wide' | 'fit'>('wide');
  const [customBackgroundDataUrl, setCustomBackgroundDataUrl] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('snapbooth_custom_bg');
      } catch {
        return null;
      }
    }
    return null;
  });
  const [visionLoadingState, setVisionLoadingState] = useState<VisionModelLoadingState>('idle');
  const [visionLoadingMessage, setVisionLoadingMessage] = useState<string | null>(null);

  const effectsActive = selectedBackground !== 'none' || selectedArEffect !== 'none';

  const accent = THEME_ACCENT_SPECS[settings.themeAccent] ?? THEME_ACCENT_SPECS.gold;
  const filterSpec = FILTER_SPECS[filterId];
  const slotAspect = useMemo(() => getLayoutSlotAspectRatio(layoutId), [layoutId]);
  const filledCount = slots.filter(Boolean).length;
  const isStripFull = filledCount >= layout.slotCount;
  const softwareExposureEv = hwExposureCaps ? 0 : exposureValue;
  const liveFilterCss = useMemo(
    () => buildCombinedFilterCss(filterId, softwareExposureEv),
    [filterId, softwareExposureEv],
  );

  const selectedDeviceInfo = useMemo(
    () => cameraDevices.find((d) => d.deviceId === settings.preferredCameraDeviceId) ?? null,
    [cameraDevices, settings.preferredCameraDeviceId],
  );

  useEffect(() => {
    if (settings.captureMode) {
      setCurrentCaptureMode(settings.captureMode);
    }
  }, [settings.captureMode]);

  // Track viewport size for pixel-exact dynamic viewfinder mask placement
  useEffect(() => {
    const updateSize = () => {
      const el = stageRef.current;
      if (el) {
        setViewportSize({ w: el.clientWidth, h: el.clientHeight });
      } else {
        setViewportSize({ w: window.innerWidth, h: window.innerHeight });
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Middle viewfinder area measurement & auto-fitting aspect-ratio dimensions
  const middleAreaRef = useRef<HTMLDivElement | null>(null);
  const [middleAreaSize, setMiddleAreaSize] = useState<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 400,
    h: typeof window !== 'undefined' ? window.innerHeight * 0.6 : 400,
  });

  useEffect(() => {
    const el = middleAreaRef.current;
    if (!el) return;

    const updateSize = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        setMiddleAreaSize({ w: el.clientWidth, h: el.clientHeight });
      }
    };
    updateSize();

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setMiddleAreaSize({ w: Math.round(width), h: Math.round(height) });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute safe dynamic viewfinder dimensions so it strictly fits free vertical/horizontal flex space
  const viewfinderDimensions = useMemo(() => {
    const isLandscape = viewportSize.w >= 768 && viewportSize.w >= viewportSize.h;
    const maxW = Math.max(120, middleAreaSize.w - (isLandscape ? 100 : 20));
    const maxH = Math.max(120, middleAreaSize.h - 38);

    let w = maxW;
    let h = w / slotAspect.ratio;

    if (h > maxH) {
      h = maxH;
      w = h * slotAspect.ratio;
    }

    return {
      w: Math.round(w),
      h: Math.round(h),
    };
  }, [middleAreaSize, slotAspect.ratio, viewportSize]);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
    setHwExposureCaps(null);
    setHwFocusSupported(false);
  }, []);

  // Automatically turn mirror OFF when back camera or external DSLR/Mirrorless is selected
  useEffect(() => {
    if (settings.preferredCameraDeviceId) {
      const matched = cameraDevices.find(
        (d) => d.deviceId === settings.preferredCameraDeviceId,
      );
      if (matched) {
        setMirrored(!shouldAutoDisableMirror(matched.kind));
      } else {
        // Explicit non-default external device selected before labels resolve -> mirror off
        setMirrored(false);
      }
    }
  }, [settings.preferredCameraDeviceId, cameraDevices]);

  // Acquire WebRTC camera stream (supports specific DSLR/USB deviceId or front/back facingMode)
  useEffect(() => {
    if (!cameraEnabled) {
      stopStream();
      setCameraError(null);
      return;
    }

    let cancelled = false;

    const startCamera = async () => {
      stopStream();
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Kamera tidak tersedia di perangkat/browser ini. Ketuk Upload Foto untuk mengisi pose.',
        );
        return;
      }

      const preferredId = settings.preferredCameraDeviceId.trim();
      const videoConstraints: MediaTrackConstraints = preferredId
        ? {
            deviceId: { exact: preferredId },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          }
        : {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          };

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: false,
          });
        } catch (firstErr) {
          // If an external DSLR device was unplugged, fall back cleanly to default camera
          if (preferredId) {
            stream = await navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: { ideal: facingMode },
                width: { ideal: 1920 },
                height: { ideal: 1080 },
              },
              audio: false,
            });
          } else {
            throw firstErr;
          }
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        // Inspect hardware track capabilities (exposureCompensation & pointsOfInterest/focusMode)
        const track = stream.getVideoTracks()[0];
        if (track) {
          const classified = classifyVideoInputDevice(track.label || '', 0);
          if (preferredId && shouldAutoDisableMirror(classified.kind)) {
            setMirrored(false);
          }

          if (typeof track.getCapabilities === 'function') {
            try {
              const caps = track.getCapabilities() as ExtendedTrackCapabilities;
              // Set hardware track to widest FOV (minimum zoom)
              if (caps.zoom && typeof caps.zoom.min === 'number') {
                try {
                  await track.applyConstraints({
                    advanced: [{ zoom: caps.zoom.min } as any],
                  });
                } catch {
                  // Ignore if unsupported
                }
              }

              if (
                caps.exposureCompensation &&
                typeof caps.exposureCompensation.min === 'number' &&
                typeof caps.exposureCompensation.max === 'number' &&
                caps.exposureCompensation.max > caps.exposureCompensation.min
              ) {
                setHwExposureCaps({
                  min: caps.exposureCompensation.min,
                  max: caps.exposureCompensation.max,
                  step: caps.exposureCompensation.step || 0.1,
                });
              } else {
                setHwExposureCaps(null);
              }
              setHwFocusSupported(
                Boolean(
                  caps.pointsOfInterest ||
                    (Array.isArray(caps.focusMode) && caps.focusMode.length > 0),
                ),
              );
            } catch {
              setHwExposureCaps(null);
              setHwFocusSupported(false);
            }
          }
        }

        setCameraReady(true);
        // Refresh enumerateDevices now that permission is granted so DSLR/USB labels appear
        onRefreshCameraDevices();
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Izin kamera ditolak. Izinkan akses kamera di Chrome atau gunakan Upload Foto.'
            : 'Kamera tidak terdeteksi atau sedang dipakai aplikasi lain. Gunakan Upload Foto atau pilih kamera lain.';
        setCameraError(msg);
        setCameraReady(false);
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [
    cameraEnabled,
    facingMode,
    settings.preferredCameraDeviceId,
    stopStream,
    onRefreshCameraDevices,
  ]);

  // Clean up timers, offscreen canvas backing stores, audio & AI resources on unmount
  useEffect(() => {
    return () => {
      captureRunIdRef.current++;
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      if (focusHideTimerRef.current !== null) {
        window.clearTimeout(focusHideTimerRef.current);
      }
      if (animFrameIdRef.current !== null) {
        cancelAnimationFrame(animFrameIdRef.current);
        animFrameIdRef.current = null;
      }
      for (const ref of [
        compositeCanvasRef,
        scratchInferenceCanvasRef,
        scratchMaskCanvasRef,
        scratchPersonCanvasRef,
      ]) {
        if (ref.current) {
          ref.current.width = 0;
          ref.current.height = 0;
        }
      }
      customBgImageRef.current = null;
      lastDetectedLandmarksRef.current = [];
      hasRenderedCompositeRef.current = false;
      disposeAudioContext();
      VisionEffectsService.getInstance().dispose();
    };
  }, []);

  // Pre-load custom background image into Image element for instant canvas rendering
  useEffect(() => {
    let active = true;
    if (customBackgroundDataUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (active) customBgImageRef.current = img;
      };
      img.src = customBackgroundDataUrl;
    } else {
      customBgImageRef.current = null;
    }
    return () => {
      active = false;
    };
  }, [customBackgroundDataUrl]);

  const handleUploadCustomBackground = useCallback(async (file: File) => {
    try {
      // Compress large camera-roll images to max 1280px so 60 FPS live compositing stays fast and low-RAM
      const compressed = await compressBrandImageToDataUrl(file, 1280);
      setCustomBackgroundDataUrl(compressed);
      try {
        localStorage.setItem('snapbooth_custom_bg', compressed);
      } catch {
        // Ignore storage quota
      }
    } catch {
      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result;
        if (typeof result === 'string') {
          setCustomBackgroundDataUrl(result);
        }
      };
      reader.readAsDataURL(file);
    }
  }, []);

  const handleClearCustomBackground = useCallback(() => {
    setCustomBackgroundDataUrl(null);
    customBgImageRef.current = null;
    try {
      localStorage.removeItem('snapbooth_custom_bg');
    } catch {
      // Ignore
    }
  }, []);

  const ensureVisionModel = useCallback(
    async (bgId: VirtualBackgroundId, arId: FaceArEffectId) => {
      const needsSegmenter = bgId !== 'none';
      const needsLandmarker = arId !== 'none';
      if (!needsSegmenter && !needsLandmarker) {
        setVisionLoadingState('idle');
        setVisionLoadingMessage(null);
        return;
      }

      setVisionLoadingState('loading');
      const service = VisionEffectsService.getInstance();
      try {
        if (needsSegmenter) {
          setVisionLoadingMessage('Menyiapkan model segmentasi latar...');
          await service.ensureSegmenter();
        }
        if (needsLandmarker) {
          setVisionLoadingMessage('Menyiapkan model aksesoris wajah...');
          await service.ensureFaceLandmarker();
        }
        setVisionLoadingState('ready');
        setVisionLoadingMessage(null);
      } catch (err) {
        console.error('Failed to load vision models:', err);
        setVisionLoadingState('error');
        setVisionLoadingMessage('Gagal memuat model AI. Periksa koneksi internet.');
      }
    },
    [],
  );

  const handleSelectBackground = useCallback(
    (bgId: VirtualBackgroundId) => {
      setSelectedBackground(bgId);
      ensureVisionModel(bgId, selectedArEffect);
    },
    [ensureVisionModel, selectedArEffect],
  );

  const handleSelectArEffect = useCallback(
    (arId: FaceArEffectId) => {
      setSelectedArEffect(arId);
      ensureVisionModel(selectedBackground, arId);
    },
    [ensureVisionModel, selectedBackground],
  );

  const handleRetryVisionModel = useCallback(() => {
    ensureVisionModel(selectedBackground, selectedArEffect);
  }, [ensureVisionModel, selectedBackground, selectedArEffect]);

  // RequestAnimationFrame Live AI Composite Loop (zero-overhead bypass when both effects are off)
  useEffect(() => {
    if (!effectsActive || !cameraReady) {
      hasRenderedCompositeRef.current = false;
      if (animFrameIdRef.current !== null) {
        cancelAnimationFrame(animFrameIdRef.current);
        animFrameIdRef.current = null;
      }
      return;
    }

    const service = VisionEffectsService.getInstance();
    let isRunning = true;

    if (!scratchInferenceCanvasRef.current) {
      scratchInferenceCanvasRef.current = document.createElement('canvas');
    }
    if (!scratchMaskCanvasRef.current) {
      scratchMaskCanvasRef.current = document.createElement('canvas');
    }
    if (!scratchPersonCanvasRef.current) {
      scratchPersonCanvasRef.current = document.createElement('canvas');
    }

    const inferenceCanvas = scratchInferenceCanvasRef.current;
    const maskCanvas = scratchMaskCanvasRef.current;
    const personCanvas = scratchPersonCanvasRef.current;

    const renderLoop = (timeMs: number) => {
      if (!isRunning) return;

      const video = videoRef.current;
      const compositeCanvas = compositeCanvasRef.current;

      if (
        video &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0 &&
        compositeCanvas
      ) {
        const vw = video.videoWidth;
        const vh = video.videoHeight;

        if (compositeCanvas.width !== vw || compositeCanvas.height !== vh) {
          compositeCanvas.width = vw;
          compositeCanvas.height = vh;
        }

        // Downscale inference frame to ~480px width for fast 60fps inference
        const infW = 480;
        const infH = Math.max(1, Math.round((infW * vh) / vw));

        if (inferenceCanvas.width !== infW || inferenceCanvas.height !== infH) {
          inferenceCanvas.width = infW;
          inferenceCanvas.height = infH;
          maskCanvas.width = infW;
          maskCanvas.height = infH;
          hasValidMaskRef.current = false;
        }

        if (personCanvas.width !== vw || personCanvas.height !== vh) {
          personCanvas.width = vw;
          personCanvas.height = vh;
        }

        const infCtx = inferenceCanvas.getContext('2d');
        if (infCtx) {
          infCtx.drawImage(video, 0, 0, infW, infH);

          if (selectedBackground !== 'none') {
            const seg = service.segmentVideoToCanvas(video, timeMs, maskCanvas);
            hasValidMaskRef.current = seg.success && seg.personCoverage >= 0.02;
          } else {
            hasValidMaskRef.current = false;
          }

          if (selectedArEffect !== 'none') {
            const detected = service.detectFaceLandmarks(inferenceCanvas, timeMs);
            lastDetectedLandmarksRef.current = detected;
          } else {
            lastDetectedLandmarksRef.current = [];
          }
        }

        const targetCtx = compositeCanvas.getContext('2d');
        if (targetCtx) {
          compositeCameraFrame({
            targetCtx,
            video,
            width: vw,
            height: vh,
            backgroundId: selectedBackground,
            customBgImage: customBgImageRef.current,
            arEffectId: selectedArEffect,
            faceLandmarks: lastDetectedLandmarksRef.current,
            timeMs,
            personCanvas,
            maskCanvas,
            hasValidMask: hasValidMaskRef.current,
          });
          hasRenderedCompositeRef.current = true;
        }
      }

      animFrameIdRef.current = requestAnimationFrame(renderLoop);
    };

    animFrameIdRef.current = requestAnimationFrame(renderLoop);

    return () => {
      isRunning = false;
      hasRenderedCompositeRef.current = false;
      if (animFrameIdRef.current !== null) {
        cancelAnimationFrame(animFrameIdRef.current);
        animFrameIdRef.current = null;
      }
    };
  }, [cameraReady, effectsActive, selectedArEffect, selectedBackground]);

  const scheduleFocusHide = useCallback(() => {
    if (focusHideTimerRef.current !== null) {
      window.clearTimeout(focusHideTimerRef.current);
    }
    focusHideTimerRef.current = window.setTimeout(() => {
      setFocusOverlay(null);
      focusHideTimerRef.current = null;
    }, 3000);
  }, []);

  // Apply exposure either to hardware camera track or smooth CSS/Canvas fallback
  const applyExposureCompensation = useCallback(
    async (nextVal: number) => {
      setExposureValue(nextVal);
      scheduleFocusHide();

      const track = streamRef.current?.getVideoTracks()[0];
      if (track && hwExposureCaps && typeof track.applyConstraints === 'function') {
        try {
          await track.applyConstraints({
            advanced: [{ exposureCompensation: nextVal } as MediaTrackConstraintSet],
          });
        } catch {
          // Gracefully degrade to software exposure if hardware rejects constraint
          setHwExposureCaps(null);
        }
      }
    },
    [hwExposureCaps, scheduleFocusHide],
  );

  // Tap-to-Focus handler on the camera surface
  const handleStageTap = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (activePopover) {
      setActivePopover(null);
      return;
    }
    if (isCapturingSequence) return;

    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;

    const tapX = Math.max(48, Math.min(rect.width - 48, e.clientX - rect.left));
    const tapY = Math.max(92, Math.min(rect.height - 130, e.clientY - rect.top));

    setFocusOverlay((prev) => ({
      x: tapX,
      y: tapY,
      key: (prev?.key ?? 0) + 1,
    }));
    scheduleFocusHide();

    // Try hardware pointsOfInterest / focusMode if supported
    const track = streamRef.current?.getVideoTracks()[0];
    if (track && hwFocusSupported && typeof track.applyConstraints === 'function') {
      const normX = Math.max(0, Math.min(1, tapX / rect.width));
      const normY = Math.max(0, Math.min(1, tapY / rect.height));
      const adjustedX = mirrored ? 1 - normX : normX;

      try {
        await track.applyConstraints({
          advanced: [
            {
              pointsOfInterest: [{ x: adjustedX, y: normY }],
              focusMode: 'single-shot',
            } as MediaTrackConstraintSet,
          ],
        });
      } catch {
        // Ignore if specific device driver rejects pointsOfInterest
      }
    }
  };

  const triggerScreenFlash = useCallback(() => {
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    setFlashKey((k) => k + 1);
    setFlashVisible(true);
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    flashTimerRef.current = window.setTimeout(
      () => {
        setFlashVisible(false);
        flashTimerRef.current = null;
      },
      prefersReduced ? 150 : 340,
    );
  }, []);

  const handleFlipCamera = () => {
    // Switching front/back clears locked external deviceId so facingMode takes effect
    if (settings.preferredCameraDeviceId) {
      onSelectPreferredCamera('');
    }
    setFacingMode((prev) => {
      const next = prev === 'user' ? 'environment' : 'user';
      setMirrored(next === 'user');
      return next;
    });
  };

  /**
   * Captures the exact WYSIWYG region inside the dynamic viewfinder mask box
   * so framing in the dimmed guide matches the 300 DPI strip print 100%.
   */
  const captureFrameFromVideo = useCallback((): CapturedSlotPhoto | null => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return null;

    const useComposite =
      effectsActive &&
      hasRenderedCompositeRef.current &&
      Boolean(compositeCanvasRef.current) &&
      compositeCanvasRef.current!.width > 0 &&
      compositeCanvasRef.current!.height > 0;

    const sourceElement: CanvasImageSource = useComposite
      ? compositeCanvasRef.current!
      : video;

    const sourceWidth = useComposite
      ? compositeCanvasRef.current!.width
      : video.videoWidth;
    const sourceHeight = useComposite
      ? compositeCanvasRef.current!.height
      : video.videoHeight;

    const crop = computeCoverCrop(
      sourceWidth,
      sourceHeight,
      viewfinderDimensions.w,
      viewfinderDimensions.h,
    );

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(crop.sw));
    canvas.height = Math.max(1, Math.round(crop.sh));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    try {
      ctx.drawImage(
        sourceElement,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        0,
        0,
        canvas.width,
        canvas.height,
      );

      return {
        id: `shot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        dataUrl: canvas.toDataURL('image/jpeg', 0.95),
        mirrored,
        filterId,
        exposureEv: softwareExposureEv,
        source: 'camera',
        capturedAt: Date.now(),
      };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }, [effectsActive, filterId, mirrored, softwareExposureEv, viewfinderDimensions.h, viewfinderDimensions.w]);

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const runSingleCountdownAndCapture = useCallback(
    async (slotIndex: number, label: string, runId: number): Promise<boolean> => {
      setActivePoseLabel(label);

      if (timerSeconds > 0) {
        for (let sec: number = timerSeconds; sec >= 1; sec--) {
          if (captureRunIdRef.current !== runId) return false;
          setCountdownValue(sec);
          playCountdownBeep(sec === 1, settings.soundEffectsEnabled);
          await sleep(1000);
        }
      }

      if (captureRunIdRef.current !== runId) return false;
      setCountdownValue(null);

      triggerScreenFlash();
      playShutterSound(settings.soundEffectsEnabled);

      const photo = captureFrameFromVideo();
      if (!photo) return false;

      onCaptureSlot(slotIndex, photo);
      return true;
    },
    [captureFrameFromVideo, onCaptureSlot, settings.soundEffectsEnabled, timerSeconds, triggerScreenFlash],
  );

  const handleStartCapture = async () => {
    unlockAudio();
    if (!cameraReady || isCapturingSequence || isRemoteShutterBlocked) return;

    setActivePopover(null);
    setFocusOverlay(null);
    const runId = ++captureRunIdRef.current;
    setIsCapturingSequence(true);

    try {
      const targets = resolveCaptureTargets(
        slots,
        layout.slotCount,
        retakeTargetIndex,
        currentCaptureMode,
      );

      for (let idx = 0; idx < targets.length; idx++) {
        if (captureRunIdRef.current !== runId) break;
        const slotIndex = targets[idx];
        const ok = await runSingleCountdownAndCapture(
          slotIndex,
          retakeTargetIndex !== null
            ? `Retake Pose ${slotIndex + 1}`
            : `Pose ${slotIndex + 1} dari ${layout.slotCount}`,
          runId,
        );
        if (!ok || captureRunIdRef.current !== runId) break;

        if (idx < targets.length - 1) {
          setActivePoseLabel('Siap pose berikutnya...');
          await sleep(850);
        }
      }
    } finally {
      if (captureRunIdRef.current === runId) {
        setIsCapturingSequence(false);
        setCountdownValue(null);
        setActivePoseLabel(null);
      }
    }
  };

  const handleStopCapture = () => {
    captureRunIdRef.current++;
    setIsCapturingSequence(false);
    setCountdownValue(null);
    setActivePoseLabel(null);
  };

  // Bluetooth / Keyboard Remote Shutter listener (Space, Enter, VolumeUp/Down, Camera)
  // Strictly blocked whenever PIN modal, Operator Settings, Review modal, Attract Screen, Popover, or Inputs are active.
  const handleStartCaptureRef = useRef(handleStartCapture);
  handleStartCaptureRef.current = handleStartCapture;

  useEffect(() => {
    const handleRemoteKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const allowed = isRemoteShutterAllowed({
        key: e.key,
        isModalBlocked: isRemoteShutterBlocked,
        isPopoverOpen: activePopover !== null,
        isCameraReady: cameraReady,
        isCapturing: isCapturingSequence,
        activeTagName: activeEl?.tagName,
        isContentEditable: Boolean(activeEl?.isContentEditable),
      });
      if (!allowed) return;
      e.preventDefault();
      handleStartCaptureRef.current();
    };

    window.addEventListener('keydown', handleRemoteKeyDown);
    return () => window.removeEventListener('keydown', handleRemoteKeyDown);
  }, [activePopover, cameraReady, isCapturingSequence, isRemoteShutterBlocked]);

  const triggerUploadDialog = (slotIndex?: number) => {
    uploadTargetSlotRef.current = slotIndex;
    if (uploadInputRef.current) {
      uploadInputRef.current.value = '';
      uploadInputRef.current.click();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onUploadFilesToSlots(e.target.files, uploadTargetSlotRef.current);
      uploadTargetSlotRef.current = undefined;
    }
  };

  const togglePopover = (target: Exclude<ActiveHudPopover, null>) => {
    setFocusOverlay(null);
    setActivePopover((prev) => (prev === target ? null : target));
  };

  const sliderMin = hwExposureCaps ? hwExposureCaps.min : -2;
  const sliderMax = hwExposureCaps ? hwExposureCaps.max : 2;
  const sliderStep = hwExposureCaps ? hwExposureCaps.step : 0.1;

  // Smartly place vertical sun slider to left of focus reticle if tapped near right edge
  const placeSliderOnLeft = focusOverlay ? focusOverlay.x > viewfinderDimensions.w - 110 : false;
  const latestCapturedSlot = [...slots].reverse().find(Boolean) ?? null;
  const brandTitle = settings.eventTitle.trim() || 'LensaBooth';

  const renderToolButton = (
    id: 'layout' | 'frame' | 'timer' | 'filter' | 'background' | 'ar-effect',
    icon: React.ReactNode,
    label: string,
    isActive: boolean,
    isMobile = false,
  ) => (
    <button
      key={id}
      type="button"
      onClick={() => togglePopover(id)}
      aria-label={`Pilih ${label}`}
      aria-expanded={activePopover === id}
      className={`${
        isMobile ? 'flex-1 min-w-[48px] h-12' : 'w-[52px] min-h-[52px]'
      } shrink-0 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition ${
        isActive ? accent.activeGlass : 'bg-zinc-50 hover:bg-zinc-100 border-transparent text-zinc-700'
      }`}
    >
      {icon}
      <span className="text-[10px] font-medium leading-none">{label}</span>
    </button>
  );

  const renderAllToolButtons = (isMobile: boolean) => [
    renderToolButton(
      'layout',
      <LayoutGrid className="w-4 h-4" />,
      'Layout',
      activePopover === 'layout',
      isMobile,
    ),
    renderToolButton(
      'frame',
      <Frame className="w-4 h-4" />,
      'Frame',
      activePopover === 'frame',
      isMobile,
    ),
    renderToolButton(
      'timer',
      <Timer className="w-4 h-4" />,
      timerSeconds === 0 ? 'Off' : `${timerSeconds}d`,
      activePopover === 'timer',
      isMobile,
    ),
    renderToolButton(
      'filter',
      <Contrast className="w-4 h-4" />,
      'Filter',
      activePopover === 'filter' || filterId !== 'normal',
      isMobile,
    ),
    renderToolButton(
      'background',
      <Sparkles className="w-4 h-4" />,
      'BG AI',
      activePopover === 'background' || selectedBackground !== 'none',
      isMobile,
    ),
    renderToolButton(
      'ar-effect',
      <Smile className="w-4 h-4" />,
      'AR',
      activePopover === 'ar-effect' || selectedArEffect !== 'none',
      isMobile,
    ),
  ];

  return (
    <section
      ref={stageRef}
      aria-label="Kamera Photobooth Fullscreen"
      data-testid="fullscreen-camera-stage"
      style={
        settings.cameraScreenWallpaperDataUrl
          ? {
              backgroundImage: `url(${settings.cameraScreenWallpaperDataUrl})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }
          : undefined
      }
      className="flex flex-col h-[100dvh] w-full overflow-hidden justify-between pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] bg-[#F3F4F6] text-zinc-900 select-none relative"
    >
      {/* Hidden file input for manual photo upload / camera fallback */}
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFileChange}
        className="sr-only"
        aria-label="Upload Foto dari Perangkat"
        data-testid="photo-upload-input"
      />

      {/* Full-screen white camera flash effect (auto-unmounts cleanly) */}
      {flashVisible && (
        <div
          key={flashKey}
          aria-hidden="true"
          data-testid="screen-flash-overlay"
          onAnimationEnd={() => setFlashVisible(false)}
          className="fixed inset-0 z-50 bg-white pointer-events-none animate-booth-flash"
        />
      )}

      {/* 1. TOP BAR ADAPTIF (Header dalam aliran flex) */}
      <header className="shrink-0 w-full px-3 pt-2 sm:px-5 sm:pt-3 z-20">
        <div className="backdrop-blur-md bg-white/92 border border-zinc-200/90 text-zinc-900 rounded-2xl p-2 sm:px-4 sm:py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-4 shadow-sm">
          {/* Top Row / Left: Brand & Status Badge */}
          <div className="flex items-center justify-between gap-2 min-w-0 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                if (settings.attractScreenEnabled && onShowAttractScreen) {
                  onShowAttractScreen();
                }
              }}
              aria-label={
                settings.attractScreenEnabled
                  ? `Kembali ke Layar Sambutan ${brandTitle}`
                  : brandTitle
              }
              className="flex items-center gap-2 min-w-0 text-left group"
            >
              {settings.eventLogoDataUrl && (
                <img
                  src={settings.eventLogoDataUrl}
                  alt={`Logo ${brandTitle}`}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl object-cover border border-zinc-200 shrink-0"
                />
              )}
              <div className="min-w-0">
                <p
                  data-testid="topbar-event-title"
                  className="font-serif text-sm sm:text-base font-bold tracking-tight text-zinc-900 truncate max-w-[180px] sm:max-w-[280px]"
                >
                  {brandTitle}
                </p>
                {settings.eventSubtitle && (
                  <p className="hidden md:block text-[11px] text-zinc-500 truncate max-w-[240px]">
                    {settings.eventSubtitle}
                  </p>
                )}
              </div>
            </button>

            {/* Status Badge */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-100 border border-zinc-200/80 text-[11px] sm:text-xs font-semibold text-zinc-800 tabular-nums shrink-0">
              <span data-testid="strip-progress-label">Strip {currentStripNumber}/{totalStrips}</span>
              <span className="text-zinc-300">·</span>
              <span className="text-zinc-600">{filledCount}/{layout.slotCount} Pose</span>
            </div>
          </div>

          {/* Quick Action Buttons (Kamera, Wide/Fit, Flip, Mirror, Pengaturan) */}
          <div className="flex items-center justify-end sm:justify-start gap-1 sm:gap-1.5 shrink-0 w-full sm:w-auto pt-1 sm:pt-0 border-t sm:border-t-0 border-zinc-100">
            <button
              type="button"
              onClick={() => togglePopover('camera')}
              aria-label="Pilih Sumber Kamera atau DSLR"
              aria-expanded={activePopover === 'camera'}
              title={selectedDeviceInfo ? selectedDeviceInfo.label : 'Sumber Kamera (HP / DSLR)'}
              className={`min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] px-2.5 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-medium transition ${
                activePopover === 'camera' || selectedDeviceInfo
                  ? accent.activeGlass
                  : 'bg-zinc-100 hover:bg-zinc-200/80 border-zinc-200/80 text-zinc-800'
              }`}
            >
              <Video className="w-4 h-4 shrink-0" />
              <span className="hidden xl:inline max-w-[110px] truncate">
                {selectedDeviceInfo ? selectedDeviceInfo.label : 'Kamera'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setViewfinderMode((m) => (m === 'wide' ? 'fit' : 'wide'))}
              aria-label={viewfinderMode === 'wide' ? 'Mode Wide (Lega)' : 'Mode Fit (Sensor Penuh)'}
              title={viewfinderMode === 'wide' ? 'Mode Wide (Lega)' : 'Mode Fit (Sensor Penuh)'}
              className={`min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] px-2.5 rounded-xl border flex items-center justify-center gap-1 text-xs font-medium transition ${
                viewfinderMode === 'wide'
                  ? 'bg-zinc-900 text-white border-zinc-900 shadow-sm'
                  : 'bg-zinc-100 hover:bg-zinc-200/80 border-zinc-200/80 text-zinc-800'
              }`}
            >
              {viewfinderMode === 'wide' ? (
                <Maximize2 className="w-4 h-4" />
              ) : (
                <Minimize2 className="w-4 h-4" />
              )}
              <span className="hidden md:inline text-[11px] font-semibold">
                {viewfinderMode === 'wide' ? 'Wide' : 'Fit'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleFlipCamera}
              aria-label="Flip Kamera Depan atau Belakang"
              title="Flip Kamera"
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-xl bg-zinc-100 hover:bg-zinc-200/80 border border-zinc-200/80 text-zinc-800 flex items-center justify-center transition"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setMirrored((m) => !m)}
              aria-label={mirrored ? 'Matikan Mirror' : 'Aktifkan Mirror'}
              aria-pressed={mirrored}
              title={mirrored ? 'Mirror Aktif' : 'Mirror Mati'}
              className={`min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-xl border flex items-center justify-center transition ${
                mirrored
                  ? accent.activeGlass
                  : 'bg-zinc-100 hover:bg-zinc-200/80 border-zinc-200/80 text-zinc-800'
              }`}
            >
              <FlipHorizontal2 className="w-4 h-4" />
            </button>

            {/* Quick Capture Mode Toggle (Auto vs Manual) */}
            <button
              type="button"
              onClick={() => setCurrentCaptureMode((m) => (m === 'auto' ? 'manual' : 'auto'))}
              aria-label={currentCaptureMode === 'auto' ? 'Mode Otomatis Beruntun (Klik untuk ganti ke Manual)' : 'Mode Manual Per Pose (Klik untuk ganti ke Otomatis)'}
              title={currentCaptureMode === 'auto' ? 'Mode Otomatis: Jepret seluruh pose beruntun' : 'Mode Manual: Jepret 1 pose per sentuhan'}
              className={`min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] px-2 sm:px-2.5 rounded-xl border flex items-center justify-center gap-1 transition ${
                currentCaptureMode === 'auto'
                  ? 'bg-zinc-900 text-white border-zinc-900 shadow-xs'
                  : 'bg-amber-600 text-white border-amber-700 shadow-xs'
              }`}
            >
              <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider">
                {currentCaptureMode === 'auto' ? 'Auto' : 'Manual'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActivePopover(null);
                onOpenOperatorSettings();
              }}
              aria-label="Buka Pengaturan Operator"
              title="Pengaturan Operator"
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-xl bg-zinc-100 hover:bg-zinc-200/80 border border-zinc-200/80 text-zinc-800 flex items-center justify-center transition"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* 2. AREA VIEWFINDER TENGAH (Anti-Overlap Flex) */}
      <main
        ref={middleAreaRef}
        className="flex-1 min-h-0 w-full flex items-center justify-center px-3 py-1 relative overflow-hidden"
      >
        {/* Retake target helper banner inside middle flex stage (never collides with Top Bar) */}
        {retakeTargetIndex !== null && !isCapturingSequence && (
          <div className="absolute top-1.5 inset-x-4 z-30 flex justify-center pointer-events-none">
            <div className="pointer-events-auto backdrop-blur-md bg-white/95 border border-rose-300 text-zinc-800 text-xs font-medium px-3.5 py-1.5 rounded-xl flex items-center gap-3 shadow-md">
              <span>Mode Retake Pose {retakeTargetIndex + 1}</span>
              <button
                type="button"
                onClick={onCancelRetake}
                className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-[11px] transition"
              >
                Batal
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-row items-center justify-center gap-3.5 max-w-full max-h-full">
          {/* Centered Viewfinder Column */}
          <div className="flex flex-col items-center justify-center">
            {/* Safe Area Print Framing Label above Viewfinder */}
            <div
              style={{ width: `${viewfinderDimensions.w}px` }}
              className="flex items-center justify-between text-[11px] text-zinc-600 font-medium px-1 mb-1.5 tabular-nums pointer-events-none select-none"
            >
              <span className="truncate">
                Area Cetak · {layout.name} ({slotAspect.ratioLabel})
              </span>
              {Math.abs(exposureValue) >= 0.05 && (
                <span className="font-mono text-zinc-900 font-semibold shrink-0 ml-2">
                  EV {exposureValue > 0 ? `+${exposureValue.toFixed(1)}` : exposureValue.toFixed(1)}
                </span>
              )}
            </div>

            {/* Viewfinder Container */}
            <div
              data-testid="viewfinder-crop-frame"
              data-layout-id={layoutId}
              data-aspect-ratio={slotAspect.ratio.toFixed(3)}
              onClick={handleStageTap}
              style={{
                width: `${viewfinderDimensions.w}px`,
                height: `${viewfinderDimensions.h}px`,
              }}
              className="relative rounded-2xl overflow-hidden shadow-md border-2 border-zinc-300/80 bg-black cursor-crosshair shrink-0 transition-[width,height] duration-150 ease-out"
            >
              <div
                data-testid="camera-tap-surface"
                className="relative w-full h-full overflow-hidden"
              >
                {cameraEnabled && !cameraError ? (
                  <>
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      data-testid="live-camera-video"
                      style={{
                        filter: liveFilterCss,
                        transform: mirrored ? 'scaleX(-1)' : 'none',
                        opacity: effectsActive ? 0 : 1,
                      }}
                      className={`w-full h-full ${
                        viewfinderMode === 'fit' ? 'object-contain' : 'object-cover'
                      } transition-[filter] duration-150`}
                    />
                    {effectsActive && (
                      <canvas
                        ref={compositeCanvasRef}
                        data-testid="live-composite-canvas"
                        style={{
                          filter: liveFilterCss,
                          transform: mirrored ? 'scaleX(-1)' : 'none',
                        }}
                        className={`absolute inset-0 w-full h-full ${
                          viewfinderMode === 'fit' ? 'object-contain' : 'object-cover'
                        } transition-[filter] duration-150`}
                      />
                    )}
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-4 bg-zinc-900/95 text-white text-center">
                    <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center mb-2">
                      <CameraOff className="w-5 h-5 text-zinc-300" />
                    </div>
                    <h2 className="text-sm font-semibold text-white">
                      {cameraEnabled ? 'Kamera Tidak Tersedia' : 'Kamera Dimatikan'}
                    </h2>
                    <p className="text-xs text-zinc-300 mt-1 mb-3 max-w-xs leading-relaxed">
                      {cameraError ?? 'Nyalakan kamera atau unggah foto langsung dari galeri perangkat.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerUploadDialog(retakeTargetIndex ?? undefined);
                        }}
                        className={`min-h-[44px] px-4 rounded-xl ${accent.buttonBg} ${accent.buttonText} text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap`}
                      >
                        <ImagePlus className="w-4 h-4" />
                        <span>Upload Foto</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCameraEnabled(true);
                        }}
                        className="min-h-[44px] px-3.5 rounded-xl bg-white/20 hover:bg-white/30 border border-white/30 text-white text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap"
                      >
                        <Camera className="w-4 h-4" />
                        <span>Aktifkan</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Subtle rule-of-thirds composition hairlines */}
                <div className="absolute inset-y-0 left-1/3 w-px bg-white/20 pointer-events-none" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white/20 pointer-events-none" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white/20 pointer-events-none" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white/20 pointer-events-none" />

                {/* Precision corner brackets in theme accent color */}
                <span
                  className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-[2.5px] border-l-[2.5px] rounded-tl-xl pointer-events-none"
                  style={{ borderColor: accent.bracketColor }}
                />
                <span
                  className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-[2.5px] border-r-[2.5px] rounded-tr-xl pointer-events-none"
                  style={{ borderColor: accent.bracketColor }}
                />
                <span
                  className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-[2.5px] border-l-[2.5px] rounded-bl-xl pointer-events-none"
                  style={{ borderColor: accent.bracketColor }}
                />
                <span
                  className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-[2.5px] border-r-[2.5px] rounded-br-xl pointer-events-none"
                  style={{ borderColor: accent.bracketColor }}
                />

                {/* Virtual Background Loading / Error Indicator Badge */}
                {selectedBackground !== 'none' && visionLoadingState === 'loading' && (
                  <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
                    <div className="backdrop-blur-md bg-black/60 border border-white/20 text-white text-xs px-3.5 py-1.5 rounded-full flex items-center gap-2 shadow-sm">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300" />
                      <span>Memuat AI Background...</span>
                    </div>
                  </div>
                )}

                {selectedBackground !== 'none' && visionLoadingState === 'error' && (
                  <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
                    <div className="backdrop-blur-md bg-rose-950/80 border border-rose-500/40 text-rose-200 text-xs px-3.5 py-1.5 rounded-full flex items-center gap-1.5 shadow-sm">
                      <span>Gagal memuat AI: {visionLoadingMessage || 'Periksa koneksi'}</span>
                    </div>
                  </div>
                )}

                {/* Tap-to-Focus Reticle & Vertical Sun Exposure Slider */}
                {focusOverlay && (
                  <div
                    key={focusOverlay.key}
                    data-testid="tap-focus-overlay"
                    style={{
                      left: `${focusOverlay.x}px`,
                      top: `${focusOverlay.y}px`,
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-25 pointer-events-auto animate-focus-reticle"
                  >
                    <div
                      className="w-16 h-16 rounded-2xl border-2 relative flex items-center justify-center pointer-events-none shadow-[0_0_20px_rgba(0,0,0,0.25)]"
                      style={{ borderColor: accent.focusReticle }}
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: accent.focusReticle }}
                      />
                    </div>

                    <div
                      data-testid="exposure-slider-panel"
                      className={`absolute top-1/2 -translate-y-1/2 ${
                        placeSliderOnLeft ? '-left-14' : '-right-14'
                      } backdrop-blur-md bg-white/95 border border-zinc-200 rounded-2xl py-2 px-1.5 flex flex-col items-center gap-1.5 shadow-lg`}
                    >
                      <button
                        type="button"
                        onClick={() => applyExposureCompensation(0)}
                        aria-label="Reset Kecerahan Exposure ke 0"
                        title="Reset Exposure (0 EV)"
                        className="w-6 h-6 rounded-lg hover:bg-zinc-100 flex items-center justify-center transition"
                        style={{ color: accent.sliderAccent }}
                      >
                        <Sun className="w-3.5 h-3.5" />
                      </button>

                      <div className="h-24 w-6 flex items-center justify-center">
                        <input
                          type="range"
                          aria-label="Kontrol Kecerahan Exposure"
                          data-testid="exposure-range-input"
                          min={sliderMin}
                          max={sliderMax}
                          step={sliderStep}
                          value={exposureValue}
                          onChange={(e) => applyExposureCompensation(parseFloat(e.target.value))}
                          style={{
                            accentColor: accent.sliderAccent,
                          }}
                          className="w-24 h-1.5 -rotate-90 cursor-pointer"
                        />
                      </div>

                      <span className="text-[9px] font-mono text-zinc-600 font-semibold tabular-nums">
                        {exposureValue > 0 ? `+${exposureValue.toFixed(1)}` : exposureValue.toFixed(1)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Big Center Countdown Overlay */}
                {(countdownValue !== null || activePoseLabel) && (
                  <div
                    aria-live="assertive"
                    className="absolute inset-0 z-25 flex flex-col items-center justify-center bg-black/20 pointer-events-none select-none"
                  >
                    {activePoseLabel && (
                      <p className="text-xs sm:text-sm font-semibold tracking-wide text-zinc-900 backdrop-blur-md bg-white/95 border border-zinc-200 px-3.5 py-1.5 rounded-xl mb-2 shadow-md">
                        {activePoseLabel}
                      </p>
                    )}
                    {countdownValue !== null && (
                      <div
                        key={countdownValue}
                        className="font-mono font-bold text-white text-[6rem] sm:text-[8rem] leading-none tabular-nums drop-shadow-[0_4px_16px_rgba(0,0,0,0.5)] animate-countdown-pop"
                      >
                        {countdownValue}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Desktop / Tablet Landscape Vertical Side Rail */}
          <aside
            aria-label="Kontrol Cepat Kamera"
            className="hidden md:flex flex-col gap-1.5 p-1.5 backdrop-blur-md bg-white/92 border border-zinc-200/90 text-zinc-800 rounded-2xl shadow-sm shrink-0"
          >
            {renderAllToolButtons(false)}
          </aside>
        </div>
      </main>

      {/* 3. TOOLBAR EFEK (Horizontal Bar pada Mobile/Portrait) */}
      <div className="md:hidden shrink-0 w-full px-2 pb-1.5 flex justify-center z-20">
        <div className="w-full max-w-lg backdrop-blur-md bg-white/92 border border-zinc-200/90 text-zinc-800 rounded-2xl p-1 flex items-center justify-around gap-1 shadow-sm overflow-x-auto no-scrollbar">
          {renderAllToolButtons(true)}
        </div>
      </div>

      {/* 4. BOTTOM SHUTTER DOCK */}
      <footer className="shrink-0 w-full px-3 pb-3 sm:px-6 sm:pb-4 z-20 flex justify-center">
        <div className="w-full max-w-xl backdrop-blur-md bg-white/92 border border-zinc-200/90 text-zinc-900 rounded-2xl px-2.5 sm:px-5 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-3 shadow-md">
          {/* Left: Session Strip Count Selector */}
          <button
            type="button"
            onClick={() => togglePopover('strips')}
            aria-label="Pilih Jumlah Strip Sesi"
            aria-expanded={activePopover === 'strips'}
            className={`min-h-[48px] sm:min-h-[52px] min-w-0 sm:min-w-[122px] px-2.5 sm:px-3 rounded-xl border flex items-center justify-center gap-1.5 sm:gap-2 transition whitespace-nowrap ${
              activePopover === 'strips'
                ? accent.activeGlass
                : 'bg-zinc-100 hover:bg-zinc-200/80 border-zinc-200/80 text-zinc-800'
            }`}
          >
            <Layers className="w-4 h-4 shrink-0" />
            <div className="text-left">
              <span className="block text-xs font-bold leading-tight tabular-nums">
                {totalStrips} Strip
              </span>
              <span className="block text-[10px] text-zinc-500 leading-tight tabular-nums">
                Ke-{currentStripNumber} · {filledCount}/{layout.slotCount}
              </span>
            </div>
          </button>

          {/* Center: Large Camera Shutter Button + Preview Shortcut when full */}
          <div className="flex items-center justify-center gap-2 shrink-0">
            {!isCapturingSequence ? (
              <button
                type="button"
                onClick={handleStartCapture}
                disabled={!cameraReady}
                aria-label={
                  retakeTargetIndex !== null
                    ? `Jepret Ulang Pose ${retakeTargetIndex + 1}`
                    : `Mulai Multi-Capture ${layout.slotCount} Pose`
                }
                data-testid="shutter-button"
                className={`group relative w-[62px] h-[62px] sm:w-[74px] sm:h-[74px] rounded-full border-[3px] ${accent.shutterOuterRing} bg-zinc-100 disabled:border-zinc-300 disabled:cursor-not-allowed flex items-center justify-center shadow-lg active:scale-95 transition shrink-0`}
              >
                <span
                  className={`w-[48px] h-[48px] sm:w-[58px] sm:h-[58px] rounded-full ${accent.shutterCore} group-hover:scale-[0.96] group-disabled:bg-zinc-200 transition-transform`}
                />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopCapture}
                aria-label="Hentikan Hitung Mundur"
                className="w-[62px] h-[62px] sm:w-[74px] sm:h-[74px] rounded-full bg-rose-50 border-[3px] border-rose-500 flex items-center justify-center active:scale-95 transition shrink-0"
              >
                <Square className="w-6 h-6 text-rose-500 fill-rose-500" />
              </button>
            )}

            {isStripFull && !isCapturingSequence && (
              <button
                type="button"
                onClick={onOpenReview}
                aria-label={`Preview Strip ${currentStripNumber}`}
                className={`min-h-[44px] sm:min-h-[46px] px-2.5 sm:px-3.5 rounded-xl ${accent.buttonBg} ${accent.buttonText} text-xs font-bold flex items-center gap-1.5 shadow-sm active:scale-95 transition whitespace-nowrap`}
              >
                <Eye className="w-4 h-4" />
                <span className="hidden sm:inline">Preview</span>
              </button>
            )}
          </div>

          {/* Right: Gallery / Manual Upload & Pose Retake Drawer Trigger */}
          <button
            type="button"
            onClick={() => togglePopover('gallery')}
            aria-label="Buka Galeri dan Upload Foto Manual"
            aria-expanded={activePopover === 'gallery'}
            className={`min-h-[48px] sm:min-h-[52px] min-w-0 sm:min-w-[122px] px-2.5 sm:px-3 rounded-xl border flex items-center justify-center gap-1.5 sm:gap-2 transition whitespace-nowrap ${
              activePopover === 'gallery'
                ? accent.activeGlass
                : 'bg-zinc-100 hover:bg-zinc-200/80 border-zinc-200/80 text-zinc-800'
            }`}
          >
            {latestCapturedSlot ? (
              <img
                src={latestCapturedSlot.dataUrl}
                alt="Thumbnail Pose Terakhir"
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-lg object-cover border border-zinc-200 shrink-0"
              />
            ) : (
              <ImagePlus className="w-4 h-4 shrink-0 text-zinc-700" />
            )}
            <div className="text-left">
              <span className="block text-xs font-bold leading-tight">Galeri</span>
              <span className="block text-[10px] text-zinc-500 leading-tight">
                Upload / Pose
              </span>
            </div>
          </button>
        </div>
      </footer>

      {/* 8. FLOATING FROSTED GLASS DRAWERS / POPOVERS */}
      <HudPopovers
        activePopover={activePopover}
        onClose={() => setActivePopover(null)}
        themeAccent={settings.themeAccent}
        totalStrips={totalStrips}
        currentStripNumber={currentStripNumber}
        layoutId={layoutId}
        filterId={filterId}
        frameId={frameId}
        timerSeconds={timerSeconds}
        caption={caption}
        includeDate={includeDate}
        dateText={dateText}
        customOverlayDataUrl={customOverlayDataUrl}
        currentSlots={slots}
        completedStrips={completedStrips}
        isMidSession={isMidSession}
        isCapturingSequence={isCapturingSequence}
        selectedBackground={selectedBackground}
        onChangeBackground={handleSelectBackground}
        customBackgroundDataUrl={customBackgroundDataUrl}
        onUploadCustomBackground={handleUploadCustomBackground}
        onClearCustomBackground={handleClearCustomBackground}
        selectedArEffect={selectedArEffect}
        onChangeArEffect={handleSelectArEffect}
        visionLoadingState={visionLoadingState}
        visionLoadingMessage={visionLoadingMessage}
        onRetryVisionModel={handleRetryVisionModel}
        cameraDevices={cameraDevices}
        selectedCameraId={settings.preferredCameraDeviceId}
        cameraEnabled={cameraEnabled}
        onSelectCameraDevice={onSelectPreferredCamera}
        onRefreshCameraDevices={onRefreshCameraDevices}
        onToggleCameraEnabled={() => setCameraEnabled((v) => !v)}
        onChangeTotalStrips={onChangeTotalStrips}
        onChangeLayout={onChangeLayout}
        onChangeFilter={onChangeFilter}
        onChangeFrame={onChangeFrame}
        onChangeTimer={onChangeTimer}
        onChangeCaption={onChangeCaption}
        onChangeIncludeDate={onChangeIncludeDate}
        onUploadCustomOverlay={onUploadCustomOverlay}
        onClearCustomOverlay={onClearCustomOverlay}
        onTriggerUpload={triggerUploadDialog}
        onRequestRetakeSlot={onRequestRetakeSlot}
        onOpenReview={onOpenReview}
      />
    </section>
  );
};
