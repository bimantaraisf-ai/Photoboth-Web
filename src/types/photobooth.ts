export type LayoutCategory = 'strip' | '4r' | 'pocket';

export type LayoutId =
  | 'strip-2'
  | 'strip-3'
  | 'strip-4'
  | '4r-4grid'
  | '4r-2stack'
  | '4r-1full'
  | 'pocket-1';

export type FilterId =
  | 'normal'
  | 'bw'
  | 'sepia'
  | 'vintage'
  | 'cool'
  | 'soft';

export type FrameCategory = 'solid' | 'floral' | 'abstract' | 'custom';

export type FrameId =
  | 'solid-white'
  | 'solid-black'
  | 'solid-cream'
  | 'solid-pink'
  | 'solid-sky'
  | 'floral-daisy'
  | 'floral-sakura'
  | 'floral-botanical'
  | 'abstract-organic'
  | 'abstract-aura'
  | 'abstract-terrazzo'
  | 'custom-png';

export type TimerSeconds = 0 | 3 | 5;

export type Print4RMode = 'duplicate' | 'pair';

export type ImgBBExpirationSeconds = 900 | 3600 | 86400;

export type ThemeAccentId = 'gold' | 'pastel' | 'neon' | 'minimal';

export type CaptureMode = 'auto' | 'manual';

export type CameraDeviceKind = 'front' | 'back' | 'external';

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
  kind: CameraDeviceKind;
}

export interface SlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
}

export interface LayoutSpec {
  id: LayoutId;
  category: LayoutCategory;
  name: string;
  shortLabel: string;
  sizeLabel: string;
  width: number;
  height: number;
  slotCount: number;
  slots: SlotRect[];
  footerY: number;
  footerHeight: number;
}

export interface FilterSpec {
  id: FilterId;
  name: string;
  cssFilter: string;
  swatchGradient: string;
}

export interface FrameSpec {
  id: FrameId;
  category: FrameCategory;
  name: string;
  baseColor: string;
  accentColor: string;
}

export interface CapturedSlotPhoto {
  id: string;
  dataUrl: string;
  mirrored: boolean;
  filterId: FilterId;
  exposureEv?: number; // Software exposure compensation EV (-2..+2) baked on render if used
  source: 'camera' | 'upload';
  capturedAt: number;
}

export interface RenderedStrip {
  id: string;
  stripIndex: number; // 1-based index within the session
  layoutId: LayoutId;
  frameId: FrameId;
  filterId: FilterId;
  caption: string;
  includeDate: boolean;
  dateText: string;
  width: number;
  height: number;
  dataUrl: string;
  createdAt: number;
}

export type GifAnimationSpeed = 'normal' | 'fast' | 'boomerang';

export interface RenderedGif {
  id: string;
  stripIndex: number;
  width: number;
  height: number;
  dataUrl: string;
  createdAt: number;
}

export interface BackupSessionRecord {
  id: string;
  createdAt: number;
  layoutId: LayoutId;
  layoutName: string;
  frameId: FrameId;
  caption: string;
  stripCount: number;
  strips: Array<{
    id: string;
    stripIndex: number;
    width: number;
    height: number;
    dataUrl: string;
    createdAt: number;
  }>;
  gifs?: Array<{
    id: string;
    stripIndex: number;
    width: number;
    height: number;
    dataUrl: string;
    createdAt: number;
  }>;
}

export interface OperatorSettings {
  imgbbApiKey: string;
  imgbbExpiration: ImgBBExpirationSeconds;
  publicAppUrl: string;
  autoDownloadToDevice: boolean;
  studioDefaultCaption: string;
  // Event Branding & Theme
  eventName?: string;
  eventTitle: string;
  eventSubtitle: string;
  eventDate: string;
  eventLogoDataUrl: string | null;
  attractBackgroundDataUrl: string | null;
  cameraScreenWallpaperDataUrl: string | null;
  themeAccent: ThemeAccentId;
  attractScreenEnabled: boolean;
  syncEventCaptionToStrip: boolean;
  // External DSLR / Camera Device Selection
  preferredCameraDeviceId: string;
  // Auto-GIF Settings
  autoGifEnabled: boolean;
  gifSpeed: GifAnimationSpeed;
  // Operator Security PIN
  operatorPin: string;
  // Sound Effects (DSLR Shutter & Countdown Beeps)
  soundEffectsEnabled: boolean;
  // Capture Mode (auto vs manual)
  captureMode: CaptureMode;
}

export interface UploadedStripResult {
  stripIndex: number;
  url: string;
  deleteUrl?: string;
}

export interface UploadedGifResult {
  stripIndex: number;
  url: string;
  deleteUrl?: string;
}

export interface GalleryPayload {
  u: string[]; // strip image URLs
  g?: string[]; // animated GIF URLs
  t?: string; // caption/title
  d?: string; // date string
}
