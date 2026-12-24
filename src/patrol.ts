import * as THREE from 'three';
import { AGENT } from './gates';
import { poses } from './crowd';
import { RideDrone } from './drone';
import { sample } from './mates';
import { MAX, net, type Mate, type State } from './net';
import { angDiff, clamp, damp, lerp } from './util';
import type { Vehicle } from './vehicles';
import type { World } from './world';

const FAR = 150, r2 = (n: number) => Math.round(n * 100) / 100, UP = new THREE.Vector3(0, 1, 0);
interface One { who: number; car: boolean; at: number; buf: { t: number; p: number[] }[]; st: number; slot: number; v: Vehicle | null; x: number; z: number; yaw: number; sp: number; ph: number }
interface Sky { d: RideDrone; beam: THREE.Mesh; at: number; buf: { t: number; p: number[] }[]; lit: boolean }

/** The security that chases your friends. Their game decides everything and sends it, here it is only drawn: these agents never chase you. */
export class Patrol {
  /** how loud their sirens are here */ siren = 0; /** bodies in use */ n = 0;
  private ids = new WeakMap<object, number>(); private last = 0; private all = new Map<string, One>(); private skies = new Map<number, Sky>(); private stars = new Map<number, number>(); private t = 0;
  constructor(private w: World) {}
  private id(o: object) { let i = this.ids.get(o); if (!i) { i = this.last = (this.last % 9000) + 1; this.ids.set(o, i); } return i; }
  /** what my friends must see of my own chase */
  share(s: State) { const w = this.w, d = w.police.drone; if (!w.stars) return; s.h = { n: w.stars, m: w.cops.slice(0, 14).map((q) => [this.id(q), r2(q.x), r2(q.z), r2(q.yaw), q.stun > 0 ? 2 : q.dive ? 1 : 0]), v: w.police.cars.slice(0, 4).map(({ v }) => [this.id(v), r2(v.x), r2(v.z), r2(v.yaw)]) }; if (d) s.h.d = [r2(d.x), r2(d.y), r2(d.z), r2(w.police.face), w.police.lit ? 1 : 0]; }
  private body() { const w = this.w; let s = w.crowd.add(AGENT()); if (s < 0) { w.dropPed(); s = w.crowd.add(AGENT()); } return s; }
  private away(o: One) { this.w.crowd.remove(o.slot); o.slot = -1; if (o.v) this.w.fleet.remove(o.v); o.v = null; }
  private read(m: Mate) {
    const h = m.s!.h!, put = (car: boolean, r: number[]) => { const k = `${m.id}${car ? 'v' : 'm'}${r[0]}`; let o = this.all.get(k); if (!o) { o = { who: m.id, car, at: 0, buf: [], st: 0, slot: -1, v: null, x: r[1], z: r[2], yaw: r[3], sp: 0, ph: 0 }; this.all.set(k, o); } if (o.at === m.at) return; o.at = m.at; o.st = r[4] || 0; o.buf.push({ t: m.at, p: [r[1], 0, r[2], r[3]] }); if (o.buf.length > 12) o.buf.shift(); };
    for (const r of h.m) put(false, r); for (const r of h.v) put(true, r);
  }
  update(dt: number, act: boolean) {
    const w = this.w, c = w.camera.position; this.t += dt; this.n = 0; let near = 99;
    for (const m of net.mates.values()) { const h = this.of(m), n = h?.n || 0, o = this.stars.get(m.id) || 0; if (n && !o) w.mates.log(`Security is chasing <b style="color:${net.hue(m.id)}">${m.name}</b>`); this.stars.set(m.id, n); if (h) this.read(m); }
    for (const [k, o] of this.all) {
      const m = net.mates.get(o.who), h = m && this.of(m); if (!m || !h || o.at !== m.at) { this.away(o); this.all.delete(k); continue; }
      const [x, , z, yaw] = sample(o.buf)!, dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), jump = d > 12, turn = angDiff(o.yaw, yaw); o.x = x; o.z = z; o.yaw = yaw; const far = Math.hypot(x - c.x, z - c.z); if (far > FAR) { this.away(o); continue; }
      if (o.car) { near = Math.min(near, far); if (!o.v) { o.v = w.fleet.add('police', x, z, yaw, 0xf4f4f0, false); o.v.net = MAX + 1; } const v = o.v, k2 = damp(10, dt); v.x = x; v.z = z; v.yaw = yaw; v.vx = jump ? 0 : lerp(v.vx, dx / dt, k2); v.vz = jump ? 0 : lerp(v.vz, dz / dt, k2); v.steer = lerp(v.steer, clamp((-turn / dt) * 0.5, -1, 1), k2); continue; }
      if (o.slot < 0 && (o.slot = this.body()) < 0) continue; this.n++; o.sp = lerp(o.sp, jump ? 0 : d / dt, damp(10, dt)); o.ph += o.sp * dt * 1.45;
      if (o.st === 2) { w.crowd.set(o.slot, x, 0, z, yaw, poses.down()); continue; } if (o.st === 1) { const a = poses.air(); a.pitch = 0.9; a.la = a.ra = [2.9, 0.15, 0.1]; w.crowd.set(o.slot, x, 0.3, z, yaw, a); continue; }
      const p = m.s!.p, run = o.sp > 0.6, a = run ? poses.walk(o.ph, 0.9) : poses.idle(this.t + o.slot); if (run && p && Math.hypot(p[0] - x, p[2] - z) < 7) a.ra = [1.7, 0.1, 0.2]; w.crowd.set(o.slot, x, 0, z, yaw, a);
    }
    for (const id of new Set([...this.skies.keys(), ...net.mates.keys()])) { const m = net.mates.get(id), d = m && this.of(m)?.d; let q = this.skies.get(id); if (!m || !d) { if (q) q.d.g.visible = q.beam.visible = false, q.buf.length = 0; if (!m) { if (q) { q.d.g.removeFromParent(); q.beam.removeFromParent(); } this.skies.delete(id); this.stars.delete(id); } continue; }
      if (!q) { const beam = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 28, 1, true).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide })); beam.frustumCulled = false; q = { d: new RideDrone(0x1f4f9c), beam, at: 0, buf: [], lit: false }; w.c.scene.add(q.d.g, beam); this.skies.set(id, q); }
      if (q.at !== m.at) { q.at = m.at; q.lit = !!d[4]; q.buf.push({ t: m.at, p: d.slice(0, 4) }); if (q.buf.length > 12) q.buf.shift(); } const [x, y, z, yaw] = sample(q.buf)!; q.d.g.visible = q.beam.visible = true; q.d.move(x, y, z, yaw, 0.15, dt); near = Math.min(near, Math.hypot(x - c.x, z - c.z) + 15);
      const p = m.s!.p, B = q.beam, to = new THREE.Vector3(q.lit && p ? x - p[0] : 0, y, q.lit && p ? z - p[2] : 0), l = to.length(); B.position.set(x, y, z); B.scale.set(q.lit ? 3.5 : 4.5, l, q.lit ? 3.5 : 4.5); B.quaternion.setFromUnitVectors(UP, to.divideScalar(l || 1)); (B.material as THREE.MeshBasicMaterial).color.set(q.lit ? (Math.sin(this.t * 9) > 0 ? 0xff5a4a : 0x6aa0ff) : 0xfff2b0); }
    this.siren = act && near < 99 ? clamp(1.1 - near / 90) : 0;
  }
  /** the chase of a friend, when there is one to see */
  private of(m: Mate) { return !this.w.cup.on && m.s?.m === 0 ? m.s.h : undefined; }
  dots() { return [...this.all.values(), ...[...this.skies.values()].filter((q) => q.d.g.visible).map((q) => q.d.g.position)]; }
}
