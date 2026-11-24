import React from 'react';
import { ArrowRight, CheckCircle2, RotateCcw } from 'lucide-react';
import type { LayoutSpec, RenderedStrip } from '../types/photobooth';

interface StripReviewModalProps {
  strip: RenderedStrip;
  layout: LayoutSpec;
  currentStripNumber: number;
  totalStrips: number;
  isRendering: boolean;
  onRetakeSlot: (slotIndex: number) => void;
  onConfirmStrip: () => void;
  onCloseBackToCamera: () => void;
}

export const StripReviewModal: React.FC<StripReviewModalProps> = ({
  strip,
  layout,
  currentStripNumber,
  totalStrips,
  isRendering,
  onRetakeSlot,
  onConfirmStrip,
  onCloseBackToCamera,
}) => {
  const isLastStrip = currentStripNumber >= totalStrips;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="strip-review-title"
      className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl bg-white border border-zinc-200 rounded-3xl p-5 sm:p-6 my-auto shadow-2xl">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <p className="text-xs font-mono text-zinc-500 tabular-nums">
              Strip {currentStripNumber} dari {totalStrips} · {layout.name} ({strip.width}×{strip.height} px)
            </p>
            <h2 id="strip-review-title" className="text-xl font-bold text-zinc-900 mt-1">
              Pratinjau Hasil Strip {currentStripNumber}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCloseBackToCamera}
            className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 text-zinc-800 text-xs font-medium whitespace-nowrap shrink-0 transition"
          >
            Kembali ke Kamera
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_220px] gap-6 items-center">
          {/* Rendered 300 DPI Strip Preview */}
          <div className="flex items-center justify-center bg-zinc-100/70 border border-zinc-200 rounded-2xl p-4 min-h-[300px]">
            <img
              src={strip.dataUrl}
              alt={`Pratinjau Strip ${currentStripNumber}`}
              referrerPolicy="no-referrer"
              data-testid="review-strip-image"
              className="max-h-[54vh] w-auto object-contain rounded-lg shadow-md"
            />
          </div>

          {/* Right actions & per-slot retake */}
          <div className="flex flex-col gap-4">
            <div>
              <p className="text-xs font-semibold text-zinc-700 mb-2">
                Ingin ulang pose tertentu?
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-1 gap-2">
                {Array.from({ length: layout.slotCount }, (_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onRetakeSlot(idx)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-zinc-50 border border-zinc-200 hover:bg-zinc-100 text-xs font-medium text-zinc-800 flex items-center justify-center sm:justify-between gap-2 transition"
                  >
                    <span>Retake Pose {idx + 1}</span>
                    <RotateCcw className="w-3.5 h-3.5 text-zinc-500" />
                  </button>
                ))}
              </div>
            </div>

            <hr className="border-zinc-200" />

            <button
              type="button"
              disabled={isRendering}
              onClick={onConfirmStrip}
              data-testid="confirm-strip-button"
              className="w-full min-h-[52px] px-4 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition shadow-sm"
            >
              {isLastStrip ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Selesai Sesi & Lihat Hasil</span>
                </>
              ) : (
                <>
                  <span>Lanjut Strip {currentStripNumber + 1} dari {totalStrips}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
