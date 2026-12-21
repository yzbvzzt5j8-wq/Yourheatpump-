import { describe, it, expect } from 'vitest';
import {
  ARRANGEMENT_SCHEMATIC_VERSION,
  buildArrangementSchematic,
  checkContinuous,
  checkDhwUpstream,
  trunkOrder,
  type ArrangementSchematicOptions,
} from './arrangementSchematic';
import type { HydraulicTopology, ValveArrangement } from '../../types/hydraulics';
import { getArrangementInfo } from '../../data/arrangements';

const ALL_TOPOLOGIES: HydraulicTopology[] = [
  'direct', 'volumiser', '2-pipe-buffer', '4-pipe-buffer', 'low-loss-header',
  'plate-hx', 'mixed-rads-ufh', 'bivalent-direct', 'bivalent-separated',
];
const ALL_VALVES: ValveArrangement[] = ['none', '3-port-diverter', 's-plan', 's-plan-plus', 'y-plan', 'custom'];
const BIVALENT = { boilerType: 'system' as const, boilerMaxFlowTempC: 50, boilerServesDhw: false, switchoverTempC: 0 };

function opts(topology: HydraulicTopology, extra: Partial<ArrangementSchematicOptions> = {}): ArrangementSchematicOptions {
  return {
    topology,
    valveArrangement: 's-plan',
    bivalent: topology.startsWith('bivalent') ? BIVALENT : undefined,
    hasCylinder: true,
    volumiserFitted: false,
    ...extra,
  };
}

describe(`arrangement schematic v${ARRANGEMENT_SCHEMATIC_VERSION}`, () => {
  it('records its version on every schematic', () => {
    expect(buildArrangementSchematic(opts('direct')).version).toBe(ARRANGEMENT_SCHEMATIC_VERSION);
  });

  describe('every topology × valve arrangement × cylinder/volumiser traces continuously and keeps DHW upstream', () => {
    const cases = ALL_TOPOLOGIES.flatMap((t) => ALL_VALVES.flatMap((v) =>
      [true, false].flatMap((hasCylinder) => [true, false].map((volumiserFitted) => [t, v, hasCylinder, volumiserFitted] as const))));
    it.each(cases)('%s / %s / cylinder=%s / volumiser=%s', (topology, valveArrangement, hasCylinder, volumiserFitted) => {
      const schematic = buildArrangementSchematic(opts(topology, { valveArrangement, hasCylinder, volumiserFitted }));
      expect(checkContinuous(schematic)).toEqual({ continuous: true, unreachable: [] });
      expect(checkDhwUpstream(schematic).ok).toBe(true);
      const trunk = trunkOrder(schematic);
      expect(trunk[0]).toBe('hp');
      expect(trunk[trunk.length - 1]).toBe('circuits');
    });
  });

  describe('DHW take-off', () => {
    it('is the first trunk node after the heat pump, ahead of any separation device', () => {
      const trunk = trunkOrder(buildArrangementSchematic(opts('4-pipe-buffer')));
      expect(trunk.indexOf('dhw-valve')).toBe(1);
      expect(trunk.indexOf('dhw-valve')).toBeLessThan(trunk.indexOf('separation'));
    });
    it('the cylinder is a branch off the DHW valve, not on the heating trunk', () => {
      const schematic = buildArrangementSchematic(opts('direct'));
      expect(schematic.edges).toContainEqual({ from: 'dhw-valve', to: 'cylinder', kind: 'branch' });
      expect(trunkOrder(schematic)).not.toContain('cylinder');
    });
    it('is omitted with its safety devices when the design has no cylinder', () => {
      const schematic = buildArrangementSchematic(opts('direct', { hasCylinder: false }));
      expect(schematic.nodes.some((n) => n.id === 'cylinder' || n.id === 'dhw-valve')).toBe(false);
      expect(schematic.safetyComponents.some((c) => c.id === 'cylinder-safety')).toBe(false);
    });
    it('the upstream check fails if DHW is moved downstream of a buffer', () => {
      const schematic = buildArrangementSchematic(opts('4-pipe-buffer'));
      // Re-wire the trunk: hp -> separation -> dhw-valve -> ...
      const trunk = trunkOrder(schematic).filter((id) => id !== 'dhw-valve');
      trunk.splice(trunk.indexOf('separation') + 1, 0, 'dhw-valve');
      schematic.edges = [
        ...schematic.edges.filter((e) => e.kind === 'branch'),
        ...trunk.slice(0, -1).map((from, i) => ({ from, to: trunk[i + 1], kind: 'flow-return' as const })),
      ];
      expect(checkDhwUpstream(schematic).ok).toBe(false);
    });
  });

  describe('volume and separation are separate decisions', () => {
    it('the volumiser topology draws a volumiser and no separation device', () => {
      const schematic = buildArrangementSchematic(opts('volumiser'));
      expect(schematic.nodes.find((n) => n.id === 'volumiser')?.role).toBe('volume');
      expect(schematic.nodes.some((n) => n.role === 'separation')).toBe(false);
    });
    it('a 2-pipe series buffer adds volume but is not separation and has no secondary pump', () => {
      const schematic = buildArrangementSchematic(opts('2-pipe-buffer'));
      expect(getArrangementInfo('2-pipe-buffer').hasSeparation).toBe(false);
      expect(schematic.nodes.find((n) => n.id === 'buffer-2pipe')?.role).toBe('volume');
      expect(schematic.nodes.some((n) => n.role === 'separation' || n.role === 'secondary-pump')).toBe(false);
    });
    it('a fitted volumiser is drawn on any topology', () => {
      const schematic = buildArrangementSchematic(opts('direct', { volumiserFitted: true }));
      expect(trunkOrder(schematic)).toContain('volumiser');
    });
    it.each(['4-pipe-buffer', 'low-loss-header', 'plate-hx', 'bivalent-separated'] as const)(
      '%s draws a separation device followed by a secondary pump',
      (topology) => {
        const trunk = trunkOrder(buildArrangementSchematic(opts(topology)));
        expect(trunk.indexOf('secondary-pump')).toBe(trunk.indexOf('separation') + 1);
      },
    );
  });

  it('mixed radiators + UFH draws the UFH blending valve', () => {
    expect(trunkOrder(buildArrangementSchematic(opts('mixed-rads-ufh')))).toContain('ufh-blending');
  });

  describe('the continuity check is not vacuous', () => {
    it('detects a dangling node with no edge at all', () => {
      const schematic = buildArrangementSchematic(opts('direct'));
      schematic.nodes.push({ id: 'orphan', label: 'Orphan node', role: 'volume' });
      const result = checkContinuous(schematic);
      expect(result.continuous).toBe(false);
      expect(result.unreachable).toContain('orphan');
    });
    it('detects a trunk that stops short of the heating circuits', () => {
      const schematic = buildArrangementSchematic(opts('direct'));
      schematic.edges = schematic.edges.filter((e) => e.to !== 'circuits');
      expect(checkContinuous(schematic).continuous).toBe(false);
    });
  });

  describe('bypass', () => {
    it('is not added when there is no valve arrangement to close a zone against', () => {
      const schematic = buildArrangementSchematic(opts('direct', { valveArrangement: 'none' }));
      expect(schematic.safetyComponents.some((c) => c.id === 'bypass')).toBe(false);
    });
    it('is present wherever zones can close', () => {
      const schematic = buildArrangementSchematic(opts('direct'));
      expect(schematic.safetyComponents.some((c) => c.id === 'bypass')).toBe(true);
    });
  });

  describe('bivalent', () => {
    it('records an NRV and the boiler pump as safety components', () => {
      const schematic = buildArrangementSchematic(opts('bivalent-direct'));
      expect(schematic.safetyComponents.some((c) => c.id === 'nrv')).toBe(true);
      expect(schematic.safetyComponents.some((c) => c.id === 'boiler-pump')).toBe(true);
    });
    it('a separated system joins the boiler at the separation device', () => {
      const schematic = buildArrangementSchematic(opts('bivalent-separated'));
      expect(schematic.edges).toContainEqual({ from: 'separation', to: 'boiler', kind: 'branch' });
    });
  });
});
