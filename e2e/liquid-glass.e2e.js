/**
 * Живое стекло у модалок (владелец, 15 декабря 2026): фон слегка притемнён без размытия, окно стеклянное;
 * ползунок «Степень живого стекла» в «Вид сайта» меняет прозрачность и помнится.
 * Запуск: node e2e/liquid-glass.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables={spaces:[{id:'s0',user_id:ADMIN_ID,email:'makstoychubek@gmail.com',status:'active',tariff_plan:'vip',is_super_admin:true,first_name:'M',last_name:'T',full_name:'M T'}],cabinets:[{id:CAB,name:'T',wb_token_set:true,user_id:ADMIN_ID,adv_token_valid:true}],rnp_articles:[],rnp_daily_data:[],wb_stocks:[],advertising_campaigns:[],advertising_daily_stats:[]};
(async()=>{
  const srv=await serve();const br=await chromium.launch();
  const env=await openApp(br,'http://127.0.0.1:'+srv.address().port,{userId:ADMIN_ID,email:'makstoychubek@gmail.com',latencyMs:20,tables,rpcs:{is_super_admin:true},functions:{'wb-proxy':async()=>({})}});
  const {page}=env;const errs=[];page.on('pageerror',e=>errs.push(String(e)));
  await page.setViewportSize({width:1200,height:800});
  await page.evaluate(()=>{const s=document.getElementById('nr-splash');if(s)s.remove()});await page.waitForTimeout(1200);
  await page.evaluate(()=>{document.body.insertAdjacentHTML('beforeend','<div class="nru-ov" id="t-ov" style="position:fixed;inset:0;z-index:900;display:grid;place-items:center"><div id="t-win" style="width:300px;height:160px;background:#fff">Окно</div></div>')});
  const st=()=>page.evaluate(()=>{const o=getComputedStyle(document.getElementById('t-ov')),w=getComputedStyle(document.getElementById('t-win'));return {obf:o.backdropFilter,wbf:w.backdropFilter,wbg:w.backgroundColor}});
  let s=await st();
  assert.ok(!/blur/.test(s.obf)||s.obf==='none','у слоя размытия фона нет: '+s.obf);
  assert.ok(/blur\(2\d(\.\d+)?px\)/.test(s.wbf)&&/saturate/.test(s.wbf),'окно стеклянное: '+s.wbf);
  const a0=+s.wbg.match(/[\d.]+\)$/)[0].replace(')','');
  await page.evaluate(()=>{const h=document.createElement('div');h.id='tmp-dz';h.style.cssText='position:fixed;left:-9999px;top:0';document.body.appendChild(h);NrDesign.render(h)});
  assert.ok(await page.$('#tmp-dz .nr-dz-glass input[type=range]'),'ползунок есть');
  await page.evaluate(()=>{const i=document.querySelector('#tmp-dz .nr-dz-glass input');i.value=0;i.dispatchEvent(new Event('input',{bubbles:true}))});
  s=await st();const a1=+s.wbg.match(/[\d.]+\)$/)[0].replace(')','');
  assert.ok(a1<a0,'левее прозрачнее: '+a1+' < '+a0);
  assert.strictEqual(await page.evaluate(()=>localStorage.getItem('nr_glass')),'0');
  await page.screenshot({path:process.env.SHOT||'/tmp/lg.png'});
  assert.deepStrictEqual(errs,[],'ошибок в консоли нет');
  await br.close();srv.close();console.log('e2e «Живое стекло»: все проверки прошли');
})().catch(e=>{console.error(e);process.exit(1)});
