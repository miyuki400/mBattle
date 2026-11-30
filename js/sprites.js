// =============================================================
// mBattle - ドット絵スプライト（コードで生成するオリジナル）
//  ・キャラチップは 横16 × 縦24 ドット（= 横1マス × 縦1.5マス）
//  ・ボスは 横32 × 縦40 ドット（2×2マス）
//  ・味方は後ろ姿（画面上を向く）、敵は正面（画面下を向く）
//  ・足元がマスの下端にそろうよう、下詰めで配置する
// =============================================================
(function () {
  // 左半分（16列）を左右反転して32列にする
  function mirror(half) {
    return half.map((r) => { const h = r.padEnd(16, '.').slice(0, 16); return h + h.split('').reverse().join(''); });
  }
  // 敵の人型は「体13列 + 武器3列」で組み立てる
  function combine(body, weapon) {
    return body.map((r, i) => r.padEnd(13, '.').slice(0, 13) + (weapon[i] || '...').padEnd(3, '.').slice(0, 3));
  }
  const W_SWORD = ['.k.', 'kWk', 'kWk', 'kWk', 'kWk', 'kWk', 'kWk', 'kWk', 'GGG', 'kSk', '.G.'];
  const W_STAFF = ['kOk', 'OOO', 'kOk', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', 'kSk', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.k.'];
  const ROBE = [
    '..kRRRRRRRk..',
    '.kRRRrRrRRRk.',
    '.kSkRRRRRkSk.',
    '..kRRRrRRRk..',
    '.kRRRRrRRRRk.',
    '.kRRRYYYRRRk.',
    '.kRRRRRRRRRk.',
    'kRRRRrRrRRRRk',
    'kRRRrRRRrRRRk',
    'kRRRRRRRRRRRk',
    'kkRRRRRRRRRkk',
    '.kkkkkkkkkkk.',
  ];

  const TEMPLATES = {
    // ---------------- 味方（後ろ姿・ちびキャラ） ----------------
    rain: [
      '....k.k..k.k....',
      '...kHkHkkHkHk...',
      '..kHHHHHHHHHHk..',
      '.kHHHHHHHHHHHHk.',
      '.kHHhHHHHHHhHHk.',
      '.kRRRRRRRRRRRRk.',
      '.kHHHHHRRHHHHHk.',
      '.kHhHHHRRHHHhHk.',
      '..kHHHHrrHHHHk..',
      '..SkhhHrrHhhkS..',
      '...kkAkrrkAkk...',
      '..kAAAAAAAAAAk..',
      '.kSAAAAaaAAAASk.',
      '.kSkAAAaaAAAkSk.',
      'kWkkBBBBBBBBkk..',
      'kWk.kAAAAAAk....',
      '.k..kAAAkAAk....',
      '....kLLkkLLk....',
      '....kLLkkLLk....',
      '...kBBBkkBBBk...',
      '...kkkkkkkkkk...',
    ],
    mia: [
      '...kk......kk...',
      '..kYYk.kk.kYYk..',
      '..kYYkkPPkkYYk..',
      '...kkPPPPPPkk...',
      '..kPPPPPPPPPPk..',
      '.kPPPPPPPPPPPPk.',
      '.kPPpPPPPPPpPPk.',
      '.kPPPPPPPPPPPPk.',
      '.kPpPPPPPPPPpPk.',
      '.kPPPPPPPPPPPPk.',
      '..kPPPPPPPPPPk..',
      '.kSkWWPPPPWWkSk.',
      '.kSkWWPPPPWWkSk.',
      '..kWWWPPPPWWWk..',
      '..kWWWWppWWWWk..',
      '..kWWWWWWWWWWk..',
      '.kWWwWWWWWWwWWk.',
      '.kWWWWWWWWWWWWk.',
      '.kkWWWWWWWWWWkk.',
      '..kkkkkkkkkkkk..',
    ],
    aisha: [
      '......kkkk......',
      '.....kYYYYk.....',
      '...kkYYYYYYkk...',
      '..kYYYYYYYYYYk..',
      '.kYYYyYYYYyYYYk.',
      '.kYYYYYYYYYYYYk.',
      '.kYyYYkRRkYYyYk.',
      '..kYYYkYYkYYYk..',
      '..SkkkkYYkkkkS..',
      '......kYYk......',
      '...kkkkYykkkk...',
      '..kMMMMkYkMMMMk.',
      '.kSMMMMMkMMMMMSk',
      '.kSkMMMMMMMMMkSk',
      '..kWkRRRRRRRRk..',
      '..kWRRrRRRRrRRk.',
      '..kWRRRRRRRRRRk.',
      '...kkkSSkkSSkk..',
      '....kSSkkSSk....',
      '...kBBBkkBBBk...',
      '...kkkkkkkkkk...',
    ],
    jill: [
      '..........k.....',
      '.........kFk....',
      '......kkkkFk....',
      '....kkGGGGkFk...',
      '...kGGGGGGGGk...',
      '..kGGGGGGGGGGk..',
      '..kGgGGGGGGgGk..',
      '..kHHHHHHHHHHk..',
      '..kHHhHHHHhHHk..',
      '..SkHHHHHHHHkS..',
      '.k..kkkkkWWWk...',
      'kw.kAAAAQQQAk...',
      'kwkSAAAAQQAASk..',
      'kwkSAAAQQAAASk..',
      'kw.kBBBBBBBBk...',
      'kw.kAAAQQAAAk...',
      '.k.kAAAAAAAAk...',
      '....kLLkkLLk....',
      '....kLLkkLLk....',
      '...kBBBkkBBBk...',
      '...kkkkkkkkkk...',
    ],

    // ---------------- 敵（正面） ----------------
    goblin: combine([
      '.k.kkkkkk.k..',
      'kGkGGGGGGkGk.',
      'kGGGGGGGGGGk.',
      '.kGEkGGGkEGk.',
      '.kGGGGkGGGGk.',
      '..kGtttttGk..',
      '...kkkkkkk...',
      '..kBBBBBBBk..',
      '.kGkBBbBBkGk.',
      '.kGkBBBBBkGk.',
      '..kkbbbbbkk..',
      '...kBBkBBk...',
      '...kGGkGGk...',
      '..kGGk.kGGk..',
      '..kkkk.kkkk..',
    ], ['kk.', 'WWk', 'WWk', 'kWk', '.w.', '.w.', '.w.', '.w.', 'kSk', '.w.', '.k.']),
    skeleton: combine([
      '....kkkkk....',
      '...kBBBBBk...',
      '..kBBBBBBBk..',
      '..kBkkBkkBk..',
      '..kBkEBkEBk..',
      '..kBBBkBBBk..',
      '...kBkBkBk...',
      '....kkkkk....',
      '...kkkBkkk...',
      '.kBkBBBBBkBk.',
      '.kBkkBkBkkBk.',
      '.kSkBBBBBkSk.',
      '..kkkBkBkkk..',
      '....kBBBk....',
      '....kkkkk....',
      '...kBk.kBk...',
      '...kBk.kBk...',
      '..kBBk.kBBk..',
      '..kkkk.kkkk..',
    ], ['...', '...', ...W_SWORD]),
    darkmage: combine([
      '....kkkkk....',
      '...kRRRRRk...',
      '..kRRRRRRRk..',
      '..kRkkkkkRk..',
      '..kRkEkEkRk..',
      '..kRkkkkkRk..',
      '..kRRkkkRRk..',
      '...krrrrrk...',
      ...ROBE,
    ], ['...', ...W_STAFF]),
    slime: [
      '......kkkk......',
      '....kkGGGGkk....',
      '...kGGWWGGGGk...',
      '..kGGWWGGGGGGk..',
      '..kGWGGGGGGGGk..',
      '.kGGGGGGGGGGGGk.',
      '.kGGGkkGGkkGGGk.',
      '.kGGGkWGGkWGGGk.',
      'kGGGGGGGGGGGGGGk',
      'kGGgGGGGGGGGgGGk',
      'kgGGGGGGGGGGGGgk',
      '.kggGGGGGGGGggk.',
      '..kkggggggggkk..',
      '....kkkkkkkk....',
    ],
    bat: [
      'k..............k',
      'kk....k..k....kk',
      'kPk...kkkk...kPk',
      'kPPk.kPPPPk.kPPk',
      'kPPPkPEPPEPkPPPk',
      'kPPPPPPPPPPPPPPk',
      'kPPpPPkWWkPPpPPk',
      '.kPPpkPPPPkpPPk.',
      '..kPk.kPPk.kPk..',
      '...k...kk...k...',
      '................',
      '................',
      '.....kkkkkk.....',
    ],
    imp: [
      '...k........k...',
      '..kRk.kkkk.kRk..',
      '..kRkkRRRRkkRk..',
      '...kRRRRRRRRk...',
      '...kRYkRRkYRk...',
      '...kRRRRRRRRk...',
      'kk..kRkWWkRk..kk',
      'kPk.kkRRRRkk.kPk',
      'kPPkkRRRRRRkkPPk',
      '.kPPkRRRRRRkPPk.',
      '..kkkRRkkRRkkk..',
      '....kRRkkRRk....',
      '...kkkk..kkkk...',
    ],
    sylph: [
      '......kkkk......',
      '.....kCCCCk.....',
      '....kCCCCCCk....',
      '....kCSSSSCk....',
      '....kSESSESk....',
      'kk...kSSSSk...kk',
      'kWk...kkkk...kWk',
      'kWWk.kCCCCk.kWWk',
      '.kWWkCCCCCCkWWk.',
      '..kWkCSCCSCkWk..',
      '...kkCCCCCCkk...',
      '....kCCCCCCk....',
      '.....kCCCCk.....',
      '......kCCk......',
      '.......kk.......',
      '................',
      '................',
    ],
    // ボス：左半分だけ描いて左右反転でつなぐ（2×2マスいっぱいの横幅）
    ogre: mirror([
      '..kk............',
      '.kHHk...........',
      '.kHhk...........',
      '..kHHk..........',
      '..kHhk..........',
      '...kHHk.........',
      '...kHhHk....kkkk',
      '....kHHHkkkkGGGG',
      '.....kkHHGGGGGGG',
      '.......kGGGGGGGG',
      '......kGGgGGGGGG',
      '......kGkkkkGGGG',
      '......kGkEEkGGGG',
      '......kGGkkGGGGG',
      '......kgGGGGGGgG',
      '......kGkTkTkTkk',
      '.......kGkkkkkkk',
      '...kkk..kkGGGGGG',
      '..kSSSkkAAAAAAAA',
      '.kSSSSkAAaAAAAAA',
      'kSSSSkAAAAAMMAAA',
      'kkkkkAAaAAAMMAAA',
      'kGGGkAAAAAAAAAAA',
      'kGGGkAaAAAAMMMMM',
      'kGGgkkAAAAAMAAAM',
      'kGGGk.kAAAAAAAAA',
      'kGgGk.kAaAAAAAAA',
      'kGGGk.kAAAAAAAAA',
      'kGGGGk.kAAAAAAAA',
      '.kGgGk.kaaaaaaaa',
      '.kGGGk.kGGGGGkkk',
      'kSkSkSkGGgGGGk..',
      'kkkkkkkGGGGGGk..',
      '.......kGGGGGk..',
      '......kGGgGGGk..',
      '......kGGGGGGk..',
      '.....kAAAAAAAk..',
      '....kAAaAAAAAk..',
      '...kSkSkAAAAAk..',
      '...kkkkkkkkkkk..',
    ]),
    shaman: combine([
      '....kkkkk....',
      '...kRRRRRk...',
      '..kRRRRRRRk..',
      '..kRSSSSSRk..',
      '..kRSEkESRk..',
      '..kRSSSSSRk..',
      '...kRSkSRk...',
      '...krrrrrk...',
      ...ROBE,
    ], ['...', 'kkk', 'kOOk', 'kOOk', 'kkk', '.w.', '.w.', '.w.', '.w.', 'kSk', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.k.']),
    goblinArcher: combine([
      '.k.kkkkkk.k..',
      'kGkGGGGGGkGk.',
      'kGGHHHHHHGGk.',
      '.kGEkGGGkEGk.',
      '.kGGGGkGGGGk.',
      '..kGtttttGk..',
      '...kkkkkkk...',
      '..kBBBBBBBk..',
      '.kGkBBbBBkGk.',
      '.kGkBBBBBkGk.',
      '..kkbbbbbkk..',
      '...kBBkBBk...',
      '...kGGkGGk...',
      '..kGGk.kGGk..',
      '..kkkk.kkkk..',
    ], ['.k.', 'kwk', 'k.w', 'k.w', 'k.w', 'kSw', 'k.w', 'k.w', 'kwk', '.k.']),
    darkpriest: combine([
      '....kkkkk....',
      '...kRRRRRk...',
      '..kRRYYYRRk..',
      '..kRkkkkkRk..',
      '..kRkEkEkRk..',
      '..kRkkkkkRk..',
      '..kRRkkkRRk..',
      '...krrrrrk...',
      ...ROBE,
    ], ['...', 'kOk', 'O.O', 'kOk', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', 'kSk', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.k.']),

    // ---------------- 障害物 ----------------
    tree: [
      '.....kkkkkk.....',
      '...kkGGGGGGkk...',
      '..kGGGLGGGGGGk..',
      '.kGGLLGGGGgGGGk.',
      '.kGGGGGGGGGgGGk.',
      'kGGGGGgGGGGGGGGk',
      'kGLGGGGGGGLGGgGk',
      'kGGGGGGgGGGGGGGk',
      'kGGgGGGGGGGGgGGk',
      '.kGGGGGGLGGGGGk.',
      '.kgGGgGGGGGgGgk.',
      '..kggGGGGGGggk..',
      '...kkggggggkk...',
      '.....kkTTkk.....',
      '......kTTk......',
      '......kTtk......',
      '.....kTTTTk.....',
      '....kkkkkkkk....',
    ],
    rock: [
      '....kkkkkk......',
      '..kkWWAAAAkk....',
      '.kWWAAAAAAAAk...',
      '.kWAAAAAAAAAAk..',
      'kWAAAAAAaAAAAAk.',
      'kAAAAAAaAAAAAAk.',
      'kAAAaAAAAAAAaaAk',
      'kAAAAAAAAAAAaAAk',
      'kaAAAAAaaAAAAAak',
      '.kaaAAAAAAAAaak.',
      '..kkaaaaaaaakk..',
      '....kkkkkkkk....',
    ],
  };

  // パレット（k は輪郭）。w/h を省略すると 16×24
  const DEFS = {
    rain:     { t: 'rain',  c: { k: '#000', H: '#a8582a', h: '#6a3418', R: '#e83838', r: '#a01818', S: '#f8c898', A: '#3870e0', a: '#2048a0', B: '#8a5a28', L: '#28306a', W: '#e8f0ff' } },
    mia:      { t: 'mia',   c: { k: '#000', P: '#f890b8', p: '#c05880', Y: '#fff070', S: '#f8d0b0', W: '#f8f8ff', w: '#b8c0e0' } },
    aisha:    { t: 'aisha', c: { k: '#000', Y: '#f8d850', y: '#c09820', R: '#e04050', r: '#a02030', S: '#f8c8a0', M: '#c8d0e8', B: '#7a4a28', W: '#e8f0ff' } },
    jill:     { t: 'jill',  c: { k: '#000', F: '#f04848', G: '#48a850', g: '#2a7038', H: '#c07040', h: '#7a4020', S: '#f0c090', A: '#689840', Q: '#a06830', W: '#f0f0f0', B: '#6a4020', L: '#504030', w: '#c09060' } },
    slime:    { t: 'slime', c: { k: '#000', G: '#48d068', g: '#208840', W: '#e0ffe0' } },
    goblin:   { t: 'goblin', c: { k: '#000', G: '#78c048', E: '#ff3030', t: '#f8f0d0', B: '#9a6a38', b: '#5a3a18', S: '#78c048', W: '#a07040', w: '#806030' } },
    bat:      { t: 'bat',   c: { k: '#000', P: '#7850c0', p: '#4a2c88', E: '#ff4040', W: '#ffffff' } },
    skeleton: { t: 'skeleton', c: { k: '#000', B: '#f0f0e0', E: '#ff3030', S: '#f0f0e0', W: '#c8d0e0', G: '#8a6a3a' } },
    darkmage: { t: 'darkmage', c: { k: '#000', R: '#5a2888', r: '#341450', E: '#ffd030', S: '#9078a8', Y: '#d82848', O: '#d050ff', w: '#806878' } },
    imp:      { t: 'imp',   c: { k: '#000', R: '#d83848', Y: '#fff040', W: '#ffffff', P: '#6a3088' } },
    sylph:    { t: 'sylph', c: { k: '#000', C: '#80e8f8', S: '#f8e8f0', E: '#2050a0', W: '#e0fff8' } },
    ogre:     { t: 'ogre',  w: 32, h: 44, c: { k: '#000', H: '#f0e8c8', h: '#b8a880', G: '#6a8ab0', g: '#4a6488', E: '#ff3020', T: '#ffffff', S: '#d8d8e8', M: '#e0b040', A: '#902838', a: '#5a1420' } },
    shaman:   { t: 'shaman', c: { k: '#000', R: '#7a6038', r: '#4a3820', S: '#a8c878', E: '#ff3030', Y: '#e0c060', O: '#a8a8b8', w: '#806040' } },
    goblinArcher: { t: 'goblinArcher', c: { k: '#000', G: '#68b040', H: '#3a7a3a', E: '#ff3030', t: '#f8f0d0', B: '#6a7a38', b: '#3a4a18', S: '#68b040', w: '#c09050' } },
    darkpriest: { t: 'darkpriest', c: { k: '#000', R: '#e8e8f0', r: '#9090a8', E: '#40ff80', S: '#c0c0d0', Y: '#30a060', O: '#40e080', w: '#a0a0b8' } },
    tree:     { t: 'tree',  c: { k: '#000', G: '#3aa048', g: '#1e6a2c', L: '#80d870', T: '#8a5a2a', t: '#5a3818' } },
    rock:     { t: 'rock',  c: { k: '#000', A: '#a8a8b8', a: '#6a6a7c', W: '#e0e0ec' } },
  };

  const cache = {};

  function build(id, mode) {
    const def = DEFS[id] || DEFS.slime;
    const w = def.w || 16, h = def.h || 24;
    const src = TEMPLATES[def.t];
    // 下詰め：足りない行は上に空白を足す
    const rows = Array(Math.max(0, h - src.length)).fill('').concat(src).slice(-h);
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    for (let y = 0; y < h; y++) {
      const row = (rows[y] || '').padEnd(w, '.').slice(0, w);
      for (let x = 0; x < w; x++) {
        const ch = row[x];
        if (ch === '.' || !def.c[ch]) continue;
        let col = def.c[ch];
        if (ch !== 'k') {
          if (mode === 'flash') col = '#ffffff';
          else if (mode === 'gray') col = tint(col, 'gray');
          else if (mode === 'red') col = tint(col, 'red');
        }
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return cv;
  }

  function tint(hex, kind) {
    let n = hex.slice(1);
    if (n.length === 3) n = n.split('').map((c) => c + c).join('');
    const v = parseInt(n, 16);
    const r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
    if (kind === 'red') {
      return `rgb(${Math.min(255, Math.round(r * 0.5 + 150))},${Math.round(g * 0.3)},${Math.round(b * 0.3)})`;
    }
    const m = Math.round((r * 0.3 + g * 0.59 + b * 0.11) * 0.55);
    return `rgb(${m},${m},${m + 8})`;
  }

  MB.Sprites = {
    get(id, mode = 'normal') {
      const key = id + ':' + mode;
      if (!cache[key]) cache[key] = build(id, mode);
      return cache[key];
    },
  };
})();
