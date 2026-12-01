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

  private filesetPromise: Promise<Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>> | null = null;
  private segmenterPromise: Promise<ImageSegmenter> | null = null;
  private faceLandmarkerPromise: Promise<FaceLandmarker> | null = null;
  private disposeGeneration = 0;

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
    if (this.filesetPromise) return this.filesetPromise;

    this.filesetPromise = (async () => {
      try {
        try {
          this.visionFileset = await FilesetResolver.forVisionTasks(LOCAL_WASM_PATH);
        } catch (localErr) {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            throw localErr;
          }
          console.warn('Gagal memuat local MediaPipe WASM, beralih ke CDN:', localErr);
          this.visionFileset = await FilesetResolver.forVisionTasks(FALLBACK_WASM_CDN);
        }
        return this.visionFileset;
      } finally {
        this.filesetPromise = null;
      }
    })();

    return this.filesetPromise;
  }

  public async ensureSegmenter(): Promise<ImageSegmenter> {
    if (this.segmenter) return this.segmenter;
    if (this.segmenterPromise) return this.segmenterPromise;

    const startGen = this.disposeGeneration;
    this.segmenterPromise = (async () => {
      try {
        const fileset = await this.getVisionFileset();
        let instance: ImageSegmenter;
        // Prioritize CPU delegate for stable, texture-readback-bug-free segmentation on Windows/Android
        try {
          instance = await ImageSegmenter.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: SEGMENTER_MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        } catch (cpuErr) {
          console.warn('CPU delegate failed for selfie_segmenter; falling back to GPU:', cpuErr);
          instance = await ImageSegmenter.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: SEGMENTER_MODEL_URL,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        }

        // Guard against dispose() called while async createFromOptions was in-flight
        if (startGen !== this.disposeGeneration) {
          try {
            instance.close();
          } catch {
            // Ignore close error
          }
          throw new Error('Segmenter disposed during initialization');
        }

        this.segmenter = instance;
        return instance;
      } finally {
        this.segmenterPromise = null;
      }
    })();

    return this.segmenterPromise;
  }

  public async ensureFaceLandmarker(): Promise<FaceLandmarker> {
    if (this.faceLandmarker) return this.faceLandmarker;
    if (this.faceLandmarkerPromise) return this.faceLandmarkerPromise;

    const startGen = this.disposeGeneration;
    this.faceLandmarkerPromise = (async () => {
      try {
        const fileset = await this.getVisionFileset();
        let instance: FaceLandmarker;
        try {
          instance = await FaceLandmarker.createFromOptions(fileset, {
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
          instance = await FaceLandmarker.createFromOptions(fileset, {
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

        if (startGen !== this.disposeGeneration) {
          try {
            instance.close();
          } catch {
            // Ignore close error
          }
          throw new Error('FaceLandmarker disposed during initialization');
        }

        this.faceLandmarker = instance;
        return instance;
      } finally {
        this.faceLandmarkerPromise = null;
      }
    })();

    return this.faceLandmarkerPromise;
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
      try {
        const faces = result.faceLandmarks ?? [];
        return faces.map((face) =>
          face.map((lm) => ({
            x: lm.x,
            y: lm.y,
            z: lm.z,
            visibility: lm.visibility,
          })),
        );
      } finally {
        if (typeof (result as any).close === 'function') {
          try {
            (result as any).close();
          } catch {
            // Ignore close error
          }
        }
      }
    } catch (err) {
      console.error('detectFaceLandmarks error:', err);
      return [];
    }
  }

  /**
   * Releases MediaPipe resources (called on component unmount or camera switch).
   */
  public dispose(): void {
    this.disposeGeneration++;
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
