/** Pause-aware active wall clock, independent of physics back-pressure and monitor refresh.
 * All arguments use the same monotonic performance.now()/RAF time base, in milliseconds. */
export class ActiveRunClock {
  private bankedMs=0;
  private activeAt:number|null=null;
  reset(now:number,running=false):void {
    this.bankedMs=0; this.activeAt=null;
    if(running) this.start(now);
  }
  start(now:number):void {
    if(this.activeAt===null && Number.isFinite(now)) this.activeAt=now;
  }
  pause(now:number):void {
    if(this.activeAt===null || !Number.isFinite(now)) return;
    this.bankedMs+=Math.max(0,now-this.activeAt); this.activeAt=null;
  }
  seconds(now:number):number {
    const segment=this.activeAt!==null && Number.isFinite(now)? Math.max(0,now-this.activeAt):0;
    return (this.bankedMs+segment)/1000;
  }
}
