// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The form for remarks on a model's plans on the phone (proposal 401, P-2548): per storey the elements with their GlobalId, class and
 * name, what is cut of each 1.2 m above the floor, their boxes seen from above and the rooms, never the model itself. mobile/remark shows
 * it and data/plan-remarks makes BCF of what is written; no table on the computer waits for the rows, the BCF file is what comes back.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/remark-form', ['data/datasets', 'data/model-plans', 'data/photo-plans', 'data/bcf-xml', 'data/field-form', 'viz/model-draw', 'platform/turns', 'ui/i18n', 'analysis/schedule'], (datasets, modelPlans, plansMod, bcfXml, fieldForm, draw, turns, i18n, schedule) => {
    const t = i18n.t;
    /** What lies under or over the whole room: named by a press only when it is chosen from the list. */
    const LYING = /^Ifc(Slab|Covering|Roof|Footing|Plate|Pile|Site|GeographicElement|CivilElement)/;
    /** At most this many elements and lines a storey, for the phone's sake. */
    const MAX_ELEMENTS = 5000; const MAX_SEGMENTS = 40000;
    const cm = (v) => Math.round(v * 100) / 100;

    /** An element's box seen from above, in the model's coordinates. */
    function footOf(stat, toModel) {
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < 8; i++) {
        const p = toModel(i & 1 ? stat.max[0] : stat.min[0], i & 2 ? stat.max[1] : stat.min[1], i & 4 ? stat.max[2] : stat.min[2]);
        b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]);
      }
      return b.map(cm);
    }
    /**
     * The storeys' plans with their elements. `short` tells that a storey had more than the phone gets, and the storey's `over` how much:
     * the elements it has, how many are left out and how many stand as a box since their outlines did not fit.
     * @param {any} ds the model @returns {Promise<{version: 1, cut: number, storeys: any[], short: boolean}>}
     */
    async function plansOf(ds) {
      const m = await modelPlans.modelOf(ds); const rooms = await modelPlans.roomsOfModel(ds, m.names);
      const toModel = plansMod.affineOf((p) => draw.toIfc(m.meshes.coordination, p));
      const { engine } = await datasets.ensureOpen(ds.id);
      const r = await engine.exec('select id, guid, typ, namn from data where guid is not null');
      const rows = new Map((r[0] ? r[0].values : []).filter((x) => bcfXml.isIfcGuid(x[1])).map((x) => [Number(x[0]), { g: String(x[1]), t: String(x[2] || ''), n: String(x[3] || '') }]));
      // The storeys are no rows of the table: their GlobalId is read from the model's entities.
      const s = await engine.exec("select id, attribut from _entities where upper(typ) = 'IFCBUILDINGSTOREY'").catch(() => []);
      const guids = new Map((s[0] ? s[0].values : []).map((x) => [Number(x[0]), String(schedule.argsOf(String(x[1] || ''))[0] || '')]));
      const storeys = []; const pace = turns.pace(); let short = false;
      for (const st of m.storeys) {
        const elements = []; let segments = 0; let total = 0; let boxed = 0;
        for (const id of st.ids || Array.from(m.meshes.byElement.keys())) {
          const row = rows.get(id); const stat = m.meshes.stats.get(id);
          if (!row || !stat || row.t === 'IfcSpace' || row.t === 'IfcOpeningElement') continue;
          total++;
          if (elements.length >= MAX_ELEMENTS) continue;
          const e = Object.assign({}, row, { b: footOf(stat, toModel) });
          if (LYING.test(row.t)) e.f = 1;
          else if (segments < MAX_SEGMENTS) { const cut = plansMod.sectionOf(m.meshes, [id], st.floor + plansMod.CUT, toModel).segments; if (cut.length) { e.l = cut; segments += cut.length / 4; } } else boxed++;
          elements.push(e);
          if (pace.due()) await pace.rest();
        }
        const inside = rooms.filter((x) => x.z[0] <= st.floor + 0.5 && x.z[1] >= st.floor + 0.5).map((x) => ({ g: (rows.get(x.id) || { g: '' }).g, n: x.name || '', tris: x.tris.map(cm), outline: plansMod.outlineOf(x.tris) }));
        const guid = guids.get(st.id) || '';
        const over = total > elements.length || boxed ? { over: { total, left: total - elements.length, boxed } } : {}; if (over.over) short = true;
        storeys.push(Object.assign({ name: st.label || st.name, guid: bcfXml.isIfcGuid(guid) ? guid : '', floor: cm(st.floor), box: [cm(st.box.min[0]), cm(st.box.min[1]), cm(st.box.max[0]), cm(st.box.max[1])], elements, rooms: inside }, over));
      }
      return { version: 1, cut: plansMod.CUT, storeys, short };
    }
    /** What the form brings, for the look at it before it leaves. @param {any} plans */
    function summaryOf(plans) {
      return { storeys: plans.storeys.map((s) => s.name), elements: plans.storeys.reduce((n, s) => n + s.elements.length, 0), rooms: Array.from(new Set(plans.storeys.flatMap((s) => s.rooms.map((r) => r.n).filter(Boolean)))) };
    }
    /** The form and its package. The same model gives the same form each time, so that the remarks on the phone stay. @param {any} ds @param {any} plans of plansOf */
    async function formOf(ds, plans) {
      const meta = await datasets.get(ds.id);
      const form = { id: 'anm-' + ds.id, title: t('remark.form', { name: ds.name }), instructions: t('remark.instructions'), datasetId: '', datasetName: '', position: 'off', photo: 'optional', maxPhotos: 5, photoMaxSide: bcfXml.MAX_SNAPSHOT,
        fields: [{ name: 'anmarkning', type: 'text', label: t('remark.note'), long: true, required: true, options: [] }], rules: [], leftToComputer: [], compiledAt: new Date().toISOString(),
        remarks: { modelId: ds.id, name: ds.name, header: bcfXml.headerOf(meta), plans } };
      return { form, pack: await fieldForm.packForm(form) };
    }
    /** What the storeys over the limits lose, a sentence for each. @param {any} plans @returns {string[]} */
    function overOf(plans) {
      const n = i18n.formatNumber;
      return plans.storeys.filter((s) => s.over).flatMap((s) => [s.over.left ? t('remark.over.left', { name: s.name, total: n(s.over.total), most: n(MAX_ELEMENTS), n: n(s.over.left) }) : '',
        s.over.boxed ? t('remark.over.boxed', { name: s.name, most: n(MAX_SEGMENTS), n: n(s.over.boxed) }) : '']).filter(Boolean);
    }
    return { plansOf, summaryOf, overOf, formOf, MAX_ELEMENTS, MAX_SEGMENTS };
  });
})();
