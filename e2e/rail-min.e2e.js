/**
 * Левое меню «тонкий столбик» (вариант 2, владелец 30 ноября 2026): свернули, меню 64px, страница шире;
 * мышь на меню раскрывает его поверх страницы (страница не двигается); «Закрепить» возвращает полное меню; выбор помнится после обновления.
 * Запуск: node e2e/rail-min.e2e.js
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const day=(n)=>new Date(Date.now()+6*3600e3-n*86400e3).toISOString().slice(0,10);const NM=1001;
const tables={spaces:[{id:'s0',user_id:ADMIN_ID,email:'makstoychubek@gmail.com',status:'active',tariff_plan:'vip',is_super_admin:true,first_name:'M',last_name:'T',full_name:'M T'}],cabinets:[{id:CAB,name:'T',wb_token_set:true,user_id:ADMIN_ID,adv_token_valid:true}],rnp_articles:[{id:'a0',cabinet_id:CAB,nm_id:NM,seller_article:'x',name:'x',category:'К1',is_active:true,cost_price:1300,photo_url:null,sort_order:0}],rnp_daily_data:Array.from({length:12},(_,d)=>({cabinet_id:CAB,nm_id:NM,date:day(d),orders_count:3,orders_sum:9000,sales_count:3,sales_sum:15000,ad_spend:300,impressions:500,clicks:20})),wb_stocks:[],advertising_campaigns:[{cabinet_id:CAB,campaign_id:1,campaign_name:'К',status:9,type:9,created_at:'2026-09-01T00:00:00Z'}],advertising_daily_stats:[]};
(async()=>{
  const srv=await serve();const br=await chromium.launch();
  const env=await openApp(br,'http://127.0.0.1:'+srv.address().port,{userId:ADMIN_ID,email:'makstoychubek@gmail.com',latencyMs:40,tables,rpcs:{is_super_admin:true},functions:{'wb-proxy':async()=>({})}});
  const {page}=env;
  await page.setViewportSize({width:1500,height:860});
  await page.evaluate(()=>{const s=document.getElementById('nr-splash');if(s)s.remove();showTab('rnp')});await page.waitForTimeout(1500);
  const W=()=>page.evaluate(()=>({rail:Math.round(document.querySelector('.sidebar-rail').getBoundingClientRect().width),main:Math.round(document.querySelector('.main-rail').getBoundingClientRect().left),hd:Math.round(document.querySelector('header.app-header').getBoundingClientRect().left)}));
  const pick=async(label)=>{await page.mouse.move(40,300);await page.waitForTimeout(500);await page.click('#nr-rail-tog',{force:true});await page.waitForSelector('.nr-rail-pop');await page.click('.nr-rail-pop button:has-text("'+label+'")');await page.mouse.move(900,400);await page.waitForTimeout(800);};
  const full=await W();assert.strictEqual(full.rail,184,'полное меню 184px');
  await pick('Автоматически');                                     // тонкое, раскрывается при наведении
  await page.waitForFunction(()=>document.querySelector('.sidebar-rail').getBoundingClientRect().width===64,null,{timeout:5000}).catch(()=>{}); // дождаться конца анимации
  const min=await W();assert.strictEqual(min.rail,64,'свёрнутое меню 64px');assert.ok(min.main<full.main-100,'страница шире: '+JSON.stringify([full,min]));assert.strictEqual(min.hd,min.main,'шапка выровнена со страницей');
  await page.mouse.move(40,300);await page.waitForTimeout(700);
  const hov=await W();assert.strictEqual(hov.rail,184,'при наведении раскрывается');assert.strictEqual(hov.main,min.main,'страница при наведении не двигается');
  await page.mouse.move(900,400);await page.waitForTimeout(700);
  assert.strictEqual((await W()).rail,64,'уход мыши сворачивает обратно');
  assert.strictEqual(await page.evaluate(()=>localStorage.getItem('nr_rail_min')+localStorage.getItem('nr_rail_lock')),'10');
  assert.ok(require('fs').readFileSync(__dirname+'/../dashboard.html','utf8').includes("localStorage.getItem('nr_rail_min')==='1'"),'состояние ставится до первого кадра');
  await pick('Закрепить тонкое');                                  // тонкое закреплено: не раскрывается
  await page.mouse.move(40,300);await page.waitForTimeout(800);
  assert.strictEqual((await W()).rail,64,'закреплённое тонкое не раскрывается при наведении');
  assert.ok(await page.evaluate(()=>document.documentElement.classList.contains('nr-rail-lock')&&localStorage.getItem('nr_rail_lock')==='1'),'закрепление помнится');
  assert.ok(await page.evaluate(()=>getComputedStyle(document.querySelector('.rail-btn-lbl')).opacity==='0'),'подписи скрыты');
  const fb=await page.$('.sidebar-rail .rail-btn[data-flyout]');await fb.hover();await page.waitForTimeout(700);
  assert.ok(!(await page.evaluate(()=>!!document.querySelector('.sidebar-flyout.visible'))),'при наведении списка нет, только название');
  assert.ok(await page.evaluate(()=>document.getElementById('nr-rail-tip')&&document.getElementById('nr-rail-tip').classList.contains('on')),'подсказка с названием раздела');
  await fb.click();await page.waitForTimeout(700);   // список раздела по нажатию вплотную к столбику
  const gap=await page.evaluate(()=>{const f=document.querySelector('.sidebar-flyout.visible'),r=document.querySelector('.sidebar-rail').getBoundingClientRect();return f?Math.round(f.getBoundingClientRect().left-r.right):null});
  assert.ok(gap!==null&&gap>=0&&gap<=24,'список раздела рядом со столбиком: зазор '+gap);
  await page.mouse.move(900,400);await page.waitForTimeout(500);
  await page.goto(new URL('/space',page.url()).href);await page.waitForTimeout(1000);
  assert.ok(await page.evaluate(()=>document.documentElement.classList.contains('nr-rail-min')&&document.documentElement.classList.contains('nr-rail-lock')),'после обновления тонкое остаётся закреплённым');
  await page.evaluate(()=>{const s=document.getElementById('nr-splash');if(s)s.remove();showTab('rnp')});await page.waitForTimeout(1500);
  await pick('Закрепить полное');                                  // полное закреплено
  const back=await W();assert.strictEqual(back.rail,184,'закреплено: полное меню');assert.strictEqual(back.main,full.main,'страница на прежнем месте');
  assert.strictEqual(await page.evaluate(()=>localStorage.getItem('nr_rail_min')+localStorage.getItem('nr_rail_lock')),'00');
  await page.setViewportSize({width:390,height:800});await page.waitForTimeout(300);
  assert.ok(await page.evaluate(()=>getComputedStyle(document.getElementById('nr-rail-tog')).display==='none'),'на телефоне кнопки нет');
  await br.close();srv.close();console.log('e2e «Меню: тонкий столбик»: все проверки прошли');
})().catch(e=>{console.error(e);process.exit(1)});
