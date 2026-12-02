import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { MUSCLE_LABEL, MUSCLE_ORDER } from '../data/exercises';
import { useStore } from '../store';
import { c } from '../theme';
import type { MuscleGroup } from '../types';
import { Button, Chip, Label, Sheet, TextField, s } from './ui';

export function ExercisePicker(props: { visible: boolean; onClose: () => void; onPick: (exerciseId: string) => void }) {
  const { exercises, addCustomExercise } = useStore();
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newMuscle, setNewMuscle] = useState<MuscleGroup>('other');

  const q = query.trim().toLowerCase();
  const list = exercises.filter((x) => (!muscle || x.muscle === muscle) && (!q || x.name.toLowerCase().includes(q)));

  const close = () => {
    setQuery('');
    setAdding(false);
    setNewName('');
    props.onClose();
  };

  return (
    <Sheet visible={props.visible} onClose={close} title={adding ? '새 운동 추가' : '운동 선택'}>
      {adding ? (
        <View style={{ gap: 12 }}>
          <View>
            <Label>운동 이름</Label>
            <TextField label="운동 이름" value={newName} onChange={setNewName} placeholder="예: 케이블 크런치" />
          </View>
          <View>
            <Label>주 부위</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {MUSCLE_ORDER.map((m) => (
                <Chip key={m} label={MUSCLE_LABEL[m]} active={newMuscle === m} onPress={() => setNewMuscle(m)} />
              ))}
            </View>
          </View>
          <Button
            label="추가하고 선택"
            disabled={!newName.trim()}
            onPress={() => {
              const ex = addCustomExercise(newName, newMuscle);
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
            <Chip label="전체" active={muscle == null} onPress={() => setMuscle(null)} />
            {MUSCLE_ORDER.map((m) => (
              <Chip key={m} label={MUSCLE_LABEL[m]} active={muscle === m} onPress={() => setMuscle(m)} />
            ))}
          </View>
          {list.map((x) => (
            <Pressable
              key={x.id}
              accessibilityRole="button"
              accessibilityLabel={x.name}
              onPress={() => {
                props.onPick(x.id);
                close();
              }}
              style={{ paddingVertical: 13, borderBottomWidth: 1, borderColor: c.border }}
            >
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={s.text}>{x.name}</Text>
                <Text style={s.sub}>{MUSCLE_LABEL[x.muscle]}</Text>
              </View>
            </Pressable>
          ))}
          {list.length === 0 && <Text style={[s.sub, { paddingVertical: 12 }]}>일치하는 운동이 없습니다.</Text>}
          <Button
            label="새 운동 추가"
            kind="secondary"
            style={{ marginTop: 14 }}
            onPress={() => {
              setNewName(query.trim());
              setNewMuscle(muscle ?? 'other');
              setAdding(true);
            }}
          />
        </View>
      )}
    </Sheet>
  );
}
