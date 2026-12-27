import {api,fetch} from 'sdk';
import {store} from '../lib/store.js';
import {runScheduled} from '../lib/probe-runner.js';
import * as config from '../lib/config.js';
export default async function(input,ctx){
  return runScheduled({store,fetcher:fetch,notify:m=>api.sendMessage(m),config,ctx});
}
