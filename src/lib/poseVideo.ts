import type { BarTrack } from './balance';
import type { PoseClip } from './pose';

// 영상 분석은 iOS에만 있다(poseVideo.ios.ts)

export const poseVideoAvailable: boolean = false;

export async function analyzePoseVideo(
  _uri: string,
  _fps: number,
  _signal: AbortSignal,
  _onProgress: (done: number) => void,
): Promise<PoseClip> {
  throw new Error('영상 분석은 아이폰에서만 됩니다.');
}

export async function trackBar(
  _uri: string,
  _start: number,
  _x: number,
  _y: number,
  _box: number,
  _signal: AbortSignal,
): Promise<BarTrack> {
  throw new Error('영상 분석은 아이폰에서만 됩니다.');
}

export function removePickedVideo(_uri: string): void {}

export function clearPickedVideos(): void {}
