'use strict';
/* =========================================================
 * guide.js —— 新手引导：第一局边打边教
 *   每一步是一个气泡 + 一个高亮框，指着要看或要点的地方。玩家真的做了，或者点“知道了”，就到下一步。
 *   不拦操作：想先做别的也行，条件不满足的步骤自己跳过，后面合适的时候再出现。
 *   GUIDE.tick()    main.js 每帧调用：挑出现在该显示的一步，跟着目标移动
 *   GUIDE.holding() 引导正在说话：准备阶段和选秀的倒计时停住等他
 *   GUIDE.restart() 从头再来（设置里打开“新手引导”时）
 * 开关是 STORE 的 guide，学过的步骤记在 guideSeen，关掉网页再来不会从头讲。
 * ========================================================= */

const GUIDE = (() => {
  const K = CONFIG;
  const box = el => { const e = $(el); return e && e.getBoundingClientRect(); };
  const around = ([x, y], r, h) => ({ left: x - r, top: y - h, width: r * 2, height: h + r * .5 });   // 画布上的棋子没有元素，自己算一个框
  const tokenBox = u => around(posToScreen(u.pos), tokenR(u.pos.type === 'bench') * 1.3, tokenR(u.pos.type === 'bench') * 2.5);
  const benchBox = () => { const [x0, y] = posToScreen({ type: 'bench', i: 0 }), [x1] = posToScreen({ type: 'bench', i: K.benchSize - 1 }), r = tokenR(true); return { left: x0 - r * 1.5, top: y - r * 2.6, width: x1 - x0 + r * 3, height: r * 3.6 }; };
  // 对面半场里，对手的棋子占了哪一片
  const foeBox = () => {
    const f = previewFoe(); if (!f || !f.units.length) return null;
    const p = f.units.map(u => foeToScreen(u.pos)), r = tokenR(), xs = p.map(q => q[0]), ys = p.map(q => q[1]), x = Math.min(...xs) - r * 1.3, y = Math.min(...ys) - r * 2.5;
    return { left: x, top: y, width: Math.max(...xs) + r * 1.3 - x, height: Math.max(...ys) + r * .7 - y };
  };
  const prep = () => game.phase === 'prep' && !game.offer;   // 挑签的时候先不讲别的
  const canAfford = h => h.freeBenchIndex() >= 0 && h.shop.some(c => c && c.cost <= h.gold && game.pool.remaining[c.id] > 0);
  // 备战席上等着上场的棋子，和它该去的格子
  const waiting = h => h.benchUnits()[0];
  const goal = (h, u) => u && h.findFreeBoardSlot(u.card.melee);
  const where = u => (u.card.melee ? `${u.card.name}是近战，放最前排，替后面的人挡伤害。` : `${u.card.name}是远程，放后排，让别人挡在前面。`);

  // at 指着哪里；side 气泡优先放哪边；when 什么时候该讲；done 做到了没有（没有 done 的要点“知道了”）
  // edge 气泡左边对齐目标（免得挡住顶部的对阵条）；drag 从哪拖到哪，画一个来回移动的光点；dim 把别处压暗；free 不停倒计时
  const STEPS = [
    { id: 'buy', title: '买一个棋子', side: 'top', at: () => box('#shop'),
      when: h => prep() && game.round === 1 && !h.units.length, done: h => h.units.length > 0,
      text: h => `下面这排是商店，左上角的数字是价格。你有 ${h.gold} 金，点一张买下来。` },
    { id: 'place', title: '摆上棋盘', side: 'left', at: h => tokenBox(waiting(h) || h.units[0]), drag: h => [waiting(h), goal(h, waiting(h))],
      when: h => prep() && !h.boardUnits().length && waiting(h), done: h => h.boardUnits().length > 0,
      text: h => `把它拖到棋盘上。${waiting(h) ? where(waiting(h)) : ''}` },
    { id: 'fill', title: '把位置占满', side: h => (waiting(h) ? 'left' : 'top'), at: h => (waiting(h) ? tokenBox(waiting(h)) : box('#shop')), drag: h => [waiting(h), goal(h, waiting(h))],
      when: h => prep() && game.round <= 3 && h.boardUnits().length > 0 && h.boardUnits().length < h.boardCap() && (waiting(h) || canAfford(h)),
      done: h => h.boardUnits().length >= h.boardCap() || !(waiting(h) || canAfford(h)),
      text: h => (waiting(h) ? `再把它拖上去。${where(waiting(h))}` : `等级就是能上场的人数：你现在 ${h.level} 级，能上 ${h.boardCap()} 个。再买一个。`) },
    { id: 'fight', title: '开打', side: 'bottom', at: () => box('#btn-ready'),
      when: h => prep() && game.round === 1 && h.boardUnits().length > 0, done: () => !prep(),
      text: () => '战斗全自动，不用操作。前 3 回合打的是野怪，赢了掉装备部件。' },
    { id: 'watch', title: '看它们打', side: 'bottom', at: () => box('#btn-speed'), edge: true, free: true,
      when: () => game.phase === 'battle' && game.humanMatch && game.intro <= 0 && !game.humanMatch.battle.over, done: () => game.phase !== 'battle' || game.humanMatch.battle.over,
      text: () => '嫌慢就点这里加速，或者按空格直接看结果。' },
    { id: 'income', title: '存钱有利息', side: 'top', dim: true, at: () => box('.gold-line'),
      when: () => prep() && game.round >= 2,
      text: () => `每回合发 ${K.baseIncome} 金。手里每存 ${K.interestStep} 金，下回合多给 1 金，最多 ${K.maxInterest} 金。右边亮几颗樱桃，就多几金。` },
    { id: 'item', title: '给棋子穿装备', side: 'left', at: () => box('#items .gem'), drag: h => [box('#items .gem'), h.boardUnits()[0]],
      when: h => prep() && h.items.length > 0 && h.boardUnits().length > 0, done: h => h.items.length === 0, ok: true,
      text: h => `野怪掉了【${h.items.length ? ITEMS[h.items[0]].name : '部件'}】，拖到一个棋子身上。同一个棋子拿到两个部件，会合成一件更强的。` },
    { id: 'merge', title: '三张合一张', side: 'top', dim: true, at: () => box('#shop'),
      when: () => prep() && game.round >= 2,
      text: () => '三个一样的棋子会自动合成 2 星，强很多。所以标着“已有”的牌优先买。' },
    { id: 'trait', title: '凑羁绊', side: 'left', dim: true, at: () => box('.sec-traits'),
      when: h => prep() && game.round >= 2 && h.traits().length > 0,
      text: () => '同阵营或同职业的棋子，场上凑够 2 个就有加成，4 个还会解锁特效。鼠标停在名字上看详细。' },
    { id: 'refresh', title: '换一批牌', side: 'top', dim: true, at: () => box('#btn-refresh'),
      when: () => prep() && game.round >= 3,
      text: () => `没有想要的，花 ${K.refreshCost} 金刷新。旁边的锁能把这一排留到下回合。` },
    { id: 'xp', title: '升级', side: 'top', dim: true, at: () => box('.dock-left'),
      when: h => prep() && game.round >= 3 && h.level < K.maxLevel,
      text: () => `花 ${K.xpCost} 金买经验。升一级能多上一个棋子，也更容易刷出贵的牌。每回合还会自动涨一点。` },
    { id: 'slip', title: '求签', side: 'bottom', at: () => box('#slips'),
      when: () => !!game.offer && !ui.slipFold, done: () => !game.offer,
      text: () => '三支签挑一支，效果一直到这局结束。拿不准就选跟你的偏好阵营有关的，或者直接给东西的。' },
    { id: 'pvp', title: '轮到真正的对手', side: 'right', dim: true, at: () => box('.sec-players'),
      when: () => prep() && game.round >= 4 && !game.pve,
      text: () => '从这回合起打其他玩家。输了扣生命，对面剩的棋子越多扣得越多。扣光出局，最后剩下的是第一名。' },
    { id: 'scout', title: '先看看对手', side: 'right', at: foeBox, edge: true,
      when: () => prep() && game.round >= 4 && !game.pve && !!foeBox(),
      text: () => `对面站着的就是这回合的对手，开打前能照着他调整站位。红色虚线是他的刺客会跳向谁。想看别人，点左边的名字。` },
    { id: 'stance', title: '站位有加成', side: 'left', at: h => tokenBox(h.boardUnits()[0]),
      when: h => prep() && game.round >= 5 && h.boardUnits().length > 0,
      text: h => { const c = h.boardUnits()[0].card; return `每个职业有一种站法会得到加成。比如${c.name}是${TRAITS[c.classes[0]].name}：${stanceDesc(c, h.boardUnits()[0].star)}。生效时左下角会亮起金色徽记。`; } },
    { id: 'pick', title: '选秀', side: 'right', at: () => box('#carousel .cr-cards'),
      when: () => game.phase === 'carousel' && game.carousel && game.carousel.humanTurn, done: () => game.phase !== 'carousel' || !game.carousel.humanTurn,
      text: () => '血最少的人先挑。每张牌带着一个装备部件，点一张，连牌带装备一起拿走。' },
    { id: 'sell', title: '备战席满了', side: 'top', at: benchBox,
      when: h => prep() && h.freeBenchIndex() < 0, done: h => h.freeBenchIndex() >= 0, ok: true,
      text: () => '不要的棋子往下拖到商店那里就能卖掉。1 星的卖掉不亏钱。' },
    { id: 'end', title: '就这些了', side: 'bottom', dim: true, at: () => box('#btn-menu'), last: true,
      when: () => prep() && game.round >= 6 && seen('stance'),
      text: () => '忘了什么就按 Esc 打开菜单，里面有完整规则和图鉴。祝你好运。' },
  ];

  let el = null, cur = null, key = '';
  const seen = id => STORE.setting('guideSeen').includes(id);
  const learn = id => { if (!seen(id)) STORE.setting('guideSeen', [...STORE.setting('guideSeen'), id]); };

  function build() {
    el = document.createElement('div'); el.id = 'guide';
    el.innerHTML = `<div class="gd-ring"></div><div class="gd-goal"></div><div class="gd-dot"></div>
      <div class="gd-tip" role="status"><i class="gd-arrow"></i><h4><span data-icon="sakura"></span><b></b></h4><p></p>
        <div class="gd-foot"><button class="gd-skip">不用教了</button><button class="btn-metal gd-ok">知道了</button></div></div>`;
    document.body.appendChild(el); hydrateIcons(el);
    el.querySelector('.gd-ok').onclick = next;
    el.querySelector('.gd-skip').onclick = () => { finish(); toast('引导关掉了，设置里可以再打开'); };
  }
  function hide() { if (el) { el.remove(); el = null; } cur = null; key = ''; }
  function finish() { STORE.setting('guide', false); hide(); }
  // “知道了”
  function next() { if (!cur) return; const s = cur; learn(s.id); hide(); if (s.last) finish(); }

  // 气泡放哪：先试想要的那边，放不下或会盖住目标就换一边
  function place(r, side, edge) {
    const tip = el.querySelector('.gd-tip'), w = tip.offsetWidth * ui.k, h = tip.offsetHeight * ui.k, gap = 18 * ui.k, m = 8;   // offsetWidth 不受弹出动画的缩放影响
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, tx = edge ? r.left - 12 * ui.k : r.left + r.width / 2 - w / 2, clampX = x => Math.min(innerWidth - w - m, Math.max(m, x)), clampY = y => Math.min(innerHeight - h - m, Math.max(m, y));
    const spots = {
      top: [clampX(tx), r.top - h - gap], bottom: [clampX(tx), r.top + r.height + gap],
      left: [r.left - w - gap, clampY(cy - h / 2)], right: [r.left + r.width + gap, clampY(cy - h / 2)],
    };
    const fits = ([x, y]) => x >= m - 1 && y >= m - 1 && x + w <= innerWidth - m + 1 && y + h <= innerHeight - m + 1;
    const s = [side, 'top', 'bottom', 'left', 'right'].find(k => fits(spots[k])) || side, x = clampX(spots[s][0]), y = clampY(spots[s][1]);
    tip.dataset.side = s; tip.style.left = x / ui.k + 'px'; tip.style.top = y / ui.k + 'px';
    tip.style.setProperty('--ax', Math.min(w - 24, Math.max(24, cx - x)) / ui.k + 'px'); tip.style.setProperty('--ay', Math.min(h - 24, Math.max(24, cy - y)) / ui.k + 'px');
  }

  function tick() {
    if (!STORE.setting('guide') || TITLE.on || LAYER.top() || !isLive() || !game.human.alive) { hide(); return; }
    const h = game.human;
    if (cur && cur.done && cur.done(h)) { learn(cur.id); cur = null; }
    const s = STEPS.find(x => !seen(x.id) && (cur === x ? x.done || x.when(h) : x.when(h)));
    if (!s) { hide(); return; }
    const r = s.at(h);
    if (!r || !r.width) { hide(); return; }
    if (!el) build();
    if (s !== cur) { cur = s; SFX.play('guide'); el.className = ''; void el.offsetWidth; el.className = 'show'; }
    const drag = s.drag && s.drag(h), dragging = !!(ui.drag && ui.drag.moved) || !!(ui.itemDrag && ui.itemDrag.ghost);
    const text = s.text(h), ok = !s.done || s.ok, side = typeof s.side === 'function' ? s.side(h) : s.side;
    // 位置、文字都没变就不碰页面
    const k = [s.id, text, dragging, side, ui.k, innerWidth, innerHeight, r.left, r.top, r.width, r.height].join();
    if (k === key) return;
    key = k;
    el.classList.toggle('dim', !!s.dim); el.classList.toggle('fade', dragging);
    el.querySelector('h4 b').textContent = s.title; el.querySelector('p').textContent = text;
    el.querySelector('.gd-ok').style.display = ok ? '' : 'none';
    const ring = el.querySelector('.gd-ring'), pad = 5;
    ring.style.cssText = `left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px`;
    // 拖动示意：起点 → 终点。起点是棋子或页面上的框，终点是格子或棋子
    const dot = el.querySelector('.gd-dot'), gl = el.querySelector('.gd-goal'), on = !!(drag && drag[0] && drag[1]);
    dot.style.display = gl.style.display = on ? '' : 'none';
    if (on) {
      const mid = b => [b.left + b.width / 2, b.top + b.height / 2], [ax, ay] = mid(drag[0].pos ? tokenBox(drag[0]) : drag[0]);
      const toUnit = !!drag[1].pos, [bx, by] = posToScreen(toUnit ? drag[1].pos : drag[1]), up = toUnit ? tokenR() : 0;
      dot.style.cssText = `left:${ax}px;top:${ay}px;--dx:${bx - ax}px;--dy:${by - up - ay}px`;
      const gw = S.U * .98; gl.style.cssText = `left:${bx - gw / 2}px;top:${by - gw * TILT / 2}px;width:${gw}px;height:${gw * TILT}px`;
    }
    place(r, side, s.edge);
  }

  return {
    tick, finish, next,
    holding: () => !!cur && !cur.free,
    restart() { STORE.setting('guideSeen', []); STORE.setting('guide', true); hide(); },
    get step() { return cur && cur.id; },
  };
})();

// 第一次来：问一句要不要带。选完再挑偏好阵营
function showFirstTime(onGo, onBack) {
  const back = () => { closeModal(); onBack(); };
  openModal({ title: '第一次来？', cls: 'first', onEsc: back, body: `<div class="ft">
      <button class="btn-primary" id="ft-guide"><em>带我玩一局</em></button><p>边打边教，讲的时候倒计时会停下来等你。</p>
      <button class="btn-metal" id="ft-rules"><span>先看规则</span></button><p>图文讲一遍完整规则，看完再带你玩。</p>
      <button class="btn-metal" id="ft-go"><span>直接开始</span></button><p>自走棋老手选这个。</p></div>`,
    foot: '<button class="btn-ghost" id="ft-back">返回主界面</button>' });
  const go = guide => { STORE.setting('seenRules', true); if (guide) GUIDE.restart(); else STORE.setting('guide', false); closeModal(); onGo(); };
  $('#ft-guide').onclick = () => go(true);
  $('#ft-go').onclick = () => go(false);
  $('#ft-rules').onclick = () => { closeModal(); RULES.open(() => go(true)); };
  $('#ft-back').onclick = back;
  $('#ft-guide').focus();
}
