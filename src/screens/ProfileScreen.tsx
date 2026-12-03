import React, { useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SwipeRow } from '../components/SwipeRow';
import { Button, IconButton, Label, Num, NumInput, SectionTitle, Stat, Title, UnitInput, s } from '../components/ui';
import { fmtNum } from '../lib/format';
import { BodyField, bodyDelta, dateKeyFromParts, fmtDateKey, fmtDelta, replaceBodyRecord, upsertBodyRecord } from '../lib/profile';
import type { BodyRecord } from '../types';
import { useStore } from '../store';
import { c, themed } from '../theme';

/** 설정 안의 프로필. 키는 적는 대로 저장하고, 체중과 골격근량은 날짜를 붙여 기록으로 쌓는다 */
export function ProfileScreen(props: { onBack: () => void }) {
  const { settings, setSettings } = useStore();
  const u = settings.unit;
  const log = settings.bodyLog ?? [];

  const [now] = useState(Date.now());
  const today = new Date(now);
  const [year, setYear] = useState<number | null>(today.getFullYear());
  const [month, setMonth] = useState<number | null>(today.getMonth() + 1);
  const [day, setDay] = useState<number | null>(today.getDate());
  const [weight, setWeight] = useState<number | null>(null);
  const [muscle, setMuscle] = useState<number | null>(null);

  // 고치는 중인 기록의 원래 날짜. null이면 새로 적는 중이다
  const [editing, setEditing] = useState<string | null>(null);
  // 밀어서 버튼이 드러나 있는 줄의 날짜
  const [openRow, setOpenRow] = useState<string | null>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const date = dateKeyFromParts(year, month, day, now);
  const hasValue = weight != null || muscle != null;
  const exists = date != null && date !== editing && log.some((x) => x.date === date);

  const setDate = (d: Date) => {
    setYear(d.getFullYear());
    setMonth(d.getMonth() + 1);
    setDay(d.getDate());
  };
  const reset = () => {
    setEditing(null);
    setDate(today);
    setWeight(null);
    setMuscle(null);
  };

  const save = () => {
    if (!date || !hasValue) return;
    const rec = { date, weight, muscle };
    setSettings({ ...settings, bodyLog: editing ? replaceBodyRecord(log, editing, rec) : upsertBodyRecord(log, rec) });
    reset();
  };

  // 적어 둔 기록을 위의 입력 칸으로 불러와 고친다
  const edit = (x: BodyRecord) => {
    const [y, m, d] = x.date.split('-').map(Number);
    setEditing(x.date);
    setDate(new Date(y, m - 1, d));
    setWeight(x.weight);
    setMuscle(x.muscle);
    scroll.current?.scrollTo({ y: 0, animated: true });
  };

  const remove = (key: string) => {
    setSettings({ ...settings, bodyLog: log.filter((v) => v.date !== key) });
    setOpenRow(null);
    if (editing === key) reset();
  };

  // 가장 최근 값과, 그 값을 적은 기록의 변화량
  const summary = (field: BodyField, name: string) => {
    const i = log.findIndex((x) => x[field] != null);
    const d = i < 0 ? null : bodyDelta(log, i, field);
    return (
      <Stat
        value={i < 0 ? '-' : fmtNum(log[i][field], 2)}
        unit={i < 0 ? undefined : u}
        label={d == null ? name : `${name} · 지난 기록보다 ${fmtDelta(d)}`}
      />
    );
  };

  const cell = (i: number, field: BodyField) => {
    const v = log[i][field];
    const d = bodyDelta(log, i, field);
    return (
      <View style={{ flex: 1, minWidth: 0 }}>
        <Num style={{ fontSize: 20, lineHeight: 22, color: v == null ? c.faint : c.text }}>{v == null ? '-' : fmtNum(v, 2)}</Num>
        <Text style={[s.hint, { color: c.faint }]}>{d == null ? ' ' : fmtDelta(d)}</Text>
      </View>
    );
  };

  return (
    <ScrollView ref={scroll} contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <IconButton name="chevron-back" label="뒤로" onPress={props.onBack} color={c.text} size={26} style={{ marginLeft: -10 }} />
      <Title>프로필</Title>

      <SectionTitle>키</SectionTitle>
      <UnitInput
        label="키"
        unit="cm"
        value={settings.height ?? null}
        onChange={(v) => setSettings({ ...settings, height: v })}
        placeholder="-"
      />

      <SectionTitle right={`기록 ${log.length}개`}>체중과 골격근량</SectionTitle>
      <View style={[s.row, { gap: 12, alignItems: 'flex-start' }]}>
        {summary('weight', '체중')}
        {summary('muscle', '골격근량')}
      </View>

      <View style={{ marginTop: 24, gap: 16 }}>
        <View>
          <Label>{editing ? `${fmtDateKey(editing)} 기록 고치는 중 · 잰 날짜` : '잰 날짜'}</Label>
          <View style={[s.row, { gap: 8 }]}>
            <View style={{ flex: 1.4, minWidth: 0 }}>
              <NumInput label="년" integer value={year} onChange={setYear} placeholder="년" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <NumInput label="월" integer value={month} onChange={setMonth} placeholder="월" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <NumInput label="일" integer value={day} onChange={setDay} placeholder="일" />
            </View>
          </View>
        </View>
        <View style={[s.row, { gap: 8 }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Label>체중 ({u})</Label>
            <NumInput label="체중" value={weight} onChange={setWeight} placeholder="-" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Label>골격근량 ({u})</Label>
            <NumInput label="골격근량" value={muscle} onChange={setMuscle} placeholder="-" />
          </View>
        </View>
        <Text style={[s.hint, !date && { color: c.warn }]}>
          {!date
            ? '없는 날짜이거나 오늘보다 뒤입니다.'
            : editing
              ? exists
                ? '옮기려는 날짜에 적어 둔 기록이 있습니다. 그 기록을 대신합니다.'
                : '비운 항목은 기록에서 지워집니다.'
              : exists
                ? '이 날짜에 적어 둔 기록이 있습니다. 새로 적은 항목만 바뀝니다.'
                : '둘 중 하나만 적어도 됩니다. 지난 날짜로도 적을 수 있습니다.'}
        </Text>
        <Button label={editing ? '고친 내용 저장' : '기록 추가'} disabled={!date || !hasValue} onPress={save} />
        {!!editing && <Button label="고치기 취소" kind="ghost" onPress={reset} style={{ marginTop: -8 }} />}
      </View>

      {log.length > 0 && (
        <View style={{ marginTop: 28 }}>
          <View style={s.headRule} />
          <View style={[s.row, { marginTop: 6, gap: 8 }]}>
            <Text style={[st.colHead, { width: 92 }]}>날짜</Text>
            <Text style={[st.colHead, { flex: 1 }]}>체중 {u}</Text>
            <Text style={[st.colHead, { flex: 1 }]}>골격근량 {u}</Text>
          </View>
          {log.map((x, i) => (
            <SwipeRow
              key={x.date}
              label={`${fmtDateKey(x.date)} 기록`}
              open={openRow === x.date}
              onOpenChange={(open) => setOpenRow(open ? x.date : null)}
              onEdit={() => edit(x)}
              onDelete={() => remove(x.date)}
            >
              <View style={st.row}>
                <Num style={{ width: 92, fontSize: 18, color: x.date === editing ? c.text : c.sub }}>{fmtDateKey(x.date)}</Num>
                {cell(i, 'weight')}
                {cell(i, 'muscle')}
              </View>
            </SwipeRow>
          ))}
          <Text style={[s.hint, { marginTop: 10, color: c.faint }]}>
            줄을 왼쪽으로 밀면 고치거나 지울 수 있습니다. 끝까지 밀면 바로 지워집니다.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const st = themed(() => ({
  colHead: { color: c.faint, fontSize: 11, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 56,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderColor: c.border,
  },
}));
