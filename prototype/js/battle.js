'use strict';
/* =========================================================
 * battle.js —— 羁绊计算 + 自动战斗模拟
 * 棋盘是尖顶六边形格，共 8 行 × 7 列；相邻格中心距离 = 1
 * 世界坐标：x ∈ [0, 7.5]，y ∈ [0, WORLD_H]
 * 全局行号 R：0~3 是上半场（side 1），4~7 是下半场（side 0）；奇数行向右错半格
 * ========================================================= */

const HEX_DY = Math.sqrt(3) / 2;                         // 行距
const WORLD_W = CONFIG.boardCols + 0.5;
const WORLD_H = (CONFIG.rowsPerSide * 2 - 1) * HEX_DY + 1;
function hexWorld(R, c) { return { x: c + 0.5 + (R % 2 ? 0.5 : 0), y: R * HEX_DY + 0.5 }; }
// 玩家视角的 (r, c) → 全局行列；r = 0 是最靠近中线的一排
function globalRC(side, r, c) {
  return side === 0 ? { R: CONFIG.rowsPerSide + r, c } : { R: CONFIG.rowsPerSide - 1 - r, c: CONFIG.boardCols - 1 - c };
}

// 同名牌只算一次。extra：御签给的额外人数，如 { fire: 1 }，场上至少有 1 个该阵营的棋子才算
function computeTraits(boardUnits, extra = null) {
  const counts = {};
  const seen = new Set();
  for (const u of boardUnits) {
    if (u.card.monster || seen.has(u.card.id)) continue;
    seen.add(u.card.id);
    for (const t of [u.card.faction, ...u.card.classes]) counts[t] = (counts[t] || 0) + 1;
  }
  if (extra) for (const id in extra) if (counts[id]) counts[id] += extra[id];
  return Object.entries(counts).map(([id, count]) => {
    const trait = TRAITS[id];
    let lvl = -1;
    trait.levels.forEach((n, i) => { if (count >= n) lvl = i; });
    return { trait, count, lvl };
  }).sort((a, b) => (b.lvl - a.lvl) || (b.count - a.count));
}

function dist(a, b) { const dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }

// 一个上场单位的全部战斗状态。buff：羁绊和装备加成之和；tx：成员身上的羁绊特效
function makeFighter(c, star, side, x, y, buff = {}, tx = {}, items = []) {
  const sm = STAR_MULT[star - 1], maxHp = c.hp * sm * (1 + (buff.hpPct || 0));
  return {
    card: c, star, side, x, y,
    hp: maxHp, maxHp,
    atk: c.atk * sm * (1 + (buff.atkPct || 0)),
    as: c.as * (1 + (buff.asPct || 0)),
    range: c.range,
    armor: c.armor + (buff.armor || 0),
    mr: c.mr + (buff.mr || 0),
    mana: buff.manaStart || 0,
    shield: buff.shield || 0,
    tempShield: 0, tempShieldT: 0,
    spellPct: buff.spellPct || 0,
    lifesteal: buff.lifesteal || 0,
    crit: buff.crit || 0,
    regenPct: buff.regenPct || 0,
    manaHit: buff.manaHit || 0,
    thorns: buff.thorns || 0,
    items, tx,
    asBuff: 0, asBuffT: 0,
    stun: 0, cd: 0.2 + Rand.fn() * 0.3,
    tauntBy: null, tauntT: 0,   // 被嘲讽：只能打嘲讽者
    shred: 0, shredT: 0,        // 破甲：护甲和魔抗下降
    slow: 0, slowT: 0,          // 减速：攻速降低
    burn: 0, burnT: 0, burnBy: null, burnTick: 0,   // 灼烧：每秒损失最大生命的百分比，治疗减半
    hot: 0, hotT: 0,            // 持续回复（新生）
    over: null, overT: 0,       // 过载炮击：普攻溅射
    hits: 0, tideT: 4, echoT: 0, regrown: false, shocked: false,   // 羁绊特效用的计数
    summoned: false, owner: null,
    target: null, dead: false, dmgDealt: 0, dmgTaken: 0, healed: 0,
    flash: 0, lunge: 0, lx: 0, ly: 0,   // 画面用：受击闪白、攻击前冲
  };
}

// ---------------- 站位天赋 ----------------
// 准备阶段的提示和开战时的加成都用它。返回 Map：棋子 → { on 天赋是否生效, buff 开战时得到的加成, by 谁给的 }
// at：函数，给出棋子站在哪里；不传就用它现在的位置（拖动时预览用）
// 自己半场的两格是不是紧挨着
function hexNear(a, b) {
  const dr = a.r - b.r;
  if (dr === 0) return Math.abs(a.c - b.c) === 1;
  return (dr === 1 || dr === -1) && Math.abs(a.c + (a.r % 2) / 2 - b.c - (b.r % 2) / 2) < .6;
}
function stanceMap(boardUnits, at = null) {
  const list = boardUnits.filter(u => !u.card.monster).map(u => ({ u, pos: at ? at(u) : u.pos, cls: u.card.classes[0], v: stanceValue(u.card, u.star) }));
  const out = new Map(list.map(a => [a.u, { on: false, buff: {}, by: [] }]));
  const best = (a, key, v, src) => { const o = out.get(a.u); o.buff[key] = Math.max(o.buff[key] || 0, v); if (!o.by.includes(src.u)) o.by.push(src.u); };
  for (const a of list) {
    const o = out.get(a.u), near = list.filter(b => b !== a && hexNear(a.pos, b.pos));
    if (a.cls === 'guard') { o.on = near.length > 0; for (const b of near) best(b, 'shield', a.v, a); }
    else if (a.cls === 'priest') { o.on = near.length > 0; for (const b of near) best(b, 'manaStart', a.v, a); }
    else if (a.cls === 'brawler') { if ((o.on = a.pos.r === 0)) o.buff.hpPct = a.v; }
    else if (a.cls === 'knight') { if ((o.on = a.pos.c === 0 || a.pos.c === CONFIG.boardCols - 1)) o.buff.atkPct = a.v; }
    else if (a.cls === 'marksman') { if ((o.on = !near.length)) o.buff.asPct = a.v; }
    else o.on = a.cls !== 'mage' || near.some(b => b.cls === 'mage');
  }
  // 共鸣和祝祷都加初始法力，两样一起算
  for (const a of list) if (a.cls === 'mage' && out.get(a.u).on) { const b = out.get(a.u).buff; b.manaStart = (b.manaStart || 0) + a.v; }
  return out;
}

// p：玩家或野怪方。返回 { units, team }；team 是属于整支队伍的特效（流星、复苏、樱吹雪）
function buildSide(p, side) {
  const boardUnits = p.boardUnits(), slips = p.slips || [];
  const active = computeTraits(boardUnits, p.emblems).filter(t => t.lvl >= 0), stance = stanceMap(boardUnits);
  const team = {};
  for (const t of active) if (t.lvl >= 1 && t.trait.special.team) team[t.trait.special.key] = specialAt(t.trait, t.lvl);
  const units = boardUnits.map(u => {
    const c = u.card, buff = {}, tx = {};
    for (const t of active) {
      const member = c.faction === t.trait.id || c.classes.includes(t.trait.id);
      if (member && t.lvl >= 1 && !t.trait.special.team) tx[t.trait.special.key] = specialAt(t.trait, t.lvl);
      const applies = t.trait.scope === 'team' || member;
      if (!applies) continue;
      for (const [k, v] of Object.entries(t.trait.buffs[t.lvl])) buff[k] = (buff[k] || 0) + v;
    }
    const items = u.items || [];
    for (const id of items) for (const [k, v] of Object.entries(ITEMS[id].buffs)) buff[k] = (buff[k] || 0) + v;
    const add = b => { for (const [k, v] of Object.entries(b)) buff[k] = (buff[k] || 0) + v; };
    if (stance.has(u)) add(stance.get(u).buff);
    for (const key of slips) { const s = slipOf(key); if (s.buff) add(s.buff(u, p)); }
    const g = globalRC(side, u.pos.r, u.pos.c), w = hexWorld(g.R, g.c);
    return makeFighter(c, u.star, side, w.x, w.y, buff, tx, items);
  });
  for (const key of slips) { const s = slipOf(key); if (s.team) s.team(team, p); }
  return { units, team };
}

const METEOR_EVERY = 6, TIDE_EVERY = 4, PETAL_EVERY = 5;
// 奔袭和咒印挑目标的办法，准备阶段的预览也用。u 和 foes 里的元素都要有 x、y
function farthestFrom(u, foes) { return foes.reduce((a, b) => (dist(u, b) > dist(u, a) + 1e-6 ? b : a)); }
function facing(u, foes) { return foes.reduce((a, b) => { const da = Math.abs(a.x - u.x), db = Math.abs(b.x - u.x); return db < da - .1 || (db < da + .1 && dist(u, b) < dist(u, a)) ? b : a; }); }

class Battle {
  constructor(pA, pB, opts = {}) {
    this.players = [pA, pB];
    this.visual = !!opts.visual;
    const A = buildSide(pA, 0), B = buildSide(pB, 1);
    this.units = [...A.units, ...B.units];
    this.team = [A.team, B.team];
    for (const t of this.team) { if (t.meteor) t.meteor.t = METEOR_EVERY / 2; if (t.revive) t.revive.left = t.revive.n; if (t.petal) t.petal.t = PETAL_EVERY; }
    this.time = 0; this.over = false; this.winner = null;
    this.effects = []; this.texts = [];
    // 奔袭（刺客）：跳到离自己最远的敌人身后。先全部看好目标再一起跳；咒印（术士）：诅咒同一列最近的敌人
    const jumps = [];
    for (const u of this.units) {
      const cls = u.card.classes[0], foes = this.units.filter(e => e.side !== u.side);
      if (!foes.length) continue;
      if (cls === 'assassin') jumps.push([u, farthestFrom(u, foes)]);
      else if (cls === 'warlock') { const t = facing(u, foes); t.shred = Math.max(t.shred, STANCES.warlock.v); t.shredT = 6; }
    }
    for (const [u, t] of jumps) { this.landNear(u, t, true); u.target = t; }
    this.checkEnd();
  }

  alive(side) { return this.units.filter(u => !u.dead && u.side === side); }

  runInstant() { while (!this.over) this.step(1 / 20); }

  // 加时：伤害倍率随时间上涨，正常时间是 1
  get heat() { return this.time > CONFIG.overtime ? 1 + (this.time - CONFIG.overtime) * CONFIG.overtimeRamp : 1; }

  step(dt) {
    if (this.over) return;
    this.time += dt;
    for (const side of [0, 1]) {
      const m = this.team[side].meteor;
      if (m && (m.t -= dt) <= 0) { m.t += METEOR_EVERY; this.dropMeteor(side, m.k); }
      const p = this.team[side].petal;
      if (p && (p.t -= dt) <= 0) { p.t += PETAL_EVERY; this.petalStorm(side, p.dmg); }
    }
    for (const u of this.units) if (!u.dead) this.updateUnit(u, dt);
    this.separate();
    if (this.visual) {
      for (const u of this.units) { u.flash = Math.max(0, u.flash - dt); u.lunge = Math.max(0, u.lunge - dt); }
      for (const e of this.effects) e.t -= dt;
      this.effects = this.effects.filter(e => e.t > 0);
      for (const t of this.texts) { t.t -= dt; t.y -= dt * 0.8; }
      this.texts = this.texts.filter(t => t.t > 0);
    }
    this.checkEnd();
  }

  checkEnd() {
    const a = this.alive(0).length, b = this.alive(1).length;
    if (a === 0 || b === 0 || this.time >= CONFIG.battleTimeLimit) {
      this.over = true;
      this.winner = a && !b ? 0 : b && !a ? 1 : -1;
    }
  }

  nearestEnemy(u) {
    let best = null, bd = Infinity;
    for (const e of this.units) {
      if (e.dead || e.side === u.side) continue;
      const d = dist(u, e);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  updateUnit(u, dt) {
    if (u.regenPct) this.heal(u, u.maxHp * u.regenPct * dt, false);
    u.cd = Math.max(0, u.cd - dt);
    if (u.tempShieldT > 0) { u.tempShieldT -= dt; if (u.tempShieldT <= 0) u.tempShield = 0; }
    if (u.asBuffT > 0) { u.asBuffT -= dt; if (u.asBuffT <= 0) u.asBuff = 0; }
    if (u.shredT > 0) { u.shredT -= dt; if (u.shredT <= 0) u.shred = 0; }
    if (u.tauntT > 0) { u.tauntT -= dt; if (u.tauntT <= 0 || u.tauntBy.dead) { u.tauntT = 0; u.tauntBy = null; } }
    if (u.slowT > 0) { u.slowT -= dt; if (u.slowT <= 0) u.slow = 0; }
    if (u.overT > 0) { u.overT -= dt; if (u.overT <= 0) u.over = null; }
    if (u.hotT > 0) { u.hotT -= dt; this.heal(u, u.maxHp * u.hot * dt, false); }
    if (u.burnT > 0) {
      u.burnT -= dt; u.burnTick += dt;
      if (u.burnTick >= 0.5) { u.burnTick -= 0.5; this.damage(u.burnBy, u, u.maxHp * u.burn * 0.5, 'true', false, { proc: true, dot: true }); if (u.dead) return; }
      if (u.burnT <= 0) u.burn = 0;
    }
    if (u.tx.tide && (u.tideT -= dt) <= 0) {
      u.tideT += TIDE_EVERY; u.mana += u.tx.tide.mana;
      if (this.visual) this.fx({ type: 'nova', x: u.x, y: u.y, r: 0.6, color: '#4fa8ff', quiet: true, t: 0.5 });
    }
    if (u.stun > 0) { u.stun -= dt; return; }
    if (u.echoT > 0) { u.echoT -= dt; if (u.echoT <= 0) { this.cast(u, true); return; } }

    const taunted = u.tauntT > 0;
    if (taunted) u.target = u.tauntBy;
    if (!u.target || u.target.dead) u.target = this.nearestEnemy(u);
    let t = u.target;
    if (!t) return;
    let d = dist(u, t);
    if (d > u.range + 0.25 && !taunted) {
      // 不在射程内：换成最近的敌人，再往前走
      u.target = t = this.nearestEnemy(u);
      d = dist(u, t);
    }
    if (u.mana >= u.card.mana) { u.mana = 0; this.cast(u); return; }   // 先清零再放，技能击杀回的法力（追魂、收魂）才留得住
    if (d > u.range + 0.25) {
      const step = Math.min(2.4 * dt, d - u.range);
      u.x += (t.x - u.x) / d * step;
      u.y += (t.y - u.y) / d * step;
    } else if (u.cd <= 0) {
      this.attack(u, t);
      u.cd = 1 / (u.as * (1 + u.asBuff) * (1 - u.slow));
    }
  }

  // 防止棋子重叠
  separate() {
    const list = this.units.filter(u => !u.dead);
    const minD = 0.75;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        let dx = b.x - a.x, dy = b.y - a.y, d = dx * dx + dy * dy;
        if (d >= minD * minD) continue;
        d = Math.sqrt(d);
        if (d < 1e-4) { dx = Rand.fn() - 0.5; dy = Rand.fn() - 0.5; d = Math.hypot(dx, dy); }
        const push = (minD - d) / 2;
        a.x -= dx / d * push; a.y -= dy / d * push;
        b.x += dx / d * push; b.y += dy / d * push;
      }
    }
    for (const u of list) {
      u.x = Math.min(WORLD_W - 0.3, Math.max(0.3, u.x));
      u.y = Math.min(WORLD_H - 0.3, Math.max(0.3, u.y));
    }
  }

  attack(u, t) {
    let dmg = u.atk, crit = false;
    if (u.tx.rage) dmg *= 1 + u.tx.rage.k * (1 - u.hp / u.maxHp);
    if (u.crit && Rand.fn() < u.crit) { dmg *= 1.5; crit = true; }
    const x0 = u.x, y0 = u.y;
    this.damage(u, t, dmg, 'phys', crit);
    u.mana += 10 + u.manaHit;
    if (u.hitShred && u.asBuffT > 0) this.riders(u, t, { shred: u.hitShred, dur: 3 });
    // 荆棘：把挨到的普攻伤害按比例反弹给攻击者（魔法伤害）
    if (t.thorns && !u.dead) this.damage(t, u, dmg * t.thorns, 'magic', false, { proc: true });
    if (t.tx.chill && !u.dead) this.riders(u, u, { slow: t.tx.chill.slow, slowT: 2 });
    if (this.visual) {
      const d = dist(u, t) || 1;
      u.lunge = 0.16; u.lx = (t.x - u.x) / d; u.ly = (t.y - u.y) / d;
      this.fx({ type: u.range > 1 ? 'shot' : 'slash', x1: x0, y1: y0, x2: t.x, y2: t.y,
        color: cardColor(u.card), t: 0.15 });
    }
    // 分裂箭：另一个够得着的敌人
    if (u.tx.pierce) {
      const e = this.enemiesNear(u, u, u.range + 1).filter(e => e !== t).sort((a, b) => dist(a, t) - dist(b, t))[0];
      if (e) {
        this.damage(u, e, dmg * u.tx.pierce.k, 'phys', false, { light: true });
        if (this.visual) this.fx({ type: 'shot', x1: u.x, y1: u.y, x2: e.x, y2: e.y, color: cardColor(u.card), t: 0.18 });
      }
    }
    // 过载炮击：溅射
    if (u.over) {
      for (const e of this.enemiesNear(u, t, u.over.r)) if (e !== t) this.damage(u, e, dmg * u.over.k, 'phys', false, { light: true });
      if (this.visual) this.fx({ type: 'nova', x: t.x, y: t.y, r: u.over.r, color: '#ffb35c', sfx: 'boom', t: 0.35 });
    }
    // 静电：每第 n 次普攻放一道闪电
    if (u.tx.spark && ++u.hits >= u.tx.spark.n) {
      u.hits = 0;
      let px = u.x, py = u.y;
      for (const e of [t, ...this.enemiesNear(u, t, 2.2).filter(e => e !== t).sort((a, b) => dist(a, t) - dist(b, t))].slice(0, 3)) {
        this.damage(u, e, u.atk * u.tx.spark.k, 'magic', false, { light: true });
        if (this.visual) this.fx({ type: 'beam', x1: px, y1: py, x2: e.x, y2: e.y, color: '#8fd8ff', t: 0.25 });
        px = e.x; py = e.y;
      }
    }
  }

  // 站在 t 身边、带"援护"的守卫（最近的一个）
  protector(t) {
    if (t.tx.protect) return null;
    let best = null, bd = 1.65;
    for (const a of this.units) {
      if (a.dead || a.side !== t.side || !a.tx.protect) continue;
      const d = dist(a, t);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  // 返回护甲/魔抗减免后的伤害（护盾挡掉的也算）。type：phys | magic | true（无视双抗）
  // o.proc：特效造成的伤害，不再触发点燃、斩杀、援护；o.light：分裂箭、溅射、闪电，不触发援护；o.dot：灼烧，不回法力
  damage(src, t, amount, type, crit = false, o = {}) {
    if (t.dead) return 0;
    if (this.time > CONFIG.overtime && !o.heated) amount *= this.heat;   // heated：援护转走的那一份已经乘过了
    if (!o.proc && !o.light) {
      const g = this.protector(t);
      if (g) { this.damage(src, g, amount * g.tx.protect.k * 0.5, type, false, { proc: true, heated: true }); amount *= 1 - g.tx.protect.k; }
    }
    const res = type === 'true' ? 0 : (type === 'phys' ? t.armor : t.mr) - t.shred;
    const total = amount * 100 / (100 + Math.max(0, res));
    let dmg = total;
    if (t.tempShield > 0) { const a = Math.min(t.tempShield, dmg); t.tempShield -= a; dmg -= a; }
    if (dmg > 0 && t.shield > 0) {
      const a = Math.min(t.shield, dmg); t.shield -= a; dmg -= a;
      if (t.shield <= 0 && t.tx.shock && !t.shocked) this.shieldBreak(t);
    }
    t.hp -= dmg;
    t.dmgTaken += total;
    if (!o.dot) t.mana += Math.min(10, amount * 0.05);
    if (this.visual) t.flash = 0.12;
    if (src) {
      src.dmgDealt += total;
      if (src.owner) src.owner.dmgDealt += total;
      if (src.lifesteal) this.heal(src, total * src.lifesteal, false);
    }
    if (this.visual) {
      this.texts.push({ x: t.x + (Rand.fn() - 0.5) * 0.3, y: t.y - 0.3, t: 0.7,
        text: Math.round(total) + (crit ? '!' : ''),
        color: o.dot ? '#ff9b4d' : type === 'magic' ? '#7fd0ff' : crit ? '#ffd34d' : '#ffffff' });
    }
    if (src && !o.proc && t.hp > 0) {
      if (src.tx.burn) this.riders(src, t, { burn: src.tx.burn.pct });
      if (src.tx.execute && t.hp / t.maxHp < src.tx.execute.hp) {
        t.hp = 0;
        if (this.visual) this.label(t, '斩杀');
      }
    }
    if (t.hp <= 0) this.kill(t, src);
    else if (t.tx.regrow && !t.regrown && t.hp < t.maxHp / 2) {
      t.regrown = true; t.hot = t.tx.regrow.pct / 3; t.hotT = 3;
      if (this.visual) { this.label(t, '新生'); this.fx({ type: 'ring', x: t.x, y: t.y, r: 0.7, color: '#6ee07a', t: 0.6 }); }
    }
    return total;
  }

  kill(t, src) {
    const rv = this.team[t.side].revive;
    if (rv && rv.left > 0 && !t.summoned) {
      rv.left--;
      t.hp = t.maxHp * rv.pct;
      t.stun = t.slow = t.slowT = t.burn = t.burnT = t.shred = t.shredT = t.tauntT = 0; t.tauntBy = null;
      if (this.visual) { this.label(t, '复苏'); this.fx({ type: 'pillar', x: t.x, y: t.y, color: '#ffe9a8', sfx: 'heal', t: 0.9 }); }
      return;
    }
    t.hp = 0; t.dead = true;
    if (this.visual) this.fx({ type: 'puff', x: t.x, y: t.y, color: cardColor(t.card), t: 0.45 });
    if (t.tx.boom) {
      if (this.visual) this.fx({ type: 'nova', x: t.x, y: t.y, r: 1.6, color: '#ffa04a', sfx: 'boom', shake: 5, t: 0.5 });
      for (const e of this.enemiesNear(t, t, 1.6)) this.damage(t, e, t.maxHp * t.tx.boom.pct, 'magic', false, { proc: true });
    }
    if (!t.summoned) for (const w of this.units) if (!w.dead && w.tx.harvest) {
      w.mana += w.tx.harvest.mana; this.heal(w, w.maxHp * w.tx.harvest.heal, false);
      if (this.visual) this.fx({ type: 'drain', x1: t.x, y1: t.y, x2: w.x, y2: w.y, t: 0.5 });
    }
    if (src && !src.dead && src.tx.chase) {
      src.mana += src.tx.chase.mana;
      const next = this.pickEnemy(src, (a, b) => a.hp - b.hp);
      if (next) {
        const x0 = src.x, y0 = src.y;
        this.landNear(src, next, true); src.target = next;
        if (this.visual) this.fx({ type: 'blink', x1: x0, y1: y0, x2: src.x, y2: src.y, tx: next.x, ty: next.y, color: cardColor(src.card), t: 0.4 });
      }
    }
  }

  // 碎盾：开局护盾第一次被打破，震晕身边的敌人
  shieldBreak(t) {
    t.shocked = true;
    for (const e of this.enemiesNear(t, t, 1.6)) this.riders(t, e, { stunT: t.tx.shock.dur });
    if (this.visual) { this.label(t, '碎盾'); this.fx({ type: 'nova', x: t.x, y: t.y, r: 1.6, color: '#bfe0ff', sfx: 'dash', shake: 3, t: 0.45 }); }
  }

  // 流星：砸向敌人最密的地方
  dropMeteor(side, k) {
    const stars = this.alive(side).filter(u => u.card.faction === 'star');
    const me = stars[0]; if (!me) return;
    const c = this.densest(me, 1.5); if (!c) return;
    const dmg = stars.reduce((s, u) => s + u.atk, 0) * k;
    if (this.visual) this.fx({ type: 'meteor', x: c.x, y: c.y, r: 1.5, color: '#ff8fd0', sfx: 'boom', t: 0.7 });
    for (const e of this.enemiesNear(me, c, 1.5)) this.damage(me, e, dmg, 'magic', false, { proc: true });
  }

  // 樱吹雪（御签）：花瓣扫过全场，所有敌人受到魔法伤害
  petalStorm(side, dmg) {
    const me = this.alive(side)[0]; if (!me) return;
    if (this.visual) this.fx({ type: 'wave', x: me.x, y: me.y, dir: side === 0 ? -1 : 1, color: '#ff9ec4', sfx: 'whirl', shake: 2, petals: true, t: 0.9 });
    for (const e of this.enemiesNear(me, me, 99)) this.damage(null, e, dmg, 'magic', false, { proc: true });
  }

  heal(t, amount, show = true) {
    if (t.dead || amount <= 0) return;
    if (this.time > CONFIG.overtime) amount *= 0.5;
    if (t.burnT > 0) amount *= 0.5;
    const real = Math.min(amount, t.maxHp - t.hp);
    t.healed += real;
    t.hp += real;
    if (t.tx.overheal && amount > real) t.shield = Math.max(t.shield, Math.min(t.maxHp * t.tx.overheal.cap, t.shield + amount - real));
    if (show && this.visual) this.texts.push({ x: t.x, y: t.y - 0.3, t: 0.8, text: '+' + Math.round(amount), color: '#6ee07a' });
  }

  label(u, text) { this.texts.push({ x: u.x, y: u.y - 0.55, t: 0.9, text, color: '#ffd34d', big: true }); }
  fx(e) { e.max = e.t; this.effects.push(e); }

  // 命中附带效果。s 可以是技能本身，也可以是 { slow, slowT } 这样的小对象
  riders(u, e, s) {
    if (e.dead) return;
    if (s.burn) { e.burn = Math.max(e.burn, s.burn); e.burnT = Math.max(e.burnT, s.burnT || 3); e.burnBy = u; }
    if (s.slow) { e.slow = Math.max(e.slow, s.slow); e.slowT = Math.max(e.slowT, s.slowT || 3); }
    if (s.shred) { e.shred = Math.max(e.shred, s.shred); e.shredT = s.dur; }
    if (s.stunT) { e.stun = Math.max(e.stun, s.stunT); if (this.visual) this.fx({ type: 'stun', x: e.x, y: e.y, t: s.stunT }); }
    if (s.manaBurn) e.mana = Math.max(0, e.mana - s.manaBurn);
    if (s.knock) {
      const d = dist(u, e) || 1;
      e.x = Math.min(WORLD_W - 0.3, Math.max(0.3, e.x + (e.x - u.x) / d * s.knock));
      e.y = Math.min(WORLD_H - 0.3, Math.max(0.3, e.y + (e.y - u.y) / d * s.knock));
    }
  }
  // 技能命中：伤害 + 附带效果
  hit(u, e, v, type, s, crit = false) { const d = this.damage(u, e, v, type, crit); this.riders(u, e, s); return d; }
  splash(u, c, v, type, s) {
    if (!s.splash) return;
    for (const e of this.enemiesNear(u, c, s.splash.r)) if (e !== c) { this.damage(u, e, v * s.splash.k, type); if (s.knock) this.riders(u, e, { knock: s.knock }); }
    if (this.visual) this.fx({ type: 'nova', x: c.x, y: c.y, r: s.splash.r, color: cardColor(u.card), sfx: 'boom', t: 0.45 });
  }

  // echo：黄沙"回响"触发的第二次释放，不会再次回响
  cast(u, echo = false) {
    const s = SKILLS[u.card.skill];
    if (u.tx.echo && !echo && Rand.fn() < u.tx.echo.p) u.echoT = 0.35;
    if (u.tx.surge) for (const a of this.units) if (!a.dead && a.side === u.side && a.tx.surge) a.spellPct += a.tx.surge.sp;
    const v = skillValue(u.card, u.star, u.spellPct), sv = this.time > CONFIG.overtime ? v / 2 : v;   // sv：护盾数值，加时里减半
    const t = u.target && !u.target.dead ? u.target : this.nearestEnemy(u);
    if (this.visual) {
      this.texts.push({ x: u.x, y: u.y - 0.55, t: 0.9, text: s.name, color: '#ffd34d', big: true });
      this.fx({ type: 'cast', x: u.x, y: u.y, color: cardColor(u.card), t: 0.5 });
    }
    switch (s.tpl || u.card.skill) {
      case 'nuke':
        if (t) { this.hit(u, t, v, 'magic', s); if (this.visual) this.fx({ type: 'beam', x1: u.x, y1: u.y, x2: t.x, y2: t.y, color: '#7fd0ff', t: 0.3 }); }
        break;
      case 'aoe':
        if (t) {
          for (const e of this.units) if (!e.dead && e.side !== u.side && dist(e, t) <= s.radius) this.hit(u, e, v, 'magic', s);
          if (this.visual) this.fx({ type: 'ring', x: t.x, y: t.y, r: s.radius, color: '#ff9b4d', t: 0.4 });
        }
        break;
      case 'heal': {
        const allies = this.units.filter(a => !a.dead && a.side === u.side);
        allies.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
        for (const a of allies.slice(0, s.targets || 1)) {
          this.heal(a, v);
          if (this.visual) this.fx({ type: 'ring', x: a.x, y: a.y, r: 0.6, color: '#6ee07a', t: 0.5 });
        }
        break;
      }
      case 'shield':
        u.tempShield += sv; u.tempShieldT = s.dur;
        if (this.visual) this.fx({ type: 'ring', x: u.x, y: u.y, r: 0.55, color: '#ffffff', t: 0.5 });
        if (s.nova) {
          for (const e of this.enemiesNear(u, u, s.nova.r)) this.riders(u, e, { stunT: s.nova.stun });
          if (this.visual) this.fx({ type: 'nova', x: u.x, y: u.y, r: s.nova.r, color: cardColor(u.card), sfx: 'zap', t: 0.45 });
        }
        break;
      case 'stun':
        if (t) {
          for (const e of this.nearestTo(u, t, s.targets || 1)) {
            this.hit(u, e, v, 'magic', { ...s, stunT: s.dur });
            if (this.visual) this.fx({ type: 'beam', x1: u.x, y1: u.y, x2: e.x, y2: e.y, color: s.sig ? cardColor(u.card) : '#ffd34d', t: 0.3 });
          }
        }
        break;
      case 'buff':
        u.asBuff = v; u.asBuffT = s.dur; u.hitShred = s.hitShred || 0;
        if (this.visual) this.fx({ type: 'ring', x: u.x, y: u.y, r: 0.55, color: '#ff5f5f', t: 0.5 });
        break;

      case 'taunt': {
        const hit = this.enemiesNear(u, u, s.radius);
        for (const e of hit) { e.tauntBy = u; e.tauntT = s.dur; e.target = u; if (s.pull) this.landNear(e, u, false); }
        u.tempShield += sv; u.tempShieldT = s.dur;
        if (this.visual) this.fx({ type: 'taunt', x: u.x, y: u.y, r: s.radius, links: hit.map(e => [e.x, e.y]), t: 0.7 });
        break;
      }
      case 'whirl': {
        let sum = 0;
        for (const e of this.enemiesNear(u, u, s.radius)) sum += this.hit(u, e, v, 'phys', s);
        this.heal(u, sum * s.lifesteal);
        if (this.visual) this.fx({ type: 'whirl', x: u.x, y: u.y, r: s.radius, color: cardColor(u.card), t: 0.5 });
        break;
      }
      case 'charge': {
        const tt = this.pickEnemy(u, (a, b) => b.atk - a.atk);
        if (!tt) break;
        const x0 = u.x, y0 = u.y;
        this.landNear(u, tt, false);
        if (this.visual) this.fx({ type: 'dash', x1: x0, y1: y0, x2: u.x, y2: u.y, color: cardColor(u.card), t: 0.4 });
        this.hit(u, tt, v, 'phys', { stunT: s.dur });
        u.target = tt;
        this.splash(u, tt, v, 'phys', s);
        break;
      }
      case 'ambush': {
        for (let n = 0; n <= (s.recast || 0); n++) {
          const tt = this.pickEnemy(u, (a, b) => a.hp - b.hp);
          if (!tt) break;
          const x0 = u.x, y0 = u.y;
          this.landNear(u, tt, true);
          if (this.visual) this.fx({ type: 'blink', x1: x0, y1: y0, x2: u.x, y2: u.y, tx: tt.x, ty: tt.y, color: cardColor(u.card), t: 0.5 });
          u.target = tt;
          const low = tt.hp / tt.maxHp < s.exec;
          this.hit(u, tt, low ? v * 2 : v, 'phys', s, low);
          if (!tt.dead) break;   // 击杀了才会接着连斩
        }
        break;
      }
      case 'volley': {
        if (!t) break;
        for (const e of this.nearestTo(u, t, s.targets)) {
          this.hit(u, e, v, 'phys', s);
          if (this.visual) this.fx({ type: 'arrow', x1: u.x, y1: u.y, x2: e.x, y2: e.y, color: cardColor(u.card), t: 0.25 });
        }
        break;
      }
      case 'chain': {
        if (!t) break;
        const hit = new Set();
        let cur = t, px = u.x, py = u.y, dmg = v;
        for (let j = 0; j < s.jumps && cur; j++) {
          hit.add(cur);
          this.hit(u, cur, dmg, 'magic', s);
          if (this.visual) this.fx({ type: 'beam', x1: px, y1: py, x2: cur.x, y2: cur.y, color: '#8fd8ff', t: 0.3 + j * 0.06 });
          px = cur.x; py = cur.y; dmg *= s.decay;
          cur = this.enemiesNear(u, cur, 2.6).filter(e => !hit.has(e)).sort((a, b) => dist(a, { x: px, y: py }) - dist(b, { x: px, y: py }))[0];
        }
        break;
      }
      case 'mass':
        for (const a of this.units) if (!a.dead && a.side === u.side) {
          if (s.cleanse) { a.stun = a.slow = a.slowT = a.burn = a.burnT = a.shred = a.shredT = 0; }
          this.heal(a, v);
          if (this.visual) this.fx({ type: 'ring', x: a.x, y: a.y, r: 0.5, color: '#6ee07a', t: 0.5 });
        }
        break;
      case 'drain':
        if (t) {
          for (const e of this.nearestTo(u, t, s.targets || 1)) {
            this.heal(u, this.hit(u, e, v, 'magic', s));
            if (this.visual) this.fx({ type: 'drain', x1: e.x, y1: e.y, x2: u.x, y2: u.y, t: 0.6 });
          }
        }
        break;
      case 'curse':
        if (t) {
          for (const e of this.enemiesNear(u, t, s.radius)) {
            this.hit(u, e, v, 'magic', s);
          }
          if (this.visual) this.fx({ type: 'curse', x: t.x, y: t.y, r: s.radius, t: 0.7 });
        }
        break;

      // ---- 只有专属技能用的模板 ----
      case 'line': {   // 贯穿：施法者 → 目标方向整条线
        if (!t) break;
        const d = dist(u, t) || 1, dx = (t.x - u.x) / d, dy = (t.y - u.y) / d, L = 9;
        for (const e of this.enemiesNear(u, u, 99)) {
          const px = e.x - u.x, py = e.y - u.y, along = px * dx + py * dy, off = Math.abs(px * dy - py * dx);
          if (along > 0 && off < 0.65) this.hit(u, e, v, 'phys', s);
        }
        if (this.visual) this.fx({ type: 'lance', x1: u.x, y1: u.y, x2: u.x + dx * L, y2: u.y + dy * L, color: cardColor(u.card), sfx: 'crit', t: 0.45 });
        break;
      }
      case 'storm':
        for (let i = 0; i < s.bolts; i++) {
          const list = this.enemiesNear(u, u, 99); if (!list.length) break;
          const e = Rand.pick(list);
          if (this.visual) this.fx({ type: 'pillar', x: e.x, y: e.y, color: '#ffe27a', bolt: true, sfx: 'zap', t: 0.35 + i * 0.07 });
          this.hit(u, e, v, 'magic', s);
        }
        break;
      case 'inferno':
      case 'tsunami': {
        const fire = s.tpl === 'inferno';
        if (this.visual) this.fx({ type: 'wave', x: u.x, y: u.y, dir: u.side === 0 ? -1 : 1, color: fire ? '#ff7a3d' : '#4fb0ff', sfx: fire ? 'boom' : 'whirl', shake: 5, t: 0.9 });
        for (const e of this.enemiesNear(u, u, 99)) this.hit(u, e, v, 'magic', s);
        break;
      }
      case 'starfall': {
        const c = this.densest(u, s.radius); if (!c) break;
        if (this.visual) this.fx({ type: 'meteor', x: c.x, y: c.y, r: s.radius, color: '#ff8fd0', sfx: 'boom', t: 0.8 });
        for (const e of this.enemiesNear(u, { x: c.x, y: c.y }, s.radius)) this.hit(u, e, v, 'magic', s);
        break;
      }
      case 'judge': {
        const e = this.pickEnemy(u, (a, b) => b.hp - a.hp); if (!e) break;
        if (this.visual) this.fx({ type: 'pillar', x: e.x, y: e.y, color: '#fff0b8', sfx: 'crit', shake: 5, t: 0.8 });
        const d = this.hit(u, e, v, 'magic', s);
        for (const a of this.alive(u.side)) this.heal(a, d * s.share);
        break;
      }
      case 'freeze':
        for (const e of this.enemiesNear(u, u, s.radius)) this.hit(u, e, v, 'magic', s);
        if (this.visual) this.fx({ type: 'nova', x: u.x, y: u.y, r: s.radius, color: '#a8e4ff', sfx: 'curse', shake: 4, t: 0.6 });
        break;
      case 'overload':
        u.tempShield += sv; u.tempShieldT = s.dur;
        u.asBuff = s.as; u.asBuffT = s.dur; u.over = { r: s.radius, k: s.splash }; u.overT = s.dur;
        if (this.visual) this.fx({ type: 'nova', x: u.x, y: u.y, r: 0.9, color: '#ffb35c', sfx: 'forge', t: 0.5 });
        break;
      case 'bloom':
        for (const a of this.alive(u.side)) {
          this.heal(a, v); a.tempShield = Math.max(a.tempShield, sv * s.shieldK); a.tempShieldT = Math.max(a.tempShieldT, s.dur);
          if (this.visual) this.fx({ type: 'ring', x: a.x, y: a.y, r: 0.6, color: '#6ee07a', t: 0.6 });
        }
        break;
      case 'summon':
        for (let i = 0; i < s.count; i++) {
          const x = Math.min(WORLD_W - 0.3, Math.max(0.3, u.x + (i % 2 ? 0.8 : -0.8)));
          const w = makeFighter(sandWarrior(v, Math.round(u.atk * 0.6)), 1, u.side, x, u.y);
          w.summoned = true; w.owner = u;
          this.units.push(w);
          if (this.visual) this.fx({ type: 'pillar', x: w.x, y: w.y, color: '#e8b870', sfx: 'taunt', t: 0.6 });
        }
        break;
    }
  }

  // 以 c 为中心、半径 r 内活着的敌人（相对 u 而言）
  enemiesNear(u, c, r) { return this.units.filter(e => !e.dead && e.side !== u.side && dist(e, c) <= r); }
  // t 和离它最近的敌人，一共 n 个
  nearestTo(u, t, n) {
    if (n <= 1) return [t];
    return [t, ...this.enemiesNear(u, t, 99).filter(e => e !== t).sort((a, b) => dist(a, t) - dist(b, t)).slice(0, n - 1)];
  }
  // 身边 r 内同伴最多的敌人
  densest(u, r) {
    const es = this.enemiesNear(u, u, 99);
    let best = null, bn = -1;
    for (const e of es) { const n = es.filter(x => dist(x, e) <= r).length; if (n > bn) { bn = n; best = e; } }
    return best;
  }
  // 按 cmp 排序挑一个活着的敌人
  pickEnemy(u, cmp) { return this.units.filter(e => !e.dead && e.side !== u.side).sort(cmp)[0] || null; }
  // 落到目标身边：behind = 站到目标身后（远离目标己方的一侧），否则站在来的方向
  landNear(u, t, behind) {
    let dx, dy;
    if (behind) { dx = 0; dy = t.side === 1 ? -1 : 1; }
    else { const d = dist(u, t) || 1; dx = (u.x - t.x) / d; dy = (u.y - t.y) / d; }
    u.x = Math.min(WORLD_W - 0.3, Math.max(0.3, t.x + dx * 0.8));
    u.y = Math.min(WORLD_H - 0.3, Math.max(0.3, t.y + dy * 0.8));
  }
}
