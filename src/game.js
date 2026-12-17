// 啟動流程：載入畫面（雲鯨游過）→ 讀資源 → 讀存檔 → 建場景 → 進島。
import { Engine } from './core/engine.js';
import { Assets } from './core/assets.js';
import { LocalSaveStore, defaultIsland } from './core/save.js';
import { UI } from './core/ui.js';
import { Audio } from './core/audio.js';
import { Input } from './core/input.js';
import { Motion } from './core/motion.js';
import { SceneManager } from './core/sceneManager.js';
import { startLoading } from './core/loading.js';

export async function boot() {
  const t0 = performance.now();
  window.__game = { ready: false };
  const loading = startLoading(document.getElementById('loadc'));
  const engine = new Engine(document.getElementById('gl'));
  const assets = new Assets();
  await assets.loadAll(p => loading.progress(p * .95));
  if (assets.failed.length) console.warn('missing assets', assets.failed);
  const store = new LocalSaveStore();
  const data = store.load() || defaultIsland();
  const ui = new UI();
  const audio = new Audio(); audio.setVolume(data.settings.sfx, data.settings.music);
  const input = new Input(engine.canvas);
  const motion = new Motion();
  const ctx = { engine, assets, ui, audio, input, motion, store, data };
  // 體感權限：iOS 每次載入頁面都要在一次點擊裡重新呼叫 requestPermission（之前允許過就不會再跳窗）；
  // Android 不需要權限，載入後直接開始監聽。第一次玩（還沒走到教學第 1 步）時交給教學去要，好讓小噗先說明理由。
  const wantMotion = () => { const st = ctx.data.settings.motion; return st === true || (st == null && ctx.data.tutorial.done); };
  if (!motion.needsPermission) { if (ctx.data.settings.motion !== false) motion.request(); }
  else {
    // 每一下觸控結束（touchend；桌機是 click）都在事件裡同步檢查：有登記要權限就發出；讀檔進來的玩家第一次點畫面就自動要
    const first = () => {
      if (motion.flushAsk()) return;
      if (motion.granted || motion._req || motion.autoTried || !wantMotion()) return;
      motion.autoTried = true; motion.request().then(ok => { window.__game.motionAsk = { ok, ...motion.permLog }; });
    };
    addEventListener('touchend', first, true); addEventListener('click', first, true);
  }
  const sm = ctx.scenes = new SceneManager(ctx);
  sm.register('island', () => import('./scenes/island/islandScene.js').then(m => m.default));
  sm.register('walk', () => import('./scenes/walk/walkScene.js').then(m => m.default));
  const want = new URLSearchParams(location.search).get('scene') === 'walk' ? 'walk' : 'island';
  // 先把場景建好、畫出第一張畫面，再收掉載入畫面
  const make = await sm.registry.get(want)();
  sm.cache.set(want, await make(ctx));
  loading.progress(1);
  engine.start();
  await sm.go(want);
  await loading.finish(); loading.hide();
  window.__game.loadMs = Math.round(performance.now() - t0); window.__game.loadFromNav = Math.round(performance.now());
  window.__game.ready = true; window.__game.motion = motion;
  window.__game.go = id => sm.go(id); Object.defineProperty(window.__game, 'scene', { get: () => sm.currentId, configurable: true });
}
