import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, Chip, Icon, IconButton, Label, Num, NumInput, Scale, SectionTitle, Title, s } from '../components/ui';
import { sessionExerciseNames } from '../lib/describe';
import { fmtDate, fmtMonthDay, fmtWeekday } from '../lib/format';
import { modeOf } from '../lib/mode';
import { isSameWeekdayLastWeek, planFromSession } from '../lib/plan';
import { planFromPrograms } from '../lib/program';
import { useStore } from '../store';
import { c, themed } from '../theme';
import type { PreCheck } from '../types';

const ONE_TO_FIVE = [1, 2, 3, 4, 5];
/** 불러올 수 있게 보여 주는 최근 기록 수 */
const RECENT = 4;

export function CheckInScreen(props: { onStarted: () => void; onCancel: () => void }) {
  const { sessions, startSession, exerciseName, exerciseById, programs, settings } = useStore();
  const [now] = useState(Date.now());
  const [pre, setPre] = useState<PreCheck>({
    sleepHours: null,
    fatigue: null,
    soreness: null,
    stress: null,
  });
  const set = (patch: Partial<PreCheck>) => setPre((p) => ({ ...p, ...patch }));

  const [sourceId, setSourceId] = useState<string | null>(null);
  const recent = sessions.slice(0, RECENT);
  const source = recent.find((x) => x.id === sourceId) ?? null;

  // 오늘 할 프로그램. 여러 개를 고르면 함께 한다
  const [picked, setPicked] = useState<string[]>([]);
  const chosen = programs.filter((p) => picked.includes(p.id));
  const plan = chosen.length ? planFromPrograms(chosen, sessions, settings, (id) => modeOf(exerciseById(id)).bodyweight) : null;

  // 프로그램과 지난 운동은 함께 고르지 않는다
  const pickSource = (id: string) => {
    setSourceId(id === sourceId ? null : id);
    setPicked([]);
  };
  const togglePicked = (id: string) => {
    setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
    setSourceId(null);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <IconButton name="close" label="취소" onPress={props.onCancel} color={c.text} size={26} style={{ marginLeft: -8 }} />
      <Title>운동 전</Title>
      <Text style={[s.sub, { marginTop: 4 }]}>비워 둔 항목은 기록하지 않습니다.</Text>

      {(recent.length > 0 || programs.length > 0) && (
        <View>
          <SectionTitle>오늘 계획</SectionTitle>
          {programs.length > 0 && (
            <View style={{ marginBottom: 18 }}>
              <Label>프로그램</Label>
              <View style={st.chips}>
                {programs.map((p) => (
                  <Chip key={p.id} label={p.name} active={picked.includes(p.id)} onPress={() => togglePicked(p.id)} />
                ))}
              </View>
            </View>
          )}
          {recent.length > 0 && <Label>지난 운동을 오늘 계획으로 불러오기</Label>}
          {recent.map((x) => {
            const on = x.id === sourceId;
            const names = sessionExerciseNames(x, exerciseName);
            const sets = x.exercises.reduce((n, e) => n + e.sets.length, 0);
            return (
              <Pressable
                key={x.id}
                accessibilityRole="button"
                accessibilityLabel={`${fmtDate(x.startedAt)} 운동 불러오기`}
                accessibilityState={{ selected: on }}
                onPress={() => pickSource(x.id)}
                style={[st.source, st.block]}
              >
                <View style={{ width: 60 }}>
                  <Num style={{ fontSize: 22, lineHeight: 24, color: on ? c.text : c.sub }}>{fmtMonthDay(x.startedAt)}</Num>
                  <Text style={s.hint}>{fmtWeekday(x.startedAt)}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[s.text, { fontWeight: '700', color: on ? c.text : c.sub }]} numberOfLines={1}>
                    {names.join(', ') || '기록된 운동 없음'}
                  </Text>
                  <Text style={[s.hint, { marginTop: 2, color: c.faint }]} numberOfLines={1}>
                    {[isSameWeekdayLastWeek(x.startedAt, now) ? '지난주 같은 요일' : null, `${sets}세트`]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                {on && <Icon name="checkmark-sharp" size={24} color={c.text} />}
              </Pressable>
            );
          })}
          <Text style={[s.hint, { marginTop: 8, lineHeight: 18 }]}>
            {plan
              ? `${plan.map((x) => exerciseName(x.exerciseId)).join(', ')} · ${plan.reduce((n, x) => n + x.sets.length, 0)}세트. 무게는 운동마다 지난 기록에서 이어받습니다.`
              : source
                ? '무게와 횟수를 계획으로 가져옵니다. 수행 여부, RPE, 메모는 가져오지 않습니다.'
                : '고르지 않으면 빈 운동으로 시작합니다.'}
          </Text>
        </View>
      )}

      <SectionTitle>컨디션</SectionTitle>
      <View style={{ gap: 22 }}>
        <View style={{ width: '50%' }}>
          <Label>수면 시간 (시간)</Label>
          <NumInput label="수면 시간" value={pre.sleepHours} onChange={(v) => set({ sleepHours: v })} placeholder="7.5" />
        </View>
        <View>
          <Label>피로도</Label>
          <Scale label="피로도" values={ONE_TO_FIVE} value={pre.fatigue} onChange={(v) => set({ fatigue: v })} ends={['가뿐함', '매우 피곤']} />
        </View>
        <View>
          <Label>근육통</Label>
          <Scale label="근육통" values={ONE_TO_FIVE} value={pre.soreness} onChange={(v) => set({ soreness: v })} ends={['없음', '심함']} />
        </View>
        <View>
          <Label>스트레스</Label>
          <Scale label="스트레스" values={ONE_TO_FIVE} value={pre.stress} onChange={(v) => set({ stress: v })} ends={['낮음', '높음']} />
        </View>
      </View>

      <Button
        label="운동 시작"
        large
        style={{ marginTop: 28 }}
        onPress={() => {
          if (plan) startSession(pre, plan, { programIds: chosen.map((p) => p.id) });
          else startSession(pre, source ? planFromSession(source) : []);
          props.onStarted();
        }}
      />
    </ScrollView>
  );
}

const st = themed(() => ({
  source: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 56,
    paddingVertical: 8,
  },
  block: { borderBottomWidth: 1, borderColor: c.border },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
}));
