import {requireOwner,store} from '../lib/store.js';
import {summary} from '../lib/core.js';
export default async function(input,ctx){
  requireOwner(ctx);
  const monitors=(await store.list()).map(s=>s.monitor);
  const now=Date.now();
  return {mode:'cloud',now,monitors,summary:summary(monitors,now)};
}
