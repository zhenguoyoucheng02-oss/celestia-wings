import { describe, expect, it } from 'vitest';
import {
  computeBiomechanicalLayer,
  computeHeroFraming,
  createBiomechanicsLayer,
  resolveCameraOcclusion,
} from '../biomechanics';

describe('biomechanics (full-body framing, occlusion & gait)', () => {
  it('keeps both head and feet inside clear screen band across desktop, iPad, and phone', () => {
    const viewports = [
      { name: 'desktop', aspect: 1280 / 800, hudBottomFrac: 0.14 },
      { name: 'ipad', aspect: 820 / 1180, hudBottomFrac: 0.22 },
      { name: 'phone', aspect: 390 / 844, hudBottomFrac: 0.22 },
    ];
    for (const vp of viewports) {
      const res = computeHeroFraming({
        aspect: vp.aspect,
        cameraDist: 8.4,
        fovDeg: vp.aspect < 1 ? 66 : 56,
        cameraHeight: 2.3,
        hudBottomFrac: vp.hudBottomFrac,
      });
      expect(res.headScreenY).toBeGreaterThan(0.12);
      expect(res.feetScreenY).toBeLessThan(1 - vp.hudBottomFrac - 0.04);
    }
  });

  it('pulls camera inside occluding tree canopy spheres while ignoring canopy directly over hero', () => {
    const occ = resolveCameraOcclusion(0, 1.35, 21.5, 0, 2.3, 29.9, [
      { x: 0, y: 2.0, z: 26.0, r: 1.8 },
    ]);
    expect(occ).toBeLessThan(0.6);
    expect(occ).toBeGreaterThan(0.2);

    const clear = resolveCameraOcclusion(0, 1.35, 21.5, 0, 2.3, 29.9, [
      { x: 0, y: 2.0, z: 21.5, r: 1.9 },
    ]);
    expect(clear).toBe(1);
  });

  it('produces counter-rotating pelvis/spine, heel-toe ankle roll, and idle weight shift', () => {
    const out = createBiomechanicsLayer();
    computeBiomechanicalLayer(
      {
        mode: 'walk',
        elapsed: 1.2,
        walkPhase: Math.PI * 0.4,
        speedRatio: 0.5,
        forwardAccel: 2.5,
        turnRate: 0.2,
        verticalVel: 0,
        landImpact: 0,
        idleTime: 0,
      },
      out,
    );
    // Pelvis and spine counter-rotate (opposite signs)
    expect(out.pelvisYaw * out.spineYaw).toBeLessThan(0);
    expect(out.spinePitch).toBeGreaterThan(0);

    computeBiomechanicalLayer(
      {
        mode: 'idle',
        elapsed: 6.5,
        walkPhase: 0,
        speedRatio: 0,
        forwardAccel: 0,
        turnRate: 0,
        verticalVel: 0,
        landImpact: 0,
        idleTime: 6.0,
      },
      out,
    );
    expect(Math.abs(out.pelvisSwayX)).toBeGreaterThan(0.001);
  });
});
