// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building model saved as an IFC5 graph (P-809, tier Experimentell): the model's own IFC file goes out through the app's IFCX
 * (io/exporters/ifcx: a base with the structure and the rooms, and a layer per party or discipline) and in again as a dataset of the
 * kind "ifcx" (io/importers/ifcx-graph). The model and its versions are left as they are. An object's path in the graph is the UUID
 * that its GlobalId compresses, so the GlobalId follows; the new dataset's source has the model's name, its file with the SHA-256, its
 * schema and version, and what did not follow.
 *
 * What does not follow is counted before anything is saved (`losses`), out of the entities the model dataset keeps, each with why (P-881):
 * what the alpha format has no form for, as far as the app knows it, what the app's writer leaves out of it, and what the file itself
 * has wrong. Every entity with a GlobalId is either written or counted. What
 * the dataset does not keep (drawing layers, textures, symbols) cannot be counted, and the words say so.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifcx-from-model', ['data/datasets', 'platform/tier'], (datasets, tier) => {
    const TOOL = 'model:ifcx';
    const t = (k, p) => D.t(k, p);
    /** What is lost, in the order it is said. */
    const KEYS = ['shapes', 'plans', 'relations', 'documents', 'addresses', 'layers', 'attributes', 'values', 'types', 'typeparts', 'holes', 'aside', 'groups', 'bounds', 'history', 'other', 'guids', 'twins'];
    /** Why: the format has no form for it (P-896: its published schemas have no key for an address, a profile or a layer's offsets), or the file has it wrong; else the app leaves it out. */
    const WHY = { shapes: 'form', plans: 'form', relations: 'form', documents: 'form', addresses: 'form', layers: 'form', typeparts: 'form', guids: 'file', twins: 'file' };
    /** The relationships that IFCX's children, inherits, attributes and shapes say. */
    const CARRIED = new Set(['IfcRelAggregates', 'IfcRelNests', 'IfcRelContainedInSpatialStructure', 'IfcRelDefinesByType', 'IfcRelDefinesByProperties', 'IfcRelAssociatesMaterial', 'IfcRelAssociatesClassification', 'IfcRelVoidsElement', 'IfcRelFillsElement'].map((x) => x.toUpperCase()));
    /** Rooted classes that are written, or that the lines above them count. */
    const WRITTEN = /^IFC(PROJECT|GRID|PROPERTYSET|ELEMENTQUANTITY)$/;
    const HOLES = /^IFC(OPENING|VOIDING)/;
    /** A port with its element is written under it, with its connections (engines/ifcx-more); one without is left out. */
    const ASIDE = /^IFC(ANNOTATION|VIRTUALELEMENT|DISTRIBUTIONPORT|PORT)/;
    const GROUPS = /^IFC(GROUP|ZONE|ASSET|INVENTORY|STRUCTURAL(ANALYSISMODEL|LOADGROUP|LOADCASE|RESULTGROUP)|\w*(SYSTEM|CIRCUIT))$/;
    const PLANS = /^IFC(TASK|WORKPLAN|WORKSCHEDULE|WORKCALENDAR|PROCEDURE|EVENT|COSTITEM|COSTSCHEDULE|ACTOR|OCCUPANT|PERMIT|PROJECTORDER|ACTIONREQUEST|PERFORMANCEHISTORY|\w+RESOURCE)$/;
    /** Not rooted, whatever the first text of them looks like. */
    const KEPT = /^IFC(PROPERTY(?!SET$|SETTEMPLATE$)|QUANTITY|PHYSICALCOMPLEXQUANTITY|COMPLEXPROPERTY$|MATERIAL|CLASSIFICATION|SIUNIT|CONVERSIONBASEDUNIT|UNITASSIGNMENT|MEASUREWITHUNIT|DOCUMENT)/;
    const MANY = /^IFC(PROPERTY(ENUMERATEDVALUE|LISTVALUE|BOUNDEDVALUE|TABLEVALUE|REFERENCEVALUE)|COMPLEXPROPERTY|PHYSICALCOMPLEXQUANTITY)$/;
    /** Whether an attribute says something: no reference, no list without items, and not NOTDEFINED. */
    const says = (v) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && (v.r !== undefined || /^(T|F|U|NOTDEFINED)$/.test(String(v.e))));
    /** IFC's own spelling of classes that data/ifc-step's word list does not split right, as they are named here. */
    const NAMES = new Map(('IfcRelReferencedInSpatialStructure IfcRelSpaceBoundary2ndLevel IfcRelConnectsPathElements IfcRelConnectsPorts IfcRelCoversBldgElements IfcRelCoversSpaces IfcRelServicesBuildings IfcRelInterferesElements IfcDocumentInformation '
      + 'IfcDocumentReference IfcPropertyTableValue IfcSimplePropertyTemplate IfcWorkPlan IfcWorkSchedule IfcWorkCalendar IfcCostItem IfcCostSchedule IfcConstructionMaterialResource IfcConstructionEquipmentResource IfcConstructionProductResource '
      + 'IfcLaborResource IfcCrewResource IfcSubContractResource IfcStructuralAnalysisModel IfcTaskType IfcVoidingFeature IfcInventory').split(' ').map((x) => [x.toUpperCase(), x]));
    const nameOf = (typ) => NAMES.get(String(typ).toUpperCase()) || String(typ);
    /** The most classes named on a line. */
    const MOST = 6;

    /** @typedef {{key: string, why: string, n: number, classes: Array<[string, number]>}} Loss */
    /** Whether a row of a model dataset becomes a node (io/exporters/ifcx). */
    const isNode = (typ) => { const u = String(typ).toUpperCase(); return !HOLES.test(u) && !ASIDE.test(u) && u !== 'IFCGRID'; };

    /**
     * What an IFC5 graph of a model will not have, counted. @param {string} modelId
     * @returns {Promise<{objects: number, lost: Loss[]}>} objects the elements, rooms and spatial parts that become nodes, the project not counted
     */
    async function losses(modelId) {
      await D.ensure(['model', 'step']);
      const { engine } = await datasets.ensureOpen(modelId);
      const all = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const step = D.require('data/ifc-step'); const schedule = D.require('analysis/schedule'); const more = D.require('engines/ifcx-more');
      const found = new Map(KEYS.map((k) => [k, new Map()]));
      const add = (key, typ, n = 1) => { const m = found.get(key); const name = nameOf(typ); m.set(name, (m.get(name) || 0) + n); };
      const ref = (v) => (v && typeof v === 'object' && v.r !== undefined ? v.r : null);

      /** An object with more attributes of its own than the writer takes: after Tag or LongName, but for the kind, how a spatial part is composed and what engines/ifcx-more writes; an address is a reference, counted apart. */
      const further = (typ, a) => {
        const u = String(typ).toUpperCase(); const kind = more.placeOf(u); const known = /TYPE$/.test(u) || more.SPATIAL.test(u) ? 8 : -1;
        if (a.some((v, i) => i > 6 && i !== kind && i !== known && !more.carried(u, i) && !(i === 7 && typeof v === 'string') && says(v))) add('attributes', typ);
        if (more.SPATIAL.test(u) && a.some((v, i) => i > 8 && ref(v) !== null)) add('addresses', typ);
      };
      const seen = new Set(); let objects = 0; const mine = new Set(); const rooms = new Set(); const parts = new Set();
      for (let from = -1; ;) {
        const rows = await all(`select d.id, d.guid, d.typ, e.attribut from data d left join _entities e on e.id = d.id where d.id > ${from} order by d.id limit 1000`);
        if (!rows.length) break;
        from = Number(rows[rows.length - 1][0]);
        for (const [id, guid, typ, text] of rows) {
          mine.add(String(typ).toUpperCase());
          if (!isNode(typ)) continue;
          if (!guid || seen.has(guid)) { add('twins', typ); continue; }
          seen.add(guid); objects++; if (/^IfcSpace$/i.test(typ)) rooms.add(Number(id)); else if (!more.SPATIAL.test(String(typ).toUpperCase())) parts.add(Number(id));
          if (!step.uuidOf(guid)) add('guids', typ);
          const a = schedule.argsOf(String(text || ''));
          if (ref(a[1]) !== null) add('history', typ);
          if (ref(a[6]) !== null) add('shapes', typ);
          further(typ, a);
        }
        await new Promise((r) => setTimeout(r, 0));
      }
      // What a type is made of: IFC5's alpha has no place for it, since whatever lies under a type is inherited by each that has it (P-2637).
      const within = new Map(); for (const [text] of await all("select attribut from _entities where upper(typ) in ('IFCRELAGGREGATES', 'IFCRELNESTS')")) { const a = schedule.argsOf(String(text || '')); const up = ref(a[4]); within.set(up, (within.get(up) || []).concat((Array.isArray(a[5]) ? a[5] : []).map(ref))); }
      const inTypes = new Map();
      if (within.size) for (const [id] of await all("select id from _entities where upper(typ) like 'IFC%TYPE' or upper(typ) like 'IFC%STYLE'")) for (let open = (within.get(Number(id)) || []).slice(); open.length;) { const x = open.pop(); if (inTypes.has(x)) continue; inTypes.set(x, ''); open = open.concat(within.get(x) || []); }
      const asideOf = new Map(); const held = Array.from(inTypes.keys());
      for (let i = 0; i < held.length; i += 500) for (const [typ] of await all(`select typ from _entities where id in (${held.slice(i, i + 500).join(',')})`)) { add('typeparts', typ); asideOf.set(typ, (asideOf.get(typ) || 0) + 1); }
      const used = new Set((await all("select attribut from _entities where upper(typ) = 'IFCRELDEFINESBYTYPE'")).map(([x]) => ref(schedule.argsOf(String(x || ''))[5])));
      // The types without an occurrence: one by one, since the others are written with the elements that have them.
      for (const [id, typ, text] of await all("select id, typ, attribut from _entities where (upper(typ) like 'IFC%TYPE' or upper(typ) like 'IFC%STYLE') and upper(typ) not like 'IFCREL%' and substr(attribut, 1, 1) = '''' and substr(attribut, 24, 1) = ''''")) if (used.has(Number(id))) further(typ, schedule.argsOf(String(text || ''))); else add('types', typ);
      // The ports, and the connections between two that are written and that nothing else realises.
      const net = more.networkOf((await all("select id, upper(typ), attribut from _entities where upper(typ) in ('IFCDISTRIBUTIONPORT', 'IFCRELNESTS', 'IFCRELCONNECTSPORTTOELEMENT', 'IFCRELCONNECTSPORTS') order by id")).map((r) => [Number(r[0]), String(r[1]), schedule.argsOf(String(r[2] || ''))]));
      const kept = new Set();
      for (const p of net.ports.values()) {
        if (!p.guid || seen.has(p.guid)) add('twins', 'IfcDistributionPort'); else if (!parts.has(p.owner)) add('aside', 'IfcDistributionPort'); else { kept.add(p); if (!step.uuidOf(p.guid)) add('guids', 'IfcDistributionPort'); }
        if (p.guid) seen.add(p.guid);
      }
      for (const c of net.connections) if (!kept.has(c.a) || !kept.has(c.b) || c.a === c.b || c.over !== null) add('relations', 'IfcRelConnectsPorts');
      // The groups that are written: a membership in another kind is a relationship that is lost.
      const groups = new Set();
      for (const [id, typ] of await all("select id, typ from _entities where upper(typ) in ('" + Array.from(more.GROUPS.keys()).join("','") + "')")) groups.add(Number(id));
      for (const [text] of await all("select attribut from _entities where upper(typ) = 'IFCRELASSIGNSTOGROUP'")) if (!groups.has(ref(schedule.argsOf(String(text || ''))[6]))) add('relations', 'IfcRelAssignsToGroup');
      // A boundary of a room is written without its surface and the boundaries it belongs with, and only to an element that is written.
      for (const [typ, text] of await all("select typ, attribut from _entities where upper(typ) like 'IFCRELSPACEBOUNDARY%'")) { const a = schedule.argsOf(String(text || '')); if (!rooms.has(ref(a[4])) || !parts.has(ref(a[5])) || [6, 9, 10].some((i) => ref(a[i]) !== null)) add('bounds', typ); }
      for (const [typ, all0, rooted0] of await all("select typ, count(*), sum(substr(attribut, 1, 1) = '''' and substr(attribut, 24, 1) = '''') from _entities group by typ")) {
        const n = all0 - (asideOf.get(typ) || 0); const rooted = rooted0 - (asideOf.get(typ) || 0); if (n < 1) continue; const u = String(typ).toUpperCase();
        if (HOLES.test(u)) { add('holes', typ, n); continue; }
        if (more.NETWORK.test(u)) continue;
        if (ASIDE.test(u)) { add('aside', typ, n); continue; }
        if (/^IFCMATERIAL(PROFILE|PROFILEWITHOFFSETS|LAYERWITHOFFSETS)$/.test(u)) { add('layers', typ, n); continue; }
        if (/^IFCDOCUMENT(INFORMATION|REFERENCE)$/.test(u)) { add('documents', typ, n); continue; }
        if (MANY.test(u)) { add('values', typ, n); continue; }
        if (!rooted || mine.has(u) || WRITTEN.test(u) || KEPT.test(u) || CARRIED.has(u) || more.GROUPS.has(u) || u === 'IFCRELASSIGNSTOGROUP' || /^IFCRELSPACEBOUNDARY/.test(u)) continue;
        if (/^IFCREL/.test(u)) add('relations', typ, rooted);
        else if (/(TYPE|STYLE)$/.test(u)) continue;
        else if (GROUPS.test(u)) add('groups', typ, rooted);
        else if (PLANS.test(u)) add('plans', typ, rooted);
        else add('other', typ, rooted);
      }
      const lost = KEYS.map((key) => { const list = Array.from(found.get(key)).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])); return { key, why: WHY[key] || 'app', n: list.reduce((s, x) => s + x[1], 0), classes: list.slice(0, MOST + 1) }; }).filter((x) => x.n);
      return { objects, lost };
    }

    /**
     * Save a model as an IFC5 graph, a dataset of its own beside the model.
     * @param {string} modelId @param {{name?: string, onProgress?: (words: string) => void}} [options]
     * @returns {Promise<{meta: any, objects: number, kept: number, lost: Loss[], measured: number}>} measured the parts whose measures are in a layer beside their triangles, kept the objects found in the graph by their GlobalIds
     */
    async function save(modelId, options = {}) {
      tier.guard('import:ifcx');
      await D.ensure(['model', 'step']);
      const tell = options.onProgress || (() => {});
      const meta = await datasets.get(modelId); const model = D.require('data/model');
      const file = meta && model.isModel(meta) && !model.isDxf(meta) ? await model.original(modelId) : null;
      if (!file) throw new Error(t('model.err.nofile'));
      tell(t('ifc5save.step.count'));
      const { objects, lost } = await losses(modelId);
      tell(t('ifc5save.step.write'));
      const exporter = await D.ensure(['export'], () => D.require('io/exporters/ifcx'));
      // The measures go beside the triangles in a layer of their own (P-2266).
      const measures = D.require('data/ifcx-measures'); let beside = { parts: 0, without: 0 };
      const made = await exporter.files(modelId, { beside: async (bytes, into) => { const got = await measures.write(bytes, into); beside = got.counts; return got; } });
      tell(t('ifc5save.step.read'));
      const layers = await D.ensure(['import'], () => D.require('io/importers/ifcx-layers'));
      const joined = layers.join(made.map((f) => new File([f.blob], f.name, { type: 'application/json' })));
      const graph = await D.require('io/importers/ifcx-graph').importFile(joined, { beside: true }, options.name || t('ifc5save.name', { name: meta.name }));
      const { engine } = await datasets.ensureOpen(graph.id); const step = D.require('data/ifc-step');
      const guids = (await (await datasets.ensureOpen(modelId)).engine.exec('select guid, typ from data'))[0].values.filter((r) => isNode(r[1])).map((r) => step.uuidOf(r[0])).filter(Boolean);
      const got = await engine.exec('select count(*) from data where id in (select value from json_each(?))', [JSON.stringify(guids)]);
      const kept = Number(got[0].values[0][0]);
      const version = Math.max(0, ...(await datasets.listVersions(modelId)).map((v) => Number(v.n) || 0));
      const cde = meta.source && meta.source.cde;
      const source = { kind: 'derived', from: modelId, tool: TOOL, name: meta.name, fileName: file.name, sha256: await D.require('platform/digest').sha256Hex(file.bytes), schema: (meta.model && meta.model.schema) || '',
        version: version || null, serverVersion: (cde && cde.versionIndex) || null, savedAt: new Date().toISOString(), objects, kept, lost, measured: beside.parts };
      await datasets.updateMeta(graph.id, { source, folder: meta.folder || '', description: t('ifc5save.description', { name: meta.name, file: file.name }) });
      return { meta: await datasets.get(graph.id), objects, kept, lost, measured: beside.parts };
    }
    /** Whether a dataset is a model saved as an IFC5 graph. @param {any} ds */
    const isSaved = (ds) => !!(ds && ds.source && ds.source.tool === TOOL);
    return { TOOL, KEYS, WHY, MOST, losses, save, isSaved };
  });
})();
