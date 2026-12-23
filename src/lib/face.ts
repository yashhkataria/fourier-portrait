import { FaceLandmarker, FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';

export type Pt = [number, number];
/** Everything is in 0..1 of the image. */
export interface Face { box: { x: number; y: number; w: number; h: number }; eyes: Pt[][]; brows: Pt[][]; irises: { c: Pt; r: number }[]; lips: Pt[][]; oval: Pt[] }
export interface Person { mask: Float32Array; w: number; h: number }

let ready: Promise<{ face: FaceLandmarker; person: ImageSegmenter }> | undefined;

export function loadVision() {
  return ready ??= (async () => {
    const files = await FilesetResolver.forVisionTasks('/vendor');
    const [face, person] = await Promise.all([
      FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 4, minFaceDetectionConfidence: 0.4 }),
      ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath: '/models/selfie_segmenter.tflite', delegate: 'CPU' }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false }),
    ]);
    return { face, person };
  })().catch(e => { ready = undefined; throw e; });
}

// Landmark numbers of the MediaPipe face mesh, in drawing order.
const EYES = [[33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7, 33], [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249, 263]];
const BROWS = [[70, 63, 105, 66, 107, 55, 65, 52, 53, 46, 70], [300, 293, 334, 296, 336, 285, 295, 282, 283, 276, 300]];
const LIPS = [[61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146, 61], [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308], [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308]];
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const IRISES = [[468, 469, 470, 471, 472], [473, 474, 475, 476, 477]];

/** The largest face in the picture, if there is one. */
export async function findFace(img: HTMLCanvasElement): Promise<Face | null> {
  const { face } = await loadVision(), found = face.detect(img).faceLandmarks;
  const faces = found.map(l => {
    const at = (i: number): Pt => [l[i].x, l[i].y], xs = OVAL.map(i => l[i].x), ys = OVAL.map(i => l[i].y);
    const x = Math.min(...xs), y = Math.min(...ys), box = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    return {
      box, eyes: EYES.map(e => e.map(at)), brows: BROWS.map(e => e.map(at)), lips: LIPS.map(e => e.map(at)), oval: OVAL.map(at),
      irises: IRISES.map(([c, ...ring]) => ({ c: at(c), r: ring.reduce((s, i) => s + Math.hypot(l[i].x - l[c].x, (l[i].y - l[c].y) * (img.height / img.width)), 0) / 4 })),
    };
  });
  return faces.sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h)[0] ?? null;
}

export async function findPerson(img: HTMLCanvasElement): Promise<Person | null> {
  const { person } = await loadVision(), r = person.segment(img), m = r.confidenceMasks?.at(-1);
  const out = m ? { mask: m.getAsFloat32Array().slice(), w: m.width, h: m.height } : null;
  r.close();
  return out;
}
