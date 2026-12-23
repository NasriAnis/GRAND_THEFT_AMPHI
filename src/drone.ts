import * as THREE from 'three';
import type { Look } from './crowd';
export const ZAKI: Look = { skin: 0xd29a72, hair: 0x15110f, top: 0xe8702a, sleeve: 0xe8702a, pants: 0x23262b, shoe: 0xf0f0ee, style: 'short', glasses: true, scale: 1 };
/** a home-made drone big enough to sit on. the origin is where the rider's feet would stand */
export class RideDrone {
  g = new THREE.Group(); private r: THREE.Object3D[] = [];
  constructor(color = 0x24509b) {
    const m = (c: number, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, ...o }), dark = m(0x222428), metal = m(0xa9b0b5, { metalness: 0.6, roughness: 0.35 }), add = (q: THREE.BufferGeometry, t: THREE.Material, x: number, y: number, z: number, p: THREE.Object3D = this.g) => { const o = new THREE.Mesh(q, t); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; };
    add(new THREE.BoxGeometry(0.62, 0.1, 0.8), m(color), 0, 0.33, 0); add(new THREE.BoxGeometry(0.42, 0.05, 0.42), dark, 0, 0.4, -0.05); add(new THREE.BoxGeometry(0.24, 0.13, 0.4), m(0xf2b22c), 0, 0.21, -0.05); add(new THREE.BoxGeometry(0.2, 0.02, 0.15), m(0x0f7c80), 0, 0.39, 0.31); add(new THREE.BoxGeometry(0.06, 0.03, 0.05), metal, -0.06, 0.41, 0.36);
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { add(new THREE.BoxGeometry(0.95, 0.05, 0.07), dark, x * 0.58, 0.33, z * 0.58).rotation.y = (-x * z * Math.PI) / 4; add(new THREE.CylinderGeometry(0.06, 0.06, 0.13, 12), metal, x * 0.92, 0.38, z * 0.92); add(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshBasicMaterial({ color: z > 0 ? 0x59ff8c : 0xff4030 }), x * 0.92, 0.28, z * 0.92); add(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 6), dark, x * 0.26, 0.14, z * 0.32); const h = new THREE.Group(); h.position.set(x * 0.92, 0.46, z * 0.92); add(new THREE.BoxGeometry(1.05, 0.012, 0.075), dark, 0, 0, 0, h); const d = add(new THREE.CircleGeometry(0.53, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xdfe8ee, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }), 0, 0.005, 0, h); d.castShadow = false; this.r.push(h); this.g.add(h); }
  }
  /** place it, lean into the movement and spin the propellers */
  move(x: number, y: number, z: number, yaw: number, tilt: number, dt: number) { this.g.position.set(x, y, z); this.g.rotation.set(tilt, yaw, 0, 'YXZ'); this.r.forEach((o, i) => (o.rotation.y += dt * (i % 2 ? 31 : -31))); }
}
