// =============================================================
// mBattle - バトル画面のUI
//  ・上部の一行メッセージ枠（攻撃・呪文・アイテム。味方は青、敵は赤）
//  ・ステータス枠（HPゲージ）とコマンド枠
//  ・試合の合間と最終結果の表示
// =============================================================
(function () {
  const C = MB.CONST;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  class BattleUI {
    constructor(onExit) {
      this.onExit = onExit;
      this.msgEl = $('#msg-text');
      this.msgWin = $('#msg-window');
      this.statusEl = $('#status-list');
      this.itemsEl = $('#item-summary');
      this.cmdEl = $('#command-body');
      this.turnEl = $('#turn-label');
      this.pauseEl = $('#pause-badge');
      this.resultEl = $('#result');
      this.speedBtn = $('#speed-btn');
      this.menu = null;          // {kind:'item'}
      this.cmdKey = '';
      this.statusKey = '';
      this.msgTimer = null;
      this.baseMsg = '';
      this.baseTone = 'ally';

      this.cmdEl.onclick = (e) => {
        const btn = e.target.closest('button[data-act]');
        if (btn && !btn.disabled) this.command(btn.dataset.act, btn.dataset.arg);
      };
      this.statusEl.onclick = (e) => {
        const row = e.target.closest('[data-uid]');
        if (!row || !this.battle || !this.battle.targeting) return;
        const u = this.battle.units.find((x) => x.uid === Number(row.dataset.uid));
        const t = this.battle.targeting;
        if (!u) return;
        if ((t.kind === 'allyUnit' && u.alive) || (t.kind === 'deadAlly' && !u.alive)) {
          if (this.battle.inRange(t, u)) this.battle.pickTarget(u);
          else this.flashMessage('そこには届かない', 700, 'warn');
        }
      };
      this.speedBtn.onclick = () => {
        if (!this.battle) return;
        this.battle.speed = this.battle.speed === 1 ? 2 : 1;
        this.speedBtn.textContent = 'はやさ ×' + this.battle.speed;
      };
      $('#result-btn').onclick = () => {
        const f = this.resultAction;
        this.resultAction = null;
        if (f) f();
      };
    }

    attach(battle) {
      this.battle = battle;
      this.menu = null;
      this.cmdKey = '';
      this.statusKey = '';
      this.resultEl.hidden = true;
      this.showMessage('');
      this.speedBtn.textContent = 'はやさ ×' + battle.speed;
    }

    get menuOpen() { return !!this.menu; }
    closeMenu() { this.menu = null; }

    // ---------- メッセージ枠 ----------
    // tone: 'ally'（青） / 'enemy'（赤） / 'warn'（注意）
    showMessage(text, tone = 'ally') {
      this.baseMsg = text || '';
      if (text) this.baseTone = tone;
      if (!this.msgTimer) this.setMsg(this.baseMsg, this.baseTone);
    }

    flashMessage(text, ms = 1000, tone = 'ally') {
      if (tone === true) tone = 'warn';
      clearTimeout(this.msgTimer);
      this.setMsg(text, tone);
      this.msgTimer = setTimeout(() => {
        this.msgTimer = null;
        this.setMsg(this.baseMsg, this.baseTone);
      }, ms);
    }

    setMsg(text, tone = 'ally') {
      this.msgEl.textContent = text;
      this.msgWin.classList.toggle('empty', !text);
      this.msgWin.classList.toggle('enemy', tone === 'enemy');
      this.msgWin.classList.toggle('warn', tone === 'warn');
    }

    // ---------- 毎フレーム ----------
    update(b) {
      this.renderStatus(b);
      this.renderCommands(b);
      this.pauseEl.hidden = !b.paused;
    }

    // HPゲージ（行動力は数字で小さく）
    renderStatus(b) {
      const allies = b.party;
      const key = allies.map((u) => `${u.hp}/${Math.floor(u.ap)}/${u.alive}/${u === b.current}`).join('|') +
        (b.targeting ? b.targeting.kind : '') + '|' + Object.values(b.items).join(',');
      if (key === this.statusKey) return;
      this.statusKey = key;
      const pickable = b.targeting && (b.targeting.kind === 'allyUnit' || b.targeting.kind === 'deadAlly');
      this.statusEl.innerHTML = allies.map((u) => {
        const rate = Math.max(0, u.hp / u.maxHp);
        const cls = !u.alive ? 'dead' : rate < C.LOW_HP ? 'danger' : rate < 0.5 ? 'warn' : '';
        return `<div class="srow ${u === b.current ? 'active' : ''} ${pickable ? 'pickable' : ''} ${cls}" data-uid="${u.uid}">
          <span class="cur">${u === b.current ? '▶' : ''}</span>
          <span class="sname">${esc(u.name)}</span>
          <span class="shp">${u.hp}<small>/${u.maxHp}</small></span>
          <span class="sbar"><i style="width:${rate * 100}%"></i></span>
          <span class="sap">行動力 <b>${Math.floor(u.ap)}</b></span>
        </div>`;
      }).join('');
      const items = Object.keys(MB.ITEMS).map((id) => `${MB.ITEMS[id].name}<b>${b.items[id] || 0}</b>`);
      this.itemsEl.innerHTML = '<span class="lbl">どうぐ</span>' + items.map((s) => `<span>${s}</span>`).join('');
    }

    renderCommands(b) {
      const cur = b.current;
      let state;
      if (b.over) state = 'over';
      else if (b.targeting) state = 'target';
      else if (this.menu) state = 'menu:' + this.menu.kind;
      else if (b.player) state = b.player.busy ? 'busy' : 'hero';
      else if (b.paused) state = 'paused';
      else state = 'auto';
      const apKey = cur ? Math.floor(cur.ap) : '';
      const itemKey = Object.values(b.items).join(',');
      const key = [state, cur ? cur.uid : '-', apKey, itemKey, b.stage, b.round].join('#');
      if (key === this.cmdKey) return;
      this.cmdKey = key;

      const st = MB.STAGES[b.stage];
      this.turnEl.innerHTML = `<span class="stage">${esc(st.title)}${b.round ? `・${b.round}ターン目` : ''}</span>` +
        (cur ? `<span class="${cur.side === 'enemy' ? 'enemy' : ''}">${esc(cur.name)} の行動</span>` : '');

      const btn = (act, label, opts = {}) =>
        `<button data-act="${act}" ${opts.arg != null ? `data-arg="${opts.arg}"` : ''} ${opts.disabled ? 'disabled' : ''}>${label}</button>`;
      let html = '';
      if (state === 'over') {
        html = '';
      } else if (state === 'target') {
        html = `<p class="hint">${esc(b.targeting.hint || '対象をクリック')}</p>` + btn('cancel', 'キャンセル');
      } else if (state.startsWith('menu')) {
        html = this.renderMenu(b) + btn('back', 'もどる');
      } else if (state === 'hero') {
        html = btn('roar', MB.ROAR.name, { disabled: b.player.u.ap < 1 }) +
          btn('item', 'どうぐ', { disabled: !b.canUseItem() }) +
          btn('wait', 'たいき') +
          `<p class="hint">矢印キー / クリックで移動（半歩＝行動力1）。ぶつかると攻撃（行動力${C.ATTACK_AP}）。木や岩も壊せる</p>` +
          `<p class="hint">${MB.ROAR.name}：敵全体を2マス後ろへ吹き飛ばす。代わりに残りの行動力とHP${Math.round(MB.ROAR.hpCost * 100)}%を失う</p>`;
      } else if (state === 'busy') {
        html = '<p class="hint">…</p>';
      } else if (state === 'paused') {
        const ok = b.canUseItem();
        html = btn('item', 'どうぐ', { disabled: !ok }) + btn('resume', 'さいかい') +
          `<p class="hint">${ok ? `${esc(cur ? cur.name : '')} の行動力を使ってアイテムを使えます` : '敵の行動中・行動力不足ではアイテムは使えません'}</p>`;
      } else {
        html = btn('pause', 'ポーズ') + '<p class="hint">スペースキーでもポーズ</p>';
      }
      this.cmdEl.innerHTML = html;
    }

    renderMenu(b) {
      const ids = Object.keys(MB.ITEMS).filter((id) => b.items[id] > 0);
      if (!ids.length) return '<p class="hint">アイテムがない</p>';
      return '<div class="menu">' + ids.map((id) => {
        const it = MB.ITEMS[id];
        const dis = !b.canUseItem() || (it.target === 'dead' && !b.party.some((u) => !u.alive));
        return `<button data-act="use" data-arg="${id}" ${dis ? 'disabled' : ''}><span>${esc(it.name)}<small class="desc">${esc(it.desc)}</small></span><small>×${b.items[id]}</small></button>`;
      }).join('') + `</div><p class="hint">使うと行動中のキャラの行動力を ${C.ITEM_AP} 消費。3試合の間、補充はありません</p>`;
    }

    // ---------- コマンド ----------
    command(act, arg) {
      const b = this.battle;
      if (!b) return;
      switch (act) {
        case 'roar':
          if (b.player) { const u = b.player.u; b.player.pending = () => b.roar(u); }
          break;
        case 'item': this.menu = { kind: 'item' }; break;
        case 'back': this.menu = null; break;
        case 'wait': b.endPlayerTurn(); break;
        case 'pause': b.togglePause(); break;
        case 'resume': b.togglePause(); break;
        case 'cancel': b.cancelTargeting(); break;
        case 'use': this.startItem(arg); break;
      }
      this.cmdKey = '';
    }

    startItem(id) {
      const b = this.battle;
      const it = MB.ITEMS[id];
      const u = b.current;
      if (!it || !b.canUseItem()) return;
      this.menu = null;
      if (it.target === 'wall') { b.useItem(id, null); return; }
      const t = {
        from: u,
        onPick: (target) => { b.useItem(id, target); },
        onCancel: () => { this.menu = { kind: 'item' }; },
        prompt: it.name,
      };
      if (it.target === 'ally') Object.assign(t, { kind: 'allyUnit', hint: `${it.name}：使う味方をクリック` });
      else if (it.target === 'dead') Object.assign(t, { kind: 'deadAlly', hint: `${it.name}：倒れた味方をクリック` });
      else Object.assign(t, { kind: 'point', range: it.range, radius: it.radius, side: 'enemy', hint: `${it.name}：投げる場所をクリック` });
      b.beginTargeting(t);
    }

    // ---------- 結果 ----------
    openResult(title, cls, sub, button, action) {
      this.resultEl.hidden = false;
      $('#result-title').textContent = title;
      $('#result-title').className = cls;
      $('#result-sub').innerHTML = sub;
      $('#result-btn').textContent = button;
      this.resultAction = action;
    }

    partyLine(b) {
      return b.party.map((u) => `${esc(u.name)} ${u.alive ? `${u.hp}/${u.maxHp}` : '<span class="lose-t">たおれた</span>'}`).join('　');
    }

    // 試合の合間：次へ進むボタンを押すまで待つ
    showStageClear(b) {
      return new Promise((resolve) => {
        const st = MB.STAGES[b.stage];
        this.showMessage(`${st.title} しょうり！`, 'ally');
        this.openResult(`${st.title} しょうり！`, 'win-t',
          `HPとアイテムはそのまま次の試合へ持ち越し<br><small>${this.partyLine(b)}</small>`,
          'つぎの試合へ', () => {
            this.resultEl.hidden = true;
            this.showMessage('');
            resolve();
          });
      });
    }

    showResult(kind, b) {
      if (kind === 'champion') {
        this.showMessage('闘技場を勝ち抜いた！', 'ally');
        this.openResult('闘技場制覇！', 'win-t', `― バトルエンド ―<br><small>${this.partyLine(b)}</small>`, '編成画面にもどる', this.onExit);
      } else {
        this.showMessage('味方はすべて倒れた', 'enemy');
        this.openResult('ぜんめつ……', 'lose-t', `${esc(MB.STAGES[b.stage].title)}で敗退<br>― バトルエンド ―`, '編成画面にもどる', this.onExit);
      }
    }
  }

  MB.BattleUI = BattleUI;
})();
