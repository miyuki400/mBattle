// =============================================================
// mBattle - バトル画面のUI
//  ・上部の一行メッセージ枠（呪文名・アイテム名）
//  ・下部のステータス枠とコマンド枠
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
      this.cmdEl = $('#command-body');
      this.turnEl = $('#turn-label');
      this.pauseEl = $('#pause-badge');
      this.resultEl = $('#result');
      this.speedBtn = $('#speed-btn');
      this.menu = null;          // {kind:'spell'|'item'}
      this.cmdKey = '';
      this.statusKey = '';
      this.msgTimer = null;
      this.baseMsg = '';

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
          if (t.range == null || Math.hypot(u.x - t.from.x, u.y - t.from.y) <= t.range + C.RADIUS) this.battle.pickTarget(u);
          else this.flashMessage('そこには届かない', 700, 'warn');
        }
      };
      this.speedBtn.onclick = () => {
        if (!this.battle) return;
        this.battle.speed = this.battle.speed === 1 ? 2 : 1;
        this.speedBtn.textContent = 'はやさ ×' + this.battle.speed;
      };
      $('#result-btn').onclick = () => this.onExit();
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
      this.baseTone = tone;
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

    renderStatus(b) {
      const allies = b.units.filter((u) => u.side === 'ally');
      const key = allies.map((u) => `${u.hp}/${Math.floor(u.ap)}/${u.alive}/${u === b.current}`).join('|') + (b.targeting ? b.targeting.kind : '');
      if (key === this.statusKey) return;
      this.statusKey = key;
      const pickable = b.targeting && (b.targeting.kind === 'allyUnit' || b.targeting.kind === 'deadAlly');
      this.statusEl.innerHTML = allies.map((u) => {
        const hpRate = u.hp / u.maxHp;
        const hpCls = !u.alive ? 'dead' : hpRate <= 0.25 ? 'danger' : hpRate <= 0.5 ? 'warn' : '';
        const apRate = Math.max(0, Math.min(1, u.ap / u.maxAp));
        return `<div class="srow ${u === b.current ? 'active' : ''} ${pickable ? 'pickable' : ''}" data-uid="${u.uid}">
          <span class="cur">${u === b.current ? '▶' : ''}</span>
          <span class="sname ${hpCls}">${esc(u.name)}</span>
          <span class="shp ${hpCls}">${u.hp}<small>/${u.maxHp}</small></span>
          <span class="sap"><span class="bar"><i style="width:${apRate * 100}%"></i></span><b>${Math.floor(u.ap)}</b></span>
        </div>`;
      }).join('');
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
      const key = [state, cur ? cur.uid : '-', apKey, itemKey].join('#');
      if (key === this.cmdKey) return;
      this.cmdKey = key;

      this.turnEl.textContent = cur ? `${cur.name} の行動` : (b.over ? 'バトルエンド' : '');
      this.turnEl.className = cur && cur.side === 'enemy' ? 'enemy' : '';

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
        const canSpell = cur.spells.length > 0;
        html = btn('spell', 'じゅもん', { disabled: !canSpell }) +
          btn('item', 'どうぐ', { disabled: !b.canUseItem() }) +
          btn('wait', 'たいき') +
          '<p class="hint">矢印キー / クリックで移動。敵にぶつかると攻撃</p>';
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
      const cur = b.current;
      if (this.menu.kind === 'spell') {
        return '<div class="menu">' + cur.spells.map((id) => {
          const sp = MB.SPELLS[id];
          const dis = cur.ap < sp.ap;
          return `<button data-act="cast" data-arg="${id}" ${dis ? 'disabled' : ''}><span>${esc(sp.name)}</span><small>行動力 ${sp.ap}</small></button>`;
        }).join('') + '</div>';
      }
      const ids = Object.keys(MB.ITEMS).filter((id) => b.items[id] > 0);
      if (!ids.length) return '<p class="hint">アイテムがない</p>';
      return '<div class="menu">' + ids.map((id) => {
        const it = MB.ITEMS[id];
        const dis = !b.canUseItem() || (it.target === 'dead' && !b.units.some((u) => u.side === 'ally' && !u.alive));
        return `<button data-act="use" data-arg="${id}" ${dis ? 'disabled' : ''}><span>${esc(it.name)}</span><small>×${b.items[id]}</small></button>`;
      }).join('') + `</div><p class="hint">使用すると行動力 ${C.ITEM_AP} を消費</p>`;
    }

    // ---------- コマンド ----------
    command(act, arg) {
      const b = this.battle;
      if (!b) return;
      switch (act) {
        case 'spell': this.menu = { kind: 'spell' }; break;
        case 'item': this.menu = { kind: 'item' }; break;
        case 'back': this.menu = null; break;
        case 'wait': b.endPlayerTurn(); break;
        case 'pause': b.togglePause(); break;
        case 'resume': b.togglePause(); break;
        case 'cancel': b.cancelTargeting(); break;
        case 'cast': this.startSpell(arg); break;
        case 'use': this.startItem(arg); break;
      }
      this.cmdKey = '';
    }

    startSpell(id) {
      const b = this.battle;
      const u = b.current;
      const sp = MB.SPELLS[id];
      if (!b.player || !sp || u.ap < sp.ap) return;
      this.menu = null;
      const fire = (target) => { b.player.pending = () => b.cast(u, id, target); };
      if (sp.type === 'area' && sp.range === 0) { fire(null); return; }
      const t = { from: u, sp, onPick: fire, onCancel: () => { this.menu = { kind: 'spell' }; } };
      if (sp.type === 'single') {
        Object.assign(t, { kind: sp.target === 'ally' ? 'allyUnit' : 'enemyUnit', range: sp.range, hint: `${sp.name}：対象をクリック（右クリック/Escで戻る）` });
      } else if (sp.type === 'area') {
        Object.assign(t, { kind: 'point', range: sp.range, radius: sp.radius, side: b.spellSide(u, sp), hint: `${sp.name}：範囲の中心をクリック` });
      } else if (sp.type === 'line') {
        Object.assign(t, { kind: 'direction', length: sp.length, width: sp.width, hint: `${sp.name}：撃つ方向をクリック` });
      }
      b.beginTargeting(Object.assign(t, { prompt: sp.name }));
    }

    startItem(id) {
      const b = this.battle;
      const it = MB.ITEMS[id];
      const u = b.current;
      if (!it || !b.canUseItem()) return;
      this.menu = null;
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

    showResult(winner) {
      this.resultEl.hidden = false;
      $('#result-title').textContent = winner === 'ally' ? 'しょうり！' : 'ぜんめつ……';
      $('#result-title').className = winner === 'ally' ? 'win-t' : 'lose-t';
      this.showMessage(winner === 'ally' ? '敵をすべて倒した' : '味方はすべて倒れた', winner === 'ally' ? 'ally' : 'enemy');
    }
  }

  MB.BattleUI = BattleUI;
})();
