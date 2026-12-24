/**
 * 오늘 세트로 무게를 맞추는 제안(autoreg.ts), 컨디션 관찰(condition.ts), 가벼운 주 제안(deload.ts)이 쓰는 기준.
 * 연구나 사용자의 결정이 아니라 구현하면서 조심스럽게 정한 초안이다(2026-12-24). 까닭은 docs/project-notes.md에 있다.
 * 여기 값을 바꾸면 그 문서도 함께 고친다.
 */

/* 오늘 세트 기준 무게 */

/** 이보다 쉬웠던 세트는 남은 횟수를 가늠하기 어려워 1RM의 근거로 쓰지 않는다 */
export const MIN_TRUST_RPE = 7;
/** 지금 무게와의 차이가 이보다 작으면 RPE를 0.5만큼 잘못 고른 것과 구분되지 않아 제안하지 않는다 */
export const MIN_CHANGE_RATIO = 0.02;
/** 계획보다 한 번에 올리는 한도. RPE를 1.5쯤 잘못 적은 크기다. 무거운 쪽으로 틀리는 것이 더 위험해 낮추는 한도보다 좁다 */
export const MAX_RAISE_RATIO = 0.05;
/** 계획보다 한 번에 낮추는 한도. RPE 3쯤의 차이라 그보다 크면 잘못 적었거나 다른 변형일 수 있다 */
export const MAX_LOWER_RATIO = 0.1;

/* 컨디션과 수행 */

/** 평소 추정 1RM: 그 전 BASELINE_DAYS일 안의 마지막 BASELINE_SESSIONS회의 가운데 값. BASELINE_MIN회보다 적으면 비교하지 않는다 */
export const BASELINE_SESSIONS = 5;
export const BASELINE_MIN = 3;
export const BASELINE_DAYS = 42;
/** 컨디션을 비교할 기간 */
export const CONDITION_DAYS = 182;
/** 이 시간보다 적게 잔 날을 나쁜 날로 본다 */
export const BAD_SLEEP_HOURS = 6;
/** 1(좋음)~5(나쁨)에서 이 값부터 나쁜 날로 본다 */
export const BAD_SCORE = 4;
/** 나쁜 날과 그 밖의 날이 각각 이만큼 있어야 견준다 */
export const MIN_CONDITION_SESSIONS = 5;
/** 두 평균의 차이(%p)가 이보다 작으면 뚜렷하지 않다고 적는다 */
export const CLEAR_DIFF_PCT = 1.5;

/* 가벼운 주 제안 */

/** 이 기간에 기록이 DELOAD_MIN_SESSIONS회 이상 있고, 첫 기록이 이보다 오래됐어야 판단한다 */
export const DELOAD_HISTORY_DAYS = 42;
export const DELOAD_MIN_SESSIONS = 12;
/** 위 기간에 이만큼 쉰 적이 있으면(지금 쉬고 있어도) 제안하지 않는다 */
export const LAYOFF_DAYS = 10;
/** 겹쳐야 하는 신호 수 */
export const MIN_SIGNALS = 2;
/** 힘과 미달은 최근 이만큼의 주와 그 앞 USUAL_WEEKS주(그 사람의 평소)를 견준다 */
export const RECENT_WEEKS = 2;
export const USUAL_WEEKS = 4;
/**
 * 힘이 떨어짐(RPE를 쓰는 하나뿐인 신호): 추정 1RM이 최근 RECENT_WEEKS주 모두 평소보다 이만큼 낮음. RPE 1쯤의 차이다.
 * 한 주만 나빴던 것은 세지 않고, 주마다 WEAK_MIN_SESSIONS회, 평소에 USUAL_MIN_SESSIONS회가 있어야 견준다
 */
export const WEAK_RATIO = 0.03;
export const WEAK_MIN_SESSIONS = 2;
export const USUAL_MIN_SESSIONS = 6;
/**
 * 계획한 횟수를 못 채움(RPE를 보지 않는 신호): 미달이나 실패가 최근 MISS_MIN_SESSIONS회 이상의 운동에서 나왔고,
 * 그 비율이 평소보다 MISS_MIN_RISE 이상 높고, 최근 RECENT_WEEKS주에 모두 있음
 */
export const MISS_MIN_SESSIONS = 3;
export const MISS_MIN_RISE = 0.1;
/** 세트 급증: 최근 7일의 본운동 세트가 그 앞 JUMP_BASE_WEEKS주 평균의 JUMP_RATIO배 이상이고 JUMP_MIN_SETS세트 이상 많음 */
export const JUMP_BASE_WEEKS = 4;
export const JUMP_RATIO = 1.5;
export const JUMP_MIN_SETS = 10;
/** 최근 7일의 본운동 세트가 앞 주 평균의 이 비율보다 적으면 이미 가볍게 하는 중이다 */
export const ALREADY_LIGHT_RATIO = 0.7;
/** 가벼운 주의 세트 수(평소의 비율) */
export const LIGHT_WEEK_RATIO = 0.5;
/** 닫으면 이만큼 다시 보이지 않는다 */
export const DELOAD_SNOOZE_DAYS = 21;
