import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,dirname,extname,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..','dist');
const type={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon'};
let last=Date.now();
async function handle(req,res){
 last=Date.now();
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return}
 try{
  const uri=new URL(req.url??'/', 'http://127.0.0.1');
  if(uri.pathname==='/__phase_shift_v6_health'){res.writeHead(200,{'Content-Type':'text/plain'});res.end('phase-shift-v6-local-browser:0.6');return}
  const name=uri.pathname==='/'?'index.html':decodeURIComponent(uri.pathname).replace(/^\/+/, '');
  const path=resolve(root,name),rel=relative(root,path);
  if(rel.startsWith('..')||isAbsolute(rel)){res.writeHead(403);res.end();return}
  if(!(await stat(path)).isFile())throw Error('not file');
  const bytes=await readFile(path);res.writeHead(200,{'Content-Type':type[extname(path)]??'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
  res.end(req.method==='HEAD'?undefined:bytes);
 }catch{res.writeHead(404);res.end('Not found')}
}
async function listen(port){const server=http.createServer((r,s)=>void handle(r,s));await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,'127.0.0.1',()=>{server.off('error',fail);ok()})});return server}
async function isGame(port){try{const r=await fetch('http://127.0.0.1:'+port+'/__phase_shift_v6_health',{signal:AbortSignal.timeout(1000)});return r.ok&&(await r.text())==='phase-shift-v6-local-browser:0.6'}catch{return false}}
function open(port){const url='http://127.0.0.1:'+port+'/';const p=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true,detached:true,stdio:'ignore'});p.unref()}
await readFile(resolve(root,'index.html'));
if(process.argv.includes('--test')){
 const server=await listen(process.argv.includes('--verify-port')?52386:0);try{const port=server.address().port;if(!await isGame(port))throw Error('V6 identity mismatch');console.log('PASS V6-only identity on '+port);const res=await fetch('http://127.0.0.1:'+port+'/');if(!res.ok)throw Error('index');const html=await res.text();if(!html.includes('Phase Shift'))throw Error('title');for(const m of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)){const r=await fetch('http://127.0.0.1:'+port+m[1]);if(!r.ok)throw Error(m[1]);console.log('PASS '+m[1])}console.log('PASS local launcher page')}finally{await new Promise(r=>server.close(r))}
}else{
 let started=false;
 for(const port of [52386]){
  if(await isGame(port)){open(port);started=true;break}
  let server;try{server=await listen(port)}catch{continue}
  open(port);started=true;
  const idle=setInterval(()=>{if(Date.now()-last>3*60*60*1000){clearInterval(idle);server.close()}},60000);idle.unref();break;
 }
 if(!started)throw Error('Phase Shift V6 port 52386 is busy; refusing to open any unrelated page');
}