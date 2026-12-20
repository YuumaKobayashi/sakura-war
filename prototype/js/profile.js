'use strict';
/* =========================================================
 * profile.js —— 个人档案：生涯统计、对战记录、称号、存档备份
 * 从主界面或对局菜单打开；对局中打开会暂停计时。数据都来自 STORE（store.js）。
 * ========================================================= */

// 盖在最上层的整页面板共用：对局中打开时暂停，关掉后恢复
const PAUSE = { n: 0 };
function pauseGame() { if (game && PAUSE.n++ === 0) game.update = () => {}; }
function resumeGame() { if (game && PAUSE.n > 0 && --PAUSE.n === 0) delete game.update; }

function avatarHTML(p, cls = '') {
  return `<span class="pf-av frame-${p.frame[1]} ${cls}">${iconSVG('sakura')}<b>${(p.name || '你').slice(0, 1)}</b></span>`;
}

// 一局的回顾：终局弹窗和对战记录共用。rec 的格式见 store.js 的 cleanMatch
function hpChartSVG(rec) {
  const hist = rec.hp, W = 560, H = 210, P = 30;
  if (hist.length < 2) return '<p class="sub">没有数据</p>';
  const n = hist.length - 1;
  const x = i => P + (W - P * 1.5) * i / n;
  const y = v => (H - P) - (H - P * 1.6) * Math.max(0, v) / CONFIG.startHp;
  const line = id => {
    const pts = [];
    for (let i = 0; i < hist.length; i++) { pts.push([x(i), y(hist[i][id])]); if (hist[i][id] <= 0) break; }
    return `<polyline points="${pts.map(q => q.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${AV_COLORS[id]}" stroke-width="${id ? 1.4 : 3}" opacity="${id ? .5 : 1}" stroke-linejoin="round" stroke-linecap="round"/>`;
  };
  const lines = hist[0].map((_, i) => hist[0].length - 1 - i).map(line).join('');   // 自己的线最后画，压在最上面
  const grid = [0, 25, 50, 75, 100].map(v => `<line x1="${P}" x2="${W - P / 2}" y1="${y(v)}" y2="${y(v)}"/><text x="${P - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const xt = hist.map((_, i) => i % 5 === 0 ? `<text x="${x(i)}" y="${H - P + 16}" text-anchor="middle">${i}</text>` : '').join('');
  return `<svg class="hp-chart" viewBox="0 0 ${W} ${H}">${grid}${xt}${lines}</svg>`;
}
const rankColor = r => r === 1 ? '#ffcf6a' : r <= 4 ? '#cfe1ff' : '#b8ac95';
const rankWord = r => r === 1 ? '登顶' : r <= 4 ? '前四' : '止步';
function recapHTML(rec) {
  const maxD = rec.mvp.length ? rec.mvp[0].dmg || 1 : 1;
  const mini = c => `<span class="mini tier-${c.tier}" style="background-image:url(${cardArtURL(c, 120, 120)})"></span>`;
  return `<div class="over-grid">
      <div class="over-box"><h4>生命曲线</h4>${hpChartSVG(rec)}<div class="chart-legend">${rec.names.map((n, i) => `<span style="--c:${AV_COLORS[i]}" class="${i ? '' : 'me'}">${n}</span>`).join('')}</div></div>
      <div class="over-box"><h4>整局输出最高</h4>${rec.mvp.map(m => `<div class="st-row">${mini(m.card)}
        <div class="st-bars"><div class="st-name">${m.card.name}</div><div class="st-bar dealt"><i style="width:${m.dmg / maxD * 100}%"></i><span>${fmt(m.dmg)}</span></div></div></div>`).join('') || '<p class="sub">没有数据</p>'}</div>
    </div>
    <h4 class="fb-title">最后的阵容</h4>
    <div class="final-board">${rec.board.map(u => `<div class="fb">${mini(u.card)}<b>${u.card.name}</b><em>${starsText(u.card, u.star)}</em>${u.items.length ? `<div class="fb-items">${u.items.map(id => itemGemHTML(id, 'xs')).join('')}</div>` : ''}</div>`).join('') || '<p class="sub">场上没有棋子</p>'}</div>
    ${rec.traits.length ? `<div class="recap-traits">${rec.traits.map(([id, n, lvl]) => `<span class="l${lvl}">${tgHTML(id)}<em>${n}</em></span>`).join('')}</div>` : ''}`;
}

const PROFILE = (() => {
  let layer = null, tab = 'career', detail = null;
  const TABS = [['career', '生涯'], ['matches', '对战记录'], ['titles', '称号'], ['data', '存档']];
  const when = ts => { const d = new Date(ts), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  const mainsHTML = m => m.mains.map(id => tgHTML(id)).join('');

  const VIEWS = {
    career() {
      const p = STORE.profile(), t = STORE.totals(), ms = STORE.matches();
      const avg = t.games ? (t.sumRank / t.games).toFixed(2) : '—', pct = n => t.games ? Math.round(n / t.games * 100) + '%' : '—';
      const dist = Array.from({ length: 8 }, (_, i) => ms.filter(m => m.rank === i + 1).length), maxR = Math.max(1, ...dist);
      const favs = Object.entries(t.factions).sort((a, b) => b[1] - a[1]).slice(0, 5), maxF = favs.length ? favs[0][1] : 1;
      const next = STORE.frames.slice().reverse().find(f => f[0] > p.level);
      const tile = (k, v, s = '') => `<div class="pf-tile"><span>${k}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`;
      return `<div class="pf-head">${avatarHTML(p, 'big')}
          <div class="pf-id"><label>昵称<input id="pf-name" maxlength="8" placeholder="你" value="${p.name}" spellcheck="false"></label>
            <div class="pf-title">${p.title}</div></div>
          <div class="pf-lv"><div><b>Lv.${p.level}</b><span>${p.xp} / ${p.need} 经验</span></div>
            <div class="pf-bar"><i style="width:${Math.min(100, p.xp / p.need * 100)}%"></i></div>
            <small>等级只解锁称号和头像框，不影响战斗${next ? `。${next[0]} 级换成${next[2]}` : ''}</small></div></div>
        <div class="pf-tiles">${tile('总局数', t.games, t.mins ? `共 ${t.mins >= 60 ? (t.mins / 60).toFixed(1) + ' 小时' : t.mins + ' 分钟'}` : '')}${tile('平均名次', avg)}${tile('前四率', pct(t.top4), t.bestStreak > 1 ? `最长连续 ${t.bestStreak} 局` : '')}${tile('登顶', t.first, t.games ? pct(t.first) : '')}${tile('合成 3 星', t.star3)}</div>
        ${t.games ? `<div class="pf-cols">
          <div class="over-box"><h4>名次分布<small>最近 ${ms.length} 局</small></h4>
            <div class="pf-dist">${dist.map((n, i) => `<div class="${i < 4 ? 'top' : ''}" data-tip="第 ${i + 1} 名：${n} 局（${Math.round(n / ms.length * 100)}%）">${n ? `<em>${n}</em><i style="height:${Math.round(n / maxR * 104)}px"></i>` : ''}<span>${i + 1}</span></div>`).join('')}</div></div>
          <div class="over-box"><h4>常用偏好阵营</h4>
            <div class="pf-favs">${favs.map(([id, n]) => `<div data-tip="${TRAITS[id].name}：选过 ${n} 次">${tgHTML(id)}<span><i style="width:${n / maxF * 100}%"></i></span><em>${n}</em></div>`).join('')}</div></div>
        </div>` : '<p class="pf-empty">还没有打完的对局。打完一局后，战绩会出现在这里。</p>'}`;
    },
    matches() {
      const ms = STORE.matches();
      if (detail != null && ms[detail]) {
        const m = ms[detail];
        return `<div class="pf-detail"><button class="btn-ghost" id="pf-back">‹ 返回列表</button>
          <div class="pf-dhead"><b style="color:${rankColor(m.rank)}">第 ${m.rank} 名</b><span>${when(m.ts)} · ${m.round} 回合 · ${m.level} 级${m.mins ? ` · ${m.mins} 分钟` : ''} · +${m.xp} 经验 · 版本 ${m.ver}</span><span>${mainsHTML(m)}</span></div>
          <div class="over">${recapHTML(m)}</div></div>`;
      }
      detail = null;
      if (!ms.length) return '<p class="pf-empty">还没有打完的对局。中途放弃的不会记录。</p>';
      return `<p class="rb-note">只保留最近 100 局，点开可以看当时的阵容和生命曲线。更早的对局仍计入生涯统计。</p><div class="pf-list">${ms.map((m, i) => `
        <button data-i="${i}" style="--rc:${rankColor(m.rank)}"><b class="rk">${m.rank}</b>
          <span class="mt"><em>${rankWord(m.rank)}</em><small>${when(m.ts)}</small></span>
          <span class="mn">${mainsHTML(m)}</span>
          <span class="bd">${m.board.slice(0, 9).map(u => `<span class="mini tier-${u.card.tier}" style="background-image:url(${cardArtURL(u.card, 120, 120)})"></span>`).join('')}</span>
          <span class="rd">${m.round} 回合<small>${m.level} 级</small></span></button>`).join('')}</div>`;
    },
    titles() {
      const cur = STORE.profile().title;
      return `<p class="rb-lead">达成条件就解锁，点一下就能戴上。称号会显示在玩家列表里。</p><div class="pf-titles">${STORE.titles().map(t => `
        <button ${t.done ? '' : 'disabled'} class="${t.name === cur ? 'on' : ''}" data-t="${t.name}"><b>${t.name}</b><span>${t.need}</span><em>${t.done ? (t.name === cur ? '使用中' : '已解锁') : `${t.cur} / ${t.goal}`}</em></button>`).join('')}</div>`;
    },
    data() {
      return `<p class="rb-lead">所有数据都存在<b>这台电脑的这个浏览器</b>里，不会上传到任何地方。</p>
        ${STORE.persistent ? '' : '<p class="pf-warn">当前浏览器不允许保存数据（可能是隐私模式），关掉页面后记录会消失。</p>'}
        <ul class="rb-list"><li>清除浏览器数据、换浏览器、换电脑，或者换了打开游戏的网址，都看不到原来的记录。</li>
          <li>想带走或留个备份，就导出成文件，再到新的地方导入。</li>
          <li>正在打的这一局会自动保存，关掉网页后可以接着打。</li></ul>
        <div class="pf-actions"><button class="btn-metal" id="pf-export">导出存档</button><button class="btn-metal" id="pf-import">导入存档</button><button class="btn-ghost" id="pf-reset">清空全部记录</button>
          <input type="file" id="pf-file" accept=".json,application/json" hidden></div>
        <p id="pf-msg" class="rb-note"></p>`;
    },
  };

  function render() {
    layer.querySelector('.rb-nav').innerHTML = TABS.map(([id, n]) => `<button class="${id === tab ? 'on' : ''}" data-id="${id}">${n}</button>`).join('');
    const body = layer.querySelector('.rb-body');
    body.innerHTML = VIEWS[tab](); body.scrollTop = 0; hideTip();
    layer.querySelectorAll('.rb-nav button').forEach(b => { b.onclick = () => { tab = b.dataset.id; detail = null; render(); }; });
    const on = (sel, f) => body.querySelectorAll(sel).forEach(el => { el.onclick = () => f(el); });
    body.querySelectorAll('[data-tip]').forEach(el => bindTip(el, () => `<div class="tip-sec">${el.dataset.tip}</div>`));
    on('.pf-list button', el => { detail = +el.dataset.i; render(); });
    on('#pf-back', () => { detail = null; render(); });
    on('.pf-titles button', el => { STORE.setTitle(el.dataset.t); render(); });
    const name = body.querySelector('#pf-name');
    if (name) name.onchange = () => {
      const v = STORE.setName(name.value);
      if (game && game.human) game.human.name = v || '你';
      render();
    };
    on('#pf-export', exportFile);
    on('#pf-import', () => body.querySelector('#pf-file').click());
    on('#pf-reset', el => {   // 点两次才清
      if (!el.dataset.sure) { el.dataset.sure = 1; el.textContent = '再点一次，确认清空'; el.classList.add('danger'); return; }
      STORE.reset(); if (game && game.human) game.human.name = '你'; render(); msg('已清空');
    });
    const file = body.querySelector('#pf-file');
    if (file) file.onchange = async () => {
      const f = file.files[0]; if (!f) return;
      if (f.size > 8e6) { msg('文件太大，不像是存档', true); return; }
      const text = await f.text();
      const box = layer.querySelector('#pf-msg'), b = document.createElement('button');
      box.className = 'rb-note'; box.textContent = '导入会替换当前的全部记录。';
      b.className = 'btn-ghost inline'; b.textContent = '确认导入'; box.appendChild(b);
      b.onclick = () => { const r = STORE.importText(text); if (r.ok) { SFX.setVolume(STORE.setting('volume')); game.speed = STORE.setting('speed'); if (game.human) game.human.name = STORE.profile().name || '你'; } render(); msg(r.ok ? `导入成功，共 ${r.matches} 局记录` : r.why, !r.ok); };
    };
  }
  function msg(t, bad) { const m = layer && layer.querySelector('#pf-msg'); if (m) { m.textContent = t; m.className = bad ? 'pf-warn' : 'pf-ok'; } }
  function exportFile() {
    const d = new Date(), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([STORE.exportText()], { type: 'application/json' }));
    a.download = `樱铲铲存档-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    msg('已导出，文件在浏览器的下载文件夹里');
  }

  function onKey(e) { e.stopImmediatePropagation(); if (e.key === 'Escape') close(); }   // 打开期间不触发游戏快捷键
  function open(which = 'career') {
    if (layer) return;
    tab = which; detail = null; hideTip(); pauseGame();
    layer = document.createElement('div'); layer.id = 'profile';
    layer.innerHTML = `<div class="rb-box"><div class="rb-head"><h2>个人档案</h2><p>只存在本机</p><button class="rb-skip">关闭</button></div>
      <div class="rb-main"><nav class="rb-nav"></nav><div class="rb-body"></div></div></div>`;
    document.body.appendChild(layer);
    layer.querySelector('.rb-skip').onclick = close;
    layer.onclick = e => { if (e.target === layer) close(); };
    window.addEventListener('keydown', onKey, true);
    render();
  }
  function close() {
    if (!layer) return;
    const f = document.activeElement; if (f && f.id === 'pf-name') f.blur();   // 让昵称先存下来
    layer.remove(); layer = null; hideTip();
    window.removeEventListener('keydown', onKey, true);
    resumeGame();
    if (game && game.phase !== 'setup') renderUI();
    document.dispatchEvent(new Event('profile-closed'));
  }
  return { open, close };
})();
