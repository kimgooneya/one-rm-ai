import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  e1rm,
  exerciseHistory,
  isE1rmDeclining,
  isEffectiveSet,
  lastEntry,
  monthWeeks,
  muscleLevel,
  SESSION_LEVEL_STEPS,
  sessionMuscleStats,
  WEEK_LEVEL_STEPS,
  muscleStats,
  newE1rmPRs,
  repPRs,
  rpeRatio,
  weightFor,
  sessionVolume,
  sessionsByDay,
  dayKey,
  weekStart,
  avgRestSec,
  entrySummary,
  periodRange,
  periodSummary,
  groupStats,
  trendDelta,
  trendSeries,
} from '../src/lib/calc';
import type { Session, SetEntry, SetType } from '../src/types';

function set(weight: number, reps: number, rpe: number | null, type: SetType = 'work', done = true): SetEntry {
  return {
    id: `${weight}-${reps}-${rpe}-${type}`,
    type,
    weight,
    reps,
    rpe,
    done,
    completedAt: null,
    restSec: null,
    tempo: '',
    failed: false,
    pain: '',
    note: '',
  };
}

function session(id: string, startedAt: number, exerciseId: string, sets: SetEntry[]): Session {
  return {
    id,
    startedAt,
    endedAt: startedAt + 3600_000,
    pre: { sleepHours: null, fatigue: null, soreness: null, stress: null, bodyWeight: null },
    post: null,
    exercises: [
      {
        id: `${id}-x`,
        exerciseId,
        variation: '',
        equipment: { belt: false, sleeves: false, straps: false, wraps: false },
        note: '',
        sets,
      },
    ],
  };
}

test('e1rm: 1회 RPE 10은 그 무게 그대로', () => {
  assert.equal(e1rm(100, 1, 10), 100);
});

test('e1rm: RPE가 낮을수록 추정치가 높다', () => {
  assert.equal(e1rm(100, 5, 10), 100 / rpeRatio(5, 10)!);
  assert.equal(e1rm(100, 5, 8), 100 / rpeRatio(5, 8)!);
  assert.ok(e1rm(100, 5, 8)! > e1rm(100, 5, 10)!);
  assert.equal(e1rm(100, 5, null), e1rm(100, 5, 10));
});

const near = (v: number | null, want: number) => assert.ok(v != null && Math.abs(v - want) < 1e-9, `${v} != ${want}`);

test('rpeRatio: RPE 표의 값', () => {
  near(rpeRatio(1, 10), 1);
  near(rpeRatio(1, 6.5), 0.878);
  near(rpeRatio(5, 8), 0.811);
  near(rpeRatio(8, 9.5), 0.774);
  near(rpeRatio(10, 10), 0.739);
  near(rpeRatio(12, 10), 0.68);
  near(rpeRatio(12, 6.5), 0.586);
  // 표에 없는 RPE 6도 값이 있고, 6.5보다 가볍다
  assert.ok(rpeRatio(12, 6)! < 0.586);
  assert.equal(rpeRatio(13, 8), null);
  assert.equal(rpeRatio(0, 8), null);
});

test('weightFor: 1RM 대비 무게는 e1rm과 서로 되돌려진다', () => {
  assert.ok(Math.abs(weightFor(200, 5, 8)! - 162.2) < 1e-9);
  assert.equal(weightFor(null, 5, 8), null);
  assert.equal(weightFor(200, 13, 8), null);
  assert.ok(Math.abs(e1rm(weightFor(140, 3, 8.5), 3, 8.5)! - 140) < 1e-9);
});

test('e1rm: 계산하지 않는 경우', () => {
  assert.equal(e1rm(100, 13, 8), null);
  assert.equal(e1rm(0, 5, 8), null);
  assert.equal(e1rm(null, 5, 8), null);
  assert.equal(e1rm(100, 0, 8), null);
});

test('볼륨과 유효 세트는 워밍업과 미완료 세트를 뺀다', () => {
  const s = session('a', 0, 'squat', [
    set(60, 5, null, 'warmup'),
    set(100, 5, 8),
    set(100, 5, 6),
    set(100, 5, 9, 'work', false),
  ]);
  assert.equal(sessionVolume(s), 1000);
  assert.deepEqual(s.exercises[0].sets.map(isEffectiveSet), [false, true, false, false]);
});

test('운동 기록, 횟수별 PR, 신기록', () => {
  const s1 = session('a', 1000, 'squat', [set(100, 5, 8), set(110, 3, 9)]);
  const s2 = session('b', 2000, 'squat', [set(105, 5, 8), set(100, 3, 7)]);
  const hist = exerciseHistory([s2, s1], 'squat');
  assert.deepEqual(hist.map((p) => p.sessionId), ['a', 'b']);
  assert.equal(hist[1].e1rm, e1rm(105, 5, 8));
  assert.deepEqual(
    repPRs([s1, s2], 'squat').map((p) => [p.reps, p.weight]),
    [
      [3, 110],
      [5, 105],
    ],
  );
  assert.equal(newE1rmPRs(s2, [s1, s2]).length, 1);
  assert.equal(newE1rmPRs(s1, [s1, s2]).length, 0);
});

test('주간 부위별 집계', () => {
  const monday = weekStart(new Date(2026, 11, 2, 15).getTime());
  assert.equal(new Date(monday).getDay(), 1);
  assert.equal(new Date(monday).getDate(), 30);
  const inWeek = session('a', monday + 1000, 'squat', [set(100, 5, 8), set(100, 5, 6)]);
  const before = session('b', monday - 1000, 'squat', [set(100, 5, 8)]);
  const stats = muscleStats(
    [inWeek, before],
    () => ({ muscles: ['quads'] }),
    monday,
    monday + 7 * 86400_000,
  );
  assert.deepEqual(stats, { quads: { sets: 2, effectiveSets: 1, volume: 1000 } });

  // 부위가 여럿이면 부위마다 세트를 하나씩 센다
  const both = muscleStats([inWeek], () => ({ muscles: ['quads', 'glutes'] }), monday, monday + 7 * 86400_000);
  assert.deepEqual(both, {
    quads: { sets: 2, effectiveSets: 1, volume: 1000 },
    glutes: { sets: 2, effectiveSets: 1, volume: 1000 },
  });
  // 큰 구분은 한 세트가 그 안의 여러 부위에 걸쳐도 한 번만 센다
  const row = () => ({ muscles: ['lats', 'midBack', 'biceps'] as const });
  assert.deepEqual(groupStats([inWeek], () => ({ muscles: [...row().muscles] }), monday, monday + 7 * 86400_000), {
    back: { sets: 2, effectiveSets: 1, volume: 1000 },
    arms: { sets: 2, effectiveSets: 1, volume: 1000 },
  });
  // 지워진 운동은 기타로 센다
  assert.deepEqual(Object.keys(muscleStats([inWeek], () => undefined, monday, monday + 7 * 86400_000)), ['other']);
});

test('e1RM 연속 하락 감지', () => {
  const mk = (vals: number[]) =>
    vals.map((v, i) => ({ sessionId: String(i), date: i, e1rm: v, topSet: null, volume: 0 }));
  assert.equal(isE1rmDeclining(mk([100, 120, 118, 115])), true);
  assert.equal(isE1rmDeclining(mk([120, 118, 119])), false);
  assert.equal(isE1rmDeclining(mk([120, 118])), false);
});

test('가장 최근 기록 찾기', () => {
  const old = session('a', 1000, 'squat', [set(100, 5, 8)]);
  const recent = session('b', 3000, 'squat', [set(110, 3, 9)]);
  const warmupOnly = session('c', 5000, 'squat', [set(60, 5, null, 'warmup')]);
  const other = session('d', 7000, 'bench-press', [set(80, 5, 8)]);
  // 세션 순서와 무관하게 가장 늦은 날짜를 고르고, 워밍업만 있는 기록은 건너뛴다
  const found = lastEntry([old, other, warmupOnly, recent], 'squat');
  assert.equal(found?.date, 3000);
  assert.equal(found?.entry.sets[0].weight, 110);
  assert.equal(lastEntry([other], 'squat'), null);
});

test('세트 수를 인체 그림 농도 단계로 나눈다', () => {
  assert.deepEqual(
    [0, 1, 4, 5, 9, 10, 30].map((n) => muscleLevel(n, WEEK_LEVEL_STEPS)),
    [0, 1, 1, 2, 2, 3, 3],
  );
  assert.deepEqual(
    [0, 1, 2, 3, 5, 6].map((n) => muscleLevel(n, SESSION_LEVEL_STEPS)),
    [0, 1, 1, 2, 2, 3],
  );
});

test('기록 하나의 부위별 세트 수', () => {
  const one = session('a', 5000, 'squat', [set(100, 5, 8), set(100, 5, 6), set(60, 5, null, 'warmup')]);
  const stats = sessionMuscleStats(one, () => ({ muscles: ['quads'] }));
  assert.deepEqual(stats, { quads: { sets: 2, effectiveSets: 1, volume: 1000 } });
});

test('달력: 한 달을 월요일부터 시작하는 주로 나눈다', () => {
  // 2026년 12월 1일은 화요일, 31일은 목요일
  const dec = monthWeeks(2026, 11);
  assert.equal(dec.length, 5);
  assert.deepEqual(dec[0], [null, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(dec[4], [28, 29, 30, 31, null, null, null]);
  // 2027년 2월은 월요일에 시작해 28일로 끝나므로 빈 칸 없이 4주
  const feb = monthWeeks(2027, 1);
  assert.equal(feb.length, 4);
  assert.deepEqual(feb[0], [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(feb[3], [22, 23, 24, 25, 26, 27, 28]);
  // 일요일에 시작하는 달은 첫 주에 하루만 있다 (2026년 11월)
  assert.deepEqual(monthWeeks(2026, 10)[0], [null, null, null, null, null, null, 1]);
});

test('달력: 기록을 현지 날짜별로 묶는다', () => {
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();
  assert.equal(dayKey(at(2, 0)), '2026-12-02');
  assert.equal(dayKey(at(2, 23)), '2026-12-02');
  const morning = session('a', at(2, 7), 'squat', [set(100, 5, 8)]);
  const night = session('b', at(2, 23), 'squat', [set(100, 5, 8)]);
  const next = session('c', at(3, 0), 'squat', [set(100, 5, 8)]);
  const byDay = sessionsByDay([next, night, morning]);
  assert.deepEqual([...byDay.keys()], ['2026-12-03', '2026-12-02']);
  assert.deepEqual(byDay.get('2026-12-02')?.map((x) => x.id), ['b', 'a']);
  assert.equal(byDay.get('2026-12-04'), undefined);
});

test('운동 하나의 세트 수, 볼륨, 평균 휴식', () => {
  const rest = (s: SetEntry, restSec: number | null): SetEntry => ({ ...s, restSec });
  const entry = session('a', 0, 'squat', [
    rest(set(60, 5, null, 'warmup'), 400),
    rest(set(100, 5, 8), 120),
    rest(set(100, 5, 8), 180),
    rest(set(100, 5, 8, 'work', false), 999),
    rest(set(100, 5, 9), null),
  ]).exercises[0];
  const sum = entrySummary(entry);
  // 워밍업과 완료하지 않은 세트는 빠지고, 휴식을 재지 않은 세트는 평균에 넣지 않는다
  assert.deepEqual(sum, { sets: 3, volume: 1500, restSec: 300, restCount: 2 });
  assert.equal(avgRestSec(sum), 150);

  // 그 운동의 첫 세트 앞 휴식은 세지 않는다
  const noWarmup = session('b', 0, 'squat', [rest(set(100, 5, 8), 600), rest(set(100, 5, 8), 200)]).exercises[0];
  assert.equal(avgRestSec(entrySummary(noWarmup)), 200);
  const single = session('c', 0, 'squat', [rest(set(100, 5, 8), 600)]).exercises[0];
  assert.equal(avgRestSec(entrySummary(single)), null);
});

test('주·달·해의 범위', () => {
  const now = new Date(2026, 11, 5, 15).getTime();
  const at = (y: number, m: number, d: number) => new Date(y, m, d).getTime();
  assert.deepEqual(periodRange('week', now), { from: at(2026, 10, 30), to: at(2026, 11, 7) });
  assert.deepEqual(periodRange('week', now, 1), { from: at(2026, 10, 23), to: at(2026, 10, 30) });
  assert.deepEqual(periodRange('month', now), { from: at(2026, 11, 1), to: at(2027, 0, 1) });
  assert.deepEqual(periodRange('month', now, 12), { from: at(2025, 11, 1), to: at(2026, 0, 1) });
  assert.deepEqual(periodRange('year', now, 1), { from: at(2025, 0, 1), to: at(2026, 0, 1) });
});

test('기간의 전체 합계와 운동별 합계', () => {
  const rest = (s: SetEntry, restSec: number | null): SetEntry => ({ ...s, restSec });
  const a = session('a', 1000, 'squat', [rest(set(100, 5, 8), null), rest(set(100, 5, 8), 120)]);
  const b = session('b', 2000, 'squat', [rest(set(100, 5, 8), null), rest(set(100, 5, 8), 240)]);
  b.exercises.push({ ...session('b2', 0, 'bench', [set(80, 5, 8)]).exercises[0] });
  b.exercises.push({ ...session('b3', 0, 'row', [set(70, 8, null, 'warmup')]).exercises[0] });
  const outside = session('c', 9000, 'squat', [set(100, 5, 8)]);
  const sum = periodSummary([a, b, outside], 0, 5000);
  assert.equal(sum.sessions, 2);
  assert.equal(sum.durationSec, 7200);
  assert.equal(sum.sets, 5);
  assert.equal(sum.volume, 2400);
  assert.equal(avgRestSec(sum), 180);
  // 볼륨이 큰 순서이고, 본운동 세트가 없는 운동은 나오지 않는다
  assert.deepEqual(
    sum.exercises.map((x) => [x.exerciseId, x.sessions, x.sets, x.volume, avgRestSec(x)]),
    [
      ['squat', 2, 4, 2000, 180],
      ['bench', 1, 1, 400, null],
    ],
  );
});

test('추이: 기간별로 범위에 드는 운동의 합계를 낸다', () => {
  const now = new Date(2026, 11, 2, 15).getTime();
  const week = 7 * 86400_000;
  const rest = (s: SetEntry, restSec: number) => ({ ...s, restSec });
  const sessions = [
    session('a', now - 2 * week, 'squat', [set(100, 5, 8), rest(set(100, 5, 8), 120)]),
    session('b', now - 2 * week + 1000, 'bench', [set(80, 5, 8)]),
    session('c', now, 'squat', [set(110, 5, 9), rest(set(105, 5, 8), 200), set(60, 5, null, 'warmup')]),
    // 차트에 드는 기간보다 오래된 기록은 뺀다
    session('d', now - 10 * week, 'squat', [set(200, 1, 10)]),
  ];
  const byId = (id: string) => ({ muscles: id === 'squat' ? (['quads', 'glutes'] as const) : (['midChest'] as const) }) as never;

  const all = trendSeries(sessions, byId, { kind: 'all' }, 'week', now, 4);
  assert.equal(all.length, 4);
  assert.deepEqual(all.map((p) => p.volume), [0, 1400, 0, 1075]);
  assert.deepEqual(all.map((p) => p.sessions), [0, 2, 0, 1]);
  assert.deepEqual(all.map((p) => avgRestSec(p)), [null, 120, null, 200]);
  // 전체나 부위로 볼 때는 추정 1RM을 구하지 않는다
  assert.equal(all[3].e1rm, null);

  const squat = trendSeries(sessions, byId, { kind: 'exercise', id: 'squat' }, 'week', now, 4);
  assert.deepEqual(squat.map((p) => p.volume), [0, 1000, 0, 1075]);
  assert.equal(squat[1].e1rm, e1rm(100, 5, 8));
  assert.equal(squat[3].e1rm, e1rm(110, 5, 9));
  assert.equal(squat[0].e1rm, null);

  // 자세한 부위와 큰 구분 모두 그 부위를 쓰는 운동을 센다
  assert.deepEqual(trendSeries(sessions, byId, { kind: 'muscle', muscle: 'glutes' }, 'week', now, 4).map((p) => p.sets), [0, 2, 0, 2]);
  assert.deepEqual(trendSeries(sessions, byId, { kind: 'group', group: 'chest' }, 'week', now, 4).map((p) => p.sets), [0, 1, 0, 0]);
  assert.deepEqual(trendSeries(sessions, byId, { kind: 'group', group: 'back' }, 'week', now, 4).map((p) => p.sets), [0, 0, 0, 0]);

  // 달 단위: 2주 전은 11월이다
  assert.deepEqual(trendSeries(sessions, byId, { kind: 'all' }, 'month', now, 2).map((p) => p.sessions), [2, 1]);
});

test('추이: 값이 있는 바로 앞 기간과의 차이', () => {
  const values = [null, 100, null, 105, 102];
  assert.equal(trendDelta(values, 3), 5);
  assert.equal(trendDelta(values, 4), -3);
  // 앞에 값이 없거나 그 기간에 값이 없으면 차이도 없다
  assert.equal(trendDelta(values, 1), null);
  assert.equal(trendDelta(values, 2), null);
});
