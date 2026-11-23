import {
  FilesetResolver,
  ImageSegmenter,
  FaceLandmarker,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';

const MEDIAPIPE_WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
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
      this.visionFileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);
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
      try {
        this.segmenter = await ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: SEGMENTER_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
      } catch (gpuErr) {
        console.warn('ImageSegmenter GPU delegate failed; falling back to CPU delegate:', gpuErr);
        this.segmenter = await ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: SEGMENTER_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
      }
      return this.segmenter;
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
   * Runs segmentation on a video or offscreen canvas frame.
   * Copies person confidence values into maskImageData alpha channel (0..255).
   * ALWAYS closes MediaPipe MPMask and ImageSegmenterResult to prevent Android memory leaks.
   */
  public segmentVideoFrame(
    source: CanvasImageSource,
    timestampMs: number,
    targetAlphaBuffer: Uint8ClampedArray,
    expectedWidth: number,
    expectedHeight: number,
  ): boolean {
    if (!this.segmenter) return false;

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
        if (!masks || masks.length === 0) return false;

        const mask = masks[0];
        try {
          const maskW = mask.width;
          const maskH = mask.height;

          // Check if dimensions match buffer
          if (mask.hasFloat32Array()) {
            const floats = mask.getAsFloat32Array();
            const len = Math.min(floats.length, expectedWidth * expectedHeight);
            for (let i = 0; i < len; i++) {
              // floats[i] is confidence 0.0 to 1.0
              const conf = floats[i];
              // Apply smooth curve for soft edges
              targetAlphaBuffer[i * 4 + 3] = (conf * 255) | 0;
            }
            return true;
          } else if (mask.hasUint8Array()) {
            const bytes = mask.getAsUint8Array();
            const len = Math.min(bytes.length, expectedWidth * expectedHeight);
            for (let i = 0; i < len; i++) {
              targetAlphaBuffer[i * 4 + 3] = bytes[i];
            }
            return true;
          }
          return false;
        } finally {
          mask.close();
        }
      } finally {
        result.close();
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
  }
}
