import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { EQUIPMENT, RPE_OPTIONS, SET_TYPES, SET_TYPE_LABEL } from '../data/exercises';
import { c, r, rpeColor, themed } from '../theme';
import { fmtNum } from '../lib/format';
import { platesFor, platesText, type Barbell } from '../lib/plates';
import type { BarSetting, ExerciseEntry, SetEntry } from '../types';
import { Button, Chip, Label, Num, Sheet, TextField, s } from './ui';
import { DurationWheels, HoldWheels, RepsWheel, StepWheels, WeightWheels } from './Wheel';

/** 바 무게 휠의 끝. 트랩 바(60lb 안팎)까지 고를 수 있게 둔다 */
export const BAR_WEIGHT_MAX = 100;

/** 운동 중 화면에서 여는 시트들. 대상이 null이면 닫힌 상태다 */

/**
 * 세트의 RPE를 고른다. 수행 RPE(끝낸 뒤 실제로 느낀 것)와 목표 RPE(하기 전에 정한 것)를 위쪽 칩으로 오가며 따로 고른다.
 * 값을 고르거나 지우면 닫힌다. 아직 하지 않은 세트는 목표부터, 끝낸 세트는 수행부터 보여 준다.
 * onPickTarget이 없으면 수행 RPE만, targetOnly면 목표 RPE만 고른다.
 */
export function RpeSheet(props: {
  set: SetEntry | null;
  title: string;
  /** 예: 100kg × 5 */
  summary: string;
  /** 시간 기준 운동 */
  timed?: boolean;
  onPick: (rpe: number | null) => void;
  onPickTarget?: (rpe: number | null) => void;
  targetOnly?: boolean;
  onClose: () => void;
}) {
  const { set } = props;
  const [mode, setMode] = useState<'done' | 'target'>('done');
  // 창을 열 때마다 그 세트에 맞는 쪽에서 시작한다
  useEffect(() => {
    if (set) setMode(props.targetOnly || (props.onPickTarget && !set.done) ? 'target' : 'done');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set?.id]);
  const target = mode === 'target';
  const value = set ? (target ? (set.plannedRpe ?? null) : set.rpe) : null;
  const pick = (v: number | null) => (target ? props.onPickTarget?.(v) : props.onPick(v));
  return (
    <Sheet visible={!!set} onClose={props.onClose} title={props.title}>
      {set && (
        <View>
          {props.onPickTarget && !props.targetOnly && (
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
              <Chip
                label={`수행 RPE${set.rpe != null ? ` ${set.rpe}` : ''}`}
                active={!target}
                onPress={() => setMode('done')}
              />
              <Chip
                label={`목표 RPE${set.plannedRpe != null ? ` ${set.plannedRpe}` : ''}`}
                active={target}
                onPress={() => setMode('target')}
              />
            </View>
          )}
          <Text style={[s.sub, { marginBottom: 10 }]}>
            {target
              ? `${props.summary} · 이 세트를 어느 정도 힘들게 할 계획인가요? 수행 RPE가 목표를 넘으면 다음에도 같은 무게로 갑니다.`
              : `${props.summary} · ${props.timed ? '이 세트를 얼마나 힘들게 버텼나요?' : '이 세트를 끝냈을 때 몇 회 더 할 수 있었나요?'}`}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -4 }}>
            {RPE_OPTIONS.map(([v, desc]) => {
              const on = value === v;
              return (
                <View key={v} style={{ width: '50%', padding: 4 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${target ? '목표 RPE' : 'RPE'} ${v}`}
                    accessibilityState={{ selected: on }}
                    onPress={() => pick(v)}
                    style={[st.rpeOpt, on && { borderColor: c.text }]}
                  >
                    <Num style={[st.rpeOptNum, { color: target ? c.text : rpeColor(v) }]}>{v}</Num>
                    <Text style={[s.sub, { flex: 1 }, on && { color: c.text }]} numberOfLines={1}>
                      {desc}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
            <View style={{ width: '50%', padding: 4 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={target ? '목표 RPE 지우기' : 'RPE 지우기'}
                onPress={() => pick(null)}
                style={[st.rpeOpt, { justifyContent: 'center', backgroundColor: 'transparent', borderColor: c.border }]}
              >
                <Text style={s.sub}>{value == null ? (target ? '목표 없음' : '건너뛰기') : '지우기'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </Sheet>
  );
}

/** 한쪽에 끼울 원판 한 줄. 만들 수 없는 무게면 까닭과 가장 가까운 무게를 보여 준다 */
function PlateLine(props: { weight: number; bar: Barbell; unit: string }) {
  const { weight, bar, unit } = props;
  const load = platesFor(weight, bar);
  const label = load.exact ? '한쪽 원판' : weight < bar.weight ? `바(${fmtNum(bar.weight, 2)}${unit})보다 가벼움` : '원판으로 맞출 수 없음';
  return (
    <View style={st.plateLine}>
      <Text style={s.sub}>{label}</Text>
      {load.exact ? (
        load.perSide.length ? <Num style={st.plateNum}>{platesText(load.perSide)}</Num> : <Text style={st.plateBare}>빈 바</Text>
      ) : (
        <Text style={s.sub}>
          가장 가까운 무게 <Num style={st.plateNum}>{fmtNum(load.weight, 2)}</Num> {unit}
        </Text>
      )}
    </View>
  );
}

/**
 * 세트의 무게를 굴려서 고른다. "확인"을 눌러야 적히고, 닫으면 그대로 둔다.
 * 무게가 비어 있으면 start(지난번 무게 등)에서 시작한다.
 */
export function WeightSheet(props: {
  set: SetEntry | null;
  title: string;
  unit: string;
  start: number;
  /** 맨몸 운동이면 몸에 더한 무게나 덜어 준 보조 무게를 고른다. 보조 무게는 음수로 적힌다 */
  bodyweight?: boolean;
  /** 바벨 운동이면 한쪽에 끼울 원판을 휠 아래에 보여 준다 */
  bar?: Barbell | null;
  onPick: (weight: number) => void;
  onClose: () => void;
}) {
  const { set, bodyweight } = props;
  const [draft, setDraft] = useState(0);
  const [assist, setAssist] = useState(false);
  // 창을 열 때마다 그 세트의 무게에서 시작한다
  useEffect(() => {
    if (!set) return;
    const from = set.weight ?? props.start;
    setDraft(Math.abs(from));
    setAssist(!!bodyweight && from < 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set?.id]);
  return (
    <Sheet visible={!!set} onClose={props.onClose} title={props.title}>
      {set && (
        <View>
          {bodyweight && (
            <View style={{ marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Chip label="추가 중량" active={!assist} onPress={() => setAssist(false)} />
                <Chip label="보조" active={assist} onPress={() => setAssist(true)} />
              </View>
              <Text style={[s.sub, { marginTop: 8 }]}>
                {assist
                  ? '밴드나 머신이 덜어 준 무게를 고릅니다. 0이면 맨몸입니다.'
                  : '조끼나 벨트로 몸에 더한 무게를 고릅니다. 0이면 맨몸입니다.'}
              </Text>
            </View>
          )}
          <View style={{ alignSelf: 'center' }}>
            <WeightWheels label="무게" value={draft} onChange={setDraft} unit={props.unit} />
          </View>
          {props.bar && <PlateLine weight={draft} bar={props.bar} unit={props.unit} />}
          <Button label="확인" large style={{ marginTop: 16 }} onPress={() => props.onPick(assist && draft > 0 ? -draft : draft)} />
        </View>
      )}
    </Sheet>
  );
}

/** 세트의 횟수를 굴려서 고른다. 무게 창과 같은 방식이다 */
export function RepsSheet(props: {
  set: SetEntry | null;
  title: string;
  start: number;
  onPick: (reps: number) => void;
  onClose: () => void;
}) {
  const { set } = props;
  const [draft, setDraft] = useState(0);
  useEffect(() => {
    if (set) setDraft(set.reps ?? props.start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set?.id]);
  return (
    <Sheet visible={!!set} onClose={props.onClose} title={props.title}>
      {set && (
        <View>
          <View style={{ alignSelf: 'center' }}>
            <RepsWheel label="횟수" value={draft} onChange={setDraft} />
          </View>
          <Button label="확인" large style={{ marginTop: 16 }} onPress={() => props.onPick(draft)} />
        </View>
      )}
    </Sheet>
  );
}

/** 시간 기준 운동에서 세트의 버틴 시간을 굴려서 고른다. 무게 창과 같은 방식이다 */
export function HoldSheet(props: {
  set: SetEntry | null;
  title: string;
  start: number;
  onPick: (holdSec: number) => void;
  onClose: () => void;
}) {
  const { set } = props;
  const [draft, setDraft] = useState(0);
  useEffect(() => {
    if (set) setDraft(set.holdSec ?? props.start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set?.id]);
  return (
    <Sheet visible={!!set} onClose={props.onClose} title={props.title}>
      {set && (
        <View>
          <View style={{ alignSelf: 'center' }}>
            <HoldWheels label="시간" value={draft} onChange={setDraft} />
          </View>
          <Button label="확인" large style={{ marginTop: 16 }} onPress={() => props.onPick(draft)} />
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
  /** 프로그램을 고치는 중이다. 세트 유형만 고르고 수행 기록 항목(템포, 실패, 통증, 메모)은 없다 */
  typeOnly?: boolean;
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
          {!props.typeOnly && <>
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
          </>}
          <Button label="이 세트 삭제" kind="danger" onPress={props.onDelete} />
        </View>
      )}
    </Sheet>
  );
}

/** 이 운동에 쓰는 바를 고른다: 설정의 기본 바, 따로 정한 무게, 바벨 아님 */
function BarField(props: { value: BarSetting; defaultWeight: number; unit: string; onChange: (v: BarSetting) => void }) {
  const { value, defaultWeight, unit, onChange } = props;
  const own = typeof value === 'number';
  return (
    <View>
      <Label>바 무게</Label>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Chip label={`기본 바 ${fmtNum(defaultWeight, 2)}${unit}`} active={value === 'default'} onPress={() => onChange('default')} />
        <Chip label="다른 무게" active={own} onPress={() => !own && onChange(defaultWeight)} />
        <Chip label="바벨 아님" active={value === 'none'} onPress={() => onChange('none')} />
      </View>
      {own && (
        <View style={{ marginTop: 10 }}>
          <StepWheels label="이 운동의 바 무게" unit={unit} value={value} max={BAR_WEIGHT_MAX} onChange={onChange} />
        </View>
      )}
      <Text style={[s.sub, { marginTop: 6 }]}>
        바벨 운동이면 무게를 고를 때 한쪽에 끼울 원판이 나오고, 워밍업을 빈 바부터 만듭니다. 다음에 이 운동을 할 때도 그대로
        씁니다.
      </Text>
    </View>
  );
}

/** 운동의 휴식 시간, 바 무게, 변형, 사용 장비, 메모를 고치거나 운동을 지운다 */
export function EntryOptionsSheet(props: {
  entry: ExerciseEntry | null;
  title: string;
  /** 이 운동의 휴식 시간(초). 저장된 기록을 고칠 때는 넘기지 않고, 그러면 휴식 시간 항목이 없다 */
  restTarget?: number;
  onRestTarget?: (sec: number) => void;
  /** 이 운동에 쓰는 바. 저장된 기록을 고칠 때와 맨몸 운동에는 넘기지 않고, 그러면 바 무게 항목이 없다 */
  bar?: { value: BarSetting; defaultWeight: number; unit: string; onChange: (v: BarSetting) => void };
  /** 묶음 항목(GroupField). 저장된 기록을 고칠 때는 넘기지 않는다 */
  group?: React.ReactNode;
  onChange: (fn: (x: ExerciseEntry) => ExerciseEntry) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { entry, onChange, restTarget, onRestTarget } = props;
  return (
    <Sheet visible={!!entry} onClose={props.onClose} title={props.title}>
      {entry && (
        <View style={{ gap: 14 }}>
          {restTarget != null && onRestTarget && <View>
            <Label>휴식 시간</Label>
            <DurationWheels label="휴식 시간" value={restTarget} onChange={onRestTarget} />
            <Text style={[s.sub, { marginTop: 6 }]}>
              이 운동의 세트를 끝내면 이 시간에서 줄어드는 타이머가 뜨고, 0:00이 되면 알람이 울립니다. 다음에 이 운동을 할 때도
              그대로 씁니다.
            </Text>
          </View>}
          {props.bar && <BarField {...props.bar} />}
          {props.group}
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

const st = themed(() => ({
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
  plateLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 44,
    marginTop: 14,
    borderTopWidth: 1,
    borderColor: c.border,
  },
  plateNum: { fontSize: 26, flexShrink: 1, textAlign: 'right' },
  plateBare: { color: c.text, fontSize: 17, fontWeight: '800' },
  rpeOptNum: { width: 50, fontSize: 28 },
}));
