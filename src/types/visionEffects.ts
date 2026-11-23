export type VirtualBackgroundId =
  | 'none'
  | 'blur'
  | 'curtain-red'
  | 'pastel-blue'
  | 'aesthetic-pink'
  | 'studio-gray'
  | 'custom';

export type FaceArEffectId =
  | 'none'
  | 'sunglasses'
  | 'heart-glasses'
  | 'cat-ears'
  | 'bunny-ears'
  | 'flower-crown'
  | 'blush-sparkles';

export interface BackgroundSpec {
  id: VirtualBackgroundId;
  name: string;
  shortLabel: string;
  description: string;
  category: 'none' | 'blur' | 'color' | 'custom';
  colorHex?: string;
  gradientCss?: string;
}

export interface FaceArEffectSpec {
  id: FaceArEffectId;
  name: string;
  shortLabel: string;
  description: string;
  category: 'none' | 'glasses' | 'ears' | 'crown' | 'beauty';
  previewIcon: string;
}

export type VisionModelLoadingState = 'idle' | 'loading' | 'ready' | 'error';

export const BACKGROUND_SPECS: Record<VirtualBackgroundId, BackgroundSpec> = {
  none: {
    id: 'none',
    name: 'Asli (Tanpa Efek)',
    shortLabel: 'Asli',
    description: 'Latar belakang kamera asli tanpa pemotongan AI',
    category: 'none',
  },
  blur: {
    id: 'blur',
    name: 'Blur / Bokeh Studio',
    shortLabel: 'Blur Bokeh',
    description: 'Efek buram latar belakang lembut ala lensa kamera studio',
    category: 'blur',
    gradientCss: 'radial-gradient(circle, #3f3f46 0%, #18181b 100%)',
  },
  'curtain-red': {
    id: 'curtain-red',
    name: 'Tirai Merah Photobox',
    shortLabel: 'Tirai Merah',
    description: 'Latar tirai beludru merah klasik photobox dengan lipatan kain',
    category: 'color',
    colorHex: '#7f1d1d',
    gradientCss: 'linear-gradient(90deg, #500724 0%, #881337 25%, #9f1239 50%, #881337 75%, #500724 100%)',
  },
  'pastel-blue': {
    id: 'pastel-blue',
    name: 'Biru Pastel Studio',
    shortLabel: 'Biru Pastel',
    description: 'Gradien biru langit studio lembut dan cerah',
    category: 'color',
    colorHex: '#93c5fd',
    gradientCss: 'radial-gradient(circle at 50% 35%, #dbeafe 0%, #93c5fd 60%, #60a5fa 100%)',
  },
  'aesthetic-pink': {
    id: 'aesthetic-pink',
    name: 'Pink Estetik',
    shortLabel: 'Pink Estetik',
    description: 'Nuansa merah muda hangat dan manis',
    category: 'color',
    colorHex: '#f472b6',
    gradientCss: 'radial-gradient(circle at 50% 35%, #fce7f3 0%, #fbcfe8 60%, #f472b6 100%)',
  },
  'studio-gray': {
    id: 'studio-gray',
    name: 'Abu-Abu Seamless',
    shortLabel: 'Abu Studio',
    description: 'Kertas seamless studio profesional netral dan bersih',
    category: 'color',
    colorHex: '#71717a',
    gradientCss: 'radial-gradient(circle at 50% 40%, #e4e4e7 0%, #a1a1aa 60%, #71717a 100%)',
  },
  custom: {
    id: 'custom',
    name: 'Custom Backdrop Acara',
    shortLabel: 'Custom',
    description: 'Unggah gambar backdrop atau poster acara dari perangkat',
    category: 'custom',
  },
};

export const BACKGROUND_LIST: BackgroundSpec[] = Object.values(BACKGROUND_SPECS);

export const FACE_AR_SPECS: Record<FaceArEffectId, FaceArEffectSpec> = {
  none: {
    id: 'none',
    name: 'Tanpa Aksesoris',
    shortLabel: 'Off',
    description: 'Wajah alami tanpa aksesoris AR',
    category: 'none',
    previewIcon: '✕',
  },
  sunglasses: {
    id: 'sunglasses',
    name: 'Kacamata Hitam',
    shortLabel: 'Kacamata Hitam',
    description: 'Kacamata hitam keren dengan bingkai tegas dan kilauan lensa',
    category: 'glasses',
    previewIcon: '🕶️',
  },
  'heart-glasses': {
    id: 'heart-glasses',
    name: 'Kacamata Hati',
    shortLabel: 'Kacamata Hati',
    description: 'Kacamata merah muda bentuk hati estetik dan manis',
    category: 'glasses',
    previewIcon: '💖',
  },
  'cat-ears': {
    id: 'cat-ears',
    name: 'Telinga Kucing',
    shortLabel: 'Telinga Kucing',
    description: 'Telinga kucing imut berbayang pink lembut di dahi',
    category: 'ears',
    previewIcon: '🐱',
  },
  'bunny-ears': {
    id: 'bunny-ears',
    name: 'Telinga Kelinci',
    shortLabel: 'Telinga Kelinci',
    description: 'Telinga kelinci panjang lucu yang mengikuti gerakan kepala',
    category: 'ears',
    previewIcon: '🐰',
  },
  'flower-crown': {
    id: 'flower-crown',
    name: 'Mahkota Bunga (Flower Crown)',
    shortLabel: 'Mahkota Bunga',
    description: 'Rangkaian bunga sakura dan daisy anggun untuk pernikahan/pesta',
    category: 'crown',
    previewIcon: '🌸',
  },
  'blush-sparkles': {
    id: 'blush-sparkles',
    name: 'Cute Blush + Sparkles',
    shortLabel: 'Blush & Sparkles',
    description: 'Pipi merona lembut dengan bintang kilau animasi halus',
    category: 'beauty',
    previewIcon: '✨',
  },
};

export const FACE_AR_LIST: FaceArEffectSpec[] = Object.values(FACE_AR_SPECS);
