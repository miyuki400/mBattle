// =============================================================
// mBattle - バトルエンジン（闘技場・半歩グリッド版）
//  ・正方形のマス目フィールド。キャラは1マスの駒（見た目は縦1.5マス）。ボスは2×2マス
//  ・移動は半歩単位（8方向）。半歩 = 行動力1、1マス = 行動力2
//  ・敵味方が接触すると攻撃。障害物（木・岩）もHPがあり、ぶつかると攻撃できる
//  ・素早さ順に1体ずつ行動。主人公だけプレイヤー操作、他はAI
//  ・闘技場：3試合を勝ち抜く。HPとアイテムは試合間で持ち越し（補充なし）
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
      this.bow = def.bow ? MB.BOW : null;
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
      this.time = 0;
      this.quake = 0;
      this.banner = null;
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
      this.effects = [];
      this.popups = [];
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
      // 敵：上側。ボスがいればその両脇
      const foes = this.units.filter((u) => u.side === 'enemy' && !u.isBoss);
      if (boss) {
        const spots = [[2, 2], [HN - 4, 2], [5, 5], [HN - 7, 5], [1, 6], [HN - 3, 6], [8, 7], [HN - 10, 7]];
        foes.forEach((u, i) => {
          const sp = spots[i % spots.length];
          u.hx = sp[0]; u.hy = sp[1] + Math.floor(i / spots.length) * 3;
        });
      } else {
        const rows = Math.max(1, Math.ceil(foes.length / 8));
        const perRow = Math.ceil(foes.length / rows);
        foes.forEach((u, i) => {
          const row = Math.floor(i / perRow);
          const inRow = Math.min(perRow, foes.length - row * perRow);
          const col = i % perRow;
          u.hx = colOf(col, inRow);
          u.hy = 2 + row * 3 + (col % 2);
        });
      }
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
      // 上端は闘技場の壁
      g.fillStyle = '#2a2a34';
      g.fillRect(0, 0, FW, TOP);
      g.fillStyle = '#4a4a58';
      for (let x = 0; x < FW; x += 8) {
        g.fillRect(x, 0, 7, 3);
        g.fillRect(x + 4, 4, 7, 3);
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
      for (let i = 0; i < MB.STAGES.length; i++) {
        if (i > 0) this.setupStage(i);
        const won = await this.runStage();
        if (!won) { this.ui.showResult('lose', this); return; }
        if (i < MB.STAGES.length - 1) await this.ui.showStageClear(this);
      }
      this.ui.showResult('champion', this);
    }

    async runStage() {
      const st = MB.STAGES[this.stage];
      this.banner = { text: st.title, sub: st.boss ? 'ボス出現！' : 'はじめ！', t: 0, dur: 1.6 };
      await this.wait(1400);
      while (!this.over) {
        this.round++;
        this.units.forEach((u) => {
          if (!u.alive || u.isObj) return;
          // ボスは追い詰められると行動力が増える
          u.ap = u.maxAp + (u.isBoss && u.hpRate < 0.5 ? 8 : 0);
        });
        const order = this.units
          .filter((u) => u.alive && !u.isObj)
          .map((u) => ({ u, k: u.spd + rand(0, 6) }))
          .sort((a, b) => b.k - a.k)
          .map((o) => o.u);
        for (const u of order) {
          if (this.over) break;
          if (!u.alive) continue;
          this.current = u;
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
          if (r === 'noap') { this.ui.flashMessage('行動力が足りない', 900, 'warn'); this.keys = {}; }
        } else if (P.moveTarget) {
          P.busy = true;
          const r = await this.stepAlong(u, P.moveTarget.hx, P.moveTarget.hy, true);
          P.busy = false;
          if (r !== 'moved') P.moveTarget = null;
          if (r === 'noap') this.ui.flashMessage('行動力が足りない', 900, 'warn');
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
        if (u.ap < C.ATTACK_AP) return 'noap';
        await this.attack(u, o);
        return 'attacked';
      }
      if (u.ap < 1) return 'noap';
      u.ap -= 1;
      await this.slide(u, nx, ny, C.STEP_TIME);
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
    findPath(u, thx, thy, attack, viaObj) {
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
    async stepAlong(u, thx, thy, attack) {
      if (u.hx === thx && u.hy === thy) return 'arrived';
      let p = this.findPath(u, thx, thy, attack, false);
      if (attack) {
        const p2 = this.findPath(u, thx, thy, true, true);
        if (p2.path.length && p2.m < p.m - 1.5) p = p2;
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
        const r = await this.stepAlong(u, thx, thy, attack);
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

    say(text, side) { this.ui.showMessage(text, side === 'enemy' ? 'enemy' : 'ally'); }

    // 体当たり攻撃。上のウィンドウに「AがBに〜した」
    // heavy を持つ者はときどき「強打」などになり、相手を吹き飛ばす
    async attack(a, t) {
      a.ap = Math.max(0, a.ap - C.ATTACK_AP);
      const sx = Math.sign(t.x - a.x), sy = Math.sign(t.y - a.y);
      if (sx) a.face = sx;
      let heavy = null;
      if (!t.isObj) {
        for (const h of a.heavy) { if (Math.random() < h.chance) { heavy = h; break; } }
      }
      if (heavy) {
        this.say(`${a.name}「${heavy.name}」`, a.side);
        a.flash = 0.25;
        await this.wait(300);  // ため
      } else {
        this.say(`${a.name}が${t.name}に${a.verb}`, a.side);
      }
      const lunge = heavy ? 7 : 4;
      const l = Math.hypot(sx, sy) || 1;
      await this.tween(0.07, (p) => { a.ox = (sx / l) * lunge * p; a.oy = (sy / l) * lunge * p; });
      const missRate = t.isObj ? 0 : clamp(0.05 + (t.spd - a.spd) * 0.008, 0.02, 0.22);
      this.addEffect('slash', t.px, t.py, { dur: 0.3, ang: Math.atan2(sy, sx), big: !!heavy });
      let hit = false, dmg = 0;
      if (Math.random() < missRate) {
        this.popup(t, 'MISS', '#c8d8ff', false, true);
      } else {
        hit = true;
        const crit = Math.random() < 1 / 16;
        dmg = this.calcPhysical(a, t, heavy ? heavy.power : 1);
        if (crit) dmg = Math.round(dmg * 1.5);
        this.damage(t, dmg, { big: crit || !!heavy });
      }
      await this.tween(0.09, (p) => { a.ox = (sx / l) * lunge * (1 - p); a.oy = (sy / l) * lunge * (1 - p); });
      a.ox = a.oy = 0;
      if (heavy && hit && t.alive) await this.knockback(t, sx, sy, heavy.knock === 'wall' ? 99 : heavy.knock, heavy.knock === 'wall' ? dmg : 0);
      await this.wait(heavy ? 420 : 260);
      this.say('', a.side);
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
    damage(t, amount, o = {}) {
      if (!t.alive) return;
      if (t.barT <= 0) t.ghostHp = t.hp;
      t.hp = Math.max(0, t.hp - amount);
      t.flash = 0.4;
      t.shake = 0.4;
      t.barT = 2.0;
      t.ghostWait = 0.45;
      if (o.big) this.quake = Math.max(this.quake, 0.25);
      this.popup(t, String(amount), o.big ? '#ffe040' : '#ffffff', o.big);
      if (t.hp <= 0) {
        t.alive = false;
        t.ap = 0;
        this.addEffect('poof', t.px, t.py, { dur: 0.6 });
        if (t.isObj) this.popup(t, 'こわれた', '#e8e8e8', false, true);
        this.checkEnd();
      }
    }

    heal(t, amount) {
      if (!t.alive) return;
      const v = Math.min(t.maxHp - t.hp, Math.round(amount));
      t.hp += v;
      t.barT = 1.4;
      this.popup(t, String(v), '#7dffa0');
      this.addEffect('sparkle', t.px, t.py, { dur: 0.6, color: '#7dffa0' });
    }

    popup(u, text, color, big, small) {
      const top = u.py - u.s * HALF / 2 - 14 - (u.isBoss ? 12 : 0);
      this.popups.push({ x: u.px, y: top, text, color, big: !!big, small: !!small, t: 0, dur: 1.3 });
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
      this.say(`${u.name}「${sp.name}」`, u.side);
      this.addEffect('cast', u.px, u.py, { dur: 0.5, color: sp.color });
      await this.wait(500);
      const side = this.spellSide(u, sp);
      const apply = (t) => {
        if (sp.heal) this.heal(t, sp.heal * rand(0.9, 1.1) + u.str * 0.3);
        else if (sp.physical) this.damage(t, this.calcPhysical(u, t, sp.power));
        else this.damage(t, this.calcMagic(u, t, sp.power), { big: t.isObj ? false : sp.type === 'all' });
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
        this.addEffect('beam', u.px, u.py, { dur: 0.7, color: sp.color, ang: target.ang, len: sp.length * CELL, w: sp.width * CELL * 0.8 });
        await this.wait(150);
        this.lineTargets(u, target.ang, sp, side, true).forEach(apply);
      } else if (sp.type === 'all') {
        this.quake = 0.6;
        const ts = this.units.filter((o) => o.alive && !o.isObj && o.side === side);
        ts.forEach((t) => this.addEffect('burst', t.px, t.py, { dur: 0.6, color: sp.color, r: 14 }));
        await this.wait(250);
        ts.forEach(apply);
      } else if (sp.type === 'summon') {
        for (let i = 0; i < (sp.count || 1); i++) this.summon(u, sp.unit);
      } else if (sp.type === 'wall') {
        this.makeWall(u);
      }
      await this.wait(600);
      this.say('', u.side);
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

    // 目の前に岩（シールド）を作る。ふさがっていたら近くの空きマス
    makeWall(u) {
      const spot = this.freeSpotNear(u);
      if (!spot) { this.popup(u, '失敗', '#c8d8ff', false, true); return null; }
      const o = this.spawnObj('rock', spot[0], spot[1]);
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
        this.say(text, u.side);
        this.addEffect('aim', u.px, u.py, { dur: 0.3, ang: Math.atan2(t.py - u.py, t.px - u.px), len: Math.hypot(t.px - u.px, t.py - u.py), color: '#fff0a0' });
        await this.wait(250);
        this.addEffect('arrow', u.px, u.py, { dur: 0.22, tx: t.px, ty: t.py });
        await this.wait(200);
        if (!t.alive) return;
        if (Math.random() < clamp(0.04 + (t.spd - u.spd) * 0.006, 0.02, 0.18)) this.popup(t, 'MISS', '#c8d8ff', false, true);
        else this.damage(t, this.calcPhysical(u, t, bow.power), {});
        await this.wait(350);
      };
      await fire(`${u.name}が${t.name}に矢を放った`);
      if (t.alive && !this.over && Math.random() < bow.double) {
        await fire(`${u.name}は続けて矢を放った`);
      }
      this.say('', u.side);
      return true;
    }

    // ---------------- 主人公の咆哮 ----------------
    // 敵全体を後方へ吹き飛ばす。代わりに残りの行動力とHP30%を失う
    async roar(u) {
      this.say(`${u.name}「${MB.ROAR.name}」`, u.side);
      u.flash = 0.3;
      await this.wait(350);
      this.quake = 0.8;
      this.addEffect('shock', u.px, u.py, { dur: 0.8 });
      const foes = this.units.filter((o) => o.alive && !o.isObj && o.side !== u.side);
      for (let k = 0; k < MB.ROAR.push; k++) {
        // 奥にいる敵から順に下げる（詰まらないように）
        const moves = [];
        foes.slice().sort((a, b) => a.hy - b.hy).forEach((f) => {
          if (!f.alive) return;
          if (this.isFree(f.hx, f.hy - 1, f)) { f.hy -= 1; moves.push(f); }
        });
        if (!moves.length) break;
        moves.forEach((f) => { f.steps++; });
        await this.tween(0.05, (p) => moves.forEach((f) => { f.ry = f.hy + 1 - p; }));
        moves.forEach((f) => { f.ry = f.hy; });
      }
      await this.wait(300);
      u.ap = 0;
      const cost = Math.max(0, Math.min(u.hp - 1, Math.round(u.maxHp * MB.ROAR.hpCost)));
      this.damage(u, cost, { big: true });
      await this.wait(700);
      this.say('', u.side);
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
      this.ui.flashMessage(`${u.name}は${it.name}を使った`, 1400, 'ally');
      if (it.heal) this.heal(target, it.heal);
      if (it.revive) {
        target.alive = true;
        target.hp = Math.max(1, Math.round(target.maxHp * it.revive));
        target.ghostHp = target.hp;
        target.ap = 0;
        target.fade = 1;
        if (!this.isFree(target.hx, target.hy, target)) {
          const spot = this.freeSpotNear(target);
          if (spot) { target.hx = target.rx = spot[0]; target.hy = target.ry = spot[1]; }
        }
        this.addEffect('sparkle', target.px, target.py, { dur: 0.8, color: '#fff7a0' });
        this.popup(target, 'ふっかつ', '#fff7a0', false, true);
      }
      if (it.damage) {
        const p = toPx(target.x, target.y);
        this.addEffect('bolt', u.px, u.py, { dur: 0.2, tx: p.x, ty: p.y, color: '#ffb040' });
        this.addEffect('ring', p.x, p.y, { dur: 0.6, color: '#ff8030', r: it.radius * CELL });
        this.quake = 0.3;
        this.units.filter((t) => t.alive && (t.side === 'enemy' || t.isObj) && Math.hypot(t.x - target.x, t.y - target.y) <= it.radius + 0.25)
          .forEach((t) => this.damage(t, Math.round(it.damage * rand(0.9, 1.1))));
      }
      if (it.target === 'wall') this.makeWall(u);
      return true;
    }

    // ---------------- 対象選択 ----------------
    // kind: enemyUnit / allyUnit / deadAlly / point / direction
    beginTargeting(t) {
      this.targeting = t;
      this.ui.showMessage(t.prompt || '', 'ally');
    }

    cancelTargeting() {
      if (!this.targeting) return;
      const cb = this.targeting.onCancel;
      this.targeting = null;
      this.ui.showMessage('');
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
      this.ui.showMessage('');
      t.onPick(target);
    }

    handleFieldClick(x, y) {
      if (this.over) return;
      if (this.targeting) {
        const target = this.resolveTarget(x, y);
        if (target) this.pickTarget(target);
        else this.ui.flashMessage('そこには届かない', 700, 'warn');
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
      // 行動中カーソル＋残り行動力
      if (u === this.current) {
        const cy = bottom - h - 4 + Math.round(Math.sin(this.time * 8) * 1.5);
        g.fillStyle = u.side === 'ally' ? '#ffffff' : '#ff8080';
        g.beginPath(); g.moveTo(cx - 3, cy); g.lineTo(cx + 3, cy); g.lineTo(cx, cy + 4); g.closePath(); g.fill();
        g.strokeStyle = '#000'; g.lineWidth = 0.5; g.stroke();
        g.font = '9px "DotGothic16", monospace';
        g.textAlign = 'center';
        g.textBaseline = 'alphabetic';
        g.lineJoin = 'round';
        g.lineWidth = 2.5; g.strokeStyle = '#000';
        const s = String(Math.floor(u.ap));
        g.strokeText(s, cx, cy - 2);
        g.fillStyle = '#9fe0ff';
        g.fillText(s, cx, cy - 2);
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
        const size = p.big ? 15 : (p.small ? 9 : 12);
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
