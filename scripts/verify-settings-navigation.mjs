import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';import {build} from 'vite';
const root=fileURLToPath(new URL('../',import.meta.url));
const qa=path.join(root,'.desktop-qa','nav-fixture');fs.mkdirSync(qa,{recursive:true});
const out=await build({root,configFile:false,publicDir:false,logLevel:'silent',build:{write:false,rollupOptions:{input:path.join(root,'tests/settings-navigation-fixture.ts'),output:{entryFileNames:'test.js'}}}});
const js=(Array.isArray(out)?out[0]:out).output.find(x=>x.type==='chunk').code;
const server=http.createServer((req,res)=>{if(req.url==='/test.js'){res.setHeader('Content-Type','text/javascript; charset=utf-8');res.end(js);}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<html><head><meta charset=utf-8></head><body><script type=module src=/test.js></script></body></html>');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));try{
const exe=path.join(process.env['ProgramFiles(x86)']||'C:/Program Files (x86)','Microsoft','Edge','Application','msedge.exe');const profile=path.join(qa,'edge-test-profile');
const pr=spawn(exe,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+profile,'--dump-dom','--virtual-time-budget=2000','http://127.0.0.1:'+server.address().port+'/'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
let output='';pr.stdout.on('data',b=>output+=b);pr.stderr.resume();await new Promise((r,j)=>{pr.once('error',j);pr.once('exit',code=>code===0?r():j(Error('Browser exit '+code)))});
if(!output.includes('data-result="PASS"'))throw Error('Navigation fixture failed: '+output.match(/data-result="([^"]*)"/)?.[1]);
console.log('PASS real DOM: pause → settings → cancel reset → pause restores focus; race only resumes with explicit click.');
}finally{await new Promise(r=>server.close(r))}
