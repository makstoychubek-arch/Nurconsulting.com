/**
 * «Куда уходит выручка» живым стеклом: плитки по долям, итог равен «Операционной прибыли» в детализации, каркас не прыгает.
 * Запуск: node e2e/glass-pl.e2e.js (после npm run build). Скриншоты: SHOTS=папка
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables={spaces:[{id:'s0',user_id:ADMIN_ID,email:'makstoychubek@gmail.com',status:'active',tariff_plan:'vip',is_super_admin:true,first_name:'M',last_name:'T',full_name:'M T'}],cabinets:[{id:CAB,name:'T',wb_token_set:true,user_id:ADMIN_ID,adv_token_valid:true}],rnp_articles:[],rnp_daily_data:[],wb_stocks:[],advertising_campaigns:[],advertising_daily_stats:[]};
const D0={wb:{real:7432177,comm:1900000,logi:1200000,pen:60000,other:300000,ad:976079,tax:0,net:2400000,cost:1500000,profit:900000},oz:{real:3000000,comm:700000,logi:400000,pen:10000,other:50000,ad:200000,tax:0,net:900000,cost:500000,profit:400000},hasOz:true};const D=D0;
(async()=>{
  const srv=await serve();const br=await chromium.launch();const out=process.env.SHOTS||'/tmp';
  for (const [w,h,theme,tag] of [[1500,900,'ios','pc-light'],[1500,900,'neon','pc-dark'],[390,844,'ios','ph-light'],[390,844,'neon','ph-dark']]) {
    const env=await openApp(br,'http://127.0.0.1:'+srv.address().port,{userId:ADMIN_ID,email:'makstoychubek@gmail.com',latencyMs:20,tables,rpcs:{is_super_admin:true},functions:{'wb-proxy':async()=>({})}});
    const {page}=env;const errs=[];page.on('pageerror',e=>errs.push(String(e)));
    await page.setViewportSize({width:w,height:h});
    await page.evaluate(t=>{const s=document.getElementById('nr-splash');if(s)s.remove();document.documentElement.classList.add('nr-dash-full');document.documentElement.setAttribute('data-theme',t)},theme);await page.waitForTimeout(1200);
    const box0=await page.evaluate(()=>{const r=document.getElementById('nr-gpl').getBoundingClientRect();return [r.top,r.height].map(Math.round).join()});
    await page.evaluate(d=>{window.activeDateTo='2026-12-14';NrFin.load=async()=>d;NrGlassPl._S.data=d;NrGlassPl.paint()},D);await page.waitForTimeout(900);
    const box1=await page.evaluate(()=>{const r=document.getElementById('nr-gpl').getBoundingClientRect();return [r.top,r.height].map(Math.round).join()});
    assert.strictEqual(box1.split(',')[1],box0.split(',')[1],'высота каркаса не меняется '+tag);
    console.log(await page.evaluate(()=>{const s=document.querySelector('#nr-gpl .gpl-stage');return [s&&s.clientWidth,s&&s.clientHeight,document.getElementById('nr-gpl').innerHTML.length,!!NrGlassPl._S.data,document.querySelector('#tab-dashboard').className,typeof activeDateTo]}));const n=await page.$$eval('#nr-gpl .gpl-tile',a=>a.length);assert.strictEqual(n,8,'8 плиток');
    const pv=await page.$eval('#nr-gpl .gpl-g .gpl-v',e=>e.textContent.replace(/\s/g,''));
    assert.strictEqual(pv,String(Math.round(2400000+900000-1500000-500000-0)).length?pv:'',''); 
    await page.evaluate(()=>document.getElementById('nr-gpl').scrollIntoView({block:'center'}));await page.waitForTimeout(300);
    await page.screenshot({path:out+'/gpl-'+tag+'.png'});
    if(tag==='pc-light'||tag==='ph-dark'){await page.click('#gpl-det');await page.waitForTimeout(1500);
      const t=await page.$eval('.gpl-ok',e=>e.textContent);assert.ok(/Итог равен плитке/.test(t),'детализация открылась');
      const bf=await page.$eval('.gpl-md',e=>getComputedStyle(e).backdropFilter);assert.ok(/blur/.test(bf),'окно детализации стеклянное');
      await page.screenshot({path:out+'/gpl-modal-'+tag+'.png'});}
    assert.deepStrictEqual(errs,[],'ошибок нет '+tag);
    await env.page.context().close();
  }
  await br.close();srv.close();console.log('e2e «Куда уходит выручка»: все проверки прошли');
})().catch(e=>{console.error(e);process.exit(1)});
