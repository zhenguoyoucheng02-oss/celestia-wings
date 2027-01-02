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

export type LocomotionMode = 'idle' | 'walk' | 'run' | 'jump' | 'fly' | 'climb' | 'slide' | 'land';

export interface ClimbCheckResult {
  canClimb: boolean;
  wallYaw: number;
  ledgeTopY: number;
}

/**
 * Detects whether the player is pressing against a climbable island cliff edge,
 * stepped sanctuary plinth, or ruin wall where the surface ahead rises 0.75m–9.5m above the feet.
 */
export function detectClimbableWall(
  posX: number,
  posY: number,
  posZ: number,
  moveDirX: number,
  moveDirZ: number,
  sampleSurfaceY: (x: number, z: number) => number | null,
): ClimbCheckResult {
  const dirLen = Math.hypot(moveDirX, moveDirZ);
  if (dirLen < 0.25) {
    return { canClimb: false, wallYaw: 0, ledgeTopY: posY };
  }
  const nx = moveDirX / dirLen;
  const nz = moveDirZ / dirLen;

  for (const probeDist of [0.9, 1.45]) {
    const px = posX + nx * probeDist;
    const pz = posZ + nz * probeDist;
    const aheadY = sampleSurfaceY(px, pz);
    if (aheadY !== null) {
      const rise = aheadY - posY;
      if (rise >= 0.75 && rise <= 9.5) {
        return {
          canClimb: true,
          wallYaw: Math.atan2(nx, nz),
          ledgeTopY: aheadY,
        };
      }
    }
  }
  return { canClimb: false, wallYaw: 0, ledgeTopY: posY };
}

export interface ClimbStepResult {
  nextY: number;
  vaulted: boolean;
  exhausted: boolean;
  nextVigor: number;
  climbPhaseDelta: number;
}

/**
 * Advances hand-over-hand wall climbing with Wing/Climb Vigor consumption
 * and automatic smooth ledge vaulting near the crest.
 */
export function stepClimbMovement(
  posY: number,
  ledgeTopY: number,
  inputForward: number,
  vigor: number,
  dt: number,
): ClimbStepResult {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  const climbSpeed = 4.4;
  const verticalInput = Math.max(-0.6, Math.min(1, inputForward));
  const drain = verticalInput > 0.1 ? 0.17 * clampedDt : 0.05 * clampedDt;
  const nextVigor = Math.max(0, vigor - drain);
  if (nextVigor <= 0) {
    return { nextY: posY, vaulted: false, exhausted: true, nextVigor: 0, climbPhaseDelta: 0 };
  }
  const nextY = posY + verticalInput * climbSpeed * clampedDt;
  const vaulted = nextY >= ledgeTopY - 0.35 && verticalInput >= 0;
  return {
    nextY: vaulted ? ledgeTopY : nextY,
    vaulted,
    exhausted: false,
    nextVigor,
    climbPhaseDelta: Math.abs(verticalInput) * clampedDt * 8.5,
  };
}

export interface SlideStepResult {
  active: boolean;
  speed: number;
  progress: number;
  remainingTimer: number;
}

const SLIDE_DURATION_SEC = 0.65;

/**
 * Decays a sprint-triggered Celestial Slide with crisp initial burst and smooth turf friction.
 */
export function stepSlideMovement(
  remainingTimer: number,
  currentSpeed: number,
  dt: number,
): SlideStepResult {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  const nextTimer = Math.max(0, remainingTimer - clampedDt);
  if (nextTimer <= 0) {
    return { active: false, speed: currentSpeed * 0.72, progress: 1, remainingTimer: 0 };
  }
  const progress = 1 - nextTimer / SLIDE_DURATION_SEC;
  const speed = 16.5 * (1 - progress * 0.56);
  return {
    active: true,
    speed,
    progress,
    remainingTimer: nextTimer,
  };
}

export interface ArticulatedPose {
  leftHipX: number;
  rightHipX: number;
  leftKneeX: number;
  rightKneeX: number;
  leftShoulderX: number;
  rightShoulderX: number;
  leftElbowX: number;
  rightElbowX: number;
  bodyPitch: number;
  bodyBob: number;
  innerWingOpen: number;
  innerWingFlap: number;
  outerWingFold: number;
  outerWingWhip: number;
}

/**
 * Computes natural multi-joint pose targets (hips, knees, shoulders, elbows, 2-segment wings)
 * across idle, walk, run, jump, fly, climb, slide, and land absorption states.
 */
export function computeArticulatedLimbPose(
  mode: LocomotionMode,
  elapsed: number,
  walkPhase: number,
  speedRatio: number,
  verticalVel: number,
  climbPhase: number,
  slideProgress: number,
  jumpHeld: boolean,
): ArticulatedPose {
  const breathe = Math.sin(elapsed * 2.1) * 0.016;
  const pose: ArticulatedPose = {
    leftHipX: 0,
    rightHipX: 0,
    leftKneeX: 0.08,
    rightKneeX: 0.08,
    leftShoulderX: 0,
    rightShoulderX: 0,
    leftElbowX: -0.22,
    rightElbowX: -0.22,
    bodyPitch: 0,
    bodyBob: breathe,
    innerWingOpen: 0.46,
    innerWingFlap: Math.sin(elapsed * 2.2) * 0.06,
    outerWingFold: -0.58,
    outerWingWhip: Math.sin(elapsed * 2.2 - 0.7) * 0.08,
  };

  if (mode === 'walk' || mode === 'run') {
    const runBlend = mode === 'run' ? Math.max(0.45, Math.min(1, speedRatio)) : Math.min(0.4, speedRatio);
    const amp = 0.44 + runBlend * 0.34;
    const sL = Math.sin(walkPhase);
    const sR = -sL;
    pose.leftHipX = sL * amp;
    pose.rightHipX = sR * amp;
    // Knee flexes (+) during the forward SWING (hip angle decreasing → cos < 0) and stays
    // nearly straight through stance, like a real gait cycle.
    pose.leftKneeX = Math.max(0.06, (-Math.cos(walkPhase) * 0.5 + 0.38) * (0.62 + runBlend * 0.5));
    pose.rightKneeX = Math.max(0.06, (Math.cos(walkPhase) * 0.5 + 0.38) * (0.62 + runBlend * 0.5));
    pose.leftShoulderX = -sL * amp * (0.68 + runBlend * 0.25);
    pose.rightShoulderX = -sR * amp * (0.68 + runBlend * 0.25);
    pose.leftElbowX = -0.34 - runBlend * 0.52;
    pose.rightElbowX = -0.34 - runBlend * 0.52;
    pose.bodyPitch = 0.05 + runBlend * 0.14;
    pose.bodyBob = Math.abs(Math.cos(walkPhase)) * (0.032 + runBlend * 0.042);
    pose.outerWingFold = -0.44 - (1 - runBlend) * 0.14;
    return pose;
  }

  if (mode === 'climb') {
    const alt = Math.sin(climbPhase);
    pose.leftShoulderX = -2.15 + alt * 0.48;
    pose.rightShoulderX = -2.15 - alt * 0.48;
    pose.leftElbowX = -0.78 + alt * 0.32;
    pose.rightElbowX = -0.78 - alt * 0.32;
    pose.leftHipX = -0.62 - alt * 0.38;
    pose.rightHipX = -0.62 + alt * 0.38;
    pose.leftKneeX = 0.85 + alt * 0.35;
    pose.rightKneeX = 0.85 - alt * 0.35;
    pose.bodyPitch = 0.12;
    pose.bodyBob = Math.abs(alt) * 0.028;
    pose.innerWingOpen = 0.62;
    pose.outerWingFold = -0.76;
    return pose;
  }

  if (mode === 'slide') {
    const ease = 1 - Math.abs(slideProgress * 2 - 1) * 0.2;
    pose.leftHipX = -1.18 * ease;
    pose.leftKneeX = 1.12 * ease;
    pose.rightHipX = 0.72 * ease;
    pose.rightKneeX = 0.24;
    pose.leftShoulderX = 0.45;
    pose.leftElbowX = -0.45;
    pose.rightShoulderX = -0.58;
    pose.rightElbowX = -0.2;
    pose.bodyPitch = -0.24;
    pose.bodyBob = -0.34;
    pose.innerWingOpen = 0.28;
    pose.outerWingFold = -0.22;
    return pose;
  }

  if (mode === 'fly' || mode === 'jump') {
    const ascent = Math.max(-0.28, Math.min(0.28, verticalVel * 0.02));
    const isDiving = verticalVel < -6.5;
    const flapFreq = jumpHeld ? 11.2 : 4.8;
    const flapAmp = jumpHeld ? 0.56 : 0.22;
    pose.leftHipX = 0.32 - ascent * 0.4;
    pose.rightHipX = 0.14 - ascent * 0.4;
    pose.leftKneeX = 0.48;
    pose.rightKneeX = 0.26;
    pose.leftShoulderX = -0.28 - ascent * 0.3;
    pose.rightShoulderX = -0.28 - ascent * 0.3;
    pose.leftElbowX = -0.42;
    pose.rightElbowX = -0.42;
    pose.bodyPitch = Math.min(0.46, speedRatio * 0.32) - ascent * 0.55;
    pose.bodyBob = Math.sin(elapsed * 5.0) * 0.03;
    pose.innerWingOpen = isDiving ? 0.54 : 0.1;
    pose.innerWingFlap = Math.sin(elapsed * flapFreq) * flapAmp;
    pose.outerWingFold = isDiving ? -0.42 : 0.06;
    pose.outerWingWhip = Math.sin(elapsed * flapFreq - 0.85) * flapAmp * 0.65;
    return pose;
  }

  if (mode === 'land') {
    pose.leftHipX = -0.32;
    pose.rightHipX = -0.32;
    pose.leftKneeX = 0.68;
    pose.rightKneeX = 0.68;
    pose.leftShoulderX = 0.2;
    pose.rightShoulderX = 0.2;
    pose.leftElbowX = -0.6;
    pose.rightElbowX = -0.6;
    pose.bodyPitch = 0.22;
    pose.bodyBob = -0.18;
    pose.innerWingOpen = 0.28;
    pose.outerWingFold = -0.25;
  }

  return pose;
}

