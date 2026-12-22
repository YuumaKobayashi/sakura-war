'use strict';
/* =========================================================
 * store.js —— 本地数据层（"不需要服务器的后端"）
 *
 * 游戏其他部分只通过 STORE 的方法读写数据，不直接碰 localStorage。
 * 以后要接云端，只需要换掉下面的 driver（get / set / del），界面不用动。
 *
 * 存两份数据：
 *   sakura-save  档案：昵称、经验、称号、累计统计、最近 100 局记录、设置
 *   sakura-run   续局存档：正在打的这一局（每个准备阶段自动存）
 * ========================================================= */

const STORE = (() => {
  const SAVE_KEY = 'sakura-save', RUN_KEY = 'sakura-run', FORMAT = 1, MAX_MATCHES = 100;

  // ---------------- 存储驱动 ----------------
  // 浏览器禁用了本地存储（隐私模式等）时退回内存：能正常玩，但关掉页面就没了
  const persistent = (() => {
    try { localStorage.setItem('sakura-test', '1'); localStorage.removeItem('sakura-test'); return true; } catch (e) { return false; }
  })();
  const memory = {};
  const driver = persistent ? {
    get: k => localStorage.getItem(k),
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },   // false = 空间满了
    del: k => localStorage.removeItem(k),
  } : {
    get: k => (k in memory ? memory[k] : null),
    set(k, v) { memory[k] = v; return true; },
    del(k) { delete memory[k]; },
  };

  // 难度越高，一局给的档案经验越多
  const XP_RATE = { easy: .6, normal: 1, hard: 1.5 };

  // ---------------- 清洗 ----------------
  // 导入的文件可能来自别人，记录又会拼进页面，所以只认识的字段才留下，文字去掉 HTML 符号
  const str = (v, n = 24) => String(v == null ? '' : v).replace(/[<>&"'`\\]/g, '').slice(0, n);
  const num = (v, lo = 0, hi = 1e9) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : lo; };
  const int = (v, lo, hi) => Math.round(num(v, lo, hi));
  const arr = (v, n) => Array.isArray(v) ? v.slice(0, n) : [];
  const traitIds = (v, n) => arr(v, n).filter(id => typeof id === 'string' && Object.hasOwn(TRAITS, id));

  // 牌的快照：记录里直接存名字、阵营等，以后改了卡牌表，旧记录照样能显示
  function cleanCard(c) {
    c = c || {};
    const classes = traitIds(c.classes, 2).filter(id => TRAITS[id].type === 'class');
    const faction = Object.hasOwn(TRAITS, c.faction) && TRAITS[c.faction].type === 'faction' ? c.faction : 'star';
    return { id: str(c.id, 8), name: str(c.name, 16), tier: ['B', 'A', 'S'].includes(c.tier) ? c.tier : 'B', cost: int(c.cost, 1, 5),
      faction, classes: classes.length ? classes : ['guard'] };
  }
  function cleanMatch(m) {
    m = m || {};
    return {
      ts: int(m.ts, 0, 1e14), ver: str(m.ver, 12), rank: int(m.rank, 1, 8), round: int(m.round, 1, 200), level: int(m.level, 1, 9),
      mins: int(m.mins, 0, 1e4), xp: int(m.xp, 0, 1e4), star3: int(m.star3, 0, 50),
      diff: Object.hasOwn(XP_RATE, m.diff) ? m.diff : '', slips: arr(m.slips, 6).filter(slipValid),   // 0.7.0 之前的记录没有这两项
      mains: traitIds(m.mains, 4), names: arr(m.names, 8).map(n => str(n, 16)),
      traits: arr(m.traits, 24).filter(t => Array.isArray(t) && Object.hasOwn(TRAITS, t[0])).map(t => [t[0], int(t[1], 0, 20), int(t[2], -1, 2)]),
      board: arr(m.board, 12).map(u => ({ card: cleanCard(u && u.card), star: int(u && u.star, 1, 3), items: arr(u && u.items, 3).filter(id => typeof id === 'string' && Object.hasOwn(ITEMS, id)) })),
      mvp: arr(m.mvp, 5).map(u => ({ card: cleanCard(u && u.card), dmg: int(u && u.dmg, 0, 1e9) })),
      hp: arr(m.hp, 200).map(row => arr(row, 8).map(v => int(v, 0, 100))),
    };
  }
  function cleanTotals(t) {
    t = t || {};
    const o = {};
    for (const k of ['games', 'first', 'top4', 'sumRank', 'rounds', 'mins', 'star3', 'withS', 'trait6', 'streak', 'bestStreak', 'hardFirst']) o[k] = int(t[k], 0, 1e7);
    o.factions = {};
    for (const f of FACTIONS) if (t.factions && t.factions[f.id]) o.factions[f.id] = int(t.factions[f.id], 0, 1e6);
    return o;
  }
  function cleanSettings(s) {
    const on = k => (s[k] === undefined ? true : !!s[k]);
    return { seenRules: !!s.seenRules, speed: [1, 2, 4].includes(s.speed) ? s.speed : 1, volume: s.volume === undefined ? 50 : int(s.volume, 0, 100), music: s.music === undefined ? 50 : int(s.music, 0, 100),
      intro: on('intro'), numbers: on('numbers'), petals: on('petals'), shake: on('shake'), autoPause: on('autoPause'), names: on('names'),
      difficulty: Object.hasOwn(XP_RATE, s.difficulty) ? s.difficulty : '',   // 上次选的难度，空 = 还没选过
      guide: s.guide === undefined ? !s.seenRules : !!s.guide, guideSeen: arr(s.guideSeen, 30).map(x => str(x, 12)) };   // 新手引导：开关、学过的步骤
  }
  function cleanSave(d) {
    d = d || {};
    const p = d.profile || {}, s = d.settings || {};
    return {
      format: FORMAT,
      profile: { name: str(p.name, 8).trim(), xp: int(p.xp, 0, 1e7), title: str(p.title, 20), since: int(p.since, 0, 1e14) || Date.now() },
      totals: cleanTotals(d.totals),
      matches: arr(d.matches, MAX_MATCHES).map(cleanMatch),
      settings: cleanSettings(s),
    };
  }

  // ---------------- 读写 ----------------
  function load() {
    const raw = driver.get(SAVE_KEY);
    if (!raw) return cleanSave(null);
    try { return cleanSave(JSON.parse(raw)); }
    catch (e) { driver.set(SAVE_KEY + '-broken', raw); return cleanSave(null); }   // 坏档另存一份，不直接覆盖
  }
  let data = load();
  function save() {
    while (!driver.set(SAVE_KEY, JSON.stringify(data)) && data.matches.length > 10) {
      data.matches.length = Math.floor(data.matches.length / 2);   // 空间不够：先丢最旧的记录
    }
  }

  // ---------------- 等级 ----------------
  // 等级和称号只是外观，不影响战斗
  const RANK_XP = [120, 90, 75, 60, 40, 30, 20, 10];
  const needXp = lv => 100 + 50 * (lv - 1);
  const MAX_LEVEL = 50;
  function levelOf(xp) {
    let lv = 1;
    while (lv < MAX_LEVEL && xp >= needXp(lv)) { xp -= needXp(lv); lv++; }
    return { level: lv, xp: lv >= MAX_LEVEL ? 0 : xp, need: needXp(lv) };
  }
  const FRAMES = [[20, 'sakura', '樱花框'], [12, 'gold', '鎏金框'], [5, 'silver', '白银框'], [1, 'bronze', '青铜框']];
  const frameOf = lv => FRAMES.find(f => lv >= f[0]);

  // 称号：等级到了或者成就达成就解锁。prog 返回 [当前, 目标]
  const TITLES = [
    { name: '初来乍到', need: '开始游戏', prog: () => [1, 1] },
    { name: '赏樱客', need: '等级达到 3', prog: (t, lv) => [lv, 3] },
    { name: '执铲人', need: '等级达到 6', prog: (t, lv) => [lv, 6] },
    { name: '樱下棋手', need: '等级达到 10', prog: (t, lv) => [lv, 10] },
    { name: '落樱谋士', need: '等级达到 15', prog: (t, lv) => [lv, 15] },
    { name: '千樱之主', need: '等级达到 25', prog: (t, lv) => [lv, 25] },
    { name: '初次登顶', need: '拿到 1 次第一名', prog: t => [t.first, 1] },
    { name: '常胜将军', need: '拿到 10 次第一名', prog: t => [t.first, 10] },
    { name: '逆风执棋', need: '难度选困难，拿到第一名', prog: t => [t.hardFirst, 1] },
    { name: '稳如老树', need: '连续 5 局进前四', prog: t => [t.bestStreak, 5] },
    { name: '三星收藏家', need: '累计合成 5 张 3 星', prog: t => [t.star3, 5] },
    { name: '传说驭者', need: '带着 S 卡拿到第一名', prog: t => [t.withS, 1] },
    { name: '羁绊大师', need: '10 局以 6 人羁绊收场', prog: t => [t.trait6, 10] },
    { name: '樱桃树精', need: '玩满 50 局', prog: t => [t.games, 50] },
  ];
  function titleList() {
    const lv = levelOf(data.profile.xp).level;
    return TITLES.map(t => { const [cur, goal] = t.prog(data.totals, lv); return { name: t.name, need: t.need, cur: Math.min(cur, goal), goal, done: cur >= goal }; });
  }

  // ---------------- 对外接口 ----------------
  return {
    persistent,
    profile() {
      const done = titleList().filter(t => t.done).map(t => t.name), L = levelOf(data.profile.xp);
      return { ...data.profile, ...L, totalXp: data.profile.xp, title: done.includes(data.profile.title) ? data.profile.title : done[0], frame: frameOf(L.level) };
    },
    frames: FRAMES, titles: titleList, levelOf, xpRate: XP_RATE,
    totals: () => data.totals,
    matches: () => data.matches,
    setName(n) { data.profile.name = str(n, 8).trim(); save(); return data.profile.name; },
    setTitle(t) { data.profile.title = str(t, 20); save(); },
    setting(k, v) { if (v !== undefined) { data.settings[k] = v; save(); } return data.settings[k]; },

    resetSettings() { const { seenRules, guide, guideSeen, difficulty } = data.settings; data.settings = cleanSettings({ seenRules, guide, guideSeen, difficulty }); save(); },

    // 记一局。返回这局拿到的经验、升级和新解锁的称号
    recordMatch(m) {
      const before = levelOf(data.profile.xp), had = new Set(titleList().filter(t => t.done).map(t => t.name));
      m.xp = Math.round(((RANK_XP[m.rank - 1] || 0) + m.round * 2 + m.star3 * 15) * (XP_RATE[m.diff] || 1));
      const rec = cleanMatch(m), t = data.totals;
      t.games++; t.sumRank += rec.rank; t.rounds += rec.round; t.mins += rec.mins; t.star3 += rec.star3;
      if (rec.rank === 1) { t.first++; if (rec.board.some(u => u.card.tier === 'S')) t.withS++; if (rec.diff === 'hard') t.hardFirst++; }
      if (rec.rank <= 4) { t.top4++; t.streak++; t.bestStreak = Math.max(t.bestStreak, t.streak); } else t.streak = 0;
      if (rec.traits.some(x => x[2] >= 2)) t.trait6++;
      for (const f of rec.mains) t.factions[f] = (t.factions[f] || 0) + 1;
      data.profile.xp += rec.xp;
      data.matches.unshift(rec);
      if (data.matches.length > MAX_MATCHES) data.matches.length = MAX_MATCHES;
      save();
      const after = levelOf(data.profile.xp);
      return { rec, before, after, newTitles: titleList().filter(x => x.done && !had.has(x.name)).map(x => x.name) };
    },

    // 续局存档
    saveRun(run) { driver.set(RUN_KEY, JSON.stringify(run)); },
    loadRun() {
      try { const r = JSON.parse(driver.get(RUN_KEY)); const big = v => String(v).split('.').slice(0, 2).join('.'); return r && big(r.ver) === big(GAME_VERSION) ? r : null; } catch (e) { return null; }
    },
    clearRun() { driver.del(RUN_KEY); },

    // 备份：导出成一段 JSON；导入会整个替换当前档案
    exportText: () => JSON.stringify({ app: 'sakura-chess', ...data }),
    importText(text) {
      let d;
      try { d = JSON.parse(text); } catch (e) { return { ok: false, why: '这不是有效的存档文件' }; }
      if (!d || d.app !== 'sakura-chess' || !d.profile) return { ok: false, why: '这不是樱铲铲的存档文件' };
      if (d.format > FORMAT) return { ok: false, why: '这份存档来自更新的版本，请先更新游戏' };
      data = cleanSave(d); save();
      return { ok: true, matches: data.matches.length };
    },
    reset() { const keep = data.settings; data = cleanSave(null); data.settings = keep; driver.del(RUN_KEY); save(); },
  };
})();
