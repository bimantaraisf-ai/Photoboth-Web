import type {
  FilterId,
  FilterSpec,
  FrameId,
  FrameSpec,
  LayoutId,
  LayoutSpec,
  Print4RMode,
} from '../types/photobooth';

/**
 * Exact 300 DPI print layout specifications.
 * - Strip 2x6 in: 600 x 1800 px
 * - 4R 4x6 in: 1200 x 1800 px
 * - Pocket 3x4 in: 900 x 1200 px
 */
export const LAYOUT_SPECS: Record<LayoutId, LayoutSpec> = {
  'strip-2': {
    id: 'strip-2',
    category: 'strip',
    name: 'Strip 2 Pose',
    shortLabel: '2 Pose',
    sizeLabel: '2×6" · 600×1800',
    width: 600,
    height: 1800,
    slotCount: 2,
    slots: [
      { x: 48, y: 64, w: 504, h: 684, radius: 14 },
      { x: 48, y: 786, w: 504, h: 684, radius: 14 },
    ],
    footerY: 1490,
    footerHeight: 280,
  },
  'strip-3': {
    id: 'strip-3',
    category: 'strip',
    name: 'Strip 3 Pose',
    shortLabel: '3 Pose',
    sizeLabel: '2×6" · 600×1800',
    width: 600,
    height: 1800,
    slotCount: 3,
    slots: [
      { x: 44, y: 56, w: 512, h: 384, radius: 12 },
      { x: 44, y: 476, w: 512, h: 384, radius: 12 },
      { x: 44, y: 896, w: 512, h: 384, radius: 12 },
    ],
    footerY: 1316,
    footerHeight: 448,
  },
  'strip-4': {
    id: 'strip-4',
    category: 'strip',
    name: 'Strip 4 Pose',
    shortLabel: '4 Pose',
    sizeLabel: '2×6" · 600×1800',
    width: 600,
    height: 1800,
    slotCount: 4,
    slots: [
      { x: 44, y: 48, w: 512, h: 344, radius: 10 },
      { x: 44, y: 416, w: 512, h: 344, radius: 10 },
      { x: 44, y: 784, w: 512, h: 344, radius: 10 },
      { x: 44, y: 1152, w: 512, h: 344, radius: 10 },
    ],
    footerY: 1516,
    footerHeight: 254,
  },
  '4r-4grid': {
    id: '4r-4grid',
    category: '4r',
    name: '4R Grid 4 Pose',
    shortLabel: '4 Pose (2×2)',
    sizeLabel: '4×6" · 1200×1800',
    width: 1200,
    height: 1800,
    slotCount: 4,
    slots: [
      { x: 64, y: 68, w: 518, h: 688, radius: 16 },
      { x: 618, y: 68, w: 518, h: 688, radius: 16 },
      { x: 64, y: 792, w: 518, h: 688, radius: 16 },
      { x: 618, y: 792, w: 518, h: 688, radius: 16 },
    ],
    footerY: 1506,
    footerHeight: 264,
  },
  '4r-2stack': {
    id: '4r-2stack',
    category: '4r',
    name: '4R Stacked 2 Pose',
    shortLabel: '2 Pose Stacked',
    sizeLabel: '4×6" · 1200×1800',
    width: 1200,
    height: 1800,
    slotCount: 2,
    slots: [
      { x: 68, y: 68, w: 1064, h: 690, radius: 18 },
      { x: 68, y: 796, w: 1064, h: 690, radius: 18 },
    ],
    footerY: 1510,
    footerHeight: 260,
  },
  '4r-1full': {
    id: '4r-1full',
    category: '4r',
    name: '4R 1 Pose Penuh',
    shortLabel: '1 Pose Penuh',
    sizeLabel: '4×6" · 1200×1800',
    width: 1200,
    height: 1800,
    slotCount: 1,
    slots: [{ x: 68, y: 68, w: 1064, h: 1418, radius: 18 }],
    footerY: 1510,
    footerHeight: 260,
  },
  'pocket-1': {
    id: 'pocket-1',
    category: 'pocket',
    name: 'Pocket 1 Pose',
    shortLabel: '1 Pose Polaroid',
    sizeLabel: '3×4" · 900×1200',
    width: 900,
    height: 1200,
    slotCount: 1,
    slots: [{ x: 64, y: 64, w: 772, h: 874, radius: 16 }],
    footerY: 954,
    footerHeight: 220,
  },
};

export const LAYOUT_LIST: LayoutSpec[] = Object.values(LAYOUT_SPECS);

export const FILTER_SPECS: Record<FilterId, FilterSpec> = {
  normal: {
    id: 'normal',
    name: 'Normal',
    cssFilter: 'none',
    swatchGradient: 'linear-gradient(135deg, #f4f4f5 0%, #d4d4d8 100%)',
  },
  bw: {
    id: 'bw',
    name: 'B&W',
    cssFilter: 'grayscale(100%) contrast(1.14) brightness(1.03)',
    swatchGradient: 'linear-gradient(135deg, #18181b 0%, #a1a1aa 100%)',
  },
  sepia: {
    id: 'sepia',
    name: 'Sepia',
    cssFilter: 'sepia(82%) contrast(1.06) brightness(1.02)',
    swatchGradient: 'linear-gradient(135deg, #78350f 0%, #e7cfa8 100%)',
  },
  vintage: {
    id: 'vintage',
    name: 'Vintage Warm',
    cssFilter: 'sepia(34%) saturate(1.2) contrast(1.06) brightness(1.03) hue-rotate(-8deg)',
    swatchGradient: 'linear-gradient(135deg, #c2410c 0%, #fde68a 100%)',
  },
  cool: {
    id: 'cool',
    name: 'Cool Tone',
    cssFilter: 'saturate(0.92) contrast(1.08) brightness(1.03) hue-rotate(12deg)',
    swatchGradient: 'linear-gradient(135deg, #0369a1 0%, #bae6fd 100%)',
  },
  soft: {
    id: 'soft',
    name: 'Soft Bright',
    cssFilter: 'brightness(1.12) contrast(0.94) saturate(1.08)',
    swatchGradient: 'linear-gradient(135deg, #fbcfe8 0%, #fef9c3 100%)',
  },
};

export const FILTER_LIST: FilterSpec[] = Object.values(FILTER_SPECS);

export const FRAME_SPECS: Record<FrameId, FrameSpec> = {
  'solid-white': {
    id: 'solid-white',
    category: 'solid',
    name: 'Putih',
    baseColor: '#FFFFFF',
    accentColor: '#18181B',
  },
  'solid-black': {
    id: 'solid-black',
    category: 'solid',
    name: 'Hitam',
    baseColor: '#141416',
    accentColor: '#FAFAFA',
  },
  'solid-cream': {
    id: 'solid-cream',
    category: 'solid',
    name: 'Krem',
    baseColor: '#F5EFE6',
    accentColor: '#4A3F35',
  },
  'solid-pink': {
    id: 'solid-pink',
    category: 'solid',
    name: 'Pink Pastel',
    baseColor: '#FCE4EC',
    accentColor: '#881337',
  },
  'solid-sky': {
    id: 'solid-sky',
    category: 'solid',
    name: 'Biru Langit',
    baseColor: '#E0F2FE',
    accentColor: '#0C4A6E',
  },
  'floral-daisy': {
    id: 'floral-daisy',
    category: 'floral',
    name: 'Daisy Pastel',
    baseColor: '#FEF9E7',
    accentColor: '#854D0E',
  },
  'floral-sakura': {
    id: 'floral-sakura',
    category: 'floral',
    name: 'Sakura Bloom',
    baseColor: '#FFF1F2',
    accentColor: '#9F1239',
  },
  'floral-botanical': {
    id: 'floral-botanical',
    category: 'floral',
    name: 'Botanical Line Art',
    baseColor: '#F2F5F0',
    accentColor: '#2F4838',
  },
  'abstract-organic': {
    id: 'abstract-organic',
    category: 'abstract',
    name: 'Organic Shapes',
    baseColor: '#FAF5EE',
    accentColor: '#7C2D12',
  },
  'abstract-aura': {
    id: 'abstract-aura',
    category: 'abstract',
    name: 'Aura Gradient',
    baseColor: '#1E1B2E',
    accentColor: '#F8FAFC',
  },
  'abstract-terrazzo': {
    id: 'abstract-terrazzo',
    category: 'abstract',
    name: 'Modern Terrazzo',
    baseColor: '#F4F1EA',
    accentColor: '#292524',
  },
  'custom-png': {
    id: 'custom-png',
    category: 'custom',
    name: 'Custom PNG',
    baseColor: '#FFFFFF',
    accentColor: '#18181B',
  },
};

export const FRAME_LIST: FrameSpec[] = Object.values(FRAME_SPECS);

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Pure object-fit: cover source crop calculator.
 * Ensures source image/video fills dstW x dstH without aspect ratio distortion.
 */
export function computeCoverCrop(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): CropRect {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(0, srcW), sh: Math.max(0, srcH) };
  }

  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;

  if (srcAspect > dstAspect) {
    // Source is wider than destination -> crop left & right evenly
    const sw = srcH * dstAspect;
    const sx = (srcW - sw) / 2;
    return { sx, sy: 0, sw, sh: srcH };
  }

  // Source is taller than destination -> crop top & bottom evenly
  const sh = srcW / dstAspect;
  const sy = (srcH - sh) / 2;
  return { sx: 0, sy, sw: srcW, sh };
}

/**
 * Parses a #RRGGBB hex string and computes WCAG relative luminance (0..1).
 */
export function getRelativeLuminance(hex: string): number {
  const clean = hex.replace('#', '').trim();
  const normalized =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;

  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return 1; // fallback light
  }

  const r = parseInt(normalized.slice(0, 2), 16) / 255;
  const g = parseInt(normalized.slice(2, 4), 16) / 255;
  const b = parseInt(normalized.slice(4, 6), 16) / 255;

  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Returns optimal high-contrast text color (dark ink or pure white)
 * for caption/date rendering on a given frame background color.
 */
export function getContrastTextColor(hexBackground: string): {
  primary: string;
  secondary: string;
} {
  const lum = getRelativeLuminance(hexBackground);
  // Threshold ~0.42 ensures WCAG AA contrast on midtones and dark aura backgrounds
  if (lum < 0.42) {
    return {
      primary: '#FAFAFA',
      secondary: 'rgba(250, 250, 250, 0.74)',
    };
  }
  return {
    primary: '#18181B',
    secondary: 'rgba(24, 24, 27, 0.62)',
  };
}

export interface PrintSheetPlanItem {
  sheetIndex: number; // 1-based
  arrangement: 'strip-2up' | '4r-full' | 'pocket-2up';
  slots: Array<{
    stripIndex: number; // 1-based strip number
    dataUrl: string;
  }>;
  label: string;
}

/**
 * Plans how rendered strips are arranged onto 4R (1200x1800 px @ 300 DPI) sheets.
 * - Strip 2x6:
 *    - duplicate: 2 copies of the same strip side-by-side per 4R sheet.
 *    - pair: Strip 1 & Strip 2 side-by-side; if odd count, last strip duplicates onto right half so paper isn't wasted.
 * - 4R 4x6: 1 strip fills 1 full 4R sheet.
 * - Pocket 3x4 (900x1200): rotated 90deg (1200x900) stacked 2-up vertically on 1200x1800 4R sheet (supports duplicate & pair!).
 */
export function buildPrint4RPlan(
  strips: Array<{ stripIndex: number; dataUrl: string }>,
  layoutId: LayoutId,
  mode: Print4RMode,
): PrintSheetPlanItem[] {
  if (strips.length === 0) return [];

  const spec = LAYOUT_SPECS[layoutId];

  if (spec.category === '4r') {
    return strips.map((strip, idx) => ({
      sheetIndex: idx + 1,
      arrangement: '4r-full',
      slots: [strip],
      label: `Lembar 4R #${idx + 1} · Strip ${strip.stripIndex} (Penuh)`,
    }));
  }

  const arrangement = spec.category === 'strip' ? 'strip-2up' : 'pocket-2up';

  if (mode === 'duplicate') {
    return strips.map((strip, idx) => ({
      sheetIndex: idx + 1,
      arrangement,
      slots: [strip, strip],
      label: `Lembar 4R #${idx + 1} · Duplikat Strip ${strip.stripIndex} (2×)`,
    }));
  }

  // Pair mode
  const sheets: PrintSheetPlanItem[] = [];
  for (let i = 0; i < strips.length; i += 2) {
    const first = strips[i];
    const second = strips[i + 1] ?? first;
    const isPairedDistinct = Boolean(strips[i + 1]);
    sheets.push({
      sheetIndex: sheets.length + 1,
      arrangement,
      slots: [first, second],
      label: isPairedDistinct
        ? `Lembar 4R #${sheets.length + 1} · Strip ${first.stripIndex} & Strip ${second.stripIndex}`
        : `Lembar 4R #${sheets.length + 1} · Strip ${first.stripIndex} (2× Pasangan Ganjil)`,
    });
  }

  return sheets;
}

export function formatIndonesianDate(date: Date = new Date()): string {
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ];
  const day = String(date.getDate()).padStart(2, '0');
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Returns exact aspect ratio (width / height) of 1 photo slot for the chosen layout.
 * Used to size the dynamic dimmed viewfinder frame so framing matches 300 DPI print 100%.
 */
export function getLayoutSlotAspectRatio(layoutId: LayoutId): {
  ratio: number;
  slotWidth: number;
  slotHeight: number;
  ratioLabel: string;
} {
  const spec = LAYOUT_SPECS[layoutId];
  const firstSlot = spec.slots[0];
  const ratio = firstSlot.w / firstSlot.h;

  // Express clean human-friendly approximate ratio label
  let ratioLabel = `${Math.round(ratio * 10) / 10}:1`;
  if (Math.abs(ratio - 4 / 3) < 0.04) ratioLabel = '4:3';
  else if (Math.abs(ratio - 3 / 4) < 0.04) ratioLabel = '3:4';
  else if (Math.abs(ratio - 3 / 2) < 0.06) ratioLabel = '3:2';
  else if (Math.abs(ratio - 10 / 9) < 0.05) ratioLabel = '10:9';
  else if (Math.abs(ratio - 8 / 9) < 0.05) ratioLabel = '8:9';

  return {
    ratio,
    slotWidth: firstSlot.w,
    slotHeight: firstSlot.h,
    ratioLabel,
  };
}

export interface ViewfinderSafeInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/**
 * Fits a centered aspect-ratio viewfinder frame strictly inside the safe viewport region
 * so it never collides with floating Top Bar, Side Panel, or Bottom Shutter Bar.
 */
export function computeViewfinderMaskBox(
  viewportW: number,
  viewportH: number,
  slotAspect: number,
  insets: ViewfinderSafeInsets,
): { width: number; height: number; x: number; y: number } {
  const safeW = Math.max(120, viewportW - insets.left - insets.right);
  const safeH = Math.max(120, viewportH - insets.top - insets.bottom);

  let width = safeW;
  let height = width / slotAspect;

  if (height > safeH) {
    height = safeH;
    width = height * slotAspect;
  }

  const roundedW = Math.round(width);
  const roundedH = Math.round(height);
  const x = Math.round(insets.left + (safeW - roundedW) / 2);
  const y = Math.round(insets.top + (safeH - roundedH) / 2);

  return { width: roundedW, height: roundedH, x, y };
}

/**
 * Maps the exact visible rectangle of the dynamic viewfinder box back to raw <video>
 * pixel coordinates when <video> is displayed with `object-fit: cover` inside the viewport.
 * Guarantees 100% WYSIWYG framing between the dimmed viewfinder guide and final 300 DPI print.
 */
export function computeVideoCropForViewfinderBox(
  videoW: number,
  videoH: number,
  viewportW: number,
  viewportH: number,
  box: { x: number; y: number; width: number; height: number },
  mirrored: boolean,
): CropRect {
  if (videoW <= 0 || videoH <= 0 || viewportW <= 0 || viewportH <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(0, videoW), sh: Math.max(0, videoH) };
  }

  const visibleVideo = computeCoverCrop(videoW, videoH, viewportW, viewportH);

  // If the live preview is horizontally mirrored via CSS scaleX(-1),
  // a box shifted horizontally from center corresponds to the mirrored horizontal offset in raw video coordinates.
  const normLeft = mirrored
    ? (viewportW - (box.x + box.width)) / viewportW
    : box.x / viewportW;
  const normTop = box.y / viewportH;
  const normW = box.width / viewportW;
  const normH = box.height / viewportH;

  const sx = Math.max(0, Math.min(videoW - 1, visibleVideo.sx + visibleVideo.sw * normLeft));
  const sy = Math.max(0, Math.min(videoH - 1, visibleVideo.sy + visibleVideo.sh * normTop));
  const sw = Math.max(1, Math.min(videoW - sx, visibleVideo.sw * normW));
  const sh = Math.max(1, Math.min(videoH - sy, visibleVideo.sh * normH));

  return { sx, sy, sw, sh };
}

/**
 * Converts software exposure EV (-2.0 .. +2.0) to a smooth CSS/Canvas brightness multiplier.
 */
export function exposureEvToBrightness(ev: number): number {
  const clampedEv = Math.max(-2, Math.min(2, ev));
  return Math.round((1 + clampedEv * 0.28) * 100) / 100;
}

/**
 * Combines the active Live Filter CSS string with optional software exposure compensation
 * so both live preview and 300 DPI Canvas renders match seamlessly.
 */
export function buildCombinedFilterCss(
  filterId: FilterId,
  softwareExposureEv = 0,
): string {
  const baseFilter = FILTER_SPECS[filterId]?.cssFilter ?? 'none';
  const clampedEv = Math.max(-2, Math.min(2, softwareExposureEv));

  if (Math.abs(clampedEv) < 0.01) {
    return baseFilter;
  }

  const brightness = exposureEvToBrightness(clampedEv);
  const exposureFilter = `brightness(${brightness})`;
  return baseFilter === 'none' ? exposureFilter : `${baseFilter} ${exposureFilter}`;
}

