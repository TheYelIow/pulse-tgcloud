import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// A dependency-free DOM contract, not a layout/browser emulation. Exercises the
// real entry module and UI wiring using synthetic and mocked Serverless data.
class Node {
  constructor(tag='div'){this.tag=tag;this.children=[];this.attrs={};this.handlers={};this._text='';this.className='';this.hidden=false;this.open=false;this.classList={add:(s)=>{this.className+=(this.className?' ':'')+s}};}
  set textContent(x){this._text=String(x);this.children=[];}
  get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.children=nodes;this._text='';}
  setAttribute(k,v){this.attrs[k]=String(v)}
  addEventListener(k,fn){this.handlers[k]=fn}
  showModal(){this.open=true}
  close(){this.open=false;this.handlers.close?.()}
  reset(){this.values={}}
}
const all=(node,cls)=>[...(node.className.split(/\s+/).includes(cls)?[node]:[]),...node.children.flatMap(n=>all(n,cls))];
const setUp=(tg,hostname='localhost')=>{
  const ids=Object.fromEntries(['stats','monitorCount','monitors','incidents','toast','subtitle','mode','modeLabel','simulate','formNote','footnote','openAdd','addDialog','formError','closeDialog','addForm'].map(k=>[k,new Node()]));
  const originals=new Map();const replace=(name,value)=>{originals.set(name,Object.getOwnPropertyDescriptor(globalThis,name));Object.defineProperty(globalThis,name,{value,configurable:true,writable:true})};
  replace('window',{Telegram:tg});replace('document',{getElementById:id=>ids[id],createElement:tag=>new Node(tag),hidden:false});replace('location',{hostname});replace('FormData',class {constructor(form){return Object.entries(form.values)}});replace('setTimeout',()=>0);replace('clearTimeout',()=>{});replace('setInterval',()=>0);
  return {ids,restore:()=>{for(const [k,d] of originals){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]}}};
};
const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve()};

test('standalone dashboard renders real fixtures, adds/validates/pauses and simulates offline',async()=>{
 const {ids,restore}=setUp(undefined);
 try{
  await import('../public/app.js?test=standalone');
  assert.equal(ids.stats.children.length,4);assert.equal(ids.stats.children[0].className,'stat feature');assert.match(ids.stats.children[0].textContent,/24h uptime/);
  assert.equal(ids.monitors.children.length,4);
  for(const card of ids.monitors.children){const chart=all(card,'chart')[0];assert.equal(chart.children.length,48);assert.equal(chart.attrs.role,'img');assert.match(chart.attrs['aria-label'],/Last 48 checks: \d+ successful, \d+ failed, \d+ no data/)}
  ids.openAdd.onclick();assert.equal(ids.addDialog.open,true);
  ids.addForm.values={name:'Local demo',url:'127.0.0.1',interval:'5'};
  await ids.addForm.handlers.submit({preventDefault(){},target:ids.addForm});assert.match(ids.formError.textContent,/HTTPS|hostname/i);assert.equal(ids.monitors.children.length,4);
  ids.addForm.values={name:'Local demo',url:'example.org/status',interval:'5'};
  await ids.addForm.handlers.submit({preventDefault(){},target:ids.addForm});assert.equal(ids.monitors.children.length,5);assert.equal(ids.addDialog.open,false);
  const card=()=>ids.monitors.children.find(c=>c.textContent.includes('Local demo'));
  await all(card(),'pause')[0].onclick();assert.equal(all(card(),'state')[0].textContent,'Paused');
  await all(card(),'pause')[0].onclick();assert.notEqual(all(card(),'state')[0].textContent,'Paused');
  ids.simulate.onclick();assert.match(ids.toast.textContent,/Demo check completed/);
 }finally{restore()}
});

test('mocked Telegram mode hides demo checks, native BackButton and fail-closed add request',async()=>{
 const calls=[];let back;
 const tg={WebApp:{initData:'SYNTHETIC',ready(){calls.push('ready')},BackButton:{show(){calls.push('show')},hide(){calls.push('hide')},onClick(fn){back=fn}},Serverless:{call(name,input,cb){calls.push(name);if(name==='dashboard') cb(null,{monitors:[],now:Date.now()});else cb({message:'Not an approved endpoint'},null)}}}};
 const {ids,restore}=setUp(tg,'demo.tgcloud.ai');
 try{
  await import('../public/app.js?test=cloud');await settle();
  assert.equal(ids.modeLabel.textContent,'CLOUD');assert.ok(ids.mode.className.includes('cloud'));assert.equal(ids.simulate.hidden,true);assert.match(ids.formNote.textContent,/operator-approved/);assert.match(ids.monitors.textContent,/No configured monitors/);assert.ok(calls.includes('dashboard'));
  ids.openAdd.onclick();assert.equal(ids.addDialog.open,true);back();assert.equal(ids.addDialog.open,false);assert.ok(calls.includes('show')&&calls.includes('hide'));
  ids.openAdd.onclick();ids.addForm.values={name:'Rejected',url:'example.org',interval:'5'};await ids.addForm.handlers.submit({preventDefault(){},target:ids.addForm});
  assert.ok(calls.includes('addMonitor'));assert.equal(ids.addDialog.open,true);assert.match(ids.formError.textContent,/Not an approved endpoint/);assert.match(ids.monitors.textContent,/No configured monitors/);
 }finally{restore()}
});

test('web entrypoint loads its own module and fail-closed defaults remain shipped',async()=>{
 const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');const boot=await readFile(new URL('../public/bootstrap.js',import.meta.url),'utf8');
 assert.match(html,/src="\.\/bootstrap\.js"/);assert.doesNotMatch(html,/https?:\/\//);assert.match(boot,/location\.hostname\.endsWith\('\.tgcloud\.ai'\)/);
 const config=await import('../tgcloud/lib/config.js');assert.equal(config.ownerId,0);assert.equal(config.liveEnabled,false);assert.equal(config.networkReviewed,false);assert.deepEqual(config.allowedUrls,[]);assert.equal(config.appUrl,'');
 const settings=JSON.parse(await readFile(new URL('../tgcloud.jsonc',import.meta.url),'utf8'));assert.equal(settings.schedules.probe.enabled,false);
});
