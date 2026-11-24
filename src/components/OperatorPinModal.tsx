import React, { useEffect, useState } from 'react';
import { Delete, Lock, ShieldCheck, X } from 'lucide-react';

interface OperatorPinModalProps {
  isOpen: boolean;
  expectedPin: string;
  onSuccess: () => void;
  onClose: () => void;
}

export const OperatorPinModal: React.FC<OperatorPinModalProps> = ({
  isOpen,
  expectedPin,
  onSuccess,
  onClose,
}) => {
  const [enteredPin, setEnteredPin] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Reset state whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setEnteredPin('');
      setErrorMessage(null);
    }
  }, [isOpen]);

  const handleSubmit = (pinToVerify = enteredPin) => {
    if (!expectedPin || pinToVerify.trim() === expectedPin.trim()) {
      setErrorMessage(null);
      setEnteredPin('');
      onSuccess();
    } else {
      setErrorMessage('PIN salah. Silakan coba lagi.');
      setEnteredPin('');
    }
  };

  const handleDigitPress = (digit: string) => {
    setErrorMessage(null);
    if (enteredPin.length >= 12) return;
    const nextPin = enteredPin + digit;
    setEnteredPin(nextPin);
  };

  const handleDelete = () => {
    setErrorMessage(null);
    setEnteredPin((prev) => prev.slice(0, -1));
  };

  // Physical keyboard support
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        setErrorMessage(null);
        setEnteredPin((prev) => (prev.length < 12 ? prev + e.key : prev));
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setErrorMessage(null);
        setEnteredPin((prev) => prev.slice(0, -1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, enteredPin, expectedPin]);

  if (!isOpen) return null;

  const keypadRows = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm select-none animate-in fade-in duration-150"
    >
      <div className="w-full max-w-[340px] sm:max-w-[360px] bg-white rounded-3xl p-6 shadow-2xl border border-zinc-200/80 flex flex-col items-center">
        {/* Header Icon & Close */}
        <div className="w-full flex items-center justify-between mb-2">
          <div className="w-10 h-10 rounded-2xl bg-zinc-100 flex items-center justify-center text-zinc-800">
            <Lock className="w-5 h-5 text-zinc-700" />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Verifikasi PIN"
            className="w-10 h-10 rounded-full hover:bg-zinc-100 flex items-center justify-center text-zinc-500 hover:text-zinc-900 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Title & Prompt */}
        <h2 id="pin-modal-title" className="text-lg font-bold text-zinc-900 text-center">
          Kunci Operator
        </h2>
        <p className="text-xs text-zinc-500 text-center mt-1 mb-5">
          Masukkan PIN untuk mengakses menu pengaturan
        </p>

        {/* Masked PIN Display */}
        <div className="flex items-center justify-center gap-2.5 h-10 mb-2">
          {enteredPin.length === 0 ? (
            <span className="text-xs text-zinc-400 font-medium tracking-wide">
              Ketik PIN Anda...
            </span>
          ) : (
            Array.from({ length: enteredPin.length }).map((_, i) => (
              <span
                key={i}
                className="w-3.5 h-3.5 rounded-full bg-zinc-900 shadow-xs animate-in zoom-in-75 duration-100"
              />
            ))
          )}
        </div>

        {/* Error Feedback */}
        <div className="h-6 flex items-center justify-center mb-4">
          {errorMessage && (
            <span className="text-xs font-semibold text-rose-600 bg-rose-50 px-3 py-0.5 rounded-full border border-rose-200 animate-in shake duration-150">
              {errorMessage}
            </span>
          )}
        </div>

        {/* Keypad Grid */}
        <div className="w-full grid grid-cols-3 gap-2.5 mb-3">
          {keypadRows.map((row) =>
            row.map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => handleDigitPress(digit)}
                className="min-h-[56px] rounded-2xl bg-zinc-50 hover:bg-zinc-100 active:bg-zinc-200 active:scale-95 border border-zinc-200/80 text-xl font-semibold text-zinc-900 transition flex items-center justify-center shadow-xs"
              >
                {digit}
              </button>
            )),
          )}

          {/* Bottom Row: Backspace, 0, Submit */}
          <button
            type="button"
            onClick={handleDelete}
            aria-label="Hapus Satu Angka"
            className="min-h-[56px] rounded-2xl bg-zinc-50 hover:bg-zinc-100 active:bg-zinc-200 active:scale-95 border border-zinc-200/80 text-zinc-600 hover:text-zinc-900 transition flex items-center justify-center"
          >
            <Delete className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => handleDigitPress('0')}
            className="min-h-[56px] rounded-2xl bg-zinc-50 hover:bg-zinc-100 active:bg-zinc-200 active:scale-95 border border-zinc-200/80 text-xl font-semibold text-zinc-900 transition flex items-center justify-center shadow-xs"
          >
            0
          </button>

          <button
            type="button"
            onClick={() => handleSubmit()}
            aria-label="Konfirmasi Masuk PIN"
            className="min-h-[56px] rounded-2xl bg-zinc-900 hover:bg-zinc-800 active:scale-95 text-white transition flex items-center justify-center shadow-sm font-semibold text-sm gap-1"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Buka</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="text-xs text-zinc-500 hover:text-zinc-800 py-1 transition"
        >
          Batal
        </button>
      </div>
    </div>
  );
};
