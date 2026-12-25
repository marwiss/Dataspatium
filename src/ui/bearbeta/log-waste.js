// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Avfall (P-2003), a section of Loggbok in Bearbeta: what the model says is to go and what has been taken away (data/waste-log), with what became of
 * it and the goal. *Planera avfallet* makes a plan of what has the status demolish, or of what is chosen (analysis/inventory); *Utfört* enters a load
 * with its weight, carrier, receiver and weighing note; *Hämta ur kontrollplanen* takes the control plan's waste and its weighings. All of it becomes
 * steps in Ändringar. Nothing is reported to any register: for hazardous waste the person is reminded of what the ordinance asks for, in Sweden only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/log-waste', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/bearbeta/op-form', 'data/waste-log', 'data/waste-codes', 'data/log-files', 'data/control-plan', 'data/datasets', 'platform/files'], (base, basic, overlays, opForm, wasteLog, wasteCodes, logFiles, controlPlan, datasets, files) => {
    const { h, t, i18n, replace } = base;
    const kg = (/** @type {number|null} */ v) => (v === null ? '–' : `${i18n.formatNumber(Math.round(v))} kg`);
    /** In a table whose heading says kg. */ const mass = (/** @type {number|null} */ v) => (v === null ? '–' : i18n.formatNumber(Math.round(v)));
    const part = (/** @type {number} */ v) => `${i18n.formatNumber(Math.round(v * 100))} %`;
    const TEXTS = ['transporter', 'receiver', 'from', 'to'];

    /** @param {{datasetId?: () => string, addAll?: (steps: any[]) => Promise<any>, ops?: () => any[], picked?: () => number[]}} options */
    function create(options) {
      const s = { gone: false, read: /** @type {any} */ (null), rows: /** @type {any[]} */ ([]), done: '', goal: false, busy: '', error: '', said: '', points: /** @type {any[]} */ ([]), files: /** @type {any[]} */ ([]) };
      const el = h('div', { class: 'dm-stack-sm', 'data-log-waste': '' }); let form = /** @type {any} */ (null); let turn = 0; const filesEl = h('div', { class: 'dm-row-wrap' });
      const id = () => (options.datasetId ? options.datasetId() : ''); const ops = () => (options.ops ? options.ops() : []); const can = () => !!options.addAll && !!s.read && !s.read.old;
      const lacks = () => (can() ? wasteLog.lacking(s.read, ops(), s.points) : { points: [], loads: [] });
      async function show(/** @type {any} */ read) {
        const my = ++turn; s.read = read; s.rows = wasteLog.rowsOf(read); if (s.done && !s.rows.some((r) => r.guid === s.done)) s.done = ''; s.points = []; render();
        const points = id() && await controlPlan.has(id()).catch(() => false) ? await controlPlan.list(id()).catch(() => []) : []; if (my !== turn || s.gone) return;
        s.points = points; render();
      }
      /** The steps into Ändringar, all or none. @returns {Promise<string>} what is wrong, or '' */
      async function put(/** @type {any[]} */ steps, /** @type {string} */ said) {
        const out = options.addAll ? await options.addAll(steps) : null; if (!out || out.refused) return out ? opForm.said(out.refused.error) : t('logbook.waste.err.steps');
        overlays.toast.show(said, { kind: 'ok' }); return '';
      }
      const work = (name, fn) => async () => { if (s.busy) return; s.busy = name; s.error = ''; s.said = ''; render(); try { s.error = (await fn()) || ''; } catch (err) { s.error = String((err && err.message) || err); } s.busy = ''; if (!s.gone) render(); };
      const withFiles = (/** @type {any[]} */ list, /** @type {(kept: any[]) => Promise<string>} */ fn) => logFiles.within(id(), list, fn);

      /** Planera avfallet: what has the status demolish, with the parts of a whole that have none of their own (P-2134), else what is chosen, but what the plan has already. */
      const planWaste = work('plan', async () => {
        const [inventory, status] = await D.ensure(['analysera'], () => [D.require('analysis/inventory'), D.require('data/model-status')]); const model = id();
        const { groups: states } = await status.of(model); const demolished = wasteLog.withParts(s.read, states.filter((g) => g.status === 'DEMOLISH').flatMap((g) => g.ids), states.filter((g) => g.status !== 'DEMOLISH').flatMap((g) => g.ids)); const from = demolished.length ? demolished : options.picked ? options.picked() : [];
        const had = new Set(s.rows.flatMap((r) => r.elements)); const on = new Set(from.map(Number).filter((x) => !had.has(x)));
        if (!on.size) return t(from.length ? 'logbook.waste.plan.all' : 'logbook.waste.plan.none');
        const built = inventory.build(await inventory.gather(model)); const groups = inventory.wasteGroups(built.rows.filter((r) => on.has(Number(r.id))), { ids: true }); if (!groups.length) return t('logbook.waste.plan.none');
        const items = groups.map((g) => ({ code: g.code, name: g.code === wasteCodes.WHOLE[g.fraction] || !i18n.has('controlplan.waste.code.' + g.code.replace(/ /g, '')) ? g.label : t('controlplan.waste.code.' + g.code.replace(/ /g, '')), kg: g.mass === null ? null : Math.round(g.mass), elements: g.ids,
          about: [g.mixed ? t('controlplan.waste.basis.mixed') : '', g.hazards ? t('controlplan.waste.basis.hazard', { n: i18n.formatNumber(g.hazards) }) : ''].filter(Boolean).join(' ') }));
        const error = await put(wasteLog.planSteps(s.read, ops(), items).steps, t('logbook.waste.plan.done', { n: groups.length })); if (!error && groups.some((g) => g.mass === null)) s.said = t('logbook.waste.plan.nomass', { n: groups.filter((g) => g.mass === null).length }); return error;
      });
      /** Hämta ur kontrollplanen: its waste points, its weighings with their attachments. */
      const fromControl = work('control', async () => {
        const from = lacks(); if (!from.points.length && !from.loads.length) return t('logbook.waste.control.none');
        const guids = Array.from(new Set(from.points.concat(from.loads.map((x) => x.point)).flatMap((p) => p.elements || []))); const at = new Map(); const { engine } = await datasets.ensureOpen(id());
        for (let i = 0; i < guids.length; i += 500) { const some = guids.slice(i, i + 500); const r = await engine.exec(`select guid, id from data where guid in (${some.map(() => '?').join(', ')})`, some); for (const x of r[0] ? r[0].values : []) at.set(String(x[0]), Number(x[1])); }
        const attached = from.loads.flatMap((x) => x.verification.files.filter((f) => f.bytes && f.bytes.byteLength).map((f) => ({ v: x.verification.guid, name: f.name, type: f.type, bytes: f.bytes })));
        return withFiles(attached, async (kept) => {
          const got = wasteLog.fromControl(s.read, ops(), from, { idsOf: (list) => list.map((g) => at.get(String(g))).filter((x) => x !== undefined), documentsOf: (v) => kept.filter((_f, i) => attached[i].v === v.guid).map((f) => ({ name: f.name, sum: f.sum, day: v.date })) });
          if (got.undated) s.said = t('logbook.waste.control.undated', { n: got.undated });
          return got.steps.length ? put(got.steps, t('logbook.waste.control.done', { n: from.points.length + from.loads.length - got.undated })) : '';
        });
      });

      const lang = () => (i18n.language() === 'sv' ? 'sv' : 'en'); const field = (key, more = {}) => Object.assign({ key, label: t('logbook.waste.' + key), tip: t(`logbook.waste.${key}.tip`) }, more);
      const chosen = (/** @type {any} */ v) => { const x = wasteCodes.treatment(v.treatment); return x ? x.outcomes : wasteCodes.OUTCOMES; };
      function drawFiles() {
        replace(filesEl, basic.button({ label: t('logbook.waste.note'), icon: 'upload', size: 'sm', title: t('logbook.waste.note.tip'), 'data-log-waste-note': '', onClick: async () => { for (const f of await files.pick({ accept: 'image/*,.pdf,.docx,.xlsx,.txt', multiple: true })) s.files.push({ name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) }); if (!s.gone) drawFiles(); } }),
          s.files.map((f, i) => basic.button({ label: f.name, icon: 'x', size: 'sm', variant: 'ghost', title: t('logbook.form.detach', { name: f.name }), onClick: () => { s.files.splice(i, 1); drawFiles(); } })));
      }
      /** Utfört: one load of a row. */
      function doneForm(/** @type {any} */ r) {
        const last = r.loads[r.loads.length - 1] || {}; const said = (k) => last[k] || r.plan[k] || ''; s.files = []; drawFiles();
        return opForm.create({ name: 'log-waste-done', grid: true, label: t('logbook.waste.enter'), tip: t('logbook.waste.enter.tip'), icon: 'plus',
          values: { day: i18n.formatDate(), kg: '', treatment: said('treatment'), outcome: said('outcome'), transport: said('transport'), transporter: said('transporter'), receiver: said('receiver'), from: '', to: '' },
          fields: [field('day', { type: 'date' }), field('kg', { type: 'number' }), field('treatment', { type: 'select', long: true, redraw: true, options: () => [{ value: '', label: '–' }].concat(wasteCodes.TREATMENTS.filter((x) => x.outcomes.length).map((x) => ({ value: x.code, label: `${x.code} ${x[lang()]}` }))) }),
            field('outcome', { type: 'select', shown: (v) => chosen(v).length > 1, options: () => [{ value: '', label: t('logbook.waste.unknown') }].concat(wasteCodes.OUTCOMES.map((x) => ({ value: x, label: t('logbook.waste.outcome.' + x) }))) }),
            field('transport', { type: 'select', options: () => opForm.choices(wasteCodes.TRANSPORTS, (x) => t('logbook.waste.transport.' + x), '–') }), ...TEXTS.map((k) => field(k))],
          go: async (v) => {
            const mass = wasteLog.massOf(v.kg); if (String(v.kg).trim() && mass === null) return t('logbook.waste.err.kg');
            if (v.treatment && v.outcome && chosen(v).length > 1 && !chosen(v).includes(v.outcome)) return t('logbook.waste.err.outcome', { code: v.treatment, list: i18n.listOf(chosen(v).map((x) => t('logbook.waste.outcome.' + x)), 9) });
            const steps = (/** @type {any[]} */ kept) => wasteLog.doneSteps(s.read, Object.assign({}, v, { parent: r.guid, name: r.name, code: r.code, kg: mass, elements: r.elements, documents: kept.map((f) => ({ name: f.name, sum: f.sum, day: v.day })) }));
            steps([]); const error = await withFiles(s.files, (kept) => put(steps(kept), t('logbook.waste.entered', { name: r.name }))); if (error) return error;
            s.files = []; s.done = ''; render(); return '';
          } });
      }
      function goalForm() {
        return opForm.create({ name: 'log-waste-goal', label: t('logbook.waste.goal.set'), tip: t('logbook.waste.goal.set.tip'), icon: 'check', values: { share: s.read.goal ? String(Math.round(s.read.goal.share * 1000) / 10) : '70' }, fields: [field('share', { type: 'number' })],
          go: async (v) => { const error = await put([wasteLog.goalStep(s.read, ops(), opForm.number(v.share) / 100)], t('logbook.waste.goal.done')); if (error) return error; s.goal = false; render(); return ''; } });
      }
      const outcomeText = (/** @type {any} */ r) => { const known = Array.from(new Set(r.loads.map((l) => (l.outcome ? t('logbook.waste.outcome.' + l.outcome) : t('logbook.waste.unknown'))))); return known.length ? known.join(', ') : r.plan.outcome ? t('logbook.waste.meant', { outcome: t('logbook.waste.outcome.' + r.plan.outcome) }) : ''; };
      function table() {
        return h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table', 'data-log-waste-rows': String(s.rows.length) }, h('thead', null, h('tr', null, ['name', 'planned', 'weighed', 'outcome'].map((k) => h('th', { scope: 'col', class: ['planned', 'weighed'].includes(k) ? 'dm-num' : null, text: t('logbook.waste.col.' + k) })), can() ? h('th', { scope: 'col' }) : null)),
          h('tbody', null, s.rows.map((r) => h('tr', { 'data-log-waste-row': r.guid }, h('td', null, r.name, r.hazardous ? ' ' : null, r.hazardous ? h('dm-badge', { kind: 'warn', text: t('logbook.waste.hazardous') }) : null, r.code ? h('div', { class: 'dm-muted dm-xs', 'data-log-waste-code': r.code, 'data-tip': wasteCodes.textOf(r.code, i18n.language()) || null, text: wasteCodes.written(r.code) }) : null),
            h('td', { class: 'dm-num dm-nowrap', text: mass(r.planned) }), h('td', { class: 'dm-num dm-nowrap', text: r.loads.length && r.weighed === null ? t('logbook.waste.noweight') : mass(r.weighed) }), h('td', { text: outcomeText(r) }),
            can() ? h('td', null, basic.button({ label: t(s.done === r.guid ? 'common.cancel' : 'logbook.waste.done'), icon: s.done === r.guid ? 'x' : 'check', size: 'sm', variant: 'ghost', title: t(s.done === r.guid ? 'logbook.waste.done.cancel.tip' : 'logbook.waste.done.tip'), 'data-log-waste-done': r.guid, onClick: () => { s.done = s.done === r.guid ? '' : r.guid; s.goal = false; render(); } })) : null)))));
      }
      /** What the sums say, in lines. */
      function sums() {
        const got = wasteLog.account(s.rows); const goal = s.read.goal; const lines = got.outcomes.map((x) => ({ label: t('logbook.waste.outcome.' + x.outcome), value: `${kg(x.kg)} (${part(x.part)})` }));
        if (got.unknown) lines.push({ label: t('logbook.waste.unknown'), value: `${kg(got.unknown)} (${part(got.unknown / Number(got.weighed))})` });
        if (got.unweighed) lines.push({ label: t('logbook.waste.noweight'), value: t('logbook.waste.loads', { n: got.unweighed }) });
        const kv = lines.length ? /** @type {any} */ (h('dm-kv', { 'data-log-waste-sums': '' })) : null; if (kv) kv.items = lines;
        return [kv, got.share === null ? null : h('p', { class: 'dm-small', 'data-log-waste-share': got.share.toFixed(3), text: `${t(got.unsure ? 'logbook.waste.recovered.least' : 'logbook.waste.recovered', { n: part(got.share) })}${goal ? ' ' + t(got.share >= goal.share ? 'logbook.waste.goal.met' : 'logbook.waste.goal.short', { n: part(goal.share) }) : ''}` }),
          got.share === null && goal ? h('p', { class: 'dm-small', text: t('logbook.waste.goal.is', { n: part(goal.share) }) }) : null];
      }
      function render() {
        if (s.gone) return; if (form) form.destroy(); form = null; if (!s.read) { replace(el); return; }
        const row = s.rows.find((r) => r.guid === s.done); if (row) form = doneForm(row); else if (s.goal) form = goalForm();
        const from = lacks(); const waits = ops().filter((op) => op.tool === 'create_task' && op.predefined_type === 'DISPOSAL').length;
        const hazard = s.rows.some((r) => r.hazardous || r.loads.some((l) => (wasteCodes.get(l.code) || {}).hazardous)); const button = (name, icon, run) => basic.button({ label: t(`logbook.waste.${name}`), icon, size: 'sm', loading: s.busy === name, title: t(`logbook.waste.${name}.tip`), ['data-log-waste-' + name]: '', onClick: run });
        replace(el, s.rows.length ? table() : h('p', { class: 'dm-help dm-small', 'data-log-waste-none': '', text: t(s.read.old ? 'logbook.event.err.old' : 'logbook.waste.none') }), ...sums(),
          hazard ? h('p', { class: 'dm-help dm-small', 'data-log-waste-hazard': '', text: t(D.require('data/country').is('SE') ? 'logbook.waste.hazard.se' : 'logbook.waste.hazard') }) : null,
          waits ? h('p', { class: 'dm-help dm-small', 'data-log-waste-waiting': String(waits), text: t('logbook.waste.waiting', { n: waits }) }) : null,
          row ? h('strong', { class: 'dm-small', text: `${t('logbook.waste.done')}: ${row.name}` }) : null, row ? filesEl : null, form ? form.el : null,
          s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-log-waste-error': '', text: s.error }) : null, s.said ? h('p', { class: 'dm-help dm-small', 'data-log-waste-said': '', text: s.said }) : null,
          can() ? h('div', { class: 'dm-row-wrap' }, button('plan', 'list-checks', planWaste), from.points.length || from.loads.length ? button('control', 'download', fromControl) : null, button(s.goal ? 'goal.cancel' : 'goal', s.goal ? 'x' : 'trending-up', () => { s.goal = !s.goal; s.done = ''; render(); })) : null);
      }
      return { el, state: s, show, render, form: () => form, destroy: () => { s.gone = true; turn++; if (form) form.destroy(); } };
    }
    return { id: 'waste', title: 'logbook.waste.title', create };
  });
})();
