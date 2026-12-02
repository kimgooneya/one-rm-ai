import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, Card, Title, s, useNow } from '../components/ui';
import { sessionSetCount, sessionVolume, weekStart } from '../lib/calc';
import { fmtDate, fmtDuration, fmtNum } from '../lib/format';
import { useStore } from '../store';
import { c } from '../theme';
import type { Session } from '../types';

export function SessionRow({ session, onPress }: { session: Session; onPress: () => void }) {
  const { exerciseName, settings } = useStore();
  const names = [...new Set(session.exercises.map((x) => exerciseName(x.exerciseId)))];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${fmtDate(session.startedAt)} 기록 보기`}>
      <Card style={{ marginBottom: 10 }}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={[s.text, { fontWeight: '700' }]}>{fmtDate(session.startedAt)}</Text>
          <Text style={s.sub}>
            {sessionSetCount(session)}세트 · {fmtNum(sessionVolume(session), 0)}
            {settings.unit}
          </Text>
        </View>
        <Text style={[s.sub, { marginTop: 4 }]} numberOfLines={2}>
          {names.length ? names.join(', ') : '기록된 운동 없음'}
        </Text>
      </Card>
    </Pressable>
  );
}

export function HomeScreen(props: { onStart: () => void; onResume: () => void; onOpenSession: (id: string) => void }) {
  const { active, sessions, settings } = useStore();
  const now = useNow(active ? 1000 : 60000);
  const from = weekStart(now);
  const thisWeek = sessions.filter((x) => x.startedAt >= from);
  const weekVolume = thisWeek.reduce((sum, x) => sum + sessionVolume(x), 0);
  const weekSets = thisWeek.reduce((sum, x) => sum + sessionSetCount(x), 0);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Title>1RM 일지</Title>
      <Text style={[s.sub, { marginTop: 2, marginBottom: 16 }]}>{fmtDate(now)}</Text>

      {active ? (
        <Card style={{ borderColor: c.accent, marginBottom: 16 }}>
          <Text style={[s.text, { fontWeight: '700' }]}>진행 중인 운동</Text>
          <Text style={[s.sub, { marginTop: 4, marginBottom: 12 }]}>
            경과 {fmtDuration((now - active.startedAt) / 1000)} · 운동 {active.exercises.length}개
          </Text>
          <Button label="이어서 기록" onPress={props.onResume} />
        </Card>
      ) : (
        <Button label="운동 시작" onPress={props.onStart} style={{ marginBottom: 16 }} />
      )}

      <Card style={{ marginBottom: 20 }}>
        <Text style={s.sub}>이번 주</Text>
        <View style={[s.row, { marginTop: 8 }]}>
          {[
            ['운동 횟수', `${thisWeek.length}회`],
            ['세트', `${weekSets}`],
            ['볼륨', `${fmtNum(weekVolume, 0)}${settings.unit}`],
          ].map(([k, v]) => (
            <View key={k} style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontSize: 20, fontWeight: '800' }}>{v}</Text>
              <Text style={s.sub}>{k}</Text>
            </View>
          ))}
        </View>
      </Card>

      <Text style={[s.text, { fontWeight: '700', marginBottom: 10 }]}>최근 기록</Text>
      {sessions.length === 0 ? (
        <Text style={s.sub}>아직 기록이 없습니다. 운동을 시작해 첫 기록을 남겨 보세요.</Text>
      ) : (
        sessions.slice(0, 3).map((x) => <SessionRow key={x.id} session={x} onPress={() => props.onOpenSession(x.id)} />)
      )}
    </ScrollView>
  );
}
