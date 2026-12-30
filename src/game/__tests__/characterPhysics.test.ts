import { describe, expect, it } from 'vitest';
import {
  computeArticulatedLimbPose,
  computeFootIkOffsets,
  createSpringState,
  detectClimbableWall,
  stepClimbMovement,
  stepSlideMovement,
  stepSpring,
} from '../characterPhysics';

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

  it('detects climbable ledges and ignores flat terrain', () => {
    const cliff = detectClimbableWall(0, 0, 0, 0, 1, (_x, z) => (z > 0.7 ? 4.2 : 0));
    expect(cliff.canClimb).toBe(true);
    expect(cliff.ledgeTopY).toBeCloseTo(4.2, 2);

    const flat = detectClimbableWall(0, 0, 0, 0, 1, () => 0.1);
    expect(flat.canClimb).toBe(false);
  });

  it('consumes vigor when climbing and vaults near ledge crest', () => {
    const mid = stepClimbMovement(1.0, 4.0, 1, 1.0, 0.05);
    expect(mid.vaulted).toBe(false);
    expect(mid.nextY).toBeGreaterThan(1.0);
    expect(mid.nextVigor).toBeLessThan(1.0);

    const top = stepClimbMovement(3.7, 4.0, 1, 0.5, 0.05);
    expect(top.vaulted).toBe(true);
    expect(top.nextY).toBe(4.0);

    const tired = stepClimbMovement(1.0, 4.0, 1, 0.001, 0.05);
    expect(tired.exhausted).toBe(true);
  });

  it('decays slide burst speed smoothly and ends cleanly', () => {
    const start = stepSlideMovement(0.65, 13, 0.016);
    expect(start.active).toBe(true);
    expect(start.speed).toBeGreaterThan(15);

    const end = stepSlideMovement(0.01, 9, 0.03);
    expect(end.active).toBe(false);
    expect(end.remainingTimer).toBe(0);
  });

  it('computes natural backward knee bends and forward elbow flex during run/climb/slide', () => {
    const runPose = computeArticulatedLimbPose('run', 1, 0.5, 0.9, 0, 0, 0, false);
    expect(runPose.leftKneeX).toBeGreaterThan(0.05);
    expect(runPose.rightKneeX).toBeGreaterThan(0.05);
    expect(runPose.leftElbowX).toBeLessThan(-0.3);

    const climbPose = computeArticulatedLimbPose('climb', 1, 0, 0.5, 0, 1.2, 0, false);
    expect(climbPose.leftShoulderX).toBeLessThan(-1.5);

    const slidePose = computeArticulatedLimbPose('slide', 1, 0, 0.8, 0, 0, 0.4, false);
    expect(slidePose.bodyBob).toBeLessThan(-0.2);
    expect(slidePose.leftHipX).toBeLessThan(-0.8);
  });
});
