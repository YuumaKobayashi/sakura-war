'use strict';
/* =========================================================
 * game.js —— 一局游戏的流程：回合、收入、配对、结算、淘汰
 * 阶段：setup → prep → battle → between → prep ... → over
 * ========================================================= */

const INTRO_TIME = 2.4;   // 开战动画时长（秒）
const CAROUSEL_PICK_TIME = 12;   // 选秀时玩家挑一张的时限（秒）
// 选秀回合：第 5 回合，之后每 7 回合（12、19、26 …），和野怪回合错开
function isCarouselRound(r) { return r >= 5 && (r - 5) % 7 === 0; }
const AI_NAMES =['阿青', '白露', '赤羽', '墨言', '青柠', '紫苏', '乌鸦', '松果'];

class Game {
  constructor(opts = {}) {
    this.headless = !!opts.headless;     // 无界面模式：8 个 AI，用于测试
    this.onChange = opts.onChange || (() => {});
    this.difficulty = AI_STYLES[opts.difficulty] ? opts.difficulty : 'normal';   // AI 难度，见 player.js
    this.pool = new MatchPool();
    this.players = [];
    for (let i = 0; i < 8; i++) {
      const human = !this.headless && i === 0;
      const p = new Player(i, human ? opts.name || '你' : 'AI·' + AI_NAMES[i], human);
      if (!human) p.mains = Rand.shuffle(FACTIONS.map(f => f.id)).slice(0, CONFIG.mainFactionCount);
      this.players.push(p);
    }
    this.round = 0; this.phase = 'setup'; this.timer = 0;
    this.logs = []; this.matches = []; this.humanMatch = null;
    this.speed = 1; this.postTimer = 0;
    this.hpHistory = [this.players.map(() => CONFIG.startHp)];   // 每回合结束时各玩家的生命
    this.humanDamage = {};    // 你的每张牌整局累计伤害
    this.lastStats = null;    // 你上一场战斗的统计
    this.carousel = null;
    this.star3 = new Set();   // 你这局合成过的 3 星
    this.playTime = 0;        // 这局实际玩了多少秒
    this.pairs = [];          // 这回合谁打谁，准备阶段一开始就排好：[{ a, b, ghost }]
    this.offer = null;        // 正等着你挑的御签：{ tier, keys, rerolled }
  }

  // ---------------- 续局存档 ----------------
  // 只在准备阶段存。战斗和选秀中途关掉网页，会回到最近一次准备阶段
  serialize() {
    const ref = u => [u.card.id, u.star, u.items];
    return {
      ver: GAME_VERSION, difficulty: this.difficulty, round: this.round, timer: Math.round(this.timer), playTime: Math.round(this.playTime), star3: [...this.star3],
      pool: { counts: this.pool.counts, ids: this.pool.cards.map(c => c.id), remaining: this.pool.remaining },
      players: this.players.map(p => ({
        hp: p.hp, gold: p.gold, level: p.level, xp: p.xp, mains: p.mains, items: p.items, focus: p.focus, streak: p.streak,
        alive: p.alive, rank: p.rank, shop: p.shop.map(c => c && c.id), shopLocked: p.shopLocked,
        slips: p.slips, emblems: p.emblems, interestCap: p.interestCap, extraSeats: p.extraSeats, freeRolls: p.freeRolls, recent: p.recent,
        units: p.units.map(u => [...ref(u), u.pos]), lastBoard: p.lastBoard && p.lastBoard.map(ref),
      })),
      pairs: this.pairs.map(m => [m.a.id, m.b.id, m.ghost]), offer: this.offer,
      hpHistory: this.hpHistory, logs: this.logs,
      humanDamage: Object.values(this.humanDamage).map(d => [d.card.id, Math.round(d.dmg)]),
    };
  }
  restore(d) {
    const card = id => { const c = CARD_BY_ID[id]; if (!c) throw new Error('存档里有不认识的牌 ' + id); return c; };
    const cards = d.pool.ids.map(card);
    this.pool.cards = cards; this.pool.counts = d.pool.counts; this.pool.remaining = { ...d.pool.remaining };
    this.pool.byTier = Object.fromEntries(['B', 'A', 'S'].map(t => [t, cards.filter(c => c.tier === t)]));
    d.players.forEach((s, i) => {
      const p = this.players[i];
      for (const k of ['hp', 'gold', 'level', 'xp', 'mains', 'items', 'focus', 'streak', 'alive', 'rank', 'shopLocked', 'slips', 'emblems', 'interestCap', 'extraSeats', 'freeRolls', 'recent']) p[k] = s[k];
      p.round = d.round;
      p.shop = s.shop.map(id => id && card(id));
      p.units = s.units.map(([id, star, items, pos]) => ({ uid: UID++, card: card(id), star, items, pos }));
      p.lastBoard = s.lastBoard ? s.lastBoard.map(([id, star, items]) => ({ card: card(id), star, items })) : undefined;
    });
    if (![...d.players.flatMap(p => p.slips), ...(d.offer ? d.offer.keys : [])].every(slipValid)) throw new Error('存档里有不认识的签');
    this.difficulty = AI_STYLES[d.difficulty] ? d.difficulty : 'normal'; this.offer = d.offer || null;
    this.pairs = d.pairs.map(([a, b, ghost]) => ({ a: this.players[a], b: this.players[b], ghost }));
    this.hpHistory = d.hpHistory; this.logs = d.logs; this.round = d.round; this.star3 = new Set(d.star3); this.playTime = d.playTime || 0;
    this.humanDamage = Object.fromEntries(d.humanDamage.map(([id, dmg]) => [id, { card: card(id), dmg }]));
    this.phase = 'prep'; this.timer = Math.max(15, d.timer);   // 回来后至少给 15 秒缓一缓
    this.onChange();
  }

  // 打完后写进对战记录的内容（store.js 会再清洗一遍）
  matchRecord() {
    const h = this.human, board = h.lastBoard || h.boardUnits();
    const snap = c => ({ id: c.id, name: c.name, tier: c.tier, cost: c.cost, faction: c.faction, classes: c.classes });
    return {
      ts: Date.now(), ver: GAME_VERSION, diff: this.difficulty, slips: h.slips, rank: h.rank, round: this.round, level: h.level, mins: Math.round(this.playTime / 60),
      star3: this.star3.size, mains: h.mains, names: this.players.map(p => p.name),
      traits: computeTraits(board, h.emblems).filter(t => t.lvl >= 0).map(t => [t.trait.id, t.count, t.lvl]),
      board: board.map(u => ({ card: snap(u.card), star: u.star, items: u.items })),
      mvp: Object.values(this.humanDamage).sort((a, b) => b.dmg - a.dmg).slice(0, 5).map(m => ({ card: snap(m.card), dmg: m.dmg })),
      hp: this.hpHistory,
    };
  }

  get human() { return this.players.find(p => p.isHuman) || null; }
  alive() { return this.players.filter(p => p.alive); }
  log(msg) { this.logs.unshift(`[${this.round}] ${msg}`); if (this.logs.length > 50) this.logs.pop(); }

  streakBonus(s) {
    const a = Math.abs(s);
    for (const [n, g] of CONFIG.streakBonus) if (a >= n) return g;
    return 0;
  }
  interest(p) { return Math.min(p.interestCap, Math.floor(p.gold / CONFIG.interestStep)); }
  income(p) { return CONFIG.baseIncome + this.interest(p) + this.streakBonus(p.streak); }
  baseDamage() { return CONFIG.baseDamage(this.round); }
  get pve() { return isPveRound(this.round); }

  // 野怪方：长得像一个玩家，但只有棋子
  monsterSide(wave) {
    const units = [];
    const melee = [], ranged = [];
    for (const [kind, n] of wave.mobs) for (let i = 0; i < n; i++) {
      const card = monsterCard(kind, wave.scale);
      (card.melee ? melee : ranged).push(card);
    }
    melee.forEach((card, i) => units.push({ card, star: 1, items: [], pos: { type: 'board', r: 0, c: COL_ORDER[i] } }));
    ranged.forEach((card, i) => units.push({ card, star: 1, items: [], pos: { type: 'board', r: 2, c: COL_ORDER[i] } }));
    return { name: '野怪·' + wave.title, isMonster: true, wave, level: 0, hp: 0, boardUnits: () => units };
  }

  // 赢了野怪：随机基础部件 + 金币
  grantLoot(p, loot) {
    const got = [];
    for (let i = 0; i < loot.comps; i++) { const c = Rand.pick(COMPONENTS); p.items.push(c.id); got.push(c.name); }
    p.gold += loot.gold;
    if (loot.gold) got.push(`${loot.gold} 金`);
    return got;
  }

  beginRound() {
    this.round++;
    for (const p of this.alive()) {
      p.round = this.round;
      p.gold += this.income(p);
      if (this.round > 1) p.addXp(CONFIG.xpPerRound);   // 开局已是 2 级，第 1 回合不发经验
      if (p.shopLocked) p.shopLocked = false;
      else p.refresh(this.pool, true);
      for (const key of p.slips) { const s = slipOf(key); if (s.round) s.round(p); }
    }
    this.log(`第 ${this.round} 回合开始` + (this.pve ? `（野怪：${pveWave(this.round).title}）` : isCarouselRound(this.round) ? '（选秀）' : SLIP_ROUNDS[this.round] ? '（求签）' : ''));
    if (isCarouselRound(this.round)) { this.startCarousel(); return; }
    this.enterPrep();
  }

  enterPrep() {
    this.makePairs();
    const tier = SLIP_ROUNDS[this.round];
    for (const p of this.alive()) {
      if (p.isHuman) { this.offer = tier ? { tier, keys: drawSlips(p, this, tier), rerolled: false } : null; continue; }
      if (tier) { const keys = drawSlips(p, this, tier); if (keys.length) takeSlip(p, this, this.aiStyle(p).pickSlip(p, keys)); }
      aiTurn(p, this.pool, this.round, this.aiStyle(p));
    }
    // 困难：下一个打你的 AI 会照着你上回合的站位来摆
    const m = this.nextMatch(this.human);
    if (m && !m.ghost && this.aiStyle(m.foe).counter) aiCounter(m.foe, this.human);
    this.phase = 'prep';
    this.timer = CONFIG.prepTime;
    this.carousel = null;
    this.onChange();
  }
  aiStyle(p) { return AI_STYLES[p.style || this.difficulty]; }

  // ---------------- 配对 ----------------
  // 随机排几十次，挑重复最少的一次：上一场刚打过的最不该再碰到，往前两场次之
  makePairs() {
    this.pairs = [];
    if (this.pve) return;
    const again = (p, q) => { const k = p.recent.indexOf(q.id); return k < 0 ? 0 : [10, 3, 1][k] || 0; };
    let best = null, low = Infinity;
    for (let n = 0; n < 40 && low > 0; n++) {
      const list = Rand.shuffle(this.alive().slice()), pairs = [];
      let cost = 0;
      for (let i = 0; i < list.length; i += 2) {
        let a = list[i], b = list[i + 1];
        const ghost = !b;   // 奇数人时，落单的打另一个人的镜像
        if (ghost) b = Rand.pick(list.filter(p => p !== a));
        else if (b.isHuman) [a, b] = [b, a];   // 玩家固定在下半场
        pairs.push({ a, b, ghost });
        cost += again(a, b) + (ghost ? 0 : again(b, a));
      }
      if (cost < low) { low = cost; best = pairs; }
    }
    this.pairs = best;
    for (const { a, b, ghost } of best) {
      a.recent = [b.id, ...a.recent].slice(0, 3);
      if (!ghost) b.recent = [a.id, ...b.recent].slice(0, 3);
    }
  }
  // p 这回合的对手：{ foe, ghost }，野怪回合是 null
  nextMatch(p) {
    const m = p && this.pairs.find(m => m.a === p || (m.b === p && !m.ghost));
    return m ? { foe: m.a === p ? m.b : m.a, ghost: m.ghost } : null;
  }

  // ---------------- 御签 ----------------
  pickSlip(key) {
    if (!this.offer || !this.offer.keys.includes(key)) return false;
    this.offer = null;
    takeSlip(this.human, this, key);
    for (const u of this.human.units) if (u.star === 3) this.star3.add(u.card.id);   // 送的牌也可能凑出 3 星
    this.log(`求到${SLIP_TIERS[slipOf(key).tier].name}签【${slipOf(key).title}】`);
    this.onChange();
    return true;
  }
  rerollSlips() {
    const o = this.offer;
    if (!o || o.rerolled) return false;
    this.offer = { tier: o.tier, keys: drawSlips(this.human, this, o.tier, o.keys), rerolled: true };
    this.onChange();
    return true;
  }

  // ---------------- 选秀 ----------------
  // 摆出"存活人数 + 1"张牌，每张带一个装备部件；血少的先挑
  startCarousel() {
    const alive = this.alive(), n = alive.length + 1;
    const late = this.round >= 12;
    const options = [];
    const draw = tier => {
      const cands = this.pool.byTier[tier].filter(c => this.pool.remaining[c.id] > 0 && !options.some(o => o.card === c));
      if (!cands.length) return null;
      const c = Rand.pick(cands); this.pool.take(c.id); return c;
    };
    const sCount = late ? Math.min(2, Math.floor((this.round - 5) / 7)) : 0;   // 第 12 回合 1 张 S，19 回合起 2 张
    for (let i = 0; i < n; i++) {
      const tier = i < sCount ? 'S' : late ? 'A' : i < 2 ? 'A' : 'B';
      const card = draw(tier) || draw('A') || draw('B');
      options.push({ card, item: Rand.pick(COMPONENTS).id, by: null });
    }
    Rand.shuffle(options);
    const order = Rand.shuffle(alive.slice()).sort((a, b) => a.hp - b.hp);
    this.carousel = { options, order, idx: 0, timer: CAROUSEL_PICK_TIME, delay: 1.2, humanTurn: false, done: false, endDelay: 0 };
    this.phase = 'carousel';
    this.onChange();
    if (this.headless) { while (!this.carousel.done) this.carouselStep(); this.finishCarousel(); }
  }

  // 轮到下一个人：AI 立刻挑，玩家等点击
  carouselStep() {
    const c = this.carousel;
    if (c.idx >= c.order.length) { c.done = true; c.endDelay = 1.6; c.humanTurn = false; this.onChange(); return; }
    const p = c.order[c.idx];
    if (p.isHuman) { c.humanTurn = true; c.timer = CAROUSEL_PICK_TIME; this.onChange(); return; }
    const free = c.options.filter(o => !o.by);
    const best = free.sort((a, b) => aiCarouselScore(p, b, this.round) - aiCarouselScore(p, a, this.round))[0];
    this.carouselPick(p, best);
  }

  carouselPick(p, opt) {
    const c = this.carousel;
    if (!opt || opt.by) return false;
    opt.by = p;
    p.items.push(opt.item);
    const k = p.freeBenchIndex();
    if (k >= 0) {
      p.units.push({ uid: UID++, card: opt.card, star: 1, items: [], pos: { type: 'bench', i: k } });
      const star = p.checkMerge(opt.card.id);
      if (p.isHuman && star) { this.log(`${opt.card.name} 升到 ${star} 星`); if (star === 3) this.star3.add(opt.card.id); }
    } else {
      p.gold += opt.card.cost; this.pool.give(opt.card.id, 1);   // 备战席满：直接折成金币
      if (p.isHuman) this.log(`备战席满了，${opt.card.name} 折成 ${opt.card.cost} 金`);
    }
    if (p.isHuman) this.log(`选秀拿到 ${opt.card.name} + ${ITEMS[opt.item].name}`);
    c.humanTurn = false; c.idx++; c.delay = 0.55;
    this.onChange();
    return true;
  }

  finishCarousel() {
    for (const o of this.carousel.options) if (!o.by && o.card) this.pool.give(o.card.id, 1);
    this.enterPrep();
  }

  updateCarousel(dt) {
    const c = this.carousel;
    if (c.done) { c.endDelay -= dt; if (c.endDelay <= 0) this.finishCarousel(); return; }
    if (c.humanTurn) {
      c.timer -= dt;
      if (c.timer <= 0) this.carouselPick(this.human, Rand.pick(c.options.filter(o => !o.by)));
      return;
    }
    c.delay -= dt;
    if (c.delay <= 0) this.carouselStep();
  }

  startBattles() {
    if (this.phase !== 'prep' || this.offer) return;   // 签还没挑，先不开打
    const h = this.human;
    if (h && h.alive) {
      const n = h.autoFill();
      if (n) this.log(`场上有空位，自动上阵了 ${n} 个棋子`);
    }
    this.matches = [];
    this.humanMatch = null;
    const pairs = this.pve ? this.alive().map(a => ({ a, b: this.monsterSide(pveWave(this.round)), pve: true, ghost: false })) : this.pairs;
    for (const pair of pairs) {
      const m = { ...pair, battle: new Battle(pair.a, pair.b, { visual: pair.a.isHuman }) };
      this.matches.push(m);
      if (m.a.isHuman) this.humanMatch = m;
      else m.battle.runInstant();
    }
    this.phase = 'battle';
    this.postTimer = 1.5;
    this.intro = this.humanMatch ? INTRO_TIME : 0;   // 开战动画期间战斗暂停
    if (this.humanMatch) this.log(`对战 ${this.humanMatch.b.name}${this.humanMatch.ghost ? '（镜像）' : ''}`);
    this.lastLoot = null;
    this.onChange();
  }

  skipBattle() {
    if (this.phase === 'battle' && this.humanMatch && !this.humanMatch.battle.over) {
      this.humanMatch.battle.runInstant();
      this.postTimer = 0.3;
    }
  }

  update(dt) {
    this.playTime += dt;
    if (this.phase === 'prep') {
      if (!this.offer) this.timer -= dt;   // 挑签的时候不计时
      if (this.timer <= 0) this.startBattles();
    } else if (this.phase === 'battle') {
      if (this.intro > 0) { this.intro = Math.max(0, this.intro - dt); return; }
      const b = this.humanMatch && this.humanMatch.battle;
      if (b && !b.over) {
        let acc = dt * this.speed;
        while (acc > 1e-9 && !b.over) { const s = Math.min(acc, 1 / 30); b.step(s); acc -= s; }
      } else {
        this.postTimer -= dt;
        if (this.postTimer <= 0) this.resolveRound();
      }
    } else if (this.phase === 'carousel') {
      this.updateCarousel(dt);
    } else if (this.phase === 'between') {
      this.beginRound();
    }
  }

  resolveRound() {
    const dmg = (b, side) => this.baseDamage() +
      b.alive(side).filter(u => !u.summoned).reduce((s, u) => s + u.star + TIER_INFO[u.card.tier].dmg, 0);
    const win = p => { p.streak = p.streak > 0 ? p.streak + 1 : 1; p.gold += CONFIG.winGold + (p.slips.includes('bounty') ? 3 : 0); if (p.slips.includes('mend')) p.healHp(2); };
    const lose = (p, d) => { p.streak = p.streak < 0 ? p.streak - 1 : -1; p.hp -= d; if (p.slips.includes('bounty')) p.gold += 2; return d; };

    if (this.humanMatch) this.recordStats(this.humanMatch);
    for (const m of this.matches) {
      const b = m.battle, w = b.winner;
      let humanMsg = null;
      if (m.pve) {
        // 野怪回合：不影响连胜连败；赢了拿战利品，输了按剩下的野怪数扣血
        if (w === 0) {
          const got = this.grantLoot(m.a, m.b.wave.loot);
          humanMsg = `击败野怪，获得：${got.join('、')}`;
          if (m === this.humanMatch) this.lastLoot = got;
        } else {
          const d = 1 + b.alive(1).length;
          m.a.hp -= d;
          humanMsg = `没打过野怪，损失 ${d} 点生命`;
        }
        if (m === this.humanMatch) this.log(humanMsg);
        continue;
      }
      if (w === 0) {
        win(m.a);
        if (!m.ghost) lose(m.b, dmg(b, 0));
        humanMsg = `胜利！+${CONFIG.winGold + (m.a.slips.includes('bounty') ? 3 : 0)} 金`;
      } else if (w === 1) {
        const d = lose(m.a, dmg(b, 1));
        if (!m.ghost) win(m.b);
        humanMsg = `失败，损失 ${d} 点生命`;
      } else {
        const d = lose(m.a, dmg(b, 1));
        if (!m.ghost) lose(m.b, dmg(b, 0));
        humanMsg = `超时平局，损失 ${d} 点生命`;
      }
      if (m === this.humanMatch) this.log(humanMsg);
    }

    this.hpHistory.push(this.players.map(p => Math.max(0, p.hp)));

    // 淘汰：血量越低名次越靠后
    let aliveCount = this.alive().length;
    const dead = this.alive().filter(p => p.hp <= 0).sort((a, b) => a.hp - b.hp);
    for (const p of dead) this.eliminate(p, aliveCount--);

    const alive = this.alive();
    if (alive.length <= 1) {
      if (alive[0]) alive[0].rank = 1;
      this.phase = 'over';
    } else if (this.human && !this.human.alive) {
      this.phase = 'over';
    } else {
      this.phase = 'between';
    }
    this.onChange();
  }

  // 出局：记下名次和最后的阵容，手里的牌全部还给卡池
  eliminate(p, rank) {
    p.rank = rank;
    p.alive = false;
    p.hp = 0;
    p.lastBoard = p.boardUnits().map(u => ({ card: u.card, star: u.star, items: u.items.slice() }));
    p.returnAll(this.pool);
    this.log(`${p.name} 被淘汰，第 ${p.rank} 名`);
  }

  // 认输：按现在还活着的人数算名次，这一局到此为止
  surrender() {
    const h = this.human;
    if (!h || !h.alive || this.phase === 'setup' || this.phase === 'over') return;
    this.eliminate(h, this.alive().length);
    this.hpHistory.push(this.players.map(p => Math.max(0, p.hp)));
    this.carousel = null; this.humanMatch = null; this.offer = null;
    this.phase = 'over';
    this.onChange();
  }

  // 记下你这一场每个棋子的输出、承伤、治疗；同时累计整局输出
  recordStats(m) {
    const b = m.battle;
    this.lastStats = {
      round: this.round, opp: m.b.name + (m.ghost ? '（镜像）' : ''),
      result: b.winner === 0 ? '胜利' : b.winner === 1 ? '失败' : '平局',
      units: b.units.filter(u => !u.summoned).map(u => ({ card: u.card, star: u.star, side: u.side, dealt: u.dmgDealt, taken: u.dmgTaken, healed: u.healed, dead: u.dead })),
    };
    for (const u of b.units) if (u.side === 0 && !u.summoned) {
      const r = this.humanDamage[u.card.id] = this.humanDamage[u.card.id] || { card: u.card, dmg: 0 };
      r.dmg += u.dmgDealt;
    }
  }

  // 无界面跑完一整局（测试用）
  runHeadless(maxRounds = 100) {
    while (this.phase !== 'over' && this.round < maxRounds) {
      this.beginRound();
      this.startBattles();
      this.resolveRound();
    }
    return this;
  }
}
