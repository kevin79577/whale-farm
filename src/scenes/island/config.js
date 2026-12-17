// 島嶼場景的數值（來源：玩法規格 v1.0 §2、§5、§6、§7、§8、§9.3）。
// [自訂] 標記的是規格沒寫、v0.1 自行決定的細節，會列在技術說明.md。

export const CROPS = {
  wheat:  { name: '雲麥',     grow: 60, yield: 3, full: 2, price: 0, item: 'wheat_item' },
  radish: { name: '泡泡蘿蔔', grow: 90, yield: 2, full: 4, price: 2, item: 'radish_item' },
};
// 作物各階段模型的放大倍數（0 種子、1 幼芽…）。模型原檔太小，遠景看不出種了什麼，在程式裡放大，不改 GLB。
export const CROP_STAGE_SCALE = { 0: 2, 1: 2, 2: 1, 3: 1 };
// 種子落土：從多高掉下、整段動畫秒數
export const SEED_DROP = { height: .7, time: .55 };
export const TUTORIAL_GROW = 15;        // §8 第 8 步：教學專用 15 s
export const WET_TIME = 45;             // 澆水濕潤 45 s
export const RAIN_WET_TIME = 90;

// §9.3 縮短版一季 8 分鐘（秒）
export const PHASES = [
  { id: 'sow',     name: '播種', len: 90 },
  { id: 'tend',    name: '照料', len: 150 },
  { id: 'harvest', name: '收成交單', len: 90 },
  { id: 'build',   name: '蓋房', len: 60 },
  { id: 'storm',   name: '暴風夜', len: 60 },
  { id: 'dawn',    name: '結算', len: 30 },
];
export const SEASON_LEN = PHASES.reduce((a, p) => a + p.len, 0);

// §5.4 蓬蓬訂單（輪流出）
export const ORDERS = [
  { need: { wheat: 6 },  reward: { wood: 5, shell: 6 } },
  { need: { wheat: 10 }, reward: { wood: 8, shell: 10 } },
];
export const TUTORIAL_ORDER = { need: { wheat: 3 }, reward: { wood: 5, shell: 6 } };  // §8 第 10 步（獎勵 [自訂]＝第一張單的獎勵）
export const ORDER_LIMIT = 180, ORDER_FAST = 90, ORDER_NEXT = 20;

export const CABIN_COST = { wood: 6, stone: 2 };
export const CABIN_BUILD = 20;

// §6.3 第 1 夜 4 隻 × 單人 0.6 → 3 隻；v0.1 暴風夜只有 60 s，間隔 [自訂] 20 s
export const STORM = { crows: 3, gap: 20, first: 4, arrive: 12, puShoo: 20, steal: 2 };
export const TUTORIAL_STORM = { len: 30, crows: 2, gap: 9, first: 4, arrive: 12 };
export const STAR_MULT = [1.0, 1.1, 1.25, 1.5];

export const LEVELS = [0, 80];          // v0.1 做到 Lv2
// 每日漂流木（§5.1）[自訂] 內容
export const DRIFT = { wood: 4, stone: 2, cotton: 1, shell: 2 };
export const TUTORIAL_DRIFT = { wood: 6, stone: 3, rainCloud: 1 };

export const WALK_SPEED = 2.0, MAX_WALK = 15, ISLAND_R = 7.15;
export const REACH = 3.0;               // 準心／手勢對準距離（§2.1：≤ 3.0 m，從角色量 [自訂]）
