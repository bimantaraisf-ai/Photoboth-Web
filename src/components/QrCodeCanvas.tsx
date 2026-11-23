import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeCanvasProps {
  value: string;
  size?: number;
  label: string;
}

export const QrCodeCanvas: React.FC<QrCodeCanvasProps> = ({
  value,
  size = 240,
  label,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!value) {
      setQrDataUrl('');
      return;
    }

    QRCode.toDataURL(value, {
      width: size * 2, // 2x retina crispness
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#111113',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
          setError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Gagal membuat QR Code.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [value, size]);

  if (error) {
    return (
      <div className="w-full p-4 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-200 text-center">
        {error}
      </div>
    );
  }

  if (!qrDataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="rounded-2xl bg-zinc-900 border border-zinc-800 animate-pulse mx-auto"
      />
    );
  }

  return (
    <div className="inline-flex flex-col items-center bg-white p-3.5 rounded-2xl shadow-lg">
      <img
        src={qrDataUrl}
        alt={label}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        className="block rounded-lg"
      />
    </div>
  );
};
