import { describe, expect, it } from 'vitest';
import {
  CelestialDofShader,
  CelestialGradeAndBlurShader,
  HDRI_MOOD_CONFIGS,
  QUALITY_PROFILES,
  getHdriMoodConfig,
  getQualityProfile,
} from '../visualPipeline';

describe('CELESTIA WINGS Visual Pipeline (All 12 Techniques & Quality Presets)', () => {
  it('provides physically balanced HDRI radiance configs & sun vectors for all 3 sky moods', () => {
    const moods = ['noon', 'dawn', 'twilight'] as const;
    for (const mood of moods) {
      const cfg = getHdriMoodConfig(mood);
      expect(cfg.id).toBe(mood);
      expect(cfg.sunRadiance).toBeGreaterThanOrEqual(8.0);
      expect(cfg.haloLobeRadiance).toBeGreaterThan(0.5);
      expect(cfg.environmentIntensity).toBeGreaterThan(0.5);
      expect(cfg.environmentIntensity).toBeLessThanOrEqual(1.0);
      expect(cfg.hemisphereFillIntensity).toBeLessThanOrEqual(0.3);
      expect(cfg.pmremSigma).toBeGreaterThan(0);
      expect(cfg.sunDir.length).toBe(3);
      expect(cfg.sunDir[1]).toBeGreaterThan(0.3);
    }
    expect(Object.keys(HDRI_MOOD_CONFIGS)).toEqual(['noon', 'dawn', 'twilight']);
  });

  it('gives Golden Dawn the strongest warm sun radiance & color grade warmth', () => {
    const noon = getHdriMoodConfig('noon');
    const dawn = getHdriMoodConfig('dawn');
    expect(dawn.sunRadiance).toBeGreaterThan(noon.sunRadiance);
    expect(dawn.gradeWarmth).toBeGreaterThan(noon.gradeWarmth);
  });

  it('provides Depth of Field shader and biome-adaptive Color Grading uniforms', () => {
    expect(CelestialDofShader.uniforms.uMaxBlur.value).toBeLessThanOrEqual(0.003);
    expect(CelestialDofShader.fragmentShader).toContain('readLinearDepth');
    expect(CelestialGradeAndBlurShader.uniforms.uBiomeTint.value).toBeDefined();
    expect(CelestialGradeAndBlurShader.fragmentShader).toContain('uBiomeTint');
  });

  it('provides high/medium/low quality profiles scaling shadows, bloom, and textures for performance', () => {
    const high = getQualityProfile('high');
    const med = getQualityProfile('medium');
    const low = getQualityProfile('low');

    expect(Object.keys(QUALITY_PROFILES)).toEqual(['high', 'medium', 'low']);
    expect(high.shadowMapSize).toBeGreaterThan(med.shadowMapSize);
    expect(high.shadowsEnabled).toBe(true);
    expect(high.bloomEnabled).toBe(true);
    expect(low.shadowsEnabled).toBe(false);
    expect(low.bloomEnabled).toBe(false);
    expect(low.maxPixelRatio).toBeLessThanOrEqual(med.maxPixelRatio);
    expect(low.moteCount).toBeLessThan(high.moteCount);
  });
});
