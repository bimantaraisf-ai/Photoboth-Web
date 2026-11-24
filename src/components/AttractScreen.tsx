import React from 'react';
import { Square } from 'lucide-react';
import type { OperatorSettings } from '../types/photobooth';
import { unlockAudio } from '../utils/soundEffects';

interface AttractScreenProps {
  settings: OperatorSettings;
  dateText: string;
  onStart: () => void;
  onOpenOperatorSettings: () => void;
}

/**
 * Fullscreen Attract Screen:
 * - Default: Clean aesthetic minimalist studio white (#FFFFFF / #F8FAFC with subtle radial studio glow)
 * - Custom: Displays operator-uploaded background image if set
 * - Top-right frosted capsule "Operator" button
 * - Center / bottom vertical stack: Event Title, Event Date, "Ketuk untuk Mulai Foto" button
 */
export const AttractScreen: React.FC<AttractScreenProps> = ({
  settings,
  dateText,
  onStart,
  onOpenOperatorSettings,
}) => {
  const displayTitle = settings.eventName?.trim() || settings.eventTitle.trim() || 'Nama Acara';
  const displaySubtitle = settings.eventDate?.trim() || settings.eventSubtitle.trim() || dateText || 'Tanggal Acara';
  const customBackgroundUrl = settings.attractBackgroundDataUrl;

  const handleStart = () => {
    unlockAudio();
    onStart();
  };

  return (
    <div
      data-testid="attract-screen"
      onClick={handleStart}
      className={`fixed inset-0 z-40 h-dvh w-screen overflow-hidden flex flex-col justify-between items-center cursor-pointer select-none p-6 sm:p-10 ${
        customBackgroundUrl ? 'bg-black' : 'bg-gradient-to-b from-white via-[#F8FAFC] to-[#F1F5F9]'
      }`}
    >
      {/* 1. Custom Background Image or Studio Glow */}
      {customBackgroundUrl ? (
        <>
          <img
            src={customBackgroundUrl}
            alt="Latar Belakang Sambutan"
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-black/20 pointer-events-none"
          />
        </>
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_40%,rgba(241,245,249,0.9),transparent_100%)] pointer-events-none"
        />
      )}

      {/* 2. Top-Right Discreet Frosted Capsule Operator Button */}
      <div className="w-full flex justify-end z-20 pointer-events-auto">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenOperatorSettings();
          }}
          aria-label="Buka Pengaturan Operator dari Layar Sambutan"
          className={`min-h-[44px] px-4 py-2 rounded-full backdrop-blur-md text-xs font-semibold flex items-center gap-2 transition shadow-sm ${
            customBackgroundUrl
              ? 'bg-white/80 hover:bg-white text-zinc-950 border border-white/60'
              : 'bg-white/90 hover:bg-white text-zinc-800 border border-zinc-200/90 hover:shadow'
          }`}
        >
          <span className="w-2.5 h-2.5 rounded-full bg-zinc-900 inline-block" />
          <span>Operator</span>
        </button>
      </div>

      {/* 3. Center / Bottom Content Stack */}
      <div className="relative z-10 flex flex-col items-center text-center px-4 my-auto max-w-2xl pointer-events-auto">
        {settings.eventLogoDataUrl && (
          <div className="w-20 h-20 sm:w-28 sm:h-28 rounded-3xl overflow-hidden border border-zinc-200/80 bg-white/80 backdrop-blur-sm shadow-md mb-5 shrink-0">
            <img
              src={settings.eventLogoDataUrl}
              alt={`Logo ${displayTitle}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <h1
          className={`text-4xl sm:text-6xl font-serif font-bold tracking-tight select-none leading-tight [text-wrap:balance] ${
            customBackgroundUrl
              ? 'text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]'
              : 'text-zinc-900'
          }`}
        >
          {displayTitle}
        </h1>

        {displaySubtitle && (
          <p
            className={`text-sm sm:text-base font-medium mt-3 select-none tracking-wide ${
              customBackgroundUrl
                ? 'text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]'
                : 'text-zinc-500'
            }`}
          >
            {displaySubtitle}
          </p>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleStart();
          }}
          data-testid="attract-start-button"
          className={`mt-7 min-h-[52px] px-9 py-3.5 rounded-full font-semibold text-sm sm:text-base shadow-lg active:scale-95 transition flex items-center gap-3 ${
            customBackgroundUrl
              ? 'backdrop-blur-md bg-white/85 hover:bg-white text-zinc-950 border border-white/80'
              : 'bg-zinc-900 hover:bg-zinc-800 text-white'
          }`}
        >
          <Square className="w-4 h-4 fill-current rounded-sm" />
          <span>Ketuk untuk Mulai Foto</span>
        </button>

        <p
          className={`text-xs mt-5 ${
            customBackgroundUrl ? 'text-white/75 drop-shadow' : 'text-zinc-400'
          }`}
        >
          Self-Photo Studio · Resolusi Cetak 300 DPI · Unduh QR Instan
        </p>
      </div>

      {/* Empty footer spacer for true vertical centering */}
      <div className="w-full h-6 pointer-events-none" />
    </div>
  );
};
