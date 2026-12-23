import type * as THREE from 'three';
import type {ActivePhase,LevelData,PhaseLayer,Vec3} from '../engine/types';
export interface HazardSpec {id:string;kind:'vehicle'|'npc'|'crate'|'gate';center:Vec3;halfExtents:Vec3;layer?:PhaseLayer;hp?:number;path?:{from:Vec3;to:Vec3;period:number;offset?:number};color?:string}
export interface PuzzleSwitch {id:string;center:Vec3;radius:number;phase:ActivePhase;gateIds:string[];hint:string}
export interface GameMap {level:LevelData;difficulty:string;description:string;accent:string;pickups:Vec3[];hazards:HazardSpec[];switches:PuzzleSwitch[];decorate?:(root:THREE.Group)=>void}
