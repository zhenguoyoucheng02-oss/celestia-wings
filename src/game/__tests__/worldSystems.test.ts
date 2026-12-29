import { describe, expect, it } from 'vitest';
import {
  SKY_MOODS,
  SKY_RINGS,
  SKY_RING_COOLDOWN_MS,
  SKY_SHRINES,
  getBossPhase,
  getFastTravelTarget,
  getNextSkyMood,
  harmonizeShrine,
  triggerSkyRing,
  verifyCrossPlatformParity,
} from '../worldSystems';

describe('CELESTIA WINGS World Systems (Harness v2.0)', () => {
  it('defines 3 sky moods and cycles cleanly', () => {
    expect(Object.keys(SKY_MOODS)).toEqual(['noon', 'dawn', 'twilight']);
    expect(getNextSkyMood('noon')).toBe('dawn');
    expect(getNextSkyMood('dawn')).toBe('twilight');
    expect(getNextSkyMood('twilight')).toBe('noon');
  });

  it('defines 8 sky rings, 3 shrines, and full PS5/PC/Touch action parity', () => {
    expect(SKY_RINGS).toHaveLength(8);
    expect(SKY_SHRINES).toHaveLength(3);
    const parity = verifyCrossPlatformParity();
    expect(parity.ok).toBe(true);
    expect(parity.checkedActions).toBe(11);
  });

  it('calculates Boss phases 1, 2, 3 safely including boundary and NaN values', () => {
    expect(getBossPhase(340, 340).phase).toBe(1);
    expect(getBossPhase(205, 340).phase).toBe(1);
    expect(getBossPhase(200, 340).phase).toBe(2);
    expect(getBossPhase(102, 340).phase).toBe(3);
    expect(getBossPhase(0, 340).phase).toBe(3);
    expect(getBossPhase(NaN, 0).phase).toBe(1);
  });

  it('harmonizes shrines idempotently and rejects unknown or prototype keys', () => {
    const first = harmonizeShrine([], 'shrine-waterfall');
    expect(first.ok).toBe(true);
    expect(first.newlyHarmonized).toBe(true);
    expect(first.nextDiscoveredIds).toEqual(['shrine-waterfall']);

    const second = harmonizeShrine(first.nextDiscoveredIds, 'shrine-waterfall');
    expect(second.ok).toBe(true);
    expect(second.newlyHarmonized).toBe(false);

    expect(harmonizeShrine([], 'unknown').ok).toBe(false);
    expect(harmonizeShrine([], '__proto__').ok).toBe(false);
  });

  it('enforces exact 6000ms sky ring cooldown immutably', () => {
    const ringId = SKY_RINGS[0].id;
    const r1 = triggerSkyRing({}, ringId, 10000);
    expect(r1.ok).toBe(true);

    const r2 = triggerSkyRing(r1.nextCooldownMap, ringId, 10000 + SKY_RING_COOLDOWN_MS - 1);
    expect(r2.ok).toBe(false);
    expect(r2.remainingCooldownMs).toBe(1);

    const r3 = triggerSkyRing(r1.nextCooldownMap, ringId, 10000 + SKY_RING_COOLDOWN_MS);
    expect(r3.ok).toBe(true);

    expect(triggerSkyRing({}, 'invalid-ring', 10000).ok).toBe(false);
    expect(triggerSkyRing({}, ringId, Number.NaN).ok).toBe(false);
  });

  it('returns defensive fast-travel landing targets for valid islands and null otherwise', () => {
    const citadel = getFastTravelTarget('citadel');
    expect(citadel).not.toBeNull();
    expect(citadel?.islandId).toBe('citadel');
    expect(getFastTravelTarget('abyssal')).not.toBeNull();
    expect(getFastTravelTarget('unknown-island')).toBeNull();
    expect(getFastTravelTarget('constructor')).toBeNull();
  });
});
