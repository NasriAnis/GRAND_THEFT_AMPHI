import * as THREE from 'three';
import { audio } from './audio';
import { persist, save } from './save';
import { ui } from './ui';

export interface Food { id: string; name: string; price: number; hp: number; boost: number; icon: string }
export const FOOD: Food[] = [
  { id: 'garantita', name: 'Garantita sandwich, extra harissa', price: 50, hp: 45, boost: 10, icon: '🥪' },
  { id: 'mhadjeb', name: 'Mhadjeb, dangerously hot', price: 80, hp: 70, boost: 20, icon: '🌯' },
  { id: 'pizza', name: 'Pizza carrée', price: 60, hp: 40, boost: 0, icon: '🍕' },
  { id: 'gazouz', name: 'Gazouz (sprint without getting tired)', price: 70, hp: 10, boost: 45, icon: '🥤' },
];
/** sold at the superette only */
export const SNACKS: Food[] = [
  { id: 'chips', name: 'Chips (80% air)', price: 30, hp: 15, boost: 6, icon: '🍟' },
  { id: 'biscuit', name: 'Chocolate biscuits', price: 40, hp: 30, boost: 8, icon: '🍪' },
  { id: 'gaufrette', name: 'Gaufrette from your childhood', price: 25, hp: 20, boost: 5, icon: '🧇' },
  { id: 'lait', name: 'Milk in a bag (good luck opening it)', price: 25, hp: 35, boost: 0, icon: '🥛' },
  { id: 'energy', name: 'Energy drink “ZOMBIE”', price: 150, hp: 5, boost: 90, icon: '⚡' },
  { id: 'gum', name: 'Chewing gum (official currency)', price: 5, hp: 3, boost: 2, icon: '🍬' },
];
const ALL = [...FOOD, ...SNACKS], byId = (id: string) => ALL.find((f) => f.id === id)!;
export const bag = () => ALL.reduce((n, f) => n + (save.food[f.id] || 0), 0);
/** counter menu shared by every buvette and cafeteria. resolves with the food to eat on the spot, if any */
export async function foodMenu(title: string, extra: { t: string; r?: string; off?: boolean }[] = [], list = FOOD): Promise<{ eat?: Food; extra?: number }> {
  for (;;) {
    const i = await ui.choose(title, `What will it be? You have ${save.money} DA.`, [...list.map((f) => ({ t: `${f.icon} ${f.name}`, r: `${f.price} DA${save.food[f.id] ? ` · ${save.food[f.id]} in bag` : ''}`, off: save.money < f.price })), { t: '☕ Café (steady nerves in the exam)', r: `50 DA · have ${save.coffee}`, off: save.coffee >= 3 || save.money < 50 }, ...extra, { t: 'Leave' }]);
    if (i < 0) return {}; if (i < list.length) { const f = list[i]; save.money -= f.price; audio.cash(); persist(); const j = await ui.choose(f.name, 'Eat now or keep it for later?', [{ t: 'Eat it now' }, { t: 'Put it in my bag' }]); if (j === 0) return { eat: f }; save.food[f.id] = (save.food[f.id] || 0) + 1; persist(); }
    else if (i === list.length) { save.money -= 50; save.coffee++; audio.cash(); persist(); } else return i < list.length + 1 + extra.length ? { extra: i - list.length - 1 } : {};
  }
}
/** takes one thing out of the bag */
export function take(id: string): Food | null { if (!(save.food[id] > 0)) return null; save.food[id]--; persist(); return byId(id); }
/** takes the first thing out of the bag */
export function fromBag(): Food | null { const f = ALL.find((k) => save.food[k.id] > 0); return f ? take(f.id) : null; }
export function foodMesh(id: string): THREE.Object3D {
  const g = new THREE.Group(), m = (c: number, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r }), add = (o: THREE.BufferGeometry, c: number, x = 0, y = 0, z = 0, r = 0.8) => { const k = new THREE.Mesh(o, m(c, r)); k.position.set(x, y, z); k.castShadow = true; g.add(k); return k; };
  if (id === 'chips' || id === 'lait' || id === 'gum') { const c = { chips: 0xe0442e, lait: 0xf4f6fa, gum: 0xff7ad9 }[id], s = id === 'gum' ? 0.45 : 1; const o = add(new THREE.SphereGeometry(0.075 * s, 14, 10), c, 0, 0, 0, 0.35); o.scale.set(0.85, 1.15, 0.42); for (const k of [-1, 1]) add(new THREE.BoxGeometry(0.105 * s, 0.018 * s, 0.012), c, 0, k * 0.088 * s, 0, 0.35); const l = add(new THREE.SphereGeometry(0.04 * s, 12, 8), id === 'lait' ? 0x2a6fd4 : 0xf2d22c, 0, 0, 0.018 * s); l.scale.set(1, 0.8, 0.42); }
  else if (id === 'biscuit' || id === 'gaufrette') { const w = id === 'gaufrette'; for (let i = 0; i < 3; i++) add(w ? new THREE.BoxGeometry(0.13, 0.012, 0.05) : new THREE.CylinderGeometry(0.045, 0.045, 0.012, 18), i % 2 ? (w ? 0xf6c9d8 : 0x4a2a18) : 0xd9a35a, 0, i * 0.013); }
  else if (id === 'energy') { add(new THREE.CylinderGeometry(0.027, 0.027, 0.15, 14), 0x16181c, 0, 0, 0, 0.25); add(new THREE.CylinderGeometry(0.028, 0.028, 0.05, 14), 0x7dff3a, 0, 0.01, 0, 0.25); add(new THREE.CylinderGeometry(0.022, 0.027, 0.01, 14), 0xb9bdc2, 0, 0.08, 0, 0.3); }
  else if (id === 'gazouz') { add(new THREE.CylinderGeometry(0.032, 0.032, 0.13, 14), 0xd8362a, 0, 0, 0, 0.3); add(new THREE.CylinderGeometry(0.033, 0.033, 0.035, 14), 0xf4f0e4, 0, 0.01, 0, 0.3); add(new THREE.CylinderGeometry(0.026, 0.032, 0.01, 14), 0xb9bdc2, 0, 0.069, 0, 0.3); }
  else if (id === 'pizza') { add(new THREE.BoxGeometry(0.13, 0.02, 0.1), 0xd9a35a); add(new THREE.BoxGeometry(0.115, 0.012, 0.085), 0xc8412a, 0, 0.014); for (let i = 0; i < 5; i++) add(new THREE.SphereGeometry(0.009, 8, 6), i % 2 ? 0x26261f : 0xf2dc9a, -0.045 + i * 0.022, 0.022, (i % 3) * 0.024 - 0.024); }
  else if (id === 'mhadjeb') { add(new THREE.BoxGeometry(0.11, 0.022, 0.1), 0xe0b574); add(new THREE.BoxGeometry(0.1, 0.016, 0.092), 0xc9502c, 0.004, 0.004, 0.006); add(new THREE.BoxGeometry(0.105, 0.012, 0.095), 0xedc888, 0, 0.017); }
  else { const b = add(new THREE.CapsuleGeometry(0.034, 0.12, 4, 12), 0xd39a4e); b.rotation.z = Math.PI / 2; b.scale.set(1, 1, 0.9); const f = add(new THREE.BoxGeometry(0.15, 0.022, 0.066), 0xf3cf52, 0, 0.012); f.rotation.x = 0.1; add(new THREE.BoxGeometry(0.12, 0.007, 0.05), 0xb32418, 0, 0.026); }
  return g;
}
