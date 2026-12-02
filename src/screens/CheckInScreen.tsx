import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Icon, IconButton, Label, Num, NumInput, Scale, SectionTitle, TextField, Title, s } from '../components/ui';
import { RPE_VALUES } from '../data/exercises';
import { sessionExerciseNames } from '../lib/describe';
import { fmtDate, fmtMonthDay, fmtWeekday } from '../lib/format';
import { EMPTY_PLAN, carriedPlan, isSameWeekdayLastWeek, planFromSession, planLabel } from '../lib/plan';
import { useStore } from '../store';
import { c } from '../theme';
import type { PreCheck, SessionPlan } from '../types';

const ONE_TO_FIVE = [1, 2, 3, 4, 5];
/** 불러올 수 있게 보여 주는 최근 기록 수 */
const RECENT = 4;

export function CheckInScreen(props: { onStarted: () => void; onCancel: () => void }) {
  const { sessions, settings, startSession, exerciseName } = useStore();
  const [now] = useState(Date.now());
  const lastWeight = sessions.find((x) => x.pre.bodyWeight != null)?.pre.bodyWeight ?? null;
  const [pre, setPre] = useState<PreCheck>({
    sleepHours: null,
    fatigue: null,
    soreness: null,
    stress: null,
    bodyWeight: lastWeight,
  });
  const set = (patch: Partial<PreCheck>) => setPre((p) => ({ ...p, ...patch }));

  // 블록은 여러 주에 걸치므로 지난 기록의 이름을 이어받는다
  const [plan, setPlan] = useState<SessionPlan>({ ...EMPTY_PLAN, block: sessions[0]?.plan?.block ?? '' });
  const [sourceId, setSourceId] = useState<string | null>(null);
  const recent = sessions.slice(0, RECENT);
  const source = recent.find((x) => x.id === sourceId) ?? null;

  const pick = (id: string) => {
    if (id === sourceId) {
      setSourceId(null);
      return;
    }
    const next = recent.find((x) => x.id === id);
    if (!next) return;
    setSourceId(id);
    // 목표 RPE, 블록, 운동일 이름을 이어받는다. 이미 적은 주차 이름은 그대로 둔다
    setPlan((p) => ({ ...carriedPlan(next), week: p.week }));
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <IconButton name="close" label="취소" onPress={props.onCancel} color={c.text} size={26} style={{ marginLeft: -8 }} />
      <Title>운동 전</Title>
      <Text style={[s.sub, { marginTop: 4 }]}>비워 둔 항목은 기록하지 않습니다.</Text>

      <SectionTitle>오늘 계획</SectionTitle>
      {recent.length > 0 && (
        <View style={{ marginBottom: 20 }}>
          <Label>지난 운동을 오늘 계획으로 불러오기</Label>
          {recent.map((x) => {
            const on = x.id === sourceId;
            const names = sessionExerciseNames(x, exerciseName);
            const sets = x.exercises.reduce((n, e) => n + e.sets.length, 0);
            const label = planLabel(x.plan);
            return (
              <Pressable
                key={x.id}
                accessibilityRole="button"
                accessibilityLabel={`${fmtDate(x.startedAt)} 운동 불러오기`}
                accessibilityState={{ selected: on }}
                onPress={() => pick(x.id)}
                style={st.source}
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
                    {[isSameWeekdayLastWeek(x.startedAt, now) ? '지난주 같은 요일' : null, label || null, `${sets}세트`]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                {on && <Icon name="checkmark-sharp" size={24} color={c.text} />}
              </Pressable>
            );
          })}
          <Text style={[s.hint, { marginTop: 8 }]}>
            {source
              ? '무게와 횟수를 계획으로 가져옵니다. 수행 여부, RPE, 메모는 가져오지 않습니다.'
              : '고르지 않으면 빈 운동으로 시작합니다.'}
          </Text>
        </View>
      )}

      <Label>목표 RPE (오늘 운동 공통)</Label>
      <Scale
        label="목표 RPE"
        values={RPE_VALUES}
        columns={5}
        value={plan.targetRpe}
        onChange={(v) => setPlan((p) => ({ ...p, targetRpe: v }))}
      />

      <View style={[s.row, { gap: 8, marginTop: 20 }]}>
        {(
          [
            ['block', '블록', '예: 근비대'],
            ['week', '주차', '예: 3주차'],
            ['day', '운동일', '예: 하체'],
          ] as const
        ).map(([key, name, hint]) => (
          <View key={key} style={{ flex: 1, minWidth: 0 }}>
            <Label>{name}</Label>
            <TextField
              label={name}
              value={plan[key]}
              onChange={(v) => setPlan((p) => ({ ...p, [key]: v }))}
              placeholder={hint}
              style={{ minWidth: 0, paddingHorizontal: 10 }}
            />
          </View>
        ))}
      </View>

      <SectionTitle>컨디션</SectionTitle>
      <View style={{ gap: 22 }}>
        <View style={[s.row, { gap: 12 }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Label>수면 시간 (시간)</Label>
            <NumInput label="수면 시간" value={pre.sleepHours} onChange={(v) => set({ sleepHours: v })} placeholder="7.5" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Label>체중 ({settings.unit})</Label>
            <NumInput label="체중" value={pre.bodyWeight} onChange={(v) => set({ bodyWeight: v })} placeholder="-" />
          </View>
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
          const trimmed = { ...plan, block: plan.block.trim(), week: plan.week.trim(), day: plan.day.trim() };
          startSession(pre, trimmed, source ? planFromSession(source) : []);
          props.onStarted();
        }}
      />
    </ScrollView>
  );
}

const st = StyleSheet.create({
  source: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 56,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: c.border,
  },
});
