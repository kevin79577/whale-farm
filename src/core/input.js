// 觸控整理：把 pointer 事件整理成「單指」與「兩指」兩條線。
// 單指的判斷（點擊／搖桿／長按／滑動手勢）交給場景，因為要看手指底下是什麼物件（§2.2 區分規則）。
// 兩指在這裡處理：拖曳轉視角（每 100 px＝30°）、上下拖曳拉遠拉近、快速左右滑＝換種子、兩指同時點＝重新校正。
export class Input {
  constructor(el) {
    this.el = el; this.ptrs = new Map(); this.h = {}; this.two = null; this.locked = false;
    const o = { passive: false };
    addEventListener('pointerdown', e => this._down(e), o);   // 掛在 window：HUD 上的文字泡泡不會吃掉觸控
    addEventListener('pointermove', e => this._move(e), o);
    addEventListener('pointerup', e => this._up(e), o);
    addEventListener('pointercancel', e => this._up(e, true), o);
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('wheel', e => { e.preventDefault(); this.h.two?.({ type: 'zoom', d: e.deltaY }); }, o);
    for (const t of ['touchstart', 'touchmove', 'gesturestart']) document.addEventListener(t, e => { if (e.cancelable) e.preventDefault(); }, o);
  }
  set(h) { this.h = h; }
  _down(e) {
    if (e.cancelable) e.preventDefault(); this.h.any?.();
    const now = performance.now();
    const p = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: now, t: now, moved: 0, hist: [{ x: e.clientX, y: e.clientY, t: now }], btn: e.button, mouse: e.pointerType === 'mouse' };
    this.ptrs.set(e.pointerId, p);
    if (p.mouse && e.button === 2) { this.two = { mouse: true, cx: p.x, cy: p.y, t0: now, sx: p.x, sy: p.y, moved: 0, n: 1 }; return; }
    if (this.ptrs.size === 2 && !this.two) {
      const [a, b] = [...this.ptrs.values()];
      this.h.cancel?.(a);
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      this.two = { cx, cy, sx: cx, sy: cy, t0: now, ta: a.t0, tb: b.t0, moved: 0, hist: [{ x: cx, y: cy, t: now }] };
      return;
    }
    if (this.ptrs.size === 1 && !this.two) this.h.down?.(p);
  }
  _move(e) {
    const p = this.ptrs.get(e.pointerId); if (!p) return;
    const now = performance.now();
    p.x = e.clientX; p.y = e.clientY; p.t = now; p.moved = Math.max(p.moved, Math.hypot(p.x - p.x0, p.y - p.y0));
    p.hist.push({ x: p.x, y: p.y, t: now }); if (p.hist.length > 90) p.hist.shift();
    if (this.two) {
      const T = this.two; let cx, cy;
      if (T.mouse) { cx = p.x; cy = p.y; } else { const v = [...this.ptrs.values()]; if (v.length < 2) return; cx = (v[0].x + v[1].x) / 2; cy = (v[0].y + v[1].y) / 2; }
      const dx = cx - T.cx, dy = cy - T.cy; T.cx = cx; T.cy = cy; T.moved = Math.max(T.moved, Math.hypot(cx - T.sx, cy - T.sy));
      T.hist?.push({ x: cx, y: cy, t: now });
      this.h.two?.({ type: 'drag', dx, dy });
      return;
    }
    if (this.ptrs.size === 1) this.h.move?.(p);
  }
  _up(e, cancel) {
    const p = this.ptrs.get(e.pointerId); if (!p) return;
    this.ptrs.delete(e.pointerId);
    const now = performance.now();
    if (this.two) {
      const T = this.two;
      if (T.mouse || this.ptrs.size === 0 || T.ended === undefined) {
        if (!T.ended) {
          T.ended = true; const dur = now - T.t0, dx = T.cx - T.sx, dy = T.cy - T.sy;
          if (!T.mouse && dur < 350 && Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 1.5) this.h.two?.({ type: 'swipe', dir: Math.sign(dx) });
          else if (!T.mouse && dur < 300 && T.moved < 18 && Math.abs(T.ta - T.tb) < 150) this.h.two?.({ type: 'tap' });
          this.h.two?.({ type: 'end' });
        }
      }
      if (this.ptrs.size === 0 || T.mouse) this.two = null;
      return;
    }
    if (cancel) this.h.cancel?.(p); else this.h.up?.(p);
  }
}
