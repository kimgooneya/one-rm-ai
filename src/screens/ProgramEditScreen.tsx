import React, { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { ExercisePicker } from '../components/ExercisePicker';
import { GroupField, GroupFrame } from '../components/GroupFrame';
import { SetRow } from '../components/SetRow';
import { SwipeRow } from '../components/SwipeRow';
import { HoldSheet, RepsSheet, RpeSheet, SetDetailSheet, WeightSheet } from '../components/WorkoutSheets';
import { StepWheels } from '../components/Wheel';
import { Button, IconButton, Label, Sheet, TextField, Title, confirm, s } from '../components/ui';
import { setSummary } from '../lib/describe';
import { fmtNum, newId } from '../lib/format';
import { modeOf } from '../lib/mode';
import { isValidItemStep, weightStepFor } from '../lib/plan';
import { programDraft, programFromEntries, setInsertIndex } from '../lib/program';
import { groupRuns, linkNext, regroup, unlink } from '../lib/superset';
import { newSet, useStore } from '../store';
import { c, themed } from '../theme';
import type { ExerciseEntry, SetEntry, SetType } from '../types';

type SetRef = { entryId: string; setId: string };

/** 세트 추가 버튼의 종류. 그 밖의 유형(탑, 드롭, AMRAP)은 세트 번호를 눌러 바꾼다 */
const ADD_KINDS: [SetType, string][] = [
  ['warmup', '워밍업'],
  ['work', '본 세트'],
  ['backoff', '백오프'],
];

/** 종류에 맞는 자리에 세트를 더한다. 같은 종류의 마지막 세트가 있으면 그 무게, 횟수, 목표 RPE에서 시작한다 */
function addSet(sets: SetEntry[], type: SetType): SetEntry[] {
  const same = sets.filter((v) => v.type === type);
  // 백오프를 처음 더할 때는 마지막 세트의 무게와 횟수에서 시작한다. 워밍업은 비워 둔다
  const from = same[same.length - 1] ?? (type === 'warmup' ? undefined : sets[sets.length - 1]);
  const added: SetEntry = { ...newSet(from), type, done: true };
  const i = setInsertIndex(sets, type);
  return [...sets.slice(0, i), added, ...sets.slice(i)];
}

/**
 * 프로그램 하나를 만들거나 고친다. 고친 내용은 화면이 들고 있다가 "저장"을 누르면 반영한다.
 * 세트 줄과 시트는 운동 중 화면의 것을 함께 쓴다. RPE 칸에는 목표 RPE만 적는다.
 */
export function ProgramEditScreen(props: {
  /** 고칠 프로그램. null이면 새 프로그램 */
  id: string | null;
  onDone: () => void;
  /** 안드로이드 뒤로 가기 버튼이 부를 나가기 동작을 여기에 넣어 둔다 */
  backRef: React.MutableRefObject<(() => void) | null>;
}) {
  const { programs, saveProgram, deleteProgram, exerciseName, exerciseById, settings, sessions } = useStore();
  const original = programs.find((r) => r.id === props.id) ?? null;
  const [name, setName] = useState(original?.name ?? '');
  const [entries, setEntries] = useState<ExerciseEntry[]>(() => (original ? programDraft(original) : []));
  const [dirty, setDirty] = useState(false);
  const [picker, setPicker] = useState(false);
  const [rpeFor, setRpeFor] = useState<SetRef | null>(null);
  const [detailFor, setDetailFor] = useState<SetRef | null>(null);
  const [weightFor, setWeightFor] = useState<SetRef | null>(null);
  const [repsFor, setRepsFor] = useState<SetRef | null>(null);
  const [optionsFor, setOptionsFor] = useState<string | null>(null);
  // 밀어서 삭제 버튼이 드러나 있는 세트 줄
  const [openRow, setOpenRow] = useState<string | null>(null);

  const change = (fn: (list: ExerciseEntry[]) => ExerciseEntry[]) => {
    setEntries(fn);
    setDirty(true);
  };
  const patchEntry = (entryId: string, fn: (x: ExerciseEntry) => ExerciseEntry) =>
    change((list) => list.map((x) => (x.id === entryId ? fn(x) : x)));
  const patchSet = (entryId: string, setId: string, patch: Partial<SetEntry>) =>
    patchEntry(entryId, (x) => ({ ...x, sets: x.sets.map((v) => (v.id === setId ? { ...v, ...patch } : v)) }));

  const back = () => {
    if (!dirty) props.onDone();
    else confirm('고친 내용 버리기', '저장하지 않은 내용이 사라집니다.', '버리기', props.onDone);
  };
  useEffect(() => {
    props.backRef.current = back;
    return () => {
      props.backRef.current = null;
    };
  });

  const addExercise = (exerciseId: string) => {
    // 지난 기록이 있으면 그때의 세트 구성으로 시작한다
    let template: ExerciseEntry | undefined;
    for (const ses of sessions) {
      template = ses.exercises.find((x) => x.exerciseId === exerciseId);
      if (template) break;
    }
    const sets: SetEntry[] = template?.sets.length
      ? template.sets.map((v) => ({ ...newSet(v), plannedRpe: v.plannedRpe ?? null, done: true }))
      : [{ ...newSet(), done: true }];
    change((list) => [
      ...list,
      {
        id: newId(),
        exerciseId,
        variation: template?.variation ?? '',
        equipment: { belt: false, sleeves: false, straps: false, wraps: false },
        note: '',
        sets,
      },
    ]);
  };

  const find = (ref: SetRef | null) => {
    const entry = ref && entries.find((x) => x.id === ref.entryId);
    const set = entry && entry.sets.find((v) => v.id === ref!.setId);
    return entry && set ? { entry, set } : null;
  };
  const rpeTarget = find(rpeFor);
  const detailTarget = find(detailFor);
  const weightTarget = find(weightFor);
  const modeFor = (t: { entry: ExerciseEntry } | null) => modeOf(t ? exerciseById(t.entry.exerciseId) : undefined);
  // 횟수 칸을 누른 세트. 시간 기준 운동이면 횟수 창 대신 시간 창을 연다
  const amountTarget = find(repsFor);
  const repsTarget = modeFor(amountTarget).timed ? null : amountTarget;
  const timedTarget = modeFor(amountTarget).timed ? amountTarget : null;
  const optionsEntry = entries.find((x) => x.id === optionsFor) ?? null;
  const setNo = (t: { entry: ExerciseEntry; set: SetEntry }) => t.entry.sets.indexOf(t.set) + 1;
  const u = settings.unit;
  const baseStep = weightStepFor(settings);
  const canSave = name.trim().length > 0 && entries.some((x) => x.sets.length > 0);

  return (
    <View style={{ flex: 1 }}>
      <View style={st.header}>
        <IconButton name="close" label="닫기" onPress={back} color={c.text} size={26} />
        <Button
          label="저장"
          small
          disabled={!canSave}
          onPress={() => {
            saveProgram(programFromEntries(original?.id ?? newId(), name, entries));
            props.onDone();
          }}
        />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Title>{original ? '프로그램 수정' : '새 프로그램'}</Title>
        <Label style={{ marginTop: 20 }}>이름</Label>
        <TextField
          label="프로그램 이름"
          value={name}
          onChange={(v) => {
            setName(v);
            setDirty(true);
          }}
          placeholder="예: 상체, 팔, Day 1"
        />
        <Text style={[s.hint, { marginTop: 10, lineHeight: 18 }]}>
          워밍업과 백오프 세트는 필요한 운동에만 더하면 됩니다. 무게는 그 운동의 기록이 없을 때만 씁니다. 기록이 있으면 지난번 무게에서 이어받고, 실패 없이 목표 횟수를 채우고 목표 RPE를
          넘지 않은 세트만 증량 폭만큼 올립니다. 세트 줄을 왼쪽으로 밀면 지울 수 있고, 끝까지 밀면 바로 지워집니다.
        </Text>

        {groupRuns(entries).map((run) => (
        <GroupFrame key={run[0].id} grouped={run.length > 1} note="한 세트씩 번갈아 합니다" style={{ marginTop: 28 }}>
        {run.map((entry, k) => {
          const exName = exerciseName(entry.exerciseId);
          const mode = modeOf(exerciseById(entry.exerciseId));
          const step = isValidItemStep(entry.weightStep) ? entry.weightStep : null;
          const tags = [entry.variation, step == null ? null : step === 0 ? '증량 없음' : `증량 폭 ${fmtNum(step, 2)}${u}`].filter(Boolean);
          return (
            <View key={entry.id} style={{ marginTop: run.length > 1 && k === 0 ? 0 : 28 }}>
              <View style={[s.row, { justifyContent: 'space-between', alignItems: 'flex-start' }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.exName}>{exName}</Text>
                  {tags.length > 0 && <Text style={[s.hint, { marginTop: 2 }]}>{tags.join(' · ')}</Text>}
                </View>
                <IconButton name="ellipsis-horizontal" label={`${exName} 옵션`} onPress={() => setOptionsFor(entry.id)} />
              </View>
              <View style={s.headRule} />
              <View style={[s.row, { marginTop: 6, marginBottom: 4, gap: 6 }]}>
                <Text style={[st.colHead, { width: 36 }]}>세트</Text>
                <Text style={[st.colHead, { flex: 1.25 }]}>{mode.bodyweight ? `추가 ${u}` : u}</Text>
                <Text style={[st.colHead, { flex: 1 }]}>{mode.timed ? '목표 시간' : '목표 횟수'}</Text>
                <Text style={[st.colHead, { width: 58 }]}>목표 RPE</Text>
              </View>
              {entry.sets.map((set, i) => (
                <SwipeRow
                  key={set.id}
                  label={`${i + 1}번 세트`}
                  open={openRow === set.id}
                  onOpenChange={(open) => setOpenRow(open ? set.id : null)}
                  onDelete={() => patchEntry(entry.id, (x) => ({ ...x, sets: x.sets.filter((v) => v.id !== set.id) }))}
                >
                  <SetRow
                    set={set}
                    index={i}
                    unit={u}
                    mode={mode}
                    isNext={false}
                    isPr={false}
                    prevSet={undefined}
                    planning
                    onChange={(patch) => patchSet(entry.id, set.id, patch)}
                    onOpenWeight={() => setWeightFor({ entryId: entry.id, setId: set.id })}
                    onOpenReps={() => setRepsFor({ entryId: entry.id, setId: set.id })}
                    onOpenDetail={() => setDetailFor({ entryId: entry.id, setId: set.id })}
                    onOpenRpe={() => setRpeFor({ entryId: entry.id, setId: set.id })}
                  />
                </SwipeRow>
              ))}
              {/* 세트를 종류별로 더한다. 본 세트만 써도 되고, 워밍업과 백오프는 필요한 운동에만 넣는다 */}
              <View style={st.addRow}>
                {ADD_KINDS.map(([type, label]) => (
                  <Button
                    key={type}
                    label={label}
                    icon="add"
                    kind="ghost"
                    small
                    style={{ flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 4 }}
                    onPress={() => patchEntry(entry.id, (x) => ({ ...x, sets: addSet(x.sets, type) }))}
                  />
                ))}
              </View>
            </View>
          );
        })}
        </GroupFrame>
        ))}

        <Button label="운동 추가" icon="add" kind="secondary" large style={{ marginTop: 28 }} onPress={() => setPicker(true)} />
        {original && (
          <Button
            label="이 프로그램 삭제"
            kind="danger"
            style={{ marginTop: 28 }}
            onPress={() =>
              confirm('프로그램 삭제', `"${original.name}" 프로그램을 지웁니다. 지난 기록은 그대로 남습니다.`, '삭제', () => {
                deleteProgram(original.id);
                props.onDone();
              })
            }
          />
        )}
      </ScrollView>

      <ExercisePicker visible={picker} onClose={() => setPicker(false)} onPick={addExercise} />

      <RpeSheet
        set={rpeTarget?.set ?? null}
        title={rpeTarget ? `목표 RPE · ${exerciseName(rpeTarget.entry.exerciseId)} ${setNo(rpeTarget)}세트` : '목표 RPE'}
        summary={rpeTarget ? setSummary(rpeTarget.set, u, modeFor(rpeTarget)) : ''}
        targetOnly
        onPick={() => {}}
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
        start={0}
        bodyweight={modeFor(weightTarget).bodyweight}
        onPick={(weight) => {
          if (weightTarget) patchSet(weightTarget.entry.id, weightTarget.set.id, { weight });
          setWeightFor(null);
        }}
        onClose={() => setWeightFor(null)}
      />
      <HoldSheet
        set={timedTarget?.set ?? null}
        title={timedTarget ? `목표 시간 · ${exerciseName(timedTarget.entry.exerciseId)} ${setNo(timedTarget)}세트` : '목표 시간'}
        start={0}
        onPick={(holdSec) => {
          if (timedTarget) patchSet(timedTarget.entry.id, timedTarget.set.id, { holdSec, plannedHoldSec: holdSec });
          setRepsFor(null);
        }}
        onClose={() => setRepsFor(null)}
      />
      <RepsSheet
        set={repsTarget?.set ?? null}
        title={repsTarget ? `목표 횟수 · ${exerciseName(repsTarget.entry.exerciseId)} ${setNo(repsTarget)}세트` : '목표 횟수'}
        start={0}
        onPick={(reps) => {
          if (repsTarget) patchSet(repsTarget.entry.id, repsTarget.set.id, { reps, plannedReps: reps });
          setRepsFor(null);
        }}
        onClose={() => setRepsFor(null)}
      />
      <SetDetailSheet
        set={detailTarget?.set ?? null}
        title={detailTarget ? `${exerciseName(detailTarget.entry.exerciseId)} ${setNo(detailTarget)}세트` : ''}
        typeOnly
        onChange={(patch) => detailTarget && patchSet(detailTarget.entry.id, detailTarget.set.id, patch)}
        onDelete={() => {
          if (!detailTarget) return;
          const { entry, set } = detailTarget;
          setDetailFor(null);
          patchEntry(entry.id, (x) => ({ ...x, sets: x.sets.filter((v) => v.id !== set.id) }));
        }}
        onClose={() => setDetailFor(null)}
      />

      <Sheet visible={!!optionsEntry} onClose={() => setOptionsFor(null)} title={optionsEntry ? exerciseName(optionsEntry.exerciseId) : ''}>
        {optionsEntry && (
          <View style={{ gap: 14 }}>
            <View>
              <Label>증량 폭</Label>
              <StepWheels
                label="이 운동의 증량 폭"
                unit={u}
                allowZero
                value={isValidItemStep(optionsEntry.weightStep) ? optionsEntry.weightStep : baseStep}
                onChange={(v) => patchEntry(optionsEntry.id, (x) => ({ ...x, weightStep: v }))}
              />
              <Text style={[s.sub, { marginTop: 6 }]}>
                {!isValidItemStep(optionsEntry.weightStep)
                  ? `설정의 기본 증량 폭(${fmtNum(baseStep, 2)}${u})을 쓰는 중입니다. 굴려서 이 운동만 다르게 정할 수 있고, 0에 두면 올리지 않습니다.`
                  : optionsEntry.weightStep === 0
                    ? '이 운동은 무게를 올리지 않습니다.'
                    : `이 운동은 ${fmtNum(optionsEntry.weightStep, 2)}${u}씩 올립니다. 0에 두면 올리지 않습니다.`}
              </Text>
              {isValidItemStep(optionsEntry.weightStep) && (
                <Button
                  label={`기본 증량 폭(${fmtNum(baseStep, 2)}${u})으로`}
                  kind="ghost"
                  small
                  style={{ alignSelf: 'flex-start', marginTop: 4 }}
                  onPress={() =>
                    patchEntry(optionsEntry.id, (x) => {
                      const { weightStep: _old, ...rest } = x;
                      return rest;
                    })
                  }
                />
              )}
            </View>
            <GroupField
              entries={entries}
              entry={optionsEntry}
              exerciseName={exerciseName}
              onLink={(i) => change((list) => linkNext(list, i))}
              onUnlink={(i) => change((list) => unlink(list, i))}
            />
            <View>
              <Label>변형 (바 위치, 스탠스, 그립, 정지 여부 등)</Label>
              <TextField
                label="변형"
                value={optionsEntry.variation}
                onChange={(v) => patchEntry(optionsEntry.id, (x) => ({ ...x, variation: v }))}
                placeholder="예: 로우바, 정지 2초"
              />
            </View>
            <Button
              label="이 운동 삭제"
              kind="danger"
              onPress={() => {
                const id = optionsEntry.id;
                setOptionsFor(null);
                change((list) => regroup(list.filter((x) => x.id !== id)));
              }}
            />
          </View>
        )}
      </Sheet>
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
  addRow: { flexDirection: 'row', marginTop: 6, borderTopWidth: 1, borderColor: c.border },
  colHead: { color: c.faint, fontSize: 11, fontWeight: '700', textAlign: 'center' },
}));
