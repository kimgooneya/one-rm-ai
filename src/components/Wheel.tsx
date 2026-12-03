import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, NativeScrollEvent, NativeSyntheticEvent, Platform, Pressable, Text, View } from 'react-native';
import { REST_MAX, REST_MIN } from '../lib/rest';
import { SECOND_STEP, WEIGHT_FRACTIONS, WEIGHT_WHOLE_MAX, joinDuration, joinWeight, splitDuration, splitWeight } from '../lib/wheel';
import { c, r, themed } from '../theme';
import { Num, haptic } from './ui';

/** 휠 한 칸의 높이. 누르는 곳의 최소 높이와 같다 */
const ROW = 44;
/** 가운데 칸 위아래로 미리 그려 두는 칸 수. 칸이 많아도 이만큼만 그린다 */
const WINDOW = 8;

/**
 * 위아래로 굴려 값 하나를 고르는 휠. 가운데 칸이 고른 값이다.
 * 값이 아니라 칸 번호(index)로 다루고, 굴러서 가운데 칸이 바뀔 때마다 onIndex를 부른다.
 * 가운데 칸의 바탕은 WheelGroup이 그린다.
 *
 * 칸의 크기와 농도는 상태가 아니라 스크롤 위치에 직접 물려 있다(Animated, 네이티브 드라이버).
 * 상태로 바꾸면 칸이 가운데를 지날 때마다 글자가 뚝뚝 바뀌어 굴러가는 느낌이 나지 않는다.
 */
export function Wheel(props: {
  label: string;
  count: number;
  index: number;
  onIndex: (i: number) => void;
  format: (i: number) => string;
  /** 보이는 칸 수(홀수) */
  rows: number;
  width: number;
  align?: 'left' | 'right' | 'center';
}) {
  const { count, rows } = props;
  const pad = (rows - 1) / 2;
  const ref = useRef<React.ComponentRef<typeof Animated.ScrollView>>(null);
  const y = useRef(new Animated.Value(props.index * ROW)).current;
  const curRef = useRef(props.index);
  // 그려 둘 칸들의 가운데. 굴러서 여기서 멀어졌을 때만 바꿔, 굴리는 동안 다시 그리는 일을 줄인다
  const [center, setCenter] = useState(props.index);
  const centerRef = useRef(props.index);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moveCenter = (i: number) => {
    centerRef.current = i;
    setCenter(i);
  };

  // 밖에서 값이 바뀌면(처음 그릴 때 포함) 그 칸으로 옮긴다
  const mounted = useRef(false);
  useLayoutEffect(() => {
    if (mounted.current && props.index === curRef.current) return;
    mounted.current = true;
    curRef.current = props.index;
    moveCenter(props.index);
    y.setValue(props.index * ROW);
    ref.current?.scrollTo({ y: props.index * ROW, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.index]);
  useEffect(() => () => void (settle.current && clearTimeout(settle.current)), []);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.min(count - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.y / ROW)));
    if (i !== curRef.current) {
      curRef.current = i;
      if (Math.abs(i - centerRef.current) >= WINDOW / 2) moveCenter(i);
      haptic('tick');
      props.onIndex(i);
    }
    // 웹에는 칸에 맞춰 멈추는 기능이 없어서, 멈춘 뒤에 가까운 칸으로 옮긴다
    if (Platform.OS === 'web') {
      if (settle.current) clearTimeout(settle.current);
      settle.current = setTimeout(() => ref.current?.scrollTo({ y: curRef.current * ROW, animated: true }), 140);
    }
  };

  const origin = props.align === 'left' ? 'left' : props.align === 'right' ? 'right' : 'center';
  const items = [];
  for (let i = Math.max(0, center - WINDOW); i <= Math.min(count - 1, center + WINDOW); i++) {
    // 가운데에서 멀어질수록 작고 흐리게. 원통의 옆면이 돌아 들어가는 모양이다
    const at = [-2, -1, 0, 1, 2].map((d) => (i + d) * ROW);
    const scale = y.interpolate({ inputRange: at, outputRange: [0.62, 0.76, 1, 0.76, 0.62], extrapolate: 'clamp' });
    const opacity = y.interpolate({ inputRange: at, outputRange: [0.28, 0.5, 1, 0.5, 0.28], extrapolate: 'clamp' });
    items.push(
      <Pressable
        key={i}
        accessibilityRole="button"
        accessibilityLabel={`${props.label} ${props.format(i)}`}
        onPress={() => ref.current?.scrollTo({ y: i * ROW, animated: true })}
        style={[st.item, { top: (i + pad) * ROW, alignItems: origin === 'left' ? 'flex-start' : origin === 'right' ? 'flex-end' : 'center' }]}
      >
        <Animated.View style={{ opacity, transform: [{ scale }], transformOrigin: origin }}>
          <Num style={st.itemText}>{props.format(i)}</Num>
        </Animated.View>
      </Pressable>,
    );
  }

  return (
    <Animated.ScrollView
      ref={ref}
      accessibilityLabel={props.label}
      style={{ width: props.width, height: rows * ROW, flexGrow: 0 }}
      contentOffset={{ x: 0, y: props.index * ROW }}
      showsVerticalScrollIndicator={false}
      snapToInterval={ROW}
      nestedScrollEnabled
      scrollEventThrottle={16}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true, listener: onScroll })}
    >
      <View style={{ height: (count + rows - 1) * ROW }}>{items}</View>
    </Animated.ScrollView>
  );
}

/** 휠 여러 개를 옆으로 놓고 가운데 칸에 입력 칸 바탕을 깐다. 휠 사이에는 단위 같은 글자를 둘 수 있다 */
export function WheelGroup(props: { rows: number; children: React.ReactNode }) {
  return (
    <View style={st.group}>
      <View pointerEvents="none" style={[st.band, { top: ((props.rows - 1) / 2) * ROW }]} />
      {props.children}
    </View>
  );
}

/** 무게를 고르는 휠: 정수 칸, 소수 칸, 단위 */
export function WeightWheels(props: { label: string; value: number; onChange: (v: number) => void; unit: string }) {
  const { whole, frac } = splitWeight(props.value);
  return (
    <WheelGroup rows={5}>
      <Wheel
        label={props.label}
        rows={5}
        width={92}
        align="right"
        count={WEIGHT_WHOLE_MAX + 1}
        index={whole}
        onIndex={(i) => props.onChange(joinWeight(i, frac))}
        format={String}
      />
      <Wheel
        label={`${props.label} 소수`}
        rows={5}
        width={64}
        align="left"
        count={WEIGHT_FRACTIONS.length}
        index={frac}
        onIndex={(i) => props.onChange(joinWeight(whole, i))}
        format={(i) => `.${String(WEIGHT_FRACTIONS[i]).slice(2) || '0'}`}
      />
      <Text style={st.unit}>{props.unit}</Text>
    </WheelGroup>
  );
}

const MINUTES = Math.floor(REST_MAX / 60);
const clampRest = (sec: number) => Math.min(REST_MAX, Math.max(REST_MIN, sec));

/**
 * 휴식 시간을 고르는 휠: 분, 초(5초 간격). 저장할 때마다 알림을 다시 예약하므로
 * 굴리는 동안에는 알리지 않고, 멈추고 잠시 뒤에 onChange를 한 번 부른다.
 */
export function DurationWheels(props: { label: string; value: number; onChange: (sec: number) => void }) {
  const [draft, setDraft] = useState(props.value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onChange = useRef(props.onChange);
  onChange.current = props.onChange;
  useEffect(() => setDraft(props.value), [props.value]);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const { min, sec } = splitDuration(draft);
  const set = (next: number) => {
    setDraft(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      // 범위를 벗어난 곳에 멈췄으면 가장 가까운 시간으로 되돌린다
      setDraft(clampRest(next));
      if (clampRest(next) !== props.value) onChange.current(clampRest(next));
    }, 350);
  };
  return (
    <WheelGroup rows={3}>
      <Wheel
        label={`${props.label} 분`}
        rows={3}
        width={56}
        align="right"
        count={MINUTES + 1}
        index={min}
        onIndex={(i) => set(joinDuration(i, sec))}
        format={String}
      />
      <Text style={st.unit}>분</Text>
      <Wheel
        label={`${props.label} 초`}
        rows={3}
        width={56}
        align="right"
        count={60 / SECOND_STEP}
        index={sec}
        onIndex={(i) => set(joinDuration(min, i))}
        format={(i) => String(i * SECOND_STEP).padStart(2, '0')}
      />
      <Text style={st.unit}>초</Text>
    </WheelGroup>
  );
}

const st = themed(() => ({
  item: { position: 'absolute', left: 0, right: 0, height: ROW, justifyContent: 'center', paddingHorizontal: 6 },
  itemText: { fontSize: 30, color: c.text },
  group: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, paddingHorizontal: 10 },
  band: { position: 'absolute', left: 0, right: 0, height: ROW, borderRadius: r.sm, backgroundColor: c.cardAlt },
  unit: { color: c.sub, fontSize: 13, fontWeight: '700', marginRight: 8 },
}));
