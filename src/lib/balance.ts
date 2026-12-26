/**
 * 옆에서 찍은 영상의 반복 횟수, 바벨 경로, 무게중심 추정.
 * 무게중심은 평균 신체 비율로 어림한 값이라 화면에는 언제나 "추정"으로 보여 준다.
 */
import { FrameAngles, Joint, Point, PoseClip, PoseFrame, Side, frameIndexAt, pointAt } from './pose';

export interface BarTrack {
  /** 짚은 순간부터의 바벨 위치. 화면 왼쪽 위가 0, 오른쪽 아래가 1 */
  points: { t: number; x: number; y: number }[];
  /** 영상이 끝나기 전에 바벨을 놓쳤는지 */
  lost: boolean;
  processingMs: number;
}

export interface Rep {
  /** 프레임 위치 */
  start: number;
  bottom: number;
  end: number;
}

/** 무릎을 이만큼 굽혀야 한 번으로 세고, 이만큼 펴야 끝난 것으로 본다. 시험 영상으로 맞춰야 하는 임시 값이다 */
const BENT = 120;
const STRAIGHT = 150;
/** 이보다 짧으면(초) 관절을 잠깐 잘못 잡은 것으로 보고 세지 않는다 */
const MIN_REP_SEC = 0.5;

/** 무릎 각도로 나눈 반복. 앉은 채 시작한 첫 번째 것과 다시 일어서지 않은 마지막 것은 세지 않는다 */
export function squatReps(angles: FrameAngles[]): Rep[] {
  const reps: Rep[] = [];
  let start: number | null = null;
  let bottom = -1;
  angles.forEach((a, i) => {
    if (a.knee == null) return;
    if (a.knee >= STRAIGHT) {
      if (start != null && bottom >= 0 && a.t - angles[start].t >= MIN_REP_SEC) reps.push({ start, bottom, end: i });
      start = i;
      bottom = -1;
    } else if (start != null && a.knee <= BENT && (bottom < 0 || a.knee < angles[bottom].knee!)) {
      bottom = i;
    }
  });
  return reps;
}

/** 시간 t의 바벨 위치(픽셀). 그 근처에 따라간 기록이 없으면 null */
export function barAt(clip: PoseClip, bar: BarTrack, t: number): Point | null {
  const p = bar.points[frameIndexAt(bar.points, t)];
  return p && Math.abs(p.t - t) <= 0.1 ? { x: p.x * clip.width, y: p.y * clip.height } : null;
}

/**
 * 몸의 무게중심(픽셀). 부위마다 몸무게에서 차지하는 비율과 중심 위치는 Winter(Biomechanics and Motor Control
 * of Human Movement)의 표를 쓴다. 옆에서 찍어 겹쳐 보이는 두 팔과 두 다리는 보이는 쪽을 두 배로 센다.
 * 원판에 가려지기 쉬운 팔과 머리는 못 찾으면 어깨에 있다고 본다.
 */
export function bodyCenter(clip: PoseClip, frame: PoseFrame, side: Side): Point | null {
  const at = (j: Joint) => pointAt(clip, frame, j);
  const shoulder = at(`${side}Shoulder`);
  const hip = at(`${side}Hip`);
  const knee = at(`${side}Knee`);
  const ankle = at(`${side}Ankle`);
  if (!shoulder || !hip || !knee || !ankle) return null;
  const elbow = at(`${side}Elbow`) ?? shoulder;
  const wrist = at(`${side}Wrist`) ?? elbow;
  const head = at('nose') ?? shoulder;
  const parts: [number, Point, Point, number][] = [
    [0.081, head, head, 0],
    [0.497, shoulder, hip, 0.5],
    [0.056, shoulder, elbow, 0.436],
    [0.044, elbow, wrist, 0.682],
    [0.2, hip, knee, 0.433],
    [0.122, knee, ankle, 0.606],
  ];
  return parts.reduce(
    (sum, [mass, a, b, k]) => ({ x: sum.x + mass * (a.x + (b.x - a.x) * k), y: sum.y + mass * (a.y + (b.y - a.y) * k) }),
    { x: 0, y: 0 },
  );
}

/** 몸과 바벨을 합친 무게중심. 두 무게의 단위는 같아야 한다 */
export function combinedCenter(body: Point, bodyWeight: number, bar: Point, load: number): Point {
  const total = bodyWeight + load;
  return { x: (body.x * bodyWeight + bar.x * load) / total, y: (body.y * bodyWeight + bar.y * load) / total };
}

export interface Foot {
  /** 발 가운데(픽셀). 발끝을 찾지 못해 발목과 정강이 길이로 어림한다 */
  middle: Point;
  /** 어림한 발 길이(픽셀) */
  length: number;
}

function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  return v[v.length >> 1];
}

/**
 * 반복 하나 동안의 발 위치. 발은 움직이지 않는다고 보고 발목의 중앙값을 쓴다.
 * 발 길이는 정강이의 0.62배(키의 15.2%와 24.6%), 발목에서 발 가운데까지는 발 길이의 0.27배로 어림한다.
 */
export function footOf(clip: PoseClip, rep: Rep, side: Side, facing: 1 | -1): Foot | null {
  const legs = clip.frames.slice(rep.start, rep.end + 1).flatMap((f) => {
    const knee = pointAt(clip, f, `${side}Knee`);
    const ankle = pointAt(clip, f, `${side}Ankle`);
    return knee && ankle ? [{ ankle, shin: Math.hypot(knee.x - ankle.x, knee.y - ankle.y) }] : [];
  });
  if (!legs.length) return null;
  const length = 0.62 * median(legs.map((l) => l.shin));
  // 이 길이로 나누므로 무릎과 발목이 겹쳐 잡혔으면 알 수 없는 것으로 둔다
  if (!(length > 0)) return null;
  return {
    length,
    middle: { x: median(legs.map((l) => l.ankle.x)) + facing * 0.27 * length, y: median(legs.map((l) => l.ankle.y)) },
  };
}

/** 바라보는 쪽. 앉으면 무릎이 엉덩이보다 앞에 있다. 화면 오른쪽이면 1 */
export function facingOf(clip: PoseClip, rep: Rep, side: Side): 1 | -1 | null {
  const f = clip.frames[rep.bottom];
  const hip = pointAt(clip, f, `${side}Hip`);
  const knee = pointAt(clip, f, `${side}Knee`);
  return hip && knee ? (knee.x >= hip.x ? 1 : -1) : null;
}

export interface Load {
  bodyWeight: number;
  weight: number;
}

export interface RepReport {
  rep: Rep;
  foot: Foot | null;
  knee: number;
  trunk: number | null;
  /** 가장 낮은 지점의 무게중심이 발 가운데에서 앞(+)이나 뒤(−)로 벗어난 정도. 발 길이에 대한 비율 */
  lean: number | null;
  /** 바벨이 앞뒤로 움직인 폭. 발 길이에 대한 비율 */
  barDrift: number | null;
}

/** 프레임의 무게중심. 바벨 위치와 무게를 모두 알면 바벨까지 합친다 */
export function centerAt(clip: PoseClip, index: number, side: Side, bar: BarTrack | null, load: Load | null): Point | null {
  const frame = clip.frames[index];
  const body = frame ? bodyCenter(clip, frame, side) : null;
  if (!body || !bar || !load) return body;
  const b = barAt(clip, bar, frame.t);
  return b ? combinedCenter(body, load.bodyWeight, b, load.weight) : null;
}

export function repReports(clip: PoseClip, angles: FrameAngles[], side: Side, bar: BarTrack | null, load: Load | null): RepReport[] {
  return squatReps(angles).map((rep) => {
    const facing = facingOf(clip, rep, side);
    const foot = facing ? footOf(clip, rep, side, facing) : null;
    const center = centerAt(clip, rep.bottom, side, bar, load);
    const from = clip.frames[rep.start].t;
    const to = clip.frames[rep.end].t;
    const track = bar?.points ?? [];
    // 바벨을 놓쳤거나 반복 도중에 짚었으면 그 반복의 폭은 알 수 없다
    const covered = track.length > 0 && track[0].t <= from + 0.1 && track[track.length - 1].t >= to - 0.1;
    const xs = track.filter((p) => p.t >= from && p.t <= to).map((p) => p.x * clip.width);
    return {
      rep,
      foot,
      knee: angles[rep.bottom].knee!,
      trunk: angles[rep.bottom].trunk,
      lean: center && foot && facing ? ((center.x - foot.middle.x) * facing) / foot.length : null,
      barDrift: covered && xs.length && foot ? (Math.max(...xs) - Math.min(...xs)) / foot.length : null,
    };
  });
}

/** 발 길이의 이 비율 안이면 가운데로 본다. 시험 영상으로 맞춰야 하는 임시 값이다 */
const MIDDLE = 0.12;

export function leanText(lean: number): string {
  return lean > MIDDLE ? '앞쪽' : lean < -MIDDLE ? '뒤쪽' : '가운데';
}
