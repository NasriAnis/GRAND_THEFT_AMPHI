import * as THREE from 'three';
import { cloth, face, shirt } from './textures';
import { pick, rand, TAU } from './util';

/** Every human in the game lives here: one InstancedMesh per body part, so a full amphi costs ~14 draw calls. */
export interface Look {
  skin: number; hair: number; top: number; sleeve: number; pants: number; shoe: number;
  style: 'short' | 'long' | 'hijab' | 'cap' | 'bald'; bag?: number; scale: number; /** arm thickness, 1 is normal */ buff?: number; beard?: boolean; glasses?: boolean;
}
export interface Pose {
  y: number; pitch: number; roll: number; twist: number; hy: number; hp: number;
  la: [number, number, number]; ra: [number, number, number]; // pitch, roll out, elbow
  ll: [number, number]; rl: [number, number]; // pitch, knee
}
const P0 = (): Pose => ({ y: 0, pitch: 0, roll: 0, twist: 0, hy: 0, hp: 0, la: [0, 0.1, 0.15], ra: [0, 0.1, 0.15], ll: [0, 0], rl: [0, 0] });
export const poses = {
  idle(t: number): Pose { const p = P0(), s = Math.sin(t * 1.6); p.la = [0.03 * s, 0.1, 0.18]; p.ra = [-0.03 * s, 0.1, 0.18]; p.hy = Math.sin(t * 0.5) * 0.35; p.y = 0.004 * s; return p; },
  walk(ph: number, k: number): Pose { // k: 0 slow .. 1 sprint
    const p = P0(), s = Math.sin(ph), c = Math.cos(ph), A = 0.5 + 0.45 * k;
    p.ll = [s * A, Math.max(0, -c) * (0.65 + k * 0.9) + 0.08]; p.rl = [-s * A, Math.max(0, c) * (0.65 + k * 0.9) + 0.08];
    p.la = [-s * A * 0.85, 0.1, 0.25 + k * 1.15]; p.ra = [s * A * 0.85, 0.1, 0.25 + k * 1.15];
    p.pitch = 0.04 + k * 0.2; p.twist = s * 0.1; p.y = Math.abs(c) * 0.045 - 0.03; return p;
  },
  air(): Pose { const p = P0(); p.ll = [0.7, 1.1]; p.rl = [-0.2, 0.7]; p.la = [-0.5, 0.8, 0.5]; p.ra = [-0.5, 0.8, 0.5]; return p; },
  talk(t: number): Pose { const p = P0(); p.ra = [0.7 + Math.sin(t * 5) * 0.25, 0.15, 1.2 + Math.sin(t * 7) * 0.3]; p.la = [0.2 + Math.sin(t * 3) * 0.15, 0.12, 0.9]; p.hp = Math.sin(t * 4) * 0.07; return p; },
  back(ph: number, k: number): Pose { const p = poses.walk(ph, 0); p.ll[0] *= k; p.rl[0] *= k; p.ll[1] *= k; p.rl[1] *= k; p.y *= k; p.la = [-0.55, 0.12, 0.55]; p.ra = [-0.55, 0.12, 0.55]; p.twist = 0; p.pitch = 0; return p; },
  sit(t: number, seed: number): Pose { const p = P0(); p.y = -0.46; p.pitch = 0.3; p.ll = [1.5, 1.5]; p.rl = [1.5, 1.5]; p.hp = 0.35 + Math.sin(t * 0.7 + seed) * 0.06; p.hy = Math.sin(t * 0.3 + seed * 3) * 0.12; p.ra = [0.72 + Math.sin(t * 9 + seed) * 0.02, 0.05 + Math.sin(t * 6 + seed) * 0.03, 1.1]; p.la = [0.75, 0.1, 1.1]; return p; },
  drive(steer = 0): Pose { const p = P0(); p.y = -0.45; p.ll = [1.35, 1.1]; p.rl = [1.35, 1.1]; p.la = [1.05 + steer * 0.15, 0.1, 0.35]; p.ra = [1.05 - steer * 0.15, 0.1, 0.35]; p.pitch = 0.08; return p; },
  /** raï shoulders. the seed picks who claps and who waves */
  dance(t: number, seed = 0): Pose { const p = P0(), a = Math.sin(t * 5.45), b = Math.abs(Math.sin(t * 5.45)), w = Math.floor(seed) % 3; p.y = -0.05 * b; p.roll = a * 0.1; p.twist = a * 0.38; p.hy = -a * 0.25; p.hp = b * 0.12; p.ll = [0.25 * b, 0.45 * b]; p.rl = [0.1 * (1 - b), 0.4 * (1 - b)]; p.la = w === 0 ? [2.5 + a * 0.3, 0.45, 0.5] : w === 1 ? [1.35, 0.1 - b * 0.15, 1.1] : [1.5 + a * 0.5, 0.9, 1.1]; p.ra = w === 0 ? [2.5 - a * 0.3, 0.45, 0.5] : w === 1 ? [1.35, 0.1 - b * 0.15, 1.1] : [1.5 - a * 0.5, 0.9, 1.1]; return p; },
  down(): Pose { const p = P0(); p.y = -0.8; p.pitch = -1.5; p.la = [0.4, 1.2, 0.4]; p.ra = [-0.2, 1.4, 0.7]; p.ll = [0.2, 0.3]; p.rl = [-0.1, 0.5]; return p; },
  push(k: number): Pose { const p = P0(); p.pitch = 0.2 * k; p.la = [1.5 * k, 0.05, 0.3]; p.ra = [1.5 * k, 0.05, 0.3]; p.ll = [0.4 * k, 0.3 * k]; p.rl = [-0.3 * k, 0.1]; return p; },
};
export function blendPose(a: Pose, b: Pose, t: number): Pose {
  const m = (x: number, y: number) => x + (y - x) * t, m3 = (x: number[], y: number[]) => x.map((v, i) => m(v, y[i]));
  return { y: m(a.y, b.y), pitch: m(a.pitch, b.pitch), roll: m(a.roll, b.roll), twist: m(a.twist, b.twist), hy: m(a.hy, b.hy), hp: m(a.hp, b.hp), la: m3(a.la, b.la) as Pose['la'], ra: m3(a.ra, b.ra) as Pose['ra'], ll: m3(a.ll, b.ll) as Pose['ll'], rl: m3(a.rl, b.rl) as Pose['rl'] };
}

const SKIN = [0xe0ac86, 0xd29a72, 0xc68b62, 0xeabf9c, 0xa8714c, 0x8a5a3c];
const TOPS = [0x23395d, 0x8c2f39, 0x3c6e47, 0xe6e1d6, 0x1f1f24, 0xc98b2b, 0x6b7a8f, 0x7a4e2d, 0x2f6f79, 0xb8b2a6, 0x5a3d6b, 0xd06a4c, 0x384a2f];
const PANTS = [0x2b3a55, 0x1c1c21, 0x4a5a75, 0x5b5346, 0x39424e, 0x8a7a5e];
const SCARF = [0x20222b, 0xd8c7b0, 0x7d3c4a, 0x43617d, 0xe9e4da, 0x6f7f5f, 0xb58a9c];
export function randomLook(): Look {
  const f = Math.random() < 0.5, hij = f && Math.random() < 0.6, top = pick(TOPS);
  return { skin: pick(SKIN), hair: hij ? pick(SCARF) : pick([0x1d1715, 0x33231a, 0x17151a, 0x4a3020]), top, sleeve: Math.random() < 0.2 ? -1 : top, pants: pick(PANTS), shoe: pick([0xf0f0ee, 0x222226, 0x8a3b32, 0x3a4c78]), style: hij ? 'hijab' : f ? 'long' : Math.random() < 0.1 ? 'cap' : 'short', bag: Math.random() < 0.55 ? pick([0x22252e, 0x3d4f3a, 0x7a2c2c, 0x2d3d63, 0x54504a]) : undefined, scale: f ? rand(0.9, 0.97) : rand(0.97, 1.06), beard: !f && Math.random() < 0.3, glasses: Math.random() < 0.2 };
}

type Part = 'torso' | 'hip' | 'uarm' | 'farm' | 'hand' | 'thigh' | 'shin' | 'shoe' | 'head' | 'short' | 'long' | 'hijab' | 'cap' | 'bag' | 'beard' | 'glasses';
const MULT: Partial<Record<Part, number>> = { uarm: 2, farm: 2, hand: 2, thigh: 2, shin: 2, shoe: 2 };
function limb(r0: number, r1: number, l: number) {
  const pts = [new THREE.Vector2(0.001, r0 * 0.7)];
  for (let i = 0; i <= 4; i++) { const t = i / 4; pts.push(new THREE.Vector2((r0 + (r1 - r0) * t) * (1 + Math.sin(t * Math.PI) * 0.08), -l * t)); }
  pts.push(new THREE.Vector2(0.001, -l - r1 * 0.7)); pts.reverse();
  return new THREE.LatheGeometry(pts, 9);
}
/** several shapes in one, so they cost one draw */
function fuse(l: THREE.BufferGeometry[]) { const o = new THREE.BufferGeometry(), a = l.map((g) => (g.index ? g.toNonIndexed() : g)); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]] as [string, number][]) o.setAttribute(k, new THREE.Float32BufferAttribute(a.flatMap((g) => [...(g.attributes[k].array as Float32Array)]), n)); return o; }
function lathe(p: number[][], sz: number, seg = 14) { const g = new THREE.LatheGeometry(p.map((q) => new THREE.Vector2(q[0], q[1])), seg); g.scale(1, 1, sz); return g; }
let cache: Record<Part, THREE.BufferGeometry> | null = null;
function geos() {
  if (cache) return cache;
  // a head is a skull pulled into a chin, with a nose, ears and a neck
  const skull = new THREE.SphereGeometry(0.118, 22, 16); skull.scale(0.92, 1.18, 1); { const p = skull.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = y < 0 ? 1 - 0.24 * Math.pow(-y / 0.139, 1.5) : 1; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * (0.6 + 0.4 * k) + (y < -0.06 ? 0.008 : 0)); } skull.computeVertexNormals(); }
  const plain = (g: THREE.BufferGeometry) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, 0.8, 0.5); return g; }, head = fuse([skull, plain(new THREE.SphereGeometry(0.016, 8, 6).scale(0.75, 1.5, 1).rotateX(-0.25).translate(0, -0.002, 0.117)), ...[-1, 1].map((s) => plain(new THREE.SphereGeometry(0.026, 8, 6).scale(0.4, 1.15, 0.8).translate(s * 0.108, 0, -0.004))), plain(new THREE.CylinderGeometry(0.046, 0.056, 0.13, 10, 1, true).translate(0, -0.165, -0.012))]);
  const short = new THREE.SphereGeometry(0.131, 18, 9, 0, TAU, 0, Math.PI * 0.46); short.scale(0.95, 1.2, 1.03); short.rotateX(-0.5);
  const long = lathe([[0.001, -0.3], [0.12, -0.3], [0.135, -0.12], [0.13, 0.02], [0.1, 0.11], [0.05, 0.155], [0.001, 0.165]], 0.8); long.translate(0, 0, -0.045); long.rotateX(-0.06);
  const lp = long.attributes.position; for (let i = 0; i < lp.count; i++) if (lp.getZ(i) > 0.02 && lp.getY(i) < 0.075) lp.setZ(i, 0.02); long.computeVertexNormals();
  const hij = lathe([[0.001, -0.27], [0.2, -0.27], [0.17, -0.18], [0.115, -0.1], [0.133, 0], [0.125, 0.08], [0.08, 0.145], [0.001, 0.165]], 0.95, 18);
  const hp = hij.attributes.position; for (let i = 0; i < hp.count; i++) { const y = hp.getY(i); if (hp.getZ(i) > 0.055 && y > -0.09 && y < 0.082) hp.setZ(i, 0.05); } hij.computeVertexNormals();
  const cap = new THREE.SphereGeometry(0.13, 14, 7, 0, TAU, 0, Math.PI * 0.45); cap.scale(1, 1.1, 1.05); cap.translate(0, 0.02, 0);
  const bag = new THREE.CapsuleGeometry(0.13, 0.2, 4, 10); bag.scale(1.1, 1, 0.65); bag.translate(0, 0.3, -0.19);
  const beard = new THREE.SphereGeometry(0.121, 14, 6, Math.PI * 0.08, Math.PI * 0.84, Math.PI * 0.64, Math.PI * 0.28); beard.scale(0.94, 1.2, 1.02);
  const shoe = new THREE.CapsuleGeometry(0.048, 0.14, 3, 8); shoe.rotateX(Math.PI / 2); shoe.scale(1, 0.85, 1); shoe.translate(0, -0.44, 0.055);
  const glasses = new THREE.TorusGeometry(0.027, 0.005, 4, 12); { const b = glasses.clone().translate(0.04, 0.016, 0.112); glasses.translate(-0.04, 0.016, 0.112); const a = glasses.toNonIndexed(), c = b.toNonIndexed(); for (const k of ['position', 'normal', 'uv']) { const A = a.attributes[k].array as Float32Array, B = c.attributes[k].array as Float32Array, o = new Float32Array(A.length + B.length); o.set(A); o.set(B, A.length); glasses.setAttribute(k, new THREE.BufferAttribute(o, a.attributes[k].itemSize)); } glasses.setIndex(null); }
  cache = {
    torso: lathe([[0.001, -0.02], [0.155, -0.02], [0.15, 0.1], [0.152, 0.2], [0.172, 0.32], [0.192, 0.41], [0.197, 0.455], [0.175, 0.495], [0.115, 0.525], [0.066, 0.545], [0.07, 0.572], [0.056, 0.575], [0.001, 0.56]], 0.64, 20),
    hip: lathe([[0.001, -0.12], [0.11, -0.1], [0.16, -0.02], [0.155, 0.06], [0.001, 0.07]], 0.7), uarm: limb(0.06, 0.047, 0.27), farm: limb(0.045, 0.034, 0.23),
    hand: new THREE.SphereGeometry(0.044, 8, 6).scale(0.75, 1.3, 1).translate(0, -0.27, 0), thigh: limb(0.092, 0.066, 0.43), shin: limb(0.064, 0.044, 0.4), shoe, head, short, long, hijab: hij, cap, bag, beard, glasses,
  };
  return cache;
}
const S = Array.from({ length: 8 }, () => new THREE.Matrix4()), e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), col = new THREE.Color();
const local = (o: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number) => o.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), one);

export class Crowd {
  group = new THREE.Group();
  private m = {} as Record<Part, THREE.InstancedMesh>;
  private looks: (Look | null)[]; private free: number[] = [];
  constructor(readonly n: number, shadows = true) {
    const G = geos(), ftex = face();
    for (const k of Object.keys(G) as Part[]) {
      const mat = new THREE.MeshStandardMaterial({ roughness: k === 'head' ? 0.65 : 0.88, map: k === 'head' ? ftex : k === 'torso' ? shirt() : k === 'thigh' || k === 'shin' || k === 'uarm' || k === 'farm' ? cloth() : null, envMapIntensity: 0.5 });
      if (k === 'hijab' || k === 'long' || k === 'cap' || k === 'short') mat.side = THREE.DoubleSide;
      const im = new THREE.InstancedMesh(G[k], mat, n * (MULT[k] || 1));
      im.frustumCulled = false; im.castShadow = shadows && !['glasses', 'beard', 'hand'].includes(k); im.receiveShadow = shadows; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < im.count; i++) { im.setMatrixAt(i, ZERO); im.setColorAt(i, col.set(0xffffff)); }
      this.m[k] = im; this.group.add(im);
    }
    this.looks = Array(n).fill(null); for (let i = n - 1; i >= 0; i--) this.free.push(i);
  }
  add(l: Look): number {
    const i = this.free.pop(); if (i === undefined) return -1;
    this.looks[i] = l; const c = (p: Part, h: number) => { const im = this.m[p], k = MULT[p] || 1; for (let j = 0; j < k; j++) im.setColorAt(i * k + j, col.set(h)); im.instanceColor!.needsUpdate = true; };
    const sl = l.sleeve < 0 ? l.skin : l.sleeve;
    c('torso', l.top); c('hip', l.pants); c('uarm', l.top); c('farm', sl); c('hand', l.skin); c('thigh', l.pants); c('shin', l.pants); c('shoe', l.shoe); c('head', l.skin);
    if (l.style !== 'bald') c(l.style, l.hair); if (l.bag !== undefined) c('bag', l.bag); c('beard', l.style === 'short' ? l.hair : 0x1a1412); c('glasses', 0x111111);
    return i;
  }
  hide(i: number) { if (i < 0) return; for (const p in this.m) { const k = MULT[p as Part] || 1; for (let j = 0; j < k; j++) this.m[p as Part].setMatrixAt(i * k + j, ZERO); this.m[p as Part].instanceMatrix.needsUpdate = true; } }
  remove(i: number) { if (i < 0 || !this.looks[i]) return; this.hide(i); this.looks[i] = null; this.free.push(i); }
  set(i: number, x: number, y: number, z: number, yaw: number, p: Pose, noHead = false) {
    if (i < 0) return; const l = this.looks[i]; if (!l) return;
    const [B, C, H, A, F, W] = S, m = this.m, s = l.scale, bf = l.buff || 1;
    B.compose(v.set(x, y + (0.93 + p.y) * s, z), q.setFromEuler(e.set(0, yaw, p.roll, 'YXZ')), sc.set(s, s, s));
    m.hip.setMatrixAt(i, B);
    C.copy(B).multiply(local(F, 0, 0.02, 0, p.pitch, p.twist, 0));
    m.torso.setMatrixAt(i, C); m.bag.setMatrixAt(i, l.bag !== undefined ? C : ZERO);
    H.copy(C).multiply(local(F, 0, 0.7, 0.015, p.hp - p.pitch * 0.7, p.hy, 0)); if (noHead) H.copy(ZERO);
    m.head.setMatrixAt(i, H);
    for (const k of ['short', 'long', 'hijab', 'cap'] as const) m[k].setMatrixAt(i, l.style === k ? H : ZERO);
    m.beard.setMatrixAt(i, l.beard ? H : ZERO); m.glasses.setMatrixAt(i, l.glasses ? H : ZERO);
    for (let k = 0; k < 2; k++) {
      const sg = k ? -1 : 1, a = k ? p.ra : p.la, g = k ? p.rl : p.ll;
      A.copy(C).multiply(local(F, 0.2 * sg, 0.44, 0, -a[0], 0, a[1] * sg)); m.uarm.setMatrixAt(i * 2 + k, bf === 1 ? A : W.copy(A).scale(v.set(bf, 1, bf)));
      A.multiply(local(F, 0, -0.27, 0, -a[2], 0, 0)); m.farm.setMatrixAt(i * 2 + k, bf === 1 ? A : W.copy(A).scale(v.set(1 + (bf - 1) * 0.6, 1, 1 + (bf - 1) * 0.6))); m.hand.setMatrixAt(i * 2 + k, A);
      A.copy(B).multiply(local(F, 0.085 * sg, -0.05, 0, p.pitch < -1 ? p.pitch - g[0] : -g[0], 0, 0.02 * sg)); m.thigh.setMatrixAt(i * 2 + k, A);
      A.multiply(local(F, 0, -0.43, 0, g[1], 0, 0)); m.shin.setMatrixAt(i * 2 + k, A); m.shoe.setMatrixAt(i * 2 + k, A);
    }
    this.dirty = true;
  }
  private dirty = false;
  flush() { if (!this.dirty) return; this.dirty = false; for (const p in this.m) this.m[p as Part].instanceMatrix.needsUpdate = true; }
  dispose() { for (const p in this.m) { this.m[p as Part].dispose(); (this.m[p as Part].material as THREE.Material).dispose(); } }
}
