'use strict';
/* =========================================================
 * pool.js —— 每局卡池生成（分层抽取） + 共享卡池 + 商店刷新
 * ========================================================= */

class MatchPool {
  constructor() {
    let counts, picked;
    // 最多尝试 50 次，保证每个职业都有足够的牌
    for (let attempt = 0; attempt < 50; attempt++) {
      counts = {
        B: Rand.int(...CONFIG.matchCount.B),
        A: Rand.int(...CONFIG.matchCount.A),
        S: Rand.int(...CONFIG.matchCount.S),
      };
      picked = {
        B: this.stratified('B', counts.B),
        A: this.stratified('A', counts.A),
        S: Rand.shuffle(CARDS.filter(c => c.tier === 'S')).slice(0, counts.S),
      };
      if (this.classesOk([...picked.B, ...picked.A])) break;
    }
    this.counts = counts;
    this.byTier = picked;
    this.cards = [...picked.S, ...picked.A, ...picked.B];
    this.remaining = {};
    for (const c of this.cards) this.remaining[c.id] = CONFIG.copies[c.tier];
  }

  // 按阵营在总卡池中的占比分配名额，再在阵营内随机抽
  stratified(tier, n) {
    const all = CARDS.filter(c => c.tier === tier);
    const groups = FACTIONS.map(f => all.filter(c => c.faction === f.id));
    const raw = groups.map(g => n * g.length / all.length);
    const quota = raw.map(v => Math.floor(v));
    let rest = n - quota.reduce((a, b) => a + b, 0);
    const order = raw.map((v, i) => [v - Math.floor(v) + Rand.fn() * 1e-6, i]).sort((a, b) => b[0] - a[0]);
    for (let k = 0; rest > 0; k++, rest--) quota[order[k % order.length][1]]++;
    const out = [];
    groups.forEach((g, i) => out.push(...Rand.shuffle(g.slice()).slice(0, quota[i])));
    return out;
  }

  classesOk(list) {
    const cnt = {};
    for (const c of list) for (const k of c.classes) cnt[k] = (cnt[k] || 0) + 1;
    return CLASSES.every(k => (cnt[k.id] || 0) >= CONFIG.minPerClass);
  }

  factionCount(fid) {
    const r = { B: 0, A: 0, S: 0 };
    for (const c of this.cards) if (c.faction === fid) r[c.tier]++;
    return r;
  }

  take(id) {
    if (this.remaining[id] > 0) { this.remaining[id]--; return true; }
    return false;
  }
  give(id, n) { if (id in this.remaining) this.remaining[id] += n; }

  rollTier(level) {
    const odds = CONFIG.shopOdds[level];
    let r = Rand.fn() * 100;
    const tiers = ['B', 'A', 'S'];
    for (let i = 0; i < 3; i++) { r -= odds[i]; if (r < 0) return tiers[i]; }
    return 'B';
  }

  // focus：定向刷新时只出带这个阵营/职业的牌；owned：定向时这些牌（你已有的）权重更高
  pickCard(tier, mains, focus = null, owned = null) {
    let cands = this.byTier[tier].filter(c => this.remaining[c.id] > 0);
    if (focus) cands = cands.filter(c => c.faction === focus || c.classes.includes(focus));
    if (!cands.length) return null;
    if (!focus && mains.length && Rand.chance(CONFIG.mainFactionChance)) {
      const m = cands.filter(c => mains.includes(c.faction));
      if (m.length) cands = m;
    }
    const boost = focus && owned ? CONFIG.focusOwnedWeight : 1;
    return Rand.weighted(cands, c => this.remaining[c.id] * (boost > 1 && owned.has(c.id) ? boost : 1));
  }

  rollShop(level, mains, focus = null, owned = null) {
    const shop = [];
    for (let i = 0; i < CONFIG.shopSize; i++) {
      const t = this.rollTier(level);
      const order = t === 'S' ? ['S', 'A', 'B'] : t === 'A' ? ['A', 'B'] : ['B', 'A'];
      let card = null;
      // 定向：先在该阵营/职业里按品质找，找不到再退回普通规则
      if (focus) for (const tt of order) { card = this.pickCard(tt, mains, focus, owned); if (card) break; }
      if (!card) for (const tt of order) { card = this.pickCard(tt, mains); if (card) break; }
      shop.push(card);
    }
    return shop;
  }
}
