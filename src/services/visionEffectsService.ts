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
  private maskImageData: ImageData | null = null;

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
   * Runs segmentation on video or canvas and renders the binary/confidence mask onto targetMaskCanvas.
   * Target mask canvas has White RGB (255, 255, 255) and Alpha proportional to person presence (0..255).
   * In MediaPipe selfie_segmenter, confidenceMasks index 1 is the person mask (index 0 is background).
   * ALWAYS closes MediaPipe MPMask and ImageSegmenterResult to prevent Android memory leaks.
   */
  public segmentVideoToCanvas(
    source: CanvasImageSource,
    timestampMs: number,
    targetMaskCanvas: HTMLCanvasElement,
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
        const categoryMask = result.categoryMask;

        if (masks && masks.length > 0) {
          // In MediaPipe selfie_segmenter:
          // masks[0] = background probability
          // masks[1] = person probability
          // If 2 masks returned, mask[1] is the person mask. If single mask, inspect or invert.
          const personMask = masks.length > 1 ? masks[1] : masks[0];
          const maskW = personMask.width;
          const maskH = personMask.height;

          if (targetMaskCanvas.width !== maskW || targetMaskCanvas.height !== maskH) {
            targetMaskCanvas.width = maskW;
            targetMaskCanvas.height = maskH;
          }

          const ctx = targetMaskCanvas.getContext('2d');
          if (!ctx) return false;

          let imgData = this.maskImageData;
          if (!imgData || imgData.width !== maskW || imgData.height !== maskH) {
            imgData = ctx.createImageData(maskW, maskH);
            this.maskImageData = imgData;
          }

          const data = imgData.data;
          if (personMask.hasFloat32Array()) {
            const floats = personMask.getAsFloat32Array();
            const isSingleMaskBg = masks.length === 1;
            for (let i = 0; i < floats.length; i++) {
              const pIdx = i * 4;
              const conf = isSingleMaskBg ? 1.0 - floats[i] : floats[i];
              data[pIdx] = 255;
              data[pIdx + 1] = 255;
              data[pIdx + 2] = 255;
              data[pIdx + 3] = (conf * 255) | 0;
            }
          } else if (personMask.hasUint8Array()) {
            const bytes = personMask.getAsUint8Array();
            for (let i = 0; i < bytes.length; i++) {
              const pIdx = i * 4;
              data[pIdx] = 255;
              data[pIdx + 1] = 255;
              data[pIdx + 2] = 255;
              data[pIdx + 3] = bytes[i];
            }
          }

          ctx.putImageData(imgData, 0, 0);
          return true;
        } else if (categoryMask) {
          const maskW = categoryMask.width;
          const maskH = categoryMask.height;

          if (targetMaskCanvas.width !== maskW || targetMaskCanvas.height !== maskH) {
            targetMaskCanvas.width = maskW;
            targetMaskCanvas.height = maskH;
          }

          const ctx = targetMaskCanvas.getContext('2d');
          if (!ctx) return false;

          let imgData = this.maskImageData;
          if (!imgData || imgData.width !== maskW || imgData.height !== maskH) {
            imgData = ctx.createImageData(maskW, maskH);
            this.maskImageData = imgData;
          }

          const data = imgData.data;
          const bytes = categoryMask.getAsUint8Array();
          for (let i = 0; i < bytes.length; i++) {
            const pIdx = i * 4;
            const isPerson = bytes[i] > 0;
            data[pIdx] = 255;
            data[pIdx + 1] = 255;
            data[pIdx + 2] = 255;
            data[pIdx + 3] = isPerson ? 255 : 0;
          }

          ctx.putImageData(imgData, 0, 0);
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
        if (result.categoryMask) {
          try {
            result.categoryMask.close();
          } catch {
            // Ignore categoryMask close error
          }
        }
        try {
          result.close();
        } catch {
          // Ignore result close error
        }
      }
    } catch (err) {
      console.error('segmentVideoToCanvas error:', err);
      return false;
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

        const personMask = masks.length > 1 ? masks[1] : masks[0];
        try {
          if (personMask.hasFloat32Array()) {
            const floats = personMask.getAsFloat32Array();
            const len = Math.min(floats.length, expectedWidth * expectedHeight);
            for (let i = 0; i < len; i++) {
              targetAlphaBuffer[i * 4 + 3] = (floats[i] * 255) | 0;
            }
            return true;
          }
          return false;
        } finally {
          personMask.close();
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
    this.maskImageData = null;
  }
}
