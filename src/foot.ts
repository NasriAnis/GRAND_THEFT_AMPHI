import * as THREE from 'three';
import { audio } from './audio';
import { blendPose, poses, type Look, type Pose } from './crowd';
import { gfx } from './gfx';
import { input, isTouch } from './input';
import { sample } from './mates';
import { net, num, type Mate, type State } from './net';
import { Sheep } from './props';
import { hold, persist, save } from './save';
import { at, dirOf, GH, GW, L, loc, Stade, W, yawOf } from './stade';
import { keeper, player } from './striker';
import * as T from './textures';
import { $, html, key, ui } from './ui';
import { angDiff, clamp, damp, lerp, pick, rand, shuffle } from './util';
import { ME, type World } from './world';

/** Five against five in the stadium. Everybody moves their own player. One of them, the boss, also moves the ball, the computer players and the clock; if the boss leaves, the next player takes over.
 *  Positions are measured on the pitch, see stade.ts. Team 0 plays towards +a, team 1 towards -a. */
export interface Man { id: number; name: string; team: 0 | 1; gk: boolean; bot: boolean; role: number; a: number; b: number; y: number; yaw: number; va: number; vb: number; /** what the body is doing, and for how long still */ st: St; t: number; /** cannot touch the ball yet */ off: number; evade: number; cool: number; wait: number; k: number; goals: number; saves: number; slot: number; ph: number; pose: Pose; buf: { t: number; p: number[] }[]; ring: THREE.Mesh; /** keepers: does he get this one */ luck: number; dive: number }
export enum St { run, slide, down, kick, dive, up }
export interface Ball { a: number; b: number; y: number; va: number; vb: number; vy: number; own: number; hot: number; last: number; by: number; age: number; held: number }
const HALF = 75, KIT = [0x12924f, 0xd23a2c], KEEP = [0xf2c52e, 0x5a3d9a], CSS = ['#4fd08a', '#ff7d6b'], LEVEL = ['Easy', 'Serious', 'Monsters'], SKILL = [0.42, 0.68, 0.95], PAY = [250, 500, 1000], STAGE = ['Quarter-final', 'Semi-final', 'FINAL'];
const NAMES = ['Sofiane', 'Bilal', 'Hamid', 'Mounir', 'Yacine', 'Redouane', 'Fares', 'Nassim', 'Tarek', 'Walid', 'Kader', 'Samir'], CLUBS = ['Real Kridi', 'FC Délestage', 'Mhadjeb United', 'Couscous City', 'Athletic Rattrapage', 'Inter Buvette', 'Olympique du Tram', 'Dynamo Sieste'];
/** surprises: name, what it does, seconds */
const EVENT: [string, string, number][] = [['🐑 A SHEEP!', 'He knows the rules better than you', 11], ['🎈 GIANT BALL', 'Somebody found the pump', 13], ['🌬️ WIND', 'The ball does what it wants', 11], ['💦 SPRINKLERS', 'They work once a year. Today', 11], ['🌙 MOON BALL', 'Physics did not pass either', 12]];
const whistle = (n = 1) => { for (let i = 0; i < n; i++) { audio.tone(2350, 0.28, 'square', 0.045, 2300, i * 0.36); audio.tone(2480, 0.28, 'square', 0.035, 2420, i * 0.36); } };

export class Foot {
  phase: 'off' | 'lobby' | 'kick' | 'run' | 'goal' | 'half' | 'end' = 'off'; men: Man[] = []; ball: Ball = { a: 0, b: 0, y: 0, va: 0, vb: 0, vy: 0, own: 0, hot: 0, last: 0, by: 0, age: 9, held: 0 }; stade: Stade; dt = 0;
  private id = 0; private me = 1; private T = 0; private pt = 0; private seq = 0; private s: [number, number] = [0, 0]; half = 1; private lv = 1; private mode = 0; private stage = -1; private clubs = ['', '']; private home: [number, number, number] = [112, 2, 0]; private camd = 4.4; private log: string[] = []; gold = false; private ko = 0;
  /** a surprise: which one, seconds left */ ev = -1; evT = 0; private evA = 0; private evIn = 30; /** somebody shouts for the ball: who, seconds */ call = 0; callT = 0;
  offer: { from: number; c: number; l: number; m: number } | null = null; away = false;
  constructor(private w: World) { this.stade = new Stade(w.c); net.on.f = (m, d) => this.take(m.id, d); }
  get on() { return this.phase !== 'off' && this.phase !== 'lobby'; }
  get online() { return this.on && this.men.some((m) => !m.bot && m.id !== this.me); }
  get mine() { return this.men.find((m) => m.id === this.me)!; }
  get big() { return this.ev === 1; } get wet() { return this.ev === 3; }
  man(id: number) { return this.men.find((m) => m.id === id); }
  private get boss() { const l = this.men.filter((m) => !m.bot).sort((a, b) => a.id - b.id), ok = l.filter((m) => { if (m.id === this.me) return !document.hidden && !this.away; const q = net.mates.get(m.id); return q && !q.s?.z && performance.now() - q.at < 4000; }); return (ok[0] || l[0])?.id === this.me; }
  private emit(d: Record<string, unknown>) { d = { k: 'f', c: this.id, ...d }; net.send(d); this.take(this.me, d); }

  // ---------- the menu and the waiting room ----------
  async menu() {
    if (this.phase !== 'off' || this.w.cup.phase !== 'off') return; if (this.w.stars || this.w.job || this.w.quests.on) { ui.sub('Coach Lakhdar', this.w.stars ? 'No police on my pitch! Lose them first.' : 'Finish what you are doing first.'); return; }
    const F = net.live && net.mates.size > 0, n = net.mates.size + 1, who = net.list.map((m) => m.name).join(', '), won = save.fwins ? ` Matches won: ${save.fwins}. Goals: ${save.fgoals}.` : '';
    const o = F ? [...(n < 5 ? [{ t: '🤝 Together against the computer', r: 'one team', v: 1 }] : []), { t: '⚔️ Against each other', r: 'two teams, the computer fills the holes', v: 2 }] : [{ t: '⚽ One match', r: 'about 4 minutes', v: 0 }, { t: '🏆 Coupe du Recteur', r: '3 matches, harder each time', v: 3 }];
    const a = await ui.choose('⚽ Football at the stadium', `“Five against five. No fouls, because I did not bring the cards.”${won}${F ? `\nPlaying with ${who}.` : ''}`, [...o, { t: 'Not now' }]); if (a < 0 || a >= o.length) return; const m = o[a].v; let l = m === 3 ? 0 : 1;
    if (m < 2) { l = await ui.choose('Who is in front of you?', 'The better they are, the more you win.', [...LEVEL.map((q, i) => ({ t: `${q} team`, r: `win: ${PAY[i]} DA` })), { t: 'Not now' }]); if (l < 0 || l > 2) return; }
    this.lv = l; this.mode = m; this.stage = m === 3 ? 0 : -1; this.id = 1 + Math.floor(Math.random() * 1e9); this.me = net.id || 1; if (!F) { this.go([this.me], this.draw()); return; }
    this.phase = 'lobby'; this.guests = new Set([this.me]); this.lead = true; this.pt = 40; net.send({ k: 'f', t: 'new', c: this.id, l, m }); this.lobby();
  }
  private draw() { return shuffle([...CLUBS.keys()]).slice(0, 2); }
  private guests = new Set<number>(); private lead = false;
  private lobby() {
    ui.busy = true; input.unlock(); ui.prompt(''); const b = $('#board'); b.hidden = false; b.className = 'lob';
    b.innerHTML = `<div class="bd"><h2>⚽ Football at the stadium</h2><p>${this.mode === 2 ? 'Against each other' : `Together against a team of ${LEVEL[this.lv].toLowerCase()} players`}</p>${[...this.guests].map((id) => `<p class="rw"><b style="color:${net.hue(id)}">${id === this.me ? save.name || 'You' : net.mates.get(id)?.name || '…'}</b><span>ready</span></p>`).join('')}<p>${this.lead ? 'Your friends received the invitation.' : 'Waiting for the start…'}</p><div class="bt"></div></div>`;
    if (this.lead) this.btn(`Start now, ${this.guests.size} player${this.guests.size > 1 ? 's' : ''}`, () => this.start()); this.btn('Leave', () => { net.send({ k: 'f', t: this.lead ? 'off' : 'bye', c: this.id }); this.shut(); });
  }
  private btn(t: string, f: () => void) { const q = document.createElement('button'); q.textContent = t; q.onclick = () => { audio.ui(); f(); }; $('#board .bt').append(q); }
  private start() { const ids = [...this.guests].filter((i) => i === this.me || net.mates.has(i)).sort((a, b) => a - b), q = this.mode === 2 ? shuffle(ids) : ids, n = this.draw(); net.send({ k: 'f', t: 'go', c: this.id, ids: q, n, l: this.lv, m: this.mode }); this.go(q, n); }
  private shut() { this.phase = 'off'; $('#board').hidden = true; ui.busy = false; input.end(); input.clear(); input.lock(); }
  join() { const o = this.offer; if (!o || this.phase !== 'off' || this.w.cup.phase !== 'off') return; this.offer = null; if (!net.mates.has(o.from)) return; if (this.w.stars) this.w.calm(); this.id = o.c; this.lv = o.l; this.mode = o.m; this.stage = -1; this.me = net.id; this.lead = false; this.guests = new Set([o.from, this.me]); this.phase = 'lobby'; this.pt = 60; net.send({ k: 'f', t: 'in', c: this.id }); this.lobby(); }
  private async invited(m: Mate, c: number, l: number, md: number) {
    const o = (this.offer = { from: m.id, c, l, m: md }); whistle(2); this.w.mates.log(`<b style="color:${net.hue(m.id)}">${m.name}</b> starts a football match. Join from the menu, under Friends.`); if (!this.w.cup.free()) return;
    const i = await ui.choose(`⚽ ${m.name} wants to play football!`, md === 2 ? 'Against each other, at the stadium. Friendship ends at the whistle.' : 'Together against the computer, at the stadium. They need you. Or anybody, really.', [{ t: 'Put on my shoes' }, { t: 'My knee hurts' }], 25); if (i === 0 && this.offer === o) this.join(); else if (i === 0) ui.sub('', 'Too late, the match has started.');
  }
  // ---------- messages ----------
  private take(from: number, d: Record<string, unknown>) {
    const c = num(d.c, 0, 1e9), m = net.mates.get(from), ids = () => (Array.isArray(d.ids) ? d.ids : []).slice(0, 8).map((q: unknown) => num(q, 1, 8, 1) | 0);
    if (d.t === 'new') { if (m && this.phase === 'off') void this.invited(m, c, num(d.l, 0, 2, 1) | 0, num(d.m, 1, 2, 1) | 0); return; }
    if ((d.t === 'off' || d.t === 'go') && this.offer?.c === c) this.offer = null; if (c !== this.id || this.phase === 'off') return;
    if (this.phase === 'lobby') { if (d.t === 'in') { if (this.lead) { this.guests.add(from); audio.ok(); net.send({ k: 'f', t: 'who', c, ids: [...this.guests] }); this.lobby(); } } else if (d.t === 'who' && !this.lead) { this.guests = new Set(ids()); this.lobby(); } else if (d.t === 'bye') { this.guests.delete(from); this.lobby(); } else if (d.t === 'off') { this.shut(); ui.sub('', 'The match was cancelled.'); } else if (d.t === 'go' && !this.lead) { const l = [...new Set(ids())]; if (l.includes(this.me)) this.go(l, (Array.isArray(d.n) ? d.n : []).slice(0, 2).map((q: unknown) => num(q, 0, CLUBS.length - 1) | 0)); else this.shut(); } return; }
    if (d.t === 'bye') { const q = this.man(from); if (q && !q.bot) this.lost(q); return; } if (d.t === 'h') { this.turn(d); return; } if (this.phase !== 'run') return;
    const w = num(d.w, 0, 40) | 0, q = this.man(w); if (!q || (w !== from && !q.bot && d.t !== 'd' && d.t !== 'z')) return;
    if (d.t === 's') this.strike(q, ['a', 'b', 'y', 'x', 'z', 'v'].map((k) => num(d[k], -60, 60)), !!d.h); else if (d.t === 'l') { if (q.id !== this.me || !q.t) this.slide(q, num(d.x, -1, 1), num(d.z, -1, 1)); } else if (d.t === 'd') this.fall(q); else if (d.t === 'v') { q.evade = 0.6; q.cool = 2.2; } else if (d.t === 'c') { this.call = w; this.callT = 1.2; if (q.id !== this.me) audio.voice(0.6); } else if (d.t === 'e') this.surprise(num(d.e, 0, EVENT.length - 1) | 0, num(d.x, -20, 20)); else if (d.t === 'z') this.say(num(d.e, 0, 9) | 0, q);
  }
  /** what the others must know, added to the shared state */
  snap(s: State) { if (!this.on) return; const r = (n: number) => Math.round(n * 100) / 100, B = this.ball; s.y = this.boss && this.phase !== 'end' ? { i: this.seq, b: [B.a, B.b, B.y, B.va, B.vb, B.vy, B.own, B.hot].map(r), m: this.men.filter((m) => m.bot).map((m) => [m.id, r(m.a), r(m.b), r(m.yaw), m.st]), t: r(this.T) } : { i: this.seq }; }
  /** a friend left: the computer plays in their shirt */
  private lost(m: Man) { m.bot = true; m.k = 0.7; m.buf = []; m.slot = this.body(m); this.log.push(`${m.name} left`); ui.sub('Tonton Micro', `${m.name} left the pitch. His mother called.`, 4); }

  // ---------- a match ----------
  private body(m: Man) { const w = this.w, l = this.kit(m); let s = w.crowd.add(l); if (s < 0) { w.dropPed(); s = w.crowd.add(l); } return s; }
  private kit(m: Man): Look { const c = m.gk ? KEEP[m.team] : KIT[m.team], i = m.id; return { skin: [0xd29a72, 0xe0ac86, 0xc68b62, 0xa8714c][i % 4], hair: [0x15110f, 0x33231a][i % 2], top: c, sleeve: c, pants: m.gk ? 0x1c1c21 : m.team ? 0x2a1a1a : 0xf4f4f0, shoe: [0xf0f0ee, 0xffd23f, 0x222226][i % 3], style: m.gk ? 'cap' : i % 5 === 0 ? 'bald' : 'short', scale: 0.98 + (i % 4) * 0.02, beard: i % 3 === 0 }; }
  private rings: THREE.Material[] = []; private stuff = new THREE.Group(); private orb!: THREE.Mesh; private mark!: THREE.Mesh; private aim!: THREE.Mesh; private trail: THREE.Mesh[] = []; private sheep: Sheep | null = null;
  private go(ids: number[], clubs: number[]) {
    const w = this.w; $('#board').hidden = true; ui.busy = false; input.end(); input.clear(); if (!hold.on) { input.lock(); audio.radio(0); } w.calm(); if (w.bigMap) w.toggleMap(); w.setTarget(null); w.photo = 0; if (!this.on) { this.home = [w.p.x, w.p.z, w.c.hour]; this.camd = w.cam.d; } w.gps = []; this.clubs = [CLUBS[clubs[0]] || CLUBS[0], CLUBS[clubs[1]] || CLUBS[1]]; this.men = []; this.s = [0, 0]; this.half = 1; this.T = 0; this.log = []; this.gold = false; this.juice = 0.1; this.seq = 0; this.evIn = rand(24, 34); this.ev = -1; this.charge = 0;
    const g = (this.stuff = new THREE.Group()); this.stade.g.add(g); const rg = new THREE.RingGeometry(0.42, 0.55, 28).rotateX(-Math.PI / 2), mt = (c: number) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -60 }); return m; }; this.rings = [mt(KIT[0]), mt(KIT[1]), mt(0xffd23f)];
    const vs = this.mode === 2, side = (i: number): 0 | 1 => (vs ? ((i % 2) as 0 | 1) : 0), k = SKILL[this.lv], names = NAMES; let n = this.id % NAMES.length; const mk = (id: number, team: 0 | 1, role: number, bot: boolean): Man => { const gk = role === 4, ring = new THREE.Mesh(rg, this.rings[id === this.me ? 2 : team]); g.add(ring); const m: Man = { id, name: bot ? names[n++ % names.length] : id === this.me ? save.name || 'You' : net.mates.get(id)?.name || 'Student', team, gk, bot, role, a: 0, b: 0, y: 0, yaw: 0, va: 0, vb: 0, st: St.run, t: 0, off: 0, evade: 0, cool: 0, wait: rand(0.5, 1), k: vs ? 0.7 : team ? k : 0.68, goals: 0, saves: 0, slot: -1, ph: rand(6), pose: poses.idle(0), buf: [], ring, luck: 0, dive: 0 }; if (bot) m.slot = this.body(m); return m; };
    const cnt = [0, 0]; ids.forEach((id, i) => { const t = side(i); this.men.push(mk(id, t, [0, 1, 2, 3][cnt[t]++], false)); }); let bid = 11; for (const t of [0, 1] as const) { for (; cnt[t] < 4; cnt[t]++) this.men.push(mk(bid++, t, cnt[t], true)); this.men.push(mk(bid++, t, 4, true)); }
    const m = this.mine; w.car = null; w.place(...at(0, 0), 0); w.crowd.remove(w.p.slot); w.p.slot = w.crowd.add({ ...ME, top: KIT[m.team], sleeve: KIT[m.team], pants: m.team ? 0x2a1a1a : 0xf4f4f0, bag: undefined }); for (const q of this.men) if (!q.bot && q.id !== this.me) { w.mates.kit(q.id, { ...this.kit(q), style: 'short' }); }
    this.orb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 18), new THREE.MeshStandardMaterial({ roughness: 0.45, map: T.canvasTex(256, 128, (c) => { c.fillStyle = '#fbfbf7'; c.fillRect(0, 0, 256, 128); c.fillStyle = '#15171a'; for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) { const x = (i + (j % 2) / 2) * 51.2 + 20, y = 28 + j * 36; c.beginPath(); for (let q = 0; q < 5; q++) c.lineTo(x + Math.cos(q * 1.257 - 1.57) * 12, y + Math.sin(q * 1.257 - 1.57) * 10); c.fill(); } c.strokeStyle = '#9aa0a4'; c.lineWidth = 1.5; for (let i = 0; i < 10; i++) { c.beginPath(); c.moveTo(i * 25.6, 0); c.lineTo(i * 25.6 + 18, 128); c.stroke(); } }) })); this.orb.castShadow = true; g.add(this.orb);
    const glow = (c: number, o: number) => { const q = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false }); if (gfx.q) q.color.multiplyScalar(2); return q; }; this.trail = Array.from({ length: 9 }, (_, i) => { const q = new THREE.Mesh(new THREE.SphereGeometry(0.24 - i * 0.02, 10, 8), glow(i < 4 ? 0xffb020 : 0xff5a20, 0.6 - i * 0.055)); q.visible = false; g.add(q); return q; });
    this.mark = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 4).rotateX(Math.PI), glow(0xffd23f, 0.95)); g.add(this.mark); this.aim = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 1).translate(0, 0.5, 0).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide })); g.add(this.aim); this.sheep = new Sheep(); this.sheep.g.visible = false; g.add(this.sheep.g);
    w.c.hour = Math.max(9, Math.min(17, w.c.hour)); w.cam.d = 7.6; w.cam.pitch = 0.3; this.phase = 'kick'; this.turn({ p: 'kick', s: [0, 0], o: this.stage >= 0 || !vs ? 0 : ids[0] % 2, h: 1, q: 1 }); ui.big(`${this.clubs[0]} – ${this.clubs[1]}`, this.stage >= 0 ? `Coupe du Recteur. ${STAGE[this.stage]}` : vs ? 'No more friends for four minutes' : `${LEVEL[this.lv]} opponents. Two halves of ${HALF} seconds`, false, 2.6); this.pt = 4; audio.crowd(0.9);
    ui.help(isTouch ? 'Hold <b>Shoot</b>, then let go. <b>Pass</b> also calls for the ball. <b>Tackle</b> becomes a dribble trick when you have it. Full bar: <b>Super</b>.' : `Hold ${key('Mouse0')} and let go to shoot. ${key('KeyE')} pass, or call for the ball. ${key('Space')} tackle, or a trick when you have the ball. ${key('ShiftLeft')} run. When the bar is full, ${key('KeyF')} couscous shot!`, 12);
  }
  /** the boss says what happens next, everybody does it */
  private turn(d: Record<string, unknown>) {
    const q = num(d.q, 0, 999) | 0; if (q <= this.seq && q !== 0) return; this.seq = q; const p = d.p as string, s = Array.isArray(d.s) ? d.s : []; this.s = [num(s[0], 0, 99) | 0, num(s[1], 0, 99) | 0]; this.half = num(d.h, 1, 3, 1) | 0; const m = this.mine, B = this.ball, w = this.w; this.pt = 0; B.hot = 0;
    if (p === 'kick') { this.phase = 'kick'; this.pt = 2.2; this.ko = num(d.o, 0, 1) | 0; this.lineup(); }
    else if (p === 'run') { this.phase = 'run'; whistle(); }
    else if (p === 'goal') {
      this.phase = 'goal'; this.pt = this.gold ? 3 : 4.2; const t = num(d.o, 0, 1) | 0, g = this.man(num(d.w, 0, 40) | 0), own = !!g && g.team !== t; B.own = 0; if (g && !own) g.goals++; this.log.push(`<b style="color:${CSS[t]}">${g?.name || '?'}</b>${own ? ' (own goal)' : ''}`); this.hero = g && !own ? g.id : 0; if (g?.id === this.me && !own) { save.fgoals++; persist(); this.juice = Math.min(1, this.juice + 0.1); }
      const us = t === m.team; whistle(); this.stade.joy = 2; audio.crowd(us ? 1.6 : 0.8); if (us) audio.youyou(0.8); else audio.trombone(); ui.big(own ? 'OWN GOAL' : us ? pick(['GOOOOAL!', 'GOAL, WALLAH!', 'WHAT A GOAL!']) : 'GOAL FOR THEM', `${g?.name || ''} · ${this.s[0]} – ${this.s[1]}`, !us, 2.8); ui.sub('Tonton Micro', own ? pick([`${g!.name}, wrong side! He also writes from right to left in French!`, 'A beautiful finish. In the wrong goal.']) : g?.id === this.me ? pick(['The student who never comes to class! He comes to the goal!', 'His average is 7, but his shoot is 20!', 'Call his mother! No, call MY mother!']) : us ? pick([`${g!.name}! He sold sandwiches at noon, he sells dreams now!`, 'The net is asking for a medical certificate!']) : pick(['The keeper was looking at his phone.', 'Your defence is like the campus Wi-Fi: nobody there.', 'Nobody move, maybe the referee did not see.']), 4.5);
    } else if (p === 'half') { this.phase = 'half'; this.pt = 4.5; whistle(2); this.ev = -1; ui.big(this.half === 3 ? 'GOLDEN GOAL' : 'HALF-TIME', this.half === 3 ? 'Next goal wins. The keepers went home, it is late' : pick(['Oranges for everybody. Not for you', 'The coach is shouting. It is his only method', `${this.s[0]} – ${this.s[1]}. Drink water`]), false, 3.6); if (this.half === 3) { this.gold = true; for (const k of this.men.filter((o) => o.gk)) { w.crowd.remove(k.slot); k.ring.removeFromParent(); } this.men = this.men.filter((o) => !o.gk); } }
    else if (p === 'end') this.finish(); this.T = p === 'half' ? 0 : this.T; this.board();
  }
  private board() { this.stade.score(this.clubs[0], this.clubs[1], `${this.s[0]} - ${this.s[1]}`, this.phase === 'end' ? 'FULL TIME' : this.gold ? 'GOLDEN GOAL' : this.half === 1 ? 'FIRST HALF' : 'SECOND HALF'); }
  /** everybody in his place, the ball in the middle */
  private lineup() {
    const w = this.w, B = this.ball; for (const m of this.men) { const d = m.team ? -1 : 1, ko = this.ko === m.team; [m.a, m.b] = m.gk ? [-d * (L - 0.9), 0] : m.role === 0 ? [ko ? -d * 0.75 : -d * 5.5, 0] : m.role === 3 ? [-d * 14, 0] : [-d * 7, m.role === 1 ? -7 : 7]; m.va = m.vb = 0; m.st = St.run; m.t = m.off = m.evade = m.cool = 0; m.yaw = yawOf(d, 0); m.buf = []; m.dive = 0; m.wait = rand(0.7, 1.3); if (m.id === this.me) { const [x, z] = at(m.a, m.b); Object.assign(w.p, { x, z, y: 0, v: 0, yaw: m.yaw, fall: 0, air: false }); w.cam.yaw = m.yaw; } }
    const k = this.men.find((m) => m.team === this.ko && m.role === 0)!; Object.assign(B, { a: 0, b: 0, y: 0.17, va: 0, vb: 0, vy: 0, own: k.id, hot: 0, last: k.id, by: 0, age: 9, held: 0 }); this.trust = 0; this.charge = 0; this.hero = 0;
  }
  private hero = 0;

  // ---------- things that happen on the pitch, the same for everybody ----------
  /** v: where the ball leaves from, and its speed */
  private strike(m: Man, v: number[], hot: boolean) {
    const B = this.ball; if (this.boss && B.own !== m.id && Math.hypot(B.a - m.a, B.b - m.b) > 3.4) return; if (this.boss && B.own && B.own !== m.id) return; const n = Math.hypot(v[3], v[4]); Object.assign(B, { a: v[0], b: v[1], y: Math.max(0.17, v[2]), va: v[3], vb: v[4], vy: v[5], own: 0, hot: hot ? 1.6 : 0, last: m.id, age: 0, held: 0 }); m.off = 0.45; m.st = St.kick; m.t = 0.32; this.trust = m.id === this.me ? 0.35 : 0; for (const k of this.men) if (k.gk) k.luck = Math.random();
    const near = clamp(1.3 - Math.hypot(this.mine.a - m.a, this.mine.b - m.b) / 40, 0.15, 1); audio.hit(clamp(n / 30) * near); if (hot) { audio.airhorn(); audio.hiss(0.9, 700, 0.4 * near, 0.5); ui.big('COUSCOUS SHOT', m.name, false, 1.2); } else if (n > 17) audio.hiss(0.15, 900, 0.25 * near, 1);
  }
  private slide(m: Man, da: number, db: number) { m.st = St.slide; m.t = 0.55; m.cool = 1.5; const l = Math.hypot(da, db) || 1; m.va = (da / l) * 10.5; m.vb = (db / l) * 10.5; m.yaw = yawOf(da, db); if (Math.hypot(this.mine.a - m.a, this.mine.b - m.b) < 14) audio.hiss(0.4, 600, 0.22, 0.7); }
  private fall(m: Man) { if (m.st === St.down) return; m.st = St.down; m.t = 1; m.va *= 0.3; m.vb *= 0.3; if (m.id === this.me) { audio.bonk(); audio.yelp(); this.charge = 0; } else if (Math.hypot(this.mine.a - m.a, this.mine.b - m.b) < 12) audio.bonk(); }
  private surprise(e: number, x: number) { this.ev = e; this.evT = EVENT[e][2]; this.evA = x; const E = EVENT[e]; ui.big(E[0], E[1], false, 1.7); if (e === 0) audio.baa(1); else if (e === 1) audio.boing(1); else if (e === 2) audio.hiss(2.5, 500, 0.3, 0.5); else if (e === 3) audio.hiss(2, 3500, 0.2, 0.5); else audio.slide(0.8); }
  /** the man with the microphone. 0 save, 1 post, 2 stolen, 3 olé, 4 great tackle */
  private last = 0;
  private say(e: number, m: Man) {
    const me = m.id === this.me, now = performance.now(); if (e === 0) { m.saves++; this.stade.joy = Math.max(this.stade.joy, 0.7); audio.crowd(0.6); } else if (e === 1) { audio.tone(820, 0.5, 'triangle', 0.3, 790); audio.crowd(0.5); } else if (e === 3) { audio.crowd(0.7); if (me) { this.gain(0.2); ui.flash('#veh', 'OLÉ!'); } } else if (e === 4 && me) { this.gain(0.14); ui.flash('#veh', 'CLEAN!'); } else if (e === 2 && me) this.gain(0.06);
    if (now - this.last < 4500 || (e > 1 && Math.random() < 0.5)) return; this.last = now; ui.sub('Tonton Micro', pick([[`${m.name} saves it! With his face, but he saves it!`, 'The keeper! He catches everything except the bus!'], ['THE POST! It passed its exam, not you!', 'Off the post! The post plays better than all of you!'], [`${m.name} takes it. Like a phone in the bus.`, 'Lost! Go to the lost and found office. It is closed.'], [`OLÉ! ${m.name} sent him to buy bread!`, `${m.name}! The other one is still looking for the ball!`], [`${m.name} slides! His mother will wash that for a week.`, 'What a tackle! The referee is on his phone, all is well.']][e]), 3.4);
  }
  // ---------- the boss ----------
  private hit(m: Man, by: Man | null) { void by; this.emit({ t: 'd', w: m.id }); m.t = 1; }
  private sim(dt: number) {
    const B = this.ball; for (const m of this.men) if (m.bot) { if (m.gk) keeper(this, m, dt); else player(this, m, dt); this.move(m, dt); }
    // two men never stand in the same place
    for (const m of this.men) if (m.bot && m.st !== St.down) for (const o of this.men) { if (o === m || o.st === St.down) continue; const x = m.a - o.a, z = m.b - o.b, d = Math.hypot(x, z); if (d < 0.75 && d > 0.01) { m.a += (x / d) * (0.75 - d) * 0.6; m.b += (z / d) * (0.75 - d) * 0.6; } }
    const own = this.man(B.own); if (own && !own.gk) B.held += dt;
    // sliding tackles
    for (const m of this.men) { if (m.st !== St.slide) continue; for (const o of this.men) { if (o.team === m.team || o.st === St.down || o.gk || Math.hypot(o.a - m.a, o.b - m.b) > 1.15) continue; if (o.evade > 0) { if (m.t > 0) { m.t = Math.min(m.t, 0.2); if (B.own === o.id && o.off <= 0.01) { o.off = 0.5; this.emit({ t: 'z', e: 3, w: o.id }); } } continue; } const had = B.own === o.id; if (had) { B.own = 0; B.held = 0; B.va = m.va * 0.6; B.vb = m.vb * 0.6; B.vy = 1.5; B.last = m.id; B.age = 1; B.hot = 0; o.off = 1.3; m.off = 0.25; this.emit({ t: 'z', e: 4, w: m.id }); } this.hit(o, m); } if (!B.own && B.y < 0.9 && B.hot <= 0 && m.off <= 0 && Math.hypot(B.a - m.a, B.b - m.b) < 1.15) { B.va = m.va * 1.15; B.vb = m.vb * 1.15; B.vy = 1.2; B.last = m.id; B.age = 1; m.off = 0.3; } }
    // taking the ball from the feet of somebody
    if (own && !own.gk && own.evade <= 0 && B.held > 0.7) for (const o of this.men) if (o.team !== own.team && !o.gk && o.st === St.run && o.off <= 0 && Math.hypot(o.a - B.a, o.b - B.b) < 0.85 && Math.random() < dt * (o.bot ? 0.3 + 0.9 * o.k : 1.9)) { B.own = o.id; B.held = 0; B.last = o.id; own.off = 0.8; own.wait = 0.3; o.wait = rand(0.3, 0.7); this.emit({ t: 'z', e: 2, w: o.id }); break; }
    // the sheep does not care
    if (this.ev === 0) { const [sa, sb] = this.wool(); for (const m of this.men) if (!m.gk && m.st === St.run && Math.hypot(m.a - sa, m.b - sb) < 0.75) { if (B.own === m.id) { B.own = 0; B.va = rand(-5, 5); B.vb = rand(-5, 5); B.vy = 3; } this.hit(m, null); } if (!B.own && B.y < 1.1 && Math.hypot(B.a - sa, B.b - sb) < 0.7) { const x = B.a - sa, z = B.b - sb, d = Math.hypot(x, z) || 1, v = Math.max(5, Math.hypot(B.va, B.vb) * 0.7); B.va = (x / d) * v; B.vb = (z / d) * v; B.a = sa + (x / d) * 0.72; B.b = sb + (z / d) * 0.72; B.hot = 0; } }
    if (!B.own) this.free();
  }
  /** a ball that belongs to nobody: who gets it */
  private free() {
    const B = this.ball, v = Math.hypot(B.va, B.vb), k = this.man(B.last), R = this.big ? 0.4 : 0; for (const m of [...this.men].sort((p, q) => Math.hypot(p.a - B.a, p.b - B.b) - Math.hypot(q.a - B.a, q.b - B.b))) {
      if (m.off > 0 || m.st === St.down || m.st === St.up || m.st === St.slide) continue; const d = Math.hypot(m.a - B.a, m.b - B.b);
      if (m.gk) { const dive = m.st === St.dive, r = (dive ? 1.15 : 0.95) + R; if (d > r || B.y > (dive ? 2.1 : 2.3) || Math.abs(B.a) > L) continue; const shot = v > 9 && k?.team !== m.team, miss = shot ? 0.46 - m.k * 0.3 + Math.max(0, v - 19) * 0.022 : 0; if (B.hot > 0) { this.hit(m, null); m.off = 1.5; if (m.luck < 0.12 + 0.42 * m.k) { B.va *= -0.3; B.vb = m.b > 0 ? 7 : -7; B.vy = 6; B.hot = 0; B.last = m.id; B.age = 1; this.emit({ t: 'z', e: 0, w: m.id }); return; } B.va *= 0.85; continue; } if (m.luck < miss) { m.off = 0.6; continue; } if (shot) this.emit({ t: 'z', e: 0, w: m.id }); if (v > 20) { B.va *= -0.35; B.vb = B.vb * 0.4 + (m.b > 0 ? 6 : -6); B.vy = 4; B.last = m.id; B.age = 1; m.off = 0.5; return; } }
      else { if (d > 0.85 + R || B.y > 1.35 + R) continue; if (B.hot > 0) { if (k?.team === m.team) continue; m.off = 1.5; B.va *= 0.9; this.hit(m, null); continue; } if (v > 15) { if (k?.team === m.team) continue; B.va *= -0.3; B.vb = B.vb * 0.4 + rand(-4, 4); B.vy = rand(1, 4); m.off = 0.35; B.last = m.id; B.age = 1; this.emit({ t: 'd', w: m.id }); return; } }
      B.own = m.id; B.by = k && k.team === m.team && k !== m ? k.id : 0; B.last = m.id; B.held = 0; B.hot = 0; m.wait = m.gk ? 0.9 : rand(0.25, 0.75); return;
    }
  }
  /** computer players: legs with a little weight */
  private move(m: Man, dt: number) { if (m.st === St.slide) { m.va *= Math.exp(-1.4 * dt); m.vb *= Math.exp(-1.4 * dt); } else if (m.st === St.down || m.st === St.up) { m.va *= Math.exp(-6 * dt); m.vb *= Math.exp(-6 * dt); } m.a = clamp(m.a + m.va * dt, -L + 0.3, L - 0.3); m.b = clamp(m.b + m.vb * dt, -W + 0.35, W - 0.35); }
  /** a kick decided here for a computer player */
  boot(m: Man, va: number, vb: number, vy: number) { const B = this.ball; this.emit({ t: 's', w: m.id, a: B.a, b: B.b, y: m.gk ? 1 : B.y, x: va, z: vb, v: vy }); }
  tackle(m: Man, da: number, db: number) { this.emit({ t: 'l', w: m.id, x: clamp(da, -1, 1), z: clamp(db, -1, 1) }); }
  trick(m: Man) { this.emit({ t: 'v', w: m.id }); }
  /** a pass from m to o, along the ground or over the heads */
  give(m: Man, o: Man) {
    const B = this.ball, d0 = Math.hypot(o.a - B.a, o.b - B.b), tm = d0 / 13, a = clamp(o.a + o.va * tm * 0.8, -L + 1, L - 1), b = clamp(o.b + o.vb * tm * 0.8, -W + 1, W - 1), da = a - B.a, db = b - B.b, d = Math.hypot(da, db) || 1; const block = this.men.some((k) => k.team !== m.team && k.st !== St.down && (() => { const f = ((k.a - B.a) * da + (k.b - B.b) * db) / d; return f > 0.8 && f < d - 0.8 && Math.abs((k.a - B.a) * db - (k.b - B.b) * da) / d < 1; })()), lob = block && d > 5, v = lob ? 6 + d * 0.42 : 8 + d * 0.36; return [B.a, B.b, m.gk ? 1 : B.y, (da / d) * v, (db / d) * v, lob ? (4.9 * d) / v : 0.3];
  }
  private wool(): [number, number] { const t = EVENT[0][2] - this.evT; return [this.evA + Math.sin(t * 0.9 + this.evA) * 7, -W - 1.5 + t * 3.1]; }
  // ---------- the ball ----------
  private spin = new THREE.Quaternion(); private trust = 0;
  private roll(dt: number) {
    const B = this.ball, r = this.big ? 0.55 : 0.17; let goal = 0; for (let k = Math.ceil(dt / 0.008), h = dt / k; k--;) {
      B.vy -= (this.ev === 4 ? 3.2 : 9.8) * h; B.a += B.va * h; B.b += B.vb * h; B.y += B.vy * h; const f = B.hot > 0 ? 0 : B.y <= r + 0.02 ? (this.wet ? 0.18 : 0.62) : 0.1, e = Math.exp(-f * h); B.va *= e; B.vb *= e; if (this.ev === 2) B.vb += Math.sin(this.evA * 9) * 7 * h * (B.y > r + 0.05 ? 1 : 0.35);
      if (B.y < r) { B.y = r; if (B.vy < -1.4) { B.vy *= -(this.big || this.ev === 4 ? 0.78 : 0.56); this.thud(0.12); } else B.vy = 0; }
      const wb = W - r * 0.8; if (Math.abs(B.b) > wb && Math.abs(B.a) < L + 0.05) { B.b = Math.sign(B.b) * wb; B.vb *= -0.72; this.thud(0.2); }
      const s = Math.sign(B.a), x = Math.abs(B.a); if (x > L + r) { goal = s; if (x > L + 1.4) { B.a = s * (L + 1.4); B.va *= -0.08; B.vb *= 0.3; } if (Math.abs(B.b) > GW - r) { B.b = Math.sign(B.b) * (GW - r); B.vb *= -0.1; } if (B.y > GH - r) { B.y = GH - r; B.vy = Math.min(0, B.vy); } }
      else if (x > L - r * 0.8 && s * B.va > 0) { const g = this.gold ? 1 : 1, ob = Math.abs(B.b) - GW * g, oy = B.y - GH; if (ob < -r * 0.6 && oy < -r * 0.6) { /* through */ } else { const post = (Math.abs(ob) <= r * 0.9 + 0.05 && oy < 0.2) || (Math.abs(oy) <= r * 0.9 + 0.05 && ob < 0.2); B.va *= post ? -0.75 : -0.55; B.a = s * (L - r * 0.8); if (post) { if (this.boss && this.phase === 'run') this.emit({ t: 'z', e: 1, w: B.last || this.me }); B.vb += rand(-2, 2); } this.thud(0.25); B.hot = 0; } }
    } return goal;
  }
  private thud(v: number) { const d = Math.hypot(this.mine.a - this.ball.a, this.mine.b - this.ball.b), k = clamp(1.2 - d / 25) * v * clamp(Math.hypot(this.ball.va, this.ball.vb, this.ball.vy) / 12); if (k > 0.02) audio.hit(k); }

  // ---------- my own player ----------
  private charge = 0; private juice = 0; private hop = 0;
  private gain(n: number) { const o = this.juice; this.juice = Math.min(1, o + n); if (o < 1 && this.juice >= 1) { audio.ok(); ui.sub('', isTouch ? 'Your <b>Super</b> shot is ready!' : `${key('KeyF')} Your couscous shot is ready!`, 3); } }
  /** called instead of the normal controls */
  play(dt: number) {
    const w = this.w, p = w.p, m = this.mine, B = this.ball; ui.prompt(''); p.hp = 100; p.fall = 0; p.y = 0; p.air = false; const [ix, iy] = input.axis(), mag = Math.hypot(ix, iy), live = this.phase === 'run', has = B.own === m.id, dir = m.team ? -1 : 1; if (this.phase === 'end') { p.v = 0; return; }
    // the camera helps when the mouse rests
    const cy = w.cam.idle > (isTouch ? 0.5 : 1.4) && this.phase !== 'goal' ? (has ? yawOf(dir * L - m.a, -m.b) : yawOf(B.a - m.a, B.b - m.b)) : null; if (cy !== null && (has || Math.hypot(B.a - m.a, B.b - m.b) > 2)) w.cam.yaw += angDiff(w.cam.yaw, cy) * damp(isTouch ? 1.7 : 1.1, dt);
    const [fa, fb] = dirOf(w.cam.yaw); let da = 0, db = 0; if (mag > 0.05) [da, db] = dirOf(w.cam.yaw + Math.atan2(-ix, iy));
    const run = input.down('ShiftLeft', 'ShiftRight') || (isTouch && mag > 0.92), fast = run && p.st > 1 && mag > 0.1; p.st = clamp(p.st + (fast && live ? -11 : 17) * dt, 0, 100); const top = (fast ? 8.1 : 6.1) * (has ? 0.93 : 1) * (this.charge > 0.05 ? 0.82 : 1) * (m.evade > 0 ? 1.2 : 1);
    if (this.phase === 'kick' || this.phase === 'half') { m.va = m.vb = 0; } else if (m.st === St.slide) { m.va *= Math.exp(-1.4 * dt); m.vb *= Math.exp(-1.4 * dt); } else if (m.st === St.down || m.st === St.up) { m.va *= Math.exp(-6 * dt); m.vb *= Math.exp(-6 * dt); } else { const k = damp(this.wet ? 1.6 : 9, dt); m.va = lerp(m.va, da * mag * top, k); m.vb = lerp(m.vb, db * mag * top, k); if (mag > 0.05) m.yaw += angDiff(m.yaw, yawOf(da, db)) * damp(13, dt); else if (this.charge > 0.05) m.yaw += angDiff(m.yaw, w.cam.yaw) * damp(9, dt); }
    m.a = clamp(m.a + m.va * dt, -L + 0.3, L - 0.3); m.b = clamp(m.b + m.vb * dt, -W + 0.35, W - 0.35); if (live && m.st === St.run) for (const o of this.men) if (o !== m && o.st !== St.down) { const x = m.a - o.a, z = m.b - o.b, d = Math.hypot(x, z); if (d < 0.7 && d > 0.01) { m.a += (x / d) * (0.7 - d) * 0.5; m.b += (z / d) * (0.7 - d) * 0.5; } }
    const v = Math.hypot(m.va, m.vb); p.ph += v * dt * (v > 5 ? 1.45 : 2); [p.x, p.z] = at(m.a, m.b); p.yaw = m.yaw; p.v = v; this.hop += v * dt; if (this.hop > 2) { this.hop = 0; if (m.st === St.run) audio.step(0.08); }
    if (!live) { this.charge = 0; return; } this.gain(dt * 0.0045); if (m.st === St.down || m.st === St.up || m.st === St.slide) { this.charge = 0; return; }
    const near = Math.hypot(B.a - m.a, B.b - m.b), volley = !B.own && near < (this.big ? 2.2 : 1.75) && B.y < 2.5 && m.off <= 0;
    // shoot: hold and let go. it also works on a ball that is still flying
    const hold = input.down('Mouse0', 'KeyQ'); if (hold) this.charge = Math.min(1.35, this.charge + dt / 0.8); else if (this.charge > 0) { const c = Math.max(0.12, this.charge); this.charge = 0; if (has || volley) this.shoot(c, fa, fb, volley); }
    if (input.hit('KeyF')) { if (this.juice >= 1 && (has || volley)) { this.juice = 0; this.super(m, ...this.target(fa, fb, 0)); } else if (this.juice < 1) { audio.bad(); ui.sub('', 'The bar is not full. Pass, dribble and tackle to fill it.', 2); } }
    if (input.hit('KeyE')) { if (has) { const t = this.men.filter((o) => o !== m && o.team === m.team && !o.gk && o.st !== St.down).map((o) => { const x = o.a - m.a, z = o.b - m.b, d = Math.hypot(x, z) || 1, c = (x * fa + z * fb) / d; return { o, s: c * 3 - d * 0.05, c }; }).sort((p1, q) => q.s - p1.s)[0]; const g = t && t.c > -0.2 ? this.give(m, t.o) : [B.a, B.b, B.y, fa * 12, fb * 12, 0.3]; this.emit({ t: 's', w: m.id, a: g[0], b: g[1], y: g[2], x: g[3], z: g[4], v: g[5] }); m.yaw = yawOf(g[3], g[4]); this.gain(0.05); } else if (this.man(B.own)?.team === m.team) { this.emit({ t: 'c', w: m.id }); audio.voice(1.1); } }
    if (input.hit('Space')) { if (has) { if (m.cool <= 0) { this.trick(m); audio.hiss(0.25, 1200, 0.15, 1); } } else if (m.cool <= 0) { const [x, z] = mag > 0.05 ? [da, db] : dirOf(m.yaw); this.emit({ t: 'l', w: m.id, x, z }); } }
  }
  /** where the ball should cross the line, from where the camera looks */
  private target(fa: number, fb: number, wild: number): [number, number] { const B = this.ball, dir = this.mine.team ? -1 : 1, x = dir * L - B.a; if (fa * dir < 0.25) return [B.a + fa * 20, B.b + fb * 20]; let b = B.b + (fb / fa) * x; if (Math.abs(b) < GW + 2.2) { const e = GW - 0.45; b = clamp(b, -e, e); } return [dir * L, b + wild]; }
  /** the couscous shot: straight, burning, and nobody wants to be in front of it */
  super(m: Man, ga: number, gb: number) { const B = this.ball, x = ga - B.a, z = gb - B.b, d = Math.hypot(x, z) || 1; this.emit({ t: 's', w: m.id, h: 1, a: B.a, b: B.b, y: B.y, x: (x / d) * 32, z: (z / d) * 32, v: clamp((1.1 - B.y) / (d / 32) + 4.9 * (d / 32), -4, 6) }); m.yaw = yawOf(x, z); }
  private shoot(c: number, fa: number, fb: number, volley: boolean) {
    const B = this.ball, m = this.mine, over = Math.max(0, c - 1.02), [ga, gb] = this.target(fa, fb, rand(-1, 1) * (0.35 + over * 3)), x = ga - B.a, z = gb - B.b, d = Math.hypot(x, z) || 1, k = Math.min(1, c), v = 10.5 + 15.5 * k, t = Math.min(d, 24) / v, high = 0.35 + k * 1.35 + over * 9; const fancy = volley && B.y > 0.9; if (fancy) { ui.flash('#veh', 'RETOURNÉ!'); this.gain(0.15); }
    this.emit({ t: 's', w: m.id, a: B.a, b: B.b, y: B.y, x: (x / d) * v, z: (z / d) * v, v: clamp((high - B.y) / t + 4.9 * t * (this.ev === 4 ? 0.33 : 1), -6, 12) }); m.yaw = yawOf(x, z); this.gain(0.04);
  }

  // ---------- every frame ----------
  update(dt: number) {
    if (this.w.p.x < -170 || this.on) this.stade.update(dt); if (this.phase === 'off') return; this.dt = dt; if (this.phase === 'lobby') { this.pt -= dt; if (this.pt < 0 || (!this.lead && !net.mates.size)) { if (this.lead) this.start(); else { this.shut(); ui.sub('', 'The match did not start.'); } } return; }
    const B = this.ball, w = this.w, now = performance.now(), boss = this.boss; this.pt -= dt; this.trust = Math.max(0, this.trust - dt); this.callT = Math.max(0, this.callT - dt); if (this.phase === 'end') { this.draw3(dt); this.party(); return; }
    for (const m of this.men) {
      m.off = Math.max(0, m.off - dt); m.evade = Math.max(0, m.evade - dt); m.cool = Math.max(0, m.cool - dt); if (m.t > 0 && (m.t -= dt) <= 0) { m.t = 0; if (m.st === St.slide) { m.st = St.up; m.t = 0.32; } else if (m.st === St.down) { m.st = St.up; m.t = 0.25; } else m.st = St.run; }
      if (!m.bot && m.id !== this.me) { const q = net.mates.get(m.id); if (!q || now - q.at > 9000) { this.lost(m); continue; } const o = w.mates.where3(m.id); if (o) { const [a, b] = loc(o[0], o[2]), j = Math.hypot(a - m.a, b - m.b) > 5 ? 0 : 1; m.va = lerp(m.va, ((a - m.a) / dt) * j, damp(9, dt)); m.vb = lerp(m.vb, ((b - m.b) / dt) * j, damp(9, dt)); m.a = a; m.b = b; m.yaw = o[3]; }
        const y = q.s?.y; if (!boss && y?.b && y.i === this.seq && this.phase === 'run') this.hear(q, y); }
    }
    if (!boss) for (const m of this.men) if (m.bot) { const o = sample(m.buf); if (!o) continue; m.va = lerp(m.va, (o[0] - m.a) / dt, damp(9, dt)); m.vb = lerp(m.vb, (o[2] - m.b) / dt, damp(9, dt)); m.a = o[0]; m.b = o[2]; m.yaw = o[3]; }
    if (this.phase === 'run') {
      this.T += dt; B.age += dt; B.hot = Math.max(0, B.hot - dt); if (this.ev >= 0 && (this.evT -= dt) <= 0) this.ev = -1; if (boss) this.sim(dt); let g = 0; const o = this.man(B.own); if (o) this.carry(o, dt); else { B.own = 0; g = this.roll(dt); }
      if (boss) { if (g) { const t = g > 0 ? 0 : 1, s: [number, number] = [...this.s]; s[t]++; this.next('goal', { s, o: t, w: B.last }); } else if (this.T > HALF && !this.gold && (Math.abs(B.a) < 12 || this.T > HALF + 6)) { if (this.half === 1) this.next('half', { h: 2 }); else if (this.s[0] === this.s[1]) this.next('half', { h: 3 }); else this.next('end'); } else if ((this.evIn -= dt) < 0 && !this.gold) { this.evIn = rand(30, 42); this.emit({ t: 'e', w: this.me, e: Math.floor(Math.random() * EVENT.length), x: rand(-13, 13) }); } }
    } else if (this.phase === 'goal') { this.roll(dt); if (boss) for (const m of this.men) if (m.bot) { const h = this.man(this.hero); if (h && h.team === m.team && !m.gk) { const x = h.a - m.a, z = h.b - m.b, d = Math.hypot(x, z) || 1, v = d > 1.6 ? 6 : 0; m.va = (x / d) * v; m.vb = (z / d) * v; if (v) m.yaw = yawOf(x, z); } else { m.va *= 0.9; m.vb *= 0.9; } this.move(m, dt); } }
    if (boss && this.pt <= 0) { if (this.phase === 'kick') this.next('run'); else if (this.phase === 'half') this.next('kick', { o: this.half === 2 ? 1 : Math.random() < 0.5 ? 0 : 1 }); else if (this.phase === 'goal') { if (this.gold) this.next('end'); else this.next('kick', { o: this.lastGoal ? 0 : 1 }); } }
    this.draw3(dt);
  }
  private lastGoal = 0;
  private next(p: string, o: Record<string, unknown> = {}) { if (p === 'goal') this.lastGoal = o.o as number; this.emit({ t: 'h', q: this.seq + 1, p, s: this.s, h: this.half, ...o }); }
  /** the ball at the feet of somebody, or in the hands of the keeper */
  private carry(o: Man, dt: number) { const B = this.ball, [x, z] = dirOf(o.yaw), v = Math.hypot(o.va, o.vb), d = o.gk ? 0.42 : 0.55 + v * 0.03 + Math.sin(this.T * 9) * 0.07 * clamp(v / 4) + (this.big ? 0.4 : 0), k = damp(22, dt); B.a = clamp(lerp(B.a, o.a + x * d, k), -L + 0.2, L - 0.2); B.b = clamp(lerp(B.b, o.b + z * d, k), -W + 0.2, W - 0.2); B.y = o.gk ? 1.05 : this.big ? 0.55 : 0.17; B.va = o.va; B.vb = o.vb; B.vy = 0; }
  /** what the boss says about the ball and his players */
  private hear(q: Mate, y: NonNullable<State['y']>) {
    if (y === this.heard) return; this.heard = y; const B = this.ball, b = y.b!; this.T = y.t ?? this.T; for (const r of y.m || []) { const m = this.man(r[0]); if (!m?.bot) continue; m.buf.push({ t: q.at, p: [r[1], 0, r[2], r[3]] }); if (m.buf.length > 12) m.buf.shift(); const st = r[4] as St; if (m.st !== st) { m.st = st; m.t = 0.6; } else if (st) m.t = Math.max(m.t, 0.15); }
    if (this.trust > 0) return; const own = b[6], far = Math.hypot(b[0] - B.a, b[1] - B.b) > 4, k = far ? 1 : 0.4; B.hot = b[7]; if (own !== B.own) { B.own = own; B.last = own || B.last; } if (!own) { B.a = lerp(B.a, b[0] + b[3] * 0.05, k); B.b = lerp(B.b, b[1] + b[4] * 0.05, k); B.y = lerp(B.y, b[2], k); B.va = b[3]; B.vb = b[4]; B.vy = b[5]; }
  }
  private heard: unknown = null;
  // ---------- drawing ----------
  private pose(m: Man, dt: number, t: number): Pose {
    const v = Math.hypot(m.va, m.vb); m.ph += v * dt * (v > 5 ? 1.45 : 2); let p: Pose; if (m.st === St.slide) { p = poses.idle(0); p.y = -0.66; p.pitch = -0.95; p.ll = [1.5, 0.05]; p.rl = [1, 1.3]; p.la = [-0.7, 0.6, 0.3]; p.ra = [-0.9, 0.5, 0.2]; p.hp = 0.6; } else if (m.st === St.down) p = poses.down(); else if (m.st === St.dive) { p = poses.air(); p.roll = m.dive * 1.25; p.y = -0.12; p.la = p.ra = [2.9, 0.1, 0.1]; p.ll = [0.3, 0.6]; p.rl = [-0.2, 0.3]; } else if (m.st === St.kick) { const k = 1 - m.t / 0.32; p = poses.walk(m.ph, 0.6); p.rl = [lerp(-0.9, 1.5, Math.min(1, k * 1.7)), k < 0.4 ? 1.1 : 0.1]; p.ll = [0, 0.15]; p.pitch = -0.12; p.la = [0.7, 0.7, 0.3]; p.ra = [-0.7, 0.5, 0.3]; }
    else if (this.phase === 'goal' && (this.hero ? this.man(this.hero)?.team === m.team : false) && v < 2) { p = m.id === this.hero ? poses.dance(t, m.id) : poses.idle(t); p.la = [2.8, 0.35, 0.2]; p.ra = [2.8, 0.35, 0.2]; p.y += Math.abs(Math.sin(t * 7 + m.id)) * 0.25; } else if (v > 0.4) { p = poses.walk(m.ph, clamp((v - 2.5) / 5)); if (m.evade > 0) p.twist = Math.sin(m.evade * 14) * 0.7; } else p = poses.idle(t + m.id); if (m.gk && this.ball.own === m.id) p.la = p.ra = [1.25, -0.1, 0.5]; return p;
  }
  /** my body, asked by world.ts */
  body3(dt: number) { const m = this.mine; if (this.phase === 'end') return null; m.pose = blendPose(m.pose, this.pose(m, dt, performance.now() / 1000), damp(20, dt)); return { p: m.pose, turn: m.evade > 0 ? (1 - m.evade / 0.6) * Math.PI * 2 : 0 }; }
  /** the body of a friend, asked by mates.ts: slides, kicks and falls */
  friend(id: number, dt: number) { const m = this.on && this.phase !== 'end' ? this.man(id) : undefined; if (!m) return null; m.pose = blendPose(m.pose, this.pose(m, dt, performance.now() / 1000), damp(20, dt)); return { p: m.pose, turn: m.evade > 0 ? (1 - m.evade / 0.6) * Math.PI * 2 : 0 }; }
  /** the trailer plays a few seconds of a real match */
  demo() { this.me = net.id || 1; this.id = 7; this.lv = 1; this.mode = 0; this.stage = -1; this.go([this.me], [0, 2]); this.phase = 'run'; this.evIn = 99; }
  private pts: number[][] = [];
  private draw3(dt: number) {
    const B = this.ball, w = this.w, t = performance.now() / 1000, big = this.big ? 3.25 : 1; for (const m of this.men) { if (m.bot && m.slot >= 0 && this.phase !== 'end') { m.pose = blendPose(m.pose, this.pose(m, dt, t), damp(18, dt)); const [x, z] = at(m.a, m.b); w.crowd.set(m.slot, x, m.st === St.dive ? 0.35 * Math.sin(clamp(m.t / 0.55) * Math.PI) : 0, z, m.yaw + (m.evade > 0 ? (1 - m.evade / 0.6) * 6.283 : 0), m.pose); } m.ring.visible = this.phase !== 'end'; m.ring.position.set(m.a, 0.07, m.b); m.ring.scale.setScalar(m.id === this.me ? 1.15 : 1); }
    const o = this.orb, v = Math.hypot(B.va, B.vb); o.visible = this.phase !== 'end'; o.position.set(B.a, B.y, B.b); o.scale.setScalar(lerp(o.scale.x, big, damp(8, dt))); if (v > 0.1) { this.spin.setFromAxisAngle(new THREE.Vector3(B.vb / v, 0, -B.va / v), (v * dt) / (0.17 * o.scale.x)); o.quaternion.premultiply(this.spin); }
    if (B.hot > 0) { this.pts.unshift([B.a, B.y, B.b]); this.pts.length = Math.min(this.pts.length, 20); } else this.pts.length = Math.max(0, this.pts.length - 2); this.trail.forEach((q, i) => { const p = this.pts[i * 2]; q.visible = !!p; if (p) q.position.set(p[0], p[1], p[2]); });
    const h = this.man(B.own); this.mark.visible = !!h && this.phase === 'run'; if (h) { this.mark.position.set(h.a, 2.25 + Math.sin(t * 6) * 0.08, h.b); this.mark.rotation.y = t * 3; (this.mark.material as THREE.MeshBasicMaterial).color.set(h.id === this.me ? 0xffd23f : KIT[h.team]); }
    const c = this.charge, m = this.mine; this.aim.visible = c > 0.05 && this.phase === 'run'; if (this.aim.visible) { const [fa, fb] = dirOf(w.cam.yaw), [ga, gb] = this.target(fa, fb, 0); this.aim.position.set(m.a, 0.09, m.b); this.aim.rotation.y = Math.atan2(ga - m.a, gb - m.b); this.aim.scale.set(1, 1, 1.2 + Math.min(1, c) * 5); (this.aim.material as THREE.MeshBasicMaterial).color.setHSL(c > 1.02 ? 0 : lerp(0.33, 0.1, c), 1, 0.5); }
    const S = this.sheep!; S.g.visible = this.ev === 0 && this.phase === 'run'; if (S.g.visible) { const [a, b] = this.wool(); S.g.rotation.y = Math.atan2(a - S.g.position.x, b - S.g.position.z); S.g.position.set(a, Math.abs(Math.sin(t * 13)) * 0.1, b); S.move(t * 20, 1, t); if (Math.random() < dt * 0.5) audio.baa(0.6); }
    if (this.wet && Math.random() < dt * 5) audio.hiss(0.25, 4200, 0.05, 0.6);
  }
  /** for the small map */
  dots() { return this.on ? this.men.filter((m) => m.bot).map((m) => { const [x, z] = at(m.a, m.b); return { x, z, c: CSS[m.team] }; }) : []; }
  goal(): [number, number] | null { return this.on && this.phase !== 'end' ? at(this.ball.a, this.ball.b) : null; }
  text() { if (this.phase === 'end') return ''; const m = this.mine.team; return `<h4>${this.stage >= 0 ? STAGE[this.stage] : 'Stade USTHB'}</h4><ol class="cl"><li class="${m ? '' : 'me'}"><b style="color:${CSS[0]}">${this.clubs[0]}</b><span>${this.s[0]}</span></li><li class="${m ? 'me' : ''}"><b style="color:${CSS[1]}">${this.clubs[1]}</b><span>${this.s[1]}</span></li>${this.log.slice(-3).map((q) => `<li><i>⚽</i>${q}</li>`).join('')}</ol>`; }
  hud() {
    if (!this.on || this.phase === 'end') { html('#cup', ''); return; } const left = Math.max(0, Math.ceil(HALF - this.T)), j = Math.round(this.juice * 20) * 5, c = Math.round(Math.min(1.35, this.charge) * 20) * 5, E = this.ev >= 0 ? EVENT[this.ev] : null;
    html('#cup', `<b class="pl"><span style="color:${CSS[0]}">${this.s[0]}</span><small>–</small><span style="color:${CSS[1]}">${this.s[1]}</span></b><div><p>${this.gold ? 'GOLDEN GOAL' : `${this.half === 1 ? '1st' : '2nd'} half · ${left} s`}</p>${E ? `<p class="hot">${E[0]} ${Math.ceil(this.evT)}</p>` : ''}<div class="jb${this.juice >= 1 ? ' ok' : ''}"><i style="width:${j}%"></i><em>${this.juice >= 1 ? `COUSCOUS SHOT ${isTouch ? '' : key('KeyF')}` : 'couscous shot'}</em></div>${c ? `<div class="jb pw${c > 102 ? ' over' : ''}"><i style="width:${Math.min(100, c)}%"></i><em>${c > 102 ? 'TOO STRONG' : 'power'}</em></div>` : ''}</div>`);
  }
  buttons(): [string, string][] { const has = this.ball.own === this.me; return this.phase === 'end' ? [] : [['KeyQ', 'Shoot'], ['KeyE', has ? 'Pass' : 'Call'], ['Space', has ? 'Trick' : 'Tackle'], ['KeyF', this.juice >= 1 ? '🍲 Super' : 'Super'], ['ShiftLeft', 'Run'], ...(net.live ? [['KeyN', 'Chat']] : []) as [string, string][]]; }

  // ---------- the end ----------
  private finish() {
    this.phase = 'end'; whistle(3); this.ev = -1; const w = this.w, m = this.mine, us = this.s[m.team], them = this.s[1 - m.team], won = us > them, b = $('#board'), cup = this.stage >= 0, last = cup && this.stage === 2; ui.clear(); let pay = won ? (cup ? 300 + this.stage * 250 : this.mode === 2 ? 400 : PAY[this.lv]) + (last ? 1500 : 0) : 50; if (won) { save.fwins++; save.respect += 4 + (last ? 10 : 0); if (last) save.fcups++; } save.money += pay; persist(); pay = Math.round(pay);
    this.stade.joy = won ? 5 : 1.5; if (won) { audio.win(); audio.youyou(1); audio.crowd(1.5); } else { audio.trombone(); audio.crowd(0.5); } const best = [...this.men].sort((p, q) => q.goals * 3 + q.saves - p.goals * 3 - p.saves)[0], row = (t: 0 | 1) => { const l = this.men.filter((q) => q.team === t && q.goals); return `<p class="rw${m.team === t ? ' me' : ''}"><b style="color:${CSS[t]}">${this.clubs[t]}</b><span>${l.map((q) => `${q.name}${q.goals > 1 ? ` ×${q.goals}` : ''}`).join(', ')}</span><u>${this.s[t]}</u></p>`; };
    b.hidden = false; b.className = 'end'; b.innerHTML = `<div class="bd"><h2>${last && won ? '🏆 COUPE DU RECTEUR!' : won ? '⚽ VICTORY!' : 'DEFEAT'}</h2><p>${last && won ? '“The Recteur gives you the cup. It is a coffee cup. It is his.”' : won ? pick(['“You play better than you study. It is not difficult.”', '“Tonight you eat for free! No. But tonight you eat!”']) : pick(['“The grass was too green. We will complain.”', '“Football is like exams: there is a rattrapage.”', '“You lost, but your shoes are beautiful.”'])}</p>${row(0)}${row(1)}<p class="ft">Man of the match: ${best.name}. +${pay} DA</p><div class="bt"></div></div>`; ui.busy = true; input.unlock();
    if (cup && won && !last) this.btn(`Next: ${STAGE[this.stage + 1].toLowerCase()}`, () => { this.stage++; this.lv = this.stage; const n = this.draw(); n[0] = CLUBS.indexOf(this.clubs[0]); if (n[0] === n[1]) n[1] = (n[1] + 1) % CLUBS.length; this.clean(); this.go([this.me], n); }); else if (!net.live || this.lead) this.btn('Play again', () => { this.quit(); void this.menu(); }); this.btn('Back to the campus', () => this.quit());
    /* the same places in every browser: the winners in front, the others behind */ const n = [0, 0], top = this.s[0] > this.s[1] ? 0 : 1; for (const q of this.men) { const i = n[q.team]++; q.a = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 1.05 + (q.team === top ? 0 : -1); q.b = q.team === top ? 0 : -4.5; } const [x, z] = at(m.a, m.b); Object.assign(w.p, { x, z, y: 0, v: 0, yaw: yawOf(0, 1) });
  }
  private party() { const w = this.w, m = this.mine, t = performance.now() / 1000, won = this.s[m.team] > this.s[1 - m.team], face = yawOf(0, 1); for (const q of this.men) if (q.bot && q.slot >= 0) { const [x, z] = at(q.a, q.b), up = (q.team === m.team) === won; w.crowd.set(q.slot, x, 0, z, face, up ? poses.dance(t, q.id) : poses.idle(t + q.id)); } const a = Math.sin(t * 0.25) * 0.6, [cx, cz] = at(Math.sin(a) * 6 + 3, Math.cos(a) * 6), [lx, lz] = at(3, 0); w.cine = () => { w.camera.position.set(cx, 1.9, cz); w.camera.lookAt(lx, 1.2, lz); }; }
  get dancing() { return this.phase === 'end' && this.s[this.mine.team] > this.s[1 - this.mine.team]; }
  private clean() { const w = this.w; for (const m of this.men) { if (m.slot >= 0) w.crowd.remove(m.slot); m.slot = -1; if (!m.bot && m.id !== this.me) w.mates.kit(m.id); } this.stuff.traverse((o) => { const q = o as THREE.Mesh; if (!q.isMesh) return; q.geometry.dispose(); const k = q.material as THREE.MeshStandardMaterial; if (q === this.orb) k.map?.dispose(); k.dispose(); }); this.stuff.removeFromParent(); this.men = []; this.pts = []; if (!hold.on) w.cine = null; this.ev = -1; this.heard = null; }
  /** leave at any moment: everything goes back to its place */
  quit() {
    if (this.phase === 'off') return; if (this.phase === 'lobby') { net.send({ k: 'f', t: this.lead ? 'off' : 'bye', c: this.id }); this.shut(); return; } const w = this.w; if (this.phase !== 'end') net.send({ k: 'f', t: 'bye', c: this.id }); this.clean(); this.phase = 'off'; $('#board').hidden = true; html('#cup', ''); ui.clear(); ui.busy = false; w.mates.dress(); w.c.hour = this.home[2]; w.cam.d = this.camd; w.place(...w.c.spot(this.home[0], this.home[1], 0.8)); this.stade.score('STADE', 'USTHB', '⚽', '5 against 5. Bring your own shoes.'); input.end(); input.clear(); if (!hold.on) input.lock();
  }
}
