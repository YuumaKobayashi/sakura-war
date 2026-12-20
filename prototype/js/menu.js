'use strict';
/* =========================================================
 * menu.js —— 菜单类面板：设置、对局中的暂停菜单、卡牌图鉴、更新内容
 * 都盖在最上层，打开期间对局暂停；Esc 关掉最上面的一层。
 * ========================================================= */

// 当前最上面的一层（规则、档案也算）
const topLayer = () => [...document.querySelectorAll('#rules, #profile, .layer')].pop() || null;

function openLayer(id, title, sub, inner) {
  if (document.getElementById(id)) return null;
  hideTip(); pauseGame();
  const el = document.createElement('div');
  el.id = id; el.className = 'layer';
  el.innerHTML = `<div class="rb-box"><div class="rb-head"><h2>${title}</h2><p>${sub}</p><button class="rb-skip">关闭</button></div>${inner}</div>`;
  document.body.appendChild(el); hydrateIcons(el);
  const onKey = e => {
    if (topLayer() !== el) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') close();
  };
  function close() {
    el.remove(); hideTip(); window.removeEventListener('keydown', onKey, true);
    resumeGame();
  }
  el.querySelector('.rb-skip').onclick = close;
  el.onclick = e => { if (e.target === el) close(); };
  window.addEventListener('keydown', onKey, true);
  return { el, close };
}

// ---------------- 全屏 ----------------
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => toast('这个浏览器不让网页全屏，可以试试按 F11', 'bad'));
}

// ---------------- 设置 ----------------
function applyVolumes() { SFX.setVolume(STORE.setting('volume')); MUSIC.setVolume(STORE.setting('music')); }
const SETTINGS = (() => {
  const sw = (k, name, note) => `<label class="set-row"><span><b>${name}</b><small>${note}</small></span><input type="checkbox" class="switch" data-k="${k}"></label>`;
  const range = (k, name, note = '') => `<label class="set-row"><span><b>${name}</b>${note ? `<small>${note}</small>` : ''}</span><input type="range" class="set-range" data-r="${k}" min="0" max="100" step="5"><output></output></label>`;
  function open() {
    const L = openLayer('settings', '设置', '改完立刻生效，自动保存', `<div class="rb-body">
      <h4>声音</h4>
      <label class="set-row"><span><b>声音开关</b><small>音乐和音效一起，快捷键 M</small></span><input type="checkbox" class="switch" id="set-sound"></label>
      ${range('music', '音乐', '主界面、准备阶段、战斗各有一段')}
      ${range('volume', '音效')}
      <h4>战斗</h4>
      <div class="set-row"><span><b>战斗速度</b><small>顶栏的 ×1 按钮也能随时切换</small></span><div class="seg" id="set-speed">${[1, 2, 4].map(n => `<button data-v="${n}">×${n}</button>`).join('')}</div></div>
      ${sw('intro', '开战动画', '关掉后，点开始战斗就直接开打')}
      ${sw('numbers', '伤害数字', '技能名和状态提示不受影响')}
      <h4>画面</h4>
      ${sw('petals', '飘落的花瓣', '主界面和棋盘背景里的樱花瓣')}
      ${sw('shake', '屏幕震动', '大招和爆炸时的晃动')}
      <div class="set-row"><span><b>全屏</b><small>按 Esc 退出全屏</small></span><button class="btn-metal" id="set-full"></button></div>
      <div class="set-foot"><button class="btn-ghost" id="set-reset">恢复默认设置</button></div></div>`);
    if (!L) return;
    const q = s => L.el.querySelector(s);
    const fill = () => {
      q('#set-sound').checked = !SFX.muted;
      L.el.querySelectorAll('[data-r]').forEach(i => { const v = STORE.setting(i.dataset.r); i.value = v; i.style.setProperty('--v', v + '%'); i.disabled = SFX.muted; i.nextElementSibling.textContent = v || '关'; });
      L.el.querySelectorAll('[data-k]').forEach(i => { i.checked = STORE.setting(i.dataset.k); });
      L.el.querySelectorAll('#set-speed button').forEach(b => b.classList.toggle('on', +b.dataset.v === STORE.setting('speed')));
      q('#set-full').textContent = document.fullscreenElement ? '退出全屏' : '进入全屏';
    };
    const speed = v => { STORE.setting('speed', v); game.speed = v; renderUI(); };
    q('#set-sound').onchange = e => { SFX.setMuted(!e.target.checked); renderUI(); TITLE.sync(); fill(); SFX.play('buy'); };
    L.el.querySelectorAll('[data-r]').forEach(i => {
      i.oninput = () => { STORE.setting(i.dataset.r, +i.value); applyVolumes(); fill(); };
      if (i.dataset.r === 'volume') i.onchange = () => SFX.play('buy');   // 松手时响一声，听听大小
    });
    L.el.querySelectorAll('[data-k]').forEach(i => { i.onchange = () => { STORE.setting(i.dataset.k, i.checked); SFX.play('click'); }; });
    L.el.querySelectorAll('#set-speed button').forEach(b => { b.onclick = () => { speed(+b.dataset.v); fill(); }; });
    q('#set-full').onclick = toggleFullscreen;
    q('#set-reset').onclick = () => { STORE.resetSettings(); SFX.setMuted(false); applyVolumes(); speed(STORE.setting('speed')); TITLE.sync(); fill(); };
    const onFs = () => { if (L.el.isConnected) fill(); else document.removeEventListener('fullscreenchange', onFs); };
    document.addEventListener('fullscreenchange', onFs);
    fill();
  }
  return { open };
})();

// ---------------- 对局中的菜单（Esc） ----------------
const MENU = {
  open() {
    if (TITLE.on || ui.drag || ui.itemDrag) return;
    const item = (id, icon, name, meta = '') => `<button class="ti-item" id="${id}"><span data-icon="${icon}"></span><b>${name}</b><small>${meta}</small></button>`;
    const L = openLayer('menu', '暂停', game.phase === 'over' ? '本局已经结束' : `第 ${game.round} 回合`, `<div class="rb-body">
      <button class="btn-primary" id="mn-go"><em>继续</em></button>
      ${item('mn-set', 'mech', '设置')}${item('mn-rules', 'book', '游戏规则')}${item('mn-codex', 'cards', '卡牌图鉴')}${item('mn-profile', 'person', '个人档案')}
      ${item('mn-home', 'home', '回到主界面', game.phase === 'over' ? '' : '进度会保留')}</div>`);
    if (!L) return;
    const on = (id, f) => { L.el.querySelector(id).onclick = f; };
    on('#mn-go', L.close); on('#mn-set', () => SETTINGS.open()); on('#mn-rules', () => RULES.open()); on('#mn-codex', () => CODEX.open()); on('#mn-profile', () => PROFILE.open());
    on('#mn-home', () => { L.close(); closeModal(); TITLE.show(); });
    L.el.querySelector('#mn-go').focus();
  },
};

// ---------------- 卡牌图鉴 ----------------
const CODEX = (() => {
  let fac = FACTIONS[0].id, tier = '', cls = '';
  function open() {
    const L = openLayer('codex', '卡牌图鉴', `全部 ${CARDS.length} 张。每局只会随机抽出其中一部分`, `<div class="rb-main"><nav class="rb-nav"></nav><div class="rb-body"></div></div>`);
    if (L) render(L.el);
  }
  function render(el) {
    const f = TRAITS[fac], body = el.querySelector('.rb-body');
    el.querySelector('.rb-nav').innerHTML = FACTIONS.map(x => `<button class="${x.id === fac ? 'on' : ''}" data-id="${x.id}" style="--c:${x.color}">${iconSVG(x.id)}${x.name}</button>`).join('');
    const all = CARDS.filter(c => c.faction === fac), sig = c => (SKILLS[c.skill].sig ? 1 : 0);
    const list = all.filter(c => (!tier || c.tier === tier) && (!cls || c.classes.includes(cls)))
      .sort((a, b) => 'SAB'.indexOf(a.tier) - 'SAB'.indexOf(b.tier) || sig(b) - sig(a) || b.cost - a.cost);
    const chip = (k, v, cur, name) => `<button class="${v === cur ? 'on' : ''}" data-${k}="${v}">${name}</button>`;
    body.innerHTML = `
      <div class="cx-head" style="--c:${f.color}"><div class="cx-lv">${f.levels.map((n, i) => `<span><em>${n}</em>${describeBuff(f.buffs[i])}</span>`).join('')}</div>
        <p><b>${f.special.name}</b>（4 个解锁，6 个强化）${specialDesc(f)}</p></div>
      <div class="cx-filter"><div class="seg">${chip('t', '', tier, '全部')}${['S', 'A', 'B'].map(t => chip('t', t, tier, TIER_NAME[t])).join('')}</div>
        <div class="seg">${chip('k', '', cls, '全职业')}${CLASSES.map(c => chip('k', c.id, cls, c.name)).join('')}</div><small>${list.length} 张</small></div>
      <div class="cx-grid">${list.map(c => `<button class="cx-card tier-${c.tier}" data-id="${c.id}"><span class="mini tier-${c.tier}" style="background-image:url(${cardArtURL(c, 120, 120)})"></span>
        <span><b>${c.name}</b><small>${c.cost} 金 · ${c.classes.map(k => TRAITS[k].name).join('、')}</small>${sig(c) ? `<em>${SKILLS[c.skill].name}</em>` : ''}</span></button>`).join('') || '<p class="pf-empty">这个阵营里没有符合条件的牌</p>'}</div>`;
    const on = (sel, fn) => el.querySelectorAll(sel).forEach(b => { b.onclick = () => { fn(b); const y = body.scrollTop; render(el); body.scrollTop = y; }; });
    on('.rb-nav button', b => { fac = b.dataset.id; body.scrollTop = 0; });
    on('[data-t]', b => { tier = b.dataset.t; }); on('[data-k]', b => { cls = b.dataset.k; });
    el.querySelectorAll('.cx-card').forEach(b => bindTip(b, () => cardTipHTML(CARD_BY_ID[b.dataset.id])));
  }
  return { open };
})();

// ---------------- 更新内容 ----------------
const CHANGELOG = [
  ['0.5.2', ['新增背景音乐：主界面、准备阶段、战斗各一段', '音乐和音效可以分开调音量，M 键一起静音']],
  ['0.5.1', ['新增主界面，打开游戏不再直接进对局', '新增设置：音量、战斗速度、开战动画、伤害数字、花瓣、屏幕震动、全屏', '新增卡牌图鉴', '对局中按 Esc 打开菜单，可以随时回到主界面']],
  ['0.5.0', ['18 个羁绊都有了特殊效果：4 个解锁，6 个强化', '30 张牌有了自己的名字和专属技能', '新增个人档案、对战记录，中途关掉网页可以接着打']],
  ['0.4', ['技能扩到 15 种，每个职业两种', '新的界面和战斗镜头', '游戏定名樱铲铲']],
];
function showChangelog() {
  openModal(`<div class="modal-head"><h2>更新内容</h2></div><div class="log-list">${CHANGELOG.map(([v, list]) => `<section><h3>v${v}</h3><ul class="rb-list">${list.map(t => `<li>${t}</li>`).join('')}</ul></section>`).join('')}</div>
    <div class="modal-foot center"><button id="btn-close" class="btn-ghost" data-esc>关闭</button></div>`);
  $('#btn-close').onclick = closeModal;
}
