// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Koppla med regler in Tidplan (P-691): the rules that give a schedule's tasks their elements (data/schedule-rules), each with what it
 * takes now, and the two lists of what is left: elements without a task and tasks without elements. The rules are kept with the
 * model as they are written; the links become steps in Ändringar when asked for.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/schedule-rules-form', ['ui/base', 'ui/basic', 'ui/overlays', 'data/schedule-rules', 'data/model-schedule'], (base, basic, overlays, rulesMod, schedule) => {
    const { h, t, i18n, replace } = base;
    /** The most tasks offered in a choice, tasks named in the list of those without elements, and classes in that of elements. */
    const CHOICES = 1000; const NAMES = 50;
    /**
     * @param {{datasetId: string, model: () => any, schedule: () => number, room: () => number, waiting: () => boolean, addAll: (steps: Array<{tool: string, args: any}>) => Promise<{added: number, refused: any}>,
     *   mark: (ids: number[]) => void, pick: (task: number) => void, onDone: () => void}} o mark: elements marked in the view; pick: a task chosen
     */
    function create(o) {
      const s = { gone: false, busy: false, error: '', rules: /** @type {any[]} */ ([]), data: /** @type {any} */ (null), preview: /** @type {any} */ (null), left: /** @type {any} */ (null) };
      const el = h('div', { class: 'dm-stack-xs', 'data-schedule-rules': '' });
      let turn = 0;
      const n = (v) => i18n.formatNumber(v);
      const tasks = () => (o.model() ? schedule.rowsOf(o.model(), o.schedule()) : []);
      const label = (k) => [k.identification, k.name].filter(Boolean).join(' ') || '#' + k.id;
      /** What the rules take now. The elements are read once, and again when a rule asks for a property not read. */
      async function count() {
        const my = ++turn;
        try {
          if (!s.data || s.rules.some((r) => r.prop && !s.data.props.has(r.prop))) { const data = await rulesMod.load(o.datasetId, s.rules); if (my !== turn || s.gone) return; s.data = data; }
          const list = tasks().map((x) => x.task);
          s.preview = rulesMod.preview(s.rules, s.data, list); s.left = o.model() ? rulesMod.lists(o.model(), o.schedule(), s.data.elements) : null;
        } catch (err) { if (my !== turn || s.gone) return; s.error = String((err && err.message) || err); }
        render();
      }
      async function load() { s.rules = await rulesMod.ofDataset(o.datasetId).catch(() => []); if (!s.gone) await count(); }
      function set(i, patch) {
        s.rules[i] = rulesMod.ruleOf(Object.assign({}, s.rules[i], patch)); s.error = '';
        rulesMod.save(o.datasetId, s.rules).catch((err) => D.log('schedule-rules', err));
        return count();
      }
      function change(list) { s.rules = list; rulesMod.save(o.datasetId, s.rules).catch((err) => D.log('schedule-rules', err)); return count(); }
      const addRule = (rule) => (s.rules.length < rulesMod.MOST ? change(s.rules.concat([rulesMod.ruleOf(rule)])) : Promise.resolve());
      async function apply() {
        if (s.busy || !s.preview || !s.preview.count) return false;
        if (o.waiting()) { s.error = t('schedulefile.waiting'); render(); return false; }
        const { steps, total } = rulesMod.steps(s.preview.give, o.room());
        if (!steps.length) { s.error = t('schedulerules.noroom'); render(); return false; }
        s.busy = true; render();
        try {
          const out = await o.addAll(steps);
          s.busy = false;
          if (out.refused) { s.error = D.require('ui/bearbeta/op-form').said(out.refused.error); render(); return false; }
          overlays.toast.show(t(total > steps.length ? 'schedulefile.added.part' : 'schedulefile.added', { n: n(steps.length), total: n(total) }), { kind: 'ok' });
          o.onDone();
          return true;
        } catch (err) { s.busy = false; s.error = String((err && err.message) || err); if (!s.gone) render(); return false; }
      }
      function ruleRow(r, i, choices, list) {
        const got = s.preview ? s.preview.rules[i] : null;
        const choose = (key, options, tip, value = r[key]) => basic.select(t('schedulerules.' + key), options, value, (v) => { void set(i, { [key]: v }); }, { inline: '', title: t('schedulerules.' + (tip || key) + '.tip'), 'data-rule-field': key });
        const any = (values) => [{ value: '', label: t('schedulerules.any') }].concat(values.map((v) => ({ value: v, label: v })));
        const typed = (key) => { const x = /** @type {any} */ (h('dm-input', { label: t('schedulerules.' + key), inline: '', value: r[key], title: t('schedulerules.' + key + '.tip'), 'data-rule-field': key })); x.value = r[key]; x.addEventListener('change', () => { void set(i, { [key]: String(x.value || '') }); }); return x; };
        const who = [{ value: '', label: '–' }].concat(rulesMod.FIELDS.concat(['prop']).map((k) => ({ value: 'by:' + k, label: t('schedulerules.by.' + k) })), list.map((x) => ({ value: 'task:' + x.task.guid, label: label(x.task) })));
        const task = r.by || !r.task ? null : rulesMod.taskOf(r, tasks().map((x) => x.task), s.data); const lost = !r.by && r.task && !task;
        const said = !got ? '' : lost ? t('schedulerules.lost') : got.lacks ? t('schedulerules.lacks.' + got.lacks) : [t('schedulerules.takes', { n: got.taken }), got.linked ? t('schedulerules.linked', { n: n(got.linked) }) : '', got.shared ? t('schedulerules.shared', { n: n(got.shared) }) : ''].filter(Boolean).join(', ');
        return h('div', { class: 'dm-row-wrap', role: 'listitem', 'data-schedule-rule': String(i) },
          basic.select(t('schedulerules.task'), who, r.by ? 'by:' + r.by : r.task ? 'task:' + (task ? task.guid : r.task) : '', (v) => { void set(i, String(v).startsWith('by:') ? { by: String(v).slice(3), task: '' } : { by: '', task: String(v).slice(5) }); }, { inline: '', title: t('schedulerules.task.tip'), 'data-rule-field': 'task' }),
          choose('storey', any(choices.storeys)), choose('cls', any(choices.classes)), choose('type', any(choices.types(r.cls))), typed('prop'), r.prop && r.by !== 'prop' ? typed('value') : null,
          h('span', { class: 'dm-small dm-muted', role: 'status', 'data-rule-takes': got ? String(got.taken) : '', 'data-rule-fresh': got ? String(got.fresh) : '', text: said }),
          basic.button({ label: t('schedulerules.mark'), icon: 'mouse-pointer-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('schedulerules.mark.tip'), disabled: got && got.ids.length ? null : '', 'data-rule-mark': '', onClick: () => o.mark(got.ids) }),
          basic.button({ label: t('schedulerules.remove'), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('schedulerules.remove.tip'), 'data-rule-remove': '', onClick: () => { void change(s.rules.filter((_x, j) => j !== i)); } }));
      }
      /** What is left: the elements without a task by class, and the tasks without elements. */
      function leftOf() {
        if (!s.left) return null;
        const by = new Map(); for (const e of s.left.elements) { if (!by.has(e.typ)) by.set(e.typ, []); by.get(e.typ).push(e.id); }
        const rows = [...by].sort((a, b) => b[1].length - a[1].length);
        return [h('details', { class: 'dm-more', 'data-schedule-left': 'elements', 'data-count': String(s.left.elements.length) }, h('summary', { class: 'dm-small', text: t('schedulerules.left.elements', { n: s.left.elements.length }) }),
          h('div', { class: 'dm-row-wrap' }, rows.slice(0, NAMES).map(([cls, ids]) => basic.button({ label: `${cls} (${n(ids.length)})`, size: 'sm', variant: 'ghost', title: t('schedulerules.left.mark.tip'), 'data-left-class': cls, onClick: () => o.mark(ids) })))),
        h('details', { class: 'dm-more', 'data-schedule-left': 'tasks', 'data-count': String(s.left.tasks.length) }, h('summary', { class: 'dm-small', text: t('schedulerules.left.tasks', { n: s.left.tasks.length }) }),
          h('div', { class: 'dm-row-wrap' }, s.left.tasks.slice(0, NAMES).map((k) => basic.button({ label: label(k), size: 'sm', variant: 'ghost', title: t('schedulerules.left.pick.tip'), 'data-left-task': String(k.id), onClick: () => o.pick(k.id) })),
            s.left.tasks.length > NAMES ? h('span', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: n(s.left.tasks.length - NAMES) }) }) : null))];
      }
      function render() {
        if (s.gone) return;
        if (!s.data && !s.error) { replace(el, h('dm-progress', { indeterminate: true, label: t('schedulerules.loading') })); return; }
        const choices = rulesMod.choicesOf(s.data ? s.data.elements : []); const list = tasks().filter((x) => !x.task.children.length).slice(0, CHOICES);
        const open = [...el.querySelectorAll('details[open]')].map((x) => x.getAttribute('data-schedule-left'));
        replace(el, s.rules.length ? h('div', { class: 'dm-stack-xs', role: 'list' }, s.rules.map((r, i) => ruleRow(r, i, choices, list))) : h('p', { class: 'dm-help dm-small', text: t('schedulerules.none') }),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('schedulerules.add'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('schedulerules.add.tip'), 'data-rule-add': '', onClick: () => { void addRule({}); } }),
            basic.button({ label: s.preview && s.preview.count ? t('schedulerules.apply.n', { n: s.preview.count }) : t('schedulerules.apply'), icon: 'link', size: 'sm', loading: s.busy, disabled: s.preview && s.preview.count ? null : '', title: t('schedulerules.apply.tip'), 'data-rules-apply': '', onClick: () => { void apply(); } })),
          leftOf(), h('p', { class: 'dm-error dm-small', role: 'alert', 'data-rules-error': '', hidden: s.error ? null : true, text: s.error }));
        for (const x of el.querySelectorAll('details')) if (open.includes(x.getAttribute('data-schedule-left'))) x.setAttribute('open', '');
      }
      render();
      const ready = load();
      return { el, state: s, ready, set, addRule, apply, refresh: () => { s.data = null; return count(); }, destroy: () => { s.gone = true; turn++; el.remove(); } };
    }
    return { create };
  });
})();
