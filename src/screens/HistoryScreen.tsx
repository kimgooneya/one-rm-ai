import React from 'react';
import { FlatList, Text } from 'react-native';
import { Title, s } from '../components/ui';
import { useStore } from '../store';
import { SessionRow } from './HomeScreen';

export function HistoryScreen(props: { onOpenSession: (id: string) => void }) {
  const { sessions } = useStore();
  return (
    <FlatList
      data={sessions}
      keyExtractor={(x) => x.id}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      ListHeaderComponent={<Title style={{ marginBottom: 16 }}>기록</Title>}
      ListEmptyComponent={<Text style={s.sub}>아직 저장된 운동 기록이 없습니다.</Text>}
      renderItem={({ item }) => <SessionRow session={item} onPress={() => props.onOpenSession(item.id)} />}
    />
  );
}
