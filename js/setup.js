// =============================================================
// mBattle - バトル前の編成画面
//  味方の参加/能力値、敵の種類ごとの数/能力値、アイテム数を編集
// =============================================================
(function () {
  const $ = (s) => document.querySelector(s);
  const STORE_KEY = 'mbattle.setup.v2';
  const STATS = [['hp', 'HP'], ['ap', '行動力'], ['str', '力'], ['def', '防御'], ['spd', '素早さ']];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));

  function defaults() {
    return {
      party: MB.DEFAULT_PARTY.map((p) => Object.assign(clone(p), { join: true })),
      enemies: clone(MB.ENEMY_TYPES),
      items: Object.fromEntries(Object.entries(MB.ITEMS).map(([k, v]) => [k, v.count])),
      obstacles: true,
      speed: 1,
    };
  }

  // 保存データは能力値・名前・数だけ取り込む（データ定義の更新に追従できるように）
  function load() {
    const cfg = defaults();
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return cfg;
      const s = JSON.parse(raw);
      const merge = (list, saved, keys) => list.forEach((d) => {
        const v = (saved || []).find((x) => x.id === d.id);
        if (v) keys.forEach((k) => { if (v[k] != null) d[k] = v[k]; });
      });
      merge(cfg.party, s.party, ['name', 'hp', 'ap', 'str', 'def', 'spd', 'join']);
      merge(cfg.enemies, s.enemies, ['name', 'hp', 'ap', 'str', 'def', 'spd', 'count']);
      if (s.items) Object.keys(cfg.items).forEach((k) => { if (s.items[k] != null) cfg.items[k] = s.items[k]; });
      if (s.obstacles != null) cfg.obstacles = s.obstacles;
      if (s.speed) cfg.speed = s.speed;
    } catch (e) { /* 保存領域が使えない場合は初期値 */ }
    return cfg;
  }

  function save(cfg) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg)); } catch (e) { /* noop */ }
  }

  function spriteImg(id) {
    const cv = MB.Sprites.get(id);
    return `<img class="spr" src="${cv.toDataURL()}" alt="">`;
  }

  function statInputs(kind, i, d) {
    return '<div class="stats">' + STATS.map(([k, label]) => {
      const [mn, mx] = MB.STAT_LIMITS[k];
      return `<label><span>${label}</span><input type="number" inputmode="numeric" data-kind="${kind}" data-i="${i}" data-k="${k}" min="${mn}" max="${mx}" value="${d[k]}"></label>`;
    }).join('') + '</div>';
  }

  function spellText(d) {
    const list = d.spells.map((id) => MB.SPELLS[id].name);
    if (d.heavy) list.push(d.heavy.name + '（ノックバック）');
    if (!list.length) return '<span class="muted">呪文なし</span>';
    return list.join('・');
  }

  class Setup {
    constructor(onStart) {
      this.onStart = onStart;
      this.cfg = load();
      this.root = $('#setup-screen');
      this.root.addEventListener('input', (e) => this.onInput(e));
      this.root.addEventListener('change', (e) => this.onInput(e, true));
      this.root.addEventListener('click', (e) => this.onClick(e));
      this.render();
    }

    render() {
      const c = this.cfg;
      $('#party-list').innerHTML = c.party.map((p, i) => `
        <div class="card ${p.join || p.isHero ? '' : 'off'}">
          <div class="card-head">
            ${spriteImg(p.sprite)}
            <div class="who">
              <input class="name" data-kind="party" data-i="${i}" data-k="name" value="${esc(p.name)}" maxlength="8">
              <span class="job">${esc(p.job)}・${MB.AI_LABELS[p.ai]}${p.isHero ? '（主人公）' : ''}</span>
            </div>
            <label class="join"><input type="checkbox" data-kind="party" data-i="${i}" data-k="join" ${p.join || p.isHero ? 'checked' : ''} ${p.isHero ? 'disabled' : ''}>参加</label>
          </div>
          ${statInputs('party', i, p)}
          <div class="spells">${spellText(p)}</div>
        </div>`).join('');

      $('#enemy-list').innerHTML = c.enemies.map((e, i) => `
        <div class="card ${e.count > 0 ? '' : 'off'}">
          <div class="card-head">
            ${spriteImg(e.sprite)}
            <div class="who">
              <input class="name" data-kind="enemy" data-i="${i}" data-k="name" value="${esc(e.name)}" maxlength="8">
              <span class="job">${MB.AI_LABELS[e.ai]}</span>
            </div>
            <div class="stepper">
              <button data-step="-1" data-i="${i}" aria-label="減らす">−</button>
              <b>${e.count}</b>
              <button data-step="1" data-i="${i}" aria-label="増やす">＋</button>
            </div>
          </div>
          ${statInputs('enemy', i, e)}
          <div class="spells">${spellText(e)}</div>
        </div>`).join('');

      $('#item-list').innerHTML = Object.entries(MB.ITEMS).map(([id, it]) => `
        <label class="item"><span>${esc(it.name)}<small>${esc(it.desc)}</small></span>
          <input type="number" min="0" max="9" data-kind="item" data-k="${id}" value="${c.items[id]}"></label>`).join('');

      $('#opt-obstacles').checked = !!c.obstacles;
      $('#opt-speed').value = String(c.speed);
      this.validate();
    }

    validate() {
      const total = this.cfg.enemies.reduce((s, e) => s + e.count, 0);
      const btn = $('#start-btn');
      btn.disabled = total === 0;
      $('#start-note').textContent = total === 0 ? '敵を1体以上配置してください' :
        `味方 ${this.cfg.party.filter((p) => p.join || p.isHero).length} 人 vs 敵 ${total} 体`;
    }

    onInput(e, committed) {
      const el = e.target;
      const c = this.cfg;
      if (el.id === 'opt-obstacles') { c.obstacles = el.checked; save(c); return; }
      if (el.id === 'opt-speed') { c.speed = Number(el.value); save(c); return; }
      const kind = el.dataset.kind;
      if (!kind) return;
      const k = el.dataset.k;
      if (kind === 'item') {
        if (!committed && el.value === '') return;
        c.items[k] = Math.max(0, Math.min(9, Math.round(Number(el.value) || 0)));
        if (committed) el.value = c.items[k];
      } else {
        const target = (kind === 'party' ? c.party : c.enemies)[Number(el.dataset.i)];
        if (k === 'join') {
          target.join = el.checked;
          el.closest('.card').classList.toggle('off', !el.checked);
        } else if (k === 'name') {
          target.name = el.value.trim() || target.name;
        } else {
          if (!committed && el.value === '') return;
          const [mn, mx] = MB.STAT_LIMITS[k];
          target[k] = Math.max(mn, Math.min(mx, Math.round(Number(el.value) || mn)));
          if (committed) el.value = target[k];
        }
      }
      save(c);
      this.validate();
    }

    onClick(e) {
      const step = e.target.closest('[data-step]');
      if (step) {
        const en = this.cfg.enemies[Number(step.dataset.i)];
        en.count = Math.max(0, Math.min(MB.CONST.MAX_ENEMY_PER_TYPE, en.count + Number(step.dataset.step)));
        save(this.cfg);
        this.render();
        return;
      }
      if (e.target.id === 'reset-btn') {
        this.cfg = defaults();
        save(this.cfg);
        this.render();
      }
      if (e.target.id === 'start-btn') {
        this.onStart(clone(this.cfg));
      }
    }
  }

  MB.Setup = Setup;
})();
