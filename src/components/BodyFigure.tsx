import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { FIGURE_BASE, FIGURE_HEIGHT, FIGURE_PLATES, FIGURE_WIDTH, FigureView } from '../data/bodyFigure';
import { LevelSteps, MuscleLevel, muscleLevel } from '../lib/calc';
import { c } from '../theme';
import type { Muscle } from '../types';
import { Num, s } from './ui';

/**
 * 단계별 조각 색. 운동한 부위는 열 색으로 칠하고 많이 할수록 짙게 달아오른다.
 * 하지 않은 부위(0단계)는 바탕보다 조금 밝은 철이라 운동한 부위만 색으로 보인다.
 */
const LEVEL_OPACITY = [1, 0.4, 0.7, 1] as const;
// 테마가 바뀌면 색도 바뀌므로 그릴 때마다 읽는다
const levelColor = (level: MuscleLevel) => (level === 0 ? c.border : c.heat);

function Swatch(props: { level: MuscleLevel }) {
  return (
    <View style={{ width: 10, height: 10, backgroundColor: levelColor(props.level), opacity: LEVEL_OPACITY[props.level] }} />
  );
}

/** 부위별 세트 수를 열 색의 농도로 칠한 인체 그림 */
export function BodyFigure(props: {
  view: FigureView;
  sets: Partial<Record<Muscle, number>>;
  steps: LevelSteps;
  height: number;
  label: string;
}) {
  return (
    <Svg
      width={(props.height * FIGURE_WIDTH) / FIGURE_HEIGHT}
      height={props.height}
      viewBox={`0 0 ${FIGURE_WIDTH} ${FIGURE_HEIGHT}`}
      accessibilityRole="image"
      accessibilityLabel={props.label}
    >
      {FIGURE_BASE.map((points) => (
        <Polygon key={points} points={points} fill={c.cardAlt} />
      ))}
      {FIGURE_PLATES[props.view].map((plate) => {
        const level = muscleLevel(props.sets[plate.muscle] ?? 0, props.steps);
        return <Polygon key={plate.points} points={plate.points} fill={levelColor(level)} fillOpacity={LEVEL_OPACITY[level]} />;
      })}
    </Svg>
  );
}

/**
 * 그림 옆이나 아래에 적는 부위 한 줄. 앞의 네모는 그림에서 그 부위를 칠한 색이다.
 * small은 큰 구분 아래에 적는 자세한 부위 줄이다.
 */
export function MuscleRow(props: { label: string; sets: number; steps: LevelSteps; small?: boolean }) {
  const color = props.sets > 0 ? c.text : c.faint;
  return (
    <View
      accessible
      accessibilityLabel={`${props.label} ${props.sets}세트`}
      style={[s.row, { gap: 8, height: props.small ? 30 : 36 }, !props.small && { borderTopWidth: 1, borderColor: c.border }]}
    >
      <Swatch level={muscleLevel(props.sets, props.steps)} />
      <Text numberOfLines={1} style={[s.text, { flex: 1, minWidth: 0, fontSize: props.small ? 13 : 14, color: props.small && props.sets > 0 ? c.sub : color }]}>
        {props.label}
      </Text>
      <Num style={{ fontSize: props.small ? 19 : 24, color }}>{props.sets}</Num>
    </View>
  );
}

/** 농도 단계와 그 단계에 드는 세트 수 범위 */
export function LevelLegend(props: { steps: LevelSteps }) {
  const [a, b, d] = props.steps;
  const range = (lo: number, hi: number) => (lo === hi ? String(lo) : `${lo}–${hi}`);
  const items: [MuscleLevel, string][] = [
    [0, '0'],
    [1, range(a, b - 1)],
    [2, range(b, d - 1)],
    [3, `${d}+`],
  ];
  return (
    <View style={[s.row, { gap: 14 }]}>
      {items.map(([level, label]) => (
        <View key={level} style={[s.row, { gap: 5 }]}>
          <Swatch level={level} />
          <Num style={{ fontSize: 14, color: c.sub }}>{label}</Num>
        </View>
      ))}
      <Text style={s.hint}>세트</Text>
    </View>
  );
}
