// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The form for faults on the phone (P-2549): the rooms and storeys of a model with their GlobalId, name and box, and what has been reported in each with its state, never
 * the model itself. mobile/fault shows it, a room is found by its QR label, and data/fault-report makes the BCF file that comes back.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/fault-form', ['data/datasets', 'data/model-plans', 'data/bcf-xml', 'data/field-form', 'data/faults', 'data/control-due', 'data/storey-names', 'analysis/schedule', 'ui/i18n'], (datasets, modelPlans, bcfXml, fieldForm, faults, controlDue, storeyNames, schedule, i18n) => {
    const t = i18n.t; /** Done work is told on the phone for so many days. */ const TOLD = 30; const cm = (/** @type {number} */ v) => Math.round(v * 100) / 100;
    /**
     * The places a fault may be in: the rooms, then the storeys. @param {any} ds the model @param {any} read data/log-events'
     * @returns {Promise<Array<{guid: string, name: string, typ: string, storey: string, marks: string[], box: number[]|null, told: Array<{name: string, ident: string, state: string}>}>>}
     */
    async function placesOf(ds, read) {
      const { engine } = await datasets.ensureOpen(ds.id); const r = await engine.exec("select id, guid, namn, tagg, vaning from data where typ = 'IfcSpace' and guid is not null order by vaning, namn");
      const boxes = new Map();
      // Every storey, also one with nothing drawn in it. They are no rows of the table: their GlobalId is read from the model's entities.
      const e = await engine.exec("select id, attribut from _entities where upper(typ) = 'IFCBUILDINGSTOREY'").catch(() => []); const guids = new Map((e[0] ? e[0].values : []).map((x) => [Number(x[0]), String(schedule.argsOf(String(x[1] || ''))[0] || '')]));
      const storeys = (await storeyNames.of(engine, ds.model || ((await datasets.get(ds.id)) || {}).model)).map((s) => ({ guid: guids.get(s.id) || '', name: s.label || s.name }));
      try {
        const m = await modelPlans.modelOf(ds);
        for (const x of await modelPlans.roomsOfModel(ds, m.names)) { const b = [Infinity, Infinity, x.z[0], -Infinity, -Infinity, x.z[1]]; for (let i = 0; i + 1 < x.tris.length; i += 2) { b[0] = Math.min(b[0], x.tris[i]); b[1] = Math.min(b[1], x.tris[i + 1]); b[3] = Math.max(b[3], x.tris[i]); b[4] = Math.max(b[4], x.tris[i + 1]); } if (b.every(Number.isFinite)) boxes.set(x.id, b.map(cm)); }
      } catch (err) { D.log('fault-form', 'a model without shapes', err); }
      const since = new Date(Date.parse(controlDue.today()) - TOLD * 864e5).toISOString().slice(0, 10); const told = new Map();
      for (const x of faults.rowsOf(read)) if (x.state !== 'noaction' && (x.state !== 'done' || x.day >= since)) for (const p of x.places) if (p.guid) told.set(p.guid, (told.get(p.guid) || []).concat({ name: x.name, ident: x.ident, state: x.state }));
      const place = (/** @type {any} */ o) => Object.assign(o, { told: told.get(o.guid) || [] });
      const rooms = (r[0] ? r[0].values : []).filter((x) => bcfXml.isIfcGuid(x[1])).map((x) => place({ guid: String(x[1]), name: [x[2], x[3]].filter(Boolean).join(' ') || String(x[1]), typ: 'IfcSpace', storey: String(x[4] || ''), marks: [x[2], x[3]].filter(Boolean).map(String), box: boxes.get(Number(x[0])) || null }));
      return rooms.concat(storeys.filter((s) => bcfXml.isIfcGuid(s.guid)).map((s) => place({ guid: s.guid, name: s.name, typ: 'IfcBuildingStorey', storey: '', marks: [], box: null })));
    }
    /** The form and its package. The same model gives the same form each time, so that the reports on the phone stay. @param {any} ds @param {any[]} places */
    async function formOf(ds, places) {
      const meta = await datasets.get(ds.id);
      const form = { id: 'fel-' + ds.id, title: t('fault.form', { name: ds.name }), instructions: t('fault.instructions'), datasetId: '', datasetName: '', position: 'off', photo: 'optional', maxPhotos: 5, photoMaxSide: bcfXml.MAX_SNAPSHOT,
        fields: [{ name: 'amne', type: 'text', label: t('fault.subject'), required: true, options: faults.SUBJECTS.map((x) => ({ value: x, label: t('fault.subject.' + x) })) }, { name: 'anmarkning', type: 'text', label: t('fault.words'), long: true, required: true, options: [] },
          { name: 'anmalare', type: 'text', label: t('fault.by'), description: t('fault.by.help'), sticky: true, options: [] }], rules: [], leftToComputer: [], compiledAt: new Date().toISOString(),
        faults: { modelId: ds.id, name: ds.name, header: bcfXml.headerOf(meta), places, subjects: faults.SUBJECTS.map((x) => ({ value: x, label: t('fault.subject.' + x) })) } };
      return { form, pack: await fieldForm.packForm(form) };
    }
    return { placesOf, formOf };
  });
})();
