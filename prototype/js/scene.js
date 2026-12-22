'use strict';
/* =========================================================
 * scene.js —— 全屏画布：背景、符文石台棋盘、棋子、战斗特效、开战 / 结算动画
 *
 * 坐标：
 *   世界坐标 (x, y) 和 battle.js 一致（六边形格，相邻格距离 1）
 *   屏幕坐标 = 原点 + 世界坐标 × U；纵向再乘 TILT，做出"斜着看桌面"的透视感
 *   棋子是立牌：脚踩在格子中心，身体（圆形肖像）立在上方
 * ========================================================= */

const TILT = 0.78;           // 纵向压缩 = 俯视角
const PLAT_M = 0.5;          // 石台比格子多出的边
const BENCH_SLOT_W = 0.9;    // 备战席每格宽（世界单位）
const SERIF = '"Noto Serif SC 98", "Noto Serif SC", "Source Han Serif SC", "Songti SC", "SimSun", serif';
const DISPLAY = '"Cinzel 98", "Noto Serif SC 98", "Noto Serif SC", serif';

const S = {
  cv: null, g: null, dpr: 1, W: 0, H: 0,
  U: 40, ox: 0, oy: 0, benchY: 0, benchX0: 0,
  cache: null, bg: null,
  motes: [], petals: [], parts: [], shake: 0, time: 0,
  anim: new Map(), aura: new Map(),   // 棋子 uid → 正在放的动画（落下、合成、弹一下）、羁绊生效时脚下的光
  hoverUnit: null, dropCell: null, dragGhost: null, itemTarget: null,
  peek: null,      // 点了玩家列表里的谁，对面半场就显示谁；null 显示下一个对手
  hiCard: null,    // 鼠标停在商店哪张牌上：手里同名的棋子亮起来
  // 两套镜头：LP 准备视角（棋盘在中间，四周是面板），LB 战斗视角（面板收起，棋盘放大到几乎全屏）
  LP: null, LB: null, cam: 0, camTarget: 0,
};

// ---------------- 坐标 ----------------
function w2s(x, y) { return [S.ox + x * S.U, S.oy + y * S.U * TILT]; }
function s2w(sx, sy) { return [(sx - S.ox) / S.U, (sy - S.oy) / (S.U * TILT)]; }
function tokenR(small) { return S.U * (small ? .32 : .4); }

// 玩家视角的格子 → 屏幕上的脚点
function posToScreen(pos) {
  if (pos.type === 'board') {
    const g = globalRC(0, pos.r, pos.c), w = hexWorld(g.R, g.c);
    return w2s(w.x, w.y);
  }
  return w2s(S.benchX0 + pos.i * BENCH_SLOT_W, S.benchY);
}

// 对面半场：准备阶段用来预览对手。格子（对手自己的视角）→ 屏幕上的脚点
function foeWorld(pos) { const g = globalRC(1, pos.r, pos.c); return hexWorld(g.R, g.c); }
function foeToScreen(pos) { const w = foeWorld(pos); return w2s(w.x, w.y); }
// 现在对面半场该显示谁：{ units, name, tag, real }。real = 真的是下一场要打的（镜像也算）
function previewFoe() {
  const h = game && game.human;
  if (!h || !h.alive || game.phase !== 'prep') return null;
  if (S.peek != null) {
    const p = game.players[S.peek];
    if (p && p.alive && !p.isHuman) { const m = game.nextMatch(h), real = !!m && m.foe === p; return { units: p.boardUnits(), name: p.name, tag: real ? '下个对手' : '查看', real }; }
    S.peek = null;
  }
  if (game.pve) {
    if (!game._wave || game._wave.r !== game.round) game._wave = { r: game.round, m: game.monsterSide(pveWave(game.round)) };
    const m = game._wave.m; return { units: m.boardUnits(), name: m.wave.title, tag: '野怪', real: true };
  }
  const m = game.nextMatch(h);
  return m ? { units: m.foe.boardUnits(), name: m.foe.name + (m.ghost ? '（镜像）' : ''), tag: '下个对手', real: true } : null;
}

// 屏幕坐标 → 格子：{type:'board', r, c} | {type:'bench', i} | {type:'enemy'} | null
function cellAt(sx, sy) {
  const [wx, wy] = s2w(sx, sy);
  if (Math.abs(wy - S.benchY) < .62) {
    const i = Math.round((wx - S.benchX0) / BENCH_SLOT_W);
    if (i >= 0 && i < CONFIG.benchSize) return { type: 'bench', i };
  }
  let best = null, bd = .62;
  for (let R = 0; R < CONFIG.rowsPerSide * 2; R++) for (let c = 0; c < CONFIG.boardCols; c++) {
    const w = hexWorld(R, c), d = Math.hypot(w.x - wx, (w.y - wy) * .9);
    if (d < bd) { bd = d; best = { R, c }; }
  }
  if (!best) return null;
  return best.R >= CONFIG.rowsPerSide ? { type: 'board', r: best.R - CONFIG.rowsPerSide, c: best.c } : { type: 'enemy' };
}

// ---------------- 尺寸 ----------------
function sceneResize() {
  fitUI();   // 先定界面缩放，棋盘再按剩下的空间摆
  S.dpr = Math.min(2, window.devicePixelRatio || 1);
  S.W = innerWidth; S.H = innerHeight;
  S.cv.width = S.W * S.dpr; S.cv.height = S.H * S.dpr;
  S.cv.style.width = S.W + 'px'; S.cv.style.height = S.H + 'px';
  sceneLayout();
}
// 把棋盘 + 备战席放进矩形 r 里，算出一套镜头参数
function computeLayout(r) {
  const worldTall = WORLD_H + PLAT_M * 2 + 1.75;                  // 石台 + 备战席
  const U = Math.max(24, Math.min((r.width - 20) / (WORLD_W + PLAT_M * 2 + .2), (r.height - 10) / (worldTall * TILT + 1.35)));
  const contentH = worldTall * TILT * U + 1.25 * U;   // 上面留出棋子的头，下面留出石台的厚度
  return {
    U, ox: r.left + r.width / 2 - WORLD_W * U / 2,
    oy: r.top + (r.height - contentH) / 2 + .95 * U + PLAT_M * TILT * U,
    benchY: WORLD_H + PLAT_M + 1.05,
    benchX0: WORLD_W / 2 - (CONFIG.benchSize - 1) * BENCH_SLOT_W / 2,
  };
}
function useLayout(L) { S.U = L.U; S.ox = L.ox; S.oy = L.oy; S.benchY = L.benchY; S.benchX0 = L.benchX0; S.bg = L.bg; S.cache = L.cache; }
function sceneLayout() {
  const center = document.getElementById('center').getBoundingClientRect();
  const top = document.getElementById('topbar').getBoundingClientRect().bottom;
  S.LP = computeLayout(center);
  // 战斗视角：除了顶栏和对阵条，整块屏幕都给棋盘
  const hud = 74 * ui.k;
  S.LB = computeLayout({ left: 20, top: top + hud, width: S.W - 40, height: S.H - top - hud - 4 });
  for (const [L, battle] of [[S.LP, false], [S.LB, true]]) { useLayout(L); L.bg = buildBackground(battle); L.cache = buildBoardCache(); }
  useLayout(S.cam >= 1 ? S.LB : S.LP);
}

// ---------------- 背景 ----------------
// battle = 战斗视角的背景：更暗、带一点余烬红，四周压得更黑
function buildBackground(battle = false) {
  const c = makeCanvas(S.W * S.dpr, S.H * S.dpr), g = c.getContext('2d');
  g.scale(S.dpr, S.dpr);
  const [cx, cy] = w2s(WORLD_W / 2, WORLD_H / 2);
  const gr = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(S.W, S.H) * .75);
  if (battle) { gr.addColorStop(0, '#3a2320'); gr.addColorStop(.4, '#160d0e'); gr.addColorStop(1, '#030203'); }
  else { gr.addColorStop(0, '#222733'); gr.addColorStop(.45, '#10131a'); gr.addColorStop(1, '#040507'); }
  g.fillStyle = gr; g.fillRect(0, 0, S.W, S.H);
  // 石材纹理压暗叠一层
  g.globalAlpha = .35; g.globalCompositeOperation = 'overlay';
  g.fillStyle = g.createPattern(stoneTexture(), 'repeat'); g.fillRect(0, 0, S.W, S.H);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  // 地面上的大法阵（很淡）
  g.save(); g.translate(cx, cy); g.scale(1, TILT);
  const R0 = S.U * 6.2;
  g.strokeStyle = 'rgba(230,196,126,.07)';
  for (const [r, lw] of [[R0, 2], [R0 * .93, 1], [R0 * 1.22, 1], [R0 * 1.3, 3]]) { g.lineWidth = lw; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); }
  for (let i = 0; i < 72; i++) {
    const a = i * Math.PI / 36, l = i % 6 ? .02 : .06;
    g.beginPath(); g.moveTo(Math.cos(a) * R0 * 1.22, Math.sin(a) * R0 * 1.22); g.lineTo(Math.cos(a) * R0 * (1.22 + l), Math.sin(a) * R0 * (1.22 + l)); g.stroke();
  }
  // 阵心是一朵线描樱花，花瓣尖从石台四周露出来
  const flower = new Path2D(sakuraD(0, 0, R0 * .93));
  g.fillStyle = 'rgba(244,160,184,.022)'; g.fill(flower);
  g.lineWidth = 1.5; g.strokeStyle = 'rgba(244,170,190,.13)'; g.stroke(flower);
  g.restore();
  // 暗角
  const vg = g.createRadialGradient(S.W / 2, S.H / 2, Math.min(S.W, S.H) * .35, S.W / 2, S.H / 2, Math.max(S.W, S.H) * .8);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, battle ? 'rgba(0,0,0,.85)' : 'rgba(0,0,0,.6)');
  g.fillStyle = vg; g.fillRect(0, 0, S.W, S.H);
  if (battle) {
    // 战场：棋盘下方一圈暗红的光，像余烬
    const eg = g.createRadialGradient(cx, cy + S.U * 2, 0, cx, cy + S.U * 2, S.U * 9);
    eg.addColorStop(0, 'rgba(255,90,40,.10)'); eg.addColorStop(1, 'rgba(255,90,40,0)');
    g.globalCompositeOperation = 'lighter'; g.fillStyle = eg; g.fillRect(0, 0, S.W, S.H); g.globalCompositeOperation = 'source-over';
  }
  return c;
}

// ---------------- 棋盘（静态部分缓存成一张图） ----------------
function hexPath(g, x, y, k = 1) {
  // 尖顶六边形，外接圆半径 = 1/√3（世界单位），乘透视
  const s = S.U / Math.sqrt(3) * k;
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 3;
    const px = x + Math.cos(a) * s, py = y + Math.sin(a) * s * TILT;
    i ? g.lineTo(px, py) : g.moveTo(px, py);
  }
  g.closePath();
}
function platformPath(g, x0, y0, x1, y1, cut) {
  const [ax, ay] = w2s(x0, y0), [bx, by] = w2s(x1, y1), cx = cut * S.U, cy = cut * S.U * TILT;
  g.beginPath();
  g.moveTo(ax + cx, ay); g.lineTo(bx - cx, ay); g.lineTo(bx, ay + cy); g.lineTo(bx, by - cy);
  g.lineTo(bx - cx, by); g.lineTo(ax + cx, by); g.lineTo(ax, by - cy); g.lineTo(ax, ay + cy); g.closePath();
}

function buildBoardCache() {
  const c = makeCanvas(S.W * S.dpr, S.H * S.dpr), g = c.getContext('2d');
  g.scale(S.dpr, S.dpr);
  const U = S.U, thick = U * .3;
  const stone = g.createPattern(stoneTexture(), 'repeat');

  const slab = (x0, y0, x1, y1, cut, topCol) => {
    // 侧面（厚度）
    g.save(); g.translate(0, thick);
    platformPath(g, x0, y0, x1, y1, cut);
    g.fillStyle = '#0b0910'; g.fill();
    g.restore();
    g.save();
    for (let k = thick; k > 0; k -= 2) { g.save(); g.translate(0, k); platformPath(g, x0, y0, x1, y1, cut); g.fillStyle = k > thick * .7 ? '#0d0b12' : '#17131e'; g.fill(); g.restore(); }
    g.restore();
    // 顶面
    platformPath(g, x0, y0, x1, y1, cut);
    g.save(); g.clip();
    g.fillStyle = topCol; g.fillRect(0, 0, S.W, S.H);
    g.globalAlpha = .9; g.fillStyle = stone; g.globalCompositeOperation = 'overlay'; g.fillRect(0, 0, S.W, S.H);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    const [mx, my] = w2s((x0 + x1) / 2, (y0 + y1) / 2);
    const lg = g.createRadialGradient(mx, my, 0, mx, my, (x1 - x0) * U * .7);
    lg.addColorStop(0, 'rgba(255,240,210,.07)'); lg.addColorStop(1, 'rgba(0,0,0,.35)');
    g.fillStyle = lg; g.fillRect(0, 0, S.W, S.H);
    g.restore();
    // 金边：外沿一道亮线，内侧一道细线
    platformPath(g, x0, y0, x1, y1, cut);
    g.lineWidth = 2; g.strokeStyle = PAL.gold2; g.stroke();
    g.save(); g.translate(0, 1); platformPath(g, x0, y0, x1, y1, cut); g.lineWidth = 1; g.strokeStyle = 'rgba(255,243,207,.25)'; g.stroke(); g.restore();
    platformPath(g, x0 + .14, y0 + .14, x1 - .14, y1 - .14, cut * .8);
    g.lineWidth = 1; g.strokeStyle = 'rgba(230,196,126,.28)'; g.stroke();
  };

  // 主石台
  slab(-PLAT_M, -PLAT_M, WORLD_W + PLAT_M, WORLD_H + PLAT_M, .6, '#23272f');

  // 中心法阵刻痕
  const [cx, cy] = w2s(WORLD_W / 2, WORLD_H / 2);
  g.save(); g.translate(cx, cy); g.scale(1, TILT);
  g.strokeStyle = 'rgba(230,196,126,.1)'; g.lineWidth = 1.2;
  for (const r of [2.2, 2.05, 1.2]) { g.beginPath(); g.arc(0, 0, r * U, 0, Math.PI * 2); g.stroke(); }
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.beginPath(); g.moveTo(Math.cos(a) * 1.2 * U, Math.sin(a) * 1.2 * U); g.lineTo(Math.cos(a) * 2.05 * U, Math.sin(a) * 2.05 * U); g.stroke(); }
  g.restore();

  // 格子
  for (let R = 0; R < CONFIG.rowsPerSide * 2; R++) for (let c = 0; c < CONFIG.boardCols; c++) {
    const w = hexWorld(R, c), [x, y] = w2s(w.x, w.y);
    const mine = R >= CONFIG.rowsPerSide;
    hexPath(g, x, y, .93);
    const tg = g.createLinearGradient(0, y - U * .5, 0, y + U * .5);
    tg.addColorStop(0, mine ? '#2b303b' : '#302a30'); tg.addColorStop(1, mine ? '#181b23' : '#1c171b');
    g.fillStyle = tg; g.fill();
    g.lineWidth = 2.2; g.strokeStyle = 'rgba(0,0,0,.8)'; g.stroke();
    hexPath(g, x, y + 1, .86); g.lineWidth = 1; g.strokeStyle = mine ? 'rgba(70,214,200,.10)' : 'rgba(255,77,94,.08)'; g.stroke();
  }

  // 中线
  const yMid = (hexWorld(3, 0).y + hexWorld(4, 0).y) / 2;
  const [lx, ly] = w2s(-PLAT_M + .2, yMid), [rx] = w2s(WORLD_W + PLAT_M - .2, yMid);
  const lgr = g.createLinearGradient(lx, 0, rx, 0);
  lgr.addColorStop(0, 'rgba(230,196,126,0)'); lgr.addColorStop(.5, 'rgba(230,196,126,.55)'); lgr.addColorStop(1, 'rgba(230,196,126,0)');
  g.fillStyle = lgr; g.fillRect(lx, ly - 1, rx - lx, 2);
  for (let i = 0; i < 9; i++) {
    const x = lx + (rx - lx) * (i + .5) / 9;
    g.save(); g.translate(x, ly); g.rotate(Math.PI / 4);
    g.fillStyle = i === 4 ? PAL.gold : 'rgba(230,196,126,.45)'; const s = i === 4 ? 5 : 3; g.fillRect(-s / 2, -s / 2, s, s);
    g.restore();
  }

  // 备战席：下方一条窄石台
  const bx0 = S.benchX0 - .62, bx1 = S.benchX0 + (CONFIG.benchSize - 1) * BENCH_SLOT_W + .62;
  slab(bx0, S.benchY - .62, bx1, S.benchY + .62, .3, '#1c1f27');
  for (let i = 0; i < CONFIG.benchSize; i++) {
    const [x, y] = w2s(S.benchX0 + i * BENCH_SLOT_W, S.benchY);
    g.beginPath(); g.ellipse(x, y, U * .36, U * .36 * TILT, 0, 0, Math.PI * 2);
    const sg = g.createRadialGradient(x, y - U * .1, 0, x, y, U * .36);
    sg.addColorStop(0, '#0a080e'); sg.addColorStop(1, '#16121d');
    g.fillStyle = sg; g.fill();
    g.lineWidth = 1; g.strokeStyle = 'rgba(230,196,126,.3)'; g.stroke();
  }
  return c;
}

// ---------------- 环境粒子 ----------------
function initMotes() {
  S.motes = [];
  for (let i = 0; i < 54; i++) S.motes.push(newMote(true));
  S.petals = [];
  for (let i = 0; i < 16; i++) S.petals.push(newPetal(true));
}
function newMote(anywhere) {
  return {
    x: Math.random() * S.W, y: anywhere ? Math.random() * S.H : S.H + 10,
    vy: -(6 + Math.random() * 16), vx: (Math.random() - .5) * 6, s: 1 + Math.random() * 2.2,
    a: .15 + Math.random() * .45, ph: Math.random() * 6, col: Math.random() < .7 ? '#e6c47e' : '#7cc8ff',
  };
}
function drawMotes(g, dt) {
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < S.motes.length; i++) {
    const m = S.motes[i];
    m.y += m.vy * dt; m.x += (m.vx + Math.sin(S.time * .8 + m.ph) * 4) * dt;
    if (m.y < -10) S.motes[i] = newMote(false);
    const a = m.a * (.6 + .4 * Math.sin(S.time * 2 + m.ph));
    g.globalAlpha = a;
    const sz = m.s * 6;
    g.drawImage(glowSprite(m.col, 32), m.x - sz / 2, m.y - sz / 2, sz, sz);
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}

// 飘落的樱花瓣：画在棋盘后面，不会挡住棋子；战斗时变淡
const PETAL_PATH = new Path2D(petalD(0, .5, 1));
const PETAL_COLS = ['#f7b9c8', '#ee9db3', '#fbd5dd'];
function newPetal(anywhere) {
  return {
    x: Math.random() * (S.W + 200) - 200, y: anywhere ? Math.random() * S.H : -12,
    vy: 14 + Math.random() * 14, vx: 6 + Math.random() * 10, s: 9 + Math.random() * 6,
    a: .4 + Math.random() * .3, ph: Math.random() * 6.28, rot: Math.random() * 6.28, vr: (Math.random() - .5) * .9,
    col: PETAL_COLS[Math.floor(Math.random() * PETAL_COLS.length)],
  };
}
function drawPetals(g, dt, fade) {
  if (!STORE.setting('petals')) return;
  for (let i = 0; i < S.petals.length; i++) {
    const p = S.petals[i];
    p.y += p.vy * dt; p.x += (p.vx + Math.sin(S.time * .9 + p.ph) * 14) * dt; p.rot += p.vr * dt;
    if (p.y > S.H + 12) S.petals[i] = newPetal(false);
    g.save(); g.globalAlpha = p.a * fade;
    g.translate(p.x, p.y); g.rotate(p.rot + Math.sin(S.time * .7 + p.ph) * .5);
    g.scale(p.s * (.45 + .55 * Math.abs(Math.cos(S.time * .8 + p.ph))), p.s);   // 横向忽宽忽窄 = 在空中翻转
    g.fillStyle = p.col; g.fill(PETAL_PATH);
    g.restore();
  }
}

// ---------------- 粒子特效 ----------------
function burst(x, y, color, n, o = {}) {
  for (let i = 0; i < n; i++) {
    const a = o.angle != null ? o.angle + (Math.random() - .5) * (o.spread || 1) : Math.random() * Math.PI * 2;
    const sp = (o.speed || 80) * (.4 + Math.random() * .8);
    S.parts.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * (o.flat ? TILT : 1) - (o.up || 0),
      life: (o.life || .5) * (.6 + Math.random() * .6), max: 0, s: (o.size || 3) * (.6 + Math.random() * .8),
      col: color, grav: o.grav ?? 0, kind: o.kind || 'glow', rot: Math.random() * 6, vr: (Math.random() - .5) * 12,
    });
    S.parts[S.parts.length - 1].max = S.parts[S.parts.length - 1].life;
  }
}
function drawParts(g, dt) {
  const keep = [];
  for (const p of S.parts) {
    p.life -= dt; if (p.life <= 0) continue;
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.grav * dt; p.vx *= .97; p.rot += p.vr * dt;
    const k = p.life / p.max;
    if (p.kind === 'petal') {
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = Math.min(1, k * 2);
      g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(p.s * (.45 + .55 * Math.abs(Math.cos(p.rot * 1.3))), p.s); g.fillStyle = p.col; g.fill(PETAL_PATH); g.restore();
    } else if (p.kind === 'shard') {
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = k;
      g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillStyle = p.col;
      g.beginPath(); g.moveTo(0, -p.s); g.lineTo(p.s * .6, p.s * .5); g.lineTo(-p.s * .6, p.s * .5); g.closePath(); g.fill(); g.restore();
    } else {
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = k;
      const sz = p.s * 4 * (.5 + k * .5);
      g.drawImage(glowSprite(p.col, 32), p.x - sz / 2, p.y - sz / 2, sz, sz);
    }
    keep.push(p);
  }
  S.parts = keep;
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}

// ---------------- 棋子的小动画 ----------------
// 只管画面，不影响对局。准备阶段的反馈都在这里：买来的牌落进备战席、三张合成一张、羁绊生效
const MERGE_T = .23, MERGE3_T = .5;   // 合成时，几张牌聚到一起要多久（2 星、3 星）。audio.js 的 star、star3 按这个时间卡点
function playAnim(u, kind, o = {}) { S.anim.set(u.uid, { kind, t: -(o.delay || 0), ...o }); }
function playAura(units, col) { units.forEach((u, i) => S.aura.set(u.uid, { t: -i * .04, col })); }
function tickAnims(dt) {
  for (const [k, a] of S.anim) if ((a.t += dt) > (a.kind === 'merge' ? a.T + .45 : .5)) S.anim.delete(k);
  for (const [k, a] of S.aura) if ((a.t += dt) > .8) S.aura.delete(k);
}
// 竖直的光柱
function drawBeam(g, x, y, w, h, col, a) {
  const fade = (c, k) => { const gr = g.createLinearGradient(0, y - h, 0, y); gr.addColorStop(0, hexA(c, 0)); gr.addColorStop(1, hexA(c, a * k)); return gr; };
  g.save(); g.globalCompositeOperation = 'lighter';
  g.fillStyle = fade(col, .22); for (let i = 0; i < 7; i++) { const b = w * (1 - i * .13); g.fillRect(x - b / 2, y - h, b, h); }   // 一层层变窄，两边才是柔的
  g.fillStyle = fade('#ffffff', .2); for (let i = 0; i < 3; i++) { const b = w * (.34 - i * .1); g.fillRect(x - b / 2, y - h, b, h); }
  g.restore();
}
// 画准备阶段的一个棋子，连同它正在放的动画
function drawPrepToken(g, u, small) {
  const [x, y] = posToScreen(u.pos), r = tokenR(small), a = S.anim.get(u.uid), au = S.aura.get(u.uid);
  const o = { small, items: u.items, hover: u === S.hoverUnit || u === S.itemTarget, seed: u.uid, same: S.hiCard === u.card.id };
  if (!small && S.hint) { const st = S.hint.get(u); if (st && (st.on || u === S.hoverUnit)) o.stance = st.on; }
  if (au && au.t > 0) {   // 羁绊生效：脚下一圈光往外扩
    const p = au.t / .8;
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - p; g.strokeStyle = au.col; g.lineWidth = 3 * (1 - p) + 1;
    g.beginPath(); g.ellipse(x, y, r * (.9 + p * 1.1), r * (.9 + p * 1.1) * TILT * .6, 0, 0, Math.PI * 2); g.stroke(); g.restore();
    drawBeam(g, x, y, r * 1.5, r * 3.2, au.col, .4 * (1 - p));
  }
  if (!a) { drawToken(g, u.card, u.star, x, y, o); return; }
  if (a.kind === 'land') {
    if (a.t < 0) return;   // 牌还在飞过来的路上
    const f = a.fall || .13, h = a.h ?? .5, p = Math.min(1, a.t / f), s = clamp01((a.t - f) / .24);
    if (p >= 1 && !a.done) { a.done = true; burst(x, y, cardColor(u.card), 8, { speed: 80, life: .35, size: 2.4, flat: true }); SFX.play('land'); }
    const sq = p < 1 ? 0 : Math.sin(s * Math.PI) * (1 - s) * .32;   // 落地时压扁一下再弹回来
    drawToken(g, u.card, u.star, x, y, { ...o, lift: (1 - p * p) * S.U * h, sx: 1 + sq * .7, sy: 1 - sq });
  } else if (a.kind === 'punch') {
    const s = clamp01(a.t / .3), k = 1 + Math.sin(s * Math.PI) * .16;
    drawToken(g, u.card, u.star, x, y, { ...o, sx: k, sy: k, flash: .1 * (1 - s) });
  } else if (a.kind === 'merge') {
    const three = u.star === 3, p = clamp01(a.t / a.T), col = three ? '#ffd36a' : '#bcd8ff';
    if (p < 1) {
      drawToken(g, u.card, u.star - 1, x, y, { ...o, lift: three ? easeInOut(p) * S.U * .35 : 0, flash: p * .1 });
      const cy = y - r * 1.08, e = p * p;
      for (const [sx, sy, sm] of a.from) {   // 另外两张飞过来，边飞边缩小
        const fx = sx + (x - sx) * e, fy = sy + (y - sy) * e - Math.sin(p * Math.PI) * S.U * .5;
        g.save(); g.globalAlpha = .9; drawToken(g, u.card, u.star - 1, fx, fy, { small: sm, sx: 1 - e * .5, sy: 1 - e * .5, alpha: 1 - e * .4 }); g.restore();
        if (Math.random() < .7) S.parts.push({ x: fx, y: fy - r, vx: 0, vy: 0, life: .3, max: .3, s: 3.5, col, grav: 0, kind: 'glow', rot: 0, vr: 0 });
      }
      g.globalCompositeOperation = 'lighter'; const gs = r * 3 * p; g.drawImage(glowSprite(col, 64), x - gs, cy - gs, gs * 2, gs * 2); g.globalCompositeOperation = 'source-over';
      return;
    }
    const q = clamp01((a.t - a.T) / .42), cy = y - r * 1.08;
    if (!a.done) {
      a.done = true;
      burst(x, cy, col, three ? 40 : 20, { speed: three ? 220 : 150, life: three ? 1 : .6, size: three ? 4 : 3.2 });
      if (three) { burst(x, cy, '#fff3cf', 18, { speed: 140, life: .8, size: 4, kind: 'shard', grav: 260, up: 160 }); for (const c of PETAL_COLS) burst(x, cy, c, 7, { speed: 150, life: 1.5, size: 7, kind: 'petal', grav: 60, up: 60 }); S.shake = Math.max(S.shake, 5); }
      else S.shake = Math.max(S.shake, 1.5);
    }
    drawBeam(g, x, y, r * (three ? 2.6 : 1.7) * (1 - q * .6), S.U * (three ? 4 : 2.2), col, .75 * (1 - q));
    const k = 1 + (three ? .5 : .32) * Math.pow(1 - q, 2) * Math.cos(q * 7);
    drawToken(g, u.card, u.star, x, y, { ...o, sx: k, sy: k, flash: .2 * (1 - clamp01(q * 1.6)) });
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - q; g.strokeStyle = col; g.lineWidth = 4 * (1 - q) + .5;
    const rr = r * (.8 + easeOut(q) * (three ? 3.4 : 2)); g.beginPath(); g.ellipse(x, y, rr, rr * TILT * .7, 0, 0, Math.PI * 2); g.stroke(); g.restore();
  }
}

// ---------------- 棋子 ----------------
const MONSTER_METAL = ['#ff9b8a', '#a3302a', '#3a0d0b'];
function ringGrad(g, tier, cy, r, monster) {
  const m = monster ? MONSTER_METAL : TIER_METAL[tier];
  const gr = g.createLinearGradient(0, cy - r, 0, cy + r);
  gr.addColorStop(0, m[0]); gr.addColorStop(.5, m[1]); gr.addColorStop(.52, m[2]); gr.addColorStop(1, m[1]);
  return gr;
}
function starShape(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath();
}

// (sx, sy) 是脚点。o: team(0 己方 / 1 敌方), hp, mana, shield, flash, stun, items, hover, alpha, small, lift, ghost, sx / sy（以脚点为准的横竖缩放）
function drawToken(g, card, star, sx, sy, o = {}) {
  const r = tokenR(o.small), team = o.team || 0;
  const tcol = team ? PAL.enemy : PAL.ally;
  const lift = o.lift || 0;
  const cy = sy - r * 1.08 - lift + Math.sin(S.time * 2.2 + (o.seed || 0)) * r * .03;
  g.save();
  if (o.sx) { g.translate(sx, sy); g.scale(o.sx, o.sy); g.translate(-sx, -sy); }
  g.globalAlpha = o.alpha ?? 1;

  // 3 星：脚下一圈缓缓转动的金色光环
  if (star === 3 && !card.monster) {
    g.save(); g.globalCompositeOperation = 'lighter';
    g.translate(sx, sy); g.scale(1, TILT * .55);
    const rr = r * 1.3, rot = S.time * .9;
    g.globalAlpha = (o.alpha ?? 1) * (.65 + .2 * Math.sin(S.time * 2)); g.drawImage(glowSprite('#ffcf6a', 64), -rr * 1.6, -rr * 1.6, rr * 3.2, rr * 3.2);
    for (let i = 0; i < 3; i++) {
      g.globalAlpha = (o.alpha ?? 1) * (.75 + .25 * Math.sin(S.time * 3 + i));
      g.strokeStyle = i ? '#ffd36a' : '#fff3cf'; g.lineWidth = i ? 3 : 4;
      g.beginPath(); g.arc(0, 0, rr + i * 4, rot + i * 2.1, rot + i * 2.1 + 1.9); g.stroke();
      g.beginPath(); g.arc(0, 0, rr + i * 4, rot + i * 2.1 + Math.PI, rot + i * 2.1 + Math.PI + .7); g.stroke();
    }
    g.restore();
  }

  // 底座：阵营光 + 队伍色圈
  g.globalCompositeOperation = 'lighter';
  const gs = r * 2.6;
  g.globalAlpha = (o.alpha ?? 1) * .55;
  g.drawImage(glowSprite(cardColor(card), 64), sx - gs / 2, sy - gs * TILT / 2, gs, gs * TILT);
  g.globalAlpha = o.alpha ?? 1;
  g.globalCompositeOperation = 'source-over';
  g.beginPath(); g.ellipse(sx, sy, r * .95, r * .95 * TILT * .55, 0, 0, Math.PI * 2);
  g.fillStyle = 'rgba(6,5,10,.75)'; g.fill();
  g.lineWidth = 2; g.strokeStyle = hexA(tcol, .85); g.stroke();
  // 立牌的支杆
  g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(sx - r * .08, cy + r * .8, r * .16, sy - cy - r * .8);

  // 肖像
  g.save();
  g.beginPath(); g.arc(sx, cy, r * .86, 0, Math.PI * 2); g.clip();
  const art = cardArt(card, 160, 160), D = r * 2.45;
  g.drawImage(art, sx - D / 2, cy - D * .47, D, D);
  if (o.flash > 0) { g.fillStyle = `rgba(255,255,255,${o.flash / .12 * .55})`; g.fillRect(sx - r, cy - r, r * 2, r * 2); }
  g.restore();

  // 金属环
  g.beginPath(); g.arc(sx, cy, r * .93, 0, Math.PI * 2);
  g.lineWidth = r * .17; g.strokeStyle = ringGrad(g, card.tier, cy, r, card.monster); g.stroke();
  g.beginPath(); g.arc(sx, cy, r * 1.03, 0, Math.PI * 2); g.lineWidth = 2.6; g.strokeStyle = '#07080b'; g.stroke();
  g.beginPath(); g.arc(sx, cy, r * .84, 0, Math.PI * 2); g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,.7)'; g.stroke();
  // 队伍色：环的下半圈
  g.beginPath(); g.arc(sx, cy, r * 1.07, Math.PI * .2, Math.PI * .8); g.lineWidth = r * .1; g.strokeStyle = tcol; g.stroke();
  if (o.hover) {
    g.globalCompositeOperation = 'lighter';
    g.beginPath(); g.arc(sx, cy, r * 1.16, 0, Math.PI * 2); g.lineWidth = 2; g.strokeStyle = 'rgba(255,243,207,.9)'; g.stroke();
    g.globalCompositeOperation = 'source-over';
  }

  if (o.same) {   // 商店里正指着同一张牌
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = .7 + .3 * Math.sin(S.time * 7);
    g.beginPath(); g.arc(sx, cy, r * 1.2, 0, Math.PI * 2); g.lineWidth = Math.max(2.5, r * .13); g.strokeStyle = '#ffe08a'; g.stroke();
    const q = r * 3.2; g.globalAlpha *= .5; g.drawImage(glowSprite('#ffcf6a', 64), sx - q / 2, cy - q / 2, q, q); g.restore();
  }

  // 星级（S 卡是一顶王冠）
  let topY = cy - r * 1.02;
  if (!card.monster) {
    if (card.tier === 'S') {
      drawIcon(g, 'crown', sx, topY - r * .08, r * .5, { fill: ringGrad(g, 'S', topY - r * .3, r * .3), outline: '#000', outlineW: 3 });
    } else {
      const ss = r * .2, n = star;
      for (let i = 0; i < n; i++) {
        const x = sx + (i - (n - 1) / 2) * ss * 2.1;
        starShape(g, x, topY - ss * .2, ss);
        g.fillStyle = star === 3 ? '#ffe28a' : star === 2 ? '#cfe1ff' : '#e0b27a'; g.fill();
        g.lineWidth = 2; g.lineJoin = 'round'; g.strokeStyle = '#07080b'; g.stroke();
      }
    }
    topY -= r * .32;
  }

  // 血条 / 法力
  if (o.hp != null) {
    const bw = r * 2.1, bh = Math.max(5, r * .21), bx = sx - bw / 2, by = topY - bh - 3;
    g.fillStyle = '#07080b'; g.fillRect(bx - 2, by - 2, bw + 4, bh + (o.mana != null ? 7.5 : 4));
    const hg = g.createLinearGradient(0, by, 0, by + bh);
    if (team) { hg.addColorStop(0, '#ff8a8a'); hg.addColorStop(1, '#b3203a'); } else { hg.addColorStop(0, '#9ff0b8'); hg.addColorStop(1, '#228a52'); }
    g.fillStyle = hg; g.fillRect(bx, by, bw * Math.max(0, o.hp), bh);
    if (o.shield > 0) { g.fillStyle = 'rgba(240,246,255,.85)'; g.fillRect(bx + bw * Math.max(0, o.hp), by, Math.min(bw * (1 - o.hp), bw * o.shield), bh); }
    g.fillStyle = 'rgba(0,0,0,.55)';
    for (let k = 300; k < o.maxHp; k += 300) g.fillRect(bx + bw * k / o.maxHp, by, 1, bh);
    g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(bx, by, bw * Math.max(0, o.hp), 1);
    if (o.mana != null) { g.fillStyle = '#6cc0ff'; g.fillRect(bx, by + bh + 1.5, bw * Math.min(1, o.mana), 2.5); }
  }

  // 装备：环下方一排小宝石
  if (o.items && o.items.length) {
    const s = Math.max(7, r * .3), n = o.items.length;
    for (let i = 0; i < n; i++) {
      const it = ITEMS[o.items[i]], x = sx + (i - (n - 1) / 2) * (s + 3) - s / 2, y = cy + r * .78;
      g.fillStyle = '#0a080e'; g.fillRect(x - 1.5, y - 1.5, s + 3, s + 3);
      g.fillStyle = it.color; g.fillRect(x, y, s, s);
      if (!it.comp) { g.fillStyle = it.color2; g.beginPath(); g.moveTo(x + s, y); g.lineTo(x + s, y + s); g.lineTo(x, y + s); g.closePath(); g.fill(); g.strokeStyle = PAL.gold; g.lineWidth = 1; g.strokeRect(x - .5, y - .5, s + 1, s + 1); }
    }
  }

  // 站位天赋生效：左下角一枚职业小徽记
  if (o.stance != null) {
    const bx = sx - r * .92, by = cy + r * .42, br = Math.max(6, r * .31);
    g.beginPath(); g.arc(bx, by, br, 0, Math.PI * 2); g.fillStyle = o.stance ? '#3a2a10' : '#14161c'; g.fill();
    g.lineWidth = 1.6; g.strokeStyle = o.stance ? '#ffd98a' : '#5c6070'; g.stroke();
    drawIcon(g, card.classes[0], bx, by, br * 1.35, { fill: o.stance ? '#ffe9b0' : '#7b8092' });
  }

  // 被嘲讽：头顶一个红色怒纹；被诅咒：血条旁一枚裂开的紫色盾
  if (o.taunted) {
    const ty = topY - r * .32, k = 1 + .12 * Math.sin(S.time * 10);
    g.save(); g.translate(sx + r * .82, ty); g.scale(k, k);
    g.strokeStyle = '#ff5a3c'; g.lineWidth = Math.max(1.6, r * .09); g.lineCap = 'round';
    for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(r * .06, r * .06); g.quadraticCurveTo(r * .2, r * .04, r * .22, r * .2); g.stroke(); }
    g.restore();
  }
  if (o.shred) {
    const bx = sx - r * 1.2, by = topY - r * .16, sz = r * .34;
    g.save(); g.translate(bx, by);
    g.beginPath(); g.moveTo(0, -sz * .55); g.lineTo(sz * .45, -sz * .35); g.lineTo(sz * .38, sz * .2); g.lineTo(0, sz * .55); g.lineTo(-sz * .38, sz * .2); g.lineTo(-sz * .45, -sz * .35); g.closePath();
    g.fillStyle = '#5b2ca8'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = '#d6bcff'; g.stroke();
    g.beginPath(); g.moveTo(-sz * .05, -sz * .5); g.lineTo(sz * .1, -sz * .05); g.lineTo(-sz * .1, sz * .1); g.lineTo(sz * .05, sz * .5);
    g.strokeStyle = '#0a0612'; g.lineWidth = 1.6; g.stroke();
    g.restore();
  }

  // 灼烧：身上窜动的火苗；减速：脚下一圈冰霜
  if (o.burn) {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const q = (S.time * 1.6 + i * .27 + (o.seed || 0)) % 1, fx = sx + Math.sin(i * 2.3 + (o.seed || 0)) * r * .7, fy = cy + r * .75 - q * r * 1.3, sz = r * .62 * (1 - q * .6);
      g.globalAlpha = (1 - q) * .85; g.drawImage(glowSprite(i % 2 ? '#ff7a2d' : '#ffb84a', 32), fx - sz / 2, fy - sz / 2, sz, sz);
    }
    g.restore();
  }
  if (o.slow) {
    g.save(); g.translate(sx, sy); g.scale(1, TILT * .55);
    g.strokeStyle = 'rgba(168,228,255,.9)'; g.lineWidth = 2;
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + .3; g.beginPath(); g.moveTo(Math.cos(a) * r * .8, Math.sin(a) * r * .8); g.lineTo(Math.cos(a) * r * 1.25, Math.sin(a) * r * 1.25); g.stroke(); }
    g.beginPath(); g.arc(0, 0, r * 1.05, 0, Math.PI * 2); g.lineWidth = 1.2; g.stroke();
    g.restore();
  }

  // 眩晕：头顶转圈的星星
  if (o.stun > 0) {
    for (let i = 0; i < 3; i++) {
      const a = S.time * 5 + i * Math.PI * 2 / 3;
      starShape(g, sx + Math.cos(a) * r * .7, topY - r * .2 + Math.sin(a) * r * .18, r * .13);
      g.fillStyle = '#ffd23f'; g.fill();
    }
  }
  g.restore();
}

// 棋子脚下的名字。等棋子都画完了再画，不会被前排挡住
function drawName(g, name, x, y, small, col = '#f6ecd6') {
  const size = Math.max(9.5, S.U * (small ? .185 : .205));
  g.save(); g.font = `700 ${size}px "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const max = S.U * (small ? .8 : .92), k = Math.min(1, max / g.measureText(name).width);   // 太长就压窄，不碰到旁边的
  g.translate(x, y + size * .62); g.scale(k, 1);
  g.lineWidth = 3.4; g.strokeStyle = 'rgba(6,7,11,.92)'; g.strokeText(name, 0, 0);
  g.fillStyle = col; g.fillText(name, 0, 0); g.restore();
}

// ---------------- 准备阶段的站位提示 ----------------
// 拖着棋子时，按“松手之后”的站法来算
function plannedBoard(h) {
  const d = ui.drag && ui.drag.moved ? ui.drag.unit : null, cell = d && S.dropCell;
  const pos = new Map(h.boardUnits().map(u => [u, u.pos]));
  if (cell && cell.type !== 'enemy') {
    const other = h.unitAt(cell);
    if (other && other !== d) { if (d.pos.type === 'board' && cell.type === 'board') pos.set(other, d.pos); else if (cell.type === 'board') pos.delete(other); else if (d.pos.type === 'board') pos.set(other, d.pos); }
    if (cell.type === 'board') pos.set(d, cell); else pos.delete(d);
  }
  return pos;
}
// 一道弧线，从 a 飞到 b，带流动的虚线和箭头
function hintArc(g, [x1, y1], [x2, y2], col, a) {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - Math.min(90, Math.hypot(x2 - x1, y2 - y1) * .22);
  g.save(); g.globalAlpha = a; g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 2; g.lineCap = 'round'; g.setLineDash([6, 6]); g.lineDashOffset = -S.time * 26;
  g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(mx, my, x2, y2); g.stroke(); g.setLineDash([]);
  g.translate(x2, y2); g.rotate(Math.atan2(y2 - my, x2 - mx)); g.beginPath(); g.moveTo(2, 0); g.lineTo(-9, -5); g.lineTo(-9, 5); g.closePath(); g.fill(); g.restore();
}
// 画出连线，返回每个棋子的天赋状态
function drawStanceHints(g, h, foe) {
  const plan = plannedBoard(h), units = [...plan.keys()], stance = stanceMap(units, u => plan.get(u));
  const focus = ui.drag && ui.drag.moved ? ui.drag.unit : S.hoverUnit;
  const head = pos => { const [x, y] = posToScreen(pos); return [x, y - tokenR() * .9]; }, foeHead = pos => { const [x, y] = foeToScreen(pos); return [x, y - tokenR() * .9]; };
  const world = pos => hexWorld(CONFIG.rowsPerSide + pos.r, pos.c);
  if (plan.has(focus)) {   // 指着或拖着自己的棋子：画出它照顾到谁、会冲向谁
    const cls = focus.card.classes[0];
    if (cls === 'guard' || cls === 'priest') {
      for (const [u, o] of stance) if (u !== focus && o.by.includes(focus)) { const [x1, y1] = head(plan.get(focus)), [x2, y2] = head(plan.get(u)); g.save(); g.globalCompositeOperation = 'lighter'; g.strokeStyle = cls === 'guard' ? 'rgba(200,225,255,.75)' : 'rgba(140,255,190,.75)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.restore(); }
    } else if (foe && foe.units.length && (cls === 'assassin' || cls === 'warlock')) {
      const list = foe.units.map(u => ({ ...foeWorld(u.pos), u })), t = (cls === 'assassin' ? farthestFrom : facing)(world(plan.get(focus)), list);
      hintArc(g, head(plan.get(focus)), foeHead(t.u.pos), cls === 'assassin' ? '#c7a6ff' : '#b06bff', .95);
    }
  }
  // 敌方刺客开场会跳到谁身后
  if (foe && foe.real && units.length) {
    const list = units.map(u => ({ ...world(plan.get(u)), u }));
    for (const e of foe.units) if (!e.card.monster && e.card.classes[0] === 'assassin') {
      const t = farthestFrom(foeWorld(e.pos), list);
      hintArc(g, foeHead(e.pos), head(plan.get(t.u)), '#ff5d6c', focus === t.u || S.hoverUnit === e ? .95 : .45);
    }
  }
  return stance;
}
// 预览里的棋子：鼠标指着哪一个
function foeUnitAt(mx, my) {
  const foe = previewFoe(); if (!foe) return null;
  const r = tokenR(); let best = null, bd = r * 1.1;
  for (const u of foe.units) { const [x, y] = foeToScreen(u.pos), d = Math.hypot(mx - x, my - (y - r * 1.08)); if (d < bd) { bd = d; best = u; } }
  return best;
}
function drawFoePreview(g, foe) {
  for (const u of foe.units.slice().sort((a, b) => b.pos.r - a.pos.r)) {
    const [x, y] = foeToScreen(u.pos);
    drawToken(g, u.card, u.star, x, y, { team: 1, alpha: u === S.hoverUnit ? 1 : .66, items: u.items, hover: u === S.hoverUnit, seed: x });
  }
  // 石台上方的名牌：要高过后排棋子的头，又不能钻到顶栏下面。求签时那里放按钮，先不写
  if (game.offer) return;
  const [cx, top] = w2s(WORLD_W / 2, -PLAT_M), size = Math.max(11, S.U * .235), y0 = Math.max(top - S.U * .56, 72 * ui.k + size), text = `${foe.tag} · ${foe.name}`;
  g.save(); g.font = `900 ${size}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(text).width + size * 2.4, hh = size * 1.75;
  g.fillStyle = '#07080b'; g.fillRect(cx - w / 2 - 3, y0 - hh / 2 - 3, w + 6, hh + 6);
  g.fillStyle = foe.real ? '#3b1519' : '#1d2230'; g.fillRect(cx - w / 2, y0 - hh / 2, w, hh);
  g.strokeStyle = foe.real ? '#c9555c' : PAL.gold2; g.lineWidth = 1.4; g.strokeRect(cx - w / 2 + .7, y0 - hh / 2 + .7, w - 1.4, hh - 1.4);
  g.fillStyle = foe.real ? '#ffd9d4' : PAL.parch; g.fillText(text, cx, y0 + 1); g.restore();
}

// ---------------- 战斗特效 ----------------
function spawnFx(b) {
  for (const e of b.effects) {
    if (e._seen) continue;
    e._seen = true;
    const P = (x, y) => w2s(x, y);
    const lift = tokenR() * 1.08;
    SFX.play(e.quiet ? '' : e.sfx || { slash: 'hit', shot: 'shot', beam: e.color === '#8fd8ff' ? 'zap' : 'crit', puff: 'death', cast: 'cast',
      taunt: 'taunt', whirl: 'whirl', dash: 'dash', blink: 'blink', arrow: 'volley', drain: 'drain', curse: 'curse' }[e.type] ||
      (e.type === 'ring' ? (e.color === '#6ee07a' ? 'heal' : e.color === '#ff9b4d' ? 'boom' : 'cast') : ''));
    if (e.type === 'slash') { const [x, y] = P(e.x2, e.y2); burst(x, y - lift, e.color, 5, { speed: 90, life: .3, size: 2.5 }); }
    else if (e.type === 'beam') { const [x, y] = P(e.x2, e.y2); burst(x, y - lift, e.color, 14, { speed: 140, life: .45, size: 3 }); S.shake = Math.max(S.shake, 2.5); }
    else if (e.type === 'ring') {
      const [x, y] = P(e.x, e.y);
      if (e.color === '#6ee07a') burst(x, y - lift * .5, '#6ee07a', 16, { angle: -Math.PI / 2, spread: 1.2, speed: 60, life: .9, size: 3, up: 20 });
      else burst(x, y - lift * .5, e.color, 22, { speed: e.r * S.U * 2.2, life: .5, size: 3.2, flat: true });
      if (e.color === '#ff9b4d') S.shake = Math.max(S.shake, 4);
    }
    else if (e.type === 'puff') {
      const [x, y] = P(e.x, e.y);
      burst(x, y - lift, e.color, 18, { speed: 160, life: .7, size: 5, grav: 380, kind: 'shard', up: 120 });
      burst(x, y - lift, e.color, 12, { speed: 60, life: .6, size: 6 });
      S.shake = Math.max(S.shake, 3);
    }
    else if (e.type === 'cast') { const [x, y] = P(e.x, e.y); burst(x, y - lift, e.color, 18, { angle: -Math.PI / 2, spread: .9, speed: 120, life: .6, size: 3.2 }); }
    else if (e.type === 'taunt') {
      const [x, y] = P(e.x, e.y);
      burst(x, y, '#ff5a3c', 28, { speed: e.r * S.U * 2, life: .55, size: 3, flat: true });
      burst(x, y - lift, '#ffb08a', 10, { angle: -Math.PI / 2, spread: 1.4, speed: 90, life: .5, size: 3.5, kind: 'shard', grav: 200 });
      S.shake = Math.max(S.shake, 3.5);
    }
    else if (e.type === 'whirl') {
      const [x, y] = P(e.x, e.y);
      burst(x, y - lift * .5, e.color, 26, { speed: e.r * S.U * 2.4, life: .45, size: 3, flat: true });
      burst(x, y - lift * .5, '#ffffff', 10, { speed: e.r * S.U * 1.6, life: .3, size: 2.5, kind: 'shard', flat: true });
      S.shake = Math.max(S.shake, 3);
    }
    else if (e.type === 'nova') {
      const [x, y] = P(e.x, e.y);
      burst(x, y - lift * .4, e.color, e.quiet ? 6 : 22, { speed: e.r * S.U * 2.2, life: .5, size: 3.2, flat: true });
      S.shake = Math.max(S.shake, e.shake || 0);
    }
    else if (e.type === 'pillar') {
      const [x, y] = P(e.x, e.y);
      burst(x, y - lift * .6, e.color, 18, { angle: -Math.PI / 2, spread: 1.6, speed: 150, life: .6, size: 3.2 });
      S.shake = Math.max(S.shake, e.shake || 1.5);
    }
    else if (e.type === 'wave') {
      S.shake = Math.max(S.shake, e.shake || 4);
      if (e.petals) for (let i = 0; i < 26; i++) { const [x, y] = P(Math.random() * WORLD_W, Math.random() * WORLD_H); burst(x, y - lift, PETAL_COLS[i % 3], 1, { angle: -.6, spread: .8, speed: 190, life: 1.1, size: 8, kind: 'petal', grav: 30 }); }
    }
    else if (e.type === 'lance') { const [x, y] = P(e.x1, e.y1); burst(x, y - lift, e.color, 14, { speed: 130, life: .4, size: 3 }); S.shake = Math.max(S.shake, 3); }
    else if (e.type === 'dash') {
      const [x, y] = P(e.x2, e.y2);
      burst(x, y, '#d9c7a8', 16, { speed: 110, life: .5, size: 3.5, flat: true, kind: 'shard', grav: 120 });
      burst(x, y - lift, e.color, 14, { speed: 150, life: .4, size: 3.5 });
      S.shake = Math.max(S.shake, 5);
    }
    else if (e.type === 'blink') {
      const [x1, y1] = P(e.x1, e.y1), [x2, y2] = P(e.x2, e.y2);
      burst(x1, y1 - lift, '#7a4dff', 18, { speed: 70, life: .6, size: 5 });
      burst(x2, y2 - lift, '#b18cff', 20, { speed: 120, life: .5, size: 4 });
      const [tx, ty] = P(e.tx, e.ty); burst(tx, ty - lift, '#ffffff', 8, { speed: 160, life: .3, size: 2.5, kind: 'shard' });
      S.shake = Math.max(S.shake, 2.5);
    }
    else if (e.type === 'arrow') { const [x, y] = P(e.x2, e.y2); burst(x, y - lift, '#ffd36a', 6, { speed: 100, life: .3, size: 2.5 }); }
    else if (e.type === 'drain') { const [x, y] = P(e.x1, e.y1); burst(x, y - lift, '#ff3b5c', 14, { speed: 90, life: .5, size: 3.2 }); }
    else if (e.type === 'curse') {
      const [x, y] = P(e.x, e.y);
      burst(x, y - lift * .3, '#9b5cff', 24, { speed: e.r * S.U * 1.8, life: .7, size: 3.2, flat: true });
      burst(x, y - lift * 1.4, '#c9a2ff', 14, { angle: Math.PI / 2, spread: .8, speed: 70, life: .7, size: 2.6 });
    }
  }
}

function drawFx(g, b) {
  const lift = tokenR() * 1.08;
  g.save();
  g.lineCap = 'round';
  for (const e of b.effects) {
    const p = 1 - Math.max(0, e.t / e.max);
    if (e.type === 'shot') {
      const [x1, y1] = w2s(e.x1, e.y1), [x2, y2] = w2s(e.x2, e.y2);
      const x = x1 + (x2 - x1) * p, y = y1 + (y2 - y1) * p - lift;
      const tx = x1 + (x2 - x1) * Math.max(0, p - .35), ty = y1 + (y2 - y1) * Math.max(0, p - .35) - lift;
      g.globalCompositeOperation = 'lighter';
      const tg = g.createLinearGradient(tx, ty, x, y);
      tg.addColorStop(0, hexA(e.color, 0)); tg.addColorStop(1, hexA(e.color, .9));
      g.strokeStyle = tg; g.lineWidth = 3; g.beginPath(); g.moveTo(tx, ty); g.lineTo(x, y); g.stroke();
      const s = S.U * .4; g.drawImage(glowSprite(e.color, 32), x - s / 2, y - s / 2, s, s);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill();
    } else if (e.type === 'slash') {
      const [x, y] = w2s(e.x2, e.y2), a = Math.atan2(e.y2 - e.y1, e.x2 - e.x1);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - p;
      g.strokeStyle = hexA(e.color, .9); g.lineWidth = 4 * (1 - p) + 1;
      g.beginPath(); g.arc(x, y - lift, S.U * (.3 + p * .15), a + Math.PI - 1.1 + p * .6, a + Math.PI + .5 + p * .6); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.2; g.stroke();
      g.globalAlpha = 1;
    } else if (e.type === 'beam') {
      const [x1, y1] = w2s(e.x1, e.y1), [x2, y2] = w2s(e.x2, e.y2);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - p;
      // 闪电般的折线
      const seg = 7, pts = [[x1, y1 - lift]];
      for (let i = 1; i < seg; i++) { const k = i / seg; pts.push([x1 + (x2 - x1) * k + (Math.random() - .5) * 8, y1 + (y2 - y1) * k - lift + (Math.random() - .5) * 8]); }
      pts.push([x2, y2 - lift]);
      for (const [lw, col] of [[9, hexA(e.color, .25)], [4, hexA(e.color, .8)], [1.5, '#ffffff']]) {
        g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
      }
      g.globalAlpha = 1;
    } else if (e.type === 'ring') {
      const [x, y] = w2s(e.x, e.y), R = e.r * S.U * (.4 + .6 * Math.sqrt(p));
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = (1 - p) * .9;
      g.strokeStyle = hexA(e.color, .9); g.lineWidth = 3 + 6 * (1 - p);
      g.beginPath(); g.ellipse(x, y, R, R * TILT, 0, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = (1 - p) * .25; g.fillStyle = hexA(e.color, 1); g.fill();
      if (e.color === '#ffffff') {   // 护盾：一个六边形罩子
        g.globalAlpha = (1 - p) * .8; hexPath(g, x, y - lift, 1.4); g.strokeStyle = '#e8f4ff'; g.lineWidth = 2; g.stroke();
      }
      g.globalAlpha = 1;
    } else if (e.type === 'cast') {
      const [x, y] = w2s(e.x, e.y);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - p;
      const R = S.U * (.4 + p * .5);
      g.strokeStyle = hexA(e.color, .9); g.lineWidth = 2;
      g.beginPath(); g.ellipse(x, y, R, R * TILT * .55, 0, 0, Math.PI * 2); g.stroke();
      const col = g.createLinearGradient(0, y - S.U * 1.6, 0, y);
      col.addColorStop(0, hexA(e.color, 0)); col.addColorStop(1, hexA(e.color, .35));
      g.fillStyle = col; g.fillRect(x - S.U * .3, y - S.U * 1.6, S.U * .6, S.U * 1.6);
      g.globalAlpha = 1;
    } else if (e.type === 'taunt') {
      // 红色怒吼：两道向外扩的震波 + 指向被嘲讽者的锁链
      const [x, y] = w2s(e.x, e.y);
      g.globalCompositeOperation = 'lighter';
      for (const k of [0, .18]) {
        const q = clamp01((p - k) / (1 - k)); if (q <= 0) continue;
        const R = e.r * S.U * (.25 + .85 * Math.sqrt(q));
        g.globalAlpha = (1 - q) * .9; g.strokeStyle = '#ff5a3c'; g.lineWidth = 2 + 5 * (1 - q);
        g.beginPath(); g.ellipse(x, y, R, R * TILT, 0, 0, Math.PI * 2); g.stroke();
      }
      g.globalAlpha = (1 - p) * .85; g.setLineDash([5, 5]); g.lineDashOffset = -p * 40;
      g.strokeStyle = '#ff8a5c'; g.lineWidth = 1.6;
      for (const [lx, ly] of e.links) { const [ex, ey] = w2s(lx, ly); g.beginPath(); g.moveTo(x, y - lift); g.lineTo(ex, ey - lift); g.stroke(); }
      g.setLineDash([]);
      g.globalAlpha = 1;
    } else if (e.type === 'whirl') {
      // 旋风斩：三道绕身旋转的刃光
      const [x, y] = w2s(e.x, e.y), cy = y - lift * .45, R = e.r * S.U * .85;
      g.globalCompositeOperation = 'lighter';
      const rot = p * Math.PI * 3.2;
      for (let i = 0; i < 3; i++) {
        const a0 = rot + i * Math.PI * 2 / 3;
        g.save(); g.translate(x, cy); g.scale(1, TILT);
        for (const [lw, col, al] of [[10, e.color, .25], [4, e.color, .85], [1.5, '#ffffff', 1]]) {
          g.globalAlpha = (1 - p) * al; g.strokeStyle = col; g.lineWidth = lw;
          g.beginPath(); g.arc(0, 0, R, a0, a0 + 1.4); g.stroke();
        }
        g.restore();
      }
      g.globalAlpha = 1;
    } else if (e.type === 'dash') {
      // 冲锋：一道拖尾 + 沿路的残影
      const [x1, y1] = w2s(e.x1, e.y1), [x2, y2] = w2s(e.x2, e.y2);
      g.globalCompositeOperation = 'lighter';
      const tg = g.createLinearGradient(x1, y1, x2, y2);
      tg.addColorStop(0, hexA(e.color, 0)); tg.addColorStop(1, hexA(e.color, .8 * (1 - p)));
      g.strokeStyle = tg; g.lineWidth = S.U * .32 * (1 - p * .6);
      g.beginPath(); g.moveTo(x1, y1 - lift); g.lineTo(x2, y2 - lift); g.stroke();
      g.strokeStyle = `rgba(255,255,255,${.7 * (1 - p)})`; g.lineWidth = 1.5; g.stroke();
      for (let i = 1; i <= 3; i++) {
        const k = i / 4, gx = x1 + (x2 - x1) * k, gy = y1 + (y2 - y1) * k - lift;
        g.globalAlpha = (1 - p) * .35 * k;
        g.drawImage(glowSprite(e.color, 64), gx - S.U * .45, gy - S.U * .45, S.U * .9, S.U * .9);
      }
      g.globalAlpha = 1;
    } else if (e.type === 'blink') {
      // 影袭：原地留一团暗影，落点一道交叉斩
      const [x1, y1] = w2s(e.x1, e.y1), [tx, ty] = w2s(e.tx, e.ty);
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = (1 - p) * .7;
      const s1 = S.U * (.6 + p * .5);
      g.drawImage(glowSprite('#7a4dff', 64), x1 - s1, y1 - lift - s1, s1 * 2, s1 * 2);
      const L = S.U * .42 * Math.min(1, p * 4);
      g.globalAlpha = 1 - p;
      for (const [lw, col] of [[6, 'rgba(177,140,255,.5)'], [2, '#ffffff']]) {
        g.strokeStyle = col; g.lineWidth = lw;
        g.beginPath(); g.moveTo(tx - L, ty - lift - L * .8); g.lineTo(tx + L, ty - lift + L * .8);
        g.moveTo(tx + L, ty - lift - L * .8); g.lineTo(tx - L, ty - lift + L * .8); g.stroke();
      }
      g.globalAlpha = 1;
    } else if (e.type === 'nova') {
      // 冲击环：自爆、碎盾、冻结、溅射都用它，靠颜色和大小区分
      const [x, y] = w2s(e.x, e.y), R = e.r * S.U * (.3 + .7 * Math.sqrt(p));
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = (1 - p) * .35; const s = R * 2.2;
      g.drawImage(glowSprite(e.color, 64), x - s / 2, y - s * TILT / 2, s, s * TILT);
      g.globalAlpha = (1 - p) * .95; g.strokeStyle = e.color; g.lineWidth = 2 + 6 * (1 - p);
      g.beginPath(); g.ellipse(x, y, R, R * TILT, 0, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = '#ffffff'; g.lineWidth = 1.2; g.stroke();
      g.globalAlpha = 1;
    } else if (e.type === 'pillar') {
      // 光柱：复苏、审判、召唤；bolt = 落雷，画成折线
      const [x, y] = w2s(e.x, e.y), k = p < .25 ? p / .25 : 1 - (p - .25) / .75, W = S.U * .42 * k, top = y - S.U * 7;
      g.globalCompositeOperation = 'lighter';
      if (e.bolt) {
        g.globalAlpha = k;
        const pts = [[x + (Math.random() - .5) * 30, top]];
        for (let i = 1; i < 8; i++) pts.push([x + (Math.random() - .5) * 26, top + (y - lift - top) * i / 8]);
        pts.push([x, y - lift * .6]);
        for (const [lw, col] of [[10, hexA(e.color, .25)], [4, hexA(e.color, .85)], [1.6, '#ffffff']]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.stroke(); }
      } else {
        const gr = g.createLinearGradient(x - W, 0, x + W, 0);
        gr.addColorStop(0, hexA(e.color, 0)); gr.addColorStop(.5, hexA(e.color, .75 * k)); gr.addColorStop(1, hexA(e.color, 0));
        g.fillStyle = gr; g.fillRect(x - W, top, W * 2, y - top);
        g.globalAlpha = k; g.strokeStyle = e.color; g.lineWidth = 2.5;
        g.beginPath(); g.ellipse(x, y, S.U * .6 * (1.3 - k * .3), S.U * .6 * TILT * .7, 0, 0, Math.PI * 2); g.stroke();
      }
      g.globalAlpha = 1;
    } else if (e.type === 'meteor') {
      // 流星：前 40% 时间从右上方落下，之后炸开
      const [x, y] = w2s(e.x, e.y), fall = .4;
      g.globalCompositeOperation = 'lighter';
      if (p < fall) {
        const q = p / fall, sx = x + S.U * 4 * (1 - q), sy = y - S.U * 6.5 * (1 - q), s = S.U * .9;
        const tg = g.createLinearGradient(sx + S.U * 1.6, sy - S.U * 2.6, sx, sy);
        tg.addColorStop(0, hexA(e.color, 0)); tg.addColorStop(1, hexA(e.color, .9));
        g.strokeStyle = tg; g.lineWidth = S.U * .22; g.beginPath(); g.moveTo(sx + S.U * 1.6, sy - S.U * 2.6); g.lineTo(sx, sy); g.stroke();
        g.drawImage(glowSprite('#ffffff', 64), sx - s / 2, sy - s / 2, s, s); g.drawImage(glowSprite(e.color, 64), sx - s, sy - s, s * 2, s * 2);
      } else {
        if (!e._hit) { e._hit = true; burst(x, y, e.color, 34, { speed: e.r * S.U * 2.6, life: .7, size: 4, flat: true }); burst(x, y, '#fff3cf', 16, { speed: 170, life: .6, size: 3.5, kind: 'shard', grav: 320, up: 130 }); S.shake = Math.max(S.shake, 5); }
        const q = (p - fall) / (1 - fall), R = e.r * S.U * (.35 + .65 * Math.sqrt(q)), s = R * 2.4;
        g.globalAlpha = (1 - q) * .6; g.drawImage(glowSprite(e.color, 64), x - s / 2, y - s * TILT / 2, s, s * TILT);
        g.globalAlpha = 1 - q; g.strokeStyle = e.color; g.lineWidth = 2 + 7 * (1 - q); g.beginPath(); g.ellipse(x, y, R, R * TILT, 0, 0, Math.PI * 2); g.stroke();
      }
      g.globalAlpha = 1;
    } else if (e.type === 'wave') {
      // 席卷全场的火浪 / 海浪：从施法者一侧推到另一侧
      const [x0] = w2s(0, 0), [x1] = w2s(WORLD_W, 0), from = e.dir < 0 ? WORLD_H : 0, [, y] = w2s(0, from + e.dir * WORLD_H * p);
      const k = Math.min(1, p * 5) * (1 - Math.max(0, p - .75) / .25), D = -e.dir * S.U * 2.2 * TILT;
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = k;
      const crest = off => { g.beginPath(); for (let i = 0; i <= 24; i++) { const x = x0 + (x1 - x0) * i / 24, yy = y + off + Math.sin(i * .9 + S.time * 9) * S.U * .13; i ? g.lineTo(x, yy) : g.moveTo(x, yy); } };
      crest(0); g.lineTo(x1, y + D); g.lineTo(x0, y + D); g.closePath();
      const gr = g.createLinearGradient(0, y, 0, y + D); gr.addColorStop(0, hexA(e.color, .6)); gr.addColorStop(1, hexA(e.color, 0));
      g.fillStyle = gr; g.fill();
      crest(0); g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.stroke(); crest(-e.dir * 6); g.strokeStyle = e.color; g.lineWidth = 6; g.stroke();
      g.globalAlpha = 1;
    } else if (e.type === 'lance') {
      // 贯日：一道瞬间亮起又变细的光矢
      const [x1, y1] = w2s(e.x1, e.y1), [x2, y2] = w2s(e.x2, e.y2);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - p;
      for (const [lw, col] of [[S.U * .5 * (1 - p), hexA(e.color, .3)], [S.U * .2 * (1 - p), hexA(e.color, .9)], [2, '#ffffff']]) { g.strokeStyle = col; g.lineWidth = Math.max(1, lw); g.beginPath(); g.moveTo(x1, y1 - lift); g.lineTo(x2, y2 - lift); g.stroke(); }
      g.globalAlpha = 1;
    } else if (e.type === 'arrow') {
      // 多重射击：金色箭矢（比普攻更粗，带箭头）
      const [x1, y1] = w2s(e.x1, e.y1), [x2, y2] = w2s(e.x2, e.y2);
      const q = Math.min(1, p * 1.25), x = x1 + (x2 - x1) * q, y = y1 + (y2 - y1) * q - lift - Math.sin(q * Math.PI) * S.U * .35;
      const a = Math.atan2(y2 - y1 - Math.cos(q * Math.PI) * S.U * .35 * Math.PI, x2 - x1);
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = q < 1 ? 1 : 0;
      const s = S.U * .5; g.drawImage(glowSprite('#ffcf4a', 32), x - s / 2, y - s / 2, s, s);
      g.save(); g.translate(x, y); g.rotate(a);
      g.strokeStyle = '#fff3cf'; g.lineWidth = 2; g.beginPath(); g.moveTo(-S.U * .32, 0); g.lineTo(0, 0); g.stroke();
      g.fillStyle = '#ffe08a'; g.beginPath(); g.moveTo(S.U * .1, 0); g.lineTo(-S.U * .04, -S.U * .06); g.lineTo(-S.U * .04, S.U * .06); g.closePath(); g.fill();
      g.restore();
      g.globalAlpha = 1;
    } else if (e.type === 'drain') {
      // 汲魂：血色光点沿弧线从目标飞回施法者
      const [x1, y1] = w2s(e.x1, e.y1), [x2, y2] = w2s(e.x2, e.y2);
      const mx = (x1 + x2) / 2 + (y2 - y1) * .25, my = (y1 + y2) / 2 - lift - S.U * .6;
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 9; i++) {
        const q = clamp01(p * 1.6 - i * .07); if (q <= 0 || q >= 1) continue;
        const bx = (1 - q) * (1 - q) * x1 + 2 * (1 - q) * q * mx + q * q * x2;
        const by = (1 - q) * (1 - q) * (y1 - lift) + 2 * (1 - q) * q * my + q * q * (y2 - lift);
        const s = S.U * (.34 - i * .02);
        g.globalAlpha = .9; g.drawImage(glowSprite(i % 2 ? '#ff3b5c' : '#ff8aa0', 32), bx - s / 2, by - s / 2, s, s);
      }
      g.globalAlpha = 1;
    } else if (e.type === 'curse') {
      // 诅咒：紫色符文环，环上的刻度缓缓转动
      const [x, y] = w2s(e.x, e.y), R = e.r * S.U * (.5 + .5 * Math.sqrt(p));
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = (1 - p) * .9;
      g.save(); g.translate(x, y); g.scale(1, TILT);
      g.strokeStyle = '#9b5cff'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 1; g.beginPath(); g.arc(0, 0, R * .82, 0, Math.PI * 2); g.stroke();
      g.rotate(p * 1.5); g.fillStyle = '#d6bcff';
      for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.fillRect(R * .86, -2, R * .12, 4); }
      g.restore();
      g.globalAlpha = (1 - p) * .2; g.fillStyle = '#7a3dff';
      g.beginPath(); g.ellipse(x, y, R, R * TILT, 0, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    }
  }
  g.globalCompositeOperation = 'source-over';
  g.restore();
}

function drawTexts(g, b) {
  g.save();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const lift = tokenR() * 2.2, numbers = STORE.setting('numbers');
  for (const t of b.texts) {
    if (!numbers && !t.big) continue;
    const [x, y0] = w2s(t.x, t.y), y = y0 - lift;
    const age = 1 - t.t / (t.big ? .9 : .7);
    const pop = age < .15 ? 1 + (1 - age / .15) * .5 : 1;
    g.globalAlpha = Math.min(1, t.t * 3);
    if (t.big) {
      g.font = `900 ${Math.round(S.U * .26)}px ${SERIF}`;
      const w = g.measureText(t.text).width + 16, h = S.U * .36;
      g.fillStyle = 'rgba(10,8,14,.85)'; g.fillRect(x - w / 2, y - h / 2 - S.U * .3, w, h);
      g.strokeStyle = PAL.gold2; g.lineWidth = 1; g.strokeRect(x - w / 2 + .5, y - h / 2 - S.U * .3 + .5, w - 1, h - 1);
      g.fillStyle = PAL.goldHi; g.fillText(t.text, x, y - S.U * .3 + 1);
    } else {
      const crit = t.text.endsWith('!'), heal = t.text.startsWith('+');
      const txt = crit ? t.text.slice(0, -1) : t.text;
      const size = Math.round(S.U * (crit ? .42 : .3) * pop);
      g.font = `700 ${size}px ${DISPLAY}`;
      g.lineWidth = 4; g.strokeStyle = 'rgba(8,6,12,.95)'; g.strokeText(txt, x, y);
      g.fillStyle = heal ? '#7df0a0' : crit ? '#ffb347' : t.color === '#7fd0ff' ? '#9fd8ff' : t.color === '#ff9b4d' ? '#ffb072' : '#fff6e6';
      g.fillText(txt, x, y);
    }
  }
  g.restore();
}

// ---------------- 横幅 ----------------
function banner(g, text, sub, col, p) {
  const [cx, cy] = w2s(WORLD_W / 2, (hexWorld(3, 0).y + hexWorld(4, 0).y) / 2);
  const W = S.U * 8.6, H = S.U * 1.5;
  const k = Math.min(1, p * 4);
  g.save();
  g.globalAlpha = k;
  // 光芒
  g.globalCompositeOperation = 'lighter';
  g.save(); g.translate(cx, cy);
  for (let i = 0; i < 16; i++) {
    g.rotate(Math.PI / 8 + S.time * .02);
    g.fillStyle = hexA(col, .07);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(-S.U * .4, -S.U * 4.5); g.lineTo(S.U * .4, -S.U * 4.5); g.closePath(); g.fill();
  }
  g.restore();
  g.globalCompositeOperation = 'source-over';
  // 横带
  const bg = g.createLinearGradient(cx - W / 2, 0, cx + W / 2, 0);
  bg.addColorStop(0, 'rgba(8,6,12,0)'); bg.addColorStop(.2, 'rgba(8,6,12,.92)'); bg.addColorStop(.8, 'rgba(8,6,12,.92)'); bg.addColorStop(1, 'rgba(8,6,12,0)');
  g.fillStyle = bg; g.fillRect(cx - W / 2, cy - H / 2, W, H);
  const ln = g.createLinearGradient(cx - W / 2, 0, cx + W / 2, 0);
  ln.addColorStop(0, hexA(col, 0)); ln.addColorStop(.5, hexA(col, 1)); ln.addColorStop(1, hexA(col, 0));
  g.fillStyle = ln; g.fillRect(cx - W / 2, cy - H / 2, W, 1.5); g.fillRect(cx - W / 2, cy + H / 2 - 1.5, W, 1.5);
  // 字
  const sc = 1 + (1 - k) * .4;
  g.translate(cx, cy); g.scale(sc, sc);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 ${Math.round(S.U * .78)}px ${SERIF}`;
  g.shadowColor = col; g.shadowBlur = 18;
  const tg = g.createLinearGradient(0, -S.U * .4, 0, S.U * .4);
  tg.addColorStop(0, '#ffffff'); tg.addColorStop(.5, mix(col, '#ffffff', .3)); tg.addColorStop(1, col);
  g.fillStyle = tg; g.fillText(text, 0, -S.U * .1);
  g.shadowBlur = 0;
  if (sub) { g.font = `600 ${Math.round(S.U * .2)}px ${SERIF}`; g.fillStyle = PAL.parch2; g.fillText(sub, 0, S.U * .5); }
  g.restore();
}

// 开战：棋子落下，拍子木由慢到快 → 中线横幅写双方名字，徽记砸下来 → 淡出
const INTRO_CUES = [[.04, 'clap'], [.32, 'clap'], [.52, 'clap'], [.66, 'clap'], [.76, 'clap'], [.84, 'clap'], [.98, 'don']];
function drawIntro(g, b, t, m) {
  b._cue = b._cue || 0;
  while (b._cue < INTRO_CUES.length && t >= INTRO_CUES[b._cue][0]) {
    const [at, name] = INTRO_CUES[b._cue++];
    if (t - at < .15) SFX.play(name);
    if (name === 'don') { S.shake = Math.max(S.shake, 6); const [x, y] = w2s(WORLD_W / 2, (hexWorld(3, 0).y + hexWorld(4, 0).y) / 2); burst(x, y, '#ffcf6a', 26, { speed: 260, life: .5, size: 3.2, flat: true }); }
  }
  const order = b.units.slice().sort((a, c) => (c.side - a.side) || (a.y - c.y) || (a.x - c.x));
  const stag = Math.min(.06, .55 / Math.max(1, order.length));
  const drop = new Map(order.map((u, i) => [u, .1 + i * stag]));
  for (const u of b.units.slice().sort((a, c) => a.y - c.y)) {
    const p = clamp01((t - drop.get(u)) / .3);
    if (p <= 0) continue;
    const [x, y] = w2s(u.x, u.y);
    if (!u._landed && p >= 1) { u._landed = true; burst(x, y, u.side ? PAL.enemy : PAL.ally, 10, { speed: 90, life: .4, size: 2.5, flat: true }); }
    drawToken(g, u.card, u.star, x, y, { team: u.side, alpha: Math.min(1, p * 2.5), lift: (1 - easeOutBack(p)) * S.U * 1.2, items: u.items, seed: u.x * 7 });
  }
  const fade = 1 - clamp01((t - 1.95) / .4), bp = clamp01((t - .55) / .4);
  if (bp <= 0 || fade <= 0) return;
  const [cx, cy] = w2s(WORLD_W / 2, (hexWorld(3, 0).y + hexWorld(4, 0).y) / 2);
  g.save(); g.globalAlpha = fade * bp;
  const W = S.U * 8.8, H = S.U * 1.3;
  const bg = g.createLinearGradient(cx - W / 2, 0, cx + W / 2, 0);
  bg.addColorStop(0, 'rgba(70,214,200,0)'); bg.addColorStop(.12, 'rgba(8,6,12,.92)'); bg.addColorStop(.88, 'rgba(8,6,12,.92)'); bg.addColorStop(1, 'rgba(255,77,94,0)');
  g.fillStyle = bg; g.fillRect(cx - W / 2, cy - H / 2, W, H);
  g.fillStyle = PAL.gold2; g.fillRect(cx - W * .4, cy - H / 2, W * .8, 1); g.fillRect(cx - W * .4, cy + H / 2 - 1, W * .8, 1);
  g.textBaseline = 'middle';
  const slide = (1 - easeOutBack(bp)) * S.U;
  const names = [[m.a, -1, PAL.ally], [m.b, 1, PAL.enemy]];
  for (const [p, side, col] of names) {
    g.textAlign = side < 0 ? 'right' : 'left';
    const x = cx + side * (S.U * .9 + slide);
    g.font = `900 ${Math.round(S.U * .36)}px ${SERIF}`; g.fillStyle = col;
    g.fillText(p === m.b && m.ghost ? p.name + '（镜像）' : p.name, x, cy - S.U * .13);
    g.font = `600 ${Math.round(S.U * .17)}px ${SERIF}`; g.fillStyle = PAL.parch2;
    g.fillText(p.isMonster ? '野怪回合 · 赢了掉装备' : `等级 ${p.level} · 生命 ${p.hp}`, x, cy + S.U * .26);
  }
  // 中间的徽记：从高处砸下来
  const slam = clamp01((t - .84) / .14);
  if (slam <= 0) { g.restore(); return; }
  g.globalAlpha = fade * slam;
  const er = S.U * .55 * (1 + (1 - slam) * (1 - slam) * 2.2);
  g.globalCompositeOperation = 'lighter';
  g.drawImage(glowSprite('#ffcf6a', 64), cx - er * 2, cy - er * 2, er * 4, er * 4);
  g.globalCompositeOperation = 'source-over';
  g.beginPath(); g.arc(cx, cy, er, 0, Math.PI * 2); g.fillStyle = '#100c14'; g.fill();
  g.lineWidth = 2.5; g.strokeStyle = ringGrad(g, 'S', cy, er); g.stroke();
  drawIcon(g, 'swords', cx, cy, er * 1.15, { fill: ringGrad(g, 'S', cy, er * .6) });
  g.restore();
}

const clamp01 = v => Math.max(0, Math.min(1, v));
const easeOut = p => 1 - (1 - p) * (1 - p);
const easeOutBack = p => { const c = 1.7; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };

// ---------------- 每帧 ----------------
const easeInOut = p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
function sceneFrame(dt) {
  const g = S.g;
  S.time += dt; tickAnims(dt);
  // 镜头：准备 ⇄ 战斗，约 0.6 秒推拉
  const was = S.cam;
  S.cam = S.camTarget > S.cam ? Math.min(S.camTarget, S.cam + dt / .6) : Math.max(S.camTarget, S.cam - dt / .6);
  const e = easeInOut(S.cam), moving = e > 0 && e < 1;
  if (S.cam !== was || !S.bg) useLayout(e >= 1 ? S.LB : S.LP);

  g.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
  g.drawImage(S.LP.bg, 0, 0, S.W, S.H);
  if (e > 0) { g.globalAlpha = e; g.drawImage(S.LB.bg, 0, 0, S.W, S.H); g.globalAlpha = 1; }
  drawMotes(g, dt);
  drawPetals(g, dt, 1 - e * .6);

  g.save();
  if (!STORE.setting('shake')) S.shake = 0;
  if (S.shake > 0) { g.translate((Math.random() - .5) * S.shake, (Math.random() - .5) * S.shake); S.shake = Math.max(0, S.shake - dt * 18); }
  if (moving) {
    // 推拉途中：按准备视角画，再整体缩放平移到插值后的位置
    const P = S.LP, B = S.LB, U = P.U + (B.U - P.U) * e, k = U / P.U;
    const ox = P.ox + (B.ox - P.ox) * e, oy = P.oy + (B.oy - P.oy) * e;
    g.translate(ox - P.ox * k, oy - P.oy * k); g.scale(k, k);
  }
  g.drawImage(S.cache, 0, 0, S.W, S.H);

  // 中线流光
  {
    const yMid = (hexWorld(3, 0).y + hexWorld(4, 0).y) / 2;
    const [x0, y] = w2s(-PLAT_M + .3, yMid), [x1] = w2s(WORLD_W + PLAT_M - .3, yMid);
    const k = (S.time * .25) % 1, x = x0 + (x1 - x0) * k, s = S.U * 1.6;
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = .5;
    g.drawImage(glowSprite('#e6c47e', 64), x - s / 2, y - s * .15, s, s * .3);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  const h = game && game.human;
  const battle = game.phase === 'battle' && game.humanMatch ? game.humanMatch.battle : null;
  const prep = game.phase === 'prep' || game.phase === 'setup';

  // 准备阶段：拖动时己方格子亮起，目标格高亮
  if (prep && (ui.drag && ui.drag.moved)) {
    g.globalCompositeOperation = 'lighter';
    for (let r = 0; r < CONFIG.rowsPerSide; r++) for (let c = 0; c < CONFIG.boardCols; c++) {
      const [x, y] = posToScreen({ type: 'board', r, c });
      hexPath(g, x, y, .86); g.lineWidth = 1.5; g.strokeStyle = `rgba(70,214,200,${.18 + .1 * Math.sin(S.time * 4)})`; g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
  }
  if (S.dropCell && S.dropCell.type !== 'enemy') {
    const [x, y] = posToScreen(S.dropCell);
    g.globalCompositeOperation = 'lighter';
    if (S.dropCell.type === 'board') { hexPath(g, x, y, .9); g.fillStyle = 'rgba(70,214,200,.18)'; g.fill(); g.lineWidth = 2; g.strokeStyle = 'rgba(140,255,240,.9)'; g.stroke(); }
    else { g.beginPath(); g.ellipse(x, y, S.U * .38, S.U * .38 * TILT, 0, 0, Math.PI * 2); g.lineWidth = 2; g.strokeStyle = 'rgba(140,255,240,.9)'; g.stroke(); }
    g.globalCompositeOperation = 'source-over';
  }

  const dragging = ui.drag && ui.drag.moved ? ui.drag.unit : null;
  const intro = game.phase === 'battle' && game.intro > 0 ? INTRO_TIME - game.intro : -1;

  if (battle && intro >= 0) drawIntro(g, battle, intro, game.humanMatch);
  else if (battle) {
    if (!battle._go) {   // 打起来的那一下
      battle._go = true;
      if (!battle.over) { SFX.play('fight'); S.shake = Math.max(S.shake, 4); const yM = (hexWorld(3, 0).y + hexWorld(4, 0).y) / 2; for (let i = 0; i < 7; i++) { const [x, y] = w2s(WORLD_W * (i + .5) / 7, yM); burst(x, y, i % 2 ? '#ffcf6a' : '#fff3cf', 6, { speed: 170, life: .45, size: 2.6, flat: true }); } }
    }
    if (battle.heat > 1 && !battle.over) {   // 加时：四周泛红，越久越红
      if (!battle._hot) { battle._hot = true; SFX.play('don'); S.shake = Math.max(S.shake, 6); }
      const [cx, cy] = w2s(WORLD_W / 2, WORLD_H / 2), hg = g.createRadialGradient(cx, cy, S.U * 3, cx, cy, S.U * 9);
      hg.addColorStop(0, 'rgba(255,50,30,0)'); hg.addColorStop(1, `rgba(255,50,30,${Math.min(.26, .1 + (battle.heat - 1) * .07) * (.8 + .2 * Math.sin(S.time * 6))})`);
      g.fillStyle = hg; g.fillRect(-40, -40, S.W + 80, S.H + 80);
    }
    spawnFx(battle);
    drawFx(g, battle);
    const list = battle.units.filter(u => !u.dead).sort((a, c) => a.y - c.y);
    for (const u of list) {
      let [x, y] = w2s(u.x, u.y);
      if (u.flash > 0) x += Math.sin(S.time * 90 + u.y * 9) * S.U * .035;   // 挨打时抖一下
      if (u.lunge > 0) { const k = Math.sin(u.lunge / .16 * Math.PI) * S.U * .18; x += u.lx * k; y += u.ly * k * TILT; }
      drawToken(g, u.card, u.star, x, y, {
        team: u.side, hp: u.hp / u.maxHp, maxHp: u.maxHp, mana: u.card.mana === Infinity ? null : u.mana / u.card.mana,
        shield: (u.shield + u.tempShield) / u.maxHp, flash: u.flash, stun: u.stun, items: u.items, seed: u.x * 7, hover: u === S.hoverUnit,
        taunted: u.tauntT > 0, shred: u.shredT > 0, burn: u.burnT > 0, slow: u.slowT > 0,
      });
    }
  } else if (h) {
    const foe = previewFoe();
    if (foe) drawFoePreview(g, foe);
    S.hint = prep ? drawStanceHints(g, h, foe) : null;
    const list = h.boardUnits().filter(u => u !== dragging).sort((a, b) => b.pos.r - a.pos.r);
    for (const u of list) drawPrepToken(g, u, false);
  }
  if (battle) S.hint = null;
  if (h) {
    for (const u of h.benchUnits()) {
      if (u !== dragging) drawPrepToken(g, u, true);
    }
    if (STORE.setting('names')) for (const u of h.units) {
      if (u === dragging || (battle && u.pos.type === 'board')) continue;
      const a = S.anim.get(u.uid); if (a && a.kind === 'land' && a.t < 0) continue;   // 牌还在飞过来
      const [x, y] = posToScreen(u.pos); drawName(g, u.card.name, x, y, u.pos.type === 'bench', S.hiCard === u.card.id ? '#ffe08a' : undefined);
    }
  }

  // 备战席标签 / 场上空位提示
  g.font = `900 ${Math.round(S.U * .22)}px ${SERIF}`; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = '#07080b';
  {
    const [lx, ly] = w2s(S.benchX0 - .75, S.benchY);
    const label = (t, x, y, col) => { g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y); };
    g.textAlign = 'right';
    label(`备战席 ${h ? h.benchUnits().length : 0}/${CONFIG.benchSize}`, lx - 6, ly, PAL.parch);
    if (h && prep) {
      const n = h.boardUnits().length, cap = h.boardCap();
      const [rx] = w2s(S.benchX0 + (CONFIG.benchSize - 1) * BENCH_SLOT_W + .75, S.benchY);
      g.textAlign = 'left';
      label(n < cap ? `场上还空 ${cap - n} 个位置` : `场上 ${n}/${cap}`, rx + 6, ly, n < cap ? '#ffa184' : PAL.parch2);
    }
  }

  if (battle) drawTexts(g, battle);
  drawParts(g, dt);

  if (battle && battle.over && intro < 0) {
    if (!battle._overAt) { battle._overAt = S.time; SFX.play(['roundwin', 'roundlose'][battle.winner] || 'rounddraw'); }
    const p = S.time - battle._overAt;
    if (battle.winner === 0) banner(g, '胜 利', game.humanMatch.pve ? '击败了野怪' : '本回合获胜', '#ffcf6a', p);
    else if (battle.winner === 1) banner(g, '败 北', game.humanMatch.pve ? '没能打过野怪' : '本回合失利', '#ff4d5e', p);
    else banner(g, '平 局', '超时，双方都扣血', '#b9c6d2', p);
  }

  // 拖动中的棋子
  if (dragging) {
    const [x, y] = [ui.drag.x + ui.drag.offX, ui.drag.y + ui.drag.offY];
    const st = S.hint && S.hint.get(dragging);
    drawToken(g, dragging.card, dragging.star, x, y, { alpha: .95, lift: S.U * .15, items: dragging.items, sx: 1.08, sy: 1.08, ...(st ? { stance: st.on } : {}) });
  }
  g.restore();
}

function sceneInit() {
  S.cv = document.getElementById('scene');
  S.g = S.cv.getContext('2d');
  sceneResize();
  initMotes();
  window.addEventListener('resize', () => { sceneResize(); });
}
