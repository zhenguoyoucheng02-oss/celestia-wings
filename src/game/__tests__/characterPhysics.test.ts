import { describe, expect, it } from 'vitest';
import { computeFootIkOffsets, createSpringState, stepSpring } from '../characterPhysics';

describe('characterPhysics', () => {
  it('converges spring state smoothly toward target', () => {
    const s = createSpringState(0);
    for (let i = 0; i < 120; i++) {
      stepSpring(s, 1.0, 90, 12, 1 / 60);
    }
    expect(s.value).toBeGreaterThan(0.98);
    expect(s.value).toBeLessThan(1.02);
  });

  it('adjusts pelvis and foot offsets on sloped/stepped terrain', () => {
    const ik = computeFootIkOffsets(1.0, 1.18, 0.85);
    expect(ik.pelvisOffset).toBeCloseTo(-0.15, 3);
    expect(ik.leftLegOffset).toBeCloseTo(0.33, 3);
    expect(ik.rightLegOffset).toBeCloseTo(0, 3);
  });

  it('returns zero offsets when airborne', () => {
    const ik = computeFootIkOffsets(null, null, null);
    expect(ik).toEqual({ pelvisOffset: 0, leftLegOffset: 0, rightLegOffset: 0 });
  });
});
