export interface Save { name: string; money: number; notes: Record<string, number>; polys: string[]; paper: number; ear: boolean; amina: boolean; coffee: number; data: number; balls: number; respect: number; intro: boolean; /** student card, for the gates */ card: boolean; race: number; caught: number; watch: boolean; ink: number; shots: string[]; food: Record<string, number>; study: number; bot: number; cat: number; leak: number; extra: number; late: number; mous: number; elec: number; drone: boolean; plate: number; disco: number; sheep: number; prout: number; foil: number; bus: number; sup: Record<string, number>; debt: number; drift: number; muscle: number; gym: Record<string, number>; done: Record<string, number>; style: number; escaped: number; quality: number; sens: number; vol: number; /** the Bab Ezzouar Cup: how many won, best time of each track */ cups: number; best: Record<string, number>; /** football: matches, goals, Coupes du Recteur */ fwins: number; fgoals: number; fcups: number }
const def = (): Save => ({ name: '', money: 600, notes: {}, polys: [], paper: 0, ear: false, amina: false, coffee: 0, data: 1, balls: 2, respect: 0, intro: false, card: true, race: 0, caught: 0, watch: false, ink: 0, shots: [], food: {}, study: 0, bot: 0, cat: 0, leak: 0, extra: 0, late: 0, mous: 0, elec: 0, drone: false, plate: 0, disco: 0, sheep: 0, prout: 0, foil: 0, bus: 0, sup: {}, debt: 0, drift: 0, muscle: 0, gym: {}, done: {}, style: 0, escaped: 0, quality: 1, sens: 1, vol: 0.7, cups: 0, best: {}, fwins: 0, fgoals: 0, fcups: 0 });
const K = 'grand-theft-amphi';
/** state shared between the campus and the rooms, not saved. heist: 1 = wanted, 2 = in your bag */
export const live = { heist: 0 };
export let save: Save = def();
try { save = { ...def(), ...JSON.parse(localStorage.getItem(K) || '{}') }; } catch { /* private mode */ }
/** while the trailer plays, nothing is written */
export const hold = { on: false };
export const persist = () => { if (hold.on) return; try { localStorage.setItem(K, JSON.stringify(save)); } catch { /* private mode */ } };
export const hasSave = () => save.intro;
export const reset = () => { const { quality, sens, vol, name } = save; save = { ...def(), name, quality, sens, vol }; persist(); };
