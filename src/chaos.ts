import * as THREE from 'three';
import { audio } from './audio';
import { Cat } from './cat';
import type { Exam, Inv, Student } from './exam';
import { input } from './input';
import { persist, save } from './save';
import { $, html, key, ui } from './ui';
import { angDiff, clamp, pick, rand, shuffle } from './util';

type Mood = 'pity' | 'flatter' | 'science' | 'absurd';
/** what each professor (by look index) falls for, and what makes it worse */
const LIKE: Mood[] = ['flatter', 'science', 'pity', 'pity', 'absurd'], HATE: Mood[] = ['science', 'pity', 'absurd', 'science', 'flatter'];
const EXCUSES: Record<Mood, string[]> = {
  pity: ['My grandmother is watching me from heaven. And from the third row.', 'I came by tram, monsieur. Standing. For two hours.', 'If I fail, my mother gives my room to my cousin.', 'I have slept four hours. This semester.'],
  flatter: ['I was so moved by your lecture that I needed to write it down.', 'Your handwriting is so beautiful, I wanted a picture of it.', 'I told my whole family about your module. They cried.', 'You look younger than your photo on the website!'],
  science: ['It is a Schrödinger phone. Until you look, I am not cheating.', 'By induction: if nobody saw it, nobody can prove n + 1.', 'I am measuring the correlation between fear and results.', 'Technically I am testing your security system. It is excellent.'],
  absurd: ['This is not a phone. It is a very flat sandwich.', 'I am not a student. I am the heating technician.', 'The cat did it.', 'I am you, from the future. DO NOT give me a zero.'],
};
const WIN: Record<Mood, string> = { pity: 'Ya wlidi… sit down. Eat something after this.', flatter: 'Well… finally a student with good taste. Continue.', science: '…That is actually rigorous. I hate it. Continue.', absurd: 'HAHAHA! Get out of my sight. No, sit, sit. Write.' };
const LOSE = ['I have heard that one eleven times today.', 'My dog lies better than you.', 'Beautiful. Now give it to me.', 'You should have studied theatre, not science.'];
const LABEL: Record<string, string> = { phone: 'CHADGPT’D', cam: 'PAPARAZZI', paper: 'OLD SCHOOL', left: 'GIRAFFE NECK', right: 'GIRAFFE NECK', front: 'PARROT ON THE SHOULDER', ear: 'VOICES IN MY HEAD', watch: 'JAMES BOND', hand: 'HANDMADE', note: 'POSTAL SERVICE', wc: 'TOILET UNIVERSITY', swap: 'IDENTITY THEFT', ghost: 'DEAR COLLEAGUE', faint: 'OSCAR WINNER' };
const LX = 3.11;
interface Trick { id: string; icon: string; name: string; sub: string; ok: boolean }

/** everything silly that can happen in an exam: pranks, disasters, excuses and the style score */
export class Chaos {
  style = 0; combo = 0; best = 0; awards = new Set<string>(); open = false; chances = 2; dark = 0; ghost = 0; late = 0;
  private used = new Set<string>(); private seen = new Set<string>(); private last = ''; private happened = new Set<string>(); private sneeze = 0; private faint = 0; private helped = false; private ring = 0; private rt = 0; private cat: Cat | null = null; private catT = 0; private cx = -9; private cz = 2.6; private wed = 0; private prof: Inv | null = null; private profT = 0; private lamps: { l: THREE.Light; b: number }[] = []; private tubes: THREE.MeshBasicMaterial[] = []; private dim = 1; private phones: THREE.InstancedMesh; private read = new Map<Student | 'key', number>(); private greeted = false; private after: { t: number; f: () => void }[] = [];
  constructor(private e: Exam) {
    e.scene.traverse((o) => { if ((o as THREE.Light).isLight && !(o as THREE.PointLight).isPointLight) this.lamps.push({ l: o as THREE.Light, b: (o as THREE.Light).intensity }); const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial; if (m?.isMeshBasicMaterial && m.color.getHex() === 0xfdf6e0) this.tubes.push(m); });
    this.phones = new THREE.InstancedMesh(new THREE.BoxGeometry(0.085, 0.16, 0.012), new THREE.MeshBasicMaterial({ color: 0xa9d8ff }), 70); this.phones.visible = false; this.phones.frustumCulled = false; e.scene.add(this.phones);
  }
  /** exam starts: cash in the quest rewards */
  begin() {
    const e = this.e; if (save.extra) { e.left += save.extra; save.extra = 0; this.wait(5, () => ui.sub('', 'Thanks to the strike: +60 seconds!')); } if (save.leak) { shuffle([...e.qs]).slice(0, save.leak).forEach((q) => { q.hint.leak = q.sel = q.ok; }); save.leak = 0; this.wait(6, () => ui.sub('🕵️', 'Omar’s leaked answers are marked on your sheet.')); } this.scan(true);
    if (save.late) { save.late = 0; this.late = 25; for (const v of e.invs) { v.vis = 0; e.crowd.hide(v.slot); } ui.big('NO PROFESSOR?!', 'Somebody moved the car. You have 25 seconds.', false, 3); this.wait(3, () => ui.sub('The whole amphi', 'Where is the professor? …QUICK, QUICK, QUICK!', 4)); } persist();
  }
  private wait(t: number, f: () => void) { this.after.push({ t, f }); }
  /** nobody can catch anybody at the moment */
  get blind() { return this.late > 0 || this.faint > 0 || this.sneeze > 0; }
  /** multiplies how well the professors see you */
  veil() { return this.blind || this.ghost > 0 ? 0 : this.dark > 0 ? (this.e.raise > 0.25 && ['phone', 'cam', 'watch'].includes(this.e.tool) ? 0.75 : 0.02) : 1; }
  /** the fake professor is judged by real ones, up close */
  gain(v: Inv): number { if (this.ghost <= 0) return 0; const e = this.e, dx = e.px - v.x, dz = e.pz - v.z, d = Math.hypot(dx, dz), a = Math.abs(angDiff(v.yaw + v.hy, Math.atan2(dx, dz))); if (d < 4.5 && a < 1.2 && !this.greeted) { this.greeted = true; ui.sub(v.d.name, 'Ah, dear colleague! Nice… moustache.', 3.5); } return d < 3 && a < 1.3 ? 62 * (1.25 - d / 4) : 0; }
  // ---------- style ----------
  pts(n: number, label: string, sub = '') { this.style = Math.max(0, this.style + n); const x = $('#xpop'); if (!x) return; x.innerHTML = `<b>${label}</b><span>${n > 0 ? '+' : ''}${n}${sub ? ' · ' + sub : ''}</span>`; x.classList.remove('on'); void x.offsetWidth; x.classList.add('on'); }
  /** scores every new answer, however it was obtained */
  private scan(quiet = false) {
    const got = new Map<string, number>(); this.e.qs.forEach((q, i) => { for (const k in q.hint) if ((q.hint[k] ?? -1) >= 0 && !this.seen.has(i + k)) { this.seen.add(i + k); got.set(k, (got.get(k) || 0) + 1); } }); if (quiet) return;
    for (const [k, n] of got) { this.combo = k === this.last ? Math.max(1, this.combo - 1) : Math.min(6, this.combo + 1); this.last = k; this.best = Math.max(this.best, this.combo); const hot = Math.max(...this.e.invs.map((v) => v.vis)) > 0.3, dk = this.dark > 0; if (dk) this.awards.add('Friend of Sonelgaz'); if (hot) this.awards.add('Nerves of steel'); this.pts((60 + n * 40) * this.combo * (hot ? 2 : 1), hot ? 'UNDER THEIR NOSE' : dk ? 'NIGHT SHIFT' : LABEL[k] || 'SMOOTH', this.combo > 1 ? `variety ×${this.combo}` : ''); }
  }
  caught() { this.combo = 0; this.last = ''; this.pts(-150, 'EMBARRASSING'); }
  title() { const s = this.style; return s < 300 ? 'Suspiciously honest' : s < 900 ? 'Apprentice fahlawi' : s < 1800 ? 'Certified fahlawi' : s < 3200 ? 'Doctor of Applied Cheating' : 'Grand Master of Bab Ezzouar'; }
  // ---------- excuses ----------
  async showdown(v: Inv, what: string): Promise<boolean> {
    this.chances--; audio.alert(); const m = shuffle(Object.keys(EXCUSES) as Mood[]), i = await ui.choose(`"${what ? `What is THIS? A ${what.toLowerCase()}?!` : 'What are you doing?!'}"`, `<b>${v.d.name}</b> is standing over you. Say something. NOW.`, m.map((k) => ({ t: `“${pick(EXCUSES[k])}”` })), 9);
    if (i < 0) { ui.sub('You', '…uh…'); return false; } const k = m[i], l = v.d.look, ok = LIKE[l] === k || (HATE[l] !== k && Math.random() < 0.35); audio.voice(ok ? 1 : 0.7); this.wait(0.3, () => ui.sub(v.d.name, ok ? WIN[k] : pick(LOSE), 5)); if (ok) { this.chances = 0; this.awards.add('Smooth talker'); this.pts(300, 'SMOOTH TALKER'); audio.crowd(0.6); } return ok;
  }
  // ---------- tricks ----------
  list(): Trick[] { const u = (k: string) => this.used.has(k), e = this.e, far = !e.invs.some((v) => ['check', 'come'].includes(v.st) || v.then === 'check'); return [
    { id: 'sneeze', icon: '🤧', name: 'Nuclear sneeze', sub: 'nobody looks for 4 seconds', ok: !u('sneeze') }, { id: 'call', icon: '📞', name: 'Call someone else’s phone', sub: 'costs 1 phone request', ok: !u('call') && e.queries > 0 && !e.lost.has('phone') }, { id: 'faint', icon: '😵', name: 'Faint dramatically', sub: 'neighbours whisper answers, −12 s', ok: !u('faint') && e.left > 30 },
    { id: 'cat', icon: '🐈', name: 'Release Minouche', sub: save.cat ? 'in your bag. It is moving' : 'quest: Khalti Zohra', ok: save.cat > 0 && !this.cat }, { id: 'mous', icon: '🥸', name: 'Wear the moustache', sub: save.mous ? 'walk around as a professor' : 'quest: Sofiane', ok: save.mous > 0 && far && this.dark <= 0 }]; }
  use(id: string) {
    const t = this.list().find((k) => k.id === id); this.open = false; this.menu(); if (!t?.ok) { audio.bad(); return; } this.used.add(id); const e = this.e;
    if (id === 'sneeze') { this.sneeze = 4; e.shake = 1.6; audio.sneeze(); this.wait(0.8, () => { audio.crowd(0.5); ui.sub('The whole amphi', 'SAHA!!', 2.4); }); this.wait(4, () => ui.sub(e.def.profs[0].name, pick(['…I felt that from here.', 'Cover your mouth! There are 100 victims in this room!']))); this.pts(80, 'BIOLOGICAL WEAPON'); }
    if (id === 'call') { e.queries--; const o = e.studs.filter((s) => s.seat && !s.gone && s.name !== 'Amina' && Math.hypot(s.seat.x - e.me!.x, s.seat.z - e.me!.z) > 4), s = pick(o.length ? o : e.studs.filter((k) => k.seat)); if (!s?.seat) return; this.ring = 9; this.rt = 0; s.panic = 9; const at = s.seat; for (const v of e.invs) { v.focus = [at.x, at.z]; e.route(v, at.r === 0 ? at.x : at.x < 0 ? -LX : LX, at.r === 0 ? 4 : at.z, 'busy'); v.t = 6; v.sus *= 0.5; } this.wait(1, () => ui.sub(e.def.profs[0].name, 'WHOSE PHONE IS THAT?!')); this.wait(5, () => ui.sub(s.name, pick(['It is an unknown number, I swear on my average!', 'Monsieur, it is my mother! She wants bread!', 'I don’t even HAVE this ringtone!']), 4)); this.pts(120, 'WRONG NUMBER'); }
    if (id === 'faint') { this.faint = 6.5; this.helped = false; audio.hit(0.9); for (const v of e.invs) v.sus = 0; e.toMe(e.invs[0], 'busy'); e.invs[0].t = 3; ui.sub('Someone', 'YA LATIF! They fainted!', 2); this.wait(2.2, () => ui.sub(e.def.profs[0].name, 'Water! Sugar! Somebody open a window!', 2.2)); this.awards.add('Best actor'); }
    if (id === 'cat') { save.cat = 0; persist(); this.release(); this.awards.add('Cat person'); this.pts(150, 'BIOLOGICAL DISTRACTION'); }
    if (id === 'mous') { save.mous--; persist(); this.ghost = 26; this.read.clear(); this.greeted = false; const s = e.me!; e.px = s.x < 0 ? -LX : LX; e.pz = s.z; e.raise = 0; e.yaw = 0; e.pitch = -0.1; e.vm.visible = false; e.camera.fov = 68; e.camera.updateProjectionMatrix(); document.body.classList.add('mou'); audio.paper(); ui.big('MONSIEUR LE PROFESSEUR', 'Walk around. Read their sheets. Avoid your colleagues.', false, 2.6); this.awards.add('Fake professor'); }
  }
  private release() { this.cat = new Cat(); this.catT = 13; this.cx = -7.8; this.cz = 2.4; this.e.scene.add(this.cat.g); audio.meow(); this.wait(0.8, () => ui.sub(this.e.def.profs[0].name, pick(['Minouche?! Who let you in, my beauty?', 'A cat! …Pss pss pss. The exam can wait.', 'Finally, an intelligent student.']), 4)); }
  // ---------- random disasters ----------
  event(): boolean {
    const e = this.e, l = ['dark', 'cat', 'wed', 'prof'].filter((k) => !this.happened.has(k) && !(k === 'cat' && this.cat)); if (!l.length || this.ghost > 0 || this.late > 0 || this.faint > 0 || e.left < 25 || e.invs.some((v) => v.st === 'check' || v.then === 'check')) return false; const k = pick(l); this.happened.add(k); this.run(k); return true;
  }
  run(k: string) {
    const e = this.e, P = e.invs[0];
    if (k === 'dark') { this.dark = 10; audio.hit(0.6); audio.tone(120, 0.8, 'sawtooth', 0.15, 30); ui.big('DÉLESTAGE', 'Power cut! Screens glow in the dark, paper does not.', false, 2.6); audio.crowd(1); const M = new THREE.Matrix4(); let n = 0; for (const s of e.studs) if (s.seat && !s.gone && n < 70 && Math.random() < 0.75) this.phones.setMatrixAt(n++, M.makeRotationY(rand(-0.4, 0.4)).setPosition(s.seat.x + pick([-0.27, 0.27]), s.seat.y + rand(0.98, 1.12), s.seat.z - 0.24)); this.phones.count = n; this.phones.instanceMatrix.needsUpdate = true; this.phones.visible = true; this.wait(2.8, () => ui.sub(P.d.name, 'NOBODY MOVES! I can hear you cheating!', 3)); }
    if (k === 'cat') this.release();
    if (k === 'wed') { this.wed = 8; ui.sub('Outside', '♪ A wedding convoy! Forty cars! All horns! ♪', 4); for (const v of e.invs) { v.focus = [9, v.z]; v.path = []; v.st = 'look'; v.t = 7.5; } this.wait(4, () => ui.sub(P.d.name, pick(['Mabrouk! …Is that a Mercedes?', 'Who gets married during EXAMS?!']), 3.5)); }
    if (k === 'prof') { this.prof = P; this.profT = 9; this.ring = 2.4; this.rt = 0; const L = [['Allo? …Yes, my love. …No, I am working.', 2.2], ['Couscous? With or without raisins? THIS IS IMPORTANT.', 5]] as [string, number][]; for (const [s, t] of L) this.wait(t, () => ui.sub(P.d.name, s, 2.8)); P.focus = [-9, 1.5]; e.route(P, -6.6, 2, 'busy'); P.t = 8; }
  }
  // ---------- every frame ----------
  update(dt: number) {
    const e = this.e; for (let i = this.after.length - 1; i >= 0; i--) if ((this.after[i].t -= dt) < 0) this.after.splice(i, 1)[0].f(); this.scan(); this.sneeze = Math.max(0, this.sneeze - dt); if (this.sneeze > 0) for (const v of e.invs) v.hy = Math.sin(this.sneeze * 9) * 0.25;
    if (this.late > 0) { this.late -= dt; if (this.late <= 0) { this.late = 0; e.invs.forEach((v, i) => { v.x = -7.6; v.z = 1.6 + i * 0.8; v.sus = 0; v.focus = null; e.route(v, i ? 2 : -1, 2.8, 'scan'); v.t = 3; }); audio.hit(0.7); ui.sub(e.def.profs[0].name, 'MY CAR! Who touched my CAR?! …Heads DOWN, all of you!', 5); } }
    if (this.ring > 0) { this.ring -= dt; if ((this.rt -= dt) < 0) { this.rt = 2.3; audio.ringtone(); } }
    if (this.dark > 0) { this.dark -= dt; if (this.dark <= 0) { this.phones.visible = false; audio.tone(60, 0.5, 'sawtooth', 0.12, 120); const p = e.def.profs[0].name; this.wait(0.8, () => ui.sub(p, 'Strange. Everybody finished question five at the same time.', 4)); } } const dm = this.dark > 0 ? 0.085 : 1; if (Math.abs(dm - this.dim) > 0.004) { this.dim += (dm - this.dim) * Math.min(1, dt * (dm < 1 ? 14 : 4)); const f = Math.abs(dm - this.dim) < 0.01 ? (this.dim = dm) : this.dim; for (const k of this.lamps) k.l.intensity = k.b * f; for (const m of this.tubes) m.color.set(0xfdf6e0).multiplyScalar(f); }
    if (this.wed > 0) { this.wed -= dt; if (e.frame % 22 === 0) audio.convoy(); }
    if (this.profT > 0 && this.prof) { this.profT -= dt; if (this.profT <= 0) this.prof = null; }
    if (this.cat) { this.catT -= dt; const out = this.catT < 2.5, tx = out ? -9 : Math.sin(this.catT * 0.7) * 3.2, tz = out ? 2 : 3.1 + Math.cos(this.catT * 1.1) * 0.5, d = Math.hypot(tx - this.cx, tz - this.cz), v = d > 0.12 ? Math.min(out ? 5 : 2.6, d * 3) : 0; if (v) { this.cx += ((tx - this.cx) / d) * v * dt; this.cz += ((tz - this.cz) / d) * v * dt; this.cat.g.rotation.y = Math.atan2(tx - this.cx, tz - this.cz); } this.cat.g.scale.setScalar(1.35); this.cat.g.position.set(this.cx, 0, this.cz); this.cat.move(this.catT * 11, v ? 1 : 0, this.catT); if (e.frame % 170 === 0) audio.meow(0.7); if (!out) for (const i of e.invs) { if (i.st === 'check' || i.then === 'check') continue; i.focus = [this.cx, this.cz]; if (i.st !== 'look' && i.then !== 'look') e.route(i, clamp(this.cx, -4, 3) + 0.8, 2.4, 'look'); if (i.st === 'look') i.t = 1; } if (this.catT <= 0) { this.cat.dispose(); this.cat = null; } }
    if (this.faint > 0) { this.faint -= dt; if (this.faint < 3.4 && !this.helped) { this.helped = true; const n = e.nb(e.me!, -1) || e.nb(e.me!, 1), l = shuffle(e.qs.filter((q) => q.ans < 0)).slice(0, 2); for (const q of l) q.hint.faint = q.sel = Math.random() < 0.88 ? q.ok : pick([0, 1, 2, 3]); ui.sub(n?.name || 'A voice', l.length ? `*whispers* ${l.map((q) => `Question ${e.qs.indexOf(q) + 1} is ${'ABCD'[q.hint.faint!]}`).join('. ')}.` : 'You already finished. Why are you fainting?', 4.5); } if (this.faint <= 0) { e.left -= 12; e.pitch = -0.5; e.yaw = 0; ui.sub(e.def.profs[0].name, 'Better? Good. The question is still worth two points.', 4); } }
  }
  /** camera work while lying dramatically across the bench */
  tilt(c: THREE.PerspectiveCamera) { if (this.faint <= 0) return; const k = clamp(Math.min(6.5 - this.faint, this.faint) * 2.2), s = k * k * (3 - 2 * k); c.rotation.x += (0.95 - c.rotation.x) * s; c.rotation.z += (0.75 + Math.sin(this.faint * 2) * 0.06) * s; c.position.y -= 0.32 * s; c.position.x += 0.25 * s; }
  /** the moustache walk */
  walk(dt: number) {
    const e = this.e, s = e.me!; this.ghost -= dt; e.stroll(dt); const lx = s.x < 0 ? -LX : LX, home = Math.hypot(e.px - lx, e.pz - s.z) < 1.1; $('.mst').style.transform = `translate(-50%,${Math.sin(e.bob * 2) * 7}px) rotate(${Math.sin(e.bob) * 2 + (this.ghost < 6 ? Math.sin(e.t * 22) * 5 : 0)}deg)`;
    const d = new THREE.Vector3(); e.camera.getWorldDirection(d); let b: { k: Student | 'key'; n: string } | null = null, bd = 0.62; const test = (k: Student | 'key', n: string, x: number, y: number, z: number, R: number) => { const v = new THREE.Vector3(x, y, z).sub(e.camera.position), l = Math.hypot(v.x, v.z); if (l > R || (this.read.get(k) || 0) >= 1) return; const a = v.normalize().angleTo(d); if (a < bd) { bd = a; b = { k, n }; } }; test('key', 'LE CORRIGÉ', 5.1, 0.98, 2.3, 2.3); for (const o of e.studs) if (o.seat && !o.gone && o.seat !== s) test(o, o.name, o.seat.x, o.seat.y + 0.8, o.seat.z - 0.4, 2.1);
    const t = b as { k: Student | 'key'; n: string } | null; ui.prompt(`${t ? `${key('Mouse0')} hold: read ${t.n}’s sheet ${Math.round((this.read.get(t.k) || 0) * 100)}%` : ''}${home ? ` ${key('KeyE')} sit back down` : ''}${!t && !home ? 'Get close to a sheet and look at it' : ''}`);
    if (t && input.down('Mouse0', 'KeyC')) { const r = (this.read.get(t.k) || 0) + dt / (t.k === 'key' ? 2.2 : 1.3); this.read.set(t.k, r); if (e.frame % 9 === 0) audio.write(); if (r >= 1) { const l = shuffle(e.qs.filter((q) => q.ans < 0 && q.hint.ghost === undefined)).slice(0, t.k === 'key' ? 3 : 2); for (const q of l) q.hint.ghost = q.sel = t.k === 'key' ? q.ok : t.k.ans[e.qs.indexOf(q)]; audio.ok(); ui.sub(t.k === 'key' ? 'You' : t.n, t.k === 'key' ? 'As a professor, I am allowed to look at this.' : pick(['Is my answer good, monsieur?', 'Monsieur, you look very young.', 'Professor… you smell like mhadjeb.']), 3); } }
    if (home && input.hit('KeyE')) { this.sit(); ui.sub('You', 'Moustache off. I was here the whole time.'); return; }
    if (this.ghost <= 0) { this.sit(); if (home) ui.sub('You', 'It fell off exactly when I sat down. Alhamdulillah.'); else { audio.bad(); ui.big('THE GLUE GAVE UP', 'Your moustache is on the floor', true, 2.6); this.chances = 0; e.strike(e.invs[0]); } }
  }
  /** back to being a student */
  sit() { this.ghost = 0; document.body.classList.remove('mou'); this.e.vm.visible = true; this.e.yaw = 0; this.e.pitch = -0.5; ui.prompt(''); }
  menu() { html('#xtrick', this.open ? `<div class="trk"><h3>Tricks</h3>${this.list().map((t, i) => `<div data-a="k:${i}" class="${t.ok ? '' : 'off'}">${key('Digit' + (i + 1))} ${t.icon} ${t.name}<small>${this.used.has(t.id) && !t.ok ? 'used' : t.sub}</small></div>`).join('')}</div>` : ''); }
  end() { document.body.classList.remove('mou'); this.after = []; this.cat?.dispose(); this.cat = null; this.phones.dispose(); }
  /** a certificate worth framing. returns a PNG data URL */
  diploma(note: number, module: string): string {
    const v = document.createElement('canvas'); v.width = 1200; v.height = 800; const c = v.getContext('2d')!; c.fillStyle = '#f7f0dc'; c.fillRect(0, 0, 1200, 800); c.strokeStyle = '#1d4f8c'; c.lineWidth = 18; c.strokeRect(28, 28, 1144, 744); c.strokeStyle = '#f2b22c'; c.lineWidth = 5; c.strokeRect(50, 50, 1100, 700); c.textAlign = 'center'; const T = (s: string, y: number, f: string, col = '#14110d') => { c.font = f; c.fillStyle = col; c.fillText(s, 600, y, 1040); };
    T('GRAND THEFT AMPHI · BAB EZZOUAR', 118, '600 30px "Barlow Condensed"', '#1d4f8c'); T('Diploma of Applied Cheating', 205, '76px Anton'); T('awarded without any honour, in the module', 258, '500 30px "Barlow Condensed"'); T(module, 330, '60px Anton', '#c33b2e'); T(`${note}/20`, 480, '150px Anton', note >= 10 ? '#2f8f4e' : '#c33b2e'); T(this.title(), 560, '50px Anton'); T(`Style ${this.style} · best variety ×${this.best}`, 606, '600 30px "Barlow Condensed"'); c.font = '500 27px "Barlow Condensed"'; c.fillText([...this.awards].join(' · '), 600, 650, 640); T('This is a joke certificate from a fan-made game. It opens no doors.', 718, '500 24px "Barlow Condensed"', '#14110d99'); c.save(); c.translate(1020, 640); c.rotate(-0.25); c.strokeStyle = c.fillStyle = '#c0220ecc'; c.lineWidth = 7; c.beginPath(); c.arc(0, 0, 82, 0, 7); c.stroke(); c.font = '34px Anton'; c.fillText('APPROVED', 0, 2); c.font = '600 22px "Barlow Condensed"'; c.fillText('by Minouche', 0, 32); c.restore(); return v.toDataURL('image/png');
  }
}
