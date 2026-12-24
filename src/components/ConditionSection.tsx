import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import { BASELINE_MIN, BASELINE_SESSIONS, CLEAR_DIFF_PCT, CONDITION_DAYS } from '../lib/autoregRules';
import { CONDITIONS, conditionResults } from '../lib/condition';
import type { ConditionResult } from '../lib/condition';
import { fmtNum } from '../lib/format';
import { modeOf } from '../lib/mode';
import { fmtDelta } from '../lib/profile';
import { useStore } from '../store';
import { c, themed } from '../theme';
import { Num, SectionTitle, s } from './ui';

const signed = (v: number) => fmtDelta(Number(fmtNum(v)));

/** 견주기에 모자란 기록 수 */
function missingText(r: ConditionResult, bad: string, other: string): string {
  const parts = [r.bad.missing ? `${bad}인 날 ${r.bad.missing}회` : null, r.other.missing ? `${other}인 날 ${r.other.missing}회` : null];
  return `${parts.filter(Boolean).join(', ')} 더 필요`;
}

/** 컨디션이 나빴던 날과 그 밖의 날의 추정 1RM을 나란히 본다. 관찰일 뿐 무게를 바꾸지 않는다 */
export function ConditionSection({ now }: { now: number }) {
  const { sessions, exerciseById } = useStore();
  const results = useMemo(() => conditionResults(sessions, (id) => modeOf(exerciseById(id)), now), [sessions, exerciseById, now]);
  if (sessions.length === 0) return null;

  return (
    <View>
      <SectionTitle>컨디션과 추정 1RM</SectionTitle>
      {CONDITIONS.map(({ key, label, bad, other }, i) => {
        const r = results[i];
        return (
          <View key={key} style={[s.row, st.row]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.text, { fontWeight: '700' }]}>{label}</Text>
              {r.diff == null ? (
                <Text style={[s.hint, st.detail]}>
                  아직 판단할 수 없음 · {missingText(r, bad, other)}
                </Text>
              ) : (
                <>
                  <Text style={[s.hint, st.detail]}>
                    {bad}인 날 {r.bad.sessions}회 평균 {signed(r.bad.avg!)}%
                  </Text>
                  <Text style={s.hint}>
                    {other}인 날 {r.other.sessions}회 평균 {signed(r.other.avg!)}%
                  </Text>
                </>
              )}
            </View>
            {r.diff != null && (
              <View style={{ alignItems: 'flex-end' }}>
                <Text>
                  <Num style={{ fontSize: 26, color: Math.abs(r.diff) < CLEAR_DIFF_PCT ? c.sub : c.text }}>{signed(r.diff)}</Num>
                  <Text style={s.hint}> %p</Text>
                </Text>
                {Math.abs(r.diff) < CLEAR_DIFF_PCT && <Text style={s.hint}>뚜렷하지 않음</Text>}
              </View>
            )}
          </View>
        );
      })}
      <Text style={[s.hint, { marginTop: 8, lineHeight: 18 }]}>
        오른쪽 숫자는 나쁜 날 평균에서 그 밖의 날 평균을 뺀 차이입니다. 운동마다 그 전 {BASELINE_SESSIONS}회의 가운데 값을 평소 추정 1RM으로 보고, 그날이 몇 % 달랐는지 견줍니다. 최근{' '}
        {Math.round(CONDITION_DAYS / 30)}개월에서 앞선 기록이 {BASELINE_MIN}회 이상이고 RPE를 적은 날만 셉니다. 함께 나타난 차이일 뿐
        컨디션 때문이라는 뜻은 아니며, 무게 추천에는 쓰지 않습니다.
      </Text>
    </View>
  );
}

const st = themed(() => ({
  row: { gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: c.border },
  detail: { marginTop: 3 },
}));
