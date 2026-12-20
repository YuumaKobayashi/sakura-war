'use strict';
/* main.js —— 启动入口 */

(function main() {
  sceneInit();
  hydrateIcons();

  let lastPhase = null;
  game = new Game({
    onChange() {
      renderUI();
      renderCarousel();
      if (game.lastLoot) { toast(`战利品：${game.lastLoot.join('、')}`, 'good'); SFX.play('loot'); game.lastLoot = null; }
      if (game.phase === 'battle' && lastPhase !== 'battle' && game.humanMatch) SFX.play('battle');
      if (game.phase === 'over' && lastPhase !== 'over') setTimeout(showGameOver, 600);
      lastPhase = game.phase;
    },
  });

  bindInput();
  renderUI();
  // 先看规则讲解页，再选偏好阵营
  $('#btn-rules').onclick = () => RULES.open();
  RULES.open(() => showStartModal(mains => {
    game.human.mains = mains;
    game.log(`偏好阵营：${mains.map(id => TRAITS[id].name).join('、')}`);
    game.beginRound();
  }));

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
