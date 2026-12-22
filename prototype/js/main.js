'use strict';
/* main.js —— 启动入口：主界面 → 选偏好阵营 → 对局 → 结算 → 主界面 */

(function main() {
  sceneInit();
  hydrateIcons();

  // 造一局新游戏（还没开始，停在 setup 阶段）
  function makeGame() {
    let lastPhase = null;
    const me = new Game({
      name: STORE.profile().name,
      onChange() {
        if (me !== game) return;   // 已经换了一局，旧的不再管
        if (me.phase !== lastPhase) { cancelDrag(); S.peek = null; }
        if (me.phase === 'battle' && lastPhase !== 'battle' && me.humanMatch && !STORE.setting('intro')) me.intro = 0;
        renderUI();
        renderCarousel(); renderSlips();
        if (me.lastLoot) { toast(`战利品：${me.lastLoot.join('、')}`, 'good'); SFX.play('loot'); me.lastLoot = null; }
        if (me.phase === 'over' && lastPhase !== 'over') {
          const res = STORE.recordMatch(me.matchRecord());
          STORE.clearRun();
          setTimeout(() => { if (me === game && !TITLE.on) showGameOver(res, newGame, TITLE.show); }, 600);
        }
        lastPhase = me.phase;
      },
    });
    me.speed = STORE.setting('speed');
    return me;
  }
  // 换上一局游戏，把上一局留在画面和操作里的东西清掉
  function useGame(g) {
    game = g;
    cancelDrag(); setPaused(false); ui.lastShopKey = '';
    Object.assign(S, { hoverUnit: null, dropCell: null, itemTarget: null, parts: [], shake: 0, cam: 0, camTarget: 0, bg: null, peek: null, hiCard: null, hint: null }); S.anim.clear(); S.aura.clear();
    renderUI(); renderCarousel(); renderSlips();
  }

  // 开新局：第一次来先问要不要带着玩，再选偏好阵营。选的时候可以反悔，所以旧的那局到真正开始才丢掉
  function newGame() {
    const old = game, live = !['setup', 'over'].includes(old.phase), run = live ? { round: old.round } : STORE.loadRun();
    const pick = () => {
      if (old.phase !== 'setup') useGame(makeGame());
      showStartModal((mains, diff) => {
        STORE.clearRun();
        game.human.mains = mains; game.difficulty = diff;
        game.log(`偏好阵营：${mains.map(id => TRAITS[id].name).join('、')}`);
        game.beginRound();
        TITLE.hide();
      }, () => { if (game !== old) useGame(old); TITLE.show(); }, run ? run.round : 0);
    };
    if (STORE.setting('seenRules')) pick();
    else showFirstTime(pick, () => TITLE.show());
  }
  // 继续：那一局还在内存里就直接回去，否则从存档恢复
  function resume(run) {
    if (['setup', 'over'].includes(game.phase)) {
      useGame(makeGame());
      try { game.restore(run); toast(`回到第 ${game.round} 回合`, 'good'); }
      catch (e) {
        console.warn('续局失败', e); STORE.clearRun(); useGame(makeGame()); TITLE.sync();
        toast('上一局的存档读不出来，只能重新开一局', 'bad'); return;
      }
    }
    TITLE.hide();
  }

  game = makeGame();
  applyVolumes();
  bindInput();
  renderUI();
  TITLE.init({ start: newGame, resume });

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    requestAnimationFrame(frame);
    // 开战动画时音乐停下，只留拍子木；打起来的那一刻战斗曲正好进来
    MUSIC.scene(LAYER.find('bye') ? null : TITLE.on || game.phase === 'over' || game.phase === 'setup' ? 'title' : game.phase !== 'battle' ? 'prep' : game.intro > 0 ? null : 'battle', dt);
    if (TITLE.on) { TITLE.frame(dt); return; }   // 主界面开着：对局停在原处
    GUIDE.tick();
    if (isLive() && !isPaused() && !GUIDE.holding()) game.update(dt);   // 引导在讲的时候，倒计时等着
    updateBattleMode(dt);
    sceneFrame(dt);
    updateHud();
    if (game.phase === 'carousel') tickCarousel();
  }
  requestAnimationFrame(frame);
})();
