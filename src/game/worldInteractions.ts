import * as THREE from 'three';
import type { CastEffectDescriptor } from './progression';
import { WORLD_TREES, getWaterPoolAt } from './worldGeometry';

export type InteractionElement = 'fire' | 'wind' | 'water' | 'light' | 'physical';
export type BrazierState = 'unlit' | 'lit' | 'updraft' | 'steaming';

export interface BrazierRuntime {
  id: string;
  x: number;
  y: number;
  z: number;
  state: BrazierState;
  timer: number;
}

export interface ResonanceCrystalRuntime {
  id: string;
  x: number;
  y: number;
  z: number;
  chargeTimer: number;
  cooldownTimer: number;
  ringProgress: number;
}

export interface GustWave {
  x: number;
  y: number;
  z: number;
  strength: number;
}

/**
 * Classifies any ability cast into systemic Chemistry Engine elements
 * driving braziers, updrafts, steam stealth, grass waves, and resonance crystals.
 */
export function classifyCastElement(effect: CastEffectDescriptor): InteractionElement {
  const id = effect.abilityId.toLowerCase();
  const name = effect.name.toLowerCase();

  if (
    id.includes('fire') ||
    id.includes('flame') ||
    id.includes('solar') ||
    id.includes('flare') ||
    id.includes('ember') ||
    id.includes('phoenix') ||
    id.includes('meteor') ||
    id.includes('sun') ||
    name.includes('炎') ||
    name.includes('太陽') ||
    name.includes('熾')
  ) {
    return 'fire';
  }
  if (
    id.includes('frost') ||
    id.includes('ice') ||
    id.includes('aqua') ||
    id.includes('tide') ||
    id.includes('rain') ||
    id.includes('dew') ||
    id.includes('water') ||
    id.includes('heal') ||
    name.includes('氷') ||
    name.includes('水') ||
    name.includes('癒')
  ) {
    return 'water';
  }
  if (
    effect.category === 'wings' ||
    id.includes('wind') ||
    id.includes('gust') ||
    id.includes('zephyr') ||
    id.includes('gale') ||
    id.includes('tempest') ||
    name.includes('風') ||
    name.includes('疾')
  ) {
    return 'wind';
  }
  if (effect.category === 'radiant' || effect.category === 'divine' || effect.category === 'seraphic') {
    return 'light';
  }
  if (effect.category === 'elemental') {
    return 'fire';
  }
  return 'physical';
}

export const INITIAL_BRAZIERS: ReadonlyArray<{
  id: string;
  x: number;
  y: number;
  z: number;
  initialState: BrazierState;
}> = [
  { id: 'citadel-west', x: -6.8, y: 0.2, z: 10.5, initialState: 'lit' },
  { id: 'citadel-east', x: 6.8, y: 0.2, z: 10.5, initialState: 'unlit' },
  { id: 'citadel-south', x: -11.8, y: 0.2, z: 19.2, initialState: 'lit' },
  { id: 'waterfall-west', x: -58.5, y: 4.2, z: -10.5, initialState: 'lit' },
  { id: 'waterfall-east', x: -69.5, y: 4.2, z: -17.5, initialState: 'unlit' },
  { id: 'rainbow-north', x: 61.5, y: 9.2, z: -18.5, initialState: 'lit' },
  { id: 'rainbow-south', x: 70.5, y: 9.2, z: -26.5, initialState: 'unlit' },
  { id: 'crystal-main', x: 42.5, y: 13.2, z: 58.0, initialState: 'lit' },
  { id: 'islet-north-brazier', x: 4.0, y: 12.2, z: -52.5, initialState: 'unlit' },
  { id: 'abyssal-gate', x: -48.0, y: 18.2, z: 59.0, initialState: 'lit' },
];

export const INITIAL_RESONANCE_CRYSTALS: ReadonlyArray<{
  id: string;
  x: number;
  y: number;
  z: number;
}> = [
  { id: 'res-citadel-e', x: 11.2, y: 0.2, z: 16.5 },
  { id: 'res-citadel-w', x: -12.6, y: 0.2, z: 6.5 },
  { id: 'res-waterfall', x: -64.0, y: 4.2, z: -4.5 },
  { id: 'res-rainbow', x: 68.5, y: 9.2, z: -14.0 },
  { id: 'res-crystal', x: 51.0, y: 13.2, z: 64.5 },
  { id: 'res-islet-e', x: 42.0, y: 6.2, z: 18.0 },
  { id: 'res-islet-w', x: -44.0, y: 11.2, z: 26.0 },
  { id: 'res-abyssal', x: -55.5, y: 18.2, z: 61.0 },
];

export interface BrazierInteractionResult {
  changed: boolean;
  newState: BrazierState;
  etherBonus: number;
  event: 'none' | 'ignite' | 'updraft' | 'steam';
}

/**
 * Pure state machine applying elemental chemistry to a Sacred Brazier.
 */
export function interactBrazier(
  brazier: BrazierRuntime,
  element: InteractionElement,
): BrazierInteractionResult {
  if (brazier.state === 'unlit' && (element === 'fire' || element === 'light')) {
    brazier.state = 'lit';
    brazier.timer = 0;
    return { changed: true, newState: 'lit', etherBonus: 10, event: 'ignite' };
  }
  if (brazier.state === 'lit' && element === 'wind') {
    brazier.state = 'updraft';
    brazier.timer = 14.0;
    return { changed: true, newState: 'updraft', etherBonus: 8, event: 'updraft' };
  }
  if (brazier.state === 'updraft' && element === 'wind') {
    brazier.timer = 14.0;
    return { changed: true, newState: 'updraft', etherBonus: 0, event: 'updraft' };
  }
  if ((brazier.state === 'lit' || brazier.state === 'updraft') && element === 'water') {
    brazier.state = 'steaming';
    brazier.timer = 5.5;
    return { changed: true, newState: 'steaming', etherBonus: 6, event: 'steam' };
  }
  return { changed: false, newState: brazier.state, etherBonus: 0, event: 'none' };
}

export function stepBraziers(braziers: BrazierRuntime[], dt: number): void {
  for (let i = 0; i < braziers.length; i++) {
    const b = braziers[i];
    if (b.state === 'updraft') {
      b.timer -= dt;
      if (b.timer <= 0) {
        b.state = 'lit';
        b.timer = 0;
      }
    } else if (b.state === 'steaming') {
      b.timer -= dt;
      if (b.timer <= 0) {
        b.state = 'unlit';
        b.timer = 0;
      }
    }
  }
}

export function getUpdraftLiftAt(
  braziers: readonly BrazierRuntime[],
  x: number,
  y: number,
  z: number,
): boolean {
  for (let i = 0; i < braziers.length; i++) {
    const b = braziers[i];
    if (b.state !== 'updraft') continue;
    const h = y - b.y;
    if (h >= -0.6 && h <= 18.0 && Math.hypot(x - b.x, z - b.z) <= 3.5) {
      return true;
    }
  }
  return false;
}

export function isStealthSteamAt(
  braziers: readonly BrazierRuntime[],
  x: number,
  y: number,
  z: number,
): boolean {
  for (let i = 0; i < braziers.length; i++) {
    const b = braziers[i];
    if (b.state !== 'steaming') continue;
    if (Math.abs(y - b.y) <= 4.5 && Math.hypot(x - b.x, z - b.z) <= 8.5) {
      return true;
    }
  }
  return false;
}

export interface CrystalTriggerResult {
  triggered: boolean;
  etherBonus: number;
  staggerRadius: number;
}

export function triggerResonanceCrystal(
  crystal: ResonanceCrystalRuntime,
  element: InteractionElement,
): CrystalTriggerResult {
  if (crystal.cooldownTimer > 0) {
    return { triggered: false, etherBonus: 0, staggerRadius: 0 };
  }
  if (element === 'light' || element === 'physical' || element === 'wind') {
    crystal.chargeTimer = 12.0;
    crystal.cooldownTimer = 6.0;
    crystal.ringProgress = 0.01;
    return { triggered: true, etherBonus: 18, staggerRadius: 8.5 };
  }
  return { triggered: false, etherBonus: 0, staggerRadius: 0 };
}

export function stepResonanceCrystals(crystals: ResonanceCrystalRuntime[], dt: number): void {
  for (let i = 0; i < crystals.length; i++) {
    const c = crystals[i];
    if (c.chargeTimer > 0) c.chargeTimer = Math.max(0, c.chargeTimer - dt);
    if (c.cooldownTimer > 0) c.cooldownTimer = Math.max(0, c.cooldownTimer - dt);
    if (c.ringProgress > 0) {
      c.ringProgress += dt * 0.9;
      if (c.ringProgress >= 1) c.ringProgress = 0;
    }
  }
}

interface RippleSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  active: boolean;
}

interface LeafSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  active: boolean;
}

interface SteamSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vy: number;
  life: number;
  maxLife: number;
  active: boolean;
}

export interface WorldInteractionSystem {
  group: THREE.Group;
  braziers: BrazierRuntime[];
  crystals: ResonanceCrystalRuntime[];
  gust: GustWave;
  applyElementAt: (
    x: number,
    y: number,
    z: number,
    radius: number,
    element: InteractionElement,
  ) => {
    etherBonus: number;
    events: Array<'ignite' | 'updraft' | 'steam' | 'crystal' | 'tree'>;
    staggerOrigin: { x: number; z: number; radius: number } | null;
  };
  spawnWaterRipple: (x: number, y: number, z: number, scaleBoost?: number) => void;
  shakeNearbyTrees: (x: number, y: number, z: number, radius: number) => boolean;
  triggerGust: (x: number, y: number, z: number, strength: number) => void;
  update: (elapsed: number, dt: number, playerX: number, playerY: number, playerZ: number, horizSpeed: number) => {
    inUpdraft: boolean;
    inSteam: boolean;
    inWater: boolean;
  };
  dispose: () => void;
}

export function createWorldInteractionSystem(): WorldInteractionSystem {
  const group = new THREE.Group();
  const braziers: BrazierRuntime[] = INITIAL_BRAZIERS.map((d) => ({
    id: d.id,
    x: d.x,
    y: d.y,
    z: d.z,
    state: d.initialState,
    timer: 0,
  }));
  const crystals: ResonanceCrystalRuntime[] = INITIAL_RESONANCE_CRYSTALS.map((d) => ({
    id: d.id,
    x: d.x,
    y: d.y,
    z: d.z,
    chargeTimer: 0,
    cooldownTimer: 0,
    ringProgress: 0,
  }));
  const gust: GustWave = { x: 0, y: -100, z: 0, strength: 0 };

  const disposables: Array<{ dispose: () => void }> = [];

  const goldMat = new THREE.MeshStandardMaterial({
    color: '#d9a441',
    metalness: 0.85,
    roughness: 0.25,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#e6dfd1',
    roughness: 0.65,
  });
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: '#fb923c',
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flameCoreMat = new THREE.MeshBasicMaterial({
    color: '#fef08a',
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const updraftMat = new THREE.MeshBasicMaterial({
    color: '#fbbf24',
    transparent: true,
    opacity: 0.13,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  disposables.push(goldMat, stoneMat, flameOuterMat, flameCoreMat, updraftMat);

  const bowlGeo = new THREE.CylinderGeometry(0.68, 0.34, 0.56, 8);
  const standGeo = new THREE.CylinderGeometry(0.24, 0.38, 0.85, 8);
  const flameGeo = new THREE.ConeGeometry(0.42, 1.35, 7);
  const flameCoreGeo = new THREE.ConeGeometry(0.22, 0.85, 6);
  const updraftGeo = new THREE.CylinderGeometry(1.3, 2.7, 17, 14, 1, true);
  const updraftRingGeo = new THREE.TorusGeometry(1.65, 0.08, 6, 20);
  disposables.push(bowlGeo, standGeo, flameGeo, flameCoreGeo, updraftGeo, updraftRingGeo);

  const brazierVisuals = braziers.map((b) => {
    const holder = new THREE.Group();
    holder.position.set(b.x, b.y, b.z);

    const stand = new THREE.Mesh(standGeo, stoneMat);
    stand.position.y = 0.42;
    stand.castShadow = true;
    holder.add(stand);

    const bowl = new THREE.Mesh(bowlGeo, goldMat);
    bowl.position.y = 1.02;
    bowl.castShadow = true;
    holder.add(bowl);

    const flameOuter = new THREE.Mesh(flameGeo, flameOuterMat);
    flameOuter.position.y = 1.82;
    holder.add(flameOuter);

    const flameCore = new THREE.Mesh(flameCoreGeo, flameCoreMat);
    flameCore.position.y = 1.66;
    holder.add(flameCore);

    const updraft = new THREE.Mesh(updraftGeo, updraftMat);
    updraft.position.y = 9.5;
    updraft.visible = false;
    holder.add(updraft);

    const ring = new THREE.Mesh(updraftRingGeo, flameCoreMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 2.0;
    ring.visible = false;
    holder.add(ring);

    group.add(holder);
    return { holder, flameOuter, flameCore, updraft, ring };
  });

  // Resonance Light Crystals
  const crystalBaseGeo = new THREE.CylinderGeometry(0.55, 0.72, 0.55, 6);
  const crystalShardGeo = new THREE.OctahedronGeometry(0.52, 0);
  crystalShardGeo.scale(0.75, 1.9, 0.75);
  const crystalRingGeo = new THREE.RingGeometry(0.6, 0.88, 24);
  disposables.push(crystalBaseGeo, crystalShardGeo, crystalRingGeo);

  const crystalVisuals = crystals.map((c) => {
    const holder = new THREE.Group();
    holder.position.set(c.x, c.y, c.z);

    const base = new THREE.Mesh(crystalBaseGeo, stoneMat);
    base.position.y = 0.28;
    holder.add(base);

    const mat = new THREE.MeshStandardMaterial({
      color: '#bae6fd',
      emissive: new THREE.Color('#38bdf8'),
      emissiveIntensity: 0.75,
      roughness: 0.14,
      metalness: 0.35,
    });
    const shard = new THREE.Mesh(crystalShardGeo, mat);
    shard.position.y = 1.75;
    shard.castShadow = true;
    holder.add(shard);

    const ringMat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(crystalRingGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.35;
    ring.visible = false;
    holder.add(ring);

    disposables.push(mat, ringMat);
    group.add(holder);
    return { shard, mat, ring, ringMat };
  });

  // Zero-GC Pool 1: Water Ripples (14)
  const rippleGeo = new THREE.RingGeometry(0.22, 0.34, 20);
  const ripples: RippleSlot[] = [];
  for (let i = 0; i < 14; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#e0f7ff',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(rippleGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    group.add(mesh);
    ripples.push({ mesh, mat, life: 0, active: false });
    disposables.push(mat);
  }
  disposables.push(rippleGeo);

  // Zero-GC Pool 2: Wind-Drifting Leaves / Petals (24)
  const leafGeo = new THREE.PlaneGeometry(0.26, 0.15);
  const leaves: LeafSlot[] = [];
  for (let i = 0; i < 24; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? '#fde68a' : i % 3 === 1 ? '#86efac' : '#fbcfe8',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(leafGeo, mat);
    mesh.visible = false;
    group.add(mesh);
    leaves.push({ mesh, mat, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1.8, active: false });
    disposables.push(mat);
  }
  disposables.push(leafGeo);

  // Zero-GC Pool 3: Rising Steam Puffs (16)
  const steamGeo = new THREE.SphereGeometry(0.65, 8, 6);
  const steams: SteamSlot[] = [];
  for (let i = 0; i < 16; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#f1f5f9',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(steamGeo, mat);
    mesh.visible = false;
    group.add(mesh);
    steams.push({ mesh, mat, vy: 1.6, life: 0, maxLife: 1.6, active: false });
    disposables.push(mat);
  }
  disposables.push(steamGeo);

  let waterStepTimer = 0;
  let steamSpawnTimer = 0;
  let treeShakeCooldown = 0;

  const spawnWaterRipple = (x: number, y: number, z: number, scaleBoost = 1) => {
    for (let i = 0; i < ripples.length; i++) {
      const r = ripples[i];
      if (!r.active) {
        r.active = true;
        r.life = 0.01;
        r.mesh.position.set(x, y + 0.09, z);
        r.mesh.scale.setScalar(0.6 * scaleBoost);
        r.mat.opacity = 0.78;
        r.mesh.visible = true;
        return;
      }
    }
  };

  const spawnLeafBurst = (x: number, y: number, z: number, count: number) => {
    let spawned = 0;
    for (let i = 0; i < leaves.length && spawned < count; i++) {
      const l = leaves[i];
      if (l.active) continue;
      const a = (spawned / count) * Math.PI * 2 + Math.random() * 0.4;
      l.active = true;
      l.life = 1.7 + Math.random() * 0.8;
      l.maxLife = l.life;
      l.mesh.position.set(x + Math.cos(a) * 1.4, y + 3.2 + Math.random() * 1.5, z + Math.sin(a) * 1.4);
      l.vx = Math.cos(a) * 1.6 + 1.2;
      l.vy = -0.6 - Math.random() * 0.6;
      l.vz = Math.sin(a) * 1.4;
      l.mat.opacity = 0.92;
      l.mesh.visible = true;
      spawned++;
    }
  };

  const spawnSteamPuff = (x: number, y: number, z: number) => {
    for (let i = 0; i < steams.length; i++) {
      const s = steams[i];
      if (s.active) continue;
      s.active = true;
      s.life = 1.6;
      s.maxLife = 1.6;
      s.vy = 2.0 + Math.random() * 0.8;
      s.mesh.position.set(x + (Math.random() - 0.5) * 1.1, y + 1.4, z + (Math.random() - 0.5) * 1.1);
      s.mesh.scale.setScalar(0.65);
      s.mat.opacity = 0.58;
      s.mesh.visible = true;
      return;
    }
  };

  const triggerGust = (x: number, y: number, z: number, strength: number) => {
    gust.x = x;
    gust.y = y;
    gust.z = z;
    gust.strength = Math.max(gust.strength, Math.min(1.6, strength));
  };

  const shakeNearbyTrees = (x: number, y: number, z: number, radius: number): boolean => {
    if (treeShakeCooldown > 0) return false;
    let shook = false;
    for (let i = 0; i < WORLD_TREES.length; i++) {
      const t = WORLD_TREES[i];
      if (Math.abs(y - t.y) < 4.5 && Math.hypot(x - t.x, z - t.z) <= t.radius + radius) {
        spawnLeafBurst(t.x, t.y, t.z, 10);
        triggerGust(t.x, t.y, t.z, 0.85);
        shook = true;
        break;
      }
    }
    if (shook) treeShakeCooldown = 0.55;
    return shook;
  };

  const applyElementAt = (
    x: number,
    y: number,
    z: number,
    radius: number,
    element: InteractionElement,
  ) => {
    let etherBonus = 0;
    const events: Array<'ignite' | 'updraft' | 'steam' | 'crystal' | 'tree'> = [];
    let staggerOrigin: { x: number; z: number; radius: number } | null = null;

    if (element === 'wind' || element === 'fire' || element === 'light') {
      triggerGust(x, y, z, element === 'wind' ? 1.35 : 0.85);
    }

    for (let i = 0; i < braziers.length; i++) {
      const b = braziers[i];
      if (Math.abs(y - b.y) <= 5.5 && Math.hypot(x - b.x, z - b.z) <= radius + 1.8) {
        const res = interactBrazier(b, element);
        if (res.changed) {
          etherBonus += res.etherBonus;
          if (res.event !== 'none') events.push(res.event);
          if (res.event === 'steam') {
            spawnSteamPuff(b.x, b.y, b.z);
            spawnSteamPuff(b.x + 0.5, b.y, b.z - 0.5);
          }
          if (res.event === 'updraft') {
            triggerGust(b.x, b.y, b.z, 1.4);
          }
        }
      }
    }

    for (let i = 0; i < crystals.length; i++) {
      const c = crystals[i];
      if (Math.abs(y - c.y) <= 5.0 && Math.hypot(x - c.x, z - c.z) <= radius + 1.5) {
        const res = triggerResonanceCrystal(c, element);
        if (res.triggered) {
          etherBonus += res.etherBonus;
          events.push('crystal');
          staggerOrigin = { x: c.x, z: c.z, radius: res.staggerRadius };
        }
      }
    }

    if (shakeNearbyTrees(x, y, z, radius)) {
      events.push('tree');
    }

    return { etherBonus, events, staggerOrigin };
  };

  const update = (
    elapsed: number,
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    horizSpeed: number,
  ) => {
    stepBraziers(braziers, dt);
    stepResonanceCrystals(crystals, dt);
    treeShakeCooldown = Math.max(0, treeShakeCooldown - dt);
    gust.strength *= Math.exp(-3.2 * dt);

    // Update Brazier flames, updraft vortices & steam
    steamSpawnTimer -= dt;
    for (let i = 0; i < braziers.length; i++) {
      const b = braziers[i];
      const v = brazierVisuals[i];
      const isLit = b.state === 'lit' || b.state === 'updraft';
      const flicker = 0.88 + Math.sin(elapsed * 14 + i * 2.1) * 0.14;
      v.flameOuter.visible = isLit;
      v.flameCore.visible = isLit;
      if (isLit) {
        const s = b.state === 'updraft' ? 1.55 : 1.0;
        v.flameOuter.scale.set(s, s * flicker, s);
        v.flameCore.scale.set(s * 0.9, s * (1.05 - (flicker - 0.88) * 0.5), s * 0.9);
      }
      v.updraft.visible = b.state === 'updraft';
      v.ring.visible = b.state === 'updraft';
      if (b.state === 'updraft') {
        v.updraft.rotation.y += dt * 2.8;
        const rise = (elapsed * 6.5 + i) % 14;
        v.ring.position.y = 1.6 + rise;
        const rs = 0.75 + (rise / 14) * 0.85;
        v.ring.scale.setScalar(rs);
      }
      if (b.state === 'steaming' && steamSpawnTimer <= 0) {
        spawnSteamPuff(b.x, b.y, b.z);
      }
    }
    if (steamSpawnTimer <= 0) steamSpawnTimer = 0.24;

    // Update Resonance Light Crystals
    for (let i = 0; i < crystals.length; i++) {
      const c = crystals[i];
      const v = crystalVisuals[i];
      v.shard.rotation.y += dt * (c.chargeTimer > 0 ? 3.2 : 0.9);
      v.shard.position.y = 1.75 + Math.sin(elapsed * 2.5 + i) * 0.14;
      const charged = c.chargeTimer > 0;
      v.mat.emissive.set(charged ? '#fde047' : '#38bdf8');
      v.mat.emissiveIntensity = charged ? 2.4 : 0.75;
      if (c.ringProgress > 0) {
        v.ring.visible = true;
        v.ring.scale.setScalar(1 + c.ringProgress * 10);
        v.ringMat.opacity = (1 - c.ringProgress) * 0.75;
      } else {
        v.ring.visible = false;
      }
    }

    // Update Water Ripple Pool
    for (let i = 0; i < ripples.length; i++) {
      const r = ripples[i];
      if (!r.active) continue;
      r.life += dt * 1.4;
      if (r.life >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      r.mesh.scale.setScalar(0.6 + r.life * 4.4);
      r.mat.opacity = (1 - r.life) * 0.65;
    }

    // Update Leaf/Petal Burst Pool
    for (let i = 0; i < leaves.length; i++) {
      const l = leaves[i];
      if (!l.active) continue;
      l.life -= dt;
      if (l.life <= 0) {
        l.active = false;
        l.mesh.visible = false;
        continue;
      }
      l.mesh.position.x += (l.vx + Math.sin(elapsed * 3.5 + i) * 0.8) * dt;
      l.mesh.position.y += l.vy * dt;
      l.mesh.position.z += (l.vz + Math.cos(elapsed * 2.7 + i) * 0.6) * dt;
      l.mesh.rotation.x += dt * 2.6;
      l.mesh.rotation.z += dt * 1.9;
      l.mat.opacity = Math.min(1, l.life / (l.maxLife * 0.5)) * 0.9;
    }

    // Update Steam Puff Pool
    for (let i = 0; i < steams.length; i++) {
      const s = steams[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const p = 1 - s.life / s.maxLife;
      s.mesh.position.y += s.vy * dt;
      s.mesh.scale.setScalar(0.65 + p * 2.6);
      s.mat.opacity = (1 - p) * 0.52;
    }

    // Automatic Sacred Spring Pool stepping ripples
    const pool = getWaterPoolAt(playerX, playerZ);
    const inWater = pool !== null && Math.abs(playerY - pool.surfaceY) < 1.3;
    if (inWater) {
      waterStepTimer -= dt;
      if (waterStepTimer <= 0 && (horizSpeed > 0.6 || waterStepTimer < -0.7)) {
        spawnWaterRipple(playerX, pool.surfaceY, playerZ, horizSpeed > 8 ? 1.25 : 0.9);
        waterStepTimer = horizSpeed > 8 ? 0.18 : 0.34;
      }
    } else {
      waterStepTimer = 0;
    }

    return {
      inUpdraft: getUpdraftLiftAt(braziers, playerX, playerY, playerZ),
      inSteam: isStealthSteamAt(braziers, playerX, playerY, playerZ),
      inWater,
    };
  };

  const dispose = () => {
    for (const d of disposables) d.dispose();
  };

  return {
    group,
    braziers,
    crystals,
    gust,
    applyElementAt,
    spawnWaterRipple,
    shakeNearbyTrees,
    triggerGust,
    update,
    dispose,
  };
}
