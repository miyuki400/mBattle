// =============================================================
// mBattle - バトル前の編成画面
//  ・味方4人（名前と人数は固定）の能力値
//  ・敵の種類ごとの能力値と、各フェーズ（１・２・３）の出現数
//  ・ボス（フェーズ３）の能力値
//  ・アイテム数（3フェーズを通して補充なし）
// =============================================================
(function () {
  const $ = (s) => document.querySelector(s);
  const STORE_KEY = 'mbattle.setup.v5';
  const STATS = [['hp', 'HP'], ['ap', '行動力'], ['str', '力'], ['def', '防御'], ['spd', '素早さ']];
  const STAGE_SHORT = MB.STAGES.map((s) => s.short);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));

  function defaults() {
    return {
      party: clone(MB.PARTY),
      enemies: clone(MB.ENEMY_TYPES),
      boss: clone(MB.BOSS),
      items: Object.fromEntries(Object.entries(MB.ITEMS).map(([k, v]) => [k, v.count])),
      obstacles: true,
      speed: 1,
    };
  }

  // 保存データは能力値・数だけ取り込む（データ定義の更新に追従できるように）
  function load() {
    const cfg = defaults();
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return cfg;
      const s = JSON.parse(raw);
      const stats = ['hp', 'ap', 'str', 'def', 'spd'];
      const merge = (list, saved, keys) => list.forEach((d) => {
        const v = (saved || []).find((x) => x.id === d.id);
        if (v) keys.forEach((k) => { if (v[k] != null) d[k] = v[k]; });
      });
      merge(cfg.party, s.party, stats);
      merge(cfg.enemies, s.enemies, [...stats, 'counts']);
      if (s.boss) stats.forEach((k) => { if (s.boss[k] != null) cfg.boss[k] = s.boss[k]; });
      if (s.items) Object.keys(cfg.items).forEach((k) => { if (s.items[k] != null) cfg.items[k] = s.items[k]; });
      if (s.obstacles != null) cfg.obstacles = s.obstacles;
      if (s.speed) cfg.speed = s.speed;
    } catch (e) { /* 保存領域が使えない場合は初期値 */ }
    return cfg;
  }

  function save(cfg) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg)); } catch (e) { /* noop */ }
  }

  function spriteImg(id, big) {
    const cv = MB.Sprites.get(id);
    return `<img class="spr ${big ? 'big' : ''}" src="${cv.toDataURL()}" alt="">`;
  }

  function statInputs(kind, i, d) {
    return '<div class="stats">' + STATS.map(([k, label]) => {
      const [mn, mx] = MB.STAT_LIMITS[k];
      return `<label><span>${label}</span><input type="number" inputmode="numeric" data-kind="${kind}" data-i="${i}" data-k="${k}" min="${mn}" max="${mx}" value="${d[k]}"></label>`;
    }).join('') + '</div>';
  }

  function skillText(d) {
    const list = d.spells.map((id) => MB.SPELLS[id].name);
    if (d.isHero) list.unshift(`${MB.SPECIALS.dragonLife.name}（全員回復・蘇生。HP80%の代償）`, `${MB.SPECIALS.scaleShield.name}（まわりの仲間を守る）`, 'オート');
    if (d.bow) list.unshift('弓（直線上の敵を射る。ときどき2連射）');
    if (d.crit) list.push(`会心率 ${Math.round(d.crit * 100)}%`);
    (d.heavy || []).forEach((h) => list.push(`${h.name}（${h.knock === 'wall' ? '壁まで' : '1マス'}吹き飛ばし）`));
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
      $('#setup-hi').textContent = `ハイスコア ${MB.HighScore.get()}`;
      $('#party-list').innerHTML = c.party.map((p, i) => `
        <div class="card">
          <div class="card-head">
            ${spriteImg(p.sprite)}
            <div class="who">
              <span class="fixed-name">${esc(p.name)}</span>
              <span class="job">${esc(p.job)}${p.isHero ? '（操作キャラ）' : '・' + MB.AI_LABELS[p.ai]}</span>
            </div>
          </div>
          ${statInputs('party', i, p)}
          <div class="spells">${skillText(p)}</div>
        </div>`).join('');

      $('#enemy-list').innerHTML = c.enemies.map((e, i) => `
        <div class="card ${e.counts.some((n) => n > 0) ? '' : 'off'}">
          <div class="card-head">
            ${spriteImg(e.sprite)}
            <div class="who">
              <span class="fixed-name">${esc(e.name)}</span>
              <span class="job">${MB.AI_LABELS[e.ai]}</span>
            </div>
          </div>
          <div class="counts">${e.counts.map((n, s) => `
            <div class="stepper"><span>${STAGE_SHORT[s]}</span>
              <button data-step="-1" data-i="${i}" data-s="${s}" aria-label="減らす">−</button>
              <b>${n}</b>
              <button data-step="1" data-i="${i}" data-s="${s}" aria-label="増やす">＋</button>
            </div>`).join('')}
          </div>
          ${statInputs('enemy', i, e)}
          <div class="spells">${skillText(e)}</div>
        </div>`).join('') + `
        <div class="card boss">
          <div class="card-head">
            ${spriteImg(c.boss.sprite, true)}
            <div class="who">
              <span class="fixed-name">${esc(c.boss.name)}</span>
              <span class="job">フェーズ３のボス（2×2マス）</span>
            </div>
          </div>
          ${statInputs('boss', 0, c.boss)}
          <div class="spells">${skillText(c.boss)}<br><span class="muted">HPが半分を切ると「雄叫び」で味方全体を2マス後退させ、その後「デスレイ」「魔獣召喚」で必死にあがく</span></div>
        </div>`;

      $('#item-list').innerHTML = Object.entries(MB.ITEMS).map(([id, it]) => `
        <label class="item"><span>${esc(it.name)}<small>${esc(it.desc)}</small></span>
          <input type="number" min="0" max="9" data-kind="item" data-k="${id}" value="${c.items[id]}"></label>`).join('');

      $('#opt-obstacles').checked = !!c.obstacles;
      $('#opt-speed').value = String(c.speed);
      this.validate();
    }

    validate() {
      const per = [0, 1, 2].map((s) => this.cfg.enemies.reduce((t, e) => t + (e.counts[s] || 0), 0));
      per[2] += 1; // ボス
      const bad = per.findIndex((n) => n === 0);
      $('#start-btn').disabled = bad >= 0;
      $('#start-note').textContent = bad >= 0 ? `${MB.STAGES[bad].title}の敵を1体以上配置してください` :
        `敵の数：${per.map((n, s) => `${STAGE_SHORT[s]} ${n}体`).join(' / ')}`;
    }

    onInput(e, committed) {
      const el = e.target;
      const c = this.cfg;
      if (el.id === 'opt-obstacles') { c.obstacles = el.checked; save(c); return; }
      if (el.id === 'opt-speed') { c.speed = Number(el.value); save(c); return; }
      const kind = el.dataset.kind;
      if (!kind) return;
      const k = el.dataset.k;
      if (!committed && el.value === '') return;
      if (kind === 'item') {
        c.items[k] = Math.max(0, Math.min(9, Math.round(Number(el.value) || 0)));
        if (committed) el.value = c.items[k];
      } else {
        const target = kind === 'boss' ? c.boss : (kind === 'party' ? c.party : c.enemies)[Number(el.dataset.i)];
        const [mn, mx] = MB.STAT_LIMITS[k];
        target[k] = Math.max(mn, Math.min(mx, Math.round(Number(el.value) || mn)));
        if (committed) el.value = target[k];
      }
      save(c);
      this.validate();
    }

    onClick(e) {
      const step = e.target.closest('[data-step]');
      if (step) {
        const en = this.cfg.enemies[Number(step.dataset.i)];
        const s = Number(step.dataset.s);
        en.counts[s] = Math.max(0, Math.min(MB.CONST.MAX_ENEMY_PER_TYPE, (en.counts[s] || 0) + Number(step.dataset.step)));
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
