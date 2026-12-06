import React, { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, View } from 'react-native';
import { c, themed } from '../theme';
import { Icon, haptic } from './ui';

const ACTION = 60;
/** 줄 너비의 이만큼을 넘겨 밀면 놓았을 때 바로 지운다 */
const FULL = 0.6;
const native = Platform.OS !== 'web';

/**
 * 오른쪽에서 왼쪽으로 밀면 편집과 삭제 버튼이 드러나는 줄. 끝까지 길게 밀고 놓으면 바로 지운다.
 * onEdit을 넘기지 않으면 삭제 버튼만 있다.
 * 한 번에 한 줄만 열려 있도록 열림 상태는 바깥에서 들고 있는다.
 */
export function SwipeRow(props: {
  children: React.ReactNode;
  /** 버튼 이름 앞에 붙는 말. 예: "2026.12.03 기록" */
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit?: () => void;
  onDelete: () => void;
}) {
  const x = useRef(new Animated.Value(0)).current;
  const width = useRef(0);
  const [past, setPast] = useState(false);
  // PanResponder는 처음 만든 함수를 계속 쓰므로 최신 props를 ref로 읽는다
  const latest = useRef(props);
  latest.current = props;
  const pastRef = useRef(false);
  /** 방금 밀었다 */
  const dragged = useRef(false);
  /** 열렸을 때 밀려 있는 거리: 버튼 수만큼 */
  const openX = () => (latest.current.onEdit ? ACTION * 2 : ACTION);

  const settle = (to: number, done?: () => void) =>
    Animated.timing(x, { toValue: to, duration: 160, useNativeDriver: native }).start(done);

  useEffect(() => {
    settle(props.open ? -openX() : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.open]);

  const remove = () => settle(-width.current, () => latest.current.onDelete());

  const pan = useRef(
    PanResponder.create({
      // 세로로 훑을 때는 목록이 스크롤되도록 가로 움직임이 뚜렷할 때만 잡는다.
      // 줄 안에 누르는 칸이 있어도 밀 수 있게, 안쪽 칸보다 먼저 잡는다(Capture)
      onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => {
        dragged.current = true;
        const base = latest.current.open ? -openX() : 0;
        const next = Math.min(0, base + g.dx);
        x.setValue(next);
        const isPast = width.current > 0 && -next > width.current * FULL;
        if (isPast !== pastRef.current) {
          pastRef.current = isPast;
          setPast(isPast);
          if (isPast) haptic('tap');
        }
      },
      onPanResponderRelease: (_e, g) => {
        setTimeout(() => (dragged.current = false), 50);
        const base = latest.current.open ? -openX() : 0;
        const next = Math.min(0, base + g.dx);
        if (pastRef.current) {
          remove();
        } else {
          const open = -next > openX() / 2;
          settle(open ? -openX() : 0);
          if (open !== latest.current.open) latest.current.onOpenChange(open);
        }
        pastRef.current = false;
        setPast(false);
      },
      onPanResponderTerminate: () => {
        dragged.current = false;
        settle(latest.current.open ? -openX() : 0);
        pastRef.current = false;
        setPast(false);
      },
    }),
  ).current;

  // 웹에서는 밀고 손을 떼면 줄 안의 누르는 칸에 click이 간다. 방금 밀었으면 그 click이 칸에 닿기 전에 막는다
  const wrapRef = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (native) return;
    const node = wrapRef.current as unknown as HTMLElement | null;
    const guard = (e: Event) => {
      if (dragged.current) e.stopPropagation();
    };
    node?.addEventListener('click', guard, true);
    return () => node?.removeEventListener('click', guard, true);
  }, []);

  return (
    <View ref={wrapRef} onLayout={(e) => (width.current = e.nativeEvent.layout.width)} style={st.wrap}>
      <View style={st.actions}>
        {!past && props.onEdit && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${props.label} 편집`}
            onPress={() => {
              props.onOpenChange(false);
              props.onEdit?.();
            }}
            style={st.edit}
          >
            <Icon name="pencil" size={20} color={c.text} />
          </Pressable>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel={`${props.label} 삭제`} onPress={remove} style={[st.del, past && { width: '100%' }]}>
          <Icon name="trash" size={20} color={c.bg} />
        </Pressable>
      </View>
      <Animated.View {...pan.panHandlers} style={[st.front, { transform: [{ translateX: x }] }]}>
        {props.children}
      </Animated.View>
    </View>
  );
}

const st = themed(() => ({
  wrap: { overflow: 'hidden' },
  actions: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'flex-end' },
  edit: { width: ACTION, alignItems: 'center', justifyContent: 'center', backgroundColor: c.cardAlt },
  // 삭제는 열 색. 끝까지 밀면 이 면이 줄 전체로 넓어진다
  del: { width: ACTION, alignItems: 'flex-end', justifyContent: 'center', paddingRight: 20, backgroundColor: c.heat },
  front: { backgroundColor: c.bg },
}));
