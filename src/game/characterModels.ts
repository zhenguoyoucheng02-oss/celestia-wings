import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WingStyle } from './progression';
import type { ProceduralTextureLibrary } from './proceduralTextures';
import { optimizeStaticGroup } from './meshOptimizer';

export interface HeroCharacterRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  lowerLeftWing?: THREE.Group;
  lowerRightWing?: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  hairBack: THREE.Group;
  capePivot: THREE.Group;
  halo: THREE.Group;
  orbitProp?: THREE.Group;
  shieldBubble: THREE.Mesh;
  setBlinking: (blinking: boolean) => void;
}

export interface PegasusRig {
  root: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
}

export type CharacterArchetype =
  | 'protagonist'
  | 'seraphiel'
  | 'aetherion'
  | 'lumina'
  | 'caelia'
  | 'enemy'
  | 'boss-noctis';

const WING_PALETTES: Record<WingStyle, { primary: string; tip: string; halo: string; eye: string; hair: string; accent: string }> = {
  'seraph-white': { primary: '#ffffff', tip: '#fde68a', halo: '#ffd86b', eye: '#38bdf8', hair: '#f7d57a', accent: '#2563eb' },
  'dawn-gold':    { primary: '#fff7de', tip: '#f59e0b', halo: '#fde047', eye: '#f59e0b', hair: '#f5c25b', accent: '#d97706' },
  'azure-sky':    { primary: '#eef8ff', tip: '#38bdf8', halo: '#7dd3fc', eye: '#0284c7', hair: '#bae6fd', accent: '#0ea5e9' },
  'prism-rose':   { primary: '#fff1f7', tip: '#f472b6', halo: '#fbcfe8', eye: '#ec4899', hair: '#fbcfe8', accent: '#db2777' },
};

/**
 * Generates a high-craft painted anime-fantasy face texture (eyes with dual catchlights,
 * eyelashes, delicate brows, soft blush, warm skin shading) mapped onto the head sphere.
 */
function createAnimeFaceTexture(
  eyeColor: string,
  isCorrupted: boolean,
  blinkClosed = false,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(4, 4);

  // Base warm porcelain skin with realistic facial contouring & SSS warmth
  const skinGrad = ctx.createRadialGradient(128, 146, 18, 128, 152, 95);
  skinGrad.addColorStop(0, isCorrupted ? '#dcd7ec' : '#fff1e2');
  skinGrad.addColorStop(0.55, isCorrupted ? '#cec8e2' : '#ffe6d0');
  skinGrad.addColorStop(1, isCorrupted ? '#b5accf' : '#f2c3a7');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle cheek & nose-bridge SSS warmth
  const cheekGradL = ctx.createRadialGradient(88, 162, 2, 88, 162, 22);
  cheekGradL.addColorStop(0, isCorrupted ? 'rgba(139,92,246,0.28)' : 'rgba(244,120,114,0.44)');
  cheekGradL.addColorStop(1, 'rgba(244,120,114,0)');
  ctx.fillStyle = cheekGradL;
  ctx.fillRect(64, 138, 48, 48);

  const cheekGradR = ctx.createRadialGradient(168, 162, 2, 168, 162, 22);
  cheekGradR.addColorStop(0, isCorrupted ? 'rgba(139,92,246,0.28)' : 'rgba(244,120,114,0.44)');
  cheekGradR.addColorStop(1, 'rgba(244,120,114,0)');
  ctx.fillStyle = cheekGradR;
  ctx.fillRect(144, 138, 48, 48);

  // Nose-bridge soft highlight & philtrum contour
  const noseHi = ctx.createLinearGradient(128, 138, 128, 163);
  noseHi.addColorStop(0, 'rgba(255,255,255,0)');
  noseHi.addColorStop(0.6, 'rgba(255,255,255,0.28)');
  noseHi.addColorStop(1, 'rgba(180,115,88,0.18)');
  ctx.fillStyle = noseHi;
  ctx.fillRect(125.5, 138, 5, 25);

  // Draw AAA studio-grade eyes at UV front center (x=101, 155, y=144)
  const drawEye = (cx: number, flip: number) => {
    ctx.save();
    if (blinkClosed) {
      ctx.strokeStyle = '#1e1b2e';
      ctx.lineWidth = 3.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, 143, 14, Math.PI * 0.14, Math.PI * 0.86);
      ctx.stroke();

      ctx.strokeStyle = isCorrupted ? '#3b2c59' : '#785a3a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx - 13, 125);
      ctx.quadraticCurveTo(cx, 121, cx + 13, 126);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Eye socket soft ambient shading
    const socketGrad = ctx.createRadialGradient(cx, 144, 8, cx, 144, 19);
    socketGrad.addColorStop(0, 'rgba(155,95,78,0.18)');
    socketGrad.addColorStop(1, 'rgba(155,95,78,0)');
    ctx.fillStyle = socketGrad;
    ctx.beginPath();
    ctx.arc(cx, 144, 19, 0, Math.PI * 2);
    ctx.fill();

    // Sclera with realistic upper-lid cast shadow gradient
    const scleraGrad = ctx.createLinearGradient(cx, 130, cx, 158);
    scleraGrad.addColorStop(0, isCorrupted ? '#1e1633' : '#cfd8e8');
    scleraGrad.addColorStop(0.26, isCorrupted ? '#261b40' : '#f8fafc');
    scleraGrad.addColorStop(1, isCorrupted ? '#1e1633' : '#ffffff');
    ctx.fillStyle = scleraGrad;
    ctx.beginPath();
    ctx.ellipse(cx, 144, 15.4, 14.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Inner corner tearduct warmth
    ctx.fillStyle = isCorrupted ? 'rgba(168,85,247,0.35)' : 'rgba(244,140,140,0.45)';
    ctx.beginPath();
    ctx.arc(cx + 12.8 * flip, 145, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Rich multi-layered iris gradient
    const ig = ctx.createLinearGradient(cx, 130, cx, 158);
    ig.addColorStop(0, '#090f1f');
    ig.addColorStop(0.4, eyeColor);
    ig.addColorStop(0.84, isCorrupted ? '#fda4af' : '#fef08a');
    ig.addColorStop(1, '#ffffff');
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.ellipse(cx, 145, 10.8, 12.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 20 fine radial iris fiber spokes
    ctx.strokeStyle = 'rgba(255,255,255,0.24)';
    ctx.lineWidth = 0.55;
    for (let a = 0; a < 20; a++) {
      const ang = (a / 20) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * 4.2, 145 + Math.sin(ang) * 4.9);
      ctx.lineTo(cx + Math.cos(ang) * 10.1, 145 + Math.sin(ang) * 11.4);
      ctx.stroke();
    }

    // Outer limbal ring
    ctx.strokeStyle = 'rgba(12,18,36,0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx, 145, 10.8, 12.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Pupil + subtle inner rim
    ctx.fillStyle = isCorrupted ? '#f43f5e' : '#080e1c';
    ctx.beginPath();
    ctx.ellipse(cx, 145, 4.4, 5.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lower corneal crescent bounce + dual starlight catchlights
    ctx.strokeStyle = 'rgba(255,255,255,0.68)';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(cx, 145, 8.6, Math.PI * 0.22, Math.PI * 0.78);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - 3.9 * flip, 137.8, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + 3.2 * flip, 151.2, 2.0, 0, Math.PI * 2);
    ctx.fill();

    // Upper curved eyelash + outer lash flick + double-eyelid crease
    ctx.strokeStyle = '#191626';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, 146, 15.6, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();

    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx - 14.5 * flip, 138);
    ctx.lineTo(cx - 18.0 * flip, 135.5);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(135,78,64,0.52)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(cx, 144, 18.4, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();

    ctx.lineWidth = 1.15;
    ctx.strokeStyle = 'rgba(30,27,46,0.42)';
    ctx.beginPath();
    ctx.arc(cx, 145, 14.5, Math.PI * 0.24, Math.PI * 0.76);
    ctx.stroke();

    // Expressive layered eyebrow
    ctx.strokeStyle = isCorrupted ? '#3b2c59' : '#6e5032';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - 13, 121.5);
    ctx.quadraticCurveTo(cx, 116.5, cx + 13, 122.5);
    ctx.stroke();
    ctx.restore();
  };

  drawEye(102, 1);
  drawEye(154, -1);

  // Delicate nose shadow
  ctx.fillStyle = 'rgba(175,112,84,0.45)';
  ctx.beginPath();
  ctx.arc(128, 161.5, 2.0, 0, Math.PI * 2);
  ctx.fill();

  // Sculpted lips (Cupid's bow upper line + soft glossy lower lip)
  ctx.fillStyle = isCorrupted ? 'rgba(120,65,130,0.4)' : 'rgba(235,126,118,0.36)';
  ctx.beginPath();
  ctx.ellipse(128, 179, 8.2, 3.0, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = isCorrupted ? '#5b3a63' : '#bf6558';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(119.5, 177.2);
  ctx.quadraticCurveTo(128, isCorrupted ? 174.5 : 181.5, 136.5, 177.2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.ellipse(128, 180.5, 4.2, 1.0, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a single sculpted curved feather blade geometry (tapered tip, central quill curvature)
 * shared across wing layers for crisp Zelda-style silhouette and low draw cost.
 */
function createFeatherGeometry(length: number, width: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(length * 0.35, width * 0.65, length * 0.82, width * 0.28);
  shape.quadraticCurveTo(length * 0.98, width * 0.08, length, 0);
  shape.quadraticCurveTo(length * 0.86, -width * 0.34, length * 0.35, -width * 0.42);
  shape.quadraticCurveTo(length * 0.1, -width * 0.22, 0, 0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 1,
    curveSegments: 4,
  });
  geo.center();
  geo.translate(length * 0.46, 0, 0);
  return geo;
}

interface CachedWingGeometrySet {
  spine: THREE.BufferGeometry;
  primary: THREE.BufferGeometry;
  tip: THREE.BufferGeometry;
}

const WING_GEO_CACHE: Partial<Record<-1 | 1, CachedWingGeometrySet>> = {};

function getCachedWingGeometry(side: -1 | 1): CachedWingGeometrySet {
  const existing = WING_GEO_CACHE[side];
  if (existing) return existing;

  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(side * 0.45, 0.38, -0.08),
    new THREE.Vector3(side * 1.15, 0.56, -0.18),
    new THREE.Vector3(side * 1.72, 0.32, -0.24),
  ]);
  const spine = new THREE.TubeGeometry(archCurve, 10, 0.042, 6, false);

  const longFeatherGeo = createFeatherGeometry(1.18, 0.22);
  const midFeatherGeo = createFeatherGeometry(0.76, 0.19);
  const covertGeo = createFeatherGeometry(0.44, 0.16);

  const primaryParts: THREE.BufferGeometry[] = [];
  const tipParts: THREE.BufferGeometry[] = [];
  const dummy = new THREE.Object3D();

  // Layer 1: Primary sweeping outer flight feathers (7 long curved plumes)
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const anchor = archCurve.getPoint(0.28 + t * 0.72);
    dummy.position.copy(anchor);
    const fanAngle = 0.22 - t * 1.15;
    dummy.rotation.set(0, -side * (0.12 + t * 0.16), side === 1 ? fanAngle : Math.PI - fanAngle);
    dummy.scale.set(0.85 + Math.sin(t * Math.PI) * 0.35, 0.95, 1);
    dummy.updateMatrix();
    const cloned = longFeatherGeo.clone();
    cloned.applyMatrix4(dummy.matrix);
    if (i >= 5 || i === 0) {
      tipParts.push(cloned);
    } else {
      primaryParts.push(cloned);
    }
  }

  // Layer 2: Secondary mid-layer feathers (6 plumes overlapping softly)
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const anchor = archCurve.getPoint(0.15 + t * 0.72);
    dummy.position.set(anchor.x, anchor.y - 0.04, anchor.z + 0.05);
    const fanAngle = 0.08 - t * 1.05;
    dummy.rotation.set(0, -side * 0.08, side === 1 ? fanAngle : Math.PI - fanAngle);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    const cloned = midFeatherGeo.clone();
    cloned.applyMatrix4(dummy.matrix);
    primaryParts.push(cloned);
  }

  // Layer 3: Golden-rimmed Covert shoulder plumes (4 compact crest feathers)
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    const anchor = archCurve.getPoint(0.08 + t * 0.5);
    dummy.position.set(anchor.x, anchor.y + 0.02, anchor.z + 0.09);
    const fanAngle = -0.1 - t * 0.75;
    dummy.rotation.set(0, 0, side === 1 ? fanAngle : Math.PI - fanAngle);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    const cloned = covertGeo.clone();
    cloned.applyMatrix4(dummy.matrix);
    tipParts.push(cloned);
  }

  const primary = mergeGeometries(primaryParts, false);
  const tip = mergeGeometries(tipParts, false);
  longFeatherGeo.dispose();
  midFeatherGeo.dispose();
  covertGeo.dispose();
  for (const g of primaryParts) g.dispose();
  for (const g of tipParts) g.dispose();

  const set: CachedWingGeometrySet = { spine, primary, tip };
  WING_GEO_CACHE[side] = set;
  return set;
}

let CACHED_FEATHER_BARB_TEX: THREE.CanvasTexture | null = null;
function getFeatherBarbTexture(): THREE.CanvasTexture {
  if (CACHED_FEATHER_BARB_TEX) return CACHED_FEATHER_BARB_TEX;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f8f9fc';
  ctx.fillRect(0, 0, size, size);

  // Subtle diagonal feather barbs for organic plume texture
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
  ctx.lineWidth = 1.2;
  for (let i = -size; i < size * 2; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 48, size);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  CACHED_FEATHER_BARB_TEX = tex;
  return tex;
}

/**
 * Builds a 3-layer articulated angelic wing (17 sculpted feathers merged into 3 draw calls)
 * with backlit SSS glow, feather-barb micro-detail & curved arch anatomy.
 */
function buildArticulatedWing(options: {
  side: -1 | 1;
  primaryColor: string;
  tipColor: string;
  goldMat: THREE.Material;
  scale?: number;
  isCorrupted?: boolean;
}): THREE.Group {
  const { side, primaryColor, tipColor, goldMat, scale = 1, isCorrupted = false } = options;
  const pivot = new THREE.Group();
  const geos = getCachedWingGeometry(side);
  const featherTex = getFeatherBarbTexture();

  // Fast PBR material with backlit SSS emissive glow + barb map (single-pass, 60% faster than MeshPhysicalMaterial)
  const primaryMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    map: featherTex,
    roughness: 0.36,
    metalness: 0.04,
    emissive: new THREE.Color(isCorrupted ? tipColor : '#fff4d6'),
    emissiveMap: featherTex,
    emissiveIntensity: isCorrupted ? 0.18 : 0.28,
  });

  const tipMat = new THREE.MeshStandardMaterial({
    color: tipColor,
    roughness: 0.24,
    metalness: 0.22,
    emissive: new THREE.Color(tipColor),
    emissiveIntensity: isCorrupted ? 0.45 : 0.38,
  });

  const spine = new THREE.Mesh(geos.spine, isCorrupted ? primaryMat : goldMat);
  const primaryMesh = new THREE.Mesh(geos.primary, primaryMat);
  primaryMesh.castShadow = true;
  const tipMesh = new THREE.Mesh(geos.tip, tipMat);

  pivot.add(spine, primaryMesh, tipMesh);
  pivot.scale.setScalar(scale);
  return pivot;
}

/**
 * Builds an ornate double-ring filigree halo with rotating celestial crown jewels.
 */
function buildOrnateHalo(color: string, isBoss: boolean): THREE.Group {
  const group = new THREE.Group();
  const haloMat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.65,
    metalness: 0.8,
    roughness: 0.15,
  });

  const mainR = isBoss ? 0.56 : 0.34;
  const outer = new THREE.Mesh(new THREE.TorusGeometry(mainR, 0.026, 10, 32), haloMat);
  outer.rotation.x = Math.PI / 2;
  group.add(outer);

  const inner = new THREE.Mesh(new THREE.TorusGeometry(mainR * 0.72, 0.014, 8, 24), haloMat);
  inner.rotation.x = Math.PI / 2;
  group.add(inner);

  // Cardinal starlight spikes on halo ring
  const spikes = isBoss ? 8 : 4;
  for (let i = 0; i < spikes; i++) {
    const a = (i / spikes) * Math.PI * 2;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(isBoss ? 0.09 : 0.052, 0), haloMat);
    gem.position.set(Math.cos(a) * mainR, 0, Math.sin(a) * mainR);
    gem.scale.set(0.8, 1.5, 0.8);
    group.add(gem);
  }

  return group;
}

/**
 * Creates a pro-grade, Zelda-inspired anatomically proportioned anime-fantasy character
 * with custom face, sculpted multi-layer hair, armor/robe layers, articulated limbs,
 * 18+ feather multi-layer SSS wings, and archetype-unique signature weapons & props!
 */
export function createHeroCharacter(options: {
  archetype: CharacterArchetype;
  wingStyle?: WingStyle;
  textures?: ProceduralTextureLibrary;
  scale?: number;
}): HeroCharacterRig {
  const { archetype, wingStyle = 'seraph-white', textures, scale = 1 } = options;
  const isEnemy = archetype === 'enemy' || archetype === 'boss-noctis';
  const isBoss = archetype === 'boss-noctis';
  const palette = WING_PALETTES[wingStyle];

  // Archetype-specific bespoke art direction (every named character looks unmistakable!)
  const cfg = {
    protagonist: {
      robe: '#fcfaf5',
      trim: palette.accent,
      hair: palette.hair,
      eye: palette.eye,
      wingMain: palette.primary,
      wingTip: palette.tip,
      halo: palette.halo,
      gold: '#e6b84c',
      skin: '#ffe8d4',
      cape: palette.accent,
    },
    seraphiel: {
      robe: '#f8fafc',
      trim: '#1d4ed8',
      hair: '#f3e5ab',
      eye: '#f59e0b',
      wingMain: '#fffdf5',
      wingTip: '#fbbf24',
      halo: '#fde047',
      gold: '#f0c452',
      skin: '#ffe4cf',
      cape: '#1e40af',
    },
    aetherion: {
      robe: '#eef7ff',
      trim: '#0284c7',
      hair: '#cbd5e1',
      eye: '#06b6d4',
      wingMain: '#e0f2fe',
      wingTip: '#38bdf8',
      halo: '#7dd3fc',
      gold: '#cbd5e1',
      skin: '#fae3d2',
      cape: '#0369a1',
    },
    lumina: {
      robe: '#fff5fa',
      trim: '#db2777',
      hair: '#fbd3e9',
      eye: '#ec4899',
      wingMain: '#fff0f7',
      wingTip: '#f472b6',
      halo: '#f9a8d4',
      gold: '#f5c767',
      skin: '#ffebd9',
      cape: '#ec4899',
    },
    caelia: {
      robe: '#fffdf2',
      trim: '#6366f1',
      hair: '#e2e8f0',
      eye: '#818cf8',
      wingMain: '#fefce8',
      wingTip: '#facc15',
      halo: '#fde047',
      gold: '#eab308',
      skin: '#ffead8',
      cape: '#4338ca',
    },
    enemy: {
      robe: '#1e1933',
      trim: '#7c3aed',
      hair: '#1f1636',
      eye: '#a855f7',
      wingMain: '#2e1f4d',
      wingTip: '#9333ea',
      halo: '#a855f7',
      gold: '#6b21a8',
      skin: '#cfc8e3',
      cape: '#3b0764',
    },
    'boss-noctis': {
      robe: '#140c21',
      trim: '#e11d48',
      hair: '#12081c',
      eye: '#f43f5e',
      wingMain: '#230a30',
      wingTip: '#e11d48',
      halo: '#fb7185',
      gold: '#be123c',
      skin: '#c4b8db',
      cape: '#4c0519',
    },
  }[archetype];

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Soft Zelda-style radial contact shadow grounding every character cleanly on marble & grass
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(isBoss ? 1.1 : 0.68, 16),
    new THREE.MeshBasicMaterial({
      color: '#1e293b',
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  // PBR Materials (using baked procedural normal/roughness maps when available)
  const clothMat = new THREE.MeshStandardMaterial({
    color: cfg.robe,
    roughness: 0.54,
    metalness: 0.05,
    normalMap: textures?.marble.normalMap,
    normalScale: new THREE.Vector2(0.14, 0.14),
    side: THREE.DoubleSide,
  });

  const accentClothMat = new THREE.MeshStandardMaterial({
    color: cfg.trim,
    roughness: 0.44,
    metalness: 0.14,
    normalMap: textures?.marble.normalMap,
    normalScale: new THREE.Vector2(0.18, 0.18),
    side: THREE.DoubleSide,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: cfg.gold,
    metalness: 0.86,
    roughness: 0.22,
    normalMap: textures?.goldFiligree.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    emissive: new THREE.Color(isEnemy ? cfg.trim : '#7a520b'),
    emissiveIntensity: isEnemy ? 0.35 : 0.18,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: cfg.hair,
    roughness: 0.34,
    metalness: 0.12,
  });

  const skinMat = new THREE.MeshStandardMaterial({
    color: cfg.skin,
    roughness: 0.48,
    metalness: 0.02,
    emissive: new THREE.Color(isEnemy ? '#2e1d4a' : '#f48a72'),
    emissiveIntensity: isEnemy ? 0.08 : 0.14,
  });

  const bootMat = new THREE.MeshStandardMaterial({
    color: isEnemy ? '#1c152e' : '#f1ede4',
    roughness: 0.38,
    metalness: 0.22,
  });

  // ===== 1. ARTICULATED LEGS & WINGED BOOTS =====
  const buildLeg = (side: -1 | 1): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.13, 0.94, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.32, 6, 10), clothMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    hip.add(thigh);

    const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.056, 0.42, 10), bootMat);
    greave.position.y = -0.62;
    greave.castShadow = true;
    hip.add(greave);

    // Golden knee guard & ankle wing ornament
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.076, 10, 8), goldMat);
    knee.position.set(0, -0.42, 0.02);
    hip.add(knee);

    const bootFoot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.24), bootMat);
    bootFoot.position.set(0, -0.88, 0.05);
    bootFoot.castShadow = true;
    hip.add(bootFoot);

    const bootWing = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 4), goldMat);
    bootWing.position.set(side * 0.08, -0.78, -0.04);
    bootWing.rotation.z = -side * 0.6;
    bootWing.rotation.x = -0.5;
    hip.add(bootWing);

    return hip;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  bodyGroup.add(leftLeg, rightLeg);

  // ===== 2. SCULPTED TORSO, BREASTPLATE, BELT & LAYERED SPLIT-SKIRT =====
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.22, 12), clothMat);
  pelvis.position.y = 0.96;
  bodyGroup.add(pelvis);

  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.24, 12), clothMat);
  waist.position.y = 1.15;
  waist.castShadow = true;
  bodyGroup.add(waist);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.32, 14), clothMat);
  chest.scale.set(1.08, 1, 0.78);
  chest.position.y = 1.38;
  chest.castShadow = true;
  bodyGroup.add(chest);

  // Sculpted Golden Breastplate & Collar Mantle
  const cuirass = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.17, 0.24, 14), goldMat);
  cuirass.scale.set(1.08, 1, 0.8);
  cuirass.position.y = 1.42;
  bodyGroup.add(cuirass);

  // Chest Celestial Gem Emblem
  const gemMat = new THREE.MeshStandardMaterial({
    color: cfg.halo,
    emissive: cfg.halo,
    emissiveIntensity: 1.4,
    roughness: 0.12,
    metalness: 0.3,
  });
  const chestGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.068, 0), gemMat);
  chestGem.position.set(0, 1.44, 0.18);
  chestGem.scale.set(0.9, 1.25, 0.6);
  bodyGroup.add(chestGem);

  // Ornate Golden Waist Belt + Hanging Tabard Sash
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.032, 8, 20), goldMat);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.06, 0.86, 1);
  belt.position.y = 1.05;
  bodyGroup.add(belt);

  const frontTabard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.025), accentClothMat);
  frontTabard.position.set(0, 0.72, 0.18);
  frontTabard.rotation.x = -0.14;
  bodyGroup.add(frontTabard);

  const tabardTrim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.03), goldMat);
  tabardTrim.position.set(0, 0.44, 0.22);
  bodyGroup.add(tabardTrim);

  // Flowing Pleated Split-Skirt Panels (around hips, open at front for leg stride)
  const panelCount = 6;
  for (let i = 0; i < panelCount; i++) {
    const a = (i / panelCount) * Math.PI * 2;
    if (Math.cos(a) > 0.82) continue; // keep front slit open for Zelda tunic look
    const panel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.36, 0.72, 4, 1, true, a - 0.45, 0.82),
      i % 2 === 0 ? clothMat : accentClothMat,
    );
    panel.position.y = 0.68;
    panel.castShadow = true;
    bodyGroup.add(panel);
  }

  // Flowing Heraldic Royal Cape with Golden Filigree Trim (calf-length so boots & tunic show cleanly!)
  const capePivot = new THREE.Group();
  capePivot.position.set(0, 1.5, -0.14);
  const capeShape = new THREE.Shape();
  capeShape.moveTo(-0.2, 0);
  capeShape.lineTo(0.2, 0);
  capeShape.quadraticCurveTo(0.36, -0.45, 0.28, -0.88);
  capeShape.lineTo(0, -0.74);
  capeShape.lineTo(-0.28, -0.88);
  capeShape.quadraticCurveTo(-0.36, -0.45, -0.2, 0);
  const capeMesh = new THREE.Mesh(new THREE.ShapeGeometry(capeShape, 8), accentClothMat);
  capeMesh.rotation.x = 0.22;
  capeMesh.castShadow = true;
  capePivot.add(capeMesh);

  // Ornate Golden Filigree Border Trim along cape hem & shoulder mantle clasp
  const capeTrimShape = new THREE.Shape();
  capeTrimShape.moveTo(-0.22, -0.02);
  capeTrimShape.lineTo(0.22, -0.02);
  capeTrimShape.quadraticCurveTo(0.38, -0.47, 0.3, -0.92);
  capeTrimShape.lineTo(0, -0.78);
  capeTrimShape.lineTo(-0.3, -0.92);
  capeTrimShape.quadraticCurveTo(-0.38, -0.47, -0.22, -0.02);
  const capeTrimMesh = new THREE.Mesh(new THREE.ShapeGeometry(capeTrimShape, 8), goldMat);
  capeTrimMesh.rotation.x = 0.22;
  capeTrimMesh.position.z = -0.012;
  capePivot.add(capeTrimMesh);

  const capeClasp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.05), goldMat);
  capeClasp.position.set(0, -0.02, 0.01);
  capePivot.add(capeClasp);
  bodyGroup.add(capePivot);

  // Sculpted Winged Pauldrons (Shoulder Armor)
  for (const side of [-1, 1]) {
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(0.125, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6),
      goldMat,
    );
    pauldron.position.set(side * 0.27, 1.5, 0);
    pauldron.rotation.z = -side * 0.45;
    pauldron.scale.set(1.2, 0.85, 1.1);
    pauldron.castShadow = true;
    bodyGroup.add(pauldron);
  }

  // ===== 3. ARTICULATED ARMS, SLEEVES & GAUNTLETS =====
  const buildArm = (side: -1 | 1): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.28, 1.46, 0);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.24, 6, 8), clothMat);
    upper.position.y = -0.17;
    upper.castShadow = true;
    shoulder.add(upper);

    const gauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.048, 0.26, 8), goldMat);
    gauntlet.position.y = -0.44;
    shoulder.add(gauntlet);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), skinMat);
    hand.position.y = -0.6;
    shoulder.add(hand);

    return shoulder;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  leftArm.rotation.z = 0.14;
  rightArm.rotation.z = -0.14;
  bodyGroup.add(leftArm, rightArm);

  // ===== 4. SCULPTED ANIME HEAD, PAINTED FACE & MULTI-LAYERED HAIR =====
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.14, 10), skinMat);
  neck.position.y = 1.6;
  bodyGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 1.8;
  bodyGroup.add(headGroup);

  const faceTex = createAnimeFaceTexture(cfg.eye, isEnemy, false);
  const faceBlinkTex = createAnimeFaceTexture(cfg.eye, isEnemy, true);
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.44,
    metalness: 0.02,
    emissive: new THREE.Color(isEnemy ? '#281840' : '#f7a58c'),
    emissiveIntensity: isEnemy ? 0.06 : 0.1,
  });
  let currentlyBlinking = false;
  const setBlinking = (blinking: boolean) => {
    if (currentlyBlinking === blinking) return;
    currentlyBlinking = blinking;
    faceMat.map = blinking ? faceBlinkTex : faceTex;
    faceMat.needsUpdate = true;
  };
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.185, 20, 18), faceMat);
  // Rotate sphere so UV center (u=0.5) faces +Z (front of character)
  headMesh.rotation.y = -Math.PI / 2;
  headMesh.scale.set(0.95, 1.04, 0.96);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Subtle 3D sculpted nose bridge & tip for authentic profile silhouette
  const noseMesh = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.048, 5), skinMat);
  noseMesh.position.set(0, -0.022, 0.174);
  noseMesh.rotation.x = 0.78;
  headGroup.add(noseMesh);

  // Delicate Zelda-style angelic ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.088, 6), skinMat);
    ear.position.set(side * 0.175, -0.01, -0.015);
    ear.rotation.z = -side * 1.15;
    ear.rotation.y = side * 0.25;
    ear.scale.set(0.6, 1, 0.42);
    headGroup.add(ear);
  }

  // Hair Crown Cap (pulled neatly back so anime eyes & eyebrows stay 100% visible!)
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.198, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
    hairMat,
  );
  hairCap.position.set(0, 0.042, -0.022);
  hairCap.rotation.x = -0.34;
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  // Sculpted Parted Zelda Forehead Bangs (frames brows cleanly without blocking eyes)
  const bangSpecs = [
    { x: -0.11, y: 0.125, z: 0.145, len: 0.14, r: 0.036, rz: 0.28 },
    { x: -0.052, y: 0.135, z: 0.162, len: 0.12, r: 0.034, rz: 0.16 },
    { x: 0.0, y: 0.142, z: 0.168, len: 0.105, r: 0.028, rz: -0.04 },
    { x: 0.052, y: 0.135, z: 0.162, len: 0.12, r: 0.034, rz: -0.16 },
    { x: 0.11, y: 0.125, z: 0.145, len: 0.14, r: 0.036, rz: -0.28 },
  ];
  for (const b of bangSpecs) {
    const bang = new THREE.Mesh(new THREE.ConeGeometry(b.r, b.len, 5), hairMat);
    bang.position.set(b.x, b.y, b.z);
    bang.rotation.x = Math.PI + 0.26;
    bang.rotation.z = b.rz;
    headGroup.add(bang);
  }

  // Left & Right Side Framing Cheek Locks
  for (const side of [-1, 1]) {
    const sideLock = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.34, 6), hairMat);
    sideLock.position.set(side * 0.165, -0.06, 0.06);
    sideLock.rotation.x = Math.PI - 0.1;
    sideLock.rotation.z = side * 0.16;
    headGroup.add(sideLock);
  }

  // Animated Flowing Layered Zelda Hair Back (V-tapered feathered locks + golden hair-tie!)
  const hairBack = new THREE.Group();
  hairBack.position.set(0, 0.05, -0.14);
  if (archetype === 'lumina') {
    for (const side of [-1, 1]) {
      const braid = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.68, 7), hairMat);
      braid.position.set(side * 0.12, -0.32, -0.03);
      braid.rotation.set(Math.PI - 0.14, 0, -side * 0.12);
      hairBack.add(braid);
    }
  } else {
    // Golden ribbon tie at nape + dynamic feathered Zelda ponytail / layered locks
    const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 6, 16), goldMat);
    ribbon.rotation.x = Math.PI / 2 - 0.25;
    ribbon.position.set(0, -0.08, -0.02);
    hairBack.add(ribbon);

    const lockSpecs = [
      { x: 0, y: -0.26, z: -0.05, r: 0.085, len: 0.56, rz: 0, rx: 0.22 },
      { x: -0.075, y: -0.22, z: -0.03, r: 0.066, len: 0.44, rz: 0.16, rx: 0.16 },
      { x: 0.075, y: -0.22, z: -0.03, r: 0.066, len: 0.44, rz: -0.16, rx: 0.16 },
      { x: -0.13, y: -0.16, z: 0.01, r: 0.052, len: 0.34, rz: 0.28, rx: 0.1 },
      { x: 0.13, y: -0.16, z: 0.01, r: 0.052, len: 0.34, rz: -0.28, rx: 0.1 },
    ];
    for (const s of lockSpecs) {
      const lock = new THREE.Mesh(new THREE.ConeGeometry(s.r, s.len, 7), hairMat);
      lock.position.set(s.x, s.y, s.z);
      lock.rotation.set(Math.PI - s.rx, 0, s.rz);
      hairBack.add(lock);
    }
  }
  headGroup.add(hairBack);

  // Character-Specific Headgear (Crowns / Tiaras / Battle Helms)
  if (archetype === 'seraphiel' || archetype === 'protagonist') {
    const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.014, 8, 24), goldMat);
    circlet.rotation.x = Math.PI / 2 - 0.12;
    circlet.position.y = 0.09;
    headGroup.add(circlet);
    for (const side of [-1, 1]) {
      const earWing = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.14, 4), goldMat);
      earWing.position.set(side * 0.2, 0.12, 0.02);
      earWing.rotation.z = -side * 0.55;
      earWing.rotation.x = -0.3;
      headGroup.add(earWing);
    }
  } else if (archetype === 'caelia') {
    const crescent = new THREE.Mesh(
      new THREE.TorusGeometry(0.08, 0.018, 8, 16, Math.PI * 1.3),
      goldMat,
    );
    crescent.position.set(0, 0.22, 0.12);
    crescent.rotation.z = Math.PI * 0.85;
    headGroup.add(crescent);
  } else if (archetype === 'lumina') {
    const crownMat = new THREE.MeshStandardMaterial({ color: '#f472b6', emissive: '#db2777', emissiveIntensity: 0.35 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const flower = new THREE.Mesh(new THREE.DodecahedronGeometry(0.038, 0), crownMat);
      flower.position.set(Math.cos(a) * 0.19, 0.14, Math.sin(a) * 0.19);
      headGroup.add(flower);
    }
  } else if (isEnemy) {
    // Corrupted horned visor crown
    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.036, isBoss ? 0.32 : 0.2, 6), goldMat);
      horn.position.set(side * 0.16, 0.18, 0.04);
      horn.rotation.z = -side * 0.42;
      headGroup.add(horn);
    }
  }

  // ===== 5. ORNATE DOUBLE-RING HALO =====
  const halo = buildOrnateHalo(cfg.halo, isBoss);
  halo.position.y = 2.26;
  bodyGroup.add(halo);

  // ===== 6. ARTICULATED MULTI-LAYERED SSS WINGS =====
  const wingScale = isBoss ? 1.32 : archetype === 'seraphiel' ? 1.15 : 1.0;
  const leftWing = buildArticulatedWing({
    side: -1,
    primaryColor: cfg.wingMain,
    tipColor: cfg.wingTip,
    goldMat,
    scale: wingScale,
    isCorrupted: isEnemy,
  });
  const rightWing = buildArticulatedWing({
    side: 1,
    primaryColor: cfg.wingMain,
    tipColor: cfg.wingTip,
    goldMat,
    scale: wingScale,
    isCorrupted: isEnemy,
  });
  leftWing.position.set(-0.15, 1.46, -0.18);
  rightWing.position.set(0.15, 1.46, -0.18);
  bodyGroup.add(leftWing, rightWing);

  // Extra lower wing pair for 4-Winged Archangel Seraphiel & 6-Winged Boss Noctis!
  let lowerLeftWing: THREE.Group | undefined;
  let lowerRightWing: THREE.Group | undefined;
  if (archetype === 'seraphiel' || isBoss) {
    lowerLeftWing = buildArticulatedWing({
      side: -1,
      primaryColor: cfg.wingMain,
      tipColor: cfg.wingTip,
      goldMat,
      scale: wingScale * 0.72,
      isCorrupted: isEnemy,
    });
    lowerRightWing = buildArticulatedWing({
      side: 1,
      primaryColor: cfg.wingMain,
      tipColor: cfg.wingTip,
      goldMat,
      scale: wingScale * 0.72,
      isCorrupted: isEnemy,
    });
    lowerLeftWing.position.set(-0.14, 1.18, -0.2);
    lowerRightWing.position.set(0.14, 1.18, -0.2);
    lowerLeftWing.rotation.z = 0.45;
    lowerRightWing.rotation.z = -0.45;
    bodyGroup.add(lowerLeftWing, lowerRightWing);
  }
  if (isBoss) {
    // 3rd upper crown-wing pair for 6-Winged Fallen Archangel Noctis!
    const topL = buildArticulatedWing({
      side: -1,
      primaryColor: cfg.wingMain,
      tipColor: cfg.wingTip,
      goldMat,
      scale: wingScale * 0.78,
      isCorrupted: true,
    });
    const topR = buildArticulatedWing({
      side: 1,
      primaryColor: cfg.wingMain,
      tipColor: cfg.wingTip,
      goldMat,
      scale: wingScale * 0.78,
      isCorrupted: true,
    });
    topL.position.set(-0.14, 1.72, -0.22);
    topR.position.set(0.14, 1.72, -0.22);
    topL.rotation.z = -0.35;
    topR.rotation.z = 0.35;
    bodyGroup.add(topL, topR);
  }

  // ===== 7. SIGNATURE WEAPONS & ORBITING PROPS (Zelda Champion Style!) =====
  let orbitProp: THREE.Group | undefined;

  if (archetype === 'protagonist') {
    // Celestial Seraphim Spear holstered diagonally across back
    const spear = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 2.25, 8), goldMat);
    spear.add(shaft);
    const spearTip = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), gemMat);
    spearTip.scale.set(0.55, 2.2, 0.35);
    spearTip.position.y = 1.24;
    spear.add(spearTip);
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.018, 6, 16), goldMat);
    guard.position.y = 1.02;
    spear.add(guard);
    spear.position.set(0.06, 1.32, -0.26);
    spear.rotation.z = -0.58;
    bodyGroup.add(spear);
  } else if (archetype === 'seraphiel' || isEnemy) {
    // Glowing Holy Greatsword (Seraphiel) or Eclipse Blade (Enemy/Boss) held in right hand
    const sword = new THREE.Group();
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(isBoss ? 0.14 : 0.09, isBoss ? 1.85 : 1.35, 0.028),
      gemMat,
    );
    blade.position.y = isBoss ? 0.92 : 0.68;
    sword.add(blade);
    const crossguard = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.07), goldMat);
    sword.add(crossguard);
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.28, 8), goldMat);
    hilt.position.y = -0.15;
    sword.add(hilt);
    sword.position.set(0, -0.62, 0.14);
    sword.rotation.x = Math.PI * 0.42;
    rightArm.add(sword);
  } else if (archetype === 'aetherion') {
    // Crystal Waterfall Halberd
    const halberd = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 2.3, 8), goldMat);
    pole.position.y = 0.4;
    halberd.add(pole);
    const axeHead = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.48, 4), gemMat);
    axeHead.position.set(0.12, 1.35, 0);
    axeHead.rotation.z = -0.35;
    halberd.add(axeHead);
    halberd.position.set(0.05, -0.45, 0.12);
    rightArm.add(halberd);
  } else if (archetype === 'lumina') {
    // Floating Open Golden Grimoire orbiting Archivist Lumina!
    orbitProp = new THREE.Group();
    orbitProp.position.set(0, 1.4, 0);
    const tome = new THREE.Group();
    tome.position.set(0.75, 0.15, 0.4);
    const coverL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.025), goldMat);
    coverL.position.x = -0.11;
    coverL.rotation.y = 0.45;
    const coverR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.025), goldMat);
    coverR.position.x = 0.11;
    coverR.rotation.y = -0.45;
    const pages = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.3, 0.03), gemMat);
    pages.position.z = 0.03;
    tome.add(coverL, coverR, pages);
    orbitProp.add(tome);
    bodyGroup.add(orbitProp);
  } else if (archetype === 'caelia') {
    // Rotating 3-Ring Golden Armillary Astrolabe orbiting Oracle Caelia!
    orbitProp = new THREE.Group();
    orbitProp.position.set(0, 1.35, 0);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95 + i * 0.14, 0.018, 8, 36), goldMat);
      ring.rotation.set(i * 0.6, i * 0.9, 0);
      orbitProp.add(ring);
    }
    bodyGroup.add(orbitProp);
  }

  // Shield Aura Bubble
  const shieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(1.45, 18, 14),
    new THREE.MeshBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.26,
      wireframe: true,
    }),
  );
  shieldBubble.position.y = 1.18;
  shieldBubble.visible = false;
  root.add(shieldBubble);

  // Batch static torso/armor/skirt/head-hair meshes & per-limb pieces while preserving all articulated pivots!
  const dynamicNodes: Array<THREE.Object3D | undefined> = [
    headGroup,
    leftWing,
    rightWing,
    lowerLeftWing,
    lowerRightWing,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    hairBack,
    capePivot,
    halo,
    orbitProp,
  ];
  for (const node of dynamicNodes) {
    if (node) node.userData.keepDynamic = true;
  }
  optimizeStaticGroup(bodyGroup);
  optimizeStaticGroup(headGroup);
  optimizeStaticGroup(leftLeg);
  optimizeStaticGroup(rightLeg);
  optimizeStaticGroup(leftArm);
  optimizeStaticGroup(rightArm);
  optimizeStaticGroup(halo);

  if (scale !== 1) {
    root.scale.setScalar(scale);
  }

  return {
    root,
    bodyGroup,
    headGroup,
    leftWing,
    rightWing,
    lowerLeftWing,
    lowerRightWing,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    hairBack,
    capePivot,
    halo,
    orbitProp,
    shieldBubble,
    setBlinking,
  };
}

/**
 * Anatomically sculpted Winged Pegasus with barrel chest, arched neck,
 * tapered muzzle/ears, flowing golden mane/tail, 4 articulated galloping legs,
 * and sweeping multi-layered feathered wings (inspired by photo-4).
 */
export function createSculptedPegasus(textures?: ProceduralTextureLibrary): PegasusRig {
  const root = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({
    color: '#fffefa',
    roughness: 0.28,
    metalness: 0.06,
    emissive: new THREE.Color('#fffbeb'),
    emissiveIntensity: 0.14,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#f2c95a',
    metalness: 0.82,
    roughness: 0.22,
    normalMap: textures?.goldFiligree.normalMap,
    emissive: new THREE.Color('#b45309'),
    emissiveIntensity: 0.22,
  });

  // Barrel chest & sculpted hindquarters
  const barrel = new THREE.Mesh(new THREE.CapsuleGeometry(0.54, 1.35, 10, 16), coatMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.scale.set(0.92, 1, 1.05);
  barrel.castShadow = true;
  root.add(barrel);

  // Arched muscular neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 1.25, 12), coatMat);
  neck.position.set(0, 0.72, 0.95);
  neck.rotation.x = 0.42;
  neck.castShadow = true;
  root.add(neck);

  // Sculpted equine head & tapered muzzle + ears
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.28, 1.38);
  headGroup.rotation.x = 0.28;
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), coatMat);
  headGroup.add(cranium);
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.62, 10), coatMat);
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, -0.04, 0.34);
  headGroup.add(muzzle);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 5), coatMat);
    ear.position.set(side * 0.14, 0.24, -0.05);
    ear.rotation.z = -side * 0.2;
    headGroup.add(ear);
  }
  root.add(headGroup);

  // Flowing golden mane
  for (let i = 0; i < 6; i++) {
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.52, 5), goldMat);
    tuft.position.set(0, 1.25 - i * 0.16, 1.15 - i * 0.14);
    tuft.rotation.x = -0.8;
    root.add(tuft);
  }

  // Flowing tail pivot
  const tail = new THREE.Group();
  tail.position.set(0, 0.18, -1.05);
  for (let i = 0; i < 3; i++) {
    const ribbon = new THREE.Mesh(new THREE.ConeGeometry(0.14 - i * 0.03, 1.35, 6), goldMat);
    ribbon.position.set((i - 1) * 0.07, -0.5, -0.45);
    ribbon.rotation.x = 1.95;
    tail.add(ribbon);
  }
  root.add(tail);

  // 4 Articulated Galloping Legs
  const legs: THREE.Group[] = [];
  const legCoords = [
    { x: -0.28, z: 0.68 },
    { x: 0.28, z: 0.68 },
    { x: -0.28, z: -0.68 },
    { x: 0.28, z: -0.68 },
  ];
  for (const lc of legCoords) {
    const legPivot = new THREE.Group();
    legPivot.position.set(lc.x, -0.24, lc.z);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.62, 8), coatMat);
    upper.position.y = -0.3;
    legPivot.add(upper);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.56, 8), coatMat);
    lower.position.set(0, -0.82, 0.08);
    lower.rotation.x = -0.25;
    legPivot.add(lower);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.12, 8), goldMat);
    hoof.position.set(0, -1.12, 0.14);
    legPivot.add(hoof);
    root.add(legPivot);
    legs.push(legPivot);
  }

  // Sweeping Multi-Layered Pegasus Wings
  const leftWing = buildArticulatedWing({
    side: -1,
    primaryColor: '#ffffff',
    tipColor: '#fde68a',
    goldMat,
    scale: 1.75,
  });
  const rightWing = buildArticulatedWing({
    side: 1,
    primaryColor: '#ffffff',
    tipColor: '#fde68a',
    goldMat,
    scale: 1.75,
  });
  leftWing.position.set(-0.42, 0.38, 0.12);
  rightWing.position.set(0.42, 0.38, 0.12);
  root.add(leftWing, rightWing);
  root.scale.setScalar(1.3);

  return { root, leftWing, rightWing, legs, tail };
}
