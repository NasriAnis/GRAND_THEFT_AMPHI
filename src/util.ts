export const TAU = Math.PI * 2;
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** frame-rate independent smoothing factor */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const angDiff = (a: number, b: number) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
export const rand = (a = 1, b?: number) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = <T>(a: readonly T[]): T => a[(Math.random() * a.length) | 0];
export const shuffle = <T>(a: T[]): T[] => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export function seeded(s: number) {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** flat polygon [x0,z0,x1,z1,...] helpers */
export function inPoly(p: number[], x: number, z: number) {
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
  }
  return c;
}
export function centroid(p: number[]): [number, number] {
  let a = 0, cx = 0, cz = 0;
  for (let i = 0; i < p.length; i += 2) {
    const k = (i + 2) % p.length, c = p[i] * p[k + 1] - p[k] * p[i + 1];
    a += c; cx += (p[i] + p[k]) * c; cz += (p[i + 1] + p[k + 1]) * c;
  }
  return Math.abs(a) < 1e-6 ? [p[0], p[1]] : [cx / (3 * a), cz / (3 * a)];
}
export function polyArea(p: number[]) {
  let a = 0;
  for (let i = 0; i < p.length; i += 2) { const k = (i + 2) % p.length; a += p[i] * p[k + 1] - p[k] * p[i + 1]; }
  return a / 2;
}
/** offset a (positively wound) polygon outwards by d with a miter limit */
export function offsetPoly(p: number[], d: number) {
  const n = p.length / 2, o: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + n - 1) % n) * 2, b = i * 2, c = ((i + 1) % n) * 2;
    let ux = p[b] - p[a], uz = p[b + 1] - p[a + 1], vx = p[c] - p[b], vz = p[c + 1] - p[b + 1];
    const ul = Math.hypot(ux, uz) || 1, vl = Math.hypot(vx, vz) || 1;
    ux /= ul; uz /= ul; vx /= vl; vz /= vl;
    let nx = uz + vz, nz = -ux - vx;
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const m = d / Math.max(0.5, nx * uz - nz * ux);
    o.push(p[b] + nx * m, p[b + 1] + nz * m);
  }
  return o;
}
export function nearestOnSeg(x: number, z: number, x0: number, z0: number, x1: number, z1: number): [number, number, number] {
  const dx = x1 - x0, dz = z1 - z0, l = dx * dx + dz * dz;
  const t = l ? clamp(((x - x0) * dx + (z - z0) * dz) / l) : 0;
  return [x0 + dx * t, z0 + dz * t, t];
}
