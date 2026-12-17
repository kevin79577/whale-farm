// 天空：漸層天球＋太陽＋體素雲＋燈光。太陽位置＝一季的時鐘（§1.2，不顯示數字計時器）。
import * as THREE from 'three';

const C = h => new THREE.Color(h);
// 關鍵色：u 為一季進度 0..1；title 用黃昏（對齊美術 island_preview.png）
const KEYS = [
  { u: 0.00, top: '#9d93d6', hor: '#ffc9b5', low: '#b7a7da', sun: '#ffe0b2', amb: 1.0, dir: 1.6, el: 8 },   // 日出
  { u: 0.18, top: '#8fb0e6', hor: '#ffe3dc', low: '#b9b8e6', sun: '#fff1dc', amb: 1.15, dir: 2.0, el: 35 },
  { u: 0.40, top: '#86b2ea', hor: '#f6e6f0', low: '#b5c0ea', sun: '#fff8ea', amb: 1.2, dir: 2.2, el: 62 },  // 正午
  { u: 0.62, top: '#a29ddc', hor: '#fdd4bd', low: '#b9abdc', sun: '#ffe6c4', amb: 1.05, dir: 1.9, el: 32 }, // 斜陽
  { u: 0.76, top: '#9583c8', hor: '#f4a9b4', low: '#a89acd', sun: '#ffcf9e', amb: .95, dir: 1.6, el: 12 },  // 晚霞
  { u: 0.84, top: '#3b3566', hor: '#7a5f8f', low: '#4c4677', sun: '#c8c4ff', amb: .62, dir: .55, el: -6 },  // 暴風夜
  { u: 0.94, top: '#2f2c58', hor: '#6e5a8c', low: '#47426f', sun: '#c8c4ff', amb: .6, dir: .5, el: -8 },
  { u: 1.00, top: '#9d93d6', hor: '#ffc9b5', low: '#b7a7da', sun: '#ffe0b2', amb: 1.0, dir: 1.6, el: 8 },
];
export const DUSK = { top: '#9a8dcf', hor: '#f6b8bd', low: '#a99ccf', sun: '#ffe3b0', amb: 1.0, dir: 1.7, el: 24 };

export class Sky {
  constructor(scene, assets) {
    this.scene = scene;
    this.uni = { top: { value: C('#9a8dcf') }, hor: { value: C('#f6b8bd') }, low: { value: C('#a99ccf') }, sunDir: { value: new THREE.Vector3(-.5, .3, -.8).normalize() }, sunCol: { value: C('#ffe3b0') }, night: { value: 0 } };
    const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
      uniforms: this.uni, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top, hor, low, sunCol, sunDir; uniform float night; varying vec3 vD;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
        void main(){ float y = vD.y; vec3 c = y > 0. ? mix(hor, top, pow(min(1., y * 1.6), .8)) : mix(hor, low, pow(min(1., -y * 2.2), .7));
          float s = max(0., dot(vD, sunDir)); c += sunCol * (pow(s, 6.) * .35 + pow(s, 60.) * .5);
          vec3 q = floor(vD * 180.); float st = step(.9965, h(q)) * smoothstep(.05, .3, y) * night; c += vec3(st);
          gl_FragColor = vec4(c, 1.); }`,
    }));
    dome.renderOrder = -10; scene.add(dome); this.dome = dome;
    // 太陽：大圓盤（照美術預覽圖的奶油色月亮般太陽）
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
    const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64); rg.addColorStop(0, 'rgba(255,248,220,1)'); rg.addColorStop(.42, 'rgba(255,240,200,1)'); rg.addColorStop(.48, 'rgba(255,220,180,.35)'); rg.addColorStop(1, 'rgba(255,200,180,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    const st = new THREE.CanvasTexture(cv); st.colorSpace = THREE.SRGBColorSpace;
    this.sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: st, depthWrite: false, fog: false, transparent: true }));
    this.sun.scale.setScalar(34); this.sun.renderOrder = -9; scene.add(this.sun);
    // 燈光
    this.hemi = new THREE.HemisphereLight(0xf3e6ff, 0x9c86b8, 1.0); scene.add(this.hemi);
    const d = this.dir = new THREE.DirectionalLight(0xffe3c0, 1.7);
    d.castShadow = true; d.shadow.mapSize.set(1024, 1024); d.shadow.bias = -0.0006; d.shadow.normalBias = .03;
    Object.assign(d.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 70 }); d.shadow.radius = 3;
    scene.add(d); scene.add(d.target);
    this.fill = new THREE.DirectionalLight(0xd6c8ff, .35); this.fill.position.set(10, 6, 12); scene.add(this.fill);
    scene.fog = new THREE.Fog(0xe9c3cf, 40, 140);
    // 雲：體素雲模型散在四周與下方雲海
    this.clouds = [];
    const rnd = mulberry(7);
    for (let i = 0; i < 26; i++) {
      const c = assets.clone('cloud', { shadow: false, receive: false });
      const low = i < 12, a = rnd() * Math.PI * 2, r = low ? 10 + rnd() * 34 : 20 + rnd() * 40;
      c.position.set(Math.cos(a) * r, low ? -11 - rnd() * 8 : -3 + rnd() * 16, Math.sin(a) * r);
      c.rotation.y = rnd() * 6.28; c.scale.setScalar(low ? 3 + rnd() * 3 : 1.6 + rnd() * 2.6);
      c.userData.v = .15 + rnd() * .35; scene.add(c); this.clouds.push(c);
    }
    this.set(DUSK); this.lightning = 0;
  }
  set(k) {
    const u = this.uni; u.top.value.set(k.top); u.hor.value.set(k.hor); u.low.value.set(k.low); u.sunCol.value.set(k.sun);
    this.hemi.intensity = this._amb = k.amb; this.dir.intensity = k.dir; this.dir.color.set(k.sun).lerp(C('#ffffff'), .25);
    this.hemi.color.set(k.top).lerp(C('#ffffff'), .55); this.hemi.groundColor.set(k.low).multiplyScalar(.85);
    const el = THREE.MathUtils.degToRad(Math.max(k.el, 14)), az = THREE.MathUtils.degToRad(-130);
    const dv = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
    this._dv = dv;
    const sd = new THREE.Vector3(Math.cos(THREE.MathUtils.degToRad(k.el)) * Math.sin(az), Math.sin(THREE.MathUtils.degToRad(k.el)), Math.cos(THREE.MathUtils.degToRad(k.el)) * Math.cos(az));
    u.sunDir.value.copy(sd); this.sun.visible = k.el > -4;
    u.night.value = THREE.MathUtils.clamp((0.8 - k.amb) / .2, 0, 1);
    this.scene.fog.color.set(k.hor).lerp(C(k.low), .35);
  }
  // 依一季進度內插
  setSeason(u) {
    if (Math.abs(u - (this._u ?? -1)) < .0015) return; this._u = u;
    let a = KEYS[0], b = KEYS[KEYS.length - 1];
    for (let i = 0; i < KEYS.length - 1; i++) if (u >= KEYS[i].u && u <= KEYS[i + 1].u) { a = KEYS[i]; b = KEYS[i + 1]; break; }
    const t = (u - a.u) / Math.max(1e-4, b.u - a.u);
    this.set(lerpKey(a, b, t));
  }
  blend(a, b, t) { this._u = -1; this.set(lerpKey(a, b, t)); }
  flash() { this.lightning = 1; }
  update(dt, center) {
    for (const c of this.clouds) { c.position.x += c.userData.v * dt; if (c.position.x > 55) c.position.x = -55; }
    this.dome.position.copy(center); this.sun.position.copy(this.uni.sunDir.value).multiplyScalar(300).add(center);
    this.dir.target.position.copy(center); this.dir.position.copy(this._dv).multiplyScalar(30).add(center);
    this.lightning = Math.max(0, this.lightning - dt * 3); this.hemi.intensity = this._amb + this.lightning * 1.5;
  }
}

function lerpKey(a, b, t) {
  const o = {};
  for (const k of ['top', 'hor', 'low', 'sun']) o[k] = '#' + C(a[k]).lerp(C(b[k]), t).getHexString();
  for (const k of ['amb', 'dir', 'el']) o[k] = a[k] + (b[k] - a[k]) * t;
  return o;
}
export function mulberry(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
