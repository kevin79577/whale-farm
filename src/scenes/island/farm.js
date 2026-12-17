// 田地：12 格（Lv2 再 +6 格）。成長只在濕潤時進行，乾了暫停不會枯死（§5.2）。
import * as THREE from 'three';
import { CROPS, TUTORIAL_GROW, WET_TIME, CROP_STAGE_SCALE, SEED_DROP } from './config.js';
import { LAYOUT, proxy } from './world.js';

const CELL_GEO = new THREE.BoxGeometry(1.0, .5, 1.0);

export class Farm {
  constructor(root, assets, world, fx) {
    this.root = root; this.A = assets; this.world = world; this.fx = fx; this.plots = [];
    // 可收成提示的光圈（共用材質）
    this.ripeMat = new THREE.MeshBasicMaterial({ color: '#fff3b8', transparent: true, opacity: .0, depthWrite: false });
    this.hiMat = new THREE.MeshBasicMaterial({ color: '#fffbe6', transparent: true, opacity: .0, depthWrite: false, blending: THREE.AdditiveBlending });
  }
  _cells(F, startId, group) {
    const out = [];
    for (let r = 0; r < F.rows; r++) for (let c = 0; c < F.cols; c++) {
      const x = F.x + (c - (F.cols - 1) / 2) * F.gap, z = F.z + (r - (F.rows - 1) / 2) * F.gap;
      out.push({ id: startId + out.length, x, z, r, c, group });
    }
    return out;
  }
  // data：存檔裡的 plots 陣列（直接改它，存檔時原樣寫回）
  build(data, expanded) {
    this.data = data;
    const cells = this._cells(LAYOUT.field, 0, 'main');
    if (expanded) cells.push(...this._cells(LAYOUT.expandField, 12, 'east'));
    for (const c of cells) if (!this.plots[c.id]) this._makePlot(c);
    for (const c of cells) if (!data[c.id]) data[c.id] = { id: c.id, crop: null, grow: 0, wet: 0, fast: false };
    for (const p of this.plots) if (p) this._refresh(p, true);
  }
  _makePlot(c) {
    const g = new THREE.Group(); g.position.set(c.x, this.world.ground - .02, c.z); this.root.add(g);
    const dry = this.A.clone('soil_dry', { shadow: false }), wet = this.A.clone('soil_wet', { shadow: false }); wet.visible = false;
    g.add(dry, wet);
    const hi = new THREE.Mesh(new THREE.PlaneGeometry(.98, .98), this.hiMat.clone()); hi.rotation.x = -Math.PI / 2; hi.position.y = .16; hi.renderOrder = 3; g.add(hi);
    const px = proxy(CELL_GEO, { type: 'plot', id: c.id }); px.position.set(c.x, this.world.ground + .2, c.z); this.root.add(px); this.world.pickables.push(px);
    const p = { ...c, g, dry, wet, hi, crop: null, cropKey: '', proxy: px, pop: 0 };
    this.plots[c.id] = p; return p;
  }
  d(i) { return this.data[i]; }
  stageOf(d) {
    if (!d.crop) return -1; const need = d.fast ? TUTORIAL_GROW : CROPS[d.crop].grow; const u = d.grow / need;
    return u >= 1 ? 3 : u >= .55 ? 2 : u >= .2 ? 1 : 0;
  }
  ripe(i) { const d = this.data[i]; return d && d.crop && this.stageOf(d) === 3; }
  _refresh(p, instant) {
    const d = this.data[p.id]; const st = this.stageOf(d); const key = d.crop ? d.crop + st : '';
    p.dry.visible = d.wet <= 0; p.wet.visible = d.wet > 0;
    if (key !== p.cropKey) {
      if (p.crop) p.g.remove(p.crop);
      p.crop = null; p.cropKey = key;
      if (d.crop) {
        const m = this.A.clone(`${d.crop === 'wheat' ? 'wheat' : 'radish'}_${st}`); m.position.y = .1; m.rotation.y = (p.id * 1.7) % 6.28;
        m.userData.base = CROP_STAGE_SCALE[st] ?? 1; m.scale.setScalar(m.userData.base); p.g.add(m); p.crop = m;
        if (!instant) p.pop = 1;
      }
    }
  }
  plant(i, crop, fast = false) {
    const d = this.data[i]; if (!d || d.crop) return false;
    Object.assign(d, { crop, grow: 0, fast }); const p = this.plots[i]; this._refresh(p);
    // 種子從上方掉下、落土彈兩下；落地瞬間才擠壓＋噴土（見 update 的 drop）
    p.pop = 0; p.drop = 1; p.landed = 0; if (p.crop) p.crop.position.y = .1 + SEED_DROP.height;
    this.fx.burst('seed', p.g.position.clone().setY(this.world.ground + .5 + SEED_DROP.height), { n: 6, speed: .6, up: .8, g: 6, life: .5, size: .2 });
    return true;
  }
  water(i, secs = WET_TIME) {
    const d = this.data[i]; if (!d) return false; d.wet = Math.max(d.wet, secs);
    const p = this.plots[i]; this._refresh(p);
    this.fx.burst('water', p.g.position.clone().setY(this.world.ground + 1.4), { n: 14, speed: .5, up: -.5, g: 9, life: .7, size: .28, spread: .8 });
    return true;
  }
  harvest(i) {
    const d = this.data[i]; if (!this.ripe(i)) return null;
    const crop = d.crop, n = CROPS[crop].yield; Object.assign(d, { crop: null, grow: 0, fast: false });
    const p = this.plots[i]; this._refresh(p);
    const at = p.g.position.clone().setY(this.world.ground + .6);
    this.fx.burst('sparkle', at, { n: 26, speed: 2.4, up: 3.2, g: 5, life: 1.1, size: .42, color: [1, .95, .7] });
    this.fx.burst('chip', at, { n: 10, speed: 1.6, up: 2.5, g: 8, life: .8, size: .22 });
    return { crop, n, at };
  }
  // 3×3：自己＋周圍一格（同一塊田裡）
  around(i) {
    const p = this.plots[i]; if (!p) return [];
    return this.plots.filter(q => q && q.group === p.group && Math.abs(q.r - p.r) <= 1 && Math.abs(q.c - p.c) <= 1).map(q => q.id);
  }
  nearest(x, z, maxD = .75) {
    let best = null, bd = maxD;
    for (const p of this.plots) if (p) { const dd = Math.max(Math.abs(p.x - x), Math.abs(p.z - z)); if (dd < bd) { bd = dd; best = p.id; } }
    return best;
  }
  count(fn) { return this.data.filter((d, i) => d && this.plots[i] && fn(d, i)).length; }
  highlight(ids, on) { for (const p of this.plots) if (p) p.hiOn = on && ids.includes(p.id); }
  // 種子落土：前 40% 自由落下，接著兩次越來越小的彈跳；每次著地擠壓一下，第一次著地噴土＋種子粒
  _drop(p, dt) {
    p.drop = Math.max(0, p.drop - dt / SEED_DROP.time); const u = 1 - p.drop, H = SEED_DROP.height;
    let y = 0, hit = 0;
    if (u < .4) y = H * (1 - (u / .4) ** 2);
    else if (u < .72) { y = H * .2 * Math.sin(Math.PI * (u - .4) / .32); hit = 1; }
    else if (u < .9) { y = H * .06 * Math.sin(Math.PI * (u - .72) / .18); hit = 2; }
    else hit = 3;
    if (p.crop) p.crop.position.y = .1 + y;
    if (hit > p.landed) {
      p.landed = hit; p.pop = hit === 1 ? 1 : hit === 2 ? .5 : p.pop;
      if (hit === 1) {
        const at = p.g.position.clone().setY(this.world.ground + .35);
        this.fx.burst('dust', at, { n: 7, speed: .9, up: .6, g: 3, life: .5, size: .26, spread: .35 });
        this.fx.burst('seed', at, { n: 5, speed: .7, up: 1.4, g: 7, life: .5, size: .16 });
      }
    }
  }
  update(dt, t) {
    for (const p of this.plots) {
      if (!p) continue; const d = this.data[p.id];
      if (d.wet > 0) { d.wet = Math.max(0, d.wet - dt); if (d.crop && this.stageOf(d) < 3) d.grow += dt; }
      const before = p.cropKey; this._refresh(p);
      if (p.drop > 0) this._drop(p, dt);
      if (p.pop > 0) { p.pop = Math.max(0, p.pop - dt * 3); if (p.crop) { const b = p.crop.userData.base ?? 1, s = 1 + Math.sin(p.pop * Math.PI) * .35; p.crop.scale.set(b / s, b * s, b / s); } }
      if (before !== p.cropKey && this.stageOf(d) === 3) this.fx.burst('sparkle', p.g.position.clone().setY(this.world.ground + .8), { n: 8, speed: .6, up: 1, g: 0, life: 1.2, size: .3, color: [1, .95, .7] });
      const ripe = this.stageOf(d) === 3;
      // 熟了：作物輕輕搖＋偶爾閃光；教學指定格：地面發亮呼吸
      if (ripe && p.crop) { p.crop.rotation.z = Math.sin(t * 3 + p.id) * .06; if (Math.random() < dt * .6) this.fx.burst('sparkle', p.g.position.clone().setY(this.world.ground + .9), { n: 1, speed: .2, up: .6, g: 0, life: 1, size: .25, color: [1, .95, .75] }); }
      p.hi.material.opacity = p.hiOn ? .25 + .2 * Math.sin(t * 4) : Math.max(0, p.hi.material.opacity - dt * 2);
    }
  }
}
