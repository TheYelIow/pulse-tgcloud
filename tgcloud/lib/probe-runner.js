import {applySample,due,validateUrl,MAX_MONITORS} from './core.js';
// Only a scheduled invocation can initiate probes; an immediate CLI run is not cron evidence.
export function scheduleSlot(ctx){
  const time=ctx?.task?.schedule?.time;
  return ctx?.task?.schedule?.name==='probe'&&Number.isSafeInteger(time)&&time>=0&&time%300===0?time*1000:null;
}
export function allowed(m,urls){
  try{return validateUrl(m.url)===m.url&&urls.includes(m.url)}catch{return false}
}
export async function probe(fetcher,url,clock){
  const at=clock();
  try{
    // Do not follow redirects. Exact response URL and numeric status required.
    const r=await fetcher(url,{method:'HEAD',redirect:'error'});
    const ms=Math.max(0,clock()-at);
    if(r?.url!==url||!Number.isInteger(r.status)||r.status<100||r.status>599)
      return {at,ms,code:null,unknown:true,unsafe:true};
    return {at,ms,code:r.status};
  }catch{return {at,ms:Math.max(0,clock()-at),code:null};}
}
async function claimAndNotify(store,meta,event,notify,ownerId,clock){
  // Persist the attempt BEFORE sending. If send/ack is ambiguous, don't resend on a later tick.
  // This is at-most-once attempted delivery, not a guaranteed exactly-once Telegram delivery.
  let snap=await store.load(meta);
  if(snap.monitor.alert?.id!==event.id||snap.monitor.alert.status!=='pending')return;
  const taken={...snap.monitor,alert:{...snap.monitor.alert,status:'attempted',attemptedAt:clock()}};
  if(!await store.commit(snap,taken))return;
  let status='sent';
  try{
    const text=event.type==='down'?'Pulse: '+taken.name+' is unavailable (two failed checks).':
      'Pulse: '+taken.name+' recovered. Observed incident: '+Math.round(event.duration/60000)+' min.';
    await notify({chat_id:ownerId,text});
  }catch{status='unconfirmed';}
  snap=await store.load(meta);
  if(snap.monitor.alert?.id===event.id&&snap.monitor.alert.status==='attempted'){
    await store.commit(snap,{...snap.monitor,alert:{...snap.monitor.alert,status}});
  }
}
export async function runScheduled({store,fetcher,notify,config,ctx,clock=Date.now}){
  const slot=scheduleSlot(ctx);
  if(!config.liveEnabled||!config.networkReviewed||!Number.isSafeInteger(config.ownerId)||config.ownerId<=0||
    !Array.isArray(config.allowedUrls)||config.allowedUrls.length===0||slot===null)
    return {checked:0,skipped:'not configured or not scheduled'};
  const now=clock();
  if(slot>now||now-slot>120000)return {checked:0,skipped:'stale or future schedule'};
  let checked=0;
  for(const snap of (await store.list()).slice(0,MAX_MONITORS)){
    if(!due(snap.monitor,clock(),slot)||!allowed(snap.monitor,config.allowedUrls))continue;
    // Recheck before fetching so a concurrently paused monitor cannot usually be probed.
    const current=await store.load(snap.meta);
    if(!due(current.monitor,clock(),slot)||!allowed(current.monitor,config.allowedUrls))continue;
    const sample=await probe(fetcher,current.monitor.url,clock);
    const {monitor,event}=applySample(current.monitor,{...sample,slot});
    if(monitor===current.monitor||!await store.commit(current,monitor))continue;
    checked++;
    if(event)await claimAndNotify(store,current.meta,monitor.alert,notify,config.ownerId,clock);
    if(sample.unsafe)return {checked,skipped:'unexpected response URL or status; inspect platform controls'};
  }
  return {checked};
}
