import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BarTrack, barAt, bodyCenter, combinedCenter, leanText, repReports, squatReps } from '../src/lib/balance';
import { FrameAngles, JOINTS, PoseClip, clipAngles } from '../src/lib/pose';

const near = (a: number | null, b: number, eps = 0.001) => assert.ok(a != null && Math.abs(a - b) < eps, `${a} ≠ ${b}`);
const knees = (...k: (number | null)[]): FrameAngles[] => k.map((knee, i) => ({ t: i, knee, hip: null, trunk: null }));

test('squatReps는 다 앉았다 일어선 것만 센다', () => {
  assert.deepEqual(squatReps(knees(170, 160, 100, 80, 110, 160, 170, 90, 155)), [
    { start: 1, bottom: 3, end: 5 },
    { start: 6, bottom: 7, end: 8 },
  ]);
  // 살짝 굽힌 것, 일어서지 않은 것, 앉은 채 시작한 것
  assert.equal(squatReps(knees(170, 130, 170, 80)).length, 0);
  assert.equal(squatReps(knees(80, 170)).length, 0);
  assert.equal(squatReps(knees(170, null, 80, null, 170)).length, 1);
});

test('잠깐 굽힌 것으로 잡힌 장면은 반복으로 세지 않는다', () => {
  const at = (step: number) => knees(170, 100, 110, 170).map((a, i) => ({ ...a, t: i * step }));
  assert.equal(squatReps(at(0.1)).length, 0);
  assert.equal(squatReps(at(0.3)).length, 1);
});

/** 오른쪽을 보고 하는 스쿼트. dir -1이면 좌우를 뒤집고, shift는 가장 낮은 지점에서 상체와 엉덩이를 앞으로 옮긴다 */
function squat(shift = 0, dir = 1): PoseClip {
  const W = 1000;
  const H = 2000;
  const pose = (d: number) => {
    const p: Record<string, [number, number]> = {
      rightAnkle: [500, 1800],
      rightKnee: [500 + 100 * d, 1400],
      rightHip: [500 - 250 * d + shift * d, 1000 + 400 * d],
      rightShoulder: [500 + 50 * d + shift * d, 500 + 450 * d],
    };
    return JOINTS.flatMap((j) => (p[j] ? [(dir > 0 ? p[j][0] : W - p[j][0]) / W, p[j][1] / H, 0.9] : [0, 0, 0]));
  };
  const depth = [0, 0, 0.5, 1, 1, 1, 0.5, 0, 0];
  return {
    width: W, height: H, duration: 1, maxPeople: 1, processingMs: 1, device: 'test', os: 'test',
    frames: depth.map((d, i) => ({ t: i / 10, joints: pose(d) })),
  };
}
const report = (clip: PoseClip, bar: BarTrack | null = null, weight = 0) =>
  repReports(clip, clipAngles(clip, 'right'), 'right', bar, bar ? { bodyWeight: 80, weight } : null);

test('부위 비율의 합은 1이고, 서 있으면 무게중심이 발목 위에 있다', () => {
  const clip = squat();
  const c = bodyCenter(clip, clip.frames[0], 'right')!;
  near(c.x, 500);
  assert.ok(c.y > 500 && c.y < 1400);
});

test('관절이 모자라면 무게중심을 내지 않는다', () => {
  assert.equal(bodyCenter(squat(), { t: 0, joints: [] }, 'right'), null);
});

test('combinedCenter는 무거운 쪽으로 간다', () => {
  assert.deepEqual(combinedCenter({ x: 0, y: 0 }, 80, { x: 100, y: 10 }, 240), { x: 75, y: 7.5 });
});

test('앞으로 쏠리면 lean이 커지고, 보는 방향이 바뀌어도 같다', () => {
  const [a] = report(squat());
  const [b] = report(squat(150));
  const [m] = report(squat(150, -1));
  assert.ok(b.lean! > a.lean!);
  near(m.lean, b.lean!);
});

test('바벨이 앞에 있으면 무거울수록 더 앞으로 쏠리고, 움직인 폭을 잰다', () => {
  const clip = squat();
  const bar: BarTrack = { lost: false, processingMs: 1, points: clip.frames.map((f, i) => ({ t: f.t, x: i % 2 ? 0.7 : 0.65, y: 0.4 })) };
  const light = report(clip, bar, 20)[0];
  const heavy = report(clip, bar, 200)[0];
  assert.ok(heavy.lean! > light.lean!);
  near(heavy.barDrift! * heavy.foot!.length, 50, 0.01);
});

test('도중에 놓친 바벨은 폭도, 합친 무게중심도 내지 않는다', () => {
  const clip = squat();
  const bar: BarTrack = { lost: true, processingMs: 1, points: [{ t: 0, x: 0.5, y: 0.4 }, { t: 0.1, x: 0.5, y: 0.4 }] };
  const [r] = report(clip, bar, 100);
  assert.equal(r.barDrift, null);
  assert.equal(r.lean, null);
});

test('따라간 기록이 비었거나 그 시각과 멀면 바벨 위치가 없다', () => {
  const clip = squat();
  assert.equal(barAt(clip, { points: [], lost: true, processingMs: 1 }, 0), null);
  assert.equal(barAt(clip, { points: [{ t: 0, x: 0.5, y: 0.5 }], lost: true, processingMs: 1 }, 1), null);
});

test('무릎과 발목이 겹쳐 잡히면 발 길이로 나누지 않고 쏠림을 비워 둔다', () => {
  const clip = squat();
  const knee = JOINTS.indexOf('rightKnee') * 3;
  const ankle = JOINTS.indexOf('rightAnkle') * 3;
  const angles = clipAngles(clip, 'right');
  for (const f of clip.frames) f.joints.splice(ankle, 3, ...f.joints.slice(knee, knee + 3));
  const [r] = repReports(clip, angles, 'right', null, null);
  assert.equal(r.foot, null);
  assert.equal(r.lean, null);
});

test('사람이 없는 영상은 반복도 각도도 없다', () => {
  const clip = squat();
  clip.frames.forEach((f) => (f.joints = []));
  assert.deepEqual(report(clip), []);
});

test('leanText', () => {
  assert.deepEqual([0.3, 0, -0.3].map(leanText), ['앞쪽', '가운데', '뒤쪽']);
});
