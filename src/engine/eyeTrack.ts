import type {Vec3} from './types';
type Sample = Vec3 & {height:number};
const pose=():Sample=>({x:0,y:0,z:0,height:0});
function set(s:Sample,p:Vec3,h:number){s.x=p.x;s.y=p.y;s.z=p.z;s.height=h;}

/**
 * Render-only translation between the last two completed simulation poses.
 * Input angles, authoritative player, ghost, physics, clock and collisions never read this track.
 * The visual timeline is <= one physics step behind the simulation and never predicts through solids.
 */
export class EyeTrack {
 private prev=pose();private curr=pose();
 constructor(feet:Vec3,eye:number){this.snap(feet,eye);}
 snap(feet:Vec3,eye:number):void{set(this.prev,feet,eye);set(this.curr,feet,eye);}
 push(feet:Vec3,eye:number):void{
  const a=this.curr,dx=feet.x-a.x,dy=feet.y-a.y,dz=feet.z-a.z;
  // Scripted relocations snap explicitly; never blend an unexpected large discontinuity either.
  if(dx*dx+dy*dy+dz*dz>4){this.snap(feet,eye);return;}
  this.curr=this.prev;this.prev=a;set(this.curr,feet,eye);
 }
 sample(alpha:number,out:Vec3):void{
  const t=Math.max(0,Math.min(1,Number.isFinite(alpha)?alpha:1)),a=this.prev,b=this.curr;
  // Immediate crouch clearance. Upward eye motion may interpolate only after standing is legal.
  const h0=Math.min(a.height,b.height),h=h0+(b.height-h0)*t;
  out.x=a.x+(b.x-a.x)*t;out.y=a.y+(b.y-a.y)*t+h;out.z=a.z+(b.z-a.z)*t;
 }
}
