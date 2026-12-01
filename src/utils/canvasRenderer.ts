import type {
  CapturedSlotPhoto,
  FilterId,
  FrameId,
  LayoutId,
} from '../types/photobooth';
import {
  buildCombinedFilterCss,
  computeCoverCrop,
  FRAME_SPECS,
  getContrastTextColor,
  LAYOUT_SPECS,
  type PrintSheetPlanItem,
} from './layoutMath';

/**
 * Deterministic PRNG so procedural frame artwork is reproducible and balanced
 * across previews and 300 DPI exports.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawDaisyBlossom(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  rotation: number,
  petalColor: string,
  centerColor: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  const petalCount = 10;
  for (let i = 0; i < petalCount; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / petalCount);
    ctx.fillStyle = petalColor;
    ctx.beginPath();
    ctx.ellipse(0, -scale * 0.72, scale * 0.28, scale * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = centerColor;
  ctx.beginPath();
  ctx.arc(0, 0, scale * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
  ctx.beginPath();
  ctx.arc(-scale * 0.08, -scale * 0.08, scale * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSakuraBlossom(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  rotation: number,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);

  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 5);
    const grad = ctx.createRadialGradient(0, -scale * 0.15, 0, 0, -scale * 0.7, scale);
    grad.addColorStop(0, '#F9A8D4');
    grad.addColorStop(0.65, '#FBCFE8');
    grad.addColorStop(1, '#FFF1F2');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(
      -scale * 0.55,
      -scale * 0.3,
      -scale * 0.45,
      -scale * 1.05,
      -scale * 0.08,
      -scale * 1.0,
    );
    ctx.lineTo(0, -scale * 0.82);
    ctx.lineTo(scale * 0.08, -scale * 1.0);
    ctx.bezierCurveTo(
      scale * 0.45,
      -scale * 1.05,
      scale * 0.55,
      -scale * 0.3,
      0,
      0,
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Delicate stamens
  ctx.strokeStyle = '#BE185D';
  ctx.lineWidth = Math.max(1.2, scale * 0.045);
  for (let i = 0; i < 7; i++) {
    const angle = (i * Math.PI * 2) / 7;
    const len = scale * 0.35;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(angle) * len, Math.sin(angle) * len);
    ctx.stroke();
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(Math.cos(angle) * len, Math.sin(angle) * len, scale * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBotanicalSprig(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  length: number,
  angle: number,
  strokeColor: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = Math.max(1.8, length * 0.014);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Curved main stem
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(length * 0.14, -length * 0.5, -length * 0.04, -length);
  ctx.stroke();

  // Paired fine leaves
  const leaves = 6;
  for (let i = 1; i <= leaves; i++) {
    const t = i / (leaves + 0.5);
    const sx = length * 0.14 * 2 * (1 - t) * t - length * 0.04 * t * t;
    const sy = -length * t;
    const leafSize = length * (0.2 - t * 0.07);

    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(side * (0.55 + t * 0.2));
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(
        side * leafSize * 0.65,
        -leafSize * 0.3,
        side * leafSize * 0.95,
        -leafSize * 0.9,
      );
      ctx.quadraticCurveTo(
        side * leafSize * 0.25,
        -leafSize * 0.72,
        0,
        0,
      );
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

/**
 * Draws procedural frame background artwork onto any 2D canvas context
 * (works identically for 300 DPI final renders and small UI frame previews).
 */
export function drawProceduralFrameBackground(
  ctx: CanvasRenderingContext2D,
  frameId: FrameId,
  width: number,
  height: number,
) {
  const spec = FRAME_SPECS[frameId];
  const scaleFactor = width / 600;

  // Base fill
  ctx.fillStyle = spec.baseColor;
  ctx.fillRect(0, 0, width, height);

  if (frameId.startsWith('solid-') || frameId === 'custom-png') {
    // Subtle archival hairline border on light/dark solid frames
    const isDark = frameId === 'solid-black';
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(24,24,27,0.06)';
    ctx.lineWidth = Math.max(1, 2 * scaleFactor);
    const inset = 14 * scaleFactor;
    ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
    return;
  }

  if (frameId === 'floral-daisy') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#FFFBEB');
    grad.addColorStop(0.5, '#FEF9E7');
    grad.addColorStop(1, '#ECFDF5');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const rand = mulberry32(4211);
    // Soft sage foliage circles along borders
    ctx.fillStyle = 'rgba(134, 239, 172, 0.28)';
    for (let i = 0; i < 26; i++) {
      const edge = i % 4;
      let x = rand() * width;
      let y = rand() * height;
      if (edge === 0) x = rand() * width * 0.14;
      if (edge === 1) x = width - rand() * width * 0.14;
      if (edge === 2) y = rand() * height * 0.08;
      if (edge === 3) y = height - rand() * height * 0.18;
      ctx.beginPath();
      ctx.arc(x, y, (14 + rand() * 24) * scaleFactor, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp daisies around perimeter and footer
    const daisyPositions: Array<[number, number, number]> = [
      [0.06, 0.03, 26],
      [0.93, 0.04, 30],
      [0.04, 0.28, 22],
      [0.96, 0.34, 24],
      [0.05, 0.62, 26],
      [0.95, 0.68, 22],
      [0.11, 0.91, 32],
      [0.88, 0.92, 34],
      [0.24, 0.96, 20],
      [0.76, 0.95, 22],
    ];
    for (const [nx, ny, r] of daisyPositions) {
      drawDaisyBlossom(
        ctx,
        nx * width,
        ny * height,
        r * scaleFactor,
        rand() * Math.PI,
        '#FFFFFF',
        '#F59E0B',
      );
    }
    return;
  }

  if (frameId === 'floral-sakura') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#FFF1F2');
    grad.addColorStop(0.5, '#FFE4E6');
    grad.addColorStop(1, '#FCE7F3');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle diagonal branch line top-right & bottom-left
    ctx.strokeStyle = 'rgba(136, 19, 55, 0.24)';
    ctx.lineWidth = Math.max(2, 3.5 * scaleFactor);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(width * 0.68, 0);
    ctx.quadraticCurveTo(width * 0.85, height * 0.07, width, height * 0.04);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, height * 0.86);
    ctx.quadraticCurveTo(width * 0.2, height * 0.92, width * 0.34, height);
    ctx.stroke();

    const rand = mulberry32(8831);
    const blossoms: Array<[number, number, number]> = [
      [0.88, 0.03, 34],
      [0.76, 0.02, 22],
      [0.08, 0.04, 26],
      [0.95, 0.42, 24],
      [0.04, 0.56, 24],
      [0.14, 0.9, 36],
      [0.26, 0.95, 22],
      [0.88, 0.91, 32],
    ];
    for (const [nx, ny, r] of blossoms) {
      drawSakuraBlossom(ctx, nx * width, ny * height, r * scaleFactor, rand() * Math.PI * 2);
    }

    // Floating falling petals
    ctx.fillStyle = 'rgba(244, 114, 182, 0.45)';
    for (let i = 0; i < 20; i++) {
      const px = rand() * width;
      const py = rand() * height;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rand() * Math.PI);
      ctx.beginPath();
      ctx.ellipse(0, 0, 5 * scaleFactor, 11 * scaleFactor, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    return;
  }

  if (frameId === 'floral-botanical') {
    ctx.fillStyle = '#F2F5F0';
    ctx.fillRect(0, 0, width, height);

    // Subtle paper grain dots
    const rand = mulberry32(3197);
    ctx.fillStyle = 'rgba(47, 72, 56, 0.04)';
    for (let i = 0; i < 160; i++) {
      ctx.fillRect(rand() * width, rand() * height, 2 * scaleFactor, 2 * scaleFactor);
    }

    // Fine architectural double border
    ctx.strokeStyle = 'rgba(47, 72, 56, 0.25)';
    ctx.lineWidth = Math.max(1, 1.8 * scaleFactor);
    const m = 18 * scaleFactor;
    ctx.strokeRect(m, m, width - m * 2, height - m * 2);

    // Line-art botanical sprigs on corners & sides
    const ink = 'rgba(47, 72, 56, 0.58)';
    drawBotanicalSprig(ctx, width * 0.02, height * 0.14, 175 * scaleFactor, 0.42, ink);
    drawBotanicalSprig(ctx, width * 0.98, height * 0.16, 175 * scaleFactor, -0.45, ink);
    drawBotanicalSprig(ctx, width * 0.02, height * 0.97, 210 * scaleFactor, 0.52, ink);
    drawBotanicalSprig(ctx, width * 0.98, height * 0.97, 210 * scaleFactor, -0.52, ink);
    return;
  }

  if (frameId === 'abstract-organic') {
    ctx.fillStyle = '#FAF5EE';
    ctx.fillRect(0, 0, width, height);

    // Matisse-inspired organic blobs along edges and footer
    const drawBlob = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      rot: number,
      color: string,
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -ry);
      ctx.bezierCurveTo(rx * 1.15, -ry * 0.85, rx * 1.1, ry * 0.7, rx * 0.15, ry);
      ctx.bezierCurveTo(-rx * 0.9, ry * 1.15, -rx * 1.1, -ry * 0.4, 0, -ry);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    drawBlob(width * 0.08, height * 0.05, 110 * scaleFactor, 95 * scaleFactor, 0.3, '#E8C5A5');
    drawBlob(width * 0.94, height * 0.12, 95 * scaleFactor, 130 * scaleFactor, -0.4, '#C8D8C2');
    drawBlob(width * 0.04, height * 0.52, 85 * scaleFactor, 120 * scaleFactor, 0.6, '#F2D0B6');
    drawBlob(width * 0.96, height * 0.68, 95 * scaleFactor, 115 * scaleFactor, -0.2, '#D9A78B');
    drawBlob(width * 0.14, height * 0.93, 135 * scaleFactor, 95 * scaleFactor, -0.3, '#C7D3C0');
    drawBlob(width * 0.86, height * 0.94, 125 * scaleFactor, 90 * scaleFactor, 0.4, '#E7B99D');

    // Fine organic contour strokes
    ctx.strokeStyle = 'rgba(124, 45, 18, 0.25)';
    ctx.lineWidth = Math.max(1.5, 2.5 * scaleFactor);
    ctx.beginPath();
    ctx.moveTo(width * 0.04, height * 0.88);
    ctx.bezierCurveTo(width * 0.28, height * 0.83, width * 0.72, height * 0.98, width * 0.96, height * 0.89);
    ctx.stroke();
    return;
  }

  if (frameId === 'abstract-aura') {
    // Deep luminous studio aura gradient mesh
    ctx.fillStyle = '#181426';
    ctx.fillRect(0, 0, width, height);

    const drawAura = (cx: number, cy: number, r: number, inner: string, outer: string) => {
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, inner);
      grad.addColorStop(0.55, outer);
      grad.addColorStop(1, 'rgba(24, 20, 38, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    };

    drawAura(width * 0.15, height * 0.12, width * 0.95, 'rgba(244, 114, 182, 0.75)', 'rgba(192, 132, 252, 0.25)');
    drawAura(width * 0.88, height * 0.45, width * 0.9, 'rgba(56, 189, 248, 0.65)', 'rgba(99, 102, 241, 0.2)');
    drawAura(width * 0.25, height * 0.88, width * 1.0, 'rgba(251, 146, 60, 0.7)', 'rgba(244, 63, 94, 0.25)');
    drawAura(width * 0.85, height * 0.92, width * 0.75, 'rgba(167, 139, 250, 0.6)', 'rgba(59, 130, 246, 0.12)');

    // Subtle filmic dust specs
    const rand = mulberry32(9901);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    for (let i = 0; i < 90; i++) {
      ctx.beginPath();
      ctx.arc(rand() * width, rand() * height, (0.8 + rand() * 1.4) * scaleFactor, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (frameId === 'abstract-terrazzo') {
    ctx.fillStyle = '#F4F1EA';
    ctx.fillRect(0, 0, width, height);

    const rand = mulberry32(7331);
    const chipPalette = [
      '#D97757',
      '#2F4858',
      '#E2B76E',
      '#8DA399',
      '#C9ADA7',
      '#4A4E69',
      '#D6CFC2',
    ];

    const chipCount = Math.round(135 * (height / 1800) * (width / 600));
    for (let i = 0; i < chipCount; i++) {
      const cx = rand() * width;
      const cy = rand() * height;
      const size = (10 + rand() * 24) * scaleFactor;
      const vertices = 4 + Math.floor(rand() * 3);
      ctx.fillStyle = chipPalette[Math.floor(rand() * chipPalette.length)];
      ctx.beginPath();
      for (let v = 0; v < vertices; v++) {
        const angle = (v / vertices) * Math.PI * 2 + rand() * 0.5;
        const rad = size * (0.55 + rand() * 0.55);
        const vx = cx + Math.cos(angle) * rad;
        const vy = cy + Math.sin(angle) * rad;
        if (v === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
}

export function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar untuk render canvas.'));
    img.src = src;
  });
}

export interface RenderStripParams {
  layoutId: LayoutId;
  frameId: FrameId;
  filterId: FilterId;
  photos: Array<CapturedSlotPhoto | null>;
  caption: string;
  includeDate: boolean;
  dateText: string;
  customOverlayDataUrl?: string | null;
  scale?: number; // 1 = full 300 DPI, e.g. 0.35 for fast live preview
}

/**
 * Renders a complete photobooth strip/4R/pocket image onto an HTML5 Canvas
 * at exact 300 DPI (or scaled down for fast UI preview), applying:
 * - Procedural frame background
 * - Exact object-fit: cover cropping per slot
 * - Mirror transform matching capture state
 * - Real-time selected filter
 * - Optional transparent PNG custom overlay
 * - Auto-contrast caption & date typography
 */
export async function renderStripToDataUrl(params: RenderStripParams): Promise<string> {
  const {
    layoutId,
    frameId,
    filterId,
    photos,
    caption,
    includeDate,
    dateText,
    customOverlayDataUrl,
    scale = 1,
  } = params;

  const spec = LAYOUT_SPECS[layoutId];
  const width = Math.round(spec.width * scale);
  const height = Math.round(spec.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung HTML5 Canvas 2D.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  try {
    // 1. Procedural Frame Background
    drawProceduralFrameBackground(ctx, frameId, width, height);

    // 2. Photo Slots (with object-fit: cover, mirror, filter, and software exposure)
    const frameSpec = FRAME_SPECS[frameId];
    const isDarkFrame = frameId === 'solid-black' || frameId === 'abstract-aura';

    for (let i = 0; i < spec.slots.length; i++) {
      const slot = spec.slots[i];
      const sx = slot.x * scale;
      const sy = slot.y * scale;
      const sw = slot.w * scale;
      const sh = slot.h * scale;
      const sr = slot.radius * scale;
      const photo = photos[i];

      ctx.save();
      drawRoundedRectPath(ctx, sx, sy, sw, sh, sr);
      ctx.clip();

      if (photo?.dataUrl) {
        try {
          const img = await loadHtmlImage(photo.dataUrl);
          const crop = computeCoverCrop(
            img.naturalWidth || img.width,
            img.naturalHeight || img.height,
            sw,
            sh,
          );

          // Apply active filter combined with any software exposure EV compensation
          const photoFilterCss = buildCombinedFilterCss(filterId, photo.exposureEv ?? 0);
          ctx.filter = photoFilterCss;

          if (photo.mirrored) {
            ctx.translate(sx + sw, sy);
            ctx.scale(-1, 1);
            ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, sw, sh);
          } else {
            ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, sx, sy, sw, sh);
          }
          ctx.filter = 'none';
        } catch {
          ctx.fillStyle = isDarkFrame ? '#27272A' : '#E4E4E7';
          ctx.fillRect(sx, sy, sw, sh);
        }
      } else {
        // Empty slot placeholder (for live preview before all shots are captured)
        ctx.fillStyle = isDarkFrame ? 'rgba(255,255,255,0.08)' : 'rgba(24,24,27,0.07)';
        ctx.fillRect(sx, sy, sw, sh);
        ctx.fillStyle = isDarkFrame ? 'rgba(255,255,255,0.38)' : 'rgba(24,24,27,0.38)';
        ctx.font = `600 ${Math.round(32 * scale)}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`Pose ${i + 1}`, sx + sw / 2, sy + sh / 2);
      }

      ctx.restore();

      // Subtle crisp inner photo frame line
      ctx.save();
      drawRoundedRectPath(ctx, sx, sy, sw, sh, sr);
      ctx.strokeStyle = isDarkFrame ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';
      ctx.lineWidth = Math.max(1, 1.5 * scale);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Optional Custom Transparent PNG Overlay (sits crisply above photos)
    if (frameId === 'custom-png' && customOverlayDataUrl) {
      try {
        const overlayImg = await loadHtmlImage(customOverlayDataUrl);
        ctx.drawImage(overlayImg, 0, 0, width, height);
      } catch {
        // Keep base frame if custom overlay fails
      }
    }

    // 4. Footer Caption & Optional Date with Auto-Contrast Color
    const trimmedCaption = caption.trim();
    const showDate = includeDate && dateText.trim().length > 0;

    if (trimmedCaption || showDate) {
      const contrast = getContrastTextColor(frameSpec.baseColor);
      const footerCenterY = (spec.footerY + spec.footerHeight * 0.48) * scale;
      const isWide = spec.width >= 900;
      const captionFontSize = Math.round((isWide ? 42 : 31) * scale);
      const dateFontSize = Math.round((isWide ? 24 : 19) * scale);

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (trimmedCaption && showDate) {
        ctx.fillStyle = contrast.primary;
        ctx.font = `600 ${captionFontSize}px "Fraunces", Georgia, serif`;
        ctx.fillText(trimmedCaption, width / 2, footerCenterY - 18 * scale, width - 84 * scale);

        ctx.fillStyle = contrast.secondary;
        ctx.font = `500 ${dateFontSize}px "JetBrains Mono", monospace`;
        ctx.fillText(dateText, width / 2, footerCenterY + 28 * scale, width - 84 * scale);
      } else if (trimmedCaption) {
        ctx.fillStyle = contrast.primary;
        ctx.font = `600 ${captionFontSize}px "Fraunces", Georgia, serif`;
        ctx.fillText(trimmedCaption, width / 2, footerCenterY, width - 84 * scale);
      } else if (showDate) {
        ctx.fillStyle = contrast.secondary;
        ctx.font = `500 ${Math.round(dateFontSize * 1.15)}px "JetBrains Mono", monospace`;
        ctx.fillText(dateText, width / 2, footerCenterY, width - 84 * scale);
      }

      ctx.restore();
    }

    return canvas.toDataURL('image/png');
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Generates a small procedural thumbnail data URL for a frame selector tile.
 */
export function renderFrameSwatchDataUrl(frameId: FrameId): string {
  const canvas = document.createElement('canvas');
  canvas.width = 120;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  drawProceduralFrameBackground(ctx, frameId, 120, 160);

  // Subtle mini photo cutouts so users clearly recognize frame layout
  const isDark = frameId === 'solid-black' || frameId === 'abstract-aura';
  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(24,24,27,0.11)';
  drawRoundedRectPath(ctx, 18, 18, 84, 50, 4);
  ctx.fill();
  drawRoundedRectPath(ctx, 18, 76, 84, 50, 4);
  ctx.fill();

  return canvas.toDataURL('image/png');
}

/**
 * Composes an exact 300 DPI 4R print sheet (1200 x 1800 px) with optional thin cut lines.
 */
export async function renderPrint4RSheetToDataUrl(
  planItem: PrintSheetPlanItem,
  showCutLines: boolean,
): Promise<string> {
  const W = 1200;
  const H = 1800;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal membuat canvas lembar cetak 4R.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  try {
    if (planItem.arrangement === '4r-full') {
      const img = await loadHtmlImage(planItem.slots[0].dataUrl);
      ctx.drawImage(img, 0, 0, W, H);
      return canvas.toDataURL('image/png');
    }

    if (planItem.arrangement === 'strip-2up') {
      const leftImg = await loadHtmlImage(planItem.slots[0].dataUrl);
      const rightImg = await loadHtmlImage(planItem.slots[1].dataUrl);

      ctx.drawImage(leftImg, 0, 0, 600, 1800);
      ctx.drawImage(rightImg, 600, 0, 600, 1800);

      if (showCutLines) {
        ctx.save();
        ctx.strokeStyle = 'rgba(113, 113, 122, 0.55)';
        ctx.lineWidth = 2;
        ctx.setLineDash([12, 10]);
        ctx.beginPath();
        ctx.moveTo(600, 0);
        ctx.lineTo(600, 1800);
        ctx.stroke();

        // Solid top & bottom scissor guides
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(24, 24, 27, 0.65)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(600, 0);
        ctx.lineTo(600, 28);
        ctx.moveTo(600, 1772);
        ctx.lineTo(600, 1800);
        ctx.stroke();
        ctx.restore();
      }
      return canvas.toDataURL('image/png');
    }

    // pocket-2up: Each pocket strip is 900x1200 -> rotate 90 deg to 1200x900, stacked vertically!
    const topImg = await loadHtmlImage(planItem.slots[0].dataUrl);
    const bottomImg = await loadHtmlImage(planItem.slots[1].dataUrl);

    const drawRotatedPocket = (img: HTMLImageElement, offsetY: number) => {
      ctx.save();
      ctx.translate(W / 2, offsetY + 450);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -450, -600, 900, 1200);
      ctx.restore();
    };

    drawRotatedPocket(topImg, 0);
    drawRotatedPocket(bottomImg, 900);

    if (showCutLines) {
      ctx.save();
      ctx.strokeStyle = 'rgba(113, 113, 122, 0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.moveTo(0, 900);
      ctx.lineTo(1200, 900);
      ctx.stroke();
      ctx.restore();
    }

    return canvas.toDataURL('image/png');
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Inspects binary magic bytes to verify actual image content (PNG, JPEG, WebP, GIF).
 * Prevents corrupted downloads if an ISP or proxy returns an HTTP 200 HTML/text page.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  // GIF: GIF8
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return 'image/gif';
  }

  return null;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Format DataURL tidak valid untuk konversi biner.');
  }

  const header = dataUrl.slice(0, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/^data:([^;,]+)/i);
  const mime = mimeMatch && mimeMatch[1] ? mimeMatch[1].trim() : 'image/png';
  const isBase64 = /;base64$/i.test(header) || header.toLowerCase().includes(';base64');

  if (!isBase64) {
    const decoded = decodeURIComponent(payload);
    const bytes = new TextEncoder().encode(decoded);
    return new Blob([bytes], { type: mime });
  }

  // Strip any whitespace/newlines so atob never fails or produces corrupted bytes
  const cleanBase64 = payload.replace(/\s+/g, '');
  const binary = atob(cleanBase64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([buffer], { type: mime });
}

export function dataUrlToFile(dataUrl: string, filename: string): File {
  const blob = dataUrlToBlob(dataUrl);
  return new File([blob], filename, { type: blob.type || 'image/png' });
}

/**
 * Triggers a clean binary Blob download optimized for Chrome Android DownloadManager.
 * Keeps the object URL alive for 60s so async Android downloads and re-download prompts
 * never encounter a prematurely revoked blob URL.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const typedBlob =
    blob.type && blob.type.trim().length > 0
      ? blob
      : new Blob([blob], { type: 'image/png' });

  const url = URL.createObjectURL(typedBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();

  window.setTimeout(() => {
    if (a.parentNode) {
      a.parentNode.removeChild(a);
    }
  }, 150);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

export function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const blob = dataUrlToBlob(dataUrl);
  triggerBlobDownload(blob, filename);
}
