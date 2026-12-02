import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, Card, Label, Scale, TextField, Title, s } from '../components/ui';
import { sessionSetCount, sessionVolume } from '../lib/calc';
import { fmtDuration, fmtNum } from '../lib/format';
import { useStore } from '../store';
import { c } from '../theme';

const ONE_TO_TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export function FinishScreen(props: { onSaved: (id: string) => void; onBack: () => void }) {
  const { active, finishSession, settings } = useStore();
  const [sessionRpe, setSessionRpe] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [now] = useState(Date.now());
  if (!active) return null;

  const unchecked = active.exercises.reduce((n, x) => n + x.sets.filter((v) => !v.done).length, 0);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <Title>운동 후 기록</Title>

      <Card style={{ marginTop: 16 }}>
        <View style={s.row}>
          {[
            ['운동 시간', fmtDuration((now - active.startedAt) / 1000)],
            ['세트', String(sessionSetCount(active))],
            ['볼륨', `${fmtNum(sessionVolume(active), 0)}${settings.unit}`],
          ].map(([k, v]) => (
            <View key={k} style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontSize: 20, fontWeight: '800' }}>{v}</Text>
              <Text style={s.sub}>{k}</Text>
            </View>
          ))}
        </View>
        {unchecked > 0 && (
          <Text style={[s.sub, { color: c.warn, marginTop: 10 }]}>
            완료 표시하지 않은 세트 {unchecked}개는 저장되지 않습니다.
          </Text>
        )}
      </Card>

      <Card style={{ marginTop: 12, gap: 18 }}>
        <View>
          <Label>세션 RPE — 오늘 운동 전체가 얼마나 힘들었나요? (1 매우 쉬움 – 10 한계)</Label>
          <Scale label="세션 RPE" values={ONE_TO_TEN} value={sessionRpe} onChange={setSessionRpe} />
        </View>
        <View>
          <Label>메모</Label>
          <TextField label="세션 메모" multiline value={note} onChange={setNote} placeholder="오늘 운동에 대한 메모" />
        </View>
      </Card>

      <Button
        label="저장하고 종료"
        style={{ marginTop: 20 }}
        onPress={() => {
          const id = finishSession({ sessionRpe, note: note.trim() });
          if (id) props.onSaved(id);
        }}
      />
      <Button label="운동으로 돌아가기" kind="ghost" onPress={props.onBack} style={{ marginTop: 6 }} />
    </ScrollView>
  );
}
