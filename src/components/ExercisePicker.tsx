import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BUILTIN_EXERCISES, GROUP_OF, MUSCLE_GROUPS, MUSCLE_LABEL } from '../data/exercises';
import { DEFAULT_MODE, modeOf, modeTags } from '../lib/mode';
import { toggleMuscle } from '../lib/muscles';
import { useStore } from '../store';
import { c } from '../theme';
import type { Exercise, ExerciseMode, Muscle, MuscleGroup } from '../types';
import { Button, Chip, Icon, Label, Sheet, TextField, confirm, s } from './ui';

const musclesText = (list: Muscle[]) => list.map((m) => MUSCLE_LABEL[m]).join(' · ');

/** 부위를 여러 개 고르는 칩 묶음. 큰 구분마다 한 줄에 자세한 부위를 늘어놓는다 */
function MuscleChips(props: { value: Muscle[]; onChange: (v: Muscle[]) => void }) {
  return (
    <View>
      <Label>부위</Label>
      {MUSCLE_GROUPS.map((g) => (
        <View key={g.group} style={{ flexDirection: 'row', paddingVertical: 5, borderTopWidth: 1, borderColor: c.border }}>
          <Text style={[s.hint, { width: 38, lineHeight: 36 }]}>{g.group === 'other' ? '' : g.label}</Text>
          <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {g.muscles.map(([m, label]) => (
              <Chip key={m} label={label} active={props.value.includes(m)} onPress={() => props.onChange(toggleMuscle(props.value, m))} />
            ))}
          </View>
        </View>
      ))}
      <Text style={[s.sub, { marginTop: 8 }]}>여러 개를 고를 수 있습니다. 고른 부위마다 세트를 하나씩 셉니다.</Text>
    </View>
  );
}

/** 운동의 기록 방식: 맨몸 운동인지, 횟수 대신 버틴 시간으로 적는지 */
function ModeChips(props: { value: ExerciseMode; onChange: (v: ExerciseMode) => void }) {
  const { value } = props;
  return (
    <View>
      <Label>기록 방식</Label>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Chip label="맨몸 운동" active={value.bodyweight} onPress={() => props.onChange({ ...value, bodyweight: !value.bodyweight })} />
        <Chip label="시간 기준" active={value.timed} onPress={() => props.onChange({ ...value, timed: !value.timed })} />
      </View>
      <Text style={[s.sub, { marginTop: 8 }]}>
        맨몸 운동은 무게 칸에 몸에 더한 무게나 보조 무게만 적고, 비워 두면 맨몸입니다. 시간 기준은 플랭크처럼 버티는 운동에
        쓰며 횟수 대신 버틴 시간을 적습니다.
      </Text>
    </View>
  );
}

export function ExercisePicker(props: { visible: boolean; onClose: () => void; onPick: (exerciseId: string) => void }) {
  const { exercises, addCustomExercise, renameCustomExercise, deleteCustomExercise, setExerciseSetup, settings } = useStore();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  /** 새 운동을 추가하거나 부위를 고치는 동안 고른 부위 */
  const [picked, setPicked] = useState<Muscle[]>(['other']);
  /** 새 운동을 추가하거나 운동을 고치는 동안 고른 기록 방식 */
  const [mode, setMode] = useState<ExerciseMode>(DEFAULT_MODE);
  const [editing, setEditing] = useState<Exercise | null>(null);

  const q = query.trim().toLowerCase();
  const list = exercises.filter((x) => !x.deleted && (!group || x.muscles.some((m) => GROUP_OF[m] === group)) && (!q || x.name.toLowerCase().includes(q)));

  const close = () => {
    setQuery('');
    setAdding(false);
    setEditing(null);
    setNewName('');
    props.onClose();
  };

  // 기본 운동의 부위나 기록 방식을 고쳐 둔 경우에만 원래대로 되돌릴 수 있다
  const builtin = editing && BUILTIN_EXERCISES.find((x) => x.id === editing.id);
  const canReset = !!builtin && (!!settings.musclesByExercise?.[builtin.id] || !!settings.modeByExercise?.[builtin.id]);

  return (
    <Sheet visible={props.visible} onClose={close} title={editing ? (editing.custom ? '운동 편집' : '운동 설정') : adding ? '새 운동 추가' : '운동 선택'}>
      {editing ? (
        <View style={{ gap: 12 }}>
          {editing.custom ? (
            <View>
              <Label>운동 이름</Label>
              <TextField label="운동 이름" value={newName} onChange={setNewName} />
            </View>
          ) : (
            <Text style={[s.text, { fontSize: 18, fontWeight: '800' }]}>{editing.name}</Text>
          )}
          <MuscleChips value={picked} onChange={setPicked} />
          <ModeChips value={mode} onChange={setMode} />
          <Button
            label="저장"
            disabled={!!editing.custom && !newName.trim()}
            onPress={() => {
              if (editing.custom && newName.trim() !== editing.name) renameCustomExercise(editing.id, newName);
              setExerciseSetup(editing.id, { muscles: picked, mode });
              setEditing(null);
            }}
          />
          {canReset && (
            <Button
              label={`기본값으로 되돌리기 (${[musclesText(builtin!.muscles), ...modeTags(modeOf(builtin!))].join(' · ')})`}
              kind="secondary"
              onPress={() => {
                setExerciseSetup(editing.id, null);
                setEditing(null);
              }}
            />
          )}
          {editing.custom && (
            <Button
              label="운동 삭제"
              kind="danger"
              onPress={() =>
                confirm('운동 삭제', `"${editing.name}"을(를) 운동 목록에서 지웁니다. 지난 기록에는 그대로 남습니다.`, '삭제', () => {
                  deleteCustomExercise(editing.id);
                  setEditing(null);
                })
              }
            />
          )}
          <Button label="목록으로" kind="ghost" onPress={() => setEditing(null)} />
        </View>
      ) : adding ? (
        <View style={{ gap: 12 }}>
          <View>
            <Label>운동 이름</Label>
            <TextField label="운동 이름" value={newName} onChange={setNewName} placeholder="예: 케이블 크런치" />
          </View>
          <MuscleChips value={picked} onChange={setPicked} />
          <ModeChips value={mode} onChange={setMode} />
          <Button
            label="추가하고 선택"
            disabled={!newName.trim()}
            onPress={() => {
              const ex = addCustomExercise(newName, picked, mode);
              props.onPick(ex.id);
              close();
            }}
          />
          <Button label="목록으로" kind="ghost" onPress={() => setAdding(false)} />
        </View>
      ) : (
        <View>
          <TextField label="운동 검색" value={query} onChange={setQuery} placeholder="운동 검색" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 10 }}>
            <Chip label="전체" active={group == null} onPress={() => setGroup(null)} />
            {MUSCLE_GROUPS.map((g) => (
              <Chip key={g.group} label={g.label} active={group === g.group} onPress={() => setGroup(g.group)} />
            ))}
          </View>
          {list.map((x) => (
            <View key={x.id} style={[s.row, { borderBottomWidth: 1, borderColor: c.border }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={x.name}
                onPress={() => {
                  props.onPick(x.id);
                  close();
                }}
                style={{ flex: 1, minWidth: 0, minHeight: 48, justifyContent: 'center' }}
              >
                <Text style={s.text}>{x.name}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={x.custom ? `${x.name} 편집` : `${x.name} 설정`}
                onPress={() => {
                  setPicked(x.muscles);
                  setMode(modeOf(x));
                  setNewName(x.name);
                  setEditing(x);
                }}
                style={({ pressed }) => [
                  s.row,
                  { gap: 6, minHeight: 48, paddingLeft: 12, flexShrink: 1, justifyContent: 'flex-end' },
                  pressed && { opacity: 0.5 },
                ]}
              >
                <Text style={[s.sub, { flexShrink: 1, textAlign: 'right' }]}>{[musclesText(x.muscles), ...modeTags(modeOf(x))].join(' · ')}</Text>
                <Icon name="create-outline" size={16} color={c.faint} />
              </Pressable>
            </View>
          ))}
          {list.length === 0 && <Text style={[s.sub, { paddingVertical: 12 }]}>일치하는 운동이 없습니다.</Text>}
          <Button
            label="새 운동 추가"
            kind="secondary"
            style={{ marginTop: 14 }}
            onPress={() => {
              setNewName(query.trim());
              setPicked(['other']);
              setMode(DEFAULT_MODE);
              setAdding(true);
            }}
          />
        </View>
      )}
    </Sheet>
  );
}
