/**
 * Versioned tests for MCS 020 a) Issue 1.1 (14/04/2025). Expected values are
 * hand-calculated from the published Step 7 formula
 * Lp = Lw + 10·log10(Q / 4πr²) − AB, not taken from the implementation.
 */
import { describe, it, expect } from 'vitest';
import {
  MCS020A_RULESET, BARRIER_ATTENUATION_DB, assessMcs020a, combineLevels, directivityFromSurfaces,
  roundTo01, soundPressureAt, type Mcs020aAssessment, type Mcs020aHeatPump,
} from './mcs020a';

function unit(overrides: Partial<Mcs020aHeatPump> = {}): Mcs020aHeatPump {
  return {
    id: 'hp1', label: 'Heat pump 1', soundPowerLwDbA: 57, soundPowerSource: 'manufacturer-data',
    isLowNoiseModeValue: false, reflectiveSurfaces: 1, ...overrides,
  };
}

function assessment(overrides: Partial<Mcs020aAssessment> = {}): Mcs020aAssessment {
  return {
    rulesetId: MCS020A_RULESET.id,
    heatPumps: [unit()],
    positions: [{ id: 'p1', label: 'No. 12 rear bedroom', paths: [{ heatPumpId: 'hp1', distanceM: 4, barrierType: 'none', view: 'full-view' }] }],
    ...overrides,
  };
}

describe('MCS 020 a) Issue 1.1 ruleset', () => {
  it('uses the 37.0 dB limit (cl. 1.2), not the 42 dB the app used before', () => {
    expect(MCS020A_RULESET.limitDbA).toBe(37.0);
    expect(MCS020A_RULESET.issue).toBe('1.1');
  });

  it('Step 4: Q2/Q4/Q8 for 1/2/3 reflecting surfaces; anything else has no Q', () => {
    expect(directivityFromSurfaces(1)).toBe(2);
    expect(directivityFromSurfaces(2)).toBe(4);
    expect(directivityFromSurfaces(3)).toBe(8);
    expect(directivityFromSurfaces(0)).toBeNull();
    expect(directivityFromSurfaces(4)).toBeNull();
  });

  it('Step 6: barrier attenuation matrix', () => {
    expect(BARRIER_ATTENUATION_DB['type-1']).toEqual({ 'no-view': 10, 'partial-view': 5, 'full-view': 0 });
    expect(BARRIER_ATTENUATION_DB['type-2']).toEqual({ 'no-view': 5, 'partial-view': 2.5, 'full-view': 0 });
    expect(BARRIER_ATTENUATION_DB.none).toEqual({ 'no-view': 0, 'partial-view': 0, 'full-view': 0 });
  });

  it('Step 7: Lw 60, Q2, 4 m, no barrier = 39.98 dB (hand calculation)', () => {
    // 10·log10(2 / (4π·16)) = 10·log10(0.0099472) = −20.023
    expect(soundPressureAt(60, 2, 4, 0)).toBeCloseTo(39.977, 2);
  });

  it('Step 7: two equal units add ~3.01 dB', () => {
    expect(combineLevels([35, 35])).toBeCloseTo(38.01, 2);
  });

  it('Step 5/8: rounding to 0.1', () => {
    expect(roundTo01(36.95)).toBe(37);
    expect(roundTo01(37.04)).toBe(37);
    expect(roundTo01(37.05)).toBe(37.1);
  });
});

describe('assessMcs020a', () => {
  it('a level that rounds to 37.0 is within the limit (Lw 57, Q2, 4 m → 36.98 → 37.0)', () => {
    const result = assessMcs020a(assessment());
    expect(result.positions[0].lpDbA).toBe(37.0);
    expect(result.positions[0].withinLimit).toBe(true);
    expect(result.status).toBe('Ready for competent review');
    expect(result.caveat).toMatch(/does not on its own grant permitted development/);
  });

  it('a level that rounds to 37.1 exceeds the limit (Lw 57.1 → 37.08 → 37.1)', () => {
    const result = assessMcs020a(assessment({ heatPumps: [unit({ soundPowerLwDbA: 57.1 })] }));
    expect(result.positions[0].lpDbA).toBe(37.1);
    expect(result.status).toBe('Exceeds limit');
  });

  it('regression: a unit the old 42 dB check passed now exceeds (Lw 60, Q4, 5 m → 41.05 → 41.0)', () => {
    const result = assessMcs020a(assessment({
      heatPumps: [unit({ soundPowerLwDbA: 60, reflectiveSurfaces: 2 })],
      positions: [{ id: 'p1', label: 'Neighbour', paths: [{ heatPumpId: 'hp1', distanceM: 5, barrierType: 'none', view: 'full-view' }] }],
    }));
    expect(result.positions[0].lpDbA).toBe(41.0);
    expect(result.status).toBe('Exceeds limit');
  });

  it('every assessment position must be within the limit — the worst one decides', () => {
    const result = assessMcs020a(assessment({
      positions: [
        { id: 'far', label: 'Far window', paths: [{ heatPumpId: 'hp1', distanceM: 10, barrierType: 'none', view: 'full-view' }] },
        { id: 'near', label: 'Near window', paths: [{ heatPumpId: 'hp1', distanceM: 2, barrierType: 'none', view: 'full-view' }] },
      ],
    }));
    expect(result.positions.find((p) => p.positionId === 'far')!.withinLimit).toBe(true);
    expect(result.positions.find((p) => p.positionId === 'near')!.withinLimit).toBe(false);
    expect(result.status).toBe('Exceeds limit');
    expect(result.worstLpDbA).toBe(result.positions.find((p) => p.positionId === 'near')!.lpDbA);
  });

  it('a Type 1 barrier with no view takes 10 dB off', () => {
    const open = assessMcs020a(assessment({ heatPumps: [unit({ soundPowerLwDbA: 60 })] }));
    const shielded = assessMcs020a(assessment({
      heatPumps: [unit({ soundPowerLwDbA: 60 })],
      positions: [{ id: 'p1', label: 'Neighbour', paths: [{ heatPumpId: 'hp1', distanceM: 4, barrierType: 'type-1', view: 'no-view' }] }],
    }));
    expect(open.positions[0].lpDbA - shielded.positions[0].lpDbA).toBeCloseTo(10, 5);
  });

  it('two heat pumps at one position are summed logarithmically', () => {
    const result = assessMcs020a(assessment({
      heatPumps: [unit({ id: 'a', label: 'A', soundPowerLwDbA: 55 }), unit({ id: 'b', label: 'B', soundPowerLwDbA: 55 })],
      positions: [{ id: 'p1', label: 'Neighbour', paths: [
        { heatPumpId: 'a', distanceM: 4, barrierType: 'none', view: 'full-view' },
        { heatPumpId: 'b', distanceM: 4, barrierType: 'none', view: 'full-view' },
      ] }],
    }));
    // each 34.977; sum 37.99 → 38.0
    expect(result.positions[0].lpDbA).toBe(38.0);
    expect(result.status).toBe('Exceeds limit');
  });

  it('more than three reflecting surfaces will not meet MCS 020 a) whatever the level', () => {
    const result = assessMcs020a(assessment({ heatPumps: [unit({ soundPowerLwDbA: 30, reflectiveSurfaces: 4 })] }));
    expect(result.status).toBe('Exceeds limit');
    expect(result.issues.join(' ')).toMatch(/more than three/);
  });

  it('a low-noise-mode sound power is refused (Step 3)', () => {
    const result = assessMcs020a(assessment({ heatPumps: [unit({ isLowNoiseModeValue: true })] }));
    expect(result.status).toBe('Blocked');
  });

  it('a missing sound power is MANUFACTURER_VERIFICATION_REQUIRED and blocks the result', () => {
    const result = assessMcs020a(assessment({ heatPumps: [unit({ soundPowerLwDbA: null })] }));
    expect(result.status).toBe('Blocked');
    expect(result.issues.join(' ')).toMatch(/MANUFACTURER_VERIFICATION_REQUIRED/);
  });

  it('catalogue (unverified) sound power never yields Ready for competent review', () => {
    const result = assessMcs020a(assessment({ heatPumps: [unit({ soundPowerSource: 'catalogue-unverified' })] }));
    expect(result.positions[0].withinLimit).toBe(true);
    expect(result.status).toBe('Verification required');
  });

  it('no positions is Evidence missing, never a pass', () => {
    expect(assessMcs020a(assessment({ positions: [] })).status).toBe('Evidence missing');
  });

  it('a position missing a path to one of the units is Blocked', () => {
    const result = assessMcs020a(assessment({
      heatPumps: [unit(), unit({ id: 'hp2', label: 'Heat pump 2' })],
    }));
    expect(result.status).toBe('Blocked');
  });

  it('an assessment saved under another ruleset must be re-assessed', () => {
    const result = assessMcs020a(assessment({ rulesetId: 'app-legacy-42dB' }));
    expect(result.status).toBe('Verification required');
    expect(result.positions).toEqual([]);
  });
});

describe('seedMcs020aAssessment (migration of designs saved before MCS 020 a))', () => {
  it('marks catalogue sound power unverified, so a migrated design is never Ready for review', async () => {
    const { seedMcs020aAssessment } = await import('./mcs020a');
    const seeded = seedMcs020aAssessment({ unitCount: 1, catalogueSoundPowerLwDbA: 50, legacy: { mountingPosition: 'wall', distanceToNeighbourM: 6 } });
    expect(seeded.heatPumps[0]).toMatchObject({ soundPowerSource: 'catalogue-unverified', reflectiveSurfaces: 2 });
    expect(seeded.positions[0].paths[0]).toMatchObject({ distanceM: 6, barrierType: 'none', view: 'full-view' });
    expect(assessMcs020a(seeded).status).toBe('Verification required');
  });
  it('one path per unit for multi-unit designs', async () => {
    const { seedMcs020aAssessment } = await import('./mcs020a');
    const seeded = seedMcs020aAssessment({ unitCount: 2, catalogueSoundPowerLwDbA: 50, legacy: { mountingPosition: 'free', distanceToNeighbourM: 6 } });
    expect(seeded.heatPumps).toHaveLength(2);
    expect(seeded.positions[0].paths).toHaveLength(2);
  });
  it('no legacy distance means no positions — Evidence missing', async () => {
    const { seedMcs020aAssessment } = await import('./mcs020a');
    expect(assessMcs020a(seedMcs020aAssessment({ unitCount: 1, catalogueSoundPowerLwDbA: 50 })).status).toBe('Evidence missing');
  });
});
