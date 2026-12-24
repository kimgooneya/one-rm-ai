import React from 'react';
import { Text, View } from 'react-native';
import { groupRuns } from '../lib/superset';
import { c, themed } from '../theme';
import type { ExerciseEntry } from '../types';
import { Button, Label, s } from './ui';

/** 묶은 운동들의 왼쪽에 이어지는 줄과 그 위의 짧은 설명. 묶지 않은 운동이면 그대로 그린다 */
export function GroupFrame(props: { grouped: boolean; note: string; style?: { marginTop?: number; marginBottom?: number }; children: React.ReactNode }) {
  if (!props.grouped) return <>{props.children}</>;
  return (
    <View style={[st.frame, props.style]}>
      <Text style={[s.hint, { marginBottom: 8 }]}>
        <Text style={st.name}>묶음</Text>
        {`  ${props.note}`}
      </Text>
      {props.children}
    </View>
  );
}

/** 운동 옵션에서 다음 운동과 묶거나 묶음을 푼다. 다음 운동이 없고 묶이지도 않았으면 아무것도 그리지 않는다 */
export function GroupField(props: {
  entries: ExerciseEntry[];
  entry: ExerciseEntry;
  exerciseName: (id: string) => string;
  onLink: (i: number) => void;
  onUnlink: (i: number) => void;
}) {
  const { entries, entry, exerciseName } = props;
  const i = entries.indexOf(entry);
  const run = groupRuns(entries).find((r) => r.includes(entry)) ?? [entry];
  const grouped = run.length > 1;
  // 묶음의 마지막 운동에서만 그다음 운동을 이어 묶을 수 있다
  const next = run[run.length - 1] === entry ? entries[i + 1] : undefined;
  if (!grouped && !next) return null;
  return (
    <View>
      <Label>묶음 (슈퍼세트)</Label>
      {grouped && <Text style={[s.text, { marginBottom: 8 }]}>{run.map((x) => exerciseName(x.exerciseId)).join(' + ')}</Text>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {next && <Button label="다음 운동과 묶기" kind="secondary" style={st.btn} onPress={() => props.onLink(i)} />}
        {grouped && <Button label="묶음 풀기" kind="secondary" style={st.btn} onPress={() => props.onUnlink(i)} />}
      </View>
      <Text style={[s.sub, { marginTop: 6 }]}>
        {next ? `다음 운동은 ${exerciseName(next.exerciseId)}입니다. ` : ''}
        묶은 운동은 한 세트씩 번갈아 하고, 한 바퀴를 다 돌았을 때만 쉽니다. 이때 휴식 시간은 묶은 운동 중 가장 긴 것을 씁니다.
        워밍업은 운동마다 먼저 하고 평소처럼 쉽니다.
      </Text>
    </View>
  );
}

const st = themed(() => ({
  frame: { borderLeftWidth: 2, borderColor: c.text, paddingLeft: 12 },
  name: { color: c.text, fontWeight: '800' },
  btn: { flex: 1, minWidth: 0 },
}));
