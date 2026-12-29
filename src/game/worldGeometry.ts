import * as THREE from 'three';
import type { WingStyle } from './progression';
import { WORLD_BRIDGES, WORLD_ISLANDS, type BridgeDef, type IslandDef } from './worldData';

export interface AngelRig {
  root: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  halo: THREE.Mesh;
  shieldBubble: THREE.Mesh;
}

const WING_PALETTES: Record<WingStyle, { primary: string; tip: string; halo: string }> = {
  'seraph-white': { primary: '#ffffff', tip: '#fef3c7', halo: '#ffd86b' },
  'dawn-gold': { primary: '#fff4d2', tip: '#f59e0b', halo: '#fde047' },
  'azure-sky': { primary: '#e0f2fe', tip: '#38bdf8', halo: '#7dd3fc' },
  'prism-rose': { primary: '#fce7f3', tip: '#f472b6', halo: '#fbcfe8' },
};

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
  const geo = new THREE.SphereGeometry(420, 32, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color('#1959c2') },
      midColor: { value: new THREE.Color('#6dbbf8') },
      horizonColor: { value: new THREE.Color('#fff1d0') },
      bottomColor: { value: new THREE.Color('#cfe6ff') },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition).y;
        vec3 col;
        if (h >= 0.0) {
          vec3 lower = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
          col = mix(lower, topColor, smoothstep(0.2, 0.85, h));
        } else {
          col = mix(horizonColor, bottomColor, smoothstep(0.0, -0.35, h));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

export function createAngelModel(options: {
  wingStyle?: WingStyle;
  wingColor?: string;
  haloColor?: string;
  robeColor?: string;
  scale?: number;
  isEnemy?: boolean;
  isBoss?: boolean;
}): AngelRig {
  const root = new THREE.Group();
  const palette = options.wingStyle ? WING_PALETTES[options.wingStyle] : null;
  const wingPrimary = options.wingColor ?? palette?.primary ?? '#ffffff';
  const wingTip = palette?.tip ?? (options.isEnemy ? '#9333ea' : '#fde68a');
  const haloHex = options.haloColor ?? palette?.halo ?? '#ffd86b';
  const robeHex = options.robeColor ?? (options.isEnemy ? '#1e1b2e' : '#fafaf9');

  const robeMat = new THREE.MeshStandardMaterial({
    color: robeHex,
    roughness: 0.42,
    metalness: options.isEnemy ? 0.35 : 0.12,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: options.isEnemy ? '#c026d3' : '#e5b94c',
    roughness: 0.25,
    metalness: 0.72,
    emissive: options.isEnemy ? '#581c87' : '#855c11',
    emissiveIntensity: 0.35,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: options.isEnemy ? '#d8d4e8' : '#ffe8d6',
    roughness: 0.55,
  });

  // Flowing celestial robe
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.35, 14), robeMat);
  skirt.position.y = 0.7;
  skirt.castShadow = true;
  root.add(skirt);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.65, 12), robeMat);
  torso.position.y = 1.4;
  torso.castShadow = true;
  root.add(torso);

  // Golden sash / shoulder mantle
  const sash = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 8, 18), goldMat);
  sash.rotation.x = Math.PI / 2;
  sash.position.y = 1.65;
  root.add(sash);

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 14), skinMat);
  head.position.y = 2.02;
  head.castShadow = true;
  root.add(head);

  // Hair crown
  const hairMat = new THREE.MeshStandardMaterial({
    color: options.isEnemy ? '#1f1635' : '#f3d9a4',
    roughness: 0.5,
  });
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.285, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6),
    hairMat,
  );
  hair.position.y = 2.06;
  root.add(hair);

  // Floating luminous halo
  const haloMat = new THREE.MeshStandardMaterial({
    color: haloHex,
    emissive: haloHex,
    emissiveIntensity: 1.4,
    roughness: 0.15,
    metalness: 0.6,
  });
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(options.isBoss ? 0.54 : 0.34, 0.036, 10, 28),
    haloMat,
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 2.52;
  root.add(halo);

  // Articulated multi-feather angel wings
  const buildWing = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.22, 1.56, -0.22);

    const primaryMat = new THREE.MeshStandardMaterial({
      color: wingPrimary,
      emissive: wingPrimary,
      emissiveIntensity: options.isEnemy ? 0.2 : 0.35,
      roughness: 0.3,
    });
    const tipMat = new THREE.MeshStandardMaterial({
      color: wingTip,
      emissive: wingTip,
      emissiveIntensity: 0.45,
      roughness: 0.28,
    });

    const featherCount = options.isBoss ? 7 : 5;
    for (let i = 0; i < featherCount; i++) {
      const ratio = i / (featherCount - 1);
      const length = 1.65 - ratio * 0.72;
      const feather = new THREE.Mesh(
        new THREE.BoxGeometry(length, 0.24 - ratio * 0.06, 0.06),
        i === 0 || i === featherCount - 1 ? tipMat : primaryMat,
      );
      feather.position.set(side * (0.55 + length * 0.38), 0.32 - ratio * 0.74, -0.06 * i);
      feather.rotation.z = side * (0.36 - ratio * 0.75);
      feather.rotation.y = -side * 0.18;
      pivot.add(feather);
    }

    return pivot;
  };

  const leftWing = buildWing(-1);
  const rightWing = buildWing(1);
  root.add(leftWing, rightWing);

  // Optional shield aura bubble (hidden unless shield buff active)
  const shieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 20, 16),
    new THREE.MeshBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.22,
      wireframe: true,
    }),
  );
  shieldBubble.position.y = 1.25;
  shieldBubble.visible = false;
  root.add(shieldBubble);

  if (options.scale) {
    root.scale.setScalar(options.scale);
  }

  return { root, leftWing, rightWing, halo, shieldBubble };
}

export function buildIslandMesh(island: IslandDef): {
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

  // Craggy tapered floating rock underside
  const rockMat = new THREE.MeshStandardMaterial({
    color: isAbyssal ? '#3b3252' : '#7b8794',
    roughness: 0.88,
    flatShading: true,
  });
  const underRock = new THREE.Mesh(
    new THREE.ConeGeometry(island.radius * 0.96, island.thickness, 11),
    rockMat,
  );
  underRock.rotation.x = Math.PI;
  underRock.position.y = -island.thickness * 0.5 - 0.5;
  underRock.receiveShadow = true;
  group.add(underRock);

  // Secondary crag spikes around underside for authentic fantasy floating island silhouette
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + 0.5;
    const subRock = new THREE.Mesh(
      new THREE.ConeGeometry(island.radius * 0.34, island.thickness * 0.72, 7),
      rockMat,
    );
    subRock.rotation.x = Math.PI;
    subRock.position.set(
      Math.cos(angle) * island.radius * 0.45,
      -island.thickness * 0.38,
      Math.sin(angle) * island.radius * 0.45,
    );
    group.add(subRock);
  }

  // Lush emerald grass plateau (or dusk slate on abyssal spire)
  const grassMat = new THREE.MeshStandardMaterial({
    color: isAbyssal ? '#312e59' : island.theme === 'rainbow' ? '#49ad76' : '#3d9968',
    roughness: 0.78,
  });
  const topSlab = new THREE.Mesh(
    new THREE.CylinderGeometry(island.radius, island.radius * 0.96, 1.1, 24),
    grassMat,
  );
  topSlab.position.y = -0.45;
  topSlab.receiveShadow = true;
  group.add(topSlab);

  // Alabaster marble plaza disc in center
  const marbleMat = new THREE.MeshStandardMaterial({
    color: isAbyssal ? '#463f63' : '#f8f6f0',
    roughness: 0.35,
    metalness: 0.08,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: isAbyssal ? '#be185d' : '#e0b354',
    roughness: 0.28,
    metalness: 0.75,
    emissive: isAbyssal ? '#701a75' : '#855c11',
    emissiveIntensity: 0.25,
  });

  const plaza = new THREE.Mesh(
    new THREE.CylinderGeometry(island.radius * 0.66, island.radius * 0.69, 0.22, 24),
    marbleMat,
  );
  plaza.position.y = 0.06;
  plaza.receiveShadow = true;
  group.add(plaza);

  const plazaRim = new THREE.Mesh(
    new THREE.TorusGeometry(island.radius * 0.67, 0.16, 8, 36),
    goldMat,
  );
  plazaRim.rotation.x = Math.PI / 2;
  plazaRim.position.y = 0.18;
  group.add(plazaRim);

  // Grand White & Gold Cathedral Spire (photo-1 & photo-3)
  if (island.hasCathedral) {
    const cathedral = new THREE.Group();
    cathedral.position.set(0, 0.15, isAbyssal ? -3 : -9);

    const baseHall = new THREE.Mesh(new THREE.BoxGeometry(11, 7.5, 9), marbleMat);
    baseHall.position.y = 3.75;
    baseHall.castShadow = true;
    cathedral.add(baseHall);

    // Central soaring spire
    const mainTower = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.6, 15, 8), marbleMat);
    mainTower.position.y = 11.5;
    mainTower.castShadow = true;
    cathedral.add(mainTower);

    const mainRoof = new THREE.Mesh(new THREE.ConeGeometry(3.1, 8.5, 8), goldMat);
    mainRoof.position.y = 23.1;
    cathedral.add(mainRoof);

    // Twin flanking Gothic spires
    for (const sx of [-5.2, 5.2]) {
      const sideTower = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.8, 11.5, 8), marbleMat);
      sideTower.position.set(sx, 8.2, 1.2);
      cathedral.add(sideTower);

      const sideRoof = new THREE.Mesh(new THREE.ConeGeometry(1.65, 5.2, 8), goldMat);
      sideRoof.position.set(sx, 16.4, 1.2);
      cathedral.add(sideRoof);
    }

    // Glowing stained-glass arched portal
    const windowMat = new THREE.MeshStandardMaterial({
      color: isAbyssal ? '#f43f5e' : '#fef08a',
      emissive: isAbyssal ? '#e11d48' : '#f59e0b',
      emissiveIntensity: 1.5,
    });
    const portal = new THREE.Mesh(new THREE.BoxGeometry(2.6, 4.8, 0.35), windowMat);
    portal.position.set(0, 3.2, 4.55);
    cathedral.add(portal);

    group.add(cathedral);
  }

  // Massive Glowing Halo Ring over the Grand Citadel (photo-1)
  if (island.hasHaloRing) {
    const haloGroup = new THREE.Group();
    haloGroup.position.set(0, 29, -9);

    const haloMat = new THREE.MeshStandardMaterial({
      color: '#fffbeb',
      emissive: '#fde047',
      emissiveIntensity: 1.7,
      transparent: true,
      opacity: 0.92,
    });
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(18, 0.42, 12, 64), haloMat);
    outerRing.rotation.x = Math.PI / 2;
    haloGroup.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(9.5, 0.28, 10, 48),
      new THREE.MeshStandardMaterial({
        color: '#e0f2fe',
        emissive: '#7dd3fc',
        emissiveIntensity: 1.5,
      }),
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 3.2;
    haloGroup.add(innerRing);

    // Radiant light pillar beaming straight up through the halo
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 2.2, 55, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#fff9db',
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    beam.position.y = 14;
    haloGroup.add(beam);

    group.add(haloGroup);
    animatedParts.haloRing = haloGroup;
  }

  // Blue-domed Marble Pavilion (photo-5)
  if (island.hasPavilion) {
    const pav = new THREE.Group();
    pav.position.set(0, 0.15, -4);
    const domeMat = new THREE.MeshStandardMaterial({
      color: '#3b82f6',
      roughness: 0.25,
      metalness: 0.55,
      emissive: '#1d4ed8',
      emissiveIntensity: 0.2,
    });

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 4.6, 10), marbleMat);
      col.position.set(Math.cos(a) * 3.2, 2.3, Math.sin(a) * 3.2);
      pav.add(col);
    }
    const cornice = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 0.45, 16), marbleMat);
    cornice.position.y = 4.75;
    pav.add(cornice);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(3.3, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      domeMat,
    );
    dome.position.y = 4.95;
    pav.add(dome);

    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.5, 8), goldMat);
    finial.position.y = 8.9;
    pav.add(finial);

    group.add(pav);
  }

  // Glowing Golden / Abyssal Crystals (photo-4)
  if (island.hasCrystals) {
    const crystalColor = isAbyssal ? '#e11d48' : '#fbbf24';
    const crystalMat = new THREE.MeshStandardMaterial({
      color: crystalColor,
      emissive: crystalColor,
      emissiveIntensity: 1.1,
      roughness: 0.15,
      metalness: 0.3,
    });
    const positions = [
      { x: -island.radius * 0.55, z: 3, h: 4.6 },
      { x: island.radius * 0.52, z: -2, h: 5.4 },
      { x: 2, z: -island.radius * 0.54, h: 4.1 },
    ];
    for (const pos of positions) {
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.4, 0), crystalMat);
      crystal.scale.set(0.85, pos.h * 0.55, 0.85);
      crystal.position.set(pos.x, pos.h * 0.65, pos.z);
      group.add(crystal);
      animatedParts.crystals.push(crystal);
    }
  }

  // Lush trees & white rose bushes around island perimeter
  if (!isAbyssal) {
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#7c5a3c', roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#2f8f5b', roughness: 0.75 });
    const roseMat = new THREE.MeshStandardMaterial({
      color: island.theme === 'rainbow' ? '#f9a8d4' : '#fffdf7',
      emissive: island.theme === 'rainbow' ? '#db2777' : '#fef3c7',
      emissiveIntensity: 0.25,
    });

    const treeCount = island.radius > 20 ? 7 : 3;
    for (let i = 0; i < treeCount; i++) {
      const angle = (i / treeCount) * Math.PI * 2 + 0.35;
      const r = island.radius * 0.78;
      const tx = Math.cos(angle) * r;
      const tz = Math.sin(angle) * r;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.35, 2.2, 6), trunkMat);
      trunk.position.set(tx, 1.1, tz);
      group.add(trunk);

      const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.55, 0), leafMat);
      canopy.position.set(tx, 2.8, tz);
      group.add(canopy);

      const blossom = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), roseMat);
      blossom.position.set(tx + 0.6, 0.55, tz + 0.5);
      group.add(blossom);
    }
  }

  // Cascading Crystal Waterfalls pouring into the cloud sea (photo-1, 3, 4, 5)
  if (island.hasWaterfall) {
    const wfMat = new THREE.MeshBasicMaterial({
      color: '#bfefff',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const angles = [0.65, 2.35];
    for (const a of angles) {
      const wf = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 28), wfMat.clone());
      wf.position.set(
        Math.cos(a) * (island.radius - 0.2),
        -13.8,
        Math.sin(a) * (island.radius - 0.2),
      );
      wf.lookAt(
        Math.cos(a) * (island.radius + 10),
        -13.8,
        Math.sin(a) * (island.radius + 10),
      );
      group.add(wf);
      animatedParts.waterfalls.push(wf);

      // Mist ring at cliff lip
      const mist = new THREE.Mesh(
        new THREE.SphereGeometry(2.1, 10, 8),
        new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45 }),
      );
      mist.scale.set(1.3, 0.55, 1.3);
      mist.position.set(
        Math.cos(a) * (island.radius - 0.3),
        -0.3,
        Math.sin(a) * (island.radius - 0.3),
      );
      group.add(mist);
    }
  }

  return { group, animatedParts };
}

export function buildBridgeMesh(bridge: BridgeDef): THREE.Group {
  const group = new THREE.Group();
  const marbleMat = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.48 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#e5b94c',
    metalness: 0.65,
    roughness: 0.3,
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
      marbleMat,
    );
    deck.position.set(px, py - 0.32, pz);
    deck.rotation.y = yaw;
    deck.receiveShadow = true;
    group.add(deck);

    // Balustrade posts every 3 segments
    if (i % 3 === 1) {
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.25, 8), marbleMat);
        const offsetX = Math.cos(yaw) * (bridge.width * 0.46) * side;
        const offsetZ = -Math.sin(yaw) * (bridge.width * 0.46) * side;
        post.position.set(px + offsetX, py + 0.6, pz + offsetZ);
        group.add(post);

        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 8, 8),
          new THREE.MeshBasicMaterial({ color: '#fef08a' }),
        );
        orb.position.set(px + offsetX, py + 1.35, pz + offsetZ);
        group.add(orb);
      }
    }

    // Arched stone support pillars underneath
    if (i === 3 || i === 7 || i === 11) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(bridge.width * 0.75, 11, 1.2), marbleMat);
      pillar.position.set(px, py - 6.0, pz);
      pillar.rotation.y = yaw;
      group.add(pillar);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(bridge.width * 0.85, 0.4, 1.5), goldMat);
      trim.position.set(px, py - 0.85, pz);
      trim.rotation.y = yaw;
      group.add(trim);
    }
  }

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
        opacity: 0.38,
        depthWrite: false,
      }),
    );
    group.add(band);
  });
  group.position.set(36, 4, -14);
  group.rotation.y = -0.35;
  return group;
}

export function createPegasusModel(): {
  root: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
} {
  const root = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#fef9c3',
    emissiveIntensity: 0.3,
    roughness: 0.25,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#fde047',
    emissive: '#f59e0b',
    emissiveIntensity: 0.7,
  });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.65, 1.6, 8, 14), whiteMat);
  body.rotation.x = Math.PI / 2;
  root.add(body);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 1.25, 10), whiteMat);
  neck.position.set(0, 0.75, 1.0);
  neck.rotation.x = 0.45;
  root.add(neck);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.95), whiteMat);
  head.position.set(0, 1.25, 1.48);
  root.add(head);

  const mane = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.85, 0.45), goldMat);
  mane.position.set(0, 0.95, 0.85);
  root.add(mane);

  const makeWing = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.55, 0.4, 0.1);
    for (let i = 0; i < 4; i++) {
      const feather = new THREE.Mesh(
        new THREE.BoxGeometry(2.6 - i * 0.4, 0.22, 0.14),
        i === 0 ? goldMat : whiteMat,
      );
      feather.position.set(side * (1.2 - i * 0.15), 0.35 - i * 0.28, -i * 0.18);
      feather.rotation.z = side * (0.2 - i * 0.14);
      pivot.add(feather);
    }
    return pivot;
  };

  const leftWing = makeWing(-1);
  const rightWing = makeWing(1);
  root.add(leftWing, rightWing);
  root.scale.setScalar(1.35);

  return { root, leftWing, rightWing };
}

export function createSkyBalloon(color: string): THREE.Group {
  const group = new THREE.Group();
  const envelope = new THREE.Mesh(
    new THREE.SphereGeometry(2.3, 16, 14),
    new THREE.MeshStandardMaterial({ color, roughness: 0.45 }),
  );
  envelope.scale.set(1, 1.22, 1);
  envelope.position.y = 3.2;
  group.add(envelope);

  const goldRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.32, 0.12, 8, 24),
    new THREE.MeshStandardMaterial({ color: '#f5d37a', metalness: 0.7, roughness: 0.25 }),
  );
  goldRing.rotation.x = Math.PI / 2;
  goldRing.position.y = 3.1;
  group.add(goldRing);

  const basket = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.9, 1.1),
    new THREE.MeshStandardMaterial({ color: '#92613b', roughness: 0.85 }),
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
      emissiveIntensity: 1.2,
      metalness: 0.7,
      roughness: 0.2,
    }),
  );
  group.add(outer);

  const inner = new THREE.Mesh(
    new THREE.TorusGeometry(2.55, 0.08, 8, 28),
    new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.75,
    }),
  );
  group.add(inner);

  return group;
}

export function createSkyShrineMesh(accentColor: string): {
  group: THREE.Group;
  crystal: THREE.Mesh;
  beacon: THREE.Mesh;
} {
  const group = new THREE.Group();
  const marbleMat = new THREE.MeshStandardMaterial({ color: '#faf8f2', roughness: 0.35 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#e0b354',
    metalness: 0.75,
    roughness: 0.25,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.8, 0.5, 8), marbleMat);
  base.position.y = 0.25;
  group.add(base);

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.0, 1.6, 8), marbleMat);
  pedestal.position.y = 1.25;
  group.add(pedestal);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.08, 8, 24), goldMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 2.1;
  group.add(ring);

  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.72, 0),
    new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 1.4,
      roughness: 0.15,
    }),
  );
  crystal.position.y = 3.1;
  group.add(crystal);

  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.65, 24, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false,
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

export function createDoveFlock(count = 14): DoveAgent[] {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#fffbeb',
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  const doves: DoveAgent[] = [];

  for (let i = 0; i < count; i++) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.65, 6), mat);
    body.rotation.x = Math.PI / 2;
    group.add(body);

    const wingGeo = new THREE.BoxGeometry(0.65, 0.04, 0.24);
    const leftWing = new THREE.Mesh(wingGeo, mat);
    leftWing.position.set(-0.32, 0.04, 0);
    const rightWing = new THREE.Mesh(wingGeo, mat);
    rightWing.position.set(0.32, 0.04, 0);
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

