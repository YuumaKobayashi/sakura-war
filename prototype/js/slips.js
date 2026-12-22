'use strict';
/* =========================================================
 * slips.js —— 御签：第 4、10、17 回合每人求一次签，三支里挑一支，效果持续整局
 *
 * 每支签：
 *   tier   1 小吉（第 4 回合）、2 中吉（第 10 回合）、3 大吉（第 17 回合）
 *   text   说明。带参数的签（纹章）是函数，参数是阵营 id
 *   ok     现在能不能抽到（不写就是总能）
 *   take   选中那一刻的效果：给金币、给牌、给装备……
 *   round  之后每回合开始时的效果
 *   buff   开战时加给每个棋子的属性，写法和羁绊的 buffs 一样
 *   team   开战时加给整支队伍的特效（battle.js 里的 this.team）
 *   ai     AI 觉得它值多少，由模拟里拿到它的平均名次调出来
 * 玩家身上存的是字符串：'id' 或 'id:参数'，见 slipOf
 * ========================================================= */

const SLIP_ROUNDS = { 4: 1, 10: 2, 17: 3 };   // 回合 → 哪一档
const SLIP_TIERS = { 1: { name: '小吉', color: '#e0b27a' }, 2: { name: '中吉', color: '#cfe1ff' }, 3: { name: '大吉', color: '#ffcf6a' } };

// 从卡池里拿牌给玩家。备战席放不下就折成金币
function slipGive(p, g, card, star = 1) {
  const n = Math.pow(3, star - 1), k = p.freeBenchIndex();
  for (let i = 0; i < n; i++) g.pool.take(card.id);
  if (k < 0) {
    const v = sellValueOf(card, star);
    p.gold += v; g.pool.give(card.id, n);
    if (p.isHuman) g.log(`备战席满了，${card.name} 折成 ${v} 金`);
    return;
  }
  p.units.push({ uid: UID++, card, star, items: [], pos: { type: 'bench', i: k } });
  p.checkMerge(card.id);
}
// 卡池里还剩至少 n 份的牌，优先偏好阵营
function slipDraw(p, g, tier, n = 1) {
  const all = g.pool.byTier[tier].filter(c => g.pool.remaining[c.id] >= n), mine = all.filter(c => p.mains.includes(c.faction));
  return Rand.pick(mine.length ? mine : all) || null;
}
const slipComps = (p, n) => { for (let i = 0; i < n; i++) p.items.push(Rand.pick(COMPONENTS).id); };
const slipFull = (p, n) => { for (let i = 0; i < n; i++) p.items.push(combineItems(Rand.pick(COMPONENTS).id, Rand.pick(COMPONENTS).id)); };
// 能直接升 2 星的棋子：另外两张要从卡池里真的拿得出来，不能多变出牌来
const oneStars = (p, g) => p.boardUnits().filter(u => u.star === 1 && CONFIG.maxStar[u.card.tier] > 1 && g.pool.remaining[u.card.id] >= 2).sort((a, b) => b.card.cost - a.card.cost);

const SLIPS = {
  // ---- 小吉 ----
  gold1:  { tier: 1, name: '开门见喜', icon: 'coin', text: '立刻得到 10 金', take: p => { p.gold += 10; }, ai: 6 },
  bank:   { tier: 1, name: '聚宝', icon: 'cherry', text: '利息上限从 5 提高到 8', take: p => { p.interestCap = 8; }, ai: 4 },
  study:  { tier: 1, name: '早课', icon: 'book', text: '立刻得到 6 点经验，之后每回合多 1 点', take: p => p.addXp(6), round: p => p.addXp(1), ai: 6 },
  reroll: { tier: 1, name: '试手气', icon: 'refresh', text: '每回合第一次刷新免费', take: p => { p.freeRolls = 1; }, round: p => { p.freeRolls = 1; }, ai: 6 },
  smith1: { tier: 1, name: '匠人', icon: 'sword', text: '立刻得到 2 个装备部件和 4 金', take: p => { slipComps(p, 2); p.gold += 4; }, ai: 6 },
  twin:   { tier: 1, name: '故交', icon: 'person', text: '立刻得到一张 2 星凡品，优先从偏好阵营里出', ok: (p, g) => !!slipDraw(p, g, 'B', 3), take: (p, g) => slipGive(p, g, slipDraw(p, g, 'B', 3), 2), ai: 6 },
  petal1: { tier: 1, name: '樱甲', icon: 'sakura', text: '全队开局获得护盾：80 点，每过一回合再多 10 点', buff: (u, p) => ({ shield: 80 + 10 * (p.round || 0) }), ai: 6 },
  front:  { tier: 1, name: '坚阵', icon: 'guard', text: '站在前两排的棋子，护甲和魔抗 +22', buff: u => (u.pos.r <= 1 ? { armor: 22, mr: 22 } : {}), ai: 6 },
  back:   { tier: 1, name: '后劲', icon: 'marksman', text: '站在后两排的棋子，攻击和技能强度 +14%', buff: u => (u.pos.r >= 2 ? { atkPct: .14, spellPct: .14 } : {}), ai: 6 },

  // ---- 中吉 ----
  crest:  { tier: 2, name: '纹章', icon: id => id, text: id => `${TRAITS[id].name}的羁绊人数 +1（场上至少要有 1 个${TRAITS[id].name}棋子），并得到 6 金`, args: p => p.mains,
            take: (p, g, id) => { p.emblems[id] = (p.emblems[id] || 0) + 1; p.gold += 6; }, ai: 7 },
  smith2: { tier: 2, name: '良匠', icon: 'sword', text: '立刻得到 1 件成装和 1 个部件', take: p => { slipFull(p, 1); slipComps(p, 1); }, ai: 6 },
  bounty: { tier: 2, name: '赏金', icon: 'coin', text: '之后每赢一场多得 3 金，每输一场多得 2 金', ai: 6 },
  leech:  { tier: 2, name: '饮血', icon: 'heart', text: '全队吸血 +15%', buff: () => ({ lifesteal: .15 }), ai: 6 },
  swift:  { tier: 2, name: '疾风', icon: 'bow', text: '全队攻速 +18%', buff: () => ({ asPct: .18 }), ai: 6 },
  spring: { tier: 2, name: '灵泉', icon: 'ocean', text: '全队初始法力 +25', buff: () => ({ manaStart: 25 }), ai: 6 },
  order:  { tier: 2, name: '名帖', icon: 'cards', text: '立刻得到 3 张珍品，优先从偏好阵营里出', ok: (p, g) => !!slipDraw(p, g, 'A'), take: (p, g) => { for (let i = 0; i < 3; i++) { const c = slipDraw(p, g, 'A'); if (c) slipGive(p, g, c); } }, ai: 6 },
  mend:   { tier: 2, name: '回春', icon: 'forest', text: '立刻回复 15 点生命，之后每赢一场再回 2 点', take: p => p.healHp(15), ai: 5 },
  iron:   { tier: 2, name: '金汤', icon: 'chain', text: '全队护甲和魔抗 +15', buff: () => ({ armor: 15, mr: 15 }), ai: 6 },

  // ---- 大吉 ----
  seat:   { tier: 3, name: '添座', icon: 'person', text: '场上可以多放 1 个棋子', take: p => { p.extraSeats += 1; }, ai: 8 },
  gold3:  { tier: 3, name: '满堂金', icon: 'coin', text: '立刻得到 45 金', take: p => { p.gold += 45; }, ai: 7 },
  legend: { tier: 3, name: '传说引', icon: 'crown', text: '立刻得到一张传说牌和 10 金', ok: (p, g) => g.pool.byTier.S.some(c => g.pool.remaining[c.id] > 0),
            take: (p, g) => { const c = slipDraw(p, g, 'S'); if (c) slipGive(p, g, c); p.gold += 10; }, ai: 7 },
  bless:  { tier: 3, name: '点星', icon: 'star', text: '场上费用最高的 3 个 1 星棋子直接升到 2 星（传说牌、卡池里不够合成的除外）', ok: (p, g) => oneStars(p, g).length >= 2,
            take: (p, g) => { for (const u of oneStars(p, g).slice(0, 3)) if (p.units.includes(u) && u.star === 1 && g.pool.remaining[u.card.id] >= 2) { g.pool.take(u.card.id); g.pool.take(u.card.id); u.star = 2; p.checkMerge(u.card.id); } }, ai: 7 },
  smith3: { tier: 3, name: '神工', icon: 'mech', text: '立刻得到 3 件成装', take: p => slipFull(p, 3), ai: 7 },
  fury:   { tier: 3, name: '破竹', icon: 'fire', text: '全队攻击和技能强度 +16%', buff: () => ({ atkPct: .16, spellPct: .16 }), ai: 7 },
  phoenix: { tier: 3, name: '涅槃', icon: 'priest', text: '每场战斗最先阵亡的 1 名友军，以 60% 生命复活', team: t => { const r = t.revive; t.revive = r ? { n: r.n + 1, pct: Math.max(r.pct, .6) } : { n: 1, pct: .6 }; }, ai: 7 },
  storm:  { tier: 3, name: '樱吹雪', icon: 'sakura', text: '战斗中每 5 秒，花瓣扫过全场，所有敌人受到 230 点魔法伤害', team: t => { t.petal = { dmg: 230 }; }, ai: 7 },
  resolve: { tier: 3, name: '背水', icon: 'swords', text: '你的生命每少 10 点，全队攻击和生命 +3%', buff: (u, p) => { const k = .03 * Math.floor((CONFIG.startHp - Math.max(0, p.hp)) / 10); return { atkPct: k, hpPct: k }; }, ai: 7 },
};
for (const id in SLIPS) SLIPS[id].id = id;

const _slip = {};
// 'crest:fire' → { ...签的定义, key, title, desc, icon }
function slipOf(key) {
  if (_slip[key]) return _slip[key];
  const [id, arg] = key.split(':'), s = SLIPS[id];
  return (_slip[key] = { ...s, key, arg, title: arg ? `${TRAITS[arg].name}${s.name}` : s.name, desc: typeof s.text === 'function' ? s.text(arg) : s.text, icon: typeof s.icon === 'function' ? s.icon(arg) : s.icon });
}
const slipValid = key => { if (typeof key !== 'string') return false; const [id, arg] = key.split(':'); return Object.hasOwn(SLIPS, id) && (SLIPS[id].args ? Object.hasOwn(TRAITS, arg) : arg === undefined); };

// 抽三支不同的签。skip：刚才已经看过的，换一批时不再出现
function drawSlips(p, g, tier, skip = []) {
  const pool = [];
  for (const s of Object.values(SLIPS)) {
    if (s.tier !== tier || (s.ok && !s.ok(p, g))) continue;
    if (s.args) pool.push(...s.args(p).map(a => `${s.id}:${a}`)); else pool.push(s.id);
  }
  const fresh = pool.filter(k => !skip.includes(k)), out = [];
  for (const k of [...Rand.shuffle(fresh), ...Rand.shuffle(pool.filter(k => skip.includes(k)))]) {
    if (out.length < 3 && !out.some(x => x.split(':')[0] === k.split(':')[0])) out.push(k);   // 两个阵营的纹章不同时出现
  }
  return out;
}
function takeSlip(p, g, key) {
  const s = slipOf(key);
  p.slips.push(key);
  if (s.take) s.take(p, g, s.arg);
}
function aiSlipScore(p, key) {
  const s = slipOf(key);
  let v = s.ai;
  if (s.id === 'crest') { const n = p.traits().find(t => t.trait.id === s.arg); v += !n ? -6 : n.trait.levels.includes(n.count + 1) ? 4 : 0; }
  if (s.id === 'mend') v += p.hp <= 45 ? 4 : 0;
  if (s.id === 'resolve') v += p.hp <= 40 ? 3 : p.hp >= 70 ? -3 : 0;
  return v + Rand.fn() * 2;
}
