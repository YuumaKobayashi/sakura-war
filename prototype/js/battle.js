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

// 同名牌只算一次
function computeTraits(boardUnits) {
  const counts = {};
  const seen = new Set();
  for (const u of boardUnits) {
    if (u.card.monster || seen.has(u.card.id)) continue;
    seen.add(u.card.id);
    for (const t of [u.card.faction, ...u.card.classes]) counts[t] = (counts[t] || 0) + 1;
  }
  return Object.entries(counts).map(([id, count]) => {
    const trait = TRAITS[id];
    let lvl = -1;
    trait.levels.forEach((n, i) => { if (count >= n) lvl = i; });
    return { trait, count, lvl };
  }).sort((a, b) => (b.lvl - a.lvl) || (b.count - a.count));
}

function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

function buildSide(boardUnits, side) {
  const active = computeTraits(boardUnits).filter(t => t.lvl >= 0);
  return boardUnits.map(u => {
    const c = u.card, sm = STAR_MULT[u.star - 1];
    const buff = {};
    for (const t of active) {
      const applies = t.trait.scope === 'team' || c.faction === t.trait.id || c.classes.includes(t.trait.id);
      if (!applies) continue;
      for (const [k, v] of Object.entries(t.trait.buffs[t.lvl])) buff[k] = (buff[k] || 0) + v;
    }
    const items = u.items || [];
    for (const id of items) for (const [k, v] of Object.entries(ITEMS[id].buffs)) buff[k] = (buff[k] || 0) + v;
    const maxHp = c.hp * sm * (1 + (buff.hpPct || 0));
    const g = globalRC(side, u.pos.r, u.pos.c), w = hexWorld(g.R, g.c);
    return {
      card: c, star: u.star, side,
      x: w.x, y: w.y,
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
      items,
      asBuff: 0, asBuffT: 0,
      stun: 0, cd: 0.2 + Rand.fn() * 0.3,
      tauntBy: null, tauntT: 0,   // 被嘲讽：只能打嘲讽者
      shred: 0, shredT: 0,        // 被诅咒：护甲和魔抗下降
      target: null, dead: false, dmgDealt: 0, dmgTaken: 0, healed: 0,
      flash: 0, lunge: 0, lx: 0, ly: 0,   // 画面用：受击闪白、攻击前冲
    };
  });
}

class Battle {
  constructor(pA, pB, opts = {}) {
    this.players = [pA, pB];
    this.visual = !!opts.visual;
    this.units = [...buildSide(pA.boardUnits(), 0), ...buildSide(pB.boardUnits(), 1)];
    this.time = 0; this.over = false; this.winner = null;
    this.effects = []; this.texts = [];
    // 刺客：开场跳到敌方后排
    for (const u of this.units) {
      if (u.card.classes.includes('assassin')) u.y = u.side === 0 ? 0.5 : WORLD_H - 0.5;
    }
    this.checkEnd();
  }

  alive(side) { return this.units.filter(u => !u.dead && u.side === side); }

  runInstant() { while (!this.over) this.step(1 / 20); }

  step(dt) {
    if (this.over) return;
    this.time += dt;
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
    if (u.stun > 0) { u.stun -= dt; return; }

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
    if (u.mana >= u.card.mana) { this.cast(u); u.mana = 0; return; }
    if (d > u.range + 0.25) {
      const step = Math.min(2.4 * dt, d - u.range);
      u.x += (t.x - u.x) / d * step;
      u.y += (t.y - u.y) / d * step;
    } else if (u.cd <= 0) {
      this.attack(u, t);
      u.cd = 1 / (u.as * (1 + u.asBuff));
    }
  }

  // 防止棋子重叠
  separate() {
    const list = this.units.filter(u => !u.dead);
    const minD = 0.75;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d >= minD) continue;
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
    if (u.crit && Rand.fn() < u.crit) { dmg *= 1.5; crit = true; }
    this.damage(u, t, dmg, 'phys', crit);
    u.mana += 10 + u.manaHit;
    // 荆棘：把挨到的普攻伤害按比例反弹给攻击者（魔法伤害）
    if (t.thorns && !u.dead) this.damage(t, u, dmg * t.thorns, 'magic');
    if (this.visual) {
      const d = dist(u, t) || 1;
      u.lunge = 0.16; u.lx = (t.x - u.x) / d; u.ly = (t.y - u.y) / d;
      this.fx({ type: u.range > 1 ? 'shot' : 'slash', x1: u.x, y1: u.y, x2: t.x, y2: t.y,
        color: cardColor(u.card), t: 0.15 });
    }
  }

  // 返回护甲/魔抗减免后的伤害（护盾挡掉的也算）
  damage(src, t, amount, type, crit = false) {
    if (t.dead) return 0;
    const res = (type === 'phys' ? t.armor : t.mr) - t.shred;
    const total = amount * 100 / (100 + Math.max(0, res));
    let dmg = total;
    if (t.tempShield > 0) { const a = Math.min(t.tempShield, dmg); t.tempShield -= a; dmg -= a; }
    if (dmg > 0 && t.shield > 0) { const a = Math.min(t.shield, dmg); t.shield -= a; dmg -= a; }
    t.hp -= dmg;
    t.dmgTaken += total;
    t.mana += Math.min(10, amount * 0.05);
    if (this.visual) t.flash = 0.12;
    if (src) {
      src.dmgDealt += total;
      if (src.lifesteal) this.heal(src, total * src.lifesteal, false);
    }
    if (this.visual) {
      this.texts.push({ x: t.x + (Rand.fn() - 0.5) * 0.3, y: t.y - 0.3, t: 0.7,
        text: Math.round(total) + (crit ? '!' : ''),
        color: type === 'magic' ? '#7fd0ff' : crit ? '#ffd34d' : '#ffffff' });
    }
    if (t.hp <= 0) {
      t.hp = 0; t.dead = true;
      if (this.visual) this.fx({ type: 'puff', x: t.x, y: t.y, color: cardColor(t.card), t: 0.45 });
    }
    return total;
  }

  heal(t, amount, show = true) {
    if (t.dead || amount <= 0) return;
    t.healed += Math.min(amount, t.maxHp - t.hp);
    t.hp = Math.min(t.maxHp, t.hp + amount);
    if (show && this.visual) this.texts.push({ x: t.x, y: t.y - 0.3, t: 0.8, text: '+' + Math.round(amount), color: '#6ee07a' });
  }

  fx(e) { e.max = e.t; this.effects.push(e); }

  cast(u) {
    const s = SKILLS[u.card.skill];
    const v = skillValue(u.card, u.star, u.spellPct);
    const t = u.target && !u.target.dead ? u.target : this.nearestEnemy(u);
    if (this.visual) {
      this.texts.push({ x: u.x, y: u.y - 0.55, t: 0.9, text: s.name, color: '#ffd34d', big: true });
      this.fx({ type: 'cast', x: u.x, y: u.y, color: cardColor(u.card), t: 0.5 });
    }
    switch (u.card.skill) {
      case 'nuke':
        if (t) { this.damage(u, t, v, 'magic'); if (this.visual) this.fx({ type: 'beam', x1: u.x, y1: u.y, x2: t.x, y2: t.y, color: '#7fd0ff', t: 0.3 }); }
        break;
      case 'aoe':
        if (t) {
          for (const e of this.units) if (!e.dead && e.side !== u.side && dist(e, t) <= s.radius) this.damage(u, e, v, 'magic');
          if (this.visual) this.fx({ type: 'ring', x: t.x, y: t.y, r: s.radius, color: '#ff9b4d', t: 0.4 });
        }
        break;
      case 'heal': {
        const allies = this.units.filter(a => !a.dead && a.side === u.side);
        allies.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
        const a = allies[0] || u;
        this.heal(a, v);
        if (this.visual) this.fx({ type: 'ring', x: a.x, y: a.y, r: 0.6, color: '#6ee07a', t: 0.5 });
        break;
      }
      case 'shield':
        u.tempShield += v; u.tempShieldT = s.dur;
        if (this.visual) this.fx({ type: 'ring', x: u.x, y: u.y, r: 0.55, color: '#ffffff', t: 0.5 });
        break;
      case 'stun':
        if (t) {
          this.damage(u, t, v, 'magic');
          t.stun = Math.max(t.stun, s.dur);
          if (this.visual) { this.fx({ type: 'beam', x1: u.x, y1: u.y, x2: t.x, y2: t.y, color: '#ffd34d', t: 0.3 }); this.fx({ type: 'stun', x: t.x, y: t.y, t: s.dur }); }
        }
        break;
      case 'buff':
        u.asBuff = v; u.asBuffT = s.dur;
        if (this.visual) this.fx({ type: 'ring', x: u.x, y: u.y, r: 0.55, color: '#ff5f5f', t: 0.5 });
        break;

      case 'taunt': {
        const hit = this.enemiesNear(u, u, s.radius);
        for (const e of hit) { e.tauntBy = u; e.tauntT = s.dur; e.target = u; }
        u.tempShield += v; u.tempShieldT = s.dur;
        if (this.visual) this.fx({ type: 'taunt', x: u.x, y: u.y, r: s.radius, links: hit.map(e => [e.x, e.y]), t: 0.7 });
        break;
      }
      case 'whirl': {
        let sum = 0;
        for (const e of this.enemiesNear(u, u, s.radius)) sum += this.damage(u, e, v, 'phys');
        this.heal(u, sum * s.lifesteal);
        if (this.visual) this.fx({ type: 'whirl', x: u.x, y: u.y, r: s.radius, color: cardColor(u.card), t: 0.5 });
        break;
      }
      case 'charge': {
        const tt = this.pickEnemy(u, (a, b) => b.atk - a.atk);
        if (!tt) break;
        const x0 = u.x, y0 = u.y;
        this.landNear(u, tt, false);
        this.damage(u, tt, v, 'phys');
        tt.stun = Math.max(tt.stun, s.dur);
        u.target = tt;
        if (this.visual) { this.fx({ type: 'dash', x1: x0, y1: y0, x2: u.x, y2: u.y, color: cardColor(u.card), t: 0.4 }); this.fx({ type: 'stun', x: tt.x, y: tt.y, t: s.dur }); }
        break;
      }
      case 'ambush': {
        const tt = this.pickEnemy(u, (a, b) => a.hp - b.hp);
        if (!tt) break;
        const x0 = u.x, y0 = u.y;
        this.landNear(u, tt, true);
        const low = tt.hp / tt.maxHp < s.exec;
        this.damage(u, tt, low ? v * 2 : v, 'phys', low);
        u.target = tt;
        if (this.visual) this.fx({ type: 'blink', x1: x0, y1: y0, x2: u.x, y2: u.y, tx: tt.x, ty: tt.y, color: cardColor(u.card), t: 0.5 });
        break;
      }
      case 'volley': {
        if (!t) break;
        const list = [t, ...this.enemiesNear(u, t, 99).filter(e => e !== t).sort((a, b) => dist(a, t) - dist(b, t)).slice(0, s.targets - 1)];
        for (const e of list) {
          this.damage(u, e, v, 'phys');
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
          this.damage(u, cur, dmg, 'magic');
          if (this.visual) this.fx({ type: 'beam', x1: px, y1: py, x2: cur.x, y2: cur.y, color: '#8fd8ff', t: 0.3 + j * 0.06 });
          px = cur.x; py = cur.y; dmg *= s.decay;
          cur = this.enemiesNear(u, cur, 2.6).filter(e => !hit.has(e)).sort((a, b) => dist(a, { x: px, y: py }) - dist(b, { x: px, y: py }))[0];
        }
        break;
      }
      case 'mass':
        for (const a of this.units) if (!a.dead && a.side === u.side) {
          this.heal(a, v);
          if (this.visual) this.fx({ type: 'ring', x: a.x, y: a.y, r: 0.5, color: '#6ee07a', t: 0.5 });
        }
        break;
      case 'drain':
        if (t) {
          this.heal(u, this.damage(u, t, v, 'magic'));
          if (this.visual) this.fx({ type: 'drain', x1: t.x, y1: t.y, x2: u.x, y2: u.y, t: 0.6 });
        }
        break;
      case 'curse':
        if (t) {
          for (const e of this.enemiesNear(u, t, s.radius)) {
            this.damage(u, e, v, 'magic');
            e.shred = Math.max(e.shred, s.shred); e.shredT = s.dur;
          }
          if (this.visual) this.fx({ type: 'curse', x: t.x, y: t.y, r: s.radius, t: 0.7 });
        }
        break;
    }
  }

  // 以 c 为中心、半径 r 内活着的敌人（相对 u 而言）
  enemiesNear(u, c, r) { return this.units.filter(e => !e.dead && e.side !== u.side && dist(e, c) <= r); }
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
