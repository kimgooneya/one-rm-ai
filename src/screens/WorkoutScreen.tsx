import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ExercisePicker } from '../components/ExercisePicker';
import { Button, Card, Chip, Label, NumInput, Scale, Sheet, TextField, confirm, s, useNow } from '../components/ui';
import { SET_TYPES, SET_TYPE_LABEL, SET_TYPE_SHORT } from '../data/exercises';
import { bestSet, setE1rm } from '../lib/calc';
import { fmtDuration, fmtNum, fmtShortDate } from '../lib/format';
import { newEntry, newSet, useStore } from '../store';
import { c } from '../theme';
import type { Equipment, ExerciseEntry, Session, SetEntry } from '../types';

const RPE_VALUES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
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

function Timers({ session }: { session: Session }) {
  const now = useNow(1000);
  const last = lastCompletedAt(session);
  return (
    <View style={[s.row, { gap: 16 }]}>
      <Text style={s.sub}>
        경과 <Text style={st.timer}>{fmtDuration((now - session.startedAt) / 1000)}</Text>
      </Text>
      <Text style={s.sub}>
        휴식 <Text style={[st.timer, { color: c.good }]}>{last == null ? '-' : fmtDuration((now - last) / 1000)}</Text>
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

  const lastRecord = (exerciseId: string): string | null => {
    for (const ses of sessions) {
      for (const x of ses.exercises) {
        if (x.exerciseId !== exerciseId) continue;
        const b = bestSet(x);
        if (!b) continue;
        const rpe = b.set.rpe != null ? ` @${b.set.rpe}` : '';
        return `지난 기록 ${fmtShortDate(ses.startedAt)}: ${fmtNum(b.set.weight)}${settings.unit} × ${b.set.reps}${rpe}`;
      }
    }
    return null;
  };

  const find = (ref: { entryId: string; setId: string } | null) => {
    const entry = ref && active.exercises.find((x) => x.id === ref.entryId);
    const set = entry && entry.sets.find((v) => v.id === ref!.setId);
    return entry && set ? { entry, set } : null;
  };
  const rpeTarget = find(rpeFor);
  const detailTarget = find(detailFor);
  const optionsEntry = active.exercises.find((x) => x.id === optionsFor) ?? null;

  return (
    <View style={{ flex: 1 }}>
      <View style={st.header}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Button label="‹ 홈" kind="ghost" small onPress={props.onBack} style={{ paddingHorizontal: 0 }} />
          <Timers session={active} />
          <Button label="운동 종료" small onPress={props.onFinish} />
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        {active.exercises.length === 0 && (
          <Text style={[s.sub, { textAlign: 'center', marginVertical: 28 }]}>운동을 추가해 기록을 시작하세요.</Text>
        )}

        {active.exercises.map((entry) => {
          const prev = lastRecord(entry.exerciseId);
          const gear = EQUIPMENT.filter(([k]) => entry.equipment[k]).map(([, label]) => label);
          const tags = [entry.variation, ...gear].filter(Boolean).join(' · ');
          return (
            <Card key={entry.id} style={{ marginBottom: 12, padding: 12 }}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={{ color: c.text, fontSize: 17, fontWeight: '800', flex: 1 }}>
                  {exerciseName(entry.exerciseId)}
                </Text>
                <Button label="옵션" kind="ghost" small onPress={() => setOptionsFor(entry.id)} />
              </View>
              {!!tags && <Text style={[s.sub, { color: c.accent }]}>{tags}</Text>}
              {!!prev && <Text style={[s.sub, { marginTop: 2 }]}>{prev}</Text>}

              <View style={[s.row, { marginTop: 10, marginBottom: 4, gap: 6 }]}>
                <Text style={[st.colHead, { width: 44 }]}>세트</Text>
                <Text style={[st.colHead, { flex: 1 }]}>{settings.unit}</Text>
                <Text style={[st.colHead, { flex: 1 }]}>횟수</Text>
                <Text style={[st.colHead, { width: 52 }]}>RPE</Text>
                <Text style={[st.colHead, { width: 44 }]}>완료</Text>
                <View style={{ width: 30 }} />
              </View>

              {entry.sets.map((set, i) => {
                const est = setE1rm(set);
                const info = [
                  est != null ? `e1RM ${fmtNum(est)}${settings.unit}` : null,
                  set.restSec != null ? `휴식 ${fmtDuration(set.restSec)}` : null,
                  set.tempo ? `템포 ${set.tempo}` : null,
                  set.failed ? '실패' : null,
                  set.pain ? `통증: ${set.pain}` : null,
                  set.note || null,
                ].filter(Boolean);
                return (
                  <View key={set.id} style={[st.setBlock, set.done && { backgroundColor: c.goodDim }]}>
                    <View style={[s.row, { gap: 6 }]}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${i + 1}번 세트 유형: ${SET_TYPE_LABEL[set.type]}`}
                        onPress={() => setDetailFor({ entryId: entry.id, setId: set.id })}
                        style={[st.typeBtn, set.type === 'warmup' && { borderColor: c.warn }]}
                      >
                        <Text style={{ color: set.type === 'warmup' ? c.warn : c.text, fontWeight: '700', fontSize: 13 }}>
                          {i + 1}
                          {set.type === 'work' ? '' : ` ${SET_TYPE_SHORT[set.type]}`}
                        </Text>
                      </Pressable>
                      <NumInput
                        label={`${i + 1}번 세트 무게`}
                        value={set.weight}
                        onChange={(v) => patchSet(entry.id, set.id, { weight: v })}
                        placeholder="0"
                        style={st.numCell}
                      />
                      <NumInput
                        label={`${i + 1}번 세트 횟수`}
                        integer
                        value={set.reps}
                        onChange={(v) => patchSet(entry.id, set.id, { reps: v })}
                        placeholder="0"
                        style={st.numCell}
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${i + 1}번 세트 RPE`}
                        onPress={() => setRpeFor({ entryId: entry.id, setId: set.id })}
                        style={[st.rpeBtn, set.rpe != null && { borderColor: c.accent }]}
                      >
                        <Text style={{ color: set.rpe != null ? c.text : c.sub, fontWeight: '700', fontSize: 15 }}>
                          {set.rpe ?? '-'}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityLabel={`${i + 1}번 세트 완료`}
                        accessibilityState={{ checked: set.done }}
                        onPress={() => toggleDone(entry.id, set)}
                        style={[st.checkBtn, set.done && { backgroundColor: c.good, borderColor: c.good }]}
                      >
                        <Text style={{ color: set.done ? c.bg : c.sub, fontWeight: '900', fontSize: 18 }}>✓</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${i + 1}번 세트 상세`}
                        onPress={() => setDetailFor({ entryId: entry.id, setId: set.id })}
                        style={st.moreBtn}
                      >
                        <Text style={{ color: c.sub, fontSize: 20, fontWeight: '800' }}>⋯</Text>
                      </Pressable>
                    </View>
                    {info.length > 0 && <Text style={[s.sub, { marginTop: 4, marginLeft: 50 }]}>{info.join(' · ')}</Text>}
                  </View>
                );
              })}

              <Button
                label="+ 세트 추가"
                kind="secondary"
                small
                style={{ marginTop: 8 }}
                onPress={() => patchEntry(entry.id, (x) => ({ ...x, sets: [...x.sets, newSet(x.sets[x.sets.length - 1])] }))}
              />
            </Card>
          );
        })}

        <Button label="+ 운동 추가" kind="secondary" onPress={() => setPicker(true)} />
        <Button
          label="이 운동 기록 버리기"
          kind="ghost"
          small
          style={{ marginTop: 24 }}
          onPress={() =>
            confirm('기록 버리기', '지금까지 입력한 이번 운동 기록이 모두 삭제됩니다.', '버리기', () => {
              discardActive();
              props.onDiscarded();
            })
          }
        />
      </ScrollView>

      <ExercisePicker visible={picker} onClose={() => setPicker(false)} onPick={addExercise} />

      <Sheet visible={!!rpeTarget} onClose={() => setRpeFor(null)} title="RPE">
        <Text style={[s.sub, { marginBottom: 12 }]}>10 = 더 못 함 · 9 = 1회 여유 · 8 = 2회 여유 · 7 = 3회 여유</Text>
        {rpeTarget && (
          <Scale
            label="RPE"
            values={RPE_VALUES}
            value={rpeTarget.set.rpe}
            onChange={(v) => {
              patchSet(rpeTarget.entry.id, rpeTarget.set.id, { rpe: v });
              setRpeFor(null);
            }}
          />
        )}
      </Sheet>

      <Sheet visible={!!detailTarget} onClose={() => setDetailFor(null)} title="세트 상세">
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
  header: { paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderColor: c.border, backgroundColor: c.bg },
  timer: { color: c.text, fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  colHead: { color: c.sub, fontSize: 12, textAlign: 'center' },
  setBlock: { borderRadius: 10, padding: 4, marginBottom: 4 },
  typeBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.cardAlt,
  },
  rpeBtn: {
    width: 52,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.bg,
  },
  checkBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numCell: { flex: 1, minWidth: 0, paddingHorizontal: 4 },
  moreBtn: { width: 30, height: 44, alignItems: 'center', justifyContent: 'center' },
});
