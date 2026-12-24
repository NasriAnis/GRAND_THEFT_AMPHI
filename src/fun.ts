import * as THREE from 'three';
import { audio } from './audio';
import { net } from './net';
import { ui } from './ui';
import { pick, rand } from './util';
import type { World } from './world';

const TANNOY = ['The owner of the white Symbol: your car is singing. Please make it stop.', 'Lost: one shoe, size 42, left foot. The owner is still running.', 'Tomorrow’s 8:00 lecture is at 7:30. It was announced yesterday, in secret.', 'The student Mehdi: your mother is at the gate with your jacket. It is 34 degrees.', 'The Wi-Fi is working. I repeat: the Wi-Fi is… it has stopped.', 'The restaurant U serves lentils today. Like yesterday. Like tomorrow.', 'Someone has parked a sheep in the Rectorat. We know who you are.', 'Exam results will be posted “soon”. The word “soon” has no legal value.', 'The lift is repaired. Please do not use it, it is new.', 'Whoever took the microphone, please bring it b—'];
interface Noise { n: string; r: number; play: () => void; say: string[]; fx: 'flee' | 'jig' | 'talk' }
/** what the H key can do. the crowd has opinions */
const NOISES: Noise[] = [
  { n: 'Pffffrt.', r: 6, play: () => audio.fart(), say: ['YA LATIF! Who did that?!', 'Open a window! …We are OUTSIDE!', 'Was that the tram?', 'That one had an accent.'], fx: 'flee' },
  { n: 'YOUYOUYOUYOU!', r: 12, play: () => audio.youyou(), say: ['Mabrouk! Who is getting married?', 'YOUYOUYOU! …Wait, why are we doing this?', 'Is there cake?'], fx: 'jig' },
  { n: 'BWAAAP BWAP BWAP!', r: 14, play: () => audio.airhorn(), say: ['MY EARS! MY EXAM!', 'GOOOAL! …Who scored?', 'I dropped my coffee!'], fx: 'flee' },
  { n: 'Buuuurp.', r: 6, play: () => audio.burp(), say: ['Saha! What did you eat, a diesel engine?', 'I can smell mhadjeb.', 'Respect. Ten out of ten.'], fx: 'talk' },
  { n: 'Baaaaaa.', r: 9, play: () => audio.baa(), say: ['Is it already Aïd?', 'My uncle does it better.', 'Sheep on campus again? Third time this week.'], fx: 'talk' },
];
/** campus nonsense: noises, dancing, banana peels, the loudspeaker */
export class Fun {
  private cool = 0; private last = -1; private jig = 0; private peels: { m: THREE.Group; x: number; z: number }[] = []; private puffs: { m: THREE.Mesh; t: number }[] = []; private tan = rand(35, 60); private oops = rand(18, 30); private drum = 0; private tap = 0;
  constructor(private w: World) { const ym = new THREE.MeshStandardMaterial({ color: 0xffd92e, side: THREE.DoubleSide, roughness: 0.6 }); for (let i = 0; i < 8; i++) { const m = new THREE.Group(); for (let k = 0; k < 4; k++) { const l = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.2, 4, 8), ym), g = new THREE.Group(); l.position.set(0, 0.05, 0.13); l.rotation.x = Math.PI / 2 + 0.35; l.scale.x = 1.3; g.rotation.y = (k / 4) * 6.28; g.add(l); m.add(g); } const top = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 8), ym); top.position.y = 0.14; m.add(top); w.c.scene.add(m); this.peels.push({ m, x: 0, z: 0 }); } }
  /** one more banana peel, for the races */
  peel() { return this.peels[0].m.clone(); }
  /** scatter the peels around the starting point */
  scatter(all = true, one = 0) { const w = this.w; this.peels.forEach((b, i) => { if (!all && i !== one) return; const a = (i / 8) * 6.28 + rand(0.7), r = rand(12, 55); [b.x, b.z] = w.c.spot(112 + Math.cos(a) * r, 2 + Math.sin(a) * r, 0.6); b.m.position.set(b.x, 0, b.z); b.m.rotation.y = rand(6); }); }
  puff(x: number, z: number, y = 0.8) { for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshBasicMaterial({ color: 0x9fc24a, transparent: true, opacity: 0.5, depthWrite: false })); m.position.set(x + rand(-0.25, 0.25), y + rand(-0.1, 0.3), z + rand(-0.25, 0.25)); this.w.c.scene.add(m); this.puffs.push({ m, t: rand(0.25) }); } }
  /** is the player dancing for fun? */
  get dancing() { return this.jig > 0; }
  private noise() { const w = this.w, p = w.p; let i = (Math.random() * NOISES.length) | 0; if (i === this.last) i = (i + 1) % NOISES.length; this.last = i; const n = NOISES[i]; this.cool = 1.1; n.play(); net.send({ k: 'e', e: 'noise', i }); ui.sub('You', n.n, 2.2); if (!i) this.puff(p.x - Math.sin(p.yaw) * 0.3, p.z - Math.cos(p.yaw) * 0.3); const near = w.peds.filter((q) => ['walk', 'stand', 'talk'].includes(q.st) && Math.hypot(q.x - p.x, q.z - p.z) < n.r); for (const q of near) { if (n.fx === 'jig') { q.jig = rand(4, 7); q.st = 'stand'; q.t = q.jig; } else if (n.fx === 'flee') { q.st = 'flee'; q.t = rand(1.5, 3); } else { q.st = 'talk'; q.t = 3; q.yaw = Math.atan2(p.x - q.x, p.z - q.z); } } if (near.length) setTimeout(() => { audio.voice(rand(0.9, 1.6)); ui.sub('Student', pick(n.say)); if (Math.random() < 0.4) audio.laugh(); }, 900); }
  /** a friend made one of those noises near you */
  echo(who: string, i: number, x: number, z: number) { const n = NOISES[i]; if (!n) return; n.play(); ui.sub(who, n.n, 2.2); if (!i) this.puff(x, z); }
  /** H and T keys, on foot */
  keys(noise: boolean, dance: boolean, moving: boolean) { if (noise && this.cool <= 0) this.noise(); if (dance) { this.jig = this.jig > 0 ? 0 : 14; this.drum = 0; if (this.jig) ui.sub('You', pick(['This one is for my average!', 'Nobody is watching. Everybody is watching.', 'Raï saved my semester.']), 2.5); } if (moving) this.jig = 0; }
  update(dt: number, act: boolean) {
    const w = this.w, p = w.p; this.cool -= dt; for (let i = this.puffs.length - 1; i >= 0; i--) { const f = this.puffs[i]; f.t += dt; f.m.scale.setScalar(1 + f.t * 2.2); f.m.position.y += dt * 0.5; const m = f.m.material as THREE.MeshBasicMaterial; m.opacity = 0.5 * (1 - f.t / 1.5); if (f.t > 1.5) { f.m.removeFromParent(); f.m.geometry.dispose(); m.dispose(); this.puffs.splice(i, 1); } } if (!act) return;
    if (this.jig > 0) { this.jig -= dt; if (w.car || w.fly || p.fall > 0) this.jig = 0; if ((this.drum -= dt) < 0) { this.drum = 0.2885; audio.drum(this.tap++); if (this.tap % 5 === 0) { const q = w.peds.find((o) => (o.st === 'walk' || o.st === 'stand') && !(o.jig! > 0) && Math.hypot(o.x - p.x, o.z - p.z) < 9); if (q) { q.st = 'stand'; q.t = q.jig = rand(6, 10); q.yaw = Math.atan2(p.x - q.x, p.z - q.z); if (Math.random() < 0.35) audio.youyou(0.6); } } } }
    for (let i = 0; i < this.peels.length; i++) { const b = this.peels[i]; if (!w.car && !w.fly && !p.air && p.fall <= 0 && p.v > 5 && Math.hypot(b.x - p.x, b.z - p.z) < 0.6) { p.fall = 1.5; p.v = 0; audio.slide(); setTimeout(() => audio.bonk(), 520); ui.sub('You', pick(['A banana?! In 2026?!', 'I meant to do that.', 'Who eats bananas HERE?', 'My dignity! It was right here!'])); this.scatter(false, i); continue; } const q = w.peds.find((o) => o.st !== 'down' && Math.hypot(b.x - o.x, b.z - o.z) < 0.35); if (q) { q.st = 'down'; q.t = 2; q.vx = Math.sin(q.yaw) * 3; q.vz = Math.cos(q.yaw) * 3; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < 25) { audio.slide(1 - d / 30); setTimeout(() => audio.bonk(1 - d / 30), 520); if (d < 12) audio.laugh(); } this.scatter(false, i); } }
    if (w.quests.frozen || w.cup.on) return; if ((this.tan -= dt) < 0) { this.tan = rand(60, 100); audio.bingbong(); const l = pick(TANNOY); setTimeout(() => { audio.voice(0.8); ui.sub('📢 Loudspeaker', l, 6); }, 1500); }
    if ((this.oops -= dt) < 0) { this.oops = rand(20, 38); const q = w.peds.find((o) => (o.st === 'walk' || o.st === 'stand') && Math.hypot(o.x - p.x, o.z - p.z) < 10); if (q) { const k = pick([0, 1, 2, 3]); if (k === 0) { audio.fart(0.7); this.puff(q.x, q.z); ui.sub('Student', pick(['It was my bag.', 'That was the bench. There is no bench? Interesting.', 'Lentils. I regret nothing.'])); } else if (k === 1) { audio.sneeze(); ui.sub('Student', 'ATCHOUM! …It is the exam. I am allergic.'); } else if (k === 2) { audio.hiccup(); setTimeout(() => audio.hiccup(), 900); ui.sub('Student', 'Hic! It started when I saw the — hic! — timetable.'); } else { audio.ringtone(); ui.sub('Student', 'Allo? No, yemma. No. I AM eating. Yes. No. Yes.'); } } }
  }
}
