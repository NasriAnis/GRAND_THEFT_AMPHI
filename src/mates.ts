import * as THREE from 'three';
import { audio } from './audio';
import { poses, blendPose, type Look, type Pose } from './crowd';
import { RideDrone } from './drone';
import { input } from './input';
import { cleanText, net, num, type Mate, type State } from './net';
import { EXAMS } from './questions';
import * as T from './textures';
import { $, html, key, ui } from './ui';
import { angDiff, clamp, damp, lerp } from './util';
import { SPEC, type Vehicle, type VType } from './vehicles';
import { ME, type World } from './world';

const QUICK = ['Come here!', 'Follow me!', 'Wait for me', 'Exam together?', 'HAHAHA', 'Sahit khouya!'];
const r2 = (n: number) => Math.round(n * 100) / 100;
export const flat = (p: Pose) => [p.y, p.pitch, p.roll, p.twist, p.hy, p.hp, ...p.la, ...p.ra, ...p.ll, ...p.rl].map(r2);
const unflat = (q: number[]): Pose => ({ y: q[0], pitch: q[1], roll: q[2], twist: q[3], hy: q[4], hp: q[5], la: [q[6], q[7], q[8]], ra: [q[9], q[10], q[11]], ll: [q[12], q[13]], rl: [q[14], q[15]] });
/** same student, another shirt */
export const mateLook = (id: number): Look => { const c = new THREE.Color(net.hue(id)).getHex(); return { skin: [0xd29a72, 0xe0ac86, 0xc68b62, 0xa8714c][id % 4], hair: 0x15110f, top: c, sleeve: c, pants: [0x2b3a55, 0x1c1c21, 0x5b5346][id % 3], shoe: 0xf0f0ee, style: 'short', bag: 0x22252e, scale: 1 }; };
export function nameTag(name: string, col: string) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.canvasTex(256, 64, (c) => { c.font = '400 34px Anton, Impact'; const w = Math.min(250, c.measureText(name).width + 26); c.fillStyle = 'rgba(20,17,13,.8)'; c.fillRect(128 - w / 2, 8, w, 48); c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, 128, 33, 236); }, false), depthTest: false, depthWrite: false, fog: false })); s.renderOrder = 9; return s; }
const free = (s: THREE.Sprite) => { s.removeFromParent(); s.material.map?.dispose(); s.material.dispose(); };
/** where something was a moment ago, between two messages. o: where x, y, z, yaw start */
export function sample(b: { t: number; p: number[] }[], o = 0): number[] | null { if (!b.length) return null; const t = performance.now() - 140; let i = b.length - 1; while (i > 0 && b[i - 1].t > t) i--; const q = b[i], p = b[i - 1], Q = q.p.slice(o, o + 4); if (!p || t >= q.t) return Q; const P = p.p.slice(o, o + 4), k = clamp((t - p.t) / (q.t - p.t || 1)); if (Math.hypot(Q[0] - P[0], Q[2] - P[2]) > 12) return Q; return [lerp(P[0], Q[0], k), lerp(P[1], Q[1], k), lerp(P[2], Q[2], k), P[3] + angDiff(P[3], Q[3]) * k]; }
interface View { slot: number; x: number; y: number; z: number; yaw: number; pose: Pose; tag: THREE.Sprite; car: Vehicle | null; old: Vehicle | null; wing: RideDrone | null; show: boolean }

/** friends on the campus: bodies, cars, name tags, chat, riding along */
export class Mates {
  private shirt = 0; private v = new Map<number, View>(); /** the friend whose vehicle you sit in */ ride = 0;
  constructor(private w: World) {
    net.on.c = (m, d) => this.say(m.name, net.hue(m.id), cleanText(d.t)); net.on.e = (m, d) => { if (num(d.to, 0, 9) === net.id && d.e === 'push') this.w.shoved(m.name, num(d.x, -9, 9), num(d.z, -9, 9)); else if (d.e === 'noise') { const v = this.v.get(m.id); if (v?.show && Math.hypot(v.x - w.p.x, v.z - w.p.z) < 45) w.fun.echo(m.name, num(d.i, 0, 9) | 0, v.x, v.z); } };
    net.toast = (h) => { this.log(h); audio.tap(); };
    const c = $('#chat'), f = c.querySelector('input')!; for (const e of ['keydown', 'keyup', 'keypress']) c.addEventListener(e, (k) => { k.stopPropagation(); if (e === 'keydown' && (k as KeyboardEvent).code === 'Escape') this.close(); }); c.querySelector('form')!.addEventListener('submit', (e) => { e.preventDefault(); this.speak(f.value); }); const q = c.querySelector('.qk')!; for (const t of QUICK) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => this.speak(t); q.append(b); } c.querySelector('.cx')!.addEventListener('click', () => this.close());
  }
  // ---------- chat ----------
  private lines: HTMLElement[] = [];
  log(h: string) { const e = document.createElement('p'); e.innerHTML = h; $('#log').append(e); this.lines.push(e); while (this.lines.length > 5) this.lines.shift()!.remove(); setTimeout(() => { e.classList.add('off'); setTimeout(() => { e.remove(); this.lines = this.lines.filter((k) => k !== e); }, 700); }, 9000); }
  private say(n: string, col: string, t: string) { this.log(`<b style="color:${col}">${n}:</b> ${t}`); audio.tone(720, 0.07, 'sine', 0.12); }
  private speak(t: string) { t = t.trim(); if (t) { net.send({ k: 'c', t: t.slice(0, 120) }); this.say('You', net.hue(net.id), cleanText(t)); } this.close(); }
  chat() { ui.busy = true; input.unlock(); ui.prompt(''); $('#chat').hidden = false; const f = $('#chat input') as HTMLInputElement; f.value = ''; setTimeout(() => f.focus(), 0); }
  private close() { if ($('#chat').hidden) return; ($('#chat input') as HTMLInputElement).blur(); $('#chat').hidden = true; ui.busy = false; input.end(); input.clear(); input.lock(); }
  // ---------- what I share ----------
  snap(): State { const w = this.w, c = w.car, p = c || w.p, s: State = { m: 0, p: [r2(p.x), r2(c ? 0 : w.p.y), r2(p.z), r2(c ? c.yaw : w.p.yaw)], q: flat(w.pose) }; if (c) s.c = [c.t, c.color, r2(c.steer), r2(c.roll)]; if (this.seat) s.r = this.ride; if (w.fly) s.f = 1; w.cup.snap(s); w.foot.snap(s); w.patrol.share(s); return s; }
  // ---------- riding along ----------
  get seat(): Vehicle | null { return this.ride ? this.v.get(this.ride)?.car || null : null; }
  board(id: number) { this.ride = id; this.w.photo = 0; this.w.cam.idle = 2; ui.flash('#veh', `With ${net.mates.get(id)?.name}`); audio.step(0.3); }
  hop() { const v = this.seat, w = this.w; this.ride = 0; if (!v) return; const [x, z] = w.c.spot(v.x + Math.cos(v.yaw) * 1.9, v.z - Math.sin(v.yaw) * 1.9, 0.4); w.place(x, z, v.yaw); audio.step(0.3); }
  riding(dt: number) { const v = this.seat!, w = this.w, sp = Math.hypot(v.vx, v.vz); w.p.x = v.x; w.p.z = v.z; w.p.yaw = v.yaw; w.p.y = w.p.v = 0; if (w.cam.idle > 1.1 && sp > 3) w.cam.yaw += angDiff(w.cam.yaw, v.yaw) * damp(2.6, dt); ui.prompt(sp < 9 ? `${key('KeyF')} Get out` : ''); if (input.hit('KeyF') && sp < 9) this.hop(); }
  /** friends close enough to touch */
  near(x: number, z: number, r: number) { return [...this.v].filter(([, q]) => q.show && !q.car && Math.hypot(q.x - x, q.z - z) < r).map(([id, q]) => ({ id, x: q.x, z: q.z })); }
  /** stand next to a friend. false when they are not on the campus */
  goTo(id: number) { const s = net.mates.get(id)?.s; if (this.w.game || s?.m !== 0 || !s.p) return false; const [x, z] = this.w.c.spot(s.p[0] + 1.8, s.p[2] + 1.2, 0.5); this.w.place(x, z, Math.atan2(s.p[0] - x, s.p[2] - z)); return true; }
  // ---------- drawing them ----------
  private at(m: Mate) { return sample(m.buf); }
  /** for the Cup: x, y, z, yaw of a friend, and their car */
  where3(id: number): [number, number, number, number] | null { const v = this.v.get(id); return v?.tag.visible ? [v.x, v.y, v.z, v.yaw] : null; } car(id: number) { return this.v.get(id)?.car || null; }
  /** another shirt for a friend, or the usual one again */
  kit(id: number, l: Look = mateLook(id)) { const v = this.v.get(id); if (!v) return; this.w.crowd.remove(v.slot); v.slot = this.w.crowd.add(l); }
  /** my own clothes again */
  dress() { this.shirt = -1; }
  private gone(id: number, v: View) { this.w.crowd.remove(v.slot); free(v.tag); if (v.car) this.w.fleet.remove(v.car); v.wing?.g.removeFromParent(); this.v.delete(id); }
  update(dt: number, act: boolean) {
    const w = this.w; if (this.shirt !== net.id) { this.shirt = net.id; ME.top = net.id ? new THREE.Color(net.hue(net.id)).getHex() : 0xf2b22c; w.crowd.remove(w.p.slot); w.p.slot = w.crowd.add(ME); }
    for (const [id, v] of this.v) if (!net.mates.has(id)) this.gone(id, v);
    for (const m of net.mates.values()) {
      let v = this.v.get(m.id); const s = m.s; if (!s) continue; if (!v) { let slot = w.crowd.add(mateLook(m.id)); if (slot < 0) { w.dropPed(); slot = w.crowd.add(mateLook(m.id)); } v = { slot, x: 0, y: 0, z: 0, yaw: 0, pose: poses.idle(0), tag: nameTag(m.name, net.hue(m.id)), car: null, old: null, wing: null, show: false }; w.c.scene.add(v.tag); this.v.set(m.id, v); }
      const p = s.m === 0 ? this.at(m) : null, was = v.show; v.show = !!p && !(s.r && s.r !== net.id && !net.mates.has(s.r)); v.tag.visible = !!p; if (!p) { if (was) w.crowd.hide(v.slot); if (v.car) this.park(v); if (v.wing) v.wing.g.visible = false; continue; }
      const jump = Math.hypot(p[0] - v.x, p[2] - v.z) > 12, vx = jump ? 0 : (p[0] - v.x) / dt, vz = jump ? 0 : (p[2] - v.z) / dt; [v.x, v.y, v.z, v.yaw] = p;
      const kind = s.c && Object.hasOwn(SPEC, s.c[0]) ? (s.c[0] as VType) : null; if (v.car && v.car.t !== kind) this.park(v);
      if (kind) { if (!v.car) { const o = w.fleet.list.find((k) => k !== w.car && !k.net && k.t === kind && k.color === s.c![1] && !k.owner && Math.hypot(k.x - v!.x, k.z - v!.z) < 7); if (o) w.fleet.remove(o); v.car = w.fleet.add(kind, v.x, v.z, v.yaw, s.c![1], false); v.car.net = m.id; } const c = v.car; c.x = v.x; c.z = v.z; c.yaw = v.yaw; c.vx = lerp(c.vx, vx, damp(10, dt)); c.vz = lerp(c.vz, vz, damp(10, dt)); c.steer = lerp(c.steer, s.c![2], damp(12, dt)); c.roll = lerp(c.roll, s.c![3], damp(12, dt)); }
      if (s.q?.length === 16) v.pose = blendPose(v.pose, unflat(s.q), damp(16, dt)); const lift = s.r ? this.pillion(s.r, m.id) : null;
      let foot: ReturnType<typeof w.foot.friend> = null; if (lift) { w.crowd.set(v.slot, lift.x - Math.sin(lift.yaw) * 0.62, 0.08, lift.z - Math.cos(lift.yaw) * 0.62, lift.yaw, { ...poses.drive(0), y: 0 }); } else if (s.r || (kind && kind !== 'scooter')) w.crowd.hide(v.slot); else if (w.foot.on && (foot = w.foot.friend(m.id, dt))) w.crowd.set(v.slot, v.x, 0, v.z, v.yaw + foot.turn, foot.p); else if (kind) w.crowd.set(v.slot, v.x - Math.sin(v.yaw) * 0.28, 0.05, v.z - Math.cos(v.yaw) * 0.28, v.yaw, v.pose); else w.crowd.set(v.slot, v.x, v.y, v.z, v.yaw, v.pose);
      if (s.f) { if (!v.wing) { v.wing = new RideDrone(new THREE.Color(net.hue(m.id)).getHex()); w.c.scene.add(v.wing.g); } v.wing.g.visible = true; v.wing.move(v.x, v.y, v.z, v.yaw, clamp(Math.hypot(vx, vz) * 0.017, 0, 0.4), dt); } else if (v.wing) v.wing.g.visible = false;
      const d = v.tag.position.set(v.x, v.y + (kind && kind !== 'scooter' ? 2.1 : 2.25) + (s.r ? 0.5 : 0), v.z).distanceTo(w.camera.position), k = clamp(d * 0.085, 0.75, 9); v.tag.scale.set(k * 1.6, k * 0.4, 1); v.tag.position.y += k * 0.12;
    }
    if (this.ride && !this.seat) { this.ride = 0; w.place(...w.c.spot(w.p.x, w.p.z, 0.5), w.p.yaw); } if (act && net.live && !w.quests.frozen && input.hit('KeyN')) this.chat();
    html('#mates', net.live ? net.list.map((m) => `<p><i style="background:${net.hue(m.id)}"></i>${m.name}<small>${this.where(m)}</small></p>`).join('') : '');
  }
  /** the scooter a friend is sitting on the back of */
  private pillion(id: number, who: number): { x: number; z: number; yaw: number } | null { if (id === who) return null; const c = id === net.id ? this.w.car : this.v.get(id)?.car; return c?.t === 'scooter' ? c : null; }
  /** they got out: the vehicle stays there for anybody */
  private park(v: View) { const c = v.car!, w = this.w; v.car = null; c.net = undefined; if (w.cup.on) { w.fleet.remove(c); return; } c.parked = true; c.vx = c.vz = c.steer = 0; if (v.old && v.old !== w.car && !v.old.net) w.fleet.remove(v.old); v.old = c; }
  where(m: Mate) { const s = m.s; return (s?.h && s.m === 0 && !s.z ? '★'.repeat(s.h.n) + ' ' : '') + this.place(m); }
  private place(m: Mate) { const s = m.s; return !s ? 'arriving' : s.m === 2 ? `Amphi ${EXAMS[s.e || 0].amphi}, ${EXAMS[s.e || 0].name}` : s.z ? 'paused' : s.m === 1 ? s.w || 'in the menu' : s.y ? 'playing football' : s.u ? 'in the Cup' : s.r ? 'riding along' : s.c ? 'driving' : s.f ? 'flying' : `${Math.round(Math.hypot((s.p?.[0] ?? 0) - this.w.p.x, (s.p?.[2] ?? 0) - this.w.p.z))} m`; }
  dots(): { x: number; z: number; c: string; n: string }[] { return [...this.v].filter(([, v]) => v.tag.visible).map(([id, v]) => ({ x: v.x, z: v.z, c: net.hue(id), n: net.mates.get(id)?.name || '' })); }
}
