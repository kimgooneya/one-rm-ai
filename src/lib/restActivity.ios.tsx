import { HStack, Overlay, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  fixedSize,
  font,
  foregroundStyle,
  hidden,
  lineLimit,
  monospacedDigit,
  multilineTextAlignment,
  padding,
} from '@expo/ui/swift-ui/modifiers';
import {
  createLiveActivity,
  type LiveActivity,
  type LiveActivityEnvironment,
  type LiveActivityFactory,
} from 'expo-widgets';
import { c } from '../theme';
import type { RestActivityInfo } from './restActivity';

/**
 * 휴식 타이머 실시간 현황. 앱을 벗어나도 다이내믹 아일랜드와 잠금 화면에 남은 휴식 시간을 보여 준다.
 * 표시만 하고 버튼은 없다. 남은 시간은 시스템이 직접 줄여 가므로 앱이 멈춰 있어도 흐른다.
 * 앱이 백그라운드에 있으면 현황을 고치거나 끝낼 수 없어서, 휴식이 끝난 뒤의 모습은
 * 시작할 때 넘긴 staleDate(휴식 끝 시각)와 environment.isStale로 미리 정해 둔다.
 * 다만 시뮬레이터에서는 0:00이 된 뒤에도 isStale이 바뀌지 않았다. 그래서 평소 문구를 "휴식 중"이 아니라
 * 0:00 옆에 있어도 틀리지 않는 "휴식"으로 둔다.
 */

interface Props extends RestActivityInfo {
  /** 휴식이 끝났을 때 쓰는 색. 아래 함수는 바깥 값을 참조할 수 없어 props로 넘긴다 */
  heat: string;
}

/**
 * 'widget' 함수는 빌드할 때 문자열로 바뀌어 위젯 확장에서 따로 실행된다.
 * 그래서 이 함수 밖에 선언한 상수나 함수를 쓸 수 없고, 훅도 쓸 수 없다. 주석도 문자열에 섞이므로 함수 안에는 적지 않는다.
 * 타이머 글자는 그냥 두면 가로를 끝까지 차지해서, 보이지 않는 자리 표시 글자(placeholder)로 너비를 정한다.
 */
function RestTimerActivity(props: Props, environment: LiveActivityEnvironment) {
  'widget';
  const done = environment.isStale === true;
  const main = done ? props.heat : ({ type: 'hierarchical', style: 'primary' } as const);
  const sub = { type: 'hierarchical', style: 'secondary' } as const;
  const status = done ? '휴식 끝' : '휴식';
  const placeholder = props.endsAt - props.startedAt >= 600_000 ? '00:00' : '0:00';
  const timer = (size: number) => (
    <Overlay modifiers={[fixedSize({ horizontal: true, vertical: false })]}>
      <Text modifiers={[font({ size, weight: 'semibold' }), monospacedDigit(), hidden()]}>{placeholder}</Text>
      <Overlay.Content>
        <Text
          timerInterval={{ lower: new Date(props.startedAt), upper: new Date(props.endsAt) }}
          countsDown
          modifiers={[
            font({ size, weight: 'semibold' }),
            monospacedDigit(),
            multilineTextAlignment('trailing'),
            foregroundStyle(main),
          ]}
        />
      </Overlay.Content>
    </Overlay>
  );
  const label = (size: number) => (
    <Text modifiers={[font({ size, weight: 'semibold' }), foregroundStyle(main), lineLimit(1)]}>{status}</Text>
  );
  const detail = (
    <Text modifiers={[font({ size: 13 }), foregroundStyle(sub), lineLimit(1)]}>
      {props.name} · {props.detail}
    </Text>
  );

  return {
    banner: (
      <HStack alignment="center" modifiers={[padding({ horizontal: 18, vertical: 14 })]}>
        <VStack alignment="leading" spacing={2}>
          {label(17)}
          {detail}
        </VStack>
        <Spacer />
        {timer(40)}
      </HStack>
    ),
    compactLeading: <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(main)]}>휴식</Text>,
    compactTrailing: timer(14),
    minimal: timer(12),
    expandedLeading: <VStack modifiers={[padding({ leading: 6, top: 6 })]}>{label(15)}</VStack>,
    expandedTrailing: <VStack modifiers={[padding({ trailing: 6 })]}>{timer(30)}</VStack>,
    expandedBottom: detail,
  };
}

let factory: LiveActivityFactory<Props> | null | undefined;
let current: LiveActivity<Props> | null = null;
let adopted = false;
// 휴식 시간을 연달아 바꿔도 시작·갱신·종료가 순서대로 처리되게 한 줄로 세운다
let queue: Promise<void> = Promise.resolve();

function getFactory() {
  if (factory === undefined) {
    try {
      factory = createLiveActivity<Props>('RestTimer', RestTimerActivity);
    } catch (e) {
      // 실시간 현황을 지원하지 않는 iOS 버전이나 위젯 확장이 없는 빌드
      console.warn('휴식 실시간 현황을 쓸 수 없습니다', e);
      factory = null;
    }
  }
  return factory;
}

/**
 * 휴식 상태에 맞춰 실시간 현황을 시작하거나 고치거나 끝낸다. 쉬는 중이 아니면 null을 넘긴다.
 * 실시간 현황은 앱이 화면에 떠 있을 때만 시작할 수 있는데, 세트 완료와 휴식 시간 변경은 모두 앱 안에서 일어난다.
 */
export function syncRestActivity(info: RestActivityInfo | null): void {
  queue = queue
    .then(async () => {
      const f = getFactory();
      if (!f) return;
      if (!adopted) {
        // 앱이 꺼졌다 켜졌을 때 남아 있던 현황을 이어받는다
        adopted = true;
        const left = f.getInstances();
        current = left.pop() ?? null;
        await Promise.all(left.map((a) => a.end('immediate')));
      }
      // 이미 끝난 휴식(예: 어제 하다 만 운동)은 띄우지 않는다
      const live = info && info.endsAt > Date.now() ? info : null;
      if (!live) {
        const a = current;
        current = null;
        if (a) await a.end('immediate');
        return;
      }
      const props: Props = { ...live, heat: c.heat };
      const staleDate = new Date(live.endsAt);
      if (current) {
        try {
          await current.update(props, staleDate);
          return;
        } catch {
          // 사용자가 잠금 화면에서 밀어서 지운 현황은 고칠 수 없다. 새로 시작한다
          current = null;
        }
      }
      current = f.start(props, undefined, staleDate);
    })
    .catch((e) => console.warn('휴식 실시간 현황을 갱신하지 못했습니다', e));
}
