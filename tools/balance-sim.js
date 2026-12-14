// 平衡模擬：在遊戲頁面的 console 執行，照固定路線自動跑完四年，統計各路線的最終數值與結局。
// 用法（先用本機 http server 開 index-v8.html）：
//   const s = document.createElement('script'); s.src = 'tools/balance-sim.js'; document.head.appendChild(s);
//   await BalanceSim.run({ runs: 5 });
// 打工小遊戲固定拿 stars 顆星、隨堂測驗照 quizAcc 機率答對；劇情事件在免費選項中隨機選。
// 會清掉本機存檔與進度（localStorage），請勿在要保留進度的瀏覽器上執行。
(() => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const visible = el => el && !el.closest('.hid') && el.offsetParent !== null;

  const ROUTES = {
    allWork:  () => 'work',
    allStudy: () => 'study',
    balanced: (g, i) => ['study', 'work', 'sport', 'social', 'study', 'hobby', 'play'][i % 7],
    smart: g => {
      if(g.s.st >= 60) return g.s.m >= playCost() ? 'play' : 'social';
      if(g.s.h < 55) return 'sport';
      if(g.s.m < livingCostFor(g, g.r) * 1.3) return 'work';
      return g.s.k <= g.s.sk ? 'study' : 'hobby';
    }
  };

  const doAction = k => {
    if(k === 'play'){
      if(G.s.m < playCost()) return false;
      G.playChoice = 'snack';
    }
    if(k === 'hobby') G.hobbyChoice = 'practice';
    if(k === 'social') G.socialTarget = pick(['kai', 'yu', 'boss']);
    act(k);
    return true;
  };

  // 畫面上有彈窗或劇情卡時，替玩家按一下；回傳 true 代表有按到東西
  const handleUi = () => {
    const modal = $('modal-layer');
    if(!modal.classList.contains('hid')){
      const card = modal.querySelector('.gacha-card');
      if(card){ card.click(); return true; }
      const btns = [...modal.querySelectorAll('button')].filter(b => !b.disabled && visible(b) && !b.classList.contains('modal-close') && !b.classList.contains('ad-btn') && !b.classList.contains('paid-choice'));
      const b = btns.find(x => x.classList.contains('pri')) || btns[0];
      if(b){ b.click(); return true; }
      return false;
    }
    const dlg = $('confirm-layer');
    if(dlg){
      const b = [...dlg.querySelectorAll('button')].find(x => !x.disabled && visible(x));
      if(b){ b.click(); return true; }
    }
    if(!$('s-card').classList.contains('hid')){
      const choices = [...$('cb').querySelectorAll('button:not(.paid-choice)')];
      if(choices.length){ pick(choices).click(); return true; }
    }
    return false;
  };

  async function runOnce(route, { stars, quizAcc }){
    const keep = { onboarded: localStorage.getItem(KEYS.onboarded), guided: localStorage.getItem(KEYS.guided) };
    localStorage.clear();
    localStorage.setItem(KEYS.onboarded, keep.onboarded || 'true');
    localStorage.setItem(KEYS.guided, keep.guided || 'true');
    Settings.three = false;
    startNewRun();
    let i = 0, idle = 0, steps = 0;
    while(steps++ < 4000){
      await wait(15);
      if(!$('s-end').classList.contains('hid')) break;
      if(handleUi()){ idle = 0; continue; }
      if(G.settlePhase !== 'actions' || G.talentPending || !$('s-card').classList.contains('hid')){
        if(++idle > 400) throw new Error(`卡住了：phase=${G.settlePhase} r=${G.r}`);
        continue;
      }
      idle = 0;
      const k = ROUTES[route](G, i++);
      if(A[k].c > G.e || !doAction(k)){
        const fallback = ['study', 'sport', 'social', 'hobby'].find(x => A[x].c <= G.e);
        if(fallback && route !== 'allWork' && route !== 'allStudy') doAction(fallback);
        else endMonth();
      }
    }
    const key = G.endResult?.key;
    return {
      route, ending: key ? END[key][0] : '（未完成）',
      k: Math.round(G.s.k), sk: Math.round(G.s.sk), h: Math.round(G.s.h), st: Math.round(G.s.st), m: Math.round(G.s.m),
      work: G.workCount || 0, ...{ stars, quizAcc }
    };
  }

  async function run({ routes = Object.keys(ROUTES), runs = 3, stars = 4, quizAcc = 0.67 } = {}){
    const orig = { miniGame, askStudy, openTalentModal, three: Settings.three, fx: Settings.fx, sfx: SFX.enabled };
    miniGame = () => {
      const type = pick(Object.keys(WORK_GAMES).filter(t => t !== G.lastWorkGame));
      G.lastWorkGame = type;
      finishWork('模擬打工', stars, type);
    };
    askStudy = s => {
      s.correct = s.qs.filter(() => Math.random() < quizAcc).length;
      s.idx = s.qs.length;
      finishStudy(s);
    };
    openTalentModal = () => renderTalentCardsModal();
    Settings.fx = false;
    SFX.enabled = false;
    BGM.stop();
    const rows = [];
    try {
      for(const route of routes) for(let n = 0; n < runs; n++) rows.push(await runOnce(route, { stars, quizAcc }));
    } finally {
      miniGame = orig.miniGame; askStudy = orig.askStudy; openTalentModal = orig.openTalentModal;
      Settings.three = orig.three; Settings.fx = orig.fx; SFX.enabled = orig.sfx;
    }
    const avg = routes.map(route => {
      const rs = rows.filter(r => r.route === route);
      const mean = f => Math.round(rs.reduce((a, r) => a + r[f], 0) / rs.length);
      const endings = Object.entries(rs.reduce((o, r) => (o[r.ending] = (o[r.ending] || 0) + 1, o), {})).map(([e, c]) => `${e}×${c}`).join('、');
      return { route, runs: rs.length, k: mean('k'), sk: mean('sk'), h: mean('h'), st: mean('st'), m: mean('m'), work: mean('work'), endings };
    });
    console.table(rows);
    console.table(avg);
    return { rows, avg };
  }

  window.BalanceSim = { run, ROUTES };
})();
