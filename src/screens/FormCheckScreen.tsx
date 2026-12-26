import * as ImagePicker from 'expo-image-picker';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { VideoView, useVideoPlayer } from 'expo-video';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Share, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { Button, IconButton, Label, Num, SectionTitle, Stat, Title, UnitInput, notify, s } from '../components/ui';
import { BarTrack, Load, RepReport, barAt, centerAt, leanText, repReports } from '../lib/balance';
import { fmtNum } from '../lib/format';
import {
  ClipQuality,
  Joint,
  PoseClip,
  PoseRun,
  Side,
  clipAngles,
  clipQuality,
  deepestFrame,
  frameIndexAt,
  pointAt,
  poseRun,
  steadySides,
  visibleSide,
} from '../lib/pose';
import { analyzePoseVideo, clearPickedVideos, removePickedVideo, trackBar } from '../lib/poseVideo';
import { latestBody } from '../lib/profile';
import { useStore } from '../store';
import { c, themed } from '../theme';

/** 1초에 재는 횟수. 스쿼트 한 번이 2초쯤이라 이 정도면 가장 낮은 지점을 놓치지 않는다 */
const FPS = 15;

const ISSUE_TEXT: Record<ClipQuality['issues'][number], string> = {
  'few-frames': '관절이 가려지거나 화면 밖으로 나간 장면이 많습니다. 머리부터 발까지 다 나오게 찍어 주세요.',
  'not-side-view': '옆모습이 아닌 것 같아 무게중심은 어림하지 않았습니다. 각도도 실제와 다를 수 있으니 몸의 옆면이 보이게 찍어 주세요.',
  'many-people': '여러 사람이 잡혔습니다. 골격이 본인에게 그려졌는지 확인해 주세요.',
};

/**
 * 분석하는 동안 화면이 꺼지지 않게 하고, 앱을 벗어나면 stop을 부른다.
 * 아이폰은 화면에 없는 앱의 영상 읽기를 끊으므로, 알 수 없는 오류로 끝나기 전에 먼저 그만둔다
 */
function useWhileAnalyzing(running: boolean, stop: () => void) {
  const latest = useRef(stop);
  latest.current = stop;
  useEffect(() => {
    if (!running) return;
    activateKeepAwakeAsync('formcheck').catch(() => {});
    const sub = AppState.addEventListener('change', (state) => state === 'background' && latest.current());
    return () => {
      sub.remove();
      deactivateKeepAwake('formcheck').catch(() => {});
    };
  }, [running]);
}

const LEFT_APP = '앱을 벗어나서 멈췄습니다. 끝날 때까지 이 화면을 켜 두세요.';

/**
 * 영상을 골라 골격과 관절 각도를 보는 시험 기능. 아무것도 저장하지 않는다.
 * 고른 영상의 사본은 다른 영상을 고르거나 화면을 나갈 때 지우고, 처리 시간은 화면을 나가면 사라진다
 */
export function FormCheckScreen(props: { onBack: () => void }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{ uri: string; clip: PoseClip } | null>(null);
  const [runs, setRuns] = useState<PoseRun[]>([]);

  // 영상을 고르는 창을 띄운 때부터 사본을 다 만들 때까지. 긴 영상은 창이 닫힌 뒤에도 한참 걸린다
  const [picking, setPicking] = useState(false);
  // 하고 있는 일. 그만두거나 화면을 나가면 끊는다
  const job = useRef<AbortController | null>(null);

  useEffect(() => {
    clearPickedVideos();
    return () => job.current?.abort();
  }, []);
  useEffect(() => {
    if (!result) return;
    return () => removePickedVideo(result.uri);
  }, [result]);

  const stop = () => {
    job.current?.abort();
    setProgress(null);
  };
  useWhileAnalyzing(progress != null, () => {
    stop();
    notify('분석하지 못했습니다', LEFT_APP);
  });

  const pick = async () => {
    const mine = new AbortController();
    job.current = mine;
    let uri: string | null = null;
    let kept = false;
    setPicking(true);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'] });
      if (res.canceled) return;
      uri = res.assets[0].uri;
      if (mine.signal.aborted) return;
      setPicking(false);
      setResult(null);
      setProgress(0);
      const clip = steadySides(await analyzePoseVideo(uri, FPS, mine.signal, (done) => !mine.signal.aborted && setProgress(done)));
      if (mine.signal.aborted) return;
      if (!clip.maxPeople) throw new Error('영상에서 사람을 찾지 못했습니다. 머리부터 발까지 다 나오게 찍어 주세요.');
      const run = poseRun(clip, clipQuality(clip, clipAngles(clip, visibleSide(clip))), Date.now());
      setRuns((prev) => [run, ...prev]);
      setResult({ uri, clip });
      kept = true;
    } catch (e) {
      if (!mine.signal.aborted) notify('분석하지 못했습니다', e instanceof Error ? e.message : String(e));
    } finally {
      if (uri && !kept) removePickedVideo(uri);
      // 그만둔 뒤 새로 고르기 시작했으면 그쪽 상태를 건드리지 않는다
      if (job.current === mine) {
        setPicking(false);
        setProgress(null);
      }
    }
  };

  const busy = progress != null;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <View style={st.head}>
        <IconButton name="chevron-back" label="뒤로" onPress={props.onBack} color={c.text} />
        <Title>자세 분석</Title>
      </View>
      <Text style={st.about}>
        옆에서 머리부터 발까지 나오게 찍은 2분 안의 스쿼트 영상을 고르세요. 영상은 이 기기 안에서만 분석하고, 분석하려고 만든
        사본은 화면을 나가면 지웁니다.
      </Text>
      <Text style={[s.hint, { marginTop: 8, lineHeight: 18 }]}>
        시험 기능입니다. 각도와 무게중심은 영상으로 어림한 추정값이고, 자세가 옳은지나 다칠 위험이 있는지는 알려 주지 않습니다.
      </Text>

      {result && <Result key={result.uri} uri={result.uri} clip={result.clip} />}

      <Button
        label={busy ? `분석 중 ${Math.round(progress * 100)}%` : picking ? '영상 불러오는 중' : result ? '다른 영상 고르기' : '영상 고르기'}
        kind={result ? 'secondary' : 'primary'}
        disabled={busy || picking}
        onPress={pick}
        style={{ marginTop: 20 }}
      />
      {busy && <Button label="그만두기" kind="ghost" onPress={stop} />}

      {runs.length > 0 && (
        <>
          <SectionTitle right={`${runs.length}개`} style={{ marginTop: 36 }}>
            처리 시간
          </SectionTitle>
          {runs.slice(0, 20).map((r) => (
            <View key={r.at} style={st.run}>
              <Text style={[s.sub, { flex: 1, minWidth: 0 }]}>
                {r.device} · <Num>{fmtNum(r.clipSec, 1)}</Num>초 영상
              </Text>
              <Text style={s.sub}>
                <Num bold style={st.runTime}>{fmtNum(r.processingMs / 1000, 1)}</Num> 초
              </Text>
            </View>
          ))}
          <Button label="처리 시간 내보내기" kind="ghost" onPress={() => Share.share({ message: JSON.stringify(runs, null, 2) })} />
        </>
      )}
    </ScrollView>
  );
}

function Result({ uri, clip }: { uri: string; clip: PoseClip }) {
  const win = useWindowDimensions();
  const { settings } = useStore();
  const bodyWeight = latestBody(settings.bodyLog, 'weight');
  const side = useMemo(() => visibleSide(clip), [clip]);
  const angles = useMemo(() => clipAngles(clip, side), [clip, side]);
  const quality = useMemo(() => clipQuality(clip, angles), [clip, angles]);
  const deepest = useMemo(() => deepestFrame(angles), [angles]);
  const [index, setIndex] = useState(0);
  const [bar, setBar] = useState<BarTrack | null>(null);
  const [weight, setWeight] = useState<number | null>(null);
  // null이 아니면 바벨을 짚기를 기다리거나(pick) 따라가는 중(track)이다
  const [barStep, setBarStep] = useState<'pick' | 'track' | null>(null);
  const load: Load | null = bar && bodyWeight && weight ? { bodyWeight, weight } : null;
  // 옆모습이 아니면 화면의 좌우가 몸의 앞뒤가 아니므로 쏠린 쪽도, 무게중심 선도 보여 주지 않는다
  const sideView = !quality.issues.includes('not-side-view');
  const reports = useMemo(
    () =>
      repReports(clip, angles, side, bar, bar && bodyWeight && weight ? { bodyWeight, weight } : null).map((r) =>
        sideView ? r : { ...r, foot: null, lean: null, barDrift: null },
      ),
    [clip, angles, side, bar, bodyWeight, weight, sideView],
  );
  // 따라가는 중인 일. 그만두거나 화면을 나가거나 다른 영상을 고르면 끊는다
  const tracking = useRef<AbortController | null>(null);
  useEffect(() => () => tracking.current?.abort(), []);
  const stopBar = () => {
    tracking.current?.abort();
    setBarStep(null);
  };
  useWhileAnalyzing(barStep === 'track', () => {
    stopBar();
    notify('바벨을 따라가지 못했습니다', LEFT_APP);
  });
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });

  // 화면이 그려질 때마다 재생 위치를 읽어 골격을 영상에 맞춘다
  useEffect(() => {
    let id = 0;
    const tick = () => {
      setIndex(frameIndexAt(clip.frames, player.currentTime));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [clip, player]);

  const maxWidth = win.width - 32;
  const width = Math.min(maxWidth, win.height * 0.55 * (clip.width / clip.height));
  const now = angles[index];
  const current = reports.find((r) => index >= r.rep.start && index <= r.rep.end);

  const startPick = () => {
    player.pause();
    player.currentTime = 0;
    setBarStep('pick');
  };
  const pickBar = async (x: number, y: number) => {
    const mine = new AbortController();
    tracking.current = mine;
    setBarStep('track');
    try {
      // 짚은 곳 둘레로 원판 안쪽만 들어가게 몸통 길이의 절반을 쓴다
      const lengths = clip.frames.flatMap((f) => {
        const a = pointAt(clip, f, `${side}Shoulder`);
        const b = pointAt(clip, f, `${side}Hip`);
        return a && b ? [Math.hypot(a.x - b.x, a.y - b.y)] : [];
      });
      const torso = lengths.length ? Math.max(...lengths) : clip.height / 4;
      const track = await trackBar(uri, 0, x, y, torso / 2, mine.signal);
      if (mine.signal.aborted) return;
      if (!track.points.length) throw new Error('짚은 곳에서 바벨을 찾지 못했습니다. 원판 한가운데를 다시 눌러 주세요.');
      setBar(track);
      setBarStep(null);
      player.play();
    } catch (e) {
      if (mine.signal.aborted) return;
      setBarStep(null);
      notify('바벨을 따라가지 못했습니다', e instanceof Error ? e.message : String(e));
    }
  };
  const deg = (v: number | null | undefined) => (v == null ? '-' : String(Math.round(v)));

  return (
    <View style={{ marginTop: 20 }}>
      <View style={{ width, aspectRatio: clip.width / clip.height, alignSelf: 'center' }}>
        <VideoView player={player} style={{ flex: 1 }} contentFit="fill" nativeControls={false} />
        <Skeleton clip={clip} index={index} side={side} bar={bar} load={load} report={current} />
        {barStep === 'pick' && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="바벨 끝 짚기"
            style={st.overlay}
            onPress={(e) => pickBar(e.nativeEvent.locationX / width, (e.nativeEvent.locationY * clip.width) / (width * clip.height))}
          />
        )}
      </View>

      <View style={st.stats}>
        <Stat value={deg(now?.knee)} unit="°" label="무릎" />
        <Stat value={deg(now?.hip)} unit="°" label="엉덩이" />
        <Stat value={deg(now?.trunk)} unit="°" label="상체 기울기" />
      </View>
      <View style={st.actions}>
        <Button label="재생·멈춤" kind="secondary" small onPress={() => (player.playing ? player.pause() : player.play())} />
        {deepest >= 0 && (
          <Button
            label="가장 낮은 지점"
            kind="secondary"
            small
            onPress={() => {
              player.pause();
              player.currentTime = angles[deepest].t;
            }}
          />
        )}
        <Button
          label={barStep ? '그만두기' : bar ? '바벨 다시 짚기' : '바벨 짚기'}
          kind="secondary"
          small
          onPress={barStep ? stopBar : startPick}
        />
      </View>
      {barStep === 'pick' && <Text style={st.guide}>영상의 첫 장면에서 바벨 끝, 원판 한가운데를 누르세요. 원판을 끼우지 않은 빈 바는 잘 따라가지 못합니다.</Text>}
      {barStep === 'track' && <Text style={st.guide}>바벨을 따라가는 중입니다.</Text>}
      {bar?.lost && <Text style={st.issue}>바벨을 도중에 놓쳤습니다. 가려지거나 원판이 없는 빈 바면 놓치기 쉽습니다. 경로는 놓친 곳까지만 그립니다.</Text>}
      {bar && (
        <View style={{ marginTop: 16 }}>
          <Label>바벨 무게</Label>
          <UnitInput label="바벨 무게" unit={settings.unit} value={weight} onChange={setWeight} />
          {bodyWeight == null && <Text style={s.hint}>프로필에 체중을 적으면 바벨까지 합친 무게중심을 추정합니다.</Text>}
        </View>
      )}

      <Reps reports={reports} withBar={load != null} />

      {quality.issues.map((k) => (
        <Text key={k} style={st.issue}>
          {ISSUE_TEXT[k]}
        </Text>
      ))}
      <Text style={[s.hint, { marginTop: 12, lineHeight: 18 }]}>
        각도를 잰 장면 {Math.round(quality.measured * 100)}%. 무릎과 엉덩이는 다 펴면 180°, 상체는 똑바로 서면 0°입니다. 화면에
        보이는 각도라 비스듬히 찍으면 실제와 다릅니다.
      </Text>
    </View>
  );
}

/** 반복마다 가장 낮은 지점의 각도와 무게중심이 쏠린 쪽 */
function Reps({ reports, withBar }: { reports: RepReport[]; withBar: boolean }) {
  if (!reports.length) {
    return (
      <Text style={st.issue}>
        반복을 세지 못했습니다. 서 있는 자세에서 시작해 다시 일어설 때까지, 가장 낮은 지점에서도 발목이 보이게 찍어 주세요.
      </Text>
    );
  }
  return (
    <>
      <SectionTitle right="가장 낮은 지점, 추정" style={{ marginTop: 28 }}>
        반복별
      </SectionTitle>
      {reports.map((r, i) => (
        <View key={r.rep.start} style={st.run}>
          <Text style={[s.sub, { width: 40 }]}>
            <Num>{i + 1}</Num>회
          </Text>
          <Text style={[s.sub, { flex: 1, minWidth: 0 }]}>
            무릎 <Num bold style={st.runTime}>{Math.round(r.knee)}</Num>° 상체{' '}
            <Num bold style={st.runTime}>{r.trunk == null ? '-' : Math.round(r.trunk)}</Num>°
          </Text>
          <Text style={s.sub}>{r.lean == null ? '중심 -' : `중심 ${leanText(r.lean)}`}</Text>
        </View>
      ))}
      <Text style={[s.hint, { marginTop: 8, lineHeight: 18 }]}>
        중심은 {withBar ? '몸과 바벨을 합친' : '바벨을 뺀 몸만의'} 무게중심이 발 가운데에서 쏠린 쪽입니다. 평균 신체 비율로 어림한 추정값이고
        발바닥 압력을 잰 것이 아닙니다. 앞쪽과 뒤쪽을 나누는 기준은 아직 실제 영상으로 맞추지 않은 임시 값입니다.
      </Text>
    </>
  );
}

/**
 * 골격 그림. 각도를 재는 쪽은 진하게, 반대쪽은 흐리게 그린다.
 * 바벨이 지나온 길은 실선으로, 추정 무게중심에서 바닥으로 내린 선은 점선으로, 발 가운데는 바닥의 짧은 선으로 그린다
 */
function Skeleton(props: {
  clip: PoseClip;
  index: number;
  side: Side;
  bar: BarTrack | null;
  load: Load | null;
  report: RepReport | undefined;
}) {
  const { clip, index, side, bar, load, report } = props;
  const frame = clip.frames[index];
  if (!frame) return null;
  const other: Side = side === 'left' ? 'right' : 'left';
  const limbs = (sd: Side): [Joint, Joint][] => [
    [`${sd}Shoulder`, `${sd}Elbow`],
    [`${sd}Elbow`, `${sd}Wrist`],
    [`${sd}Shoulder`, `${sd}Hip`],
    [`${sd}Hip`, `${sd}Knee`],
    [`${sd}Knee`, `${sd}Ankle`],
  ];
  const w = clip.width / 120;
  const draw = (sd: Side, opacity: number) =>
    limbs(sd).map(([a, b]) => {
      const p = pointAt(clip, frame, a);
      const q = pointAt(clip, frame, b);
      if (!p || !q) return null;
      return <Line key={`${a}-${b}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={c.heat} strokeWidth={w} strokeLinecap="round" opacity={opacity} />;
    });
  const barNow = bar && barAt(clip, bar, frame.t);
  const from = report ? clip.frames[report.rep.start].t : 0;
  const path = (bar?.points ?? []).filter((p) => p.t >= from && p.t <= frame.t);
  const foot = report?.foot;
  const center = foot ? centerAt(clip, index, side, bar, load) : null;
  return (
    <Svg style={st.overlay} viewBox={`0 0 ${clip.width} ${clip.height}`} pointerEvents="none">
      {draw(other, 0.35)}
      {draw(side, 1)}
      {path.length > 1 && (
        <Polyline
          points={path.map((p) => `${p.x * clip.width},${p.y * clip.height}`).join(' ')}
          fill="none"
          stroke={c.warn}
          strokeWidth={w * 0.7}
        />
      )}
      {barNow && <Circle cx={barNow.x} cy={barNow.y} r={w * 1.3} fill={c.warn} />}
      {foot && center && (
        <>
          <Line x1={center.x} y1={center.y} x2={center.x} y2={foot.middle.y} stroke={c.text} strokeWidth={w * 0.6} strokeDasharray={`${w * 2} ${w * 1.5}`} />
          <Circle cx={center.x} cy={center.y} r={w * 1.5} fill={c.text} />
          <Line x1={foot.middle.x} y1={foot.middle.y} x2={foot.middle.x} y2={foot.middle.y + w * 5} stroke={c.text} strokeWidth={w} />
        </>
      )}
      {(['Shoulder', 'Hip', 'Knee', 'Ankle'] as const).map((name) => {
        const p = pointAt(clip, frame, `${side}${name}`);
        return p && <Circle key={name} cx={p.x} cy={p.y} r={w * 1.3} fill={c.heat} />;
      })}
    </Svg>
  );
}

const st = themed(() => ({
  head: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  about: { color: c.sub, fontSize: 14, lineHeight: 21, marginTop: 8 },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  stats: { flexDirection: 'row', gap: 12, marginTop: 16 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  guide: { color: c.text, fontSize: 15, fontWeight: '700', marginTop: 12 },
  issue: { color: c.warn, fontSize: 14, lineHeight: 21, marginTop: 12 },
  run: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderBottomWidth: 1, borderColor: c.border },
  runTime: { fontSize: 20, color: c.text },
}));
