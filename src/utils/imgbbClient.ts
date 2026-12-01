import type {
  ImgBBExpirationSeconds,
  RenderedGif,
  RenderedStrip,
  UploadedGifResult,
  UploadedStripResult,
} from '../types/photobooth';
import { dataUrlToBlob } from './canvasRenderer';

export const DEFAULT_UPLOAD_TIMEOUT_MS = 18_000;

export interface ImgBBResponseData {
  url?: string;
  display_url?: string;
  delete_url?: string;
  image?: {
    url?: string;
  };
  medium?: {
    url?: string;
  };
  thumb?: {
    url?: string;
  };
}

interface ImgBBSuccessResponse {
  success: boolean;
  data?: ImgBBResponseData;
  error?: {
    message?: string;
  };
}

/**
 * Extracts the guaranteed original full-resolution URL from an ImgBB API v1 response.
 * Strictly prefers `data.image.url` and `data.url` (original 300 DPI upload)
 * over `data.display_url`, which ImgBB may point to a resized or cropped variant
 * on tall vertical photobooth strips (e.g., 600x1800 px).
 */
export function extractFullResolutionImgBBUrl(
  data?: ImgBBResponseData | null,
): string | null {
  if (!data) return null;
  const candidates = [data.image?.url, data.url, data.display_url];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  return null;
}

export interface UploadMediaOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * Shared ImgBB uploader with AbortController timeout and offline/network resilience.
 */
async function uploadMediaBlobToImgBB(
  dataUrl: string,
  filename: string,
  fallbackLabel: string,
  apiKey: string,
  expiration: ImgBBExpirationSeconds,
  options: UploadMediaOptions = {},
): Promise<{ url: string; deleteUrl?: string }> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('ImgBB API Key belum diatur di Pengaturan Operator.');
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'Perangkat sedang offline. Foto tetap aman di riwayat backup lokal & siap dicetak 4R.',
    );
  }

  const blob = dataUrlToBlob(dataUrl);
  const formData = new FormData();
  formData.append('key', trimmedKey);
  formData.append('image', blob, filename);
  formData.append('expiration', String(expiration));
  formData.append('name', filename.replace(/\.[^.]+$/, ''));

  const timeoutMs = options.timeoutMs ?? DEFAULT_UPLOAD_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      throw new DOMException('Upload dibatalkan.', 'AbortError');
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timerId = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch('https://api.imgbb.com/1/upload', {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    });

    let payload: ImgBBSuccessResponse | null = null;
    try {
      payload = (await response.json()) as ImgBBSuccessResponse;
    } catch {
      throw new Error(`ImgBB merespons status ${response.status} tanpa data JSON.`);
    }

    const fullResUrl = extractFullResolutionImgBBUrl(payload?.data);

    if (!response.ok || !payload?.success || !fullResUrl) {
      const errMsg = payload?.error?.message || `Gagal mengunggah ${fallbackLabel} ke ImgBB.`;
      throw new Error(errMsg);
    }

    return {
      url: fullResUrl,
      deleteUrl: payload.data?.delete_url,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (timedOut) {
        throw new Error(
          `Koneksi ke server QR lambat (batas waktu ${Math.round(timeoutMs / 1000)} detik habis). Foto tetap aman di backup lokal & bisa dicetak 4R.`,
        );
      }
      throw err;
    }
    if (err instanceof TypeError) {
      throw new Error(
        'Koneksi internet terputus saat mengunggah ke ImgBB. Foto tetap tersimpan aman di perangkat untuk backup ZIP & cetak 4R.',
      );
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timerId);
    if (options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Uploads a single rendered 300 DPI PNG strip to ImgBB API with timeout protection.
 */
export async function uploadStripToImgBB(
  strip: RenderedStrip,
  apiKey: string,
  expiration: ImgBBExpirationSeconds,
  options?: UploadMediaOptions,
): Promise<UploadedStripResult> {
  const uploaded = await uploadMediaBlobToImgBB(
    strip.dataUrl,
    `lensabooth-strip-${strip.stripIndex}-${Date.now()}.png`,
    `Strip ${strip.stripIndex}`,
    apiKey,
    expiration,
    options,
  );
  return { stripIndex: strip.stripIndex, ...uploaded };
}

/**
 * Uploads all strips in parallel using Promise.all, preserving strip order.
 */
export async function uploadAllStripsToImgBB(
  strips: RenderedStrip[],
  apiKey: string,
  expiration: ImgBBExpirationSeconds,
  options?: UploadMediaOptions,
): Promise<UploadedStripResult[]> {
  const results = await Promise.all(
    strips.map((strip) => uploadStripToImgBB(strip, apiKey, expiration, options)),
  );
  return results.sort((a, b) => a.stripIndex - b.stripIndex);
}

/**
 * Uploads an animated looping GIF to ImgBB API with timeout protection.
 */
export async function uploadGifToImgBB(
  gif: RenderedGif,
  apiKey: string,
  expiration: ImgBBExpirationSeconds,
  options?: UploadMediaOptions,
): Promise<UploadedGifResult> {
  const uploaded = await uploadMediaBlobToImgBB(
    gif.dataUrl,
    `lensabooth-animasi-${gif.stripIndex}-${Date.now()}.gif`,
    `Animasi GIF Strip ${gif.stripIndex}`,
    apiKey,
    expiration,
    options,
  );
  return { stripIndex: gif.stripIndex, ...uploaded };
}

/**
 * Uploads all Photo Strips AND animated GIFs in parallel via Promise.all.
 */
export async function uploadAllMediaToImgBB(
  strips: RenderedStrip[],
  gifs: RenderedGif[],
  apiKey: string,
  expiration: ImgBBExpirationSeconds,
  options?: UploadMediaOptions,
): Promise<{
  stripResults: UploadedStripResult[];
  gifResults: UploadedGifResult[];
}> {
  const [stripResults, gifResults] = await Promise.all([
    Promise.all(strips.map((strip) => uploadStripToImgBB(strip, apiKey, expiration, options))),
    Promise.all(gifs.map((gif) => uploadGifToImgBB(gif, apiKey, expiration, options))),
  ]);

  return {
    stripResults: stripResults.sort((a, b) => a.stripIndex - b.stripIndex),
    gifResults: gifResults.sort((a, b) => a.stripIndex - b.stripIndex),
  };
}
