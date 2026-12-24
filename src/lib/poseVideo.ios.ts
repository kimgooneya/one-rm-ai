import { requireOptionalNativeModule } from 'expo';
import type { BarTrack } from './balance';
import type { PoseClip } from './pose';

interface PoseVideoModule {
  analyze(uri: string, fps: number): Promise<PoseClip>;
  trackBar(uri: string, start: number, x: number, y: number, box: number): Promise<BarTrack>;
  addListener(event: 'onProgress', fn: (e: { done: number }) => void): { remove(): void };
}

// Expo Go처럼 네이티브 모듈이 없는 곳에서도 앱은 열려야 한다
const native = requireOptionalNativeModule<PoseVideoModule>('PoseVideo');

export const poseVideoAvailable = native != null;

/** 영상에서 1초에 fps번 관절 위치를 뽑는다. 기기 안에서만 처리한다 */
export async function analyzePoseVideo(uri: string, fps: number, onProgress: (done: number) => void): Promise<PoseClip> {
  if (!native) throw new Error('이 빌드에는 영상 분석이 들어 있지 않습니다.');
  const sub = native.addListener('onProgress', (e) => onProgress(e.done));
  try {
    return await native.analyze(uri, fps);
  } finally {
    sub.remove();
  }
}

/** start초의 화면에서 짚은 곳(x, y는 0–1)을 따라간다. box는 그 둘레 정사각형 한 변의 픽셀 길이 */
export async function trackBar(uri: string, start: number, x: number, y: number, box: number): Promise<BarTrack> {
  if (!native) throw new Error('이 빌드에는 영상 분석이 들어 있지 않습니다.');
  return native.trackBar(uri, start, x, y, box);
}
