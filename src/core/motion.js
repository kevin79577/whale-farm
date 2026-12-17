// 體感（§2.3）：陀螺儀看四周＋加速度動作。門檻是 [假設] 數值，v0.1 依真機回饋調低（澆水 1.8 g → 0.9 g）。
// iPhone 每次載入頁面都要在一次點擊裡呼叫 requestPermission（見 game.js 的第一次點擊）。
const G = 9.81;
export class Motion {
  constructor() {
    this.granted = false; this.active = false; this.on = () => {}; this.enabled = {};
    this.yaw = 0; this.pitch = 0; this.roll = 0; this.yaw0 = null; this.smoothYaw = 0; this.smoothPitch = 0;
    this.cool = 0; this.peaks = []; this.lastPeakSign = 0; this.rollT = 0; this.rollStep = 0; this.pitchHist = [];
    this.lin = { x: 0, y: 0, z: 0 }; this.rate = 0; this.stillT = 0; this.flatT = 0; this.suspended = false;
  }
  get needsPermission() { return typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function'; }
  get supported() { return 'DeviceOrientationEvent' in window && matchMedia('(pointer:coarse)').matches; }
  // 一定要在 touchend／click 事件的「同步」呼叫鏈裡執行：兩個 requestPermission 同時發出，不能 await 完一個再叫另一個
  // （await 之後就離開點擊事件，iOS 會拒絕第二個）。同一次載入只要一次：重複呼叫回傳同一個 Promise。
  request() {
    if (this._req) return this._req;
    if (!this.needsPermission) {             // Android／桌機：不需要權限，直接監聽
      this.orientOK = this.motionOK = this.granted = this.supported; if (this.granted) this._listen();
      return (this._req = Promise.resolve(this.granted));
    }
    const ask = E => { try { return typeof E?.requestPermission === 'function' ? Promise.resolve(E.requestPermission()) : Promise.resolve('granted'); } catch (e) { return Promise.reject(e); } };
    const ps = [ask(window.DeviceOrientationEvent), ask(window.DeviceMotionEvent)];   // 同一個同步呼叫裡一起發出
    this._req = Promise.allSettled(ps).then(([o, m]) => {
      this.orientOK = o.status === 'fulfilled' && o.value === 'granted';
      this.motionOK = m.status === 'fulfilled' && m.value === 'granted';
      this.permLog = { orientation: o.status === 'fulfilled' ? o.value : 'error:' + o.reason, motion: m.status === 'fulfilled' ? m.value : 'error:' + m.reason };
      this.granted = this.orientOK || this.motionOK; if (this.granted) this._listen();
      if (!this.granted) this._req = null;   // 被拒或出錯：下次點擊（例如日記的大花苞）可以再試
      return this.granted;
    });
    return this._req;
  }
  // 遊戲裡的點擊是 pointerup 判定的，但 iOS 不一定把 pointerup 當成「使用者手勢」。
  // 所以 ask() 只先登記「這次點擊要權限」，同一下觸控緊接著的 touchend（桌機是 click）由 game.js 呼叫 flushAsk() 真正發出。
  ask() {
    if (!this.needsPermission || this.granted) return this.request();
    if (!this._ask) { let res; const p = new Promise(r => res = r); this._ask = { p, res }; this._askT = setTimeout(() => this.flushAsk(), 1200); }
    return this._ask.p;
  }
  flushAsk() {
    if (!this._ask) return false; const a = this._ask; this._ask = null; clearTimeout(this._askT);
    this.request().then(a.res); return true;
  }
  _listen() {
    if (this.active) return; this.active = true;
    addEventListener('deviceorientation', e => {
      if (e.alpha == null) return;
      this.yaw = e.alpha; this.pitch = e.beta - 90; this.roll = e.gamma;   // 手機直立拿＝pitch 0
      if (this.yaw0 == null) this.yaw0 = this.yaw;
      this.gotData = true;
    });
    addEventListener('devicemotion', e => this._motion(e));
  }
  recalibrate() { this.yaw0 = this.yaw; }
  // 給相機用：相對校正方向的 yaw（度），平滑 α＝0.25
  lookYaw() { let d = this.yaw - (this.yaw0 ?? this.yaw); d = ((d + 540) % 360) - 180; this.smoothYaw += (d - this.smoothYaw) * .25; return this.smoothYaw; }
  _motion(e) {
    if (this.suspended) return;
    const now = performance.now(); let a = e.acceleration;
    const ag = e.accelerationIncludingGravity;
    if ((!a || a.x == null) && ag && ag.x != null) {
      // iOS 有時只給含重力的加速度：用低通估出重力再扣掉
      const g = this.grav || (this.grav = { x: ag.x, y: ag.y, z: ag.z }), q = .95;
      g.x = g.x * q + ag.x * (1 - q); g.y = g.y * q + ag.y * (1 - q); g.z = g.z * q + ag.z * (1 - q);
      a = { x: ag.x - g.x, y: ag.y - g.y, z: ag.z - g.z }; this.accSrc = 'gravity';
    } else this.accSrc = 'linear';
    a = a || {}; this.gotData = true;
    const k = .2; // 低通 α＝0.2
    this.lin.x += ((a.x || 0) - this.lin.x) * (1 - k); this.lin.y += ((a.y || 0) - this.lin.y) * (1 - k); this.lin.z += ((a.z || 0) - this.lin.z) * (1 - k);
    const r = e.rotationRate || {}; this.rate = Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0);
    const iv = e.interval || 16; const dt = iv > 1 ? iv / 1000 : iv;   // 有的瀏覽器給毫秒、有的給秒
    if (this.cool > 0) { this.cool -= dt; return; }
    const fire = t => { if (this.enabled[t] === false) return; this.cool = .5; this.on(t); };
    // 澆水：水平加速度峰值 > 0.9 g，1.0 s 內 3 次（正負交替）
    const hx = this.lin.x; if (Math.abs(hx) > .9 * G && Math.sign(hx) !== this.lastPeakSign) { this.lastPeakSign = Math.sign(hx); this.peaks.push(now); }
    this.peaks = this.peaks.filter(t => now - t < 1000); if (this.peaks.length >= 3) { this.peaks = []; this.lastPeakSign = 0; fire('water'); return; }
    // 有感應到晃動、但還沒到門檻：給一點小水花，讓玩家知道「再用力一點」
    const mag = Math.max(Math.abs(hx), Math.abs(this.lin.y), Math.abs(this.lin.z));
    if (mag > .3 * G && now - (this._hintT || 0) > 220) { this._hintT = now; this.on('hint', mag / G); }
    // 收成：往上抽 > 0.5 g
    if (this.lin.y > .5 * G) { this._up = this._up || now; if (now - this._up <= 250) { this._up = 0; fire('harvest'); return; } } else this._up = 0;
    // 趕烏鴉：往前推（螢幕法線）> 0.6 g
    if (-this.lin.z > .6 * G) { fire('shoo'); return; }
    // 撒種：左右側傾 > 35° 持續 0.3 s，之後每 0.4 s 種一格
    if (Math.abs(this.roll) > 35) { this.rollT += dt; if (this.rollT > .3 && (this.rollT - .3) >= this.rollStep * .4) { this.rollStep++; if (this.enabled.sow !== false) this.on('sow'); } } else { this.rollT = 0; this.rollStep = 0; }
    // 餵食：1.0 s 內往下轉 > 45°
    this.pitchHist.push([now, this.pitch]); while (this.pitchHist.length && now - this.pitchHist[0][0] > 1000) this.pitchHist.shift();
    if (this.pitchHist.length && this.pitchHist[0][1] - this.pitch > 45) { this.pitchHist = []; fire('pour'); return; }
    // 抬樑：角速度 < 15°/s 持續 2 s 扣住，之後 pitch 上抬 > 20°
    if (this.rate < 15) { this.stillT += dt; if (this.stillT > 2 && !this.gripPitch) { this.gripPitch = this.pitch; this.on('grip'); } } else if (!this.gripPitch) this.stillT = 0;
    if (this.gripPitch != null && this.pitch - this.gripPitch > 20) { this.gripPitch = null; this.stillT = 0; fire('lift'); }
  }
}
