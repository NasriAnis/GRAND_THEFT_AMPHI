import { clamp } from './util';
/** 100% synthesised audio: no files to download. */
class Audio {
  ctx: AudioContext | null = null; private master!: GainNode; private noise!: AudioBuffer; volume = 0.7;
  private eng?: { o: OscillatorNode; o2: OscillatorNode; g: GainNode; f: BiquadFilterNode }; private amb?: { g: GainNode; f: BiquadFilterNode }; private siren?: { o: OscillatorNode; g: GainNode }; private rg?: GainNode;
  init() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext()); this.master = c.createGain(); this.master.gain.value = this.volume; const comp = c.createDynamicsCompressor(); this.master.connect(comp).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const g = c.createGain(), f = c.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 500; const n = c.createBufferSource(); n.buffer = this.noise; n.loop = true; n.connect(f).connect(g).connect(this.master); n.start(); this.amb = { g, f };
    const o = c.createOscillator(), o2 = c.createOscillator(), eg = c.createGain(), ef = c.createBiquadFilter(); o.type = 'sawtooth'; o2.type = 'square'; ef.type = 'lowpass'; ef.frequency.value = 400; eg.gain.value = 0; o.connect(ef); o2.connect(ef); ef.connect(eg).connect(this.master); o.start(); o2.start(); this.eng = { o, o2, g: eg, f: ef };
    const so = c.createOscillator(), sg = c.createGain(); so.type = 'triangle'; sg.gain.value = 0; so.connect(sg).connect(this.master); so.start(); this.siren = { o: so, g: sg };
    this.rg = c.createGain(); this.rg.gain.value = 0; this.rg.connect(this.master); setInterval(() => this.sched(), 60);
  }
  setVolume(v: number) { this.volume = v; if (this.ctx) this.master.gain.value = v; }
  tone(f: number, d = 0.12, type: OscillatorType = 'sine', v = 0.2, to?: number, at = 0, out?: AudioNode) { const c = this.ctx; if (!c) return; const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g).connect(out || this.master); o.start(t); o.stop(t + d + 0.03); }
  hiss(d = 0.1, f = 1500, v = 0.2, q = 1, at = 0, type: BiquadFilterType = 'bandpass', out?: AudioNode) { const c = this.ctx; if (!c) return; const t = c.currentTime + at, n = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.noise; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); n.connect(b).connect(g).connect(out || this.master); n.start(t, Math.random()); n.stop(t + d + 0.02); }
  step(v = 0.1) { this.hiss(0.07, 500 + Math.random() * 500, v, 1.5); }
  ui() { this.tone(660, 0.06, 'triangle', 0.12); } ok() { this.tone(660, 0.1, 'triangle', 0.16); this.tone(990, 0.16, 'triangle', 0.16, undefined, 0.08); }
  bad() { this.tone(220, 0.25, 'sawtooth', 0.12, 110); } cash() { this.tone(1300, 0.07, 'square', 0.06); this.tone(1750, 0.2, 'square', 0.06, undefined, 0.07); }
  paper() { this.hiss(0.16, 4200, 0.16, 0.7); } write() { this.hiss(0.05, 3000 + Math.random() * 1600, 0.05, 3); } buzz() { for (let i = 0; i < 2; i++) this.tone(95, 0.32, 'square', 0.17, 92, i * 0.45); } tap() { this.tone(1800, 0.02, 'sine', 0.03); }
  hit(v = 0.4) { this.hiss(0.25, 300, clamp(v), 0.6, 0, 'lowpass'); this.tone(90, 0.2, 'sine', clamp(v) * 0.7, 40); } horn() { this.tone(415, 0.35, 'sawtooth', 0.1); this.tone(330, 0.35, 'sawtooth', 0.1); }
  alert() { this.tone(740, 0.1, 'square', 0.1); this.tone(740, 0.1, 'square', 0.1, undefined, 0.14); this.tone(1100, 0.24, 'square', 0.1, undefined, 0.28); } heart(v: number) { this.tone(62, 0.14, 'sine', 0.5 * v, 40); this.tone(56, 0.16, 'sine', 0.4 * v, 36, 0.2); }
  voice(p = 1) { let t = 0; for (let i = 0; i < 5 + Math.random() * 5; i++) { const f = (130 + Math.random() * 70) * p; this.tone(f, 0.09, 'sawtooth', 0.045, f * (0.8 + Math.random() * 0.4), t); t += 0.07 + Math.random() * 0.06; } }
  meow(v = 1) { this.tone(620, 0.16, 'sawtooth', 0.07 * v, 900); this.tone(900, 0.34, 'sawtooth', 0.07 * v, 480, 0.15); } sneeze() { this.tone(300, 0.35, 'triangle', 0.15, 700); this.hiss(0.5, 1400, 0.9, 0.5, 0.42); this.tone(420, 0.3, 'sawtooth', 0.2, 120, 0.42); }
  /** many voices at once */
  crowd(v = 1) { for (let i = 0; i < 12; i++) { const f = 150 + Math.random() * 190; this.tone(f, 0.45, 'sawtooth', 0.028 * v, f * (0.85 + Math.random() * 0.3), Math.random() * 0.16); } this.hiss(0.6, 900, 0.09 * v, 0.7); }
  ringtone() { const n = [0, 1, 4, 5, 4, 1, 0, 1, 4, 5, 7, 5, 4, 1]; n.forEach((k, i) => this.tone(587 * 2 ** (k / 12), 0.13, 'square', 0.07, undefined, i * 0.145)); } convoy() { const f = 330 + Math.random() * 180, r = Math.random() < 0.5; for (let i = 0; i < (r ? 3 : 2); i++) { this.tone(f, 0.12, 'sawtooth', 0.045, undefined, i * 0.17); this.tone(f * 1.26, 0.12, 'sawtooth', 0.035, undefined, i * 0.17); } this.hit(0.18); }
  shutter() { this.hiss(0.04, 3800, 0.35, 1); this.hiss(0.06, 2200, 0.3, 1, 0.09); }
  pan(v: number, p: number, soft = false) { const c = this.ctx; if (!c || v < 0.004) return; const n = c.createStereoPanner(); n.pan.value = clamp(p, -1, 1); n.connect(this.master); this.hiss(soft ? 0.05 : 0.08, soft ? 380 : 700 + Math.random() * 300, v, 1.4, 0, 'bandpass', n); this.tone(105, 0.06, 'sine', v * 0.9, 60, 0, n); setTimeout(() => n.disconnect(), 400); }
  shush() { this.hiss(0.5, 5200, 0.22, 0.6); } bell() { for (let i = 0; i < 14; i++) this.tone(1500, 0.07, 'square', 0.05, undefined, i * 0.075); }
  win() { [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => { this.tone(f, 0.45, 'triangle', 0.18, undefined, i * 0.13); this.tone(f / 2, 0.45, 'sawtooth', 0.05, undefined, i * 0.13); }); } lose() { [330, 311, 294, 220].forEach((f, i) => this.tone(f, 0.55, 'sawtooth', 0.1, f * 0.97, i * 0.32)); this.hit(0.7); }
  ambience(v: number, f = 500) { const t = this.ctx?.currentTime; if (t !== undefined) { this.amb!.g.gain.setTargetAtTime(v, t, 0.4); this.amb!.f.frequency.setTargetAtTime(f, t, 0.4); } }
  engine(rpm: number, on: boolean, small = false) { const t = this.ctx?.currentTime; if (t === undefined) return; const e = this.eng!, b = (small ? 70 : 38) + rpm * (small ? 190 : 110); e.o.frequency.setTargetAtTime(b, t, 0.05); e.o2.frequency.setTargetAtTime(b * 0.502, t, 0.05); e.f.frequency.setTargetAtTime(260 + rpm * 1300, t, 0.05); e.g.gain.setTargetAtTime(on ? 0.05 + rpm * 0.05 : 0, t, 0.08); }
  police(v: number) { const t = this.ctx?.currentTime; if (t === undefined) return; this.siren!.o.frequency.setTargetAtTime(Math.sin(t * 5) > 0 ? 760 : 570, t, 0.03); this.siren!.g.gain.setTargetAtTime(v * 0.07, t, 0.1); }
  // ---- radio: generative rai / chaabi / lo-fi sequencer ----
  readonly stations = ['Radio off', 'RAÏ FM 95.8', 'CHAÂBI CAMPUS', 'LO-FI RATTRAPAGE']; station = 0; private nt = 0; private st = 0; private bar = 0; private mel: number[] = [];
  radio(i: number) { this.station = i % 4; if (!this.ctx) return; this.rg!.gain.setTargetAtTime(this.station ? 0.5 : 0, this.ctx.currentTime, 0.05); this.nt = this.ctx.currentTime + 0.1; this.st = 0; this.bar = 0; }
  private sched() {
    if (!this.station || !this.ctx || this.ctx.state !== 'running') return; const s = this.station, bpm = [0, 104, 132, 76][s], six = 60 / bpm / 4, out = this.rg!, H = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16], root = [0, 220, 196, 174.6][s], N = (d: number, o = 0) => root * 2 ** ((H[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7) + o * 12) / 12);
    if (this.nt < this.ctx.currentTime) this.nt = this.ctx.currentTime + 0.05;
    while (this.nt < this.ctx.currentTime + 0.18) {
      const at = this.nt - this.ctx.currentTime, k = this.st % 16, sw = k % 2 ? (s === 3 ? six * 0.3 : 0) : 0;
      if (!k && this.bar % 2 === 0) { let d = Math.floor(Math.random() * 5); this.mel = Array.from({ length: 16 }, (_, i) => { if (Math.random() < (i % 2 ? 0.55 : 0.2)) return -99; d += Math.floor(Math.random() * 3) - 1; d = Math.max(0, Math.min(8, d)); return d; }); }
      const kick = s === 1 ? '1001001010010010' : s === 2 ? '1000001000100000' : '1000000010100000', snr = s === 1 ? '0010010000100101' : s === 2 ? '0011000100110010' : '0000100000001000';
      if (kick[k] === '1') this.tone(110, 0.16, 'sine', 0.5, 45, at + sw, out); if (snr[k] === '1') this.hiss(0.08, s === 3 ? 1800 : 2600, 0.22, 1.2, at + sw, 'bandpass', out); if (k % 2 === 0 || s < 3) this.hiss(0.03, 8000, 0.05, 1, at + sw, 'highpass', out);
      const ch = [0, 0, 3, 4][this.bar % 4]; if (k % 4 === 0 || (s === 1 && k % 4 === 3)) this.tone(N(ch, -2), six * 2, 'triangle', 0.3, undefined, at, out); if (s === 3 && !k) for (const d of [0, 2, 4]) this.tone(N(ch + d), six * 14, 'sine', 0.06, undefined, at, out);
      if (this.mel[k] > -9) { const f = N(this.mel[k], s === 3 ? 1 : 0); this.tone(f, six * 1.7, s === 1 ? 'sawtooth' : 'triangle', s === 1 ? 0.07 : 0.15, f * 1.004, at + sw, out); if (s === 2) this.tone(f * 2, six * 0.8, 'square', 0.03, undefined, at + six / 2, out); }
      this.nt += six; if (++this.st % 16 === 0) this.bar++;
    }
  }
}
export const audio = new Audio();
