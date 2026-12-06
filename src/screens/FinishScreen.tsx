import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, Label, Num, Scale, SectionTitle, Stat, TextField, Title, s } from '../components/ui';
import { newE1rmPRs, sessionSetCount, sessionVolume } from '../lib/calc';
import { sessionDurationSec } from '../lib/duration';
import { fmtDuration, fmtInt, fmtNum } from '../lib/format';
import { useStore } from '../store';
import { c } from '../theme';

const ONE_TO_TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export function FinishScreen(props: { onSaved: (id: string) => void; onBack: () => void }) {
  const { active, finishSession, settings, sessions, exerciseName, exerciseById } = useStore();
  const [sessionRpe, setSessionRpe] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [now] = useState(Date.now());
  if (!active) return null;

  const unchecked = active.exercises.reduce((n, x) => n + x.sets.filter((v) => !v.done).length, 0);
  // 지난 기록이 있는 운동에서 e1RM 최고 기록을 넘긴 것만 보여 준다
  // 맨몸 운동의 무게는 더한 무게뿐이라 1RM을 추정하지 않는다
  const prs = newE1rmPRs(active, sessions).filter((p) => p.previous != null && !exerciseById(p.exerciseId)?.bodyweight);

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
          const id = finishSession({ sessionRpe, note: note.trim() });
          if (id) props.onSaved(id);
        }}
      />
      <Button label="운동으로 돌아가기" kind="ghost" onPress={props.onBack} style={{ marginTop: 6 }} />
    </ScrollView>
  );
}
