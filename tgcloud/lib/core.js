// Pure, dependency-free logic; works in the V8 sandbox and local tests.
export class InputError extends Error {}
export const MAX_SAMPLES=288;
export const MAX_MONITORS=10;
export const SLOT_GRACE_MS=120000;
const statuses = new Set(['healthy','degraded','down','unknown','paused']);
export function validateUrl(raw) {
  if(typeof raw!=='string'||raw.length>330) throw new InputError('Enter a public HTTPS URL');
  let s=raw.trim(); if(!/^https:\/\//i.test(s)) s='https://'+s;
  // Default policy is DNS hostnames only, no credentials, port, fragments, query or IP literals.
  const m=s.match(/^https:\/\/([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(\/[a-zA-Z0-9._~\/-]*)?$/i);
  if(!m) throw new InputError('HTTPS hostname and optional safe path only');
  const host=m[1].toLowerCase(), labels=host.split('.');
  if(host.length>253||labels.length<2||!/[a-z]/i.test(labels.at(-1))||
     labels.some(l=>!l||l.length>63||l.startsWith('-')||l.endsWith('-'))||
     /(^|\.)(localhost|local|internal|test|invalid|lan|home|onion)$/.test(host)||
     /(^|\.)(localhost|metadata)(\.|$)/.test(host)) throw new InputError('Public hostname required');
  if(m[2]?.split('/').some(x=>x==='..'||x==='.')) throw new InputError('Invalid path');
  return 'https://'+host+(m[2]||'/');
}
export function normalizeMonitor(data, id) {
  if(!data||typeof data.name!=='string') throw new InputError('Name must be 1–60 characters');
  const name=data.name.trim();
  if(name.length<1||name.length>60) throw new InputError('Name must be 1–60 characters');
  const url=validateUrl(data.url);
  const interval=Number(data.interval);
  if(![5,15,30,60].includes(interval)) throw new InputError('Choose a supported interval');
  return {id,name,url,interval,state:'unknown',failures:0,openedAt:null,lastChecked:null,paused:false,lastSlot:null,firstFailureAt:null,anchorAt:null,samples:[],incidents:[],alert:null};
}
// A logical scheduled slot is distinct from the actual observation time. No backfill requests.
export function due(m,now,slot=now) {
  return !m.paused && (m.anchorAt==null || slot>=m.anchorAt) &&
    (m.lastSlot!=null ? slot-m.lastSlot>=m.interval*60000 :
      m.lastChecked==null || now-m.lastChecked>=m.interval*60000);
}
export function setPaused(m,paused,now=Date.now()) {
  if(m.paused===paused) return m;
  return {...m,paused,state:'unknown',failures:0,openedAt:null,firstFailureAt:null,
    lastSlot:null,lastChecked:null,anchorAt:now};
}
export function applySample(m,sample) {
  if(m.paused) return {monitor:m,event:null};
  const slot=sample.slot??sample.at;
  if(!Number.isFinite(sample.at)||sample.at<0||!Number.isFinite(slot)||slot<0||
    sample.at<slot||sample.at<=(m.lastChecked??-1)||slot<=(m.lastSlot??-1))
    return {monitor:m,event:null};
  const gap=[];
  const interval=m.interval*60000;
  if(m.lastSlot!=null) {
    // Limit reconstruction to the retained history. Missed observations are unknown, not failures.
    for(let t=Math.max(m.lastSlot+interval,slot-(MAX_SAMPLES-1)*interval);t<slot;t+=interval) {
      if(t+interval>slot && sample.slot===undefined) break;
      gap.push({at:t,slot:t,ok:null,ms:null,code:null});
    }
  }
  const ms=Number.isFinite(sample.ms)&&sample.ms>=0?Math.round(sample.ms):null;
  const code=Number.isInteger(sample.code)&&sample.code>=100&&sample.code<=599?sample.code:null;
  const success=sample.unknown===true?null:code!==null&&code>=200&&code<300;
  const next={...m,samples:[...(m.samples||[]),...gap,{at:sample.at,slot,ok:success,ms,code}].slice(-MAX_SAMPLES),
    lastChecked:sample.at,lastSlot:slot};
  let event=null;
  if(gap.length && m.state!=='down'){next.failures=0;next.firstFailureAt=null;}
  if(success===null){
    if(m.state!=='down'){next.state='unknown';next.failures=0;next.firstFailureAt=null;}
  }else if(success){
    if(m.state==='down'){
      event={type:'recovered',at:sample.at,slot,duration:Math.max(0,sample.at-(m.openedAt??sample.at))};
      next.incidents=[...(m.incidents||[]),{from:m.openedAt,to:sample.at,duration:event.duration}].slice(-30);
    }
    next.failures=0;next.openedAt=null;next.firstFailureAt=null;
    next.state=ms!==null&&ms>=1200?'degraded':'healthy';
  } else {
    next.failures=(next.failures||0)+1;
    next.firstFailureAt=next.firstFailureAt??sample.at;
    if(m.state==='down') next.state='down';
    else if(next.failures>=2){next.state='down';next.openedAt=next.firstFailureAt;event={type:'down',at:sample.at,slot};}
    else next.state='degraded';
  }
  if(event) next.alert={id:m.id+':'+slot+':'+event.type,...event,status:'pending'};
  return {monitor:next,event};
}
export function timeline(m,now=Date.now(),limit=48){
  const samples=(m.samples||[]).slice(-limit);
  if(!m.paused&&m.lastSlot!=null&&m.lastChecked!=null){
    const interval=m.interval*60000;
    let last=m.lastSlot+interval;
    const final=now-SLOT_GRACE_MS;
    if(final>=last){
      last+=Math.max(0,Math.floor((final-last)/interval)-limit+1)*interval;
      for(let t=last;t<=final;t+=interval)samples.push({at:t,slot:t,ok:null,ms:null,code:null});
    }
  }
  return samples.slice(-limit);
}
export function metrics(m,now=Date.now(),window=86400000) {
  const a=(m.samples||[]).filter(s=>s.at>=now-window&&s.at<=now&&typeof s.ok==='boolean');
  const good=a.filter(s=>s.ok);
  const lat=good.map(s=>s.ms).filter(Number.isFinite);
  return {samples:a.length,uptime:a.length?100*good.length/a.length:null,avgMs:lat.length?Math.round(lat.reduce((a,b)=>a+b,0)/lat.length):null};
}
export function statusLabel(m,now=Date.now()){
  if(m.paused)return 'paused';
  if(m.lastChecked==null||now-m.lastChecked>m.interval*60000+SLOT_GRACE_MS||m.samples?.at(-1)?.ok===null)return 'unknown';
  return statuses.has(m.state)?m.state:'unknown';
}
export function summary(monitors,now=Date.now()) {
  let total=0,good=0,avgSum=0,latCount=0;
  for(const m of monitors) for(const s of m.samples||[]) if(s.at>=now-86400000&&s.at<=now&&typeof s.ok==='boolean'){
    total++; if(s.ok){good++;if(Number.isFinite(s.ms)){avgSum+=s.ms;latCount++;}}
  }
  return {count:monitors.length,healthy:monitors.filter(m=>statusLabel(m,now)==='healthy').length,
    down:monitors.filter(m=>m.state==='down'&&!m.paused).length,uptime:total?100*good/total:null,avgMs:latCount?Math.round(avgSum/latCount):null,total};
}
