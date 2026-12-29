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
  createDistantHorizonIslands,
  createDoveFlock,
  createLayeredCloudSystem,
  createRainbowArc,
  createSkyBalloon,
  createSkyDome,
  createSkyRingMesh,
  createSkyShrineMesh,
  createVolumetricSunbeams,
  getSurfaceHeightAt,
  WORLD_WIND_UNIFORM,
} from '@/game/worldGeometry';
import {
  createHeroCharacter,
  createSculptedPegasus,
  type CharacterArchetype,
  type HeroCharacterRig,
} from '@/game/characterModels';
import {
  computeFootIkOffsets,
  createSpringState,
  stepSpring,
} from '@/game/characterPhysics';
import { createProceduralTextureLibrary } from '@/game/proceduralTextures';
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
import {
  CelestialHdriManager,
  createPostProcessingPipeline,
  detectSoftwareRenderer,
  getHdriMoodConfig,
  getQualityProfile,
  type GraphicsQuality,
} from '@/game/visualPipeline';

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
  quality: GraphicsQuality;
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
  rig: HeroCharacterRig;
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

interface FallingFeather {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
}

function npcIdToArchetype(id: string): CharacterArchetype {
  if (id === 'seraphiel' || id === 'aetherion' || id === 'lumina' || id === 'caelia') {
    return id;
  }
  return 'seraphiel';
}

export default function CelestiaWorldCanvas({
  mode,
  wingStyle,
  skyMood,
  quality,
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

    const profile = getQualityProfile(quality);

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

    const isSoftwareGpu = detectSoftwareRenderer(renderer);
    let useFastRenderPath = isSoftwareGpu || !profile.bloomEnabled;

    renderer.setPixelRatio(
      isSoftwareGpu ? 1 : Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio),
    );
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;

    // Technique #4: Soft Shadows (PCFSoftShadowMap on GPU, fast BasicShadowMap on software fallback)
    renderer.shadowMap.enabled = profile.shadowsEnabled;
    renderer.shadowMap.type = isSoftwareGpu ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    if (profile.shadowsEnabled) {
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
    }
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2('#cfe8ff', 0.0031);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(
      56,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.2,
      780,
    );

    // Technique #1: Calibrated Procedural Celestial HDRI (PMREM IBL)
    const hdriManager = new CelestialHdriManager(renderer);
    let appliedHdriMood: SkyMoodId = skyMoodRef.current;
    const initialHdriCfg = getHdriMoodConfig(appliedHdriMood);
    scene.environment = hdriManager.getEnvironmentTexture(appliedHdriMood);
    scene.environmentIntensity = initialHdriCfg.environmentIntensity;

    const hemiLight = new THREE.HemisphereLight(
      '#ffffff',
      '#8cbcf5',
      initialHdriCfg.hemisphereFillIntensity,
    );
    scene.add(hemiLight);

    // Sun Directional Light with Tight-Frustum Soft Shadow Map
    const sunLight = new THREE.DirectionalLight('#fff6db', 2.05);
    sunLight.position.set(42, 60, -32);
    if (profile.shadowsEnabled) {
      sunLight.castShadow = true;
      const effShadowSize = isSoftwareGpu ? Math.min(profile.shadowMapSize, 512) : profile.shadowMapSize;
      sunLight.shadow.mapSize.set(effShadowSize, effShadowSize);
      sunLight.shadow.camera.near = 4;
      sunLight.shadow.camera.far = 150;
      const d = 34;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.04;
    }
    scene.add(sunLight);
    scene.add(sunLight.target);

    const rimLight = new THREE.DirectionalLight('#93c5fd', 0.42);
    rimLight.position.set(-70, 40, 80);
    scene.add(rimLight);

    // Technique #3, #5, #6, #7: Procedural PBR + Normal + Roughness Texture Library
    const textures = createProceduralTextureLibrary(
      isSoftwareGpu ? 128 : profile.textureResolution,
      isSoftwareGpu || profile.id === 'low' ? 1 : 2,
    );

    // Technique #9, #11, #12: Selective Half-Res UnrealBloomPass + Motion Blur + Filmic Color Grading
    const post = useFastRenderPath
      ? null
      : createPostProcessingPipeline(
          renderer,
          scene,
          camera,
          container.clientWidth,
          Math.max(1, container.clientHeight),
          profile,
        );

    let frameCounter = 0;
    let slowFrameStreak = 0;
    let hwSlowStreak = 0;
    let hwVerySlowStreak = 0;
    let softwarePaced = isSoftwareGpu;
    if (isSoftwareGpu) {
      sunLight.castShadow = false;
      renderer.shadowMap.enabled = false;
    }
    const renderFrame = (realFrameMs: number) => {
      frameCounter++;
      if (isSoftwareGpu) {
        if (frameCounter > 2 && realFrameMs > 24) {
          softwarePaced = true;
        }
        if (frameCounter > 2 && realFrameMs > 45) {
          slowFrameStreak++;
          if (slowFrameStreak >= 2) {
            useFastRenderPath = true;
            sunLight.castShadow = false;
            renderer.shadowMap.enabled = false;
            renderer.setPixelRatio(1);
          }
        } else if (realFrameMs < 20) {
          slowFrameStreak = 0;
        }
      } else if (frameCounter > 15) {
        if (realFrameMs > 24) {
          hwSlowStreak++;
          if (hwSlowStreak >= 12) {
            useFastRenderPath = true;
            renderer.setPixelRatio(1);
          }
        } else if (realFrameMs < 18) {
          hwSlowStreak = 0;
        }
        if (realFrameMs > 38) {
          hwVerySlowStreak++;
          if (hwVerySlowStreak >= 16 && renderer.shadowMap.enabled) {
            sunLight.castShadow = false;
            renderer.shadowMap.enabled = false;
          }
        } else if (realFrameMs < 22) {
          hwVerySlowStreak = 0;
        }
      }
      if (renderer.shadowMap.enabled) {
        renderer.shadowMap.needsUpdate = frameCounter % 2 === 0;
      }
      if (useFastRenderPath || !post) {
        renderer.render(scene, camera);
      } else {
        post.composer.render();
      }
    };

    // Sky Dome + Glowing Sun + Technique #10: Volumetric Sunbeams
    const skyDome = createSkyDome();
    const skyMat = skyDome.material as THREE.ShaderMaterial;
    scene.add(skyDome);

    const sunOrb = new THREE.Mesh(
      new THREE.SphereGeometry(14, 24, 20),
      new THREE.MeshBasicMaterial({ color: '#fff9db' }),
    );
    sunOrb.position.set(150, 110, -160);
    scene.add(sunOrb);

    const sunbeams = createVolumetricSunbeams();
    scene.add(sunbeams);

    // Layered Instanced Cloud Sea + High Cirrus Wisps (2 draw calls) + Distant Horizon Archipelago
    const cloudSystem = createLayeredCloudSystem(isSoftwareGpu);
    scene.add(cloudSystem.group);
    scene.add(createDistantHorizonIslands());

    // Floating Islands + Architectural Cathedral + Arch Bridges + Rainbow + Balloons + Pegasus + Doves
    let grandHaloRing: THREE.Object3D | undefined;
    const allCrystals: THREE.Mesh[] = [];

    for (const island of WORLD_ISLANDS) {
      const built = buildIslandMesh(island, textures);
      scene.add(built.group);
      if (built.animatedParts.haloRing) grandHaloRing = built.animatedParts.haloRing;
      allCrystals.push(...built.animatedParts.crystals);
    }

    for (const bridge of WORLD_BRIDGES) {
      scene.add(buildBridgeMesh(bridge, textures));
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

    // Pro-grade Sculpted Winged Pegasus
    const pegasus = createSculptedPegasus(textures);
    scene.add(pegasus.root);

    // Flocks of White Doves
    const doves = createDoveFlock(16);
    for (const d of doves) {
      scene.add(d.group);
    }

    // 8 Golden Aerial Sky-Rings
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
      const built = createSkyShrineMesh(def.accentColor, textures);
      built.group.position.set(def.x, def.y, def.z);
      scene.add(built.group);
      return { def, ...built };
    });

    // Technique #2: Rich Celestial Particles (Golden Light Motes + Dynamic Flight Feather Trail)
    const motePositions = new Float32Array(profile.moteCount * 3);
    for (let i = 0; i < profile.moteCount; i++) {
      motePositions[i * 3] = (Math.random() - 0.5) * 185;
      motePositions[i * 3 + 1] = Math.random() * 48 - 4;
      motePositions[i * 3 + 2] = (Math.random() - 0.5) * 185;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        color: '#fff8d6',
        map: textures.featherAlpha,
        size: 1.05,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    scene.add(motes);

    const featherTrailGeo = new THREE.PlaneGeometry(0.32, 0.52);
    const featherTrailBaseMat = new THREE.MeshBasicMaterial({
      color: '#fffbeb',
      map: textures.featherAlpha,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const fallingFeathers: FallingFeather[] = [];
    for (let i = 0; i < profile.featherTrailMax; i++) {
      const mat = featherTrailBaseMat.clone();
      const mesh = new THREE.Mesh(featherTrailGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      fallingFeathers.push({
        mesh,
        mat,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1.6,
        active: false,
      });
    }
    let featherSpawnTimer = 0;

    // Target Lock-On Indicator Ring
    const targetRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.75, 0.08, 8, 28),
      new THREE.MeshBasicMaterial({ color: '#fbbf24', transparent: true, opacity: 0.85 }),
    );
    targetRing.rotation.x = Math.PI / 2;
    targetRing.visible = false;
    scene.add(targetRing);

    // Pro-Grade Playable Angel Protagonist
    const playerRig = createHeroCharacter({
      archetype: 'protagonist',
      wingStyle,
      textures,
      scale: 1.05,
    });
    const playerPos = new THREE.Vector3(0, 0.2, 21.5);
    const playerVel = new THREE.Vector3(0, 0, 0);
    let playerYaw = Math.PI;
    let isGrounded = true;
    let wasGrounded = true;
    let isFlying = false;
    let walkPhase = 0;
    let prevPlayerYaw = playerYaw;
    let blinkTimer = 2.6;
    const hairSpring = createSpringState(0.06);
    const capeSpring = createSpringState(0.14);
    const wingOpenSpring = createSpringState(0.48);
    const landingSquashSpring = createSpringState(0);
    const turnRollSpring = createSpringState(0);
    const headYawSpring = createSpringState(0);
    const headPitchSpring = createSpringState(0);
    const camFovSpring = createSpringState(56);
    const camLookYSpring = createSpringState(2.8);
    let camShakeTimer = 0;
    playerRig.root.position.copy(playerPos);
    scene.add(playerRig.root);

    // 4 Uniquely Designed Named Angel NPCs
    const npcEntries = ANGEL_NPCS.map((def) => {
      const rig = createHeroCharacter({
        archetype: npcIdToArchetype(def.id),
        textures,
        scale: def.id === 'seraphiel' ? 1.18 : 1.08,
      });
      rig.root.position.set(def.position.x, def.position.y, def.position.z);
      // Face Seraphiel south toward the arriving player so they meet face-to-face!
      if (def.id === 'seraphiel') {
        rig.root.rotation.y = 0;
      }
      scene.add(rig.root);

      // Delicate floating golden quest diamond crest high above NPC head (never obscures character face/armor!)
      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.32, 0),
        new THREE.MeshStandardMaterial({
          color: '#fde047',
          emissive: '#f59e0b',
          emissiveIntensity: 1.6,
          metalness: 0.7,
          roughness: 0.2,
        }),
      );
      beacon.scale.set(0.75, 1.45, 0.75);
      beacon.position.set(def.position.x, def.position.y + 4.35, def.position.z);
      scene.add(beacon);

      return { def, rig, beacon };
    });

    // Pro-Grade Fallen Knights & 6-Winged Boss Noctis
    const runtimeEnemies: RuntimeEnemy[] = ENEMY_TEMPLATES.map((template, idx) => {
      const rig = createHeroCharacter({
        archetype: template.isBoss ? 'boss-noctis' : 'enemy',
        textures,
        scale: template.isBoss ? 1.65 : 1.08,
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

    let shieldTimer = 0;
    let damageBuffTimer = 0;
    let speedBuffTimer = 0;
    let timeSlowTimer = 0;
    let summonTimer = 0;
    let summonShootTimer = 0;
    let hitNonce = 0;

    const summonOrb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 1),
      new THREE.MeshStandardMaterial({
        color: '#fffbeb',
        emissive: '#fde047',
        emissiveIntensity: 2.2,
      }),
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
                opacity: 0.9,
                wireframe: true,
              }),
            );
            burst.position.copy(enemy.rig.root.position).add(new THREE.Vector3(0, 1.5, 0));
            spawnVfx(burst, 0.75, (_dt, p) => {
              burst.scale.setScalar(1 + p * 6.5);
              (burst.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - p);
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
      const origin = playerPos.clone().add(new THREE.Vector3(0, 1.45, 0));
      const colorHex = effect.color;

      switch (effect.effectType) {
        case 'projectile': {
          const bolt = new THREE.Mesh(
            new THREE.ConeGeometry(0.32, 2.4, 8),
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
            new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 }),
          );
          beam.position.copy(origin).addScaledVector(forward, len * 0.5);
          beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), forward);
          spawnVfx(beam, 0.45, (_dt, p) => {
            beam.scale.set(1 + p * 0.8, 1, 1 + p * 0.8);
            (beam.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - p);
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
              opacity: 0.85,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
            }),
          );
          pillar.position.set(targetCenter.x, targetCenter.y + 12, targetCenter.z);
          spawnVfx(pillar, 0.85, (_dt, p) => {
            pillar.scale.set(1 + p * 0.7, 1, 1 + p * 0.7);
            (pillar.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - p);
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
          if (effect.abilityId === 'aeg-immortal-grace') shieldTimer = Math.max(shieldTimer, 8);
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

    const keys = new Set<string>();
    let cameraYaw = 0;
    let cameraPitch = 0.04;
    let cameraDist = 8.4;
    let targetCameraDist = 8.4;
    let photoFrozen = false;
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
      if (shrine) interactShrineCallbackRef.current(shrine);
    };

    const triggerDash = () => {
      const forward = new THREE.Vector3(Math.sin(playerYaw), 0, Math.cos(playerYaw)).normalize();
      playerVel.addScaledVector(forward, 21);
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
      if (e.code === 'KeyV') {
        targetCameraDist = targetCameraDist < 5.5 ? 8.2 : 3.9;
      }
      if (e.code === 'KeyP') {
        photoFrozen = !photoFrozen;
        if (!photoFrozen && !disposed) {
          lastTime = performance.now();
          animId = requestAnimationFrame(animate);
        }
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') triggerDash();
    };

    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    let cameraPointerId: number | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (modeRef.current !== 'play' || pausedRef.current) return;
      if (cameraPointerId === null && (e.pointerType !== 'mouse' || e.button === 0)) {
        cameraPointerId = e.pointerId;
        isDraggingCamera = true;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        if (e.pointerType === 'touch') activeScheme = 'touch';
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDraggingCamera || e.pointerId !== cameraPointerId || modeRef.current !== 'play' || pausedRef.current) return;
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      cameraYaw -= dx * 0.0055;
      cameraPitch = Math.max(-0.22, Math.min(0.92, cameraPitch + dy * 0.0045));
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId === cameraPointerId) {
        isDraggingCamera = false;
        cameraPointerId = null;
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (modeRef.current !== 'play' || pausedRef.current) return;
      targetCameraDist = Math.max(3.4, Math.min(13.5, targetCameraDist + e.deltaY * 0.004));
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      post?.resize(w, h);
    };
    window.addEventListener('resize', onResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => onResize()) : null;
    resizeObserver?.observe(container);

    const targetTopColor = new THREE.Color();
    const targetMidColor = new THREE.Color();
    const targetHorizonColor = new THREE.Color();
    const targetFogColor = new THREE.Color();
    const targetSunColor = new THREE.Color();
    const abyssFogCol = new THREE.Color('#8e7db8');
    const abyssSunCol = new THREE.Color('#e2b8ff');
    const sancFogCol = new THREE.Color('#d8f3dc');
    const sancSunCol = new THREE.Color('#fff1b8');
    const camForward = new THREE.Vector3();
    const camRight = new THREE.Vector3();
    const moveDir = new THREE.Vector3();
    const skyRingFwd = new THREE.Vector3();
    const enemyToPlayer = new THREE.Vector3();
    const desiredCamPos = new THREE.Vector3();
    let cachedHarmonizedRef: readonly string[] | null = null;
    let cachedHarmonizedSet = new Set<string>();

    let animId = 0;
    let timerId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let telemetryTimer = 0;
    let fpsSmooth = 60;

    const scheduleNextFrame = () => {
      if (disposed || photoFrozen) return;
      if (softwarePaced) {
        timerId = window.setTimeout(() => {
          if (!disposed && !photoFrozen) animId = requestAnimationFrame(animate);
        }, 110);
      } else {
        animId = requestAnimationFrame(animate);
      }
    };

    const animate = (now: number) => {
      if (disposed) return;
      const realFrameMs = Math.max(1, now - lastTime);
      const dt = Math.min(0.05, Math.max(0.001, realFrameMs / 1000));
      lastTime = now;
      elapsed += dt;
      fpsSmooth = fpsSmooth * 0.9 + (1 / dt) * 0.1;

      // Sync Sky Mood + Cached HDRI IBL + Color Grading Warmth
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
      if (post) {
        post.gradePass.uniforms.uWarmth.value = THREE.MathUtils.lerp(
          post.gradePass.uniforms.uWarmth.value as number,
          hdriCfg.gradeWarmth,
          dt * 2.5,
        );
      }

      targetTopColor.set(moodPreset.top);
      targetMidColor.set(moodPreset.mid);
      targetHorizonColor.set(moodPreset.horizon);
      targetFogColor.set(moodPreset.fog);
      targetSunColor.set(moodPreset.sun);

      // Location-based & altitude-aware atmospheric lighting shift
      let nearestTheme: string = 'citadel';
      let nearestDistSq = Infinity;
      for (const isl of WORLD_ISLANDS) {
        const dx = playerPos.x - isl.center.x;
        const dz = playerPos.z - isl.center.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < nearestDistSq) {
          nearestDistSq = dSq;
          nearestTheme = isl.theme;
        }
      }
      if (nearestTheme === 'abyssal' && nearestDistSq < 1900) {
        targetFogColor.lerp(abyssFogCol, 0.48);
        targetSunColor.lerp(abyssSunCol, 0.35);
      } else if (nearestTheme === 'sanctuary' && nearestDistSq < 1800) {
        targetFogColor.lerp(sancFogCol, 0.32);
        targetSunColor.lerp(sancSunCol, 0.25);
      }
      const altFogDensity =
        playerPos.y < 2
          ? 0.0034
          : THREE.MathUtils.lerp(0.0031, 0.0019, Math.min(1, Math.max(0, (playerPos.y - 2) / 42)));
      fog.density = THREE.MathUtils.lerp(fog.density, altFogDensity, dt * 2.5);

      (skyMat.uniforms.topColor.value as THREE.Color).lerp(targetTopColor, dt * 2.5);
      (skyMat.uniforms.midColor.value as THREE.Color).lerp(targetMidColor, dt * 2.5);
      (skyMat.uniforms.horizonColor.value as THREE.Color).lerp(targetHorizonColor, dt * 2.5);
      fog.color.lerp(targetFogColor, dt * 2.5);
      sunLight.color.lerp(targetSunColor, dt * 2.5);
      sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, moodPreset.sunIntensity, dt * 2.5);

      // Scroll procedural waterfall UV smoothly
      textures.waterfall.offset.y -= dt * 0.65;

      // Pending Cast & Warp
      const cmd = pendingCastRef.current;
      if (cmd && cmd.nonce !== consumedCastNonceRef.current) {
        consumedCastNonceRef.current = cmd.nonce;
        executeCastEffect(cmd.effect);
      }
      const warp = pendingWarpRef.current;
      if (warp && warp.nonce !== consumedWarpNonceRef.current) {
        consumedWarpNonceRef.current = warp.nonce;
        playerPos.set(warp.target.x, warp.target.y, warp.target.z);
        playerVel.set(0, 0, 0);
        playerYaw = warp.target.facingYaw;
        cameraYaw = warp.target.facingYaw - Math.PI;
        celestialAudio.playTeleport();
      }

      // World Ambient Animations
      if (grandHaloRing) {
        grandHaloRing.rotation.y += dt * 0.22;
        grandHaloRing.position.y = 33 + Math.sin(elapsed * 0.8) * 0.7;
      }
      for (const c of allCrystals) c.rotation.y += dt * 0.55;
      cloudSystem.update(elapsed, camera.position, targetHorizonColor);
      for (const b of balloons) {
        b.mesh.position.y = b.y + Math.sin(elapsed * 0.75 + b.phase) * 1.4;
        b.mesh.rotation.y += dt * 0.18;
      }

      // Pegasus Mid-Air Gallop & Wing Beat
      const pegAngle = elapsed * 0.34;
      pegasus.root.position.set(
        46 + Math.cos(pegAngle) * 24,
        25 + Math.sin(elapsed * 1.2) * 2.4,
        62 + Math.sin(pegAngle) * 24,
      );
      pegasus.root.rotation.y = -pegAngle;
      const pegFlap = Math.sin(elapsed * 5.2) * 0.4;
      pegasus.leftWing.rotation.z = pegFlap;
      pegasus.rightWing.rotation.z = -pegFlap;
      pegasus.tail.rotation.x = Math.sin(elapsed * 4.5) * 0.18;
      pegasus.legs.forEach((leg, i) => {
        leg.rotation.x = Math.sin(elapsed * 6.5 + i * 1.4) * 0.45;
      });

      WORLD_WIND_UNIFORM.value = elapsed;

      // Boids-like Thermal Soaring Doves (elliptical paths + banking + flap/glide cycles)
      for (let i = 0; i < doves.length; i++) {
        const dove = doves[i];
        const a = elapsed * dove.orbitSpeed + dove.phase;
        const rMod = dove.orbitRadius + Math.sin(elapsed * 0.6 + dove.phase) * 4.5;
        const nx = Math.cos(a) * rMod;
        const nz = Math.sin(a) * rMod * 0.88;
        const ny = dove.altitude + Math.sin(elapsed * 1.1 + dove.phase) * 2.2;
        const prevX = dove.group.position.x;
        const prevZ = dove.group.position.z;
        dove.group.position.set(nx, ny, nz);
        dove.group.rotation.y = Math.atan2(nx - prevX, nz - prevZ);
        dove.group.rotation.z = 0.22 + Math.sin(elapsed * 0.8 + dove.phase) * 0.12;
        const glideMask = Math.max(0.15, Math.sin(elapsed * 0.9 + i * 0.7) * 0.5 + 0.5);
        const dFlap = Math.sin(elapsed * 10.5 + dove.phase) * 0.58 * glideMask;
        dove.leftWing.rotation.z = dFlap;
        dove.rightWing.rotation.z = -dFlap;
      }

      for (const ring of skyRingEntries) ring.mesh.rotation.z += dt * 0.75;
      if (cachedHarmonizedRef !== harmonizedShrinesRef.current) {
        cachedHarmonizedRef = harmonizedShrinesRef.current;
        cachedHarmonizedSet = new Set(cachedHarmonizedRef);
      }
      for (const s of shrineEntries) {
        s.crystal.rotation.y += dt * 1.2;
        s.crystal.position.y = 3.15 + Math.sin(elapsed * 2.4) * 0.2;
        s.beacon.visible = !cachedHarmonizedSet.has(s.def.id);
      }

      motes.rotation.y += dt * 0.015;

      // Animate Named Angel NPCs (Wing breathing, hair/cape wind sway, blinking, gaze tracking)
      for (let idx = 0; idx < npcEntries.length; idx++) {
        const entry = npcEntries[idx];
        const phase = idx * 1.3;
        const flap = Math.sin(elapsed * 2.2 + phase) * 0.14;
        entry.rig.bodyGroup.position.y = Math.sin(elapsed * 2.0 + phase) * 0.016;
        entry.rig.leftWing.rotation.y = 0.35 + flap;
        entry.rig.rightWing.rotation.y = -0.35 - flap;
        if (entry.rig.lowerLeftWing && entry.rig.lowerRightWing) {
          entry.rig.lowerLeftWing.rotation.y = 0.42 + flap * 0.8;
          entry.rig.lowerRightWing.rotation.y = -0.42 - flap * 0.8;
        }
        entry.rig.halo.rotation.y += dt * 0.65;
        entry.rig.halo.position.y = 2.26 + Math.sin(elapsed * 2.6 + phase) * 0.04;
        const npcWind = Math.sin(elapsed * 1.7 + phase) * 0.07 + Math.sin(elapsed * 3.4) * 0.025;
        entry.rig.hairBack.rotation.x = 0.06 + npcWind;
        entry.rig.capePivot.rotation.x = 0.12 + npcWind * 0.9;
        if (entry.rig.orbitProp) {
          entry.rig.orbitProp.rotation.y += dt * 0.9;
        }
        // Staggered natural blinking
        const blinkCycle = (elapsed + idx * 1.1) % 3.8;
        entry.rig.setBlinking(blinkCycle > 3.66);
        // Subtle gaze tracking toward nearby player
        const dx = playerPos.x - entry.rig.root.position.x;
        const dz = playerPos.z - entry.rig.root.position.z;
        const distSq = dx * dx + dz * dz;
        let targetHeadYaw = Math.sin(elapsed * 0.7 + phase) * 0.08;
        if (distSq < 120) {
          let relYaw = Math.atan2(dx, dz) - entry.rig.root.rotation.y;
          while (relYaw > Math.PI) relYaw -= Math.PI * 2;
          while (relYaw < -Math.PI) relYaw += Math.PI * 2;
          targetHeadYaw = Math.max(-0.55, Math.min(0.55, relYaw));
        }
        entry.rig.headGroup.rotation.y = THREE.MathUtils.lerp(
          entry.rig.headGroup.rotation.y,
          targetHeadYaw,
          dt * 4.5,
        );
        entry.beacon.visible = entry.def.chapterTrigger === storyChapterRef.current;
      }

      // Showcase Cinematic Orbit
      if (modeRef.current === 'showcase') {
        const orbitAngle = elapsed * 0.11;
        camera.position.set(
          Math.sin(orbitAngle) * 66,
          25 + Math.sin(elapsed * 0.25) * 4,
          Math.cos(orbitAngle) * 66,
        );
        camera.lookAt(0, 14, -6);
        if (post) post.gradePass.uniforms.uMotionBlur.value = 0;
        if (!softwarePaced || frameCounter % 2 === 0) {
          renderFrame(realFrameMs);
        } else {
          frameCounter++;
        }
        scheduleNextFrame();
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
          -0.22,
          Math.min(0.92, cameraPitch + gp.lookY * dt * 1.6 + touch.lookDeltaY * 0.0055),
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

        camForward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
        camRight.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
        moveDir
          .set(0, 0, 0)
          .addScaledVector(camForward, inputY)
          .addScaledVector(camRight, inputX);

        const moveSpeed = (isFlying ? 19.5 : 13.0) * (speedBuffTimer > 0 ? 1.5 : 1.0);
        if (moveDir.lengthSq() > 0.002) {
          moveDir.normalize();
          const accelRate = Math.min(1, dt * (isFlying ? 9 : 13));
          playerVel.x = THREE.MathUtils.lerp(playerVel.x, moveDir.x * moveSpeed, accelRate);
          playerVel.z = THREE.MathUtils.lerp(playerVel.z, moveDir.z * moveSpeed, accelRate);
          const targetYaw = Math.atan2(moveDir.x, moveDir.z);
          let diff = targetYaw - playerYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          playerYaw += diff * Math.min(1, dt * 15);
        } else {
          const stopRate = Math.min(1, dt * (isFlying ? 5 : 10));
          playerVel.x = THREE.MathUtils.lerp(playerVel.x, 0, stopRate);
          playerVel.z = THREE.MathUtils.lerp(playerVel.z, 0, stopRate);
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

        // Keep directional soft-shadow frustum centered around player!
        sunLight.target.position.copy(playerPos);
        sunLight.position.set(playerPos.x + 42, playerPos.y + 60, playerPos.z - 32);

        // Velocity-driven Motion Blur intensity (Technique #11)
        const horizSpeed = Math.hypot(playerVel.x, playerVel.z);
        const blurTarget = horizSpeed > 15 ? Math.min(1, (horizSpeed - 15) / 16) : 0;
        if (post) {
          post.gradePass.uniforms.uMotionBlur.value = THREE.MathUtils.lerp(
            post.gradePass.uniforms.uMotionBlur.value as number,
            blurTarget,
            dt * 6,
          );
        }

        // Emit trailing luminous wing feathers while flying or dashing (Technique #2, zero-GC pool)
        if (isFlying || horizSpeed > 14) {
          featherSpawnTimer -= dt;
          if (featherSpawnTimer <= 0) {
            for (let i = 0; i < fallingFeathers.length; i++) {
              const slot = fallingFeathers[i];
              if (!slot.active) {
                featherSpawnTimer = 0.08;
                slot.active = true;
                slot.life = 1.6;
                slot.maxLife = 1.6;
                slot.mesh.position.set(
                  playerPos.x + (Math.random() - 0.5) * 1.4,
                  playerPos.y + 1.3 + (Math.random() - 0.5) * 0.5,
                  playerPos.z + (Math.random() - 0.5) * 1.4,
                );
                slot.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
                slot.vel.set(
                  (Math.random() - 0.5) * 1.5,
                  -1.1 - Math.random() * 0.8,
                  (Math.random() - 0.5) * 1.5,
                );
                slot.mat.opacity = 0.9;
                slot.mesh.visible = true;
                break;
              }
            }
          }
        }
        for (let i = 0; i < fallingFeathers.length; i++) {
          const ff = fallingFeathers[i];
          if (!ff.active) continue;
          ff.life -= dt;
          if (ff.life <= 0) {
            ff.active = false;
            ff.mesh.visible = false;
            continue;
          }
          ff.mesh.position.addScaledVector(ff.vel, dt);
          ff.mesh.rotation.y += dt * 2.2;
          ff.mesh.rotation.x += dt * 1.5;
          ff.mat.opacity = (ff.life / ff.maxLife) * 0.9;
        }

        // Sky-Ring Check
        const nowMs = Date.now();
        for (const ring of skyRingEntries) {
          if (ring.mesh.position.distanceTo(playerPos) < 4.4) {
            const res = triggerSkyRing(ringCooldownMap, ring.def.id, nowMs);
            if (res.ok && res.ring) {
              ringCooldownMap = res.nextCooldownMap;
              speedBuffTimer = Math.max(speedBuffTimer, res.ring.boostSec);
              skyRingFwd.set(Math.sin(playerYaw), 0.18, Math.cos(playerYaw)).normalize();
              playerVel.addScaledVector(skyRingFwd, 20);
              celestialAudio.playSkyRing();
              skyRingCallbackRef.current(res.ring.etherGain);
            }
          }
        }

        // Full Articulated Protagonist Animation (Blended Locomotion, Landing Squash, Foot IK, Spring Hair/Cape/Wings, Blink & Gaze)
        if (!wasGrounded && isGrounded) {
          landingSquashSpring.velocity = -2.4;
          camShakeTimer = 0.16;
          celestialAudio.playWingFlap();
        }
        wasGrounded = isGrounded;

        let yawDelta = playerYaw - prevPlayerYaw;
        while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
        while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
        prevPlayerYaw = playerYaw;

        const squashY = stepSpring(landingSquashSpring, 0, 140, 12, dt);
        const turnRoll = stepSpring(
          turnRollSpring,
          Math.max(-0.34, Math.min(0.34, -yawDelta * (isFlying ? 4.5 : 1.6))),
          85,
          11,
          dt,
        );

        playerRig.root.position.copy(playerPos);
        playerRig.root.rotation.y = playerYaw;
        playerRig.halo.rotation.y += dt * 0.85;
        playerRig.halo.position.y = 2.26 + Math.sin(elapsed * 3.5) * 0.04;
        playerRig.shieldBubble.visible = shieldTimer > 0;
        if (shieldTimer > 0) playerRig.shieldBubble.rotation.y += dt * 1.4;

        let targetLeftLegX = 0;
        let targetRightLegX = 0;
        let targetLeftArmX = 0;
        let targetRightArmX = 0;
        let targetBodyPitch = 0;
        let targetBodyBob = Math.sin(elapsed * 2.1) * 0.016; // natural breathing

        if (!isFlying && horizSpeed > 0.6) {
          const runBlend = Math.min(1, Math.max(0, (horizSpeed - 6) / 9));
          walkPhase += dt * horizSpeed * (0.9 + runBlend * 0.12);
          const amp = 0.45 + runBlend * 0.28;
          const stride = Math.sin(walkPhase) * amp;
          targetLeftLegX = stride;
          targetRightLegX = -stride;
          targetLeftArmX = -stride * (0.65 + runBlend * 0.2);
          targetRightArmX = stride * (0.65 + runBlend * 0.2);
          targetBodyPitch = 0.04 + runBlend * 0.12;
          targetBodyBob = Math.abs(Math.cos(walkPhase)) * (0.03 + runBlend * 0.035);
        } else if (isFlying) {
          const ascent = Math.max(-0.2, Math.min(0.25, playerVel.y * 0.018));
          targetLeftLegX = 0.34 - ascent * 0.4;
          targetRightLegX = 0.18 - ascent * 0.4;
          targetLeftArmX = -0.26 - ascent * 0.3;
          targetRightArmX = -0.26 - ascent * 0.3;
          targetBodyPitch = Math.min(0.38, horizSpeed * 0.016) - ascent * 0.5;
          targetBodyBob = Math.sin(elapsed * 5.2) * 0.03;
        }

        const blendRate = Math.min(1, dt * 11);
        playerRig.leftLeg.rotation.x = THREE.MathUtils.lerp(playerRig.leftLeg.rotation.x, targetLeftLegX, blendRate);
        playerRig.rightLeg.rotation.x = THREE.MathUtils.lerp(playerRig.rightLeg.rotation.x, targetRightLegX, blendRate);
        playerRig.leftArm.rotation.x = THREE.MathUtils.lerp(playerRig.leftArm.rotation.x, targetLeftArmX, blendRate);
        playerRig.rightArm.rotation.x = THREE.MathUtils.lerp(playerRig.rightArm.rotation.x, targetRightArmX, blendRate);
        playerRig.bodyGroup.rotation.x = THREE.MathUtils.lerp(playerRig.bodyGroup.rotation.x, targetBodyPitch, blendRate);
        playerRig.bodyGroup.rotation.z = turnRoll;

        // Per-Foot Ground IK when grounded
        let ikPelvis = 0;
        let ikLeftLeg = 0;
        let ikRightLeg = 0;
        if (isGrounded && horizSpeed < 12) {
          const sideX = Math.cos(playerYaw) * 0.14;
          const sideZ = -Math.sin(playerYaw) * 0.14;
          const centerG = getSurfaceHeightAt(playerPos.x, playerPos.z);
          const leftG = getSurfaceHeightAt(playerPos.x - sideX, playerPos.z - sideZ);
          const rightG = getSurfaceHeightAt(playerPos.x + sideX, playerPos.z + sideZ);
          const ik = computeFootIkOffsets(centerG, leftG, rightG);
          ikPelvis = ik.pelvisOffset;
          ikLeftLeg = ik.leftLegOffset;
          ikRightLeg = ik.rightLegOffset;
        }
        playerRig.bodyGroup.position.y = THREE.MathUtils.lerp(
          playerRig.bodyGroup.position.y,
          targetBodyBob + squashY * 0.14 + ikPelvis,
          Math.min(1, dt * 14),
        );
        playerRig.leftLeg.position.y = THREE.MathUtils.lerp(playerRig.leftLeg.position.y, 0.9 + ikLeftLeg, dt * 14);
        playerRig.rightLeg.position.y = THREE.MathUtils.lerp(playerRig.rightLeg.position.y, 0.9 + ikRightLeg, dt * 14);

        // Spring-Physics Hair, Cape & Wings with Celestial Wind
        const windGust = Math.sin(elapsed * 1.45) * 0.055 + Math.sin(elapsed * 3.3) * 0.025;
        const speedLift = Math.min(0.68, horizSpeed * 0.028) + Math.max(-0.12, Math.min(0.24, -playerVel.y * 0.015));
        const capeAngle = stepSpring(capeSpring, 0.14 + speedLift + windGust, 75, 8.5, dt);
        const hairAngle = stepSpring(hairSpring, 0.06 + speedLift * 0.72 + windGust * 0.85, 95, 9.5, dt);
        playerRig.capePivot.rotation.x = capeAngle;
        playerRig.capePivot.rotation.z = turnRoll * 0.65;
        playerRig.hairBack.rotation.x = hairAngle;
        playerRig.hairBack.rotation.z = turnRoll * 0.5;

        const wingFlap = isFlying
          ? Math.sin(elapsed * (jumpHeld ? 11.5 : 5.2)) * (jumpHeld ? 0.58 : 0.24)
          : Math.sin(elapsed * 2.4) * 0.07;
        const wingOpen = stepSpring(wingOpenSpring, isFlying ? 0.12 : 0.48 - squashY * 0.25, 80, 10, dt);
        playerRig.leftWing.rotation.y = wingOpen + wingFlap;
        playerRig.rightWing.rotation.y = -wingOpen - wingFlap;
        playerRig.leftWing.rotation.z = (isFlying ? 0.16 + wingFlap * 0.45 : -0.06) + turnRoll * 0.3;
        playerRig.rightWing.rotation.z = (isFlying ? -0.16 - wingFlap * 0.45 : 0.06) + turnRoll * 0.3;

        // Natural Blinking & Gaze Tracking (toward nearest NPC or turn direction)
        blinkTimer -= dt;
        if (blinkTimer <= -0.13) {
          blinkTimer = 3.1 + Math.random() * 1.4;
        }
        playerRig.setBlinking(blinkTimer < 0);

        let targetGazeYaw = Math.max(-0.4, Math.min(0.4, yawDelta * 3.5));
        let targetGazePitch = isFlying ? -0.12 : Math.sin(elapsed * 1.3) * 0.03;
        let closestNpcDistSq = 81; // 9m
        for (const entry of npcEntries) {
          const dx = entry.rig.root.position.x - playerPos.x;
          const dz = entry.rig.root.position.z - playerPos.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < closestNpcDistSq) {
            let relYaw = Math.atan2(dx, dz) - playerYaw;
            while (relYaw > Math.PI) relYaw -= Math.PI * 2;
            while (relYaw < -Math.PI) relYaw += Math.PI * 2;
            if (Math.abs(relYaw) < 1.15) {
              closestNpcDistSq = dSq;
              targetGazeYaw = Math.max(-0.5, Math.min(0.5, relYaw));
              targetGazePitch = 0.05;
            }
          }
        }
        playerRig.headGroup.rotation.y = stepSpring(headYawSpring, targetGazeYaw, 70, 10, dt);
        playerRig.headGroup.rotation.x = stepSpring(headPitchSpring, targetGazePitch, 70, 10, dt);

        shieldTimer = Math.max(0, shieldTimer - dt);
        damageBuffTimer = Math.max(0, damageBuffTimer - dt);
        speedBuffTimer = Math.max(0, speedBuffTimer - dt);
        timeSlowTimer = Math.max(0, timeSlowTimer - dt);

        if (summonTimer > 0) {
          summonTimer = Math.max(0, summonTimer - dt);
          summonOrb.visible = true;
          summonOrb.rotation.y += dt * 3;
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
            if (nearest) damageEnemiesInRadius(nearest.rig.root.position, 2.5, 22, 0.5);
          }
        } else {
          summonOrb.visible = false;
        }

        // Enemies AI & Boss Multi-Phase Telegraph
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
            enemyToPlayer.copy(playerPos).sub(pos);
            enemyToPlayer.y = 0;
            if (enemyToPlayer.length() > 3.0) {
              enemyToPlayer.normalize();
              pos.addScaledVector(enemyToPlayer, enemy.template.speed * dt * enemyTimeScale);
              enemy.rig.root.rotation.y = Math.atan2(enemyToPlayer.x, enemyToPlayer.z);
            }
            const surf = getSurfaceHeightAt(pos.x, pos.z);
            if (surf !== null) pos.y = surf + 0.25;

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
                    const horizDist = Math.hypot(
                      playerPos.x - snapCenter.x,
                      playerPos.z - snapCenter.z,
                    );
                    if (horizDist <= r && Math.abs(playerPos.y - snapCenter.y) < 3.6) {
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
          enemy.rig.halo.rotation.y -= dt * 1.1;
          if (enemy.hitFlash > 0) {
            enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
            const baseScale = enemy.template.isBoss ? 1.65 : 1.08;
            enemy.rig.root.scale.setScalar(baseScale * (1 + enemy.hitFlash * 0.45));
          } else {
            enemy.rig.root.scale.setScalar(enemy.template.isBoss ? 1.65 : 1.08);
          }
        }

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

      // Spring-damped heroic camera (speed-reactive FOV, portrait iPad framing, terrain avoidance & KeyV close-up)
      const currentHorizSpeed = Math.hypot(playerVel.x, playerVel.z);
      const speedLagDist = isFlying ? Math.min(1.6, currentHorizSpeed * 0.06) : Math.min(0.6, currentHorizSpeed * 0.03);
      const aspect = camera.aspect;
      const portraitFovBoost = aspect < 1 ? Math.min(13, (1 / Math.max(0.5, aspect) - 1) * 17) : 0;
      const portraitDistBoost = aspect < 1 && targetCameraDist > 5.5 ? 1.15 : 0;
      cameraDist = THREE.MathUtils.lerp(
        cameraDist,
        targetCameraDist + portraitDistBoost + speedLagDist,
        Math.min(1, dt * 8),
      );

      const speedFovBoost =
        isFlying || currentHorizSpeed > 13 ? Math.min(8.5, Math.max(0, currentHorizSpeed - 11) * 0.65) : 0;
      const targetFov = 56 + portraitFovBoost + speedFovBoost;
      const nextFov = stepSpring(camFovSpring, targetFov, 55, 10, dt);
      if (Math.abs(camera.fov - nextFov) > 0.05) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }

      if (camShakeTimer > 0) camShakeTimer = Math.max(0, camShakeTimer - dt);
      const shakeOffsetY = camShakeTimer > 0 ? Math.sin(camShakeTimer * 55) * camShakeTimer * 0.55 : 0;

      desiredCamPos.set(
        playerPos.x + Math.sin(cameraYaw) * Math.cos(cameraPitch) * cameraDist,
        playerPos.y + 1.55 + (cameraDist / 8.2) * 0.65 + Math.sin(cameraPitch) * cameraDist,
        playerPos.z + Math.cos(cameraYaw) * Math.cos(cameraPitch) * cameraDist,
      );
      const camGround = getSurfaceHeightAt(desiredCamPos.x, desiredCamPos.z);
      if (camGround !== null && desiredCamPos.y < camGround + 0.85) {
        desiredCamPos.y = camGround + 0.85;
      }

      camera.position.lerp(desiredCamPos, Math.min(1, dt * (isFlying ? 9 : 11)));
      const targetLookY = cameraDist < 5.5 ? 1.55 : 2.8;
      const smoothLookY = stepSpring(camLookYSpring, targetLookY, 75, 12, dt);
      camera.lookAt(playerPos.x, playerPos.y + smoothLookY + shakeOffsetY, playerPos.z);

      telemetryTimer += dt;
      if (telemetryTimer >= 0.25) {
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

      renderFrame(realFrameMs);
      scheduleNextFrame();
    };

    animId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(animId);
      window.clearTimeout(timerId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('resize', onResize);
      resizeObserver?.disconnect();
      for (const ff of fallingFeathers) {
        ff.mat.dispose();
      }
      featherTrailGeo.dispose();
      featherTrailBaseMat.dispose();
      post?.dispose();
      cloudSystem.dispose();
      textures.dispose();
      hdriManager.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [wingStyle, quality, touchInputRef]);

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

  return <div ref={containerRef} className="fixed inset-0 z-0 touch-none cursor-grab active:cursor-grabbing" />;
}
