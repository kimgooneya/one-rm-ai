/** 영상에서 뽑은 관절 위치로 각도를 계산한다. React Native를 import하지 않는 순수 함수만 둔다 */

/** 관절 순서. modules/pose-video/ios/PoseExtractor.swift의 joints와 같아야 한다 */
export const JOINTS = [
  'nose', 'neck', 'root',
  'leftShoulder', 'leftElbow', 'leftWrist', 'leftHip', 'leftKnee', 'leftAnkle',
  'rightShoulder', 'rightElbow', 'rightWrist', 'rightHip', 'rightKnee', 'rightAnkle',
] as const;
export type Joint = (typeof JOINTS)[number];
export type Side = 'left' | 'right';

export interface PoseFrame {
  /** 영상 시작부터 잰 시간(초) */
  t: number;
  /** 관절마다 x, y, 신뢰도. 좌표는 화면 왼쪽 위가 0, 오른쪽 아래가 1. 사람을 못 찾은 프레임은 비어 있다 */
  joints: number[];
}

export interface PoseClip {
  width: number;
  height: number;
  duration: number;
  frames: PoseFrame[];
  /** 한 프레임에 잡힌 사람 수의 최댓값 */
  maxPeople: number;
  processingMs: number;
  device: string;
  os: string;
}

export interface Point {
  x: number;
  y: number;
}

/** 이보다 신뢰도가 낮은 관절은 그리지도 재지도 않는다 */
export const MIN_CONFIDENCE = 0.3;

/** 관절의 화면 위치(픽셀). 믿을 수 없으면 null */
export function pointAt(clip: Pick<PoseClip, 'width' | 'height'>, frame: PoseFrame, joint: Joint): Point | null {
  const i = JOINTS.indexOf(joint) * 3;
  const confidence = frame.joints[i + 2];
  if (confidence == null || confidence < MIN_CONFIDENCE) return null;
  return { x: frame.joints[i] * clip.width, y: frame.joints[i + 1] * clip.height };
}

const PAIRS = ['Shoulder', 'Elbow', 'Wrist', 'Hip', 'Knee', 'Ankle'] as const;
/** 두 관절이 화면 높이의 이 비율보다 가까우면 한 점에 겹쳐 잡힌 것으로 보고 위치의 기준으로 삼지 않는다 */
const OVERLAP = 0.02;

/**
 * 프레임 사이에서 뒤바뀐 왼쪽과 오른쪽을 바로잡는다. 비스듬히 찍힌 영상에서는 두 다리의 이름이 자주 서로 바뀌는데,
 * 그대로 두면 편 다리와 굽힌 다리를 오가며 하지 않은 반복이 세어진다. 관절마다 앞 프레임과 가까운 쪽으로 잇는다.
 * 첫 프레임에서 뒤바뀐 것은 알 수 없지만, 영상 내내 같은 다리를 재는 데는 문제가 없다.
 */
export function steadySides(clip: PoseClip): PoseClip {
  const last = new Map<string, [Point, Point]>();
  const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const frames = clip.frames.map((f) => {
    const joints = [...f.joints];
    for (const name of PAIRS) {
      let l = pointAt(clip, f, `left${name}`);
      let r = pointAt(clip, f, `right${name}`);
      if (!l || !r) continue;
      const before = last.get(name);
      if (before && gap(l, before[1]) + gap(r, before[0]) < gap(l, before[0]) + gap(r, before[1])) {
        const a = JOINTS.indexOf(`left${name}`) * 3;
        const b = JOINTS.indexOf(`right${name}`) * 3;
        for (let k = 0; k < 3; k++) [joints[a + k], joints[b + k]] = [joints[b + k], joints[a + k]];
        [l, r] = [r, l];
      }
      if (gap(l, r) > clip.height * OVERLAP) last.set(name, [l, r]);
    }
    return { ...f, joints };
  });
  return { ...clip, frames };
}

/** b를 꼭짓점으로 하는 각도(0–180도) */
export function angleAt(a: Point, b: Point, d: Point): number {
  const u = Math.atan2(a.y - b.y, a.x - b.x);
  const v = Math.atan2(d.y - b.y, d.x - b.x);
  const deg = Math.abs(((u - v) * 180) / Math.PI);
  return deg > 180 ? 360 - deg : deg;
}

export interface FrameAngles {
  t: number;
  /** 엉덩이–무릎–발목. 다리를 펴면 180도 */
  knee: number | null;
  /** 어깨–엉덩이–무릎. 똑바로 서면 180도 */
  hip: number | null;
  /** 상체가 수직에서 기운 정도. 똑바로 서면 0도 */
  trunk: number | null;
}

/** 카메라 쪽으로 보이는 몸의 옆면. 반대쪽 다리는 가려져 위치가 흔들리므로 영상 내내 한쪽만 쓴다 */
export function visibleSide(clip: PoseClip): Side {
  const total = (side: Side) => {
    const idx = (['Shoulder', 'Hip', 'Knee', 'Ankle'] as const).map((p) => JOINTS.indexOf(`${side}${p}`) * 3 + 2);
    return clip.frames.reduce((sum, f) => sum + idx.reduce((n, i) => n + (f.joints[i] ?? 0), 0), 0);
  };
  return total('left') >= total('right') ? 'left' : 'right';
}

function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** 프레임마다의 각도. 한 프레임만 튀는 값은 앞뒤 프레임과의 중앙값으로 누른다 */
export function clipAngles(clip: PoseClip, side: Side): FrameAngles[] {
  const raw = clip.frames.map((f): FrameAngles => {
    const shoulder = pointAt(clip, f, `${side}Shoulder`);
    const hip = pointAt(clip, f, `${side}Hip`);
    const knee = pointAt(clip, f, `${side}Knee`);
    const ankle = pointAt(clip, f, `${side}Ankle`);
    return {
      t: f.t,
      knee: hip && knee && ankle ? angleAt(hip, knee, ankle) : null,
      hip: shoulder && hip && knee ? angleAt(shoulder, hip, knee) : null,
      trunk: shoulder && hip ? angleAt(shoulder, hip, { x: hip.x, y: hip.y - 1 }) : null,
    };
  });
  const smooth = (key: 'knee' | 'hip' | 'trunk', i: number) => {
    if (raw[i][key] == null) return null;
    return median(raw.slice(Math.max(0, i - 1), i + 2).flatMap((f) => f[key] ?? []));
  };
  return raw.map((f, i) => ({ t: f.t, knee: smooth('knee', i), hip: smooth('hip', i), trunk: smooth('trunk', i) }));
}

/** 시간 t에 가장 가까운 프레임의 위치. frames는 시간순이다. 비어 있으면 -1 */
export function frameIndexAt(frames: { t: number }[], t: number): number {
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && t - frames[lo - 1].t < frames[lo].t - t) return lo - 1;
  return hi < 0 ? -1 : lo;
}

export interface ClipQuality {
  /** 세 각도를 모두 잴 수 있었던 프레임의 비율(0–1) */
  measured: number;
  /** 몸통 길이에 대한 어깨너비의 비율. 옆에서 찍으면 작고 정면이면 크다. 잴 수 없으면 null */
  shoulderSpread: number | null;
  /** 각도를 믿기 어려운 까닭 */
  issues: ('few-frames' | 'not-side-view' | 'many-people')[];
}

/** 이 비율을 넘으면 옆모습이 아니라고 본다. 시험 영상으로 맞춰야 하는 임시 값이다 */
export const MAX_SIDE_SPREAD = 0.4;
/** 각도를 잰 프레임이 이보다 적으면 믿지 않는다. 시험 영상으로 맞춰야 하는 임시 값이다 */
export const MIN_MEASURED = 0.8;

export function clipQuality(clip: PoseClip, angles: FrameAngles[]): ClipQuality {
  const full = angles.filter((a) => a.knee != null && a.hip != null && a.trunk != null).length;
  const measured = angles.length ? full / angles.length : 0;
  const spreads = clip.frames.flatMap((f) => {
    const l = pointAt(clip, f, 'leftShoulder');
    const r = pointAt(clip, f, 'rightShoulder');
    const neck = pointAt(clip, f, 'neck');
    const root = pointAt(clip, f, 'root');
    if (!l || !r || !neck || !root) return [];
    const torso = Math.hypot(neck.x - root.x, neck.y - root.y);
    return torso > 0 ? [Math.hypot(l.x - r.x, l.y - r.y) / torso] : [];
  });
  const shoulderSpread = spreads.length ? median(spreads) : null;
  const issues: ClipQuality['issues'] = [];
  if (measured < MIN_MEASURED) issues.push('few-frames');
  if (shoulderSpread != null && shoulderSpread > MAX_SIDE_SPREAD) issues.push('not-side-view');
  if (clip.maxPeople > 1) issues.push('many-people');
  return { measured, shoulderSpread, issues };
}

/** 무릎이 가장 많이 굽은 프레임의 위치. 무릎을 잰 프레임이 없으면 -1 */
export function deepestFrame(angles: FrameAngles[]): number {
  return angles.reduce((best, a, i) => (a.knee != null && (best < 0 || a.knee < angles[best].knee!) ? i : best), -1);
}

/** 영상 하나의 처리 시간 기록. 기기마다 얼마나 걸리는지 비교하려고 남긴다 */
export interface PoseRun {
  at: number;
  device: string;
  os: string;
  clipSec: number;
  processingMs: number;
  frames: number;
  width: number;
  height: number;
  measured: number;
}

export function poseRun(clip: PoseClip, quality: ClipQuality, at: number): PoseRun {
  return {
    at,
    device: clip.device,
    os: clip.os,
    clipSec: clip.duration,
    processingMs: clip.processingMs,
    frames: clip.frames.length,
    width: clip.width,
    height: clip.height,
    measured: quality.measured,
  };
}
