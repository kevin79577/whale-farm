// 島的擺設、可走範圍、碰撞。座標：1 單位＝1 m；+Z＝雲鯨頭的方向（玩家出生點那側）。
import * as THREE from 'three';
import { ISLAND_R } from './config.js';
import { mulberry } from './sky.js';

export const LAYOUT = {
  field: { x: -4.0, z: 2.0, cols: 4, rows: 3, gap: 1.06 },
  expandField: { x: 10.0, z: 0.6, cols: 3, rows: 2, gap: 1.06 },
  expand: { x: 9.9, z: 0.3 },
  cabin: { x: 0.9, z: -5.3 },
  mailbox: { x: 3.0, z: -2.9 },
  silo: { x: -3.6, z: -2.4 },
  well: { x: 3.4, z: 2.6 },
  pompom: { x: -1.2, z: -3.3 },
  start: { x: 0.0, z: 5.4 },
  seedbag: { x: -3.4, z: 0.1 },
  flowers: { x: -1.3, z: 1.4 },
  drift: { x: -6.2, z: -1.6 },
  whale: { x: -0.4, y: -3.75, z: 1.6, s: 1.0 },
  trees: [[-5.5, -3.6], [-2.9, -6.3], [4.8, -4.6], [-5.6, 4.6], [5.0, 4.8], [-6.6, 0.4]],
};

export function proxy(geo, pick) {
  const m = new THREE.Mesh(geo, PROXY_MAT); m.userData.pick = pick; return m;
}
const PROXY_MAT = new THREE.MeshBasicMaterial({ visible: false });

export class World {
  constructor(scene, assets) {
    this.scene = scene; this.A = assets; this.root = new THREE.Group(); scene.add(this.root);
    this.obstacles = []; this.boxes = []; this.pickables = []; this.expanded = false;
    const add = (n, x, z, ry = 0, s = 1, y = this.ground) => { const o = assets.clone(n); o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s); this.root.add(o); return o; };
    // 島
    this.island = assets.clone('island'); this.root.add(this.island);
    this.ground = this._measureTop(this.island, 0, 0) ?? 0.22;
    // 雲鯨（島坐在牠背上）
    const W = LAYOUT.whale; this.whale = assets.clone('whale', { shadow: true, receive: false }); this.whale.position.set(W.x, W.y, W.z); this.whale.scale.setScalar(W.s); this.root.add(this.whale);
    this.whaleBase = this.whale.position.clone();
    // 樹、小草
    const rnd = mulberry(3);
    for (const [x, z] of LAYOUT.trees) { add('tree', x, z, rnd() * 6.28, .9 + rnd() * .25); this.obstacles.push({ x, z, r: .55 }); }
    for (let i = 0; i < 26; i++) {
      const a = rnd() * 6.28, r = 2 + rnd() * 5; const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (this._inField(x, z, .9) || Math.abs(x) < .9 || Math.hypot(x - LAYOUT.cabin.x, z - LAYOUT.cabin.z) < 3) continue;
      const g = add('grass', x, z, rnd() * 6.28, .8 + rnd() * .5); g.traverse(m => { if (m.isMesh) m.castShadow = false; });
    }
    // 欄杆：沿島邊一圈，東側留給 Lv2 新地
    const fb = new THREE.Box3().setFromObject(assets.models.fence); const flen = Math.max(fb.max.x - fb.min.x, .8);
    this.fences = [];
    const R = ISLAND_R + .25, n = Math.round(2 * Math.PI * R / flen);
    for (let i = 0; i < n; i++) {
      const a = (i + .5) / n * Math.PI * 2; const deg = a * 180 / Math.PI;
      const x = Math.cos(a) * R, z = Math.sin(a) * R;
      const f = add('fence', x, z, -a + Math.PI / 2); f.userData.east = (deg < 28 || deg > 332);
      this.fences.push(f);
    }
    // 建築與設施
    const L = LAYOUT;
    this.silo = add('silo', L.silo.x, L.silo.z, Math.PI * .15); this.obstacles.push({ x: L.silo.x, z: L.silo.z, r: 1.05 });
    this.well = add('well', L.well.x, L.well.z); this.obstacles.push({ x: L.well.x, z: L.well.z, r: .85 });
    this.mailbox = add('mailbox', L.mailbox.x, L.mailbox.z, -Math.PI * .1); this.obstacles.push({ x: L.mailbox.x, z: L.mailbox.z, r: .3 });
    this.cabin = add('cabin', L.cabin.x, L.cabin.z); this.cabin.visible = false;
    this.foundation = add('foundation', L.cabin.x, L.cabin.z); this.foundation.visible = false;
    this.beam = add('beam', L.cabin.x, L.cabin.z + .9, 0); this.beam.visible = false; this.beamBase = this.beam.position.clone();
    this.beam.position.y = this.ground + .45;
    // 空地標記（還沒蓋房時，地上一圈淡淡的光）
    this.lotGlow = this._groundRing(1.9, '#fff2c4', .35); this.lotGlow.position.set(L.cabin.x, this.ground + .02, L.cabin.z); this.root.add(this.lotGlow);
    // 點擊用的隱形碰撞體（手指比模型大，判定放寬）
    const P = (geo, pick, x, y, z) => { const m = proxy(geo, pick); m.position.set(x, y, z); this.root.add(m); this.pickables.push(m); return m; };
    P(new THREE.CylinderGeometry(1.1, 1.1, 2.6, 10), { type: 'silo' }, L.silo.x, this.ground + 1.3, L.silo.z);
    P(new THREE.CylinderGeometry(1.0, 1.0, 1.6, 10), { type: 'well' }, L.well.x, this.ground + .8, L.well.z);
    P(new THREE.BoxGeometry(.9, 1.8, .9), { type: 'mailbox' }, L.mailbox.x, this.ground + .9, L.mailbox.z);
    this.lotProxy = P(new THREE.BoxGeometry(4.2, .6, 3.8), { type: 'lot' }, L.cabin.x, this.ground + .3, L.cabin.z);
    this.beamProxy = P(new THREE.BoxGeometry(3.4, 1.0, 1.1), { type: 'beam' }, L.cabin.x, this.ground + .6, L.cabin.z + .9); this.beamProxy.visible = false;
    this.whaleProxy = P(new THREE.SphereGeometry(2.6, 12, 8), { type: 'whale' }, W.x + 0, W.y + 1.5, W.z + 9.2);
    // Lv2 新地（升級前藏在雲裡）
    const E = LAYOUT.expand;
    this.expand = assets.clone('expand'); this.expand.position.set(E.x, 0, E.z);   // 和島同一個原點高度（美術交付時同一套基準） this.root.add(this.expand);
    this.expandY = this.expand.position.y; this.expand.visible = false;
  }
  _measureTop(obj, x, z) {
    obj.updateMatrixWorld(true);
    const rc = new THREE.Raycaster(new THREE.Vector3(x, 20, z), new THREE.Vector3(0, -1, 0));
    const h = rc.intersectObject(obj, true)[0]; return h ? h.point.y : null;
  }
  _groundRing(r, color, alpha) {
    const m = new THREE.Mesh(new THREE.RingGeometry(r * .82, r, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: alpha, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.renderOrder = 2; return m;
  }
  _inField(x, z, pad = 0) {
    const F = LAYOUT.field; const hw = F.cols * F.gap / 2 + pad, hh = F.rows * F.gap / 2 + pad;
    return Math.abs(x - F.x) < hw && Math.abs(z - F.z) < hh;
  }
  setExpanded(on, instant) {
    this.expanded = on; this.expand.visible = on;
    for (const f of this.fences) if (f.userData.east) f.visible = !on;
    if (instant) this.expand.position.y = this.expandY;
  }
  setCabinObstacle(on) {
    const L = LAYOUT.cabin; this.boxes = on ? [{ x0: L.x - 2.1, x1: L.x + 2.1, z0: L.z - 1.85, z1: L.z + 1.6 }] : [];
  }
  // 可以站的地方
  walkable(x, z) {
    if (Math.hypot(x, z) <= ISLAND_R) return true;
    if (this.expanded) { const E = LAYOUT.expand; if (x > 6 && x < E.x + 3.1 && Math.abs(z - E.z) < 2.6) return true; }
    return false;
  }
  // 碰撞：把位置推出障礙物，沿牆滑動
  resolve(p) {
    for (const o of this.obstacles) {
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), r = o.r + .3;
      if (d < r && d > 1e-4) { p.x = o.x + dx / d * r; p.z = o.z + dz / d * r; }
    }
    for (const b of this.boxes) {
      if (p.x > b.x0 - .3 && p.x < b.x1 + .3 && p.z > b.z0 - .3 && p.z < b.z1 + .3) {
        const opts = [[b.x0 - .3 - p.x, 0], [b.x1 + .3 - p.x, 0], [0, b.z0 - .3 - p.z], [0, b.z1 + .3 - p.z]];
        opts.sort((a, c) => Math.abs(a[0] + a[1]) - Math.abs(c[0] + c[1])); p.x += opts[0][0]; p.z += opts[0][1];
      }
    }
    if (!this.walkable(p.x, p.z)) {
      // 拉回島內（沿邊滑）
      if (this.expanded && p.x > 6) { const E = LAYOUT.expand; p.x = Math.min(p.x, E.x + 3.1); p.z = THREE.MathUtils.clamp(p.z, E.z - 2.6, E.z + 2.6); }
      if (!this.walkable(p.x, p.z)) { const d = Math.hypot(p.x, p.z); p.x *= ISLAND_R / d; p.z *= ISLAND_R / d; }
    }
    return p;
  }
}
