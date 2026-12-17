// 設定日記（§7）：從信箱或腰間信封飛出來的一本手繪日記，疊在島嶼畫面上另一個小場景渲染。
// 第 1 跨頁「操作」：花苞開＝用手機動作，花苞闔＝只用手指；第 2 跨頁「聲音」：拖沙漏調音效／音樂。
// 左右滑翻頁；點書本外面或往下滑闔上（書飛回信封）。沒有任何矩形按鈕。
import * as THREE from 'three';

const PW = 512, PH = 680;              // 頁面 canvas 尺寸
const BUDS = [                          // 右頁的 5 個花苞（頁面座標 0..1）
  ['look', '轉手機看四周', .5, .17], ['plant', '傾斜撒種', .5, .34], ['water', '搖一搖澆水', .5, .51],
  ['harvest', '往上提收成', .5, .68], ['shoo', '甩一下趕烏鴉', .5, .85],
];
const INK = '#4a3628', SOFT = '#6e5644', ON = '#c2456f', OFF = '#8a7768';

export class Diary {
  constructor(sc) {
    this.sc = sc; this.open = false; this.anim = 0; this.spread = 0; this.flip = 0;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(32, 1, .05, 50);
    this.cam.position.set(0, 4.2, 1.1); this.cam.lookAt(0, 0, .05);
    const h = new THREE.HemisphereLight('#fff6e8', '#8a7aa8', 2.2); this.scene.add(h);
    const d = new THREE.DirectionalLight('#fff0dc', 1.6); d.position.set(-1.5, 4, 2); this.scene.add(d);
    // 背後的暗角（在 3D 裡做，DOM 遮罩會蓋掉日記）
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: '#2c2246', transparent: true, opacity: 0, depthWrite: false }));
    this.shade.rotation.x = -Math.PI / 2; this.shade.position.y = -1; this.shade.renderOrder = -1; this.scene.add(this.shade);
    this.book = new THREE.Group(); this.scene.add(this.book);
    this.pages = []; this.bits = {}; this.drag = null;
    this._built = false;
  }
  get S() { return this.sc.S.settings; }

  _build() {
    this._built = true; const A = this.sc.A;
    const model = A.cloneUnique('diary_open', { shadow: false });
    const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3());
    const s = 2.3 / Math.max(size.x, size.z); model.scale.setScalar(s);
    // 書長邊沿 x（左右兩頁）；若模型擺成沿 z 就轉 90°
    if (size.z > size.x) model.rotation.y = Math.PI / 2;
    box.setFromObject(model); const c = box.getCenter(new THREE.Vector3());
    model.position.set(-c.x, -box.max.y, -c.z);      // 置中、頂面落在 y = 0
    this.book.add(model);
    box.setFromObject(model); const sz = box.getSize(new THREE.Vector3()); this.top = box.max.y; this.bookW = sz.x; if (this._wh) this.resize(...this._wh);
    const pw = sz.x / 2 * .86, ph = sz.z * .86; this.pw = pw; this.ph = ph;
    for (let side = 0; side < 2; side++) {
      const cv = document.createElement('canvas'); cv.width = PW; cv.height = PH;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshStandardMaterial({ map: tex, roughness: .95, transparent: true }));
      m.rotation.x = -Math.PI / 2; m.position.set((side ? 1 : -1) * (sz.x / 4 + .005), this.top + .012, box.getCenter(new THREE.Vector3()).z);
      m.userData = { side, cv, tex }; this.book.add(m); this.pages.push(m);
    }
    // 翻頁用的一張紙（繞書脊轉）
    const fcv = document.createElement('canvas'); fcv.width = PW; fcv.height = PH; this.flipTex = new THREE.CanvasTexture(fcv); this.flipTex.colorSpace = THREE.SRGBColorSpace;
    this.flipPivot = new THREE.Group(); this.flipPivot.position.set(0, this.top + .02, this.pages[0].position.z); this.book.add(this.flipPivot);
    const fp = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshStandardMaterial({ map: this.flipTex, side: THREE.DoubleSide, roughness: 1 }));
    fp.rotation.x = -Math.PI / 2; fp.position.x = pw / 2; this.flipPivot.add(fp); this.flipPivot.visible = false; this.flipCv = fcv;
    // 3D 小物：花苞 ×6（主花苞＋5）、沙漏 ×2
    const budAt = (key, side, u, v, sc) => {
      const g = new THREE.Group(); const open = A.cloneUnique('bud_open', { shadow: false }), closed = A.cloneUnique('bud_closed', { shadow: false });
      for (const o of [open, closed]) { const b = new THREE.Box3().setFromObject(o); const k = .2 * sc / Math.max(.001, b.getSize(new THREE.Vector3()).y); o.scale.setScalar(k); g.add(o); }
      if (side === 1) { // 右頁空間小：開花後的寬度限制在花苞寬的 1.3 倍，不蓋到旁邊的字
        const w = o => { const s = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()); return Math.max(s.x, s.z); };
        const lim = w(closed) * 1.3, wo = w(open); if (wo > lim) open.scale.multiplyScalar(lim / wo); }
      g.position.copy(this._pagePos(side, u, v)); g.userData = { key, side, u, v, open, closed, pop: 0 }; this.book.add(g); this.bits['bud:' + key] = g; return g;
    };
    budAt('master', 0, .5, .64, 1.0);
    BUDS.forEach(([k, , u, v]) => budAt(k, 1, .18, v, 1));
    const hgAt = (key, side) => {
      const g = new THREE.Group(); const m = A.cloneUnique('hourglass', { shadow: false }); const b = new THREE.Box3().setFromObject(m);
      m.scale.setScalar(.55 / Math.max(.001, b.getSize(new THREE.Vector3()).y)); b.setFromObject(m); m.position.y = -b.getCenter(new THREE.Vector3()).y;
      g.add(m); g.position.copy(this._pagePos(side, .5, .5)).setY(this.top + .32); g.rotation.x = -Math.PI / 2 + .25; g.userData = { key, side, u: .5, v: .5 };
      this.book.add(g); this.bits['hour:' + key] = g; return g;
    };
    hgAt('sfx', 0); hgAt('music', 1);
    this._sync(); this._drawPages();
  }
  _pagePos(side, u, v) { const p = this.pages[side].position; return new THREE.Vector3(p.x + (u - .5) * this.pw, this.top + .03, p.z + (v - .5) * this.ph); }

  // ───────── 畫頁面（手寫字、小插畫，沒有按鈕外框）─────────
  _paper(c) {
    c.clearRect(0, 0, PW, PH); c.fillStyle = '#fbf3e2'; c.fillRect(0, 0, PW, PH);
    c.strokeStyle = 'rgba(160,190,220,.35)'; c.lineWidth = 2; for (let y = 120; y < PH - 30; y += 44) { c.beginPath(); c.moveTo(28, y); c.lineTo(PW - 28, y + Math.sin(y) * 1.5); c.stroke(); }
    c.fillStyle = 'rgba(200,170,120,.08)'; for (let i = 0; i < 60; i++) { c.beginPath(); c.arc((i * 97) % PW, (i * 151) % PH, 3 + (i % 5), 0, 7); c.fill(); }
  }
  _hand(c, t, x, y, px, col = INK, align = 'center') { c.font = `700 ${px}px "Iansui","jf-openhuninn","Klee One","PingFang TC","Microsoft JhengHei",cursive,sans-serif`; c.fillStyle = col; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(t, x, y); }
  // 長句自動折成兩行（字放大後一行放不下）
  _wrap(c, t, x, y, px, col, maxW = PW - 56) {
    c.font = `700 ${px}px "Iansui","jf-openhuninn","Klee One","PingFang TC","Microsoft JhengHei",cursive,sans-serif`;
    if (c.measureText(t).width <= maxW) return this._hand(c, t, x, y, px, col);
    const cut = t.indexOf('，') > 0 ? t.indexOf('，') + 1 : Math.ceil(t.length / 2);
    this._hand(c, t.slice(0, cut), x, y - px * .62, px, col); this._hand(c, t.slice(cut), x, y + px * .62, px, col);
  }
  _drawSpread(i, cvs) {
    const [L, R] = cvs.map(cv => cv.getContext('2d')); this._paper(L); this._paper(R); const S = this.S;
    if (i === 0) {
      this._hand(L, '我的操作', PW / 2, 70, 50); this._hand(L, '— 鯨背農場日記 —', PW / 2, 124, 30, SOFT);
      this._hand(L, '手機動作', PW / 2, 236, 40);
      const on = this.sc.motion.granted && S.motion !== false;
      this._wrap(L, on ? '花苞開著：會感應你搖手機' : this.sc.motion.supported || this.sc.motion.needsPermission ? '點花苞讓它開花，就能用手機動作' : '這台裝置感應不到動作，用手指玩', PW / 2, 300, 32, on ? ON : SOFT);
      this._wrap(L, '不管開或關，手指永遠都能玩', PW / 2, 590, 32, SOFT);
      this._hand(R, '要用哪些動作？', PW / 2, 48, 36);
      BUDS.forEach(([k, label, , v]) => {
        const y = v * PH, isOn = S.alt[k] !== false && on;
        this._hand(R, label, 140, y, 34, on ? INK : SOFT, 'left');
        this._hand(R, isOn ? '開' : '關', PW - 52, y, 44, isOn ? ON : OFF);
      });
      this._hand(R, '往左滑，翻到聲音 →', PW / 2, PH - 32, 32, SOFT);
    } else {
      this._hand(L, '音效', PW / 2, 70, 50); this._hand(R, '音樂', PW / 2, 70, 50);
      for (const [c, v] of [[L, S.sfx], [R, S.music]]) {
        this._hand(c, '按住沙漏上下拖', PW / 2, 128, 32, SOFT);
        // 沙子量：頁面下緣一排小沙丘
        c.fillStyle = 'rgba(232,190,120,.85)'; const n = Math.round(v * 10);
        for (let k = 0; k < 10; k++) { c.globalAlpha = k < n ? 1 : .18; c.beginPath(); c.ellipse(76 + k * 40, 570, 15, 10 + (k < n ? k * 1.2 : 0), 0, 0, 7); c.fill(); }
        c.globalAlpha = 1; this._hand(c, v <= .01 ? '安靜' : v < .4 ? '小聲' : v < .75 ? '剛好' : '大聲', PW / 2, 620, 34, INK);
      }
      this._hand(L, '← 往右滑，回到操作', PW / 2, PH - 22, 28, SOFT);
    }
  }
  _drawPages() {
    this._drawSpread(this.spread, this.pages.map(p => p.userData.cv));
    this.pages.forEach(p => p.userData.tex.needsUpdate = true);
    const sp = this.spread;
    for (const [k, o] of Object.entries(this.bits)) o.visible = k.startsWith('bud:') ? sp === 0 : sp === 1;
  }
  _sync() {
    const S = this.S, on = this.sc.motion.granted && S.motion !== false;
    for (const [k, o] of Object.entries(this.bits)) if (k.startsWith('bud:')) {
      const key = k.slice(4), isOpen = key === 'master' ? on : on && S.alt[key] !== false;
      o.userData.open.visible = isOpen; o.userData.closed.visible = !isOpen;
    }
    this.bits['hour:sfx'] && (this.bits['hour:sfx'].rotation.z = (1 - S.sfx) * Math.PI);
    this.bits['hour:music'] && (this.bits['hour:music'].rotation.z = (1 - S.music) * Math.PI);
    // 套用到體感偵測
    const M = this.sc.motion; M.enabled.look = S.alt.look !== false; M.enabled.sow = S.alt.plant !== false; M.enabled.water = S.alt.water !== false;
    M.enabled.harvest = S.alt.harvest !== false; M.enabled.shoo = S.alt.shoo !== false;
  }

  // ───────── 開關 ─────────
  show(fromObj) {
    document.body.classList.add('diary');
    if (this.open) return; if (!this._built) this._build();
    this.sc._closeRing?.(); this.sc.walk = null;
    this.open = true; this.anim = 1; this.dir = 1; this.spread = 0; this._drawPages(); this._sync();
    this.from = new THREE.Vector3(); fromObj?.getWorldPosition?.(this.from);
    const s = this.sc.ui.project(this.from, this.sc.camera); this.fromNdc = new THREE.Vector2(s.x / this.sc.ui.w * 2 - 1, -(s.y / this.sc.ui.h) * 2 + 1);
    this.k = 0; this.sc.audio.play('page'); this.sc.ui.hush(); this.sc.emit('diary', { open: true });
  }
  hide() {
    document.body.classList.remove('diary');
    if (!this.open || this.dir < 0) return; this.dir = -1; this.sc.audio.play('page');
    this.sc.dirty(true); this.sc.emit('diary', { open: false });
  }
  _ray(p) {
    const ndc = new THREE.Vector2(p.x / this.sc.ui.w * 2 - 1, -(p.y / this.sc.ui.h) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, this.cam);
    const vis = Object.values(this.bits).filter(o => o.visible);
    const hitBit = rc.intersectObjects(vis, true)[0];
    if (hitBit) { let o = hitBit.object; while (o && !Object.values(this.bits).includes(o)) o = o.parent; if (o) return { bit: o }; }
    const hp = rc.intersectObjects(this.pages, false)[0]; if (hp) return { page: hp.object.userData.side, uv: hp.uv };
    const hb = rc.intersectObject(this.book, true)[0]; if (hb) return { book: true };
    return null;
  }
  // 頁面座標 → 最近的物件（手指比模型粗，放寬判定）
  _near(h) {
    if (!h?.uv) return h?.bit || null; const u = h.uv.x, v = 1 - h.uv.y;
    let best = null, bd = .12;
    for (const o of Object.values(this.bits)) if (o.visible && o.userData.side === h.page) {
      const dd = Math.hypot(o.userData.u - u, (o.userData.v - v) * PH / PW); if (dd < bd) { bd = dd; best = o; }
    }
    if (!best && this.spread === 0 && h.page === 1) for (const [k, , , vv] of BUDS) if (Math.abs(vv - v) < .07) best = this.bits['bud:' + k];
    return best;
  }
  down(p) {
    if (this.dir < 0 || this.k < .9) return;
    const h = this._ray(p); this.drag = { p, h, bit: this._near(h), v0: null };
    const b = this.drag.bit; if (b?.userData.key && this.bits['hour:' + b.userData.key] === b) this.drag.v0 = this.S[b.userData.key];
  }
  move(p) {
    const d = this.drag; if (!d || d.p !== p) return;
    if (d.v0 != null) {     // 拖沙漏：往上拖＝大聲
      const k = d.bit.userData.key; const v = THREE.MathUtils.clamp(d.v0 + (p.y0 - p.y) / 260, 0, 1);
      if (Math.abs(v - this.S[k]) > .004) {
        const step = Math.round(v * 10) !== Math.round(this.S[k] * 10); this.S[k] = v; this.sc.audio.setVolume(this.S.sfx, this.S.music); this._sync();
        if (step) { this._drawPages(); if (k === 'sfx') this.sc.audio.play('tick'); }
      }
    }
  }
  up(p) {
    const d = this.drag; this.drag = null; if (!d || d.p !== p) return;
    const dx = p.x - p.x0, dy = p.y - p.y0, dur = p.t - p.t0;
    if (d.v0 != null) { if (Math.abs(dy) < 12) this._spin(d.bit); this.sc.dirty(); return; }
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.2) return this._turn(dx < 0 ? 1 : -1);
    if (dy > 120 && Math.abs(dy) > Math.abs(dx)) return this.hide();
    if (p.moved < 14 && dur < 600) {
      if (!d.h) return this.hide();                     // 點書外面
      if (d.bit) return this._tapBit(d.bit);
    }
  }
  _spin(b) { b.userData.pop = 1; this.sc.audio.play('tick'); }
  _tapBit(b) {
    const key = b.userData.key, S = this.S, M = this.sc.motion; b.userData.pop = 1;
    if (!this.bits['bud:' + key] || this.bits['bud:' + key] !== b) return;
    if (key === 'master') {
      if (M.granted && S.motion !== false) { S.motion = false; this._after('花苞闔上了，現在只用手指玩'); return; }
      if (M.granted) { S.motion = true; this._after('花苞開了！手機動作又可以用了'); return; }
      this.sc.ui.dim(true);
      M.ask().then(ok => { this.sc.ui.dim(false); S.motion = ok; this._after(ok ? '花苞開了！動作感測打開囉' : M.needsPermission ? '手機沒有答應……要到 Safari 設定裡允許「動作與方向」' : '這台裝置感應不到動作，用手指玩就好'); });
      return;
    }
    if (!(M.granted && S.motion !== false)) { this._after('先讓左邊的大花苞開花，這些小花苞才會動喔'); return; }
    S.alt[key] = S.alt[key] === false; this._after(null);
  }
  _after(msg) {
    this.sc.audio.play(msg === null ? 'bud' : 'bud'); this._sync(); this._drawPages(); this.sc.dirty(true);
    if (msg) this.sc.say(msg, { ms: 3200, priority: true });
    for (const o of Object.values(this.bits)) if (o.visible && o.userData.key) this.sc.fx; // 保留
  }
  _turn(dir) {
    const to = this.spread + dir; if (to < 0 || to > 1 || this.flip) return;
    this.flipDir = dir; this.flip = 1e-3; this.flipTo = to; this.sc.audio.play('page');
    const c = this.flipCv.getContext('2d'); this._paper(c); this._hand(c, '✿', PW / 2, PH / 2, 90, 'rgba(211,109,143,.3)'); this.flipTex.needsUpdate = true;
    this.flipPivot.visible = true; this.sc.emit('diary', { page: to });
  }

  update(dt, t) {
    if (!this.open) return;
    const ease = x => 1 - Math.pow(1 - x, 3);
    this.k = THREE.MathUtils.clamp(this.k + dt / .45 * this.dir, 0, 1); const e = ease(this.k);
    this.anim = this.k < 1 && this.k > 0 ? 1 : 0;
    // 從信封／信箱的位置飛出來
    const target = new THREE.Vector3(0, 0, 0);
    const v = new THREE.Vector3(this.fromNdc.x, this.fromNdc.y, .9).unproject(this.cam); const dirV = v.sub(this.cam.position).normalize();
    const start = this.cam.position.clone().addScaledVector(dirV, 3.2);
    this.book.position.lerpVectors(start, target, e); this.book.scale.setScalar(.08 + .92 * e);
    this.book.rotation.set((1 - e) * .9, (1 - e) * -1.2, (1 - e) * .5);
    this.shade.material.opacity = .45 * e;
    if (this.dir < 0 && this.k <= 0) { this.open = false; this.anim = 0; this.flip = 0; this.flipPivot.visible = false; this.sc.emit('diaryclosed'); return; }
    // 翻頁
    if (this.flip) {
      this.flip = Math.min(1, this.flip + dt / .5); const a = ease(this.flip) * Math.PI;
      this.flipPivot.rotation.z = this.flipDir > 0 ? a : Math.PI - a;
      if (this.flip >= .5 && this.spread !== this.flipTo) { this.spread = this.flipTo; this._drawPages(); }
      if (this.flip >= 1) { this.flip = 0; this.flipPivot.visible = false; }
    }
    // 小物動畫
    for (const o of Object.values(this.bits)) {
      const u = o.userData; u.pop = Math.max(0, (u.pop || 0) - dt * 3);
      const base = this._pagePos(u.side, u.u, u.v);
      if (o === this.bits['hour:sfx'] || o === this.bits['hour:music']) o.position.set(base.x, this.top + .32 + Math.sin(t * 1.5 + u.side) * .02, base.z);
      else { o.position.set(base.x, base.y + u.pop * .08, base.z); o.rotation.y = Math.sin(t * 1.2 + u.v * 9) * .15; o.scale.setScalar(1 + u.pop * .25); }
    }
  }
  resize(w, h) {
    this._wh = [w, h];
    this.cam.aspect = w / h; const port = w / h < 1;
    // 直式手機：拉遠讓整本書寬度剛好塞進畫面
    const bw = (this.bookW || 2.3) * .5 * 1.06, tv = Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2));
    const d = Math.max(4.2, bw / (tv * Math.min(w / h, 1.6)));
    this.cam.position.set(0, d, d * .24); this.cam.lookAt(0, 0, .05);
    this.cam.updateProjectionMatrix();
  }
  screenPoint(name) {
    let p = null;
    if (name === 'outside') return { x: Math.round(this.sc.ui.w / 2), y: Math.round(this.sc.ui.h * .93) };
    if (name === 'book') p = new THREE.Vector3(0, this.top || 0, 0);
    else if (this.bits[name]) p = this.bits[name].getWorldPosition(new THREE.Vector3());
    if (!p) return null; const v = p.clone().project(this.cam);
    return { x: Math.round((v.x * .5 + .5) * this.sc.ui.w), y: Math.round((-v.y * .5 + .5) * this.sc.ui.h) };
  }
}
