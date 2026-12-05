// All sound is synthesized with WebAudio. No files.
// The AudioContext is created on the first user input, never before, so the
// browser never has to block (or warn about) an autoplaying context.

type Sting = 'best' | 'ok' | 'wrong';

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private muted: boolean;
  /** Live nodes, so a reset can stop anything still ringing. */
  private live = new Set<AudioScheduledSourceNode>();

  constructor(muted: boolean) {
    this.muted = muted;
  }

  /** Call from inside a user-input handler. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(this.ctx.destination);
    const len = Math.floor(this.ctx.sampleRate * 0.5);
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.8, this.ctx.currentTime, 0.02);
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** 'none' until the first input, then the AudioContext state. */
  state(): string {
    return this.ctx?.state ?? 'none';
  }

  /** Stop and drop every voice that is still playing. */
  stopAll(): void {
    for (const n of this.live) {
      try {
        n.stop();
      } catch {
        /* already stopped */
      }
      n.disconnect();
    }
    this.live.clear();
  }

  private ready(): AudioContext | null {
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private track(node: AudioScheduledSourceNode, ...chain: AudioNode[]): void {
    this.live.add(node);
    node.addEventListener('ended', () => {
      this.live.delete(node);
      node.disconnect();
      for (const n of chain) n.disconnect();
    });
  }

  private tone(freq: number, start: number, dur: number, peak: number, type: OscillatorType = 'sine', endFreq?: number): void {
    const ctx = this.ready();
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    this.track(osc, g);
  }

  private burst(start: number, dur: number, peak: number, filterType: BiquadFilterType, f0: number, f1?: number, q = 1): void {
    const ctx = this.ready();
    if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime + start;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(f0, t);
    if (f1) filter.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
    this.track(src, filter, g);
  }

  /** Two low thumps: lub-dub. */
  heartbeat(): void {
    this.tone(62, 0, 0.16, 0.9, 'sine', 40);
    this.tone(55, 0.17, 0.14, 0.6, 'sine', 38);
  }

  /** A magnet tile hitting the board. */
  clack(): void {
    this.burst(0, 0.06, 0.7, 'bandpass', 2400, 900, 1.2);
    this.tone(190, 0, 0.09, 0.45, 'triangle', 110);
  }

  /** Marker squeak: a few short, rising, resonant noise strokes. */
  squeak(strokes = 3): void {
    for (let i = 0; i < strokes; i++) {
      const at = i * 0.13;
      this.burst(at, 0.09, 0.16, 'bandpass', 2600 + i * 300, 4200 + i * 250, 9);
    }
  }

  tick(): void {
    this.tone(880, 0, 0.06, 0.25, 'square', 860);
  }

  sting(kind: Sting): void {
    if (kind === 'best') {
      this.tone(523, 0, 0.14, 0.3, 'triangle');
      this.tone(659, 0.08, 0.14, 0.3, 'triangle');
      this.tone(784, 0.16, 0.26, 0.32, 'triangle');
    } else if (kind === 'ok') {
      this.tone(440, 0, 0.14, 0.26, 'triangle');
      this.tone(494, 0.1, 0.2, 0.26, 'triangle');
    } else {
      this.tone(220, 0, 0.18, 0.32, 'sawtooth', 180);
      this.tone(165, 0.14, 0.32, 0.3, 'sawtooth', 120);
    }
  }

  /** End-of-run fanfare. */
  result(): void {
    [392, 523, 659, 784].forEach((f, i) => this.tone(f, i * 0.09, 0.3, 0.26, 'triangle'));
  }
}
