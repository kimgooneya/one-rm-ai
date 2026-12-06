import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { SET_TYPE_LABEL, SET_TYPE_SHORT } from '../data/exercises';
import { setE1rm } from '../lib/calc';
import { loadText, setDetails, setSummary } from '../lib/describe';
import { fmtDuration, fmtNum } from '../lib/format';
import { c, r, rpeColor, themed } from '../theme';
import type { ExerciseMode, SetEntry, Unit } from '../types';
import { Icon, Num, PrBadge, haptic, s } from './ui';

/** 운동 중 화면의 세트 한 줄: 번호, 무게, 횟수, RPE, 완료 표시와 그 아래 보조 문구 */
export function SetRow(props: {
  set: SetEntry;
  index: number;
  unit: Unit;
  /** 운동의 기록 방식. 맨몸 운동은 무게 칸이 더한 무게, 시간 기준 운동은 횟수 칸이 버틴 시간이 된다 */
  mode: ExerciseMode;
  /** 지금 할 차례인 세트 */
  isNext: boolean;
  isPr: boolean;
  /** 지난 기록의 같은 순서 세트 */
  prevSet: SetEntry | undefined;
  /** 눌러서 무게 칸에 채울 수 있는 추천 무게. 지금 할 세트에만 넘긴다 */
  suggestions?: { label: string; weight: number }[];
  /** 지금 할 세트의 무게를 지난번보다 올리지 않은 까닭 */
  hold?: string;
  /** 프로그램을 고치는 중이다. RPE 칸은 목표 RPE만 보여 준다 */
  planning?: boolean;
  onChange: (patch: Partial<SetEntry>) => void;
  /** 없으면 저장된 기록을 고치는 중이다. 완료 버튼이 없고 모든 칸이 고칠 수 있는 칸으로 보인다 */
  onToggleDone?: () => void;
  /** 무게를 굴려서 고르는 창을 연다 */
  onOpenWeight: () => void;
  /** 횟수(시간 기준 운동이면 버틴 시간)를 굴려서 고르는 창을 연다 */
  onOpenReps: () => void;
  onOpenDetail: () => void;
  onOpenRpe: () => void;
}) {
  const { set, index, unit: u, mode, isNext, isPr, prevSet } = props;
  const no = index + 1;
  // 맨몸 운동의 무게는 더한 무게뿐이라 1RM을 추정하지 않는다
  const est = mode.bodyweight ? null : setE1rm(set);
  // 프로그램을 고칠 때는 수행 기록에서 나오는 보조 문구가 없다
  const info = props.planning ? [] : [
    est != null ? `e1RM ${fmtNum(est)}${u}` : null,
    ...setDetails(set, u, mode),
    !set.done && prevSet ? `이전 ${setSummary(prevSet, u, mode)}${prevSet.rpe != null ? ` @${prevSet.rpe}` : ''}` : null,
    props.hold ?? null,
  ].filter(Boolean);
  const load = loadText(set.weight, mode);
  // 수행 RPE를 적기 전에는 목표 RPE를 흐리게 보여 준다
  const showTarget = set.rpe == null && set.plannedRpe != null;
  const warm = set.type === 'warmup';
  // 끝낸 세트는 칸을 지우고 초크로 쓴 글자만 남긴다. 아직 안 한 세트는 채울 칸으로 보인다
  const editing = !props.onToggleDone;
  const cell = set.done && !editing ? st.cellDone : st.cellTodo;
  const ink = set.done ? (warm ? c.sub : c.text) : c.sub;
  return (
    <View style={st.setBlock}>
      <View style={[s.row, { gap: 6 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${no}번 세트 상세 (${SET_TYPE_LABEL[set.type]})`}
          onPress={props.onOpenDetail}
          style={st.typeBtn}
        >
          <Num style={{ fontSize: 20, color: warm ? c.faint : c.sub }}>{no}</Num>
          {set.type !== 'work' && <Text style={st.typeTag}>{SET_TYPE_SHORT[set.type]}</Text>}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${no}번 세트 무게`}
          onPress={props.onOpenWeight}
          style={[st.weightBtn, cell]}
        >
          {load.unit ? (
            <Num style={{ fontSize: 28, color: set.weight == null ? c.faint : ink }}>{set.weight == null ? '0' : load.text}</Num>
          ) : (
            <Text style={[st.bare, { color: ink }]}>{load.text}</Text>
          )}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mode.timed ? `${no}번 세트 시간` : `${no}번 세트 횟수`}
          onPress={props.onOpenReps}
          style={[st.repsBtn, cell]}
        >
          {mode.timed ? (
            <Num style={{ fontSize: 28, color: set.holdSec == null ? c.faint : ink }}>{fmtDuration(set.holdSec ?? 0)}</Num>
          ) : (
            <Num style={{ fontSize: 28, color: set.reps == null ? c.faint : ink }}>{set.reps ?? '0'}</Num>
          )}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showTarget ? `${no}번 세트 목표 RPE` : `${no}번 세트 RPE`}
          onPress={props.onOpenRpe}
          style={[st.rpeBtn, cell]}
        >
          {showTarget ? (
            <>
              <Num style={{ fontSize: 24, lineHeight: 26, color: props.planning ? c.text : c.sub }}>{set.plannedRpe}</Num>
              <Text style={st.typeTag}>목표</Text>
            </>
          ) : (
            <Num style={{ fontSize: 28, color: rpeColor(set.rpe) }}>{set.rpe ?? '–'}</Num>
          )}
        </Pressable>
        {!editing && <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`${no}번 세트 완료`}
          accessibilityState={{ checked: set.done }}
          onPress={props.onToggleDone}
          style={[
            st.checkBtn,
            // 끝낸 세트는 초크 표시만 남기고, 지금 할 세트 하나만 초크로 칠해 다음 동작을 가리킨다
            set.done && { borderColor: 'transparent' },
            isNext && { backgroundColor: c.text, borderColor: c.text },
          ]}
        >
          <Icon name="checkmark-sharp" size={set.done ? 30 : 26} color={set.done ? c.text : isNext ? c.ink : c.faint} />
        </Pressable>}
      </View>
      {(info.length > 0 || isPr) && (
        <View style={[s.row, { marginTop: 3, marginLeft: 42, gap: 6, flexWrap: 'wrap' }]}>
          {isPr && <PrBadge label="신기록" small />}
          <Text style={[s.hint, { flexShrink: 1, color: c.faint }]}>{info.join(' · ')}</Text>
        </View>
      )}
      {!!props.suggestions?.length && (
        <View style={[s.row, { marginTop: 6, marginLeft: 42, gap: 6, flexWrap: 'wrap' }]}>
          {props.suggestions.map((g) => (
            <Pressable
              key={g.label}
              accessibilityRole="button"
              accessibilityLabel={`${no}번 세트 무게를 ${g.label} ${fmtNum(g.weight)}${u}로`}
              onPress={() => {
                haptic('tap');
                props.onChange({ weight: g.weight });
              }}
              style={({ pressed }) => [st.suggest, pressed && { opacity: 0.5 }]}
            >
              <Text style={s.hint}>{g.label}</Text>
              <Text>
                <Num style={{ fontSize: 22 }}>{fmtNum(g.weight)}</Num>
                <Text style={s.hint}> {u}</Text>
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const st = themed(() => ({
  setBlock: { paddingVertical: 3 },
  typeBtn: { width: 36, height: 52, alignItems: 'center', justifyContent: 'center' },
  bare: { fontSize: 17, fontWeight: '800' },
  typeTag: { color: c.faint, fontSize: 10, fontWeight: '700', marginTop: -2 },
  repsBtn: { flex: 1, minWidth: 0, height: 52, borderRadius: r.sm, alignItems: 'center', justifyContent: 'center' },
  cellTodo: { backgroundColor: c.card },
  cellDone: { backgroundColor: 'transparent' },
  weightBtn: { flex: 1.25, minWidth: 0, height: 52, borderRadius: r.sm, alignItems: 'center', justifyContent: 'center' },
  rpeBtn: { width: 58, height: 52, borderRadius: r.sm, alignItems: 'center', justifyContent: 'center' },
  suggest: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: r.sm,
    borderWidth: 1,
    borderColor: c.border,
  },
  checkBtn: {
    width: 58,
    height: 52,
    borderRadius: r.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: c.border,
  },
}));
