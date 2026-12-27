import {requireOwner,store,endpointResult} from '../lib/store.js';
import {allowedUrls} from '../lib/config.js';
export default async function(input,ctx){
  requireOwner(ctx);
  return endpointResult(()=>store.append(input,'m'+Date.now()+'-'+Math.floor(Math.random()*1e9),allowedUrls));
}
