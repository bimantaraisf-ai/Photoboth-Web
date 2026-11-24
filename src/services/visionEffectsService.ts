import {
  FilesetResolver,
  ImageSegmenter,
  FaceLandmarker,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';

const LOCAL_WASM_PATH = '/mediapipe/wasm';
const FALLBACK_WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const SEGMENTER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';

export class VisionEffectsService {
  private static instance: VisionEffectsService | null = null;

  private visionFileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> | null = null;
  private segmenter: ImageSegmenter | null = null;
  private faceLandmarker: FaceLandmarker | null = null;

  private isInitializingVision = false;
  private isInitializingSegmenter = false;
  private isInitializingLandmarker = false;

  private lastSegmenterTimestamp = -1;
  private lastLandmarkerTimestamp = -1;
  private maskImageData: ImageData | null = null;
  private hasLoggedFirstDetection = false;

  public static getInstance(): VisionEffectsService {
    if (!VisionEffectsService.instance) {
      VisionEffectsService.instance = new VisionEffectsService();
    }
    return VisionEffectsService.instance;
  }

  private async getVisionFileset() {
    if (this.visionFileset) return this.visionFileset;
    if (this.isInitializingVision) {
      while (this.isInitializingVision) {
        await new Promise((res) => setTimeout(res, 50));
      }
      if (this.visionFileset) return this.visionFileset;
    }

    this.isInitializingVision = true;
    try {
      try {
        this.visionFileset = await FilesetResolver.forVisionTasks(LOCAL_WASM_PATH);
      } catch (localErr) {
        console.warn('Gagal memuat local MediaPipe WASM, beralih ke CDN:', localErr);
        this.visionFileset = await FilesetResolver.forVisionTasks(FALLBACK_WASM_CDN);
      }
      return this.visionFileset;
    } finally {
      this.isInitializingVision = false;
    }
  }

  public async ensureSegmenter(): Promise<ImageSegmenter> {
    if (this.segmenter) return this.segmenter;
    if (this.isInitializingSegmenter) {
      while (this.isInitializingSegmenter) {
        await new Promise((res) => setTimeout(res, 50));
      }
      if (this.segmenter) return this.segmenter;
    }

    this.isInitializingSegmenter = true;
    try {
      const fileset = await this.getVisionFileset();
      // Prioritize CPU delegate for stable, texture-readback-bug-free segmentation on Windows/Android
      try {
        this.segmenter = await ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: SEGMENTER_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
        return this.segmenter;
      } catch (cpuErr) {
        console.warn('CPU delegate failed for selfie_segmenter; falling back to GPU:', cpuErr);
        this.segmenter = await ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: SEGMENTER_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
        return this.segmenter;
      }
    } finally {
      this.isInitializingSegmenter = false;
    }
  }

  public async ensureFaceLandmarker(): Promise<FaceLandmarker> {
    if (this.faceLandmarker) return this.faceLandmarker;
    if (this.isInitializingLandmarker) {
      while (this.isInitializingLandmarker) {
        await new Promise((res) => setTimeout(res, 50));
      }
      if (this.faceLandmarker) return this.faceLandmarker;
    }

    this.isInitializingLandmarker = true;
    try {
      const fileset = await this.getVisionFileset();
      try {
        this.faceLandmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: FACE_LANDMARKER_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numFaces: 4,
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
        });
      } catch (gpuErr) {
        console.warn('FaceLandmarker GPU delegate failed; falling back to CPU delegate:', gpuErr);
        this.faceLandmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: FACE_LANDMARKER_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numFaces: 4,
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
        });
      }
      return this.faceLandmarker;
    } finally {
      this.isInitializingLandmarker = false;
    }
  }

  /**
   * Runs segmentation on video or canvas and renders the binary/confidence mask onto targetMaskCanvas.
   * Target mask canvas has White RGB (255, 255, 255) and Alpha proportional to person presence (0..255).
   * In MediaPipe selfie_segmenter, confidenceMasks index 1 is the person mask (or index 0 if length is 1).
   * ALWAYS closes MediaPipe MPMasks to prevent memory leaks.
   * Returns personCoverage: fraction of pixels detected as human (0.0 .. 1.0).
   */
  public segmentVideoToCanvas(
    source: CanvasImageSource,
    timestampMs: number,
    targetMaskCanvas: HTMLCanvasElement,
  ): { success: boolean; personCoverage: number } {
    if (!this.segmenter) return { success: false, personCoverage: 0 };

    // MediaPipe video mode requires strictly increasing timestamps
    const safeTimestamp =
      timestampMs > this.lastSegmenterTimestamp
        ? timestampMs
        : this.lastSegmenterTimestamp + 1;
    this.lastSegmenterTimestamp = safeTimestamp;

    try {
      const result = this.segmenter.segmentForVideo(source as any, safeTimestamp);
      try {
        const masks = result.confidenceMasks;
        if (!masks || masks.length === 0) {
          return { success: false, personCoverage: 0 };
        }

        // In selfie_segmenter: index 1 is person (if 2 masks), or index 0 (if 1 mask)
        const personMask = masks.length >= 2 ? masks[1] : masks[0];
        const maskW = personMask.width;
        const maskH = personMask.height;

        if (targetMaskCanvas.width !== maskW || targetMaskCanvas.height !== maskH) {
          targetMaskCanvas.width = maskW;
          targetMaskCanvas.height = maskH;
        }

        const ctx = targetMaskCanvas.getContext('2d');
        if (!ctx) return { success: false, personCoverage: 0 };

        let imgData = this.maskImageData;
        if (!imgData || imgData.width !== maskW || imgData.height !== maskH) {
          imgData = ctx.createImageData(maskW, maskH);
          this.maskImageData = imgData;
        }

        const data = imgData.data;
        let personPixelCount = 0;

        if (personMask.hasFloat32Array()) {
          const floats = personMask.getAsFloat32Array();
          const len = floats.length;
          for (let i = 0; i < len; i++) {
            const pIdx = i * 4;
            const raw = floats[i]; // 0.0 = background, 1.0 = person
            if (raw >= 0.35) {
              personPixelCount++;
            }
            // Smoothstep feathering (0.35 to 0.65) for natural hair and contour edges
            const t = Math.max(0, Math.min(1, (raw - 0.35) / 0.3));
            const alpha = t * t * (3 - 2 * t);
            data[pIdx] = 255;
            data[pIdx + 1] = 255;
            data[pIdx + 2] = 255;
            data[pIdx + 3] = Math.round(alpha * 255);
          }
          const personCoverage = len > 0 ? personPixelCount / len : 0;

          if (personCoverage >= 0.02) {
            ctx.putImageData(imgData, 0, 0);
            if (!this.hasLoggedFirstDetection) {
              this.hasLoggedFirstDetection = true;
              console.info(
                `[MediaPipe] Virtual background active: mask ${maskW}x${maskH}, coverage ${(
                  personCoverage * 100
                ).toFixed(1)}%`,
              );
            }
            return { success: true, personCoverage };
          }

          return { success: false, personCoverage };
        } else if (personMask.hasUint8Array()) {
          const bytes = personMask.getAsUint8Array();
          const len = bytes.length;
          for (let i = 0; i < len; i++) {
            const pIdx = i * 4;
            const raw = bytes[i] / 255;
            if (raw >= 0.35) {
              personPixelCount++;
            }
            const t = Math.max(0, Math.min(1, (raw - 0.35) / 0.3));
            const alpha = t * t * (3 - 2 * t);
            data[pIdx] = 255;
            data[pIdx + 1] = 255;
            data[pIdx + 2] = 255;
            data[pIdx + 3] = Math.round(alpha * 255);
          }
          const personCoverage = len > 0 ? personPixelCount / len : 0;

          if (personCoverage >= 0.02) {
            ctx.putImageData(imgData, 0, 0);
            if (!this.hasLoggedFirstDetection) {
              this.hasLoggedFirstDetection = true;
              console.info(
                `[MediaPipe] Virtual background active: mask ${maskW}x${maskH}, coverage ${(
                  personCoverage * 100
                ).toFixed(1)}%`,
              );
            }
            return { success: true, personCoverage };
          }

          return { success: false, personCoverage };
        }

        return { success: false, personCoverage: 0 };
      } finally {
        if (result.confidenceMasks) {
          for (const m of result.confidenceMasks) {
            try {
              m.close();
            } catch {
              // Ignore mask close error
            }
          }
        }
        if (typeof (result as any).close === 'function') {
          try {
            (result as any).close();
          } catch {
            // Ignore result close error
          }
        }
      }
    } catch (err) {
      console.error('segmentVideoToCanvas error:', err);
      return { success: false, personCoverage: 0 };
    }
  }

  /**
   * Runs segmentation on a video or offscreen canvas frame.
   * Copies person confidence values into targetAlphaBuffer.
   */
  public segmentVideoFrame(
    source: CanvasImageSource,
    timestampMs: number,
    targetAlphaBuffer: Uint8ClampedArray,
    expectedWidth: number,
    expectedHeight: number,
  ): boolean {
    if (!this.segmenter) return false;

    const safeTimestamp =
      timestampMs > this.lastSegmenterTimestamp
        ? timestampMs
        : this.lastSegmenterTimestamp + 1;
    this.lastSegmenterTimestamp = safeTimestamp;

    try {
      const result = this.segmenter.segmentForVideo(source as any, safeTimestamp);
      try {
        const masks = result.confidenceMasks;
        if (!masks || masks.length === 0) return false;

        const personMask = masks.length >= 2 ? masks[1] : masks[0];
        if (personMask.hasFloat32Array()) {
          const floats = personMask.getAsFloat32Array();
          const len = Math.min(floats.length, expectedWidth * expectedHeight);
          for (let i = 0; i < len; i++) {
            targetAlphaBuffer[i * 4 + 3] = Math.round(floats[i] * 255);
          }
          return true;
        }
        return false;
      } finally {
        if (result.confidenceMasks) {
          for (const m of result.confidenceMasks) {
            try {
              m.close();
            } catch {
              // Ignore mask close error
            }
          }
        }
        if (typeof (result as any).close === 'function') {
          try {
            (result as any).close();
          } catch {
            // Ignore result close error
          }
        }
      }
    } catch (err) {
      console.error('segmentVideoFrame error:', err);
      return false;
    }
  }

  /**
   * Runs face landmarks detection on a video or offscreen canvas frame.
   */
  public detectFaceLandmarks(
    source: CanvasImageSource,
    timestampMs: number,
  ): NormalizedLandmark[][] {
    if (!this.faceLandmarker) return [];

    const safeTimestamp =
      timestampMs > this.lastLandmarkerTimestamp
        ? timestampMs
        : this.lastLandmarkerTimestamp + 1;
    this.lastLandmarkerTimestamp = safeTimestamp;

    try {
      const result = this.faceLandmarker.detectForVideo(source as any, safeTimestamp);
      return result.faceLandmarks ?? [];
    } catch (err) {
      console.error('detectFaceLandmarks error:', err);
      return [];
    }
  }

  /**
   * Releases MediaPipe resources (called on component unmount or camera switch).
   */
  public dispose(): void {
    if (this.segmenter) {
      try {
        this.segmenter.close();
      } catch (err) {
        console.warn('Error closing segmenter:', err);
      }
      this.segmenter = null;
    }

    if (this.faceLandmarker) {
      try {
        this.faceLandmarker.close();
      } catch (err) {
        console.warn('Error closing faceLandmarker:', err);
      }
      this.faceLandmarker = null;
    }

    this.lastSegmenterTimestamp = -1;
    this.lastLandmarkerTimestamp = -1;
    this.maskImageData = null;
    this.hasLoggedFirstDetection = false;
  }
}
