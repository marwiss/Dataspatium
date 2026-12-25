// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * IFC's 50 structures (P-97, B-187): the patterns of classes and objectified relationships (IfcRel*) that together express one kind
 * of information, such as the spatial structure or the material layers of an element. The list and the way a relationship is drawn,
 * a node of its own with a line per attribute named after it and the inverse attributes that point back, come from
 * IFC-Schema-Viewer (src/structures.js and structureGraph in src/graph/elements.js at 857dd96, the same copyright holder), where
 * they are drawn from the schema; here they are drawn from a model's records.
 *
 * The worker part runs after data/ifc-step's in the worker of Poster, whose source begins with IFClite's schema tables, and answers
 * two questions about a file it holds: which structures the file has, with their number of relationships (or records), and one
 * structure as a graph. A relationship that many structures share (IfcRelAggregates, IfcRelAssignsToGroup …) belongs to a structure
 * when its relating side is one of the structure's classes. Pure: no DOM and no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumIfcStructuresWorker() {
    'use strict';
    var S = self.IfcStepGraph;
    // The relationships that several structures share: they belong to one when the relating side does.
    var SHARED = { IFCRELAGGREGATES: 1, IFCRELNESTS: 1, IFCRELASSIGNSTOGROUP: 1, IFCRELASSIGNSTOGROUPBYFACTOR: 1, IFCRELASSIGNSTOCONTROL: 1, IFCRELASSOCIATESMATERIAL: 1, IFCRELDEFINESBYPROPERTIES: 1 };
    var ROOTS = 200; // alike records without a referrer, before they are one group

    /** The schema as the structures need it: per class in upper case its supertypes (itself first), and its attributes. */
    function schemaOf(schema) {
      if (schema.structures) return schema.structures;
      var entity = {}; var type = {}; var up = {};
      schema.meta.entities.forEach(function (e) { entity[e.name.toUpperCase()] = e; });
      schema.meta.types.forEach(function (x) { type[x.name.toUpperCase()] = x; });
      var out = {
        entity: entity,
        up: function (key) {
          if (up[key]) return up[key];
          var list = []; for (var e = entity[key]; e; e = e.supertype ? entity[e.supertype.toUpperCase()] : null) list.push(e.name.toUpperCase());
          return (up[key] = list);
        },
        /** The entities a name stands for: itself, or the members of a SELECT. */
        members: function (name, seen) {
          var key = name.toUpperCase(); seen = seen || {};
          if (entity[key]) return [key];
          if (!type[key] || type[key].kind !== 'select' || seen[key]) return [];
          seen[key] = 1;
          return type[key].items.reduce(function (list, x) { return list.concat(out.members(x, seen)); }, []);
        },
        /** A class's attributes in STEP order: [{name, optional}]. */
        attrs: function (key) {
          var e = entity[key]; if (!e) return [];
          if (!e.allAttributes) Object.defineProperty(e, 'allAttributes', { value: (e.supertype ? out.attrs(e.supertype.toUpperCase()) : []).concat(e.attributes) });
          return e.allAttributes;
        },
        /** The inverse attributes of class `to` that point back at attribute `attr` of class `from`. */
        inverses: function (from, attr, to) {
          var family = out.up(from);
          return out.up(to).reduce(function (list, k) {
            (entity[k].inverse || []).forEach(function (v) { if (v.forAttribute === attr && family.indexOf(v.entity.toUpperCase()) >= 0) list.push(v.name); });
            return list;
          }, []);
        },
      };
      Object.defineProperty(schema, 'structures', { value: out });
      return out;
    }
    /** Per entity type of the file: whether it is a relationship and whether it is one of the other classes of a structure. */
    function membersOf(h, spec, X) {
      var rel = []; var obj = []; var from = []; var names = [];
      spec.names.forEach(function (n) { names = names.concat(X.members(n)); });
      var isRel = function (k) { return X.up(k).indexOf('IFCRELATIONSHIP') >= 0; };
      var rels = names.filter(isRel); var objs = names.filter(function (k) { return !isRel(k); });
      h.f.typeNames.forEach(function (n, t) {
        var family = X.up(n);
        rel[t] = rels.some(function (k) { return family.indexOf(k) >= 0; });
        obj[t] = objs.some(function (k) { return family.indexOf(k) >= 0; });
        from[t] = spec.from ? family.indexOf(spec.from) >= 0 : obj[t];
      });
      return { rel: rel, obj: obj, from: from, hasRels: rels.length > 0, hasObjs: spec.names.some(function (n) { return !/^IfcRel/.test(n); }), tree: spec.tree ? spec.tree.toUpperCase() : null, shared: spec.shared || [], parts: spec.parts || [] };
    }
    /** A record's references: [{to: index, attr, position}], those to records the file lacks left out. */
    function refsOf(h, k, X) {
      var f = h.f; var attrs = X.attrs(f.typeNames[f.types[k]]); var out = [];
      S.argsOf(f, k).forEach(function (v, i) {
        var a = attrs[i]; if (!a) return;
        // A typed value that holds references (IFCPROPERTYSETDEFINITIONSET((#1,#2))) is its list.
        if (v && v.t !== undefined) v = v.v;
        S.refs(v).forEach(function (r) { var j = S.indexOfId(f, r.ref); if (j >= 0) out.push({ to: j, attr: a, position: r.position }); });
      });
      return out;
    }
    /** Whether a relationship's record belongs to a structure. */
    function belongs(h, k, M, X) {
      var f = h.f; var n = f.typeNames[f.types[k]];
      if (!M.rel[f.types[k]]) return false;
      if (!M.hasObjs || (!SHARED[n] && M.shared.indexOf(n) < 0)) return true;
      return refsOf(h, k, X).some(function (r) { var t = f.types[r.to]; return /^Relating/.test(r.attr.name) && M.obj[t] && M.parts.indexOf(f.typeNames[t]) < 0; });
    }
    /**
     * Whether a reference is an edge of a structure (`structure`, for Poster): from one of its relationships, or between two records
     * of its classes. The answers are kept per relationship.
     */
    function edgeTest(h, spec, schema) {
      var X = schemaOf(schema); var M = membersOf(h, spec, X); var f = h.f; var known = {};
      return function (from, to) {
        if (M.obj[f.types[from]] && M.obj[f.types[to]]) return true;
        return known[from] === undefined ? (known[from] = belongs(h, from, M, X)) : known[from];
      };
    }
    /** The structures the file has: [{id, count}], counted in relationships, or in records (classes in a hierarchy) where they have none. */
    function presentOf(h, specs, X) {
      var f = h.f;
      return specs.map(function (spec) {
        var M = membersOf(h, spec, X); var count = 0;
        if (M.tree) f.typeNames.forEach(function (n, t) { if (f.typeCounts[t] && X.up(n).indexOf(M.tree) >= 0) count++; });
        else if (!M.hasRels) f.typeNames.forEach(function (_n, t) { if (M.from[t]) count += f.typeCounts[t]; });
        else {
          for (var k = 0; k < f.count; k++) if (M.rel[f.types[k]] && belongs(h, k, M, X)) count++;
        }
        return { id: spec.id, count: count };
      }).filter(function (x) { return x.count > 0; });
    }
    /** The classes in the file below one class, with their supertypes up to it: a node per class with the number of its records. */
    function treeOf(h, top, X, g) {
      var f = h.f; var total = {}; var order = [];
      f.typeNames.forEach(function (n, t) {
        if (!f.typeCounts[t]) return;
        var up = X.up(n); var at = up.indexOf(top);
        if (at < 0) return;
        up.slice(0, at + 1).forEach(function (k) { if (!total[k]) { total[k] = 0; order.push(k); } total[k] += f.typeCounts[t]; });
      });
      order.sort(function (a, b) { return X.up(a).length - X.up(b).length || (a < b ? -1 : 1); });
      order.forEach(function (k) {
        var e = X.entity[k];
        if (!g.put({ id: 'c:' + k, c: e.name, n: '', count: total[k], cls: 1, abs: e.abstract ? 1 : 0 })) return;
        if (k !== top) g.link('c:' + e.supertype.toUpperCase(), 'c:' + k, '', { sub: 1 });
      });
      return g.result({});
    }
    /**
     * One structure as a graph: its relationships as nodes (`rel`), a line per attribute to what it points at, named after the attribute
     * and its inverses, and the attributes between the records of its classes; an optional attribute's line has `o`. A structure
     * without relationships (geometry, placement …) is drawn from `ids` when there are any, otherwise from its records that no other
     * refers to. More than GROUP alike under one node are a group until it is opened, the elements to `reveal` (and their relationships)
     * drawn beside it.
     */
    function graphOf(h, msg, X) {
      var f = h.f; var spec = msg.spec; var M = membersOf(h, spec, X); var g = S.builder(msg.limit);
      if (M.tree) return treeOf(h, M.tree, X, g);
      var open = {}; (msg.open || []).forEach(function (k) { open[k] = 1; });
      var reveal = {}; (msg.reveal || []).forEach(function (id) { reveal[id] = 1; });
      var queue = [];
      var node = function (k) {
        var id = String(f.ids[k]);
        if (g.nodes[id]) return id;
        var n = S.node(f, k); var e = X.entity[f.typeNames[f.types[k]]];
        if (e) n.c = e.name;
        if (M.rel[f.types[k]]) n.rel = 1;
        if (!g.put(n)) return null;
        queue.push(k);
        return id;
      };
      /** The edges from one node to its targets, alike ones (the same attribute and class) as a group. */
      var draw = function (k, refs) {
        var me = String(f.ids[k]); var by = {}; var order = [];
        refs.forEach(function (r) { var gk = 'k:' + me + ':' + r.attr.name + ':' + f.typeNames[f.types[r.to]]; if (!by[gk]) { by[gk] = []; order.push(gk); } by[gk].push(r); });
        order.forEach(function (gk) {
          var list = by[gk]; var a = list[0].attr; var target = f.typeNames[f.types[list[0].to]];
          var inv = X.inverses(f.typeNames[f.types[k]], a.name, target);
          var type = a.name + (inv.length ? ' · ' + inv.join(', ') : ''); var extra = a.optional ? { o: 1 } : null;
          if (list.length > S.GROUP && !open[gk]) {
            // The element to reveal is drawn beside the group of the rest.
            var rest = list.filter(function (r) { return !reveal[f.ids[r.to]]; });
            if (g.put({ id: gk, c: X.entity[target] ? X.entity[target].name : target, n: '', count: rest.length, group: 1, can: 1 })) g.link(me, gk, type, extra);
            list = list.filter(function (r) { return reveal[f.ids[r.to]]; });
          }
          list.forEach(function (r) { var id = node(r.to); if (id) g.link(me, id, type, extra); });
        });
      };
      /** The records the graph begins with, alike ones as a group. */
      var begin = function (list) {
        var by = {}; var order = [];
        list.forEach(function (k) { var gk = 'k::' + f.typeNames[f.types[k]]; if (!by[gk]) { by[gk] = []; order.push(gk); } by[gk].push(k); });
        order.forEach(function (gk) {
          var all = by[gk]; var name = gk.slice(3);
          if (all.length > ROOTS && !open[gk]) {
            var shown = all.filter(function (k) { return reveal[f.ids[k]] || (M.rel[f.types[k]] && refsOf(h, k, X).some(function (r) { return reveal[f.ids[r.to]]; })); });
            g.put({ id: gk, c: X.entity[name] ? X.entity[name].name : name, n: '', count: all.length - shown.length, group: 1, can: 1 });
            all = shown;
          }
          all.forEach(node);
        });
      };
      var k; var first = [];
      if (M.hasRels) { for (k = 0; k < f.count; k++) if (M.rel[f.types[k]] && belongs(h, k, M, X)) first.push(k); } else {
        first = (msg.ids || []).map(function (id) { return S.indexOfId(f, id); }).filter(function (x) { return x >= 0; });
        if (!first.length) {
          var ix = S.index(h);
          for (k = 0; k < f.count; k++) {
            if (!M.from[f.types[k]]) continue;
            var own = false;
            for (var x = ix.inStart[k]; x < ix.inStart[k + 1] && !own; x++) own = M.from[f.types[ix.from[x]]];
            if (!own) first.push(k);
          }
        }
      }
      begin(first);
      for (var q = 0; q < queue.length && !g.capped; q++) {
        var at = queue[q]; var isRel = M.rel[f.types[at]];
        draw(at, refsOf(h, at, X).filter(function (r) { return isRel ? r.attr.name !== 'OwnerHistory' : M.obj[f.types[r.to]]; }));
      }
      return g.result({ structure: spec.id });
    }
    S.edgeTest = edgeTest;
    S.optional = function (schema, cls, attr) { return schemaOf(schema).attrs(cls).some(function (a) { return a.name === attr && a.optional; }); };
    /** The answer to a question of the structures: `gifcs` which the file has, `gifc` one as a graph. */
    S.answer = function (h, msg, schema) {
      var X = schemaOf(schema);
      return msg.type === 'gifcs' ? { present: presentOf(h, msg.specs, X) } : graphOf(h, msg, X);
    };
  }

  D.define('data/ifc-structures', [], () => {
    /**
     * Per structure: its id, its group, its classes and relationships, and what else is special to it: `tree` the class whose
     * hierarchy it is, `from` the class it is drawn from, `shared` another relationship that belongs by its relating side, `parts`
     * the classes that make no relationship belong. @type {Array<[string, string, string, object?]>}
     */
    const TABLE = [
      // decomposition
      ['spatial-structure', 'decomposition', 'IfcProject IfcSpatialStructureElement IfcRelAggregates'],
      ['infrastructure', 'decomposition', 'IfcFacility IfcFacilityPart IfcRelAggregates'],
      ['aggregation', 'decomposition', 'IfcRelAggregates IfcObjectDefinition'],
      ['nesting', 'decomposition', 'IfcRelNests IfcObjectDefinition'],
      ['openings', 'decomposition', 'IfcRelVoidsElement IfcOpeningElement IfcFeatureElementSubtraction IfcElement'],
      ['fillings', 'decomposition', 'IfcRelFillsElement IfcOpeningElement IfcDoor IfcWindow IfcRelVoidsElement'],
      ['alignment', 'decomposition', 'IfcAlignment IfcAlignmentHorizontal IfcAlignmentVertical IfcAlignmentCant IfcAlignmentSegment IfcAlignmentParameterSegment IfcRelNests'],
      // membership
      ['spatial-containment', 'membership', 'IfcRelContainedInSpatialStructure IfcElement IfcBuildingStorey'],
      ['spatial-reference', 'membership', 'IfcRelReferencedInSpatialStructure IfcElement IfcBuildingStorey'],
      ['groups', 'membership', 'IfcGroup IfcRelAssignsToGroup'],
      ['systems', 'membership', 'IfcSystem IfcDistributionSystem IfcDistributionCircuit IfcRelAssignsToGroup IfcRelServicesBuildings'],
      ['building-systems', 'membership', 'IfcBuildingSystem IfcBuiltSystem IfcSystem IfcRelAssignsToGroup IfcRelServicesBuildings'],
      ['zones', 'membership', 'IfcZone IfcSpatialZone IfcSpace IfcRelAssignsToGroup IfcRelReferencedInSpatialStructure', { shared: ['IFCRELREFERENCEDINSPATIALSTRUCTURE'] }],
      ['tasks', 'membership', 'IfcTask IfcTaskType IfcRelAssignsToProcess IfcRelNests'],
      ['schedules', 'membership', 'IfcWorkPlan IfcWorkSchedule IfcTask IfcTaskTime IfcRelSequence IfcLagTime IfcRelAssignsToControl'],
      ['processes', 'membership', 'IfcProcess IfcRelAssignsToProcess'],
      ['resources', 'membership', 'IfcResource IfcConstructionResource IfcRelAssignsToResource'],
      ['costs', 'membership', 'IfcCostSchedule IfcCostItem IfcCostValue IfcRelAssignsToControl IfcRelNests'],
      ['controls', 'membership', 'IfcControl IfcRelAssignsToControl'],
      ['actors', 'membership', 'IfcActor IfcOccupant IfcActorSelect IfcPerson IfcOrganization IfcPersonAndOrganization IfcActorRole IfcRelAssignsToActor'],
      ['assignments', 'membership', 'IfcRelAssigns'],
      ['structural-analysis', 'membership', 'IfcStructuralAnalysisModel IfcStructuralItem IfcStructuralMember IfcStructuralConnection IfcRelConnectsStructuralMember IfcRelAssignsToGroup'],
      ['loads', 'membership', 'IfcStructuralLoadGroup IfcStructuralLoadCase IfcStructuralAction IfcStructuralActivity IfcStructuralLoad IfcRelAssignsToGroup IfcRelConnectsStructuralActivity'],
      ['results', 'membership', 'IfcStructuralResultGroup IfcStructuralReaction IfcStructuralLoadGroup IfcStructuralAnalysisModel IfcRelAssignsToGroup'],
      // network
      ['connections', 'network', 'IfcRelConnectsElements IfcRelConnectsPathElements IfcRelConnectsWithRealizingElements IfcElement IfcConnectionGeometry'],
      ['ports', 'network', 'IfcPort IfcDistributionPort IfcRelConnectsPorts IfcRelConnectsPortToElement IfcRelNests IfcDistributionElement'],
      ['space-boundaries', 'network', 'IfcRelSpaceBoundary IfcRelSpaceBoundary1stLevel IfcRelSpaceBoundary2ndLevel IfcSpace IfcElement IfcConnectionGeometry'],
      // definition
      ['types', 'definition', 'IfcRelDefinesByType IfcTypeObject IfcTypeProduct IfcElementType IfcObject'],
      ['properties', 'definition', 'IfcRelDefinesByProperties IfcPropertySetDefinition IfcPropertySet IfcProperty IfcSimpleProperty IfcTypeObject'],
      ['quantities', 'definition', 'IfcRelDefinesByProperties IfcElementQuantity IfcPhysicalQuantity IfcPhysicalSimpleQuantity'],
      ['definitions', 'definition', 'IfcRelDefines'],
      ['declarations', 'definition', 'IfcRelDeclares IfcContext IfcProject IfcProjectLibrary'],
      // association
      ['materials', 'association', 'IfcRelAssociatesMaterial IfcMaterialSelect IfcMaterialDefinition IfcMaterial IfcMaterialList'],
      ['material-layers', 'association', 'IfcMaterialLayerSetUsage IfcMaterialLayerSet IfcMaterialLayer IfcMaterial IfcRelAssociatesMaterial', { parts: ['IFCMATERIAL'] }],
      ['material-profiles', 'association', 'IfcMaterialProfileSetUsage IfcMaterialProfileSet IfcMaterialProfile IfcProfileDef IfcMaterial IfcRelAssociatesMaterial', { parts: ['IFCMATERIAL'] }],
      ['material-constituents', 'association', 'IfcMaterialConstituentSet IfcMaterialConstituent IfcMaterial IfcRelAssociatesMaterial', { parts: ['IFCMATERIAL'] }],
      ['classification', 'association', 'IfcRelAssociatesClassification IfcClassification IfcClassificationReference IfcClassificationSelect IfcClassificationReferenceSelect'],
      ['documents', 'association', 'IfcRelAssociatesDocument IfcDocumentInformation IfcDocumentReference IfcDocumentInformationRelationship IfcDocumentSelect'],
      ['libraries', 'association', 'IfcRelAssociatesLibrary IfcLibraryInformation IfcLibraryReference IfcLibrarySelect'],
      ['associations', 'association', 'IfcRelAssociates'],
      ['constraints', 'association', 'IfcRelAssociatesConstraint IfcConstraint IfcObjective IfcMetric'],
      // shape
      ['geometry', 'shape', 'IfcProduct IfcProductRepresentation IfcProductDefinitionShape IfcRepresentation IfcShapeRepresentation IfcRepresentationItem IfcRepresentationMap IfcMappedItem', { from: 'IFCPRODUCT' }],
      ['placement', 'shape', 'IfcProduct IfcObjectPlacement IfcLocalPlacement IfcGridPlacement IfcLinearPlacement IfcAxis2Placement IfcAxis2Placement3D IfcAxis2Placement2D IfcCartesianPoint IfcDirection', { from: 'IFCPRODUCT' }],
      ['georeferencing', 'shape', 'IfcGeometricRepresentationContext IfcCoordinateOperation IfcMapConversion IfcMapConversionScaled IfcRigidOperation IfcCoordinateReferenceSystem IfcProjectedCRS IfcGeographicCRS', { from: 'IFCCOORDINATEOPERATION' }],
      ['topology', 'shape', 'IfcTopologicalRepresentationItem IfcVertex IfcVertexPoint IfcEdge IfcOrientedEdge IfcLoop IfcEdgeLoop IfcFace IfcFaceBound IfcConnectedFaceSet IfcClosedShell IfcCartesianPoint', { from: 'IFCTOPOLOGICALREPRESENTATIONITEM' }],
      ['presentation', 'shape', 'IfcStyledItem IfcPresentationStyle IfcSurfaceStyle IfcSurfaceStyleRendering IfcCurveStyle IfcColourRgb IfcRepresentationItem', { from: 'IFCSTYLEDITEM' }],
      ['representation-contexts', 'shape', 'IfcContext IfcRepresentationContext IfcGeometricRepresentationContext IfcGeometricRepresentationSubContext IfcRepresentation'],
      // classes
      ['objects', 'classes', 'IfcObject IfcProduct IfcElement', { tree: 'IfcObject' }],
      ['inheritance', 'classes', 'IfcRoot IfcObjectDefinition', { tree: 'IfcRoot' }],
      ['relationships', 'classes', 'IfcRelationship'],
    ];
    /** The groups in the order of a menu: the five kinds of data/model-structure, then the shape and the classes. */
    const GROUPS = ['decomposition', 'membership', 'network', 'definition', 'association', 'shape', 'classes'];
    const STRUCTURES = TABLE.map(([id, group, names, more]) => Object.assign({ id, group, names: names.split(' ') }, more || {}));
    const byId = (id) => STRUCTURES.find((s) => s.id === id) || null;
    /** The name of a structure. @param {string} id */
    const label = (id) => D.t('model.ifcstructure.' + id);
    /** The name of a group. @param {string} id */
    const groupLabel = (id) => D.t((id === 'shape' || id === 'classes' ? 'model.ifcstructure.group.' : 'model.structure.kind.') + id);
    return { STRUCTURES, GROUPS, byId, label, groupLabel, workerSource: () => D.workers.functionSource(dataspatiumIfcStructuresWorker) };
  });
})();
