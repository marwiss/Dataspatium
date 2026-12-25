// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Whether the model is ready for the building's logbook (P-2008): the chain from a demolished element to its event and its waste, which an IDS file cannot
 * state (IDS 1.0 has no condition on the link to a task or a document). The first part is the diary and the upkeep, the second the demolition and the waste.
 * The single facts, such as the building's identity or a mass, are tried with the app's IDS files (presets/ids/Dataspatium_Loggbok.ids and its national
 * companions). The answer has the form of model health; what there is nothing to try on is in `unread` and never said to have passed. In Finland it also looks for the competence
 * a measure asks for and who carried it out (P-2136). The model is not changed,
 * and what is asked for is the app's way to keep account, not requirements of the act.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/logbook-check', ['data/datasets', 'data/model', 'data/model-status', 'analysis/model-health', 'data/demolition-materials'], (datasets, model, modelStatus, health, demolition) => {
    const CHECKS = [{ id: 'L01', severity: 'major' }, { id: 'L02', severity: 'minor' }, { id: 'L03', severity: 'minor' }, { id: 'L04', severity: 'minor' }, { id: 'L05', severity: 'minor', scope: 'FI' }, { id: 'L06', severity: 'minor', scope: 'FI' },
      { id: 'W01', severity: 'major' }, { id: 'W02', severity: 'major' }, { id: 'W03', severity: 'minor' }, { id: 'W04', severity: 'minor' }, { id: 'W05', severity: 'major' }, { id: 'W06', severity: 'minor' }, { id: 'W07', severity: 'minor' }, { id: 'W08', severity: 'major' }, { id: 'W09', severity: 'minor', scope: 'FI' }, { id: 'W10', severity: 'minor', scope: 'FI' }];
    /** What happened to the building without anybody carrying it out, and the waste, whose receiver and transporter have checks of their own. */
    const NO_WORK = ['LOGBOOKENTRY', 'CALCULATION', 'DAMAGE', 'CHANGEOFUSE', 'DISPOSAL'];
    const PARTS = { log: 'L', waste: 'W' };
    const EXAMPLES = 20;
    /** IFC2X3 can hold a diary, but its days are not read and nothing can be written to it. @param {any} ds */
    const offered = (ds) => !!(ds && ds.model && !/^IFC2X/i.test(String(ds.model.schema || '')));

    /** @param {string} modelId @returns {Promise<any>} as analysis/model-health `run`, with `unread` [{why, checks}], `events`, `loads`, `share` and `goal` */
    async function run(modelId) {
      const t0 = performance.now();
      const [ds, original] = await Promise.all([datasets.get(modelId), model.original(modelId), D.ensure(['draw'])]);
      if (!original) throw new Error(D.t('clash.err.nofile', { name: ds ? ds.name : modelId }));
      const read = await D.require('data/log-events').load(original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes));
      if (read.old) throw new Error(D.t('logbook.event.err.old'));
      const gone = new Set(((await modelStatus.of(modelId)).groups.find((g) => g.status === 'DEMOLISH') || { ids: [] }).ids.map(Number));
      const demolished = gone.size ? (await model.rowsOf(modelId, 'select id, typ, namn, guid from data')).filter((r) => gone.has(Number(r.id))).map((r) => ({ id: Number(r.id), typ: String(r.typ || ''), namn: String(r.namn || ''), guid: String(r.guid || '') })) : [];
      const scope = D.require('data/country').applies('FI') ? 'FI' : '';
      const materials = scope === 'FI' && gone.size ? await D.ensure(['analysera'], async () => { const inventory = D.require('analysis/inventory'); return demolition.sumsOf(inventory.build(await inventory.gather(modelId), { settled: await D.require('analysis/climate').settled(modelId) }), gone); }) : null;
      const raw = compute(read, demolished, new Date().toLocaleDateString('sv-SE'), scope, materials);
      return Object.assign(resultOf(raw), { datasetId: modelId, name: ds ? ds.name : '', seconds: Math.round((performance.now() - t0) / 100) / 10 });
    }

    /**
     * The checks on what was read. Pure. @param {any} read data/log-events' @param {Array<{id: number, typ: string, namn: string, guid: string}>} demolished the elements with the status DEMOLISH @param {string} today YYYY-MM-DD
     * @param {string} [scope] the national package whose own checks are made too: in Finland what the ministry's information model of 2023 has of a measure (P-2136)
     * @param {any} [materials] what is torn down by the kinds of the Finnish regulation, data/demolition-materials' (P-2133)
     */
    function compute(read, demolished, today, scope = '', materials = null) {
      const wasteLog = D.require('data/waste-log'); const { kindText } = D.require('data/log-events');
      const rows = wasteLog.rowsOf(read); const loads = rows.flatMap((r) => r.loads.map((l) => ({ row: r, load: l }))); const got = wasteLog.account(rows);
      const by = new Map(read.events.map((e) => [e.guid, e])); const checks = /** @type {Record<string, any>} */ ({}); const unread = /** @type {Array<{why: string, checks: string[]}>} */ ([]);
      /** The elements of an event, or of the nearest one it is a part of that has any. */
      const elementsOf = (e) => { const seen = new Set(); for (let at = e; at && !seen.has(at.guid); at = by.get(at.parent)) { if (at.elements.length) return at.elements.map((x) => x.id); seen.add(at.guid); } return []; };
      const put = (id, list, level = '') => { checks[id] = { count: list.length, level, ids: Array.from(new Set(list.flatMap((x) => x.ids))), examples: list.slice(0, EXAMPLES).map(({ ids, ...x }) => x) }; };
      const eventOf = (e, more = {}) => { const ids = elementsOf(e); return Object.assign({ ids, id: ids.length ? ids[0] : null, typ: kindText(e.kind), namn: e.name, guid: e.guid, day: e.day }, more); };
      const loadOf = ({ row, load }, more = {}) => ({ ids: row.elements, id: row.elements.length ? row.elements[0] : null, typ: '', namn: row.name, guid: load.guid, day: load.day, code: load.code, ...more });
      const without = (why, ...ids) => { unread.push({ why, checks: ids }); };

      put('L01', read.diary ? [] : [{ ids: [], id: null, typ: '', namn: '', guid: '' }]);
      if (read.events.length) put('L02', read.events.filter((e) => !elementsOf(e).length).map((e) => eventOf(e))); else without('events', 'L02');
      const done = read.events.filter((e) => e.done); if (done.length) put('L03', done.filter((e) => !e.day).map((e) => eventOf(e))); else without('done', 'L03');
      const planned = read.events.filter((e) => e.plan && !e.done && (e.due || e.repeat)); const carried = new Set(done.map((e) => e.parent).filter(Boolean));
      const upkeep = new Map(D.require('data/upkeep').rowsOf(read, today).map((r) => [r.guid, r])); // what comes back is late when its next day is past
      const late = (e) => (upkeep.has(e.guid) ? upkeep.get(e.guid).state === 'overdue' : e.due < today && !carried.has(e.guid));
      if (planned.length) put('L04', planned.filter(late).map((e) => eventOf(e, { day: upkeep.has(e.guid) ? upkeep.get(e.guid).due : e.due }))); else without('due', 'L04');
      if (scope === 'FI') {
        const plan = Array.from(upkeep.values()).filter((r) => r.due); if (plan.length) put('L05', plan.filter((r) => !r.skills.length).map((r) => eventOf(by.get(r.guid), { day: r.due })), 'info'); else without('upkeep', 'L05');
        const work = done.filter((e) => e.plan !== 'WASTE' && !NO_WORK.includes(e.kind)); if (work.length) put('L06', work.filter((e) => !e.actors.length).map((e) => eventOf(e))); else without('work', 'L06');
      }

      const told = wasteLog.toldOf(read);
      if (demolished.length) put('W01', demolished.filter((x) => !told(x.id)).map((x) => Object.assign({ ids: [x.id] }, x))); else without('demolished', 'W01');
      if (scope === 'FI') {
        const about = new Map(demolished.map((x) => [x.id, x])); const part = (/** @type {{id: number, text: string}} */ x) => Object.assign({ typ: '', namn: '', guid: '' }, about.get(x.id), { ids: [x.id], id: x.id, said: x.text });
        if (materials) { put('W09', materials.unsorted.map(part)); put('W10', materials.unweighed.map(part)); } else without('demolished', 'W09', 'W10');
      }
      if (loads.length) {
        put('W02', loads.filter((x) => x.load.kg === null).map((x) => loadOf(x))); put('W03', loads.filter((x) => !x.load.receiver).map((x) => loadOf(x)));
        put('W04', loads.filter((x) => !x.load.documents.length).map((x) => loadOf(x))); put('W05', loads.filter((x) => x.row.hazardous && !x.load.transporter).map((x) => loadOf(x)));
      } else without('loads', 'W02', 'W03', 'W04', 'W05');
      if (rows.length) put('W06', rows.filter((r) => !r.code).map((r) => loadOf({ row: r, load: r.plan }))); else without('waste', 'W06');
      const meant = rows.filter((r) => !r.loads.some((l) => l.guid === r.guid)); // a planned one has a load of its own under it, whether its mass is known or not
      if (meant.length) put('W07', meant.filter((r) => !r.loads.length).map((r) => loadOf({ row: r, load: r.plan })), 'info'); else without('plan', 'W07');
      const goal = read.goal ? read.goal.share : null;
      if (goal === null) without('goal', 'W08'); else if (got.share === null) without('share', 'W08');
      // What is not known may still be recovered: then it is told, and no fault yet.
      else put('W08', got.share >= goal ? [] : [{ ids: [], id: null, typ: '', namn: read.goal.name, guid: '', share: got.share, goal }], got.unsure ? 'info' : '');
      return { scope, materials, checks, unread, events: read.events.length, loads: loads.length, share: got.share, goal };
    }
    /** The answer as the card shows it. @param {ReturnType<typeof compute>} raw */
    function resultOf(raw) {
      const out = health.resultOf(raw, {}, CHECKS.filter((c) => !c.scope || c.scope === raw.scope)); const left = new Set(raw.unread.flatMap((u) => u.checks));
      for (const c of out.checks) if (left.has(c.id)) c.status = 'unread';
      return Object.assign(out, { unread: raw.unread, materials: raw.materials, events: raw.events, loads: raw.loads, share: raw.share, goal: raw.goal });
    }
    return { CHECKS, PARTS, offered, run, compute, resultOf };
  });
})();
