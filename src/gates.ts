import * as THREE from 'three';
import { audio } from './audio';
import { poses, randomLook, type Look, type Pose } from './crowd';
import { input, isTouch } from './input';
import { persist, save } from './save';
import * as T from './textures';
import { key, ui } from './ui';
import { angDiff, clamp, damp, inPoly, pick, rand } from './util';
import { SPEC } from './vehicles';
import { crosses, GATES, WALL, type Gate } from './wall';
import type { World } from './world';

export const AGENT = (): Look => ({ skin: pick([0xd29a72, 0xc68b62, 0xe0ac86]), hair: 0x16233f, top: 0x27457d, sleeve: 0x27457d, pants: 0x18213a, shoe: 0x111111, style: 'cap', scale: rand(1, 1.08), beard: Math.random() < 0.5 });
const ASK = ['Student card, please!', 'La carte, s’il vous plaît. The card, not the smile.', 'Hep! Where are you going like that? Card!', 'Carte d’étudiant! Yes, you, with the bag.', 'No card, no university. Simple.'];
const FINE = ['Is this you in the picture? …My condolences. Go in.', 'It is valid. I am as surprised as you are. Go.', 'Go in, my son. And learn something, for once.', 'Third year of first year? Respect. Go in.', 'C’est bon. Tell the others to stop pushing.'];
const NO = ['No card, no USTHB. Go home and look under your bed.', 'My cousin also has a story. He is also outside.', 'I have worked at this gate for 22 years. Try again.'];
const RUN = ['HEY! The card! Catch that one!', 'Runner! RUNNER! Mourad, your side!', 'Stop! I have bad knees! STOP!', 'Not again… Get back here!'];
const HI = ['We are twelve on this gate. Eleven are having coffee.', 'Yesterday a sheep came in. It had a card.', 'You see everything at this gate. I have seen a fridge come in.', 'Go to class. Or run, I need the exercise.'];
/** where they stand: metres inside, metres to the right, and the last one walks up and down */
const POSTS = [[-1.6, -0.72], [-1.6, 0.72], [-5.4, -0.95], [1.8, 0.2], [2.6, 0.95], [-8.5, 0.5], [3.4, -0.8]];
interface Body { s: number; x: number; z: number; yaw: number; ph: number }
interface Agent extends Body { i: number; wait: number }
interface Arm { g: Gate; m: THREE.Group; r: number; a: number; /** seconds until somebody repairs it */ bad: number; fly: number }

/** the four gates: agents, the queue, the barriers, and what happens when you do not show your card */
export class Gates {
  private g: Gate | null = null; private men: Agent[] = []; private line: Body[] = []; private arms: Arm[] = []; private out: boolean | null = null; private lx = 0; private lz = 0;
  private pass = false; private asked = false; private told = false; private no = 0; private next = 2; private fill = 0; private t = 0; private act = false; private busy = false;
  private dash: { b: Body; m: Agent | null; f: number; r: number; t: number; end: number; caught: boolean } | null = null;
  /** you ran past them: if they catch you, they keep your card */
  hot = false;
  constructor(private w: World) {
    const skin = new THREE.MeshStandardMaterial({ roughness: 0.5, map: T.canvasTex(256, 32, (c) => { c.fillStyle = '#f6f3ea'; c.fillRect(0, 0, 256, 32); c.fillStyle = '#d5291f'; for (let i = 0; i < 4; i++) c.fillRect(i * 64, 0, 32, 32); }, false) });
    for (const g of GATES) {
      const [x, z] = g.at(g.car ? -9 : -7, 0); w.pois.push({ id: 'gate-' + g.id, name: g.n, x, z, icon: '🛂', color: '#ffe14d', yaw: 0, quiet: true, act: () => {} });
      if (g.car) for (const s of [-1, 1]) { const m = new THREE.Group(), L = g.hw - 0.35, b = new THREE.Mesh(new THREE.BoxGeometry(L, 0.13, 0.09), skin), c = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.05, 0.4), new THREE.MeshStandardMaterial({ color: 0xe0a52a })); b.position.x = (-s * L) / 2; b.castShadow = c.castShadow = true; m.add(b); const [X, Z] = g.at(-0.95, s * (g.hw - 0.1)); m.position.set(X, 1, Z); m.rotation.y = g.yaw; c.position.set(X, 0.52, Z); w.c.scene.add(m, c); this.arms.push({ g, m, r: s, a: 0, bad: 0, fly: 0 }); }
    }
  }
  /** bodies in use, so that the crowd leaves room */
  get n() { return this.men.length + this.line.length + (this.dash ? 1 : 0); }
  private body(l: Look, x: number, z: number, yaw: number): Body | null { let s = this.w.crowd.add(l); if (s < 0) { this.w.dropPed(); s = this.w.crowd.add(l); } return s < 0 ? null : { s, x, z, yaw, ph: rand(6) }; }
  private post(i: number, g: Gate): [number, number] { const [f, r] = POSTS[i], far = i === 5 ? Math.sin(this.t * 0.35) * 0.9 : r; return g.at(g.car ? f : f * 0.8, far * g.hw); }
  private local(g: Gate, x: number, z: number): [number, number] { const dx = x - g.x, dz = z - g.z, s = Math.sin(g.yaw), c = Math.cos(g.yaw); return [dx * s + dz * c, dx * c - dz * s]; }
  private say(a: string[] | string, p = rand(0.6, 0.85)) { audio.voice(p); ui.sub('Agent', typeof a === 'string' ? a : pick(a), 4); }
  /** the queue moves in single file on the left */
  private place(i: number, g: Gate): [number, number] { return g.at(-2.9 - i * 0.95, -0.42 * g.hw + Math.sin(i * 2.3) * 0.12); }
  private leave() { for (const q of [...this.men, ...this.line]) this.w.crowd.remove(q.s); if (this.dash) this.w.crowd.remove(this.dash.b.s); this.men = []; this.line = []; this.dash = null; this.g = null; }
  private come(g: Gate) { this.g = g; this.next = rand(9, 16); for (let i = 0; i < (g.car ? 7 : 4); i++) { const [x, z] = this.post(i, g), b = this.body(AGENT(), x, z, g.yaw + Math.PI); if (b) this.men.push({ ...b, i, wait: 0 }); } for (let i = 0; i < 4; i++) { const [x, z] = this.place(i, g), b = this.body(randomLook(), x, z, g.yaw); if (b) this.line.push(b); } }
  /** turn a body into a normal passer-by who walks to p */
  private free(b: Body, x: number, z: number) { const G = this.w.c.walk, n = G.nearest(x, z); this.w.peds.push({ s: b.s, x: b.x, z: b.z, yaw: b.yaw, a: n, b: n, v: rand(1.2, 1.8), ph: b.ph, st: 'walk', t: 0, vx: 0, vz: 0 }); }
  private step(b: Body, x: number, z: number, v: number, dt: number, still: Pose | null, face: number) { const d = Math.hypot(x - b.x, z - b.z); if (d > 0.18) { b.yaw += angDiff(b.yaw, Math.atan2(x - b.x, z - b.z)) * damp(9, dt); const s = Math.min(d, v * dt); b.x += ((x - b.x) / d) * s; b.z += ((z - b.z) / d) * s; b.ph += v * dt * (v > 4 ? 1.45 : 2.1); this.w.crowd.set(b.s, b.x, 0, b.z, b.yaw, poses.walk(b.ph, v > 4 ? 0.85 : 0)); } else { b.yaw += angDiff(b.yaw, face) * damp(6, dt); this.w.crowd.set(b.s, b.x, 0, b.z, b.yaw, still || poses.idle(this.t + b.s)); } return d; }

  // ---------- you ----------
  private get who() { return this.w.car || this.w.p; }
  /** E next to an agent. null: nothing to do with the gate */
  near(E: boolean): string | null {
    const g = this.g, w = this.w; if (!g || w.fly || this.busy || w.stars) return null; const [f, r] = this.local(g, w.p.x, w.p.z);
    if (this.out && !this.pass && f < 0.5 && f > (w.car ? -13 : -10) && Math.abs(r) < g.hw + 1) { if (E) void this.check(g); return `${key('KeyE')} Show your student card`; }
    if (!w.car && this.men.some((m) => Math.hypot(m.x - w.p.x, m.z - w.p.z) < 1.9)) { if (E) this.say(HI); return `${key('KeyE')} Talk to the agent`; } return null;
  }
  private async check(g: Gate) {
    const w = this.w; this.busy = true; if (w.car) w.car.vx = w.car.vz = 0;
    if (w.car?.t === 'police') { this.ok('Oh! Good morning, chief! …You look young, chief.'); this.busy = false; return; }
    if (this.no > this.t) { this.busy = false; this.say('You again? I said no. Come back with a card. Or come back tomorrow.'); return; }
    const i = await ui.choose(g.n, '"Student card, please. Not the bus card. Not the library card. The student card."', [
      { t: 'Show my student card', r: save.card ? 'it is in your pocket' : 'you lost it. New one at the Scolarité, 200 DA', off: !save.card }, { t: '"I forgot it at home, khouya."', r: 'works one time in three' },
      { t: 'Show your mother’s Chifa card, very fast', r: 'half a chance' }, { t: 'Offer a coffee', r: `have ${save.coffee}`, off: !save.coffee }, { t: 'Step back' }]);
    this.busy = false; if (i === 0) { audio.paper(); this.ok(pick(FINE)); }
    else if (i === 1) Math.random() < 0.34 ? this.ok('…My son also forgets everything. Go. Quickly, before the chief sees you.') : this.bad(pick(NO));
    else if (i === 2) { audio.paper(); Math.random() < 0.5 ? this.ok('Fine, fine… Go in, Madame Fatiha.') : this.bad('"Fatiha, born in 1968"? You carry your age well. NO.'); }
    else if (i === 3) { save.coffee--; persist(); this.ok('With sugar? …I saw nothing. I know nothing. Go in.'); }
  }
  private ok(s: string) { this.pass = true; audio.ok(); this.say(s); if (this.w.car) ui.help('The barrier is open. Drive in.', 4); }
  private bad(s: string) { audio.bad(); this.no = this.t + 25; this.say(s); ui.help(isTouch ? 'Refused. Get a new card, try another gate, or run.' : `Refused. Get a new card, try another gate, or hold ${key('ShiftLeft')} and run.`, 6); }
  /** everybody who can run, runs */
  private chase(n: number, why: string) { const w = this.w; this.hot = true; w.crime(n, why); this.join(); if (n < 2) ui.help('They want your card! Run and hide until the stars are gone. If they catch you, they keep it.', 7); }
  private join() { const w = this.w, k = Math.max(0, 5 - w.cops.length), go = this.men.filter((m) => m.i !== 4 && this.dash?.m !== m).slice(0, k); for (const m of go) w.cops.push({ s: m.s, x: m.x, z: m.z, yaw: m.yaw, ph: m.ph, path: [], pt: 0, stun: 0, late: 0.5 + m.i * 0.22, wind: rand(7, 11) }); this.men = this.men.filter((m) => !go.includes(m)); this.fill = 6; }
  private you(dt: number) {
    if (this.w.cup.on) return;
    const w = this.w, me = this.who, x = me.x, z = me.z, jump = Math.hypot(x - this.lx, z - this.lz) > 5, was = this.out, out = !inPoly(WALL, x, z); this.lx = x; this.lz = z; this.out = out; if (jump || was === null) { this.pass = this.asked = false; if (was === null || w.fly) return; }
    if (!w.stars) this.hot = false; const g = this.g; if (!g || w.fly || w.p.y > 3 || w.mates.ride) return; const [f, r] = this.local(g, x, z), d = Math.hypot(f, r);
    if (w.stars) { if (this.men.length > 1 && d < 26) { const m = this.men[0]; if (w.c.solid.ray(m.x, m.z, x, z, 1.6) >= 1) { this.say('That one is wanted! Everybody!'); this.join(); } } }
    else if (!jump && was && !out && d < g.hw + 5) { if (this.pass) this.pass = false; else this.chase(1, pick(RUN)); }
    else if (!jump && !was && out && d < g.hw + 5) { this.pass = false; this.asked = true; if (Math.random() < 0.6) this.say(['Leaving already? It is not even lunch.', 'To come back in, you need your card!', 'Bring me a mhadjeb!']); }
    if (d > 30) { this.asked = false; if (out) this.pass = false; }
    if (out && !this.asked && !this.pass && !w.stars && d < (w.car ? 20 : 14)) { this.asked = true; this.say(ASK); if (!this.told) { this.told = true; ui.help(isTouch ? 'Go to the yellow line and tap <b>Use</b> to show your student card. Or run past them.' : `Go to the yellow line and press ${key('KeyE')} to show your student card. Or run past them.`, 8); } }
    // the barrier stops a slow car. a fast one goes through it
    const v = w.car; if (v && f < 2 && Math.abs(r) < g.hw) { const nose = f + SPEC[v.t].l / 2 * Math.abs(Math.cos(angDiff(v.yaw, g.yaw))), a = this.arms.find((q) => q.g === g && q.r === (r < 0 ? -1 : 1)); if (a && !a.bad && a.a < 0.7 && nose > -1.05 && f < -0.95) { const s = Math.sin(g.yaw), c = Math.cos(g.yaw), into = v.vx * s + v.vz * c; if (into > 7) { a.bad = 25; a.fly = 0.001; audio.hit(1); audio.bonk(); v.hp -= 6; w.p.hp = Math.max(5, w.p.hp - 4); this.chase(2, 'MY BARRIER! They broke my barrier!'); } else { const k = nose + 1.05; v.x -= s * k; v.z -= c * k; if (into > 0) { v.vx -= s * into; v.vz -= c * into; if (into > 2) audio.hit(0.25); } } } }
    void dt;
  }
  // ---------- them ----------
  update(dt: number, act: boolean) {
    this.t += dt; this.act = act; const w = this.w, p = w.p; let g: Gate | null = null, bd = 95; for (const q of GATES) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; g = q; } }
    if (this.g && g !== this.g && Math.hypot(this.g.x - p.x, this.g.z - p.z) > 110) this.leave(); if (g && !this.g) this.come(g); if (act) this.you(dt); else this.out = null; this.bars(dt); g = this.g; if (!g) return;
    // agents walk back to their post, one after the other, out of the guard post
    this.fill -= dt; if (!w.stars && this.fill < 0) { this.fill = 1.5; const N = g.car ? 7 : 4; for (let i = 0; i < N; i++) if (!this.men.some((m) => m.i === i)) { const [x, z] = g.at(4, g.hw + 1.6), b = this.body(AGENT(), x, z, g.yaw); if (b) this.men.push({ ...b, i, wait: 0 }); break; } }
    const D = this.dash, head = this.line[0]; for (const m of this.men) {
      if (D?.m === m) continue; const [x, z] = this.post(m.i, g), dp = Math.hypot(p.x - m.x, p.z - m.z), you = !w.fly && dp < 9, busy = m.i === 0 && head && this.next < 1.6, face = you ? Math.atan2(p.x - m.x, p.z - m.z) : busy ? Math.atan2(head.x - m.x, head.z - m.z) : g.yaw + Math.PI + Math.sin(this.t * 0.4 + m.i * 2) * 0.7; const still = busy ? poses.talk(this.t) : you && this.out && !this.pass && m.i < 2 && !w.stars ? this.halt() : null; this.step(m, x, z, 1.7, dt, still, face);
      if (!w.car && dp < 0.75 && dp > 0.01) { p.x += ((p.x - m.x) / dp) * (0.75 - dp); p.z += ((p.z - m.z) / dp) * (0.75 - dp); }
    }
    // the queue: a card, a look, the next one
    this.next -= dt; if (this.next < 0 && this.line.length) { const b = this.line.shift()!; this.free(b, ...g.at(24, -1)); this.next = rand(2.6, 5); } if (this.line.length < 4 && this.next < 2) { const [x, z] = g.at(-11, -g.hw * 0.42), b = this.body(randomLook(), x, z, g.yaw); if (b) this.line.push(b); }
    this.line.forEach((b, i) => { const [x, z] = this.place(i, g!), card = i === 0 && this.next < 1.6 ? { ...poses.idle(this.t), ra: [1.35, 0.05, 0.3] as Pose['ra'] } : null; this.step(b, x, z, 1.5, dt, card, g!.yaw); });
    this.runner(dt, g, bd);
  }
  private halt(): Pose { const p = poses.idle(this.t); p.ra = [1.45, 0.05, 0.25]; return p; }
  /** some students have no card either */
  private wait = 12;
  private runner(dt: number, g: Gate, d: number) {
    const D = this.dash, w = this.w; if (!D) { this.wait -= dt; if (this.wait > 0 || d > 55 || w.stars || this.busy) return; this.wait = rand(22, 40); const m = this.men.find((q) => q.i === 1), r = g.hw * 0.35, [x, z] = g.at(-12, r), b = this.body(randomLook(), x, z, g.yaw); if (b) this.dash = { b, m: m || null, f: -12, r, t: 0, end: rand(14, 24), caught: Math.random() < 0.55 }; return; }
    D.t += dt; if (D.f < D.end) { const o = D.f; D.f += dt * 6.4; const [x, z] = g.at(D.f, D.r); if (o < 0 && D.f >= 0 && d < 40) { this.say(RUN); audio.yelp(0.3); } if (crosses(D.b.x, D.b.z, x, z) || !w.c.solid.free(x, z, 0.3)) D.end = D.f; else { D.b.x = x; D.b.z = z; } D.b.yaw = g.yaw; D.b.ph += dt * 6.4 * 1.45; w.crowd.set(D.b.s, D.b.x, 0, D.b.z, D.b.yaw, poses.walk(D.b.ph, 0.95)); D.t = 0; if (D.m && D.f > -1) { const [a, c] = g.at(D.f - 2.3, D.r + 0.3), q = poses.walk(D.b.ph + 1, 0.9); q.ra = [2.4, 0.2, 0.4]; D.m.x += (a - D.m.x) * damp(7, dt); D.m.z += (c - D.m.z) * damp(7, dt); D.m.yaw = g.yaw; w.crowd.set(D.m.s, D.m.x, 0, D.m.z, g.yaw, q); } else if (D.m) w.crowd.set(D.m.s, D.m.x, 0, D.m.z, D.m.yaw, this.halt()); return; }
    if (D.caught && D.m && D.t < 3.5) { if (D.t - dt <= 0 && d < 40) ui.sub('Student', pick(['OK, OK! I have it! It is in my other bag!', 'I study here! Ask anybody! …Not him.', 'I was not running. I am in the athletics club.'])); const y = Math.atan2(D.b.x - D.m.x, D.b.z - D.m.z); w.crowd.set(D.m.s, D.m.x, 0, D.m.z, y, poses.talk(this.t)); w.crowd.set(D.b.s, D.b.x, 0, D.b.z, y + Math.PI, { ...poses.idle(this.t), la: [2.4, 0.3, 0.6], ra: [2.4, 0.3, 0.6] }); return; }
    this.free(D.b, ...g.at(28, 0)); this.dash = null;
  }
  private bars(dt: number) {
    const w = this.w; for (const a of this.arms) {
      const m = a.m; if (Math.hypot(a.g.x - w.p.x, a.g.z - w.p.z) > 180) continue;
      if (a.bad > 0) { a.bad -= dt; if (a.fly) { a.fly += dt; const t = a.fly, [x, z] = a.g.at(-0.95 + t * 7, a.r * (a.g.hw - 0.1)); m.position.set(x, Math.max(0.1, 1 + t * 5 - t * t * 7), z); m.rotation.z = t * 5; if (t > 0.6 && m.position.y <= 0.11) a.fly = 0; } if (a.bad <= 0) { const [x, z] = a.g.at(-0.95, a.r * (a.g.hw - 0.1)); m.position.set(x, 1, z); m.rotation.z = a.a = 0; a.bad = a.fly = 0; } continue; }
      const mine = w.car && a.g === this.g && this.act ? this.local(a.g, w.car.x, w.car.z) : null, up = (mine && Math.abs(mine[0]) < 13 && (this.pass || (!this.out && mine[0] > -2)) && mine[1] * a.r > -1.5) || w.fleet.list.some((v) => { if (!v.ai) return false; const [f, r] = this.local(a.g, v.x, v.z); return Math.abs(f) < 11 && r * a.r > -1 && Math.abs(r) < a.g.hw + 1; });
      a.a = clamp(a.a + (up ? 1.7 : -1.3) * dt, 0, 1.35); m.rotation.z = -a.r * a.a;
    }
  }
}
