import type { CameraDeviceInfo, CameraDeviceKind } from '../types/photobooth';

const FRONT_PATTERNS = [
  /\bfront\b/i,
  /\buser\b/i,
  /\bselfie\b/i,
  /facetime/i,
  /facing front/i,
  /depan/i,
];

const BACK_PATTERNS = [
  /\bback\b/i,
  /\brear\b/i,
  /\benvironment\b/i,
  /facing back/i,
  /belakang/i,
  /\bwide\b/i,
  /telephoto/i,
  /ultra\s?wide/i,
];

const EXTERNAL_PATTERNS = [
  /dslr/i,
  /mirrorless/i,
  /capture/i,
  /cam\s?link/i,
  /elgato/i,
  /\beos\b/i,
  /canon/i,
  /sony/i,
  /nikon/i,
  /fujifilm/i,
  /lumix/i,
  /panasonic/i,
  /hdmi/i,
  /usb/i,
  /uvc/i,
  /webcam/i,
  /logitech/i,
  /obs\s?virtual/i,
  /external/i,
];

/**
 * Classifies a videoinput device label into front, back, or external (DSLR/Capture/USB).
 */
export function classifyVideoInputDevice(
  label: string,
  index: number,
): { kind: CameraDeviceKind; displayLabel: string } {
  const trimmed = (label || '').trim();

  if (EXTERNAL_PATTERNS.some((re) => re.test(trimmed))) {
    return {
      kind: 'external',
      displayLabel: trimmed || `Kamera Eksternal ${index + 1}`,
    };
  }

  if (BACK_PATTERNS.some((re) => re.test(trimmed))) {
    return {
      kind: 'back',
      displayLabel: trimmed || `Kamera Belakang ${index + 1}`,
    };
  }

  if (FRONT_PATTERNS.some((re) => re.test(trimmed))) {
    return {
      kind: 'front',
      displayLabel: trimmed || `Kamera Depan ${index + 1}`,
    };
  }

  // Fallback when browser hides labels before permission or generic webcam name
  return {
    kind: index === 0 ? 'front' : 'external',
    displayLabel: trimmed || `Kamera ${index + 1}`,
  };
}

/**
 * Automatically disables mirror when using back camera or external DSLR/Mirrorless camera
 * so text, outfits, and studio framing match natural photographer orientation.
 */
export function shouldAutoDisableMirror(kind: CameraDeviceKind): boolean {
  return kind === 'back' || kind === 'external';
}

export async function listVideoInputDevices(): Promise<CameraDeviceInfo[]> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== 'function'
  ) {
    return [];
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices.filter((d) => d.kind === 'videoinput');
    return videoInputs.map((device, idx) => {
      const classified = classifyVideoInputDevice(device.label, idx);
      return {
        deviceId: device.deviceId,
        label: classified.displayLabel,
        kind: classified.kind,
      };
    });
  } catch {
    return [];
  }
}
