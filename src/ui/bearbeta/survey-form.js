// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ur tabell …, of the tool Inmätta punkter och ytor (ui/bearbeta/survey-tool): the surveyed points of a dataset's table, with their
 * heights and their names, carried from the table's coordinate system to the model's. What is lacking is said row by row; nothing is guessed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/survey-form', ['ui/base', 'ui/basic', 'ui/overlays', 'data/geo', 'data/terrain-source', 'data/boreholes', 'data/survey', 'ui/bearbeta/borehole-form', 'ai/model-ops'], (base, basic, overlays, geo, terrain, boreholes, survey, boreholeForm, catalogue) => {
    const { h, t, i18n, replace } = base;
    const SHOWN = 12; const FAR = 20000; const MOST = catalogue.LIMITS.max_survey_points;
    const n = (/** @type {number} */ v, digits = 0) => i18n.formatNumber(v, { maximumFractionDigits: digits });
    const worded = (/** @type {any} */ err) => (err && err.key ? t(err.key, err.params) : String((err && err.message) || err));
    const namesOf = (/** @type {any} */ ds) => ((ds && ds.columns) || []).map((/** @type {any} */ c) => String(c && typeof c === 'object' ? c.name : c));
    /** The tables that can be read, those with columns for the coordinates and the height first. @param {any[]} list */
    function tables(list) {
      const fit = (/** @type {any} */ ds) => { const g = survey.guess(namesOf(ds)); return survey.NEEDED.filter((/** @type {string} */ k) => g[k]).length; };
      return (list || []).filter((ds) => ds && ds.id && !ds.trashed && (!ds.kind || ds.kind === 'table')).map((ds) => ({ ds, fit: fit(ds) })).sort((a, b) => b.fit - a.fit || String(a.ds.name).localeCompare(String(b.ds.name))).map((x) => x.ds);
    }

    /** The dialog's content. @param {{tables: any[], name?: string, place: any, underlay: any, extent: any}} o place: data/plan-check's of the model, or null */
    function create(o) {
      const st = { table: String(o.tables[0].id), cols: /** @type {Record<string, string>} */ ({}), way: 'asis', name: o.name || '' };
      const fields = h('div', { class: 'dm-stack-sm' }); const answer = h('div', { class: 'dm-stack-xs', role: 'status', 'data-survey-answer': '' }); const errorEl = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-survey-error': '', hidden: true });
      let table = /** @type {{names: string[], rows: any[][]}|null} */ (null); let asked = 0; let result = /** @type {Array<{name: string, at: number[]}>|null} */ (null);
      const record = () => o.tables.find((x) => String(x.id) === st.table); const ownCrs = () => terrain.crsOf(record()); const mapped = () => !!(o.place && o.place.from === 'map');
      const p = (/** @type {string} */ text, /** @type {any} */ more) => h('p', Object.assign({ class: 'dm-help dm-small', text }, more || {})); const warn = (/** @type {string} */ text, /** @type {any} */ more) => p(text, Object.assign({ class: 'dm-warn dm-small' }, more || {}));
      const list = (/** @type {string[]} */ items) => h('ul', { class: 'dm-list dm-xs' }, items.map((text) => h('li', { text }))); const say = (/** @type {string} */ text) => { errorEl.textContent = text; errorEl.hidden = !text; };
      async function load() {
        const mine = ++asked; table = null; result = null; say(''); replace(answer); draw();
        try {
          const got = await boreholeForm.rowsOf(record()); if (mine !== asked) return; table = got; st.cols = survey.guess(got.names);
          // Numbers of a map's size are taken to be the model's map's, when the table names no system.
          const at = got.names.indexOf(st.cols.x); const big = at >= 0 && got.rows.some((r) => Math.abs(Number(boreholes.numberOf(r[at]))) > 50000); st.way = !ownCrs() && big && mapped() ? 'map' : 'asis';
        } catch (err) { if (mine !== asked) return; D.log('survey-form', err); say(worded(err)); }
        draw(); show();
      }
      const column = (/** @type {string} */ role) => basic.select(t('survey.role.' + role), [{ value: '', label: t('borehole.column.none') }].concat((table ? table.names : []).map((x) => ({ value: x, label: x }))), st.cols[role] || '', (/** @type {string} */ v) => { st.cols[role] = v; show(); }, { inline: '', title: t(`survey.role.${role}.tip`), 'data-survey-column': role });
      function draw() {
        const name = /** @type {any} */ (h('dm-input', { label: t('model.edit.survey.name'), inline: '', value: st.name, title: t('model.edit.survey.name.tip'), 'data-survey-name': '' })); name.addEventListener('input', () => { st.name = String(name.value || ''); });
        replace(fields, p(t('survey.lead')),
          basic.select(t('borehole.table'), o.tables.map((x) => ({ value: String(x.id), label: String(x.name || x.id) })), st.table, (/** @type {string} */ v) => { st.table = v; void load(); }, { inline: '', title: t('borehole.table.tip'), 'data-survey-table': '' }), name,
          !table ? p(t('borehole.reading')) : h('div', { class: 'dm-field-grid' }, ...survey.ROLES.map(column),
            ownCrs() ? null : basic.select(t('borehole.way'), ['asis'].concat(mapped() ? ['map'] : []).map((v) => ({ value: v, label: t('borehole.way.' + v, { crs: o.place ? geo.crsLabel(o.place.crs) || o.place.crs : '' }) })), st.way, (/** @type {string} */ v) => { st.way = v; show(); }, { inline: '', title: t('borehole.way.tip'), 'data-survey-way': '' })));
      }
      /** The points in the project's coordinates, with what is lacking, in words. */
      function show() {
        result = null; say(''); replace(answer); if (!table) return;
        const names = table.names; const lacking = survey.NEEDED.filter((/** @type {string} */ k) => !st.cols[k]);
        if (lacking.length) { replace(answer, warn(t('borehole.err.columns', { list: lacking.map((/** @type {string} */ k) => t('survey.role.' + k)).join(', ') }))); return; }
        const cell = (/** @type {any[]} */ r, /** @type {string} */ k) => (st.cols[k] ? r[names.indexOf(st.cols[k])] : null);
        const got = survey.read(table.rows.map((r, i) => ({ row: i + 1, name: cell(r, 'name'), x: cell(r, 'x'), y: cell(r, 'y'), z: cell(r, 'z') })));
        if (got.faults.length) { replace(answer, warn(t('borehole.faults', { n: n(got.faults.length) }), { 'data-survey-faults': String(got.faults.length) }), list(got.faults.slice(0, SHOWN).map((/** @type {any} */ f) => t('borehole.fault.number', { row: f.row, role: t('survey.role.' + f.role) }))), got.faults.length > SHOWN ? p(t('borehole.faults.more', { n: n(got.faults.length - SHOWN) })) : null); return; }
        if (!got.points.length) { replace(answer, warn(t('survey.err.none'))); return; }
        if (got.points.length > MOST) { replace(answer, warn(t('survey.err.many', { n: n(MOST) }))); return; }
        try {
          const map = terrain.mappingOf({ crs: ownCrs() || (st.way === 'map' && o.place ? o.place.crs : '') }, o.place, o.underlay);
          const points = got.points.map((/** @type {any} */ x) => { const q = map.toProject(x.at[0], x.at[1]); if (!q.every(Number.isFinite)) throw new Error(t('linefit.err.outside', { row: x.row })); return { name: x.name, at: [q[0], q[1], x.at[2] * map.kz + map.dz].map(survey.tidy) }; });
          const z = points.map((/** @type {any} */ x) => x.at[2]); const box = o.extent || null; const far = box ? Math.min(...points.map((/** @type {any} */ x) => Math.hypot(...[0, 1].map((i) => Math.max(box.min[i] - x.at[i], 0, x.at[i] - box.max[i]))))) : 0; const own = points.filter((/** @type {any} */ x) => x.name).length;
          replace(answer, h('p', { class: 'dm-small', 'data-survey-found': String(points.length), text: t('survey.found', { n: points.length, low: n(Math.min(...z), 2), high: n(Math.max(...z), 2) }) }),
            p(t(own ? 'survey.names' : 'survey.nonames', { n: own })), own && own < points.length ? warn(t('survey.names.lacking', { n: points.length - own }), { 'data-survey-unnamed': String(points.length - own) }) : null,
            far > FAR ? warn(t('survey.far', { km: n(Math.round(far / 1000)) }), { 'data-survey-far': '' }) : null, p(t(map.local ? 'borehole.local' : o.place && o.place.from === 'site' ? 'borehole.approx' : o.place && o.place.z0 === null ? 'borehole.noheight' : 'borehole.heights')));
          result = points;
        } catch (err) { say(worded(err)); }
      }
      void load();
      return { node: h('div', { class: 'dm-stack-sm', 'data-survey-form': '' }, fields, answer, errorEl), state: st, say, show,
        /** The points with the name they are saved under; throws an error to show. */
        result() { const name = st.name.trim(); if (!result) throw new Error(t('survey.err.notready')); if (!name) throw new Error(t('model.edit.survey.noname')); return { name, points: result }; } };
    }
    /** Asks and saves. @param {any} o create's, and `save`: makes the steps of result(), answers with the error's text @returns {Promise<boolean>} whether they were saved */
    async function open(o) {
      const f = create(o);
      const check = async () => { try { const error = await o.save(f.result()); f.say(error || ''); return !error; } catch (err) { f.say(worded(err)); return false; } };
      return !!(await overlays.dialog.open({ title: t('survey.title'), body: f.node, actions: [{ label: t('common.close'), value: false }, { label: t('survey.save'), variant: 'primary', value: true, primary: true, attrs: { 'data-survey-save': '' }, check }] }));
    }
    return { create, open, tables };
  });
})();
