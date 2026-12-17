// 渲染器、畫面大小、主迴圈、幀率統計。場景（島、散步地圖…）由 SceneManager 掛上來。
import * as THREE from 'three';

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    // DPR 上限 2：iPhone 13 是 3x，2x 在小螢幕上看不出差別，片段著色器負擔少 44%
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    r.setPixelRatio(this.dpr);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.autoClear = false;
    this.w = 1; this.h = 1;
    this.scene = null;           // 目前場景物件（需有 update(dt,t) / render(renderer) / resize(w,h)）
    this.clock = new THREE.Clock();
    this.stats = { fps: 0, frames: 0, acc: 0, worst: 0, samples: [] };
    window.__stats = this.stats;
    addEventListener('resize', () => this.resize());
    this.resize();
  }
  resize() {
    this.w = innerWidth; this.h = innerHeight;
    this.renderer.setSize(this.w, this.h, false);
    this.scene?.resize?.(this.w, this.h);
  }
  start() {
    const loop = () => {
      requestAnimationFrame(loop);
      const raw = this.clock.getDelta();
      const dt = Math.min(raw, 1 / 20);   // 切回分頁時不要一次跳太多
      const s = this.stats; s.frames++; s.acc += raw; s.worst = Math.max(s.worst, raw);
      if (s.acc >= 1) { s.fps = Math.round(s.frames / s.acc); s.samples.push(s.fps); if (s.samples.length > 120) s.samples.shift(); s.frames = 0; s.acc = 0; s.lastWorstMs = Math.round(s.worst * 1000); s.worst = 0; }
      if (this.scene) { this.scene.update(dt, this.clock.elapsedTime); this.renderer.clear(); this.scene.render(this.renderer); }
    };
    loop();
  }
}
