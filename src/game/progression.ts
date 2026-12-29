import { ABILITIES, ABILITY_MAP, type Ability, type EffectType } from './abilities';

export const SCHEMA_VERSION = 1;
export const STARTER_ABILITY_COUNT = 3;
export const EQUIP_SLOT_COUNT = 3;
export const MAX_PLAYER_HP = 120;
export const MAX_PLAYER_ETHER = 100;
export const DEFEATS_PER_AWAKENING = 2;

export type UnlockSource = 'starter' | 'story' | 'enemy';

export type WingStyle = 'seraph-white' | 'dawn-gold' | 'azure-sky' | 'prism-rose';

export interface UnlockRecord {
  readonly abilityId: string;
  readonly source: UnlockSource;
  readonly unlockedAt: number;
}

export interface CastEffectDescriptor {
  readonly abilityId: string;
  readonly effectType: EffectType;
  readonly power: number;
  readonly range: number;
  readonly color: string;
  readonly name: string;
  readonly category: Ability['category'];
}

export interface GameProgressState {
  readonly schemaVersion: number;
  readonly playerName: string;
  readonly wingStyle: WingStyle;
  readonly hp: number;
  readonly maxHp: number;
  readonly ether: number;
  readonly maxEther: number;
  readonly level: number;
  readonly essence: number;
  readonly storyChapter: number; // 1..5, 6 = main story complete
  readonly enemiesDefeated: number;
  readonly bossDefeated: boolean;
  readonly pendingAwakenings: number;
  readonly harmonizedShrines: readonly string[];
  readonly unlockedIds: readonly string[];
  readonly equippedSlots: readonly [string, string, string];
  readonly cooldownEndsAt: Readonly<Record<string, number>>;
  readonly unlockHistory: readonly UnlockRecord[];
}

export type CastFailureReason =
  | 'INVALID_SLOT'
  | 'NOT_UNLOCKED'
  | 'ON_COOLDOWN'
  | 'INSUFFICIENT_ETHER';

export type CastResult =
  | {
      readonly ok: true;
      readonly state: GameProgressState;
      readonly ability: Ability;
      readonly effect: CastEffectDescriptor;
    }
  | {
      readonly ok: false;
      readonly reason: CastFailureReason;
      readonly state: GameProgressState;
      readonly remainingCooldownMs?: number;
    };

export function createInitialState(
  playerName: string,
  starterIds: readonly string[],
  wingStyle: WingStyle = 'seraph-white',
  nowMs = Date.now(),
): GameProgressState {
  if (!Array.isArray(starterIds) || starterIds.length !== STARTER_ABILITY_COUNT) {
    throw new Error(`初期能力は30種の中からちょうど${STARTER_ABILITY_COUNT}個選択してください。`);
  }
  const unique = new Set(starterIds);
  if (unique.size !== STARTER_ABILITY_COUNT) {
    throw new Error('初期能力は重複なく3つ選択してください。');
  }
  for (const id of starterIds) {
    if (!ABILITY_MAP.has(id)) {
      throw new Error(`未定義の能力IDが含まれています: ${id}`);
    }
  }

  const trimmedName = playerName.trim() || 'セラフィム';
  const [s0, s1, s2] = starterIds;

  return {
    schemaVersion: SCHEMA_VERSION,
    playerName: trimmedName.slice(0, 20),
    wingStyle,
    hp: MAX_PLAYER_HP,
    maxHp: MAX_PLAYER_HP,
    ether: MAX_PLAYER_ETHER,
    maxEther: MAX_PLAYER_ETHER,
    level: 1,
    essence: 0,
    storyChapter: 1,
    enemiesDefeated: 0,
    bossDefeated: false,
    pendingAwakenings: 0,
    harmonizedShrines: [],
    unlockedIds: [s0, s1, s2],
    equippedSlots: [s0, s1, s2],
    cooldownEndsAt: {},
    unlockHistory: [
      { abilityId: s0, source: 'starter', unlockedAt: nowMs },
      { abilityId: s1, source: 'starter', unlockedAt: nowMs },
      { abilityId: s2, source: 'starter', unlockedAt: nowMs },
    ],
  };
}

export function unlockAbility(
  state: GameProgressState,
  abilityId: string,
  source: Exclude<UnlockSource, 'starter'>,
  nowMs = Date.now(),
): GameProgressState {
  if (!ABILITY_MAP.has(abilityId)) {
    throw new Error(`未定義の能力IDです: ${abilityId}`);
  }
  if (state.unlockedIds.includes(abilityId)) {
    return state;
  }

  const nextPending = Math.max(0, state.pendingAwakenings - 1);
  const nextUnlocked = [...state.unlockedIds, abilityId];
  const nextLevel = 1 + Math.floor((nextUnlocked.length - STARTER_ABILITY_COUNT) / 2);

  return {
    ...state,
    level: Math.max(state.level, nextLevel),
    maxHp: MAX_PLAYER_HP + (Math.max(state.level, nextLevel) - 1) * 10,
    hp: Math.min(MAX_PLAYER_HP + (Math.max(state.level, nextLevel) - 1) * 10, state.hp + 20),
    pendingAwakenings: nextPending,
    unlockedIds: nextUnlocked,
    unlockHistory: [...state.unlockHistory, { abilityId, source, unlockedAt: nowMs }],
  };
}

export function equipAbility(
  state: GameProgressState,
  slotIndex: number,
  abilityId: string,
): GameProgressState {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= EQUIP_SLOT_COUNT) {
    throw new Error(`無効なスロット番号です: ${slotIndex}`);
  }
  if (!ABILITY_MAP.has(abilityId) || !state.unlockedIds.includes(abilityId)) {
    throw new Error(`未解放の能力は装備できません: ${abilityId}`);
  }

  const currentSlots: [string, string, string] = [
    state.equippedSlots[0],
    state.equippedSlots[1],
    state.equippedSlots[2],
  ];

  const existingSlot = currentSlots.indexOf(abilityId);
  if (existingSlot === slotIndex) {
    return state;
  }

  if (existingSlot !== -1) {
    // Pitfall #1 defense: swap cleanly to guarantee zero duplicate slots
    const displaced = currentSlots[slotIndex];
    currentSlots[slotIndex] = abilityId;
    currentSlots[existingSlot] = displaced;
  } else {
    currentSlots[slotIndex] = abilityId;
  }

  return {
    ...state,
    equippedSlots: currentSlots,
  };
}

export function castAbility(
  state: GameProgressState,
  slotIndex: number,
  nowMs = Date.now(),
): CastResult {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= EQUIP_SLOT_COUNT) {
    return { ok: false, reason: 'INVALID_SLOT', state };
  }

  const abilityId = state.equippedSlots[slotIndex];
  const ability = ABILITY_MAP.get(abilityId);
  if (!ability || !state.unlockedIds.includes(abilityId)) {
    return { ok: false, reason: 'NOT_UNLOCKED', state };
  }

  const cooldownEnd = state.cooldownEndsAt[abilityId] ?? 0;
  if (cooldownEnd > nowMs) {
    return {
      ok: false,
      reason: 'ON_COOLDOWN',
      state,
      remainingCooldownMs: cooldownEnd - nowMs,
    };
  }

  if (state.ether < ability.etherCost) {
    return { ok: false, reason: 'INSUFFICIENT_ETHER', state };
  }

  let nextEther = Math.max(0, state.ether - ability.etherCost);
  let nextHp = state.hp;

  if (ability.id === 'div-aether-circulation') {
    nextEther = Math.min(state.maxEther, nextEther + ability.power);
  }
  if (ability.effectType === 'heal') {
    nextHp = Math.min(state.maxHp, state.hp + ability.power);
    if (ability.id === 'aeg-renewal-aura') {
      nextEther = Math.min(state.maxEther, nextEther + 28);
    }
  }

  const nextState: GameProgressState = {
    ...state,
    hp: nextHp,
    ether: nextEther,
    cooldownEndsAt: {
      ...state.cooldownEndsAt,
      [abilityId]: nowMs + Math.round(ability.cooldownSec * 1000),
    },
  };

  return {
    ok: true,
    state: nextState,
    ability,
    effect: {
      abilityId: ability.id,
      effectType: ability.effectType,
      power: ability.power,
      range: ability.range,
      color: ability.color,
      name: ability.name,
      category: ability.category,
    },
  };
}

export function regenerateResources(
  state: GameProgressState,
  deltaSec: number,
): GameProgressState {
  if (deltaSec <= 0) return state;
  const nextEther = Math.min(state.maxEther, state.ether + deltaSec * 9.5);
  const nextHp = Math.min(state.maxHp, state.hp + deltaSec * 1.4);
  if (nextEther === state.ether && nextHp === state.hp) return state;
  return {
    ...state,
    hp: nextHp,
    ether: nextEther,
  };
}

export function recordEnemyDefeat(
  state: GameProgressState,
  essenceReward: number,
  isBoss = false,
): { state: GameProgressState; awakenedEarned: number; chapterAdvanced: boolean } {
  const nextDefeats = state.enemiesDefeated + 1;
  const lockedRemaining = ABILITIES.length - state.unlockedIds.length;
  let earned = 0;

  if (isBoss) {
    earned += 2;
  } else if (nextDefeats % DEFEATS_PER_AWAKENING === 0 || nextDefeats === 1) {
    // Grant awakening on 1st kill and every 2 kills thereafter so progression feels rewarding
    earned += 1;
  }

  let nextChapter = state.storyChapter;
  let chapterAdvanced = false;
  if (state.storyChapter === 2 && nextDefeats >= 2) {
    nextChapter = 3;
    chapterAdvanced = true;
    earned += 1;
  } else if (state.storyChapter === 5 && isBoss) {
    nextChapter = 6;
    chapterAdvanced = true;
  }

  const cappedPending = Math.min(
    lockedRemaining,
    state.pendingAwakenings + earned,
  );
  const actualEarned = Math.max(0, cappedPending - state.pendingAwakenings);

  return {
    state: {
      ...state,
      essence: state.essence + essenceReward,
      enemiesDefeated: nextDefeats,
      bossDefeated: state.bossDefeated || isBoss,
      storyChapter: nextChapter,
      pendingAwakenings: cappedPending,
    },
    awakenedEarned: actualEarned,
    chapterAdvanced,
  };
}

export function advanceStoryChapter(
  state: GameProgressState,
  completedChapter: number,
  rewardAwakenings = 1,
): { state: GameProgressState; awakenedEarned: number } {
  if (state.storyChapter !== completedChapter) {
    return { state, awakenedEarned: 0 };
  }
  const lockedRemaining = ABILITIES.length - state.unlockedIds.length;
  const cappedPending = Math.min(
    lockedRemaining,
    state.pendingAwakenings + rewardAwakenings,
  );
  const actualEarned = Math.max(0, cappedPending - state.pendingAwakenings);

  return {
    state: {
      ...state,
      storyChapter: Math.min(6, state.storyChapter + 1),
      pendingAwakenings: cappedPending,
    },
    awakenedEarned: actualEarned,
  };
}

/**
 * Returns up to `count` still-locked abilities for the player's Awakening choice.
 * Pitfall #2 defense: safely caps to remaining locked count (returns [] at 30/30)
 * and prefers distinct categories so choices feel varied.
 */
export function getUnlockCandidates(
  state: GameProgressState,
  count = 3,
  seedOffset = 0,
): Ability[] {
  const locked = ABILITIES.filter((a) => !state.unlockedIds.includes(a.id));
  if (locked.length === 0 || count <= 0) return [];

  const targetCount = Math.min(Math.floor(count), locked.length);
  const rotated = [
    ...locked.slice(seedOffset % locked.length),
    ...locked.slice(0, seedOffset % locked.length),
  ];

  const picked: Ability[] = [];
  const usedCategories = new Set<string>();

  for (const ability of rotated) {
    if (picked.length >= targetCount) break;
    if (!usedCategories.has(ability.category)) {
      picked.push(ability);
      usedCategories.add(ability.category);
    }
  }

  for (const ability of rotated) {
    if (picked.length >= targetCount) break;
    if (!picked.some((p) => p.id === ability.id)) {
      picked.push(ability);
    }
  }

  return picked;
}

export function serializeState(state: GameProgressState): string {
  return JSON.stringify(state);
}

/**
 * Pitfall #3 defense: never throws on corrupted or tampered localStorage JSON.
 */
export function deserializeState(raw: string): GameProgressState | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;

    if (obj.schemaVersion !== SCHEMA_VERSION) return null;
    if (typeof obj.playerName !== 'string' || obj.playerName.trim().length === 0) {
      return null;
    }
    if (!Array.isArray(obj.unlockedIds) || obj.unlockedIds.length < STARTER_ABILITY_COUNT) {
      return null;
    }
    if (!Array.isArray(obj.equippedSlots) || obj.equippedSlots.length !== EQUIP_SLOT_COUNT) {
      return null;
    }

    const unlockedSet = new Set<string>();
    for (const id of obj.unlockedIds) {
      if (typeof id !== 'string' || !ABILITY_MAP.has(id)) return null;
      unlockedSet.add(id);
    }
    if (unlockedSet.size !== obj.unlockedIds.length) return null;

    const equippedSet = new Set<string>();
    for (const id of obj.equippedSlots) {
      if (typeof id !== 'string' || !unlockedSet.has(id)) return null;
      equippedSet.add(id);
    }
    if (equippedSet.size !== EQUIP_SLOT_COUNT) return null;

    const maxHp = typeof obj.maxHp === 'number' && obj.maxHp > 0 ? obj.maxHp : MAX_PLAYER_HP;
    const maxEther =
      typeof obj.maxEther === 'number' && obj.maxEther > 0 ? obj.maxEther : MAX_PLAYER_ETHER;

    return {
      schemaVersion: SCHEMA_VERSION,
      playerName: obj.playerName.slice(0, 20),
      wingStyle:
        obj.wingStyle === 'dawn-gold' ||
        obj.wingStyle === 'azure-sky' ||
        obj.wingStyle === 'prism-rose'
          ? obj.wingStyle
          : 'seraph-white',
      hp:
        typeof obj.hp === 'number' && Number.isFinite(obj.hp)
          ? Math.min(maxHp, Math.max(1, obj.hp))
          : maxHp,
      maxHp,
      ether:
        typeof obj.ether === 'number' && Number.isFinite(obj.ether)
          ? Math.min(maxEther, Math.max(0, obj.ether))
          : maxEther,
      maxEther,
      level: typeof obj.level === 'number' && obj.level >= 1 ? Math.floor(obj.level) : 1,
      essence: typeof obj.essence === 'number' && obj.essence >= 0 ? Math.floor(obj.essence) : 0,
      storyChapter:
        typeof obj.storyChapter === 'number' && obj.storyChapter >= 1 && obj.storyChapter <= 6
          ? Math.floor(obj.storyChapter)
          : 1,
      enemiesDefeated:
        typeof obj.enemiesDefeated === 'number' && obj.enemiesDefeated >= 0
          ? Math.floor(obj.enemiesDefeated)
          : 0,
      bossDefeated: Boolean(obj.bossDefeated),
      pendingAwakenings:
        typeof obj.pendingAwakenings === 'number' && obj.pendingAwakenings >= 0
          ? Math.min(ABILITIES.length - unlockedSet.size, Math.floor(obj.pendingAwakenings))
          : 0,
      harmonizedShrines: Array.isArray(obj.harmonizedShrines)
        ? [...new Set(obj.harmonizedShrines.filter((s): s is string => typeof s === 'string'))]
        : [],
      unlockedIds: [...unlockedSet],
      equippedSlots: [
        obj.equippedSlots[0] as string,
        obj.equippedSlots[1] as string,
        obj.equippedSlots[2] as string,
      ],
      cooldownEndsAt: {},
      unlockHistory: Array.isArray(obj.unlockHistory)
        ? (obj.unlockHistory as UnlockRecord[]).filter(
            (r) =>
              r &&
              typeof r.abilityId === 'string' &&
              ABILITY_MAP.has(r.abilityId) &&
              (r.source === 'starter' || r.source === 'story' || r.source === 'enemy'),
          )
        : [],
    };
  } catch {
    return null;
  }
}
