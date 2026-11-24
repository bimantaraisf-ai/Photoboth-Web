import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { FaceArEffectId, VirtualBackgroundId } from '../types/visionEffects';
import { computeCoverCrop } from './layoutMath';

export interface FaceGeometry {
  leftEye: { x: number; y: number };
  rightEye: { x: number; y: number };
  midEyes: { x: number; y: number };
  forehead: { x: number; y: number };
  noseTip: { x: number; y: number };
  chin: { x: number; y: number };
  leftCheek: { x: number; y: number };
  rightCheek: { x: number; y: number };
  eyeDistance: number;
  rollAngle: number; // in radians
  faceWidth: number;
  faceHeight: number;
}

/**
 * Calculates key geometric facial landmarks and orientations from MediaPipe FaceLandmarker.
 * Landmark indices correspond to the canonical 468/478 face mesh points.
 */
export function calculateFaceGeometry(
  landmarks: NormalizedLandmark[],
  canvasWidth: number,
  canvasHeight: number,
): FaceGeometry {
  const getPoint = (idx: number) => {
    const lm = landmarks[idx] ?? landmarks[0] ?? { x: 0.5, y: 0.5 };
    return {
      x: lm.x * canvasWidth,
      y: lm.y * canvasHeight,
    };
  };

  // Canonical MediaPipe FaceMesh indices
  // Left eye pupil/center (idx 468 or average 33 & 133)
  const leftEyeOuter = getPoint(33);
  const leftEyeInner = getPoint(133);
  const leftEye = landmarks.length > 468
    ? getPoint(468)
    : { x: (leftEyeOuter.x + leftEyeInner.x) / 2, y: (leftEyeOuter.y + leftEyeInner.y) / 2 };

  // Right eye pupil/center (idx 473 or average 263 & 362)
  const rightEyeInner = getPoint(263);
  const rightEyeOuter = getPoint(362);
  const rightEye = landmarks.length > 473
    ? getPoint(473)
    : { x: (rightEyeInner.x + rightEyeOuter.x) / 2, y: (rightEyeInner.y + rightEyeOuter.y) / 2 };

  // Midpoint between eyes / top of nose bridge (idx 168)
  const midEyes = getPoint(168);

  // Forehead top center (idx 10)
  const forehead = getPoint(10);

  // Nose tip (idx 1)
  const noseTip = getPoint(1);

  // Chin bottom (idx 152)
  const chin = getPoint(152);

  // Cheeks (left cheek idx 116 / 234, right cheek idx 345 / 454)
  const leftCheek = getPoint(116);
  const rightCheek = getPoint(345);
  const leftTemple = getPoint(234);
  const rightTemple = getPoint(454);

  const dx = rightEye.x - leftEye.x;
  const dy = rightEye.y - leftEye.y;
  const eyeDistance = Math.max(10, Math.hypot(dx, dy));
  const rollAngle = Math.atan2(dy, dx);

  const faceWidth = Math.max(
    eyeDistance * 2.1,
    Math.hypot(rightTemple.x - leftTemple.x, rightTemple.y - leftTemple.y),
  );
  const faceHeight = Math.max(
    eyeDistance * 1.5,
    Math.hypot(chin.x - forehead.x, chin.y - forehead.y),
  );

  return {
    leftEye,
    rightEye,
    midEyes,
    forehead,
    noseTip,
    chin,
    leftCheek,
    rightCheek,
    eyeDistance,
    rollAngle,
    faceWidth,
    faceHeight,
  };
}

/* =========================================================================
   PROCEDURAL BACKGROUND RENDERERS
   ========================================================================= */

/**
 * Draws realistic velvet red photobox curtain with vertical fabric folds.
 */
export function drawStudioRedCurtain(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  // Base deep velvet red background
  const baseGrad = ctx.createLinearGradient(0, 0, 0, height);
  baseGrad.addColorStop(0, '#500724');
  baseGrad.addColorStop(0.5, '#7f1d1d');
  baseGrad.addColorStop(1, '#450a0a');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // Procedural curtain folds (vertical waves of light and shadow)
  const folds = 12;
  const foldWidth = width / folds;
  for (let i = 0; i < folds; i++) {
    const x = i * foldWidth;
    const foldGrad = ctx.createLinearGradient(x, 0, x + foldWidth, 0);
    foldGrad.addColorStop(0, 'rgba(0, 0, 0, 0.55)'); // shadow crease
    foldGrad.addColorStop(0.35, 'rgba(244, 63, 94, 0.28)'); // soft red highlight
    foldGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.18)'); // crest sheen
    foldGrad.addColorStop(0.65, 'rgba(244, 63, 94, 0.28)');
    foldGrad.addColorStop(1, 'rgba(0, 0, 0, 0.55)'); // shadow crease

    ctx.fillStyle = foldGrad;
    ctx.fillRect(x, 0, foldWidth, height);
  }

  // Soft perimeter vignette
  const vignette = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.35,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.75,
  );
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.65)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Draws bright pastel blue studio seamless background.
 */
export function drawPastelBlue(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.35,
    Math.min(width, height) * 0.1,
    width * 0.5,
    height * 0.45,
    Math.max(width, height) * 0.8,
  );
  grad.addColorStop(0, '#e0f2fe');
  grad.addColorStop(0.4, '#bae6fd');
  grad.addColorStop(0.75, '#7dd3fc');
  grad.addColorStop(1, '#38bdf8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Draws sweet aesthetic pink studio background.
 */
export function drawAestheticPink(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.35,
    Math.min(width, height) * 0.1,
    width * 0.5,
    height * 0.45,
    Math.max(width, height) * 0.8,
  );
  grad.addColorStop(0, '#fdf2f8');
  grad.addColorStop(0.4, '#fce7f3');
  grad.addColorStop(0.75, '#f472b6');
  grad.addColorStop(1, '#ec4899');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Draws neutral professional studio gray paper seamless backdrop.
 */
export function drawStudioGray(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.4,
    Math.min(width, height) * 0.1,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.78,
  );
  grad.addColorStop(0, '#f4f4f5');
  grad.addColorStop(0.45, '#d4d4d8');
  grad.addColorStop(0.85, '#71717a');
  grad.addColorStop(1, '#3f3f46');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Draws soft blurred background from the camera video frame.
 */
export function drawBlurBackground(
  ctx: CanvasRenderingContext2D,
  video: CanvasImageSource,
  width: number,
  height: number,
): void {
  ctx.save();
  try {
    ctx.filter = 'blur(18px) brightness(0.88)';
    ctx.drawImage(video, -20, -20, width + 40, height + 40);
  } catch {
    ctx.filter = 'none';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(video, 0, 0, width, height);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(0, 0, width, height);
  } finally {
    ctx.filter = 'none';
    ctx.restore();
  }
}

/**
 * Draws user-uploaded custom background with cover crop.
 */
export function drawCustomBackground(
  ctx: CanvasRenderingContext2D,
  customImage: HTMLImageElement,
  width: number,
  height: number,
): void {
  const iw = customImage.naturalWidth || customImage.width;
  const ih = customImage.naturalHeight || customImage.height;
  if (!iw || !ih) return;

  const crop = computeCoverCrop(iw, ih, width, height);
  ctx.drawImage(customImage, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);
}

/* =========================================================================
   PURE CANVAS 2D AR FACE ACCESSORY RENDERERS
   ========================================================================= */

/**
 * 1. Sunglasses: Sleek dark sunglasses with reflection glints and bridge.
 */
export function drawSunglasses(
  ctx: CanvasRenderingContext2D,
  geo: FaceGeometry,
): void {
  const { midEyes, eyeDistance, rollAngle } = geo;
  ctx.save();
  ctx.translate(midEyes.x, midEyes.y);
  ctx.rotate(rollAngle);

  const lensW = eyeDistance * 0.95;
  const lensH = eyeDistance * 0.62;
  const halfGap = eyeDistance * 0.12;
  const radius = lensH * 0.32;

  // Frame outer shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 4;

  const drawLens = (cx: number) => {
    ctx.beginPath();
    ctx.roundRect(cx - lensW / 2, -lensH / 2, lensW, lensH, radius);
    ctx.closePath();

    // Dark sleek gradient lens
    const lensGrad = ctx.createLinearGradient(0, -lensH / 2, 0, lensH / 2);
    lensGrad.addColorStop(0, '#27272a');
    lensGrad.addColorStop(0.4, '#18181b');
    lensGrad.addColorStop(1, '#09090b');
    ctx.fillStyle = lensGrad;
    ctx.fill();

    // Outer frame stroke
    ctx.lineWidth = Math.max(3, eyeDistance * 0.08);
    ctx.strokeStyle = '#09090b';
    ctx.stroke();

    // Shiny reflection glint
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(cx - lensW * 0.38, -lensH * 0.55);
    ctx.lineTo(cx - lensW * 0.1, -lensH * 0.55);
    ctx.lineTo(cx - lensW * 0.32, lensH * 0.55);
    ctx.lineTo(cx - lensW * 0.6, lensH * 0.55);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fill();
    ctx.restore();
  };

  // Left and Right Lenses
  drawLens(-eyeDistance / 2);
  drawLens(eyeDistance / 2);

  // Connecting Nose Bridge
  ctx.beginPath();
  ctx.moveTo(-halfGap, -lensH * 0.15);
  ctx.quadraticCurveTo(0, -lensH * 0.28, halfGap, -lensH * 0.15);
  ctx.lineWidth = Math.max(3.5, eyeDistance * 0.09);
  ctx.strokeStyle = '#18181b';
  ctx.stroke();

  // Temples going outwards
  ctx.lineWidth = Math.max(3, eyeDistance * 0.07);
  ctx.beginPath();
  ctx.moveTo(-eyeDistance / 2 - lensW / 2, -lensH * 0.2);
  ctx.lineTo(-eyeDistance / 2 - lensW / 2 - eyeDistance * 0.25, -lensH * 0.25);
  ctx.moveTo(eyeDistance / 2 + lensW / 2, -lensH * 0.2);
  ctx.lineTo(eyeDistance / 2 + lensW / 2 + eyeDistance * 0.25, -lensH * 0.25);
  ctx.stroke();

  ctx.restore();
}

/**
 * 2. Heart Glasses: Translucent aesthetic pink heart sunglasses.
 */
export function drawHeartGlasses(
  ctx: CanvasRenderingContext2D,
  geo: FaceGeometry,
): void {
  const { midEyes, eyeDistance, rollAngle } = geo;
  ctx.save();
  ctx.translate(midEyes.x, midEyes.y);
  ctx.rotate(rollAngle);

  const heartScale = eyeDistance * 0.016;

  const drawHeart = (cx: number, cy: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(heartScale, heartScale);

    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.bezierCurveTo(-20, -18, -38, 8, 0, 36);
    ctx.bezierCurveTo(38, 8, 20, -18, 0, 8);
    ctx.closePath();

    // Translucent pink lens
    ctx.fillStyle = 'rgba(244, 63, 94, 0.72)';
    ctx.fill();

    // Hot pink glossy border
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#e11d48';
    ctx.stroke();

    // Cute glint highlight
    ctx.beginPath();
    ctx.ellipse(-14, 2, 7, 3, -Math.PI / 4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fill();

    ctx.restore();
  };

  drawHeart(-eyeDistance * 0.5, -eyeDistance * 0.1);
  drawHeart(eyeDistance * 0.5, -eyeDistance * 0.1);

  // Connecting bridge
  ctx.beginPath();
  ctx.moveTo(-eyeDistance * 0.15, -eyeDistance * 0.05);
  ctx.quadraticCurveTo(0, -eyeDistance * 0.12, eyeDistance * 0.15, -eyeDistance * 0.05);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#e11d48';
  ctx.stroke();

  ctx.restore();
}

/**
 * 3. Cat Ears: Cute cat ears with pink inner fluff.
 */
export function drawCatEars(
  ctx: CanvasRenderingContext2D,
  geo: FaceGeometry,
): void {
  const { forehead, eyeDistance, rollAngle, faceHeight } = geo;
  ctx.save();
  ctx.translate(forehead.x, forehead.y);
  ctx.rotate(rollAngle);

  const earSpread = eyeDistance * 0.78;
  const earW = eyeDistance * 0.65;
  const earH = faceHeight * 0.48;

  const drawEar = (side: 1 | -1) => {
    const baseX = side * earSpread;
    const baseY = -faceHeight * 0.12;

    // Outer ear
    ctx.beginPath();
    ctx.moveTo(baseX - (side * earW) / 2, baseY);
    ctx.quadraticCurveTo(
      baseX - (side * earW) * 0.2,
      baseY - earH * 0.8,
      baseX + (side * earW) * 0.1,
      baseY - earH,
    );
    ctx.quadraticCurveTo(
      baseX + (side * earW) * 0.45,
      baseY - earH * 0.5,
      baseX + (side * earW) / 2,
      baseY,
    );
    ctx.closePath();

    ctx.fillStyle = '#27272a';
    ctx.shadowColor = 'rgba(0,0,0,0.3)';
    ctx.shadowBlur = 6;
    ctx.fill();

    // Inner pink fluff
    ctx.beginPath();
    ctx.moveTo(baseX - (side * earW) * 0.28, baseY - 4);
    ctx.quadraticCurveTo(
      baseX - (side * earW) * 0.05,
      baseY - earH * 0.7,
      baseX + (side * earW) * 0.08,
      baseY - earH * 0.82,
    );
    ctx.quadraticCurveTo(
      baseX + (side * earW) * 0.32,
      baseY - earH * 0.45,
      baseX + (side * earW) * 0.32,
      baseY - 4,
    );
    ctx.closePath();

    ctx.fillStyle = '#f472b6';
    ctx.shadowBlur = 0;
    ctx.fill();
  };

  // Thin cute headband connecting them
  ctx.beginPath();
  ctx.ellipse(0, -faceHeight * 0.08, earSpread, faceHeight * 0.12, 0, Math.PI, 0);
  ctx.lineWidth = Math.max(2.5, eyeDistance * 0.04);
  ctx.strokeStyle = '#3f3f46';
  ctx.stroke();

  drawEar(-1);
  drawEar(1);

  ctx.restore();
}

/**
 * 4. Bunny Ears: Tall playful bunny ears.
 */
export function drawBunnyEars(
  ctx: CanvasRenderingContext2D,
  geo: FaceGeometry,
): void {
  const { forehead, eyeDistance, rollAngle, faceHeight } = geo;
  ctx.save();
  ctx.translate(forehead.x, forehead.y);
  ctx.rotate(rollAngle);

  const earSpread = eyeDistance * 0.52;
  const earW = eyeDistance * 0.48;
  const earH = faceHeight * 0.82;

  const drawBunnyEar = (side: 1 | -1, bendAngle: number) => {
    ctx.save();
    ctx.translate(side * earSpread, -faceHeight * 0.1);
    ctx.rotate(bendAngle);

    // Outer ear (soft warm white)
    ctx.beginPath();
    ctx.ellipse(0, -earH / 2, earW / 2, earH / 2, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#e2e8f0';
    ctx.stroke();

    // Inner ear (soft pastel pink)
    ctx.beginPath();
    ctx.ellipse(0, -earH / 2, earW * 0.28, earH * 0.38, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#fbcfe8';
    ctx.shadowBlur = 0;
    ctx.fill();

    ctx.restore();
  };

  drawBunnyEar(-1, -0.12);
  drawBunnyEar(1, 0.15);

  ctx.restore();
}

/**
 * 5. Flower Crown: Elegant cherry blossom and daisy flower crown.
 */
export function drawFlowerCrown(
  ctx: CanvasRenderingContext2D,
  geo: FaceGeometry,
): void {
  const { forehead, eyeDistance, rollAngle } = geo;
  ctx.save();
  ctx.translate(forehead.x, forehead.y);
  ctx.rotate(rollAngle);

  const crownWidth = eyeDistance * 2.2;
  const crownY = -eyeDistance * 0.28;

  // Vine band
  ctx.beginPath();
  ctx.ellipse(0, crownY, crownWidth / 2, eyeDistance * 0.25, 0, Math.PI * 0.85, Math.PI * 0.15, true);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#15803d';
  ctx.stroke();

  // Draw a 5-petal flower
  const drawFlower = (
    cx: number,
    cy: number,
    size: number,
    petalColor: string,
    centerColor: string,
  ) => {
    ctx.save();
    ctx.translate(cx, cy);

    // 5 Petals
    for (let p = 0; p < 5; p++) {
      const angle = (p * Math.PI * 2) / 5;
      const px = Math.cos(angle) * (size * 0.55);
      const py = Math.sin(angle) * (size * 0.55);
      ctx.beginPath();
      ctx.arc(px, py, size * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = petalColor;
      ctx.fill();
    }

    // Flower Center
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = centerColor;
    ctx.fill();

    ctx.restore();
  };

  // Leaves & Flowers along the arc
  const flowers = [
    { x: -crownWidth * 0.42, y: crownY + 8, s: eyeDistance * 0.24, p: '#fbcfe8', c: '#fef08a' },
    { x: -crownWidth * 0.22, y: crownY - 6, s: eyeDistance * 0.3, p: '#ffffff', c: '#fde047' },
    { x: 0, y: crownY - 12, s: eyeDistance * 0.36, p: '#f472b6', c: '#fef08a' },
    { x: crownWidth * 0.22, y: crownY - 6, s: eyeDistance * 0.3, p: '#ffffff', c: '#fde047' },
    { x: crownWidth * 0.42, y: crownY + 8, s: eyeDistance * 0.24, p: '#fbcfe8', c: '#fef08a' },
  ];

  for (const f of flowers) {
    drawFlower(f.x, f.y, f.s, f.p, f.c);
  }

  ctx.restore();
}

/**
 * 6. Blush & Sparkles: Rosy cheeks with gently animated twinkling sparkles.
 */
export function drawBlushAndSparkles(
  ctx: CanvasRenderingContext2D,
  geo: FaceGeometry,
  timeMs: number,
): void {
  const { leftCheek, rightCheek, eyeDistance } = geo;
  const blushRadius = eyeDistance * 0.45;

  const drawBlush = (cx: number, cy: number) => {
    ctx.save();
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, blushRadius);
    grad.addColorStop(0, 'rgba(244, 114, 182, 0.45)');
    grad.addColorStop(0.5, 'rgba(251, 113, 133, 0.28)');
    grad.addColorStop(1, 'rgba(251, 113, 133, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, blushRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawBlush(leftCheek.x, leftCheek.y);
  drawBlush(rightCheek.x, rightCheek.y);

  // Twinkling 4-point star sparkles
  const drawSparkle = (cx: number, cy: number, baseSize: number, phase: number) => {
    ctx.save();
    const pulse = 0.8 + 0.3 * Math.sin((timeMs / 250) + phase);
    const size = baseSize * pulse;

    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.quadraticCurveTo(0, 0, size, 0);
    ctx.quadraticCurveTo(0, 0, 0, size);
    ctx.quadraticCurveTo(0, 0, -size, 0);
    ctx.quadraticCurveTo(0, 0, 0, -size);
    ctx.closePath();

    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(253, 224, 71, 0.8)';
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.restore();
  };

  const sparkleSize = eyeDistance * 0.16;
  drawSparkle(leftCheek.x - eyeDistance * 0.15, leftCheek.y - eyeDistance * 0.08, sparkleSize, 0);
  drawSparkle(leftCheek.x + eyeDistance * 0.2, leftCheek.y + eyeDistance * 0.12, sparkleSize * 0.7, 1.5);
  drawSparkle(rightCheek.x + eyeDistance * 0.15, rightCheek.y - eyeDistance * 0.08, sparkleSize, 2.5);
  drawSparkle(rightCheek.x - eyeDistance * 0.2, rightCheek.y + eyeDistance * 0.12, sparkleSize * 0.7, 4.0);
}

/* =========================================================================
   DISPATCHER FOR FACE AR EFFECTS
   ========================================================================= */

export function renderFaceArEffect(
  ctx: CanvasRenderingContext2D,
  effectId: FaceArEffectId,
  landmarksList: NormalizedLandmark[][],
  canvasWidth: number,
  canvasHeight: number,
  timeMs: number,
): void {
  if (effectId === 'none' || landmarksList.length === 0) return;

  for (const landmarks of landmarksList) {
    if (!landmarks || landmarks.length < 10) continue;
    const geo = calculateFaceGeometry(landmarks, canvasWidth, canvasHeight);

    switch (effectId) {
      case 'sunglasses':
        drawSunglasses(ctx, geo);
        break;
      case 'heart-glasses':
        drawHeartGlasses(ctx, geo);
        break;
      case 'cat-ears':
        drawCatEars(ctx, geo);
        break;
      case 'bunny-ears':
        drawBunnyEars(ctx, geo);
        break;
      case 'flower-crown':
        drawFlowerCrown(ctx, geo);
        break;
      case 'blush-sparkles':
        drawBlushAndSparkles(ctx, geo, timeMs);
        break;
    }
  }
}

/* =========================================================================
   COMPOSITE PIPELINE
   ========================================================================= */

export interface CompositePipelineOptions {
  targetCtx: CanvasRenderingContext2D;
  video: CanvasImageSource;
  width: number;
  height: number;
  backgroundId: VirtualBackgroundId;
  customBgImage: HTMLImageElement | null;
  arEffectId: FaceArEffectId;
  faceLandmarks: NormalizedLandmark[][];
  timeMs: number;
  // Segmenter alpha mask buffer & scratch canvases for fast zero-overhead compositing
  personCanvas: HTMLCanvasElement;
  maskCanvas: HTMLCanvasElement;
  hasValidMask: boolean;
}

/**
 * Composites the full camera frame:
 * 1. Virtual Background + feathered segmented person (or raw video if background === 'none')
 * 2. AR Face Accessories
 */
export function compositeCameraFrame({
  targetCtx,
  video,
  width,
  height,
  backgroundId,
  customBgImage,
  arEffectId,
  faceLandmarks,
  timeMs,
  personCanvas,
  maskCanvas,
  hasValidMask,
}: CompositePipelineOptions): void {
  targetCtx.filter = 'none';
  targetCtx.globalCompositeOperation = 'source-over';

  if (backgroundId === 'none' || !hasValidMask) {
    // Zero background overhead / fallback: draw live video directly
    targetCtx.drawImage(video, 0, 0, width, height);
  } else {
    // 1. Draw Virtual Background on target canvas
    switch (backgroundId) {
      case 'curtain-red':
        drawStudioRedCurtain(targetCtx, width, height);
        break;
      case 'pastel-blue':
        drawPastelBlue(targetCtx, width, height);
        break;
      case 'aesthetic-pink':
        drawAestheticPink(targetCtx, width, height);
        break;
      case 'studio-gray':
        drawStudioGray(targetCtx, width, height);
        break;
      case 'blur':
        drawBlurBackground(targetCtx, video, width, height);
        break;
      case 'custom':
        if (customBgImage) {
          drawCustomBackground(targetCtx, customBgImage, width, height);
        } else {
          drawStudioRedCurtain(targetCtx, width, height);
        }
        break;
    }
    targetCtx.filter = 'none';
    targetCtx.globalCompositeOperation = 'source-over';

    // 2. Cut out subject with smooth feathered alpha mask (mask first, then source-in video)
    const personCtx = personCanvas.getContext('2d');
    if (personCtx) {
      personCtx.filter = 'none';
      personCtx.clearRect(0, 0, width, height);
      personCtx.globalCompositeOperation = 'source-over';
      personCtx.drawImage(maskCanvas, 0, 0, width, height);
      personCtx.globalCompositeOperation = 'source-in';
      personCtx.drawImage(video, 0, 0, width, height);
      personCtx.globalCompositeOperation = 'source-over';

      // 3. Draw cut-out subject cleanly over the virtual background
      targetCtx.drawImage(personCanvas, 0, 0, width, height);
      targetCtx.globalCompositeOperation = 'source-over';
    }
  }

  // 4. Render AR Face accessories
  if (arEffectId !== 'none' && faceLandmarks.length > 0) {
    targetCtx.filter = 'none';
    targetCtx.globalCompositeOperation = 'source-over';
    renderFaceArEffect(targetCtx, arEffectId, faceLandmarks, width, height, timeMs);
    targetCtx.filter = 'none';
    targetCtx.globalCompositeOperation = 'source-over';
  }
}
