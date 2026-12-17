// 載入畫面：雲鯨從雲海一側游到另一側，游完就是載入完成（規格 0.1：不顯示百分比或轉圈）。
// 只用 Canvas 2D，跟 three.js 無關，所以在大檔案下載前就能先畫出來。
export function startLoading(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = Math.min(devicePixelRatio || 1, 2);
  const resize = () => { W = canvas.clientWidth; H = canvas.clientHeight; canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  resize(); addEventListener('resize', resize);
  // 體素雲鯨（側面），每格一個方塊；0 空、1 身體、2 腹部、3 眼睛、4 鰭（深色）
  const WH = [
    '..........1111111..........',
    '.......11111111111111......',
    '.....1111111111111111111...',
    '...111111111111111111111144',
    '..11131111111111111111111144',
    '.1111111111111111111111111.4',
    '11111111111111111111111111..',
    '2222221111111111111111111...',
    '.222222221111111441111111...',
    '..22222222222111..4411......',
    '....222222222222.....',
  ];
  const COL = { 1: '#8388B5', 2: '#F6DCCD', 3: '#3d3556', 4: '#626B9A' };
  const clouds = Array.from({ length: 14 }, (_, i) => ({ x: Math.random(), y: .15 + Math.random() * .8, s: .6 + Math.random() * 1.1, v: .01 + Math.random() * .02, d: i % 3 }));
  let shown = 0, target = 0, finishing = false, exitX = 0, resolveDone, t0 = performance.now(), raf;
  const doneP = new Promise(r => resolveDone = r);
  function voxCloud(x, y, s, a) {
    ctx.globalAlpha = a; ctx.fillStyle = '#fbf3fb';
    const u = 14 * s;
    [[0, 1, 6, 2], [1, 0, 3, 1], [2, -1, 2, 1], [4, 0, 1, 1], [-1, 2, 8, 1]].forEach(([cx, cy, w, h]) => ctx.fillRect(x + cx * u, y + cy * u, w * u, h * u));
    ctx.fillStyle = '#e7d6f0'; ctx.fillRect(x - u, y + 3 * u, 8 * u, u * .6);
    ctx.globalAlpha = 1;
  }
  function frame(now) {
    const t = (now - t0) / 1000;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#9b8fc8'); g.addColorStop(.45, '#e9b9cf'); g.addColorStop(.75, '#f6d4cf'); g.addColorStop(1, '#a9a6d6');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 太陽
    const sg = ctx.createRadialGradient(W * .28, H * .24, 2, W * .28, H * .24, W * .3);
    sg.addColorStop(0, 'rgba(255,244,210,.95)'); sg.addColorStop(.18, 'rgba(255,236,200,.6)'); sg.addColorStop(1, 'rgba(255,220,220,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
    for (const c of clouds) if (c.d < 2) voxCloud(((c.x + t * c.v) % 1.3 - .15) * W, c.y * H, c.s * (W / 400), .55 + c.d * .2);
    // 雲鯨：顯示進度緩追目標，最後一段由 finishing 推出畫面
    shown += (target - shown) * .06;
    const u = Math.max(5, W / 64);
    const ww = WH[0].length * u;
    let x = -ww + shown * (W * .5 + ww * .5);
    if (finishing) { exitX += (W * 1.2 - exitX) * .05 + 4; x += exitX; if (x > W + 10) { cancelAnimationFrame(raf); resolveDone(); return; } }
    const y = H * .52 + Math.sin(t * 2.2) * u * .8;
    WH.forEach((row, ry) => [...row].forEach((ch, rx) => {
      if (ch === '.') return;
      // 尾巴擺動：越後面（左）的格子位移越大
      const wob = Math.sin(t * 4 - rx * .35) * u * .6 * Math.max(0, (rx - 17) / 10);
      const X = x + (27 - rx) * u;
      ctx.fillStyle = COL[ch]; ctx.fillRect(X, y + ry * u + wob, u + .5, u + .5);
      if (ch === '1' && ry < 3) { ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(X, y + ry * u + wob, u + .5, u * .35); }
    }));
    // 噴氣
    const px = x + (27 - 9) * u, py = y - u;
    for (let i = 0; i < 3; i++) { const k = (t * .8 + i / 3) % 1; ctx.globalAlpha = (1 - k) * .7; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px + Math.sin(i * 2 + t) * u, py - k * u * 5, u * (.5 + k), 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    for (const c of clouds) if (c.d === 2) voxCloud(((c.x + t * c.v * 1.6) % 1.3 - .15) * W, c.y * H, c.s * 1.4 * (W / 400), .9);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return {
    progress(p) { target = Math.max(target, Math.min(1, p)); },
    finish() { target = 1; finishing = true; return doneP; },
    hide() { const el = canvas.parentElement; el.style.opacity = 0; el.style.pointerEvents = 'none'; setTimeout(() => el.remove(), 900); },
  };
}
