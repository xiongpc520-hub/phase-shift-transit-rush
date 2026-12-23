// Isolated reproducible Edge rendering of the production rigs and shaders.
import {buildSync} from 'esbuild';import {createServer} from 'node:http';import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'), out=path.join(root,'artifacts','rig-v6');
await fs.mkdir(out,{recursive:true});const profile=await fs.mkdtemp(path.join(os.tmpdir(),'phase-v6-rig-'));
const js=buildSync({entryPoints:[path.join(root,'scripts','rig-proof-entry.ts')],bundle:true,platform:'browser',write:false,target:'es2022'}).outputFiles[0].contents;
let done,fail,hold;const finish=new Promise((a,b)=>{done=a;fail=b});const images=[];
const server=createServer(async(req,res)=>{try{
 const route=req.url;
 if(route==='/'){res.setHeader('content-type','text/html');res.end('<meta charset="utf-8"><style>*{margin:0}#app{position:relative;width:1280px;height:720px;overflow:hidden}</style><div id="app"></div><img style="display:none" src="/hold"><script src="/rig.js"></script>');return;}
 if(route==='/hold'){hold=res;return;}
 if(route==='/rig.js'){res.setHeader('content-type','text/javascript');res.end(js);return;}
 if(req.method!=='POST'){res.writeHead(404).end();return;}
 const pieces=[];for await(const chunk of req)pieces.push(chunk);const body=Buffer.concat(pieces);
 if(/^\/shot\/[0-9]{2}-[a-z-]+$/.test(route)){const name=route.slice(6)+'.png';await fs.writeFile(path.join(out,name),body);images.push(name);res.end('ok');return;}
 res.end('ok');if(route==='/done'){const r=JSON.parse(body.toString());r.images=images;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(r,null,2));done(r);}
 else if(route==='/bad')fail(Error(body.toString()));
 }catch(e){res.writeHead(500).end();fail(e);}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const edge=path.join(process.env['ProgramFiles(x86)'],'Microsoft','Edge','Application','msedge.exe');
const browser=spawn(edge,['--headless=new','--no-first-run','--disable-extensions','--disable-background-networking','--enable-unsafe-swiftshader','--user-data-dir='+profile,'--window-size=1310,815','--force-device-scale-factor=1','--mute-audio','--hide-scrollbars','--dump-dom','http://127.0.0.1:'+server.address().port+'/'],{windowsHide:true,stdio:'ignore'});
const timeout=setTimeout(()=>fail(Error('Timed out waiting for Edge render')),135000);try{console.log(await finish);}finally{clearTimeout(timeout);hold?.end();server.close();setTimeout(()=>browser.kill(),3000).unref();}
