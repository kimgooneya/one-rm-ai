import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  Text,
  TextInput,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { c, f, r, themed } from '../theme';

export function confirm(title: string, message: string, okLabel: string, onOk: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onOk();
    return;
  }
  Alert.alert(title, message, [
    { text: '취소', style: 'cancel' },
    { text: okLabel, style: 'destructive', onPress: onOk },
  ]);
}

export function notify(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function Icon(props: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={props.name} size={props.size ?? 20} color={props.color ?? c.text} />;
}

/** 짧은 진동. 웹에서는 아무 일도 하지 않는다 */
export function haptic(kind: 'tap' | 'success') {
  if (Platform.OS === 'web') return;
  const p =
    kind === 'success'
      ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  p.catch(() => {});
}

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/**
 * 숫자 전용 글꼴로 쓰는 글자. 한글과 섞을 때는 한글 Text 안에 Num을 넣는다.
 * 글꼴 파일이 굵기를 정하므로 fontWeight를 주지 않는다.
 */
export function Num(props: { children: React.ReactNode; style?: StyleProp<TextStyle>; bold?: boolean }) {
  return <Text style={[s.num, props.bold && { fontFamily: f.numBold }, props.style]}>{props.children}</Text>;
}

type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger' | 'ink';

export function Button(props: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  small?: boolean;
  large?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const kind = props.kind ?? 'primary';
  const color = kind === 'primary' ? c.ink : kind === 'danger' ? c.heat : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [
        s.btn,
        props.small && s.btnSmall,
        props.large && s.btnLarge,
        kind === 'primary' && { backgroundColor: c.text },
        kind === 'ink' && { backgroundColor: c.ink },
        kind === 'secondary' && { backgroundColor: c.cardAlt },
        kind === 'danger' && { borderWidth: 1, borderColor: c.border },
        (pressed || props.disabled) && { opacity: 0.5 },
        props.style,
      ]}
    >
      {props.icon && <Icon name={props.icon} size={props.small ? 16 : props.large ? 22 : 18} color={color} />}
      <Text style={[s.btnText, { color }, props.small && { fontSize: 14 }, props.large && { fontSize: 18 }]}>
        {props.label}
      </Text>
    </Pressable>
  );
}

export function Card(props: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, props.style]}>{props.children}</View>;
}

export function Title(props: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.title, props.style]}>{props.children}</Text>;
}

export function Label(props: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.label, props.style]}>{props.children}</Text>;
}

/** 구역 이름과 그 옆으로 이어지는 괘선 */
export function SectionTitle(props: { children: React.ReactNode; right?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.sectionRow, props.style]}>
      <Text style={s.section}>{props.children}</Text>
      <View style={s.sectionRule} />
      {!!props.right && <Text style={s.hint}>{props.right}</Text>}
    </View>
  );
}

export function Chip(props: { label: string; active?: boolean; onPress?: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: !!props.active }}
      onPress={props.onPress}
      style={[s.chip, props.active && s.selected, props.style]}
    >
      <Text style={[s.chipText, props.active && { color: c.ink }]}>{props.label}</Text>
    </Pressable>
  );
}

/** 여러 값 중 하나를 고르는 버튼 줄. 같은 값을 다시 누르면 선택이 해제된다 */
export function Scale(props: {
  values: number[];
  value: number | null;
  onChange: (v: number | null) => void;
  label: string;
  /** 한 줄에 놓을 버튼 수. 줄을 꽉 채워 같은 너비로 나눈다 */
  columns?: number;
  /** 양 끝 값의 뜻 */
  ends?: [string, string];
}) {
  const columns = props.columns ?? props.values.length;
  return (
    <View>
      <View style={s.scaleRow}>
        {props.values.map((v) => (
          <View key={v} style={{ width: `${100 / columns}%`, padding: 3 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${props.label} ${v}`}
              accessibilityState={{ selected: props.value === v }}
              onPress={() => props.onChange(props.value === v ? null : v)}
              style={[s.scaleBtn, props.value === v && s.selected]}
            >
              <Num style={[s.scaleText, props.value === v && { color: c.ink }]}>{v}</Num>
            </Pressable>
          </View>
        ))}
      </View>
      {props.ends && (
        <View style={[s.row, { justifyContent: 'space-between', marginTop: 4 }]}>
          <Text style={s.hint}>{props.ends[0]}</Text>
          <Text style={s.hint}>{props.ends[1]}</Text>
        </View>
      )}
    </View>
  );
}

/** 큰 숫자, 작은 단위, 그 아래 이름 */
export function Stat(props: {
  value: string;
  unit?: string;
  label: string;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ flex: 1, minWidth: 0 }, props.style]}>
      <Text numberOfLines={1}>
        <Num bold style={[s.statValue, props.color ? { color: props.color } : null]}>
          {props.value}
        </Num>
        {!!props.unit && <Text style={s.statUnit}> {props.unit}</Text>}
      </Text>
      <Text style={s.hint}>{props.label}</Text>
    </View>
  );
}

/** 아이콘만 있는 버튼 */
/** 신기록 표시. 달아오른 색은 여기에만 쓴다 */
export function PrBadge(props: { label: string; small?: boolean }) {
  return <Text style={[s.prBadge, props.small && s.prBadgeSmall]}>{props.label}</Text>;
}

export function IconButton(props: {
  name: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  size?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: !!props.disabled }}
      disabled={props.disabled}
      onPress={props.onPress}
      hitSlop={6}
      style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.5 }, props.disabled && { opacity: 0.25 }, props.style]}
    >
      <Icon name={props.name} size={props.size ?? 22} color={props.color ?? c.sub} />
    </Pressable>
  );
}

/**
 * −/+ 버튼으로 값을 바꾸는 칸. caption은 숫자 앞에 붙는 한글 이름.
 * step을 주면 버튼에 "−30초", "+30초"처럼 한 번에 바뀌는 양을 적는다.
 */
export function Stepper(props: {
  label: string;
  caption?: string;
  value: string;
  onMinus: () => void;
  onPlus: () => void;
  step?: string;
  /** 가로를 꽉 채우고 버튼을 양 끝에 둔다 */
  fill?: boolean;
}) {
  const btn = (sign: '−' | '+', name: IconName, label: string, onPress: () => void) =>
    props.step ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        hitSlop={6}
        style={({ pressed }) => [s.stepTextBtn, pressed && { opacity: 0.5 }]}
      >
        <Text style={s.stepBtnText}>
          {sign}
          {props.step}
        </Text>
      </Pressable>
    ) : (
      <IconButton name={name} label={label} onPress={onPress} style={s.stepBtn} color={c.text} size={18} />
    );
  return (
    <View style={[s.row, { gap: 4 }]}>
      {btn('−', 'remove', `${props.label} 줄이기`, props.onMinus)}
      <Text style={[s.stepText, props.fill && { flex: 1, minWidth: 0 }]}>
        {props.caption ? `${props.caption} ` : ''}
        <Num style={{ fontSize: 22 }}>{props.value}</Num>
      </Text>
      {btn('+', 'add', `${props.label} 늘리기`, props.onPlus)}
    </View>
  );
}

function parseNum(text: string): number | null {
  const t = text.replace(',', '.').trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** 숫자 입력. "62."처럼 입력 중인 글자를 유지하려고 글자 상태를 따로 둔다 */
export function NumInput(props: {
  value: number | null;
  onChange: (v: number | null) => void;
  placeholder?: string;
  integer?: boolean;
  label: string;
  style?: StyleProp<TextStyle>;
}) {
  const [text, setText] = useState(props.value == null ? '' : String(props.value));
  useEffect(() => {
    if (parseNum(text) !== props.value) setText(props.value == null ? '' : String(props.value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.value]);
  return (
    <TextInput
      accessibilityLabel={props.label}
      value={text}
      onChangeText={(t) => {
        const cleaned = props.integer ? t.replace(/[^0-9]/g, '') : t.replace(/[^0-9.,]/g, '');
        setText(cleaned);
        props.onChange(parseNum(cleaned));
      }}
      keyboardType={props.integer ? 'number-pad' : 'decimal-pad'}
      placeholder={props.placeholder}
      placeholderTextColor={c.faint}
      selectTextOnFocus
      style={[s.input, s.numInput, props.style]}
    />
  );
}

/** 숫자 칸 옆에 단위를 붙인 입력. 체중이나 증량 폭처럼 숫자 하나를 적을 때 쓴다 */
export function UnitInput(props: {
  value: number | null;
  onChange: (v: number | null) => void;
  unit: string;
  label: string;
  placeholder?: string;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <NumInput label={props.label} value={props.value} onChange={props.onChange} placeholder={props.placeholder} style={{ width: 132 }} />
      <Text style={s.statUnit}>{props.unit}</Text>
    </View>
  );
}

export function TextField(props: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  label: string;
  multiline?: boolean;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <TextInput
      accessibilityLabel={props.label}
      value={props.value}
      onChangeText={props.onChange}
      placeholder={props.placeholder}
      placeholderTextColor={c.faint}
      multiline={props.multiline}
      style={[s.input, props.multiline && { minHeight: 72, textAlignVertical: 'top' }, props.style]}
    />
  );
}

/** 화면 아래에서 올라오는 선택 창 */
export function Sheet(props: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose}>
      {/* Modal은 App.tsx의 KeyboardAvoidingView 바깥에 그려지므로 여기서 따로 키보드를 피한다 */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={s.backdrop} onPress={props.onClose} accessibilityLabel="닫기" />
        <View style={s.sheet}>
          <View style={s.sheetHead}>
            <Text style={[s.sheetTitle, { flex: 1 }]} numberOfLines={1}>
              {props.title}
            </Text>
            <Button label="닫기" kind="ghost" small onPress={props.onClose} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingBottom: 24 }}
          >
            {props.children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export const s = themed(() => ({
  num: { fontFamily: f.num, color: c.text, fontVariant: ['tabular-nums'] },
  btn: {
    minHeight: 48,
    borderRadius: r.sm,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  btnSmall: { minHeight: 38, paddingHorizontal: 12 },
  btnLarge: { minHeight: 58 },
  btnText: { color: c.text, fontSize: 16, fontWeight: '800' },
  card: { backgroundColor: c.card, borderRadius: r.md, padding: 16 },
  title: { color: c.text, fontSize: 30, fontWeight: '900', letterSpacing: -0.8 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 32, marginBottom: 12 },
  section: { color: c.text, fontSize: 14, fontWeight: '800' },
  sectionRule: { flex: 1, height: 1, backgroundColor: c.border },
  label: { color: c.sub, fontSize: 13, fontWeight: '700', marginBottom: 8 },
  hint: { color: c.sub, fontSize: 12 },
  statValue: { fontSize: 32, lineHeight: 34 },
  statUnit: { color: c.sub, fontSize: 13, fontWeight: '700' },
  iconBtn: { width: 40, height: 40, borderRadius: r.sm, alignItems: 'center', justifyContent: 'center' },
  stepBtn: { width: 38, height: 38, backgroundColor: c.cardAlt },
  stepTextBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: r.sm, justifyContent: 'center', backgroundColor: c.cardAlt },
  stepBtnText: { color: c.text, fontSize: 15, fontWeight: '800' },
  stepText: { color: c.sub, fontSize: 13, fontWeight: '700', minWidth: 84, textAlign: 'center' },
  chip: {
    paddingHorizontal: 14,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: r.sm,
    backgroundColor: c.cardAlt,
  },
  /** 선택된 것은 초크로 칠한다 */
  selected: { backgroundColor: c.text },
  chipText: { color: c.sub, fontSize: 14, fontWeight: '700' },
  scaleRow: { flexDirection: 'row', flexWrap: 'wrap', margin: -3 },
  scaleBtn: { height: 48, borderRadius: r.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: c.cardAlt },
  scaleText: { color: c.sub, fontSize: 22 },
  input: {
    minHeight: 48,
    borderRadius: r.sm,
    backgroundColor: c.cardAlt,
    color: c.text,
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  numInput: { fontFamily: f.num, fontSize: 22, textAlign: 'center', fontVariant: ['tabular-nums'] },
  backdrop: { flex: 1, backgroundColor: c.scrim },
  sheet: {
    maxHeight: '82%',
    backgroundColor: c.card,
    borderTopLeftRadius: r.sheet,
    borderTopRightRadius: r.sheet,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 2,
    borderColor: c.text,
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  sheetTitle: { color: c.text, fontSize: 18, fontWeight: '900' },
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
  prBadgeSmall: { fontSize: 11, paddingHorizontal: 5, paddingVertical: 1 },
  /** 운동 이름과 그 아래 굵은 초크 줄. 장부의 머리줄 역할 */
  exName: { color: c.text, fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  headRule: { height: 2, backgroundColor: c.text, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { color: c.text, fontSize: 15 },
  sub: { color: c.sub, fontSize: 13 },
}));
