'use strict';
/* =========================================================
 * ui.js —— DOM 面板（顶栏、商店、羁绊、装备、玩家列表）、提示框、弹窗、鼠标键盘操作
 * 画布部分在 scene.js
 * ========================================================= */

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const TIER_NAME = { B: '凡品', A: '珍品', S: '传说' };
let game;
const ui = { drag: null, itemDrag: null, toastTimer: 0, lastShopKey: '', paused: false, tipOwner: null, k: 1, seen: null };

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
// stance：站位天赋现在的状态，'on' 生效、'off' 没生效，不写就只列说明
function cardTipHTML(card, star = 1, extra = '', stance = '') {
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
    <div class="tip-sec tip-stance ${stance || ''}"><b>${iconSVG(card.classes[0])}${STANCES[card.classes[0]].name}</b><em>站位</em>${stance ? `<span>${stance === 'on' ? '生效中' : '没生效'}</span>` : ''}<p>${stanceDesc(card, star)}</p></div>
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
function slipTipHTML(key) {
  const s = slipOf(key), t = SLIP_TIERS[s.tier];
  return `<div class="tip-sec tip-slip" style="--sc:${t.color}"><h4>${iconSVG(s.icon)}${s.title}<em>${t.name}</em></h4><p>${s.desc}</p></div>`;
}
function itemsLine(items) { return items.length ? '装备：' + items.map(id => ITEMS[id].name).join('、') : ''; }

// owner：提示框是谁的。它从页面上消失了（比如列表重画），提示框也跟着收起
function showTip(html, e, owner = null) { const t = $('#tooltip'); t.innerHTML = html; t.classList.remove('hidden'); ui.tipOwner = owner; moveTip(e); }
function moveTip(e) {
  const t = $('#tooltip');
  let x = e.clientX + 18, y = e.clientY + 18;
  const { width: w, height: h } = t.getBoundingClientRect();
  if (x + w > innerWidth - 8) x = e.clientX - w - 18;
  if (y + h > innerHeight - 8) y = Math.max(8, innerHeight - h - 8);
  t.style.left = Math.max(8, x) / ui.k + 'px'; t.style.top = Math.max(8, y) / ui.k + 'px';   // 界面整体缩放过，位置要除回去
}
function hideTip() { $('#tooltip').classList.add('hidden'); ui.tipOwner = null; }
function bindTip(el, htmlFn) {
  el.addEventListener('mouseenter', e => { if (!ui.itemDrag && !ui.drag) showTip(htmlFn(), e, el); });
  el.addEventListener('mousemove', moveTip);
  el.addEventListener('mouseleave', hideTip);
}
function toast(msg, kind = '') {
  const t = $('#toast');
  t.innerHTML = msg; t.className = kind;
  void t.offsetWidth; t.classList.add('show');
  clearTimeout(ui.toastTimer); ui.toastTimer = setTimeout(() => t.className = 'hidden', 1800);
}

// 界面按 1280×720 设计。窗口比这小就整体缩小，屏幕特别大就放大一点，画布不受影响
function fitUI() {
  const small = Math.min(innerWidth / 1280, innerHeight / 720), big = Math.min(innerWidth / 1920, innerHeight / 1000);
  ui.k = small < 1 ? Math.max(.5, small) : Math.min(1.6, Math.max(1, big));
  document.documentElement.style.setProperty('--ui', ui.k);
}

// ---------------- 数字和面板的反馈 ----------------
// 重画时和上一次比：金币滚动到新数字、掉血闪红、升级闪光、新生效的羁绊亮一下。
// 面板经常整个重建，所以动画从什么时候开始记在这里，重建后用负的 delay 接着放
const now = () => performance.now();
function trackChanges(h) {
  const t = now(), lv = Object.fromEntries(h.traits().map(x => [x.trait.id, x.lvl]));
  if (!ui.seen || ui.seen.game !== game) { ui.seen = { game, gold: h.gold, level: h.level, hp: game.players.map(p => p.hp), lv, hurt: {}, up: {}, tick: 0 }; showGold(h.gold); return; }
  const s = ui.seen;
  if (s.gold !== h.gold) { rollGold(s.gold, h.gold); s.gold = h.gold; }
  if (s.level < h.level) pulse('#level-orb', 'up');
  s.level = h.level;
  game.players.forEach((p, i) => { const d = s.hp[i] - Math.max(0, p.hp); if (d > 0) { s.hurt[i] = { d, t }; if (p.isHuman) pulse('.hp-crystal', 'hurt'); } s.hp[i] = Math.max(0, p.hp); });
  let best = -1;
  for (const id in lv) if (lv[id] > (s.lv[id] ?? -1)) {
    s.up[id] = t; best = Math.max(best, lv[id]);
    playAura(h.boardUnits().filter(u => u.card.faction === id || u.card.classes.includes(id)), TRAITS[id].type === 'faction' ? TRAITS[id].color : '#ffe9b8');
  }
  if (best >= 0) SFX.play(best >= 1 ? 'trait4' : 'trait');
  s.lv = lv;
}
function pulse(sel, cls) { const el = $(sel); el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
function showGold(v) { clearInterval(ui.goldTimer); $('#t-gold').textContent = v; }
function rollGold(a, b) {
  clearInterval(ui.goldTimer);
  const t0 = now(), T = Math.min(420, 120 + Math.abs(b - a) * 30), el = $('#t-gold');
  pulse('.gold-line', b > a ? 'gain' : 'pay');
  const step = () => { const p = Math.min(1, (now() - t0) / T); el.textContent = Math.round(a + (b - a) * p); if (p >= 1) clearInterval(ui.goldTimer); };
  step(); ui.goldTimer = setInterval(step, 30);
}
function noGold() { toast('金币不够', 'bad'); SFX.play('error'); pulse('.gold-line', 'short'); }

// ---------------- DOM 面板 ----------------
function renderUI() {
  const h = game.human;
  if (!h) return;
  trackChanges(h);
  $('#t-round').textContent = game.round;
  $('#t-hp').textContent = Math.max(0, h.hp);
  $('.hp-crystal').classList.toggle('low', h.hp <= 30);
  const it = game.interest(h);
  $('#t-interest').innerHTML = Array.from({ length: h.interestCap }, (_, i) => `<i class="${i < it ? 'on' : ''}">${iconSVG('cherry')}</i>`).join('') + `<small>利息 +${it}</small>`;
  $('#t-interest').classList.toggle('many', h.interestCap > 5);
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
  $('#refresh-price').textContent = h.refreshCost() || '免费';
  $('#btn-refresh').classList.toggle('focused', !!h.focus);
  const fs = $('#sel-focus');
  if (fs.value !== (h.focus || '')) fs.value = h.focus || '';
  const lock = $('#btn-lock');
  lock.classList.toggle('on', h.shopLocked);
  lock.firstElementChild.innerHTML = iconSVG(h.shopLocked ? 'lock' : 'unlock');
  $('#btn-speed').textContent = `×${game.speed}`;
  $('#btn-sound').firstElementChild.innerHTML = iconSVG(SFX.muted ? 'mute' : 'sound');
  $('#btn-stats').disabled = !game.lastStats;
  const nx = $('#t-next');
  const m = game.phase === 'prep' ? game.nextMatch(h) : null, r1 = game.round + 1;
  const cur = game.phase === 'carousel' ? '选秀回合' : game.pve ? '野怪回合' : m ? `对手 · ${m.foe.name.replace('AI·', '')}${m.ghost ? '（镜像）' : ''}` : '';
  const after = game.round < 1 ? '' : isPveRound(r1) ? '下回合野怪' : isCarouselRound(r1) ? '下回合选秀' : SLIP_ROUNDS[r1] ? '下回合求签' : '';
  nx.innerHTML = [cur && `<b>${cur}</b>`, after].filter(Boolean).join('<br>');
  $('#mains').innerHTML = h.mains.map(id => tgHTML(id)).join('');
  $('#slips-line').classList.toggle('hidden', !h.slips.length);
  $('#my-slips').innerHTML = h.slips.map(k => `<span class="sl-chip" data-k="${k}" style="--sc:${SLIP_TIERS[slipOf(k).tier].color}">${slipOf(k).title}</span>`).join('');
  $$('#my-slips .sl-chip').forEach(el => bindTip(el, () => slipTipHTML(el.dataset.k)));
  renderShop(); renderTraits(); renderItems(); renderPlayers(); renderLog(); updateHud();
  if (game.phase === 'prep' && h.alive) STORE.saveRun(game.serialize());   // 准备阶段的每一步都存，关掉网页能接着打
}

function renderShop() {
  const h = game.human, box = $('#shop');
  const key = h.shop.map(c => c ? c.id : '-').join() + '|' + h.gold + '|' + h.units.map(u => u.card.id + u.star).join() + h.mains.join();
  if (key === ui.lastShopKey) return;   // 没变就不重建，避免悬停闪烁
  ui.lastShopKey = key; S.hiCard = null;
  box.innerHTML = '';
  h.shop.forEach((c, i) => {
    const el = document.createElement('div');
    if (!c) { el.className = 'card empty'; el.innerHTML = '<span>已购买</span>'; box.appendChild(el); return; }
    const owned = h.units.filter(u => u.card.id === c.id).length;
    const canStar = h.wouldMerge(c);
    el.className = `card tier-${c.tier}` + (h.gold < c.cost ? ' poor' : '') + (canStar ? ' canstar' : '');
    el.style.setProperty('--fc', cardColor(c));
    el.style.setProperty('--i', i); el.dataset.id = c.id;
    el.addEventListener('mouseenter', () => { S.hiCard = c.id; }); el.addEventListener('mouseleave', () => { S.hiCard = null; });   // 手里同名的棋子亮起来
    el.innerHTML = `${cardFrameHTML(c)}
      <span class="card-cost">${c.cost}</span>
      ${canStar ? '<span class="card-up">可升星</span>' : owned ? `<span class="card-owned">已有 ${owned}</span>` : ''}
      ${h.mains.includes(c.faction) ? '<span class="card-pref" title="偏好阵营">偏好</span>' : ''}`;
    el.onclick = () => {
      const had = h.units.map(u => ({ uid: u.uid, card: u.card, pos: { ...u.pos } })), r = h.buy(i, game.pool);
      if (r === 'gold') noGold();
      else if (r === 'bench') { toast('备战席满了', 'bad'); SFX.play('error'); }
      else if (r === 'soldout') { toast('这张牌已经被买光了', 'bad'); SFX.play('error'); }
      else if (r.startsWith('star')) flyCard(el, celebrateStar(c, +r.slice(4), had));
      else { const u = h.units[h.units.length - 1]; SFX.play('buy'); playAnim(u, 'land', { delay: .17, h: .35 }); flyCard(el, u); }
      hideTip(); renderUI();
    };
    bindTip(el, () => cardTipHTML(c, 1, `卡池剩余 ${game.pool.remaining[c.id]} 份` + (owned ? `，你已有 ${owned} 张` : '')));
    box.appendChild(el);
  });
}

// 买下的牌从商店飞到棋子站的地方
function flyCard(el, u) {
  if (!u || !el.animate) return;
  const a = el.getBoundingClientRect(), [x, y] = posToScreen(u.pos), g = document.createElement('div');
  g.className = 'fly'; g.style.cssText = `left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px;border-color:${cardColor(u.card)};background-image:url(${cardArtURL(u.card, 360, 200)})`;
  document.body.appendChild(g);
  const dx = x - a.left - a.width / 2, dy = y - tokenR(true) - a.top - a.height / 2, k = tokenR(true) * 2 / a.width;
  g.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(${k})`, opacity: .75 }], { duration: 190, easing: 'cubic-bezier(.5, 0, .9, .6)', fill: 'forwards' }).onfinish = () => g.remove();
  setTimeout(() => g.remove(), 600);   // 万一动画没放完（切走标签页之类），也不会留在画面上
}

function renderTraits() {
  const list = game.human.traits();
  const box = $('#traits');
  if (!list.length) { box.innerHTML = '<div class="empty-hint">场上还没有棋子</div>'; return; }
  box.innerHTML = '';
  // 生效的羁绊一行一个；还差人的收成一排小标签，免得把下面的装备挤没了
  const rest = document.createElement('div'); rest.className = 'tr-rest';
  for (const t of list) {
    if (t.lvl < 0) {
      const chip = document.createElement('span'); chip.className = 'tr-chip';
      chip.innerHTML = `${iconSVG(t.trait.id)}<span>${t.trait.name}</span><b>${t.count}/${t.trait.levels[0]}</b>`;
      bindTip(chip, () => traitTipHTML(t.trait, t.count, t.lvl)); rest.appendChild(chip);
      continue;
    }
    const el = document.createElement('div');
    el.className = `tr l${t.lvl}`;
    el.style.setProperty('--c', t.trait.type === 'faction' ? t.trait.color : '#cfc6d8');
    const maxN = t.trait.levels[t.trait.levels.length - 1];
    const pips = Array.from({ length: maxN }, (_, i) => `<i class="${i < t.count ? 'on' : ''}${t.trait.levels.includes(i + 1) ? ' mark' : ''}"></i>`).join('');
    const next = t.trait.levels.find(n => n > t.count);
    if (t.lvl >= 1) el.classList.add('sp');
    const up = now() - (ui.seen.up[t.trait.id] || -1e9);
    if (up < 900) { el.classList.add('up'); el.style.setProperty('--dl', -up + 'ms'); }
    el.innerHTML = `<div class="tr-badge">${iconSVG(t.trait.id)}</div>
      <div class="tr-info"><div class="tr-name"><b>${t.trait.name}</b><span>${t.count}${next ? ' / ' + next : ''}</span></div><div class="pips">${pips}</div></div>`;
    bindTip(el, () => traitTipHTML(t.trait, t.count, t.lvl));
    box.appendChild(el);
  }
  if (rest.children.length) box.appendChild(rest);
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
  const nm = game.phase === 'prep' && game.nextMatch(game.human);
  const vs = game.phase === 'battle' ? (game.humanMatch && !game.humanMatch.pve ? game.humanMatch.b : null) : nm ? nm.foe : null;
  const me = STORE.profile();
  const list = game.players.slice().sort((a, b) => (b.alive - a.alive) || (b.hp - a.hp) || (a.rank - b.rank));
  const dots = p => `<span class="fd">${p.mains.map(id => `<i style="background:${TRAITS[id].color}"></i>`).join('')}</span>`;
  $('#players').innerHTML = list.map(p => {
    const initial = p.isHuman ? '你' : p.name.replace('AI·', '').slice(0, 1);
    const hurt = ui.seen.hurt[p.id], age = hurt ? now() - hurt.t : 1e9;
    const cls = [p.isHuman && 'me', p === vs && 'vs', !p.isHuman && p.alive && 'can', S.peek === p.id && 'peek', !p.alive && 'dead', p.alive && p.hp <= 30 && 'low', age < 2000 && 'hurt'].filter(Boolean).join(' ');
    return `<div class="pl ${cls}" data-id="${p.id}" style="--c:${AV_COLORS[p.id]};--dl:${-Math.round(Math.min(age, 2000))}ms">
      <div class="av ${p.isHuman ? 'frame-' + me.frame[1] : ''}"><span>${initial}</span><small>${p.level}</small></div>
      <div class="pl-main"><div class="pl-top"><span class="nm">${p.name}</span>${p.isHuman ? '' : dots(p)}${age < 2000 ? `<i class="loss">−${hurt.d}</i>` : ''}<span class="hp">${p.alive ? p.hp : `第 ${p.rank}`}</span></div>
      <div class="bar"><i style="width:${Math.max(0, p.hp)}%"></i></div>${p.isHuman ? `<div class="ti">${me.title}${dots(p)}</div>` : ''}</div>
    </div>`;
  }).join('');
  $$('#players .pl').forEach(el => {
    const p = game.players[+el.dataset.id];
    bindTip(el, () => playerTipHTML(p));
    // 点一下：对面半场换成他的阵容；再点一下回到这回合的对手
    if (!p.isHuman && p.alive) el.onclick = () => { if (game.phase !== 'prep') return; S.peek = S.peek === p.id || (S.peek == null && p === vs) ? null : p.id; SFX.play('click'); hideTip(); renderPlayers(); };
  });
  $$('#players .loss').forEach(el => { el.onanimationend = () => el.remove(); });   // 淡出后把位置让回给名字
}
function playerTipHTML(p) {
  const board = p.alive ? p.boardUnits() : (p.lastBoard || []);
  const tr = p.alive ? p.traits().filter(t => t.lvl >= 0).map(t => `${t.trait.name}${t.count}`).join(' · ') : '';
  return `<div class="tip-sec tip-player"><h4>${p.name}</h4><div class="sub">偏好：${p.mains.map(id => TRAITS[id].name).join('、')}${p.items.length ? ` · 没穿的装备 ${p.items.length} 件` : ''}</div><div class="sub">等级 ${p.level} · 生命 ${Math.max(0, p.hp)} · ${p.streak > 1 ? p.streak + ' 连胜' : p.streak < -1 ? -p.streak + ' 连败' : '无连胜'}</div>
    ${tr ? `<div class="sub">羁绊：${tr}</div>` : ''}
    ${p.slips.length ? `<div class="sub">御签：${p.slips.map(k => slipOf(k).title).join('、')}</div>` : ''}
    <div class="mini-board">${board.map(u => `<span class="mini tier-${u.card.tier}" style="background-image:url(${cardArtURL(u.card, 120, 120)})"><em>${starsText(u.card, u.star)}</em></span>`).join('') || '<span class="sub">场上没有棋子</span>'}</div>${!p.isHuman && p.alive && game.phase === 'prep' ? '<div class="sub hint">点一下，在对面半场看他怎么站</div>' : ''}</div>`;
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
  document.body.classList.toggle('carousel-mode', game.phase === 'carousel');   // 选秀时收起商店，给那一排牌腾地方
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
  const t = isPaused() ? '暂停' : game.intro > 0 ? '准备' : b.over ? '结束' : b.heat > 1 ? `加时 ×${b.heat.toFixed(1)}` : Math.max(0, Math.ceil(CONFIG.overtime - b.time)) + ' 秒';
  $('#battle-hud').classList.toggle('hot', b.heat > 1 && !b.over);
  const tm = $('#battle-hud .bh-time');
  if (tm.textContent !== t) tm.textContent = t;
}

function updateHud() {
  let t = '', fill = 0, battle = false;
  if (game.offer) { t = '求签 · 挑好再继续'; fill = 1; }
  else if (game.phase === 'prep') {
    t = `${game.pve ? '野怪回合 · ' : ''}准备阶段 · ${Math.max(0, Math.ceil(game.timer))} 秒`;
    fill = game.timer / CONFIG.prepTime;
  } else if (game.phase === 'carousel') {
    const c = game.carousel;
    t = '选秀 · ' + (c && c.humanTurn ? `轮到你挑 · ${Math.ceil(c.timer)} 秒` : c && c.done ? '挑选完毕' : '其他玩家正在挑');
    fill = c && c.humanTurn ? c.timer / CAROUSEL_PICK_TIME : 1;
  } else if (game.phase === 'battle' && game.humanMatch) {
    const m = game.humanMatch;
    t = game.intro > 0 ? `对局开始 · ${m.b.name}` : m.battle.heat > 1 && !m.battle.over ? '加时 · 伤害渐涨，治疗护盾减半' : `正在对战 ${m.b.name}${m.ghost ? '（镜像）' : ''}`;
    fill = Math.min(1, m.battle.time / CONFIG.battleTimeLimit);
    battle = true;
  } else if (game.phase === 'over') t = '本局结束';
  else t = '选择偏好阵营';
  if (GUIDE.holding() && !ui.paused) t = '新手引导 · 倒计时先停着';
  if (ui.paused) t = game.phase === 'prep' ? `已暂停 · 准备阶段还剩 ${Math.max(0, Math.ceil(game.timer))} 秒` : '已暂停 · 按 P 继续';
  const el = $('#phase');
  if (el.textContent !== t) el.textContent = t;
  $('#phase-fill').style.width = `${Math.max(0, fill) * 100}%`;
  $('.phase-bar').classList.toggle('battle', battle);
  $('.phase-bar').classList.toggle('urgent', game.phase === 'prep' && game.timer < 8 && !game.offer);
  const left = game.phase === 'prep' && !game.offer ? Math.ceil(game.timer) : 0;   // 最后 5 秒，一秒敲一下
  if (ui.seen && left !== ui.seen.tick) { ui.seen.tick = left; if (left > 0 && left <= 5 && !isPaused() && !GUIDE.holding()) SFX.play('tick'); }
  const over = battle && game.humanMatch.battle.over;
  const rl = over ? '结算中' : battle ? (game.intro > 0 ? '跳过动画' : '跳过战斗') : game.phase === 'carousel' ? '选秀中' : '开始战斗';
  const re = $('#btn-ready em');
  if (re.textContent !== rl) re.textContent = rl;
  $('#btn-ready').disabled = over || !['prep', 'battle'].includes(game.phase);
  const pb = $('#btn-pause'), icon = ui.paused ? 'play' : 'pause';
  if (pb.dataset.icon !== icon) { pb.dataset.icon = icon; pb.firstElementChild.innerHTML = iconSVG(icon); pb.title = ui.paused ? '继续（P）' : '暂停（P）'; pb.classList.toggle('on', ui.paused); }
  pb.disabled = !isLive();
  if (ui.tipOwner && !ui.tipOwner.isConnected) hideTip();
}

// ---------------- 操作 ----------------
// 升星：另外几张飞过来合成一张（动画在 scene.js 的 drawPrepToken）。had 是合成前手里的棋子
function celebrateStar(card, star, had = []) {
  game.log(`${card.name} 升到 ${star} 星`);
  if (star === 3) game.star3.add(card.id);
  toast(star === 3 ? `★★★ <b>${card.name}</b> 升到 3 星！` : `${card.name} 升到 <b>${star} 星</b>`, star === 3 ? 'good big' : 'good');
  SFX.play(star === 3 ? 'star3' : 'star');
  const u = game.human.units.find(x => x.card.id === card.id && x.star === star);
  if (u) playAnim(u, 'merge', { T: star === 3 ? MERGE3_T : MERGE_T, from: had.filter(x => x.card.id === card.id && !game.human.units.some(y => y.uid === x.uid)).map(x => [...posToScreen(x.pos), x.pos.type === 'bench']) });
  return u;
}

function sellUnit(u) {
  const h = game.human;
  if (!u || !h.units.includes(u)) return;
  if (u.pos.type === 'board' && game.phase !== 'prep') { toast('战斗中不能卖场上的棋子', 'bad'); return; }
  const v = h.sell(u, game.pool), [x, y] = posToScreen(u.pos);
  burst(x, y - tokenR(true), '#ffd36a', 12, { speed: 110, life: .5, size: 3, grav: 200, up: 90 });
  toast(`卖掉 ${u.card.name}，<b>+${v}</b> 金`);
  SFX.play('sell');
  S.hoverUnit = null; hideTip(); renderUI();
}
function doRefresh() {
  if (game.phase === 'setup' || game.phase === 'over' || game.phase === 'carousel') return;
  if (game.human.refresh(game.pool)) {
    SFX.play('refresh'); renderUI();
    const shop = $('#shop'); shop.classList.remove('roll'); void shop.offsetWidth; shop.classList.add('roll');
  } else noGold();
}
function doBuyXp() {
  if (game.phase === 'setup' || game.phase === 'over') return;
  const lv = game.human.level;
  if (game.human.buyXp()) {
    if (game.human.level > lv) { toast(`升到 <b>${game.human.level} 级</b>，可多上 1 人`, 'good'); SFX.play('levelup'); }
    else SFX.play('xp');
    renderUI();
  } else if (game.human.level >= CONFIG.maxLevel) { toast('已经满级', 'bad'); SFX.play('error'); }
  else noGold();
}
function togglePause() { if (!isLive()) return; setPaused(!ui.paused); SFX.play('click'); }
function doReady() {
  setPaused(false);   // 暂停时点开始或跳过，就当是继续
  if (game.offer) { ui.slipFold = false; renderSlips(); toast('先挑一支签，再开始战斗', 'bad'); SFX.play('error'); return; }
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
// 场上棋子的站位天赋有没有生效。备战席上的不算
function stanceState(u) {
  const st = u.pos.type === 'board' && S.hint ? S.hint.get(u) : null;
  return st ? (st.on ? 'on' : 'off') : '';
}
function battleUnitAt(mx, my) {
  const b = game.phase === 'battle' && game.humanMatch && game.intro <= 0 ? game.humanMatch.battle : null;
  if (!b) return null;
  const r = tokenR();
  return b.units.find(u => { if (u.dead) return false; const [x, y] = w2s(u.x, u.y); return Math.hypot(mx - x, my - (y - r * 1.08)) < r; }) || null;
}
// 指着棋子时，商店里同名的牌也亮一下
function markSame(id) {
  if (ui.same === id) return;
  ui.same = id;
  $$('#shop .card').forEach(el => el.classList.toggle('same', !!id && el.dataset.id === id));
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
  if (r.ok) playAnim(u, 'punch');
  renderUI();
}

// 拖到一半被打断（开战、打开面板、换了一局）：把手里的东西放回原处
function cancelDrag() {
  if (ui.itemDrag && ui.itemDrag.ghost) ui.itemDrag.ghost.remove();
  ui.drag = ui.itemDrag = null; S.dropCell = S.itemTarget = null;
  $('#dock').classList.remove('dragging', 'drop');
  if (S.cv) S.cv.style.cursor = 'default';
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
    if (e.target !== S.cv) { if (S.hoverUnit) { S.hoverUnit = null; hideTip(); markSame(null); } return; }
    const u = humanTokenAt(e.clientX, e.clientY);
    const bu = !u && battleUnitAt(e.clientX, e.clientY);
    const fu = !u && !bu && game.phase === 'prep' ? foeUnitAt(e.clientX, e.clientY) : null;
    S.hoverUnit = u || bu || fu || null;
    S.cv.style.cursor = u ? 'grab' : 'default';
    markSame(u ? u.card.id : null);
    if (u) showTip(cardTipHTML(u.card, u.star, [itemsLine(u.items), `卖掉可得 ${game.human.sellValue(u)} 金` + (u.items.length ? '，装备回到装备栏' : '')].filter(Boolean).join('<br>'), stanceState(u)), e);
    else if (fu && fu.card.monster) showTip(monsterTipHTML({ card: fu.card, hp: fu.card.hp, atk: fu.card.atk }), e);
    else if (fu) showTip(cardTipHTML(fu.card, fu.star, [`${previewFoe().name} 的棋子`, itemsLine(fu.items)].filter(Boolean).join('<br>'), stanceMap(previewFoe().units).get(fu).on ? 'on' : 'off'), e);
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
    const other = game.human.unitAt(cell), r = game.human.moveUnit(d.unit, cell);
    if (r === 'cap') { toast(`场上最多 ${game.human.boardCap()} 人，升级才能多上`, 'bad'); SFX.play('error'); }
    else if (r) { playAnim(d.unit, 'land', { h: .15, fall: .06 }); if (other) playAnim(other, 'punch'); }
    renderUI();
  });
  cv.addEventListener('contextmenu', e => {
    e.preventDefault();
    sellUnit(humanTokenAt(e.clientX, e.clientY));
  });
  window.addEventListener('keydown', e => {
    // 有面板开着时按键由 layer.js 处理，到不了这里。Ctrl+D、Ctrl+F 是浏览器自己的快捷键，不能算刷新和买经验
    if (['SELECT', 'INPUT'].includes(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (e.repeat && ['m', 'p', ' ', 'escape'].includes(k)) { e.preventDefault(); return; }   // 按住不放只算一次，免得空格一路跳过整场战斗
    if (k === 'm') { toggleSound(); return; }
    if (TITLE.on) { TITLE.key(e); return; }
    if (k === 'escape') { MENU.open(); return; }
    if (!isLive()) return;
    if (k === 'enter' && GUIDE.step && e.target.tagName !== 'BUTTON') GUIDE.next();
    else if (k === 'p') togglePause();
    else if (k === 'd') doRefresh();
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
  $('#btn-pause').onclick = togglePause;
  $('#btn-menu').onclick = () => MENU.open();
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
  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (!b.matches('#btn-sound, #btn-pause')) SFX.play('click');
    if (e.detail && b.closest('#app')) b.blur();   // 鼠标点过的按钮不留焦点，否则接着按空格会再按它一次
  }, true);
  // 切到别的标签页或最小化：停住等你回来
  document.addEventListener('visibilitychange', () => { if (document.hidden && STORE.setting('autoPause') && !LAYER.top()) setPaused(true); });
}
function toggleSound() { SFX.setMuted(!SFX.muted); toast(SFX.muted ? '声音已关闭' : '声音已打开'); renderUI(); TITLE.sync(); }

// ---------------- 弹窗 ----------------
// 选偏好阵营。onCancel：退回主界面；dropRound：开始后会放弃的那一局停在第几回合
function showStartModal(onStart, onCancel, dropRound = 0) {
  const pool = game.pool, sel = [], need = CONFIG.mainFactionCount;
  let diff = STORE.setting('difficulty') || (STORE.setting('guide') ? 'easy' : 'normal');   // 没选过：跟着引导的新手先从简单开始
  const back = () => { closeModal(); onCancel(); };
  openModal({
    title: '选择偏好阵营', cls: 'wide start', onEsc: back,
    sub: (STORE.setting('guide') ? '第一次玩不用纠结，挑两个顺眼的就行。' : '') + `挑 ${need} 个。之后商店里约 ${CONFIG.mainFactionChance * 100}% 的牌会从这两个阵营里出。偏好只影响商店，不加属性。`,
    extra: '<button id="pf-chip" class="pf-chip"></button>',
    body: `<div class="pool-line"><span class="lbl">本局卡池</span>
      ${['B', 'A', 'S'].map(t => `<span class="tier-chip tier-${t}"><b>${pool.counts[t]}</b> 种${TIER_NAME[t]}<small>每种 ${CONFIG.copies[t]} 份</small></span>`).join('')}
      <span class="lbl diff-lbl">难度</span><div class="seg" id="sel-diff">${Object.entries(AI_STYLES).map(([k, a]) => `<button data-v="${k}">${a.name}</button>`).join('')}</div>
    </div>
    <div class="faction-grid">${FACTIONS.map(f => {
      const n = pool.factionCount(f.id);
      return `<button class="fcard" data-id="${f.id}" style="--c:${f.color}">
        <div class="fcard-art" style="background-image:url(${factionArtURL(f.id, 460, 122)})"><b>${f.name}</b></div>
        <div class="fcard-body"><div class="scope">${f.scope === 'team' ? '加成全队' : '加成本阵营'} · 本局 B${n.B} A${n.A}${n.S ? ' S' + n.S : ''}</div>
          ${f.levels.map((lv, i) => `<div class="lv"><span>${lv}</span>${describeBuff(f.buffs[i])}</div>`).join('')}
          <div class="sp"><b>4 ${f.special.name}</b>${specialDesc(f)}</div></div>
        <span class="stamp">已选</span>
      </button>`;
    }).join('')}</div>`,
    foot: `<button id="btn-back" class="btn-ghost">返回主界面</button>${dropRound ? `<span class="drop-warn">开始后，停在第 ${dropRound} 回合的那一局会被放弃</span>` : ''}<span id="sel-hint" class="hint">还没选</span>
      <button id="btn-start" class="btn-primary" disabled><em>开始对局</em></button>`,
  });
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
  const showDiff = () => $$('#sel-diff button').forEach(b => b.classList.toggle('on', b.dataset.v === diff));
  $$('#sel-diff button').forEach(b => {
    b.onclick = () => { diff = b.dataset.v; STORE.setting('difficulty', diff); showDiff(); };
    bindTip(b, () => `<div class="tip-sec"><b>${AI_STYLES[b.dataset.v].name}</b><br>${AI_STYLES[b.dataset.v].note}<br>档案经验 ×${STORE.xpRate[b.dataset.v]}</div>`);
  });
  showDiff();
  // 右上角：档案小卡片，点开看战绩
  const chip = () => {
    const b = $('#pf-chip'); if (!b) { document.removeEventListener('profile-closed', chip); return; }
    const p = STORE.profile(), t = STORE.totals();
    b.innerHTML = `${avatarHTML(p)}<span><b>${p.name || '你'} <em>Lv.${p.level}</em></b><small>${t.games ? `${t.games} 局 · 前四率 ${Math.round(t.top4 / t.games * 100)}%` : p.title}</small></span>`;
  };
  chip(); $('#pf-chip').onclick = () => PROFILE.open(); document.addEventListener('profile-closed', chip);
  $('#btn-start').onclick = () => { closeModal(); onStart(sel.slice(), diff); };
  $('#btn-back').onclick = back;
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
  openModal({ title: '本局卡池', sub: '数字是剩余份数。绿色是你有的，划掉的已经卖光。', body: tiers, cls: 'wide' });
  const byId = Object.fromEntries(pool.cards.map(c => [c.id, c]));
  $$('.pc').forEach(ch => bindTip(ch, () => cardTipHTML(byId[ch.dataset.id])));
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
  openModal({ title: '战斗统计', sub: `第 ${st.round} 回合 · 对手：${st.opp} · ${st.result}`, body: statsTableHTML(st), cls: 'wide' });
}

// 打完一局：名次 + 档案经验 + 回顾。res 是 STORE.recordMatch 的返回值
function showGameOver(res, onAgain, onHome) {
  const rec = res.rec, a = res.after, up = a.level > res.before.level;
  $('#toast').className = 'hidden';   // 上一条提示（比如战利品）会盖住名次，先收起
  const home = () => { closeModal(); onHome(); };
  openModal({ cls: 'wide', onEsc: home, body: `<div class="over">
    <div class="over-top"><div class="over-rank" style="--sc:${rankColor(rec.rank)}"><small>最终名次</small><b>${rec.rank}</b><em>${rankWord(rec.rank)}</em></div>
    <div class="over-side"><p class="over-sub">${rec.diff ? `难度${AI_STYLES[rec.diff].name} · ` : ''}撑了 ${rec.round} 个回合 · 最后 ${rec.level} 级</p>
    <div class="over-xp">${avatarHTML(STORE.profile())}<div><div class="xr"><b>Lv.${a.level}${up ? '<em>升级！</em>' : ''}</b><span>+${rec.xp} 经验 · ${a.xp} / ${a.need}</span></div>
      <div class="pf-bar"><i style="width:${Math.min(100, a.xp / a.need * 100)}%"></i></div>
      ${res.newTitles.length ? `<small>解锁称号：${res.newTitles.join('、')}</small>` : ''}</div></div></div></div>
    ${recapHTML(rec)}</div>`,
    foot: '<button id="btn-home" class="btn-ghost">回到主界面</button><button id="btn-history" class="btn-ghost">对战记录</button><button id="btn-again" class="btn-primary"><em>再来一局</em></button>' });
  $('#btn-again').onclick = () => { closeModal(); onAgain(); };
  $('#btn-home').onclick = home;
  $('#btn-history').onclick = () => PROFILE.open('matches');
  SFX.play(rec.rank <= 4 ? 'win' : 'lose');
}

// ---------------- 御签 ----------------
// 棋盘上方并排三支签，挑一支。可以先收起来看看棋盘和商店，倒计时不走
function renderSlips() {
  let el = $('#slips');
  const o = game.offer;
  if (!o) { if (el) { el.remove(); hideTip(); } ui.slipFold = false; return; }
  const key = o.keys.join() + o.rerolled + !!ui.slipFold;
  if (el && el.dataset.key === key) return;
  const fresh = !el;
  if (!el) { el = document.createElement('div'); el.id = 'slips'; $('#app').appendChild(el); }
  const t = SLIP_TIERS[o.tier];
  hideTip();
  el.dataset.key = key; el.className = ui.slipFold ? 'fold' : ''; el.style.setProperty('--sc', t.color);
  el.innerHTML = ui.slipFold ? `<button class="btn-primary" id="sl-open"><span data-icon="sakura"></span><em>回来挑签</em></button>` : `
    <div class="cr-head"><h2>求 签</h2><p>三支<b>${t.name}</b>里挑一支，效果持续整局</p></div>
    <div class="sl-cards">${o.keys.map((k, i) => { const s = slipOf(k); return `<button class="sl-card" data-k="${k}" style="--i:${i}">
      <small>${t.name}</small><i>${iconSVG(s.icon)}</i><b>${s.title}</b><p>${s.desc}</p></button>`; }).join('')}</div>
    <div class="sl-foot"><button class="btn-metal" id="sl-re" ${o.rerolled ? 'disabled' : ''}><span data-icon="refresh"></span><span>${o.rerolled ? '已经换过了' : '换一批（1 次）'}</span></button>
      <button class="btn-ghost" id="sl-fold">先看看棋盘</button></div>`;
  hydrateIcons(el);
  const on = (id, f) => { const b = el.querySelector(id); if (b) b.onclick = f; };
  on('#sl-open', () => { ui.slipFold = false; renderSlips(); });
  on('#sl-fold', () => { ui.slipFold = true; renderSlips(); });
  on('#sl-re', () => { if (game.rerollSlips()) SFX.play('refresh'); });
  el.querySelectorAll('.sl-card').forEach(b => { b.onclick = () => {
    const s = slipOf(b.dataset.k);
    if (!game.pickSlip(b.dataset.k)) return;
    SFX.play('loot'); toast(`求得<b>${s.title}</b>：${s.desc}`, 'good');
  }; });
  if (fresh) SFX.play('turn');
}

// ---------------- 选秀 ----------------
// 棋盘上方浮出一排牌；顶上是挑选顺序。轮到你时牌会亮起，点一张拿走（牌进备战席，部件进装备栏）
function renderCarousel() {
  let el = $('#carousel');
  const c = game.carousel;
  if (game.phase !== 'carousel' || !c) { if (el) { el.remove(); hideTip(); } return; }
  if (!el) { el = document.createElement('div'); el.id = 'carousel'; $('#app').appendChild(el); }
  const cur = c.order[c.idx], mine = c.options.find(o => o.by && o.by.isHuman);
  const got = mine ? `你拿到了 ${mine.card.name} + ${ITEMS[mine.item].name}` : '';
  el.className = c.humanTurn ? 'my-turn' : '';
  el.innerHTML = `
    <div class="cr-head"><h2>选 秀</h2><p>${c.done ? got || '挑选完毕' : c.humanTurn ? '轮到你了：挑一张牌，连同它的装备部件一起拿走' : got ? got + '，其他玩家还在挑' : `${cur ? cur.name : ''} 正在挑选…`}</p>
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
      if (game.carouselPick(game.human, o)) SFX.play('loot');   // 拿到了什么，标题下面那行会写
    };
  });
  if (c.humanTurn && !el.dataset.dinged) { SFX.play('turn'); el.dataset.dinged = 1; }
}
function tickCarousel() {
  const c = game.carousel, f = $('#cr-fill');
  if (f && c) f.style.width = (c.humanTurn ? c.timer / CAROUSEL_PICK_TIME * 100 : 0) + '%';
}
