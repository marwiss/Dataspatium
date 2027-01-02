// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Checklists per IFC class for the building site (P-336, T5): a few questions a class, the person's own to change, kept in the browser.
 * `formOf` makes of a model's elements and their questions a form for the phone (data/field-collect, mobile/checklist), one row an
 * element and question; the rows come back into a table of inspections linked to the model. `results` reads that table, `statuses` its
 * statuses for the server (data/element-status), and `issuesFile` makes a BCF issue of each deviation, with its element, note and photo.
 * No server is needed: the statuses the form may ask for are the server's own, or without one the person's own list (`statusList`, P-3335),
 * and then they stay in that table, where `latest` reads what each element is now.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/site-checklists', ['platform/storage/idb', 'data/datasets', 'data/bcf-xml', 'data/comments', 'data/dataset-files', 'data/element-status', 'ui/i18n'], (idb, datasets, bcfXml, comments, dsFiles, elementStatus, i18n) => {
    const { t } = i18n;
    const KEY = 'site.checklists';
    const ISSUED = 'site.checklists.issued:';
    const STATUSES = 'site.statuses'; const MAX_STATUSES = 20;
    /** The statuses to begin with, in the app's words. */
    const STATUS_CODES = ['not_started', 'in_progress', 'installed', 'inspected', 'deviation'];
    /** A form's elements, a list's questions and a question's length, at most: it is to be read standing up. */
    const MAX_ELEMENTS = 500; const MAX_QUESTIONS = 20; const MAX_TEXT = 200;
    /** Nearer the building's middle than this part of its size, an element stands on no side of it. */
    const MIDDLE = 0.08;
    /** The classes with a list from the start; the words are the app's own. */
    const DEFAULTS = ['IfcDoor', 'IfcWindow', 'IfcWall', 'IfcSlab', 'IfcSpace', 'IfcFlowTerminal'];
    const RESULTS = ['ok', 'avvikelse', 'ej_aktuellt'];
    const COLUMNS = ['globalid', 'objekt', 'klass', 'plan', 'kontroll', 'resultat', 'anmarkning', 'status'];
    /** The columns the form fills in by itself, with a name of their own. */
    const LABELS = COLUMNS.slice(0, 5);
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    /** A row's time: the table keeps it in UTC without saying so (data/types), the server wants it said. NaN when it is none. */
    const timeOf = (s) => Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(String(s)) ? String(s) : String(s || '').replace(' ', 'T') + 'Z');
    const isClass = (s) => /^Ifc[A-Z][A-Za-z0-9]{1,60}$/.test(s);
    /** One question a line, without empty lines and repetitions. @param {string} text @returns {string[]} */
    const questionsOf = (text) => Array.from(new Set(String(text || '').split('\n').map((x) => x.trim().slice(0, MAX_TEXT)).filter(Boolean))).slice(0, MAX_QUESTIONS);

    /** The lists by class: the person's own, else the app's. @returns {Promise<Record<string, string[]>>} */
    async function lists() { return listsOf(await idb.getSetting(KEY, null)); }
    /** @param {any} kept @returns {Record<string, string[]>} */
    function listsOf(kept) {
      const out = {};
      if (kept && typeof kept === 'object') { for (const [c, v] of Object.entries(kept)) if (isClass(c) && Array.isArray(v)) out[c] = questionsOf(v.join('\n')); } else for (const c of DEFAULTS) out[c] = questionsOf(t('sitecheck.default.' + c));
      return out;
    }
    /** Keep a class's list; an empty one takes the class away. @param {string} cls @param {string} text */
    async function setList(cls, text) {
      if (!isClass(cls)) throw new Error(t('sitecheck.err.class'));
      const list = questionsOf(text);
      return idb.changeSetting(KEY, null, (was) => { const all = listsOf(was); if (list.length) all[cls] = list; else delete all[cls]; return all; });
    }
    const reset = () => idb.deleteSetting(KEY);
    /** The statuses of the person's own list, for a model without a server; a status is its own code, so that the table reads as it was written. @param {string} [text] one a line; the list kept, or the app's, when left out @returns {Promise<Array<{code: string, title: string}>>} */
    async function statusList(text) {
      const from = text === undefined ? await idb.getSetting(STATUSES, null) : text; const list = questionsOf(typeof from === 'string' && from.trim() ? from : STATUS_CODES.map((c) => t('elstatus.code.' + c)).join('\n'));
      return list.slice(0, MAX_STATUSES).map((x) => ({ code: x, title: x }));
    }
    /** Keep the list; an empty one gives the app's back. @param {string} text */
    const keepStatuses = (text) => (String(text || '').trim() ? idb.setSetting(STATUSES, String(text)) : idb.deleteSetting(STATUSES));
    /** What each element is now: the last status of each among the answers, by storey and name. @param {any[]} rows of results @returns {any[]} */
    function latest(rows) {
      const by = new Map(); for (const r of rows) { if (!r.status || !r.globalid) continue; const had = by.get(r.globalid); if (!had || (timeOf(r.insamlad) || 0) >= (timeOf(had.insamlad) || 0)) by.set(r.globalid, r); }
      return Array.from(by.values()).sort((a, b) => a.plan.localeCompare(b.plan) || a.objekt.localeCompare(b.objekt));
    }
    /** The list of an element's class; a wall of IfcWallStandardCase has the wall's. */
    const listFor = (all, typ) => all[typ] || all[String(typ).replace(/(StandardCase|ElementedCase)$/, '')] || [];

    /** The classes of the model's elements that have a list, with how many. @param {string} id */
    async function classesOf(id) {
      const all = await lists();
      const engine = (await datasets.ensureOpen(id)).engine;
      const r = await engine.exec('select typ, vaning, count(*) from data where guid is not null group by typ, vaning');
      return (r[0] ? r[0].values : []).map((x) => ({ typ: String(x[0] || ''), storey: String(x[1] || ''), n: Number(x[2]) })).filter((x) => listFor(all, x.typ).length);
    }
    /** The elements of some classes and a storey ('' for all). @param {string} id @param {string[]} types @param {string} storey */
    async function elementsOf(id, types, storey) {
      if (!types.length) return [];
      const engine = (await datasets.ensureOpen(id)).engine;
      const r = await engine.exec(`select guid, typ, namn, vaning from data where guid is not null and typ in (${types.map(() => '?').join(', ')})${storey ? ' and vaning = ?' : ''} order by vaning, typ, namn, id limit ${MAX_ELEMENTS + 1}`, storey ? types.concat([storey]) : types);
      return (r[0] ? r[0].values : []).map((x) => ({ guid: String(x[0]), typ: String(x[1] || ''), name: String(x[2] || ''), storey: String(x[3] || '') }));
    }

    /** The elements' own marks as their labels print them (Tag, bar code, serial number, GTIN), so that a label can be typed on the phone. @param {string} id @returns {Promise<Map<string, string[]>>} by GlobalId */
    async function marksOf(id) {
      const out = new Map();
      const ids = await D.ensure(['bearbeta'], () => D.require('data/element-ids'));
      const { engine } = await datasets.ensureOpen(id); const sets = Object.values(ids.PROPERTIES);
      for (const [sql, params] of /** @type {Array<[string, any[]]>} */ ([["select guid, tagg from data where guid is not null and tagg != ''", []],
        [`select d.guid, p.varde from _properties p join data d on d.id = p.id where d.guid is not null and p.varde != '' and (${sets.map(() => '(p.uppsattning = ? and p.namn = ?)').join(' or ')})`, sets.flat()]])) {
        // A model read by an older version may lack a table or a column: its elements are found by name and GlobalId.
        try { const r = await engine.exec(sql, params); for (const [guid, mark] of r[0] ? r[0].values : []) { const had = out.get(String(guid)) || []; const s = String(mark).trim().slice(0, 200); if (s && !had.includes(s)) out.set(String(guid), had.concat([s])); } } catch (err) { D.log('site-checklists', 'marks', err); }
      }
      return out;
    }

    /**
     * What tells elements with the same name, class and storey apart (G735): the side of the building they stand on, by the compass, and
     * their length, as the drawn model has them, and a number where that is not enough. An element alone with its name gets none.
     * @param {string} id @param {Array<{guid: string, typ: string, name: string, storey: string}>} elements @returns {Promise<Map<string, string>>} by GlobalId
     */
    async function placesOf(id, elements) {
      const out = new Map(); const groups = new Map();
      for (const e of elements) { const key = JSON.stringify([e.typ, e.name, e.storey]); groups.set(key, (groups.get(key) || []).concat([e])); }
      const alike = Array.from(groups.values()).filter((list) => list.length > 1);
      if (!alike.length) return out;
      const said = await sidesOf(id).catch((err) => { D.log('site-checklists', 'the model was not drawn', err); return () => ''; });
      for (const list of alike) {
        const words = list.map((e) => said(e.guid));
        const n = new Map(); const seen = new Map(); for (const w of words) n.set(w, (n.get(w) || 0) + 1);
        list.forEach((e, i) => { const w = words[i]; const k = (seen.get(w) || 0) + 1; seen.set(w, k); out.set(e.guid, [w, n.get(w) > 1 ? t('sitecheck.place.number', { n: k }) : ''].filter(Boolean).join(', ')); });
      }
      return out;
    }
    /** An element's side of the building and its length in words, by GlobalId. @param {string} id @returns {Promise<(guid: string) => string>} */
    async function sidesOf(id) {
      const draw = await D.ensure(['draw'], () => D.require('viz/model-draw')); const meshes = await draw.meshesOf(id); const toModel = draw.toModel(meshes.coordination);
      const north = await D.require('data/model-links').northOf(id).catch(() => null); const turn = north ? north.rotation : 0;
      const r = await (await datasets.ensureOpen(id)).engine.exec('select id, guid from data where guid is not null');
      const byGuid = new Map((r[0] ? r[0].values : []).map((/** @type {any[]} */ x) => [String(x[1]), Number(x[0])]));
      const mid = (/** @type {{min: number[], max: number[]}} */ b) => toModel((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
      const size = Math.hypot(meshes.box.max[0] - meshes.box.min[0], meshes.box.max[2] - meshes.box.min[2]); const centre = mid(meshes.box);
      return (guid) => {
        const s = meshes.stats.get(byGuid.get(guid)); if (!s) return '';
        const at = mid(s); const dx = at[0] - centre[0]; const dy = at[1] - centre[1];
        const bearing = (((90 - (Math.atan2(dy, dx) * 180) / Math.PI - turn) % 360) + 360) % 360;
        const side = Math.hypot(dx, dy) < size * MIDDLE ? 'middle' : ['n', 'e', 's', 'w'][Math.round(bearing / 90) % 4];
        return [t('sitecheck.place.' + side), s.length > 0.05 ? t('sitecheck.place.length', { n: i18n.formatNumber(Math.round(s.length * 10) / 10) }) : ''].filter(Boolean).join(', ');
      };
    }

    /** The tables the phone's answers for a model come back into; measurements have their own (data/air-flow-list). @param {string} modelId */
    async function tablesOf(modelId) {
      return (await datasets.list()).filter((d) => d.field && d.field.form && d.field.form.checklist && !d.field.form.checklist.measure && d.field.form.checklist.modelId === modelId);
    }
    /**
     * The form for the phone and its package; the table the answers come back into is made the first time.
     * @param {any} ds the model @param {Array<{guid: string, typ: string, name: string, storey: string}>} elements
     * @param {Array<{code: string, title: string}>} [codes] the statuses the model's server allows, or the person's own, when an element's status is asked too
     * @returns {Promise<{pack: {blob: Blob, name: string}, form: any, tableId: string}>}
     */
    async function formOf(ds, elements, codes = []) {
      const all = await lists();
      const { collect, fieldForm } = await D.ensure(['field'], () => ({ collect: D.require('data/field-collect'), fieldForm: D.require('data/field-form') }));
      const used = {}; const marks = await marksOf(ds.id); const places = await placesOf(ds.id, elements.slice(0, MAX_ELEMENTS));
      const list = elements.slice(0, MAX_ELEMENTS).map((e) => { const items = listFor(all, e.typ); if (items.length) used[e.typ] = items; return Object.assign({ guid: e.guid, typ: e.typ, name: [e.name || e.typ, places.get(e.guid)].filter(Boolean).join(', '), storey: e.storey }, marks.has(e.guid) ? { marks: marks.get(e.guid) } : {}); }).filter((e) => used[e.typ] || codes.length);
      if (!list.length) throw new Error(t('sitecheck.err.none'));
      let table = (await tablesOf(ds.id))[0] || null;
      if (!table) table = await collect.createEmpty(t('sitecheck.table', { name: ds.name }), COLUMNS.join('\n'), { source: { kind: 'field', format: 'site-checklist', modelId: ds.id } });
      const stored = await collect.formFor(table.id);
      const config = {
        resultat: { label: t('sitecheck.result'), options: RESULTS.map((r) => ({ value: r, label: t('sitecheck.result.' + r) })) },
        anmarkning: { label: t('sitecheck.note'), long: true }, status: { label: t('sitecheck.status'), options: codes.map((c) => ({ value: c.code, label: c.title })) },
      };
      const form = Object.assign(stored, {
        title: t('sitecheck.form', { name: ds.name }), instructions: t('sitecheck.instructions'), photo: 'optional', maxPhotos: 5, position: 'off',
        fields: stored.fields.map((f) => Object.assign({}, f, { include: true, label: LABELS.includes(f.name) ? t('sitecheck.column.' + f.name) : f.label }, config[f.name] || {})),
        checklist: { modelId: ds.id, name: ds.name, lists: used, codes, elements: list },
      });
      await collect.save(table.id, form);
      const compiled = await collect.compile(table.id, form);
      return { pack: await fieldForm.packForm(compiled), form: compiled, tableId: table.id };
    }

    /** The answers of a model: every row of its tables. @param {string} modelId @returns {Promise<any[]>} */
    async function results(modelId) {
      const out = [];
      for (const table of await tablesOf(modelId)) {
        const handle = await datasets.ensureOpen(table.id);
        const cols = COLUMNS.concat(['falt_id', 'foto', 'insamlad', 'insamlad_av']).filter((c) => handle.columns.some((x) => x.name === c));
        const r = await handle.engine.exec(`select ${cols.map(q).join(', ')} from data`);
        for (const v of r[0] ? r[0].values : []) out.push(Object.assign({ tableId: table.id, imagesId: (handle.meta.field && handle.meta.field.imagesId) || null }, Object.fromEntries(cols.map((c, i) => [c, v[i] === null || v[i] === undefined ? '' : String(v[i])]))));
      }
      return out;
    }
    /** The statuses among the answers as the server takes them, oldest first. @param {any[]} rows of results */
    async function statuses(rows) {
      const list = rows.filter((r) => r.status && r.falt_id && bcfXml.isIfcGuid(r.globalid) && !Number.isNaN(timeOf(r.insamlad))).sort((a, b) => timeOf(a.insamlad) - timeOf(b.insamlad));
      return Promise.all(list.map(async (r) => {
        const e = { global_id: r.globalid, status: r.status, at: new Date(timeOf(r.insamlad)).toISOString() };
        return Object.assign(e, { client_id: await elementStatus.idOf([r.falt_id, r.globalid, r.status, e.at, r.anmarkning || '']) }, r.anmarkning ? { note: r.anmarkning } : {});
      }));
    }
    /** The deviations no issue has been made of yet. @param {any[]} rows */
    async function deviations(rows) {
      const had = new Set();
      for (const id of new Set(rows.map((r) => r.tableId))) for (const x of (await idb.getSetting(ISSUED + id, [])) || []) had.add(x);
      return rows.filter((r) => r.resultat === 'avvikelse' && !had.has(r.falt_id));
    }
    async function markIssued(rows) {
      for (const id of new Set(rows.map((r) => r.tableId))) {
        await idb.changeSetting(ISSUED + id, [], (had) => Array.from(new Set((had || []).concat(rows.filter((r) => r.tableId === id).map((r) => r.falt_id)))));
      }
    }
    /** A BCF file with an issue per deviation. @param {any} ds the model @param {any[]} rows @returns {Promise<Blob>} */
    async function issuesFile(ds, rows) {
      const meta = await datasets.get(ds.id);
      const author = bcfXml.authorOf(null, await comments.author());
      const engine = (await datasets.ensureOpen(ds.id)).engine;
      const guids = Array.from(new Set(rows.map((r) => r.globalid)));
      const ids = new Map();
      for (let i = 0; i < guids.length; i += 500) {
        const part = guids.slice(i, i + 500);
        const r = await engine.exec(`select id, guid, typ from data where guid in (${part.map(() => '?').join(', ')})`, part);
        for (const x of r[0] ? r[0].values : []) ids.set(String(x[1]), { id: Number(x[0]), typ: String(x[2] || '') });
      }
      const boxes = await D.ensure(['draw'], () => D.require('analysis/defect-issues')).then((m) => m.boxesOf(ds.id, Array.from(ids.values())));
      const items = [];
      for (const r of rows) {
        const found = ids.get(r.globalid); const box = found && boxes.get(found.id);
        // A viewpoint needs a camera; an element without a body of its own is looked at from the model's origin.
        const viewpoint = found ? { guid: bcfXml.newGuid(), perspective_camera: bcfXml.cameraOfBox(box || { min: [-1, -1, -1], max: [1, 1, 1] }), components: { selection: [{ ifc_guid: r.globalid, originating_system: 'Dataspatium' }], coloring: [], visibility: { default_visibility: true } } } : null;
        const name = String(r.foto || '').split(';')[0].trim();
        const photo = name && r.imagesId ? await dsFiles.read(r.imagesId, name, 'preview').catch(() => null) : null;
        items.push({
          topic: { guid: bcfXml.newGuid(), title: [r.objekt, r.kontroll].filter(Boolean).join(': ').slice(0, 255) || t('sitecheck.result.avvikelse'), topic_type: 'Inspection', topic_status: 'Open', creation_date: new Date(Number.isNaN(timeOf(r.insamlad)) ? Date.now() : timeOf(r.insamlad)).toISOString(), creation_author: author,
            description: [r.anmarkning, [r.klass, r.plan, r.globalid].filter(Boolean).join(' · ')].filter(Boolean).join('\n') },
          comments: [], header: bcfXml.headerOf(meta),
          viewpoints: viewpoint || photo ? [{ viewpoint: viewpoint || {}, snapshot: photo ? { bytes: photo.bytes, type: photo.type || 'image/jpeg' } : null }] : [],
        });
      }
      return bcfXml.write(items, { projectName: ds.name, author });
    }
    return { placesOf, marksOf, timeOf, MAX_ELEMENTS, MAX_QUESTIONS, DEFAULTS, RESULTS, COLUMNS, questionsOf, isClass, lists, setList, reset, statusList, keepStatuses, latest, listFor, classesOf, elementsOf, tablesOf, formOf, results, statuses, deviations, markIssued, issuesFile };
  });
})();
