// 存檔：v0.1 存在瀏覽器本機（localStorage），資料結構設計成之後能原封不動搬到 Supabase。
//
// 對應的 Supabase 資料表（v0.2 再建，這裡先定好形狀）：
//   create table islands (
//     id uuid primary key,              -- = data.islandId
//     owner_id uuid references auth.users, -- = data.ownerId（v0.1 為 null）
//     schema_version int not null,      -- = data.version
//     data jsonb not null,              -- 整份 IslandSave（下方 defaultIsland 的形狀）
//     updated_at timestamptz not null   -- = data.updatedAt
//   );
// SaveStore 介面只有 load() / save(data)，之後寫一個 SupabaseSaveStore 換掉 LocalSaveStore 即可，遊戲程式不用改。
// 時間欄位一律存「遊戲內經過秒數」或 ISO 日期字串，不存 Date 物件、不存 three.js 物件。

export const SAVE_VERSION = 2;

export function newId() {
  const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function defaultIsland() {
  return {
    version: SAVE_VERSION,
    islandId: newId(),
    ownerId: null,
    createdAt: new Date().toISOString(),
    updatedAt: null,
    seedColor: null,                    // 'blue' | 'pink' | 'yellow' | 'green'
    tutorial: { step: 0, done: false },
    season: { n: 0, t: 0, running: false, ended: false, orders: 0, stolen: 0, fed: 0, stars: 0 },
    whale: { fullness: 0, level: 1 },
    inv: { radishSeed: 0, wheat: 0, radish: 0, wood: 0, stone: 0, cotton: 0, shell: 0, rainCloud: 0 },
    hand: 'wheat',                      // 手上的種子
    plots: [],                          // [{ id, crop: null|'wheat'|'radish', grow: 濕潤累積秒, wet: 剩餘濕潤秒 }]
    cabin: { state: 'none', t: 0 },     // none | foundation | raised | building | done
    order: null,                        // { kind, need:{wheat:n}, reward:{...}, age, wait }
    drift: { lastDay: null, waiting: false },
    player: { x: 0, z: 5.4, rot: Math.PI },
    settings: { motion: null, alt: { look: true, plant: true, water: true, harvest: true, shoo: true }, sfx: 0.8, music: 0.5 },
    stats: { harvested: 0, planted: 0, ordersTotal: 0, saves: 0 },
  };
}

const MIGRATIONS = {
  // v1 → v2：舊版預設把 5 個體感動作全關（花苞是闔的），搖手機完全沒反應。全部打開。
  1: d => { if (d.settings) d.settings.alt = { look: true, plant: true, water: true, harvest: true, shoo: true }; return d; },
};

export function migrate(d) {
  let v = +(d.version || 1);
  if (v > SAVE_VERSION) throw new Error('存檔來自較新的版本');
  while (v < SAVE_VERSION) { d = MIGRATIONS[v](d); v++; d.version = v; }
  // 補上新增欄位（防呆：舊檔缺的欄位用預設值）
  const def = defaultIsland();
  for (const k of Object.keys(def)) if (d[k] === undefined) d[k] = def[k];
  for (const k of ['inv', 'season', 'whale', 'settings', 'stats', 'cabin', 'drift', 'player', 'tutorial'])
    d[k] = { ...def[k], ...d[k] };
  d.settings.alt = { ...def.settings.alt, ...d.settings.alt };
  return d;
}

function valid(d) { return d && typeof d === 'object' && d.islandId && Array.isArray(d.plots) && d.inv && d.whale; }

export class LocalSaveStore {
  constructor(key = 'whalefarm.island') { this.key = key; this.bak = key + '.bak'; }
  load() {
    for (const k of [this.key, this.bak]) {
      try { const raw = localStorage.getItem(k); if (!raw) continue; const d = migrate(JSON.parse(raw)); if (valid(d)) return d; }
      catch (e) { console.warn('讀檔失敗，改讀備份', k, e); }
    }
    return null;
  }
  save(d) {
    d.updatedAt = new Date().toISOString();
    const raw = JSON.stringify(d);
    // localStorage 單一 key 的寫入是整筆替換；先把上一份好的存檔留作 .bak，讀檔失敗時退回
    try {
      const prev = localStorage.getItem(this.key); if (prev) localStorage.setItem(this.bak, prev);
      localStorage.setItem(this.key, raw); return true;
    } catch (e) { console.warn('存檔失敗', e); return false; }
  }
  clear() { localStorage.removeItem(this.key); localStorage.removeItem(this.bak); }
}
