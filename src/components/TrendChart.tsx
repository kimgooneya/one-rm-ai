import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { c, themed } from '../theme';
import { Num, s } from './ui';

export interface ChartPoint {
  /** 기간의 이름. 고른 기간으로 숫자 옆에 적고 접근성 이름에도 쓴다. 예: 11.30 – 12.06 */
  name: string;
  /** 가로축에 적는 짧은 이름. 비우면 적지 않는다 */
  tick: string;
  /** 기록이 없는 기간은 null */
  value: number | null;
}

const PLOT_HEIGHT = 92;
/** 꺾은선의 위아래 여백. 점이 잘리지 않게 한다 */
const LINE_PAD = 8;

/**
 * 기간별 값 한 가지를 그린 차트. 위에는 고른 기간의 값과 바로 앞 기록과의 차이를 크게 적고,
 * 아래 막대(또는 꺾은선의 점)를 누르면 그 기간을 고른다.
 * 막대는 0에서 시작하고, 꺾은선(line)은 값의 범위에 맞춰 그려 작은 변화가 보인다.
 */
export function TrendChart(props: {
  title: string;
  unit?: string;
  points: ChartPoint[];
  /** 고른 기간의 번호와 고르는 함수. 한 구역의 차트들이 같은 기간을 가리키도록 밖에서 넘긴다 */
  selected: number;
  onSelect: (index: number) => void;
  format: (v: number) => string;
  /** 고른 기간과 값이 있는 바로 앞 기간의 차이. 없으면 null */
  delta: number | null;
  line?: boolean;
  /** 가장 높은 값을 열 색으로 칠한다. 최고 기록에만 쓴다 */
  hotMax?: boolean;
  /** 값이 하나도 없을 때 적는 말 */
  empty: string;
}) {
  const { points, selected } = props;
  const [width, setWidth] = useState(0);
  const values = points.map((p) => p.value).filter((v): v is number => v != null);
  const cur = points[selected];
  const hi = values.length ? Math.max(...values) : 0;
  const lo = values.length ? Math.min(...values) : 0;
  const hasData = props.line ? values.length > 0 : hi > 0;
  const isHot = (v: number | null) => !!props.hotMax && v != null && v === hi;
  const sign = props.delta == null ? '' : props.delta > 0 ? '+' : props.delta < 0 ? '−' : '±';

  // 꺾은선의 점 자리. 칸의 가운데에 찍는다
  const col = width / points.length;
  const yOf = (v: number) => (hi === lo ? PLOT_HEIGHT / 2 : LINE_PAD + (1 - (v - lo) / (hi - lo)) * (PLOT_HEIGHT - LINE_PAD * 2));
  const dots = points.flatMap((p, i) => (p.value == null ? [] : [{ i, x: col * (i + 0.5), y: yOf(p.value), v: p.value }]));

  return (
    <View style={{ marginTop: 22 }}>
      <View style={[s.row, { alignItems: 'flex-end' }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.title}>{props.title}</Text>
          <Text numberOfLines={1}>
            <Num bold style={[s.statValue, isHot(cur.value) && { color: c.heat }, cur.value == null && { color: c.faint }]}>
              {cur.value != null ? props.format(cur.value) : '–'}
            </Num>
            {!!props.unit && cur.value != null && <Text style={s.statUnit}> {props.unit}</Text>}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Num style={{ fontSize: 15, color: c.sub }}>{cur.name}</Num>
          <Text style={s.hint}>
            {props.delta != null ? '앞 기록보다 ' : '앞 기록 없음'}
            {props.delta != null && (
              <Num style={{ fontSize: 16, color: c.text }}>
                {sign}
                {props.format(Math.abs(props.delta))}
              </Num>
            )}
          </Text>
        </View>
      </View>

      {!hasData ? (
        <Text style={[s.sub, { marginTop: 10 }]}>{props.empty}</Text>
      ) : (
        <View style={{ marginTop: 10 }}>
          {/* 눈금은 가장 높은 값 하나만 적는다. 나머지 값은 눌러서 위의 큰 숫자로 읽는다 */}
          <Num style={st.scale}>{props.format(hi)}</Num>
          <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={st.plot}>
            {points.map((p, i) => {
              const on = i === selected;
              return (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={`${props.title} ${p.name} ${p.value != null ? props.format(p.value) : '기록 없음'}`}
                  accessibilityState={{ selected: on }}
                  onPress={() => props.onSelect(i)}
                  style={[st.col, on && props.line && { backgroundColor: c.card }]}
                >
                  {!props.line && p.value != null && p.value > 0 && (
                    <View
                      style={{
                        height: Math.max(2, (p.value / hi) * PLOT_HEIGHT),
                        marginHorizontal: 2,
                        backgroundColor: isHot(p.value) ? c.heat : on ? c.text : c.faint,
                      }}
                    />
                  )}
                </Pressable>
              );
            })}
            {props.line && width > 0 && (
              <Svg width={width} height={PLOT_HEIGHT} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
                <Polyline points={dots.map((d) => `${d.x},${d.y}`).join(' ')} fill="none" stroke={c.faint} strokeWidth={2} />
                {dots.map((d) => (
                  <Circle
                    key={d.i}
                    cx={d.x}
                    cy={d.y}
                    r={d.i === selected ? 5 : 3.5}
                    fill={isHot(d.v) ? c.heat : d.i === selected ? c.text : c.sub}
                    stroke={c.bg}
                    strokeWidth={2}
                  />
                ))}
              </Svg>
            )}
          </View>
          <View style={{ flexDirection: 'row' }}>
            {points.map((p, i) => (
              <View key={i} style={{ flex: 1, alignItems: 'center', borderTopWidth: 2, borderColor: i === selected ? c.text : 'transparent', paddingTop: 3 }}>
                <Num style={{ fontSize: 12, color: i === selected ? c.text : c.faint }}>
                  {p.tick || ' '}
                </Num>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

const st = themed(() => ({
  title: { color: c.sub, fontSize: 12, fontWeight: '700', marginBottom: 2 },
  scale: { color: c.faint, fontSize: 12, borderTopWidth: 1, borderColor: c.border, paddingTop: 2, height: 18 },
  plot: { flexDirection: 'row', alignItems: 'flex-end', height: PLOT_HEIGHT, borderBottomWidth: 1, borderColor: c.border },
  col: { flex: 1, height: PLOT_HEIGHT, justifyContent: 'flex-end' },
}));
