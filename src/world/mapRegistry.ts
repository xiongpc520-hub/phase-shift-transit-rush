import {wt} from './worldText';
import {LEVEL_1} from './level1';
import type {GameMap} from './mapTypes';
import {CITY_MAP} from './maps/city';
import {PUZZLE_MAP} from './maps/puzzle';
import {EXTREME_MAP} from './maps/extreme';
export const CLASSIC_MAP:GameMap={level:LEVEL_1,get difficulty(){return wt('经典');},get description(){return wt('落日轨道港 · 六个扇区，追求速度和节奏。');},accent:'#fbb456',pickups:[{x:3,y:.8,z:-14},{x:-3,y:-9.7,z:-66},{x:2,y:-9.7,z:-117},{x:-1,y:-9.7,z:-174},{x:3,y:-9.7,z:-250},{x:-5,y:-9.7,z:-402},{x:2,y:-21.9,z:-495},{x:3,y:-37.1,z:-590}],hazards:[],switches:[]};
export const MAPS:GameMap[]=[CLASSIC_MAP,CITY_MAP,PUZZLE_MAP,EXTREME_MAP];