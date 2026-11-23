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
    name: 'Emas / Wedding',
    description: 'Hangat & elegan untuk resepsi',
    swatchHex: '#E5C158',
    secondaryHex: '#FFF3C4',
    buttonBg: 'bg-[#E5C158] hover:bg-[#EDD076]',
    buttonText: 'text-zinc-950',
    activeGlass: 'bg-[#E5C158]/25 border-[#E5C158]/70 text-[#FFF4CC]',
    ringAccent: 'ring-[#E5C158]/60 border-[#E5C158]/75',
    bracketColor: '#E5C158',
    shutterOuterRing: 'border-[#F3D77D]',
    shutterCore: 'bg-[#F5E09B]',
    focusReticle: '#F3D77D',
    sliderAccent: '#E5C158',
    attractGlow: 'from-[#E5C158]/22 via-amber-950/20 to-black/75',
  },
  pastel: {
    id: 'pastel',
    name: 'Pastel',
    description: 'Lembut bernuansa blush & rose',
    swatchHex: '#F4A6B8',
    secondaryHex: '#FCE4EC',
    buttonBg: 'bg-[#F4A6B8] hover:bg-[#F7BAC8]',
    buttonText: 'text-zinc-950',
    activeGlass: 'bg-[#F4A6B8]/25 border-[#F4A6B8]/70 text-[#FFE4EC]',
    ringAccent: 'ring-[#F4A6B8]/60 border-[#F4A6B8]/75',
    bracketColor: '#F4A6B8',
    shutterOuterRing: 'border-[#F9C6D3]',
    shutterCore: 'bg-[#FCE4EC]',
    focusReticle: '#F9C6D3',
    sliderAccent: '#F4A6B8',
    attractGlow: 'from-[#F4A6B8]/22 via-rose-950/20 to-black/75',
  },
  neon: {
    id: 'neon',
    name: 'Neon',
    description: 'Kontras tajam untuk party & konser',
    swatchHex: '#22D3EE',
    secondaryHex: '#CFFAFE',
    buttonBg: 'bg-cyan-400 hover:bg-cyan-300',
    buttonText: 'text-zinc-950',
    activeGlass: 'bg-cyan-400/22 border-cyan-300/75 text-cyan-100',
    ringAccent: 'ring-cyan-400/60 border-cyan-300/75',
    bracketColor: '#22D3EE',
    shutterOuterRing: 'border-cyan-300',
    shutterCore: 'bg-cyan-200',
    focusReticle: '#22D3EE',
    sliderAccent: '#22D3EE',
    attractGlow: 'from-cyan-500/20 via-indigo-950/25 to-black/80',
  },
  minimal: {
    id: 'minimal',
    name: 'Minimalis Gelap',
    description: 'Monokrom presisi bergaya studio',
    swatchHex: '#FAFAFA',
    secondaryHex: '#A1A1AA',
    buttonBg: 'bg-white hover:bg-zinc-200',
    buttonText: 'text-zinc-950',
    activeGlass: 'bg-white/22 border-white/75 text-white',
    ringAccent: 'ring-white/60 border-white/80',
    bracketColor: '#FFFFFF',
    shutterOuterRing: 'border-white',
    shutterCore: 'bg-white',
    focusReticle: '#FFFFFF',
    sliderAccent: '#FFFFFF',
    attractGlow: 'from-white/10 via-zinc-900/35 to-black/80',
  },
};

export const THEME_ACCENT_LIST: ThemeAccentSpec[] = Object.values(THEME_ACCENT_SPECS);
