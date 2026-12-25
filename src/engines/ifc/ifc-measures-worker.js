// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The measures of an IFC model's parts, taken out of its STEP file and written back as a small one of a few parts (P-2266, tier
 * Experimentell). A part's measures are what IFC 4.3 says of its shape, as JSON: an entity is `{type: 'IfcExtrudedAreaSolid', ...}` with the
 * schema's own attribute names, and the relationships are the schema's own inverse attributes (HasOpenings, HasFillings, IsTypedBy,
 * HasAssociations, ConnectedTo, ContainedInStructure, Decomposes, StyledByItem). Nothing is rounded and no unit is changed: the units stand
 * with the project, as in IFC. What has a GlobalId and is a node of its own is named by it: `{PlacesObject}` is another object's placement,
 * `{Maps, Index}` a type's shape, `{TargetView, ContextIdentifier, ContextType}` a context.
 *
 * A part gets no measures when it could not be written back as it was: a class or a value that IFC 4.3 lacks, a relationship this knows
 * nothing of, or more than MOST characters. The caller proves what comes back by drawing it (data/ifcx-measures).
 *
 * The worker's part runs after engines/ifc-forms-worker, whose reading of STEP and of the schema it uses (self.IfcForms).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumIfcMeasuresWorker() {
    'use strict';
    const S = self.IfcForms;
    const MOST = 200000; const DEPTH = 22;
    /** What a part's shape is drawn with that has sizes to change. */
    const SOLID = ['IFCSWEPTAREASOLID', 'IFCSWEPTDISKSOLID', 'IFCCSGPRIMITIVE3D'];
    /** Said by the node itself, or kept by nobody. */
    const NODE = new Set(['GlobalId', 'OwnerHistory', 'Name', 'Description', 'ObjectType', 'Tag', 'LongName', 'ObjectPlacement', 'Representation', 'HasPropertySets', 'RepresentationMaps', 'UnitsInContext', 'RepresentationContexts', 'Phase']);
    const no = (why) => { throw Object.assign(new Error(why), { no: true }); };
    const plain = (name) => name.replace(/StandardCase$|ElementedCase$/, '');

    // ---- out of a file -----------------------------------------------------------------------------------------------------
    /** @param {Blob} blob @returns {Promise<{items: Array<{guid: string, measures: any}>, without: Record<string, number>, tried: number}>} */
    async function collect(blob) {
      const F = S.scanStep(new Uint8Array(await blob.arrayBuffer()));
      const release = /^IFC2X3/.test(F.schema) ? 'IFC2X3' : /^IFC4X/.test(F.schema) ? 'IFC4X3' : /^IFC4/.test(F.schema) ? 'IFC4' : '';
      if (!release) throw new Error('schema:' + F.schema);
      const X = await S.schemaOf(release); const X4 = release === 'IFC4X3' ? X : await S.schemaOf('IFC4X3');
      const clsOf = F.names.map((n) => X.cls(n));
      const cls = (k) => clsOf[F.types[k]]; const read = new Map();
      const rec = (k) => { let r = read.get(k); if (!r) { r = S.recordOf(F, k); if (read.size > 50000) read.clear(); read.set(k, r); } return r; };
      const at = (v) => { if (!v || v.r === undefined) return -1; const k = F.at.get(v.r); return k === undefined ? -1 : k; };
      const get = (k, name) => { const c = cls(k); const i = c ? c.byName.get(name.toLowerCase()) : undefined; return i === undefined ? null : rec(k)[i]; };
      const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map(at).filter((k) => k >= 0);
      const guidOf = (k) => { const v = get(k, 'GlobalId'); return v && v.s ? v.s : null; };
      const add = (map, key, v) => { const l = map.get(key); if (l) l.push(v); else map.set(key, [v]); };

      // The relationships and what stands the other way round, in one pass.
      const products = []; const types = []; let project = -1;
      const openings = new Map(); const fillings = new Map(); const filled = new Map(); const hostOf = new Map(); const typeOf = new Map(); const material = new Map(); const sets = new Map(); const inside = new Map(); const under = new Map();
      const from = new Map(); const to = new Map(); const other = new Set(); const styled = new Map(); const looks = new Map(); const mapOf = new Map();
      for (let k = 0; k < F.count; k++) {
        const c = cls(k); if (!c) continue;
        switch (c.key) {
          case 'IFCRELVOIDSELEMENT': for (const o of list(get(k, 'RelatedOpeningElement'))) { const host = at(get(k, 'RelatingBuildingElement')); add(openings, host, o); hostOf.set(o, host); } continue;
          case 'IFCRELFILLSELEMENT': for (const e of list(get(k, 'RelatedBuildingElement'))) { { const o = at(get(k, 'RelatingOpeningElement')); add(fillings, o, e); filled.set(e, o); } } continue;
          case 'IFCRELDEFINESBYTYPE': for (const e of list(get(k, 'RelatedObjects'))) typeOf.set(e, at(get(k, 'RelatingType'))); continue;
          case 'IFCRELASSOCIATESMATERIAL': for (const e of list(get(k, 'RelatedObjects'))) if (!material.has(e)) material.set(e, at(get(k, 'RelatingMaterial'))); continue;
          case 'IFCRELDEFINESBYPROPERTIES': { const s = at(get(k, 'RelatingPropertyDefinition')); if (s >= 0 && cls(s) && cls(s).key === 'IFCELEMENTQUANTITY') for (const e of list(get(k, 'RelatedObjects'))) add(sets, e, s); continue; }
          case 'IFCRELCONTAINEDINSPATIALSTRUCTURE': for (const e of list(get(k, 'RelatedElements'))) if (!inside.has(e)) inside.set(e, at(get(k, 'RelatingStructure'))); continue;
          case 'IFCRELAGGREGATES': for (const e of list(get(k, 'RelatedObjects'))) if (!under.has(e)) under.set(e, at(get(k, 'RelatingObject'))); continue;
          case 'IFCRELCONNECTSPATHELEMENTS': add(from, at(get(k, 'RelatingElement')), k); add(to, at(get(k, 'RelatedElement')), k); continue;
          case 'IFCRELCONNECTSELEMENTS': other.add(at(get(k, 'RelatingElement'))); other.add(at(get(k, 'RelatedElement'))); continue;
          case 'IFCRELPROJECTSELEMENT': other.add(at(get(k, 'RelatingElement'))); continue;
          case 'IFCSTYLEDITEM': { const i = at(get(k, 'Item')); if (i >= 0) add(styled, i, k); continue; }
          case 'IFCMATERIALDEFINITIONREPRESENTATION': add(looks, at(get(k, 'RepresentedMaterial')), k); continue;
          default:
        }
        if (c.up.has('IFCPROJECT')) { if (project < 0) project = k; } else if (c.up.has('IFCTYPEPRODUCT')) { types.push(k); list(get(k, 'RepresentationMaps')).forEach((m, i) => { if (!mapOf.has(m)) mapOf.set(m, [k, i]); }); } else if (c.up.has('IFCPRODUCT') && !c.up.has('IFCANNOTATION') && !c.up.has('IFCGRID') && !c.up.has('IFCPORT')) products.push(k);
      }
      const places = new Map();
      for (const k of products) { const p = at(get(k, 'ObjectPlacement')); if (p >= 0 && !places.has(p)) places.set(p, k); }
      const holes = (k) => cls(k).up.has('IFCFEATUREELEMENT');

      /** The JSON of what stands inside a part. @param {any} me what is being written: {k, solid, named} */
      function writer(me) {
        const count = { n: 0 };
        const spend = (n) => { count.n += n; if (count.n > MOST) no('large'); };
        /** A record by its attributes, with those of `skip` left out. */
        function record(k, depth, skip) {
          if (depth > DEPTH) no('deep');
          const c = cls(k); if (!c) return no('class');
          const c4 = X4.cls(plain(c.name)); if (!c4 || c4.abstract) return no('class');
          const out = /** @type {any} */ ({ type: c4.name }); const args = rec(k); spend(c4.name.length + 8);
          c.attrs.forEach((a, i) => {
            if (skip && skip.has(a.name) || a.derived) return;
            const v = args[i]; if (v === null || v === undefined || v.d) return;
            if (!c4.byName.has(a.name.toLowerCase())) no('attribute');
            out[a.name] = value(v, X.kind(a.type), depth + 1); spend(a.name.length + 6);
          });
          return out;
        }
        function value(v, kind, depth) {
          if (Array.isArray(v)) {
            const inner = kind.k === 'list' ? X.kind(kind.of) : kind; const out = [];
            // IFC2X3's and IFC4's IfcPresentationStyleAssignment is gone in 4.3: its styles stand in its place.
            for (const x of v) { const k = at(x); if (k >= 0 && cls(k) && cls(k).key === 'IFCPRESENTATIONSTYLEASSIGNMENT') out.push(...value(get(k, 'Styles'), inner, depth)); else out.push(value(x, inner, depth + 1)); }
            return out;
          }
          if (v === null || v === undefined) return null;
          if (v.r !== undefined) { const k = at(v); return k < 0 ? no('reference') : entity(k, depth); }
          if (v.t) { const t = X4.type(v.t); return t ? { type: t.name, value: value(v.v[0], X4.kind({ k: 'named', name: t.name }), depth) } : no('type'); }
          if (v.s !== undefined) { spend(v.s.length); return v.s; }
          if (v.n !== undefined) { spend(v.n.length); return Number(v.n); }
          if (v.e !== undefined) return kind.k === 'enum' ? v.e : v.e === 'T' ? true : v.e === 'F' ? false : 'UNKNOWN';
          return no('binary');
        }
        /** What an attribute points at: named when it is a node of its own, else written out. */
        function entity(k, depth) {
          const c = cls(k); if (!c) return no('class');
          if (c.up.has('IFCGEOMETRICREPRESENTATIONCONTEXT')) return context(k);
          if (c.key === 'IFCREPRESENTATIONMAP' && mapOf.has(k)) { const [type, i] = mapOf.get(k); return { Maps: named(type), Index: i }; }
          if (c.rooted) return no('rooted');
          if (SOLID.some((x) => c.up.has(x))) me.solid = true;
          const out = record(k, depth);
          if (c.up.has('IFCREPRESENTATIONITEM') && styled.has(k)) out.StyledByItem = styled.get(k).map((s) => record(s, depth + 2, new Set(['Item'])));
          if (c.key === 'IFCMATERIAL' && looks.has(k)) out.HasRepresentation = looks.get(k).map((s) => record(s, depth + 2, new Set(['RepresentedMaterial'])));
          return out;
        }
        const text = (v) => (v && v.s !== undefined ? v.s : null);
        function context(k) {
          const c = cls(k); const sub = c.key === 'IFCGEOMETRICREPRESENTATIONSUBCONTEXT'; const view = get(k, 'TargetView');
          return Object.assign({ ContextType: text(get(k, 'ContextType')) || 'Model' }, text(get(k, 'ContextIdentifier')) ? { ContextIdentifier: text(get(k, 'ContextIdentifier')) } : {}, sub ? { TargetView: view && view.e || 'NOTDEFINED' } : {});
        }
        /** Another object by its GlobalId; an opening stands in its wall's measures. */
        const named = (k) => { const g = k >= 0 ? guidOf(k) : null; if (!g) return no('reference'); me.named.add(hostOf.has(k) ? hostOf.get(k) : k); return g; };
        /** A placement, up to the one of another object. @param {number} k @param {number} own whose it is */
        function placement(k, own, depth) {
          const p = record(k, depth, new Set(['PlacementRelTo'])); const up = at(get(k, 'PlacementRelTo')); const mine = places.get(up);
          if (up >= 0) p.PlacementRelTo = mine !== undefined && mine !== own ? { PlacesObject: named(mine) } : placement(up, own, depth + 1);
          return p;
        }
        /** What a part, an opening or a place says of itself. */
        function object(k, depth) {
          const out = record(k, depth, NODE); out.GlobalId = guidOf(k) || no('reference');
          const p = at(get(k, 'ObjectPlacement')); if (p >= 0) out.ObjectPlacement = placement(p, k, depth + 1);
          const r = at(get(k, 'Representation')); if (r >= 0) out.Representation = entity(r, depth + 1);
          if (openings.has(k)) out.HasOpenings = openings.get(k).map((o) => { const x = object(o, depth + 2); if (fillings.has(o)) x.HasFillings = fillings.get(o).map(named); return x; });
          if (material.has(k)) out.HasAssociations = entity(material.get(k), depth + 1);
          return out;
        }
        return { object, entity, named, record, context };
      }

      const out = new Map(); const without = {}; let tried = 0;
      /** @param {number} k @param {(w: any, me: any) => any} say @param {boolean} [counted] */
      function item(k, say, counted) {
        const me = { k, solid: false, named: new Set() }; const guid = guidOf(k); if (!guid || out.has(guid)) return;
        try { const m = say(writer(me), me); if (m) out.set(guid, { k, measures: m, named: me.named }); } catch (err) {
          if (!err || !err.no) throw err;
          if (counted) without[err.message] = (without[err.message] || 0) + 1;
        }
      }
      for (const k of products) {
        const c = cls(k); if (holes(k) || !c.up.has('IFCELEMENT') && c.key !== 'IFCSPACE' || at(get(k, 'Representation')) < 0) continue;
        item(k, (w, me) => {
          const m = w.object(k, 0); const type = typeOf.get(k); const sorted = () => { tried++; if (other.has(k)) no('relation'); };
          if (type !== undefined && type >= 0) m.IsTypedBy = w.named(type);
          if (inside.has(k)) m.ContainedInStructure = w.named(inside.get(k)); else if (under.has(k)) m.Decomposes = w.named(under.get(k));
          if (from.has(k)) m.ConnectedTo = from.get(k).map((r) => { const o = w.record(r, 2, new Set(['OwnerHistory', 'Name', 'Description', 'ConnectionGeometry', 'RelatingElement', 'RelatedElement'])); o.RelatedElement = w.named(at(get(r, 'RelatedElement'))); return o; });
          if (to.has(k)) m.ConnectedFrom = to.get(k).map((r) => w.named(at(get(r, 'RelatingElement'))));
          if (filled.has(k)) m.FillsVoids = { RelatingOpeningElement: w.named(filled.get(k)), RelatingBuildingElement: w.named(hostOf.has(filled.get(k)) ? hostOf.get(filled.get(k)) : -1) };
          if (sets.has(k)) m.IsDefinedBy = sets.get(k).map((s) => w.record(s, 2, new Set(['OwnerHistory'])));
          // One that only has triangles has nothing to change; one that fills a hole is there for its wall.
          if (!me.solid && !filled.has(k)) return null;
          sorted();
          return m;
        }, true);
      }
      // What the parts name has measures too: their types, and the places up to the project with nothing but where they are.
      const bare = (k) => item(k, (w) => {
        const c = cls(k);
        if (k === project) { const m = w.record(k, 0, NODE); m.GlobalId = guidOf(k); const u = at(get(k, 'UnitsInContext')); if (u >= 0) m.UnitsInContext = w.entity(u, 1); m.RepresentationContexts = list(get(k, 'RepresentationContexts')).filter((x) => cls(x) && cls(x).key === 'IFCGEOMETRICREPRESENTATIONCONTEXT').map((x) => w.record(x, 2)); return m; }
        if (c.up.has('IFCTYPEPRODUCT')) { const m = w.record(k, 0, NODE); m.GlobalId = guidOf(k); const maps = list(get(k, 'RepresentationMaps')); if (maps.length) m.RepresentationMaps = maps.map((x) => w.record(x, 2)); if (material.has(k)) m.HasAssociations = w.entity(material.get(k), 1); return m; }
        const m = w.record(k, 0, NODE); m.GlobalId = guidOf(k); const p = at(get(k, 'ObjectPlacement')); if (p >= 0) m.ObjectPlacement = placementOf(w, p, k);
        if (inside.has(k)) m.ContainedInStructure = w.named(inside.get(k)); else if (under.has(k)) m.Decomposes = w.named(under.get(k));
        return m;
      });
      const placementOf = (w, p, k) => {
        const go = (x, d) => { const o = w.record(x, d, new Set(['PlacementRelTo'])); const up = at(get(x, 'PlacementRelTo')); const mine = places.get(up); if (up >= 0) o.PlacementRelTo = mine !== undefined && mine !== k ? { PlacesObject: w.named(mine) } : go(up, d + 1); return o; };
        return go(p, 1);
      };
      let next = Array.from(out.values());
      while (next.length) { const asked = new Set(); for (const x of next) for (const k of x.named) if (!out.has(guidOf(k) || '')) asked.add(k); next = []; for (const k of asked) { bare(k); const got = out.get(guidOf(k) || ''); if (got) next.push(got); } }
      // The other way: a part that names what has none cannot be written back.
      for (let gone = true; gone;) { gone = false; for (const [guid, x] of out) for (const k of x.named) if (!out.has(guidOf(k) || '')) { out.delete(guid); without.named = (without.named || 0) + 1; gone = true; break; } }
      return { items: Array.from(out, ([guid, x]) => ({ guid, measures: x.measures })), without, tried };
    }

    // ---- a small file of some parts ----------------------------------------------------------------------------------------
    /**
     * @param {null} _blob @param {{items: Array<{guid: string, measures: any, name?: string}>, name: string, created: string, app: string}} info
     * @returns {Promise<{bytes: Uint8Array}>}
     */
    async function build(_blob, info) {
      const X = await S.schemaOf('IFC4X3'); const lines = []; let next = 1;
      const items = new Map(info.items.map((x) => [x.guid, x])); const placed = new Map(); const held = new Map(); const ids = new Map(); const contexts = new Map(); const maps = new Map(); const typed = new Map();
      const put = (name, args) => { const id = next++; lines.push(`#${id}=${name.toUpperCase()}(${args.join(',')});`); return '#' + id; };
      const some = (/** @type {any} */ v, what) => (v === undefined || v === null ? no(what) : v);
      /** A record from its JSON; `more` gives attributes as STEP. */
      function entity(m, more = {}) {
        if (!m || typeof m !== 'object') return no('value');
        if (m.PlacesObject !== undefined) return place(m.PlacesObject);
        if (m.Maps !== undefined) { type(m.Maps); return some((maps.get(m.Maps) || [])[m.Index], 'map'); }
        if (!m.type) return context(m);
        const c = X.cls(m.type); if (!c || c.abstract) return no('class');
        const shared = c.up.has('IFCMATERIALDEFINITION') || c.up.has('IFCMATERIALUSAGEDEFINITION') && !c.up.has('IFCMATERIALLAYERSETUSAGE') && !c.up.has('IFCMATERIALPROFILESETUSAGE') || c.up.has('IFCNAMEDUNIT'); const key = shared ? JSON.stringify(m) : '';
        if (shared && held.has(key)) return held.get(key);
        const args = c.attrs.map((a) => {
          if (more[a.name] !== undefined) return more[a.name];
          if (a.derived) return '*';
          const k = X.kind(a.type); const v = m[a.name];
          if (v === undefined || v === null) return a.optional ? '$' : k.k === 'enum' && k.items.has('NOTDEFINED') ? '.NOTDEFINED.' : no('missing');
          return value(v, k);
        });
        const id = put(c.name, args); if (shared) held.set(key, id);
        for (const s of m.StyledByItem || []) entity(s, { Item: id });
        for (const s of m.HasRepresentation || []) entity(s, { RepresentedMaterial: id });
        return id;
      }
      function value(v, k) {
        if (v === null) return '$';
        if (Array.isArray(v)) { const inner = k.k === 'list' ? X.kind(k.of) : k; return '(' + v.map((x) => value(x, inner)).join(',') + ')'; }
        if (typeof v === 'object') { const t = v.value !== undefined && v.type ? X.type(v.type) : null; return t ? `${t.name.toUpperCase()}(${value(v.value, X.kind({ k: 'named', name: t.name }))})` : entity(v); }
        return some(S.simpleFrom(k, v), 'value');
      }
      const project = info.items.find((x) => x.measures.type === 'IfcProject'); if (!project) return no('project');
      const main = new Map();
      function context(m) {
        const key = JSON.stringify([m.ContextType, m.ContextIdentifier || '', m.TargetView || '']); if (contexts.has(key)) return contexts.get(key);
        const base = main.get(m.ContextType) || Array.from(main.values())[0] || no('context');
        const id = m.TargetView ? put('IfcGeometricRepresentationSubContext', [m.ContextIdentifier ? S.stepText(m.ContextIdentifier) : '$', S.stepText(m.ContextType), '*', '*', '*', '*', base, '$', some(S.simpleFrom(X.kind({ k: 'named', name: 'IfcGeometricProjectionEnum' }), m.TargetView), 'value'), '$']) : base;
        contexts.set(key, id); return id;
      }
      const label = (x) => (x.name ? S.stepText(x.name) : '$');
      const guid = (x) => S.stepText(x.guid);
      const placement = (m) => entity(m, m.PlacementRelTo ? { PlacementRelTo: m.PlacementRelTo.PlacesObject !== undefined ? place(m.PlacementRelTo.PlacesObject) : placement(m.PlacementRelTo) } : {});
      /** The placement of another part, which is then in the file. */
      function place(g) { if (!placed.has(g)) thing(g); return some(placed.get(g), 'place'); }
      function type(g) {
        if (ids.has(g)) return ids.get(g);
        const x = some(items.get(g), 'named'); const m = x.measures; const own = (m.RepresentationMaps || []).map((r) => entity(r)); maps.set(g, own);
        const id = entity(m, Object.assign({ GlobalId: guid(x), Name: label(x) }, own.length ? { RepresentationMaps: `(${own.join(',')})` } : {})); ids.set(g, id);
        if (m.HasAssociations) relate('IfcRelAssociatesMaterial', g + 'm', { RelatedObjects: `(${id})`, RelatingMaterial: entity(m.HasAssociations) });
        return id;
      }
      function relate(cls, key, more, m = {}) { return entity(Object.assign({}, m, { type: cls }), Object.assign({ GlobalId: S.stepText(m.GlobalId || S.guidFrom(cls + key)) }, more)); }
      /** An opening, whose own place is another's: its wall's. */
      const shapeOf = (m) => (m.Representation ? { Representation: entity(m.Representation) } : {});
      function thing(g) {
        if (ids.has(g)) return ids.get(g);
        const x = some(items.get(g), 'named'); const m = x.measures; const more = { GlobalId: guid(x), Name: label(x) };
        if (X.cls(m.type) && X.cls(m.type).up.has('IFCTYPEPRODUCT')) return type(g);
        if (m.ObjectPlacement) { const p = placement(m.ObjectPlacement); placed.set(g, p); more.ObjectPlacement = p; }
        const id = entity(Object.assign({}, m, { HasOpenings: undefined }), Object.assign(more, shapeOf(m))); ids.set(g, id);
        if (m.HasAssociations) relate('IfcRelAssociatesMaterial', g + 'm', { RelatedObjects: `(${id})`, RelatingMaterial: entity(m.HasAssociations) });
        if (m.IsTypedBy) typed.set(m.IsTypedBy, (typed.get(m.IsTypedBy) || []).concat(id));
        for (const q of m.IsDefinedBy || []) relate('IfcRelDefinesByProperties', g + q.GlobalId, { RelatedObjects: `(${id})`, RelatingPropertyDefinition: entity(q, { GlobalId: S.stepText(q.GlobalId) }) });
        for (const o of m.HasOpenings || []) {
          const p = o.ObjectPlacement ? placement(o.ObjectPlacement) : '$'; if (p !== '$') placed.set(o.GlobalId, p);
          const hole = entity(o, Object.assign({ GlobalId: S.stepText(o.GlobalId), ObjectPlacement: p }, shapeOf(o))); ids.set(o.GlobalId, hole);
          relate('IfcRelVoidsElement', g + o.GlobalId, { RelatingBuildingElement: id, RelatedOpeningElement: hole });
          for (const f of o.HasFillings || []) relate('IfcRelFillsElement', o.GlobalId + f, { RelatingOpeningElement: hole, RelatedBuildingElement: thing(f) });
        }
        return id;
      }
      const p = project.measures;
      (p.RepresentationContexts || []).forEach((c) => { if (!main.has(c.ContextType || 'Model')) main.set(c.ContextType || 'Model', entity(c)); });
      const top = entity(p, Object.assign({ GlobalId: guid(project), Name: label(project), RepresentationContexts: `(${Array.from(main.values()).join(',')})` }, p.UnitsInContext ? { UnitsInContext: entity(p.UnitsInContext) } : {}));
      ids.set(project.guid, top);
      // A wall before what fills it: a window's place hangs in the opening's.
      const order = info.items.slice().sort((a, b) => Number(!!b.measures.HasOpenings) - Number(!!a.measures.HasOpenings));
      const homes = new Set(info.items.flatMap((x) => [x.measures.ContainedInStructure, x.measures.Decomposes]).filter(Boolean));
      for (const g of homes) if (items.has(g)) thing(g);
      for (const x of order) thing(x.guid);
      // A type has one relationship with all its occurrences.
      for (const [g, list] of typed) relate('IfcRelDefinesByType', g, { RelatedObjects: `(${list.join(',')})`, RelatingType: type(g) });
      for (const [cls, name, one, many] of [['IfcRelAggregates', 'Decomposes', 'RelatingObject', 'RelatedObjects'], ['IfcRelContainedInSpatialStructure', 'ContainedInStructure', 'RelatingStructure', 'RelatedElements']]) {
        const by = new Map(); for (const x of info.items) { const up = x.measures[name]; if (up && ids.has(up)) by.set(up, (by.get(up) || []).concat(ids.get(x.guid))); }
        for (const [up, list] of by) relate(cls, up, { [one]: ids.get(up), [many]: `(${list.join(',')})` });
      }
      for (const x of info.items) for (const r of x.measures.ConnectedTo || []) if (ids.has(r.RelatedElement)) entity(r, { GlobalId: S.stepText(r.GlobalId), RelatingElement: ids.get(x.guid), RelatedElement: ids.get(r.RelatedElement) });
      const head = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');\nFILE_NAME(${S.stepText(info.name)},${S.stepText(info.created)},(''),(''),${S.stepText(info.app)},${S.stepText(info.app)},'');\nFILE_SCHEMA(('IFC4X3_ADD2'));\nENDSEC;\nDATA;\n`;
      return { bytes: new TextEncoder().encode(head + lines.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n') };
    }
    self.IfcFormsMore = { 'measures-read': collect, 'measures-write': build };
  }

  D.define('engines/ifc-measures-worker', ['engines/ifc-forms-worker'], (forms) => ({ source: () => forms.source() + '\n' + D.workers.functionSource(dataspatiumIfcMeasuresWorker) }));
})();
