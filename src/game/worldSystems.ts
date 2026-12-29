export type SkyMoodId = 'noon' | 'dawn' | 'twilight';

export interface SkyMoodPreset {
  readonly id: SkyMoodId;
  readonly label: string;
  readonly top: string;
  readonly mid: string;
  readonly horizon: string;
  readonly fog: string;
  readonly sun: string;
  readonly sunIntensity: number;
}

export interface SkyRingDef {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly etherGain: number;
  readonly boostSec: number;
}

export interface SkyShrineDef {
  readonly id: string;
  readonly name: string;
  readonly islandId: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly lore: string;
  readonly essenceReward: number;
  readonly accentColor: string;
}

export interface BossPhaseConfig {
  readonly phase: 1 | 2 | 3;
  readonly label: string;
  readonly attackIntervalSec: number;
  readonly telegraphRadius: number;
  readonly damageMultiplier: number;
}

export interface FastTravelTarget {
  readonly islandId: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly facingYaw: number;
}

export interface CrossPlatformBinding {
  readonly id: string;
  readonly label: string;
  readonly ps5: string;
  readonly pc: string;
  readonly touch: string;
}

export const SKY_RING_COOLDOWN_MS = 6000;

export const SKY_MOOD_ORDER: readonly SkyMoodId[] = Object.freeze(['noon', 'dawn', 'twilight']);

export const SKY_MOODS: Readonly<Record<SkyMoodId, SkyMoodPreset>> = Object.freeze({
  noon: Object.freeze({
    id: 'noon',
    label: '昼の蒼穹',
    top: '#1959c2',
    mid: '#6dbbf8',
    horizon: '#fff1d0',
    fog: '#cfe8ff',
    sun: '#fff6db',
    sunIntensity: 2.0,
  }),
  dawn: Object.freeze({
    id: 'dawn',
    label: '黄金の暁',
    top: '#2e4f9e',
    mid: '#d89b72',
    horizon: '#ffe1a8',
    fog: '#f5d7b2',
    sun: '#ffd485',
    sunIntensity: 2.25,
  }),
  twilight: Object.freeze({
    id: 'twilight',
    label: '虹彩の黄昏',
    top: '#29337a',
    mid: '#8e7cc3',
    horizon: '#ffc4b8',
    fog: '#dfd1f0',
    sun: '#ffb8a6',
    sunIntensity: 1.75,
  }),
});

export function getNextSkyMood(current: SkyMoodId): SkyMoodId {
  const idx = SKY_MOOD_ORDER.indexOf(current);
  return SKY_MOOD_ORDER[(idx + 1) % SKY_MOOD_ORDER.length];
}

export const SKY_RINGS: readonly SkyRingDef[] = Object.freeze([
  { id: 'ring-citadel-west', x: -37, y: 12, z: -8, yaw: Math.PI / 2, etherGain: 25, boostSec: 3.5 },
  { id: 'ring-citadel-east', x: 38, y: 14, z: -13, yaw: Math.PI / 2, etherGain: 25, boostSec: 3.5 },
  { id: 'ring-rainbow-crystal', x: 56, y: 19, z: 22, yaw: 0.25, etherGain: 25, boostSec: 3.5 },
  { id: 'ring-citadel-south', x: -2, y: 15, z: 36, yaw: 0, etherGain: 25, boostSec: 3.5 },
  { id: 'ring-south-abyssal', x: -28, y: 20, z: 60, yaw: 1.2, etherGain: 25, boostSec: 3.5 },
  { id: 'ring-waterfall-west', x: -53, y: 14, z: 8, yaw: 0.35, etherGain: 25, boostSec: 3.5 },
  { id: 'ring-citadel-north', x: 2, y: 18, z: -36, yaw: 0, etherGain: 25, boostSec: 3.5 },
  { id: 'ring-abyssal-ascent', x: -48, y: 25, z: 44, yaw: 0.15, etherGain: 25, boostSec: 3.5 },
]);

export const SKY_SHRINES: readonly SkyShrineDef[] = Object.freeze([
  {
    id: 'shrine-waterfall',
    name: '蒼滝の聖壇',
    islandId: 'waterfall',
    x: -64,
    y: 4.2,
    z: -26,
    lore: '天界の滝は雲海へエーテルを還す脈動。かつて大天使たちが翼を休めた清浄の泉である。',
    essenceReward: 60,
    accentColor: '#38bdf8',
  },
  {
    id: 'shrine-rainbow',
    name: '虹彩の聖壇',
    islandId: 'rainbow',
    x: 68,
    y: 9.2,
    z: -32,
    lore: '七色の虹は三十の天使能力の源泉を映す鏡。祈りを捧げる者へ新たな翼の記憶が降りる。',
    essenceReward: 60,
    accentColor: '#f472b6',
  },
  {
    id: 'shrine-crystal',
    name: '聖晶の聖壇',
    islandId: 'crystal',
    x: 48,
    y: 13.2,
    z: 74,
    lore: '黄金の聖晶は天馬ペガサスの羽ばたきと共鳴し、堕天の闇を払う星光を宿している。',
    essenceReward: 75,
    accentColor: '#fbbf24',
  },
]);

export const CROSS_PLATFORM_ACTIONS: readonly CrossPlatformBinding[] = Object.freeze([
  { id: 'move', label: '移動', ps5: 'Lスティック', pc: 'WASD / 矢印', touch: '左仮想スティック' },
  { id: 'look', label: 'カメラ回転', ps5: 'Rスティック', pc: '左ドラッグ', touch: '右画面ドラッグ' },
  { id: 'fly', label: 'ジャンプ・飛翔', ps5: '×', pc: 'Space', touch: '飛翔ボタン' },
  { id: 'dash', label: '疾走ダッシュ', ps5: '○ / R2', pc: 'Shift', touch: '疾走ボタン' },
  { id: 'cast1', label: '能力1', ps5: '□', pc: '1', touch: 'スロット1' },
  { id: 'cast2', label: '能力2', ps5: '△', pc: '2 / Q', touch: 'スロット2' },
  { id: 'cast3', label: '能力3', ps5: 'R1', pc: '3 / E', touch: 'スロット3' },
  { id: 'interact', label: '会話・聖壇祈り', ps5: 'L1 / ○', pc: 'F', touch: '会話/祈るボタン' },
  { id: 'grimoire', label: '能力図鑑', ps5: 'Options', pc: 'Tab / M', touch: '能力図鑑ボタン' },
  { id: 'skymap', label: '天界マップ転移', ps5: 'Share', pc: 'ミニマップクリック', touch: 'マップボタン' },
  { id: 'skymood', label: '空の時刻切替', ps5: 'HUDボタン', pc: 'HUDボタン', touch: '空の色ボタン' },
]);

const SHRINE_MAP = new Map<string, SkyShrineDef>(SKY_SHRINES.map((s) => [s.id, s]));
const RING_MAP = new Map<string, SkyRingDef>(SKY_RINGS.map((r) => [r.id, r]));

const FAST_TRAVEL_MAP = new Map<string, FastTravelTarget>([
  ['citadel', { islandId: 'citadel', name: '白銀の王都セレスティア', x: 0, y: 0.4, z: 22, facingYaw: Math.PI }],
  ['waterfall', { islandId: 'waterfall', name: '蒼滝の聖橋島', x: -55, y: 4.5, z: -12, facingYaw: -Math.PI / 2 }],
  ['rainbow', { islandId: 'rainbow', name: '虹彩のルミナ庭園', x: 58, y: 9.5, z: -18, facingYaw: Math.PI / 2 }],
  ['crystal', { islandId: 'crystal', name: '天馬の聖晶台', x: 39, y: 13.5, z: 54, facingYaw: 0.4 }],
  ['abyssal', { islandId: 'abyssal', name: '堕天の尖塔ノクティス', x: -42, y: 18.8, z: 58, facingYaw: -0.6 }],
  ['islet-north', { islandId: 'islet-north', name: '白薔薇の展望島', x: 4, y: 12.5, z: -55, facingYaw: 0 }],
  ['islet-east', { islandId: 'islet-east', name: '陽光の浮き島', x: 42, y: 6.5, z: 18, facingYaw: 0 }],
  ['islet-south', { islandId: 'islet-south', name: '雲海の鐘楼島', x: -4, y: 10.5, z: 54, facingYaw: 0 }],
  ['islet-west', { islandId: 'islet-west', name: '風の回廊島', x: -44, y: 11.5, z: 26, facingYaw: 0 }],
]);

export function verifyCrossPlatformParity(): { ok: boolean; checkedActions: number } {
  const valid = CROSS_PLATFORM_ACTIONS.every(
    (a) => a.ps5.trim().length > 0 && a.pc.trim().length > 0 && a.touch.trim().length > 0,
  );
  return { ok: valid, checkedActions: CROSS_PLATFORM_ACTIONS.length };
}

export function getBossPhase(hp: number, maxHp: number): BossPhaseConfig {
  if (!Number.isFinite(maxHp) || maxHp <= 0 || !Number.isFinite(hp)) {
    return {
      phase: 1,
      label: '第1形態・黒翼の威圧',
      attackIntervalSec: 2.6,
      telegraphRadius: 5.5,
      damageMultiplier: 1.0,
    };
  }
  const ratio = Math.max(0, Math.min(1, hp / maxHp));
  if (ratio > 0.6) {
    return {
      phase: 1,
      label: '第1形態・黒翼の威圧',
      attackIntervalSec: 2.6,
      telegraphRadius: 5.5,
      damageMultiplier: 1.0,
    };
  }
  if (ratio > 0.3) {
    return {
      phase: 2,
      label: '第2形態・紅蓮の堕天翼',
      attackIntervalSec: 1.9,
      telegraphRadius: 7.5,
      damageMultiplier: 1.25,
    };
  }
  return {
    phase: 3,
    label: '最終形態・終焉のノクティス',
    attackIntervalSec: 1.35,
    telegraphRadius: 9.5,
    damageMultiplier: 1.5,
  };
}

export function harmonizeShrine(
  discoveredIds: readonly string[],
  shrineId: string,
): {
  readonly ok: boolean;
  readonly newlyHarmonized: boolean;
  readonly nextDiscoveredIds: readonly string[];
  readonly shrine: SkyShrineDef | null;
} {
  const shrine = SHRINE_MAP.get(shrineId) ?? null;
  if (!shrine) {
    return {
      ok: false,
      newlyHarmonized: false,
      nextDiscoveredIds: [...discoveredIds],
      shrine: null,
    };
  }
  if (discoveredIds.includes(shrineId)) {
    return {
      ok: true,
      newlyHarmonized: false,
      nextDiscoveredIds: [...discoveredIds],
      shrine,
    };
  }
  return {
    ok: true,
    newlyHarmonized: true,
    nextDiscoveredIds: [...discoveredIds, shrineId],
    shrine,
  };
}

export function triggerSkyRing(
  cooldownMap: Readonly<Record<string, number>>,
  ringId: string,
  nowMs: number,
): {
  readonly ok: boolean;
  readonly nextCooldownMap: Readonly<Record<string, number>>;
  readonly ring: SkyRingDef | null;
  readonly remainingCooldownMs: number;
} {
  const ring = RING_MAP.get(ringId) ?? null;
  if (!ring || !Number.isFinite(nowMs)) {
    return {
      ok: false,
      nextCooldownMap: cooldownMap,
      ring: null,
      remainingCooldownMs: 0,
    };
  }

  const endsAt = Object.prototype.hasOwnProperty.call(cooldownMap, ringId)
    ? cooldownMap[ringId]
    : 0;
  if (endsAt > nowMs) {
    return {
      ok: false,
      nextCooldownMap: cooldownMap,
      ring,
      remainingCooldownMs: endsAt - nowMs,
    };
  }

  return {
    ok: true,
    nextCooldownMap: {
      ...cooldownMap,
      [ringId]: nowMs + SKY_RING_COOLDOWN_MS,
    },
    ring,
    remainingCooldownMs: 0,
  };
}

export function getFastTravelTarget(islandId: string): FastTravelTarget | null {
  const target = FAST_TRAVEL_MAP.get(islandId);
  return target ? { ...target } : null;
}
