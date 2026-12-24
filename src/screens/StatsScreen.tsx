import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { BodyFigure, LevelLegend, MuscleRow } from '../components/BodyFigure';
import { ConditionSection } from '../components/ConditionSection';
import { ChartPoint, TrendChart } from '../components/TrendChart';
import { DigestSheet } from '../components/DigestSheet';
import { Button, Chip, IconButton, Num, SectionTitle, Stat, Title, s, useNow } from '../components/ui';
import { FigureView } from '../data/bodyFigure';
import { GROUP_LABEL, GROUP_MUSCLES, MUSCLE_GROUPS, MUSCLE_LABEL, RPE_VALUES } from '../data/exercises';
import {
  DAY_MS,
  EFFECTIVE_RPE,
  TREND_COUNT,
  WEEK_LEVEL_STEPS,
  WEEK_MS,
  avgRestSec,
  bestPerSession,
  exerciseHistory,
  groupStats,
  isE1rmDeclining,
  muscleStats,
  periodRange,
  periodSummary,
  repPRs,
  rpeRatio,
  trendDelta,
  trendSeries,
  weekStart,
  weightFor,
} from '../lib/calc';
import { fmtDuration, fmtInt, fmtMonthDay, fmtNum, fmtShortDate } from '../lib/format';
import { modeOf } from '../lib/mode';
import { useStore } from '../store';
import { c, themed } from '../theme';
import type { Muscle, MuscleGroup } from '../types';
import type { PeriodKind, TrendPoint, TrendScope } from '../lib/calc';

const CHART_POINTS = 12;
const CHART_HEIGHT = 110;
const TABLE_REPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
// RPE 표처럼 10부터 적는다. 자주 쓰는 높은 RPE가 스크롤 없이 보인다
const TABLE_RPES = [...RPE_VALUES].reverse();
// 그림마다 그 아래에 적는 큰 구분. 그 쪽 그림에서 주로 보이는 부위다
const FIGURE_VIEWS: [FigureView, string, MuscleGroup[]][] = [
  ['front', '앞', ['chest', 'shoulders', 'arms', 'core']],
  ['back', '뒤', ['back', 'legs']],
];

export function StatsScreen() {
  const { sessions, exerciseById, exerciseName, settings } = useStore();
  const u = settings.unit;
  const now = useNow(60000);
  const from = weekStart(now);

  const [digestOpen, setDigestOpen] = useState(false);

  // 몇 주 전을 보고 있는지. 가장 오래된 기록이 있는 주까지 넘겨 볼 수 있다
  const [weeksAgo, setWeeksAgo] = useState(0);
  const oldestWeeksAgo = useMemo(() => {
    if (sessions.length === 0) return 0;
    const oldest = Math.min(...sessions.map((x) => x.startedAt));
    return Math.max(0, Math.round((from - weekStart(oldest)) / WEEK_MS));
  }, [sessions, from]);
  const weekFrom = from - weeksAgo * WEEK_MS;
  const weekName = weeksAgo === 0 ? '이번 주' : weeksAgo === 1 ? '지난주' : '';
  const weekSets = useMemo(() => {
    const stats = muscleStats(sessions, exerciseById, weekFrom, weekFrom + WEEK_MS);
    const out: Partial<Record<Muscle, number>> = {};
    for (const m of Object.keys(stats) as Muscle[]) out[m] = stats[m]!.effectiveSets;
    return out;
  }, [sessions, exerciseById, weekFrom]);
  const weekGroupSets = useMemo(() => {
    const stats = groupStats(sessions, exerciseById, weekFrom, weekFrom + WEEK_MS);
    const out: Partial<Record<MuscleGroup, number>> = {};
    for (const g of Object.keys(stats) as MuscleGroup[]) out[g] = stats[g]!.effectiveSets;
    return out;
  }, [sessions, exerciseById, weekFrom]);

  // 기록이 있는 운동을 최근에 한 순서로
  const exerciseIds = useMemo(() => {
    const ids: string[] = [];
    for (const ses of sessions) for (const x of ses.exercises) if (!ids.includes(x.exerciseId)) ids.push(x.exerciseId);
    return ids;
  }, [sessions]);
  const [picked, setPicked] = useState<string | null>(null);
  const [tableRpe, setTableRpe] = useState(8);
  const selected = picked && exerciseIds.includes(picked) ? picked : (exerciseIds[0] ?? null);

  const history = useMemo(() => (selected ? exerciseHistory(sessions, selected) : []), [sessions, selected]);
  const prs = useMemo(() => (selected ? repPRs(sessions, selected) : []), [sessions, selected]);
  // 맨몸 운동과 시간 기준 운동은 추정 1RM 대신 가장 많이 한 횟수나 가장 오래 버틴 시간을 보여 준다
  const mode = modeOf(selected ? exerciseById(selected) : undefined);
  const simple = mode.bodyweight || mode.timed;
  const simpleHistory = useMemo(
    () => (selected && simple ? bestPerSession(sessions, selected, (x) => (mode.timed ? x.holdSec : x.reps)) : []),
    [sessions, selected, simple, mode.timed],
  );
  const simpleBest = simpleHistory.reduce<number | null>((m, p) => (m == null || p.value > m ? p.value : m), null);
  const simpleLatest = simpleHistory[simpleHistory.length - 1]?.value ?? null;
  const simpleFmt = (v: number) => (mode.timed ? fmtDuration(v) : String(v));
  const withE1rm = history.filter((p) => p.e1rm != null);
  const best = withE1rm.reduce<number | null>((m, p) => (m == null || p.e1rm! > m ? p.e1rm : m), null);
  const latest = withE1rm[withE1rm.length - 1]?.e1rm ?? null;
  const chart = withE1rm.slice(-CHART_POINTS);
  const lo = Math.min(...chart.map((p) => p.e1rm!));
  const hi = Math.max(...chart.map((p) => p.e1rm!));
  const base = lo - Math.max((hi - lo) * 0.25, hi * 0.02);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Title>통계</Title>
        {sessions.length > 0 && <Button label="AI용 요약" kind="secondary" small onPress={() => setDigestOpen(true)} />}
      </View>
      <DigestSheet visible={digestOpen} onClose={() => setDigestOpen(false)} />

      <SectionTitle>부위별 유효 세트</SectionTitle>
      <View style={[s.row, { gap: 4, marginBottom: 14 }]}>
        <Text style={{ flex: 1, minWidth: 0 }} numberOfLines={1}>
          {!!weekName && <Text style={[s.text, { fontWeight: '700' }]}>{weekName}{'  '}</Text>}
          <Num style={{ fontSize: 20, color: weekName ? c.sub : c.text }}>
            {fmtMonthDay(weekFrom)} – {fmtMonthDay(weekFrom + WEEK_MS - DAY_MS)}
          </Num>
        </Text>
        <IconButton
          name="chevron-back"
          label="이전 주"
          onPress={() => setWeeksAgo(weeksAgo + 1)}
          disabled={weeksAgo >= oldestWeeksAgo}
          style={s.stepBtn}
          color={c.text}
          size={18}
        />
        <IconButton
          name="chevron-forward"
          label="다음 주"
          onPress={() => setWeeksAgo(weeksAgo - 1)}
          disabled={weeksAgo <= 0}
          style={s.stepBtn}
          color={c.text}
          size={18}
        />
      </View>
      {/* 왼쪽 열은 앞모습과 앞에서 보이는 부위, 오른쪽 열은 뒷모습과 뒤에서 보이는 부위 */}
      <View style={[s.row, { gap: 20, alignItems: 'flex-start' }]}>
        {FIGURE_VIEWS.map(([view, viewLabel, groups]) => (
          <View key={view} style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.hint}>{viewLabel}</Text>
            <View style={{ alignItems: 'center', marginTop: 4, marginBottom: 10 }}>
              <BodyFigure view={view} sets={weekSets} steps={WEEK_LEVEL_STEPS} height={300} label={`${viewLabel}모습 부위별 유효 세트 그림`} />
            </View>
            {groups.map((g) => (
              <View key={g} style={{ marginBottom: 10 }}>
                <View accessible accessibilityLabel={`${GROUP_LABEL[g]} ${weekGroupSets[g] ?? 0}세트`} style={[s.row, ms.group]}>
                  <Text style={[s.text, { flex: 1, fontWeight: '800', color: weekGroupSets[g] ? c.text : c.faint }]}>{GROUP_LABEL[g]}</Text>
                  <Num style={{ fontSize: 24, color: weekGroupSets[g] ? c.text : c.faint }}>{weekGroupSets[g] ?? 0}</Num>
                </View>
                {GROUP_MUSCLES[g].map((m) => (
                  <MuscleRow key={m} small label={MUSCLE_LABEL[m]} sets={weekSets[m] ?? 0} steps={WEEK_LEVEL_STEPS} />
                ))}
              </View>
            ))}
          </View>
        ))}
      </View>
      {(weekSets.other ?? 0) > 0 && (
        <Text style={[s.hint, { marginTop: 10 }]}>
          그림에 없는 {MUSCLE_LABEL.other} 부위 <Num style={{ fontSize: 15 }}>{weekSets.other}</Num>세트
        </Text>
      )}
      <View style={{ marginTop: 4 }}>
        <LevelLegend steps={WEEK_LEVEL_STEPS} />
      </View>
      <Text style={[s.hint, { marginTop: 8 }]}>
        RPE {EFFECTIVE_RPE} 이상, 실패, AMRAP 세트만 셉니다. 워밍업은 제외합니다. 가슴·등 같은 큰 구분은 한 세트가 그 안의
        여러 부위에 걸쳐도 한 번만 셉니다.
      </Text>

      <TrendSection now={now} exerciseIds={exerciseIds} exerciseId={selected} onPickExercise={setPicked} />

      <PeriodSection now={now} />

      <ConditionSection now={now} />

      <SectionTitle>운동별 기록</SectionTitle>
      {exerciseIds.length === 0 ? (
        <Text style={s.sub}>운동을 기록하면 추정 1RM 추이와 횟수별 최고 기록이 여기에 표시됩니다.</Text>
      ) : (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 18 }}>
            {exerciseIds.map((id) => (
              <Chip key={id} label={exerciseName(id)} a11y={`${exerciseName(id)} 기록`} active={id === selected} onPress={() => setPicked(id)} />
            ))}
          </ScrollView>

          {simple ? (
            <View>
              <View style={s.row}>
                <Stat
                  value={simpleBest != null ? simpleFmt(simpleBest) : '-'}
                  unit={mode.timed ? undefined : '회'}
                  label={mode.timed ? '최장 시간' : '최다 횟수'}
                  color={c.heat}
                />
                <Stat
                  value={simpleLatest != null ? simpleFmt(simpleLatest) : '-'}
                  unit={mode.timed ? undefined : '회'}
                  label={mode.timed ? '최근 최장 시간' : '최근 최다 횟수'}
                />
              </View>
              <Text style={[s.hint, { marginTop: 10 }]}>
                {mode.bodyweight ? '맨몸 운동' : '시간 기준 운동'}은 추정 1RM을 계산하지 않습니다. 세션마다 한 세트의 가장 좋은 기록입니다.
              </Text>
            </View>
          ) : (
            <View>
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

              <SectionTitle>1RM 대비 무게</SectionTitle>
              {latest == null ? (
                <Text style={s.sub}>추정 1RM이 있어야 계산할 수 있습니다. 12회 이하로 세트를 기록해 보세요.</Text>
              ) : (
                <View>
                  <Text style={[s.hint, { marginBottom: 10 }]}>
                    최근 추정 1RM <Num style={{ fontSize: 15, color: c.sub }}>{fmtNum(latest)}</Num>
                    {u}으로 그 횟수를 고른 RPE에 맞춰 할 때의 무게입니다.
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 8 }}>
                    {TABLE_RPES.map((v) => (
                      <Chip key={v} label={`@${v}`} active={v === tableRpe} onPress={() => setTableRpe(v)} />
                    ))}
                  </ScrollView>
                  {TABLE_REPS.map((reps) => (
                    <View key={reps} style={[s.row, { alignItems: 'baseline', paddingVertical: 6, borderBottomWidth: 1, borderColor: c.border }]}>
                      <Text style={{ width: 64 }}>
                        <Num style={{ fontSize: 22, color: c.sub }}>{reps}</Num>
                        <Text style={s.hint}> 회</Text>
                      </Text>
                      <Text style={{ flex: 1 }}>
                        <Num style={{ fontSize: 26 }}>{fmtNum(weightFor(latest, reps, tableRpe))}</Num>
                        <Text style={s.hint}> {u}</Text>
                      </Text>
                      <Num style={{ fontSize: 15, color: c.faint }}>{fmtNum(rpeRatio(reps, tableRpe)! * 100)}%</Num>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {!mode.timed && (
            <View>
            <SectionTitle>{mode.bodyweight ? '횟수별 최고 추가 중량' : '횟수별 최고 중량'}</SectionTitle>
            {prs.length === 0 ? (
              <Text style={s.sub}>{mode.bodyweight ? '무게를 더해 12회 이하로 기록한 세트가 없습니다.' : '12회 이하로 기록된 세트가 없습니다.'}</Text>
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
        </View>
      )}
    </ScrollView>
  );
}

type ScopeKind = 'all' | 'exercise' | 'muscle';
const SCOPES: [ScopeKind, string][] = [
  ['all', '전체'],
  ['exercise', '운동별'],
  ['muscle', '부위별'],
];
/** 추이에서 고르는 큰 구분. 기타는 뺀다 */
const TREND_GROUPS = MUSCLE_GROUPS.filter((g) => g.group !== 'other');

/** 차트의 기간 이름과 가로축 글자 */
function periodNames(kind: PeriodKind, p: TrendPoint, index: number, count: number): { name: string; tick: string } {
  const d = new Date(p.from);
  if (kind === 'week') {
    // 칸이 좁아 한 칸 걸러 적는다. 마지막 칸(이번 주)은 항상 적는다
    return { name: `${fmtMonthDay(p.from)} – ${fmtMonthDay(p.to - DAY_MS)}`, tick: (count - 1 - index) % 2 === 0 ? fmtMonthDay(p.from) : '' };
  }
  if (kind === 'month') return { name: `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}`, tick: String(d.getMonth() + 1) };
  return { name: String(d.getFullYear()), tick: String(d.getFullYear()) };
}

/**
 * 주·달·해 단위로 볼륨, 평균 휴식, 최고 추정 1RM이 어떻게 변했는지 차트로 본다.
 * 전체, 운동 하나, 부위(큰 구분이나 자세한 부위) 하나를 골라 본다.
 */
function TrendSection(props: { now: number; exerciseIds: string[]; exerciseId: string | null; onPickExercise: (id: string) => void }) {
  const { sessions, exerciseById, exerciseName, settings } = useStore();
  const u = settings.unit;
  const [kind, setKind] = useState<PeriodKind>('week');
  const [scopeKind, setScopeKind] = useState<ScopeKind>('all');
  const [group, setGroup] = useState<MuscleGroup>('chest');
  /** 큰 구분 안에서 고른 자세한 부위. null이면 그 구분 전체 */
  const [muscle, setMuscle] = useState<Muscle | null>(null);
  /** 고른 기간. null이면 기록이 있는 마지막 기간 */
  const [picked, setPicked] = useState<number | null>(null);

  const scope: TrendScope | null =
    scopeKind === 'all'
      ? { kind: 'all' }
      : scopeKind === 'exercise'
        ? props.exerciseId
          ? { kind: 'exercise', id: props.exerciseId }
          : null
        : muscle
          ? { kind: 'muscle', muscle }
          : { kind: 'group', group };
  // 맨몸 운동과 시간 기준 운동은 추정 1RM을 계산하지 않는다
  const mode = modeOf(props.exerciseId ? exerciseById(props.exerciseId) : undefined);
  const withE1rm = scope?.kind === 'exercise' && !mode.bodyweight && !mode.timed;
  const series = scope ? trendSeries(sessions, exerciseById, scope, kind, props.now) : [];

  const count = TREND_COUNT[kind];
  let last = series.length - 1;
  while (last > 0 && series[last].sessions === 0) last--;
  if (!series[last]?.sessions) last = count - 1;
  const selected = picked ?? last;

  const chart = (title: string, value: (p: TrendPoint) => number | null) => {
    const values = series.map(value);
    const points: ChartPoint[] = series.map((p, i) => ({ ...periodNames(kind, p, i, count), value: values[i] }));
    return { title, points, delta: trendDelta(values, selected), selected, onSelect: setPicked };
  };
  const empty = '이 범위에는 기록이 없습니다.';
  const period = PERIODS.find((p) => p.kind === kind)!;

  return (
    <View>
      <SectionTitle right={`최근 ${count}${period.span}`}>추이</SectionTitle>
      <View style={[s.row, { gap: 6 }]}>
        {PERIODS.map((p) => (
          <Chip
            key={p.kind}
            label={p.label}
            a11y={`${p.label} 추이`}
            active={p.kind === kind}
            onPress={() => {
              setKind(p.kind);
              setPicked(null);
            }}
          />
        ))}
      </View>
      <View style={[s.row, { gap: 6, marginTop: 8 }]}>
        {SCOPES.map(([k, label]) => (
          <Chip key={k} label={label} a11y={`${label} 추이`} active={k === scopeKind} onPress={() => setScopeKind(k)} />
        ))}
      </View>

      {scopeKind === 'exercise' && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} style={{ marginTop: 8 }}>
          {props.exerciseIds.map((id) => (
            <Chip
              key={id}
              label={exerciseName(id)}
              a11y={`${exerciseName(id)} 추이`}
              active={id === props.exerciseId}
              onPress={() => props.onPickExercise(id)}
            />
          ))}
        </ScrollView>
      )}
      {scopeKind === 'muscle' && (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} style={{ marginTop: 8 }}>
            {TREND_GROUPS.map((g) => (
              <Chip
                key={g.group}
                label={g.label}
                a11y={`${g.label} 추이`}
                active={g.group === group}
                onPress={() => {
                  setGroup(g.group);
                  setMuscle(null);
                }}
              />
            ))}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} style={{ marginTop: 8 }}>
            <Chip label={`${GROUP_LABEL[group]} 전체`} active={muscle == null} onPress={() => setMuscle(null)} />
            {GROUP_MUSCLES[group].map((m) => (
              <Chip key={m} label={MUSCLE_LABEL[m]} a11y={`${MUSCLE_LABEL[m]} 추이`} active={m === muscle} onPress={() => setMuscle(m)} />
            ))}
          </ScrollView>
        </View>
      )}

      {!scope ? (
        <Text style={[s.sub, { marginTop: 14 }]}>운동을 기록하면 운동별 추이가 여기에 표시됩니다.</Text>
      ) : (
        <View>
          {withE1rm && (
            <TrendChart
              {...chart('최고 추정 1RM', (p) => p.e1rm)}
              unit={u}
              format={(v) => fmtNum(v)}
              line
              hotMax
              empty="추정 1RM을 낼 수 있는 세트(12회 이하)가 없습니다."
            />
          )}
          <TrendChart {...chart('볼륨', (p) => (p.sessions > 0 ? p.volume : null))} unit={u} format={fmtInt} empty={empty} />
          {scopeKind === 'muscle' ? (
            <TrendChart {...chart('세트', (p) => (p.sessions > 0 ? p.sets : null))} format={String} empty={empty} />
          ) : (
            <TrendChart {...chart('평균 휴식', avgRestSec)} format={fmtDuration} empty="잰 휴식 시간이 없습니다." />
          )}
          <Text style={[s.hint, { marginTop: 10 }]}>
            막대나 점을 누르면 그 기간의 값을 봅니다. 워밍업은 제외합니다.
            {scopeKind === 'muscle'
              ? ' 그 부위를 쓰는 운동의 세트와 볼륨을 그대로 셉니다.'
              : ' 평균 휴식은 같은 운동의 세트 사이에 쉰 시간입니다.'}
            {withE1rm && ' 최고 추정 1RM은 그 기간에 가장 높았던 값이고, 차트에서 가장 높은 값은 열 색입니다.'}
          </Text>
        </View>
      )}
    </View>
  );
}

const PERIODS: { kind: PeriodKind; label: string; unit: string; span: string; names: [string, string] }[] = [
  { kind: 'week', label: '주간', unit: '주', span: '주', names: ['이번 주', '지난주'] },
  { kind: 'month', label: '월간', unit: '달', span: '개월', names: ['이번 달', '지난달'] },
  { kind: 'year', label: '연간', unit: '해', span: '년', names: ['올해', '작년'] },
];

/** 주·달·해를 골라 그 기간의 전체 합계와 운동별 세트 수, 볼륨, 평균 휴식을 본다 */
function PeriodSection(props: { now: number }) {
  const { sessions, exerciseName, settings } = useStore();
  const u = settings.unit;
  const [kind, setKind] = useState<PeriodKind>('week');
  // 몇 기간 전을 보고 있는지. 가장 오래된 기록이 있는 기간까지 넘겨 볼 수 있다
  const [ago, setAgo] = useState(0);
  const period = PERIODS.find((p) => p.kind === kind)!;
  const { from, to } = periodRange(kind, props.now, ago);
  const oldest = useMemo(() => (sessions.length ? Math.min(...sessions.map((x) => x.startedAt)) : null), [sessions]);
  const sum = useMemo(() => periodSummary(sessions, from, to), [sessions, from, to]);
  const rest = avgRestSec(sum);
  const d = new Date(from);
  const range =
    kind === 'week'
      ? `${fmtMonthDay(from)} – ${fmtMonthDay(to - DAY_MS)}`
      : kind === 'month'
        ? `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}`
        : String(d.getFullYear());
  const name = period.names[ago] ?? '';

  return (
    <View>
      <SectionTitle>기간별 합계</SectionTitle>
      <View style={[s.row, { gap: 6, marginBottom: 12 }]}>
        {PERIODS.map((p) => (
          <Chip
            key={p.kind}
            label={p.label}
            active={p.kind === kind}
            onPress={() => {
              setKind(p.kind);
              setAgo(0);
            }}
          />
        ))}
      </View>
      <View style={[s.row, { gap: 4, marginBottom: 16 }]}>
        <Text style={{ flex: 1, minWidth: 0 }} numberOfLines={1}>
          {!!name && <Text style={[s.text, { fontWeight: '700' }]}>{name}{'  '}</Text>}
          <Num style={{ fontSize: 20, color: name ? c.sub : c.text }}>{range}</Num>
        </Text>
        <IconButton
          name="chevron-back"
          label={`이전 ${period.unit}의 합계`}
          onPress={() => setAgo(ago + 1)}
          disabled={oldest == null || from <= oldest}
          style={s.stepBtn}
          color={c.text}
          size={18}
        />
        <IconButton
          name="chevron-forward"
          label={`다음 ${period.unit}의 합계`}
          onPress={() => setAgo(ago - 1)}
          disabled={ago <= 0}
          style={s.stepBtn}
          color={c.text}
          size={18}
        />
      </View>

      {sum.sessions === 0 ? (
        <Text style={s.sub}>이 기간에는 운동 기록이 없습니다.</Text>
      ) : (
        <View>
          <View style={s.row}>
            <Stat value={String(sum.sessions)} unit="회" label="운동" style={{ flex: 0.7 }} />
            <Stat value={fmtDuration(sum.durationSec)} label="운동 시간" />
            <Stat value={rest != null ? fmtDuration(rest) : '-'} label="평균 휴식" />
          </View>
          <View style={[s.row, { marginTop: 14 }]}>
            <Stat value={String(sum.sets)} label="세트" style={{ flex: 0.7 }} />
            <Stat value={fmtInt(sum.volume)} unit={u} label="볼륨" style={{ flex: 2 }} />
          </View>

          <View style={[s.headRule, { marginTop: 18 }]} />
          <View style={[s.row, { marginTop: 6, marginBottom: 2 }]}>
            <Text style={[ps.head, { flex: 1, textAlign: 'left' }]}>운동</Text>
            <Text style={[ps.head, { width: 40 }]}>세트</Text>
            <Text style={[ps.head, { width: 92 }]}>볼륨 ({u})</Text>
            <Text style={[ps.head, { width: 64 }]}>평균 휴식</Text>
          </View>
          {sum.exercises.map((x) => {
            const r = avgRestSec(x);
            return (
              <View key={x.exerciseId} style={[s.row, ps.row]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[s.text, { fontWeight: '700' }]} numberOfLines={1}>
                    {exerciseName(x.exerciseId)}
                  </Text>
                  <Text style={[s.hint, { color: c.faint }]}>{x.sessions}회</Text>
                </View>
                <Num style={[ps.num, { width: 40, color: c.sub }]}>{x.sets}</Num>
                <Num style={[ps.num, { width: 92 }, x.volume === 0 && { color: c.faint }]}>{x.volume > 0 ? fmtInt(x.volume) : '–'}</Num>
                <Num style={[ps.num, { width: 64 }, r == null && { color: c.faint }]}>{r != null ? fmtDuration(r) : '–'}</Num>
              </View>
            );
          })}
          <Text style={[s.hint, { marginTop: 8 }]}>
            워밍업은 제외합니다. 평균 휴식은 같은 운동의 세트 사이에 쉰 시간입니다.
          </Text>
        </View>
      )}
    </View>
  );
}

const ms = themed(() => ({
  group: { height: 38, borderTopWidth: 2, borderColor: c.text },
}));

const ps = themed(() => ({
  head: { color: c.faint, fontSize: 11, fontWeight: '700', textAlign: 'right' },
  row: { alignItems: 'center', paddingVertical: 7, borderBottomWidth: 1, borderColor: c.border },
  num: { fontSize: 22, textAlign: 'right' },
}));
