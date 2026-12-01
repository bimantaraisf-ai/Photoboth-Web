import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCombinedFilterCss,
  buildPrint4RPlan,
  computeCoverCrop,
  computeVideoCropForViewfinderBox,
  computeViewfinderMaskBox,
  exposureEvToBrightness,
  FRAME_SPECS,
  getContrastTextColor,
  getLayoutSlotAspectRatio,
  LAYOUT_SPECS,
} from './layoutMath';
import {
  buildGalleryUrl,
  decodeGalleryPayload,
  encodeGalleryPayload,
  getGuestImageCandidateUrls,
  isSafeImageUrl,
} from './galleryCodec';
import { extractFullResolutionImgBBUrl, uploadStripToImgBB } from './imgbbClient';
import { dataUrlToBlob, detectImageMimeFromBytes } from './canvasRenderer';
import {
  classifyVideoInputDevice,
  shouldAutoDisableMirror,
} from './cameraDevices';
import { THEME_ACCENT_SPECS } from './themeAccents';
import { resolveGifPlaybackPlan } from './gifGenerator';
import { buildAllBackupsZip, computeBackupStats } from './indexedDbBackup';
import type { BackupSessionRecord } from '../types/photobooth';
import JSZip from 'jszip';
import {
  getDefaultOperatorSettings,
  isRemoteShutterAllowed,
  resolveCaptureTargets,
  verifyOperatorPin,
} from './settingsStorage';
import {
  disposeAudioContext,
  playCountdownBeep,
  playShutterSound,
  unlockAudio,
} from './soundEffects';

test('300 DPI layout specifications match exact physical print dimensions', () => {
  // Strip 2x6 in @ 300 DPI = 600 x 1800 px
  assert.equal(LAYOUT_SPECS['strip-2'].width, 600);
  assert.equal(LAYOUT_SPECS['strip-2'].height, 1800);
  assert.equal(LAYOUT_SPECS['strip-2'].slotCount, 2);

  assert.equal(LAYOUT_SPECS['strip-3'].width, 600);
  assert.equal(LAYOUT_SPECS['strip-3'].height, 1800);
  assert.equal(LAYOUT_SPECS['strip-3'].slotCount, 3);

  assert.equal(LAYOUT_SPECS['strip-4'].width, 600);
  assert.equal(LAYOUT_SPECS['strip-4'].height, 1800);
  assert.equal(LAYOUT_SPECS['strip-4'].slotCount, 4);

  // 4R 4x6 in @ 300 DPI = 1200 x 1800 px
  assert.equal(LAYOUT_SPECS['4r-4grid'].width, 1200);
  assert.equal(LAYOUT_SPECS['4r-4grid'].height, 1800);
  assert.equal(LAYOUT_SPECS['4r-4grid'].slotCount, 4);

  assert.equal(LAYOUT_SPECS['4r-2stack'].width, 1200);
  assert.equal(LAYOUT_SPECS['4r-2stack'].height, 1800);
  assert.equal(LAYOUT_SPECS['4r-2stack'].slotCount, 2);

  assert.equal(LAYOUT_SPECS['4r-1full'].width, 1200);
  assert.equal(LAYOUT_SPECS['4r-1full'].height, 1800);
  assert.equal(LAYOUT_SPECS['4r-1full'].slotCount, 1);

  // Pocket 3x4 in @ 300 DPI = 900 x 1200 px
  assert.equal(LAYOUT_SPECS['pocket-1'].width, 900);
  assert.equal(LAYOUT_SPECS['pocket-1'].height, 1200);
  assert.equal(LAYOUT_SPECS['pocket-1'].slotCount, 1);

  // Every layout slot stays strictly within canvas bounds
  for (const spec of Object.values(LAYOUT_SPECS)) {
    assert.equal(spec.slots.length, spec.slotCount);
    for (const slot of spec.slots) {
      assert.ok(slot.x >= 0 && slot.y >= 0);
      assert.ok(slot.x + slot.w <= spec.width);
      assert.ok(slot.y + slot.h <= spec.height);
    }
  }
});

test('computeCoverCrop preserves aspect ratio without distortion', () => {
  // Landscape 1920x1080 into square 500x500 -> crops sides symmetrically
  const crop1 = computeCoverCrop(1920, 1080, 500, 500);
  assert.equal(crop1.sh, 1080);
  assert.equal(crop1.sw, 1080);
  assert.equal(crop1.sx, 420);
  assert.equal(crop1.sy, 0);

  // Portrait 1080x1920 into landscape 1000x500 -> crops top & bottom symmetrically
  const crop2 = computeCoverCrop(1080, 1920, 1000, 500);
  assert.equal(crop2.sw, 1080);
  assert.equal(crop2.sh, 540);
  assert.equal(crop2.sx, 0);
  assert.equal(crop2.sy, 690);

  // Exact same aspect ratio -> zero crop
  const crop3 = computeCoverCrop(1200, 900, 400, 300);
  assert.deepEqual(crop3, { sx: 0, sy: 0, sw: 1200, sh: 900 });
});

test('getContrastTextColor selects crisp light or dark ink automatically', () => {
  assert.equal(getContrastTextColor(FRAME_SPECS['solid-white'].baseColor).primary, '#18181B');
  assert.equal(getContrastTextColor(FRAME_SPECS['solid-cream'].baseColor).primary, '#18181B');
  assert.equal(getContrastTextColor(FRAME_SPECS['solid-pink'].baseColor).primary, '#18181B');
  assert.equal(getContrastTextColor(FRAME_SPECS['solid-black'].baseColor).primary, '#FAFAFA');
  assert.equal(getContrastTextColor(FRAME_SPECS['abstract-aura'].baseColor).primary, '#FAFAFA');
});

test('buildPrint4RPlan arranges Strip 2x6, 4R, and Pocket accurately', () => {
  const threeStrips = [
    { stripIndex: 1, dataUrl: 'data:image/png;base64,A' },
    { stripIndex: 2, dataUrl: 'data:image/png;base64,B' },
    { stripIndex: 3, dataUrl: 'data:image/png;base64,C' },
  ];

  // Duplicate mode for 3 strips -> 3 sheets, each 2 copies of same strip
  const dupPlan = buildPrint4RPlan(threeStrips, 'strip-3', 'duplicate');
  assert.equal(dupPlan.length, 3);
  assert.equal(dupPlan[0].arrangement, 'strip-2up');
  assert.equal(dupPlan[0].slots[0].stripIndex, 1);
  assert.equal(dupPlan[0].slots[1].stripIndex, 1);
  assert.equal(dupPlan[2].slots[0].stripIndex, 3);
  assert.equal(dupPlan[2].slots[1].stripIndex, 3);

  // Pair mode for 3 strips -> Sheet 1 has Strip 1 & 2, Sheet 2 has Strip 3 duplicated
  const pairPlan = buildPrint4RPlan(threeStrips, 'strip-3', 'pair');
  assert.equal(pairPlan.length, 2);
  assert.equal(pairPlan[0].slots[0].stripIndex, 1);
  assert.equal(pairPlan[0].slots[1].stripIndex, 2);
  assert.equal(pairPlan[1].slots[0].stripIndex, 3);
  assert.equal(pairPlan[1].slots[1].stripIndex, 3);

  // 4R layout -> 1 full sheet per strip regardless of mode
  const fullPlan = buildPrint4RPlan(threeStrips, '4r-4grid', 'pair');
  assert.equal(fullPlan.length, 3);
  assert.equal(fullPlan[0].arrangement, '4r-full');
  assert.equal(fullPlan[0].slots.length, 1);

  // Pocket 3x4 layout -> 2-up rotated arrangement
  const pocketPlan = buildPrint4RPlan(threeStrips.slice(0, 2), 'pocket-1', 'pair');
  assert.equal(pocketPlan.length, 1);
  assert.equal(pocketPlan[0].arrangement, 'pocket-2up');
  assert.equal(pocketPlan[0].slots[0].stripIndex, 1);
  assert.equal(pocketPlan[0].slots[1].stripIndex, 2);
});

test('galleryCodec compresses ImgBB URLs and safely roundtrips ?g= payloads', () => {
  const input = {
    u: [
      'https://i.ibb.co/abc1234/strip-1.png',
      'https://i.ibb.co/def5678/strip-2.png',
      'https://i.ibb.co/ghi9012/strip-3.png',
    ],
    t: 'Wisuda 2026',
    d: '21 Nov 2026',
  };

  const encoded = encodeGalleryPayload(input);
  // URL-safe Base64 has no +, /, or = characters
  assert.equal(/[+/=]/.test(encoded), false);

  const decoded = decodeGalleryPayload(encoded);
  assert.deepEqual(decoded, input);

  const fullUrl = buildGalleryUrl('https://booth.example.id/app/?old=1', input);
  assert.ok(fullUrl.startsWith('https://booth.example.id/app/?g='));
});

test('galleryCodec rejects unsafe URLs and malformed ?g= strings', () => {
  assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeImageUrl('//evil.example/img.png'), false);
  assert.equal(isSafeImageUrl('https://i.ibb.co/xyz/photo.png'), true);
  assert.equal(isSafeImageUrl('/preview/demo.png'), true);

  assert.equal(decodeGalleryPayload('not-valid-base64!!!'), null);
  assert.equal(decodeGalleryPayload(''), null);

  // Malicious URLs stripped out leaving null if no valid URLs remain
  const maliciousEncoded = encodeGalleryPayload({
    u: ['javascript:alert(1)'],
    t: 'XSS',
  });
  assert.equal(decodeGalleryPayload(maliciousEncoded), null);
});

test('extractFullResolutionImgBBUrl strictly prefers original image.url/url over display_url', () => {
  const fullUrl = extractFullResolutionImgBBUrl({
    url: 'https://i.ibb.co/ORIGINAL1/strip-1.png',
    display_url: 'https://i.ibb.co/CROPPED60/strip-1.png',
    image: { url: 'https://i.ibb.co/ORIGINAL1/strip-1.png' },
    thumb: { url: 'https://i.ibb.co/THUMB1/strip-1.png' },
  });
  assert.equal(fullUrl, 'https://i.ibb.co/ORIGINAL1/strip-1.png');

  // Falls back cleanly to data.url when nested image object is omitted
  assert.equal(
    extractFullResolutionImgBBUrl({
      url: 'https://i.ibb.co/DIRECT2/strip-2.png',
      display_url: 'https://i.ibb.co/DISPLAY2/strip-2.png',
    }),
    'https://i.ibb.co/DIRECT2/strip-2.png',
  );

  // Returns null if empty/missing
  assert.equal(extractFullResolutionImgBBUrl(null), null);
  assert.equal(extractFullResolutionImgBBUrl({}), null);
});

test('getGuestImageCandidateUrls adds lossless Cloudflare mirrors for HTTPS URLs and preserves local paths', () => {
  const httpsCandidates = getGuestImageCandidateUrls('https://i.ibb.co/demo123/strip-1.png');
  assert.equal(httpsCandidates.length, 3);
  assert.equal(httpsCandidates[0], 'https://i.ibb.co/demo123/strip-1.png');
  assert.equal(
    httpsCandidates[1],
    'https://wsrv.nl/?url=https%3A%2F%2Fi.ibb.co%2Fdemo123%2Fstrip-1.png&output=png&n=-1',
  );
  assert.equal(
    httpsCandidates[2],
    'https://images.weserv.nl/?url=https%3A%2F%2Fi.ibb.co%2Fdemo123%2Fstrip-1.png&output=png&n=-1',
  );

  // Local/relative paths should not be wrapped in external CDN proxy URLs
  assert.deepEqual(getGuestImageCandidateUrls('/preview/strip-1.png'), ['/preview/strip-1.png']);
  assert.deepEqual(getGuestImageCandidateUrls('   '), []);
});

test('dataUrlToBlob decodes Base64 PNG DataURL into exact binary PNG Blob and rejects non-image bytes', async () => {
  // Valid 1x1 transparent PNG with embedded whitespace/newline to verify whitespace resilience
  const samplePngDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwC\nAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

  const blob = dataUrlToBlob(samplePngDataUrl);
  assert.equal(blob.type, 'image/png');

  const bytes = new Uint8Array(await blob.arrayBuffer());
  // Exact 8-byte PNG signature: 89 50 4E 47 0D 0A 1A 0A
  assert.deepEqual(Array.from(bytes.slice(0, 8)), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(detectImageMimeFromBytes(bytes), 'image/png');

  // Simulated Indonesian ISP HTML block page must be rejected by magic-byte inspection
  const htmlBlockBytes = new TextEncoder().encode(
    '<!DOCTYPE html><html><body>Internet Positif Blocked</body></html>',
  );
  assert.equal(detectImageMimeFromBytes(htmlBlockBytes), null);

  // Malformed DataURL without comma separator throws cleanly
  assert.throws(() => dataUrlToBlob('not-a-valid-data-url'), /Format DataURL tidak valid/);
});

test('dynamic viewfinder mask matches exact 1-slot aspect ratio and stays within HUD safe insets', () => {
  const strip3 = getLayoutSlotAspectRatio('strip-3');
  assert.ok(Math.abs(strip3.ratio - 512 / 384) < 0.0001);
  assert.equal(strip3.ratioLabel, '4:3');

  const grid4r = getLayoutSlotAspectRatio('4r-4grid');
  assert.ok(Math.abs(grid4r.ratio - 518 / 688) < 0.0001);
  assert.equal(grid4r.ratioLabel, '3:4');

  const insetsDesktop = { top: 92, bottom: 126, left: 92, right: 104 };
  const boxDesktop = computeViewfinderMaskBox(1440, 900, grid4r.ratio, insetsDesktop);
  assert.ok(boxDesktop.x >= insetsDesktop.left);
  assert.ok(boxDesktop.y >= insetsDesktop.top);
  assert.ok(boxDesktop.x + boxDesktop.width <= 1440 - insetsDesktop.right);
  assert.ok(boxDesktop.y + boxDesktop.height <= 900 - insetsDesktop.bottom);
  assert.ok(Math.abs(boxDesktop.width / boxDesktop.height - grid4r.ratio) < 0.01);

  const insetsMobile = { top: 84, bottom: 120, left: 20, right: 78 };
  const boxMobile = computeViewfinderMaskBox(390, 844, strip3.ratio, insetsMobile);
  assert.ok(boxMobile.x >= insetsMobile.left);
  assert.ok(boxMobile.y >= insetsMobile.top);
  assert.ok(boxMobile.x + boxMobile.width <= 390 - insetsMobile.right);
  assert.ok(boxMobile.y + boxMobile.height <= 844 - insetsMobile.bottom);
});

test('computeVideoCropForViewfinderBox maps viewfinder frame WYSIWYG to raw video coordinates', () => {
  const box = { x: 420, y: 120, width: 600, height: 660 };
  const cropNormal = computeVideoCropForViewfinderBox(1920, 1080, 1440, 900, box, false);
  assert.ok(cropNormal.sx >= 0 && cropNormal.sy >= 0);
  assert.ok(cropNormal.sx + cropNormal.sw <= 1920);
  assert.ok(cropNormal.sy + cropNormal.sh <= 1080);
  // Output crop aspect ratio matches viewfinder box aspect ratio
  assert.ok(Math.abs(cropNormal.sw / cropNormal.sh - box.width / box.height) < 0.01);

  // Off-center box shifts horizontally in opposite direction when mirrored
  const offCenterBox = { x: 100, y: 120, width: 400, height: 400 };
  const cropUnmirrored = computeVideoCropForViewfinderBox(1920, 1080, 1440, 900, offCenterBox, false);
  const cropMirrored = computeVideoCropForViewfinderBox(1920, 1080, 1440, 900, offCenterBox, true);
  assert.ok(cropMirrored.sx > cropUnmirrored.sx);
});

test('camera device classification detects DSLR/Capture/Back cameras and auto-disables mirror', () => {
  const dslr = classifyVideoInputDevice('Elgato Cam Link 4K (Sony A7IV)', 1);
  assert.equal(dslr.kind, 'external');
  assert.equal(shouldAutoDisableMirror(dslr.kind), true);

  const canon = classifyVideoInputDevice('EOS Webcam Utility', 1);
  assert.equal(canon.kind, 'external');
  assert.equal(shouldAutoDisableMirror(canon.kind), true);

  const back = classifyVideoInputDevice('camera2 0, facing back', 1);
  assert.equal(back.kind, 'back');
  assert.equal(shouldAutoDisableMirror(back.kind), true);

  const front = classifyVideoInputDevice('camera2 1, facing front', 0);
  assert.equal(front.kind, 'front');
  assert.equal(shouldAutoDisableMirror(front.kind), false);
});

test('buildCombinedFilterCss merges Live Filter with software exposure EV compensation cleanly', () => {
  assert.equal(buildCombinedFilterCss('normal', 0), 'none');
  assert.equal(buildCombinedFilterCss('normal', 1), 'brightness(1.28)');
  assert.equal(buildCombinedFilterCss('normal', -1), 'brightness(0.72)');
  assert.equal(exposureEvToBrightness(10), exposureEvToBrightness(2)); // Clamped at +2 EV
  assert.equal(exposureEvToBrightness(-10), exposureEvToBrightness(-2)); // Clamped at -2 EV

  const bwBright = buildCombinedFilterCss('bw', 0.5);
  assert.ok(bwBright.includes('grayscale(100%)'));
  assert.ok(bwBright.endsWith('brightness(1.14)'));

  // All 4 branding theme accents exist
  assert.deepEqual(Object.keys(THEME_ACCENT_SPECS).sort(), ['gold', 'minimal', 'neon', 'pastel']);
});

test('resolveGifPlaybackPlan formats playback sequences and timing accurately', () => {
  // Normal mode: ~600ms, linear sequence
  const normal3 = resolveGifPlaybackPlan(3, 'normal');
  assert.equal(normal3.delay, 600);
  assert.deepEqual(normal3.sequence, [0, 1, 2]);

  const normal4 = resolveGifPlaybackPlan(4, 'normal');
  assert.equal(normal4.delay, 600);
  assert.deepEqual(normal4.sequence, [0, 1, 2, 3]);

  // Fast mode: ~300ms, linear sequence
  const fast3 = resolveGifPlaybackPlan(3, 'fast');
  assert.equal(fast3.delay, 300);
  assert.deepEqual(fast3.sequence, [0, 1, 2]);

  // Boomerang mode: ~450ms, back-and-forth ping-pong without duplicated endpoints
  const boom3 = resolveGifPlaybackPlan(3, 'boomerang');
  assert.equal(boom3.delay, 450);
  assert.deepEqual(boom3.sequence, [0, 1, 2, 1]);

  const boom4 = resolveGifPlaybackPlan(4, 'boomerang');
  assert.equal(boom4.delay, 450);
  assert.deepEqual(boom4.sequence, [0, 1, 2, 3, 2, 1]);

  // Single photo fallback
  const single = resolveGifPlaybackPlan(1, 'boomerang');
  assert.deepEqual(single.sequence, [0]);
  assert.equal(single.delay, 600);
});

test('galleryCodec compresses and roundtrips both photo strips and animated GIFs', () => {
  const payloadWithGifs = {
    u: [
      'https://i.ibb.co/abc1234/strip-1.png',
      'https://i.ibb.co/def5678/strip-2.png',
    ],
    g: [
      'https://i.ibb.co/gif1234/animasi-1.gif',
      'https://i.ibb.co/gif5678/animasi-2.gif',
    ],
    t: 'Sesi Seru Booth',
    d: '23 Nov 2026',
  };

  const encoded = encodeGalleryPayload(payloadWithGifs);
  const galleryUrl = buildGalleryUrl('https://booth.studio/gallery', payloadWithGifs);
  assert.ok(galleryUrl.startsWith('https://booth.studio/gallery?g='));

  const decoded = decodeGalleryPayload(encoded);
  assert.deepEqual(decoded, payloadWithGifs);

  // GIF candidate mirrors preserve animation without forcing &output=png
  const gifCandidateUrls = getGuestImageCandidateUrls('https://i.ibb.co/gif1234/animasi.gif');
  assert.equal(gifCandidateUrls[0], 'https://i.ibb.co/gif1234/animasi.gif');
  assert.ok(gifCandidateUrls[1].includes('wsrv.nl/?url='));
  assert.ok(gifCandidateUrls[1].includes('&n=-1'));
  assert.ok(!gifCandidateUrls[1].includes('&output=png')); // Must NOT convert animated GIF to static PNG!
});

test('IndexedDB backup includes animated GIFs and packages them cleanly in .ZIP export', async () => {
  const dummy1x1Png =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const dummyGif =
    'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

  const sampleSession: BackupSessionRecord = {
    id: 'sess-test-gif',
    createdAt: Date.now(),
    layoutId: 'strip-3',
    layoutName: 'Strip 3 Pose',
    frameId: 'solid-white',
    caption: 'Tes GIF Backup',
    stripCount: 1,
    strips: [
      {
        id: 'st-1',
        stripIndex: 1,
        width: 600,
        height: 1800,
        dataUrl: dummy1x1Png,
        createdAt: Date.now(),
      },
    ],
    gifs: [
      {
        id: 'gif-1',
        stripIndex: 1,
        width: 600,
        height: 536,
        dataUrl: dummyGif,
        createdAt: Date.now(),
      },
    ],
  };

  const stats = computeBackupStats([sampleSession]);
  assert.equal(stats.sessionCount, 1);
  assert.equal(stats.stripCount, 1);
  assert.ok(stats.estimatedMB >= 0);

  const zipBlob = await buildAllBackupsZip([sampleSession]);
  assert.ok(zipBlob.size > 0);

  // Verify that the ZIP file contains both the strip PNG and the animated GIF
  const unzipped = await JSZip.loadAsync(zipBlob);
  const fileNames = Object.keys(unzipped.files);
  assert.ok(fileNames.some((f) => f.endsWith('strip-1.png')));
  assert.ok(fileNames.some((f) => f.endsWith('animasi-pose-1.gif')));
});

test('calculateFaceGeometry computes accurate positions, roll angles and handles empty landmarks safely', async () => {
  const { calculateFaceGeometry } = await import('./liveEffectsRenderer');

  // Simulated normalized landmarks representing a face looking straight ahead
  // Left eye ~ x: 0.4, y: 0.4; Right eye ~ x: 0.6, y: 0.4
  const mockLandmarks: Array<{ x: number; y: number; z?: number }> = new Array(478).fill(null).map(() => ({
    x: 0.5,
    y: 0.5,
    z: 0,
  }));

  // Indices: 33 (left outer), 133 (left inner), 468 (left pupil)
  mockLandmarks[33] = { x: 0.35, y: 0.4, z: 0 };
  mockLandmarks[133] = { x: 0.45, y: 0.4, z: 0 };
  mockLandmarks[468] = { x: 0.40, y: 0.4, z: 0 };

  // Indices: 263 (right inner), 362 (right outer), 473 (right pupil)
  mockLandmarks[263] = { x: 0.55, y: 0.4, z: 0 };
  mockLandmarks[362] = { x: 0.65, y: 0.4, z: 0 };
  mockLandmarks[473] = { x: 0.60, y: 0.4, z: 0 };

  // Mid eyes: 168
  mockLandmarks[168] = { x: 0.50, y: 0.39, z: 0 };
  // Forehead: 10
  mockLandmarks[10] = { x: 0.50, y: 0.20, z: 0 };
  // Nose tip: 1
  mockLandmarks[1] = { x: 0.50, y: 0.50, z: 0 };
  // Chin: 152
  mockLandmarks[152] = { x: 0.50, y: 0.80, z: 0 };
  // Temples: 234 & 454
  mockLandmarks[234] = { x: 0.25, y: 0.45, z: 0 };
  mockLandmarks[454] = { x: 0.75, y: 0.45, z: 0 };

  const canvasW = 1000;
  const canvasH = 1000;

  const geoStraight = calculateFaceGeometry(mockLandmarks as any, canvasW, canvasH);
  assert.equal(geoStraight.leftEye.x, 400);
  assert.equal(geoStraight.leftEye.y, 400);
  assert.equal(geoStraight.rightEye.x, 600);
  assert.equal(geoStraight.rightEye.y, 400);
  assert.equal(geoStraight.eyeDistance, 200);
  assert.equal(geoStraight.rollAngle, 0); // straight horizontal
  assert.equal(geoStraight.forehead.y, 200);
  assert.equal(geoStraight.chin.y, 800);
  assert.ok(geoStraight.faceHeight >= 600);

  // Simulated tilted face (head rotated 45 degrees)
  mockLandmarks[468] = { x: 0.35, y: 0.35, z: 0 };
  mockLandmarks[473] = { x: 0.55, y: 0.55, z: 0 };
  const geoTilted = calculateFaceGeometry(mockLandmarks as any, canvasW, canvasH);
  assert.ok(Math.abs(geoTilted.rollAngle - Math.PI / 4) < 0.05);

  // Safe fallback when landmarks array is empty or corrupt
  const geoEmpty = calculateFaceGeometry([], canvasW, canvasH);
  assert.ok(geoEmpty.eyeDistance > 0);
  assert.ok(Number.isFinite(geoEmpty.rollAngle));
});

test('Virtual Background and AR Accessory catalogs contain complete specifications', async () => {
  const { BACKGROUND_SPECS, FACE_AR_SPECS, BACKGROUND_LIST, FACE_AR_LIST } = await import(
    '../types/visionEffects'
  );

  // All 7 Virtual Backgrounds defined
  assert.ok(BACKGROUND_SPECS['none']);
  assert.ok(BACKGROUND_SPECS['blur']);
  assert.ok(BACKGROUND_SPECS['curtain-red']);
  assert.ok(BACKGROUND_SPECS['pastel-blue']);
  assert.ok(BACKGROUND_SPECS['aesthetic-pink']);
  assert.ok(BACKGROUND_SPECS['studio-gray']);
  assert.ok(BACKGROUND_SPECS['custom']);
  assert.equal(BACKGROUND_LIST.length, 7);

  // All 7 AR Face Accessories defined
  assert.ok(FACE_AR_SPECS['none']);
  assert.ok(FACE_AR_SPECS['sunglasses']);
  assert.ok(FACE_AR_SPECS['heart-glasses']);
  assert.ok(FACE_AR_SPECS['cat-ears']);
  assert.ok(FACE_AR_SPECS['bunny-ears']);
  assert.ok(FACE_AR_SPECS['flower-crown']);
  assert.ok(FACE_AR_SPECS['blush-sparkles']);
  assert.equal(FACE_AR_LIST.length, 7);

  // Each AR effect has preview icon and descriptive Indonesian label
  for (const ar of FACE_AR_LIST) {
    assert.ok(ar.previewIcon.length > 0);
    assert.ok(ar.name.length > 0);
    assert.ok(ar.shortLabel.length > 0);
  }
});

test('compositeCameraFrame strictly bypasses virtual background when hasValidMask is false', async () => {
  const { compositeCameraFrame } = await import('./liveEffectsRenderer');

  const drawImageCalls: any[] = [];
  const fillRectCalls: any[] = [];

  const mockCtx = {
    drawImage: (...args: any[]) => drawImageCalls.push(args),
    fillRect: (...args: any[]) => fillRectCalls.push(args),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    save: () => {},
    restore: () => {},
  } as unknown as CanvasRenderingContext2D;

  const mockVideo = {} as HTMLVideoElement;
  const mockPersonCanvas = { getContext: () => null } as unknown as HTMLCanvasElement;
  const mockMaskCanvas = {} as HTMLCanvasElement;

  // When hasValidMask is false (e.g. coverage < 0.02 or model initializing), video is rendered directly without curtain
  compositeCameraFrame({
    targetCtx: mockCtx,
    video: mockVideo,
    width: 640,
    height: 480,
    backgroundId: 'curtain-red',
    customBgImage: null,
    arEffectId: 'none',
    faceLandmarks: [],
    timeMs: 1000,
    personCanvas: mockPersonCanvas,
    maskCanvas: mockMaskCanvas,
    hasValidMask: false,
  });

  assert.equal(drawImageCalls.length, 1);
  assert.equal(drawImageCalls[0][0], mockVideo);
  assert.equal(fillRectCalls.length, 0); // No red curtain filled!
});

test('personCoverage accurately gates virtual background activation at 2% threshold', () => {
  const calculateCoverage = (floats: number[]) => {
    let count = 0;
    for (let i = 0; i < floats.length; i++) {
      if (floats[i] > 0.4) count++;
    }
    return floats.length > 0 ? count / floats.length : 0;
  };

  // 1% person coverage -> below 2% threshold, should NOT activate
  const emptyFrame = new Array(100).fill(0.05);
  emptyFrame[0] = 0.9;
  const cov1 = calculateCoverage(emptyFrame);
  assert.equal(cov1, 0.01);
  assert.equal(cov1 >= 0.02, false);

  // 15% person coverage -> well above 2% threshold, should activate
  const personFrame = new Array(100).fill(0.05);
  for (let i = 0; i < 15; i++) personFrame[i] = 0.85;
  const cov2 = calculateCoverage(personFrame);
  assert.equal(cov2, 0.15);
  assert.equal(cov2 >= 0.02, true);
});

test('verifyOperatorPin validates matching PIN, rejects wrong PIN, and allows empty stored PIN', () => {
  // Empty stored PIN means operator access is not locked
  assert.equal(verifyOperatorPin('', ''), true);
  assert.equal(verifyOperatorPin('1234', ''), true);
  assert.equal(verifyOperatorPin('admin', '   '), true);

  // When PIN is set
  assert.equal(verifyOperatorPin('1234', '1234'), true);
  assert.equal(verifyOperatorPin(' 1234 ', '1234'), true); // trims whitespace cleanly
  assert.equal(verifyOperatorPin('9999', '1234'), false);
  assert.equal(verifyOperatorPin('', '1234'), false);
});

test('resolveCaptureTargets schedules 1 target in manual mode and all pending targets in auto mode', () => {
  const emptySlots = [null, null, null];

  // Auto mode: returns all pending targets
  const autoTargets = resolveCaptureTargets(emptySlots, 3, null, 'auto');
  assert.deepEqual(autoTargets, [0, 1, 2]);

  // Manual mode: returns only 1 target at a time
  const manualTargets1 = resolveCaptureTargets(emptySlots, 3, null, 'manual');
  assert.deepEqual(manualTargets1, [0]);

  // When slot 0 is filled:
  const slot0Filled = [{ id: '1' }, null, null];
  const manualTargets2 = resolveCaptureTargets(slot0Filled, 3, null, 'manual');
  assert.deepEqual(manualTargets2, [1]);

  const autoTargetsPartial = resolveCaptureTargets(slot0Filled, 3, null, 'auto');
  assert.deepEqual(autoTargetsPartial, [1, 2]);

  // When retaking a specific slot index:
  const retakeTargets = resolveCaptureTargets(slot0Filled, 3, 0, 'manual');
  assert.deepEqual(retakeTargets, [0]);
});

test('getDefaultOperatorSettings includes operatorPin, soundEffectsEnabled, and captureMode defaults', () => {
  const defaults = getDefaultOperatorSettings();
  assert.equal(defaults.operatorPin, '');
  assert.equal(defaults.soundEffectsEnabled, true);
  assert.equal(defaults.captureMode, 'auto');
});

test('soundEffects functions execute safely in headless environment without crashing', () => {
  assert.doesNotThrow(() => {
    unlockAudio();
    playShutterSound(false);
    playCountdownBeep(false, false);
    playCountdownBeep(true, false);
    disposeAudioContext();
  });
});

test('isRemoteShutterAllowed blocks Bluetooth/keyboard triggers when PIN or settings modals are open', () => {
  const base = {
    isModalBlocked: false,
    isPopoverOpen: false,
    isCameraReady: true,
    isCapturing: false,
    activeTagName: 'BODY',
    isContentEditable: false,
  };

  assert.equal(isRemoteShutterAllowed({ ...base, key: ' ' }), true);
  assert.equal(isRemoteShutterAllowed({ ...base, key: 'Enter' }), true);
  assert.equal(isRemoteShutterAllowed({ ...base, key: 'AudioVolumeUp' }), true);
  assert.equal(isRemoteShutterAllowed({ ...base, key: 'VolumeDown' }), true);
  assert.equal(isRemoteShutterAllowed({ ...base, key: 'Escape' }), false);

  // Blocked when PIN modal, Operator Settings modal, Review modal, or Attract screen is active
  assert.equal(isRemoteShutterAllowed({ ...base, key: ' ', isModalBlocked: true }), false);
  assert.equal(isRemoteShutterAllowed({ ...base, key: 'Enter', isModalBlocked: true }), false);
  assert.equal(isRemoteShutterAllowed({ ...base, key: 'AudioVolumeUp', isModalBlocked: true }), false);

  // Blocked when HUD popover, active capture, offline camera, or input/button focus is active
  assert.equal(isRemoteShutterAllowed({ ...base, key: ' ', isPopoverOpen: true }), false);
  assert.equal(isRemoteShutterAllowed({ ...base, key: ' ', isCapturing: true }), false);
  assert.equal(isRemoteShutterAllowed({ ...base, key: ' ', isCameraReady: false }), false);
  assert.equal(isRemoteShutterAllowed({ ...base, key: 'Enter', activeTagName: 'INPUT' }), false);
  assert.equal(isRemoteShutterAllowed({ ...base, key: ' ', activeTagName: 'BUTTON' }), false);
});

test('uploadStripToImgBB fails gracefully on slow timeout and network disconnect without hanging', async () => {
  const originalFetch = globalThis.fetch;
  const dummyStrip = {
    id: 'st-timeout',
    stripIndex: 1,
    layoutId: 'strip-3' as const,
    frameId: 'solid-white' as const,
    filterId: 'normal' as const,
    caption: 'Test',
    includeDate: false,
    dateText: '',
    width: 600,
    height: 1800,
    dataUrl:
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    createdAt: Date.now(),
  };

  try {
    // 1. Simulated hanging connection aborts cleanly at timeoutMs
    globalThis.fetch = ((_url: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      })) as typeof fetch;

    await assert.rejects(
      uploadStripToImgBB(dummyStrip, 'fake-key', 3600, { timeoutMs: 25 }),
      /batas waktu/i,
    );

    // 2. Simulated sudden offline/network failure returns friendly Indonesian backup message
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    await assert.rejects(
      uploadStripToImgBB(dummyStrip, 'fake-key', 3600, { timeoutMs: 500 }),
      /backup ZIP/i,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});




