// =============================================================
// mBattle - バトルエンジン
//  ・盤上の駒（ユニット）が自由に移動し、敵味方が接触すると攻撃
//  ・行動力（AP）を消費して移動・攻撃・呪文・アイテム
//  ・素早さ順に1体ずつ行動。主人公だけプレイヤー操作、他はAI
// =============================================================
(function () {
  const C = MB.CONST;
  const R = C.RADIUS;
  const S = C.SCALE;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  MB.util = { rand, clamp, dist };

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
      this.dir = side === 'ally' ? 'up' : 'down';   // 味方は後ろ姿、敵は正面
      this.x = 0; this.y = 0;
      this.alive = true;
      this.face = 1;
      this.ox = 0; this.oy = 0;   // 演出用のずれ
      this.flash = 0;
      this.fade = 1;
      this.walk = 0;
    }
    get hpRate() { return this.hp / this.maxHp; }
  }

  class Battle {
    constructor(config, canvas, ui) {
      this.cfg = config;
      this.canvas = canvas;
      canvas.width = C.FIELD_W * S;
      canvas.height = C.FIELD_H * S;
      this.ctx = canvas.getContext('2d');
      this.ui = ui;
      this.units = [];
      this.obstacles = [];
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
      this.mouse = { x: 0, y: 0, inside: false };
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
      const W = C.FIELD_W, H = C.FIELD_H;
      // 味方：下側に横並び（互い違い）
      allies.forEach((u, i) => {
        u.x = (W / (allies.length + 1)) * (i + 1) + rand(-3, 3);
        u.y = H - 22 - (i % 2) * 14 + rand(-2, 2);
      });
      // 敵：上側に横並び（多ければ複数列）
      const perRow = Math.min(6, Math.max(1, Math.ceil(enemies.length / Math.ceil(enemies.length / 6))));
      enemies.forEach((u, i) => {
        const row = Math.floor(i / perRow);
        const inRow = Math.min(perRow, enemies.length - row * perRow);
        const col = i % perRow;
        u.x = (W / (inRow + 1)) * (col + 1) + rand(-4, 4);
        u.y = 24 + row * 24 + (col % 2) * 6 + rand(-2, 2);
      });
      if (this.cfg.obstacles) {
        const top = 24 + Math.ceil(enemies.length / perRow) * 24 + 14;
        let tries = 0;
        const want = 4 + Math.floor(Math.random() * 3);
        while (this.obstacles.length < want && tries++ < 300) {
          const ob = {
            x: rand(16, W - 16), y: rand(Math.max(70, top), H - 62), r: 7,
            kind: Math.random() < 0.5 ? 'rock' : 'bush',
          };
          const clash = this.obstacles.some((o) => Math.hypot(o.x - ob.x, o.y - ob.y) < 34) ||
            this.units.some((u) => Math.hypot(u.x - ob.x, u.y - ob.y) < 26);
          if (!clash) this.obstacles.push(ob);
        }
      }
    }

    buildBackground() {
      const bg = document.createElement('canvas');
      bg.width = C.FIELD_W * S; bg.height = C.FIELD_H * S;
      const g = bg.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.scale(S, S);
      g.fillStyle = '#3f8a3a';
      g.fillRect(0, 0, C.FIELD_W, C.FIELD_H);
      // 市松の草タイル
      for (let ty = 0; ty < C.FIELD_H; ty += 16) {
        for (let tx = 0; tx < C.FIELD_W; tx += 16) {
          if (((tx + ty) / 16) % 2 === 0) {
            g.fillStyle = '#3a8236';
            g.fillRect(tx, ty, 16, 16);
          }
        }
      }
      // 草のぽつぽつ
      for (let i = 0; i < 360; i++) {
        const x = Math.floor(rand(0, C.FIELD_W)), y = Math.floor(rand(0, C.FIELD_H));
        g.fillStyle = Math.random() < 0.6 ? '#5aa84e' : '#2c6a2a';
        g.fillRect(x, y, 1, 2);
      }
      for (let i = 0; i < 24; i++) {
        const x = Math.floor(rand(0, C.FIELD_W)), y = Math.floor(rand(0, C.FIELD_H));
        g.fillStyle = Math.random() < 0.5 ? '#f4e870' : '#ffffff';
        g.fillRect(x, y, 1, 1);
      }
      // 土の道
      g.fillStyle = 'rgba(150,110,60,0.35)';
      for (let y = 0; y < C.FIELD_H; y += 2) {
        const x = C.FIELD_W / 2 + Math.sin(y / 46) * 22;
        g.fillRect(x - 7, y, 14, 2);
      }
      this.obstacles.forEach((o) => {
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.beginPath(); g.ellipse(o.x, o.y + 5, 8, 3, 0, 0, Math.PI * 2); g.fill();
        g.drawImage(MB.Sprites.get(o.kind), Math.round(o.x - 8), Math.round(o.y - 10));
      });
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
      return {
        x: ((e.clientX - r.left) / r.width) * C.FIELD_W,
        y: ((e.clientY - r.top) / r.height) * C.FIELD_H,
      };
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
        this.order = order;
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
        const dt = await this.frame();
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
        } else if (P.moveTarget) {
          dx = P.moveTarget.x - u.x; dy = P.moveTarget.y - u.y;
          if (Math.hypot(dx, dy) < 1) { P.moveTarget = null; dx = dy = 0; }
        }
        if ((dx || dy) && u.ap > 0.05) {
          let step = Math.min(C.MOVE_SPEED * dt, u.ap / C.AP_PER_PX);
          if (P.moveTarget) step = Math.min(step, Math.hypot(dx, dy));
          let r = this.stepUnit(u, dx, dy, step);
          if (r.contact && r.contact.side !== u.side) {
            P.moveTarget = null;
            if (u.ap >= C.ATTACK_AP) {
              P.busy = true;
              await this.attack(u, r.contact);
              P.busy = false;
            } else {
              this.ui.flashMessage('行動力が足りない', 900, 'warn');
              this.keys = {};
            }
          } else if (r.contact || r.blocked) {
            // 障害物や味方に沿ってすべる
            const ang = Math.atan2(dy, dx);
            let slid = false;
            for (const a of [0.7, -0.7, 1.3, -1.3]) {
              const rr = this.stepUnit(u, Math.cos(ang + a), Math.sin(ang + a), step * 0.8);
              if (rr.moved) { slid = true; break; }
            }
            if (!slid && P.moveTarget) P.moveTarget = null;
          }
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
    isFree(x, y, self) {
      if (x < R || y < R || x > C.FIELD_W - R || y > C.FIELD_H - R) return false;
      if (this.obstacles.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + R)) return false;
      return !this.units.some((o) => o !== self && o.alive && Math.hypot(o.x - x, o.y - y) < R * 2);
    }

    // 1ステップ移動。接触したユニットか、ふさがれたかを返す
    stepUnit(u, dx, dy, step, noAp) {
      const l = Math.hypot(dx, dy);
      if (l < 1e-6 || step <= 0) return { moved: 0 };
      dx /= l; dy /= l;
      if (Math.abs(dx) > 0.35) u.face = dx > 0 ? 1 : -1;
      const nx = clamp(u.x + dx * step, R, C.FIELD_W - R);
      const ny = clamp(u.y + dy * step, R, C.FIELD_H - R);
      for (const o of this.units) {
        if (o === u || !o.alive) continue;
        const nd = Math.hypot(nx - o.x, ny - o.y);
        if (nd < R * 2 && nd < Math.hypot(u.x - o.x, u.y - o.y)) return { contact: o, moved: 0 };
      }
      for (const o of this.obstacles) {
        const nd = Math.hypot(nx - o.x, ny - o.y);
        if (nd < R + o.r && nd < Math.hypot(u.x - o.x, u.y - o.y)) return { blocked: true, moved: 0 };
      }
      const moved = Math.hypot(nx - u.x, ny - u.y);
      if (moved < 0.001) return { blocked: true, moved: 0 };
      u.x = nx; u.y = ny;
      u.walk += moved;
      if (!noAp) u.ap = Math.max(0, u.ap - moved * C.AP_PER_PX);
      return { moved };
    }

    // 目的地まで移動（AI用）。途中で敵に触れたら攻撃する
    // opts.attack=false で攻撃しない / opts.budget で使うAPの上限 / opts.stopAt で手前で止まる
    async moveTo(u, tx, ty, opts = {}) {
      const startAp = u.ap;
      const stopAt = opts.stopAt || 0.6;
      const bias = Math.random() < 0.5 ? 1 : -1;
      let stuck = 0, detour = null;
      tx = clamp(tx, R, C.FIELD_W - R);
      ty = clamp(ty, R, C.FIELD_H - R);
      while (true) {
        if (!u.alive || this.over) return 'abort';
        const d = Math.hypot(tx - u.x, ty - u.y);
        if (d <= stopAt) return 'arrived';
        if (u.ap < 0.05) return 'noap';
        const spent = startAp - u.ap;
        if (opts.budget != null && spent >= opts.budget - 0.01) return 'budget';
        const dt = await this.frame();
        if (!u.alive || this.over) return 'abort';
        let step = Math.min(d - stopAt + 0.05, C.MOVE_SPEED * dt, u.ap / C.AP_PER_PX);
        if (opts.budget != null) step = Math.min(step, (opts.budget - (startAp - u.ap)) / C.AP_PER_PX);
        if (step <= 0) return 'budget';
        let dx = tx - u.x, dy = ty - u.y;
        if (detour) {
          dx = detour.dx; dy = detour.dy;
          detour.left -= step;
          if (detour.left <= 0) detour = null;
        }
        let r = this.stepUnit(u, dx, dy, step);
        if (r.contact) {
          if (r.contact.side !== u.side && opts.attack !== false) {
            if (u.ap >= C.ATTACK_AP) {
              await this.attack(u, r.contact);
              return 'attacked';
            }
            return 'noap';
          }
          r = { blocked: true };
        }
        if (r.blocked) {
          detour = null;
          if (++stuck > 45) return 'blocked';
          const base = Math.atan2(dy, dx);
          let ok = false;
          for (const a of [0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.5, -2.5]) {
            const ang = base + a * bias;
            const rr = this.stepUnit(u, Math.cos(ang), Math.sin(ang), step);
            if (rr.moved) {
              detour = { dx: Math.cos(ang), dy: Math.sin(ang), left: 8 };
              ok = true;
              break;
            }
          }
          if (!ok) return 'blocked';
        } else if (stuck > 0) {
          stuck -= 0.5;
        }
      }
    }

    // ---------------- 攻撃・ダメージ ----------------
    calcPhysical(a, t, power = 1) {
      let base = a.str * 2 - t.def;
      base = Math.max(base, a.str * 0.3);
      return Math.max(1, Math.round(base * power * rand(0.875, 1.125)));
    }

    calcMagic(a, t, power) {
      const base = (a.str + 14) * 2 - t.def * 0.5;
      return Math.max(1, Math.round(base * power * rand(0.9, 1.1)));
    }

    // 体当たり攻撃。通常はノックバックなし（接触したまま）。
    // heavy を持つ敵はときどき「強打」になり、相手を少し押し返す
    async attack(a, t) {
      a.ap = Math.max(0, a.ap - C.ATTACK_AP);
      const dx = t.x - a.x, dy = t.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      const ux = dx / l, uy = dy / l;
      if (Math.abs(ux) > 0.25) a.face = ux > 0 ? 1 : -1;
      const heavy = a.heavy && Math.random() < a.heavy.chance ? a.heavy : null;
      this.ui.flashMessage(heavy ? `${a.name}の ${heavy.name}！` : `${a.name}の こうげき`, 750, a.side);
      const lunge = heavy ? 6 : 4;
      if (heavy) await this.wait(180);  // ため
      await this.tween(0.08, (p) => { a.ox = ux * lunge * p; a.oy = uy * lunge * p; });
      const missRate = clamp(0.05 + (t.spd - a.spd) * 0.008, 0.02, 0.22);
      this.addEffect('slash', t.x, t.y, { dur: 0.25, ang: Math.atan2(uy, ux), big: !!heavy });
      let hit = false;
      if (Math.random() < missRate) {
        this.popup(t.x, t.y - 16, 'MISS', '#c8d8ff', false, true);
      } else {
        hit = true;
        const crit = Math.random() < 1 / 16;
        let dmg = this.calcPhysical(a, t, heavy ? heavy.power : 1);
        if (crit) dmg = Math.round(dmg * 1.5);
        this.damage(t, dmg, crit || !!heavy);
      }
      await this.tween(0.1, (p) => { a.ox = ux * lunge * (1 - p); a.oy = uy * lunge * (1 - p); });
      a.ox = a.oy = 0;
      // 強打だけ相手を押し返す
      if (heavy && hit && t.alive) {
        let left = heavy.knock;
        while (left > 0) {
          const dt = await this.frame();
          const step = Math.min(left, 110 * dt);
          const r = this.stepUnit(t, ux, uy, step, true);
          if (!r.moved) break;
          left -= step;
        }
      }
      await this.wait(200);
    }

    damage(t, amount, crit) {
      if (!t.alive) return;
      t.hp = Math.max(0, t.hp - amount);
      t.flash = 0.25;
      this.popup(t.x, t.y - 16, String(amount), crit ? '#ffe040' : '#ffffff', crit);
      if (t.hp <= 0) {
        t.alive = false;
        t.ap = 0;
        this.addEffect('poof', t.x, t.y, { dur: 0.5 });
        this.checkEnd();
      }
    }

    heal(t, amount) {
      if (!t.alive) return;
      const v = Math.min(t.maxHp - t.hp, Math.round(amount));
      t.hp += v;
      this.popup(t.x, t.y - 16, String(v), '#7dffa0');
      this.addEffect('sparkle', t.x, t.y, { dur: 0.6, color: '#7dffa0' });
    }

    popup(x, y, text, color, big, small) {
      this.popups.push({ x, y, text, color, big: !!big, small: !!small, t: 0, dur: 1.2 });
    }

    addEffect(type, x, y, o = {}) {
      this.effects.push(Object.assign({ type, x, y, t: 0, dur: 0.5 }, o));
    }

    // ---------------- 呪文 ----------------
    opponentsOf(u) { return this.units.filter((o) => o.alive && o.side !== u.side); }
    matesOf(u) { return this.units.filter((o) => o.alive && o.side === u.side); }

    spellSide(u, sp) { return sp.target === 'ally' ? u.side : (u.side === 'ally' ? 'enemy' : 'ally'); }

    lineTargets(from, ang, sp, side) {
      const cx = Math.cos(ang), cy = Math.sin(ang);
      return this.units.filter((o) => {
        if (!o.alive || o.side !== side) return false;
        const vx = o.x - from.x, vy = o.y - from.y;
        const t = vx * cx + vy * cy;
        if (t < 0 || t > sp.length + R) return false;
        return Math.abs(vx * cy - vy * cx) <= sp.width / 2 + R;
      });
    }

    areaTargets(cx, cy, radius, side) {
      return this.units.filter((o) => o.alive && o.side === side && Math.hypot(o.x - cx, o.y - cy) <= radius + R * 0.5);
    }

    // target: 単体=Unit / 範囲={x,y} / 直線={ang}
    async cast(u, spellId, target) {
      const sp = MB.SPELLS[spellId];
      if (!sp || u.ap < sp.ap || !u.alive) return false;
      u.ap -= sp.ap;
      this.ui.showMessage(sp.name, u.side);
      this.addEffect('cast', u.x, u.y, { dur: 0.45, color: sp.color });
      await this.wait(450);
      const side = this.spellSide(u, sp);
      const apply = (t) => {
        if (sp.heal) this.heal(t, sp.heal * rand(0.9, 1.1) + u.str * 0.4);
        else if (sp.physical) this.damage(t, this.calcPhysical(u, t, sp.power));
        else this.damage(t, this.calcMagic(u, t, sp.power));
      };
      if (sp.type === 'single') {
        if (target && target.alive) {
          if (sp.range > 40) {
            this.addEffect('bolt', u.x, u.y, { dur: 0.25, tx: target.x, ty: target.y, color: sp.color });
            await this.wait(220);
          }
          this.addEffect('burst', target.x, target.y, { dur: 0.45, color: sp.color, r: 12 });
          apply(target);
        }
      } else if (sp.type === 'area') {
        const c = sp.range === 0 ? { x: u.x, y: u.y } : target;
        this.addEffect('ring', c.x, c.y, { dur: 0.6, color: sp.color, r: sp.radius });
        await this.wait(200);
        this.areaTargets(c.x, c.y, sp.radius, side).forEach(apply);
      } else if (sp.type === 'line') {
        this.addEffect('beam', u.x, u.y, { dur: 0.6, color: sp.color, ang: target.ang, len: sp.length, w: sp.width });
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
        // 重なっていたら少しずらす
        for (let i = 0; i < 30 && !this.isFree(target.x, target.y, target); i++) {
          target.x = clamp(target.x + rand(-6, 6), R, C.FIELD_W - R);
          target.y = clamp(target.y + rand(-6, 6), R, C.FIELD_H - R);
        }
        this.addEffect('sparkle', target.x, target.y, { dur: 0.8, color: '#fff7a0' });
        this.popup(target.x, target.y - 16, 'ふっかつ', '#fff7a0', false, true);
      }
      if (it.damage) {
        this.addEffect('bolt', u.x, u.y, { dur: 0.2, tx: target.x, ty: target.y, color: '#ffb040' });
        this.addEffect('ring', target.x, target.y, { dur: 0.6, color: '#ff8030', r: it.radius });
        this.areaTargets(target.x, target.y, it.radius, 'enemy').forEach((t) => this.damage(t, Math.round(it.damage * rand(0.9, 1.1))));
      }
      return true;
    }

    // ---------------- 対象選択 ----------------
    // kind: enemyUnit / allyUnit / deadAlly / point / direction / self
    beginTargeting(t) {
      this.targeting = t;
      this.ui.showMessage(t.prompt || '');
    }

    cancelTargeting() {
      if (!this.targeting) return;
      const cb = this.targeting.onCancel;
      this.targeting = null;
      this.ui.showMessage('');
      if (cb) cb();
    }

    unitAt(x, y, pred) {
      let best = null, bd = 12;
      this.units.forEach((u) => {
        if (!pred(u)) return;
        const d = Math.hypot(u.x - x, u.y - 3 - y);
        if (d < bd) { bd = d; best = u; }
      });
      return best;
    }

    // 対象選択の判定。成功なら対象を返す
    resolveTarget(x, y) {
      const t = this.targeting;
      const from = t.from;
      const inRange = (p) => t.range == null || Math.hypot(p.x - from.x, p.y - from.y) <= t.range + R;
      if (t.kind === 'enemyUnit') {
        const u = this.unitAt(x, y, (o) => o.alive && o.side === 'enemy');
        return u && inRange(u) ? u : null;
      }
      if (t.kind === 'allyUnit') {
        const u = this.unitAt(x, y, (o) => o.alive && o.side === 'ally');
        return u && inRange(u) ? u : null;
      }
      if (t.kind === 'deadAlly') {
        const u = this.unitAt(x, y, (o) => !o.alive && o.side === 'ally');
        return u || null;
      }
      if (t.kind === 'point') {
        const p = { x: clamp(x, 0, C.FIELD_W), y: clamp(y, 0, C.FIELD_H) };
        return inRange(p) ? p : null;
      }
      if (t.kind === 'direction') {
        return { ang: Math.atan2(y - from.y, x - from.x) };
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
      if (this.player && !this.player.busy && !this.ui.menuOpen) {
        this.player.moveTarget = { x, y };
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

      // 主人公の移動可能範囲
      if (this.player && !this.targeting && !this.player.busy) {
        const u = this.player.u;
        const r = u.ap / C.AP_PER_PX;
        if (r > 2) {
          g.save();
          g.strokeStyle = 'rgba(255,255,255,0.45)';
          g.setLineDash([3, 3]);
          g.lineDashOffset = -this.time * 8;
          g.lineWidth = 1;
          g.beginPath(); g.arc(u.x, u.y, r, 0, Math.PI * 2); g.stroke();
          g.restore();
        }
        if (this.player.moveTarget) {
          const m = this.player.moveTarget;
          g.strokeStyle = '#fff';
          g.lineWidth = 1;
          g.strokeRect(Math.round(m.x) - 2.5, Math.round(m.y) - 2.5, 5, 5);
        }
      }
      this.renderTargeting(g);

      // ユニット（y順）
      const list = this.units.slice().sort((a, b) => a.y - b.y);
      for (const u of list) this.renderUnit(g, u);

      // エフェクト
      for (const e of this.effects) this.renderEffect(g, e);

      // ダメージ数字
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const p of this.popups) {
        const k = p.t / p.dur;
        // 跳ねてから少し止まって消える
        const bounce = k < 0.25 ? -Math.sin((k / 0.25) * Math.PI) * 9 : (k < 0.4 ? -Math.sin(((k - 0.25) / 0.15) * Math.PI) * 3 : 0);
        const alpha = k > 0.8 ? 1 - (k - 0.8) / 0.2 : 1;
        const size = p.big ? 17 : (p.small ? 10 : 13);
        const py = Math.max(size * 0.6, p.y + bounce);
        g.globalAlpha = alpha;
        g.font = `${size}px "DotGothic16", monospace`;
        g.lineJoin = 'round';
        g.lineWidth = 3.2;
        g.strokeStyle = '#000';
        g.strokeText(p.text, p.x, py);
        g.fillStyle = p.color;
        g.fillText(p.text, p.x, py);
        g.globalAlpha = 1;
      }
    }

    renderUnit(g, u) {
      if (!u.alive && u.side === 'enemy' && u.fade <= 0) return;
      const x = Math.round(u.x + u.ox), y = Math.round(u.y + u.oy);
      // 影
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.beginPath(); g.ellipse(x, y + 5, 6, 2.5, 0, 0, Math.PI * 2); g.fill();
      let mode = 'normal';
      if (!u.alive) mode = 'gray';
      else if (u.flash > 0 && Math.floor(u.flash * 30) % 2 === 0) mode = 'flash';
      const spr = MB.Sprites.get(u.sprite, mode, u.dir);
      // 歩きの上下ゆれ
      const bob = u.alive && (u === this.current) ? Math.round(Math.sin(u.walk * 0.5)) : 0;
      g.save();
      if (!u.alive) g.globalAlpha = u.side === 'enemy' ? Math.max(0, u.fade) : 0.6;
      g.translate(x, y - 10 + bob);
      if (u.face < 0) g.scale(-1, 1);
      if (!u.alive && u.side === 'ally') g.rotate(Math.PI / 2);
      g.drawImage(spr, -8, -6);
      g.restore();
      if (!u.alive) return;
      // HPバー
      const w = 12;
      g.fillStyle = '#000';
      g.fillRect(x - w / 2 - 0.5, y + 6, w + 1, 2);
      const rate = u.hpRate;
      g.fillStyle = rate > 0.5 ? '#50e070' : rate > 0.25 ? '#f0d040' : '#f04040';
      g.fillRect(x - w / 2, y + 6.5, Math.max(0.5, w * rate), 1);
      // 行動中カーソル
      if (u === this.current) {
        const cy = y - 22 + Math.round(Math.sin(this.time * 8) * 1.5);
        g.fillStyle = u.side === 'ally' ? '#ffffff' : '#ff8080';
        g.beginPath(); g.moveTo(x - 3, cy); g.lineTo(x + 3, cy); g.lineTo(x, cy + 4); g.closePath(); g.fill();
        g.strokeStyle = '#000'; g.lineWidth = 0.5; g.stroke();
        // 行動力（頭上の数字）
        g.font = '8px "DotGothic16", monospace';
        g.textAlign = 'center';
        g.lineWidth = 2; g.strokeStyle = '#000';
        const s = String(Math.floor(u.ap));
        g.strokeText(s, x, cy - 6);
        g.fillStyle = '#9fe0ff';
        g.fillText(s, x, cy - 6);
      }
    }

    renderTargeting(g) {
      const t = this.targeting;
      if (!t) return;
      const f = t.from;
      g.save();
      if (t.range != null && t.range > 0) {
        g.fillStyle = 'rgba(255,255,160,0.10)';
        g.strokeStyle = 'rgba(255,255,160,0.7)';
        g.setLineDash([2, 2]);
        g.lineWidth = 1;
        g.beginPath(); g.arc(f.x, f.y, t.range, 0, Math.PI * 2); g.fill(); g.stroke();
      }
      g.setLineDash([]);
      const m = this.mouse;
      if (t.kind === 'direction') {
        const ang = Math.atan2(m.y - f.y, m.x - f.x);
        g.translate(f.x, f.y); g.rotate(ang);
        g.fillStyle = 'rgba(255,240,120,0.25)';
        g.fillRect(0, -t.width / 2, t.length, t.width);
        g.strokeStyle = 'rgba(255,240,120,0.8)';
        g.strokeRect(0, -t.width / 2, t.length, t.width);
        g.setTransform(S, 0, 0, S, 0, 0);
        this.lineTargets(f, ang, t.sp, 'enemy').forEach((o) => this.markUnit(g, o));
      } else if (t.kind === 'point' && m.inside) {
        g.strokeStyle = 'rgba(255,180,120,0.9)';
        g.fillStyle = 'rgba(255,180,120,0.2)';
        g.beginPath(); g.arc(m.x, m.y, t.radius, 0, Math.PI * 2); g.fill(); g.stroke();
        this.areaTargets(m.x, m.y, t.radius, t.side || 'enemy').forEach((o) => this.markUnit(g, o));
      } else {
        const pred = t.kind === 'enemyUnit' ? (o) => o.alive && o.side === 'enemy'
          : t.kind === 'allyUnit' ? (o) => o.alive && o.side === 'ally'
          : (o) => !o.alive && o.side === 'ally';
        this.units.filter(pred).forEach((o) => {
          const ok = t.range == null || Math.hypot(o.x - f.x, o.y - f.y) <= t.range + R;
          if (ok) this.markUnit(g, o, '#fff59a');
        });
        if (m.inside) {
          const h = this.unitAt(m.x, m.y, pred);
          if (h) this.markUnit(g, h, '#ffffff', true);
        }
      }
      g.restore();
    }

    markUnit(g, o, color = '#ffe060', strong) {
      g.strokeStyle = color;
      g.lineWidth = strong ? 1.5 : 1;
      const s = strong ? 11 : 9 + Math.sin(this.time * 10);
      g.strokeRect(Math.round(o.x) - s + 0.5, Math.round(o.y) - s - 3.5, s * 2, s * 2);
    }

    renderEffect(g, e) {
      const k = e.t / e.dur;
      g.save();
      switch (e.type) {
        case 'slash': {
          g.translate(e.x, e.y - 3);
          g.rotate(e.ang);
          g.strokeStyle = e.big ? `rgba(255,200,120,${1 - k})` : `rgba(255,255,255,${1 - k})`;
          g.lineWidth = e.big ? 2.5 : 1.5;
          g.beginPath(); g.arc(-4, 0, e.big ? 10 : 7, -1.1 + k, 1.1 - k * 0.3); g.stroke();
          break;
        }
        case 'cast': {
          g.strokeStyle = e.color;
          g.globalAlpha = 1 - k;
          for (let i = 0; i < 6; i++) {
            const a = i / 6 * Math.PI * 2 + k * 4;
            const r = 14 * (1 - k) + 2;
            g.fillStyle = e.color;
            g.fillRect(Math.round(e.x + Math.cos(a) * r), Math.round(e.y - 3 + Math.sin(a) * r), 2, 2);
          }
          break;
        }
        case 'bolt': {
          const p = Math.min(1, k * 1.2);
          const x = e.x + (e.tx - e.x) * p, y = e.y + (e.ty - e.y) * p;
          g.fillStyle = e.color;
          g.beginPath(); g.arc(x, y - 3, 2.5, 0, Math.PI * 2); g.fill();
          break;
        }
        case 'burst': {
          g.globalAlpha = 1 - k;
          g.fillStyle = e.color;
          g.beginPath(); g.arc(e.x, e.y - 3, e.r * (0.3 + k), 0, Math.PI * 2); g.fill();
          g.fillStyle = '#fff';
          g.beginPath(); g.arc(e.x, e.y - 3, e.r * 0.4 * (1 - k), 0, Math.PI * 2); g.fill();
          break;
        }
        case 'ring': {
          g.globalAlpha = 0.8 * (1 - k);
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
          g.translate(e.x, e.y - 3);
          g.rotate(e.ang);
          g.globalAlpha = (1 - k) * fl;
          g.fillStyle = e.color;
          g.fillRect(0, -e.w / 2, e.len * grow, e.w);
          g.fillStyle = '#fff';
          g.fillRect(0, -e.w / 6, e.len * grow, e.w / 3);
          break;
        }
        case 'aim': {
          g.translate(e.x, e.y - 3);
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
            g.beginPath(); g.arc(e.x + Math.cos(a) * k * 10, e.y - 3 + Math.sin(a) * k * 8, 2.5 * (1 - k) + 0.5, 0, Math.PI * 2); g.fill();
          }
          break;
        }
      }
      g.restore();
    }
  }

  MB.Battle = Battle;
  MB.Unit = Unit;
})();
