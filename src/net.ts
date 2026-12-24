import type { DataConnection, Peer } from 'peerjs';
import { persist, save } from './save';

/** Rooms for friends. No server of ours: one browser hosts, the others connect to it (WebRTC, introduced by the free PeerJS service) and it passes messages on.
 *  Everything that arrives is cleaned here, because names and messages end up in innerHTML. */
const V = 3, PRE = 'grand-theft-amphi-', ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', KINDS = ['s', 'c', 'e', 'x', 'a', 'd', 'r', 'g', 'f'], KEY = 'gta-room';
export const MAX = 8, HUES = ['#f2b22c', '#5fc8ff', '#ff7d6b', '#8be0a0', '#d59cff', '#ff9ad1', '#c6e05a', '#f4f4f0'];
/** what a player shares 15 times a second. m: 0 campus, 1 somewhere hidden, 2 exam */
export interface State { m: number; z?: number; w?: string; p?: number[]; q?: number[]; c?: [string, number, number, number]; r?: number; f?: number; e?: number; sd?: number; am?: number; ph?: number; se?: number; g?: number; k?: number; a?: number[]; i?: number[][]; /** the Cup. u: my round, progress, points, time. b: the computer rivals. o: couscous seconds */ u?: number[]; b?: number[][]; o?: number[]; /** who chases me. n: stars, m: agents [id, x, z, yaw, 1 dive 2 down], v: cars [id, x, z, yaw], d: the drone [x, y, z, yaw, sees me] */ h?: { n: number; m: number[][]; v: number[][]; d?: number[] }; /** football. i: which part of the match. from the boss, b: the ball, m: computer players [id, a, b, yaw, what he does], t: the clock */ y?: { i: number; b?: number[]; m?: number[][]; t?: number } }
export interface Mate { id: number; name: string; s: State | null; at: number; buf: { t: number; p: number[] }[]; note: string }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;
export const num = (v: unknown, lo: number, hi: number, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const nums = (v: unknown, n: number, lo: number, hi: number) => (Array.isArray(v) ? v.slice(0, n).map((x) => num(x, lo, hi)) : undefined);
export const cleanName = (s: unknown) => String(s ?? '').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Student';
export const cleanText = (s: unknown) => String(s ?? '').slice(0, 120).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
const rows = (v: unknown, n: number, w: number) => (Array.isArray(v) ? v.slice(0, n).map((k: unknown) => nums(k, w, -9999, 9999) || []).filter((k) => k.length === w) : []);
function cleanState(r: Raw): State | null {
  if (!r || typeof r !== 'object') return null; const c = Array.isArray(r.c) && typeof r.c[0] === 'string' ? ([r.c[0].slice(0, 12), num(r.c[1], 0, 0xffffff) | 0, num(r.c[2], -1, 1), num(r.c[3], -1, 1)] as State['c']) : undefined;
  return { m: num(r.m, 0, 2) | 0, z: r.z ? 1 : 0, w: r.w ? cleanText(r.w).slice(0, 40) : undefined, p: nums(r.p, 4, -9999, 9999), q: nums(r.q, 18, -9, 9), c, r: num(r.r, 0, MAX) | 0, f: r.f ? 1 : 0, e: num(r.e, 0, 3) | 0, sd: num(r.sd, 0, 4294967295), am: r.am ? 1 : 0, ph: num(r.ph, 0, 2) | 0, se: num(r.se, -1, 139, -1) | 0, g: r.g ? 1 : 0, k: num(r.k, 0, 9) | 0, a: nums(r.a, 40, -1, 3), i: Array.isArray(r.i) ? r.i.slice(0, 4).map((k: unknown) => nums(k, 5, -99, 99) || [0, 0, 0, 0, 0]) : undefined, u: nums(r.u, 4, -999, 1e7), b: Array.isArray(r.b) ? r.b.slice(0, 7).map((k: unknown) => nums(k, 9, -9999, 1e7) || []).filter((k: number[]) => k.length === 9) : undefined, o: nums(r.o, 16, 0, 9999), h: r.h && typeof r.h === 'object' ? { n: num(r.h.n, 1, 5, 1) | 0, m: rows(r.h.m, 14, 5), v: rows(r.h.v, 4, 4), d: rows([r.h.d], 1, 5)[0] } : undefined, y: r.y && typeof r.y === 'object' ? { i: num(r.y.i, 0, 999) | 0, b: rows([r.y.b], 1, 8)[0], m: rows(r.y.m, 10, 5), t: num(r.y.t, 0, 999) } : undefined };
}
class Net {
  id = 0; code = ''; host = false; state: 'off' | 'busy' | 'on' = 'off'; error = ''; mates = new Map<number, Mate>();
  /** set by the game */
  snapshot: () => State = () => ({ m: 1 }); changed: () => void = () => {}; toast: (html: string) => void = () => {}; on: Partial<Record<string, (m: Mate, d: Raw) => void>> = {};
  private peer: Peer | null = null; private up: DataConnection | null = null; private links = new Map<number, DataConnection>(); private tick = 0; private run = 0; private tries = 0;
  get live() { return this.state === 'on'; }
  get list() { return [...this.mates.values()].sort((a, b) => a.id - b.id); }
  hue(id: number) { return HUES[(id - 1) % HUES.length]; }
  /** come back to the same room after a page reload */
  resume() { try { const r = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (r?.code) r.host ? void this.create(r.code) : void this.join(r.code, 6); } catch { /* private mode */ } }
  private remember(on: boolean) { try { on ? sessionStorage.setItem(KEY, JSON.stringify({ code: this.code, host: this.host })) : sessionStorage.removeItem(KEY); } catch { /* private mode */ } }
  private fail(why: string) { this.shut(); this.error = why; this.remember(false); this.changed(); }
  private shut() { this.run++; clearInterval(this.tick); this.peer?.destroy(); this.peer = this.up = null; this.links.clear(); this.mates.clear(); this.state = 'off'; this.id = 0; }
  leave() { if (this.host) this.cast({ k: 'end' }); else this.up?.send({ k: 'bye' }); const me = ++this.run; clearInterval(this.tick); this.state = 'off'; this.mates.clear(); this.remember(false); this.error = ''; setTimeout(() => { if (me === this.run) this.shut(); }, 300); this.changed(); }
  private async open(id?: string) { this.shut(); this.error = ''; this.state = 'busy'; this.changed(); const run = this.run; try { const { Peer } = await import('peerjs'); if (run !== this.run) return null; this.peer = id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 }); } catch { if (run === this.run) this.fail('This browser could not start the connection. Check your internet and try again.'); return null; } this.peer.on('disconnected', () => setTimeout(() => { if (run === this.run && this.peer?.disconnected && !this.peer.destroyed) this.peer.reconnect(); }, 3000)); return { peer: this.peer, run }; }
  private ready() { this.state = 'on'; this.tries = 0; this.remember(true); clearInterval(this.tick); this.tick = window.setInterval(() => this.beat(), 66); this.changed(); }
  // ---------- host ----------
  async create(code = '') {
    code = code || Array.from(crypto.getRandomValues(new Uint8Array(5)), (n) => ABC[n % ABC.length]).join(''); const o = await this.open(PRE + code); if (!o) return; const { peer, run } = o; this.host = true; this.code = code; const gone = () => run !== this.run;
    peer.on('open', () => { if (gone() || this.live) return; this.id = 1; this.ready(); });
    peer.on('error', (e) => { if (gone()) return; if (e.type === 'unavailable-id' && this.tries++ < 8) { setTimeout(() => { if (!gone()) void this.create(code); }, 3000); return; } if (!this.live) this.fail('The connection service did not answer. Check your internet and try again.'); });
    peer.on('connection', (c) => {
      let id = 0, n = 0, t0 = 0; const drop = () => { if (!id || this.links.get(id) !== c) return; const m = this.mates.get(id); this.links.delete(id); this.mates.delete(id); this.cast({ k: 'out', id }); if (m) this.left(m); };
      c.on('data', (d: Raw) => {
        if (gone() || !d || typeof d !== 'object') return; const now = performance.now(); if (now - t0 > 1000) { t0 = now; n = 0; } if (++n > 80) return;
        if (!id) { if (d.k !== 'hi') return; const why = d.v !== V ? 'Your friend has another version of the game. Refresh both pages.' : this.mates.size >= MAX - 1 ? `This room is full (${MAX} players).` : ''; if (why) { c.send({ k: 'no', why }); setTimeout(() => c.close(), 500); return; } for (id = 2; this.mates.has(id); id++); const name = cleanName(d.name); c.send({ k: 'yo', id, list: [{ id: 1, name: save.name }, ...this.list.map((m) => ({ id: m.id, name: m.name }))] }); this.cast({ k: 'in', id, name }); this.links.set(id, c); this.add(id, name, true); return; }
        if (d.k === 'bye') { drop(); c.close(); return; } if (!KINDS.includes(d.k)) return; d.f = id; this.take(d); for (const [i, l] of this.links) if (i !== id && l.open) l.send(d);
      }); c.on('close', drop); c.on('error', drop);
    });
  }
  private cast(d: Raw) { for (const l of this.links.values()) if (l.open) l.send(d); }
  // ---------- guest ----------
  async join(code: string, tries = 0) {
    code = cleanCode(code); if (code.length < 5) { this.error = 'The code has 5 letters or numbers.'; this.changed(); return; } const o = await this.open(); if (!o) return; const { peer, run } = o; this.host = false; this.code = code; const gone = () => run !== this.run;
    const again = (why: string) => { if (gone()) return; if (tries > 0) { this.shut(); this.state = 'busy'; this.changed(); const r = this.run; setTimeout(() => { if (r === this.run) void this.join(code, tries - 1); }, 4000); } else this.fail(why); };
    const slow = setTimeout(() => { if (!this.live) again('Found the room, but your two networks refuse to connect. Try another Wi-Fi, or a phone hotspot.'); }, 18000);
    peer.on('error', (e) => { if (gone() || this.live) return; clearTimeout(slow); again(e.type === 'peer-unavailable' ? 'No room with this code. Check the letters, and that your friend still has the game open.' : 'The connection service did not answer. Check your internet and try again.'); });
    peer.on('open', () => {
      if (gone() || this.up) return; const c = (this.up = peer.connect(PRE + code, { reliable: true })); c.on('open', () => c.send({ k: 'hi', v: V, name: save.name }));
      c.on('data', (d: Raw) => {
        if (gone() || !d || typeof d !== 'object') return; if (d.k === 'no') { clearTimeout(slow); this.fail(cleanText(d.why)); return; }
        if (d.k === 'yo') { clearTimeout(slow); this.id = num(d.id, 2, MAX, 2) | 0; for (const m of Array.isArray(d.list) ? d.list.slice(0, MAX) : []) this.add(num(m?.id, 1, MAX, 1) | 0, cleanName(m?.name), false); this.ready(); this.toast(`You joined <b>${this.list.map((m) => m.name).join(', ')}</b>`); return; }
        if (d.k === 'in') this.add(num(d.id, 1, MAX) | 0, cleanName(d.name), true); else if (d.k === 'out') { const m = this.mates.get(d.id); if (m) { this.mates.delete(d.id); this.left(m); } } else if (d.k === 'end') this.fail('Your friend closed the room.'); else if (KINDS.includes(d.k)) this.take(d);
      });
      c.on('close', () => { clearTimeout(slow); if (this.live) this.toast('Connection lost. Trying again…'); tries = Math.max(tries, 5); again('The connection with the room was lost.'); });
    });
  }
  // ---------- both ----------
  private add(id: number, name: string, say: boolean) { this.mates.set(id, { id, name, s: null, at: performance.now(), buf: [], note: '' }); if (say) this.toast(`<b style="color:${this.hue(id)}">${name}</b> joined`); this.changed(); }
  private left(m: Mate) { this.toast(`<b style="color:${this.hue(m.id)}">${m.name}</b> left`); this.changed(); }
  private take(d: Raw) { const m = this.mates.get(num(d.f, 1, MAX, 1) | 0); if (!m) return; if (d.k === 's') { const s = cleanState(d.s); if (!s) return; m.s = s; m.at = performance.now(); if (s.m === 0 && s.p?.length === 4) { m.buf.push({ t: m.at, p: s.p }); if (m.buf.length > 12) m.buf.shift(); } else m.buf.length = 0; } else this.on[d.k]?.(m, d); }
  send(d: Raw) { if (!this.live) return; if (this.host) { d.f = 1; this.cast(d); } else if (this.up?.open) this.up.send(d); }
  private beat() { if (this.mates.size) this.send({ k: 's', s: this.snapshot() }); const now = performance.now(); if (this.host) for (const [id, c] of this.links) if (now - (this.mates.get(id)?.at ?? now) > 25000) c.close(); }
  rename(n: string) { save.name = cleanName(n); persist(); }
}
export const net = new Net();
addEventListener('pagehide', () => { if (net.live && !net.host) net.send({ k: 'bye' }); });
