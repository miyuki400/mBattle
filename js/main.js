// =============================================================
// mBattle - 起動と画面切り替え
// =============================================================
(function () {
  const $ = (s) => document.querySelector(s);
  let battle = null;

  const ui = new MB.BattleUI(() => {
    // バトルエンド → 編成画面へ
    if (battle) battle.destroy();
    battle = null;
    $('#battle-screen').hidden = true;
    $('#setup-screen').hidden = false;
    $('#setup-hi').textContent = `ハイスコア ${MB.HighScore.get()}`;
    window.scrollTo(0, 0);
  });

  function startBattle(cfg) {
    $('#setup-screen').hidden = true;
    $('#battle-screen').hidden = false;
    window.scrollTo(0, 0);
    battle = new MB.Battle(cfg, $('#field'), ui);
    ui.attach(battle);
    battle.start();
    MB.current = battle; // デバッグ用
  }

  const boot = () => new MB.Setup(startBattle);
  // ドット絵フォントの読み込みを待ってから（待てなくても起動）
  if (document.fonts && document.fonts.ready) {
    Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]).then(boot);
  } else {
    boot();
  }
})();
