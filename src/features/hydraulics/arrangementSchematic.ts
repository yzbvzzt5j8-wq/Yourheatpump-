/**
 * Arrangement schematic: the topology/plant diagram (unit, DHW take-off,
 * volume and separation devices, valve arrangement, safety/commissioning
 * components, bivalent boiler) — distinct from the pipework sketch
 * (features/hydraulics/pipeworkSketch.ts), which is the live single-line
 * drawing of the user's own circuits.
 *
 * The trunk is drawn as a flow-and-return pair from the heat pump to the
 * heating circuits. Side connections (cylinder, bivalent boiler) are
 * branches off a named trunk node.
 *
 * Hydraulic separation and additional water volume are separate decisions
 * (project brief, "Hydraulics"): a volumiser or 2-pipe series buffer adds
 * volume without separating; a 4-pipe buffer, low loss header or plate HX
 * separates (and needs a secondary pump). The schematic keeps those apart
 * and the checks below assert it in code rather than leaving it to be
 * eyeballed.
 *
 * Schematic version is recorded so a saved report can say which drawing
 * rules produced it.
 */
import type { HydraulicTopology, ValveArrangement, BivalentSettings } from '../../types/hydraulics';
import { getArrangementInfo } from '../../data/arrangements';

export const ARRANGEMENT_SCHEMATIC_VERSION = '2.0.0';

export type SchematicNodeRole =
  | 'heat-pump'
  | 'dhw-valve'
  | 'cylinder'
  | 'volume'
  | 'separation'
  | 'secondary-pump'
  | 'blending'
  | 'valves'
  | 'circuits'
  | 'boiler';

export interface SchematicNode {
  id: string;
  label: string;
  role: SchematicNodeRole;
}

export interface SchematicEdge {
  from: string;
  to: string;
  /** 'flow-return' edges form the trunk and are drawn as a pair; 'branch' is a side connection (cylinder, boiler). */
  kind: 'flow-return' | 'branch';
}

export interface SafetyComponent {
  id: string;
  label: string;
  /** Node this component attaches to. */
  attachesTo: string;
}

export interface ArrangementSchematic {
  version: string;
  nodes: SchematicNode[];
  edges: SchematicEdge[];
  safetyComponents: SafetyComponent[];
}

export interface ArrangementSchematicOptions {
  topology: HydraulicTopology;
  valveArrangement: ValveArrangement;
  bivalent?: BivalentSettings;
  /** True when the design includes a heat-pump cylinder (cylinder volume > 0). */
  hasCylinder: boolean;
  /** True when the engineer has chosen to fit a volumiser (independent of topology). */
  volumiserFitted: boolean;
}

const PRIMARY_COMPONENTS: SafetyComponent[] = [
  { id: 'filter', label: 'Filter / magnetic filter', attachesTo: 'hp' },
  { id: 'expansion', label: 'Expansion vessel', attachesTo: 'hp' },
  { id: 'prv', label: 'Pressure relief valve', attachesTo: 'hp' },
  { id: 'gauge', label: 'Pressure gauge', attachesTo: 'hp' },
  { id: 'aav', label: 'Automatic air vent', attachesTo: 'hp' },
  { id: 'drain', label: 'Drain cock', attachesTo: 'hp' },
  { id: 'flow-setter', label: 'Flow setter / flow meter', attachesTo: 'hp' },
  { id: 'sensors', label: 'Flow/return sensors', attachesTo: 'hp' },
];

const DHW_VALVE_LABEL: Record<ValveArrangement, string> = {
  none: 'DHW take-off (valve not specified)',
  '3-port-diverter': 'DHW 3-port diverter',
  's-plan': 'DHW zone valve (S-plan)',
  's-plan-plus': 'DHW zone valve (S-plan Plus)',
  'y-plan': 'Y-plan mid-position valve',
  custom: 'DHW valve (custom)',
};

const HEATING_VALVE_LABEL: Record<ValveArrangement, string> = {
  none: 'No heating zone valves',
  '3-port-diverter': 'Heating port of diverter',
  's-plan': 'Heating zone valves (S-plan)',
  's-plan-plus': 'Heating zone valves (S-plan Plus)',
  'y-plan': 'Heating port of Y-plan',
  custom: 'Heating valves (custom)',
};

const SEPARATION_LABEL: Partial<Record<HydraulicTopology, string>> = {
  '4-pipe-buffer': '4-port buffer — hydraulic separation',
  'low-loss-header': 'Low loss header — hydraulic separation',
  'plate-hx': 'Plate heat exchanger — fluid separation',
  'bivalent-separated': 'Buffer / LLH — separates heat pump and boiler',
};

export function buildArrangementSchematic(options: ArrangementSchematicOptions): ArrangementSchematic {
  const { topology, valveArrangement, bivalent, hasCylinder, volumiserFitted } = options;
  const info = getArrangementInfo(topology);
  const nodes: SchematicNode[] = [{ id: 'hp', label: 'Heat pump', role: 'heat-pump' }];
  const edges: SchematicEdge[] = [];
  const safetyComponents: SafetyComponent[] = [...PRIMARY_COMPONENTS];

  let last = 'hp';
  const addTrunk = (node: SchematicNode) => {
    nodes.push(node);
    edges.push({ from: last, to: node.id, kind: 'flow-return' });
    last = node.id;
  };

  // DHW is taken off the primary, UPSTREAM of any separation or volume
  // device, so the cylinder sees full primary temperature.
  if (hasCylinder) {
    addTrunk({ id: 'dhw-valve', label: DHW_VALVE_LABEL[valveArrangement], role: 'dhw-valve' });
    nodes.push({ id: 'cylinder', label: 'Cylinder', role: 'cylinder' });
    edges.push({ from: 'dhw-valve', to: 'cylinder', kind: 'branch' });
    safetyComponents.push({
      id: 'cylinder-safety',
      label: 'Cylinder safety devices (per cylinder manufacturer)',
      attachesTo: 'cylinder',
    });
  }

  // Additional volume — never separation. A volumiser is added when the
  // topology is 'volumiser' OR the engineer has fitted one; a 2-pipe buffer
  // is in series and likewise adds volume only.
  if (topology === 'volumiser' || volumiserFitted) {
    addTrunk({ id: 'volumiser', label: 'Volumiser (series, adds volume)', role: 'volume' });
  }
  if (topology === '2-pipe-buffer') {
    addTrunk({ id: 'buffer-2pipe', label: '2-port buffer in series — volume only, not separation', role: 'volume' });
  }

  if (info.hasSeparation) {
    addTrunk({ id: 'separation', label: SEPARATION_LABEL[topology] ?? 'Separation device', role: 'separation' });
    if (info.requiresSecondaryPump) {
      addTrunk({ id: 'secondary-pump', label: 'Secondary pump', role: 'secondary-pump' });
    }
  }

  addTrunk({ id: 'valves', label: HEATING_VALVE_LABEL[valveArrangement], role: 'valves' });

  if (topology === 'mixed-rads-ufh') {
    addTrunk({ id: 'ufh-blending', label: 'UFH manifold blending valve + pump', role: 'blending' });
  }

  addTrunk({ id: 'circuits', label: 'Heating circuits', role: 'circuits' });

  // Bypass only where zones can close against the heat pump.
  if (valveArrangement !== 'none') {
    safetyComponents.push({ id: 'bypass', label: 'Automatic bypass (or always-open circuit)', attachesTo: 'valves' });
  }

  if (bivalent) {
    nodes.push({ id: 'boiler', label: `Boiler (${bivalent.boilerType}, max ${bivalent.boilerMaxFlowTempC}°C)`, role: 'boiler' });
    // A separated bivalent system joins at the separation device; a direct
    // one joins the heating trunk downstream of the heat pump.
    const boilerJoinsAt = info.hasSeparation ? 'separation' : 'valves';
    edges.push({ from: boilerJoinsAt, to: 'boiler', kind: 'branch' });
    safetyComponents.push({ id: 'nrv', label: 'NRV on boiler flow', attachesTo: 'boiler' });
    safetyComponents.push({ id: 'boiler-pump', label: 'Heat-only boiler pump (return)', attachesTo: 'boiler' });
  }

  return { version: ARRANGEMENT_SCHEMATIC_VERSION, nodes, edges, safetyComponents };
}

/** Trunk node ids in order from the heat pump to the heating circuits. */
export function trunkOrder(schematic: ArrangementSchematic): string[] {
  const next = new Map<string, string>();
  for (const e of schematic.edges) if (e.kind === 'flow-return') next.set(e.from, e.to);
  const order = ['hp'];
  const seen = new Set(order);
  let cursor = next.get('hp');
  while (cursor && !seen.has(cursor)) {
    order.push(cursor);
    seen.add(cursor);
    cursor = next.get(cursor);
  }
  return order;
}

/**
 * Confirms the schematic traces continuously from the heat pump outlet to
 * the heating circuits and back: the trunk runs unbroken from 'hp' to
 * 'circuits', and every node — trunk or branch — is reachable from 'hp'.
 */
export function checkContinuous(schematic: ArrangementSchematic): { continuous: boolean; unreachable: string[] } {
  const adjacency = new Map<string, string[]>();
  for (const node of schematic.nodes) adjacency.set(node.id, []);
  for (const edge of schematic.edges) {
    adjacency.get(edge.from)?.push(edge.to);
    adjacency.get(edge.to)?.push(edge.from);
  }

  const visited = new Set<string>();
  const queue = ['hp'];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const neighbour of adjacency.get(current) ?? []) queue.push(neighbour);
  }

  const unreachable = schematic.nodes.map((n) => n.id).filter((id) => !visited.has(id));
  const trunk = trunkOrder(schematic);
  const trunkReachesCircuits = trunk[trunk.length - 1] === 'circuits';
  if (!trunkReachesCircuits && !unreachable.includes('circuits')) unreachable.push('circuits');
  return { continuous: unreachable.length === 0, unreachable };
}

/** Rule check: the DHW take-off sits on the trunk before any separation or volume device. */
export function checkDhwUpstream(schematic: ArrangementSchematic): { ok: boolean; reason?: string } {
  const trunk = trunkOrder(schematic);
  const dhwIndex = trunk.indexOf('dhw-valve');
  if (dhwIndex === -1) return { ok: true };
  const roleOf = new Map(schematic.nodes.map((n) => [n.id, n.role]));
  const firstDevice = trunk.findIndex((id) => roleOf.get(id) === 'separation' || roleOf.get(id) === 'volume');
  if (firstDevice !== -1 && firstDevice < dhwIndex) {
    return { ok: false, reason: 'DHW take-off is downstream of a buffer, header or volumiser.' };
  }
  return { ok: true };
}
