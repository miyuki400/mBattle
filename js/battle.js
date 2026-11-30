// =============================================================
// mBattle - バトルエンジン（闘技場・半歩グリッド版）
//  ・正方形のマス目フィールド。キャラは1マスの駒（見た目は縦1.5マス）。ボスは2×2マス
//  ・移動は半歩単位（8方向）。半歩 = 行動力1、1マス = 行動力2
//  ・敵味方が接触すると攻撃。障害物（木・岩）もHPがあり、ぶつかると攻撃できる
//  ・素早さ順に1体ずつ行動。主人公だけプレイヤー操作、他はAI
//  ・旅の途中の遭遇戦：3つのフェーズを勝ち抜く。HPとアイテムは持ち越し（補充なし）
//  ・スコア：敵や障害物に与えたダメージ・回復量は等倍、切り札は100、アイテムは30
//
// 座標
//  ・u.hx, u.hy … 駒の左上（半歩単位の整数）。駒は s×s 半歩を占める（通常 s=2、ボス s=4）
//  ・u.x, u.y   … 駒の中心（マス単位）。距離・射程の計算に使う
// =============================================================
(function () {
  const C = MB.CONST;
  const S = C.SCALE, CELL = C.CELL, N = C.GRID, HN = N * 2, TOP = C.TOP_MARGIN;
  const HALF = CELL / 2;
  const FW = N * CELL, FH = N * CELL + TOP;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  // 2つの駒のすき間（半歩）。0 なら隣接
  const gap = (a, b) => Math.max(
    Math.max(0, b.hx - (a.hx + a.s), a.hx - (b.hx + b.s)),
    Math.max(0, b.hy - (a.hy + a.s), a.hy - (b.hy + b.s)));
  const DIRS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  MB.util = { rand, clamp, dist, gap, DIRS };

  class Unit {
    constructor(def, side, uid) {
      this.uid = uid;
      this.side = side;               // ally / enemy / obj
      this.id = def.id;
      this.name = def.name;
      this.sprite = def.sprite;
      this.maxHp = def.hp; this.hp = def.hp;
      this.maxAp = def.ap; this.ap = def.ap;
      this.str = def.str; this.def = def.def; this.spd = def.spd;
      this.spells = (def.spells || []).filter((s) => MB.SPELLS[s]);
      this.ai = def.ai;
      this.verb = def.verb || '攻撃した';
      this.isHero = !!def.isHero;
      this.isBoss = !!def.boss;
      this.isSummon = !!def.summon;
      this.isObj = side === 'obj';
      this.special = def.special || null;
      this.bow = def.bow === 'enemy' ? MB.ENEMY_BOW : def.bow ? MB.BOW : null;
      this.crit = side === 'ally' ? (def.crit || 0) : 0;   // 会心は味方だけ
      this.quotes = def.quotes || null;
      this.poisonOnHit = !!def.poisonOnHit;   // 当たると毒マスを作る（ドクダマ）
      this.desperateSpells = def.desperate || [];
      this.heavy = def.heavy ? [].concat(def.heavy) : [];
      this.s = def.size || 2;
      this.hx = 0; this.hy = 0;   // 論理位置（半歩）
      this.rx = 0; this.ry = 0;   // 描画位置（半歩・補間される）
      this.alive = true;
      this.face = 1;
      this.ox = 0; this.oy = 0;   // 攻撃の踏み込み（ドット）
      this.flash = 0;             // 白く光る残り時間
      this.shake = 0;             // 揺れの残り時間
      this.barT = 0;              // 足元のHPゲージを出す残り時間
      this.ghostHp = def.hp;      // ゲージの減少分（あとから追いつく）
      this.stone = 0;             // 石化の残り回数（0なら正常）
      this.ghostWait = 0;
      this.fade = 1;
      this.steps = 0;
    }
    get x() { return (this.hx + this.s / 2) / 2; }
    get y() { return (this.hy + this.s / 2) / 2; }
    get hpRate() { return this.hp / this.maxHp; }
    get px() { return (this.rx + this.s / 2) * HALF; }
    get py() { return (this.ry + this.s / 2) * HALF + TOP; }
  }

  const toPx = (x, y) => ({ x: x * CELL, y: y * CELL + TOP });
  const sfx = (name) => { if (MB.Audio) MB.Audio.se(name); };
  const FULLWIDTH = (i) => String.fromCharCode(0xff21 + i); // Ａ, Ｂ, …

  class Battle {
    constructor(config, canvas, ui) {
      this.cfg = config;
      this.canvas = canvas;
      canvas.width = FW * S;
      canvas.height = FH * S;
      this.ctx = canvas.getContext('2d');
      this.ui = ui;
      this.uid = 0;
      this.units = [];
      this.effects = [];
      this.popups = [];
      this.frameWaiters = [];
      this.items = Object.assign({}, config.items);
      this.paused = false;
      this.over = false;
      this.winner = null;
      this.speed = config.speed || 1;
      this.current = null;
      this.player = null;      // 主人公ターン中の状態
      this.targeting = null;   // 対象選択中の状態
      this.keys = {};
      this.mouse = { x: 0, y: 0, inside: false };   // マス単位
      this.round = 0;
      this.stage = 0;
      this.order = [];
      this.turnIdx = 0;
      this.time = 0;
      this.quake = 0;
      this.banner = null;
      this.captions = [];      // キャラの頭上に出す行動テキスト
      this.log = [];           // 左下のログ
      this.logVer = 0;
      this.logEntry = null;
      this.cutin = null;       // 会心の一撃のカットイン
      this.score = 0;          // 3フェーズ通しのスコア
      this.poison = new Map(); // 毒マス 'cx,cy' → { ttl }（Infinity は消えない）
      this.scoreFx = [];       // スコア加算の小さな表示
      this.flashScreen = 0;    // 全体攻撃の画面フラッシュ
      this.destroyed = false;

      this.party = config.party.map((p) => this.addUnit(p, 'ally'));
      this.setupStage(0);
      this.bindInput();
    }

    addUnit(def, side) {
      const u = new Unit(def, side, this.uid++);
      this.units.push(u);
      return u;
    }

    // ---------------- 試合の準備 ----------------
    setupStage(i) {
      this.stage = i;
      this.round = 0;
      this.over = false;
      this.winner = null;
      this.order = [];
      this.nextOrder = null;
      this.turnIdx = 0;
      this.effects = [];
      this.popups = [];
      this.captions = [];
      // 前の試合の敵・障害物・召喚獣を片づける
      this.units = this.units.filter((u) => this.party.includes(u));
      this.party.forEach((u) => {
        u.ap = 0; u.flash = 0; u.shake = 0; u.barT = 0; u.ghostHp = u.hp; u.ox = u.oy = 0; u.face = 1;
      });
      const st = MB.STAGES[i];
      // 敵
      this.cfg.enemies.forEach((e) => {
        const n = (e.counts || [])[i] || 0;
        for (let k = 0; k < n; k++) {
          const u = this.addUnit(e, 'enemy');
          if (n > 1) u.name = e.name + FULLWIDTH(k);
        }
      });
      if (st.boss && this.cfg.boss) this.addUnit(this.cfg.boss, 'enemy');
      this.placeUnits();
      if (this.cfg.obstacles) this.placeTrees(st.trees);
      this.poison = new Map();
      this.placePoison((MB.POISON.tiles || [])[i] || 0);
      this.buildBackground(st.ground);
    }

    placeUnits() {
      const colOf = (i, n) => clamp(Math.round(((N / (n + 1)) * (i + 1)) * 2 - 1), 0, HN - 2);
      // 味方：下側。互い違いに半歩ずらす
      this.party.forEach((u, i) => {
        u.hx = colOf(i, this.party.length);
        u.hy = HN - 4 + (i % 2);
      });
      // ボス：上の中央
      const boss = this.units.find((u) => u.isBoss);
      if (boss) { boss.hx = Math.floor(HN / 2) - 2; boss.hy = 1; }
      // 敵：上側に並べる。回復役は後ろ（上）、障害物づくりは手前（下）
      const rank = (u) => (u.ai === 'healer' ? 0 : u.ai === 'mason' ? 2 : 1);
      const foes = this.units.filter((u) => u.side === 'enemy' && !u.isBoss).sort((a, b) => rank(a) - rank(b));
      const rowsHy = boss ? [1, 5, 8, 11] : [1, 4, 7, 10];
      const rows = Math.max(boss ? 2 : 1, Math.ceil(foes.length / 7));
      let idx = 0;
      for (let r = 0; r < rows && idx < foes.length; r++) {
        const hy = rowsHy[r];
        // この段で置ける横位置（ボスと重ならない所）
        const cols = [];
        for (let hx = 0; hx <= HN - 2; hx += 2) {
          if (!boss || !(hx < boss.hx + boss.s && boss.hx < hx + 2 && hy < boss.hy + boss.s + 1 && boss.hy < hy + 2)) cols.push(hx);
        }
        const left = foes.length - idx;
        const n = Math.min(cols.length, Math.ceil(left / (rows - r)));
        for (let k = 0; k < n; k++) {
          const u = foes[idx++];
          u.hx = cols[Math.round(((k + 0.5) / n) * cols.length - 0.5)];
          u.hy = hy + (k % 2);
        }
      }
      // 障害物づくりはさらに一歩前へ
      foes.filter((u) => u.ai === 'mason').forEach((u) => {
        for (let d = 3; d > 0; d--) if (this.isFree(u.hx, u.hy + d, u)) { u.hy += d; break; }
      });
      this.units.forEach((u) => { u.rx = u.hx; u.ry = u.hy; });
    }

    placeTrees(n) {
      let tries = 0, made = 0;
      while (made < n && tries++ < 200) {
        const hx = 2 * Math.floor(rand(0, N));
        const hy = 2 * Math.floor(rand(3, N - 3));
        // 周りに1マス余裕をとる
        const crowded = this.units.some((o) => o.alive && gap({ hx, hy, s: 2 }, o) < 2);
        if (!crowded && this.inBounds(hx, hy, 2)) {
          this.spawnObj('tree', hx, hy);
          made++;
        }
      }
    }

    // ---------------- 毒マス ----------------
    placePoison(n) {
      let tries = 0, made = 0;
      while (made < n && tries++ < 200) {
        const cx = Math.floor(rand(0, N)), cy = Math.floor(rand(4, N - 3));
        const key = cx + ',' + cy;
        if (this.poison.has(key)) continue;
        // 誰かが立っているマスや障害物のマスには置かない
        if (this.units.some((o) => o.alive && this.coversCell(o, cx, cy))) continue;
        this.poison.set(key, { ttl: Infinity });
        made++;
      }
    }

    coversCell(u, cx, cy) {
      return Math.floor(u.hx / 2) <= cx && cx <= Math.floor((u.hx + u.s - 1) / 2) &&
             Math.floor(u.hy / 2) <= cy && cy <= Math.floor((u.hy + u.s - 1) / 2);
    }

    // 駒の中心がどのマスにあるかで判定（1マスを半歩2回で通ると2回ダメージ）
    poisonAt(hx, hy, s = 2) {
      if (!this.poison.size) return false;
      const cx = Math.floor((hx + s / 2) / 2), cy = Math.floor((hy + s / 2) / 2);
      return this.poison.has(cx + ',' + cy);
    }

    // 毒玉の攻撃：相手のまわりに毒マスを作る
    spreadPoison(t) {
      const cx = clamp(Math.floor(t.x), 0, N - 1), cy = clamp(Math.floor(t.y), 0, N - 1);
      const R = MB.POISON.radius || 1;
      const cells = [[cx, cy]];
      const around = [];
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const x = cx + dx, y = cy + dy;
        if ((dx || dy) && x >= 0 && y >= 0 && x < N && y < N) around.push([x, y, Math.max(Math.abs(dx), Math.abs(dy))]);
      }
      // 近いマスほど飛び散りやすい
      while (cells.length < MB.POISON.spread && around.length) {
        const w = around.map((c) => (c[2] === 1 ? 2 : 1));
        let r = Math.random() * w.reduce((a, b) => a + b, 0), k = 0;
        while ((r -= w[k]) > 0) k++;
        const [x, y] = around.splice(k, 1)[0];
        cells.push([x, y]);
      }
      sfx('splash');
      cells.forEach(([x, y]) => {
        const old = this.poison.get(x + ',' + y);
        if (!old || old.ttl !== Infinity) this.poison.set(x + ',' + y, { ttl: MB.POISON.ttl });
        const p = toPx(x + 0.5, y + 0.5);
        this.addEffect('drop', t.px, t.py, { dur: 0.35, tx: p.x, ty: p.y });
      });
    }

    // 毒マスの上を半歩通るたびにダメージ
    async poisonStep(u) {
      if (!u.alive || u.isObj || !this.poisonAt(u.hx, u.hy, u.s)) return;
      this.addEffect('bubble', u.px, u.py, { dur: 0.6 });
      sfx('poison');
      this.damage(u, MB.POISON.damage, { poison: true });
    }

    spawnObj(kind, hx, hy) {
      const o = this.addUnit(MB.OBJECTS[kind], 'obj');
      o.hx = o.rx = hx; o.hy = o.ry = hy;
      return o;
    }

    // ドット絵の地面（試合ごとに違う床）
    buildBackground(ground) {
      const bg = document.createElement('canvas');
      bg.width = FW * S; bg.height = FH * S;
      const g = bg.getContext('2d');
      g.scale(S, S);
      let seed = 12345 + this.stage * 777;
      const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      const P = {
        grass: { base: '#4c9c3c', d: '#3f8a32', l: '#5cae48', edge: '#438f36', deco: '#2e6e26', flower: ['#f8f070', '#ffffff', '#f890b0'] },
        dirt:  { base: '#b88c54', d: '#a27846', l: '#c89c64', edge: '#a07444', deco: '#7a5a38', flower: ['#5c9c3c', '#4c8c34'] },
        stone: { base: '#5c5c6c', d: '#4c4c5a', l: '#6c6c7c', edge: '#3a3a48', deco: '#34343e', flower: ['#7a7a8a'] },
      }[ground] || {};
      for (let ty = 0; ty < N; ty++) {
        for (let tx = 0; tx < N; tx++) {
          const ox = tx * CELL, oy = ty * CELL + TOP;
          g.fillStyle = P.base;
          g.fillRect(ox, oy, CELL, CELL);
          for (let i = 0; i < 26; i++) {
            g.fillStyle = rnd() < 0.5 ? P.d : P.l;
            g.fillRect(ox + Math.floor(rnd() * CELL), oy + Math.floor(rnd() * CELL), 1, 1);
          }
          // マスの境目（右と下を少し暗く）
          g.fillStyle = P.edge;
          g.fillRect(ox + CELL - 1, oy, 1, CELL);
          g.fillRect(ox, oy + CELL - 1, CELL, 1);
          // 飾り
          const r = rnd();
          if (ground === 'grass' && r < 0.45) {
            const x = ox + 3 + Math.floor(rnd() * 9), y = oy + 4 + Math.floor(rnd() * 8);
            g.fillStyle = P.deco;
            g.fillRect(x, y, 1, 2); g.fillRect(x + 2, y, 1, 2); g.fillRect(x + 1, y + 1, 1, 2);
            if (rnd() < 0.3) { g.fillStyle = P.flower[Math.floor(rnd() * 3)]; g.fillRect(x + 5, y - 2, 1, 1); }
          } else if (ground === 'dirt' && r < 0.5) {
            g.fillStyle = rnd() < 0.5 ? P.deco : P.flower[0];
            const x = ox + 2 + Math.floor(rnd() * 11), y = oy + 2 + Math.floor(rnd() * 11);
            g.fillRect(x, y, 2, 1); g.fillRect(x + 1, y + 1, 1, 1);
          } else if (ground === 'stone') {
            g.fillStyle = P.l;
            g.fillRect(ox, oy, CELL - 1, 1); g.fillRect(ox, oy, 1, CELL - 1);
            if (r < 0.35) {
              g.fillStyle = P.deco;
              let x = ox + 3 + Math.floor(rnd() * 8), y = oy + 3 + Math.floor(rnd() * 6);
              for (let k = 0; k < 5; k++) { g.fillRect(x, y, 1, 1); x += rnd() < 0.5 ? 1 : 0; y += 1; }
            }
          }
        }
      }
      // 上端：草原・荒れ地は森のふち、石畳は遺跡の壁
      if (ground === 'stone') {
        g.fillStyle = '#2a2a34';
        g.fillRect(0, 0, FW, TOP);
        g.fillStyle = '#4a4a58';
        for (let x = 0; x < FW; x += 8) {
          g.fillRect(x, 0, 7, 3);
          g.fillRect(x + 4, 4, 7, 3);
        }
      } else {
        g.fillStyle = '#123a1a';
        g.fillRect(0, 0, FW, TOP);
        for (let x = -4; x < FW; x += 6) {
          g.fillStyle = rnd() < 0.5 ? '#1e5a28' : '#2a6e30';
          g.beginPath(); g.arc(x + 3, TOP - 1, 4 + rnd() * 2, Math.PI, 0); g.fill();
        }
      }
      this.bg = bg;
    }

    // ---------------- 入力 ----------------
    bindInput() {
      this.onKeyDown = (e) => {
        const k = e.key;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(k)) e.preventDefault();
        this.keys[k.toLowerCase()] = true;
        if (k === ' ' || k === 'p' || k === 'P') this.togglePause();
        if (k === 'Escape') this.cancelTargeting();
      };
      this.onKeyUp = (e) => { this.keys[e.key.toLowerCase()] = false; };
      this.onBlur = () => { this.keys = {}; };
      this.onMove = (e) => {
        const p = this.toField(e);
        this.mouse = { x: p.x, y: p.y, inside: true };
      };
      this.onLeave = () => { this.mouse.inside = false; };
      this.onClick = (e) => {
        const p = this.toField(e);
        this.mouse = { x: p.x, y: p.y, inside: true };
        this.handleFieldClick(p.x, p.y);
      };
      this.onContext = (e) => { e.preventDefault(); this.cancelTargeting(); };
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onBlur);
      this.canvas.addEventListener('pointermove', this.onMove);
      this.canvas.addEventListener('pointerleave', this.onLeave);
      this.canvas.addEventListener('click', this.onClick);
      this.canvas.addEventListener('contextmenu', this.onContext);
    }

    destroy() {
      this.destroyed = true;
      if (MB.Audio) MB.Audio.stopMusic();
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
      window.removeEventListener('blur', this.onBlur);
      this.canvas.removeEventListener('pointermove', this.onMove);
      this.canvas.removeEventListener('pointerleave', this.onLeave);
      this.canvas.removeEventListener('click', this.onClick);
      this.canvas.removeEventListener('contextmenu', this.onContext);
    }

    toField(e) {
      const r = this.canvas.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * FW;
      const py = ((e.clientY - r.top) / r.height) * FH;
      return { x: px / CELL, y: (py - TOP) / CELL };
    }

    // ---------------- 時間管理 ----------------
    start() {
      this.last = performance.now();
      const loop = (t) => {
        if (this.destroyed) return;
        const dt = Math.min(0.05, (t - this.last) / 1000);
        this.last = t;
        this.update(dt);
        this.render();
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      this.run();
    }

    frame() { return new Promise((r) => this.frameWaiters.push(r)); }

    async wait(ms) {
      let t = 0;
      while (t < ms / 1000) t += await this.frame();
    }

    async tween(sec, fn) {
      let t = 0;
      while (t < sec) {
        t += await this.frame();
        fn(Math.min(1, t / sec));
      }
    }

    update(rawDt) {
      const dt = rawDt * this.speed;
      this.time += rawDt;
      this.effects.forEach((e) => (e.t += dt));
      this.effects = this.effects.filter((e) => e.t < e.dur);
      this.popups.forEach((p) => (p.t += rawDt));
      this.popups = this.popups.filter((p) => p.t < p.dur);
      if (this.quake > 0) this.quake -= rawDt;
      if (this.flashScreen > 0) this.flashScreen -= rawDt;
      this.captions.forEach((c) => (c.t += rawDt));
      this.scoreFx.forEach((f) => (f.t += rawDt));
      this.scoreFx = this.scoreFx.filter((f) => f.t < 1.2);
      this.captions = this.captions.filter((c) => c.t < c.dur);
      if (this.cutin) { this.cutin.t += rawDt; if (this.cutin.t > this.cutin.dur) this.cutin = null; }
      if (this.banner) { this.banner.t += rawDt; if (this.banner.t > this.banner.dur) this.banner = null; }
      this.units.forEach((u) => {
        if (u.flash > 0) u.flash -= rawDt;
        if (u.shake > 0) u.shake -= rawDt;
        if (u.barT > 0) u.barT -= rawDt;
        if (u.ghostWait > 0) u.ghostWait -= rawDt;
        else if (u.ghostHp > u.hp) u.ghostHp = Math.max(u.hp, u.ghostHp - u.maxHp * 0.7 * rawDt);
        if (u.ghostHp < u.hp) u.ghostHp = u.hp;
        if (!u.alive && u.side !== 'ally' && u.fade > 0) u.fade -= rawDt * 1.5;
      });
      if (!this.paused) {
        const w = this.frameWaiters;
        this.frameWaiters = [];
        w.forEach((r) => r(dt));
      }
      this.ui.update(this);
    }

    // ---------------- 進行 ----------------
    async run() {
      const A = MB.Audio;
      for (let i = 0; i < MB.STAGES.length; i++) {
        if (i > 0) this.setupStage(i);
        if (A) { A.init(); A.se('start'); A.playMusic(MB.STAGES[i].boss ? 'boss' : 'battle'); }
        const won = await this.runStage();
        if (!won) { if (A) A.jingle('defeat'); this.ui.showResult('lose', this); return; }
        if (i < MB.STAGES.length - 1) { if (A) A.jingle('clear'); await this.ui.showStageClear(this); }
      }
      if (A) A.jingle('champion');
      this.ui.showResult('champion', this);
    }

    async runStage() {
      const st = MB.STAGES[this.stage];
      this.banner = { text: st.title, sub: st.boss ? 'ボス出現！' : 'はじめ！', t: 0, dur: 1.6 };
      await this.wait(1400);
      while (!this.over) {
        this.round++;
        if (this.round > 1) {
          for (const [k, v] of this.poison) {
            if (v.ttl === Infinity) continue;
            v.ttl--;
            if (v.ttl <= 0) this.poison.delete(k);
          }
        }
        this.units.forEach((u) => {
          if (!u.alive || u.isObj) return;
          // ボスは追い詰められると行動力が増える
          u.ap = u.maxAp + (u.isBoss && u.hpRate < 0.5 ? 8 : 0);
        });
        // 行動順：次のターンの順番は前もって決めておく（画面上部で先まで見せるため）
        if (!this.nextOrder) this.nextOrder = this.makeOrder();
        const order = this.nextOrder.filter((u) => u.alive && !u.isObj);
        // 途中で召喚された者などは、素早さ順で後ろに足す
        this.units.filter((u) => u.alive && !u.isObj && !order.includes(u))
          .sort((a, b) => b.spd - a.spd).forEach((u) => order.push(u));
        this.order = order;
        this.nextOrder = this.makeOrder();
        for (let oi = 0; oi < order.length; oi++) {
          const u = order[oi];
          this.turnIdx = oi;
          if (this.over) break;
          if (!u.alive) continue;
          this.current = u;
          // 鱗盾の効果は、かけた本人の次の番まで
          this.units.forEach((m) => { if (m.guardedBy === u) m.guardedBy = null; });
          // 石化中は動けない。番が来るたびに1つ減り、0になると解ける
          if (u.stone > 0) {
            u.stone--;
            this.caption(u, u.stone > 0 ? `${u.name}は石になっている…` : `${u.name}の石化が解けた！`, u.side, 1.4);
            await this.wait(700);
            this.current = null;
            continue;
          }
          if (u.isHero) await this.playerTurn(u);
          else await MB.AI.takeTurn(this, u);
          this.current = null;
          this.cancelTargeting();
          await this.wait(120);
        }
      }
      this.current = null;
      this.player = null;
      await new Promise((r) => setTimeout(r, 900));
      return this.winner === 'ally';
    }

    // 素早さ＋少しのランダムで行動順を決める
    makeOrder() {
      return this.units
        .filter((u) => u.alive && !u.isObj)
        .map((u) => ({ u, k: u.spd + rand(0, 6) }))
        .sort((a, b) => b.k - a.k)
        .map((o) => o.u);
    }

    checkEnd() {
      if (this.over) return true;
      const a = this.party.some((u) => u.alive);
      const e = this.units.some((u) => u.side === 'enemy' && u.alive);
      if (!a || !e) {
        this.over = true;
        this.winner = a ? 'ally' : 'enemy';
        this.paused = false;
        this.targeting = null;
        this.ui.closeMenu();
      }
      return this.over;
    }

    // ---------------- 主人公ターン ----------------
    async playerTurn(u) {
      this.player = { u, moveTarget: null, ended: false, pending: null, busy: false };
      while (!this.player.ended && u.alive && !this.over) {
        await this.frame();
        const P = this.player;
        if (P.pending) {
          const f = P.pending; P.pending = null;
          P.busy = true; P.moveTarget = null;
          await f();
          P.busy = false;
          continue;
        }
        if (this.targeting || this.ui.menuOpen) continue;
        let dx = 0, dy = 0;
        const k = this.keys;
        if (k.arrowleft || k.a) dx -= 1;
        if (k.arrowright || k.d) dx += 1;
        if (k.arrowup || k.w) dy -= 1;
        if (k.arrowdown || k.s) dy += 1;
        if (dx || dy) {
          P.moveTarget = null;
          P.busy = true;
          const r = await this.tryStep(u, dx, dy, true);
          P.busy = false;
          if (r === 'noap') { this.caption(u, '行動力が足りない', 'warn', 1); this.keys = {}; }
        } else if (P.moveTarget) {
          P.busy = true;
          const r = await this.stepAlong(u, P.moveTarget.hx, P.moveTarget.hy, true);
          P.busy = false;
          if (r !== 'moved') P.moveTarget = null;
          if (r === 'noap') this.caption(u, '行動力が足りない', 'warn', 1);
        }
        if (u.ap < 1) {
          await this.wait(250);
          P.ended = true;
        }
      }
      this.player = null;
    }

    endPlayerTurn() {
      if (this.player && !this.player.busy) {
        this.player.ended = true;
        this.cancelTargeting();
      }
    }

    // ---------------- 移動 ----------------
    inBounds(hx, hy, s = 2) { return hx >= 0 && hy >= 0 && hx <= HN - s && hy <= HN - s; }

    // その位置に置いたとき重なる駒（相手 > 障害物 > 仲間 の順に優先）
    occupantAt(hx, hy, self, s) {
      s = s || (self ? self.s : 2);
      let hit = null, rank = 0;
      for (const o of this.units) {
        if (o === self || !o.alive) continue;
        if (hx < o.hx + o.s && o.hx < hx + s && hy < o.hy + o.s && o.hy < hy + s) {
          const r = !self ? 1 : o.isObj ? 2 : o.side !== self.side ? 3 : 1;
          if (r > rank) { rank = r; hit = o; }
        }
      }
      return hit;
    }

    isFree(hx, hy, self, s) {
      s = s || (self ? self.s : 2);
      return this.inBounds(hx, hy, s) && !this.occupantAt(hx, hy, self, s);
    }

    // 半歩動かす（行動力1）。敵・障害物に触れたら攻撃
    // 戻り値: moved / attacked / contact / blocked / noap
    async tryStep(u, dx, dy, attack) {
      const nx = u.hx + dx, ny = u.hy + dy;
      if (dx) u.face = dx > 0 ? 1 : -1;
      if (!this.inBounds(nx, ny, u.s)) return 'blocked';
      const o = this.occupantAt(nx, ny, u);
      if (o) {
        if (!o.isObj && o.side === u.side) return 'blocked';
        if (!attack) return 'contact';
        // 行動力が足りなければ、残りの分だけ弱い攻撃になる
        if (u.ap < 1) return 'noap';
        await this.attack(u, o);
        return 'attacked';
      }
      if (u.ap < 1) return 'noap';
      u.ap -= 1;
      await this.slide(u, nx, ny, C.STEP_TIME);
      await this.poisonStep(u);
      if (!u.alive) return 'abort';
      return 'moved';
    }

    async slide(u, nx, ny, sec) {
      const fx = u.rx, fy = u.ry;
      u.hx = nx; u.hy = ny;
      u.steps++;
      await this.tween(sec, (p) => { u.rx = fx + (nx - fx) * p; u.ry = fy + (ny - fy) * p; });
      u.rx = nx; u.ry = ny;
    }

    // 半歩グリッド上の最短経路（8方向・BFS）
    //  仲間の駒は通れない。attack のときは敵の駒にぶつかる所までを経路に含める。
    //  viaObj のときは障害物にぶつかる所も経路に含める（障害物を壊して進む）
    //  目標に届かなければ、いちばん近づける所までの経路を返す
    findPath(u, thx, thy, attack, viaObj, avoidPoison) {
      const key = (x, y) => y * 64 + x;
      const metric = (x, y) => Math.max(Math.abs(thx - x), Math.abs(thy - y)) + Math.hypot(thx - x, thy - y) * 0.001;
      const prev = new Map([[key(u.hx, u.hy), null]]);
      const q = [[u.hx, u.hy]];
      let best = [u.hx, u.hy], bestM = metric(u.hx, u.hy);
      for (let i = 0; i < q.length; i++) {
        const [x, y] = q[i];
        if (x === thx && y === thy) break;
        for (const [dx, dy] of DIRS) {
          const nx = x + dx, ny = y + dy;
          const k = key(nx, ny);
          if (!this.inBounds(nx, ny, u.s) || prev.has(k)) continue;
          const o = this.occupantAt(nx, ny, u);
          if (o) {
            if (!attack) continue;
            if (o.isObj ? !viaObj : o.side === u.side) continue;
          }
          if (avoidPoison && !o && this.poisonAt(nx, ny, u.s)) continue;
          prev.set(k, [x, y]);
          const m = metric(nx, ny);
          if (m < bestM - 1e-9) { bestM = m; best = [nx, ny]; }
          if (!o) q.push([nx, ny]);   // ぶつかる所は行き止まり
        }
      }
      const path = [];
      let cur = best;
      while (cur && !(cur[0] === u.hx && cur[1] === u.hy)) {
        path.unshift(cur);
        cur = prev.get(key(cur[0], cur[1]));
      }
      return { path, m: bestM };
    }

    // 経路にそって1歩進む。障害物にふさがれていれば壊しにいく
    // bump: AI はまっすぐ進む先に障害物があると、回り道せずに攻撃することがある
    async stepAlong(u, thx, thy, attack, bump) {
      if (u.hx === thx && u.hy === thy) return 'arrived';
      if (attack && bump && u.ap >= C.ATTACK_AP) {
        const dx = Math.sign(thx - u.hx), dy = Math.sign(thy - u.hy);
        const o = this.occupantAt(u.hx + dx, u.hy + dy, u);
        if (o && o.isObj && Math.random() < (u.side === 'enemy' ? 0.65 : 0.5)) {
          await this.attack(u, o);
          return 'attacked';
        }
      }
      let p = this.findPath(u, thx, thy, attack, false);
      // 毒マスを避けても同じくらい近づけるなら、避ける道を選ぶ
      if (this.poison.size) {
        const safe = this.findPath(u, thx, thy, attack, false, true);
        if (safe.m <= p.m + 0.01 && (safe.path.length || !p.path.length)) p = safe;
      }
      if (attack) {
        const p2 = this.findPath(u, thx, thy, true, true);
        // 障害物にぶつかる道の方が目標に近づけるなら、そちら（障害物を壊して進む）
        if (p2.path.length && p2.m < p.m - 0.5) p = p2;
      }
      if (!p.path.length) return 'blocked';
      const [nx, ny] = p.path[0];
      const r = await this.tryStep(u, nx - u.hx, ny - u.hy, attack);
      if (r === 'contact' || r === 'blocked') return p.path.length === 1 ? r : 'blocked';
      return r;
    }

    // 目標（マス座標の中心）まで移動（AI用）
    // opts.attack=false で攻撃しない / opts.budget で使う行動力の上限 / opts.stopAt で手前（マス）で止まる
    async moveTo(u, x, y, opts = {}) {
      const thx = clamp(Math.round(x * 2 - u.s / 2), 0, HN - u.s);
      const thy = clamp(Math.round(y * 2 - u.s / 2), 0, HN - u.s);
      const attack = opts.attack !== false;
      const startAp = u.ap;
      let lastDist = Infinity, stall = 0;
      while (true) {
        if (!u.alive || this.over) return 'abort';
        if (u.hx === thx && u.hy === thy) return 'arrived';
        const d = Math.hypot(thx - u.hx, thy - u.hy);
        if (opts.stopAt != null && d / 2 <= opts.stopAt) return 'arrived';
        if (u.ap < 1) return 'noap';
        if (opts.budget != null && startAp - u.ap >= opts.budget) return 'budget';
        const r = await this.stepAlong(u, thx, thy, attack, true);
        if (r !== 'moved') return r;
        if (d >= lastDist - 1e-9) { if (++stall > 3) return 'blocked'; } else stall = 0;
        lastDist = Math.min(lastDist, d);
      }
    }

    // 行動力 maxSteps 以内で行ける位置（BFS）。弓の位置取りに使う
    reachable(u, maxSteps) {
      const key = (x, y) => y * 64 + x;
      const out = new Map([[key(u.hx, u.hy), { hx: u.hx, hy: u.hy, d: 0 }]]);
      const q = [[u.hx, u.hy, 0]];
      for (let i = 0; i < q.length; i++) {
        const [x, y, d] = q[i];
        if (d >= maxSteps) continue;
        for (const [dx, dy] of DIRS) {
          const nx = x + dx, ny = y + dy, k = key(nx, ny);
          if (out.has(k) || !this.isFree(nx, ny, u)) continue;
          out.set(k, { hx: nx, hy: ny, d: d + 1 });
          q.push([nx, ny, d + 1]);
        }
      }
      return [...out.values()];
    }

    // ---------------- 攻撃・ダメージ ----------------
    calcPhysical(a, t, power = 1) {
      let base = a.str - t.def * 0.5;
      base = Math.max(base, a.str * 0.2);
      return Math.max(1, Math.round(base * power * rand(0.875, 1.125)));
    }

    calcMagic(a, t, power) {
      const base = (a.str + 14) - t.def * 0.25;
      return Math.max(1, Math.round(base * power * rand(0.9, 1.1)));
    }

    // ---------------- 行動テキストとログ ----------------
    // キャラの頭上に出すテキスト
    caption(u, text, tone, sec = 1.5) {
      this.captions = this.captions.filter((c) => c.u !== u);
      this.captions.push({ u, text, tone: tone || u.side, t: 0, dur: sec });
    }

    // 行動の開始：頭上にテキスト＋ログに1行（ダメージはあとから足される）
    announce(u, text, logText) {
      if (text) this.caption(u, text, u.side);
      this.logEntry = { text: logText || text, side: u.side, dmg: [], heal: [], miss: 0 };
      this.log.push(this.logEntry);
      if (this.log.length > 40) this.log.shift();
      this.logVer++;
    }

    logDamage(kind, v) {
      if (!this.logEntry) return;
      if (kind === 'miss') this.logEntry.miss++;
      else this.logEntry[kind].push(v);
      this.logVer++;
    }

    // 通常攻撃のときにときどき出る掛け声（味方だけ）
    attackShout(u) {
      const q = u.side === 'ally' && u.quotes && u.quotes.attack;
      if (!q || !q.length || Math.random() >= MB.ATTACK_QUOTE_CHANCE) return null;
      return `${u.name}「${q[Math.floor(Math.random() * q.length)]}」`;
    }

    // 呪文のときにときどき出るセリフ（味方だけ）
    quoteFor(u, mood) {
      const q = u.quotes && u.quotes[mood];
      if (!q || !q.length || Math.random() >= C.QUOTE_CHANCE) return null;
      return q[Math.floor(Math.random() * q.length)];
    }

    // 体当たり攻撃。頭上に「AがBに〜した」
    // ・行動力が足りない時は、残りの分だけ弱い攻撃
    // ・味方はときどき会心の一撃（カットイン）
    // ・heavy を持つ敵はときどき「強打」などになり、相手を吹き飛ばす
    async attack(a, t) {
      const cost = Math.min(a.ap, C.ATTACK_AP);
      const partial = cost / C.ATTACK_AP;
      a.ap = Math.max(0, a.ap - cost);
      const sx = Math.sign(t.x - a.x), sy = Math.sign(t.y - a.y);
      if (sx) a.face = sx;
      let heavy = null;
      if (!t.isObj && partial >= 1) {
        for (const h of a.heavy) { if (Math.random() < h.chance) { heavy = h; break; } }
      }
      const crit = !heavy && partial >= 1 && Math.random() < a.crit;
      // 表示は「攻撃者「技名」」に統一。通常攻撃は何も出さない（味方はときどき掛け声）
      const base = `${a.name}が${t.name}に${a.verb}`;
      if (heavy) {
        this.announce(a, `${a.name}「${heavy.name}」`);
        a.flash = 0.25;
        await this.wait(300);  // ため
      } else if (crit) {
        await this.critCutin(a, 'attack');
        this.announce(a, null, `${base}（会心）`);
      } else {
        this.announce(a, this.attackShout(a), base);
      }
      const lunge = heavy || crit ? 7 : 4;
      const l = Math.hypot(sx, sy) || 1;
      await this.tween(0.07, (p) => { a.ox = (sx / l) * lunge * p; a.oy = (sy / l) * lunge * p; });
      const missRate = t.isObj || crit ? 0 : clamp(0.05 + (t.spd - a.spd) * 0.008, 0.02, 0.22);
      this.addEffect('slash', t.px, t.py, { dur: 0.3, ang: Math.atan2(sy, sx), big: !!heavy || crit });
      let hit = false, dmg = 0;
      if (Math.random() < missRate) {
        this.popup(t, 'MISS', '#c8d8ff', false, true);
        this.logDamage('miss');
        sfx('miss');
      } else {
        hit = true;
        sfx(heavy ? 'heavy' : 'hit');
        dmg = this.calcPhysical(a, t, (heavy ? heavy.power : 1) * (crit ? 1.8 : 1) * Math.max(0.25, partial));
        this.damage(t, dmg, { big: crit || !!heavy, src: a });
      }
      await this.tween(0.09, (p) => { a.ox = (sx / l) * lunge * (1 - p); a.oy = (sy / l) * lunge * (1 - p); });
      a.ox = a.oy = 0;
      if (a.poisonOnHit && hit) this.spreadPoison(t);
      if (heavy && hit && t.alive) await this.knockback(t, sx, sy, heavy.knock === 'wall' ? 99 : heavy.knock, heavy.knock === 'wall' ? dmg : 0);
      // 強打を受けると、ときどき行動順がいちばん後ろへ
      if (heavy && hit && t.alive && !t.isObj && Math.random() < MB.HEAVY_CANCEL) this.cancelTurn(t);
      await this.wait(heavy || crit ? 420 : 260);
    }

    // 行動キャンセル：まだ動いていなければこのターンの最後へ、動いた後なら次のターンの最後へ
    cancelTurn(t) {
      const i = this.order.indexOf(t);
      if (i > this.turnIdx) {
        this.order.splice(i, 1);
        this.order.push(t);
      } else if (this.nextOrder) {
        const j = this.nextOrder.indexOf(t);
        if (j >= 0) this.nextOrder.splice(j, 1);
        this.nextOrder.push(t);
      }
      this.caption(t, '行動キャンセル', 'warn', 1.5);
      sfx('cancel');
    }

    // 会心の一撃のカットイン
    async critCutin(u, mood) {
      sfx('crit');
      const q = u.quotes && u.quotes[mood];
      const line = q && q.length ? q[Math.floor(Math.random() * q.length)] : '';
      this.cutin = { u, line, t: 0, dur: 1.0 };
      await this.wait(900);
    }

    // 吹き飛ばし。impact>0 なら、何かにぶつかって止まった時に追加ダメージ
    async knockback(t, sx, sy, n, impact) {
      let moved = 0;
      for (let i = 0; i < n; i++) {
        const nx = t.hx + sx, ny = t.hy + sy;
        if (!this.isFree(nx, ny, t)) {
          if (impact && moved > 0) {
            this.quake = 0.35;
            this.addEffect('poof', t.px + sx * 6, t.py + sy * 6, { dur: 0.4 });
            await this.wait(80);
            this.damage(t, Math.max(1, Math.round(impact * 0.4)), { big: true });
          }
          break;
        }
        await this.slide(t, nx, ny, 0.045);
        moved++;
      }
      return moved;
    }

    // ダメージ演出：白く光る＋上下に揺れる＋足元にHPゲージ（減った分が残ってから縮む）
    // o.noLog … ログに足さない（咆哮・竜命の代償など）
    damage(t, amount, o = {}) {
      if (!t.alive) return;
      if (t.barT <= 0) t.ghostHp = t.hp;
      // 鱗盾：守られている味方は、敵の攻撃を減らす
      if (t.guardedBy && t.guardedBy.alive && o.src && o.src.side === 'enemy') {
        amount = Math.max(1, Math.round(amount * (1 - MB.SPECIALS.scaleShield.cut)));
        this.addEffect('guard', t.px, t.py, { dur: 0.45 });
        sfx('guardHit');
      }
      // 味方が敵や障害物に与えたダメージはスコアへ（等倍）
      if (o.src && o.src.side === 'ally' && (t.side === 'enemy' || t.isObj)) this.addScore(Math.min(amount, t.hp), t);
      t.hp = Math.max(0, t.hp - amount);
      t.flash = 0.4;
      t.shake = 0.4;
      t.barT = 2.0;
      t.ghostWait = 0.45;
      if (o.big) this.quake = Math.max(this.quake, 0.25);
      if (!o.noLog) this.logDamage('dmg', amount);
      this.popup(t, String(amount), o.poison ? '#d090ff' : o.big ? '#ffe040' : '#ffffff', o.big);
      if (t.hp <= 0) {
        t.alive = false;
        t.ap = 0;
        if (this.party.includes(t)) this.reviveHint(t);
        sfx(this.party.includes(t) ? 'allyDown' : t.isObj ? 'wall' : 'down');
        this.addEffect('poof', t.px, t.py, { dur: 0.6 });
        this.checkEnd();
      }
    }

    heal(t, amount, src) {
      if (!t.alive) return;
      const v = Math.min(t.maxHp - t.hp, Math.round(amount));
      t.hp += v;
      // 味方の回復量はスコアへ（等倍）
      if (src && src.side === 'ally' && t.side === 'ally') this.addScore(v, t);
      t.barT = 1.4;
      this.logDamage('heal', v);
      this.popup(t, String(v), '#7dffa0');
      this.addEffect('sparkle', t.px, t.py, { dur: 0.6, color: '#7dffa0' });
    }

    // 仲間が倒れたら、生き残っている誰かが蘇生手段を教えてくれる
    reviveHint(fallen) {
      const alive = this.party.filter((m) => m.alive && m !== fallen);
      if (!alive.length) return;
      const who = alive[Math.floor(Math.random() * alive.length)];
      let line = null;
      if ((this.items.feather || 0) > 0) {
        const q = who.quotes && who.quotes.revive;
        line = q && q.length ? q[0] : 'いのちのはねで蘇生できる！';
      } else {
        const hero = this.party.find((m) => m.isHero && m.alive);
        if (hero && hero !== who) line = `${hero.name}、竜命を…！`;
      }
      if (!line) return;
      setTimeout(() => { if (who.alive && !this.over) this.caption(who, `${who.name}「${line}」`, 'ally', 2.4); }, 700);
    }

    addScore(n, at) {
      n = Math.round(n);
      if (n <= 0) return;
      this.score += n;
      this.scoreFx.push({ n, t: 0 });
      if (this.scoreFx.length > 6) this.scoreFx.shift();
      void at;
    }

    isPinch() {
      const max = this.party.reduce((a, u) => a + u.maxHp, 0);
      const now = this.party.reduce((a, u) => a + (u.alive ? u.hp : 0), 0);
      return now / max <= C.PINCH;
    }

    // ダメージ数字は量に応じて大きさを変える（小さいダメージは小さく、大きいダメージは大きく）
    popup(u, text, color, big, small) {
      const top = u.py - u.s * HALF / 2 - 14 - (u.isBoss ? 12 : 0);
      const n = Number(text);
      let size = small ? 9 : 12;
      if (!isNaN(n)) size = clamp(Math.round(6 + Math.sqrt(n) * 1.25), 7, 18) + (big ? 2 : 0);
      this.popups.push({ x: u.px, y: top, text, color, big: !!big, small: !!small, size, t: 0, dur: 1.3 });
    }

    addEffect(type, x, y, o = {}) {
      this.effects.push(Object.assign({ type, x, y, t: 0, dur: 0.5 }, o));
    }

    // ---------------- 呪文 ----------------
    opponentsOf(u) { return this.units.filter((o) => o.alive && !o.isObj && o.side !== u.side); }
    matesOf(u) { return this.units.filter((o) => o.alive && !o.isObj && o.side === u.side); }

    spellSide(u, sp) { return sp.target === 'ally' ? u.side : (u.side === 'ally' ? 'enemy' : 'ally'); }

    // from: {x,y}（マス）から角度 ang の直線上にいる相手（障害物も巻き込む）
    lineTargets(from, ang, sp, side, withObj) {
      const cx = Math.cos(ang), cy = Math.sin(ang);
      return this.units.filter((o) => {
        if (!o.alive || !(o.side === side || (withObj && o.isObj))) return false;
        const vx = o.x - from.x, vy = o.y - from.y;
        const t = vx * cx + vy * cy;
        if (t < 0.3 || t > sp.length + 0.5) return false;
        return Math.abs(vx * cy - vy * cx) <= sp.width / 2 + 0.25 + (o.s - 2) * 0.25;
      });
    }

    areaTargets(cx, cy, radius, side) {
      return this.units.filter((o) => o.alive && o.side === side && Math.hypot(o.x - cx, o.y - cy) <= radius + 0.25);
    }

    // target: 単体=Unit / 範囲={x,y}（マス） / 直線={ang} / 全体・召喚・壁=なし
    async cast(u, spellId, target) {
      const sp = MB.SPELLS[spellId];
      if (!sp || u.ap < sp.ap || !u.alive) return false;
      u.ap -= sp.ap;
      const quote = this.quoteFor(u, sp.mood);
      this.announce(u, `${u.name}「${quote || sp.name}」`, `${u.name}「${sp.name}」`);
      this.addEffect('cast', u.px, u.py, { dur: 0.5, color: sp.color });
      sfx('magic');
      await this.wait(500);
      if (sp.type === 'all') {
        // 最強の一撃：ためてから派手に
        sfx('quakeCharge');
        u.shake = 1.0;
        this.addEffect('charge', u.px, u.py, { dur: 1.0, color: sp.color });
        this.quake = 1.0;
        await this.wait(1000);
      }
      const side = this.spellSide(u, sp);
      if (sp.heal) sfx('heal');
      const apply = (t) => {
        if (sp.heal) this.heal(t, sp.full ? t.maxHp : sp.heal * rand(0.9, 1.1) + u.str * 0.3, u);
        else if (sp.physical) this.damage(t, this.calcPhysical(u, t, sp.power), { src: u });
        else this.damage(t, this.calcMagic(u, t, sp.power), { big: t.isObj ? false : sp.type === 'all', src: u });
      };
      if (sp.type === 'single') {
        if (target && target.alive) {
          if (sp.range > 2) {
            this.addEffect('bolt', u.px, u.py, { dur: 0.25, tx: target.px, ty: target.py, color: sp.color });
            await this.wait(220);
          }
          this.addEffect('burst', target.px, target.py, { dur: 0.5, color: sp.color, r: 12 });
          apply(target);
        }
      } else if (sp.type === 'area') {
        const c = sp.range === 0 ? { x: u.x, y: u.y } : target;
        const p = toPx(c.x, c.y);
        this.addEffect('ring', p.x, p.y, { dur: 0.6, color: sp.color, r: sp.radius * CELL });
        await this.wait(200);
        this.areaTargets(c.x, c.y, sp.radius, side).forEach(apply);
      } else if (sp.type === 'line') {
        sfx('laser');
        this.addEffect('beam', u.px, u.py, { dur: 0.7, color: sp.color, ang: target.ang, len: sp.length * CELL, w: sp.width * CELL * 0.8 });
        await this.wait(150);
        this.lineTargets(u, target.ang, sp, side, true).forEach(apply);
      } else if (sp.type === 'all') {
        sfx('quake');
        this.flashScreen = 0.5;
        this.quake = 1.2;
        this.addEffect('shock', u.px, u.py, { dur: 1.0 });
        const ts = this.units.filter((o) => o.alive && !o.isObj && o.side === side);
        for (let i = 0; i < 14; i++) {
          this.addEffect('rockfall', rand(8, FW - 8), rand(TOP + 16, FH - 8), { dur: 0.7, delay: i * 0.03 });
        }
        await this.wait(350);
        ts.forEach((t) => this.addEffect('burst', t.px, t.py, { dur: 0.7, color: sp.color, r: 16 }));
        ts.forEach(apply);
        await this.wait(500);
      } else if (sp.type === 'summon') {
        sfx('summon');
        for (let i = 0; i < (sp.count || 1); i++) this.summon(u, sp.unit);
      } else if (sp.type === 'wall') {
        if (sp.throw) await this.throwRock(u, target && target.alive ? target : u);
        else { sfx('wall'); this.makeWall(target && target.alive ? target : u, u); }
      } else if (sp.type === 'status') {
        // 石化の呪い
        if (target && target.alive) {
          this.addEffect('bolt', u.px, u.py, { dur: 0.3, tx: target.px, ty: target.py, color: sp.color });
          await this.wait(280);
          if (Math.random() < sp.chance && !target.stone) {
            target.stone = sp.turns;
            target.flash = 0.3;
            sfx('wall');
            this.addEffect('poof', target.px, target.py, { dur: 0.6 });
            this.caption(target, `${target.name}は石になった！`, 'warn', 1.6);
          } else {
            this.popup(target, 'MISS', '#c8d8ff', false, true);
            sfx('miss');
          }
        }
      } else if (sp.type === 'dash') {
        await this.rockCrash(u, sp, target);
      } else if (sp.type === 'cleanse') {
        // ドクリーンレイ：両手を左右に広げ、自分の行と上下の行の毒マスを横一列すべて消す
        sfx('clean');
        const cy = clamp(Math.floor(u.y), 0, N - 1);
        this.addEffect('cleanBeam', u.px, u.py, { dur: 0.9, y0: (cy - sp.rows) * CELL + TOP, y1: (cy + sp.rows + 1) * CELL + TOP });
        await this.wait(250);
        for (const key of [...this.poison.keys()]) {
          const [x, y] = key.split(',').map(Number);
          if (Math.abs(y - cy) <= sp.rows) {
            this.poison.delete(key);
            const p = toPx(x + 0.5, y + 0.5);
            this.addEffect('sparkle', p.x, p.y + 4, { dur: 0.7, color: '#e0fff8' });
          }
        }
        // 同じ行にいる仲間の石化も解ける
        this.units.filter((m) => m.alive && m.side === u.side && m.stone > 0 && Math.abs(Math.floor(m.y) - cy) <= sp.rows)
          .forEach((m) => this.cure(m));
      }
      await this.wait(600);
      return true;
    }

    // u のまわりの空いている位置（前方を優先）
    freeSpotNear(u, s = 2) {
      const fwd = u.side === 'ally' ? -1 : 1;
      const cx = u.hx + (u.s - s) / 2, cy = u.hy + (u.s - s) / 2;
      const first = [Math.round(cx), Math.round(cy + fwd * (u.s / 2 + s / 2))];
      if (this.isFree(first[0], first[1], null, s)) return first;
      let best = null, bd = Infinity;
      for (let dy = -6; dy <= 6; dy++) {
        for (let dx = -6; dx <= 6; dx++) {
          const hx = first[0] + dx, hy = first[1] + dy;
          if (!this.isFree(hx, hy, null, s)) continue;
          const d = Math.hypot(dx, dy) + (Math.sign(dy) === -fwd ? 0.5 : 0);
          if (d < bd) { bd = d; best = [hx, hy]; }
        }
      }
      return best;
    }

    summon(u, unitId) {
      const def = MB.SUMMONS[unitId];
      const spot = this.freeSpotNear(u);
      if (!def || !spot) return null;
      const m = this.addUnit(def, u.side);
      const same = this.units.filter((o) => o.id === def.id && o !== m).length;
      if (same > 0 || def.id === 'imp') m.name = def.name + FULLWIDTH(same);
      m.summoner = u;
      m.hx = m.rx = spot[0]; m.hy = m.ry = spot[1];
      m.ap = 0;
      this.addEffect('sparkle', m.px, m.py, { dur: 0.9, color: '#ffffff' });
      this.addEffect('ring', m.px, m.py, { dur: 0.5, color: '#ffffff', r: 10 });
      return m;
    }

    // 状態異常（石化）を治す
    cure(m) {
      if (!m.stone) return;
      m.stone = 0;
      this.addEffect('sparkle', m.px, m.py, { dur: 0.8, color: '#ffffff' });
      this.caption(m, `${m.name}の石化が解けた！`, m.side, 1.4);
    }

    // ロックシャーマンの投石：放物線で石を投げて、着いた所に岩を置く
    async throwRock(u, anchor) {
      const spot = this.freeSpotNear(anchor);
      if (!spot) return null;
      const tx = (spot[0] + 1) * HALF, ty = (spot[1] + 1) * HALF + TOP;
      this.addEffect('rockThrow', u.px, u.py, { dur: 0.35, tx, ty });
      sfx('miss');
      await this.wait(330);
      if (!this.isFree(spot[0], spot[1], null, 2)) return null;
      sfx('wall');
      const o = this.spawnObj('rock', spot[0], spot[1]);
      o.maker = u;
      this.addEffect('poof', o.px, o.py, { dur: 0.4 });
      return o;
    }

    // ロッククラッシャー：dir の方向へ端まですっ飛ぶ。通り道の敵・障害物（2倍）・毒マスを砕く
    crashPath(u, dir) {
      const [dx, dy] = dir;
      const path = [];
      let x = u.hx, y = u.hy;
      while (this.inBounds(x + dx, y + dy, u.s)) { x += dx; y += dy; path.push([x, y]); }
      const hits = new Set(), cells = new Set();
      for (const [px, py] of path) {
        for (const o of this.units) {
          if (o === u || !o.alive || (!o.isObj && o.side === u.side)) continue;
          if (px < o.hx + o.s && o.hx < px + u.s && py < o.hy + o.s && o.hy < py + u.s) hits.add(o);
        }
        const cx = Math.floor((px + u.s / 2) / 2), cy = Math.floor((py + u.s / 2) / 2);
        if (this.poison.has(cx + ',' + cy)) cells.add(cx + ',' + cy);
      }
      return { path, hits: [...hits], cells: [...cells] };
    }

    async rockCrash(u, sp, target) {
      const dir = target && target.dir ? target.dir : [0, u.side === 'ally' ? -1 : 1];
      const plan = this.crashPath(u, dir);
      if (!plan.path.length) return;
      sfx('laser');
      // 着地点：端から戻って、空いている所
      let land = [u.hx, u.hy];
      for (let i = plan.path.length - 1; i >= 0; i--) {
        const [x, y] = plan.path[i];
        if (this.units.every((o) => o === u || !o.alive || !(x < o.hx + o.s && o.hx < x + u.s && y < o.hy + o.s && o.hy < y + u.s))) { land = [x, y]; break; }
      }
      const [ex, ey] = plan.path[plan.path.length - 1];
      const fx = u.px, fy = u.py;
      this.addEffect('crashTrail', fx, fy, { dur: 0.8, tx: (ex + u.s / 2) * HALF, ty: (ey + u.s / 2) * HALF + TOP, w: CELL * 0.9, color: sp.color });
      // 一気にすっ飛ぶ
      const sx = u.rx, sy = u.ry;
      u.hx = land[0]; u.hy = land[1];
      await this.tween(0.25, (p) => { u.rx = sx + (land[0] - sx) * p; u.ry = sy + (land[1] - sy) * p; });
      u.rx = u.hx; u.ry = u.hy;
      this.quake = 0.4;
      for (const t of plan.hits) {
        if (!t.alive) continue;
        this.addEffect('burst', t.px, t.py, { dur: 0.4, color: sp.color, r: 12 });
        this.damage(t, this.calcPhysical(u, t, t.isObj ? sp.objPower : sp.power), { big: t.isObj, src: u });
      }
      for (const key of plan.cells) {
        this.poison.delete(key);
        const [x, y] = key.split(',').map(Number);
        const p = toPx(x + 0.5, y + 0.5);
        this.addEffect('poof', p.x, p.y + 4, { dur: 0.4 });
      }
      if (plan.hits.length) sfx('heavy');
      await this.wait(300);
    }

    // 目の前に岩（シールド）を作る。ふさがっていたら近くの空きマス
    makeWall(u, maker) {
      const spot = this.freeSpotNear(u);
      if (!spot) { this.popup(u, '失敗', '#c8d8ff', false, true); return null; }
      const o = this.spawnObj('rock', spot[0], spot[1]);
      o.maker = maker || u;
      this.addEffect('ring', o.px, o.py, { dur: 0.5, color: '#e0e0f0', r: 10 });
      return o;
    }

    // ---------------- 弓 ----------------
    // pos から t へ、8方向の直線上で、間に何もなく、射程内なら true
    canShoot(pos, t, shooter) {
      const s = pos.s || 2;
      const cx = pos.hx + s / 2, cy = pos.hy + s / 2;
      const tx = t.hx + t.s / 2, ty = t.hy + t.s / 2;
      let dx = tx - cx, dy = ty - cy;
      // ボスのような大きい相手は中心から半歩ずれても直線上とみなす
      const slack = (t.s - 2) / 2;
      if (Math.abs(dx) <= slack) dx = 0;
      if (Math.abs(dy) <= slack) dy = 0;
      if (!(dx === 0 || dy === 0 || Math.abs(Math.abs(dx) - Math.abs(dy)) <= slack)) return false;
      if (!dx && !dy) return false;
      if (Math.max(Math.abs(dx), Math.abs(dy)) / 2 > MB.BOW.range) return false;
      const sx = Math.sign(dx), sy = Math.sign(dy);
      for (let k = 1; k < 40; k++) {
        const px = cx + sx * k, py = cy + sy * k;
        const o = this.units.find((u) => u.alive && u !== shooter && u !== t &&
          px > u.hx && px < u.hx + u.s && py > u.hy && py < u.hy + u.s);
        if (px > t.hx - 0.01 && px < t.hx + t.s + 0.01 && py > t.hy - 0.01 && py < t.hy + t.s + 0.01) return !o;
        if (o) return false;
        if (px < 0 || py < 0 || px > HN || py > HN) return false;
      }
      return false;
    }

    async shoot(u, t) {
      const bow = u.bow;
      if (!bow || u.ap < bow.ap) return false;
      u.ap -= bow.ap;
      if (t.x !== u.x) u.face = t.x > u.x ? 1 : -1;
      const fire = async (text) => {
        const crit = Math.random() < u.crit;
        if (crit) await this.critCutin(u, 'attack');
        this.announce(u, crit ? null : this.attackShout(u), crit ? `${text}（会心）` : text);
        this.addEffect('aim', u.px, u.py, { dur: 0.3, ang: Math.atan2(t.py - u.py, t.px - u.px), len: Math.hypot(t.px - u.px, t.py - u.py), color: '#fff0a0' });
        await this.wait(250);
        this.addEffect('arrow', u.px, u.py, { dur: 0.22, tx: t.px, ty: t.py });
        sfx('bow');
        await this.wait(200);
        if (!t.alive) return;
        if (!crit && Math.random() < clamp(0.04 + (t.spd - u.spd) * 0.006, 0.02, 0.18)) {
          this.popup(t, 'MISS', '#c8d8ff', false, true);
          this.logDamage('miss');
        } else {
          this.damage(t, this.calcPhysical(u, t, bow.power * (crit ? 1.8 : 1)), { big: crit, src: u });
        }
        await this.wait(350);
      };
      await fire(`${u.name}が${t.name}に矢を放った`);
      if (t.alive && !this.over && Math.random() < bow.double) {
        await fire(`${u.name}は続けて矢を放った`);
      }
      return true;
    }

    // ---------------- 特別コマンド ----------------
    // 駒をまとめて押し下げる（dir=-1 で上へ、+1 で下へ）
    async pushUnits(list, dir, n) {
      for (let k = 0; k < n; k++) {
        const moves = [];
        list.slice().sort((a, b) => (a.hy - b.hy) * dir * -1).forEach((f) => {
          if (!f.alive) return;
          if (this.isFree(f.hx, f.hy + dir, f)) { f.hy += dir; moves.push(f); }
        });
        if (!moves.length) break;
        moves.forEach((f) => { f.steps++; });
        await this.tween(0.05, (p) => moves.forEach((f) => { f.ry = f.hy - dir * (1 - p); }));
        moves.forEach((f) => { f.ry = f.hy; });
      }
    }

    // 捨て身の代償：残りの行動力とHP30%。ただしHPは1で止まる
    async payPrice(u, rate) {
      await this.wait(300);
      u.ap = 0;
      const cost = Math.max(0, Math.min(u.hp - 1, Math.round(u.maxHp * rate)));
      this.damage(u, cost, { big: true, noLog: true });
      await this.wait(700);
    }

    async special(u, id) {
      this.addScore(MB.SCORE.special, u);
      if (id === 'roar') return this.roar(u);
      if (id === 'dragonLife') return this.dragonLife(u);
      if (id === 'scaleShield') return this.scaleShield(u);
    }

    // 仲間からのお礼（何人かがずらして話す）
    thank(list, mood, max = 2) {
      const who = list.filter((m) => m.alive && m.quotes && m.quotes[mood] && m.quotes[mood].length)
        .sort(() => Math.random() - 0.5).slice(0, max);
      who.forEach((m, i) => {
        const q = m.quotes[mood];
        setTimeout(() => {
          if (m.alive && !this.over) this.caption(m, `${m.name}「${q[Math.floor(Math.random() * q.length)]}」`, 'ally', 2.2);
        }, 500 + i * 700);
      });
    }

    // 鱗盾の範囲：左右と後ろ（味方なら下側）range マス以内。前は守れない
    inGuardArea(u, m) {
      const r = MB.SPECIALS.scaleShield.range;
      const back = u.side === 'ally' ? m.y - u.y : u.y - m.y;
      return Math.abs(m.x - u.x) <= r + 0.01 && back >= -0.01 && back <= r + 0.01;
    }

    // 鱗盾：行動力をすべて使い、まわりの仲間（自分も）を次の自分の番まで守る
    async scaleShield(u) {
      const sp = MB.SPECIALS.scaleShield;
      if (u.ap < 1) return;
      sfx('guard');
      this.announce(u, `${u.name}「${sp.name}」`);
      u.ap = 0;
      this.addEffect('guardArea', u.x, u.y, { dur: 1.0, r: sp.range });
      await this.wait(300);
      const mates = this.units.filter((m) => m.alive && !m.isObj && m.side === u.side && this.inGuardArea(u, m));
      mates.forEach((m) => {
        m.guardedBy = u;
        this.addEffect('guard', m.px, m.py, { dur: 0.7 });
      });
      this.thank(mates.filter((m) => m !== u), 'guard', 1);
      await this.wait(700);
    }

    // 倒れた味方を復活させる
    revive(t, rate) {
      t.alive = true;
      t.hp = Math.max(1, Math.round(t.maxHp * rate));
      t.ghostHp = t.hp;
      t.ap = 0;
      t.fade = 1;
      if (!this.isFree(t.hx, t.hy, t)) {
        const spot = this.freeSpotNear(t);
        if (spot) { t.hx = t.rx = spot[0]; t.hy = t.ry = spot[1]; }
      }
      this.addEffect('sparkle', t.px, t.py, { dur: 0.8, color: '#fff7a0' });
      this.popup(t, 'ふっかつ', '#fff7a0', false, true);
    }

    // 咆哮：敵全体を後方（上）へ吹き飛ばす
    async roar(u) {
      const sp = MB.SPECIALS.roar;
      const quote = this.quoteFor(u, 'special');
      this.announce(u, `${u.name}「${quote || sp.name}」`, `${u.name}「${sp.name}」`);
      u.flash = 0.3;
      await this.wait(350);
      this.quake = 0.8;
      this.addEffect('shock', u.px, u.py, { dur: 0.8 });
      await this.pushUnits(this.units.filter((o) => o.alive && !o.isObj && o.side !== u.side), -1, sp.push);
      await this.payPrice(u, sp.hpCost);
    }

    // 竜命：自分以外の仲間のHPを全回復する
    async dragonLife(u) {
      const sp = MB.SPECIALS.dragonLife;
      const quote = this.quoteFor(u, 'special');
      this.announce(u, `${u.name}「${quote || sp.name}」`, `${u.name}「${sp.name}」`);
      u.flash = 0.4;
      sfx('dragon');
      this.addEffect('charge', u.px, u.py, { dur: 0.9, color: '#ffe070' });
      await this.wait(800);
      this.flashScreen = 0.35;
      // 倒れた仲間も復活させる
      this.party.filter((m) => !m.alive && m !== u).forEach((m) => {
        this.addEffect('pillar', m.px, m.py, { dur: 1.0 });
        this.revive(m, 1);
      });
      const mates = this.units.filter((o) => o.alive && !o.isObj && o.side === u.side && o !== u);
      mates.forEach((m) => {
        this.addEffect('pillar', m.px, m.py, { dur: 1.0 });
        this.heal(m, m.maxHp);
      });
      this.thank(mates, 'thanks', 2);
      await this.wait(600);
      await this.payPrice(u, sp.hpCost);
    }

    // ボスの雄叫び：味方全体を後方（下）へ吹き飛ばす（代償なし・1回限り）
    async bossRoar(u) {
      this.announce(u, `${u.name}「${MB.BOSS_ROAR.name}」`);
      u.shake = 0.8;
      sfx('roar');
      this.addEffect('charge', u.px, u.py, { dur: 0.8, color: '#ff5050' });
      await this.wait(700);
      this.quake = 1.0;
      this.flashScreen = 0.25;
      this.addEffect('shock', u.px, u.py, { dur: 0.9 });
      await this.pushUnits(this.units.filter((o) => o.alive && !o.isObj && o.side !== u.side), 1, MB.BOSS_ROAR.push);
      await this.wait(500);
    }

    // ---------------- アイテム ----------------
    canUseItem() {
      const u = this.current;
      if (!u || !u.alive || u.side !== 'ally' || this.over) return false;
      return u.ap >= C.ITEM_AP;
    }

    useItem(itemId, target) {
      const it = MB.ITEMS[itemId];
      const u = this.current;
      if (!it || !this.items[itemId] || !this.canUseItem()) return false;
      u.ap = Math.max(0, u.ap - C.ITEM_AP);
      this.items[itemId]--;
      this.addScore(MB.SCORE.item, u);
      this.announce(u, `${u.name}「${it.name}」`);
      sfx(it.revive ? 'revive' : 'item');
      if (it.heal) this.heal(target, it.heal);
      if (it.cure) this.cure(target);
      if (it.revive) this.revive(target, it.revive);
      if (it.damage) {
        const p = toPx(target.x, target.y);
        this.addEffect('bolt', u.px, u.py, { dur: 0.2, tx: p.x, ty: p.y, color: '#ffb040' });
        this.addEffect('ring', p.x, p.y, { dur: 0.6, color: '#ff8030', r: it.radius * CELL });
        this.quake = 0.3;
        this.units.filter((t) => t.alive && (t.side === 'enemy' || t.isObj) && Math.hypot(t.x - target.x, t.y - target.y) <= it.radius + 0.25)
          .forEach((t) => this.damage(t, Math.round(it.damage * rand(0.9, 1.1))));
      }
      return true;
    }

    // ---------------- 対象選択 ----------------
    // kind: enemyUnit / allyUnit / deadAlly / point / direction
    beginTargeting(t) {
      this.targeting = t;
    }

    cancelTargeting() {
      if (!this.targeting) return;
      const cb = this.targeting.onCancel;
      this.targeting = null;
      if (cb) cb();
    }

    // マス座標の点にいる駒（見た目の縦1.5マスも含めて判定）
    unitAt(x, y, pred) {
      let best = null, bd = 99;
      this.units.forEach((u) => {
        if (!pred(u)) return;
        const r = u.s / 4;
        if (Math.abs(x - u.x) > r + 0.05 || y < u.y - r - 0.55 || y > u.y + r + 0.05) return;
        const d = Math.hypot(x - u.x, y - u.y);
        if (d < bd) { bd = d; best = u; }
      });
      return best;
    }

    inRange(t, p) { return t.range == null || Math.hypot(p.x - t.from.x, p.y - t.from.y) <= t.range + 0.25; }

    resolveTarget(x, y) {
      const t = this.targeting;
      if (t.kind === 'enemyUnit') {
        const u = this.unitAt(x, y, (o) => o.alive && o.side === 'enemy');
        return u && this.inRange(t, u) ? u : null;
      }
      if (t.kind === 'allyUnit') {
        const u = this.unitAt(x, y, (o) => o.alive && o.side === 'ally');
        return u && this.inRange(t, u) ? u : null;
      }
      if (t.kind === 'deadAlly') {
        return this.unitAt(x, y, (o) => !o.alive && this.party.includes(o));
      }
      if (t.kind === 'point') {
        const p = { x: clamp(x, 0, N), y: clamp(y, 0, N) };
        return this.inRange(t, p) ? p : null;
      }
      return null;
    }

    pickTarget(target) {
      const t = this.targeting;
      if (!t || !target) return;
      this.targeting = null;
      t.onPick(target);
    }

    handleFieldClick(x, y) {
      if (this.over) return;
      if (this.targeting) {
        const target = this.resolveTarget(x, y);
        if (target) this.pickTarget(target);
        else if (this.current) this.caption(this.current, 'そこには届かない', 'warn', 1);
        return;
      }
      if (this.player && !this.ui.menuOpen) {
        // 敵や障害物をクリックしたらそこへ（ぶつかって攻撃）、なければクリック位置へ
        const hit = this.unitAt(x, y, (o) => o.alive && (o.side === 'enemy' || o.isObj));
        const hx = hit ? clamp(Math.round(hit.x * 2 - 1), 0, HN - 2) : clamp(Math.round(x * 2 - 1), 0, HN - 2);
        const hy = hit ? clamp(Math.round(hit.y * 2 - 1), 0, HN - 2) : clamp(Math.round(y * 2 - 1), 0, HN - 2);
        this.player.moveTarget = { hx, hy };
      }
    }

    togglePause() {
      if (this.over || this.player) return;
      if (this.paused) {
        this.cancelTargeting();
        this.ui.closeMenu();
        this.paused = false;
      } else {
        this.paused = true;
      }
    }

    // ---------------- 描画 ----------------
    render() {
      const g = this.ctx;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.imageSmoothingEnabled = false;
      g.fillStyle = '#000';
      g.fillRect(0, 0, this.canvas.width, this.canvas.height);
      const qx = this.quake > 0 ? Math.round(rand(-2, 2)) * S : 0;
      const qy = this.quake > 0 ? Math.round(rand(-2, 2)) * S : 0;
      g.drawImage(this.bg, qx, qy);
      g.setTransform(S, 0, 0, S, qx, qy);

      this.renderPoison(g);

      // 主人公の移動できる範囲（半歩8方向なので四角）
      if (this.player && !this.targeting) {
        const u = this.player.u;
        const r = Math.floor(u.ap);
        if (r > 0) {
          const x0 = Math.max(0, u.hx - r) * HALF, y0 = Math.max(0, u.hy - r) * HALF + TOP;
          const x1 = (Math.min(HN - 2, u.hx + r) + 2) * HALF, y1 = (Math.min(HN - 2, u.hy + r) + 2) * HALF + TOP;
          g.fillStyle = 'rgba(120,160,255,0.16)';
          g.fillRect(x0, y0, x1 - x0, y1 - y0);
          g.strokeStyle = 'rgba(220,230,255,0.8)';
          g.lineWidth = 0.5;
          g.strokeRect(x0 + 0.25, y0 + 0.25, x1 - x0 - 0.5, y1 - y0 - 0.5);
        }
        if (this.player.moveTarget) {
          const m = this.player.moveTarget;
          g.strokeStyle = '#ffffff';
          g.lineWidth = 0.75;
          g.strokeRect(m.hx * HALF + 0.5, m.hy * HALF + TOP + 0.5, CELL - 1, CELL - 1);
        }
      }
      this.renderTargeting(g);

      // 駒（足元が下にあるものほど手前）
      const list = this.units.slice().sort((a, b) => (a.ry + a.s) - (b.ry + b.s));
      for (const u of list) this.renderUnit(g, u);
      for (const u of list) this.renderBars(g, u);

      for (const e of this.effects) this.renderEffect(g, e);
      this.renderPopups(g);
      this.renderCaptions(g);
      if (this.flashScreen > 0) {
        g.fillStyle = `rgba(255,250,230,${Math.min(0.8, this.flashScreen * 1.6)})`;
        g.fillRect(-4, -4, FW + 8, FH + 8);
      }
      this.renderCutin(g);
      this.renderBanner(g);
    }

    renderUnit(g, u) {
      if (!u.alive && !this.party.includes(u) && u.fade <= 0) return;
      const spr0 = MB.Sprites.get(u.sprite);
      const w = spr0.width, h = spr0.height;
      const cx = Math.round(u.rx * HALF + (u.s * HALF) / 2 + u.ox);
      const bottom = Math.round((u.ry + u.s) * HALF + TOP + u.oy);
      // 揺れ（ダメージ時は上下にガクガク）
      const shakeY = u.shake > 0 ? Math.round(Math.sin(u.shake * 70) * 2 * Math.min(1, u.shake / 0.2)) : 0;
      const bob = u.alive && (u.rx !== u.hx || u.ry !== u.hy) && u.steps % 2 ? -1 : 0;
      let mode = 'normal';
      if (!u.alive) mode = 'gray';
      else if (u.flash > 0 && Math.floor(u.flash * 25) % 2 === 0) mode = 'flash';
      else if (u.stone > 0) mode = 'stone';
      const spr = MB.Sprites.get(u.sprite, mode);
      g.save();
      if (!u.alive) g.globalAlpha = this.party.includes(u) ? 0.75 : Math.max(0, u.fade);
      if (!u.alive && this.party.includes(u)) {
        // 倒れた味方は横に寝かせる
        g.translate(cx, bottom - 6);
        g.rotate(Math.PI / 2);
        g.drawImage(spr, -h / 2, -w / 2);
      } else {
        g.translate(cx, bottom - h + bob + shakeY);
        if (u.face < 0 && !u.isObj) g.scale(-1, 1);
        g.drawImage(spr, -w / 2, 0);
        // 瀕死はほんのり赤く点滅
        if (u.alive && !u.isObj && u.hpRate < C.LOW_HP && mode === 'normal') {
          g.globalAlpha = 0.15 + 0.35 * (0.5 + 0.5 * Math.sin(this.time * 7));
          g.drawImage(MB.Sprites.get(u.sprite, 'red'), -w / 2, 0);
        }
      }
      g.restore();
      if (!u.alive) return;
      // 鱗盾で守られている印（足元の青い光）
      if (u.guardedBy && u.guardedBy.alive) {
        g.globalAlpha = 0.45 + 0.25 * Math.sin(this.time * 5);
        g.strokeStyle = '#80c8ff';
        g.lineWidth = 1;
        g.beginPath(); g.ellipse(cx, bottom - 2, u.s * 3.5, 2.2, 0, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = 1;
      }
      // 行動中：頭の上に名前と行動力ゲージ
      if (u === this.current) {
        const y = bottom - h - 4;
        g.font = '5px "DotGothic16", monospace';
        g.textAlign = 'center';
        g.textBaseline = 'alphabetic';
        g.lineJoin = 'round';
        g.lineWidth = 1.6; g.strokeStyle = '#000';
        g.strokeText(u.name, cx, y);
        g.fillStyle = '#ffffff';
        g.fillText(u.name, cx, y);
        const w = 18, rate = Math.max(0, Math.min(1, u.ap / u.maxAp));
        g.fillStyle = '#000';
        g.fillRect(cx - w / 2 - 0.5, y + 1.5, w + 1, 3);
        // 行動力ゲージはHPゲージと混ざらないよう白一色
        g.fillStyle = '#4a4a52';
        g.fillRect(cx - w / 2, y + 2, w, 2);
        g.fillStyle = '#f0f0f0';
        g.fillRect(cx - w / 2, y + 2, w * rate, 2);
      }
    }

    // ダメージを受けた時だけ、足元にHPゲージ
    renderBars(g, u) {
      if (u.barT <= 0 || (!u.alive && u.fade <= 0)) return;
      const w = u.s * HALF - 2;
      const x = Math.round(u.rx * HALF + 1);
      const y = Math.round((u.ry + u.s) * HALF + TOP) - 1;
      g.globalAlpha = Math.min(1, u.barT / 0.3);
      g.fillStyle = '#000';
      g.fillRect(x - 0.5, y - 0.5, w + 1, 3);
      const ghost = Math.max(0, u.ghostHp / u.maxHp), now = Math.max(0, u.hp / u.maxHp);
      g.fillStyle = '#f8f0f0';
      g.fillRect(x, y, w * ghost, 2);
      g.fillStyle = now < C.LOW_HP ? '#f04040' : now < 0.5 ? '#f0c030' : '#40e060';
      g.fillRect(x, y, w * now, 2);
      g.globalAlpha = 1;
    }

    renderPopups(g) {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const p of this.popups) {
        const k = p.t / p.dur;
        const bounce = k < 0.22 ? -Math.sin((k / 0.22) * Math.PI) * 9 : (k < 0.36 ? -Math.sin(((k - 0.22) / 0.14) * Math.PI) * 3 : 0);
        const alpha = k > 0.8 ? 1 - (k - 0.8) / 0.2 : 1;
        const size = p.size || (p.big ? 15 : (p.small ? 9 : 12));
        const py = Math.max(size * 0.6, p.y + bounce);
        g.globalAlpha = alpha;
        g.font = `${size}px "DotGothic16", monospace`;
        g.lineJoin = 'round';
        g.lineWidth = 3;
        g.strokeStyle = '#000';
        g.strokeText(p.text, p.x, py);
        g.fillStyle = p.color;
        g.fillText(p.text, p.x, py);
        g.globalAlpha = 1;
      }
    }

    // 毒マス：紫の沼にぷくぷく泡
    renderPoison(g) {
      for (const [key, v] of this.poison) {
        const [cx, cy] = key.split(',').map(Number);
        const x = cx * CELL, y = cy * CELL + TOP;
        const blink = v.ttl === 1 && Math.floor(this.time * 6) % 2 === 0;
        g.globalAlpha = blink ? 0.35 : 0.75;
        g.fillStyle = '#5a2080';
        g.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
        g.fillStyle = '#8a40b8';
        g.fillRect(x + 2, y + 2, CELL - 4, CELL - 4);
        g.fillStyle = '#b070e0';
        g.fillRect(x + 3, y + 3, 4, 1); g.fillRect(x + 9, y + 10, 3, 1);
        // 泡
        for (let i = 0; i < 2; i++) {
          const ph = (this.time * 0.8 + i * 0.5 + (cx * 7 + cy * 3) * 0.13) % 1;
          g.globalAlpha = (blink ? 0.3 : 0.9) * (1 - ph);
          g.fillStyle = '#e0b0ff';
          g.fillRect(Math.round(x + 4 + i * 6 + Math.sin(ph * 6) * 1), Math.round(y + 12 - ph * 9), 2, 2);
        }
        g.globalAlpha = 1;
      }
    }

    // キャラの頭上の行動テキスト（味方は青、敵は赤の枠）
    renderCaptions(g) {
      g.font = '6px "DotGothic16", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const c of this.captions) {
        const u = c.u;
        const spr = MB.Sprites.get(u.sprite);
        const head = Math.round((u.ry + u.s) * HALF + TOP) - spr.height;
        const k = c.t / c.dur;
        const alpha = k < 0.08 ? k / 0.08 : k > 0.85 ? (1 - k) / 0.15 : 1;
        const w = Math.ceil(g.measureText(c.text).width) + 6;
        const x = clamp(u.px, w / 2 + 1, FW - w / 2 - 1);
        // 頭の上（行動中は行動力の数字のさらに上）。上端の敵は足元側に出す
        let y = head - 6 - (u === this.current ? 9 : 0);
        if (y < 6) y = Math.round((u.ry + u.s) * HALF + TOP) + 6;
        g.globalAlpha = alpha;
        g.fillStyle = c.tone === 'enemy' ? 'rgba(110,10,24,0.88)' : c.tone === 'warn' ? 'rgba(80,60,0,0.9)' : 'rgba(12,30,110,0.88)';
        g.fillRect(x - w / 2, y - 4.5, w, 9);
        g.strokeStyle = '#ffffff';
        g.lineWidth = 0.5;
        g.strokeRect(x - w / 2 + 0.25, y - 4.25, w - 0.5, 8.5);
        g.fillStyle = c.tone === 'warn' ? '#ffe070' : '#ffffff';
        g.fillText(c.text, x, y + 0.5);
        g.globalAlpha = 1;
      }
    }

    // 会心の一撃のカットイン
    renderCutin(g) {
      const c = this.cutin;
      if (!c) return;
      const k = c.t / c.dur;
      const a = k < 0.1 ? k / 0.1 : k > 0.85 ? (1 - k) / 0.15 : 1;
      const cy = FH / 2;
      const h = 56 * Math.min(1, k * 6);
      g.save();
      g.globalAlpha = a;
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(0, 0, FW, FH);
      const grad = g.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
      grad.addColorStop(0, '#1a3aa8'); grad.addColorStop(0.5, '#3a7af0'); grad.addColorStop(1, '#1a3aa8');
      g.fillStyle = grad;
      g.fillRect(0, cy - h / 2, FW, h);
      // 流れる線
      g.fillStyle = 'rgba(255,255,255,0.7)';
      for (let i = 0; i < 9; i++) {
        const lx = ((i * 53 + c.t * 420) % (FW + 60)) - 30;
        g.fillRect(FW - lx, cy - h / 2 + 4 + (i * 13) % Math.max(1, h - 8), 22, 1);
      }
      g.fillStyle = '#ffffff';
      g.fillRect(0, cy - h / 2, FW, 1);
      g.fillRect(0, cy + h / 2 - 1, FW, 1);
      // 顔のドット絵が左から滑り込む（顔がないキャラはキャラチップ）
      const faceId = 'face_' + c.u.id;
      const hasFace = MB.Sprites.has(faceId);
      const spr = MB.Sprites.get(hasFace ? faceId : c.u.sprite);
      const sc = hasFace ? 1.5 : 2;
      const sw = spr.width * sc, sh = spr.height * sc;
      const sx = -sw + Math.min(1, k * 4) * (sw + 14);
      g.beginPath(); g.rect(0, cy - h / 2, FW, h); g.clip();
      g.drawImage(spr, Math.round(sx), Math.round(cy - sh / 2), sw, sh);
      g.restore();
      g.save();
      g.globalAlpha = a;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const tx = FW / 2 + 32 + (1 - Math.min(1, k * 5)) * 60;
      g.font = '15px "DotGothic16", monospace';
      g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = '#000';
      g.strokeText('会心の一撃！', tx, cy - (c.line ? 6 : 0));
      g.fillStyle = '#ffe040';
      g.fillText('会心の一撃！', tx, cy - (c.line ? 6 : 0));
      if (c.line) {
        g.font = '9px "DotGothic16", monospace';
        g.strokeText(`${c.u.name}「${c.line}」`, tx, cy + 11);
        g.fillStyle = '#ffffff';
        g.fillText(`${c.u.name}「${c.line}」`, tx, cy + 11);
      }
      g.restore();
    }

    renderBanner(g) {
      const b = this.banner;
      if (!b) return;
      const k = b.t / b.dur;
      const a = k < 0.15 ? k / 0.15 : k > 0.8 ? (1 - k) / 0.2 : 1;
      g.globalAlpha = a;
      g.fillStyle = 'rgba(0,0,30,0.75)';
      g.fillRect(0, FH / 2 - 20, FW, 40);
      g.fillStyle = '#ffffff';
      g.fillRect(0, FH / 2 - 20, FW, 1);
      g.fillRect(0, FH / 2 + 19, FW, 1);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '16px "DotGothic16", monospace';
      g.lineWidth = 3; g.strokeStyle = '#000';
      g.strokeText(b.text, FW / 2, FH / 2 - 6);
      g.fillStyle = '#ffe060';
      g.fillText(b.text, FW / 2, FH / 2 - 6);
      g.font = '10px "DotGothic16", monospace';
      g.fillStyle = b.sub.includes('ボス') ? '#ff8080' : '#ffffff';
      g.fillText(b.sub, FW / 2, FH / 2 + 10);
      g.globalAlpha = 1;
    }

    renderTargeting(g) {
      const t = this.targeting;
      if (!t) return;
      const f = toPx(t.from.x, t.from.y);
      g.save();
      if (t.range != null && t.range > 0) {
        g.fillStyle = 'rgba(255,255,160,0.12)';
        g.strokeStyle = 'rgba(255,255,160,0.8)';
        g.setLineDash([2, 2]);
        g.lineWidth = 0.75;
        g.beginPath(); g.arc(f.x, f.y, t.range * CELL, 0, Math.PI * 2); g.fill(); g.stroke();
      }
      g.setLineDash([]);
      const m = this.mouse;
      if (t.kind === 'point' && m.inside) {
        const p = toPx(m.x, m.y);
        g.strokeStyle = 'rgba(255,180,120,0.9)';
        g.fillStyle = 'rgba(255,180,120,0.25)';
        g.lineWidth = 0.75;
        g.beginPath(); g.arc(p.x, p.y, t.radius * CELL, 0, Math.PI * 2); g.fill(); g.stroke();
        this.areaTargets(m.x, m.y, t.radius, t.side || 'enemy').forEach((o) => this.markUnit(g, o));
      } else if (t.kind !== 'point') {
        const pred = t.kind === 'enemyUnit' ? (o) => o.alive && o.side === 'enemy'
          : t.kind === 'allyUnit' ? (o) => o.alive && o.side === 'ally'
          : (o) => !o.alive && this.party.includes(o);
        this.units.filter(pred).forEach((o) => { if (this.inRange(t, o)) this.markUnit(g, o, '#fff59a'); });
        if (m.inside) {
          const h = this.unitAt(m.x, m.y, pred);
          if (h) this.markUnit(g, h, '#ffffff', true);
        }
      }
      g.restore();
    }

    markUnit(g, o, color = '#ffe060', strong) {
      g.strokeStyle = color;
      g.lineWidth = strong ? 1.25 : 0.75;
      const pad = strong ? 0 : Math.sin(this.time * 10) * 0.75;
      const sz = o.s * HALF;
      g.strokeRect(o.rx * HALF + 0.5 - pad, o.ry * HALF + TOP + 0.5 - pad, sz - 1 + pad * 2, sz - 1 + pad * 2);
    }

    renderEffect(g, e) {
      const k = e.t / e.dur;
      g.save();
      switch (e.type) {
        case 'slash': {
          g.translate(e.x, e.y - 4);
          g.rotate(e.ang);
          g.strokeStyle = e.big ? `rgba(255,200,120,${1 - k})` : `rgba(255,255,255,${1 - k})`;
          g.lineWidth = e.big ? 3 : 2;
          g.beginPath(); g.arc(-4, 0, e.big ? 12 : 9, -1.2 + k, 1.2 - k * 0.3); g.stroke();
          // 火花
          g.fillStyle = `rgba(255,255,200,${1 - k})`;
          for (let i = 0; i < 4; i++) {
            const a = i * 1.7 + 0.4;
            g.fillRect(Math.cos(a) * k * 12, Math.sin(a) * k * 12, 1.5, 1.5);
          }
          break;
        }
        case 'cast': {
          g.globalAlpha = 1 - k;
          g.fillStyle = e.color;
          for (let i = 0; i < 8; i++) {
            const a = i / 8 * Math.PI * 2 + k * 4;
            const r = 16 * (1 - k) + 2;
            g.fillRect(Math.round(e.x + Math.cos(a) * r), Math.round(e.y - 4 + Math.sin(a) * r), 2, 2);
          }
          break;
        }
        case 'bolt': {
          const p = Math.min(1, k * 1.2);
          const x = e.x + (e.tx - e.x) * p, y = e.y + (e.ty - e.y) * p;
          g.fillStyle = e.color;
          g.beginPath(); g.arc(x, y - 4, 2.5, 0, Math.PI * 2); g.fill();
          break;
        }
        case 'arrow': {
          const p = Math.min(1, k);
          const x = e.x + (e.tx - e.x) * p, y = e.y + (e.ty - e.y) * p - 4;
          g.translate(x, y);
          g.rotate(Math.atan2(e.ty - e.y, e.tx - e.x));
          g.fillStyle = '#e8d8b0';
          g.fillRect(-7, -0.5, 7, 1);
          g.fillStyle = '#ffffff';
          g.fillRect(0, -1, 2, 2);
          g.fillStyle = '#f05050';
          g.fillRect(-8, -1.5, 2, 1); g.fillRect(-8, 0.5, 2, 1);
          break;
        }
        case 'burst': {
          g.globalAlpha = 1 - k;
          g.fillStyle = e.color;
          g.beginPath(); g.arc(e.x, e.y - 4, e.r * (0.3 + k), 0, Math.PI * 2); g.fill();
          g.fillStyle = '#fff';
          g.beginPath(); g.arc(e.x, e.y - 4, e.r * 0.4 * (1 - k), 0, Math.PI * 2); g.fill();
          break;
        }
        case 'ring': {
          g.globalAlpha = 0.7 * (1 - k);
          g.fillStyle = e.color;
          g.beginPath(); g.arc(e.x, e.y, e.r * Math.min(1, k * 2.5), 0, Math.PI * 2); g.fill();
          g.globalAlpha = 1 - k;
          g.strokeStyle = '#fff';
          g.lineWidth = 1;
          g.stroke();
          break;
        }
        case 'shock': {
          // 咆哮の衝撃波
          for (let i = 0; i < 3; i++) {
            const kk = k - i * 0.15;
            if (kk <= 0) continue;
            g.globalAlpha = Math.max(0, 1 - kk) * 0.8;
            g.strokeStyle = i === 0 ? '#ffffff' : '#ffd060';
            g.lineWidth = 2;
            g.beginPath(); g.arc(e.x, e.y - 4, kk * 220, 0, Math.PI * 2); g.stroke();
          }
          break;
        }
        case 'guard': {
          // 鱗の盾がきらっと光る
          g.globalAlpha = 1 - k;
          g.strokeStyle = '#a0d8ff';
          g.fillStyle = 'rgba(120,190,255,0.35)';
          g.lineWidth = 1;
          const r = 6 + k * 3;
          g.beginPath();
          g.moveTo(e.x, e.y - 4 - r); g.lineTo(e.x + r, e.y - 4 - r * 0.4); g.lineTo(e.x + r * 0.7, e.y - 4 + r * 0.6);
          g.lineTo(e.x, e.y - 4 + r); g.lineTo(e.x - r * 0.7, e.y - 4 + r * 0.6); g.lineTo(e.x - r, e.y - 4 - r * 0.4); g.closePath();
          g.fill(); g.stroke();
          break;
        }
        case 'guardArea': {
          // 守る範囲（左右と後ろ）を一瞬示す。e.x, e.y はマス単位の中心
          const p0 = toPx(e.x - e.r - 0.5, e.y - 0.5), p1 = toPx(e.x + e.r + 0.5, e.y + e.r + 0.5);
          g.globalAlpha = 0.5 * (1 - k);
          g.fillStyle = '#5aa8ff';
          g.fillRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
          g.globalAlpha = 1 - k;
          g.strokeStyle = '#d0ecff';
          g.lineWidth = 1;
          g.strokeRect(p0.x + 0.5, p0.y + 0.5, p1.x - p0.x - 1, p1.y - p0.y - 1);
          break;
        }
        case 'rockThrow': {
          const p = Math.min(1, k);
          const x = e.x + (e.tx - e.x) * p, y = e.y + (e.ty - e.y) * p - Math.sin(p * Math.PI) * 18 - 4;
          g.fillStyle = '#8a8a96';
          g.fillRect(Math.round(x) - 2, Math.round(y) - 2, 5, 4);
          g.fillStyle = '#d0d0dc';
          g.fillRect(Math.round(x) - 2, Math.round(y) - 2, 2, 1);
          break;
        }
        case 'crashTrail': {
          // すっ飛んだ軌跡がレーザーのように残る
          const grow = Math.min(1, k * 5);
          const ang = Math.atan2(e.ty - e.y, e.tx - e.x);
          const len = Math.hypot(e.tx - e.x, e.ty - e.y) * grow;
          const fl = Math.random() * 0.25 + 0.75;
          g.translate(e.x, e.y - 4);
          g.rotate(ang);
          g.globalAlpha = (1 - k) * fl;
          g.fillStyle = e.color;
          g.fillRect(0, -e.w / 2, len, e.w);
          g.fillStyle = '#ffffff';
          g.fillRect(0, -e.w / 6, len, e.w / 3);
          g.fillStyle = 'rgba(255,220,160,0.8)';
          for (let i = 0; i < 6; i++) g.fillRect(Math.random() * len, (Math.random() - 0.5) * e.w * 1.4, 2, 2);
          break;
        }
        case 'drop': {
          // 毒のしずくが放物線で飛び散る
          const p = Math.min(1, k);
          const x = e.x + (e.tx - e.x) * p, y = e.y + (e.ty - e.y) * p - Math.sin(p * Math.PI) * 10;
          g.fillStyle = '#c070f0';
          g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3);
          g.fillStyle = '#f0c0ff';
          g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 1, 1);
          break;
        }
        case 'cleanBeam': {
          // 左右へ同時に伸びる、3行ぶんの太い浄化レーザー
          const grow = Math.min(1, k * 3);
          const fl = Math.random() * 0.2 + 0.8;
          const h = e.y1 - e.y0;
          g.globalAlpha = (1 - k) * 0.55 * fl;
          g.fillStyle = '#9ff8e0';
          g.fillRect(e.x - e.x * grow, e.y0, e.x * grow, h);
          g.fillRect(e.x, e.y0, (FW - e.x) * grow, h);
          g.globalAlpha = (1 - k) * fl;
          g.fillStyle = '#ffffff';
          g.fillRect(e.x - e.x * grow, e.y0 + h / 2 - 2, e.x * grow + (FW - e.x) * grow, 4);
          break;
        }
        case 'bubble': {
          g.globalAlpha = 1 - k;
          g.fillStyle = '#d090ff';
          for (let i = 0; i < 4; i++) {
            g.fillRect(Math.round(e.x - 5 + i * 3), Math.round(e.y - 2 - k * 14 - (i % 2) * 3), 2, 2);
          }
          break;
        }
        case 'charge': {
          // 力をためる：まわりから光が集まる
          g.fillStyle = e.color;
          for (let i = 0; i < 12; i++) {
            const a = i / 12 * Math.PI * 2 + k * 3;
            const r = 26 * (1 - k) + 3;
            g.globalAlpha = 0.4 + 0.6 * k;
            g.fillRect(Math.round(e.x + Math.cos(a) * r), Math.round(e.y - 6 + Math.sin(a) * r), 2, 2);
          }
          g.globalAlpha = 0.25 * k;
          g.beginPath(); g.arc(e.x, e.y - 6, 10 + k * 6, 0, Math.PI * 2); g.fill();
          break;
        }
        case 'rockfall': {
          // 全体攻撃で降ってくる岩
          const kk = clamp((e.t - (e.delay || 0)) / (e.dur - (e.delay || 0)), 0, 1);
          if (kk <= 0) break;
          const y = e.y - 60 * (1 - kk);
          g.globalAlpha = kk > 0.8 ? (1 - kk) / 0.2 : 1;
          g.fillStyle = '#8a6a48';
          g.fillRect(Math.round(e.x) - 2, Math.round(y) - 2, 4, 4);
          g.fillStyle = '#c8a878';
          g.fillRect(Math.round(e.x) - 2, Math.round(y) - 2, 2, 2);
          if (kk > 0.85) {
            g.fillStyle = '#e0d0b0';
            g.fillRect(Math.round(e.x) - 5, Math.round(e.y) + 1, 2, 1);
            g.fillRect(Math.round(e.x) + 3, Math.round(e.y) + 1, 2, 1);
          }
          break;
        }
        case 'pillar': {
          // 竜命：光の柱
          g.globalAlpha = Math.sin(k * Math.PI) * 0.85;
          const grad = g.createLinearGradient(e.x - 8, 0, e.x + 8, 0);
          grad.addColorStop(0, 'rgba(255,230,120,0)');
          grad.addColorStop(0.5, '#fff8c0');
          grad.addColorStop(1, 'rgba(255,230,120,0)');
          g.fillStyle = grad;
          g.fillRect(e.x - 8, 0, 16, e.y + 8);
          break;
        }
        case 'beam': {
          const grow = Math.min(1, k * 4);
          const fl = Math.random() * 0.3 + 0.7;
          g.translate(e.x, e.y - 4);
          g.rotate(e.ang);
          g.globalAlpha = (1 - k) * fl;
          g.fillStyle = e.color;
          g.fillRect(0, -e.w / 2, e.len * grow, e.w);
          g.fillStyle = '#fff';
          g.fillRect(0, -e.w / 6, e.len * grow, e.w / 3);
          break;
        }
        case 'aim': {
          g.translate(e.x, e.y - 4);
          g.rotate(e.ang);
          g.strokeStyle = e.color;
          g.globalAlpha = 0.8 * (1 - k * 0.5);
          g.setLineDash([3, 3]);
          g.lineWidth = 1;
          g.beginPath(); g.moveTo(0, 0); g.lineTo(e.len, 0); g.stroke();
          break;
        }
        case 'sparkle': {
          g.fillStyle = e.color;
          g.globalAlpha = 1 - k;
          for (let i = 0; i < 6; i++) {
            const sx = e.x + Math.sin(i * 2.1 + k * 6) * 7;
            const sy = e.y - 2 - k * 18 - i * 2;
            g.fillRect(Math.round(sx), Math.round(sy), 1.5, 1.5);
          }
          break;
        }
        case 'poof': {
          g.globalAlpha = 1 - k;
          g.fillStyle = '#e8e8e8';
          for (let i = 0; i < 6; i++) {
            const a = i / 6 * Math.PI * 2;
            g.beginPath(); g.arc(e.x + Math.cos(a) * k * 10, e.y - 4 + Math.sin(a) * k * 8, 2.5 * (1 - k) + 0.5, 0, Math.PI * 2); g.fill();
          }
          break;
        }
      }
      g.restore();
    }
  }

  MB.Battle = Battle;
  MB.Unit = Unit;
  MB.toPx = toPx;
})();
