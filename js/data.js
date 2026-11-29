// =============================================================
// mBattle - ゲームデータ（定数・キャラクター・敵・呪文・アイテム）
//
// 座標の考え方
//  ・フィールドは GRID×GRID マスの正方形
//  ・移動は「半歩」（半マス）単位。半歩 = 行動力1、1マス = 行動力2
//  ・キャラは1マスぶんの大きさ（見た目は縦1.5マス）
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
  MAX_ENEMY_PER_TYPE: 4,
};

// 呪文・特技（range / radius / length / width はマス単位）
// type: single(単体) / area(範囲) / line(直線貫通)
// target: enemy(相手側) / ally(味方側)
MB.SPELLS = {
  brave:    { name: 'ブレイブスラッシュ', type: 'single', target: 'enemy', range: 1.5, power: 1.8, ap: 8,  physical: true, color: '#ffffff' },
  fire:     { name: 'ファイア',         type: 'single', target: 'enemy', range: 5,   power: 1.0, ap: 8,  color: '#ff7a30' },
  blizzard: { name: 'ブリザード',       type: 'area',   target: 'enemy', range: 5,   radius: 1.5, power: 0.8, ap: 12, color: '#9fe0ff' },
  ray:      { name: 'ライトニングレイ', type: 'line',   target: 'enemy', length: 8,  width: 1, power: 0.95, ap: 12, color: '#fff27a' },
  heal:     { name: 'ヒール',           type: 'single', target: 'ally',  range: 5,   heal: 30, ap: 6,  color: '#7dffa0' },
  recover:  { name: 'リカバー',         type: 'area',   target: 'ally',  range: 0,   radius: 3, heal: 20, ap: 12, color: '#7dffa0' },
  holy:     { name: 'ホーリー',         type: 'single', target: 'enemy', range: 5,   power: 0.9, ap: 10, color: '#fffbe0' },
  needle:   { name: 'スローニードル',   type: 'single', target: 'enemy', range: 6,   power: 0.8, ap: 6,  physical: true, color: '#d0d0d0' },
  darkFire: { name: 'ダークフレイム',   type: 'single', target: 'enemy', range: 5,   power: 0.85, ap: 8, color: '#c050ff' },
  darkRay:  { name: 'ダークレイ',       type: 'line',   target: 'enemy', length: 8,  width: 1, power: 0.75, ap: 12, color: '#d060ff' },
};

// AI の性格
//  player     : プレイヤー操作（主人公）
//  brute      : まっすぐ殴りに行く
//  hitAndRun  : 殴っては離れる（無駄に下がる）
//  skirmisher : ヒットアンドアウェイ＋飛び道具
//  wanderer   : 気まぐれにうろうろする
//  erratic    : ジグザグに飛び回る
//  caster     : 距離を取って呪文。直線呪文は射程をはかる動き
//  healer     : 回復優先
MB.AI_LABELS = {
  player: '操作', brute: '突撃', hitAndRun: 'ヒット＆アウェイ', skirmisher: '遊撃',
  wanderer: '気まぐれ', erratic: '飛びまわる', caster: '呪文使い', healer: '回復役',
};

MB.DEFAULT_PARTY = [
  { id: 'hero',  name: 'レイン', job: '剣士',   hp: 120, ap: 24, str: 24, def: 16, spd: 14, spells: ['brave'],                  ai: 'player',     sprite: 'hero',    isHero: true },
  { id: 'gald',  name: 'ガルド', job: '戦士',   hp: 160, ap: 18, str: 27, def: 22, spd: 8,  spells: [],                         ai: 'brute',      sprite: 'warrior' },
  { id: 'miria', name: 'ミリア', job: '魔道士', hp: 80,  ap: 22, str: 10, def: 8,  spd: 12, spells: ['fire', 'blizzard', 'ray'], ai: 'caster',     sprite: 'mage' },
  { id: 'sera',  name: 'セラ',   job: '僧侶',   hp: 90,  ap: 20, str: 12, def: 10, spd: 11, spells: ['heal', 'recover', 'holy'], ai: 'healer',     sprite: 'priest' },
  { id: 'jin',   name: 'ジン',   job: '盗賊',   hp: 100, ap: 28, str: 18, def: 11, spd: 20, spells: ['needle'],                  ai: 'skirmisher', sprite: 'thief' },
];

MB.ENEMY_TYPES = [
  { id: 'slime',    name: 'スライム',     hp: 45, ap: 14, str: 13, def: 6,  spd: 6,  spells: [],                     ai: 'wanderer',  sprite: 'slime',    count: 2 },
  { id: 'goblin',   name: 'ゴブリン',     hp: 60, ap: 18, str: 16, def: 10, spd: 12, spells: [],                     ai: 'hitAndRun', sprite: 'goblin',   count: 2 },
  { id: 'bat',      name: 'ナイトバット', hp: 36, ap: 26, str: 11, def: 5,  spd: 22, spells: [],                     ai: 'erratic',   sprite: 'bat',      count: 1 },
  { id: 'skeleton', name: 'スケルトン',   hp: 85, ap: 16, str: 20, def: 14, spd: 9,  spells: [],                     ai: 'brute',     sprite: 'skeleton', count: 1,
    // 強打：ときどき出る重い一撃。相手を1マス押し返す（上のウィンドウに名前が出る）
    heavy: { name: '強打', chance: 0.3, power: 1.5, knock: 2 } },
  { id: 'darkmage', name: 'ダークメイジ', hp: 55, ap: 20, str: 10, def: 8,  spd: 13, spells: ['darkFire', 'darkRay'], ai: 'caster',    sprite: 'darkmage', count: 1 },
];

// アイテム
// target: ally(生存中の味方) / dead(倒れた味方) / point(地点を指定して投げる)
MB.ITEMS = {
  potion:   { name: 'ポーション',     target: 'ally',  heal: 40,  desc: 'HPを40回復', count: 5 },
  hipotion: { name: 'ハイポーション', target: 'ally',  heal: 100, desc: 'HPを100回復', count: 2 },
  feather:  { name: 'いのちのはね',   target: 'dead',  revive: 0.3, desc: '倒れた味方を復活', count: 1 },
  bomb:     { name: 'ばくだん',       target: 'point', damage: 30, radius: 1.5, range: 6, desc: '範囲に30ダメージ', count: 2 },
};

MB.STAT_LIMITS = {
  hp: [1, 999], ap: [4, 99], str: [1, 99], def: [1, 99], spd: [1, 99],
};
