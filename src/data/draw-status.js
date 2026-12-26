// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The status that what is drawn gets (P-2545): chosen once in Rita, new, existing, to be demolished or temporary, and given to everything drawn
 * until another is chosen. It is written as Status in IFC's own common set (Pset_WallCommon, Pset_DoorCommon …) and only for the classes that
 * have it there: the lists below are the classes of IfcElement without it, read out of IFC's own property set templates (IfcOpenShell 0.9.0,
 * 2026-12-25). The choice is kept with the model's dataset as `_meta.drawStatus`, a viewing aid that an undo keeps; the file never has it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/draw-status', ['data/datasets'], (datasets) => {
    const KEY = 'drawStatus';
    /** What can be chosen, of IFC's PEnum_ElementStatus. */
    const STATUSES = ['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY'];
    const set = (/** @type {string} */ names) => new Set(names.split(' ').map((x) => 'IFC' + x.toUpperCase()));
    /** The classes that have no Status in either version. */
    const NEITHER = 'DistributionControlElement DistributionElement DistributionFlowElement EnergyConversionDevice FlowController FlowFitting FlowMovingDevice FlowSegment FlowStorageDevice FlowTerminal FlowTreatmentDevice FurnishingElement GeographicElement ProjectionElement SurfaceFeature SystemFurnitureElement VirtualElement VoidingFeature';
    const WITHOUT = {
      IFC4: set(NEITHER),
      IFC4X3: set(NEITHER + ' Actuator Bearing BuiltElement CaissonFoundation ConveyorSegment Course DeepFoundation DistributionBoard EarthworksCut EarthworksElement EarthworksFill ElectricDistributionBoard ElectricFlowTreatmentDevice Kerb LiquidTerminal MooringDevice NavigationElement Rail ReinforcedSoil Signal TrackElement Vehicle'),
    };
    /** What lies in a model but is no element: it has no Status. */
    const NO_ELEMENT = /^IFC(SPACE$|SPATIAL|ZONE|SITE|BUILDING$|BUILDINGSTOREY|FACILITY|ROAD|RAILWAY|BRIDGE|MARINE|TUNNEL|GRID|ANNOTATION|ALIGNMENT|REFERENT|LINEAR|GROUP|SYSTEM|DISTRIBUTIONSYSTEM|PORT|DISTRIBUTIONPORT|STRUCTURAL|TASK|PROXY$|PRODUCT|OBJECT|TYPE)|(TYPE|STYLE)$/;
    /** Whether the schema has Status in its common sets at all. @param {string} schema */
    const offered = (schema) => !/^IFC2X/i.test(String(schema || ''));
    /** Whether elements of a class have Status. @param {string} cls @param {string} [schema] */
    function takes(cls, schema = '') {
      const c = String(cls || '').toUpperCase();
      if (!/^IFC[A-Z0-9]+$/.test(c) || !offered(schema) || NO_ELEMENT.test(c)) return false;
      return !(/^IFC4($|_|X1|X2)/i.test(schema) ? WITHOUT.IFC4 : WITHOUT.IFC4X3).has(c);
    }
    /** The steps that take the status themselves. */
    const OWN = ['create_wall', 'create_slab', 'create_roof', 'create_dormer', 'create_existing_building'];
    /** The class of what other steps make, where it is always the same. */
    const MAKES = /** @type {Record<string, string>} */ ({ create_opening: 'IfcDoor', create_slab_opening: 'IfcOpeningElement', create_footings: 'IfcFooting', create_coverings: 'IfcCovering', create_reinforcing_bar: 'IfcReinforcingBar', create_stirrups: 'IfcReinforcingBar' });
    const COPIES = ['copy_elements', 'array_elements', 'array_along'];
    const given = (/** @type {any} */ v) => v !== null && v !== undefined && v !== '';
    /** The classes a step makes, [] when it makes no element or they are not known. @param {string} name @param {any} args @param {(id: any) => string} typeOf @returns {string[]} */
    function classes(name, args, typeOf) {
      const a = args || {};
      if (name === 'create_element') return [String(a.ifc_class || '')];
      if (name === 'create_elements') return (Array.isArray(a.items) ? a.items : []).flatMap((/** @type {any} */ x) => classes(String(a.operation || ''), Object.assign({}, a.common, x), typeOf));
      // A fitting is of its segments' kind: a pipe's an IfcPipeFitting.
      if (name === 'create_fitting') return (Array.isArray(a.segments) ? a.segments : []).slice(0, 1).map((/** @type {any} */ x) => String(typeOf(x) || '').replace(/Segment$/i, 'Fitting'));
      // A run's segments and then its bends; its two end ports have no status.
      if (name === 'create_run') { const cls = String(a.ifc_class || ''); return Array.isArray(a.path) && a.path.length > 2 ? [cls, cls.replace(/Segment$/i, 'Fitting')] : [cls]; }
      if (COPIES.includes(name)) return (Array.isArray(a.ids) ? a.ids : [a.id]).map((/** @type {any} */ x) => String(typeOf(x) || ''));
      return MAKES[name] ? [String(a.ifc_class || MAKES[name])] : [];
    }
    const MADE = /** @type {Record<string, string>} */ ({ create_wall: 'IfcWall', create_slab: 'IfcSlab', create_roof: 'IfcRoof', create_dormer: 'IfcRoof' });
    /** The class of an element, one that a step makes too. @param {any} id @param {any[]} ops the change set's steps @param {(id: any) => string} typeOf @returns {string} */
    function classOf(id, ops, typeOf) {
      const op = typeof id === 'string' ? ops.find((x) => x.ref === id || (x.refs || []).includes(id)) : null; if (!op) return String(typeOf(id) || '');
      if (op.tool === 'create_opening') return op.fill === 'door' ? 'IfcDoor' : op.fill === 'window' ? 'IfcWindow' : 'IfcOpeningElement';
      if (MADE[op.tool]) return MADE[op.tool];
      if (op.tool === 'create_run') { const i = op.refs.indexOf(id); const cls = String(op.ifc_class); return i > op.refs.length - 3 ? 'IfcDistributionPort' : i < op.path.length - 1 ? cls : cls.replace(/Segment$/i, 'Fitting'); }
      const list = classes(op.tool, op, (x) => (x === id ? '' : classOf(x, ops, typeOf))); return list[op.refs ? op.refs.indexOf(id) % list.length : 0] || String(typeOf(id) || '');
    }
    /** A step with the status chosen where the step itself takes one and has none. @param {string} name @param {any} args @param {{status: string, schema: string}} at */
    function stepArgs(name, args, at) {
      if (!at.status || !offered(at.schema)) return args;
      if (name === 'create_elements' && args && OWN.includes(args.operation)) return Object.assign({}, args, { common: stepArgs(args.operation, args.common || {}, at) });
      return OWN.includes(name) && !given((args || {}).status) ? Object.assign({}, args, { status: at.status }) : args;
    }
    /**
     * The set_status step that follows one just made, null when it needs none: it takes the status itself, or something it made has no such property.
     * @param {string} name @param {any} args @param {{ref?: string, refs?: string[], error?: any}} out what the step answered with
     * @param {{status: string, schema: string, typeOf: (id: any) => string}} at @returns {{ids: string[], status: string}|null}
     */
    function follow(name, args, out, at) {
      if (!at.status || !out || out.error) return null;
      const ids = out.refs && out.refs.length ? (name === 'create_run' ? out.refs.slice(0, -2) : out.refs) : out.ref ? [out.ref] : [];
      const made = ids.length ? classes(name, args, at.typeOf) : [];
      return made.length && made.every((c) => takes(c, at.schema)) ? { ids: ids.slice(), status: at.status } : null;
    }
    const clean = (/** @type {any} */ v) => (STATUSES.includes(v) ? String(v) : '');
    /** The status chosen in a model, '' for none. @param {string} id @returns {Promise<string>} */
    const of = async (id) => clean((await datasets.ensureOpen(id)).meta[KEY]);
    /** @param {string} id @param {string} status '' for none */
    const keep = async (id, status) => { await datasets.updateMeta(id, { [KEY]: clean(status) }, { quiet: true, later: true }); };
    return { STATUSES, OWN, KEY, offered, takes, classes, classOf, stepArgs, follow, of, keep };
  });
})();
