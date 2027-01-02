// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Faser (B3, ifc-model-ops catalogue 1.35.0): the phases of the work as IFC holds them, each an IfcTask in an IfcWorkSchedule with
 * its type, its days and the elements it operates on, read by Python (data/ifc-ops phasesOf, the core's phase_facts), and below
 * them the phases made in Ändringar that are not yet approved. *Ny fas* makes a create_phase step (name, identification, type, start,
 * finish, schedule and the phase it follows); *Ge markerade* and *Ta ut markerade* make assign_phase steps for the elements marked in
 * the model view; *Ta bort* makes a remove_phase step once the person has confirmed, and the approval asks again, as for every
 * deletion. The steps go into Ändringar: nothing is written in the model until the change set is approved. What a phase does with an
 * element is its status (Ändra de markerade, set_status): *Ge status* makes the set_status steps that a phase that builds or takes down
 * gives its elements, for those without one (P-3337, data/phase-status).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/phases-panel', ['ui/base', 'ui/basic', 'ui/overlays', 'data/ifc-ops', 'ai/model-ops', 'data/log-events', 'data/phase-status', 'data/draw-status', 'data/datasets'], (base, basic, overlays, ifcOps, modelOps, logEvents, phaseStatus, drawStatus, datasets) => {
    const { h, t, i18n, replace } = base;
    /** IfcTaskTypeEnum as the catalogue gives it, the work's kinds first. */
    const FIRST = ['DEMOLITION', 'CONSTRUCTION', 'RENOVATION', 'REMOVAL', 'DISMANTLE', 'INSTALLATION'];
    const TYPES = FIRST.concat(modelOps.ENUMS.task_types.filter((v) => !FIRST.includes(v)));
    const DAY = /^\d{4}-\d{2}-\d{2}$/;

    /**
     * The phases of the model and of the change set, each with the key a step names it by (its GlobalId, or its ref when it is not
     * yet in the model). @param {any} facts phase_facts @param {any[]} ops the change set's steps
     * @returns {Array<{key: string, name: string, identification: string, type: string, start: string, finish: string, schedule: string, elements: number, pending: boolean}>}
     */
    function listOf(facts, ops) {
      const names = new Map(((facts && facts.schedules) || []).map((x) => [x.id, x.name || '']));
      // What has been done to the building, and its plans for waste and upkeep, are tasks too but no phases (data/log-events).
      const log = new Set(((facts && facts.schedules) || []).filter((x) => logEvents.roleOf(x)).map((x) => x.id));
      const made = ((facts && facts.phases) || []).filter((p) => !log.has(p.schedule)).map((p) => ({ key: String(p.id), name: String(p.name || ''), identification: D.require('data/model-schedule').codeOf(p), type: String(p.predefined_type || ''),
        start: String(p.start || ''), finish: String(p.finish || ''), schedule: String(names.get(p.schedule) || ''), elements: Array.isArray(p.elements) ? p.elements.length : 0, pending: false }));
      const pending = (ops || []).filter((op) => op && op.tool === 'create_phase' && op.ref).map((op) => ({ key: String(op.ref), name: String(op.name || ''), identification: String(op.identification || ''),
        type: String(op.predefined_type || ''), start: String(op.start || ''), finish: String(op.finish || ''), schedule: String(op.schedule || ''), elements: 0, pending: true }));
      return made.concat(pending);
    }

    /**
     * @param {{datasetId: string, picked: () => Array<number|string>, add: (name: string, args: any) => any, pending?: () => any[], confirm?: (text: string, options: any) => Promise<boolean>, onDone?: () => void, classes?: (id: string) => Promise<Map<string, {id: number, takes: boolean}>>}} options
     *   picked: the elements marked in the view; add: a step into Ändringar ({error} when refused); pending: the change set's steps
     * @returns {{el: HTMLElement, state: any, make: () => Promise<boolean>, assign: (key: string, remove?: boolean) => Promise<boolean>, drop: (key: string) => Promise<boolean>, giveStatus: (key: string) => boolean, refresh: () => Promise<void>, destroy: () => void}}
     */
    function create(options) {
      const s = { loading: true, error: '', note: '', facts: /** @type {any} */ (null), classes: /** @type {Map<string, {id: number, takes: boolean}>|null} */ (null), gone: false,
        form: { name: '', identification: '', type: 'CONSTRUCTION', start: '', finish: '', schedule: '', after: '' } };
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-model-phases': '' });
      const phases = () => listOf(s.facts, options.pending ? options.pending() : []);

      /** The new phases that waited when the panel was drawn last. */ let waiting = '';
      let turn = 0;
      async function refresh() {
        const my = ++turn; s.loading = !s.facts; s.error = ''; render();
        let facts = null; let error = '';
        try { facts = await ifcOps.phasesOf(options.datasetId); } catch (err) { error = String((err && err.message) || err); }
        if (s.gone || my !== turn) return;
        const classes = facts ? await (options.classes || classesOf)(options.datasetId).catch(() => null) : null; if (s.gone || my !== turn) return;
        if (facts) { s.facts = facts; s.classes = classes; } s.error = error;
        s.loading = false; render();
      }
      /** The model's elements by GlobalId, with the number a step may name them by and whether their class has a Status. @param {string} id @returns {Promise<Map<string, {id: number, takes: boolean}>>} */
      async function classesOf(id) {
        const { engine, meta } = await datasets.ensureOpen(id); const schema = String((meta.model && meta.model.schema) || ''); const got = await engine.exec('select guid, id, typ from data where guid is not null');
        return new Map((got[0] ? got[0].values : []).map((/** @type {any[]} */ r) => [String(r[0]), { id: Number(r[1]), takes: drawStatus.takes(String(r[2]), schema) }]));
      }
      /** What the phases say of their elements' status (data/phase-status), none until the elements are known. */
      function statuses() {
        const by = s.classes; if (!by || !s.facts) return new Map(); const named = new Set((options.pending ? options.pending() : []).filter((op) => op && op.tool === 'set_status').flatMap((op) => (op.ids || []).map(String)));
        const statused = new Set(Array.from(by).filter(([g, x]) => named.has(g) || named.has(String(x.id))).map(([g]) => g)); const own = phases().filter((p) => !p.pending).map((p) => p.key);
        return phaseStatus.of(s.facts, { phases: own, statused, takes: (g) => { const x = by.get(g); return !!x && x.takes; } });
      }
      /** Ge status: the status the phase gives, for its elements that have none. @param {string} key */
      function giveStatus(key) {
        const got = statuses().get(key); if (!got || !got.give.length) return false; const most = modelOps.LIMITS.max_ids; const word = t('model.edit.props.status.' + got.status);
        for (let i = 0; i < got.give.length; i += most) if (!step('set_status', { ids: got.give.slice(i, i + most), status: got.status }, t('model.phases.status.given', { n: got.give.length, status: word }))) return false;
        return true;
      }
      /** A step into Ändringar; its refusal in the core's own words. */
      function step(name, args, note) {
        const out = options.add(name, args) || {};
        if (out.error) { s.error = String(out.error); s.note = ''; render(); return false; }
        s.error = ''; s.note = note; render();
        if (options.onDone) options.onDone();
        return true;
      }
      /**
       * The schedule a phase goes in when none is named: null for the model's only one, or a new one under a name in the person's language (G331). The diary and the plans of the
       * logbook are never it, so beside them the schedule is always named.
       */
      function scheduleOf() {
        const facts = (s.facts && s.facts.schedules) || []; const ops = (options.pending ? options.pending() : []).filter(Boolean); const made = ops.filter((op) => op.tool === 'create_work_schedule');
        const own = facts.concat(made).filter((x) => !logEvents.roleOf(x)).map((x) => String(x.name || '')).concat(ops.filter((op) => op.tool === 'create_phase').map((op) => String(op.schedule || '')));
        if (!own.length) return t('model.phases.title');
        const names = Array.from(new Set(own.filter(Boolean)));
        return facts.concat(made).some((x) => logEvents.roleOf(x)) && names.length === 1 ? names[0] : null;
      }
      /** Ny fas: a create_phase step from the form, which then empties but for its type and schedule. */
      async function make() {
        const f = s.form;
        const name = f.name.trim();
        if (!name) { s.error = t('model.phases.err.name'); render(); return false; }
        for (const day of [f.start, f.finish]) if (day && !DAY.test(day)) { s.error = t('model.phases.err.day'); render(); return false; }
        if (f.start && f.finish && f.finish < f.start) { s.error = t('model.phases.err.order'); render(); return false; }
        const ok = step('create_phase', { name, identification: f.identification.trim() || null, description: null, schedule: f.schedule.trim() || scheduleOf(), predefined_type: f.type,
          start: f.start || null, finish: f.finish || null, sequence_after: f.after || null }, t('model.phases.made', { name }));
        if (ok) Object.assign(f, { name: '', identification: '', start: '', finish: '', after: '' });
        render();
        return ok;
      }
      /** Ge markerade (or Ta ut markerade): the marked elements to the phase, or out of it. @param {string} key @param {boolean} [remove] */
      async function assign(key, remove = false) {
        const ids = options.picked();
        if (!ids.length) { s.error = t('model.phases.err.none'); render(); return false; }
        const p = phases().find((x) => x.key === key);
        const args = { ids: ids.slice(), phase: key };
        if (remove) args.remove = true;
        return step('assign_phase', args, t(remove ? 'model.phases.left' : 'model.phases.given', { n: ids.length, name: p ? p.name : key }));
      }
      /** Ta bort: the phase with its days, order and assignments, once the person confirms; the elements stay. @param {string} key */
      async function drop(key) {
        const p = phases().find((x) => x.key === key);
        const ask = options.confirm || ((text, o) => overlays.dialog.confirm(text, o));
        if (!(await ask(t('model.phases.remove.confirm', { name: p ? p.name : key }), { danger: true, okLabel: t('model.phases.remove') }))) return false;
        return step('remove_phase', { id: key, confirm: true }, t('model.phases.removed', { name: p ? p.name : key }));
      }

      const field = (label, key, attrs) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label }, attrs || {})));
        input.value = s.form[key];
        input.addEventListener('input', () => { s.form[key] = String(input.value || ''); });
        input.addEventListener('change', () => { s.form[key] = String(input.value || ''); });
        return input;
      };
      const days = (p) => (p.start || p.finish ? `${p.start || '…'} – ${p.finish || '…'}` : '');
      function phasePart(p, said) {
        const n = (/** @type {string} */ key, /** @type {string[]} */ list) => (said && list.length ? h('span', { class: 'dm-help dm-xs', ['data-model-phase-' + key]: String(list.length), text: t('model.phases.status.' + key, { n: list.length, status: t('model.edit.props.status.' + said.status) }) }) : null);
        const facts = [p.identification, p.type ? t('model.phase.type.' + p.type) : '', days(p), p.schedule ? t('model.phases.in', { schedule: p.schedule }) : '',
          p.pending ? t('model.phases.pending') : t('model.phases.elements', { n: i18n.formatNumber(p.elements) })].filter(Boolean).join(' · ');
        return h('li', { class: 'dm-stack-xs', 'data-model-phase': p.key, 'data-model-phase-pending': String(p.pending) },
          h('strong', { class: 'dm-small', text: p.name || p.key }),
          h('span', { class: 'dm-help dm-xs', text: facts }), said ? [n('lacks', said.give), n('other', said.other), n('both', said.both)] : null,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('model.phases.give'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('model.phases.give.tip'), 'data-model-phase-give': p.key, onClick: () => { assign(p.key).catch((err) => D.require('ui/overlays').failed(null, err)); } }),
            basic.button({ label: t('model.phases.take'), icon: 'minus', size: 'sm', variant: 'ghost', title: t('model.phases.take.tip'), 'data-model-phase-take': p.key, onClick: () => { assign(p.key, true).catch((err) => D.require('ui/overlays').failed(null, err)); } }),
            said && said.give.length ? basic.button({ label: t('model.phases.status.give', { status: t('model.edit.props.status.' + said.status) }), icon: 'check', size: 'sm', variant: 'ghost', title: t('model.phases.status.give.tip'), 'data-model-phase-status': p.key, onClick: () => giveStatus(p.key) }) : null,
            p.pending ? null : basic.button({ label: t('model.phases.remove'), icon: 'trash-2', size: 'sm', variant: 'ghost', title: t('model.phases.remove.tip'), 'data-model-phase-remove': p.key, onClick: () => { drop(p.key).catch((err) => D.require('ui/overlays').failed(null, err)); } })));
      }
      function render() {
        waiting = waits();
        if (s.gone) return;
        if (s.loading) { replace(el, h('h4', { text: t('model.phases.title') }), h('dm-progress', { indeterminate: true, label: t('model.phases.loading') })); return; }
        const list = phases(); const says = statuses();
        const f = s.form;
        replace(el,
          h('h4', { text: t('model.phases.title') }),
          h('p', { class: 'dm-help dm-xs', text: t('model.phases.help') }),
          list.length ? h('ul', { class: 'dm-stack-sm', 'data-model-phases-list': String(list.length) }, list.map((p) => phasePart(p, says.get(p.key)))) : h('p', { class: 'dm-help dm-small', 'data-model-phases-none': '', text: t('model.phases.none') }),
          h('h5', { text: t('model.phases.new') }),
          h('div', { class: 'dm-stack-xs' },
            field(t('model.phases.name'), 'name', { 'data-model-phases-field': 'name' }),
            field(t('model.phases.identification'), 'identification', { title: t('model.phases.identification.tip'), 'data-model-phases-field': 'identification' }),
            basic.select(t('model.phases.type'), TYPES.map((v) => ({ value: v, label: t('model.phase.type.' + v) })), f.type, (v) => { f.type = v; }, { 'data-model-phases-field': 'type' }),
            field(t('model.phases.start'), 'start', { type: 'date', 'data-model-phases-field': 'start' }),
            field(t('model.phases.finish'), 'finish', { type: 'date', 'data-model-phases-field': 'finish' }),
            field(t('model.phases.schedule'), 'schedule', { title: t('model.phases.schedule.tip'), 'data-model-phases-field': 'schedule' }),
            list.length ? basic.select(t('model.phases.after'), [{ value: '', label: '–' }].concat(list.map((p) => ({ value: p.key, label: p.name || p.key }))), f.after, (v) => { f.after = v; }, { title: t('model.phases.after.tip'), 'data-model-phases-field': 'after' }) : null),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('model.phases.make'), icon: 'plus', size: 'sm', title: t('model.phases.make.tip'), 'data-model-phases-make': '', onClick: () => { make().catch((err) => D.require('ui/overlays').failed(null, err)); } })),
          s.note ? h('p', { class: 'dm-help dm-xs', 'data-model-phases-note': '', text: s.note }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-model-phases-error': '', text: s.error }) : null);
      }
      /** The steps that wait came or went in Ändringar: the phases among them are drawn as they are now, and what was said of them goes when they are fewer. */
      const waits = () => (options.pending ? options.pending() : []).filter((op) => op && (op.tool === 'create_phase' || op.tool === 'set_status')).map((op) => (op.tool === 'set_status' ? 'status' : String(op.ref))).join(' ');
      function sync() { const now = waits(); if (now === waiting) return; if (now.length < waiting.length) { s.note = ''; s.error = ''; } waiting = now; if (!s.loading) render(); }
      render();
      refresh();
      return { el, state: s, make, assign, drop, giveStatus, refresh, sync, destroy: () => { s.gone = true; el.remove(); } };
    }
    return { create, listOf, TYPES };
  });
})();
