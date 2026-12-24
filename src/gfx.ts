import * as THREE from 'three';

/** Everything between "here is a scene" and "here are the pixels".
 *  Low quality draws straight to the screen. Medium and high go through: scene (HDR) → contact shadows → glow → colours. */
const VS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
const AO = (n: number) => `varying vec2 u;uniform sampler2D dep;uniform vec2 px,pr,nf;uniform float asp;
float lin(vec2 q){float d=texture2D(dep,q).r;return nf.x*nf.y/(nf.y-d*(nf.y-nf.x));}
vec3 P(vec2 q){float z=lin(q);return vec3((q*2.-1.)*pr*z,-z);}
void main(){float z=lin(u);if(z>70.){gl_FragColor=vec4(1.,z,0.,1.);return;}
vec3 p=P(u),r=P(u+vec2(px.x,0.))-p,l=p-P(u-vec2(px.x,0.)),t=P(u+vec2(0.,px.y))-p,b=p-P(u-vec2(0.,px.y));
vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b));
float R=clamp(.55/(z*pr.y*2.),.006,.11),a=.3927*dot(floor(mod(gl_FragCoord.xy,4.)),vec2(1.,4.)),s=0.;
for(int i=0;i<${n};i++){float k=(float(i)+.5)/${n}.,g=a+float(i)*2.39996;vec3 v=P(u+vec2(cos(g)*asp,sin(g))*R*sqrt(k))-p;float d2=dot(v,v);s+=max(0.,dot(v,n)-.012*z*.4-.01)/(d2+.02)*smoothstep(1.6,.2,sqrt(d2));}
gl_FragColor=vec4(mix(clamp(1.-s*${(1.1 / n).toFixed(4)},0.,1.),1.,smoothstep(35.,70.,z)),z,0.,1.);}`;
const BLUR = `varying vec2 u;uniform sampler2D src;uniform vec2 px;void main(){vec2 c=texture2D(src,u).rg;float s=0.,w=0.;for(int x=-2;x<2;x++)for(int y=-2;y<2;y++){vec2 q=texture2D(src,u+vec2(x,y)*px).rg;float k=1./(.02+abs(q.g-c.g)/c.g);s+=q.r*k;w+=k;}gl_FragColor=vec4(s/w,c.g,0.,1.);}`;
const DOWN = `varying vec2 u;uniform sampler2D src;uniform vec2 px;uniform float cut;void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++){vec2 o=vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.);c+=min(texture2D(src,u+o*px).rgb,vec3(14.));}c*=.25;float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*(cut>0.?smoothstep(cut,cut*2.2,l):1.),1.);}`;
const UP = `varying vec2 u;uniform sampler2D src;uniform vec2 px;void main(){vec3 c=texture2D(src,u).rgb*4.;for(int i=0;i<4;i++){vec2 o=i<2?vec2(i==0?-1.:1.,0.):vec2(0.,i==2?-1.:1.);c+=texture2D(src,u+o*px).rgb*2.;}for(int i=0;i<4;i++){vec2 o=vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.);c+=texture2D(src,u+o*px).rgb;}gl_FragColor=vec4(c/16.,1.);}`;
const FINAL = `varying vec2 u;uniform sampler2D src,ao,glow;uniform float exp0,useAo,seed;
vec3 fit(vec3 v){vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081;return a/b;}
void main(){vec3 c=texture2D(src,u).rgb;float o=mix(1.,texture2D(ao,u).r,useAo);c*=mix(vec3(o),vec3(1.),vec3(.14,.08,.05)*(1.-o));c+=texture2D(glow,u).rgb*.16;
c*=exp0/.6;c=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*c;c=fit(c);c=clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);
float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.12);c+=(vec3(1.,.93,.8)-.9)*.05*smoothstep(.35,.95,l)-vec3(.012,.004,-.012)*smoothstep(.4,.0,l)*smoothstep(0.,.06,l);
vec2 q=u-.5;c*=1.-dot(q,q)*.34;c=mix(c*12.92,1.055*pow(max(c,vec3(.0)),vec3(1./2.4))-.055,step(.0031308,c));
c+=(fract(sin(dot(gl_FragCoord.xy+seed,vec2(12.9898,78.233)))*43758.5453)-.5)/200.;gl_FragColor=vec4(c,1.);}`;

type U = Record<string, THREE.IUniform>;
class Gfx {
  gl!: THREE.WebGLRenderer; q = 1; /** seconds, shared by everything that moves in the wind */ readonly time = { value: 0 };
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private tri!: THREE.Mesh; private flat = new THREE.Scene(); private m = {} as Record<'ao' | 'blur' | 'down' | 'up' | 'fin', THREE.ShaderMaterial>;
  private main!: THREE.WebGLRenderTarget; private aoT!: THREE.WebGLRenderTarget[]; private mip!: THREE.WebGLRenderTarget[]; private w = 1; private h = 1; private frame = 0;
  init(gl: THREE.WebGLRenderer, q: number) {
    this.gl = gl; this.q = q; if (!q) return; const mat = (f: string, uniforms: U, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: f, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...o }), t = () => ({ value: null }), v = () => ({ value: new THREE.Vector2() });
    this.m = { ao: mat(AO(q > 1 ? 14 : 9), { dep: t(), px: v(), pr: v(), nf: v(), asp: { value: 1 } }), blur: mat(BLUR, { src: t(), px: v() }), down: mat(DOWN, { src: t(), px: v(), cut: { value: 0 } }), up: mat(UP, { src: t(), px: v() }, { blending: THREE.AdditiveBlending }), fin: mat(FINAL, { src: t(), ao: t(), glow: t(), exp0: { value: 1 }, useAo: { value: 1 }, seed: { value: 0 } }) };
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)); this.tri = new THREE.Mesh(g, this.m.fin); this.tri.frustumCulled = false; this.flat.add(this.tri);
    const T = (o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.main = T({ depthBuffer: true, samples: q > 1 ? 4 : 2, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }); this.aoT = [T(), T()]; this.mip = [T(), T(), T(), T(), T()];
  }
  // ---------- resolution: gets less sharp by itself when the computer cannot follow ----------
  private lvl = 0; private acc = 0; private n = 0; private wait = 6; private calm = 0;
  private get share() { return [1, 0.88, 0.76, 0.66, 0.57][this.lvl]; }
  size(w: number, h: number) { const d = Math.min(devicePixelRatio, [1, 1.5, 2][this.q]) * (this.q ? 1 : this.share); this.gl.setPixelRatio(d); this.gl.setSize(w, h, false); this.w = Math.round(w * d); this.h = Math.round(h * d); this.fit(); }
  private fit() { if (!this.q) return; const s = this.share, w = Math.max(8, Math.round(this.w * s)), h = Math.max(8, Math.round(this.h * s)); this.main.setSize(w, h); for (const a of this.aoT) a.setSize(w >> 1, h >> 1); this.mip.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); }
  /** real time of the last frame, in ms. called once per frame */
  pace(ms: number) {
    if (ms > 120) return; this.acc += ms; this.calm += ms / 1000; if (++this.n < 45) return; const a = this.acc / this.n; this.acc = this.n = 0; const go = (d: number) => { this.lvl += d; this.calm = 0; this.size(innerWidth, innerHeight); };
    if (a > 20.5 && this.lvl < 4) { if (this.calm < 4) this.wait = Math.min(120, this.wait * 2); go(1); } else if (a < 17.4 && this.lvl > 0 && this.calm > this.wait) go(-1);
  }
  get level() { return this.lvl; }
  // ---------- drawing ----------
  private pass(k: keyof Gfx['m'], to: THREE.WebGLRenderTarget | null, set: Record<string, unknown>) { const m = this.m[k]; for (const n in set) { const v = set[n], u = m.uniforms[n]; Array.isArray(v) ? (u.value as THREE.Vector2).set(v[0], v[1]) : (u.value = v); } this.tri.material = m; this.gl.setRenderTarget(to); this.gl.render(this.flat, this.cam); }
  render(scene: THREE.Scene, c: THREE.PerspectiveCamera) {
    const gl = this.gl; this.frame++; gl.shadowMap.autoUpdate = false; if (this.q > 1 || this.frame % 2 || scene !== this.last) gl.shadowMap.needsUpdate = true; this.last = scene;
    if (!this.q) { gl.render(scene, c); return; } const w = this.main.width, h = this.main.height, ao = this.lvl < 4;
    gl.setRenderTarget(this.main); gl.render(scene, c); gl.info.autoReset = false; const auto = gl.autoClear; gl.autoClear = false;
    if (ao) { const t = Math.tan((c.fov * Math.PI) / 360) / c.zoom; this.pass('ao', this.aoT[0], { dep: this.main.depthTexture, px: [2 / w, 2 / h], pr: [t * c.aspect, t], nf: [c.near, c.far], asp: h / w }); this.pass('blur', this.aoT[1], { src: this.aoT[0].texture, px: [1 / this.aoT[0].width, 1 / this.aoT[0].height] }); }
    let s = this.main; this.mip.forEach((m, i) => { this.pass('down', m, { src: s.texture, px: [(i ? 1 : 0.5) / s.width, (i ? 1 : 0.5) / s.height], cut: i ? 0 : 1.15 }); s = m; });
    for (let i = this.mip.length - 1; i; i--) this.pass('up', this.mip[i - 1], { src: this.mip[i].texture, px: [1 / this.mip[i].width, 1 / this.mip[i].height] });
    this.pass('fin', null, { src: this.main.texture, ao: this.aoT[1].texture, glow: this.mip[0].texture, exp0: gl.toneMappingExposure, useAo: ao ? 1 : 0, seed: this.frame % 60 }); gl.autoClear = auto; gl.info.autoReset = true;
  }
  private last: THREE.Scene | null = null;
  // ---------- light that comes from everywhere ----------
  private pm?: THREE.PMREMGenerator; private roomT?: THREE.Texture; private skyT?: THREE.WebGLRenderTarget; private skyH = -9;
  private quiet<T>(f: () => T) { const a = this.gl.shadowMap.autoUpdate, n = this.gl.shadowMap.needsUpdate, t = this.gl.toneMapping; this.gl.shadowMap.autoUpdate = false; this.gl.shadowMap.needsUpdate = false; this.gl.toneMapping = THREE.NoToneMapping; const r = f(); this.gl.toneMapping = t; this.gl.shadowMap.autoUpdate = a; this.gl.shadowMap.needsUpdate = n; this.gl.setRenderTarget(null); return r; }
  /** what shiny things reflect outside: the sky of the moment */
  sky(scene: THREE.Scene, dome: THREE.Scene, hour: number) { if (!this.q || Math.abs(hour - this.skyH) < 0.2) return; this.skyH = hour; this.pm ??= new THREE.PMREMGenerator(this.gl); const o = this.skyT; this.skyT = this.quiet(() => this.pm!.fromScene(dome, 0, 0.1, 100, { size: 64 })); scene.environment = this.skyT.texture; o?.dispose(); }
  /** and inside: a room with rows of lights */
  get room() {
    if (!this.q) return null; if (this.roomT) return this.roomT; const s = new THREE.Scene(), b = (w: number, h: number, d: number, x: number, y: number, z: number, c: number, k = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); };
    b(12, 4, 12, 0, 1, 0, 0xb9b3a6, 0.75); b(11.9, 0.02, 11.9, 0, -0.9, 0, 0x8d867a, 0.7); for (let x = -4; x <= 4; x += 2.6) for (let z = -4; z <= 4; z += 2.6) b(1.3, 0.05, 0.35, x, 2.9, z, 0xfff4dd, 9); b(0.1, 1.6, 9, 5.9, 1.2, 0, 0xcfe6ff, 3);
    this.pm ??= new THREE.PMREMGenerator(this.gl); return (this.roomT = this.quiet(() => this.pm!.fromScene(s, 0.02, 0.1, 100, { size: 128 })).texture);
  }
  // ---------- the real campus, seen from inside through the doors and windows ----------
  private cube?: THREE.WebGLCubeRenderTarget; private cc?: THREE.CubeCamera;
  /** takes the picture 3 m in front of a door. nx, nz points away from the building */
  look(scene: THREE.Scene, x: number, z: number, nx: number, nz: number) { if (!this.cc) { this.cube = new THREE.WebGLCubeRenderTarget([192, 384, 640][this.q], { type: THREE.HalfFloatType }); this.cc = new THREE.CubeCamera(0.3, 600, this.cube); } const c = this.cc; c.position.set(x + nx * 3, 1.7, z + nz * 3); this.quiet(() => c.update(this.gl, scene)); this.dir.set(-nx, nz); }
  private dir = new THREE.Vector2(1, 0);
  /** x, z: where the front door is in the room. The outside is on the −x side */
  outside(x: number, z: number) {
    return new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { env: { value: this.cube?.texture ?? null }, C: { value: new THREE.Vector3(x - 3, 1.7, z) }, r: { value: this.dir.clone() }, has: { value: this.cube ? 1 : 0 } }, vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
      fragmentShader: `varying vec3 w;uniform samplerCube env;uniform vec3 C;uniform vec2 r;uniform float has;void main(){vec3 d=normalize(w-cameraPosition);if(d.y<-.02)d=cameraPosition+d*(-cameraPosition.y/d.y)-C;d.x=-abs(d.x);d=vec3(d.x*r.x+d.z*r.y,d.y,-d.x*r.y+d.z*r.x);
gl_FragColor=vec4(has>.5?min(textureCube(env,d).rgb*1.15,vec3(5.)):mix(vec3(.75,.8,.8),vec3(.2,.42,.75),clamp(normalize(d).y,0.,1.)),1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
  }
}
export const gfx = new Gfx();

/** pools of light under rows of ceiling lamps, painted by the material itself: costs nothing and follows the real lamps */
export function pools<T extends THREE.MeshStandardMaterial>(m: T, x: number, z: number, sx: number, sz: number, top: number, k = 0.5): T {
  m.onBeforeCompile = (o) => { o.vertexShader = o.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wq=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwq=instanceMatrix*wq;\n#endif\nvWp=(modelMatrix*wq).xyz;');
    o.fragmentShader = o.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <opaque_fragment>', `{vec2 g=cos((vWp.xz-vec2(${x.toFixed(3)},${z.toFixed(3)}))*vec2(${(Math.PI / sx).toFixed(4)},${(Math.PI / sz).toFixed(4)}));g*=g;float h=clamp(vWp.y/${top.toFixed(2)},0.,1.);outgoingLight*=mix(1.-${(k * 0.55).toFixed(3)},1.+${(k * 0.75).toFixed(3)},g.x*g.y)*mix(.9,1.06,smoothstep(0.,.35,h));}\n#include <opaque_fragment>`); };
  m.customProgramCacheKey = () => `pool${x}|${z}|${sx}|${sz}|${top}|${k}`; return m;
}
