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

const GAME_VERSION = '0.7.0';   // 写进对战记录和续局存档。卡牌或规则变了就加第二位：旧的续局存档会作废；只改界面加第三位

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
  overtime: 22,          // 打到这一秒进入加时：伤害每秒再涨 overtimeRamp，治疗和护盾减半
  overtimeRamp: .2,
  battleTimeLimit: 35,   // 加时也没打完就算平局，双方都扣血
  baseDamage: r => 3 + Math.floor(r / 3),   // 输一场的基础扣血（r = 回合数）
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
  { id: 'fire',    name: '烈焰', color: '#c4452d', buffs: [{ atkPct: .14 }, { atkPct: .29 }, { atkPct: .59 }] },
  { id: 'frost',   name: '寒霜', color: '#4e8fb3', buffs: [{ armor: 16, mr: 16 }, { armor: 28, mr: 28 }, { armor: 50, mr: 50 }] },
  { id: 'thunder', name: '雷霆', color: '#c99a1c', buffs: [{ asPct: .22 }, { asPct: .45 }, { asPct: .66 }] },
  { id: 'forest',  name: '森林', color: '#4a8650', buffs: [{ hpPct: .15 }, { hpPct: .3 }, { hpPct: .54 }] },
  { id: 'mech',    name: '机械', color: '#6e7479', buffs: [{ shield: 160 }, { shield: 330 }, { shield: 540 }] },
  { id: 'shadow',  name: '暗影', color: '#6b4f98', buffs: [{ crit: .22 }, { crit: .45 }, { crit: .68 }] },
  { id: 'holy',    name: '圣光', color: '#b99b55', buffs: [{ lifesteal: .25 }, { lifesteal: .5 }, { lifesteal: .7 }] },
  { id: 'ocean',   name: '深海', color: '#2e5d96', buffs: [{ regenPct: .021 }, { regenPct: .033 }, { regenPct: .061 }] },
  { id: 'desert',  name: '黄沙', color: '#ad6d34', buffs: [{ spellPct: .28 }, { spellPct: .55 }, { spellPct: .8 }] },
  { id: 'star',    name: '星辰', color: '#b0477c', scope: 'team',
    buffs: [{ atkPct: .05, hpPct: .05 }, { atkPct: .115, hpPct: .115 }, { atkPct: .19, hpPct: .19 }] },
];

// 职业：每张牌 1~2 个；第一个职业决定基础属性和技能
const CLASSES = [
  { id: 'guard', name: '守卫', scope: 'team', buffs: [{ armor: 14 }, { armor: 50 }, { armor: 124 }],
    base: { hp: 680, atk: 63, as: 0.6, range: 1, armor: 40, mr: 30, mana: 100 },
    skills: ['taunt', 'shield'], nouns: ['盾卫', '守望者', '铁壁', '哨兵'] },
  { id: 'brawler', name: '斗士', buffs: [{ hpPct: .12 }, { hpPct: .37 }, { hpPct: .74 }],
    base: { hp: 705, atk: 82, as: 0.65, range: 1, armor: 25, mr: 25, mana: 80 },
    skills: ['whirl', 'buff'], nouns: ['蛮兵', '拳师', '狂战士', '角斗士'] },
  { id: 'knight', name: '骑士', buffs: [{ shield: 210 }, { shield: 580 }, { shield: 1100 }],
    base: { hp: 680, atk: 78, as: 0.65, range: 1, armor: 35, mr: 25, mana: 90 },
    skills: ['charge', 'stun'], nouns: ['骑士', '枪骑', '游骑', '重骑'] },
  { id: 'assassin', name: '刺客', buffs: [{ crit: .12, atkPct: .05 }, { crit: .26, atkPct: .11 }, { crit: .45, atkPct: .3 }],
    base: { hp: 500, atk: 93, as: 0.75, range: 1, armor: 20, mr: 20, mana: 60 },
    skills: ['ambush', 'nuke'], nouns: ['刺客', '影刃', '猎手', '夜行者'] },
  { id: 'marksman', name: '射手', buffs: [{ asPct: .13 }, { asPct: .34 }, { asPct: .75 }],
    base: { hp: 460, atk: 84, as: 0.75, range: 4, armor: 15, mr: 15, mana: 80 },
    skills: ['volley', 'buff'], nouns: ['弓手', '枪手', '游侠', '神射手'] },
  { id: 'mage', name: '法师', buffs: [{ spellPct: .35 }, { spellPct: .66 }, { spellPct: 1 }],
    base: { hp: 450, atk: 57, as: 0.6, range: 3, armor: 15, mr: 25, mana: 60 },
    skills: ['aoe', 'chain'], nouns: ['法师', '咒术师', '元素使', '学者'] },
  { id: 'priest', name: '祭司', scope: 'team', buffs: [{ regenPct: .015 }, { regenPct: .022 }, { regenPct: .044 }],
    base: { hp: 540, atk: 56, as: 0.6, range: 3, armor: 20, mr: 25, mana: 70 },
    skills: ['heal', 'mass'], nouns: ['祭司', '医者', '僧侣', '圣歌者'] },
  { id: 'warlock', name: '术士', buffs: [{ manaStart: 36 }, { manaStart: 39 }, { manaStart: 44 }],
    base: { hp: 480, atk: 60, as: 0.6, range: 3, armor: 15, mr: 20, mana: 70 },
    skills: ['drain', 'curse'], nouns: ['术士', '巫师', '秘术师', '召唤师'] },
];

// ---------------- 站位天赋 ----------------
// 每个职业一条，开战那一刻看站位生效。和技能一样，只看牌的第一个职业。
// v 是数值；text 里的 {v} 会换成实际数字。判断和生效在 battle.js 的 stanceMap / Battle
const STANCES = {
  guard:    { name: '掩护', v: 90,  text: '相邻的友军开局获得 {v} 点护盾（多个守卫不叠加）' },
  brawler:  { name: '先锋', v: .15, text: '站在第一排时，生命 +{v}' },
  knight:   { name: '侧翼', v: .18, text: '站在最左或最右一列时，攻击 +{v}' },
  assassin: { name: '奔袭', v: 0,   text: '开场跳到离自己最远的敌人身后' },
  marksman: { name: '独狙', v: .18, text: '身边没有相邻的友军时，攻速 +{v}' },
  mage:     { name: '共鸣', v: 20,  text: '和另一名法师相邻时，初始法力 +{v}' },
  priest:   { name: '祝祷', v: 12,  text: '相邻的友军初始法力 +{v}（多个祭司不叠加）' },
  warlock:  { name: '咒印', v: 25,  text: '开战时诅咒正对面那一列最近的敌人：护甲和魔抗 −{v}，持续 6 秒' },
};
// 守卫的护盾随费用和星级提高，其余是固定值
function stanceValue(card, star = 1) {
  const s = STANCES[card.classes[0]];
  return card.classes[0] === 'guard' ? Math.round(s.v * (1 + .3 * (card.cost - 1)) * SKILL_STAR_MULT[star - 1]) : s.v;
}
function stanceDesc(card, star = 1) {
  const v = stanceValue(card, star);
  return STANCES[card.classes[0]].text.replace('{v}', v < 1 ? Math.round(v * 100) + '%' : v);
}

for (const f of FACTIONS) { f.type = 'faction'; f.scope = f.scope || 'self'; f.levels = [2, 4, 6]; }
for (const c of CLASSES) { c.type = 'class'; c.scope = c.scope || 'self'; c.levels = [2, 4, 6]; c.color = '#cfd6e0'; }
const TRAITS = {};
for (const t of [...FACTIONS, ...CLASSES]) TRAITS[t.id] = t;

// ---------------- 羁绊特效 ----------------
// 2 个只加属性；4 个解锁特效；6 个特效变强（v 里的两个数分别是 4 档和 6 档）。
// text 里的 {x} 会换成 v.x；num 里列出的按原数显示，其余按百分比显示。
// team: true 的特效属于整支队伍，其余的挂在羁绊成员身上（battle.js 里的 u.tx）。
const SPECIALS = {
  fire:     { key: 'burn', name: '灼烧', v: { pct: [.014, .036] },
              text: '烈焰成员的普攻和技能会点燃敌人：每秒损失 {pct} 最大生命，受到的治疗减半，持续 3 秒' },
  frost:    { key: 'chill', name: '冰封', v: { slow: [.18, .3] },
              text: '敌人普攻寒霜成员时会被冻伤：攻速降低 {slow}，持续 2 秒' },
  thunder:  { key: 'spark', name: '静电', v: { n: [4, 3], k: [.7, 1.1] }, num: ['n'],
              text: '雷霆成员每第 {n} 次普攻放出闪电，对目标和附近 2 个敌人造成 {k} 攻击力的魔法伤害' },
  forest:   { key: 'regrow', name: '新生', v: { pct: [.2, .4] },
              text: '森林成员生命首次低于一半时，在 3 秒内回复 {pct} 最大生命' },
  mech:     { key: 'boom', name: '自爆', v: { pct: [.25, .45] },
              text: '机械成员阵亡时爆炸，对周围敌人造成自身 {pct} 最大生命的魔法伤害' },
  shadow:   { key: 'execute', name: '斩杀', v: { hp: [.15, .3] },
              text: '暗影成员命中后，目标生命低于 {hp} 就直接斩杀' },
  holy:     { key: 'overheal', name: '圣佑', v: { cap: [.3, .6] },
              text: '圣光成员满血后多出来的治疗变成护盾，最多 {cap} 最大生命' },
  ocean:    { key: 'tide', name: '潮汐', v: { mana: [20, 40] }, num: ['mana'],
              text: '每 4 秒涨潮一次，深海成员回复 {mana} 点法力' },
  desert:   { key: 'echo', name: '回响', v: { p: [.4, .65] },
              text: '黄沙成员放技能后，有 {p} 概率立刻再放一次' },
  star:     { key: 'meteor', name: '流星', team: true, v: { k: [.5, .8] },
              text: '每 6 秒一颗流星砸向敌人最密的地方，造成全体星辰成员攻击力之和 {k} 的魔法伤害' },
  guard:    { key: 'protect', name: '援护', v: { k: [.3, .6] },
              text: '守卫成员替身边的友军承担 {k} 的伤害，自己只受其中一半' },
  brawler:  { key: 'rage', name: '血怒', v: { k: [.4, .8] },
              text: '斗士成员伤得越重打得越狠，攻击力最多提高 {k}' },
  knight:   { key: 'shock', name: '碎盾', v: { dur: [1.75, 2.5] }, num: ['dur'],
              text: '骑士成员的开局护盾被打破时，眩晕周围敌人 {dur} 秒' },
  assassin: { key: 'chase', name: '追魂', v: { mana: [15, 50] }, num: ['mana'],
              text: '刺客成员击杀后立刻闪到生命最少的敌人身后，并回复 {mana} 点法力' },
  marksman: { key: 'pierce', name: '分裂箭', v: { k: [.3, .55] },
              text: '射手成员普攻时，额外向另一个敌人射出 {k} 伤害的箭' },
  mage:     { key: 'surge', name: '奥涌', v: { sp: [.1, .16] },
              text: '每有一名法师成员放技能，全体法师成员的技能强度提高 {sp}，持续整场' },
  priest:   { key: 'revive', name: '复苏', team: true, v: { n: [2, 4], pct: [.4, .6] }, num: ['n'],
              text: '每场战斗最先阵亡的 {n} 名友军，以 {pct} 生命复活' },
  warlock:  { key: 'harvest', name: '收魂', v: { mana: [9, 13], heal: [.03, .06] }, num: ['mana'],
              text: '每有一个棋子阵亡（不分敌我），术士成员回复 {mana} 点法力和 {heal} 生命' },
};
for (const id in SPECIALS) TRAITS[id].special = SPECIALS[id];
// lvl：羁绊档位（1 = 4 个，2 = 6 个）；不传则把两档都写出来
function specialDesc(t, lvl = 0) {
  const s = t.special;
  return s.text.replace(/\{(\w+)\}/g, (_, k) => {
    const f = x => (s.num || []).includes(k) ? String(x) : +(x * 100).toFixed(1) + '%';
    const [a, b] = s.v[k];
    return lvl ? f(s.v[k][lvl - 1]) : a === b ? f(a) : `${f(a)} / ${f(b)}`;
  });
}
function specialAt(t, lvl) {
  if (lvl < 1) return null;
  return Object.fromEntries(Object.entries(t.special.v).map(([k, a]) => [k, a[lvl - 1]]));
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
  buff:   { name: '狂热', base: 1.35, dur: 5, kind: 'self', desc: v => `攻速提升 ${Math.round(v * 100)}%，持续 5 秒` },
  // 守卫
  taunt:  { name: '嘲讽', base: 260, dur: 3, radius: 2.2, kind: 'shield',
            desc: v => `迫使 2 格内的敌人攻击自己 3 秒，并获得 ${v} 点护盾` },
  // 斗士
  whirl:  { name: '旋风斩', base: 144, radius: 1.35, lifesteal: .3, kind: 'phys',
            desc: v => `对身边所有敌人造成 ${v} 点物理伤害，按伤害的 30% 回复生命` },
  // 骑士
  charge: { name: '冲锋', base: 170, dur: 1.25, kind: 'phys',
            desc: v => `冲到攻击力最高的敌人身边，造成 ${v} 点物理伤害并眩晕 1.25 秒` },
  // 刺客
  ambush: { name: '影袭', base: 245, exec: .4, kind: 'phys',
            desc: v => `闪到生命最少的敌人身后，造成 ${v} 点物理伤害；目标生命低于 40% 时伤害翻倍` },
  // 射手
  volley: { name: '多重射击', base: 143, targets: 3, kind: 'phys',
            desc: v => `向目标和它身边最近的 2 个敌人各射一箭，每箭 ${v} 点物理伤害` },
  // 法师
  chain:  { name: '连锁闪电', base: 185, jumps: 4, decay: .8, kind: 'magic',
            desc: v => `闪电命中目标后再弹跳 3 次，首跳 ${v} 点魔法伤害，每跳衰减 20%` },
  // 祭司
  mass:   { name: '群体治疗', base: 105, kind: 'heal', desc: v => `为全体友军各回复 ${v} 点生命` },
  // 术士
  drain:  { name: '汲魂', base: 190, kind: 'magic', desc: v => `对目标造成 ${v} 点魔法伤害，并回复等量生命` },
  curse:  { name: '衰朽诅咒', base: 140, radius: 1.35, shred: 30, dur: 5, kind: 'magic',
            desc: v => `对目标及其周围敌人造成 ${v} 点魔法伤害，并使其护甲和魔抗 −30，持续 5 秒` },
};

// ---------------- 专属技能（S 卡全部，A 卡每个阵营两张） ----------------
// tpl 是套用的模板（见 battle.js 的 cast），其余字段覆盖模板参数。
// 命中附带效果：burn 每秒最大生命百分比 / slow 减攻速 / shred 减双抗 / stunT 眩晕 / knock 击退 / manaBurn 扣法力
const SIGNATURES = {
  // S 卡
  S001: { name: '九霄雷君', skill: { tpl: 'storm', name: '天罚', base: 156, bolts: 7, desc: v => `落下 7 道天雷，每道随机劈中一个敌人，造成 ${v} 点魔法伤害` } },
  S002: { name: '焚城凰将', skill: { tpl: 'inferno', name: '天火焚城', base: 102, burn: .03, burnT: 4, desc: v => `点燃整片战场：对所有敌人造成 ${v} 点魔法伤害，并灼烧 4 秒（每秒 3% 最大生命）` } },
  S003: { name: '坠星舞者', skill: { tpl: 'starfall', name: '群星坠落', base: 248, radius: 2, stunT: 1, desc: v => `陨星砸向敌人最密的地方，对 2 格内的敌人造成 ${v} 点魔法伤害并眩晕 1 秒` } },
  S004: { name: '曦光审判者', skill: { tpl: 'judge', name: '终末审判', base: 530, share: .25, desc: v => `审判生命最多的敌人，造成 ${v} 点魔法伤害，并为每个友军回复伤害的 25%` } },
  S005: { name: '无面夜主', skill: { tpl: 'drain', name: '噬魂之夜', base: 190, targets: 4, shred: 25, dur: 5, desc: v => `同时汲取最近 4 个敌人各 ${v} 点生命，并使其护甲和魔抗 −25，持续 5 秒` } },
  S006: { name: '天工巨像', skill: { tpl: 'overload', name: '过载炮击', base: 258, dur: 6, as: .7, splash: .6, radius: 1.3, kind: 'shield', desc: v => `获得 ${v} 点护盾；6 秒内攻速 +70%，普攻对目标周围造成 60% 溅射伤害` } },
  S007: { name: '沧渊海皇', skill: { tpl: 'tsunami', name: '怒海狂涛', base: 100, knock: 1.2, manaBurn: 25, desc: v => `巨浪席卷全场：所有敌人受到 ${v} 点魔法伤害，被击退并失去 25 点法力` } },
  S008: { name: '凛冬魔女', skill: { tpl: 'freeze', name: '绝对零度', base: 340, radius: 2.2, stunT: 1.75, desc: v => `冻结 2 格内的所有敌人 1.75 秒，并造成 ${v} 点魔法伤害` } },
  S009: { name: '万木古王', skill: { tpl: 'bloom', name: '万木同春', base: 130, shieldK: .7, dur: 4, kind: 'heal', desc: v => `为全体友军回复 ${v} 点生命，并附上 70% 数值的护盾，持续 4 秒` } },
  S010: { name: '流沙法老', skill: { tpl: 'summon', name: '沙俑大军', base: 610, count: 2, kind: 'self', desc: v => `召唤 2 个沙俑助战，每个有 ${v} 点生命（沙俑存活不计入扣血）` } },
  // A 卡
  A019: { name: '燎原箭姬', skill: { tpl: 'volley', name: '火雨', base: 132, targets: 4, burn: .02, desc: v => `向 4 个敌人各射一支火箭，每箭 ${v} 点物理伤害，并灼烧 3 秒` } },
  A060: { name: '熔心贤者', skill: { tpl: 'aoe', name: '熔岩喷发', base: 175, radius: 1.9, burn: .02, desc: v => `岩浆在大范围内喷发，造成 ${v} 点魔法伤害，并灼烧 3 秒` } },
  A070: { name: '霜语者', skill: { tpl: 'chain', name: '冰川连锁', slow: .35, desc: v => `寒冰在敌人之间弹 4 次，首跳 ${v} 点魔法伤害，命中者攻速 −35%，持续 3 秒` } },
  A030: { name: '雪原狂狼', skill: { tpl: 'whirl', name: '暴雪旋斩', radius: 1.6, slow: .35, desc: v => `旋斩身边敌人，造成 ${v} 点物理伤害并回血，命中者攻速 −35%，持续 3 秒` } },
  A035: { name: '奔雷骑将', skill: { tpl: 'charge', name: '雷霆突刺', splash: { r: 1.5, k: .6 }, desc: v => `冲向攻击力最高的敌人，造成 ${v} 点物理伤害并眩晕 1.25 秒，周围敌人受到 60% 伤害` } },
  A024: { name: '雷壁将军', skill: { tpl: 'shield', name: '雷盾', nova: { r: 1.5, stun: .9 }, desc: v => `获得 ${v} 点护盾，持续 4 秒，同时震晕身边的敌人 0.9 秒` } },
  A006: { name: '荆棘守林人', skill: { tpl: 'stun', name: '缠根', base: 80, targets: 3, desc: v => `藤蔓缠住 3 个敌人，各造成 ${v} 点魔法伤害并定身 1.5 秒` } },
  A067: { name: '百草医仙', skill: { tpl: 'mass', name: '回春', base: 125, cleanse: true, desc: v => `为全体友军回复 ${v} 点生命，并清除眩晕、灼烧、减速和破甲` } },
  A022: { name: '铁壁七号', skill: { tpl: 'taunt', name: '磁力牵引', radius: 3, pull: true, desc: v => `把 3 格内的敌人吸到身边，逼它们攻击自己 3 秒，并获得 ${v} 点护盾` } },
  A066: { name: '断流者', skill: { tpl: 'nuke', name: '电路切断', manaBurn: 60, desc: v => `对目标造成 ${v} 点魔法伤害，并抽掉它 60 点法力` } },
  A058: { name: '月影双刃', skill: { tpl: 'ambush', name: '月落', base: 115, recast: 2, desc: v => `闪到生命最少的敌人身后，造成 ${v} 点物理伤害，残血翻倍；击杀后立刻再次出手，最多连斩 3 次` } },
  A008: { name: '噬影巫女', skill: { tpl: 'drain', name: '影缚', base: 104, targets: 2, shred: 25, dur: 5, desc: v => `汲取 2 个敌人各 ${v} 点生命，并使其护甲和魔抗 −25，持续 5 秒` } },
  A018: { name: '破晓神射', skill: { tpl: 'line', name: '贯日', base: 235, kind: 'phys', desc: v => `射出贯穿全场的光矢，对一条直线上的所有敌人造成 ${v} 点物理伤害` } },
  A047: { name: '晨星圣女', skill: { tpl: 'heal', name: '圣愈之环', base: 175, targets: 3, desc: v => `为生命比例最低的 3 个友军各回复 ${v} 点生命` } },
  A046: { name: '溺海歌者', skill: { tpl: 'aoe', name: '深海咏叹', base: 165, radius: 1.9, slow: .4, kind: 'magic', desc: v => `歌声笼罩大片敌人，造成 ${v} 点魔法伤害，攻速 −40%，持续 3 秒` } },
  A016: { name: '怒涛枪骑', skill: { tpl: 'charge', name: '破浪', knock: 1.1, splash: { r: 1.5, k: .5 }, desc: v => `冲向攻击力最高的敌人，造成 ${v} 点物理伤害并眩晕 1.25 秒，把周围敌人一并击退` } },
  A028: { name: '蜃楼射手', skill: { tpl: 'buff', name: '蜃影连射', hitShred: 30, desc: v => `攻速提升 ${Math.round(v * 100)}%，持续 5 秒，期间普攻使目标护甲和魔抗 −30` } },
  A068: { name: '噬沙祭司', skill: { tpl: 'curse', name: '流沙陷阱', base: 130, radius: 1.6, stunT: .8, desc: v => `流沙吞没目标周围的敌人，造成 ${v} 点魔法伤害、眩晕 0.8 秒，护甲和魔抗 −30` } },
  A050: { name: '银河织法者', skill: { tpl: 'chain', name: '星链', base: 160, jumps: 6, decay: .92, desc: v => `星光在敌人之间弹 6 次，首跳 ${v} 点魔法伤害，每跳只衰减 8%` } },
  A065: { name: '占星魔女', skill: { tpl: 'curse', name: '厄运星盘', shred: 50, desc: v => `对目标及其周围敌人造成 ${v} 点魔法伤害，护甲和魔抗 −50，持续 5 秒` } },
};
for (const [id, sg] of Object.entries(SIGNATURES)) SKILLS[id] = { kind: 'magic', ...(SKILLS[sg.skill.tpl] || {}), ...sg.skill, sig: true };

function skillValue(card, star, spellPct = 0) {
  const s = SKILLS[card.skill];
  if ((s.tpl || card.skill) === 'buff') return +(s.base * (1 + 0.1 * (card.cost - 1)) * (1 + 0.25 * (star - 1))).toFixed(2);
  return Math.round(s.base * (1 + 0.3 * (card.cost - 1)) * SKILL_STAR_MULT[star - 1] * (1 + spellPct));
}

// ---------------- 生成卡牌（固定种子，每次打开都一样） ----------------
// 名字 = 阵营词 + 职业名。同阵营同职业名的第 n 张用第 n 个词，所以不会重名。
const FACTION_WORDS = {
  fire:    ['烈焰', '赤焰', '燎原', '余烬', '炽羽', '熔火', '焚心', '灼日'],
  frost:   ['寒霜', '霜牙', '冰魄', '凛风', '雪原', '玄冰', '冻土', '冷月'],
  thunder: ['雷霆', '惊雷', '奔雷', '紫电', '风暴', '雷鸣', '疾电', '霹雳'],
  forest:  ['森林', '苍翠', '古木', '青藤', '林语', '荆棘', '百草', '翠影'],
  mech:    ['机械', '齿轮', '钢铁', '蒸汽', '发条', '铁心', '铸炉', '精钢'],
  shadow:  ['暗影', '幽影', '夜幕', '无光', '黑羽', '月蚀', '冥火', '影缚'],
  holy:    ['圣光', '曦光', '破晓', '晨辉', '圣辉', '白翼', '金焰', '光耀'],
  ocean:   ['深海', '沧浪', '怒潮', '海渊', '碧波', '潮汐', '溟海', '珊瑚'],
  desert:  ['黄沙', '流沙', '沙暴', '赤漠', '荒原', '烈日', '蜃楼', '砂岩'],
  star:    ['星辰', '流星', '银河', '天轨', '星尘', '陨星', '北斗', '极光'],
};
const CARDS = (function generateCards() {
  const R = makeRand(mulberry32(98));
  const cards = [];
  const nameCount = {};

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

      const id = tier + String(i + 1).padStart(3, '0'), sig = SIGNATURES[id];
      let name = sig && sig.name, look = i % 4;   // look：立绘用第几套造型（art.js）。同职业的四种称呼各一套
      if (tier !== 'S') {
        const noun = R.pick(cls.nouns);
        look = cls.nouns.indexOf(noun);
        if (!name) {
          const words = FACTION_WORDS[faction], n = nameCount[faction + noun] || 0;
          nameCount[faction + noun] = n + 1;
          name = words[n % words.length] + noun + (n < words.length ? '' : '·' + (1 + Math.floor(n / words.length)));
        }
      }

      const card = {
        id, tier, cost, name, faction, classes, look,
        hp: Math.round(b.hp * hpScale * jitter()),
        atk: Math.round(b.atk * atkScale * jitter()),
        as: +(b.as * (0.95 + R.fn() * 0.1)).toFixed(2),
        range: b.range,
        armor: Math.round(b.armor * (1 + 0.05 * (cost - 1))),
        mr: Math.round(b.mr * (1 + 0.05 * (cost - 1))),
        mana: b.mana,
        skill: R.pick(cls.skills),
        melee: b.range === 1,
      };
      if (sig) card.skill = id;
      cards.push(card);
    }
  }
  return cards;
})();
const CARD_BY_ID = Object.fromEntries(CARDS.map(c => [c.id, c]));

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
  ['cloak', 'cloak', '龙鳞',   { mr: 30, thorns: .1, hpPct: .1 }],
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
  // 倍率按模拟调过：普通和困难 AI 混打时，这几波的胜率大约 80%
  if (r === 9) return { title: '石魔', mobs: [['golem', 2], ['owl', 2]], scale: 2.25, loot: { comps: 2, gold: 0 } };
  if (r === 16) return { title: '鬼鸮巢', mobs: [['golem', 2], ['owl', 3]], scale: 3.7, loot: { comps: 2, gold: 3 } };
  const k = (r - 23) / 7;   // 23、30、37 …
  return { title: '赤龙', mobs: [['dragon', 1], ['golem', 2], ['owl', 2]], scale: 4.4 + 0.9 * k, loot: { comps: 2, gold: 5 } };
}
// 流沙法老召唤的沙俑：和野怪一样不计羁绊、不放技能
function sandWarrior(hp, atk) {
  return {
    id: 'M-sand', tier: 'B', cost: 0, monster: true, summon: true, name: '沙俑', faction: null, classes: [],
    color: '#ad6d34', kind: 'golem', hp, atk, as: .7, range: 1, armor: 30, mr: 30, mana: Infinity, skill: null, melee: true,
  };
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
