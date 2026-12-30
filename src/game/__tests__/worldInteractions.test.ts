import { describe, expect, it } from 'vitest';
import {
  classifyCastElement,
  getUpdraftLiftAt,
  interactBrazier,
  isStealthSteamAt,
  stepBraziers,
  stepResonanceCrystals,
  triggerResonanceCrystal,
  type BrazierRuntime,
  type ResonanceCrystalRuntime,
} from '../worldInteractions';

describe('worldInteractions (Chemistry Engine)', () => {
  it('classifies ability descriptors into elemental interaction tags', () => {
    expect(
      classifyCastElement({
        abilityId: 'solar-flare',
        effectType: 'projectile',
        power: 35,
        range: 20,
        color: '#fb923c',
        name: '太陽の熾炎',
        category: 'elemental',
      }),
    ).toBe('fire');

    expect(
      classifyCastElement({
        abilityId: 'zephyr-dash',
        effectType: 'dash',
        power: 15,
        range: 14,
        color: '#7dd3fc',
        name: '迅風の翼',
        category: 'wings',
      }),
    ).toBe('wind');

    expect(
      classifyCastElement({
        abilityId: 'aqua-dew',
        effectType: 'heal',
        power: 28,
        range: 10,
        color: '#38bdf8',
        name: '聖水の癒し',
        category: 'aegis',
      }),
    ).toBe('water');

    expect(
      classifyCastElement({
        abilityId: 'dawn-bolt',
        effectType: 'projectile',
        power: 30,
        range: 22,
        color: '#fde047',
        name: '暁光の聖矢',
        category: 'radiant',
      }),
    ).toBe('light');
  });

  it('transitions Sacred Brazier from unlit → lit → updraft → steaming → unlit', () => {
    const brazier: BrazierRuntime = {
      id: 'b1',
      x: 0,
      y: 0,
      z: 0,
      state: 'unlit',
      timer: 0,
    };

    const ign = interactBrazier(brazier, 'fire');
    expect(ign.changed).toBe(true);
    expect(ign.event).toBe('ignite');
    expect(brazier.state).toBe('lit');
    expect(getUpdraftLiftAt([brazier], 0, 2, 0)).toBe(false);

    const upd = interactBrazier(brazier, 'wind');
    expect(upd.event).toBe('updraft');
    expect(brazier.state).toBe('updraft');
    expect(getUpdraftLiftAt([brazier], 1.5, 8, 1.0)).toBe(true);
    expect(getUpdraftLiftAt([brazier], 10, 8, 0)).toBe(false);

    const stm = interactBrazier(brazier, 'water');
    expect(stm.event).toBe('steam');
    expect(brazier.state).toBe('steaming');
    expect(isStealthSteamAt([brazier], 3, 1, 2)).toBe(true);

    stepBraziers([brazier], 6.0);
    expect(brazier.state).toBe('unlit');
    expect(isStealthSteamAt([brazier], 3, 1, 2)).toBe(false);
  });

  it('charges resonance crystals with harmonic pulse and respects cooldown', () => {
    const crystal: ResonanceCrystalRuntime = {
      id: 'c1',
      x: 0,
      y: 0,
      z: 0,
      chargeTimer: 0,
      cooldownTimer: 0,
      ringProgress: 0,
    };

    const first = triggerResonanceCrystal(crystal, 'light');
    expect(first.triggered).toBe(true);
    expect(first.etherBonus).toBe(18);
    expect(crystal.chargeTimer).toBeGreaterThan(0);

    const blocked = triggerResonanceCrystal(crystal, 'light');
    expect(blocked.triggered).toBe(false);

    stepResonanceCrystals([crystal], 6.5);
    expect(crystal.cooldownTimer).toBe(0);
    expect(triggerResonanceCrystal(crystal, 'physical').triggered).toBe(true);
  });
});
