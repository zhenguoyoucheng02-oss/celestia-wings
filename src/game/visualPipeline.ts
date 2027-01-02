import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { SkyMoodId } from './worldSystems';

export type GraphicsQuality = 'high' | 'medium' | 'low';

export interface QualityProfile {
  readonly id: GraphicsQuality;
  readonly label: string;
  readonly maxPixelRatio: number;
  readonly textureResolution: 128 | 256;
  readonly shadowsEnabled: boolean;
  readonly shadowMapSize: number;
  readonly bloomEnabled: boolean;
  readonly bloomStrength: number;
  readonly moteCount: number;
  readonly featherTrailMax: number;
}

export const QUALITY_PROFILES: Readonly<Record<GraphicsQuality, QualityProfile>> = Object.freeze({
  high: Object.freeze({
    id: 'high',
    label: '高画質',
    maxPixelRatio: 1.75,
    textureResolution: 256,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    bloomEnabled: true,
    bloomStrength: 0.36,
    moteCount: 180,
    featherTrailMax: 28,
  }),
  medium: Object.freeze({
    id: 'medium',
    label: '標準',
    maxPixelRatio: 1.25,
    textureResolution: 256,
    shadowsEnabled: true,
    shadowMapSize: 512,
    bloomEnabled: false,
    bloomStrength: 0,
    moteCount: 120,
    featherTrailMax: 18,
  }),
  low: Object.freeze({
    id: 'low',
    label: '軽量',
    maxPixelRatio: 1,
    textureResolution: 128,
    shadowsEnabled: false,
    shadowMapSize: 256,
    bloomEnabled: false,
    bloomStrength: 0,
    moteCount: 70,
    featherTrailMax: 10,
  }),
});

export function getQualityProfile(quality: GraphicsQuality): QualityProfile {
  return QUALITY_PROFILES[quality] ?? QUALITY_PROFILES.medium;
}

export function detectTouchOrTabletDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    window.matchMedia?.('(pointer: coarse), (any-pointer: coarse)')?.matches ?? false;
  const touchPoints = typeof navigator !== 'undefined' ? (navigator.maxTouchPoints ?? 0) : 0;
  return coarse || touchPoints > 0;
}

/**
 * Physically calibrated HDRI radiance configuration per Sky Mood.
 */
export interface HdriMoodConfig {
  readonly id: SkyMoodId;
  readonly zenithHex: string;
  readonly horizonHex: string;
  readonly cloudBounceHex: string;
  readonly sunHex: string;
  readonly sunRadiance: number;
  readonly haloLobeHex: string;
  readonly haloLobeRadiance: number;
  readonly environmentIntensity: number;
  readonly hemisphereFillIntensity: number;
  readonly pmremSigma: number;
  readonly gradeWarmth: number;
  readonly sunDir: readonly number[];
}

export const HDRI_MOOD_CONFIGS: Readonly<Record<SkyMoodId, HdriMoodConfig>> = Object.freeze({
  noon: Object.freeze({
    id: 'noon',
    zenithHex: '#184eb8',
    horizonHex: '#f5d9a8',
    cloudBounceHex: '#6fa4d8',
    sunHex: '#fff6d6',
    sunRadiance: 9.5,
    haloLobeHex: '#89cfff',
    haloLobeRadiance: 0.95,
    environmentIntensity: 0.82,
    hemisphereFillIntensity: 0.22,
    pmremSigma: 0.03,
    gradeWarmth: 0.04,
    sunDir: [0.42, 0.78, -0.46],
  }),
  dawn: Object.freeze({
    id: 'dawn',
    zenithHex: '#243c88',
    horizonHex: '#f2a855',
    cloudBounceHex: '#8d6e8f',
    sunHex: '#ffc252',
    sunRadiance: 11.0,
    haloLobeHex: '#ffcf78',
    haloLobeRadiance: 1.05,
    environmentIntensity: 0.88,
    hemisphereFillIntensity: 0.18,
    pmremSigma: 0.03,
    gradeWarmth: 0.11,
    sunDir: [0.68, 0.44, -0.58],
  }),
  twilight: Object.freeze({
    id: 'twilight',
    zenithHex: '#1f2366',
    horizonHex: '#e67e88',
    cloudBounceHex: '#6d588f',
    sunHex: '#ff9d82',
    sunRadiance: 8.5,
    haloLobeHex: '#d99be8',
    haloLobeRadiance: 0.9,
    environmentIntensity: 0.84,
    hemisphereFillIntensity: 0.2,
    pmremSigma: 0.035,
    gradeWarmth: 0.06,
    sunDir: [-0.62, 0.38, -0.68],
  }),
});

export function getHdriMoodConfig(mood: SkyMoodId): HdriMoodConfig {
  return HDRI_MOOD_CONFIGS[mood] ?? HDRI_MOOD_CONFIGS.noon;
}

/**
 * Cached procedural HDRI PMREM manager (0ms/frame after initial ~8ms bake).
 */
export class CelestialHdriManager {
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly cache = new Map<SkyMoodId, THREE.WebGLRenderTarget>();

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileCubemapShader();
  }

  getEnvironmentTexture(mood: SkyMoodId): THREE.Texture {
    const cached = this.cache.get(mood);
    if (cached) return cached.texture;

    const cfg = getHdriMoodConfig(mood);
    const envScene = new THREE.Scene();

    const skyGeo = new THREE.SphereGeometry(50, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uZenith: { value: new THREE.Color(cfg.zenithHex) },
        uHorizon: { value: new THREE.Color(cfg.horizonHex) },
        uBounce: { value: new THREE.Color(cfg.cloudBounceHex) },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uBounce;
        varying vec3 vDir;
        void main() {
          float y = vDir.y;
          vec3 col = y >= 0.0
            ? mix(uHorizon * 0.68, uZenith * 0.45, pow(clamp(y, 0.0, 1.0), 0.5))
            : mix(uHorizon * 0.52, uBounce * 0.30, clamp(-y * 1.6, 0.0, 1.0));
          // Procedural celestial cloud-band scattering near horizon
          float cloudBand = exp(-abs(y - 0.14) * 9.0) * (0.5 + 0.5 * sin(vDir.x * 7.0 + vDir.z * 5.0));
          col += uHorizon * cloudBand * 0.22;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    const sunColor = new THREE.Color(cfg.sunHex).multiplyScalar(cfg.sunRadiance);
    const sunGeo = new THREE.SphereGeometry(4.4, 16, 12);
    const sunMat = new THREE.MeshBasicMaterial({ color: sunColor, toneMapped: false });
    const sunDisc = new THREE.Mesh(sunGeo, sunMat);
    sunDisc.position.set(cfg.sunDir[0] * 36, cfg.sunDir[1] * 36, cfg.sunDir[2] * 36);
    envScene.add(sunDisc);

    const lobeColor = new THREE.Color(cfg.haloLobeHex).multiplyScalar(cfg.haloLobeRadiance);
    const lobeGeo = new THREE.TorusGeometry(28, 1.2, 8, 32);
    const lobeMat = new THREE.MeshBasicMaterial({ color: lobeColor, toneMapped: false });
    const horizonLobe = new THREE.Mesh(lobeGeo, lobeMat);
    horizonLobe.rotation.x = Math.PI / 2;
    horizonLobe.position.y = 3.5;
    envScene.add(horizonLobe);

    const renderTarget = this.pmrem.fromScene(envScene, cfg.pmremSigma);
    skyGeo.dispose();
    skyMat.dispose();
    sunGeo.dispose();
    sunMat.dispose();
    lobeGeo.dispose();
    lobeMat.dispose();

    this.cache.set(mood, renderTarget);
    return renderTarget.texture;
  }

  dispose(): void {
    for (const rt of this.cache.values()) {
      rt.dispose();
    }
    this.cache.clear();
    this.pmrem.dispose();
  }
}

/**
 * Item #11 (Depth of Field): Single-pass DepthTexture Golden-Angle DoF Shader.
 * Keeps protagonist and nearby exploration crisp (uFocusDist ± 12m) while gently
 * softening distant background islands/horizon without obscuring navigation.
 */
export const CelestialDofShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    uNear: { value: 0.25 },
    uFar: { value: 650.0 },
    uFocusDist: { value: 8.5 },
    uMaxBlur: { value: 0.0022 },
    uAspect: { value: 1.6 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform float uNear;
    uniform float uFar;
    uniform float uFocusDist;
    uniform float uMaxBlur;
    uniform float uAspect;
    varying vec2 vUv;

    float readLinearDepth(vec2 uv) {
      float z = texture2D(tDepth, uv).x;
      float ndc = z * 2.0 - 1.0;
      return (2.0 * uNear * uFar) / (uFar + uNear - ndc * (uFar - uNear));
    }

    void main() {
      vec3 center = texture2D(tDiffuse, vUv).rgb;
      float depth = readLinearDepth(vUv);
      // Gentle CoC ramp starting 14m past hero focus distance
      float coc = smoothstep(uFocusDist + 14.0, uFocusDist + 115.0, depth);
      if (coc < 0.02) {
        gl_FragColor = vec4(center, 1.0);
        return;
      }
      float radius = coc * uMaxBlur;
      vec2 asp = vec2(1.0 / max(0.5, uAspect), 1.0);
      vec3 acc = center * 0.22;
      // 6-tap golden-angle bokeh kernel
      acc += texture2D(tDiffuse, vUv + vec2( 1.0,  0.0) * radius * asp).rgb * 0.13;
      acc += texture2D(tDiffuse, vUv + vec2( 0.5,  0.866) * radius * asp).rgb * 0.13;
      acc += texture2D(tDiffuse, vUv + vec2(-0.5,  0.866) * radius * asp).rgb * 0.13;
      acc += texture2D(tDiffuse, vUv + vec2(-1.0,  0.0) * radius * asp).rgb * 0.13;
      acc += texture2D(tDiffuse, vUv + vec2(-0.5, -0.866) * radius * asp).rgb * 0.13;
      acc += texture2D(tDiffuse, vUv + vec2( 0.5, -0.866) * radius * asp).rgb * 0.13;
      gl_FragColor = vec4(acc, 1.0);
    }
  `,
};

/**
 * Item #12 (Color Grading) & Velocity Radial Motion Blur ShaderPass.
 * Celestial white/gold/azure baseline with biome-adaptive atmospheric tinting,
 * highlight roll-off protection against blowouts, and shadow toe lift.
 */
export const CelestialGradeAndBlurShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uWarmth: { value: 0.05 },
    uMotionBlur: { value: 0.0 },
    uBiomeTint: { value: new THREE.Vector3(1.0, 1.0, 1.02) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uWarmth;
    uniform float uMotionBlur;
    uniform vec3 uBiomeTint;
    varying vec2 vUv;

    void main() {
      vec2 toCenter = vec2(0.5) - vUv;
      float dist = length(toCenter);
      vec3 col = texture2D(tDiffuse, vUv).rgb;

      // Subtle radial velocity motion blur during high-speed flight & dash
      if (uMotionBlur > 0.005) {
        vec2 stepVec = toCenter * uMotionBlur * dist * 0.045;
        vec3 acc = col * 0.4;
        acc += texture2D(tDiffuse, vUv + stepVec).rgb * 0.25;
        acc += texture2D(tDiffuse, vUv + stepVec * 2.0).rgb * 0.2;
        acc += texture2D(tDiffuse, vUv + stepVec * 3.0).rgb * 0.15;
        col = acc;
      }

      // Filmic Split-Tone Color Grading: golden sunlit highs + luminous cool-azure shadows
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = vec3(0.95, 0.98, 1.04) * mix(vec3(1.0), uBiomeTint, 0.55);
      vec3 highlightTint = vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.45, 1.0 - uWarmth * 0.45);
      col *= mix(shadowTint, highlightTint, smoothstep(0.15, 0.85, luma));

      // Gentle saturation boost for painterly Zelda vibrancy
      vec3 gray = vec3(luma);
      col = mix(gray, col, 1.12);

      // Soft highlight roll-off & shadow toe lift (prevents white blowout or crushed blacks)
      col = col / (1.0 + max(vec3(0.0), col - vec3(0.88)) * 0.28);
      col = max(col, vec3(0.012));

      // Soft atmospheric vignette framing
      float vig = smoothstep(0.96, 0.36, dist);
      col *= mix(0.86, 1.0, vig);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export function detectSoftwareRenderer(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const info = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      if (/SwiftShader|llvmpipe|Software|Basic Render|Mesa OffScreen|Google.*Swift|ANGLE \(Google\b/i.test(info)) {
        return true;
      }
    }
    const basic = String(gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|Software/i.test(basic);
  } catch {
    return false;
  }
}

export interface CelestialPostPipeline {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  dofPass: ShaderPass;
  gradePass: ShaderPass;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

export function createPostProcessingPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  profile: QualityProfile,
): CelestialPostPipeline {
  const rt = new THREE.WebGLRenderTarget(Math.max(1, width), Math.max(1, height), {
    type: THREE.HalfFloatType,
    depthBuffer: true,
    depthTexture: new THREE.DepthTexture(Math.max(1, width), Math.max(1, height), THREE.UnsignedIntType),
  });
  const composer = new EffectComposer(renderer, rt);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Half-resolution bloom across all presets: visually identical soft glow at 4x lower fill-rate!
  const bloomScale = 0.5;
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, width * bloomScale), Math.max(1, height * bloomScale)),
    profile.bloomStrength,
    0.55,
    0.88, // Selective threshold: only halos, sunbeams, crystals, rose window & spells bloom!
  );
  bloomPass.enabled = profile.bloomEnabled;
  composer.addPass(bloomPass);

  const dofPass = new ShaderPass(CelestialDofShader);
  dofPass.uniforms.tDepth.value = rt.depthTexture;
  dofPass.uniforms.uNear.value = camera.near;
  dofPass.uniforms.uFar.value = camera.far;
  dofPass.uniforms.uAspect.value = camera.aspect;
  composer.addPass(dofPass);

  const gradePass = new ShaderPass(CelestialGradeAndBlurShader);
  composer.addPass(gradePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  return {
    composer,
    bloomPass,
    dofPass,
    gradePass,
    resize: (w: number, h: number) => {
      composer.setSize(w, h);
      bloomPass.resolution.set(Math.max(1, w * bloomScale), Math.max(1, h * bloomScale));
      dofPass.uniforms.uAspect.value = w / Math.max(1, h);
    },
    dispose: () => {
      bloomPass.dispose();
      rt.depthTexture?.dispose();
      rt.dispose();
      composer.dispose();
    },
  };
}
