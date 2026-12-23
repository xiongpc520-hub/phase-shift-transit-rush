import {setLanguage} from '../src/i18n.ts';
setLanguage('zh-CN'); // Existing expectations exercise the Chinese locale explicitly.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {NavigationHUD} from '../src/ui/navigation.ts';
import {nextCourseCheckpoint,RouteCoach} from '../src/engine/routeGuide.ts';
import {GhostRecorder,recordKey} from '../src/engine/ghost.ts';
import {CITY_MAP} from '../src/world/maps/city.ts';
import {PUZZLE_MAP} from '../src/world/maps/puzzle.ts';
import {ArcadeWorld} from '../src/world/arcade.ts';
import {createPlayer} from '../src/engine/controller.ts';
const memory=new Map();
Object.defineProperty(globalThis,'localStorage',{value:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)},configurable:true});
const C=CITY_MAP.level, cities=C.checkpoints, empty=new Set();
assert.equal(nextCourseCheckpoint(C,C.spawn,empty)?.id,cities[0].id);
const past={...cities[0].center,z:cities[0].center.z-2};
assert.equal(nextCourseCheckpoint(C,past,new Set([cities[0].id]))?.id,cities[1].id);
assert.equal(nextCourseCheckpoint(C,past,empty)?.id,cities[1].id,'a skipped optional marker cannot send a runner back');
function bearing(map,p,flags,status){
 // Real navigation update and game map; only DOM/canvas output is replaced.
 const nav=Object.create(NavigationHUD.prototype),res={};
 Object.assign(nav,{root:{dataset:{},style:{setProperty(){}}},map,slot:null,fields:new Map([['bearing',{style:{}}]]),last:-Infinity,lesson:{hidden:false},coach:new RouteCoach()});
 nav.setProgress(flags,false);nav.put=(key,text)=>res[key]=text;nav.draw=()=>{};
 nav.update({feetPos:p,activePhase:2},0,{held:null,total:0,solved:0,...status},'knife',true,[]);
 return res;
}
const atFinish={...C.goal.center,z:C.goal.center.z+1};
let hud=bearing(CITY_MAP,atFinish,new Set(cities.map(c=>c.id)),{});
assert.equal(hud.hint,'前往终点门');assert.equal(hud.bearing,'1 m · 北');
assert.equal(bearing(CITY_MAP,atFinish,empty,{}).hint,'前往终点门');
const puzzle=PUZZLE_MAP.level,node=PUZZLE_MAP.switches[2];
assert.equal(bearing(PUZZLE_MAP,puzzle.spawn,empty,{total:5,solved:2,nextSwitch:node}).hint,node.hint);
assert.equal(bearing(PUZZLE_MAP,puzzle.spawn,empty,{total:5,solved:5,nextSwitch:null}).hint,'前往终点门');
console.log('PASS navigation: first, activated, bypassed, last, actual 1m NORTH exit; puzzle switch and exit');

const old='phase-shift:course-01:pb:v1';memory.set(old,'opaque pre-V5 PB');
const makeFrame=(time,z)=>({time,pos:{x:0,y:1,z},yaw:0,pitch:0,phase:2,height:1.8,speed:12});
const trial=(rec,t,a=1)=>{rec.reset();rec.record(makeFrame(0,0));rec.record(makeFrame(t,-10));return rec.saveIfBest(t,[{sector:1,time:a},{sector:2,time:t-a}]);};
const fk=recordKey(C.id,'standard'),pk=recordKey(C.id,'practice');
assert.notEqual(fk,pk);assert.notEqual(fk,recordKey(puzzle.id,'standard'));
const pr=new GhostRecorder(pk),st=new GhostRecorder(fk);
assert(trial(pr,7));assert.equal(new GhostRecorder(fk).bestTime,null);
assert(trial(st,12,3));assert(!trial(st,16,4));assert.equal(new GhostRecorder(pk).bestTime,7);
assert.deepEqual(new GhostRecorder(fk).bestSplits,[{sector:1,time:3},{sector:2,time:9}]);
assert.equal(new GhostRecorder(fk).sampleBest(12).pos.z,-10);assert.equal(new GhostRecorder(pk).sampleBest(12),null);
assert.equal(memory.get(old),'opaque pre-V5 PB');
console.log('PASS classified PB, map & ghost isolation, previous splits, slower run rejection, legacy byte preservation');

const realRandom=Math.random;
const points=Array.from({length:6},(_,i)=>({x:i*4,y:.9,z:0}));
const map={...CITY_MAP,hazards:[],switches:[],pickups:points},dt=1/120;
function draw(standard,random){
 Math.random=()=>random;
 const a=new ArcadeWorld(new THREE.Scene(),map);try{
 a.reset(standard);const p=createPlayer({x:0,y:0,z:0},2),seq=[];
 for(const point of points){p.feetPos={...point,y:0};a.tick(dt,p);seq.push(a.status.held);a.respawn();}
 if(standard){p.feetPos={...points.at(-1),y:0};for(let i=0;i<1799;i++)a.tick(dt,p);assert.equal(a.status.held,null);for(let i=0;i<3;i++)a.tick(dt,p);assert.equal(a.status.held,seq.at(-1));}
 return seq;}finally{a.dispose();}
}
try{const s=draw(true,.001);assert.deepEqual(s,draw(true,.999));assert.equal(new Set(s).size,6);
 assert.notDeepEqual(draw(false,.001),draw(false,.999));}finally{Math.random=realRandom;}
console.log('PASS fixed six skills, fixed 15s refill in standard and retained random practice');

const coach=new RouteCoach();assert.match(coach.read(C.id,0,2,false,0).title,/W A S D/);coach.mark('move');
assert.match(coach.read(C.id,3,2,false,0).title,/Shift/);coach.mark('sprint');
assert.match(coach.read(C.id,58,2,false,0).title,/低门/);coach.failed('fall',100);
assert.match(coach.read(C.id,3,2,false,101).body,/检查点/);assert.match(coach.read(C.id,3,2,true,101).body,/标准计时/);
coach.toggle();assert.equal(coach.read(C.id,0,2,false,0),null);
assert.equal(new RouteCoach().read(C.id,0,2,false,0),null,'skip persists');coach.toggle();
assert.match(new RouteCoach().read(C.id,0,2,false,0).title,/W A S D/);
coach.mark('move');coach.mark('sprint');assert.match(coach.read('classic',90,2,false,0).title,/右键切靛蓝/);
assert.match(coach.read('puzzle',10,2,false,0).body,/下一机关/);
console.log('PASS contextual first-run lessons, two death policies, persisted skip/re-enable');
