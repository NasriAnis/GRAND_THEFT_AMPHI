import * as THREE from 'three';
import { audio } from './audio';
import { poses } from './crowd';
import { RideDrone } from './drone';
import { AGENT } from './gates';
import { isTouch } from './input';
import { persist, save } from './save';
import { key, ui } from './ui';
import { angDiff, clamp, damp, lerp, pick, rand } from './util';
import { SPEC, speed, drive, type Vehicle } from './vehicles';
import type { Cop, World } from './world';

/** what each star brings. you sprint at 9, but not for long */
interface Level { men: number; /** speed when they see you, and when they only follow the radio */ v: number; walk: number; /** seconds in their hands before it is over */ grab: number; /** seconds out of sight to lose the first star */ lose: number; cars: number; gas: number; eyes: number; /** how long a push stops them */ stun: number; /** how well they guess where you are going */ lead: number; /** seconds between two calls that give your position away */ radio: number }
const LEVELS: Level[] = [
  { men: 2, v: 6.4, walk: 5, grab: 1.3, lose: 9, cars: 0, gas: 0, eyes: 45, stun: 2.6, lead: 0, radio: 1e9 },
  { men: 3, v: 6.7, walk: 5.3, grab: 1.2, lose: 9.5, cars: 0, gas: 0, eyes: 46, stun: 2.4, lead: 0.2, radio: 1e9 },
  { men: 5, v: 7.1, walk: 5.8, grab: 1.05, lose: 10.5, cars: 1, gas: 0.85, eyes: 50, stun: 2.1, lead: 0.5, radio: 1e9 },
  { men: 7, v: 7.6, walk: 6.4, grab: 0.95, lose: 12, cars: 2, gas: 1, eyes: 55, stun: 1.7, lead: 0.75, radio: 8 },
  { men: 9, v: 8.3, walk: 7.3, grab: 0.8, lose: 14, cars: 3, gas: 1.1, eyes: 62, stun: 1.2, lead: 1, radio: 5 },
];
const TIRED = ['Go… without… me…', 'I smoke too much for this.', 'He runs like it is mhadjeb day.'], LOST = ['Where did he go?', 'Check behind the buvette!', 'He was here! I swear on my cap!', 'Spread out! Look everywhere!'], CALL = ['A student saw you. He sold you for a coffee.', 'Radio: “Yellow shirt, black bag, no shame!”', 'The man of the buvette points at you.'];
interface Car { v: Vehicle; path: number[]; pt: number; back: number; still: number; full: number }

/** the chase: agents who cut you off, cars that bring more agents, and a drone at five stars */
export class Police {
  cars: Car[] = []; private last = { x: 0, z: 0 }; private vx = 0; private vz = 0; private px = 0; private pz = 0; private wait = 0; private call = 0; private top = 0; private said = 0; private t = 0;
  private sky = new RideDrone(0x1f4f9c); private beam = new THREE.Group(); private up = false; private sa = 0; private sv = 0;
  constructor(private w: World) {
    const m = (o: number) => new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide }), cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 28, 1, true).translate(0, -0.5, 0), m(0.1)), disc = new THREE.Mesh(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), m(0.28)); cone.name = 'cone'; disc.position.y = -0.985; this.beam.add(cone, disc);
    this.sky.g.visible = this.beam.visible = false; w.c.scene.add(this.sky.g, this.beam);
  }
  get L() { return LEVELS[clamp(this.w.stars, 1, 5) - 1]; }
  /** the searchlight is on you */ lit = false; get face() { return this.sa; }
  get drone() { return this.up ? this.sky.g.position : null; }
  /** where they think you are, once they lost you */
  get zone(): [number, number, number] | null { return this.w.stars && this.w.seen > 1 ? [this.last.x, this.last.z, 12 + this.w.seen * 2.5] : null; }
  /** one more star */
  raise(n: number) {
    this.top = Math.max(this.top, n); const p = this.w.p; this.last = { x: p.x, z: p.z }; this.wait = 0;
    if (n === 3) ui.help(isTouch ? 'Three stars. They have a car, and they dive at you: tap <b>Jump</b> to dodge.' : `Three stars. They have a car, and they dive at you: ${key('Space')} to dodge.`, 7); else if (n === 4) ui.help('Four stars. They cut you off, and people tell them where you are.', 6);
    else if (n === 5) { ui.big('FIVE STARS', 'All the agents of Bab Ezzouar. And a drone.', true, 3); ui.help('The drone cannot see you under a roof. Your legs will not be enough: find a car.', 9); audio.airhorn(); }
  }
  clear() { for (const c of this.cars) this.w.fleet.remove(c.v); this.cars = []; this.top = 0; this.up = false; this.sky.g.visible = this.beam.visible = false; audio.police(0); }
  /** the player took this one */
  lose(v: Vehicle) { this.cars = this.cars.filter((c) => c.v !== v); }
  private sees(x: number, z: number, r: number) { const p = this.w.p; return Math.hypot(x - p.x, z - p.z) < r && this.w.c.solid.ray(x, z, p.x, p.z, 1.6) >= 1; }
  /** you never see an agent appear: behind a wall, or behind your back */
  private hidden(x: number, z: number) { const c = this.w.camera.position, a = Math.atan2(x - c.x, z - c.z); return Math.abs(angDiff(this.w.cam.yaw, a)) > 1.05 || this.w.c.solid.ray(c.x, c.z, x, z, 2) < 1; }
  private add(x: number, z: number) { const w = this.w; let s = w.crowd.add(AGENT()); if (s < 0) { w.dropPed(); s = w.crowd.add(AGENT()); } if (s >= 0) w.cops.push({ s, x, z, yaw: Math.atan2(w.p.x - x, w.p.z - z), ph: 0, path: [], pt: 0, stun: 0 }); }
  private spawn() {
    const w = this.w, p = w.p, G = w.c.walk, known = w.seen < 1, o = known || w.stars > 3 ? p : this.last, v = Math.hypot(this.vx, this.vz), l = G.within(o.x, o.z, 26, 58); let b = -1, bs = -1e9;
    for (let i = 0; i < 14 && l.length; i++) { const n = pick(l), x = G.x[n], z = G.z[n]; if (Math.hypot(x - p.x, z - p.z) < 22 + w.stars * 3 || !this.hidden(x, z)) continue; const ahead = v > 2 ? ((x - p.x) * this.vx + (z - p.z) * this.vz) / v / Math.hypot(x - p.x, z - p.z) : 0, k = ahead * this.L.lead + rand(0.5); if (k > bs) { bs = k; b = n; } } if (b >= 0) this.add(G.x[b], G.z[b]);
  }

  update(dt: number, act: boolean) {
    const w = this.w, p = w.p; this.t += dt; const sx = (p.x - this.px) / Math.max(dt, 0.001), sz = (p.z - this.pz) / Math.max(dt, 0.001); this.px = p.x; this.pz = p.z; if (Math.hypot(sx, sz) < 60) { this.vx = lerp(this.vx, sx, damp(5, dt)); this.vz = lerp(this.vz, sz, damp(5, dt)); } else this.vx = this.vz = 0;
    if (!w.stars) { audio.police(w.patrol.siren); return; } const L = this.L; this.wait -= dt; if (act && this.wait < 0 && w.cops.length < L.men) { this.wait = w.stars > 3 ? rand(0.5, 1.1) : rand(1, 2); this.spawn(); }
    let vis = false, grab = false; const lost = w.seen > 1, m0 = w.cops.length;
    if (act && this.fly(dt)) vis = true;
    for (let i = m0 - 1; i >= 0; i--) { const r = this.man(w.cops[i], i, dt, act, lost); if (r & 1) vis = true; if (r & 2) grab = true; }
    for (let i = w.cops.length - 1; i >= 0; i--) if (Math.hypot(w.cops[i].x - p.x, w.cops[i].z - p.z) > 110) { w.crowd.remove(w.cops[i].s); w.cops.splice(i, 1); }
    if (act) { this.wheels(dt); for (let i = this.cars.length - 1; i >= 0; i--) { const r = this.car(this.cars[i], dt, lost); if (r & 1) vis = true; if (r & 2) grab = true; if (r & 4) { w.fleet.remove(this.cars[i].v); this.cars.splice(i, 1); } } }
    const near = Math.min(99, ...this.cars.map((c) => Math.hypot(c.v.x - p.x, c.v.z - p.z)), this.up ? Math.hypot(this.sky.g.position.x - p.x, this.sky.g.position.z - p.z) + 15 : 99); audio.police(this.cars.length || this.up ? Math.max(w.patrol.siren, clamp(1.3 - near / 90)) : w.patrol.siren);
    if (!act) return;
    if (grab) { w.hold += dt; ui.prompt(`Security is grabbing you! ${w.car ? 'DRIVE!' : 'Run or push!'}`); if (w.hold > L.grab * (w.car ? 1.7 : 1)) { w.busted(); return; } } else w.hold = Math.max(0, w.hold - dt * 1.5);
    if (vis) { w.seen = 0; this.last = { x: p.x, z: p.z }; this.call = L.radio; return; }
    const o = w.seen; w.seen += dt; if (o < 1.5 && w.seen >= 1.5 && this.said < this.t) { this.said = this.t + 9; audio.voice(0.7); ui.sub('Agent', pick(LOST)); }
    if ((this.call -= dt) < 0) { this.call = L.radio; this.last = { x: p.x + rand(-9, 9), z: p.z + rand(-9, 9) }; for (const q of w.cops) q.pt = 0; if (Math.random() < 0.5) ui.sub('', pick(CALL)); }
    if (w.seen > L.lose) { w.stars--; w.seen = this.L.lose - 5; if (!w.stars) this.free(); }
  }
  private free() { const w = this.w, n = this.top; w.calm(); save.escaped++; save.respect += n > 1 ? n * 3 : 3; persist(); audio.ok(); if (n > 4) { audio.win(); ui.big('LEGEND', 'You escaped five stars. They will tell this story for years.', false, 4); } else ui.sub('', 'You lost them. Act normal.'); }

  // ---------- on foot. returns 1: sees you, 2: holds you ----------
  private man(q: Cop, i: number, dt: number, act: boolean, lost: boolean): number {
    const w = this.w, p = w.p, L = this.L, d = Math.hypot(q.x - p.x, q.z - p.z); if (q.stun > 0) { q.stun -= dt; q.dive = 0; w.crowd.set(q.s, q.x, 0, q.z, q.yaw, poses.down()); return 0; }
    const los = this.sees(q.x, q.z, L.eyes); if (!act) { w.crowd.set(q.s, q.x, 0, q.z, q.yaw, poses.idle(this.t + i)); return los ? 1 : 0; }
    if (q.late) q.late = Math.max(0, q.late - dt); if (q.wind && w.stars < 4 && (q.wind = Math.max(0, q.wind - dt)) === 0 && d < 40 && Math.random() < 0.5) ui.sub('Agent', pick(TIRED));
    // the dive: jump or turn, and he eats the grass
    q.rest = Math.max(0, (q.rest || 0) - dt); if (q.dive) {
      q.dive -= dt; [q.x, q.z] = w.c.solid.push(q.x + Math.sin(q.yaw) * 12.5 * dt, q.z + Math.cos(q.yaw) * 12.5 * dt, 0.35); const a = poses.air(); a.pitch = 0.9; a.la = a.ra = [2.9, 0.15, 0.1]; w.crowd.set(q.s, q.x, Math.sin(clamp(q.dive / 0.42) * Math.PI) * 0.35, q.z, q.yaw, a);
      if (Math.hypot(q.x - p.x, q.z - p.z) < 0.95 && p.y < 0.35 && !w.car && p.fall <= 0) { q.dive = 0; q.rest = 3; if (w.stars > 4) w.hurt(5, Math.sin(q.yaw), Math.cos(q.yaw)); else { audio.hit(0.4); p.v *= 0.3; p.st = Math.max(0, p.st - 25); w.hold += L.grab * 0.4; } ui.sub('Agent', pick(['GOT YOU!', 'Come here, you!', 'Rugby! Two years! In 1998!'])); return 3; }
      if (q.dive <= 0) { q.dive = 0; q.stun = 1.1; q.rest = 4; } return los ? 1 : 0;
    }
    if (w.stars > 2 && los && !q.late && !q.rest && !w.car && !p.air && p.y < 0.5 && p.fall <= 0 && d > 1.7 && d < 3.7 && Math.abs(angDiff(q.yaw, Math.atan2(p.x - q.x, p.z - q.z))) < 0.4 && Math.random() < dt * (w.stars - 1)) { q.dive = 0.42; q.yaw = Math.atan2(p.x + this.vx * 0.22 - q.x, p.z + this.vz * 0.22 - q.z); audio.voice(0.6); }
    // where to: you, the place you are running to, or the last place somebody saw you
    let tx = p.x, tz = p.z; q.force = Math.max(0, (q.force || 0) - dt);
    if (!lost && L.lead && d > 5) { const k = Math.min(2.4, d / L.v) * L.lead * (i % 3 ? 1 : 0.35), s = i % 3 === 1 ? 1 : i % 3 === 2 ? -1 : 0, side = Math.min(5, d * 0.22) * s, v = Math.hypot(this.vx, this.vz) || 1; tx += this.vx * k + (this.vz / v) * side; tz += this.vz * k - (this.vx / v) * side; }
    const direct = los && !q.force; if (direct) { if (w.c.solid.ray(q.x, q.z, tx, tz, 1) < 1) { tx = p.x; tz = p.z; } q.path = []; } else {
      q.pt -= dt; if (q.pt < 0 || (lost && q.path.length <= 2)) { q.pt = rand(0.9, 1.7) + (lost ? 2.5 : 0); if (lost) { const G = w.c.all, R = 6 + w.seen * 2.5, n = pick(G.within(this.last.x, this.last.z, 0, R)); tx = i % 4 === 0 && w.seen < 4 ? this.last.x : n === undefined ? this.last.x : G.x[n]; tz = i % 4 === 0 && w.seen < 4 ? this.last.z : n === undefined ? this.last.z : G.z[n]; } q.path = w.c.all.path(q.x, q.z, tx, tz); }
      while (q.path.length > 2 && Math.hypot(q.path[0] - q.x, q.path[1] - q.z) < 1.5) q.path.splice(0, 2); if (q.path.length) { tx = q.path[0]; tz = q.path[1]; }
    }
    const g = Math.hypot(tx - q.x, tz - q.z), v = d < 1 || q.late || g < 0.4 ? 0 : q.wind === 0 && w.stars < 4 ? 4 : direct ? L.v : L.walk; q.yaw += angDiff(q.yaw, Math.atan2(tx - q.x, tz - q.z)) * damp(9, dt); const ox = q.x, oz = q.z; let mx = Math.sin(q.yaw) * v * dt, mz = Math.cos(q.yaw) * v * dt;
    for (const o of w.cops) if (o !== q) { const ex = q.x - o.x, ez = q.z - o.z, e = Math.hypot(ex, ez); if (e < 1.1 && e > 0.01) { mx += (ex / e) * (1.1 - e) * dt * 5; mz += (ez / e) * (1.1 - e) * dt * 5; } } [q.x, q.z] = w.c.solid.push(q.x + mx, q.z + mz, 0.35);
    // stuck behind a bench or a corner: take the path instead
    if (v && Math.hypot(q.x - ox, q.z - oz) < v * dt * 0.35) { q.jam = (q.jam || 0) + dt; if (q.jam > 0.5) { q.jam = 0; q.pt = 0; if (direct) q.force = 1.6; else q.path = []; } } else q.jam = 0;
    q.ph += v * dt * 1.45; const ps = v ? poses.walk(q.ph, 0.9) : poses.idle(this.t + i); if (los && d < 7 && v) ps.ra = [1.7, 0.1, 0.2]; w.crowd.set(q.s, q.x, 0, q.z, q.yaw, ps);
    return (los ? 1 : 0) | (!q.late && ((d < 1.5 && !w.car && p.y < 2.5) || (d < 2.6 && w.car && Math.hypot(w.car.vx, w.car.vz) < 2)) ? 2 : 0);
  }

  // ---------- cars. returns 1: sees you, 2: holds you, 4: give up on this one ----------
  private wheels(dt: number) {
    const w = this.w, p = w.p, G = w.c.cars; if (this.cars.length >= this.L.cars || Math.random() > dt * 0.8) return; const far = w.car ? 70 : 45, n = pick(G.within(p.x, p.z, far, far + 70).filter((k) => this.hidden(G.x[k], G.z[k]))); if (n === undefined || w.fleet.list.some((v) => Math.hypot(v.x - G.x[n], v.z - G.z[n]) < 6)) return;
    const v = w.fleet.add('police', G.x[n], G.z[n], Math.atan2(p.x - G.x[n], p.z - G.z[n]), 0xf4f4f0, false); v.owner = 'cop'; this.cars.push({ v, path: [], pt: 0, back: 0, still: 0, full: 2 });
  }
  private car(c: Car, dt: number, lost: boolean): number {
    const w = this.w, p = w.p, v = c.v, L = this.L, d = Math.hypot(v.x - p.x, v.z - p.z), los = this.sees(v.x, v.z, L.eyes + 12), f = speed(v), me = w.car; if (d > 260 || !w.fleet.list.includes(v)) return 4; if (this.cars.indexOf(c) >= L.cars && d > 60) return 4;
    let tx = p.x, tz = p.z; if (los) { c.path = []; if (me) { const k = Math.min(1.6, d / 26) * L.lead * 0.8; tx += this.vx * k; tz += this.vz * k; if (w.c.solid.ray(v.x, v.z, tx, tz, 1) < 1) { tx = p.x; tz = p.z; } } } else {
      c.pt -= dt; if (c.pt < 0) { c.pt = rand(1.2, 1.8); c.path = w.c.cars.path(v.x, v.z, lost ? this.last.x : p.x, lost ? this.last.z : p.z); } while (c.path.length > 2 && Math.hypot(c.path[0] - v.x, c.path[1] - v.z) < 6) c.path.splice(0, 2); if (c.path.length) { tx = c.path[0]; tz = c.path[1]; } }
    // poles and round seats: take the closest free way around them
    let to = Math.atan2(tx - v.x, tz - v.z); const far = Math.min(12, Math.hypot(tx - v.x, tz - v.z)), way = [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.1, -1.1].find((o) => { for (let q = 1; q < far; q += 1.2) if (!w.c.hard.free(v.x + Math.sin(to + o) * q, v.z + Math.cos(to + o) * q, 1.4)) return false; return true; }); to += way || 0;
    const a = angDiff(v.yaw, to), A = Math.abs(a), stop = !me && d < 5 + Math.max(0, f) * 0.55; if (Math.abs(f) < 1 && !stop && c.back <= 0) { c.still += dt; if (c.still > 0.9) { c.back = 1; } } else if (Math.abs(f) > 3) c.still = Math.max(0, c.still - dt * 0.4); if (c.still > 5 && this.hidden(v.x, v.z)) return 4;
    c.back = Math.max(0, c.back - dt); const gas = c.back > 0 ? -0.9 : stop ? (f > 0.5 ? -1 : 0) : A > 1.9 && f < 8 ? -0.8 : A > 0.55 && f > 13 ? -0.7 : L.gas, turn = c.back > 0 ? (this.cars.indexOf(c) % 2 ? 0.9 : -0.9) /* or it hits the same pole again */ : clamp(-a * 2.2, -1, 1) * (gas < 0 && f < 1 ? -1 : 1); drive(v, dt, gas, turn, false, w.c);
    // it brings two more agents
    if (!me && c.full && d < 16 && Math.abs(f) < 3 && w.cops.length < L.men + 2 && (c.pt -= dt) < -0.35) { c.pt = 0; const s = c.full-- % 2 ? 1 : -1, [x, z] = w.c.solid.push(v.x + Math.cos(v.yaw) * 1.6 * s, v.z - Math.sin(v.yaw) * 1.6 * s, 0.4); this.add(x, z); audio.step(0.3); }
    // it rams you
    if (me && d < 3.9 && d > 0.1) { const nx = (p.x - v.x) / d, nz = (p.z - v.z) / d, k = (v.vx - me.vx) * nx + (v.vz - me.vz) * nz; if (k > 2) { const h = Math.min(k, 14) * (0.35 + w.stars * 0.05); me.vx += nx * h; me.vz += nz * h; v.vx -= nx * k * 0.6; v.vz -= nz * k * 0.6; me.yaw += rand(-0.03, 0.03) * k; me.hp -= k * 0.4; audio.hit(clamp(k / 14)); } }
    return (los ? 1 : 0) | (me && d < 4.6 && Math.hypot(me.vx, me.vz) < 2.5 ? 2 : 0);
  }

  // ---------- the drone, at five stars ----------
  private fly(dt: number): boolean {
    const w = this.w, p = w.p, g = this.sky.g; if (w.stars < 5) { if (this.up) { g.position.y += dt * 7; this.beam.visible = false; if (g.position.y > 70) { this.up = false; g.visible = false; } } return false; }
    if (!this.up) { this.up = g.visible = true; const a = this.w.cam.yaw + Math.PI + rand(-0.6, 0.6); g.position.set(p.x + Math.sin(a) * 75, 30, p.z + Math.cos(a) * 75); this.sv = 0; }
    const know = w.seen < 0.5, a = this.t * 0.7, r = know ? 3 : Math.min(26, 5 + w.seen * 1.6), x = (know ? p.x + this.vx * 0.5 : this.last.x) + Math.cos(a) * r, z = (know ? p.z + this.vz * 0.5 : this.last.z) + Math.sin(a) * r, dx = x - g.position.x, dz = z - g.position.z, d = Math.hypot(dx, dz);
    this.sv = lerp(this.sv, Math.min(w.car ? 23 : 12, d * 1.4), damp(1.6, dt)); if (d > 0.5) this.sa += angDiff(this.sa, Math.atan2(dx, dz)) * damp(3, dt); const Y = w.fly ? Math.max(8, p.y + 3) : 13, k = Math.min(1, (this.sv * dt) / Math.max(d, 0.01)); this.sky.move(g.position.x + dx * k, lerp(g.position.y, Y, damp(1, dt)) , g.position.z + dz * k, this.sa, this.sv * 0.02, dt);
    const R = 7.5, roof = w.c.roof(p.x, p.z) > 0 && !w.fly, me = Math.hypot(p.x - g.position.x, p.z - g.position.z), on = !roof && me < (w.seen < 1 ? 22 : R + 1), B = this.beam, bx = on ? p.x : g.position.x + Math.cos(this.t * 1.3) * 4, bz = on ? p.z : g.position.z + Math.sin(this.t * 1.3) * 4; this.lit = on; B.visible = true; B.position.copy(g.position); B.scale.set(on ? 3.5 : R * 0.6, g.position.y - 0.1, on ? 3.5 : R * 0.6); const cone = B.getObjectByName('cone')!, disc = B.children[1]; disc.position.x = (bx - g.position.x) / B.scale.x; disc.position.z = (bz - g.position.z) / B.scale.z; const at = (cone as THREE.Mesh).geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < at.count; i++) if (at.getY(i) < -0.5) { const h = (i % 29) / 28 * Math.PI * 2; at.setX(i, disc.position.x + Math.sin(h)); at.setZ(i, disc.position.z + Math.cos(h)); } at.needsUpdate = true; cone.frustumCulled = false; const col = Math.sin(this.t * 9) > 0 ? 0xff5a4a : 0x6aa0ff; for (const o of B.children) ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(on ? col : 0xfff2b0);
    if (w.fly && me < 12) { w.bat = Math.max(0, w.bat - dt * 13); if (this.said < this.t) { this.said = this.t + 8; ui.sub('Drone', 'Bzzt. Land now. I am jamming your battery. Bzzt.'); } } else if (on && w.seen > 2) { audio.alert(); ui.sub('Drone', 'Bzzt. Student found. Please stay where you are. Bzzt.'); }
    return on;
  }
}
