import { requireOptionalNativeModule } from 'expo';
import { Directory, File, Paths } from 'expo-file-system';
import type { BarTrack } from './balance';
import type { PoseClip } from './pose';

interface PoseVideoModule {
  analyze(uri: string, fps: number, job: number): Promise<PoseClip>;
  trackBar(uri: string, start: number, x: number, y: number, box: number, job: number): Promise<BarTrack>;
  cancel(job: number): void;
  addListener(event: 'onProgress', fn: (e: { done: number }) => void): { remove(): void };
}

// Expo Go처럼 네이티브 모듈이 없는 곳에서도 앱은 열려야 한다
const native = requireOptionalNativeModule<PoseVideoModule>('PoseVideo');

export const poseVideoAvailable = native != null;

let lastJob = 0;

/** 네이티브 일 하나를 한다. signal을 끊으면 다음 프레임에서 멈추고 오류로 끝난다 */
async function run<T>(signal: AbortSignal, work: (native: PoseVideoModule, job: number) => Promise<T>): Promise<T> {
  if (!native) throw new Error('이 빌드에는 영상 분석이 들어 있지 않습니다.');
  const job = ++lastJob;
  const cancel = () => native.cancel(job);
  signal.addEventListener('abort', cancel);
  try {
    return await work(native, job);
  } catch (e) {
    // Expo는 "Calling the 'analyze' function has failed → Caused by: 까닭"으로 감싼다. 까닭만 보여 준다
    throw new Error((e instanceof Error ? e.message : String(e)).split('Caused by: ').pop());
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

/** 영상에서 1초에 fps번 관절 위치를 뽑는다. 기기 안에서만 처리한다 */
export function analyzePoseVideo(
  uri: string,
  fps: number,
  signal: AbortSignal,
  onProgress: (done: number) => void,
): Promise<PoseClip> {
  return run(signal, async (module, job) => {
    const sub = module.addListener('onProgress', (e) => onProgress(e.done));
    try {
      return await module.analyze(uri, fps, job);
    } finally {
      sub.remove();
    }
  });
}

/** start초의 화면에서 짚은 곳(x, y는 0–1)을 따라간다. box는 그 둘레 정사각형 한 변의 픽셀 길이 */
export function trackBar(uri: string, start: number, x: number, y: number, box: number, signal: AbortSignal): Promise<BarTrack> {
  return run(signal, (module, job) => module.trackBar(uri, start, x, y, box, job));
}

// expo-image-picker는 고른 영상을 캐시의 ImagePicker 폴더에 복사해 두고 지우지 않는다. 사진 앱의 원본은 그대로다

function remove(target: File | Directory) {
  try {
    if (target.exists) target.delete();
  } catch (e) {
    console.warn('고른 영상의 사본을 지우지 못했습니다', e);
  }
}

export function removePickedVideo(uri: string): void {
  remove(new File(uri));
}

/** 분석하다 앱이 꺼져 남은 사본까지 모두 지운다. 이 폴더를 쓰는 화면은 자세 분석뿐이다 */
export function clearPickedVideos(): void {
  remove(new Directory(Paths.cache, 'ImagePicker'));
}
