// 앱 아이콘을 그려 assets/ 에 PNG로 저장한다. 아이콘의 원본은 이 파일이다.
// 사용법: node icons.mjs [시안]            assets/ 의 아이콘 파일을 다시 만든다 (기본 시안 a, 지금 쓰는 것)
//         node icons.mjs sheet <출력.png>  시안을 홈 화면 크기로 나란히 놓은 비교 이미지를 만든다
// 크롬이 필요하다. playwright가 내려받은 chrome-headless-shell을 찾고, 없으면 CHROME 환경 변수의 경로를 쓴다.
import { readFileSync, writeFileSync, mkdtempSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { homedir, tmpdir } from 'node:os';

const root = resolve(import.meta.dirname, '../../../..');
const assets = join(root, 'assets');
const work = mkdtempSync(join(tmpdir(), 'one-rm-icons-'));

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  const shell = existsSync(cache) && readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort().pop();
  if (shell) {
    const dir = readdirSync(join(cache, shell)).find((d) => d.startsWith('chrome'));
    if (dir) return join(cache, shell, dir, 'chrome-headless-shell');
  }
  console.error('크롬을 찾지 못했다. CHROME 환경 변수에 chrome-headless-shell 경로를 넣는다.');
  process.exit(1);
}
const chrome = findChrome();

// 글꼴은 앱의 숫자 글꼴(theme.ts의 f.numBold)과 같은 파일을 쓴다
const font = readFileSync(
  join(root, 'node_modules/@expo-google-fonts/barlow-condensed/700Bold/BarlowCondensed_700Bold.ttf'),
).toString('base64');

// 색은 src/theme.ts의 c.bg, c.text, c.heat와 같아야 한다
const page = (body, script) => `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:BC;font-weight:700;src:url(data:font/ttf;base64,${font})}
html,body{margin:0;background:transparent}
text{font-family:BC;font-weight:700}
</style><body>${body}<script>
const C={iron:'#0D0C0B',chalk:'#F2EDE3',heat:'#FF5A2A'};
const NS='http://www.w3.org/2000/svg';
function el(svg,tag,attrs,text){const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);if(text!=null)e.textContent=text;svg.appendChild(e);return e;}
function width(svg,str,fs){const t=el(svg,'text',{'font-size':fs,x:0,y:-9999},str);const w=t.getComputedTextLength();t.remove();return w;}

// 좌표는 1024×1024 기준. 이 글꼴의 대문자와 숫자 높이는 글자 크기의 0.7배다.
const V={
  // A 기록판: 초크로 쓴 1RM과 그 아래 굵은 줄
  a(g,m){
    const fs=560,cap=fs*0.7,gap=64,rule=40;
    const w=width(g,'1RM',fs),x=(1024-w)/2,top=(1024-(cap+gap+rule))/2;
    el(g,'text',{'font-size':fs,x,y:top+cap,fill:m.chalk},'1RM');
    el(g,'rect',{x:x+10,y:top+cap+gap,width:w-20,height:rule,fill:m.heat});
  },
  // B 스탯: 앱이 숫자를 쓰는 방식(큰 숫자, 작은 단위) 그대로. 1은 RPE 10의 열 색이다
  b(g,m){
    const f1=1000,f2=370,gap=14;
    const w1=width(g,'1',f1),w2=width(g,'RM',f2),w=w1+gap+w2;
    const x=(1024-w)/2-10,base=(1024+f1*0.7)/2;
    el(g,'text',{'font-size':f1,x,y:base,fill:m.heat},'1');
    el(g,'text',{'font-size':f2,x:x+w1+gap,y:base,fill:m.chalk},'RM');
  },
  // C 원판: 위에서 본 초크색 원판에 찍힌 1RM
  c(g,m){
    el(g,'circle',{cx:512,cy:512,r:420,fill:m.chalk});
    el(g,'circle',{cx:512,cy:512,r:352,fill:'none',stroke:m.ink,'stroke-width':12});
    el(g,'circle',{cx:512,cy:512,r:150,fill:'none',stroke:m.ink,'stroke-width':12});
    el(g,'circle',{cx:512,cy:512,r:62,fill:m.ink});
    const fs=200,w=width(g,'1RM',fs);
    el(g,'text',{'font-size':fs,x:(1024-w)/2,y:512+150+30+fs*0.7,fill:m.ink},'1RM');
  },
};
// mode: icon(철 바탕을 꽉 채움) | fg(투명 바탕, 안드로이드 적응형 아이콘의 안전 영역 안으로 축소) | mono(fg와 같고 흰색 한 가지)
function draw(svg,v,mode){
  svg.setAttribute('viewBox','0 0 1024 1024');
  const m=mode==='mono'?{chalk:'#fff',heat:'#fff',ink:'rgba(0,0,0,0)'}:{chalk:C.chalk,heat:C.heat,ink:C.iron};
  if(mode==='icon')el(svg,'rect',{width:1024,height:1024,fill:C.iron});
  const g=el(svg,'g',mode==='icon'?{}:{transform:'translate(512 512) scale(0.6) translate(-512 -512)'});
  V[v](g,m);
}
document.fonts.load('700 100px BC').then(()=>{${script}});
</script>`;

function shoot(html, w, h, file) {
  const src = join(work, 'page.html');
  writeFileSync(src, html);
  execFileSync(chrome, [
    '--headless', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--default-background-color=00000000', '--virtual-time-budget=4000',
    `--window-size=${w},${h}`, `--screenshot=${file}`, `file://${src}`,
  ], { stdio: 'ignore' });
  console.log(file);
}

const one = (v, mode, size, file) =>
  shoot(page(`<svg id="s" width="${size}" height="${size}" style="display:block"></svg>`, `draw(document.getElementById('s'),'${v}','${mode}')`), size, size, file);

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'sheet') {
  // 홈 화면처럼 모서리를 둥글게 자른 큰 것과 실제 크기에 가까운 작은 것, 밝은 바탕 위의 것
  const vs = ['a', 'b', 'c'];
  const icon = (v, size, extra = '') => `<svg data-v="${v}" width="${size}" height="${size}" style="border-radius:22.4%;${extra}"></svg>`;
  const row = (v) => `<div style="display:flex;align-items:flex-end;gap:28px;margin:36px 36px 0">
    <div style="font:600 34px system-ui;color:#888;width:40px;align-self:center">${v.toUpperCase()}</div>
    ${icon(v, 420)}${icon(v, 120)}${icon(v, 60)}${icon(v, 60, 'outline:14px solid #e9e6df')}
  </div>`;
  const h = vs.length * 456 + 36;
  shoot(
    page(`<div style="background:#2b2f36;width:900px;height:${h}px;overflow:hidden">${vs.map(row).join('')}</div>`,
      `document.querySelectorAll('svg').forEach(s=>draw(s,s.dataset.v,'icon'))`),
    900, h, resolve(arg || 'icon-sheet.png'),
  );
} else {
  const v = cmd || 'a';
  one(v, 'icon', 1024, join(assets, 'icon.png'));
  one(v, 'fg', 1024, join(assets, 'android-icon-foreground.png'));
  one(v, 'mono', 432, join(assets, 'android-icon-monochrome.png'));
  one(v, 'icon', 48, join(assets, 'favicon.png'));
}
