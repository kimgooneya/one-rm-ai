import React from 'react';
import { FlatList, Text, View } from 'react-native';
import { SectionTitle, Title, s } from '../components/ui';
import { useStore } from '../store';
import { SessionRow } from './HomeScreen';

const monthOf = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
};

export function HistoryScreen(props: { onOpenSession: (id: string) => void }) {
  const { sessions } = useStore();
  return (
    <FlatList
      data={sessions}
      keyExtractor={(x) => x.id}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      ListHeaderComponent={<Title>기록</Title>}
      ListEmptyComponent={<Text style={[s.sub, { marginTop: 16 }]}>아직 저장된 운동 기록이 없습니다.</Text>}
      renderItem={({ item, index }) => {
        const month = monthOf(item.startedAt);
        const first = index === 0 || monthOf(sessions[index - 1].startedAt) !== month;
        return (
          <View>
            {first && (
              <SectionTitle
                right={`${sessions.filter((x) => monthOf(x.startedAt) === month).length}회`}
                style={{ marginTop: index === 0 ? 20 : 32, marginBottom: 0 }}
              >
                {month}
              </SectionTitle>
            )}
            <SessionRow session={item} onPress={() => props.onOpenSession(item.id)} />
          </View>
        );
      }}
    />
  );
}
