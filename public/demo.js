import { normalizeMonitor, applySample } from './core.js';
const source=[['Website','www.example.com',5],['API gateway','api.example.com/health',5],['Documentation','docs.example.com',15],['Status page','status.example.com',5]];
export function initialDemo(now=Date.now()){
 return source.map((a,i)=>{
  let m=normalizeMonitor({name:a[0],url:a[1],interval:a[2]},'demo'+i);
  for(let n=0;n<48;n++){const at=now-(48-n)*m.interval*60000;
   const bad=i===1&&(n===24||n===25||n===26)||i===3&&n>=46;
   m=applySample(m,{at,code:bad?503:200,ms:bad?45:68+((n*37+i*51)%140)}).monitor;
  }return m;
 });
}
