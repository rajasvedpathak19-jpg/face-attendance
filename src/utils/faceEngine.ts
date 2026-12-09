import * as faceapi from '@vladmandic/face-api';
import type { Person } from '../types/attendance';

const MODEL_URL = '/models';

export const MAX_MATCH_DISTANCE = 0.42;
export const MIN_MATCH_MARGIN = 0.08;
export const REQUIRED_CONFIRMATION_FRAMES = 4;
export const MIN_DETECTION_SCORE = 0.68;
export const MIN_LAPLACIAN_VARIANCE = 32;

let coreModelsPromise: Promise<void> | null = null;
let ssdModelPromise: Promise<void> | null = null;
let qualityCanvas: HTMLCanvasElement | null = null;

export async function loadFaceModels(): Promise<void> {
  if (!coreModelsPromise) {
    coreModelsPromise = Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
    ]).then(() => undefined);
  }
  return coreModelsPromise;
}

async function ensureSsdModel(): Promise<void> {
  if (!ssdModelPromise) {
    ssdModelPromise = faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL);
  }
  return ssdModelPromise;
}

export interface FaceBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FaceQualityResult {
  passed: boolean;
  reason?: string;
  sharpness: number;
  brightness: number;
  contrast: number;
  yawSymmetry: number;
  rollDegrees: number;
}

export interface DetectedFace {
  descriptor: Float32Array;
  box: FaceBox;
  score: number;
  quality: FaceQualityResult;
}

export interface StrictMatchResult {
  matched: boolean;
  person: Person | null;
  distance: number;
  secondBestDistance: number | null;
  margin: number | null;
  reason: 'matched' | 'no_candidates' | 'distance_too_high' | 'ambiguous_margin';
}

function getSourceDimensions(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
): { width: number; height: number } {
  if (source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight };
  }
  return { width: source.width, height: source.height };
}

function averagePoint(points: faceapi.Point[]): { x: number; y: number } {
  let sx = 0;
  let sy = 0;
  for (const pt of points) {
    sx += pt.x;
    sy += pt.y;
  }
  return { x: sx / points.length, y: sy / points.length };
}

function measureCropMetrics(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  box: FaceBox
): { sharpness: number; brightness: number; contrast: number } {
  const { width: srcW, height: srcH } = getSourceDimensions(source);
  if (srcW === 0 || srcH === 0 || box.width <= 0 || box.height <= 0) {
    return { sharpness: 0, brightness: 0, contrast: 0 };
  }

  if (!qualityCanvas) {
    qualityCanvas = document.createElement('canvas');
    qualityCanvas.width = 96;
    qualityCanvas.height = 96;
  }

  const size = 96;
  const ctx = qualityCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { sharpness: 0, brightness: 0, contrast: 0 };
  }

  const sx = Math.max(0, box.x);
  const sy = Math.max(0, box.y);
  const sw = Math.min(box.width, srcW - sx);
  const sh = Math.min(box.height, srcH - sy);
  if (sw <= 10 || sh <= 10) {
    return { sharpness: 0, brightness: 0, contrast: 0 };
  }

  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, size, size);
  const imgData = ctx.getImageData(0, 0, size, size).data;

  const gray = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const idx = i * 4;
    gray[i] =
      0.299 * imgData[idx] +
      0.587 * imgData[idx + 1] +
      0.114 * imgData[idx + 2];
  }

  // Analyze inner face region (margin 10px..86px) to exclude background edges
  const margin = 10;
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  let lapSum = 0;
  let lapSumSq = 0;
  let lapCount = 0;

  for (let y = margin; y < size - margin; y++) {
    for (let x = margin; x < size - margin; x++) {
      const center = gray[y * size + x];
      sum += center;
      sumSq += center * center;
      count++;

      const lap =
        4 * center -
        gray[(y - 1) * size + x] -
        gray[(y + 1) * size + x] -
        gray[y * size + (x - 1)] -
        gray[y * size + (x + 1)];
      lapSum += lap;
      lapSumSq += lap * lap;
      lapCount++;
    }
  }

  const brightness = count > 0 ? sum / count : 0;
  const contrastVar = count > 0 ? sumSq / count - brightness * brightness : 0;
  const contrast = Math.sqrt(Math.max(0, contrastVar));

  const lapMean = lapCount > 0 ? lapSum / lapCount : 0;
  const sharpness =
    lapCount > 0 ? lapSumSq / lapCount - lapMean * lapMean : 0;

  return { sharpness, brightness, contrast };
}

export function assessFaceQuality(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  box: FaceBox,
  score: number,
  landmarks: faceapi.FaceLandmarks68,
  isStaticImage = false
): FaceQualityResult {
  const { width: srcW, height: srcH } = getSourceDimensions(source);
  const metrics = measureCropMetrics(source, box);

  const leftEye = averagePoint(landmarks.getLeftEye());
  const rightEye = averagePoint(landmarks.getRightEye());
  const nose = landmarks.getNose();
  const noseTip = nose[3] ?? averagePoint(nose);
  const mouth = landmarks.getMouth();
  const mouthLeft = mouth[0];
  const mouthRight = mouth[6];

  const eyeDx = rightEye.x - leftEye.x;
  const eyeDy = rightEye.y - leftEye.y;
  const eyeDist = Math.hypot(eyeDx, eyeDy);
  const rollDegrees = Math.abs((Math.atan2(eyeDy, eyeDx) * 180) / Math.PI);

  const eyeMidX = (leftEye.x + rightEye.x) / 2;
  const eyeMidY = (leftEye.y + rightEye.y) / 2;
  const mouthMidY =
    mouthLeft && mouthRight ? (mouthLeft.y + mouthRight.y) / 2 : box.y + box.height * 0.78;

  const distLeftEyeToNose = Math.abs(noseTip.x - leftEye.x);
  const distRightEyeToNose = Math.abs(rightEye.x - noseTip.x);
  const maxSide = Math.max(distLeftEyeToNose, distRightEyeToNose, 1);
  const minSide = Math.min(distLeftEyeToNose, distRightEyeToNose);
  const yawSymmetry = minSide / maxSide;

  const fail = (reason: string): FaceQualityResult => ({
    passed: false,
    reason,
    sharpness: metrics.sharpness,
    brightness: metrics.brightness,
    contrast: metrics.contrast,
    yawSymmetry,
    rollDegrees,
  });

  if (score < MIN_DETECTION_SCORE) {
    return fail('Low detection confidence — face is unclear or partially covered.');
  }

  const minFacePx = isStaticImage ? 68 : 88;
  if (box.width < minFacePx || box.height < minFacePx) {
    return fail('Face is too small — move closer to the camera.');
  }

  if (srcH > 0 && box.height / srcH < 0.14) {
    return fail('Face is too far away — step closer to frame your face clearly.');
  }

  const edgePad = 4;
  if (
    box.x < edgePad ||
    box.y < edgePad ||
    box.x + box.width > srcW - edgePad ||
    box.y + box.height > srcH - edgePad
  ) {
    return fail('Face is clipped at frame edge — center your face in view.');
  }

  const aspect = box.width / Math.max(1, box.height);
  if (aspect < 0.58 || aspect > 1.48) {
    return fail('Improper face framing — look straight toward the camera.');
  }

  if (eyeDist / Math.max(1, box.width) < 0.25 || eyeDist / Math.max(1, box.width) > 0.64) {
    return fail('Eyes not clearly visible — remove obstructions and look forward.');
  }

  if (rollDegrees > 16) {
    return fail('Head is tilted — hold your head level.');
  }

  const noseOffsetRatio = Math.abs(noseTip.x - eyeMidX) / Math.max(1, eyeDist);
  if (yawSymmetry < 0.58 || noseOffsetRatio > 0.35) {
    return fail('Face is turned sideways — face the camera directly.');
  }

  const verticalNoseRatio = (noseTip.y - eyeMidY) / Math.max(1, box.height);
  if (verticalNoseRatio < 0.16 || verticalNoseRatio > 0.56) {
    return fail('Head tilted up or down — look straight ahead.');
  }

  if ((mouthMidY - noseTip.y) / Math.max(1, box.height) < 0.08) {
    return fail('Lower face occluded or angled — keep full face visible.');
  }

  if (metrics.brightness < 38) {
    return fail('Lighting too dark — face a brighter light source.');
  }
  if (metrics.brightness > 232) {
    return fail('Overexposed lighting — reduce direct glare.');
  }
  if (metrics.contrast < 18) {
    return fail('Face surface lacks detail or is occluded.');
  }
  if (metrics.sharpness < MIN_LAPLACIAN_VARIANCE) {
    return fail('Image is blurry — hold still and keep camera in focus.');
  }

  return {
    passed: true,
    sharpness: metrics.sharpness,
    brightness: metrics.brightness,
    contrast: metrics.contrast,
    yawSymmetry,
    rollDegrees,
  };
}

/**
 * Extracts a single high-quality 128-d face descriptor for student enrollment.
 */
export async function extractFaceDescriptor(
  input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  isStaticImage = false
): Promise<{
  descriptor: number[];
  box: FaceBox;
  score: number;
  quality: FaceQualityResult;
} | null> {
  await loadFaceModels();

  const tinyDetection = await faceapi
    .detectSingleFace(
      input,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.55 })
    )
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (tinyDetection) {
    const box: FaceBox = {
      x: tinyDetection.detection.box.x,
      y: tinyDetection.detection.box.y,
      width: tinyDetection.detection.box.width,
      height: tinyDetection.detection.box.height,
    };
    const quality = assessFaceQuality(
      input,
      box,
      tinyDetection.detection.score,
      tinyDetection.landmarks,
      isStaticImage
    );
    return {
      descriptor: Array.from(tinyDetection.descriptor),
      box,
      score: tinyDetection.detection.score,
      quality,
    };
  }

  if (isStaticImage) {
    await ensureSsdModel();
    const ssdDetection = await faceapi
      .detectSingleFace(input, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.55 }))
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (ssdDetection) {
      const box: FaceBox = {
        x: ssdDetection.detection.box.x,
        y: ssdDetection.detection.box.y,
        width: ssdDetection.detection.box.width,
        height: ssdDetection.detection.box.height,
      };
      const quality = assessFaceQuality(
        input,
        box,
        ssdDetection.detection.score,
        ssdDetection.landmarks,
        true
      );
      return {
        descriptor: Array.from(ssdDetection.descriptor),
        box,
        score: ssdDetection.detection.score,
        quality,
      };
    }
  }

  return null;
}

export async function detectFacesInFrame(
  input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  isStaticImage = false,
  detectorMode: 'tiny' | 'ssd' = 'tiny'
): Promise<DetectedFace[]> {
  await loadFaceModels();

  if (detectorMode === 'ssd') {
    await ensureSsdModel();
    const ssdDetections = await faceapi
      .detectAllFaces(input, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.55 }))
      .withFaceLandmarks()
      .withFaceDescriptors();

    return ssdDetections.map((det) => {
      const box: FaceBox = {
        x: det.detection.box.x,
        y: det.detection.box.y,
        width: det.detection.box.width,
        height: det.detection.box.height,
      };
      return {
        descriptor: det.descriptor,
        box,
        score: det.detection.score,
        quality: assessFaceQuality(
          input,
          box,
          det.detection.score,
          det.landmarks,
          isStaticImage
        ),
      };
    });
  }

  const detections = await faceapi
    .detectAllFaces(
      input,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.55 })
    )
    .withFaceLandmarks()
    .withFaceDescriptors();

  if (detections.length > 0) {
    return detections.map((det) => {
      const box: FaceBox = {
        x: det.detection.box.x,
        y: det.detection.box.y,
        width: det.detection.box.width,
        height: det.detection.box.height,
      };
      return {
        descriptor: det.descriptor,
        box,
        score: det.detection.score,
        quality: assessFaceQuality(
          input,
          box,
          det.detection.score,
          det.landmarks,
          isStaticImage
        ),
      };
    });
  }

  if (isStaticImage) {
    return detectFacesInFrame(input, true, 'ssd');
  }

  return [];
}

function euclideanDistance(a: Float32Array, b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/**
 * Computes strict identity match with both an absolute distance ceiling AND
 * a mandatory margin over the second-closest student so absent students are
 * never falsely marked when another person is detected.
 */
export function matchFaceStrictly(
  descriptor: Float32Array,
  candidates: Person[],
  maxDistance = MAX_MATCH_DISTANCE,
  minMargin = MIN_MATCH_MARGIN
): StrictMatchResult {
  const validCandidates = candidates.filter((p) => p.descriptors.length > 0);
  if (validCandidates.length === 0) {
    return {
      matched: false,
      person: null,
      distance: Infinity,
      secondBestDistance: null,
      margin: null,
      reason: 'no_candidates',
    };
  }

  const scored = validCandidates
    .map((person) => {
      const sampleDistances = person.descriptors
        .map((d) => euclideanDistance(descriptor, d))
        .sort((a, b) => a - b);

      const minDist = sampleDistances[0];
      // When a student has multiple reference photos, blend the closest two slightly
      // so a single outlier sample cannot accidentally trigger a false positive.
      const effectiveDist =
        sampleDistances.length >= 2
          ? sampleDistances[0] * 0.65 + sampleDistances[1] * 0.35
          : minDist;

      return { person, distance: effectiveDist, minDist };
    })
    .sort((a, b) => a.distance - b.distance);

  const best = scored[0];
  const second = scored.length > 1 ? scored[1] : null;
  const margin = second ? second.distance - best.distance : null;

  if (best.distance > maxDistance) {
    return {
      matched: false,
      person: null,
      distance: best.distance,
      secondBestDistance: second ? second.distance : null,
      margin,
      reason: 'distance_too_high',
    };
  }

  if (margin !== null && margin < minMargin) {
    return {
      matched: false,
      person: null,
      distance: best.distance,
      secondBestDistance: second ? second.distance : null,
      margin,
      reason: 'ambiguous_margin',
    };
  }

  return {
    matched: true,
    person: best.person,
    distance: best.distance,
    secondBestDistance: second ? second.distance : null,
    margin,
    reason: 'matched',
  };
}

/**
 * Crops a clean 160x160 JPEG avatar thumbnail centered around the detected face box.
 */
export function createFaceThumbnail(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  box: FaceBox
): string {
  const { width: srcWidth, height: srcHeight } = getSourceDimensions(source);

  const size = Math.max(box.width, box.height) * 1.45;
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;

  const sx = Math.max(0, centerX - size / 2);
  const sy = Math.max(0, centerY - size / 2);
  const sw = Math.min(size, srcWidth - sx);
  const sh = Math.min(size, srcHeight - sy);

  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, 160, 160);
  return canvas.toDataURL('image/jpeg', 0.78);
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}
