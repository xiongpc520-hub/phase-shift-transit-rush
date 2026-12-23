import assert from 'node:assert/strict';
import {Box3,Vector3} from 'three';
import {CITY_MAP} from '../src/world/maps/city';
import {transitRobot,transitVehicle} from '../src/world/transitActors';
import {cinematicSet} from '../src/world/cinematicSet';
import {MAPS} from '../src/world/mapRegistry';
for(const m of MAPS){const before=JSON.stringify(m.level.colliders),s=cinematicSet(m.level);assert(s.children.length>=1&&s.children.length<=2);assert.equal(JSON.stringify(m.level.colliders),before);for(const o of s.children){const mesh=o as ReturnType<typeof transitRobot>;const p=mesh.geometry.getAttribute('position');assert(p.count>0&&p.count<100000);for(let i=0;i<p.count;i++)assert(Number.isFinite(p.getX(i))&&Number.isFinite(p.getY(i))&&Number.isFinite(p.getZ(i)));}}
const actors=CITY_MAP.hazards.filter(s=>s.kind==='npc'||s.kind==='vehicle');
for(const s of actors){const mesh=s.kind==='npc'?transitRobot(s):transitVehicle(s);mesh.updateMatrixWorld(true);const box=new Box3().setFromObject(mesh),lim=new Vector3(s.halfExtents.x,s.halfExtents.y,s.halfExtents.z);
 for(const k of ['x','y','z'] as const){assert(box.min[k]>=-lim[k]-.026 && box.max[k]<=lim[k]+.026, s.id+' '+k+' outside its collision reference: '+box.min[k]+' / '+box.max[k]);}
 assert(mesh.geometry.getAttribute('position').count>2000);mesh.geometry.dispose();mesh.material.dispose();}
console.log('PASS V6: 4 original scenic meshes preserve colliders; '+actors.length+' one-draw transit actors fit physical bounds.');
