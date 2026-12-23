import { audio } from './audio';
import { input, isTouch } from './input';
export const $ = (s: string) => document.querySelector(s) as HTMLElement;
export const key = (c: string) => `<kbd>${input.label(c)}</kbd>`;
const last = new Map<string, string>();
export function html(sel: string, h: string) { if (last.get(sel) === h) return; last.set(sel, h); $(sel).innerHTML = h; }
/** what the same key is called on the phone buttons */
const TOUCH: Record<string, string> = { 'LEFT CLICK': 'Push', E: 'Use', C: 'Camera', X: 'Selfie', F: 'Drive', G: 'Drone' };
let st = 0, ht = 0, bt = 0;
export const ui = {
  sub(who: string, text: string, t = 3.6) { html('#sub', (who ? `<b>${who}:</b> ` : '') + text); clearTimeout(st); st = window.setTimeout(() => html('#sub', ''), t * 1000); },
  help(h: string, t = 7) { if (isTouch) h = h.replace(/<kbd>(.*?)<\/kbd>/g, (_, k: string) => `<kbd>${TOUCH[k] || k}</kbd>`); html('#help', h); $('#help').classList.add('on'); clearTimeout(ht); ht = window.setTimeout(() => $('#help').classList.remove('on'), t * 1000); },
  big(h: string, p = '', bad = false, t = 3.2) { const e = $('#big'); e.innerHTML = `<div><h2>${h}</h2><p>${p}</p></div>`; e.classList.toggle('bad', bad); e.classList.add('on'); clearTimeout(bt); bt = window.setTimeout(() => e.classList.remove('on'), t * 1000); },
  prompt(h: string) { html('#prompt', isTouch ? h.replace(/<kbd>.*?<\/kbd>/g, '').trim() : h); },
  flash(sel: string, t: string, ms = 3500) { const e = $(sel); e.textContent = t; e.classList.add('on'); setTimeout(() => e.classList.remove('on'), ms); },
  clear() { html('#sub', ''); html('#prompt', ''); $('#help').classList.remove('on'); $('#big').classList.remove('on'); },
  busy: false,
  /** modal choice; resolves with the option index, or -1 when the optional time limit (seconds) runs out */
  choose(title: string, body: string, opts: { t: string; r?: string; off?: boolean }[], limit = 0): Promise<number> {
    ui.busy = true; input.unlock(); ui.prompt(''); const p = $('#panel'); p.innerHTML = `<div class="card" role="dialog" aria-label="${title.replace(/<[^>]*>|"/g, '')}"><h2>${title}</h2><p>${body}</p></div>`; p.hidden = false; const c = p.firstElementChild!; if (opts.length > 9) c.classList.add('many');
    return new Promise((res) => {
      const t0 = performance.now(), bar = limit ? document.createElement('div') : null; if (bar) { bar.className = 'lim'; bar.innerHTML = '<i></i>'; c.append(bar); } const iv = limit ? setInterval(() => { const k = (performance.now() - t0) / 1000 / limit; (bar!.firstChild as HTMLElement).style.width = `${Math.max(0, 100 - k * 100)}%`; if (k >= 1) done(-1); }, 80) : 0;
      const done = (i: number) => { if (opts[i]?.off) return; clearInterval(iv); removeEventListener('keydown', k); p.hidden = true; ui.busy = false; audio.init(); audio.ui(); input.end(); input.clear(); input.lock(); res(i); };
      const k = (e: KeyboardEvent) => { const n = /^(Digit|Numpad)([1-9])$/.exec(e.code); if (n && +n[2] <= opts.length) { e.preventDefault(); done(+n[2] - 1); } };
      opts.forEach((o, i) => { const b = document.createElement('button'); b.className = 'opt'; b.disabled = !!o.off; b.innerHTML = `${i < 9 ? `<kbd>${i + 1}</kbd>` : ''}<span>${o.t}</span>${o.r ? `<small>${o.r}</small>` : ''}`; b.onclick = () => done(i); c.append(b); }); addEventListener('keydown', k); (c.querySelector('button:not(:disabled)') as HTMLElement)?.focus({ preventScroll: true });
    });
  },
};
