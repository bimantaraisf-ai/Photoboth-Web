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
  computeVideoCropForViewfinderBox,
  computeViewfinderMaskBox,
  FILTER_SPECS,
  getLayoutSlotAspectRatio,
} from '../utils/layoutMath';
import {
  classifyVideoInputDevice,
  shouldAutoDisableMirror,
} from '../utils/cameraDevices';
import { THEME_ACCENT_SPECS } from '../utils/themeAccents';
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
  const cancelRunRef = useRef<boolean>(false);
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
  const maskImageDataRef = useRef<ImageData | null>(null);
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

  // Compute safe dynamic viewfinder mask box so it never touches Top/Side/Bottom HUD
  const maskBox = useMemo(() => {
    const isMobile = viewportSize.w < 640;
    return computeViewfinderMaskBox(viewportSize.w, viewportSize.h, slotAspect.ratio, {
      top: isMobile ? 104 : 112,
      bottom: isMobile ? 124 : 130,
      left: isMobile ? 20 : 92,
      right: isMobile ? 78 : 104,
    });
  }, [viewportSize, slotAspect.ratio]);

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

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      cancelRunRef.current = true;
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
      VisionEffectsService.getInstance().dispose();
    };
  }, []);

  // Pre-load custom background image into Image element for instant canvas rendering
  useEffect(() => {
    if (customBackgroundDataUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        customBgImageRef.current = img;
      };
      img.src = customBackgroundDataUrl;
    } else {
      customBgImageRef.current = null;
    }
  }, [customBackgroundDataUrl]);

  const handleUploadCustomBackground = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result;
      if (typeof result === 'string') {
        setCustomBackgroundDataUrl(result);
        try {
          localStorage.setItem('snapbooth_custom_bg', result);
        } catch {
          // Ignore storage quota
        }
      }
    };
    reader.readAsDataURL(file);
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
          maskImageDataRef.current = new ImageData(infW, infH);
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
            const success = service.segmentVideoToCanvas(video, timeMs, maskCanvas);
            hasValidMaskRef.current = success;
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
        }
      }

      animFrameIdRef.current = requestAnimationFrame(renderLoop);
    };

    animFrameIdRef.current = requestAnimationFrame(renderLoop);

    return () => {
      isRunning = false;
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

    const sourceElement: CanvasImageSource =
      effectsActive && compositeCanvasRef.current ? compositeCanvasRef.current : video;

    const sourceWidth =
      effectsActive && compositeCanvasRef.current
        ? compositeCanvasRef.current.width
        : video.videoWidth;
    const sourceHeight =
      effectsActive && compositeCanvasRef.current
        ? compositeCanvasRef.current.height
        : video.videoHeight;

    const crop = computeVideoCropForViewfinderBox(
      sourceWidth,
      sourceHeight,
      viewportSize.w,
      viewportSize.h,
      maskBox,
      mirrored,
    );

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(crop.sw));
    canvas.height = Math.max(1, Math.round(crop.sh));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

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
  }, [effectsActive, filterId, maskBox, mirrored, softwareExposureEv, viewportSize.h, viewportSize.w]);

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const runSingleCountdownAndCapture = useCallback(
    async (slotIndex: number, label: string): Promise<boolean> => {
      setActivePoseLabel(label);

      if (timerSeconds > 0) {
        for (let sec = timerSeconds; sec >= 1; sec--) {
          if (cancelRunRef.current) return false;
          setCountdownValue(sec);
          await sleep(1000);
        }
      }

      if (cancelRunRef.current) return false;
      setCountdownValue(null);

      triggerScreenFlash();

      const photo = captureFrameFromVideo();
      if (!photo) return false;

      onCaptureSlot(slotIndex, photo);
      return true;
    },
    [captureFrameFromVideo, onCaptureSlot, timerSeconds, triggerScreenFlash],
  );

  const handleStartCapture = async () => {
    if (!cameraReady || isCapturingSequence) return;

    setActivePopover(null);
    setFocusOverlay(null);
    cancelRunRef.current = false;
    setIsCapturingSequence(true);

    try {
      if (retakeTargetIndex !== null) {
        await runSingleCountdownAndCapture(
          retakeTargetIndex,
          `Retake Pose ${retakeTargetIndex + 1}`,
        );
        return;
      }

      const pendingIndices: number[] = [];
      for (let i = 0; i < layout.slotCount; i++) {
        if (!slots[i]) pendingIndices.push(i);
      }

      const targets =
        pendingIndices.length > 0
          ? pendingIndices
          : Array.from({ length: layout.slotCount }, (_, i) => i);

      for (let idx = 0; idx < targets.length; idx++) {
        if (cancelRunRef.current) break;
        const slotIndex = targets[idx];
        const ok = await runSingleCountdownAndCapture(
          slotIndex,
          `Pose ${slotIndex + 1} dari ${layout.slotCount}`,
        );
        if (!ok || cancelRunRef.current) break;

        if (idx < targets.length - 1) {
          setActivePoseLabel('Siap pose berikutnya...');
          await sleep(850);
        }
      }
    } finally {
      setIsCapturingSequence(false);
      setCountdownValue(null);
      setActivePoseLabel(null);
    }
  };

  const handleStopCapture = () => {
    cancelRunRef.current = true;
    setIsCapturingSequence(false);
    setCountdownValue(null);
    setActivePoseLabel(null);
  };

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
  const placeSliderOnLeft = focusOverlay ? focusOverlay.x > viewportSize.w - 140 : false;
  const latestCapturedSlot = [...slots].reverse().find(Boolean) ?? null;
  const brandTitle = settings.eventTitle.trim() || 'LensaBooth';

  return (
    <section
      ref={stageRef}
      aria-label="Kamera Photobooth Fullscreen"
      data-testid="fullscreen-camera-stage"
      className="relative h-dvh w-screen overflow-hidden bg-[#F7F8FA] text-zinc-900 select-none"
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

      {/* 1. FULL-VIEWPORT LIVE CAMERA VIDEO LAYER (with tap-to-focus) */}
      <div
        onClick={handleStageTap}
        data-testid="camera-tap-surface"
        className="absolute inset-0 z-0 cursor-crosshair"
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
          <div
            className="w-full h-full bg-[#F3F4F6]"
            aria-hidden="true"
          />
        )}
      </div>

      {/* 2. DYNAMIC ASPECT-RATIO VIEWFINDER MASK (100% matching 1 strip slot ratio) */}
      <div
        aria-hidden="true"
        data-testid="viewfinder-crop-frame"
        data-layout-id={layoutId}
        data-aspect-ratio={slotAspect.ratio.toFixed(3)}
        style={{
          left: `${maskBox.x}px`,
          top: `${maskBox.y}px`,
          width: `${maskBox.width}px`,
          height: `${maskBox.height}px`,
          boxShadow: '0 0 0 9999px rgba(247, 248, 250, 0.72)',
        }}
        className="absolute z-10 pointer-events-none rounded-2xl transition-[left,top,width,height] duration-200 ease-out"
      >
        {/* Subtle hairline outline */}
        <div className="absolute inset-0 rounded-2xl border border-zinc-400/35" />

        {/* Subtle rule-of-thirds composition hairlines */}
        <div className="absolute inset-y-0 left-1/3 w-px bg-zinc-900/10" />
        <div className="absolute inset-y-0 left-2/3 w-px bg-zinc-900/10" />
        <div className="absolute inset-x-0 top-1/3 h-px bg-zinc-900/10" />
        <div className="absolute inset-x-0 top-2/3 h-px bg-zinc-900/10" />

        {/* Precision corner brackets in theme accent color */}
        <span
          className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-[2.5px] border-l-[2.5px] rounded-tl-xl"
          style={{ borderColor: accent.bracketColor }}
        />
        <span
          className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-[2.5px] border-r-[2.5px] rounded-tr-xl"
          style={{ borderColor: accent.bracketColor }}
        />
        <span
          className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-[2.5px] border-l-[2.5px] rounded-bl-xl"
          style={{ borderColor: accent.bracketColor }}
        />
        <span
          className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-[2.5px] border-r-[2.5px] rounded-br-xl"
          style={{ borderColor: accent.bracketColor }}
        />

        {/* Subtle area print framing label above crop frame - safe from top bar collision */}
        <div className="absolute -top-7 inset-x-0 flex items-center justify-between text-[11px] text-zinc-600 font-medium px-1 tabular-nums">
          <span className="truncate">
            Area Cetak · {layout.name} ({slotAspect.ratioLabel})
          </span>
          {Math.abs(exposureValue) >= 0.05 && (
            <span className="font-mono text-zinc-900 font-semibold shrink-0 ml-2">
              EV {exposureValue > 0 ? `+${exposureValue.toFixed(1)}` : exposureValue.toFixed(1)}
            </span>
          )}
        </div>
      </div>

      {/* Camera unavailable / disabled centered frosted glass prompt inside viewfinder */}
      {(!cameraEnabled || cameraError) && (
        <div
          style={{
            left: `${maskBox.x}px`,
            top: `${maskBox.y}px`,
            width: `${maskBox.width}px`,
            height: `${maskBox.height}px`,
          }}
          className="absolute z-20 flex items-center justify-center p-4 pointer-events-none"
        >
          <div className="pointer-events-auto max-w-xs w-full backdrop-blur-md bg-white/95 border border-zinc-200/90 rounded-2xl p-5 text-center shadow-lg flex flex-col items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-zinc-100 border border-zinc-200 flex items-center justify-center">
              <CameraOff className="w-5 h-5 text-zinc-600" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">
                {cameraEnabled ? 'Kamera Tidak Tersedia' : 'Kamera Dimatikan'}
              </h2>
              <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                {cameraError ??
                  'Nyalakan kamera atau unggah foto langsung dari galeri perangkat.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 w-full">
              <button
                type="button"
                onClick={() => triggerUploadDialog(retakeTargetIndex ?? undefined)}
                className={`min-h-[44px] px-4 rounded-xl ${accent.buttonBg} ${accent.buttonText} text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap`}
              >
                <ImagePlus className="w-4 h-4" />
                <span>Upload Foto</span>
              </button>
              <button
                type="button"
                onClick={() => setCameraEnabled(true)}
                className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 text-zinc-800 text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                <span>Aktifkan</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. TAP-TO-FOCUS RETICLE & VERTICAL SUN EXPOSURE SLIDER (auto-hides after 3s) */}
      {focusOverlay && (
        <div
          key={focusOverlay.key}
          data-testid="tap-focus-overlay"
          style={{
            left: `${focusOverlay.x}px`,
            top: `${focusOverlay.y}px`,
          }}
          onClick={(e) => e.stopPropagation()}
          className="absolute z-25 pointer-events-auto animate-focus-reticle"
        >
          {/* Focus Square / Circle Reticle */}
          <div
            className="w-20 h-20 rounded-2xl border-2 relative flex items-center justify-center pointer-events-none shadow-[0_0_24px_rgba(0,0,0,0.18)]"
            style={{ borderColor: accent.focusReticle }}
          >
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: accent.focusReticle }}
            />
          </div>

          {/* Vertical Sun Exposure Control beside Reticle */}
          <div
            data-testid="exposure-slider-panel"
            className={`absolute top-1/2 -translate-y-1/2 ${
              placeSliderOnLeft ? '-left-14' : '-right-14'
            } backdrop-blur-md bg-white/95 border border-zinc-200 rounded-2xl py-2.5 px-2 flex flex-col items-center gap-2 shadow-lg`}
          >
            <button
              type="button"
              onClick={() => applyExposureCompensation(0)}
              aria-label="Reset Kecerahan Exposure ke 0"
              title="Reset Exposure (0 EV)"
              className="w-7 h-7 rounded-lg hover:bg-zinc-100 flex items-center justify-center transition"
              style={{ color: accent.sliderAccent }}
            >
              <Sun className="w-4 h-4" />
            </button>

            <div className="h-28 w-7 flex items-center justify-center">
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
                className="w-28 h-2 -rotate-90 cursor-pointer"
              />
            </div>

            <span className="text-[10px] font-mono text-zinc-600 font-semibold tabular-nums">
              {exposureValue > 0 ? `+${exposureValue.toFixed(1)}` : exposureValue.toFixed(1)}
            </span>
          </div>
        </div>
      )}

      {/* 4. BIG CENTER COUNTDOWN OVERLAY */}
      {(countdownValue !== null || activePoseLabel) && (
        <div
          aria-live="assertive"
          className="absolute inset-0 z-25 flex flex-col items-center justify-center bg-white/20 pointer-events-none select-none"
        >
          {activePoseLabel && (
            <p className="text-sm sm:text-base font-semibold tracking-wide text-zinc-900 backdrop-blur-md bg-white/95 border border-zinc-200 px-4 py-1.5 rounded-xl mb-3 shadow-md">
              {activePoseLabel}
            </p>
          )}
          {countdownValue !== null && (
            <div
              key={countdownValue}
              className="font-mono font-bold text-zinc-900 text-[7.5rem] sm:text-[9.5rem] leading-none tabular-nums drop-shadow-[0_4px_16px_rgba(0,0,0,0.18)] animate-countdown-pop"
            >
              {countdownValue}
            </div>
          )}
        </div>
      )}

      {/* Retake target helper banner */}
      {retakeTargetIndex !== null && !isCapturingSequence && (
        <div className="absolute top-[74px] inset-x-4 z-25 flex justify-center pointer-events-none">
          <div className="pointer-events-auto backdrop-blur-md bg-white/95 border border-rose-300 text-zinc-800 text-xs font-medium px-3.5 py-2 rounded-xl flex items-center gap-3 shadow-md">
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

      {/* 5. TOP FLOATING FROSTED GLASS BAR */}
      <header className="absolute top-3 inset-x-3 sm:top-4 sm:inset-x-5 z-20 pointer-events-none">
        <div className="pointer-events-auto backdrop-blur-md bg-white/92 border border-zinc-200/90 text-zinc-900 rounded-2xl px-2.5 sm:px-4 h-[58px] flex items-center justify-between gap-2 sm:gap-4 shadow-sm">
          {/* Left: Event Branding (Logo + Event Title) */}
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
            className="flex items-center gap-2.5 min-w-0 text-left group"
          >
            {settings.eventLogoDataUrl && (
              <img
                src={settings.eventLogoDataUrl}
                alt={`Logo ${brandTitle}`}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-xl object-cover border border-zinc-200 shrink-0"
              />
            )}
            <div className="min-w-0">
              <p
                data-testid="topbar-event-title"
                className="font-serif text-sm sm:text-base font-semibold tracking-tight text-zinc-900 truncate max-w-[140px] sm:max-w-[260px]"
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

          {/* Center: Clean Strip & Pose Progress Status */}
          <div className="hidden sm:flex items-center gap-2 text-xs text-zinc-600 tabular-nums whitespace-nowrap shrink-0">
            <span className="font-semibold text-zinc-900" data-testid="strip-progress-label">
              Strip {currentStripNumber}/{totalStrips}
            </span>
            <span aria-hidden="true" className="text-zinc-300">
              ·
            </span>
            <span className="text-zinc-600">
              {filledCount}/{layout.slotCount} Pose
            </span>
            <span aria-hidden="true" className="text-zinc-300 hidden lg:inline">
              ·
            </span>
            <span className="text-zinc-500 hidden lg:inline">{filterSpec.name}</span>
          </div>

          {/* Right: Quick Camera / Flip / Mirror / Operator Gear Icon Controls */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* Mobile compact strip indicator */}
            <span
              className="sm:hidden text-[11px] font-semibold text-zinc-900 tabular-nums mr-1 whitespace-nowrap"
              data-testid="strip-progress-mobile"
            >
              {currentStripNumber}/{totalStrips}
            </span>

            <button
              type="button"
              onClick={() => togglePopover('camera')}
              aria-label="Pilih Sumber Kamera atau DSLR"
              aria-expanded={activePopover === 'camera'}
              title={selectedDeviceInfo ? selectedDeviceInfo.label : 'Sumber Kamera (HP / DSLR)'}
              className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-medium transition ${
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
              className={`min-w-[44px] min-h-[44px] px-2 rounded-xl border flex items-center justify-center gap-1 text-xs font-medium transition ${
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
              className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-100 hover:bg-zinc-200/80 border border-zinc-200/80 text-zinc-800 flex items-center justify-center transition"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setMirrored((m) => !m)}
              aria-label={mirrored ? 'Matikan Mirror' : 'Aktifkan Mirror'}
              aria-pressed={mirrored}
              title={mirrored ? 'Mirror Aktif' : 'Mirror Mati'}
              className={`min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center transition ${
                mirrored
                  ? accent.activeGlass
                  : 'bg-zinc-100 hover:bg-zinc-200/80 border-zinc-200/80 text-zinc-800'
              }`}
            >
              <FlipHorizontal2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setActivePopover(null);
                onOpenOperatorSettings();
              }}
              aria-label="Buka Pengaturan Operator"
              title="Pengaturan Operator"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-100 hover:bg-zinc-200/80 border border-zinc-200/80 text-zinc-800 flex items-center justify-center transition"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* 6. SIDE FLOATING FROSTED GLASS TOOL RAIL (Layout, Frame, Timer, Filter) */}
      <aside
        aria-label="Kontrol Cepat Kamera"
        className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-20"
      >
        <div className="backdrop-blur-md bg-white/92 border border-zinc-200/90 text-zinc-800 rounded-2xl p-1.5 flex flex-col gap-1.5 shadow-sm">
          <button
            type="button"
            onClick={() => togglePopover('layout')}
            aria-label="Pilih Layout Strip"
            aria-expanded={activePopover === 'layout'}
            className={`w-[54px] min-h-[54px] rounded-xl border flex flex-col items-center justify-center gap-1 transition ${
              activePopover === 'layout'
                ? accent.activeGlass
                : 'bg-zinc-50 hover:bg-zinc-100 border-transparent text-zinc-700'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            <span className="text-[10px] font-medium leading-none">Layout</span>
          </button>

          <button
            type="button"
            onClick={() => togglePopover('frame')}
            aria-label="Pilih Template Frame"
            aria-expanded={activePopover === 'frame'}
            className={`w-[54px] min-h-[54px] rounded-xl border flex flex-col items-center justify-center gap-1 transition ${
              activePopover === 'frame'
                ? accent.activeGlass
                : 'bg-zinc-50 hover:bg-zinc-100 border-transparent text-zinc-700'
            }`}
          >
            <Frame className="w-4 h-4" />
            <span className="text-[10px] font-medium leading-none">Frame</span>
          </button>

          <button
            type="button"
            onClick={() => togglePopover('timer')}
            aria-label="Pilih Timer Hitung Mundur"
            aria-expanded={activePopover === 'timer'}
            className={`w-[54px] min-h-[54px] rounded-xl border flex flex-col items-center justify-center gap-1 transition ${
              activePopover === 'timer'
                ? accent.activeGlass
                : 'bg-zinc-50 hover:bg-zinc-100 border-transparent text-zinc-700'
            }`}
          >
            <Timer className="w-4 h-4" />
            <span className="text-[10px] font-mono font-semibold leading-none tabular-nums">
              {timerSeconds === 0 ? 'Off' : `${timerSeconds}d`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => togglePopover('filter')}
            aria-label="Pilih Filter Warna"
            aria-expanded={activePopover === 'filter'}
            className={`w-[54px] min-h-[54px] rounded-xl border flex flex-col items-center justify-center gap-1 transition ${
              activePopover === 'filter' || filterId !== 'normal'
                ? accent.activeGlass
                : 'bg-zinc-50 hover:bg-zinc-100 border-transparent text-zinc-700'
            }`}
          >
            <Contrast className="w-4 h-4" />
            <span className="text-[10px] font-medium leading-none">Filter</span>
          </button>

          <button
            type="button"
            onClick={() => togglePopover('background')}
            aria-label="Pilih Latar Belakang Virtual"
            aria-expanded={activePopover === 'background'}
            className={`w-[54px] min-h-[54px] rounded-xl border flex flex-col items-center justify-center gap-1 transition ${
              activePopover === 'background' || selectedBackground !== 'none'
                ? accent.activeGlass
                : 'bg-zinc-50 hover:bg-zinc-100 border-transparent text-zinc-700'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span className="text-[10px] font-medium leading-none">BG AI</span>
          </button>

          <button
            type="button"
            onClick={() => togglePopover('ar-effect')}
            aria-label="Pilih Aksesoris Wajah AR"
            aria-expanded={activePopover === 'ar-effect'}
            className={`w-[54px] min-h-[54px] rounded-xl border flex flex-col items-center justify-center gap-1 transition ${
              activePopover === 'ar-effect' || selectedArEffect !== 'none'
                ? accent.activeGlass
                : 'bg-zinc-50 hover:bg-zinc-100 border-transparent text-zinc-700'
            }`}
          >
            <Smile className="w-4 h-4" />
            <span className="text-[10px] font-medium leading-none">AR</span>
          </button>
        </div>
      </aside>

      {/* 7. BOTTOM FLOATING FROSTED GLASS DOCK (Strip Count Left — Big Shutter Center — Gallery/Upload Right) */}
      <footer className="absolute bottom-3 inset-x-3 sm:bottom-5 sm:inset-x-6 z-20 pointer-events-none flex justify-center">
        <div className="pointer-events-auto w-full max-w-xl backdrop-blur-md bg-white/92 border border-zinc-200/90 text-zinc-900 rounded-2xl px-3 sm:px-5 py-2.5 flex items-center justify-between gap-3 shadow-md">
          {/* Left: Session Strip Count Selector */}
          <button
            type="button"
            onClick={() => togglePopover('strips')}
            aria-label="Pilih Jumlah Strip Sesi"
            aria-expanded={activePopover === 'strips'}
            className={`min-h-[52px] min-w-[96px] sm:min-w-[122px] px-3 rounded-xl border flex items-center justify-center gap-2 transition whitespace-nowrap ${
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
          <div className="flex items-center justify-center gap-2.5">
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
                className={`group relative w-[68px] h-[68px] sm:w-[74px] sm:h-[74px] rounded-full border-[3px] ${accent.shutterOuterRing} bg-zinc-100 disabled:border-zinc-300 disabled:cursor-not-allowed flex items-center justify-center shadow-lg active:scale-95 transition shrink-0`}
              >
                <span
                  className={`w-[54px] h-[54px] sm:w-[58px] sm:h-[58px] rounded-full ${accent.shutterCore} group-hover:scale-[0.96] group-disabled:bg-zinc-200 transition-transform`}
                />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopCapture}
                aria-label="Hentikan Hitung Mundur"
                className="w-[68px] h-[68px] sm:w-[74px] sm:h-[74px] rounded-full bg-rose-50 border-[3px] border-rose-500 flex items-center justify-center active:scale-95 transition shrink-0"
              >
                <Square className="w-6 h-6 text-rose-500 fill-rose-500" />
              </button>
            )}

            {isStripFull && !isCapturingSequence && (
              <button
                type="button"
                onClick={onOpenReview}
                aria-label={`Preview Strip ${currentStripNumber}`}
                className={`min-h-[46px] px-3.5 rounded-xl ${accent.buttonBg} ${accent.buttonText} text-xs font-bold flex items-center gap-1.5 shadow-sm active:scale-95 transition whitespace-nowrap`}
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
            className={`min-h-[52px] min-w-[96px] sm:min-w-[122px] px-3 rounded-xl border flex items-center justify-center gap-2 transition whitespace-nowrap ${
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
