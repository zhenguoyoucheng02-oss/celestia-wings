import { describe, expect, it } from 'vitest';
import { HDRI_MOOD_CONFIGS, getHdriMoodConfig } from '../visualPipeline';

describe('CELESTIA WINGS Visual Pipeline — Step 1: HDRI', () => {
  it('provides physically valid HDR radiance (>1.0) configs for all 3 sky moods', () => {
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
    }
    expect(Object.keys(HDRI_MOOD_CONFIGS)).toEqual(['noon', 'dawn', 'twilight']);
  });

  it('gives Golden Dawn the strongest warm sun radiance & environment contrast', () => {
    const noon = getHdriMoodConfig('noon');
    const dawn = getHdriMoodConfig('dawn');
    expect(dawn.sunRadiance).toBeGreaterThan(noon.sunRadiance);
    expect(dawn.environmentIntensity).toBeGreaterThan(noon.environmentIntensity);
  });
});
