// 世界內 HUD：只有「黏在 3D 物件上」的東西——小噗的雲朵泡泡、飄起的字、物件旁的數字、手指下的雲霧搖桿。
// 沒有固定在螢幕角落的按鈕、選單或白色視窗。
import * as THREE from 'three';

const $ = id => document.getElementById(id);
const V = new THREE.Vector3();

export class UI {
  constructor() {
    this.say$ = $('say'); this.sayTxt = $('sayTxt'); this.fx = $('fx'); this.joy$ = $('joy'); this.joyKnob = this.joy$.querySelector('i');
    this.title$ = $('title'); this.tap$ = $('tap'); this.veil$ = $('veil'); this.dim$ = $('dim');
    this.sayAnchor = null; this.sayUntil = 0; this.sayQueue = []; this.floats = []; this.labels = new Map();
    this.w = innerWidth; this.h = innerHeight; this.now = 0; this.sayLog = [];
  }
  // 小噗說話：anchor 是會動的 Object3D（小噗本人），泡泡跟著飄
  say(text, { anchor, ms, sticky = false, priority = false } = {}) {
    if (priority) this.sayQueue.length = 0;
    const dur = ms ?? Math.max(2600, text.length * 190);
    this.sayAnchor = anchor || this.sayAnchor;
    this.sayTxt.textContent = text; this.say$.style.opacity = 1;
    this.sayUntil = sticky ? Infinity : this.now + dur / 1000; this.sayText = text;
    this.sayLog.push(text); if (this.sayLog.length > 40) this.sayLog.shift();
    this.onSay?.();
  }
  hush() { this.sayUntil = 0; this.say$.style.opacity = 0; this.sayText = ''; }
  float(text, pos, { cls = '', rise = 1.2, life = 1.4, color } = {}) {
    const el = document.createElement('div'); el.className = 'ft ' + cls; el.textContent = text; if (color) el.style.color = color;
    this.fx.appendChild(el); this.floats.push({ el, p: pos.clone(), t: 0, rise, life });
  }
  // 物件旁常駐的數字（例如種子倉存量、背包環上的數量）
  label(key, text, obj, off = 0.6) {
    let L = this.labels.get(key);
    if (!L) { const el = document.createElement('div'); el.className = 'lbl'; this.fx.appendChild(el); L = { el, obj, off }; this.labels.set(key, L); }
    L.obj = obj; L.off = off; if (L.text !== text) { L.el.textContent = text; L.text = text; }
    L.el.style.display = '';
  }
  unlabel(key) { const L = this.labels.get(key); if (L) { L.el.remove(); this.labels.delete(key); } }
  unlabelPrefix(pre) { for (const k of [...this.labels.keys()]) if (k.startsWith(pre)) this.unlabel(k); }
  joy(on, x, y, kx = 0, ky = 0) {
    this.joy$.style.opacity = on ? .9 : 0;
    if (on) { this.joy$.style.transform = `translate(${x}px,${y}px)`; this.joyKnob.style.transform = `translate(${kx}px,${ky}px)`; }
  }
  title(on) { this.title$.style.opacity = on ? 1 : 0; }
  tap(text) { this.tap$.textContent = text || ''; this.tap$.style.opacity = text ? 1 : 0; this.tap$.classList.toggle('on', !!text); }
  veil(on) { this.veil$.style.opacity = on ? 1 : 0; return new Promise(r => setTimeout(r, 950)); }
  dim(on) { this.dim$.style.opacity = on ? 1 : 0; }
  project(p, cam) { V.copy(p).project(cam); return { x: (V.x * .5 + .5) * this.w, y: (-V.y * .5 + .5) * this.h, behind: V.z > 1 }; }
  update(dt, cam) {
    this.now += dt; this.w = innerWidth; this.h = innerHeight;
    if (this.now > this.sayUntil && this.say$.style.opacity !== '0') { this.say$.style.opacity = 0; this.sayText = ''; }
    if (this.sayAnchor && this.say$.style.opacity !== '0') {
      this.sayAnchor.getWorldPosition(V); V.y += this.sayAnchor.userData.sayH ?? .55; const s = this.project(V, cam);
      const bw = this.say$.offsetWidth, bh = this.say$.offsetHeight;
      const x = Math.min(this.w - bw - 10, Math.max(10, s.x - bw / 2)), y = Math.min(this.h - bh - 40, Math.max(54, s.y - bh - 18));
      this.say$.style.transform = `translate(${x}px,${y}px)`;
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]; f.t += dt; const u = f.t / f.life;
      if (u >= 1) { f.el.remove(); this.floats.splice(i, 1); continue; }
      V.copy(f.p); V.y += f.rise * (1 - Math.pow(1 - u, 2)); const s = this.project(V, cam);
      f.el.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%) scale(${u < .15 ? .6 + u / .15 * .4 : 1})`;
      f.el.style.opacity = u > .7 ? (1 - u) / .3 : 1;
    }
    for (const L of this.labels.values()) {
      L.obj.getWorldPosition(V); V.y += L.off; const s = this.project(V, cam);
      L.el.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%)`; L.el.style.visibility = s.behind ? 'hidden' : 'visible';
    }
  }
}
