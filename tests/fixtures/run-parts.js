// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One change set with every form of core 1.62.0 (P-753): round bends in one piece and as a fitting, a transition, a tee, a cut, a wall's
 * frame, repeated bars, stirrups, a drawn room and an element from another file; and that other file. For the checks that IfcOpenShell
 * writes them and that both of the app's readers draw them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/run-parts', ['tests/fixtures/small-ifc'], (small) => {
    /** The other file: a boiler with a type whose form it takes through a map. */
    function library(name = 'pannor.ifc') {
      const m = small.start({ name });
      const it = m.add('IFCAXIS2PLACEMENT3D(#1,$,$)'); const shape = m.box(0.6, 0.5, 1);
      const map = m.add(`IFCREPRESENTATIONMAP(#${it},#${shape - 1})`);
      const target = m.add(`IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#${m.add('IFCCARTESIANPOINT((0.,0.,0.))')},$,$)`);
      const mapped = m.add(`IFCSHAPEREPRESENTATION(#3,'Body','MappedRepresentation',(#${m.add(`IFCMAPPEDITEM(#${map},#${target})`)}))`);
      const type = m.add(`IFCBOILERTYPE('${m.G()}',$,'Panna 24',$,$,$,(#${map}),$,$,.WATER.)`);
      const boiler = m.add(`IFCBOILER('${m.G()}',$,'Panna 24 kW',$,$,#${m.place(5, 5, 0)},#${m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${mapped}))`)},$,.WATER.)`);
      m.add(`IFCRELDEFINESBYTYPE('${m.G()}',$,$,$,(#${boiler}),#${type})`);
      m.properties([boiler], 'Pset_ManufacturerTypeInformation', { Manufacturer: "IFCLABEL('Provbolaget')" });
      m.contain(m.storeys[0], [boiler]);
      return m;
    }
    /** The names of the elements made, by class: what the checks look for in the file. */
    const MADE = { IFCPIPEFITTING: ['Böj', 'Dimensionsändring', 'T-rör'], IFCMEMBER: ['Stud', 'Top plate', 'Bottom plate'], IFCPIPESEGMENT: ['Runt', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D1'], IFCDUCTSEGMENT: ['Kant'], IFCREINFORCINGBAR: ['Järn', 'Ensam', 'Byglar'], IFCSPACE: ['101'], IFCBOILER: ['P1'], IFCBEAM: ['Balk'] };
    /**
     * The steps, one call each. @param {(tool: string, args: any) => string} call gives the ref made @param {string} source the other file's dataset
     */
    function steps(call, source) {
      const round = (r) => ({ profile: 'circle_hollow', radius: r, wall: 0.003 });
      const run = (cls, name, profile, path, bend) => call('create_element', { storey: 'Plan 1', ifc_class: cls, name, shape: Object.assign({}, profile, { path }, bend ? { bend } : {}), ports: { system_type: cls === 'IfcDuctSegment' ? 'VENTILATION' : 'HEATING' } });
      run('IfcPipeSegment', 'Runt', round(0.05), [[0, 10, 2], [3, 10, 2], [3, 12, 2], [5, 14, 3]], 0.2);
      run('IfcDuctSegment', 'Kant', { profile: 'rectangle_hollow', x: 0.4, y: 0.2, wall: 0.001 }, [[8, 10, 2], [11, 10, 2], [11, 13, 2]], 0.4);
      const bend = [run('IfcPipeSegment', 'A1', round(0.05), [[0, 16, 2], [3, 16, 2]]), run('IfcPipeSegment', 'A2', round(0.05), [[3, 16, 2], [3, 19, 2]])];
      call('create_fitting', { kind: 'bend', segments: bend, radius: 0.15, name: 'Böj' });
      const other = [run('IfcPipeSegment', 'B1', round(0.05), [[8, 16, 2], [10, 16, 2]]), run('IfcPipeSegment', 'B2', round(0.03), [[10, 16, 2], [12, 16, 2]])];
      call('create_fitting', { kind: 'transition', segments: other, length: 0.2, name: 'Dimensionsändring' });
      const tee = [run('IfcPipeSegment', 'C1', round(0.05), [[0, 22, 2], [4, 22, 2]]), run('IfcPipeSegment', 'C2', round(0.03), [[2, 22, 2], [2, 24, 2]])];
      call('create_fitting', { kind: 'tee', segments: tee, name: 'T-rör' });
      call('split_segment', { id: run('IfcPipeSegment', 'D1', round(0.05), [[8, 22, 2], [12, 22, 2]]), at: 1.5 });
      const wall = call('create_wall', { storey: 'Plan 1', start: [0, 0], end: [6, 0], thickness: 0.145, height: 2.7, name: 'YV1' });
      call('create_wall_framing', { id: wall, spacing: 0.6, thickness: 0.045, material: 'C24', material_category: 'wood', name: 'Stomme' });
      call('create_reinforcing_bar', { storey: 'Plan 1', path: [[0, 5, 0.35], [0, 5, 0.05], [4, 5, 0.05], [4, 5, 0.35]], diameter: 0.016, mark: 'A1', count: 3, spacing: 0.1, direction: [0, 1, 0], material: 'B500B', name: 'Järn' });
      call('create_reinforcing_bar', { storey: 'Plan 1', path: [[0, 7, 0.05], [2, 7, 0.05], [2, 8, 0.05]], diameter: 0.012, name: 'Ensam' });
      const beam = call('create_element', { storey: 'Plan 1', ifc_class: 'IfcBeam', name: 'Balk', at: [8, 5], z: 0, shape: { profile: 'rectangle', x: 0.3, y: 0.5, depth: 4, along: 'x' } });
      call('create_stirrups', { id: beam, spacing: 0.2, diameter: 0.008, cover: 0.03, mark: 'B1', material: 'B500B', name: 'Byglar' });
      call('create_spatial', { ifc_class: 'IfcSpace', parent: 'Plan 1', name: '101', long_name: 'Kök', outline: [[1, 1], [5, 1], [5, 4], [3, 4], [3, 3], [1, 3]], height: 2.4 });
      call('append_element', { library: source, element: 'Panna 24 kW', storey: 'Plan 1', at: [15, 5], z: 0.2, rotation: 90, name: 'P1' });
    }
    return { library, steps, MADE };
  });
})();
