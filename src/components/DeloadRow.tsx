import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { DELOAD_SNOOZE_DAYS, JUMP_BASE_WEEKS } from '../lib/autoregRules';
import { EFFECTIVE_RPE } from '../lib/calc';
import { deloadSuggestion, signalText } from '../lib/deload';
import { modeOf } from '../lib/mode';
import { useStore } from '../store';
import { c, themed } from '../theme';
import { Button, Icon, Label, Num, Sheet, s } from './ui';

/** 피로 신호가 겹쳤을 때만 홈에 나오는 조용한 한 줄. 누르면 까닭과 가벼운 주의 예를 보여 준다 */
export function DeloadRow({ now }: { now: number }) {
  const { sessions, settings, setSettings, exerciseById, exerciseName } = useStore();
  const [open, setOpen] = useState(false);
  const dismissedAt = settings.deloadDismissedAt;
  const due = useMemo(
    () => deloadSuggestion(sessions, (id) => modeOf(exerciseById(id)), dismissedAt, now),
    [sessions, exerciseById, dismissedAt, now],
  );
  if (!due) return null;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="가벼운 주 제안 보기"
        style={({ pressed }) => [st.row, pressed && { opacity: 0.6 }]}
      >
        <Text style={[s.sub, { flex: 1, minWidth: 0 }]} numberOfLines={1}>
          피로가 쌓였을 수 있는 신호 <Num style={{ fontSize: 15, color: c.sub }}>{due.signals.length}</Num>개
        </Text>
        <Text style={[s.sub, { color: c.text, fontWeight: '700' }]}>가벼운 주</Text>
        <Icon name="chevron-forward" size={16} color={c.faint} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title="가벼운 주 제안">
        <Label>겹친 신호</Label>
        {due.signals.map((x) => (
          <Text key={x.kind} style={[s.text, st.signal]}>
            {signalText(x, settings.unit, exerciseName)}
          </Text>
        ))}
        <Label style={{ marginTop: 20 }}>가벼운 주의 예</Label>
        <Text>
          <Num bold style={{ fontSize: 40, lineHeight: 42 }}>
            {due.lightSets}
          </Num>
          <Text style={s.sub}> 세트 (최근 7일 앞 {JUMP_BASE_WEEKS}주의 주 평균 {Math.round(due.usualSets)}세트의 절반)</Text>
        </Text>
        <Text style={[s.text, { marginTop: 8, lineHeight: 22 }]}>
          한 주 동안 같은 운동을 하되 세트 수를 절반쯤으로 줄이고, RPE {EFFECTIVE_RPE}을 넘기지 않는 무게로 합니다.
        </Text>
        <Text style={[s.sub, { marginTop: 12, lineHeight: 19 }]}>
          적은 기록만 보고 정한 규칙이라 틀릴 수 있습니다. 계획과 프로그램은 바뀌지 않습니다.
        </Text>
        <Button
          label={`${DELOAD_SNOOZE_DAYS / 7}주 동안 보지 않기`}
          kind="secondary"
          style={{ marginTop: 18 }}
          onPress={() => {
            setOpen(false);
            setSettings({ ...settings, deloadDismissedAt: Date.now() });
          }}
        />
      </Sheet>
    </>
  );
}

const st = themed(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  signal: { lineHeight: 22, paddingVertical: 10, borderTopWidth: 1, borderColor: c.border },
}));
