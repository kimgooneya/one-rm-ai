import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Chip, Num, SectionTitle, Stat, Title, s, useNow } from '../components/ui';
import { MUSCLE_LABEL, MUSCLE_ORDER } from '../data/exercises';
import { EFFECTIVE_RPE, exerciseHistory, isE1rmDeclining, muscleStats, repPRs, weekStart } from '../lib/calc';
import { fmtInt, fmtNum, fmtShortDate } from '../lib/format';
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
  const maxSets = Math.max(1, ...muscles.map((m) => Math.max(thisWeek[m]?.effectiveSets ?? 0, lastWeek[m]?.effectiveSets ?? 0)));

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
      <Title>통계</Title>

      <SectionTitle>부위별 주간 유효 세트</SectionTitle>
      <Text style={[s.sub, { marginBottom: 14 }]}>
        RPE {EFFECTIVE_RPE} 이상, 실패, AMRAP 세트만 셉니다. 워밍업은 제외합니다.
      </Text>
      {muscles.length === 0 ? (
        <Text style={s.sub}>이번 주와 지난주에 기록이 없습니다.</Text>
      ) : (
        <View style={{ gap: 14 }}>
          {muscles.map((m) => {
            const cur = thisWeek[m]?.effectiveSets ?? 0;
            const prev = lastWeek[m]?.effectiveSets ?? 0;
            return (
              <View key={m}>
                <View style={[s.row, { justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }]}>
                  <Text style={[s.text, { fontWeight: '700' }]}>{MUSCLE_LABEL[m]}</Text>
                  <Text style={s.hint}>
                    <Num style={{ fontSize: 22 }}>{cur}</Num> 세트{'   '}지난주 {prev} · {fmtInt(thisWeek[m]?.volume ?? 0)}
                    {u}
                  </Text>
                </View>
                {/* 뒤쪽 옅은 막대가 지난주, 앞쪽 초크색 막대가 이번 주 */}
                <View style={{ height: 6, backgroundColor: c.card }}>
                  <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${(prev / maxSets) * 100}%`, backgroundColor: c.border }} />
                  <View style={{ height: 6, width: `${(cur / maxSets) * 100}%`, backgroundColor: c.text }} />
                </View>
              </View>
            );
          })}
        </View>
      )}

      <SectionTitle>운동별 기록</SectionTitle>
      {exerciseIds.length === 0 ? (
        <Text style={s.sub}>운동을 기록하면 추정 1RM 추이와 횟수별 최고 기록이 여기에 표시됩니다.</Text>
      ) : (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 18 }}>
            {exerciseIds.map((id) => (
              <Chip key={id} label={exerciseName(id)} active={id === selected} onPress={() => setPicked(id)} />
            ))}
          </ScrollView>

          <View style={s.row}>
            <Stat value={best != null ? fmtNum(best) : '-'} unit={u} label="최고 추정 1RM" color={c.heat} />
            <Stat value={latest != null ? fmtNum(latest) : '-'} unit={u} label="최근 추정 1RM" />
          </View>

          {isE1rmDeclining(history) && (
            <Text style={{ color: c.warn, fontSize: 13, marginTop: 10 }}>
              최근 3회 연속으로 추정 1RM이 떨어졌습니다. 피로가 쌓였는지 확인해 보세요.
            </Text>
          )}

          {chart.length >= 2 ? (
            <View style={{ marginTop: 18 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: CHART_HEIGHT, gap: 4 }}>
                {chart.map((p) => (
                  <View key={p.sessionId} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
                    <Num style={{ color: p.e1rm === best ? c.heat : c.sub, fontSize: 14 }}>{fmtNum(p.e1rm, 0)}</Num>
                    {/* 최고 기록만 달아오른 색, 나머지는 초크색 농도로 구분한다 */}
                    <View
                      style={{
                        width: '100%',
                        height: Math.max(4, ((p.e1rm! - base) / (hi - base || 1)) * (CHART_HEIGHT - 20)),
                        backgroundColor: p.e1rm === best ? c.heat : p === chart[chart.length - 1] ? c.text : c.faint,
                      }}
                    />
                  </View>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 4, marginTop: 4, borderTopWidth: 1, borderColor: c.border, paddingTop: 4 }}>
                {chart.map((p) => (
                  <Num key={p.sessionId} style={{ flex: 1, color: c.faint, fontSize: 13, textAlign: 'center' }}>
                    {fmtShortDate(p.date)}
                  </Num>
                ))}
              </View>
              <Text style={[s.hint, { marginTop: 6 }]}>세션별 추정 1RM (최근 {chart.length}회)</Text>
            </View>
          ) : (
            <Text style={[s.sub, { marginTop: 12 }]}>추이 그래프는 기록이 2회 이상 쌓이면 표시됩니다.</Text>
          )}

          <SectionTitle>횟수별 최고 중량</SectionTitle>
          {prs.length === 0 ? (
            <Text style={s.sub}>12회 이하로 기록된 세트가 없습니다.</Text>
          ) : (
            prs.map((p) => (
              <View key={p.reps} style={[s.row, { alignItems: 'baseline', paddingVertical: 6, borderBottomWidth: 1, borderColor: c.border }]}>
                <Text style={{ width: 64 }}>
                  <Num style={{ fontSize: 22, color: c.sub }}>{p.reps}</Num>
                  <Text style={s.hint}> RM</Text>
                </Text>
                <Text style={{ flex: 1 }}>
                  <Num style={{ fontSize: 26 }}>{fmtNum(p.weight)}</Num>
                  <Text style={s.hint}> {u}</Text>
                </Text>
                <Num style={{ fontSize: 15, color: c.faint }}>{fmtShortDate(p.date)}</Num>
              </View>
            ))
          )}
        </View>
      )}
    </ScrollView>
  );
}
