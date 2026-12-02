import React, { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { IconButton, Num, SectionTitle, Title, s, useNow } from '../components/ui';
import { dayKey, monthWeeks, sessionsByDay, ymdKey } from '../lib/calc';
import { fmtDate } from '../lib/format';
import { useStore } from '../store';
import { c, r } from '../theme';
import { SessionRow } from './HomeScreen';

const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

/** 달력이 보여 주는 달(month는 0부터)과 고른 날. 기록 상세를 보고 돌아와도 유지되도록 App이 들고 있는다 */
export interface HistoryView {
  year: number;
  month: number;
  /** calc.dayKey 형식. 고른 날이 없으면 그 달의 기록을 모두 보여 준다 */
  picked: string | null;
}

const monthIndex = (year: number, month: number) => year * 12 + month;

export function HistoryScreen(props: {
  view: HistoryView | null;
  onViewChange: (view: HistoryView) => void;
  onOpenSession: (id: string) => void;
}) {
  const { sessions } = useStore();
  const now = useNow(60000);
  const today = new Date(now);
  const todayKey = dayKey(now);
  const { year, month } = props.view ?? { year: today.getFullYear(), month: today.getMonth() };

  const byDay = useMemo(() => sessionsByDay(sessions), [sessions]);
  const weeks = useMemo(() => monthWeeks(year, month), [year, month]);
  // 고른 날의 기록이 지워졌으면 고르지 않은 것으로 본다
  const picked = props.view?.picked && byDay.has(props.view.picked) ? props.view.picked : null;

  const inMonth = sessions.filter((x) => {
    const d = new Date(x.startedAt);
    return d.getFullYear() === year && d.getMonth() === month;
  });
  const shown = picked ? (byDay.get(picked) ?? []) : inMonth;

  // 첫 기록이 있는 달부터 이번 달까지만 넘긴다
  const current = monthIndex(year, month);
  const last = monthIndex(today.getFullYear(), today.getMonth());
  const oldest = sessions.reduce((min, x) => Math.min(min, x.startedAt), now);
  const first = Math.min(last, monthIndex(new Date(oldest).getFullYear(), new Date(oldest).getMonth()));
  const move = (by: number) => {
    const d = new Date(year, month + by, 1);
    props.onViewChange({ year: d.getFullYear(), month: d.getMonth(), picked: null });
  };

  const header = (
    <View>
      <Title>기록</Title>
      <View style={[s.row, { marginTop: 16 }]}>
        <Text style={st.month} accessibilityRole="header">
          <Num bold style={st.monthNum}>
            {year}
          </Num>
          년{' '}
          <Num bold style={st.monthNum}>
            {month + 1}
          </Num>
          월
        </Text>
        <IconButton name="chevron-back" label="이전 달" color={c.text} disabled={current <= first} onPress={() => move(-1)} />
        <IconButton name="chevron-forward" label="다음 달" color={c.text} disabled={current >= last} onPress={() => move(1)} />
      </View>

      <View style={[st.week, { marginTop: 8 }]}>
        {WEEKDAYS.map((d) => (
          <Text key={d} style={[s.hint, st.weekday]}>
            {d}
          </Text>
        ))}
      </View>
      {weeks.map((week, w) => (
        <View key={w} style={st.week}>
          {week.map((day, i) => {
            if (day == null) return <View key={i} style={st.slot} />;
            const key = ymdKey(year, month, day);
            const isToday = key === todayKey;
            if (!byDay.has(key)) {
              return (
                <View key={i} style={st.slot}>
                  <View style={[st.cell, isToday && st.today]}>
                    <Num style={[st.dayNum, isToday && { color: c.text }]}>{day}</Num>
                  </View>
                  <View style={st.pickRule} />
                </View>
              );
            }
            // 운동한 날은 홈의 "이번 주"와 같이 초크로 칠한다. 고른 날은 탭 바처럼 초크 줄로 표시한다
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={`${month + 1}월 ${day}일 운동한 날`}
                accessibilityState={{ selected: key === picked }}
                onPress={() => props.onViewChange({ year, month, picked: key === picked ? null : key })}
                style={({ pressed }) => [st.slot, pressed && { opacity: 0.6 }]}
              >
                <View style={[st.cell, { backgroundColor: c.text }]}>
                  <Num bold style={[st.dayNum, { color: c.ink }]}>
                    {day}
                  </Num>
                </View>
                <View style={[st.pickRule, key === picked && { backgroundColor: c.text }]} />
              </Pressable>
            );
          })}
        </View>
      ))}

      <SectionTitle right={`${shown.length}회`} style={{ marginTop: 20, marginBottom: 0 }}>
        {picked ? fmtDate(shown[0].startedAt) : '이 달의 기록'}
      </SectionTitle>
    </View>
  );

  return (
    <FlatList
      data={shown}
      keyExtractor={(x) => x.id}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      ListHeaderComponent={header}
      ListEmptyComponent={
        <Text style={[s.sub, { marginTop: 14 }]}>
          {sessions.length === 0 ? '아직 저장된 운동 기록이 없습니다.' : '이 달에는 운동 기록이 없습니다.'}
        </Text>
      }
      renderItem={({ item }) => <SessionRow session={item} onPress={() => props.onOpenSession(item.id)} />}
    />
  );
}

const st = StyleSheet.create({
  month: { flex: 1, color: c.text, fontSize: 17, fontWeight: '800' },
  monthNum: { fontSize: 28, lineHeight: 30 },
  week: { flexDirection: 'row', gap: 4 },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: 6 },
  /** 날짜 한 칸과 그 아래 고른 날 표시 줄. 누르는 높이 44를 채운다 */
  slot: { flex: 1, minWidth: 0, height: 46, gap: 3 },
  cell: { height: 38, borderRadius: r.sm, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 1.5, borderColor: c.text },
  dayNum: { fontSize: 20, color: c.faint },
  pickRule: { height: 2 },
});
