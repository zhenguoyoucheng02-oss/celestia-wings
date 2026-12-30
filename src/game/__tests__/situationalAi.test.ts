import { describe, expect, it } from 'vitest';
import {
  createEnemyAiBrain,
  evaluateNpcAi,
  stepEnemyAi,
  triggerEnemyStagger,
} from '../situationalAi';

describe('situationalAi', () => {
  it('transitions NPC between greet_player, sky_watch, and combat_ward', () => {
    const base = {
      anchorX: 0,
      anchorZ: 0,
      npcX: 0,
      npcY: 0,
      npcZ: 0,
      npcYaw: 0,
      playerX: 0,
      playerY: 0,
      playerZ: 4,
      nearestEnemyDist: 30,
      nearestEnemyX: 30,
      nearestEnemyZ: 0,
      elapsed: 1.0,
      phase: 0,
      dt: 0.016,
    };

    const greet = evaluateNpcAi(base);
    expect(greet.state).toBe('greet_player');
    expect(greet.expression).toBe('joyful');
    expect(greet.rightShoulderX).toBeLessThan(-1.5);

    const sky = evaluateNpcAi({ ...base, playerY: 6.5, playerZ: 8 });
    expect(sky.state).toBe('sky_watch');
    expect(sky.headPitch).toBeLessThan(-0.3);

    const ward = evaluateNpcAi({ ...base, nearestEnemyDist: 8, nearestEnemyX: 8 });
    expect(ward.state).toBe('combat_ward');
    expect(ward.expression).toBe('focused');
  });

  it('cycles enemy through patrol → alert → strafe → windup → lunge and respects steam stealth', () => {
    const brain = createEnemyAiBrain(0);

    // Steam halves aggro (16 -> 8), so dist=12 stays patrolling
    const hidden = stepEnemyAi(brain, {
      posX: 0,
      posZ: 0,
      spawnX: 0,
      spawnZ: 0,
      patrolRadius: 4,
      patrolPhase: 0,
      playerX: 12,
      playerZ: 0,
      baseSpeed: 5,
      baseAggroRange: 16,
      playerInSteam: true,
      dt: 0.05,
    });
    expect(brain.state).toBe('patrol');
    expect(hidden.showAlertMark).toBe(false);

    // Once steam clears, enemy alerts (!)
    const alerted = stepEnemyAi(brain, {
      posX: 0,
      posZ: 0,
      spawnX: 0,
      spawnZ: 0,
      patrolRadius: 4,
      patrolPhase: 0,
      playerX: 5,
      playerZ: 0,
      baseSpeed: 5,
      baseAggroRange: 16,
      playerInSteam: false,
      dt: 0.05,
    });
    expect(brain.state).toBe('alert');
    expect(alerted.showAlertMark).toBe(true);

    // Advance alert -> strafe -> windup -> lunge
    stepEnemyAi(brain, {
      posX: 0,
      posZ: 0,
      spawnX: 0,
      spawnZ: 0,
      patrolRadius: 4,
      patrolPhase: 0,
      playerX: 4.5,
      playerZ: 0,
      baseSpeed: 5,
      baseAggroRange: 16,
      playerInSteam: false,
      dt: 0.5,
    });
    expect(brain.state).toBe('strafe');

    stepEnemyAi(brain, {
      posX: 0,
      posZ: 0,
      spawnX: 0,
      spawnZ: 0,
      patrolRadius: 4,
      patrolPhase: 0,
      playerX: 4.5,
      playerZ: 0,
      baseSpeed: 5,
      baseAggroRange: 16,
      playerInSteam: false,
      dt: 1.7,
    });
    expect(brain.state).toBe('windup');

    // Hit interrupts windup cleanly into stagger with burn DoT
    triggerEnemyStagger(brain, 'fire');
    expect(brain.state).toBe('stagger');
    expect(brain.burnTimer).toBeGreaterThan(0);

    const rec = stepEnemyAi(brain, {
      posX: 0,
      posZ: 0,
      spawnX: 0,
      spawnZ: 0,
      patrolRadius: 4,
      patrolPhase: 0,
      playerX: 4.5,
      playerZ: 0,
      baseSpeed: 5,
      baseAggroRange: 16,
      playerInSteam: false,
      dt: 0.1,
    });
    expect(rec.burnTickDamage).toBeGreaterThan(0);
    expect(rec.bodyPitch).toBeLessThan(-0.2);
  });
});
