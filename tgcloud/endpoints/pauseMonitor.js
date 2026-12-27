import {requireOwner,store,endpointResult} from '../lib/store.js';
export default async function(input,ctx){
  requireOwner(ctx);
  return endpointResult(()=>store.pause(input?.id,input?.paused));
}
