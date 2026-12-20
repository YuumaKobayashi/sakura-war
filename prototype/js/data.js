'use strict';
/* =========================================================
 * data.js —— 全局配置、羁绊、技能、卡牌数据
 * 现在的卡牌是程序按固定种子生成的占位牌，
 * 以后换成你自己设计的卡牌表即可（字段保持一致）。
 * ========================================================= */

// ---------------- 随机数工具 ----------------
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeRand(fn) {
  return {
    fn,
    int(a, b) { return a + Math.floor(fn() * (b - a + 1)); },
    chance(p) { return fn() < p; },
    pick(arr) { return arr[Math.floor(fn() * arr.length)]; },
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(fn() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    },
    weighted(items, wf) {
      let total = 0;
      for (const it of items) total += wf(it);
      if (total <= 0) return null;
      let r = fn() * total;
      for (const it of items) { r -= wf(it); if (r < 0) return it; }
      return items[items.length - 1];
    },
  };
}
const Rand = makeRand(Math.random);

// ---------------- 全局配置（数值都可以在这里调） ----------------
const CONFIG = {
  tierTotals: { B: 366, A: 72, S: 10 },          // 总卡池
  matchCount: { B: [90, 100], A: [30, 40], S: [2, 4] }, // 每局出现数量范围
  copies: { B: 9, A: 5, S: 1 },                  // 共享卡池中每种牌的份数
  maxStar: { B: 3, A: 2, S: 1 },                 // 品质决定星级上限（份数刚好够一个人做到上限）
  minPerClass: 6,                                 // 每局每个职业至少出现几张
  shopSize: 5,
  // 商店概率：等级 -> [B, A, S]（百分比）
  shopOdds: {
    1: [100, 0, 0], 2: [100, 0, 0], 3: [100, 0, 0],
    4: [80, 20, 0], 5: [80, 20, 0],
    6: [60, 38, 2], 7: [60, 38, 2],
    8: [40, 52, 8], 9: [40, 52, 8],
  },
  mainFactionCount: 2,      // 偏好阵营数量（代码里叫 mains）
  mainFactionChance: 0.6,   // 商店格子从偏好阵营出牌的概率
  refreshCost: 2,
  focusExtraCost: 1,        // 定向刷新（只出某个阵营/职业）额外多花的金币
  focusOwnedWeight: 5,      // 定向刷新时，你手里还没到 3 星的 B 卡出现概率 ×5（追 3 星用）
  xpCost: 4, xpPerBuy: 4, xpPerRound: 2,
  levelXp: { 1: 2, 2: 4, 3: 6, 4: 10, 5: 20, 6: 36, 7: 56, 8: 80 }, // 当前等级升到下一级所需经验
  maxLevel: 9, startLevel: 2,   // 从 2 级开局；第 1 回合不发经验
  startHp: 100,
  baseIncome: 5, interestStep: 10, maxInterest: 5, winGold: 1,
  streakBonus: [[5, 3], [3, 2], [2, 1]],          // 连胜/连败 >= n 回合时额外金币
  benchSize: 8,
  boardCols: 7, rowsPerSide: 4,   // 六边形格：每方 4 行 × 7 列
  prepTime: 40,          // 准备阶段秒数
  battleTimeLimit: 30,   // 战斗超时秒数（超时算平局，双方都扣血）
  itemSlots: 3,          // 每个棋子最多带几件装备
};

// 卖牌：1 星全额退；2 星及以上 = 合成用的牌总价 − 1
function sellValueOf(card, star) { return card.cost * Math.pow(3, star - 1) - (star > 1 ? 1 : 0); }
// 卡牌 / 野怪的主色
function cardColor(card) { return card.color || TRAITS[card.faction].color; }

const STAR_MULT = [1, 1.8, 3.24];        // 星级对生命、攻击的倍率
const SKILL_STAR_MULT = [1, 1.6, 2.6];   // 星级对技能数值的倍率
const TIER_INFO = {
  B: { color: '#8a8173', dmg: 0 },
  A: { color: '#3f6fa8', dmg: 1 },
  S: { color: '#c9932a', dmg: 2 },
};
const COL_ORDER = [3, 2, 4, 1, 5, 0, 6];  // AI 摆放时从中间往两边

// ---------------- 羁绊 ----------------
const BUFF_LABELS = {
  hpPct: ['生命', true], atkPct: ['攻击', true], asPct: ['攻速', true],
  armor: ['护甲', false], mr: ['魔抗', false], spellPct: ['技能强度', true],
  shield: ['开局护盾', false], manaStart: ['初始法力', false],
  lifesteal: ['吸血', true], crit: ['暴击率', true], regenPct: ['每秒回复生命', true],
  manaHit: ['每次普攻额外法力', false], thorns: ['反弹普攻伤害', true],
};
function describeBuff(b) {
  return Object.entries(b).map(([k, v]) => {
    const [n, pct] = BUFF_LABELS[k];
    return `${n}+${pct ? Math.round(v * 1000) / 10 + '%' : v}`;
  }).join('，');
}

// 阵营：每张牌 1 个
const FACTIONS = [
  { id: 'fire',    name: '烈焰', color: '#c4452d', buffs: [{ atkPct: .15 }, { atkPct: .35 }, { atkPct: .6 }] },
  { id: 'frost',   name: '寒霜', color: '#4e8fb3', buffs: [{ armor: 20, mr: 20 }, { armor: 45, mr: 45 }, { armor: 80, mr: 80 }] },
  { id: 'thunder', name: '雷霆', color: '#c99a1c', buffs: [{ asPct: .15 }, { asPct: .35 }, { asPct: .6 }] },
  { id: 'forest',  name: '森林', color: '#4a8650', buffs: [{ hpPct: .15 }, { hpPct: .3 }, { hpPct: .5 }] },
  { id: 'mech',    name: '机械', color: '#6e7479', buffs: [{ shield: 150 }, { shield: 300 }, { shield: 550 }] },
  { id: 'shadow',  name: '暗影', color: '#6b4f98', buffs: [{ crit: .15 }, { crit: .3 }, { crit: .5 }] },
  { id: 'holy',    name: '圣光', color: '#b99b55', buffs: [{ lifesteal: .12 }, { lifesteal: .25 }, { lifesteal: .4 }] },
  { id: 'ocean',   name: '深海', color: '#2e5d96', buffs: [{ regenPct: .015 }, { regenPct: .03 }, { regenPct: .05 }] },
  { id: 'desert',  name: '黄沙', color: '#ad6d34', buffs: [{ spellPct: .2 }, { spellPct: .45 }, { spellPct: .8 }] },
  { id: 'star',    name: '星辰', color: '#b0477c', scope: 'team',
    buffs: [{ atkPct: .06, hpPct: .06 }, { atkPct: .14, hpPct: .14 }, { atkPct: .25, hpPct: .25 }] },
];

// 职业：每张牌 1~2 个；第一个职业决定基础属性和技能
const CLASSES = [
  { id: 'guard', name: '守卫', scope: 'team', buffs: [{ armor: 15 }, { armor: 35 }, { armor: 60 }],
    base: { hp: 680, atk: 63, as: 0.6, range: 1, armor: 40, mr: 30, mana: 100 },
    skills: ['taunt', 'shield'], nouns: ['盾卫', '守望者', '铁壁', '哨兵'] },
  { id: 'brawler', name: '斗士', buffs: [{ hpPct: .2 }, { hpPct: .45 }, { hpPct: .8 }],
    base: { hp: 720, atk: 82, as: 0.65, range: 1, armor: 25, mr: 25, mana: 80 },
    skills: ['whirl', 'buff'], nouns: ['蛮兵', '拳师', '狂战士', '角斗士'] },
  { id: 'knight', name: '骑士', buffs: [{ shield: 200 }, { shield: 400 }, { shield: 700 }],
    base: { hp: 680, atk: 78, as: 0.65, range: 1, armor: 35, mr: 25, mana: 90 },
    skills: ['charge', 'stun'], nouns: ['骑士', '枪骑', '游骑', '重骑'] },
  { id: 'assassin', name: '刺客', buffs: [{ crit: .2, atkPct: .1 }, { crit: .35, atkPct: .2 }, { crit: .5, atkPct: .35 }],
    base: { hp: 500, atk: 93, as: 0.75, range: 1, armor: 20, mr: 20, mana: 60 },
    skills: ['ambush', 'nuke'], nouns: ['刺客', '影刃', '猎手', '夜行者'] },
  { id: 'marksman', name: '射手', buffs: [{ asPct: .2 }, { asPct: .45 }, { asPct: .8 }],
    base: { hp: 460, atk: 87, as: 0.75, range: 4, armor: 15, mr: 15, mana: 80 },
    skills: ['volley', 'buff'], nouns: ['弓手', '枪手', '游侠', '神射手'] },
  { id: 'mage', name: '法师', buffs: [{ spellPct: .25 }, { spellPct: .55 }, { spellPct: .9 }],
    base: { hp: 450, atk: 57, as: 0.6, range: 3, armor: 15, mr: 25, mana: 60 },
    skills: ['aoe', 'chain'], nouns: ['法师', '咒术师', '元素使', '学者'] },
  { id: 'priest', name: '祭司', scope: 'team', buffs: [{ regenPct: .01 }, { regenPct: .02 }, { regenPct: .035 }],
    base: { hp: 540, atk: 56, as: 0.6, range: 3, armor: 20, mr: 25, mana: 70 },
    skills: ['heal', 'mass'], nouns: ['祭司', '医者', '僧侣', '圣歌者'] },
  { id: 'warlock', name: '术士', buffs: [{ manaStart: 25 }, { manaStart: 45 }, { manaStart: 70 }],
    base: { hp: 480, atk: 60, as: 0.6, range: 3, armor: 15, mr: 20, mana: 70 },
    skills: ['drain', 'curse'], nouns: ['术士', '巫师', '秘术师', '召唤师'] },
];

for (const f of FACTIONS) { f.type = 'faction'; f.scope = f.scope || 'self'; f.levels = [2, 4, 6]; }
for (const c of CLASSES) { c.type = 'class'; c.scope = c.scope || 'self'; c.levels = [2, 4, 6]; c.color = '#cfd6e0'; }
const TRAITS = {};
for (const t of [...FACTIONS, ...CLASSES]) TRAITS[t.id] = t;

function traitDesc(t) {
  const who = t.scope === 'team' ? '作用于全体友军' : `作用于${t.name}成员`;
  return who + '\n' + t.levels.map((n, i) => `(${n}) ${describeBuff(t.buffs[i])}`).join('\n');
}

// ---------------- 技能模板 ----------------
// 每个职业有两种专属技能，牌的第一个职业决定它用哪种。
// base 是 1 费 1 星的数值，随费用（每费 +30%）、星级、技能强度提高。
// kind：phys 物理伤害（吃护甲）、magic 魔法伤害（吃魔抗）、heal 治疗、shield 护盾、self 自身增益
const SKILLS = {
  // 通用
  nuke:   { name: '致命一击', base: 280, kind: 'magic', desc: v => `对当前目标造成 ${v} 点魔法伤害` },
  aoe:    { name: '爆裂', base: 190, radius: 1.6, kind: 'magic', desc: v => `对目标及其周围敌人造成 ${v} 点魔法伤害` },
  heal:   { name: '治愈', base: 300, kind: 'heal', desc: v => `为生命比例最低的友军回复 ${v} 点生命` },
  shield: { name: '坚盾', base: 300, dur: 4, kind: 'shield', desc: v => `获得 ${v} 点护盾，持续 4 秒` },
  stun:   { name: '震慑', base: 140, dur: 1.5, kind: 'magic', desc: v => `对目标造成 ${v} 点魔法伤害并眩晕 1.5 秒` },
  buff:   { name: '狂热', base: 1.0, dur: 5, kind: 'self', desc: v => `攻速提升 ${Math.round(v * 100)}%，持续 5 秒` },
  // 守卫
  taunt:  { name: '嘲讽', base: 260, dur: 3, radius: 2.2, kind: 'shield',
            desc: v => `迫使 2 格内的敌人攻击自己 3 秒，并获得 ${v} 点护盾` },
  // 斗士
  whirl:  { name: '旋风斩', base: 150, radius: 1.35, lifesteal: .3, kind: 'phys',
            desc: v => `对身边所有敌人造成 ${v} 点物理伤害，按伤害的 30% 回复生命` },
  // 骑士
  charge: { name: '冲锋', base: 170, dur: 1.25, kind: 'phys',
            desc: v => `冲到攻击力最高的敌人身边，造成 ${v} 点物理伤害并眩晕 1.25 秒` },
  // 刺客
  ambush: { name: '影袭', base: 245, exec: .4, kind: 'phys',
            desc: v => `闪到生命最少的敌人身后，造成 ${v} 点物理伤害；目标生命低于 40% 时伤害翻倍` },
  // 射手
  volley: { name: '多重射击', base: 150, targets: 3, kind: 'phys',
            desc: v => `向目标和它身边最近的 2 个敌人各射一箭，每箭 ${v} 点物理伤害` },
  // 法师
  chain:  { name: '连锁闪电', base: 185, jumps: 4, decay: .8, kind: 'magic',
            desc: v => `闪电命中目标后再弹跳 3 次，首跳 ${v} 点魔法伤害，每跳衰减 20%` },
  // 祭司
  mass:   { name: '群体治疗', base: 105, kind: 'heal', desc: v => `为全体友军各回复 ${v} 点生命` },
  // 术士
  drain:  { name: '汲魂', base: 180, kind: 'magic', desc: v => `对目标造成 ${v} 点魔法伤害，并回复等量生命` },
  curse:  { name: '衰朽诅咒', base: 140, radius: 1.35, shred: 30, dur: 5, kind: 'magic',
            desc: v => `对目标及其周围敌人造成 ${v} 点魔法伤害，并使其护甲和魔抗 −30，持续 5 秒` },
};
function skillValue(card, star, spellPct = 0) {
  const s = SKILLS[card.skill];
  if (card.skill === 'buff') return +(s.base * (1 + 0.1 * (card.cost - 1)) * (1 + 0.25 * (star - 1))).toFixed(2);
  return Math.round(s.base * (1 + 0.3 * (card.cost - 1)) * SKILL_STAR_MULT[star - 1] * (1 + spellPct));
}

// ---------------- 生成占位卡牌（固定种子，每次打开都一样） ----------------
const CARDS = (function generateCards() {
  const R = makeRand(mulberry32(98));
  const cards = [];
  const nameCount = {};
  const SUFFIX = '甲乙丙丁戊己庚辛壬癸';
  const S_TITLES = ['之主', '主宰', '之心', '化身', '君王', '先知', '圣者', '魔神', '之灵', '天尊'];

  for (const tier of ['B', 'A', 'S']) {
    const total = CONFIG.tierTotals[tier];
    const factionSeq = [];
    for (let i = 0; i < total; i++) factionSeq.push(FACTIONS[i % FACTIONS.length].id);
    R.shuffle(factionSeq);

    for (let i = 0; i < total; i++) {
      const faction = factionSeq[i];
      const cls = R.pick(CLASSES);
      const classes = [cls.id];
      if (R.chance(tier === 'B' ? 0.3 : 0.5)) {
        let c2;
        do { c2 = R.pick(CLASSES); } while (c2.id === cls.id);
        classes.push(c2.id);
      }
      const cost = tier === 'B' ? (i % 2 ? 2 : 1) : tier === 'A' ? (i % 2 ? 4 : 3) : 5;
      const sBonus = tier === 'S' ? 1.15 : 1;
      const hpScale = (1 + 0.18 * (cost - 1)) * sBonus;
      const atkScale = (1 + 0.2 * (cost - 1)) * sBonus;
      const jitter = () => 0.92 + R.fn() * 0.16;
      const b = cls.base;

      let name, short;
      if (tier === 'S') {
        short = S_TITLES[i % S_TITLES.length];
        name = TRAITS[faction].name + short;
      } else {
        short = R.pick(cls.nouns);
        const base = TRAITS[faction].name + short;
        const n = nameCount[base] || 0;
        nameCount[base] = n + 1;
        name = n ? `${base}·${SUFFIX[n] || n}` : base;
      }

      cards.push({
        id: tier + String(i + 1).padStart(3, '0'),
        tier, cost, name, short: short.slice(0, 2), faction, classes,
        hp: Math.round(b.hp * hpScale * jitter()),
        atk: Math.round(b.atk * atkScale * jitter()),
        as: +(b.as * (0.95 + R.fn() * 0.1)).toFixed(2),
        range: b.range,
        armor: Math.round(b.armor * (1 + 0.05 * (cost - 1))),
        mr: Math.round(b.mr * (1 + 0.05 * (cost - 1))),
        mana: b.mana,
        skill: R.pick(cls.skills),
        melee: b.range === 1,
      });
    }
  }
  return cards;
})();

// ---------------- 装备 ----------------
// 6 种基础部件，两两合成 21 件成装。成装 = 两个部件的属性相加 + 一条额外效果。
const COMPONENTS = [
  { id: 'sword', name: '铁剑', glyph: '剑', color: '#c4452d', buffs: { atkPct: .12 } },
  { id: 'bow',   name: '短弓', glyph: '弓', color: '#c99a1c', buffs: { asPct: .12 } },
  { id: 'chain', name: '锁甲', glyph: '甲', color: '#6e7479', buffs: { armor: 20 } },
  { id: 'cloak', name: '斗篷', glyph: '篷', color: '#6b4f98', buffs: { mr: 20 } },
  { id: 'orb',   name: '法珠', glyph: '珠', color: '#3f6fa8', buffs: { spellPct: .15 } },
  { id: 'belt',  name: '腰带', glyph: '带', color: '#4a8650', buffs: { hpPct: .12 } },
];
// [部件1, 部件2, 名字, 额外效果]
const RECIPES = [
  ['sword', 'sword', '斩铁刀', { atkPct: .2 }],
  ['sword', 'bow',   '连弩',   { crit: .2 }],
  ['sword', 'chain', '守誓刃', { shield: 150 }],
  ['sword', 'cloak', '噬魂刀', { lifesteal: .2 }],
  ['sword', 'orb',   '符文剑', { manaHit: 5 }],
  ['sword', 'belt',  '巨人斧', { atkPct: .1, hpPct: .1 }],
  ['bow',   'bow',   '疾风弓', { asPct: .25 }],
  ['bow',   'chain', '游侠靴', { regenPct: .01, asPct: .1 }],
  ['bow',   'cloak', '鹰眼',   { crit: .15, asPct: .1 }],
  ['bow',   'orb',   '雷鸣杖', { manaHit: 5 }],
  ['bow',   'belt',  '战鼓',   { lifesteal: .12 }],
  ['chain', 'chain', '荆棘甲', { thorns: .3 }],
  ['chain', 'cloak', '石像铠', { armor: 20, mr: 20 }],
  ['chain', 'orb',   '圣盾',   { shield: 250 }],
  ['chain', 'belt',  '不屈铠', { regenPct: .02 }],
  ['cloak', 'cloak', '龙鳞',   { mr: 30, thorns: .1 }],
  ['cloak', 'orb',   '静谧冠', { manaStart: 30 }],
  ['cloak', 'belt',  '生命斗篷', { regenPct: .02 }],
  ['orb',   'orb',   '大法典', { spellPct: .3 }],
  ['orb',   'belt',  '蓝宝石', { manaStart: 15, manaHit: 3 }],
  ['belt',  'belt',  '巨人腰带', { hpPct: .2, shield: 100 }],
];
const ITEMS = {};
for (const c of COMPONENTS) ITEMS[c.id] = { ...c, comp: true };
for (const [a, b, name, extra] of RECIPES) {
  const buffs = {};
  for (const src of [ITEMS[a].buffs, ITEMS[b].buffs, extra]) for (const [k, v] of Object.entries(src)) buffs[k] = +((buffs[k] || 0) + v).toFixed(3);
  ITEMS[a + '+' + b] = { id: a + '+' + b, name, glyph: name[0], parts: [a, b], buffs, extra,
    color: ITEMS[a].color, color2: ITEMS[b].color, comp: false };
}
function combineItems(a, b) {
  return ITEMS[a + '+' + b] ? a + '+' + b : ITEMS[b + '+' + a] ? b + '+' + a : null;
}

// ---------------- 野怪 ----------------
// 野怪是不属于任何阵营的"卡"，不计羁绊、不放技能
const MONSTER_KINDS = {
  wolf:   { name: '野狼', short: '狼', hp: 320,  atk: 32,  as: .75, range: 1, armor: 10, mr: 10 },
  alpha:  { name: '狼王', short: '王', hp: 850,  atk: 55,  as: .7,  range: 1, armor: 25, mr: 15 },
  golem:  { name: '石魔', short: '石', hp: 1500, atk: 70,  as: .5,  range: 1, armor: 60, mr: 20 },
  owl:    { name: '鬼鸮', short: '鸮', hp: 650,  atk: 75,  as: .7,  range: 3, armor: 15, mr: 30 },
  dragon: { name: '赤龙', short: '龙', hp: 4200, atk: 130, as: .6,  range: 2, armor: 50, mr: 50 },
};
// 野怪回合：第 1、2、3 回合，之后每 7 回合一次（9、16、23 …）
function isPveRound(r) { return r <= 3 || (r >= 9 && (r - 2) % 7 === 0); }
// 每一波：出哪些怪、属性倍率、赢了掉什么（comps = 基础部件数量，gold = 金币）
function pveWave(r) {
  if (r === 1) return { title: '野狼', mobs: [['wolf', 2]], scale: 1, loot: { comps: 1, gold: 0 } };
  if (r === 2) return { title: '狼群', mobs: [['wolf', 3]], scale: 1, loot: { comps: 1, gold: 2 } };
  if (r === 3) return { title: '狼王', mobs: [['wolf', 2], ['alpha', 1]], scale: 1, loot: { comps: 1, gold: 2 } };
  // 倍率按模拟调过：AI 在这几回合打野怪的胜率大约 80%
  if (r === 9) return { title: '石魔', mobs: [['golem', 2], ['owl', 2]], scale: 1.35, loot: { comps: 2, gold: 0 } };
  if (r === 16) return { title: '鬼鸮巢', mobs: [['golem', 2], ['owl', 3]], scale: 2.4, loot: { comps: 2, gold: 3 } };
  const k = (r - 23) / 7;   // 23、30、37 …
  return { title: '赤龙', mobs: [['dragon', 1], ['golem', 2], ['owl', 2]], scale: 2.25 + 0.6 * k, loot: { comps: 2, gold: 5 } };
}
function monsterCard(kind, scale) {
  const m = MONSTER_KINDS[kind];
  return {
    id: 'M-' + kind, tier: 'B', cost: 0, monster: true, name: m.name, short: m.short,
    faction: null, classes: [], color: '#e0503f', kind,
    hp: Math.round(m.hp * scale), atk: Math.round(m.atk * scale), as: m.as, range: m.range,
    armor: m.armor, mr: m.mr, mana: Infinity, skill: null, melee: m.range === 1,
  };
}
