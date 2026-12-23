import assert from 'node:assert/strict';
import * as THREE from 'three';
import {lang,setLanguage} from '../src/i18n.ts';
import {MAPS} from '../src/world/mapRegistry.ts';
import {ArcadeWorld,SKILLS,disposeGroup} from '../src/world/arcade.ts';
import {RouteCoach} from '../src/engine/routeGuide.ts';
import {createPlayer} from '../src/engine/controller.ts';
import {SceneBuilder} from '../src/world/sceneBuilder.ts';
const han=/[\u3400-\u9fff]/;
assert.equal(lang(),'en','clean profile defaults to English');
let words=[];let canvases=0;
globalThis.document={documentElement:{lang:'en'},title:'',createElement(tag){
 assert.equal(tag,'canvas');canvases++;
 const ctx=new Proxy({fillText(t){words.push(t);},createLinearGradient(){return {addColorStop(){}};},measureText(t){return {width:t.length*8};}},
 {get:(t,k)=>k in t?t[k]:()=>{}});
 return {width:1,height:1,getContext(){return ctx;}};
}};
const geoFingerprint=()=>JSON.stringify(MAPS.map(m=>[m.level.id,m.level.colliders,m.level.checkpoints,m.level.boostPads,m.level.goal,m.switches.map(({id,center,phase,gateIds})=>({id,center,phase,gateIds}))]));
const base=geoFingerprint(),coach=new RouteCoach();
function descriptions(){return [...Object.values(SKILLS).flatMap(s=>[s.name,s.desc]),...MAPS.flatMap(m=>[m.level.name,m.description,m.difficulty,...m.level.sectors.map(s=>s.name),...m.switches.map(n=>n.hint)]),coach.read('city',0,2,false,0).body];}
for(const level of MAPS){
 assert.equal(lang(),'en');const scene=new THREE.Scene(),builder=new SceneBuilder(scene,level.level),decor=new THREE.Group();
 scene.add(decor);level.decorate?.(decor);const arcade=new ArcadeWorld(scene,level);
 const labelTest={city:['Low gate: hold Ctrl / C','低门：按住 Ctrl / C'],puzzle:['Jump from indigo; shift to amber in midair','蓝台起跳，空中切金'],extreme:['Magnetic Ascent','磁壁升轨'],
 'phase-shift/relay-01':['Launch Ramp','起跑滑道']}[level.level.id];
 const count=canvases,nodeIds=[];scene.traverse(o=>nodeIds.push(o.uuid));assert(words.includes(labelTest[0]),labelTest[0]);
 assert(!words.some(s=>han.test(s)),'English canvas leaked non-localized text: '+words.filter(s=>han.test(s)).join('; '));
 assert(!descriptions().some(s=>han.test(s)));
 const p=createPlayer(level.level.spawn,level.level.spawnPhase);arcade.use(p,0);
 assert.match(arcade.status.message,/No item/);
 words=[];setLanguage('zh-CN');assert(words.includes(labelTest[1]),labelTest[1]);
 assert(descriptions().every(s=>han.test(s)));assert.match(arcade.status.message,/没有道具/);
 const n=arcade.status.solved;words=[];setLanguage('en');assert(words.includes(labelTest[0]));
 assert(!words.some(s=>han.test(s)));assert.equal(arcade.status.solved,n);assert.match(arcade.status.message,/No item/);
 assert.equal(count,canvases,'changing language must repaint existing textures, not make new canvases');
 const after=[];scene.traverse(o=>after.push(o.uuid));assert.deepEqual(after,nodeIds);
 assert.equal(base,geoFingerprint());arcade.dispose();disposeGroup(decor);builder.dispose();
 words=[];setLanguage('zh-CN');setLanguage('en');assert.equal(words.length,0,'retired signs must unsubscribe');
 console.log('PASS',level.level.id,'existing world signs updated EN → 中文 → EN without changing objects, triggers or graphics geometry');
}
