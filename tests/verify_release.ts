import assert from 'node:assert/strict';
import {ActiveRunClock} from '../src/engine/runClock';
import {loadSettings,saveSettings,DEFAULT_SETTINGS,applyQualityPreset} from '../src/engine/settings';
const near=(actual:number,expected:number)=>assert.ok(Math.abs(actual-expected)<1e-7,actual+' vs '+expected);
for(const fps of [10,15,30,60,144,240]){
 const clock=new ActiveRunClock();clock.reset(0,true);
 for(let f=1;f<=fps*3;f++)near(clock.seconds(1000*f/fps),f/fps);
 clock.pause(3000);clock.pause(8000);near(clock.seconds(9000),3);
 clock.start(10000);clock.start(11000);near(clock.seconds(12000),5);
 clock.reset(20000);near(clock.seconds(21000),0);
 clock.start(25000);clock.pause(25025);near(clock.seconds(30000),.025);
}
const mem = new Map<string,string>();
const storage={getItem:(k:string)=>mem.get(k)??null,setItem:(k:string,v:string)=>{mem.set(k,v)}};
const initial=loadSettings(storage);
assert.deepEqual(initial,DEFAULT_SETTINGS);assert.equal(initial.renderScale,1);assert.equal(initial.antiAlias,'fxaa');for(const preset of ['performance','balanced','high'] as const){const v=applyQualityPreset(initial,preset);assert.deepEqual(saveSettings(v,storage),v)}
const custom={...initial,muted:true,strictMode:true,cameraMotion:false,volume:.12,sensitivity:2.15};
saveSettings(custom,storage);assert.deepEqual(loadSettings(storage),custom);
const [key]=mem.keys();mem.set(key,JSON.stringify({...initial,quality:'high',antiAlias:'msaa',postFx:true,volume:.35}));assert.deepEqual(loadSettings(storage),{...initial,volume:.35});assert.equal(saveSettings({...initial,quality:'custom',antiAlias:'msaa',postFx:false},storage).antiAlias,'msaa'); mem.set(key,'{broken');assert.deepEqual(loadSettings(storage),initial);
mem.set(key,'{"muted":"on","volume":200,"sensitivity":-1,"bogus":true}');
assert.deepEqual(loadSettings(storage),{...initial,volume:1,sensitivity:.25});
const blocked={getItem:()=>{throw Error('locked')},setItem:()=>{throw Error('quota')}};
assert.deepEqual(loadSettings(blocked),initial);assert.deepEqual(saveSettings(custom,blocked),custom);
console.log('PASS wall clock 10/15/30/60/144/240 Hz, pause/resume/stall/reset; settings save/load, range/corrupt/quota recovery');
