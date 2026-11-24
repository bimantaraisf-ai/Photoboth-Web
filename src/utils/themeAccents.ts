import type { ThemeAccentId } from '../types/photobooth';

export interface ThemeAccentSpec {
  id: ThemeAccentId;
  name: string;
  description: string;
  swatchHex: string;
  secondaryHex: string;
  // Tailwind class recipes for consistent 10% accent focus on dark glass HUD
  buttonBg: string;
  buttonText: string;
  activeGlass: string;
  ringAccent: string;
  bracketColor: string;
  shutterOuterRing: string;
  shutterCore: string;
  focusReticle: string;
  sliderAccent: string;
  attractGlow: string;
}

export const THEME_ACCENT_SPECS: Record<ThemeAccentId, ThemeAccentSpec> = {
  gold: {
    id: 'gold',
    name: 'Minimalis Monokrom',
    description: 'Studio putih bersih kontras hitam',
    swatchHex: '#111827',
    secondaryHex: '#F3F4F6',
    buttonBg: 'bg-zinc-900 hover:bg-black',
    buttonText: 'text-white',
    activeGlass: 'bg-zinc-900 text-white border-zinc-900 shadow-sm',
    ringAccent: 'ring-zinc-900/40 border-zinc-900',
    bracketColor: '#111827',
    shutterOuterRing: 'border-zinc-900',
    shutterCore: 'bg-white border-4 border-zinc-900 shadow-md',
    focusReticle: '#111827',
    sliderAccent: '#111827',
    attractGlow: 'from-zinc-100 via-white to-zinc-50',
  },
  minimal: {
    id: 'minimal',
    name: 'Putih Bersih (Clean Light)',
    description: 'Desain studio monokrom tajam',
    swatchHex: '#FFFFFF',
    secondaryHex: '#E5E7EB',
    buttonBg: 'bg-zinc-900 hover:bg-black',
    buttonText: 'text-white',
    activeGlass: 'bg-zinc-900 text-white border-zinc-900 shadow-sm',
    ringAccent: 'ring-zinc-900/40 border-zinc-900',
    bracketColor: '#111827',
    shutterOuterRing: 'border-zinc-900',
    shutterCore: 'bg-white border-4 border-zinc-900 shadow-md',
    focusReticle: '#111827',
    sliderAccent: '#111827',
    attractGlow: 'from-zinc-100 via-white to-zinc-50',
  },
  pastel: {
    id: 'pastel',
    name: 'Soft Rose Light',
    description: 'Nuansa blush minimalis',
    swatchHex: '#F43F5E',
    secondaryHex: '#FFF1F2',
    buttonBg: 'bg-rose-600 hover:bg-rose-700',
    buttonText: 'text-white',
    activeGlass: 'bg-rose-50 text-rose-700 border-rose-300 shadow-sm',
    ringAccent: 'ring-rose-400/40 border-rose-500',
    bracketColor: '#F43F5E',
    shutterOuterRing: 'border-rose-600',
    shutterCore: 'bg-white border-4 border-rose-600 shadow-md',
    focusReticle: '#F43F5E',
    sliderAccent: '#F43F5E',
    attractGlow: 'from-rose-50 via-white to-pink-50',
  },
  neon: {
    id: 'neon',
    name: 'Cobalt Studio Light',
    description: 'Aksen biru modern studio',
    swatchHex: '#2563EB',
    secondaryHex: '#EFF6FF',
    buttonBg: 'bg-blue-600 hover:bg-blue-700',
    buttonText: 'text-white',
    activeGlass: 'bg-blue-50 text-blue-700 border-blue-300 shadow-sm',
    ringAccent: 'ring-blue-400/40 border-blue-500',
    bracketColor: '#2563EB',
    shutterOuterRing: 'border-blue-600',
    shutterCore: 'bg-white border-4 border-blue-600 shadow-md',
    focusReticle: '#2563EB',
    sliderAccent: '#2563EB',
    attractGlow: 'from-blue-50 via-white to-slate-50',
  },
};

export const THEME_ACCENT_LIST: ThemeAccentSpec[] = Object.values(THEME_ACCENT_SPECS);
