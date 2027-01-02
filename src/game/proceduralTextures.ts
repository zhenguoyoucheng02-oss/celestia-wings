import * as THREE from 'three';

export interface PbrTextureSet {
  readonly map: THREE.CanvasTexture;
  readonly normalMap: THREE.CanvasTexture;
  readonly roughnessMap: THREE.CanvasTexture;
}

export interface ProceduralTextureLibrary {
  readonly marble: PbrTextureSet;
  readonly plazaTile: PbrTextureSet;
  readonly goldFiligree: PbrTextureSet;
  readonly stoneMasonry: PbrTextureSet;
  readonly cliffRock: PbrTextureSet;
  readonly meadowGrass: PbrTextureSet;
  readonly skin: PbrTextureSet;
  readonly royalCloth: PbrTextureSet;
  readonly treeBark: PbrTextureSet;
  readonly foliage: PbrTextureSet;
  readonly pegasusCoat: PbrTextureSet;
  readonly waterfall: THREE.CanvasTexture;
  readonly waterNormal: THREE.CanvasTexture;
  readonly featherAlpha: THREE.CanvasTexture;
  readonly contactShadow: THREE.CanvasTexture;
  readonly leafCluster: THREE.CanvasTexture;
  readonly dispose: () => void;
}

// Deterministic pseudo-random hash for crisp, repeatable procedural noise
function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;

  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbmTileable(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(u * freq, v * freq, freq, seed + i * 17);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function heightToNormalCanvas(heights: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = heights[y * size + xm];
      const hR = heights[y * size + xp];
      const hU = heights[ym * size + x];
      const hD = heights[yp * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildPbrSet(
  size: number,
  repeatX: number,
  repeatY: number,
  normalStrength: number,
  anisotropy: number,
  generator: (
    u: number,
    v: number,
    x: number,
    y: number,
  ) => { r: number; g: number; b: number; h: number; rough: number },
): PbrTextureSet {
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const sample = generator(u, v, x, y);
      const i = y * size + x;
      heights[i] = sample.h;

      const idx = i * 4;
      aImg.data[idx] = Math.max(0, Math.min(255, Math.round(sample.r)));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(sample.g)));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(sample.b)));
      aImg.data[idx + 3] = 255;

      const rv = Math.max(0, Math.min(255, Math.round(sample.rough * 255)));
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalCanvas = heightToNormalCanvas(heights, size, normalStrength);

  return {
    map: configureTexture(albedoCanvas, repeatX, repeatY, true, anisotropy),
    normalMap: configureTexture(normalCanvas, repeatX, repeatY, false, anisotropy),
    roughnessMap: configureTexture(roughCanvas, repeatX, repeatY, false, anisotropy),
  };
}

/**
 * Creates a cached library of procedural PBR textures (Albedo + Normal + Roughness)
 * baked once to offscreen canvases at startup for zero per-frame shader overhead.
 */
export function createProceduralTextureLibrary(
  resolution: 128 | 256 = 256,
  anisotropy = 1,
): ProceduralTextureLibrary {
  const disposable: THREE.Texture[] = [];
  const track = (set: PbrTextureSet): PbrTextureSet => {
    disposable.push(set.map, set.normalMap, set.roughnessMap);
    return set;
  };

  // 1. Alabaster Veined Marble (Cathedral towers, columns, colonnades)
  const marble = track(
    buildPbrSet(resolution, 2, 2, 2.2, anisotropy, (u, v) => {
      const n = fbmTileable(u, v, 4, 3, 11);
      const vein = Math.pow(Math.abs(Math.sin((u * 3.0 + v * 1.5 + n * 2.4) * Math.PI)), 0.35);
      const blockX = Math.abs(((u * 4) % 1) - 0.5);
      const blockY = Math.abs(((v * 8) % 1) - 0.5);
      const seam = blockX > 0.48 || blockY > 0.47 ? 0.84 : 1.0;
      const base = (232 + vein * 18) * seam;
      return {
        r: base,
        g: base - 4 + vein * 3,
        b: base - 10 + (1 - vein) * 8,
        h: vein * 0.5 + (seam < 1 ? -0.35 : 0.2),
        rough: seam < 1 ? 0.68 : 0.24 + (1 - vein) * 0.2,
      };
    }),
  );

  // 2. Celestial Plaza Radial Mosaic Tile (White marble + inlaid golden compass lines)
  const plazaTile = track(
    buildPbrSet(resolution, 1, 1, 2.8, anisotropy, (u, v) => {
      const dx = u - 0.5;
      const dy = v - 0.5;
      const rad = Math.hypot(dx, dy) * 2;
      const angle = Math.atan2(dy, dx);
      const n = fbmTileable(u, v, 6, 2, 29);

      const ringDist = Math.abs((rad * 4) % 1 - 0.5);
      const spokeDist = Math.abs((((angle / Math.PI) * 8 + 8) % 1) - 0.5);
      const isGoldInlay =
        (rad > 0.14 && rad < 0.18) ||
        (rad > 0.52 && rad < 0.56) ||
        (rad > 0.88 && rad < 0.94) ||
        (rad > 0.18 && rad < 0.88 && spokeDist < 0.028);
      const isGrout = !isGoldInlay && (ringDist > 0.46 || spokeDist > 0.47);

      if (isGoldInlay) {
        return {
          r: 230 + n * 20,
          g: 188 + n * 18,
          b: 92 + n * 12,
          h: 0.65,
          rough: 0.22,
        };
      }
      const m = (224 + n * 24) * (isGrout ? 0.82 : 1.0);
      return {
        r: m,
        g: m - 4,
        b: m - 10,
        h: isGrout ? 0.1 : 0.45 + n * 0.15,
        rough: isGrout ? 0.72 : 0.26 + n * 0.14,
      };
    }),
  );

  // 3. Filigree Brushed Celestial Gold (Spires, halos, armor trim, sashes)
  const goldFiligree = track(
    buildPbrSet(resolution, 2, 2, 3.0, anisotropy, (u, v) => {
      const n = fbmTileable(u, v, 8, 2, 47);
      const scroll = Math.sin(u * Math.PI * 8) * Math.cos(v * Math.PI * 8) * 0.5 + 0.5;
      const brush = fbmTileable(u * 3, v, 6, 2, 53);
      return {
        r: 232 + scroll * 18 + brush * 8,
        g: 186 + scroll * 20 + n * 10,
        b: 84 + scroll * 16,
        h: scroll * 0.6 + brush * 0.25,
        rough: 0.18 + (1 - scroll) * 0.22,
      };
    }),
  );

  // 4. Carved Stone Masonry (Arch bridges, steps, castle foundations)
  const stoneMasonry = track(
    buildPbrSet(resolution, 3, 2, 3.8, anisotropy, (u, v) => {
      const rows = 6;
      const row = Math.floor(v * rows);
      const offsetU = (u + (row % 2) * 0.5) % 1;
      const cols = 3;
      const cellU = (offsetU * cols) % 1;
      const cellV = (v * rows) % 1;
      const mortar = cellU < 0.05 || cellU > 0.95 || cellV < 0.08 || cellV > 0.92;
      const n = fbmTileable(u, v, 8, 3, 71);
      const blockVar = hash2(Math.floor(offsetU * cols), row, 79) * 18;
      const lum = mortar ? 148 + n * 16 : 204 + blockVar + n * 22;
      return {
        r: lum,
        g: lum - 3,
        b: lum - 10,
        h: mortar ? 0.05 : 0.6 + n * 0.3,
        rough: mortar ? 0.9 : 0.58 + n * 0.22,
      };
    }),
  );

  // 5. Craggy Floating Cliff Rock (Island undersides with moss veins)
  const cliffRock = track(
    buildPbrSet(resolution, 3, 3, 5.0, anisotropy, (u, v) => {
      const n = fbmTileable(u, v, 6, 3, 97);
      const strata = Math.sin(v * Math.PI * 10 + n * 3.0) * 0.5 + 0.5;
      const moss = v < 0.24 && n > 0.42 ? (0.24 - v) * 3.5 : 0;
      const rockR = 104 + strata * 34 + n * 24;
      const rockG = 110 + strata * 34 + n * 26;
      const rockB = 122 + strata * 30 + n * 22;
      return {
        r: rockR * (1 - moss) + 64 * moss,
        g: rockG * (1 - moss) + 148 * moss,
        b: rockB * (1 - moss) + 92 * moss,
        h: strata * 0.55 + n * 0.45,
        rough: 0.78 + n * 0.18,
      };
    }),
  );

  // 6. Stylized Painterly Zelda-Style Lush Meadow Grass
  const meadowGrass = track(
    buildPbrSet(resolution, 5, 5, 2.6, anisotropy, (u, v) => {
      const macro = fbmTileable(u, v, 4, 2, 131);
      const blades = fbmTileable(u, v, 16, 2, 137);
      const sunPatch = Math.pow(macro, 1.3);
      return {
        r: 62 + sunPatch * 54 + blades * 16,
        g: 138 + sunPatch * 58 + blades * 22,
        b: 78 + sunPatch * 22 + blades * 14,
        h: blades * 0.65 + macro * 0.35,
        rough: 0.76 + (1 - blades) * 0.18,
      };
    }),
  );

  // 7. Animated Crystal Waterfall Texture (streaks + foam)
  const wfCanvas = document.createElement('canvas');
  wfCanvas.width = 128;
  wfCanvas.height = 256;
  const wfCtx = wfCanvas.getContext('2d')!;
  const grad = wfCtx.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, 'rgba(120,210,255,0.2)');
  grad.addColorStop(0.25, 'rgba(180,238,255,0.85)');
  grad.addColorStop(0.5, 'rgba(245,252,255,0.95)');
  grad.addColorStop(0.75, 'rgba(180,238,255,0.85)');
  grad.addColorStop(1, 'rgba(120,210,255,0.2)');
  wfCtx.fillStyle = grad;
  wfCtx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 48; i++) {
    const sx = hash2(i, 1, 201) * 116 + 6;
    const sy = hash2(i, 2, 201) * 256;
    const len = 32 + hash2(i, 3, 201) * 64;
    wfCtx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.88)' : 'rgba(190,242,255,0.55)';
    wfCtx.fillRect(sx, sy, 2 + (i % 3), len);
    if (sy + len > 256) wfCtx.fillRect(sx, sy - 256, 2 + (i % 3), len);
  }
  const waterfall = configureTexture(wfCanvas, 1, 2, true, anisotropy);
  disposable.push(waterfall);

  // 7b. Tileable Water Ripple Normal Map (Sacred Spring Pools & Streams)
  const wSize = 128;
  const wHeights = new Float32Array(wSize * wSize);
  for (let y = 0; y < wSize; y++) {
    const v = y / wSize;
    for (let x = 0; x < wSize; x++) {
      const u = x / wSize;
      const n1 = fbmTileable(u, v, 6, 3, 211);
      const waveA = Math.sin((u * 4 + v * 2 + n1 * 0.6) * Math.PI * 2) * 0.35;
      const waveB = Math.cos((u * 2 - v * 5 + n1 * 0.5) * Math.PI * 2) * 0.3;
      wHeights[y * wSize + x] = n1 * 0.35 + waveA + waveB;
    }
  }
  const waterNormalCanvas = heightToNormalCanvas(wHeights, wSize, 2.8);
  const waterNormal = configureTexture(waterNormalCanvas, 3, 3, false, anisotropy);
  disposable.push(waterNormal);

  // 8. Luminous Soft Feather / Petal Particle Sprite
  const fCanvas = document.createElement('canvas');
  fCanvas.width = 64;
  fCanvas.height = 64;
  const fCtx = fCanvas.getContext('2d')!;
  const fg = fCtx.createRadialGradient(32, 32, 2, 32, 32, 28);
  fg.addColorStop(0, 'rgba(255,255,255,1)');
  fg.addColorStop(0.45, 'rgba(255,248,225,0.85)');
  fg.addColorStop(1, 'rgba(255,248,225,0)');
  fCtx.fillStyle = fg;
  fCtx.beginPath();
  fCtx.ellipse(32, 32, 14, 28, 0.25, 0, Math.PI * 2);
  fCtx.fill();
  const featherAlpha = new THREE.CanvasTexture(fCanvas);
  featherAlpha.colorSpace = THREE.SRGBColorSpace;
  disposable.push(featherAlpha);

  // 9. Character Skin Albedo (Warm subsurface micro-pores & subtle specular variation, tinted by material color)
  const skin = track(
    buildPbrSet(Math.min(128, resolution), 2, 2, 0.55, anisotropy, (u, v) => {
      const fine = fbmTileable(u, v, 14, 2, 223);
      const blush = fbmTileable(u, v, 4, 2, 227);
      const base = 242 + (fine - 0.5) * 14 + (blush - 0.5) * 10;
      return {
        r: Math.min(255, base + 4),
        g: Math.min(255, base - 3 + blush * 4),
        b: Math.min(255, base - 6),
        h: fine * 0.25,
        rough: 0.44 + fine * 0.14,
      };
    }),
  );

  // 10. Woven Royal Cloth / Cape Albedo (Fine linen/silk cross-weave + subtle brocade diamond)
  const royalCloth = track(
    buildPbrSet(Math.min(128, resolution), 3, 3, 0.9, anisotropy, (u, v) => {
      const warp = Math.sin(u * Math.PI * 24) * 0.5 + 0.5;
      const weft = Math.sin(v * Math.PI * 24) * 0.5 + 0.5;
      const weave = (warp + weft) * 0.5;
      const brocade = Math.sin((u + v) * Math.PI * 6) * Math.sin((u - v) * Math.PI * 6);
      const lum = 232 + weave * 18 + Math.max(0, brocade) * 12;
      return {
        r: lum,
        g: lum,
        b: Math.min(255, lum + 3),
        h: weave * 0.4 + Math.max(0, brocade) * 0.25,
        rough: 0.58 - weave * 0.12,
      };
    }),
  );

  // 11. Organic Furrowed Tree Bark Albedo & Normal
  const treeBark = track(
    buildPbrSet(resolution, 2, 3, 2.4, anisotropy, (u, v) => {
      const n = fbmTileable(u, v, 8, 3, 233);
      const ridge = Math.sin((u * 10 + n * 1.8) * Math.PI * 2) * 0.5 + 0.5;
      const fissure = Math.pow(ridge, 1.4);
      const barkR = 72 + fissure * 46 + n * 16;
      const barkG = 52 + fissure * 34 + n * 12;
      const barkB = 38 + fissure * 22 + n * 8;
      return {
        r: barkR,
        g: barkG,
        b: barkB,
        h: fissure * 0.8 + n * 0.25,
        rough: 0.82 - fissure * 0.14,
      };
    }),
  );

  // 12. Sunlit Foliage Leaf Cluster Albedo (Dappled olive/emerald leaf veins, neutral-bright for material tint)
  const foliage = track(
    buildPbrSet(Math.min(128, resolution), 2, 2, 1.4, anisotropy, (u, v) => {
      const cluster = fbmTileable(u, v, 8, 3, 241);
      const vein = Math.abs(Math.sin((u * 6 + v * 6 + cluster * 1.6) * Math.PI));
      const leaf = 205 + cluster * 42 + (1 - vein) * 14;
      return {
        r: leaf - 10,
        g: Math.min(255, leaf + 6),
        b: leaf - 16,
        h: cluster * 0.6 + (1 - vein) * 0.2,
        rough: 0.52 + (1 - cluster) * 0.2,
      };
    }),
  );

  // 13. Pearlescent Dappled Pegasus Coat Albedo (Directional silky hair grain + soft dapples)
  const pegasusCoat = track(
    buildPbrSet(Math.min(128, resolution), 2, 2, 0.8, anisotropy, (u, v) => {
      const grain = fbmTileable(u * 2.5, v, 10, 2, 251);
      const dapple = fbmTileable(u, v, 5, 2, 257);
      const base = 236 + dapple * 16 + (grain - 0.5) * 10;
      return {
        r: Math.min(255, base + 2),
        g: Math.min(255, base),
        b: Math.min(255, base + 4),
        h: grain * 0.45,
        rough: 0.34 + (1 - grain) * 0.18,
      };
    }),
  );

  // 14. Soft Radial Grounded Contact Shadow Sprite (Feet / Objects)
  const csCanvas = document.createElement('canvas');
  csCanvas.width = 64;
  csCanvas.height = 64;
  const csCtx = csCanvas.getContext('2d')!;
  const csg = csCtx.createRadialGradient(32, 32, 3, 32, 32, 30);
  csg.addColorStop(0, 'rgba(14, 24, 48, 0.52)');
  csg.addColorStop(0.55, 'rgba(18, 30, 58, 0.24)');
  csg.addColorStop(1, 'rgba(18, 30, 58, 0)');
  csCtx.fillStyle = csg;
  csCtx.fillRect(0, 0, 64, 64);
  const contactShadow = new THREE.CanvasTexture(csCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  disposable.push(contactShadow);

  // 15. Alpha-Cutout Botanical Leaf Cluster Spray (Zelda-Grade Non-Blob Tree Canopies)
  const lcSize = 256;
  const lcCanvas = document.createElement('canvas');
  lcCanvas.width = lcSize;
  lcCanvas.height = lcSize;
  const lcCtx = lcCanvas.getContext('2d')!;
  lcCtx.clearRect(0, 0, lcSize, lcSize);
  for (let i = 0; i < 34; i++) {
    const a = hash2(i, 1, 307) * Math.PI * 2;
    const dist = Math.pow(hash2(i, 2, 307), 0.6) * 86;
    const lx = lcSize * 0.5 + Math.cos(a) * dist;
    const ly = lcSize * 0.5 + Math.sin(a) * dist;
    const lw = 24 + hash2(i, 3, 307) * 20;
    const lh = 40 + hash2(i, 4, 307) * 24;
    const rot = a + (hash2(i, 5, 307) - 0.5) * 0.9;
    const shade = 0.72 + hash2(i, 6, 307) * 0.28;

    lcCtx.save();
    lcCtx.translate(lx, ly);
    lcCtx.rotate(rot);
    const lg = lcCtx.createLinearGradient(0, -lh * 0.5, 0, lh * 0.5);
    lg.addColorStop(0, `rgb(${Math.round(235 * shade)}, ${Math.round(252 * shade)}, ${Math.round(212 * shade)})`);
    lg.addColorStop(1, `rgb(${Math.round(145 * shade)}, ${Math.round(212 * shade)}, ${Math.round(140 * shade)})`);
    lcCtx.fillStyle = lg;
    lcCtx.beginPath();
    lcCtx.moveTo(0, -lh * 0.55);
    lcCtx.quadraticCurveTo(lw * 0.65, -lh * 0.1, 0, lh * 0.55);
    lcCtx.quadraticCurveTo(-lw * 0.65, -lh * 0.1, 0, -lh * 0.55);
    lcCtx.closePath();
    lcCtx.fill();
    lcCtx.strokeStyle = 'rgba(255,255,235,0.28)';
    lcCtx.lineWidth = 1.3;
    lcCtx.beginPath();
    lcCtx.moveTo(0, -lh * 0.45);
    lcCtx.lineTo(0, lh * 0.45);
    lcCtx.stroke();
    lcCtx.restore();
  }
  const leafCluster = new THREE.CanvasTexture(lcCanvas);
  leafCluster.colorSpace = THREE.SRGBColorSpace;
  leafCluster.anisotropy = anisotropy;
  disposable.push(leafCluster);

  return {
    marble,
    plazaTile,
    goldFiligree,
    stoneMasonry,
    cliffRock,
    meadowGrass,
    skin,
    royalCloth,
    treeBark,
    foliage,
    pegasusCoat,
    waterfall,
    waterNormal,
    featherAlpha,
    contactShadow,
    leafCluster,
    dispose: () => {
      for (const t of disposable) t.dispose();
    },
  };
}
