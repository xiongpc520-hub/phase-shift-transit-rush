import { AUDIO_MASTER_GAIN, FOOTSTEP_DISTANCE, LAYER_AMBER, MAX_HORIZONTAL_SPEED } from '../config/constants.js';
import type { ActivePhase, GameEventType, MoveState } from '../engine/types.js';

interface ContinuousGraph {
  master: GainNode;
  atmosphere:GainNode;ambientFilter:BiquadFilterNode; drone:OscillatorNode;droneMix:GainNode;
  gate: GainNode;
  wind: GainNode;
  windFilter: BiquadFilterNode;
  scrape: GainNode;
  scrapeFilter: BiquadFilterNode;
  pan: StereoPannerNode | null;
  loop: AudioBufferSourceNode;
  noise: AudioBuffer;
}
type AudioHost = { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
type Voice = OscillatorNode | AudioBufferSourceNode;

function disconnect(node: AudioNode): void {
  try { node.disconnect(); } catch { /* The audio device may already be gone. */ }
}

export class SynthAudio {
  private ctx: AudioContext | null = null;
  private graph: ContinuousGraph | null = null;
  private voices = new Map<Voice, () => void>();
  private muted = false;
  private volume=.8; private ambiance=.55; private mapId='phase-shift/relay-01';
  private tuning(id:string):[number,number,number,number] {
    // Filter centre, tonal fundamental, air level, drone level. All synthesized locally.
    return id==='city'?[1720,73.42,.20,.09]:id==='puzzle'?[550,130.81,.09,.12]:id==='extreme'?[930,49,.24,.075]:[380,98,.13,.08];
  }
  setMap(id:string):void{this.mapId=id;const g=this.graph,c=this.ctx;if(!g||!c)return;const [hz,f,,mix]=this.tuning(id);try{
    g.ambientFilter.frequency.setTargetAtTime(hz,c.currentTime,.15);g.drone.frequency.setTargetAtTime(f,c.currentTime,.20);g.droneMix.gain.setTargetAtTime(mix,c.currentTime,.12);
  }catch{/* audio device unavailable */}}
  setVolume(v:number):void{if(!Number.isFinite(v))return;this.volume=Math.max(0,Math.min(1,v));const g=this.graph,c=this.ctx;if(g&&c&&!this.muted)g.master.gain.setTargetAtTime(AUDIO_MASTER_GAIN*this.volume,c.currentTime,.016);}
  setLevels(master:number,ambience=.55):void{this.setVolume(master);if(Number.isFinite(ambience))this.ambiance=Math.max(0,Math.min(1,ambience));}
  private disposed = false;
  private stepDistance = 0;
  private foot = 0;

  // resume() is invoked before the first await, while the click still grants user activation.
  // A rejected or unsupported AudioContext never prevents the silent game from starting.
  async unlock(): Promise<void> {
    if (this.disposed) return;
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        this.releaseGraph();
        const host = globalThis as AudioHost;
        const Ctor = host.AudioContext ?? host.webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        try {
          this.graph = this.makeGraph(this.ctx);
        } catch {
          const damaged = this.ctx;
          this.ctx = null;
          try { void damaged.close().catch(() => undefined); } catch { /* No output device. */ }
          return;
        }
      }
      if (this.ctx.state !== 'running') await this.ctx.resume();
    } catch { /* Autoplay policy, interrupted device, or a browser without audio: allow retry. */ }
  }

  private makeGraph(ctx: AudioContext): ContinuousGraph {
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : AUDIO_MASTER_GAIN*this.volume;
    master.connect(ctx.destination);
    const gate = ctx.createGain();
    gate.gain.value = 0;
    gate.connect(master);
    const wind = ctx.createGain(), scrape = ctx.createGain();
    wind.gain.value = 0;
    scrape.gain.value = 0;
    wind.connect(gate);
    const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (pan) { scrape.connect(pan); pan.connect(gate); } else { scrape.connect(gate); }

    const windFilter = ctx.createBiquadFilter(), scrapeFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 190;
    windFilter.Q.value = 0.48;
    scrapeFilter.type = 'bandpass';
    scrapeFilter.frequency.value = 1100;
    scrapeFilter.Q.value = 1.05;
    windFilter.connect(wind);
    scrapeFilter.connect(scrape);

    // Deterministically generated white/pink mixture. One shared buffer, no assets or network.
    const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 1.67), ctx.sampleRate);
    const samples = noise.getChannelData(0);
    let seed = 0x51afc7, low = 0;
    for (let i = 0; i < samples.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const white = seed / 2147483648 - 1;
      low = 0.936 * low + 0.064 * white;
      samples[i] = 0.79 * white + 0.76 * low;
    }
    const loop = ctx.createBufferSource();
    loop.buffer = noise;
    loop.loop = true;
    loop.connect(windFilter);
    loop.connect(scrapeFilter);
    loop.start();
    const atmosphere=ctx.createGain(),ambientFilter=ctx.createBiquadFilter(),drone=ctx.createOscillator(),droneMix=ctx.createGain();
    const [hz,base,,mix]=this.tuning(this.mapId);ambientFilter.type='bandpass';ambientFilter.Q.value=.7;ambientFilter.frequency.value=hz;
    drone.type='sine';drone.frequency.value=base;droneMix.gain.value=mix;atmosphere.gain.value=0;
    loop.connect(ambientFilter);ambientFilter.connect(atmosphere);drone.connect(droneMix);droneMix.connect(atmosphere);atmosphere.connect(master);drone.start();
    return { master, gate, wind, windFilter, scrape, scrapeFilter, pan, loop, noise,atmosphere,ambientFilter,drone,droneMix };
  }

  setMuted(value: boolean): void {
    this.muted = value;
    const g = this.graph, ctx = this.ctx;
    if (!g || !ctx) return;
    try {
      const t = ctx.currentTime;
      g.master.gain.cancelScheduledValues(t);
      if (value) {
        g.master.gain.setValueAtTime(0, t);
        this.quiet();
      } else {
        g.master.gain.setTargetAtTime(AUDIO_MASTER_GAIN*this.volume, t, 0.012);
      }
    } catch { /* A closed context is replaced on the next unlock. */ }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private quiet(): void {
    this.stepDistance = 0;
    const g = this.graph, ctx = this.ctx;
    if (!g || !ctx) return;
    const t = ctx.currentTime;
    // An exact zero on the bus, even when the tab stops scheduling frames immediately.
    for (const gain of [g.gate.gain, g.wind.gain, g.scrape.gain,g.atmosphere.gain]) {
      gain.cancelScheduledValues(t);
      gain.setValueAtTime(0, t);
    }
  }

  updateContinuous(speed: number, state: MoveState, dt: number): void {
    const ctx = this.ctx, g = this.graph;
    if (!ctx || !g || this.disposed) { this.stepDistance = 0; return; }
    try {
      if (dt <= 0 || !Number.isFinite(dt) || !Number.isFinite(speed) || speed < 0 || this.muted || ctx.state !== 'running') {
        this.quiet();
        return;
      }
      const t = ctx.currentTime, v = Math.min(speed / MAX_HORIZONTAL_SPEED, 1);
      const bed=this.mapId==='city'?.20:this.mapId==='puzzle'?.09:this.mapId==='extreme'?.24:.13;
      g.atmosphere.gain.setTargetAtTime(this.ambiance*bed*(1-.30*v),t,.12);
      const wall = state === 'wallrun_left' || state === 'wallrun_right';
      g.gate.gain.setTargetAtTime(1, t, 0.016);
      g.windFilter.frequency.setTargetAtTime(170 + 4200 * v ** 1.45, t, 0.10);
      g.wind.gain.setTargetAtTime((state === 'airborne' ? 0.48 : 0.32) * v ** 1.15, t, 0.09);
      g.scrapeFilter.frequency.setTargetAtTime(wall ? 900 + 1800 * v : 290 + 1050 * v, t, 0.05);
      g.scrape.gain.setTargetAtTime(wall ? 0.30 + 0.16 * v : state === 'slide' ? 0.14 + 0.32 * v : 0, t, 0.032);
      g.pan?.pan.setTargetAtTime(state === 'wallrun_left' ? -0.60 : state === 'wallrun_right' ? 0.60 : 0, t, 0.07);
      if (state === 'grounded' && speed > 0.35) {
        this.stepDistance += speed * Math.min(dt, 0.25);
        if (this.stepDistance >= FOOTSTEP_DISTANCE) {
          this.stepDistance %= FOOTSTEP_DISTANCE;
          this.foot ^= 1;
          this.tone('sine', this.foot ? 115 : 101, 44, 0.19 + 0.12 * v, 0.082);
          this.burst('lowpass', this.foot ? 1120 : 970, 300, 0.37 + 0.19 * v, 0.068);
        }
      } else {
        this.stepDistance = 0;
      }
    } catch { /* Audio failure must not interrupt physics or the clock. */ }
  }

  playEvent(event: GameEventType, phase: ActivePhase): void {
    if (!this.ctx || !this.graph || this.muted || this.disposed || this.ctx.state !== 'running') return;
    const amber = phase === LAYER_AMBER, root = amber ? 329.63 : 493.88;
    try {
      switch (event) {
        case 'jump':
          this.burst('highpass', 470, 1800, 0.35, 0.10);
          this.tone('triangle', 128, 235, 0.17, 0.12); break;
        case 'wall_attach':
          this.burst('bandpass', 2300, 680, 0.72, 0.13);
          this.tone('triangle', 155, 80, 0.19, 0.075); break;
        case 'wall_jump':
          this.burst('bandpass', 580, 1900, 0.62, 0.14);
          this.tone('triangle', 155, 315, 0.28, 0.15); break;
        case 'slide_start':
          this.burst('lowpass', 2250, 380, 0.65, 0.22); break;
        case 'phase_shift':
          this.tone(amber ? 'triangle' : 'sine', root * (amber ? 1.59 : 0.72), root, 0.34, 0.13);
          this.tone('sine', root * (amber ? 1.26 : 1.50), root * (amber ? 1.26 : 2), 0.20, 0.14, 0.048);
          this.burst('highpass', 2100, 4800, 0.15, 0.07); break;
        case 'boost':
          this.burst('bandpass', 280, 2400, 0.46, 0.32);
          [1, 1.25, 1.5].forEach((n, i) => this.tone('triangle', 156 * n, 392 * n, 0.24, 0.29, i * 0.032)); break;
        case 'collapse':
          [0, 0.034, 0.079].forEach((d, i) => {
            this.burst('bandpass', 2600 / (i + 1), 390, 0.82, 0.039, d);
            this.tone('square', 121 / (1 + i * 0.18), 66, 0.13, 0.031, d);
          }); break;
        case 'fall':
          this.tone('triangle', 205, 45, 0.28, 0.26);
          this.burst('lowpass', 1000, 90, 0.34, 0.22); break;
        case 'checkpoint':
          this.tone('sine', 523.25, 523.25, 0.32, 0.14);
          this.tone('sine', 783.99, 783.99, 0.30, 0.26, 0.085); break;
        case 'slash':
          this.burst('highpass', 2900, 1100, .35, .15);
          this.tone('triangle', 290, 105, .12, .12); break;
        case 'shoot':
          this.burst('bandpass', 2000, 280, .58, .10);
          this.tone('triangle', 310, 95, .18, .12); break;
        case 'ability':
          this.tone('sine', 420, 660, .22, .15);
          this.burst('highpass', 1800, 3500, .2, .08); break;
        case 'finish':
          [261.63, 329.63, 392, 523.25].forEach((hz, i) => {
            this.tone('triangle', hz, hz, 0.29, 0.48, i * 0.080);
            this.tone('sine', hz * 2, hz * 2, 0.105, 0.52, i * 0.080);
          }); break;
      }
    } catch { /* Browsers can lose the output device mid-event. */ }
  }

  private envelope(ctx: AudioContext, t: number, duration: number, gain: number): GainNode {
    const env = ctx.createGain();
    env.gain.value = 0;
    env.gain.setValueAtTime(0.00002, t);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain), t + Math.min(0.009, duration / 4));
    env.gain.exponentialRampToValueAtTime(0.00002, t + duration);
    env.connect(this.graph!.master);
    return env;
  }

  private trackVoice(source: Voice, children: AudioNode[]): void {
    const release = () => {
      if (!this.voices.delete(source)) return;
      source.onended = null;
      disconnect(source);
      children.forEach(disconnect);
    };
    this.voices.set(source, release);
    source.onended = release;
  }

  private tone(kind: OscillatorType, from: number, to: number, gain: number, duration: number, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.graph || this.voices.size >= 48) return;
    const t = ctx.currentTime + delay, source = ctx.createOscillator(), env = this.envelope(ctx, t, duration, gain);
    source.type = kind;
    source.frequency.setValueAtTime(from, t);
    source.frequency.exponentialRampToValueAtTime(to, t + duration);
    source.connect(env);
    this.trackVoice(source, [env]);
    source.start(t);
    source.stop(t + duration + 0.008);
  }

  private burst(kind: BiquadFilterType, from: number, to: number, gain: number, duration: number, delay = 0): void {
    const ctx = this.ctx, g = this.graph;
    if (!ctx || !g || this.voices.size >= 48) return;
    const t = ctx.currentTime + delay, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
    const env = this.envelope(ctx, t, duration, gain);
    source.buffer = g.noise;
    filter.type = kind;
    filter.Q.value = 0.78;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + duration);
    source.connect(filter); filter.connect(env);
    this.trackVoice(source, [filter, env]);
    source.start(t, (t * 0.731) % Math.max(0.01, g.noise.duration - duration - 0.02));
    source.stop(t + duration + 0.008);
  }

  private releaseGraph(): void {
    for (const [source, release] of this.voices) {
      try { source.stop(); } catch { /* A stop was already delivered. */ }
      release();
    }
    const g = this.graph;
    if (!g) return;
    try { g.loop.stop();g.drone.stop(); } catch { /* Already stopped. */ }
    [g.loop,g.drone,g.droneMix,g.ambientFilter,g.atmosphere, g.windFilter, g.scrapeFilter, g.wind, g.scrape, g.gate, g.master].forEach(disconnect);
    if (g.pan) disconnect(g.pan);
    this.graph = null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseGraph();
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== 'closed') {
      try { void ctx.close().catch(() => undefined); } catch { /* Already unavailable. */ }
    }
  }
}
