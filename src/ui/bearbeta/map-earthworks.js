// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The section *Schakt och fyllning* in the map views' inspector (P-413): the volumes to dig and to fill for the buildings of a model
 * the areas of a layer or an area
 * measured on the map, to a level or a planned surface, and by plot (data/earthworks). The model is not changed. The person chooses the heights, the areas, the level, the
 * plots and how much the dug ground swells; the result is shown and can be saved as a dataset and as a picture layer.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/map-earthworks', ['ui/base', 'ui/basic', 'data/earthworks', 'data/ground-measure', 'data/datasets'], (base, basic, earthworks, ground, datasets) => {
    const { h, t, i18n, replace } = base;
    const cubic = (v) => i18n.formatNumber(v, { maximumFractionDigits: v < 100 ? 1 : 0 }) + ' m³';
    /** A number the person wrote; null for an empty field, NaN for what is no number. @param {any} v */
    const read = (v) => { const s = String(v === null || v === undefined ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.').replace('\u2212', '-'); return s ? Number(s) : null; };
    /** The most rows shown in the inspector; the dataset has them all. */
    const SHOWN = 12;
    /** The choice of what is measured on the map instead of a dataset's areas. */
    const MEASURED = '#measured';

    /** @param {any} ctx shell context (ui, shell, store) @param {{dataset: () => any, measured: () => {geometry: any}[]}} host the dataset the map shows and the shapes measured on it */
    function create(ctx, host) {
      const s = { heights: '', areas: '', planned: '', level: '', column: '', plots: '', factor: '', busy: '', error: '', result: /** @type {any} */ (null) };
      let lists = /** @type {any} */ (null); let run = 0;
      const el = h('div', { class: 'dm-stack-sm', 'data-map-earthworks': '' });
      const measured = () => (host.measured() || []).filter((x) => x.geometry && x.geometry.type === 'Polygon');
      async function load() {
        const all = (await datasets.list()).filter((d) => !d.trashed); const named = (d) => ({ id: d.id, name: d.name });
        const areas = all.filter(earthworks.canGive); const shown = host.dataset();
        lists = { heights: ground.candidates(all), areas: [{ id: MEASURED, name: t('earthworks.areas.measured') }].concat(areas.map(named)), planned: all.filter(earthworks.canPlan).map(named), plots: areas.filter((d) => d.kind !== 'model').map(named), columns: /** @type {string[]} */ ([]) };
        const keep = (key, list, first) => { if (!list.some((d) => d.id === s[key])) s[key] = first || (list[0] ? list[0].id : ''); };
        keep('heights', lists.heights); keep('areas', lists.areas, shown && lists.areas.some((d) => d.id === shown.id) ? shown.id : lists.areas.length > 1 ? lists.areas[1].id : '');
        if (!lists.planned.some((d) => d.id === s.planned)) s.planned = '';
        if (!lists.plots.some((d) => d.id === s.plots)) s.plots = '';
        await columns();
      }
      /** The columns of numbers a layer can give its levels by; a model has its own. */
      async function columns() {
        const ds = s.areas && s.areas !== MEASURED ? await datasets.get(s.areas) : null;
        lists.columns = ds && ds.kind !== 'model' ? (await datasets.columns(ds.id)).filter((c) => c.type === 'number' || c.type === 'integer').map((c) => c.name) : [];
        if (!lists.columns.includes(s.column)) s.column = '';
      }
      async function calculate() {
        if (s.busy) return;
        const my = ++run; s.busy = 'run'; s.error = ''; s.result = null; draw();
        try {
          const level = read(s.level); const factor = read(s.factor);
          if (Number.isNaN(level)) throw new Error(t('ground.err.level'));
          if (factor !== null && !(factor >= 1 && factor <= 3)) throw new Error(t('earthworks.err.factor'));
          const from = s.areas === MEASURED ? { name: t('earthworks.areas.measured'), kind: '' } : await datasets.get(s.areas);
          const areas = s.areas !== MEASURED ? await earthworks.areasOf(from, { levelColumn: s.column }) : measured().map((x, i) => ({ name: t('earthworks.part.area') + ' ' + (i + 1), polygons: [x.geometry.coordinates], level: null }));
          if (!areas.length) throw new Error(t('earthworks.err.measured'));
          const plots = s.plots ? await earthworks.areasOf(await datasets.get(s.plots)) : [];
          const under = await ground.groundOf(await datasets.get(s.heights), earthworks.boxOf(areas));
          const plan = s.planned ? await datasets.get(s.planned) : null;
          const planned = plan ? await earthworks.plannedOf(plan, earthworks.boxOf(areas)) : null;
          const got = await earthworks.compute(areas, under, { level, plots, planned });
          if (my !== run) return;
          if (got.areas.every((x) => !Number.isFinite(x.min))) throw new Error(t('ground.err.outside', { name: plan ? under.name + ', ' + plan.name : under.name }));
          s.result = { got, factor, read: [s.areas === MEASURED ? (host.dataset() || {}).id : s.areas, s.heights, s.plots, s.planned].filter(Boolean), ground: under, from: from.name, model: from.kind === 'model', planned: plan ? plan.name : '' };
        } catch (err) { if (my !== run) return; s.error = String((err && err.message) || err); ctx.shell.log(s.error, 'error'); }
        s.busy = ''; draw();
      }
      /** Keep the result. @param {'data'|'picture'} what */
      async function save(what) {
        const r = s.result;
        if (!r || s.busy) return;
        s.busy = what; draw();
        try {
          const name = t('earthworks.name.' + what, { name: r.from });
          const meta = what === 'data' ? await earthworks.save(r.got, { name, factor: r.factor, ground: r.ground.name, from: r.from, read: r.read }) : await earthworks.savePicture(await earthworks.picture(r.got, r.ground), { name, ground: r.ground.name, read: r.read });
          const msg = t('earthworks.saved', { name: meta.name });
          ctx.shell.log(msg, 'ok');
          ctx.ui.toast.show(msg, { kind: 'ok', action: { label: t('ground.open'), onClick: () => { D.require('data/open-in').open(ctx, meta.id); } } });
        } catch (err) { s.error = String((err && err.message) || err); ctx.shell.log(s.error, 'error'); }
        s.busy = ''; draw();
      }
      const chooser = (key, options, more) => { const f = /** @type {any} */ (h('dm-select', { label: t('earthworks.' + key), 'data-earthworks-field': key })); f.options = options; f.value = s[key]; f.addEventListener('change', () => { s[key] = f.value; s.result = null; if (more) more(); else draw(); }); return f; };
      const field = (key) => { const f = /** @type {any} */ (h('dm-input', { label: t('earthworks.' + key), help: t('earthworks.' + key + '.hint'), inputmode: 'decimal', 'data-earthworks-field': key })); f.value = s[key]; f.addEventListener('input', () => { s[key] = f.value; }); return f; };
      const pick = (list, none) => (none ? [{ value: '', label: none }] : []).concat(list.map((d) => (typeof d === 'string' ? { value: d, label: d } : { value: d.id, label: d.name })));
      function resultEl() {
        const r = s.result;
        if (!r) return null;
        const { got, factor } = r; const kv = (items, attrs) => { const x = /** @type {any} */ (h('dm-kv', attrs)); x.items = items; return x; };
        const line = (x) => t('earthworks.row', { cut: cubic(x.cut), fill: cubic(x.fill) }) + (x.level !== undefined && x.level !== null ? ' · ' + t('earthworks.row.level.' + x.levelFrom, { level: i18n.formatNumber(x.level, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }) : '');
        const list = (title, rows, id) => (rows.length ? [h('h4', { text: title }), kv(rows.slice(0, SHOWN).map((x) => ({ label: x.name || t('earthworks.outside'), value: line(x) })), { ['data-earthworks-' + id]: String(rows.length) }), rows.length > SHOWN ? h('p', { class: 'dm-help dm-small', text: t('earthworks.more', { n: rows.length - SHOWN }) }) : null] : []);
        return h('div', { class: 'dm-stack-sm', 'data-earthworks-result': '' },
          kv([{ label: t('ground.over'), value: cubic(got.total.cut) }, { label: t('ground.under'), value: cubic(got.total.fill) }, { label: t('ground.net'), value: cubic(got.total.cut - got.total.fill) },
            ...(factor ? [{ label: t('earthworks.loose'), value: cubic(got.total.cut * factor) }] : []), { label: t('measure.area'), value: i18n.formatNumber(got.total.area, { maximumFractionDigits: 0 }) + ' m²' }], { 'data-earthworks-total': '' }),
          ...list(t(r.model ? 'earthworks.by.building' : 'earthworks.by.area'), got.areas, 'areas'), ...list(t('earthworks.by.plot'), got.plots, 'plots'),
          h('p', { class: 'dm-help dm-small', text: [t('earthworks.basis'), r.planned ? t('earthworks.basis.planned', { name: r.planned }) : r.model ? t('earthworks.basis.model') : '', got.total.missing > 0.5 ? t('earthworks.missing', { area: i18n.formatNumber(got.total.missing, { maximumFractionDigits: 0 }) }) : '',
            t(r.ground.lowest ? 'ground.basis.lowest' : 'ground.basis', { name: r.ground.name, cell: i18n.formatNumber(r.ground.cell, { maximumFractionDigits: 2 }) + ' m' })].filter(Boolean).join(' ') }),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('earthworks.save.data'), icon: 'save', size: 'sm', loading: s.busy === 'data', title: t('earthworks.save.data.hint'), 'data-earthworks-save': 'data', onClick: () => save('data') }),
            basic.button({ label: t('earthworks.save.picture'), icon: 'image', size: 'sm', loading: s.busy === 'picture', title: t('earthworks.save.picture.hint'), 'data-earthworks-save': 'picture', onClick: () => save('picture') })));
      }
      const start = () => load().then(draw).catch((err) => { D.log('map-earthworks', err); });
      function draw() {
        if (!lists) { replace(el, h('p', { class: 'dm-help dm-small', text: t('common.loading') })); return; }
        if (!lists.heights.length) { replace(el, h('p', { class: 'dm-help dm-small', 'data-earthworks-none': '', text: t('ground.nosource') })); return; }
        replace(el, chooser('heights', pick(lists.heights)), chooser('areas', pick(lists.areas), () => { columns().then(draw); }), lists.planned.length ? chooser('planned', pick(lists.planned, t('earthworks.planned.none'))) : null, lists.columns.length && !s.planned ? chooser('column', pick(lists.columns, t('earthworks.column.none'))) : null, s.planned ? null : field('level'),
          lists.plots.length ? chooser('plots', pick(lists.plots, t('earthworks.plots.none'))) : null, field('factor'),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('earthworks.run'), icon: 'ruler', size: 'sm', loading: s.busy === 'run', disabled: !!s.busy && s.busy !== 'run', title: t('earthworks.run.hint'), 'data-earthworks-run': '', onClick: calculate })),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-earthworks-error': '', text: s.error }) : null, resultEl());
      }
      draw();
      return {
        el, state: s, calculate, save, load: start,
        /** The lists are read when the section is first put in the inspector. */
        section() { if (!lists) start(); return { id: 'earthworks', title: t('earthworks.title'), tip: t('earthworks.tip'), closed: true, content: el }; },
        destroy() { run++; },
      };
    }
    return { create };
  });
})();
