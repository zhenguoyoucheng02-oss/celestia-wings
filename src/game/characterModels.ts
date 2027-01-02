import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WingStyle } from './progression';
import type { ProceduralTextureLibrary } from './proceduralTextures';
import { optimizeStaticGroup } from './meshOptimizer';
import { applyFurShader, applySubsurfaceScattering } from './furShader';

export type FacialExpression = 'serene' | 'focused' | 'joyful';

export interface HeroCharacterRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  leftOuterWing: THREE.Group;
  rightOuterWing: THREE.Group;
  lowerLeftWing?: THREE.Group;
  lowerRightWing?: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftShin: THREE.Group;
  rightShin: THREE.Group;
  /** Ankle pivots (heel-strike / toe-off roll). */
  leftFoot: THREE.Group;
  rightFoot: THREE.Group;
  /** Lumbar spine pivot carrying chest, arms, head & wings (counter-rotates against pelvis). */
  spine: THREE.Group;
  hairBack: THREE.Group;
  capePivot: THREE.Group;
  halo: THREE.Group;
  orbitProp?: THREE.Group;
  weaponMesh?: THREE.Group;
  shieldBubble: THREE.Mesh;
  contactShadow: THREE.Mesh;
  setBlinking: (blinking: boolean) => void;
  setExpression: (expr: FacialExpression) => void;
}

export interface PegasusRig {
  root: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
  contactShadow: THREE.Mesh;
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

const FACE_TEXTURE_CACHE = new Map<string, THREE.CanvasTexture>();

/**
 * Generates (and caches) a high-craft painted anime-fantasy face texture (eyes with dual catchlights,
 * eyelashes, delicate brows, soft blush, warm skin shading) mapped onto the head mesh.
 */
function createAnimeFaceTexture(
  eyeColor: string,
  isCorrupted: boolean,
  blinkClosed = false,
  resolution: 256 | 512 = 512,
  expression: FacialExpression = 'serene',
): THREE.CanvasTexture {
  const cacheKey = `${eyeColor}|${isCorrupted ? 1 : 0}|${blinkClosed ? 1 : 0}|${resolution}|${expression}|v3`;
  const cached = FACE_TEXTURE_CACHE.get(cacheKey);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = resolution;
  canvas.height = resolution;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(resolution / 256, resolution / 256);

  // Base warm porcelain skin with natural facial contouring & subtle SSS warmth
  const skinGrad = ctx.createRadialGradient(128, 148, 18, 128, 152, 92);
  skinGrad.addColorStop(0, isCorrupted ? '#dbd6ec' : '#fff0e1');
  skinGrad.addColorStop(0.55, isCorrupted ? '#ccc6e0' : '#f9dcc5');
  skinGrad.addColorStop(1, isCorrupted ? '#b2a8cc' : '#eab899');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, 256, 256);

  // Cheek warmth (soft rosy SSS flush along zygomatic arch)
  const cheekGradL = ctx.createRadialGradient(90, 156, 2, 90, 156, 21);
  cheekGradL.addColorStop(0, isCorrupted ? 'rgba(139,92,246,0.22)' : 'rgba(238,118,108,0.28)');
  cheekGradL.addColorStop(1, 'rgba(238,118,108,0)');
  ctx.fillStyle = cheekGradL;
  ctx.fillRect(66, 132, 48, 48);

  const cheekGradR = ctx.createRadialGradient(166, 156, 2, 166, 156, 21);
  cheekGradR.addColorStop(0, isCorrupted ? 'rgba(139,92,246,0.22)' : 'rgba(238,118,108,0.28)');
  cheekGradR.addColorStop(1, 'rgba(238,118,108,0)');
  ctx.fillStyle = cheekGradR;
  ctx.fillRect(142, 132, 48, 48);

  // Subtle side-nose contour shading reinforcing the 3D sculpted bridge
  for (const side of [-1, 1]) {
    const bridgeShade = ctx.createLinearGradient(128 + side * 4, 148, 128 + side * 11, 148);
    bridgeShade.addColorStop(0, 'rgba(166,108,82,0.12)');
    bridgeShade.addColorStop(1, 'rgba(166,108,82,0)');
    ctx.fillStyle = bridgeShade;
    ctx.fillRect(side === -1 ? 117 : 132, 134, 7, 30);
  }
  // Fine nose-bridge highlight down the crest
  const noseHi = ctx.createLinearGradient(128, 134, 128, 160);
  noseHi.addColorStop(0, 'rgba(255,255,255,0)');
  noseHi.addColorStop(0.65, 'rgba(255,255,255,0.26)');
  noseHi.addColorStop(1, 'rgba(255,248,240,0.34)');
  ctx.fillStyle = noseHi;
  ctx.fillRect(126.2, 134, 3.6, 26);

  // Semi-real Almond Zelda/FF7R eyes aligned to 3D eye sockets (cx = 106, 150, cy = 142)
  const drawEye = (cx: number, flip: number) => {
    const cy = 142;
    const innerX = cx + 12 * flip;
    const outerX = cx - 13.5 * flip;

    ctx.save();
    if (blinkClosed) {
      ctx.strokeStyle = '#1c1726';
      ctx.lineWidth = 3.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(innerX, cy + 1.5);
      ctx.quadraticCurveTo(cx - 1 * flip, cy + 7.2, outerX, cy + 0.5);
      ctx.stroke();

      ctx.strokeStyle = isCorrupted ? '#3b2c59' : '#6c4d32';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(cx - 12 * flip, 121);
      ctx.quadraticCurveTo(cx + 2 * flip, 117, cx + 12 * flip, 122);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Soft orbital ambient occlusion
    const socketGrad = ctx.createRadialGradient(cx, cy, 5, cx, cy, 17);
    socketGrad.addColorStop(0, 'rgba(145,88,72,0.14)');
    socketGrad.addColorStop(1, 'rgba(145,88,72,0)');
    ctx.fillStyle = socketGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, Math.PI * 2);
    ctx.fill();

    // Almond eye contour path helper
    const traceAlmond = () => {
      ctx.beginPath();
      ctx.moveTo(innerX, cy + 1.5);
      ctx.bezierCurveTo(
        cx + 7 * flip,
        cy - 9.5,
        cx - 6 * flip,
        cy - 10.5,
        outerX,
        cy - 0.5,
      );
      ctx.bezierCurveTo(
        cx - 6 * flip,
        cy + 8.8,
        cx + 6 * flip,
        cy + 8.8,
        innerX,
        cy + 1.5,
      );
      ctx.closePath();
    };

    // Clip iris & sclera cleanly inside almond lid opening
    ctx.save();
    traceAlmond();
    ctx.clip();

    // Bright clear warm-ivory sclera with only a delicate 15% top lash shadow
    ctx.fillStyle = isCorrupted ? '#201836' : '#fcfbf9';
    ctx.fillRect(cx - 16, cy - 13, 32, 26);

    const lidShadow = ctx.createLinearGradient(cx, cy - 10, cx, cy - 2);
    lidShadow.addColorStop(0, isCorrupted ? 'rgba(12,6,24,0.45)' : 'rgba(110,120,145,0.15)');
    lidShadow.addColorStop(1, 'rgba(110,120,145,0)');
    ctx.fillStyle = lidShadow;
    ctx.fillRect(cx - 16, cy - 11, 32, 10);

    // Inner corner tear-duct warmth
    ctx.fillStyle = isCorrupted ? 'rgba(168,85,247,0.3)' : 'rgba(235,126,120,0.42)';
    ctx.beginPath();
    ctx.arc(innerX - 1.2 * flip, cy + 1.5, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Jewel-like iris (rX = 8.8, rY = 9.4)
    const irisY = cy - 0.4;
    const ig = ctx.createLinearGradient(cx, irisY - 9.4, cx, irisY + 9.4);
    ig.addColorStop(0, '#0a1020');
    ig.addColorStop(0.36, eyeColor);
    ig.addColorStop(0.84, isCorrupted ? '#fda4af' : '#fef08a');
    ig.addColorStop(1, '#ffffff');
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.ellipse(cx, irisY, 8.8, 9.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // 20 fine radial iris fiber spokes
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 0.48;
    for (let a = 0; a < 20; a++) {
      const ang = (a / 20) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * 3.4, irisY + Math.sin(ang) * 3.7);
      ctx.lineTo(cx + Math.cos(ang) * 8.2, irisY + Math.sin(ang) * 8.7);
      ctx.stroke();
    }

    // Crisp dark limbal ring
    ctx.strokeStyle = 'rgba(10,16,32,0.72)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(cx, irisY, 8.7, 9.3, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Sunlit lower caustic crescent
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, irisY, 6.4, Math.PI * 0.22, Math.PI * 0.78);
    ctx.stroke();

    // Crisp pupil
    ctx.fillStyle = isCorrupted ? '#f43f5e' : '#080e1c';
    ctx.beginPath();
    ctx.ellipse(cx, irisY, 3.6, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dual bright specular catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - 3.2 * flip, irisY - 4.0, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + 2.8 * flip, irisY + 3.6, 1.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Tapered upper eyelash line with subtle outer wing
    ctx.strokeStyle = '#181424';
    ctx.lineWidth = 2.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(innerX, cy + 1.5);
    ctx.bezierCurveTo(
      cx + 7 * flip,
      cy - 9.8,
      cx - 6 * flip,
      cy - 10.8,
      outerX - 2.6 * flip,
      cy - 2.2,
    );
    ctx.stroke();

    // Delicate lower lash rim
    ctx.strokeStyle = 'rgba(32,26,44,0.34)';
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.moveTo(innerX - 2.5 * flip, cy + 4.4);
    ctx.quadraticCurveTo(cx - 2 * flip, cy + 8.6, outerX + 1.5 * flip, cy + 2.2);
    ctx.stroke();

    // Warm double-eyelid crease line above arch
    ctx.strokeStyle = 'rgba(130,74,60,0.44)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(cx + 9.5 * flip, cy - 8.2);
    ctx.quadraticCurveTo(cx - 1 * flip, cy - 13.8, outerX + 0.5 * flip, cy - 6.8);
    ctx.stroke();

    // Tapered natural hair-stroke eyebrow modulated by situational expression
    const browInnerShift = expression === 'focused' ? 3.2 : expression === 'joyful' ? -2.2 : 0;
    const browArchShift = expression === 'focused' ? 2.4 : expression === 'joyful' ? -2.0 : 0;
    ctx.strokeStyle = isCorrupted ? '#382a54' : '#63462d';
    ctx.lineWidth = expression === 'focused' ? 2.35 : 2.1;
    ctx.beginPath();
    ctx.moveTo(cx + 12 * flip, 120.5 + browInnerShift);
    ctx.quadraticCurveTo(cx + 1 * flip, 115.2 + browArchShift, cx - 12.5 * flip, 119.5 - browInnerShift * 0.4);
    ctx.stroke();
    ctx.lineWidth = 1.0;
    ctx.strokeStyle = isCorrupted ? 'rgba(56,42,84,0.45)' : 'rgba(99,70,45,0.45)';
    ctx.beginPath();
    ctx.moveTo(cx + 10 * flip, 119.5 + browInnerShift);
    ctx.quadraticCurveTo(cx + 1 * flip, 114.2 + browArchShift, cx - 11.5 * flip, 118.2 - browInnerShift * 0.4);
    ctx.stroke();

    ctx.restore();
  };

  drawEye(106, 1);
  drawEye(150, -1);

  // Soft underside shadow & delicate nostrils beneath the 3D nose tip (cy = 164.5)
  const noseShadow = ctx.createRadialGradient(128, 165.2, 1, 128, 165.2, 6.2);
  noseShadow.addColorStop(0, 'rgba(155,95,72,0.34)');
  noseShadow.addColorStop(1, 'rgba(155,95,72,0)');
  ctx.fillStyle = noseShadow;
  ctx.fillRect(121, 159, 14, 12);

  ctx.fillStyle = 'rgba(128,74,56,0.42)';
  ctx.beginPath();
  ctx.ellipse(125.6, 164.5, 1.4, 0.85, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(130.4, 164.5, 1.4, 0.85, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Natural rose-coral sculpted lips (Cupid's bow upper lip, expression parting line, lower lip gloss)
  const lipColor = isCorrupted ? 'rgba(118,62,126,0.42)' : 'rgba(218,112,108,0.44)';
  ctx.fillStyle = lipColor;
  ctx.beginPath();
  ctx.moveTo(119.5, 178.0);
  ctx.quadraticCurveTo(124.5, 175.6, 128, 176.6);
  ctx.quadraticCurveTo(131.5, 175.6, 136.5, 178.0);
  ctx.quadraticCurveTo(128, 179.0, 119.5, 178.0);
  ctx.fill();

  const lowerLipGrad = ctx.createRadialGradient(128, 179.8, 0.8, 128, 180.0, 8.2);
  lowerLipGrad.addColorStop(0, isCorrupted ? 'rgba(136,72,142,0.48)' : 'rgba(226,118,112,0.46)');
  lowerLipGrad.addColorStop(1, 'rgba(226,118,112,0)');
  ctx.fillStyle = lowerLipGrad;
  ctx.beginPath();
  ctx.ellipse(128, 180.2, 8.2, 3.0, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gentle / focused / joyful mouth parting line
  const mouthMidY = isCorrupted
    ? 176.4
    : expression === 'joyful'
      ? 182.6
      : expression === 'focused'
        ? 177.2
        : 179.2;
  ctx.strokeStyle = isCorrupted ? '#4f2c5c' : '#a8564e';
  ctx.lineWidth = 1.45;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(119.2, expression === 'joyful' ? 177.2 : 178.0);
  ctx.quadraticCurveTo(128, mouthMidY, 136.8, expression === 'joyful' ? 177.2 : 178.0);
  ctx.stroke();

  // Subtle lower-lip specular sheen
  ctx.fillStyle = 'rgba(255,255,255,0.48)';
  ctx.beginPath();
  ctx.ellipse(128, 180.5, 3.6, 0.9, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  FACE_TEXTURE_CACHE.set(cacheKey, tex);
  return tex;
}

let CACHED_SCULPTED_HEAD_GEO: THREE.BufferGeometry | null = null;

/**
 * Vertex-sculpts an anatomical semi-real Zelda head mesh (jawline taper, chin projection,
 * cheekbones, brow ridge, recessed eye sockets, continuous 3D nose bridge/tip, sculpted lips)
 * with spherical UVs mathematically aligned to createAnimeFaceTexture.
 */
function getSculptedHeadGeometry(): THREE.BufferGeometry {
  if (CACHED_SCULPTED_HEAD_GEO) return CACHED_SCULPTED_HEAD_GEO;

  const geo = new THREE.SphereGeometry(0.188, 36, 32);
  // Rotate so UV center (u = 0.5) faces +Z directly while preserving spherical UVs
  geo.rotateY(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Temple & cranium proportion
    x *= 0.93;
    y *= 1.03;

    // Jawline & tapered oval-V chin
    if (y < -0.02) {
      const tJaw = Math.min(1, (-y - 0.02) / 0.168);
      x *= 1.0 - 0.34 * Math.pow(tJaw, 1.35);
      if (z > 0) {
        z +=
          0.015 *
          Math.exp(-Math.pow((y + 0.158) / 0.03, 2)) *
          Math.exp(-Math.pow(x / 0.044, 2));
      }
      if (y < -0.12 && z < 0.04) {
        z *= 0.82;
      }
    }

    // Cheekbones (zygomatic arch)
    if (z > 0.05) {
      const cheek =
        Math.exp(-Math.pow((Math.abs(x) - 0.074) / 0.042, 2)) *
        Math.exp(-Math.pow((y + 0.05) / 0.038, 2)) *
        Math.min(1, z / 0.15);
      z += cheek * 0.011;
      x += Math.sign(x) * cheek * 0.005;
    }

    // Brow ridge & recessed eye sockets
    if (z > 0.08) {
      const brow =
        Math.exp(-Math.pow((y - 0.016) / 0.018, 2)) * Math.exp(-Math.pow(x / 0.09, 2));
      z += brow * 0.008;
      const socket =
        Math.exp(-Math.pow((Math.abs(x) - 0.052) / 0.03, 2)) *
        Math.exp(-Math.pow((y + 0.032) / 0.022, 2));
      z -= socket * 0.01;
    }

    // Continuous sculpted 3D nose bridge rising smoothly to nose tip at y = -0.073
    if (z > 0.09 && y < 0.01 && y > -0.095) {
      const nx = Math.exp(-Math.pow(x / 0.017, 2));
      let bridge = 0;
      if (y >= -0.073) {
        const t = Math.max(0, Math.min(1, (-0.01 - y) / 0.063));
        bridge = Math.pow(t, 1.15) * 0.025;
      } else {
        bridge = Math.exp(-Math.pow((y + 0.073) / 0.009, 2)) * 0.025;
      }
      const wings =
        Math.exp(-Math.pow((Math.abs(x) - 0.015) / 0.009, 2)) *
        Math.exp(-Math.pow((y + 0.076) / 0.01, 2)) *
        0.006;
      z += nx * bridge + wings;
    }

    // Sculpted 3D upper/lower lips & mentolabial chin groove
    if (z > 0.08) {
      const lipX = Math.exp(-Math.pow(x / 0.03, 2));
      z += lipX * Math.exp(-Math.pow((y + 0.104) / 0.008, 2)) * 0.0075;
      z += lipX * Math.exp(-Math.pow((y + 0.116) / 0.008, 2)) * 0.0065;
      z -= lipX * Math.exp(-Math.pow((y + 0.13) / 0.009, 2)) * 0.0045;
    }

    pos.setXYZ(i, x, y, z);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  CACHED_SCULPTED_HEAD_GEO = geo;
  return geo;
}

/**
 * Generates an organic curved, tapered hair lock instead of stiff straight cones.
 */
function createCurvedHairLockGeometry(
  radius: number,
  length: number,
  bendZ: number,
  bendX = 0,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.003, radius, length, 8, 6);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // t = 0 at root (bottom / base), t = 1 at tip (top -> inverted after rotation)
    const t = Math.max(0, Math.min(1, (y + length * 0.5) / length));
    const curve = t * t;
    pos.setXYZ(i, x + bendX * curve, y, z + bendZ * curve);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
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
  innerSpine: THREE.BufferGeometry;
  innerPrimary: THREE.BufferGeometry;
  innerTip: THREE.BufferGeometry;
  outerSpine: THREE.BufferGeometry;
  outerPrimary: THREE.BufferGeometry;
  outerTip: THREE.BufferGeometry;
}

const WING_WRIST_OFFSET = { x: 0.72, y: 0.44, z: -0.09 };
const WING_GEO_CACHE: Partial<Record<-1 | 1, CachedWingGeometrySet>> = {};

function getCachedWingGeometry(side: -1 | 1): CachedWingGeometrySet {
  const existing = WING_GEO_CACHE[side];
  if (existing) return existing;

  // Inner humerus arch (shoulder -> avian wrist)
  const innerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(side * 0.36, 0.28, -0.05),
    new THREE.Vector3(side * WING_WRIST_OFFSET.x, WING_WRIST_OFFSET.y, WING_WRIST_OFFSET.z),
  ]);
  const innerSpine = new THREE.TubeGeometry(innerCurve, 7, 0.044, 6, false);

  // Outer wing arch originating at (0,0,0) = avian wrist
  const outerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(side * 0.46, 0.14, -0.09),
    new THREE.Vector3(side * 1.06, -0.08, -0.17),
  ]);
  const outerSpine = new THREE.TubeGeometry(outerCurve, 8, 0.036, 6, false);

  const longFeatherGeo = createFeatherGeometry(1.16, 0.21);
  const midFeatherGeo = createFeatherGeometry(0.76, 0.19);
  const covertGeo = createFeatherGeometry(0.46, 0.16);

  const innerPrimaryParts: THREE.BufferGeometry[] = [];
  const innerTipParts: THREE.BufferGeometry[] = [];
  const outerPrimaryParts: THREE.BufferGeometry[] = [];
  const outerTipParts: THREE.BufferGeometry[] = [];
  const dummy = new THREE.Object3D();

  // Inner secondary plumes (5 feathers hanging softly below shoulder-to-wrist arch)
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const anchor = innerCurve.getPoint(0.2 + t * 0.78);
    dummy.position.set(anchor.x, anchor.y - 0.03, anchor.z + 0.04);
    const fanAngle = -0.35 - t * 0.52;
    dummy.rotation.set(0, -side * 0.06, side === 1 ? fanAngle : Math.PI - fanAngle);
    dummy.scale.set(0.92 + t * 0.12, 1, 1);
    dummy.updateMatrix();
    const cloned = midFeatherGeo.clone();
    cloned.applyMatrix4(dummy.matrix);
    innerPrimaryParts.push(cloned);
  }

  // Inner golden-rimmed covert shoulder plumes (4 compact crest feathers)
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    const anchor = innerCurve.getPoint(0.12 + t * 0.75);
    dummy.position.set(anchor.x, anchor.y + 0.02, anchor.z + 0.08);
    const fanAngle = -0.25 - t * 0.45;
    dummy.rotation.set(0, 0, side === 1 ? fanAngle : Math.PI - fanAngle);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    const cloned = covertGeo.clone();
    cloned.applyMatrix4(dummy.matrix);
    innerTipParts.push(cloned);
  }

  // Outer sweeping flight primaries (7 long curved plumes pivoting at wrist!)
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const anchor = outerCurve.getPoint(0.08 + t * 0.92);
    dummy.position.copy(anchor);
    const fanAngle = 0.05 - t * 1.12;
    dummy.rotation.set(0, -side * (0.1 + t * 0.16), side === 1 ? fanAngle : Math.PI - fanAngle);
    dummy.scale.set(0.84 + Math.sin(t * Math.PI) * 0.36, 0.94, 1);
    dummy.updateMatrix();
    const cloned = longFeatherGeo.clone();
    cloned.applyMatrix4(dummy.matrix);
    if (i >= 5 || i === 0) {
      outerTipParts.push(cloned);
    } else {
      outerPrimaryParts.push(cloned);
    }
  }

  // Outer mid-coverts framing wrist hinge cleanly
  for (let i = 0; i < 3; i++) {
    const t = i / 2;
    const anchor = outerCurve.getPoint(0.06 + t * 0.55);
    dummy.position.set(anchor.x, anchor.y - 0.02, anchor.z + 0.06);
    const fanAngle = -0.15 - t * 0.55;
    dummy.rotation.set(0, -side * 0.08, side === 1 ? fanAngle : Math.PI - fanAngle);
    dummy.scale.set(0.95, 0.95, 1);
    dummy.updateMatrix();
    const cloned = covertGeo.clone();
    cloned.applyMatrix4(dummy.matrix);
    outerTipParts.push(cloned);
  }

  const set: CachedWingGeometrySet = {
    innerSpine,
    innerPrimary: mergeGeometries(innerPrimaryParts, false),
    innerTip: mergeGeometries(innerTipParts, false),
    outerSpine,
    outerPrimary: mergeGeometries(outerPrimaryParts, false),
    outerTip: mergeGeometries(outerTipParts, false),
  };

  longFeatherGeo.dispose();
  midFeatherGeo.dispose();
  covertGeo.dispose();
  for (const g of [...innerPrimaryParts, ...innerTipParts, ...outerPrimaryParts, ...outerTipParts]) {
    g.dispose();
  }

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
 * Builds a 2-segment folding avian wing (inner humerus + outer wrist/primary pinion)
 * with backlit SSS glow, feather-barb micro-detail & curved arch anatomy.
 */
function buildArticulatedWing(options: {
  side: -1 | 1;
  primaryColor: string;
  tipColor: string;
  goldMat: THREE.Material;
  scale?: number;
  isCorrupted?: boolean;
}): { pivot: THREE.Group; outerWing: THREE.Group } {
  const { side, primaryColor, tipColor, goldMat, scale = 1, isCorrupted = false } = options;
  const pivot = new THREE.Group();
  const geos = getCachedWingGeometry(side);
  const featherTex = getFeatherBarbTexture();

  const primaryMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    map: featherTex,
    roughness: 0.36,
    metalness: 0.04,
    emissive: new THREE.Color(isCorrupted ? tipColor : '#fff4d6'),
    emissiveMap: featherTex,
    emissiveIntensity: isCorrupted ? 0.14 : 0.18,
  });
  applyFurShader(primaryMat, {
    groomDir: [side * 0.72, -0.55, -0.42],
    strandScale: 38,
    fuzzStrength: 0.32,
    fuzzColor: isCorrupted ? tipColor : '#fff8e1',
    lodNear: 18,
    lodFar: 36,
  });
  applySubsurfaceScattering(primaryMat, {
    color: isCorrupted ? '#c084fc' : '#fff0c2',
    strength: 0.46,
    wrap: 0.24,
  });

  const tipMat = new THREE.MeshStandardMaterial({
    color: tipColor,
    roughness: 0.24,
    metalness: 0.22,
    emissive: new THREE.Color(tipColor),
    emissiveIntensity: isCorrupted ? 0.45 : 0.38,
  });

  const innerSpine = new THREE.Mesh(geos.innerSpine, isCorrupted ? primaryMat : goldMat);
  const innerPrimary = new THREE.Mesh(geos.innerPrimary, primaryMat);
  innerPrimary.castShadow = true;
  const innerTip = new THREE.Mesh(geos.innerTip, tipMat);
  pivot.add(innerSpine, innerPrimary, innerTip);

  const outerWing = new THREE.Group();
  outerWing.position.set(side * WING_WRIST_OFFSET.x, WING_WRIST_OFFSET.y, WING_WRIST_OFFSET.z);
  outerWing.userData.keepDynamic = true;
  const outerSpine = new THREE.Mesh(geos.outerSpine, isCorrupted ? primaryMat : goldMat);
  const outerPrimary = new THREE.Mesh(geos.outerPrimary, primaryMat);
  outerPrimary.castShadow = true;
  const outerTip = new THREE.Mesh(geos.outerTip, tipMat);
  outerWing.add(outerSpine, outerPrimary, outerTip);
  pivot.add(outerWing);

  pivot.scale.setScalar(scale);
  return { pivot, outerWing };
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

  // Lumbar spine pivot (waist) so the chest, arms, head & wings can counter-rotate
  // against the pelvis (contrapposto, accel lean, breathing) independently of the legs.
  const SPINE_PIVOT_Y = 1.08;
  const spine = new THREE.Group();
  spine.position.y = SPINE_PIVOT_Y;
  spine.userData.keepDynamic = true;
  const spineInner = new THREE.Group();
  spineInner.position.y = -SPINE_PIVOT_Y;
  spine.add(spineInner);
  bodyGroup.add(spine);

  // Soft Zelda-style radial contact shadow grounding every character cleanly on marble & grass
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(isBoss ? 2.4 : 1.5, isBoss ? 2.4 : 1.5),
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
      map: textures?.contactShadow ?? null,
      transparent: true,
      opacity: textures?.contactShadow ? 0.78 : 0.24,
      depthWrite: false,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  contactShadow.userData.keepDynamic = true;
  root.add(contactShadow);

  // PBR Materials (using baked procedural Albedo + Normal + Roughness maps + SSS + Fur)
  const clothMat = new THREE.MeshStandardMaterial({
    color: cfg.robe,
    map: textures?.royalCloth.map,
    normalMap: textures?.royalCloth.normalMap ?? textures?.marble.normalMap,
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughnessMap: textures?.royalCloth.roughnessMap,
    roughness: 0.56,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const accentClothMat = new THREE.MeshStandardMaterial({
    color: cfg.trim,
    map: textures?.royalCloth.map,
    normalMap: textures?.royalCloth.normalMap ?? textures?.marble.normalMap,
    normalScale: new THREE.Vector2(0.25, 0.25),
    roughnessMap: textures?.royalCloth.roughnessMap,
    roughness: 0.46,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  applySubsurfaceScattering(accentClothMat, {
    color: isEnemy ? '#a855f7' : '#93c5fd',
    strength: 0.28,
    wrap: 0.18,
  });

  const furTrimMat = new THREE.MeshStandardMaterial({
    color: isEnemy ? '#4c1d95' : '#f8fafc',
    map: textures?.pegasusCoat.map,
    roughness: 0.62,
    metalness: 0.02,
  });
  applyFurShader(furTrimMat, {
    groomDir: [0, -0.45, -0.89],
    strandScale: 42,
    fuzzStrength: 0.48,
    fuzzColor: isEnemy ? '#c084fc' : '#ffffff',
    lodNear: 18,
    lodFar: 34,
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
    map: textures?.skin.map,
    normalMap: textures?.skin.normalMap,
    normalScale: new THREE.Vector2(0.14, 0.14),
    roughnessMap: textures?.skin.roughnessMap,
    roughness: 0.48,
    metalness: 0.02,
    emissive: new THREE.Color(isEnemy ? '#2e1d4a' : '#f48a72'),
    emissiveIntensity: isEnemy ? 0.08 : 0.1,
  });
  applySubsurfaceScattering(skinMat, {
    color: isEnemy ? '#a855f7' : '#ffcab0',
    strength: 0.34,
    wrap: 0.24,
  });

  const bootMat = new THREE.MeshStandardMaterial({
    color: isEnemy ? '#1c152e' : '#f1ede4',
    map: textures?.royalCloth.map,
    roughness: 0.38,
    metalness: 0.22,
  });

  // ===== 1. ARTICULATED 2-SEGMENT LEGS (HIP + KNEE) & WINGED BOOTS =====
  const buildLeg = (side: -1 | 1): { hip: THREE.Group; shin: THREE.Group; ankle: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.13, 0.94, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.3, 8, 14), clothMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    hip.add(thigh);

    // Articulated Knee / Shin Pivot at y = -0.42
    const shin = new THREE.Group();
    shin.position.set(0, -0.42, 0);
    shin.userData.keepDynamic = true;

    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.076, 12, 10), goldMat);
    knee.position.set(0, 0, 0.025);
    shin.add(knee);

    const kneeCrest = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.11, 6), goldMat);
    kneeCrest.position.set(0, 0.02, 0.075);
    kneeCrest.rotation.x = 0.25;
    shin.add(kneeCrest);

    const greavePts = [
      new THREE.Vector2(0.052, -0.41),
      new THREE.Vector2(0.058, -0.32),
      new THREE.Vector2(0.072, -0.18),
      new THREE.Vector2(0.076, -0.09),
      new THREE.Vector2(0.068, 0.0),
    ];
    const greave = new THREE.Mesh(new THREE.LatheGeometry(greavePts, 16), bootMat);
    greave.castShadow = true;
    shin.add(greave);

    // Articulated Ankle pivot (heel-strike → flat stance → toe-off roll)
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.43, 0);
    ankle.userData.keepDynamic = true;
    const bootFoot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.24), bootMat);
    bootFoot.position.set(0, -0.03, 0.05);
    bootFoot.castShadow = true;
    ankle.add(bootFoot);
    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 6), bootMat);
    toeCap.scale.set(1, 0.72, 1.1);
    toeCap.position.set(0, -0.035, 0.17);
    ankle.add(toeCap);
    const ankleCuff = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.014, 6, 14), goldMat);
    ankleCuff.rotation.x = Math.PI / 2;
    ankleCuff.position.y = 0.03;
    ankle.add(ankleCuff);
    shin.add(ankle);

    const bootWing = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.18, 4), goldMat);
    bootWing.position.set(side * 0.08, -0.36, -0.04);
    bootWing.rotation.z = -side * 0.6;
    bootWing.rotation.x = -0.5;
    shin.add(bootWing);

    hip.add(shin);
    return { hip, shin, ankle };
  };

  const leftLegBuilt = buildLeg(-1);
  const rightLegBuilt = buildLeg(1);
  const leftLeg = leftLegBuilt.hip;
  const rightLeg = rightLegBuilt.hip;
  const leftShin = leftLegBuilt.shin;
  const rightShin = rightLegBuilt.shin;
  const leftFoot = leftLegBuilt.ankle;
  const rightFoot = rightLegBuilt.ankle;
  bodyGroup.add(leftLeg, rightLeg);

  // ===== 2. SCULPTED ANATOMICAL TORSO (LATHE), BREASTPLATE, BELT & LAYERED SPLIT-SKIRT =====
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.215, 0.2, 20), clothMat);
  pelvis.scale.set(1.04, 1, 0.82);
  pelvis.position.y = 0.96;
  bodyGroup.add(pelvis);

  const torsoPts = [
    new THREE.Vector2(0.175, 1.04),
    new THREE.Vector2(0.152, 1.14), // tapered anatomical waist
    new THREE.Vector2(0.178, 1.26), // ribcage flare
    new THREE.Vector2(0.224, 1.42), // broad heroic chest
    new THREE.Vector2(0.205, 1.52), // collarbone taper
    new THREE.Vector2(0.088, 1.56), // neck base
  ];
  const sculptedTorso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 24), clothMat);
  sculptedTorso.scale.set(1.08, 1, 0.78);
  sculptedTorso.castShadow = true;
  spineInner.add(sculptedTorso);

  const cuirassPts = [
    new THREE.Vector2(0.165, 1.25),
    new THREE.Vector2(0.232, 1.4),
    new THREE.Vector2(0.222, 1.51),
    new THREE.Vector2(0.135, 1.55),
  ];
  const cuirass = new THREE.Mesh(new THREE.LatheGeometry(cuirassPts, 24), goldMat);
  cuirass.scale.set(1.08, 1, 0.82);
  cuirass.castShadow = true;
  spineInner.add(cuirass);

  const collarMantle = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.042, 12, 24), furTrimMat);
  collarMantle.rotation.x = Math.PI / 2;
  collarMantle.scale.set(1.18, 0.92, 1);
  collarMantle.position.y = 1.54;
  spineInner.add(collarMantle);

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
  spineInner.add(chestGem);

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

  // Flowing Pleated Split-Skirt Panels with Golden Embroidered Hem Trim
  const panelCount = 6;
  for (let i = 0; i < panelCount; i++) {
    const a = (i / panelCount) * Math.PI * 2;
    if (Math.cos(a) > 0.82) continue;
    const panel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.36, 0.72, 4, 1, true, a - 0.45, 0.82),
      i % 2 === 0 ? clothMat : accentClothMat,
    );
    panel.position.y = 0.68;
    panel.castShadow = true;
    bodyGroup.add(panel);

    const hemTrim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.352, 0.368, 0.055, 4, 1, true, a - 0.45, 0.82),
      goldMat,
    );
    hemTrim.position.y = 0.335;
    bodyGroup.add(hemTrim);
  }

  // Flowing Heraldic Royal Cape with Golden Filigree Trim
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
  spineInner.add(capePivot);

  // Layered Zelda Royal Winged Pauldrons (Dual Scalloped Plates + Engraved Ridge)
  for (const side of [-1, 1]) {
    const outerPlate = new THREE.Mesh(
      new THREE.SphereGeometry(0.125, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      goldMat,
    );
    outerPlate.position.set(side * 0.27, 1.52, 0);
    outerPlate.rotation.z = -side * 0.48;
    outerPlate.scale.set(1.24, 0.8, 1.12);
    outerPlate.castShadow = true;
    spineInner.add(outerPlate);

    const lowerPlate = new THREE.Mesh(
      new THREE.SphereGeometry(0.102, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52),
      accentClothMat,
    );
    lowerPlate.position.set(side * 0.31, 1.43, 0);
    lowerPlate.rotation.z = -side * 0.62;
    lowerPlate.scale.set(1.18, 0.72, 1.05);
    spineInner.add(lowerPlate);

    const crestFin = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.19, 4), goldMat);
    crestFin.position.set(side * 0.32, 1.56, -0.06);
    crestFin.rotation.z = -side * 0.75;
    crestFin.rotation.x = -0.35;
    spineInner.add(crestFin);
  }

  // ===== 3. ARTICULATED 2-SEGMENT ARMS (SHOULDER + ELBOW), SLEEVES & GAUNTLETS =====
  const buildArm = (side: -1 | 1): { shoulder: THREE.Group; forearm: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.28, 1.46, 0);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.21, 6, 8), clothMat);
    upper.position.y = -0.15;
    upper.castShadow = true;
    shoulder.add(upper);

    // Articulated Elbow / Forearm Pivot at y = -0.29
    const forearm = new THREE.Group();
    forearm.position.set(0, -0.29, 0);
    forearm.userData.keepDynamic = true;

    const elbowGuard = new THREE.Mesh(new THREE.SphereGeometry(0.054, 8, 6), goldMat);
    elbowGuard.position.set(0, 0, -0.015);
    forearm.add(elbowGuard);

    const gauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.046, 0.25, 8), goldMat);
    gauntlet.position.y = -0.14;
    gauntlet.castShadow = true;
    forearm.add(gauntlet);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), skinMat);
    hand.position.y = -0.3;
    forearm.add(hand);

    shoulder.add(forearm);
    return { shoulder, forearm };
  };

  const leftArmBuilt = buildArm(-1);
  const rightArmBuilt = buildArm(1);
  const leftArm = leftArmBuilt.shoulder;
  const rightArm = rightArmBuilt.shoulder;
  const leftForearm = leftArmBuilt.forearm;
  const rightForearm = rightArmBuilt.forearm;
  leftArm.rotation.z = 0.14;
  rightArm.rotation.z = -0.14;
  spineInner.add(leftArm, rightArm);

  // ===== 4. 3D VERTEX-SCULPTED ZELDA HEAD, PAINTED FACE, EXPRESSIONS & CURVED HAIR =====
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.074, 0.16, 12), skinMat);
  neck.position.y = 1.605;
  spineInner.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 1.8;
  spineInner.add(headGroup);

  const faceRes: 256 | 512 = isEnemy && !isBoss ? 256 : 512;
  const expressionTexMap: Partial<Record<FacialExpression, THREE.CanvasTexture>> = {
    serene: createAnimeFaceTexture(cfg.eye, isEnemy, false, faceRes, 'serene'),
  };
  const faceBlinkTex = createAnimeFaceTexture(cfg.eye, isEnemy, true, faceRes, 'serene');
  const faceMat = new THREE.MeshStandardMaterial({
    map: expressionTexMap.serene,
    roughness: 0.44,
    metalness: 0.02,
    emissive: new THREE.Color(isEnemy ? '#281840' : '#f7a58c'),
    emissiveIntensity: isEnemy ? 0.06 : 0.08,
  });
  applySubsurfaceScattering(faceMat, {
    color: isEnemy ? '#a855f7' : '#ffcab0',
    strength: 0.26,
    wrap: 0.2,
  });
  let currentlyBlinking = false;
  let currentExpr: FacialExpression = 'serene';
  const getExprTex = (expr: FacialExpression): THREE.CanvasTexture => {
    let tex = expressionTexMap[expr];
    if (!tex) {
      tex = createAnimeFaceTexture(cfg.eye, isEnemy, false, faceRes, expr);
      expressionTexMap[expr] = tex;
    }
    return tex;
  };
  const setExpression = (expr: FacialExpression) => {
    if (currentExpr === expr) return;
    currentExpr = expr;
    if (!currentlyBlinking) {
      faceMat.map = getExprTex(expr);
      faceMat.needsUpdate = true;
    }
  };
  const setBlinking = (blinking: boolean) => {
    if (currentlyBlinking === blinking) return;
    currentlyBlinking = blinking;
    faceMat.map = blinking ? faceBlinkTex : getExprTex(currentExpr);
    faceMat.needsUpdate = true;
  };
  // Pre-rotated & vertex-sculpted anatomical head (jawline, chin, cheeks, eye sockets, 3D nose, lips)
  const headMesh = new THREE.Mesh(getSculptedHeadGeometry(), faceMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Item #6 (Catchlights): Glossy 3D corneal domes catching real-time HDRI & sun specular glints
  const corneaMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.03,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const corneaGeo = new THREE.SphereGeometry(0.024, 12, 10);
  for (const side of [-1, 1]) {
    const cornea = new THREE.Mesh(corneaGeo, corneaMat);
    cornea.position.set(side * 0.068, 0.008, 0.146);
    cornea.scale.set(1.05, 0.92, 0.55);
    cornea.userData.keepDynamic = true;
    headGroup.add(cornea);
  }

  // Delicate Zelda-style angelic ears positioned at anatomical eye-to-nose height
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.021, 0.088, 10), skinMat);
    ear.position.set(side * 0.168, -0.032, -0.01);
    ear.rotation.z = -side * 1.15;
    ear.rotation.y = side * 0.24;
    ear.scale.set(0.58, 1, 0.4);
    headGroup.add(ear);
  }

  // Hair Crown Cap (pulled neatly back so sculpted brows, almond eyes & forehead stay clear)
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.194, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
    hairMat,
  );
  hairCap.scale.set(0.95, 1.02, 0.99);
  hairCap.position.set(0, 0.044, -0.024);
  hairCap.rotation.x = -0.38;
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  // Organic Curved Parted Forehead Bangs (sweeping gracefully aside from center part)
  const bangSpecs = [
    { x: -0.106, y: 0.122, z: 0.132, len: 0.148, r: 0.032, rz: 0.34, bz: 0.026, bx: -0.026 },
    { x: -0.056, y: 0.134, z: 0.15, len: 0.128, r: 0.03, rz: 0.22, bz: 0.024, bx: -0.022 },
    { x: 0.056, y: 0.134, z: 0.15, len: 0.128, r: 0.03, rz: -0.22, bz: 0.024, bx: 0.022 },
    { x: 0.106, y: 0.122, z: 0.132, len: 0.148, r: 0.032, rz: -0.34, bz: 0.026, bx: 0.026 },
  ];
  for (const b of bangSpecs) {
    const bang = new THREE.Mesh(createCurvedHairLockGeometry(b.r, b.len, b.bz, b.bx), hairMat);
    bang.position.set(b.x, b.y, b.z);
    bang.rotation.x = Math.PI + 0.22;
    bang.rotation.z = b.rz;
    headGroup.add(bang);
  }

  // Softly Swept Cheek-Framing Side Locks
  for (const side of [-1, 1]) {
    const sideLock = new THREE.Mesh(
      createCurvedHairLockGeometry(0.046, 0.34, 0.03, -side * 0.024),
      hairMat,
    );
    sideLock.position.set(side * 0.156, -0.055, 0.055);
    sideLock.rotation.x = Math.PI - 0.08;
    sideLock.rotation.z = side * 0.14;
    headGroup.add(sideLock);
  }

  // Animated Flowing Layered Zelda Hair Back (V-tapered curved feathered locks + golden hair-tie!)
  const hairBack = new THREE.Group();
  hairBack.position.set(0, 0.05, -0.14);
  if (archetype === 'lumina') {
    for (const side of [-1, 1]) {
      const braid = new THREE.Mesh(
        createCurvedHairLockGeometry(0.068, 0.68, -0.04, side * 0.03),
        hairMat,
      );
      braid.position.set(side * 0.12, -0.32, -0.03);
      braid.rotation.set(Math.PI - 0.14, 0, -side * 0.12);
      hairBack.add(braid);
    }
  } else {
    // Golden ribbon tie at nape + dynamic feathered Zelda ponytail / layered locks
    const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.015, 6, 16), goldMat);
    ribbon.rotation.x = Math.PI / 2 - 0.25;
    ribbon.position.set(0, -0.08, -0.02);
    hairBack.add(ribbon);

    const lockSpecs = [
      { x: 0, y: -0.26, z: -0.05, r: 0.082, len: 0.56, rz: 0, rx: 0.22 },
      { x: -0.075, y: -0.22, z: -0.03, r: 0.064, len: 0.44, rz: 0.16, rx: 0.16 },
      { x: 0.075, y: -0.22, z: -0.03, r: 0.064, len: 0.44, rz: -0.16, rx: 0.16 },
      { x: -0.13, y: -0.16, z: 0.01, r: 0.05, len: 0.34, rz: 0.28, rx: 0.1 },
      { x: 0.13, y: -0.16, z: 0.01, r: 0.05, len: 0.34, rz: -0.28, rx: 0.1 },
    ];
    for (const s of lockSpecs) {
      const lock = new THREE.Mesh(
        createCurvedHairLockGeometry(s.r, s.len, -0.04, s.rz * 0.08),
        hairMat,
      );
      lock.position.set(s.x, s.y, s.z);
      lock.rotation.set(Math.PI - s.rx, 0, s.rz);
      hairBack.add(lock);
    }
  }
  headGroup.add(hairBack);

  // Character-Specific Headgear (Refined Royal Diadem / Tiaras / Battle Helms)
  if (archetype === 'seraphiel' || archetype === 'protagonist') {
    const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.182, 0.0085, 8, 28), goldMat);
    circlet.rotation.x = Math.PI / 2 - 0.1;
    circlet.position.y = 0.092;
    headGroup.add(circlet);
    const browGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.018, 0), gemMat);
    browGem.scale.set(0.75, 1.3, 0.48);
    browGem.position.set(0, 0.088, 0.176);
    headGroup.add(browGem);
    for (const side of [-1, 1]) {
      const earWing = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.125, 4), goldMat);
      earWing.position.set(side * 0.186, 0.118, 0.015);
      earWing.rotation.z = -side * 0.58;
      earWing.rotation.x = -0.32;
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
  spineInner.add(halo);

  // ===== 6. ARTICULATED 2-SEGMENT FOLDING SSS WINGS =====
  const wingScale = isBoss ? 1.32 : archetype === 'seraphiel' ? 1.15 : 1.0;
  const leftWingBuilt = buildArticulatedWing({
    side: -1,
    primaryColor: cfg.wingMain,
    tipColor: cfg.wingTip,
    goldMat,
    scale: wingScale,
    isCorrupted: isEnemy,
  });
  const rightWingBuilt = buildArticulatedWing({
    side: 1,
    primaryColor: cfg.wingMain,
    tipColor: cfg.wingTip,
    goldMat,
    scale: wingScale,
    isCorrupted: isEnemy,
  });
  const leftWing = leftWingBuilt.pivot;
  const rightWing = rightWingBuilt.pivot;
  const leftOuterWing = leftWingBuilt.outerWing;
  const rightOuterWing = rightWingBuilt.outerWing;
  leftWing.position.set(-0.15, 1.46, -0.18);
  rightWing.position.set(0.15, 1.46, -0.18);
  spineInner.add(leftWing, rightWing);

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
    }).pivot;
    lowerRightWing = buildArticulatedWing({
      side: 1,
      primaryColor: cfg.wingMain,
      tipColor: cfg.wingTip,
      goldMat,
      scale: wingScale * 0.72,
      isCorrupted: isEnemy,
    }).pivot;
    lowerLeftWing.position.set(-0.14, 1.18, -0.2);
    lowerRightWing.position.set(0.14, 1.18, -0.2);
    lowerLeftWing.rotation.z = 0.45;
    lowerRightWing.rotation.z = -0.45;
    spineInner.add(lowerLeftWing, lowerRightWing);
  }
  if (isBoss) {
    const topL = buildArticulatedWing({
      side: -1,
      primaryColor: cfg.wingMain,
      tipColor: cfg.wingTip,
      goldMat,
      scale: wingScale * 0.78,
      isCorrupted: true,
    }).pivot;
    const topR = buildArticulatedWing({
      side: 1,
      primaryColor: cfg.wingMain,
      tipColor: cfg.wingTip,
      goldMat,
      scale: wingScale * 0.78,
      isCorrupted: true,
    }).pivot;
    topL.position.set(-0.14, 1.72, -0.22);
    topR.position.set(0.14, 1.72, -0.22);
    topL.rotation.z = -0.35;
    topR.rotation.z = 0.35;
    spineInner.add(topL, topR);
  }

  // ===== 7. SIGNATURE WEAPONS & ORBITING PROPS (Zelda Champion Style!) =====
  let orbitProp: THREE.Group | undefined;
  let weaponMesh: THREE.Group | undefined;

  if (archetype === 'protagonist') {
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
    spineInner.add(spear);
  } else if (archetype === 'seraphiel' || isEnemy) {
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
    sword.position.set(0, -0.32, 0.14);
    sword.rotation.x = Math.PI * 0.42;
    sword.userData.keepDynamic = true;
    rightForearm.add(sword);
    weaponMesh = sword;
  } else if (archetype === 'aetherion') {
    const halberd = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 2.3, 8), goldMat);
    pole.position.y = 0.4;
    halberd.add(pole);
    const axeHead = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.48, 4), gemMat);
    axeHead.position.set(0.12, 1.35, 0);
    axeHead.rotation.z = -0.35;
    halberd.add(axeHead);
    halberd.position.set(0.05, -0.16, 0.12);
    halberd.userData.keepDynamic = true;
    rightForearm.add(halberd);
    weaponMesh = halberd;
  } else if (archetype === 'lumina') {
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
    spineInner.add(orbitProp);
  } else if (archetype === 'caelia') {
    orbitProp = new THREE.Group();
    orbitProp.position.set(0, 1.35, 0);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95 + i * 0.14, 0.018, 8, 36), goldMat);
      ring.rotation.set(i * 0.6, i * 0.9, 0);
      orbitProp.add(ring);
    }
    spineInner.add(orbitProp);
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

  // Batch static pieces while preserving every articulated joint & sub-joint!
  const dynamicNodes: Array<THREE.Object3D | undefined> = [
    headGroup,
    leftWing,
    rightWing,
    leftOuterWing,
    rightOuterWing,
    lowerLeftWing,
    lowerRightWing,
    leftArm,
    rightArm,
    leftForearm,
    rightForearm,
    leftLeg,
    rightLeg,
    leftShin,
    rightShin,
    leftFoot,
    rightFoot,
    spine,
    weaponMesh,
    hairBack,
    capePivot,
    halo,
    orbitProp,
  ];
  for (const node of dynamicNodes) {
    if (node) node.userData.keepDynamic = true;
  }
  optimizeStaticGroup(bodyGroup);
  optimizeStaticGroup(spineInner);
  optimizeStaticGroup(headGroup);
  optimizeStaticGroup(leftFoot);
  optimizeStaticGroup(rightFoot);
  optimizeStaticGroup(leftLeg);
  optimizeStaticGroup(rightLeg);
  optimizeStaticGroup(leftShin);
  optimizeStaticGroup(rightShin);
  optimizeStaticGroup(leftArm);
  optimizeStaticGroup(rightArm);
  optimizeStaticGroup(leftForearm);
  optimizeStaticGroup(rightForearm);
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
    leftOuterWing,
    rightOuterWing,
    lowerLeftWing,
    lowerRightWing,
    leftArm,
    rightArm,
    leftForearm,
    rightForearm,
    leftLeg,
    rightLeg,
    leftShin,
    rightShin,
    leftFoot,
    rightFoot,
    spine,
    hairBack,
    capePivot,
    halo,
    orbitProp,
    weaponMesh,
    shieldBubble,
    contactShadow,
    setBlinking,
    setExpression,
  };
}

/**
 * Anatomically sculpted Winged Pegasus with barrel chest, arched neck,
 * tapered muzzle/ears, 3D catchlight eyes, flowing golden mane/tail,
 * groomed fur coat shader, 4 articulated galloping legs, and feathered wings.
 */
export function createSculptedPegasus(textures?: ProceduralTextureLibrary): PegasusRig {
  const root = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({
    color: '#fffefa',
    map: textures?.pegasusCoat.map,
    normalMap: textures?.pegasusCoat.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughnessMap: textures?.pegasusCoat.roughnessMap,
    roughness: 0.34,
    metalness: 0.04,
    emissive: new THREE.Color('#fffbeb'),
    emissiveIntensity: 0.1,
  });
  applyFurShader(coatMat, {
    groomDir: [0, -0.32, -0.95],
    strandScale: 32,
    fuzzStrength: 0.42,
    fuzzColor: '#fffbeb',
    lodNear: 22,
    lodFar: 42,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#f2c95a',
    metalness: 0.82,
    roughness: 0.22,
    normalMap: textures?.goldFiligree.normalMap,
    emissive: new THREE.Color('#b45309'),
    emissiveIntensity: 0.22,
  });

  // Soft radial contact shadow under Pegasus
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.8),
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
      map: textures?.contactShadow ?? null,
      transparent: true,
      opacity: textures?.contactShadow ? 0.72 : 0.22,
      depthWrite: false,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = -1.32;
  root.add(contactShadow);

  // Subdivided Barrel chest & sculpted hindquarters
  const barrel = new THREE.Mesh(new THREE.CapsuleGeometry(0.54, 1.35, 14, 24), coatMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.scale.set(0.92, 1, 1.05);
  barrel.castShadow = true;
  root.add(barrel);

  // Arched muscular neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 1.25, 18), coatMat);
  neck.position.set(0, 0.72, 0.95);
  neck.rotation.x = 0.42;
  neck.castShadow = true;
  root.add(neck);

  // Sculpted equine head & tapered muzzle + ears + 3D catchlight eyes
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.28, 1.38);
  headGroup.rotation.x = 0.28;
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 14), coatMat);
  headGroup.add(cranium);
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.62, 14), coatMat);
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, -0.04, 0.34);
  headGroup.add(muzzle);

  const eqEyeMat = new THREE.MeshPhysicalMaterial({
    color: '#0f172a',
    roughness: 0.04,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
  });
  const catchlightMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 8), coatMat);
    ear.position.set(side * 0.14, 0.24, -0.05);
    ear.rotation.z = -side * 0.2;
    headGroup.add(ear);

    const eyeBall = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 10), eqEyeMat);
    eyeBall.position.set(side * 0.165, 0.05, 0.14);
    eyeBall.scale.set(0.75, 1.0, 1.05);
    headGroup.add(eyeBall);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 6), catchlightMat);
    glint.position.set(side * 0.195, 0.068, 0.17);
    headGroup.add(glint);
  }
  root.add(headGroup);

  // Flowing golden mane
  for (let i = 0; i < 6; i++) {
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.52, 8), goldMat);
    tuft.position.set(0, 1.25 - i * 0.16, 1.15 - i * 0.14);
    tuft.rotation.x = -0.8;
    root.add(tuft);
  }

  // Flowing tail pivot
  const tail = new THREE.Group();
  tail.position.set(0, 0.18, -1.05);
  for (let i = 0; i < 3; i++) {
    const ribbon = new THREE.Mesh(new THREE.ConeGeometry(0.14 - i * 0.03, 1.35, 8), goldMat);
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
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.62, 12), coatMat);
    upper.position.y = -0.3;
    legPivot.add(upper);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.56, 12), coatMat);
    lower.position.set(0, -0.82, 0.08);
    lower.rotation.x = -0.25;
    legPivot.add(lower);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.12, 12), goldMat);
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
  }).pivot;
  const rightWing = buildArticulatedWing({
    side: 1,
    primaryColor: '#ffffff',
    tipColor: '#fde68a',
    goldMat,
    scale: 1.75,
  }).pivot;
  leftWing.position.set(-0.42, 0.38, 0.12);
  rightWing.position.set(0.42, 0.38, 0.12);
  root.add(leftWing, rightWing);
  root.scale.setScalar(1.3);

  return { root, leftWing, rightWing, legs, tail, contactShadow };
}
