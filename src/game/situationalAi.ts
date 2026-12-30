export type NpcAiState =
  | 'stroll'
  | 'idle_ponder'
  | 'greet_player'
  | 'sky_watch'
  | 'combat_ward';

export interface NpcAiInput {
  anchorX: number;
  anchorZ: number;
  npcX: number;
  npcY: number;
  npcZ: number;
  npcYaw: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  nearestEnemyDist: number;
  nearestEnemyX: number;
  nearestEnemyZ: number;
  elapsed: number;
  phase: number;
  dt: number;
}

export interface NpcAiDecision {
  state: NpcAiState;
  moveX: number;
  moveZ: number;
  targetYaw: number;
  headPitch: number;
  expression: 'serene' | 'focused' | 'joyful';
  walkSpeed: number;
  rightShoulderX: number;
  rightElbowX: number;
  leftShoulderX: number;
  wingFlare: number;
}

/**
 * Pure situational AI evaluator for living celestial NPCs:
 * - combat_ward when an enemy threatens within 14m
 * - sky_watch when the player soars overhead (>3.2m higher, <16m horiz)
 * - greet_player with right-arm wave & joyful smile within 7.5m
 * - stroll / idle_ponder around their sanctuary anchor otherwise
 */
export function evaluateNpcAi(inp: NpcAiInput): NpcAiDecision {
  const dxP = inp.playerX - inp.npcX;
  const dzP = inp.playerZ - inp.npcZ;
  const distP = Math.hypot(dxP, dzP);
  const heightDiffP = inp.playerY - inp.npcY;

  if (inp.nearestEnemyDist < 14.0) {
    return {
      state: 'combat_ward',
      moveX: 0,
      moveZ: 0,
      targetYaw: Math.atan2(inp.nearestEnemyX - inp.npcX, inp.nearestEnemyZ - inp.npcZ),
      headPitch: 0,
      expression: 'focused',
      walkSpeed: 0,
      rightShoulderX: -1.1,
      rightElbowX: -0.55,
      leftShoulderX: -0.45,
      wingFlare: 0.16,
    };
  }

  if (heightDiffP > 3.2 && distP < 16.0) {
    return {
      state: 'sky_watch',
      moveX: 0,
      moveZ: 0,
      targetYaw: Math.atan2(dxP, dzP),
      headPitch: -0.42,
      expression: 'joyful',
      walkSpeed: 0,
      rightShoulderX: -0.35,
      rightElbowX: -0.8,
      leftShoulderX: -0.1,
      wingFlare: 0.34,
    };
  }

  if (distP < 7.5) {
    const wave = Math.sin(inp.elapsed * 6.5 + inp.phase) * 0.34;
    return {
      state: 'greet_player',
      moveX: 0,
      moveZ: 0,
      targetYaw: Math.atan2(dxP, dzP),
      headPitch: 0.04,
      expression: 'joyful',
      walkSpeed: 0,
      rightShoulderX: -1.85,
      rightElbowX: -0.65 + wave,
      leftShoulderX: 0,
      wingFlare: 0.3,
    };
  }

  // Alternate calmly between strolling a 2.8m sanctuary loop and pausing to gaze at the cloudsea
  const cycle = (inp.elapsed * 0.22 + inp.phase) % 1.0;
  if (cycle < 0.45) {
    const ang = inp.elapsed * 0.38 + inp.phase;
    const goalX = inp.anchorX + Math.cos(ang) * 2.8;
    const goalZ = inp.anchorZ + Math.sin(ang) * 2.8;
    const gx = goalX - inp.npcX;
    const gz = goalZ - inp.npcZ;
    const gLen = Math.hypot(gx, gz);
    if (gLen > 0.25) {
      return {
        state: 'stroll',
        moveX: (gx / gLen) * 1.45 * inp.dt,
        moveZ: (gz / gLen) * 1.45 * inp.dt,
        targetYaw: Math.atan2(gx, gz),
        headPitch: Math.sin(inp.elapsed * 1.1 + inp.phase) * 0.05,
        expression: 'serene',
        walkSpeed: 1.45,
        rightShoulderX: 0,
        rightElbowX: -0.25,
        leftShoulderX: 0,
        wingFlare: 0.36,
      };
    }
  }

  return {
    state: 'idle_ponder',
    moveX: 0,
    moveZ: 0,
    targetYaw: inp.npcYaw,
    headPitch: Math.sin(inp.elapsed * 0.7 + inp.phase) * 0.08,
    expression: 'serene',
    walkSpeed: 0,
    rightShoulderX: 0,
    rightElbowX: -0.22,
    leftShoulderX: 0,
    wingFlare: 0.35,
  };
}

export type EnemyAiState =
  | 'patrol'
  | 'alert'
  | 'pursue'
  | 'strafe'
  | 'windup'
  | 'lunge'
  | 'recover'
  | 'stagger';

export interface EnemyAiBrain {
  state: EnemyAiState;
  stateTimer: number;
  strafeDir: 1 | -1;
  burnTimer: number;
  chillTimer: number;
  dazzleTimer: number;
}

export function createEnemyAiBrain(seedIndex: number): EnemyAiBrain {
  return {
    state: 'patrol',
    stateTimer: 0,
    strafeDir: seedIndex % 2 === 0 ? 1 : -1,
    burnTimer: 0,
    chillTimer: 0,
    dazzleTimer: 0,
  };
}

export function triggerEnemyStagger(
  brain: EnemyAiBrain,
  element: 'fire' | 'water' | 'light' | 'wind' | 'physical' = 'physical',
): void {
  brain.state = 'stagger';
  brain.stateTimer = 0.55;
  if (element === 'fire') brain.burnTimer = Math.max(brain.burnTimer, 4.0);
  if (element === 'water') brain.chillTimer = Math.max(brain.chillTimer, 5.0);
  if (element === 'light') brain.dazzleTimer = Math.max(brain.dazzleTimer, 2.2);
}

export interface EnemyAiStepResult {
  moveX: number;
  moveZ: number;
  targetYaw: number;
  dealMeleeStrike: boolean;
  showAlertMark: boolean;
  windupGlow: number;
  rightShoulderX: number;
  rightElbowX: number;
  bodyPitch: number;
  burnTickDamage: number;
}

/**
 * Tactical Zelda-style enemy state machine:
 * patrol → alert (!) → pursue / strafe → windup (telegraph) → lunge (strike) → recover → strafe.
 * Taking damage calls triggerEnemyStagger(), interrupting windup cleanly!
 */
export function stepEnemyAi(
  brain: EnemyAiBrain,
  params: {
    posX: number;
    posZ: number;
    spawnX: number;
    spawnZ: number;
    patrolRadius: number;
    patrolPhase: number;
    playerX: number;
    playerZ: number;
    baseSpeed: number;
    baseAggroRange: number;
    playerInSteam: boolean;
    dt: number;
  },
): EnemyAiStepResult {
  const { dt } = params;
  const effAggro = params.playerInSteam ? params.baseAggroRange * 0.5 : params.baseAggroRange;

  let burnTickDamage = 0;
  if (brain.burnTimer > 0) {
    brain.burnTimer = Math.max(0, brain.burnTimer - dt);
    burnTickDamage = 6.0 * dt;
  }
  if (brain.chillTimer > 0) brain.chillTimer = Math.max(0, brain.chillTimer - dt);
  if (brain.dazzleTimer > 0) brain.dazzleTimer = Math.max(0, brain.dazzleTimer - dt);

  const speedScale = brain.chillTimer > 0 ? 0.55 : brain.dazzleTimer > 0 ? 0.35 : 1.0;
  const speed = params.baseSpeed * speedScale;

  const dx = params.playerX - params.posX;
  const dz = params.playerZ - params.posZ;
  const dist = Math.hypot(dx, dz);
  const toPlayerYaw = Math.atan2(dx, dz);
  const nx = dist > 0.001 ? dx / dist : 0;
  const nz = dist > 0.001 ? dz / dist : 1;

  brain.stateTimer = Math.max(0, brain.stateTimer - dt);

  if (brain.state === 'stagger') {
    if (brain.stateTimer <= 0) {
      brain.state = dist < effAggro ? 'strafe' : 'patrol';
      brain.stateTimer = 1.2;
    }
    return {
      moveX: -nx * 3.8 * dt,
      moveZ: -nz * 3.8 * dt,
      targetYaw: toPlayerYaw,
      dealMeleeStrike: false,
      showAlertMark: false,
      windupGlow: 0,
      rightShoulderX: 0.35,
      rightElbowX: -0.25,
      bodyPitch: -0.34,
      burnTickDamage,
    };
  }

  if (brain.state === 'patrol') {
    if (dist < effAggro && brain.dazzleTimer <= 0) {
      brain.state = 'alert';
      brain.stateTimer = 0.45;
      return {
        moveX: 0,
        moveZ: 0,
        targetYaw: toPlayerYaw,
        dealMeleeStrike: false,
        showAlertMark: true,
        windupGlow: 0.25,
        rightShoulderX: -1.1,
        rightElbowX: -0.5,
        bodyPitch: -0.1,
        burnTickDamage,
      };
    }
    const tx = params.spawnX + Math.cos(params.patrolPhase * 0.7) * params.patrolRadius;
    const tz = params.spawnZ + Math.sin(params.patrolPhase * 0.7) * params.patrolRadius;
    const px = tx - params.posX;
    const pz = tz - params.posZ;
    return {
      moveX: px * dt * 1.1 * speedScale,
      moveZ: pz * dt * 1.1 * speedScale,
      targetYaw: Math.atan2(px, pz),
      dealMeleeStrike: false,
      showAlertMark: false,
      windupGlow: 0,
      rightShoulderX: 0,
      rightElbowX: -0.35,
      bodyPitch: 0,
      burnTickDamage,
    };
  }

  if (dist > effAggro * 1.45) {
    brain.state = 'patrol';
    brain.stateTimer = 0;
  }

  if (brain.state === 'alert') {
    if (brain.stateTimer <= 0) {
      brain.state = dist > 5.8 ? 'pursue' : 'strafe';
      brain.stateTimer = 1.6;
    }
    return {
      moveX: 0,
      moveZ: 0,
      targetYaw: toPlayerYaw,
      dealMeleeStrike: false,
      showAlertMark: true,
      windupGlow: 0.35,
      rightShoulderX: -1.15,
      rightElbowX: -0.6,
      bodyPitch: 0.08,
      burnTickDamage,
    };
  }

  if (brain.state === 'pursue') {
    if (dist <= 5.4) {
      brain.state = 'strafe';
      brain.stateTimer = 1.3;
    }
    return {
      moveX: nx * speed * dt,
      moveZ: nz * speed * dt,
      targetYaw: toPlayerYaw,
      dealMeleeStrike: false,
      showAlertMark: false,
      windupGlow: 0,
      rightShoulderX: -0.45,
      rightElbowX: -0.65,
      bodyPitch: 0.14,
      burnTickDamage,
    };
  }

  if (brain.state === 'strafe') {
    if (dist > 7.5) {
      brain.state = 'pursue';
    } else if (brain.stateTimer <= 0 && dist <= 5.6 && brain.dazzleTimer <= 0) {
      brain.state = 'windup';
      brain.stateTimer = 0.58;
    }
    const sx = -nz * brain.strafeDir;
    const sz = nx * brain.strafeDir;
    return {
      moveX: (sx * speed * 0.68 + (dist > 4.2 ? nx * 1.2 : -nx * 0.8)) * dt,
      moveZ: (sz * speed * 0.68 + (dist > 4.2 ? nz * 1.2 : -nz * 0.8)) * dt,
      targetYaw: toPlayerYaw,
      dealMeleeStrike: false,
      showAlertMark: false,
      windupGlow: 0.15,
      rightShoulderX: -0.82,
      rightElbowX: -0.58,
      bodyPitch: 0.08,
      burnTickDamage,
    };
  }

  if (brain.state === 'windup') {
    if (brain.stateTimer <= 0) {
      brain.state = 'lunge';
      brain.stateTimer = 0.26;
    }
    return {
      moveX: -nx * 0.6 * dt,
      moveZ: -nz * 0.6 * dt,
      targetYaw: toPlayerYaw,
      dealMeleeStrike: false,
      showAlertMark: false,
      windupGlow: 1.0,
      rightShoulderX: -2.35,
      rightElbowX: -0.55,
      bodyPitch: -0.14,
      burnTickDamage,
    };
  }

  if (brain.state === 'lunge') {
    const justFinished = brain.stateTimer <= 0;
    if (justFinished) {
      brain.state = 'recover';
      brain.stateTimer = 0.52;
      brain.strafeDir = brain.strafeDir === 1 ? -1 : 1;
    }
    return {
      moveX: nx * 10.5 * speedScale * dt,
      moveZ: nz * 10.5 * speedScale * dt,
      targetYaw: toPlayerYaw,
      dealMeleeStrike: justFinished && dist < 3.8,
      showAlertMark: false,
      windupGlow: 0.85,
      rightShoulderX: 0.72,
      rightElbowX: -0.18,
      bodyPitch: 0.28,
      burnTickDamage,
    };
  }

  // recover
  if (brain.stateTimer <= 0) {
    brain.state = 'strafe';
    brain.stateTimer = 1.4;
  }
  return {
    moveX: 0,
    moveZ: 0,
    targetYaw: toPlayerYaw,
    dealMeleeStrike: false,
    showAlertMark: false,
    windupGlow: 0,
    rightShoulderX: 0.25,
    rightElbowX: -0.45,
    bodyPitch: 0.08,
    burnTickDamage,
  };
}
