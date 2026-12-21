import type { MountingPosition } from '../calc/sound';
import type { Mcs020aAssessment } from '../calc/mcs020a';

export interface HeatPumpSelection {
  /** References a HeatPumpModel.id in data/heatPumps.ts */
  modelId: string;
  /** The manufacturer's published configuration this design uses (e.g. a specific output setting). */
  publishedConfigurationId: string;
  outputAtDesignConditionsW: number;
  isHybrid: boolean;
  /** Only used when isHybrid is true. */
  hybridOutputAt55FlowW?: number;
  supplementaryHeaterKw?: number;
  unitCount: number;
}

export interface DhwDesign {
  cylinderVolumeL: number;
  designTempC: number; // 55C per MIS 3005 cl. 4.2.4
  pasteurisationCycleEnabled: boolean;
  heatExchangerSpecRef: string;
  diverterValveType: '3-port' | 'none';
}

export interface SoundAssessment {
  /**
   * Legacy single-position estimate fields. Kept unchanged so designs
   * saved before the MCS 020 a) assessment was added still show what was
   * entered; they are never used to produce a pass.
   */
  mountingPosition: MountingPosition;
  distanceToNeighbourM: number;
  lineOfSightBroken: boolean;
  /** MCS 020 a) assessment (positions, units, barriers), stamped with the ruleset it was made under. */
  mcs020a?: Mcs020aAssessment;
}

export interface DesignConditions {
  flowTempC: number;
  returnTempC: number;
}

export interface Design {
  id: string;
  jobId: string;
  surveyId: string;
  designConditions: DesignConditions;
  heatPump: HeatPumpSelection;
  dhw: DhwDesign;
  sound: SoundAssessment;
  createdAt: string;
  updatedAt: string;
}
