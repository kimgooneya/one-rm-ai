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

운동 흐름은 `checkin`(운동 전 입력) → `workout` → `finish`(운동 후 입력) → `session`(저장된 기록 상세) 순서다.

### 상태와 저장

`src/store.tsx`의 `StoreProvider` 하나가 모든 상태를 가진다. 핵심은 두 가지를 구분하는 것이다.

- `active`: 진행 중인 운동. `updateActive`로 바꿀 때마다 즉시 저장되므로 앱이 종료돼도 이어서 기록할 수 있다.
- `sessions`: 저장이 끝난 기록(최신순). `finishSession`이 `active`를 여기로 옮기며, 이때 완료 표시하지 않은 세트와 세트가 없는 운동은 버린다.

`src/lib/storage.ts`는 AsyncStorage에 세션마다 별도 키(`session:<id>`)로 저장하고 `sessionIndex`에 id 목록을 둔다. 안드로이드는 키 하나의 값이 약 2MB를 넘으면 읽지 못하므로 전체 기록을 한 키에 넣지 않는다.

`Session`이나 `SetEntry`에 필드를 추가하면 이미 저장된 기록과 백업 파일(`src/lib/backup.ts`의 `parseBackup`)에는 그 필드가 없다는 점을 처리해야 한다.

### 계산

`src/lib/calc.ts`는 React Native를 import하지 않는 순수 함수 모음이라 Node에서 바로 테스트한다. 추정 1RM, 볼륨, 횟수별 PR, 주간 부위별 집계가 여기 있고, 화면은 저장된 값이 아니라 이 함수들의 결과를 그때그때 계산해 보여 준다.

집계 규칙은 `isWorkSet`과 `isEffectiveSet`에 모여 있다. 워밍업 세트와 완료 표시하지 않은 세트는 모든 집계에서 빠지고, 12회를 넘는 세트는 1RM 추정과 PR에서 빠진다. 규칙을 바꾸면 `tests/calc.test.ts`를 함께 고친다.

`src/lib/plan.ts`도 같은 방식의 순수 함수 모음이다(테스트는 `tests/plan.test.ts`). 지난 운동을 오늘 계획으로 복사하고, 세트의 계획값(`plannedWeight`, `plannedReps`)과 수행값의 차이를 판단한다. 계획값은 세트를 불러올 때 정해지고 그 뒤 무게와 횟수를 고쳐도 바뀌지 않는다. `Session.plan`과 세트의 계획값은 예전 기록에 없으므로 항상 없는 경우를 처리한다.

`src/lib/describe.ts`는 세트와 운동을 화면 문구로 바꾸는 순수 함수 모음이다(테스트는 `tests/describe.test.ts`). 운동 중 화면(`WorkoutScreen.tsx`, `components/SetRow.tsx`)과 기록 상세 화면(`SessionScreen.tsx`)이 함께 쓰므로, 세트에 보여 줄 항목을 추가할 때는 여기 `setDetails`를 고친다.

무게 단위(kg/lb) 설정은 표시 문자열만 바꾼다. 저장된 숫자는 환산하지 않는다.

### 인체 그림

운동한 부위는 인체 그림으로 보여 준다. 도형은 `src/data/bodyFigure.ts`에 좌표로 적혀 있고(몸의 왼쪽 절반만 적고 뒤집어 쓴다), `src/components/BodyFigure.tsx`가 `react-native-svg`로 그린다. 부위마다 세트 수를 `calc.ts`의 `muscleLevel`로 농도 단계로 바꿔 칠한다. 통계 탭은 한 주의 유효 세트 수(`WEEK_LEVEL_STEPS`), 기록 상세는 그 기록의 본운동 세트 수(`SESSION_LEVEL_STEPS`)를 쓴다. `MuscleGroup`에 부위를 추가하면 그림의 조각과 `FIGURE_MUSCLES`에도 넣는다(`tests/bodyFigure.test.ts`가 빠진 부위를 잡는다).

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

### 네이티브 프로젝트

`ios/`와 `android/`는 빌드 때 생성되며 커밋하지 않는다. 네이티브 설정은 `app.json`에서 바꾼다. 앱 식별자 `com.kimgooneya.onerm`을 바꾸면 이미 설치된 앱의 기록과 이어지지 않는다.
