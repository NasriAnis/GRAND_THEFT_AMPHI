import * as THREE from 'three';
import type { Campus } from './campus';
import { CARS, carModel, reflection, type CarType } from './cars';
import { clamp, damp, lerp } from './util';

export type VType = 'hatch' | 'sedan' | 'van' | 'taxi' | 'police' | 'scooter' | CarType;
interface Spec { l: number; w: number; h: number; max: number; acc: number; grip: number; turn: number; name: string; /** hold on when sliding: lower drifts longer */ loose?: number; /** 1 turbo four, 2 V10, 3 V12 */ eng?: number }
const dim = (t: CarType) => ({ l: CARS[t].l, w: CARS[t].w, h: Math.max(...CARS[t].top.map((p) => p[1])) });
export const isReal = (t: VType): t is CarType => t in CARS;
/** factory colours */
export const PAINT: Record<CarType, number[]> = { golf: [0x1450c8, 0xf4f4f2, 0x15171a, 0x6d7276], p208: [0xf5c400, 0xb3121d, 0x1c6fc4, 0xf2f2ef, 0x2a2d31], leon: [0x4a5056, 0x8c1420, 0x15171a, 0xd9dadb], formentor: [0x1c3c54, 0x55595d, 0x7d1220, 0x17191c], huracan: [0x4cbb17, 0xf2c200, 0xef5a0c, 0xf5f5f3], aventador: [0xef5a0c, 0x5a1a8c, 0xf2c200, 0x111214] };
export const SPEC: Record<VType, Spec> = {
  hatch: { l: 3.9, w: 1.7, h: 1.45, max: 33, acc: 10, grip: 5.5, turn: 2.5, name: 'Klio Campus' }, sedan: { l: 4.4, w: 1.72, h: 1.45, max: 36, acc: 9.5, grip: 5, turn: 2.3, name: 'Symbole Bon Père' },
  van: { l: 4.7, w: 1.9, h: 2.2, max: 27, acc: 7, grip: 4.6, turn: 1.9, name: 'Fourgon Cité U' }, taxi: { l: 4.4, w: 1.72, h: 1.45, max: 37, acc: 11, grip: 5, turn: 2.4, name: 'Taxi Clandestin' },
  police: { l: 4.4, w: 1.75, h: 1.5, max: 39, acc: 13, grip: 6, turn: 2.6, name: 'Sécurité USTHB' }, scooter: { l: 1.8, w: 0.6, h: 1.1, max: 25, acc: 11, grip: 9, turn: 3.2, name: 'Scooter Livreur' },
  p208: { ...dim('p208'), max: 38, acc: 11.5, grip: 6, turn: 2.6, name: 'Peugeot 208 GT', loose: 1.6, eng: 1 }, golf: { ...dim('golf'), max: 46, acc: 16.5, grip: 6.6, turn: 2.55, name: 'Golf 8 R', loose: 1.25, eng: 1 }, leon: { ...dim('leon'), max: 45, acc: 15.5, grip: 6.4, turn: 2.6, name: 'Cupra Leon VZ', loose: 1.2, eng: 1 },
  formentor: { ...dim('formentor'), max: 44, acc: 15, grip: 6.2, turn: 2.45, name: 'Cupra Formentor VZ', loose: 1.3, eng: 1 }, huracan: { ...dim('huracan'), max: 57, acc: 23, grip: 7.2, turn: 2.6, name: 'Lamborghini Huracán', loose: 1.0, eng: 2 }, aventador: { ...dim('aventador'), max: 60, acc: 24, grip: 7, turn: 2.45, name: 'Lamborghini Aventador', loose: 0.95, eng: 3 },
};
export interface Vehicle { t: VType; x: number; z: number; yaw: number; vx: number; vz: number; color: number; ai?: { a: number; b: number; stuck: number }; steer: number; roll: number; parked: boolean; owner?: 'cop'; /** driven by this friend, somewhere else */ net?: number; hp: number; slot: number; honk: number; /** 0 to 1 while the tyres have let go */ slide?: number; spin?: number; spin2?: number; lx?: number; lz?: number; pit?: number }

function profile(pts: number[][], w: number, bev = 0.07) {
  const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 1 }); g.translate(0, 0, -(w - bev * 2) / 2); g.rotateY(-Math.PI / 2); return g;
}
const paint = (g: THREE.BufferGeometry, c: number) => { const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
function join(gs: THREE.BufferGeometry[]) { const o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) { const n = gs.reduce((s, g) => s + g.attributes[k].array.length, 0), a = new Float32Array(n); let i = 0; for (const g of gs) { a.set(g.attributes[k].array as Float32Array, i); i += g.attributes[k].array.length; } o.setAttribute(k, new THREE.BufferAttribute(a, 3)); } return o; }
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const wheel = (r: number, w: number, x: number, z: number) => [paint(new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2).translate(x, r, z), 0x141416), paint(new THREE.CylinderGeometry(r * 0.6, r * 0.6, w + 0.03, 10).rotateZ(Math.PI / 2).translate(x, r, z), 0xb9bdc2)];
function build(t: Exclude<VType, CarType>): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const { l, w, h } = SPEC[t], f = l / 2;
  if (t === 'scooter') return [
    join([paint(profile([[-0.85, 0.5], [-0.2, 0.42], [0.2, 0.3], [0.45, 0.35], [0.62, 0.95], [0.5, 0.98], [0.3, 0.45], [-0.1, 0.62], [-0.2, 0.78], [-0.9, 0.82]], 0.36, 0.05), 0xffffff)]),
    join([...wheel(0.25, 0.12, 0, 0.72), ...wheel(0.25, 0.12, 0, -0.6), box(0.34, 0.1, 0.75, 0, 0.84, -0.45, 0x1b1b1d), box(0.62, 0.05, 0.05, 0, 1.08, 0.5, 0x222222), box(0.16, 0.14, 0.08, 0, 0.92, 0.64, 0xfff6d0), box(0.42, 0.42, 0.42, 0, 1.12, -0.86, 0xe0662a), box(0.05, 0.5, 0.05, 0, 0.55, 0.68, 0x555555)])];
  const van = t === 'van', hood = van ? 0.95 : 0.82, tail = t === 'hatch' ? 0.95 : van ? 1.0 : 0.86;
  const body = profile([[-f + 0.05, 0.3], [f - 0.05, 0.3], [f, 0.55], [f - 0.08, hood - 0.1], [f - (van ? 0.7 : 1.15), hood + 0.08], [-f + 0.35, tail + 0.05], [-f, tail - 0.1]], w);
  const cab = van ? [[f - 0.75, 0.95], [f - 1.35, h - 0.08], [-f + 0.1, h - 0.05], [-f + 0.04, 0.9]] : t === 'hatch' ? [[f - 1.0, 0.85], [f - 1.7, h - 0.07], [-f + 0.55, h - 0.08], [-f + 0.1, 0.92]] : [[f - 1.1, 0.85], [f - 1.85, h - 0.07], [-f + 1.15, h - 0.08], [-f + 0.55, 0.88]];
  const roof = [[cab[1][0] - 0.02, h - 0.1], [cab[1][0] - 0.05, h - 0.03], [cab[2][0] + 0.05, h - 0.03], [cab[2][0], h - 0.1]];
  const paintP = [paint(body, 0xffffff), paint(profile(roof, w - 0.2, 0.05), 0xffffff)], tr: THREE.BufferGeometry[] = [paint(profile(cab, w - 0.16, 0.06), 0x18222a)];
  if (van) paintP.push(paint(profile([[f - 2, 0.9], [f - 2, h - 0.1], [-f + 0.08, h - 0.1], [-f + 0.03, 0.9]], w - 0.08, 0.05), 0xffffff));
  const mid = (cab[1][0] + cab[2][0]) / 2; paintP.push(paint(new THREE.BoxGeometry(w - 0.12, h - 0.95, 0.09).translate(0, 0.86 + (h - 0.95) / 2, mid), 0xffffff));
  for (const x of [-1, 1]) for (const z of [f - 0.75, -f + 0.72]) tr.push(...wheel(0.31, 0.2, x * (w / 2 - 0.08), z));
  for (const x of [-1, 1]) { tr.push(box(0.36, 0.15, 0.1, x * (w / 2 - 0.27), 0.62, f + 0.05, 0xfff8e0), box(0.3, 0.16, 0.08, x * (w / 2 - 0.22), 0.68, -f - 0.05, 0xc81a1a), box(0.14, 0.12, 0.08, x * (w / 2 + 0.06), 0.98, f - 1.35, 0x222222)); }
  tr.push(box(w - 0.2, 0.16, 0.12, 0, 0.4, f, 0x232326), box(w - 0.2, 0.16, 0.12, 0, 0.4, -f, 0x232326), box(0.5, 0.12, 0.05, 0, 0.55, f + 0.04, 0xf3f3f3), box(0.5, 0.12, 0.05, 0, 0.55, -f - 0.04, 0xf2c91d));
  if (t === 'taxi') tr.push(box(0.5, 0.16, 0.2, 0, h + 0.05, mid, 0xffe14a)); if (t === 'police') tr.push(box(0.5, 0.13, 0.22, 0.28, h + 0.05, mid, 0x1d4fff), box(0.5, 0.13, 0.22, -0.28, h + 0.05, mid, 0xff2020), box(w + 0.02, 0.18, l - 1.5, 0, 0.62, 0, 0x1f4f9c));
  return [join(paintP), join(tr)];
}
export class Fleet {
  list: Vehicle[] = []; group = new THREE.Group(); private im = {} as Record<VType, [THREE.InstancedMesh, THREE.InstancedMesh]>; private hubs = {} as Record<VType, [number, number, number][]>; private mats: THREE.MeshStandardMaterial[] = []; private M = new THREE.Matrix4(); private W = new THREE.Matrix4(); /** reflections fade at night */ day(k: number) { this.mats.forEach((m, i) => { m.envMapIntensity = (i < 2 ? 0.45 : 0.6) * k; }); } private c = new THREE.Color();
  constructor(readonly cap = 80) {
    const a = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.35 }), b = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.2 }); for (const m of [a, b]) { m.envMap = reflection(); this.mats.push(m); }
    for (const t of Object.keys(SPEC) as VType[]) { let p: THREE.BufferGeometry, q: THREE.BufferGeometry; if (isReal(t)) { const m = carModel(t), n = Math.min(cap, 24); this.hubs[t] = m.hubs; this.mats.push(m.bodyMat, m.wheelMat); this.im[t] = [new THREE.InstancedMesh(m.body, m.bodyMat, n), new THREE.InstancedMesh(m.wheel, m.wheelMat, n * 4)]; for (const k of this.im[t]) { k.castShadow = k.receiveShadow = true; k.frustumCulled = false; k.count = 0; this.group.add(k); } for (let i = 0; i < n; i++) this.im[t][0].setColorAt(i, this.c.set(0xffffff)); continue; } [p, q] = build(t); this.im[t] = [new THREE.InstancedMesh(p, a, cap), new THREE.InstancedMesh(q, b, cap)]; for (const m of this.im[t]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; this.group.add(m); } for (let i = 0; i < cap; i++) this.im[t][0].setColorAt(i, this.c.set(0xffffff)); }
  }
  add(t: VType, x: number, z: number, yaw: number, color: number, parked = true): Vehicle { const v: Vehicle = { t, x, z, yaw, vx: 0, vz: 0, color, steer: 0, roll: 0, parked, hp: 100, slot: 0, honk: 0 }; this.list.push(v); return v; }
  remove(v: Vehicle) { const i = this.list.indexOf(v); if (i >= 0) this.list.splice(i, 1); }
  /** view: where the camera is and where it looks. what is far away or behind it is not drawn */
  render(view?: { x: number; z: number; dx: number; dz: number }) {
    const n = {} as Record<VType, number>; const E = new THREE.Euler(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), O = new THREE.Vector3(1, 1, 1);
    for (const v of this.list) { if (view) { const a = v.x - view.x, b = v.z - view.z, d = a * a + b * b; if (d > 78400 || (d > 900 && a * view.dx + b * view.dz < 0)) { v.lx = v.x; v.lz = v.z; continue; } } const i = n[v.t] || 0; if (i >= this.im[v.t][0].instanceMatrix.count) continue; n[v.t] = i + 1; this.M.compose(P.set(v.x, 0.04, v.z), Q.setFromEuler(E.set(v.pit || 0, v.yaw, v.roll, 'YXZ')), O); const [a, b] = this.im[v.t], hub = this.hubs[v.t]; a.setMatrixAt(i, this.M); if (hub) { const ds = (v.x - (v.lx ?? v.x)) * Math.sin(v.yaw) + (v.z - (v.lz ?? v.z)) * Math.cos(v.yaw); v.lx = v.x; v.lz = v.z; v.spin = ((v.spin || 0) + (Math.abs(ds) < 5 ? ds / hub[0][1] : 0)) % 6.2832; const s = Math.sin(v.yaw), c = Math.cos(v.yaw); hub.forEach(([x, y, z], k) => { const L = x < 0, st = k < 2 ? -v.steer * 0.5 : 0; this.W.makeRotationFromEuler(E.set((L ? -1 : 1) * (v.spin! + (k > 1 ? v.spin2 || 0 : 0)), v.yaw + st + (L ? Math.PI : 0), 0, 'YXZ')).setPosition(v.x + x * c + z * s, y + 0.04, v.z - x * s + z * c); b.setMatrixAt(i * 4 + k, this.W); }); } else b.setMatrixAt(i, this.M); a.setColorAt(i, this.c.set(v.color)); }
    for (const t in this.im) for (const [k, m] of this.im[t as VType].entries()) { m.count = (n[t as VType] || 0) * (k && this.hubs[t as VType] ? 4 : 1); m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
}
export const speed = (v: Vehicle) => v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw);
/** angle between where the car points and where it goes */
export const slip = (v: Vehicle) => { const f = speed(v), l = v.vx * Math.cos(v.yaw) - v.vz * Math.sin(v.yaw); return Math.hypot(f, l) < 2 ? 0 : Math.atan2(l, Math.abs(f)); };
/** arcade car physics; returns impact strength against walls */
export function drive(v: Vehicle, dt: number, gas: number, steer: number, hand: boolean, C: Campus): number {
  const s = SPEC[v.t]; let f = speed(v), lat = v.vx * Math.cos(v.yaw) - v.vz * Math.sin(v.yaw);
  v.steer = lerp(v.steer, steer, damp(9, dt));
  if (gas > 0) f += gas * s.acc * (1 - clamp(f / s.max)) * dt * (f < 0 ? 2.5 : 1); else if (gas < 0) f += gas * (f > 0.5 ? 22 : s.acc * 0.7 * (1 - clamp(-f / 10))) * dt;
  f *= Math.exp(-(gas === 0 ? 0.55 : 0.08) * dt); const biker = v.t === 'scooter', sa = Math.abs(slip(v)); if (hand) f *= Math.exp(-(biker || gas <= 0 ? 1.1 : 0.45) * dt);
  // drifting: the handbrake breaks the rear tyres loose, the accelerator keeps them loose, straightening up ends it
  let sl = v.slide || 0; if (!biker) { if (hand && f > 6 && (Math.abs(v.steer) > 0.25 || sl > 0.2)) sl = Math.min(1, sl + dt * 5); else if (sl > 0 && (sa < 0.12 || f < 4)) sl = Math.max(0, sl - dt * 3.2); else sl = Math.max(gas > 0.2 ? 0.55 : 0, sl - dt * (gas > 0.2 ? 0.25 : 1.6)) * (sl > 0 ? 1 : 0); v.slide = sl; } v.spin2 = sl > 0.4 && gas > 0 ? ((v.spin2 || 0) + dt * 22) % 6.2832 : 0;
  const a = Math.abs(f), k = clamp(a / 5) * (1 - 0.55 * clamp(a / s.max)); const over = sl * clamp((sa - 0.75) / 0.35), into = Math.sign(lat) === Math.sign(v.steer), y0 = v.yaw; v.yaw -= v.steer * s.turn * k * Math.sign(f) * dt * (biker && hand ? 1.35 : 1 + sl * 0.55) * (into && sl ? 1 - over : 1);
  if (sl > 0) { const e = (v.yaw - y0) * sl, c = Math.cos(e), n = Math.sin(e); [f, lat] = [f * c + lat * n, lat * c - f * n]; }
  { const g = biker ? (hand ? 1.3 : s.grip) : lerp(s.grip, s.loose ?? 1.5, sl), l0 = lat; lat *= Math.exp(-g * dt); if (sl > 0 && f > 0) f = Math.min(s.max, f + (Math.abs(l0) - Math.abs(lat)) * 0.45 * sl); }
  const nx = Math.sin(v.yaw), nz = Math.cos(v.yaw); v.vx = nx * f + nz * lat; v.vz = nz * f - nx * lat;
  v.roll = lerp(v.roll, v.t === 'scooter' ? v.steer * clamp(a / 12) * 0.5 : -v.steer * clamp(a / 25) * 0.05, damp(8, dt)); if (isReal(v.t)) { v.roll = lerp(v.roll, clamp(-lat * 0.012, -0.05, 0.05), damp(6, dt)); v.pit = lerp(v.pit || 0, gas > 0 ? -0.012 * clamp(1 - f / s.max) : gas < 0 && f > 1 ? 0.018 : 0, damp(5, dt)); }
  let hit = 0; const r = s.w / 2 + 0.05, o = s.l / 2 - r;
  // small steps, or a fast car jumps over a pole between two frames
  const n = Math.max(1, Math.ceil((Math.hypot(v.vx, v.vz) * dt) / 0.5)), bump = (w: Campus['solid'], e: number, r: number) => { const px = v.x + nx * e, pz = v.z + nz * e, [qx, qz, hx, hz] = w.push(px, pz, r); if (qx !== px || qz !== pz) { v.x += qx - px; v.z += qz - pz; const into = -(v.vx * hx + v.vz * hz); if (into > 0) { hit = Math.max(hit, into); v.vx += hx * into * 1.25; v.vz += hz * into * 1.25; const cr = nx * hz - nz * hx; v.yaw -= cr * Math.sign(e) * clamp(into * 0.02, 0, 0.12); } } };
  for (let i = 0; i < n; i++) { v.x += (v.vx * dt) / n; v.z += (v.vz * dt) / n; for (const e of [o, -o]) bump(C.solid, e, r); for (const e of [o, 0, -o]) bump(C.hard, e, r + 0.16); }
  const X = C.ext; v.x = clamp(v.x, X.x0 + 20, X.x1 - 20); v.z = clamp(v.z, X.z0 + 20, X.z1 - 20); return hit;
}
