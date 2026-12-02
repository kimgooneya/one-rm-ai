import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { EQUIPMENT, RPE_OPTIONS, SET_TYPES, SET_TYPE_LABEL } from '../data/exercises';
import { c, r, rpeColor } from '../theme';
import type { ExerciseEntry, SetEntry } from '../types';
import { fmtDuration } from '../lib/format';
import { REST_STEP } from '../lib/rest';
import { Button, Chip, Label, Num, Sheet, Stepper, TextField, s } from './ui';

/** 운동 중 화면에서 여는 시트 세 가지. 대상이 null이면 닫힌 상태다 */

/** 세트의 RPE를 고른다. 값을 고르거나 지우면 닫힌다 */
export function RpeSheet(props: {
  set: SetEntry | null;
  title: string;
  /** 예: 100kg × 5 */
  summary: string;
  targetRpe: number | null;
  onPick: (rpe: number | null) => void;
  onClose: () => void;
}) {
  const { set } = props;
  return (
    <Sheet visible={!!set} onClose={props.onClose} title={props.title}>
      {set && (
        <View>
          <Text style={[s.sub, { marginBottom: 10 }]}>{props.summary} · 이 세트를 끝냈을 때 몇 회 더 할 수 있었나요?</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -4 }}>
            {RPE_OPTIONS.map(([v, desc]) => {
              const on = set.rpe === v;
              return (
                <View key={v} style={{ width: '50%', padding: 4 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`RPE ${v}`}
                    accessibilityState={{ selected: on }}
                    onPress={() => props.onPick(v)}
                    style={[st.rpeOpt, on && { borderColor: c.text }]}
                  >
                    <Num style={[st.rpeOptNum, { color: rpeColor(v) }]}>{v}</Num>
                    <Text style={[s.sub, { flex: 1 }, on && { color: c.text }]} numberOfLines={1}>
                      {desc}
                    </Text>
                    {v === props.targetRpe && <Text style={st.targetTag}>목표</Text>}
                  </Pressable>
                </View>
              );
            })}
            <View style={{ width: '50%', padding: 4 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="RPE 지우기"
                onPress={() => props.onPick(null)}
                style={[st.rpeOpt, { justifyContent: 'center', backgroundColor: 'transparent', borderColor: c.border }]}
              >
                <Text style={s.sub}>{set.rpe == null ? '건너뛰기' : '지우기'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </Sheet>
  );
}

/** 세트 유형과 선택 항목(템포, 실패, 통증, 메모)을 고치거나 세트를 지운다 */
export function SetDetailSheet(props: {
  set: SetEntry | null;
  title: string;
  onChange: (patch: Partial<SetEntry>) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { set, onChange } = props;
  return (
    <Sheet visible={!!set} onClose={props.onClose} title={props.title}>
      {set && (
        <View style={{ gap: 14 }}>
          <View>
            <Label>세트 유형</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {SET_TYPES.map((t) => (
                <Chip key={t} label={SET_TYPE_LABEL[t]} active={set.type === t} onPress={() => onChange({ type: t })} />
              ))}
            </View>
            <Text style={[s.sub, { marginTop: 6 }]}>워밍업 세트는 볼륨, 1RM 추정, PR 집계에서 제외됩니다.</Text>
          </View>
          <View>
            <Label>템포 (내리기-정지-올리기-정지)</Label>
            <TextField label="템포" value={set.tempo} onChange={(v) => onChange({ tempo: v })} placeholder="예: 3-1-1-0" />
          </View>
          <Chip
            label={set.failed ? '✓ 실패한 세트' : '실패한 세트로 표시'}
            active={set.failed}
            onPress={() => onChange({ failed: !set.failed })}
            style={{ alignSelf: 'flex-start' }}
          />
          <View>
            <Label>통증 부위</Label>
            <TextField label="통증 부위" value={set.pain} onChange={(v) => onChange({ pain: v })} placeholder="없으면 비워 두세요" />
          </View>
          <View>
            <Label>메모</Label>
            <TextField
              label="세트 메모"
              multiline
              value={set.note}
              onChange={(v) => onChange({ note: v })}
              placeholder="예: 허리 말림, 그립 미끄러짐"
            />
          </View>
          <Button label="이 세트 삭제" kind="danger" onPress={props.onDelete} />
        </View>
      )}
    </Sheet>
  );
}

/** 운동의 휴식 시간, 변형, 사용 장비, 메모를 고치거나 운동을 지운다 */
export function EntryOptionsSheet(props: {
  entry: ExerciseEntry | null;
  title: string;
  /** 이 운동의 휴식 시간(초) */
  restTarget: number;
  onRestTarget: (sec: number) => void;
  onChange: (fn: (x: ExerciseEntry) => ExerciseEntry) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { entry, onChange } = props;
  return (
    <Sheet visible={!!entry} onClose={props.onClose} title={props.title}>
      {entry && (
        <View style={{ gap: 14 }}>
          <View>
            <Label>휴식 시간</Label>
            <View style={{ alignSelf: 'flex-start' }}>
              <Stepper
                label="휴식 시간"
                step="30초"
                value={fmtDuration(props.restTarget)}
                onMinus={() => props.onRestTarget(props.restTarget - REST_STEP)}
                onPlus={() => props.onRestTarget(props.restTarget + REST_STEP)}
              />
            </View>
            <Text style={[s.sub, { marginTop: 6 }]}>
              이 운동의 세트를 끝내면 이 시간에서 줄어드는 타이머가 뜨고, 0:00이 되면 알람이 울립니다. 다음에 이 운동을 할 때도
              그대로 씁니다.
            </Text>
          </View>
          <View>
            <Label>변형 (바 위치, 스탠스, 그립, 정지 여부 등)</Label>
            <TextField
              label="변형"
              value={entry.variation}
              onChange={(v) => onChange((x) => ({ ...x, variation: v }))}
              placeholder="예: 로우바, 정지 2초"
            />
          </View>
          <View>
            <Label>사용 장비</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {EQUIPMENT.map(([k, label]) => (
                <Chip
                  key={k}
                  label={label}
                  active={entry.equipment[k]}
                  onPress={() => onChange((x) => ({ ...x, equipment: { ...x.equipment, [k]: !x.equipment[k] } }))}
                />
              ))}
            </View>
          </View>
          <View>
            <Label>운동 메모</Label>
            <TextField label="운동 메모" multiline value={entry.note} onChange={(v) => onChange((x) => ({ ...x, note: v }))} />
          </View>
          <Button label="이 운동 삭제" kind="danger" onPress={props.onDelete} />
        </View>
      )}
    </Sheet>
  );
}

const st = StyleSheet.create({
  rpeOpt: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 56,
    borderRadius: r.sm,
    paddingHorizontal: 12,
    backgroundColor: c.cardAlt,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  rpeOptNum: { width: 50, fontSize: 28 },
  targetTag: { color: c.text, fontSize: 11, fontWeight: '800', borderWidth: 1, borderColor: c.sub, borderRadius: 2, paddingHorizontal: 4 },
});
