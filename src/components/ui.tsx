import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { c } from '../theme';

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

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button(props: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const kind = props.kind ?? 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [
        s.btn,
        props.small && s.btnSmall,
        kind === 'primary' && { backgroundColor: c.accent },
        kind === 'secondary' && { backgroundColor: c.cardAlt, borderWidth: 1, borderColor: c.border },
        kind === 'danger' && { backgroundColor: 'transparent', borderWidth: 1, borderColor: c.danger },
        (pressed || props.disabled) && { opacity: 0.5 },
        props.style,
      ]}
    >
      <Text
        style={[
          s.btnText,
          props.small && { fontSize: 14 },
          kind === 'ghost' && { color: c.accent },
          kind === 'danger' && { color: c.danger },
        ]}
      >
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

export function Chip(props: { label: string; active?: boolean; onPress?: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: !!props.active }}
      onPress={props.onPress}
      style={[s.chip, props.active && s.chipActive, props.style]}
    >
      <Text style={[s.chipText, props.active && { color: c.text }]}>{props.label}</Text>
    </Pressable>
  );
}

/** 여러 값 중 하나를 고르는 버튼 줄. 같은 값을 다시 누르면 선택이 해제된다 */
export function Scale(props: {
  values: number[];
  value: number | null;
  onChange: (v: number | null) => void;
  label: string;
}) {
  return (
    <View style={s.scaleRow}>
      {props.values.map((v) => (
        <Pressable
          key={v}
          accessibilityRole="button"
          accessibilityLabel={`${props.label} ${v}`}
          accessibilityState={{ selected: props.value === v }}
          onPress={() => props.onChange(props.value === v ? null : v)}
          style={[s.scaleBtn, props.value === v && s.chipActive]}
        >
          <Text style={[s.scaleText, props.value === v && { color: c.text }]}>{v}</Text>
        </Pressable>
      ))}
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
      placeholderTextColor={c.sub}
      selectTextOnFocus
      style={[s.input, props.style]}
    />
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
      placeholderTextColor={c.sub}
      multiline={props.multiline}
      style={[s.input, { textAlign: 'left' }, props.multiline && { minHeight: 72, textAlignVertical: 'top' }, props.style]}
    />
  );
}

/** 화면 아래에서 올라오는 선택 창 */
export function Sheet(props: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose}>
      <Pressable style={s.backdrop} onPress={props.onClose} accessibilityLabel="닫기" />
      <View style={s.sheet}>
        <View style={s.sheetHead}>
          <Text style={s.sheetTitle}>{props.title}</Text>
          <Button label="닫기" kind="ghost" small onPress={props.onClose} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
          {props.children}
        </ScrollView>
      </View>
    </Modal>
  );
}

export const s = StyleSheet.create({
  btn: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnSmall: { minHeight: 36, borderRadius: 10, paddingHorizontal: 12 },
  btnText: { color: c.text, fontSize: 16, fontWeight: '700' },
  card: { backgroundColor: c.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: c.border },
  title: { color: c.text, fontSize: 24, fontWeight: '800' },
  label: { color: c.sub, fontSize: 13, marginBottom: 6 },
  chip: {
    paddingHorizontal: 12,
    minHeight: 34,
    justifyContent: 'center',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.cardAlt,
  },
  chipActive: { backgroundColor: c.accentDim, borderColor: c.accent },
  chipText: { color: c.sub, fontSize: 13, fontWeight: '600' },
  scaleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  scaleBtn: {
    minWidth: 44,
    height: 44,
    paddingHorizontal: 6,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.cardAlt,
  },
  scaleText: { color: c.sub, fontSize: 15, fontWeight: '700' },
  input: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.bg,
    color: c.text,
    fontSize: 16,
    paddingHorizontal: 10,
    paddingVertical: 8,
    textAlign: 'center',
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    maxHeight: '80%',
    backgroundColor: c.card,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: c.border,
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  sheetTitle: { color: c.text, fontSize: 18, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { color: c.text, fontSize: 15 },
  sub: { color: c.sub, fontSize: 13 },
});
