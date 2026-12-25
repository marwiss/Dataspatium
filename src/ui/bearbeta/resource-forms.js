// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Resurser and Mål och krav in Tidplan and Kostnader (P-765): the model's construction resources and objectives (data/model-resources),
 * one at a time. A resource is a trade, a machine or a material with its hours, how many at a time and what it costs, and works on the
 * task chosen; an objective is what is aimed at, its metrics and the objects it holds for. Each is made, changed in what differs,
 * given or removed by steps in Ändringar. No value is proposed, no person is named, and an objective checks nothing by itself.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/resource-forms', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-resources', 'ui/bearbeta/op-form', 'ai/model-ops', 'ai/write-analysis', 'data/loin-standards'], (base, basic, overlays, resources, opForm, catalogue, words, standards) => {
    const { h, t, i18n, replace } = base;
    const UNITS = catalogue.ENUMS.cost_units;
    const text = (v) => String(v === null || v === undefined ? '' : v).trim();
    const show = (v) => (v === null || v === undefined ? '' : i18n.formatNumber(v, { maximumFractionDigits: 6, useGrouping: false }));
    const unitText = (u) => (u === 'pcs' ? t('ai.change.cost.pcs') : u.replace('2', '²').replace('3', '³'));
    const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
    const signOf = (b) => words.SIGNS[b] || t('ai.change.objective.benchmark.' + b);

    // ---- a resource
    const R = {
      key: (k) => 'resource.' + k, list: 'resources', ref: (x) => x.id, tool: 'create_resource',
      /** Several unit costs, or one on a basis the form has no field for, are kept as they are. */
      kept: (x) => !!x && (x.costs.length > 1 || x.costs.some((c) => c.amount === null)),
      valuesOf(x) {
        const c = (x && !R.kept(x) && x.costs[0]) || {}; const q = (x && x.quantity && x.quantity.unit && x.quantity) || {};
        return { name: text(x && x.name), kind: (x && x.kind) || 'labor', identification: text(x && x.identification), description: text(x && x.description), parent: '', work: show((x && x.work) || null), usage: show((x && x.usage) || null), quantity: show(q.value), unit: q.unit || '',
          amount: show(c.amount), category: text(c.category), basis: c.unit_basis ? show(c.unit_basis.value) : '', per: c.unit_basis ? c.unit_basis.unit : '' };
      },
      /** The step of the values, {step} or {why}. @param {any} v @param {any} x the resource changed, or null @param {{old: boolean}} o */
      stepOf(v, x, o) {
        const name = text(v.name); if (!name) return { why: 'name' };
        const positive = (k) => { const given = text(v[k]); if (!given) return null; const n = opForm.number(given); return n > 0 ? n : NaN; };
        const got = /** @type {any} */ ({ work: o.old ? null : positive('work'), usage: o.old ? null : positive('usage'), quantity: null, costs: null });
        if (Number.isNaN(got.work) || Number.isNaN(got.usage)) return { why: 'number' };
        const amount = positive('quantity'); if (Number.isNaN(amount) || (amount !== null && !v.unit) || (v.unit === 'pcs' && !Number.isInteger(amount || 0))) return { why: 'quantity' };
        if (amount !== null) got.quantity = { value: amount, unit: v.unit };
        if (!o.old && !R.kept(x)) {
          if (text(v.amount)) {
            const price = opForm.number(v.amount); const basis = positive('basis');
            if (!Number.isFinite(price) || Number.isNaN(basis) || (basis !== null && !v.per)) return { why: 'cost' };
            got.costs = [{ amount: price, category: text(v.category) || null, unit_basis: v.per ? { value: basis === null ? 1 : basis, unit: v.per } : null }];
          } else if (text(v.category) || text(v.basis) || v.per) return { why: 'cost' };
        }
        const plain = { name, identification: text(v.identification) || null, description: text(v.description) || null };
        if (!x) return { step: { tool: 'create_resource', args: Object.assign(plain, { kind: v.kind, predefined_type: null, parent: v.parent || null, tasks: null }, got) } };
        const before = R.stepOf(Object.assign(R.valuesOf(x), { name: '-' }), null, o); const was = before.step ? before.step.args : {}; const args = /** @type {any} */ ({ resource: x.id, name: null, identification: null, description: null, work: null, usage: null, quantity: null, costs: null }); let changed = false;
        for (const k of Object.keys(plain)) if (text(v[k]) !== text(x[k])) { args[k] = text(v[k]); changed = true; }
        for (const k of Object.keys(got)) {
          if (k === 'costs' && R.kept(x)) continue;
          if (same(got[k], was[k])) continue;
          // Null keeps a field: hours are taken off with 0 and costs with an empty list; the others stay.
          if (got[k] === null && k !== 'work' && k !== 'costs') return { why: 'keep' };
          args[k] = got[k] === null ? (k === 'work' ? 0 : []) : got[k]; changed = true;
        }
        return changed ? { step: { tool: 'edit_resource', args } } : { why: 'same' };
      },
      fields(v, x, c) {
        const units = (list, none) => [{ value: '', label: none }].concat(list.map((u) => ({ value: u, label: unitText(u) })));
        return [c.field('name'), x ? null : c.select('kind', words.RESOURCES.map((k) => ({ value: k, label: t('ai.change.resource.kind.' + k) }))), c.field('identification'), c.field('description'),
          x || !c.known.length ? null : c.select('parent', [{ value: '', label: '–' }].concat(c.known.map((y) => ({ value: y.id, label: y.name || y.id })))),
          ...(c.old ? [] : [c.field('work'), c.field('usage')]), c.field('quantity'), c.select('unit', units(UNITS, '–')),
          ...(c.old ? [] : R.kept(x) ? [c.help('costs.kept')] : [c.field('amount', { label: t('resource.amount', { currency: c.currency }).trim() }), c.field('category'), c.field('basis'), c.select('per', units(UNITS.filter((u) => u !== 'pcs'), t('resource.per.none')))])];
      },
      remove: (x) => ({ tool: 'delete_elements', args: { ids: [x.id], confirm: true, contents: null, container: null } }),
    };

    // ---- an objective
    const EMPTY = { name: '', benchmark: 'GREATERTHANOREQUALTO', value: '', unit: '', set: '', property: '', source: '' };
    /** A value as typed: a number, yes or no, or a text. @param {any} v */
    function valueOf(v) {
      const given = text(v); if (!given) return null;
      const low = given.toLowerCase(); if (low === t('ai.change.objective.yes').toLowerCase()) return true; if (low === t('ai.change.objective.no').toLowerCase()) return false;
      const n = opForm.number(given); return Number.isFinite(n) ? n : given;
    }
    /** The document of an objective as it is written in the field: a standard of the register as the register writes it. @param {any} d */
    const documentText = (d) => { if (!d) return ''; const name = text(d.name) || text(d.identification); const full = [name, text(d.edition)].filter(Boolean).join(' '); return standards.LIST.some((y) => standards.nameOf(y) === full) ? full : name; };
    const O = {
      key: (k) => 'objective.' + k, list: 'objectives', ref: (x) => x.id, tool: 'create_objective',
      kept: () => false,
      valuesOf: (x) => ({ name: text(x && x.name), description: text(x && x.description), source: text(x && x.source), intent: text(x && x.intent), creating_actor: text(x && x.creating_actor), standard: documentText(x && x.standard), grade: (x && x.grade) || 'NOTDEFINED', qualifier: (x && x.qualifier) || 'NOTDEFINED', aggregator: (x && x.aggregator) || '',
        metrics: ((x && x.metrics) || []).map((m) => ({ name: text(m.name), benchmark: m.benchmark || 'EQUALTO', value: m.value === true ? t('ai.change.objective.yes') : m.value === false ? t('ai.change.objective.no') : typeof m.value === 'number' ? show(m.value) : text(m.value), unit: m.unit || '',
          set: m.property ? text(m.property.set) : '', property: m.property ? text(m.property.name) : '', source: text(m.source) })) }),
      stepOf(v, x, o) {
        const name = text(v.name); if (!name) return { why: 'name' }; if (/@/.test(v.creating_actor || '')) return { why: 'actor' };
        const metrics = [];
        for (const m of v.metrics) {
          if (!text(m.name)) return { why: 'metric' };
          const value = valueOf(m.value);
          if (m.unit && (typeof value !== 'number' || (m.unit === 'pcs' && !Number.isInteger(value)))) return { why: 'unit' };
          if (!!text(m.set) !== !!text(m.property)) return { why: 'property' };
          metrics.push({ name: text(m.name), benchmark: m.benchmark, value, unit: m.unit || null, source: text(m.source) || null, property: !o.old && text(m.set) ? { set: text(m.set), name: text(m.property) } : null });
        }
        const judged = { grade: v.grade, qualifier: v.qualifier, aggregator: o.old ? null : v.aggregator || null };
        const aims = ['intent', 'creating_actor'].filter((k) => text(v[k])).map((k) => [k, text(v[k])]); if (!o.old && text(v.standard)) aims.push(['standard', standards.documentOf(v.standard)]);
        if (!x) return { step: { tool: 'create_objective', args: Object.assign({ name, description: text(v.description) || null, source: text(v.source) || null }, Object.fromEntries(aims), judged, { metrics: metrics.length ? metrics : null, ids: null }) } };
        const was = O.stepOf(Object.assign(O.valuesOf(x), { name: '-' }), null, o); const before = was.step ? was.step.args : Object.assign({}, judged, { metrics: null });
        const args = /** @type {any} */ ({ objective: x.id, name: null, description: null, source: null, intent: null, creating_actor: null, standard: null, grade: null, qualifier: null, aggregator: null, metrics: null }); let changed = false;
        if (!o.old && text(v.standard) !== documentText(x.standard)) { args.standard = standards.documentOf(v.standard) || {}; changed = true; }
        for (const k of ['name', 'description', 'source', 'intent', 'creating_actor']) if (text(v[k]) !== text(x[k])) { args[k] = text(v[k]); changed = true; }
        for (const k of Object.keys(judged)) if (!same(judged[k], before[k])) { if (judged[k] === null) return { why: 'keep' }; args[k] = judged[k]; changed = true; }
        if (!same(metrics, before.metrics || [])) { args.metrics = metrics; changed = true; }
        return changed ? { step: { tool: 'edit_objective', args } } : { why: 'same' };
      },
      fields(v, x, c) {
        const marks = words.BENCHMARKS.filter((b) => !c.old || words.SIGNS[b]);
        const row = (m, i) => { const f = (k) => c.field('metric.' + k, {}, m, k); return h('div', { class: 'dm-field-grid', role: 'listitem', 'data-resource-metric': String(i) }, f('name'), c.select('metric.benchmark', marks.map((b) => ({ value: b, label: signOf(b) })), m, 'benchmark'), f('value'),
          c.select('metric.unit', [{ value: '', label: '–' }].concat(UNITS.map((u) => ({ value: u, label: unitText(u) }))), m, 'unit'), ...(c.old ? [] : [f('set'), f('property')]), f('source'),
          c.icon('metric.remove', 'x', { 'data-resource-metric-remove': '' }, () => { v.metrics.splice(i, 1); c.render(); })); };
        return [c.field('name'), c.field('description'), c.field('intent'), c.field('creating_actor', { maxlength: '200' }), c.field('source'), c.old ? null : c.field('standard'), c.select('grade', words.GRADES.map((g) => ({ value: g, label: g === 'NOTDEFINED' ? '–' : t('ai.change.objective.grade.' + g) }))),
          c.select('qualifier', words.QUALIFIERS.map((q) => ({ value: q, label: q === 'NOTDEFINED' ? '–' : t('objective.qualifier.' + q) }))), !c.old && v.metrics.length > 1 ? c.select('aggregator', [{ value: '', label: '–' }].concat(words.AGGREGATORS.map((a) => ({ value: a, label: t('objective.aggregator.' + a) })))) : null,
          h('div', { class: 'dm-stack-xs', role: 'list', 'aria-label': t('objective.metrics') }, v.metrics.map(row)),
          v.metrics.length < (c.old ? 1 : catalogue.LIMITS.max_metrics) ? c.icon('metric.add', 'plus', { 'data-resource-metric-add': '', 'icon-only': null }, () => { v.metrics.push(Object.assign({}, EMPTY)); c.render(); }) : null];
      },
      remove: (x) => ({ tool: 'remove_objective', args: { objective: x.id, confirm: true } }),
    };

    /**
     * One of the two forms. @param {any} spec R or O
     * @param {{bytes: () => Promise<Uint8Array|null>, ops: () => any[], add: (tool: string, args: any) => Promise<any>, task?: () => {id: number|string, guid?: string, name: string}|null, picked?: () => number[], confirm?: (text: string, options: any) => Promise<boolean>}} o
     *   bytes: the file shown; task: the task chosen, which a resource works on; picked: the elements marked, which an objective holds for
     */
    function create(spec, o) {
      const s = { gone: false, error: '', read: /** @type {any} */ (null), id: '', values: spec.valuesOf(null), busy: false };
      const key = spec.key; const el = h('div', { class: 'dm-stack-xs', 'data-resource-form': spec.list });
      const confirm = o.confirm || ((words_, options) => overlays.dialog.confirm(words_, options));
      const waiting = () => o.ops().filter((op) => op && op.tool === spec.tool).map((op) => String(op.name).toLowerCase());
      /** Those to choose: one that a step in Ändringar makes is only in the file's preview, so it is changed there. */
      const list = () => (s.read ? s.read[spec.list].filter((x) => !waiting().includes(text(x.name).toLowerCase())) : []);
      const now = () => list().find((x) => String(x.id) === s.id) || null;
      function choose(id) { s.id = String(id || ''); s.error = ''; s.values = spec.valuesOf(now()); render(); }
      async function read() {
        try { const file = await o.bytes(); if (!file) throw new Error(t('model.structure.nofile')); const got = await resources.load(file); if (s.gone) return false; s.read = got; return true; } catch (err) { if (!s.gone) { s.error = String((err && err.message) || err); render(); } return false; }
      }
      /** Another version of the file: the same one stays, with what is typed. */
      async function refresh() { const was = s.id; if (!(await read())) return; if (was && !now()) choose(''); else render(); }
      async function run(work) {
        if (s.busy) return false;
        s.busy = true; let error = /** @type {any} */ ('');
        try { error = await work(); } catch (err) { error = String((err && err.message) || err); }
        s.busy = false; s.error = error ? opForm.said(error) : '';
        if (!s.gone) render();
        return !s.error;
      }
      const give = async (step, said, p) => { const out = (await o.add(step.tool, step.args)) || {}; if (!out.error) overlays.toast.show(t(key(said), p), { kind: 'ok' }); return out; };
      const go = () => run(async () => {
        const x = now(); const got = spec.stepOf(s.values, x, { old: /^IFC2X/.test(s.read.schema) });
        if (got.why) return t(key('err.' + got.why));
        const name = text(s.values.name);
        if (waiting().concat(s.read[spec.list].filter((y) => y !== x).map((y) => text(y.name).toLowerCase())).includes(name.toLowerCase()) && (!x || name !== text(x.name))) return t(key('err.taken'));
        // A new resource works on the task chosen, and a new objective holds for the marked, where the switch says so.
        if (!x && s.values.gives) { if (spec === R) got.step.args.tasks = [target().ref]; else got.step.args.ids = o.picked ? o.picked() : null; }
        const out = await give(got.step, 'done', { name });
        if (!out.error && !x) s.values = spec.valuesOf(null);
        return out.error || '';
      });
      /** The task chosen, by its GlobalId or id. */
      const target = () => { const k = o.task ? o.task() : null; return k ? { ref: k.guid || k.id, name: k.name || '#' + k.id, id: k.guid || String(k.id) } : null; };
      const works = (x) => { const k = target(); return !!k && x.tasks.includes(k.id); };
      /** The resource given to the task chosen, or taken off it; the objective to the marked. @param {boolean} off */
      const assign = (off) => run(async () => {
        const x = now(); if (!x) return '';
        if (spec === R) { const k = target(); return k ? (await give({ tool: 'assign_resource', args: { resource: x.id, tasks: [k.ref], remove: off || null } }, off ? 'freed' : 'assigned', { name: x.name, task: k.name })).error || '' : ''; }
        const ids = o.picked ? o.picked() : []; if (!ids.length) return t(key('err.marked'));
        return (await give({ tool: 'assign_objective', args: { objective: x.id, ids, remove: off || null } }, off ? 'freed' : 'assigned', { name: x.name, n: i18n.formatNumber(ids.length) })).error || '';
      });
      async function remove() {
        const x = now();
        if (!x || s.busy || !(await confirm(t(key('remove.confirm'), { name: x.name }), { okLabel: t(key('remove')), danger: true }))) return false;
        return run(async () => (await give(spec.remove(x), 'removed', { name: x.name })).error || '');
      }
      const help = (k, p) => h('p', { class: 'dm-help dm-small', 'data-resource-help': k, text: t(key(k), p) });
      /** A refusal is of the values as they were: it goes when one of them is changed. */
      const change = (obj, name, v) => { if (obj[name] === v) return; obj[name] = v; s.error = ''; const x = el.querySelector('[data-resource-error]'); if (x) { x.textContent = ''; x.toggleAttribute('hidden', true); } };
      const ctx = { help, render: () => render(), known: /** @type {any[]} */ ([]), old: false, currency: '',
        field(k, more = {}, obj = s.values, name = k) {
          const input = /** @type {any} */ (h('dm-input', Object.assign({ label: t(key(k)), title: t(key(k) + '.tip'), inline: '', 'data-resource-field': k }, more)));
          input.value = String(obj[name] || ''); const keep = () => { change(obj, name, String(input.value || '')); };
          input.addEventListener('input', keep); input.addEventListener('change', keep);
          return input;
        },
        select: (k, options, obj = s.values, name = k) => basic.select(t(key(k)), options, String(obj[name] || ''), (v) => { change(obj, name, v); }, { inline: '', title: t(key(k) + '.tip'), 'data-resource-field': k }),
        icon: (k, icon, attrs, onClick) => basic.button(Object.assign({ label: t(key(k)), icon, 'icon-only': true, size: 'sm', variant: 'ghost', title: t(key(k) + '.tip'), onClick }, attrs)) };
      function render() {
        if (s.gone) return;
        const error = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-resource-error': '', hidden: s.error ? null : true, text: s.error });
        if (!s.read) { replace(el, s.error ? error : h('dm-progress', { indeterminate: true, label: t(key('loading')) })); return; }
        const x = now(); const known = list(); const k = spec === R ? target() : null; const n = spec === O && o.picked ? o.picked().length : 0;
        Object.assign(ctx, { known, old: /^IFC2X/.test(s.read.schema), currency: s.read.currency || '' });
        const button = (id, icon, attr, onClick, p) => basic.button({ label: t(key(id), p), icon, size: 'sm', variant: id === 'make' || id === 'change' ? null : 'ghost', title: t(key(id + '.tip'), p), [attr]: '', onClick });
        const gives = !x && (k || n) ? /** @type {any} */ (h('dm-switch', { label: spec === R ? t(key('gives'), { task: k ? k.name : '' }) : t(key('gives'), { n: n === 1 ? 1 : i18n.formatNumber(n) }), title: t(key('gives.tip')), 'data-resource-field': 'gives' })) : null;
        if (gives) { gives.checked = !!s.values.gives; gives.addEventListener('change', () => { s.values.gives = !!gives.checked; }); } else s.values.gives = false;
        replace(el, h('div', { class: 'dm-row-wrap' }, known.length ? basic.select(t(key('one')), [{ value: '', label: t(key('new')) }].concat(known.map((y) => ({ value: String(y.id), label: y.name || '#' + y.id }))), s.id, choose, { inline: '', title: t(key('one.tip')), 'data-resource-field': 'one' }) : null),
          h('div', { class: 'dm-field-grid' }, spec.fields(s.values, x, ctx)), ctx.old ? help('old') : null,
          x && spec === R && x.tasks.length ? help('tasks', { list: x.tasks.map((id) => (s.read.tasks.find((y) => y.id === id) || { name: id }).name).join(', ') }) : null,
          x && spec === O ? help(x.objects.length ? 'objects' : 'objects.none', { n: i18n.formatNumber(x.objects.length), list: x.objects.slice(0, 5).map((id) => (s.read.names[id] || { name: id }).name).join(', ') + (x.objects.length > 5 ? ' …' : '') }) : null,
          h('div', { class: 'dm-row-wrap' }, gives, button(x ? 'change' : 'make', x ? 'pencil' : 'plus', 'data-resource-go', () => { void go(); }),
            x && k ? button(works(x) ? 'free' : 'assign', works(x) ? 'x' : 'link', 'data-resource-assign', () => { void assign(works(x)); }, { task: k.name }) : null,
            x && spec === O && o.picked ? [button('assign', 'link', 'data-resource-assign', () => { void assign(false); }), x.objects.length ? button('free', 'x', 'data-resource-free', () => { void assign(true); }) : null] : null,
            x ? button('remove', 'trash-2', 'data-resource-remove', () => { void remove(); }) : null), error);
      }
      render();
      const ready = read().then((ok) => { if (ok) render(); });
      return { el, state: s, ready, refresh, choose, go, assign, remove, render, destroy: () => { s.gone = true; el.remove(); } };
    }
    return { RESOURCE: R, OBJECTIVE: O, resource: (o) => create(R, o), objective: (o) => create(O, o), valueOf };
  });
})();
