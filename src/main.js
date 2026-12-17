// 進入點：只負責把錯誤擋下來、啟動 game.js。
import { boot } from './game.js';
boot().catch(e => { console.error(e); window.__game = Object.assign(window.__game || {}, { bootError: String(e?.stack || e) }); });
