const bound=(n:number)=>Math.min(1,Math.max(0,n));
export const ease=(n:number)=>{const t=bound(n);return t*t*(3-2*t)};
export type HandProp='knife'|'rifle';
/** A reversible lift. The handoff occurs only after both bounds are below the viewport. */
export class HolsterTrack{
 target:HandProp='knife';shown:HandProp='knife';amount=0;
 get ready(){return this.target===this.shown&&this.amount<1e-7;}
 get drop(){return 3.5*ease(this.amount);}
 reset(){this.target=this.shown='knife';this.amount=0;}
 toggle(){this.target=this.target==='knife'?'rifle':'knife';return this.target;}
 step(dt:number){
  let t=Math.max(0,Math.min(.1,dt));
  if(this.shown!==this.target){const left=(1-this.amount)*.185;
   if(t<left){this.amount+=t/.185;return;}
   this.amount=1;this.shown=this.target;t-=left;
  }
  this.amount=Math.max(0,this.amount-t/.185);
 }
}
// Screen-composition keys: wrist offsets and roll, independent of world interactions.
const keys=[
 [0,0,0,0,0,0], [.13,.019,.011,-.014,-.23,-.06],
 [.51,-.35,-.044,-.080,1.58,.26], [.65,-.32,-.080,-.071,1.60,.28],
 [1,0,0,0,0,0]
];
export function cutPose(t:number){
 t=bound(t);let i=0;while(i<keys.length-2&&t>keys[i+1][0])i++;
 const a=keys[i],b=keys[i+1],u=ease((t-a[0])/(b[0]-a[0]));
 return a.slice(1).map((v,j)=>v+(b[j+1]-v)*u);
}
// Preserve the near plane. Most importantly: no projection divide by negative w.
export const rigProjection=String.raw`
vec4 rigClip(vec4 mv,mat4 projection,float fit,float aspect,float side){
 vec4 c=projection*mv;vec2 a=vec2(side*.48,-.72);
 float s=clamp(aspect/1.30,.55,1.);
 c.xy=c.xy*(fit*s)+(a*(1.-s)+vec2(a.x*(1.-1.68/aspect)*s,0.))*c.w;
 c.z=-c.w+.004*(c.w-.12);
 return c;
}`;
