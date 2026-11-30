// =============================================================
// mBattle - ゲームデータ（定数・キャラクター・敵・呪文・アイテム・闘技場）
//
// 座標の考え方
//  ・フィールドは GRID×GRID マスの正方形
//  ・移動は「半歩」（半マス）単位。半歩 = 行動力1、1マス = 行動力2
//  ・キャラは1マスぶんの大きさ（見た目は縦1.5マス）。ボスは2×2マス
//  ・距離や射程は「マス」で表す
// =============================================================
window.MB = window.MB || {};

MB.CONST = {
  GRID: 11,           // フィールドのマス数（正方形）
  CELL: 16,           // 1マスのドット数
  TOP_MARGIN: 8,      // 最上段のキャラの頭がはみ出す分の余白（ドット）
  SCALE: 4,           // 描画倍率
  STEP_TIME: 0.075,   // 半歩の移動にかかる秒数
  ATTACK_AP: 4,       // 体当たり攻撃の行動力
  ITEM_AP: 4,         // アイテム使用の行動力
  LOW_HP: 0.3,        // これ未満で瀕死（赤く点滅）
  MAX_ENEMY_PER_TYPE: 4,
};

// 呪文・特技（range / radius / length / width はマス単位）
// type: single(単体) / area(範囲) / line(直線貫通) / all(相手全体)
//       summon(召喚) / wall(目の前に障害物を作る)
// target: enemy(相手側) / ally(味方側)
MB.SPELLS = {
  heal:      { name: 'ヒール',           type: 'single', target: 'ally',  range: 5, heal: 32, ap: 6,  color: '#7dffa0' },
  brightRay: { name: 'ブライトレイ',     type: 'line',   target: 'enemy', length: 8, width: 1, power: 1.0, ap: 12, color: '#fff27a' },
  sylph:     { name: '精霊召喚',         type: 'summon', target: 'ally',  unit: 'sylph', count: 1, max: 1, ap: 14, color: '#a0f0ff' },
  shield:    { name: 'シールド',         type: 'wall',   target: 'ally',  ap: 6,  color: '#c8c8d8' },
  flare:     { name: 'フレア',           type: 'single', target: 'enemy', range: 4, power: 1.0, ap: 8,  color: '#ff7a30' },
  darkFire:  { name: 'ダークフレイム',   type: 'single', target: 'enemy', range: 5, power: 0.85, ap: 8, color: '#c050ff' },
  darkRay:   { name: 'ダークレイ',       type: 'line',   target: 'enemy', length: 8, width: 1, power: 0.75, ap: 12, color: '#d060ff' },
  // ボス用
  quake:     { name: 'グランドクエイク', type: 'all',    target: 'enemy', power: 0.6, ap: 12, color: '#d8a050' },
  deathRay:  { name: 'デスレイ',         type: 'line',   target: 'enemy', length: 9, width: 1.2, power: 1.1, ap: 10, color: '#ff4060' },
  imps:      { name: '魔獣召喚',         type: 'summon', target: 'ally',  unit: 'imp', count: 2, max: 2, ap: 10, color: '#ff80c0' },
};

// 弓（ジル）：8方向の直線上に敵がいて、間に何もない時だけ撃てる
MB.BOW = { name: '弓', range: 7, ap: 5, power: 0.9, double: 0.3 };

// 主人公の特別コマンド
MB.ROAR = { name: '咆哮', push: 4, hpCost: 0.3 };   // 敵全体を4半歩（2マス）後方へ。残り行動力とHP30%を失う

MB.AI_LABELS = {
  player: '操作', brute: '突撃', hitAndRun: 'ヒット＆アウェイ', wanderer: '気まぐれ', erratic: '飛びまわる',
  caster: '呪文使い', sage: '呪文の達人', paladin: '攻撃＋回復', archer: '弓使い', boss: 'ボス',
};

// 味方（名前と人数は固定。能力値は編成画面で変更できる）
// verb … 通常攻撃のときの表現（「レインがスライムに切りつけた」）
MB.PARTY = [
  { id: 'rain',  name: 'レイン',   job: '主人公',     hp: 150, ap: 28, str: 28, def: 16, spd: 14, spells: [],                                 ai: 'player',  sprite: 'rain',  verb: '切りつけた', isHero: true, special: 'roar' },
  { id: 'mia',   name: 'ミア',     job: '呪文の達人', hp: 85,  ap: 22, str: 10, def: 8,  spd: 13, spells: ['heal', 'brightRay', 'sylph', 'shield'], ai: 'sage',    sprite: 'mia',   verb: '杖で叩いた' },
  { id: 'aisha', name: 'アイシャ', job: '剣と回復',   hp: 110, ap: 24, str: 21, def: 13, spd: 15, spells: ['flare', 'heal', 'shield'],          ai: 'paladin', sprite: 'aisha', verb: '斬りかかった' },
  { id: 'jill',  name: 'ジル',     job: '弓使い',     hp: 95,  ap: 26, str: 19, def: 10, spd: 18, spells: [],                                 ai: 'archer',  sprite: 'jill',  verb: '短剣で突いた', bow: true },
];

// 敵（counts = [1戦目, 2戦目, 3戦目] の出現数）
MB.ENEMY_TYPES = [
  { id: 'slime',    name: 'スライム',     hp: 45, ap: 14, str: 13, def: 6,  spd: 6,  spells: [], ai: 'wanderer',  sprite: 'slime',    verb: '体当たりした',   counts: [2, 1, 0] },
  { id: 'goblin',   name: 'ゴブリン',     hp: 60, ap: 18, str: 16, def: 10, spd: 12, spells: [], ai: 'hitAndRun', sprite: 'goblin',   verb: '襲い掛かった',   counts: [1, 2, 1] },
  { id: 'bat',      name: 'ナイトバット', hp: 36, ap: 26, str: 11, def: 5,  spd: 22, spells: [], ai: 'erratic',   sprite: 'bat',      verb: '噛みついた',     counts: [0, 2, 0] },
  { id: 'skeleton', name: 'スケルトン',   hp: 85, ap: 16, str: 20, def: 14, spd: 9,  spells: [], ai: 'brute',     sprite: 'skeleton', verb: '切りつけた',     counts: [0, 1, 0],
    heavy: [{ name: '強打', chance: 0.3, power: 1.5, knock: 2 }] },
  { id: 'darkmage', name: 'ダークメイジ', hp: 55, ap: 20, str: 10, def: 8,  spd: 13, spells: ['darkFire', 'darkRay'], ai: 'caster', sprite: 'darkmage', verb: '杖で叩いた', counts: [0, 1, 1] },
];

// 3戦目のボス（2×2マス）
//  強打：1マス吹き飛ばす / 豪打：何かにぶつかるまで吹き飛ばす
//  HPが半分を切ると「デスレイ」「魔獣召喚」を使い、行動力も増えて必死にあがく
MB.BOSS = {
  id: 'ogre', name: 'オーガロード', hp: 420, ap: 24, str: 30, def: 18, spd: 10, size: 4,
  spells: ['quake', 'deathRay', 'imps'], desperate: ['deathRay', 'imps'],
  ai: 'boss', sprite: 'ogre', verb: '棍棒を振り下ろした', boss: true,
  heavy: [
    { name: '豪打', chance: 0.12, power: 1.8, knock: 'wall' },
    { name: '強打', chance: 0.25, power: 1.5, knock: 2 },
  ],
};

// 召喚されるユニット
MB.SUMMONS = {
  sylph: { id: 'sylph', name: 'シルフ', hp: 40, ap: 20, str: 15, def: 6, spd: 16, spells: [], ai: 'brute',   sprite: 'sylph', verb: '風の刃を放った', summon: true },
  imp:   { id: 'imp',   name: 'インプ', hp: 34, ap: 20, str: 13, def: 6, spd: 15, spells: [], ai: 'erratic', sprite: 'imp',   verb: '引っかいた',     summon: true },
};

// 障害物（HPがあり、敵も味方も攻撃できる。0になると壊れて通れる）
MB.OBJECTS = {
  tree:  { id: 'tree', name: '木', hp: 40, ap: 0, str: 0, def: 4, spd: 0, sprite: 'tree' },
  rock:  { id: 'rock', name: '岩', hp: 30, ap: 0, str: 0, def: 6, spd: 0, sprite: 'rock' },
};

// アイテム（3戦の間、補充されない）
// target: ally(生存中の味方) / dead(倒れた味方) / point(地点) / wall(行動中のキャラの目の前に岩)
MB.ITEMS = {
  potion:   { name: 'ポーション',       target: 'ally',  heal: 40,  desc: 'HPを40回復', count: 4 },
  hipotion: { name: 'ハイポーション',   target: 'ally',  heal: 100, desc: 'HPを100回復', count: 2 },
  feather:  { name: 'いのちのはね',     target: 'dead',  revive: 0.3, desc: '倒れた味方を復活', count: 1 },
  bomb:     { name: 'ばくだん',         target: 'point', damage: 30, radius: 1.5, range: 6, desc: '範囲に30ダメージ', count: 2 },
  stone:    { name: 'シールドストーン', target: 'wall',  desc: '目の前に岩を作る', count: 2 },
};

// 闘技場：各試合の木の数と地面
MB.STAGES = [
  { title: '第１試合', trees: 3, ground: 'grass' },
  { title: '第２試合', trees: 4, ground: 'dirt' },
  { title: '最終試合', trees: 2, ground: 'stone', boss: true },
];

MB.STAT_LIMITS = {
  hp: [1, 999], ap: [4, 99], str: [1, 99], def: [1, 99], spd: [1, 99],
};
