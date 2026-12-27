import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../tgcloud/lib/storage.js';
import {runScheduled, scheduleSlot} from '../tgcloud/lib/probe-runner.js';
import {applySample, normalizeMonitor, metrics, statusLabel, due, summary, setPaused, timeline} from '../tgcloud/lib/core.js';
class FakeKV{
  values=new Map();
  async get(k){return this.values.has(k)?structuredClone(this.values.get(k)):null}
  async compareAndSwap(k,expected,value){
    const previous=this.values.get(k)??null;
    if(JSON.stringify(previous)!==JSON.stringify(expected))return {ok:false,value:structuredClone(previous)};
    this.values.set(k,structuredClone(value));return {ok:true,value:structuredClone(value)};
  }
}
const url='https://owner.example.com/canary', ownerId=42;
const config={liveEnabled:true,networkReviewed:true,ownerId,allowedUrls:[url]};
const base=1_800_000_000_000;
const slotMs=300000;
const ctx=t=>({task:{schedule:{name:'probe',time:t/1000}}});
const data={name:'Canary',url,interval:5};
const setup=async()=>{
  const kv=new FakeKV(),store=createStore(kv);
  await store.append(data,'m1-1',[url],base-10);
  return {kv,store};
};
function runner(store,time,code,{cfg=config,notify=async()=>{},fetcher,context=ctx(time)}={}){
  return runScheduled({store,config:cfg,ctx:context,clock:()=>time+500,
    fetcher:fetcher??(async (target,options)=>{
      assert.equal(target,url);
      assert.deepEqual(options,{method:'HEAD',redirect:'error'});
      return {url:target,status:code};
    }),notify});
}
test('scheduler uses UTC logical slot rather than jittery wall times',async()=>{
  const {store}=await setup();
  assert.equal(scheduleSlot(ctx(base)),base);
  const a=await runner(store,base,200);assert.equal(a.checked,1);
  const b=await runner(store,base,200);assert.equal(b.checked,0);
  const next=base+slotMs;
  const c=await runScheduled({store,config,ctx:ctx(next),clock:()=>next+100,fetcher:async()=>({url,status:200}),notify:async()=>{}});
  assert.equal(c.checked,1);
  assert.equal((await store.list())[0].monitor.lastSlot,next);
});
test('disabled, missing owner, unreviewed network, wrong schedule, CLI and stale slots make no requests',async()=>{
  const {store}=await setup();let requests=0;
  const fetcher=async()=>{requests++;return {url,status:200}};
  for(const cfg of [{...config,liveEnabled:false},{...config,networkReviewed:false},{...config,ownerId:0},{...config,allowedUrls:[]}])
    assert.equal((await runner(store,base,200,{cfg,fetcher})).checked,0);
  assert.equal((await runner(store,base,200,{context:{},fetcher})).checked,0);
  assert.equal((await runner(store,base,200,{context:ctx(base-slotMs),fetcher})).checked,0);
  assert.equal((await runner(store,base,200,{context:{task:{schedule:{name:'other',time:base/1000}}},fetcher})).checked,0);
  assert.equal(requests,0);
});
test('realistic scheduled fixture 200,503,503,503,200 emits exactly one down and recovery',async()=>{
  const {store}=await setup();const alerts=[];
  const notify=async x=>alerts.push(x);
  for(const [i,code] of [200,503,503,503,200,200].entries()){
    const t=base+i*slotMs;
    assert.equal((await runner(store,t,code,{notify})).checked,1);
    assert.equal((await runner(store,t,code,{notify})).checked,0);
  }
  assert.equal(alerts.length,2);
  assert.ok(alerts[0].text.includes('unavailable'));
  assert.ok(alerts[1].text.includes('recovered'));
  assert.equal(alerts[0].chat_id,ownerId);
  const m=(await store.list())[0].monitor;
  assert.equal(m.incidents.length,1);
  assert.equal(m.incidents[0].duration,3*slotMs);
  assert.equal(m.alert.status,'sent');
  assert.equal(m.samples.length,6);
});
test('missed interval becomes unknown and breaks consecutive failures',async()=>{
  const {store}=await setup();let alerts=0;const notify=async()=>alerts++;
  await runner(store,base,503,{notify});
  await runner(store,base+2*slotMs,503,{notify});
  const m=(await store.list())[0].monitor;
  assert.equal(m.samples[1].ok,null);
  assert.equal(m.failures,1);
  assert.equal(alerts,0);
  assert.deepEqual(metrics(m,base+2*slotMs+500),{samples:2,uptime:0,avgMs:null});
  assert.equal(summary([m],base+2*slotMs+500).total,2);
  assert.equal(statusLabel(m,base+4*slotMs+500),'unknown');
});
test('pause during an in-flight check prevents committing results and alerts',async()=>{
  const {store}=await setup();
  await runner(store,base,503);
  let alerts=0;
  const a=await runner(store,base+slotMs,503,{notify:async()=>alerts++,fetcher:async()=>{
    await store.pause('m1-1',true,base+slotMs+600);return {url,status:503}
  }});
  assert.equal(a.checked,0);
  assert.equal(alerts,0);
  let m=(await store.list())[0].monitor;
  assert.equal(m.paused,true);assert.equal(m.samples.length,1);
  let requests=0;
  await runner(store,base+2*slotMs,200,{fetcher:async()=>{requests++;return {url,status:200}}});
  assert.equal(requests,0);
  await store.pause('m1-1',false,base+2*slotMs+1000);
  await runner(store,base+3*slotMs,200);
  m=(await store.list())[0].monitor;
  assert.equal(m.samples.length,2);assert.equal(m.state,'healthy');
});
test('concurrent duplicate additions only create one monitor; input cannot add unapproved URL',async()=>{
  const store=createStore(new FakeKV());
  const a=await Promise.allSettled([store.append(data,'m1-1',[url],base),store.append(data,'m1-2',[url],base)]);
  assert.equal(a.filter(x=>x.status==='fulfilled').length,1);
  assert.equal((await store.list()).length,1);
  await assert.rejects(()=>store.append({...data,url:'https://other.example.com/'},'m1-3',[url]),/not approved/);
});
test('overlapping invocations CAS only one failure transition/notification',async()=>{
  const {store}=await setup();await runner(store,base,503);
  let alerts=0;const notify=async()=>alerts++;
  const r=await Promise.all([runner(store,base+slotMs,503,{notify}),runner(store,base+slotMs,503,{notify})]);
  assert.equal(r.reduce((a,b)=>a+b.checked,0),1);
  assert.equal(alerts,1);
  assert.equal((await store.list())[0].monitor.samples.length,2);
});
test('an ambiguous Telegram send is recorded unconfirmed, not blindly retried',async()=>{
  const {store}=await setup();let sent=0;const notify=async()=>{sent++;throw Error('timeout')};
  await runner(store,base,503,{notify});
  await runner(store,base+slotMs,503,{notify});
  await runner(store,base+2*slotMs,503,{notify});
  assert.equal(sent,1);
  assert.equal((await store.list())[0].monitor.alert.status,'unconfirmed');
});
test('mismatched response URL does not become a success or outage and aborts run',async()=>{
  const {store}=await setup();
  const r=await runner(store,base,200,{fetcher:async()=>({url:'https://other.example.com/',status:200})});
  assert.equal(r.checked,1);assert.match(r.skipped,/unexpected/);
  const m=(await store.list())[0].monitor;
  assert.equal(m.state,'unknown');assert.equal(metrics(m,base+500).samples,0);
});
test('max retained monitor history fits below 64KiB KV value cap',()=>{
  let m=normalizeMonitor(data,'m1-1');
  for(let i=0;i<1000;i++) m=applySample(m,{at:base+i*slotMs+500,slot:base+i*slotMs,code:i%4<2?503:200,ms:123}).monitor;
  assert.equal(m.samples.length,288);
  assert.ok(Buffer.byteLength(JSON.stringify(m))<65536);
});

test('timeline shows trailing unknown slots without inventing failed requests',()=>{
  const m=applySample(normalizeMonitor(data,'m1-1'),{at:base+100,slot:base,code:200}).monitor;
  const bars=timeline(m,base+2*slotMs+121000);
  assert.deepEqual(bars.map(x=>x.ok),[true,null,null]);
  assert.equal(m.samples.length,1);
});
