import type { GalleryPayload } from '../types/photobooth';

const IBB_PREFIX = 'https://i.ibb.co/';
const IBB_TOKEN = '~i/';

/**
 * Validates that an image URL is safe to render in <img> tags.
 * Allows https:// URLs and relative same-origin paths (for local/test previews),
 * and strictly rejects javascript:, vbscript:, data:text/html, etc.
 */
export function isSafeImageUrl(url: string): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  // Reject control chars or dangerous schemes
  if (/[\u0000-\u001F]/.test(trimmed)) return false;

  if (trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' && Boolean(parsed.hostname);
    } catch {
      return false;
    }
  }

  // Allow localhost http for local verification only
  if (trimmed.startsWith('http://localhost') || trimmed.startsWith('http://127.0.0.1')) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  // Allow safe relative image paths starting with single /
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }

  return false;
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): string {
  const padded = encoded
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(encoded.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Compresses ImgBB URLs and encodes gallery payload to compact URL-safe Base64.
 */
export function encodeGalleryPayload(payload: GalleryPayload): string {
  const compactUrls = payload.u
    .filter((url) => isSafeImageUrl(url))
    .map((url) =>
      url.startsWith(IBB_PREFIX) ? IBB_TOKEN + url.slice(IBB_PREFIX.length) : url,
    );

  const compactGifs = Array.isArray(payload.g)
    ? payload.g
        .filter((url) => isSafeImageUrl(url))
        .map((url) =>
          url.startsWith(IBB_PREFIX) ? IBB_TOKEN + url.slice(IBB_PREFIX.length) : url,
        )
    : [];

  const wire: GalleryPayload = {
    u: compactUrls,
  };
  if (compactGifs.length > 0) {
    wire.g = compactGifs;
  }
  if (payload.t && payload.t.trim()) {
    wire.t = payload.t.trim().slice(0, 80);
  }
  if (payload.d && payload.d.trim()) {
    wire.d = payload.d.trim().slice(0, 40);
  }

  return toBase64Url(JSON.stringify(wire));
}

/**
 * Decodes ?g=... parameter back into validated GalleryPayload.
 * Returns null if corrupted, empty, or containing no valid media URLs.
 */
export function decodeGalleryPayload(encoded: string): GalleryPayload | null {
  if (!encoded || typeof encoded !== 'string') return null;
  try {
    const jsonText = fromBase64Url(encoded.trim());
    const parsed = JSON.parse(jsonText) as Partial<GalleryPayload>;
    if (!parsed) return null;

    const rawUrls = Array.isArray(parsed.u) ? parsed.u : [];
    const expandedUrls = rawUrls
      .filter((item): item is string => typeof item === 'string')
      .map((item) =>
        item.startsWith(IBB_TOKEN) ? IBB_PREFIX + item.slice(IBB_TOKEN.length) : item,
      )
      .filter((url) => isSafeImageUrl(url));

    const rawGifs = Array.isArray(parsed.g) ? parsed.g : [];
    const expandedGifs = rawGifs
      .filter((item): item is string => typeof item === 'string')
      .map((item) =>
        item.startsWith(IBB_TOKEN) ? IBB_PREFIX + item.slice(IBB_TOKEN.length) : item,
      )
      .filter((url) => isSafeImageUrl(url));

    if (expandedUrls.length === 0 && expandedGifs.length === 0) return null;

    const result: GalleryPayload = {
      u: expandedUrls,
    };
    if (expandedGifs.length > 0) {
      result.g = expandedGifs;
    }
    if (typeof parsed.t === 'string') {
      result.t = parsed.t.slice(0, 80);
    }
    if (typeof parsed.d === 'string') {
      result.d = parsed.d.slice(0, 40);
    }

    return result;
  } catch {
    return null;
  }
}

/**
 * Builds the final Guest Gallery URL from a base app URL and payload.
 */
export function buildGalleryUrl(baseAppUrl: string, payload: GalleryPayload): string {
  const encoded = encodeGalleryPayload(payload);
  const cleanedBase = baseAppUrl.trim().split('?')[0].split('#')[0];
  return `${cleanedBase}?g=${encoded}`;
}

/**
 * Returns an ordered list of URLs to load/download a guest strip image or animated GIF.
 * 1. Direct URL (fastest when unblocked)
 * 2. Cloudflare-backed wsrv.nl mirror (preserves animation on GIF, lossless PNG on strips)
 * 3. Secondary images.weserv.nl mirror
 */
export function getGuestImageCandidateUrls(originalUrl: string): string[] {
  const trimmed = originalUrl.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('https://')) {
    const encoded = encodeURIComponent(trimmed);
    const isGif = trimmed.toLowerCase().includes('.gif');
    if (isGif) {
      return [
        trimmed,
        `https://wsrv.nl/?url=${encoded}&n=-1`,
        `https://images.weserv.nl/?url=${encoded}&n=-1`,
      ];
    }
    return [
      trimmed,
      `https://wsrv.nl/?url=${encoded}&output=png&n=-1`,
      `https://images.weserv.nl/?url=${encoded}&output=png&n=-1`,
    ];
  }

  return [trimmed];
}
