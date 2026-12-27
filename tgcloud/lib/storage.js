// Pure data-access factory: platform KV is injected; use atomic compare-and-swap only.
import {MAX_MONITORS,normalizeMonitor,setPaused,InputError} from './core.js';
const indexKey='pulse:v2:index';
const stateKey=id=>'pulse:v2:state:'+id;
export function createStore(kv){
  async function entries(){return await kv.get(indexKey,{consistent:true})}
  async function load(meta){
    const value=await kv.get(stateKey(meta.id),{consistent:true});
    return {meta,value,monitor:value??{...normalizeMonitor(meta,meta.id),anchorAt:meta.anchorAt}};
  }
  async function list(){
    const idx=await entries();
    const rows=idx??[];
    return Promise.all(rows.map(load));
  }
  async function commit(snapshot,next){
    return (await kv.compareAndSwap(stateKey(snapshot.meta.id),snapshot.value,next)).ok;
  }
  async function append(data,id,allowedUrls,now=Date.now()){
    const m=normalizeMonitor(data,id);
    if(!allowedUrls.includes(m.url))throw new InputError('This public endpoint is not approved by the operator');
    for(let attempt=0;attempt<5;attempt++){
      const before=await entries(),rows=before??[];
      if(rows.length>=MAX_MONITORS)throw new InputError('Monitor limit reached');
      if(rows.some(x=>x.url===m.url))throw new InputError('Already monitored');
      if(rows.some(x=>x.id===id))throw new InputError('Monitor identifier collision; retry');
      const meta={id:m.id,name:m.name,url:m.url,interval:m.interval,anchorAt:now};
      if((await kv.compareAndSwap(indexKey,before,[...rows,meta])).ok)
        return {...m,anchorAt:now};
    }
    throw new InputError('Monitor list changed; retry');
  }
  async function snapshot(id){
    if(typeof id!=='string'||!/^m[0-9]+-[0-9]+$/.test(id))return null;
    const meta=(await entries()??[]).find(x=>x.id===id);
    return meta?load(meta):null;
  }
  async function pause(id,paused,now=Date.now()){
    if(typeof paused!=='boolean')throw new InputError('Unknown monitor');
    for(let attempt=0;attempt<5;attempt++){
      const snap=await snapshot(id);
      if(!snap)throw new InputError('Unknown monitor');
      const next=setPaused(snap.monitor,paused,now);
      if(next===snap.monitor)return next;
      if(await commit(snap,next))return next;
    }
    throw new InputError('Monitor changed; retry');
  }
  return {list,load,snapshot,commit,append,pause};
}
