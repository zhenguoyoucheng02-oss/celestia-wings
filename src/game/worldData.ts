export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface IslandDef {
  id: string;
  name: string;
  subtitle: string;
  center: Vec3;
  radius: number;
  thickness: number;
  theme: 'citadel' | 'rainbow' | 'waterfall' | 'crystal' | 'abyssal' | 'islet';
  hasWaterfall?: boolean;
  hasCathedral?: boolean;
  hasPavilion?: boolean;
  hasCrystals?: boolean;
  hasHaloRing?: boolean;
}

export interface BridgeDef {
  id: string;
  from: Vec3;
  to: Vec3;
  width: number;
  archCount: number;
}

export interface AngelNpcDef {
  id: string;
  name: string;
  title: string;
  islandId: string;
  position: Vec3;
  wingColor: string;
  haloColor: string;
  robeColor: string;
  chapterTrigger?: number;
  dialogues: {
    default: string[];
    questActive?: string[];
    questComplete?: string[];
  };
}

export interface EnemyTemplate {
  id: string;
  name: string;
  title: string;
  islandId: string;
  spawn: Vec3;
  patrolRadius: number;
  maxHp: number;
  attackDamage: number;
  speed: number;
  isBoss?: boolean;
  essenceReward: number;
  accentColor: string;
}

export interface StoryChapter {
  chapter: number;
  title: string;
  objective: string;
  targetNpcId?: string;
  requiredDefeats?: number;
  targetBossId?: string;
  rewardTitle: string;
  rewardAwakenings: number;
}

export const WORLD_ISLANDS: IslandDef[] = [
  {
    id: 'citadel',
    name: '白銀の王都セレスティア',
    subtitle: 'Central Celestial Citadel',
    center: { x: 0, y: 0, z: 0 },
    radius: 34,
    thickness: 22,
    theme: 'citadel',
    hasWaterfall: true,
    hasCathedral: true,
    hasHaloRing: true,
  },
  {
    id: 'waterfall',
    name: '蒼滝の聖橋島',
    subtitle: 'Emerald Aqueduct & Falls',
    center: { x: -64, y: 4, z: -14 },
    radius: 23,
    thickness: 18,
    theme: 'waterfall',
    hasWaterfall: true,
    hasPavilion: true,
  },
  {
    id: 'rainbow',
    name: '虹彩のルミナ庭園',
    subtitle: 'Rainbow Sanctuary Pavilion',
    center: { x: 66, y: 9, z: -22 },
    radius: 22,
    thickness: 16,
    theme: 'rainbow',
    hasWaterfall: true,
    hasPavilion: true,
  },
  {
    id: 'crystal',
    name: '天馬の聖晶台',
    subtitle: 'Pegasus Crystal Terrace',
    center: { x: 46, y: 13, z: 62 },
    radius: 22,
    thickness: 18,
    theme: 'crystal',
    hasWaterfall: true,
    hasCrystals: true,
  },
  {
    id: 'abyssal',
    name: '堕天の尖塔ノクティス',
    subtitle: 'Fallen Seraph Spire',
    center: { x: -52, y: 18, z: 66 },
    radius: 23,
    thickness: 22,
    theme: 'abyssal',
    hasCrystals: true,
    hasCathedral: true,
  },
  // Stepping-stone floating islets for aerial exploration
  {
    id: 'islet-north',
    name: '白薔薇の展望島',
    subtitle: 'White Rose Overlook',
    center: { x: 4, y: 12, z: -58 },
    radius: 10,
    thickness: 11,
    theme: 'islet',
    hasPavilion: true,
  },
  {
    id: 'islet-east',
    name: '陽光の浮き島',
    subtitle: 'Sunbeam Islet',
    center: { x: 42, y: 6, z: 18 },
    radius: 9,
    thickness: 10,
    theme: 'islet',
    hasCrystals: true,
  },
  {
    id: 'islet-south',
    name: '雲海の鐘楼島',
    subtitle: 'Cloudsea Belfry',
    center: { x: -4, y: 10, z: 54 },
    radius: 10,
    thickness: 11,
    theme: 'islet',
    hasPavilion: true,
  },
  {
    id: 'islet-west',
    name: '風の回廊島',
    subtitle: 'Zephyr Terrace',
    center: { x: -44, y: 11, z: 26 },
    radius: 9,
    thickness: 10,
    theme: 'islet',
    hasCrystals: true,
  },
];

export const WORLD_BRIDGES: BridgeDef[] = [
  {
    id: 'bridge-citadel-waterfall',
    from: { x: -31, y: 0.4, z: -7 },
    to: { x: -43, y: 4.1, z: -10 },
    width: 5.5,
    archCount: 3,
  },
  {
    id: 'bridge-citadel-rainbow',
    from: { x: 31, y: 0.4, z: -10 },
    to: { x: 46, y: 9.1, z: -16 },
    width: 5.2,
    archCount: 4,
  },
];

export const ANGEL_NPCS: AngelNpcDef[] = [
  {
    id: 'seraphiel',
    name: '大天使セラフィエル',
    title: '白銀の王都・守護長',
    islandId: 'citadel',
    position: { x: 0, y: 0.2, z: 14 },
    wingColor: '#fff9e6',
    haloColor: '#ffd966',
    robeColor: '#f8fafc',
    chapterTrigger: 1,
    dialogues: {
      questActive: [
        'ようこそ、新しき翼を持つ同胞よ。ここが天界の要「白銀の王都セレスティア」だ。',
        '南西の「堕天の尖塔」より闇の霧が溢れ、蒼滝の聖橋島に穢れの番兵が現れている。',
        'まずは最初の祝福を授けよう。新たな天使の能力を1つ覚醒させ、西の石橋から蒼滝の聖橋島へ向かってくれ！',
      ],
      default: [
        '翼を広げれば、どの浮遊島へも自由に飛び立てる。R2/Shiftの滑空や上昇気流を使いこなすのだ。',
        '物語を進め、敵を浄化するたびに30種すべての天使能力へと至ることができるぞ。',
      ],
      questComplete: [
        '見事な飛翔だ。次なる試練へ進む準備が整っているな。いつでも能力図鑑から装備を入れ替えるといい。',
      ],
    },
  },
  {
    id: 'aetherion',
    name: '守護天使エーテリオン',
    title: '蒼滝の聖橋・番人',
    islandId: 'waterfall',
    position: { x: -58, y: 4.2, z: -10 },
    wingColor: '#dff4ff',
    haloColor: '#7dd3fc',
    robeColor: '#f0f9ff',
    chapterTrigger: 2,
    dialogues: {
      questActive: [
        'おお、セラフィエルの使いか！この島の滝を守る聖水に、黒翼の番兵たちが迫っている。',
        '島に巣食う穢れの存在を2体浄化してくれ。お前の選んだ能力の真価を見せる時だ！',
      ],
      default: [
        'この滝は天界のエーテルを雲海へ循環させている。清らかな水音は翼の傷を癒やすのだ。',
      ],
      questComplete: [
        '感謝する！滝の光が戻ったぞ。次は東の空に架かる虹の彼方、「虹彩のルミナ庭園」でルミナに会ってくれ。',
      ],
    },
  },
  {
    id: 'lumina',
    name: '記録天使ルミナ',
    title: '虹彩の聖域・書庫守',
    islandId: 'rainbow',
    position: { x: 63, y: 9.2, z: -20 },
    wingColor: '#ffeef8',
    haloColor: '#f9a8d4',
    robeColor: '#fff7fb',
    chapterTrigger: 3,
    dialogues: {
      questActive: [
        '美しい翼ですね！ここ「虹彩のルミナ庭園」には、古の30の天使能力の記録が眠っています。',
        'あなたの記憶と共鳴しました……さあ、新たな能力の扉を開きましょう！その後は南東の「天馬の聖晶台」でカエリア様を訪ねてください。',
      ],
      default: [
        '虹のアーチをくぐり抜ける風が好きなんです。気球も天界の空を静かに見守っていますよ。',
      ],
      questComplete: [
        '南東の「天馬の聖晶台」には黄金の聖晶と天馬が舞っています。堕天の尖塔へ挑む力をそこで得てくださいね。',
      ],
    },
  },
  {
    id: 'caelia',
    name: '預言天使カエリア',
    title: '聖晶台・星詠み',
    islandId: 'crystal',
    position: { x: 43, y: 13.2, z: 58 },
    wingColor: '#fef9c3',
    haloColor: '#facc15',
    robeColor: '#fffdf2',
    chapterTrigger: 4,
    dialogues: {
      questActive: [
        '黄金の聖晶があなたの到来を告げていました。天馬たちもあなたの翼を祝福しています。',
        '残るは南西の雲上にそびえる「堕天の尖塔ノクティス」。堕天の大天使ノクティスを浄化する力を授けましょう！',
      ],
      default: [
        '星と光が交差するこの聖晶台からは、天界の全島が一望できます。',
      ],
      questComplete: [
        'ついに最終決戦の時です。装備する3つの能力を整え、堕天の尖塔ノクティスへ飛び立ってください！',
      ],
    },
  },
];

export const ENEMY_TEMPLATES: EnemyTemplate[] = [
  {
    id: 'waterfall-sentinel-1',
    name: '黒翼の番兵・アビス',
    title: 'Corrupted Sentinel',
    islandId: 'waterfall',
    spawn: { x: -72, y: 4.5, z: -20 },
    patrolRadius: 7,
    maxHp: 90,
    attackDamage: 12,
    speed: 5.2,
    essenceReward: 35,
    accentColor: '#7c3aed',
  },
  {
    id: 'waterfall-sentinel-2',
    name: '影羽の斥候・シェイド',
    title: 'Eclipse Scout',
    islandId: 'waterfall',
    spawn: { x: -66, y: 4.5, z: -2 },
    patrolRadius: 8,
    maxHp: 95,
    attackDamage: 13,
    speed: 5.6,
    essenceReward: 35,
    accentColor: '#6d28d9',
  },
  {
    id: 'rainbow-wraith-1',
    name: '蝕光の亡霊・ミラージュ',
    title: 'Prism Wraith',
    islandId: 'rainbow',
    spawn: { x: 74, y: 9.5, z: -28 },
    patrolRadius: 7,
    maxHp: 115,
    attackDamage: 15,
    speed: 5.8,
    essenceReward: 45,
    accentColor: '#be185d',
  },
  {
    id: 'crystal-warden-1',
    name: '歪晶の騎士・ヴァル',
    title: 'Crystal Warden',
    islandId: 'crystal',
    spawn: { x: 54, y: 13.5, z: 68 },
    patrolRadius: 7,
    maxHp: 135,
    attackDamage: 17,
    speed: 5.4,
    essenceReward: 55,
    accentColor: '#b45309',
  },
  {
    id: 'crystal-warden-2',
    name: '灰翼の執行者・ドミニオン',
    title: 'Fallen Executor',
    islandId: 'crystal',
    spawn: { x: 37, y: 13.5, z: 70 },
    patrolRadius: 6,
    maxHp: 140,
    attackDamage: 18,
    speed: 5.7,
    essenceReward: 55,
    accentColor: '#9f1239',
  },
  {
    id: 'islet-sentinel-south',
    name: '雲海の監視者・エクリプス',
    title: 'Cloudsea Watcher',
    islandId: 'islet-south',
    spawn: { x: -4, y: 10.5, z: 54 },
    patrolRadius: 5,
    maxHp: 120,
    attackDamage: 16,
    speed: 5.5,
    essenceReward: 50,
    accentColor: '#4338ca',
  },
  {
    id: 'boss-noctis',
    name: '堕天の大天使・ノクティス',
    title: 'Fallen Archangel Boss',
    islandId: 'abyssal',
    spawn: { x: -52, y: 18.8, z: 66 },
    patrolRadius: 9,
    maxHp: 340,
    attackDamage: 24,
    speed: 6.4,
    isBoss: true,
    essenceReward: 150,
    accentColor: '#e11d48',
  },
];

export const STORY_CHAPTERS: StoryChapter[] = [
  {
    chapter: 1,
    title: '第1章：白銀の王都での目覚め',
    objective: '王都広場にいる「大天使セラフィエル」に話しかける（近づいて F / ○ / 会話ボタン）',
    targetNpcId: 'seraphiel',
    rewardTitle: 'セラフィエルの祝福（能力覚醒 +1）',
    rewardAwakenings: 1,
  },
  {
    chapter: 2,
    title: '第2章：蒼滝の聖橋と浄化',
    objective: '西の「蒼滝の聖橋島」へ渡り、穢れの敵を合計2体以上倒す',
    requiredDefeats: 2,
    rewardTitle: '蒼滝の加護（能力覚醒 +1）',
    rewardAwakenings: 1,
  },
  {
    chapter: 3,
    title: '第3章：虹彩のルミナ庭園',
    objective: '東の虹の彼方にある「虹彩のルミナ庭園」へ飛び、記録天使ルミナと話す',
    targetNpcId: 'lumina',
    rewardTitle: '古の聖典の啓示（能力覚醒 +1）',
    rewardAwakenings: 1,
  },
  {
    chapter: 4,
    title: '第4章：天馬と黄金聖晶の共鳴',
    objective: '南東の「天馬の聖晶台」へ飛び、預言天使カエリアと話す',
    targetNpcId: 'caelia',
    rewardTitle: '聖晶の共鳴（能力覚醒 +1）',
    rewardAwakenings: 1,
  },
  {
    chapter: 5,
    title: '最終章：堕天の尖塔ノクティス',
    objective: '南西の高空「堕天の尖塔」へ翔け、ボス「堕天の大天使・ノクティス」を浄化する',
    targetBossId: 'boss-noctis',
    rewardTitle: '六翼の栄光（能力覚醒 +2 & 全能力コンプリート挑戦解放）',
    rewardAwakenings: 2,
  },
];
