// 島嶼場景：相機、角色、小噗、觸控判斷（§2.2）、物件互動、訂單、蓋房、存檔。
// 季節／暴風夜在 season.js，教學在 tutorial.js，設定日記在 diary.js。
import * as THREE from 'three';
import { Particles } from '../../core/particles.js';
import { Sky, DUSK } from './sky.js';
import { World, LAYOUT, proxy } from './world.js';
import { Farm } from './farm.js';
import { Season } from './season.js';
import { Tutorial } from './tutorial.js';
import { Diary } from './diary.js';
import { CROPS, ORDERS, ORDER_LIMIT, ORDER_FAST, ORDER_NEXT, CABIN_COST, CABIN_BUILD, DRIFT, WALK_SPEED, MAX_WALK, REACH, LEVELS } from './config.js';

const V1 = new THREE.Vector3(), V2 = new THREE.Vector3();
const NAMES = { wheat: '雲麥', radish: '泡泡蘿蔔', wood: '木材', stone: '石材', cotton: '雲棉', shell: '雲貝', rainCloud: '雨雲', radishSeed: '蘿蔔種子' };
const ITEM_MODEL = { wheat: 'wheat_item', radish: 'radish_item', wood: 'wood', stone: 'stone', cotton: 'cotton', shell: 'shell', rainCloud: 'raincloud' };

export default async function create(ctx) { const s = new IslandScene(ctx); return s; }

class IslandScene {
  constructor(ctx) {
    Object.assign(this, ctx);           // engine, assets, ui, audio, input, motion, store, data
    const S = this.S = ctx.data; const A = this.A = ctx.assets;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, .1, 900);
    this.sky = new Sky(this.scene, A);
    this.world = new World(this.scene, A);
    this.fx = new Particles(this.scene, A.tex);
    this.farm = new Farm(this.world.root, A, this.world, this.fx);
    this.farm.build(S.plots, S.whale.level >= 2);
    this.world.setExpanded(S.whale.level >= 2, true);
    this.G = this.world.ground;
    this.mixers = [];
    this._actors();
    this.cam = { yaw: .42, pitch: .62, zoom: 1, zoomTo: 1, gyroBase: 0, shake: 0, titleSpin: 0 };
    this.mode = 'title';                // title | play
    this.press = null; this.joy = null; this.walk = null; this.ringOpen = false; this.listeners = [];
    this.season = new Season(this); this.tutorial = new Tutorial(this); this.diary = new Diary(this);
    this._applyState();
    this.saveT = 0; this.saveDirty = 0;
    addEventListener('pagehide', () => this.saveNow('pagehide'));
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.saveNow('hidden'); });
    this.motion.on = (t, v) => this._motionAction(t, v);
    this._hooks();
  }

  // ───────────── 角色與物件 ─────────────
  _actors() {
    const A = this.A, G = this.G, L = LAYOUT, root = this.world.root;
    // 玩家
    const pl = this.player = new THREE.Group(); root.add(pl);
    const body = this.playerBody = A.clone('player'); pl.add(body);
    this.pMix = A.mixer(body, 'player', 0); this.pWalk = this.pMix?.actions && Object.values(this.pMix.actions)[0]; this.mixers.push(this.pMix);
    if (this.pWalk) { this.pWalk.play(); this.pWalk.weight = 0; }
    // 腰帶：小信封（設定日記捷徑）＋種子袋。C 版大頭從 0.66 m 開始，掛件放在腰帶高度（身體 0.11～0.66 m）兩側
    const env = this.envelope = A.clone('envelope'); env.scale.setScalar(.55); env.position.set(.39, .3, .1); env.rotation.set(0, -.5, .15); pl.add(env);
    const bag = this.hipBag = A.clone('seedbag'); bag.scale.setScalar(.38); bag.position.set(-.37, .27, .04); pl.add(bag);
    this.playerProxy = proxy(new THREE.CylinderGeometry(.46, .46, 1.7, 8), { type: 'player' }); this.playerProxy.position.y = .85; pl.add(this.playerProxy);
    this.envProxy = proxy(new THREE.SphereGeometry(.3, 8, 6), { type: 'envelope' }); this.envProxy.position.set(.5, .36, .12); pl.add(this.envProxy);
    this.world.pickables.push(this.envProxy, this.playerProxy);
    pl.position.set(this.S.player.x, G, this.S.player.z); pl.rotation.y = this.S.player.rot;
    // 小噗
    const pu = this.pu = A.clone('pu'); root.add(pu); this.mixers.push(A.mixer(pu, 'pu', 0));
    pu.position.copy(pl.position).add(V1.set(.9, 1.7, .3)); this.puTarget = null; this.puLook = null;
    // 對話雲錨點高度跟著小噗頭頂走（C 版大頭比舊版高 0.23 m，舊值 .55 是以頭頂 0.8 m 調的）
    pu.userData.sayH = .55 + (new THREE.Box3().setFromObject(A.models.pu).max.y - .8) + .25;
    // 雲鯨寶寶：在大雲鯨頭旁邊陪游（全景看得到雲鯨一家），Float 動畫＋上下飄
    const bw = this.babyWhale = A.clone('babywhale'); const WP = this.world.whale.position;
    bw.position.set(WP.x + 3.6, WP.y + 1.2, WP.z + 8.2); bw.scale.setScalar(1.4); root.add(bw); this.babyBase = bw.position.clone(); this.mixers.push(A.mixer(bw, 'babywhale', 0));
    // 蓬蓬＋訂單木牌
    const pp = this.pompom = A.clone('pompom'); pp.position.set(L.pompom.x, G, L.pompom.z); pp.rotation.y = .35; root.add(pp); this.mixers.push(A.mixer(pp, 'pompom', 0));
    this.world.obstacles.push({ x: L.pompom.x, z: L.pompom.z, r: .45 });
    const pprox = proxy(new THREE.CylinderGeometry(.75, .75, 2.6, 8), { type: 'pompom' }); pprox.position.set(L.pompom.x, G + 1.2, L.pompom.z); root.add(pprox); this.world.pickables.push(pprox);
    // 訂單木牌：約原尺寸 2 倍、舉在蓬蓬頭上、永遠轉向鏡頭；左邊放作物的 3D 小圖示，右邊大字「×N」
    const sign = this.sign = A.clone('ordersign'); root.add(sign);
    const sb = new THREE.Box3().setFromObject(A.models.ordersign); this.signH = sb.max.y - sb.min.y; this.signW = sb.max.x - sb.min.x;
    const ppTop = new THREE.Box3().setFromObject(A.models.pompom).max.y;
    this.SIGN_S = 2.4; this.signBaseY = G + ppTop - sb.min.y * this.SIGN_S - .1;
    sign.position.set(L.pompom.x, this.signBaseY, L.pompom.z); sign.visible = false;
    this.signCanvas = document.createElement('canvas'); this.signCanvas.width = 512; this.signCanvas.height = 320;
    this.signTex = new THREE.CanvasTexture(this.signCanvas); this.signTex.colorSpace = THREE.SRGBColorSpace; this.signTex.anisotropy = 8;
    const face = this.signFace = new THREE.Mesh(new THREE.PlaneGeometry(1, .625), new THREE.MeshBasicMaterial({ map: this.signTex, transparent: true, depthWrite: false }));
    const fw = this.signW * .9; face.position.set((sb.max.x + sb.min.x) / 2, sb.min.y + this.signH * .6, sb.max.z + .015); face.scale.setScalar(fw); sign.add(face);
    this.signIconAt = new THREE.Vector3(face.position.x - fw * .25, face.position.y + fw * .02, sb.max.z + .02); this.signIconSize = fw * .36; this.signIcon = null; this.signIconKey = null;
    // 雲鯨（吃東西動畫）
    this.whaleMix = A.mixer(this.world.whale, 'whale', 'Eat', { loop: false }); this.mixers.push(this.whaleMix);
    if (this.whaleMix) { const e = this.whaleMix.actions.Eat; e.stop(); this.eatAct = e; e.setLoop(THREE.LoopOnce, 1); e.clampWhenFinished = false; }
    // 教學用：地上的種子袋
    const sbg = this.groundBag = A.clone('seedbag'); sbg.position.set(L.seedbag.x, G, L.seedbag.z); sbg.visible = false; root.add(sbg);
    this.groundBagProxy = proxy(new THREE.SphereGeometry(.7, 8, 6), { type: 'seedbag' }); this.groundBagProxy.position.set(L.seedbag.x, G + .4, L.seedbag.z); root.add(this.groundBagProxy);
    // 漂流木
    const dr = this.drift = A.clone('drift'); dr.position.set(L.drift.x, G, L.drift.z); dr.visible = false; root.add(dr);
    this.driftProxy = proxy(new THREE.SphereGeometry(1.0, 8, 6), { type: 'drift' }); this.driftProxy.position.set(L.drift.x, G + .4, L.drift.z); root.add(this.driftProxy); this.world.pickables.push(this.groundBagProxy, this.driftProxy);
    // 點地面的發光小草標記
    this.mark = A.cloneUnique('grassmark', { shadow: false }); this.mark.visible = false; root.add(this.mark); this.markT = 0;
    // 準心螢火蟲（有開體感時才顯示）
    this.cross = A.cloneUnique('firefly', { shadow: false }); this.cross.scale.setScalar(.6); this.cross.visible = false; root.add(this.cross);
    this.crossLight = new THREE.PointLight('#ffe9a8', 0, 3); this.cross.add(this.crossLight);
    // 背包環（點自己）
    this.ring = new THREE.Group(); root.add(this.ring); this.ring.visible = false; this.ringItems = [];
    // 示範手勢的幽靈手
    this.ghost = A.cloneUnique('ghosthand', { shadow: false }); this.ghost.visible = false; root.add(this.ghost);
    this.ghost.traverse(m => { if (m.isMesh) { m.material.transparent = true; m.material.opacity = .7; m.material.depthTest = false; m.renderOrder = 20; } });
    this.ghostT = 0; this.ghostKind = null;
  }

  // 依存檔狀態擺好世界（讀檔後）
  _applyState() {
    const S = this.S, W = this.world;
    const c = S.cabin.state;
    W.foundation.visible = c === 'foundation' || c === 'raised' || c === 'building';
    W.beam.visible = c === 'foundation' || c === 'raised' || c === 'building';
    if (c === 'raised' || c === 'building') { W.beam.position.y = this.G + 2.4; W.beam.rotation.z = 0; }
    W.beamProxy.visible = c === 'foundation';
    W.cabin.visible = c === 'done'; W.lotGlow.visible = c === 'none';
    W.setCabinObstacle(c !== 'none');
    this.drift.visible = !!S.drift.waiting; this.driftProxy.visible = this.drift.visible;
    this._updateSign(true);
  }

  // ───────────── 事件 ─────────────
  on(fn) { this.listeners.push(fn); return () => this.listeners.splice(this.listeners.indexOf(fn), 1); }
  emit(type, data = {}) { for (const f of [...this.listeners]) f(type, data); }
  say(text, o = {}) { this.ui.say(text, { anchor: this.pu, ...o }); this.audio.play('bubble'); }

  // ───────────── 場景生命週期 ─────────────
  async enter(params = {}) {
    this.input.set({
      down: p => this._down(p), move: p => this._move(p), up: p => this._up(p), cancel: p => this._cancel(p), two: e => this._two(e),
      any: () => this.audio.unlock(),
    });
    if (this.mode === 'title') this._title();
  }
  exit() { this.saveNow('exit'); }
  resize(w, h) { this.camera.aspect = w / h; this.camera.fov = w / h < .7 ? 52 : 45; this.camera.updateProjectionMatrix(); this.fx.setScale(h * this.engine.dpr, this.camera.fov); this.diary.resize(w, h); }

  _title() {
    this.ui.title(true);
    const back = this.S.tutorial.step > 0 || this.S.tutorial.done;
    setTimeout(() => this.ui.tap(back ? '輕觸雲海，回到島上' : '輕觸雲海，開始'), 900);
    this.titleWait = true;
  }
  _startPlay() {
    this.titleWait = false; this.ui.title(false); this.ui.tap('');
    this.mode = 'play'; this.cam.zoomTo = 0; this.audio.play('whale');
    setTimeout(() => {
      if (!this.S.tutorial.done) this.tutorial.start();
      else { this.season.resume(); this._checkDrift(); }
    }, 1400);
  }

  // ───────────── 觸控（§2.2）─────────────
  _pick(x, y, extra = []) {
    const rc = this._rc || (this._rc = new THREE.Raycaster());
    rc.setFromCamera({ x: x / this.ui.w * 2 - 1, y: -(y / this.ui.h) * 2 + 1 }, this.camera);
    const list = [...this.world.pickables.filter(o => o.visible !== false && o.parent && this._visibleChain(o)), ...extra];
    const hits = rc.intersectObjects(list, false);
    // 角色自己優先度最低：鏡頭在背後時，手指點到角色身後的田／物件就算那個物件（點角色本身才開腰間種子圈）
    const picks = hits.map(h => h.object.userData.pick).filter(Boolean);
    let hit = picks[0]?.type === 'envelope' ? picks[0] : picks.find(k => k.type !== 'player' && k.type !== 'envelope') || picks[0] || null;
    // 地面
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.G); const gp = new THREE.Vector3();
    const ground = rc.ray.intersectPlane(pl, gp) ? gp : null;
    // 腰間信封後面的東西：信封只吃「點一下」，拖曳／長按交給它後面的田格（角色轉向鏡頭時信封常蓋在田上）
    const under = hit?.type === 'envelope' ? picks.find(k => k.type !== 'player' && k.type !== 'envelope') || null : null;
    return { hit, under, ground, ray: rc.ray };
  }
  _visibleChain(o) { for (let p = o; p; p = p.parent) if (p.visible === false && !p.userData?.pick) return false; return true; }
  _dynPickables() { return [...this.season.pickables(), ...this.tutorial.pickables(), ...this.ringItems.map(r => r.proxy)]; }
  _objPos(hit) {
    const L = LAYOUT;
    switch (hit.type) {
      case 'plot': { const p = this.farm.plots[hit.id]; return V2.set(p.x, this.G, p.z).clone(); }
      case 'pompom': return new THREE.Vector3(L.pompom.x, this.G, L.pompom.z);
      case 'well': return new THREE.Vector3(L.well.x, this.G, L.well.z);
      case 'silo': return new THREE.Vector3(L.silo.x, this.G, L.silo.z);
      case 'mailbox': return new THREE.Vector3(L.mailbox.x, this.G, L.mailbox.z);
      case 'lot': case 'beam': return new THREE.Vector3(L.cabin.x, this.G, L.cabin.z + 2.2);
      case 'drift': return new THREE.Vector3(L.drift.x, this.G, L.drift.z);
      case 'seedbag': return new THREE.Vector3(L.seedbag.x, this.G, L.seedbag.z);
      case 'crow': return hit.ref.obj.position.clone();
    }
    return null;
  }
  _reachOf(hit) { const p = this._objPos(hit); return p ? Math.hypot(p.x - this.player.position.x, p.z - this.player.position.z) : 99; }
  _gestureable(hit) {
    if (!hit) return false;
    if (hit.type === 'plot') return this._reachOf(hit) <= REACH + 1.2;
    if (hit.type === 'beam') return this.S.cabin.state === 'foundation' && this._reachOf(hit) <= 4.5;
    return false;
  }
  _down(p) {
    if (this.titleWait) return;
    if (this.diary.open) return this.diary.down(p);
    if (this.mode !== 'play' || this.locked) return;
    const pk = this._pick(p.x, p.y, this._dynPickables());
    this.press = { p, hit: pk.hit, under: pk.under, mode: null, sc: { dir: 0, anchor: p.x, n: 0, times: [] }, done: false, planted: new Set() };
  }
  _move(p) {
    if (this.diary.open) return this.diary.move(p);
    const pr = this.press; if (!pr || pr.p !== p) return;
    if (!pr.mode && p.moved > 12) {
      if (pr.under) { pr.hit = pr.under; pr.under = null; }
      if (this._gestureable(pr.hit)) pr.mode = 'gesture';
      else if (pr.hit?.type === 'beam' && this.S.cabin.state === 'foundation') pr.mode = 'gesture';
      else { pr.mode = 'joy'; this.joy = { cx: p.x0, cy: p.y0, x: p.x, y: p.y }; this.walk = null; this.emit('joystart'); }
    }
    if (pr.mode === 'joy') {
      const J = this.joy; let dx = p.x - J.cx, dy = p.y - J.cy, d = Math.hypot(dx, dy);
      if (d > 60) { J.cx = p.x - dx / d * 60; J.cy = p.y - dy / d * 60; dx = p.x - J.cx; dy = p.y - J.cy; d = 60; }
      J.dx = dx; J.dy = dy; J.d = d; this.ui.joy(true, J.cx, J.cy, dx, dy);
    }
    if (pr.mode === 'sow') {
      const pk = this._pick(p.x, p.y);
      if (pk.hit?.type === 'plot') this._sowAt(pk.hit.id, pr);
      else if (pk.ground) { const id = this.farm.nearest(pk.ground.x, pk.ground.z, .55); if (id != null) this._sowAt(id, pr); }
    }
    if (pr.mode === 'gesture' && !pr.done) this._gesture(pr, p);
    if (pr.mode === 'grip' && pr.gripped && p.y0 - p.y > 150) { pr.done = true; this._liftBeam(); }
  }
  _gesture(pr, p) {
    const hit = pr.hit; if (!hit) return;
    // 收成：點住熟作物往上滑 > 150 px（3×3 內熟的一起收）
    if (hit.type === 'plot' && p.y0 - p.y > 150 && Math.abs(p.x - p.x0) < 160 && this.farm.ripe(hit.id)) { pr.done = true; this._harvestAround(hit.id); return; }
    if (hit.type === 'beam' && this.S.cabin.state === 'foundation' && p.y0 - p.y > 150) {
      this.say('先按住大樑不放，等我抓穩另一頭喔！'); this._ghost('hold', LAYOUT.cabin); pr.done = true; return;
    }
    // 澆水：左右來回 3 次（每次 > 120 px，1.2 s 內）
    if (hit.type === 'plot') {
      // 每一「趟」從折返點量起；一趟超過 120 px 記一次，折返 > 25 px 才算換方向
      const sc = pr.sc, x = p.x;
      if (sc.leg == null) { sc.leg = p.x0; sc.ext = p.x0; sc.dir = 0; sc.counted = false; }
      if (!sc.dir) { if (Math.abs(x - sc.leg) > 10) { sc.dir = Math.sign(x - sc.leg); sc.ext = x; } }
      else if ((x - sc.ext) * sc.dir > 0) sc.ext = x;
      else if ((sc.ext - x) * sc.dir > 25) { sc.leg = sc.ext; sc.dir = -sc.dir; sc.ext = x; sc.counted = false; }
      if (sc.dir && !sc.counted && Math.abs(sc.ext - sc.leg) > 120) { sc.counted = true; sc.times.push(performance.now()); this.audio.play('tick'); }
      const now = performance.now(); sc.times = sc.times.filter(t => now - t < 1200);
      if (sc.times.length >= 3) { sc.times = []; this._waterAround(hit.id); }
    }
  }
  _up(p) {
    if (this.titleWait) { this.audio.unlock(); this._startPlay(); return; }
    if (this.diary.open) return this.diary.up(p);
    const pr = this.press; this.press = null;
    if (this.joy) { this.joy = null; this.ui.joy(false); }
    if (!pr || pr.p !== p) return;
    const dur = p.t - p.t0;
    if (!pr.mode && dur < 250 && p.moved < 12) this._tap(pr.hit, p);
    else if (!pr.mode && p.moved < 12 && dur < 600 && pr.hit) this._tap(pr.hit, p);   // 稍微按久一點也當點擊（還沒進長按）
    if (pr.mode === 'grip' && !pr.done) this._releaseGrip();
  }
  // 按住 > 500 ms 且沒動 → 長按類替代操作（撒種、扣住大樑），不生成搖桿
  _holdCheck() {
    const pr = this.press; if (!pr || pr.mode || pr.p.moved >= 12 || performance.now() - pr.p.t0 < 500) return;
    if (pr.under) { pr.hit = pr.under; pr.under = null; }
    const h = pr.hit; if (!h) return;
    if (h.type === 'plot' && this._reachOf(h) <= REACH + 1.2) {
      if (!this._canSow()) { pr.mode = 'none'; this.say('蘿蔔種子用完了，兩指左右滑可以換回雲麥'); return; }
      pr.mode = 'sow'; this._sowAt(h.id, pr); this.emit('sowstart');
    } else if (h.type === 'beam' && this.S.cabin.state === 'foundation' && this._reachOf(h) <= 4.5) this._startGrip(pr);
  }
  _cancel(p) { if (this.diary.open) return this.diary.up(p); this.press = null; if (this.joy) { this.joy = null; this.ui.joy(false); } }
  _two(e) {
    if (this.diary.open || this.mode !== 'play') return;
    if (e.type === 'drag') { this.cam.yaw -= e.dx / 100 * (Math.PI / 6); this.cam.zoomTo = THREE.MathUtils.clamp(this.cam.zoomTo + e.dy / 420, 0, 1); this.emit('look'); }
    if (e.type === 'zoom') this.cam.zoomTo = THREE.MathUtils.clamp(this.cam.zoomTo + e.d / 900, 0, 1);
    if (e.type === 'swipe') this._switchSeed(e.dir);
    if (e.type === 'tap') { this.motion.recalibrate(); this.cam.gyroBase = this.cam.yaw; this.fx.burst('sparkle', V1.copy(this.player.position).setY(this.G + 1.2), { n: 10, speed: 1.2, up: .5, g: 0, life: .6, size: .25 }); }
  }

  _tap(hit, p) {
    this.audio.play('tap');
    if (this.ringOpen && hit?.type !== 'ring') this._closeRing();
    if (hit && this.tutorial.tap(hit)) return;        // 教學攔截（顏色球、螢火蟲）
    if (!hit) return this._tapGround(p);
    switch (hit.type) {
      case 'player': return this.ringOpen ? this._closeRing() : this._openRing();
      case 'ring': return this._ringTap(hit);
      case 'envelope': return this.diary.show(this.envelope);
      case 'mailbox': return this.diary.show(this.world.mailbox);
      case 'crow': return this.season.shoo(hit.ref, 'tap');
      case 'whale': return this.season.tapWhale();
      case 'plot': return this._walkToObj(hit, .9);
      case 'pompom': return this._walkToObj(hit, 1.3, () => this._deliver());
      case 'well': return this._walkToObj(hit, 1.4, () => this._feed());
      case 'silo': return this._walkToObj(hit, 1.6, () => this._buySeed());
      case 'drift': return this._walkToObj(hit, 1.0, () => this._pickDrift());
      case 'lot': return this._walkToObj(hit, .2, () => this._placeFoundation());
      case 'beam': return this._walkToObj(hit, .2, () => { if (this.S.cabin.state === 'foundation') { this.say('按住大樑，我抬另一頭！'); this._ghost('hold', LAYOUT.cabin); } });
      case 'seedbag': return this._walkToObj(hit, .9);
      default: return this._tapGround(p);
    }
  }
  _tapGround(p) {
    const pk = this._pick(p.x, p.y); if (!pk.ground) return;
    const g = pk.ground; if (!this.world.walkable(g.x, g.z)) { const d = Math.hypot(g.x, g.z); if (d > 9 && !this.world.expanded) return; this.world.resolve(g); }
    this._walkTo(g.x, g.z);
    this.mark.position.set(g.x, this.G + .01, g.z); this.mark.visible = true; this.markT = .8; this.mark.scale.setScalar(.2);
    this.emit('tapground', { x: g.x, z: g.z });
  }
  _walkTo(x, z, onArrive, face) {
    const P = this.player.position; let dx = x - P.x, dz = z - P.z; const d = Math.hypot(dx, dz);
    if (d > MAX_WALK) { x = P.x + dx / d * MAX_WALK; z = P.z + dz / d * MAX_WALK; }
    this.walk = { x, z, onArrive, face, stuck: 0, last: d };
  }
  // 走到物件前方 stop 公尺處並面向它；到了才執行 onArrive
  _walkToObj(hit, stop, onArrive) {
    const o = this._objPos(hit); if (!o) return;
    const P = this.player.position; let dx = P.x - o.x, dz = P.z - o.z; const d = Math.hypot(dx, dz) || 1;
    const r = hit.type === 'silo' ? 1.2 : hit.type === 'well' ? .95 : hit.type === 'pompom' ? .5 : 0;
    if (d <= r + stop + .35) { this.walk = null; this._face(o); onArrive?.(); return; }
    const tx = o.x + dx / d * (r + stop), tz = o.z + dz / d * (r + stop);
    this._walkTo(tx, tz, onArrive, o);
  }
  _face(o) { this.idleT = 0; const P = this.player.position; this.player.rotation.y = Math.atan2(o.x - P.x, o.z - P.z); }

  // ───────────── 種田動作 ─────────────
  _canSow() { return this.S.hand === 'wheat' || this.S.inv.radishSeed > 0; }
  _sowAt(id, pr) {
    if (pr.planted.has(id)) return; pr.planted.add(id);
    const P = this.player.position, c = this.farm.plots[id]; if (Math.hypot(c.x - P.x, c.z - P.z) > REACH + 2) return;
    if (this.S.hand === 'radish' && this.S.inv.radishSeed <= 0) { this.say('蘿蔔種子用完了，雲麥種子要多少有多少喔'); return; }
    const fast = this.tutorial.fastGrow();
    if (this.farm.plant(id, this.S.hand, fast)) {
      if (this.S.hand === 'radish') this.S.inv.radishSeed--;
      this.S.stats.planted++; this.audio.play('plant'); this.emit('plant', { id }); this.dirty();
    }
  }
  _waterAround(id) {
    const ids = this.farm.around(id); ids.forEach(i => this.farm.water(i));
    this.audio.play('water'); this.emit('water', { ids }); this.dirty();
    const p = this.farm.plots[id]; this.ui.float('澆水！', V1.set(p.x, this.G + 1, p.z), { cls: 's' });
  }
  _harvestAround(id) {
    const got = {}; let at = null;
    for (const i of this.farm.around(id)) { const r = this.farm.harvest(i); if (r) { got[r.crop] = (got[r.crop] || 0) + r.n; at = at || r.at; this.S.inv[r.crop] += r.n; this.S.stats.harvested += r.n; this._flyItem(r.crop, r.at); } }
    if (!at) return;
    this.audio.play('harvest'); this.emit('harvest', { got }); this.dirty();
    Object.entries(got).forEach(([k, n], j) => this.ui.float(`+${n} ${NAMES[k]}`, V1.copy(at).setY(this.G + 1.2 + j * .35), { cls: 'b' }));
  }
  // 作物模型飛進角色懷裡
  _flyItem(kind, from, to) {
    const m = this.A.clone(ITEM_MODEL[kind] || 'wheat_item', { shadow: false }); m.scale.setScalar(.6); m.position.copy(from); this.world.root.add(m);
    this.flying = this.flying || []; this.flying.push({ m, from: from.clone(), to, t: 0, dur: .6 + Math.random() * .2 });
  }
  _switchSeed(dir) {
    const opts = ['wheat', 'radish']; let i = opts.indexOf(this.S.hand); i = (i + (dir || 1) + opts.length) % opts.length; this._setHand(opts[i]);
  }
  _setHand(k) {
    this.S.hand = k; this.audio.play('pop'); this.emit('seed', { hand: k });
    const txt = k === 'wheat' ? '手上：雲麥種子' : `手上：蘿蔔種子 ×${this.S.inv.radishSeed}`;
    this.ui.float(txt, V1.copy(this.player.position).setY(this.G + 2.1), { cls: 's' });
    this.fx.burst('seed', V1.copy(this.player.position).setY(this.G + .8), { n: 8, speed: .8, up: 1.5, g: 5, life: .7, size: .22 });
  }

  // 體感動作 → 準心目標
  _motionAction(type, v) {
    if (this.mode !== 'play' || this.diary.open || this.joy) return;
    this.motionLog = this.motionLog || []; this.motionLog.push(type); if (this.motionLog.length > 40) this.motionLog.shift();
    if (type === 'hint') {   // 有感應到、還不夠力：準心下灑一點小水花，越接近門檻水花越多
      if (this.S.settings.alt.water === false) return;
      const p = this.cross.visible ? this.cross.position : this.player.position;
      this.fx.burst('water', V1.copy(p).setY(this.G + .9), { n: Math.round(2 + Math.min(1, v) * 6), speed: .9, up: 1.6, g: 9, life: .5, size: .2, spread: .3 });
      this.crossKick = 1; return;
    }
    const al = this.S.settings.alt; const t = this._crossTarget();
    if (type === 'water' && al.water !== false && t?.type === 'plot') return this._waterAround(t.id);
    if (type === 'harvest' && t?.type === 'plot' && this.farm.ripe(t.id)) return this._harvestAround(t.id);
    if (type === 'sow' && t?.type === 'plot' && this._canSow()) return this._sowAt(t.id, { planted: new Set() });
    if (type === 'shoo') { const c = this.season.crowNearCross(this.camera); if (c) return this.season.shoo(c, 'motion'); }
    if (type === 'pour' && Math.hypot(this.player.position.x - LAYOUT.well.x, this.player.position.z - LAYOUT.well.z) < 3) return this._feed();
    if (type === 'grip' && this.S.cabin.state === 'foundation' && t?.type === 'beam') { this.beamGripped = true; this.say('抓穩了！往上抬！'); }
    if (type === 'lift' && this.beamGripped) return this._liftBeam();
  }
  _crossTarget() {
    const pk = this._pick(this.ui.w / 2, this.ui.h / 2);
    if (pk.hit && this._reachOf(pk.hit) <= REACH) return pk.hit;
    if (pk.ground) { const id = this.farm.nearest(pk.ground.x, pk.ground.z, .55); if (id != null && Math.hypot(pk.ground.x - this.player.position.x, pk.ground.z - this.player.position.z) <= REACH) return { type: 'plot', id }; }
    return null;
  }

  // ───────────── 餵雲鯨、訂單、種子倉、漂流木 ─────────────
  _keepForOrder(kind) { const o = this.S.order; return o ? (o.need[kind] || 0) : 0; }
  _feed() {
    const inv = this.S.inv; let full = 0; const fed = {};
    for (const k of ['wheat', 'radish']) {
      const keep = Math.min(inv[k], this._keepForOrder(k) || (k === 'wheat' ? this.tutorial.keepWheat() : 0));
      const n = inv[k] - keep; if (n <= 0) continue;
      inv[k] -= n; fed[k] = n; full += n * CROPS[k].full;
      for (let i = 0; i < Math.min(n, 6); i++) setTimeout(() => this._flyItem(k, V1.copy(this.player.position).setY(this.G + 1.1), new THREE.Vector3(LAYOUT.well.x, this.G + .6, LAYOUT.well.z)), i * 90);
    }
    if (!full) { this.say(this.S.order ? '籃子裡的要留給蓬蓬的訂單喔，再去收一些吧' : '籃子空空的，先去收成吧'); return; }
    setTimeout(() => {
      this.S.whale.fullness += full; this.S.season.fed += full;
      this.eatAct?.reset().play(); this.audio.play('eat'); setTimeout(() => this.audio.play('whale'), 600);
      this.fx.burst('puff', this._blowhole(), { n: 14, speed: 1.2, up: 3, g: -.5, life: 1.6, size: 1.2, sizeEnd: 2.2 });
      this.ui.float(`雲鯨飽度 +${full}`, V1.set(LAYOUT.well.x, this.G + 1.6, LAYOUT.well.z), { cls: 'b' });
      this.emit('feed', { fed, full }); this._checkLevel(); this.dirty(true);
    }, 650);
  }
  _blowhole() { const w = this.world.whale.position; return V2.set(w.x, w.y + 2.7, w.z + 8.6).clone(); }
  newOrder(o) {
    const pick = o || ORDERS[this.S.stats.ordersTotal % ORDERS.length];
    this.S.order = { need: { ...pick.need }, reward: { ...pick.reward }, age: 0 };
    this.audio.play('wood'); this.signPop = 1; this._updateSign(true); this.dirty();
  }
  _deliver() {
    const o = this.S.order;
    if (!o) { this.say('蓬蓬還在想要做什麼麵包'); return; }
    const inv = this.S.inv, lack = Object.entries(o.need).filter(([k, n]) => inv[k] < n);
    if (lack.length) { this.say(`蓬蓬要 ${lack.map(([k, n]) => `${NAMES[k]} ×${n}`).join('、')}，還差 ${lack.map(([k, n]) => n - inv[k]).join('、')} 個`); return; }
    for (const [k, n] of Object.entries(o.need)) inv[k] -= n;
    const fast = o.age <= ORDER_FAST && !o.tutorial; const mult = fast ? 1.5 : 1; const got = {};
    for (const [k, n] of Object.entries(o.reward)) { const v = Math.ceil(n * mult); inv[k] += v; got[k] = v; }
    this.S.order = null; this.S.stats.ordersTotal++; this.S.season.orders++; this.orderWait = ORDER_NEXT;
    this.audio.play('coin'); this.audio.play('harvest');
    const at = V1.set(LAYOUT.pompom.x, this.G + 2.2, LAYOUT.pompom.z).clone();
    this.fx.burst('sparkle', at, { n: 30, speed: 2.5, up: 2.5, g: 3, life: 1.2, size: .45, color: [1, .9, .6] });
    Object.entries(got).forEach(([k, v], j) => this.ui.float(`+${v} ${NAMES[k]}`, at.clone().setY(at.y + j * .4), { cls: 'b', life: 1.8 }));
    if (fast) this.ui.float('準時加成 ×1.5', at.clone().setY(at.y + 1.1), { cls: 's', life: 2 });
    this.pompomHop = 1; this._updateSign(true); this.emit('deliver', { got }); this.dirty(true);
  }
  _buySeed() {
    const inv = this.S.inv;
    if (inv.shell < CROPS.radish.price) { this.say(`泡泡蘿蔔種子一顆 ${CROPS.radish.price} 雲貝，交蓬蓬的訂單可以拿到雲貝喔`); return; }
    inv.shell -= CROPS.radish.price; inv.radishSeed++; this.audio.play('coin');
    this.ui.float('+1 蘿蔔種子', V1.set(LAYOUT.silo.x, this.G + 2.4, LAYOUT.silo.z), { cls: 'b' });
    this.ui.float(`-${CROPS.radish.price} 雲貝`, V1.set(LAYOUT.silo.x, this.G + 1.9, LAYOUT.silo.z), { cls: 's' });
    this.emit('buy'); this.dirty();
  }
  _checkDrift() {
    const today = new Date().toLocaleDateString('sv');
    if (this.S.tutorial.done && this.S.drift.lastDay !== today && !this.S.drift.waiting) { this.S.drift.waiting = true; this.S.drift.lastDay = today; this.S.drift.gift = { ...DRIFT }; this.drift.visible = true; this.driftIn = 1; this.dirty(); setTimeout(() => this.say('西邊漂來一捆漂流木，去撿吧！'), 2500); }
  }
  spawnDrift(gift) { this.S.drift.waiting = true; this.S.drift.gift = { ...gift }; this.drift.visible = true; this.driftIn = 1; }
  _pickDrift() {
    if (!this.S.drift.waiting) return;
    const g = this.S.drift.gift || DRIFT; this.S.drift.waiting = false; this.drift.visible = false;
    const at = V1.set(LAYOUT.drift.x, this.G + 1, LAYOUT.drift.z).clone();
    Object.entries(g).forEach(([k, n], j) => { this.S.inv[k] += n; this.ui.float(`+${n} ${NAMES[k]}`, at.clone().setY(at.y + j * .38), { cls: j ? 's' : 'b', life: 1.9 }); this._flyItem(k, at, null); });
    this.audio.play('wood'); this.fx.burst('chip', at, { n: 16, speed: 2, up: 2, g: 7, life: .9, size: .25 });
    this.emit('drift', { g }); this.dirty(true);
  }
  // ───────────── 蓋小木屋（地基 → 抬樑 → 自動施工 20 s）─────────────
  _placeFoundation() {
    const c = this.S.cabin, inv = this.S.inv;
    if (c.state === 'done') { this.say('這是我們的小木屋，蓬蓬說晚上要來喝茶'); return; }
    if (c.state !== 'none') return;
    const lack = Object.entries(CABIN_COST).filter(([k, n]) => inv[k] < n);
    if (lack.length) { this.say(`蓋小木屋要 ${CABIN_COST.wood} 木材、${CABIN_COST.stone} 石材，還差 ${lack.map(([k, n]) => `${NAMES[k]} ${n - inv[k]}`).join('、')}`); return; }
    for (const [k, n] of Object.entries(CABIN_COST)) inv[k] -= n;
    c.state = 'foundation'; this._applyState(); this.audio.play('build');
    const at = V1.set(LAYOUT.cabin.x, this.G + .4, LAYOUT.cabin.z).clone();
    this.fx.burst('dust', at, { n: 24, speed: 2.5, up: .8, g: 1, life: 1.2, size: 1, sizeEnd: 1.8, spread: 3 });
    this.world.foundation.scale.set(1, .01, 1); this.foundGrow = 1;
    this.emit('foundation'); this.dirty(true);
    this.say('地基好了！大樑要兩個人抬——你按住一頭，我抬另一頭');
  }
  _startGrip(pr) {
    pr.mode = 'grip'; pr.gripT = 0; this.gripping = pr; this.puTarget = new THREE.Vector3(LAYOUT.cabin.x + 1.6, this.G + 1.1, LAYOUT.cabin.z + .9);
    this.say('嘿咻……抓穩囉', { ms: 2000 });
  }
  _releaseGrip() { if (this.gripping && !this.gripping.done) { this.say('手放開了，再按住一次'); } this.gripping = null; this.puTarget = null; this.beamGripped = false; }
  _liftBeam() {
    const c = this.S.cabin; if (c.state !== 'foundation') return;
    c.state = 'raised'; c.t = 0; this.gripping = null; this.beamGripped = false; this.world.beamProxy.visible = false;
    this.beamLift = 0; this.audio.play('lift'); this.say('一、二、起——！', { ms: 1800 });
    this.emit('lift'); this.dirty(true);
    setTimeout(() => { c.state = 'building'; c.t = 0; this.puTarget = null; this.dirty(); }, 1500);
  }

  // ───────────── 背包環（點自己）─────────────
  _openRing() {
    this._closeRing(); this.ringOpen = true; this.ring.visible = true; this.ringT = 0; this.ringLife = 8;
    const inv = this.S.inv;
    const items = [['seed:wheat', 'wheat_0', '∞'], ['seed:radish', 'radish_0', `${inv.radishSeed}`],
      ...['wheat', 'radish', 'wood', 'stone', 'shell', 'cotton', 'rainCloud'].filter(k => inv[k] > 0 || ['wheat', 'wood', 'shell'].includes(k)).map(k => [k, ITEM_MODEL[k], `${inv[k]}`])];
    items.forEach(([key, model, cnt], i) => {
      const g = new THREE.Group(); const m = this.A.clone(model, { shadow: false }); const b = new THREE.Box3().setFromObject(m); const s = .42 / Math.max(.05, b.max.y - b.min.y, b.max.x - b.min.x);
      m.scale.setScalar(s); m.position.y = -b.min.y * s - .2; g.add(m);
      const px = proxy(new THREE.SphereGeometry(.33, 8, 6), { type: 'ring', key }); g.add(px);
      g.userData = { a: i / items.length * Math.PI * 2, key }; this.ring.add(g);
      this.ringItems.push({ g, proxy: px, key });
      this.ui.label('ring:' + key, (key.startsWith('seed:') ? (key === 'seed:wheat' ? '雲麥種子 ' : '蘿蔔種子 ') : NAMES[key] + ' ') + cnt, g, .45);
    });
    this.audio.play('pop'); this.emit('ring');
  }
  _closeRing() { this.ringOpen = false; this.ring.visible = false; for (const r of this.ringItems) this.ring.remove(r.g); this.ringItems = []; this.ui.unlabelPrefix('ring:'); }
  _ringTap(hit) {
    if (hit.key === 'seed:wheat') this._setHand('wheat');
    else if (hit.key === 'seed:radish') { if (this.S.inv.radishSeed > 0) this._setHand('radish'); else this.say('還沒有蘿蔔種子，種子倉可以用雲貝買'); }
    else this.say(`${NAMES[hit.key]}：${this.S.inv[hit.key]}`);
    this.ringLife = this.ringT + 4;
  }

  // ───────────── 示範手勢（失敗提示的幽靈手）─────────────
  _ghost(kind, at) { this.ghostKind = kind; this.ghostT = 0; this.ghostAt = at ? new THREE.Vector3(at.x, this.G, at.z) : null; this.ghost.visible = !!kind; }

  // ───────────── 等級 ─────────────
  _checkLevel() {
    const W = this.S.whale; if (W.level < 2 && W.fullness >= LEVELS[1]) { W.level = 2; this.expandAnim = 0; this.world.setExpanded(true); this.world.expand.position.y = -10; this.audio.play('level'); this.say('雲鯨長大了！東邊的雲裡長出新的土地！', { ms: 5000 }); this.emit('level'); this.dirty(true); }
  }

  // ───────────── 存檔 ─────────────
  dirty(soon) { this.saveDirty = soon ? Math.min(this.saveDirty || 99, 1.2) : (this.saveDirty || 4); }
  saveNow(why) {
    if (this.mode === 'title' && why !== 'force') return false;
    const P = this.player.position; Object.assign(this.S.player, { x: +P.x.toFixed(2), z: +P.z.toFixed(2), rot: +this.player.rotation.y.toFixed(2) });
    this.S.stats.saves++; const ok = this.store.save(this.S); this.saveDirty = 0; this.saveT = 0;
    if (ok && why !== 'pagehide' && why !== 'hidden') { this.fx.burst('puff', this._blowhole(), { n: 8, speed: .6, up: 2.2, g: -.3, life: 1.6, size: 1, sizeEnd: 1.9 }); this.audio.play('puff'); this.lastPuff = performance.now(); }
    window.__game && (window.__game.lastSave = Date.now());
    return ok;
  }

  // ───────────── 每幀 ─────────────
  update(dt, t) {
    this.t = t;
    for (const m of this.mixers) m?.update(dt);
    this._holdCheck();
    this._updatePlayer(dt, t); this._updatePu(dt, t); this._updateCamera(dt, t);
    this.farm.update(dt, t); this.season.update(dt, t); this.tutorial.update(dt, t); this.diary.update(dt, t);
    this._updateWorld(dt, t);
    this.fx.update(dt); this.ui.update(dt, this.camera);
    if (this.mode === 'play') {
      this.saveT += dt; if (this.saveT > 30) this.saveNow('auto');
      if (this.saveDirty) { this.saveDirty -= dt; if (this.saveDirty <= 0) this.saveNow('event'); }
    }
  }
  _updatePlayer(dt, t) {
    const P = this.player.position; let vx = 0, vz = 0, speed = 0;
    if (this.joy && this.joy.d > 8) {
      const J = this.joy; const d = J.d; speed = d < 25 ? .5 : .5 + (Math.min(d, 60) - 25) / 35 * (WALK_SPEED - .5);
      const fx = J.dx / d, fy = J.dy / d; const y = this.cam.yaw;
      // 螢幕上＝相機前方
      vx = (fx * Math.cos(y) + fy * Math.sin(y)); vz = (-fx * Math.sin(y) + fy * Math.cos(y));
      if (this._nearPlotAhead(vx, vz) && this._canSow()) speed = Math.min(speed, 1.0);
      vx *= speed; vz *= speed; this.walk = null; this.joyMoved = (this.joyMoved || 0) + speed * dt;
    } else if (this.walk) {
      const W = this.walk; const dx = W.x - P.x, dz = W.z - P.z, d = Math.hypot(dx, dz);
      if (d < .08) { this.walk = null; if (W.face) this._face(W.face); W.onArrive?.(); this.emit('arrive'); }
      else { speed = Math.min(WALK_SPEED, d * 4 + .3); vx = dx / d * speed; vz = dz / d * speed; W.stuck = (W.last - d < dt * .3) ? W.stuck + dt : 0; W.last = d; if (W.stuck > .6) { this.walk = null; if (W.face) this._face(W.face); if (Math.hypot(dx, dz) < 1.4) W.onArrive?.(); } }
    }
    this.vel = this.vel || new THREE.Vector2(); const k = 1 - Math.exp(-dt / .07); this.vel.x += (vx - this.vel.x) * k; this.vel.y += (vz - this.vel.y) * k;
    const sp = this.vel.length();
    if (sp > .02) { P.x += this.vel.x * dt; P.z += this.vel.y * dt; this.world.resolve(P); const target = Math.atan2(this.vel.x, this.vel.y); let dr = target - this.player.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); this.player.rotation.y += dr * Math.min(1, dt * 12); }
    P.y = this.G;
    // 站著不動一會兒：轉成斜對鏡頭（3/4 側臉），俯視也看得到臉；有動作在做時不轉
    const busy = this.walk || this.gripping || this.press || (this.joy && this.joy.d > 8);
    this.idleT = (sp < .05 && !busy) ? (this.idleT || 0) + dt : 0;
    if (this.idleT > 1.2) { const c = this.camera.position, ta = Math.atan2(c.x - P.x, c.z - P.z) - .5; let dr = ta - this.player.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); this.player.rotation.y += dr * Math.min(1, dt * 3); }
    if (this.pWalk) { this.pWalk.weight = Math.min(1, sp / .6); this.pWalk.timeScale = .4 + sp / WALK_SPEED * .9; }
    this.playerBody.position.y = sp < .05 ? Math.sin(t * 2.2) * .012 : 0;
    this.stepAcc = (this.stepAcc || 0) + sp * dt; if (this.stepAcc > .55) { this.stepAcc = 0; this.audio.play('step'); if (Math.random() < .5) this.fx.burst('dust', V1.copy(P).setY(this.G + .05), { n: 1, speed: .2, up: .3, g: 0, life: .5, size: .35 }); }
  }
  _nearPlotAhead(vx, vz) { const P = this.player.position; const l = Math.hypot(vx, vz) || 1; return this.farm.nearest(P.x + vx / l * .5, P.z + vz / l * .5, .55) != null; }
  _updatePu(dt, t) {
    const pu = this.pu, P = this.player.position;
    const tgt = this.puTarget ? V1.copy(this.puTarget) : V1.set(P.x + Math.cos(this.cam.yaw) * .85, this.G + 1.75 + Math.sin(t * 2) * .08, P.z - Math.sin(this.cam.yaw) * .85);
    pu.position.lerp(tgt, 1 - Math.exp(-dt * (this.puTarget ? 3 : 4)));
    const look = this.puLook || this.camera.position; const a = Math.atan2(look.x - pu.position.x, look.z - pu.position.z);
    let dr = a - pu.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); pu.rotation.y += dr * Math.min(1, dt * 5);
  }
  _updateCamera(dt, t) {
    const C = this.cam, P = this.player.position;
    if (this.mode === 'title') C.yaw += dt * .06;
    // 陀螺儀看四周（有開才用）：相對校正方向，加在手指轉的視角上
    let yaw = C.yaw;
    if (this.motion.granted && this.S.settings.alt.look !== false && this.mode === 'play') yaw += THREE.MathUtils.degToRad(this.motion.lookYaw());
    this.camYaw = yaw;
    C.zoom += (C.zoomTo - C.zoom) * (1 - Math.exp(-dt * (this.mode === 'title' ? 1 : 2.4)));
    const z = C.zoom, ez = z * z * (3 - 2 * z);
    const far = 27 * Math.max(1, .78 / Math.max(.3, this.camera.aspect)), dist = 9.5 + (far - 9.5) * ez, pitch = .62 + (.5 - .62) * ez;
    const fwdX = -Math.sin(yaw), fwdZ = -Math.cos(yaw);
    const tx = THREE.MathUtils.lerp(P.x + fwdX * 1.6, 0, ez), tz = THREE.MathUtils.lerp(P.z + fwdZ * 1.6, 1.5, ez), ty = THREE.MathUtils.lerp(this.G + .6, -2.6, ez);
    const cp = this.camera.position;
    cp.set(tx + Math.sin(yaw) * Math.cos(pitch) * dist, ty + Math.sin(pitch) * dist, tz + Math.cos(yaw) * Math.cos(pitch) * dist);
    if (C.shake > 0) { C.shake = Math.max(0, C.shake - dt * 1.5); const s = C.shake * C.shake * .25; cp.x += (Math.random() - .5) * s; cp.y += (Math.random() - .5) * s; }
    this.camera.lookAt(tx, ty, tz);
    this.sky.update(dt, V1.set(cp.x, 0, cp.z));
  }
  _updateWorld(dt, t) {
    const W = this.world, S = this.S;
    if (this.babyWhale) { const b = this.babyWhale; b.position.y = this.babyBase.y + Math.sin(t * .9 + 1) * .18; const c = this.camera.position; b.rotation.y = Math.atan2(c.x - b.position.x, c.z - b.position.z) * .6; }
    W.whale.position.y = W.whaleBase.y + Math.sin(t * .5) * .12; W.whale.rotation.z = Math.sin(t * .35) * .015 + (this.whaleRoll || 0);
    W.root.position.y = Math.sin(t * .5) * .12 * 0;   // 島固定（避免角色抖動），只有雲鯨呼吸
    if (this.markT > 0) { this.markT -= dt; this.mark.scale.setScalar(.6 + (.8 - this.markT) * .8); if (this.markT <= 0) this.mark.visible = false; }
    // 準心螢火蟲
    const showCross = this.motion.granted && this.mode === 'play' && !this.diary.open;
    this.cross.visible = showCross;
    if (showCross) { const pk = this._pick(this.ui.w / 2, this.ui.h / 2); if (pk.ground) { this.cross.position.lerp(V1.copy(pk.ground).setY(this.G + .6 + Math.sin(t * 3) * .05), .4); } const br = .5 + .5 * Math.sin(t * 2.6); this.crossKick = Math.max(0, (this.crossKick || 0) - .05); this.crossLight.intensity = .7 + br * 1.3 + this.crossKick * 2; this.cross.scale.setScalar(.6 * (1 + br * .12 + this.crossKick * .25)); }
    // 地基長出來
    if (this.foundGrow > 0) { this.foundGrow = Math.max(0, this.foundGrow - dt * 1.6); const u = 1 - this.foundGrow; W.foundation.scale.set(1, Math.max(.01, 1 - Math.pow(1 - u, 3) * 1 + Math.sin(u * Math.PI) * .15), 1); }
    // 抬樑：按住 2.0 s 扣住（§2.3 #11），小噗在另一頭
    const g = this.gripping;
    if (g && !g.done) {
      g.gripT += dt; const u = Math.min(1, g.gripT / 2);
      W.beam.position.y = this.G + .45 + u * .25 + Math.sin(t * 30) * .01 * (1 - u); W.beam.rotation.z = (1 - u) * .05 * Math.sin(t * 9);
      if (!g.gripped && g.gripT >= 2) { g.gripped = true; this.audio.play('bud'); this.say('抓穩了！手指往上滑，一起抬！', { ms: 3000 }); this.emit('gripped'); this._ghost('up', LAYOUT.cabin); }
      if (Math.random() < dt * 8) this.fx.burst('sparkle', V1.set(LAYOUT.cabin.x + (Math.random() - .5) * 2.6, this.G + .8, LAYOUT.cabin.z + .9), { n: 1, speed: .3, up: .6, g: 0, life: .6, size: .22 });
    } else if (S.cabin.state === 'foundation') { W.beam.position.y += (this.G + .45 - W.beam.position.y) * Math.min(1, dt * 6); }
    if (this.beamLift != null) { this.beamLift += dt; const u = Math.min(1, this.beamLift / 1.2); W.beam.position.y = this.G + .7 + (2.4 - .7) * (1 - Math.pow(1 - u, 3)); if (u >= 1) { this.beamLift = null; this.audio.play('wood'); this.fx.burst('dust', V1.set(LAYOUT.cabin.x, this.G + 2.4, LAYOUT.cabin.z + .9), { n: 12, speed: 1.5, up: .3, g: 1, life: 1, size: .8 }); } }
    // 自動施工 20 s
    if (S.cabin.state === 'building') {
      S.cabin.t += dt; this.buildTick = (this.buildTick || 0) + dt;
      if (this.buildTick > .45) { this.buildTick = 0; this.audio.play('wood'); this.fx.burst('chip', V1.set(LAYOUT.cabin.x + (Math.random() - .5) * 3, this.G + .5 + Math.random() * 2, LAYOUT.cabin.z + (Math.random() - .5) * 2.5), { n: 3, speed: 1.4, up: 1.6, g: 7, life: .7, size: .2 }); }
      if (S.cabin.t >= CABIN_BUILD) { S.cabin.state = 'done'; this._applyState(); this.cabinPop = 1; this.audio.play('level'); this.fx.burst('sparkle', V1.set(LAYOUT.cabin.x, this.G + 2.5, LAYOUT.cabin.z), { n: 50, speed: 3.5, up: 3, g: 2, life: 1.6, size: .5 }); this.fx.burst('dust', V1.set(LAYOUT.cabin.x, this.G + .4, LAYOUT.cabin.z), { n: 20, speed: 3, up: .5, g: 0, life: 1.4, size: 1.3, sizeEnd: 2.2, spread: 3 }); this.say('小木屋蓋好了！', { ms: 3000 }); this.emit('built'); this.dirty(true); }
    }
    if (this.cabinPop > 0) { this.cabinPop = Math.max(0, this.cabinPop - dt * 1.5); const s = 1 + Math.sin(this.cabinPop * Math.PI) * .12; W.cabin.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s)); }
    // 漂流木從雲海漂進來
    this.driftProxy.visible = this.drift.visible;
    if (this.driftIn > 0) { this.driftIn = Math.max(0, this.driftIn - dt * .5); const u = this.driftIn; this.drift.position.set(LAYOUT.drift.x - u * 5, this.G - u * 1.2 + Math.sin(t * 2) * .03, LAYOUT.drift.z); } else if (this.drift.visible) this.drift.position.y = this.G + Math.sin(t * 2) * .03;
    // 訂單
    const o = S.order;
    if (o && this.mode === 'play' && !this.diary.open) { if (!o.tutorial) o.age += dt; if (o.age > ORDER_LIMIT) { S.order = null; this.orderWait = 3; this.say('蓬蓬換了一張新的訂單'); } this._updateSign(); }
    if (!o && this.orderWait != null && this.season.ordersOpen()) { this.orderWait -= dt; if (this.orderWait <= 0) { this.orderWait = null; this.newOrder(); } }
    if (this.signPop > 0) this.signPop = Math.max(0, this.signPop - dt * 2);
    const sg = this.sign; sg.visible = !!S.order; if (sg.visible) { const s = this.SIGN_S * (1 + Math.sin(this.signPop * Math.PI) * .3); sg.scale.setScalar(s); sg.position.y = this.signBaseY + this.pompom.position.y - this.G + Math.sin(t * 1.6) * .04; const cp = this.camera.position; sg.rotation.y = Math.atan2(cp.x - sg.position.x, cp.z - sg.position.z); }
    if (this.pompomHop > 0) { this.pompomHop = Math.max(0, this.pompomHop - dt * 1.4); this.pompom.position.y = this.G + Math.abs(Math.sin(this.pompomHop * Math.PI * 3)) * .3; }
    // Lv2 新地長出來
    if (this.expandAnim != null) {
      this.expandAnim += dt; const u = Math.min(1, this.expandAnim / 5); const e = 1 - Math.pow(1 - u, 3);
      W.expand.position.y = -10 + 10 * e; this.cam.shake = Math.max(this.cam.shake, .5 * (1 - u));
      if (Math.random() < dt * 14 * (1 - u)) this.fx.burst('dust', V1.set(LAYOUT.expand.x + (Math.random() - .5) * 6, this.G - .3, LAYOUT.expand.z + (Math.random() - .5) * 5), { n: 2, speed: 1.5, up: 1.5, g: -.2, life: 1.6, size: 1.4, sizeEnd: 2.6 });
      if (u >= 1) { this.expandAnim = null; this.farm.build(S.plots, true); this.fx.burst('sparkle', V1.set(LAYOUT.expand.x, this.G + 1, LAYOUT.expand.z), { n: 60, speed: 4, up: 3, g: 2, life: 1.8, size: .5 }); this.emit('expanded'); }
    }
    // 飛行中的作物
    if (this.flying) for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i]; f.t += dt; const u = Math.min(1, f.t / f.dur); const to = f.to || V2.copy(this.player.position).setY(this.G + 1.1);
      f.m.position.lerpVectors(f.from, to, u); f.m.position.y += Math.sin(u * Math.PI) * 1.2; f.m.rotation.y += dt * 8; f.m.scale.setScalar(.6 * (1 - u * .6));
      if (u >= 1) { this.world.root.remove(f.m); this.flying.splice(i, 1); }
    }
    // 背包環
    if (this.ringOpen) {
      this.ringT += dt; if (this.ringT > this.ringLife) this._closeRing();
      const P = this.player.position, n = this.ring.children.length;
      this.ring.children.forEach((g, i) => { const a = i / n * Math.PI * 2 + this.camYaw + Math.PI / 2 + t * .15; const r = 1.25 * Math.min(1, this.ringT * 5); g.position.set(P.x + Math.cos(a) * r, this.G + 1.0 + Math.sin(t * 2 + i) * .05 + Math.sin(a) * .25, P.z - Math.sin(a) * r * .55); g.rotation.y = this.camYaw + t; const sel = g.userData.key === 'seed:' + S.hand; g.scale.setScalar(sel ? 1.3 + Math.sin(t * 5) * .06 : 1); });
    }
    // 幽靈手
    if (this.ghost.visible) {
      this.ghostT += dt; const k = this.ghostKind, at = this.ghostAt || this.player.position; const cyc = this.ghostT % 1.6;
      const base = V1.copy(at).setY(this.G + 1.0); const right = V2.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
      if (k === 'scrub') base.addScaledVector(right, Math.sin(this.ghostT * 7) * .6);
      if (k === 'up') base.y += cyc < 1 ? cyc * 1.4 : 1.4;
      if (k === 'drag') base.addScaledVector(right, (cyc - .8) * 2);
      if (k === 'hold') base.y += cyc < .3 ? (.3 - cyc) : 0;
      this.ghost.position.copy(base); this.ghost.lookAt(this.camera.position);
      if (this.ghostT > 6.4) this._ghost(null);
    }
  }
  _updateSign(force) {
    const o = this.S.order; if (!o) return;
    const left = o.tutorial ? 1 : 1 - o.age / ORDER_LIMIT; const key = JSON.stringify(o.need) + Math.ceil(left * 12) + (this.S.inv.wheat >= (o.need.wheat || 0));
    if (!force && key === this._signKey) return; this._signKey = key;
    const W = 512, H = 320, c = this.signCanvas.getContext('2d'); c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,246,228,.96)'; roundRect(c, 12, 12, W - 24, H - 24, 44); c.fill();
    c.lineWidth = 8; c.strokeStyle = 'rgba(122,82,56,.35)'; roundRect(c, 12, 12, W - 24, H - 24, 44); c.stroke();
    const [k, n] = Object.entries(o.need)[0], enough = this.S.inv[k] >= n;
    // 左：作物小圖示的底座（圓）＋ 3D 作物模型
    c.fillStyle = enough ? 'rgba(120,190,140,.35)' : 'rgba(244,196,150,.55)'; c.beginPath(); c.arc(140, 140, 92, 0, 7); c.fill();
    // 右：大字 ×N（夠了變綠、不夠是暖紅）
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 150px "Arial Rounded MT Bold",system-ui,sans-serif';
    c.lineWidth = 14; c.strokeStyle = '#fff6e4'; c.lineJoin = 'round'; c.strokeText(`×${n}`, 362, 146);
    c.fillStyle = enough ? '#2f7d4a' : '#a8432c'; c.fillText(`×${n}`, 362, 146);
    // 時間＝木牌下緣的小花瓣，一片片收起（不放數字計時器）
    for (let i = 0; i < 12; i++) { c.fillStyle = i / 12 < left ? '#ee8fa6' : 'rgba(160,130,110,.28)'; c.beginPath(); c.arc(64 + i * 35, 272, 11, 0, 7); c.fill(); }
    this._signIcon(k);
    this.signTex.needsUpdate = true;
  }

  _signIcon(k) {
    if (this.signIconKey === k) return; this.signIconKey = k;
    if (this.signIcon) this.sign.remove(this.signIcon);
    const name = ITEM_MODEL[k] || (k + '_item'); if (!this.A.models[name]) { this.signIcon = null; return; }
    const m = this.A.cloneUnique(name, { shadow: false }); const b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3());
    m.scale.setScalar(this.signIconSize / Math.max(sz.x, sz.y, .001)); b.setFromObject(m); const ctr = b.getCenter(new THREE.Vector3());
    const g = new THREE.Group(); m.position.sub(ctr); g.add(m); g.position.copy(this.signIconAt); g.rotation.set(.15, -.35, 0); this.sign.add(g); this.signIcon = g;
  }

  render(r) {
    r.render(this.scene, this.camera);
    if (this.diary.open || this.diary.anim) { r.clearDepth(); r.render(this.diary.scene, this.diary.cam); }
  }

  // ───────────── 自動測試用（Playwright 透過它找物件在螢幕上的位置）─────────────
  _hooks() {
    const self = this;
    window.__game = Object.defineProperties(window.__game || {}, Object.getOwnPropertyDescriptors({
      get S() { return self.S; }, get mode() { return self.mode; }, get step() { return self.tutorial.step; }, get phase() { return self.season.phaseId(); },
      get say() { return self.ui.sayText; }, get sayLog() { return self.ui.sayLog; }, get diaryOpen() { return self.diary.open; }, get ringOpen() { return self.ringOpen; },
      get busy() { return !!self.walk || !!self.flying?.length; }, get particles() { return self.fx.count(); },
      world(name) { const p = this._w(name); return p && { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) }; },
      _w(name) {
        const L = LAYOUT, G = self.G; let p = null;
        const [k, i] = name.split(':');
        if (k === 'player') p = V1.copy(self.player.position).setY(G + .9);
        else if (k === 'envelope') self.envelope.getWorldPosition(p = new THREE.Vector3());
        else if (k === 'plot') { const q = self.farm.plots[+i]; p = new THREE.Vector3(q.x, G + .15, q.z); }
        else if (k === 'ring') { const r = self.ringItems.find(r => r.key === name.slice(5)); if (r) r.proxy.getWorldPosition(p = new THREE.Vector3()); }
        else if (k === 'crow') { const c = self.season.crows.filter(c => !c.gone && !c.flee)[+i || 0]; if (c) p = c.obj.position.clone(); }
        else if (k === 'beam') p = new THREE.Vector3(L.cabin.x - .6, G + .6, L.cabin.z + .9);
        else if (k === 'lot') p = new THREE.Vector3(L.cabin.x, G + .2, L.cabin.z + .6);
        else if (k === 'whale') self.season.whaleTapPoint(p = new THREE.Vector3());
        else if (L[k]) p = new THREE.Vector3(L[k].x, G + (k === 'pompom' ? 1 : k === 'silo' ? 1.2 : .5), L[k].z);
        else { const tp = self.tutorial.screenPoint(name); if (tp) p = tp; }
        return p ? p.clone() : null;
      },
      screen(name) {
        const p = this._w(name); if (!p) return null; const s = self.ui.project(p, self.camera); return { x: Math.round(s.x), y: Math.round(s.y), behind: s.behind };
      },
      hitAt(x, y) { const h = self._pick(x, y, self._dynPickables()).hit; return h ? h.type : null; },
      diaryPoint(name) { return self.diary.screenPoint(name); },
      save() { return self.saveNow('force'); }, get _sc() { return self; }, get camYaw() { return self.camYaw; }, get _T() { return THREE; },
      dev: { fullness(n) { self.S.whale.fullness += n; self._checkLevel(); }, season(t) { self.season.devJump(t); }, face(yaw) { self.cam.yaw = yaw; }, zoom(z) { self.cam.zoomTo = z; self.cam.zoom = z; } },
    }));
  }
}

function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
