'use strict';
/* =========================================================
 * ui.js —— DOM 面板（顶栏、商店、羁绊、装备、玩家列表）、提示框、弹窗、鼠标键盘操作
 * 画布部分在 scene.js
 * ========================================================= */

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const TIER_NAME = { B: '凡品', A: '珍品', S: '传说' };
let game;
const ui = { drag: null, itemDrag: null, toastTimer: 0, lastShopKey: '' };

// ---------------- 小工具 ----------------
function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = iconSVG(el.dataset.icon); });
}
function tgHTML(id, withName = true) {
  const t = TRAITS[id];
  return `<span class="tg ${t.type}" style="--c:${t.type === 'faction' ? t.color : '#cfc6d8'}">${iconSVG(id)}${withName ? t.name : ''}</span>`;
}
function itemGemHTML(id, cls = '') {
  const it = ITEMS[id];
  if (it.comp) return `<span class="gem ${cls}" style="--ic:${it.color};--ic2:${it.color}">${iconSVG(id)}</span>`;
  return `<span class="gem full ${cls}" style="--ic:${it.color};--ic2:${it.color2}">${iconSVG(it.parts[0], 'p1')}${iconSVG(it.parts[1], 'p2')}</span>`;
}
// 一张牌的框：插画 + 名字缎带 + 羁绊（extra 放在框内最下面）
function cardFrameHTML(c, extra = '') {
  return `<div class="card-frame"><div class="card-art" style="background-image:url(${cardArtURL(c, 360, 200)})"></div>
    <div class="card-ribbon"><span class="card-name">${c.name}</span></div>
    <div class="card-traits">${[c.faction, ...c.classes].map(id => tgHTML(id)).join('')}</div>${extra}</div>`;
}
function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
function starsText(card, star) { return card.monster ? '' : card.tier === 'S' ? '♛' : '★'.repeat(star); }

// ---------------- 提示框 ----------------
function cardTipHTML(card, star = 1, extra = '') {
  const sm = STAR_MULT[star - 1], sk = SKILLS[card.skill];
  const stat = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;
  return `<div class="tip-card tier-${card.tier}" style="--fc:${cardColor(card)}">
    <div class="tip-art" style="background-image:url(${cardArtURL(card, 520, 260)})">
      <div class="tip-title"><b>${card.name}</b><span class="stars">${starsText(card, star)}</span></div>
      <div class="tip-sub">${TIER_NAME[card.tier]} · ${card.cost} 金${CONFIG.maxStar[card.tier] < 3 ? ` · 最高 ${CONFIG.maxStar[card.tier]} 星` : ''}</div>
    </div>
    <div class="tip-sec tip-traits">${[card.faction, ...card.classes].map(id => tgHTML(id)).join('')}</div>
    <div class="tip-sec tip-stats">
      ${stat('生命', fmt(card.hp * sm))}${stat('攻击', fmt(card.atk * sm))}${stat('攻速', card.as)}
      ${stat('射程', card.range)}${stat('护甲', card.armor)}${stat('魔抗', card.mr)}</div>
    <div class="tip-sec tip-skill ${sk.sig ? 'sig' : ''}"><b>${sk.name}</b>${sk.sig ? '<em>专属</em>' : ''}<span>法力 ${card.mana}</span><p>${sk.desc(skillValue(card, star))}</p></div>
    ${extra ? `<div class="tip-sec tip-extra">${extra}</div>` : ''}</div>`;
}
function traitTipHTML(t, count = 0, lvl = -1) {
  const who = t.scope === 'team' ? '作用于全体友军' : `作用于${t.name}成员`;
  return `<div class="tip-sec tip-trait"><h4 style="--c:${t.type === 'faction' ? t.color : '#cfc6d8'}">${iconSVG(t.id)}${t.name}</h4>
    <div class="sub">${t.type === 'faction' ? '阵营' : '职业'} · 场上 ${count} 个 · ${who}<br>同名棋子只算一次</div>
    ${t.levels.map((n, i) => `<div class="lv ${i <= lvl ? 'on' : ''}"><span>${n}</span>${describeBuff(t.buffs[i])}</div>`).join('')}
    <div class="sp ${lvl >= 1 ? 'on' : ''}"><b>${t.special.name}</b><span>${lvl >= 1 ? (lvl === 2 ? '已强化' : '已解锁') : `${t.levels[1]} 个解锁，${t.levels[2]} 个强化`}</span><p>${specialDesc(t, Math.max(0, lvl))}</p></div></div>`;
}
function itemTipHTML(id, extra = '') {
  const it = ITEMS[id];
  let body = `<div class="stat">${describeBuff(it.buffs)}</div>`;
  if (it.comp) {
    body += `<div class="sub">基础部件。拖到已带部件的棋子上，会自动合成：</div><div class="recipes">` +
      COMPONENTS.map(c => { const r = ITEMS[combineItems(it.id, c.id)]; return `<span>${itemGemHTML(c.id, 'xs')}<em>+ ${c.name}</em><b>${r.name}</b></span>`; }).join('') + '</div>';
  } else {
    body = `<div class="sub">${ITEMS[it.parts[0]].name} + ${ITEMS[it.parts[1]].name}</div>` + body +
      `<div class="sub">合成额外效果：<b>${describeBuff(it.extra)}</b></div>`;
  }
  return `<div class="tip-sec tip-item"><h4>${itemGemHTML(id)}${it.name}</h4>${body}</div>${extra ? `<div class="tip-sec tip-extra">${extra}</div>` : ''}`;
}
function monsterTipHTML(u) {
  const c = u.card;
  return `<div class="tip-card" style="--fc:${c.color}"><div class="tip-art" style="background-image:url(${cardArtURL(c, 520, 260)})">
    <div class="tip-title"><b>${c.name}</b></div><div class="tip-sub">${c.summon ? '召唤物 · 存活不计入扣血' : '野怪 · 不计羁绊，不放技能'}</div></div>
    <div class="tip-sec tip-stats"><div><span>生命</span><b>${fmt(u.hp)}</b></div><div><span>攻击</span><b>${fmt(u.atk)}</b></div><div><span>射程</span><b>${c.range}</b></div></div></div>`;
}
function itemsLine(items) { return items.length ? '装备：' + items.map(id => ITEMS[id].name).join('、') : ''; }

function showTip(html, e) { const t = $('#tooltip'); t.innerHTML = html; t.classList.remove('hidden'); moveTip(e); }
function moveTip(e) {
  const t = $('#tooltip');
  let x = e.clientX + 18, y = e.clientY + 18;
  const w = t.offsetWidth, h = t.offsetHeight;
  if (x + w > innerWidth - 8) x = e.clientX - w - 18;
  if (y + h > innerHeight - 8) y = Math.max(8, innerHeight - h - 8);
  t.style.left = Math.max(8, x) + 'px'; t.style.top = Math.max(8, y) + 'px';
}
function hideTip() { $('#tooltip').classList.add('hidden'); }
function bindTip(el, htmlFn) {
  el.addEventListener('mouseenter', e => { if (!ui.itemDrag && !ui.drag) showTip(htmlFn(), e); });
  el.addEventListener('mousemove', moveTip);
  el.addEventListener('mouseleave', hideTip);
}
function toast(msg, kind = '') {
  const t = $('#toast');
  t.innerHTML = msg; t.className = kind;
  void t.offsetWidth; t.classList.add('show');
  clearTimeout(ui.toastTimer); ui.toastTimer = setTimeout(() => t.className = 'hidden', 1800);
}

// ---------------- DOM 面板 ----------------
function renderUI() {
  const h = game.human;
  if (!h) return;
  $('#t-round').textContent = game.round;
  $('#t-hp').textContent = Math.max(0, h.hp);
  $('.hp-crystal').classList.toggle('low', h.hp <= 30);
  $('#t-gold').textContent = h.gold;
  const it = game.interest(h);
  $('#t-interest').innerHTML = Array.from({ length: CONFIG.maxInterest }, (_, i) => `<i class="${i < it ? 'on' : ''}">${iconSVG('cherry')}</i>`).join('') + `<small>利息 +${it}</small>`;
  $('#t-level').textContent = h.level;
  const max = h.level >= CONFIG.maxLevel;
  $('#t-xp').textContent = max ? '已满级' : `经验 ${h.xp}/${h.xpNeeded()}`;
  const C = 2 * Math.PI * 44;
  $('#xp-ring').style.strokeDasharray = `${C * (max ? 1 : h.xp / h.xpNeeded())} ${C}`;
  const st = $('#t-streak');
  st.textContent = h.streak > 1 ? `${h.streak} 连胜` : h.streak < -1 ? `${-h.streak} 连败` : '';
  st.className = 'streak' + (h.streak > 1 ? ' win' : h.streak < -1 ? ' lose' : '');
  $('#btn-xp').disabled = h.gold < CONFIG.xpCost || max;
  $('#btn-refresh').disabled = h.gold < h.refreshCost();
  $('#refresh-price').textContent = h.refreshCost();
  $('#btn-refresh').classList.toggle('focused', !!h.focus);
  const fs = $('#sel-focus');
  if (fs.value !== (h.focus || '')) fs.value = h.focus || '';
  const lock = $('#btn-lock');
  lock.classList.toggle('on', h.shopLocked);
  lock.firstElementChild.innerHTML = iconSVG(h.shopLocked ? 'lock' : 'unlock');
  $('#btn-ready em').textContent = game.phase === 'battle' ? (game.intro > 0 ? '跳过动画' : '跳过战斗') : '开始战斗';
  $('#btn-ready').disabled = game.phase === 'carousel';
  $('#btn-speed').textContent = `×${game.speed}`;
  $('#btn-sound').firstElementChild.innerHTML = iconSVG(SFX.muted ? 'mute' : 'sound');
  $('#btn-stats').disabled = !game.lastStats;
  const nx = $('#t-next');
  nx.textContent = game.phase === 'carousel' ? '选秀回合' : game.pve ? '野怪回合' : isPveRound(game.round + 1) ? '下回合 · 野怪' : isCarouselRound(game.round + 1) ? '下回合 · 选秀' : '';
  nx.className = 'next-tag' + (game.pve || game.phase === 'carousel' ? ' now' : '');
  $('#mains').innerHTML = h.mains.map(id => tgHTML(id)).join('');
  renderShop(); renderTraits(); renderItems(); renderPlayers(); renderLog();
  if (game.phase === 'prep' && h.alive) STORE.saveRun(game.serialize());   // 准备阶段的每一步都存，关掉网页能接着打
}

function renderShop() {
  const h = game.human, box = $('#shop');
  const key = h.shop.map(c => c ? c.id : '-').join() + '|' + h.gold + '|' + h.units.map(u => u.card.id + u.star).join() + h.mains.join();
  if (key === ui.lastShopKey) return;   // 没变就不重建，避免悬停闪烁
  ui.lastShopKey = key;
  box.innerHTML = '';
  h.shop.forEach((c, i) => {
    const el = document.createElement('div');
    if (!c) { el.className = 'card empty'; el.innerHTML = '<span>已购买</span>'; box.appendChild(el); return; }
    const owned = h.units.filter(u => u.card.id === c.id).length;
    const canStar = h.wouldMerge(c);
    el.className = `card tier-${c.tier}` + (h.gold < c.cost ? ' poor' : '') + (canStar ? ' canstar' : '');
    el.style.setProperty('--fc', cardColor(c));
    el.style.setProperty('--i', i);
    el.innerHTML = `${cardFrameHTML(c)}
      <span class="card-cost">${c.cost}</span>
      ${canStar ? '<span class="card-up">可升星</span>' : owned ? `<span class="card-owned">已有 ${owned}</span>` : ''}
      ${h.mains.includes(c.faction) ? '<span class="card-pref" title="偏好阵营">偏好</span>' : ''}`;
    el.onclick = () => {
      const r = h.buy(i, game.pool);
      if (r === 'gold') { toast('金币不够', 'bad'); SFX.play('error'); }
      else if (r === 'bench') { toast('备战席满了', 'bad'); SFX.play('error'); }
      else if (r === 'soldout') { toast('这张牌已经被买光了', 'bad'); SFX.play('error'); }
      else if (r.startsWith('star')) { celebrateStar(c, +r.slice(4)); }
      else SFX.play('buy');
      hideTip(); renderUI();
    };
    bindTip(el, () => cardTipHTML(c, 1, `卡池剩余 ${game.pool.remaining[c.id]} 份` + (owned ? `，你已有 ${owned} 张` : '')));
    box.appendChild(el);
  });
}

function renderTraits() {
  const list = game.human.traits();
  const box = $('#traits');
  if (!list.length) { box.innerHTML = '<div class="empty-hint">场上还没有棋子</div>'; return; }
  box.innerHTML = '';
  for (const t of list) {
    const el = document.createElement('div');
    el.className = `tr ${t.lvl < 0 ? 'off' : 'l' + t.lvl}`;
    el.style.setProperty('--c', t.trait.type === 'faction' ? t.trait.color : '#cfc6d8');
    const maxN = t.trait.levels[t.trait.levels.length - 1];
    const pips = Array.from({ length: maxN }, (_, i) => `<i class="${i < t.count ? 'on' : ''}${t.trait.levels.includes(i + 1) ? ' mark' : ''}"></i>`).join('');
    const next = t.trait.levels.find(n => n > t.count);
    if (t.lvl >= 1) el.classList.add('sp');
    el.innerHTML = `<div class="tr-badge">${iconSVG(t.trait.id)}</div>
      <div class="tr-info"><div class="tr-name"><b>${t.trait.name}</b><span>${t.count}${next ? ' / ' + next : ''}</span></div><div class="pips">${pips}</div></div>`;
    bindTip(el, () => traitTipHTML(t.trait, t.count, t.lvl));
    box.appendChild(el);
  }
}

function renderItems() {
  const h = game.human, box = $('#items');
  if (!h.items.length) { box.innerHTML = '<div class="empty-hint">打赢野怪会掉装备部件</div>'; return; }
  box.innerHTML = '';
  h.items.forEach((id, k) => {
    const wrap = document.createElement('div');
    wrap.innerHTML = itemGemHTML(id, 'big');
    const el = wrap.firstElementChild;
    el.onmousedown = e => {
      if (e.button !== 0) return;
      e.preventDefault(); hideTip();
      ui.itemDrag = { k, id, ghost: null };
      SFX.play('pick');
    };
    bindTip(el, () => itemTipHTML(id, `拖到棋子上穿戴。每个棋子最多 ${CONFIG.itemSlots} 件，穿上不能取下，卖掉棋子会退回。`));
    box.appendChild(el);
  });
}

const AV_COLORS = ['#46d6c8', '#7cc8ff', '#ff6a3d', '#a97bff', '#eda35a', '#3f9dff', '#ff7ad6', '#b9c6d2'];
function renderPlayers() {
  const vs = game.phase === 'battle' && game.humanMatch && !game.humanMatch.pve ? game.humanMatch.b : null;
  const me = STORE.profile();
  const list = game.players.slice().sort((a, b) => (b.alive - a.alive) || (b.hp - a.hp) || (a.rank - b.rank));
  $('#players').innerHTML = list.map(p => {
    const initial = p.isHuman ? '你' : p.name.replace('AI·', '').slice(0, 1);
    const cls = [p.isHuman && 'me', p === vs && 'vs', !p.alive && 'dead', p.alive && p.hp <= 30 && 'low'].filter(Boolean).join(' ');
    return `<div class="pl ${cls}" data-id="${p.id}" style="--c:${AV_COLORS[p.id]}">
      <div class="av ${p.isHuman ? 'frame-' + me.frame[1] : ''}"><span>${initial}</span></div>
      <div class="pl-main"><div class="pl-top"><span class="nm">${p.name}</span><span class="hp">${p.alive ? p.hp : '第' + p.rank}</span></div>
      <div class="bar"><i style="width:${Math.max(0, p.hp)}%"></i></div>
      <div class="meta"><span>${p.level} 级</span>${p.mains.map(id => `<i style="background:${TRAITS[id].color}"></i>`).join('')}${p.isHuman ? `<span class="ti">${me.title}</span>` : p.items.length ? `<span>装备 ${p.items.length}</span>` : ''}</div></div>
    </div>`;
  }).join('');
  $$('#players .pl').forEach(el => bindTip(el, () => playerTipHTML(game.players[+el.dataset.id])));
}
function playerTipHTML(p) {
  const board = p.alive ? p.boardUnits() : (p.lastBoard || []);
  const tr = p.alive ? p.traits().filter(t => t.lvl >= 0).map(t => `${t.trait.name}${t.count}`).join(' · ') : '';
  return `<div class="tip-sec tip-player"><h4>${p.name}</h4><div class="sub">等级 ${p.level} · 生命 ${Math.max(0, p.hp)} · ${p.streak > 1 ? p.streak + ' 连胜' : p.streak < -1 ? -p.streak + ' 连败' : '无连胜'}</div>
    ${tr ? `<div class="sub">羁绊：${tr}</div>` : ''}
    <div class="mini-board">${board.map(u => `<span class="mini tier-${u.card.tier}" style="background-image:url(${cardArtURL(u.card, 120, 120)})"><em>${starsText(u.card, u.star)}</em></span>`).join('') || '<span class="sub">场上没有棋子</span>'}</div></div>`;
}

function renderLog() {
  $('#log').innerHTML = game.logs.slice(0, 16).map(l => {
    const m = l.match(/^\[(\d+)\] (.*)$/);
    return m ? `<p><span>${m[1]}</span>${m[2]}</p>` : `<p>${l}</p>`;
  }).join('');
}

// ---------------- 战斗模式 ----------------
// 你的战斗开始后：两侧面板和商店收起，镜头推近棋盘，顶部出现对阵条；打完再收回
function updateBattleMode(dt) {
  const m = game.phase === 'battle' ? game.humanMatch : null, on = !!m;
  S.camTarget = on ? 1 : 0;
  if (document.body.classList.contains('battle-mode') !== on) {
    document.body.classList.toggle('battle-mode', on);
    hideTip(); S.hoverUnit = null;
    if (on) {
      ui.bhLag = [1, 1];
      $$('#battle-hud .bh-side').forEach((el, side) => {
        const p = side ? m.b : m.a;
        el.style.setProperty('--c', p.isMonster ? '#e0503f' : AV_COLORS[p.id]);
        el.querySelector('.bh-av').textContent = p.isHuman ? '你' : p.isMonster ? '怪' : p.name.replace('AI·', '').slice(0, 1);
        el.querySelector('.bh-name').textContent = side && m.ghost ? p.name + '（镜像）' : p.name;
      });
    }
  }
  if (!on) return;
  const b = m.battle;
  $$('#battle-hud .bh-side').forEach((el, side) => {
    const us = b.units.filter(u => u.side === side);
    const hp = us.reduce((s, u) => s + Math.max(0, u.hp), 0), max = us.reduce((s, u) => s + u.maxHp, 0) || 1;
    const k = hp / max;
    // 残影：掉血后白色的一截慢慢跟上
    ui.bhLag[side] = Math.max(k, ui.bhLag[side] - (dt || 0) * .45);
    el.querySelector('.bh-bar i').style.width = k * 100 + '%';
    el.querySelector('.bh-bar em').style.width = ui.bhLag[side] * 100 + '%';
    const real = us.filter(u => !u.summoned);
    const cnt = `存活 ${real.filter(u => !u.dead).length}/${real.length}`, c = el.querySelector('.bh-cnt');
    if (c.textContent !== cnt) c.textContent = cnt;
  });
  const t = game.intro > 0 ? '准备' : b.over ? '结束' : Math.max(0, Math.ceil(CONFIG.battleTimeLimit - b.time)) + ' 秒';
  const tm = $('#battle-hud .bh-time');
  if (tm.textContent !== t) tm.textContent = t;
}

function updateHud() {
  let t = '', fill = 0, battle = false;
  if (game.phase === 'prep') {
    t = `${game.pve ? '野怪回合 · ' : ''}准备阶段 · ${Math.max(0, Math.ceil(game.timer))} 秒`;
    fill = game.timer / CONFIG.prepTime;
  } else if (game.phase === 'carousel') {
    const c = game.carousel;
    t = '选秀 · ' + (c && c.humanTurn ? `轮到你挑 · ${Math.ceil(c.timer)} 秒` : c && c.done ? '挑选完毕' : '其他玩家正在挑');
    fill = c && c.humanTurn ? c.timer / CAROUSEL_PICK_TIME : 1;
  } else if (game.phase === 'battle' && game.humanMatch) {
    const m = game.humanMatch;
    t = game.intro > 0 ? `对局开始 · ${m.b.name}` : `正在对战 ${m.b.name}${m.ghost ? '（镜像）' : ''}`;
    fill = Math.min(1, m.battle.time / CONFIG.battleTimeLimit);
    battle = true;
  } else if (game.phase === 'over') t = '本局结束';
  else t = '选择偏好阵营';
  const el = $('#phase');
  if (el.textContent !== t) el.textContent = t;
  $('#phase-fill').style.width = `${Math.max(0, fill) * 100}%`;
  $('.phase-bar').classList.toggle('battle', battle);
  $('.phase-bar').classList.toggle('urgent', game.phase === 'prep' && game.timer < 8);
  const rl = game.phase === 'battle' ? (game.intro > 0 ? '跳过动画' : '跳过战斗') : '开始战斗';
  const re = $('#btn-ready em');
  if (re.textContent !== rl) re.textContent = rl;
}

// ---------------- 操作 ----------------
// 升星：3 星有专门的庆祝（金色粒子从棋子身上炸开）
function celebrateStar(card, star) {
  game.log(`${card.name} 升到 ${star} 星`);
  if (star === 3) game.star3.add(card.id);
  if (star < 3) { toast(`${card.name} 升到 <b>${star} 星</b>`, 'good'); SFX.play('star'); return; }
  toast(`★★★ <b>${card.name}</b> 升到 3 星！`, 'good big');
  SFX.play('star3');
  const u = game.human.units.find(x => x.card.id === card.id && x.star === 3);
  if (u) {
    const [x, y] = posToScreen(u.pos), cy = y - tokenR(u.pos.type === 'bench') * 1.1;
    burst(x, cy, '#ffd36a', 40, { speed: 220, life: 1, size: 4 });
    burst(x, cy, '#fff3cf', 20, { speed: 140, life: .8, size: 4, kind: 'shard', grav: 260, up: 160 });
    S.shake = Math.max(S.shake, 4);
  }
}

function sellUnit(u) {
  const h = game.human;
  if (!u || !h.units.includes(u)) return;
  if (u.pos.type === 'board' && game.phase !== 'prep') { toast('战斗中不能卖场上的棋子', 'bad'); return; }
  const v = h.sell(u, game.pool);
  toast(`卖掉 ${u.card.name}，<b>+${v}</b> 金`);
  SFX.play('sell');
  S.hoverUnit = null; hideTip(); renderUI();
}
function doRefresh() {
  if (game.phase === 'setup' || game.phase === 'over' || game.phase === 'carousel') return;
  if (game.human.refresh(game.pool)) {
    SFX.play('refresh'); renderUI();
    const shop = $('#shop'); shop.classList.remove('roll'); void shop.offsetWidth; shop.classList.add('roll');
  } else { toast('金币不够', 'bad'); SFX.play('error'); }
}
function doBuyXp() {
  if (game.phase === 'setup' || game.phase === 'over') return;
  const lv = game.human.level;
  if (game.human.buyXp()) {
    if (game.human.level > lv) { toast(`升到 <b>${game.human.level} 级</b>，可多上 1 人`, 'good'); SFX.play('levelup'); }
    else SFX.play('xp');
    renderUI();
  } else { toast(game.human.level >= CONFIG.maxLevel ? '已经满级' : '金币不够', 'bad'); SFX.play('error'); }
}
function doReady() {
  if (game.phase === 'prep') game.startBattles();
  else if (game.phase === 'battle' && game.intro > 0) game.intro = 0;
  else if (game.phase === 'battle') game.skipBattle();
  renderUI();
}

// 画布上的棋子命中：按圆形肖像判断
function humanTokenAt(mx, my) {
  const h = game.human;
  if (!h || !h.alive || game.phase === 'setup' || game.phase === 'over') return null;
  const lockBoard = game.phase !== 'prep';
  let best = null, bd = Infinity;
  for (const u of h.units) {
    if (u.pos.type === 'board' && lockBoard) continue;
    const small = u.pos.type === 'bench', r = tokenR(small);
    const [x, y] = posToScreen(u.pos), cy = y - r * 1.08;
    const d = Math.min(Math.hypot(mx - x, my - cy), Math.hypot(mx - x, (my - y) * 1.6));
    if (d < r * 1.15 && d < bd) { bd = d; best = u; }
  }
  return best;
}
function battleUnitAt(mx, my) {
  const b = game.phase === 'battle' && game.humanMatch && game.intro <= 0 ? game.humanMatch.battle : null;
  if (!b) return null;
  const r = tokenR();
  return b.units.find(u => { if (u.dead) return false; const [x, y] = w2s(u.x, u.y); return Math.hypot(mx - x, my - (y - r * 1.08)) < r; }) || null;
}
function canDropOn(cell) {
  return cell && cell.type !== 'enemy' && !(cell.type === 'board' && game.phase !== 'prep');
}

// 拖装备
function itemDragMove(e) {
  const d = ui.itemDrag;
  if (!d.ghost) {
    const w = document.createElement('div');
    w.innerHTML = itemGemHTML(d.id, 'big ghost');
    d.ghost = w.firstElementChild;
    document.body.appendChild(d.ghost);
  }
  d.ghost.style.left = e.clientX - 20 + 'px'; d.ghost.style.top = e.clientY - 20 + 'px';
  S.itemTarget = e.target === S.cv ? humanTokenAt(e.clientX, e.clientY) : null;
}
function itemDragEnd() {
  const d = ui.itemDrag; ui.itemDrag = null;
  if (d.ghost) d.ghost.remove();
  const u = S.itemTarget; S.itemTarget = null;
  if (!u) return;
  const r = game.human.equip(d.k, u);
  if (!r.ok) { toast(`${u.card.name} 已经带满 ${CONFIG.itemSlots} 件装备`, 'bad'); SFX.play('error'); }
  else if (r.made) {
    toast(`合成了【${ITEMS[r.made].name}】`, 'good'); game.log(`${u.card.name} 合成了 ${ITEMS[r.made].name}`); SFX.play('forge');
    const [x, y] = posToScreen(u.pos); burst(x, y - tokenR() * 1.1, ITEMS[r.made].color, 26, { speed: 140, life: .7, size: 3.5 });
  } else SFX.play('equip');
  renderUI();
}

function bindInput() {
  const cv = S.cv;
  cv.addEventListener('mousedown', e => {
    if (e.button !== 0) return;
    const u = humanTokenAt(e.clientX, e.clientY);
    if (!u) return;
    const [fx, fy] = posToScreen(u.pos);
    ui.drag = { unit: u, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, offX: fx - e.clientX, offY: fy - e.clientY, moved: false };
    hideTip();
  });
  window.addEventListener('mousemove', e => {
    if (ui.itemDrag) { itemDragMove(e); return; }
    if (ui.drag) {
      const d = ui.drag;
      d.x = e.clientX; d.y = e.clientY;
      if (!d.moved && Math.hypot(d.x - d.sx, d.y - d.sy) > 4) { d.moved = true; SFX.play('pick'); }
      const over = document.elementFromPoint(e.clientX, e.clientY);
      const onDock = !!(over && over.closest('#dock'));
      $('#dock').classList.toggle('dragging', d.moved);
      $('#dock').classList.toggle('drop', onDock);
      $('#sell-value').textContent = `+${game.human.sellValue(d.unit)} 金`;
      const cell = onDock ? null : cellAt(d.x + d.offX, d.y + d.offY);
      S.dropCell = d.moved && canDropOn(cell) ? cell : null;
      S.cv.style.cursor = 'grabbing';
      return;
    }
    if (e.target !== S.cv) { if (S.hoverUnit) { S.hoverUnit = null; hideTip(); } return; }
    const u = humanTokenAt(e.clientX, e.clientY);
    const bu = !u && battleUnitAt(e.clientX, e.clientY);
    S.hoverUnit = u || bu || null;
    S.cv.style.cursor = u ? 'grab' : 'default';
    if (u) showTip(cardTipHTML(u.card, u.star, [itemsLine(u.items), `卖掉可得 ${game.human.sellValue(u)} 金` + (u.items.length ? '，装备回到装备栏' : '')].filter(Boolean).join('<br>')), e);
    else if (bu && bu.card.monster) showTip(monsterTipHTML(bu), e);
    else if (bu) showTip(cardTipHTML(bu.card, bu.star, [`${bu.side ? '敌方' : '己方'} · 生命 ${fmt(bu.hp)}/${fmt(bu.maxHp)} · 已造成 ${fmt(bu.dmgDealt)} 伤害`, itemsLine(bu.items)].filter(Boolean).join('<br>')), e);
    else hideTip();
  });
  window.addEventListener('mouseup', e => {
    if (ui.itemDrag) { itemDragEnd(e); return; }
    const d = ui.drag; ui.drag = null;
    $('#dock').classList.remove('dragging', 'drop');
    S.cv.style.cursor = 'default';
    const cell = S.dropCell; S.dropCell = null;
    if (!d || !d.moved) return;
    const over = document.elementFromPoint(e.clientX, e.clientY);
    if (over && over.closest('#dock')) { sellUnit(d.unit); return; }
    if (!cell) {
      const c = cellAt(d.x + d.offX, d.y + d.offY);
      if (c && c.type === 'board' && game.phase !== 'prep') toast('战斗中不能调整场上的棋子', 'bad');
      return;
    }
    const r = game.human.moveUnit(d.unit, cell);
    if (r === 'cap') { toast(`场上最多 ${game.human.boardCap()} 人，升级才能多上`, 'bad'); SFX.play('error'); }
    else if (r) SFX.play('drop');
    renderUI();
  });
  cv.addEventListener('contextmenu', e => {
    e.preventDefault();
    sellUnit(humanTokenAt(e.clientX, e.clientY));
  });
  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'SELECT') return;
    if (e.key.toLowerCase() === 'm' && !document.getElementById('rules')) { toggleSound(); return; }
    if (e.target.tagName === 'INPUT' || !$('#modal').classList.contains('hidden') || !game.human || game.phase === 'setup' || game.phase === 'over') return;
    const k = e.key.toLowerCase();
    if (k === 'd') doRefresh();
    else if (k === 'f') doBuyXp();
    else if (k === 'e') { if (S.hoverUnit && game.human.units.includes(S.hoverUnit)) sellUnit(S.hoverUnit); }
    else if (k === ' ') { e.preventDefault(); doReady(); }
  });
  $('#btn-refresh').onclick = doRefresh;
  $('#btn-xp').onclick = doBuyXp;
  $('#btn-lock').onclick = () => {
    game.human.shopLocked = !game.human.shopLocked;
    toast(game.human.shopLocked ? '商店已锁定，下回合保留这些牌' : '商店已解锁');
    renderUI();
  };
  $('#btn-ready').onclick = doReady;
  $('#btn-speed').onclick = () => { game.speed = game.speed === 1 ? 2 : game.speed === 2 ? 4 : 1; STORE.setting('speed', game.speed); renderUI(); };
  $('#btn-profile').onclick = () => PROFILE.open();
  $('#btn-sound').onclick = toggleSound;
  $('#btn-pool').onclick = showPoolModal;
  $('#btn-stats').onclick = () => game.lastStats && showStatsModal(game.lastStats);
  const fs = $('#sel-focus');
  fs.innerHTML = '<option value="">不定向</option>' +
    `<optgroup label="阵营">${FACTIONS.map(f => `<option value="${f.id}">${f.name}</option>`).join('')}</optgroup>` +
    `<optgroup label="职业">${CLASSES.map(c => `<option value="${c.id}">${c.name}</option>`).join('')}</optgroup>`;
  fs.onchange = () => {
    game.human.focus = fs.value || null;
    if (game.human.focus) toast(`刷新只出【${TRAITS[game.human.focus].name}】的牌，每次多花 ${CONFIG.focusExtraCost} 金；你手里的 B 卡更容易刷到`);
    fs.blur(); renderUI();
  };
  // 按钮统一的点击音（商店卡牌有自己的音）
  document.addEventListener('click', e => { if (e.target.closest('button') && !e.target.closest('#btn-sound')) SFX.play('click'); }, true);
}
function toggleSound() { SFX.setMuted(!SFX.muted); toast(SFX.muted ? '音效已关闭' : '音效已打开'); renderUI(); }

// ---------------- 弹窗 ----------------
function openModal(html, cls = '') { const b = $('#modal-box'); b.className = cls; b.innerHTML = html; $('#modal').classList.remove('hidden'); hideTip(); }
function closeModal() { $('#modal').classList.add('hidden'); hideTip(); }

function showStartModal(onStart) {
  const pool = game.pool, sel = [], need = CONFIG.mainFactionCount;
  openModal(`
    <div class="modal-head"><h2>选择偏好阵营</h2>
      <p>挑 ${need} 个。之后商店里约 ${CONFIG.mainFactionChance * 100}% 的牌会从这两个阵营里出。偏好只影响商店，不加属性。</p>
      <button id="pf-chip" class="pf-chip"></button></div>
    <div class="pool-line"><span class="lbl">本局卡池</span>
      ${['B', 'A', 'S'].map(t => `<span class="tier-chip tier-${t}"><b>${pool.counts[t]}</b> 种${TIER_NAME[t]}<small>每种 ${CONFIG.copies[t]} 份</small></span>`).join('')}
    </div>
    <div class="faction-grid">${FACTIONS.map(f => {
      const n = pool.factionCount(f.id);
      return `<button class="fcard" data-id="${f.id}" style="--c:${f.color}">
        <div class="fcard-art" style="background-image:url(${factionArtURL(f.id, 240, 150)})"><b>${f.name}</b></div>
        <div class="fcard-body"><div class="scope">${f.scope === 'team' ? '加成全队' : '加成本阵营'} · 本局 B${n.B} A${n.A}${n.S ? ' S' + n.S : ''}</div>
          ${f.levels.map((lv, i) => `<div class="lv"><span>${lv}</span>${describeBuff(f.buffs[i])}</div>`).join('')}
          <div class="sp"><b>4 ${f.special.name}</b>${specialDesc(f)}</div></div>
        <span class="stamp">已选</span>
      </button>`;
    }).join('')}</div>
    <div class="modal-foot stick"><span id="sel-hint" class="hint">还没选</span>
      <button id="btn-start" class="btn-primary" disabled><em>开始对局</em></button></div>`, 'wide');
  $$('.fcard').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.id, k = sel.indexOf(id);
      if (k >= 0) sel.splice(k, 1);
      else { sel.push(id); if (sel.length > need) sel.shift(); }
      $$('.fcard').forEach(b => b.classList.toggle('sel', sel.includes(b.dataset.id)));
      $('#sel-hint').textContent = sel.length ? `已选：${sel.map(id => TRAITS[id].name).join('、')}` + (sel.length < need ? `，再选 ${need - sel.length} 个` : '') : '还没选';
      $('#btn-start').disabled = sel.length !== need;
    };
  });
  // 右上角：档案小卡片，点开看战绩
  const chip = () => {
    const b = $('#pf-chip'); if (!b) { document.removeEventListener('profile-closed', chip); return; }
    const p = STORE.profile(), t = STORE.totals();
    b.innerHTML = `${avatarHTML(p)}<span><b>${p.name || '你'} <em>Lv.${p.level}</em></b><small>${t.games ? `${t.games} 局 · 前四率 ${Math.round(t.top4 / t.games * 100)}%` : p.title}</small></span>`;
  };
  chip(); $('#pf-chip').onclick = () => PROFILE.open(); document.addEventListener('profile-closed', chip);
  $('#btn-start').onclick = () => { closeModal(); onStart(sel.slice()); };
}

function showPoolModal() {
  const pool = game.pool, h = game.human;
  const tiers = ['S', 'A', 'B'].map(tier => {
    const rows = FACTIONS.map(f => {
      const cards = pool.byTier[tier].filter(c => c.faction === f.id);
      if (!cards.length) return '';
      return `<div class="pool-row" style="--c:${f.color}"><span class="fl">${iconSVG(f.id)}${f.name}</span>${cards.map(c =>
        `<span class="pc ${pool.remaining[c.id] ? '' : 'out'} ${h.owns(c.id) ? 'mine' : ''}" data-id="${c.id}">${c.name}<i>${pool.remaining[c.id]}</i></span>`).join('')}</div>`;
    }).join('');
    return `<div class="pool-tier"><h3 class="tier-${tier}"><span class="t">${tier}</span>${TIER_NAME[tier]}<small>${pool.byTier[tier].length} 种</small></h3>${rows}</div>`;
  }).join('');
  openModal(`<div class="modal-head"><h2>本局卡池</h2><p>数字是剩余份数。绿色是你有的，划掉的已经卖光。</p></div>
    ${tiers}<div class="modal-foot"><button id="btn-close" class="btn-ghost">关闭</button></div>`, 'wide');
  const byId = Object.fromEntries(pool.cards.map(c => [c.id, c]));
  $$('.pc').forEach(ch => bindTip(ch, () => cardTipHTML(byId[ch.dataset.id])));
  $('#btn-close').onclick = closeModal;
}

// 战斗统计：双方每个棋子的输出 / 承伤 / 治疗
function statsTableHTML(st) {
  const maxV = Math.max(1, ...st.units.map(u => Math.max(u.dealt, u.taken, u.healed)));
  const side = (units, title, col) => `<div class="st-side"><h4 style="color:${col}">${title}</h4>${units.sort((a, b) => b.dealt - a.dealt).map(u => `
      <div class="st-row ${u.dead ? 'dead' : ''}">
        <span class="mini tier-${u.card.tier}" style="background-image:url(${cardArtURL(u.card, 120, 120)})"></span>
        <div class="st-bars"><div class="st-name">${u.card.name}<em>${starsText(u.card, u.star)}</em>${u.dead ? '<small>阵亡</small>' : ''}</div>
          <div class="st-bar dealt"><i style="width:${u.dealt / maxV * 100}%"></i><span>${fmt(u.dealt)}</span></div>
          <div class="st-bar taken"><i style="width:${u.taken / maxV * 100}%"></i><span>${fmt(u.taken)}</span></div>
          ${u.healed > 0 ? `<div class="st-bar healed"><i style="width:${u.healed / maxV * 100}%"></i><span>${fmt(u.healed)}</span></div>` : ''}
        </div></div>`).join('')}</div>`;
  return `<div class="st-legend"><span class="dealt">造成伤害</span><span class="taken">承受伤害</span><span class="healed">治疗</span></div>
    <div class="st-grid">${side(st.units.filter(u => u.side === 0), '你的阵容', PAL.ally)}${side(st.units.filter(u => u.side === 1), st.opp, PAL.enemy)}</div>`;
}
function showStatsModal(st) {
  openModal(`<div class="modal-head"><h2>战斗统计</h2><p>第 ${st.round} 回合 · 对手：${st.opp} · ${st.result}</p></div>
    ${statsTableHTML(st)}<div class="modal-foot"><button id="btn-close" class="btn-ghost">关闭</button></div>`, 'wide');
  $('#btn-close').onclick = closeModal;
}

// 打完一局：名次 + 档案经验 + 回顾。res 是 STORE.recordMatch 的返回值
function showGameOver(res) {
  const rec = res.rec, a = res.after, up = a.level > res.before.level;
  $('#toast').className = 'hidden';   // 上一条提示（比如战利品）会盖住名次，先收起
  openModal(`<div class="over">
    <div class="over-rank" style="--sc:${rankColor(rec.rank)}"><small>最终名次</small><b>${rec.rank}</b><em>${rankWord(rec.rank)}</em></div>
    <p class="over-sub">撑了 ${rec.round} 个回合 · 最后 ${rec.level} 级</p>
    <div class="over-xp">${avatarHTML(STORE.profile())}<div><div class="xr"><b>Lv.${a.level}${up ? '<em>升级！</em>' : ''}</b><span>+${rec.xp} 经验 · ${a.xp} / ${a.need}</span></div>
      <div class="pf-bar"><i style="width:${Math.min(100, a.xp / a.need * 100)}%"></i></div>
      ${res.newTitles.length ? `<small>解锁称号：${res.newTitles.join('、')}</small>` : ''}</div></div>
    ${recapHTML(rec)}
    <div class="modal-foot center"><button id="btn-history" class="btn-ghost">对战记录</button><button id="btn-again" class="btn-primary"><em>再来一局</em></button></div></div>`, 'wide');
  $('#btn-again').onclick = () => location.reload();
  $('#btn-history').onclick = () => PROFILE.open('matches');
  SFX.play(rec.rank <= 4 ? 'win' : 'lose');
}

// 上次没打完：接着打，还是重开
function showResumeModal(run, onResume, onNew) {
  const me = run.players[0];
  openModal(`<div class="modal-head"><h2>上一局还没打完</h2><p>停在第 ${run.round} 回合的准备阶段 · 生命 ${me.hp} · ${me.level} 级 · ${me.gold} 金</p></div>
    <div class="final-board">${me.units.filter(u => u[3].type === 'board').map(([id, star]) => { const c = CARD_BY_ID[id]; return c ? `<div class="fb"><span class="mini tier-${c.tier}" style="background-image:url(${cardArtURL(c, 120, 120)})"></span><b>${c.name}</b><em>${starsText(c, star)}</em></div>` : ''; }).join('') || '<p class="sub">场上还没有棋子</p>'}</div>
    <div class="modal-foot center"><button id="btn-new" class="btn-ghost">放弃，重开一局</button><button id="btn-resume" class="btn-primary"><em>接着打</em></button></div>`);
  $('#btn-resume').onclick = () => { closeModal(); onResume(); };
  $('#btn-new').onclick = () => { closeModal(); onNew(); };
}

// ---------------- 选秀 ----------------
// 棋盘上方浮出一排牌；顶上是挑选顺序。轮到你时牌会亮起，点一张拿走（牌进备战席，部件进装备栏）
function renderCarousel() {
  let el = $('#carousel');
  const c = game.carousel;
  if (game.phase !== 'carousel' || !c) { if (el) { el.remove(); hideTip(); } return; }
  if (!el) { el = document.createElement('div'); el.id = 'carousel'; $('#app').appendChild(el); }
  const cur = c.order[c.idx];
  el.className = c.humanTurn ? 'my-turn' : '';
  el.innerHTML = `
    <div class="cr-head"><h2>选 秀</h2><p>${c.done ? '挑选完毕' : c.humanTurn ? '轮到你了：挑一张牌，连同它的装备部件一起拿走' : `${cur ? cur.name : ''} 正在挑选…`}</p>
      <div class="cr-timer"><i id="cr-fill"></i></div></div>
    <div class="cr-order">${c.order.map((p, i) => `<span class="${i < c.idx ? 'done' : i === c.idx && !c.done ? 'cur' : ''} ${p.isHuman ? 'me' : ''}" style="--c:${AV_COLORS[p.id]}">${p.isHuman ? '你' : p.name.replace('AI·', '').slice(0, 1)}<small>${p.hp}</small></span>`).join('<em>›</em>')}</div>
    <div class="cr-cards" style="--cols:${c.options.length > 6 ? Math.ceil(c.options.length / 2) : c.options.length}">${c.options.map((o, k) => o.card ? `
      <div class="cr-card tier-${o.card.tier} ${o.by ? 'taken' : ''}" data-k="${k}" style="--fc:${cardColor(o.card)}">
        ${cardFrameHTML(o.card, `<div class="cr-item">${itemGemHTML(o.item)}<span>${ITEMS[o.item].name}</span></div>`)}
        <span class="card-cost">${o.card.cost}</span>
        ${o.by ? `<span class="cr-by" style="--c:${AV_COLORS[o.by.id]}">${o.by.isHuman ? '你' : o.by.name.replace('AI·', '')} 拿走</span>` : ''}
      </div>` : '').join('')}</div>`;
  el.querySelectorAll('.cr-card').forEach(card => {
    const o = c.options[+card.dataset.k];
    bindTip(card, () => cardTipHTML(o.card, 1, `附带部件：${ITEMS[o.item].name}（${describeBuff(ITEMS[o.item].buffs)}）`));
    card.onclick = () => {
      if (!c.humanTurn || o.by) return;
      hideTip();
      if (game.carouselPick(game.human, o)) { SFX.play('loot'); toast(`拿到 ${o.card.name} + ${ITEMS[o.item].name}`, 'good'); }
    };
  });
  if (c.humanTurn && !el.dataset.dinged) { SFX.play('turn'); el.dataset.dinged = 1; }
}
function tickCarousel() {
  const c = game.carousel, f = $('#cr-fill');
  if (f && c) f.style.width = (c.humanTurn ? c.timer / CAROUSEL_PICK_TIME * 100 : 0) + '%';
}
