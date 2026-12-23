/**
 * Быстрые разделы справа от графика: плитки по долям, итог равен «Операционной прибыли» в детализации, каркас не прыгает.
 * Запуск: node e2e/glass-pl.e2e.js (после npm run build). Скриншоты: SHOTS=папка
 */
const assert = require('assert');
const { tapMs, serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables={spaces:[{id:'s0',user_id:ADMIN_ID,email:'makstoychubek@gmail.com',status:'active',tariff_plan:'vip',is_super_admin:true,first_name:'M',last_name:'T',full_name:'M T'}],cabinets:[{id:CAB,name:'T',wb_token_set:true,user_id:ADMIN_ID,adv_token_valid:true}],rnp_articles:[],rnp_daily_data:[],wb_stocks:[],advertising_campaigns:[],advertising_daily_stats:[]};
const D0={wb:{real:7432177,comm:1900000,logi:1200000,pen:60000,other:300000,ad:976079,tax:0,net:2400000,cost:1500000,profit:900000},oz:{real:3000000,comm:700000,logi:400000,pen:10000,other:50000,ad:200000,tax:0,net:900000,cost:500000,profit:400000},hasOz:true};const D=D0;
(async()=>{
  const srv=await serve();const br=await chromium.launch();const out=process.env.SHOTS||'/tmp';
  for (const [w,h,theme,tag] of [[1500,900,'ios','pc-light'],[1500,900,'neon','pc-dark'],[1100,800,'ios','pc-narrow'],[390,844,'ios','ph']]) {
    const env=await openApp(br,'http://127.0.0.1:'+srv.address().port,{userId:ADMIN_ID,email:'makstoychubek@gmail.com',latencyMs:20,tables,rpcs:{is_super_admin:true},functions:{'wb-proxy':async()=>({})}});
    const {page}=env;const errs=[];page.on('pageerror',e=>errs.push(String(e)));
    await page.setViewportSize({width:w,height:h});
    await page.evaluate(t=>{const s=document.getElementById('nr-splash');if(s)s.remove();document.documentElement.classList.add('nr-dash-full');document.documentElement.setAttribute('data-theme',t)},theme);await page.waitForTimeout(800);if(w>768)await page.waitForFunction(()=>![...document.querySelectorAll('#nr-qb [data-go]')].some(x=>x.hidden),null,{timeout:8000}); // команда видит все 12
    const g=await page.evaluate(()=>{const R=s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),vis:getComputedStyle(e).display!=='none'}};return {ob:R('#nr-ob'),qb:R('#nr-qb'),gpl:R('#nr-gpl')}});
    console.log(tag,JSON.stringify(g));
    if(w>768){
      assert.ok(g.qb.vis&&g.ob.vis,'оба блока видны '+tag);
      assert.ok(g.ob.x<g.qb.x,'график слева, кнопки справа '+tag);
      assert.ok(g.ob.w>g.qb.w,'график шире кнопок '+tag);
      assert.ok(g.ob.x+g.ob.w<=g.qb.x+1,'блоки не заезжают друг на друга '+tag);
      assert.ok(Math.abs(g.ob.y-g.qb.y)<=1&&Math.abs(g.ob.h-g.qb.h)<=1,'одна высота и верх '+tag);
      assert.strictEqual(await page.$$eval('#nr-qb [data-go]',a=>a.length),12);
      const bf=await page.$eval('#nr-qb',e=>getComputedStyle(e).backdropFilter);assert.ok(/blur/.test(bf),'панель стеклянная '+tag);
      const over=await page.$$eval('#nr-qb a',a=>a.filter(e=>{const r=e.getBoundingClientRect(),p=e.closest('#nr-qb').getBoundingClientRect();return r.right>p.right||r.bottom>p.bottom+1||r.left<p.left}).length);
      assert.strictEqual(over,0,'кнопки внутри панели '+tag);

      if(tag==='pc-light'){
        for(const [k,exp] of [['phone-fines','tab-phone-fines'],['ab-testing','tab-ab-testing'],['phone-reviews','tab-phone-reviews'],['ads','tab-advertising'],['ship','tab-goods-groups'],['rnp','tab-rnp']]){
          await page.evaluate(()=>showTab('dashboard'));await page.waitForTimeout(250);
          const ms=await tapMs(page,'#nr-qb [data-go="'+k+'"]','#'+exp+'.active');console.log('click',k,await page.evaluate(()=>[typeof window.NrQb,typeof window.showTab,document.querySelector('.tab-content.active').id,location.hash].join()));
          await page.waitForTimeout(150);const act=await page.evaluate(()=>{const a=document.querySelector('.tab-content.active');return a&&a.id});
          assert.strictEqual(act,exp,'кнопка '+k+' открыла '+exp+', а открыто '+act);
          assert.ok(ms<300,'отклик '+k+': '+ms);console.log('отклик',k,ms);
        }
        await page.evaluate(()=>showTab('dashboard'));await page.waitForTimeout(300);
      }
    } else {
      assert.ok(!g.qb.vis,'на телефоне панели нет');
      assert.ok(await page.$eval('#nr-tiles',e=>getComputedStyle(e).display!=='none'),'на телефоне прежний ряд кнопок');
    }
    await page.evaluate(d=>{window.activeDateTo='2026-12-14';NrFin.load=async()=>d;NrGlassPl._S.data=d;NrGlassPl.paint()},D);await page.waitForTimeout(900);
    const g2=await page.evaluate(()=>{const r=document.getElementById('nr-qb').getBoundingClientRect();return [r.x,r.y,r.height].map(Math.round).join()});
    await page.screenshot({path:out+'/qb-'+tag+'.png'});
    if(w>768)assert.strictEqual(g2,[g.qb.x,g.qb.y,g.qb.h].join(),'панель не прыгает после данных '+tag);
    if(tag==='pc-light'||tag==='ph'){
      await page.evaluate(()=>document.getElementById('nr-gpl').scrollIntoView({block:'center'}));await page.waitForTimeout(300);
      await page.click('#gpl-det');await page.waitForTimeout(1500);
      const t=await page.$eval('.gpl-ok',e=>e.textContent);assert.ok(/Итог равен плитке/.test(t),'детализация открылась');
      const bf=await page.$eval('.gpl-md',e=>getComputedStyle(e).backdropFilter);assert.ok(/blur/.test(bf),'окно детализации стеклянное');
      const ov=await page.evaluate(()=>{const m=document.querySelector('.gpl-md').getBoundingClientRect();return m.left>=0&&m.right<=innerWidth&&m.top>=0&&m.bottom<=innerHeight});assert.ok(ov,'окно детализации в экране '+tag);
      await page.screenshot({path:out+'/qb-modal-'+tag+'.png'});
    }
    assert.deepStrictEqual(errs,[],'ошибок нет '+tag+' '+errs);
    await env.page.context().close();
  }
  await br.close();srv.close();console.log('e2e быстрые разделы: все проверки прошли');
})().catch(e=>{console.error(e);process.exit(1)});
