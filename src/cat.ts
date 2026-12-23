import * as THREE from 'three';
/** a small campus cat. call move(phase, 0..1) every frame to animate it */
export class Cat {
  g = new THREE.Group(); private legs: THREE.Object3D[] = []; private tail = new THREE.Group(); private head = new THREE.Group();
  constructor(color = 0xd98a3a) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9 }), w = new THREE.MeshStandardMaterial({ color: 0xf6f0e2, roughness: 0.9 }), k = new THREE.MeshBasicMaterial({ color: 0x151515 }), add = (p: THREE.Object3D, q: THREE.BufferGeometry, t: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(q, t); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; };
    add(this.g, new THREE.CapsuleGeometry(0.075, 0.22, 6, 12).rotateX(Math.PI / 2), m, 0, 0.2, 0); add(this.g, new THREE.SphereGeometry(0.06, 12, 8), w, 0, 0.18, 0.13); this.head.position.set(0, 0.3, 0.2); this.g.add(this.head);
    add(this.head, new THREE.SphereGeometry(0.08, 14, 10), m, 0, 0, 0); add(this.head, new THREE.SphereGeometry(0.035, 10, 8), w, 0, -0.022, 0.06); for (const s of [-1, 1]) { add(this.head, new THREE.ConeGeometry(0.03, 0.06, 4), m, s * 0.045, 0.082, 0); add(this.head, new THREE.SphereGeometry(0.012, 8, 6), k, s * 0.032, 0.014, 0.072); for (const z of [-0.11, 0.11]) { const l = new THREE.Group(); l.position.set(s * 0.045, 0.17, z); add(l, new THREE.CylinderGeometry(0.02, 0.018, 0.17, 7), z > 0 ? w : m, 0, -0.085, 0); this.legs.push(l); this.g.add(l); } }
    this.tail.position.set(0, 0.24, -0.17); add(this.tail, new THREE.CapsuleGeometry(0.018, 0.24, 4, 8), m, 0, 0.12, 0); this.g.add(this.tail);
  }
  move(ph: number, k: number, t: number) { this.legs.forEach((l, i) => (l.rotation.x = Math.sin(ph + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.7 * k)); this.tail.rotation.set(-0.5 + Math.sin(t * 2.1) * 0.15, 0, Math.sin(t * 2.7) * 0.4); this.head.rotation.y = Math.sin(t * 0.9) * 0.35 * (1 - k); }
  dispose() { this.g.removeFromParent(); this.g.traverse((o) => { const q = o as THREE.Mesh; if (q.isMesh) { q.geometry.dispose(); (q.material as THREE.Material).dispose(); } }); }
}
