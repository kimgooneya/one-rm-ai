import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, IconButton, Label, NumInput, Scale, Title, s } from '../components/ui';
import { useStore } from '../store';
import { c } from '../theme';
import type { PreCheck } from '../types';

const ONE_TO_FIVE = [1, 2, 3, 4, 5];

export function CheckInScreen(props: { onStarted: () => void; onCancel: () => void }) {
  const { sessions, settings, startSession } = useStore();
  const lastWeight = sessions.find((x) => x.pre.bodyWeight != null)?.pre.bodyWeight ?? null;
  const [pre, setPre] = useState<PreCheck>({
    sleepHours: null,
    fatigue: null,
    soreness: null,
    stress: null,
    bodyWeight: lastWeight,
  });
  const set = (patch: Partial<PreCheck>) => setPre((p) => ({ ...p, ...patch }));

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <IconButton name="close" label="취소" onPress={props.onCancel} color={c.text} size={26} style={{ marginLeft: -8 }} />
      <Title>운동 전 컨디션</Title>
      <Text style={[s.sub, { marginTop: 4, marginBottom: 24 }]}>비워 둔 항목은 기록하지 않습니다.</Text>

      <View style={{ gap: 22 }}>
        <View style={[s.row, { gap: 12 }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Label>수면 시간 (시간)</Label>
            <NumInput label="수면 시간" value={pre.sleepHours} onChange={(v) => set({ sleepHours: v })} placeholder="7.5" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Label>체중 ({settings.unit})</Label>
            <NumInput label="체중" value={pre.bodyWeight} onChange={(v) => set({ bodyWeight: v })} placeholder="-" />
          </View>
        </View>
        <View>
          <Label>피로도</Label>
          <Scale label="피로도" values={ONE_TO_FIVE} value={pre.fatigue} onChange={(v) => set({ fatigue: v })} ends={['가뿐함', '매우 피곤']} />
        </View>
        <View>
          <Label>근육통</Label>
          <Scale label="근육통" values={ONE_TO_FIVE} value={pre.soreness} onChange={(v) => set({ soreness: v })} ends={['없음', '심함']} />
        </View>
        <View>
          <Label>스트레스</Label>
          <Scale label="스트레스" values={ONE_TO_FIVE} value={pre.stress} onChange={(v) => set({ stress: v })} ends={['낮음', '높음']} />
        </View>
      </View>

      <Button
        label="운동 시작"
        large
        style={{ marginTop: 28 }}
        onPress={() => {
          startSession(pre);
          props.onStarted();
        }}
      />
    </ScrollView>
  );
}
