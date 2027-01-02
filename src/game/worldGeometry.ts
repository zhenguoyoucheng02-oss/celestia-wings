import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLD_BRIDGES, WORLD_ISLANDS, type BridgeDef, type IslandDef } from './worldData';
import type { ProceduralTextureLibrary } from './proceduralTextures';
import { optimizeStaticGroup } from './meshOptimizer';
import { applySubsurfaceScattering, SHARED_SUN_DIR } from './furShader';

export const WORLD_WIND_UNIFORM = { value: 0 };
export const WORLD_GRASS_PLAYER_UNIFORM = { value: new THREE.Vector3(0, 0, 21.5) };
export const WORLD_GRASS_GUST_UNIFORM = { value: new THREE.Vector4(0, 0, 0, 0) };

export interface WaterPoolDef {
  islandId: string;
  centerX: number;
  centerZ: number;
  localX: number;
  localZ: number;
  radius: number;
  surfaceY: number;
  feedAngles: number[];
}

export interface WorldTreeDef {
  x: number;
  y: number;
  z: number;
  radius: number;
  islandId: string;
  isRainbow: boolean;
}

export function getPlazaRadius(island: IslandDef): number {
  return island.radius * (island.theme === 'citadel' ? 0.61 : 0.56);
}

/** Deterministic Sacred Spring Basins feeding the waterfalls on every waterfall island. */
export const WORLD_WATER_POOLS: WaterPoolDef[] = WORLD_ISLANDS.flatMap((isl) => {
  if (!isl.hasWaterfall) return [];
  if (isl.id === 'citadel') {
    return [
      {
        islandId: isl.id,
        localX: 15.2,
        localZ: 13.0,
        centerX: isl.center.x + 15.2,
        centerZ: isl.center.z + 13.0,
        radius: 5.0,
        surfaceY: isl.center.y + 0.14,
        feedAngles: [0.65],
      },
      {
        islandId: isl.id,
        localX: -14.8,
        localZ: 14.2,
        centerX: isl.center.x - 14.8,
        centerZ: isl.center.z + 14.2,
        radius: 4.3,
        surfaceY: isl.center.y + 0.14,
        feedAngles: [2.35],
      },
    ];
  }
  const r = isl.id === 'waterfall' ? 5.8 : isl.id === 'rainbow' ? 4.8 : 4.4;
  const localX = Math.cos(0.65) * isl.radius * 0.44;
  const localZ = Math.sin(0.65) * isl.radius * 0.44;
  return [
    {
      islandId: isl.id,
      localX,
      localZ,
      centerX: isl.center.x + localX,
      centerZ: isl.center.z + localZ,
      radius: r,
      surfaceY: isl.center.y + 0.14,
      feedAngles: [0.65, 2.35],
    },
  ];
});

export function getWaterPoolAt(x: number, z: number): WaterPoolDef | null {
  for (const p of WORLD_WATER_POOLS) {
    if (Math.hypot(x - p.centerX, z - p.centerZ) <= p.radius - 0.15) {
      return p;
    }
  }
  return null;
}

/** Deterministic list of interactive multi-bough trees across all floating islands. */
export const WORLD_TREES: WorldTreeDef[] = WORLD_ISLANDS.flatMap((isl, islIdx) => {
  if (isl.theme === 'abyssal') return [];
  const count = isl.radius > 28 ? 10 : isl.radius > 20 ? 7 : 3;
  const trees: WorldTreeDef[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + 0.32 + islIdx * 0.19;
    const r = isl.radius * (i % 2 === 0 ? 0.8 : 0.72);
    const lx = Math.cos(angle) * r;
    const lz = Math.sin(angle) * r;
    const wx = isl.center.x + lx;
    const wz = isl.center.z + lz;
    if (isl.id === 'citadel' && Math.abs(lx) < 11.5 && lz > 18) continue;
    if (getWaterPoolAt(wx, wz)) continue;
    trees.push({
      x: wx,
      y: isl.center.y,
      z: wz,
      radius: 2.1,
      islandId: isl.id,
      isRainbow: isl.theme === 'rainbow',
    });
  }
  return trees;
});

/**
 * Deterministically vertex-sculpts a tapered cone geometry into a craggy geological cliff
 * with horizontal sedimentary strata and ridge noise while keeping the upper rim flush.
 */
function displaceCliffGeometry(
  geo: THREE.BufferGeometry,
  seed: number,
  radialAmp: number,
  strataFreq: number,
  halfHeight: number,
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const radial = Math.hypot(vx, vz);
    if (radial < 0.05) continue;
    // ConeGeometry gets rotated PI around X so its base cap (+y or -y depending on orientation) sits at plateau top.
    // Taper displacement near the base cap (vy near -halfHeight) so island edges align cleanly with topSlab.
    const capFade = Math.min(1, Math.max(0.18, (vy + halfHeight) / (halfHeight * 1.45)));
    const theta = Math.atan2(vz, vx);
    const strata = Math.sin(vy * strataFreq + seed * 1.7) * 0.55;
    const ridgeA = Math.sin(theta * 5 + vy * 0.42 + seed) * 0.48;
    const ridgeB = Math.cos(theta * 9 - vy * 0.65 + seed * 2.3) * 0.28;
    const scale = 1 + (strata + ridgeA + ridgeB) * radialAmp * capFade;
    pos.setX(i, vx * scale);
    pos.setZ(i, vz * scale);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Computes walkable ground height at (x, z) across all floating islands and stone bridges.
 * Returns null when over open sky/clouds.
 */
export function getSurfaceHeightAt(x: number, z: number): number | null {
  let highest: number | null = null;

  for (const island of WORLD_ISLANDS) {
    const dx = x - island.center.x;
    const dz = z - island.center.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= island.radius - 0.6) {
      const surfaceY = island.center.y + 0.1;
      if (highest === null || surfaceY > highest) {
        highest = surfaceY;
      }
    }
  }

  for (const bridge of WORLD_BRIDGES) {
    const vx = bridge.to.x - bridge.from.x;
    const vz = bridge.to.z - bridge.from.z;
    const lenSq = vx * vx + vz * vz;
    if (lenSq < 0.001) continue;
    const t = ((x - bridge.from.x) * vx + (z - bridge.from.z) * vz) / lenSq;
    if (t >= -0.05 && t <= 1.05) {
      const clampedT = Math.max(0, Math.min(1, t));
      const projX = bridge.from.x + vx * clampedT;
      const projZ = bridge.from.z + vz * clampedT;
      const perpDist = Math.hypot(x - projX, z - projZ);
      if (perpDist <= bridge.width * 0.58) {
        const archLift = Math.sin(clampedT * Math.PI) * 1.1;
        const surfaceY = bridge.from.y + (bridge.to.y - bridge.from.y) * clampedT + archLift;
        if (highest === null || surfaceY > highest) {
          highest = surfaceY;
        }
      }
    }
  }

  return highest;
}

export function createSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(580, 36, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color('#1959c2') },
      midColor: { value: new THREE.Color('#6dbbf8') },
      horizonColor: { value: new THREE.Color('#fff1d0') },
      bottomColor: { value: new THREE.Color('#cfe6ff') },
      sunDir: { value: new THREE.Vector3(85, 110, -60).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      varying vec3 vWorldDir;
      void main() {
        float h = vWorldDir.y;
        vec3 col;
        if (h >= 0.0) {
          vec3 lower = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
          col = mix(lower, topColor, smoothstep(0.2, 0.85, h));
        } else {
          col = mix(horizonColor, bottomColor, smoothstep(0.0, -0.35, h));
        }
        // Subtle procedural high-altitude cirrus wisps
        float az = atan(vWorldDir.z, vWorldDir.x);
        float cirrus = sin(az * 5.0 + h * 18.0) * sin(az * 9.0 - h * 11.0);
        float cirrusMask = smoothstep(0.06, 0.38, h) * smoothstep(0.75, 0.28, h);
        col = mix(col, mix(horizonColor, vec3(1.0), 0.65), max(0.0, cirrus) * cirrusMask * 0.16);
        // Mie-like atmospheric solar scattering glow
        float sunDot = max(dot(vWorldDir, sunDir), 0.0);
        col += vec3(1.0, 0.92, 0.72) * pow(sunDot, 12.0) * 0.42;
        col += vec3(1.0, 0.98, 0.9) * pow(sunDot, 160.0) * 1.1;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Volumetric sunbeam shafts piercing diagonally from the celestial sun down across the citadel.
 */
export function createVolumetricSunbeams(): THREE.Group {
  const group = new THREE.Group();
  const shaftMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#fff1c2') },
      uOpacity: { value: 0.14 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying float vFresnel;
      void main() {
        vUv = uv;
        vec3 vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vec3 viewDir = normalize(-mvPos.xyz);
        vFresnel = pow(abs(dot(vNormal, viewDir)), 1.6);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vFresnel;
      void main() {
        float verticalFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.4, vUv.y);
        float alpha = verticalFade * vFresnel * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });

  const shafts = [
    { x: 18, y: 26, z: -12, rTop: 2.2, rBot: 8.5, h: 74, rz: 0.42, rx: 0.22 },
    { x: -12, y: 24, z: 4, rTop: 1.8, rBot: 7.2, h: 68, rz: 0.42, rx: 0.22 },
    { x: 38, y: 22, z: -22, rTop: 2.0, rBot: 7.8, h: 70, rz: 0.42, rx: 0.22 },
    { x: -46, y: 22, z: -14, rTop: 1.8, rBot: 6.8, h: 64, rz: 0.42, rx: 0.22 },
  ];

  for (const s of shafts) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(s.rTop, s.rBot, s.h, 16, 1, true),
      shaftMat,
    );
    mesh.position.set(s.x, s.y, s.z);
    mesh.rotation.set(s.rx, 0, s.rz);
    group.add(mesh);
  }

  return group;
}

export function buildIslandMesh(
  island: IslandDef,
  textures: ProceduralTextureLibrary,
): {
  group: THREE.Group;
  animatedParts: {
    haloRing?: THREE.Object3D;
    waterfalls: THREE.Mesh[];
    waterPools: THREE.Mesh[];
    crystals: THREE.Mesh[];
    banners: THREE.Mesh[];
  };
} {
  const group = new THREE.Group();
  group.position.set(island.center.x, island.center.y, island.center.z);

  const animatedParts: {
    haloRing?: THREE.Object3D;
    waterfalls: THREE.Mesh[];
    waterPools: THREE.Mesh[];
    crystals: THREE.Mesh[];
    banners: THREE.Mesh[];
  } = { waterfalls: [], waterPools: [], crystals: [], banners: [] };

  const isAbyssal = island.theme === 'abyssal';
  const islandSeed = island.center.x * 0.13 + island.center.z * 0.17 + island.radius;

  // 1. PBR Normal-Mapped Craggy Vertex-Sculpted Floating Cliff Underside
  const rockMat = new THREE.MeshStandardMaterial({
    color: isAbyssal ? '#463a66' : '#c6d1dc',
    map: textures.cliffRock.map,
    normalMap: textures.cliffRock.normalMap,
    normalScale: new THREE.Vector2(1.55, 1.55),
    roughnessMap: textures.cliffRock.roughnessMap,
    roughness: 0.92,
  });

  const underRockGeo = displaceCliffGeometry(
    new THREE.ConeGeometry(island.radius * 0.98, island.thickness, 22, 7),
    islandSeed,
    0.16,
    0.58,
    island.thickness * 0.5,
  );
  const underRock = new THREE.Mesh(underRockGeo, rockMat);
  underRock.rotation.x = Math.PI;
  underRock.position.y = -island.thickness * 0.5 - 0.45;
  underRock.receiveShadow = true;
  group.add(underRock);

  // Asymmetric sculpted cliff buttresses & floating detached sky-shards around underside
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + 0.35 + (islandSeed % 1.2) * 0.2;
    const h = island.thickness * (0.58 + (i % 3) * 0.14);
    const rad = island.radius * (0.24 + (i % 2) * 0.08);
    const subGeo = displaceCliffGeometry(
      new THREE.ConeGeometry(rad, h, 10, 4),
      islandSeed + i * 3.1,
      0.24,
      0.72,
      h * 0.5,
    );
    const subRock = new THREE.Mesh(subGeo, rockMat);
    subRock.rotation.x = Math.PI;
    subRock.position.set(
      Math.cos(angle) * island.radius * (0.48 + (i % 2) * 0.08),
      -h * 0.52 - 0.3,
      Math.sin(angle) * island.radius * (0.48 + (i % 2) * 0.08),
    );
    group.add(subRock);

    if (i % 2 === 0 && island.radius > 16) {
      const shardGeo = displaceCliffGeometry(
        new THREE.ConeGeometry(1.15 + (i % 3) * 0.45, 3.6 + (i % 3) * 1.1, 7, 3),
        islandSeed + i * 7.7,
        0.28,
        1.1,
        2.0,
      );
      const shard = new THREE.Mesh(shardGeo, rockMat);
      shard.rotation.x = Math.PI + (i % 3 === 0 ? 0.14 : -0.1);
      shard.position.set(
        Math.cos(angle + 0.25) * (island.radius + 3.6 + (i % 2) * 2.2),
        -4.5 - (i % 3) * 2.8,
        Math.sin(angle + 0.25) * (island.radius + 3.6 + (i % 2) * 2.2),
      );
      group.add(shard);
    }
  }

  // 2. Lush Zelda-Style Painterly Meadow Plateau (with Normal & Roughness maps)
  const grassMat = new THREE.MeshStandardMaterial({
    color: isAbyssal ? '#3c3368' : island.theme === 'rainbow' ? '#ccefd8' : '#c4ebd0',
    map: textures.meadowGrass.map,
    normalMap: textures.meadowGrass.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: textures.meadowGrass.roughnessMap,
    roughness: 0.9,
  });

  const topSlab = new THREE.Mesh(
    new THREE.CylinderGeometry(island.radius, island.radius * 0.95, 1.15, 36),
    grassMat,
  );
  topSlab.position.y = -0.48;
  topSlab.receiveShadow = true;
  group.add(topSlab);

  // 3. Alabaster Marble & Carved Travertine Rim Curb
  const marbleMat = new THREE.MeshStandardMaterial({
    color: isAbyssal ? '#524775' : '#ffffff',
    map: textures.marble.map,
    normalMap: textures.marble.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: textures.marble.normalMap ? textures.marble.roughnessMap : null,
    roughness: 0.34,
    metalness: 0.08,
  });

  const travertineMat = new THREE.MeshStandardMaterial({
    color: isAbyssal ? '#463d66' : '#eee6d6',
    map: textures.stoneMasonry.map,
    normalMap: textures.stoneMasonry.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: textures.stoneMasonry.roughnessMap,
    roughness: 0.68,
  });

  // Stepped carved stone rim encircling plateau terrace edge
  const edgeCurb = new THREE.Mesh(
    new THREE.TorusGeometry(island.radius - 0.32, 0.34, 8, 48),
    travertineMat,
  );
  edgeCurb.rotation.x = Math.PI / 2;
  edgeCurb.position.y = -0.02;
  edgeCurb.receiveShadow = true;
  group.add(edgeCurb);

  const plazaMat = new THREE.MeshStandardMaterial({
    color: isAbyssal ? '#524775' : '#ffffff',
    map: textures.plazaTile.map,
    normalMap: textures.plazaTile.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.plazaTile.roughnessMap,
    roughness: island.hasCathedral ? 0.2 : 0.28,
    metalness: island.hasCathedral ? 0.24 : 0.16,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: isAbyssal ? '#d9266d' : '#f0c452',
    map: textures.goldFiligree.map,
    normalMap: textures.goldFiligree.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: textures.goldFiligree.roughnessMap,
    roughness: 0.22,
    metalness: 0.88,
    emissive: isAbyssal ? '#701a75' : '#7a520b',
    emissiveIntensity: 0.2,
  });

  // Shared wind-fluttering silk banner material
  const bannerMat = new THREE.MeshStandardMaterial({
    color: isAbyssal ? '#881337' : '#1d4ed8',
    roughness: 0.56,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  bannerMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = WORLD_WIND_UNIFORM;
    shader.vertexShader =
      `uniform float uWindTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float drop = clamp(1.0 - uv.y, 0.0, 1.0);
         float wave = sin(uWindTime * 3.4 - drop * 4.5 + position.x * 2.5) * 0.22 * drop * drop;
         transformed.z += wave;
         transformed.x += cos(uWindTime * 2.3 - drop * 3.2) * 0.06 * drop;`,
      );
  };

  const plazaR = getPlazaRadius(island);
  const plaza = new THREE.Mesh(
    new THREE.CylinderGeometry(plazaR, plazaR * 1.04, 0.24, 36),
    plazaMat,
  );
  plaza.position.y = 0.06;
  plaza.receiveShadow = true;
  group.add(plaza);

  const plazaRim = new THREE.Mesh(
    new THREE.TorusGeometry(plazaR + 0.18, 0.22, 10, 48),
    goldMat,
  );
  plazaRim.rotation.x = Math.PI / 2;
  plazaRim.position.y = 0.19;
  plazaRim.castShadow = true;
  plazaRim.receiveShadow = true;
  group.add(plazaRim);

  // Ornamental Corinthian Marble Colonnade Arc with Architrave Lintels & Banners along northern rim
  if (island.theme === 'citadel') {
    const colPositions: Array<{ x: number; z: number; a: number }> = [];
    for (let i = -3; i <= 3; i++) {
      if (Math.abs(i) < 1) continue;
      const a = Math.PI + i * 0.34;
      const r = plazaR - 0.6;
      const cx = Math.sin(a) * r;
      const cz = Math.cos(a) * r;
      colPositions.push({ x: cx, z: cz, a });

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.55, 1.05), travertineMat);
      plinth.position.set(cx, 0.35, cz);
      group.add(plinth);

      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 5.2, 12), marbleMat);
      col.position.set(cx, 3.0, cz);
      col.castShadow = true;
      col.receiveShadow = true;
      group.add(col);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.38, 1.0), goldMat);
      cap.position.set(cx, 5.7, cz);
      group.add(cap);

      // Hanging fluttering sanctuary banners on outer colonnade columns
      if (Math.abs(i) === 2) {
        const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 2.8, 3, 8), bannerMat);
        banner.position.set(cx * 0.94, 4.15, cz * 0.94);
        banner.rotation.y = a;
        banner.userData.keepDynamic = true;
        group.add(banner);
        animatedParts.banners.push(banner);
      }
    }
    // Architrave beams linking adjacent colonnade pairs
    for (let j = 0; j < colPositions.length - 1; j++) {
      const p0 = colPositions[j];
      const p1 = colPositions[j + 1];
      const span = Math.hypot(p1.x - p0.x, p1.z - p0.z);
      if (span > 10) continue; // keep center cathedral sightline open
      const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 0.52, 0.72), marbleMat);
      beam.position.set((p0.x + p1.x) * 0.5, 6.08, (p0.z + p1.z) * 0.5);
      beam.rotation.y = -Math.atan2(p1.z - p0.z, p1.x - p0.x);
      beam.castShadow = true;
      group.add(beam);
    }
  }

  // 4. Pro-Grade Gothic Celestial Cathedral (photo-1 & photo-3)
  if (island.hasCathedral) {
    const cathedral = new THREE.Group();
    cathedral.position.set(0, 0.15, isAbyssal ? -3 : -10);

    // Grand Ceremonial Marble Staircase
    for (let step = 0; step < 5; step++) {
      const stair = new THREE.Mesh(
        new THREE.BoxGeometry(7.2 - step * 0.4, 0.36, 1.0),
        marbleMat,
      );
      stair.position.set(0, step * 0.36 + 0.18, 6.8 - step * 0.72);
      stair.castShadow = true;
      stair.receiveShadow = true;
      cathedral.add(stair);
    }

    // Sanctuary Nave & Raised Plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(13.5, 1.8, 10.5), marbleMat);
    plinth.position.y = 0.9;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    cathedral.add(plinth);

    const baseHall = new THREE.Mesh(new THREE.BoxGeometry(11.6, 8.2, 9.2), marbleMat);
    baseHall.position.y = 5.6;
    baseHall.castShadow = true;
    baseHall.receiveShadow = true;
    cathedral.add(baseHall);

    // Fluted Facade Columns with Molded Bases & Capitals + Golden Architrave
    for (const cx of [-4.6, -2.5, 2.5, 4.6]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.42, 1.05), travertineMat);
      base.position.set(cx, 1.72, 4.75);
      cathedral.add(base);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 7.8, 16), marbleMat);
      col.position.set(cx, 5.6, 4.75);
      col.castShadow = true;
      cathedral.add(col);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.36, 0.45, 8), goldMat);
      cap.position.set(cx, 9.55, 4.75);
      cathedral.add(cap);
    }
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.55, 9.8), goldMat);
    cornice.position.y = 9.8;
    cathedral.add(cornice);

    // Pointed Gothic Gable Pediment crowning the sanctuary facade
    const pedimentShape = new THREE.Shape();
    pedimentShape.moveTo(-5.8, 0);
    pedimentShape.lineTo(0, 3.4);
    pedimentShape.lineTo(5.8, 0);
    pedimentShape.closePath();
    const pedimentGeo = new THREE.ExtrudeGeometry(pedimentShape, { depth: 1.1, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
    const pediment = new THREE.Mesh(pedimentGeo, marbleMat);
    pediment.position.set(0, 10.05, 3.9);
    pediment.castShadow = true;
    cathedral.add(pediment);

    // Gothic Flying Buttresses on Left & Right
    for (const side of [-1, 1]) {
      const buttress = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.65, 1.1), marbleMat);
      buttress.position.set(side * 6.8, 7.2, 0);
      buttress.rotation.z = side * 0.48;
      buttress.castShadow = true;
      cathedral.add(buttress);

      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.4, 7.6, 1.6), marbleMat);
      pier.position.set(side * 8.1, 3.8, 0);
      pier.castShadow = true;
      cathedral.add(pier);

      const pinnacle = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.2, 8), goldMat);
      pinnacle.position.set(side * 8.1, 9.2, 0);
      cathedral.add(pinnacle);
    }

    // Central Octagonal Bell Tower + Tiered Gilded Spire + Celestial Finial
    const mainTower = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 3.6, 15.5, 12), marbleMat);
    mainTower.position.y = 14.5;
    mainTower.castShadow = true;
    cathedral.add(mainTower);

    const towerCrown = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.25, 10, 32), goldMat);
    towerCrown.rotation.x = Math.PI / 2;
    towerCrown.position.y = 22.1;
    cathedral.add(towerCrown);

    const mainRoof = new THREE.Mesh(new THREE.ConeGeometry(3.2, 9.2, 12), goldMat);
    mainRoof.position.y = 26.8;
    mainRoof.castShadow = true;
    cathedral.add(mainRoof);

    const mainFinial = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), goldMat);
    mainFinial.position.y = 31.8;
    cathedral.add(mainFinial);

    // Twin Flanking Gothic Spires
    for (const sx of [-5.6, 5.6]) {
      const sideTower = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.85, 12.5, 12), marbleMat);
      sideTower.position.set(sx, 11.2, 1.2);
      sideTower.castShadow = true;
      cathedral.add(sideTower);

      const sideRoof = new THREE.Mesh(new THREE.ConeGeometry(1.7, 5.8, 12), goldMat);
      sideRoof.position.set(sx, 20.2, 1.2);
      sideRoof.castShadow = true;
      cathedral.add(sideRoof);
    }

    // Glowing Stained-Glass Portal + Ornate 12-Spoke Gothic Rose Window Tracery
    const windowMat = new THREE.MeshStandardMaterial({
      color: isAbyssal ? '#fb7185' : '#fef08a',
      emissive: isAbyssal ? '#e11d48' : '#f59e0b',
      emissiveIntensity: 1.9,
      roughness: 0.12,
    });
    const portal = new THREE.Mesh(new THREE.BoxGeometry(2.8, 5.2, 0.35), windowMat);
    portal.position.set(0, 4.4, 4.62);
    cathedral.add(portal);

    const roseFrame = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.18, 12, 32), goldMat);
    roseFrame.position.set(0, 8.2, 4.72);
    cathedral.add(roseFrame);

    const roseInnerRing = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.08, 8, 24), goldMat);
    roseInnerRing.position.set(0, 8.2, 4.76);
    cathedral.add(roseInnerRing);

    for (let sp = 0; sp < 12; sp++) {
      const sa = (sp / 12) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.9, 6), goldMat);
      spoke.position.set(0, 8.2, 4.76);
      spoke.rotation.z = sa;
      cathedral.add(spoke);
    }

    const roseGlass = new THREE.Mesh(new THREE.CircleGeometry(1.42, 32), windowMat);
    roseGlass.position.set(0, 8.2, 4.68);
    cathedral.add(roseGlass);

    // Flanking Gothic Lancet Windows & Wind-Fluttering Royal Silk Banners
    for (const side of [-1, 1]) {
      const lancet = new THREE.Mesh(new THREE.BoxGeometry(0.95, 3.6, 0.28), windowMat);
      lancet.position.set(side * 3.55, 5.2, 4.62);
      cathedral.add(lancet);

      const lancetArch = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.9, 4), goldMat);
      lancetArch.rotation.y = Math.PI / 4;
      lancetArch.position.set(side * 3.55, 7.25, 4.65);
      cathedral.add(lancetArch);

      const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 4.2, 4, 10), bannerMat);
      banner.position.set(side * 2.5, 6.2, 5.25);
      banner.userData.keepDynamic = true;
      cathedral.add(banner);
      animatedParts.banners.push(banner);

      const bannerRod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.25, 6), goldMat);
      bannerRod.rotation.z = Math.PI / 2;
      bannerRod.position.set(side * 2.5, 8.32, 5.25);
      cathedral.add(bannerRod);
    }

    group.add(cathedral);
  }

  // 5. Colossal Rotating Celestial Halo Ring over the Grand Citadel (photo-1)
  if (island.hasHaloRing) {
    const haloGroup = new THREE.Group();
    haloGroup.position.set(0, 33, -10);

    const haloMat = new THREE.MeshStandardMaterial({
      color: '#fffbeb',
      emissive: '#fde047',
      emissiveIntensity: 2.2,
      roughness: 0.15,
      metalness: 0.7,
    });
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(19, 0.46, 12, 64), haloMat);
    outerRing.rotation.x = Math.PI / 2;
    haloGroup.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(10.5, 0.3, 10, 48),
      new THREE.MeshStandardMaterial({
        color: '#e0f2fe',
        emissive: '#7dd3fc',
        emissiveIntensity: 1.9,
      }),
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 3.2;
    haloGroup.add(innerRing);

    // Ornate floating light arches along halo circumference
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), haloMat);
      spike.position.set(Math.cos(a) * 19, 0, Math.sin(a) * 19);
      spike.scale.set(0.7, 1.8, 0.7);
      haloGroup.add(spike);
    }

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 2.3, 58, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#fff9db',
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    beam.position.y = 14;
    haloGroup.add(beam);

    group.add(haloGroup);
    animatedParts.haloRing = haloGroup;
  }

  // 6. Blue-Domed Marble Pavilion (photo-5)
  if (island.hasPavilion) {
    const pav = new THREE.Group();
    pav.position.set(0, 0.15, -4);
    const domeMat = new THREE.MeshStandardMaterial({
      color: '#2563eb',
      roughness: 0.16,
      metalness: 0.58,
      emissive: '#1d4ed8',
      emissiveIntensity: 0.2,
    });

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 4.8, 10), marbleMat);
      col.position.set(Math.cos(a) * 3.3, 2.4, Math.sin(a) * 3.3);
      col.castShadow = true;
      pav.add(col);
    }
    const cornice = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.9, 0.45, 24), marbleMat);
    cornice.position.y = 4.9;
    pav.add(cornice);

    const goldRing = new THREE.Mesh(new THREE.TorusGeometry(3.85, 0.12, 8, 32), goldMat);
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = 5.1;
    pav.add(goldRing);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(3.4, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
      domeMat,
    );
    dome.position.y = 5.1;
    dome.castShadow = true;
    pav.add(dome);

    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.8, 8), goldMat);
    finial.position.y = 9.2;
    pav.add(finial);

    group.add(pav);
  }

  // 7. Glowing Faceted Crystals (photo-4) — no expensive transmission extra render pass!
  if (island.hasCrystals) {
    const crystalColor = isAbyssal ? '#e11d48' : '#fbbf24';
    const crystalMat = new THREE.MeshStandardMaterial({
      color: crystalColor,
      emissive: crystalColor,
      emissiveIntensity: 1.35,
      roughness: 0.12,
      metalness: 0.28,
    });
    const positions = [
      { x: -island.radius * 0.55, z: 3, h: 4.8 },
      { x: island.radius * 0.52, z: -2, h: 5.6 },
      { x: 2, z: -island.radius * 0.54, h: 4.2 },
    ];
    for (const pos of positions) {
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.4, 0), crystalMat);
      crystal.scale.set(0.85, pos.h * 0.55, 0.85);
      crystal.position.set(pos.x, pos.h * 0.65, pos.z);
      crystal.castShadow = true;
      group.add(crystal);
      animatedParts.crystals.push(crystal);
    }
  }

  // 8. Multi-Bough Painterly Zelda Trees (Subdivided + LOD), Mossy Boulders (LOD), Ancient Ruin Arches & Wild Roses
  if (!isAbyssal) {
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#d8c2ad',
      map: textures.treeBark.map,
      normalMap: textures.treeBark.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: textures.treeBark.roughnessMap,
      roughness: 0.88,
    });
    const roseMat = new THREE.MeshStandardMaterial({
      color: island.theme === 'rainbow' ? '#f9a8d4' : '#fffdf7',
      emissive: new THREE.Color(island.theme === 'rainbow' ? '#db2777' : '#fef3c7'),
      emissiveIntensity: 0.26,
      roughness: 0.45,
    });
    applySubsurfaceScattering(roseMat, {
      color: island.theme === 'rainbow' ? '#f472b6' : '#fef08a',
      strength: 0.42,
      wrap: 0.24,
    });
    const boulderMat = new THREE.MeshStandardMaterial({
      color: '#a8b2be',
      map: textures.cliffRock.map,
      normalMap: textures.cliffRock.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: textures.cliffRock.roughnessMap,
      roughness: 0.88,
    });
    const mossCapMat = new THREE.MeshStandardMaterial({
      color: '#5ea86b',
      map: textures.foliage.map,
      roughness: 0.84,
    });

    const leafCardMat = new THREE.MeshStandardMaterial({
      color: island.theme === 'rainbow' ? '#93f0c2' : '#8ce072',
      map: textures.leafCluster,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.56,
      emissive: new THREE.Color(island.theme === 'rainbow' ? '#4ade80' : '#4d7c0f'),
      emissiveIntensity: 0.16,
    });
    leafCardMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = WORLD_WIND_UNIFORM;
      shader.vertexShader =
        `uniform float uWindTime;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float swayPhase = position.x * 0.45 + position.z * 0.35 + uWindTime * 1.9;
           float heightFactor = max(0.0, transformed.y - 1.5) * 0.055;
           transformed.x += sin(swayPhase) * heightFactor;
           transformed.z += cos(swayPhase * 0.85) * heightFactor * 0.72;`,
        );
    };
    applySubsurfaceScattering(leafCardMat, {
      color: island.theme === 'rainbow' ? '#fbcfe8' : '#d9f99d',
      strength: 0.42,
      wrap: 0.28,
    });

    const sculptBoulderGeo = (rad: number, seedVal: number): THREE.BufferGeometry => {
      const geo = new THREE.IcosahedronGeometry(rad, 2);
      const pos = geo.attributes.position;
      for (let vi = 0; vi < pos.count; vi++) {
        let vx = pos.getX(vi);
        let vy = pos.getY(vi);
        let vz = pos.getZ(vi);
        const strata = Math.sin(vy * 6.5 + seedVal) * 0.08 * rad;
        const cleave = Math.abs(Math.sin(vx * 2.3 + vz * 1.9 + seedVal * 0.7)) * 0.22;
        const s = 0.86 + cleave + strata;
        vx *= s;
        vy *= vy < 0 ? 0.65 : 0.78 + cleave * 0.3;
        vz *= s;
        pos.setXYZ(vi, vx, vy, vz);
      }
      geo.computeVertexNormals();
      return geo;
    };

    const baseCardGeo = new THREE.PlaneGeometry(1.55, 1.55);
    const dummyCard = new THREE.Object3D();

    const islandTrees = WORLD_TREES.filter((t) => t.islandId === island.id);
    for (let i = 0; i < islandTrees.length; i++) {
      const tDef = islandTrees[i];
      const tx = tDef.x - island.center.x;
      const tz = tDef.z - island.center.z;
      const tScale = 0.92 + (i % 3) * 0.14;

      const treeHi = new THREE.Group();

      for (let rIdx = 0; rIdx < 4; rIdx++) {
        const ra = (rIdx / 4) * Math.PI * 2 + i * 0.7;
        const rootCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(Math.cos(ra) * 0.14, 0.72, Math.sin(ra) * 0.14),
          new THREE.Vector3(Math.cos(ra) * 0.44, 0.26, Math.sin(ra) * 0.44),
          new THREE.Vector3(Math.cos(ra) * 0.88, -0.05, Math.sin(ra) * 0.88),
        ]);
        const rootMesh = new THREE.Mesh(new THREE.TubeGeometry(rootCurve, 6, 0.13, 6, false), trunkMat);
        rootMesh.castShadow = true;
        treeHi.add(rootMesh);
      }

      const leanX = ((i % 2) * 2 - 1) * 0.26;
      const leanZ = (((i + 1) % 2) * 2 - 1) * 0.18;
      const trunkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(leanX * 0.4, 1.05, leanZ * 0.3),
        new THREE.Vector3(leanX, 2.25, leanZ),
        new THREE.Vector3(leanX * 0.65, 3.15, leanZ * 0.5),
      ]);
      const mainTrunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 10, 0.26, 9, false), trunkMat);
      mainTrunk.castShadow = true;
      treeHi.add(mainTrunk);

      const cardGeos: THREE.BufferGeometry[] = [];
      const boughSpecs = [
        { angle: 0.35 + i * 0.55, reach: 1.75, y: 3.45, cards: 22 },
        { angle: 1.95 + i * 0.55, reach: 1.6, y: 3.35, cards: 20 },
        { angle: 3.55 + i * 0.55, reach: 1.7, y: 3.5, cards: 22 },
        { angle: 5.05 + i * 0.55, reach: 1.5, y: 3.25, cards: 18 },
      ];
      for (let bi = 0; bi < boughSpecs.length; bi++) {
        const b = boughSpecs[bi];
        const bx = leanX + Math.cos(b.angle) * b.reach;
        const bz = leanZ + Math.sin(b.angle) * b.reach;
        const boughCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(leanX * 0.8, 2.35, leanZ * 0.7),
          new THREE.Vector3(leanX * 0.7 + Math.cos(b.angle) * b.reach * 0.55, b.y - 0.35, leanZ * 0.6 + Math.sin(b.angle) * b.reach * 0.55),
          new THREE.Vector3(bx, b.y, bz),
        ]);
        const boughMesh = new THREE.Mesh(new THREE.TubeGeometry(boughCurve, 6, 0.11, 7, false), trunkMat);
        boughMesh.castShadow = true;
        treeHi.add(boughMesh);

        for (let ci = 0; ci < b.cards; ci++) {
          const ca = (ci / b.cards) * Math.PI * 2 + bi * 1.1;
          const cr = 0.35 + ((ci * 37) % 10) * 0.11;
          const cy = b.y + 0.15 + (((ci * 17) % 10) - 3) * 0.14;
          dummyCard.position.set(bx + Math.cos(ca) * cr, cy, bz + Math.sin(ca) * cr);
          dummyCard.rotation.set(
            ((ci % 5) - 2) * 0.38,
            ca + (ci % 3) * 0.9,
            ((ci % 4) - 1.5) * 0.32,
          );
          const cs = 0.78 + (ci % 4) * 0.18;
          dummyCard.scale.set(cs, cs * 0.88, cs);
          dummyCard.updateMatrix();
          const cg = baseCardGeo.clone();
          cg.applyMatrix4(dummyCard.matrix);
          cardGeos.push(cg);
        }
      }
      for (let ci = 0; ci < 22; ci++) {
        const ca = (ci / 22) * Math.PI * 2;
        const cr = (ci % 3) * 0.48 + 0.22;
        dummyCard.position.set(leanX * 0.6 + Math.cos(ca) * cr, 4.15 + (ci % 4) * 0.22, leanZ * 0.5 + Math.sin(ca) * cr);
        dummyCard.rotation.set(((ci % 5) - 2) * 0.4, ca, ((ci % 3) - 1) * 0.35);
        dummyCard.scale.setScalar(0.95 + (ci % 3) * 0.18);
        dummyCard.updateMatrix();
        const cg = baseCardGeo.clone();
        cg.applyMatrix4(dummyCard.matrix);
        cardGeos.push(cg);
      }
      const mergedFoliage = mergeGeometries(cardGeos, false);
      for (const cg of cardGeos) cg.dispose();
      if (mergedFoliage) {
        const foliageMesh = new THREE.Mesh(mergedFoliage, leafCardMat);
        foliageMesh.castShadow = true;
        foliageMesh.receiveShadow = true;
        treeHi.add(foliageMesh);
      }

      for (let b = 0; b < 3; b++) {
        const ba = (b / 3) * Math.PI * 2 + i;
        const blossom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 1), roseMat);
        blossom.position.set(Math.cos(ba) * 1.05, 0.32, Math.sin(ba) * 1.05);
        treeHi.add(blossom);
      }

      const treeLo = new THREE.Group();
      const loTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.34, 2.5, 6), trunkMat);
      loTrunk.position.y = 1.25;
      const loCards: THREE.BufferGeometry[] = [];
      for (let li = 0; li < 6; li++) {
        dummyCard.position.set(0, 3.6, 0);
        dummyCard.rotation.set((li % 2) * 0.45, (li / 6) * Math.PI, 0);
        dummyCard.scale.setScalar(2.4);
        dummyCard.updateMatrix();
        const cg = baseCardGeo.clone();
        cg.applyMatrix4(dummyCard.matrix);
        loCards.push(cg);
      }
      const loMerged = mergeGeometries(loCards, false);
      for (const cg of loCards) cg.dispose();
      treeLo.add(loTrunk);
      if (loMerged) treeLo.add(new THREE.Mesh(loMerged, leafCardMat));

      const treeLod = new THREE.LOD();
      treeLod.addLevel(treeHi, 0);
      treeLod.addLevel(treeLo, 68);
      treeLod.position.set(tx, 0, tz);
      treeLod.scale.setScalar(tScale);
      treeLod.userData.keepDynamic = true;
      group.add(treeLod);

      if (i % 2 === 0) {
        const rRad = 0.78 + (i % 3) * 0.22;
        const rockHi = new THREE.Group();
        const rock = new THREE.Mesh(sculptBoulderGeo(rRad, i * 2.1 + 1), boulderMat);
        rock.scale.set(1.32, 0.85, 1.08);
        rock.castShadow = true;
        rock.receiveShadow = true;
        rockHi.add(rock);

        const moss = new THREE.Mesh(new THREE.SphereGeometry(rRad * 0.84, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), mossCapMat);
        moss.scale.set(1.22, 0.36, 0.96);
        moss.position.y = rRad * 0.34;
        rockHi.add(moss);

        const rockLo = new THREE.Mesh(new THREE.DodecahedronGeometry(rRad, 0), boulderMat);
        rockLo.scale.set(1.32, 0.72, 1.08);

        const rockLod = new THREE.LOD();
        rockLod.addLevel(rockHi, 0);
        rockLod.addLevel(rockLo, 58);
        rockLod.position.set(tx + Math.cos(i * 1.7) * 2.1, 0.32, tz + Math.sin(i * 1.7) * 2.1);
        rockLod.rotation.y = i * 0.9;
        rockLod.userData.keepDynamic = true;
        group.add(rockLod);
      }
      if (i === 1 && island.radius > 20) {
        // Broken fluted sanctuary ruin arch in outer meadow
        const archAnchor = new THREE.Group();
        archAnchor.position.set(tx * 0.86, 0, tz * 0.86);
        archAnchor.rotation.y = Math.atan2(tx, tz);
        const colL = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 3.1, 8), travertineMat);
        colL.position.set(-1.3, 1.55, 0);
        colL.castShadow = true;
        const colR = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 1.9, 8), travertineMat);
        colR.position.set(1.3, 0.95, 0);
        colR.castShadow = true;
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.36, 0.58), travertineMat);
        lintel.position.set(-0.6, 3.2, 0);
        lintel.rotation.z = -0.06;
        archAnchor.add(colL, colR, lintel);
        group.add(archAnchor);
      }
    }
  }

  // 9. Reflective Sacred Spring Basins, Feeder Streams, PBR Waterfalls & Mist Spray
  if (island.hasWaterfall) {
    const wfMat = new THREE.MeshStandardMaterial({
      map: textures.waterfall,
      color: '#e0f7ff',
      roughness: 0.14,
      metalness: 0.28,
      envMapIntensity: 1.5,
      emissive: new THREE.Color('#7dd3fc'),
      emissiveIntensity: 0.28,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const poolWaterMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.08,
      metalness: 0.42,
      envMapIntensity: 1.85,
      emissive: new THREE.Color('#0284c7'),
      emissiveIntensity: 0.16,
      transparent: true,
      opacity: 0.82,
    });
    const poolBedMat = new THREE.MeshStandardMaterial({
      color: '#0c4a6e',
      roughness: 0.9,
    });
    const foamMat = new THREE.MeshBasicMaterial({
      color: '#f0f9ff',
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });

    // Reflective Sacred Spring Basins feeding waterfall lips
    const islandPools = WORLD_WATER_POOLS.filter((p) => p.islandId === island.id);
    for (const pool of islandPools) {
      const basinBed = new THREE.Mesh(new THREE.CircleGeometry(pool.radius, 28), poolBedMat);
      basinBed.rotation.x = -Math.PI / 2;
      basinBed.position.set(pool.localX, 0.06, pool.localZ);
      group.add(basinBed);

      const basinWater = new THREE.Mesh(new THREE.CircleGeometry(pool.radius, 28), poolWaterMat);
      basinWater.rotation.x = -Math.PI / 2;
      basinWater.position.set(pool.localX, 0.19, pool.localZ);
      basinWater.userData.keepDynamic = true;
      group.add(basinWater);
      animatedParts.waterPools.push(basinWater);

      // Carved stone & mossy rock pool curb stones
      const stoneCount = 14;
      for (let s = 0; s < stoneCount; s++) {
        const sa = (s / stoneCount) * Math.PI * 2;
        const rimStone = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.48 + (s % 2) * 0.22, 0),
          s % 3 === 0 ? travertineMat : marbleMat,
        );
        rimStone.scale.set(1.25, 0.45, 0.95);
        rimStone.position.set(
          pool.localX + Math.cos(sa) * (pool.radius + 0.12),
          0.18,
          pool.localZ + Math.sin(sa) * (pool.radius + 0.12),
        );
        rimStone.rotation.y = sa;
        rimStone.receiveShadow = true;
        group.add(rimStone);
      }

      // Shallow connecting stream channels leading out to waterfall lips
      for (const a of pool.feedAngles) {
        const lipX = Math.cos(a) * (island.radius - 0.15);
        const lipZ = Math.sin(a) * (island.radius - 0.15);
        const sx = lipX - pool.localX;
        const sz = lipZ - pool.localZ;
        const len = Math.hypot(sx, sz);
        const channel = new THREE.Mesh(new THREE.PlaneGeometry(3.1, len + 0.8), poolWaterMat);
        channel.rotation.x = -Math.PI / 2;
        channel.rotation.z = -Math.atan2(sx, sz);
        channel.position.set((pool.localX + lipX) * 0.5, 0.18, (pool.localZ + lipZ) * 0.5);
        channel.userData.keepDynamic = true;
        group.add(channel);
        animatedParts.waterPools.push(channel);
      }
    }

    const angles = [0.65, 2.35];
    for (const a of angles) {
      const wf = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 29), wfMat);
      wf.position.set(
        Math.cos(a) * (island.radius - 0.15),
        -14.2,
        Math.sin(a) * (island.radius - 0.15),
      );
      wf.lookAt(
        Math.cos(a) * (island.radius + 10),
        -14.2,
        Math.sin(a) * (island.radius + 10),
      );
      group.add(wf);
      animatedParts.waterfalls.push(wf);

      // Lip foam crest
      const crestMist = new THREE.Mesh(new THREE.SphereGeometry(2.5, 12, 8), foamMat);
      crestMist.scale.set(1.5, 0.52, 1.4);
      crestMist.position.set(
        Math.cos(a) * (island.radius - 0.25),
        -0.25,
        Math.sin(a) * (island.radius - 0.25),
      );
      group.add(crestMist);

      // Plunge spray ring into cloud sea below
      const plungeMist = new THREE.Mesh(new THREE.SphereGeometry(3.4, 12, 8), foamMat);
      plungeMist.scale.set(1.7, 0.48, 1.7);
      plungeMist.position.set(
        Math.cos(a) * (island.radius + 0.35),
        -27.5,
        Math.sin(a) * (island.radius + 0.35),
      );
      group.add(plungeMist);
    }
  }

  if (animatedParts.haloRing) animatedParts.haloRing.userData.keepDynamic = true;
  for (const c of animatedParts.crystals) c.userData.keepDynamic = true;
  for (const wf of animatedParts.waterfalls) wf.userData.keepDynamic = true;
  for (const wp of animatedParts.waterPools) wp.userData.keepDynamic = true;
  for (const bn of animatedParts.banners) bn.userData.keepDynamic = true;
  optimizeStaticGroup(group);

  return { group, animatedParts };
}

export function buildBridgeMesh(
  bridge: BridgeDef,
  textures: ProceduralTextureLibrary,
): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#f5f2ea',
    map: textures.stoneMasonry.map,
    normalMap: textures.stoneMasonry.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: textures.stoneMasonry.roughnessMap,
    roughness: 0.62,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#e8bc52',
    map: textures.goldFiligree.map,
    normalMap: textures.goldFiligree.normalMap,
    metalness: 0.82,
    roughness: 0.24,
  });

  const segments = 14;
  const dx = bridge.to.x - bridge.from.x;
  const dy = bridge.to.y - bridge.from.y;
  const dz = bridge.to.z - bridge.from.z;
  const totalLen = Math.hypot(dx, dz);
  const segLen = totalLen / segments;
  const yaw = Math.atan2(dx, dz);

  for (let i = 0; i < segments; i++) {
    const t = (i + 0.5) / segments;
    const archLift = Math.sin(t * Math.PI) * 1.1;
    const px = bridge.from.x + dx * t;
    const py = bridge.from.y + dy * t + archLift;
    const pz = bridge.from.z + dz * t;

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(bridge.width, 0.65, segLen + 0.25),
      stoneMat,
    );
    deck.position.set(px, py - 0.32, pz);
    deck.rotation.y = yaw;
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);

    if (i % 3 === 1) {
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.3, 8), stoneMat);
        const offsetX = Math.cos(yaw) * (bridge.width * 0.46) * side;
        const offsetZ = -Math.sin(yaw) * (bridge.width * 0.46) * side;
        post.position.set(px + offsetX, py + 0.62, pz + offsetZ);
        post.castShadow = true;
        group.add(post);

        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 10, 8),
          new THREE.MeshStandardMaterial({
            color: '#fffbeb',
            emissive: '#fbbf24',
            emissiveIntensity: 2.0,
          }),
        );
        orb.position.set(px + offsetX, py + 1.38, pz + offsetZ);
        group.add(orb);
      }
    }

    if (i === 3 || i === 7 || i === 11) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(bridge.width * 0.72, 11.5, 1.25), stoneMat);
      pillar.position.set(px, py - 6.1, pz);
      pillar.rotation.y = yaw;
      pillar.castShadow = true;
      group.add(pillar);

      const archRib = new THREE.Mesh(
        new THREE.TorusGeometry(2.4, 0.34, 8, 16, Math.PI),
        stoneMat,
      );
      archRib.position.set(px, py - 2.6, pz);
      archRib.rotation.y = yaw + Math.PI / 2;
      group.add(archRib);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(bridge.width * 0.85, 0.36, 1.5), goldMat);
      trim.position.set(px, py - 0.82, pz);
      trim.rotation.y = yaw;
      group.add(trim);
    }
  }

  optimizeStaticGroup(group);
  return group;
}

export function createRainbowArc(): THREE.Group {
  const group = new THREE.Group();
  const colors = ['#fb7185', '#fb923c', '#facc15', '#4ade80', '#38bdf8', '#818cf8', '#c084fc'];
  colors.forEach((hex, idx) => {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(42 + idx * 0.75, 0.38, 8, 64, Math.PI),
      new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    group.add(band);
  });
  group.position.set(36, 4, -14);
  group.rotation.y = -0.35;
  return group;
}

export function createSkyBalloon(color: string): THREE.Group {
  const group = new THREE.Group();
  const envelope = new THREE.Mesh(
    new THREE.SphereGeometry(2.3, 18, 14),
    new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.08 }),
  );
  envelope.scale.set(1, 1.24, 1);
  envelope.position.y = 3.2;
  group.add(envelope);

  const goldRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.32, 0.12, 8, 24),
    new THREE.MeshStandardMaterial({ color: '#f5d37a', metalness: 0.8, roughness: 0.22 }),
  );
  goldRing.rotation.x = Math.PI / 2;
  goldRing.position.y = 3.1;
  group.add(goldRing);

  const basket = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.9, 1.1),
    new THREE.MeshStandardMaterial({ color: '#8a5a36', roughness: 0.85 }),
  );
  basket.position.y = -0.3;
  group.add(basket);

  return group;
}

export function createSkyRingMesh(): THREE.Group {
  const group = new THREE.Group();
  const outer = new THREE.Mesh(
    new THREE.TorusGeometry(3.2, 0.16, 10, 32),
    new THREE.MeshStandardMaterial({
      color: '#fef08a',
      emissive: '#f59e0b',
      emissiveIntensity: 1.8,
      metalness: 0.8,
      roughness: 0.18,
    }),
  );
  group.add(outer);

  const inner = new THREE.Mesh(
    new THREE.TorusGeometry(2.55, 0.08, 8, 28),
    new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
    }),
  );
  group.add(inner);

  return group;
}

export function createSkyShrineMesh(
  accentColor: string,
  textures: ProceduralTextureLibrary,
): {
  group: THREE.Group;
  crystal: THREE.Mesh;
  beacon: THREE.Mesh;
} {
  const group = new THREE.Group();
  const marbleMat = new THREE.MeshStandardMaterial({
    color: '#faf8f2',
    map: textures.marble.map,
    normalMap: textures.marble.normalMap,
    roughness: 0.28,
    metalness: 0.08,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#e6b84c',
    metalness: 0.85,
    roughness: 0.22,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.8, 0.5, 8), marbleMat);
  base.position.y = 0.25;
  base.receiveShadow = true;
  group.add(base);

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.0, 1.6, 8), marbleMat);
  pedestal.position.y = 1.25;
  pedestal.castShadow = true;
  group.add(pedestal);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.08, 8, 24), goldMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 2.1;
  group.add(ring);

  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.76, 0),
    new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 1.85,
      roughness: 0.12,
      metalness: 0.25,
    }),
  );
  crystal.position.y = 3.15;
  crystal.castShadow = true;
  group.add(crystal);

  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.65, 24, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  beacon.position.y = 12.5;
  group.add(beacon);

  return { group, crystal, beacon };
}

export interface DoveAgent {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  orbitRadius: number;
  orbitSpeed: number;
  altitude: number;
  phase: number;
}

export function createDoveFlock(count = 16): DoveAgent[] {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#fffbeb',
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  const doves: DoveAgent[] = [];

  for (let i = 0; i < count; i++) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.68, 6), mat);
    body.rotation.x = Math.PI / 2;
    group.add(body);

    const wingGeo = new THREE.BoxGeometry(0.72, 0.04, 0.24);
    const leftWing = new THREE.Mesh(wingGeo, mat);
    leftWing.position.set(-0.34, 0.04, 0);
    const rightWing = new THREE.Mesh(wingGeo, mat);
    rightWing.position.set(0.34, 0.04, 0);
    group.add(leftWing, rightWing);

    doves.push({
      group,
      leftWing,
      rightWing,
      orbitRadius: 24 + (i % 5) * 9,
      orbitSpeed: 0.24 + (i % 4) * 0.05,
      altitude: 14 + (i % 6) * 4.5,
      phase: (i / count) * Math.PI * 2,
    });
  }

  return doves;
}

/**
 * Distant floating archipelago silhouettes (14 horizon spires & citadels) merged into 2-3 draw calls
 * to create Zelda-style aerial-perspective scale and open-world vistas.
 */
export function createDistantHorizonIslands(): THREE.Group {
  const group = new THREE.Group();
  const cliffMat = new THREE.MeshStandardMaterial({
    color: '#91b4d8',
    roughness: 0.9,
    metalness: 0.05,
    fog: true,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: '#dbeaf7',
    roughness: 0.82,
    metalness: 0.05,
    fog: true,
  });
  const spireGoldMat = new THREE.MeshStandardMaterial({
    color: '#f5d78c',
    emissive: '#fbbf24',
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.65,
    fog: true,
  });

  const count = 14;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + 0.18;
    const dist = 198 + (i % 4) * 30;
    const px = Math.cos(angle) * dist;
    const pz = Math.sin(angle) * dist;
    const py = -4 + ((i * 7) % 5) * 9.5;
    const radius = 15 + (i % 3) * 9;
    const depth = 24 + (i % 4) * 11;

    const cliffGeo = displaceCliffGeometry(
      new THREE.ConeGeometry(radius, depth, 14, 5),
      i * 4.3 + 2.1,
      0.22,
      0.48,
      depth * 0.5,
    );
    const cliff = new THREE.Mesh(cliffGeo, cliffMat);
    cliff.position.set(px, py - depth * 0.5, pz);
    cliff.rotation.x = Math.PI;
    cliff.rotation.y = i * 0.7;
    group.add(cliff);

    // Secondary terraced shoulder ledge for organic silhouette
    const shelfGeo = displaceCliffGeometry(
      new THREE.ConeGeometry(radius * 0.52, depth * 0.62, 10, 4),
      i * 7.9,
      0.25,
      0.62,
      depth * 0.31,
    );
    const shelf = new THREE.Mesh(shelfGeo, cliffMat);
    shelf.rotation.x = Math.PI;
    shelf.position.set(px + Math.cos(angle + 1.1) * radius * 0.55, py - depth * 0.36, pz + Math.sin(angle + 1.1) * radius * 0.55);
    group.add(shelf);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.96, radius * 0.88, 2.8, 12), topMat);
    cap.position.set(px, py + 0.8, pz);
    group.add(cap);

    // Every 3rd distant island has a slender celestial spire + faint golden halo
    if (i % 3 === 0) {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(2.8, 26, 6), topMat);
      spire.position.set(px, py + 14, pz);
      group.add(spire);

      const halo = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.42, 6, 20), spireGoldMat);
      halo.position.set(px, py + 26, pz);
      halo.rotation.y = angle;
      group.add(halo);
    }
  }

  optimizeStaticGroup(group);
  return group;
}

function createSoftCloudPuffTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const blobs = [
      { x: 64, y: 66, r: 46, a: 0.75 },
      { x: 42, y: 72, r: 34, a: 0.55 },
      { x: 86, y: 72, r: 34, a: 0.55 },
      { x: 54, y: 50, r: 32, a: 0.5 },
      { x: 76, y: 52, r: 30, a: 0.45 },
    ];
    for (const b of blobs) {
      const grad = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, b.r);
      grad.addColorStop(0, `rgba(255, 255, 255, ${b.a})`);
      grad.addColorStop(0.55, `rgba(244, 249, 255, ${b.a * 0.65})`);
      grad.addColorStop(1, 'rgba(230, 242, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface LayeredCloudSystem {
  group: THREE.Group;
  update: (elapsed: number, cameraPos: THREE.Vector3, tintHex: THREE.Color) => void;
  dispose: () => void;
}

/**
 * Multi-layered soft volumetric-look cloud sea + high drifting cirrus wisps using InstancedMesh (2 draw calls total).
 */
export function createLayeredCloudSystem(isSoftwareGpu: boolean): LayeredCloudSystem {
  const group = new THREE.Group();
  const cloudTex = createSoftCloudPuffTexture();

  const lowerCount = isSoftwareGpu ? 34 : 64;
  const highCount = isSoftwareGpu ? 16 : 28;

  const lowerGeo = new THREE.PlaneGeometry(1, 1);
  const lowerMat = new THREE.MeshBasicMaterial({
    map: cloudTex,
    color: '#ffffff',
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  });
  const lowerMesh = new THREE.InstancedMesh(lowerGeo, lowerMat, lowerCount);
  group.add(lowerMesh);

  const highGeo = new THREE.PlaneGeometry(1, 1);
  const highMat = new THREE.MeshBasicMaterial({
    map: cloudTex,
    color: '#f8fcff',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  });
  const highMesh = new THREE.InstancedMesh(highGeo, highMat, highCount);
  group.add(highMesh);

  interface CloudItem {
    baseX: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    speed: number;
    phase: number;
  }

  const lowerItems: CloudItem[] = [];
  for (let i = 0; i < lowerCount; i++) {
    const angle = (i / lowerCount) * Math.PI * 2 + (i % 5) * 0.35;
    const dist = 16 + ((i * 41) % 190);
    lowerItems.push({
      baseX: Math.cos(angle) * dist,
      y: -26 + (i % 5) * 3.1,
      z: Math.sin(angle) * dist,
      sx: 34 + (i % 4) * 12,
      sy: 16 + (i % 3) * 5,
      speed: 0.35 + (i % 4) * 0.16,
      phase: i * 0.7,
    });
  }

  const highItems: CloudItem[] = [];
  for (let i = 0; i < highCount; i++) {
    const angle = (i / highCount) * Math.PI * 2 + 0.4;
    const dist = 95 + ((i * 53) % 165);
    highItems.push({
      baseX: Math.cos(angle) * dist,
      y: 38 + (i % 4) * 6.5,
      z: Math.sin(angle) * dist,
      sx: 44 + (i % 4) * 14,
      sy: 15 + (i % 3) * 4,
      speed: 0.65 + (i % 3) * 0.25,
      phase: i * 1.1,
    });
  }

  const dummy = new THREE.Object3D();
  const whiteColor = new THREE.Color('#ffffff');

  const update = (elapsed: number, cameraPos: THREE.Vector3, tintColor: THREE.Color) => {
    lowerMat.color.copy(tintColor);
    highMat.color.copy(tintColor).lerp(whiteColor, 0.45);

    for (let i = 0; i < lowerItems.length; i++) {
      const c = lowerItems[i];
      const x = c.baseX + Math.sin(elapsed * 0.05 * c.speed + c.phase) * 14;
      dummy.position.set(x, c.y, c.z);
      dummy.lookAt(cameraPos.x, c.y + 8, cameraPos.z);
      dummy.scale.set(c.sx, c.sy, 1);
      dummy.updateMatrix();
      lowerMesh.setMatrixAt(i, dummy.matrix);
    }
    lowerMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < highItems.length; i++) {
      const c = highItems[i];
      const x = c.baseX + Math.sin(elapsed * 0.04 * c.speed + c.phase) * 20;
      dummy.position.set(x, c.y, c.z);
      dummy.lookAt(cameraPos.x, c.y, cameraPos.z);
      dummy.scale.set(c.sx, c.sy, 1);
      dummy.updateMatrix();
      highMesh.setMatrixAt(i, dummy.matrix);
    }
    highMesh.instanceMatrix.needsUpdate = true;
  };

  const dispose = () => {
    lowerGeo.dispose();
    lowerMat.dispose();
    highGeo.dispose();
    highMat.dispose();
    cloudTex.dispose();
  };

  return { group, update, dispose };
}

export interface InteractiveMeadowGrassSystem {
  group: THREE.Group;
  update: (elapsed: number, playerPos: THREE.Vector3, gustX: number, gustY: number, gustZ: number, gustStrength: number) => void;
  dispose: () => void;
}

function buildCrossedGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const bladeCount = 4;
  const rootColor = [0.15, 0.4, 0.21];
  const midColor = [0.36, 0.72, 0.34];
  const tipColor = [0.74, 0.94, 0.48];

  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI + i * 0.37;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const offsetX = cosA * (i % 2 === 0 ? 0.06 : -0.05);
    const offsetZ = sinA * (i % 2 === 0 ? 0.06 : -0.05);
    const leanX = -sinA * (0.14 + (i % 2) * 0.08);
    const leanZ = cosA * (0.14 + (i % 2) * 0.08);
    const hw = 0.062;
    const h = 0.56 + (i % 3) * 0.14;

    const bx0 = offsetX - cosA * hw;
    const bz0 = offsetZ - sinA * hw;
    const bx1 = offsetX + cosA * hw;
    const bz1 = offsetZ + sinA * hw;

    const mx0 = offsetX - cosA * hw * 0.58 + leanX * 0.42;
    const mz0 = offsetZ - sinA * hw * 0.58 + leanZ * 0.42;
    const mx1 = offsetX + cosA * hw * 0.58 + leanX * 0.42;
    const mz1 = offsetZ + sinA * hw * 0.58 + leanZ * 0.42;
    const my = h * 0.54;

    const tx = offsetX + leanX * 1.18;
    const tz = offsetZ + leanZ * 1.18;

    // Tri 1
    positions.push(bx0, 0, bz0, bx1, 0, bz1, mx1, my, mz1);
    colors.push(...rootColor, ...rootColor, ...midColor);
    // Tri 2
    positions.push(bx0, 0, bz0, mx1, my, mz1, mx0, my, mz0);
    colors.push(...rootColor, ...midColor, ...midColor);
    // Tri 3
    positions.push(mx0, my, mz0, mx1, my, mz1, tx, h, tz);
    colors.push(...midColor, ...midColor, ...tipColor);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 1-draw-call InstancedMesh interactive 3D meadow grass + 1-draw-call wildflowers.
 * Responds to travelling wind waves, player foot parting, gust/ability impulses, and distance smoothstep taper.
 */
export function createInteractiveMeadowGrass(
  isSoftwareGpu: boolean,
  quality: 'high' | 'medium' | 'low',
): InteractiveMeadowGrassSystem {
  const group = new THREE.Group();
  const maxGrass = isSoftwareGpu ? 1200 : quality === 'high' ? 4200 : quality === 'medium' ? 2500 : 900;
  const maxFlowers = isSoftwareGpu ? 220 : quality === 'high' ? 560 : quality === 'medium' ? 340 : 140;

  // Deterministic pseudo-random helper
  let rngState = 13379;
  const rand = () => {
    rngState = (rngState * 16807) % 2147483647;
    return (rngState - 1) / 2147483646;
  };

  const grassGeo = buildCrossedGrassTuftGeometry();
  const grassMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide,
    emissive: new THREE.Color('#1f5a2e'),
    emissiveIntensity: 0.14,
  });

  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = WORLD_WIND_UNIFORM;
    shader.uniforms.uPlayerPos = WORLD_GRASS_PLAYER_UNIFORM;
    shader.uniforms.uGust = WORLD_GRASS_GUST_UNIFORM;
    shader.vertexShader =
      `uniform float uWindTime;\nuniform vec3 uPlayerPos;\nuniform vec4 uGust;\n` +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `vec4 instLocal = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          instLocal = instanceMatrix * instLocal;
        #endif
        vec4 wPos = modelMatrix * instLocal;
        float hMask = clamp(position.y / 0.85, 0.0, 1.0);
        float hBend = hMask * hMask;
        float distFade = 1.0 - smoothstep(52.0, 86.0, length(wPos.xz - uPlayerPos.xz));
        float windWave = sin(wPos.x * 0.21 + uWindTime * 2.15) * cos(wPos.z * 0.18 + uWindTime * 1.65);
        wPos.x += (windWave * 0.24 + 0.07) * hBend;
        wPos.z += sin(wPos.z * 0.25 + uWindTime * 1.8) * 0.14 * hBend;
        vec2 toBlade = wPos.xz - uPlayerPos.xz;
        float pDist = length(toBlade);
        if (pDist < 2.35 && abs(wPos.y - uPlayerPos.y) < 2.6) {
          float push = (1.0 - pDist / 2.35);
          vec2 dir = pDist > 0.001 ? toBlade / pDist : vec2(1.0, 0.0);
          wPos.xz += dir * push * 0.72 * hBend;
          wPos.y -= push * 0.3 * hBend;
        }
        vec2 fromGust = wPos.xz - uGust.xz;
        float gDist = length(fromGust);
        if (uGust.w > 0.01 && gDist < 8.5 && abs(wPos.y - uGust.y) < 5.0) {
          float gPush = (1.0 - gDist / 8.5) * uGust.w;
          vec2 gDir = gDist > 0.001 ? fromGust / gDist : vec2(0.0, 1.0);
          wPos.xz += gDir * gPush * 1.05 * hBend;
        }
        wPos.y -= (1.0 - distFade) * hMask * 0.65;
        vec4 mvPosition = viewMatrix * wPos;
        gl_Position = projectionMatrix * mvPosition;`,
      )
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        varying vec3 vGrassWPos;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vGrassWPos = wPos.xyz;`,
      );
    shader.uniforms.uSunDir = SHARED_SUN_DIR;
    shader.fragmentShader =
      `uniform vec3 uSunDir;\nvarying vec3 vGrassWPos;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `vec3 gView = normalize(cameraPosition - vGrassWPos);
        float gBack = pow(clamp(dot(gView, -uSunDir), 0.0, 1.0), 3.0);
        gl_FragColor.rgb += vec3(0.76, 0.96, 0.48) * gBack * 0.34;
        #include <dithering_fragment>`,
      );
  };

  const flowerGeo = new THREE.OctahedronGeometry(0.16, 1);
  flowerGeo.scale(1.1, 0.55, 1.1);
  const flowerMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.42,
    emissive: new THREE.Color('#fef3c7'),
    emissiveIntensity: 0.22,
  });
  applySubsurfaceScattering(flowerMat, {
    color: '#fef08a',
    strength: 0.44,
    wrap: 0.25,
  });

  const nonAbyssal = WORLD_ISLANDS.filter((isl) => isl.theme !== 'abyssal');
  const dummy = new THREE.Object3D();
  const grassMatrices: THREE.Matrix4[] = [];
  const grassColors: THREE.Color[] = [];
  const flowerMatrices: THREE.Matrix4[] = [];
  const flowerColors: THREE.Color[] = [];

  const grassTints = [
    new THREE.Color('#c8f5ba'),
    new THREE.Color('#e3f7b0'),
    new THREE.Color('#a6ebbb'),
    new THREE.Color('#daf0c0'),
  ];
  const flowerPalette = [
    new THREE.Color('#fffef5'),
    new THREE.Color('#fde68a'),
    new THREE.Color('#fbcfe8'),
    new THREE.Color('#bae6fd'),
  ];

  // Weight spawn counts toward citadel & larger islands; groom yaw & length along coherent celestial wind flow
  for (let i = 0; i < maxGrass; i++) {
    const isl =
      i < maxGrass * 0.42
        ? nonAbyssal[0]
        : nonAbyssal[Math.floor(rand() * nonAbyssal.length)];
    const plazaR = getPlazaRadius(isl);
    const minR = plazaR + 0.35;
    const maxR = isl.radius - 0.9;
    if (maxR <= minR) continue;
    const ang = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand() * (maxR * maxR - minR * minR) + minR * minR);
    const wx = isl.center.x + Math.cos(ang) * rad;
    const wz = isl.center.z + Math.sin(ang) * rad;
    if (getWaterPoolAt(wx, wz)) continue;
    const radialRatio = (rad - minR) / Math.max(0.1, maxR - minR);
    // Grooming: coherent wind-flow direction + gentle height taper toward cliff rim & plaza edge
    const flowYaw = Math.sin(wx * 0.055) * 0.42 + Math.cos(wz * 0.048) * 0.32 + 0.45 + (rand() - 0.5) * 0.28;
    const lengthTaper = 0.78 + Math.sin(radialRatio * Math.PI) * 0.42;
    const scale = (0.72 + rand() * 0.65) * lengthTaper;
    dummy.position.set(wx, isl.center.y + 0.08, wz);
    dummy.rotation.set(0.08 + (rand() - 0.5) * 0.05, flowYaw, 0.06 + (rand() - 0.5) * 0.05);
    dummy.scale.set(scale, scale * (0.9 + rand() * 0.35), scale);
    dummy.updateMatrix();
    grassMatrices.push(dummy.matrix.clone());
    grassColors.push(grassTints[i % grassTints.length]);
  }

  for (let i = 0; i < maxFlowers; i++) {
    const isl =
      i < maxFlowers * 0.45
        ? nonAbyssal[0]
        : nonAbyssal[Math.floor(rand() * nonAbyssal.length)];
    const plazaR = getPlazaRadius(isl);
    const minR = plazaR + 0.55;
    const maxR = isl.radius - 1.2;
    if (maxR <= minR) continue;
    const ang = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand() * (maxR * maxR - minR * minR) + minR * minR);
    const wx = isl.center.x + Math.cos(ang) * rad;
    const wz = isl.center.z + Math.sin(ang) * rad;
    if (getWaterPoolAt(wx, wz)) continue;
    const scale = 0.75 + rand() * 0.65;
    dummy.position.set(wx, isl.center.y + 0.48 + rand() * 0.22, wz);
    dummy.rotation.set(rand() * 0.3, Math.sin(wx * 0.05) + 0.4, rand() * 0.3);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    flowerMatrices.push(dummy.matrix.clone());
    flowerColors.push(
      isl.theme === 'rainbow' && i % 2 === 0
        ? flowerPalette[2]
        : flowerPalette[i % flowerPalette.length],
    );
  }

  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassMatrices.length);
  for (let i = 0; i < grassMatrices.length; i++) {
    grassMesh.setMatrixAt(i, grassMatrices[i]);
    grassMesh.setColorAt(i, grassColors[i]);
  }
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  grassMesh.receiveShadow = true;
  grassMesh.computeBoundingSphere();
  grassMesh.frustumCulled = true;
  group.add(grassMesh);

  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerMatrices.length);
  for (let i = 0; i < flowerMatrices.length; i++) {
    flowerMesh.setMatrixAt(i, flowerMatrices[i]);
    flowerMesh.setColorAt(i, flowerColors[i]);
  }
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  flowerMesh.computeBoundingSphere();
  flowerMesh.frustumCulled = true;
  group.add(flowerMesh);

  const update = (
    elapsed: number,
    playerPos: THREE.Vector3,
    gustX: number,
    gustY: number,
    gustZ: number,
    gustStrength: number,
  ) => {
    WORLD_WIND_UNIFORM.value = elapsed;
    WORLD_GRASS_PLAYER_UNIFORM.value.copy(playerPos);
    WORLD_GRASS_GUST_UNIFORM.value.set(gustX, gustY, gustZ, gustStrength);
  };

  const dispose = () => {
    grassGeo.dispose();
    grassMat.dispose();
    flowerGeo.dispose();
    flowerMat.dispose();
  };

  return { group, update, dispose };
}

/**
 * Item #9 (Instancing + Culling): 1-draw-call InstancedMesh meadow pebbles/stones
 * and floating luminous sky crystal shards with frustum culling.
 */
export function createInstancedWorldProps(
  textures: ProceduralTextureLibrary,
  isSoftwareGpu: boolean,
  quality: 'high' | 'medium' | 'low',
): { group: THREE.Group; update: (elapsed: number) => void; dispose: () => void } {
  const group = new THREE.Group();
  const pebbleCount = isSoftwareGpu ? 160 : quality === 'high' ? 360 : quality === 'medium' ? 220 : 100;
  const shardCount = isSoftwareGpu ? 36 : quality === 'high' ? 72 : 42;

  let seed = 8821;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const pebbleGeo = new THREE.DodecahedronGeometry(0.18, 1);
  const pebbleMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    map: textures.cliffRock.map,
    normalMap: textures.cliffRock.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.82,
  });

  const dummy = new THREE.Object3D();
  const nonAbyssal = WORLD_ISLANDS.filter((isl) => isl.theme !== 'abyssal');
  const pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbleCount);
  let pIdx = 0;
  for (let i = 0; i < pebbleCount; i++) {
    const isl = i < pebbleCount * 0.45 ? nonAbyssal[0] : nonAbyssal[Math.floor(rand() * nonAbyssal.length)];
    const minR = getPlazaRadius(isl) + 0.2;
    const maxR = isl.radius - 0.8;
    if (maxR <= minR) continue;
    const ang = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand() * (maxR * maxR - minR * minR) + minR * minR);
    const wx = isl.center.x + Math.cos(ang) * rad;
    const wz = isl.center.z + Math.sin(ang) * rad;
    dummy.position.set(wx, isl.center.y + 0.04, wz);
    dummy.rotation.set(rand() * 0.6, rand() * Math.PI * 2, rand() * 0.6);
    dummy.scale.set(0.7 + rand() * 1.1, 0.4 + rand() * 0.45, 0.7 + rand() * 1.1);
    dummy.updateMatrix();
    pebbleMesh.setMatrixAt(pIdx++, dummy.matrix);
  }
  pebbleMesh.count = pIdx;
  pebbleMesh.instanceMatrix.needsUpdate = true;
  pebbleMesh.receiveShadow = true;
  pebbleMesh.computeBoundingSphere();
  pebbleMesh.frustumCulled = true;
  group.add(pebbleMesh);

  const shardGeo = new THREE.OctahedronGeometry(0.32, 0);
  const shardMat = new THREE.MeshStandardMaterial({
    color: '#e0f2fe',
    emissive: new THREE.Color('#7dd3fc'),
    emissiveIntensity: 0.75,
    roughness: 0.15,
    metalness: 0.2,
  });
  const shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
  const shardBase: Array<{ x: number; y: number; z: number; s: number; phase: number }> = [];
  for (let i = 0; i < shardCount; i++) {
    const isl = WORLD_ISLANDS[i % WORLD_ISLANDS.length];
    const ang = rand() * Math.PI * 2;
    const rad = isl.radius + 4 + rand() * 18;
    const bx = isl.center.x + Math.cos(ang) * rad;
    const by = isl.center.y + 2.5 + rand() * 14;
    const bz = isl.center.z + Math.sin(ang) * rad;
    const s = 0.65 + rand() * 1.15;
    shardBase.push({ x: bx, y: by, z: bz, s, phase: rand() * Math.PI * 2 });
    dummy.position.set(bx, by, bz);
    dummy.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5);
    dummy.scale.set(s * 0.65, s * 1.8, s * 0.65);
    dummy.updateMatrix();
    shardMesh.setMatrixAt(i, dummy.matrix);
  }
  shardMesh.instanceMatrix.needsUpdate = true;
  shardMesh.computeBoundingSphere();
  shardMesh.frustumCulled = true;
  group.add(shardMesh);

  const update = (elapsed: number) => {
    for (let i = 0; i < shardBase.length; i++) {
      const sb = shardBase[i];
      dummy.position.set(sb.x, sb.y + Math.sin(elapsed * 0.9 + sb.phase) * 0.85, sb.z);
      dummy.rotation.set(0.2, elapsed * 0.45 + sb.phase, 0.15);
      dummy.scale.set(sb.s * 0.65, sb.s * 1.8, sb.s * 0.65);
      dummy.updateMatrix();
      shardMesh.setMatrixAt(i, dummy.matrix);
    }
    shardMesh.instanceMatrix.needsUpdate = true;
  };

  const dispose = () => {
    pebbleGeo.dispose();
    pebbleMat.dispose();
    shardGeo.dispose();
    shardMat.dispose();
  };

  return { group, update, dispose };
}
