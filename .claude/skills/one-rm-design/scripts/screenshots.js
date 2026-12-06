// 웹 번들에 예시 기록을 넣고 주요 화면을 폰 크기로 찍는다.
// 사용법: node screenshots.js <dist 폴더> <출력 폴더>
// 밝은 테마로 찍으려면 THEME=light 를 앞에 붙인다. 긴 화면을 한 장에 보려면 HEIGHT=3200 처럼 화면 높이를 준다.
// playwright 또는 playwright-core 가 필요하다 (NODE_PATH로 위치를 알려 줄 수 있다).
const http = require('http');
const fs = require('fs');
const path = require('path');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('playwright-core'));
}

const [dist, out] = process.argv.slice(2).map((p) => path.resolve(p));
if (!dist || !out) {
  console.error('사용법: node screenshots.js <dist 폴더> <출력 폴더>');
  process.exit(1);
}
fs.mkdirSync(out, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.ico': 'image/x-icon', '.json': 'application/json', '.ttf': 'font/ttf', '.png': 'image/png', '.wav': 'audio/wav' };
const server = http.createServer((req, res) => {
  let p = path.join(dist, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(dist) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(dist, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

const DAY = 86400000;
function seed(withActive) {
  const now = Date.now();
  let n = 0;
  const id = () => 'id' + (n++);
  const set = (type, weight, reps, rpe, at, rest, extra = {}) => ({ id: id(), type, weight, reps, rpe, done: true, completedAt: at, restSec: rest, tempo: '', failed: false, pain: '', note: '', ...extra });
  const eq = (belt = false) => ({ belt, sleeves: false, straps: false, wraps: false });
  const sessions = [];
  for (let w = 0; w < 7; w++) {
    const start = now - (w * 4 + 1) * DAY - 3600000;
    const sq = 120 - w * 2.5 + (w === 2 ? 5 : 0), bp = 80 - w * 1.25, dl = 150 - w * 2.5;
    sessions.push({
      id: 's' + w, startedAt: start, endedAt: start + 68 * 60000,
      pre: { sleepHours: 7 - (w % 3) * 0.5, fatigue: 2 + (w % 2), soreness: 2, stress: 1 + (w % 3), bodyWeight: 78.4 - w * 0.2 },
      post: { sessionRpe: 7 + (w % 3), note: w === 0 ? '스쿼트 탑세트 가벼웠음. 다음엔 2.5kg 증량.' : '' },
      exercises: [
        { id: id(), exerciseId: 'squat', variation: '로우바', equipment: eq(true), note: '', sets: [
          set('warmup', 60, 5, null, start + 300000, null), set('warmup', 90, 3, null, start + 480000, 180),
          set('top', sq, 3, 8.5, start + 780000, 300), set('backoff', sq - 15, 5, 7.5, start + 1080000, 300), set('backoff', sq - 15, 5, 8, start + 1320000, 240, w === 0 ? { note: '마지막 반복 느림' } : {}) ] },
        { id: id(), exerciseId: 'bench-press', variation: '', equipment: eq(), note: '', sets: [
          set('work', bp, 5, 7.5, start + 1800000, 480), set('work', bp, 5, 8, start + 2040000, 240), set('work', bp, 5, 9, start + 2280000, 240) ] },
        ...(w % 2 === 0 ? [{ id: id(), exerciseId: 'deadlift', variation: '', equipment: eq(true), note: '', sets: [
          set('work', dl, 3, 8, start + 2900000, 600), set('work', dl, 3, 8.5, start + 3200000, 300) ] }] : [
          { id: id(), exerciseId: 'barbell-row', variation: '', equipment: eq(), note: '', sets: [
          set('work', 70, 8, 8, start + 2900000, 600), set('amrap', 70, 10, 10, start + 3200000, 300) ] }]),
      ],
    });
  }
  const st = now - 34 * 60000;
  const active = {
    id: 'act', startedAt: st, endedAt: null, pre: { sleepHours: 7, fatigue: 2, soreness: 2, stress: 2, bodyWeight: 78.4 }, post: null,
    exercises: [
      { id: 'e1', exerciseId: 'squat', variation: '로우바', equipment: eq(true), note: '', sets: [
        set('warmup', 60, 5, null, st + 300000, null), set('warmup', 90, 3, null, st + 480000, 180),
        set('top', 122.5, 3, 8.5, st + 900000, 420), set('backoff', 105, 5, 7.5, now - 95000, 300),
        { ...set('backoff', 105, 5, null, null, null), done: false, id: 'u1' } ] },
      { id: 'e2', exerciseId: 'bench-press', variation: '', equipment: eq(), note: '', sets: [
        { ...set('work', 80, 5, null, null, null), done: false, id: 'u2' } ] },
    ],
  };
  const kv = { settings: JSON.stringify({ unit: "kg", restTargetSec: 180, theme: process.env.THEME || "dark", onboarded: true, height: 176, bodyLog: [0, 9, 21, 35].map((d, i) => ({ date: new Date(now - d * DAY).toLocaleDateString('sv'), weight: 78.4 + i * 0.4, muscle: i === 1 ? null : 35.6 - i * 0.2 })) }), sessionIndex: JSON.stringify(sessions.map((s) => s.id)) };
  for (const s of sessions) kv['session:' + s.id] = JSON.stringify(s);
  if (withActive) kv.activeSession = JSON.stringify(active);
  return kv;
}
async function launch() {
  // 설치된 Chromium이 없으면 시스템의 Chrome을 쓴다
  try {
    return await chromium.launch();
  } catch {
    return await chromium.launch({ channel: 'chrome' });
  }
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/`;
  const browser = await launch();
  let failed = 0;

  const open = async (kv) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: Number(process.env.HEIGHT) || 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('화면 오류:', e.message));
    await page.goto(url);
    await page.evaluate((kv) => {
      localStorage.clear();
      for (const k in kv) localStorage.setItem(k, kv[k]);
    }, kv);
    await page.reload();
    await page.waitForTimeout(800);
    return page;
  };
  const shot = async (page, name, full = false) => {
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(out, name + '.png'), fullPage: full });
  };
  const tap = (page, label) => page.getByLabel(label, { exact: true }).first().click({ timeout: 5000 });
  const closeSheet = (page) => page.getByLabel('닫기', { exact: true }).last().click({ timeout: 5000 });
  const step = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      failed++;
      console.log(`실패: ${name} — ${e.message.split('\n')[0]}`);
    }
  };

  // 진행 중인 운동이 있는 상태
  let page = await open(seed(true));
  await step('홈(진행 중)', () => shot(page, '01-home-active'));
  await step('다른 탭의 진행 막대', async () => {
    await tap(page, '기록 탭');
    await shot(page, '02-history-active-bar');
    await tap(page, '홈 탭');
  });
  await step('운동 기록', async () => {
    await tap(page, '이어서 기록');
    // 쉬는 중이므로 휴식 타이머 창이 떠 있다
    await shot(page, '03-rest-timer');
    await closeSheet(page);
    await shot(page, '03b-workout');
  });
  await step('RPE 선택', async () => {
    await tap(page, '5번 세트 완료');
    await shot(page, '04-rpe-sheet');
    await tap(page, 'RPE 8');
    await shot(page, '05-rest-timer-after-set');
    await tap(page, '휴식 중지');
    await shot(page, '05b-workout-after-rest');
  });
  await step('세트 상세', async () => {
    await page.getByLabel(/^5번 세트 상세/).first().click({ timeout: 5000 });
    await shot(page, '06-set-detail');
    await closeSheet(page);
  });
  await step('무게 휠', async () => {
    await tap(page, '5번 세트 무게');
    await shot(page, '06b-weight-wheel');
    await tap(page, '확인');
  });
  await step('횟수 휠', async () => {
    await tap(page, '5번 세트 횟수');
    await shot(page, '06c-reps-wheel');
    await tap(page, '확인');
  });
  await step('운동 선택', async () => {
    await tap(page, '운동 추가');
    await shot(page, '07-exercise-picker');
    await tap(page, '데드리프트');
    await page.getByLabel('운동 추가', { exact: true }).scrollIntoViewIfNeeded();
    await shot(page, '08-workout-prefilled');
  });
  await step('운동 후', async () => {
    await tap(page, '운동 종료');
    await shot(page, '09-finish', true);
  });
  await page.context().close();

  // 진행 중인 운동이 없는 상태
  page = await open(seed(false));
  await step('홈', () => shot(page, '10-home'));
  await step('기록', async () => {
    await tap(page, '기록 탭');
    await shot(page, '11-history');
  });
  await step('기록(날짜 선택)', async () => {
    // 이번 달에 운동한 날이 없으면(매달 1일) 지난달에서 고른다
    const days = page.getByLabel(/운동한 날$/);
    if ((await days.count()) === 0) await tap(page, '이전 달');
    await days.last().click({ timeout: 5000 });
    await shot(page, '11b-history-day');
    await days.last().click({ timeout: 5000 });
  });
  await step('기록(지난달)', async () => {
    // 월초에는 이번 달이 거의 비어 있으므로 운동한 날이 많은 달도 본다
    if (await page.getByLabel('다음 달', { exact: true }).isDisabled()) await tap(page, '이전 달');
    await shot(page, '11c-history-prev-month');
  });
  await step('기록 상세', async () => {
    await page.getByRole('button', { name: /기록 보기/ }).first().click({ timeout: 5000 });
    await shot(page, '12-session', true);
  });
  await step('기록 수정', async () => {
    await tap(page, '기록 수정');
    await shot(page, '12b-session-edit', true);
    await tap(page, '수정 취소');
    await tap(page, '뒤로');
  });
  await step('통계', async () => {
    await tap(page, '통계 탭');
    await shot(page, '13-stats', true);
    await tap(page, '운동별 추이');
    await shot(page, '13a-stats-exercise', true);
    await tap(page, '부위별 추이');
    await tap(page, '하체 추이');
    await tap(page, '월간 추이');
    await shot(page, '13b-stats-muscle', true);
  });
  await step('설정', async () => {
    await tap(page, '설정 탭');
    await shot(page, '14-settings');
    await tap(page, '증량 폭');
    await shot(page, '14a-settings-step');
    await tap(page, '닫기');
    await tap(page, '기본 휴식 시간');
    await shot(page, '14a-settings-rest');
    await tap(page, '닫기');
  });
  await step('프로필', async () => {
    await tap(page, '프로필');
    await shot(page, '14b-profile', true);
    await tap(page, '뒤로');
  });
  await step('운동 전', async () => {
    await tap(page, '홈 탭');
    await tap(page, '운동 시작');
    await shot(page, '15-checkin');
  });
  await page.context().close();

  // 처음 설치한 상태. 첫 실행 화면을 지나면 기록이 하나도 없는 홈이 나온다
  page = await open({ settings: JSON.stringify({ unit: 'kg', restTargetSec: 180, theme: process.env.THEME || 'dark' }) });
  await step('첫 실행', () => shot(page, '16-welcome'));
  await step('홈(빈 상태)', async () => {
    await tap(page, '시작하기');
    await shot(page, '17-home-empty');
  });

  await browser.close();
  server.close();
  console.log(`${out} 에 저장했습니다.` + (failed ? ` 실패한 단계 ${failed}개.` : ''));
  process.exit(failed ? 1 : 0);
})();
