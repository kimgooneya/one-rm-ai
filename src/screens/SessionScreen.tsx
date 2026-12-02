import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, Card, Title, confirm, s } from '../components/ui';
import { SET_TYPE_LABEL } from '../data/exercises';
import { bestE1rm, newE1rmPRs, sessionSetCount, sessionVolume, setE1rm } from '../lib/calc';
import { fmtDate, fmtDuration, fmtNum, fmtTime } from '../lib/format';
import { useStore } from '../store';
import { c } from '../theme';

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
  const condition = [
    pre.sleepHours != null ? `수면 ${fmtNum(pre.sleepHours)}시간` : null,
    pre.bodyWeight != null ? `체중 ${fmtNum(pre.bodyWeight)}${u}` : null,
    pre.fatigue != null ? `피로도 ${pre.fatigue}/5` : null,
    pre.soreness != null ? `근육통 ${pre.soreness}/5` : null,
    pre.stress != null ? `스트레스 ${pre.stress}/5` : null,
  ].filter(Boolean);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Button label="‹ 뒤로" kind="ghost" small onPress={props.onBack} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
      <Title>{fmtDate(session.startedAt)}</Title>
      <Text style={[s.sub, { marginTop: 4 }]}>
        {fmtTime(session.startedAt)} 시작
        {session.endedAt != null ? ` · ${fmtDuration((session.endedAt - session.startedAt) / 1000)}` : ''} ·{' '}
        {sessionSetCount(session)}세트 · 볼륨 {fmtNum(sessionVolume(session), 0)}
        {u}
      </Text>

      <Card style={{ marginTop: 14, gap: 6 }}>
        <Text style={s.sub}>운동 전</Text>
        <Text style={s.text}>{condition.length ? condition.join(' · ') : '입력 없음'}</Text>
        <Text style={[s.sub, { marginTop: 8 }]}>운동 후</Text>
        <Text style={s.text}>
          {session.post?.sessionRpe != null ? `세션 RPE ${session.post.sessionRpe}/10` : '세션 RPE 입력 없음'}
        </Text>
        {!!session.post?.note && <Text style={s.text}>{session.post.note}</Text>}
      </Card>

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
          <Card key={entry.id} style={{ marginTop: 12 }}>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>{exerciseName(entry.exerciseId)}</Text>
              {prIds.has(entry.exerciseId) && <Text style={{ color: c.good, fontWeight: '800' }}>e1RM 신기록</Text>}
            </View>
            {!!tags && <Text style={[s.sub, { color: c.accent }]}>{tags}</Text>}
            {!!entry.note && <Text style={[s.sub, { marginTop: 2 }]}>{entry.note}</Text>}
            {entry.sets.map((set, i) => {
              const est = setE1rm(set);
              const extra = [
                set.type !== 'work' ? SET_TYPE_LABEL[set.type] : null,
                est != null ? `e1RM ${fmtNum(est)}` : null,
                est != null && allTimeBest ? `최고 대비 ${Math.round((est / allTimeBest) * 100)}%` : null,
                set.restSec != null ? `휴식 ${fmtDuration(set.restSec)}` : null,
                set.tempo ? `템포 ${set.tempo}` : null,
                set.failed ? '실패' : null,
                set.pain ? `통증: ${set.pain}` : null,
                set.note || null,
              ].filter(Boolean);
              return (
                <View key={set.id} style={{ marginTop: 8 }}>
                  <Text style={s.text}>
                    <Text style={{ color: c.sub }}>{i + 1}. </Text>
                    {fmtNum(set.weight)}
                    {u} × {set.reps ?? '-'}
                    {set.rpe != null ? `  @RPE ${set.rpe}` : ''}
                  </Text>
                  {extra.length > 0 && <Text style={[s.sub, { marginLeft: 18 }]}>{extra.join(' · ')}</Text>}
                </View>
              );
            })}
          </Card>
        );
      })}

      <Button
        label="이 기록 삭제"
        kind="danger"
        style={{ marginTop: 24 }}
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
