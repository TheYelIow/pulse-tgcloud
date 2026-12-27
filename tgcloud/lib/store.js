import {kv,EndpointError} from 'sdk';
import {ownerId} from './config.js';
import {InputError} from './core.js';
import {createStore} from './storage.js';
export const store=createStore(kv);
export function requireOwner(ctx) {
  if(!Number.isSafeInteger(ownerId)||ownerId<=0||ctx?.initData?.user?.id!==ownerId)
    throw new EndpointError('Forbidden',{code:'FORBIDDEN'});
}
export async function endpointResult(fn){
  try{return await fn()}catch(e){
    // Known input/business errors are safe; platform errors do not expose internals.
    if(e instanceof InputError)throw new EndpointError(e.message,{code:'INVALID_INPUT'});
    throw e;
  }
}
