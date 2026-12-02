import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Card, Chip, Title, s, useNow } from '../components/ui';
import { MUSCLE_LABEL, MUSCLE_ORDER } from '../data/exercises';
import { EFFECTIVE_RPE, exerciseHistory, isE1rmDeclining, muscleStats, repPRs, weekStart } from '../lib/calc';
import { fmtNum, fmtShortDate } from '../lib/format';
import { useStore } from '../store';
import { c } from '../theme';

const WEEK = 7 * 86400_000;
const CHART_POINTS = 12;
const CHART_HEIGHT = 110;

export function StatsScreen() {
  const { sessions, exerciseById, exerciseName, settings } = useStore();
  const u = settings.unit;
  const now = useNow(60000);
  const from = weekStart(now);

  const thisWeek = useMemo(() => muscleStats(sessions, exerciseById, from, from + WEEK), [sessions, exerciseById, from]);
  const lastWeek = useMemo(() => muscleStats(sessions, exerciseById, from - WEEK, from), [sessions, exerciseById, from]);
  const muscles = MUSCLE_ORDER.filter((m) => thisWeek[m] || lastWeek[m]);

  // 기록이 있는 운동을 최근에 한 순서로
  const exerciseIds = useMemo(() => {
    const ids: string[] = [];
    for (const ses of sessions) for (const x of ses.exercises) if (!ids.includes(x.exerciseId)) ids.push(x.exerciseId);
    return ids;
  }, [sessions]);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = picked && exerciseIds.includes(picked) ? picked : (exerciseIds[0] ?? null);

  const history = useMemo(() => (selected ? exerciseHistory(sessions, selected) : []), [sessions, selected]);
  const prs = useMemo(() => (selected ? repPRs(sessions, selected) : []), [sessions, selected]);
  const withE1rm = history.filter((p) => p.e1rm != null);
  const best = withE1rm.reduce<number | null>((m, p) => (m == null || p.e1rm! > m ? p.e1rm : m), null);
  const latest = withE1rm[withE1rm.length - 1]?.e1rm ?? null;
  const chart = withE1rm.slice(-CHART_POINTS);
  const lo = Math.min(...chart.map((p) => p.e1rm!));
  const hi = Math.max(...chart.map((p) => p.e1rm!));
  const base = lo - Math.max((hi - lo) * 0.25, hi * 0.02);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Title style={{ marginBottom: 16 }}>통계</Title>

      <Card>
        <Text style={[s.text, { fontWeight: '700' }]}>부위별 주간 유효 세트</Text>
        <Text style={[s.sub, { marginTop: 2, marginBottom: 10 }]}>
          RPE {EFFECTIVE_RPE} 이상, 실패, AMRAP 세트만 셉니다. 워밍업은 제외합니다.
        </Text>
        {muscles.length === 0 ? (
          <Text style={s.sub}>이번 주와 지난주에 기록이 없습니다.</Text>
        ) : (
          <View>
            <View style={[s.row, { marginBottom: 4 }]}>
              <Text style={[s.sub, { flex: 2 }]}>부위</Text>
              <Text style={[s.sub, { flex: 1, textAlign: 'right' }]}>지난주</Text>
              <Text style={[s.sub, { flex: 1, textAlign: 'right' }]}>이번 주</Text>
              <Text style={[s.sub, { flex: 2, textAlign: 'right' }]}>이번 주 볼륨</Text>
            </View>
            {muscles.map((m) => (
              <View key={m} style={[s.row, { paddingVertical: 5, borderTopWidth: 1, borderColor: c.border }]}>
                <Text style={[s.text, { flex: 2 }]}>{MUSCLE_LABEL[m]}</Text>
                <Text style={[s.sub, { flex: 1, textAlign: 'right', fontSize: 15 }]}>{lastWeek[m]?.effectiveSets ?? 0}</Text>
                <Text style={[s.text, { flex: 1, textAlign: 'right', fontWeight: '700' }]}>
                  {thisWeek[m]?.effectiveSets ?? 0}
                </Text>
                <Text style={[s.sub, { flex: 2, textAlign: 'right', fontSize: 15 }]}>
                  {fmtNum(thisWeek[m]?.volume ?? 0, 0)}
                  {u}
                </Text>
              </View>
            ))}
          </View>
        )}
      </Card>

      <Text style={[s.text, { fontWeight: '700', marginTop: 22, marginBottom: 10 }]}>운동별 기록</Text>
      {exerciseIds.length === 0 ? (
        <Text style={s.sub}>운동을 기록하면 추정 1RM 추이와 횟수별 최고 기록이 여기에 표시됩니다.</Text>
      ) : (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 10 }}>
            {exerciseIds.map((id) => (
              <Chip key={id} label={exerciseName(id)} active={id === selected} onPress={() => setPicked(id)} />
            ))}
          </ScrollView>

          <Card>
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontSize: 22, fontWeight: '800' }}>
                  {best != null ? `${fmtNum(best)}${u}` : '-'}
                </Text>
                <Text style={s.sub}>최고 추정 1RM</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontSize: 22, fontWeight: '800' }}>
                  {latest != null ? `${fmtNum(latest)}${u}` : '-'}
                </Text>
                <Text style={s.sub}>최근 추정 1RM</Text>
              </View>
            </View>

            {isE1rmDeclining(history) && (
              <Text style={{ color: c.warn, fontSize: 13, marginTop: 10 }}>
                최근 3회 연속으로 추정 1RM이 떨어졌습니다. 피로가 쌓였는지 확인해 보세요.
              </Text>
            )}

            {chart.length >= 2 ? (
              <View style={{ marginTop: 16 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: CHART_HEIGHT, gap: 4 }}>
                  {chart.map((p) => (
                    <View key={p.sessionId} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
                      <Text style={{ color: c.sub, fontSize: 9 }} numberOfLines={1}>
                        {fmtNum(p.e1rm, 0)}
                      </Text>
                      <View
                        style={{
                          width: '100%',
                          height: Math.max(4, ((p.e1rm! - base) / (hi - base || 1)) * (CHART_HEIGHT - 16)),
                          backgroundColor: p.e1rm === best ? c.good : c.accent,
                          borderRadius: 3,
                        }}
                      />
                    </View>
                  ))}
                </View>
                <View style={{ flexDirection: 'row', gap: 4, marginTop: 4 }}>
                  {chart.map((p) => (
                    <Text key={p.sessionId} style={{ flex: 1, color: c.sub, fontSize: 9, textAlign: 'center' }} numberOfLines={1}>
                      {fmtShortDate(p.date)}
                    </Text>
                  ))}
                </View>
                <Text style={[s.sub, { marginTop: 6 }]}>세션별 추정 1RM (최근 {chart.length}회)</Text>
              </View>
            ) : (
              <Text style={[s.sub, { marginTop: 12 }]}>추이 그래프는 기록이 2회 이상 쌓이면 표시됩니다.</Text>
            )}
          </Card>

          <Card style={{ marginTop: 12 }}>
            <Text style={[s.text, { fontWeight: '700', marginBottom: 8 }]}>횟수별 최고 중량</Text>
            {prs.length === 0 ? (
              <Text style={s.sub}>12회 이하로 기록된 세트가 없습니다.</Text>
            ) : (
              prs.map((p) => (
                <View key={p.reps} style={[s.row, { paddingVertical: 5, borderTopWidth: 1, borderColor: c.border }]}>
                  <Text style={[s.text, { width: 56 }]}>{p.reps}RM</Text>
                  <Text style={[s.text, { flex: 1, fontWeight: '700' }]}>
                    {fmtNum(p.weight)}
                    {u}
                  </Text>
                  <Text style={s.sub}>{fmtShortDate(p.date)}</Text>
                </View>
              ))
            )}
          </Card>
        </View>
      )}
    </ScrollView>
  );
}
