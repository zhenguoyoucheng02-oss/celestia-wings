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
  createInstancedWorldProps,
  createInteractiveMeadowGrass,
  createLayeredCloudSystem,
  createRainbowArc,
  createSkyBalloon,
  createSkyDome,
  createSkyRingMesh,
  createSkyShrineMesh,
  createVolumetricSunbeams,
  getPlazaRadius,
  getSurfaceHeightAt,
  WORLD_TREES,
  WORLD_WATER_POOLS,
} from '@/game/worldGeometry';
import {
  createHeroCharacter,
  createSculptedPegasus,
  type CharacterArchetype,
  type HeroCharacterRig,
} from '@/game/characterModels';
import {
  computeArticulatedLimbPose,
  computeFootIkOffsets,
  createSpringState,
  detectClimbableWall,
  stepClimbMovement,
  stepSlideMovement,
  stepSpring,
  type LocomotionMode,
} from '@/game/characterPhysics';
import {
  computeBiomechanicalLayer,
  computeHeroFraming,
  createBiomechanicsLayer,
  resolveCameraOcclusion,
  type OcclusionSphere,
} from '@/game/biomechanics';
import { SHARED_SUN_DIR } from '@/game/furShader';
import { createProceduralTextureLibrary } from '@/game/proceduralTextures';
import {
  classifyCastElement,
  createWorldInteractionSystem,
  type InteractionElement,
} from '@/game/worldInteractions';
import {
  createEnemyAiBrain,
  evaluateNpcAi,
  stepEnemyAi,
  triggerEnemyStagger,
  type EnemyAiBrain,
} from '@/game/situationalAi';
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
  vigor?: number;
  locomotionMode?: LocomotionMode;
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
  dofEnabled?: boolean;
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
  brain: EnemyAiBrain;
  alertBadge: THREE.Mesh;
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
  dofEnabled = true,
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
  const dofEnabledRef = useRef(dofEnabled);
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
    dofEnabledRef.current = dofEnabled;
  }, [dofEnabled]);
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
      sunLight.shadow.bias = -0.0004;
      sunLight.shadow.normalBias = 0.03;
      sunLight.shadow.radius = 2.6;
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
    const meadowGrass = createInteractiveMeadowGrass(isSoftwareGpu, quality);
    scene.add(meadowGrass.group);
    const instancedProps = createInstancedWorldProps(textures, isSoftwareGpu, quality);
    scene.add(instancedProps.group);
    const occlusionSpheres: OcclusionSphere[] = WORLD_TREES.map((t) => ({
      x: t.x,
      y: t.y + 3.4,
      z: t.z,
      r: 1.9,
    }));
    const interactions = createWorldInteractionSystem();
    scene.add(interactions.group);
    let playerInSteam = false;
    let playerInUpdraft = false;
    let playerInWater = false;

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
    let isClimbing = false;
    let climbLedgeY = 0;
    let climbWallYaw = 0;
    let climbPhase = 0;
    let slideTimer = 0;
    let slideDirX = 0;
    let slideDirZ = 0;
    let landRecoverTimer = 0;
    let vigor = 1.0;
    let currentLocomotionMode: LocomotionMode = 'idle';
    let walkPhase = 0;
    let prevWalkSin = 0;
    let prevClimbSin = 0;
    let audioEnvTimer = 0;
    let prevPlayerYaw = playerYaw;
    const getPlayerSurface = (): 'marble' | 'grass' | 'water' => {
      if (playerInWater) return 'water';
      for (let i = 0; i < WORLD_ISLANDS.length; i++) {
        const isl = WORLD_ISLANDS[i];
        const d = Math.hypot(playerPos.x - isl.center.x, playerPos.z - isl.center.z);
        if (d <= isl.radius) {
          return d <= getPlazaRadius(isl) ? 'marble' : 'grass';
        }
      }
      return 'marble';
    };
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
    const camLeadXSpring = createSpringState(0);
    const camLeadYSpring = createSpringState(0);
    const camLeadZSpring = createSpringState(0);
    let camShakeTimer = 0;
    const bioLayer = createBiomechanicsLayer();
    let prevHorizSpeed = 0;
    let idleTime = 0;
    let landImpact = 0;
    playerRig.root.position.copy(playerPos);
    playerRig.root.traverse((obj) => {
      obj.frustumCulled = false;
    });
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

      return { def, rig, beacon, anchorX: def.position.x, anchorZ: def.position.z, walkPhase: 0 };
    });

    // Shared crimson alert diamond (!) geometry & material for enemies
    const alertGeo = new THREE.OctahedronGeometry(0.28, 0);
    alertGeo.scale(0.65, 1.55, 0.65);
    const alertMat = new THREE.MeshBasicMaterial({ color: '#f43f5e' });

    // Pro-Grade Fallen Knights & 6-Winged Boss Noctis
    const runtimeEnemies: RuntimeEnemy[] = ENEMY_TEMPLATES.map((template, idx) => {
      const rig = createHeroCharacter({
        archetype: template.isBoss ? 'boss-noctis' : 'enemy',
        textures,
        scale: template.isBoss ? 1.65 : 1.08,
      });
      rig.root.position.set(template.spawn.x, template.spawn.y, template.spawn.z);
      scene.add(rig.root);

      const alertBadge = new THREE.Mesh(alertGeo, alertMat);
      alertBadge.position.set(0, 2.85, 0);
      alertBadge.visible = false;
      rig.root.add(alertBadge);

      return {
        template,
        rig,
        brain: createEnemyAiBrain(idx),
        alertBadge,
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
      elem: InteractionElement = 'physical',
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
          triggerEnemyStagger(enemy.brain, elem);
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

      // Elemental Chemistry Engine reaction around cast origin & forward arc
      const elem = classifyCastElement(effect);
      const rx = interactions.applyElementAt(
        playerPos.x + forward.x * 3.0,
        playerPos.y,
        playerPos.z + forward.z * 3.0,
        Math.min(7.5, Math.max(4.5, effect.range * 0.45)),
        elem,
      );
      if (rx.etherBonus > 0) skyRingCallbackRef.current(rx.etherBonus);
      for (let ev = 0; ev < rx.events.length; ev++) {
        const kind = rx.events[ev];
        if (kind === 'ignite') celestialAudio.playBrazierIgnite();
        else if (kind === 'updraft') celestialAudio.playUpdraftWhoosh();
        else if (kind === 'steam') celestialAudio.playSteamQuench();
        else if (kind === 'tree') celestialAudio.playTreeRustle();
      }
      if (rx.staggerOrigin) {
        damageEnemiesInRadius(
          new THREE.Vector3(rx.staggerOrigin.x, playerPos.y, rx.staggerOrigin.z),
          rx.staggerOrigin.radius,
          18,
          1.2,
        );
      }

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
    let snapCameraOnPlay = true;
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
      const rx = interactions.applyElementAt(playerPos.x, playerPos.y, playerPos.z, 5.2, 'wind');
      if (rx.etherBonus > 0) skyRingCallbackRef.current(rx.etherBonus);
      for (let ev = 0; ev < rx.events.length; ev++) {
        if (rx.events[ev] === 'updraft') celestialAudio.playUpdraftWhoosh();
        else if (rx.events[ev] === 'tree') celestialAudio.playTreeRustle();
      }
      celestialAudio.playWingFlap(1.1);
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
      SHARED_SUN_DIR.value.set(hdriCfg.sunDir[0], hdriCfg.sunDir[1], hdriCfg.sunDir[2]).normalize();
      sunLight.position.set(
        playerPos.x + SHARED_SUN_DIR.value.x * 75,
        playerPos.y + SHARED_SUN_DIR.value.y * 75,
        playerPos.z + SHARED_SUN_DIR.value.z * 75,
      );
      sunLight.target.position.copy(playerPos);
      if (post) {
        post.dofPass.enabled = dofEnabledRef.current;
        post.dofPass.uniforms.uFocusDist.value = cameraDist;
        const bt = post.gradePass.uniforms.uBiomeTint.value as THREE.Vector3;
        if (nearestTheme === 'abyssal' && nearestDistSq < 1900) {
          bt.lerp(new THREE.Vector3(0.92, 0.88, 1.12), dt * 2.5);
        } else if (nearestTheme === 'rainbow' && nearestDistSq < 1900) {
          bt.lerp(new THREE.Vector3(1.04, 0.98, 1.05), dt * 2.5);
        } else if (nearestTheme === 'starlight' && nearestDistSq < 1900) {
          bt.lerp(new THREE.Vector3(0.94, 0.98, 1.08), dt * 2.5);
        } else {
          bt.lerp(new THREE.Vector3(1.0, 1.0, 1.02), dt * 2.5);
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

      // Scroll procedural waterfall & Sacred Spring ripple UVs smoothly
      textures.waterfall.offset.y -= dt * 0.65;
      textures.waterNormal.offset.x += dt * 0.045;
      textures.waterNormal.offset.y -= dt * 0.065;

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
      instancedProps.update(elapsed);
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

      const envState = interactions.update(elapsed, dt, playerPos.x, playerPos.y, playerPos.z, Math.hypot(playerVel.x, playerVel.z));
      playerInUpdraft = envState.inUpdraft;
      playerInSteam = envState.inSteam;
      playerInWater = envState.inWater;
      void playerInWater;
      meadowGrass.update(
        elapsed,
        playerPos,
        interactions.gust.x,
        interactions.gust.y,
        interactions.gust.z,
        interactions.gust.strength,
      );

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

      // Animate Named Angel NPCs with Situational AI (stroll / idle_ponder / greet_player / sky_watch / combat_ward)
      for (let idx = 0; idx < npcEntries.length; idx++) {
        const entry = npcEntries[idx];
        const phase = idx * 1.3;
        const nx = entry.rig.root.position.x;
        const nz = entry.rig.root.position.z;
        let nearestEDist = 999;
        let nearestEX = 0;
        let nearestEZ = 0;
        for (let ei = 0; ei < runtimeEnemies.length; ei++) {
          const en = runtimeEnemies[ei];
          if (!en.alive) continue;
          const ed = Math.hypot(en.rig.root.position.x - nx, en.rig.root.position.z - nz);
          if (ed < nearestEDist) {
            nearestEDist = ed;
            nearestEX = en.rig.root.position.x;
            nearestEZ = en.rig.root.position.z;
          }
        }
        const ai = evaluateNpcAi({
          anchorX: entry.anchorX,
          anchorZ: entry.anchorZ,
          npcX: nx,
          npcY: entry.rig.root.position.y,
          npcZ: nz,
          npcYaw: entry.rig.root.rotation.y,
          playerX: playerPos.x,
          playerY: playerPos.y,
          playerZ: playerPos.z,
          nearestEnemyDist: nearestEDist,
          nearestEnemyX: nearestEX,
          nearestEnemyZ: nearestEZ,
          elapsed,
          phase,
          dt,
        });

        if (ai.walkSpeed > 0.1) {
          const candX = nx + ai.moveX;
          const candZ = nz + ai.moveZ;
          const g = getSurfaceHeightAt(candX, candZ);
          if (g !== null) {
            entry.rig.root.position.x = candX;
            entry.rig.root.position.z = candZ;
            entry.rig.root.position.y = g;
          }
          entry.walkPhase += dt * 4.4;
          const s = Math.sin(entry.walkPhase) * 0.42;
          entry.rig.leftLeg.rotation.x = THREE.MathUtils.lerp(entry.rig.leftLeg.rotation.x, s, dt * 10);
          entry.rig.rightLeg.rotation.x = THREE.MathUtils.lerp(entry.rig.rightLeg.rotation.x, -s, dt * 10);
          entry.rig.leftShin.rotation.x = Math.max(0.06, Math.cos(entry.walkPhase) * 0.35 + 0.2);
          entry.rig.rightShin.rotation.x = Math.max(0.06, -Math.cos(entry.walkPhase) * 0.35 + 0.2);
          entry.rig.leftArm.rotation.x = THREE.MathUtils.lerp(entry.rig.leftArm.rotation.x, -s * 0.65, dt * 10);
          entry.rig.rightArm.rotation.x = THREE.MathUtils.lerp(entry.rig.rightArm.rotation.x, s * 0.65, dt * 10);
        } else {
          entry.rig.leftLeg.rotation.x = THREE.MathUtils.lerp(entry.rig.leftLeg.rotation.x, 0, dt * 8);
          entry.rig.rightLeg.rotation.x = THREE.MathUtils.lerp(entry.rig.rightLeg.rotation.x, 0, dt * 8);
          entry.rig.leftShin.rotation.x = THREE.MathUtils.lerp(entry.rig.leftShin.rotation.x, 0.06, dt * 8);
          entry.rig.rightShin.rotation.x = THREE.MathUtils.lerp(entry.rig.rightShin.rotation.x, 0.06, dt * 8);
          entry.rig.leftArm.rotation.x = THREE.MathUtils.lerp(entry.rig.leftArm.rotation.x, ai.leftShoulderX, dt * 8);
          entry.rig.rightArm.rotation.x = THREE.MathUtils.lerp(entry.rig.rightArm.rotation.x, ai.rightShoulderX, dt * 8);
        }
        entry.rig.rightForearm.rotation.x = THREE.MathUtils.lerp(entry.rig.rightForearm.rotation.x, ai.rightElbowX, dt * 10);

        // Smooth facing turn
        let yawDiff = ai.targetYaw - entry.rig.root.rotation.y;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        entry.rig.root.rotation.y += yawDiff * Math.min(1, dt * 5.0);

        const flap = Math.sin(elapsed * 2.2 + phase) * 0.14;
        entry.rig.bodyGroup.position.y = Math.sin(elapsed * 2.0 + phase) * 0.016;
        entry.rig.leftWing.rotation.y = ai.wingFlare + flap;
        entry.rig.rightWing.rotation.y = -ai.wingFlare - flap;
        entry.rig.leftOuterWing.rotation.z = 0.42;
        entry.rig.rightOuterWing.rotation.z = -0.42;
        entry.rig.leftOuterWing.rotation.y = -0.18;
        entry.rig.rightOuterWing.rotation.y = 0.18;
        if (entry.rig.lowerLeftWing && entry.rig.lowerRightWing) {
          entry.rig.lowerLeftWing.rotation.y = ai.wingFlare + 0.08 + flap * 0.8;
          entry.rig.lowerRightWing.rotation.y = -(ai.wingFlare + 0.08) - flap * 0.8;
        }
        entry.rig.halo.rotation.y += dt * 0.65;
        entry.rig.halo.position.y = 2.26 + Math.sin(elapsed * 2.6 + phase) * 0.04;
        const npcWind = Math.sin(elapsed * 1.7 + phase) * 0.07 + Math.sin(elapsed * 3.4) * 0.025;
        entry.rig.hairBack.rotation.x = 0.06 + npcWind;
        entry.rig.capePivot.rotation.x = 0.12 + npcWind * 0.9;
        if (entry.rig.orbitProp) entry.rig.orbitProp.rotation.y += dt * 0.9;

        const blinkCycle = (elapsed + idx * 1.1) % 3.8;
        entry.rig.setBlinking(blinkCycle > 3.66);
        entry.rig.setExpression(ai.expression);
        entry.rig.headGroup.rotation.x = THREE.MathUtils.lerp(entry.rig.headGroup.rotation.x, ai.headPitch, dt * 4.5);
        entry.beacon.position.set(entry.rig.root.position.x, entry.rig.root.position.y + 4.35, entry.rig.root.position.z);
        entry.beacon.visible = entry.def.chapterTrigger === storyChapterRef.current;
      }

      // Showcase Cinematic Orbit
      if (modeRef.current === 'showcase') {
        snapCameraOnPlay = true;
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
        const curGroundSpeed = Math.hypot(playerVel.x, playerVel.z);

        // Trigger sprint Celestial Slide on descendHeld (C / Ctrl / L1) when moving swiftly on ground
        if (descendHeld && isGrounded && slideTimer <= 0 && curGroundSpeed > 5.5 && vigor > 0.14) {
          slideTimer = 0.65;
          slideDirX = moveDir.lengthSq() > 0.01 ? moveDir.x : Math.sin(playerYaw);
          slideDirZ = moveDir.lengthSq() > 0.01 ? moveDir.z : Math.cos(playerYaw);
          const sLen = Math.hypot(slideDirX, slideDirZ) || 1;
          slideDirX /= sLen;
          slideDirZ /= sLen;
          vigor = Math.max(0, vigor - 0.14);
          celestialAudio.playSlide(getPlayerSurface());
        }

        // Check wall climbing latch when pushing into a raised island cliff/plinth
        if (!isClimbing && !jumpHeld && slideTimer <= 0 && moveDir.lengthSq() > 0.05 && vigor > 0.08) {
          const climbCheck = detectClimbableWall(
            playerPos.x,
            playerPos.y,
            playerPos.z,
            moveDir.x,
            moveDir.z,
            getSurfaceHeightAt,
          );
          if (climbCheck.canClimb && playerPos.y < climbCheck.ledgeTopY - 0.45) {
            isClimbing = true;
            isFlying = false;
            isGrounded = false;
            climbLedgeY = climbCheck.ledgeTopY;
            climbWallYaw = climbCheck.wallYaw;
          }
        }

        if (isClimbing) {
          if (jumpHeld) {
            // Wall-kick jump into soaring flight
            isClimbing = false;
            isFlying = true;
            playerVel.y = 12.2;
            playerVel.x = -Math.sin(climbWallYaw) * 6;
            playerVel.z = -Math.cos(climbWallYaw) * 6;
            celestialAudio.playWingFlap();
          } else if (descendHeld) {
            isClimbing = false;
          } else {
            const climbStep = stepClimbMovement(playerPos.y, climbLedgeY, Math.max(0, len), vigor, dt);
            playerPos.y = climbStep.nextY;
            vigor = climbStep.nextVigor;
            climbPhase += climbStep.climbPhaseDelta;
            playerYaw = climbWallYaw;
            playerVel.set(0, 0, 0);
            if (climbStep.vaulted) {
              isClimbing = false;
              isGrounded = true;
              playerPos.x += Math.sin(climbWallYaw) * 1.15;
              playerPos.z += Math.cos(climbWallYaw) * 1.15;
            } else if (climbStep.exhausted) {
              isClimbing = false;
            }
          }
        } else if (slideTimer > 0) {
          const slide = stepSlideMovement(slideTimer, curGroundSpeed, dt);
          slideTimer = slide.remainingTimer;
          playerVel.x = slideDirX * slide.speed;
          playerVel.z = slideDirZ * slide.speed;
          playerYaw = Math.atan2(slideDirX, slideDirZ);
          playerPos.addScaledVector(playerVel, dt);
        } else {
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
              const lift = vigor > 0.02 ? 26 : 12;
              playerVel.y = Math.min(13.0, playerVel.y + lift * dt);
              vigor = Math.max(0, vigor - 0.09 * dt);
            }
          } else if (descendHeld && !isGrounded) {
            playerVel.y = Math.max(-16, playerVel.y - 24 * dt);
          } else {
            const gravity = isFlying && len > 0.2 ? -6.0 : -20.5;
            playerVel.y = Math.max(isFlying ? -4.5 : -24, playerVel.y + gravity * dt);
          }

          playerPos.addScaledVector(playerVel, dt);
        }

        const distFromOrigin = Math.hypot(playerPos.x, playerPos.z);
        if (distFromOrigin > 135) {
          const factor = 135 / distFromOrigin;
          playerPos.x *= factor;
          playerPos.z *= factor;
        }
        playerPos.y = Math.min(62, playerPos.y);

        if (!isClimbing) {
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
        }

        if (playerInUpdraft) {
          playerVel.y = Math.max(playerVel.y, 14.5);
          isGrounded = false;
          isFlying = true;
          vigor = Math.min(1, vigor + 0.38 * dt);
        }

        if (isGrounded && slideTimer <= 0) {
          vigor = Math.min(1, vigor + 0.45 * dt);
        } else if (isFlying && !jumpHeld) {
          vigor = Math.min(1, vigor + 0.08 * dt);
        }

        if (playerPos.y < -18) {
          playerPos.y = -18;
          playerVel.y = 22;
          isFlying = true;
          isClimbing = false;
          vigor = Math.max(vigor, 0.5);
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

        // Full Articulated Multi-Joint Protagonist Animation (Knees, Elbows, 2-Segment Folding Wings, Expressions, Climb/Slide)
        if (!wasGrounded && isGrounded) {
          landingSquashSpring.velocity = -2.4;
          landRecoverTimer = 0.18;
          camShakeTimer = 0.16;
          celestialAudio.playLanding(getPlayerSurface(), Math.abs(playerVel.y) + 8);
        }
        wasGrounded = isGrounded;
        landRecoverTimer = Math.max(0, landRecoverTimer - dt);

        if (isClimbing) currentLocomotionMode = 'climb';
        else if (slideTimer > 0) currentLocomotionMode = 'slide';
        else if (isFlying) currentLocomotionMode = 'fly';
        else if (!isGrounded) currentLocomotionMode = 'jump';
        else if (landRecoverTimer > 0) currentLocomotionMode = 'land';
        else if (horizSpeed > 6.5) currentLocomotionMode = 'run';
        else if (horizSpeed > 0.6) currentLocomotionMode = 'walk';
        else currentLocomotionMode = 'idle';

        if (!isFlying && !isClimbing && slideTimer <= 0 && horizSpeed > 0.6) {
          const runBlend = Math.min(1, Math.max(0, (horizSpeed - 6) / 9));
          walkPhase += dt * horizSpeed * (0.9 + runBlend * 0.12);
          const curSin = Math.sin(walkPhase);
          if ((prevWalkSin <= 0 && curSin > 0) || (prevWalkSin >= 0 && curSin < 0)) {
            celestialAudio.playFootstep(getPlayerSurface(), horizSpeed > 6.5);
          }
          prevWalkSin = curSin;
        }
        if (isClimbing) {
          const curCSin = Math.sin(climbPhase);
          if ((prevClimbSin <= 0 && curCSin > 0) || (prevClimbSin >= 0 && curCSin < 0)) {
            celestialAudio.playClimbStep();
          }
          prevClimbSin = curCSin;
        }

        // Throttled 15Hz zero-GC spatial environment audio bus update
        audioEnvTimer -= dt;
        if (audioEnvTimer <= 0) {
          audioEnvTimer = 0.07;
          let nearestWaterDist = 999;
          for (let wi = 0; wi < WORLD_WATER_POOLS.length; wi++) {
            const p = WORLD_WATER_POOLS[wi];
            const wd = Math.hypot(playerPos.x - p.centerX, playerPos.z - p.centerZ) - p.radius;
            if (wd < nearestWaterDist) nearestWaterDist = Math.max(0, wd);
          }
          let inCombat = false;
          for (let ei = 0; ei < runtimeEnemies.length; ei++) {
            const e = runtimeEnemies[ei];
            if (e.alive && e.brain.state !== 'patrol') {
              inCombat = true;
              break;
            }
          }
          celestialAudio.updateEnvironmentAudio({
            speed: Math.hypot(playerVel.x, playerVel.z),
            altitude: playerPos.y,
            isFlying,
            nearestWaterDist,
            biome: nearestTheme,
            skyMood: skyMoodRef.current,
            inCombat,
          });
        }

        const speedRatio = Math.min(1, horizSpeed / 14);
        const slideProgress = slideTimer > 0 ? 1 - slideTimer / 0.65 : 0;
        const pose = computeArticulatedLimbPose(
          currentLocomotionMode,
          elapsed,
          walkPhase,
          speedRatio,
          playerVel.y,
          climbPhase,
          slideProgress,
          jumpHeld,
        );

        let yawDelta = playerYaw - prevPlayerYaw;
        while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
        while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
        prevPlayerYaw = playerYaw;

        const forwardAccel = (horizSpeed - prevHorizSpeed) / Math.max(0.005, dt);
        prevHorizSpeed = horizSpeed;
        if (currentLocomotionMode === 'idle') {
          idleTime += dt;
        } else {
          idleTime = 0;
        }
        if (currentLocomotionMode === 'land') {
          landImpact = Math.max(landImpact, Math.min(1, Math.abs(playerVel.y) / 14 + 0.35));
        } else {
          landImpact = Math.max(0, landImpact - dt * 4);
        }

        computeBiomechanicalLayer(
          {
            mode: currentLocomotionMode,
            elapsed,
            walkPhase,
            speedRatio,
            forwardAccel,
            turnRate: yawDelta / Math.max(0.005, dt),
            verticalVel: playerVel.y,
            landImpact,
            idleTime,
          },
          bioLayer,
        );

        const squashY = stepSpring(landingSquashSpring, 0, 140, 12, dt);
        const turnRoll = stepSpring(
          turnRollSpring,
          isClimbing ? 0 : Math.max(-0.34, Math.min(0.34, -yawDelta * (isFlying ? 4.5 : 1.6))),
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

        const pGroundY = getSurfaceHeightAt(playerPos.x, playerPos.z);
        const altAboveGround = pGroundY !== null ? Math.max(0, playerPos.y - pGroundY) : 12;
        const shadowFade = Math.max(0.08, 1 - altAboveGround / 8.5);
        playerRig.contactShadow.position.y = pGroundY !== null ? pGroundY - playerPos.y + 0.03 : 0.03;
        playerRig.contactShadow.scale.setScalar(1 + Math.min(0.9, altAboveGround * 0.12));
        (playerRig.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.78 * shadowFade;

        const blendRate = Math.min(1, dt * 12);
        const nextLeftHipX = THREE.MathUtils.lerp(playerRig.leftLeg.rotation.x, pose.leftHipX + bioLayer.leftHipAdd, blendRate);
        const nextRightHipX = THREE.MathUtils.lerp(playerRig.rightLeg.rotation.x, pose.rightHipX + bioLayer.rightHipAdd, blendRate);
        const nextLeftKneeX = THREE.MathUtils.lerp(playerRig.leftShin.rotation.x, pose.leftKneeX + bioLayer.leftKneeAdd + Math.max(0, -squashY * 0.8), blendRate);
        const nextRightKneeX = THREE.MathUtils.lerp(playerRig.rightShin.rotation.x, pose.rightKneeX + bioLayer.rightKneeAdd + Math.max(0, -squashY * 0.8), blendRate);

        playerRig.leftLeg.rotation.x = nextLeftHipX;
        playerRig.rightLeg.rotation.x = nextRightHipX;
        playerRig.leftLeg.rotation.z = THREE.MathUtils.lerp(playerRig.leftLeg.rotation.z, bioLayer.leftHipZ, blendRate);
        playerRig.rightLeg.rotation.z = THREE.MathUtils.lerp(playerRig.rightLeg.rotation.z, bioLayer.rightHipZ, blendRate);
        playerRig.leftShin.rotation.x = nextLeftKneeX;
        playerRig.rightShin.rotation.x = nextRightKneeX;

        const groundCompL = isGrounded ? -(nextLeftHipX + nextLeftKneeX) * 0.65 : 0;
        const groundCompR = isGrounded ? -(nextRightHipX + nextRightKneeX) * 0.65 : 0;
        playerRig.leftFoot.rotation.x = THREE.MathUtils.lerp(playerRig.leftFoot.rotation.x, groundCompL + bioLayer.leftAnkleX, blendRate);
        playerRig.rightFoot.rotation.x = THREE.MathUtils.lerp(playerRig.rightFoot.rotation.x, groundCompR + bioLayer.rightAnkleX, blendRate);

        playerRig.leftArm.rotation.x = THREE.MathUtils.lerp(playerRig.leftArm.rotation.x, pose.leftShoulderX, blendRate);
        playerRig.rightArm.rotation.x = THREE.MathUtils.lerp(playerRig.rightArm.rotation.x, pose.rightShoulderX, blendRate);
        playerRig.leftArm.rotation.z = THREE.MathUtils.lerp(playerRig.leftArm.rotation.z, 0.14 + bioLayer.leftArmZ, blendRate);
        playerRig.rightArm.rotation.z = THREE.MathUtils.lerp(playerRig.rightArm.rotation.z, -0.14 + bioLayer.rightArmZ, blendRate);
        playerRig.leftForearm.rotation.x = THREE.MathUtils.lerp(playerRig.leftForearm.rotation.x, pose.leftElbowX, blendRate);
        playerRig.rightForearm.rotation.x = THREE.MathUtils.lerp(playerRig.rightForearm.rotation.x, pose.rightElbowX, blendRate);

        playerRig.bodyGroup.rotation.x = THREE.MathUtils.lerp(playerRig.bodyGroup.rotation.x, pose.bodyPitch * 0.4, blendRate);
        playerRig.bodyGroup.rotation.y = THREE.MathUtils.lerp(playerRig.bodyGroup.rotation.y, bioLayer.pelvisYaw, blendRate);
        playerRig.bodyGroup.rotation.z = THREE.MathUtils.lerp(playerRig.bodyGroup.rotation.z, bioLayer.pelvisRoll + turnRoll * 0.5, blendRate);
        playerRig.bodyGroup.position.x = THREE.MathUtils.lerp(playerRig.bodyGroup.position.x, bioLayer.pelvisSwayX, blendRate);

        playerRig.spine.rotation.x = THREE.MathUtils.lerp(playerRig.spine.rotation.x, pose.bodyPitch * 0.6 + bioLayer.spinePitch, blendRate);
        playerRig.spine.rotation.y = THREE.MathUtils.lerp(playerRig.spine.rotation.y, bioLayer.spineYaw, blendRate);
        playerRig.spine.rotation.z = THREE.MathUtils.lerp(playerRig.spine.rotation.z, bioLayer.spineRoll + turnRoll * 0.5, blendRate);
        playerRig.spine.scale.set(bioLayer.breath, 1, bioLayer.breath);

        // Per-Foot Ground IK when grounded & not sliding
        let ikPelvis = 0;
        let ikLeftLeg = 0;
        let ikRightLeg = 0;
        if (isGrounded && slideTimer <= 0 && horizSpeed < 12) {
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
          pose.bodyBob + bioLayer.pelvisDrop + squashY * 0.14 + ikPelvis,
          Math.min(1, dt * 14),
        );
        playerRig.leftLeg.position.y = THREE.MathUtils.lerp(playerRig.leftLeg.position.y, 0.94 + ikLeftLeg, dt * 14);
        playerRig.rightLeg.position.y = THREE.MathUtils.lerp(playerRig.rightLeg.position.y, 0.94 + ikRightLeg, dt * 14);

        // Spring-Physics Hair, Cape & 2-Segment Folding Avian Wings
        const windGust = Math.sin(elapsed * 1.45) * 0.055 + Math.sin(elapsed * 3.3) * 0.025;
        const speedLift = Math.min(0.68, horizSpeed * 0.028) + Math.max(-0.12, Math.min(0.24, -playerVel.y * 0.015));
        const capeAngle = stepSpring(capeSpring, 0.14 + speedLift + windGust, 75, 8.5, dt);
        const hairAngle = stepSpring(hairSpring, 0.06 + speedLift * 0.72 + windGust * 0.85, 95, 9.5, dt);
        playerRig.capePivot.rotation.x = capeAngle;
        playerRig.capePivot.rotation.z = turnRoll * 0.65;
        playerRig.hairBack.rotation.x = hairAngle;
        playerRig.hairBack.rotation.z = turnRoll * 0.5;

        const wingOpen = stepSpring(wingOpenSpring, pose.innerWingOpen + bioLayer.wingStretch - squashY * 0.22, 80, 10, dt);
        playerRig.leftWing.rotation.y = wingOpen + pose.innerWingFlap;
        playerRig.rightWing.rotation.y = -wingOpen - pose.innerWingFlap;
        playerRig.leftWing.rotation.z = (isFlying ? 0.16 + pose.innerWingFlap * 0.45 : -0.05) + turnRoll * 0.3;
        playerRig.rightWing.rotation.z = (isFlying ? -0.16 - pose.innerWingFlap * 0.45 : 0.05) + turnRoll * 0.3;

        // Outer wrist pinion fold + aerodynamic flap whip lag
        const outerTotal = pose.outerWingFold + pose.outerWingWhip;
        playerRig.leftOuterWing.rotation.z = THREE.MathUtils.lerp(playerRig.leftOuterWing.rotation.z, -outerTotal, blendRate);
        playerRig.rightOuterWing.rotation.z = THREE.MathUtils.lerp(playerRig.rightOuterWing.rotation.z, outerTotal, blendRate);
        playerRig.leftOuterWing.rotation.y = THREE.MathUtils.lerp(playerRig.leftOuterWing.rotation.y, -Math.max(0, -pose.outerWingFold) * 0.36, blendRate);
        playerRig.rightOuterWing.rotation.y = THREE.MathUtils.lerp(playerRig.rightOuterWing.rotation.y, Math.max(0, -pose.outerWingFold) * 0.36, blendRate);

        // Situational Facial Expression, Blinking & Gaze Tracking
        blinkTimer -= dt;
        if (blinkTimer <= -0.13) {
          blinkTimer = 3.1 + Math.random() * 1.4;
        }
        playerRig.setBlinking(blinkTimer < 0);

        let closestNpcDistSq = 81; // 9m
        let targetGazeYaw = Math.max(-0.4, Math.min(0.4, yawDelta * 3.5)) + bioLayer.headYawOffset;
        let targetGazePitch = (isFlying ? -0.12 : isClimbing ? -0.35 : Math.sin(elapsed * 1.3) * 0.03) + bioLayer.neckPitch;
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
        playerRig.setExpression(
          isClimbing || slideTimer > 0 || speedBuffTimer > 0
            ? 'focused'
            : closestNpcDistSq < 36
              ? 'joyful'
              : 'serene',
        );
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

          const stepAi = stepEnemyAi(enemy.brain, {
            posX: pos.x,
            posZ: pos.z,
            spawnX: enemy.template.spawn.x,
            spawnZ: enemy.template.spawn.z,
            patrolRadius: enemy.template.patrolRadius,
            patrolPhase: enemy.patrolPhase,
            playerX: playerPos.x,
            playerZ: playerPos.z,
            baseSpeed: enemy.template.speed,
            baseAggroRange: enemy.template.isBoss ? 25 : 16,
            playerInSteam,
            dt: dt * enemyTimeScale,
          });

          pos.x += stepAi.moveX;
          pos.z += stepAi.moveZ;
          const surf = getSurfaceHeightAt(pos.x, pos.z);
          if (surf !== null && enemy.brain.state !== 'patrol') {
            pos.y = surf + 0.25;
          } else if (enemy.brain.state === 'patrol') {
            pos.y = enemy.template.spawn.y + Math.sin(enemy.patrolPhase * 2.3) * 0.45;
          }
          enemy.rig.root.rotation.y = stepAi.targetYaw;
          enemy.alertBadge.visible = stepAi.showAlertMark;
          enemy.rig.rightArm.rotation.x = THREE.MathUtils.lerp(enemy.rig.rightArm.rotation.x, stepAi.rightShoulderX, dt * 11);
          enemy.rig.rightForearm.rotation.x = THREE.MathUtils.lerp(enemy.rig.rightForearm.rotation.x, stepAi.rightElbowX, dt * 11);
          enemy.rig.bodyGroup.rotation.x = THREE.MathUtils.lerp(enemy.rig.bodyGroup.rotation.x, stepAi.bodyPitch, dt * 10);

          if (stepAi.burnTickDamage > 0) {
            enemy.hp = Math.max(1, enemy.hp - stepAi.burnTickDamage);
          }

          if (stepAi.dealMeleeStrike && Math.abs(playerPos.y - pos.y) < 3.6) {
            const dmg =
              shieldTimer > 0
                ? Math.max(2, Math.round(enemy.template.attackDamage * 0.35))
                : enemy.template.attackDamage;
            playerDamageCallbackRef.current(dmg);
            celestialAudio.playHit();
          }

          if (enemy.template.isBoss && enemy.brain.state !== 'patrol' && enemy.brain.state !== 'stagger') {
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

          const eFlap = Math.sin(elapsed * 4.5 + enemy.patrolPhase) * 0.32;
          enemy.rig.leftWing.rotation.y = (stepAi.windupGlow > 0.5 ? 0.1 : 0.25) + eFlap;
          enemy.rig.rightWing.rotation.y = -(stepAi.windupGlow > 0.5 ? 0.1 : 0.25) - eFlap;
          enemy.rig.leftOuterWing.rotation.z = 0.32 + eFlap * 0.35;
          enemy.rig.rightOuterWing.rotation.z = -0.32 - eFlap * 0.35;
          enemy.rig.leftOuterWing.rotation.y = -0.18;
          enemy.rig.rightOuterWing.rotation.y = 0.18;
          enemy.rig.halo.rotation.y -= dt * (1.1 + stepAi.windupGlow * 3.0);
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

      const camRelY = 1.55 + (cameraDist / 8.2) * 0.65 + Math.sin(cameraPitch) * cameraDist;
      desiredCamPos.set(
        playerPos.x + Math.sin(cameraYaw) * Math.cos(cameraPitch) * cameraDist,
        playerPos.y + camRelY,
        playerPos.z + Math.cos(cameraYaw) * Math.cos(cameraPitch) * cameraDist,
      );
      const camGround = getSurfaceHeightAt(desiredCamPos.x, desiredCamPos.z);
      if (camGround !== null && desiredCamPos.y < camGround + 0.85) {
        desiredCamPos.y = camGround + 0.85;
      }
      const occScale = resolveCameraOcclusion(
        playerPos.x,
        playerPos.y + 1.35,
        playerPos.z,
        desiredCamPos.x,
        desiredCamPos.y,
        desiredCamPos.z,
        occlusionSpheres,
      );
      if (occScale < 0.99) {
        desiredCamPos.set(
          playerPos.x + (desiredCamPos.x - playerPos.x) * occScale,
          playerPos.y + 1.35 + (desiredCamPos.y - (playerPos.y + 1.35)) * occScale,
          playerPos.z + (desiredCamPos.z - playerPos.z) * occScale,
        );
      }

      if (snapCameraOnPlay) {
        camera.position.copy(desiredCamPos);
        snapCameraOnPlay = false;
      } else {
        camera.position.lerp(desiredCamPos, Math.min(1, dt * (isFlying ? 9 : 11)));
      }
      const framing = computeHeroFraming({
        aspect,
        cameraDist: Math.max(2.5, cameraDist * occScale),
        fovDeg: camera.fov,
        cameraHeight: desiredCamPos.y - playerPos.y,
        hudBottomFrac: aspect < 1 ? 0.22 : 0.14,
      });
      const targetLookY = cameraDist < 5.5 ? 1.45 : framing.lookHeight;
      const smoothLookY = stepSpring(camLookYSpring, targetLookY, 75, 12, dt);
      const leadScale = cameraDist < 5.2 ? 0 : 1;
      let targetLeadX = Math.max(-1.35, Math.min(1.35, playerVel.x * 0.085)) * leadScale;
      let targetLeadZ = Math.max(-1.35, Math.min(1.35, playerVel.z * 0.085)) * leadScale;
      const targetLeadY = Math.max(-0.75, Math.min(0.6, playerVel.y * 0.045)) * leadScale;
      if (leadScale > 0) {
        let bestEnemyDist = 18;
        let focusEnemy: RuntimeEnemy | null = null;
        for (let ei = 0; ei < runtimeEnemies.length; ei++) {
          const e = runtimeEnemies[ei];
          if (!e.alive) continue;
          const d = e.rig.root.position.distanceTo(playerPos);
          if (d < bestEnemyDist) {
            bestEnemyDist = d;
            focusEnemy = e;
          }
        }
        if (focusEnemy) {
          targetLeadX += Math.max(-1.4, Math.min(1.4, (focusEnemy.rig.root.position.x - playerPos.x) * 0.16));
          targetLeadZ += Math.max(-1.4, Math.min(1.4, (focusEnemy.rig.root.position.z - playerPos.z) * 0.16));
        }
      }
      const leadX = stepSpring(camLeadXSpring, targetLeadX, 45, 9, dt);
      const leadY = stepSpring(camLeadYSpring, targetLeadY, 45, 9, dt);
      const leadZ = stepSpring(camLeadZSpring, targetLeadZ, 45, 9, dt);
      camera.lookAt(
        playerPos.x + leadX,
        playerPos.y + smoothLookY + leadY + shakeOffsetY,
        playerPos.z + leadZ,
      );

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
          vigor,
          locomotionMode: currentLocomotionMode,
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
      meadowGrass.dispose();
      instancedProps.dispose();
      interactions.dispose();
      alertGeo.dispose();
      alertMat.dispose();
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
