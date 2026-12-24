import * as THREE from 'three';
import { seeded } from './util';

type Ctx = CanvasRenderingContext2D;
export function canvasTex(w: number, h: number, draw: (c: Ctx, r: () => number) => void, repeat = true, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d')!, seeded(w * 31 + h * 7));
  const t = new THREE.CanvasTexture(cv);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function speckle(c: Ctx, r: () => number, w: number, h: number, n: number, cols: string[], s = 2) {
  for (let i = 0; i < n; i++) { c.fillStyle = cols[(r() * cols.length) | 0]; c.fillRect(r() * w, r() * h, r() * s + 0.5, r() * s + 0.5); }
}
function stains(c: Ctx, r: () => number, w: number, h: number, n: number, a = 0.06) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, l = h * (0.15 + r() * 0.5), g = c.createLinearGradient(0, 0, 0, l);
    g.addColorStop(0, `rgba(50,44,36,${a})`); g.addColorStop(1, 'rgba(50,44,36,0)');
    c.fillStyle = g; c.fillRect(x, 0, 3 + r() * 14, l);
  }
}

/** turns a drawing of heights (white is high) into bumps that catch the light */
export function bumps(cv: HTMLCanvasElement, k: number) {
  const w = cv.width, h = cv.height, s = cv.getContext('2d')!.getImageData(0, 0, w, h).data, o = document.createElement('canvas'); o.width = w; o.height = h; const c = o.getContext('2d')!, d = c.createImageData(w, h), a = d.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const H = (i: number, j: number) => s[(((j + h) % h) * w + ((i + w) % w)) * 4], dx = ((H(x - 1, y) - H(x + 1, y)) * k) / 255, dy = ((H(x, y + 1) - H(x, y - 1)) * k) / 255, l = 127 / Math.sqrt(dx * dx + dy * dy + 1), i = (y * w + x) * 4; a[i] = 128 + dx * l; a[i + 1] = 128 + dy * l; a[i + 2] = 128 + l; a[i + 3] = 255; }
  c.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(o); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
/** the picture itself used as heights */
export const relief = (t: THREE.Texture, k: number) => { const i = t.image as HTMLCanvasElement, c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d', { willReadFrequently: true })!.drawImage(i, 0, 0); return bumps(c, k); };

/** board-marked raw concrete: 4m tile */
export const concrete = () => canvasTex(512, 512, (c, r) => {
  c.fillStyle = '#c9c3b6'; c.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 32) {
    c.fillStyle = `rgba(${r() < 0.5 ? '255,250,240' : '70,62,50'},${0.03 + r() * 0.07})`; c.fillRect(0, y, 512, 32);
    c.fillStyle = 'rgba(60,54,44,.22)'; c.fillRect(0, y, 512, 1.5);
  }
  for (let i = 0; i < 24; i++) { c.fillStyle = 'rgba(50,45,38,.35)'; c.beginPath(); c.arc(64 + 128 * (i % 4), 48 + 96 * ((i / 4) | 0), 2.6, 0, 7); c.fill(); }
  speckle(c, r, 512, 512, 5000, ['rgba(255,255,255,.12)', 'rgba(50,40,30,.1)']); stains(c, r, 512, 512, 14);
});

interface Facade { map: THREE.Texture; emissive: THREE.Texture; normal: THREE.Texture; surf: THREE.Texture }
/** where glass() also writes its depth and its shine while a facade is being drawn */
let aux: [Ctx, Ctx] | null = null;
function facade(w: number, h: number, draw: (c: Ctx, r: () => number, em: Ctx) => void): Facade {
  const e = document.createElement('canvas'); e.width = w; e.height = h;
  const ec = e.getContext('2d')!; ec.fillStyle = '#000'; ec.fillRect(0, 0, w, h);
  const half = (f: string) => { const v = document.createElement('canvas'); v.width = w / 2; v.height = h / 2; const x = v.getContext('2d', { willReadFrequently: true })!; x.fillStyle = f; x.fillRect(0, 0, w, h); x.scale(0.5, 0.5); return x; }; aux = [half('#c8c8c8'), half('rgb(0,215,0)')];
  const map = canvasTex(w, h, (c, r) => draw(c, r, ec)); const normal = bumps(aux[0].canvas, 2.2), surf = new THREE.CanvasTexture(aux[1].canvas); surf.wrapS = surf.wrapT = THREE.RepeatWrapping; aux = null;
  const emissive = new THREE.CanvasTexture(e); emissive.wrapS = emissive.wrapT = THREE.RepeatWrapping; emissive.colorSpace = THREE.SRGBColorSpace; emissive.anisotropy = 8;
  return { map, emissive, normal, surf };
}
function glass(c: Ctx, r: () => number, x: number, y: number, w: number, h: number) {
  const g = c.createLinearGradient(x, y, x + w * 0.6, y + h);
  const k = r() * 18; g.addColorStop(0, `rgb(${96 + k},${128 + k},${146 + k})`); g.addColorStop(0.5, '#3d5260'); g.addColorStop(1, '#26353f');
  c.fillStyle = g; c.fillRect(x, y, w, h); if (aux) { const [a, b] = aux; a.fillStyle = '#fff'; a.fillRect(x - 7, y - 7, w + 14, h + 14); a.fillStyle = '#505050'; a.fillRect(x, y, w, h); b.fillStyle = 'rgb(0,24,120)'; b.fillRect(x, y, w, h); }
  c.strokeStyle = 'rgba(235,235,228,.8)'; c.lineWidth = 3; c.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3); c.fillStyle = 'rgba(255,255,255,.1)'; c.beginPath(); c.moveTo(x + w * 0.1, y + h); c.lineTo(x + w * 0.55, y); c.lineTo(x + w * 0.8, y); c.lineTo(x + w * 0.35, y + h); c.fill();
  if (r() < 0.35) { c.fillStyle = 'rgba(225,215,190,.45)'; c.fillRect(x, y, w, h * (0.2 + r() * 0.5)); }
}
/** Faculty block: ribbon windows behind vertical concrete fins. Tile 12m x 3.5m */
export const facFacade = () => facade(1024, 300, (c, r, em) => {
  c.fillStyle = '#e4dfd2'; c.fillRect(0, 0, 1024, 300); speckle(c, r, 1024, 300, 3000, ['rgba(255,255,255,.14)', 'rgba(70,60,40,.08)']);
  c.fillStyle = '#5a564e'; c.fillRect(0, 60, 1024, 168);
  for (let i = 0; i < 16; i++) {
    glass(c, r, i * 64 + 4, 66, 56, 158);
    c.fillStyle = '#d9d9d4'; c.fillRect(i * 64 + 31, 66, 2, 158);
    if (r() < 0.5) { em.fillStyle = r() < 0.7 ? '#ffd890' : '#cfe4ff'; em.fillRect(i * 64 + 4, 66, 56, 158); }
  }
  c.fillStyle = 'rgba(20,18,14,.4)'; c.fillRect(0, 60, 1024, 16);
  for (let i = 0; i < 8; i++) { c.fillStyle = 'rgba(40,36,28,.45)'; c.fillRect(i * 128 + 12, 52, 7, 184); c.fillStyle = '#efeade'; c.fillRect(i * 128 - 4, 48, 16, 192); em.fillStyle = '#000'; em.fillRect(i * 128 - 4, 48, 16, 192); }
  c.fillStyle = 'rgba(60,52,40,.25)'; c.fillRect(0, 238, 1024, 3); stains(c, r, 1024, 300, 20, 0.05);
});
/** Cité apartments. Tile 8m x 3.1m */
export const resFacade = () => facade(1024, 400, (c, r, em) => {
  c.fillStyle = '#e8dcc4'; c.fillRect(0, 0, 1024, 400); speckle(c, r, 1024, 400, 4000, ['rgba(255,255,255,.12)', 'rgba(80,60,30,.09)']);
  const win = (x: number, w: number, y = 110, h = 170) => {
    c.fillStyle = '#f6f0e2'; c.fillRect(x - 8, y - 8, w + 16, h + 18); glass(c, r, x, y, w, h);
    c.fillStyle = '#8a6a4a'; if (r() < 0.6) { c.fillRect(x, y, w, h * (0.25 + r() * 0.6)); c.fillStyle = 'rgba(0,0,0,.12)'; for (let k = 0; k < 12; k++) c.fillRect(x, y + k * 12, w, 2); }
    else if (r() < 0.8) { em.fillStyle = r() < 0.7 ? '#ffcf80' : '#e8f0ff'; em.fillRect(x, y, w, h); }
    c.strokeStyle = 'rgba(30,30,30,.55)'; c.lineWidth = 3; for (let k = 1; k < 5; k++) { c.beginPath(); c.moveTo(x + (w * k) / 5, y); c.lineTo(x + (w * k) / 5, y + h); c.stroke(); }
  };
  win(70, 120); win(320, 120);
  c.fillStyle = '#4a4034'; c.fillRect(560, 60, 400, 290); glass(c, r, 600, 80, 140, 260); em.fillStyle = '#ffbe6a'; em.fillRect(600, 80, 140, 180);
  c.fillStyle = '#d8c8a8'; c.fillRect(548, 240, 424, 120); c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(548, 354, 424, 8);
  em.fillStyle = '#000'; em.fillRect(548, 240, 424, 120);
  const cl = ['#c2453b', '#3b6ec2', '#e8e4da', '#d9a53a', '#4b8a5a', '#7a4f8f']; // laundry
  for (let x = 575; x < 940; x += 38) { c.fillStyle = cl[(r() * 6) | 0]; c.fillRect(x, 222, 28, 40 + r() * 36); }
  c.fillStyle = '#ddd'; c.beginPath(); c.ellipse(905, 150, 34, 38, 0.3, 0, 7); c.fill(); c.strokeStyle = '#888'; c.stroke(); // satellite dish
  c.fillStyle = 'rgba(80,60,40,.28)'; c.fillRect(0, 392, 1024, 4); stains(c, r, 1024, 400, 16, 0.07);
});
/** corrugated warehouse. Tile 6m x 4.5m */
export const indFacade = () => facade(512, 384, (c, r) => {
  for (let x = 0; x < 512; x += 16) { const g = c.createLinearGradient(x, 0, x + 16, 0); g.addColorStop(0, '#8fa0ab'); g.addColorStop(0.5, '#c5d0d6'); g.addColorStop(1, '#8b9aa4'); c.fillStyle = g; c.fillRect(x, 0, 16, 384); }
  if (aux) for (let x = 0; x < 512; x += 16) { aux[0].fillStyle = '#606060'; aux[0].fillRect(x, 0, 7, 384); } c.fillStyle = 'rgba(40,60,90,.35)'; c.fillRect(0, 60, 512, 50); stains(c, r, 512, 384, 24, 0.12);
});
/** Library: glass between big white blades. Tile 6m x 3.7m */
export const libFacade = () => facade(512, 316, (c, r, em) => {
  c.fillStyle = '#efebe1'; c.fillRect(0, 0, 512, 316);
  for (let i = 0; i < 4; i++) { glass(c, r, i * 128 + 26, 30, 94, 256); c.fillStyle = '#e8e4d8'; c.fillRect(i * 128 + 26, 150, 94, 6); c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(i * 128 + 26, 30, 14, 256); em.fillStyle = '#ffe0a0'; em.fillRect(i * 128 + 40, 30, 80, 256); }
  stains(c, r, 512, 316, 8, 0.05);
});
export const asphalt = () => canvasTex(512, 512, (c, r) => {
  c.fillStyle = '#56565a'; c.fillRect(0, 0, 512, 512); speckle(c, r, 512, 512, 16000, ['rgba(255,255,255,.07)', 'rgba(0,0,0,.14)', 'rgba(190,180,160,.08)'], 3);
  c.strokeStyle = 'rgba(20,20,22,.35)'; for (let i = 0; i < 7; i++) { c.lineWidth = 1 + r() * 2; c.beginPath(); let x = r() * 512, y = r() * 512; c.moveTo(x, y); for (let k = 0; k < 9; k++) { x += (r() - 0.5) * 80; y += (r() - 0.5) * 80; c.lineTo(x, y); } c.stroke(); }
});
/** v along the road (12m), u across */
export const roadMarked = () => canvasTex(256, 512, (c, r) => {
  c.fillStyle = '#505055'; c.fillRect(0, 0, 256, 512); speckle(c, r, 256, 512, 9000, ['rgba(255,255,255,.06)', 'rgba(0,0,0,.14)'], 3);
  c.fillStyle = 'rgba(30,30,32,.25)'; c.fillRect(40, 0, 26, 512); c.fillRect(190, 0, 26, 512);
  c.fillStyle = 'rgba(238,234,220,.85)'; c.fillRect(125, 0, 6, 230); c.fillRect(8, 0, 5, 512); c.fillRect(243, 0, 5, 512);
});
export const parkingTex = () => canvasTex(512, 512, (c, r) => {
  c.fillStyle = '#5d5d61'; c.fillRect(0, 0, 512, 512); speckle(c, r, 512, 512, 12000, ['rgba(255,255,255,.07)', 'rgba(0,0,0,.13)'], 3);
});
export const paving = () => canvasTex(512, 512, (c, r) => {
  c.fillStyle = '#b3a88f'; c.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) { const k = 172 + r() * 26; c.fillStyle = `rgb(${k + 10},${k},${k - 22})`; c.fillRect(x * 128 + (y % 2) * 64 + 1.5, y * 64 + 1.5, 125, 61); if (y % 2 && x === 3) c.fillRect(1.5 - 64, y * 64 + 1.5, 125, 61); }
  speckle(c, r, 512, 512, 5000, ['rgba(255,255,255,.1)', 'rgba(60,45,20,.1)']);
});
export const grass = () => canvasTex(1024, 1024, (c, r) => {
  c.fillStyle = '#7f8b49'; c.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 70; i++) { const x = r() * 1024, y = r() * 1024, s = 60 + r() * 150; for (const [ox, oy] of [[0, 0], [1024, 0], [0, 1024], [-1024, 0], [0, -1024]]) { const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, s); const col = r() < 0.5 ? '170,150,92' : '88,118,56'; g.addColorStop(0, `rgba(${col},.33)`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.fillRect(0, 0, 1024, 1024); } }
  for (let i = 0; i < 26000; i++) { c.fillStyle = ['rgba(70,96,40,.35)', 'rgba(158,164,86,.35)', 'rgba(112,134,58,.4)', 'rgba(188,170,108,.25)'][(r() * 4) | 0]; c.fillRect(r() * 1024, r() * 1024, 1.6, 3 + r() * 6); }
});
/** ground floor of the white buildings: glass, frames, people's notices. Tile 6m x 3.4m */
export const storeFront = () => facade(768, 432, (c, r, em) => {
  c.fillStyle = '#4a4d4f'; c.fillRect(0, 0, 768, 432); for (let i = 0; i < 6; i++) { glass(c, r, i * 128 + 6, 26, 116, 84); glass(c, r, i * 128 + 6, 122, 116, 250); if (r() < 0.7) { em.fillStyle = r() < 0.8 ? '#ffdfa4' : '#dbe9ff'; em.globalAlpha = 0.55 + r() * 0.4; em.fillRect(i * 128 + 8, 28, 112, 342); em.globalAlpha = 1; em.fillStyle = '#000'; em.fillRect(i * 128, 110, 128, 12); } if (r() < 0.5) for (let k = 0; k < 3; k++) { c.fillStyle = ['#f4efdf', '#f2c94c', '#e07a5f', '#9fd3e6'][(r() * 4) | 0]; c.fillRect(i * 128 + 16 + r() * 70, 160 + r() * 90, 24, 32); } }
  c.fillStyle = '#8d8778'; c.fillRect(0, 384, 768, 48); stains(c, r, 768, 432, 6, 0.08);
});
/** four squares: a bunch of leaves, pine needles, a palm leaf, bark. Light grey-green, the tree adds its own colour */
export function foliage() {
  const N = 1024, h = N / 2, cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d', { willReadFrequently: true })!, r = seeded(77), tone = (k: number, a = 1) => { const v = 120 + k * 135; return `rgba(${v * 0.93},${v},${v * 0.72},${a})`; };
  const clip = (x: number, y: number, f: () => void) => { c.save(); c.beginPath(); c.rect(x + 3, y + 3, h - 6, h - 6); c.clip(); c.translate(x + h / 2, y + h / 2); f(); c.restore(); };
  clip(0, 0, () => { c.strokeStyle = '#6d5a3c'; c.lineWidth = 5; for (let i = 0; i < 9; i++) { const a = r() * 6.28; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 190, Math.sin(a) * 190); c.stroke(); } for (let i = 0; i < 230; i++) { const k = i / 230, a = r() * 6.28, d = Math.sqrt(r()) * 215, l = 24 + r() * 16; c.save(); c.translate(Math.cos(a) * d, Math.sin(a) * d); c.rotate(a + (r() - 0.5) * 2); c.fillStyle = tone(k * 0.6 + r() * 0.4); c.beginPath(); c.moveTo(-l, 0); c.quadraticCurveTo(0, -l * 0.62, l, 0); c.quadraticCurveTo(0, l * 0.62, -l, 0); c.fill(); c.strokeStyle = tone(1, 0.5); c.lineWidth = 1.6; c.beginPath(); c.moveTo(-l, 0); c.lineTo(l, 0); c.stroke(); c.restore(); } });
  clip(h, 0, () => { for (let i = 0; i < 46; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 165, x = Math.cos(a) * d, y = Math.sin(a) * d, k = i / 46; for (let j = 0; j < 34; j++) { const b = r() * 6.28, l = 38 + r() * 34; c.strokeStyle = tone(k * 0.6 + r() * 0.4); c.lineWidth = 3.4; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); c.stroke(); } } });
  clip(0, h, () => { c.strokeStyle = tone(0.55); c.lineWidth = 11; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(0, -h / 2 + 20); c.stroke(); for (let i = 0; i < 46; i++) { const t = i / 46, y = h / 2 - 26 - t * (h - 56), l = 235 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.8)) + 8; for (const s of [-1, 1]) { c.strokeStyle = tone(0.25 + r() * 0.7); c.lineWidth = 8.5 - t * 3; c.beginPath(); c.moveTo(0, y); c.quadraticCurveTo(s * l * 0.5, y - l * 0.24, s * l, y - l * 0.16 + r() * 9); c.stroke(); } } });
  c.fillStyle = '#b9ab98'; c.fillRect(h, h, h, h); for (let i = 0; i < 900; i++) { c.fillStyle = r() < 0.6 ? `rgba(60,44,30,${0.12 + r() * 0.3})` : `rgba(240,225,205,${0.08 + r() * 0.16})`; c.fillRect(h + r() * h, h + r() * h, 3 + r() * 8, 18 + r() * 70); }
  // see-through pixels keep the colour of leaves, or every leaf gets a black outline
  const im = c.getImageData(0, 0, N, N), d = im.data, o = new Uint8Array(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, j = ((N - 1 - y) * N + x) * 4, a = d[i + 3]; o[j] = a ? d[i] : 172; o[j + 1] = a ? d[i + 1] : 186; o[j + 2] = a ? d[i + 2] : 134; o[j + 3] = a; }
  const t = new THREE.DataTexture(o, N, N); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/** polished stone floor of the rooms: 4 tiles of 60 cm. [colour, shine] */
export function terrazzo(warm = false): [THREE.Texture, THREE.Texture] {
  const g = document.createElement('canvas'); g.width = g.height = 512; const q = g.getContext('2d')!; const t = canvasTex(1024, 1024, (c, r) => {
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { const v = (warm ? 186 : 196) + r() * 12; c.fillStyle = warm ? `rgb(${v + 10},${v - 6},${v - 34})` : `rgb(${v + 4},${v},${v - 10})`; c.fillRect(x * 512, y * 512, 512, 512); q.fillStyle = `rgb(0,${62 + r() * 26},0)`; q.fillRect(x * 256, y * 256, 256, 256); }
    for (let i = 0; i < 5200; i++) { const s = 1.5 + r() * 7; c.fillStyle = ['rgba(255,252,244,.55)', 'rgba(92,84,74,.4)', 'rgba(168,120,84,.4)', 'rgba(70,78,82,.35)', 'rgba(214,200,176,.6)'][(r() * 5) | 0]; c.beginPath(); c.ellipse(r() * 1024, r() * 1024, s, s * (0.4 + r() * 0.6), r() * 3, 0, 7); c.fill(); }
    c.fillStyle = 'rgba(96,88,76,.75)'; q.fillStyle = 'rgb(0,190,0)'; for (const p of [0, 512]) { c.fillRect(p, 0, 4, 1024); c.fillRect(0, p, 1024, 4); q.fillRect(p / 2, 0, 2, 512); q.fillRect(0, p / 2, 512, 2); }
    for (let i = 0; i < 26; i++) { q.strokeStyle = `rgba(0,${120 + r() * 60},0,.25)`; q.lineWidth = 2 + r() * 10; q.beginPath(); q.arc(r() * 512, r() * 512, 30 + r() * 120, r() * 6, r() * 6 + 1.4); q.stroke(); }
  }); const s = new THREE.CanvasTexture(g); s.wrapS = s.wrapT = THREE.RepeatWrapping; s.anisotropy = 4; return [t, s];
}
/** hung ceiling: tiles with little holes in a metal grid. 1.2 m */
export const ceiling = () => canvasTex(512, 512, (c, r) => { c.fillStyle = '#e9e5da'; c.fillRect(0, 0, 512, 512); for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(90,82,70,${0.12 + r() * 0.25})`; c.fillRect(r() * 512, r() * 512, 1.5 + r() * 2.5, 1.5 + r() * 2.5); } for (const p of [0, 256]) { c.fillStyle = 'rgba(70,64,54,.5)'; c.fillRect(p, 0, 10, 512); c.fillRect(0, p, 512, 10); c.fillStyle = '#fbf9f2'; c.fillRect(p, 0, 7, 512); c.fillRect(0, p, 512, 7); } if (r() < 1) { const g = c.createRadialGradient(390, 120, 10, 390, 120, 74); g.addColorStop(0, 'rgba(150,110,50,.16)'); g.addColorStop(0.9, 'rgba(150,110,50,.1)'); g.addColorStop(1, 'rgba(150,110,50,0)'); c.fillStyle = g; c.fillRect(300, 30, 180, 180); } });
/** painted wall with roller marks and a few scars */
export const plaster = () => canvasTex(512, 512, (c, r) => { c.fillStyle = '#f4f2ec'; c.fillRect(0, 0, 512, 512); speckle(c, r, 512, 512, 9000, ['rgba(255,255,255,.5)', 'rgba(120,110,95,.07)'], 3); for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(110,98,80,${0.015 + r() * 0.03})`; c.beginPath(); c.ellipse(r() * 512, r() * 512, 20 + r() * 80, 10 + r() * 40, r() * 3, 0, 7); c.fill(); } for (let i = 0; i < 9; i++) { c.strokeStyle = 'rgba(80,70,55,.16)'; c.lineWidth = 1; c.beginPath(); const x = r() * 512, y = r() * 512; c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 70, y + (r() - 0.5) * 24); c.stroke(); } });
/** face centred at u=.25 of a sphere map */
export const face = () => canvasTex(512, 256, (c) => {
  c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 256);
  c.fillStyle = 'rgba(200,90,70,.16)'; for (const x of [98, 158]) { c.beginPath(); c.arc(x, 146, 11, 0, 7); c.fill(); }
  for (const x of [109, 147]) {
    c.fillStyle = '#fff'; c.beginPath(); c.ellipse(x, 123, 9, 6.5, 0, 0, 7); c.fill(); c.strokeStyle = 'rgba(40,22,14,.7)'; c.lineWidth = 2; c.beginPath(); c.ellipse(x, 123, 9, 6.5, 0, Math.PI, 0); c.stroke();
    c.fillStyle = '#2a180f'; c.beginPath(); c.arc(x, 123, 5, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillRect(x + 1, 119, 2.4, 2.4);
    c.strokeStyle = '#2b1a12'; c.lineWidth = 4; c.beginPath(); c.moveTo(x - 10, 110); c.quadraticCurveTo(x, 104, x + 10, 110); c.stroke();
  }
  c.strokeStyle = 'rgba(110,55,35,.5)'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(126, 126); c.quadraticCurveTo(120, 144, 129, 144); c.stroke();
  c.strokeStyle = 'rgba(130,45,40,.85)'; c.lineWidth = 3.5; c.beginPath(); c.moveTo(116, 160); c.quadraticCurveTo(128, 167, 140, 160); c.stroke();
}, false);
const once = <X>(f: () => X) => { let v: X | undefined; return () => (v ??= f()); };
const folds = (c: Ctx, r: () => number, w: number, h: number, n: number) => { for (let i = 0; i < n; i++) { const x = r() * w, y = r() * h, l = 20 + r() * 60; c.strokeStyle = r() < 0.6 ? `rgba(0,0,0,${0.05 + r() * 0.1})` : `rgba(255,255,255,${0.15 + r() * 0.2})`; c.lineWidth = 2 + r() * 6; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + l * 0.5, y + (r() - 0.5) * 26, x + l, y + (r() - 0.3) * 30); c.stroke(); } };
/** creases for sleeves and trousers, tinted by the clothes */
export const cloth = once(() => canvasTex(128, 256, (c, r) => { c.fillStyle = '#eeeeee'; c.fillRect(0, 0, 128, 256); folds(c, r, 128, 256, 34); c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(0, 0, 128, 7); c.fillRect(63, 0, 2, 256); }));
/** a shirt: buttons, collar, pocket and creases. the front is drawn a quarter of the way across, the body starts there */
export const shirt = once(() => { const t = canvasTex(512, 256, (c, r) => { c.fillStyle = '#eeeeee'; c.fillRect(0, 0, 512, 256); folds(c, r, 512, 256, 60); c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(0, 246, 512, 10); c.fillRect(126, 30, 2, 226); c.fillRect(118, 30, 1.5, 226); for (let i = 0; i < 6; i++) { c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.arc(122.5, 62 + i * 32, 3, 0, 7); c.fill(); } c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 2.5; c.strokeRect(146, 96, 34, 36); c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.moveTo(92, 0); c.lineTo(122, 46); c.lineTo(152, 0); c.fill(); }); t.offset.x = 0.239; return t; });
export const wood = () => canvasTex(512, 256, (c, r) => {
  c.fillStyle = '#a87a4a'; c.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 260; i++) { c.strokeStyle = `rgba(${r() < 0.5 ? '70,42,18' : '214,168,110'},${0.06 + r() * 0.12})`; c.lineWidth = 0.6 + r() * 2; const y = r() * 256; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(170, y + r() * 14 - 7, 340, y + r() * 14 - 7, 512, y); c.stroke(); }
});
/** student-carved desk top */
export const deskTop = () => canvasTex(1024, 256, (c, r) => {
  c.drawImage(wood().image as HTMLCanvasElement, 0, 0, 1024, 256);
  const g = ['L2 ACAD', 'USMA ♥', 'MCA 1921', 'Σ 1/n² = π²/6', 'Rattrapage 4 life', '3iche tranquille', 'CRB', 'Q3 = B ???', 'one two three viva', 'Yasmine + ?', '10/20 svp', 'f(x)=0', 'RSD21'];
  c.fillStyle = 'rgba(38,24,60,.75)';
  for (let i = 0; i < 13; i++) { c.save(); c.translate(30 + r() * 900, 30 + r() * 210); c.rotate((r() - 0.5) * 0.7); c.font = `${13 + r() * 12}px cursive`; c.fillText(g[i], 0, 0); c.restore(); }
});
