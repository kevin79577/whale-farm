// 素材載入：GLB（美術 v0.1 交付，檔名改成英文方便網址）＋粒子貼圖。
// 對照表見 tools/assetmap.tsv。clone() 共用幾何與材質，不會重複佔記憶體。
import * as THREE from 'three';
import { GLTFLoader } from '../../vendor/addons/GLTFLoader.js';

export const GLB = ['island', 'expand', 'cloud', 'fence', 'tree', 'grass', 'soil_dry', 'soil_wet',
  'wheat_0', 'wheat_1', 'wheat_2', 'wheat_3', 'wheat_item', 'radish_0', 'radish_1', 'radish_2', 'radish_3', 'radish_item',
  'cabin', 'foundation', 'beam', 'silo', 'well', 'whale', 'babywhale', 'player', 'pompom', 'pu', 'crow',
  'seedbag', 'can', 'basket', 'drift', 'wood', 'stone', 'cotton', 'raincloud', 'shell',
  'mailbox', 'diary_closed', 'diary_open', 'bud_closed', 'bud_open', 'hourglass', 'envelope', 'ordersign', 'bubble',
  'firefly', 'grassmark', 'ghosthand', 'star'];
export const FX = ['water', 'sparkle', 'seed', 'chip', 'puff', 'feather', 'dust', 'ring'];

export class Assets {
  constructor() { this.models = {}; this.anims = {}; this.tex = {}; this.failed = []; }
  async loadAll(onProgress) {
    const loader = new GLTFLoader();
    const tl = new THREE.TextureLoader();
    const total = GLB.length + FX.length; let done = 0;
    const tick = () => onProgress?.(++done / total);
    await Promise.all([
      ...GLB.map(n => loader.loadAsync(`assets/glb/${n}.glb`).then(g => {
        g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        this.models[n] = g.scene; this.anims[n] = g.animations; tick();
      }).catch(e => { this.failed.push([n, String(e)]); console.warn('GLB 載入失敗', n, e); tick(); })),
      ...FX.map(n => tl.loadAsync(`assets/fx/${n}.png`).then(t => { t.colorSpace = THREE.SRGBColorSpace; this.tex[n] = t; tick(); })),
    ]);
    return this;
  }
  clone(n, { shadow = true, receive = true } = {}) {
    const src = this.models[n];
    if (!src) return new THREE.Group();
    const o = src.clone(true);
    o.traverse(m => { if (m.isMesh) { m.castShadow = shadow; m.receiveShadow = receive; } });
    return o;
  }
  // 給需要單獨改色／發光的物件用：材質各自複製一份
  cloneUnique(n, opts) {
    const o = this.clone(n, opts);
    o.traverse(m => { if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map(x => x.clone()) : m.material.clone(); });
    return o;
  }
  mixer(obj, n, clip = 0, { speed = 1, loop = true } = {}) {
    const clips = this.anims[n] || []; if (!clips.length) return null;
    const mix = new THREE.AnimationMixer(obj);
    const c = typeof clip === 'string' ? clips.find(a => a.name === clip) : clips[clip];
    const act = mix.clipAction(c); act.timeScale = speed; if (!loop) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; }
    act.play();
    mix.actions = Object.fromEntries(clips.map(a => [a.name, mix.clipAction(a)]));
    return mix;
  }
}
