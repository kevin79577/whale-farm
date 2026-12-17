// 一季（§9.3 縮短版 8 分鐘）：太陽位置＝時鐘；暴風夜（只有烏鴉）；天亮結算星星與飽度加成。
import * as THREE from 'three';
import { PHASES, SEASON_LEN, STORM, STAR_MULT } from './config.js';
import { LAYOUT, proxy } from './world.js';
import { DUSK } from './sky.js';

const V = new THREE.Vector3();
const STORM_START = PHASES.slice(0, 4).reduce((a, p) => a + p.len, 0);
const DAWN_START = STORM_START + PHASES[4].len;
const LINES = {
  tend: '太陽升高了，田乾了要記得澆水喔',
  harvest: '下午了，熟的作物收一收，交給蓬蓬吧',
  build: '晚霞出來了……遠方有一團烏雲',
};

export class Season {
  constructor(sc) {
    this.sc = sc; this.crows = []; this.storm = null; this.stars = [];
    this.D = sc.S.season;
  }
  phaseAt(t) { let a = 0; for (const p of PHASES) { if (t < a + p.len) return p.id; a += p.len; } return 'end'; }
  phaseId() { if (this.storm?.mini) return 'storm'; return this.D.running ? this.phaseAt(this.D.t) : (this.sc.S.tutorial.done ? 'rest' : 'tutorial'); }
  ordersOpen() { return this.D.running && this.D.t < STORM_START - 5; }
  pickables() { return this.crows.filter(c => !c.gone && !c.flee).map(c => c.proxy); }

  start(n) {
    Object.assign(this.D, { n, t: 0, running: true, ended: false, orders: 0, stolen: 0, fed: 0, stars: 0 });
    this.lastPhase = 'sow'; this.sc.orderWait = 3; this.sc.audio.setMood('day');
    this.sc.eatAct?.reset().play(); this.sc.audio.play('whale');
    this.sc.say(`第 ${n} 季開始！清晨先撒種吧`, { ms: 4000 }); this.sc.dirty(true);
    this.sc._checkDrift();
  }
  resume() {
    const D = this.D;
    if (D.running) { this.lastPhase = this.phaseAt(D.t); if (!this.sc.S.order && this.ordersOpen()) this.sc.orderWait = 2; if (this.lastPhase === 'storm') this._beginStorm(); this.sc.say('歡迎回來！雲鯨幫你顧著田喔', { ms: 3000 }); }
    else if (D.ended || this.sc.S.tutorial.done) { this.sc.sky.set(DUSK); this.sc.say('準備好了就點一下雲鯨的頭，開始新的一季', { ms: 5000 }); }
  }
  tapWhale() {
    const sc = this.sc;
    sc.audio.play('whale'); sc.fx.burst('puff', sc._blowhole(), { n: 10, speed: 1, up: 2.5, g: -.4, life: 1.5, size: 1.1, sizeEnd: 2 });
    if (!sc.S.tutorial.done) return;
    if (!this.D.running) { this._clearStars(); this.start(this.D.n + 1); }
    else sc.say(['雲鯨在打呼……', '牠說今天的雲麥很好吃', '摸摸頭，牠很開心'][Math.floor(Math.random() * 3)]);
  }
  whaleTapPoint(out) { const w = this.sc.world.whale.position; return out.set(w.x, w.y + 2.0, w.z + 9.5); }

  update(dt, t) {
    const sc = this.sc, D = this.D;
    // 暴風夜（正式季或教學迷你版）
    if (this.storm) this._stormUpdate(dt, t);
    this._crowsUpdate(dt, t);
    this._starsUpdate(dt, t);
    if (sc.whaleRollT != null) { sc.whaleRollT += dt; const u = Math.min(1, sc.whaleRollT / 2.4); sc.whaleRoll = (1 - Math.cos(u * Math.PI)) * Math.PI; if (u >= 1) { sc.whaleRollT = null; sc.whaleRoll = 0; } }
    if (!D.running || sc.mode !== 'play' || sc.diary.open) return;
    D.t += dt;
    sc.sky.setSeason(Math.min(1, D.t / SEASON_LEN));
    const ph = this.phaseAt(D.t);
    if (ph !== this.lastPhase) {
      this.lastPhase = ph;
      if (LINES[ph]) sc.say(LINES[ph], { ms: 4000 });
      if (ph === 'storm') this._beginStorm();
      if (ph === 'dawn') this._settle();
      if (ph === 'end') this._end();
      sc.dirty();
    }
    if (ph === 'build' && !this.warned && D.t > STORM_START - 10) { this.warned = true; sc.audio.play('thunder'); sc.ui.dim(true); sc.say('暴風要來了！烏鴉會來偷種子倉的種子', { ms: 4500, priority: true }); }
  }

  // ───── 暴風夜 ─────
  _beginStorm(cfg) {
    const sc = this.sc; this.warned = true; sc.ui.dim(true); sc.audio.setMood('storm'); sc.audio.play('thunder'); sc.audio.play('wind'); sc.sky.flash();
    const c = cfg || STORM;
    this.storm = { t: 0, len: c.len || 60, n: c.crows, gap: c.gap, first: c.first, arrive: c.arrive || STORM.arrive, spawned: 0, puT: 0, mini: !!cfg, thunderT: 6, onEnd: c.onEnd };
    if (cfg) sc.sky.setSeason(.86);
    sc.say('暴風夜！烏鴉飛來就點牠，把牠趕走！', { ms: 4000, priority: true });
    sc.emit('storm');
  }
  startMini(cfg) { this._beginStorm(cfg); }
  _stormUpdate(dt, t) {
    const S = this.storm, sc = this.sc; if (sc.diary.open) return;
    S.t += dt;
    if (S.spawned < S.n && S.t >= S.first + S.spawned * S.gap) { this._spawnCrow(S.arrive); S.spawned++; }
    // 單人：小噗每 20 s 趕 1 隻（§6.3）
    S.puT += dt; if (S.puT >= STORM.puShoo) { const c = this.crows.filter(c => !c.gone && !c.flee).sort((a, b) => b.t - a.t)[0]; if (c) { S.puT = 0; sc.puTarget = c.obj.position.clone(); sc.say('我來！', { ms: 1200 }); setTimeout(() => { if (!c.gone && !c.flee) this.shoo(c, 'pu'); sc.puTarget = null; }, 700); } }
    S.thunderT -= dt; if (S.thunderT <= 0) { S.thunderT = 7 + Math.random() * 6; sc.sky.flash(); sc.audio.play('thunder'); }
    if (Math.random() < dt * 20) { const P = sc.player.position; sc.fx.burst('water', V.set(P.x + (Math.random() - .5) * 16, sc.G + 7, P.z + (Math.random() - .5) * 16), { n: 3, speed: .3, up: -6, g: 12, life: .8, size: .18, spread: 2, dir: new THREE.Vector3(.6, -1, 0) }); }
    if (S.t >= S.len && !this.crows.some(c => !c.gone)) { this.storm = null; sc.ui.dim(false); sc.audio.setMood('day'); S.onEnd?.(); sc.emit('stormend'); }
  }
  _spawnCrow(arrive) {
    const sc = this.sc;
    // 出現在目前視線左右 60° 內（§6.1 安全：不需要快速轉身）
    const a0 = sc.camYaw + Math.PI; const a = a0 + (Math.random() - .5) * Math.PI * .66;
    const from = new THREE.Vector3(LAYOUT.silo.x + Math.sin(a) * 13, sc.G + 4 + Math.random() * 1.5, LAYOUT.silo.z + Math.cos(a) * 13);
    const to = new THREE.Vector3(LAYOUT.silo.x, sc.G + 2.1, LAYOUT.silo.z);
    const obj = sc.A.clone('crow'); obj.position.copy(from); sc.world.root.add(obj);
    const mix = sc.A.mixer(obj, 'crow', 0);
    const px = proxy(new THREE.SphereGeometry(1.0, 8, 6), { type: 'crow' }); obj.add(px);
    const c = { obj, mix, proxy: px, from, to, t: 0, arrive, gone: false, flee: false, vel: new THREE.Vector3() };
    px.userData.pick.ref = c; this.crows.push(c); sc.audio.play('crow');
  }
  _crowsUpdate(dt, t) {
    const sc = this.sc;
    for (const c of this.crows) {
      if (c.gone) continue; c.mix?.update(dt);
      if (c.flee) { c.vel.y += dt * 4; c.obj.position.addScaledVector(c.vel, dt); c.ft += dt; if (c.ft > 2.5) this._remove(c); continue; }
      if (sc.diary.open) continue;
      c.t += dt; const u = Math.min(1, c.t / c.arrive);
      c.obj.position.lerpVectors(c.from, c.to, u); c.obj.position.y += Math.sin(u * Math.PI) * 1.5 + Math.sin(t * 6) * .1;
      c.obj.lookAt(c.to.x, c.obj.position.y, c.to.z);
      if (u >= 1) {   // 偷到種子
        this.D.stolen++; const n = Math.min(sc.S.inv.radishSeed, STORM.steal); sc.S.inv.radishSeed -= n;
        sc.audio.play('crow'); sc.fx.burst('feather', c.to, { n: 10, speed: 1.5, up: 1, g: 2, life: 1.2, size: .3 });
        sc.ui.float(n ? `種子被偷了 -${n}` : '烏鴉撲了個空', c.to.clone().setY(c.to.y + .6), { cls: 's' });
        c.flee = true; c.ft = 0; c.vel.set((Math.random() - .5) * 4, 3, (Math.random() - .5) * 4); sc.dirty();
      }
    }
  }
  shoo(c, how) {
    if (!c || c.gone || c.flee) return; const sc = this.sc;
    c.flee = true; c.ft = 0; const d = c.obj.position.clone().sub(c.to).setY(0).normalize(); c.vel.copy(d).multiplyScalar(7).setY(2.5);
    sc.audio.play('shoo'); sc.audio.play('crow'); sc.fx.burst('feather', c.obj.position, { n: 14, speed: 2.4, up: 1.5, g: 2.5, life: 1.3, size: .32, spin: 6 });
    sc.ui.float(how === 'pu' ? '小噗趕走了！' : '趕走了！', c.obj.position.clone(), { cls: 'b' });
    sc.emit('shoo', { how });
  }
  crowNearCross(cam) {
    // 準心判定放寬 1.5 倍
    let best = null, bd = 140;
    for (const c of this.crows) { if (c.gone || c.flee) continue; const s = this.sc.ui.project(c.obj.position, cam); const d = Math.hypot(s.x - this.sc.ui.w / 2, s.y - this.sc.ui.h / 2); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  _remove(c) { c.gone = true; this.sc.world.root.remove(c.obj); }

  // ───── 天亮結算（§6.2）─────
  _settle() {
    const sc = this.sc, D = this.D;
    this.storm = null; sc.ui.dim(false); sc.audio.setMood('day');
    const stars = (D.stolen <= 1 ? 1 : 0) + 1 /* v0.1 沒有屋頂事件＝沒有建築損壞 */ + (D.orders >= 3 ? 1 : 0);
    const bonus = Math.round(D.fed * (STAR_MULT[stars] - 1));
    D.stars = stars; sc.S.whale.fullness += bonus;
    this.showStars(stars, bonus);
    sc.whaleRollT = 0; sc.audio.play('whale');
    sc.say(`天亮了！${stars} 顆星${bonus ? `，雲鯨多吃飽 ${bonus}` : ''}`, { ms: 5000 });
    setTimeout(() => sc._checkLevel(), 2600);
    sc.emit('settle', { stars, bonus }); sc.dirty(true);
  }
  showStars(n, bonus) {
    const sc = this.sc; this._clearStars();
    for (let i = 0; i < 3; i++) {
      const s = sc.A.cloneUnique('star', { shadow: false }); const on = i < n;
      s.traverse(m => { if (m.isMesh && !on) { m.material.color.multiplyScalar(.35); m.material.transparent = true; m.material.opacity = .5; } });
      s.userData = { i, t: -i * .45, on }; s.scale.setScalar(.01); sc.world.root.add(s); this.stars.push(s);
    }
    this.starsFor = 12;
  }
  _starsUpdate(dt, t) {
    if (!this.stars.length) return; const sc = this.sc; this.starsFor -= dt;
    const P = sc.player.position, yaw = sc.camYaw;
    this.stars.forEach(s => {
      s.userData.t += dt; const u = THREE.MathUtils.clamp(s.userData.t / .5, 0, 1);
      if (u > 0 && !s.userData.rang) { s.userData.rang = true; if (s.userData.on) { sc.audio.play('star'); sc.fx.burst('sparkle', s.position, { n: 16, speed: 2, up: 1, g: 0, life: 1, size: .4, color: [1, .9, .5] }); } }
      const k = (s.userData.i - 1) * 1.1; s.position.set(P.x + Math.cos(yaw) * k - Math.sin(yaw) * 1.5, sc.G + 2.6 + Math.sin(t * 2 + s.userData.i) * .1 - (s.userData.i === 1 ? -.25 : 0), P.z - Math.sin(yaw) * k - Math.cos(yaw) * 1.5);
      const e = u < 1 ? 1 + Math.sin(u * Math.PI) * .4 : 1; s.scale.setScalar(Math.max(.01, u * e * .9)); s.rotation.y = t * 1.5;
      if (this.starsFor < 0) s.scale.multiplyScalar(Math.max(0, 1 + this.starsFor));
    });
    if (this.starsFor < -1) this._clearStars();
  }
  _clearStars() { for (const s of this.stars) this.sc.world.root.remove(s); this.stars = []; }
  _end() {
    const D = this.D, sc = this.sc; D.running = false; D.ended = true; sc.S.order = null; sc.orderWait = null;
    sc.say('這一季結束了。休息一下，準備好就點雲鯨的頭開始下一季', { ms: 6000 }); sc.dirty(true);
  }
  devJump(t) { this.D.t = t; }
}
