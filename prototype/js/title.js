'use strict';
/* =========================================================
 * title.js —— 主界面：月夜、樱花树、插在土里的铲子 + 主菜单
 * 打开网页先到这里；对局中也能从菜单回来，这时对局停在原处，可以接着打。
 *   TITLE.show() / hide() / sync() / frame(dt)
 * 画面分三层（天空、远山、近景），各画一次存成贴图，每帧只做平移和花瓣。
 * ========================================================= */

const TITLE = (() => {
  const M = 26;                    // 贴图比屏幕四周多画一圈，视差平移时不露边
  let el, cv, g, W = 0, H = 0, dpr = 1, time = 0;
  let L = null, geo = null, petals = [];
  const look = { x: 0, y: 0, tx: 0, ty: 0 };   // 鼠标视差：当前值和目标值
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const api = { on: false };
  const actions = {};              // 由 main.js 传进来：继续、新开一局

  // ---------------- 画面 ----------------
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
  const layer = draw => {
    const c = makeCanvas((W + M * 2) * dpr, (H + M * 2) * dpr), k = c.getContext('2d');
    k.scale(dpr, dpr); k.translate(M, M); draw(k); return c;
  };
  // 近景山坡的轮廓
  const groundY = x => H * (.895 - .135 * smooth((x / W - .34) / .42) + .02 * smooth((x / W - .82) / .2)) + Math.sin(x / W * 23) * H * .004;

  function paintSky(k) {
    const sky = k.createLinearGradient(0, 0, 0, H * .86);
    sky.addColorStop(0, '#080b14'); sky.addColorStop(.34, '#151729'); sky.addColorStop(.62, '#35233a'); sky.addColorStop(.84, '#7b3f4d'); sky.addColorStop(1, '#b8695a');
    k.fillStyle = sky; k.fillRect(-M, -M, W + M * 2, H + M * 2);
    const R = makeRand(mulberry32(7));
    for (let i = 0; i < 150; i++) {
      const y = R.fn() * R.fn() * H * .62;
      k.globalAlpha = (.2 + R.fn() * .6) * (1 - y / (H * .66)); k.fillStyle = R.fn() < .8 ? '#e9e4f5' : '#ffd9b0';
      const s = R.fn() < .07 ? 2 : 1.1; k.fillRect(R.fn() * W, y, s, s);
    }
    k.globalAlpha = 1;
    // 月亮
    const { mx, my, mr } = geo;
    k.globalCompositeOperation = 'lighter';
    for (const [r, a, c] of [[mr * 5.6, .34, '#ff9f8a'], [mr * 2.8, .42, '#ffd3b0']]) {   // 月晕：越往外降得越慢，看不出边
      const h = k.createRadialGradient(mx, my, mr * .5, mx, my, r);
      for (let i = 0; i <= 10; i++) h.addColorStop(i / 10, hexA(c, a * Math.pow(1 - i / 10, 2.6)));
      k.fillStyle = h; k.fillRect(mx - r, my - r, r * 2, r * 2);
    }
    k.globalAlpha = 1; k.globalCompositeOperation = 'source-over';
    const disc = k.createRadialGradient(mx - mr * .25, my - mr * .3, mr * .1, mx, my, mr);
    disc.addColorStop(0, '#fffaf0'); disc.addColorStop(.7, '#ffe9cf'); disc.addColorStop(1, '#f6c6a4');
    k.save(); k.beginPath(); k.arc(mx, my, mr, 0, 7); k.fillStyle = disc; k.fill(); k.clip();
    for (let i = 0; i < 16; i++) {
      const a = R.fn() * 7, d = Math.sqrt(R.fn()) * mr, r = mr * (.06 + R.fn() * .2);
      k.globalAlpha = .07 + R.fn() * .07; k.fillStyle = '#b9785f'; k.beginPath(); k.ellipse(mx + Math.cos(a) * d, my + Math.sin(a) * d, r, r * .8, a, 0, 7); k.fill();
    }
    k.restore();
    // 几缕横过月亮的薄云：每缕由几段又扁又软的光斑拼成
    for (const [dx, dy, w, a] of [[-.8, .16, 1.1, .42], [.2, .4, 1.5, .5], [-1.25, .52, 1.2, .3], [-.3, .7, 1.7, .32]]) {
      for (let i = 0; i < 5; i++) {
        const cw = mr * w * (.5 + R.fn() * .6), ch = mr * (.07 + R.fn() * .09), x = mx + mr * (dx + (i - 2) * w * .26), y = my + mr * (dy + (R.fn() - .5) * .16);
        k.globalAlpha = a; k.drawImage(glowSprite('#3b2436', 128), x - cw, y - ch, cw * 2, ch * 2);
      }
    }
    k.globalAlpha = 1;
  }

  // 一层山脊：几个正弦叠出来的轮廓
  function ridge(k, base, amp, seed, top, bottom) {
    const R = makeRand(mulberry32(seed)), w = Array.from({ length: 5 }, (_, i) => [(i + 1) * (1.3 + R.fn()), R.fn() * 7, amp / (i + 1)]);
    const y = x => base - w.reduce((s, [f, p, a]) => s + Math.abs(Math.sin(x / W * f * 2.1 + p)) * a, 0);
    k.beginPath(); k.moveTo(-M, H + M);
    for (let x = -M; x <= W + M; x += 4) k.lineTo(x, y(x));
    k.lineTo(W + M, H + M); k.closePath();
    const gr = k.createLinearGradient(0, base - amp * 1.8, 0, H * .95); gr.addColorStop(0, top); gr.addColorStop(1, bottom);
    k.fillStyle = gr; k.fill();
    return y;
  }
  function pagoda(k, x, y, s) {
    k.fillStyle = '#1b1320';
    for (let i = 0; i < 4; i++) {
      const w = s * (1 - i * .17), y0 = y - i * s * .42;
      k.fillRect(x - w * .3, y0 - s * .34, w * .6, s * .36);
      k.beginPath(); k.moveTo(x - w * .62, y0 - s * .24); k.quadraticCurveTo(x - w * .3, y0 - s * .32, x - w * .22, y0 - s * .46); k.lineTo(x + w * .22, y0 - s * .46); k.quadraticCurveTo(x + w * .3, y0 - s * .32, x + w * .62, y0 - s * .24); k.closePath(); k.fill();
      k.fillStyle = '#ffc46e'; k.fillRect(x - s * .05, y0 - s * .17, s * .035, s * .08); if (i < 3) k.fillRect(x + s * .03, y0 - s * .17, s * .035, s * .08);
      k.fillStyle = '#1b1320';
    }
    k.fillRect(x - s * .015, y - s * 2.05, s * .03, s * .4);
  }
  function paintHills(k) {
    ridge(k, H * .80, H * .10, 11, '#5d3446', '#8a4a50');
    const y = ridge(k, H * .86, H * .085, 23, '#37232f', '#54303a');
    if (W > 1420) pagoda(k, W * .475, y(W * .475) + H * .006, H * .052);   // 窄屏会被菜单挡住，不画
    ridge(k, H * .93, H * .07, 5, '#1d151d', '#2a1a22');
  }

  function buildTree() {
    const R = makeRand(mulberry32(64)), segs = [], tips = [];
    const grow = (x, y, a, len, w, d) => {
      const bend = (R.fn() - .5) * .5, n = 6;
      for (let i = 0; i < n; i++) {
        a += bend / n + (R.fn() - .5) * .16;
        const nx = x + Math.cos(a) * len / n, ny = y + Math.sin(a) * len / n;
        segs.push([x, y, nx, ny, w * (1 - i / n * .3), w * (1 - (i + 1) / n * .3)]);
        x = nx; y = ny;
        if (d <= 2 && i % 3 === 2) tips.push([x, y, d]);
      }
      if (d === 0) { tips.push([x, y, 0]); return; }
      const kids = d >= 5 ? 3 : 2 + (R.fn() < .35 ? 1 : 0), fan = d >= 5 ? .72 : .62;
      for (let i = 0; i < kids; i++) {
        let na = a + (i - (kids - 1) / 2) * fan + (R.fn() - .5) * .34;
        if (Math.sin(na) > .12) na = Math.cos(na) < 0 ? Math.PI - .12 : .12;   // 枝条最多伸平，不往下扎
        grow(x, y, na, len * (.7 + R.fn() * .16), w * (kids === 3 ? .58 : .64), d - 1);
      }
    };
    grow(geo.bx, geo.by + H * .02, -Math.PI / 2 - .2, H * .155, H * .043, 5);
    return { segs, tips };
  }
  function paintFront(k) {
    const R = makeRand(mulberry32(31)), { mx, my } = geo, { segs, tips } = buildTree();
    const blob = (x, y, r, c, a) => { k.globalAlpha = a; k.fillStyle = c; k.beginPath(); k.arc(x, y, r, 0, 7); k.fill(); };
    // 花云的暗部在枝条后面
    for (const [x, y] of tips) for (let i = 0; i < 9; i++) {
      const a = R.fn() * 7, d = Math.sqrt(R.fn()) * H * .03;
      blob(x + Math.cos(a) * d + H * .004, y + Math.sin(a) * d * .8 + H * .009, H * (.005 + R.fn() * .007), R.fn() < .5 ? '#43192e' : '#5a2540', .85);
    }
    // 树干：左侧（朝月亮）一道暖边
    k.lineCap = 'round'; k.globalAlpha = 1;
    for (const [c, off, f] of [['#0d090d', 0, 1], ['#7d4a4c', -.32, .22]]) {
      k.strokeStyle = c;
      for (const [x1, y1, x2, y2, w1, w2] of segs) { if (f < 1 && w1 < H * .006) continue; k.lineWidth = Math.max(.8, (w1 + w2) / 2 * f); k.beginPath(); k.moveTo(x1 + w1 * off, y1); k.lineTo(x2 + w2 * off, y2); k.stroke(); }
    }
    // 花瓣：离月亮越近、越靠上越亮
    for (const [x, y] of tips) {
      const r = H * (.022 + R.fn() * .02), near = clamp(1 - Math.hypot(x - mx, y - my) / (H * .62));
      for (let i = 0; i < 30; i++) {
        const a = R.fn() * 7, d = Math.sqrt(R.fn()) * r, dx = Math.cos(a) * d, dy = Math.sin(a) * d * .8;
        const light = clamp(.34 - dy / r * .42 - dx / r * .16 + near * .34 + (R.fn() - .5) * .42);
        k.globalAlpha = .88; k.fillStyle = light < .5 ? mix('#6b2a46', '#d97f9b', light * 2) : mix('#d97f9b', '#ffe6ea', light * 2 - 1);
        const s = H * (.0024 + R.fn() * .0036);
        k.beginPath(); k.ellipse(x + dx, y + dy, s * 1.5, s, a, 0, 7); k.fill();
      }
    }
    k.globalAlpha = 1;
    // 铲子先画，泥土再盖住铲尖
    k.save(); k.translate(geo.sx, geo.sy); k.rotate(geo.srot); shovel(k, geo.u); k.restore();
    // 山坡
    k.beginPath(); k.moveTo(-M, H + M);
    for (let x = -M; x <= W + M; x += 3) k.lineTo(x, groundY(x));
    k.lineTo(W + M, H + M); k.closePath();
    const gr = k.createLinearGradient(0, H * .74, 0, H); gr.addColorStop(0, '#1d1218'); gr.addColorStop(.35, '#100c11'); gr.addColorStop(1, '#07060a');
    k.fillStyle = gr; k.fill();
    // 土堆
    const mound = (w, h, c) => { k.fillStyle = c; k.beginPath(); k.moveTo(geo.sx - w, geo.sy + H * .012); k.bezierCurveTo(geo.sx - w * .5, geo.sy - h, geo.sx + w * .5, geo.sy - h * 1.15, geo.sx + w, geo.sy + H * .012); k.closePath(); k.fill(); };
    mound(geo.u * 8.5, geo.u * 2.5, '#3a2228'); mound(geo.u * 8.5, geo.u * 2.1, '#160e13');
    // 坡顶的草，逆光
    for (let x = W * .3; x < W + M; x += 2.2 + R.fn() * 5) {
      const y = groundY(x), h = H * (.006 + R.fn() * .016), lean = -(.3 + R.fn() * .9) * h;
      k.strokeStyle = R.fn() < .3 ? '#6d4046' : '#150e13'; k.lineWidth = 1 + R.fn() * .9; k.beginPath(); k.moveTo(x, y + 2); k.quadraticCurveTo(x + lean * .2, y - h * .6, x + lean, y - h); k.stroke();
    }
    // 落在地上的花瓣，树下最密
    for (let i = 0; i < 620; i++) {
      const x = geo.bx + (R.fn() + R.fn() + R.fn() - 1.5) * W * .42, y = groundY(x) + Math.pow(R.fn(), 1.7) * (H - groundY(x)) * .9 + 2;
      if (x > W + M || x < W * .28) continue;
      const far = 1 - (y - groundY(x)) / (H * .26), s = H * .0022 * (1.2 + (1 - far) * 1.3);
      k.globalAlpha = .2 + far * .45; k.fillStyle = R.fn() < .4 ? '#f1aabf' : '#a3506c'; k.beginPath(); k.ellipse(x, y, s * 1.8, s, R.fn() * .8 - .4, 0, 7); k.fill();
    }
    k.globalAlpha = 1;
  }

  // 铲子：原点在入土处，u 是单位长度，总高约 27u。刀面上刻一朵樱花
  function shovel(k, u) {
    k.save(); k.scale(u, u); k.lineJoin = 'round';
    const wood = k.createLinearGradient(-1, 0, 1, 0); wood.addColorStop(0, '#2a1812'); wood.addColorStop(.55, '#70452c'); wood.addColorStop(1, '#f0b98c');
    const brass = k.createLinearGradient(-3.4, 0, 3.4, 0); brass.addColorStop(0, '#5c3f1d'); brass.addColorStop(.5, '#c99a52'); brass.addColorStop(1, '#ffe8b8');
    // 柄
    k.fillStyle = '#07080b'; k.fillRect(-.95, -23.4, 1.9, 15.6); k.fillStyle = wood; k.fillRect(-.6, -23.4, 1.2, 15.6);
    // D 形握把
    const grip = new Path2D('M0 -22.6 L-2.9 -25.2 L-2.9 -26.6 Q-2.9 -27.4 -2.1 -27.4 L2.1 -27.4 Q2.9 -27.4 2.9 -26.6 L2.9 -25.2 Z');
    k.strokeStyle = '#07080b'; k.lineWidth = 2; k.stroke(grip); k.strokeStyle = brass; k.lineWidth = 1.15; k.stroke(grip);
    // 刀面
    const blade = new Path2D('M-3.7 -8.6 L3.7 -8.6 Q4.3 -8.6 4.3 -7.8 L4.1 -1.6 Q3.4 1.9 0 4 Q-3.4 1.9 -4.1 -1.6 L-4.3 -7.8 Q-4.3 -8.6 -3.7 -8.6 Z');
    const steel = k.createLinearGradient(-4.3, 0, 4.3, 0); steel.addColorStop(0, '#2b2f3b'); steel.addColorStop(.42, '#6a6f80'); steel.addColorStop(.5, '#3d4150'); steel.addColorStop(.86, '#8d8791'); steel.addColorStop(1, '#ffe2c4');
    k.strokeStyle = '#07080b'; k.lineWidth = 1; k.stroke(blade); k.fillStyle = steel; k.fill(blade);
    const shade = k.createLinearGradient(0, -8.6, 0, 1); shade.addColorStop(0, 'rgba(8,6,12,0)'); shade.addColorStop(1, 'rgba(8,6,12,.7)'); k.fillStyle = shade; k.fill(blade);
    k.strokeStyle = 'rgba(255,236,214,.75)'; k.lineWidth = .28; k.beginPath(); k.moveTo(-3.6, -8.35); k.lineTo(3.7, -8.35); k.stroke();
    k.fillStyle = 'rgba(14,10,16,.5)'; k.fill(new Path2D(sakuraD(.1, -4.3, 2.3))); k.fillStyle = '#f2a5ba'; k.fill(new Path2D(sakuraD(0, -4.5, 2.2)));
    // 套筒
    k.fillStyle = '#07080b'; k.fillRect(-1.55, -11.4, 3.1, 3.3); k.fillStyle = brass; k.fillRect(-1.2, -11.1, 2.4, 2.8);
    k.restore();
  }
  // 系在柄上的红布条，随风飘
  function ribbon(k, u) {
    k.save(); k.scale(u, u);
    const w = calm.matches ? .4 : 1, s = time * 2.3;
    for (const [len, y0, ph, c] of [[7.6, -17.2, .9, '#7c1c24'], [9.4, -18, 0, '#c2372f']]) {
      const px = t => -t * len, py = t => y0 + t * len * .28 + Math.sin(s - t * 4.6 + ph) * t * 1.15 * w;
      k.fillStyle = c; k.beginPath(); k.moveTo(0, y0 - .5);
      for (let t = .1; t <= 1.001; t += .1) k.lineTo(px(t), py(t) - .5);
      k.lineTo(px(.94), py(.94) + .1); k.lineTo(px(1), py(1) + .75);
      for (let t = .9; t >= 0; t -= .1) k.lineTo(px(t), py(t) + .65);
      k.closePath(); k.fill();
    }
    k.fillStyle = '#8f2422'; k.fillRect(-.95, -18.9, 1.9, 2.4); k.fillStyle = '#e0604a'; k.fillRect(.1, -18.9, .7, 2.4);
    k.restore();
  }

  function resize() {
    W = innerWidth; H = innerHeight; dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = W * dpr; cv.height = H * dpr;
    const bx = W * .815, sx = W * .572;
    geo = { mx: W * .69, my: H * .37, mr: H * .185, bx, sx, u: H * .0112, srot: .13 };
    geo.by = groundY(bx); geo.sy = groundY(sx);
    L = { sky: layer(paintSky), hills: layer(paintHills), front: layer(paintFront) };
    petals = Array.from({ length: 30 }, () => newPetal(true));
  }

  // ---------------- 花瓣：从树冠飘向左边 ----------------
  function newPetal(anywhere) {
    const z = .45 + Math.random() * 1.15;   // 远近
    return {
      x: anywhere ? Math.random() * W * 1.1 : W * (.58 + Math.random() * .5), y: anywhere ? Math.random() * H : H * (.12 + Math.random() * .34),
      z, vx: -(22 + Math.random() * 34) * z, vy: (14 + Math.random() * 20) * z, rot: Math.random() * 7, vr: (Math.random() - .5) * 1.6, ph: Math.random() * 7,
      col: ['#ffd3de', '#f3a5bb', '#d97f9b'][Math.random() * 3 | 0], a: .5 + Math.random() * .45, age: anywhere ? 1 : 0,
    };
  }
  function drawTitlePetals(dt) {
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i], gust = 1 + .45 * Math.sin(time * .5 + p.y / H * 2);
      p.x += (p.vx * gust + Math.sin(time * 1.1 + p.ph) * 12) * dt; p.y += (p.vy + Math.cos(time * .9 + p.ph) * 8) * dt; p.rot += p.vr * dt; p.age = Math.min(1, p.age + dt);
      if (p.y > H + 14 || p.x < -14) petals[i] = newPetal(false);
      const s = H * .0105 * p.z;
      g.save(); g.globalAlpha = p.a * p.age; g.translate(p.x, p.y); g.rotate(p.rot); g.scale(s * (.35 + .65 * Math.abs(Math.cos(time * .9 + p.ph))), s);
      g.fillStyle = p.col; g.fill(PETAL_PATH); g.restore();
    }
    g.globalAlpha = 1;
  }

  api.frame = dt => {
    time += dt;
    const ease = 1 - Math.pow(.02, dt);
    look.x += (look.tx - look.x) * ease; look.y += (look.ty - look.y) * ease;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const put = (c, k) => g.drawImage(c, -M - look.x * k, -M - look.y * k * .6, W + M * 2, H + M * 2);
    put(L.sky, 5); put(L.hills, 11);
    // 山脚的雾，慢慢横移
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const w = W * .75, x = ((i * .47 + time * .006 * (i + 1)) % 1.7 - .5) * W, y = H * (.76 + i * .035);
      g.globalAlpha = .13; g.drawImage(glowSprite('#d98a80', 128), x, y - H * .07, w, H * .14);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    put(L.front, 20);
    g.save(); g.translate(geo.sx - look.x * 20, geo.sy - look.y * 12); g.rotate(geo.srot); ribbon(g, geo.u); g.restore();
    if (STORE.setting('petals') && !calm.matches) drawTitlePetals(dt);
  };

  // ---------------- 菜单 ----------------
  const item = (id, icon, name, meta = '') => `<button class="ti-item" id="${id}"><span data-icon="${icon}"></span><b>${name}</b><small>${meta}</small></button>`;
  // 没打完的那一局：内存里停着的优先，其次是上次关网页时存下的
  const unfinished = () => (game && !['setup', 'over'].includes(game.phase)) ? game.serialize() : STORE.loadRun();

  api.sync = () => {
    if (!api.on) return;
    const run = unfinished(), p = STORE.profile(), t = STORE.totals(), me = run && run.players[0];
    const board = me ? me.units.filter(u => u[3].type === 'board').map(u => CARD_BY_ID[u[0]]).filter(Boolean) : [];
    el.querySelector('.ti-menu').innerHTML = `
      ${run ? `<button class="btn-primary ti-go" id="ti-continue"><em>继续对局</em><small>第 ${run.round} 回合 · 生命 ${me.hp} · ${me.level} 级</small></button>
        ${board.length ? `<div class="ti-board">${board.slice(0, 9).map(c => `<span class="mini tier-${c.tier}" style="background-image:url(${cardArtURL(c, 120, 120)})"></span>`).join('')}</div>` : ''}
        ${item('ti-new', 'swords', '开始新对局')}`
      : '<button class="btn-primary ti-go" id="ti-new"><em>开始对局</em><small>8 人对战 · 你和 7 个 AI</small></button>'}
      ${item('ti-codex', 'cards', '卡牌图鉴', `${CARDS.length} 张`)}
      ${item('ti-profile', 'person', '个人档案', `Lv.${p.level}${t.games ? ` · ${t.games} 局` : ''}`)}
      ${item('ti-rules', 'book', '游戏规则')}
      ${item('ti-set', 'mech', '设置')}`;
    hydrateIcons(el.querySelector('.ti-menu'));
    const on = (id, f) => { const b = el.querySelector('#' + id); if (b) b.onclick = f; };
    on('ti-continue', () => actions.resume(run)); on('ti-new', () => actions.start());
    on('ti-codex', () => CODEX.open()); on('ti-profile', () => PROFILE.open()); on('ti-rules', () => RULES.open()); on('ti-set', () => SETTINGS.open());
    el.querySelector('#ti-sound').firstElementChild.innerHTML = iconSVG(SFX.muted ? 'mute' : 'sound');
  };

  // 方向键选菜单，回车确认（回车由浏览器的按钮焦点处理）
  api.key = e => {
    if (topLayer() || !$('#modal').classList.contains('hidden')) return;
    const list = [...el.querySelectorAll('.ti-menu button')], i = list.indexOf(document.activeElement);
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (d) { e.preventDefault(); list[i < 0 ? 0 : (i + d + list.length) % list.length].focus(); }
  };

  api.show = () => {
    api.on = true; hideTip(); $('#toast').className = 'hidden';
    el.classList.remove('leaving', 'hidden'); document.body.classList.add('at-title');
    api.sync();
  };
  api.hide = () => {
    if (!api.on) return;
    api.on = false; hideTip(); document.body.classList.remove('at-title');
    if (document.activeElement) document.activeElement.blur();   // 免得空格又按到菜单按钮
    el.classList.add('leaving');
    setTimeout(() => { if (!api.on) el.classList.add('hidden'); }, 520);
  };
  api.init = acts => {
    Object.assign(actions, acts);
    el = document.createElement('div'); el.id = 'title'; el.className = 'hidden';
    el.innerHTML = `<canvas></canvas><div class="ti-shade"></div>
      <div class="ti-main"><div class="ti-name"><h1>樱铲铲</h1><span class="ti-seal">自走棋</span></div><nav class="ti-menu"></nav></div>
      <div class="ti-top"><button id="ti-sound" class="icon-btn" title="声音开关（M）"><span></span></button><button id="ti-full" class="icon-btn" title="全屏"><span data-icon="expand"></span></button></div>
      <div class="ti-foot"><span>v${GAME_VERSION} 试玩版</span><button id="ti-log">更新内容</button></div>`;
    document.body.appendChild(el); hydrateIcons(el);
    cv = el.querySelector('canvas'); g = cv.getContext('2d');
    el.querySelector('#ti-sound').onclick = toggleSound;
    el.querySelector('#ti-full').onclick = toggleFullscreen;
    el.querySelector('#ti-log').onclick = showChangelog;
    el.addEventListener('mousemove', e => { if (!calm.matches) { look.tx = e.clientX / W * 2 - 1; look.ty = e.clientY / H * 2 - 1; } });
    document.addEventListener('profile-closed', api.sync);
    resize();
    let t = 0; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(resize, 120); });
    api.show();
  };
  return api;
})();
