// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tidplan (P-80): the model's work schedule as a Gantt chart in a strip under the 3D view, and the model the day chosen. The strip has
 * the schedule, the day (a slider, a date, the changes before and after, Spela upp), a row per IfcTask in the schedule's order with
 * its bar, what has been done of it (Completion), and lines from the tasks it follows (IfcRelSequence). A row chosen marks its
 * elements in the view and shows the task in the inspector's card, and its days and how much of it is done can be given beside it, in
 * the inspector (`task`, `dock`; in the strip where the inspector is not in sight): one step in Ändringar (data/model-schedule `timeStep`). Ny uppgift and Ordning make tasks and the sequence between them, in
 * forms under the head (ui/bearbeta/op-form), one open at a time; a model without a schedule gets one with its first task. Läs in
 * tidplan reads a planning program's file (P-690, ui/bearbeta/schedule-file-form), Spara som Project-XML writes one, and Koppla med
 * regler gives the tasks their elements (P-691, ui/bearbeta/schedule-rules-form), in the same place. Planerat mot verkligt (P-692,
 * data/model-progress) draws what has happened under what was planned and says what is late on the day, today when none is chosen. Changed
 * days take the tasks after along (P-949, data/schedule-moves) and show which before that is approved (ui/bearbeta/schedule-moves-panel), Kritiska vägen shows which have no days to spare (ui/bearbeta/schedule-path-form)
 * and Grundplan keeps the plan and holds it against what was kept (P-958, ui/bearbeta/schedule-baseline-form). Resursernas
 * belastning (P-823, ui/bearbeta/resource-load) sets what the tasks need of each trade and machine against how many there are. The day tells the view what to hide and colour (`onDay`): what is being built, taken down and
 * worked on, each with its count in the legend. The strip reads the file shown, also a previewed change set, and writes nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/schedule-view', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-schedule', 'data/datasets', 'ui/bearbeta/op-form', 'ai/model-ops', 'platform/files', 'io/schedule-files', 'ui/bearbeta/schedule-file-form', 'ui/bearbeta/schedule-rules-form', 'data/model-progress', 'ui/bearbeta/cost-curve', 'ui/bearbeta/film-form', 'ui/bearbeta/work-calendar-form', 'data/work-calendars', 'data/schedule-moves', 'ui/bearbeta/schedule-moves-panel', 'data/log-events'], (base, basic, overlays, schedule, datasets, opForm, catalogue, files, formats, fileForm, rulesForm, progress, costCurve, filmForm, calendarForm, calendars, moves, movesPanel, logEvents) => {
    const { h, t, i18n, replace } = base;
    const NS = 'http://www.w3.org/2000/svg';
    /** The most rows drawn at once, and the most tasks a schedule may have to open unfolded. */
    const MOST = 1000; const FOLD_FROM = 200;
    /** The most tasks offered as a choice in a form. */
    const CHOICES = 500;
    /** The states coloured, with the token of each. */
    const STATES = [['make', '--dm-change-added'], ['take', '--dm-change-removed'], ['work', '--dm-change-changed']];
    /** The states of Planerat mot verkligt, with the token of each; what has not begun has no colour. */
    const FOLLOW = [['late', '--dm-error'], ['going', '--dm-accent'], ['done', '--dm-ok']];
    /** How long a step of Spela upp lasts, and how many steps the whole schedule takes. */
    const PLAY_MS = 400; const PLAY_STEPS = 60;
    const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

    /**
     * @param {{name: () => string, folder?: () => string, leadTo?: (made: any) => {label: string, onClick: () => void}, onDay: (state: {hidden: number[], colors: Array<{color: string, ids: number[]}>}|null) => void,
     *   choose: (task: any, ids: number[]) => void, add: (tool: string, args: any) => Promise<any>, ops?: () => any[], coming?: () => any[], addAll?: (steps: Array<{tool: string, args: any}>) => Promise<{added: number, refused: any}>, datasetId?: () => string, mark?: (ids: number[]) => void, still?: () => HTMLCanvasElement|null, drawn?: () => Promise<boolean>, fields?: () => void, make: () => void, onClose: () => void, locked?: (task: any) => string|null}} options
     *   onDay: the elements hidden and coloured on the day (null: the model as it is); choose: a task chosen, with its elements;
     *   add: a step into Ändringar; ops: the change set's; coming: those not yet in the file shown; addAll: many steps there at once, whole or not at all; mark: elements marked in the view; still: the 3D view as it is now, as a picture; drawn: waits for that view while it is being drawn; fields: the chosen task's fields came or went, and are to be placed; make: Faser, where tasks are given their elements; locked: why a task's days cannot be changed now
     */
    function create(options) {
      const s = { gone: false, loading: false, error: '', key: /** @type {any} */ (null), model: /** @type {any} */ (null), schedule: 0, day: /** @type {number|null} */ (null), task: /** @type {number|null} */ (null),
        folded: /** @type {Set<number>} */ (new Set()), zoom: 1, playing: false, start: '', finish: '', done: '', work: false, follow: false, actualStart: '', actualFinish: '', along: true, gaps: 'keep', earlier: false,
        coming: /** @type {Map<number, {start: number, finish: number, earlier: boolean}>} */ (new Map()),
        path: /** @type {Map<number, any>|null} */ (null), base: /** @type {Map<number, any>|null} */ (null) };
      const el = h('section', { class: 'dm-model-strip', 'aria-label': t('schedule4d.title'), 'data-schedule4d': '' });
      const headEl = h('div', { class: 'dm-model-strip-head' });
      const bodyEl = h('div', { class: 'dm-model-strip-body', tabindex: '-1' });
      const formEl = h('div', { class: 'dm-model-strip-form', hidden: true });
      const moving = movesPanel.create({ state: s, change: () => { void foresee(); }, pick: (id) => show1(id) });
      /** The chosen task's fields: in the inspector, or in the strip under its head (`dock`). */
      const taskEl = h('div', { class: 'dm-stack-sm' });
      el.append(headEl, moving.el, formEl, bodyEl);
      /** The form open under the head, one at a time: {name, view}. */
      let form = /** @type {any} */ (null);
      /** The file shown, for what reads more of it. */
      let file = /** @type {() => Promise<Uint8Array|null>} */ (async () => null);
      let turn = 0; let timer = /** @type {any} */ (0); let life = /** @type {any} */ (new Map()); let span = /** @type {[number, number]|null} */ (null);
      /** Each task's state on the day in Planerat mot verkligt. */
      let state = /** @type {Map<number, any>} */ (new Map());
      let slider = /** @type {any} */ (null); let date = /** @type {any} */ (null); let legend = /** @type {HTMLElement|null} */ (null);
      /** The file's work calendars, read when they are first needed. */
      let cals = /** @type {Promise<any[]>|null} */ (null);
      const tasks = () => (s.model ? schedule.rowsOf(s.model, s.schedule).map((x) => x.task) : []);

      /** The file shown: read once per version. @param {any} key @param {() => Promise<Uint8Array|null>} bytes */
      async function show(key, bytes) {
        if (s.key === key && !s.error) return;
        const first = s.model === null; const my = ++turn;
        s.key = key; file = bytes; cals = null; s.loading = true; s.error = ''; render();
        try {
          const file = await bytes();
          if (!file) throw new Error(t('model.structure.nofile'));
          const model = await schedule.load(file);
          if (my !== turn || s.gone) return;
          s.model = model;
          if (!model.schedules.some((x) => x.id === s.schedule)) s.schedule = (model.schedules.find((x) => x.type !== 'BASELINE' && !logEvents.isDiary(x)) || model.schedules.find((x) => !logEvents.isDiary(x)) || { id: 0 }).id;
          if (s.task !== null && !model.tasks.has(s.task)) s.task = null;
          if (first) for (const x of model.schedules) { const rows = schedule.rowsOf(model, x.id); if (rows.length > FOLD_FROM) for (const r of rows) if (r.task.children.length) s.folded.add(r.task.id); }
        } catch (err) { if (my !== turn || s.gone) return; s.error = String((err && err.message) || err); s.model = null; }
        s.loading = false;
        take();
        if (form && form.view.compare) form.view.compare(); else if (form && form.view.refresh) void form.view.refresh();
      }
      /** The schedule chosen, taken into use: what it does with the elements, its days and the day kept within them. */
      function take() {
        life = s.model ? schedule.lives(s.model, s.schedule) : new Map();
        reach();
        if (s.day !== null) s.day = span ? Math.min(span[1] + 1, Math.max(span[0] - 1, s.day)) : null;
        fields(); render(); tell(); void foresee();
      }
      let ahead = 0;
      /** The days the task chosen is being given. @returns {{id: number, start: number, finish: number}|null} */
      function changing() {
        const k = s.task !== null && s.model ? s.model.tasks.get(s.task) : null; const start = schedule.dayOf(s.start); const finish = schedule.dayOf(s.finish);
        return k && !k.children.length && !fixed(k) && start !== null && finish !== null && finish >= start && (k.start !== start || k.finish !== finish) ? { id: k.id, start, finish } : null;
      }
      /** What is about to move, said under the head and outlined in the chart: with the days being changed, or by the steps in Ändringar. */
      async function foresee() {
        const my = ++ahead; const model = s.model; const waits = (options.coming ? options.coming() : []).some((op) => op && op.tool === 'set_task_time');
        const got = model && (waits || changing()) ? await net().then((n) => movesPanel.look(n, model, changing(), { along: s.along, gaps: s.gaps, earlier: s.earlier, fixed }), () => null) : null;
        if (my !== ahead || s.gone || s.model !== model) return;
        moving.show(got);
        if (!got && !s.coming.size) return;
        s.coming = got ? got.days : new Map(); reach();
        if (span) { if (slider) { slider.setAttribute('min', String(span[0] - 1)); slider.setAttribute('max', String(span[1] + 1)); } if (date) { date.setAttribute('min', schedule.textOf(span[0] - 1)); date.setAttribute('max', schedule.textOf(span[1] + 1)); } }
        body();
      }
      /** The days the chart holds: the schedule's, with those of the plan it is compared with. */
      function reach() {
        span = s.follow ? progress.spanOf(tasks(), progress.today()) : schedule.spanOf(tasks().concat(s.base ? [...s.base.values()] : [], /** @type {any[]} */ ([...s.coming.values()])));
      }
      function choose(id) { stop(); s.schedule = Number(id); s.task = null; s.day = null; s.path = null; s.base = null; take(); if (form && form.view.compare) form.view.compare(); }
      /** The schedule shown as a net with its calendars, the steps not yet in the file counted as done. @param {any[]} [more] steps about to be made */
      async function net(more = []) {
        if (!cals) cals = file().then(async (bytes) => (bytes ? (await calendars.load(bytes)).calendars : []));
        const got = await cals;
        return moves.net(s.model, s.schedule, got, (options.coming ? options.coming() : []).concat(more));
      }
      /**
       * A step together with the tasks after that it moves, all or none. @param {{tool: string, args: any}} step @param {any} got what moves
       * @returns {Promise<{error?: any, n: number, held: number, early: number}>}
       */
      async function together(step, got) {
        const steps = moves.stepsOf(got); const out = { n: got.moved.length, held: got.held.length, early: got.moved.filter((x) => x.start < x.was.start).length };
        if (!steps.length || !options.addAll) { const one = (await options.add(step.tool, step.args)) || {}; return Object.assign(out, one.error ? { error: opForm.said(one.error) } : {}); }
        if (steps.length + 1 > many().room()) return Object.assign(out, { error: t('schedule4d.along.full', { n: i18n.formatNumber(steps.length + 1) }) });
        const all = await options.addAll([step].concat(steps));
        return Object.assign(out, all.refused ? { error: opForm.said(all.refused.error) } : {});
      }
      const fixed = (k) => !!(options.locked && options.locked(k));
      const NONE = { moved: [], held: [], over: [] };
      /** What is said of the tasks that went along, after what was done. @param {string} text @param {{n: number, held: number, early: number}} out */
      const alongWords = (text, out) => [text, out.n ? t('schedule4d.along.moved', { n: out.n }) : '', out.early ? t('schedulemoves.early', { n: out.early }) : '', out.held ? t('schedule4d.along.held', { n: out.held }) : ''].filter(Boolean).join(' ');
      const fields = () => { const k = s.task !== null && s.model ? s.model.tasks.get(s.task) : null; s.start = k && k.start !== null ? schedule.textOf(k.start) : ''; s.finish = k && k.finish !== null ? schedule.textOf(k.finish) : ''; s.work = !!(k && k.times.work); s.done = k && k.completion !== null ? String(Math.round(k.completion * 1000) / 10) : '';
        s.actualStart = k && k.actualStart !== null ? schedule.textOf(k.actualStart) : ''; s.actualFinish = k && k.actualFinish !== null ? schedule.textOf(k.actualFinish) : ''; };
      /** Tells the view the day's state, and the legend its counts. */
      function tell() {
        if (s.follow) { follow(); now(); return; }
        const got = s.day === null ? null : schedule.on(life, s.day);
        options.onDay(got ? { hidden: got.hidden, colors: STATES.map(([key, name]) => ({ color: token(name), ids: got[key] })).filter((g) => g.ids.length) } : null);
        if (legend) {
          legend.setAttribute('data-schedule4d-day', s.day === null ? '' : schedule.textOf(s.day));
          replace(legend, got ? STATES.map(([key]) => h('span', { class: 'dm-gantt-key', 'data-state': key, 'data-count': String(got[key].length), 'data-tip': t('schedule4d.state.' + key + '.tip'), text: t('schedule4d.state.' + key, { n: i18n.formatNumber(got[key].length) }) }))
            .concat(h('span', { class: 'dm-help', 'data-state': 'hidden', 'data-count': String(got.hidden.length), 'data-tip': t('schedule4d.state.hidden.tip'), text: t('schedule4d.state.hidden', { n: i18n.formatNumber(got.hidden.length) }) })) : null);
        }
        now();
      }
      /** The line of the day shown; in Planerat mot verkligt today's when none is chosen and it is on the axis. */
      function now() {
        const line = /** @type {HTMLElement|null} */ (bodyEl.querySelector('[data-gantt-now]')); const day = s.day === null && s.follow ? progress.today() : s.day;
        const on = day !== null && !!span && day >= span[0] - 1 && day <= span[1] + 1;
        if (line) { line.hidden = !on; if (on) line.style.left = at(/** @type {number} */ (day) + 0.5); }
      }
      /** The tasks' states on the day, and the elements by them. What has not begun is hidden on a chosen day only: without one the model is whole. */
      function follow() {
        const got = progress.elements(s.model || { tasks: new Map(), parts: new Map() }, state); const any = s.model && progress.told(tasks());
        options.onDay({ hidden: s.day === null ? [] : got.later.concat(got.gone), colors: FOLLOW.map(([key, name]) => ({ color: token(name), ids: got[key] })).filter((g) => g.ids.length) });
        if (!legend) return;
        const own = tasks().filter((k) => !k.children.length).map((k) => state.get(k.id)).filter(Boolean); const day = schedule.textOf(s.day === null ? progress.today() : s.day);
        legend.setAttribute('data-schedule4d-day', day);
        replace(legend, h('span', { class: 'dm-muted', text: t(s.day === null ? 'schedule4d.follow.today' : 'schedule4d.follow.day', { day }) }),
          FOLLOW.map(([key]) => { const n = own.filter((x) => x.kind === key).length; return h('span', { class: 'dm-gantt-key', 'data-state': key, 'data-count': String(n), 'data-tip': t('schedule4d.follow.' + key + '.tip'), text: t('schedule4d.follow.' + key, { n: i18n.formatNumber(n) }) }); }),
          any ? null : h('span', { class: 'dm-help', 'data-state': 'untold', text: t('schedule4d.follow.untold') }));
      }
      /** A task's state in words: how many days late and with what, or after its planned finish. @param {any} x */
      function stateWords(x) {
        if (!x) return '';
        if (x.kind === 'late') return t('schedule4d.follow.late.' + x.why, { n: x.days });
        if (x.kind === 'done') return x.days > 0 ? t('schedule4d.follow.done.after', { n: x.days }) : x.days < 0 ? t('schedule4d.follow.done.before', { n: -x.days }) : t('schedule4d.follow.is.done');
        return t('schedule4d.follow.is.' + x.kind);
      }
      function toggleFollow() { stop(); if (!s.follow && form && form.name === 'baseline') openForm('baseline'); s.follow = !s.follow; take(); }
      function setDay(day) {
        if (!span) return;
        s.day = day === null ? null : Math.min(span[1] + 1, Math.max(span[0] - 1, Math.round(day)));
        if (slider && s.day !== null) slider.value = String(s.day);
        if (date) date.value = s.day === null ? '' : schedule.textOf(s.day);
        const off = el.querySelector('[data-schedule4d-all]'); if (off) off.toggleAttribute('disabled', s.day === null);
        if (s.follow) body(); else tell();
      }
      /** The change before or after the day shown. @param {1|-1} way */
      function step(way) {
        stop();
        const days = schedule.changesOf(tasks()); const day = s.day === null ? (way > 0 ? -Infinity : Infinity) : s.day;
        const next = way > 0 ? days.find((d) => d > day) : days.reverse().find((d) => d < day);
        if (next !== undefined) setDay(next);
      }
      function stop() { clearInterval(timer); if (s.playing) { s.playing = false; head(); } }
      function play() {
        if (s.playing) { stop(); return; }
        if (!span) return;
        const by = Math.max(1, Math.round((span[1] - span[0] + 2) / PLAY_STEPS));
        if (s.day === null || s.day > span[1]) setDay(span[0] - 1);
        s.playing = true; head();
        timer = setInterval(() => { if (s.gone || !span || s.day === null || s.day > span[1] || !el.isConnected) { stop(); return; } setDay(s.day + by); }, PLAY_MS);
      }
      /** A task chosen: its elements marked and its card shown. @param {number} id */
      function pick(id) {
        s.task = id; fields(); head(); void foresee(); if (form && form.name === 'link') openForm('link', true); else if (form && (form.name === 'calendar' || form.name === 'resources')) form.view.render();
        for (const row of bodyEl.querySelectorAll('[data-gantt-task]')) row.setAttribute('aria-current', String(row.getAttribute('data-gantt-task') === String(id)));
        const k = s.model.tasks.get(id);
        options.choose(k, k.elements.slice());
      }
      /** Whether a task's length may be counted in working days: one with days and no parts, in a model that can say so. @param {any} k */
      const works = (k) => !old() && !k.children.length && !k.milestone && k.start !== null;
      async function setDays() {
        const k = s.task !== null && s.model ? s.model.tasks.get(s.task) : null;
        if (!k) return false;
        const done = String(s.done).trim() === '' ? null : opForm.number(s.done) / 100;
        const got = schedule.timeStep(k, s.start, s.finish, done !== done ? -1 : done, s.follow && !k.children.length ? { start: s.actualStart, finish: s.actualFinish } : null, works(k) ? s.work : null);
        const no = (text) => { overlays.toast.show(text, { kind: 'error' }); return false; };
        if (!got.step) return no(t('schedule4d.err.' + got.why));
        let after = /** @type {any} */ (NONE); const args = got.step.args;
        if (s.along && !k.children.length && args.start) {
          const model = s.model; const n = await net();
          if (s.gone || s.model !== model) return false;
          after = moves.moves(n, new Map([[k.id, { start: schedule.dayOf(args.start), finish: schedule.dayOf(args.finish || args.start) }]]), { fixed, gaps: s.gaps, earlier: s.earlier });
        }
        const out = await together(got.step, after);
        if (out.error) return no(out.error);
        overlays.toast.show(alongWords(t('schedule4d.changed', { name: k.name || '#' + k.id }), out), { kind: 'ok' });
        return true;
      }
      /** The steps of a kind in Ändringar that made something: the tasks and the schedule not yet in the file shown. @param {string} tool */
      const pending = (tool) => (options.ops ? options.ops() : []).filter((op) => op && op.tool === tool && op.ref);
      const keyOf = (x) => [x.identification || '', x.name || ''].join('\n');
      /** The tasks to choose among: the schedule's, then those waiting in Ändringar, which are named by their ref also when a preview shows them. @param {number} [but] */
      const choice = (but) => {
        const waiting = new Map(pending('create_task').map((op) => [keyOf(op), op]));
        return tasks().filter((k) => k.id !== but && !waiting.has(keyOf(k))).slice(0, CHOICES).map((k) => ({ value: String(k.id), label: schedule.labelOf(k) })).concat([...waiting.values()].map((op) => ({ value: op.ref, label: [schedule.codeOf(op), op.name || op.ref].filter(Boolean).join(' ') })));
      };
      const refOf = (v) => (/^\d+$/.test(String(v)) ? Number(v) : v);
      /** The schedule a new task goes in: the one shown, the one waiting in Ändringar, or a new one. @param {string} name @returns {Promise<{to?: any, error?: any}>} */
      async function scheduleFor(name) {
        // What is planned never goes in the diary of what has been done (data/log-events), though it is the schedule shown or the only one.
        const made = pending('create_work_schedule').filter((op) => !logEvents.isDiary(op)); const shown = s.model && s.schedule ? s.model.schedules.find((x) => x.id === s.schedule && !logEvents.isDiary(x)) : null;
        const own = made.find((op) => !shown || op.name === shown.name);
        if (own || shown) return { to: own ? own.ref : shown.id };
        const out = (await options.add('create_work_schedule', { name, identification: old() ? name : null, predefined_type: 'PLANNED' })) || {};
        return out.error ? { error: out.error } : { to: out.ref };
      }
      const old = () => /^IFC2X/.test(String((s.model && s.model.schema) || ''));
      /** What the forms that make many steps share: the model read, the schedule shown, the room left and the steps' way in. */
      const many = () => ({ model: () => s.model, schedule: () => s.schedule, room: () => Math.max(0, catalogue.LIMITS.max_steps - (options.ops ? options.ops().length : 0)),
        waiting: () => ['create_work_schedule', 'copy_work_schedule', 'create_task', 'set_task_time', 'link_tasks', 'move_task', 'assign_phase', 'create_phase'].some((tool) => (options.ops ? options.ops() : []).some((op) => op && op.tool === tool)),
        addAll: options.addAll || (() => Promise.resolve({ added: 0, refused: { error: '' } })) });
      /** A day drawn in 3D, with its picture and the words under it. A model that is being drawn again (a preview of Ändringar) is waited for. @param {number} day */
      async function frame(day) {
        if (options.drawn) await options.drawn();
        setDay(day);
        const image = options.still ? options.still() : null;
        if (!image) throw new Error(t('film.no3d'));
        const text = [options.name(), schedule.textOf(day)].concat(Array.from(legend ? legend.querySelectorAll('.dm-gantt-key') : []).filter((x) => x.getAttribute('data-count') !== '0').map((x) => x.textContent || '')).join(' · ');
        return { image, text, name: schedule.textOf(day) };
      }
      let kept = /** @type {number|null} */ (null); /** Where the slider stood when no day was set (G529). */ let stood = '';
      /** What a work calendar may be given to: the schedule shown, by its ref while it waits in Ändringar, and the task chosen. */
      const worksBy = () => {
        const shown = s.model && s.schedule ? s.model.schedules.find((x) => x.id === s.schedule) : null; const made = shown && pending('create_work_schedule').find((op) => op.name === shown.name);
        const k = s.task !== null && s.model ? s.model.tasks.get(s.task) : null; const waits = k && pending('create_task').find((op) => keyOf(op) === keyOf(k));
        return [shown ? { id: made ? made.ref : shown.id, name: shown.name || t('schedule4d.unnamed') } : null, k ? { id: waits ? waits.ref : k.id, name: k.name || '#' + k.id } : null].filter(Boolean);
      };
      /** What Resurser and Mål och krav take (ui/bearbeta/resource-forms). */
      const aims = () => ({ bytes: () => file(), ops: () => (options.ops ? options.ops() : []), add: options.add, picked: () => (options.picked ? options.picked() : []) });
      /** The task a resource is given to, by its step's ref while that waits. */
      const taskOf = () => { const k = s.task !== null && s.model ? s.model.tasks.get(s.task) : null; const waits = k && pending('create_task').find((op) => keyOf(op) === keyOf(k)); return k ? { id: waits ? waits.ref : k.id, guid: waits ? '' : k.guid, name: k.name } : null; };
      /** A task named in a form chosen, and its row brought into sight. @param {number} id */
      function show1(id) { if (!s.model || !s.model.tasks.has(id)) return; pick(id); const row = bodyEl.querySelector(`[data-gantt-task="${id}"]`); if (row) row.scrollIntoView({ block: 'nearest' }); }
      /** The day the next task starts when the one before is ready on `text`, its last day: the day after, and with Arbetsdagar the next working day. @param {string} text @param {any} [clock] */
      const dayAfter = (text, clock) => {
        const end = text ? schedule.dayOf(text) : null; if (end === null) return '';
        let day = end + 1; if (clock) for (let i = 0; i < 60 && clock.count(day, day) <= 0; i++) day += 1;
        return schedule.textOf(day);
      };
      /** Ny uppgift with Arbetsdagar on from the start where the schedule has a work calendar (P-1356), until the person says otherwise. @param {any} form */
      const counted = (form) => {
        const v = form.state.values;
        form.refresh = async () => {
          if (v.worktime !== null || !s.schedule) return;
          const n = await net().catch(() => null);
          if (n && !form.state.gone && v.worktime === null && !n.clockOf(s.schedule).every) {
            v.worktime = true; const sw = form.el.querySelector('[data-op-field="worktime"]'); if (sw) sw.checked = true;
            const day = form.el.querySelector('[data-op-field="start"]'); if (s.finish && v.start === dayAfter(s.finish)) { v.start = dayAfter(s.finish, n.clockOf(s.schedule)); if (day) day.value = v.start; }
          }
        };
        void form.refresh(); return form;
      };
      const FORMS = {
        resources: () => D.require('ui/bearbeta/resource-forms').resource(Object.assign({ task: taskOf }, aims())),
        objectives: () => D.require('ui/bearbeta/resource-forms').objective(aims()),
        calendar: () => calendarForm.create({ bytes: () => file(), targets: /** @type {any} */ (worksBy), ops: () => (options.ops ? options.ops() : []), add: options.add }),
        film: () => filmForm.create({ span: () => span, frame, before: () => { stop(); kept = s.day; stood = slider ? slider.value : ''; }, after: () => { setDay(kept); if (slider && stood !== '') slider.value = stood; }, name: () => t('film.name', { name: options.name() }) }),
        curve: () => costCurve.create({ bytes: () => file(), schedule: s.schedule, name: options.name, folder: options.folder, origin: options.origin, leadTo: options.leadTo, mark: options.mark }),
        load: () => D.require('ui/bearbeta/resource-load').create({ bytes: () => file(), schedule: s.schedule, name: options.name, folder: options.folder, origin: options.origin, leadTo: options.leadTo, pick: (id) => { if (s.model && s.model.tasks.has(id)) { openForm('load'); show1(id); } } }),
        path: () => D.require('ui/bearbeta/schedule-path-form').create({ net, model: () => s.model, room: many().room, addAll: many().addAll, draw: (x) => { s.path = x; body(); }, pick: show1 }),
        baseline: () => D.require('ui/bearbeta/schedule-baseline-form').create(Object.assign(many(), { today: progress.today, draw: (/** @type {any} */ x) => { s.base = x; reach(); render(); }, pick: show1 })),
        print: () => D.require('ui/bearbeta/gantt-sheet-form').create({ model: () => s.model, schedule: () => s.schedule, name: options.name, shown: () => ({ folded: new Set(s.folded), path: s.path, base: s.base, critical }) }),
        file: () => fileForm.create(Object.assign(many(), { onDone: (more) => { if (!more) openForm('file'); } })),
        rules: () => rulesForm.create(Object.assign(many(), { datasetId: options.datasetId ? options.datasetId() : '', mark: options.mark || (() => {}), pick, onDone: () => openForm('rules') })),
        task: () => counted(opForm.create({ name: 'task', label: t('schedule4d.add'), tip: t('schedule4d.add.make.tip'), values: { schedule: t('schedule4d.title'), name: '', identification: '', start: dayAfter(s.finish), finish: '', milestone: false, worktime: null, parent: '', after: s.task !== null ? String(s.task) : '' },
          fields: [{ key: 'schedule', label: t('schedule4d.add.schedule'), tip: t('schedule4d.add.schedule.tip'), shown: () => !s.schedule && !pending('create_work_schedule').length },
            { key: 'name', label: t('schedule4d.col.namn'), tip: t('schedule4d.add.name.tip') }, { key: 'identification', label: t('schedule4d.col.beteckning'), tip: t('schedule4d.add.identification.tip') },
            { key: 'start', type: 'date', label: t('schedule4d.start'), tip: t('schedule4d.add.start.tip') }, { key: 'finish', type: 'date', label: t('schedule4d.finish'), tip: t('schedule4d.add.finish.tip'), shown: (v) => !v.milestone },
            { key: 'milestone', type: 'switch', redraw: true, label: t('schedule4d.add.milestone'), tip: t('schedule4d.add.milestone.tip') },
            { key: 'worktime', type: 'switch', label: t('schedule4d.work'), tip: t('schedule4d.add.work.tip'), shown: (v) => !v.milestone && !old() },
            { key: 'parent', type: 'select', label: t('schedule4d.add.parent'), tip: t('schedule4d.add.parent.tip'), options: () => [{ value: '', label: '–' }].concat(choice()) },
            { key: 'after', type: 'select', label: t('schedule4d.col.efter'), tip: t('schedule4d.add.after.tip'), options: () => [{ value: '', label: '–' }].concat(choice()) }],
          go: async (v) => {
            const name = String(v.name).trim(); const id = String(v.identification).trim();
            if (!name) return t('model.phases.err.name');
            if (old() && !id) return t('core.err.plan.id');
            if (!v.milestone && v.finish && v.start && v.finish < v.start) return t('schedule4d.err.order');
            const parent = v.parent ? refOf(v.parent) : null;
            const to = parent === null ? await scheduleFor(String(v.schedule).trim() || t('schedule4d.title')) : {};
            if (to.error) return to.error;
            const out = (await options.add('create_task', { schedule: parent === null ? to.to : null, parent, name, identification: id || null, milestone: v.milestone || null, start: v.start || null, finish: v.milestone ? null : v.finish || null, worktime: v.worktime && !v.milestone && !old() && v.start && v.finish ? true : null, after: v.after ? [refOf(v.after)] : null })) || {};
            if (out.error) return out.error;
            overlays.toast.show(t('schedule4d.added', { name }), { kind: 'ok' });
            const n = v.worktime && v.finish && s.schedule ? await net().catch(() => null) : null;
            Object.assign(v, { name: '', identification: '', start: v.finish ? dayAfter(v.finish, n ? n.clockOf(s.schedule) : null) : v.start, finish: '', after: out.ref || '' });
            if (!s.model || !s.model.tasks.size) body();
            return '';
          } })),
        link: () => {
          const k = s.task !== null && s.model ? s.model.tasks.get(s.task) : null;
          if (!k) return null;
          const has = (v) => k.after.some((x) => String(x.id) === String(v));
          const first = k.after.length ? String(k.after[0].id) : '';
          const values = { from: first, type: 'FINISH_START', lag: '', worktime: false, remove: false };
          return opForm.create({ name: 'link', title: t('schedule4d.link.title', { name: k.name || '#' + k.id }), label: t('schedule4d.link'), tip: t('schedule4d.link.make.tip'), icon: 'link', values,
            fields: [{ key: 'from', type: 'select', redraw: true, label: t('schedule4d.link.from'), tip: t('schedule4d.link.from.tip'), options: () => [{ value: '', label: '–' }].concat(choice(k.id)) },
              { key: 'type', type: 'select', label: t('schedule4d.link.type'), tip: t('schedule4d.link.type.tip'), options: () => opForm.choices(catalogue.ENUMS.sequence_types, (x) => t('ai.change.link_tasks.' + x)), shown: (v) => !v.remove },
              { key: 'lag', type: 'number', step: '1', label: t('schedule4d.link.lag'), tip: t('schedule4d.link.lag.tip'), shown: (v) => !v.remove },
              { key: 'worktime', type: 'switch', label: t('schedule4d.work'), tip: t('schedule4d.link.work.tip'), shown: (v) => !v.remove && !old() },
              { key: 'remove', type: 'switch', redraw: true, label: t('schedule4d.link.remove'), tip: t('schedule4d.link.remove.tip'), shown: (v) => has(v.from) }],
            go: async (v) => {
              if (!v.from) return t('schedule4d.link.none');
              const lag = String(v.lag).trim() === '' ? null : opForm.number(v.lag);
              if (lag !== null && !Number.isInteger(lag)) return t('schedule4d.link.days');
              const gone = v.remove && has(v.from);
              const step = { tool: 'link_tasks', args: { from: refOf(v.from), to: k.id, type: gone ? null : v.type, lag: gone ? null : lag, worktime: !gone && lag ? !!v.worktime || (old() ? null : false) : null, remove: gone || null } };
              // A task that would break the new order moves with it.
              const after = s.along && !gone ? moves.moves(await net([Object.assign({ tool: 'link_tasks' }, step.args, lag === null ? { lag: undefined } : {})]), new Map(), { asked: [k.id], fixed }) : NONE;
              const out = await together(step, after);
              if (!out.error) overlays.toast.show(alongWords(t('schedule4d.linked', { name: k.name || '#' + k.id }), out), { kind: 'ok' });
              return out.error || '';
            } });
        },
      };
      /** A form opened under the head, or closed when it is open (`keep`: drawn again). @param {string} name @param {boolean} [keep] */
      function openForm(name, keep) {
        const same = form && form.name === name;
        if (form) form.view.destroy();
        form = null;
        // Skriv ut prints what the chart shows, so the critical path and the baseline stay in it.
        const stays = name === 'print' && !(same && !keep); const drawn = !stays && (s.path || s.base); if (!stays) { s.path = null; s.base = null; }
        if (name === 'baseline' && !same && s.follow) { s.follow = false; take(); } else if (drawn) { reach(); body(); }
        const view = same && !keep ? null : /** @type {any} */ (FORMS)[name]();
        if (view) form = { name, view };
        replace(formEl, view ? view.el : null); formEl.hidden = !view; el.toggleAttribute('data-whole', !!view && (name === 'curve' || name === 'load'));
        head();
      }
      /** The schedule shown as Microsoft Project XML, saved on the computer. */
      function save() {
        const one = s.model.schedules.find((x) => x.id === s.schedule); const name = (one && one.name) || t('schedule4d.title');
        const text = formats.writeMsProject({ name, rows: schedule.rowsOf(s.model, s.schedule), textOf: schedule.textOf });
        files.download(new Blob([text], { type: 'application/xml' }), files.safeName(name, 'xml'));
        overlays.toast.show(t('schedule4d.save.done', { name }), { kind: 'ok' });
        return text;
      }
      async function table() {
        const { columns, rows } = schedule.tableOf(s.model, s.schedule, t);
        const name = t('schedule4d.table.name', { name: options.name() });
        const meta = await datasets.create({ name, columns, rows, source: { kind: 'derived', tool: 'model:schedule4d', read: options.origin ? options.origin() : [] }, folder: options.folder ? options.folder() : '' });
        overlays.toast.show(t('schedule4d.table.made', { name: meta.name }), { kind: 'ok', action: options.leadTo ? options.leadTo(meta) : undefined });
        return meta;
      }
      const at = (day) => (span ? (100 * (day - span[0] + 1)) / (span[1] - span[0] + 3) + '%' : '0');
      const icon = (key, name, attr, onClick, attrs) => basic.button(Object.assign({ label: t(key), icon: name, 'icon-only': true, size: 'sm', variant: 'ghost', title: t(key + '.tip'), [attr]: '', onClick }, attrs || {}));

      /** The task's fields drawn as it is now; the one who shows the strip places them when they come or go. */
      function card() {
        const k = s.task !== null && s.model ? s.model.tasks.get(s.task) : null;
        const had = taskEl.hasAttribute('data-schedule4d-task');
        if (!k) { taskEl.removeAttribute('data-schedule4d-task'); replace(taskEl); taskEl.remove(); if (had && options.fields) options.fields(); return; }
        const why = options.locked ? options.locked(k) : null;
        const day = (key) => { const x = /** @type {any} */ (h('dm-input', { type: 'date', inline: '', label: t('schedule4d.' + key), 'data-schedule4d-task-day': key, value: s[key], disabled: why || k.children.length ? '' : null })); x.addEventListener('change', () => { s[key] = String(x.value || ''); void foresee(); }); return x; };
        const done = /** @type {any} */ (h('dm-input', { type: 'number', inline: '', min: '0', max: '100', label: t('schedule4d.done.label'), title: t('schedule4d.done.tip'), value: s.done, disabled: why ? '' : null, 'data-schedule4d-done': '' }));
        done.addEventListener('change', () => { s.done = String(done.value || ''); });
        const along = !why && !k.children.length ? /** @type {any} */ (h('dm-switch', { label: t('schedule4d.along'), title: t('schedule4d.along.tip'), 'data-schedule4d-along': '' })) : null;
        if (along) { along.checked = s.along; along.addEventListener('change', () => { s.along = !!along.checked; void foresee(); }); }
        const worked = !why && works(k) ? /** @type {any} */ (h('dm-switch', { label: t('schedule4d.work'), title: t('schedule4d.work.tip'), 'data-schedule4d-work': '' })) : null;
        if (worked) { worked.checked = s.work; worked.addEventListener('change', () => { s.work = !!worked.checked; }); }
        taskEl.setAttribute('data-schedule4d-task', String(k.id));
        replace(taskEl, h('h4', { text: t('schedule4d.task', { name: k.name || '#' + k.id }) }),
          h('div', { class: 'dm-field-grid' }, day('start'), day('finish'), s.follow && !k.children.length ? [day('actualStart'), day('actualFinish')] : null, done, worked, along),
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('schedule4d.change'), size: 'sm', icon: 'plus', title: why || t(k.children.length ? 'schedule4d.err.summary' : 'schedule4d.change.tip'), disabled: why ? '' : null, 'data-schedule4d-change': '', onClick: () => { void setDays(); } }),
            icon('schedule4d.order', 'route', 'data-schedule4d-link', () => openForm('link'), { disabled: why ? '' : null, pressed: String(!!form && form.name === 'link') })));
        if (!had) { if (options.fields) options.fields(); else dock(); }
      }
      /** The fields in the strip, under its head: where the inspector is not in sight. */
      function dock() { if (s.gone || !taskEl.hasAttribute('data-schedule4d-task')) return; taskEl.removeAttribute('data-headed'); if (taskEl.parentElement !== el) headEl.after(taskEl); }

      function head() {
        if (s.gone) return;
        const list = s.model ? s.model.schedules : [];
        slider = null; date = null;
        if (span) {
          slider = h('dm-input', { type: 'range', min: String(span[0] - 1), max: String(span[1] + 1), step: '1', 'aria-label': t('schedule4d.day'), value: String(s.day === null ? span[0] - 1 : s.day), 'data-schedule4d-slider': '' });
          slider.addEventListener('input', () => { stop(); setDay(Number(slider.value)); });
          date = h('dm-input', { type: 'date', 'aria-label': t('schedule4d.day'), value: s.day === null ? '' : schedule.textOf(s.day), min: schedule.textOf(span[0] - 1), max: schedule.textOf(span[1] + 1), 'data-schedule4d-date': '' });
          date.addEventListener('change', () => { stop(); setDay(schedule.dayOf(date.value)); });
        }
        legend = h('div', { class: 'dm-row-wrap dm-small', role: 'status', 'data-schedule4d-day': '' });
        const pressed = (name) => ({ pressed: String(!!form && form.name === name) });
        /** An entry of the head's menus (P-1487): a form it opens, checked while it is open, or what it does. */
        const entry = (key, name, opens, run) => ({ id: key, label: t(key), tip: t(key + '.tip'), icon: name, form: opens, checked: opens ? !!form && form.name === opens : undefined, onSelect: run || (() => openForm(opens)) });
        const menu = (group, name, entries) => {
          const items = entries.filter(Boolean); if (!items.length) return null;
          const btn = /** @type {any} */ (h('dm-menu-button', { label: t('schedule4d.menu.' + group), icon: name, size: 'sm', variant: 'ghost', title: t('schedule4d.menu.' + group + '.tip'), pressed: items.some((x) => x.checked) ? 'true' : null, 'data-schedule4d-menu': group }));
          btn.items = () => items; return btn;
        };
        replace(headEl,
          h('div', { class: 'dm-row-wrap' },
            h('strong', { text: t('schedule4d.title') }),
            list.length > 1 ? basic.select('', list.map((x) => ({ value: String(x.id), label: x.name || t(x.id ? 'schedule4d.unnamed' : 'schedule4d.loose') })), String(s.schedule), choose, { inline: '', 'aria-label': t('schedule4d.schedule'), 'data-schedule4d-choose': '' }) : list.length ? h('span', { class: 'dm-muted', text: list[0].name || '' }) : null,
            h('span', { class: 'dm-model-strip-end' },
              s.model ? basic.button({ label: t('schedule4d.add'), icon: 'plus', size: 'sm', title: t('schedule4d.add.tip'), 'data-schedule4d-add': '', onClick: () => openForm('task'), ...pressed('task') }) : null,
              span ? icon('schedule4d.follow', 'activity', 'data-schedule4d-follow', toggleFollow, { pressed: String(s.follow) }) : null,
              menu('plan', 'list-ordered', [list.length && entry('schedule4d.rules', 'list-checks', 'rules'), entry('schedule4d.new', 'layers', '', options.make), s.model && entry('workcal', 'calendar-days', 'calendar'), s.model && entry('resource', 'package', 'resources'), s.model && entry('objective', 'list-checks', 'objectives')]),
              menu('review', 'chart-line', [span && entry('schedulepath', 'circle-alert', 'path'), span && entry('baseline', 'history', 'baseline'), list.length && entry('cashflow', 'chart-line', 'curve'), list.length && entry('resload', 'chart-column', 'load')]),
              menu('file', 'file-text', [s.model && entry('schedule4d.read', 'upload', 'file'), list.length && entry('schedule4d.save', 'download', '', save),
                list.length && entry('schedule4d.table', 'table', '', () => { table().catch((err) => overlays.toast.show(String((err && err.message) || err), { kind: 'error' })); }), span && entry('ganttsheet', 'file-text', 'print'), span && options.still && entry('film', 'video', 'film')])),
            icon('schedule4d.close', 'x', 'data-schedule4d-close', options.onClose, { 'data-strip-close': '' })),
          span ? h('div', { class: 'dm-model-strip-time' }, icon('schedule4d.previous', 'chevron-left', 'data-schedule4d-previous', () => step(-1)), icon(s.playing ? 'schedule4d.pause' : 'schedule4d.play', s.playing ? 'square' : 'play', 'data-schedule4d-play', play),
            icon('schedule4d.next', 'chevron-right', 'data-schedule4d-next', () => step(1)), slider, date,
            icon('schedule4d.all', 'box', 'data-schedule4d-all', () => { stop(); setDay(null); }, { disabled: s.day === null ? '' : null }),
            icon('schedule4d.wider', 'plus', 'data-schedule4d-wider', () => { s.zoom = Math.min(16, s.zoom * 2); body(); }), icon('schedule4d.narrower', 'minus', 'data-schedule4d-narrower', () => { s.zoom = Math.max(1, s.zoom / 2); body(); })) : null,
          legend);
        // The slider's value again once its ends are set: a range takes no value outside them.
        if (slider && span) slider.value = String(s.day === null ? span[0] - 1 : s.day);
        card();
        tell();
      }

      function body() {
        if (s.gone) return;
        if (s.loading && !s.model) { replace(bodyEl, h('dm-progress', { indeterminate: true, label: t('schedule4d.loading') })); return; }
        if (s.error) { replace(bodyEl, h('p', { class: 'dm-error dm-small', 'data-schedule4d-error': '', text: s.error })); return; }
        const rows = s.model ? schedule.rowsOf(s.model, s.schedule, s.folded) : [];
        if (!rows.length) {
          // Tasks added here wait in Ändringar until they are previewed (P-1625).
          const waits = pending('create_task').length;
          const none = /** @type {any} */ (h('dm-empty-state', { icon: 'chart-bar-big', heading: waits ? t('schedule4d.waits', { n: waits }) : t('schedule4d.none'), text: t(waits ? 'schedule4d.waits.text' : 'schedule4d.none.text'), 'data-schedule4d-none': waits ? 'waits' : '' }));
          replace(bodyEl, none); return;
        }
        const shown = rows.slice(0, MOST); const top = bodyEl.scrollTop; const left = bodyEl.scrollLeft;
        state = s.follow ? progress.states(s.model, s.schedule, s.day === null ? progress.today() : s.day, progress.today()) : new Map();
        const wide = Math.max(4, Math.round(((el.clientWidth || 900) * 0.6 * s.zoom) / 72));
        const marks = span ? schedule.ticks(span[0], span[1], wide) : [];
        const track = (children, attrs) => h('div', Object.assign({ class: 'dm-gantt-track' }, attrs || {}), children);
        const box = h('div', { class: 'dm-gantt', role: 'list', 'data-gantt': String(rows.length), 'data-follow': s.follow ? '' : null, 'data-base': s.base ? '' : null, style: { minWidth: s.zoom > 1 ? s.zoom * 60 + '%' : '' } },
          h('div', { class: 'dm-gantt-row dm-gantt-axis', 'aria-hidden': 'true' }, h('div', { class: 'dm-gantt-name' }), track(marks.map((m) => h('span', { class: 'dm-gantt-tick', style: { left: at(m.day) }, text: m.label })))),
          shown.map(({ task: k, depth }) => rowOf(k, depth)));
        // The lines between the tasks lie over the rows, in percent across and rows down.
        const lines = links(shown);
        const over = h('div', { class: 'dm-gantt-over', 'aria-hidden': 'true' }, h('div', { class: 'dm-gantt-name' }), track([lines, h('div', { class: 'dm-gantt-now', 'data-gantt-now': '', hidden: '' })]));
        box.append(over);
        replace(bodyEl, box, rows.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(rows.length - MOST) }) }) : null);
        bodyEl.scrollTop = top; bodyEl.scrollLeft = left;
        tell();
      }
      function rowOf(k, depth) {
        const from = k.start !== null ? k.start : k.finish; const to = k.finish !== null ? k.finish : k.start;
        const days = from === null ? t('schedule4d.nodays') : from === to ? schedule.textOf(from) : `${schedule.textOf(from)} – ${schedule.textOf(to)}`;
        const name = k.name || schedule.labelOf(k);
        const type = k.type ? t('model.phase.type.' + k.type) : '';
        const next = s.coming.get(k.id);
        const slack = s.path ? s.path.get(k.id) : null; const base = s.base ? s.base.get(k.id) : null; const was = base && base.start !== null && base.finish !== null ? base : null;
        const tip = [name, type, days, k.repeat ? D.require('data/upkeep').everyText(k.repeat) : '', t('schedule4d.elements', { n: i18n.formatNumber(k.elements.length) }), k.completion !== null ? t('schedule4d.done', { n: i18n.formatNumber(Math.round(k.completion * 100)) }) : '', critical(k) ? t('schedule4d.critical') : '', slack && slack.total > 0 ? t('schedulepath.float', { n: slack.total }) : '', was ? t('baseline.shown', { days: `${schedule.textOf(was.start)} – ${schedule.textOf(was.finish)}` }) : '', stateWords(state.get(k.id)), next ? t('schedulemoves.to', { days: next.start === next.finish ? schedule.textOf(next.start) : `${schedule.textOf(next.start)} – ${schedule.textOf(next.finish)}` }) : ''].filter(Boolean).join(' · ');
        const point = k.milestone && !k.children.length;
        const bar = from === null || !span ? null : h('span', { class: 'dm-gantt-bar', 'data-work': schedule.workOf(k.type), 'data-summary': k.children.length ? '' : null, 'data-milestone': point ? '' : null, 'data-critical': critical(k) ? '' : null,
          style: point ? { left: at(from + 0.5) } : { left: at(from), width: `calc(${at(to + 1)} - ${at(from)})` } },
        k.completion ? h('span', { class: 'dm-gantt-done', style: { width: Math.max(0, Math.min(100, k.completion * 100)) + '%' } }) : null);
        const folded = s.folded.has(k.id); const is = state.get(k.id); const late = is && (is.kind === 'late' || (is.kind === 'done' && is.days > 0));
        // What has happened, under what was planned: from the actual start to the actual finish, or to the day while it goes on.
        const day = s.day === null ? progress.today() : s.day; const began = k.actualStart !== null ? k.actualStart : k.actualFinish; const ended = k.actualFinish !== null && k.actualFinish <= day ? k.actualFinish : day;
        const actual = !is || k.children.length || !span || began === null || began > day ? null : h('span', { class: 'dm-gantt-actual', 'data-gantt-actual': is.kind, 'data-late': late ? '' : null, style: { left: at(began), width: `calc(${at(Math.min(ended, span[1] + 1) + 1)} - ${at(began)})` } });
        // How long the task can wait, after its bar; and where the plan compared with has it, under it.
        const wait = slack && slack.total > 0 && span && to !== null ? h('span', { class: 'dm-gantt-float', 'data-gantt-float': String(slack.total), style: { left: at(to + 1), width: `calc(${at(Math.min(slack.finish, span[1]) + 1)} - ${at(to + 1)})` } }) : null;
        const kept = was && span ? h('span', { class: 'dm-gantt-base', 'data-gantt-base': '', style: { left: at(was.start), width: `calc(${at(was.finish + 1)} - ${at(was.start)})` } }) : null;
        // Where it is about to go, outlined over its row.
        const goes = next && span ? h('span', { class: 'dm-gantt-coming', 'data-gantt-coming': schedule.textOf(next.start), 'data-earlier': next.earlier ? '' : null, style: { left: at(next.start), width: `calc(${at(next.finish + 1)} - ${at(next.start)})` } }) : null;
        return h('div', { class: 'dm-gantt-row', role: 'listitem', 'data-gantt-state': is ? is.kind : null, 'data-gantt-task': String(k.id), 'aria-current': String(s.task === k.id) },
          h('div', { class: 'dm-gantt-name', style: { paddingLeft: `calc(${depth} * var(--dm-s-4))` } },
            k.children.length ? h('button', { type: 'button', class: 'dm-gantt-fold', 'aria-expanded': String(!folded), 'aria-label': t('schedule4d.fold', { name }), 'data-tip': t('schedule4d.fold.tip'), 'data-gantt-fold': String(k.id),
              onClick: () => { if (folded) s.folded.delete(k.id); else s.folded.add(k.id); body(); if (form && form.name === 'print') void form.view.refresh(); } }, h('dm-icon', { name: folded ? 'chevron-right' : 'chevron-down' })) : h('span', { class: 'dm-gantt-fold' }),
            h('button', { type: 'button', class: 'dm-gantt-label', 'data-tip': tip, 'data-gantt-pick': String(k.id), onClick: () => pick(k.id), text: name }),
            late ? h('span', { class: 'dm-gantt-late', 'data-gantt-late': String(is.days), 'data-tip': stateWords(is), text: t('schedule4d.follow.short', { n: i18n.formatNumber(is.days) }) }) : null),
          h('div', { class: 'dm-gantt-track', onClick: () => pick(k.id) }, bar, wait, kept, actual, goes));
      }
      /** Whether a task is critical: as counted while Kritiska vägen is open, else as the file says. A task with parts is when one of them is. @param {any} k @returns {boolean} */
      function critical(k) { if (!s.path) return k.critical; const x = s.path.get(k.id); return x ? x.critical : k.children.some((id) => critical(s.model.tasks.get(id))); }
      /** The lines from the tasks a task follows, from the end IfcRelSequence names to the end it names. */
      function links(shown) {
        const svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('class', 'dm-gantt-links'); svg.setAttribute('viewBox', `0 0 100 ${shown.length}`); svg.setAttribute('preserveAspectRatio', 'none');
        if (!span) return svg;
        const where = new Map(shown.map((x, i) => [x.task.id, i])); let n = 0;
        const x = (day) => parseFloat(at(day));
        for (const [k, i] of shown.map((r, no) => /** @type {[any, number]} */ ([r.task, no]))) {
          for (const a of k.after) {
            const j = where.get(a.id); const p = s.model.tasks.get(a.id);
            const from = /^START_/.test(a.type) ? p.start : p.finish === null ? null : p.finish + 1; const to = /_FINISH$/.test(a.type) ? (k.finish === null ? null : k.finish + 1) : k.start;
            if (j === undefined || from === null || to === null) continue;
            const line = document.createElementNS(NS, 'path');
            line.setAttribute('d', `M${x(from)} ${j + 0.5}V${i > j ? j + 0.95 : j + 0.05}H${x(to)}V${i + 0.5}`);
            line.setAttribute('vector-effect', 'non-scaling-stroke');
            svg.append(line); n++;
          }
        }
        svg.setAttribute('data-gantt-links', String(n));
        return svg;
      }
      function render() { head(); body(); }
      render();
      return { el, state: s, show, task: () => (taskEl.hasAttribute('data-schedule4d-task') ? taskEl : null), dock, sync: () => { void foresee(); }, setDay, step, play, pick, setDays, toggleFollow, openForm, form: () => form, table, save, choose, render,
        destroy: () => { stop(); if (form) form.view.destroy(); s.gone = true; turn++; options.onDay(null); taskEl.remove(); el.remove(); } };
    }
    return { create };
  });
})();
