import type { CaptureMode, GifAnimationSpeed, OperatorSettings, ThemeAccentId } from '../types/photobooth';

const STORAGE_KEY = 'lensabooth_operator_settings_v2';
const LEGACY_STORAGE_KEY = 'lensabooth_operator_settings_v1';

const VALID_THEMES: ThemeAccentId[] = ['gold', 'pastel', 'neon', 'minimal'];
const VALID_GIF_SPEEDS: GifAnimationSpeed[] = ['normal', 'fast', 'boomerang'];

/**
 * Always resolves the current live origin + pathname dynamically—never hardcoded.
 */
export function getDefaultPublicAppUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}`;
}

export function getDefaultOperatorSettings(): OperatorSettings {
  return {
    imgbbApiKey: '',
    imgbbExpiration: 3600, // 1 jam default
    publicAppUrl: getDefaultPublicAppUrl(),
    autoDownloadToDevice: false,
    studioDefaultCaption: 'LensaBooth Studio',
    eventTitle: 'LensaBooth Studio',
    eventSubtitle: '',
    eventDate: 'Minggu, 24 Nov 2026',
    eventLogoDataUrl: null,
    attractBackgroundDataUrl: null,
    cameraScreenWallpaperDataUrl: null,
    themeAccent: 'gold',
    attractScreenEnabled: false,
    syncEventCaptionToStrip: true,
    preferredCameraDeviceId: '',
    autoGifEnabled: true,
    gifSpeed: 'normal',
    operatorPin: '',
    soundEffectsEnabled: true,
    captureMode: 'auto',
  };
}

export function loadOperatorSettings(): OperatorSettings {
  const defaults = getDefaultOperatorSettings();
  if (typeof window === 'undefined') return defaults;

  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return defaults;

    const parsed = JSON.parse(raw) as Partial<OperatorSettings>;
    const validExpiration =
      parsed.imgbbExpiration === 900 ||
      parsed.imgbbExpiration === 3600 ||
      parsed.imgbbExpiration === 86400
        ? parsed.imgbbExpiration
        : defaults.imgbbExpiration;

    const validTheme: ThemeAccentId =
      typeof parsed.themeAccent === 'string' &&
      VALID_THEMES.includes(parsed.themeAccent as ThemeAccentId)
        ? (parsed.themeAccent as ThemeAccentId)
        : defaults.themeAccent;

    const validGifSpeed: GifAnimationSpeed =
      typeof parsed.gifSpeed === 'string' &&
      VALID_GIF_SPEEDS.includes(parsed.gifSpeed as GifAnimationSpeed)
        ? (parsed.gifSpeed as GifAnimationSpeed)
        : defaults.gifSpeed;

    const eventTitle =
      typeof parsed.eventTitle === 'string' && parsed.eventTitle.trim().length > 0
        ? parsed.eventTitle
        : typeof parsed.studioDefaultCaption === 'string' &&
            parsed.studioDefaultCaption.trim().length > 0
          ? parsed.studioDefaultCaption
          : defaults.eventTitle;

    return {
      imgbbApiKey: typeof parsed.imgbbApiKey === 'string' ? parsed.imgbbApiKey : '',
      imgbbExpiration: validExpiration,
      publicAppUrl:
        typeof parsed.publicAppUrl === 'string' && parsed.publicAppUrl.trim().length > 0
          ? parsed.publicAppUrl.trim()
          : defaults.publicAppUrl,
      autoDownloadToDevice: Boolean(parsed.autoDownloadToDevice),
      studioDefaultCaption:
        typeof parsed.studioDefaultCaption === 'string'
          ? parsed.studioDefaultCaption
          : eventTitle,
      eventTitle,
      eventSubtitle:
        typeof parsed.eventSubtitle === 'string' ? parsed.eventSubtitle : '',
      eventDate:
        typeof parsed.eventDate === 'string' ? parsed.eventDate : defaults.eventDate,
      eventLogoDataUrl:
        typeof parsed.eventLogoDataUrl === 'string' &&
        parsed.eventLogoDataUrl.startsWith('data:image/')
          ? parsed.eventLogoDataUrl
          : null,
      attractBackgroundDataUrl:
        typeof parsed.attractBackgroundDataUrl === 'string' &&
        parsed.attractBackgroundDataUrl.startsWith('data:image/')
          ? parsed.attractBackgroundDataUrl
          : null,
      cameraScreenWallpaperDataUrl:
        typeof parsed.cameraScreenWallpaperDataUrl === 'string' &&
        parsed.cameraScreenWallpaperDataUrl.startsWith('data:image/')
          ? parsed.cameraScreenWallpaperDataUrl
          : null,
      themeAccent: validTheme,
      attractScreenEnabled: Boolean(parsed.attractScreenEnabled),
      syncEventCaptionToStrip:
        typeof parsed.syncEventCaptionToStrip === 'boolean'
          ? parsed.syncEventCaptionToStrip
          : true,
      preferredCameraDeviceId:
        typeof parsed.preferredCameraDeviceId === 'string'
          ? parsed.preferredCameraDeviceId
          : '',
      autoGifEnabled:
        typeof parsed.autoGifEnabled === 'boolean'
          ? parsed.autoGifEnabled
          : defaults.autoGifEnabled,
      gifSpeed: validGifSpeed,
      operatorPin: typeof parsed.operatorPin === 'string' ? parsed.operatorPin : '',
      soundEffectsEnabled:
        typeof parsed.soundEffectsEnabled === 'boolean'
          ? parsed.soundEffectsEnabled
          : defaults.soundEffectsEnabled,
      captureMode:
        parsed.captureMode === 'manual' ? 'manual' : defaults.captureMode,
    };
  } catch {
    return defaults;
  }
}

export function saveOperatorSettings(settings: OperatorSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // If large wallpapers exceeded localStorage quota, retry without heavy wallpaper data
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          ...settings,
          cameraScreenWallpaperDataUrl: null,
          attractBackgroundDataUrl: null,
        }),
      );
    } catch {
      try {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            ...settings,
            cameraScreenWallpaperDataUrl: null,
            attractBackgroundDataUrl: null,
            eventLogoDataUrl: null,
          }),
        );
      } catch {
        // Ignore storage quota errors
      }
    }
  }
}

/**
 * Resizes an uploaded event photo/logo cleanly so it looks sharp on Attract Screen
 * while staying compact for localStorage persistence.
 */
export function compressBrandImageToDataUrl(
  file: File,
  maxDimension = 960,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar acara.'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('File gambar tidak valid.'));
      img.onload = () => {
        const scale = Math.min(
          1,
          maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1),
        );
        const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        try {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);

          // Preserve PNG transparency for transparent logos, JPEG for photos
          const isPng = file.type === 'image/png';
          resolve(isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.86));
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Validates operator access PIN. If no PIN is configured (empty), access is unrestricted.
 */
export function verifyOperatorPin(inputPin: string, storedPin: string): boolean {
  if (!storedPin || storedPin.trim() === '') return true;
  return inputPin.trim() === storedPin.trim();
}

/**
 * Resolves the array of slot indices to capture next.
 * In 'manual' mode, only 1 pose target is scheduled at a time so the user/operator can re-trigger per pose.
 * In 'auto' mode, all remaining uncaptured slots are scheduled sequentially.
 */
export function resolveCaptureTargets(
  slots: Array<unknown | null | undefined>,
  totalSlots: number,
  retakeTargetIndex: number | null,
  captureMode: CaptureMode,
): number[] {
  if (retakeTargetIndex !== null) return [retakeTargetIndex];
  const pending: number[] = [];
  for (let i = 0; i < totalSlots; i++) {
    if (!slots[i]) pending.push(i);
  }
  const targets =
    pending.length > 0
      ? pending
      : Array.from({ length: totalSlots }, (_, i) => i);
  return captureMode === 'manual' ? targets.slice(0, 1) : targets;
}

const REMOTE_SHUTTER_KEYS = new Set([
  ' ',
  'Spacebar',
  'Enter',
  'AudioVolumeUp',
  'AudioVolumeDown',
  'VolumeUp',
  'VolumeDown',
  'Camera',
]);

export interface RemoteShutterCheckParams {
  key: string;
  isModalBlocked: boolean;
  isPopoverOpen: boolean;
  isCameraReady: boolean;
  isCapturing: boolean;
  activeTagName?: string;
  isContentEditable?: boolean;
}

/**
 * Pure kiosk security & usability guard for Bluetooth/Keyboard Remote Shutter triggers.
 * Strictly blocks Space/Enter/Volume shutter events whenever PIN modal, Operator Settings,
 * Review modal, Attract screen, or any popover/input control is active.
 */
export function isRemoteShutterAllowed({
  key,
  isModalBlocked,
  isPopoverOpen,
  isCameraReady,
  isCapturing,
  activeTagName,
  isContentEditable,
}: RemoteShutterCheckParams): boolean {
  if (!REMOTE_SHUTTER_KEYS.has(key)) return false;
  if (isModalBlocked || isPopoverOpen || !isCameraReady || isCapturing) return false;
  if (isContentEditable) return false;

  const upperTag = (activeTagName || '').toUpperCase();
  if (
    upperTag === 'INPUT' ||
    upperTag === 'TEXTAREA' ||
    upperTag === 'SELECT' ||
    upperTag === 'BUTTON' ||
    upperTag === 'A'
  ) {
    return false;
  }

  return true;
}
