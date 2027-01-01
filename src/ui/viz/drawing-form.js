// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's drawings in Visualisera (K7, B-143): the chosen drawing of the model's definition (data/model-drawings) with its
 * settings and a preview of its sheet (viz/model-sheets), drawn again shortly after a setting changes. A plan has its storey, cut
 * height, view depth and the doors' and windows' label (an attribute or a property, by its path); a section its letter, direction,
 * line and view depth; an elevation its side; a schedule (P-132, *Ny förteckning*) which of the app's or the model's saved schedules it
 * is, on as many sheets as it needs; each drawing its phase after Pset_*Common.Status (everything, a demolition plan or what
 * will stand), a ceiling plan its storey as a plan, the phases of the work whose elements alone it shows (B3: the model's IfcTask, when it has any) and the model's
 * document (IfcDocumentInformation) that fills the title block. In front stand the drawing, its measures, the rooms' colours, the paper
 * and the scale, each with its words in the field's tip; the rest, with the rule as IDS's applicability, is under *Fler alternativ* (V5). The settings are kept in the model dataset's file, not in the IFC file; *Ny ritning* adds a copy of the
 * drawing and *Ta bort* removes it. The sheet is out as SVG or PDF through the chart's export; Exportera gives them all.
 * B-147: *Skriv ritningarna i modellen* turns the definition into steps (viz/model-sheets' ifcStepsOf: create_drawing for a drawing
 * the model lacks, update_drawing for one it has, and the materials' hatching) and hands them to the model's change set in Bearbeta
 * as the card Native IFC does; the definition remembers each drawing's GlobalId, found by its name once the model has it.
 * G8: *Ritningsförteckning* lists every sheet with its number, drawing, kind, scale, paper and document (viz/model-sheets' listOf)
 * under the settings, and keeps it as a table dataset. P-136: the kind, the paper, the area, the details, the texts and the model's own
 * drawings are ui/viz/drawing-parts', the lists on the sheet ui/viz/drawing-lists' (P-842), the templates and the print sets ui/viz/drawing-sets' (P-433). P-496: a drawing with others on its sheet is one entry of the list, whose settings are the drawing's
 * that is edited.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-form', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-drawings', 'data/datasets', 'analysis/schedule', 'ui/viz/drawing-parts', 'ui/viz/drawing-sets', 'ui/viz/drawing-lists', 'ui/viz/drawing-rooms', 'ui/viz/section-browser', 'ui/viz/profile-fields', 'ui/viz/sheet-run-form', 'ui/viz/drawing-tags', 'ui/viz/drawing-services', 'ui/viz/drawing-linked', 'ui/viz/drawing-block', 'ui/viz/drawing-clashes', 'ui/viz/drawing-look'], (base, basic, overlays, drawings, datasets, schedule, partsMod, setsMod, listsMod, roomsMod, acrossMod, profilesMod, runs, tagsMod, servicesMod, linkedMod, blockMod, clashesMod, lookMod) => {
    const { h, t, i18n, replace } = base;
    /** How long after a change the preview is drawn again and the definition kept (ms). */
    const WAIT = 400;

    const { titleOf, SIDE_NAMES } = drawings;

    /** The most a sheet is enlarged, and one step of it. */
    const MOST_ZOOM = 12; const STEP = 1.4;
    /**
     * A frame in which a sheet is enlarged: the wheel about the pointer, a drag when nothing is being picked, and the view bar's
     * tools. The sheet is vectors, so its measures are sharp at every size.
     * @param {HTMLElement} sheet @param {() => boolean} picking @returns {{el: HTMLElement, adapter: Record<string, () => void>}}
     */
    function zoomFrame(sheet, picking) {
      const el = h('div', { class: 'dm-sheet-frame', 'data-drawing-zoom': '1' }, sheet);
      let k = 1; let whole = 0;
      const to = (/** @type {number} */ next, /** @type {any} */ at = undefined) => {
        const was = k; k = Math.max(1, Math.min(MOST_ZOOM, next));
        if (Math.abs(k - was) < 1e-6) return;
        const box = el.getBoundingClientRect(); if (was === 1) whole = box.height;
        const px = at ? at.clientX - box.left : el.clientWidth / 2; const py = at ? at.clientY - box.top : el.clientHeight / 2;
        const fx = (el.scrollLeft + px) / (el.scrollWidth || 1); const fy = (el.scrollTop + py) / (el.scrollHeight || 1);
        sheet.style.width = k === 1 ? '' : `${k * 100}%`;
        // The frame takes the height the window has left for it, never less than the whole sheet had.
        el.style.height = k === 1 ? '' : `${Math.round(Math.max(whole, Math.min(whole * k, globalThis.innerHeight - box.top - 120)))}px`;
        el.toggleAttribute('data-zoomed', k > 1); el.setAttribute('data-drawing-zoom', String(Math.round(k * 100) / 100));
        el.scrollLeft = fx * el.scrollWidth - px; el.scrollTop = fy * el.scrollHeight - py;
      };
      el.addEventListener('wheel', (ev) => {
        // Out from the whole sheet is the page's own scroll.
        if (k === 1 && ev.deltaY > 0) return;
        ev.preventDefault(); to(k * Math.exp(-ev.deltaY / 400), ev);
      }, { passive: false });
      let from = /** @type {number[]|null} */ (null);
      sheet.querySelectorAll('img').forEach((img) => { img.draggable = false; });
      el.addEventListener('pointerdown', (ev) => { from = k > 1 && ev.button === 0 && ev.pointerType === 'mouse' && !picking() ? [ev.clientX + el.scrollLeft, ev.clientY + el.scrollTop] : null; });
      el.addEventListener('pointermove', (ev) => { if (from && ev.buttons) { el.scrollLeft = from[0] - ev.clientX; el.scrollTop = from[1] - ev.clientY; } });
      for (const name of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(name, () => { from = null; });
      const pan = (/** @type {number} */ x, /** @type {number} */ y) => () => el.scrollBy(x * el.clientWidth / 3, y * el.clientHeight / 3);
      return { el, adapter: { panLeft: pan(-1, 0), panRight: pan(1, 0), panUp: pan(0, -1), panDown: pan(0, 1), zoomIn: () => to(k * STEP), zoomOut: () => to(k / STEP), fit: () => to(1) } };
    }

    /** A sheet's name in the list: its drawing's, with how much more lies on it. */
    const sheetTitleOf = (d) => titleOf(d) + (d.also ? ` + ${d.also.length}` : '');
    /**
     * The settings and the preview of drawing `state.index` of a model. `onPick(index)` is called when the form chooses another
     * drawing (a new one, or the one before a removed one).
     * `ctx` (the shell's store and shell) lets the form hand its drawings to the model's change set in Bearbeta.
     * @param {string} id the model dataset @param {{index: number}} state
     * @param {{onPick?: (index: number) => void, log?: Function, ctx?: {store: {set: Function}, shell: {activate: Function}}}} [options]
     * @returns {{side: HTMLElement, preview: HTMLElement, blob: (format: string) => Promise<Blob>, dispose: () => void}}
     */
    function create(id, state, options = {}) {
      const side = h('div', { class: 'dm-stack', 'data-drawing-form': '' });
      const img = /** @type {HTMLImageElement} */ (h('img', { class: 'dm-sheet-preview', alt: t('drawing.form.preview'), 'data-drawing-preview': '' }));
      const about = h('p', { class: 'dm-help dm-small', 'aria-live': 'polite', 'data-drawing-about': '' });
      /** The sheet list (G8), shown under the settings when *Arklista* is pressed. */
      const listEl = h('div', { class: 'dm-stack-sm', 'data-drawing-list': '' });
      let styled = []; let gridded = false; let turned = 0; let inFile = /** @type {any[]} */ ([]); let known = []; let told = '';
      /** Go to a drawing of the definition after it is added or replaced. */
      const goTo = (index) => { state.index = index; if (options.onPick) options.onPick(index); render(); later(true); };
      const parts = partsMod.create(img, {
        id,
        all: () => def.drawings, built: () => built, storeys: () => storeys, styled: () => styled, turned: () => turned, planShown: () => showPlan(), showing: () => onPlan, again: () => draw(false), inModel: () => known, signsInModel: (d) => { const got = d.ifc && inFile.find((x) => x.guid === d.ifc); return got ? got.lacking(d.signs || []) : []; }, revisions: () => revisions,
        changed: () => later(true), render: () => render(), say: (text) => { about.textContent = text || told; },
        replace: (d) => { def.drawings[state.index] = d; goTo(state.index); }, add: (d) => { def.drawings.splice(state.index + 1, 0, d); goTo(state.index + 1); },
        titleOf,
        join: (x) => { const at = def.drawings.indexOf(x); const d = def.drawings[state.index]; def.drawings.splice(at, 1); if (at < state.index) state.index--; const more = drawings.onSheet(x); for (const k of ['also', 'slot', ...drawings.OF_SHEET]) delete x[k]; d.also = (d.also || []).concat(more); goTo(state.index); },
        part: (x) => { const d = def.drawings[state.index]; const all = drawings.onSheet(d); if (all.indexOf(x) < (d.slot || 0)) d.slot--; d.also = d.also.filter((y) => y !== x); if (!d.also.length) { delete d.also; delete d.slot; } def.drawings.splice(state.index + 1, 0, x); goTo(state.index); },
        edit: (x) => { def.drawings[state.index] = drawings.lead(def.drawings[state.index], x); goTo(state.index); },
        fetchMap: async (scale) => D.ensure(['kontrollera'], async () => D.require('viz/overview-map').make(await datasets.get(id), scale)),
        number: (...a) => number(...a), text: (...a) => text(...a), select: (...a) => choose(...a),
        fetchFromModel: () => fetchAll(), carried: () => carried,
        removeFromModel: options.ctx ? (x) => {
          D.require('data/open-in').open(options.ctx, id, { openModelAi: { datasetId: id, mode: 'change', steps: [{ tool: 'remove_drawing', args: { id: x.guid, confirm: true } }] } });
        } : null,
      });
      /** Stops the drawing under way: a new one, the button, or the form closed. @type {AbortController|null} */
      let work = null;
      const cancel = basic.button({ label: t('common.cancel'), icon: 'x', size: 'sm', title: t('drawing.form.cancel.tip'), 'data-drawing-cancel': '', onClick: () => { if (work) work.abort(); } });
      cancel.hidden = true;
      const zoom = zoomFrame(parts.preview, () => parts.picking());
      /** A model's steps that wait for approval are not in the drawing, nor is a model of only such steps anything to draw (P-2372). */
      const waitEl = h('p', { class: 'dm-help dm-small', role: 'status', hidden: '', 'data-drawing-waiting': '' });
      async function sayWaiting() {
        const found = await D.ensure(['bearbeta'], () => D.require('data/model-drafts').open(id));
        const n = [found.current, ...found.waiting].reduce((k, d) => k + (d ? d.ops.length : 0), 0);
        if (gone) return;
        waitEl.hidden = !n; waitEl.textContent = n ? t('drawing.form.waiting', { n }) : '';
      }
      /** The preview's sheet, with marks over it. @param {string} [marks] */
      const picture = (marks = '') => { if (!built || onPlan || gone) return; const next = URL.createObjectURL(new Blob([marks ? built.pages[0].replace(/<\/svg>\s*$/, marks + '</svg>') : built.pages[0]], { type: 'image/svg+xml' })); if (url) URL.revokeObjectURL(url); url = next; img.src = url; };
      const clashes = clashesMod.create({ picture });
      const preview = h('div', { class: 'dm-stack-sm' }, zoom.el, h('div', { class: 'dm-row-wrap' }, about, cancel), clashes.el, waitEl);
      const sets = setsMod.create({ id, all: () => def.drawings, definition: () => drawings.normalise(def, storeys), titleOf, changed: () => later(true), render: () => { if (!gone) render(); }, say: (text) => { about.textContent = text || told; } });
      const linked = linkedMod.create({ id, all: () => def.drawings, changed: () => later(true), render: () => { if (!gone && def) render(); } });
      const looks = lookMod.create({ id, all: () => def.drawings, changed: () => later(true), render: () => { if (!gone && def) render(); }, choose: (...a) => choose(...a), number: (...a) => number(...a), built: () => built });
      const tags = tagsMod.create({ id, changed: () => later(true), render: () => { if (!gone && def) render(); }, say: (text) => { about.textContent = text || told; }, built: () => built, pick: (words, test, done) => parts.pick(words, false, done, undefined, false, 0, test) });
      const profiles = profilesMod.create({ id, say: (words) => { about.textContent = words; }, render: () => { if (!gone && def) render(); }, choose: (...a) => choose(...a), number: (...a) => number(...a), changed: () => later(true), add: (list) => { def.drawings.splice(state.index + 1, 0, ...list); goTo(state.index + 1); } });
      const services = servicesMod.create({ id, changed: () => later(true), render: () => { if (!gone && def) render(); }, choose: (...a) => choose(...a), add: (list) => { def.drawings.splice(state.index + 1, 0, ...list); goTo(state.index + 1); } });
      const block = blockMod.create({ id, definition: () => def, changed: () => later(true), render: () => { if (!gone && def) render(); }, text: (...a) => text(...a), say: (words) => { about.textContent = words || told; } });
      let revisions = []; let schema = ''; let lined = false;
      const lists = listsMod.create({ changed: () => later(true), render: () => render(), text: (...a) => text(...a), select: (...a) => choose(...a), revisions: () => revisions,
        writable: (d) => drawings.revisionStep(docs, revisions, d, schema), write: options.ctx ? (d) => writeRevisions(d) : undefined });
      let listing = false;
      let def = null; let storeys = []; let docs = []; let phases = []; let saved = []; let works = /** @type {any[]} */ ([]); let url = ''; let timer = 0; let turn = 0; let gone = false; let onPlan = false; let built = null; let writing = false;
      const sheets = () => D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));

      /** What a field is for is its tip, not a line under it (V5). @param {any} attrs */
      const tipped = ({ help, ...attrs }) => (help ? Object.assign(attrs, { title: help }) : attrs);
      const number = (label, value, set, attrs = {}) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ type: 'number', step: '0.1', label }, tipped(attrs))));
        el.value = typeof value === 'number' ? String(value) : '';
        el.addEventListener('change', () => { const v = String(el.value).trim().replace(',', '.'); set(v === '' ? undefined : Number(v)); later(true); });
        return el;
      };
      const text = (label, value, set, attrs = {}) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ label }, tipped(attrs))));
        el.value = value || '';
        el.addEventListener('change', () => { set(String(el.value).trim() || undefined); later(true); });
        return el;
      };
      const choose = (label, opts, value, set, attrs = {}) => basic.select(label, opts, value, (v) => { set(v); later(true); }, tipped(attrs));
      /** Whether Fler alternativ stands open, kept when the form is drawn again. */
      let more = false;

      /** Faser (B3): a box per phase of the model; the drawing shows only the elements of those ticked. @param {any} d */
      function phasesField(d) {
        const chosen = new Set(d.phases || []);
        return h('fieldset', { class: 'dm-stack-xs', 'data-drawing-phases': '' },
          h('legend', { class: 'dm-small', text: t('drawing.form.phases') }),
          phases.map((p) => h('label', { class: 'dm-check' },
            h('input', { type: 'checkbox', checked: chosen.has(p.name) ? true : null, 'data-drawing-phase-name': p.name,
              onchange: (ev) => { if (ev.target.checked) chosen.add(p.name); else chosen.delete(p.name); d.phases = chosen.size ? phases.map((x) => x.name).filter((n) => chosen.has(n)) : undefined; later(true); } }),
            h('span', { text: [p.identification, p.name, p.type ? `(${t('model.phase.type.' + p.type)})` : ''].filter(Boolean).join(' ') }))),
          h('p', { class: 'dm-help dm-xs', text: t('drawing.form.phases.help') }));
      }
      /** Which schedule the sheet has: the app's, those saved from the model, and the one on the sheet when it is none of them. @param {any} d */
      function scheduleField(d) {
        const key = (x) => JSON.stringify(schedule.normalise(x));
        const known = Object.keys(schedule.TEMPLATES).map((k) => ({ value: 'template:' + k, def: schedule.template(k) }))
          .concat(saved.map((x) => ({ value: 'saved:' + x.id, def: Object.assign({}, x.source.settings, { name: x.name }) })));
        const plans = works.concat(d.tasks && !works.some((x) => x.id === d.tasks.id) ? [d.tasks] : []);
        const diagrams = drawings.DIAGRAM.form.map((v) => ({ value: 'diagram:' + v, label: t('drawing.diagram.' + v) }));
        const now = d.profile ? { value: 'profile' } : d.diagram ? { value: 'diagram:' + d.diagram.form } : d.tasks ? { value: 'tasks:' + d.tasks.id } : known.find((x) => key(x.def) === key(d.schedule));
        const opts = known.map((x) => ({ value: x.value, label: x.def.name })).concat(plans.map((x) => ({ value: 'tasks:' + x.id, label: `${t('schedule4d.title')}: ${x.name || t('schedule4d.unnamed')}` }))).concat(diagrams).concat(d.profile ? [{ value: 'profile', label: t('longprofile.title') }] : []).concat(now ? [] : [{ value: 'kept', label: t('drawing.form.schedule.kept', { name: d.schedule.name || t('drawing.schedule') }) }]);
        return choose(t('drawing.form.schedule'), opts, now ? now.value : 'kept', (v) => {
          if (v === 'profile') return; delete d.profile; if (v.startsWith('diagram:')) { d.diagram = Object.assign({ show: 'all' }, d.diagram, { form: v.slice(8) }); delete d.tasks; delete d.schedule; render(); return; } delete d.diagram;
          const plan = plans.find((y) => 'tasks:' + y.id === v); if (plan) { d.tasks = { id: plan.id, name: plan.name }; delete d.schedule; render(); return; }
          const x = known.find((y) => y.value === v); if (x) { delete d.tasks; delete d.paper; d.schedule = schedule.normalise(x.def); render(); } }, { help: t('drawing.form.schedule.help'), 'data-drawing-schedule': '' });
      }
      function render() {
        const d = def.drawings[state.index] || def.drawings[0];
        if (!d) { replace(side); return; }
        const pick = basic.select(t('drawing.form.drawing'), def.drawings.map((x, i) => ({ value: String(i), label: sheetTitleOf(x) })), String(state.index),
          (v) => { state.index = Number(v); if (options.onPick) options.onPick(state.index); render(); later(false); }, { 'data-drawing-pick': '' });
        // In front what is chosen for most sheets; the rest, with the kind and the storey that the drawing's name says, under Fler alternativ (V5).
        const front = /** @type {any[]} */ ([]); const fields = [parts.kind(d)]; const drawn = d.kind !== 'schedule';
        if (d.name) fields.push(text(t('drawing.form.name'), d.name, (v) => { d.name = v; render(); }, { help: t('drawing.form.name.help'), 'data-drawing-name': '' }));
        if (d.kind === 'plan' || d.kind === 'ceiling') {
          fields.push(choose(t('drawing.form.storey'), storeys.map((s) => ({ value: s, label: s })).concat(!d.storey || storeys.includes(d.storey) ? [] : [{ value: d.storey, label: d.storey }]), d.storey, (v) => { d.storey = v; }, { 'data-drawing-storey': '' }),
            number(t('drawing.form.cut'), d.cut, (v) => { d.cut = v; }, { help: t('drawing.form.cut.help'), 'data-drawing-cut': '' }),
            number(t('drawing.form.depth'), d.depth, (v) => { d.depth = v; }, { help: t(d.kind === 'plan' ? 'drawing.form.depth.plan' : 'drawing.form.depth.ceiling'), 'data-drawing-depth': '' }),
            ...(d.kind === 'plan' ? [text(t('drawing.form.labels'), d.labels, (v) => { d.labels = v; }, { help: t('drawing.form.labels.help'), placeholder: 'Tag', 'data-drawing-labels': '' })] : []),
            ...parts.plan(d)); front.push(...parts.planFront(d));
        } else if (d.kind === 'section') {
          // A room's wall (P-911) has its words and its place; it has no letter, and its line is the wall's.
          fields.push(...(d.across ? [] : d.interior ? [text(t('drawing.form.name'), d.interior.name, (v) => { if (v) d.interior.name = v; render(); }, { 'data-drawing-interior': '' })] : [text(t('drawing.form.letter'), d.id, (v) => { d.id = v || 'A'; }, { 'data-drawing-letter': '' }), ...parts.cut(d)]),
            number(t('drawing.form.depth'), d.depth, (v) => { d.depth = v; }, { help: t('drawing.form.depth.section'), 'data-drawing-depth': '' }));
        } else if (d.kind === 'schedule') {
          front.push(scheduleField(d));
          if (d.diagram) fields.push(...services.diagram(d)); if (d.profile) fields.push(...profiles.fields(d));
          if (d.tasks || d.diagram || d.profile) front.push(choose(t('ganttsheet.paper'), drawings.PAPERS.map((v) => ({ value: v, label: v })), d.paper || 'A3', (v) => { d.paper = v; }, { title: t('ganttsheet.paper.tip'), 'data-drawing-tasks-paper': '' }));
        }
        else {
          front.push(choose(t('drawing.form.side'), drawings.SIDES.map((s) => ({ value: s, label: SIDE_NAMES[s] })), d.side, (v) => { d.side = v; }, { 'data-drawing-side': '' })); fields.push(...parts.along(d));
        }
        if (drawn) front.push(...parts.sheetFront(d));
        if (d.kind === 'section' || d.kind === 'elevation') fields.push(choose(t('drawing.form.hidden'), ['none', 'dashed'].map((v) => ({ value: v, label: t('drawing.form.hidden.' + v) })), d.hidden || 'none', (v) => { d.hidden = v === 'dashed' ? v : undefined; },
          { help: t(d.kind === 'section' ? 'drawing.form.hidden.section' : 'drawing.form.hidden.help'), 'data-drawing-hidden': '' }));
        if (drawn) fields.push(choose(t('drawing.form.phase'), drawings.PHASES.map((p) => ({ value: p, label: t('drawing.form.phase.' + (p || 'all')) })), d.phase || '', (v) => { d.phase = v || undefined; },
          { help: t('drawing.form.phase.help'), 'data-drawing-phase': '' }));
        if (drawn) fields.push(...parts.sheetMore(d));
        if (drawn && phases.length) fields.push(phasesField(d));
        if (drawn && gridded) {
          const el = /** @type {any} */ (h('dm-switch', { label: t('drawing.form.grid'), title: t('drawing.form.grid.help'), 'data-drawing-grid': '' }));
          el.checked = d.grid !== false; el.addEventListener('change', () => { d.grid = el.checked ? undefined : false; later(true); }); fields.push(el);
        }
        if (docs.length) {
          fields.push(choose(t('drawing.form.document'), [{ value: '', label: t('drawing.form.document.none') }].concat(docs.map((x) => ({ value: x.identification, label: [x.identification, x.name].filter(Boolean).join(' ') }))),
            d.document || '', (v) => { d.document = v || undefined; }, { 'data-drawing-document': '' }));
        }
        const code = /** @type {any} */ (h('dm-switch', { label: t('drawing.form.qr'), title: t('drawing.form.qr.tip'), 'data-drawing-qr': '' }));
        code.checked = !!d.qr; code.addEventListener('change', () => { d.qr = code.checked ? true : undefined; later(true); });
        const rule = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', mono: true, label: t('drawing.form.rule'), help: t('drawing.form.rule.help'), 'data-drawing-rule': '' }));
        rule.value = d.include ? JSON.stringify(d.include) : '';
        rule.addEventListener('change', () => {
          const v = String(rule.value).trim();
          try { d.include = v ? JSON.parse(v) : undefined; later(true); } catch (err) { about.textContent = t('drawing.form.rule.bad', { message: String((err && err.message) || err) }); }
        });
        const add = basic.button({ label: t('drawing.form.add'), icon: 'plus', size: 'sm', title: t('drawing.form.add.hint'), 'data-drawing-add': '',
          onClick: () => { const copy = JSON.parse(JSON.stringify(d)); for (const x of drawings.onSheet(copy)) { delete x.ifc; delete copy.sets; delete x.name; } def.drawings.splice(state.index + 1, 0, copy); state.index++; more = true; if (options.onPick) options.onPick(state.index); render(); later(true); } });
        const addSchedule = basic.button({ label: t('drawing.form.schedule.add'), icon: 'table', size: 'sm', title: t('drawing.form.schedule.add.hint'), 'data-drawing-add-schedule': '',
          onClick: () => { def.drawings.splice(state.index + 1, 0, { kind: 'schedule', schedule: schedule.template('doors') }); state.index++; if (options.onPick) options.onPick(state.index); render(); later(true); } });
        const addRoom = roomsMod.button({ rooms: async () => (await sheets()).interiorsOf(await datasets.get(id)), say: (words) => { about.textContent = words; },
          add: (list) => { def.drawings.splice(state.index + 1, 0, ...list); goTo(state.index + 1); } });
        const addAcross = lined ? acrossMod.button({ id, say: (words) => { about.textContent = words; }, add: (list) => { def.drawings.splice(state.index + 1, 0, ...list); goTo(state.index + 1); },
          sheet: async (x, signal) => { const got = await (await sheets()).sheetsOf(await datasets.get(id), { drawings: [x] }, 0, { signal }); return (await D.require('viz/sheet-numbers').build(got))[0].pages[0]; } }) : null;
        const remove = basic.button({ label: t('drawing.form.remove'), icon: 'trash-2', size: 'sm', title: t('drawing.form.remove.hint'), disabled: def.drawings.length < 2 && !(d.also || []).some(drawings.isDrawing), 'data-drawing-remove': '',
          onClick: () => {
            // The others on the sheet stay there, the next of them in its place.
            const next = (d.also || []).find(drawings.isDrawing);
            if (next) { def.drawings[state.index] = drawings.lead(d, next, false); goTo(state.index); return; }
            if (def.drawings.length < 2) return; def.drawings.splice(state.index, 1); state.index = Math.max(0, state.index - 1); if (options.onPick) options.onPick(state.index); render(); later(true); } });
        const write = options.ctx ? basic.button({ label: t('drawing.form.write'), icon: 'save', size: 'sm', loading: writing, title: t('drawing.form.write.hint'), 'data-drawing-write': '', onClick: () => writeAll() }) : null;
        const list = basic.button({ label: t('drawing.list.title'), icon: 'list', size: 'sm', loading: listing, title: t('drawing.list.hint'), 'data-drawing-list-show': '', onClick: () => showList() });
        replace(side, pick, h('div', { class: 'dm-form-grid' }, ...front),
          h('details', { class: 'dm-more', open: more ? true : null, 'data-drawing-more': '', ontoggle: (/** @type {any} */ ev) => { more = ev.target.open; } }, h('summary', { text: t('common.more') }),
            h('div', { class: 'dm-stack-sm' }, h('div', { class: 'dm-form-grid' }, ...fields), code, drawn ? rule : null, h('p', { class: 'dm-help dm-xs', text: t('drawing.form.about') }))),
          ...parts.sections(d), ...tags.sections(d), ...services.sections(d), ...looks.sections(d), ...linked.sections(d), ...lists.sections(d), ...block.sections(d), ...sets.sections(d),
          h('div', { class: 'dm-row-wrap' }, add, addSchedule, addRoom, addAcross, lined ? profiles.button() : null, lined ? runs.button({ id, storey: () => storeys[0] || '', say: (words) => { about.textContent = words; }, add: (list) => { def.drawings.splice(state.index + 1, 0, ...list); goTo(state.index + 1); } }) : null, remove, write, list),
          listEl);
      }

      async function draw(keep) {
        const mine = ++turn;
        if (work) work.abort();
        const own = work = new AbortController(); cancel.hidden = false;
        if (!parts.picking()) about.textContent = t('drawing.form.busy');
        try {
          // The definition checked before it is drawn and kept: a wrong path or rule says so here and keeps the last good one.
          const clean = drawings.normalise(def, storeys);
          if (keep) await drawings.write(id, clean);
          const mod = await sheets();
          const ds = await datasets.get(id);
          const got = await mod.sheetsOf(ds, clean, state.index, { signal: own.signal });
          if (gone || mine !== turn) return;
          if (!got.sheets.length) { built = null; void clashes.show(null, ''); img.removeAttribute('src'); about.textContent = t('drawing.form.nosheet'); return; }
          const made = await D.require('viz/sheet-numbers').build(got); if (gone || mine !== turn) return;
          built = Object.assign({}, made[0], { pages: made.flatMap((p) => p.pages), snaps: got.sheets[0].snaps }); onPlan = false;
          picture(); clashes.show(built, titleOf(def.drawings[state.index])).catch((err) => D.log('sheet-clashes', err));
          const first = got.sheets[0]; const [n, of] = first.sheet;
          told = first.cells
            ? [t('drawing.also.sheet', { paper: built.paper || 'A3', scales: first.scales.map((s) => `1:${i18n.formatNumber(s)}`).join(', '), n, of }), first.facts.fits === false ? t('drawing.also.toobig') : null].filter(Boolean).join(' ')
            : first.site.scale !== false
            ? [t('drawing.form.sheet', { paper: built.paper || 'A3', scale: i18n.formatNumber(built.scale), n, of }), first.facts.fits === false ? t('drawing.form.toobig') : null].filter(Boolean).join(' ')
            : t((first.facts.diagram || first.facts.profile ? 'drawing.form.sheet.diagram' : 'drawing.form.sheet.schedule') + (got.sheets.length > 1 ? '.more' : ''), { paper: built.paper || 'A3', n, of, pages: got.sheets.length, rows: i18n.formatNumber(first.facts.rows || 0) });
          const reserve = (first.cells || [first]).map((o) => o.facts && o.facts.reserve).filter(Boolean)[0]; if (reserve) told += ' ' + reserve;
          if (!parts.picking()) about.textContent = told;
          if (listed) await putList();
          if (got.styled.join() !== styled.join() || got.gridded !== gridded || got.turn !== turned || JSON.stringify(got.signsInModel) !== JSON.stringify(inFile)) { inFile = got.signsInModel; styled = got.styled; gridded = got.gridded; turned = got.turn; render(); }
        } catch (err) {
          if (err && err.name === 'AbortError') { if (!gone && mine === turn) about.textContent = err.message; return; }
          if (options.log) options.log(String((err && err.message) || err), 'error');
          if (!gone && mine === turn) about.textContent = String((err && err.message) || err);
        } finally {
          if (work === own) { work = null; cancel.hidden = true; }
          if (!gone && mine === turn) sayWaiting().catch((err) => D.log('drawing', 'the waiting steps were not read', err));
        }
      }
      /** A plan in the preview for a section's line to be drawn on: the definition's first whole one, else one made for it. @returns {Promise<boolean>} */
      async function showPlan() {
        const mine = ++turn; if (work) work.abort(); clearTimeout(timer); about.textContent = t('drawing.form.busy');
        try {
          const clean = drawings.normalise(def, storeys); await drawings.write(id, clean);
          const plan = drawings.flat(clean.drawings).find((x) => x.kind === 'plan' && !x.crop); if (!plan && !storeys.length) { about.textContent = t('drawing.form.nosheet'); return false; }
          const list = [Object.assign({ kind: 'plan', storey: storeys[0] }, plan ? { storey: plan.storey } : {}), ...clean.drawings.filter((x) => x.kind === 'section')];
          const got = await (await sheets()).sheetsOf(await datasets.get(id), { drawings: list }, 0);
          if (gone || mine !== turn) return false;
          if (!got.sheets.length) { about.textContent = t('drawing.form.nosheet'); return false; }
          const made = await D.require('viz/plan-sheet').buildAsync(got.sheets[0]); if (gone || mine !== turn) return false;
          built = Object.assign({}, made, { snaps: got.sheets[0].snaps }); onPlan = true; void clashes.show(null, '');
          const next = URL.createObjectURL(new Blob([built.pages[0]], { type: 'image/svg+xml' })); if (url) URL.revokeObjectURL(url); url = next; img.src = url;
          return true;
        } catch (err) { if (!gone && mine === turn) about.textContent = String((err && err.message) || err); return false; }
      }
      /** Whether a change is waiting to be kept. */ let waits = false;
      function later(keep) { waits = waits || keep; clearTimeout(timer); timer = setTimeout(() => { const now = waits; waits = false; draw(now); }, WAIT); }

      /**
       * Every drawing of the definition as steps to the model's change set in Bearbeta (B-147), as the card Native IFC hands its
       * steps over; the GlobalIds of the drawings the model has are kept in the definition.
       */
      async function writeAll() {
        if (writing || !def) return;
        if (/^IFC2X/i.test(schema)) { about.textContent = t('drawing.form.write.schema'); return; }
        writing = true; render();
        try {
          const clean = drawings.normalise(def, storeys);
          const mod = await sheets();
          const got = await mod.ifcStepsOf(await datasets.get(id), clean, { nameOf: titleOf });
          if (gone) return;
          const own = drawings.flat(def.drawings); drawings.flat(got.drawings).forEach((d, i) => { if (d.ifc && own[i]) own[i].ifc = d.ifc; });
          await drawings.write(id, def);
          const kept = got.kept.length ? t('drawing.form.write.kept', { names: got.kept.join(', ') }) : '';
          if (!got.steps.some((s) => /_drawing$|^set_document$/.test(s.tool))) { about.textContent = kept || t('drawing.form.write.none'); return; }
          if (kept) overlays.toast.show(kept, { kind: 'info' });
          for (const x of got.axesLeft) overlays.toast.show(t('drawing.form.write.axes.' + x.why, { name: x.name, n: x.n }), { kind: 'info' });
          for (const x of got.symbolsLeft) overlays.toast.show(t('drawing.form.write.symbols', x), { kind: 'info' });
          for (const x of got.signsGone) overlays.toast.show(t('drawing.form.write.signs.gone', { name: x.name, n: x.n }), { kind: 'warn', timeout: 15000 });
          D.require('data/open-in').open(options.ctx, id, { openModelAi: { datasetId: id, mode: 'change', steps: got.steps } });
        } catch (err) {
          if (options.log) options.log(String((err && err.message) || err), 'error');
          if (!gone) about.textContent = String((err && err.message) || err);
        } finally { writing = false; if (!gone) render(); }
      }
      /** The sheet's table of revisions as a step to the model's change set (P-877), read from the model as it is now. @param {any} d */
      async function writeRevisions(d) {
        try {
          await drawings.write(id, def);
          docs = await drawings.documentsOf(id); revisions = await drawings.revisionsOf(id);
          if (gone) return;
          const got = drawings.revisionStep(docs, revisions, d, schema);
          if (!got.step) { render(); return; }
          D.require('data/open-in').open(options.ctx, id, { openModelAi: { datasetId: id, mode: 'change', steps: [got.step] } });
        } catch (err) {
          if (options.log) options.log(String((err && err.message) || err), 'error');
          if (!gone) about.textContent = String((err && err.message) || err);
        }
      }
      /** The model's drawings the definition lacks, added to it last (data/model-views); what could not be carried over is said. */
      let fetching = false; const carried = { lines: /** @type {string[]} */ ([]), left: new Set() };
      async function fetchAll() {
        if (fetching || !def) return;
        fetching = true;
        try {
          const mod = await sheets(); const got = await mod.fromModel(await datasets.get(id), def.drawings);
          if (gone) return;
          const words = (list) => list.map((x) => t('drawing.from.' + x)).join(', ');
          carried.lines = got.left.map((x) => t('drawing.form.model.left', { name: x.name, why: words([x.why]) })).concat(got.partly.map((x) => t('drawing.form.model.partly', { name: x.name, what: words(x.lost) })));
          carried.left = new Set(got.left.map((x) => x.guid));
          if (got.drawings.length) {
            const first = def.drawings.length; def.drawings.push(...got.drawings);
            await drawings.write(id, def); if (gone) return;
            goTo(first);
          } else render();
          overlays.toast.show(t('drawing.form.model.fetched', { n: got.drawings.length }), { kind: got.drawings.length ? 'ok' : 'info' });
        } catch (err) {
          if (options.log) options.log(String((err && err.message) || err), 'error');
          if (!gone) about.textContent = String((err && err.message) || err);
        } finally { fetching = false; }
      }
      /**
       * The sheet list (arklista, G8): every sheet of the definition with its number, drawing, scale, paper and document
       * (viz/model-sheets' listOf), shown under the settings, and *Skapa datamängd* to keep it as a table.
       */
      let listed = false;
      const listNow = async () => (await sheets()).listOf(await datasets.get(id), drawings.normalise(def, storeys), { nameOf: titleOf });
      async function showList() {
        if (listing || !def) return;
        listing = true; render();
        try { await putList(); listed = true; } finally { listing = false; if (!gone) { render(); listEl.scrollIntoView({ block: 'nearest' }); } }
      }
      /** The list as the drawings are now: shown, and written anew when they have changed. */
      async function putList() {
        try {
          const got = await listNow();
          if (gone) return;
          const table = /** @type {any} */ (h('dm-table'));
          const save = basic.button({ label: t('text.create.dataset'), title: t('tip.dataset'), icon: 'table', size: 'sm', disabled: !got.rows.length, 'data-drawing-list-save': '', onClick: () => saveList() });
          replace(listEl, h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help dm-grow', text: t('drawing.list.count', { n: got.rows.length }) }), save),
            h('div', { class: 'dm-table-wrap' }, table));
          requestAnimationFrame(() => {
            if (!table.isConnected) return;
            table.setData({ columns: got.columns.map((c) => ({ key: c.name, label: c.label, type: c.type })), rowCount: got.rows.length, rowProvider: async (start, count) => got.rows.slice(start, start + count) });
          });
        } catch (err) {
          if (options.log) options.log(String((err && err.message) || err), 'error');
          if (!gone) replace(listEl, h('p', { class: 'dm-help', text: String((err && err.message) || err) }));
        }
      }
      /** The sheet list kept as a table dataset, with the sheets as they are when it is made. */
      async function saveList() {
        const meta0 = await datasets.get(id);
        const name = await overlays.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: t('drawing.list.dataset', { name: (meta0 && meta0.name) || '' }) });
        if (!name) return;
        try {
          const got = await listNow();
          const meta = await datasets.create({ name, columns: got.columns, rows: got.rows, description: t('drawing.list.hint'), source: { kind: 'derived', beside: true, read: [id] } });
          const msg = t('text.dataset.created', { name: meta.name, rows: i18n.formatNumber(meta.rowCount) });
          if (options.log) options.log(msg, 'ok');
          overlays.toast.show(msg, { kind: 'ok', action: options.ctx ? { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open(options.ctx, meta.id); } } : undefined });
        } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }
      /** The GlobalIds of the drawings the model has by their names, remembered in the definition (after the change set's approval). */
      async function remember() {
        known = await drawings.inModel(id);
        if (known.length && !gone) render();
        let found = false; const all = drawings.flat(def.drawings);
        for (const d of all) {
          if (d.ifc && known.some((x) => x.guid === d.ifc)) continue;
          const hit = known.find((x) => x.name.toLowerCase() === titleOf(d).toLowerCase() && !all.some((o) => o.ifc === x.guid));
          if (hit) { d.ifc = hit.guid; found = true; }
        }
        if (found && !gone) await drawings.write(id, def);
      }

      const ready = (async () => {
        try {
          def = await drawings.read(id);
          const meta = await datasets.get(id);
          schema = String((meta && meta.model && meta.model.schema) || ''); lined = ((meta && meta.model && meta.model.types) || []).some((x) => x && /^IfcAlignment$/i.test(String(x.name)) && x.count > 0);
          storeys = await drawings.storeysIn(id);
          saved = (await datasets.list()).filter((x) => x.source && x.source.tool === schedule.TOOL && x.source.from === id);
          docs = await drawings.documentsOf(id); revisions = await drawings.revisionsOf(id); works = await drawings.workSchedulesOf(id);
          phases = (await drawings.phasesOf(id)).filter((p, i, all) => all.findIndex((x) => x.name === p.name) === i);
          if (gone) return;
          if (!(state.index >= 0 && state.index < def.drawings.length)) state.index = 0;
          render();
          draw(false);
          await sets.load();
          await block.load();
          await remember();
        } catch (err) { about.textContent = String((err && err.message) || err); }
      })();

      // A command changes the same definition: what waits here is kept first, and the changed one is shown.
      const letGo = drawings.hold(id, { ready, flush: async () => { if (!waits || gone) return; waits = false; clearTimeout(timer); await drawings.write(id, def); }, take: (next) => { if (gone) return; def = next; state.index = Math.min(state.index, def.drawings.length - 1); if (options.onPick) options.onPick(state.index); render(); later(false); } });

      /** The sheet shown, as SVG or PDF; asked for at once, the definition is read first. */
      async function blob(format) {
        await ready;
        if (!built) await draw(false);
        if (!built) throw new Error(t('drawing.form.nosheet'));
        const mod = await sheets();
        if (format === 'pdf') return D.require('viz/plan-sheet').toPdf(built, { title: titleOf(def.drawings[state.index]) });
        return new Blob([mod.svgOfBuilt([built])], { type: 'image/svg+xml' });
      }
      return { side, preview, blob, adapter: zoom.adapter, dispose: () => { gone = true; letGo(); if (work) work.abort(); parts.stop(); clearTimeout(timer); if (url) URL.revokeObjectURL(url); url = ''; } };
    }
    return { create, titleOf };
  });
})();
