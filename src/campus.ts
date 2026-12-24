import * as THREE from 'three';
import raw from './campus.json';
import { dayOf, Doors, type Way } from './doors';
import { Lawn, plant } from './flora';
import { gfx } from './gfx';
import * as T from './textures';
import { Route, TRACKS } from './tracks';
import { centroid, clamp, damp, inPoly, lerp, nearestOnSeg, offsetPoly, polyArea, seeded } from './util';
import { crosses, GATES, K, TRACK, WALL } from './wall';

interface Bld { p: number[]; h: number; k: string; n?: string }
interface Road { p: number[]; w: number; k: string; o: number }
const D = raw as unknown as { buildings: Bld[]; roofs: { p: number[]; n: string }[]; amphis: { l: string; p: number[] }[]; roads: Road[]; areas: { p: number[]; k: string }[]; rails: { p: number[]; k: string }[]; benches: number[][]; bounds: number[] };
export const data = D;
export { K };
/** a new road, tied to the closest existing one at both ends */
function join(p: number[]) { p = [...p]; for (const e of [0, p.length - 2]) { let d = 1e9, r = D.roads[0], at = 0, q = [0, 0]; for (const o of D.roads) if (o.k === 's') for (let i = 2; i < o.p.length; i += 2) { const [x, z] = nearestOnSeg(p[e], p[e + 1], o.p[i - 2], o.p[i - 1], o.p[i], o.p[i + 1]), m = Math.hypot(x - p[e], z - p[e + 1]); if (m < d) { d = m; r = o; at = i; q = [x, z]; } } for (const i of [at - 2, at]) if (Math.hypot(r.p[i] - q[0], r.p[i + 1] - q[1]) < 0.5) { q = [r.p[i], r.p[i + 1]]; at = -1; break; } if (at > 0) r.p.splice(at, 0, ...q); p[e] = q[0]; p[e + 1] = q[1]; } D.roads.push({ p, w: 4.4, k: 's', o: 0 }); }
for (const l of [D.buildings, D.roofs, D.amphis, D.areas, D.rails, D.roads]) for (const o of l as { p: number[] }[]) o.p = o.p.map((v) => v * K);
for (const r of D.roads) r.w *= 0.8; D.benches = D.benches.map((b) => b.map((v) => v * K)); D.bounds = WALL; /* the drawn wall replaces the university outline of the map */ join(TRACK);
D.buildings = D.buildings.filter((b) => !(b.k === 'res' && !b.n && polyArea(b.p) < 60 && GATES.some((g) => Math.hypot(b.p[0] - g.x, b.p[1] - g.z) < 16))); // the guard houses of the map: wall() builds better ones
// shrinking the map pushed a few sheds onto the roads
D.buildings = D.buildings.filter((b) => { if (b.n || polyArea(b.p) > 45) return true; const [x, z] = centroid(b.p); return !D.roads.some((r) => { if (r.k === 'f') return false; for (let i = 2; i < r.p.length; i += 2) { const [a, c] = nearestOnSeg(x, z, r.p[i - 2], r.p[i - 1], r.p[i], r.p[i + 1]); if (Math.hypot(a - x, c - z) < 1.2 || inPoly(b.p, a, c)) return true; } return false; }); });
export interface Amphi { l: string; p: number[]; cx: number; cz: number; door: [number, number]; ax: number; az: number }

// ---------- geometry accumulator ----------
class GB {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, c: THREE.Color) { this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, w); this.col.push(c.r, c.g, c.b); return this.pos.length / 3 - 1; }
  quad(a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, a, c, d); }
  walls(p: number[], y0: number, h: number | ((x: number, z: number) => number), tw: number, th: number, c: THREE.Color, minTile = 0) {
    const H = typeof h === 'number' ? () => h : h; let run = 0;
    for (let i = 0; i < p.length; i += 2) {
      const k = (i + 2) % p.length, x0 = p[i], z0 = p[i + 1], x1 = p[k], z1 = p[k + 1], l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.05) continue;
      const nx = (z1 - z0) / l, nz = -(x1 - x0) / l, ha = H(x0, z0), hb = H(x1, z1);
      let u0 = run / tw, u1 = (run + l) / tw;
      if (minTile) { const n = Math.max(minTile, Math.round(l / tw / minTile) * minTile); u0 = 0; u1 = l < tw * minTile * 0.5 ? l / tw : n; }
      const a = this.v(x0, y0, z0, nx, 0, nz, u0, 0, c), b = this.v(x0, ha, z0, nx, 0, nz, u0, (ha - y0) / th, c), d = this.v(x1, hb, z1, nx, 0, nz, u1, (hb - y0) / th, c), e = this.v(x1, y0, z1, nx, 0, nz, u1, 0, c);
      this.quad(a, b, d, e); run += l;
    }
  }
  cap(p: number[], h: number | ((x: number, z: number) => number), s: number, c: THREE.Color, up = true) {
    const H = typeof h === 'number' ? () => h : h, pts: THREE.Vector2[] = []; for (let i = 0; i < p.length; i += 2) pts.push(new THREE.Vector2(p[i], p[i + 1]));
    const f = THREE.ShapeUtils.triangulateShape(pts, []), b = this.pos.length / 3;
    for (const q of pts) this.v(q.x, H(q.x, q.y), q.y, 0, up ? 1 : -1, 0, q.x / s, q.y / s, c);
    for (const [i, j, k] of f) { const A = pts[i], B = pts[j], C = pts[k], cr = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x); if (cr > 0 === up) this.idx.push(b + i, b + k, b + j); else this.idx.push(b + i, b + j, b + k); }
  }
  ribbon(p: number[], w: number, y: number, vs: number) {
    const n = p.length / 2, c = new THREE.Color(1, 1, 1); let run = 0, pa = -1, pb = -1;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 2, b = Math.min(n - 1, i + 1) * 2; let dx = p[b] - p[a], dz = p[b + 1] - p[a + 1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (i) run += Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]);
      let m = 1; if (i && i < n - 1) { const ex = p[i * 2] - p[a], ez = p[i * 2 + 1] - p[a + 1], el = Math.hypot(ex, ez) || 1; m = 1 / Math.max(0.6, Math.abs((dx * ex + dz * ez) / el)); }
      const X = p[i * 2], Z = p[i * 2 + 1], ox = -dz * w * 0.5 * m, oz = dx * w * 0.5 * m;
      const u = this.v(X + ox, y, Z + oz, 0, 1, 0, 0, run / vs, c), v = this.v(X - ox, y, Z - oz, 0, 1, 0, 1, run / vs, c);
      if (i) this.idx.push(pa, u, v, pa, v, pb); pa = u; pb = v;
    }
  }
  disc(x: number, z: number, r: number, y: number, s: number) { const p: number[] = []; for (let i = 0; i < 12; i++) p.push(x + Math.cos((i / 12) * 6.283) * r, z + Math.sin((i / 12) * 6.283) * r); this.cap(p, y, s, new THREE.Color(1, 1, 1)); }
  box(x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, c: THREE.Color) {
    const s = Math.sin(yaw), k = Math.cos(yaw), p: number[] = []; for (const [a, b] of [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]) p.push(x + a * k + b * s, z - a * s + b * k);
    if (polyArea(p) < 0) { const o: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); this.walls(o, y, y + h, 4, 4, c); this.cap(o, y + h, 4, c); } else { this.walls(p, y, y + h, 4, 4, c); this.cap(p, y + h, 4, c); }
  }
  /** a slab sticking out of a wall: three sides and, for flat ones, top and bottom. x, z on the wall, n points out */
  rib(x: number, z: number, nx: number, nz: number, w: number, d: number, y0: number, y1: number, c: THREE.Color, caps = false) {
    const tx = -nz, tz = nx, a = w / 2, P = [[x + tx * a, z + tz * a], [x + tx * a + nx * d, z + tz * a + nz * d], [x - tx * a + nx * d, z - tz * a + nz * d], [x - tx * a, z - tz * a]];
    for (let i = 0; i < 3; i++) { const [p, q] = [P[i], P[i + 1]], n = i === 1 ? [nx, nz] : i ? [-tx, -tz] : [tx, tz], l = Math.hypot(q[0] - p[0], q[1] - p[1]) / 4, h = (y1 - y0) / 4; this.quad(this.v(p[0], y0, p[1], n[0], 0, n[1], 0, 0, c), this.v(p[0], y1, p[1], n[0], 0, n[1], 0, h, c), this.v(q[0], y1, q[1], n[0], 0, n[1], l, h, c), this.v(q[0], y0, q[1], n[0], 0, n[1], l, 0, c)); }
    if (caps) for (const [y, u] of [[y1, 1], [y0, -1]]) { const q = P.map((p) => this.v(p[0], y, p[1], 0, u, 0, p[0] / 4, p[1] / 4, c)); if (u > 0) this.quad(q[3], q[2], q[1], q[0]); else this.quad(q[0], q[1], q[2], q[3]); }
  }
  mesh(m: THREE.Material, cast = true) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setIndex(this.idx);
    const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; o.matrixAutoUpdate = false; return o;
  }
}

// ---------- collisions ----------
const CELL = 12;
export class Collide {
  private g = new Map<number, number[]>(); private s: number[] = []; private seen = new Uint32Array(0); private stamp = 0;
  private key = (a: number, b: number) => (a + 500) * 2000 + b + 500;
  add(p: number[], h: number, closed = true) {
    for (let i = 0; i < p.length - (closed ? 0 : 2); i += 2) {
      const k = (i + 2) % p.length, id = this.s.length / 5, x0 = p[i], z0 = p[i + 1], x1 = p[k], z1 = p[k + 1]; this.s.push(x0, z0, x1, z1, h);
      const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (CELL / 3)) || 1; let last = -1;
      for (let j = 0; j <= n; j++) { const K = this.key(Math.floor(lerp(x0, x1, j / n) / CELL), Math.floor(lerp(z0, z1, j / n) / CELL)); if (K === last) continue; last = K; let a = this.g.get(K); if (!a) this.g.set(K, (a = [])); if (!a.includes(id)) a.push(id); }
    }
    this.seen = new Uint32Array(this.s.length / 5);
  }
  /** push a circle out of walls. returns [x,z,hitNx,hitNz] */
  push(x: number, z: number, r: number, y = 0): [number, number, number, number] {
    let nx = 0, nz = 0;
    for (let it = 0; it < 3; it++) {
      let hit = false; const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), s = this.s;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of this.g.get(this.key(cx + a, cz + b)) || []) {
        if (s[i * 5 + 4] < y) continue; const [px, pz] = nearestOnSeg(x, z, s[i * 5], s[i * 5 + 1], s[i * 5 + 2], s[i * 5 + 3]), dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
        if (d < r) { if (d > 1e-4) { nx = dx / d; nz = dz / d; } else { nx = 1; nz = 0; } x = px + nx * (r + 0.001); z = pz + nz * (r + 0.001); hit = true; }
      }
      if (!hit) break;
    }
    return [x, z, nx, nz];
  }
  free(x: number, z: number, r: number) { const [a, b] = this.push(x, z, r); return Math.abs(a - x) + Math.abs(b - z) < 1e-3; }
  /** nearest hit fraction 0..1 of a 2D ray (1 = clear) */
  ray(x0: number, z0: number, x1: number, z1: number, minH = 0) {
    const dx = x1 - x0, dz = z1 - z0, n = Math.ceil(Math.hypot(dx, dz) / (CELL / 3)) || 1, s = this.s; let best = 1; this.stamp++;
    for (let j = 0; j <= n; j++) { const cx = Math.floor((x0 + (dx * j) / n) / CELL), cz = Math.floor((z0 + (dz * j) / n) / CELL);
      for (const i of this.g.get(this.key(cx, cz)) || []) { if (this.seen[i] === this.stamp || s[i * 5 + 4] < minH) continue; this.seen[i] = this.stamp;
        const ax = s[i * 5], az = s[i * 5 + 1], ex = s[i * 5 + 2] - ax, ez = s[i * 5 + 3] - az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
        const t = ((ax - x0) * ez - (az - z0) * ex) / den, u = ((ax - x0) * dz - (az - z0) * dx) / den; if (t > 0 && t < best && u >= 0 && u <= 1) best = t; } }
    return best;
  }
}

// ---------- road graph ----------
export class Graph {
  x: number[] = []; z: number[] = []; adj: number[][] = []; private ids = new Map<string, number>();
  node(x: number, z: number) { const k = x + ',' + z; let i = this.ids.get(k); if (i === undefined) { i = this.x.length; this.ids.set(k, i); this.x.push(x); this.z.push(z); this.adj.push([]); } return i; }
  add(p: number[], oneway = false) { for (let i = 2; i < p.length; i += 2) { if (crosses(p[i - 2], p[i - 1], p[i], p[i + 1])) continue; const a = this.node(p[i - 2], p[i - 1]), b = this.node(p[i], p[i + 1]); this.adj[a].push(b); if (!oneway) this.adj[b].push(a); } }
  /** forget the bits of road that the wall cut off from the rest. keep: the size of a piece that may stay alone */
  main(keep = 1e9) { const N = this.x.length, un: number[][] = Array.from({ length: N }, () => []); this.adj.forEach((l, i) => l.forEach((j) => { un[i].push(j); un[j].push(i); })); const id = new Int32Array(N).fill(-1), size: number[] = []; for (let s = 0; s < N; s++) { if (id[s] >= 0) continue; const q = [s]; id[s] = size.length; let n = 0; while (q.length) { const i = q.pop()!; n++; for (const j of un[i]) if (id[j] < 0) { id[j] = id[s]; q.push(j); } } size.push(n); } const k = size.indexOf(Math.max(...size)); for (let i = 0; i < N; i++) if (id[i] !== k && size[id[i]] < keep) this.adj[i] = []; }
  nearest(x: number, z: number) { let b = 0, d = 1e18; for (let i = 0; i < this.x.length; i++) { const e = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (e < d && this.adj[i].length) { d = e; b = i; } } return b; }
  within(x: number, z: number, r0: number, r1: number) { const o: number[] = []; for (let i = 0; i < this.x.length; i++) { const d = Math.hypot(this.x[i] - x, this.z[i] - z); if (d > r0 && d < r1 && this.adj[i].length) o.push(i); } return o; }
  path(x0: number, z0: number, x1: number, z1: number): number[] {
    const s = this.nearest(x0, z0), t = this.nearest(x1, z1), N = this.x.length, g = new Float64Array(N).fill(1e18), from = new Int32Array(N).fill(-1), heap: [number, number][] = [];
    const h = (i: number) => Math.hypot(this.x[i] - this.x[t], this.z[i] - this.z[t]);
    const put = (f: number, i: number) => { heap.push([f, i]); let c = heap.length - 1; while (c) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const r = heap[0], l = heap.pop()!; if (heap.length) { heap[0] = l; let c = 0; for (;;) { let m = c; const a = 2 * c + 1; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (a + 1 < heap.length && heap[a + 1][0] < heap[m][0]) m = a + 1; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return r; };
    g[s] = 0; put(h(s), s);
    while (heap.length) { const [, i] = pop(); if (i === t) break; for (const j of this.adj[i]) { const c = g[i] + Math.hypot(this.x[i] - this.x[j], this.z[i] - this.z[j]); if (c < g[j] - 1e-9) { g[j] = c; from[j] = i; put(c + h(j), j); } } }
    const o: number[] = [x1, z1]; if (g[t] > 1e17) return [x0, z0, x1, z1]; for (let i = t; i >= 0; i = from[i]) o.unshift(this.x[i], this.z[i]); return o;
  }
}

const FR: Record<string, string> = { 'Earth Sciences, Geography and Territorial Planning': 'des Sciences de la Terre', 'Process and Mechanical Engineering': 'de Génie Mécanique et Procédés', 'Civil Engineering': 'de Génie Civil', Chemistry: 'de Chimie', 'Electrical Engineering': 'de Génie Électrique', 'Biological Sciences': 'de Biologie', Physics: 'de Physique', 'Computer Science': 'd’Informatique', Mathematics: 'de Mathématiques' };
function frenchName(b: Bld) { const m = /^Faculty of (.*)$/.exec(b.n || ''); return m ? 'Faculté ' + (FR[m[1]] || m[1]) : b.k === 'buv' ? b.n || 'Buvette' : (b.n || 'Bloc pédagogique').split(/ - | \+ /)[0]; }
const EXTENT = { x0: -1000 * K, x1: 1060 * K, z0: -1040 * K, z1: 830 * K };
export class Campus {
  scene = new THREE.Scene(); solid = new Collide(); /** poles and round seats: they stop vehicles, people walk around them */ hard = new Collide(); cars = new Graph(); walk = new Graph(); all = new Graph(); amphis: Amphi[] = [];
  club: [number, number] = [84, 34]; shop: [number, number] = [0, 0];
  entries: { n: string; k: 'fac' | 'lib' | 'cafe'; x: number; z: number; nx: number; nz: number }[] = [];
  parking: { x: number; z: number; yaw: number }[] = []; tramPath: number[] = []; tramStop: [number, number] = [-38 * K, -922 * K];
  sun = new THREE.DirectionalLight(0xfff1d8, 3); hemi = new THREE.HemisphereLight(0xcfe4ff, 0x8a8058, 1.1); private night: THREE.MeshStandardMaterial[] = []; private sky: THREE.ShaderMaterial; private lamps: THREE.Points; private lampMat: THREE.PointsMaterial; map!: HTMLCanvasElement; readonly mapScale: number; readonly ext = EXTENT;
  private occ = new Map<string, Bld[]>();

  constructor(readonly quality: number) {
    this.mapScale = (quality ? 1.5 : 1) / K; const S = this.scene, R = seeded(7); S.fog = new THREE.Fog(0xcfdde6, 180, quality ? 900 : 520);
    const grassT = T.grass(), con = T.concrete(), pave = T.paving(), asp = T.asphalt(), road = T.roadMarked(), park = T.parkingTex();
    const vc = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, ...o });
    const flat = (map: THREE.Texture, k: number, o = {}) => vc({ map, ...(quality && map !== grassT ? { normalMap: T.relief(map, map === pave ? 3 : 1.6) } : {}), polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k * 4, roughness: 0.97, envMapIntensity: 0.45, ...o });
    // ground
    const g = new THREE.PlaneGeometry(4000, 4000); g.rotateX(-Math.PI / 2); const gu = g.attributes.uv; for (let i = 0; i < gu.count; i++) gu.setXY(i, gu.getX(i) * 180, gu.getY(i) * 180);
    const gMat = new THREE.MeshStandardMaterial({ map: grassT, color: 0xddd8cc, roughness: 1, envMapIntensity: 0.45 }); // three sizes of the same picture on top of each other, so nobody sees it repeat
    gMat.onBeforeCompile = (o) => { o.fragmentShader = o.fragmentShader.replace('#include <map_fragment>', 'vec3 g1=texture2D(map,vMapUv).rgb,g2=texture2D(map,vMapUv.yx*.173+.31).rgb,g3=texture2D(map,vMapUv*.021).rgb;diffuseColor.rgb*=g1*mix(vec3(1.),g2*4.2,.5)*mix(vec3(.6,.74,.62),vec3(1.06,.98,.92),smoothstep(.12,.34,g3.r));'); };
    const gm = new THREE.Mesh(g, gMat); gm.receiveShadow = true; S.add(gm);
    const W = new THREE.Color(1, 1, 1);
    // areas
    const aPark = new GB(), aPitch = new GB(), aBall = new GB(), aTrack = new GB();
    for (const a of D.areas) { const G = a.k === 'parking' ? aPark : a.k === 'track' ? aTrack : a.k.includes('basket') ? aBall : aPitch; G.cap(a.p, a.k === 'track' ? 0.02 : 0.03, a.k === 'parking' ? 9 : 8, W); if (a.k === 'parking') this.bays(a.p); }
    S.add(aPark.mesh(flat(park, 2), false), aTrack.mesh(flat(park, 1, { color: 0xc06a4a }), false), aPitch.mesh(flat(grassT, 2, { color: 0x9fdc8a }), false), aBall.mesh(flat(park, 2, { color: 0x6fa3c9 }), false));
    const lines = new GB(); for (const b of this.parking) for (const s of [-1.35, 1.35]) lines.box(b.x + Math.cos(b.yaw) * s, 0.035, b.z - Math.sin(b.yaw) * s, 0.12, 0.01, 4.8, b.yaw, W); S.add(lines.mesh(vc({ color: 0xe8e4d6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -20 }), false));
    // roads
    const rF = new GB(), rS = new GB(), rM = new GB();
    for (const r of D.roads) { const G = r.k === 'f' ? rF : r.k === 's' ? rS : rM; G.ribbon(r.p, r.w, r.k === 'f' ? 0.045 : r.k === 's' ? 0.055 : 0.065, r.k === 'm' ? 12 : r.w); if (r.k !== 'm') for (const i of [0, r.p.length - 2]) G.disc(r.p[i], r.p[i + 1], r.w / 2, r.k === 'f' ? 0.044 : 0.054, r.w);
      (r.k === 'f' ? this.walk : this.cars).add(r.p, r.k === 'm' && !!r.o); if (r.k === 's') this.walk.add(r.p); this.all.add(r.p); }
    this.cars.main(); this.all.main(); this.walk.main(14);
    S.add(rF.mesh(flat(pave, 3), false), rS.mesh(flat(asp, 5), false), rM.mesh(flat(road, 7), false));
    // buildings
    const fac = T.facFacade(), res = T.resFacade(), lib = T.libFacade(), ind = T.indFacade(), front = T.storeFront();
    const em = (f: ReturnType<typeof T.facFacade>) => { const m = vc({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 0, ...(quality ? { normalMap: f.normal, roughnessMap: f.surf, metalnessMap: f.surf, roughness: 1, metalness: 1 } : { roughness: 0.75 }) }); this.night.push(m); return m; };
    const mFac = em(fac), mRes = em(res), mLib = em(lib), mInd = vc({ map: ind.map, normalMap: ind.normal, roughness: 0.55, metalness: 0.3 }), mCon = vc({ map: con, ...(quality ? { normalMap: T.relief(con, 1.4) } : {}) }), mDark = em(front), mFlat = vc({ roughness: 0.95 });
    const B: Record<string, GB> = { fac: new GB(), res: new GB(), lib: new GB(), ind: new GB(), con: new GB(), dark: new GB(), flat: new GB() }, ribs = new GB(), balc = new GB(), cols: [number, number][] = [];
    const white = new THREE.Color(0xf2eee4), roofC = new THREE.Color(0xb9b2a2), tint = () => new THREE.Color().setHSL(0.08 + R() * 0.05, 0.12 + R() * 0.25, 0.8 + R() * 0.16);
    for (const b of D.buildings) {
      const [cx, cz] = centroid(b.p); for (let i = Math.floor(cx / 60) - 3; i <= Math.floor(cx / 60) + 3; i++) for (let j = Math.floor(cz / 60) - 3; j <= Math.floor(cz / 60) + 3; j++) { const K = i + ',' + j; let a = this.occ.get(K); if (!a) this.occ.set(K, (a = [])); a.push(b); }
      const area = polyArea(b.p);
      if (b.k === 'fac' && b.h > 6 && area > 290 && b.p.length < 170) { // Niemeyer: long white volumes floating on pilotis
        const inner = offsetPoly(b.p, -1.5), ok = polyArea(inner) > area * 0.5, base = ok ? inner : b.p, H = Math.max(b.h, 8);
        this.solid.add(base, H); B.dark.walls(base, 0, 3.4, 6, 3.4, W, 1); B.fac.walls(b.p, 3.4, H, 12, 3.5, white, 1); this.depth(b.p, ribs, 3.4, H, 'fac', white); B.con.cap(b.p, 3.4, 4, white, false);
        const rim = offsetPoly(b.p, 0.35); B.con.walls(rim, H - 0.2, H + 0.75, 4, 4, white); B.con.cap(rim, H + 0.75, 4, roofC); B.con.cap(rim, H - 0.2, 4, white, false);
        if (ok) this.along(offsetPoly(b.p, -0.5), 5, (x, z) => cols.push([x, z])); continue;
      }
      this.solid.add(b.p, b.h); const c = tint();
      if (b.k === 'aud') { // sculptural wedge auditorium
        const far = this.farAxis(b.p, cx, cz), h = (x: number, z: number) => 5 + 9 * clamp(((x - cx) * far[0] + (z - cz) * far[1]) / far[2] / 2 + 0.5); B.con.walls(b.p, 0, h, 4, 4, white); B.con.cap(b.p, h, 4, white); continue;
      }
      const G = b.k === 'lib' ? B.lib : b.k === 'fac' || b.k === 'rec' ? B.fac : b.k === 'ind' ? B.ind : b.k === 'res' && b.h > 4.5 ? B.res : B.flat;
      const [tw, th] = G === B.lib ? [6, 3.7] : G === B.fac ? [12, 3.5] : G === B.ind ? [6, 4.5] : [8, 3.1], H = G === B.lib ? 11.1 : b.h;
      if (b.k === 'mosq') c.set(0xf7f3e8); if (b.k === 'buv') c.setHSL(R(), 0.45, 0.62);
      G.walls(b.p, 0, H, tw, th, G === B.fac || G === B.lib ? white : c, G === B.flat ? 0 : 1); if (G === B.fac || G === B.lib || (G === B.res && Math.hypot(cx - 60, cz) < 330)) this.depth(b.p, G === B.res ? balc : ribs, 0, H, G === B.lib ? 'lib' : G === B.res ? 'res' : 'fac', G === B.res ? c.clone().multiplyScalar(0.86) : white);
      if (area > 22) { const rim = offsetPoly(b.p, 0.25); B.con.walls(rim, H - 0.1, H + 0.6, 4, 4, white); B.con.cap(rim, H + 0.6, 4, roofC); } else B.con.cap(b.p, H, 4, roofC);
      if (b.k === 'buv') { const r = offsetPoly(b.p, 1.6); B.flat.walls(r, 2.7, 3, 4, 4, c); B.flat.cap(r, 3, 4, c); B.flat.cap(r, 2.7, 4, c, false); }
      if (b.k === 'mosq') { B.flat.box(cx, b.h, cz, 2.2, 8, 2.2, 0.6, c); const d = new THREE.Mesh(new THREE.SphereGeometry(3, 24, 12, 0, 6.3, 0, 1.57), new THREE.MeshStandardMaterial({ color: 0x3f8f6b, roughness: 0.4 })); d.position.set(cx + 4, b.h + 0.4, cz); d.castShadow = true; S.add(d); }
      if (G === B.res && area > 33 && R() < 0.8) for (let k = 0; k < 2; k++) { const i = ((R() * b.p.length) / 2 | 0) * 2, x = lerp(b.p[i], cx, 0.35), z = lerp(b.p[i + 1], cz, 0.35); B.flat.box(x, H + 0.5, z, 1.5, 1.3, 1.5, R() * 3, new THREE.Color(R() < 0.5 ? 0x3f6fa8 : 0xd8d4c8)); }
    }
    const B0: Bld[] = D.buildings.filter((b) => inPoly(D.bounds, ...centroid(b.p)) && (b.k === 'lib' || b.k === 'buv' || b.k === 'rec' || (b.k === 'fac' && !/omnisport|Animalerie|Magasin|Archives|archives|Médecine|Chalets/.test(b.n || '') && polyArea(b.p) > 70)));
    // covered passages ("le serpent")
    for (const r of D.roofs) { const big = polyArea(r.p) > 72, h = big ? 4.1 : 2.7; B.con.walls(r.p, h, h + (big ? 0.7 : 0.18), 4, 4, white); B.con.cap(r.p, h + (big ? 0.7 : 0.18), 4, roofC); B.con.cap(r.p, h, 4, white, false); if (big) this.along(offsetPoly(r.p, -0.7), 7, (x, z) => { if (this.solid.free(x, z, 0.6)) cols.push([x, z]); }); }
    // amphitheatres: windowless concrete wedges rising out of the ground
    const pass = D.roofs.filter((r) => r.n.includes('amphi'));
    for (const a of D.amphis) {
      const [cx, cz] = centroid(a.p); let bx = 0, bz = 0, bd = 1e9; for (const r of pass) for (let i = 0; i < r.p.length; i += 2) { const k = (i + 2) % r.p.length, [x, z] = nearestOnSeg(cx, cz, r.p[i], r.p[i + 1], r.p[k], r.p[k + 1]), d = Math.hypot(x - cx, z - cz); if (d < bd) { bd = d; bx = x; bz = z; } }
      let ax = cx - bx, az = cz - bz; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l; let m0 = 1e9, m1 = -1e9; for (let i = 0; i < a.p.length; i += 2) { const t = (a.p[i] - cx) * ax + (a.p[i + 1] - cz) * az; m0 = Math.min(m0, t); m1 = Math.max(m1, t); }
      const big = polyArea(a.p) > 180 ? 1.3 : 1, h = (x: number, z: number) => 3.7 + 4.4 * big * Math.pow(clamp(((x - cx) * ax + (z - cz) * az - m0) / (m1 - m0)), 1.3);
      B.con.walls(a.p, 0, h, 4, 4, W); B.con.cap(a.p, h, 4, W); const lip = offsetPoly(a.p, 0.3); B.con.walls(lip, 0, 0.5, 4, 4, white); B.con.cap(lip, 0.5, 4, white); this.solid.add(a.p, 5);
      // door on the passage side
      let t = 0; while (inPoly(a.p, cx - ax * t, cz - az * t) && t < 40) t += 0.1; const dx = cx - ax * t, dz = cz - az * t, yaw = Math.atan2(-ax, -az);
      this.ways.push({ id: 'amphi-' + a.l, n: 'Amphi ' + a.l, x: dx - ax * 0.1, z: dz - az * 0.1, nx: -ax, nz: -az, w: 2.2, h: 2.45, hue: 5, leaf: 0x7a4a2c, open: 0 }); this.frame(B.con, dx - ax * 0.1, dz - az * 0.1, -ax, -az, 2.2, 2.45, white, 1.5);
      this.amphis.push({ l: a.l, p: a.p, cx, cz, ax, az, door: [dx - ax * 1.7, dz - az * 1.7] });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: this.letter(a.l), transparent: true })); sign.position.set(dx - ax * 0.6, 3.62, dz - az * 0.6); sign.rotation.y = yaw; S.add(sign);
      const bk = sign.clone(); bk.scale.setScalar(2.4); let q = 0; while (inPoly(a.p, cx + ax * q, cz + az * q) && q < 40) q += 0.1; bk.position.set(cx + ax * (q + 0.12), 4.6, cz + az * (q + 0.12)); bk.rotation.y = yaw + Math.PI; S.add(bk);
    }
    this.amphis.sort((a, b) => a.l.localeCompare(b.l));
    S.add(B.fac.mesh(mFac), B.res.mesh(mRes), B.lib.mesh(mLib), B.ind.mesh(mInd), B.con.mesh(mCon), B.dark.mesh(mDark), B.flat.mesh(mFlat));
    for (let i = cols.length; i--;) if (this.ways.some((q) => { const a = cols[i][0] - q.x, b = cols[i][1] - q.z; return Math.abs(a * q.nz - b * q.nx) < 1.7 && a * q.nx + b * q.nz > 0 && a * q.nx + b * q.nz < 5; })) cols.splice(i, 1);
    const cg = new THREE.CylinderGeometry(0.24, 0.32, 3.6, 8); cg.translate(0, 1.8, 0); const ci = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.9 }), cols.length), M = new THREE.Matrix4(); cols.forEach(([x, z], i) => ci.setMatrixAt(i, M.makeScale(1, 1.15, 1).setPosition(x, 0, z))); ci.castShadow = true; ci.receiveShadow = true; S.add(ci);
    this.wall(mCon, mFlat);
    this.entrances(B0); for (const j of this.jobs) j(); this.jobs = []; S.add(ribs.mesh(mCon), balc.mesh(mFlat)); this.doors = new Doors(S, this.ways, (x, z) => this.solid.free(x, z, 0.35)); // benches, lamps
    const bg = new THREE.TorusGeometry(1.8, 0.24, 6, 20, 5); bg.rotateX(Math.PI / 2); bg.scale(1, 1.1, 1); bg.translate(0, 0.42, 0); const bi = new THREE.InstancedMesh(bg, new THREE.MeshStandardMaterial({ map: con, roughness: 0.9 }), D.benches.length); D.benches.forEach(([x, z], i) => bi.setMatrixAt(i, M.makeRotationY(i * 1.7).setPosition(x, 0, z))); bi.castShadow = true; S.add(bi);
    D.benches.forEach(([x, z], i) => { const p: number[] = []; for (let j = 0; j <= 12; j++) { const a = (j / 12) * 5 + i * 1.7; p.push(x + Math.cos(a) * 1.8, z + Math.sin(a) * 1.8); } this.hard.add(p, 0.6, false); });
    const lp: number[] = []; for (const r of D.roads) if (r.k !== 'f') this.along(r.p, 26, (x, z, dx, dz) => { const X = x - dz * (r.w / 2 + 1), Z = z + dx * (r.w / 2 + 1); if (this.solid.free(X, Z, 0.8) && !this.nearRoad(X, Z, 0.3)) lp.push(X, Z); }, false); const far = lp.length; const lit = (x: number, z: number, d: number) => { for (let i = 0; i < lp.length; i += 2) if (Math.hypot(lp[i] - x, lp[i + 1] - z) < d) return true; return false; }; for (const r of D.roads) if (r.k === 'f') this.along(r.p, 13, (x, z, dx, dz) => { const X = x - dz * (r.w / 2 + 0.7), Z = z + dx * (r.w / 2 + 0.7); if (Math.hypot(X - 90, Z) < 230 && !lit(X, Z, 15) && this.solid.free(X, Z, 0.7) && !this.nearRoad(X, Z, 0.25)) lp.push(X, Z); }, false);
    // tall lamps along the roads, small round ones along the footpaths
    const pp: number[] = [], post = (a: THREE.BufferGeometry[], from: number, to: number) => { for (const [k, g] of a.entries()) { const im = new THREE.InstancedMesh(g, k ? this.bulb : new THREE.MeshStandardMaterial({ color: 0x3b4247, roughness: 0.5, metalness: 0.4 }), (to - from) / 2); for (let i = from; i < to; i += 2) im.setMatrixAt((i - from) / 2, M.makeRotationY(i * 1.3).setPosition(lp[i], 0, lp[i + 1])); im.castShadow = !k && quality > 0; S.add(im); } };
    const lathe = (q: number[][], n = 7) => new THREE.LatheGeometry(q.map((v) => new THREE.Vector2(v[0], v[1])), n); post([lathe([[0.16, 0], [0.13, 0.5], [0.07, 0.6], [0.05, 6.4], [0.34, 6.52], [0.36, 6.62], [0.001, 6.72]]), new THREE.CylinderGeometry(0.29, 0.29, 0.05, 10).translate(0, 6.5, 0)], 0, far); post([lathe([[0.12, 0], [0.1, 0.3], [0.045, 0.36], [0.04, 2.85], [0.13, 2.9], [0.13, 2.96]]), new THREE.SphereGeometry(0.2, 12, 9).translate(0, 3.13, 0)], far, lp.length);
    for (let i = 0; i < lp.length; i += 2) { pp.push(lp[i], i < far ? 6.45 : 3.13, lp[i + 1]); this.hard.add([lp[i] - 0.03, lp[i + 1], lp[i] + 0.03, lp[i + 1]], 3, false); } this.posts = pp;
    { const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), w = this.ways.filter((q) => !q.dead), im = new THREE.InstancedMesh(g, this.spill, pp.length / 3 + w.length), Q = new THREE.Vector3(); for (let i = 0; i < pp.length; i += 3) { const s = pp[i + 1] > 5 ? 15 : 8.5; im.setMatrixAt(i / 3, M.makeScale(s, 1, s).setPosition(pp[i], 0.085, pp[i + 2])); } w.forEach((q, i) => im.setMatrixAt(pp.length / 3 + i, M.makeRotationY(Math.atan2(q.nx, q.nz)).scale(Q.set(4.4, 1, 5.2)).setPosition(q.x + q.nx * 1.5, 0.09, q.z + q.nz * 1.5))); im.renderOrder = 2; im.frustumCulled = false; S.add(im); this.pools = im; }
    if (quality) for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffd09a, 0, 17, 1.7); this.bulbs.push(l); S.add(l); }
    this.lampMat = new THREE.PointsMaterial({ color: 0xffcf8a, size: quality ? 1.1 : 2.4, map: T.canvasTex(64, 64, (c) => { const q = c.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(0.12, 'rgba(255,240,200,.6)'); q.addColorStop(0.4, 'rgba(255,215,150,.14)'); q.addColorStop(1, 'rgba(255,200,120,0)'); c.fillStyle = q; c.fillRect(0, 0, 64, 64); }, false), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    this.lamps = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)), this.lampMat); this.lamps.frustumCulled = false; S.add(this.lamps);
    this.trees(quality ? 1250 : 550, R); if (quality) this.lawn = new Lawn(S, quality, (x, z) => !this.nearRoad(x, z, 0.35) && !this.inside(x, z) && !this.paved(x, z)); this.rails();
    // light & sky
    const s = this.sun; s.castShadow = true; s.shadow.mapSize.setScalar(quality > 1 ? 4096 : 2048); const cam = s.shadow.camera; const e = quality ? 90 : 60; cam.left = cam.bottom = -e; cam.right = cam.top = e; cam.near = 10; cam.far = 420; s.shadow.bias = -0.0004; s.shadow.normalBias = 0.06; S.add(s, s.target, this.hemi);
    this.sky = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { moon: { value: new THREE.Vector3(-0.4, 0.42, -0.6).normalize() }, sun: { value: new THREE.Vector3(0, 1, 0) }, top: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, night: { value: 0 }, t: { value: 0 } },
      vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
      fragmentShader: `varying vec3 d;uniform vec3 sun,top,bot,glow,moon;uniform float night,t;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p*=2.1;a*=.5;}return s;}
void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(bot,top,pow(smoothstep(.0,1.,y),.42)*smoothstep(-.01,.16,v.y));float s=max(dot(v,sun),0.);c+=glow*(pow(s,5.)*.22+pow(s,40.)*.35+pow(s,400.)*.8);float disc=smoothstep(.9994,.9998,s)*(1.-night);
if(v.y>.015){vec2 q=v.xz/(v.y+.12)*1.25+t*.004;float f=fb(q),k=smoothstep(.47,.8,f)*smoothstep(.015,.17,v.y),e=fb(q+sun.xz/(abs(sun.y)+.35)*.16),b=clamp(.62+(f-e)*3.2,0.,1.);
vec3 cl=mix(mix(top,bot,.55)*.85,vec3(1.08,1.04,1.)+glow*.55,b);cl=mix(cl,mix(bot,vec3(.1,.12,.17),.5)*(.5+b),night);cl+=glow*pow(s,8.)*(1.-k)*1.2;c=mix(c,cl,k*.88);disc*=1.-k;
vec2 g=floor(v.xz/(v.y+.3)*220.);float st=h(g);c+=night*step(.9968,st)*(.35+.9*h(g+7.))*(.75+.25*sin(t*3.+st*900.))*(1.-k)*smoothstep(.02,.2,v.y);
float m=dot(v,moon);c+=night*(1.-k*.8)*(smoothstep(.99925,.9994,m)*vec3(2.4,2.3,2.)*(.75+.35*n(v.xy*90.))+vec3(.3,.36,.5)*pow(max(m,0.),300.)*.6);}
c+=glow*disc*14.;float az=atan(v.x,v.z),hl=.012+.03*n(vec2(az*3.+9.,1.))+.012*n(vec2(az*13.,4.));c=mix(c,mix(bot,mix(vec3(.2,.27,.33),vec3(.012,.018,.032),night),.34),smoothstep(hl+.0025,hl-.0025,v.y));
gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.sky); dome.frustumCulled = false; dome.renderOrder = -10; S.add(dome); const d2 = dome.clone(); this.domes.add(d2); { const gr = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2), this.under); gr.position.y = -4; this.domes.add(gr); }
    this.drawMap();
  }
  ways: Way[] = []; doors!: Doors;
  /** what makes a doorway: posts, a roof slab, a step and a mat */
  private frame(G: GB, x: number, z: number, nx: number, nz: number, w: number, h: number, c: THREE.Color, roof = 1.15) { const yaw = Math.atan2(nx, nz), dark = new THREE.Color(0x3a3530); for (const s of [-1, 1]) G.box(x + nz * s * (w / 2 + 0.09), 0, z - nx * s * (w / 2 + 0.09), 0.18, h + 0.12, 0.44, yaw, c); G.box(x, h, z, w + 0.36, 0.14, 0.44, yaw, c); if (roof) G.box(x + (nx * roof) / 2, h + 0.14, z + (nz * roof) / 2, w + 0.9, 0.13, roof, yaw, c); G.box(x + nx * 0.62, 0, z + nz * 0.62, w + 0.5, 0.035, 1.05, yaw, c.clone().multiplyScalar(0.72)); G.box(x + nx * 0.66, 0.035, z + nz * 0.66, w * 0.72, 0.012, 0.62, yaw, dark); }
  /** real depth on the walls: concrete fins, sun shades and balconies, in line with the painted windows */
  private jobs: (() => void)[] = [];
  private depth(...a: Parameters<Campus['relief']>) { this.jobs.push(() => this.relief(...a)); }
  private relief(p: number[], G: GB, y0: number, H: number, k: 'fac' | 'lib' | 'res', c: THREE.Color) {
    const [tw, th] = k === 'fac' ? [12, 3.5] : k === 'lib' ? [6, 3.7] : [8, 3.1], per = k === 'fac' ? 8 : 4; for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length, dx = p[j] - p[i], dz = p[j + 1] - p[i + 1], l = Math.hypot(dx, dz); if (l < 1.2) continue; const nx = dz / l, nz = -dx / l, tiles = l < tw * 0.5 ? l / tw : Math.max(1, Math.round(l / tw)), one = l / tiles, at = (t: number): [number, number] => [p[i] + (dx * t) / l, p[i + 1] + (dz * t) / l], fl = Math.floor((H - y0) / th + 0.05); const gaps = y0 < 1 ? this.ways.filter((q) => { const s = (q.x - p[i]) * dx / l + (q.z - p[i + 1]) * dz / l; return s > 0 && s < l && Math.abs((q.x - p[i]) * nx + (q.z - p[i + 1]) * nz) < 0.5; }).map((q) => [((q.x - p[i]) * dx + (q.z - p[i + 1]) * dz) / l, q.id === 'shop' ? 2.5 : 1.75]).sort((a, b) => a[0] - b[0]) : [];
      if (k === 'res') { for (let n = 0; n < tiles - 0.9; n++) for (let f = 0; f < fl; f++) { const [x, z] = at(one * (n + 0.742)); G.rib(x, z, nx, nz, one * 0.42, 0.85, y0 + f * th + 0.28, y0 + f * th + 1.24, c, true); } continue; }
      for (let t = one * (k === 'fac' ? 0.004 : 0.018); t < l; t += one / per) { const g = gaps.find((o) => Math.abs(o[0] - t) < o[1]); if (g && H - y0 < 4.5) continue; const [x, z] = at(t); G.rib(x, z, nx, nz, k === 'fac' ? 0.17 : 0.24, k === 'fac' ? 0.34 : 0.55, g ? 3.45 : y0 + (k === 'fac' ? 0.1 : 0), H - 0.05, c); }
      if (k === 'fac') for (let f = 0; f < fl; f++) { let from = 0; for (const [s, w] of [...(f ? [] : gaps), [l, 0]]) { const e = s - w, L = e - from, [x, z] = at(from + L / 2); from = s + w; if (L < 0.2) continue; G.rib(x, z, nx, nz, L, 0.42, y0 + f * th + 2.84, y0 + f * th + 2.98, c, true); G.rib(x, z, nx, nz, L, 0.14, y0 + f * th + 0.68, y0 + f * th + 0.8, c, true); } }
    }
  }
  /** walk-in doors: placed on the wall facing the nearest footpath */
  private entrances(list: Bld[]) {
    const G = new GB(), fr = new THREE.Color(0xf2eee4); for (const b of list) {
      const area = polyArea(b.p), inner = offsetPoly(b.p, -1.5), pil = b.k === 'fac' && b.h > 6 && area > 290 && b.p.length < 170 && polyArea(inner) > area * 0.5, p = pil ? inner : b.p; let best: [number, number, number, number] | null = null, bd = 1e9;
      for (let i = 0; i < p.length; i += 2) { const k = (i + 2) % p.length, dx = p[k] - p[i], dz = p[k + 1] - p[i + 1], l = Math.hypot(dx, dz); if (l < (b.k === 'buv' ? 1.8 : 3)) continue; const nx = dz / l, nz = -dx / l, n = Math.max(1, Math.round(l / 9)); for (let j = 0; j < n; j++) { const t = (j + 0.5) / n, x = p[i] + dx * t, z = p[i + 1] + dz * t, ox = x + nx * 1.4, oz = z + nz * 1.4; if (!this.solid.free(ox, oz, 0.7) || inPoly(p, ox, oz)) continue; const w = this.walk.nearest(ox, oz), d = Math.hypot(this.walk.x[w] - ox, this.walk.z[w] - oz) + (this.solid.ray(ox, oz, this.walk.x[w], this.walk.z[w]) < 1 ? 30 : 0); if (d < bd) { bd = d; best = [x, z, nx, nz]; } } }
      if (!best) continue; const [x, z, nx, nz] = best, yaw = Math.atan2(nx, nz), n = frenchName(b); this.ways.push({ id: 'in', n, x, z, nx, nz, w: 1.9, h: 2.35, hue: b.k === 'lib' ? 1 : b.k === 'buv' ? 2 : 0, leaf: b.k === 'buv' ? 0xb5402f : b.k === 'lib' ? 0x6d4524 : 0x8a5632, open: 0 }); this.frame(G, x, z, nx, nz, 1.9, 2.35, fr); const s = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 0.42), new THREE.MeshBasicMaterial({ map: T.canvasTex(512, 86, (c) => { c.fillStyle = b.k === 'buv' ? '#c33b2e' : '#1d4f8c'; c.fillRect(0, 0, 512, 86); c.fillStyle = '#fff'; c.font = '40px Anton, Impact'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, 256, 46, 490); }, false) })); s.position.set(x + nx * 0.42, 2.8, z + nz * 0.42); s.position.y = 2.92; s.rotation.y = yaw; this.scene.add(s); if (n.startsWith('Salles paires (100')) for (const o of [5, -5, 7, -7, 4, -4]) { const cx = x + nz * o, cz = z - nx * o; if (!this.solid.free(cx + nx * 1.2, cz + nz * 1.2, 0.6) || inPoly(p, cx + nx * 0.3, cz + nz * 0.3) || !inPoly(p, cx - nx * 0.3, cz - nz * 0.3)) continue; this.ways.push({ id: 'celec', n: 'CELEC Club', x: cx, z: cz, nx, nz, w: 1.9, h: 2.35, hue: 3, leaf: 0x24509b, open: 0 }); this.frame(G, cx, cz, nx, nz, 1.9, 2.35, fr); this.club = [cx + nx * 1.2, cz + nz * 1.2]; break; }
      if (n.startsWith('Salles paires (100')) for (const o of [11, -11, 13, -13, 15, -15, 9, -9, 18, -18]) { const cx = x + nz * o, cz = z - nx * o, side = (k: number) => inPoly(p, cx + nz * k - nx * 0.3, cz - nx * k - nz * 0.3) && !inPoly(p, cx + nz * k + nx * 0.3, cz - nx * k + nz * 0.3); if (Math.hypot(cx - this.club[0], cz - this.club[1]) < 5.5 || !this.solid.free(cx + nx * 1.4, cz + nz * 1.4, 0.7) || !side(-2) || !side(2)) continue; const red = new THREE.Color(0xc8432f), cr = new THREE.Color(0xf6f3ea); this.ways.push({ id: 'shop', n: 'Superette Les 200', x: cx, z: cz, nx, nz, w: 1.9, h: 2.35, hue: 4, leaf: 0x2f6f86, open: 0 }); this.frame(G, cx, cz, nx, nz, 1.9, 2.35, fr, 0); for (let i = 0; i < 8; i++) G.box(cx + nz * (i - 3.5) * 0.55 + nx * 0.55, 2.45, cz - nx * (i - 3.5) * 0.55 + nz * 0.55, 0.55, 0.12, 1.3, yaw, i % 2 ? cr : red); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) G.box(cx + nz * s * 1.55 + nx * 0.45, i * 0.32, cz - nx * s * 1.55 + nz * 0.45, 0.6 - i * 0.1, 0.3, 0.45, yaw, new THREE.Color([0xf2b22c, 0x3fae5a, 0xe0442e][i]));
        const g = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.75), new THREE.MeshBasicMaterial({ map: T.canvasTex(880, 150, (q) => { q.fillStyle = '#c8432f'; q.fillRect(0, 0, 880, 150); q.fillStyle = '#ffd84a'; q.font = '88px Anton, Impact'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('SUPERETTE LES 200', 440, 80, 840); }, false) })); g.position.set(cx + nx * 0.4, 3.05, cz + nz * 0.4); g.rotation.y = yaw; this.scene.add(g); this.shop = [cx + nx * 1.7, cz + nz * 1.7]; break; } this.entries.push({ n, k: b.k === 'lib' ? 'lib' : b.k === 'buv' ? 'cafe' : 'fac', x: x + nx * 1.1, z: z + nz * 1.1, nx, nz });
    } this.scene.add(G.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })));
  }
  /** the outer wall and its gates: nobody gets in anywhere else */
  private wall(con: THREE.Material, flat: THREE.Material) {
    const G = new GB(), W = new GB(), C = (h: number) => new THREE.Color(h), white = C(0xece6d8), base = C(0xb0793f), cope = C(0xcfc6b4), pil = C(0xd9d0bd), wire = C(0x4c5055), green = C(0x2f7d55), bp = WALL;
    for (let i = 0; i < bp.length; i += 2) {
      const k = (i + 2) % bp.length, x0 = bp[i], z0 = bp[i + 1], L = Math.hypot(bp[k] - x0, bp[k + 1] - z0), ux = (bp[k] - x0) / L, uz = (bp[k + 1] - z0) / L, yaw = Math.atan2(ux, uz), cut: [number, number][] = [[0, 0]];
      for (const g of GATES) { const t = (g.x - x0) * ux + (g.z - z0) * uz; if (t > 0 && t < L && Math.abs((g.x - x0) * uz - (g.z - z0) * ux) < 1.5) cut.push([t - g.hw, t + g.hw]); } cut.sort((a, b) => a[0] - b[0]); cut.push([L, L]);
      for (let c = 1; c < cut.length; c++) { const a = cut[c - 1][1], l = cut[c][0] - a; if (l < 0.1) continue; this.solid.add([x0 + ux * a, z0 + uz * a, x0 + ux * (a + l), z0 + uz * (a + l)], 2.5, false); const n = Math.max(1, Math.round(l / 5)), w = l / n;
        for (let j = 0; j < n; j++) { const m = a + (j + 0.5) * w, x = x0 + ux * m, z = z0 + uz * m; if (this.inside(x, z)) continue; const near = GATES.some((g) => Math.hypot(g.x - x, g.z - z) < 32); G.box(x, 0, z, 0.24, 0.55, w, yaw, near ? green : base); G.box(x, 0.55, z, 0.2, 1.75, w, yaw, white); G.box(x, 2.3, z, 0.4, 0.12, w, yaw, cope); G.box(x - ux * w / 2, 0, z - uz * w / 2, 0.42, 2.62, 0.42, yaw, pil); for (const y of [2.62, 2.84]) W.box(x, y, z, 0.03, 0.03, w, yaw, wire); W.box(x - ux * w / 2, 2.6, z - uz * w / 2, 0.06, 0.34, 0.06, yaw, wire); } }
    }
    for (const g of GATES) {
      const box = (f: number, r: number, y: number, w: number, h: number, d: number, c: THREE.Color, hard = false) => { const [x, z] = g.at(f, r); G.box(x, y, z, w, h, d, g.yaw, c); if (hard) { const p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => g.at(f + (b * d) / 2, r + (a * w) / 2)); this.solid.add(p, h + y); } }, H = g.car ? 4.9 : 3.5, e = g.hw + 0.75;
      for (const s of [-1, 1]) { box(0, s * e, 0, 1.5, H, 1.5, white, true); box(0, s * e, 0, 1.6, 0.6, 1.6, green); } box(0, 0, H, e * 2 + 1.5, 1.25, 1.1, white); box(0, 0, H + 1.25, e * 2 + 2.1, 0.18, 1.7, green);
      const sign = T.canvasTex(1024, 128, (q) => { q.fillStyle = '#17512f'; q.fillRect(0, 0, 1024, 128); q.fillStyle = '#fff'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = '66px Anton, Impact'; q.fillText('U.S.T.H.B', 230, 68, 380); q.font = 'bold 58px "Noto Naskh Arabic", "Noto Sans Arabic", Arial, sans-serif'; q.fillText('جامعة هواري بومدين', 725, 64, 540); }, false), sm = new THREE.MeshStandardMaterial({ map: sign, roughness: 0.6, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.25 });
      for (const s of [0, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(e * 2 + 0.6, (e * 2 + 0.6) / 8), sm), [x, z] = g.at(s ? -0.57 : 0.57, 0); m.position.set(x, H + 0.62, z); m.rotation.y = g.yaw + s * Math.PI; this.scene.add(m); }
      const by = g.hw + 3.4; box(4, by, 0, 2.6, 1, 2.6, white, true); box(4, by, 1, 2.45, 1.05, 2.45, C(0x2c4a5a)); box(4, by, 2.05, 3.3, 0.2, 3.3, green); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(4 + a * 1.2, by + b * 1.2, 1, 0.16, 1.05, 0.16, white); // guard post
      const paint = T.canvasTex(512, 160, (q) => { q.fillStyle = '#f5c518'; q.fillRect(0, 0, 512, 26); q.font = '92px Anton, Impact'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('STOP · CARTE', 256, 98, 500); }, false), pm = new THREE.Mesh(new THREE.PlaneGeometry(g.hw * 1.8, g.hw * 0.56), new THREE.MeshStandardMaterial({ map: paint, transparent: true, polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -40 })), [px, pz] = g.at(-3.4, 0); pm.rotation.set(-Math.PI / 2, 0, g.yaw + Math.PI, 'YXZ'); pm.rotation.set(-Math.PI / 2, g.yaw + Math.PI, 0, 'YXZ'); pm.position.set(px, 0.085, pz); pm.receiveShadow = true; this.scene.add(pm);
    }
    this.scene.add(G.mesh(con), W.mesh(flat, false));
  }
  private letter(l: string) { return T.canvasTex(128, 128, (c) => { c.fillStyle = '#1d4f8c'; c.beginPath(); c.arc(64, 64, 60, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 5; c.stroke(); c.fillStyle = '#fff'; c.font = 'bold 84px Anton, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(l, 64, 69); }, false); }
  private farAxis(p: number[], cx: number, cz: number): [number, number, number] { let b: [number, number, number] = [1, 0, 1]; for (let i = 0; i < p.length; i += 2) { const d = Math.hypot(p[i] - cx, p[i + 1] - cz); if (d > b[2]) b = [(p[i] - cx) / d, (p[i + 1] - cz) / d, d]; } return b; }
  private along(p: number[], step: number, f: (x: number, z: number, dx: number, dz: number) => void, closed = true) { let run = step / 2; for (let i = 0; i < p.length - (closed ? 0 : 2); i += 2) { const k = (i + 2) % p.length, dx = p[k] - p[i], dz = p[k + 1] - p[i + 1], l = Math.hypot(dx, dz); if (!l) continue; while (run < l) { f(p[i] + (dx * run) / l, p[i + 1] + (dz * run) / l, dx / l, dz / l); run += step; } run -= l; } }
  private rg: Map<number, number[]> | null = null;
  nearRoad(x: number, z: number, m: number) {
    if (!this.rg) { this.rg = new Map(); D.roads.forEach((r, ri) => { for (let i = 2; i < r.p.length; i += 2) { const n = Math.ceil(Math.hypot(r.p[i] - r.p[i - 2], r.p[i + 1] - r.p[i - 1]) / 8) || 1, set = new Set<number>(); for (let j = 0; j <= n; j++) { const a = Math.floor(lerp(r.p[i - 2], r.p[i], j / n) / 20), b = Math.floor(lerp(r.p[i - 1], r.p[i + 1], j / n) / 20); for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) set.add((a + u + 500) * 2000 + b + v + 500); } for (const k of set) { let q = this.rg!.get(k); if (!q) this.rg!.set(k, (q = [])); q.push(ri, i); } } }); }
    const q = this.rg.get((Math.floor(x / 20) + 500) * 2000 + Math.floor(z / 20) + 500); if (q) for (let j = 0; j < q.length; j += 2) { const r = D.roads[q[j]], i = q[j + 1], [a, b] = nearestOnSeg(x, z, r.p[i - 2], r.p[i - 1], r.p[i], r.p[i + 1]); if (Math.hypot(a - x, b - z) < r.w / 2 + m) return true; } return false;
  }
  /** height of whatever roof is under this point, 0 for open ground */
  roof(x: number, z: number) { let h = 0; for (const b of this.occ.get(Math.floor(x / 60) + ',' + Math.floor(z / 60)) || []) if (inPoly(b.p, x, z)) h = Math.max(h, b.k === 'lib' ? 11.1 : b.k === 'fac' ? Math.max(8, b.h) : b.h); for (const a of D.amphis) if (inPoly(a.p, x, z)) h = Math.max(h, 7); for (const r of D.roofs) if (h < 4.5 && inPoly(r.p, x, z)) h = 4.5; return h; }
  inside(x: number, z: number) { return (this.occ.get(Math.floor(x / 60) + ',' + Math.floor(z / 60)) || []).some((b) => inPoly(b.p, x, z)) || D.amphis.some((a) => inPoly(a.p, x, z)); }
  /** nearest free standing spot to a wished position */
  spot(x: number, z: number, r = 0.9): [number, number] { for (let d = 0; d < 60; d += 1) for (let a = 0; a < 12; a++) { const X = x + Math.cos(a * 0.5236) * d, Z = z + Math.sin(a * 0.5236) * d; if (this.solid.free(X, Z, r) && !this.inside(X, Z)) return [X, Z]; } return [x, z]; }
  private bays(p: number[]) {
    const a = polyArea(p); if (a < 150) return; let bl = 0, yaw = 0; for (let i = 0; i < p.length; i += 2) { const k = (i + 2) % p.length, l = Math.hypot(p[k] - p[i], p[k + 1] - p[i + 1]); if (l > bl) { bl = l; yaw = Math.atan2(p[k] - p[i], p[k + 1] - p[i + 1]); } }
    const [cx, cz] = centroid(p), s = Math.sin(yaw), c = Math.cos(yaw); let row = 0;
    for (let v = -100; v < 100; v += row % 2 ? 11.5 : 5.2, row++) for (let u = -120; u < 120; u += 2.7) { const x = cx + s * u + c * v, z = cz + c * u - s * v; if ([[0, 0], [1.4, 2.4], [-1.4, 2.4], [1.4, -2.4], [-1.4, -2.4]].every(([m, n]) => inPoly(p, x + s * m + c * n, z + c * m - s * n)) && this.parking.length < 1400) this.parking.push({ x, z, yaw: yaw + (row % 2 ? 1 : -1) * Math.PI / 2 }); }
  }
  private trees(n: number, R: () => number) {
    const pts: [number, number, number, number][] = []; // x,z,type,scale
    const ok = (x: number, z: number) => !this.inside(x, z) && this.solid.free(x, z, 2.2) && !this.nearRoad(x, z, 1.2) && !D.areas.some((a) => a.k !== 'garden' && inPoly(a.p, x, z)) && !D.roofs.some((r) => inPoly(r.p, x, z));
    for (const r of D.roads) if (r.k === 's') this.along(r.p, 17, (x, z, dx, dz) => { for (const s of [-1, 1]) { const X = x - dz * s * (r.w / 2 + 2.4), Z = z + dx * s * (r.w / 2 + 2.4); if (pts.length < n * 0.3 && inPoly(D.bounds, X, Z) && ok(X, Z)) pts.push([X, Z, 2, 0.85 + R() * 0.4]); } }, false);
    for (let i = 0; i < n * 14 && pts.length < n; i++) { const x = lerp(-620, 760, R()) * K, z = lerp(-620, 480, R()) * K; if (Math.sin(x * 0.021 + 1) + Math.cos(z * 0.027) + Math.sin((x + z) * 0.013) < R() * 2.4 - 0.9) continue; if (inPoly(D.bounds, x, z) && ok(x, z)) pts.push([x, z, R() < 0.55 ? 0 : R() < 0.7 ? 1 : 3, 0.8 + R() * 0.75]); }
    for (let i = pts.length; i--;) if (this.ways.some((q) => Math.hypot(q.x + q.nx * 3 - pts[i][0], q.z + q.nz * 3 - pts[i][1]) < 4.2)) pts.splice(i, 1); // nobody plants a tree in front of a door
    { const air: number[][] = []; for (const t of TRACKS.drone) { const r = Route.air(t, false); for (let s = 0; s < r.L; s += 4) air.push(r.at(s)); } for (let i = pts.length; i--;) if (air.some((q) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]) < 5.5)) pts.splice(i, 1); } // nor in the middle of a drone race
    for (const p of pts) { const r = 0.35; this.solid.add([p[0] - r, p[1] - r, p[0] + r, p[1] - r, p[0] + r, p[1] + r, p[0] - r, p[1] + r], 0.5); }
    for (let i = 0; i < n * 6 && i / 6 < n; i++) { const x = lerp(-560, 700, R()) * K, z = lerp(-600, 460, R()) * K; if (Math.sin(x * 0.09) + Math.cos(z * 0.11) > 0.9 && inPoly(D.bounds, x, z) && ok(x, z) && !this.ways.some((q) => Math.hypot(q.x - x, q.z - z) < 5)) pts.push([x, z, 4, 0.7 + R() * 0.6]); }
    plant(this.scene, pts);
  }
  private lawn?: Lawn;
  private pg?: Map<string, number[][]>;
  private paved(x: number, z: number) { if (!this.pg) { this.pg = new Map(); for (const p of [...D.areas.filter((a) => a.k !== 'garden').map((a) => a.p), ...D.roofs.map((r) => r.p)]) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); } for (let i = Math.floor(a / 40); i <= Math.floor(c / 40); i++) for (let j = Math.floor(b / 40); j <= Math.floor(d / 40); j++) { const k = i + ',' + j; if (!this.pg.has(k)) this.pg.set(k, []); this.pg.get(k)!.push(p); } } } return (this.pg.get(Math.floor(x / 40) + ',' + Math.floor(z / 40)) || []).some((p) => inPoly(p, x, z)); }
  private tram = new THREE.Group(); private tt = 0; private tl = 0;
  private rails() {
    const t = D.rails.filter((r) => r.k === 'tram'); const G = new GB(), c = new THREE.Color(0x8a8f94);
    for (const r of D.rails) for (const s of [-0.72, 0.72]) { const o: number[] = []; for (let i = 0; i < r.p.length; i += 2) { const a = Math.max(0, i - 2), b = Math.min(r.p.length - 2, i + 2), dx = r.p[b] - r.p[a], dz = r.p[b + 1] - r.p[a + 1], l = Math.hypot(dx, dz) || 1; o.push(r.p[i] - (dz / l) * s, r.p[i + 1] + (dx / l) * s); } G.ribbon(o, 0.14, 0.09, 1); } void c;
    this.scene.add(G.mesh(new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.8, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -36 }), false));
    const near = (p: number[]) => { let d = 1e9; for (let i = 0; i < p.length; i += 2) d = Math.min(d, Math.hypot(p[i] - this.tramStop[0], p[i + 1] - this.tramStop[1])); return d; };
    if (!t.length) return; let path = [...t.sort((a, b) => near(a.p) - near(b.p))[0].p]; // stitch the line together
    for (let grew = true; grew;) { grew = false; for (const r of t) { const n = path.length, p = r.p, m = p.length, E = (a: number, b: number, c2: number, d: number) => Math.abs(a - c2) + Math.abs(b - d) < 0.3; if (m > 3 && E(p[0], p[1], path[n - 2], path[n - 1]) && !E(p[2], p[3], path[n - 4], path[n - 3])) { path = path.concat(p.slice(2)); grew = true; r.p = [p[0], p[1]]; } else if (m > 3 && E(p[m - 2], p[m - 1], path[0], path[1]) && !E(p[m - 4], p[m - 3], path[2], path[3])) { path = p.slice(0, -2).concat(path); grew = true; r.p = [p[0], p[1]]; } } }
    this.tramPath = path; for (let i = 2; i < path.length; i += 2) this.tl += Math.hypot(path[i] - path[i - 2], path[i + 1] - path[i - 1]);
    const side = T.canvasTex(512, 128, (x) => { x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, 512, 128); x.fillStyle = '#1f2a33'; x.fillRect(0, 22, 512, 52); x.fillStyle = '#e8702a'; x.fillRect(0, 84, 512, 14); x.fillStyle = '#dfe3e4'; for (let i = 0; i < 5; i++) { x.fillRect(40 + i * 100, 14, 3, 100); x.fillRect(78 + i * 100, 14, 3, 100); } });
    for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.1, 9.4), [0, 1, 2, 3, 4, 5].map((k) => new THREE.MeshStandardMaterial(k < 2 ? { map: side, roughness: 0.4 } : { color: k > 3 ? 0x24303a : 0xe9e9e4, roughness: 0.4 }))); b.castShadow = true; this.tram.add(b); } this.scene.add(this.tram);
    const st = new GB(); for (const [x, z] of [this.tramStop, [252 * K, -1002 * K]] as [number, number][]) { st.box(x, 0, z, 3, 0.3, 36, 1.2, new THREE.Color(0xc9c4b8)); st.box(x, 2.9, z, 3, 0.15, 14, 1.2, new THREE.Color(0x2a6f97)); } this.scene.add(st.mesh(new THREE.MeshStandardMaterial({ vertexColors: true })));
  }
  private onPath(d: number): [number, number, number] { const p = this.tramPath; d = clamp(d, 0, this.tl - 0.1); for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], l = Math.hypot(dx, dz); if (d <= l) return [p[i - 2] + (dx * d) / l, p[i - 1] + (dz * d) / l, Math.atan2(dx, dz)]; d -= l; } return [p[0], p[1], 0]; }

  hour = 8;
  update(dt: number, fx: number, fz: number) {
    this.hour = (this.hour + dt / 80) % 24; const h = this.hour, a = ((h - 6) / 13) * Math.PI, day = dayOf(h), dusk = clamp(1 - Math.abs(Math.sin(a)) * 2.6) * day, night = 1 - day;
    this.day = day; const dir = new THREE.Vector3(Math.cos(a) * 0.85, Math.max(0.16, Math.sin(a)), 0.45).normalize(); if (night > 0.8) dir.set(-0.4, 0.62, -0.6).normalize();
    const u = this.sky.uniforms; (u.sun.value as THREE.Vector3).copy(dir); u.night.value = night; u.t.value += dt;
    const c = new THREE.Color(); u.top.value.set(0x2f6fb8).lerp(c.set(0x32416f), dusk).lerp(c.set(0x0a1430), night); u.bot.value.set(0xbcd6e6).lerp(c.set(0xf0a56a), dusk).lerp(c.set(0x26365c), night); u.glow.value.set(0xfff0cc).lerp(c.set(0xff8a3c), dusk).multiplyScalar(day);
    const f = this.scene.fog as THREE.Fog; f.color.copy(u.bot.value); this.sun.color.set(0xfff0d6).lerp(c.set(0xff9a55), dusk).lerp(c.set(0x8fa8e0), night); this.sun.intensity = lerp(3.5, 1.15, night); const k = this.quality ? 0.62 : 1; this.hemi.intensity = lerp(1.25 * k, 1.7, night); this.hemi.color.set(0xcfe4ff).lerp(c.set(0x6d84c4), night); this.scene.environmentIntensity = lerp(0.62, 0.9, night); this.under.color.set(0x55603a).multiplyScalar(lerp(0.75, 0.03, night)); if (gfx.gl) gfx.sky(this.scene, this.domes, h);
    const sn = 2; this.sun.target.position.set(Math.round(fx / sn) * sn, 0, Math.round(fz / sn) * sn); this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 200);
    this.lawn?.update(fx, fz); const nl = clamp(night * 1.6 - 0.1); for (const m of this.night) m.emissiveIntensity = nl * 0.85; this.lampMat.opacity = nl; this.lamps.visible = this.pools.visible = nl > 0.02; this.spill.opacity = nl * 0.4; this.bulb.color.setRGB(0.75, 0.73, 0.68).lerp(c.setRGB(5, 3.6, 1.9), nl); this.doors.update(dt, fx, fz, this.shut, night); this.nearest(dt, fx, fz, nl);
    if (this.tl) { this.tt += dt * 11; const L = this.tl - 44, k = this.tt % (L * 2), d = k < L ? k : 2 * L - k; this.tram.children.forEach((b, i) => { const [x, z, y] = this.onPath(d + 4 + i * 9.8); b.position.set(x, 1.85, z); b.rotation.y = y; }); }
  }
  /** 1 at noon, 0 at night */
  day = 1; /** doors are locked */ shut = false; private under = new THREE.MeshBasicMaterial(); private domes = new THREE.Scene(); private pools!: THREE.InstancedMesh; private posts: number[] = []; private bulbs: THREE.PointLight[] = []; private bt = 0;
  private bulb = new THREE.MeshBasicMaterial({ color: 0xffffff }); private spill = new THREE.MeshBasicMaterial({ color: 0xffb766, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -60, map: T.canvasTex(128, 128, (c) => { const q = c.createRadialGradient(64, 64, 0, 64, 64, 64); for (let i = 0; i <= 10; i++) q.addColorStop(i / 10, `rgba(255,255,255,${(0.5 * Math.pow(1 - i / 10, 1.8)).toFixed(3)})`); c.fillStyle = q; c.fillRect(0, 0, 128, 128); }, false) });
  /** three real lights are enough: they jump to the lamps next to the player */
  private nearest(dt: number, x: number, z: number, k: number) { if (!this.bulbs.length) return; this.bt -= dt; if (this.bt < 0) { this.bt = 0.4; const p = this.posts, o: [number, number][] = []; for (let i = 0; i < p.length; i += 3) { const d = (p[i] - x) ** 2 + (p[i + 2] - z) ** 2; if (d < 1600) o.push([d, i]); } o.sort((a, b) => a[0] - b[0]); const want = o.slice(0, 3).map((q) => q[1]); for (const l of this.bulbs) { const i = want.indexOf(l.userData.i); if (i >= 0) want.splice(i, 1); else l.userData.i = -1; } for (const l of this.bulbs) if (l.userData.i === -1 && want.length) { const i = want.shift()!; l.userData.i = i; l.intensity = 0; l.position.set(p[i], p[i + 1] - 0.3, p[i + 2]); } } for (const l of this.bulbs) l.intensity = lerp(l.intensity, l.userData.i >= 0 ? k * (l.position.y > 5 ? 46 : 19) : 0, damp(5, dt)); }
  tramHit(x: number, z: number) { return this.tram.children.some((b) => Math.hypot(b.position.x - x, b.position.z - z) < 3); }
  toMap(x: number, z: number): [number, number] { return [(x - EXTENT.x0) * this.mapScale, (z - EXTENT.z0) * this.mapScale]; }
  private drawMap() {
    const s = this.mapScale, cv = (this.map = document.createElement('canvas')); cv.width = (EXTENT.x1 - EXTENT.x0) * s; cv.height = (EXTENT.z1 - EXTENT.z0) * s; const c = cv.getContext('2d')!; c.fillStyle = '#4d5a42'; c.fillRect(0, 0, cv.width, cv.height);
    const path = (p: number[], close = true) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) { const [x, y] = this.toMap(p[i], p[i + 1]); i ? c.lineTo(x, y) : c.moveTo(x, y); } if (close) c.closePath(); };
    c.fillStyle = '#5f7350'; path(D.bounds); c.fill();
    for (const a of D.areas) { c.fillStyle = a.k === 'parking' ? '#6e7075' : a.k === 'track' ? '#a8654d' : '#6fa062'; path(a.p); c.fill(); }
    c.lineCap = c.lineJoin = 'round'; for (const k of ['f', 's', 'm']) for (const r of D.roads) if (r.k === k) { c.strokeStyle = k === 'f' ? '#a59b82' : k === 's' ? '#b9bcc2' : '#f0e2b0'; c.lineWidth = Math.max(1.4, r.w * s * 0.85); path(r.p, false); c.stroke(); }
    c.strokeStyle = '#e8702a'; c.lineWidth = 2; for (const r of D.rails) { path(r.p, false); c.stroke(); }
    for (const b of D.buildings) { c.fillStyle = b.k === 'res' || b.k === 'ind' ? '#2f343a' : b.k === 'buv' ? '#d08b3a' : '#20262e'; path(b.p); c.fill(); }
    c.fillStyle = 'rgba(214,206,188,.75)'; for (const r of D.roofs) { path(r.p); c.fill(); }
    c.textAlign = 'center'; c.textBaseline = 'middle'; for (const a of this.amphis) { c.fillStyle = '#1d4f8c'; path(a.p); c.fill(); c.fillStyle = '#fff'; c.font = `bold ${9 * s * K}px sans-serif`; const [x, y] = this.toMap(a.cx, a.cz); c.fillText(a.l, x, y); }
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1.5; path(D.bounds); c.stroke(); c.strokeStyle = '#e5402f'; c.lineWidth = 2.6 * s * K; path(D.bounds); c.stroke(); c.strokeStyle = '#ffe14d'; c.lineWidth = 6 * s * K; c.lineCap = 'butt'; for (const g of GATES) { path([...g.at(0, -g.hw), ...g.at(0, g.hw)], false); c.stroke(); }
  }
}
