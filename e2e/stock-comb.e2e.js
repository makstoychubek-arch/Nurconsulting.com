/**
 * Дашборд, режим «Вместе» (WB + Ozon): вместо списка складов итог, полоса долей и четыре цифры (владелец, 1 декабря 2026, вариант A).
 * Запуск: node e2e/stock-comb.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables={spaces:[{id:'s0',user_id:ADMIN_ID,email:'makstoychubek@gmail.com',status:'active',tariff_plan:'vip',is_super_admin:true,first_name:'M',last_name:'T',full_name:'M T'}],cabinets:[{id:CAB,name:'T',wb_token_set:true,user_id:ADMIN_ID,adv_token_valid:true}],rnp_articles:[],rnp_daily_data:[],wb_stocks:[],advertising_campaigns:[],advertising_daily_stats:[]};
(async()=>{
  const srv=await serve();const br=await chromium.launch();
  const env=await openApp(br,'http://127.0.0.1:'+srv.address().port,{userId:ADMIN_ID,email:'makstoychubek@gmail.com',latencyMs:20,tables,rpcs:{is_super_admin:true},functions:{'wb-proxy':async()=>({})}});
  const {page}=env;const errs=[];page.on('pageerror',e=>errs.push(String(e)));
  await page.setViewportSize({width:1400,height:860});
  await page.evaluate(()=>{const s=document.getElementById('nr-splash');if(s)s.remove()});await page.waitForTimeout(1500);
  await page.evaluate(()=>{
    _dashStockTotals={total:25096,fbo:18327,fbs:6769};
    _dashStockByWarehouse=[{warehouse_name:'Склад WB ФО',qty:14105,scheme:'fbo'},{warehouse_name:'Ozon FBO',qty:4053,scheme:'fbo'},{warehouse_name:'АМАН ФФ',qty:6769,scheme:'fbs'},{warehouse_name:'Актобе',qty:169,scheme:'fbo'}];
    NrMp.get=()=> 'all'; updateWarehouseFromDB();
  });
  await page.evaluate(()=>document.getElementById('dash-wh-legend').scrollIntoView());const t=await page.evaluate(()=>({big:document.querySelector('.dash-st-big').textContent.replace(/\s+/g,' ').trim(),vals:[...document.querySelectorAll('.dash-st-grid b')].map(b=>b.textContent.replace(/\s+/g,'')),rows:document.querySelectorAll('#dash-wh-legend .dash-wh-row').length,tabs:getComputedStyle(document.getElementById('dash-stock-tabs')).display}));
  assert.ok(/25\s?096/.test(t.big),'итог 25 096: '+t.big);
  assert.deepStrictEqual(t.vals,['21043','4053','18327','6769'],'WB, Ozon, FBO, FBS считаются верно');
  assert.strictEqual(t.rows,0,'списка складов нет');assert.strictEqual(t.tabs,'none','вкладки Все/FBO/FBS скрыты');
  // один площадка: список складов возвращается
  await page.evaluate(()=>{NrMp.get=()=> 'wb'; updateWarehouseFromDB();});
  assert.ok(await page.evaluate(()=>document.querySelectorAll('#dash-wh-legend .dash-wh-row').length>0&&!document.querySelector('.dash-st')),'в режиме WB прежний список складов');
  assert.deepStrictEqual(errs,[],'ошибок в консоли нет');
  await page.evaluate(()=>{NrMp.get=()=> 'all'; updateWarehouseFromDB();});await page.waitForTimeout(300);
  await page.evaluate(()=>document.getElementById('dash-wh-legend').scrollIntoView({block:'center'}));await page.waitForTimeout(300);await page.screenshot({path:'/tmp/stock.png'});
  await br.close();srv.close();console.log('e2e «Остатки вместе»: все проверки прошли');
})().catch(e=>{console.error(e);process.exit(1)});
