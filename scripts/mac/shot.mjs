// Свой отдельный Chrome без окна, пустой профиль: открыть локальный сайт и снять страницы
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
const phone = process.argv[2] === 'phone', only = process.argv[3] ? process.argv[3].split(',') : null, W = phone ? 390 : 1600, H = phone ? 844 : 950, port = 9420 + Number(process.env.N || 0), T = process.env.T || '', Z = Number(process.env.Z || 4500);
const dir = mkdtempSync('/tmp/nr-new/prof-');
const c = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + dir, '--no-first-run', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
const zz = (n) => new Promise((r) => setTimeout(r, n)); let t;
for (let i = 0; i < 40 && !t; i++) { await zz(250); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch {} }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
let id = 0; const wait = new Map(), errs = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)?.(d.result); wait.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') errs.push((d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 200)); };
const S = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (e) => (await S('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }))?.result?.value;
if (process.env.SHIFT) await S('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const O=Date,s=${Number(process.env.SHIFT)}*36e5;class D extends O{constructor(...a){a.length?super(...a):super(O.now()+s)}static now(){return O.now()+s}}window.Date=D})()` });
await S('Runtime.enable'); await S('Page.enable'); await S('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: phone }); if (phone) await S('Emulation.setTouchEmulationEnabled', { enabled: true });
const G = (a, b) => `NrNav.go('${a}','${b}')`, V = (t) => `showTab('${t}')`;
const P = Object.entries({ dash: V('dashboard'), rnp: G('rnp','rnp'), goods: G('rnp','prices'), mark: G('rnp','gtin'), seasons: G('rnp','seasons'), orders: G('rnp','orders'), launch: G('rnp','launch'), top: G('rnp','top'), planfact: V('rnp-planfact'), plan: V('rnp-planning'), finrep: V('rnp-finrep'), ads: G('advertising','ads'), promo: G('advertising','promo'), give: G('advertising','give'), content: G('advertising','content'), exp: G('goods-groups','exp'), tasks: G('goods-groups','tasks'), fines: V('phone-fines'), reviews: V('phone-reviews'), agents: V('agents'), ab: V('ab-testing'), abc: G('analytics','abc'), season: G('analytics','season'), price: G('analytics','price'), sett: V('settings') });
try {
  await S('Page.navigate', { url: 'http://localhost:3000/local-login' }); await zz(9000);
  if (process.env.PRE) { await ev(process.env.PRE); await S('Page.navigate', { url: 'http://localhost:3000/space' }); await zz(6000); }
  console.log('страница', await ev('location.pathname'), await ev('document.title'));
  for (const [n, js] of P) { if (only && !only.includes(n)) continue; errs.length = 0; const r = await ev(`(()=>{try{${js};return ''}catch(e){return 'JS '+e.message}})()`); await zz(Z);
    const w = await ev(`(()=>{const o=[];if(document.documentElement.scrollWidth>innerWidth+1)o.push('шире экрана');document.querySelectorAll('.tab-content.active *').forEach(e=>{if(!e.children.length&&/^(undefined|NaN|null|\\[object|Infinity)/.test(e.textContent.trim()))o.push('мусор '+e.textContent.trim().slice(0,30)+' '+e.className)});document.querySelectorAll('.tab-content.active img').forEach(i=>{if(i.complete&&!i.naturalWidth&&i.getClientRects().length)o.push('нет фото')});return [...new Set(o)].join(' | ')+' скелет:'+document.querySelectorAll('.tab-content.active .nrs, .tab-content.active .nrs-wrap').length})()`);
    writeFileSync(`/tmp/nr-new/shots/${T}${phone ? 'm' : 'p'}-${n}.png`, Buffer.from((await S('Page.captureScreenshot', { format: 'png' })).data, 'base64')); console.log(n, r || '', w, errs.join(' / ')); }
} finally { try { await S('Browser.close'); } catch {} setTimeout(() => { c.kill(); rmSync(dir, { recursive: true, force: true }); process.exit(); }, 800); }
