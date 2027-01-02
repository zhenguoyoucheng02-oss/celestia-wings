/**
 * Biomechanics & Full-Body Framing (Cycle 9)
 * ------------------------------------------------------------
 * Pure, allocation-free helpers that turn the multi-joint hero rig into a
 * believable human-like body and keep the WHOLE body on screen:
 *
 *  1. `computeHeroFraming`  — camera look-height so head-to-feet sits above the HUD
 *  2. `resolveCameraOcclusion` — Zelda-style pull-in when tree crowns / pillars block the view
 *  3. `computeBiomechanicalLayer` — gait biomechanics layered on top of the base pose:
 *       pelvis yaw / roll / lateral sway, counter-rotating spine (contrapposto),
 *       heel-strike → flat-foot → toe-off ankle roll, acceleration / braking lean,
 *       head stabilisation, idle weight-shift, breathing, glance & wing-stretch gestures,
 *       impact-scaled landings and jump tuck / pre-landing leg reach.
 *
 * Everything returns plain numbers into a caller-owned object so the render loop
 * stays zero-GC.
 */
import type { LocomotionMode } from './characterPhysics';

// ---------------------------------------------------------------------------
// 1. FULL-BODY FRAMING
// ---------------------------------------------------------------------------

export interface HeroFramingInput {
  /** Camera aspect (width / height). */
  aspect: number;
  /** Current follow distance in metres. */
  cameraDist: number;
  /** Vertical field of view in degrees. */
  fovDeg: number;
  /** Camera height above the hero's feet in metres. */
  cameraHeight: number;
  /** Fraction of the screen (from bottom) covered by bottom HUD (0..0.4). */
  hudBottomFrac: number;
  /** Hero full height including halo (m). */
  heroHeight?: number;
}

export interface HeroFramingResult {
  /** Height above the hero's feet the camera should look at. */
  lookHeight: number;
  /** Predicted screen-space Y (0 = top, 1 = bottom) of the hero's feet. */
  feetScreenY: number;
  /** Predicted screen-space Y of the top of the head / halo. */
  headScreenY: number;
}

/**
 * Projects a world height (relative to feet) into screen-space Y for a pinhole
 * camera at `cameraHeight` / `cameraDist` looking at `lookHeight`.
 */
export function projectHeightToScreenY(
  worldHeight: number,
  lookHeight: number,
  cameraHeight: number,
  cameraDist: number,
  fovDeg: number,
): number {
  const dist = Math.max(0.5, cameraDist);
  const lookAngle = Math.atan2(lookHeight - cameraHeight, dist);
  const pointAngle = Math.atan2(worldHeight - cameraHeight, dist);
  const half = ((fovDeg * Math.PI) / 180) * 0.5;
  const ndcY = Math.tan(pointAngle - lookAngle) / Math.tan(half); // +1 top, -1 bottom
  return 0.5 - ndcY * 0.5;
}

/**
 * Chooses a look height so the hero (feet → halo) occupies the clear band
 * between the top HUD and the bottom ability bar, with the body centre slightly
 * below the screen middle like modern open-world framing (BotW / TotK).
 */
export function computeHeroFraming(input: HeroFramingInput): HeroFramingResult {
  const heroHeight = input.heroHeight ?? 2.35;
  const hud = Math.max(0, Math.min(0.4, input.hudBottomFrac));
  // Desired screen Y of the feet: always at least 6% above the HUD top edge.
  const feetTarget = Math.min(0.72, 1 - hud - 0.06);
  let lookHeight = 1.25;
  // Converge with a few fixed-point iterations (cheap & deterministic).
  for (let i = 0; i < 6; i++) {
    const feetY = projectHeightToScreenY(0, lookHeight, input.cameraHeight, input.cameraDist, input.fovDeg);
    if (feetY <= feetTarget) break;
    lookHeight -= (feetY - feetTarget) * input.cameraDist * 0.9;
  }
  lookHeight = Math.max(-0.6, Math.min(1.6, lookHeight));
  return {
    lookHeight,
    feetScreenY: projectHeightToScreenY(0, lookHeight, input.cameraHeight, input.cameraDist, input.fovDeg),
    headScreenY: projectHeightToScreenY(heroHeight, lookHeight, input.cameraHeight, input.cameraDist, input.fovDeg),
  };
}

// ---------------------------------------------------------------------------
// 2. CAMERA OCCLUSION (sphere proxies for tree crowns, pillars, statues)
// ---------------------------------------------------------------------------

export interface OcclusionSphere {
  x: number;
  y: number;
  z: number;
  r: number;
}

/**
 * Returns the largest safe fraction (0..1) of the segment from the hero focus
 * point to the desired camera position that is NOT inside any occluder sphere.
 * 1 = unobstructed. The caller multiplies its camera distance by the result.
 */
export function resolveCameraOcclusion(
  fx: number,
  fy: number,
  fz: number,
  cx: number,
  cy: number,
  cz: number,
  spheres: readonly OcclusionSphere[],
  margin = 0.35,
): number {
  const dx = cx - fx;
  const dy = cy - fy;
  const dz = cz - fz;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return 1;
  const ux = dx / len;
  const uy = dy / len;
  const uz = dz / len;
  let best = len;
  for (let i = 0; i < spheres.length; i++) {
    const s = spheres[i];
    const ox = s.x - fx;
    const oy = s.y - fy;
    const oz = s.z - fz;
    const along = ox * ux + oy * uy + oz * uz;
    if (along < 0 || along > best + s.r) continue;
    const perpSq = ox * ox + oy * oy + oz * oz - along * along;
    const rSq = s.r * s.r;
    if (perpSq >= rSq) continue;
    const entry = along - Math.sqrt(rSq - perpSq);
    // Hero itself inside the sphere (e.g. standing under a canopy) — ignore that sphere.
    if (entry <= 0.6) continue;
    const safe = entry - margin;
    if (safe < best) best = safe;
  }
  return Math.max(0, Math.min(1, best / len));
}

// ---------------------------------------------------------------------------
// 3. BIOMECHANICAL LAYER
// ---------------------------------------------------------------------------

export interface BiomechanicsInput {
  mode: LocomotionMode;
  elapsed: number;
  walkPhase: number;
  /** 0..1 normalised horizontal speed. */
  speedRatio: number;
  /** Signed forward acceleration in m/s² (positive = speeding up). */
  forwardAccel: number;
  /** Yaw rate in rad/s (positive = turning left). */
  turnRate: number;
  verticalVel: number;
  /** 0..1 strength of the most recent landing impact. */
  landImpact: number;
  /** Seconds the hero has been standing still. */
  idleTime: number;
}

export interface BiomechanicsLayer {
  pelvisYaw: number;
  pelvisRoll: number;
  pelvisSwayX: number;
  spineYaw: number;
  spinePitch: number;
  spineRoll: number;
  neckPitch: number;
  headYawOffset: number;
  leftAnkleX: number;
  rightAnkleX: number;
  leftHipZ: number;
  rightHipZ: number;
  leftArmZ: number;
  rightArmZ: number;
  /** Extra knee flex added on top of the base pose. */
  leftKneeAdd: number;
  rightKneeAdd: number;
  /** Extra hip flex added on top of the base pose. */
  leftHipAdd: number;
  rightHipAdd: number;
  /** Vertical pelvis offset (m) added to body bob. */
  pelvisDrop: number;
  /** Chest breathing scale (1 = neutral). */
  breath: number;
  /** Extra inner wing opening for idle stretch / balance. */
  wingStretch: number;
}

export function createBiomechanicsLayer(): BiomechanicsLayer {
  return {
    pelvisYaw: 0,
    pelvisRoll: 0,
    pelvisSwayX: 0,
    spineYaw: 0,
    spinePitch: 0,
    spineRoll: 0,
    neckPitch: 0,
    headYawOffset: 0,
    leftAnkleX: 0,
    rightAnkleX: 0,
    leftHipZ: 0,
    rightHipZ: 0,
    leftArmZ: 0,
    rightArmZ: 0,
    leftKneeAdd: 0,
    rightKneeAdd: 0,
    leftHipAdd: 0,
    rightHipAdd: 0,
    pelvisDrop: 0,
    breath: 1,
    wingStretch: 0,
  };
}

function smooth01(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

/**
 * Ankle roll across one leg's gait cycle. The hip angle is `sin(phase) * amp`
 * where POSITIVE = leg behind the body (Three.js +X rotation swings a hanging limb to -Z).
 *   late swing (sin → -1, cos < 0): toes up for heel strike (negative = dorsiflex)
 *   late stance (sin → +1, cos > 0): push-off, toes down (positive = plantarflex)
 * The caller adds a flat-foot compensation of −(hip + knee) during ground contact.
 */
function ankleForPhase(phase: number, intensity: number): number {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const heelStrike = Math.max(0, -s) * Math.max(0, -c) * -0.55;
  const toeOff = Math.max(0, s) * Math.max(0, c) * 0.85;
  return (heelStrike + toeOff) * intensity;
}

/**
 * Fills `out` with the biomechanical overlay for the current frame.
 * Values are absolute targets (radians / metres) to be blended by the caller.
 */
export function computeBiomechanicalLayer(input: BiomechanicsInput, out: BiomechanicsLayer): BiomechanicsLayer {
  const { mode, elapsed, walkPhase, speedRatio } = input;
  const accelLean = Math.max(-0.22, Math.min(0.2, input.forwardAccel * 0.018));
  const turnLean = Math.max(-0.2, Math.min(0.2, input.turnRate * 0.06));

  // Reset
  out.pelvisYaw = 0;
  out.pelvisRoll = 0;
  out.pelvisSwayX = 0;
  out.spineYaw = 0;
  out.spinePitch = 0;
  out.spineRoll = 0;
  out.neckPitch = 0;
  out.headYawOffset = 0;
  out.leftAnkleX = 0;
  out.rightAnkleX = 0;
  out.leftHipZ = 0;
  out.rightHipZ = 0;
  out.leftArmZ = 0;
  out.rightArmZ = 0;
  out.leftKneeAdd = 0;
  out.rightKneeAdd = 0;
  out.leftHipAdd = 0;
  out.rightHipAdd = 0;
  out.pelvisDrop = 0;
  out.breath = 1 + Math.sin(elapsed * 1.65) * 0.018;
  out.wingStretch = 0;

  if (mode === 'walk' || mode === 'run') {
    const run = mode === 'run' ? Math.max(0.45, Math.min(1, speedRatio)) : Math.min(0.4, speedRatio);
    const s = Math.sin(walkPhase);
    const c = Math.cos(walkPhase);
    // Pelvis rotates toward the swinging leg; shoulders counter-rotate (contrapposto).
    out.pelvisYaw = s * (0.09 + run * 0.05);
    out.spineYaw = -s * (0.15 + run * 0.1);
    // Trendelenburg-style hip drop on the swing side + lateral weight transfer.
    out.pelvisRoll = c * (0.045 - run * 0.015);
    out.pelvisSwayX = c * (0.035 - run * 0.02);
    out.spineRoll = -c * 0.03 + turnLean * 0.9;
    // Forward lean grows with speed and acceleration; braking leans back.
    out.spinePitch = 0.04 + run * 0.12 + accelLean;
    // Head stays level: counter the torso pitch & bob.
    out.neckPitch = -(out.spinePitch * 0.75);
    out.headYawOffset = -out.spineYaw * 0.6;
    // Heel-toe roll per foot (right leg is opposite phase).
    const ankleI = 0.75 + run * 0.35;
    out.leftAnkleX = ankleForPhase(walkPhase, ankleI);
    out.rightAnkleX = ankleForPhase(walkPhase + Math.PI, ankleI);
    // Run: high knee recovery & extra drive on the SWING leg (left swings when cos < 0).
    if (run > 0.45) {
      out.leftKneeAdd = Math.max(0, -c) * 0.55 * run;
      out.rightKneeAdd = Math.max(0, c) * 0.55 * run;
      out.leftHipAdd = -Math.max(0, -c) * 0.2 * run;
      out.rightHipAdd = -Math.max(0, c) * 0.2 * run;
    }
    // Double-support dip at each heel strike (two dips per cycle), flight lift when running.
    out.pelvisDrop = -(1 - Math.abs(c)) * (0.018 + run * 0.012);
    // Arms relax outward a touch when running so they clear the torso.
    out.leftArmZ = 0.06 + run * 0.1;
    out.rightArmZ = -(0.06 + run * 0.1);
    out.breath = 1 + Math.sin(elapsed * (2.4 + run * 2.2)) * (0.02 + run * 0.02);
    return out;
  }

  if (mode === 'idle') {
    const t = input.idleTime;
    // Slow weight shift between legs (contrapposto) every ~6 s.
    const shift = Math.sin(elapsed * 0.52) * smooth01(t / 1.2);
    out.pelvisSwayX = shift * 0.04;
    out.pelvisRoll = -shift * 0.05;
    out.spineRoll = shift * 0.035;
    out.leftKneeAdd = Math.max(0, -shift) * 0.16;
    out.rightKneeAdd = Math.max(0, shift) * 0.16;
    out.leftHipZ = -Math.max(0, -shift) * 0.03;
    out.rightHipZ = Math.max(0, shift) * 0.03;
    out.leftArmZ = 0.05 + Math.sin(elapsed * 0.9) * 0.012;
    out.rightArmZ = -0.05 - Math.sin(elapsed * 0.9 + 1) * 0.012;
    // Settling after a stop: brief backward counter-lean that decays.
    const settle = Math.max(0, 1 - t / 0.45);
    out.spinePitch = -0.06 * settle * Math.cos(t * 14);
    // Glance around every ~9 s after standing for a while.
    const glanceCycle = (t % 9) / 9;
    if (t > 3) {
      const g = Math.sin(glanceCycle * Math.PI * 2);
      out.headYawOffset = smooth01((Math.abs(g) - 0.55) / 0.3) * Math.sign(g) * 0.42;
    }
    // Wing stretch gesture every ~14 s.
    const stretchCycle = (t % 14) / 14;
    if (t > 5 && stretchCycle > 0.82) {
      const k = Math.sin(((stretchCycle - 0.82) / 0.18) * Math.PI);
      out.wingStretch = k * 0.55;
      out.spinePitch -= k * 0.05;
      out.neckPitch -= k * 0.08;
    }
    out.breath = 1 + Math.sin(elapsed * 1.65) * 0.024;
    return out;
  }

  if (mode === 'jump') {
    const up = input.verticalVel;
    // Ascending: tuck legs; descending: reach down to prepare for landing.
    const tuck = smooth01(up / 6);
    const reach = smooth01(-up / 8);
    out.leftKneeAdd = tuck * 0.5 - reach * 0.25;
    out.rightKneeAdd = tuck * 0.65 - reach * 0.2;
    out.leftHipAdd = -tuck * 0.35 + reach * 0.15;
    out.rightHipAdd = -tuck * 0.2 + reach * 0.1;
    out.leftArmZ = 0.2 + reach * 0.35;
    out.rightArmZ = -(0.2 + reach * 0.35);
    out.spinePitch = 0.05 - reach * 0.08;
    out.leftAnkleX = reach * 0.35;
    out.rightAnkleX = reach * 0.35;
    out.spineRoll = turnLean;
    return out;
  }

  if (mode === 'land') {
    const k = Math.max(0.25, Math.min(1, input.landImpact));
    out.leftKneeAdd = 0.35 * k;
    out.rightKneeAdd = 0.35 * k;
    out.leftHipAdd = -0.25 * k;
    out.rightHipAdd = -0.25 * k;
    out.pelvisDrop = -0.12 * k;
    out.spinePitch = 0.12 * k;
    out.neckPitch = -0.1 * k;
    out.leftArmZ = 0.25 * k;
    out.rightArmZ = -0.25 * k;
    out.leftAnkleX = -0.3 * k;
    out.rightAnkleX = -0.3 * k;
    out.wingStretch = 0.25 * k;
    return out;
  }

  if (mode === 'fly') {
    out.spineRoll = turnLean * 1.6;
    out.spinePitch = accelLean * 0.5;
    out.neckPitch = -0.12;
    out.leftAnkleX = 0.55;
    out.rightAnkleX = 0.45;
    out.leftArmZ = 0.18;
    out.rightArmZ = -0.18;
    out.breath = 1 + Math.sin(elapsed * 3.2) * 0.03;
    return out;
  }

  if (mode === 'slide') {
    out.spineRoll = turnLean;
    out.leftArmZ = 0.45;
    out.rightArmZ = -0.2;
    out.rightAnkleX = 0.4;
    return out;
  }

  // climb
  out.neckPitch = -0.25;
  return out;
}
