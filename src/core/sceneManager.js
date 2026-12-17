// 場景管理：同一個網站裡切換「島」與「散步地圖」（v0.2 的拜訪別人的島也掛在這裡）。
// 每個場景是一個工廠函式 (ctx) => scene，scene 需提供 enter() / exit() / update(dt,t) / render(renderer) / resize(w,h)。
// 散步地圖用動態 import，進島時不會下載它的程式碼。
export class SceneManager {
  constructor(ctx) { this.ctx = ctx; this.registry = new Map(); this.cache = new Map(); this.current = null; this.currentId = null; this.busy = false; }
  register(id, loader) { this.registry.set(id, loader); }
  async go(id, params = {}) {
    if (this.busy || id === this.currentId) return; this.busy = true;
    const { ui, engine } = this.ctx;
    if (this.current) { await ui.veil(true); this.current.exit?.(); }
    let s = this.cache.get(id);
    if (!s) { const make = await this.registry.get(id)(); s = await make(this.ctx); this.cache.set(id, s); }
    this.current = s; this.currentId = id; engine.scene = s; s.resize?.(engine.w, engine.h);
    await s.enter?.(params);
    ui.veil(false); this.busy = false;
    history.replaceState(null, '', id === 'island' ? location.pathname : `?scene=${id}`);
  }
}
