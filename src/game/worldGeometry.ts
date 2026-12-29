import * as THREE from 'three';
import { WORLD_BRIDGES, WORLD_ISLANDS, type BridgeDef, type IslandDef } from './worldData';
import type { ProceduralTextureLibrary } from './proceduralTextures';
import { optimizeStaticGroup } from './meshOptimizer';

export const WORLD_WIND_UNIFORM = { value: 0 };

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
  animatedParts: { haloRing?: THREE.Object3D; waterfalls: THREE.Mesh[]; crystals: THREE.Mesh[] };
} {
  const group = new THREE.Group();
  group.position.set(island.center.x, island.center.y, island.center.z);

  const animatedParts: {
    haloRing?: THREE.Object3D;
    waterfalls: THREE.Mesh[];
    crystals: THREE.Mesh[];
  } = { waterfalls: [], crystals: [] };

  const isAbyssal = island.theme === 'abyssal';

  // 1. PBR Normal-Mapped Craggy Tapered Floating Cliff Underside
  const rockMat = new THREE.MeshStandardMaterial({
    color: isAbyssal ? '#463a66' : '#c9d2dc',
    map: textures.cliffRock.map,
    normalMap: textures.cliffRock.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughnessMap: textures.cliffRock.roughnessMap,
    roughness: 0.92,
  });

  const underRock = new THREE.Mesh(
    new THREE.ConeGeometry(island.radius * 0.97, island.thickness, 14),
    rockMat,
  );
  underRock.rotation.x = Math.PI;
  underRock.position.y = -island.thickness * 0.5 - 0.45;
  underRock.receiveShadow = true;
  group.add(underRock);

  // Sculpted cliff buttresses around underside
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + 0.35;
    const subRock = new THREE.Mesh(
      new THREE.ConeGeometry(island.radius * 0.32, island.thickness * 0.78, 8),
      rockMat,
    );
    subRock.rotation.x = Math.PI;
    subRock.position.set(
      Math.cos(angle) * island.radius * 0.52,
      -island.thickness * 0.56,
      Math.sin(angle) * island.radius * 0.52,
    );
    group.add(subRock);
  }

  // 2. Lush Zelda-Style Painterly Meadow Plateau (with Normal & Roughness maps)
  const grassMat = new THREE.MeshStandardMaterial({
    color: isAbyssal ? '#3c3368' : island.theme === 'rainbow' ? '#d4f5df' : '#d0f0d6',
    map: textures.meadowGrass.map,
    normalMap: textures.meadowGrass.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.meadowGrass.roughnessMap,
    roughness: 0.88,
  });

  const topSlab = new THREE.Mesh(
    new THREE.CylinderGeometry(island.radius, island.radius * 0.95, 1.15, 32),
    grassMat,
  );
  topSlab.position.y = -0.48;
  topSlab.receiveShadow = true;
  group.add(topSlab);

  // 3. Alabaster Marble & Clearcoat Reflective Plaza (MeshPhysicalMaterial reserved for central plaza)
  const marbleMat = new THREE.MeshStandardMaterial({
    color: isAbyssal ? '#524775' : '#ffffff',
    map: textures.marble.map,
    normalMap: textures.marble.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: textures.marble.roughnessMap,
    roughness: 0.34,
    metalness: 0.08,
  });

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

  const plaza = new THREE.Mesh(
    new THREE.CylinderGeometry(island.radius * 0.66, island.radius * 0.69, 0.24, 36),
    plazaMat,
  );
  plaza.position.y = 0.06;
  plaza.receiveShadow = true;
  group.add(plaza);

  const plazaRim = new THREE.Mesh(
    new THREE.TorusGeometry(island.radius * 0.67, 0.2, 12, 48),
    goldMat,
  );
  plazaRim.rotation.x = Math.PI / 2;
  plazaRim.position.y = 0.2;
  plazaRim.castShadow = true;
  plazaRim.receiveShadow = true;
  group.add(plazaRim);

  // Ornamental Corinthian Marble Colonnade Arc along northern rim on Citadel (photo-1)
  if (island.theme === 'citadel') {
    for (let i = -3; i <= 3; i++) {
      if (Math.abs(i) < 1) continue;
      const a = Math.PI + i * 0.32;
      const r = island.radius * 0.64;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 5.2, 12), marbleMat);
      col.position.set(Math.sin(a) * r, 2.7, Math.cos(a) * r);
      col.castShadow = true;
      col.receiveShadow = true;
      group.add(col);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.35, 0.95), goldMat);
      cap.position.set(Math.sin(a) * r, 5.4, Math.cos(a) * r);
      group.add(cap);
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

    // Fluted Facade Columns + Golden Architrave
    for (const cx of [-4.6, -2.5, 2.5, 4.6]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 8.2, 12), marbleMat);
      col.position.set(cx, 5.6, 4.75);
      col.castShadow = true;
      cathedral.add(col);
    }
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.55, 9.8), goldMat);
    cornice.position.y = 9.8;
    cathedral.add(cornice);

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

      const pinnacle = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.2, 6), goldMat);
      pinnacle.position.set(side * 8.1, 9.2, 0);
      cathedral.add(pinnacle);
    }

    // Central Octagonal Bell Tower + Tiered Gilded Spire
    const mainTower = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 3.6, 15.5, 8), marbleMat);
    mainTower.position.y = 14.5;
    mainTower.castShadow = true;
    cathedral.add(mainTower);

    const towerCrown = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.25, 8, 24), goldMat);
    towerCrown.rotation.x = Math.PI / 2;
    towerCrown.position.y = 22.1;
    cathedral.add(towerCrown);

    const mainRoof = new THREE.Mesh(new THREE.ConeGeometry(3.2, 9.2, 8), goldMat);
    mainRoof.position.y = 26.8;
    mainRoof.castShadow = true;
    cathedral.add(mainRoof);

    // Twin Flanking Gothic Spires
    for (const sx of [-5.6, 5.6]) {
      const sideTower = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.85, 12.5, 8), marbleMat);
      sideTower.position.set(sx, 11.2, 1.2);
      sideTower.castShadow = true;
      cathedral.add(sideTower);

      const sideRoof = new THREE.Mesh(new THREE.ConeGeometry(1.7, 5.8, 8), goldMat);
      sideRoof.position.set(sx, 20.2, 1.2);
      sideRoof.castShadow = true;
      cathedral.add(sideRoof);
    }

    // Glowing Stained-Glass Portal + Circular Gothic Rose Window
    const windowMat = new THREE.MeshStandardMaterial({
      color: isAbyssal ? '#fb7185' : '#fef08a',
      emissive: isAbyssal ? '#e11d48' : '#f59e0b',
      emissiveIntensity: 1.9,
      roughness: 0.12,
    });
    const portal = new THREE.Mesh(new THREE.BoxGeometry(2.8, 5.2, 0.35), windowMat);
    portal.position.set(0, 4.4, 4.62);
    cathedral.add(portal);

    const roseFrame = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.18, 10, 24), goldMat);
    roseFrame.position.set(0, 8.2, 4.72);
    cathedral.add(roseFrame);

    const roseGlass = new THREE.Mesh(new THREE.CircleGeometry(1.42, 24), windowMat);
    roseGlass.position.set(0, 8.2, 4.68);
    cathedral.add(roseGlass);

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

  // 8. Stylized Multi-Cluster Zelda Trees & Blooming Rose Bushes (SSS backlit foliage)
  if (!isAbyssal) {
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#6e4e35',
      normalMap: textures.cliffRock.normalMap,
      roughness: 0.9,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: '#34995f',
      roughness: 0.62,
      emissive: new THREE.Color('#277a42'),
      emissiveIntensity: 0.22,
    });
    leafMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = WORLD_WIND_UNIFORM;
      shader.vertexShader =
        `uniform float uWindTime;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float swayPhase = position.x * 0.45 + position.z * 0.35 + uWindTime * 1.9;
           float heightFactor = max(0.0, transformed.y - 1.5) * 0.045;
           transformed.x += sin(swayPhase) * heightFactor;
           transformed.z += cos(swayPhase * 0.85) * heightFactor * 0.7;`,
        );
    };
    const roseMat = new THREE.MeshStandardMaterial({
      color: island.theme === 'rainbow' ? '#f9a8d4' : '#fffdf7',
      emissive: island.theme === 'rainbow' ? '#db2777' : '#fef3c7',
      emissiveIntensity: 0.34,
      roughness: 0.45,
    });

    const treeCount = island.radius > 20 ? 8 : 3;
    for (let i = 0; i < treeCount; i++) {
      const angle = (i / treeCount) * Math.PI * 2 + 0.35;
      const r = island.radius * 0.78;
      const tx = Math.cos(angle) * r;
      const tz = Math.sin(angle) * r;
      const tree = new THREE.Group();
      tree.position.set(tx, 0, tz);

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, 2.5, 7), trunkMat);
      trunk.position.y = 1.25;
      trunk.castShadow = true;
      tree.add(trunk);

      // 3 overlapping stylized leaf clouds (much richer than 1 sphere)
      const puffs = [
        { x: 0, y: 3.1, z: 0, s: 1.45 },
        { x: 0.85, y: 2.65, z: 0.4, s: 1.05 },
        { x: -0.75, y: 2.75, z: -0.35, s: 1.12 },
      ];
      for (const pf of puffs) {
        const canopy = new THREE.Mesh(new THREE.IcosahedronGeometry(pf.s, 1), leafMat);
        canopy.position.set(pf.x, pf.y, pf.z);
        canopy.castShadow = true;
        canopy.receiveShadow = true;
        tree.add(canopy);
      }

      // Blooming white/pink rose clusters
      for (let b = 0; b < 3; b++) {
        const blossom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), roseMat);
        blossom.position.set(0.75 + (b - 1) * 0.45, 0.45 + (b % 2) * 0.25, 0.65);
        tree.add(blossom);
      }

      group.add(tree);
    }
  }

  // 9. Reflective PBR Waterfalls, Crest Foam & Plunge Mist Spray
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
    const foamMat = new THREE.MeshBasicMaterial({
      color: '#f0f9ff',
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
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
    color: '#9dbfe0',
    roughness: 0.9,
    metalness: 0.05,
    fog: true,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: '#dcebf7',
    roughness: 0.8,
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
    const dist = 205 + (i % 4) * 32;
    const px = Math.cos(angle) * dist;
    const pz = Math.sin(angle) * dist;
    const py = -4 + ((i * 7) % 5) * 9.5;
    const radius = 14 + (i % 3) * 8;
    const depth = 22 + (i % 4) * 10;

    const cliff = new THREE.Mesh(new THREE.ConeGeometry(radius, depth, 7), cliffMat);
    cliff.position.set(px, py - depth * 0.5, pz);
    cliff.rotation.x = Math.PI;
    cliff.rotation.y = i * 0.7;
    group.add(cliff);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.96, radius * 0.88, 2.8, 7), topMat);
    cap.position.set(px, py + 0.8, pz);
    group.add(cap);

    // Every 3rd distant island has a slender celestial spire + faint golden halo
    if (i % 3 === 0) {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(2.6, 22, 6), topMat);
      spire.position.set(px, py + 12, pz);
      group.add(spire);

      const halo = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.38, 6, 20), spireGoldMat);
      halo.position.set(px, py + 24, pz);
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
