// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A mesh model (OBJ, STL, glTF) as an IFC 4.3 model of its own (P-494), written here from the classes the person approved: project,
 * site, building and storey, an element per part with its name, its triangles as an IfcTriangulatedFaceSet with their colour, and its
 * materials (one IfcMaterial, or an IfcMaterialConstituentSet). Terrain and vegetation stand in the site, the rest in the storey. The
 * mesh model is left as it is. Numbers far from zero are moved near it, and the site's placement holds the move, so that every
 * element stands where the file has it.
 *
 * What the file does not say is not made up: no property sets, no quantities, no PredefinedType but one the name gives.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/mesh-ifc', ['data/datasets', 'data/model', 'data/mesh-model', 'data/mesh-classes', 'data/step-attr'], (datasets, model, meshModel, classes, stepAttr) => {
    const FORMATS = ['obj', 'stl', 'gltf', 'glb', 'usd', 'dae', '3mf'];
    /** After Tag in IFC 4.3; the others have PredefinedType alone. @type {Record<string, (p: string) => string>} */
    const TAILS = { IfcDoor: (p) => `$,$,${p},.NOTDEFINED.,$`, IfcWindow: (p) => `$,$,${p},.NOTDEFINED.,$`, IfcPile: (p) => `${p},$` };
    /** Digits kept of a coordinate: a hundredth of a millimetre. */
    const GRID = 1e5;
    const SLICE_MS = 25;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
    /** A new GlobalId: 128 random bits, the first two in the first character. */
    function newGuid() {
      const b = crypto.getRandomValues(new Uint8Array(22));
      return Array.from(b, (x, i) => ALPHABET[i ? x & 63 : x & 3]).join('');
    }
    /** Whether a dataset can be written as IFC here. @param {any} ds */
    const can = (ds) => meshModel.isMesh(ds) && FORMATS.includes(String(ds.model.format));

    /** The mesh model's file read again: its parts in the file's own numbers. @param {any} ds @returns {Promise<any>} io/importers/mesh read */
    async function partsOf(ds) {
      const src = await meshModel.source(ds.id);
      if (!src) throw new Error(D.t('meshifc.err.source'));
      const importer = await D.ensure(['import'], () => D.require('io/importers/mesh'));
      const got = await importer.read(new File([/** @type {any} */ (src.bytes)], src.name));
      // The axis chosen for the model in the view or at the import (G461).
      return importer.UNSAID.includes(got.format) && ds.model.up ? Object.assign({}, got, { up: ds.model.up }) : got;
    }
    const piecesOf = (part) => part.pieces || [{ positions: part.positions, index: part.index }];
    /** A point of the file in metres with Z up. @param {'y'|'z'} up @param {number} scale */
    const turn = (up, scale) => (up === 'y' ? (x, y, z) => [x * scale, -z * scale, y * scale] : (x, y, z) => [x * scale, y * scale, z * scale]);

    /**
     * The parts with their extents and suggestions, those alike together: the same class suggested on the same ground, and names that
     * differ by a number alone. Parts the person has given different classes are not put together.
     * @param {any} got partsOf @param {{up: 'y'|'z', scale: number, chosen?: Map<number, string>, coarse?: boolean}} o coarse: whatever the names
     * @returns {Array<{key: string, name: string, parts: number[], extent: any, suggestion: any}>}
     */
    function groups(got, o) {
      const to = turn(o.up, o.scale); const by = new Map();
      // Enough corners for a size, and few enough for the main thread, however many the parts are.
      const most = Math.max(60, Math.min(3000, Math.floor(300000 / got.parts.length)));
      got.parts.forEach((part, i) => {
        const all = [];
        const pieces = piecesOf(part); const count = pieces.reduce((n, p) => n + p.positions.length / 3, 0); const step = Math.max(1, Math.ceil(count / most));
        for (const p of pieces) for (let k = 0; k + 2 < p.positions.length; k += 3 * step) all.push(...to(p.positions[k], p.positions[k + 1], p.positions[k + 2]));
        const extent = classes.extentOf(all);
        const name = String(part.name || part.guid || '');
        const suggestion = classes.suggest({ cls: part.cls, name, materials: part.materials, extent });
        const stem = o.coarse ? '' : classes.stemOf(name) || name;
        const key = [suggestion.cls, suggestion.predefined, suggestion.by, o.chosen && o.chosen.has(i) ? o.chosen.get(i) : '-', stem].join('\n');
        if (!by.has(key)) by.set(key, { key, name: stem, parts: [], extent, suggestion });
        by.get(key).parts.push(i);
      });
      return Array.from(by.values());
    }
    /** The scale the file's numbers most likely have: glTF's are metres, and those of a file that says its unit are read as metres. @param {any} got @returns {number} */
    function scaleOf(got) {
      if (got.format !== 'obj' && got.format !== 'stl') return 1;
      const lo = [Infinity, Infinity, Infinity]; const hi = [-Infinity, -Infinity, -Infinity];
      for (const part of got.parts) for (const p of piecesOf(part)) for (let i = 0; i < p.positions.length; i++) { const v = p.positions[i]; const k = i % 3; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
      return classes.unitOf(Math.max(0, ...hi.map((v, k) => v - lo[k]).filter(Number.isFinite)));
    }

    /**
     * The IFC file. @param {any} got partsOf
     * @param {{up: 'y'|'z', scale: number, classes: Array<{cls: string, predefined?: string}|null>, names: {project: string, site: string, building: string, storey: string}, fileName: string, created?: string, onProgress?: (share: number) => void}} o
     *   classes: per part, null leaves it out
     * @returns {Promise<{bytes: Uint8Array, elements: number}>}
     */
    async function write(got, o) {
      const lines = []; let next = 1;
      const add = (text) => { lines.push(`#${next}=${text};`); return '#' + next++; };
      const str = (s) => (s ? stepAttr.encodeString(String(s).slice(0, 255)) : '$');
      const num = (v) => { const n = Math.round(v * GRID) / GRID; const s = String(n === 0 ? 0 : n); return /e/.test(s) ? n.toFixed(5) : s.includes('.') ? s : s + '.'; };
      const to = turn(o.up, o.scale);
      const taken = got.parts.map((part, i) => ({ part, as: o.classes[i] })).filter((x) => x.as && classes.CLASSES.includes(x.as.cls));
      if (!taken.length) throw new Error(D.t('meshifc.err.nothing'));

      // Where the model is, so that its numbers stay small.
      const lo = [Infinity, Infinity, Infinity];
      for (const { part } of taken) for (const p of piecesOf(part)) for (let i = 0; i + 2 < p.positions.length; i += 3) { const q = to(p.positions[i], p.positions[i + 1], p.positions[i + 2]); for (let k = 0; k < 3; k++) if (q[k] < lo[k]) lo[k] = q[k]; }
      const base = lo.map((v) => (Math.abs(v) > 1000 && Number.isFinite(v) ? Math.floor(v / 10) * 10 : 0));

      const metre = add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)');
      const second = add('IFCSIUNIT(*,.TIMEUNIT.,$,.SECOND.)');
      const speed = add(`IFCDERIVEDUNIT((${add(`IFCDERIVEDUNITELEMENT(${metre},1)`)},${add(`IFCDERIVEDUNITELEMENT(${second},-1)`)}),.LINEARVELOCITYUNIT.,$,$)`);
      const units = add(`IFCUNITASSIGNMENT((${[metre, second, speed, add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'), add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'), add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')].join(',')}))`);
      const axis = (p) => add(`IFCAXIS2PLACEMENT3D(${add(`IFCCARTESIANPOINT((${p.map(num).join(',')}))`)},$,$)`);
      const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${axis([0, 0, 0])},$)`);
      const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${context},$,.MODEL_VIEW.,$)`);
      const place = (rel, p = [0, 0, 0]) => add(`IFCLOCALPLACEMENT(${rel || '$'},${axis(p)})`);
      const project = add(`IFCPROJECT('${newGuid()}',$,${str(o.names.project)},$,$,$,$,(${context}),${units})`);
      const at = { site: place(null, base), building: '', storey: '' };
      at.building = place(at.site); at.storey = place(at.building);
      const site = add(`IFCSITE('${newGuid()}',$,${str(o.names.site)},$,$,${at.site},$,$,.ELEMENT.,$,$,$,$,$)`);
      const building = add(`IFCBUILDING('${newGuid()}',$,${str(o.names.building)},$,$,${at.building},$,$,.ELEMENT.,$,$,$)`);
      const storey = add(`IFCBUILDINGSTOREY('${newGuid()}',$,${str(o.names.storey)},$,$,${at.storey},$,$,.ELEMENT.,0.)`);
      for (const [whole, part] of [[project, site], [site, building], [building, storey]]) add(`IFCRELAGGREGATES('${newGuid()}',$,$,$,${whole},(${part}))`);

      const styles = new Map(); const srgb = (v) => { const c = Math.max(0, Math.min(1, Number(v) || 0)); return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055; };
      const styleOf = (c) => {
        const key = c.map((v) => Math.round(v * 1000)).join(',');
        if (!styles.has(key)) styles.set(key, add(`IFCSURFACESTYLE($,.BOTH.,(${add(`IFCSURFACESTYLESHADING(${add(`IFCCOLOURRGB($,${[0, 1, 2].map((k) => num(srgb(c[k]))).join(',')})`)},${num(1 - (c[3] === undefined ? 1 : Math.max(0, Math.min(1, c[3]))))})`)}))`));
        return styles.get(key);
      };
      const inSite = []; const inStorey = []; const made = new Map(); const madeOf = new Map();
      // The app's own glTF export names an element by its GlobalId, which then is kept; another name is the element's Name.
      const guids = new Set(); const identity = (part) => { const s = String(part.name || part.guid || ''); if (!/^[0-3][0-9A-Za-z_$]{21}$/.test(s) || guids.has(s)) return { guid: newGuid(), name: s }; guids.add(s); return { guid: s, name: '' }; };
      let since = performance.now();
      for (let n = 0; n < taken.length; n++) {
        const { part, as } = taken[n]; const items = [];
        for (const p of piecesOf(part)) {
          // Corners at the same place are one point, as STL and flat-shaded meshes repeat them; a triangle without an area is left out.
          const index = new Map(); const points = []; const triangles = []; const map = new Uint32Array(p.positions.length / 3);
          for (let i = 0; i < map.length; i++) {
            const q = to(p.positions[i * 3], p.positions[i * 3 + 1], p.positions[i * 3 + 2]);
            const text = q.every(Number.isFinite) ? `(${q.map((v, k) => num(v - base[k])).join(',')})` : '';
            let k = text ? index.get(text) : 0;
            if (k === undefined) { points.push(text); k = points.length; index.set(text, k); }
            map[i] = k;
            if ((i & 8191) === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
          }
          for (let i = 0; i + 2 < p.index.length; i += 3) { const [a, b, c] = [map[p.index[i]], map[p.index[i + 1]], map[p.index[i + 2]]]; if (a && b && c && a !== b && b !== c && a !== c) triangles.push(`(${a},${b},${c})`); }
          if (!triangles.length) continue;
          const set = add(`IFCTRIANGULATEDFACESET(${add(`IFCCARTESIANPOINTLIST3D((${points.join(',')}),$)`)},$,$,(${triangles.join(',')}),$)`);
          if (p.color) add(`IFCSTYLEDITEM(${set},(${styleOf(Array.from(p.color))}),$)`);
          items.push(set);
        }
        if (items.length) {
          const cls = /** @type {any} */ (as).cls; const predefined = `.${/** @type {any} */ (as).predefined || 'NOTDEFINED'}.`;
          const outside = cls === 'IfcGeographicElement';
          const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${body},'Body','Tessellation',(${items.join(',')}))`)}))`);
          const me = identity(part);
          const ref = add(`${cls.toUpperCase()}('${me.guid}',$,${str(me.name)},$,$,${place(outside ? at.site : at.storey)},${shape},$,${(TAILS[cls] || ((x) => x))(predefined)})`);
          (outside ? inSite : inStorey).push(ref);
          const names = Array.from(part.materials || []).map((m) => String(m).trim()).filter(Boolean).slice(0, 50);
          if (names.length) {
            const key = names.join('\n');
            if (!made.has(key)) {
              const single = names.map((m) => { if (!madeOf.has(m)) madeOf.set(m, add(`IFCMATERIAL(${str(m)},$,$)`)); return madeOf.get(m); });
              made.set(key, { ref: single.length === 1 ? single[0] : add(`IFCMATERIALCONSTITUENTSET($,$,(${single.map((r, k) => add(`IFCMATERIALCONSTITUENT(${str(names[k])},$,${r},$,$)`)).join(',')}))`), of: [] });
            }
            made.get(key).of.push(ref);
          }
        }
        if (performance.now() - since > SLICE_MS) { if (o.onProgress) o.onProgress((n + 1) / taken.length); await breathe(); since = performance.now(); }
      }
      if (!inSite.length && !inStorey.length) throw new Error(D.t('mesh.err.empty'));
      for (const [list, holder] of [[inStorey, storey], [inSite, site]]) if (list.length) add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${newGuid()}',$,$,$,(${/** @type {string[]} */ (list).join(',')}),${holder})`);
      for (const m of made.values()) add(`IFCRELASSOCIATESMATERIAL('${newGuid()}',$,$,$,(${m.of.join(',')}),${m.ref})`);
      const head = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
        `FILE_NAME(${str(o.fileName)},'${o.created || new Date().toISOString().slice(0, 19)}',(''),(''),'Dataspatium','Dataspatium','');`, "FILE_SCHEMA(('IFC4X3_ADD2'));", 'ENDSEC;', 'DATA;'];
      const blob = new Blob([head.join('\n') + '\n', ...lines.map((l) => l + '\n'), 'ENDSEC;\nEND-ISO-10303-21;\n']);
      return { bytes: new Uint8Array(await blob.arrayBuffer()), elements: inSite.length + inStorey.length };
    }

    /**
     * The IFC model as a dataset of its own beside the mesh model. @param {any} ds @param {any} got partsOf
     * @param {{up: 'y'|'z', scale: number, classes: any[], name: string, onProgress?: (share: number) => void}} o @returns {Promise<any>} its meta
     */
    async function create(ds, got, o) {
      const fresh = D.require('data/ifc-new'); const fileName = fresh.fileNameOf(o.name);
      const { bytes } = await write(got, Object.assign({ fileName, names: fresh.settings({ name: o.name, project: o.name }) }, o));
      return model.createIfcDataset({ name: o.name, fileName, bytes, source: { kind: 'new', fileName, schema: 'IFC4X3_ADD2', createdAt: new Date().toISOString() }, description: D.t('meshifc.description', { name: ds.name }) });
    }
    return { FORMATS, can, partsOf, scaleOf, groups, write, create };
  });
})();
