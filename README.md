# one-rm-ai — 1RM 일지

세트별 RPE까지 기록하는 운동 일지 앱 (React Native + Expo). 기록은 기기 안에만 저장됩니다.

## 기능

- **운동 전 입력**: 수면 시간, 체중, 피로도·근육통·스트레스(1–5)
- **세트 기록**: 무게, 횟수, RPE(6–10, 0.5 단위), 세트 유형(워밍업/본세트/탑세트/백오프/드롭/AMRAP)
- **세트 선택 항목**: 템포, 실패 여부, 통증 부위, 메모
- **운동별 항목**: 변형(바 위치·스탠스 등), 사용 장비, 메모
- **자동 기록**: 세트 간 휴식 시간, 운동 시간
- **운동 후 입력**: 세션 RPE(1–10), 메모
- **자동 계산**: 추정 1RM, 볼륨, 횟수별 최고 중량, e1RM 신기록, 부위별 주간 유효 세트, e1RM 연속 하락 알림
- **백업**: JSON 파일로 내보내기 / 가져오기

추정 1RM은 Epley 식에 RPE를 반영합니다: `무게 × (1 + (횟수 + 10 − RPE) / 30)`. 12회를 넘는 세트와 워밍업 세트는 계산에서 제외합니다.

## 아이폰에 설치 (무료 Apple ID)

Mac과 Xcode가 필요합니다. 무료 Apple ID로 설치한 앱은 7일 뒤 열리지 않으므로, 그 전에 4번 명령을 다시 실행해 재설치합니다. 앱을 삭제하지 않고 재설치하면 기록은 유지됩니다.

1. Mac App Store에서 Xcode를 설치하고 한 번 실행한 뒤, Xcode → Settings → Accounts에서 Apple ID로 로그인합니다.
2. 아이폰을 케이블로 Mac에 연결하고 "이 컴퓨터를 신뢰"를 선택합니다. 아이폰의 설정 → 개인정보 보호 및 보안 → 개발자 모드를 켭니다.
3. 프로젝트 폴더에서 의존성을 설치합니다.

   ```bash
   npm install
   ```

4. 빌드해서 아이폰에 설치합니다. 기기와 서명 팀을 묻는 질문이 나오면 연결한 아이폰과 "(Personal Team)"을 고릅니다.

   ```bash
   npm run ios:device
   ```

5. 처음 설치한 뒤에는 아이폰의 설정 → 일반 → VPN 및 기기 관리에서 본인 Apple ID를 신뢰하도록 설정해야 앱이 열립니다.

서명 오류가 나면 `ios/` 폴더의 `.xcworkspace` 파일을 Xcode로 열고, Signing & Capabilities 탭에서 Team을 Personal Team으로 지정한 뒤 4번을 다시 실행합니다.

## 개발 중 실행

```bash
npx expo start
```

Expo Go 앱으로 QR 코드를 찍으면 실행됩니다. 개발 서버가 켜져 있는 동안에만 동작합니다.

```bash
npm test           # 계산 로직 테스트
npm run typecheck  # 타입 검사
```

## 구조

- `App.tsx` — 탭과 화면 전환
- `src/screens/` — 화면
- `src/lib/calc.ts` — 추정 1RM, 볼륨, PR, 주간 집계
- `src/lib/storage.ts` — 기기 저장소 (AsyncStorage, 세션마다 별도 키)
- `src/store.tsx` — 앱 상태
