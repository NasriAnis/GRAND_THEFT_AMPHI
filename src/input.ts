/** Physical key codes, so AZERTY and QWERTY both work. Touch controls feed the same codes. */
export const isTouch = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
class Input {
  private d = new Set<string>(); private p = new Set<string>(); private u = new Set<string>(); mx = 0; my = 0; wheel = 0; joy = { x: 0, y: 0 }; sens = 1; private lay = new Map<string, string>(); el!: HTMLElement; wantLock = false; onUnlock = () => {};
  init(el: HTMLElement) {
    this.el = el; const block = ['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
    addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (block.includes(e.code)) e.preventDefault(); if (!e.repeat) this.press(e.code); });
    addEventListener('keyup', (e) => this.release(e.code)); addEventListener('blur', () => this.clear());
    el.addEventListener('mousedown', (e) => { if (isTouch) return; if (this.wantLock && !this.locked) { this.lock(); return; } this.press('Mouse' + e.button); }); addEventListener('mouseup', (e) => this.release('Mouse' + e.button)); el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => { if (this.locked) { this.mx += Math.max(-150, Math.min(150, e.movementX)); this.my += Math.max(-150, Math.min(150, e.movementY)); } }); addEventListener('wheel', (e) => (this.wheel += Math.sign(e.deltaY)), { passive: true });
    document.addEventListener('pointerlockchange', () => { if (!this.locked && this.wantLock) { this.clear(); this.onUnlock(); } });
    (navigator as unknown as { keyboard?: { getLayoutMap(): Promise<Map<string, string>> } }).keyboard?.getLayoutMap().then((m) => { this.lay = m; }).catch(() => {});
    if (isTouch) this.touch(el);
  }
  get locked() { return document.pointerLockElement === this.el; }
  lock() { this.wantLock = true; if (!isTouch && !this.locked) { try { const r = this.el.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => {}); } catch { /* browser refused; click again */ } } }
  unlock() { this.wantLock = false; this.clear(); if (this.locked) document.exitPointerLock(); }
  press(c: string) { this.d.add(c); this.p.add(c); } release(c: string) { this.d.delete(c); this.u.add(c); } clear() { this.d.clear(); this.joy.x = this.joy.y = 0; }
  down(...c: string[]) { return c.some((k) => this.d.has(k)); } hit(...c: string[]) { return c.some((k) => this.p.has(k)); }
  end() { this.p.clear(); this.u.clear(); this.mx = this.my = this.wheel = 0; }
  axis(): [number, number] { let x = (this.down('KeyD', 'ArrowRight') ? 1 : 0) - (this.down('KeyA', 'ArrowLeft') ? 1 : 0), y = (this.down('KeyW', 'ArrowUp') ? 1 : 0) - (this.down('KeyS', 'ArrowDown') ? 1 : 0); if (this.joy.x || this.joy.y) { x = this.joy.x; y = -this.joy.y; } const l = Math.hypot(x, y); return l > 1 ? [x / l, y / l] : [x, y]; }
  label(c: string) { const n: Record<string, string> = { Mouse0: 'LEFT CLICK', Mouse2: 'RIGHT CLICK', Space: 'SPACE', ShiftLeft: 'SHIFT', Enter: 'ENTER', Tab: 'TAB', Escape: 'ESC', Backspace: 'BACKSPACE' }; return n[c] || this.lay.get(c)?.toUpperCase() || c.replace(/^(Key|Digit)/, ''); }
  // ---- touch ----
  private touch(el: HTMLElement) {
    const st = document.getElementById('stick')!, nub = st.firstElementChild as HTMLElement; let jid = -1, lid = -1, lx = 0, ly = 0, jx = 0, jy = 0;
    el.addEventListener('touchstart', (e) => { e.preventDefault(); for (const t of e.changedTouches) { if (t.clientX < innerWidth * 0.42 && jid < 0) { jid = t.identifier; jx = t.clientX; jy = t.clientY; st.style.cssText = `display:block;left:${jx - 60}px;top:${jy - 60}px`; } else if (lid < 0) { lid = t.identifier; lx = t.clientX; ly = t.clientY; } } }, { passive: false });
    el.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) { if (t.identifier === jid) { let x = (t.clientX - jx) / 50, y = (t.clientY - jy) / 50; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.joy.x = Math.abs(x) < 0.12 ? 0 : x; this.joy.y = Math.abs(y) < 0.12 ? 0 : y; nub.style.transform = `translate(${x * 36}px,${y * 36}px)`; } else if (t.identifier === lid) { this.mx += (t.clientX - lx) * 2.2; this.my += (t.clientY - ly) * 2.2; lx = t.clientX; ly = t.clientY; } } }, { passive: false });
    const end = (e: TouchEvent) => { for (const t of e.changedTouches) { if (t.identifier === jid) { jid = -1; this.joy.x = this.joy.y = 0; nub.style.transform = ''; st.style.display = 'none'; } if (t.identifier === lid) lid = -1; } }; el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
  }
  private sig = '';
  buttons(b: [string, string][]) { if (!isTouch) return; const s = JSON.stringify(b); if (s === this.sig) return; this.sig = s; const h = document.getElementById('tbtns')!; h.innerHTML = ''; for (const [c, l] of b) { const e = document.createElement('button'); e.textContent = l; if (!c) e.style.visibility = 'hidden'; e.addEventListener('touchstart', (v) => { v.preventDefault(); this.press(c); e.classList.add('on'); }, { passive: false }); const up = (v: Event) => { v.preventDefault(); this.release(c); e.classList.remove('on'); }; e.addEventListener('touchend', up); e.addEventListener('touchcancel', up); h.append(e); } }
}
export const input = new Input();
