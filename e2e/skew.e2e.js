/**
 * Версия сайта (владелец, 1 декабря 2026: «голая» страница без стилей после выкладки):
 * не загрузился файл из /dist/ — страница обновляется сама (но не бесконечно); вышла новая версия — внизу кнопка «Обновить».
 * Запуск: node e2e/skew.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables={spaces:[{id:'s0',user_id:ADMIN_ID,email:'makstoychubek@gmail.com',status:'active',tariff_plan:'vip',is_super_admin:true,first_name:'M',last_name:'T',full_name:'M T'}],cabinets:[{id:CAB,name:'T',wb_token_set:true,user_id:ADMIN_ID,adv_token_valid:true}],rnp_articles:[],rnp_daily_data:[],wb_stocks:[],advertising_campaigns:[],advertising_daily_stats:[]};
(async()=>{
  const srv=await serve();const br=await chromium.launch();
  const env=await openApp(br,'http://127.0.0.1:'+srv.address().port,{userId:ADMIN_ID,email:'makstoychubek@gmail.com',latencyMs:20,tables,rpcs:{is_super_admin:true},functions:{'wb-proxy':async()=>({})}});
  const {page}=env;
  await page.evaluate(()=>{const s=document.getElementById('nr-splash');if(s)s.remove()});await page.waitForTimeout(1200);
  const build=await page.evaluate(()=>document.querySelector('meta[name="nr-build"]').content);
  assert.ok(/^[0-9a-f]{6,}$/.test(build),'в странице есть номер сборки: '+build);
  // 1. вышла новая версия: кнопка «Обновить» (сервер отвечает другим номером)
  await page.route('**/version.json*',(r)=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({id:'newbuild999'})}));
  assert.ok(!(await page.$('#nr-newver')),'пока проверки не было, кнопки нет');
  await page.evaluate(()=>NrVersion.check(false));await page.waitForSelector('#nr-newver',{timeout:3000});
  assert.ok(/Обновить/.test(await page.textContent('#nr-newver')),'кнопка «Вышла новая версия · Обновить»');
  // 2. не загрузился файл из /dist/: страница обновляется сама
  let loads=0;page.on('load',()=>{loads++});
  await page.evaluate(()=>{const l=document.createElement('link');l.rel='stylesheet';l.href='/dist/does-not-exist.deadbeef.css';document.head.appendChild(l)});
  await page.waitForTimeout(2500);
  assert.ok(loads>=1,'после ошибки файла страница обновилась ('+loads+')');
  await br.close();srv.close();console.log('e2e «Версия сайта и пропавшие файлы»: все проверки прошли');
})().catch(e=>{console.error(e);process.exit(1)});
