// 粒子：每種貼圖一個 THREE.Points（一次 draw call），物件池循環使用，不在遊戲中配置記憶體。
import * as THREE from 'three';

const VS = `
attribute float aSize; attribute float aAlpha; attribute vec3 aColor; attribute float aRot;
uniform float uScale; varying float vA; varying vec3 vC; varying float vR;
void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / max(0.1,-mv.z); vA = aAlpha; vC = aColor; vR = aRot; }`;
const FS = `
uniform sampler2D map; varying float vA; varying vec3 vC; varying float vR;
void main(){ vec2 p = gl_PointCoord - .5; float c = cos(vR), s = sin(vR); p = mat2(c,-s,s,c)*p + .5;
  vec4 t = texture2D(map, p); if (t.a * vA < .01) discard; gl_FragColor = vec4(t.rgb * vC, t.a * vA); }`;

class Pool {
  constructor(tex, max, additive) {
    this.max = max; this.n = 0;
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.size = new Float32Array(max); this.alpha = new Float32Array(max);
    this.col = new Float32Array(max * 3).fill(1); this.rot = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, uScale: { value: 400 } }, vertexShader: VS, fragmentShader: FS,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 5;
    this.p = Array.from({ length: max }, () => ({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, age: 0, s0: 1, s1: 1, g: 0, drag: 0, r: 1, gc: 1, b: 1, rot: 0, vr: 0, fade: .3 }));
    this.cursor = 0;
  }
  spawn(o) {
    let q = null;
    for (let k = 0; k < this.max; k++) { const i = (this.cursor + k) % this.max; if (!this.p[i].alive) { q = this.p[i]; this.cursor = i + 1; break; } }
    if (!q) { q = this.p[this.cursor % this.max]; this.cursor++; }
    Object.assign(q, o, { alive: true, age: 0 });
  }
  update(dt) {
    let n = 0;
    for (const q of this.p) {
      if (!q.alive) continue;
      q.age += dt; if (q.age >= q.life) { q.alive = false; continue; }
      const k = Math.exp(-q.drag * dt); q.vx *= k; q.vz *= k; q.vy = q.vy * k - q.g * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rot += q.vr * dt;
      const u = q.age / q.life;
      this.pos[n * 3] = q.x; this.pos[n * 3 + 1] = q.y; this.pos[n * 3 + 2] = q.z;
      this.size[n] = q.s0 + (q.s1 - q.s0) * u;
      this.alpha[n] = Math.min(1, q.age / .08) * (u > 1 - q.fade ? (1 - u) / q.fade : 1);
      this.col[n * 3] = q.r; this.col[n * 3 + 1] = q.gc; this.col[n * 3 + 2] = q.b; this.rot[n] = q.rot;
      n++;
    }
    this.n = n; this.geo.setDrawRange(0, n);
    for (const a of ['position', 'aSize', 'aAlpha', 'aColor', 'aRot']) this.geo.attributes[a].needsUpdate = true;
  }
}

export class Particles {
  constructor(scene, tex) {
    this.pools = {};
    const add = { sparkle: true, ring: true };
    for (const k of Object.keys(tex)) { const p = this.pools[k] = new Pool(tex[k], k === 'water' || k === 'sparkle' ? 260 : 140, add[k]); scene.add(p.points); }
  }
  setScale(h, fov) { const s = h / (2 * Math.tan(fov * Math.PI / 360)); for (const p of Object.values(this.pools)) p.mat.uniforms.uScale.value = s; }
  // 通用噴發：pos 是 Vector3 或 {x,y,z}
  burst(kind, pos, { n = 10, speed = 1.5, up = 1.5, spread = .3, g = 3, life = .9, size = .35, sizeEnd, drag = 1.5, color = [1, 1, 1], jitter = .25, dir = null, spin = 2 } = {}) {
    const P = this.pools[kind]; if (!P) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * .6);
      let vx = Math.cos(a) * s, vz = Math.sin(a) * s, vy = up * (0.6 + Math.random() * .6);
      if (dir) { vx = dir.x * s + vx * .3; vy = dir.y * s + vy * .3; vz = dir.z * s + vz * .3; }
      const L = life * (1 - jitter + Math.random() * jitter * 2);
      P.spawn({ x: pos.x + (Math.random() - .5) * spread, y: pos.y + (Math.random() - .5) * spread * .5, z: pos.z + (Math.random() - .5) * spread,
        vx, vy, vz, life: L, s0: size, s1: sizeEnd ?? size * .6, g, drag, r: color[0], gc: color[1], b: color[2], rot: Math.random() * 6.3, vr: (Math.random() - .5) * spin, fade: .4 });
    }
  }
  update(dt) { for (const p of Object.values(this.pools)) p.update(dt); }
  count() { let n = 0; for (const p of Object.values(this.pools)) n += p.n; return n; }
}
