import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, IconButton, Num, SectionTitle, Stat, Title, confirm, s } from '../components/ui';
import { SET_TYPE_LABEL, SET_TYPE_SHORT } from '../data/exercises';
import { bestE1rm, newE1rmPRs, sessionSetCount, sessionVolume, setE1rm } from '../lib/calc';
import { fmtDate, fmtDuration, fmtInt, fmtNum, fmtTime } from '../lib/format';
import { isOffPlan, planLabel } from '../lib/plan';
import { useStore } from '../store';
import { c, f, rpeColor } from '../theme';

export function SessionScreen(props: { id: string; onBack: () => void }) {
  const { sessions, exerciseName, settings, deleteSession } = useStore();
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
  const prs = newE1rmPRs(
    session,
    sessions.filter((x) => x.startedAt < session.startedAt),
  );
  const prIds = new Set(prs.map((p) => p.exerciseId));
  const pre = session.pre;
  // [이름, 숫자, 단위]
  const condition: [string, string, string][] = [];
  if (pre.sleepHours != null) condition.push(['수면', fmtNum(pre.sleepHours), '시간']);
  if (pre.bodyWeight != null) condition.push(['체중', fmtNum(pre.bodyWeight), u]);
  if (pre.fatigue != null) condition.push(['피로도', String(pre.fatigue), '/5']);
  if (pre.soreness != null) condition.push(['근육통', String(pre.soreness), '/5']);
  if (pre.stress != null) condition.push(['스트레스', String(pre.stress), '/5']);
  if (session.plan?.targetRpe != null) condition.push(['목표 RPE', String(session.plan.targetRpe), '/10']);
  const sessionRpe = session.post?.sessionRpe ?? null;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <IconButton name="chevron-back" label="뒤로" onPress={props.onBack} color={c.text} size={26} style={{ marginLeft: -10 }} />
      <Title>{fmtDate(session.startedAt)}</Title>
      <Text style={[s.sub, { marginTop: 2, marginBottom: 20 }]}>
        {[`${fmtTime(session.startedAt)} 시작`, planLabel(session.plan) || null].filter(Boolean).join(' · ')}
      </Text>

      <View style={s.row}>
        <Stat
          value={session.endedAt != null ? fmtDuration((session.endedAt - session.startedAt) / 1000) : '-'}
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

      {session.exercises.map((entry) => {
        const allTimeBest = bestE1rm(sessions, entry.exerciseId);
        const gear = (
          [
            ['belt', '벨트'],
            ['sleeves', '무릎 슬리브'],
            ['wraps', '손목 랩'],
            ['straps', '스트랩'],
          ] as const
        )
          .filter(([k]) => entry.equipment[k])
          .map(([, label]) => label);
        const tags = [entry.variation, ...gear].filter(Boolean).join(' · ');
        return (
          <View key={entry.id} style={{ marginTop: 32 }}>
            <View style={[s.row, { justifyContent: 'space-between', gap: 8 }]}>
              <Text style={st.exName}>{exerciseName(entry.exerciseId)}</Text>
              {prIds.has(entry.exerciseId) && <Text style={st.prBadge}>e1RM 신기록</Text>}
            </View>
            {!!tags && <Text style={[s.hint, { marginTop: 2 }]}>{tags}</Text>}
            {!!entry.note && <Text style={[s.sub, { marginTop: 2 }]}>{entry.note}</Text>}

            <View style={st.headRule} />
            <View style={[s.row, { marginTop: 6, marginBottom: 2 }]}>
              <Text style={[st.head, { width: 34, textAlign: 'left' }]}>세트</Text>
              <Text style={[st.head, { flex: 1, textAlign: 'left' }]}>무게 × 횟수</Text>
              <Text style={[st.head, { width: 48 }]}>RPE</Text>
              <Text style={[st.head, { width: 68, textAlign: 'right' }]}>e1RM</Text>
            </View>
            {entry.sets.map((set, i) => {
              const est = setE1rm(set);
              const warm = set.type === 'warmup';
              const extra = [
                set.type !== 'work' ? SET_TYPE_LABEL[set.type] : null,
                est != null && allTimeBest ? `최고 대비 ${Math.round((est / allTimeBest) * 100)}%` : null,
                set.restSec != null ? `휴식 ${fmtDuration(set.restSec)}` : null,
                set.tempo ? `템포 ${set.tempo}` : null,
                set.failed ? '실패' : null,
                set.pain ? `통증: ${set.pain}` : null,
                set.note || null,
                isOffPlan(set) ? `계획 ${fmtNum(set.plannedWeight ?? set.weight)}${u} × ${set.plannedReps ?? set.reps}` : null,
              ].filter(Boolean);
              return (
                <View key={set.id} style={st.setRow}>
                  <View style={[s.row, { alignItems: 'baseline' }]}>
                    <Text style={{ width: 34 }}>
                      <Num style={{ fontSize: 18, color: warm ? c.faint : c.sub }}>{i + 1}</Num>
                      {set.type !== 'work' && <Text style={st.tag}> {SET_TYPE_SHORT[set.type]}</Text>}
                    </Text>
                    <Text style={{ flex: 1 }}>
                      <Num style={[st.main, warm && { color: c.sub }]}>{fmtNum(set.weight)}</Num>
                      <Text style={s.hint}> {u}  ×  </Text>
                      <Num style={[st.main, warm && { color: c.sub }]}>{set.reps ?? '-'}</Num>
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

      <Button
        label="이 기록 삭제"
        kind="danger"
        style={{ marginTop: 36 }}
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

const st = StyleSheet.create({
  exName: { color: c.text, fontSize: 22, fontWeight: '900', letterSpacing: -0.4, flex: 1 },
  headRule: { height: 2, backgroundColor: c.text, marginTop: 8 },
  prBadge: {
    backgroundColor: c.heat,
    color: c.ink,
    fontSize: 12,
    fontWeight: '900',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 2,
    overflow: 'hidden',
  },
  head: { color: c.faint, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  setRow: { paddingVertical: 7, borderBottomWidth: 1, borderColor: c.border },
  tag: { color: c.faint, fontSize: 10, fontWeight: '700' },
  main: { fontSize: 26, lineHeight: 28, fontFamily: f.num },
});
