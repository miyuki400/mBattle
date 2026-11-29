// =============================================================
// mBattle - ゲームデータ（定数・キャラクター・敵・呪文・アイテム）
// =============================================================
window.MB = window.MB || {};

MB.CONST = {
  FIELD_W: 224,       // フィールドの論理サイズ（縦長）
  FIELD_H: 256,
  SCALE: 3,           // 描画倍率（キャンバスの実サイズ = 論理サイズ × SCALE）
  RADIUS: 7,          // 駒の当たり判定半径
  MOVE_SPEED: 72,     // 移動速度（px/秒）
  AP_PER_PX: 0.4,     // 1px 移動あたりの行動力消費
  ATTACK_AP: 12,      // 体当たり攻撃の行動力消費
  ITEM_AP: 10,        // アイテム使用の行動力消費
  // 通常攻撃ではノックバックしない。heavy を持つ敵の「強打」だけ相手を押し返す
  MAX_ENEMY_PER_TYPE: 4,
};

// 呪文・特技
// type: single(単体) / area(範囲) / line(直線貫通)
// target: enemy(相手側) / ally(味方側)
MB.SPELLS = {
  brave:    { name: 'ブレイブスラッシュ', type: 'single', target: 'enemy', range: 34,  power: 1.7, ap: 20, physical: true, color: '#ffffff' },
  fire:     { name: 'ファイア',         type: 'single', target: 'enemy', range: 100, power: 1.0, ap: 16, color: '#ff7a30' },
  blizzard: { name: 'ブリザード',       type: 'area',   target: 'enemy', range: 100, radius: 26, power: 0.8, ap: 24, color: '#9fe0ff' },
  ray:      { name: 'ライトニングレイ', type: 'line',   target: 'enemy', length: 170, width: 10, power: 0.95, ap: 26, color: '#fff27a' },
  heal:     { name: 'ヒール',           type: 'single', target: 'ally',  range: 90,  heal: 45, ap: 14, color: '#7dffa0' },
  recover:  { name: 'リカバー',         type: 'area',   target: 'ally',  range: 0,   radius: 60, heal: 30, ap: 26, color: '#7dffa0' },
  holy:     { name: 'ホーリー',         type: 'single', target: 'enemy', range: 90,  power: 0.9, ap: 20, color: '#fffbe0' },
  needle:   { name: 'スローニードル',   type: 'single', target: 'enemy', range: 110, power: 0.7, ap: 12, physical: true, color: '#d0d0d0' },
  darkFire: { name: 'ダークフレイム',   type: 'single', target: 'enemy', range: 95,  power: 0.85, ap: 16, color: '#c050ff' },
  darkRay:  { name: 'ダークレイ',       type: 'line',   target: 'enemy', length: 160, width: 10, power: 0.75, ap: 24, color: '#d060ff' },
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
  { id: 'hero',  name: 'レイン', job: '剣士',   hp: 120, ap: 60, str: 24, def: 16, spd: 14, spells: ['brave'],                  ai: 'player',     sprite: 'hero',    isHero: true },
  { id: 'gald',  name: 'ガルド', job: '戦士',   hp: 160, ap: 46, str: 27, def: 22, spd: 8,  spells: [],                         ai: 'brute',      sprite: 'warrior' },
  { id: 'miria', name: 'ミリア', job: '魔道士', hp: 80,  ap: 56, str: 10, def: 8,  spd: 12, spells: ['fire', 'blizzard', 'ray'], ai: 'caster',     sprite: 'mage' },
  { id: 'sera',  name: 'セラ',   job: '僧侶',   hp: 90,  ap: 54, str: 12, def: 10, spd: 11, spells: ['heal', 'recover', 'holy'], ai: 'healer',     sprite: 'priest' },
  { id: 'jin',   name: 'ジン',   job: '盗賊',   hp: 100, ap: 72, str: 18, def: 11, spd: 20, spells: ['needle'],                  ai: 'skirmisher', sprite: 'thief' },
];

MB.ENEMY_TYPES = [
  { id: 'slime',    name: 'スライム',     hp: 45, ap: 36, str: 13, def: 6,  spd: 6,  spells: [],                     ai: 'wanderer',  sprite: 'slime',    count: 2 },
  { id: 'goblin',   name: 'ゴブリン',     hp: 60, ap: 48, str: 16, def: 10, spd: 12, spells: [],                     ai: 'hitAndRun', sprite: 'goblin',   count: 2 },
  { id: 'bat',      name: 'ナイトバット', hp: 36, ap: 72, str: 11, def: 5,  spd: 22, spells: [],                     ai: 'erratic',   sprite: 'bat',      count: 1 },
  { id: 'skeleton', name: 'スケルトン',   hp: 85, ap: 40, str: 20, def: 14, spd: 9,  spells: [],                     ai: 'brute',     sprite: 'skeleton', count: 1,
    heavy: { name: '強打', chance: 0.3, power: 1.4, knock: 10 } },
  { id: 'darkmage', name: 'ダークメイジ', hp: 55, ap: 52, str: 10, def: 8,  spd: 13, spells: ['darkFire', 'darkRay'], ai: 'caster',    sprite: 'darkmage', count: 1 },
];

// アイテム
// target: ally(生存中の味方) / dead(倒れた味方) / point(地点を指定して投げる)
MB.ITEMS = {
  potion:   { name: 'ポーション',     target: 'ally',  heal: 50,  desc: 'HPを50回復', count: 5 },
  hipotion: { name: 'ハイポーション', target: 'ally',  heal: 120, desc: 'HPを120回復', count: 2 },
  feather:  { name: 'いのちのはね',   target: 'dead',  revive: 0.3, desc: '倒れた味方を復活', count: 1 },
  bomb:     { name: 'ばくだん',       target: 'point', damage: 40, radius: 24, range: 110, desc: '範囲に40ダメージ', count: 2 },
};

MB.STAT_LIMITS = {
  hp: [1, 999], ap: [10, 150], str: [1, 99], def: [1, 99], spd: [1, 99],
};
