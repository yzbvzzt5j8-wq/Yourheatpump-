/**
 * MCS 020 a) — Air Source Heat Pump Sound Calculation (For Permitted
 * Development Installations), Issue 1.1, 14/04/2025.
 * Source: https://mcscertified.com/wp-content/uploads/2025/07/MCS-020-a-Issue-1.1-Final.pdf
 * Checked: 2026-12-21. See docs/compliance/standards-register.md (row S5).
 *
 * This module reproduces the published calculation procedure (Steps 2-8)
 * so problems surface at design stage. It does not certify anything:
 *  - cl. 1.3: compliance with MCS 020 a) on its own does not bestow
 *    permitted development rights — every other Class G limb still applies.
 *  - cl. 1.6/1.7: one table per potentially affected assessment position;
 *    the contractor keeps a copy and gives one to the customer.
 *
 * Results never say "compliant". A within-limit result is reported as
 * "Ready for competent review" with the permitted-development caveat.
 *
 * The ruleset is versioned; a new issue of MCS 020 a) gets a new ruleset
 * id and its own tests, and saved assessments keep the id they were run
 * under.
 */

export const MCS020A_RULESET = {
  id: 'MCS-020-a-issue-1.1',
  document: 'MCS 020 a)',
  issue: '1.1',
  issueDate: '2025-04-14',
  dateChecked: '2026-12-21',
  /** cl. 1.2 / Step 8: 37 dB LAeq,5mins at every assessment position, ignoring façade effect. */
  limitDbA: 37.0,
  /** Step 4: more than three reflecting surfaces within 1 m will not meet MCS 020 a). */
  maxReflectiveSurfaces: 3,
} as const;

export type BarrierType = 'none' | 'type-1' | 'type-2';
export type BarrierView = 'no-view' | 'partial-view' | 'full-view';

/**
 * Step 6 attenuation (dB). Type 1: solid masonry wall or solid fence ≥18 mm,
 * no gaps, extending ≥1 m beyond each edge of the unit. Type 2: solid fence
 * <18 mm with the same conditions. Anything else (open/gappy fence,
 * vegetation, wall in poor repair) is 'none'.
 */
export const BARRIER_ATTENUATION_DB: Record<BarrierType, Record<BarrierView, number>> = {
  'type-1': { 'no-view': 10, 'partial-view': 5, 'full-view': 0 },
  'type-2': { 'no-view': 5, 'partial-view': 2.5, 'full-view': 0 },
  none: { 'no-view': 0, 'partial-view': 0, 'full-view': 0 },
};

/** Step 4: Q from the number of reflecting surfaces (including the ground, not vegetation) within 1 m. */
export function directivityFromSurfaces(reflectiveSurfaces: number): 2 | 4 | 8 | null {
  if (reflectiveSurfaces === 1) return 2;
  if (reflectiveSurfaces === 2) return 4;
  if (reflectiveSurfaces === 3) return 8;
  return null;
}

export type SoundPowerSource = 'manufacturer-data' | 'catalogue-unverified';

export interface Mcs020aHeatPump {
  id: string;
  label: string;
  /** Step 3: A-weighted sound power level from manufacturer data. Never sound pressure, never low-noise mode. */
  soundPowerLwDbA: number | null;
  soundPowerSource: SoundPowerSource;
  /** Where the Lw came from (fiche, energy label, MCS product database, datasheet + revision/page). */
  soundPowerEvidenceRef?: string;
  /** True if the Lw figure is a 'low noise mode' value — not permitted by Step 3. */
  isLowNoiseModeValue: boolean;
  /** Step 4: reflecting surfaces within 1 m of this unit, including the ground. */
  reflectiveSurfaces: number;
}

export interface Mcs020aPathToUnit {
  heatPumpId: string;
  /** Step 5: straight line from the centre of the unit, metres. Rounded to 0.1 m. */
  distanceM: number;
  barrierType: BarrierType;
  view: BarrierView;
}

export interface Mcs020aPosition {
  id: string;
  /** e.g. "No. 12 — rear bedroom window, first floor". */
  label: string;
  paths: Mcs020aPathToUnit[];
}

export interface Mcs020aAssessment {
  rulesetId: string;
  heatPumps: Mcs020aHeatPump[];
  positions: Mcs020aPosition[];
  /** Step 2 recommends attaching a map, sketch, photo or other record. */
  siteRecordRef?: string;
  assessedBy?: string;
  assessedOn?: string;
}

export type Mcs020aStatus =
  | 'Evidence missing'
  | 'Blocked'
  | 'Verification required'
  | 'Exceeds limit'
  | 'Ready for competent review';

export interface Mcs020aPathResult {
  heatPumpId: string;
  directivityQ: number;
  distanceM: number;
  barrierAttenuationDb: number;
  /** Unrounded sound pressure from this unit at this position. */
  lpDbA: number;
}

export interface Mcs020aPositionResult {
  positionId: string;
  label: string;
  paths: Mcs020aPathResult[];
  /** Step 7/8: combined level at this position, rounded to 0.1 dB. */
  lpDbA: number;
  withinLimit: boolean;
}

export interface Mcs020aResult {
  rulesetId: string;
  status: Mcs020aStatus;
  limitDbA: number;
  positions: Mcs020aPositionResult[];
  /** Highest combined level of any position (rounded), or null if nothing could be calculated. */
  worstLpDbA: number | null;
  /** Problems that stop or qualify the result — always shown alongside it. */
  issues: string[];
  /** Always shown with any within-limit result (cl. 1.3). */
  caveat: string;
}

export const PERMITTED_DEVELOPMENT_CAVEAT =
  'MCS 020 a) cl. 1.3: meeting the sound limit does not on its own grant permitted development rights. ' +
  'Every other Class G condition (number of units, size, siting, listed building, conservation area, etc.) must also be checked, ' +
  'and the result must be reviewed by a competent person.';

/** Rounds to the nearest 0.1 (Step 5 distances, Step 8 levels). */
export function roundTo01(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Step 7: Lp = Lw + 10·log10(Q / 4πr²) − AB. */
export function soundPressureAt(lwDbA: number, q: number, distanceM: number, barrierAttenuationDb: number): number {
  return lwDbA + 10 * Math.log10(q / (4 * Math.PI * distanceM * distanceM)) - barrierAttenuationDb;
}

/** Step 7: logarithmic sum of levels from more than one heat pump. */
export function combineLevels(levelsDbA: number[]): number {
  return 10 * Math.log10(levelsDbA.reduce((sum, l) => sum + Math.pow(10, l / 10), 0));
}

export function assessMcs020a(assessment: Mcs020aAssessment): Mcs020aResult {
  const limitDbA = MCS020A_RULESET.limitDbA;
  const issues: string[] = [];
  const base = { rulesetId: MCS020A_RULESET.id, limitDbA, caveat: PERMITTED_DEVELOPMENT_CAVEAT };

  if (assessment.rulesetId !== MCS020A_RULESET.id) {
    return {
      ...base, status: 'Verification required', positions: [], worstLpDbA: null,
      issues: [`Assessment was recorded under ${assessment.rulesetId}; it must be re-assessed under ${MCS020A_RULESET.document} Issue ${MCS020A_RULESET.issue}.`],
    };
  }
  if (assessment.heatPumps.length === 0) issues.push('No heat pump entered.');
  if (assessment.positions.length === 0) {
    issues.push('No assessment positions entered. Step 2: include every potentially affected door or window to a habitable room of a neighbouring property, on all sides and all floors.');
  }

  let blocked = false;
  let unverified = false;
  const unitById = new Map(assessment.heatPumps.map((hp) => [hp.id, hp]));

  for (const hp of assessment.heatPumps) {
    if (hp.soundPowerLwDbA == null || !Number.isFinite(hp.soundPowerLwDbA)) {
      issues.push(`${hp.label}: no sound power level (MANUFACTURER_VERIFICATION_REQUIRED).`);
      blocked = true;
    }
    if (hp.isLowNoiseModeValue) {
      issues.push(`${hp.label}: Step 3 — the 'low noise mode' sound power level shall not be used.`);
      blocked = true;
    }
    if (hp.soundPowerSource !== 'manufacturer-data') {
      issues.push(`${hp.label}: sound power is from the illustrative catalogue, not verified manufacturer data (MANUFACTURER_VERIFICATION_REQUIRED).`);
      unverified = true;
    }
    if (hp.reflectiveSurfaces > MCS020A_RULESET.maxReflectiveSurfaces) {
      issues.push(`${hp.label}: ${hp.reflectiveSurfaces} reflecting surfaces within 1 m — Step 4: more than three will not meet MCS 020 a).`);
    } else if (directivityFromSurfaces(hp.reflectiveSurfaces) == null) {
      issues.push(`${hp.label}: enter the number of reflecting surfaces within 1 m (1–3, the ground counts).`);
      blocked = true;
    }
  }
  const tooManySurfaces = assessment.heatPumps.some((hp) => hp.reflectiveSurfaces > MCS020A_RULESET.maxReflectiveSurfaces);

  const positions: Mcs020aPositionResult[] = [];
  for (const position of assessment.positions) {
    const paths: Mcs020aPathResult[] = [];
    for (const hp of assessment.heatPumps) {
      const path = position.paths.find((p) => p.heatPumpId === hp.id);
      if (!path) {
        issues.push(`${position.label}: no distance/barrier entered for ${hp.label}.`);
        blocked = true;
        continue;
      }
      const q = directivityFromSurfaces(hp.reflectiveSurfaces);
      const distanceM = roundTo01(path.distanceM);
      if (!(distanceM > 0)) {
        issues.push(`${position.label}: distance to ${hp.label} must be greater than 0 m.`);
        blocked = true;
        continue;
      }
      if (q == null || hp.soundPowerLwDbA == null) continue;
      const barrierAttenuationDb = BARRIER_ATTENUATION_DB[path.barrierType][path.view];
      paths.push({ heatPumpId: hp.id, directivityQ: q, distanceM, barrierAttenuationDb, lpDbA: soundPressureAt(hp.soundPowerLwDbA, q, distanceM, barrierAttenuationDb) });
    }
    for (const path of position.paths) {
      if (!unitById.has(path.heatPumpId)) issues.push(`${position.label}: refers to a heat pump that is not in this assessment.`);
    }
    if (paths.length > 0) {
      const lpDbA = roundTo01(combineLevels(paths.map((p) => p.lpDbA)));
      positions.push({ positionId: position.id, label: position.label, paths, lpDbA, withinLimit: lpDbA <= limitDbA });
    }
  }

  const worstLpDbA = positions.length > 0 ? Math.max(...positions.map((p) => p.lpDbA)) : null;
  const anyExceeds = positions.some((p) => !p.withinLimit) || tooManySurfaces;
  for (const p of positions) if (!p.withinLimit) issues.push(`${p.label}: ${p.lpDbA.toFixed(1)} dB(A) exceeds ${limitDbA.toFixed(1)} dB(A).`);

  let status: Mcs020aStatus;
  if (assessment.heatPumps.length === 0 || assessment.positions.length === 0) status = 'Evidence missing';
  else if (anyExceeds) status = 'Exceeds limit';
  else if (blocked) status = 'Blocked';
  else if (unverified) status = 'Verification required';
  else status = 'Ready for competent review';

  return { ...base, status, positions, worstLpDbA, issues };
}

/**
 * Starting assessment for a design that has none yet (including designs
 * saved before this module existed). Sound power comes from the
 * illustrative catalogue, so it is marked unverified until the engineer
 * enters the manufacturer's figure and its evidence reference. A position
 * migrated from the legacy estimate keeps its distance but takes the
 * conservative "no barrier, full view" until confirmed.
 */
export function seedMcs020aAssessment(args: {
  unitCount: number;
  catalogueSoundPowerLwDbA: number | null;
  legacy?: { mountingPosition: 'free' | 'wall' | 'corner'; distanceToNeighbourM: number };
}): Mcs020aAssessment {
  const surfaces = args.legacy ? { free: 1, wall: 2, corner: 3 }[args.legacy.mountingPosition] : 1;
  const heatPumps: Mcs020aHeatPump[] = Array.from({ length: Math.max(1, args.unitCount) }, (_, i) => ({
    id: `hp${i + 1}`,
    label: `Heat pump ${i + 1}`,
    soundPowerLwDbA: args.catalogueSoundPowerLwDbA,
    soundPowerSource: 'catalogue-unverified',
    isLowNoiseModeValue: false,
    reflectiveSurfaces: surfaces,
  }));
  const positions: Mcs020aPosition[] = args.legacy && args.legacy.distanceToNeighbourM > 0
    ? [{
        id: 'pos1',
        label: 'Nearest neighbouring window (migrated — confirm position, distance and barrier)',
        paths: heatPumps.map((hp) => ({ heatPumpId: hp.id, distanceM: args.legacy!.distanceToNeighbourM, barrierType: 'none' as const, view: 'full-view' as const })),
      }]
    : [];
  return { rulesetId: MCS020A_RULESET.id, heatPumps, positions };
}
