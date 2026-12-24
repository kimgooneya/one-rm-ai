import React, { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { ExercisePicker } from '../components/ExercisePicker';
import { GroupFrame } from '../components/GroupFrame';
import { SetRow } from '../components/SetRow';
import { EntryOptionsSheet, HoldSheet, RepsSheet, RpeSheet, SetDetailSheet, WeightSheet } from '../components/WorkoutSheets';
import { Button, IconButton, Label, NumInput, Scale, SectionTitle, TextField, confirm, s } from '../components/ui';
import { entryTags, setSummary } from '../lib/describe';
import { sessionDurationSec, splitHoursMinutes, withDuration } from '../lib/duration';
import { fmtDate } from '../lib/format';
import { modeOf } from '../lib/mode';
import { groupRuns, regroup } from '../lib/superset';
import { newEntry, newSet, useStore } from '../store';
import { c, themed } from '../theme';
import type { ExerciseEntry, PostCheck, PreCheck, Session, SetEntry } from '../types';

type SetRef = { entryId: string; setId: string };

const ONE_TO_FIVE = [1, 2, 3, 4, 5];
const ONE_TO_TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/**
 * 저장된 기록을 고친다. 고친 내용은 이 화면이 들고 있다가 "저장"을 눌러야 기록에 반영된다.
 * backRef에는 나가기 동작을 넣어 둔다(안드로이드 뒤로 가기 버튼이 부른다).
 */
export function SessionEditScreen(props: {
  id: string;
  onDone: () => void;
  backRef: React.MutableRefObject<(() => void) | null>;
}) {
  const { sessions, updateSession, exerciseName, exerciseById, settings } = useStore();
  const original = sessions.find((x) => x.id === props.id) ?? null;
  const [draft, setDraft] = useState<Session | null>(original);
  const [picker, setPicker] = useState(false);
  const [rpeFor, setRpeFor] = useState<SetRef | null>(null);
  const [detailFor, setDetailFor] = useState<SetRef | null>(null);
  const [weightFor, setWeightFor] = useState<SetRef | null>(null);
  const [repsFor, setRepsFor] = useState<SetRef | null>(null);
  const [optionsFor, setOptionsFor] = useState<string | null>(null);

  const dirty = draft !== original;
  const leave = () => {
    if (dirty) confirm('수정 취소', '고친 내용을 저장하지 않고 나갑니다.', '나가기', props.onDone);
    else props.onDone();
  };
  useEffect(() => {
    props.backRef.current = leave;
    return () => {
      props.backRef.current = null;
    };
  });

  if (!draft) {
    return (
      <View style={{ padding: 16 }}>
        <Text style={s.sub}>기록을 찾을 수 없습니다.</Text>
        <Button label="돌아가기" kind="ghost" onPress={props.onDone} />
      </View>
    );
  }

  const update = (fn: (ses: Session) => Session) => setDraft((ses) => (ses ? fn(ses) : ses));
  const patchEntry = (entryId: string, fn: (x: ExerciseEntry) => ExerciseEntry) =>
    update((ses) => ({ ...ses, exercises: ses.exercises.map((x) => (x.id === entryId ? fn(x) : x)) }));
  const patchSet = (entryId: string, setId: string, patch: Partial<SetEntry>) =>
    patchEntry(entryId, (x) => ({ ...x, sets: x.sets.map((v) => (v.id === setId ? { ...v, ...patch } : v)) }));
  const patchPre = (patch: Partial<PreCheck>) => update((ses) => ({ ...ses, pre: { ...ses.pre, ...patch } }));
  const patchPost = (patch: Partial<PostCheck>) =>
    update((ses) => ({ ...ses, post: { sessionRpe: null, note: '', ...ses.post, ...patch } }));

  // 여기서 더하는 세트는 이미 한 세트다. 완료 표시가 없으면 집계에서 빠진다
  const doneSet = (prev?: SetEntry): SetEntry => ({ ...newSet(prev), done: true });

  const addExercise = (exerciseId: string) => {
    // 같은 운동의 다른 기록에서 변형과 장비를 이어받는다
    let template: ExerciseEntry | undefined;
    for (const ses of sessions) {
      template = ses.exercises.find((x) => x.exerciseId === exerciseId);
      if (template) break;
    }
    const entry = { ...newEntry(exerciseId, template && { ...template, sets: [] }), sets: [doneSet()] };
    update((ses) => ({ ...ses, exercises: [...ses.exercises, entry] }));
  };

  const find = (ref: SetRef | null) => {
    const entry = ref && draft.exercises.find((x) => x.id === ref.entryId);
    const set = entry && entry.sets.find((v) => v.id === ref!.setId);
    return entry && set ? { entry, set } : null;
  };
  const setNo = (t: { entry: ExerciseEntry; set: SetEntry }) => t.entry.sets.indexOf(t.set) + 1;
  const rpeTarget = find(rpeFor);
  const detailTarget = find(detailFor);
  const weightTarget = find(weightFor);
  const modeFor = (t: { entry: ExerciseEntry } | null) => modeOf(t ? exerciseById(t.entry.exerciseId) : undefined);
  // 횟수 칸을 누른 세트. 시간 기준 운동이면 횟수 창 대신 시간 창을 연다
  const amountTarget = find(repsFor);
  const repsTarget = modeFor(amountTarget).timed ? null : amountTarget;
  const timedTarget = modeFor(amountTarget).timed ? amountTarget : null;
  const repsStart = repsTarget
    ? repsTarget.entry.sets.slice(0, setNo(repsTarget) - 1).reduce((n, v) => v.reps ?? n, 0)
    : 0;
  const holdStart = timedTarget
    ? timedTarget.entry.sets.slice(0, setNo(timedTarget) - 1).reduce((n, v) => v.holdSec ?? n, 0)
    : 0;
  // 무게가 빈 세트는 같은 운동에서 바로 앞에 적힌 무게에서 고르기 시작한다
  const weightStart = weightTarget
    ? weightTarget.entry.sets.slice(0, setNo(weightTarget) - 1).reduce((w, v) => v.weight ?? w, 0)
    : 0;
  const optionsEntry = draft.exercises.find((x) => x.id === optionsFor) ?? null;
  const u = settings.unit;
  // 운동 시간은 시간과 분으로 고친다. 고치면 초는 버린다
  const time = splitHoursMinutes(sessionDurationSec(draft) ?? 0);
  const setTime = (hours: number | null, minutes: number | null) =>
    update((ses) => withDuration(ses, Math.min(23, hours ?? 0) * 3600 + Math.min(59, minutes ?? 0) * 60));

  return (
    <View style={{ flex: 1 }}>
      <View style={st.header}>
        <IconButton name="close" label="수정 취소" onPress={leave} color={c.text} size={26} />
        <View style={{ alignItems: 'center' }}>
          <Text style={[s.text, { fontWeight: '800' }]}>기록 수정</Text>
          <Text style={s.hint}>{fmtDate(draft.startedAt)}</Text>
        </View>
        <Button
          label="저장"
          small
          disabled={!dirty}
          onPress={() => {
            updateSession(draft.post ? { ...draft, post: { ...draft.post, note: draft.post.note.trim() } } : draft);
            props.onDone();
          }}
        />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {groupRuns(draft.exercises).map((run) => (
        <GroupFrame key={run[0].id} grouped={run.length > 1} note="번갈아 한 운동" style={{ marginBottom: 28 }}>
        {run.map((entry, k) => {
          const name = exerciseName(entry.exerciseId);
          const tags = entryTags(entry);
          const mode = modeOf(exerciseById(entry.exerciseId));
          return (
            <View key={entry.id} style={{ marginBottom: run.length > 1 && k === run.length - 1 ? 0 : 28 }}>
              <View style={[s.row, { justifyContent: 'space-between', alignItems: 'flex-start' }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.exName}>{name}</Text>
                  {!!tags && <Text style={[s.hint, { marginTop: 2 }]}>{tags}</Text>}
                </View>
                <IconButton name="ellipsis-horizontal" label={`${name} 옵션`} onPress={() => setOptionsFor(entry.id)} />
              </View>

              <View style={s.headRule} />
              <View style={[s.row, { marginTop: 6, marginBottom: 4, gap: 6 }]}>
                <Text style={[st.colHead, { width: 36 }]}>세트</Text>
                <Text style={[st.colHead, { flex: 1.25 }]}>{mode.bodyweight ? `추가 ${u}` : u}</Text>
                <Text style={[st.colHead, { flex: 1 }]}>{mode.timed ? '시간' : '횟수'}</Text>
                <Text style={[st.colHead, { width: 58 }]}>RPE</Text>
              </View>

              {entry.sets.map((set, i) => (
                <SetRow
                  key={set.id}
                  set={set}
                  index={i}
                  unit={u}
                  mode={mode}
                  isNext={false}
                  isPr={false}
                  prevSet={undefined}
                  onChange={(patch) => patchSet(entry.id, set.id, patch)}
                  onOpenWeight={() => setWeightFor({ entryId: entry.id, setId: set.id })}
                  onOpenReps={() => setRepsFor({ entryId: entry.id, setId: set.id })}
                  onOpenDetail={() => setDetailFor({ entryId: entry.id, setId: set.id })}
                  onOpenRpe={() => setRpeFor({ entryId: entry.id, setId: set.id })}
                />
              ))}
              {entry.sets.length === 0 && (
                <Text style={[s.hint, { marginVertical: 8 }]}>세트가 없는 운동은 저장하면 기록에서 빠집니다.</Text>
              )}

              <Button
                label="세트 추가"
                icon="add"
                kind="ghost"
                small
                style={{ marginTop: 6, minHeight: 44, borderTopWidth: 1, borderColor: c.border, borderRadius: 0 }}
                onPress={() => patchEntry(entry.id, (x) => ({ ...x, sets: [...x.sets, doneSet(x.sets[x.sets.length - 1])] }))}
              />
            </View>
          );
        })}
        </GroupFrame>
        ))}

        <Button label="운동 추가" icon="add" kind="secondary" large onPress={() => setPicker(true)} />

        <SectionTitle>운동 시간</SectionTitle>
        <View style={[s.row, { gap: 10, alignItems: 'center' }]}>
          <NumInput label="운동 시간 시간" integer value={time.hours} onChange={(v) => setTime(v, time.minutes)} style={st.timeInput} />
          <Text style={s.sub}>시간</Text>
          <NumInput label="운동 시간 분" integer value={time.minutes} onChange={(v) => setTime(time.hours, v)} style={st.timeInput} />
          <Text style={s.sub}>분</Text>
        </View>

        <SectionTitle>컨디션</SectionTitle>
        <View style={{ gap: 22 }}>
          <View style={{ width: '50%' }}>
            <Label>수면 시간 (시간)</Label>
            <NumInput label="수면 시간" value={draft.pre.sleepHours} onChange={(v) => patchPre({ sleepHours: v })} placeholder="7.5" />
          </View>
          <View>
            <Label>피로도</Label>
            <Scale label="피로도" values={ONE_TO_FIVE} value={draft.pre.fatigue} onChange={(v) => patchPre({ fatigue: v })} ends={['가뿐함', '매우 피곤']} />
          </View>
          <View>
            <Label>근육통</Label>
            <Scale label="근육통" values={ONE_TO_FIVE} value={draft.pre.soreness} onChange={(v) => patchPre({ soreness: v })} ends={['없음', '심함']} />
          </View>
          <View>
            <Label>스트레스</Label>
            <Scale label="스트레스" values={ONE_TO_FIVE} value={draft.pre.stress} onChange={(v) => patchPre({ stress: v })} ends={['낮음', '높음']} />
          </View>
        </View>

        <SectionTitle>세션 RPE</SectionTitle>
        <Scale
          label="세션 RPE"
          values={ONE_TO_TEN}
          columns={5}
          value={draft.post?.sessionRpe ?? null}
          onChange={(v) => patchPost({ sessionRpe: v })}
          ends={['1 매우 쉬움', '10 한계']}
        />

        <SectionTitle>메모</SectionTitle>
        <TextField
          label="세션 메모"
          multiline
          value={draft.post?.note ?? ''}
          onChange={(v) => patchPost({ note: v })}
          placeholder="이날 운동에 대한 메모"
        />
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
        start={weightStart}
        bodyweight={modeFor(weightTarget).bodyweight}
        onPick={(weight) => {
          if (weightTarget) patchSet(weightTarget.entry.id, weightTarget.set.id, { weight });
          setWeightFor(null);
        }}
        onClose={() => setWeightFor(null)}
      />

      <HoldSheet
        set={timedTarget?.set ?? null}
        title={timedTarget ? `시간 · ${exerciseName(timedTarget.entry.exerciseId)} ${setNo(timedTarget)}세트` : '시간'}
        start={holdStart}
        onPick={(holdSec) => {
          if (timedTarget) patchSet(timedTarget.entry.id, timedTarget.set.id, { holdSec });
          setRepsFor(null);
        }}
        onClose={() => setRepsFor(null)}
      />

      <RepsSheet
        set={repsTarget?.set ?? null}
        title={repsTarget ? `횟수 · ${exerciseName(repsTarget.entry.exerciseId)} ${setNo(repsTarget)}세트` : '횟수'}
        start={repsStart}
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
        onChange={(fn) => optionsEntry && patchEntry(optionsEntry.id, fn)}
        onDelete={() => {
          if (!optionsEntry) return;
          const id = optionsEntry.id;
          setOptionsFor(null);
          update((ses) => ({ ...ses, exercises: regroup(ses.exercises.filter((x) => x.id !== id)) }));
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
  colHead: { color: c.faint, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  timeInput: { width: 76 },
}));
