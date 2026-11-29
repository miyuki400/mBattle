// =============================================================
// mBattle - AI
//  わざと「あいまい」に動く：
//   ・行動力をギリギリまで使い切らずにターンを終えることがある
//   ・ヒット＆アウェイで無駄に下がる / 気まぐれにうろつく
//   ・直線呪文を撃つときは横に動いて「射程をはかる」
//  敵の方が味方よりあいまいさが大きい
// =============================================================
(function () {
  const C = MB.CONST;
  const R = C.RADIUS;
  const { rand, dist, clamp } = MB.util;
  const CONTACT = R * 2;

  const nearest = (u, list) => list.reduce((m, o) => (!m || dist(u, o) < dist(u, m) ? o : m), null);
  const weakest = (list) => list.reduce((m, o) => (!m || o.hpRate < m.hpRate ? o : m), null);
  const chance = (p) => Math.random() < p;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // 自分のターン中の狙いを決める（毎回ブレすぎないよう保持）
  function chooseTarget(b, u, preferWeak = 0.3) {
    const foes = b.opponentsOf(u);
    if (!foes.length) return null;
    if (u._target && u._target.alive && chance(0.85)) return u._target;
    let t = chance(preferWeak) ? weakest(foes) : nearest(u, foes);
    if (chance(0.12)) t = pick(foes); // たまに気まぐれ
    u._target = t;
    return t;
  }

  function usable(u, reserve) { return u.ap - reserve; }

  // 近づいて体当たり。届かなければ近づくだけ
  async function approachAndAttack(b, u, t, reserve) {
    const gap = Math.max(0, dist(u, t) - CONTACT);
    const need = gap * C.AP_PER_PX + C.ATTACK_AP;
    if (u.ap >= need && u.ap >= C.ATTACK_AP) {
      return b.moveTo(u, t.x, t.y);
    }
    const budget = usable(u, reserve);
    if (budget <= 1) return 'stop';
    // 接触しない手前まで
    const d = dist(u, t);
    const k = Math.max(0, (d - CONTACT - 2) / d);
    await b.moveTo(u, u.x + (t.x - u.x) * k, u.y + (t.y - u.y) * k, { attack: false, budget });
    return 'approached';
  }

  // 相手から離れる方向へ移動
  async function retreatFrom(b, u, t, distance, reserve, spread = 0.9) {
    const ang = Math.atan2(u.y - t.y, u.x - t.x) + rand(-spread, spread);
    const budget = Math.min(usable(u, reserve), distance * C.AP_PER_PX);
    if (budget <= 1) return;
    await b.moveTo(u, u.x + Math.cos(ang) * distance, u.y + Math.sin(ang) * distance, { attack: false, budget });
  }

  async function wanderStep(b, u, reserve) {
    const ang = rand(0, Math.PI * 2);
    const d = rand(14, 34);
    const budget = Math.min(usable(u, reserve), d * C.AP_PER_PX);
    if (budget <= 1) return;
    await b.moveTo(u, u.x + Math.cos(ang) * d, u.y + Math.sin(ang) * d, { budget });
  }

  // ---------------- 呪文の判断 ----------------
  function affordable(u, id, reserve = 0) {
    const sp = MB.SPELLS[id];
    return sp && u.ap - reserve >= sp.ap;
  }

  // 直線呪文：移動先候補を試して、もっとも多く巻き込める位置と角度を探す
  function bestLinePlan(b, u, sp) {
    const side = b.spellSide(u, sp);
    const foes = b.units.filter((o) => o.alive && o.side === side);
    if (!foes.length) return null;
    const budgetPx = Math.max(0, (u.ap - sp.ap) / C.AP_PER_PX);
    const cands = [{ x: u.x, y: u.y }];
    for (let i = 0; i < 30; i++) {
      const a = rand(0, Math.PI * 2);
      const r = Math.sqrt(Math.random()) * budgetPx * 0.8;
      const p = { x: u.x + Math.cos(a) * r, y: u.y + Math.sin(a) * r };
      if (b.isFree(p.x, p.y, u)) cands.push(p);
    }
    let best = null;
    for (const c of cands) {
      const move = Math.hypot(c.x - u.x, c.y - u.y);
      for (const f of foes) {
        if (Math.hypot(f.x - c.x, f.y - c.y) > sp.length) continue;
        const ang = Math.atan2(f.y - c.y, f.x - c.x);
        const hits = b.lineTargets(c, ang, sp, side).length;
        // あいまいさ：評価にゆらぎを入れる
        const score = hits * 10 - move * 0.04 + rand(0, 3);
        if (!best || score > best.score) best = { x: c.x, y: c.y, ang, hits, score };
      }
    }
    return best;
  }

  function bestAngleFrom(b, u, sp) {
    const side = b.spellSide(u, sp);
    let best = null;
    b.units.filter((o) => o.alive && o.side === side).forEach((f) => {
      if (dist(u, f) > sp.length) return;
      const ang = Math.atan2(f.y - u.y, f.x - u.x);
      const hits = b.lineTargets(u, ang, sp, side).length;
      if (!best || hits > best.hits) best = { ang, hits };
    });
    return best;
  }

  // 射程をはかる動き：いったん少しずれた位置に寄ってから、狙いの位置へ
  async function measureAndFire(b, u, spellId, plan) {
    const sp = MB.SPELLS[spellId];
    const keep = sp.ap;
    const d = Math.hypot(plan.x - u.x, plan.y - u.y);
    if (d > 3) {
      const px = -Math.sin(plan.ang), py = Math.cos(plan.ang);
      const off = rand(5, 12) * (chance(0.5) ? 1 : -1);
      await b.moveTo(u, plan.x + px * off, plan.y + py * off, { attack: false, budget: Math.max(0, u.ap - keep) });
      await b.wait(rand(120, 260));
      await b.moveTo(u, plan.x, plan.y, { attack: false, budget: Math.max(0, u.ap - keep) });
    }
    if (u.ap < keep || !u.alive) return false;
    const aim = bestAngleFrom(b, u, sp);
    if (!aim || aim.hits === 0) return false;
    u.face = Math.cos(aim.ang) >= 0 ? 1 : -1;
    b.addEffect('aim', u.x, u.y, { dur: 0.5, ang: aim.ang, len: sp.length, color: sp.color });
    await b.wait(380);
    return b.cast(u, spellId, { ang: aim.ang });
  }

  // 単体呪文：射程に入るまで寄ってから撃つ
  async function castSingle(b, u, spellId, t) {
    const sp = MB.SPELLS[spellId];
    const d = dist(u, t);
    if (d > sp.range) {
      const want = d - sp.range + rand(3, 10);
      const k = want / d;
      const budget = u.ap - sp.ap;
      if (budget <= 0) return false;
      await b.moveTo(u, u.x + (t.x - u.x) * k, u.y + (t.y - u.y) * k, { attack: false, budget });
    }
    if (!t.alive || dist(u, t) > sp.range + R || u.ap < sp.ap) return false;
    return b.cast(u, spellId, t);
  }

  // 範囲呪文：まとまっている所を狙う
  function bestAreaPoint(b, u, sp) {
    const side = b.spellSide(u, sp);
    let best = null;
    b.units.filter((o) => o.alive && o.side === side).forEach((f) => {
      if (dist(u, f) > sp.range) return;
      const n = b.areaTargets(f.x, f.y, sp.radius, side).length;
      if (!best || n > best.n) best = { x: f.x, y: f.y, n };
    });
    return best;
  }

  async function tryCasterSpells(b, u, reserve) {
    const foes = b.opponentsOf(u);
    if (!foes.length) return false;
    const opts = [];
    for (const id of u.spells) {
      const sp = MB.SPELLS[id];
      if (sp.target !== 'enemy' || !affordable(u, id, reserve * 0.5)) continue;
      if (sp.type === 'line') {
        const plan = bestLinePlan(b, u, sp);
        if (plan && plan.hits > 0) opts.push({ w: plan.hits >= 2 ? 6 : 1.5, run: () => measureAndFire(b, u, id, plan) });
      } else if (sp.type === 'area') {
        const p = bestAreaPoint(b, u, sp);
        if (p && p.n >= 2) opts.push({ w: 4, run: () => b.cast(u, id, { x: p.x, y: p.y }) });
        else if (p) opts.push({ w: 0.5, run: () => b.cast(u, id, { x: p.x, y: p.y }) });
      } else {
        const t = chooseTarget(b, u, 0.5);
        if (!t) continue;
        const reachable = dist(u, t) - sp.range <= (u.ap - sp.ap) / C.AP_PER_PX;
        if (reachable) opts.push({ w: 2.5, run: () => castSingle(b, u, id, t) });
      }
    }
    if (!opts.length) return false;
    // 重みつきランダム
    const total = opts.reduce((s, o) => s + o.w, 0);
    let r = Math.random() * total;
    for (const o of opts) {
      r -= o.w;
      if (r <= 0) return o.run();
    }
    return opts[0].run();
  }

  // ---------------- 性格ごとの1アクション ----------------
  // 戻り値 true で続行、false でターン終了
  const PERSONALITY = {
    brute: {
      vague: 0.15,
      async act(b, u, s) {
        const t = chooseTarget(b, u, 0.25);
        if (!t) return false;
        const r = await approachAndAttack(b, u, t, s.reserve);
        return r === 'attacked';
      },
    },

    wanderer: {
      vague: 0.35,
      async act(b, u, s) {
        const r = Math.random();
        if (r < 0.28) { await wanderStep(b, u, s.reserve); return true; }  // うろうろ
        if (r < 0.38) return false;                                         // ぼんやり待機
        return PERSONALITY.brute.act(b, u, s);
      },
    },

    hitAndRun: {
      vague: 0.25,
      async act(b, u, s) {
        const t = chooseTarget(b, u, 0.35);
        if (!t) return false;
        if (u._justHit) {
          u._justHit = false;
          // 無駄に大きく下がる
          await retreatFrom(b, u, t, rand(22, 50), s.reserve);
          return chance(0.6);
        }
        const r = await approachAndAttack(b, u, t, s.reserve);
        if (r === 'attacked') { u._justHit = true; return true; }
        return false;
      },
    },

    skirmisher: {
      vague: 0.15,
      async act(b, u, s) {
        const t = chooseTarget(b, u, 0.4);
        if (!t) return false;
        const needle = u.spells.find((id) => MB.SPELLS[id].type === 'single' && MB.SPELLS[id].target === 'enemy');
        const d = dist(u, t);
        if (needle && affordable(u, needle, s.reserve) && d > 40 && d <= MB.SPELLS[needle].range && chance(0.45)) {
          await b.cast(u, needle, t);
          return true;
        }
        return PERSONALITY.hitAndRun.act(b, u, s);
      },
    },

    erratic: {
      vague: 0.3,
      async act(b, u, s) {
        const t = chooseTarget(b, u, 0.2);
        if (!t) return false;
        if (u._justHit) {
          u._justHit = false;
          await retreatFrom(b, u, t, rand(14, 30), s.reserve, 1.6);
          return true;
        }
        const d = dist(u, t);
        if (d > CONTACT + 26) {
          // ジグザグに近づく
          const ang = Math.atan2(t.y - u.y, t.x - u.x);
          const side = chance(0.5) ? 1 : -1;
          const fwd = Math.min(d - CONTACT, rand(20, 36));
          const off = rand(10, 22) * side;
          const tx = u.x + Math.cos(ang) * fwd - Math.sin(ang) * off;
          const ty = u.y + Math.sin(ang) * fwd + Math.cos(ang) * off;
          const budget = usable(u, s.reserve);
          if (budget <= 1) return false;
          const r = await b.moveTo(u, tx, ty, { budget });
          if (r === 'attacked') u._justHit = true;
          return r !== 'noap' && r !== 'budget' && r !== 'abort';
        }
        const r = await approachAndAttack(b, u, t, s.reserve);
        if (r === 'attacked') { u._justHit = true; return true; }
        return false;
      },
    },

    caster: {
      vague: 0.2,
      async act(b, u, s) {
        const foes = b.opponentsOf(u);
        if (!foes.length) return false;
        const n = nearest(u, foes);
        // 近すぎたら距離を取る
        if (dist(u, n) < 36 && chance(0.7) && !u._backed) {
          u._backed = true;
          await retreatFrom(b, u, n, rand(18, 34), s.reserve + 16, 0.6);
          return true;
        }
        if (await tryCasterSpells(b, u, s.reserve)) return true;
        // 呪文が撃てない：殴るか、ぼんやり
        if (dist(u, n) < 30 && u.ap >= C.ATTACK_AP && chance(0.5)) {
          const r = await approachAndAttack(b, u, n, s.reserve);
          return r === 'attacked' && chance(0.3);
        }
        if (chance(0.4)) await wanderStep(b, u, s.reserve + 10);
        return false;
      },
    },

    healer: {
      vague: 0.15,
      async act(b, u, s) {
        const mates = b.matesOf(u);
        const hurt = mates.filter((m) => m.hpRate < 0.55).sort((a, c) => a.hpRate - c.hpRate);
        const allHeal = u.spells.find((id) => MB.SPELLS[id].type === 'area' && MB.SPELLS[id].heal);
        const oneHeal = u.spells.find((id) => MB.SPELLS[id].type === 'single' && MB.SPELLS[id].heal);
        if (hurt.length) {
          if (allHeal && affordable(u, allHeal)) {
            const sp = MB.SPELLS[allHeal];
            const near = hurt.filter((m) => dist(u, m) <= sp.radius);
            if (near.length >= 2) { await b.cast(u, allHeal, null); return true; }
          }
          if (oneHeal && affordable(u, oneHeal)) {
            const ok = await castSingle(b, u, oneHeal, hurt[0]);
            if (ok) return true;
          }
        }
        // 攻撃呪文
        const atk = u.spells.find((id) => MB.SPELLS[id].target === 'enemy');
        if (atk && affordable(u, atk, s.reserve + 14) && chance(0.6)) {
          const t = chooseTarget(b, u, 0.4);
          if (t && dist(u, t) <= MB.SPELLS[atk].range + 20) {
            if (await castSingle(b, u, atk, t)) return true;
          }
        }
        // 仲間の後ろにつく
        const others = mates.filter((m) => m !== u);
        const foes = b.opponentsOf(u);
        if (others.length && foes.length) {
          const cx = others.reduce((a, m) => a + m.x, 0) / others.length;
          const cy = others.reduce((a, m) => a + m.y, 0) / others.length;
          const fx = foes.reduce((a, m) => a + m.x, 0) / foes.length;
          const fy = foes.reduce((a, m) => a + m.y, 0) / foes.length;
          const ang = Math.atan2(cy - fy, cx - fx);
          const tx = cx + Math.cos(ang) * 22, ty = cy + Math.sin(ang) * 22;
          const budget = Math.min(usable(u, s.reserve + 16), 30 * C.AP_PER_PX);
          if (budget > 1 && Math.hypot(tx - u.x, ty - u.y) > 10) {
            await b.moveTo(u, tx, ty, { attack: false, budget });
          }
        }
        return false;
      },
    },
  };

  MB.AI = {
    async takeTurn(b, u) {
      const P = PERSONALITY[u.ai] || PERSONALITY.brute;
      // あいまいさ：使い切らずに残す行動力
      const scale = u.side === 'enemy' ? 1.6 : 1;
      const reserve = chance(0.55) ? u.maxAp * rand(0, P.vague * scale) : 0;
      u._justHit = false;
      u._backed = false;
      u._target = null;
      await b.wait(rand(180, 380));   // 考えている間
      let guard = 0;
      while (u.alive && !b.over && u.ap > Math.max(reserve, 1) && guard++ < 10) {
        const cont = await P.act(b, u, { reserve, step: guard });
        if (!cont) break;
        await b.wait(rand(60, 200));
      }
      await b.wait(150);
    },
  };
})();
