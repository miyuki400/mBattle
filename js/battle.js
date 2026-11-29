// =============================================================
// mBattle - バトルエンジン（半歩グリッド版）
//  ・正方形のマス目フィールド。キャラは1マスの駒（見た目は縦1.5マス）
//  ・移動は半歩単位（8方向）。半歩 = 行動力1、1マス = 行動力2
//  ・敵味方が接触すると攻撃（通常攻撃はノックバックなし・メッセージなし）
//  ・素早さ順に1体ずつ行動。主人公だけプレイヤー操作、他はAI
//
// 座標
//  ・u.hx, u.hy … 駒の左上の位置（半歩単位の整数）。駒は2×2半歩を占める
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
  const cheb = (a, b) => Math.max(Math.abs(a.hx - b.hx), Math.abs(a.hy - b.hy));
  const DIRS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  MB.util = { rand, clamp, dist, cheb };

  class Unit {
    constructor(def, side, uid) {
      this.uid = uid;
      this.side = side;
      this.id = def.id;
      this.name = def.name;
      this.sprite = def.sprite;
      this.maxHp = def.hp; this.hp = def.hp;
      this.maxAp = def.ap; this.ap = def.ap;
      this.str = def.str; this.def = def.def; this.spd = def.spd;
      this.spells = (def.spells || []).filter((s) => MB.SPELLS[s]);
      this.ai = def.ai;
      this.isHero = !!def.isHero;
      this.heavy = def.heavy || null;
      this.hx = 0; this.hy = 0;   // 論理位置（半歩）
      this.rx = 0; this.ry = 0;   // 描画位置（半歩・補間される）
      this.alive = true;
      this.face = 1;
      this.ox = 0; this.oy = 0;   // 攻撃の踏み込み（ドット）
      this.flash = 0;
      this.fade = 1;
      this.steps = 0;
    }
    get x() { return (this.hx + 1) / 2; }
    get y() { return (this.hy + 1) / 2; }
    get hpRate() { return this.hp / this.maxHp; }
    // 描画用の中心（ドット）
    get px() { return (this.rx + 1) * HALF; }
    get py() { return (this.ry + 1) * HALF + TOP; }
  }

  // マス単位の座標 → ドット
  const toPx = (x, y) => ({ x: x * CELL, y: y * CELL + TOP });

  class Battle {
    constructor(config, canvas, ui) {
      this.cfg = config;
      this.canvas = canvas;
      canvas.width = FW * S;
      canvas.height = FH * S;
      this.ctx = canvas.getContext('2d');
      this.ui = ui;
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
      this.time = 0;
      this.destroyed = false;

      let uid = 0;
      config.party.filter((p) => p.join || p.isHero).forEach((p) => {
        this.units.push(new Unit(p, 'ally', uid++));
      });
      config.enemies.forEach((e) => {
        for (let i = 0; i < e.count; i++) {
          const u = new Unit(e, 'enemy', uid++);
          if (e.count > 1) u.name = e.name + String.fromCharCode(0xff21 + i); // Ａ, Ｂ, …
          this.units.push(u);
        }
      });
      this.placeUnits();
      this.buildBackground();
      this.bindInput();
    }

    // ---------------- 配置 ----------------
    placeUnits() {
      const allies = this.units.filter((u) => u.side === 'ally');
      const enemies = this.units.filter((u) => u.side === 'enemy');
      const colOf = (i, n) => clamp(Math.round(((N / (n + 1)) * (i + 1)) * 2 - 1), 0, HN - 2);
      // 味方：下側。互い違いに半歩ずらす
      allies.forEach((u, i) => {
        u.hx = colOf(i, allies.length);
        u.hy = HN - 4 + (i % 2);
      });
      // 敵：上側。多ければ複数段
      const rows = Math.max(1, Math.ceil(enemies.length / 8));
      const perRow = Math.ceil(enemies.length / rows);
      enemies.forEach((u, i) => {
        const row = Math.floor(i / perRow);
        const inRow = Math.min(perRow, enemies.length - row * perRow);
        const col = i % perRow;
        u.hx = colOf(col, inRow);
        u.hy = 2 + row * 3 + (col % 2);
      });
      this.units.forEach((u) => { u.rx = u.hx; u.ry = u.hy; });
    }

    // 黒地にうっすらマス目
    buildBackground() {
      const bg = document.createElement('canvas');
      bg.width = FW * S; bg.height = FH * S;
      const g = bg.getContext('2d');
      g.fillStyle = '#000';
      g.fillRect(0, 0, bg.width, bg.height);
      const top = TOP * S, cs = CELL * S;
      g.fillStyle = '#1a1c30';
      for (let i = 0; i <= N; i++) {
        g.fillRect(i * cs - (i === N ? 2 : 0), top, 2, N * cs);
        g.fillRect(0, top + i * cs - (i === N ? 2 : 0), N * cs, 2);
      }
      // 半歩の位置に小さな点
      g.fillStyle = '#141626';
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          g.fillRect(x * cs + cs / 2 - 1, top + y * cs + cs / 2 - 1, 3, 3);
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
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
      window.removeEventListener('blur', this.onBlur);
      this.canvas.removeEventListener('pointermove', this.onMove);
      this.canvas.removeEventListener('pointerleave', this.onLeave);
      this.canvas.removeEventListener('click', this.onClick);
      this.canvas.removeEventListener('contextmenu', this.onContext);
    }

    // 画面座標 → マス単位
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

    // ゲーム進行用の1フレーム待ち（ポーズ中は止まる）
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
      this.units.forEach((u) => {
        if (u.flash > 0) u.flash -= rawDt;
        if (!u.alive && u.side === 'enemy' && u.fade > 0) u.fade -= rawDt * 1.5;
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
      await this.wait(400);
      while (!this.over) {
        this.round++;
        this.units.forEach((u) => { if (u.alive) u.ap = u.maxAp; });
        const order = this.units
          .filter((u) => u.alive)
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
      this.ui.showResult(this.winner);
    }

    checkEnd() {
      if (this.over) return true;
      const a = this.units.some((u) => u.side === 'ally' && u.alive);
      const e = this.units.some((u) => u.side === 'enemy' && u.alive);
      if (!a || !e) {
        this.over = true;
        this.winner = a ? 'ally' : 'enemy';
        this.paused = false;
        this.targeting = null;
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
    inBounds(hx, hy) { return hx >= 0 && hy >= 0 && hx <= HN - 2 && hy <= HN - 2; }

    // その位置に駒を置いたとき重なる相手（敵を優先）
    occupantAt(hx, hy, self) {
      let hit = null;
      for (const o of this.units) {
        if (o === self || !o.alive) continue;
        if (Math.abs(o.hx - hx) < 2 && Math.abs(o.hy - hy) < 2) {
          if (!hit || (self && o.side !== self.side)) hit = o;
        }
      }
      return hit;
    }

    isFree(hx, hy, self) { return this.inBounds(hx, hy) && !this.occupantAt(hx, hy, self); }

    // 半歩動かす（行動力1）。敵に触れたら攻撃
    // 戻り値: moved / attacked / contact / blocked / noap
    async tryStep(u, dx, dy, attack) {
      const nx = u.hx + dx, ny = u.hy + dy;
      if (dx) u.face = dx > 0 ? 1 : -1;
      if (!this.inBounds(nx, ny)) return 'blocked';
      const o = this.occupantAt(nx, ny, u);
      if (o) {
        if (o.side === u.side) return 'blocked';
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

    // 半歩グリッド上の最短経路（8方向・BFS）。
    // 味方の駒は通れない。attack のときは敵の駒に「ぶつかる」所までを経路に含める。
    // 目標に届かなければ、いちばん近づける所までの経路を返す
    findPath(u, thx, thy, attack) {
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
          if (!this.inBounds(nx, ny) || prev.has(k)) continue;
          const o = this.occupantAt(nx, ny, u);
          if (o && (o.side === u.side || !attack)) continue;
          prev.set(k, [x, y]);
          const m = metric(nx, ny);
          if (m < bestM - 1e-9) { bestM = m; best = [nx, ny]; }
          if (!o) q.push([nx, ny]);   // 敵の駒にぶつかる所は行き止まり
        }
      }
      const path = [];
      let cur = best;
      while (cur && !(cur[0] === u.hx && cur[1] === u.hy)) {
        path.unshift(cur);
        cur = prev.get(key(cur[0], cur[1]));
      }
      return path;
    }

    // 経路にそって1歩進む
    async stepAlong(u, thx, thy, attack) {
      if (u.hx === thx && u.hy === thy) return 'arrived';
      const path = this.findPath(u, thx, thy, attack);
      if (!path.length) return 'blocked';
      const [nx, ny] = path[0];
      const r = await this.tryStep(u, nx - u.hx, ny - u.hy, attack);
      if (r === 'contact' || r === 'blocked') return path.length === 1 ? r : 'blocked';
      return r;
    }

    // 目標（マス座標の中心）まで移動（AI用）。途中で敵に触れたら攻撃
    // opts.attack=false で攻撃しない / opts.budget で使う行動力の上限 / opts.stopAt で手前（マス）で止まる
    async moveTo(u, x, y, opts = {}) {
      const thx = clamp(Math.round(x * 2 - 1), 0, HN - 2);
      const thy = clamp(Math.round(y * 2 - 1), 0, HN - 2);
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
        // 近づけなくなったら打ち切り（その場で足踏みしない）
        if (d >= lastDist - 1e-9) { if (++stall > 3) return 'blocked'; } else stall = 0;
        lastDist = Math.min(lastDist, d);
      }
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

    // 体当たり攻撃。通常はノックバックなし・メッセージなし。
    // heavy を持つ敵はときどき「強打」になり、名前を出して相手を押し返す
    async attack(a, t) {
      a.ap = Math.max(0, a.ap - C.ATTACK_AP);
      const sx = Math.sign(t.hx - a.hx), sy = Math.sign(t.hy - a.hy);
      if (sx) a.face = sx;
      const heavy = a.heavy && Math.random() < a.heavy.chance ? a.heavy : null;
      if (heavy) {
        this.ui.showMessage(heavy.name, a.side);
        await this.wait(250);  // ため
      }
      const lunge = heavy ? 6 : 4;
      const l = Math.hypot(sx, sy) || 1;
      await this.tween(0.07, (p) => { a.ox = (sx / l) * lunge * p; a.oy = (sy / l) * lunge * p; });
      const missRate = clamp(0.05 + (t.spd - a.spd) * 0.008, 0.02, 0.22);
      this.addEffect('slash', t.px, t.py, { dur: 0.25, ang: Math.atan2(sy, sx), big: !!heavy });
      let hit = false;
      if (Math.random() < missRate) {
        this.popup(t, 'MISS', '#c8d8ff', false, true);
      } else {
        hit = true;
        const crit = Math.random() < 1 / 16;
        let dmg = this.calcPhysical(a, t, heavy ? heavy.power : 1);
        if (crit) dmg = Math.round(dmg * 1.5);
        this.damage(t, dmg, crit || !!heavy);
      }
      await this.tween(0.09, (p) => { a.ox = (sx / l) * lunge * (1 - p); a.oy = (sy / l) * lunge * (1 - p); });
      a.ox = a.oy = 0;
      // 強打だけ相手を押し返す
      if (heavy && hit && t.alive) {
        for (let i = 0; i < heavy.knock; i++) {
          const nx = t.hx + sx, ny = t.hy + sy;
          if (!this.isFree(nx, ny, t)) break;
          await this.slide(t, nx, ny, 0.06);
        }
      }
      await this.wait(heavy ? 350 : 160);
      if (heavy) this.ui.showMessage('');
    }

    damage(t, amount, crit) {
      if (!t.alive) return;
      t.hp = Math.max(0, t.hp - amount);
      t.flash = 0.25;
      this.popup(t, String(amount), crit ? '#ffe040' : '#ffffff', crit);
      if (t.hp <= 0) {
        t.alive = false;
        t.ap = 0;
        this.addEffect('poof', t.px, t.py, { dur: 0.5 });
        this.checkEnd();
      }
    }

    heal(t, amount) {
      if (!t.alive) return;
      const v = Math.min(t.maxHp - t.hp, Math.round(amount));
      t.hp += v;
      this.popup(t, String(v), '#7dffa0');
      this.addEffect('sparkle', t.px, t.py, { dur: 0.6, color: '#7dffa0' });
    }

    popup(u, text, color, big, small) {
      this.popups.push({ x: u.px, y: u.py - 18, text, color, big: !!big, small: !!small, t: 0, dur: 1.2 });
    }

    addEffect(type, x, y, o = {}) {
      this.effects.push(Object.assign({ type, x, y, t: 0, dur: 0.5 }, o));
    }

    // ---------------- 呪文 ----------------
    opponentsOf(u) { return this.units.filter((o) => o.alive && o.side !== u.side); }
    matesOf(u) { return this.units.filter((o) => o.alive && o.side === u.side); }

    spellSide(u, sp) { return sp.target === 'ally' ? u.side : (u.side === 'ally' ? 'enemy' : 'ally'); }

    // from: {x,y}（マス）から角度 ang の直線上にいる相手
    lineTargets(from, ang, sp, side) {
      const cx = Math.cos(ang), cy = Math.sin(ang);
      return this.units.filter((o) => {
        if (!o.alive || o.side !== side) return false;
        const vx = o.x - from.x, vy = o.y - from.y;
        const t = vx * cx + vy * cy;
        if (t < 0.3 || t > sp.length + 0.5) return false;
        return Math.abs(vx * cy - vy * cx) <= sp.width / 2 + 0.25;
      });
    }

    areaTargets(cx, cy, radius, side) {
      return this.units.filter((o) => o.alive && o.side === side && Math.hypot(o.x - cx, o.y - cy) <= radius + 0.25);
    }

    // target: 単体=Unit / 範囲={x,y}（マス） / 直線={ang}
    async cast(u, spellId, target) {
      const sp = MB.SPELLS[spellId];
      if (!sp || u.ap < sp.ap || !u.alive) return false;
      u.ap -= sp.ap;
      this.ui.showMessage(sp.name, u.side);
      this.addEffect('cast', u.px, u.py, { dur: 0.45, color: sp.color });
      await this.wait(450);
      const side = this.spellSide(u, sp);
      const apply = (t) => {
        if (sp.heal) this.heal(t, sp.heal * rand(0.9, 1.1) + u.str * 0.3);
        else if (sp.physical) this.damage(t, this.calcPhysical(u, t, sp.power));
        else this.damage(t, this.calcMagic(u, t, sp.power));
      };
      if (sp.type === 'single') {
        if (target && target.alive) {
          if (sp.range > 2) {
            this.addEffect('bolt', u.px, u.py, { dur: 0.25, tx: target.px, ty: target.py, color: sp.color });
            await this.wait(220);
          }
          this.addEffect('burst', target.px, target.py, { dur: 0.45, color: sp.color, r: 12 });
          apply(target);
        }
      } else if (sp.type === 'area') {
        const c = sp.range === 0 ? { x: u.x, y: u.y } : target;
        const p = toPx(c.x, c.y);
        this.addEffect('ring', p.x, p.y, { dur: 0.6, color: sp.color, r: sp.radius * CELL });
        await this.wait(200);
        this.areaTargets(c.x, c.y, sp.radius, side).forEach(apply);
      } else if (sp.type === 'line') {
        this.addEffect('beam', u.px, u.py, { dur: 0.6, color: sp.color, ang: target.ang, len: sp.length * CELL, w: sp.width * CELL * 0.8 });
        await this.wait(150);
        this.lineTargets(u, target.ang, sp, side).forEach(apply);
      }
      await this.wait(550);
      this.ui.showMessage('');
      return true;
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
      this.ui.flashMessage(it.name, 1200, 'ally');
      if (it.heal) this.heal(target, it.heal);
      if (it.revive) {
        target.alive = true;
        target.hp = Math.max(1, Math.round(target.maxHp * it.revive));
        target.ap = 0;
        target.fade = 1;
        // 重なっていたら近くの空きへ
        if (!this.isFree(target.hx, target.hy, target)) {
          let best = null;
          for (let r = 1; r < 6 && !best; r++) {
            for (const [dx, dy] of DIRS) {
              const nx = target.hx + dx * r, ny = target.hy + dy * r;
              if (this.isFree(nx, ny, target)) { best = [nx, ny]; break; }
            }
          }
          if (best) { target.hx = target.rx = best[0]; target.hy = target.ry = best[1]; }
        }
        this.addEffect('sparkle', target.px, target.py, { dur: 0.8, color: '#fff7a0' });
        this.popup(target, 'ふっかつ', '#fff7a0', false, true);
      }
      if (it.damage) {
        const p = toPx(target.x, target.y);
        this.addEffect('bolt', u.px, u.py, { dur: 0.2, tx: p.x, ty: p.y, color: '#ffb040' });
        this.addEffect('ring', p.x, p.y, { dur: 0.6, color: '#ff8030', r: it.radius * CELL });
        this.areaTargets(target.x, target.y, it.radius, 'enemy').forEach((t) => this.damage(t, Math.round(it.damage * rand(0.9, 1.1))));
      }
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
      let best = null, bd = 9;
      this.units.forEach((u) => {
        if (!pred(u)) return;
        if (Math.abs(x - u.x) > 0.55 || y < u.y - 1.05 || y > u.y + 0.55) return;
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
        return this.unitAt(x, y, (o) => !o.alive && o.side === 'ally');
      }
      if (t.kind === 'point') {
        const p = { x: clamp(x, 0, N), y: clamp(y, 0, N) };
        return this.inRange(t, p) ? p : null;
      }
      if (t.kind === 'direction') {
        return { ang: Math.atan2(y - t.from.y, x - t.from.x) };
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
        // クリックした駒（敵）がいればそこへ、なければクリック位置へ
        const foe = this.unitAt(x, y, (o) => o.alive && o.side === 'enemy');
        const hx = foe ? foe.hx : clamp(Math.round(x * 2 - 1), 0, HN - 2);
        const hy = foe ? foe.hy : clamp(Math.round(y * 2 - 1), 0, HN - 2);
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
      g.drawImage(this.bg, 0, 0);
      g.setTransform(S, 0, 0, S, 0, 0);

      // 主人公の移動できる範囲（半歩8方向なので四角）
      if (this.player && !this.targeting) {
        const u = this.player.u;
        const r = Math.floor(u.ap);
        if (r > 0) {
          const x0 = Math.max(0, u.hx - r) * HALF, y0 = Math.max(0, u.hy - r) * HALF + TOP;
          const x1 = (Math.min(HN - 2, u.hx + r) + 2) * HALF, y1 = (Math.min(HN - 2, u.hy + r) + 2) * HALF + TOP;
          g.fillStyle = 'rgba(80,120,255,0.10)';
          g.fillRect(x0, y0, x1 - x0, y1 - y0);
          g.strokeStyle = 'rgba(140,170,255,0.55)';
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

      // 駒（下にいるものほど手前）
      const list = this.units.slice().sort((a, b) => a.ry - b.ry);
      for (const u of list) this.renderUnit(g, u);

      for (const e of this.effects) this.renderEffect(g, e);

      // ダメージ数字
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const p of this.popups) {
        const k = p.t / p.dur;
        const bounce = k < 0.25 ? -Math.sin((k / 0.25) * Math.PI) * 8 : (k < 0.4 ? -Math.sin(((k - 0.25) / 0.15) * Math.PI) * 3 : 0);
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

    renderUnit(g, u) {
      if (!u.alive && u.side === 'enemy' && u.fade <= 0) return;
      // 駒の足元（マスの下端）に合わせて描く
      const left = Math.round(u.rx * HALF + u.ox);
      const bottom = Math.round((u.ry + 2) * HALF + TOP + u.oy);
      let mode = 'normal';
      if (!u.alive) mode = 'gray';
      else if (u.flash > 0 && Math.floor(u.flash * 30) % 2 === 0) mode = 'flash';
      const spr = MB.Sprites.get(u.sprite, mode);
      // 歩くたびに1ドット上下
      const bob = u.alive && (u.rx !== u.hx || u.ry !== u.hy) && u.steps % 2 ? -1 : 0;
      g.save();
      if (!u.alive) g.globalAlpha = u.side === 'enemy' ? Math.max(0, u.fade) : 0.7;
      if (!u.alive && u.side === 'ally') {
        // 倒れた味方は横に寝かせる
        g.translate(left + 8, bottom - 6);
        g.rotate(Math.PI / 2);
        g.drawImage(spr, -12, -8);
      } else {
        g.translate(left + 8, bottom - 24 + bob);
        if (u.face < 0) g.scale(-1, 1);
        g.drawImage(spr, -8, 0);
      }
      g.restore();
      if (!u.alive) return;
      // 行動中カーソル＋残り行動力
      if (u === this.current) {
        const cx = left + 8;
        const cy = bottom - 28 + Math.round(Math.sin(this.time * 8) * 1.5);
        g.fillStyle = u.side === 'ally' ? '#ffffff' : '#ff8080';
        g.beginPath(); g.moveTo(cx - 3, cy); g.lineTo(cx + 3, cy); g.lineTo(cx, cy + 4); g.closePath(); g.fill();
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

    renderTargeting(g) {
      const t = this.targeting;
      if (!t) return;
      const f = toPx(t.from.x, t.from.y);
      g.save();
      if (t.range != null && t.range > 0) {
        g.fillStyle = 'rgba(255,255,160,0.10)';
        g.strokeStyle = 'rgba(255,255,160,0.7)';
        g.setLineDash([2, 2]);
        g.lineWidth = 0.75;
        g.beginPath(); g.arc(f.x, f.y, t.range * CELL, 0, Math.PI * 2); g.fill(); g.stroke();
      }
      g.setLineDash([]);
      const m = this.mouse;
      if (t.kind === 'direction') {
        const ang = Math.atan2(m.y - t.from.y, m.x - t.from.x);
        g.translate(f.x, f.y); g.rotate(ang);
        const w = t.width * CELL;
        g.fillStyle = 'rgba(255,240,120,0.22)';
        g.fillRect(0, -w / 2, t.length * CELL, w);
        g.strokeStyle = 'rgba(255,240,120,0.8)';
        g.lineWidth = 0.75;
        g.strokeRect(0, -w / 2, t.length * CELL, w);
        g.setTransform(S, 0, 0, S, 0, 0);
        this.lineTargets(t.from, ang, t.sp, 'enemy').forEach((o) => this.markUnit(g, o));
      } else if (t.kind === 'point' && m.inside) {
        const p = toPx(m.x, m.y);
        g.strokeStyle = 'rgba(255,180,120,0.9)';
        g.fillStyle = 'rgba(255,180,120,0.2)';
        g.lineWidth = 0.75;
        g.beginPath(); g.arc(p.x, p.y, t.radius * CELL, 0, Math.PI * 2); g.fill(); g.stroke();
        this.areaTargets(m.x, m.y, t.radius, t.side || 'enemy').forEach((o) => this.markUnit(g, o));
      } else {
        const pred = t.kind === 'enemyUnit' ? (o) => o.alive && o.side === 'enemy'
          : t.kind === 'allyUnit' ? (o) => o.alive && o.side === 'ally'
          : (o) => !o.alive && o.side === 'ally';
        this.units.filter(pred).forEach((o) => { if (this.inRange(t, o)) this.markUnit(g, o, '#fff59a'); });
        if (m.inside) {
          const h = this.unitAt(m.x, m.y, pred);
          if (h) this.markUnit(g, h, '#ffffff', true);
        }
      }
      g.restore();
    }

    // 駒のマスを枠で示す
    markUnit(g, o, color = '#ffe060', strong) {
      g.strokeStyle = color;
      g.lineWidth = strong ? 1.25 : 0.75;
      const pad = strong ? 0 : Math.sin(this.time * 10) * 0.75;
      g.strokeRect(o.rx * HALF + 0.5 - pad, o.ry * HALF + TOP + 0.5 - pad, CELL - 1 + pad * 2, CELL - 1 + pad * 2);
    }

    renderEffect(g, e) {
      const k = e.t / e.dur;
      g.save();
      switch (e.type) {
        case 'slash': {
          g.translate(e.x, e.y - 4);
          g.rotate(e.ang);
          g.strokeStyle = e.big ? `rgba(255,200,120,${1 - k})` : `rgba(255,255,255,${1 - k})`;
          g.lineWidth = e.big ? 2.5 : 1.5;
          g.beginPath(); g.arc(-4, 0, e.big ? 11 : 8, -1.1 + k, 1.1 - k * 0.3); g.stroke();
          break;
        }
        case 'cast': {
          g.globalAlpha = 1 - k;
          g.fillStyle = e.color;
          for (let i = 0; i < 6; i++) {
            const a = i / 6 * Math.PI * 2 + k * 4;
            const r = 14 * (1 - k) + 2;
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
          for (let i = 0; i < 5; i++) {
            const sx = e.x + Math.sin(i * 2.1 + k * 6) * 6;
            const sy = e.y - 2 - k * 16 - i * 2;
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
