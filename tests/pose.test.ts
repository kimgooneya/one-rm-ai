import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JOINTS, Joint, PoseClip, angleAt, clipAngles, clipQuality, deepestFrame, frameIndexAt, pointAt, steadySides, visibleSide } from '../src/lib/pose';

/** 픽셀 위치로 프레임을 만든다. 적지 않은 관절은 신뢰도 0 */
function clipOf(poses: Partial<Record<Joint, [number, number, number?]>>[], width = 1080, height = 1920): PoseClip {
  return {
    width,
    height,
    duration: poses.length / 15,
    maxPeople: 1,
    processingMs: 100,
    device: 'test',
    os: 'test',
    frames: poses.map((p, i) => ({
      t: i / 15,
      joints: JOINTS.flatMap((j) => {
        const v = p[j];
        return v ? [v[0] / width, v[1] / height, v[2] ?? 0.9] : [0, 0, 0];
      }),
    })),
  };
}

const standing = { rightShoulder: [500, 400], rightHip: [500, 900], rightKnee: [500, 1300], rightAnkle: [500, 1700] } as const;
// 무릎 직각, 허벅지 수평, 상체 45도
const parallel = { rightShoulder: [400, 1000], rightHip: [100, 1300], rightKnee: [500, 1300], rightAnkle: [500, 1700] } as const;
const near = (a: number | null, b: number) => assert.ok(a != null && Math.abs(a - b) < 0.01, `${a} ≠ ${b}`);

test('관절 순서는 Swift 쪽과 같다', () => {
  const swift = readFileSync(new URL('../modules/pose-video/ios/PoseExtractor.swift', import.meta.url), 'utf8');
  const list = swift.match(/static let joints:[^=]*= \[([^\]]*)\]/)![1];
  assert.deepEqual([...list.matchAll(/\.(\w+)/g)].map((m) => m[1]), [...JOINTS]);
});

test('angleAt은 방향과 상관없이 0–180도를 준다', () => {
  near(angleAt({ x: 0, y: -1 }, { x: 0, y: 0 }, { x: 0, y: 1 }), 180);
  near(angleAt({ x: -1, y: 0.01 }, { x: 0, y: 0 }, { x: -1, y: -0.01 }), 1.1459);
  near(angleAt({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 }), 90);
});

test('세로 영상에서도 화면 비율에 찌그러지지 않은 각도를 잰다', () => {
  const [up] = clipAngles(clipOf([standing as never]), 'right');
  near(up.knee, 180);
  near(up.hip, 180);
  near(up.trunk, 0);
  const [down] = clipAngles(clipOf([parallel as never]), 'right');
  near(down.knee, 90);
  near(down.hip, 45);
  near(down.trunk, 45);
});

test('한 프레임만 튄 값은 앞뒤 값으로 누르고, 못 잰 프레임은 비워 둔다', () => {
  const a = clipAngles(clipOf([standing as never, parallel as never, standing as never, {}]), 'right');
  near(a[1].knee, 180);
  assert.equal(a[3].knee, null);
});

test('신뢰도가 낮은 관절은 재지 않는다', () => {
  const [a] = clipAngles(clipOf([{ ...standing, rightAnkle: [500, 1700, 0.1] } as never]), 'right');
  assert.equal(a.knee, null);
  near(a.hip, 180);
});

test('visibleSide는 더 잘 보이는 쪽을 고른다', () => {
  assert.equal(visibleSide(clipOf([standing as never])), 'right');
});

test('steadySides는 프레임 사이에서 뒤바뀐 두 다리를 바로잡는다', () => {
  // 비스듬히 찍힌 실제 영상에서 나온 모양: 두 무릎이 서로 바뀌거나 한 점에 겹쳐 잡힌다
  const L: [number, number] = [240, 1300];
  const R: [number, number] = [440, 1300];
  const clip = clipOf([
    { leftKnee: L, rightKnee: R },
    { leftKnee: R, rightKnee: L },
    { leftKnee: L, rightKnee: [241, 1300] },
    { leftKnee: R, rightKnee: L },
    { rightKnee: L },
    { leftKnee: L, rightKnee: R },
  ]);
  const fixed = steadySides(clip);
  const x = (i: number, j: Joint) => Math.round(pointAt(fixed, fixed.frames[i], j)?.x ?? -1);
  assert.deepEqual([0, 1, 3, 5].map((i) => [x(i, 'leftKnee'), x(i, 'rightKnee')]), [[240, 440], [240, 440], [240, 440], [240, 440]]);
  assert.equal(x(4, 'leftKnee'), -1);
  // 원래 값은 바꾸지 않는다
  assert.equal(Math.round(pointAt(clip, clip.frames[1], 'leftKnee')!.x), 440);
});

test('옆모습이 아니거나 잰 프레임이 적으면 까닭을 남긴다', () => {
  const trunk = { neck: [500, 400], root: [500, 900] };
  const side = clipOf([{ ...standing, ...trunk, leftShoulder: [530, 400] } as never]);
  assert.deepEqual(clipQuality(side, clipAngles(side, 'right')).issues, []);
  const front = clipOf([{ ...standing, ...trunk, leftShoulder: [850, 400] } as never]);
  assert.deepEqual(clipQuality(front, clipAngles(front, 'right')).issues, ['not-side-view']);
  const lost = clipOf([standing as never, {}, {}]);
  assert.deepEqual(clipQuality(lost, clipAngles(lost, 'right')).issues, ['few-frames']);
  const none = clipOf([]);
  assert.deepEqual(clipQuality(none, []).issues, ['few-frames']);
});

test('deepestFrame과 frameIndexAt', () => {
  const a = clipAngles(clipOf([standing, standing, parallel, parallel, parallel, standing] as never), 'right');
  assert.equal(deepestFrame(a), 2);
  assert.equal(deepestFrame([]), -1);
  assert.equal(frameIndexAt(a, 0.09), 1);
  assert.equal(frameIndexAt(a, 0.11), 2);
  assert.equal(frameIndexAt(a, 99), 5);
  assert.equal(frameIndexAt([], 1), -1);
});
