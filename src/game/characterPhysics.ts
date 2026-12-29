export interface SpringState {
  value: number;
  velocity: number;
}

export function createSpringState(initial = 0): SpringState {
  return { value: initial, velocity: 0 };
}

/**
 * Second-order damped harmonic oscillator for natural hair, cape, wing-tip,
 * and camera spring physics without frame-rate dependence.
 */
export function stepSpring(
  state: SpringState,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): number {
  const clampedDt = Math.min(0.05, Math.max(0.0005, dt));
  const force = (target - state.value) * stiffness;
  state.velocity += force * clampedDt;
  state.velocity *= Math.exp(-damping * clampedDt);
  state.value += state.velocity * clampedDt;
  return state.value;
}

export interface FootIkResult {
  pelvisOffset: number;
  leftLegOffset: number;
  rightLegOffset: number;
}

/**
 * Adapts pelvis height and per-foot vertical offsets to match uneven ground,
 * arched bridges, and island steps without floating or clipping.
 */
export function computeFootIkOffsets(
  centerGroundY: number | null,
  leftFootGroundY: number | null,
  rightFootGroundY: number | null,
): FootIkResult {
  if (centerGroundY === null) {
    return { pelvisOffset: 0, leftLegOffset: 0, rightLegOffset: 0 };
  }
  const lDelta = leftFootGroundY !== null ? Math.max(-0.28, Math.min(0.28, leftFootGroundY - centerGroundY)) : 0;
  const rDelta = rightFootGroundY !== null ? Math.max(-0.28, Math.min(0.28, rightFootGroundY - centerGroundY)) : 0;
  const pelvisOffset = Math.min(0, Math.min(lDelta, rDelta));
  return {
    pelvisOffset,
    leftLegOffset: lDelta - pelvisOffset,
    rightLegOffset: rDelta - pelvisOffset,
  };
}
