import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { ExercisePicker } from '../components/ExercisePicker';
import { GroupField, GroupFrame } from '../components/GroupFrame';
import { SetRow } from '../components/SetRow';
import { DurationWheels } from '../components/Wheel';
import { EntryOptionsSheet, HoldSheet, RepsSheet, RpeSheet, SetDetailSheet, WeightSheet } from '../components/WorkoutSheets';
import { Button, IconButton, Num, Sheet, confirm, haptic, s, useNow } from '../components/ui';
import { todayReason, todayWeight } from '../lib/autoreg';
import { exerciseHistory, lastEntry, setE1rm } from '../lib/calc';
import { entryTags, setSummary } from '../lib/describe';
import { isPaused, pauseSession, resumeSession, sessionDurationSec } from '../lib/duration';
import { fmtDuration, fmtNum, fmtShortDate } from '../lib/format';
import { exerciseRecords, matchPrevSets } from '../lib/matchSets';
import { modeOf } from '../lib/mode';
import { playRestAlarm, prepareRestAlarm } from '../lib/alarm';
import { HOLD_REASON_LABEL, entryProgress, nextWeight, stepFor, weightStepFor } from '../lib/plan';
import { barSettingFor, barbellFor, defaultBarbell, withBarSetting } from '../lib/plates';
import { restSecBefore, restState, restTargetFor, restTargetOf, withRestTarget, withRestTargetOf } from '../lib/rest';
import { setInAppAlarm } from '../lib/restNotification';
import { groupRuns, linkNext, regroup, setSequence, unlink } from '../lib/superset';
import { warmupsFor, withWarmups } from '../lib/warmup';
import { newEntry, newSet, useStore } from '../store';
import { c, themed } from '../theme';
import type { ExerciseEntry, Session, SetEntry } from '../types';

type SetRef = { entryId: string; setId: string };

/** 운동 시간. 일시 중지하면 멈춘 시간에 서 있고 흐려진다 */
function Elapsed({ session }: { session: Session }) {
  const now = useNow(1000);
  return (
    <Num style={[st.timer, isPaused(session) && { color: c.faint }]}>{fmtDuration(sessionDurationSec(session, now))}</Num>
  );
}

/**
 * 세트를 끝내면(묶은 운동은 한 바퀴를 돌면) 뜨는 휴식 타이머 창. 그 운동의 휴식 시간에서 0:00까지 줄어들고, 0:00이 되면 알람이 울린다.
 * "휴식 중지"를 누르면 타이머를 끝낸다. 창만 닫으면 타이머는 계속 흐르고, 머리줄 아래 한 줄로 남아 다시 열 수 있다.
 * blocked는 다른 창(RPE 선택 등)이 떠 있는 동안이다. 창 두 개를 겹쳐 띄우지 않으려고 그동안은 기다린다.
 */
function RestTimer(props: { session: Session; next: string | null; blocked: boolean; onStop: () => void }) {
  const { settings, setSettings, exerciseName } = useStore();
  const now = useNow(1000);
  const rest = restState(props.session, now);
  const total = restTargetOf(settings, rest.exerciseIds);
  const reached = rest.running && rest.elapsedSec >= total;
  const [closed, setClosed] = useState(false);
  // 세트를 새로 끝내 휴식이 다시 시작되면 창을 다시 띄운다
  useEffect(() => setClosed(false), [rest.since]);
  // 이 화면이 떠 있는 동안에는 여기서 직접 소리를 내고, 예약해 둔 알림은 띄우지 않는다
  useEffect(() => {
    prepareRestAlarm();
    setInAppAlarm(true);
    return () => setInAppAlarm(false);
  }, []);
  // 0:00이 되는 순간 한 번 알람과 진동으로 알리고, 닫아 둔 창도 다시 띄운다.
  // 다른 앱에 있다가 한참 뒤에 돌아온 경우는 이미 알림이 울렸으므로 다시 울리지 않는다
  const wasReached = useRef(reached);
  useEffect(() => {
    if (reached && !wasReached.current && rest.elapsedSec - total < 3) {
      playRestAlarm();
      haptic('success');
      setClosed(false);
    }
    wasReached.current = reached;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reached]);
  if (!rest.running || rest.exerciseId == null) return null;

  const name = rest.exerciseIds.map(exerciseName).join(' + ');
  const setTotal = (v: number) => setSettings(withRestTargetOf(settings, rest.exerciseIds, v));
  const remaining = Math.max(0, Math.ceil(total - rest.elapsedSec));
  const over = Math.max(0, Math.floor(rest.elapsedSec - total));
  // 쉬는 동안은 초크색, 시간이 다 되면 달아오른 색
  const color = reached ? c.heat : c.text;
  const status = reached ? '휴식 끝' : '휴식 중';
  return (
    <>
      {closed && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="휴식 타이머 열기"
          onPress={() => setClosed(false)}
          style={st.restStrip}
        >
          <Text style={[st.restStatus, { color: reached ? c.heat : c.sub }]}>{status}</Text>
          <Num bold style={{ fontSize: 24, color, flex: 1 }}>
            {fmtDuration(remaining)}
          </Num>
          <Text style={s.hint}>타이머 열기</Text>
        </Pressable>
      )}
      <Sheet visible={!closed && !props.blocked} onClose={() => setClosed(true)} title={`${status} · ${name}`}>
        <View style={[s.row, { gap: 12, alignItems: 'baseline' }]}>
          <Num bold style={[st.restTime, { color }]}>
            {fmtDuration(remaining)}
          </Num>
          <Text style={[st.restStatus, { color: reached ? c.heat : c.sub }]}>
            {reached ? `${fmtDuration(over)} 지남` : '남음'}
          </Text>
        </View>
        {/* 남은 만큼 줄어드는 막대 */}
        <View style={st.restTrack}>
          <View style={{ width: `${(remaining / total) * 100}%`, height: 4, backgroundColor: color }} />
        </View>
        <View style={{ marginTop: 18 }}>
          <View style={[s.row, { gap: 12 }]}>
            <Text style={[st.restStatus, { color: c.sub }]}>휴식 시간</Text>
            <DurationWheels label="휴식 시간" value={total} onChange={setTotal} />
          </View>
          <Text style={[s.hint, { marginTop: 8 }]}>바꾼 시간은 다음 {name} 휴식에도 그대로 씁니다.</Text>
        </View>
        <Text style={[s.sub, { marginTop: 18 }]} numberOfLines={1}>
          {props.next ?? '남은 세트가 없습니다'}
        </Text>
        <Button label="휴식 중지" large style={{ marginTop: 10 }} onPress={props.onStop} />
      </Sheet>
    </>
  );
}

/** 무게나 횟수(버틴 시간)가 비어 있는 세트의 휠이 시작할 값: 바로 앞 세트, 없으면 지난번의 같은 세트 */
function wheelStart(key: 'weight' | 'reps' | 'holdSec', entry: ExerciseEntry, set: SetEntry, prevSets: (SetEntry | undefined)[]): number {
  const i = entry.sets.indexOf(set);
  for (let k = i - 1; k >= 0; k--) {
    const v = entry.sets[k][key];
    if (v != null) return v;
  }
  return prevSets[i]?.[key] ?? 0;
}

export function WorkoutScreen(props: { onFinish: () => void; onBack: () => void; onDiscarded: () => void }) {
  // 운동 기록 중에는 화면이 꺼지지 않게 한다
  useEffect(() => {
    if (Platform.OS === 'web') return;
    activateKeepAwakeAsync('workout').catch(() => {});
    return () => {
      deactivateKeepAwake('workout').catch(() => {});
    };
  }, []);
  const { active, updateActive, discardActive, exerciseName, exerciseById, sessions, settings, setSettings } = useStore();
  const [picker, setPicker] = useState(false);
  const [rpeFor, setRpeFor] = useState<SetRef | null>(null);
  const [detailFor, setDetailFor] = useState<SetRef | null>(null);
  const [weightFor, setWeightFor] = useState<SetRef | null>(null);
  const [repsFor, setRepsFor] = useState<SetRef | null>(null);
  const [optionsFor, setOptionsFor] = useState<string | null>(null);

  // 운동별 지난 기록과 역대 최고 e1RM
  const idsKey = active ? active.exercises.map((x) => x.exerciseId).join(',') : '';
  const refs = useMemo(() => {
    const m = new Map<string, { prev: ReturnType<typeof lastEntry>; records: SetEntry[][]; best: number | null }>();
    for (const id of idsKey ? idsKey.split(',') : []) {
      if (m.has(id)) continue;
      const vals = exerciseHistory(sessions, id)
        .map((p) => p.e1rm)
        .filter((v): v is number => v != null);
      m.set(id, {
        prev: lastEntry(sessions, id),
        records: exerciseRecords(sessions, id),
        best: vals.length ? Math.max(...vals) : null,
      });
    }
    return m;
  }, [sessions, idsKey]);

  if (!active) return null;

  const patchEntry = (entryId: string, fn: (x: ExerciseEntry) => ExerciseEntry) =>
    updateActive((ses) => ({ ...ses, exercises: ses.exercises.map((x) => (x.id === entryId ? fn(x) : x)) }));

  const patchSet = (entryId: string, setId: string, patch: Partial<SetEntry>) =>
    patchEntry(entryId, (x) => ({ ...x, sets: x.sets.map((v) => (v.id === setId ? { ...v, ...patch } : v)) }));

  const toggleDone = (entryId: string, set: SetEntry) => {
    if (set.done) {
      patchSet(entryId, set.id, { done: false, completedAt: null, restSec: null });
      return;
    }
    const now = Date.now();
    // 멈춰 둔 채로 세트를 끝내면 운동을 다시 시작한 것이다
    updateActive((ses) => resumeSession(ses, now));
    patchSet(entryId, set.id, { done: true, completedAt: now, restSec: restSecBefore(active, now, set.id) });
    haptic('tap');
    // 본운동 세트는 완료하면서 바로 RPE를 고르게 한다
    if (set.rpe == null && set.type !== 'warmup') setRpeFor({ entryId, setId: set.id });
  };

  // 휴식을 끝낸다. 휴식 타이머는 다음 세트를 완료할 때 다시 시작한다
  const stopRest = () => {
    updateActive((ses) => ({ ...ses, restStoppedAt: Date.now() }));
    haptic('tap');
  };

  const paused = isPaused(active);
  const togglePause = () => {
    updateActive((ses) => (isPaused(ses) ? resumeSession(ses, Date.now()) : pauseSession(ses, Date.now())));
    haptic('tap');
  };

  const addExercise = (exerciseId: string) => {
    // 같은 운동의 지난 기록에서 변형과 장비를 이어받는다
    let template: ExerciseEntry | undefined;
    for (const ses of sessions) {
      template = ses.exercises.find((x) => x.exerciseId === exerciseId);
      if (template) break;
    }
    updateActive((ses) => ({ ...ses, exercises: [...ses.exercises, newEntry(exerciseId, template)] }));
  };

  const find = (ref: SetRef | null) => {
    const entry = ref && active.exercises.find((x) => x.id === ref.entryId);
    const set = entry && entry.sets.find((v) => v.id === ref!.setId);
    return entry && set ? { entry, set } : null;
  };
  const rpeTarget = find(rpeFor);
  const detailTarget = find(detailFor);
  const weightTarget = find(weightFor);
  const amountTarget = find(repsFor);
  const optionsEntry = active.exercises.find((x) => x.id === optionsFor) ?? null;
  const modeFor = (t: { entry: ExerciseEntry } | null) => modeOf(t ? exerciseById(t.entry.exerciseId) : undefined);
  const prevSetsOf = (entry: ExerciseEntry) =>
    matchPrevSets(refs.get(entry.exerciseId)?.records ?? [], entry.sets, stepFor(entry, settings), modeFor({ entry }).bodyweight);
  // 횟수 칸을 누른 세트. 시간 기준 운동이면 횟수 창 대신 시간 창을 연다
  const repsTarget = modeFor(amountTarget).timed ? null : amountTarget;
  const timedTarget = modeFor(amountTarget).timed ? amountTarget : null;

  const u = settings.unit;
  const allSets = active.exercises.flatMap((x) => x.sets);
  const doneCount = allSets.filter((v) => v.done).length;
  const setNo = (t: { entry: ExerciseEntry; set: SetEntry }) => t.entry.sets.indexOf(t.set) + 1;

  // 아직 완료하지 않은 첫 세트. 묶은 운동은 한 바퀴씩 도는 순서로 찾는다
  const nextRef = setSequence(active.exercises).find((x) => !x.set.done);
  const nextSetId = nextRef?.set.id ?? null;
  const next = nextRef
    ? `다음  ${exerciseName(nextRef.entry.exerciseId)} ${setNo(nextRef)}세트 · ${setSummary(nextRef.set, u, modeFor(nextRef))}`
    : null;

  return (
    <View style={{ flex: 1 }}>
      <View style={st.header}>
        <IconButton name="chevron-down" label="홈으로" onPress={props.onBack} color={c.text} size={26} />
        {/* 왼쪽에 버튼과 같은 폭의 빈칸을 두어 시간이 가운데에 오게 한다 */}
        <View style={[s.row, { alignItems: 'center' }]}>
          <View style={{ width: 44 }} />
          <View style={{ alignItems: 'center' }}>
            <Elapsed session={active} />
            <Text style={s.hint}>
              {paused ? '일시 중지' : allSets.length ? `${doneCount}/${allSets.length}세트 완료` : '운동 시간'}
            </Text>
          </View>
          <IconButton
            name={paused ? 'play' : 'pause'}
            label={paused ? '운동 시간 다시 시작' : '운동 시간 일시 중지'}
            onPress={togglePause}
            color={paused ? c.text : c.sub}
            size={22}
          />
        </View>
        <Button label="운동 종료" kind="secondary" small onPress={props.onFinish} />
      </View>

      <RestTimer
        session={active}
        next={next}
        blocked={picker || !!rpeTarget || !!detailTarget || !!weightTarget || !!amountTarget || !!optionsEntry}
        onStop={stopRest}
      />

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {active.exercises.length === 0 && (
          <Text style={[s.sub, { marginVertical: 36, textAlign: 'center' }]}>운동을 추가해 기록을 시작하세요.</Text>
        )}

        {groupRuns(active.exercises).map((run) => (
        <GroupFrame
          key={run[0].id}
          grouped={run.length > 1}
          note={`한 바퀴를 돌면 ${fmtDuration(restTargetOf(settings, run.map((x) => x.exerciseId)))} 휴식`}
          style={{ marginBottom: 28 }}
        >
        {run.map((entry, k) => {
          const name = exerciseName(entry.exerciseId);
          const ref = refs.get(entry.exerciseId);
          const mode = modeOf(exerciseById(entry.exerciseId));
          const prev = ref?.prev ?? null;
          // 맨몸 운동의 무게는 더한 무게뿐이라 1RM을 추정하지 않는다
          const best = mode.bodyweight ? null : (ref?.best ?? null);
          const tags = entryTags(entry);
          const step = stepFor(entry, settings);
          const warmups = warmupsFor(entry, mode, u, barbellFor(settings, entry.exerciseId));
          const prevSets = prevSetsOf(entry);
          const progress = entryProgress(entry);
          const history = [
            `${progress.done}/${progress.total}세트`,
            prev ? `지난 기록 ${fmtShortDate(prev.date)}` : null,
            best != null ? `최고 e1RM ${fmtNum(best)}${u}` : null,
          ].filter(Boolean);
          const liveBest = entry.sets.reduce<number | null>((m, v) => {
            const e = setE1rm(v);
            return e != null && (m == null || e > m) ? e : m;
          }, null);
          return (
            <View key={entry.id} style={{ marginBottom: run.length > 1 && k === run.length - 1 ? 0 : 28 }}>
              <View style={[s.row, { justifyContent: 'space-between', alignItems: 'flex-start' }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.exName}>{name}</Text>
                  <Text style={[s.hint, { marginTop: 2 }]}>
                    {[tags, history.join(' · ') + (prev ? '' : ' · 첫 기록')].filter(Boolean).join('  |  ')}
                  </Text>
                </View>
                <IconButton name="ellipsis-horizontal" label={`${name} 옵션`} onPress={() => setOptionsFor(entry.id)} />
              </View>

              {/* 운동 이름 아래 굵은 초크 줄. 장부의 머리줄 역할 */}
              <View style={s.headRule} />
              <View style={[s.row, { marginTop: 6, marginBottom: 4, gap: 6 }]}>
                <Text style={[st.colHead, { width: 36 }]}>세트</Text>
                <Text style={[st.colHead, { flex: 1.25 }]}>{mode.bodyweight ? `추가 ${u}` : u}</Text>
                <Text style={[st.colHead, { flex: 1 }]}>{mode.timed ? '시간' : '횟수'}</Text>
                <Text style={[st.colHead, { width: 58 }]}>RPE</Text>
                <Text style={[st.colHead, { width: 58 }]}>완료</Text>
              </View>

              {entry.sets.map((set, i) => {
                const prevSet = prevSets[i];
                const est = setE1rm(set);
                // 지금 할 본운동 세트에만 추천 무게를 띄운다. 이미 그 무게면 띄우지 않는다.
                const suggestions: { label: string; weight: number }[] = [];
                // 올리지 않는 까닭이나 오늘 세트로 정한 까닭을 세트 아래에 적는다
                let hold: string | undefined;
                if (set.id === nextSetId && set.type !== 'warmup') {
                  const byLast = nextWeight(prevSet, step, { reps: set.plannedReps, rpe: set.plannedRpe }, mode.bodyweight);
                  // 오늘 끝낸 세트로 판단할 수 있으면 그것만 쓰고, 지난번 기준 추천은 띄우지 않는다
                  const today = todayWeight(entry.sets, i, {
                    mode,
                    bar: barbellFor(settings, entry.exerciseId),
                    step,
                    unitStep: weightStepFor(settings),
                    lastWeight: byLast?.weight ?? null,
                  });
                  if (today.kind === 'change') {
                    suggestions.push({ label: '오늘 세트 기준', weight: today.weight });
                    hold = todayReason(today, u);
                  } else if (byLast && today.kind === 'none') {
                    const label = byLast.converted ? '오늘 목표에 맞춤' : byLast.raised ? `지난번 +${fmtNum(step, 2)}` : '지난번 그대로';
                    suggestions.push({ label, weight: byLast.weight });
                  }
                  if (byLast?.reason && today.kind !== 'change') hold = `${HOLD_REASON_LABEL[byLast.reason]} → ${byLast.converted ? '올리지 않음' : '같은 무게'}`;
                }
                return (
                  <SetRow
                    key={set.id}
                    set={set}
                    index={i}
                    unit={u}
                    mode={mode}
                    isNext={set.id === nextSetId}
                    isPr={est != null && best != null && est > best && est === liveBest}
                    prevSet={prevSet}
                    suggestions={suggestions.filter((g) => g.weight !== set.weight)}
                    hold={hold}
                    onChange={(patch) => patchSet(entry.id, set.id, patch)}
                    onToggleDone={() => toggleDone(entry.id, set)}
                    onOpenWeight={() => setWeightFor({ entryId: entry.id, setId: set.id })}
                    onOpenReps={() => setRepsFor({ entryId: entry.id, setId: set.id })}
                    onOpenDetail={() => setDetailFor({ entryId: entry.id, setId: set.id })}
                    onOpenRpe={() => setRpeFor({ entryId: entry.id, setId: set.id })}
                  />
                );
              })}

              <View style={st.addRow}>
                {warmups.length > 0 && (
                  <Button
                    label="워밍업 세트 넣기"
                    kind="ghost"
                    small
                    style={st.addBtn}
                    onPress={() => patchEntry(entry.id, (x) => withWarmups(x, warmups))}
                  />
                )}
                <Button
                  label="세트 추가"
                  icon="add"
                  kind="ghost"
                  small
                  style={st.addBtn}
                  onPress={() => patchEntry(entry.id, (x) => ({ ...x, sets: [...x.sets, newSet(x.sets[x.sets.length - 1])] }))}
                />
              </View>
            </View>
          );
        })}
        </GroupFrame>
        ))}

        <Button label="운동 추가" icon="add" kind="secondary" large onPress={() => setPicker(true)} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="이 운동 기록 버리기"
          style={{ marginTop: 28, alignSelf: 'center', padding: 10 }}
          onPress={() =>
            confirm('기록 버리기', '지금까지 입력한 이번 운동 기록이 모두 삭제됩니다.', '버리기', () => {
              discardActive();
              props.onDiscarded();
            })
          }
        >
          <Text style={[s.sub, { textDecorationLine: 'underline' }]}>이 운동 기록 버리기</Text>
        </Pressable>
      </ScrollView>

      <ExercisePicker visible={picker} onClose={() => setPicker(false)} onPick={addExercise} />

      <RpeSheet
        set={rpeTarget?.set ?? null}
        title={rpeTarget ? `RPE · ${exerciseName(rpeTarget.entry.exerciseId)} ${setNo(rpeTarget)}세트` : 'RPE'}
        summary={rpeTarget ? setSummary(rpeTarget.set, u, modeFor(rpeTarget)) : ''}
        timed={modeFor(rpeTarget).timed}
        onPick={(rpe) => {
          if (rpeTarget) patchSet(rpeTarget.entry.id, rpeTarget.set.id, { rpe });
          setRpeFor(null);
        }}
        onPickTarget={(plannedRpe) => {
          if (rpeTarget) patchSet(rpeTarget.entry.id, rpeTarget.set.id, { plannedRpe });
          setRpeFor(null);
        }}
        onClose={() => setRpeFor(null)}
      />

      <WeightSheet
        set={weightTarget?.set ?? null}
        title={weightTarget ? `무게 · ${exerciseName(weightTarget.entry.exerciseId)} ${setNo(weightTarget)}세트` : '무게'}
        unit={u}
        start={weightTarget ? wheelStart('weight', weightTarget.entry, weightTarget.set, prevSetsOf(weightTarget.entry)) : 0}
        bodyweight={modeFor(weightTarget).bodyweight}
        bar={weightTarget && !modeFor(weightTarget).bodyweight ? barbellFor(settings, weightTarget.entry.exerciseId) : null}
        onPick={(weight) => {
          if (weightTarget) patchSet(weightTarget.entry.id, weightTarget.set.id, { weight });
          setWeightFor(null);
        }}
        onClose={() => setWeightFor(null)}
      />

      <HoldSheet
        set={timedTarget?.set ?? null}
        title={timedTarget ? `시간 · ${exerciseName(timedTarget.entry.exerciseId)} ${setNo(timedTarget)}세트` : '시간'}
        start={timedTarget ? wheelStart('holdSec', timedTarget.entry, timedTarget.set, prevSetsOf(timedTarget.entry)) : 0}
        onPick={(holdSec) => {
          if (timedTarget) patchSet(timedTarget.entry.id, timedTarget.set.id, { holdSec });
          setRepsFor(null);
        }}
        onClose={() => setRepsFor(null)}
      />

      <RepsSheet
        set={repsTarget?.set ?? null}
        title={repsTarget ? `횟수 · ${exerciseName(repsTarget.entry.exerciseId)} ${setNo(repsTarget)}세트` : '횟수'}
        start={repsTarget ? wheelStart('reps', repsTarget.entry, repsTarget.set, prevSetsOf(repsTarget.entry)) : 0}
        onPick={(reps) => {
          if (repsTarget) patchSet(repsTarget.entry.id, repsTarget.set.id, { reps });
          setRepsFor(null);
        }}
        onClose={() => setRepsFor(null)}
      />

      <SetDetailSheet
        set={detailTarget?.set ?? null}
        title={detailTarget ? `${exerciseName(detailTarget.entry.exerciseId)} ${setNo(detailTarget)}세트` : ''}
        onChange={(patch) => detailTarget && patchSet(detailTarget.entry.id, detailTarget.set.id, patch)}
        onDelete={() => {
          if (!detailTarget) return;
          const { entry, set } = detailTarget;
          setDetailFor(null);
          patchEntry(entry.id, (x) => ({ ...x, sets: x.sets.filter((v) => v.id !== set.id) }));
        }}
        onClose={() => setDetailFor(null)}
      />

      <EntryOptionsSheet
        entry={optionsEntry}
        title={optionsEntry ? exerciseName(optionsEntry.exerciseId) : ''}
        restTarget={restTargetFor(settings, optionsEntry?.exerciseId ?? null)}
        onRestTarget={(sec) => optionsEntry && setSettings(withRestTarget(settings, optionsEntry.exerciseId, sec))}
        bar={
          optionsEntry && !modeFor({ entry: optionsEntry }).bodyweight
            ? {
                value: barSettingFor(settings, optionsEntry.exerciseId),
                defaultWeight: defaultBarbell(settings).weight,
                unit: u,
                onChange: (bar) => setSettings(withBarSetting(settings, optionsEntry.exerciseId, bar)),
              }
            : undefined
        }
        group={
          optionsEntry && (
            <GroupField
              entries={active.exercises}
              entry={optionsEntry}
              exerciseName={exerciseName}
              onLink={(i) => updateActive((ses) => ({ ...ses, exercises: linkNext(ses.exercises, i) }))}
              onUnlink={(i) => updateActive((ses) => ({ ...ses, exercises: unlink(ses.exercises, i) }))}
            />
          )
        }
        onChange={(fn) => optionsEntry && patchEntry(optionsEntry.id, fn)}
        onDelete={() => {
          if (!optionsEntry) return;
          const id = optionsEntry.id;
          setOptionsFor(null);
          updateActive((ses) => ({ ...ses, exercises: regroup(ses.exercises.filter((x) => x.id !== id)) }));
        }}
        onClose={() => setOptionsFor(null)}
      />
    </View>
  );
}

const st = themed(() => ({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderColor: c.border,
    backgroundColor: c.bg,
  },
  timer: { fontSize: 30, lineHeight: 32 },
  colHead: { color: c.faint, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  addRow: { flexDirection: 'row', marginTop: 6, borderTopWidth: 1, borderColor: c.border },
  addBtn: { flex: 1, minWidth: 0, minHeight: 44 },
  restStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderColor: c.border,
    backgroundColor: c.bg,
  },
  restStatus: { fontSize: 13, fontWeight: '800' },
  restTrack: { height: 4, backgroundColor: c.border, marginTop: 4 },
  restTime: { fontSize: 96, lineHeight: 98 },
}));
