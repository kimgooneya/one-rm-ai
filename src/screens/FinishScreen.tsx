import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, Chip, Label, Num, Scale, SectionTitle, Stat, TextField, Title, s } from '../components/ui';
import { newE1rmPRs, sessionSetCount, sessionVolume } from '../lib/calc';
import { sessionDurationSec } from '../lib/duration';
import { fmtDuration, fmtInt, fmtNum } from '../lib/format';
import { programChanges, sessionProgramIds } from '../lib/program';
import { useStore } from '../store';
import { c } from '../theme';

const ONE_TO_TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export function FinishScreen(props: { onSaved: (id: string) => void; onBack: () => void }) {
  const { active, finishSession, settings, sessions, exerciseName, exerciseById, programs } = useStore();
  // 오늘 바뀐 구성을 반영하기로 한 프로그램
  const [accepted, setAccepted] = useState<string[]>([]);
  const [sessionRpe, setSessionRpe] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [now] = useState(Date.now());
  if (!active) return null;

  const unchecked = active.exercises.reduce((n, x) => n + x.sets.filter((v) => !v.done).length, 0);
  // 지난 기록이 있는 운동에서 e1RM 최고 기록을 넘긴 것만 보여 준다
  // 맨몸 운동의 무게는 더한 무게뿐이라 1RM을 추정하지 않는다
  const prs = newE1rmPRs(active, sessions).filter((p) => p.previous != null && !exerciseById(p.exerciseId)?.bodyweight);
  // 프로그램으로 시작한 운동의 구성이 프로그램과 달라졌으면 프로그램에 반영할지 묻는다
  const changes = sessionProgramIds(active)
    .map((id) => programs.find((r) => r.id === id))
    .map((r) => r && programChanges(r, active, exerciseName))
    .filter((x): x is NonNullable<typeof x> => !!x);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <Title style={{ marginBottom: 20 }}>운동 후 기록</Title>

      <View style={s.row}>
        <Stat value={fmtDuration(sessionDurationSec(active, now))} label="운동 시간" />
        <Stat value={String(sessionSetCount(active))} label="세트" style={{ flex: 0.7 }} />
        <Stat value={fmtInt(sessionVolume(active))} unit={settings.unit} label="볼륨" style={{ flex: 1.3 }} />
      </View>
      {unchecked > 0 && (
        <Text style={[s.sub, { color: c.warn, marginTop: 12 }]}>
          완료 표시하지 않은 세트 {unchecked}개는 저장되지 않습니다.
        </Text>
      )}

      {prs.length > 0 && (
        <View>
          <SectionTitle right={`${prs.length}개`}>e1RM 신기록</SectionTitle>
          {prs.map((p) => (
            <View key={p.exerciseId} style={[s.row, { justifyContent: 'space-between', paddingVertical: 4 }]}>
              <Text style={[s.text, { fontWeight: '700' }]}>{exerciseName(p.exerciseId)}</Text>
              <Text style={s.sub}>
                <Num style={{ fontSize: 26 }}>{fmtNum(p.e1rm)}</Num> {settings.unit}
                {'  '}
                <Num style={{ fontSize: 20, color: c.heat }}>+{fmtNum(p.e1rm - p.previous!)}</Num>
              </Text>
            </View>
          ))}
        </View>
      )}

      {changes.length > 0 && (
        <View>
          <SectionTitle>프로그램과 달라진 점</SectionTitle>
          {changes.map(({ program, notes }) => {
            const on = accepted.includes(program.id);
            return (
              <View key={program.id} style={[s.row, { gap: 10, paddingVertical: 6 }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[s.text, { fontWeight: '700' }]}>{program.name}</Text>
                  <Text style={[s.sub, { marginTop: 2 }]}>{notes.join(', ')}</Text>
                </View>
                <Chip
                  label={on ? '프로그램에 반영함' : '프로그램에 반영'}
                  active={on}
                  onPress={() => setAccepted(on ? accepted.filter((id) => id !== program.id) : [...accepted, program.id])}
                />
              </View>
            );
          })}
          <Text style={[s.hint, { marginTop: 6 }]}>반영하지 않으면 오늘만의 변경으로 남고, 다음에는 원래 프로그램대로 나옵니다.</Text>
        </View>
      )}

      <SectionTitle>세션 RPE</SectionTitle>
      <Label>오늘 운동 전체가 얼마나 힘들었나요?</Label>
      <Scale
        label="세션 RPE"
        values={ONE_TO_TEN}
        columns={5}
        value={sessionRpe}
        onChange={setSessionRpe}
        ends={['1 매우 쉬움', '10 한계']}
      />

      <SectionTitle>메모</SectionTitle>
      <TextField label="세션 메모" multiline value={note} onChange={setNote} placeholder="오늘 운동에 대한 메모" />

      <Button
        label="저장하고 종료"
        large
        style={{ marginTop: 28 }}
        onPress={() => {
          const updates = changes.filter((x) => accepted.includes(x.program.id)).map((x) => x.program);
          const id = finishSession({ sessionRpe, note: note.trim() }, updates);
          if (id) props.onSaved(id);
        }}
      />
      <Button label="운동으로 돌아가기" kind="ghost" onPress={props.onBack} style={{ marginTop: 6 }} />
    </ScrollView>
  );
}
