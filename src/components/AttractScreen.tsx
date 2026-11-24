import React from 'react';
import { Camera, Settings } from 'lucide-react';
import type { OperatorSettings } from '../types/photobooth';
import { THEME_ACCENT_SPECS } from '../utils/themeAccents';

interface AttractScreenProps {
  settings: OperatorSettings;
  dateText: string;
  onStart: () => void;
  onOpenOperatorSettings: () => void;
}

/**
 * Full-viewport Frosted Glass Welcome / Attract Screen for Wedding & Event booths.
 * Floats cleanly over the live camera preview so guests see movement through frosted glass.
 */
export const AttractScreen: React.FC<AttractScreenProps> = ({
  settings,
  dateText,
  onStart,
  onOpenOperatorSettings,
}) => {
  const accent = THEME_ACCENT_SPECS[settings.themeAccent] ?? THEME_ACCENT_SPECS.gold;
  const displayTitle = settings.eventTitle.trim() || 'LensaBooth Studio';
  const displaySubtitle = settings.eventSubtitle.trim() || dateText;

  return (
    <div
      data-testid="attract-screen"
      className="fixed inset-0 z-40 h-dvh w-screen overflow-hidden flex items-center justify-center p-5 sm:p-8"
    >
      {/* Frosted glass scrim over the live camera backdrop */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 bg-gradient-to-b ${accent.attractGlow} backdrop-blur-xl`}
      />

      {/* Discreet Operator Gear button in top-right */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenOperatorSettings();
        }}
        aria-label="Buka Pengaturan Operator dari Layar Sambutan"
        className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20 min-w-[44px] min-h-[44px] px-3.5 rounded-2xl backdrop-blur-md bg-white/90 hover:bg-white border border-zinc-200 text-zinc-800 text-xs font-medium flex items-center gap-2 transition shadow-sm"
      >
        <Settings className="w-4 h-4" />
        <span className="hidden sm:inline">Operator</span>
      </button>

      {/* Main Frosted Glass Invitation Card */}
      <div className="relative z-10 w-full max-w-lg backdrop-blur-md bg-white/92 border border-zinc-200/90 rounded-3xl p-7 sm:p-10 text-center text-zinc-900 shadow-xl flex flex-col items-center gap-6">
        {settings.eventLogoDataUrl ? (
          <div
            className={`w-36 h-36 sm:w-44 sm:h-44 rounded-3xl overflow-hidden border-2 ${accent.ringAccent} bg-zinc-100 shadow-lg shrink-0`}
          >
            <img
              src={settings.eventLogoDataUrl}
              alt={`Foto atau Logo ${displayTitle}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        ) : (
          <div
            className={`w-20 h-20 rounded-2xl backdrop-blur-md bg-zinc-100 border ${accent.ringAccent} flex items-center justify-center`}
          >
            <Camera className="w-9 h-9 text-zinc-700" />
          </div>
        )}

        <div className="flex flex-col items-center gap-2 max-w-md">
          <h1
            className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-900 leading-tight [text-wrap:balance]"
          >
            {displayTitle}
          </h1>
          {displaySubtitle && (
            <p className="text-sm sm:text-base text-zinc-600 tracking-wide">
              {displaySubtitle}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onStart}
          data-testid="attract-start-button"
          className={`w-full sm:w-auto min-h-[58px] px-9 py-4 rounded-2xl ${accent.buttonBg} ${accent.buttonText} font-bold text-base sm:text-lg shadow-md active:scale-[0.98] transition flex items-center justify-center gap-2.5 whitespace-nowrap`}
        >
          <Camera className="w-5 h-5" />
          <span>Ketuk untuk Mulai Foto</span>
        </button>

        <p className="text-xs text-zinc-500">
          Self-Photo Studio · Resolusi Cetak 300 DPI · Unduh QR Instan
        </p>
      </div>
    </div>
  );
};
