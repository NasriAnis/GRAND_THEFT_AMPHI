import { St, type Foot, type Man } from './foot';
import { dirOf, GW, L, W, yawOf } from './stade';
import { angDiff, clamp, damp, lerp, rand } from './util';

/** How the computer plays football. k is how good a man is, 0 to 1. Only the boss runs this, see foot.ts. */
const dist = (m: Man, a: number, b: number) => Math.hypot(m.a - a, m.b - b);
/** run to a place, with a little weight in the legs */
function to(f: Foot, m: Man, a: number, b: number, v: number, face?: number) { const x = a - m.a, z = b - m.b, d = Math.hypot(x, z), s = Math.min(v, d * 5), k = damp(f.wet ? 1.8 : 8, f.dt); m.va = lerp(m.va, d > 0.05 ? (x / d) * s : 0, k); m.vb = lerp(m.vb, d > 0.05 ? (z / d) * s : 0, k); const y = face ?? (d > 0.3 ? yawOf(x, z) : m.yaw); m.yaw += angDiff(m.yaw, y) * damp(10, f.dt); }

export function player(f: Foot, m: Man, dt: number) {
  if (m.st === St.slide || m.st === St.down || m.st === St.up) return; const B = f.ball, dir = m.team ? -1 : 1, top = 5.5 + 1.7 * m.k, own = f.man(B.own), foes = f.men.filter((o) => o.team !== m.team && o.st !== St.down), mates = f.men.filter((o) => o.team === m.team && o !== m && !o.gk && o.st !== St.down); m.wait -= dt;
  if (own === m) {
    const gd = Math.hypot(dir * L - m.a, m.b), foe = foes.filter((o) => !o.gk).sort((p, q) => dist(p, m.a, m.b) - dist(q, m.a, m.b))[0], fd = foe ? dist(foe, m.a, m.b) : 99;
    // somebody is calling
    const c = f.callT > 0 ? f.man(f.call) : undefined; if (c && c.team === m.team && c !== m && m.wait < 0.4) { const g = f.give(m, c); f.callT = 0; f.boot(m, g[3], g[4], g[5]); return; }
    if (foe && foe.st === St.slide && fd < 3 && m.cool <= 0 && Math.random() < m.k * dt * 14) f.trick(m);
    if (m.wait < 0 || (fd < 1.6 && gd < 13 && m.wait < 0.35)) {
      const open = (o: Man) => Math.min(6, ...foes.map((q) => dist(q, o.a, o.b))), best = mates.map((o) => ({ o, s: open(o) + (o.a - m.a) * dir * 0.32 + (o.bot ? 0 : 1.6) - Math.max(0, dist(o, m.a, m.b) - 15) * 0.4 })).sort((p, q) => q.s - p.s)[0];
      if (gd < 15 + 5 * m.k && Math.abs(m.b) < 12.5 && Math.random() < 0.5 + m.k * 0.25 + (gd < 9 ? 0.3 : 0)) { const b = (Math.random() < 0.5 ? -1 : 1) * (GW - 0.5) + rand(-1, 1) * (1 - m.k) * 2.3, x = dir * L - B.a, z = b - B.b, d = Math.hypot(x, z) || 1, v = 15 + 7 * m.k + rand(3), t = d / v, h = rand(0.3, 1.9) + (Math.random() < 0.25 * (1 - m.k) ? 1.5 : 0); f.boot(m, (x / d) * v, (z / d) * v, (h - B.y) / t + 4.9 * t); return; }
      if (best && ((fd < 2.2 && best.s > 1.5) || (best.s > open(m) + 3.2 && Math.random() < 0.5))) { const g = f.give(m, best.o); f.boot(m, g[3], g[4], g[5]); return; } m.wait = rand(0.25, 0.6) + (1 - m.k) * 0.3;
    }
    // towards the goal, around the closest man
    let a = dir * L, b = m.b * 0.45 + Math.sin(f.ball.held * 1.7 + m.id) * 3; if (foe && fd < 4.5 && (foe.a - m.a) * dir > -0.6) { const s = Math.sign(m.b - foe.b) || (m.id % 2 ? 1 : -1); b = m.b + (Math.abs(m.b + s * 3) > W - 1.5 ? -s : s) * 5; a = m.a + dir * 4; } to(f, m, a, b, top * 0.96); return;
  }
  // who runs to the ball: the closest one. a human who is closer keeps it
  const bd = dist(m, B.a, B.b), first = !mates.some((o) => dist(o, B.a, B.b) + (o.bot ? 0 : 1) < bd - 0.01);
  if (own && own.team === m.team) { // our ball: be somewhere useful
    const t = B.held + m.id * 1.7, s = m.role === 1 ? -1 : m.role === 2 ? 1 : 0; const a = m.role === 3 ? B.a - dir * 9 : s ? B.a + dir * 4.5 : clamp(B.a + dir * 9, -L + 5, L - 5), b = m.role === 3 ? B.b * 0.35 : s ? s * 9 + Math.sin(t) * 2 : -Math.sign(B.b || 1) * 3.5 + Math.sin(t * 0.8) * 3; to(f, m, clamp(a, -L + 3, L - 3.5), clamp(b, -W + 2, W - 2), top * 0.9, bd < 9 ? yawOf(B.a - m.a, B.b - m.b) : undefined); return;
  }
  if (first && !own?.gk) {
    const s = Math.min(1.1, bd / (top + 2)), v = own ? 0.55 : 0.85; let a = B.a + B.va * s * v, b = B.b + B.vb * s * v; if (own) a -= dir * Math.min(1, bd * 0.25); a = clamp(a, -L + 0.4, L - 0.4); b = clamp(b, -W + 0.4, W - 0.4);
    if (own && bd < 2.3 && bd > 0.8 && m.cool <= 0 && own.off <= 0 && Math.random() < dt * (0.05 + 0.26 * m.k)) { f.tackle(m, own.a + own.va * 0.18 - m.a, own.b + own.vb * 0.18 - m.b); return; } to(f, m, a, b, top); return;
  }
  // their ball: stay between it and our goal
  const G = -dir * L, s = m.role === 1 ? -1 : m.role === 2 ? 1 : 0, a = m.role === 3 ? lerp(G, B.a, 0.42) : m.role === 0 && !own?.gk ? lerp(G, B.a, 0.8) : lerp(G, B.a, 0.62), b = m.role === 3 ? B.b * 0.5 : s * 5.5 + B.b * 0.35, mark = s ? foes.filter((o) => !o.gk && o.b * s > -1 && o !== own).sort((p, q) => dist(p, a, b) - dist(q, a, b))[0] : undefined; to(f, m, mark && dist(mark, a, b) < 7 ? lerp(a, mark.a - dir * 1.2, 0.6) : a, mark && dist(mark, a, b) < 7 ? lerp(b, mark.b, 0.6) : b, top * 0.88, bd < 14 ? yawOf(B.a - m.a, B.b - m.b) : undefined);
}

export function keeper(f: Foot, m: Man, dt: number) {
  if (m.st === St.down || m.st === St.up) return; const B = f.ball, dir = m.team ? -1 : 1, G = -dir * (L - 0.75), face = yawOf(B.a - m.a, B.b - m.b); m.wait -= dt;
  if (B.own === m.id) { to(f, m, -dir * (L - 3), clamp(m.b, -3, 3), 3, yawOf(dir, 0)); const c = f.callT > 0 ? f.man(f.call) : undefined; if (m.wait > 0) return; const l = f.men.filter((o) => o.team === m.team && o !== m && o.st !== St.down).map((o) => ({ o, s: Math.min(7, ...f.men.filter((q) => q.team !== m.team).map((q) => dist(q, o.a, o.b))) + (o === c ? 9 : 0) - Math.abs(dist(o, m.a, m.b) - 9) * 0.15 })).sort((p, q) => q.s - p.s)[0]; if (l) { const g = f.give(m, l.o); f.boot(m, g[3], g[4], Math.max(2, g[5])); } else f.boot(m, dir * 15, rand(-4, 4), 6); m.off = 1; return; }
  if (m.st === St.dive) { m.va *= Math.exp(-2.5 * dt); m.vb *= Math.exp(-2.5 * dt); return; }
  // a shot is coming: after the time to react, he jumps to where it will cross the line
  if (!B.own && B.va * -dir > 7 && B.age > 0.34 - 0.24 * m.k) { const t = (m.a - B.a) / B.va, b = B.b + B.vb * t; if (t > 0 && t < 1.1 && Math.abs(b) < GW + 0.7) { const need = b - m.b, v = 4.6 + 3.4 * m.k; if (Math.abs(need) > 0.75 && t < 0.42) { m.st = St.dive; m.t = 0.55; m.vb = clamp(need / Math.max(t, 0.12), -v, v); m.va = 0; const [x] = dirOf(m.yaw); m.dive = Math.sign(need) * (Math.sign(x) || 1); return; } to(f, m, G, b, v, face); return; } }
  // come out for a slow ball, or to close the angle
  const own = f.man(B.own), near = Math.abs(B.a + dir * L), slow = Math.hypot(B.va, B.vb) < 8; if (!own && slow && near < 6.5 && Math.abs(B.b) < 7 && B.y < 1.8 && !f.men.some((o) => o !== m && dist(o, B.a, B.b) < dist(m, B.a, B.b) - 1.2)) { to(f, m, clamp(B.a, -L + 0.4, L - 0.4), B.b, 5.5 + m.k); return; }
  if (own && own.team !== m.team && near < 5 && Math.abs(own.b) < 3.5) { if (dist(m, B.a, B.b) < 1.1 && own.evade <= 0 && Math.random() < dt * (1.2 + 2.4 * m.k)) { B.own = m.id; B.held = 0; B.last = m.id; own.off = 0.8; m.wait = 0.9; return; } to(f, m, lerp(G, B.a, 0.55), lerp(0, B.b, 0.7), 4.5 + 1.5 * m.k, face); return; }
  const out = clamp((near - 4) / 22) * 1.6; to(f, m, G + dir * out, clamp(B.b * (0.16 + 0.12 * m.k), -GW + 0.5, GW - 0.5), 3.6 + 1.4 * m.k, face);
}
