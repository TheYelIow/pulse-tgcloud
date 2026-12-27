import http from 'node:http';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../public/',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{
  try{
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return}
    const u=new URL(req.url,'http://127.0.0.1');
    const f=u.pathname==='/'?'index.html':decodeURIComponent(u.pathname.slice(1));
    if(!['index.html','styles.css','app.js','core.js','demo.js'].includes(f)){res.writeHead(404);res.end('Not found');return;}
    let b=await fs.readFile(path.join(root,f));
    if(f==='index.html')b=Buffer.from(b.toString().replace('<script src="https://telegram.org/js/telegram-web-app.js"></script>',''));
    res.writeHead(200,{'Content-Type':types[path.extname(f)],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'"});
    res.end(req.method==='HEAD'?undefined:b);
  }catch{res.writeHead(404);res.end('Not found')}
});
server.listen(18782,'127.0.0.1',()=>console.log('Pulse local demo: http://127.0.0.1:18782'));
