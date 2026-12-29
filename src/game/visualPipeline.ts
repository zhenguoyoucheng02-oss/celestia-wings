import * as THREE from 'three';
import type { SkyMoodId } from './worldSystems';

/**
 * Physically calibrated HDRI radiance configuration per Sky Mood.
 * Uses high dynamic range contrast: restrained diffuse sky/shadow hemisphere
 * paired with a compact, blazing HDR sun disc so metallic gold sparkles
 * while white marble & angel robes retain crisp sculpted form without blowout.
 */
export interface HdriMoodConfig {
  readonly id: SkyMoodId;
  readonly zenithHex: string;
  readonly horizonHex: string;
  readonly cloudBounceHex: string;
  readonly sunHex: string;
  readonly sunRadiance: number; // High linear HDR radiance for metallic sun glints
  readonly haloLobeHex: string;
  readonly haloLobeRadiance: number;
  readonly environmentIntensity: number;
  readonly hemisphereFillIntensity: number;
  readonly pmremSigma: number;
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
  }),
});

export function getHdriMoodConfig(mood: SkyMoodId): HdriMoodConfig {
  return HDRI_MOOD_CONFIGS[mood] ?? HDRI_MOOD_CONFIGS.noon;
}

/**
 * Cached procedural HDRI PMREM manager.
 * Bakes each Sky Mood environment map ONCE on demand (~8ms), then serves the
 * prefiltered cubemap from GPU cache with 0ms/frame runtime overhead.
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

    // 1. Physically restrained HDR sky sphere for sculpted warm-key / cool-shadow contrast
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
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    envScene.add(skyMesh);

    // 2. Compact, blazing HDR Sun Disc aligned with world sun (85, 110, -60)
    // Drives crisp golden metallic glints without overexposing white marble diffuse surfaces
    const sunColor = new THREE.Color(cfg.sunHex).multiplyScalar(cfg.sunRadiance);
    const sunGeo = new THREE.SphereGeometry(4.4, 16, 12);
    const sunMat = new THREE.MeshBasicMaterial({ color: sunColor, toneMapped: false });
    const sunDisc = new THREE.Mesh(sunGeo, sunMat);
    sunDisc.position.set(22, 26, -16);
    envScene.add(sunDisc);

    // 3. Subtle horizon specular rim ring so metallic gold trims catch grazing reflections
    const lobeColor = new THREE.Color(cfg.haloLobeHex).multiplyScalar(cfg.haloLobeRadiance);
    const lobeGeo = new THREE.TorusGeometry(28, 1.2, 8, 32);
    const lobeMat = new THREE.MeshBasicMaterial({ color: lobeColor, toneMapped: false });
    const horizonLobe = new THREE.Mesh(lobeGeo, lobeMat);
    horizonLobe.rotation.x = Math.PI / 2;
    horizonLobe.position.y = 3.5;
    envScene.add(horizonLobe);

    // Bake HDR PMREM cubemap once and dispose temporary scene resources immediately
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

  getCachedMoodCount(): number {
    return this.cache.size;
  }

  dispose(): void {
    for (const rt of this.cache.values()) {
      rt.dispose();
    }
    this.cache.clear();
    this.pmrem.dispose();
  }
}
