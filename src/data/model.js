// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Datasets of kind "model": an IFC building model or a DXF drawing. Rows of `data` are the elements (IFC) or the
 * entities (DXF). An IFC dataset also has the long tables `_properties`, `_quantities` and `_entities`, and the facts
 * in `_meta.model`. The original file is kept in `_files`, so a model travels whole in bundles and through devices;
 * the 3D geometry is computed from it when the model is opened (engines/ifc) and the drawing of a DXF is kept as SVG. An IFC file
 * without elements is taken in for what else it holds (hasOther: a schedule, costs, a site, a library); one with nothing is refused.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model', ['data/datasets', 'data/dataset-files', 'data/ifc-step', 'data/dxf', 'platform/text', 'data/dxf-place', 'data/ifc-names', 'data/model-size', 'data/model-whole', 'data/whole-tables', 'data/model-part'], (datasets, files, step, dxf, markup, dxfPlace, ifcNames, sizes, modelWhole, wholeTables, modelPart) => {
    const IFC_COLUMNS = [{ name: 'id', type: 'integer' }, { name: 'guid', type: 'text' }, { name: 'typ', type: 'text' }, { name: 'kategori', type: 'text' }, { name: 'namn', type: 'text' }, { name: 'beskrivning', type: 'text' }, { name: 'objekttyp', type: 'text' }, { name: 'tagg', type: 'text' }, { name: 'vaning', type: 'text' }, { name: 'typnamn', type: 'text' }, { name: 'material', type: 'text' }, { name: 'klassificering', type: 'text' }, { name: 'egenskaper', type: 'text' }, { name: 'mangder', type: 'text' }];
    const DXF_COLUMNS = [{ name: 'id', type: 'integer' }, { name: 'typ', type: 'text' }, { name: 'lager', type: 'text' }, { name: 'farg', type: 'text' }, { name: 'langd', type: 'number' }, { name: 'area', type: 'number' }, { name: 'text', type: 'text' }, { name: 'x', type: 'number' }, { name: 'y', type: 'number' }];
    /** The column a drawing with layouts has after the others: the layout an object lies on, empty for the model. */
    const LAYOUT_COLUMN = { name: 'layout', type: 'text' };
    const PROPERTY_FIELDS = ['id', 'uppsattning', 'namn', 'varde', 'tal', 'enhet', 'kalla'];
    const QUANTITY_FIELDS = ['id', 'uppsattning', 'namn', 'varde', 'slag', 'enhet'];
    const ENTITY_FIELDS = ['id', 'typ', 'attribut'];
    /** `del_av_typ`: the type an entity is a part of, so that a question can leave out what stands nowhere in the building (P-2637). */
    const ENTITY_TABLE = ['id integer primary key', 'typ text', 'attribut text', 'del_av_typ integer'];
    /** @param {Array<[number, number]>} list @returns {string[]} the statements that mark them */
    const typePartMarks = (list) => { const by = new Map(); for (const [id, type] of list) by.set(type, (by.get(type) || []).concat(Number(id))); return Array.from(by, ([type, ids]) => `update _entities set del_av_typ = ${Number(type)} where id in (${ids.join(',')})`); };
    const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";

    const isModel = (meta) => !!meta && meta.kind === 'model';
    /**
     * A library without elements of its own (an IfcProjectLibrary, or classification systems with their classes, such as a
     * classification file): a model all the same, which Ändra takes classes from (data/class-library).
     */
    const isLibrary = (summary) => (summary.types || []).some((x) => x && (x.name === 'IfcProjectLibrary' || x.name === 'IfcClassificationReference') && x.count > 0);
    /** What a file may hold beside elements: time and costs, places, groups, actors, resources and types (P-734). */
    const OTHER = /^Ifc(?!Rel)(Task|Event|Procedure|WorkPlan|WorkSchedule|WorkCalendar|CostSchedule|CostItem|Site|Building|BuildingStorey|Facility\w*|Bridge\w*|Road\w*|Railway\w*|MarineFacility|MarinePart|Space|SpatialZone|Group|System|(Building|Built|Distribution)System|DistributionCircuit|Zone|Asset|Inventory|ActionRequest|ProjectOrder|Permit|Actor|Occupant|StructuralAnalysisModel|(Simple|Complex)?PropertyTemplate|PropertySetTemplate|\w+Resource|\w+Type|(Door|Window)Style)$/;
    /** @param {any} summary @returns {boolean} whether a file without elements still holds something to work with */
    const hasOther = (summary) => isLibrary(summary) || (summary.types || []).some((x) => x && x.count > 0 && OTHER.test(x.name));
    const isDxf = (meta) => isModel(meta) && !!meta.model && meta.model.format === 'dxf';

    async function saveFacts(handle, info) {
      handle.meta.model = info;
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['model', JSON.stringify(info)]);
    }

    /** The first STEP id that stands on two rows of an IFC file, 0 without one. @param {Uint8Array} bytes */
    function idTwice(bytes) {
      let seen = new Uint8Array(1 << 16);
      for (let i = bytes.indexOf(10); i >= 0; i = bytes.indexOf(10, i + 1)) {
        let k = i + 1; if (bytes[k] !== 35) continue;
        let id = 0; for (k += 1; bytes[k] >= 48 && bytes[k] <= 57 && id < 1e9; k++) id = id * 10 + bytes[k] - 48;
        while (bytes[k] === 32) k++;
        if (bytes[k] !== 61 || id >= 1e9) continue;
        const at = Math.floor(id / 8); const bit = 1 << (id % 8);
        if (at >= seen.length) { const more = new Uint8Array(at * 2); more.set(seen); seen = more; }
        if (seen[at] & bit) return id;
        seen[at] |= bit;
      }
      return 0;
    }

    /**
     * An IFC file as a model dataset; `attachments` are files that came with it (an application's drawings and report), kept beside the
     * original as kind `bilaga`.
     * `converted` says where a file made by the app came from (an IFCX file, engines/ifcx) and stays in the facts.
     * @param {{name: string, fileName: string, bytes: Uint8Array, source?: any, description?: string, onProgress?: (share: number) => void, attachments?: Array<{name: string, type?: string, bytes: Uint8Array}>, converted?: any, use?: (id: string) => Promise<any>}} input
     *   use: the file is only to be read as a dataset (a candidate the checks try): the work done with its id, whose answer is given; the
     *   dataset is never listed, saved or announced, and is gone afterwards
     */
    async function createIfcDataset(input) {
      sizes.read(input.bytes.byteLength);
      const handle = await datasets.createEmpty({ name: input.name, columns: IFC_COLUMNS, kind: 'model', source: input.source || null, description: input.description || '' });
      try {
        const e = handle.engine;
        await e.run('create table _properties (id integer, uppsattning text, namn text, varde text, tal real, enhet text, kalla text)');
        await e.run('create table _quantities (id integer, uppsattning text, namn text, varde real, slag text, enhet text)');
        await e.run(`create table _entities (${ENTITY_TABLE.join(', ')})`);
        await ifcNames.mark(e);
        let inTypes = /** @type {Array<[number, number]>} */ ([]);
        const summary = await step.tables(input.bytes, {
          onTypeParts: (list) => { inTypes = list; },
          onProgress: input.onProgress,
          onRows: async (table, rows) => {
            if (table === 'elements') await datasets.appendImportRows(handle, rows);
            else if (table === 'properties') await e.insertRows('_properties', PROPERTY_FIELDS, rows);
            else if (table === 'quantities') await e.insertRows('_quantities', QUANTITY_FIELDS, rows);
            else await e.insertRows('_entities', ENTITY_FIELDS, rows);
          },
        });
        if (inTypes.length) await e.execMany(typePartMarks(inTypes));
        if (!summary.rows && !hasOther(summary)) throw new Error(D.t('model.err.noelements'));
        await modelWhole.checkTables(e, summary);
        await e.run('create index _properties_id on _properties (id)');
        await e.run('create index _quantities_id on _quantities (id)');
        await files.put(handle, [{ name: input.fileName, kind: 'original', type: 'application/x-step', bytes: input.bytes }]
          .concat((input.attachments || []).map((a) => ({ name: a.name, kind: 'bilaga', type: a.type || 'application/octet-stream', bytes: a.bytes })), input.pictures || []));
        summary.file = input.fileName;
        if (input.converted) summary.converted = input.converted;
        await saveFacts(handle, summary);
        if (input.use) { handle.passing = true; const out = await input.use(handle.meta.id); datasets.abortImport(handle); return out; }
        return await datasets.finishImport(handle, {});
      } catch (err) {
        datasets.abortImport(handle);
        const twice = /UNIQUE constraint failed: _entities/.test(String((err && err.message) || err)) ? idTwice(input.bytes) : 0;
        throw twice ? Object.assign(new Error(D.t('model.err.twice.read', { id: '#' + twice })), { cause: err }) : sizes.told(err, input.bytes.byteLength);
      }
    }

    /**
     * A DXF file as a model dataset. `place` is the unit and the coordinate system the person confirmed (data/dxf-place).
     * @param {{name: string, fileName: string, bytes: Uint8Array, source?: any, description?: string, place?: any}} input
     */
    async function createDxfDataset(input) {
      const parsed = await dxf.read(input.bytes);
      const place = dxfPlace.normalize(input.place);
      const handle = await datasets.createEmpty({ name: input.name, columns: DXF_COLUMNS.concat(parsed.summary.layouts ? [LAYOUT_COLUMN] : []), kind: 'model', source: input.source || null, description: input.description || '' });
      try {
        for (let i = 0; i < parsed.rows.length; i += 5000) await datasets.appendImportRows(handle, parsed.rows.slice(i, i + 5000));
        await files.put(handle, [
          { name: input.fileName, kind: 'original', type: 'image/vnd.dxf', bytes: input.bytes },
          { name: 'ritning.svg', kind: 'preview', type: 'image/svg+xml', bytes: new TextEncoder().encode(parsed.svg) },
        ]);
        parsed.summary.file = input.fileName;
        if (place) parsed.summary.place = place;
        await saveFacts(handle, parsed.summary);
        return await datasets.finishImport(handle, {});
      } catch (err) { datasets.abortImport(handle); throw err; }
    }

    /**
     * A changed IFC file becomes the dataset's content, inside an operation's savepoint (data/ifc-ops): the element, property,
     * quantity and entity tables are rebuilt from it, the original in `_files` is replaced and the facts in `_meta.model`
     * renewed, all in one moment (data/whole-tables), so that who reads the model meanwhile gets the old or the new. The element ids follow the file, so a selection in memory is dropped by the content change as usual. The facts'
     * `maxId` stays the highest STEP id any version of the model in the dataset has had, which the wheel gives no new entity and
     * writes into the file as a guard when the file's own is lower (python/dataspatium.py `_ifc_hold_ids`): an id deleted in one
     * version never comes back in the next (ifcmerge merges on ids).
     * @param {{engine: any, datasetId?: string, ai?: boolean|{own: any[]}}} ctx ai: an AI's change (own: the person's own steps in it), which may not touch the model's approvals (data/approval-guard) @param {Uint8Array} bytes @param {string} fileName
     * @param {any} [part] the wheel's word of what the change reached: then only those rows are written (data/model-part)
     * @returns {Promise<any>} the new facts; with `part` it fails with the code 'part' when the whole file is needed, and the step is to be taken back and done without it
     */
    /** The columns of the tables that are read of an IFC file. */
    const TABLE_FIELDS = { data: IFC_COLUMNS.map((c) => c.name), _properties: PROPERTY_FIELDS, _quantities: QUANTITY_FIELDS, _entities: ENTITY_FIELDS };
    /**
     * Makes the tables anew from the file that the model has, which is not touched (data/tables-later). Nobody has changed anything: it is no step and
     * is not told of as one. @param {string} id @param {{name: string, bytes: Uint8Array}} file
     */
    async function rebuildTables(id, file, still = () => true) {
      const handle = await datasets.ensureOpen(id); const facts = await replaceOriginal({ engine: handle.engine, datasetId: id, same: true, still }, file.bytes, file.name);
      await datasets.refreshCounts(handle); await datasets.saveWhole(id); return facts;
    }
    async function replaceOriginal(ctx, bytes, fileName, part) {
      sizes.read(bytes.byteLength);
      const e = ctx.engine;
      if (ctx.ai) { const guard = await D.ensure(['draw'], () => D.require('data/approval-guard')); await guard.version((await forPython(e)).ifc, bytes, ctx.ai.own); }
      let before = 0; let converted = null; const fields = TABLE_FIELDS;
      if (part) {
        let was = null; try { was = JSON.parse((await e.exec("select value from _meta where key = 'model'"))[0].values[0][0]); } catch (_err) { /* no facts yet */ }
        const facts = was && was.file === fileName ? await modelPart.mend(e, was, part, bytes, fields) : null;
        if (!facts) throw Object.assign(new Error('the whole file is needed'), { code: 'part' });
        await e.run('insert or replace into _meta (key, value) values (?, ?)', ['model', JSON.stringify(facts)]); return told(facts);
      }
      try { const r = await e.exec("select value from _meta where key = 'model'"); const was = JSON.parse(r[0].values[0][0]); before = Number(was.maxId) || 0; converted = was.converted || null; } catch (_err) { /* no facts yet */ }
      const next = await wholeTables.staged(e, fields, { _entities: ENTITY_TABLE });
      let summary; let inTypes = /** @type {Array<[number, number]>} */ ([]);
      try {
        summary = await step.tables(bytes, { onTypeParts: (list) => { inTypes = list; }, onRows: (table, rows) => next.insert(table === 'elements' ? 'data' : table === 'properties' || table === 'quantities' ? '_' + table : '_entities', rows) });
        if (!summary.rows && !hasOther(summary)) throw new Error(D.t('model.err.noelements'));
        // What did not come whole is refused, before it takes the old model's place.
        await modelWhole.checkTables(e, summary, next.name);
      } catch (err) { await next.drop(); throw err; }
      await files.ensureTable(e);
      summary.file = fileName;
      summary.maxId = Math.max(Number(summary.maxId) || 0, before);
      if (converted) summary.converted = converted;
      // Asked in the moment before the tables take their place: who began something meanwhile goes before them.
      const made = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); // the rows have other numbers from here on (data/undo-keep madeOf)
      const put = () => { if (ctx.still && !ctx.still()) throw Object.assign(new Error('the model is being changed'), { code: 'moved' }); return [...(ctx.same ? [{ sql: 'insert or replace into _meta (key, value) values (?, ?)', params: ['tablesMade', made] }] : [`delete from ${files.TABLE} where kind = 'original'`,
        { sql: `insert into ${files.TABLE} (name, kind, type, size, bytes) values (?, ?, ?, ?, ?)`, params: [fileName, 'original', 'application/x-step', bytes.byteLength, bytes] }]),
        { sql: 'insert or replace into _meta (key, value) values (?, ?)', params: ['model', JSON.stringify(summary)] }, ...typePartMarks(inTypes)]; };
      try { await next.swap(put); } catch (err) { if (ctx.still) await next.drop(); throw err; }
      return told(summary);
      /** The open handle's record is what gets saved and listed: its facts are kept current too. @param {any} facts */
      async function told(facts) {
        if (ctx.datasetId) { files.clearUrls(ctx.datasetId); try { (await datasets.ensureOpen(ctx.datasetId)).meta.model = facts; } catch (_err) { /* not open */ } }
        return facts;
      }
    }

    /**
     * Raise the facts' `maxId` of an IFC dataset to an id the model is known to have had elsewhere (a CDE version's
     * `ifc_max_step_id`, api/families/opencde); never lowers it.
     * @param {string} id @param {any} maxId @returns {Promise<boolean>} whether it was raised
     */
    async function raiseMaxId(id, maxId) {
      const n = Math.floor(Number(maxId));
      if (!Number.isFinite(n) || n <= 0) return false;
      const handle = await datasets.ensureOpen(id);
      if (!isModel(handle.meta) || isDxf(handle.meta) || !handle.meta.model) return false;
      if ((Number(handle.meta.model.maxId) || 0) >= n) return false;
      await saveFacts(handle, Object.assign({}, handle.meta.model, { maxId: n }));
      await datasets.save(id);
      return true;
    }

    /** The original file of a model. @returns {Promise<{name: string, bytes: Uint8Array}|null>} */
    async function original(id) {
      // The file may be replaced by one of another name between the two questions: then it is asked for again.
      for (let last = ''; ;) {
        const list = await files.list(id, 'original');
        if (!list.length || list[0].name === last) return null;
        const f = await files.read(id, list[0].name, 'original');
        if (f) return { name: list[0].name, bytes: f.bytes };
        last = list[0].name;
      }
    }
    /**
     * The model for Python: its IFC file alone, with its name and the highest STEP id kept for the dataset, whose tables and drawn shapes
     * Python never reads (P-2040); none larger than it holds, together with what it is given beside it.
     * @param {any} engine the dataset's own @param {number} [beside] the bytes of the files Python is given too @returns {Promise<{ifc: Uint8Array, name: string, maxId: number}>}
     */
    async function forPython(engine, beside = 0) {
      const { name, size } = await fileOf(engine); sizes.python(size, sizes.LIMITS.change, beside);
      const [facts] = await engine.exec("select value from _meta where key = 'model'"); let maxId = 0;
      try { maxId = Number(JSON.parse(facts.values[0][0]).maxId) || 0; } catch (_e) { /* no facts yet */ }
      const [file] = await engine.exec("select bytes from _files where kind = 'original' order by name limit 1"); const raw = file.values[0][0];
      return { ifc: raw instanceof Uint8Array ? raw : new Uint8Array(raw), name, maxId };
    }
    /** The model's file by name and size, without reading it. @param {any} engine @returns {Promise<{name: string, size: number}>} */
    async function fileOf(engine) {
      const [found] = await engine.exec("select name, size from _files where kind = 'original' order by name limit 1").catch(() => []);
      if (!found || !found.values.length) throw new Error(D.t('op.err.ifc.notmodel'));
      return { name: String(found.values[0][0]), size: Number(found.values[0][1]) || 0 };
    }
    /**
     * Whether a model's kept facts may lack systems or parties: they held at most 200 of each kind before P-1575's mend, less those that
     * held no element, and the facts of a file read since then say that all are there. @param {any} meta
     */
    function isCutShort(meta) {
      const facts = meta && isModel(meta) && !isDxf(meta) && meta.model; if (!facts || facts.allGroups || !Array.isArray(facts.groups)) return false;
      return ['system', 'party'].some((kind) => facts.groups.filter((/** @type {any} */ g) => g.kind === kind).length >= 100);
    }
    /** The groups read again from the files, by model and version. @type {Map<string, Promise<any[]|null>>} */ const readAgain = new Map();
    /**
     * A model's record with all its systems and parties: read again from its file, once per version, when the facts were kept while they were
     * cut short; the record as it is otherwise, or when the file cannot be read. Nothing is saved: the next change of the model writes them.
     * @param {any} meta
     */
    async function whole(meta) {
      if (!isCutShort(meta)) return meta;
      const key = meta.id + ':' + (meta.updatedAt || '') + datasets.waits(meta.id);
      if (!readAgain.has(key)) {
        if (readAgain.size > 7) readAgain.clear();
        readAgain.set(key, original(meta.id).then(async (file) => (file && file.bytes ? (await step.summary(file.bytes)).groups : null)));
      }
      const groups = await /** @type {Promise<any[]|null>} */ (readAgain.get(key)).catch((err) => { readAgain.delete(key); D.log('model', 'groups', err); return null; });
      if (groups) meta.model = Object.assign({}, meta.model, { groups, allGroups: true });
      return meta;
    }
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const NUM = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?';
    const NUMBER = new RegExp(`^${NUM}$`, 'i');
    const ROTATE = new RegExp(`^rotate\\(\\s*${NUM}(?:[\\s,]+${NUM}[\\s,]+${NUM})?\\s*\\)$`, 'i');
    const MATRIX = new RegExp(`^matrix\\(${NUM}(?: ${NUM}){5}\\)$`, 'i');
    const num = (v) => (NUMBER.test(v) ? v : null);
    const paint = (v) => (/^(?:#[0-9a-f]{6}|none|currentcolor)$/i.test(v) ? v : null);
    /** What each element of a drawing may hold: its attributes with their checks, and the elements inside it. */
    const DRAWING = {
      g: { attrs: { 'data-layer': (v) => v, 'data-layout': (v) => v, 'data-box': (v) => (new RegExp(`^${NUM}(?: ${NUM}){3}$`, 'i').test(v) ? v : null), 'data-id': (v) => (/^\d{1,9}$/.test(v) ? v : null), display: (v) => (v === 'none' ? v : null), stroke: paint, fill: paint, color: paint }, kids: ['g', 'path', 'circle', 'text'] },
      path: { attrs: { d: (v) => (/^[MLZ0-9eE.,\s+-]+$/i.test(v) ? v : null) }, fixed: ' vector-effect="non-scaling-stroke"', kids: [] },
      circle: { attrs: { cx: num, cy: num, r: num }, fixed: ' vector-effect="non-scaling-stroke"', kids: [] },
      text: { attrs: { x: num, y: num, 'font-size': num, 'text-anchor': (v) => (v === 'middle' || v === 'end' ? v : null), transform: (v) => (ROTATE.test(v) || MATRIX.test(v) ? v : null) }, fixed: ' fill="currentColor" stroke="none"', kids: [], text: true },
    };
    /** @type {{raw: string, clean: string|null}|null} */ let lastDrawing = null;
    /**
     * A drawing as the app's own DXF reader writes it (data/dxf), rebuilt from that alone: groups by layer and object, paths,
     * points and texts, with numbers, path data, #rrggbb colours, rotations and the layer's name as attributes, and the text as
     * text. Everything else in a stored drawing (scripts, pictures, links, styles, other elements and attributes) is left out,
     * because a dataset from a package, a workspace or GitHub carries the drawing as it was stored. The converter's own style
     * rule becomes attributes, so that nothing in the drawing can style the page around it. Null when it is not an SVG.
     * @param {string} raw @returns {string|null}
     */
    function cleanDrawing(raw) {
      if (lastDrawing && lastDrawing.raw === raw) return lastDrawing.clean;
      const doc = new DOMParser().parseFromString(String(raw || ''), 'image/svg+xml');
      const root = doc.documentElement;
      let clean = null;
      if (root && root.namespaceURI === SVG_NS && root.localName === 'svg' && !doc.getElementsByTagName('parsererror').length) {
        const box = String(root.getAttribute('viewBox') || '').trim().split(/[\s,]+/);
        const viewBox = box.length === 4 && box.every((p) => NUMBER.test(p)) ? box.join(' ') : '0 0 1 1';
        const out = [`<svg xmlns="${SVG_NS}" viewBox="${viewBox}" stroke="currentColor" fill="none" stroke-width="1" font-family="sans-serif">`];
        const write = (el, depth) => {
          const rule = DRAWING[el.localName];
          if (!rule || el.namespaceURI !== SVG_NS || depth > 64) return;
          let attrs = '';
          for (const [name, check] of Object.entries(rule.attrs)) {
            if (!el.hasAttribute(name)) continue;
            const v = check(String(el.getAttribute(name)).trim());
            if (v !== null) attrs += ` ${name}="${markup.escapeHtml(v)}"`;
          }
          out.push(`<${el.localName}${attrs}${rule.fixed || ''}>`);
          if (rule.text) out.push(markup.escapeHtml(el.textContent || ''));
          else for (const kid of Array.from(el.children)) if (rule.kids.includes(kid.localName)) write(kid, depth + 1);
          out.push(`</${el.localName}>`);
        };
        for (const kid of Array.from(root.children)) if (kid.localName === 'g') write(kid, 0);
        out.push('</svg>');
        clean = out.join('');
      }
      lastDrawing = { raw, clean };
      return clean;
    }
    /**
     * A drawing far from zero for its size (in map coordinates), moved near it: a browser draws with seven digits, so that at 6 580 000
     * half a metre is lost. `data-origin` of the svg holds what was taken off, x and y down; the layouts lie in paper units and stay.
     * @param {string} svg as cleanDrawing writes it @returns {string}
     */
    function nearZero(svg) {
      const box = /viewBox="([^"]+)"/.exec(svg);
      const [x, y, w, h] = box ? box[1].trim().split(/\s+/).map(Number) : [];
      if (!(Math.max(Math.abs(x), Math.abs(y)) > 500 * Math.max(w, h))) return svg;
      const ox = Math.round(x); const oy = Math.round(y);
      const less = (v, o) => String(Math.round((Number(v) - o) * 1e6) / 1e6);
      const both = (s) => s.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, a, b) => `${less(a, ox)} ${less(b, oy)}`);
      const cut = svg.indexOf('<g data-layout='); const end = cut < 0 ? svg.length : cut;
      return svg.slice(0, end)
        .replace(/ viewBox="[^"]+"/, () => ` viewBox="${less(x, ox)} ${less(y, oy)} ${w} ${h}" data-origin="${ox} ${oy}"`)
        .replace(/ d="([^"]*)"/g, (_, d) => ` d="${both(d)}"`)
        .replace(/ (c?)([xy])="(-?[\d.]+)"/g, (_, c, k, v) => ` ${c}${k}="${less(v, k === 'x' ? ox : oy)}"`)
        .replace(/ transform="rotate\((-?[\d.]+) ([^)]+)\)"/g, (_, r, at) => ` transform="rotate(${r} ${both(at)})"`) + svg.slice(end);
    }
    let lastNear = /** @type {{clean: string, near: string}|null} */ (null);
    /** The SVG drawing of a DXF dataset, rebuilt from what the DXF reader writes (cleanDrawing) and moved near zero (nearZero), or null. */
    async function drawing(id) {
      const f = await files.read(id, 'ritning.svg', 'preview');
      const clean = f ? cleanDrawing(new TextDecoder().decode(f.bytes)) : null;
      if (!clean) return null;
      if (!lastNear || lastNear.clean !== clean) lastNear = { clean, near: nearZero(clean) };
      return lastNear.near;
    }
    async function rowsOf(id, sql) {
      const handle = await datasets.ensureOpen(id);
      const r = await handle.engine.exec(sql);
      if (!r[0]) return [];
      return r[0].values.map((row) => Object.fromEntries(r[0].columns.map((c, i) => [c, row[i]])));
    }
    /** One element or entity. */
    async function element(id, elementId) { return (await rowsOf(id, `select * from data where id = ${Number(elementId)}`))[0] || null; }
    /** The filter Status as text (P-959): the statuses shown with | between them, NO_STATUS for the elements without one, and a | alone for none of them. */
    const NO_STATUS = '-';
    /** @param {string[]} list */
    const statusText = (list) => list.join('|') || '|';
    /** @param {string} text @returns {string[]} */
    const statusesOf = (text) => String(text || '').split('|').filter(Boolean);
    /** An element's properties, grouped in order by set. */
    /** The values of Status in the elements' Pset_*Common, with how many elements have each (the filter Status, PLAN 25 T1). */
    function statuses(id) { return rowsOf(id, "select varde as name, count(distinct id) as count from _properties where namn = 'Status' and uppsattning like 'Pset%Common' and varde is not null and varde <> '' group by varde order by varde"); }
    function properties(id, elementId) { return rowsOf(id, `select uppsattning, namn, varde, tal, enhet, kalla from _properties where id = ${Number(elementId)} order by kalla, uppsattning, namn`); }
    /**
     * The property and quantity sets elements hold of their own, not their type's, with the elements that hold each, by name
     * (Ändra de markerade's Ta bort uppsättning, B-194). @param {string} id @param {number[]} ids
     * @returns {Promise<Array<{name: string, qto: boolean, ids: number[]}>>}
     */
    async function heldSets(id, ids) {
      const list = ids.map(Number).filter(Number.isFinite).join(',');
      if (!list) return [];
      const out = [];
      for (const [qto, sql] of [[false, `select uppsattning as name, group_concat(distinct id) as ids from _properties where id in (${list}) and coalesce(kalla, '') <> 'typ' and coalesce(uppsattning, '') <> '' group by uppsattning`],
        [true, `select uppsattning as name, group_concat(distinct id) as ids from _quantities where id in (${list}) and coalesce(uppsattning, '') <> '' group by uppsattning`]]) {
        let rows = [];
        try { rows = await rowsOf(id, sql); } catch (_err) { rows = []; }  // a model read from a server has no _quantities
        for (const r of rows) out.push({ name: String(r.name), qto, ids: String(r.ids || '').split(',').map(Number).filter(Number.isFinite).sort((a, b) => a - b) });
      }
      return out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : Number(a.qto) - Number(b.qto)));
    }
    /** The single values some elements have in their own sets, not their type's, as the file writes them. @param {string} id @param {number[]} ids @returns {Promise<any[]>} */
    function ownValues(id, ids) { return rowsOf(id, `select id, uppsattning, namn, varde, enhet from _properties where id in (${ids.map(Number).filter(Number.isFinite).join(',') || 'null'}) and coalesce(kalla, '') <> 'typ' and coalesce(varde, '') <> ''`); }
    /** The quantities of some elements in SI, one per element and name (the largest where two sets have the name). @param {string} id @param {number[]} ids @returns {Promise<any[]>} */
    function quantitiesOf(id, ids) { return rowsOf(id, `select id, namn, max(varde) as varde from _quantities where id in (${ids.map(Number).join(',') || 'null'}) and varde is not null group by id, namn`); }
    /** An element's quantities in SI units. */
    function quantities(id, elementId) { return rowsOf(id, `select uppsattning, namn, varde, slag, enhet from _quantities where id = ${Number(elementId)} order by uppsattning, namn`); }

    /**
     * WHERE clause of the view's filter (text search and, for IFC, type and storey; for DXF, layer and type).
     * @param {{search?: string, typ?: string, vaning?: string, lager?: string}} filter @param {boolean} dxfDrawing
     */
    function whereOf(filter, dxfDrawing, groups) {
      const parts = [];
      if (filter.typ) parts.push(`typ = ${q(filter.typ)}`);
      // With what stands on another storey and belongs to this one too (`further`, P-1242).
      const also = (filter.vaning && filter.further || []).map(Number).filter(Number.isFinite);
      if (filter.vaning) parts.push(also.length ? `(vaning = ${q(filter.vaning)} or id in (${also.join(', ')}))` : `vaning = ${q(filter.vaning)}`);
      if (filter.lager) parts.push(`lager = ${q(filter.lager)}`);
      // Status as IFC has it, in Pset_*Common (PLAN 25 T1), on the element or its type.
      if (filter.status) {
        const held = "select id from _properties where namn = 'Status' and uppsattning like 'Pset%Common' and varde"; const list = statusesOf(filter.status); const named = list.filter((x) => x !== NO_STATUS);
        const any = named.length ? [`id in (${held} ${named.length > 1 ? `in (${named.map(q).join(', ')})` : '= ' + q(named[0])})`] : []; if (list.includes(NO_STATUS)) any.push(`id not in (${held} is not null and varde <> '')`);
        parts.push(any.length > 1 ? `(${any.join(' or ')})` : any[0] || '0');
      }
      // A system or a party: the elements the file assigns to it (the facts' groups, data/ifc-step groupsOf).
      for (const kind of ['system', 'party']) {
        if (!filter[kind]) continue;
        const g = (groups || []).find((x) => x.kind === kind && x.name === filter[kind]);
        // The file's own party answers for the elements without one of their own (data/model-parties, P-86).
        if (g && g.rest) { const list = (ids) => ids.map(Number).filter(Number.isFinite).join(', '); parts.push(g.rest.length ? `(id in (${list(g.ids) || 'null'}) or id not in (${list(g.rest)}))` : '1'); } else parts.push(g && g.ids.length ? `id in (${g.ids.map(Number).filter(Number.isFinite).join(', ')})` : '0');
      }
      const text = String(filter.search || '').trim().replace(/[%_]/g, ' ');
      if (text) {
        const like = q('%' + text + '%');
        const cols = dxfDrawing ? ['typ', 'lager', 'text'] : ['typ', 'namn', 'tagg', 'guid', 'objekttyp', 'typnamn', 'material', 'klassificering', 'egenskaper'];
        parts.push('(' + cols.map((c) => `${c} like ${like}`).join(' or ') + ')');
      }
      return parts.length ? ' where ' + parts.join(' and ') : '';
    }

    /**
     * Välj lika: the WHERE clause (without `where`) and its parameters for the elements of `data` that share something with an
     * element: `class` its class, `type` its class and type name, `material` its material, `container` its storey, and `value` the
     * value of one of its properties or quantities (`prop`; a quantity matches within a millionth of its size, as two programs may
     * compute the same volume a little differently). Null when the element has no such value.
     * @param {any} element a row of `data` (data/model element)
     * @param {'class'|'type'|'material'|'container'|'value'} by
     * @param {{kind?: 'property'|'quantity', set: string|null, name: string, value: any}} [prop]
     * @returns {{sql: string, params: any[]}|null}
     */
    function similarWhere(element, by, prop) {
      const e = element || {};
      const has = (v) => v !== null && v !== undefined && v !== '';
      if (by === 'class') return has(e.typ) ? { sql: 'typ = ?', params: [e.typ] } : null;
      if (by === 'type') return has(e.typ) && has(e.typnamn) ? { sql: 'typ = ? and typnamn = ?', params: [e.typ, e.typnamn] } : null;
      if (by === 'material') return has(e.material) ? { sql: 'material = ?', params: [e.material] } : null;
      if (by === 'container') return has(e.vaning) ? { sql: 'vaning = ?', params: [e.vaning] } : null;
      if (by !== 'value' || !prop || !has(prop.name) || !has(prop.value)) return null;
      const set = has(prop.set) ? prop.set : null;
      if (prop.kind === 'quantity') {
        const v = Number(prop.value);
        if (!Number.isFinite(v)) return null;
        return { sql: 'id in (select id from _quantities where uppsattning is ? and namn = ? and abs(varde - ?) <= ?)', params: [set, prop.name, v, 1e-6 * Math.max(1, Math.abs(v))] };
      }
      return { sql: 'id in (select id from _properties where uppsattning is ? and namn = ? and varde = ?)', params: [set, prop.name, String(prop.value)] };
    }

    return { IFC_COLUMNS, DXF_COLUMNS, PROPERTY_FIELDS, QUANTITY_FIELDS, ENTITY_FIELDS, isModel, isDxf, createIfcDataset, createDxfDataset, replaceOriginal, rebuildTables, TABLE_FIELDS, hasOther, raiseMaxId, original, forPython, fileOf, whole, drawing, nearZero, cleanDrawing, element, properties, ownValues, quantities, quantitiesOf, heldSets, statuses, NO_STATUS, statusText, statusesOf, whereOf, similarWhere, rowsOf };
  });
})();
