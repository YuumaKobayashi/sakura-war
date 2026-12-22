'use strict';
/* =========================================================
 * menu.js —— 菜单类面板：设置、对局中的菜单、退出、卡牌图鉴、更新内容
 * 开关和层级由 layer.js 管
 * ========================================================= */

const openPanel = (id, title, sub, inner, o) => LAYER.open(id, `<div class="rb-box">${layerHead(title, sub)}${inner}</div>`, o);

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
    const L = openPanel('settings', '设置', '改完立刻生效，自动保存', `<div class="rb-body">
      <h4>声音</h4>
      <label class="set-row"><span><b>声音开关</b><small>音乐和音效一起，快捷键 M</small></span><input type="checkbox" class="switch" id="set-sound"></label>
      ${range('music', '音乐', '主界面、准备阶段、战斗各有一段')}
      ${range('volume', '音效')}
      <h4>战斗</h4>
      <div class="set-row"><span><b>战斗速度</b><small>顶栏的 ×1 按钮也能随时切换</small></span><div class="seg" id="set-speed">${[1, 2, 4].map(n => `<button data-v="${n}">×${n}</button>`).join('')}</div></div>
      ${sw('intro', '开战动画', '关掉后，点开始战斗就直接开打')}
      ${sw('numbers', '伤害数字', '技能名和状态提示不受影响')}
      ${sw('autoPause', '切走时自动暂停', '切到别的标签页或最小化时，对局停住等你')}
      ${sw('guide', '新手引导', '打开后从头教一遍，在对局里一步步提示')}
      <h4>画面</h4>
      ${sw('names', '棋子名字', '准备阶段在脚下写出名字')}
      ${sw('petals', '飘落的花瓣', '主界面和棋盘背景里的樱花瓣')}
      ${sw('shake', '屏幕震动', '大招和爆炸时的晃动')}
      <div class="set-row"><span><b>全屏</b><small>按 Esc 退出全屏</small></span><button class="btn-metal" id="set-full"></button></div>
      <div class="set-foot"><button class="btn-ghost" id="set-reset">恢复默认设置</button></div></div>`, { refresh: () => fill() });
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
    L.el.querySelectorAll('[data-k]').forEach(i => { i.onchange = () => { STORE.setting(i.dataset.k, i.checked); if (i.dataset.k === 'guide' && i.checked) GUIDE.restart(); SFX.play('click'); }; });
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
const menuItem = (id, icon, name, meta = '') => `<button class="ti-item" id="${id}"><span data-icon="${icon}"></span><b>${name}</b><small>${meta}</small></button>`;
// 方向键在一列按钮里上下走，回车确认（回车由浏览器的按钮焦点处理）
function arrowNav(e, list) {
  const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key], i = list.indexOf(document.activeElement);
  if (!d || !list.length) return;
  e.preventDefault(); list[i < 0 ? 0 : (i + d + list.length) % list.length].focus();
}
const MENU = {
  open() {
    if (TITLE.on || !isLive()) return;
    const rank = game.alive().length;
    const L = openPanel('menu', '暂停', `第 ${game.round} 回合 · 生命 ${game.human.hp}`, `<div class="rb-body">
      <button class="btn-primary" id="mn-go"><em>继续</em></button>
      <div class="mn-grid">${menuItem('mn-set', 'mech', '设置')}${menuItem('mn-rules', 'book', '规则')}${menuItem('mn-codex', 'cards', '图鉴')}${menuItem('mn-profile', 'person', '档案')}</div>
      <hr>
      ${menuItem('mn-give', 'flag', '认输', `按第 ${rank} 名结算`)}
      ${menuItem('mn-home', 'home', '回到主界面', '这一局先放着')}
      ${menuItem('mn-quit', 'exit', '退出游戏', '下次接着打')}</div>`, {
      onKey: e => { if (e.key.toLowerCase() === 'p' && !e.repeat) L.close(); else arrowNav(e, [...L.el.querySelectorAll('.rb-body button')]); },
      onClose: () => setPaused(false),   // 关掉菜单就是接着打，哪怕之前按过暂停
    });
    if (!L) return;
    const on = (id, f) => { L.el.querySelector(id).onclick = f; };
    on('#mn-go', L.close); on('#mn-set', () => SETTINGS.open()); on('#mn-rules', () => RULES.open()); on('#mn-codex', () => CODEX.open()); on('#mn-profile', () => PROFILE.open());
    on('#mn-give', () => confirmBox({ title: '认输？', text: `这一局会按第 ${rank} 名结算并记进战绩，不能反悔。`, ok: '认输', cancel: '再打一会', onOk() { L.close(); game.surrender(); } }));
    on('#mn-home', () => { L.close(); TITLE.show(); });
    on('#mn-quit', quitGame);
    L.el.querySelector('#mn-go').focus();
  },
};

// ---------------- 退出游戏 ----------------
// 网页只有在这个标签页没有跳转过时才能自己关掉（双击 index.html 打开的就可以）。关不掉就停在告别页，告诉玩家可以手动关了
function quitGame() {
  if (isLive() && game.phase === 'prep') STORE.saveRun(game.serialize());
  const run = STORE.loadRun();
  const text = !STORE.persistent ? '这个浏览器不允许保存数据，退出后，这一局和战绩都会丢失。'
    : run ? `进度停在第 ${run.round} 回合的准备阶段，已经存好。下次打开点“继续对局”接着打。` : '战绩和设置都已经存好。';
  confirmBox({ title: '退出游戏？', text, ok: '退出', onOk() {
    LAYER.closeAll(); TITLE.show();
    const L = LAYER.open('bye', `<div class="bye"><h2>下次见</h2><p>${STORE.persistent ? '都存好了，' : ''}这个标签页可以直接关掉。</p><button class="btn-ghost">回到主界面</button></div>`);
    L.el.querySelector('button').onclick = L.close;
    window.close();
  } });
}

// ---------------- 卡牌图鉴 ----------------
const CODEX = (() => {
  let fac = FACTIONS[0].id, tier = '', cls = '';
  function open() {
    const L = openPanel('codex', '卡牌图鉴', `全部 ${CARDS.length} 张。每局只会随机抽出其中一部分`, `<div class="rb-main"><nav class="rb-nav"></nav><div class="rb-body"></div></div>`);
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
  ['0.7.0', ['御签：第 4、10、17 回合各求一次签，三支里挑一支，效果持续整局', '开局可以选难度：简单、普通、困难。AI 不会多拿钱，只是打法不同', '提前知道对手：准备阶段，对面半场会显示这回合对手的阵容；点左边的玩家可以看别人的', '站位天赋：每个职业有一种站法会得到加成，生效时棋子旁边亮起徽记；拖动时能预览', '棋子重新画过，每个名字长得都不一样，脚下写着名字；指着商店里的牌，手里同名的棋子会亮', '打到 22 秒进入加时：伤害越来越高，治疗和护盾减半，很少再有平局', '前中期扣血变多，野怪变强，不会连着碰到同一个对手', '重新调过羁绊的数值', '规则变了，旧版本没打完的对局不能继续；战绩和设置都还在']],
  ['0.6.0', ['新手引导：第一局边打边教，讲的时候倒计时停着等你；设置里可以重新打开', '音乐重写成日式：主界面是《樱花》，准备阶段是筝和笛，战斗是太鼓和三味线', '音效也换成了日式乐器，开战前打拍子木', '买牌、合成、升级、羁绊生效、掉血都有了动画和声音', '用模拟对局重调平衡：羁绊、技能、传说卡之间的差距缩小了', '修正：窗口宽 1280 左右时，选秀的牌会挤出屏幕', '数值变了，旧版本没打完的对局不能继续']],
  ['0.5.3', ['顶栏新增暂停键（P）：时间停住，画面不挡', '菜单里可以认输、退出游戏，主界面也能退出', '面板不再互相叠在一起：同时只显示最上面一层，打开时对局停住', '选秀时收起商店，不再把底栏挤出屏幕；装备栏一直看得到', '窗口小的时候，整个界面会跟着缩小', '修正：按住空格会一路跳过战斗、Ctrl+F 会买经验']],
  ['0.5.2', ['新增背景音乐：主界面、准备阶段、战斗各一段', '音乐和音效可以分开调音量，M 键一起静音']],
  ['0.5.1', ['新增主界面，打开游戏不再直接进对局', '新增设置：音量、战斗速度、开战动画、伤害数字、花瓣、屏幕震动、全屏', '新增卡牌图鉴', '对局中按 Esc 打开菜单，可以随时回到主界面']],
  ['0.5.0', ['18 个羁绊都有了特殊效果：4 个解锁，6 个强化', '30 张牌有了自己的名字和专属技能', '新增个人档案、对战记录，中途关掉网页可以接着打']],
  ['0.4', ['技能扩到 15 种，每个职业两种', '新的界面和战斗镜头', '游戏定名樱铲铲']],
];
function showChangelog() {
  openModal({ title: '更新内容', body: `<div class="log-list">${CHANGELOG.map(([v, list]) => `<section><h3>v${v}</h3><ul class="rb-list">${list.map(t => `<li>${t}</li>`).join('')}</ul></section>`).join('')}</div>` });
}
