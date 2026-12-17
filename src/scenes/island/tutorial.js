// 新手教學（§8，第 0 季，13 步）。每一步只靠小噗的話＋世界裡發光的東西引導，不跳說明視窗。
// 同一個教學動作 15 s 沒成功 → 幽靈手示範替代操作（§2.1）。
import * as THREE from 'three';
import { LAYOUT, proxy } from './world.js';
import { TUTORIAL_ORDER, TUTORIAL_DRIFT, TUTORIAL_STORM, CABIN_COST } from './config.js';

const V = new THREE.Vector3();
const COLORS = [['blue', '#8fc6ff', '藍'], ['pink', '#ffa8cf', '粉'], ['yellow', '#ffe07a', '黃'], ['green', '#9fe0a2', '綠']];
const MORNING = { top: '#8fb0e6', hor: '#ffe3dc', low: '#b9b8e6', sun: '#fff1dc', amb: 1.15, dir: 2.0, el: 35 };
const DAWN = { top: '#9d93d6', hor: '#ffc9b5', low: '#b7a7da', sun: '#ffe0b2', amb: 1.0, dir: 1.6, el: 10 };

export class Tutorial {
  constructor(sc) {
    this.sc = sc; this.T = sc.S.tutorial; this.objs = []; this.picks = []; this.timer = 0; this.hinted = false;
    sc.on((type, d) => this._event(type, d));
  }
  get step() { return this.T.done ? 99 : this.T.step; }
  get motionOn() { return this.sc.motion.granted; }
  fastGrow() { return !this.T.done && this.T.step <= 8; }
  keepWheat() { return !this.T.done && this.T.step <= 10 ? TUTORIAL_ORDER.need.wheat : 0; }
  pickables() { return this.picks; }
  start() {
    if (this.T.done) return;
    if (this.T.step < 1) this.T.step = 1;
    this.sc.sky.blend(MORNING, MORNING, 0);
    this._enter(this.T.step);
  }
  _clear() { for (const o of this.objs) o.parent?.remove(o); this.objs = []; this.picks = []; this.sc._ghost(null); this.sc.farm.highlight([], false); this.timer = 0; this.hinted = false; }
  next() { this._clear(); this.entered = 0; this.T.step++; this.sc.dirty(true); this.sc.emit('tutorial', { step: this.T.step }); setTimeout(() => this._enter(this.T.step), 900); }
  say(t, ms) { this.sc.say(t, { ms: ms ?? Math.max(3800, t.length * 200), priority: true }); }
  _add(o) { this.sc.world.root.add(o); this.objs.push(o); return o; }

  _enter(n) {
    const sc = this.sc, G = sc.G, P = sc.player.position, L = LAYOUT;
    this.timer = 0; this.hinted = false; this.entered = n;
    switch (n) {
      case 1: {   // 選種子顏色＋動作感測權限
        const yaw = sc.cam.yaw; const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        COLORS.forEach(([id, col], i) => {
          const g = new THREE.Group(); const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(.2, 2), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: .9, roughness: .35, flatShading: true }));
          g.add(orb); const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: sc.A.tex.ring, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); halo.scale.setScalar(.75); g.add(halo);
          g.position.copy(P).addScaledVector(fwd, 2.2).addScaledVector(right, (i - 1.5) * .72).setY(G + 1.35); g.userData = { base: g.position.clone(), i };
          const px = proxy(new THREE.SphereGeometry(.36, 8, 6), { type: 'orb', color: id }); g.add(px); this.picks.push(px); this._add(g); this.orbs = this.objs.slice();
        });
        const why = sc.motion.needsPermission ? '點下去時，手機會問能不能用「動作感測」——有了它，你搖手機我就知道你在澆水！' : '';
        this.say(`嗨，我是小噗！雲鯨在睡覺，我們來種田吧。先選一顆你的種子顏色。${why}`, 9000);
        break;
      }
      case 2: {   // 雲鯨之眼張開，四周 3 隻螢火蟲
        const yaw = sc.camYaw ?? sc.cam.yaw; this.flies = [];
        [.85, -1.05, 2.5].forEach((off, i) => {
          const f = sc.A.cloneUnique('firefly', { shadow: false }); const a = yaw + off;
          f.position.set(P.x - Math.sin(a) * 3.6, G + 1.5 + i * .15, P.z - Math.cos(a) * 3.6); f.userData = { base: f.position.clone(), got: false, i };
          const l = new THREE.PointLight('#ffe9a0', 1.5, 3); f.add(l);
          const px = proxy(new THREE.SphereGeometry(.6, 8, 6), { type: 'firefly', i }); f.add(px); this.picks.push(px);
          this._add(f); this.flies.push(f);
        });
        this.fi = 0;
        this.say(this.motionOn ? '拿著手機轉一轉，看看四周——把畫面中間對準螢火蟲！' : '兩根手指在螢幕上左右拖，可以轉頭看四周——把畫面中間對準螢火蟲！');
        break;
      }
      case 3: {   // 點地面移動
        sc.groundBag.visible = true;
        const m = sc.A.cloneUnique('grassmark', { shadow: false }); m.position.set(L.seedbag.x, G + .02, L.seedbag.z + .9); m.scale.setScalar(1.4); this._add(m); this.glowGrass = m;
        this.say('看到那邊發光的小草了嗎？點地上的小草，我們走過去！');
        break;
      }
      case 4: {   // 隱形浮動搖桿
        const r = new THREE.Mesh(new THREE.CircleGeometry(.5, 40), new THREE.MeshBasicMaterial({ map: sc.A.tex.ring, transparent: true, depthWrite: false, color: '#ffe2f0' }));
        r.rotation.x = -Math.PI / 2; r.position.set(L.flowers.x, G + .03, L.flowers.z); this._add(r); this.flowerRing = r; this.ringR = .5;
        const fl = []; for (let i = 0; i < 10; i++) { const g = sc.A.clone('grass', { shadow: false }); g.scale.setScalar(.5); this._add(g); fl.push(g); } this.flowerTufts = fl;
        sc.joyMoved = 0;
        this.say('手指按住螢幕任何地方，往想去的方向滑——可以慢慢走。走進小花圈！');
        break;
      }
      case 5: {   // 選種子
        sc._openRing(); sc.ringLife = 1e9;
        this.say(this.motionOn ? '腰間的種子袋打開了！點「雲麥種子」拿在手上（之後低頭看腰間也能換）' : '腰間的種子袋打開了！點「雲麥種子」拿在手上');
        break;
      }
      case 6: {   // 撒在 3 格田
        this.cells = [1, 2, 3]; sc.farm.highlight(this.cells, true);
        this.say(this.motionOn ? '走到發亮的田邊，手機往左或往右側傾就會撒種。用手指也可以：按住田格不放，再拖過其他格！' : '走到發亮的田邊，按住田格不放，再把手指拖過其他格——經過的地方都會種下！');
        break;
      }
      case 7: this.say(this.motionOn ? '種子要喝水才會長！對著田左右搖手機；或是手指在田上左右來回滑三次' : '種子要喝水才會長！手指在田上左右來回滑三次，就會澆水'); break;
      case 8: this.say('雲麥在長大了……教學特別快，等我數到 15！', 5000); this.ripeSaid = false; break;
      case 9: {
        const r = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.35, 40), new THREE.MeshBasicMaterial({ color: '#fff0b8', transparent: true, opacity: .6, depthWrite: false }));
        r.rotation.x = -Math.PI / 2; r.position.set(L.well.x, G + .03, L.well.z); this._add(r); this.pulse = r;
        this.say('雲鯨肚子餓了。點那口鯨口井，我們把作物倒給牠吃（會留 3 個給蓬蓬）');
        break;
      }
      case 10: sc.newOrder(TUTORIAL_ORDER); sc.S.order.tutorial = true; sc._updateSign(true); this.say('蓬蓬舉起了木牌：雲麥 ×3！點蓬蓬，把雲麥交給他'); break;
      case 11: {
        const c = sc.S.cabin.state;
        if (c === 'none' && (sc.S.inv.wood < CABIN_COST.wood || sc.S.inv.stone < CABIN_COST.stone)) { if (!sc.S.drift.waiting) sc.spawnDrift(TUTORIAL_DRIFT); this.say('西邊的雲海漂來一捆漂流木！點它撿起來'); }
        else if (c === 'none') this._lotLine();
        else if (c === 'foundation') this.say('按住大樑，我抬另一頭！');
        break;
      }
      case 12: {
        this.say('天黑了……暴風要來了！烏鴉會來偷種子倉，看到就點牠！', 4500);
        setTimeout(() => sc.season.startMini({ ...TUTORIAL_STORM, onEnd: () => this.next() }), 2500);
        break;
      }
      case 13: {
        sc.sky.blend(DAWN, DAWN, 0); sc.ui.dim(false);
        const D = sc.S.season; const stars = (D.stolen <= 1 ? 1 : 0) + 1 + (D.orders >= 3 ? 1 : 0);
        sc.season.showStars(stars, 0); sc.whaleRollT = 0; sc.audio.play('whale');
        sc.S.inv.radishSeed += 4; this.T.done = true; sc.dirty(true);
        this.say(`天亮了！${stars} 顆星～雲鯨翻了個身。蓬蓬送你 4 顆泡泡蘿蔔種子，第 1 季開始囉！`, 6000);
        setTimeout(() => { sc.season.start(1); sc.emit('tutorialdone'); }, 6500);
        break;
      }
    }
  }
  _lotLine() { this.say('木材和石材夠了！點木屋空地（地上那圈光），放下地基'); }

  tap(hit) {
    const sc = this.sc;
    if (hit.type === 'orb' && this.T.step === 1) {
      sc.S.seedColor = hit.color; sc.audio.play('star');
      const orb = this.objs.find(o => o.children.some(c => c.userData.pick === hit));
      sc.fx.burst('sparkle', orb.position, { n: 30, speed: 2, up: 1, g: 0, life: 1, size: .4 });
      // iPhone：一定要在這次點擊裡要權限（§8 第 1 步）
      const needs = sc.motion.needsPermission; if (needs) sc.ui.dim(true);
      sc.motion.ask().then(ok => {
        sc.ui.dim(false); sc.S.settings.motion = ok;
        const nm = COLORS.find(c => c[0] === hit.color)[2];
        if (ok) this.say(`${nm}色的種子，好漂亮！動作感測開好了，手機可以站著或坐著拿喔`);
        else this.say(`${nm}色的種子，好漂亮！${needs ? '沒關係，用手指也可以！之後想開，信箱裡的設定日記可以重開' : '這台裝置用手指玩就好，信箱裡的設定日記隨時可以調'}`);
        sc.dirty(true); setTimeout(() => this.next(), 2600);
      });
      this.picks = [];
      return true;
    }
    if (hit.type === 'firefly' && this.T.step === 2) { this._catch(hit.i); return true; }
    return false;
  }
  _catch(i) {
    const f = this.flies?.[i]; if (!f || f.userData.got || i !== this.fi) return;
    f.userData.got = true; this.fi++; this.sc.audio.play('firefly'); this.sc.fx.burst('sparkle', f.position, { n: 16, speed: 1.2, up: .4, g: 0, life: .8, size: .3, color: [1, .95, .6] });
    this.timer = 0; this.hinted = false;
    if (this.fi >= 3) { this.say('三隻都找到了！雲鯨之眼張開了'); setTimeout(() => this.next(), 1600); }
    else this.say(['找到一隻！再找下一隻', '還剩最後一隻，可能在後面喔'][this.fi - 1], 2600);
  }

  _event(type, d) {
    if (this.T.done || this.entered !== this.T.step) return; const n = this.T.step, sc = this.sc;
    if (n === 5 && type === 'seed' && d.hand === 'wheat') { sc._closeRing(); this.say('拿到雲麥種子了！'); this.next(); }
    if (n === 6 && type === 'plant') { if (sc.farm.count(dd => dd.crop) >= 3) { this.say('種好了！'); this.next(); } else this.timer = 0; }
    if (n === 7 && type === 'water') { this.timer = 0; }
    if (n === 9 && type === 'feed') { this.fedSum = (this.fedSum || 0) + Object.values(d.fed).reduce((a, b) => a + b, 0); if (this.fedSum >= 3) { setTimeout(() => this.say('雲鯨吃得好開心！'), 300); setTimeout(() => this.next(), 1800); } }
    if (n === 10 && type === 'deliver') { this.say('蓬蓬好開心！給了你木材和雲貝'); setTimeout(() => this.next(), 2600); }
    if (n === 11) {
      if (type === 'drift') setTimeout(() => this._lotLine(), 1400);
      if (type === 'foundation') this.timer = 0;
      if (type === 'built') setTimeout(() => this.next(), 2500);
    }
  }

  update(dt, t) {
    if (this.T.done || this.sc.mode !== 'play') return;
    const sc = this.sc, n = this.T.step, P = sc.player.position, G = sc.G; if (this.entered !== n) return; this.timer += dt;
    // 浮動的物件
    for (const o of this.objs) if (o.userData.base) { o.position.y = o.userData.base.y + Math.sin(t * 2 + (o.userData.i || 0)) * .08; if (!o.userData.got) o.rotation.y += dt; }
    if (n === 2 && this.flies) {
      this.flies.forEach((f, i) => {
        if (f.userData.got) { f.position.lerp(V.copy(P).setY(G + 1.6 + i * .2).add(new THREE.Vector3(Math.cos(t * 2 + i * 2) * .6, 0, Math.sin(t * 2 + i * 2) * .6)), dt * 3); return; }
        const s = i === this.fi ? 1 + Math.sin(t * 6) * .2 : .7; f.scale.setScalar(s);
        if (i === this.fi) { const p = sc.ui.project(f.position, sc.camera); if (!p.behind && Math.abs(p.x - sc.ui.w / 2) < 70 && Math.abs(p.y - sc.ui.h / 2) < 230) this._catch(i); }
      });
      if (this.timer > 15 && !this.hinted) { this.hinted = true; sc._ghost('drag'); this.say('兩根手指一起按在螢幕上，往左右拖！'); }
    }
    if (n === 3) {
      if (this.glowGrass) this.glowGrass.scale.setScalar(1.3 + Math.sin(t * 4) * .15);
      if (Math.hypot(P.x - LAYOUT.seedbag.x, P.z - LAYOUT.seedbag.z) < 1.4) { sc.groundBag.visible = false; sc.fx.burst('sparkle', V.set(LAYOUT.seedbag.x, G + .5, LAYOUT.seedbag.z), { n: 20, speed: 1.5, up: 1.5, g: 2, life: .9, size: .35 }); sc.audio.play('pop'); this.say('撿到種子袋了！它掛在你的腰上'); this.next(); }
    }
    if (n === 4) {
      if (this.timer > 10 && this.ringR < 1) { this.ringR = 1; this.flowerRing.scale.setScalar(2); this.say('小花圈變大了，再試試看！'); }
      this.flowerTufts.forEach((g, i) => { const a = i / 10 * Math.PI * 2 + t * .3; g.position.set(LAYOUT.flowers.x + Math.cos(a) * this.ringR, G, LAYOUT.flowers.z + Math.sin(a) * this.ringR); });
      this.flowerRing.material.opacity = .65 + Math.sin(t * 4) * .25;
      if (Math.hypot(P.x - LAYOUT.flowers.x, P.z - LAYOUT.flowers.z) < this.ringR + .15 && (sc.joyMoved || 0) > .3) { sc.fx.burst('sparkle', V.set(LAYOUT.flowers.x, G + .4, LAYOUT.flowers.z), { n: 26, speed: 2, up: 2, g: 2, life: 1, size: .35, color: [1, .8, .9] }); sc.audio.play('star'); this.say('走得很好！'); this.next(); }
    }
    if (n === 5 && !sc.ringOpen) { sc._openRing(); sc.ringLife = 1e9; }
    if (n === 6 && this.timer > 15 && !this.hinted) { this.hinted = true; sc._ghost('drag', sc.farm.plots[2]); this.say('看幽靈手：按住田格，等半秒，再把手指拖過去'); }
    if (n === 7) {
      const planted = sc.farm.data.filter(d => d && d.crop); if (planted.length && planted.every(d => d.wet > 0)) { this.say('喝飽水了！'); this.next(); }
      else if (this.timer > 15 && !this.hinted) { this.hinted = true; const i = sc.farm.data.findIndex(d => d && d.crop && d.wet <= 0); sc._ghost('scrub', sc.farm.plots[Math.max(0, i)]); this.say('像擦窗戶一樣，手指在田上左右來回滑'); }
    }
    if (n === 8) {
      const crops = sc.farm.data.filter(d => d && d.crop);
      if (!this.ripeSaid && crops.some((d, i) => sc.farm.stageOf(d) === 3)) { this.ripeSaid = true; this.timer = 0; this.say('熟了！點住作物，手指往上一滑，就能拔起來'); }
      if (this.ripeSaid && crops.length === 0) { this.say('大豐收！'); this.next(); }
      if (crops.some(d => d.wet <= 0 && sc.farm.stageOf(d) < 3) && !this.dryWarn) { this.dryWarn = true; this.say('有一格乾了，再澆一次水才會繼續長'); }
      if (this.ripeSaid && this.timer > 15 && !this.hinted) { this.hinted = true; const i = sc.farm.data.findIndex(d => d && d.crop); sc._ghost('up', sc.farm.plots[Math.max(0, i)]); }
    }
    if (n === 9 && this.pulse) { this.pulse.scale.setScalar(1 + Math.sin(t * 4) * .08); if (this.timer > 15 && !this.hinted) { this.hinted = true; sc._ghost('hold', LAYOUT.well); this.say('點一下鯨口井就好，我會帶你走過去'); } }
    if (n === 11 && sc.S.cabin.state === 'foundation' && this.timer > 15 && !this.hinted) { this.hinted = true; sc._ghost('hold', LAYOUT.cabin); this.say('按住大樑 2 秒不放，等我抓穩，再往上滑！'); }
  }
  screenPoint(name) {
    const [k, i] = name.split(':');
    if (k === 'orb') { const o = this.orbs?.[+i]; return o?.parent ? o.position.clone() : null; }
    if (k === 'firefly') { const f = this.flies?.[+i]; return f ? f.position.clone() : null; }
    if (k === 'flowers') return new THREE.Vector3(LAYOUT.flowers.x, this.sc.G, LAYOUT.flowers.z);
    if (k === 'seedbagGround') return new THREE.Vector3(LAYOUT.seedbag.x, this.sc.G + .3, LAYOUT.seedbag.z);
    return null;
  }
}
