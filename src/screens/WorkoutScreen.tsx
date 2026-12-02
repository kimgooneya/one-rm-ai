import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ExercisePicker } from '../components/ExercisePicker';
import {
  Button,
  Chip,
  Icon,
  IconButton,
  Label,
  Num,
  NumInput,
  Sheet,
  Stepper,
  TextField,
  confirm,
  haptic,
  s,
  useNow,
} from '../components/ui';
import { SET_TYPES, SET_TYPE_LABEL, SET_TYPE_SHORT } from '../data/exercises';
import { bestE1rm, lastEntry, setE1rm } from '../lib/calc';
import { fmtDuration, fmtNum, fmtShortDate } from '../lib/format';
import { entryProgress, isOffPlan } from '../lib/plan';
import { newEntry, newSet, useStore } from '../store';
import { c, f, r, rpeColor } from '../theme';
import type { Equipment, ExerciseEntry, Session, SetEntry } from '../types';

/** RPE 값과 그때 남은 여유 횟수 */
const RPE_OPTIONS: [number, string][] = [
  [6, '4회 이상 여유'],
  [6.5, '3~4회 여유'],
  [7, '3회 여유'],
  [7.5, '2~3회 여유'],
  [8, '2회 여유'],
  [8.5, '1~2회 여유'],
  [9, '1회 여유'],
  [9.5, '될 듯 말 듯'],
  [10, '더 못 함'],
];
const REST_STEP = 30;
const REST_MIN = 30;
const REST_MAX = 900;
const EQUIPMENT: [keyof Equipment, string][] = [
  ['belt', '벨트'],
  ['sleeves', '무릎 슬리브'],
  ['wraps', '손목 랩'],
  ['straps', '스트랩'],
];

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
  const [rpeFor, setRpeFor] = useState<{ entryId: string; setId: string } | null>(null);
  const [detailFor, setDetailFor] = useState<{ entryId: string; setId: string } | null>(null);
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

  const find = (ref: { entryId: string; setId: string } | null) => {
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
  const setSummary = (v: SetEntry) => `${fmtNum(v.weight)}${u} × ${v.reps ?? '-'}`;

  // 아직 완료하지 않은 첫 세트
  let next: string | null = null;
  let nextSetId: string | null = null;
  for (const x of active.exercises) {
    const i = x.sets.findIndex((v) => !v.done);
    if (i < 0) continue;
    next = `다음  ${exerciseName(x.exerciseId)} ${i + 1}세트 · ${setSummary(x.sets[i])}`;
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
          const gear = EQUIPMENT.filter(([k]) => entry.equipment[k]).map(([, label]) => label);
          const tags = [entry.variation, ...gear].filter(Boolean).join(' · ');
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
                  <Text style={st.exName}>{name}</Text>
                  <Text style={[s.hint, { marginTop: 2 }]}>
                    {[tags, history.join(' · ') + (prev ? '' : ' · 첫 기록')].filter(Boolean).join('  |  ')}
                  </Text>
                </View>
                <IconButton name="ellipsis-horizontal" label={`${name} 옵션`} onPress={() => setOptionsFor(entry.id)} />
              </View>

              {/* 운동 이름 아래 굵은 초크 줄. 장부의 머리줄 역할 */}
              <View style={st.headRule} />
              <View style={[s.row, { marginTop: 6, marginBottom: 4, gap: 6 }]}>
                <Text style={[st.colHead, { width: 36 }]}>세트</Text>
                <Text style={[st.colHead, { flex: 1.25 }]}>{u}</Text>
                <Text style={[st.colHead, { flex: 1 }]}>횟수</Text>
                <Text style={[st.colHead, { width: 58 }]}>RPE</Text>
                <Text style={[st.colHead, { width: 58 }]}>완료</Text>
              </View>

              {entry.sets.map((set, i) => {
                const est = setE1rm(set);
                const isPr = est != null && best != null && est > best && est === liveBest;
                const prevSet = prev?.entry.sets[i];
                const info = [
                  est != null ? `e1RM ${fmtNum(est)}${u}` : null,
                  set.restSec != null ? `휴식 ${fmtDuration(set.restSec)}` : null,
                  set.tempo ? `템포 ${set.tempo}` : null,
                  set.failed ? '실패' : null,
                  set.pain ? `통증: ${set.pain}` : null,
                  set.note || null,
                  isOffPlan(set) ? `계획 ${fmtNum(set.plannedWeight ?? set.weight)}${u} × ${set.plannedReps ?? set.reps}` : null,
                  !set.done && prevSet
                    ? `이전 ${setSummary(prevSet)}${prevSet.rpe != null ? ` @${prevSet.rpe}` : ''}`
                    : null,
                ].filter(Boolean);
                const warm = set.type === 'warmup';
                // 끝낸 세트는 칸을 지우고 초크로 쓴 글자만 남긴다. 아직 안 한 세트는 채울 칸으로 보인다
                const cell = set.done ? st.cellDone : st.cellTodo;
                const ink = set.done ? (warm ? c.sub : c.text) : c.sub;
                return (
                  <View key={set.id} style={st.setBlock}>
                    <View style={[s.row, { gap: 6 }]}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${i + 1}번 세트 상세 (${SET_TYPE_LABEL[set.type]})`}
                        onPress={() => setDetailFor({ entryId: entry.id, setId: set.id })}
                        style={st.typeBtn}
                      >
                        <Num style={{ fontSize: 20, color: warm ? c.faint : c.sub }}>{i + 1}</Num>
                        {set.type !== 'work' && <Text style={st.typeTag}>{SET_TYPE_SHORT[set.type]}</Text>}
                      </Pressable>
                      <NumInput
                        label={`${i + 1}번 세트 무게`}
                        value={set.weight}
                        onChange={(v) => patchSet(entry.id, set.id, { weight: v })}
                        placeholder="0"
                        style={[st.numCell, cell, { flex: 1.25, color: ink }]}
                      />
                      <NumInput
                        label={`${i + 1}번 세트 횟수`}
                        integer
                        value={set.reps}
                        onChange={(v) => patchSet(entry.id, set.id, { reps: v })}
                        placeholder="0"
                        style={[st.numCell, cell, { color: ink }]}
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${i + 1}번 세트 RPE`}
                        onPress={() => setRpeFor({ entryId: entry.id, setId: set.id })}
                        style={[st.rpeBtn, cell]}
                      >
                        <Num style={{ fontSize: 28, color: rpeColor(set.rpe) }}>{set.rpe ?? '–'}</Num>
                      </Pressable>
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityLabel={`${i + 1}번 세트 완료`}
                        accessibilityState={{ checked: set.done }}
                        onPress={() => toggleDone(entry.id, set)}
                        style={[
                          st.checkBtn,
                          // 끝낸 세트는 초크 표시만 남기고, 지금 할 세트 하나만 초크로 칠해 다음 동작을 가리킨다
                          set.done && { borderColor: 'transparent' },
                          set.id === nextSetId && { backgroundColor: c.text, borderColor: c.text },
                        ]}
                      >
                        <Icon
                          name="checkmark-sharp"
                          size={set.done ? 30 : 26}
                          color={set.done ? c.text : set.id === nextSetId ? c.ink : c.faint}
                        />
                      </Pressable>
                    </View>
                    {(info.length > 0 || isPr) && (
                      <View style={[s.row, { marginTop: 3, marginLeft: 42, gap: 6, flexWrap: 'wrap' }]}>
                        {isPr && <Text style={st.prBadge}>신기록</Text>}
                        <Text style={[s.hint, { flexShrink: 1, color: c.faint }]}>{info.join(' · ')}</Text>
                      </View>
                    )}
                  </View>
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

      <Sheet
        visible={!!rpeTarget}
        onClose={() => setRpeFor(null)}
        title={rpeTarget ? `RPE · ${exerciseName(rpeTarget.entry.exerciseId)} ${setNo(rpeTarget)}세트` : 'RPE'}
      >
        {rpeTarget && (
          <View>
            <Text style={[s.sub, { marginBottom: 10 }]}>
              {setSummary(rpeTarget.set)} · 이 세트를 끝냈을 때 몇 회 더 할 수 있었나요?
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -4 }}>
              {RPE_OPTIONS.map(([v, desc]) => {
                const on = rpeTarget.set.rpe === v;
                return (
                  <View key={v} style={{ width: '50%', padding: 4 }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`RPE ${v}`}
                      accessibilityState={{ selected: on }}
                      onPress={() => {
                        patchSet(rpeTarget.entry.id, rpeTarget.set.id, { rpe: v });
                        setRpeFor(null);
                      }}
                      style={[st.rpeOpt, on && { borderColor: c.text }]}
                    >
                      <Num style={[st.rpeOptNum, { color: rpeColor(v) }]}>{v}</Num>
                      <Text style={[s.sub, { flex: 1 }, on && { color: c.text }]} numberOfLines={1}>
                        {desc}
                      </Text>
                      {v === targetRpe && <Text style={st.targetTag}>목표</Text>}
                    </Pressable>
                  </View>
                );
              })}
              <View style={{ width: '50%', padding: 4 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="RPE 지우기"
                  onPress={() => {
                    patchSet(rpeTarget.entry.id, rpeTarget.set.id, { rpe: null });
                    setRpeFor(null);
                  }}
                  style={[st.rpeOpt, { justifyContent: 'center', backgroundColor: 'transparent', borderColor: c.border }]}
                >
                  <Text style={s.sub}>{rpeTarget.set.rpe == null ? '건너뛰기' : '지우기'}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}
      </Sheet>

      <Sheet
        visible={!!detailTarget}
        onClose={() => setDetailFor(null)}
        title={detailTarget ? `${exerciseName(detailTarget.entry.exerciseId)} ${setNo(detailTarget)}세트` : ''}
      >
        {detailTarget && (
          <View style={{ gap: 14 }}>
            <View>
              <Label>세트 유형</Label>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {SET_TYPES.map((t) => (
                  <Chip
                    key={t}
                    label={SET_TYPE_LABEL[t]}
                    active={detailTarget.set.type === t}
                    onPress={() => patchSet(detailTarget.entry.id, detailTarget.set.id, { type: t })}
                  />
                ))}
              </View>
              <Text style={[s.sub, { marginTop: 6 }]}>워밍업 세트는 볼륨, 1RM 추정, PR 집계에서 제외됩니다.</Text>
            </View>
            <View>
              <Label>템포 (내리기-정지-올리기-정지)</Label>
              <TextField
                label="템포"
                value={detailTarget.set.tempo}
                onChange={(v) => patchSet(detailTarget.entry.id, detailTarget.set.id, { tempo: v })}
                placeholder="예: 3-1-1-0"
              />
            </View>
            <Chip
              label={detailTarget.set.failed ? '✓ 실패한 세트' : '실패한 세트로 표시'}
              active={detailTarget.set.failed}
              onPress={() => patchSet(detailTarget.entry.id, detailTarget.set.id, { failed: !detailTarget.set.failed })}
              style={{ alignSelf: 'flex-start' }}
            />
            <View>
              <Label>통증 부위</Label>
              <TextField
                label="통증 부위"
                value={detailTarget.set.pain}
                onChange={(v) => patchSet(detailTarget.entry.id, detailTarget.set.id, { pain: v })}
                placeholder="없으면 비워 두세요"
              />
            </View>
            <View>
              <Label>메모</Label>
              <TextField
                label="세트 메모"
                multiline
                value={detailTarget.set.note}
                onChange={(v) => patchSet(detailTarget.entry.id, detailTarget.set.id, { note: v })}
                placeholder="예: 허리 말림, 그립 미끄러짐"
              />
            </View>
            <Button
              label="이 세트 삭제"
              kind="danger"
              onPress={() => {
                const { entry, set } = detailTarget;
                setDetailFor(null);
                patchEntry(entry.id, (x) => ({ ...x, sets: x.sets.filter((v) => v.id !== set.id) }));
              }}
            />
          </View>
        )}
      </Sheet>

      <Sheet
        visible={!!optionsEntry}
        onClose={() => setOptionsFor(null)}
        title={optionsEntry ? exerciseName(optionsEntry.exerciseId) : ''}
      >
        {optionsEntry && (
          <View style={{ gap: 14 }}>
            <View>
              <Label>변형 (바 위치, 스탠스, 그립, 정지 여부 등)</Label>
              <TextField
                label="변형"
                value={optionsEntry.variation}
                onChange={(v) => patchEntry(optionsEntry.id, (x) => ({ ...x, variation: v }))}
                placeholder="예: 로우바, 정지 2초"
              />
            </View>
            <View>
              <Label>사용 장비</Label>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {EQUIPMENT.map(([k, label]) => (
                  <Chip
                    key={k}
                    label={label}
                    active={optionsEntry.equipment[k]}
                    onPress={() =>
                      patchEntry(optionsEntry.id, (x) => ({ ...x, equipment: { ...x.equipment, [k]: !x.equipment[k] } }))
                    }
                  />
                ))}
              </View>
            </View>
            <View>
              <Label>운동 메모</Label>
              <TextField
                label="운동 메모"
                multiline
                value={optionsEntry.note}
                onChange={(v) => patchEntry(optionsEntry.id, (x) => ({ ...x, note: v }))}
              />
            </View>
            <Button
              label="이 운동 삭제"
              kind="danger"
              onPress={() => {
                const id = optionsEntry.id;
                setOptionsFor(null);
                updateActive((ses) => ({ ...ses, exercises: ses.exercises.filter((x) => x.id !== id) }));
              }}
            />
          </View>
        )}
      </Sheet>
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
  exName: { color: c.text, fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  headRule: { height: 2, backgroundColor: c.text, marginTop: 8 },
  colHead: { color: c.faint, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  setBlock: { paddingVertical: 3 },
  typeBtn: { width: 36, height: 52, alignItems: 'center', justifyContent: 'center' },
  typeTag: { color: c.faint, fontSize: 10, fontWeight: '700', marginTop: -2 },
  numCell: { flex: 1, minWidth: 0, height: 52, paddingHorizontal: 4, fontSize: 28, fontFamily: f.num },
  cellTodo: { backgroundColor: c.card },
  cellDone: { backgroundColor: 'transparent' },
  rpeBtn: { width: 58, height: 52, borderRadius: r.sm, alignItems: 'center', justifyContent: 'center' },
  checkBtn: {
    width: 58,
    height: 52,
    borderRadius: r.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: c.border,
  },
  prBadge: {
    backgroundColor: c.heat,
    color: c.ink,
    fontSize: 11,
    fontWeight: '900',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 2,
    overflow: 'hidden',
  },
  rest: { backgroundColor: c.bg },
  restTrack: { height: 3, backgroundColor: c.border },
  restTime: { fontSize: 46, lineHeight: 48 },
  rpeOpt: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 56,
    borderRadius: r.sm,
    paddingHorizontal: 12,
    backgroundColor: c.cardAlt,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  rpeOptNum: { width: 50, fontSize: 28 },
  targetTag: { color: c.text, fontSize: 11, fontWeight: '800', borderWidth: 1, borderColor: c.sub, borderRadius: 2, paddingHorizontal: 4 },
});
