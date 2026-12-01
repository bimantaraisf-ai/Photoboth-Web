import gifenc from 'gifenc';
import type {
  CapturedSlotPhoto,
  FilterId,
  GifAnimationSpeed,
  LayoutId,
  RenderedGif,
} from '../types/photobooth';
import { buildCombinedFilterCss, computeCoverCrop, LAYOUT_SPECS } from './layoutMath';
import { loadHtmlImage } from './canvasRenderer';

// Support both Node.js tsx runtime (CommonJS main) and Vite bundler (ESM module)
// without named export mismatch errors
const GIFEncoder =
  (gifenc as any).GIFEncoder ??
  (gifenc as any).default?.GIFEncoder ??
  (typeof gifenc === 'function' ? gifenc : undefined);

const quantize =
  (gifenc as any).quantize ??
  (gifenc as any).default?.quantize;

const applyPalette =
  (gifenc as any).applyPalette ??
  (gifenc as any).default?.applyPalette;

export interface GenerateGifParams {
  photos: CapturedSlotPhoto[];
  layoutId: LayoutId;
  filterId: FilterId;
  speed: GifAnimationSpeed;
  stripIndex: number;
  sessionId: string;
}

function uint8ArrayToDataUrl(bytes: Uint8Array): Promise<string> {
  const blob = new Blob([bytes as unknown as BlobPart], { type: 'image/gif' });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal menghasilkan DataURL dari GIF.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca data biner GIF.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Builds the frame playback sequence and delay in ms based on chosen speed/mode.
 */
export function resolveGifPlaybackPlan(
  photoCount: number,
  speed: GifAnimationSpeed,
): { sequence: number[]; delay: number } {
  if (photoCount <= 1) {
    return { sequence: [0], delay: 600 };
  }

  if (speed === 'fast') {
    const sequence = Array.from({ length: photoCount }, (_, i) => i);
    return { sequence, delay: 300 };
  }

  if (speed === 'boomerang') {
    // Forward then reverse without repeating endpoints (e.g. 0, 1, 2, 1 for 3 photos)
    const forward = Array.from({ length: photoCount }, (_, i) => i);
    const backward: number[] = [];
    for (let i = photoCount - 2; i > 0; i--) {
      backward.push(i);
    }
    return { sequence: [...forward, ...backward], delay: 450 };
  }

  // Default 'normal' ~600ms
  const sequence = Array.from({ length: photoCount }, (_, i) => i);
  return { sequence, delay: 600 };
}

/**
 * Generates a lightweight, smooth looping GIF (pure JS via gifenc)
 * with matching color filter and aspect ratio crop.
 */
export async function generateGifFromSlotPhotos(
  params: GenerateGifParams,
): Promise<RenderedGif> {
  const { photos, layoutId, filterId, speed, stripIndex, sessionId } = params;

  if (photos.length === 0) {
    throw new Error('Tidak ada foto yang tersedia untuk membuat animasi GIF.');
  }

  const spec = LAYOUT_SPECS[layoutId];
  const firstSlot = spec.slots[0] || { w: 500, h: 450 };

  // Optimal width 600px for sharp mobile display with 1-2 MB lightweight size
  const targetWidth = 600;
  const targetHeight = Math.round(targetWidth * (firstSlot.h / firstSlot.w));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('HTML5 Canvas 2D tidak tersedia di browser ini.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. Process each unique photo into quantized indexed color frame
  interface ProcessedFrame {
    index: Uint8Array;
    palette: number[][];
  }

  const processedFrames: ProcessedFrame[] = [];

  try {
    for (let i = 0; i < photos.length; i++) {
      const photo = photos[i];
      ctx.clearRect(0, 0, targetWidth, targetHeight);

      const img = await loadHtmlImage(photo.dataUrl);
      const crop = computeCoverCrop(
        img.naturalWidth || img.width,
        img.naturalHeight || img.height,
        targetWidth,
        targetHeight,
      );

      // Prefer the active strip filterId so Auto-GIF matches 300 DPI Strip 100%
      const photoFilter = buildCombinedFilterCss(
        filterId || photo.filterId,
        photo.exposureEv ?? 0,
      );

      ctx.save();
      ctx.filter = photoFilter;

      if (photo.mirrored) {
        ctx.translate(targetWidth, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(
          img,
          crop.sx,
          crop.sy,
          crop.sw,
          crop.sh,
          0,
          0,
          targetWidth,
          targetHeight,
        );
      } else {
        ctx.drawImage(
          img,
          crop.sx,
          crop.sy,
          crop.sw,
          crop.sh,
          0,
          0,
          targetWidth,
          targetHeight,
        );
      }
      ctx.filter = 'none';
      ctx.restore();

      const imgData = ctx.getImageData(0, 0, targetWidth, targetHeight);
      const palette = quantize(imgData.data, 256, { format: 'rgb565' });
      const index = applyPalette(imgData.data, palette, 'rgb565');

      processedFrames.push({ index, palette });
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }

  // 2. Encode animated GIF with playback sequence and looping
  const { sequence, delay } = resolveGifPlaybackPlan(photos.length, speed);
  const gif = GIFEncoder();

  for (let s = 0; s < sequence.length; s++) {
    const frameIndex = sequence[s];
    const frame = processedFrames[frameIndex];
    gif.writeFrame(frame.index, targetWidth, targetHeight, {
      palette: frame.palette,
      delay,
      repeat: 0, // infinite loop
    });
  }

  gif.finish();
  const bytes = gif.bytes();
  const dataUrl = await uint8ArrayToDataUrl(bytes);

  return {
    id: `gif-${sessionId}-${stripIndex}-${Date.now()}`,
    stripIndex,
    width: targetWidth,
    height: targetHeight,
    dataUrl,
    createdAt: Date.now(),
  };
}
