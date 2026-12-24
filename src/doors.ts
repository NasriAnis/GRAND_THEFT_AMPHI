import * as THREE from 'three';
import { pot } from './flora';
import { gfx } from './gfx';
import { angDiff, clamp, damp, lerp } from './util';

/** One doorway of the campus. x, z is on the wall, nx, nz points outside. hue: what you see inside, see LOOK in the shader */
export interface Way { id: string; n: string; x: number; z: number; nx: number; nz: number; w: number; h: number; hue: number; leaf: number; /** 0 closed, 1 open */ open: number; /** never opens */ dead?: boolean }

/** The corridor behind a door is not built: the shader works out what each ray would hit in a box behind the wall */
const FRAG = `varying vec3 p,c;varying float k;uniform float night,uT;
float h1(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5);}
void main(){vec3 d=normalize(p-c);float am=step(4.5,k)*step(k,5.5),W=am>.5?3.4:k>1.5&&k<4.5?3.:1.9,H=am>.5?5.:3.1,D=am>.5?13.:k>1.5&&k<4.5?7.:12.;
float tz=(-D-p.z)/min(d.z,-1e-4),tx=((d.x>0.?W:-W)-p.x)/(abs(d.x)<1e-4?1e-4:d.x),ty=((d.y>0.?H:0.)-p.y)/(abs(d.y)<1e-4?1e-4:d.y),t=min(tz,min(tx,ty));vec3 q=p+d*t,col;
vec3 low=k<.5?vec3(.16,.33,.27):k<1.5?vec3(.3,.18,.09):k<2.5?vec3(.45,.09,.06):k<3.5?vec3(.03,.12,.4):k<4.5?vec3(.5,.1,.06):vec3(.24,.14,.07),wall=am>.5?vec3(.42,.38,.31):vec3(.72,.68,.58);
float row=abs(fract(q.z/2.6)-.5),pool=pow(1.-row*1.4,2.)*(1.-.35*abs(q.x)/W);vec3 lamp=vec3(1.,.9,.72);
if(t==ty){if(d.y>0.){col=vec3(.62,.6,.54);float l=step(abs(q.x),.5)*step(row,.12);col=mix(col*.8,lamp*4.5,l);}
else{vec2 g=abs(fract(q.xz/.6)-.5);col=mix(vec3(.55,.51,.44),vec3(.3,.28,.24),step(.485,max(g.x,g.y)))*(.93+.12*h1(floor(q.xz/.6)));vec3 r=vec3(d.x,-d.y,d.z);float s=H/max(r.y,.02);vec3 m=q+r*s;col+=lamp*.5*smoothstep(.75,.2,abs(m.x))*smoothstep(.2,.05,abs(fract(m.z/2.6)-.5))*step(-D,m.z)*pow(1.-r.y,2.);}}
else if(t==tx){vec2 u=vec2(q.z,q.y);col=u.y<1.1?low:wall;col*=.55+.45*step(.03,abs(u.y-1.1));
if(k<.5||k>5.5){float f=abs(fract(u.x/3.4+.2)-.5)*3.4;if(f<.55&&u.y<2.15)col=vec3(.26,.13,.06)*(f>.48||u.y>2.08?1.5:.9+.2*step(.5,h1(floor(u*vec2(.1,3.)))));if(f<.1&&u.y>2.25&&u.y<2.5)col=vec3(.05,.2,.5);}
else if(k<1.5){vec2 b=vec2(u.x*14.,u.y/.42);float s=h1(floor(b));if(u.y<2.4){col=.55*mix(vec3(.4,.08,.07),mix(vec3(.06,.14,.3),vec3(.6,.5,.25),step(.7,s)),step(.35,s));col*=step(.12,fract(b.y))*step(fract(b.y),.72+.2*s)*.9+.1;}}
else if(k>3.5&&k<4.5){vec2 b=vec2(u.x*5.,u.y/.45);float s=h1(floor(b));if(u.y<2.3){col=.75*(.5+.5*cos(6.28*(s+vec3(0.,.33,.67))));col*=step(.12,fract(b.y))*step(fract(b.y),.62+.3*s)*step(.06,fract(b.x))*.85+.15;}}
else if(am>.5){col=mix(col,vec3(.3,.17,.08),step(1.1,u.y)*step(u.y,3.)*step(.12,fract(u.x*1.2)));}}
else{col=wall*1.05;if(q.y<1.1)col=low;if(am>.5){if(abs(q.x)<2.6&&q.y>1.2&&q.y<3.4)col=vec3(.03,.1,.075)+.5*step(.985,h1(floor(q.xy*vec2(9.,30.))));}else if(abs(q.x)<1.1&&q.y>1.&&q.y<2.4)col=mix(vec3(.8,.95,1.1)*1.4,vec3(.2,.25,.4),night)*(step(.04,abs(q.x))*step(.04,abs(q.y-1.7)));}
if(am>.5&&t==ty&&d.y<0.){float s=floor(-q.z/1.1);col=mix(col*.8,vec3(.3,.17,.08),step(.35,fract(-q.z/1.1))*step(.55,abs(q.x)));}
vec3 e=vec3(W-abs(q.x),min(q.y,H-q.y),D+q.z);float ao=smoothstep(-.1,.5,e.x+(t==tx?9.:0.))*smoothstep(-.1,.5,e.y+(t==ty?9.:0.))*smoothstep(-.1,.6,e.z+(t==tz?9.:0.));
col*=(.35+.65*ao)*(t==ty&&d.y>0.?1.:(.45+.75*pool)*mix(.75,1.15,night));col+=col*vec3(.75,.85,1.)*exp(q.z*.9)*(1.-night)*1.1;
gl_FragColor=vec4(col,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
function leafGeo() { // one metre wide, stretched to fit: a painted frame with two panes and a handle
  const pos: number[] = [], nor: number[] = [], col: number[] = []; const b = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number[]) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).toNonIndexed(); pos.push(...(g.attributes.position.array as Float32Array)); nor.push(...(g.attributes.normal.array as Float32Array)); for (let i = 0; i < 36; i++) col.push(...c); };
  const f = [1, 1, 1], d = [0.72, 0.72, 0.72], g = [0.09, 0.13, 0.15], m = [2.2, 2.1, 1.9]; b(0, 0, -0.025, 0.12, 1, 0.025, f); b(0.88, 0, -0.025, 1, 1, 0.025, f); for (const [a, e] of [[0, 0.09], [0.42, 0.48], [0.95, 1]]) b(0.12, a, -0.025, 0.88, e, 0.025, f); b(0.12, 0.09, -0.012, 0.88, 0.42, 0.012, d); b(0.12, 0.48, -0.008, 0.88, 0.95, 0.008, g); b(0.9, 0.42, -0.07, 0.94, 0.58, 0.07, m);
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return o;
}
export class Doors {
  private leaf: THREE.InstancedMesh; private mat: THREE.ShaderMaterial; private M = new THREE.Matrix4(); private R = new THREE.Matrix4(); private fresh = true;
  constructor(scene: THREE.Scene, readonly list: Way[], free: (x: number, z: number) => boolean) {
    const n = list.length, C = new THREE.Color(), hue = new Float32Array(n); this.leaf = new THREE.InstancedMesh(leafGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.1 }), n * 2); this.leaf.castShadow = this.leaf.receiveShadow = true;
    this.mat = new THREE.ShaderMaterial({ uniforms: { night: { value: 0 }, uT: gfx.time }, vertexShader: 'attribute float hue;varying vec3 p,c;varying float k;void main(){k=hue;mat4 m=instanceMatrix;vec3 s=vec3(length(m[0].xyz),length(m[1].xyz),1.);p=position*s;vec3 v=cameraPosition-m[3].xyz;c=vec3(dot(v,m[0].xyz)/s.x,dot(v,m[1].xyz)/s.y,dot(v,m[2].xyz));gl_Position=projectionMatrix*viewMatrix*m*vec4(position,1.);}', fragmentShader: FRAG });
    const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), hole = new THREE.InstancedMesh(g, this.mat, n); list.forEach((q, i) => { hue[i] = q.hue; hole.setMatrixAt(i, this.M.makeRotationY(Math.atan2(q.nx, q.nz)).scale(new THREE.Vector3(q.w, q.h, 1)).setPosition(q.x + q.nx * 0.1, 0.02, q.z + q.nz * 0.1)); for (const k of [0, 1]) this.leaf.setColorAt(i * 2 + k, C.set(q.leaf)); }); g.setAttribute('hue', new THREE.InstancedBufferAttribute(hue, 1)); hole.frustumCulled = this.leaf.frustumCulled = false; scene.add(hole, this.leaf);
    // a green plant on each side, where there is room
    const spots: [number, number][] = []; for (const q of list) if (!q.dead) for (const s of [-1, 1]) { const o = s * (q.w / 2 + 0.75), x = q.x + q.nz * o + q.nx * 0.62, z = q.z - q.nx * o + q.nz * 0.62; if (q.id !== 'shop' && free(x, z)) spots.push([x, z]); }
    for (const o of pot(true).children as THREE.Mesh[]) { const im = new THREE.InstancedMesh(o.geometry, o.material, spots.length); spots.forEach(([x, z], i) => im.setMatrixAt(i, this.M.makeRotationY(i * 2.1).scale(new THREE.Vector3(1.35, 1.35, 1.35)).setPosition(x, 0, z))); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im); }
  }
  /** shut: during a chase every door is locked */
  update(dt: number, x: number, z: number, shut: boolean, night: number) {
    this.mat.uniforms.night.value = night; let ch = this.fresh; this.fresh = false;
    this.list.forEach((q, i) => { const d = Math.hypot(q.x + q.nx - x, q.z + q.nz - z), to = !shut && !q.dead && d < 6.5 ? 1 : 0; if (!ch && Math.abs(q.open - to) < 0.002) return; q.open = lerp(q.open, to, damp(shut ? 9 : 4.5, dt)); if (Math.abs(q.open - to) < 0.002) q.open = to; ch = true;
      const yaw = Math.atan2(q.nx, q.nz), a = q.open * 1.72; for (const k of [0, 1]) { const s = k ? 1 : -1, o = (s * q.w) / 2; this.M.makeRotationY(yaw + (k ? Math.PI + a : -a)); this.R.makeScale(q.w / 2 - 0.01, q.h, 1); this.M.multiply(this.R).setPosition(q.x + q.nz * o + q.nx * 0.16, 0.02, q.z - q.nx * o + q.nz * 0.16); this.leaf.setMatrixAt(i * 2 + k, this.M); } });
    if (ch) this.leaf.instanceMatrix.needsUpdate = true;
  }
  near(x: number, z: number, r = 2.6) { let b: Way | null = null, bd = r; for (const q of this.list) { if (q.dead) continue; const d = Math.hypot(q.x + q.nx * 0.8 - x, q.z + q.nz * 0.8 - z); if (d < bd) { bd = d; b = q; } } return b; }
  /** the door this walker is stepping through right now */
  through(x: number, z: number, yaw: number, v: number) { if (v < 0.8) return null; return this.list.find((q) => { if (q.dead || q.open < 0.35) return false; const dx = x - q.x, dz = z - q.z, f = dx * q.nx + dz * q.nz, s = dx * q.nz - dz * q.nx; return f < 1.05 && f > -0.6 && Math.abs(s) < q.w / 2 - 0.05 && Math.abs(angDiff(yaw, Math.atan2(-q.nx, -q.nz))) < 1.1; }) || null; }
}
export const dayOf = (hour: number) => clamp(Math.sin(((hour - 6) / 13) * Math.PI) * 3.2 + 0.25);
