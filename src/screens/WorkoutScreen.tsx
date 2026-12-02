import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ExercisePicker } from '../components/ExercisePicker';
import { SetRow } from '../components/SetRow';
import { EntryOptionsSheet, RpeSheet, SetDetailSheet } from '../components/WorkoutSheets';
import { Button, IconButton, Num, Stepper, confirm, haptic, s, useNow } from '../components/ui';
import { bestE1rm, lastEntry, setE1rm } from '../lib/calc';
import { entryTags, setSummary } from '../lib/describe';
import { fmtDuration, fmtNum, fmtShortDate } from '../lib/format';
import { entryProgress } from '../lib/plan';
import { newEntry, newSet, useStore } from '../store';
import { c } from '../theme';
import type { ExerciseEntry, Session, SetEntry } from '../types';

const REST_STEP = 30;
const REST_MIN = 30;
const REST_MAX = 900;

type SetRef = { entryId: string; setId: string };

function lastCompletedAt(session: Session): number | null {
  let last: number | null = null;
  for (const x of session.exercises) {
    for (const st of x.sets) {
      if (st.completedAt != null && (last == null || st.completedAt > last)) last = st.completedAt;
    }
  }
  return last;
}

function Elapsed({ startedAt }: { startedAt: number }) {
  const now = useNow(1000);
  return <Num style={st.timer}>{fmtDuration((now - startedAt) / 1000)}</Num>;
}

/** 마지막 세트를 끝낸 뒤 흐른 휴식 시간을 목표 시간과 함께 보여 주는 하단 막대 */
function RestBar({ session, next }: { session: Session; next: string | null }) {
  const { settings, setSettings } = useStore();
  const now = useNow(1000);
  const last = lastCompletedAt(session);
  const target = settings.restTargetSec;
  const elapsed = last == null ? 0 : Math.max(0, (now - last) / 1000);
  const reached = last != null && elapsed >= target;
  // 목표 시간을 넘기는 순간 한 번 진동으로 알린다
  const wasReached = useRef(reached);
  useEffect(() => {
    if (reached && !wasReached.current) haptic('success');
    wasReached.current = reached;
  }, [reached]);
  if (last == null) return null;

  const setTarget = (v: number) =>
    setSettings({ ...settings, restTargetSec: Math.min(REST_MAX, Math.max(REST_MIN, v)) });
  // 쉬는 동안은 초크색, 목표를 넘기면 달아오른 색
  const color = reached ? c.heat : c.text;
  return (
    <View style={st.rest}>
      <View style={st.restTrack}>
        <View style={{ width: `${Math.min(100, (elapsed / target) * 100)}%`, height: 3, backgroundColor: color }} />
      </View>
      <View style={[s.row, { justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 6 }]}>
        <View style={[s.row, { gap: 10, alignItems: 'baseline' }]}>
          <Num bold style={[st.restTime, { color }]}>
            {fmtDuration(elapsed)}
          </Num>
          <Text style={{ color: reached ? c.heat : c.sub, fontSize: 13, fontWeight: '800' }}>
            {reached ? '휴식 끝' : '휴식 중'}
          </Text>
        </View>
        <Stepper
          label="휴식 목표"
          caption="목표"
          value={fmtDuration(target)}
          onMinus={() => setTarget(target - REST_STEP)}
          onPlus={() => setTarget(target + REST_STEP)}
        />
      </View>
      <Text style={[s.hint, { paddingHorizontal: 16, paddingBottom: 10 }]} numberOfLines={1}>
        {next ?? '남은 세트가 없습니다'}
      </Text>
    </View>
  );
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
  const { active, updateActive, discardActive, exerciseName, sessions, settings } = useStore();
  const [picker, setPicker] = useState(false);
  const [rpeFor, setRpeFor] = useState<SetRef | null>(null);
  const [detailFor, setDetailFor] = useState<SetRef | null>(null);
  const [optionsFor, setOptionsFor] = useState<string | null>(null);

  // 운동별 지난 기록과 역대 최고 e1RM
  const idsKey = active ? active.exercises.map((x) => x.exerciseId).join(',') : '';
  const refs = useMemo(() => {
    const m = new Map<string, { prev: ReturnType<typeof lastEntry>; best: number | null }>();
    for (const id of idsKey ? idsKey.split(',') : []) {
      if (!m.has(id)) m.set(id, { prev: lastEntry(sessions, id), best: bestE1rm(sessions, id) });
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
    const last = lastCompletedAt(active);
    patchSet(entryId, set.id, {
      done: true,
      completedAt: now,
      restSec: last == null ? null : Math.round((now - last) / 1000),
    });
    haptic('tap');
    // 본운동 세트는 완료하면서 바로 RPE를 고르게 한다
    if (set.rpe == null && set.type !== 'warmup') setRpeFor({ entryId, setId: set.id });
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
  const optionsEntry = active.exercises.find((x) => x.id === optionsFor) ?? null;

  const u = settings.unit;
  const targetRpe = active.plan?.targetRpe ?? null;
  const allSets = active.exercises.flatMap((x) => x.sets);
  const doneCount = allSets.filter((v) => v.done).length;
  const setNo = (t: { entry: ExerciseEntry; set: SetEntry }) => t.entry.sets.indexOf(t.set) + 1;

  // 아직 완료하지 않은 첫 세트
  let next: string | null = null;
  let nextSetId: string | null = null;
  for (const x of active.exercises) {
    const i = x.sets.findIndex((v) => !v.done);
    if (i < 0) continue;
    next = `다음  ${exerciseName(x.exerciseId)} ${i + 1}세트 · ${setSummary(x.sets[i], u)}`;
    nextSetId = x.sets[i].id;
    break;
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={st.header}>
        <IconButton name="chevron-down" label="홈으로" onPress={props.onBack} color={c.text} size={26} />
        <View style={{ alignItems: 'center' }}>
          <Elapsed startedAt={active.startedAt} />
          <Text style={s.hint}>
            {[allSets.length ? `${doneCount}/${allSets.length}세트 완료` : '운동 시간', targetRpe != null ? `목표 @${targetRpe}` : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <Button label="운동 종료" kind="secondary" small onPress={props.onFinish} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {active.exercises.length === 0 && (
          <Text style={[s.sub, { marginVertical: 36, textAlign: 'center' }]}>운동을 추가해 기록을 시작하세요.</Text>
        )}

        {active.exercises.map((entry) => {
          const name = exerciseName(entry.exerciseId);
          const ref = refs.get(entry.exerciseId);
          const prev = ref?.prev ?? null;
          const best = ref?.best ?? null;
          const tags = entryTags(entry);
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
            <View key={entry.id} style={{ marginBottom: 28 }}>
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
                <Text style={[st.colHead, { flex: 1.25 }]}>{u}</Text>
                <Text style={[st.colHead, { flex: 1 }]}>횟수</Text>
                <Text style={[st.colHead, { width: 58 }]}>RPE</Text>
                <Text style={[st.colHead, { width: 58 }]}>완료</Text>
              </View>

              {entry.sets.map((set, i) => {
                const est = setE1rm(set);
                return (
                  <SetRow
                    key={set.id}
                    set={set}
                    index={i}
                    unit={u}
                    isNext={set.id === nextSetId}
                    isPr={est != null && best != null && est > best && est === liveBest}
                    prevSet={prev?.entry.sets[i]}
                    onChange={(patch) => patchSet(entry.id, set.id, patch)}
                    onToggleDone={() => toggleDone(entry.id, set)}
                    onOpenDetail={() => setDetailFor({ entryId: entry.id, setId: set.id })}
                    onOpenRpe={() => setRpeFor({ entryId: entry.id, setId: set.id })}
                  />
                );
              })}

              <Button
                label="세트 추가"
                icon="add"
                kind="ghost"
                small
                style={{ marginTop: 6, minHeight: 44, borderTopWidth: 1, borderColor: c.border, borderRadius: 0 }}
                onPress={() => patchEntry(entry.id, (x) => ({ ...x, sets: [...x.sets, newSet(x.sets[x.sets.length - 1])] }))}
              />
            </View>
          );
        })}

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

      <RestBar session={active} next={next} />

      <ExercisePicker visible={picker} onClose={() => setPicker(false)} onPick={addExercise} />

      <RpeSheet
        set={rpeTarget?.set ?? null}
        title={rpeTarget ? `RPE · ${exerciseName(rpeTarget.entry.exerciseId)} ${setNo(rpeTarget)}세트` : 'RPE'}
        summary={rpeTarget ? setSummary(rpeTarget.set, u) : ''}
        targetRpe={targetRpe}
        onPick={(rpe) => {
          if (rpeTarget) patchSet(rpeTarget.entry.id, rpeTarget.set.id, { rpe });
          setRpeFor(null);
        }}
        onClose={() => setRpeFor(null)}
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
        onChange={(fn) => optionsEntry && patchEntry(optionsEntry.id, fn)}
        onDelete={() => {
          if (!optionsEntry) return;
          const id = optionsEntry.id;
          setOptionsFor(null);
          updateActive((ses) => ({ ...ses, exercises: ses.exercises.filter((x) => x.id !== id) }));
        }}
        onClose={() => setOptionsFor(null)}
      />
    </View>
  );
}

const st = StyleSheet.create({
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
  rest: { backgroundColor: c.bg },
  restTrack: { height: 3, backgroundColor: c.border },
  restTime: { fontSize: 46, lineHeight: 48 },
});
