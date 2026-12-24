import * as THREE from 'three';
import { audio } from './audio';
import { poses } from './crowd';
import { RideDrone } from './drone';
import { gfx } from './gfx';
import { input, isTouch } from './input';
import { mateLook, nameTag, sample } from './mates';
import { HUES, net, num, type Mate, type State } from './net';
import { couscous, drop } from './props';
import { brain, chase, NAMES, pilot, SKILL, smoke, wing, type Brain } from './rivals';
import { persist, save } from './save';
import * as T from './textures';
import { EVS, markAt, Route, TRACKS, type Ev, type Track } from './tracks';
import { $, html, key, ui } from './ui';
import { angDiff, clamp, damp, lerp, pick, rand, seeded, shuffle } from './util';
import { drive, SPEC, speed, type Vehicle, type VType } from './vehicles';
import type { World } from './world';

/** The Bab Ezzouar Cup: rounds of races, drones, drifting and couscous, alone against the computer or with friends.
 *  Everybody plays their own car. One player, the boss, also moves the computer rivals, holds the couscous and says when a round starts and ends. If the boss leaves, the next player takes over. */
const POINTS = [12, 9, 7, 5, 4, 3, 2, 1], PRIZE = [1500, 800, 400], PAY = [0.5, 1, 1.7], LEVEL = ['Easy', 'Serious', 'Monsters'], RING = 4.1, HOLD = 30, WAIT = 25;
const EV: Record<Ev, [string, string, string]> = { car: ['🏎️', 'Car race', 'First across the line'], drone: ['🚁', 'Drone race', 'Fly through every ring'], drift: ['💨', 'Drift battle', 'Most points in 75 seconds. Double inside the golden circle'], cous: ['🍲', 'Couscous war', `Keep the plate ${HOLD} seconds. Touch the car that has it to steal it`] };
type Item = 'turbo' | 'peel' | 'horn' | 'cut' | 'eye';
const ITEM: Record<Item, [string, string, string]> = { turbo: ['🥤', 'Gazouz turbo', 'two seconds of pure sugar'], peel: ['🍌', 'Banana', 'drop it behind you'], horn: ['📢', 'Mega horn', 'pushes everybody around you'], cut: ['🔌', 'Délestage', 'cuts the engine of everybody in front of you'], eye: ['🧿', 'Khamsa', 'stops the next attack'] }, ITEMS = Object.keys(ITEM) as Item[];
interface Racer { id: number; name: string; col: string; bot: Brain | null; gone: boolean; tot: number; got: number; val: number; x: number; y: number; z: number; yaw: number; prog: number; score: number; end: number; v: Vehicle | null; fly: RideDrone | null; slot: number; tag: THREE.Sprite | null; buf: { t: number; p: number[] }[]; item: Item | null; spin: number; cut: number; turbo: number; eye: number }
interface Round { ev: Ev; t: Track; back: boolean }
const code = (r: number[][]): Round[] => r.map(([e, t, b]) => { const ev = EVS[num(e, 0, 3) | 0], l = TRACKS[ev]; return { ev, t: l[(num(t, 0, 9) | 0) % l.length], back: !!b }; });
const fmt = (s: number) => `${s >= 60 ? `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}` : `${s.toFixed(1)} s`}`, th = (n: number) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');

export class Cup {
  phase: 'off' | 'lobby' | 'grid' | 'run' | 'board' | 'podium' = 'off'; private id = 0; private me = 1; racers: Racer[] = []; private rounds: Round[] = []; private raw: number[][] = []; private i = -1; private lv = 1; private bots = false; private T = 0; private real = 0; private route: Route | null = null; private home: [number, number] = [112, 2];
  /** may this player be invited right now? set by main */
  free: () => boolean = () => false; /** an invitation waiting for an answer */ offer: { from: number; d: { c: number; r: number[][]; l: number; b: number } } | null = null;
  constructor(private w: World) { net.on.g = (m, d) => this.take(m.id, d); const h = document.createElement('div'); h.id = 'cup'; $('#hud').append(h); const b = document.createElement('div'); b.id = 'board'; b.hidden = true; document.body.append(b); }
  get on() { return this.phase !== 'off' && this.phase !== 'lobby'; }
  get online() { return this.on && this.racers.some((r) => !r.bot && r.id !== this.me && !r.gone); }
  private get mine() { return this.racers.find((r) => r.id === this.me)!; }
  private get R() { return this.rounds[this.i]; }
  /** races are won with the clock, the rest with points */
  private get race() { return this.R.ev === 'car' || this.R.ev === 'drone'; }
  /** the player with the smallest number who is really there */
  private get boss() { const l = this.racers.filter((r) => !r.bot && !r.gone), ok = l.filter((r) => { if (r.id === this.me) return !document.hidden && !this.away; const m = net.mates.get(r.id); return m && !m.s?.z && performance.now() - m.at < 4000; }); return (ok[0] || l[0])?.id === this.me; }
  /** the game is paused on this computer */
  away = false;
  private emit(d: Record<string, unknown>) { d = { k: 'g', c: this.id, ...d }; net.send(d); this.take(this.me, d); }
  private order() { return [...this.racers].sort((a, b) => (this.race ? (a.end && b.end ? a.end - b.end : a.end ? -1 : b.end ? 1 : b.prog - a.prog) : b.score - a.score) || a.id - b.id); }
  private table() { return [...this.racers].sort((a, b) => b.tot - a.tot || b.got - a.got || a.id - b.id); }

  // ---------- the menu and the waiting room ----------
  async menu() {
    if (this.phase !== 'off' || this.w.foot.phase !== 'off') return; if (this.w.stars || this.w.job || this.w.quests.on) { ui.sub('Tonton Micro', this.w.stars ? 'With security behind you? Lose them first!' : 'Finish what you are doing first.'); return; }
    const L = net.live && net.mates.size > 0, wins = save.cups ? ` You have won it ${save.cups} time${save.cups > 1 ? 's' : ''}.` : ''; const a = await ui.choose('🏆 Bab Ezzouar Cup', `“Welcome to the only competition the university did not cancel!”${wins}\nPoints in every round. The last round counts double.`, [{ t: '🏆 Grand Cup', r: 'everything, mixed' }, ...EVS.map((e) => ({ t: `${EV[e][0]} ${EV[e][1]}`, r: EV[e][2] })), { t: 'Not now' }]); if (a < 0 || a > 4) return;
    const n = await ui.choose('How long?', 'All the rounds are played on different tracks, or in the other direction.', [{ t: '3 rounds', r: 'about 6 minutes' }, { t: '5 rounds', r: 'about 10 minutes' }, { t: '7 rounds', r: 'about 14 minutes' }, { t: 'Not now' }]); if (n < 0 || n > 2) return;
    const l = await ui.choose('Who do you want to beat?', L ? `Playing with ${net.list.map((m) => m.name).join(', ')}. The computer can fill the empty places.` : 'Five computer rivals. The better they are, the more you win.', [...LEVEL.map((q, i) => ({ t: `${q} rivals`, r: `1st place: about ${Math.round((PRIZE[0] * PAY[i] * (3 + n * 2)) / 5)} DA` })), ...(L ? [{ t: 'Only my friends', r: 'no computer' }] : []), { t: 'Not now' }]); if (l < 0 || l > (L ? 3 : 2)) return;
    this.raw = this.draw(a, 3 + n * 2); this.lv = Math.min(l, 2) === 2 && l === 3 ? 1 : l; this.bots = l < 3; this.id = 1 + Math.floor(Math.random() * 1e9); this.me = net.id || 1;
    if (!L) { this.go([this.me]); return; } this.phase = 'lobby'; this.guests = new Set([this.me]); this.lead = true; this.T = 40; net.send({ k: 'g', t: 'new', c: this.id, r: this.raw, l: this.lv, b: +this.bots }); this.lobby();
  }
  /** what: 0 mixes everything, 1 to 4 is one kind of event */
  private draw(what: number, n: number) { const mix = shuffle([0, 1, 3, 2]), o: number[][] = [], seen = [0, 0, 0, 0], at = [0, 1, 2, 3].map((e) => shuffle([...TRACKS[EVS[e]].keys()])); for (let i = 0; i < n; i++) { const e = what ? what - 1 : i < 4 ? mix[i] : [0, 1, 3][i % 3], k = seen[e]++, l = at[e]; o.push([e, l[k % l.length], +(k >= l.length || Math.random() < 0.35)]); } return o; }
  private guests = new Set<number>(); private lead = false;
  private lobby() {
    ui.busy = true; input.unlock(); ui.prompt(''); const b = $('#board'), who = (id: number) => (id === (net.id || 1) ? save.name || 'You' : net.mates.get(id)?.name || '…'); b.hidden = false; b.className = 'lob';
    b.innerHTML = `<div class="bd"><h2>🏆 Bab Ezzouar Cup</h2><p>${this.raw.length} rounds: ${code(this.raw).map((r) => EV[r.ev][0]).join(' ')}${this.bots ? `, with ${LEVEL[this.lv].toLowerCase()} rivals` : ''}</p>${[...this.guests].map((id) => `<p class="rw"><b style="color:${net.hue(id)}">${who(id)}</b><span>ready</span></p>`).join('')}<p>${this.lead ? 'Your friends received the invitation.' : 'Waiting for the start…'}</p><div class="bt"></div></div>`;
    const add = (t: string, f: () => void) => { const q = document.createElement('button'); q.textContent = t; q.onclick = () => { audio.ui(); f(); }; b.querySelector('.bt')!.append(q); }; if (this.lead) add(`Start now, ${this.guests.size} player${this.guests.size > 1 ? 's' : ''}`, () => this.start()); add('Leave', () => { net.send({ k: 'g', t: this.lead ? 'off' : 'bye', c: this.id }); this.shut(); });
  }
  private start() { const ids = [...this.guests].filter((i) => i === this.me || net.mates.has(i)).sort((a, b) => a - b); net.send({ k: 'g', t: 'go', c: this.id, ids, r: this.raw, l: this.lv, b: +this.bots }); this.go(ids); }
  /** closes the waiting room */
  private shut() { this.phase = 'off'; $('#board').hidden = true; ui.busy = false; input.end(); input.clear(); input.lock(); }
  /** answer an invitation */
  join() { const o = this.offer; if (!o || this.phase !== 'off' || this.w.foot.phase !== 'off') return; this.offer = null; if (!net.mates.has(o.from)) return; if (this.w.stars) this.w.calm(); this.id = o.d.c; this.raw = o.d.r; this.lv = o.d.l; this.bots = !!o.d.b; this.me = net.id; this.lead = false; this.guests = new Set([o.from, this.me]); this.phase = 'lobby'; this.T = 60; net.send({ k: 'g', t: 'in', c: this.id }); this.lobby(); }
  private async invited(m: Mate, d: { c: number; r: number[][]; l: number; b: number }) {
    const o = (this.offer = { from: m.id, d }); audio.airhorn(); this.w.mates.log(`<b style="color:${net.hue(m.id)}">${m.name}</b> starts a Bab Ezzouar Cup. Join from the menu, under Friends.`); if (!this.free()) return;
    const i = await ui.choose(`🏆 ${m.name} challenges you!`, `Bab Ezzouar Cup, ${d.r.length} rounds: ${code(d.r).map((r) => EV[r.ev][0]).join(' ')}\nThe cars and the drones are ready. Are you?`, [{ t: 'Accept the challenge' }, { t: 'I am scared' }], 25); if (i === 0 && this.offer === o) this.join(); else if (i === 0) ui.sub('', 'Too late, the cup has started.');
  }
  // ---------- messages ----------
  private take(from: number, d: Record<string, unknown>) {
    const c = num(d.c, 0, 1e9), rr = (v: unknown) => (Array.isArray(v) ? v.slice(0, 7).map((q) => (Array.isArray(q) ? q.slice(0, 3).map((k) => num(k, 0, 9)) : [0, 0, 0])) : []); const m = net.mates.get(from);
    if (d.t === 'new') { const r = rr(d.r); if (m && r.length && this.phase === 'off') void this.invited(m, { c, r, l: num(d.l, 0, 2, 1) | 0, b: d.b ? 1 : 0 }); return; }
    if ((d.t === 'off' || d.t === 'go') && this.offer?.d.c === c) this.offer = null; if (c !== this.id || this.phase === 'off') return;
    if (this.phase === 'lobby') { if (d.t === 'in') { if (this.lead) { this.guests.add(from); audio.ok(); net.send({ k: 'g', t: 'who', c, ids: [...this.guests] }); this.lobby(); } } else if (d.t === 'who' && !this.lead) { this.guests = new Set((Array.isArray(d.ids) ? d.ids : []).slice(0, 8).map((q: unknown) => num(q, 1, 8, 1) | 0)); this.lobby(); } else if (d.t === 'bye') { this.guests.delete(from); this.lobby(); } else if (d.t === 'off') { this.shut(); ui.sub('', 'The cup was cancelled.'); } else if (d.t === 'go' && !this.lead) { const ids = (Array.isArray(d.ids) ? d.ids : []).slice(0, 8).map((q: unknown) => num(q, 1, 8, 1) | 0); this.raw = rr(d.r); if (ids.includes(this.me) && this.raw.length) this.go(ids); else this.shut(); } return; }
    const r = this.racers.find((q) => q.id === from); if (!r || r.bot) return; const i = num(d.i, 0, 9) | 0;
    if (d.t === 'r' && i > this.i && i < this.rounds.length) this.load(i, Array.isArray(d.g) ? d.g.slice(0, 8).map((q) => num(q, 0, 20) | 0) : [], num(d.s, 0, 1e9));
    else if (d.t === 'bye') this.lost(r); else if (d.t === 'e' && i === this.i && (this.phase === 'run' || this.phase === 'grid') && Array.isArray(d.l)) this.result(d.l as unknown[]);
    else if (this.phase !== 'run' || i !== this.i) return;
    else if (d.t === 'p') this.lay(num(d.n, 0, 1e6), num(d.x, -999, 999), num(d.y, 0, 90), num(d.z, -999, 999), num(d.w, 0, 20)); else if (d.t === 'q') this.pull(num(d.n, 0, 1e6)); else if (d.t === 'h') this.plate(num(d.to, 0, 20) | 0, num(d.x, -999, 999), num(d.z, -999, 999)); else if (d.t === 'u') this.blast(num(d.w, 0, 20) | 0, d.a === 'cut' ? 'cut' : 'horn'); else if (d.t === 'o' && this.boss && this.hold === num(d.w, 0, 20)) this.emit({ t: 'h', i: this.i, to: 0, x: num(d.x, -999, 999), z: num(d.z, -999, 999) });
  }
  /** what the others must know, added to the shared state */
  snap(s: State) { if (!this.on || this.i < 0) return; const m = this.mine; s.u = [this.i, m.prog, m.score, m.end].map((n) => Math.round(n * 100) / 100); if (this.boss) { s.b = this.racers.filter((r) => r.bot).map((r) => [r.id, r.x, r.y, r.z, r.yaw, r.prog, r.score, r.end, this.i].map((n) => Math.round(n * 100) / 100)); if (this.R.ev === 'cous') s.o = this.racers.flatMap((r) => [r.id, Math.round(r.score * 10) / 10]); } }
  private lost(r: Racer) { if (r.gone) return; r.gone = true; r.tag = null; if (this.phase === 'run' || this.phase === 'grid') ui.sub('Tonton Micro', `${r.name} has left. Officially: a stomach ache.`, 4); if (this.hold === r.id && this.boss) this.emit({ t: 'h', i: this.i, to: 0, x: r.x, z: r.z }); }

  // ---------- one round after the other ----------
  private go(ids: number[]) {
    const w = this.w; $('#board').hidden = true; ui.busy = false; input.end(); input.clear(); input.lock(); this.home = [w.p.x, w.p.z]; w.setTarget(null); w.photo = 0; this.rounds = code(this.raw); this.i = -1; this.stash = [];
    const mk = (id: number, name: string, col: string, bot: Brain | null): Racer => ({ id, name, col, bot, gone: false, tot: 0, got: 0, val: 0, x: 0, y: 0, z: 0, yaw: 0, prog: 0, score: 0, end: 0, v: null, fly: null, slot: -1, tag: null, buf: [], item: null, spin: 0, cut: 0, turbo: 0, eye: 0 });
    this.racers = ids.map((id) => mk(id, id === this.me ? save.name || 'You' : net.mates.get(id)?.name || 'Student', net.hue(id), null)); const cols = HUES.filter((h) => !this.racers.some((r) => r.col === h)); if (this.bots) for (let k = 0; this.racers.length < 6; k++) this.racers.push(mk(11 + k, NAMES[k], cols[k % cols.length], brain(SKILL[this.lv] * (1 - k * 0.014))));
    this.phase = 'board'; this.T = 0; this.real = performance.now(); this.rushed = true; audio.radio(1 + ((Math.random() * 3) | 0));
  }
  private rushed = false; private stash: Vehicle[] = [];
  private nextRound() { const g = this.i < 0 ? shuffle(this.racers.filter((r) => !r.gone)) : this.table().reverse().filter((r) => !r.gone); this.emit({ t: 'r', i: this.i + 1, g: g.map((r) => r.id), s: Math.floor(Math.random() * 1e9) }); }
  /** grid: the leader of the cup starts last */
  private load(i: number, grid: number[], seed: number) {
    const w = this.w, C = w.c; this.clean(); this.i = i; this.phase = 'grid'; this.T = -6.4; this.real = performance.now(); this.rushed = false; $('#board').hidden = true; ui.clear(); w.calm(); if (w.bigMap) w.toggleMap(); const { ev, t, back } = this.R, R = (this.route = ev === 'car' ? Route.road(C, t, back) : ev === 'drone' ? Route.air(t, back) : null), rnd = seeded(seed), mid = t.pts[0]; this.hold = 0; this.heat = 0; this.step = 0; this.next = 1; this.combo = 0; this.told = 0; this.dark = 15; this.last = 0; this.peels = []; this.count = 0;
    // an empty road: whatever is parked on it comes back after the cup
    for (const v of [...w.fleet.list]) { if (v === w.car || this.racers.some((r) => r.v === v)) continue; if (v.ai) { w.fleet.remove(v); continue; } let hit = !R && Math.hypot(v.x - mid[0], v.z - mid[1]) < t.r + 14; if (R && ev === 'car') for (let s = 0; s < R.L && !hit; s += 4) { const [x, z] = R.at(s); hit = Math.hypot(v.x - x, v.z - z) < 3.6; } if (hit) { w.fleet.remove(v); if (!v.net) this.stash.push(v); } }
    for (const r of this.racers) { r.prog = r.score = r.end = r.got = r.val = r.spin = r.cut = r.turbo = r.eye = 0; r.item = null; r.buf = []; if (r.gone) continue; const n = Math.max(0, grid.indexOf(r.id)), side = n % 2 ? 1.5 : -1.5; let x: number, z: number, y = 0, yaw: number;
      if (R) { const s = -(4 + n * (ev === 'car' ? 3.6 : 2.6)); [x, z] = R.side(s, side); yaw = R.yaw(s); y = ev === 'drone' ? R.at(0)[2] : 0; r.prog = s; if (ev === 'car') [x, z] = C.solid.push(x, z, 1.2); } else { const a = (n / Math.max(1, this.racers.length)) * Math.PI * 2, d = t.r * 0.72; [x, z] = C.spot(mid[0] + Math.sin(a) * d, mid[1] + Math.cos(a) * d, 1.6); yaw = Math.atan2(mid[0] - x, mid[1] - z) + (ev === 'drift' ? 1 : 0); }
      Object.assign(r, { x, y, z, yaw }); const paint = new THREE.Color(r.col).getHex(), type: VType = t.car; if (r.id === this.me) { w.place(x, z, yaw); this.last = r.prog; if (ev === 'drone') { w.p.y = y; w.lift(); } else { w.car = r.v = w.fleet.add(type, x, z, yaw, paint, false); } w.cam.pitch = 0.2; w.cam.idle = 2; } else if (r.bot) { Object.assign(r.bot, { s: r.prog, v: 0, jam: 0, back: 0, wait: 0, T: 0 }); if (ev === 'drone') { r.fly = new RideDrone(paint); C.scene.add(r.fly.g); r.slot = w.crowd.add(mateLook(r.id)); if (r.slot < 0) { w.dropPed(); r.slot = w.crowd.add(mateLook(r.id)); } } else { r.v = w.fleet.add(type, x, z, yaw, paint, false); r.v.net = r.id; } r.tag = nameTag(r.name, r.col); C.scene.add(r.tag); }
    }
    this.dress(ev, t, R, rnd); w.gps = []; const last = i === this.rounds.length - 1; ui.big(`${EV[ev][0]} ${t.n}${back && R ? ', backwards' : ''}`, `Round ${i + 1} of ${this.rounds.length} · ${last ? 'THE LAST ONE. DOUBLE POINTS' : EV[ev][2]}${R ? ` · ${t.laps} laps` : ''}`, false, 3); audio.bingbong(); if (this.i === 0) ui.help(`${isTouch ? 'Tap the item button' : `${key('KeyE')} or ${key('Mouse0')}`} to use what you find in the boxes. ${isTouch ? 'Tap <b>Reset</b>' : key('KeyF')} puts you back on the track. Accelerate just before GO for a perfect start.`, 9); else if (ev === 'drone' && !isTouch) ui.help(`${key('Space')} up ${key('KeyQ')} down, turn with the mouse or ${key('KeyA')} ${key('KeyD')}. Let go of ${key('KeyW')} to slow down before a sharp turn. Every clean ring makes you faster.`, 8);
  }
  private result(l: unknown[]) {
    for (const q of l.slice(0, 16)) { if (!Array.isArray(q)) continue; const r = this.racers.find((k) => k.id === q[0]); if (r) { r.val = num(q[1], 0, 1e7); r.got = num(q[2], 0, 99); r.tot = num(q[3], 0, 999); } }
    const L = this.order(), m = this.mine, pl = L.indexOf(m), R = this.R, last = this.i === this.rounds.length - 1; this.phase = 'board'; this.T = 0; this.real = performance.now(); this.rushed = false; this.w.rush = 0; ui.clear();
    if (pl === 0) { audio.win(); audio.youyou(0.7); } else if (pl < 3) audio.ok(); else audio.trombone(); const id = R.t.id + (R.back ? '-back' : ''); let rec = ''; if (this.race && m.end && (!save.best[id] || m.end < save.best[id])) { rec = save.best[id] ? 'New record!' : ''; save.best[id] = m.end; persist(); }
    this.show(`Round ${this.i + 1} of ${this.rounds.length}: ${R.t.n}`, rec || pick(pl === 0 ? ['“And the winner is… the one who never comes to class!”', '“What a pilot! What a waste of a scholarship!”'] : pl < 3 ? ['“Not bad! Your mother will only tell half the family.”', '“So close. Like your average.”'] : ['“Ouch. Even the tram was faster.”', '“The important thing is to participate. No, it is not.”']), last ? '' : `Next: ${EV[this.rounds[this.i + 1].ev][0]} ${this.rounds[this.i + 1].t.n}${this.i + 2 === this.rounds.length ? ', double points' : ''}`);
  }
  /** the table between two rounds, in the order of the cup */
  private show(t: string, s: string, foot: string) { const b = $('#board'), race = this.race, L = this.table(), rk = this.order(); b.hidden = false; b.className = ''; b.innerHTML = `<div class="bd"><h2>${t}</h2><p>${s}</p>${L.map((r, i) => `<p class="rw${r.id === this.me ? ' me' : ''}${r.gone ? ' off' : ''}"><i>${i + 1}</i><b style="color:${r.col}">${r.name}</b><span>${th(rk.indexOf(r) + 1)}${race ? (r.val ? `, ${fmt(r.val)}` : ', not finished') : `, ${Math.round(r.val)}${this.R.ev === 'cous' ? ' s' : ''}`}</span><em>+${r.got}</em><u>${r.tot}</u></p>`).join('')}<p class="ft">${foot}</p><div class="bt"></div></div>`; }
  private referee() {
    const L = this.racers.filter((r) => !r.gone), T = this.T, hum = L.filter((r) => !r.bot); let over = false;
    if (this.race) { const e = L.filter((r) => r.end), first = Math.min(...e.map((r) => r.end)); over = e.length === L.length || (e.length > 0 && T > first + WAIT) || (hum.every((r) => r.end) && T > Math.max(...hum.map((r) => r.end)) + 5) || T > 400; } else over = this.R.ev === 'drift' ? T > 76.5 : T > 120 || L.some((r) => r.score >= HOLD);
    if (!over) return; const x = this.i === this.rounds.length - 1 ? 2 : 1; const O = this.order().filter((r) => !r.gone); this.emit({ t: 'e', i: this.i, l: this.racers.map((r) => { const done = this.route ? this.route.L * this.R.t.laps : 0; if (this.race && r.bot && !r.end && hum.every((h) => h.end) && r.prog > done * 0.6) r.end = Math.max(T, (T * done) / r.prog); const k = O.indexOf(r), p = k < 0 ? 0 : (POINTS[k] || 0) * x; return [r.id, this.race ? r.end : r.score, p, r.tot + p]; }) });
  }
  // ---------- things on the track ----------
  private stuff = new THREE.Group(); private gates: THREE.Mesh[] = []; private arrows: THREE.InstancedMesh | null = null; private boxes: { m: THREE.Mesh; x: number; y: number; z: number; off: number }[] = []; /** when the next power cut may happen */ private dark = 0; private peels: { n: number; w: number; x: number; y: number; z: number; t: number; m: THREE.Object3D }[] = []; private pot: THREE.Group | null = null; private beam: THREE.Mesh | null = null; private zone: THREE.Mesh | null = null; private spots: [number, number][] = []; private count = 0;
  private glow(c: number, k = 2.4) { const m = new THREE.MeshBasicMaterial({ color: c }); if (gfx.q) m.color.multiplyScalar(k); return m; }
  private dress(ev: Ev, t: Track, R: Route | null, rnd: () => number) {
    const S = (this.stuff = new THREE.Group()), C = this.w.c; C.scene.add(S); const mid = t.pts[0];
    if (R) {
      const g = ev === 'car' ? new THREE.TorusGeometry(4.6, 0.16, 10, 40, Math.PI) : new THREE.TorusGeometry(RING, 0.17, 12, 48); this.gates = [0xffb300, 0x2f9dff, 0x2f9dff].map((c, i) => { const m = new THREE.Mesh(g, this.glow(c, i ? 1.2 : 2.6)); S.add(m); return m; });
      if (ev === 'car') { const s = new THREE.Shape([[-0.9, -0.5], [0, 0.4], [0.9, -0.5], [0.9, 0.15], [0, 1.05], [-0.9, 0.15]].map(([x, y]) => new THREE.Vector2(x, y))); this.arrows = new THREE.InstancedMesh(new THREE.ShapeGeometry(s).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -14, polygonOffsetUnits: -70 }), 15); this.arrows.frustumCulled = false; for (let k = 0; k < 15; k++) this.arrows.setColorAt(k, new THREE.Color(0xffffff)); S.add(this.arrows); }
      const [x, z, y] = R.at(0), flag = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 1.1), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map: T.canvasTex(736, 88, (c) => { for (let i = 0; i < 34; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#111' : '#f6f2e8'; c.fillRect(i * 22, j * 22, 22, 22); } c.fillStyle = '#c33b2e'; c.fillRect(150, 8, 436, 72); c.fillStyle = '#fff'; c.font = '54px Anton, Impact'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('BAB EZZOUAR CUP', 368, 47, 420); }, false) })); flag.position.set(x, y + (ev === 'car' ? 5.4 : 5), z); flag.rotation.y = R.yaw(0) + Math.PI; S.add(flag);
    } else { const wall = new THREE.Mesh(new THREE.CylinderGeometry(t.r, t.r, 3, 72, 1, true), new THREE.MeshBasicMaterial({ color: 0xff5a44, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, alphaMap: this.w.fade })); wall.position.set(mid[0], 1.5, mid[1]); S.add(wall); }
    // golden circles of the drift battle: the same for everybody
    if (ev === 'drift') { this.spots = Array.from({ length: 5 }, () => { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * (t.r - 13); return [mid[0] + Math.sin(a) * d, mid[1] + Math.cos(a) * d]; }); this.zone = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 1.7, 60, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc22e, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, alphaMap: this.w.fade })); S.add(this.zone); }
    if (ev === 'cous') { this.pot = couscous(); this.pot.scale.setScalar(1.7); S.add(this.pot); this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 30, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc22e, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })); S.add(this.beam); this.potAt = [mid[0], mid[1]]; }
    this.boxes = []; if (ev !== 'drift') { const g = new THREE.BoxGeometry(1.05, 1.05, 1.05), m = new THREE.MeshBasicMaterial({ map: T.canvasTex(128, 128, (c) => { c.fillStyle = '#f2b22c'; c.fillRect(0, 0, 128, 128); c.strokeStyle = '#7a3d00'; c.lineWidth = 10; c.strokeRect(8, 8, 112, 112); c.fillStyle = '#5a2400'; c.font = '92px Anton, Impact'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('؟', 64, 62); }, false) }), put = (x: number, y: number, z: number) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); S.add(o); this.boxes.push({ m: o, x, y, z, off: 0 }); };
      if (R) { const n = Math.max(2, Math.round(R.L / (ev === 'car' ? 135 : 120))); for (let k = 0; k < n; k++) { const s = ((k + 0.55) / n) * R.L; for (const d of ev === 'car' ? [-1.9, 0, 1.9] : [0]) { const [x, z] = R.side(s, d); put(x, ev === 'car' ? 0.95 : R.at(s)[2] + 0.9, z); } } } else for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.28 + rnd() * 0.5; put(mid[0] + Math.sin(a) * t.r * 0.55, 0.95, mid[1] + Math.cos(a) * t.r * 0.55); } }
  }
  private lay(n: number, x: number, y: number, z: number, w: number) { if (this.peels.length > 24) this.pull(this.peels[0].n); const m = this.w.fun.peel(); m.scale.setScalar(this.R.ev === 'drone' ? 5 : 3); m.position.set(x, y, z); this.stuff.add(m); this.peels.push({ n, w, x, y, z, t: 0, m }); }
  private pull(n: number) { const i = this.peels.findIndex((p) => p.n === n); if (i >= 0) { this.peels[i].m.removeFromParent(); this.peels.splice(i, 1); } }
  /** takes away everything that belongs to the round */
  private clean() {
    const w = this.w; for (const r of this.racers) { if (r.v) { w.fleet.remove(r.v); if (w.car === r.v) w.car = null; r.v = null; } r.fly?.g.removeFromParent(); r.fly = null; if (r.slot >= 0) w.crowd.remove(r.slot); r.slot = -1; if (r.tag) { r.tag.removeFromParent(); r.tag.material.map?.dispose(); r.tag.material.dispose(); r.tag = null; } }
    for (const p of this.peels) p.m.removeFromParent(); this.peels = []; if (this.arrows) { this.arrows.dispose(); this.arrows = null; } for (const m of [this.zone]) if (m) (m.material as THREE.MeshBasicMaterial).alphaMap = null; this.stuff.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial; if (m && 'alphaMap' in m) m.alphaMap = null; }); drop(this.stuff); this.stuff = new THREE.Group(); this.gates = []; this.boxes = []; this.pot = this.beam = this.zone = null; w.cine = null; w.rush = 0; w.drift.clear();
  }
  // ---------- items ----------
  private give(r: Racer) { const k = this.order().indexOf(r) / Math.max(1, this.racers.length - 1), bag: Item[] = k < 0.2 ? ['peel', 'peel', 'eye', 'eye', 'horn'] : k < 0.6 ? ['turbo', 'turbo', 'peel', 'horn', 'eye'] : ['turbo', 'turbo', 'turbo', 'horn', ...(this.dark < this.T && (!r.bot || Math.random() < 0.4) ? ['cut' as Item] : [])]; r.item = pick(this.R.ev === 'cous' ? (this.hold === r.id ? ['turbo', 'eye', 'peel', 'horn'] : ['turbo', 'horn', 'turbo', 'peel']) : bag); }
  private use(r: Racer) {
    const i = r.item; if (!i) return; r.item = null; const me = r.id === this.me, near = Math.hypot(r.x - this.w.p.x, r.z - this.w.p.z) < 40; if (i === 'turbo') { r.turbo = 2.1; if (near) { audio.burp(0.7); audio.hiss(0.6, 900, 0.3, 0.6); } } else if (i === 'eye') { r.eye = 18; if (me) audio.ok(); }
    else if (i === 'peel') { const d = this.R.ev === 'drone' ? 2.6 : 3.6; this.emit({ t: 'p', i: this.i, n: r.id * 1000 + this.count++, w: r.id, x: r.x - Math.sin(r.yaw) * d, z: r.z - Math.cos(r.yaw) * d, y: r.y + (this.R.ev === 'drone' ? 0.4 : 0) }); if (me) audio.squeak(); } else this.emit({ t: 'u', i: this.i, a: i, w: r.id });
  }
  /** a horn or a power cut. every player decides for their own car, the boss for the computer */
  private blast(who: number, a: 'horn' | 'cut') {
    const u = this.racers.find((r) => r.id === who); if (!u) return; const d0 = Math.hypot(u.x - this.w.p.x, u.z - this.w.p.z); if (a === 'horn') { if (d0 < 60) audio.airhorn(); } else { this.dark = this.T + 22; audio.tone(300, 0.7, 'sawtooth', 0.16, 40); if (who !== this.me) this.w.mates.log(`🔌 <b style="color:${u.col}">${u.name}</b> cut the electricity`); }
    for (const r of this.racers) { if (r === u || r.end || r.gone || !(r.id === this.me || (r.bot && this.boss))) continue; if (a === 'cut') { if (r.prog > u.prog && !this.shield(r)) { r.cut = 2.2; if (r.id === this.me) ui.big('DÉLESTAGE', `${u.name} cut your engine`, true, 1.6); } } else { const dx = r.x - u.x, dz = r.z - u.z, d = Math.hypot(dx, dz); if (d < 15 && Math.abs(r.y - u.y) < 8 && !this.shield(r)) this.hit(r, u.name, (dx / (d || 1)) * 9, (dz / (d || 1)) * 9); } }
  }
  private shield(r: Racer) { if (r.eye <= 0) return false; r.eye = 0; if (r.id === this.me) { audio.boing(0.7); ui.sub('', '🧿 The khamsa protected you.', 2.5); } return true; }
  private hit(r: Racer, by: string, x = 0, z = 0) { if (r.spin > 0) return; r.spin = 1.15; r.turbo = 0; if (r.v) { r.v.vx += x; r.v.vz += z; } if (r.id === this.me) { audio.slide(); setTimeout(() => audio.bonk(), 400); this.combo = 0; ui.sub('', by ? `${by} got you!` : 'BANANA!', 2.5); } if (this.hold === r.id) this.emit({ t: 'o', i: this.i, w: r.id, x: r.x, z: r.z }); }
  /** boxes and bananas under one racer */
  private touch(r: Racer) {
    const air = this.R.ev === 'drone', R2 = air ? 2.7 : 2.1; for (const b of this.boxes) if (b.off <= 0 && Math.hypot(b.x - r.x, b.z - r.z) < R2 && (!air || Math.abs(b.y - r.y - 0.9) < 2.6)) { if (r.id === this.me) { b.off = 5; b.m.visible = false; if (!r.item) { this.give(r); audio.ok(); const q = ITEM[r.item!]; ui.sub(q[0], `<b>${q[1]}</b> ${q[2]}`, 2.6); } } else if (!r.item) { this.give(r); r.bot!.wait = rand(1, 6); } }
    for (const p of [...this.peels]) if ((p.w !== r.id || p.t > 1.2) && Math.hypot(p.x - r.x, p.z - r.z) < (air ? 2 : 1.6) && Math.abs(p.y - r.y) < 2.4) { this.emit({ t: 'q', i: this.i, n: p.n }); if (!this.shield(r)) this.hit(r, ''); }
  }
  // ---------- couscous ----------
  private hold = 0; private safe = 0; private potAt: [number, number] = [0, 0];
  private plate(to: number, x: number, z: number) { const r = this.racers.find((q) => q.id === to); this.hold = r ? to : 0; this.safe = 1.5; if (!r) { this.potAt = [x, z]; audio.baa(0.4); return; } if (to === this.me) { audio.youyou(0.5); ui.big('YOU HAVE THE PLATE', 'Drive! Everybody wants couscous', false, 1.5); } else { audio.alert(); ui.sub('Tonton Micro', `${r.name} has the couscous!`, 2.5); } }
  private feast(dt: number) {
    const t = this.R.t, mid = t.pts[0], L = this.racers.filter((r) => !r.gone); this.safe -= dt; const h = L.find((r) => r.id === this.hold);
    if (this.boss) { if (h) h.score += dt; const p = h ? [h.x, h.z] : this.potAt, thief = this.safe > 0 ? undefined : L.filter((r) => r !== h && r.spin <= 0 && Math.hypot(r.x - p[0], r.z - p[1]) < (h ? 3.7 : 3)).sort((a, b) => Math.hypot(a.x - p[0], a.z - p[1]) - Math.hypot(b.x - p[0], b.z - p[1]))[0]; if (thief) this.emit({ t: 'h', i: this.i, to: thief.id, x: 0, z: 0 }); else if (h && Math.hypot(h.x - mid[0], h.z - mid[1]) > t.r + 5) this.emit({ t: 'h', i: this.i, to: 0, x: mid[0], z: mid[1] }); }
    const x = h ? h.x : this.potAt[0], z = h ? h.z : this.potAt[1]; this.pot!.position.set(x, h ? 1.55 : 0.5 + Math.sin(this.T * 3) * 0.15, z); this.pot!.rotation.y = this.T * 1.5; this.beam!.position.set(x, 17, z);
  }
  // ---------- my own race ----------
  private next = 1; private last = 0; private combo = 0; private heat = 0; private step = 0; private told = 0; private wrong = 0; private side = 0; private auto = brain(0.6);
  /** called instead of the normal controls */
  play(dt: number) {
    const w = this.w, m = this.mine, p = w.p, v = w.car; ui.prompt(''); p.hp = 100; w.bat = 100; const [ix, iy] = input.axis();
    if (this.phase === 'grid') { this.heat = iy > 0.3 ? this.heat + dt : 0; if (v) { v.vx = v.vz = 0; v.steer = lerp(v.steer, ix, damp(9, dt)); if (this.heat > 0 && Math.random() < dt * 14) audio.hiss(0.12, 300 + Math.min(2, this.heat) * 300, 0.12); p.x = v.x; p.z = v.z; } p.v = p.vy = 0; w.cam.yaw += angDiff(w.cam.yaw, m.yaw) * damp(5, dt); return; }
    if (this.phase !== 'run') { if (v) drive(v, dt, 0, 0, true, w.c); p.v = 0; return; }
    if (m.end) { const R = this.route!; if (v) { pilot(v, R, m.prog, this.auto, dt, w.c); p.x = v.x; p.z = v.z; p.yaw = v.yaw; w.cam.yaw += dt * 0.35; } else { this.auto.off = 0; const [x, z, y, yaw] = wing(R, this.auto, dt, this.T); Object.assign(p, { x, z, y, yaw, v: this.auto.v }); w.cam.yaw += dt * 0.35; } return; }
    if (input.hit('KeyF')) this.reset(); if (input.hit('KeyE', 'Mouse0') && m.item && m.spin <= 0) this.use(m);
    const top = v ? SPEC[v.t].max : 0; if (v) {
      const heavy = this.hold === this.me ? 0.86 : 1; if (m.spin > 0) { v.yaw += 9.5 * dt * Math.min(1, m.spin * 2); const k = Math.exp(-1.6 * dt); v.vx *= k; v.vz *= k; w.cam.idle = 0.6; } w.driving(dt, m.spin > 0 ? [0, 0, false] : m.cut > 0 ? [Math.min(0, iy), ix, input.down('Space')] : undefined);
      const f = speed(v), add = (a: number, max: number) => { if (f > 0 && f < max) { v.vx += Math.sin(v.yaw) * a * dt; v.vz += Math.cos(v.yaw) * a * dt; } }; if (m.turbo > 0) add(26, top * 1.25); else if (m.spin <= 0 && m.cut <= 0 && iy > 0.3 && this.draft(m)) add(6, top * 1.1); if (heavy < 1 && f > top * 0.55) { v.vx *= Math.exp(-0.22 * dt); v.vz *= Math.exp(-0.22 * dt); }
    } else { w.rush = (1 + Math.min(8, this.combo) * 0.045) * (m.turbo > 0 ? 1.45 : 1) * (m.cut > 0 ? 0.3 : 1) * (m.spin > 0 ? 0.25 : 1) * (this.draft(m) ? 1.06 : 1); if (m.spin > 0) w.cam.yaw += 5 * dt * m.spin; w.flying(dt); }
  }
  /** right behind somebody the air is lighter */
  private draft(m: Racer) { const s = Math.sin(m.yaw), c = Math.cos(m.yaw); return this.racers.some((r) => { if (r === m || r.gone) return false; const dx = r.x - m.x, dz = r.z - m.z, f = dx * s + dz * c; return f > 3 && f < 15 && Math.abs(dx * c - dz * s) < 1.7 && Math.abs(r.y - m.y) < 2 && Math.abs(angDiff(r.yaw, m.yaw)) < 0.5; }); }
  /** back on the track, at the last checkpoint. it costs the time you need to get your speed back */
  private reset() {
    const w = this.w, m = this.mine, R = this.route, mid = this.R.t.pts[0]; let x: number, z: number, yaw: number; if (R) { const s = Math.max(0, markAt(R, this.next - 1)) + 0.5; [x, z] = R.at(s); yaw = R.yaw(s); this.last = s; if (!w.car) { w.p.y = R.at(s)[2]; w.p.vy = 0; } } else { [x, z] = w.c.spot(mid[0], mid[1], 2); yaw = m.yaw; if (this.hold === m.id) return; } m.spin = 0; m.cut = 0.8; this.combo = 0; this.side = 0; if (w.car) { Object.assign(w.car, { x, z, yaw, vx: 0, vz: 0, slide: 0 }); w.drift.clear(); } Object.assign(w.p, { x, z, yaw, v: 0 }); w.cam.yaw = yaw; audio.step(0.3);
  }
  private follow(dt: number) {
    const R = this.route, m = this.mine, p = this.w.p; if (!R || m.end) return; const N = R.marks.length * this.R.t.laps, at = markAt(R, this.next), [gx, gz, gy] = R.at(at);
    const pass = () => { this.next++; this.combo++; if (this.next > N) { m.prog = N; m.prog = markAt(R, N); m.end = Math.max(0.1, this.T); const pl = this.order().indexOf(m) + 1; audio.win(); ui.big(pl === 1 ? 'YOU WIN THE ROUND' : `${th(pl)} PLACE`, fmt(m.end), false, 3); Object.assign(this.auto, { s: m.prog, v: 14, jam: 0, back: 0 }); return; } if ((this.next - 1) % R.marks.length === 0) { const lap = (this.next - 1) / R.marks.length + 1; audio.bell(); ui.big(lap === this.R.t.laps ? 'LAST LAP' : `LAP ${lap}`, fmt(this.T), false, 1.3); } else audio.tone(this.R.ev === 'drone' ? 620 + Math.min(10, this.combo) * 70 : 880, 0.09, 'triangle', 0.14); };
    if (this.R.ev === 'car') { this.last = R.find(p.x, p.z, this.last); m.prog = Math.min(this.last, at - 0.2); if (this.last >= at - 0.6 && Math.hypot(gx - p.x, gz - p.z) < 12) { m.prog = at; pass(); } else if (this.last > at + 12 && this.T > this.told) { this.told = this.T + 4; ui.sub('', `You missed the golden gate. Go back, or ${isTouch ? 'tap Reset' : `press ${key('KeyF')}`}.`, 3); }
      const v = this.w.car; this.wrong = v && Math.hypot(v.vx, v.vz) > 5 && Math.cos(angDiff(Math.atan2(v.vx, v.vz), R.yaw(this.last))) < -0.5 ? this.wrong + dt : 0; if (this.wrong > 1.2) { this.wrong = 0; audio.bad(); ui.big('WRONG WAY', '', true, 1); }
    } else { const a = R.yaw(at), s = (p.x - gx) * Math.sin(a) + (p.z - gz) * Math.cos(a), o = this.side, rad = Math.hypot((p.x - gx) * Math.cos(a) - (p.z - gz) * Math.sin(a), p.y + 0.9 - gy - 0.9), prev = markAt(R, this.next - 1); this.side = s; m.prog = clamp(at - Math.hypot(p.x - gx, p.z - gz, p.y - gy), prev, at - 0.1); if (o < 0 && s >= 0 && rad < 25) { if (rad < RING + 0.35) { m.prog = at; this.side = 0; pass(); this.side = -9; } else { this.combo = 0; audio.bad(); ui.sub('', `Missed the ring! Come back, or ${isTouch ? 'tap Reset' : `press ${key('KeyF')}`}.`, 2.5); } } }
  }
  // ---------- the computer ----------
  private think(dt: number) {
    const w = this.w, C = w.c, ev = this.R.ev, mid = this.R.t.pts[0], hum = Math.max(...this.racers.filter((r) => !r.bot && !r.gone).map((r) => r.prog)), h = this.racers.find((r) => r.id === this.hold);
    for (const r of this.racers) { const b = r.bot; if (!b) continue; const v = r.v; if (this.T <= b.ph * 0.05) continue; const push = clamp(1 - (r.prog - hum - 25) * 0.0011, 0.93, 1.04) * (r.turbo > 0 ? 1.2 : 1);
      if (r.item && !r.end && (b.wait -= dt) < 0) this.use(r);
      if (ev === 'drone') { const [x, z, y, yaw] = r.spin > 0 ? wing(this.route!, b, dt * 0.12, this.T) : wing(this.route!, b, dt, this.T, r.end ? 0.5 : push, r.cut > 0); Object.assign(r, { x, z, y, yaw: r.spin > 0 ? r.yaw + dt * 9 : yaw }); if (!r.end) { r.prog = b.s; this.finish(r); } }
      else if (v) {
        if (r.spin > 0) { v.yaw += 9.5 * dt * Math.min(1, r.spin * 2); drive(v, dt, 0, 0, true, C); } else if (ev === 'car') { pilot(v, this.route!, r.prog, b, dt, C, r.end ? 0.6 : push, r.cut > 0); if (r.turbo > 0) { v.vx += Math.sin(v.yaw) * 14 * dt; v.vz += Math.cos(v.yaw) * 14 * dt; } }
        else if (ev === 'drift') { const q = this.spots[Math.min(4, Math.floor(this.T / 15))], a = (r.id - 11) * 1.26, far = r.id % 2 ? (this.lv < 2 ? 15 : 8) : 0, x = q[0] + Math.sin(a) * far, z = q[1] + Math.cos(a) * far; if (this.T < 75) r.score += smoke(v, x, z, b, dt, C) * 1.35 * (Math.hypot(v.x - q[0], v.z - q[1]) < 12 ? 2 : 1); else drive(v, dt, 0, 0, true, C); }
        else { let x = this.potAt[0], z = this.potAt[1]; if (h === r) { const n = this.racers.filter((o) => o !== r && !o.gone).sort((p, q) => Math.hypot(p.x - r.x, p.z - r.z) - Math.hypot(q.x - r.x, q.z - r.z))[0], A = Math.atan2(r.x - mid[0], r.z - mid[1]), da = n ? angDiff(A, Math.atan2(n.x - mid[0], n.z - mid[1])) : 0; if (Math.abs(da) > 0.15 && Math.abs(da) < 0.9 && b.wait < 0) { b.side = da > 0 ? -1 : 1; b.wait = 1.5; } b.wait -= dt; const e = A + b.side * 0.65, l = this.R.t.r * 0.68; x = mid[0] + Math.sin(e) * l; z = mid[1] + Math.cos(e) * l; } else if (h) { const d = Math.hypot(h.x - r.x, h.z - r.z), k = Math.min(1.2, d / 26) * b.skill, hv = h.v || w.mates.car(h.id); x = h.x + (hv?.vx || 0) * k; z = h.z + (hv?.vz || 0) * k; } chase(v, x, z, b, dt, C, r.cut > 0); if (r.turbo > 0 && speed(v) < 48) { v.vx += Math.sin(v.yaw) * 12 * dt; v.vz += Math.cos(v.yaw) * 12 * dt; } }
        for (const o of w.fleet.list) { if (o === v || o === w.car) continue; const dx = o.x - v.x, dz = o.z - v.z, d = Math.hypot(dx, dz), R = (SPEC[o.t].l + SPEC[v.t].l) * 0.27 + 0.4; if (d < R && d > 0.01) { const k = (R - d) * 0.5, nx = dx / d, nz = dz / d; [v.x, v.z] = C.solid.push(v.x - nx * k, v.z - nz * k, 0.9); const rel = v.vx * nx + v.vz * nz; if (rel > 0) { v.vx -= nx * rel * 0.5; v.vz -= nz * rel * 0.5; } } }
        r.x = v.x; r.z = v.z; r.yaw = v.yaw; if (ev === 'car') { const s = this.route!.find(v.x, v.z, r.prog); if (!r.end) { r.prog = s; this.finish(r); } else r.prog = s; if (b.T > 3) { b.T = 0; const [x, z] = this.route!.at(r.prog + 3); Object.assign(v, { x, z, yaw: this.route!.yaw(r.prog + 3), vx: 0, vz: 0 }); } }
      }
      if (!r.end) this.touch(r);
    }
  }
  private finish(r: Racer) { if (r.prog >= this.route!.L * this.R.t.laps) { r.end = this.T; if (this.racers.filter((k) => k.end).length === 1) ui.sub('Tonton Micro', `${r.name} wins the round! ${WAIT} seconds for everybody else!`, 4); } }
  // ---------- every frame ----------
  /** golden circle: double. outside the arena: nothing */
  get bonus() { if (this.phase !== 'run' || this.R.ev !== 'drift') return 1; const m = this.w.p, t = this.R.t, q = this.spots[Math.min(4, Math.floor(this.T / 15))]; return Math.hypot(m.x - t.pts[0][0], m.z - t.pts[0][1]) > t.r + 2 ? 0 : Math.hypot(m.x - q[0], m.z - q[1]) < 12 ? 2 : 1; }
  /** no drift points on the screen when they are worth nothing */
  get quiet() { return this.on && (this.phase !== 'run' || this.R.ev !== 'drift'); }
  /** a finished drift. true: the cup takes the points, no money */
  bank(p: number) { if (!this.on) return false; if (this.phase === 'run' && this.R.ev === 'drift' && this.T < 77) { this.mine.score += p; ui.flash('#veh', `+${p}`); if (p > 1500) audio.crowd(0.6); } return true; }
  update(dt: number) {
    if (this.phase === 'off') return; if (this.phase === 'lobby') { this.T -= dt; if (this.lead ? this.T < 0 : this.T < 0 || !net.mates.size) { if (this.lead) this.start(); else { this.shut(); ui.sub('', 'The cup did not start.'); } } return; }
    const now = performance.now(), e = this.online ? Math.min(90, (now - this.real) / 1000) : dt; this.real = now; const was = this.T; this.T += e; const w = this.w, m = this.mine;
    // where everybody is
    for (const r of this.racers) { if (r.bot || r.gone || r.id === this.me) continue; const q = net.mates.get(r.id); if (!q || now - q.at > 9000) { this.lost(r); continue; } const s = q.s, o = w.mates.where3(r.id); if (o) [r.x, r.y, r.z, r.yaw] = o; if (s?.u?.length === 4 && s.u[0] === this.i) { if (this.phase === 'run') { r.prog = s.u[1]; if (this.R.ev !== 'cous') r.score = s.u[2]; if (s.u[3] && !r.end) { r.end = s.u[3]; if (r.end) ui.sub('Tonton Micro', `${r.name} has finished!`, 3); } } } if (!this.boss && s?.b?.length) for (const k of s.b) { const b = this.racers.find((c) => c.id === k[0] && c.bot); if (!b || k[8] !== this.i || b.buf[b.buf.length - 1]?.p === k) continue; b.buf.push({ t: q.at, p: k }); if (b.buf.length > 12) b.buf.shift(); b.prog = k[5]; if (this.R.ev !== 'cous') b.score = k[6]; b.end = k[7]; } if (s?.o && !this.boss) for (let k = 0; k + 1 < s.o.length; k += 2) { const b = this.racers.find((c) => c.id === s.o![k]); if (b) b.score = s.o[k + 1]; } }
    if (this.phase === 'board') { if (this.T > (this.rushed ? 0.3 : 9)) { if (this.i === this.rounds.length - 1) this.podium(); else if (this.boss) this.nextRound(); } else if (!this.online && !this.rushed && input.hit('KeyE', 'Space', 'Enter')) this.T = 99; }
    if (this.phase === 'grid') { const n = Math.ceil(-this.T); if (n !== this.step && n > 0 && n < 4) { this.step = n; ui.big(String(n), '', false, 0.8); audio.tone(440, 0.18, 'square', 0.16); } this.fly(dt); if (this.T >= 0) this.green(); }
    if (this.phase === 'run') {
      m.x = w.p.x; m.y = w.fly ? w.p.y : 0; m.z = w.p.z; m.yaw = w.car ? w.car.yaw : w.p.yaw; if (this.boss) this.think(dt); else this.ghosts(dt); for (const r of this.racers) { r.spin = Math.max(0, r.spin - dt); r.cut = Math.max(0, r.cut - dt); r.turbo = Math.max(0, r.turbo - dt); r.eye = Math.max(0, r.eye - dt); } this.follow(dt); if (!m.end) this.touch(m); if (this.R.ev === 'cous') this.feast(dt);
      if (this.R.ev === 'drift') { if (was < 75 && this.T >= 75) { w.drift.bank(); ui.big('STOP!', 'Hands off the handbrake', false, 1.4); audio.bell(); } const k = Math.min(4, Math.floor(this.T / 15)); if (k !== this.step && this.T < 75) { this.step = k; if (k) { audio.bingbong(); ui.sub('Tonton Micro', 'The golden circle has moved!', 2.5); } } }
      if (this.boss) this.referee();
    }
    this.draw3(dt); if (this.phase === 'podium') this.party(dt);
  }
  private green() { this.phase = 'run'; this.T = Math.max(0, this.T); this.w.cine = null; this.step = 0; this.side = -9; ui.big('GO!', '', false, 0.8); audio.bell(); const h = this.heat, m = this.mine; if (h > 0.9) { m.cut = 0.9; ui.sub('', 'Too early! You flooded the engine.', 2.5); audio.fart(0.6); } else if (h > 0.08) { m.turbo = 1.3; ui.sub('', '<b>PERFECT START!</b>', 2); audio.hiss(0.5, 900, 0.3, 0.6); } }
  /** the camera flies over the grid before the start */
  private fly(dt: number) { const w = this.w, m = this.mine; if (this.T > -3.3) { w.cine = null; return; } void dt; const k = (this.T + 6.4) / 3.1, a = m.yaw + lerp(0.5, 2.6, k), d = lerp(15, 8, k), y = w.fly ? w.p.y : 0; w.cine = () => { w.camera.position.set(m.x + Math.sin(a) * d, y + lerp(6, 2.6, k), m.z + Math.cos(a) * d); w.camera.lookAt(m.x, y + 1, m.z); }; }
  /** rivals moved by the boss, seen from here */
  private ghosts(dt: number) { for (const r of this.racers) { if (!r.bot) continue; const p = sample(r.buf, 1); if (!p) continue; const ox = r.x, oz = r.z; [r.x, r.y, r.z, r.yaw] = p; Object.assign(r.bot, { s: r.prog, v: Math.hypot(r.x - ox, r.z - oz) / dt }); if (r.v) { const v = r.v; v.vx = lerp(v.vx, clamp((r.x - ox) / dt, -60, 60), damp(8, dt)); v.vz = lerp(v.vz, clamp((r.z - oz) / dt, -60, 60), damp(8, dt)); v.x = r.x; v.z = r.z; v.yaw = r.yaw; } } }
  private draw3(dt: number) {
    const w = this.w, m = this.mine, R = this.route, cam = w.camera.position; for (const r of this.racers) { if (r.fly) { r.fly.move(r.x, r.y, r.z, r.yaw, 0.32, dt); if (r.slot >= 0) { const p = poses.drive(0); p.pitch = 0.35; w.crowd.set(r.slot, r.x, r.y, r.z, r.yaw, p); } } if (r.tag) { const d = r.tag.position.set(r.x, r.y + 2.3, r.z).distanceTo(cam), k = clamp(d * 0.085, 0.75, 7); r.tag.scale.set(k * 1.6, k * 0.4, 1); r.tag.position.y += k * 0.12; r.tag.visible = this.phase !== 'podium' && d < 150; } }
    if (R && this.gates.length) { const N = R.marks.length * this.R.t.laps; this.gates.forEach((g, i) => { const n = this.next + i; g.visible = n <= N && !m.end; if (!g.visible) return; const [x, z, y] = R.at(markAt(R, n)); g.position.set(x, this.R.ev === 'car' ? 0 : y + 0.9, z); g.rotation.y = R.yaw(markAt(R, n)); g.scale.setScalar(i ? 1 : 1 + Math.sin(this.T * 7) * 0.025); }); }
    if (R && this.arrows) { const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), U = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), O = new THREE.Vector3(1, 1, 1), c = new THREE.Color(), s0 = Math.ceil((this.last + 5) / 9) * 9; for (let k = 0; k < 15; k++) { const s = s0 + k * 9, [x, z] = R.at(s), b = clamp(R.bend(s, 12) / 1.1); this.arrows.setMatrixAt(k, M.compose(P.set(x, 0.1, z), Q.setFromAxisAngle(U, R.yaw(s)), O)); this.arrows.setColorAt(k, c.setHSL(lerp(0.33, 0, b), 0.95, 0.5)); } this.arrows.instanceMatrix.needsUpdate = true; this.arrows.instanceColor!.needsUpdate = true; this.arrows.visible = !m.end; }
    for (const b of this.boxes) { if (b.off > 0 && (b.off -= dt) <= 0) b.m.visible = true; b.m.rotation.set(this.T * 0.9, this.T * 1.4, 0); } for (const p of this.peels) p.t += dt; if (this.zone) { const q = this.spots[Math.min(4, Math.floor(Math.max(0, this.T) / 15))]; this.zone.position.set(q[0], 0.85, q[1]); }
  }
  // ---------- on the screen ----------
  /** left of the screen: who is where */
  text() { if (this.i < 0 || this.phase === 'podium') return ''; const L = this.order().filter((r) => !r.gone), run = this.phase === 'run', m = this.mine; return `<h4>${this.R.t.n} · ${this.i + 1}/${this.rounds.length}</h4><ol class="cl">${L.map((r, i) => `<li class="${r === m ? 'me' : ''}"><i>${i + 1}</i><b style="color:${r.col}">${r.name}</b><span>${!run ? `${r.tot} pts` : this.race ? (r.end ? fmt(r.end) : r === m ? '' : `${r.prog > m.prog ? '+' : '−'}${Math.round(Math.abs(r.prog - m.prog))} m`) : this.R.ev === 'cous' ? `${Math.floor(r.score)} s${r.id === this.hold ? ' 🍲' : ''}` : Math.round(r.score)}</span></li>`).join('')}</ol>`; }
  hud() {
    if (!this.on || this.phase === 'podium' || this.phase === 'board' || this.i < 0) { html('#cup', ''); return; } const m = this.mine, L = this.order().filter((r) => !r.gone), pl = L.indexOf(m) + 1, R = this.route, T = Math.max(0, this.T), e = L.filter((r) => r.end), left = this.race ? (e.length && !m.end ? WAIT - (T - Math.min(...e.map((r) => r.end))) : 0) : (this.R.ev === 'drift' ? 75 : 120) - T, I = m.item ? ITEM[m.item] : null;
    html('#cup', `<b class="pl">${pl}<small>/${L.length}</small></b><div><p>${R ? `Lap ${Math.min(this.R.t.laps, Math.floor((this.next - 1) / R.marks.length) + 1)}/${this.R.t.laps} · ${fmt(T)}` : `${Math.max(0, Math.ceil(left))} s`}</p>${R && left > 0 ? `<p class="hot">Finish in ${Math.ceil(left)} s!</p>` : ''}${this.R.ev === 'drone' && this.combo > 1 ? `<p>${this.combo} clean rings</p>` : ''}${this.R.ev === 'cous' ? `<p class="${this.hold === this.me ? 'hot' : ''}">${this.hold === this.me ? 'RUN! You have the plate' : this.hold ? 'Touch the plate car!' : 'Take the plate!'}</p>` : ''}${this.R.ev === 'drift' && this.bonus !== 1 ? `<p class="hot">${this.bonus ? 'DOUBLE POINTS' : 'Outside: no points'}</p>` : ''}</div><div class="im${I ? '' : ' no'}">${I ? `<i>${I[0]}</i>${isTouch ? '' : key('KeyE')}` : m.eye > 0 ? '<i>🧿</i>' : ''}</div>`);
  }
  /** racers and the track for the small map */
  dots() { return this.on && this.i >= 0 ? this.racers.filter((r) => r.bot && this.phase !== 'podium').map((r) => ({ x: r.x, z: r.z, c: r.col })) : []; }
  line() { const R = this.route; if (!R || this.phase === 'podium') return []; const o: number[] = []; for (let s = 0; s <= R.L + 3; s += 4) { const [x, z] = R.at(s); o.push(x, z); } return o; }
  goal(): [number, number] | null { if (this.phase !== 'run') return null; if (this.route) { const [x, z] = this.route.at(markAt(this.route, this.next)); return [x, z]; } if (this.R.ev === 'drift') return this.spots[Math.min(4, Math.floor(this.T / 15))]; const h = this.racers.find((r) => r.id === this.hold); return h ? [h.x, h.z] : this.potAt; }
  buttons(): [string, string][] { const m = this.mine, i: [string, string] = ['KeyE', m?.item ? ITEM[m.item][0] : 'Item']; return this.phase === 'board' ? (this.online ? [] : [['KeyE', 'Next']]) : this.w.fly ? [['Space', 'Up'], i, ['KeyF', 'Reset'], ['KeyQ', 'Down'], ...(net.live ? [['KeyN', 'Chat']] : []) as [string, string][]] : [['Space', 'Drift'], i, ['KeyF', 'Reset'], ['KeyH', 'Horn'], ...(net.live ? [['KeyN', 'Chat']] : []) as [string, string][]]; }
  // ---------- the end ----------
  private stand: THREE.Group | null = null; private extras: { s: number; x: number; y: number; z: number }[] = []; private hub: [number, number] = [0, 0];
  private podium() {
    const w = this.w, L = this.table(), m = this.mine, pl = L.indexOf(m); this.clean(); this.route = null; this.phase = 'podium'; this.T = 0; w.car = null; const [cx, cz] = (this.hub = w.c.spot(104, -2, 5)), g = (this.stand = new THREE.Group()); w.c.scene.add(g);
    [[0, 1.1, 0xf2b22c], [-1.9, 0.75, 0xc9ced3], [1.9, 0.5, 0xb87333]].forEach(([x, h, c], i) => { const b = new THREE.Mesh(new THREE.BoxGeometry(1.8, h, 1.5), new THREE.MeshStandardMaterial({ color: c, roughness: 0.45 })); b.position.set(x, h / 2, 0); b.castShadow = b.receiveShadow = true; const n = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ transparent: true, map: T.canvasTex(64, 64, (k) => { k.font = '52px Anton, Impact'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillStyle = '#14110d'; k.fillText(String(i + 1), 32, 34); }, false) })); n.position.set(x, h / 2, 0.76); g.add(b, n); }); g.position.set(cx, 0, cz);
    const at = (i: number): [number, number, number] => (i < 3 ? [cx + [0, -1.9, 1.9][i], [1.1, 0.75, 0.5][i], cz] : [cx + (i - 5) * 1.3, 0, cz + 2.4]); w.place(cx, cz + 3, 0); const [mx, my, mz] = at(pl); Object.assign(w.p, { x: mx, y: my, z: mz, yaw: 0, v: 0 }); this.extras = []; L.forEach((r, i) => { if (!r.bot) return; const [x, y, z] = at(i), s = w.crowd.add(mateLook(r.id)); if (s >= 0) this.extras.push({ s, x, y, z }); });
    const k = Math.min(1, (this.racers.length - 1) / 4), won = pl < 3 ? Math.round((PRIZE[pl] * (this.bots ? PAY[this.lv] : 1) * this.rounds.length * k) / 50) * 10 : 0; save.money += won; if (pl === 0) { save.cups++; save.respect += 10; } else if (pl < 3) save.respect += 3; persist(); audio.radio(0); if (pl === 0) { audio.win(); audio.youyou(1); audio.crowd(1.4); } else if (pl < 3) { audio.win(); audio.crowd(0.8); } else audio.trombone();
    this.show(pl === 0 ? '🏆 CHAMPION OF BAB EZZOUAR' : `${L[0].name} wins the Cup`, pl === 0 ? '“They will put your name on a wall. In pencil.”' : pl < 3 ? `“${th(pl + 1)}! You are on the podium. Please do not dance. …Please.”` : `“${th(pl + 1)}. The podium has three places. Life is hard.”`, won ? `+${won} DA` : 'No prize. Only experience, like an internship.'); const b = $('#board'); b.className = 'end'; ui.busy = true; input.unlock(); const add = (t: string, f: () => void) => { const q = document.createElement('button'); q.textContent = t; q.onclick = () => { audio.ui(); f(); }; b.querySelector('.bt')!.append(q); }; add('Play another cup', () => { this.quit(); void this.menu(); }); add('Back to the campus', () => this.quit());
  }
  private party(dt: number) { void dt; const w = this.w, [cx, cz] = this.hub, a = Math.sin(this.T * 0.22) * 0.75; this.extras.forEach((q, i) => w.crowd.set(q.s, q.x, q.y, q.z, 0, i % 3 ? poses.dance(this.T, q.s) : poses.talk(this.T + i))); w.cine = () => { w.camera.position.set(cx + Math.sin(a) * 7.5 + 1.6, 2.3, cz + Math.cos(a) * 7.5); w.camera.lookAt(cx + 1.6, 1.5, cz); }; }
  /** is the player on the podium, dancing? */
  get dancing() { return this.phase === 'podium'; }
  /** leave at any moment: everything goes back to its place */
  quit() {
    if (this.phase === 'off') return; if (this.phase === 'lobby') { net.send({ k: 'g', t: this.lead ? 'off' : 'bye', c: this.id }); this.shut(); return; } const w = this.w; if (this.phase !== 'podium') net.send({ k: 'g', t: 'bye', c: this.id }); this.clean(); this.route = null; for (const q of this.extras) w.crowd.remove(q.s); this.extras = []; if (this.stand) { drop(this.stand); this.stand = null; } w.fleet.list.push(...this.stash); this.stash = []; this.phase = 'off'; this.racers = []; this.i = -1; $('#board').hidden = true; html('#cup', ''); ui.clear(); ui.busy = false; audio.radio(0); w.gps = []; w.place(...w.c.spot(...this.home, 0.8)); input.end(); input.clear(); input.lock();
  }
}
