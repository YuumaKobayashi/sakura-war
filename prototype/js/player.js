'use strict';
/* =========================================================
 * player.js —— 玩家：金币、经验、商店、买卖、升星、站位；AI 逻辑
 * 棋盘坐标（玩家自己的视角）：r = 0 为最前排，r = 3 为最后排
 * ========================================================= */

let UID = 1;

class Player {
  constructor(id, name, isHuman) {
    this.id = id; this.name = name; this.isHuman = isHuman;
    this.hp = CONFIG.startHp; this.gold = 0; this.level = CONFIG.startLevel; this.xp = 0;
    this.units = [];        // { uid, card, star, items: [itemId], pos: {type:'board', r, c} | {type:'bench', i} }
    this.items = [];        // 装备栏：还没穿上的装备 id
    this.focus = null;      // 定向刷新的阵营/职业 id，null 为不定向
    this.shop = [];
    this.shopLocked = false;
    this.mains = [];
    this.streak = 0;        // >0 连胜，<0 连败
    this.alive = true; this.rank = 0;
  }

  boardUnits() { return this.units.filter(u => u.pos.type === 'board'); }
  benchUnits() { return this.units.filter(u => u.pos.type === 'bench'); }
  boardCap() { return this.level; }
  xpNeeded() { return CONFIG.levelXp[this.level] || 0; }
  traits() { return computeTraits(this.boardUnits()); }

  addXp(n) {
    if (this.level >= CONFIG.maxLevel) return;
    this.xp += n;
    while (this.level < CONFIG.maxLevel && this.xp >= this.xpNeeded()) {
      this.xp -= this.xpNeeded();
      this.level++;
    }
    if (this.level >= CONFIG.maxLevel) this.xp = 0;
  }
  buyXp() {
    if (this.level >= CONFIG.maxLevel || this.gold < CONFIG.xpCost) return false;
    this.gold -= CONFIG.xpCost;
    this.addXp(CONFIG.xpPerBuy);
    return true;
  }
  refreshCost() { return CONFIG.refreshCost + (this.focus ? CONFIG.focusExtraCost : 0); }
  // 回合开始的免费刷新不定向
  refresh(pool, free = false) {
    if (!free) {
      if (this.gold < this.refreshCost()) return false;
      this.gold -= this.refreshCost();
    }
    this.shop = pool.rollShop(this.level, this.mains, free ? null : this.focus, free ? null : this.chaseIds());
    return true;
  }

  unitAt(pos) {
    return this.units.find(u => u.pos.type === pos.type &&
      (pos.type === 'bench' ? u.pos.i === pos.i : u.pos.r === pos.r && u.pos.c === pos.c));
  }
  freeBenchIndex() {
    for (let i = 0; i < CONFIG.benchSize; i++) if (!this.unitAt({ type: 'bench', i })) return i;
    return -1;
  }
  copiesOf(id, star = 1) { return this.units.filter(u => u.card.id === id && u.star === star).length; }
  // 再买一张能不能立刻合成（备战席满时也能买）
  wouldMerge(card) { return CONFIG.maxStar[card.tier] > 1 && this.copiesOf(card.id) >= 2; }
  owns(id) { return this.units.some(u => u.card.id === id); }
  // 手里还没到 3 星的 B 卡：定向刷新时更容易刷到
  chaseIds() { return new Set(this.units.filter(u => u.card.tier === 'B' && u.star < CONFIG.maxStar.B).map(u => u.card.id)); }

  canBuy(i, pool) {
    const c = this.shop[i];
    if (!c) return 'empty';
    if (this.gold < c.cost) return 'gold';
    if (!(pool.remaining[c.id] > 0)) return 'soldout';
    if (this.freeBenchIndex() < 0 && !this.wouldMerge(c)) return 'bench';
    return 'ok';
  }
  // 返回 'ok' | 'star2' | 'star3' | 失败原因
  buy(i, pool) {
    const r = this.canBuy(i, pool);
    if (r !== 'ok') return r;
    const c = this.shop[i];
    this.gold -= c.cost;
    pool.take(c.id);
    this.shop[i] = null;
    // 备战席满时 i = -1，但此时必然会立刻合成
    this.units.push({ uid: UID++, card: c, star: 1, items: [], pos: { type: 'bench', i: this.freeBenchIndex() } });
    const star = this.checkMerge(c.id);
    return star ? 'star' + star : 'ok';
  }

  // 3 张同名同星合成更高一星（不超过品质上限）；优先保留场上的那张，装备都转给它
  checkMerge(id) {
    let result = 0;
    const max = this.units.find(u => u.card.id === id);
    const cap = max ? CONFIG.maxStar[max.card.tier] : 1;
    for (let star = 1; star < cap; star++) {
      const same = this.units.filter(u => u.card.id === id && u.star === star);
      if (same.length < 3) continue;
      const prio = u => u.pos.type === 'board' ? 0 : (u.pos.i >= 0 ? 1 : 2);
      same.sort((a, b) => prio(a) - prio(b));
      const [keep, x, y] = same;
      for (const it of [...x.items, ...y.items]) {
        if (keep.items.length < CONFIG.itemSlots) keep.items.push(it); else this.items.push(it);
      }
      this.units = this.units.filter(u => u !== x && u !== y);
      keep.star++;
      result = keep.star;
    }
    return result;
  }

  sellValue(u) { return sellValueOf(u.card, u.star); }
  // 卖掉棋子：装备回到装备栏
  sell(u, pool) {
    const v = this.sellValue(u);
    this.gold += v;
    pool.give(u.card.id, Math.pow(3, u.star - 1));
    this.items.push(...u.items);
    this.units = this.units.filter(x => x !== u);
    return v;
  }

  // 把装备栏第 k 件给棋子 u。部件碰到棋子身上的部件会自动合成。
  // 返回 { ok: true, made?: 成装 id } 或 { ok: false, why: 'full' }
  equip(k, u) {
    const id = this.items[k];
    if (!id || !u) return { ok: false, why: 'none' };
    if (ITEMS[id].comp) {
      const j = u.items.findIndex(x => ITEMS[x].comp);
      if (j >= 0) {
        const made = combineItems(u.items[j], id);
        u.items[j] = made;
        this.items.splice(k, 1);
        return { ok: true, made };
      }
    }
    if (u.items.length >= CONFIG.itemSlots) return { ok: false, why: 'full' };
    u.items.push(id);
    this.items.splice(k, 1);
    return { ok: true };
  }

  // 移动或交换；返回 true | false | 'cap'
  moveUnit(u, dest) {
    const occ = this.unitAt(dest);
    if (occ === u) return false;
    if (dest.type === 'board' && u.pos.type === 'bench' && !occ && this.boardUnits().length >= this.boardCap()) return 'cap';
    if (occ) occ.pos = { ...u.pos };
    u.pos = { ...dest };
    return true;
  }

  findFreeBoardSlot(melee) {
    const rows = melee ? [0, 1, 2, 3] : [3, 2, 1, 0];
    for (const r of rows) for (const c of COL_ORDER) {
      if (!this.unitAt({ type: 'board', r, c })) return { type: 'board', r, c };
    }
    return null;
  }

  // 场上没站满时，自动把备战席上最强的棋子放上去
  autoFill() {
    let added = 0;
    const bench = this.benchUnits().sort((a, b) => unitPower(b, this) - unitPower(a, this));
    for (const u of bench) {
      if (this.boardUnits().length >= this.boardCap()) break;
      const pos = this.findFreeBoardSlot(u.card.melee);
      if (!pos) break;
      u.pos = pos;
      added++;
    }
    return added;
  }

  returnAll(pool) {
    for (const u of this.units) pool.give(u.card.id, Math.pow(3, u.star - 1));
    this.units = []; this.items = [];
  }
}

// ---------------- AI ----------------
// 思路：
//  1. 选阵：在所有棋子里贪心挑出"棋子强度 + 羁绊加成"最高的一组上场
//  2. 买牌：优先能升星的、能补羁绊的、偏好阵营的；钱按"存利息 → 到点升级 → 血少了再搜牌"的节奏花
//  3. 追三星：手里有 B 卡 2 星或凑到 4 张以上，就定向刷新它的阵营
//  4. 装备：输出装给主力（攻击最高的远程/刺客），防御装给前排坦克
const AI_LEVEL_CURVE = [[4, 4], [7, 5], [11, 6], [14, 7], [19, 8], [25, 9]];   // [回合, 目标等级]
const TRAIT_SCORE = [2.5, 6, 11];                                               // 羁绊 2/4/6 档的价值
const OFF_KEYS = ['atkPct', 'asPct', 'crit', 'spellPct', 'manaHit', 'lifesteal'];

function unitPower(u, p) {
  const base = u.card.cost * STAR_MULT[u.star - 1] * STAR_MULT[u.star - 1];
  return base * (p.mains.includes(u.card.faction) ? 1.15 : 1) + (u.items ? u.items.length * 1.2 : 0);
}
function isOffItem(id) { return Object.keys(ITEMS[id].buffs).some(k => OFF_KEYS.includes(k)) && !ITEMS[id].buffs.armor && !ITEMS[id].buffs.mr && !ITEMS[id].buffs.hpPct; }

// 一组棋子的阵容得分
function teamScore(units, p) {
  let s = 0;
  for (const u of units) s += unitPower(u, p);
  for (const t of computeTraits(units)) if (t.lvl >= 0) s += TRAIT_SCORE[t.lvl] * (t.trait.scope === 'team' ? 1.4 : 1);
  return s;
}

// 贪心选出上场的一组
function aiPickBoard(p) {
  const pool = p.units.slice(), chosen = [];
  const cap = p.boardCap();
  while (chosen.length < cap && pool.length) {
    let best = null, bestS = -Infinity;
    const cur = teamScore(chosen, p);
    for (const u of pool) {
      const s = teamScore([...chosen, u], p) - cur;
      if (s > bestS) { bestS = s; best = u; }
    }
    chosen.push(best); pool.splice(pool.indexOf(best), 1);
  }
  return chosen;
}

function aiArrange(p, pool) {
  const board = aiPickBoard(p);
  const bench = p.units.filter(u => !board.includes(u));
  for (const u of p.units) u.pos = { type: 'none' };
  // 前排：血最厚的近战放中间；后排：远程
  const melee = board.filter(u => u.card.melee && !u.card.classes.includes('assassin'))
    .sort((a, b) => b.card.hp * STAR_MULT[b.star - 1] - a.card.hp * STAR_MULT[a.star - 1]);
  for (const u of melee) u.pos = p.findFreeBoardSlot(true);
  for (const u of board.filter(u => !melee.includes(u))) u.pos = p.findFreeBoardSlot(false);

  // 备战席：留有对子的、有升星希望的、正在追 3 星的；留 2 个空位，多余的卖掉
  const chase = aiChase(p, pool);
  const value = u => unitPower(u, p) + p.copiesOf(u.card.id, u.star) * 3 + (u.items.length ? 5 : 0) + (chase && u.card.id === chase.id ? 50 : 0);
  bench.sort((a, b) => value(b) - value(a));
  const keep = CONFIG.benchSize - 2;
  bench.forEach((u, i) => {
    if (i < keep) u.pos = { type: 'bench', i };
    else p.sell(u, pool);
  });
}

// 主力：攻击输出最高的远程或刺客；坦克：生命最高的近战
function aiRoles(p) {
  const board = p.boardUnits();
  const dps = u => u.card.atk * u.card.as * STAR_MULT[u.star - 1] * (u.card.melee && !u.card.classes.includes('assassin') ? 0.6 : 1);
  const carry = board.slice().sort((a, b) => dps(b) - dps(a))[0];
  const tank = board.filter(u => u !== carry && u.card.melee).sort((a, b) => b.card.hp * STAR_MULT[b.star - 1] - a.card.hp * STAR_MULT[a.star - 1])[0];
  return { carry, tank, board };
}

function aiEquip(p) {
  const { carry, tank, board } = aiRoles(p);
  if (!board.length) return;
  const others = board.filter(u => u !== carry && u !== tank);
  for (let k = p.items.length - 1; k >= 0; k--) {
    const id = p.items[k];
    const prefer = isOffItem(id) ? [carry, tank, ...others] : [tank, carry, ...others];
    const cands = prefer.filter(Boolean);
    // 部件：先找身上有部件、能合成的；再找有空位的
    let u = ITEMS[id].comp && cands.find(x => x.items.some(i => ITEMS[i].comp));
    if (!u) u = cands.find(x => x.items.length < CONFIG.itemSlots);
    if (u) p.equip(k, u);
  }
}

// 正在追三星的牌：5 级以后，B 卡手里折算 ≥ 3 张（有 2 星就算），而且卡池里剩的还够凑齐 9 张
function aiChase(p, pool) {
  if (p.level < 5) return null;
  const cnt = {};
  for (const u of p.units) if (u.card.tier === 'B' && u.star < 3) cnt[u.card.id] = (cnt[u.card.id] || 0) + Math.pow(3, u.star - 1);
  const best = Object.entries(cnt)
    .filter(([id, n]) => n >= 3 && (!pool || n + (pool.remaining[id] || 0) >= 9))
    .sort((a, b) => b[1] - a[1])[0];
  return best ? p.units.find(u => u.card.id === best[0]).card : null;
}

// 定向：追三星时盯那张牌的阵营；否则盯场上人数最多、离下一档最近的偏好阵营
function aiFocus(p, pool) {
  const chase = aiChase(p, pool);
  if (chase) return chase.faction;
  const tr = p.traits().filter(t => t.trait.type === 'faction' && p.mains.includes(t.trait.id));
  const best = tr.sort((a, b) => b.count - a.count)[0];
  return best && best.count >= 3 ? best.trait.id : null;
}

// 商店里一张牌值多少
function aiCardScore(p, c, round) {
  if (p.wouldMerge(c)) return 100;
  const board = p.boardUnits();
  const traits = new Map(computeTraits(board).map(t => [t.trait.id, t]));
  let s = 0;
  const owned = p.units.filter(u => u.card.id === c.id).reduce((n, u) => n + Math.pow(3, u.star - 1), 0);
  if (owned) s += owned < CONFIG.maxStar[c.tier] * 3 ? 6 + owned : -10;   // 有了还能升星
  if (!board.some(u => u.card.id === c.id)) {
    for (const t of [c.faction, ...c.classes]) {
      const cur = traits.get(t);
      if (!cur) continue;
      const next = TRAITS[t].levels.find(n => n > cur.count);
      s += next && next - cur.count === 1 ? 5 : 2;   // 差一个就升档
    }
  }
  if (p.mains.includes(c.faction)) s += 4;
  s += c.tier === 'S' ? 8 : c.tier === 'A' ? (round >= 6 ? 4 : 2) : 0;
  if (p.units.length < p.boardCap() + 2) s += 6;   // 场上和备战席还凑不满时先补人
  return s;
}

// 选秀：牌按买牌的打分，部件按"能和已有部件合成"加分
function aiCarouselScore(p, opt, round) {
  if (!opt.card) return -1;
  let s = aiCardScore(p, opt.card, round) + (opt.card.tier === 'S' ? 10 : 0);
  if (p.items.some(i => ITEMS[i].comp) || p.boardUnits().some(u => u.items.some(i => ITEMS[i].comp))) s += 2;
  return s;
}

function aiTurn(p, pool, round) {
  aiArrange(p, pool);
  const chase = aiChase(p, pool), chasing = !!chase;
  // 追星：差得越少越舍得花钱（6 张以上时只留 10 金利息，暂缓升到 8 级）
  const near = chase ? p.units.filter(u => u.card.id === chase.id).reduce((n, u) => n + Math.pow(3, u.star - 1), 0) >= 6 : false;

  // 1. 升级：按曲线；有钱多时提前
  let targetLv = CONFIG.startLevel;
  for (const [r, lv] of AI_LEVEL_CURVE) if (round >= r) targetLv = lv;
  if (p.gold >= 50 && round >= 10) targetLv = Math.min(CONFIG.maxLevel, targetLv + 1);
  if (near) targetLv = Math.min(targetLv, Math.max(p.level, 7));
  while (p.level < targetLv && p.gold >= CONFIG.xpCost + (p.hp > 40 ? 10 : 0)) p.buyXp();

  // 2. 搜牌节奏：血多存利息；血少或在追三星就花钱刷
  const reserve = p.hp <= 30 ? 0 : near ? 10 : p.hp <= 50 ? 20 : chasing && round >= 8 ? 10 : Math.min(50, 10 * Math.floor(round / 2));
  const maxRolls = p.hp <= 30 ? 12 : near ? 10 : p.hp <= 50 ? 6 : chasing ? 8 : round >= 4 ? 1 : 0;
  const minScore = round <= 3 ? 0 : 4;

  for (let rolls = 0; ; rolls++) {
    const order = p.shop.map((c, i) => [c, i]).filter(([c]) => c).sort((a, b) => aiCardScore(p, b[0], round) - aiCardScore(p, a[0], round));
    for (const [c, i] of order) {
      const sc = aiCardScore(p, c, round);
      if (sc < minScore) continue;
      if (p.gold - c.cost < reserve && sc < 100 && !(chase && c.id === chase.id)) continue;   // 追的牌不受存钱限制
      if (p.buy(i, pool) === 'bench') {
        // 备战席满：卖掉最没用的一个再买
        const junk = p.benchUnits().sort((a, b) => unitPower(a, p) - unitPower(b, p))[0];
        if (junk && unitPower(junk, p) < sc / 4) { p.sell(junk, pool); p.buy(i, pool); }
      }
    }
    p.focus = aiFocus(p, pool);
    if (rolls >= maxRolls || p.gold - p.refreshCost() < reserve) break;
    p.refresh(pool);
  }
  aiArrange(p, pool);
  aiEquip(p);
}
