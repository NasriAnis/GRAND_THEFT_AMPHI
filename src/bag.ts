import { audio } from './audio';
import { FOOD, SNACKS, take, type Food } from './food';
import { input, isTouch } from './input';
import { save } from './save';
import { SUPPLIES } from './shop';
import { key, ui } from './ui';

interface Open { /** eats something. missing when the player cannot eat right now */ eat?: (f: Food) => void; /** sets the GPS. missing inside a room */ way?: (id: string) => void }
/** icon, name, how many (0: you do not have it), what it does, where to get it */
type Item = [string, string, number | string, string, [string, string]?];
const gear = (): Item[] => [
  ['📱', 'Phone', save.data ? `${save.data} data` : 'no data', save.data ? `${save.data * 3} questions in the next exam` : 'Useless without data. 100 DA a pack', save.data ? undefined : ['walid', 'Walid']],
  ['📄', 'Antisèche', save.paper, 'Always right, but some chapters are missing', ['repro', 'Mourad']], ['✋', 'Ink on your hand', save.ink, 'Two answers. Do not sweat', ['repro', 'Mourad']],
  ['🎧', 'Earpiece', +save.ear, 'Your cousin reads you the answers', ['walid', 'Walid']], ['⌚', 'Smartwatch', +save.watch, 'Removes two wrong answers', ['walid', 'Walid']],
  ['🧻', 'Paper balls', save.balls, 'Throw one to distract the professor', ['repro', 'Mourad']], ['☕', 'Coffee', save.coffee, 'Steady nerves in the exam. Amina wants two', ['buv', 'Buvette']],
];
const extra = (): Item[] => ([
  ...SUPPLIES.map((s): Item => [s.icon, s.name, save.sup[s.id] || 0, s.does]),
  ['🎓', 'Amina', +save.amina, 'She sits next to you in the next exam'], ['🤖', 'CELEC robot', save.bot, 'Rolls around the amphi to distract everybody'], ['🐈', 'Minouche', save.cat, 'A cat, for the exam. She is moving'], ['🥸', 'Moustache', save.mous, 'Walk around the amphi as a professor'], ['🕵️', 'Leaked answers', save.leak, 'Already marked on your next sheet'], ['📢', 'Strike', save.extra && `+${save.extra} s`, 'More time in the next exam'], ['🚗', 'Late professor', save.late, '25 seconds without a professor'], ['🍲', 'Couscous', save.plate, 'Offer it in the exam. Nobody resists'], ['🪩', 'Speaker', save.disco, 'Raï at full volume, in the amphi'], ['🐑', 'Einstein', save.sheep, 'The sheep knows the subject'], ['💨', 'Cushion', save.prout, 'For the professor’s chair'], ['🛸', 'Foil hat', save.foil, 'You worry them less'], ['🚌', 'COUS survivor', save.bus, 'You enter the amphi first'],
] as Item[]).filter((i) => i[2]);
const papers = (): Item[] => ([
  ['🪪', 'Student card', +save.card, 'For the agents at the gates', ['scol', 'Scolarité']], ['📚', 'Polycopiés', `${save.polys.length}/24`, 'Every 4 remove one wrong answer'], ...(save.study ? [['🧠', 'Things you learned', `${save.study}/3`, 'Each one removes a wrong answer'] as Item] : []), ...(save.drone ? [['🚁', 'Drone', 1, isTouch ? 'Tap Drone to fly' : `Press ${key('KeyG')} to fly`] as Item] : []), ...(save.debt ? [['📕', 'Kridi', `${save.debt} DA`, 'You owe this to Ammi Rabah', ['shop', 'Superette']] as Item] : []),
]);
let open = false;
/** everything the player carries. It stops the game while it is open */
export function openBag(o: Open) {
  if (open) return; open = true; ui.busy = true; input.unlock(); ui.prompt(''); audio.paper(); const el = document.createElement('div'); el.id = 'bag'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Your bag');
  const food = [...FOOD, ...SNACKS].filter((f) => save.food[f.id] > 0), tile = ([ic, n, c, d, w]: Item) => `<div class="it${c ? '' : ' no'}"><i>${ic}</i><p><b>${n}</b>${typeof c === 'string' ? `<em>${c}</em>` : c > 1 ? `<em>×${c}</em>` : ''}<small>${d}</small>${(!c || c === 'no data') && w ? (o.way ? `<button data-w="${w[0]}">Get it: ${w[1]} ➜</button>` : `<small>Get it: ${w[1]}</small>`) : ''}</p></div>`, sec = (t: string, h: string) => (h ? `<h3>${t}</h3><div class="its">${h}</div>` : ''), all = (l: Item[]) => l.map(tile).join('');
  el.innerHTML = `<div class="bg"><header><h2>Your bag</h2><b>${save.money} DA</b><button data-x>Close${isTouch ? '' : ` ${key('KeyB')}`}</button></header><section>${sec(`Food${food.length ? (o.eat ? `, ${isTouch ? 'tap' : 'click'} to eat` : ', you cannot eat right now') : ''}`, food.map((f, i) => `<button class="it" data-f="${f.id}"${o.eat ? '' : ' disabled'}><i>${f.icon}</i><p><b>${f.name.split(/ ?[,(]/)[0]}</b><em>×${save.food[f.id]}</em><small>+${f.hp} health${f.boost ? `, ${f.boost} s of free sprint` : ''}</small></p>${isTouch || i > 8 ? '' : `<kbd>${i + 1}</kbd>`}</button>`).join('') || tile(['🍽️', 'No food', 0, 'Eating gives you health and energy', ['buv', 'Buvette']]))}${sec('To cheat', all(gear()))}${sec('For your next exam', all(extra()))}${sec('Papers and the rest', all(papers()))}</section></div>`;
  const close = () => { open = false; removeEventListener('keydown', press); el.remove(); ui.busy = false; input.end(); input.clear(); input.lock(); }, eat = (id: string) => { if (!o.eat) return; const f = take(id); close(); if (f) o.eat(f); };
  const press = (e: KeyboardEvent) => { if (e.code === 'KeyB' || e.code === 'Escape') { e.preventDefault(); close(); return; } const n = /^(Digit|Numpad)([1-9])$/.exec(e.code), f = n && food[+n[2] - 1]; if (f) { e.preventDefault(); eat(f.id); } };
  el.onclick = (e) => { const b = (e.target as HTMLElement).closest('button'); if (!b) { if (e.target === el) close(); return; } if (b.dataset.f) eat(b.dataset.f); else { audio.ui(); close(); if (b.dataset.w) o.way!(b.dataset.w); } };
  document.body.append(el); addEventListener('keydown', press); el.querySelector<HTMLElement>('[data-x]')!.focus({ preventScroll: true });
}
