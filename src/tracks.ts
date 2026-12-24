import type { Campus } from './campus';
import { angDiff, clamp, lerp } from './util';
import type { VType } from './vehicles';

/** the four kinds of event of the Cup, in the order the network sends them */
export type Ev = 'car' | 'drone' | 'drift' | 'cous';
export const EVS: Ev[] = ['car', 'drone', 'drift', 'cous'];
/** pts: road crossings for cars [x, z], rings for drones [x, z, y], or the middle of an arena. scaled metres */
export interface Track { id: string; n: string; s: string; pts: number[][]; laps: number; car: VType; r: number }
const T = (id: string, n: string, s: string, laps: number, car: VType, pts: number[][], r = 0): Track => ({ id, n, s, laps, car, pts, r });
export const TRACKS: Record<Ev, Track[]> = {
  car: [
    T('amphis', 'Tour of the Amphis', 'Long straight, two hairpins, no mercy', 3, 'golf', [[55, 76], [-25, 130], [27, 207], [77, 180], [150, 122], [138, 50], [143, 20]]),
    T('serpent', 'The Serpent', 'The fastest road of Bab Ezzouar', 3, 'huracan', [[277, -40], [277, -165], [296, -187], [350, -105], [400, -25], [277, 53]]),
    T('parking', 'Parking Grand Prix', 'Tight corners between badly parked cars', 5, 'p208', [[172, 35], [205, 36], [233, 72], [170, 110], [147, 98], [146, 45]]),
    T('cite', 'Escape to the Cité', 'Down the hill and back before the tajine burns', 3, 'leon', [[147, 75], [150, 36], [205, 36], [226, 64], [258, 190], [195, 155], [152, 123]]),
  ],
  drone: [
    T('labs', 'Between the Faculties', 'Fly in the corridors between the buildings', 6, 'golf', [[134, -29, 7], [122, -51, 9], [146, -73, 6], [186, -76, 4], [226, -72, 5], [262, -75, 7], [272, -51, 14], [256, -31, 7], [216, -32, 4], [176, -29, 5]]),
    T('library', 'Round the Library', 'Up, down, up, down, and do not look at the ground', 6, 'golf', [[104, -20, 5], [72, -18, 12], [38, -42, 5], [22, -78, 13], [28, -118, 4], [62, -138, 9], [98, -128, 15], [112, -92, 6], [106, -56, 11]]),
    T('towers', 'The Long Blocks', 'Two canyons of concrete. One mistake', 5, 'golf', [[82, -142, 10], [61, -182, 8], [82, -228, 7], [104, -276, 7], [110, -314, 15], [86, -330, 21], [70, -298, 9], [47, -252, 7], [25, -206, 8], [44, -160, 11]]),
  ],
  drift: [T('field', 'The Terrain Vague', 'Smoke for the whole neighbourhood', 1, 'golf', [[302, 112]], 44), T('west', 'The West Field', 'A Lamborghini, on grass. Why not', 1, 'huracan', [[-165, 60]], 40)],
  cous: [T('field2', 'Couscous at the Terrain Vague', 'Take the plate. Keep the plate. Run', 1, 'leon', [[302, 112]], 48), T('west2', 'Couscous in the West', 'Faster cars, same plate', 1, 'p208', [[-165, 60]], 42)],
};
const STEP = 2;
/** a closed line that racers follow. every length is in metres from the start line */
export class Route {
  p: number[] = []; L = 0; /** where the checkpoints or rings are */ marks: number[] = [];
  /** loop: the closed line x, z, y… before it is cut into equal steps */
  private cut(loop: number[][]) { const n = loop.length, D = [0]; for (let i = 0; i < n; i++) { const a = loop[i], b = loop[(i + 1) % n]; D.push(D[i] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])); } this.L = D[n]; const m = Math.round(this.L / STEP); for (let k = 0, i = 0; k < m; k++) { const d = (k / m) * this.L; while (i < n - 1 && D[i + 1] < d) i++; const a = loop[i], b = loop[(i + 1) % n], u = (d - D[i]) / (D[i + 1] - D[i] || 1); this.p.push(lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)); } return D; }
  static road(C: Campus, t: Track, back: boolean) {
    const r = new Route(), P = t.pts, G = C.cars; let l: number[][] = []; const put = (x: number, z: number) => { const e = l[l.length - 1]; if (!e || Math.hypot(e[0] - x, e[1] - z) > 0.5) l.push([x, z, 0]); };
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], ga = G.nearest(a[0], a[1]), gb = G.nearest(b[0], b[1]), g = G.path(G.x[ga], G.z[ga], G.x[gb], G.z[gb]); for (let k = 0; k < g.length; k += 2) put(g[k], g[k + 1]); }
    // a crossing that is a little off the road makes the line go there and back: cut those spikes
    for (let i = 0; i < l.length && l.length > 4;) { const n = l.length, a = l[(i + n - 1) % n], b = l[(i + 1) % n], c = l[i]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.6 || Math.abs(angDiff(Math.atan2(c[0] - a[0], c[1] - a[1]), Math.atan2(b[0] - c[0], b[1] - c[1]))) > 2.7) { l.splice(i, 1); i = Math.max(0, i - 2); } else i++; }
    // round the corners, as long as the car still fits
    for (let k = 0; k < 3; k++) { const o: number[][] = []; for (let i = 0; i < l.length; i++) { const a = l[(i + l.length - 1) % l.length], c = l[i], b = l[(i + 1) % l.length], q = (e: number[]) => { const d = Math.hypot(e[0] - c[0], e[1] - c[1]), u = Math.min(0.25, 5 / d); return [lerp(c[0], e[0], u), lerp(c[1], e[1], u), 0]; }, A = q(a), B = q(b), fits = (e: number[]) => C.solid.free(e[0], e[1], 1.3) && C.hard.free(e[0], e[1], 1.3); if (fits(A) && fits(B)) o.push(A, B); else o.push(c); } l = o; }
    if (back) l.reverse(); r.cut(l); for (let i = 0; i < r.p.length; i += 3) { [r.p[i], r.p[i + 1]] = C.solid.push(r.p[i], r.p[i + 1], 1.7); [r.p[i], r.p[i + 1]] = C.hard.push(r.p[i], r.p[i + 1], 1.7); } r.turn(P[0][0], P[0][1]); const n = Math.round(r.L / 48); for (let i = 0; i < n; i++) r.marks.push((i / n) * r.L); return r;
  }
  /** starts the line at the point closest to x, z */
  private turn(x: number, z: number) { let b = 0, d = 1e9; for (let i = 0; i < this.p.length; i += 3) { const e = Math.hypot(this.p[i] - x, this.p[i + 1] - z); if (e < d) { d = e; b = i; } } this.p = [...this.p.slice(b), ...this.p.slice(0, b)]; }
  static air(t: Track, back: boolean) {
    const r = new Route(), P = back ? [t.pts[0], ...t.pts.slice(1).reverse()] : t.pts, n = P.length, o: number[][] = [], S = 12;
    for (let i = 0; i < n; i++) { const [a, b, c, d] = [P[(i + n - 1) % n], P[i], P[(i + 1) % n], P[(i + 2) % n]]; for (let k = 0; k < S; k++) { const u = k / S; o.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u))); } }
    const D = r.cut(o); for (let i = 0; i < n; i++) r.marks.push(D[i * S]); return r;
  }
  /** x, z, y at a distance, which may be negative or many laps long */
  at(s: number): [number, number, number] { const n = this.p.length / 3, f = ((((s / this.L) % 1) + 1) % 1) * n, i = Math.floor(f) % n, j = (i + 1) % n, u = f - Math.floor(f), p = this.p; return [lerp(p[i * 3], p[j * 3], u), lerp(p[i * 3 + 1], p[j * 3 + 1], u), lerp(p[i * 3 + 2], p[j * 3 + 2], u)]; }
  yaw(s: number) { const a = this.at(s - 1.5), b = this.at(s + 1.5); return Math.atan2(b[0] - a[0], b[1] - a[1]); }
  /** a point to the side of the line. side > 0 is on the right */
  side(s: number, d: number): [number, number] { const [x, z] = this.at(s), y = this.yaw(s); return [x - Math.cos(y) * d, z + Math.sin(y) * d]; }
  /** how far along the line x, z is, looking only around the last known distance */
  find(x: number, z: number, s: number, lo = 14, hi = 30) { let b = s, d = 1e9; for (let k = -lo; k <= hi; k += 1) { const [a, c] = this.at(s + k), e = Math.hypot(a - x, c - z); if (e < d) { d = e; b = s + k; } } return b; }
  /** how much the line turns between two distances, in radians */
  bend(s: number, l: number) { return Math.abs(angDiff(this.yaw(s), this.yaw(s + l))); }
}
/** distance of the n-th checkpoint, laps included */
export const markAt = (r: Route, n: number) => Math.floor(n / r.marks.length) * r.L + r.marks[n % r.marks.length];
