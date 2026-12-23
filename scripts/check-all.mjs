import {spawnSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const files=readdirSync(new URL('../tests/',import.meta.url)).filter(n=>/^verify_.*\.(ts|mjs)$/.test(n)).sort();
for(const f of files){
 const r=spawnSync(process.execPath,['--import','tsx','tests/'+f],{cwd:root,stdio:'inherit',env:{...process.env,TSX_DISABLE_CACHE:'1'}});
 if(r.error)throw r.error;
 if(r.status!==0)process.exit(r.status??1);
}
console.log('PASS all '+files.length+' project regression runners');
