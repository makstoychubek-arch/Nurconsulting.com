/**
 * Снег и шапка Санты (владелец, 1 декабря 2026): холст не перехватывает клики, шапка на логотипе,
 * после обновления страницы снежинки на тех же местах, кнопка выключает снег и это помнится.
 * Запуск: node e2e/snow.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables={spaces:[{id:'s0',user_id:ADMIN_ID,email:'makstoychubek@gmail.com',status:'active',tariff_plan:'vip',is_super_admin:true,first_name:'M',last_name:'T',full_name:'M T'}],cabinets:[{id:CAB,name:'T',wb_token_set:true,user_id:ADMIN_ID,adv_token_valid:true}],rnp_articles:[],rnp_daily_data:[],wb_stocks:[],advertising_campaigns:[],advertising_daily_stats:[]};
(async()=>{
  const srv=await serve();const br=await chromium.launch();
  const env=await openApp(br,'http://127.0.0.1:'+srv.address().port,{userId:ADMIN_ID,email:'makstoychubek@gmail.com',latencyMs:20,tables,rpcs:{is_super_admin:true},functions:{'wb-proxy':async()=>({})}});
  const {page}=env;const errs=[];page.on('pageerror',e=>errs.push(String(e)));
  await page.setViewportSize({width:1400,height:860});
  await page.evaluate(()=>{const s=document.getElementById('nr-splash');if(s)s.remove()});await page.waitForTimeout(1200);
  const st=await page.evaluate(()=>{const c=document.getElementById('nr-snow');return {cv:!!c,pe:c&&getComputedStyle(c).pointerEvents,n:window.NrSnow&&NrSnow._flakes().length,hats:document.querySelectorAll('.nr-hat').length,on:window.NrSnow&&NrSnow.isOn()}});
  assert.ok(st.cv&&st.pe==='none','холст есть и не перехватывает клики');assert.ok(st.n===90,'90 снежинок на ПК: '+st.n);assert.ok(st.hats>=1,'шапка на логотипе');assert.ok(st.on);
  assert.ok(await page.evaluate(()=>{const c=document.getElementById('nr-snow');const r=c.getBoundingClientRect();if(getComputedStyle(c).display==='none'||r.width<100)return false;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i])n++;return n>200}),'холст виден и на нём нарисован снег');
  const before=await page.evaluate(()=>{NrSnow._save();return NrSnow._flakes().map((f,i)=>[f.x,f.y,i]).filter(a=>a[1]<0.7).slice(0,5)});
  await page.reload();await page.waitForTimeout(1500);
  const after=await page.evaluate((ids)=>ids.map(i=>{const f=NrSnow._flakes()[i];return [f.x,f.y]}),before.map(b=>b[2]));
  assert.ok(before.length>=2,'есть снежинки для сравнения');
  before.forEach((b,i)=>{assert.ok(Math.abs(b[0]-after[i][0])<0.05&&(((after[i][1]-b[1])%1)+1)%1<0.2,'снежинка '+i+' на том же месте: '+JSON.stringify([b,after[i]]))});
  // ползунок в «Вид сайта»
  await page.evaluate(()=>{const h=document.createElement('div');h.id='tmp-dz';document.body.appendChild(h);NrDesign.render(h)});
  assert.ok(await page.evaluate(()=>document.querySelector('#tmp-dz .nr-mini-sw').checked),'ползунок включён');
  await page.evaluate(()=>document.querySelector('#tmp-dz .nr-mini-sw').click());
  assert.ok(await page.evaluate(()=>!NrSnow.isOn()&&localStorage.getItem('nr_snow_off')==='1'&&document.documentElement.classList.contains('nr-snow-off')),'ползунок выключает снег и шапку');
  assert.ok(await page.evaluate(()=>getComputedStyle(document.querySelector('.nr-hat')).display==='none'),'шапка скрыта');
  await page.evaluate(()=>document.querySelector('#tmp-dz .nr-mini-sw').click());
  assert.ok(await page.evaluate(()=>NrSnow.isOn()),'ползунок включает снова');
  for (const f of ['index.html','consulting.html','login.html']) assert.ok(require('fs').readFileSync(__dirname+'/../'+f,'utf8').includes('/nr-snow.js'),'снег на '+f);
  await page.click('#nr-snow-btn',{force:true});
  assert.strictEqual(await page.evaluate(()=>localStorage.getItem('nr_snow_off')),'1','выключение помнится');
  assert.ok(await page.evaluate(()=>!NrSnow.isOn()));
  await page.reload();await page.waitForTimeout(1000);assert.ok(await page.evaluate(()=>!NrSnow.isOn()),'после обновления снег остался выключенным');
  assert.deepStrictEqual(errs,[],'ошибок в консоли нет');
  await br.close();srv.close();console.log('e2e «Снег и шапка»: все проверки прошли');
})().catch(e=>{console.error(e);process.exit(1)});
