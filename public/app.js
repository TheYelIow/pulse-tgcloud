import { normalizeMonitor, applySample, metrics, statusLabel, summary, due, setPaused, timeline } from './core.js';
import { initialDemo } from './demo.js';
const $=id=>document.getElementById(id);
const tg=window.Telegram?.WebApp;
const cloud=location.hostname.endsWith('.tgcloud.ai') || !!tg?.initData;
let data=cloud?[]:initialDemo(), now=Date.now(),busy=false,step=0;
const labels={healthy:'Operational',down:'Incident',degraded:'Degraded',unknown:'Unknown',paused:'Paused'};
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function pct(v){return v===null?'—':v.toFixed(2)+'%'}
function hms(d){return d<60000?Math.round(d/1000)+'s':Math.round(d/60000)+'m'}
function flash(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(flash.t);flash.t=setTimeout(()=>$('toast').hidden=true,2500)}
function render(){
 const s=summary(data,now);
 $('stats').replaceChildren();
 for(const [label,value,unit,hint,cls] of [
  ['24h uptime',s.uptime===null?'—':s.uptime.toFixed(2),'%',s.total+' measured checks','good'],
  ['Total monitors',String(s.count),'',s.healthy+' operational',''],
  ['Avg. response',s.avgMs===null?'—':String(s.avgMs),'ms','Successful responses',''],
  ['Open incidents',String(s.down),'',s.down?'Action required':'No open incidents',s.down?'bad':'good']]){
  const a=el('div',label==='24h uptime'?'stat feature':'stat');a.append(el('div','stat-label',label));
  const b=el('div','stat-value '+cls,value);if(unit&&value!=='—')b.append(el('span','stat-unit',unit));a.append(b,el('div','stat-hint',hint));$('stats').append(a);
 }
 $('monitorCount').textContent=String(data.length);$('monitors').replaceChildren();$('incidents').replaceChildren();
 if(!data.length)$('monitors').append(el('div','empty',cloud?'No configured monitors.':'Add your first demo website.'));
 for(const m of data){
  const state=statusLabel(m,now), me=metrics(m,now);
  const c=el('article','monitor'),info=el('div','mi'),ico=el('div','status-icon '+state,state==='healthy'?'✓':state==='down'?'!':state==='paused'?'Ⅱ':state==='degraded'?'!':'?'),description=el('div');
  ico.setAttribute('aria-hidden','true');description.append(el('h3','',m.name),el('div','url',m.url.replace(/^https:\/\//,'').replace(/\/$/,'')));info.append(ico,description);
  const wrap=el('div','chartwrap'),chart=el('div','chart');
  const samples=timeline(m,now,48);for(let n=0;n<48-samples.length;n++)chart.append(el('i','bar none'));
  for(const x of samples){const b=el('i','bar '+(x.ok===null?'none':x.ok?'ok':'fail'));b.title=new Date(x.at).toLocaleTimeString()+' · '+(x.ok===null?'Unknown':x.ok?'OK':'Failed');chart.append(b)}
  const counts=samples.reduce((a,x)=>{a[x.ok===null?'unknown':x.ok?'ok':'fail']++;return a},{ok:0,fail:0,unknown:48-samples.length});chart.setAttribute('role','img');chart.setAttribute('aria-label',`Last 48 checks: ${counts.ok} successful, ${counts.fail} failed, ${counts.unknown} no data`);
  const time=el('div','time');time.append(el('span','',pct(me.uptime)+' uptime'),el('span','',m.interval+' min interval'));
  wrap.append(chart,time);
  const reading=el('div','reading',me.avgMs===null?'—':me.avgMs+' ms');reading.append(el('span','state '+state,labels[state]));
  const b=el('button','pause',m.paused?'▶':'Ⅱ');b.type='button';b.disabled=busy;b.title=m.paused?'Resume monitor':'Pause monitor';b.setAttribute('aria-label',b.title+' '+m.name);b.onclick=()=>pause(m);c.append(info,wrap,reading,b);$('monitors').append(c);
 }
 const events=[];for(const m of data){if(m.state==='down'&&!m.paused)events.push({name:m.name,at:m.openedAt??now,open:true});
  for(const i of m.incidents||[])if(i.to>=now-86400000)events.push({name:m.name,at:i.to,duration:i.duration,open:false});
 }
 events.sort((a,b)=>b.at-a.at);
 if(!events.length)$('incidents').append(el('div','empty','No incidents recorded.'));
 for(const e of events.slice(0,8)){const r=el('div','incident'),middle=el('div');
  middle.append(el('div','incident-name',e.name+(e.open?' · unavailable':' · recovered')),el('div','incident-detail',e.open?'Open since '+new Date(e.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'Observed incident '+hms(e.duration)));
  r.append(el('div','incident-mark '+(e.open?'':'recovered')),middle,el('div','incident-right',new Date(e.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})));$('incidents').append(r);
 }
}
async function call(name,input={}){if(!tg?.Serverless?.call)throw Error('Open the deployed Mini App in Telegram.');return new Promise((resolve,reject)=>tg.Serverless.call(name,input,(err,result)=>err?reject(new Error(err.message||'Request failed')):resolve(result)))}
async function loadCloud(){try{const r=await call('dashboard');data=r.monitors;now=r.now;render();}catch(e){$('subtitle').textContent='Could not load live data.';flash('Live data unavailable');throw e;}}
async function pause(m){if(busy)return;busy=true;try{if(cloud){await call('pauseMonitor',{id:m.id,paused:!m.paused});await loadCloud()}else{data=data.map(x=>x.id===m.id?setPaused(x,!x.paused,now):x);render()}flash(m.paused?'Monitor resumed':'Monitor paused')}catch(e){flash(e.message||'Update failed')}finally{busy=false;render()}}
const dialog=$('addDialog');
$('openAdd').onclick=()=>{dialog.showModal();$('formError').textContent='';tg?.BackButton?.show?.()};
function close(){dialog.close();tg?.BackButton?.hide?.();}
$('closeDialog').onclick=close;dialog.addEventListener('close',()=>tg?.BackButton?.hide?.());tg?.BackButton?.onClick?.(()=>{if(dialog.open)close()});
$('addForm').addEventListener('submit',async e=>{e.preventDefault();if(busy)return;busy=true;const input=Object.fromEntries(new FormData(e.target));try{
 if(data.length>=10)throw Error('Limit: 10 monitors');
 const m=normalizeMonitor(input,'demo'+Date.now());
 if(data.some(x=>x.url===m.url))throw Error('Already monitored');
 if(cloud){await call('addMonitor',input);await loadCloud()}else{data.push(m);render()}
 e.target.reset();close();flash('Monitor added');
 }catch(err){$('formError').textContent=err.message||'Unable to add monitor'}finally{busy=false;render()}});
$('simulate').onclick=()=>{if(cloud)return;step++;now+=5*60000;
 data=data.map((m,i)=>{if(!due(m,now))return m;const state=i===3&&step%5<2?503:200;return applySample(m,{at:now,code:state,ms:80+((step*37+i*19)%120)}).monitor});render();flash('Demo check completed · no network')};
if(cloud){$('modeLabel').textContent='CLOUD';$('mode').classList.add('cloud');$('simulate').hidden=true;$('formNote').textContent='Only operator-approved public HTTPS endpoints are allowed.';$('footnote').textContent='Telegram Serverless · owner only';tg?.ready?.();loadCloud().catch(()=>{});setInterval(()=>{if(!busy&&!document.hidden)loadCloud().catch(()=>{});},30000)}else render();
