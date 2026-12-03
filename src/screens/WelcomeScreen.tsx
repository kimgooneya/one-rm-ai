import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, Chip, Label, Num, SectionTitle, UnitInput, s } from '../components/ui';
import { dateKeyOf } from '../lib/profile';
import { useStore } from '../store';
import type { Unit } from '../types';

/** 앱을 처음 열었을 때 한 번 나오는 화면. 프로필을 정하고 시작한다 */
export function WelcomeScreen() {
  const { settings, setSettings } = useStore();
  const [unit, setUnit] = useState<Unit>(settings.unit);
  const [height, setHeight] = useState<number | null>(null);
  const [bodyWeight, setBodyWeight] = useState<number | null>(null);

  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <Num bold style={{ fontSize: 64, lineHeight: 66, marginTop: 24 }}>
        1RM
      </Num>
      <View style={[s.headRule, { marginTop: 6 }]} />
      <Text style={[s.sub, { marginTop: 12 }]}>세트마다 무게, 횟수, RPE를 적는 운동 일지입니다. 기록은 이 기기에만 저장됩니다.</Text>

      <SectionTitle>프로필</SectionTitle>
      <View style={{ gap: 22 }}>
        <View>
          <Label>무게 단위</Label>
          <View style={[s.row, { gap: 8 }]}>
            {(['kg', 'lb'] as const).map((u) => (
              <Chip key={u} label={u} active={unit === u} onPress={() => setUnit(u)} />
            ))}
          </View>
        </View>
        <View>
          <Label>키</Label>
          <UnitInput label="키" unit="cm" value={height} onChange={setHeight} placeholder="-" />
        </View>
        <View>
          <Label>체중</Label>
          <UnitInput label="체중" unit={unit} value={bodyWeight} onChange={setBodyWeight} placeholder="-" />
          <Text style={[s.hint, { marginTop: 10 }]}>
            비워 둬도 됩니다. 설정의 프로필에서 고치고, 체중과 골격근량을 날짜별로 적을 수 있습니다.
          </Text>
        </View>
      </View>

      <View style={{ flex: 1, minHeight: 28 }} />
      <Button label="시작하기" large onPress={() =>
          setSettings({
            ...settings,
            unit,
            height,
            bodyLog: bodyWeight != null ? [{ date: dateKeyOf(Date.now()), weight: bodyWeight, muscle: null }] : [],
            onboarded: true,
          })
        }
      />
    </ScrollView>
  );
}
