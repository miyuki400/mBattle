// =============================================================
// mBattle - AI（半歩グリッド版。距離はマス単位）
//  わざと「あいまい」に動く：
//   ・行動力をギリギリまで使い切らずにターンを終えることがある
//   ・ヒット＆アウェイで無駄に下がる / 気まぐれにうろつく
//   ・直線呪文や弓は、横に動いて「射程をはかる」
//  敵の方が味方よりあいまいさが大きい
// =============================================================
(function () {
  const C = MB.CONST;
  const HN = C.GRID * 2;
  const { rand, dist, gap, clamp } = MB.util;

  const nearest = (u, list) => list.reduce((m, o) => (!m || dist(u, o) < dist(u, m) ? o : m), null);
  const weakest = (list) => list.reduce((m, o) => (!m || o.hpRate < m.hpRate ? o : m), null);
  const chance = (p) => Math.random() < p;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const usable = (u, reserve) => u.ap - reserve;
  const center = (hx, hy, s) => ({ x: (hx + s / 2) / 2, y: (hy + s / 2) / 2 });

  function chooseTarget(b, u, preferWeak = 0.3) {
    const foes = b.opponentsOf(u);
    if (!foes.length) return null;
    if (u._target && u._target.alive && chance(0.85)) return u._target;
    let t = chance(preferWeak) ? weakest(foes) : nearest(u, foes);
    if (chance(0.12)) t = pick(foes); // たまに気まぐれ
    u._target = t;
    return t;
  }

  // 近づいて体当たり。届かなければ近づくだけ
  async function approachAndAttack(b, u, t, reserve) {
    const need = gap(u, t) + C.ATTACK_AP;
    if (u.ap >= need) return b.moveTo(u, t.x, t.y);
    const budget = Math.floor(usable(u, reserve));
    if (budget < 1) return 'stop';
    await b.moveTo(u, t.x, t.y, { attack: false, budget });
    return 'approached';
  }

  async function retreatFrom(b, u, t, cells, reserve, spread = 0.9) {
    const ang = Math.atan2(u.y - t.y, u.x - t.x) + rand(-spread, spread);
    const budget = Math.min(Math.floor(usable(u, reserve)), Math.round(cells * 2));
    if (budget < 1) return;
    await b.moveTo(u, u.x + Math.cos(ang) * cells, u.y + Math.sin(ang) * cells, { attack: false, budget });
  }

  async function wanderStep(b, u, reserve) {
    const ang = rand(0, Math.PI * 2);
    const d = rand(0.5, 2);
    const budget = Math.min(Math.floor(usable(u, reserve)), Math.round(d * 2));
    if (budget < 1) return;
    await b.moveTo(u, u.x + Math.cos(ang) * d, u.y + Math.sin(ang) * d, { budget, attack: false });
  }

  // 仲間の後ろ（敵から遠い側）へ下がる
  async function keepBehind(b, u, reserve, maxSteps = 4) {
    const others = b.matesOf(u).filter((m) => m !== u);
    const foes = b.opponentsOf(u);
    if (!others.length || !foes.length) return;
    const cx = others.reduce((a, m) => a + m.x, 0) / others.length;
    const cy = others.reduce((a, m) => a + m.y, 0) / others.length;
    const fx = foes.reduce((a, m) => a + m.x, 0) / foes.length;
    const fy = foes.reduce((a, m) => a + m.y, 0) / foes.length;
    const ang = Math.atan2(cy - fy, cx - fx);
    const tx = cx + Math.cos(ang) * 1.5, ty = cy + Math.sin(ang) * 1.5;
    const budget = Math.min(Math.floor(usable(u, reserve)), maxSteps);
    if (budget >= 1 && Math.hypot(tx - u.x, ty - u.y) > 0.8) await b.moveTo(u, tx, ty, { attack: false, budget });
  }

  // ---------------- 呪文 ----------------
  function affordable(u, id, reserve = 0) {
    const sp = MB.SPELLS[id];
    return sp && u.spells.includes(id) && u.ap - reserve >= sp.ap;
  }

  // 直線呪文：移動先の候補を試して、もっとも多く巻き込める位置と角度を探す
  function bestLinePlan(b, u, sp) {
    const side = b.spellSide(u, sp);
    const foes = b.units.filter((o) => o.alive && !o.isObj && o.side === side);
    if (!foes.length) return null;
    const budget = Math.max(0, Math.floor(u.ap - sp.ap));
    const cands = [{ hx: u.hx, hy: u.hy }];
    for (let i = 0; i < 36 && budget > 0; i++) {
      const hx = u.hx + Math.round(rand(-budget, budget) * 0.7);
      const hy = u.hy + Math.round(rand(-budget, budget) * 0.7);
      if (b.isFree(hx, hy, u)) cands.push({ hx, hy });
    }
    let best = null;
    for (const c of cands) {
      const p = center(c.hx, c.hy, u.s);
      const move = Math.max(Math.abs(c.hx - u.hx), Math.abs(c.hy - u.hy));
      for (const f of foes) {
        if (dist(p, f) > sp.length) continue;
        const ang = Math.atan2(f.y - p.y, f.x - p.x);
        const hits = b.lineTargets(p, ang, sp, side).length;
        const score = hits * 10 - move * 0.3 + rand(0, 3);
        if (!best || score > best.score) best = { x: p.x, y: p.y, ang, hits, score };
      }
    }
    return best;
  }

  function bestAngleFrom(b, u, sp) {
    const side = b.spellSide(u, sp);
    let best = null;
    b.units.filter((o) => o.alive && !o.isObj && o.side === side).forEach((f) => {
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
    if (dist(u, plan) > 0.3) {
      const px = -Math.sin(plan.ang), py = Math.cos(plan.ang);
      const off = rand(0.5, 1) * (chance(0.5) ? 1 : -1);
      await b.moveTo(u, plan.x + px * off, plan.y + py * off, { attack: false, budget: Math.max(0, Math.floor(u.ap - keep)) });
      await b.wait(rand(140, 280));
      await b.moveTo(u, plan.x, plan.y, { attack: false, budget: Math.max(0, Math.floor(u.ap - keep)) });
    }
    if (u.ap < keep || !u.alive) return false;
    const aim = bestAngleFrom(b, u, sp);
    if (!aim || aim.hits === 0) return false;
    u.face = Math.cos(aim.ang) >= 0 ? 1 : -1;
    b.addEffect('aim', u.px, u.py, { dur: 0.5, ang: aim.ang, len: sp.length * C.CELL, color: sp.color });
    await b.wait(380);
    return b.cast(u, spellId, { ang: aim.ang });
  }

  // 単体呪文：射程に入るまで寄ってから撃つ
  async function castSingle(b, u, spellId, t) {
    const sp = MB.SPELLS[spellId];
    if (dist(u, t) > sp.range) {
      const budget = Math.floor(u.ap - sp.ap);
      if (budget < 1) return false;
      await b.moveTo(u, t.x, t.y, { attack: false, budget, stopAt: sp.range - rand(0, 1) });
    }
    if (!t.alive || dist(u, t) > sp.range + 0.25 || u.ap < sp.ap) return false;
    return b.cast(u, spellId, t);
  }

  function bestAreaPoint(b, u, sp) {
    const side = b.spellSide(u, sp);
    let best = null;
    b.units.filter((o) => o.alive && !o.isObj && o.side === side).forEach((f) => {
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
        if (p) opts.push({ w: p.n >= 2 ? 4 : 0.5, run: () => b.cast(u, id, { x: p.x, y: p.y }) });
      } else if (sp.type === 'single') {
        const t = chooseTarget(b, u, 0.5);
        if (!t) continue;
        if ((dist(u, t) - sp.range) * 2 <= u.ap - sp.ap) opts.push({ w: 2.5, run: () => castSingle(b, u, id, t) });
      }
    }
    return weighted(opts);
  }

  async function weighted(opts) {
    if (!opts.length) return false;
    const total = opts.reduce((s, o) => s + o.w, 0);
    let r = Math.random() * total;
    for (const o of opts) {
      r -= o.w;
      if (r <= 0) return o.run();
    }
    return opts[0].run();
  }

  // ドクリーンレイ：行ける位置のうち、自分の行と上下1行に毒マスがいちばん多い所
  function cleanPlan(b, u) {
    const stoned = b.matesOf(u).filter((m) => m.stone > 0);
    if (!affordable(u, 'cleanRay') || (!b.poison.size && !stoned.length)) return null;
    const sp = MB.SPELLS.cleanRay;
    const rows = new Map();
    for (const key of b.poison.keys()) { const y = Number(key.split(',')[1]); rows.set(y, (rows.get(y) || 0) + 1); }
    let best = null;
    for (const n of b.reachable(u, Math.max(0, Math.floor(u.ap - sp.ap)))) {
      const cy = Math.floor(center(n.hx, n.hy, u.s).y);
      let cnt = 0;
      for (let y = cy - sp.rows; y <= cy + sp.rows; y++) cnt += rows.get(y) || 0;
      // 石になった仲間を戻せる行は、毒マス4つぶんの価値
      cnt += stoned.filter((m) => Math.abs(Math.floor(m.y) - cy) <= sp.rows).length * 4;
      const score = cnt * 3 - n.d * 0.3;
      if (!best || score > best.score) best = { hx: n.hx, hy: n.hy, cnt, score };
    }
    return best;
  }

  async function doClean(b, u, plan) {
    if (plan.hx !== u.hx || plan.hy !== u.hy) {
      const c = center(plan.hx, plan.hy, u.s);
      await b.moveTo(u, c.x, c.y, { attack: false, budget: Math.floor(u.ap - MB.SPELLS.cleanRay.ap) });
    }
    if (!affordable(u, 'cleanRay')) return false;
    return b.cast(u, 'cleanRay');
  }

  const summonsOf = (b, u, unitId) => b.units.filter((o) => o.alive && o.summoner === u && o.id === unitId).length;

  // ---------------- 弓 ----------------
  // 行ける位置のうち、8方向の直線上に敵をとらえられる所を探す
  function archerPlan(b, u, reserve) {
    const budget = Math.floor(u.ap - u.bow.ap - reserve * 0.5);
    if (budget < 0) return null;
    const foes = b.opponentsOf(u);
    let best = null;
    for (const n of b.reachable(u, budget)) {
      const pos = { hx: n.hx, hy: n.hy, s: u.s };
      const near = Math.min(...foes.map((f) => gap(pos, f)));
      for (const t of foes) {
        if (!b.canShoot(pos, t, u)) continue;
        const safety = near >= 3 ? 2 : near >= 1 ? 0.8 : -1;
        const score = -n.d * 0.5 + safety + (1 - t.hpRate) * 2 + rand(0, 1.5);
        if (!best || score > best.score) best = { hx: n.hx, hy: n.hy, t, score };
      }
    }
    return best;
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
        if (r < 0.25) { await wanderStep(b, u, s.reserve); return true; }
        if (r < 0.35) return false;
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
          if (chance(0.55)) {
            await retreatFrom(b, u, t, rand(1, 2.5), s.reserve);
            return chance(0.6);
          }
        }
        const r = await approachAndAttack(b, u, t, s.reserve);
        if (r === 'attacked') { u._justHit = true; return true; }
        return false;
      },
    },

    // ドクダマ：ころころ相手を変えては体当たりし、すぐ離れる（当たると毒マスができる）
    hopper: {
      vague: 0.2,
      async act(b, u, s) {
        const foes = b.opponentsOf(u);
        if (!foes.length) return false;
        if (u._justHit) {
          u._justHit = false;
          await retreatFrom(b, u, u._lastHit || nearest(u, foes), rand(1, 2), s.reserve, 1.2);
          return chance(0.75);
        }
        // さっきとは別の相手を、近い順の上位からランダムに
        const pool = foes.filter((f) => f !== u._lastHit).sort((a, c) => dist(u, a) - dist(u, c)).slice(0, 3);
        const t = pick(pool.length ? pool : foes);
        const r = await approachAndAttack(b, u, t, s.reserve);
        if (r === 'attacked') { u._justHit = true; u._lastHit = t; return true; }
        return false;
      },
    },

    erratic: {
      vague: 0.3,
      async act(b, u, s) {
        const t = chooseTarget(b, u, 0.2);
        if (!t) return false;
        if (u._justHit) {
          u._justHit = false;
          await retreatFrom(b, u, t, rand(0.5, 1.5), s.reserve, 1.6);
          return true;
        }
        const d = dist(u, t);
        if (d > 2.5) {
          const ang = Math.atan2(t.y - u.y, t.x - u.x);
          const side = chance(0.5) ? 1 : -1;
          const fwd = Math.min(d - 1, rand(1, 2));
          const off = rand(0.5, 1.5) * side;
          const tx = clamp(u.x + Math.cos(ang) * fwd - Math.sin(ang) * off, 0.5, HN / 2 - 0.5);
          const ty = clamp(u.y + Math.sin(ang) * fwd + Math.cos(ang) * off, 0.5, HN / 2 - 0.5);
          const budget = Math.floor(usable(u, s.reserve));
          if (budget < 1) return false;
          const r = await b.moveTo(u, tx, ty, { budget });
          if (r === 'attacked') u._justHit = true;
          return r !== 'noap' && r !== 'budget' && r !== 'abort';
        }
        const r = await approachAndAttack(b, u, t, s.reserve);
        if (r === 'attacked') { u._justHit = true; return true; }
        return false;
      },
    },

    // 敵の呪文使い
    caster: {
      vague: 0.2,
      async act(b, u, s) {
        const foes = b.opponentsOf(u);
        if (!foes.length) return false;
        const n = nearest(u, foes);
        if (dist(u, n) < 2 && chance(0.7) && !u._backed) {
          u._backed = true;
          await retreatFrom(b, u, n, rand(1, 2), s.reserve + 8, 0.6);
          return true;
        }
        if (await tryCasterSpells(b, u, s.reserve)) return true;
        if (dist(u, n) < 1.6 && u.ap >= C.ATTACK_AP && chance(0.5)) {
          const r = await approachAndAttack(b, u, n, s.reserve);
          return r === 'attacked' && chance(0.3);
        }
        if (chance(0.4)) await wanderStep(b, u, s.reserve + 4);
        return false;
      },
    },

    // ミア：攻撃呪文（レーザー）中心。精霊召喚・シールドも使う（回復はしない）
    sage: {
      vague: 0.08,
      async act(b, u, s) {
        const foes = b.opponentsOf(u);
        if (!foes.length) return false;
        // 毒マスがたくさんある行があれば、まずドクリーンレイで掃除
        const cp = !u._cleaned ? cleanPlan(b, u) : null;
        if (cp && cp.cnt >= 3) { u._cleaned = true; if (await doClean(b, u, cp)) return true; }
        if (affordable(u, 'brightRay')) {
          // 細いレーザー（強い）と太いレーザー（広い）を比べて、多く巻き込める方
          const thin = bestLinePlan(b, u, MB.SPELLS.brightRay);
          const wide = affordable(u, 'brightRayWide') ? bestLinePlan(b, u, MB.SPELLS.brightRayWide) : null;
          let id = 'brightRay', plan = thin;
          if (wide && (!thin || wide.hits > thin.hits || (wide.hits === thin.hits && wide.hits >= 3 && chance(0.4)))) { id = 'brightRayWide'; plan = wide; }
          if (plan && (plan.hits >= 2 || (plan.hits >= 1 && chance(0.85)))) {
            if (await measureAndFire(b, u, id, plan)) return true;
          }
        }
        if (cp && cp.cnt >= 2 && !u._cleaned) { u._cleaned = true; if (await doClean(b, u, cleanPlan(b, u) || cp)) return true; }
        if (affordable(u, 'sylph') && summonsOf(b, u, 'sylph') < MB.SPELLS.sylph.max && foes.length >= 3 && chance(0.3) && !u._summoned) {
          u._summoned = true;
          await b.cast(u, 'sylph');
          return true;
        }
        const n = nearest(u, foes);
        if (affordable(u, 'shield') && dist(u, n) < 2.6 && chance(0.3) && !u._walled) {
          u._walled = true;
          await b.cast(u, 'shield');
          return true;
        }
        if (dist(u, n) < 2 && !u._backed) {
          u._backed = true;
          await retreatFrom(b, u, n, rand(1, 2), s.reserve + MB.SPELLS.brightRay.ap, 0.6);
          return true;
        }
        // レーザーを撃てる位置まで寄る
        if (affordable(u, 'brightRay') && dist(u, n) > 5) {
          const budget = Math.min(Math.floor(u.ap - MB.SPELLS.brightRay.ap), 6);
          if (budget >= 1) await b.moveTo(u, n.x, n.y, { attack: false, budget, stopAt: 4 });
          return affordable(u, 'brightRay') && chance(0.7);
        }
        await keepBehind(b, u, s.reserve + 6);
        return false;
      },
    },

    // 敵の回復役
    healer: {
      vague: 0.2,
      async act(b, u, s) {
        const heal = u.spells.find((id) => MB.SPELLS[id].heal);
        const hurt = b.matesOf(u).filter((m) => m.hpRate < 0.6).sort((a, c) => a.hpRate - c.hpRate);
        if (heal && hurt.length && affordable(u, heal) && (u._healCount || 0) < 2) {
          u._healCount = (u._healCount || 0) + 1;
          if (await castSingle(b, u, heal, hurt[0])) return true;
        }
        const foes = b.opponentsOf(u);
        if (!foes.length) return false;
        const n = nearest(u, foes);
        if (gap(u, n) === 0 && u.ap >= C.ATTACK_AP && chance(0.5)) {
          const r = await b.moveTo(u, n.x, n.y);
          return r === 'attacked' && chance(0.4);
        }
        if (dist(u, n) < 2 && !u._backed) {
          u._backed = true;
          await retreatFrom(b, u, n, rand(1, 2), s.reserve + 6, 0.8);
          return true;
        }
        await keepBehind(b, u, s.reserve + 6);
        return false;
      },
    },

    // ロックシャーマン：前に出ている仲間（または自分）の目の前に岩を作る。厄介
    mason: {
      vague: 0.15,
      async act(b, u, s) {
        const foes = b.opponentsOf(u);
        if (!foes.length) return false;
        const n = nearest(u, foes);
        // たまに石化の呪い（低めの確率）
        if (affordable(u, 'petrify') && !u._cursed && chance(0.22)) {
          const cand = foes.filter((f) => !f.stone && dist(u, f) <= MB.SPELLS.petrify.range);
          if (cand.length) {
            u._cursed = true;
            await b.cast(u, 'petrify', pick(cand));
            return true;
          }
        }
        // 石をぽんぽん投げる：仲間の前に盾として、または相手の目の前に通せんぼとして
        const wall = u.spells.find((id) => MB.SPELLS[id].type === 'wall');
        const mine = b.units.filter((o) => o.alive && o.isObj && o.maker === u).length;
        if (wall && affordable(u, wall) && mine < 7 && (u._wallCount || 0) < 4 && chance(0.9)) {
          const mates = b.matesOf(u);
          const front = mates.reduce((m, o) => (!m || dist(o, n) < dist(m, n) ? o : m), null) || u;
          const anchor = chance(0.5) ? front : pick(foes.filter((f) => dist(u, f) <= 7)) || front;
          u._wallCount = (u._wallCount || 0) + 1;
          await b.cast(u, wall, anchor);
          return true;
        }
        if (dist(u, n) < 2 && !u._backed) {
          u._backed = true;
          await retreatFrom(b, u, n, rand(1, 2), s.reserve + 6, 0.8);
          return true;
        }
        if (gap(u, n) === 0 && u.ap >= C.ATTACK_AP) {
          const r = await b.moveTo(u, n.x, n.y);
          return r === 'attacked' && chance(0.4);
        }
        await keepBehind(b, u, s.reserve + 6);
        return false;
      },
    },

    // アイシャ：前に出て斬る。体力が低いと回復、ときどきシールド
    // アイシャ：前に出て斬る（ときどき強打）。回復は少し下がってから。大きく減っていればフルヒール
    paladin: {
      vague: 0.1,
      async act(b, u, s) {
        const pickHeal = (t) => (t.hpRate < 0.4 && affordable(u, 'fullHeal') ? 'fullHeal' : 'heal');
        if (affordable(u, 'heal') && (u._healCount || 0) < 2) {
          let t = null;
          if (u.hpRate < 0.4 && chance(0.85)) t = u;
          else {
            const hurt = b.matesOf(u).filter((m) => m !== u && m.hpRate < 0.4).sort((a, c) => a.hpRate - c.hpRate);
            if (hurt.length && chance(0.7)) t = hurt[0];
          }
          if (t) {
            u._healCount = (u._healCount || 0) + 1;
            const id = pickHeal(t);
            // 敵と接していれば、ひと下がりしてから回復
            const foes = b.opponentsOf(u);
            const n = foes.length ? nearest(u, foes) : null;
            if (n && gap(u, n) <= 1) await retreatFrom(b, u, n, 1, MB.SPELLS[id].ap, 0.5);
            if (t === u ? await b.cast(u, id, u) : await castSingle(b, u, id, t)) return true;
          }
        }
        // ロッククラッシャー
        if (affordable(u, 'rockCrash') && !u._crashed) {
          const foes = b.opponentsOf(u);
          const n = foes.length ? nearest(u, foes) : null;
          const back = u.side === 'ally' ? 1 : -1;
          let best = null;
          for (const [dx, dy] of MB.util.DIRS) {
            const pl = b.crashPath(u, [dx, dy]);
            if (pl.path.length < 2) continue;
            const objs = pl.hits.filter((o) => o.isObj).length, ens = pl.hits.length - objs;
            let score = objs * 2 + ens * 1.5 + pl.cells.length * 0.5;
            // ピンチで敵に囲まれていたら、味方の陣地（後ろ）へ一気に戻る
            if (n && u.hpRate < 0.35 && gap(u, n) <= 1 && dy === back) score += 5;
            if (!best || score > best.score) best = { dir: [dx, dy], score };
          }
          if (best && best.score >= 3 && chance(0.8)) {
            u._crashed = true;
            await b.cast(u, 'rockCrash', { dir: best.dir });
            return true;
          }
        }
        return PERSONALITY.brute.act(b, u, s);
      },
    },

    // ジル：回復が最優先（瀕死になる前に早めに治す）。それ以外は
    // 直線上に敵をとらえる位置まで動いてから弓を撃つ。敵の弓使いも同じ動き
    archer: {
      vague: 0.12,
      async act(b, u, s) {
        // 減り具合で使い分け：大きく減っていればフルヒール、それ以外はヒール
        const heal = u.spells.find((id) => MB.SPELLS[id].heal && !MB.SPELLS[id].full);
        const full = u.spells.find((id) => MB.SPELLS[id].full);
        if (heal && affordable(u, heal) && (u._healCount || 0) < 3) {
          const hurt = b.matesOf(u).filter((m) => m.hpRate < 0.7).sort((a, c) => a.hpRate - c.hpRate);
          if (hurt.length) {
            const t = hurt[0];
            const lost = t.maxHp - t.hp;
            const useFull = full && affordable(u, full) && (t.hpRate < 0.4 || lost >= 70);
            u._healCount = (u._healCount || 0) + 1;
            if (await castSingle(b, u, useFull ? full : heal, t)) return true;
          }
        }
        const foes = b.opponentsOf(u);
        if (!foes.length) return false;
        const n = nearest(u, foes);
        // 接近されたら少し下がる
        if (gap(u, n) === 0 && chance(0.5) && !u._backed) {
          u._backed = true;
          await retreatFrom(b, u, n, rand(1, 2), s.reserve + u.bow.ap, 0.7);
          return true;
        }
        if (u.ap >= u.bow.ap) {
          const plan = archerPlan(b, u, s.reserve);
          if (plan) {
            const c = center(plan.hx, plan.hy, u.s);
            if (plan.hx !== u.hx || plan.hy !== u.hy) {
              await b.moveTo(u, c.x, c.y, { attack: false, budget: Math.floor(u.ap - u.bow.ap) });
              await b.wait(rand(150, 300));   // 狙いを定める
            }
            if (plan.t.alive && b.canShoot(u, plan.t, u)) return b.shoot(u, plan.t);
            return true;
          }
        }
        if (gap(u, n) === 0 && u.ap >= C.ATTACK_AP) {
          const r = await b.moveTo(u, n.x, n.y);
          return r === 'attacked' && chance(0.5);
        }
        const budget = Math.min(Math.floor(usable(u, s.reserve)), 4);
        if (budget >= 1) await b.moveTo(u, n.x, n.y, { attack: false, budget, stopAt: 3 });
        return false;
      },
    },

    // ボス：全体呪文・強打・豪打。HPが半分を切るとデスレイと召喚で必死にあがく
    boss: {
      vague: 0,
      async act(b, u, s) {
        const foes = b.opponentsOf(u);
        if (!foes.length) return false;
        const desperate = u.hpRate < 0.5;
        // HPが半分を切った最初の行動：雄叫び（1回限り）
        if (desperate && !u._roaredOnce) {
          u._roaredOnce = true;
          await b.bossRoar(u);
          return true;
        }
        const opts = [];
        if (affordable(u, 'quake') && !u._quaked) {
          opts.push({ w: 0.8 + foes.length * 0.3 + (desperate ? 0.8 : 0), run: async () => { u._quaked = true; return b.cast(u, 'quake'); } });
        }
        if (desperate && affordable(u, 'deathRay') && !u._rayed) {
          const plan = bestLinePlan(b, u, MB.SPELLS.deathRay);
          if (plan && plan.hits >= 1) opts.push({ w: 2 + plan.hits, run: async () => { u._rayed = true; return measureAndFire(b, u, 'deathRay', plan); } });
        }
        if (desperate && affordable(u, 'imps') && !u._summoned && summonsOf(b, u, 'imp') < 2) {
          opts.push({ w: 2.5, run: async () => { u._summoned = true; return b.cast(u, 'imps'); } });
        }
        opts.push({
          w: 3,
          run: async () => {
            const t = chooseTarget(b, u, 0.4);
            if (!t) return false;
            const r = await approachAndAttack(b, u, t, s.reserve);
            return r === 'attacked';
          },
        });
        return weighted(opts);
      },
    },
  };

  MB.AI = {
    // 主人公の「オート」：攻撃したあと、仲間を守れる位置へ動いて鱗盾でターンを終える
    //  ・まず「鱗盾で何人守れるか」が最大になる位置を探す（左右と後ろ3マス）
    //  ・その位置まで戻れて、鱗盾に1残る分だけを残して、そのぶん攻撃する
    async autoTurn(b, u) {
      u._target = null;
      const guardPlan = () => {
        const mates = b.matesOf(u);
        let best = null;
        for (const n of b.reachable(u, Math.max(0, Math.floor(u.ap) - 1))) {
          const p = center(n.hx, n.hy, u.s);
          let score = 0;
          for (const m of mates) {
            const back = m === u ? 0 : m.y - p.y;
            if (m === u || (Math.abs(m.x - p.x) <= MB.SPECIALS.scaleShield.range + 0.01 && back >= -0.01 && back <= MB.SPECIALS.scaleShield.range + 0.01)) {
              score += m === u ? 1 : 1.5 + (1 - m.hpRate);
            }
          }
          score -= n.d * 0.08;
          if (!best || score > best.score) best = { hx: n.hx, hy: n.hy, d: n.d, score };
        }
        return best;
      };
      let guard = 0;
      while (u.alive && !b.over && u.ap >= 1 && guard++ < 14) {
        const plan = guardPlan();
        const foes = b.opponentsOf(u);
        if (!foes.length || !plan) break;
        const t = chooseTarget(b, u, 0.3);
        // 攻撃した後、守る位置まで戻る歩数（だいたい）
        const back = Math.max(Math.abs(t.hx - plan.hx), Math.abs(t.hy - plan.hy));
        const need = gap(u, t) + C.ATTACK_AP + back + 1;
        if (u.ap < need) break;
        const r = await b.moveTo(u, t.x, t.y, { budget: Math.floor(u.ap - back - 1) });
        if (r !== 'attacked') break;
        await b.wait(80);
      }
      // 守る位置へ移動して鱗盾
      if (u.alive && !b.over && u.ap >= 1) {
        const plan = guardPlan();
        if (plan && (plan.hx !== u.hx || plan.hy !== u.hy)) {
          const p = center(plan.hx, plan.hy, u.s);
          await b.moveTo(u, p.x, p.y, { attack: false, budget: Math.floor(u.ap) - 1 });
        }
        if (u.ap >= 1 && !b.over) await b.special(u, 'scaleShield');
      }
    },

    async takeTurn(b, u) {
      const P = PERSONALITY[u.ai] || PERSONALITY.brute;
      const scale = u.side === 'enemy' ? 1.6 : 1;
      const reserve = chance(0.55) ? Math.round(u.maxAp * rand(0, P.vague * scale)) : 0;
      u._justHit = false; u._backed = false; u._target = null;
      u._healed = false; u._walled = false;
      u._quaked = false; u._rayed = false; u._summoned = false; u._healCount = 0; u._wallCount = 0; u._cleaned = false; u._cursed = false; u._crashed = false;
      await b.wait(rand(180, 380));   // 考えている間
      let guard = 0;
      while (u.alive && !b.over && u.ap > Math.max(reserve, 0.5) && guard++ < 14) {
        const cont = await P.act(b, u, { reserve, step: guard });
        if (!cont) break;
        await b.wait(rand(60, 180));
      }
      await b.wait(150);
    },
  };
})();
