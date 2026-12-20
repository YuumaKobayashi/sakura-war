'use strict';
/* main.js —— 启动入口 */

(function main() {
  sceneInit();
  hydrateIcons();

  let lastPhase = null;
  game = new Game({
    name: STORE.profile().name,
    onChange() {
      renderUI();
      renderCarousel();
      if (game.lastLoot) { toast(`战利品：${game.lastLoot.join('、')}`, 'good'); SFX.play('loot'); game.lastLoot = null; }
      if (game.phase === 'battle' && lastPhase !== 'battle' && game.humanMatch) SFX.play('battle');
      if (game.phase === 'over' && lastPhase !== 'over') {
        const res = STORE.recordMatch(game.matchRecord());
        STORE.clearRun();
        setTimeout(() => showGameOver(res), 600);
      }
      lastPhase = game.phase;
    },
  });

  game.speed = STORE.setting('speed');

  bindInput();
  renderUI();
  $('#btn-rules').onclick = () => RULES.open();

  // 开局：第一次来先看规则讲解页，再选偏好阵营
  const pickMains = () => showStartModal(mains => {
    game.human.mains = mains;
    game.log(`偏好阵营：${mains.map(id => TRAITS[id].name).join('、')}`);
    game.beginRound();
  });
  const newGame = () => {
    STORE.clearRun();
    if (STORE.setting('seenRules')) pickMains();
    else RULES.open(() => { STORE.setting('seenRules', true); pickMains(); });
  };
  // 上一局没打完就问要不要接着打；存档坏了就直接开新局
  const run = STORE.loadRun();
  if (run) showResumeModal(run, () => {
    try { game.restore(run); toast(`回到第 ${game.round} 回合`, 'good'); }
    catch (e) { console.warn('续局失败', e); STORE.clearRun(); location.reload(); }
  }, newGame);
  else newGame();

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (game.phase !== 'setup' && game.phase !== 'over') game.update(dt);
    updateBattleMode(dt);
    sceneFrame(dt);
    updateHud();
    if (game.phase === 'carousel') tickCarousel();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
