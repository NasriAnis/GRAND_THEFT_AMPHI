import * as THREE from 'three';
import { audio } from './audio';
import { persist, save } from './save';
import { $, html, ui } from './ui';
import { clamp, pick, rand } from './util';
import { CARS, type CarType } from './cars';
import { slip, SPEC, speed, type Vehicle } from './vehicles';
import type { World } from './world';

const SMOKE = 70, MARKS = 900, FANS = ['WAAAW! Do it again!', 'That is not parking, khouya!', 'My phone! I was not filming!', 'Bab Ezzouar Drift!', 'Who gave you the licence?!', 'The tyres are crying. I am crying.'], RANK: [number, string][] = [[300, 'NICE'], [900, 'FAHLA!'], [2000, 'TOKYO DRIFT, LINE 2'], [4500, 'KING OF BAB EZZOUAR']];
/** tyre smoke, skid marks, the drift score and the speedometer */
export class Drift {
  private smoke: THREE.InstancedMesh; private puff: { x: number; y: number; z: number; t: number; vx: number; vz: number; s: number }[] = []; private ink: THREE.Mesh; private pos: Float32Array; private n = 0; private last: [number, number][] = []; private rate = 0; private score = 0; private T = 0; private gap = 0; private cry = 0; private angle = 0;
  constructor(private w: World) {
    const tx = document.createElement('canvas'); tx.width = tx.height = 64; const c = tx.getContext('2d')!, g = c.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, '#fff'); g.addColorStop(0.5, '#fff8'); g.addColorStop(1, '#fff0'); c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    this.smoke = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(tx), transparent: true, depthWrite: false, opacity: 0.5, color: 0xeeeeea }), SMOKE); this.smoke.frustumCulled = false; this.smoke.count = 0; this.smoke.renderOrder = 3;
    const G = new THREE.BufferGeometry(); this.pos = new Float32Array(MARKS * 18); G.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); this.ink = new THREE.Mesh(G, new THREE.MeshBasicMaterial({ color: 0x0b0b0c, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -60 })); this.ink.frustumCulled = false; w.c.scene.add(this.smoke, this.ink);
  }
  private mark(i: number, x: number, z: number, wd: number) { const l = this.last[i]; this.last[i] = [x, z]; if (!l) return; const dx = x - l[0], dz = z - l[1], d = Math.hypot(dx, dz); if (d < 0.12) { this.last[i] = l; return; } if (d > 3) return; const nx = (-dz / d) * wd, nz = (dx / d) * wd, Y = 0.075, o = (this.n++ % MARKS) * 18; this.pos.set([l[0] + nx, Y, l[1] + nz, l[0] - nx, Y, l[1] - nz, x - nx, Y, z - nz, l[0] + nx, Y, l[1] + nz, x - nx, Y, z - nz, x + nx, Y, z + nz], o); (this.ink.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true; }
  bank() {
    const p = Math.round(this.score); this.score = 0; this.T = 0; if (this.w.cup.bank(p) || p < 150) return; const r = [...RANK].reverse().find(([k]) => p >= k), da = Math.min(200, Math.round(p / 150) * 10); save.money += da; const best = p > save.drift; if (best) save.drift = p; persist(); audio.ok(); ui.big(r ? r[1] : 'DRIFT', `${p} points · +${da} DA${best ? ' · your best drift' : ''}`, false, 2.2);
    const q = this.w.peds.filter((o) => ['walk', 'stand'].includes(o.st) && Math.hypot(o.x - this.w.p.x, o.z - this.w.p.z) < 28); if (p > 700 && q.length) { audio.crowd(1); if (p > 2000) audio.youyou(0.7); for (const o of q) { o.st = 'stand'; o.t = o.jig = rand(3, 6); } setTimeout(() => ui.sub('Student', pick(FANS), 3), 600); }
  }
  /** hit is how hard the car touched something this frame */
  update(dt: number, v: Vehicle | null, hit: number) {
    const cam = this.w.camera, two = !!v && v.t !== 'scooter', f = v ? speed(v) : 0, a = v ? slip(v) : 0, sp = v ? Math.hypot(v.vx, v.vz) : 0, on = two && sp > 5.5 && Math.abs(a) > 0.2 && f > 0; this.angle = on ? a : 0; const burn = two && !on && sp < 6 && v!.spin2! > 0.5;
    if (on || burn) { const s = SPEC[v!.t], c = CARS[v!.t as CarType], bx = c ? c.fo + c.wb - c.l / 2 : s.l * 0.33, hw = s.w / 2 - 0.15, fx = Math.sin(v!.yaw), fz = Math.cos(v!.yaw); for (const i of [0, 1]) { const o = i ? hw : -hw, x = v!.x - fx * bx + fz * o, z = v!.z - fz * bx - fx * o; this.mark(i, x, z, c ? c.tw * 0.42 : 0.09); if ((this.rate += dt * (13 + Math.abs(a) * 20) * Math.random() * 2) > 1) { this.rate = 0; const p = { x, y: 0.25, z, t: 0, vx: v!.vx * 0.12 + rand(-0.6, 0.6), vz: v!.vz * 0.12 + rand(-0.6, 0.6), s: rand(0.7, 1.2) }; if (this.puff.length < SMOKE) this.puff.push(p); else { this.puff.shift(); this.puff.push(p); } } } if ((this.cry -= dt) < 0) { this.cry = 0.13; audio.screech(clamp(0.35 + Math.abs(a) * 0.7), sp); } } else this.last = [];
    if (hit > 3 && this.score > 0) { if (this.score > 150) { ui.sub('', pick(['The wall ate your points.', 'Drift cancelled by concrete.', 'That was a drift. Now it is an accident.']), 3); audio.trombone(); } this.score = 0; this.T = 0; }
    if (on) { this.T += dt; this.gap = 0; this.score += sp * Math.abs(a) * 26 * dt * this.mult() * this.w.cup.bonus; } else if (this.score > 0) { this.gap += dt; if (this.gap > 0.9 || !v) this.bank(); }
    const M = new THREE.Matrix4(), Q = cam.quaternion, P = new THREE.Vector3(), Z = new THREE.Vector3(); for (let i = this.puff.length - 1; i >= 0; i--) { const p = this.puff[i]; p.t += dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y += dt * 0.55; if (p.t > 1.5) this.puff.splice(i, 1); } this.puff.forEach((p, i) => { const k = p.s * (0.5 + p.t * 1.9) * (p.t > 1 ? 1 - (p.t - 1) * 2 : 1); this.smoke.setMatrixAt(i, M.compose(P.set(p.x, p.y, p.z), Q, Z.setScalar(Math.max(0, k)))); }); this.smoke.count = this.puff.length; this.smoke.instanceMatrix.needsUpdate = true;
    html('#drift', this.score > 60 && !this.w.cup.quiet ? `<b>${Math.round(this.score)}</b><span>DRIFT x${this.mult()} · ${Math.round(Math.abs(this.angle) * 57)}°</span>` : ''); $('#spd').hidden = !v; if (v) html('#spd', `<b>${Math.round(sp * 3.6)}</b> km/h`);
  }
  private mult() { return Math.min(5, 1 + Math.floor(this.T / 1.6)); }
  clear() { this.score = 0; this.last = []; }
}
