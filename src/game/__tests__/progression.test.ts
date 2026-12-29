import { describe, expect, it } from 'vitest';
import { ABILITIES, CATEGORY_META } from '../abilities';
import {
  advanceStoryChapter,
  castAbility,
  createInitialState,
  deserializeState,
  equipAbility,
  getUnlockCandidates,
  recordEnemyDefeat,
  regenerateResources,
  serializeState,
  unlockAbility,
} from '../progression';
import { applyDeadzone, getControlHints } from '../inputMap';

describe('CELESTIA WINGS Core Engine (Harness v1)', () => {
  it('contains exactly 30 unique angelic abilities balanced 6x5 across categories', () => {
    expect(ABILITIES).toHaveLength(30);
    const ids = new Set(ABILITIES.map((a) => a.id));
    expect(ids.size).toBe(30);

    const counts = new Map<string, number>();
    for (const a of ABILITIES) {
      counts.set(a.category, (counts.get(a.category) ?? 0) + 1);
      expect(a.etherCost).toBeGreaterThan(0);
      expect(a.cooldownSec).toBeGreaterThan(0);
      expect(a.power).toBeGreaterThan(0);
      expect(a.range).toBeGreaterThan(0);
      expect(a.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(CATEGORY_META[a.category]).toBeDefined();
    }
    expect(counts.size).toBe(6);
    for (const count of counts.values()) {
      expect(count).toBe(5);
    }
  });

  it('requires selecting exactly 3 distinct valid starter abilities out of 30', () => {
    const valid = createInitialState('セラフィム', [
      ABILITIES[0].id,
      ABILITIES[5].id,
      ABILITIES[10].id,
    ]);
    expect(valid.unlockedIds).toHaveLength(3);
    expect(valid.equippedSlots).toHaveLength(3);
    expect(valid.storyChapter).toBe(1);

    expect(() => createInitialState('A', [ABILITIES[0].id, ABILITIES[1].id])).toThrow();
    expect(() =>
      createInitialState('A', [ABILITIES[0].id, ABILITIES[1].id, ABILITIES[2].id, ABILITIES[3].id]),
    ).toThrow();
    expect(() =>
      createInitialState('A', [ABILITIES[0].id, ABILITIES[0].id, ABILITIES[2].id]),
    ).toThrow();
    expect(() =>
      createInitialState('A', [ABILITIES[0].id, ABILITIES[1].id, 'invalid-id']),
    ).toThrow();
  });

  it('normalizes blank player names safely', () => {
    const s = createInitialState('   ', [ABILITIES[0].id, ABILITIES[1].id, ABILITIES[2].id]);
    expect(s.playerName).toBe('セラフィム');
  });

  it('unlocks new abilities from story and enemy defeats immutably without duplicates', () => {
    const s0 = createInitialState('ルシエル', [ABILITIES[0].id, ABILITIES[5].id, ABILITIES[10].id]);
    const s1 = unlockAbility(s0, ABILITIES[15].id, 'story', 1000);
    const s2 = unlockAbility(s1, ABILITIES[20].id, 'enemy', 2000);
    const s3 = unlockAbility(s2, ABILITIES[20].id, 'enemy', 3000);

    expect(s0.unlockedIds).toHaveLength(3);
    expect(s2.unlockedIds).toHaveLength(5);
    expect(s3).toBe(s2);
    expect(s2.unlockHistory).toHaveLength(5);
    expect(() => unlockAbility(s2, 'unknown-ability', 'enemy')).toThrow();
  });

  it('swaps slots cleanly when equipping an already-equipped ability and blocks locked equips', () => {
    let s = createInitialState('ルシエル', [ABILITIES[0].id, ABILITIES[5].id, ABILITIES[10].id]);
    const swapped = equipAbility(s, 0, ABILITIES[5].id);
    expect(swapped.equippedSlots).toEqual([ABILITIES[5].id, ABILITIES[0].id, ABILITIES[10].id]);
    expect(new Set(swapped.equippedSlots).size).toBe(3);

    expect(() => equipAbility(swapped, 1, ABILITIES[29].id)).toThrow();
    s = unlockAbility(swapped, ABILITIES[29].id, 'story');
    const replaced = equipAbility(s, 2, ABILITIES[29].id);
    expect(replaced.equippedSlots[2]).toBe(ABILITIES[29].id);
  });

  it('enforces cooldown and ether checks on castAbility and emits 3D effect descriptor', () => {
    const s0 = createInitialState('ルシエル', [ABILITIES[0].id, ABILITIES[10].id, ABILITIES[29].id]);
    const cast1 = castAbility(s0, 0, 10000);
    expect(cast1.ok).toBe(true);
    if (!cast1.ok) return;

    expect(cast1.effect.abilityId).toBe(ABILITIES[0].id);
    expect(cast1.state.ether).toBe(s0.ether - ABILITIES[0].etherCost);

    const castDuringCd = castAbility(cast1.state, 0, 10500);
    expect(castDuringCd.ok).toBe(false);
    if (!castDuringCd.ok) {
      expect(castDuringCd.reason).toBe('ON_COOLDOWN');
      expect(castDuringCd.state).toBe(cast1.state);
    }

    const lowEtherState = { ...cast1.state, ether: 1 };
    const castNoEther = castAbility(lowEtherState, 2, 50000);
    expect(castNoEther.ok).toBe(false);
    if (!castNoEther.ok) {
      expect(castNoEther.reason).toBe('INSUFFICIENT_ETHER');
    }

    const regen = regenerateResources(lowEtherState, 2);
    expect(regen.ether).toBeGreaterThan(lowEtherState.ether);
  });

  it('grants awakenings via story advancement and enemy/boss defeats up to all 30 abilities', () => {
    let s = createInitialState('ルシエル', [ABILITIES[0].id, ABILITIES[1].id, ABILITIES[2].id]);
    const ch1 = advanceStoryChapter(s, 1, 1);
    expect(ch1.state.storyChapter).toBe(2);
    expect(ch1.awakenedEarned).toBe(1);
    s = ch1.state;

    const kill1 = recordEnemyDefeat(s, 35, false);
    expect(kill1.awakenedEarned).toBe(1);
    const kill2 = recordEnemyDefeat(kill1.state, 35, false);
    expect(kill2.chapterAdvanced).toBe(true);
    expect(kill2.state.storyChapter).toBe(3);

    // Unlock up to 29/30 and verify candidate capping
    s = kill2.state;
    for (let i = 3; i < 29; i++) {
      s = unlockAbility(s, ABILITIES[i].id, 'enemy');
    }
    expect(getUnlockCandidates(s, 3)).toHaveLength(1);
    s = unlockAbility(s, ABILITIES[29].id, 'story');
    expect(getUnlockCandidates(s, 3)).toHaveLength(0);
  });

  it('round-trips persistence safely and returns null on corrupted or tampered JSON', () => {
    const s0 = createInitialState('ルシエル', [ABILITIES[0].id, ABILITIES[6].id, ABILITIES[12].id]);
    const restored = deserializeState(serializeState(s0));
    expect(restored).not.toBeNull();
    expect(restored?.playerName).toBe('ルシエル');
    expect(restored?.equippedSlots).toEqual(s0.equippedSlots);

    expect(deserializeState('{bad json')).toBeNull();
    expect(deserializeState(JSON.stringify({ schemaVersion: 99 }))).toBeNull();
    expect(
      deserializeState(
        JSON.stringify({
          ...s0,
          equippedSlots: [ABILITIES[0].id, ABILITIES[0].id, ABILITIES[6].id],
        }),
      ),
    ).toBeNull();
  });

  it('supports PS5 DualSense, PC, and Mobile touch control hints & deadzone filtering', () => {
    expect(applyDeadzone(0.05)).toBe(0);
    expect(applyDeadzone(1)).toBeCloseTo(1, 5);
    expect(applyDeadzone(-1)).toBeCloseTo(-1, 5);
    expect(getControlHints('ps5').ability1).toBe('□');
    expect(getControlHints('pc').fly).toContain('Space');
    expect(getControlHints('touch').move).toContain('スティック');
  });
});
