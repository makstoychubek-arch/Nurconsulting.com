/**
 * «Раздачи»: между моделями жирная линия, как в таблице листа (владелец, 1 декабря 2026).
 * Запуск: node e2e/gs-modsep.e2e.js (после npm run build)
 */
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const today = () => { const d = new Date(Date.now() + 3 * 3600e3); return String(d.getUTCDate()).padStart(2, '0') + '.' + String(d.getUTCMonth() + 1).padStart(2, '0') + '.' + d.getUTCFullYear(); };
(async()=>{const srv=await serve();const br=await chromium.launch();const tt=today();
const set={id:'11111111-1111-1111-1111-111111111111',cabinet_id:CAB,name:'Тест',kind:'barter',articles:[],schedule:{blocks:[]},calc:[],settings:{},created_at:new Date().toISOString()};
const mk=(i,m,tg)=>({id:'r'+i,set_id:set.id,cabinet_id:CAB,pos:i,data:{model:m,kind:'БЛОГЕР',order_date:tt,tg_link:tg}});
const rows=[mk(1,'Пижама 3в1 шоколадный','@a'),mk(2,'Пижама 3в1 шоколадный',''),mk(3,'Пижама 2в1 шоколадный','@b'),mk(4,'Пижама 2в1 шоколадный',''),mk(5,'Пижама 2в1 белый','')];
const tables={spaces:[{id:'s0',user_id:ADMIN_ID,email:'a@b.c',status:'active',tariff_plan:'vip',is_super_admin:true,full_name:'M'}],cabinets:[{id:CAB,name:'ИП',wb_token_set:true,user_id:ADMIN_ID}],rnp_articles:[],giveaway_sheets:[],giveaways:[],giveaway_sets:[set],giveaway_set_rows:rows};
const env=await openApp(br,'http://127.0.0.1:'+srv.address().port,{userId:ADMIN_ID,email:'a@b.c',latencyMs:20,rpcs:{is_super_admin:true},tables,functions:{'wb-proxy':async()=>({})}});
const {page}=env;await page.setViewportSize({width:1400,height:800});
await page.evaluate(()=>showTab('advertising'));await page.waitForSelector('#nr-ads-tabs [data-av="give"]',{state:'attached',timeout:10000});
await page.evaluate(()=>document.querySelector('#nr-ads-tabs [data-av="give"]').click());
await page.waitForSelector('#nr-ads-give .gs-card',{timeout:8000});await page.click('#nr-ads-give .gs-card');
await page.waitForSelector('#nr-ads-give .gs-tabs');await page.click('#nr-ads-give [data-tab="rows"]');await page.waitForSelector('#nr-ads-give tr[data-r]');await page.waitForTimeout(500);
const n=await page.locator('#nr-ads-give tr.gs-modsep').count();if(n!==2)throw new Error('жирных линий между моделями: '+n+', ожидали 2');
await br.close();srv.close();console.log('e2e «Линия между моделями в Раздачах»: все проверки прошли')})().catch(e=>{console.error(e);process.exit(1)});
