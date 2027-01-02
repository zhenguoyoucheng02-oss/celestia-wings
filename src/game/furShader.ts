import * as THREE from 'three';

/**
 * Shared sun direction uniform updated once per frame so all SSS & Fur materials
 * respond coherently to time-of-day sunlight without per-material JS updates.
 */
export const SHARED_SUN_DIR = { value: new THREE.Vector3(0.45, 0.72, -0.52).normalize() };

export interface FurShaderOptions {
  /** Groomed flow direction in local object space (normalized internally). */
  groomDir?: [number, number, number];
  /** Strand density frequency (higher = finer fur/downy barbs). */
  strandScale?: number;
  /** Rim velvet fuzz intensity (0.15 - 0.65). */
  fuzzStrength?: number;
  /** Tint color for grazing rim sheen. */
  fuzzColor?: string;
  /** Distance (m) where close-range strand detail starts fading for LOD performance. */
  lodNear?: number;
  /** Distance (m) where fur shader simplifies completely to base shading. */
  lodFar?: number;
}

/**
 * Item #4 (Fur Shader) & Item #5 (Grooming):
 * Injects groomed directional fur/feather micro-strands + grazing Fresnel velvet fuzz
 * into a MeshStandardMaterial. Close-up (< lodNear) shows crisp aligned hair/barb tufts;
 * far distance (> lodFar) simplifies automatically for high FPS.
 */
export function applyFurShader(
  mat: THREE.MeshStandardMaterial,
  options: FurShaderOptions = {},
): THREE.MeshStandardMaterial {
  const g = options.groomDir ?? [0, -0.85, -0.52];
  const groomVec = new THREE.Vector3(g[0], g[1], g[2]).normalize();
  const strandScale = options.strandScale ?? 34.0;
  const fuzzStrength = options.fuzzStrength ?? 0.36;
  const fuzzColor = new THREE.Color(options.fuzzColor ?? '#fff9eb');
  const lodNear = options.lodNear ?? 20.0;
  const lodFar = options.lodFar ?? 38.0;

  mat.customProgramCacheKey = () =>
    `celestia_fur_${strandScale.toFixed(0)}_${lodNear.toFixed(0)}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGroomDir = { value: groomVec };
    shader.uniforms.uStrandScale = { value: strandScale };
    shader.uniforms.uFuzzStrength = { value: fuzzStrength };
    shader.uniforms.uFuzzColor = { value: fuzzColor };
    shader.uniforms.uFurLodNear = { value: lodNear };
    shader.uniforms.uFurLodFar = { value: lodFar };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFurLocalPos;
        varying vec3 vFurWorldPos;
        varying vec3 vFurWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFurLocalPos = position;
        vec4 furWp = modelMatrix * vec4(transformed, 1.0);
        vFurWorldPos = furWp.xyz;
        vFurWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uGroomDir;
        uniform float uStrandScale;
        uniform float uFuzzStrength;
        uniform vec3 uFuzzColor;
        uniform float uFurLodNear;
        uniform float uFurLodFar;
        varying vec3 vFurLocalPos;
        varying vec3 vFurWorldPos;
        varying vec3 vFurWorldNormal;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `float furCamDist = length(cameraPosition - vFurWorldPos);
        float furLod = 1.0 - smoothstep(uFurLodNear, uFurLodFar, furCamDist);
        if (furLod > 0.01) {
          // Groomed anisotropic strand pattern aligned to uGroomDir
          vec3 gAxis = normalize(uGroomDir);
          vec3 ortho = normalize(cross(gAxis, abs(gAxis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
          float across = dot(vFurLocalPos, ortho) * uStrandScale;
          float along = dot(vFurLocalPos, gAxis) * (uStrandScale * 0.24);
          float strandWave = sin(across + sin(along * 1.7) * 0.85) * 0.5 + 0.5;
          float fineTuft = sin(across * 2.3 - along * 1.1) * 0.5 + 0.5;
          float strandShade = mix(0.91, 1.09, strandWave * 0.65 + fineTuft * 0.35);

          vec3 viewDirW = normalize(cameraPosition - vFurWorldPos);
          float rim = pow(1.0 - clamp(abs(dot(normalize(vFurWorldNormal), viewDirW)), 0.0, 1.0), 2.4);
          gl_FragColor.rgb *= mix(1.0, strandShade, furLod);
          gl_FragColor.rgb += uFuzzColor * rim * uFuzzStrength * furLod * (0.65 + 0.35 * strandWave);
        }
        #include <dithering_fragment>`,
      );
  };
  return mat;
}

export interface SubsurfaceOptions {
  /** Warm backlit transmission tint (e.g. '#ffd5b8' for skin, '#fff3c4' for wings, '#a7f3d0' for leaves). */
  color?: string;
  /** Backlit translucency strength (0.18 - 0.75). */
  strength?: number;
  /** Wrap diffuse boost for soft organic shadow fill. */
  wrap?: number;
}

/**
 * Item #10 (Subsurface Scattering):
 * Injects physically motivated backlit translucency & soft wrap scattering into
 * MeshStandardMaterial so ears, wings, leaves, petals, and thin cloth glow in sunlight.
 */
export function applySubsurfaceScattering(
  mat: THREE.MeshStandardMaterial,
  options: SubsurfaceOptions = {},
): THREE.MeshStandardMaterial {
  const sssColor = new THREE.Color(options.color ?? '#ffe2c4');
  const strength = options.strength ?? 0.38;
  const wrap = options.wrap ?? 0.22;

  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.() ?? '';
  mat.customProgramCacheKey = () => `${prevKey}_celestia_sss_${strength.toFixed(2)}`;

  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uSunDir = SHARED_SUN_DIR;
    shader.uniforms.uSssColor = { value: sssColor };
    shader.uniforms.uSssStrength = { value: strength };
    shader.uniforms.uSssWrap = { value: wrap };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSssWorldPos;
        varying vec3 vSssWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 sssWp = modelMatrix * vec4(transformed, 1.0);
        vSssWorldPos = sssWp.xyz;
        vSssWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uSssColor;
        uniform float uSssStrength;
        uniform float uSssWrap;
        varying vec3 vSssWorldPos;
        varying vec3 vSssWorldNormal;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `vec3 sssView = normalize(cameraPosition - vSssWorldPos);
        vec3 sssN = normalize(vSssWorldNormal);
        vec3 sssH = normalize(-uSunDir + sssN * 0.42);
        float sssBack = pow(clamp(dot(sssView, sssH), 0.0, 1.0), 2.8);
        float sssWrapTerm = clamp((dot(sssN, uSunDir) + 0.5) / 1.5, 0.0, 1.0) * uSssWrap;
        gl_FragColor.rgb += uSssColor * (sssBack * uSssStrength + sssWrapTerm * 0.25);
        #include <dithering_fragment>`,
      );
  };
  return mat;
}
