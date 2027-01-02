// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A list of a model's air terminals to measure on the phone (P-3355): each terminal with its room, its storey and the flow the model says it is designed for (analysis/room-flows), sent as
 * a form of data/site-checklists' kind with a number in the questions' place. What was measured comes back into a table of its own beside the designed flow. Nothing is written in the
 * model, whose AirFlowRate is the design. Nothing is judged but against a tolerance the person gives with its source; a measurement is no ventilation control (OVK).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/air-flow-list', ['platform/storage/idb', 'data/datasets', 'data/site-checklists', 'ui/i18n'], (idb, datasets, checklists, i18n) => {
    const { t } = i18n; const FORMAT = 'air-flow-list'; const TOLERANCE = 'air-flow-list.tolerance.'; const MEASURED = 'uppmatt_ls';
    const TEXTS = ['globalid', 'objekt', 'klass', 'plan', 'rum']; const NUMBERS = ['projekterat_ls', MEASURED, 'skillnad_ls']; const COLUMNS = [...TEXTS, ...NUMBERS, 'anmarkning'];
    const round = (/** @type {number} */ n) => Math.round(n * 10) / 10;
    const rooms = () => D.ensure(['draw'], () => D.require('analysis/room-flows'));

    /** Whether the model has air terminals. @param {string} id @returns {Promise<boolean>} */
    const has = async (id) => (await rooms()).has(id);
    /**
     * The model's air terminals, by storey, room and name. @param {string} id
     * @returns {Promise<Array<{guid: string, typ: string, name: string, storey: string, room: string, flow: number|null}>>} flow: designed, in l/s, null when the model says none
     */
    async function terminalsOf(id) {
      const got = await (await rooms()).read(id); if (!got) return [];
      return got.terminals.filter((/** @type {any} */ x) => x.guid).map((/** @type {any} */ x) => ({ guid: x.guid, typ: 'IfcAirTerminal', name: x.name, storey: x.storey || '', room: x.roomName, flow: x.flow === null ? null : round(x.flow * 1000) }))
        .sort((/** @type {any} */ a, /** @type {any} */ b) => a.storey.localeCompare(b.storey) || a.room.localeCompare(b.room) || a.name.localeCompare(b.name));
    }
    /** The tables the measurements of a model come back into. @param {string} modelId */
    const tablesOf = async (modelId) => (await datasets.list()).filter((/** @type {any} */ d) => d.field && d.field.form && d.field.form.checklist && d.field.form.checklist.measure && d.field.form.checklist.modelId === modelId);

    /**
     * The form for the phone and its package; the table is made the first time. @param {any} ds the model @param {any[]} terminals of terminalsOf
     * @returns {Promise<{pack: {blob: Blob, name: string}, form: any, tableId: string}>}
     */
    async function formOf(ds, terminals) {
      const { collect, fieldForm } = await D.ensure(['field'], () => ({ collect: D.require('data/field-collect'), fieldForm: D.require('data/field-form') })); const list = terminals.slice(0, checklists.MAX_ELEMENTS);
      if (!list.length) throw new Error(t('airlist.err.none'));
      // Those alike by name, room and storey are told apart by where they are.
      const places = await checklists.placesOf(ds.id, list.map((x) => Object.assign({}, x, { name: x.name + '\n' + x.room }))); const marks = await checklists.marksOf(ds.id);
      const elements = list.map((x) => Object.assign({ guid: x.guid, typ: x.typ, name: [x.name || t('airlist.unnamed'), places.get(x.guid)].filter(Boolean).join(', '), storey: x.storey, room: x.room, flow: x.flow }, marks.has(x.guid) ? { marks: marks.get(x.guid) } : {}));
      let table = (await tablesOf(ds.id))[0] || null; if (!table) table = await collect.createEmpty(t('airlist.table', { name: ds.name }), COLUMNS.map((c) => (NUMBERS.includes(c) ? c + ': number' : c)).join('\n'), { source: { kind: 'field', format: FORMAT, modelId: ds.id } });
      const stored = await collect.formFor(table.id);
      const form = Object.assign(stored, {
        title: t('airlist.form', { name: ds.name }), instructions: t('airlist.instructions'), photo: 'optional', maxPhotos: 5, position: 'off',
        fields: stored.fields.map((/** @type {any} */ f) => Object.assign({}, f, { include: true }, f.name === 'anmarkning' ? { label: t('sitecheck.note'), long: true } : COLUMNS.includes(f.name) ? { label: t('airlist.column.' + f.name) } : {})),
        checklist: { modelId: ds.id, name: ds.name, lists: {}, codes: [], measure: true, elements },
      });
      await collect.save(table.id, form); const compiled = await collect.compile(table.id, form); return { pack: await fieldForm.packForm(compiled), form: compiled, tableId: table.id };
    }

    /** The last measurement of each terminal, by storey, room and name. @param {string} modelId @returns {Promise<any[]>} with `designed`, `measured` and `diff` in l/s (null for none), `percent` of the designed, and the table's id */
    async function latest(modelId) {
      const by = new Map();
      for (const table of await tablesOf(modelId)) {
        const handle = await datasets.ensureOpen(table.id); const cols = [...COLUMNS, 'insamlad'].filter((c) => handle.columns.some((/** @type {any} */ x) => x.name === c)); if (!cols.includes(MEASURED)) continue;
        const r = await handle.engine.exec(`select ${cols.map((c) => `"${c}"`).join(', ')} from data where "${MEASURED}" is not null and globalid is not null order by rowid`);
        for (const v of r[0] ? r[0].values : []) {
          const x = /** @type {any} */ (Object.fromEntries(cols.map((c, i) => [c, v[i]]))); const at = checklists.timeOf(x.insamlad) || 0; const had = by.get(x.globalid); if (had && had.at > at) continue;
          by.set(x.globalid, Object.assign(compare(x.projekterat_ls, x[MEASURED]), { guid: String(x.globalid), name: String(x.objekt || ''), room: String(x.rum || ''), storey: String(x.plan || ''), note: String(x.anmarkning || ''), day: String(x.insamlad || '').slice(0, 10), at, tableId: table.id }));
        }
      }
      return Array.from(by.values()).sort((a, b) => a.storey.localeCompare(b.storey) || a.room.localeCompare(b.room) || a.name.localeCompare(b.name));
    }
    /** What was measured against what was designed, in l/s; a design of nothing has no per cent. @param {any} designed @param {any} measured */
    function compare(designed, measured) {
      const own = typeof designed === 'number' ? designed : null; const diff = own === null ? null : round(measured - own);
      return { designed: own, measured: Number(measured), diff, percent: own ? Math.round(((measured - own) / own) * 100) : null, exact: own ? ((measured - own) / own) * 100 : null };
    }

    /** The tolerance the person has given for a model and where it is from; neither from the start. @param {string} id @returns {Promise<{percent: number|null, source: string}>} */
    const tolerance = async (id) => Object.assign({ percent: null, source: '' }, await idb.getSetting(TOLERANCE + id, null) || {});
    /** @param {string} id @param {{percent: number|null, source: string}} x */
    const keepTolerance = (id, x) => (x.percent === null && !x.source ? idb.deleteSetting(TOLERANCE + id) : idb.setSetting(TOLERANCE + id, x));
    /** Those outside the tolerance, and those without a design to hold them against; null when the tolerance or its source is missing. @param {any[]} rows of latest @param {{percent: number|null, source: string}} x @returns {{outside: any[], unknown: number}|null} */
    function outside(rows, x) {
      if (x.percent === null || !x.source.trim()) return null; const most = x.percent;
      return { outside: rows.filter((r) => r.exact !== null && Math.abs(r.exact) > most + 1e-9), unknown: rows.filter((r) => r.exact === null).length };
    }
    return { COLUMNS, has, terminalsOf, tablesOf, formOf, latest, compare, tolerance, keepTolerance, outside };
  });
})();
