// =============================================================
// mBattle - ドット絵スプライト（コードで生成するオリジナル）
//  ・キャラチップは 横16 × 縦24 ドット（= 横1マス × 縦1.5マス）
//  ・味方は後ろ姿（画面上を向く）、敵は正面（画面下を向く）
//  ・足元がマスの下端にそろうよう、下詰めで配置する
// =============================================================
(function () {
  // 人型は「体13列 + 武器3列」で組み立てる
  function combine(body, weapon) {
    return body.map((r, i) => r.padEnd(13, '.').slice(0, 13) + (weapon[i] || '...').padEnd(3, '.').slice(0, 3));
  }

  // ---- 体のパーツ（13列、中央は6列目） ----
  const HEAD_HAIR = [
    '....kkkkk....',
    '...kHHHHHk...',
    '..kHHHHHHHk..',
    '..kHHhHhHHk..',
    '..kHhHHHhHk..',
    '..khHHHHHhk..',
    '...khhhhhk...',
    '....kSSSk....',
  ];
  const HEAD_HELM = [
    '..k.kkkkk.k..',
    '.kYkMMMMMkYk.',
    '.kYMMMMMMMYk.',
    '..kMMmMmMMk..',
    '..kMMMMMMMk..',
    '..kmMMMMMmk..',
    '...kHHHHHk...',
    '....kSSSk....',
  ];
  const HEAD_BANDANA = [
    '....kkkkk....',
    '...kRRRRRk...',
    '..kRRRRRRRk..',
    '..krRRRRRrk..',
    '..kHHHkHHHk..',
    '..kHhkRkhHk..',
    '...khkRkhk...',
    '....kSSSk....',
  ];
  const BODY_ARMOR = [
    'kAAAkCCCkAAAk',
    'kAaAkCCCkAaAk',
    'kSkkCCCCCkkSk',
    '.kkCCCCCCCkk.',
    '.kCCCcCcCCCk.',
    '.kCCcCCCcCCk.',
    '.kBBBBBBBBBk.',
    '.kcCCCCCCCck.',
    '..kcccccccK..',
    '..kLLkkkLLk..',
    '..kLLk.kLLk..',
    '.kBBBk.kBBBk.',
    '.kkkkk.kkkkk.',
  ];
  const BODY_VEST = [
    'kAAAkCCCkAAAk',
    'kAaAkCCCkAaAk',
    'kSkkCCCCCkkSk',
    '.kkCCCCCCCkk.',
    '..kCCcCcCCk..',
    '..kCCCCCCCk..',
    '.kBBBBBBBBBk.',
    '..kLLLLLLLk..',
    '..kLLLkLLLk..',
    '..kLLk.kLLk..',
    '..kLLk.kLLk..',
    '.kBBBk.kBBBk.',
    '.kkkkk.kkkkk.',
  ];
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

  // 刀身 → つば(G) → 手(S) の順。手の行が体の手の行にそろうように前に空行を足して使う
  const W_SWORD = ['.k.', 'kWk', 'kWk', 'kWk', 'kWk', 'kWk', 'kWk', 'kWk', 'GGG', 'kSk', '.G.'];
  const W_AXE = ['...', 'kk.', 'GGk', 'GGk', 'kwk', '.w.', '.w.', '.w.', '.w.', '.w.', 'kSk', '.w.', '.w.', '.w.'];
  const W_DAGGER = ['...', '...', '...', '...', '...', '...', '.k.', 'kWk', 'kWk', 'GGG', 'kSk'];
  const W_STAFF = ['kOk', 'OOO', 'kOk', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', 'kSk', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.k.'];
  const W_RING = ['kOk', 'O.O', 'kOk', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', 'kSk', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.k.'];

  const MAGE_HEAD = [
    '......k......',
    '.....kHk.....',
    '....kHHhk....',
    '...kHHHHhk...',
    '.kkHHHHHHHkk.',
    'kHHHHHHHHHHHk',
    '.kkNNNNNNNkk.',
    '..kNNnNnNNk..',
    '...kNNNNNk...',
  ];
  const HOOD_BACK = [
    '....kkkkk....',
    '...kRRRRRk...',
    '..kRRRRRRRk..',
    '..kRRrRrRRk..',
    '..kRrRRRrRk..',
    '..kRRRRRRRk..',
    '..krRRRRRrk..',
    '...krrrrrk...',
  ];
  const HOOD_FRONT = [
    '....kkkkk....',
    '...kRRRRRk...',
    '..kRRRRRRRk..',
    '..kRkkkkkRk..',
    '..kRkEkEkRk..',
    '..kRkkkkkRk..',
    '..kRRkkkRRk..',
    '...krrrrrk...',
  ];

  const TEMPLATES = {
    knight: combine([...HEAD_HAIR, ...BODY_ARMOR], ['...', ...W_SWORD]),
    warrior: combine([...HEAD_HELM, ...BODY_ARMOR], [...W_AXE]),
    thief: combine([...HEAD_BANDANA, ...BODY_VEST], W_DAGGER),
    mage: combine([...MAGE_HEAD, ...ROBE], ['...', '...', ...W_STAFF]),
    priest: combine([...HOOD_BACK, ...ROBE], ['...', ...W_RING]),
    darkmage: combine([...HOOD_FRONT, ...ROBE], ['...', ...W_STAFF]),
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
      '................',
      '.....kkkkkk.....',
    ],
  };

  // パレット（k は輪郭）
  const DEFS = {
    hero:     { t: 'knight',   c: { k: '#000000', K: '#000000', H: '#b06428', h: '#6a3418', S: '#f8c898', A: '#5888f8', a: '#2848b8', C: '#d83828', c: '#882010', B: '#8a5a28', L: '#3848a8', W: '#f0f8ff', G: '#f8c838' } },
    warrior:  { t: 'warrior',  c: { k: '#000000', K: '#000000', Y: '#f8f0d8', M: '#a8b0c0', m: '#686c80', H: '#d84020', S: '#f0b888', A: '#a8b0c0', a: '#686c80', C: '#787c90', c: '#484c60', B: '#8a5a28', L: '#585060', G: '#d8e0f0', w: '#a87840' } },
    thief:    { t: 'thief',    c: { k: '#000000', R: '#38a848', r: '#206830', H: '#3a2a20', h: '#201810', S: '#f0b888', A: '#58b858', a: '#2a7838', C: '#806040', c: '#503820', B: '#5a3a18', L: '#504838', W: '#e8e8e8', G: '#c8a048' } },
    mage:     { t: 'mage',     c: { k: '#000000', H: '#7840c8', h: '#482080', N: '#f08838', n: '#b85818', R: '#8850d8', r: '#583098', S: '#f8c8a0', Y: '#f8d838', O: '#ff6848', w: '#b07838' } },
    priest:   { t: 'priest',   c: { k: '#000000', R: '#f0f0f8', r: '#a8b0c8', S: '#f8c8a0', Y: '#48a8f0', O: '#f8d838', w: '#c09040' } },
    slime:    { t: 'slime',    c: { k: '#000000', G: '#48d068', g: '#208840', W: '#e0ffe0' } },
    goblin:   { t: 'goblin',   c: { k: '#000000', G: '#78c048', E: '#ff3030', t: '#f8f0d0', B: '#9a6a38', b: '#5a3a18', S: '#78c048', W: '#a07040', w: '#806030' } },
    bat:      { t: 'bat',      c: { k: '#000000', P: '#7850c0', p: '#4a2c88', E: '#ff4040', W: '#ffffff' } },
    skeleton: { t: 'skeleton', c: { k: '#000000', B: '#f0f0e0', E: '#ff3030', S: '#f0f0e0', W: '#c8d0e0', G: '#8a6a3a' } },
    darkmage: { t: 'darkmage', c: { k: '#000000', R: '#5a2888', r: '#341450', E: '#ffd030', S: '#9078a8', Y: '#d82848', O: '#d050ff', w: '#806878' } },
  };

  const cache = {};

  function build(id, mode) {
    const def = DEFS[id] || DEFS.slime;
    const src = TEMPLATES[def.t];
    // 下詰め：24行に満たない分は上に空白を足す
    const rows = Array(Math.max(0, 24 - src.length)).fill('').concat(src).slice(-24);
    const cv = document.createElement('canvas');
    cv.width = 16; cv.height = 24;
    const ctx = cv.getContext('2d');
    for (let y = 0; y < 24; y++) {
      const row = (rows[y] || '').padEnd(16, '.').slice(0, 16);
      for (let x = 0; x < 16; x++) {
        const ch = row[x];
        if (ch === '.' || !def.c[ch]) continue;
        let col = def.c[ch];
        if (mode === 'flash') col = ch === 'k' || ch === 'K' ? '#000000' : '#ffffff';
        else if (mode === 'gray') col = gray(col);
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return cv;
  }

  function gray(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const v = Math.round((r * 0.3 + g * 0.59 + b * 0.11) * 0.55);
    return `rgb(${v},${v},${v + 8})`;
  }

  MB.Sprites = {
    W: 16,
    H: 24,
    get(id, mode = 'normal') {
      const key = id + ':' + mode;
      if (!cache[key]) cache[key] = build(id, mode);
      return cache[key];
    },
  };
})();
