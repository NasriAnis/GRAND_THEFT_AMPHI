import { inPoly, nearestOnSeg } from './util';

/** the real campus is too big to walk: everything is shrunk by this much */
export const K = 0.6;
export interface Gate { id: string; n: string; /** middle of the opening */ x: number; z: number; /** half the opening */ hw: number; car: boolean; /** looking into the campus */ yaw: number; /** f metres inside, r metres to the right when you walk in */ at: (f: number, r: number) => [number, number] }

/** the outer wall, drawn by the owner on an aerial picture and lined up with the map. real metres, before K */
export const WALL = [-898, 188, -772, 110, -639, 20, -556, -67, -322, -285, -292, -301, -250, -329, -144, -449, 21, -587, 95, -681, 124, -701, 173, -689, 833, -206, 875, -169, 945, -76, 957, -63, 964, -49, 948, -8, 865, 37, 799, 100, 383, 383, -142, 732, -212, 770, -240, 766, -508, 576, -560, 538, -590.6, 508.8, -609.4, 534.6, -650, 499, -783, 398, -834, 324].map((v) => v * K);
/** the dirt track behind the south-west gate, missing from the map */
export const TRACK = [-622, 506.4, -616, 482, -560, 462, -505, 396, -494, 349, -449, 290, -346, 243, -257, 188, -193, 162.7].map((v) => v * K);
const gate = (id: string, n: string, x: number, z: number, hw: number, car: boolean): Gate => {
  x *= K; z *= K; let d = 1e9, yaw = 0; for (let i = 0; i < WALL.length; i += 2) { const k = (i + 2) % WALL.length, [px, pz] = nearestOnSeg(x, z, WALL[i], WALL[i + 1], WALL[k], WALL[k + 1]), e = Math.hypot(px - x, pz - z); if (e < d) { d = e; yaw = Math.atan2(WALL[k] - WALL[i], WALL[k + 1] - WALL[i + 1]) + Math.PI / 2; } }
  if (!inPoly(WALL, x + Math.sin(yaw) * 2, z + Math.cos(yaw) * 2)) yaw += Math.PI; const s = Math.sin(yaw), c = Math.cos(yaw); return { id, n, x, z, hw, car, yaw, at: (f, r) => [x + s * f + c * r, z + c * f - s * r] };
};
export const GATES: Gate[] = [gate('tram', 'Main gate', -272.5, -314.3, 5, true), gate('north', 'North gate, on foot', 194.5, -673.3, 2.4, false), gate('east', 'Bab Ezzouar gate', 564, -402.9, 5, true), gate('sud', 'South gate', -600, 521.7, 5, true)];
/** does this line go through the wall? the gates are open */
export function crosses(ax: number, az: number, bx: number, bz: number) {
  for (let i = 0; i < WALL.length; i += 2) {
    const k = (i + 2) % WALL.length, ex = WALL[k] - WALL[i], ez = WALL[k + 1] - WALL[i + 1], dx = bx - ax, dz = bz - az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
    const t = ((WALL[i] - ax) * ez - (WALL[i + 1] - az) * ex) / den, u = ((WALL[i] - ax) * dz - (WALL[i + 1] - az) * dx) / den; if (t < 0 || t > 1 || u < 0 || u > 1) continue;
    const x = ax + dx * t, z = az + dz * t; if (!GATES.some((g) => Math.hypot(g.x - x, g.z - z) < g.hw)) return true;
  }
  return false;
}
