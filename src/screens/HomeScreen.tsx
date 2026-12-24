import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { DeloadRow } from '../components/DeloadRow';
import { Button, Icon, Num, SectionTitle, Stat, Title, notify, s, useNow } from '../components/ui';
import { backupReminder } from '../lib/backupReminder';
import { DAY_MS, sessionSetCount, sessionVolume, weekStart } from '../lib/calc';
import { sessionExerciseNames } from '../lib/describe';
import { isPaused, sessionDurationSec } from '../lib/duration';
import { fmtDate, fmtDuration, fmtInt, fmtMonthDay, fmtWeekday } from '../lib/format';
import { useBackupExport } from '../lib/useBackupExport';
import { useStore } from '../store';
import { c, r, themed } from '../theme';
import type { Session } from '../types';

const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

/** 장부 한 줄: 날짜, 한 운동, 시간·세트·볼륨 */
export function SessionRow({ session, onPress }: { session: Session; onPress: () => void }) {
  const { exerciseName, settings } = useStore();
  const names = sessionExerciseNames(session, exerciseName);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${fmtDate(session.startedAt)} 기록 보기`}
      style={({ pressed }) => [st.row, pressed && { opacity: 0.6 }]}
    >
      <View style={{ width: 64 }}>
        <Num style={{ fontSize: 26, lineHeight: 28 }}>{fmtMonthDay(session.startedAt)}</Num>
        <Text style={s.hint}>{fmtWeekday(session.startedAt)}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.text, { fontWeight: '700' }]} numberOfLines={2}>
          {names.length ? names.join(', ') : '기록된 운동 없음'}
        </Text>
        <Text style={[s.hint, { marginTop: 4 }]}>
          {session.endedAt != null && (
            <>
              <Num style={st.meta}>{fmtDuration(sessionDurationSec(session) ?? 0)}</Num>
              {'  ·  '}
            </>
          )}
          <Num style={st.meta}>{sessionSetCount(session)}</Num>세트{'  ·  '}
          <Num style={st.meta}>{fmtInt(sessionVolume(session))}</Num>
          {settings.unit}
        </Text>
      </View>
      <Icon name="chevron-forward" size={16} color={c.faint} />
    </Pressable>
  );
}

/** 오래 내보내지 않았을 때만 나오는 조용한 한 줄. 누르면 바로 내보낸다 */
function BackupRow({ now }: { now: number }) {
  const { sessions, settings } = useStore();
  const exportAll = useBackupExport();
  const [busy, setBusy] = useState(false);
  const due = backupReminder(sessions, settings.lastBackupAt, now);
  if (!due) return null;

  const onPress = async () => {
    setBusy(true);
    try {
      await exportAll();
    } catch (e) {
      notify('실패', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel="기록 내보내기"
      accessibilityState={{ disabled: busy }}
      style={({ pressed }) => [st.backup, (pressed || busy) && { opacity: 0.6 }]}
    >
      <Text style={[s.sub, { flex: 1, minWidth: 0 }]} numberOfLines={1}>
        {due.days != null ? (
          <>
            기록을 내보낸 지 <Num style={st.meta}>{due.days}</Num>일 지남
          </>
        ) : (
          <>
            기록 <Num style={st.meta}>{due.sessions}</Num>개를 아직 내보내지 않음
          </>
        )}
      </Text>
      <Text style={[s.sub, { color: c.text, fontWeight: '700' }]}>내보내기</Text>
      <Icon name="chevron-forward" size={16} color={c.faint} />
    </Pressable>
  );
}

export function HomeScreen(props: { onStart: () => void; onResume: () => void; onOpenSession: (id: string) => void }) {
  const { active, sessions, settings } = useStore();
  const now = useNow(active ? 1000 : 60000);
  const from = weekStart(now);
  const thisWeek = sessions.filter((x) => x.startedAt >= from);
  const weekVolume = thisWeek.reduce((sum, x) => sum + sessionVolume(x), 0);
  const weekSets = thisWeek.reduce((sum, x) => sum + sessionSetCount(x), 0);
  const todayIdx = Math.floor((now - from) / DAY_MS);
  const trained = new Set(thisWeek.map((x) => Math.floor((x.startedAt - from) / DAY_MS)));
  if (active) trained.add(Math.floor((active.startedAt - from) / DAY_MS));

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={[s.sub, { marginBottom: 2 }]}>{fmtDate(now)}</Text>
      <Title style={{ marginBottom: 20 }}>1RM 일지</Title>

      {active ? (
        // 진행 중인 운동은 화면에서 가장 밝은 것이어야 한다. 초크색으로 뒤집어 칠한다
        <View style={st.live}>
          <Text style={{ color: c.ink, fontSize: 13, fontWeight: '800' }}>{isPaused(active) ? '일시 중지한 운동' : '진행 중인 운동'}</Text>
          <Num bold style={{ color: c.ink, fontSize: 64, lineHeight: 66, marginTop: 2 }}>
            {fmtDuration(sessionDurationSec(active, now))}
          </Num>
          <Text style={{ color: c.ink, opacity: 0.7, fontSize: 13, marginBottom: 14 }}>
            운동 {active.exercises.length}개 · 완료한 세트{' '}
            {active.exercises.reduce((n, x) => n + x.sets.filter((v) => v.done).length, 0)}개
          </Text>
          <Button label="이어서 기록" kind="ink" large onPress={props.onResume} />
        </View>
      ) : (
        <>
          <Button label="운동 시작" large onPress={props.onStart} />
          <BackupRow now={now} />
          <DeloadRow now={now} />
        </>
      )}

      <SectionTitle>이번 주</SectionTitle>
      <View style={[s.row, { gap: 6, marginBottom: 18 }]}>
        {WEEKDAYS.map((d, i) => {
          const done = trained.has(i);
          const today = i === todayIdx;
          return (
            <View key={d} style={{ flex: 1, gap: 6 }}>
              <View
                style={[
                  st.day,
                  done && { backgroundColor: c.text },
                  today && !done && { borderWidth: 1.5, borderColor: c.text, backgroundColor: 'transparent' },
                ]}
              >
                {done && <Icon name="checkmark-sharp" size={18} color={c.ink} />}
              </View>
              <Text style={[s.hint, { textAlign: 'center' }, today && { color: c.text, fontWeight: '800' }]}>{d}</Text>
            </View>
          );
        })}
      </View>
      <View style={s.row}>
        <Stat value={String(thisWeek.length)} unit="회" label="운동 횟수" />
        <Stat value={String(weekSets)} label="세트" style={{ flex: 0.7 }} />
        <Stat value={fmtInt(weekVolume)} unit={settings.unit} label="볼륨" style={{ flex: 1.3 }} />
      </View>

      <SectionTitle>최근 기록</SectionTitle>
      {sessions.length === 0 ? (
        <Text style={s.sub}>아직 기록이 없습니다. 운동을 시작해 첫 기록을 남겨 보세요.</Text>
      ) : (
        sessions.slice(0, 3).map((x) => <SessionRow key={x.id} session={x} onPress={() => props.onOpenSession(x.id)} />)
      )}
    </ScrollView>
  );
}

const st = themed(() => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: c.border,
  },
  meta: { fontSize: 15, color: c.sub },
  backup: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, marginTop: 8 },
  live: { backgroundColor: c.text, borderRadius: r.md, padding: 16 },
  day: { height: 36, borderRadius: r.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: c.card },
}));
