# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

세트별 RPE까지 기록하는 개인용 운동 일지 앱이다 (React Native + Expo SDK 58, TypeScript). 화면 문구는 한국어로 쓴다.

제품 결정 사항과 아직 구현하지 않은 것은 아래 파일에 있다. 기능을 추가하거나 방향을 바꾸기 전에 확인한다.

@docs/project-notes.md

## 명령

```bash
npm install
npm test                                   # 계산 로직 테스트 (node:test + tsx)
npx tsx --test --test-name-pattern="e1rm" tests/calc.test.ts   # 테스트 하나만 실행
npm run typecheck                          # tsc --noEmit (tests/는 검사 대상에서 제외됨)
npx expo start                             # 개발 서버 (Expo Go)
npx expo export --platform web             # 웹 번들 생성. dist/를 정적 서버로 띄워 화면을 확인할 수 있다
npm run ios:device                         # 연결된 아이폰에 Release 빌드 설치 (Mac + Xcode 필요)
```

린터는 설정되어 있지 않다.

패키지는 `npx expo install <패키지>`로 추가한다. 이 명령이 네트워크 문제로 실패하면 `node_modules/expo/bundledNativeModules.json`에서 SDK에 맞는 버전을 찾아 `npm install`로 설치한다.

Expo API는 SDK마다 바뀐다. 기억에 의존하지 말고 `node_modules/<패키지>/build/*.d.ts`나 `https://docs.expo.dev/versions/v58.0.0/` 문서를 확인한다.

## 구조

### 화면 전환

내비게이션 라이브러리를 쓰지 않는다. `App.tsx`의 `Root`가 `tab`과 `route` 상태로 화면을 고르고, 각 화면은 `onBack`, `onFinish` 같은 콜백으로만 이동을 요청한다. 화면을 추가하면 `Route` 타입, 본문 분기, 안드로이드 뒤로 가기 처리(`BackHandler`) 세 곳을 함께 고친다.

운동 흐름은 `checkin`(운동 전 입력) → `workout` → `finish`(운동 후 입력) → `session`(저장된 기록 상세) 순서다. `profile`은 설정 탭에서 들어가는 프로필 화면이다. 프로그램 목록 화면(`ProgramsScreen.tsx`)은 하단 탭 바의 "프로그램" 탭이고, `program`은 거기서 여는 프로그램 편집 화면(`ProgramEditScreen.tsx`)이다. 프로그램 편집 화면도 세트 줄과 시트를 운동 중 화면과 함께 쓴다(`SetRow`의 `planning`, `RpeSheet`의 `targetOnly`, `SetDetailSheet`의 `typeOnly`). `edit`은 기록 상세에서 들어가는 기록 수정 화면(`SessionEditScreen.tsx`)이다. 고친 내용을 화면이 들고 있다가 "저장"을 누르면 `updateSession`으로 반영한다. 세트 줄과 시트(무게를 굴려 고르는 창 포함)는 운동 중 화면의 것(`SetRow`, `WorkoutSheets.tsx`)을 함께 쓰고, `SetRow`에 `onToggleDone`을 넘기지 않으면 완료 버튼이 없는 수정용 줄이 되고, 프로그램 편집 화면은 세트 줄을 `SwipeRow`로 감싸 왼쪽으로 밀어 지운다(`onEdit`을 넘기지 않으면 삭제 버튼만 있다). 여기서 더하는 세트는 `done: true`로 만든다.

처음 설치하면 `Settings.onboarded`가 없어서 `Root`가 다른 화면 대신 첫 실행 화면(`WelcomeScreen.tsx`)을 보여 준다.

프로필은 키(`Settings.height`)와 날짜별 몸 기록(`Settings.bodyLog`, 체중과 골격근량, 날짜마다 하나, 최신순)이고 설정과 같은 키에 저장되어 백업에도 함께 들어간다. `src/lib/profile.ts`가 이 기록을 다루는 순수 함수 모음이다(테스트는 `tests/profile.test.ts`). 여기의 `withProfile`은 기록을 불러올 때와 백업을 가져올 때 예전 형식을 맞춘다. 프로필 화면의 기록 줄은 `src/components/SwipeRow.tsx`로 감싸 왼쪽으로 밀면 편집·삭제 버튼이 나오고 끝까지 밀면 바로 지워진다(제스처 라이브러리 없이 `PanResponder`로 만들어 웹에서도 마우스로 밀 수 있다). 쓰던 기기면 `onboarded`를 채우고, 예전에 운동 전마다 적던 체중(`PreCheck.bodyWeight`)을 날짜별 몸 기록으로 옮긴다.

### 상태와 저장

`src/store.tsx`의 `StoreProvider` 하나가 모든 상태를 가진다. 핵심은 두 가지를 구분하는 것이다.

- `active`: 진행 중인 운동. `updateActive`로 바꿀 때마다 즉시 저장되므로 앱이 종료돼도 이어서 기록할 수 있다.
- `sessions`: 저장이 끝난 기록(최신순). `finishSession`이 `active`를 여기로 옮기며, 이때 완료 표시하지 않은 세트와 세트가 없는 운동은 버린다.

`src/lib/storage.ts`는 AsyncStorage에 세션마다 별도 키(`session:<id>`)로 저장하고 `sessionIndex`에 id 목록을 둔다. 안드로이드는 키 하나의 값이 약 2MB를 넘으면 읽지 못하므로 전체 기록을 한 키에 넣지 않는다.

기록이 말없이 사라지지 않게 `storage.ts`가 지키는 규칙이다(테스트는 `tests/storage.test.ts`. `tests/asyncStorageFakes.ts`의 웹과 아이폰 저장소 둘 다에서 단계마다 실패시키고 끊어 본다). 저장 형식을 바꿀 때 함께 지킨다.

- 불러오기에 실패하면 아무것도 쓰지 않고 다시 시도하는 화면(`StorageNotice.tsx`의 `LoadFailed`)만 보여 준다. `ready`는 불러오기에 성공해야 true가 된다.
- 색인은 `storage.ts`가 관리한다. 읽지 못한 기록의 id는 색인에 남기고 값도 지우지 않으며, 몇 건인지 화면에 알린다. 색인에 없는 `session:` 키는 불러올 때 되찾는다. 그래서 지울 때는 색인에서 먼저 뺀다.
- 읽지 못한 값이 든 키에 새 값을 쓸 때는 원본을 `corrupt:<키>`에 먼저 남긴다.
- 읽기와 쓰기는 한 줄로 차례로 한다. 실패한 쓰기는 버리지 않고 다음 쓰기나 `retry` 때 다시 하며, 그동안 화면 위에 알린다. 운동을 끝낼 때는 기록이 저장된 뒤에만 `activeSession`을 비우고, 둘 다 남아 있으면 불러올 때 기록 쪽을 쓴다.
- 백업 가져오기는 새 값을 모두 `restore:<키>`에 쓴 뒤 `restoreCommit`을 쓰고 제자리로 옮긴다. `restoreCommit`이 있으면 불러올 때 옮기기를 이어서 끝내고, 없으면 `restore:` 키를 버린다. 저장하는 키를 늘리면 `stageRestore`와 `applyRestore`에도 넣는다. 저장하지 못한 내용이 남아 있으면 먼저 저장해 보고, 안 되면 가져오기를 거절한다.
- 아이폰의 AsyncStorage는 쓰기에 실패한 뒤 같은 쓰기를 다시 하면 저장하지 않고도 성공했다고 할 수 있다. 저장소를 바꾸는 일은 반드시 `mutate`(`setRaw`, `setMany`, `remove`)를 거치고, 값은 `encode`로 1024자보다 길게 만들어 쓴다(까닭은 `storage.ts`의 주석).
- 아이폰은 읽기가 한 번 거절된 키를 메모리의 목록에서 빼므로, 그 뒤에 무엇이든 쓰면 그 값을 영영 찾을 수 없다. 그래서 기록의 읽기가 거절되면 쓰지 않고 앱을 다시 켜게 하고, 다시 켜도 거절되는 기록만(`rejectedReads`에 적어 둔다) 읽지 못한 것으로 두고 시작한다.

`Session`이나 `SetEntry`에 필드를 추가하면 이미 저장된 기록과 백업 파일(`src/lib/backupFile.ts`의 `parseBackup`)에는 그 필드가 없다는 점을 처리해야 한다. 새 필드의 모양도 `parseBackup`에서 확인한다.

백업 파일은 `src/lib/backupFile.ts`의 순수 함수 `parseBackup`이 읽는다(테스트는 `tests/backupFile.test.ts`). 없는 항목은 기본값으로 채우고, 있는데 모양이 틀린 항목이 하나라도 있으면 기록을 버리지 않고 파일 전체를 거절한다. 앱이 아는 것(`BACKUP_VERSION`)보다 높은 `version`도 거절한다. 형식을 바꿀 때는 번호를 올리고 `MIGRATIONS`에 옮기는 함수를 더한다. 파일을 고르고 공유하는 일은 `backup.ts`가 한다.

백업을 내보내면 `useBackupExport`가 `Settings.lastBackupAt`에 시각을 적는다. 공유 창은 파일을 실제로 저장했는지 알려 주지 않으므로 화면에는 "저장"이 아니라 "내보낸 날"이라고 쓴다. 홈에 내보내라는 줄을 띄울지는 `src/lib/backupReminder.ts`가 정한다(테스트는 `tests/backupReminder.test.ts`).

`src/lib/csv.ts`는 완료한 세트마다 한 줄인 CSV를 오래된 기록부터 만드는 순수 함수다(테스트는 `tests/csv.test.ts`). 사용자가 적은 글자는 `textCell`을 거쳐 수식으로 실행되지 않게 한다. CSV는 다시 가져올 수 없으므로 내보내도 `lastBackupAt`을 바꾸지 않는다.

### 계산

`src/lib/calc.ts`는 React Native를 import하지 않는 순수 함수 모음이라 Node에서 바로 테스트한다. 추정 1RM, 볼륨, 횟수별 PR, 주간 부위별 집계가 여기 있고, 화면은 저장된 값이 아니라 이 함수들의 결과를 그때그때 계산해 보여 준다.

추정 1RM과 1RM 대비 무게는 같은 RPE 표(`RPE_PCT`, 횟수와 RPE에 따른 1RM 대비 %)를 쓴다. `e1rm`은 무게를 표의 비율로 나누고 `weightFor`는 곱하므로 서로 되돌려진다. 통계 탭의 "1RM 대비 무게"가 `weightFor`를 쓴다.

운동별 합계(세트 수, 볼륨, 평균 휴식)는 `entrySummary`가 운동 하나를, `periodSummary`가 기간(`periodRange`의 주·달·해)을 계산한다. 기록 상세는 운동 이름 아래에, 통계 탭은 "기간별 합계"에 보여 준다. 평균 휴식은 본운동 세트 앞에서 잰 `restSec`의 평균이고, 그 운동의 첫 세트 앞 휴식은 앞 운동에서 넘어온 시간이라 뺀다. `restSec`은 직전 세트를 완료한 뒤 이 세트를 완료할 때까지의 시간이고, 묶음의 같은 바퀴 안에서 넘어온 세트에는 적지 않는다(null). 그래서 묶은 운동의 평균 휴식에도 한 바퀴 뒤에 쉰 시간만 들어가고, 바퀴마다 먼저 한 운동 쪽에 잡힌다.

통계 탭의 "추이"는 `trendSeries`가 최근 여러 기간(주 12개, 달 12개, 해 5개)의 볼륨, 세트 수, 휴식, 최고 추정 1RM을 구하고 `src/components/TrendChart.tsx`가 그린다. 범위(`TrendScope`)는 전체, 운동 하나, 큰 구분 하나, 자세한 부위 하나다. 차트는 한 장에 값 한 가지만 그리고, 막대나 점을 누르면 그 기간의 값과 앞 기록과의 차이(`trendDelta`)를 위에 크게 적는다.

집계 규칙은 `isWorkSet`과 `isEffectiveSet`에 모여 있다. 워밍업 세트와 완료 표시하지 않은 세트는 모든 집계에서 빠지고, 12회를 넘는 세트는 1RM 추정과 PR에서 빠진다. 규칙을 바꾸면 `tests/calc.test.ts`를 함께 고친다.

`src/lib/plan.ts`도 같은 방식의 순수 함수 모음이다(테스트는 `tests/plan.test.ts`). 지난 운동을 오늘 계획으로 복사하고, 세트의 계획값(`plannedWeight`, `plannedReps`)과 수행값의 차이를 판단한다. 계획값은 세트를 불러올 때 정해지고 그 뒤 무게와 횟수를 고쳐도 바뀌지 않는다. 운동 중 다음에 할 세트 아래에 뜨는 추천 무게도 여기서 계산한다. `overloadSuggestion`이 지난번 같은 순서 세트에 증량 폭(`Settings.weightStep`, 없으면 `weightStepFor`의 기본값)을 더해 구한다. 증량 폭은 휠(`Wheel.tsx`의 `StepWheels`)을 굴려 고르고 `MIN_WEIGHT_STEP`(0.5) 이상만 저장한다. 세트의 계획값은 예전 기록에 없으므로 항상 없는 경우를 처리한다. 예전 기록에는 지금은 쓰지 않는 `plan`(세션 목표 RPE, 블록·주차·운동일 이름)이 남아 있을 수 있는데 읽지 않는다.

세트에는 목표 RPE(`plannedRpe`)와 수행 RPE(`rpe`)가 따로 있다. `overloadSuggestion`은 지난번 세트가 실패 없이 계획 횟수를 채우고 수행 RPE가 목표 RPE 이하였을 때만 올리고, 아니면 같은 무게와 그 까닭(`reason`)을 낸다. 목표가 있는데 수행 RPE를 적지 않은 세트도 올리지 않는다. 추정 1RM은 수행 RPE로만 계산한다.

`src/lib/program.ts`는 프로그램(운동 묶음, `Program`)의 순수 함수 모음이다(테스트는 `tests/program.test.ts`). 프로그램이 정하는 것은 운동, 세트 수, 세트 유형, 목표 횟수, 목표 RPE, 선택으로 운동별 증량 폭이다. 프로그램의 무게는 그 운동의 기록이 없을 때만 쓰는 시작값이고, 기록이 있으면 `planFromProgram`이 세트마다 그 세트를 마지막으로 한 기록에 `nextWeight`를 적용한 무게를 미리 채운다. `nextWeight`는 목표 횟수나 목표 RPE가 지난번과 다르면 `overloadSuggestion`의 무게를 RPE 표의 비율로 환산하고, 운동 중 추천 무게도 같은 함수를 쓴다. 증량 폭은 프로그램의 운동별 값(`ProgramItem.weightStep`, 0이면 올리지 않음)이 먼저고 없으면 설정의 기본 증량 폭이다(`plan.ts`의 `stepFor`). 운동 전 화면에서 프로그램을 여러 개 골라 합쳐 시작할 수 있고(`planFromPrograms`, 겹치는 운동은 한 번만), 기록에는 `programIds`와 운동마다 `programId`가 남는다. 운동 후 화면에서 반영하기로 한 프로그램 변경(`programChanges`)을 `finishSession`이 저장한다. 프로그램은 설정과 별도 키(`programs`)에 저장하고 백업에도 들어간다. 이 필드들은 예전 기록과 백업에는 없다. 프로그램을 "루틴"이라 부르고 그 루틴을 차례로 도는 순서를 "프로그램"이라 부르던 때가 있어서, 저장소와 백업을 읽을 때 `readPrograms`가 모양이 맞는 것만 고르고 예전 `routines` 키의 값을 이어받는다.

지난 기록의 세트와 견줄 때는 줄 번호가 아니라 `src/lib/matchSets.ts`의 `matchPrevSets`를 쓴다(테스트는 `tests/matchSets.test.ts`, `tests/warmup.test.ts`). 기록에는 완료한 세트만 남아 건너뛴 세트가 있으면 줄이 밀리기 때문이다. 워밍업은 워밍업끼리, 본운동 세트는 본운동 세트끼리 목표(횟수, 본운동 세트는 유형과 목표 RPE까지)의 순서로 짝짓고, 목표가 같은 세트는 계획 무게(`plannedWeight`, 없으면 수행 무게)가 그때 예상한 무게와 가까운 쪽으로 정한다. 그래서 마지막 기록 하나가 아니라 `exerciseRecords`(그 운동의 기록들)를 받아, 빠짐없이 한 가장 최근 기록부터 차례로 따라온다. 지난번에 건너뛴 세트는 더 앞의 기록에서 찾고, 없으면 프로그램에 적힌 무게다. 백오프와 드롭은 다른 유형의 무게를 받지 않는다. 프로그램의 무게(`carriedWeights`)와 운동 중 화면의 "이전", 추천 무게, 휠의 시작값이 모두 이것을 쓴다.

`src/lib/plates.ts`는 한쪽에 끼울 원판(`platesFor`)과 운동에 쓰는 바(`barbellFor`)를 구하는 순수 함수 모음이다(테스트는 `tests/plates.test.ts`). 바벨 운동인지는 `data/exercises.ts`의 `BARBELL_EXERCISES`가 정하고, 운동 중 화면의 운동 옵션에서 고친 값은 `Settings.barByExercise`에 저장된다. 기본 바 무게와 가진 원판은 `Settings.barWeight`, `Settings.plates`이고 없으면 단위별 기본값이다. 무게 단위를 바꾸면 `withoutBarWeights`로 이 숫자들을 지운다. `src/lib/warmup.ts`는 첫 본 세트 무게에서 워밍업 세트를 만든다(`warmupsFor`, `withWarmups`, 테스트는 `tests/warmup.test.ts`).

오늘 몸 상태에 맞춘 제안은 순수 함수 파일 셋이고, 기준 숫자는 모두 `src/lib/autoregRules.ts`에 있다(고치면 `docs/project-notes.md`도 고친다). `autoreg.ts`의 `todayWeight`는 오늘 끝낸 세트로 다음 세트의 무게를 권하며, 결과가 `none`일 때만 운동 중 화면이 지난번 기준 추천(`nextWeight`)을 띄운다. 한도는 지금 칸의 무게가 아니라 계획값에서 재야 누를 때마다 더 움직이지 않는다. `condition.ts`는 컨디션이 나쁜 날과 그 밖의 날의 추정 1RM을 견주고(`ConditionSection.tsx`), `deload.ts`는 피로 신호가 겹칠 때 가벼운 주를 권한다(홈의 `DeloadRow.tsx`). 날마다의 추정 1RM을 견줄 때는 `calc.ts`의 `ratedOnly`로 RPE 없는 세트를 뺀다. 테스트는 `tests/autoreg.test.ts`, `tests/condition.test.ts`, `tests/deload.test.ts`다.

`src/lib/digest.ts`는 사용자가 쓰는 AI 앱에 보낼 기록 요약(기간, 기록 하나)을 글로 만드는 순수 함수 모음이다(테스트는 `tests/digest.test.ts`). 숫자는 `calc.ts`와 `plan.ts`의 결과를 쓰고 여기서 새로 계산하는 규칙을 만들지 않는다. 메모와 통증은 기본으로 빼고, 운동 수와 메모 수에 상한을 둬 12주도 4,000자 안에 들게 한다. `src/components/DigestSheet.tsx`가 보낼 글을 그대로 보여 주고 공유 창을 띄우며, 통계 탭과 기록 상세에서 연다. 앱이 직접 보내는 곳은 없다.

`src/lib/superset.ts`는 묶음(슈퍼세트)의 순수 함수 모음이다(테스트는 `tests/superset.test.ts`). 목록에서 이웃한 운동들이 같은 `groupId`(`ExerciseEntry`, `ProgramItem`)를 가지면 한 묶음이다. 짝이 없는 `groupId`는 묶지 않은 것과 같으므로 `groupId`를 직접 비교하지 말고 `groupRuns`로 읽는다(저장할 때 운동이 빠져 하나만 남은 기록이 있을 수 있다). 운동을 지우거나 다른 곳으로 복사할 때는 `regroup`으로 id를 새로 붙이고 하나만 남은 묶음을 푼다. 세트를 하는 순서는 `setSequence`, 한 바퀴는 `roundOf`가 정한다. 화면은 `components/GroupFrame.tsx`의 `GroupFrame`(왼쪽 줄)과 `GroupField`(운동 옵션의 묶기·풀기)를 쓴다.

`src/lib/describe.ts`는 세트와 운동을 화면 문구로 바꾸는 순수 함수 모음이다(테스트는 `tests/describe.test.ts`). 운동 중 화면(`WorkoutScreen.tsx`, `components/SetRow.tsx`)과 기록 상세 화면(`SessionScreen.tsx`)이 함께 쓰므로, 세트에 보여 줄 항목을 추가할 때는 여기 `setDetails`를 고친다.

무게와 횟수, 휴식 시간은 `src/components/Wheel.tsx`의 휠을 굴려 고른다(`ScrollView`로 만들어 웹에서도 굴러간다). 굴림이 멈추면 가까운 칸으로 끌어당기고 숫자가 한 번 튀며 자리 잡는다(웹에는 칸에 맞춰 멈추는 기능이 없어 이 동작이 그 역할도 한다). 값과 칸 번호를 바꾸는 순수 함수는 `src/lib/wheel.ts`에 있다(테스트는 `tests/wheel.test.ts`). 무게 휠은 정수 부분을 백·십·일의 자리마다 따로 굴린다(`splitDigits`, `withDigit`). 휠의 칸마다 `무게 십의 자리 2`, `휴식 시간 분 3` 같은 `accessibilityLabel`이 붙어 있어 브라우저 자동화에서는 칸을 눌러 고를 수 있다.

운동 시간은 `src/lib/duration.ts`의 `sessionDurationSec`으로 구한다(테스트는 `tests/duration.test.ts`). 운동 중 화면의 일시 중지 버튼이 `Session.pausedAt`에 멈춘 시각을 적고, 다시 시작하면 멈춰 있던 시간을 `Session.pausedMs`에 더한다. 운동 시간은 끝난 시각에서 시작 시각과 `pausedMs`를 뺀 값이므로 화면에서 `endedAt - startedAt`을 직접 계산하지 않는다. 일시 중지하면 흐르던 휴식 타이머도 끝난다. 기록 수정 화면에서 운동 시간을 고치면 `withDuration`이 `endedAt`을 옮긴다.

`src/lib/rest.ts`는 휴식 타이머의 순수 함수 모음이다(테스트는 `tests/rest.test.ts`). 휴식 시간은 운동마다 따로 둘 수 있고(`Settings.restByExercise`, 없으면 기본값 `restTargetSec`), 마지막으로 완료한 세트의 운동 것을 쓴다. 묶음은 한 바퀴를 다 돌아야 타이머가 흐르고 묶은 운동 중 가장 긴 시간을 쓴다(`restState`의 `exerciseIds`를 `restTargetOf`에 넘긴다). 세트를 끝내면 운동 중 화면에 이 시간에서 줄어드는 타이머 창(`WorkoutScreen.tsx`의 `RestTimer`)이 뜬다. "휴식 중지"를 누르면 `Session.restStoppedAt`에 시각을 적어 타이머를 끝내고, 다음 세트를 완료하면 다시 시작한다. 운동 중 화면이 떠 있을 때의 알람 소리는 `src/lib/alarm.ts`(expo-audio)가 내고, 그 밖의 경우는 `App.tsx`가 휴식이 끝나는 시각에 맞춰 예약해 둔 로컬 알림(`src/lib/restNotification.ts`, expo-notifications)이 울린다. 웹에는 알림이 없어 `restNotification.web.ts`의 빈 함수를 쓴다.

아이폰에서는 같은 시각까지 줄어드는 실시간 현황(Live Activity)도 띄운다. `src/lib/restActivity.ios.tsx`(expo-widgets, `@expo/ui/swift-ui`)가 다이내믹 아일랜드와 잠금 화면의 모양을 정하고, `App.tsx`의 같은 effect가 `syncRestActivity`로 시작·갱신·종료한다. 웹과 안드로이드는 `restActivity.tsx`의 빈 함수를 쓴다(확장자가 `.ts`면 번들러가 `.ios.tsx`보다 먼저 골라 아이폰에서도 빈 함수가 된다). `'widget'` 지시어가 붙은 함수는 빌드 때 문자열로 바뀌어 위젯 확장에서 따로 실행되므로 함수 밖의 상수나 함수를 참조할 수 없다(필요한 값은 props로 넘긴다). 앱이 백그라운드에 있으면 현황을 고칠 수 없어서 휴식이 끝난 뒤의 모습은 `staleDate`와 `environment.isStale`로 정하는데, 시뮬레이터에서는 이 값이 바뀌지 않아 0:00만 남았다.

무게 단위(kg/lb) 설정은 표시 문자열만 바꾼다. 저장된 숫자는 환산하지 않는다.

### 인체 그림

운동한 부위는 인체 그림으로 보여 준다. 도형은 `src/data/bodyFigure.ts`에 좌표로 적혀 있고(몸의 왼쪽 절반만 적고 뒤집어 쓴다), `src/components/BodyFigure.tsx`가 `react-native-svg`로 그린다. 조각은 자세한 부위(`Muscle`)마다 따로 있고, 부위마다 세트 수를 `calc.ts`의 `muscleLevel`로 농도 단계로 바꿔 칠한다. 운동한 부위는 열 색(`c.heat`)이고 단계가 높을수록 짙으며, 하지 않은 부위는 철 색이다. 통계 탭은 한 주의 유효 세트 수(`WEEK_LEVEL_STEPS`), 기록 상세는 그 기록의 본운동 세트 수(`SESSION_LEVEL_STEPS`)를 쓴다. 부위는 큰 구분(`MuscleGroup`: 가슴, 등, 어깨, 팔, 코어, 하체)과 그 안의 자세한 부위(`Muscle`: 윗가슴, 광배근, 전면 삼각근 등) 두 단계이고, 어느 부위가 어느 구분에 드는지는 `src/data/exercises.ts`의 `MUSCLE_GROUPS` 한 곳에 적는다. 자세한 부위를 추가하면 그림의 조각에도 넣는다(`tests/bodyFigure.test.ts`가 빠진 부위를 잡는다).

운동 하나는 자세한 부위를 여러 개 가진다(`Exercise.muscles`). 집계는 부위마다 세트를 하나씩 센다(`muscleStats`). 큰 구분으로 셀 때는(`groupStats`) 한 운동이 같은 구분의 부위를 여럿 써도 세트를 한 번만 센다. 그래서 큰 구분의 세트 수는 자세한 부위의 합이 아니다. 두 단계로 나누기 전에 저장된 값(`chest`, `back`, `shoulders`, `core`)은 `cleanMuscles`가 그 구분의 부위 전부로 바꾼다. 사용자가 운동 선택 창(`ExercisePicker.tsx`)에서 고친 부위는 `Settings.musclesByExercise`에 저장되고 `store.tsx`가 운동 목록에 입힌다(`src/lib/muscles.ts`의 `applyMuscleEdits`, 테스트는 `tests/muscles.test.ts`). 기록에는 운동 id만 있으므로 부위를 고치면 지난 기록의 집계도 바뀐다. 직접 추가한 운동은 같은 창에서 이름을 바꾸거나 지울 수 있다. 지운 운동은 저장에서 빼지 않고 `Exercise.deleted`만 붙여 운동 선택 목록에서 감추므로 지난 기록에는 이름과 부위가 남는다. 예전에 추가한 운동에는 `muscle` 하나만 저장돼 있어 불러올 때와 백업을 가져올 때 `normalizeExercise`로 맞춘다.

### 맨몸 운동과 시간 기준 운동

운동마다 기록 방식 두 가지를 켤 수 있다(`Exercise.bodyweight`, `Exercise.timed`). 운동 선택 창의 운동 설정에서 고르고, 고친 값은 부위와 같은 방식으로 `Settings.modeByExercise`에 저장돼 `store.tsx`가 운동 목록에 입힌다(`src/lib/mode.ts`, 테스트는 `tests/mode.test.ts`). 화면은 `modeOf(exerciseById(id))`로 방식을 얻어 `SetRow`와 `describe.ts`의 `setSummary`, `setDetails`, `loadText`, `amountText`에 넘긴다.

- 맨몸 운동은 `SetEntry.weight`가 몸에 더한 무게다. 없거나 0이면 맨몸, 음수면 덜어 준 보조 무게다. 더한 무게만으로는 1RM을 추정할 수 없어서 화면에서 e1RM과 신기록 표시를 감춘다(`calc.ts`는 방식을 모르므로 감추는 일은 화면이 한다). 볼륨은 0보다 큰 무게만 센다.
- 시간 기준 운동은 횟수 대신 버틴 시간을 `SetEntry.holdSec`(초)에 적는다. `isWorkSet`은 횟수나 버틴 시간 중 하나가 있으면 본운동 세트로 센다. 횟수가 없으므로 볼륨과 e1RM은 없다. 계획값은 `plannedHoldSec`이다.
- 통계 탭의 운동별 기록은 이 두 방식의 운동에서 추정 1RM 대신 최다 횟수나 최장 시간(`bestPerSession`)을 보여 준다.

기록에는 운동 id만 있으므로 방식을 고치면 지난 기록도 새 방식으로 보인다. 방식을 바꾸기 전에 적은 횟수나 시간은 지우지 않고 `amountText`가 그대로 보여 준다.

### 자세 분석(시험 기능)

옆에서 찍은 스쿼트 영상에서 관절 각도, 반복, 바벨 경로, 무게중심을 어림한다. 설정의 "시험 기능"에서 들어가고(`FormCheckScreen.tsx`), 네이티브 모듈이 없는 곳(웹, 안드로이드, Expo Go)에서는 `poseVideoAvailable`이 false라 줄이 보이지 않는다.

- 영상을 읽고 관절과 바벨을 찾는 일은 로컬 Expo 모듈 `modules/pose-video`(Swift, Vision)가 기기 안에서 한다. 계산은 순수 함수인 `src/lib/pose.ts`(각도, 영상 상태)와 `src/lib/balance.ts`(반복, 무게중심, 발 위치)가 한다(테스트는 `tests/pose.test.ts`, `tests/balance.test.ts`).
- 관절은 이름 없이 순서로만 넘어오므로 `PoseExtractor.swift`의 `joints`와 `pose.ts`의 `JOINTS`는 순서까지 같아야 한다(`tests/pose.test.ts`가 두 파일을 견준다).
- `src/lib/poseVideo.ios.ts`가 네이티브 모듈을 부르고, 그 밖에서는 `poseVideo.ts`의 빈 함수를 쓴다. 함수를 바꾸면 두 파일을 함께 고친다. 하던 분석은 `AbortSignal`로 멈춘다.
- 네이티브가 준 관절은 `steadySides`로 좌우가 뒤바뀐 프레임을 바로잡은 뒤에 쓴다(`FormCheckScreen.tsx`).
- 기록 저장소에는 아무것도 쓰지 않는다. 사진 선택 창이 캐시의 `ImagePicker` 폴더에 만드는 영상 사본은 다른 영상을 고르거나 화면을 나갈 때 지우고, 앱이 꺼져 남은 것은 화면을 열 때 지운다. 다른 기능에서 `expo-image-picker`를 쓰게 되면 이 폴더를 통째로 지우는 `clearPickedVideos`를 고친다.
- `VideoFrames.swift`, `PoseExtractor.swift`, `BarTracker.swift`는 Expo에 기대지 않아 맥에서 컴파일해 돌려 볼 수 있다. 방법은 `modules/pose-video/tools/analyze.swift` 맨 위에 있다. 시뮬레이터에서는 바벨 추적만 되고 관절 찾기는 Vision이 지원하지 않아 오류가 난다. 관절은 맥이나 실제 아이폰에서 확인한다.
- Swift나 `app.json`을 고치면 `npx expo prebuild -p ios`와 `pod install`을 다시 하고 빌드한다.

### 웹 호환

실제 기기 없이 동작을 확인할 때 웹 번들을 쓰므로 웹에서도 깨지지 않게 유지한다.

- `Alert.alert`는 웹에서 동작하지 않는다. `src/components/ui.tsx`의 `confirm`과 `notify`를 쓴다.
- 파일 내보내기/가져오기(`backup.ts`)와 화면 켜짐 유지(`WorkoutScreen.tsx`)는 `Platform.OS === 'web'` 분기가 있다.
- 가로로 나란히 놓는 입력 칸에는 `flex: 1`과 함께 `minWidth: 0`을 줘야 웹에서 줄이 화면 밖으로 밀리지 않는다.
- 버튼과 입력 칸에는 한국어 `accessibilityLabel`을 붙인다. 브라우저 자동화 테스트가 이 이름으로 요소를 찾는다.
- 아이콘은 `ui.tsx`의 `Icon`, `IconButton`(Ionicons)을 쓴다. `@expo/vector-icons`를 통째로 import하면 모든 아이콘 글꼴이 번들에 들어가므로 `@expo/vector-icons/Ionicons`만 import한다.
- 진동은 `ui.tsx`의 `haptic`을 쓴다. 웹에서는 아무 일도 하지 않는다.

### 디자인

화면에 보이는 것을 만들거나 고칠 때는 `.claude/skills/one-rm-design/SKILL.md`를 먼저 읽는다. 디자인 방향("철과 초크"), 색을 쓰는 규칙, 흔한 모습으로 돌아가는 징후, 스크린샷으로 확인하는 방법이 있다. 색과 반경, 숫자 글꼴은 `src/theme.ts`의 토큰만 쓰고, 숫자는 `ui.tsx`의 `Num`으로 쓴다.

테마는 어두운 것과 밝은 것 둘이다(`Settings.theme`, 없으면 어두운 테마). `App.tsx`의 `Themed`가 설정을 읽어 `applyTheme`으로 `c`의 값을 바꿔 넣은 뒤 화면을 그린다. 그래서 스타일 모음은 `StyleSheet.create` 대신 `themed(() => ({ ... }))`로 만들고(테마가 바뀌면 다시 만들어진다), `c`의 값을 모듈 최상위 상수에 담아 두지 않는다. 화면을 `React.memo`로 감싸면 테마가 바뀌어도 다시 그려지지 않으니 쓰지 않는다.

### 네이티브 프로젝트

`ios/`와 `android/`는 빌드 때 생성되며 커밋하지 않는다. 네이티브 설정은 `app.json`에서 바꾼다. 앱 식별자 `com.kimgooneya.onerm`을 바꾸면 이미 설치된 앱의 기록과 이어지지 않는다.
