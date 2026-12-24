import { SET_TYPE_LABEL } from '../data/exercises';
import type { Exercise, Session, Unit } from '../types';
import { setE1rm } from './calc';
import { fmtNum, fmtTime } from './format';
import { modeOf } from './mode';
import { dateKeyOf } from './profile';
import { groupRuns } from './superset';

/**
 * 기록을 표 계산 앱에서 여는 CSV로 바꾸는 순수 함수 모음. React Native를 import하지 않는다.
 * 완료한 세트마다 한 줄이고 워밍업도 넣는다(세트 유형 칸으로 거를 수 있다).
 * 묶음 칸의 번호가 같은 운동은 그날 번갈아 한 것이다(기록마다 1부터).
 * 새 기록이 표의 아래에 붙도록 오래된 기록부터 적는다.
 */

const HEADER = [
  '날짜',
  '시작 시각',
  '운동',
  '세트 번호',
  '세트 유형',
  '무게',
  '단위',
  '횟수',
  '버틴 시간(초)',
  '목표 RPE',
  '수행 RPE',
  '추정 1RM',
  '휴식(초)',
  '템포',
  '실패',
  '통증',
  '세트 메모',
  '변형',
  '운동 메모',
  '세션 메모',
  '묶음',
];

/** 쉼표, 따옴표, 줄바꿈이 든 칸은 따옴표로 감싼다 (RFC 4180) */
const quote = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** 사용자가 적은 글자 칸. 표 계산 앱이 수식으로 실행하지 않도록 수식을 여는 글자로 시작하면 앞에 '를 붙인다 */
const textCell = (v: string) => quote(/^[=+\-@\t\r\n]/.test(v) ? `'${v}` : v);

/** 숫자 칸. 보조 무게(음수)도 숫자로 읽히도록 그대로 적고, 없으면 비운다 */
const numCell = (v: number | null | undefined) => (v == null ? '' : fmtNum(v, 2));

export function sessionsToCsv(
  sessions: Session[],
  unit: Unit,
  exerciseById: (id: string) => Exercise | undefined,
  exerciseName: (id: string) => string,
): string {
  const rows = [HEADER.map(quote)];
  for (const session of [...sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    const groups = groupRuns(session.exercises).filter((run) => run.length > 1);
    for (const entry of session.exercises) {
      const group = groups.findIndex((run) => run.includes(entry));
      const mode = modeOf(exerciseById(entry.exerciseId));
      entry.sets.forEach((s, i) => {
        if (!s.done) return;
        // 화면과 같이 맨몸 운동과 시간 기준 운동은 1RM을 추정하지 않는다
        const est = mode.bodyweight || mode.timed ? null : setE1rm(s);
        rows.push([
          dateKeyOf(session.startedAt),
          fmtTime(session.startedAt),
          textCell(exerciseName(entry.exerciseId)),
          String(i + 1),
          SET_TYPE_LABEL[s.type],
          numCell(s.weight),
          unit,
          numCell(s.reps),
          numCell(s.holdSec),
          numCell(s.plannedRpe),
          numCell(s.rpe),
          est == null ? '' : fmtNum(est),
          numCell(s.restSec),
          textCell(s.tempo),
          s.failed ? '실패' : '',
          textCell(s.pain),
          textCell(s.note),
          textCell(entry.variation),
          textCell(entry.note),
          textCell(session.post?.note ?? ''),
          group < 0 ? '' : String(group + 1),
        ]);
      });
    }
  }
  // 맨 앞의 BOM이 있어야 엑셀이 한글을 UTF-8로 읽는다
  return '\uFEFF' + rows.map((r) => r.join(',') + '\r\n').join('');
}
