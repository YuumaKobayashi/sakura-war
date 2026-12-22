'use strict';
/* =========================================================
 * rules.js —— 规则讲解页
 * 第一次开局前可以选择先看；之后从主界面或暂停菜单里打开。
 * 文中数字直接读 CONFIG / TRAITS，规则改了这里会跟着变。
 * ========================================================= */

const RULES = (() => {
  const K = CONFIG;
  const pct = v => `${Math.round(v * 100)}%`;
  const kbd = s => `<kbd>${s}</kbd>`;
  const tier = t => `<span class="rb-tier" style="--tc:${TIER_INFO[t].color}">${t}</span>`;

  const lvKeys = Object.keys(K.levelXp).map(Number).filter(l => l >= K.startLevel);
  const oddsRows = (() => {
    const rows = [];
    for (let lv = 1; lv <= K.maxLevel; lv++) {
      const o = K.shopOdds[lv], last = rows[rows.length - 1];
      if (last && last.o.join() === o.join()) last.to = lv; else rows.push({ from: lv, to: lv, o });
    }
    return rows;
  })();
  const teamTraits = Object.values(TRAITS).filter(t => t.scope === 'team').map(t => t.name).join('、');
  const slipRounds = Object.keys(SLIP_ROUNDS).join('、');
  const traitDir = id => describeBuff(TRAITS[id].buffs[0]).replace(/[+\d.%]+/g, '').replace(/，/g, ' · ');
  const SKILL_BRIEF = {
    nuke: '对当前目标造成大量魔法伤害',
    aoe: '对目标和周围的敌人造成魔法伤害',
    heal: '治疗生命比例最低的友军',
    shield: `给自己加护盾，持续 ${SKILLS.shield.dur} 秒`,
    stun: `造成魔法伤害并眩晕 ${SKILLS.stun.dur} 秒`,
    buff: `自身攻速大幅提升，持续 ${SKILLS.buff.dur} 秒`,
    taunt: `逼 2 格内的敌人攻击自己 ${SKILLS.taunt.dur} 秒，并加护盾`,
    whirl: '砍身边所有敌人（物理），按伤害回血',
    charge: `冲向攻击力最高的敌人，物理伤害 + 眩晕 ${SKILLS.charge.dur} 秒`,
    ambush: `闪到生命最少的敌人身后一刀；目标血少于 ${pct(SKILLS.ambush.exec)} 时伤害翻倍`,
    volley: `同时射 ${SKILLS.volley.targets} 个敌人（物理）`,
    chain: `闪电在敌人之间弹 ${SKILLS.chain.jumps} 次，逐跳衰减`,
    mass: '全体友军各回一点血',
    drain: '魔法伤害，并回复等量生命',
    curse: `小范围魔法伤害，护甲和魔抗 −${SKILLS.curse.shred}，持续 ${SKILLS.curse.dur} 秒`,
  };

  const PAGES = [
    {
      key: '目标', title: '活到最后',
      html: () => `
        <p class="rb-lead">${8} 名玩家同场，每人 <b>${K.startHp}</b> 点生命。每回合两两对战，输的一方扣生命，归零即被淘汰。<br>按淘汰顺序排名，<b>最后存活的人是第 1 名</b>。</p>
        <div class="rb-flow">
          <div><b>回合开始</b><span>领收入 · +${K.xpPerRound} 经验<br>商店自动刷新</span></div>
          <i></i>
          <div><b>准备 ${K.prepTime} 秒</b><span>买牌 · 卖牌 · 升级<br>把棋子摆上棋盘</span></div>
          <i></i>
          <div><b>战斗</b><span>全自动对战<br>输了扣生命</span></div>
        </div>
        <ul class="rb-list">
          <li>第 1–3 回合和之后每 7 回合（9、16、23 …）是<b>野怪回合</b>：大家各自打野怪，赢了掉装备，详见“装备”页。</li>
          <li>第 5 回合和之后每 7 回合（12、19、26 …）是<b>选秀回合</b>：场上摆出一排牌，每张带一个装备部件，<b>血量最少的人先挑</b>。从第 12 回合起会出现传说（S）卡。</li>
          <li>第 ${slipRounds} 回合<b>求签</b>：三支里挑一支，效果持续整局，详见“御签”页。</li>
          <li>对手随机配对，尽量不碰到最近刚打过的人。<b>准备阶段，对面半场会显示这回合对手的阵容</b>；点左边的玩家，可以看别人的。人数为奇数时，落单的一方会打另一名玩家的<b>镜像</b>，镜像的输赢不影响它的主人。</li>
          <li>点“开始战斗”或准备时间结束就进入战斗；场上还有空位时，会自动从备战席补上。</li>
        </ul>
        <h4>难度</h4>
        <ul class="rb-list">${Object.values(AI_STYLES).map(a => `<li><b>${a.name}</b>：${a.note}。</li>`).join('')}</ul>
        <p class="rb-note">AI 拿到的钱、牌和属性在任何难度下都和你一样，难度只改变它们的打法。难度越高，档案经验越多。</p>`,
    },
    {
      key: '卡池', title: '大家共用一个卡池',
      html: () => `
        <p class="rb-lead">牌分三种品质。每局只抽出一部分牌，8 名玩家<b>共用</b>这个卡池——别人买走的你就买不到，卖掉的牌会放回去。</p>
        <table class="rb-table">
          <tr><th>品质</th><th>每局出现</th><th>每种份数</th><th>最高星级</th><th>价格</th></tr>
          <tr><td>${tier('B')} 凡品</td><td>${K.matchCount.B.join('–')} 种</td><td>${K.copies.B} 份</td><td>${K.maxStar.B} 星</td><td>1–2 金</td></tr>
          <tr><td>${tier('A')} 珍品</td><td>${K.matchCount.A.join('–')} 种</td><td>${K.copies.A} 份</td><td>${K.maxStar.A} 星</td><td>3–4 金</td></tr>
          <tr><td>${tier('S')} 传说</td><td>${K.matchCount.S.join('–')} 种</td><td>${K.copies.S} 份</td><td>不升星</td><td>5 金</td></tr>
        </table>
        <h4>偏好阵营</h4>
        <p>开局从 ${FACTIONS.length} 个阵营里选 <b>${K.mainFactionCount} 个</b>，整局不变。之后商店每个格子有 <b>${pct(K.mainFactionChance)}</b> 的概率专门从偏好阵营出牌。<br>
        偏好<b>只影响商店出什么牌</b>，不给额外属性。</p>
        <h4>定向刷新</h4>
        <p>商店右边的“定向”可以选一个阵营或职业。选了以后，<b>手动刷新</b>只出带它的牌，每次多花 ${K.focusExtraCost} 金（共 ${K.refreshCost + K.focusExtraCost} 金）。回合开始的自动刷新不受影响。<br>
        <b>追 3 星</b>：定向刷新时，你手里还没到 3 星的 B 卡出现概率 <b>×${K.focusOwnedWeight}</b>。</p>
        <h4>等级决定商店品质</h4>
        <table class="rb-table rb-compact">
          <tr><th>等级</th>${oddsRows.map(r => `<th>${r.from === r.to ? r.from : r.from + '–' + r.to}</th>`).join('')}</tr>
          ${['B', 'A', 'S'].map((t, i) => `<tr><td>${tier(t)}</td>${oddsRows.map(r => `<td>${r.o[i] ? r.o[i] + '%' : '—'}</td>`).join('')}</tr>`).join('')}
        </table>`,
    },
    {
      key: '经济', title: '金币从哪来、往哪去',
      html: () => `
        <div class="rb-formula">每回合收入 = <b>${K.baseIncome}</b> 基础 + <b>利息</b> + <b>连胜 / 连败奖励</b></div>
        <div class="rb-cols">
          <div>
            <h4>利息</h4>
            <p>每存 ${K.interestStep} 金 +1，最多 +${K.maxInterest}。<br>按回合开始、发收入之前的金币算。</p>
            <h4>连胜 / 连败</h4>
            <p>${K.streakBonus.slice().reverse().map(([n, g]) => `连续 ${n} 场 +${g}`).join('，')}。<br>连败和连胜奖励一样多。</p>
            <h4>胜利</h4>
            <p>每赢一场立刻 +${K.winGold} 金。开局金币为 0。</p>
          </div>
          <div>
            <h4>花费</h4>
            <table class="rb-table rb-compact">
              <tr><td>买牌</td><td>按牌价 1–5 金</td></tr>
              <tr><td>刷新商店</td><td>${K.refreshCost} 金，定向 ${K.refreshCost + K.focusExtraCost} 金</td></tr>
              <tr><td>买经验</td><td>${K.xpCost} 金 = ${K.xpPerBuy} 经验</td></tr>
              <tr><td>锁定商店</td><td>免费，下回合不自动刷新</td></tr>
            </table>
            <h4>卖牌</h4>
            <p>1 星全额退还。<br>2 星及以上退“合成用的牌总价 − 1”：<br>2 星退 3 倍 − 1，3 星退 9 倍 − 1。</p>
          </div>
        </div>`,
    },
    {
      key: '升级', title: '等级与升星',
      html: () => `
        <h4>等级 = 场上能放几个棋子</h4>
        <p>从 <b>${K.startLevel} 级</b>开局，最高 ${K.maxLevel} 级。从第 2 回合起每回合自动 +${K.xpPerRound} 经验，也可以花金币买。</p>
        <table class="rb-table rb-compact">
          <tr><th>当前等级</th>${lvKeys.map(l => `<th>${l}</th>`).join('')}</tr>
          <tr><td>升级所需</td>${lvKeys.map(l => `<td>${K.levelXp[l]}</td>`).join('')}</tr>
        </table>
        <h4>三合一升星</h4>
        <div class="rb-merge">
          <span class="rb-piece">★</span><span class="rb-piece">★</span><span class="rb-piece">★</span>
          <em>→</em><span class="rb-piece big">★★</span>
        </div>
        <p><b>3 个相同、同星级</b>的棋子会自动合成高一星，场上和备战席的都算。合成后装备都留在新棋子身上。<br>
        星级上限看品质：<b>B 卡最高 3 星，A 卡最高 2 星，S 卡不升星</b>。卡池份数刚好够一个人做到上限，被别人买走几张就做不成了。<br>
        想做 3 星，就定向刷新那张牌的阵营或职业：你手里的 B 卡在定向刷新里出现概率 ×${K.focusOwnedWeight}。</p>
        <table class="rb-table rb-compact">
          <tr><th>星级</th><th>1 星</th><th>2 星</th><th>3 星</th></tr>
          <tr><td>生命 / 攻击</td>${STAR_MULT.map(m => `<td>×${m}</td>`).join('')}</tr>
          <tr><td>技能数值</td>${SKILL_STAR_MULT.map(m => `<td>×${m}</td>`).join('')}</tr>
        </table>
        <p class="rb-note">备战席 ${K.benchSize} 格。备战席上的棋子不参战，也不计羁绊。</p>`,
    },
    {
      key: '羁绊', title: '凑齐同类，触发羁绊',
      html: () => `
        <p class="rb-lead">每张牌有 <b>1 个阵营</b>和 <b>1–2 个职业</b>。场上同一阵营或职业的棋子凑到 <b>2 / 4 / 6</b> 个，依次触发更强的效果。</p>
        <ul class="rb-list">
          <li><b>2 个</b>只加属性；<b>4 个</b>属性更高，并解锁这个羁绊的<b>专属特效</b>；<b>6 个</b>特效变强。</li>
          <li>只数<b>不同名</b>的棋子：同一张牌摆两个只算一次。</li>
          <li>属性大多只加给带有它的棋子；<b>${teamTraits}</b> 的属性加给全队。特效只由带有它的棋子触发。</li>
          <li>对局中，右侧“羁绊”栏会显示当前进度，鼠标悬停可以看具体数值。名字变金色就是特效已解锁。</li>
        </ul>
        <p class="rb-note">下面带斜杠的数字，前一个是 4 个时的效果，后一个是 6 个时的效果。</p>
        ${[['阵营', FACTIONS], ['职业', CLASSES]].map(([n, list]) => `<h4>${n} ${list.length}</h4><div class="rb-sp">${list.map(t => `<div class="row">
          <span class="cls" style="--c:${t.type === 'faction' ? t.color : '#cfc6d8'}">${iconSVG(t.id)}${t.name}</span>
          <span class="sk"><b>${t.special.name}</b>${specialDesc(t)}<small>属性：${traitDir(t.id)}</small></span></div>`).join('')}</div>`).join('')}`,
    },
    {
      key: '站位', title: '站对地方，就有加成',
      html: () => `
        <p class="rb-lead">每个职业有一种<b>站位天赋</b>，按棋子的<b>第一个职业</b>算。站法对了，战斗开始就生效。</p>
        <div class="rb-sp">${CLASSES.map(c => `<div class="row"><span class="cls" style="--c:#cfc6d8">${iconSVG(c.id)}${c.name}</span>
          <span class="sk"><b>${STANCES[c.id].name}</b>${stanceDesc({ classes: [c.id], cost: 1 }, 1)}</span></div>`).join('')}</div>
        <p>掩护的护盾随守卫的费用和星级提高，上面写的是 1 费 1 星的数值。其余都是固定值。</p>
        <h4>怎么看</h4>
        <ul class="rb-list">
          <li>天赋生效时，棋子左下角有一枚<b>金色的职业徽记</b>。鼠标停在棋子上，提示里会写有没有生效。</li>
          <li>拖着棋子时，徽记会按松手后的站法实时变化。</li>
          <li><b style="color:#ff8a95">红色虚线</b>：敌方刺客开场会跳到谁身后。</li>
          <li>指着自己的刺客或术士，会画出它要冲向谁、诅咒谁。</li>
        </ul>`,
    },
    {
      key: '战斗', title: '战斗与扣血',
      html: () => `
        <ul class="rb-list">
          <li>棋盘是六边形格，每方 4 行 × 7 列，相邻格距离为 1（射程按格算）。</li>
          <li>战斗全自动：棋子走向最近的敌人，进入射程就普攻。<b>刺客</b>开场会跳到敌方后排。</li>
          <li><b>法力</b>：每次普攻 +10，挨打也会回一点。法力满了释放技能，然后清零。</li>
          <li>护甲减物理伤害、魔抗减魔法伤害；护盾先挡伤害；暴击造成 1.5 倍伤害。</li>
          <li>一方全灭即分胜负。打到 <b>${K.overtime} 秒进入加时</b>：伤害每秒再涨 ${pct(K.overtimeRamp)}，治疗和护盾减半。${K.battleTimeLimit} 秒还没分出胜负才算平局，双方都扣血。</li>
        </ul>
        <h4>输了扣多少血</h4>
        <div class="rb-formula">扣血 = ${K.baseDamage(0)} + ⌊回合数 ÷ 3⌋ + 对方存活棋子之和</div>
        <p>每个存活的棋子算：<b>星级 + 品质加值</b>（${['B', 'A', 'S'].map(t => `${t} +${TIER_INFO[t].dmg}`).join('，')}）。<br>
        例：第 12 回合输给对面活着的两个 2 星 B 卡和一个 1 星 A 卡 → ${K.baseDamage(0)} + ${K.baseDamage(12) - K.baseDamage(0)} + (2 + 2 + 2) = <b>${K.baseDamage(12) + 6}</b> 点。</p>
        <p class="rb-note">技能见下一页。</p>`,
    },
    {
      key: '技能', title: '每个职业两种技能',
      html: () => `
        <p class="rb-lead">法力满了自动放技能。技能由棋子的<b>第一个职业</b>决定，每个职业有两种，具体是哪种看牌（鼠标悬停棋子可以看）。<br>数值随费用和星级提高，技能强度加成也算。</p>
        <div class="rb-skilltab">${CLASSES.map(c => `<div class="row"><span class="cls">${iconSVG(c.id)}${c.name}</span>${c.skills.map(id =>
          `<span class="sk"><b>${SKILLS[id].name}</b>${SKILL_BRIEF[id]}</span>`).join('')}</div>`).join('')}</div>
        <p>传说（S）卡和一部分珍品（A）卡有自己的<b>专属技能</b>，见下一页。</p>
        <h4>状态</h4>
        <ul class="rb-list">
          <li><b>眩晕</b>：不能行动，头顶转星星。</li>
          <li><b>嘲讽</b>：只能打嘲讽者，头上有红色怒纹。</li>
          <li><b>破甲</b>：护甲和魔抗下降，血条旁有一枚裂开的紫盾。</li>
          <li><b>灼烧</b>：每秒按最大生命掉血，受到的治疗减半，身上冒火。</li>
          <li><b>减速</b>：攻速降低，脚下结霜。</li>
        </ul>`,
    },
    {
      key: '传说', title: '有名字的牌，有自己的技能',
      html: () => {
        const list = tier => CARDS.filter(c => c.tier === tier && SKILLS[c.skill].sig).sort((a, b) => FACTIONS.findIndex(f => f.id === a.faction) - FACTIONS.findIndex(f => f.id === b.faction));
        const rows = tier => `<div class="rb-sp">${list(tier).map(c => `<div class="row"><span class="cls" style="--c:${cardColor(c)}">${iconSVG(c.faction)}${TRAITS[c.faction].name}</span>
          <span class="sk"><b>${c.name} · ${SKILLS[c.skill].name}</b>${SKILLS[c.skill].desc(skillValue(c, 1))}<small>${c.cost} 金 · ${c.classes.map(k => TRAITS[k].name).join('、')}</small></span></div>`).join('')}</div>`;
        return `<p class="rb-lead">每个阵营有 1 张传说卡和 2 张签名珍品卡，它们的技能别的牌都没有。每局只会出现其中一部分。</p>
          <h4>传说（S）</h4>${rows('S')}<h4>签名珍品（A）</h4>${rows('A')}<p class="rb-note">数值是 1 星、没有技能强度加成时的。</p>`;
      },
    },
    {
      key: '装备', title: '野怪与装备',
      html: () => `
        <p class="rb-lead">第 <b>1、2、3</b> 回合，之后每 <b>7</b> 回合（9、16、23 …）是野怪回合。每人各打一波野怪，<b>不影响连胜连败</b>。</p>
        <ul class="rb-list">
          <li>赢了：掉落装备部件，有时还有金币。前三波各 1 个部件，之后每波 2 个。</li>
          <li>输了：按剩下的野怪数扣血（1 + 剩余数量），不掉东西。</li>
          <li>野怪不计羁绊、不放技能，但后面几波会越来越硬，阵容没成型就可能输。准备阶段能看到这一波怎么站。</li>
        </ul>
        <h4>装备</h4>
        <div class="rb-skills">${COMPONENTS.map(c => `<span><b style="color:${c.color}">${c.name}</b>${describeBuff(c.buffs)}</span>`).join('')}</div>
        <ul class="rb-list">
          <li>从右侧“装备”栏把装备<b>拖到棋子上</b>，场上或备战席都行（战斗中只能给备战席的）。</li>
          <li>每个棋子最多 <b>${K.itemSlots} 件</b>。把部件拖到已经带着部件的棋子上，两件会<b>自动合成</b>成装：属性相加，再多一条额外效果。6 种部件共能合出 ${RECIPES.length} 件成装，鼠标悬停在部件上可以看配方。</li>
          <li>装备穿上就取不下来；<b>卖掉棋子时装备会退回装备栏</b>。</li>
        </ul>`,
    },
    {
      key: '御签', title: '三支签，挑一支',
      html: () => `
        <p class="rb-lead">第 <b>${slipRounds}</b> 回合各求一次签：从三支里挑一支，<b>效果持续整局</b>。三次分别是小吉、中吉、大吉，越往后越强。</p>
        <ul class="rb-list">
          <li>每次可以<b>换一批</b>，只能换一次。挑签时倒计时不走，也可以先收起来看看棋盘。</li>
          <li>AI 也会求签。鼠标停在玩家上，能看到他求到了什么。</li>
          <li>自己的签列在右下角“偏好”的下面。</li>
        </ul>
        ${[1, 2, 3].map(t => `<h4 style="color:${SLIP_TIERS[t].color}">${SLIP_TIERS[t].name} · 第 ${Object.keys(SLIP_ROUNDS).find(r => SLIP_ROUNDS[r] === t)} 回合</h4><div class="rb-sp">${Object.values(SLIPS).filter(s => s.tier === t).map(s => `<div class="row"><span class="cls" style="--c:${SLIP_TIERS[t].color}">${iconSVG(s.args ? 'flag' : s.icon)}${s.name}</span>
          <span class="sk">${s.args ? '一个偏好阵营的羁绊人数 +1（场上至少要有 1 个这个阵营的棋子），并得到 6 金' : s.text}</span></div>`).join('')}</div>`).join('')}`,
    },
    {
      key: '操作', title: '怎么操作',
      html: () => `
        <table class="rb-table rb-keys">
          <tr><td>买牌</td><td>点击底部商店里的卡牌</td></tr>
          <tr><td>摆阵</td><td>拖动棋子（战斗中只能动备战席）</td></tr>
          <tr><td>穿装备</td><td>把右侧装备栏里的装备拖到棋子上</td></tr>
          <tr><td>定向刷新</td><td>商店右边的“定向”下拉框选阵营或职业</td></tr>
          <tr><td>卖牌</td><td>拖到底部出售区 · 右键棋子 · 悬停后按 ${kbd('E')}</td></tr>
          <tr><td>刷新商店</td><td>${kbd('D')} 或点“刷新”</td></tr>
          <tr><td>买经验</td><td>${kbd('F')} 或点“买经验”</td></tr>
          <tr><td>开始战斗</td><td>${kbd('空格')} 或点右上角按钮；战斗中再按一次先跳过开场动画，再按跳过战斗</td></tr>
          <tr><td>看对手</td><td>对面半场是这回合的对手；点左边的玩家，换成看他的，再点一下换回来</td></tr>
          <tr><td>查看详情</td><td>鼠标悬停在棋子、卡牌、羁绊、装备、对手上</td></tr>
          <tr><td>战斗统计</td><td>右侧“战斗统计”：上一场里每个棋子的输出、承伤、治疗</td></tr>
          <tr><td>暂停</td><td>${kbd('P')} 或顶栏的暂停按钮：时间停住，画面不挡，可以慢慢看牌、摆棋子</td></tr>
          <tr><td>菜单</td><td>${kbd('Esc')} 或顶栏最右边的三横按钮：设置、规则、图鉴、档案、认输、回主界面、退出</td></tr>
          <tr><td>新手引导</td><td>气泡上点“知道了”或按 ${kbd('回车')} 到下一步；在设置里可以重新打开</td></tr>
          <tr><td>声音开关</td><td>${kbd('M')} 或顶栏的喇叭按钮</td></tr>
        </table>
        <p class="rb-note">随时可以按 Esc 打开菜单，再看一遍本页。打开任何面板时，对局都会停住。<br>每个准备阶段都会自动保存。误关网页也不怕，再打开可以接着打。</p>`,
    },
  ];

  let page = 0, onDone = null, layer = null;

  function render() {
    const p = PAGES[page], last = page === PAGES.length - 1;
    layer.querySelector('.rb-nav').innerHTML = PAGES.map((q, i) =>
      `<button class="${i === page ? 'on' : ''}" data-i="${i}"><em>${'一二三四五六七八九十'[i] || '十' + '一二三四五六七八九'[i - 10]}</em>${q.key}</button>`).join('');
    layer.querySelector('.rb-body').innerHTML = `<h3>${p.title}</h3>${p.html()}`;
    layer.querySelector('.rb-count').textContent = `${page + 1} / ${PAGES.length}`;
    layer.querySelector('.rb-prev').disabled = page === 0;
    const next = layer.querySelector('.rb-next');
    next.textContent = last ? (onDone ? '开始：选择偏好阵营' : '看完了') : '下一页';
    layer.querySelectorAll('.rb-nav button').forEach(b => { b.onclick = () => { page = +b.dataset.i; render(); }; });
    layer.querySelector('.rb-body').scrollTop = 0;
  }

  function onKey(e) {
    if (e.key === 'ArrowRight' || (e.key === 'Enter' && e.target.tagName !== 'BUTTON')) { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
  }
  function go(d) {
    if (d > 0 && page === PAGES.length - 1) return close();
    page = Math.max(0, Math.min(PAGES.length - 1, page + d));
    render();
  }

  // done：看完（或跳过）之后接着做什么，第一次开局时用
  function open(done = null) {
    const L = LAYER.open('rules', `
      <div class="rb-box">${layerHead('游戏规则', '第一次玩的话，花一分钟看完', done ? '跳过' : '')}
        <div class="rb-main"><nav class="rb-nav"></nav><div class="rb-body"></div></div>
        <div class="rb-foot"><span class="rb-hint">${kbd('←')} ${kbd('→')} 翻页</span><span class="rb-count"></span>
          <button class="btn-metal rb-prev">上一页</button><button class="btn-primary rb-next"></button></div>
      </div>`, { onKey, onClose() { layer = null; const f = onDone; onDone = null; if (f) f(); } });
    if (!L) return;
    onDone = done; page = 0; layer = L.el;
    layer.querySelector('.rb-prev').onclick = () => go(-1);
    layer.querySelector('.rb-next').onclick = () => go(1);
    render();
  }
  function close() { const L = LAYER.find('rules'); if (L) L.close(); }

  return { open, close };
})();
