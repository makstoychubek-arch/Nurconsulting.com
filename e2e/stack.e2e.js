/**
 * Парящие панели (владелец, 1 декабря 2026, «стопка»): за меню и основным блоком два контура-тени, панели не двигаются;
 * мини-ползунок в «Вид сайта» выключает и это помнится.
 * Запуск: node e2e/stack.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables={spaces:[{id:'s0',user_id:ADMIN_ID,email:'makstoychubek@gmail.com',status:'active',tariff_plan:'vip',is_super_admin:true,first_name:'M',last_name:'T',full_name:'M T'}],cabinets:[{id:CAB,name:'T',wb_token_set:true,user_id:ADMIN_ID,adv_token_valid:true}],rnp_articles:[],rnp_daily_data:[],wb_stocks:[],advertising_campaigns:[],advertising_daily_stats:[]};
(async()=>{
  const srv=await serve();const br=await chromium.launch();
  const env=await openApp(br,'http://127.0.0.1:'+srv.address().port,{userId:ADMIN_ID,email:'makstoychubek@gmail.com',latencyMs:20,tables,rpcs:{is_super_admin:true},functions:{'wb-proxy':async()=>({})}});
  const {page}=env;const errs=[];page.on('pageerror',e=>errs.push(String(e)));
  await page.setViewportSize({width:1500,height:860});
  await page.evaluate(()=>{const s=document.getElementById('nr-splash');if(s)s.remove()});await page.waitForTimeout(1500);
  const sh=()=>page.evaluate(()=>[['.sidebar-rail',null],['.main-rail','::before']].map(([q,p])=>getComputedStyle(document.querySelector(q),p).boxShadow));
  const pos=()=>page.evaluate(()=>['.sidebar-rail','.main-content'].map(q=>{const r=document.querySelector(q).getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(Math.round).join(',')}));
  const p0=await pos();
  for (const x of await sh()) assert.ok(/6px 6px 0px 0px/.test(x)&&/10px 10px 0px 0px/.test(x),'за панелью два контура: '+x);
  // контуры видны на экране у обеих панелей: светлая линия справа от края (раньше у большого блока их срезала маска)
  const line=async(q)=>{const r=await page.evaluate(q=>{const b=document.querySelector(q).getBoundingClientRect();return {x:Math.round(b.right)+1,y:Math.round(b.top+b.height/2),width:10,height:1}},q);
    const b64=(await page.screenshot({clip:r})).toString('base64');return page.evaluate(async(u)=>{const i=new Image();i.src='data:image/png;base64,'+u;await i.decode();const c=document.createElement('canvas');c.width=10;c.height=1;const g=c.getContext('2d');g.drawImage(i,0,0);const d=g.getImageData(0,0,10,1).data;return new Set([...Array(10)].map((_,k)=>d.slice(k*4,k*4+3).join())).size},b64)};
  for(const q of ['.sidebar-rail','.main-content']){const n=await line(q);assert.ok(n>=3,'контуры не видны: '+q+' '+n)}
  await page.mouse.move(700,400);await page.mouse.down();await page.mouse.up();await page.waitForTimeout(300);
  assert.deepStrictEqual(await pos(),p0,'при клике панели стоят на месте');
  await page.evaluate(()=>{const h=document.createElement('div');h.id='tmp-dz';h.style.cssText='position:fixed;left:-9999px;top:0';document.body.appendChild(h);NrDesign.render(h)});
  const sw=await page.$$('#tmp-dz .nr-mini-sw');assert.ok(sw.length>=1,'ползунок есть');
  const stackSw=(await page.$$('#tmp-dz label.nr-dz-fest'))[0];
  assert.ok(/Парящие панели/.test(await stackSw.textContent()),'первым идёт «Парящие панели»');
  await page.evaluate(()=>document.querySelector('#tmp-dz label.nr-dz-fest input').click());await page.waitForTimeout(700);
  for (const x of await sh()) assert.ok(!/10px 10px/.test(x),'после выключения контуров нет');
  assert.strictEqual(await page.evaluate(()=>localStorage.getItem('nr_stack_off')),'1');
  assert.deepStrictEqual(await pos(),p0,'выключение ничего не сдвигает');
  await page.goto(new URL('/space',page.url()).href);await page.waitForTimeout(800);
  assert.ok(await page.evaluate(()=>document.documentElement.classList.contains('nr-stack-off')),'после обновления остаётся выключенным');
  await page.setViewportSize({width:390,height:800});await page.waitForTimeout(300);
  assert.deepStrictEqual(errs,[],'ошибок в консоли нет');
  await br.close();srv.close();console.log('e2e «Парящие панели»: все проверки прошли');
})().catch(e=>{console.error(e);process.exit(1)});
