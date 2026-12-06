import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, Icon, Num, Title, s } from '../components/ui';
import { programSetCount } from '../lib/program';
import { useStore } from '../store';
import { c, themed } from '../theme';

/** 프로그램(운동 묶음) 목록. 줄을 누르면 편집 화면이 열린다 */
export function ProgramsScreen(props: { onOpenProgram: (id: string | null) => void }) {
  const { programs, exerciseName } = useStore();

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Title>프로그램</Title>
      <Text style={[s.sub, { marginTop: 4, marginBottom: 16, lineHeight: 20 }]}>
        {programs.length
          ? '운동 전 화면에서 고르면 오늘 계획으로 들어옵니다.'
          : '아직 프로그램이 없습니다. 새로 만들거나, 기록 상세에서 지난 운동을 프로그램으로 저장하세요.'}
      </Text>
      <View style={programs.length > 0 && st.list}>
        {programs.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={`${p.name} 프로그램 수정`}
            onPress={() => props.onOpenProgram(p.id)}
            style={({ pressed }) => [st.row, pressed && { opacity: 0.6 }]}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.name} numberOfLines={1}>
                {p.name}
              </Text>
              <Text style={[s.hint, { marginTop: 2 }]} numberOfLines={1}>
                {p.items.map((x) => exerciseName(x.exerciseId)).join(', ')}
              </Text>
            </View>
            <Text style={s.hint}>
              <Num style={st.count}>{programSetCount(p)}</Num>세트
            </Text>
            <Icon name="chevron-forward" size={16} color={c.faint} />
          </Pressable>
        ))}
      </View>
      <Button label="프로그램 추가" icon="add" kind="secondary" style={{ marginTop: 12 }} onPress={() => props.onOpenProgram(null)} />
    </ScrollView>
  );
}

const st = themed(() => ({
  list: { borderTopWidth: 2, borderColor: c.text },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 60,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: c.border,
  },
  name: { color: c.text, fontSize: 17, fontWeight: '800' },
  count: { fontSize: 18, color: c.text },
}));
