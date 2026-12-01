/**
 * Подвал сайта (ссылки, соцсети, язык) виден только на «Дашборде» (владелец, 1 декабря 2026).
 * Запуск: node e2e/foot.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables={spaces:[{id:'s0',user_id:ADMIN_ID,email:'makstoychubek@gmail.com',status:'active',tariff_plan:'vip',is_super_admin:true,first_name:'M',last_name:'T',full_name:'M T'}],cabinets:[{id:CAB,name:'T',wb_token_set:true,user_id:ADMIN_ID,adv_token_valid:true}],rnp_articles:[],rnp_daily_data:[],wb_stocks:[],advertising_campaigns:[],advertising_daily_stats:[]};
(async()=>{
  const srv=await serve();const br=await chromium.launch();
  const env=await openApp(br,'http://127.0.0.1:'+srv.address().port,{userId:ADMIN_ID,email:'makstoychubek@gmail.com',latencyMs:20,tables,rpcs:{is_super_admin:true},functions:{'wb-proxy':async()=>({})}});
  const {page}=env;await page.setViewportSize({width:1400,height:860});
  await page.evaluate(()=>{const s=document.getElementById('nr-splash');if(s)s.remove()});await page.waitForTimeout(1500);
  const vis=()=>page.evaluate(()=>{const f=document.getElementById('nr-foot');return !!f&&getComputedStyle(f).display!=='none'});
  assert.ok(await vis(),'на дашборде подвал виден');
  for (const t of ['rnp','advertising','logistics']) { await page.evaluate((x)=>showTab(x),t); await page.waitForTimeout(700); assert.ok(!(await vis()),'на «'+t+'» подвала нет'); }
  await page.evaluate(()=>showTab('dashboard'));await page.waitForTimeout(700);assert.ok(await vis(),'вернулись на дашборд: подвал снова виден');
  await br.close();srv.close();console.log('e2e «Подвал только на дашборде»: все проверки прошли');
})().catch(e=>{console.error(e);process.exit(1)});
