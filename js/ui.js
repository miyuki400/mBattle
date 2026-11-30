// =============================================================
// mBattle - バトル画面のUI
//  ・行動テキストはキャラの頭上（battle.js）
//  ・ステータス枠（HPゲージ）とコマンド枠
//  ・フェーズの合間と最終結果の表示。スコアとハイスコア
// =============================================================
(function () {
  const C = MB.CONST;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  class BattleUI {
    constructor(onExit) {
      this.onExit = onExit;
      this.scoreEl = $('#score-line');
      this.orderEl = $('#turn-order');
      this.scoreKey = '';
      this.partyEl = $('#party-bar');
      this.itemsEl = $('#item-list-b');
      this.itemHintEl = $('#item-hint');
      this.cmdEl = $('#command-body');
      this.turnEl = $('#turn-label');
      this.pauseEl = $('#pause-badge');
      this.resultEl = $('#result');
      this.speedBtn = $('#speed-btn');
      this.menu = null;          // {kind:'item'}
      this.cmdKey = '';
      this.statusKey = '';

      this.cmdEl.onclick = (e) => {
        const btn = e.target.closest('button[data-act]');
        if (btn && !btn.disabled) { if (MB.Audio) MB.Audio.se('cursor'); this.command(btn.dataset.act, btn.dataset.arg); }
      };
      // 音のオン・オフ
      this.soundBtn = $('#sound-btn');
      const showSound = () => { this.soundBtn.textContent = MB.Audio && MB.Audio.enabled ? '♪ ON' : '♪ OFF'; };
      this.soundBtn.onclick = () => { if (!MB.Audio) return; MB.Audio.init(); MB.Audio.toggle(); showSound(); };
      showSound();
      // どうぐ窓のボタン：AIの行動中なら自動でポーズしてから使う
      this.itemsEl.onclick = (e) => {
        const btn = e.target.closest('button[data-item]');
        if (!btn || btn.disabled || !this.battle) return;
        const b = this.battle;
        if (!b.player && !b.paused) b.togglePause();
        if (MB.Audio) MB.Audio.se('cursor');
        this.menu = null;
        this.startItem(btn.dataset.item);
        this.cmdKey = '';
        this.statusKey = '';
      };
      this.partyEl.onclick = (e) => {
        const row = e.target.closest('[data-uid]');
        if (!row || !this.battle || !this.battle.targeting) return;
        const u = this.battle.units.find((x) => x.uid === Number(row.dataset.uid));
        const t = this.battle.targeting;
        if (!u) return;
        if ((t.kind === 'allyUnit' && u.alive) || (t.kind === 'deadAlly' && !u.alive)) {
          if (this.battle.inRange(t, u)) this.battle.pickTarget(u);
          else this.battle.caption(this.battle.current, 'そこには届かない', 'warn', 1);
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
      this.scoreKey = '';
      this.orderKey = '';
      this.speedBtn.textContent = 'はやさ ×' + battle.speed;
    }

    get menuOpen() { return !!this.menu; }
    closeMenu() { this.menu = null; }

    // ---------- 毎フレーム ----------
    update(b) {
      this.renderStatus(b);
      this.renderCommands(b);
      this.renderScore(b);
      this.renderOrder(b);
      this.pauseEl.hidden = !b.paused;
    }

    // 行動順：いちばん左が行動中。行動を終えたキャラは後ろへ回り込み、
    //  このターンの残り → 次のターン → （幅が余れば）その次（目安）と、幅いっぱいまで並べる
    renderOrder(b) {
      const per = window.innerWidth <= 760 ? 24 : 34;   // アイコン1つぶんの幅（枠＋すき間）
      const cap = Math.max(4, Math.floor((this.orderEl.clientWidth || 600) / per));
      const now = (b.order || []).slice(b.turnIdx || 0).filter((u) => u.alive && !u.isObj);
      const next = (b.nextOrder || []).filter((u) => u.alive && !u.isObj);
      const key = [now, next].map((l) => l.map((u) => u.uid + (u.stone ? 's' : '')).join(',')).join('|') + '|' + (b.current ? b.current.uid : '-') + '|' + cap;
      if (key === this.orderKey) return;
      this.orderKey = key;
      this.iconCache = this.iconCache || {};
      // 味方は前向きの顔、敵はキャラチップ
      const icon = (id) => (this.iconCache[id] = this.iconCache[id] || MB.Sprites.icon(id).toDataURL());
      const cell = (u, cls) => `<span class="oicon ${u.side} ${cls} ${u.isBoss ? 'boss' : ''} ${u.stone ? 'stone' : ''}" title="${esc(u.name)}"><img src="${icon(u.sprite)}" alt=""></span>`;
      const out = [];
      now.forEach((u, i) => out.push(cell(u, i === 0 && u === b.current ? 'now' : '')));
      let round = 0;
      while (out.length < cap && next.length && round < 4) {
        out.push('<span class="osep"></span>');
        next.forEach((u) => out.push(cell(u, round > 0 ? 'later' : '')));
        round++;
      }
      // 区切りは数に入れずに、アイコンだけを cap 個まで
      let n = 0;
      this.orderEl.innerHTML = out.filter((h) => (h.startsWith('<span class="osep') ? n < cap : n++ < cap)).join('');
    }

    // スコア（右上）と加算の小さな表示
    renderScore(b) {
      const fx = b.scoreFx.map((f) => `${f.n}:${Math.floor(f.t * 10)}`).join(',');
      const key = b.score + '|' + fx;
      if (key === this.scoreKey) return;
      this.scoreKey = key;
      const hi = Math.max(MB.HighScore.get(), b.score);
      const pops = b.scoreFx.map((f) => `<i style="opacity:${Math.max(0, 1 - f.t / 1.2)};transform:translateY(${-f.t * 14}px)">+${f.n}</i>`).join('');
      this.scoreEl.innerHTML = `<span>SCORE <b>${b.score}</b></span><span class="pops">${pops}</span><span class="hi">HI ${hi}</span>`;
    }

    // フィールドの下の4つの小窓（名前とHPゲージ）＋どうぐ窓
    renderStatus(b) {
      const allies = b.party;
      const usable = b.canUseItem();
      const key = allies.map((u) => `${u.hp}/${Math.floor(u.ap)}/${u.alive}/${u === b.current}/${u.stone}`).join('|') +
        (b.targeting ? b.targeting.kind : '') + '|' + Object.values(b.items).join(',') + '|' + usable + '|' + b.paused + '|' + !!b.player +
        '|' + (b.current ? b.current.side : '');
      if (key === this.statusKey) return;
      this.statusKey = key;
      const pickable = b.targeting && (b.targeting.kind === 'allyUnit' || b.targeting.kind === 'deadAlly');
      this.partyEl.innerHTML = allies.map((u) => {
        const rate = Math.max(0, u.hp / u.maxHp);
        const cls = !u.alive ? 'dead' : rate < C.LOW_HP ? 'danger' : rate < 0.5 ? 'warn' : '';
        return `<div class="pbox win ${u === b.current ? 'active' : ''} ${pickable ? 'pickable' : ''} ${cls} ${u.stone > 0 && u.alive ? 'stone' : ''}" data-uid="${u.uid}">
          <div class="pname">${u === b.current ? '▶' : ''}${esc(u.name)}${u.stone > 0 && u.alive ? '<span class="pst">石化</span>' : ''}<span class="php">${u.hp}</span></div>
          <div class="pbar"><i style="width:${rate * 100}%"></i></div>
        </div>`;
      }).join('');
      // どうぐ窓：ここから直接使える
      const anyDead = allies.some((u) => !u.alive);
      this.itemsEl.innerHTML = Object.keys(MB.ITEMS).map((id) => {
        const it = MB.ITEMS[id];
        const n = b.items[id] || 0;
        const anyStone = allies.some((u) => u.alive && u.stone > 0);
        const dis = !usable || n <= 0 || (it.target === 'dead' && !anyDead) || (it.cure && !anyStone) || !!b.targeting;
        return `<button class="ibtn ${n <= 0 ? 'empty' : ''}" data-item="${id}" ${dis ? 'disabled' : ''}>
          <span class="iname">${esc(it.name)}<small>${esc(it.desc)}</small></span><b>×${n}</b></button>`;
      }).join('');
      const cur = b.current;
      this.itemHintEl.textContent = b.over ? '' :
        usable ? `${cur.name} の行動力を${C.ITEM_AP}使って、いつでも使える` :
        cur && cur.side === 'enemy' ? '敵の行動中は使えない（味方の番に使おう）' :
        cur && cur.side === 'ally' ? `行動力が足りない（${C.ITEM_AP}必要）` : '';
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
      const key = [state, cur ? cur.uid : '-', apKey, itemKey, b.stage, b.round, state === 'hero' && b.isPinch()].join('#');
      if (key === this.cmdKey) return;
      this.cmdKey = key;

      const st = MB.STAGES[b.stage];
      this.turnEl.innerHTML = `<span class="stage">${esc(st.title)}${b.round ? `・${b.round}ターン目` : ''}</span>` +
        (cur ? `<span class="${cur.side === 'enemy' ? 'enemy' : ''}">${esc(cur.name)} の行動</span>` : '');

      const btn = (act, label, opts = {}) =>
        `<button data-act="${act}" ${opts.arg != null ? `data-arg="${opts.arg}"` : ''} ${opts.title ? `title="${opts.title}"` : ''} ${opts.disabled ? 'disabled' : ''}>${label}</button>`;
      let html = '';
      if (state === 'over') {
        html = '';
      } else if (state === 'target') {
        html = `<p class="hint">${esc(b.targeting.hint || '対象をクリック')}</p>` + btn('cancel', 'キャンセル');
      } else if (state.startsWith('menu')) {
        html = this.renderMenu(b) + btn('back', 'もどる');
      } else if (state === 'hero') {
        const u = b.player.u;
        const pinch = b.isPinch();
        // 鱗盾は行動力が少なくて攻撃しにくい時におすすめ（光る）
        const lowAp = u.ap < C.ATTACK_AP * 1.5;
        const sp = (id, glow) => `<button data-act="special" data-arg="${id}" class="special ${glow ? 'pinch' : ''}" title="${MB.SPECIALS[id].desc}" ${u.ap < 1 ? 'disabled' : ''}>${MB.SPECIALS[id].name}</button>`;
        html = sp('dragonLife', pinch) + sp('scaleShield', lowAp) +
          btn('auto', 'オート', { title: '攻撃してから仲間を守る位置へ動き、鱗盾で終える' }) +
          (pinch ? '<p class="hint pinch-text">ピンチ！ 竜命で全員回復</p>' : '') +
          (lowAp && u.ap >= 1 ? '<p class="hint pinch-text">鱗盾で仲間を守ろう</p>' : '') +
          `<p class="hint">移動：矢印キー／クリック　攻撃：ぶつかる</p>`;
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
        const dis = !b.canUseItem() || (it.target === 'dead' && !b.party.some((u) => !u.alive)) || (it.cure && !b.party.some((u) => u.alive && u.stone > 0));
        return `<button data-act="use" data-arg="${id}" ${dis ? 'disabled' : ''}><span>${esc(it.name)}<small class="desc">${esc(it.desc)}</small></span><small>×${b.items[id]}</small></button>`;
      }).join('') + `</div><p class="hint">使うと行動中のキャラの行動力を ${C.ITEM_AP} 消費。3フェーズの間、補充はありません</p>`;
    }

    // ---------- コマンド ----------
    command(act, arg) {
      const b = this.battle;
      if (!b) return;
      switch (act) {
        case 'special':
          if (b.player) { const u = b.player.u; b.player.pending = () => b.special(u, arg); }
          break;
        case 'auto':
          if (b.player) {
            const u = b.player.u;
            const P = b.player;
            P.pending = async () => { await MB.AI.autoTurn(b, u); P.ended = true; };
          }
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

    // フェーズの合間：次へ進むボタンを押すまで待つ
    showStageClear(b) {
      return new Promise((resolve) => {
        const st = MB.STAGES[b.stage];
        this.openResult(`${st.title} 突破！`, 'win-t',
          `SCORE ${b.score}<br>HPとアイテムはそのまま次のフェーズへ持ち越し<br><small>${this.partyLine(b)}</small>`,
          'つぎのフェーズへ', () => {
            this.resultEl.hidden = true;
            resolve();
          });
      });
    }

    showResult(kind, b) {
      const prev = MB.HighScore.get();
      const best = MB.HighScore.save(b.score);
      const rec = b.score > prev ? '<br><span class="newrec">ハイスコア更新！</span>' : '';
      const scoreLine = `SCORE <b>${b.score}</b>　HI ${best}${rec}`;
      if (kind === 'champion') {
        this.openResult('全フェーズ突破！', 'win-t', `${scoreLine}<br>― バトルエンド ―<br><small>${this.partyLine(b)}</small>`, '編成画面にもどる', this.onExit);
      } else {
        this.openResult('ぜんめつ……', 'lose-t', `${scoreLine}<br>${esc(MB.STAGES[b.stage].title)}で力尽きた<br>― バトルエンド ―`, '編成画面にもどる', this.onExit);
      }
    }
  }

  MB.BattleUI = BattleUI;

  // ハイスコア（このブラウザに保存。保存できない環境ではその場かぎり）
  let memoryHigh = 0;
  MB.HighScore = {
    KEY: 'mbattle.highscore.v1',
    get() {
      try { return Math.max(memoryHigh, Number(localStorage.getItem(this.KEY)) || 0); } catch (e) { return memoryHigh; }
    },
    save(score) {
      const best = Math.max(this.get(), score);
      memoryHigh = best;
      try { localStorage.setItem(this.KEY, String(best)); } catch (e) { /* noop */ }
      return best;
    },
  };
})();
