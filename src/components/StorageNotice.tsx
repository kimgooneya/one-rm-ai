import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { DamagedPart } from '../lib/storage';
import { useStore } from '../store';
import { c, themed } from '../theme';
import { Button, Num, Title, s } from './ui';

const PART_NAMES: Record<DamagedPart, string> = {
  settings: '설정',
  customExercises: '추가한 운동',
  programs: '프로그램',
  active: '진행 중이던 운동',
};

/** 기록을 불러오지 못했을 때 앱 대신 나오는 화면 */
export function LoadFailed() {
  const { reload } = useStore();
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 16, paddingBottom: 32 }}>
      <Title style={{ marginTop: 24 }}>기록을 불러오지 못했습니다</Title>
      <View style={s.headRule} />
      <Text style={[s.text, { marginTop: 16, lineHeight: 22 }]}>
        저장된 기록을 덮어쓰지 않도록 앱을 멈춰 두었습니다. 다시 시도해도 같으면 앱을 완전히 종료한 뒤 다시 열어 주세요.
      </Text>
      <Text style={[s.sub, { marginTop: 10, lineHeight: 19 }]}>앱을 삭제하면 기기에 있는 기록도 지워집니다.</Text>
      <View style={{ flex: 1, minHeight: 28 }} />
      <Button label="다시 시도" large onPress={reload} />
    </ScrollView>
  );
}

/** 저장하지 못했거나 읽지 못한 것이 있을 때 화면 맨 위에 나오는 알림 */
export function StorageNotice() {
  const { ready, saveFailed, retrySave, lost, dismissLost } = useStore();
  if (!ready) return null;
  return (
    <>
      {saveFailed && (
        <View style={st.bar} accessibilityRole="alert">
          <View style={st.body}>
            <Text style={[st.title, { color: c.heat }]}>저장하지 못했습니다</Text>
            <Text style={s.sub}>방금 바꾼 내용이 기기에 저장되지 않았습니다. 저장될 때까지 앱을 종료하지 마세요.</Text>
          </View>
          <Button label="다시 저장" kind="secondary" onPress={retrySave} />
        </View>
      )}
      {lost && (
        <View style={st.bar} accessibilityRole="alert">
          <View style={st.body}>
            {lost.sessions > 0 && (
              <>
                <Text style={st.title}>
                  운동 기록 <Num style={{ fontSize: 18 }}>{lost.sessions}</Num>개를 읽지 못했습니다
                </Text>
                <Text style={s.sub}>목록과 통계에는 나오지 않습니다. 저장된 값은 지우지 않았습니다.</Text>
              </>
            )}
            {lost.parts.length > 0 && (
              <>
                <Text style={st.title}>읽지 못한 항목: {lost.parts.map((p) => PART_NAMES[p]).join(', ')}</Text>
                <Text style={s.sub}>읽을 수 있는 내용만으로 시작했습니다. 원래 값은 따로 보관합니다.</Text>
              </>
            )}
          </View>
          <Button label="확인" kind="secondary" onPress={dismissLost} />
        </View>
      )}
    </>
  );
}

const st = themed(() => ({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: c.card },
  body: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: c.text, fontSize: 15, fontWeight: '800' },
}));
