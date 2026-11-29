// =============================================================
// mBattle - ドット絵スプライト（コードで生成するオリジナル）
// 16x16 の文字マップ + パレットからキャンバスを作る
// 向き： up = 後ろ姿（味方・画面上を向く） / down = 正面（敵・画面下を向く）
// =============================================================
(function () {
  // 人型は「体12文字 + 武器4文字」で組み立てる
  const J = (rows) => rows.map((r) => (Array.isArray(r) ? r.join('') : r));

  const TEMPLATES = {
    fighterUp: J([
      ['............', '....'],
      ['......kkkk..', '....'],
      ['.....khhhhk.', '....'],
      ['....khhhhhhk', '.k..'],
      ['....khhhhhhk', 'kwk.'],
      ['....kkhhhhkk', 'kwk.'],
      ['.....ksssk..', 'kwk.'],
      ['...kaaaaaaak', 'kwk.'],
      ['..kabbbbbbak', 'ksk.'],
      ['..ksbbbbbbsk', 'kk..'],
      ['..kkaaaaaakk', '....'],
      ['...kbbbbbbk.', '....'],
      ['....kaakaak.', '....'],
      ['....kaakaak.', '....'],
      ['...kkkk.kkkk', '....'],
      ['............', '....'],
    ]),
    fighterDown: J([
      ['............', '....'],
      ['......kkkk..', '....'],
      ['.....khhhhk.', '....'],
      ['....khhhhhhk', '.k..'],
      ['....khsssshk', 'kwk.'],
      ['....ksessesk', 'kwk.'],
      ['.....kssssk.', 'kwk.'],
      ['...kaaaaaaak', 'kwk.'],
      ['..kaabaabaak', 'ksk.'],
      ['..ksaaaaaask', 'kk..'],
      ['..kkaaaaaakk', '....'],
      ['...kbbbbbbk.', '....'],
      ['....kaakaak.', '....'],
      ['....kaakaak.', '....'],
      ['...kkkk.kkkk', '....'],
      ['............', '....'],
    ]),
    robedUp: J([
      ['......kkkk..', '.k..'],
      ['.....khhhhk.', 'kwk.'],
      ['....khhhhhhk', 'kwk.'],
      ['....khhhhhhk', 'kwk.'],
      ['....khhhhhhk', 'kwk.'],
      ['....kkhhhhkk', 'kwk.'],
      ['...kaaaaaaak', 'ksk.'],
      ['..kaaabbaaak', 'kwk.'],
      ['..kaaabbaaak', 'kwk.'],
      ['..kaaabbaaak', 'kwk.'],
      ['.kaaaabbaaak', 'kwk.'],
      ['.kaaaabbaaak', 'kwk.'],
      ['.kaaaaaaaaak', 'kwk.'],
      ['.kaaaaaaaaak', '.k..'],
      ['.kkkkkkkkkkk', '....'],
      ['............', '....'],
    ]),
    robedDown: J([
      ['......kkkk..', '.k..'],
      ['.....khhhhk.', 'kwk.'],
      ['....khhhhhhk', 'kwk.'],
      ['....khsssshk', 'kwk.'],
      ['....khsesehk', 'kwk.'],
      ['....kkssssk.', 'kwk.'],
      ['...kaakkkkak', 'ksk.'],
      ['..kaaabbaaak', 'kwk.'],
      ['..kaaabbaaak', 'kwk.'],
      ['..kaaabbaaak', 'kwk.'],
      ['.kaaaabbaaak', 'kwk.'],
      ['.kaaaabbaaak', 'kwk.'],
      ['.kaaaaaaaaak', 'kwk.'],
      ['.kaaaaaaaaak', '.k..'],
      ['.kkkkkkkkkkk', '....'],
      ['............', '....'],
    ]),
    mageUp: J([
      ['......kk....', '.k..'],
      ['.....khhk...', 'kwk.'],
      ['....khhhhk..', 'kwk.'],
      ['..kkhhhhhhkk', 'kwk.'],
      ['.khhhhhhhhhk', 'kwk.'],
      ['..kknnnnnnkk', 'kwk.'],
      ['...knnnnnnk.', 'ksk.'],
      ['..kaannnnaak', 'kwk.'],
      ['..kaaabbaaak', 'kwk.'],
      ['..kaaabbaaak', 'kwk.'],
      ['.kaaaabbaaak', 'kwk.'],
      ['.kaaaabbaaak', 'kwk.'],
      ['.kaaaaaaaaak', 'kwk.'],
      ['.kaaaaaaaaak', '.k..'],
      ['.kkkkkkkkkkk', '....'],
      ['............', '....'],
    ]),
    mageDown: J([
      ['......kk....', '.k..'],
      ['.....khhk...', 'kwk.'],
      ['....khhhhk..', 'kwk.'],
      ['..kkhhhhhhkk', 'kwk.'],
      ['.khhhhhhhhhk', 'kwk.'],
      ['..knssssssnk', 'kwk.'],
      ['..knseesesnk', 'ksk.'],
      ['..kaksssskak', 'kwk.'],
      ['..kaaabbaaak', 'kwk.'],
      ['..kaaabbaaak', 'kwk.'],
      ['.kaaaabbaaak', 'kwk.'],
      ['.kaaaabbaaak', 'kwk.'],
      ['.kaaaaaaaaak', 'kwk.'],
      ['.kaaaaaaaaak', '.k..'],
      ['.kkkkkkkkkkk', '....'],
      ['............', '....'],
    ]),
    slimeUp: [
      '................',
      '................',
      '................',
      '................',
      '................',
      '.......kk.......',
      '.....kkggkk.....',
      '....kggwwggk....',
      '...kggwwggggk...',
      '...kggggggggk...',
      '..kggggggggggk..',
      '..kggggggggggk..',
      '..kgddggggddgk..',
      '...kkddddddkk...',
      '.....kkkkkk.....',
      '................',
    ],
    slimeDown: [
      '................',
      '................',
      '................',
      '................',
      '................',
      '.......kk.......',
      '.....kkggkk.....',
      '....kggwwggk....',
      '...kggwwggggk...',
      '...kggggggggk...',
      '..kggekggekggk..',
      '..kggggggggggk..',
      '..kgddggggddgk..',
      '...kkddddddkk...',
      '.....kkkkkk.....',
      '................',
    ],
    batDown: [
      '................',
      '................',
      '................',
      'k..............k',
      'kk....k..k....kk',
      'kpk...kkkk...kpk',
      'kppk.kppppk.kppk',
      'kpppkprpprpkpppk',
      'kppppppppppppppk',
      '.kppppkppkppppk.',
      '..kpp.kppk.kppk.',
      '...kk..kk...kk..',
      '................',
      '................',
      '................',
      '................',
    ],
    batUp: [
      '................',
      '................',
      '................',
      'k..............k',
      'kk....k..k....kk',
      'kpk...kkkk...kpk',
      'kppk.kppppk.kppk',
      'kpppkppppppkpppk',
      'kppppppppppppppk',
      '.kppppkppkppppk.',
      '..kpp.kppk.kppk.',
      '...kk..kk...kk..',
      '................',
      '................',
      '................',
      '................',
    ],
    rock: [
      '................',
      '................',
      '................',
      '................',
      '.....kkkkk......',
      '....kwwaaak.....',
      '...kwaaaaaakk...',
      '..kwaaaaaaaaak..',
      '..kaaaaaabaaak..',
      '.kaaaaaabbaaaak.',
      '.kaaabaaaaaabbk.',
      '.kabbbaaaabbbbk.',
      '..kbbbbbbbbbbk..',
      '...kkkkkkkkkk...',
      '................',
      '................',
    ],
    bush: [
      '................',
      '................',
      '.....kkkkk......',
      '...kkaaaaakk....',
      '..kaawaaaaaak...',
      '.kaawaaaabaaak..',
      '.kaaaaaaaabaak..',
      'kaaaabaaaaaaabk.',
      'kaaaaaaawaaaabk.',
      'kbaaaaaaaaaabbk.',
      '.kbbaaabaaabbk..',
      '..kkbbbbbbbkk...',
      '....kkwwkkk.....',
      '.....kwwk.......',
      '.....kkkk.......',
      '................',
    ],
  };

  // t: テンプレート名（Up/Down を後ろに付けて引く）
  const DEFS = {
    hero:     { t: 'fighter', c: { k: '#101018', h: '#8a4a1c', s: '#f0c090', e: '#202050', a: '#3060d0', b: '#d8d8e8', w: '#e8f0ff' } },
    warrior:  { t: 'fighter', c: { k: '#101018', h: '#c03020', s: '#e8b080', e: '#202020', a: '#8a909a', b: '#5a4838', w: '#d0a050' } },
    mage:     { t: 'mage',    c: { k: '#101018', h: '#6a34b0', n: '#e07a34', s: '#f0c8a0', e: '#202050', a: '#7a44c8', b: '#f0d040', w: '#a07040' } },
    priest:   { t: 'robed',   c: { k: '#101018', h: '#e8f0ff', s: '#f0c8a0', e: '#203070', a: '#f4f4fa', b: '#40a0e0', w: '#e0c040' } },
    thief:    { t: 'fighter', c: { k: '#101018', h: '#2a3a2a', s: '#e8b888', e: '#202020', a: '#3a9a48', b: '#7a5a3a', w: '#d8d8d8' } },
    slime:    { t: 'slime',   c: { k: '#0c2010', g: '#40c060', w: '#d0ffd0', e: '#103010', d: '#2a8a40' } },
    goblin:   { t: 'fighter', c: { k: '#101018', h: '#305020', s: '#78b848', e: '#ff3030', a: '#8a6440', b: '#5a3a20', w: '#b08050' } },
    bat:      { t: 'bat',     c: { k: '#100818', p: '#6a48b0', r: '#ff4040' } },
    skeleton: { t: 'fighter', c: { k: '#101018', h: '#ecece0', s: '#ecece0', e: '#200808', a: '#4a4a5a', b: '#ecece0', w: '#a8a8b8' } },
    darkmage: { t: 'robed',   c: { k: '#08040c', h: '#2a1040', s: '#18141c', e: '#ff3030', a: '#3a1c5c', b: '#b02848', w: '#c8c8c8' } },
    rock:     { t: 'rock',    c: { k: '#181818', a: '#8a8a92', b: '#5a5a64', w: '#c4c4cc' } },
    bush:     { t: 'bush',    c: { k: '#0c200c', a: '#2e8a3a', b: '#1c5c28', w: '#6a4a2a' } },
  };

  const cache = {};

  function rowsFor(def, dir) {
    return TEMPLATES[def.t + (dir === 'up' ? 'Up' : 'Down')] || TEMPLATES[def.t];
  }

  function build(id, mode, dir) {
    const def = DEFS[id] || DEFS.slime;
    const rows = rowsFor(def, dir);
    const cv = document.createElement('canvas');
    cv.width = 16; cv.height = 16;
    const ctx = cv.getContext('2d');
    for (let y = 0; y < 16; y++) {
      const row = (rows[y] || '').padEnd(16, '.').slice(0, 16);
      for (let x = 0; x < 16; x++) {
        const ch = row[x];
        if (ch === '.' || !def.c[ch]) continue;
        let col = def.c[ch];
        if (mode === 'flash') col = '#ffffff';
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
    const v = Math.round((r * 0.3 + g * 0.59 + b * 0.11) * 0.6);
    return `rgb(${v},${v},${v + 10})`;
  }

  MB.Sprites = {
    // dir: 'up'（後ろ姿） / 'down'（正面）
    get(id, mode = 'normal', dir = 'down') {
      const key = id + ':' + mode + ':' + dir;
      if (!cache[key]) cache[key] = build(id, mode, dir);
      return cache[key];
    },
  };
})();
