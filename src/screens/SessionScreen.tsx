import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { BodyFigure, LevelLegend, MuscleRow } from '../components/BodyFigure';
import { DigestSheet } from '../components/DigestSheet';
import { GroupFrame } from '../components/GroupFrame';
import { Button, IconButton, Num, PrBadge, SectionTitle, Stat, Title, confirm, s } from '../components/ui';
import { GROUP_LABEL, GROUP_MUSCLES, GROUP_ORDER, MUSCLE_LABEL, MUSCLE_ORDER, SET_TYPE_LABEL, SET_TYPE_SHORT } from '../data/exercises';
import {
  SESSION_LEVEL_STEPS,
  avgRestSec,
  bestE1rm,
  entrySummary,
  newE1rmPRs,
  sessionGroupStats,
  sessionMuscleStats,
  sessionSetCount,
  sessionVolume,
  setE1rm,
} from '../lib/calc';
import { amountText, entryTags, loadText, setDetails } from '../lib/describe';
import { sessionDurationSec } from '../lib/duration';
import { fmtDate, fmtDuration, fmtInt, fmtNum, fmtTime, newId } from '../lib/format';
import { modeOf } from '../lib/mode';
import { programFromEntries } from '../lib/program';
import { groupRuns } from '../lib/superset';
import { useStore } from '../store';
import { c, f, rpeColor, themed } from '../theme';
import type { Muscle } from '../types';

export function SessionScreen(props: { id: string; onBack: () => void; onEdit: () => void; onOpenProgram: (id: string) => void }) {
  const { sessions, exerciseById, exerciseName, settings, deleteSession, saveProgram } = useStore();
  const [digestOpen, setDigestOpen] = useState(false);
  const session = sessions.find((x) => x.id === props.id);
  if (!session) {
    return (
      <View style={{ padding: 16 }}>
        <Text style={s.sub}>기록을 찾을 수 없습니다.</Text>
        <Button label="돌아가기" kind="ghost" onPress={props.onBack} />
      </View>
    );
  }
  const u = settings.unit;
  // 맨몸 운동의 무게는 더한 무게뿐이라 1RM을 추정하지 않는다
  const prs = newE1rmPRs(
    session,
    sessions.filter((x) => x.startedAt < session.startedAt),
  ).filter((p) => !exerciseById(p.exerciseId)?.bodyweight);
  const prIds = new Set(prs.map((p) => p.exerciseId));
  const pre = session.pre;
  // [이름, 숫자, 단위]
  const condition: [string, string, string][] = [];
  if (pre.sleepHours != null) condition.push(['수면', fmtNum(pre.sleepHours), '시간']);
  if (pre.bodyWeight != null) condition.push(['체중', fmtNum(pre.bodyWeight), u]);
  if (pre.fatigue != null) condition.push(['피로도', String(pre.fatigue), '/5']);
  if (pre.soreness != null) condition.push(['근육통', String(pre.soreness), '/5']);
  if (pre.stress != null) condition.push(['스트레스', String(pre.stress), '/5']);
  const sessionRpe = session.post?.sessionRpe ?? null;
  // 부위별 본운동 세트 수. 많이 한 부위부터 적는다
  const muscleStat = sessionMuscleStats(session, exerciseById);
  const muscleSets: Partial<Record<Muscle, number>> = {};
  for (const m of MUSCLE_ORDER) if (muscleStat[m]?.sets) muscleSets[m] = muscleStat[m]!.sets;
  // 큰 구분은 한 세트가 그 안의 여러 부위에 걸쳐도 한 번만 센다
  const groupStat = sessionGroupStats(session, exerciseById);
  const trained = GROUP_ORDER.filter((g) => groupStat[g]?.sets).sort((a, b) => groupStat[b]!.sets - groupStat[a]!.sets);

  const duration = sessionDurationSec(session);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <IconButton name="chevron-back" label="뒤로" onPress={props.onBack} color={c.text} size={26} style={{ marginLeft: -10 }} />
        <Button label="기록 수정" kind="secondary" small onPress={props.onEdit} />
      </View>
      <Title>{fmtDate(session.startedAt)}</Title>
      <Text style={[s.sub, { marginTop: 2, marginBottom: 20 }]}>
        {`${fmtTime(session.startedAt)} 시작`}
      </Text>

      <View style={s.row}>
        <Stat
          value={duration != null ? fmtDuration(duration) : '-'}
          label="운동 시간"
        />
        <Stat value={String(sessionSetCount(session))} label="세트" style={{ flex: 0.7 }} />
        <Stat value={fmtInt(sessionVolume(session))} unit={u} label="볼륨" style={{ flex: 1.3 }} />
      </View>

      <SectionTitle>컨디션</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 }}>
        {condition.map(([k, v, unit]) => (
          <View key={k} style={{ width: '33.3%' }}>
            <Text numberOfLines={1}>
              <Num style={{ fontSize: 24 }}>{v}</Num>
              <Text style={s.hint}> {unit}</Text>
            </Text>
            <Text style={s.hint}>{k}</Text>
          </View>
        ))}
        <View style={{ width: '33.3%' }}>
          <Text numberOfLines={1}>
            <Num style={{ fontSize: 24, color: rpeColor(sessionRpe) }}>{sessionRpe ?? '–'}</Num>
            <Text style={s.hint}> /10</Text>
          </Text>
          <Text style={s.hint}>세션 RPE</Text>
        </View>
      </View>
      {!!session.post?.note && <Text style={[s.text, { marginTop: 14, lineHeight: 22 }]}>{session.post.note}</Text>}

      {trained.length > 0 && (
        <View>
          <SectionTitle>운동한 부위</SectionTitle>
          <View style={[s.row, { gap: 12, alignItems: 'flex-start' }]}>
            <BodyFigure view="front" sets={muscleSets} steps={SESSION_LEVEL_STEPS} height={190} label="앞모습 운동한 부위 그림" />
            <BodyFigure view="back" sets={muscleSets} steps={SESSION_LEVEL_STEPS} height={190} label="뒷모습 운동한 부위 그림" />
            <View style={{ flex: 1, minWidth: 0, marginLeft: 4, borderBottomWidth: 1, borderColor: c.border }}>
              {trained.map((g) => (
                <View key={g} style={{ paddingBottom: 4 }}>
                  <View accessible accessibilityLabel={`${GROUP_LABEL[g]} ${groupStat[g]!.sets}세트`} style={[s.row, { height: 34, borderTopWidth: 1, borderColor: c.border }]}>
                    <Text style={[s.text, { flex: 1, fontSize: 14, fontWeight: '800' }]}>{GROUP_LABEL[g]}</Text>
                    <Num style={{ fontSize: 24 }}>{groupStat[g]!.sets}</Num>
                  </View>
                  {g !== 'other' &&
                    GROUP_MUSCLES[g]
                      .filter((m) => muscleSets[m])
                      .map((m) => <MuscleRow key={m} small label={MUSCLE_LABEL[m]} sets={muscleSets[m]!} steps={SESSION_LEVEL_STEPS} />)}
                </View>
              ))}
            </View>
          </View>
          <View style={[s.row, { gap: 14, marginTop: 12 }]}>
            <LevelLegend steps={SESSION_LEVEL_STEPS} />
            <Text style={s.hint}>워밍업 제외</Text>
          </View>
        </View>
      )}

      {groupRuns(session.exercises).map((run) => (
      <GroupFrame key={run[0].id} grouped={run.length > 1} note="번갈아 한 운동 · 휴식은 바퀴마다 먼저 한 운동에 적힙니다" style={{ marginTop: 32 }}>
      {run.map((entry, k) => {
        const mode = modeOf(exerciseById(entry.exerciseId));
        const allTimeBest = mode.bodyweight ? null : bestE1rm(sessions, entry.exerciseId);
        const tags = entryTags(entry);
        const sum = entrySummary(entry);
        const rest = avgRestSec(sum);
        return (
          <View key={entry.id} style={{ marginTop: run.length > 1 && k === 0 ? 0 : 32 }}>
            <View style={[s.row, { justifyContent: 'space-between', gap: 8 }]}>
              <Text style={[s.exName, { flex: 1 }]}>{exerciseName(entry.exerciseId)}</Text>
              {prIds.has(entry.exerciseId) && <PrBadge label="e1RM 신기록" />}
            </View>
            {!!tags && <Text style={[s.hint, { marginTop: 2 }]}>{tags}</Text>}
            {!!entry.note && <Text style={[s.sub, { marginTop: 2 }]}>{entry.note}</Text>}
            {sum.sets > 0 && (
              <View style={[s.row, { gap: 18, marginTop: 8 }]} accessibilityLabel={`${exerciseName(entry.exerciseId)} 합계`}>
                <Text numberOfLines={1}>
                  <Num style={st.sum}>{sum.sets}</Num>
                  <Text style={s.hint}> 세트</Text>
                </Text>
                <Text numberOfLines={1}>
                  <Num style={[st.sum, sum.volume === 0 && { color: c.faint }]}>{sum.volume > 0 ? fmtInt(sum.volume) : '–'}</Num>
                  <Text style={s.hint}> {u} 볼륨</Text>
                </Text>
                <Text numberOfLines={1}>
                  <Num style={[st.sum, rest == null && { color: c.faint }]}>{rest != null ? fmtDuration(rest) : '–'}</Num>
                  <Text style={s.hint}> 평균 휴식</Text>
                </Text>
              </View>
            )}

            <View style={s.headRule} />
            <View style={[s.row, { marginTop: 6, marginBottom: 2 }]}>
              <Text style={[st.head, { width: 34, textAlign: 'left' }]}>세트</Text>
              <Text style={[st.head, { flex: 1, textAlign: 'left' }]}>
                {mode.bodyweight ? '추가 무게' : '무게'} × {mode.timed ? '시간' : '횟수'}
              </Text>
              <Text style={[st.head, { width: 48 }]}>RPE</Text>
              <Text style={[st.head, { width: 68, textAlign: 'right' }]}>e1RM</Text>
            </View>
            {entry.sets.map((set, i) => {
              const est = mode.bodyweight ? null : setE1rm(set);
              const warm = set.type === 'warmup';
              const load = loadText(set.weight, mode);
              const extra = [
                set.type !== 'work' ? SET_TYPE_LABEL[set.type] : null,
                est != null && allTimeBest ? `최고 대비 ${Math.round((est / allTimeBest) * 100)}%` : null,
                ...setDetails(set, u, mode),
              ].filter(Boolean);
              return (
                <View key={set.id} style={st.setRow}>
                  <View style={[s.row, { alignItems: 'baseline' }]}>
                    <Text style={{ width: 34 }}>
                      <Num style={{ fontSize: 18, color: warm ? c.faint : c.sub }}>{i + 1}</Num>
                      {set.type !== 'work' && <Text style={st.tag}> {SET_TYPE_SHORT[set.type]}</Text>}
                    </Text>
                    <Text style={{ flex: 1 }}>
                      {load.unit ? (
                        <Num style={[st.main, warm && { color: c.sub }]}>{load.text}</Num>
                      ) : (
                        <Text style={[st.bare, warm && { color: c.sub }]}>{load.text}</Text>
                      )}
                      <Text style={s.hint}>{load.unit ? ` ${u}` : ''}  ×  </Text>
                      <Num style={[st.main, warm && { color: c.sub }]}>{amountText(set, mode)}</Num>
                    </Text>
                    <Num style={[st.main, { width: 48, textAlign: 'center', color: rpeColor(set.rpe) }]}>
                      {set.rpe ?? '–'}
                    </Num>
                    <Num style={[st.main, { width: 68, textAlign: 'right' }, est == null && { color: c.faint }]}>
                      {est != null ? fmtNum(est) : '–'}
                    </Num>
                  </View>
                  {extra.length > 0 && (
                    <Text style={[s.hint, { marginLeft: 34, marginTop: 1, color: c.faint }]}>{extra.join(' · ')}</Text>
                  )}
                </View>
              );
            })}
          </View>
        );
      })}
      </GroupFrame>
      ))}

      <Button label="AI용 요약" kind="secondary" style={{ marginTop: 36 }} onPress={() => setDigestOpen(true)} />
      <DigestSheet visible={digestOpen} onClose={() => setDigestOpen(false)} session={session} />
      {session.exercises.length > 0 && (
        <Button
          label="프로그램으로 저장"
          kind="secondary"
          style={{ marginTop: 10 }}
          onPress={() => {
            // 이 기록의 운동과 세트 구성으로 프로그램을 만들고, 이름을 고칠 수 있게 바로 연다
            const program = programFromEntries(newId(), `${fmtDate(session.startedAt)} 운동`, session.exercises);
            saveProgram(program);
            props.onOpenProgram(program.id);
          }}
        />
      )}
      <Button
        label="이 기록 삭제"
        kind="danger"
        style={{ marginTop: 10 }}
        onPress={() =>
          confirm('기록 삭제', `${fmtDate(session.startedAt)} 운동 기록을 삭제합니다. 되돌릴 수 없습니다.`, '삭제', () => {
            deleteSession(session.id);
            props.onBack();
          })
        }
      />
    </ScrollView>
  );
}

const st = themed(() => ({
  head: { color: c.faint, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  setRow: { paddingVertical: 7, borderBottomWidth: 1, borderColor: c.border },
  bare: { color: c.text, fontSize: 17, fontWeight: '800' },
  tag: { color: c.faint, fontSize: 10, fontWeight: '700' },
  sum: { fontSize: 20, color: c.text },
  main: { fontSize: 26, lineHeight: 28, fontFamily: f.num },
}));
