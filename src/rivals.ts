import type { Campus } from './campus';
import type { Route } from './tracks';
import { angDiff, clamp, lerp, rand } from './util';
import { drive, slip, SPEC, speed, type Vehicle } from './vehicles';

/** what a computer rival has in its head */
export interface Brain { skill: number; off: number; aim: number; jam: number; back: number; s: number; v: number; ph: number; wait: number; T: number; side: number }
export const brain = (skill: number): Brain => ({ skill, off: rand(-1.3, 1.3), aim: 0, jam: 0, back: 0, s: 0, v: 0, ph: rand(6), wait: 0, T: 0, side: Math.random() < 0.5 ? -1 : 1 });
/** how good they are: Easy, Serious, Monsters */
export const SKILL = [0.62, 0.78, 0.95];
export const NAMES = ['Redouane Turbo', 'Tonton Klaxon', 'Mimi Nitro', 'Kader Derrapage', 'Samia 200 km/h', 'Didine la Fusée', 'Hamid Sans Frein'];
/** back off when stuck against something. true while it does */
function free(v: Vehicle, b: Brain, dt: number, C: Campus) { if (b.back > 0) { b.back -= dt; drive(v, dt, -1, b.side, false, C); return true; } b.jam = Math.hypot(v.vx, v.vz) < 1.6 ? b.jam + dt : Math.max(0, b.jam - dt * 2); if (b.jam > 1.1) { b.jam = 0; b.back = 0.9; b.side = -b.side; b.T++; } return false; }
/** follow the road: look ahead, brake for the corners. gas 0 while the engine is cut */
export function pilot(v: Vehicle, R: Route, s: number, b: Brain, dt: number, C: Campus, push = 1, cut = false) {
  if (free(v, b, dt, C)) return; const f = Math.max(0, speed(v)), k = b.skill * push; if ((b.aim -= dt) < 0) { b.aim = rand(1.5, 4); b.off = rand(-1.4, 1.4); }
  const [tx, tz] = R.side(s + 5 + f * 0.3, b.off * clamp(f / 14)), turn = angDiff(v.yaw, Math.atan2(tx - v.x, tz - v.z)); let want = SPEC[v.t].max * (0.35 + 0.65 * k);
  for (let d = 2; d < 10 + f * 1.8; d += 5) { const c = Math.max(R.bend(s + d, 9) / 9, 1e-3); want = Math.min(want, Math.sqrt((30 * k * k) / c + 2 * 13 * k * d)); }
  drive(v, dt, cut ? 0 : f < want ? 1 : f > want + 1.5 ? -1 : 0, clamp(-turn * 2.8, -1, 1), false, C);
}
/** drive straight to a point, on open ground */
export function chase(v: Vehicle, x: number, z: number, b: Brain, dt: number, C: Campus, cut = false) { if (free(v, b, dt, C)) return; const turn = angDiff(v.yaw, Math.atan2(x - v.x, z - v.z)), a = Math.abs(turn), f = speed(v); drive(v, dt, cut ? 0 : a > 1.3 && f > 9 ? -0.6 : f > SPEC[v.t].max * (0.42 + 0.5 * b.skill) ? 0 : 1, clamp(-turn * 2.4, -1, 1), a > 1 && f > 12, C); }
/** doughnuts around a point. returns the points earned */
export function smoke(v: Vehicle, x: number, z: number, b: Brain, dt: number, C: Campus) {
  if (free(v, b, dt, C)) return 0; const d = Math.hypot(v.x - x, v.z - z), a = Math.atan2(v.x - x, v.z - z) + b.side * 0.9, R = 8 + (b.ph % 4), turn = angDiff(v.yaw, d > R * 1.8 ? Math.atan2(x - v.x, z - v.z) : Math.atan2(x + Math.sin(a) * R - v.x, z + Math.cos(a) * R - v.z)), sl = Math.abs(slip(v)), sp = Math.hypot(v.vx, v.vz);
  drive(v, dt, sp < 9 + 7 * b.skill ? 1 : 0.25, clamp(-turn * 2, -1, 1), d < R * 1.8 && sp > 7 && sl < 0.35, C); if (sl > 0.2 && sp > 5.5) { b.v = Math.min(5, b.v + dt / 1.6); return sp * Math.min(sl, 1) * 26 * (1 + Math.floor(b.v)) * dt * lerp(0.25, 0.75, mix01(b.skill)); } b.v = Math.max(0, b.v - dt * 2); return 0;
}
const mix01 = (k: number) => clamp((k - SKILL[0]) / (SKILL[2] - SKILL[0]));
/** fly along the rings. moves b.s and returns x, z, y, yaw */
export function wing(R: Route, b: Brain, dt: number, t: number, push = 1, cut = false): [number, number, number, number] { const want = cut ? 5 : (27 * b.skill * push) / (1 + Math.max(0, R.bend(b.s + 4, 14) - 0.35) * 0.45); b.v = lerp(b.v, want, 1 - Math.exp(-1.6 * dt)); b.s += b.v * dt; const [x, z] = R.side(b.s, Math.sin(t * 0.7 + b.ph) * 0.9 + b.off * 0.7), y = R.at(b.s)[2] + Math.sin(t * 1.1 + b.ph * 2) * 0.7; return [x, z, y, R.yaw(b.s)]; }
