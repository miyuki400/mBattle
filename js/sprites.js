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
  // ---------------- カットイン用の顔（32×32） ----------------
  // 左半分を描いて左右反転。キャラごとに一部の行を描きかえ、
  // 左右非対称の飾り（はちまきの端・羽根など）は反転後に上書きする
  const FACE_BASE = [
    '................',
    '........kkkkkkkk',
    '.....kkkHHHHHHHH',
    '....kHHHHHHHHHHH',
    '...kHHHHHHHHHHHH',
    '..kHHHHHhHHHHHHH',
    '..kHHHHhHHHHHHHH',
    '.kHHHHhHHHHHHHHH',
    '.kHHHhHHHHhHHHHH',
    '.kHHHHHHHhSSHHHH',
    '.kHHHHHHhSSSShHH',
    '.kHHHHHhSSSSSShH',
    '.kHHHHhSSSSSSSSh',
    // 目：縦長の黒目。右上が三角に欠けて白く光る（90年代アニメ風）
    '.kHHHkSkkkkSSSSS',
    '.kHHkSkEEBBkSSSS',
    '.kHHkSkEEBEkSSSS',
    '.kHkSSkEEEEkSSSS',
    '.kHkSSkEEEEkSSSS',
    '.kHkSSkEeeEkSSSS',
    '.kHkSsSkEEkSSSSS',
    '..kHkssSkkSSSSSS',
    '..kHHkssSSSSSSSS',
    '...kHkSSSSSSSkSS',
    '...kkSSSSSSSSSkk',
    '....kkSSSSSSSSSS',
    '......kkSSSSSSSS',
    '........kkkSSSSS',
    '.......kCCCkSSSS',
    '.....kkCCCCCkkkk',
    '...kkCCCCCCCCCCC',
    '..kCCCCcCCCCCCCC',
    '.kCCCCCCCCCCCCCC',
  ];
  // rows の r 行 c 列から str を書き込む
  function put(rows, r, c, str) {
    const row = rows[r].padEnd(c + str.length, '.');
    rows[r] = row.slice(0, c) + str + row.slice(c + str.length);
  }
  // 髪のボリューム：頭のてっぺん（新しい座標の0〜12行目、左半分20列）
  const HAIR_CROWN = [
    '..........kkkkkkkkkk',
    '.......kkkHHHHHHHHHH',
    '.....kkHHHHHHHHHHHHH',
    '....kHHHHHHhHHHHHHHH',
    '...kHHHHHHhHHHHHHHHH',
    '..kHHHHHHhHHHHHHhHHH',
    '..kHHHHHhHHHHHHhHHHH',
    '.kHHHHHhHHHHHHhHHHHH',
    '.kHHHHhHHHHHHhHHHHHH',
    'kHHHHhHHHHHHhHHHHHHH',
    'kHHHhHHHHHHhHHHHhHHH',
    'kHHHhHHHHHhHHHHhHHHH',
    'kHHhHHHHHhHHHHhHHHHH',
  ];
  // 顔の横に広がる髪（もとの9行目以降の左端6列を差しかえる）
  const SIDE_HAIR = {
    9: 'kHHhHH', 10: 'kHHhHH', 11: 'kHhHHH', 12: 'kHhHHH', 13: 'kHhHHk', 14: 'kHhHHk',
    15: 'kHhHHk', 16: 'kHhHk.', 17: 'kHhHk.', 18: 'kHHhk.', 19: '.kHHk.', 20: '.kHhk.',
    21: '.kHHk.', 22: '..kHk.', 23: '..kk..',
  };
  // 顔（40×36）：もとの32×32の顔に、頭の上と左右へ髪を足して大きくする
  //  editOld  … もとの座標（左半分16列・32行）での描きかえ（眉・長い髪・肩など）
  //  editNew  … 新しい座標（左半分20列・36行）での描きかえ（帽子・リボンなど）
  //  editFull … 左右反転したあと（40列）の描きかえ（左右非対称の飾り）
  function face(editOld, editNew, editFull) {
    const old = FACE_BASE.slice();
    if (editOld) editOld(old);
    const half = HAIR_CROWN.slice();
    for (let r = 9; r < 32; r++) {
      const side = SIDE_HAIR[r] || '......';
      half.push(side + old[r].padEnd(16, '.').slice(2));
    }
    if (editNew) editNew(half);
    const full = half.map((r) => { const h = r.padEnd(20, '.').slice(0, 20); return h + h.split('').reverse().join(''); });
    // 右目の光も左目と同じ向き（右上）にそろえる
    put(full, 18, 24, 'kEEBBk');
    put(full, 19, 24, 'kEEBEk');
    if (editFull) editFull(full);
    return full;
  }
  // レインの剣（体の左に3列ぶん足す）
  function withSword(body) {
    const SW = ['...', '.k.', 'kWk', 'kWk', 'kWk', 'kWk', 'kWk', 'kWk', 'kWk', 'kWk', 'kWk', 'GGG', 'kwk', '.k.'];
    return body.map((r, i) => (SW[i] || '...') + r.padEnd(16, '.').slice(0, 16) + '...');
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
    // レイン：左手に剣（体16列の左に剣3列、右に余白3列で中心をそろえる）
    rain: withSword([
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
      // マント：肩に金の留め具、背中をおおって裾が少し右へなびく
      '..kkGkkrrkkGkk..',
      '.kCCCCCCCCCCCCk.',
      'kSCCCCcCCcCCCCSk',
      'kSkCCCcCCcCCCkSk',
      '..kCCcCCCCcCCk..',
      '..kCCcCCCCcCCCk.',
      '...kCcCCCCCcCCk.',
      '..kCCcCCCCCcCCCk',
      '..kCcCCCCCCCcCCk',
      '..kGGGGGGGGGGGGk',
      '...kkLLkkLLkkkk.',
      '....kLLkkLLk....',
      '...kBBBkkBBBk...',
      '...kkkkkkkkkk...',
    ]),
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
      // 首まわりのファー
      '..kFFFkYYkFFFk..',
      '.kFFfFFFYyFFfFFk',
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
      // 右手に弓
      '..kHHhHHHHhHHkk.',
      '..SkHHHHHHHHkSw.',
      '....kkkkkWWWk.w.',
      '...kAAAAQQQAk.ww',
      '..kSAAAAQQAASkSw',
      '..kSAAAQQAAASkww',
      '...kBBBBBBBBk.ww',
      '...kAAAQQAAAk.w.',
      '...kAAAAAAAAk.k.',
      '....kLLkkLLk....',
      '....kLLkkLLk....',
      '...kBBBkkBBBk...',
      '...kkkkkkkkkk...',
    ],

    // ---------------- 顔（カットイン） ----------------
    faceRain: face((o) => {
      // 吊り上がった眉（外側が高く、内側が低い）
      put(o, 10, 6, 'kkS');
      put(o, 11, 7, 'kkkS');
      put(o, 12, 9, 'kkkkS');
      // 口：への字できりっと
      put(o, 22, 13, 'Skk');
      put(o, 23, 13, 'kSS');
      // 肩にかかるマントと金の留め具
      put(o, 28, 4, 'kkPPkCCCCkkk');
      put(o, 29, 2, 'kkPPPPGkCCCCCC');
      put(o, 30, 1, 'kPPPPpPGkCCCCC');
      put(o, 31, 0, 'kPPPPPPPGkCCCC');
    }, (h) => {
      // ツンツン頭＋赤いはちまき
      put(h, 0, 0, '.....k....k....k...k');
      put(h, 1, 0, '....kHk..kHk..kHk.kH');
      put(h, 2, 0, '...kHHHkkHHHkkHHHkHH');
      put(h, 3, 0, '..kHHHHHHHHHHHHHHHHH');
      put(h, 4, 0, '.kHHHHHHhHHHHHHHHHHH');
      put(h, 10, 0, 'kRRRRRRRRRRRRRRRRRRR');
      put(h, 11, 0, 'kRrRRRRRRRRRRRRRRRRR');
    }, (f) => {
      // はちまきの結び目と端（右側だけ）
      put(f, 10, 37, 'kRk');
      put(f, 11, 36, 'kRRk');
      put(f, 12, 37, 'kRRk');
      put(f, 13, 38, 'kk');
    }),
    faceMia: face((o) => {
      put(o, 21, 5, 'ss');
    }, (h) => {
      // 二つ結びのリボン＋腰まである長い髪
      put(h, 0, 0, '.kk.......');
      put(h, 1, 0, 'kYYk......');
      put(h, 2, 0, 'kYYYk.....');
      put(h, 3, 0, '.kYYk.....');
      put(h, 4, 0, '..kk.');
      for (let r = 24; r < 36; r++) put(h, r, 0, r < 33 ? 'kHHhHk' : 'kHhHHk');
    }),
    faceAisha: face((o) => {
      put(o, 28, 0, '.....kkMMMMMkkkk');
      put(o, 29, 0, '...kkMMMMMMMCCCC');
      put(o, 30, 0, '..kMMMMMMMMCCCCC');
    }, (h) => {
      // 金髪に赤いカチューシャ
      put(h, 7, 1, 'kRRRRRRRRRRRRRRRRRR');
      put(h, 8, 1, 'kRRRRRRRRRRRRRRRRRR');
    }),
    faceJill: face(null, (h) => {
      // 緑の帽子（つば付き）。帽子の下から髪がはみ出る
      put(h, 0, 0, '....................');
      put(h, 1, 0, '.........kkkkkkkkkkk');
      put(h, 2, 0, '.......kkGGGGGGGGGGG');
      put(h, 3, 0, '.....kkGGGGGGGGGGGGG');
      put(h, 4, 0, '....kGGGGGgGGGGGGGGG');
      put(h, 5, 0, '...kGGGGgGGGGGGGGGGG');
      put(h, 6, 0, '...kGGGgGGGGGGGGGGGG');
      put(h, 7, 0, '..kGGGGGGGGGGGGGGGGG');
      put(h, 8, 0, 'kggggggggggggggggggg');
      put(h, 9, 0, '.kkkkkkkkkkkkkkkkkkk');
      put(h, 10, 0, 'kHHHhHHHHHHhHHHHhHHH');
    }, (f) => {
      // 帽子の赤い羽根（右側だけ）
      put(f, 0, 30, '...kk');
      put(f, 1, 29, '..kFFk');
      put(f, 2, 28, '..kFFk');
      put(f, 3, 27, '..kFFk');
      put(f, 4, 27, '.kFFk');
      put(f, 5, 27, 'kFk');
    }),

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
    poisonball: [
      '.......kk.......',
      '......kGGk......',
      '.....kkGGkk.....',
      '...kkPPPPPPkk...',
      '..kPPpPPPPPPPk..',
      '.kPPPPPGPPPPPPk.',
      '.kPpPkkPPPkkPPk.',
      'kPPPkWEkPkWEkPPk',
      'kPPPkEEkPkEEkPPk',
      'kPGPPkkPPPkkPPPk',
      'kPPPPPPkkkPPPGPk',
      '.kPPpPPPPPPPPPk.',
      '.kPPPPGPPPPpPPk.',
      '..kPPPPPPPPPPk..',
      '...kkPPPPPPkk...',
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
    rain:     { t: 'rain',  w: 22, c: { k: '#000', H: '#e8402a', h: '#981c10', R: '#3a80f8', r: '#1a44b0', S: '#f8c898', C: '#c81830', c: '#78101e', G: '#f8c838', B: '#7a4418', L: '#3a2c50', W: '#e8f0ff', w: '#8a5a28' } },
    mia:      { t: 'mia',   c: { k: '#000', P: '#ff88c0', p: '#c84888', Y: '#fff070', S: '#f8d0b0', W: '#fff4fa', w: '#e0a8c8' } },
    aisha:    { t: 'aisha', c: { k: '#000', Y: '#ffc030', y: '#d07810', R: '#ff8a20', r: '#b85010', S: '#f8c8a0', M: '#d8e0f0', B: '#7a4a28', W: '#e8f0ff', F: '#fff6e6', f: '#d8c0a0' } },
    jill:     { t: 'jill',  c: { k: '#000', F: '#f04848', G: '#2a7050', g: '#18483a', H: '#68d050', h: '#2a8030', S: '#f0c090', A: '#50a040', Q: '#a06830', W: '#f0f0f0', B: '#6a4020', L: '#3a5030', w: '#c09060' } },
    face_rain:  { t: 'faceRain',  w: 40, h: 36, c: { k: '#000', H: '#e8402a', h: '#981c10', R: '#3a80f8', r: '#1a44b0', S: '#f8c898', s: '#f09080', E: '#101830', e: '#3868c8', B: '#ffffff', C: '#e03838', c: '#981e22', P: '#c81830', p: '#78101e', G: '#f8c838' } },
    face_mia:   { t: 'faceMia',   w: 40, h: 36, c: { k: '#000', H: '#ff88c0', h: '#c84888', Y: '#fff070', S: '#f8d8c0', s: '#f8a0a8', E: '#301020', e: '#c04890', B: '#ffffff', C: '#fff4fa', c: '#e0a8c8' } },
    face_aisha: { t: 'faceAisha', w: 40, h: 36, c: { k: '#000', H: '#ffc030', h: '#d07810', R: '#ffffff', S: '#f8d0a8', s: '#f8a090', E: '#0c2040', e: '#3090e0', B: '#ffffff', C: '#ff8a20', c: '#b85010', M: '#d8e0f0' } },
    face_jill:  { t: 'faceJill',  w: 40, h: 36, c: { k: '#000', H: '#68d050', h: '#2a8030', G: '#2a7050', g: '#18483a', F: '#f04848', S: '#f0c090', s: '#f09878', E: '#102818', e: '#38a050', B: '#ffffff', C: '#50a040', c: '#2a6a28' } },
    slime:    { t: 'slime', c: { k: '#000', G: '#48d068', g: '#208840', W: '#e0ffe0' } },
    goblin:   { t: 'goblin', c: { k: '#000', G: '#78c048', E: '#ff3030', t: '#f8f0d0', B: '#9a6a38', b: '#5a3a18', S: '#78c048', W: '#a07040', w: '#806030' } },
    bat:      { t: 'bat',   c: { k: '#000', P: '#7850c0', p: '#4a2c88', E: '#ff4040', W: '#ffffff' } },
    skeleton: { t: 'skeleton', c: { k: '#000', B: '#f0f0e0', E: '#ff3030', S: '#f0f0e0', W: '#c8d0e0', G: '#8a6a3a' } },
    darkmage: { t: 'darkmage', c: { k: '#000', R: '#5a2888', r: '#341450', E: '#ffd030', S: '#9078a8', Y: '#d82848', O: '#d050ff', w: '#806878' } },
    poisonball: { t: 'poisonball', c: { k: '#000', P: '#9a48c8', p: '#c890f0', G: '#78e040', W: '#ffffff', E: '#200830' } },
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
          else if (mode === 'stone') col = tint(col, 'stone');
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
    if (kind === 'stone') {
      // 石化：明るさだけ残して灰色の石の色に
      const l = Math.round((r * 0.3 + g * 0.59 + b * 0.11) * 0.55 + 70);
      return `rgb(${l},${l - 4},${l - 14})`;
    }
    if (kind === 'red') {
      return `rgb(${Math.min(255, Math.round(r * 0.5 + 150))},${Math.round(g * 0.3)},${Math.round(b * 0.3)})`;
    }
    const m = Math.round((r * 0.3 + g * 0.59 + b * 0.11) * 0.55);
    return `rgb(${m},${m},${m + 8})`;
  }

  MB.Sprites = {
    has(id) { return !!DEFS[id]; },
    // 行動順などのアイコン：味方は前向きの顔（カットインの顔を切り抜き）、それ以外はキャラチップ
    icon(id) {
      const key = 'icon:' + id;
      if (cache[key]) return cache[key];
      const face = DEFS['face_' + id] ? this.get('face_' + id) : null;
      if (!face) return (cache[key] = this.get(id));
      const cv = document.createElement('canvas');
      cv.width = 30; cv.height = 30;
      cv.getContext('2d').drawImage(face, 5, 4, 30, 30, 0, 0, 30, 30);
      return (cache[key] = cv);
    },
    get(id, mode = 'normal') {
      const key = id + ':' + mode;
      if (!cache[key]) cache[key] = build(id, mode);
      return cache[key];
    },
  };
})();
