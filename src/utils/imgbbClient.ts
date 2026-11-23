import type {
  ImgBBExpirationSeconds,
  RenderedGif,
  RenderedStrip,
  UploadedGifResult,
  UploadedStripResult,
} from '../types/photobooth';
import { dataUrlToBlob } from './canvasRenderer';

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

/**
 * Uploads a single rendered 300 DPI PNG strip to ImgBB API with expiration support.
 */
export async function uploadStripToImgBB(
  strip: RenderedStrip,
  apiKey: string,
  expiration: ImgBBExpirationSeconds,
): Promise<UploadedStripResult> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('ImgBB API Key belum diatur di Pengaturan Operator.');
  }

  const filename = `lensabooth-strip-${strip.stripIndex}-${Date.now()}.png`;
  const pngBlob = dataUrlToBlob(strip.dataUrl);

  const formData = new FormData();
  formData.append('key', trimmedKey);
  formData.append('image', pngBlob, filename);
  formData.append('expiration', String(expiration));
  formData.append('name', filename.replace(/\.png$/, ''));

  const response = await fetch('https://api.imgbb.com/1/upload', {
    method: 'POST',
    body: formData,
  });

  let payload: ImgBBSuccessResponse | null = null;
  try {
    payload = (await response.json()) as ImgBBSuccessResponse;
  } catch {
    throw new Error(`ImgBB merespons status ${response.status} tanpa data JSON.`);
  }

  const fullResUrl = extractFullResolutionImgBBUrl(payload?.data);

  if (!response.ok || !payload?.success || !fullResUrl) {
    const errMsg =
      payload?.error?.message || `Gagal mengunggah Strip ${strip.stripIndex} ke ImgBB.`;
    throw new Error(errMsg);
  }

  return {
    stripIndex: strip.stripIndex,
    url: fullResUrl,
    deleteUrl: payload.data?.delete_url,
  };
}

/**
 * Uploads all strips in parallel using Promise.all, preserving strip order.
 */
export async function uploadAllStripsToImgBB(
  strips: RenderedStrip[],
  apiKey: string,
  expiration: ImgBBExpirationSeconds,
): Promise<UploadedStripResult[]> {
  const results = await Promise.all(
    strips.map((strip) => uploadStripToImgBB(strip, apiKey, expiration)),
  );
  return results.sort((a, b) => a.stripIndex - b.stripIndex);
}

/**
 * Uploads an animated looping GIF to ImgBB API with expiration support.
 */
export async function uploadGifToImgBB(
  gif: RenderedGif,
  apiKey: string,
  expiration: ImgBBExpirationSeconds,
): Promise<UploadedGifResult> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('ImgBB API Key belum diatur di Pengaturan Operator.');
  }

  const filename = `lensabooth-animasi-${gif.stripIndex}-${Date.now()}.gif`;
  const gifBlob = dataUrlToBlob(gif.dataUrl);

  const formData = new FormData();
  formData.append('key', trimmedKey);
  formData.append('image', gifBlob, filename);
  formData.append('expiration', String(expiration));
  formData.append('name', filename.replace(/\.gif$/, ''));

  const response = await fetch('https://api.imgbb.com/1/upload', {
    method: 'POST',
    body: formData,
  });

  let payload: ImgBBSuccessResponse | null = null;
  try {
    payload = (await response.json()) as ImgBBSuccessResponse;
  } catch {
    throw new Error(`ImgBB merespons status ${response.status} tanpa data JSON.`);
  }

  const fullResUrl = extractFullResolutionImgBBUrl(payload?.data);

  if (!response.ok || !payload?.success || !fullResUrl) {
    const errMsg =
      payload?.error?.message ||
      `Gagal mengunggah Animasi GIF Strip ${gif.stripIndex} ke ImgBB.`;
    throw new Error(errMsg);
  }

  return {
    stripIndex: gif.stripIndex,
    url: fullResUrl,
    deleteUrl: payload.data?.delete_url,
  };
}

/**
 * Uploads all Photo Strips AND animated GIFs in parallel via Promise.all.
 */
export async function uploadAllMediaToImgBB(
  strips: RenderedStrip[],
  gifs: RenderedGif[],
  apiKey: string,
  expiration: ImgBBExpirationSeconds,
): Promise<{
  stripResults: UploadedStripResult[];
  gifResults: UploadedGifResult[];
}> {
  const [stripResults, gifResults] = await Promise.all([
    Promise.all(strips.map((strip) => uploadStripToImgBB(strip, apiKey, expiration))),
    Promise.all(gifs.map((gif) => uploadGifToImgBB(gif, apiKey, expiration))),
  ]);

  return {
    stripResults: stripResults.sort((a, b) => a.stripIndex - b.stripIndex),
    gifResults: gifResults.sort((a, b) => a.stripIndex - b.stripIndex),
  };
}
