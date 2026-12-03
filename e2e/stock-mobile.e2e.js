/**
 * Телефонный дашборд: карточка остатков (владелец, 1 декабря 2026, вариант A).
 * Запуск: node e2e/stock-comb.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables={spaces:[{id:'s0',user_id:ADMIN_ID,email:'makstoychubek@gmail.com',status:'active',tariff_plan:'vip',is_super_admin:true,first_name:'M',last_name:'T',full_name:'M T'}],cabinets:[{id:CAB,name:'T',wb_token_set:true,user_id:ADMIN_ID,adv_token_valid:true}],rnp_articles:[],rnp_daily_data:[],wb_stocks:[],advertising_campaigns:[],advertising_daily_stats:[]};
(async()=>{
  const srv=await serve();const br=await chromium.launch();
  const env=await openApp(br,'http://127.0.0.1:'+srv.address().port,{phone:true,userId:ADMIN_ID,email:'makstoychubek@gmail.com',latencyMs:20,tables,rpcs:{is_super_admin:true},functions:{'wb-proxy':async()=>({})}});
  const {page}=env;const errs=[];page.on('pageerror',e=>errs.push(String(e)));
  await page.evaluate(()=>{const s=document.getElementById('nr-splash');if(s)s.remove()});await page.waitForTimeout(1200);
  await page.evaluate(()=>{
    const set=(s,t)=>{const e=document.querySelector(s);if(e){e.textContent=t;e.classList.remove('nr-skel');}};
    set('#m-orders-sum','6 275 018 ₽');set('#m-orders-count','1 229 шт');set('#pnl-profit','317 975 ₽');
    _dashStockTotals={total:25096,fbo:18327,fbs:6769};
    _dashStockByWarehouse=[{warehouse_name:'Склад WB ФО',qty:14105,scheme:'fbo'},{warehouse_name:'Ozon FBO',qty:4053,scheme:'fbo'},{warehouse_name:'АМАН ФФ',qty:6769,scheme:'fbs'},{warehouse_name:'Коледино',qty:2940,scheme:'fbo'},{warehouse_name:'Казань',qty:900,scheme:'fbo'},{warehouse_name:'Тула',qty:500,scheme:'fbo'}];
    NrMp.get=()=> 'all';
  });
  await page.evaluate(()=>{const e=document.querySelector('#tab-dashboard');e.dispatchEvent(new Event('click'));document.body.appendChild(document.createElement('i'))});
  await page.waitForFunction(()=>document.querySelector('#nr-md .nmd-stock'),null,{timeout:4000});
  const t=await page.evaluate(()=>({big:document.querySelector('.nmd-stock .nmd-big').textContent.replace(/\s+/g,' ').trim(),vals:[...document.querySelectorAll('.nmd-st-grid b')].map(b=>b.textContent.replace(/\s/g,'')),over:document.documentElement.scrollWidth}));
  assert.ok(/29\s?267/.test(t.big),'итог: '+t.big);
  assert.deepStrictEqual(t.vals,['25214','4053'],'WB и Ozon; FBO и FBS только в окне (владелец, 3 декабря 2026)');
  assert.ok(t.over<=390,'без горизонтальной прокрутки: '+t.over);
  assert.deepStrictEqual(errs,[],'нет ошибок страницы');
  console.log('e2e остатки на телефоне: все проверки прошли');
  if(process.env.SHOT){await page.evaluate(()=>document.querySelector('.nmd-stock').scrollIntoView({block:'center'}));await page.waitForTimeout(300);await page.screenshot({path:process.env.SHOT});}
  await br.close();srv.close();
})().catch(e=>{console.error(e);process.exit(1)});
