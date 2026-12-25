// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where a class has its PredefinedType among a STEP record's attributes. It is mostly the first after Tag, but not always: an
 * element assembly and a furniture type have AssemblyPlace there, an IfcVirtualElement has its Tag where an annotation has its
 * PredefinedType, and IFC2X3's proxy has a CompositionType. So the place comes from here and is never sought as "the first enumeration".
 * tests/ifc-places.test.js holds it against the schema for every class of IFC2X3, IFC4 and IFC 4.3.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * Also in data/ifc-step's worker, without outer references. @param {string} cls in capitals @param {boolean} [old] the file is IFC2X3
   * @returns {number} from 0; -1 where the class has none. IFC2X3's ShapeType, BarRole and the like, which became PredefinedType, count as it.
   */
  function dataspatiumPredefinedPlace(cls, old) {
    var c = cls.slice(3);
    if (/^(SITE|BUILDING|BUILDINGSTOREY|FACILITY|FACILITYPART|STRUCTURALPOINT(ACTION|REACTION))$|STYLE$/.test(c)) return -1;
    if (old && /^(BUILDINGELEMENTPROXY|FURNITURETYPE|STRUCTURAL\w*ACTION(VARYING)?)$/.test(c)) return -1;
    if (old && c === 'COSTSCHEDULE') return 12;
    if (old && c === 'PROCEDURE') return 6;
    if (c === 'SERVICELIFEFACTOR') return 4;
    if (/^((BUILDING|BUILT)SYSTEM|INVENTORY|STRUCTURAL(ANALYSISMODEL|LOADGROUP|LOADCASE))$/.test(c)) return 5;
    if (/^(ACTIONREQUEST|COSTITEM|COSTSCHEDULE|DISTRIBUTIONCIRCUIT|DISTRIBUTIONSYSTEM|OCCUPANT|PERMIT|PROJECTORDER(RECORD)?)$/.test(c)) return 6;
    if (/^(ALIGNMENT|ANNOTATION|EVENT|PERFORMANCEHISTORY|PROCEDURE|REFERENT|STRUCTURAL(CURVE|SURFACE)MEMBER(VARYING)?)$/.test(c)) return 7;
    if (/^(SPACE|ELEMENTASSEMBLY|TENDON|TENDONANCHOR|TENDONCONDUIT|BRIDGE|ROAD|RAILWAY|MARINEFACILITY|TUNNEL|STRUCTURAL(CURVE|SURFACE)REACTION)$/.test(c)) return 9;
    if (/^((DOOR|WINDOW)(STANDARDCASE)?|FURNITURETYPE|GRID|MECHANICALFASTENER|(BRIDGE|ROAD|RAILWAY|MARINE|TUNNEL)PART|FACILITYPARTCOMMON|(CONSTRUCTION(EQUIPMENT|MATERIAL|PRODUCT)|CREW|LABOR|SUBCONTRACT)RESOURCE)$/.test(c)) return 10;
    if (/^STRUCTURAL(CURVE|LINEAR|PLANAR|SURFACE)ACTION$|RESOURCETYPE$/.test(c)) return 11;
    if (/^(REINFORCINGBAR|STAIRFLIGHT|TASK)$/.test(c)) return 12;
    if (/^WORK(PLAN|SCHEDULE)$/.test(c)) return 13;
    if (c === 'REINFORCINGMESH') return 17;
    return /TYPE$/.test(c) ? 9 : 8;
  }

  D.define('data/ifc-places', [], () => ({
    predefined: dataspatiumPredefinedPlace,
    /** A record's PredefinedType, null where it has or says none. @param {string} cls in capitals @param {any[]} args as argsOf of analysis/schedule reads them @param {boolean} [old] */
    predefinedOf: (cls, args, old) => { const at = dataspatiumPredefinedPlace(cls, old); const v = at < 0 ? null : args[at]; return v && v.e !== undefined && !/^[TFU]$/.test(v.e) ? String(v.e) : null; },
    source: `${dataspatiumPredefinedPlace.toString()}\n`,
  }));
})();
