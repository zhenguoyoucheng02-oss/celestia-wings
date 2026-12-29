'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ANGEL_NPCS,
  ENEMY_TEMPLATES,
  WORLD_BRIDGES,
  WORLD_ISLANDS,
  type AngelNpcDef,
  type EnemyTemplate,
} from '@/game/worldData';
import {
  buildBridgeMesh,
  buildIslandMesh,
  createAngelModel,
  createDoveFlock,
  createPegasusModel,
  createRainbowArc,
  createSkyBalloon,
  createSkyDome,
  createSkyRingMesh,
  createSkyShrineMesh,
  getSurfaceHeightAt,
  type AngelRig,
} from '@/game/worldGeometry';
import {
  SKY_MOODS,
  SKY_RINGS,
  SKY_SHRINES,
  getBossPhase,
  triggerSkyRing,
  type FastTravelTarget,
  type SkyMoodId,
  type SkyShrineDef,
} from '@/game/worldSystems';
import { pollGamepad, type ControlScheme } from '@/game/inputMap';
import type { CastEffectDescriptor, WingStyle } from '@/game/progression';
import { celestialAudio } from '@/game/soundFx';
import { CelestialHdriManager, getHdriMoodConfig } from '@/game/visualPipeline';

export interface TouchInputRef {
  moveX: number;
  moveY: number;
  lookDeltaX: number;
  lookDeltaY: number;
  jumpHeld: boolean;
  dashQueued: boolean;
  interactQueued: boolean;
  abilityQueued: [boolean, boolean, boolean];
}

export interface WorldTelemetry {
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  isFlying: boolean;
  currentIslandName: string;
  nearbyNpc: AngelNpcDef | null;
  nearbyShrine: SkyShrineDef | null;
  targetEnemy: {
    id: string;
    name: string;
    title: string;
    hp: number;
    maxHp: number;
    isBoss: boolean;
    bossPhaseLabel?: string;
  } | null;
  activeBuffLabel: string | null;
  enemiesAlive: Array<{ id: string; x: number; z: number; isBoss: boolean }>;
  controlScheme: ControlScheme;
  gamepadName: string | null;
  fps: number;
}

export interface PendingCastCommand {
  nonce: number;
  effect: CastEffectDescriptor;
}

export interface PendingWarpCommand {
  nonce: number;
  target: FastTravelTarget;
}

export interface CombatHitEvent {
  nonce: number;
  amount: number;
  targetName: string;
  isBoss: boolean;
}

interface Props {
  mode: 'showcase' | 'play';
  wingStyle: WingStyle;
  skyMood: SkyMoodId;
  storyChapter: number;
  harmonizedShrines: readonly string[];
  paused: boolean;
  touchInputRef: React.MutableRefObject<TouchInputRef>;
  pendingCast: PendingCastCommand | null;
  pendingWarp: PendingWarpCommand | null;
  onRequestCastSlot: (slotIndex: number) => void;
  onInteractNpc: (npc: AngelNpcDef) => void;
  onInteractShrine: (shrine: SkyShrineDef) => void;
  onSkyRingBoost: (etherGain: number) => void;
  onEnemyDefeated: (enemy: EnemyTemplate) => void;
  onCombatHit: (event: CombatHitEvent) => void;
  onPlayerDamaged: (amount: number) => void;
  onToggleGrimoire: () => void;
  onToggleSkyMap: () => void;
  onTelemetry: (telemetry: WorldTelemetry) => void;
}

interface RuntimeEnemy {
  template: EnemyTemplate;
  rig: AngelRig;
  hp: number;
  alive: boolean;
  respawnTimer: number;
  attackCooldown: number;
  telegraphCooldown: number;
  hitFlash: number;
  patrolPhase: number;
}

interface ActiveVfx {
  mesh: THREE.Object3D;
  life: number;
  maxLife: number;
  update: (dt: number, progress: number) => void;
}

export default function CelestiaWorldCanvas({
  mode,
  wingStyle,
  skyMood,
  storyChapter,
  harmonizedShrines,
  paused,
  touchInputRef,
  pendingCast,
  pendingWarp,
  onRequestCastSlot,
  onInteractNpc,
  onInteractShrine,
  onSkyRingBoost,
  onEnemyDefeated,
  onCombatHit,
  onPlayerDamaged,
  onToggleGrimoire,
  onToggleSkyMap,
  onTelemetry,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const modeRef = useRef(mode);
  const skyMoodRef = useRef<SkyMoodId>(skyMood);
  const storyChapterRef = useRef(storyChapter);
  const harmonizedShrinesRef = useRef<readonly string[]>(harmonizedShrines);
  const pausedRef = useRef(paused);
  const castCallbackRef = useRef(onRequestCastSlot);
  const interactNpcCallbackRef = useRef(onInteractNpc);
  const interactShrineCallbackRef = useRef(onInteractShrine);
  const skyRingCallbackRef = useRef(onSkyRingBoost);
  const enemyDefeatCallbackRef = useRef(onEnemyDefeated);
  const combatHitCallbackRef = useRef(onCombatHit);
  const playerDamageCallbackRef = useRef(onPlayerDamaged);
  const grimoireCallbackRef = useRef(onToggleGrimoire);
  const skyMapCallbackRef = useRef(onToggleSkyMap);
  const telemetryCallbackRef = useRef(onTelemetry);
  const pendingCastRef = useRef<PendingCastCommand | null>(null);
  const consumedCastNonceRef = useRef<number>(-1);
  const pendingWarpRef = useRef<PendingWarpCommand | null>(null);
  const consumedWarpNonceRef = useRef<number>(-1);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    skyMoodRef.current = skyMood;
  }, [skyMood]);
  useEffect(() => {
    storyChapterRef.current = storyChapter;
  }, [storyChapter]);
  useEffect(() => {
    harmonizedShrinesRef.current = harmonizedShrines;
  }, [harmonizedShrines]);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  useEffect(() => {
    castCallbackRef.current = onRequestCastSlot;
    interactNpcCallbackRef.current = onInteractNpc;
    interactShrineCallbackRef.current = onInteractShrine;
    skyRingCallbackRef.current = onSkyRingBoost;
    enemyDefeatCallbackRef.current = onEnemyDefeated;
    combatHitCallbackRef.current = onCombatHit;
    playerDamageCallbackRef.current = onPlayerDamaged;
    grimoireCallbackRef.current = onToggleGrimoire;
    skyMapCallbackRef.current = onToggleSkyMap;
    telemetryCallbackRef.current = onTelemetry;
  }, [
    onRequestCastSlot,
    onInteractNpc,
    onInteractShrine,
    onSkyRingBoost,
    onEnemyDefeated,
    onCombatHit,
    onPlayerDamaged,
    onToggleGrimoire,
    onToggleSkyMap,
    onTelemetry,
  ]);
  useEffect(() => {
    pendingCastRef.current = pendingCast;
  }, [pendingCast]);
  useEffect(() => {
    pendingWarpRef.current = pendingWarp;
  }, [pendingWarp]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    const qualityEnv = process.env.NEXT_PUBLIC_DEFAULT_GRAPHICS || 'auto';
    const maxPixelRatio = qualityEnv === 'low' ? 1 : qualityEnv === 'medium' ? 1.5 : 2;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2('#cfe8ff', 0.0033);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(
      60,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.2,
      600,
    );

    // Radiant celestial lighting + Step 1: Procedural Celestial HDRI (PMREM IBL)
    const hdriManager = new CelestialHdriManager(renderer);
    let appliedHdriMood: SkyMoodId = skyMoodRef.current;
    const initialHdriCfg = getHdriMoodConfig(appliedHdriMood);
    scene.environment = hdriManager.getEnvironmentTexture(appliedHdriMood);
    scene.environmentIntensity = initialHdriCfg.environmentIntensity;

    const hemiLight = new THREE.HemisphereLight(
      '#ffffff',
      '#94c5f8',
      initialHdriCfg.hemisphereFillIntensity,
    );
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#fff6db', 2.0);
    sunLight.position.set(85, 110, -60);
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight('#93c5fd', 0.45);
    rimLight.position.set(-70, 40, 80);
    scene.add(rimLight);

    // Sky Dome + Glowing Sun
    const skyDome = createSkyDome();
    const skyMat = skyDome.material as THREE.ShaderMaterial;
    scene.add(skyDome);

    const sunOrb = new THREE.Mesh(
      new THREE.SphereGeometry(14, 24, 20),
      new THREE.MeshBasicMaterial({ color: '#fff9db' }),
    );
    sunOrb.position.set(150, 110, -160);
    scene.add(sunOrb);

    const sunHalo = new THREE.Mesh(
      new THREE.RingGeometry(15, 29, 32),
      new THREE.MeshBasicMaterial({
        color: '#fde68a',
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      }),
    );
    sunHalo.position.copy(sunOrb.position);
    sunHalo.lookAt(0, 0, 0);
    scene.add(sunHalo);

    // Sunlit Cloud Sea underneath the floating islands
    const cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#e0f2fe',
      emissiveIntensity: 0.35,
      roughness: 0.92,
      transparent: true,
      opacity: 0.88,
    });
    const cloudPuffs: Array<{ mesh: THREE.Mesh; speed: number; baseX: number }> = [];
    for (let i = 0; i < 65; i++) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(7 + (i % 5) * 3.4, 10, 8),
        cloudMat,
      );
      const angle = (i / 65) * Math.PI * 2 + (i % 7) * 0.4;
      const dist = 16 + ((i * 29) % 150);
      const cx = Math.cos(angle) * dist;
      const cz = Math.sin(angle) * dist;
      const cy = -24 + (i % 4) * 3.2;
      puff.position.set(cx, cy, cz);
      puff.scale.set(2.2, 0.52, 1.8);
      cloudGroup.add(puff);
      cloudPuffs.push({ mesh: puff, speed: 0.4 + (i % 4) * 0.18, baseX: cx });
    }
    scene.add(cloudGroup);

    // Build all 9 floating islands + stone arch bridges + rainbow + balloons + Pegasus + doves
    let grandHaloRing: THREE.Object3D | undefined;
    const allWaterfalls: THREE.Mesh[] = [];
    const allCrystals: THREE.Mesh[] = [];

    for (const island of WORLD_ISLANDS) {
      const built = buildIslandMesh(island);
      scene.add(built.group);
      if (built.animatedParts.haloRing) grandHaloRing = built.animatedParts.haloRing;
      allWaterfalls.push(...built.animatedParts.waterfalls);
      allCrystals.push(...built.animatedParts.crystals);
    }

    for (const bridge of WORLD_BRIDGES) {
      scene.add(buildBridgeMesh(bridge));
    }

    scene.add(createRainbowArc());

    const balloons = [
      { mesh: createSkyBalloon('#60a5fa'), x: 54, y: 26, z: -38, phase: 0 },
      { mesh: createSkyBalloon('#f472b6'), x: 78, y: 22, z: -6, phase: 2.1 },
      { mesh: createSkyBalloon('#fbbf24'), x: -34, y: 24, z: -36, phase: 4.2 },
    ];
    for (const b of balloons) {
      b.mesh.position.set(b.x, b.y, b.z);
      scene.add(b.mesh);
    }

    const pegasus = createPegasusModel();
    scene.add(pegasus.root);

    // Flocks of white doves circling the celestial citadel (photo-1)
    const doves = createDoveFlock(14);
    for (const d of doves) {
      scene.add(d.group);
    }

    // 8 Golden Aerial Sky-Rings connecting islands
    const skyRingEntries = SKY_RINGS.map((def) => {
      const mesh = createSkyRingMesh();
      mesh.position.set(def.x, def.y, def.z);
      mesh.rotation.y = def.yaw;
      scene.add(mesh);
      return { def, mesh };
    });
    let ringCooldownMap: Readonly<Record<string, number>> = {};

    // 3 Sacred Sky-Shrines
    const shrineEntries = SKY_SHRINES.map((def) => {
      const built = createSkyShrineMesh(def.accentColor);
      built.group.position.set(def.x, def.y, def.z);
      scene.add(built.group);
      return { def, ...built };
    });

    // Ambient luminous light petals
    const moteCount = 180;
    const motePositions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePositions[i * 3] = (Math.random() - 0.5) * 190;
      motePositions[i * 3 + 1] = Math.random() * 48 - 4;
      motePositions[i * 3 + 2] = (Math.random() - 0.5) * 190;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        color: '#fffbeb',
        size: 0.72,
        transparent: true,
        opacity: 0.82,
      }),
    );
    scene.add(motes);

    // Target lock-on indicator ring beneath active enemy
    const targetRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.75, 0.08, 8, 28),
      new THREE.MeshBasicMaterial({ color: '#fbbf24', transparent: true, opacity: 0.85 }),
    );
    targetRing.rotation.x = Math.PI / 2;
    targetRing.visible = false;
    scene.add(targetRing);

    // Playable Angel protagonist
    const playerRig = createAngelModel({ wingStyle, scale: 1.0 });
    const playerPos = new THREE.Vector3(0, 0.2, 22);
    const playerVel = new THREE.Vector3(0, 0, 0);
    let playerYaw = Math.PI;
    let isGrounded = true;
    let isFlying = false;
    playerRig.root.position.copy(playerPos);
    scene.add(playerRig.root);

    // Friendly Angel NPCs with Quest Beacons
    const npcEntries = ANGEL_NPCS.map((def) => {
      const rig = createAngelModel({
        wingColor: def.wingColor,
        haloColor: def.haloColor,
        robeColor: def.robeColor,
        scale: 1.08,
      });
      rig.root.position.set(def.position.x, def.position.y, def.position.z);
      scene.add(rig.root);

      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.75, 22, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: '#fde047',
          transparent: true,
          opacity: 0.32,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      beacon.position.set(def.position.x, def.position.y + 11, def.position.z);
      scene.add(beacon);

      return { def, rig, beacon };
    });

    // Enemy Fallen Angels & Multi-Phase Boss
    const runtimeEnemies: RuntimeEnemy[] = ENEMY_TEMPLATES.map((template, idx) => {
      const rig = createAngelModel({
        wingColor: template.isBoss ? '#3b0764' : '#312e81',
        haloColor: template.accentColor,
        robeColor: template.isBoss ? '#181024' : '#262040',
        scale: template.isBoss ? 1.65 : 1.05,
        isEnemy: true,
        isBoss: template.isBoss,
      });
      rig.root.position.set(template.spawn.x, template.spawn.y, template.spawn.z);
      scene.add(rig.root);
      return {
        template,
        rig,
        hp: template.maxHp,
        alive: true,
        respawnTimer: 0,
        attackCooldown: 1.2,
        telegraphCooldown: 3.5,
        hitFlash: 0,
        patrolPhase: idx * 1.4,
      };
    });

    // Active combat buffs & 3D VFX pool
    let shieldTimer = 0;
    let damageBuffTimer = 0;
    let speedBuffTimer = 0;
    let timeSlowTimer = 0;
    let summonTimer = 0;
    let summonShootTimer = 0;
    let hitNonce = 0;

    const summonOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 14, 12),
      new THREE.MeshBasicMaterial({ color: '#fde68a' }),
    );
    summonOrb.visible = false;
    scene.add(summonOrb);

    const activeVfx: ActiveVfx[] = [];
    const spawnVfx = (
      mesh: THREE.Object3D,
      maxLife: number,
      update: (dt: number, progress: number) => void,
    ) => {
      scene.add(mesh);
      activeVfx.push({ mesh, life: maxLife, maxLife, update });
    };

    const damageEnemiesInRadius = (
      origin: THREE.Vector3,
      radius: number,
      baseDamage: number,
      knockback = 0,
    ) => {
      const mult = damageBuffTimer > 0 ? 1.42 : 1.0;
      const finalDamage = Math.round(baseDamage * mult);
      let hitAny = false;
      for (const enemy of runtimeEnemies) {
        if (!enemy.alive) continue;
        const dist = enemy.rig.root.position.distanceTo(origin);
        if (dist <= radius) {
          enemy.hp = Math.max(0, enemy.hp - finalDamage);
          enemy.hitFlash = 0.22;
          hitAny = true;
          hitNonce += 1;
          combatHitCallbackRef.current({
            nonce: hitNonce,
            amount: finalDamage,
            targetName: enemy.template.name,
            isBoss: Boolean(enemy.template.isBoss),
          });

          if (knockback > 0) {
            const push = enemy.rig.root.position.clone().sub(origin).setY(0);
            if (push.lengthSq() > 0.01) {
              push.normalize().multiplyScalar(knockback);
              enemy.rig.root.position.add(push);
            }
          }
          if (enemy.hp <= 0) {
            enemy.alive = false;
            enemy.rig.root.visible = false;
            enemy.respawnTimer = enemy.template.isBoss ? 32 : 18;
            celestialAudio.playAwakening();

            const burst = new THREE.Mesh(
              new THREE.SphereGeometry(1.2, 16, 12),
              new THREE.MeshBasicMaterial({
                color: '#fef08a',
                transparent: true,
                opacity: 0.85,
                wireframe: true,
              }),
            );
            burst.position.copy(enemy.rig.root.position).add(new THREE.Vector3(0, 1.5, 0));
            spawnVfx(burst, 0.75, (_dt, p) => {
              burst.scale.setScalar(1 + p * 6.5);
              (burst.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - p);
            });

            enemyDefeatCallbackRef.current(enemy.template);
          }
        }
      }
      if (hitAny) celestialAudio.playHit();
    };

    const executeCastEffect = (effect: CastEffectDescriptor) => {
      celestialAudio.playCast(effect.category);
      const forward = new THREE.Vector3(Math.sin(playerYaw), 0, Math.cos(playerYaw)).normalize();
      const origin = playerPos.clone().add(new THREE.Vector3(0, 1.5, 0));
      const colorHex = effect.color;

      switch (effect.effectType) {
        case 'projectile': {
          const bolt = new THREE.Mesh(
            new THREE.ConeGeometry(0.32, 2.2, 8),
            new THREE.MeshBasicMaterial({ color: colorHex }),
          );
          bolt.position.copy(origin);
          bolt.rotation.x = Math.PI / 2;
          bolt.rotation.z = -playerYaw;
          let hit = false;
          spawnVfx(bolt, 0.9, (dt) => {
            bolt.position.addScaledVector(forward, dt * 42);
            if (!hit) {
              for (const enemy of runtimeEnemies) {
                if (
                  enemy.alive &&
                  enemy.rig.root.position.distanceTo(bolt.position) <
                    (enemy.template.isBoss ? 3.5 : 2.5)
                ) {
                  hit = true;
                  damageEnemiesInRadius(bolt.position, 4.5, effect.power, 1.8);
                  bolt.visible = false;
                  break;
                }
              }
            }
          });
          break;
        }
        case 'beam': {
          const len = Math.min(effect.range, 28);
          const beam = new THREE.Mesh(
            new THREE.CylinderGeometry(0.55, 0.85, len, 12),
            new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85 }),
          );
          beam.position.copy(origin).addScaledVector(forward, len * 0.5);
          beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), forward);
          spawnVfx(beam, 0.45, (_dt, p) => {
            beam.scale.set(1 + p * 0.8, 1, 1 + p * 0.8);
            (beam.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - p);
          });
          for (let step = 3; step <= len; step += 4) {
            const sample = origin.clone().addScaledVector(forward, step);
            damageEnemiesInRadius(sample, 4.5, effect.power * 0.55, 1.5);
          }
          break;
        }
        case 'aoe_pillar': {
          const targetCenter = origin.clone().addScaledVector(forward, 8);
          let bestDist = effect.range;
          for (const enemy of runtimeEnemies) {
            if (!enemy.alive) continue;
            const d = enemy.rig.root.position.distanceTo(playerPos);
            if (d < bestDist) {
              bestDist = d;
              targetCenter.copy(enemy.rig.root.position);
            }
          }
          const pillar = new THREE.Mesh(
            new THREE.CylinderGeometry(2.6, 3.2, 26, 16, 1, true),
            new THREE.MeshBasicMaterial({
              color: colorHex,
              transparent: true,
              opacity: 0.8,
              side: THREE.DoubleSide,
            }),
          );
          pillar.position.set(targetCenter.x, targetCenter.y + 12, targetCenter.z);
          spawnVfx(pillar, 0.85, (_dt, p) => {
            pillar.scale.set(1 + p * 0.7, 1, 1 + p * 0.7);
            (pillar.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - p);
          });
          damageEnemiesInRadius(targetCenter, 7.5, effect.power, 2.2);
          break;
        }
        case 'meteor': {
          const center = origin.clone().addScaledVector(forward, 10);
          for (let i = 0; i < 5; i++) {
            const offset = new THREE.Vector3(
              (Math.random() - 0.5) * 10,
              18 + i * 3,
              (Math.random() - 0.5) * 10,
            );
            const meteor = new THREE.Mesh(
              new THREE.OctahedronGeometry(0.95, 1),
              new THREE.MeshBasicMaterial({ color: colorHex }),
            );
            meteor.position.copy(center).add(offset);
            const impactPos = center.clone().add(new THREE.Vector3(offset.x, 0, offset.z));
            let impacted = false;
            spawnVfx(meteor, 0.75 + i * 0.1, (dt, p) => {
              meteor.position.y -= dt * 32;
              meteor.rotation.x += dt * 6;
              if (p > 0.7 && !impacted) {
                impacted = true;
                damageEnemiesInRadius(impactPos, 6.5, effect.power * 0.34, 1.5);
              }
            });
          }
          break;
        }
        case 'dash': {
          playerVel.addScaledVector(forward, 26);
          speedBuffTimer = Math.max(speedBuffTimer, 5.5);
          const trail = new THREE.Mesh(
            new THREE.TorusGeometry(1.4, 0.12, 8, 24),
            new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85 }),
          );
          trail.position.copy(origin);
          trail.lookAt(origin.clone().add(forward));
          spawnVfx(trail, 0.5, (_dt, p) => {
            trail.scale.setScalar(1 + p * 2.5);
            (trail.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - p);
          });
          damageEnemiesInRadius(playerPos.clone().addScaledVector(forward, 5), 6.5, effect.power, 3);
          break;
        }
        case 'blink': {
          playerPos.addScaledVector(forward, Math.min(effect.range * 0.75, 14));
          const flash = new THREE.Mesh(
            new THREE.SphereGeometry(1.6, 14, 12),
            new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.75 }),
          );
          flash.position.copy(playerPos).add(new THREE.Vector3(0, 1.2, 0));
          spawnVfx(flash, 0.45, (_dt, p) => {
            flash.scale.setScalar(1 + p * 2.2);
            (flash.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - p);
          });
          break;
        }
        case 'updraft': {
          playerVel.y = 18.5;
          isGrounded = false;
          isFlying = true;
          speedBuffTimer = Math.max(speedBuffTimer, 6.0);
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(2.8, 0.18, 8, 28),
            new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.8 }),
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.copy(playerPos);
          spawnVfx(ring, 0.75, (dt, p) => {
            ring.position.y += dt * 11;
            ring.scale.setScalar(1 + p * 1.8);
            (ring.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - p);
          });
          damageEnemiesInRadius(playerPos, 7, effect.power, 4.0);
          break;
        }
        case 'heal': {
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(2.0, 0.15, 8, 28),
            new THREE.MeshBasicMaterial({ color: '#34d399', transparent: true, opacity: 0.9 }),
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.copy(playerPos).add(new THREE.Vector3(0, 0.3, 0));
          spawnVfx(ring, 0.95, (_dt, p) => {
            ring.position.x = playerPos.x;
            ring.position.z = playerPos.z;
            ring.position.y = playerPos.y + p * 3.0;
            (ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - p);
          });
          if (effect.abilityId === 'aeg-immortal-grace') {
            shieldTimer = Math.max(shieldTimer, 8);
          }
          break;
        }
        case 'shield': {
          shieldTimer = Math.max(shieldTimer, 9.0);
          damageEnemiesInRadius(playerPos, 5.5, effect.power * 0.45, 3.0);
          break;
        }
        case 'vortex': {
          const center = origin.clone().addScaledVector(forward, 9);
          const cone = new THREE.Mesh(
            new THREE.ConeGeometry(4.2, 12, 16, 1, true),
            new THREE.MeshBasicMaterial({
              color: colorHex,
              transparent: true,
              opacity: 0.55,
              side: THREE.DoubleSide,
              wireframe: true,
            }),
          );
          cone.rotation.x = Math.PI;
          cone.position.copy(center).add(new THREE.Vector3(0, 4, 0));
          spawnVfx(cone, 1.1, (dt, p) => {
            cone.rotation.y += dt * 9;
            (cone.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - p);
          });
          damageEnemiesInRadius(center, 9.5, effect.power, -2.5);
          break;
        }
        case 'summon': {
          summonTimer = 11.0;
          summonShootTimer = 0.3;
          summonOrb.visible = true;
          break;
        }
        case 'time_slow': {
          timeSlowTimer = 8.0;
          const dome = new THREE.Mesh(
            new THREE.SphereGeometry(3.0, 20, 14),
            new THREE.MeshBasicMaterial({
              color: colorHex,
              transparent: true,
              opacity: 0.35,
              wireframe: true,
            }),
          );
          dome.position.copy(origin);
          spawnVfx(dome, 0.9, (_dt, p) => {
            dome.scale.setScalar(1 + p * 6.5);
            (dome.material as THREE.MeshBasicMaterial).opacity = 0.35 * (1 - p);
          });
          break;
        }
        case 'ultimate_ring': {
          const halo = new THREE.Mesh(
            new THREE.TorusGeometry(4.0, 0.4, 10, 48),
            new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.92 }),
          );
          halo.rotation.x = Math.PI / 2;
          halo.position.copy(playerPos).add(new THREE.Vector3(0, 1.2, 0));
          spawnVfx(halo, 1.15, (dt, p) => {
            halo.rotation.z += dt * 5;
            halo.scale.setScalar(1 + p * 4.8);
            (halo.material as THREE.MeshBasicMaterial).opacity = 0.92 * (1 - p);
          });
          damageEnemiesInRadius(playerPos, Math.min(effect.range, 24), effect.power, 4.5);
          break;
        }
        case 'buff':
        default: {
          damageBuffTimer = Math.max(damageBuffTimer, 9.0);
          if (effect.abilityId === 'srp-six-wings-awakening') {
            speedBuffTimer = Math.max(speedBuffTimer, 9.0);
            shieldTimer = Math.max(shieldTimer, 6.0);
          }
          const aura = new THREE.Mesh(
            new THREE.TorusGeometry(1.8, 0.14, 8, 28),
            new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85 }),
          );
          aura.rotation.x = Math.PI / 2;
          aura.position.copy(playerPos).add(new THREE.Vector3(0, 1.2, 0));
          spawnVfx(aura, 0.8, (dt, p) => {
            aura.rotation.z += dt * 6;
            aura.scale.setScalar(1 + p * 2.4);
            (aura.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - p);
          });
          break;
        }
      }
    };

    // Keyboard & mouse state — initial camera faces North directly toward Seraphiel, Grand Cathedral & Giant Halo Ring
    const keys = new Set<string>();
    let cameraYaw = 0;
    let cameraPitch = 0.14;
    let isDraggingCamera = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let activeScheme: ControlScheme =
      typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
        ? 'touch'
        : 'pc';
    let lastGamepadName: string | null = null;
    let prevGamepadButtons: boolean[] = [];

    const findNearestNpc = (): AngelNpcDef | null => {
      let best: AngelNpcDef | null = null;
      let bestDist = 7.5;
      for (const entry of npcEntries) {
        const d = entry.rig.root.position.distanceTo(playerPos);
        if (d < bestDist) {
          bestDist = d;
          best = entry.def;
        }
      }
      return best;
    };

    const findNearestShrine = (): SkyShrineDef | null => {
      let best: SkyShrineDef | null = null;
      let bestDist = 7.0;
      for (const entry of shrineEntries) {
        const d = entry.group.position.distanceTo(playerPos);
        if (d < bestDist) {
          bestDist = d;
          best = entry.def;
        }
      }
      return best;
    };

    const triggerInteract = () => {
      const npc = findNearestNpc();
      if (npc) {
        interactNpcCallbackRef.current(npc);
        return;
      }
      const shrine = findNearestShrine();
      if (shrine) {
        interactShrineCallbackRef.current(shrine);
      }
    };

    const triggerDash = () => {
      const forward = new THREE.Vector3(Math.sin(playerYaw), 0, Math.cos(playerYaw)).normalize();
      playerVel.addScaledVector(forward, 19);
      celestialAudio.playWingFlap();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (modeRef.current !== 'play') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      activeScheme = 'pc';
      keys.add(e.code);

      if (e.code === 'Tab' || e.code === 'KeyM') {
        e.preventDefault();
        grimoireCallbackRef.current();
      }
      if (pausedRef.current) return;

      if (e.code === 'Digit1') castCallbackRef.current(0);
      if (e.code === 'Digit2' || e.code === 'KeyQ') castCallbackRef.current(1);
      if (e.code === 'Digit3' || e.code === 'KeyE') castCallbackRef.current(2);
      if (e.code === 'KeyF') triggerInteract();
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') triggerDash();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (modeRef.current !== 'play' || pausedRef.current) return;
      if (e.button === 0 && e.pointerType === 'mouse') {
        isDraggingCamera = true;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDraggingCamera || modeRef.current !== 'play' || pausedRef.current) return;
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      cameraYaw -= dx * 0.0055;
      cameraPitch = Math.max(-0.25, Math.min(0.95, cameraPitch + dy * 0.0045));
    };

    const onPointerUp = () => {
      isDraggingCamera = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Track applied sky mood so color lerps smoothly
    const targetTopColor = new THREE.Color();
    const targetMidColor = new THREE.Color();
    const targetHorizonColor = new THREE.Color();
    const targetFogColor = new THREE.Color();
    const targetSunColor = new THREE.Color();

    let animId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let telemetryTimer = 0;
    let fpsSmooth = 60;

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;
      fpsSmooth = fpsSmooth * 0.9 + (1 / dt) * 0.1;

      // Smoothly transition sky mood colors & cached HDRI IBL (Noon / Golden Dawn / Prism Twilight)
      const moodPreset = SKY_MOODS[skyMoodRef.current];
      const hdriCfg = getHdriMoodConfig(skyMoodRef.current);
      if (appliedHdriMood !== skyMoodRef.current) {
        appliedHdriMood = skyMoodRef.current;
        scene.environment = hdriManager.getEnvironmentTexture(appliedHdriMood);
      }
      scene.environmentIntensity = THREE.MathUtils.lerp(
        scene.environmentIntensity,
        hdriCfg.environmentIntensity,
        dt * 2.5,
      );
      hemiLight.intensity = THREE.MathUtils.lerp(
        hemiLight.intensity,
        hdriCfg.hemisphereFillIntensity,
        dt * 2.5,
      );
      targetTopColor.set(moodPreset.top);
      targetMidColor.set(moodPreset.mid);
      targetHorizonColor.set(moodPreset.horizon);
      targetFogColor.set(moodPreset.fog);
      targetSunColor.set(moodPreset.sun);

      (skyMat.uniforms.topColor.value as THREE.Color).lerp(targetTopColor, dt * 2.5);
      (skyMat.uniforms.midColor.value as THREE.Color).lerp(targetMidColor, dt * 2.5);
      (skyMat.uniforms.horizonColor.value as THREE.Color).lerp(targetHorizonColor, dt * 2.5);
      fog.color.lerp(targetFogColor, dt * 2.5);
      sunLight.color.lerp(targetSunColor, dt * 2.5);
      sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, moodPreset.sunIntensity, dt * 2.5);

      // Consume pending ability cast
      const cmd = pendingCastRef.current;
      if (cmd && cmd.nonce !== consumedCastNonceRef.current) {
        consumedCastNonceRef.current = cmd.nonce;
        executeCastEffect(cmd.effect);
      }

      // Consume pending fast-travel warp
      const warp = pendingWarpRef.current;
      if (warp && warp.nonce !== consumedWarpNonceRef.current) {
        consumedWarpNonceRef.current = warp.nonce;
        playerPos.set(warp.target.x, warp.target.y, warp.target.z);
        playerVel.set(0, 0, 0);
        playerYaw = warp.target.facingYaw;
        cameraYaw = warp.target.facingYaw - Math.PI;
        celestialAudio.playTeleport();

        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(1.4, 2.2, 18, 16, 1, true),
          new THREE.MeshBasicMaterial({
            color: '#fef08a',
            transparent: true,
            opacity: 0.85,
            side: THREE.DoubleSide,
          }),
        );
        pillar.position.set(playerPos.x, playerPos.y + 8, playerPos.z);
        spawnVfx(pillar, 0.85, (_dt, p) => {
          pillar.scale.set(1 + p * 1.4, 1, 1 + p * 1.4);
          (pillar.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - p);
        });
      }

      // World ambient animations
      if (grandHaloRing) {
        grandHaloRing.rotation.y += dt * 0.22;
        grandHaloRing.position.y = 29 + Math.sin(elapsed * 0.8) * 0.7;
      }

      for (const c of allCrystals) {
        c.rotation.y += dt * 0.55;
      }

      for (let i = 0; i < allWaterfalls.length; i++) {
        const wf = allWaterfalls[i];
        const mat = wf.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.62 + Math.sin(elapsed * 3.8 + i) * 0.12;
      }

      for (const p of cloudPuffs) {
        p.mesh.position.x = p.baseX + Math.sin(elapsed * 0.08 * p.speed) * 9;
      }

      for (const b of balloons) {
        b.mesh.position.y = b.y + Math.sin(elapsed * 0.75 + b.phase) * 1.4;
        b.mesh.rotation.y += dt * 0.18;
      }

      // Pegasus majestic orbit
      const pegAngle = elapsed * 0.34;
      pegasus.root.position.set(
        46 + Math.cos(pegAngle) * 24,
        25 + Math.sin(elapsed * 1.2) * 2.4,
        62 + Math.sin(pegAngle) * 24,
      );
      pegasus.root.rotation.y = -pegAngle;
      const pegFlap = Math.sin(elapsed * 5.2) * 0.42;
      pegasus.leftWing.rotation.z = pegFlap;
      pegasus.rightWing.rotation.z = -pegFlap;

      // Doves circling the celestial sky
      for (const dove of doves) {
        const a = elapsed * dove.orbitSpeed + dove.phase;
        dove.group.position.set(
          Math.cos(a) * dove.orbitRadius,
          dove.altitude + Math.sin(elapsed * 1.4 + dove.phase) * 1.2,
          Math.sin(a) * dove.orbitRadius,
        );
        dove.group.rotation.y = -a;
        const dFlap = Math.sin(elapsed * 9.5 + dove.phase) * 0.55;
        dove.leftWing.rotation.z = dFlap;
        dove.rightWing.rotation.z = -dFlap;
      }

      // Animate Sky-Rings & Shrines
      for (const ring of skyRingEntries) {
        ring.mesh.rotation.z += dt * 0.75;
      }
      const harmonizedSet = new Set(harmonizedShrinesRef.current);
      for (const s of shrineEntries) {
        s.crystal.rotation.y += dt * 1.2;
        s.crystal.position.y = 3.1 + Math.sin(elapsed * 2.4) * 0.2;
        s.beacon.visible = !harmonizedSet.has(s.def.id);
      }

      motes.rotation.y += dt * 0.015;

      // Animate Angel NPCs
      for (const entry of npcEntries) {
        const flap = Math.sin(elapsed * 2.2) * 0.14;
        entry.rig.leftWing.rotation.y = 0.35 + flap;
        entry.rig.rightWing.rotation.y = -0.35 - flap;
        entry.rig.halo.position.y = 2.52 + Math.sin(elapsed * 2.8) * 0.06;
        entry.beacon.visible = entry.def.chapterTrigger === storyChapterRef.current;
      }

      // Showcase cinematic orbit camera
      if (modeRef.current === 'showcase') {
        const orbitAngle = elapsed * 0.11;
        camera.position.set(
          Math.sin(orbitAngle) * 68,
          24 + Math.sin(elapsed * 0.25) * 4,
          Math.cos(orbitAngle) * 68,
        );
        camera.lookAt(0, 12, -4);
        renderer.render(scene, camera);
        return;
      }

      // Poll PS5 DualSense / Gamepad
      const gp = pollGamepad(prevGamepadButtons);
      prevGamepadButtons = gp.nextButtons;
      if (gp.connected) {
        lastGamepadName = gp.name;
        if (
          Math.abs(gp.moveX) > 0.05 ||
          Math.abs(gp.moveY) > 0.05 ||
          Math.abs(gp.lookX) > 0.05 ||
          gp.jumpHeld ||
          gp.abilityPressed.some(Boolean)
        ) {
          activeScheme = 'ps5';
        }
        if (gp.openGrimoirePressed) grimoireCallbackRef.current();
        if (gp.openMapPressed) skyMapCallbackRef.current();
      } else {
        lastGamepadName = null;
      }

      if (!pausedRef.current) {
        const touch = touchInputRef.current;
        if (
          Math.abs(touch.moveX) > 0.05 ||
          Math.abs(touch.moveY) > 0.05 ||
          touch.jumpHeld ||
          touch.dashQueued
        ) {
          activeScheme = 'touch';
        }

        cameraYaw -= gp.lookX * dt * 2.4 + touch.lookDeltaX * 0.0065;
        cameraPitch = Math.max(
          -0.25,
          Math.min(0.95, cameraPitch + gp.lookY * dt * 1.6 + touch.lookDeltaY * 0.0055),
        );
        touch.lookDeltaX = 0;
        touch.lookDeltaY = 0;

        for (let slot = 0; slot < 3; slot++) {
          if (gp.abilityPressed[slot] || touch.abilityQueued[slot]) {
            touch.abilityQueued[slot] = false;
            castCallbackRef.current(slot);
          }
        }
        if (gp.dashPressed || touch.dashQueued) {
          touch.dashQueued = false;
          triggerDash();
        }
        if (gp.interactPressed || touch.interactQueued) {
          touch.interactQueued = false;
          triggerInteract();
        }

        let inputX = gp.moveX + touch.moveX;
        let inputY = gp.moveY + touch.moveY;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) inputX -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) inputX += 1;
        if (keys.has('KeyW') || keys.has('ArrowUp')) inputY += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) inputY -= 1;

        const len = Math.hypot(inputX, inputY);
        if (len > 1) {
          inputX /= len;
          inputY /= len;
        }

        const jumpHeld = keys.has('Space') || gp.jumpHeld || touch.jumpHeld;
        const descendHeld = keys.has('KeyC') || keys.has('ControlLeft') || gp.descendHeld;

        const camForward = new THREE.Vector3(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
        const camRight = new THREE.Vector3(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
        const moveDir = new THREE.Vector3()
          .addScaledVector(camForward, inputY)
          .addScaledVector(camRight, inputX);

        const moveSpeed = (isFlying ? 19.5 : 13.0) * (speedBuffTimer > 0 ? 1.5 : 1.0);
        if (moveDir.lengthSq() > 0.002) {
          moveDir.normalize();
          playerVel.x = THREE.MathUtils.lerp(playerVel.x, moveDir.x * moveSpeed, dt * 8);
          playerVel.z = THREE.MathUtils.lerp(playerVel.z, moveDir.z * moveSpeed, dt * 8);
          const targetYaw = Math.atan2(moveDir.x, moveDir.z);
          let diff = targetYaw - playerYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          playerYaw += diff * Math.min(1, dt * 11);
        } else {
          playerVel.x = THREE.MathUtils.lerp(playerVel.x, 0, dt * 6);
          playerVel.z = THREE.MathUtils.lerp(playerVel.z, 0, dt * 6);
        }

        if (jumpHeld) {
          if (isGrounded) {
            playerVel.y = 11.8;
            isGrounded = false;
            isFlying = true;
            celestialAudio.playWingFlap();
          } else {
            isFlying = true;
            playerVel.y = Math.min(13.0, playerVel.y + 26 * dt);
          }
        } else if (descendHeld && !isGrounded) {
          playerVel.y = Math.max(-16, playerVel.y - 24 * dt);
        } else {
          const gravity = isFlying && len > 0.2 ? -6.0 : -20.5;
          playerVel.y = Math.max(isFlying ? -4.5 : -24, playerVel.y + gravity * dt);
        }

        playerPos.addScaledVector(playerVel, dt);

        const distFromOrigin = Math.hypot(playerPos.x, playerPos.z);
        if (distFromOrigin > 135) {
          const factor = 135 / distFromOrigin;
          playerPos.x *= factor;
          playerPos.z *= factor;
        }
        playerPos.y = Math.min(62, playerPos.y);

        const groundY = getSurfaceHeightAt(playerPos.x, playerPos.z);
        if (groundY !== null && playerPos.y <= groundY + 0.15 && playerVel.y <= 0.5) {
          if (playerPos.y >= groundY - 2.6) {
            playerPos.y = groundY;
            playerVel.y = 0;
            isGrounded = true;
            isFlying = false;
          }
        } else {
          isGrounded = false;
        }

        if (playerPos.y < -18) {
          playerPos.y = -18;
          playerVel.y = 22;
          isFlying = true;
          celestialAudio.playWingFlap();
        }

        // Check Sky-Ring flight boosts!
        const nowMs = Date.now();
        for (const ring of skyRingEntries) {
          if (ring.mesh.position.distanceTo(playerPos) < 4.4) {
            const res = triggerSkyRing(ringCooldownMap, ring.def.id, nowMs);
            if (res.ok && res.ring) {
              ringCooldownMap = res.nextCooldownMap;
              speedBuffTimer = Math.max(speedBuffTimer, res.ring.boostSec);
              const fwd = new THREE.Vector3(Math.sin(playerYaw), 0.18, Math.cos(playerYaw)).normalize();
              playerVel.addScaledVector(fwd, 20);
              celestialAudio.playSkyRing();
              skyRingCallbackRef.current(res.ring.etherGain);

              const pulse = new THREE.Mesh(
                new THREE.TorusGeometry(3.4, 0.2, 8, 28),
                new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.9 }),
              );
              pulse.position.copy(ring.mesh.position);
              pulse.rotation.copy(ring.mesh.rotation);
              spawnVfx(pulse, 0.65, (_dt, p) => {
                pulse.scale.setScalar(1 + p * 2.2);
                (pulse.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - p);
              });
            }
          }
        }

        // Update Angel protagonist rig
        playerRig.root.position.copy(playerPos);
        playerRig.root.rotation.y = playerYaw;
        playerRig.halo.position.y = 2.52 + Math.sin(elapsed * 3.5) * 0.05;
        playerRig.shieldBubble.visible = shieldTimer > 0;
        if (shieldTimer > 0) playerRig.shieldBubble.rotation.y += dt * 1.4;

        const wingFlap = isFlying
          ? Math.sin(elapsed * (jumpHeld ? 12 : 5.5)) * (jumpHeld ? 0.65 : 0.25)
          : Math.sin(elapsed * 2.5) * 0.08;
        const wingOpen = isFlying ? 0.15 : 0.52;
        playerRig.leftWing.rotation.y = wingOpen + wingFlap;
        playerRig.rightWing.rotation.y = -wingOpen - wingFlap;
        playerRig.leftWing.rotation.z = isFlying ? 0.18 + wingFlap * 0.5 : -0.1;
        playerRig.rightWing.rotation.z = isFlying ? -0.18 - wingFlap * 0.5 : 0.1;

        shieldTimer = Math.max(0, shieldTimer - dt);
        damageBuffTimer = Math.max(0, damageBuffTimer - dt);
        speedBuffTimer = Math.max(0, speedBuffTimer - dt);
        timeSlowTimer = Math.max(0, timeSlowTimer - dt);

        if (summonTimer > 0) {
          summonTimer = Math.max(0, summonTimer - dt);
          summonOrb.visible = true;
          summonOrb.position.set(
            playerPos.x + Math.cos(elapsed * 3.2) * 2.1,
            playerPos.y + 2.4 + Math.sin(elapsed * 4.5) * 0.3,
            playerPos.z + Math.sin(elapsed * 3.2) * 2.1,
          );
          summonShootTimer -= dt;
          if (summonShootTimer <= 0) {
            summonShootTimer = 1.25;
            let nearest: RuntimeEnemy | null = null;
            let nearestDist = 28;
            for (const e of runtimeEnemies) {
              if (!e.alive) continue;
              const d = e.rig.root.position.distanceTo(playerPos);
              if (d < nearestDist) {
                nearestDist = d;
                nearest = e;
              }
            }
            if (nearest) {
              damageEnemiesInRadius(nearest.rig.root.position, 2.5, 22, 0.5);
              const spark = new THREE.Mesh(
                new THREE.SphereGeometry(0.4, 8, 8),
                new THREE.MeshBasicMaterial({ color: '#fde68a' }),
              );
              spark.position.copy(nearest.rig.root.position).add(new THREE.Vector3(0, 1.5, 0));
              spawnVfx(spark, 0.35, (_d, p) => spark.scale.setScalar(1 + p * 3));
            }
          }
        } else {
          summonOrb.visible = false;
        }

        // Update Enemies AI & Boss Multi-Phase Telegraphed AoE
        const enemyTimeScale = timeSlowTimer > 0 ? 0.35 : 1.0;
        let lockedEnemy: RuntimeEnemy | null = null;
        let lockedDist = 26;

        for (const enemy of runtimeEnemies) {
          if (!enemy.alive) {
            enemy.respawnTimer -= dt;
            if (enemy.respawnTimer <= 0) {
              enemy.alive = true;
              enemy.hp = enemy.template.maxHp;
              enemy.rig.root.position.set(
                enemy.template.spawn.x,
                enemy.template.spawn.y,
                enemy.template.spawn.z,
              );
              enemy.rig.root.visible = true;
            }
            continue;
          }

          enemy.patrolPhase += dt * enemyTimeScale;
          const pos = enemy.rig.root.position;
          const distToPlayer = pos.distanceTo(playerPos);
          if (distToPlayer < lockedDist) {
            lockedDist = distToPlayer;
            lockedEnemy = enemy;
          }

          const aggroRange = enemy.template.isBoss ? 25 : 16;

          if (distToPlayer < aggroRange) {
            const toPlayer = playerPos.clone().sub(pos);
            toPlayer.y = 0;
            if (toPlayer.length() > 3.0) {
              toPlayer.normalize();
              pos.addScaledVector(toPlayer, enemy.template.speed * dt * enemyTimeScale);
              enemy.rig.root.rotation.y = Math.atan2(toPlayer.x, toPlayer.z);
            }
            const surf = getSurfaceHeightAt(pos.x, pos.z);
            if (surf !== null) pos.y = surf + 0.35;

            if (enemy.template.isBoss) {
              const phase = getBossPhase(enemy.hp, enemy.template.maxHp);
              enemy.telegraphCooldown -= dt * enemyTimeScale;
              if (enemy.telegraphCooldown <= 0) {
                enemy.telegraphCooldown = phase.attackIntervalSec + 1.4;
                const snapCenter = playerPos.clone();
                const r = phase.telegraphRadius;
                const dmgAmt = Math.round(enemy.template.attackDamage * phase.damageMultiplier);
                const telegraph = new THREE.Mesh(
                  new THREE.RingGeometry(0.4, r, 32),
                  new THREE.MeshBasicMaterial({
                    color: '#f43f5e',
                    transparent: true,
                    opacity: 0.42,
                    side: THREE.DoubleSide,
                  }),
                );
                telegraph.rotation.x = -Math.PI / 2;
                telegraph.position.set(snapCenter.x, snapCenter.y + 0.25, snapCenter.z);
                let detonated = false;
                spawnVfx(telegraph, 1.2, (_dt, p) => {
                  (telegraph.material as THREE.MeshBasicMaterial).opacity = 0.25 + p * 0.55;
                  if (p >= 0.92 && !detonated) {
                    detonated = true;
                    // Player can dodge by dashing away OR flying up with Angel Wings!
                    const horizDist = Math.hypot(
                      playerPos.x - snapCenter.x,
                      playerPos.z - snapCenter.z,
                    );
                    const altDiff = Math.abs(playerPos.y - snapCenter.y);
                    if (horizDist <= r && altDiff < 3.6) {
                      const finalDmg = shieldTimer > 0 ? Math.max(3, Math.round(dmgAmt * 0.35)) : dmgAmt;
                      playerDamageCallbackRef.current(finalDmg);
                      celestialAudio.playHit();
                    }
                  }
                });
              }
            }

            enemy.attackCooldown -= dt * enemyTimeScale;
            if (distToPlayer < 4.2 && enemy.attackCooldown <= 0) {
              enemy.attackCooldown = enemy.template.isBoss ? 1.7 : 2.1;
              const dmg =
                shieldTimer > 0
                  ? Math.max(2, Math.round(enemy.template.attackDamage * 0.35))
                  : enemy.template.attackDamage;
              playerDamageCallbackRef.current(dmg);
              celestialAudio.playHit();
            }
          } else {
            const targetX =
              enemy.template.spawn.x +
              Math.cos(enemy.patrolPhase * 0.7) * enemy.template.patrolRadius;
            const targetZ =
              enemy.template.spawn.z +
              Math.sin(enemy.patrolPhase * 0.7) * enemy.template.patrolRadius;
            const dx = targetX - pos.x;
            const dz = targetZ - pos.z;
            pos.x += dx * dt * 1.2 * enemyTimeScale;
            pos.z += dz * dt * 1.2 * enemyTimeScale;
            pos.y = enemy.template.spawn.y + Math.sin(enemy.patrolPhase * 2.3) * 0.45;
            enemy.rig.root.rotation.y = Math.atan2(dx, dz);
          }

          const eFlap = Math.sin(elapsed * 4.5 + enemy.patrolPhase) * 0.32;
          enemy.rig.leftWing.rotation.y = 0.25 + eFlap;
          enemy.rig.rightWing.rotation.y = -0.25 - eFlap;
          if (enemy.hitFlash > 0) {
            enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
            const baseScale = enemy.template.isBoss ? 1.65 : 1.05;
            enemy.rig.root.scale.setScalar(baseScale * (1 + enemy.hitFlash * 0.55));
          } else {
            enemy.rig.root.scale.setScalar(enemy.template.isBoss ? 1.65 : 1.05);
          }
        }

        // Position target lock-on ring beneath nearest enemy
        if (lockedEnemy) {
          targetRing.visible = true;
          targetRing.position.set(
            lockedEnemy.rig.root.position.x,
            lockedEnemy.rig.root.position.y + 0.2,
            lockedEnemy.rig.root.position.z,
          );
          targetRing.rotation.z += dt * 2.4;
          targetRing.scale.setScalar(lockedEnemy.template.isBoss ? 1.6 : 1.0);
        } else {
          targetRing.visible = false;
        }

        // Update Active 3D VFX
        for (let i = activeVfx.length - 1; i >= 0; i--) {
          const v = activeVfx[i];
          v.life -= dt;
          const progress = Math.min(1, 1 - v.life / v.maxLife);
          v.update(dt, progress);
          if (v.life <= 0) {
            scene.remove(v.mesh);
            activeVfx.splice(i, 1);
          }
        }
      }

      // Smooth third-person camera
      const camDist = 9.5;
      const desiredCamPos = new THREE.Vector3(
        playerPos.x + Math.sin(cameraYaw) * Math.cos(cameraPitch) * camDist,
        playerPos.y + 3.0 + Math.sin(cameraPitch) * camDist,
        playerPos.z + Math.cos(cameraYaw) * Math.cos(cameraPitch) * camDist,
      );
      camera.position.lerp(desiredCamPos, Math.min(1, dt * 10));
      camera.lookAt(playerPos.x, playerPos.y + 1.8, playerPos.z);

      // Push HUD telemetry at ~10Hz
      telemetryTimer += dt;
      if (telemetryTimer >= 0.1) {
        telemetryTimer = 0;

        let currentIslandName = '雲海の蒼穹（空中）';
        for (const isl of WORLD_ISLANDS) {
          if (Math.hypot(playerPos.x - isl.center.x, playerPos.z - isl.center.z) <= isl.radius + 4) {
            currentIslandName = isl.name;
            break;
          }
        }

        let targetEnemy: WorldTelemetry['targetEnemy'] = null;
        let closestEnemyDist = 26;
        for (const e of runtimeEnemies) {
          if (!e.alive) continue;
          const d = e.rig.root.position.distanceTo(playerPos);
          if (d < closestEnemyDist) {
            closestEnemyDist = d;
            targetEnemy = {
              id: e.template.id,
              name: e.template.name,
              title: e.template.title,
              hp: e.hp,
              maxHp: e.template.maxHp,
              isBoss: Boolean(e.template.isBoss),
              bossPhaseLabel: e.template.isBoss
                ? getBossPhase(e.hp, e.template.maxHp).label
                : undefined,
            };
          }
        }

        const buffs: string[] = [];
        if (shieldTimer > 0) buffs.push(`聖盾 ${Math.ceil(shieldTimer)}s`);
        if (damageBuffTimer > 0) buffs.push(`聖光強化 ${Math.ceil(damageBuffTimer)}s`);
        if (speedBuffTimer > 0) buffs.push(`迅風 ${Math.ceil(speedBuffTimer)}s`);
        if (timeSlowTimer > 0) buffs.push(`時空減速 ${Math.ceil(timeSlowTimer)}s`);
        if (summonTimer > 0) buffs.push(`精霊召喚 ${Math.ceil(summonTimer)}s`);

        telemetryCallbackRef.current({
          playerX: playerPos.x,
          playerY: playerPos.y,
          playerZ: playerPos.z,
          playerYaw,
          isFlying,
          currentIslandName,
          nearbyNpc: findNearestNpc(),
          nearbyShrine: findNearestShrine(),
          targetEnemy,
          activeBuffLabel: buffs.length > 0 ? buffs.join(' / ') : null,
          enemiesAlive: runtimeEnemies
            .filter((e) => e.alive)
            .map((e) => ({
              id: e.template.id,
              x: e.rig.root.position.x,
              z: e.rig.root.position.z,
              isBoss: Boolean(e.template.isBoss),
            })),
          controlScheme: activeScheme,
          gamepadName: lastGamepadName,
          fps: Math.round(fpsSmooth),
        });
      }

      renderer.render(scene, camera);
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
      hdriManager.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [wingStyle, touchInputRef]);

  if (webglFailed) {
    return (
      <div
        className="fixed inset-0 bg-cover bg-center"
        style={{ backgroundImage: "url('/images/celestia-key-art.jpg')" }}
      >
        <div className="absolute inset-0 bg-sky-950/35" />
      </div>
    );
  }

  return <div ref={containerRef} className="fixed inset-0 z-0 cursor-grab active:cursor-grabbing" />;
}
