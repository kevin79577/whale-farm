// 散步地圖（佔位）：v0.1 只示範「同一個網站切換場景」。完整散步地圖在 whale-walk-map，之後搬進這個場景。
// 點雲鯨 → 回島上。沒有返回按鈕。
import * as THREE from 'three';

export default async function create(ctx) { return new WalkScene(ctx); }

class WalkScene {
  constructor(ctx) {
    this.ctx = ctx; const A = ctx.assets;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#bcd2f2'); this.scene.fog = new THREE.Fog('#e9dcf0', 20, 70);
    this.camera = new THREE.PerspectiveCamera(50, 1, .1, 200); this.camera.position.set(0, 6, 14); this.camera.lookAt(0, 1, 0);
    this.scene.add(new THREE.HemisphereLight('#fff4e6', '#9a8ec8', 2.4));
    const d = new THREE.DirectionalLight('#fff0dc', 2); d.position.set(5, 10, 6); this.scene.add(d);
    this.clouds = [];
    for (let i = 0; i < 14; i++) { const c = A.clone('cloud', { shadow: false }); c.position.set((i % 7 - 3) * 5, -1 - (i % 3), -Math.floor(i / 7) * 8 + 2); c.scale.setScalar(1.5 + (i % 3) * .4); this.scene.add(c); this.clouds.push(c); }
    this.whale = A.clone('whale', { shadow: false }); this.whale.position.set(0, 1.5, -6); this.scene.add(this.whale);
    this.pick = new THREE.Mesh(new THREE.SphereGeometry(4, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); this.whale.add(this.pick);
  }
  enter() {
    const { input, ui } = this.ctx; ui.say('這裡是雲上小徑。點雲鯨就回島上', { ms: 5000 });
    input.set({
      down: () => {}, move: () => {}, cancel: () => {}, two: () => {},
      up: p => {
        if (p.moved > 12) return; const rc = new THREE.Raycaster();
        rc.setFromCamera(new THREE.Vector2(p.x / innerWidth * 2 - 1, -p.y / innerHeight * 2 + 1), this.camera);
        if (rc.intersectObject(this.pick).length) { this.ctx.audio.play('whale'); this.ctx.scenes.go('island'); }
      },
    });
  }
  exit() {}
  update(dt, t) { this.whale.position.y = 1.5 + Math.sin(t) * .3; this.whale.rotation.y = Math.sin(t * .3) * .3; this.clouds.forEach((c, i) => { c.position.x += dt * .3 * (1 + i % 2); if (c.position.x > 18) c.position.x = -18; }); this.ctx.ui.update(dt, this.camera); }
  render(r) { r.render(this.scene, this.camera); }
  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
}
