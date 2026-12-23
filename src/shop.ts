import { audio } from './audio';
import { foodMenu, SNACKS, type Food } from './food';
import { persist, save } from './save';
import { ui } from './ui';
import { pick } from './util';

export interface Supply { id: string; icon: string; name: string; price: number; does: string }
/** les affaires scolaires. each one is used up in the next exam (see Chaos.begin), except the notebook, which is never used */
export const SUPPLIES: Supply[] = [
  { id: 'trousse', icon: '👝', name: 'XXL pencil case', price: 180, does: 'a wall on your desk: harder to see you' },
  { id: 'bic', icon: '🖊️', name: '4-colour pen', price: 60, does: 'write answers twice as fast' },
  { id: 'gomme', icon: '🧽', name: 'Hollow eraser', price: 160, does: 'one certain answer inside' },
  { id: 'lunettes', icon: '👓', name: 'Glasses with painted eyes', price: 220, does: 'looking around is noticed half as much' },
  { id: 'blanco', icon: '🧴', name: 'Blanco', price: 350, does: 'trick: erase one warning from the report' },
  { id: 'cahier', icon: '📓', name: 'Notebook, 288 pages', price: 90, does: 'to revise. Nobody has ever opened one' },
];
export const kit = () => SUPPLIES.filter((s) => s.id !== 'cahier' && save.sup[s.id] > 0);
const LOAN = 500, OWED = 600, WHO = 'Ammi Rabah';
/** there is never any change in this shop */
function change() { if (Math.random() > 0.35) return; save.food.gum = (save.food.gum || 0) + 1; persist(); ui.sub(WHO, pick(['I have no change. Take a chewing gum.', 'Ma kach sarf. Here, a chewing gum. We are even.', 'Change? In this economy? Chewing gum.']), 4); }
async function supplies() { for (;;) { const i = await ui.choose('Les affaires scolaires', `"Back to school, all year long." You have ${save.money} DA. Everything here is for your next exam.`, [...SUPPLIES.map((s) => ({ t: `${s.icon} ${s.name}`, r: `${s.price} DA · ${save.sup[s.id] ? 'in your bag' : s.does}`, off: save.sup[s.id] > 0 || save.money < s.price })), { t: 'Back' }]); const s = SUPPLIES[i]; if (!s) return; save.money -= s.price; save.sup[s.id] = 1; audio.cash(); if (s.id === 'cahier') { save.respect += 3; ui.sub(WHO, 'A notebook? You are going to… write in it? My friends, a REAL student!', 4); } else change(); persist(); } }
async function kridi() {
  if (save.debt) { const i = await ui.choose('The kridi notebook', `"You owe me ${save.debt} DA. It is written here. In red. My daughter underlined it."`, [{ t: 'Pay it back', r: `${save.debt} DA`, off: save.money < save.debt }, { t: 'Next week, inchallah' }]); if (i === 0) { save.money -= save.debt; save.debt = 0; persist(); audio.cash(); ui.sub(WHO, 'Allah ybarek! You are the first one this year.', 4); } return; }
  const i = await ui.choose('The kridi notebook', `"Credit is dead. Bad payers killed him. …But you have a good face. ${LOAN} DA now, ${OWED} DA later."`, [{ t: `Take ${LOAN} DA`, r: `you will owe ${OWED} DA` }, { t: 'No thank you' }]); if (i === 0) { save.money += LOAN; save.debt = OWED; persist(); audio.cash(); ui.sub(WHO, 'I know your face, your tram and your mother.', 4); }
}
/** the counter sells everything. resolves with something to eat right now, if any */
export async function counter(start?: 'snacks' | 'school'): Promise<Food | undefined> {
  for (let go = start; ; go = undefined) {
    const i = go === 'snacks' ? 0 : go === 'school' ? 1 : await ui.choose('Superette Les 200', '"Welcome! We have everything. If we don’t have it, you don’t need it."', [{ t: '🍪 Snacks and drinks' }, { t: '✏️ Les affaires scolaires', r: 'useful things for your exam' }, { t: '📕 Kridi', r: save.debt ? `you owe ${save.debt} DA` : 'buy now, cry later' }, { t: 'Leave' }]);
    if (i === 0) { if (save.debt && save.money > save.debt + 400) ui.sub(WHO, `You have money for biscuits but not for the ${save.debt} DA?`, 4); const m = save.money, r = await foodMenu('Snacks and drinks', [], SNACKS); if (save.money < m) change(); if (r.eat || start) return r.eat; } else if (i === 1) { await supplies(); if (start) return; } else if (i === 2) await kridi(); else return;
  }
}
