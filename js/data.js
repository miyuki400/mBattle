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
  ATTACK_AP: 4,       // 体当たり攻撃の行動力（足りない時は残りの分だけ弱い攻撃）
  ITEM_AP: 4,         // アイテム使用の行動力
  LOW_HP: 0.3,        // これ未満で瀕死（赤く点滅）
  PINCH: 0.3,         // 味方全体のHPがこれ以下でピンチ（咆哮・竜命が光る）
  QUOTE_CHANCE: 0.35, // 呪文のとき、呪文名のかわりにセリフが出る確率
  MAX_ENEMY_PER_TYPE: 4,
};

// 呪文・特技（range / radius / length / width はマス単位）
// type: single(単体) / area(範囲) / line(直線貫通) / all(相手全体)
//       summon(召喚) / wall(目の前に障害物を作る)
// target: enemy(相手側) / ally(味方側)
// mood: セリフの種類（heal=回復 / attack=攻撃 / support=補助）
MB.SPELLS = {
  heal:      { name: 'ヒール',           type: 'single', target: 'ally',  range: 5, heal: 32, ap: 6,  color: '#7dffa0', mood: 'heal' },
  fullHeal:  { name: 'フルヒール',       type: 'single', target: 'ally',  range: 5, heal: 9999, full: true, ap: 10, color: '#b0ffd0', mood: 'heal' },
  // ブライトレイは2種類（同じ名前）：細くて強い / 太くて範囲が広い
  brightRay: { name: 'ブライトレイ',     type: 'line',   target: 'enemy', length: 8, width: 1, power: 1.5, ap: 10, color: '#fff27a', mood: 'attack' },
  brightRayWide: { name: 'ブライトレイ', type: 'line',   target: 'enemy', length: 8, width: 2, power: 0.8, ap: 10, color: '#fff8b0', mood: 'attack' },
  // ドクリーンレイ：両手を広げて左右へ。自分のいる行と上下1行（計3行）の毒マスを横一列ぜんぶ消す
  cleanRay:  { name: 'ドクリーンレイ',   type: 'cleanse', target: 'ally', rows: 1, ap: 8, color: '#c0fff0', mood: 'clean' },
  sylph:     { name: '精霊召喚',         type: 'summon', target: 'ally',  unit: 'sylph', count: 1, max: 1, ap: 14, color: '#a0f0ff', mood: 'support' },
  shield:    { name: 'シールド',         type: 'wall',   target: 'ally',  ap: 6,  color: '#c8c8d8', mood: 'support' },
  flare:     { name: 'フレア',           type: 'single', target: 'enemy', range: 4, power: 1.0, ap: 8,  color: '#ff7a30', mood: 'attack' },
  // 敵用
  darkFire:  { name: 'ダークフレイム',   type: 'single', target: 'enemy', range: 5, power: 0.85, ap: 8, color: '#c050ff' },
  darkRay:   { name: 'ダークレイ',       type: 'line',   target: 'enemy', length: 8, width: 1, power: 0.75, ap: 12, color: '#d060ff' },
  darkHeal:  { name: 'ダークヒール',     type: 'single', target: 'ally',  range: 5, heal: 26, ap: 6, color: '#a0ffb0' },
  stoneWall: { name: 'ストーンウォール', type: 'wall',   target: 'ally',  ap: 4, color: '#c8b8a0', throw: true },
  // 石化：かかると turns 回ぶん自分の番が来ても動けない（自然に解ける）。ドクリーンレイ・クリアポーションで治る
  petrify:   { name: 'ストーンカース',   type: 'status', target: 'enemy', range: 5, ap: 8, status: 'stone', turns: 2, chance: 0.8, color: '#b0a890' },
  // ロッククラッシャー：一直線にすっ飛び、通った所の敵・障害物（2倍ダメージ）・毒マスをまとめて砕く。端まで飛んで止まる
  rockCrash: { name: 'ロッククラッシャー', type: 'dash',  target: 'enemy', power: 1.3, objPower: 2.6, ap: 14, color: '#ffb060', mood: 'attack' },
  // ボス用
  quake:     { name: 'グランドクエイク', type: 'all',    target: 'enemy', power: 0.65, ap: 12, color: '#ffb040' },
  deathRay:  { name: 'デスレイ',         type: 'line',   target: 'enemy', length: 9, width: 1.2, power: 1.1, ap: 10, color: '#ff4060' },
  imps:      { name: '魔獣召喚',         type: 'summon', target: 'ally',  unit: 'imp', count: 2, max: 2, ap: 10, color: '#ff80c0' },
};

// 弓：8方向の直線上に敵がいて、間に何もない時だけ撃てる
MB.BOW = { name: '弓', range: 7, ap: 5, power: 0.9, double: 0.3 };
MB.ENEMY_BOW = { name: '弓', range: 6, ap: 5, power: 0.8, double: 0.12 };

// 主人公の特別コマンド（手動のみの切り札。HPは1で止まる）
MB.SPECIALS = {
  roar:     { name: '咆哮', desc: '敵全体を2マス後方へ吹き飛ばす', push: 4, hpCost: 0.3 },   // いまは使わない
  dragonLife: { name: '竜命', desc: '他の仲間のHPを全回復し、倒れた仲間も復活させる', hpCost: 0.8 },
  // 鱗盾：行動力をすべて使い、左右と後ろ range マス以内の仲間（自分も）が受ける敵の攻撃を cut 減らす（次の自分の番まで）
  scaleShield: { name: '鱗盾', desc: '左右と後ろ3マスの仲間が受ける攻撃を20%減らす', range: 3, cut: 0.2 },
};
// ボスの「雄叫び」：HPが半分を切った最初の行動で1回だけ。味方全体を2マス後方へ
MB.BOSS_ROAR = { name: '雄叫び', push: 4 };

// 強打を受けた相手は、この確率で行動順がいちばん後ろへ（行動キャンセル）
MB.HEAVY_CANCEL = 0.5;

// 通常攻撃のときに、ときどき出るセリフ（味方だけ）
MB.ATTACK_QUOTE_CHANCE = 0.15;

MB.AI_LABELS = {
  player: '操作', brute: '突撃', hitAndRun: 'ヒット＆アウェイ', wanderer: '気まぐれ', erratic: '飛びまわる', hopper: 'ころころ毒',
  caster: '呪文使い', sage: '攻撃呪文の達人', paladin: '攻撃＋回復', archer: '弓使い', healer: '回復役',
  mason: '障害物づくり', boss: 'ボス',
};

// 味方（名前と人数は固定。能力値は編成画面で変更できる）
//  verb  … 通常攻撃の表現（「レインがスライムに切りつけた」）
//  crit  … 会心の一撃の確率（味方だけ。レインが最も高く、次にジル）
//  quotes… 呪文や特技のときにときどき出るセリフ
MB.PARTY = [
  { id: 'rain',  name: 'レイン',   job: '主人公',       hp: 150, ap: 32, str: 28, def: 16, spd: 14, spells: [],                          ai: 'player',  sprite: 'rain',  verb: '切りつけた', isHero: true,
    crit: 0.15, quotes: { attack: ['うりゃー！', 'くらえっ！', 'これで終わりだ！'], special: ['うおおおおっ！', 'まだだ…まだ終わらない！'], revive: ['いのちのはねがまだある！'] } },
    // （thanks / guard は仲間からレインへのお礼）
  { id: 'mia',   name: 'ミア',     job: '攻撃呪文の達人', hp: 85,  ap: 24, str: 11, def: 8,  spd: 13, spells: ['brightRay', 'brightRayWide', 'cleanRay', 'sylph', 'shield'], ai: 'sage',    sprite: 'mia',   verb: '杖で叩いた',
    crit: 0.03, quotes: { attack: ['うちぬけー！', 'いっけー！', 'まとめて吹き飛べ！'], support: ['おねがい、力を貸して！', 'ここは通さないよ！'], revive: ['いのちのはねがあるよ！'], clean: ['きれいにしちゃえ！', 'どくどく、ばいばーい！'],
      thanks: ['死ぬところだったわ', 'レイン、ありがとう！'], guard: ['ありがとう', '助かる！'] } },
  { id: 'aisha', name: 'アイシャ', job: '剣と回復',     hp: 110, ap: 30, str: 22, def: 13, spd: 15, spells: ['heal', 'fullHeal', 'rockCrash'], ai: 'paladin', sprite: 'aisha', verb: '斬りかかった',
    heavy: [{ name: '強打', chance: 0.2, power: 1.4, knock: 2 }],
    crit: 0.05, quotes: { attack: ['えいっ！', 'たあっ！'], heal: ['だいじょうぶかな', 'いま治すね'], revive: ['いのちのはねを使って！'],
      thanks: ['危なかった…！', '助かったよ、レイン'], guard: ['もっと守って！', 'ありがとう'] } },
  { id: 'jill',  name: 'ジル',     job: '弓と回復',     hp: 95,  ap: 32, str: 19, def: 10, spd: 18, spells: ['heal', 'fullHeal'],          ai: 'archer',  sprite: 'jill',  verb: '短剣で突いた', bow: 'ally',
    crit: 0.1, quotes: { attack: ['これでどう？', 'ねらい撃ち！'], heal: ['がんばって！', 'もう少しよ！', 'まかせて！'], revive: ['いのちのはねで蘇生しましょ！'],
      thanks: ['死ぬところだったわ', 'さすがね'], guard: ['助かる', 'ありがとう、レイン'] } },
];

// 敵（counts = [フェーズ１, フェーズ２, フェーズ３] の出現数）
MB.ENEMY_TYPES = [
  { id: 'slime',    name: 'スライム',     hp: 45, ap: 14, str: 13, def: 6,  spd: 6,  spells: [], ai: 'wanderer',  sprite: 'slime',    verb: '体当たりした',   counts: [3, 2, 0] },
  { id: 'goblin',   name: 'ゴブリン',     hp: 60, ap: 18, str: 16, def: 10, spd: 12, spells: [], ai: 'hitAndRun', sprite: 'goblin',   verb: '襲い掛かった',   counts: [2, 2, 2] },
  { id: 'shaman',   name: 'ロックシャーマン', hp: 52, ap: 18, str: 10, def: 9, spd: 11, spells: ['stoneWall', 'petrify'], ai: 'mason', sprite: 'shaman', verb: '石で殴った', counts: [1, 1, 1] },
  { id: 'poison',   name: 'ドクダマ',     hp: 40, ap: 26, str: 9,  def: 6,  spd: 17, spells: [], ai: 'hopper',    sprite: 'poisonball', verb: '体当たりした', poisonOnHit: true, counts: [0, 2, 2] },
  { id: 'bat',      name: 'ナイトバット', hp: 36, ap: 26, str: 11, def: 5,  spd: 22, spells: [], ai: 'erratic',   sprite: 'bat',      verb: '噛みついた',     counts: [0, 2, 0] },
  { id: 'archerG',  name: 'ゴブリンアーチャー', hp: 50, ap: 22, str: 15, def: 8, spd: 14, spells: [], ai: 'archer', sprite: 'goblinArcher', verb: '短剣で刺した', bow: 'enemy', counts: [0, 1, 2] },
  { id: 'skeleton', name: 'スケルトン',   hp: 85, ap: 16, str: 20, def: 14, spd: 9,  spells: [], ai: 'brute',     sprite: 'skeleton', verb: '切りつけた',     counts: [0, 1, 2],
    heavy: [{ name: '強打', chance: 0.3, power: 1.5, knock: 2 }] },
  { id: 'darkmage', name: 'ダークメイジ', hp: 55, ap: 20, str: 10, def: 8,  spd: 13, spells: ['darkFire', 'darkRay'], ai: 'caster', sprite: 'darkmage', verb: '杖で叩いた', counts: [0, 1, 1] },
  { id: 'priest',   name: 'ダークプリースト', hp: 60, ap: 20, str: 11, def: 9, spd: 10, spells: ['darkHeal'], ai: 'healer', sprite: 'darkpriest', verb: '杖で叩いた', counts: [0, 1, 1] },
];

// フェーズ３のボス（2×2マス）
//  強打：1マス吹き飛ばす / 豪打：何かにぶつかるまで吹き飛ばす
//  HPが半分を切ると、最初の行動で「雄叫び」。その後「デスレイ」「魔獣召喚」で必死にあがく
MB.BOSS = {
  id: 'ogre', name: 'オーガロード', hp: 420, ap: 24, str: 30, def: 18, spd: 10, size: 4,
  spells: ['quake', 'deathRay', 'imps'], desperate: ['deathRay', 'imps'],
  ai: 'boss', sprite: 'ogre', verb: '豪腕を振り下ろした', boss: true,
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

// 障害物（HPがあり、敵も味方もぶつかって攻撃できる。0になると壊れて通れる）
MB.OBJECTS = {
  tree:  { id: 'tree', name: '木', hp: 40, ap: 0, str: 0, def: 4, spd: 0, sprite: 'tree' },
  rock:  { id: 'rock', name: '岩', hp: 30, ap: 0, str: 0, def: 6, spd: 0, sprite: 'rock' },
};

// アイテム（3フェーズの間、補充されない）
// target: ally(生存中の味方) / dead(倒れた味方) / point(地点) / wall(行動中のキャラの目の前に岩)
MB.ITEMS = {
  hipotion: { name: 'ハイポーション',   target: 'ally',  heal: 100, desc: 'HPを100回復', count: 3 },
  clear:    { name: 'クリアポーション', target: 'ally',  cure: true, desc: '石化などの状態異常を治す', count: 2 },
  feather:  { name: 'いのちのはね',     target: 'dead',  revive: 0.3, desc: '倒れた味方を復活', count: 2 },
  bomb:     { name: 'ばくだん',         target: 'point', damage: 30, radius: 1.5, range: 6, desc: '範囲に30ダメージ', count: 2 },
};

// 旅の途中の遭遇戦：3つのフェーズを勝ち抜く。各フェーズの木の数と地面
MB.STAGES = [
  { title: 'フェーズ１', short: 'P1', trees: 3, ground: 'grass' },
  { title: 'フェーズ２', short: 'P2', trees: 4, ground: 'dirt' },
  { title: 'フェーズ３', short: 'P3', trees: 2, ground: 'stone', boss: true },
];

// 毒マス：上を半歩通るごとにダメージ（敵も味方も）。
//  tiles … 各フェーズに最初からある毒マスの数 / ttl … 毒玉が作った毒マスが消えるまでのターン数
MB.POISON = { damage: 7, tiles: [2, 4, 4], ttl: 3, spread: 6, radius: 2 };   // 毒玉は当たると半径2マスに6マスほど飛び散らせる

// スコア：敵や障害物に与えたダメージ・味方の回復量は等倍。切り札は100、アイテムは一律30
MB.SCORE = { special: 100, item: 30 };

MB.STAT_LIMITS = {
  hp: [1, 999], ap: [4, 99], str: [1, 99], def: [1, 99], spd: [1, 99],
};
