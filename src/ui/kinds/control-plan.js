// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The control plan in the interface (data/control-plan; PBL 10 kap. 6 §, Boverket's proposal B1, UL-66, KPL-1). *Kontrollpunkt* in the
 * 3D view of an IFC model (Bearbeta) asks for what is checked, the property requirements of PBL 8 kap. 4 § (1–11), the requirement, the
 * basis, the method, who checks in which role, the stage and date and the documentation, and keeps the point with the marked elements
 * and the view (camera, section, snapshot). The card *Kontrollplan* in Kontrollera holds the rest:
 * - *Projekt och organisation*: the property, the case number, the action, the date of the application (which decides the wording of
 *   10 kap. 6 § that applies), start and end, and the people with their roles, initials, company, certificate and what they designed;
 * - *Kontroller av planen*: what the plan lacks (data/control-plan `check`);
 * - the rows with their status, which the person sets: control points, deviations, notices to the committee and site visits; each gets
 *   *Verifikat* (result, measured value, method, note, who, when, attachments), a control point *Avvikelse*, and *Visa i modellen* opens
 *   the model in Bearbeta with the elements marked from its camera;
 * - *Anmälan till nämnden* and *Arbetsplatsbesök* add those rows;
 * - *Ladda ned BCF* and *Skicka till CDE* (with *Hämta status*), both through the review before sharing.
 * Outside Sweden the card keeps the points and their verifikat, and leaves out what only Swedish law asks: the project's facts and the
 * risk assessment, the property requirements, the notices and visits, the waste plan and the municipal forms (P-1642).
 * Nothing is sent without the person's press, and the requests go through the consent for the server.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/control-plan', ['ui/base', 'data/datasets', 'data/control-plan', 'data/bcf-xml', 'platform/tier', 'api/bfs', 'data/control-due', 'ui/sign-in', 'ui/consent-way', 'data/waste-codes'], (base, datasets, plan, bcfXml, tier, bfs, controlDue, signIn, consentWay, wasteCodes) => {
    const { h, t, i18n, replace } = base;
    /** Whether Swedish law applies in the workspace. */
    const inSweden = () => D.require('data/country').is('SE');
    const message = (err) => String((err && err.message) || err);
    const BADGE = { open: 'warn', deviation: 'error', done: 'ok', fixed: 'ok', void: null };
    const LEVEL = { error: 'error', warn: 'warn', info: 'accent' };
    /**
     * Where a controlling official's or a certified expert's certificate can be looked up (KPL-14): the two certification bodies'
     * own searches, which Boverket's page on controlling officials names. Neither offers an open API, so the app opens the page in a
     * new tab on the person's press and fetches nothing itself.
     */
    const CERT_REGISTERS = [{ key: 'kiwa', url: 'https://idun.kiwa.se/certificates' }, { key: 'rise', url: 'https://cert.ri.se/sv/persons' }];
    /** The version of a section, with what is known of it: one from the app's own rules is not fetched. @param {any} ref */
    const versionOf = (ref) => { const said = [['bfs.version.inforce', ref.inForce], ['bfs.version.updated', ref.updated], ['bfs.version.fetched', ref.fetched]].filter((x) => x[1]).map(([k, day]) => t(k, { day })); return said.length ? `(${said.join(', ')}).` : ''; };
    /** The tables the phone's rows for a model's control plan come back into (KPL-8). @param {string} modelId */
    async function phoneTables(modelId) {
      return (await datasets.list()).filter((d) => d.field && d.field.form && d.field.form.controlPlan && d.field.form.controlPlan.modelId === modelId);
    }
    /** The columns of the table the phone fills in: the point, the result, the measured value, the remark and the action. */
    const PHONE_COLUMNS = 'punkt\nresultat\nmatvarde: number\nenhet\nanmarkning\natgard';
    /** The tasks of the model's schedule, by GlobalId, those of the plan itself left out. @param {string} id @param {any} [point] whose elements' tasks go first */
    async function scheduleOf(id, point) {
      await D.ensure(['ai', 'model']);
      const file = await D.require('data/model').original(id);
      if (!file) throw new Error(t('model.structure.nofile'));
      const schedule = D.require('data/model-schedule');
      const own = new Set((await plan.list(id)).map((p) => D.require('data/ifc-step').globalIdOf(p.guid)));
      const read = await schedule.load(file.bytes);
      return controlDue.tasksFor(read, (s) => schedule.rowsOf(read, s), point ? await idsOf(id, point.elements) : [], own);
    }
    /** The badge of a row past its day or near it, null for none. */
    function dueBadge(p) {
      const { state, days } = controlDue.stateOf(p);
      if (!state || state === 'later') return null;
      return h('dm-badge', { kind: state === 'overdue' ? 'error' : 'warn', 'data-control-due': state, text: t('controlplan.due.' + state, { n: i18n.formatNumber(Math.abs(days)) }) });
    }
    /** The review before anything leaves (ui/share/review), in the group 'share' (src/boot.js), loaded on the person's press. */
    const reviewer = () => D.ensure(['share'], () => D.require('ui/share/review'));

    /**
     * The view of the 3D drawing as a BCF viewpoint: the camera in the model's own coordinates, the section as clipping planes and the
     * marked elements as the selection; the snapshot apart, at most 1500 px. @param {any} view the model view's `view()` with `ifc`
     * @param {string} picture a data URL @param {string[]} guids @returns {Promise<{viewpoint: any, snapshot: {bytes: Uint8Array, type: string}|null}>}
     */
    async function viewpointOf(view, picture, guids) {
      const vp = {};
      if (view) Object.assign(vp, bcfXml.cameraOfView(view.ifc ? Object.assign({}, view, view.ifc) : view, view.ifc ? { worldUp: [0, 0, 1] } : {}));
      if (view && Array.isArray(view.section) && view.section.length) {
        const pt = (v) => ({ x: Math.round(v[0] * 1000) / 1000, y: Math.round(v[1] * 1000) / 1000, z: Math.round(v[2] * 1000) / 1000 });
        vp.clipping_planes = view.section.map((c) => ({ location: pt(c.location), direction: pt(c.direction) }));
      }
      vp.components = { selection: guids.map((g) => ({ ifc_guid: g, originating_system: 'Dataspatium' })), visibility: { default_visibility: true } };
      const fitted = picture ? await bcfXml.fitDataUrl(picture) : null;
      return { viewpoint: vp, snapshot: fitted ? { bytes: fitted.bytes, type: fitted.snapshotType } : null };
    }
    /** The IFC GUIDs of a model's elements. @param {string} id @param {number[]} ids */
    async function guidsOf(id, ids) {
      if (!ids.length) return [];
      const engine = (await datasets.ensureOpen(id)).engine;
      const r = await engine.exec(`select guid from data where id in (${ids.map(() => '?').join(', ')}) and guid is not null`, ids);
      return (r[0] ? r[0].values : []).map((row) => String(row[0]));
    }
    /** The model's elements for GUIDs (a new version of the model may have given them new STEP ids). @param {string} id @param {string[]} guids */
    async function idsOf(id, guids) {
      if (!guids.length) return [];
      const engine = (await datasets.ensureOpen(id)).engine;
      const out = [];
      for (let i = 0; i < guids.length; i += 500) {
        const part = guids.slice(i, i + 500);
        const r = await engine.exec(`select id from data where guid in (${part.map(() => '?').join(', ')})`, part);
        for (const row of r[0] ? r[0].values : []) out.push(Number(row[0]));
      }
      return out;
    }

    /**
     * Where a requirement's text comes from, as Boverket's terms ask: the source named with a link, and that the text has no legal
     * force (the printed regulation applies). Nothing suggests that Boverket stands behind the app. @param {any} [ref]
     */
    function sourceLine(ref) {
      if (ref && !plan.swedish(ref)) return h('p', { class: 'dm-help dm-xs', 'data-control-source': '' }, t('bfs.source') + ' ', ref.link ? h('a', { href: ref.link, target: '_blank', rel: 'noopener noreferrer', text: ref.regulation }) : ref.regulation, ref.inForce ? ' ' + t('controlplan.inforce', { day: ref.inForce }) : '');
      return h('p', { class: 'dm-help dm-xs', 'data-bfs-source': '' }, t('bfs.source') + ' ',
        h('a', { href: bfs.SOURCE_URL, target: '_blank', rel: 'noopener noreferrer', text: t('bfs.source.name') }),
        ref ? ' ' + versionOf(ref) : '', ' ', t('bfs.nolegal'));
    }

    /** A waste code with its text, in the reader's language where the list has it. @param {string} code */
    const codeText = (code) => `${wasteCodes.written(code)} ${wasteCodes.textOf(code, i18n.language())}`;

    // ---- the fields ---------------------------------------------------------------------------------------------------------
    const input = (key, value, attrs) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('controlplan.field.' + key), 'data-control-field': key }, attrs || {}))); el.value = value || ''; return el; };
    const select = (key, values, prefix, value, empty = true) => {
      const el = /** @type {any} */ (h('dm-select', { label: t('controlplan.field.' + key), 'data-control-field': key }));
      el.options = (empty ? [{ value: '', label: '–' }] : []).concat(values.map((v) => ({ value: v, label: t(prefix + v) })), value && !values.includes(value) ? [{ value, label: value }] : []);
      el.value = value || (empty ? '' : values[0]);
      return el;
    };
    /**
     * The fields of a row of the plan, for its kind: a control point has them all; a notice or a site visit what, who, when.
     * @param {string} kind @param {any} [initial] @returns {{nodes: HTMLElement[], values: () => any, title: any}}
     */
    function rowFields(kind, initial = {}) {
      const f = {
        title: input('title', initial.title, { placeholder: t(kind === 'point' ? 'controlplan.field.title.placeholder' : 'controlplan.field.title.placeholder.' + kind) }),
        requirement: input('requirement', initial.requirement, { type: 'textarea', rows: '2', placeholder: inSweden() ? t('controlplan.field.requirement.placeholder') : null }),
        basis: input('basis', initial.basis, { placeholder: inSweden() ? t('controlplan.field.basis.placeholder') : null }),
        method: select('method', plan.METHODS, 'controlplan.method.', initial.method),
        who: input('who', initial.who, { placeholder: t('controlplan.field.who.placeholder') }),
        role: select('role', plan.ROLES, 'controlplan.role.', initial.role),
        stage: input('stage', initial.stage, { placeholder: t('controlplan.field.stage.placeholder') }),
        due: input('due', initial.due, { type: 'date' }),
        documentation: select('documentation', plan.DOCUMENTS, 'controlplan.doc.', initial.documentation),
        action: input('action', initial.action, { type: 'textarea', rows: '2' }),
      };
      // The waste code is the person's to settle; the app only proposed one. Untouched it is not written, so an older plan keeps its own.
      const waste = initial.wasteRef || null;
      const code = waste ? /** @type {any} */ (h('dm-select', { label: t('controlplan.field.wasteCode'), help: t('controlplan.field.wasteCode.help'), 'data-control-field': 'wasteCode' })) : null;
      if (code) {
        code.options = wasteCodes.ALL.map((c) => ({ value: c.code, label: codeText(c.code) }));
        code.value = waste.code;
      }
      // How it is to be treated, what becomes of it and who carries and receives it (P-2003): only what is filled in is kept.
      const pick = (key, list) => { const el = /** @type {any} */ (h('dm-select', { label: t('logbook.waste.' + key), title: t(`logbook.waste.${key}.tip`), 'data-control-field': 'waste-' + key })); el.options = [{ value: '', label: '–' }].concat(list); el.value = waste[key] || ''; return el; };
      const more = !waste ? {} : { treatment: pick('treatment', wasteCodes.TREATMENTS.filter((x) => x.outcomes.length).map((x) => ({ value: x.code, label: `${x.code} ${wasteCodes.textIn(x, i18n.language())}` }))), outcome: pick('outcome', wasteCodes.OUTCOMES.map((x) => ({ value: x, label: t('logbook.waste.outcome.' + x) }))),
        transport: pick('transport', wasteCodes.TRANSPORTS.map((x) => ({ value: x, label: t('logbook.waste.transport.' + x) }))),
        ...Object.fromEntries(plan.WASTE_TEXTS.map((key) => { const el = /** @type {any} */ (h('dm-input', { label: t('logbook.waste.' + key), title: t(`logbook.waste.${key}.tip`), 'data-control-field': 'waste-' + key })); el.value = waste[key] || ''; return [key, el]; })) };
      const about = waste ? h('details', { class: 'dm-more', 'data-control-waste-more': '' }, h('summary', { class: 'dm-small', text: t('logbook.waste.handling') }), h('div', { class: 'dm-form-grid' }, Object.values(more))) : null;
      /** The waste as it is filled in, null when nothing of it was changed. */
      const wasteNow = () => {
        if (!waste) return null; const now = Object.fromEntries(Object.entries(more).map(([k, el]) => [k, String(el.value || '').trim()])); const other = !!code.value && code.value !== waste.code;
        if (!other && Object.keys(now).every((k) => now[k] === (waste[k] || ''))) return null;
        return Object.assign({ fraction: other ? wasteCodes.fractionOf(code.value) : waste.fraction, code: other ? code.value : waste.code, massKg: waste.massKg }, now);
      };
      const switches = plan.PROPERTIES.map((n) => { const sw = /** @type {any} */ (h('dm-switch', { label: `${n}. ${t('controlplan.property.' + n)}`, 'data-control-property': String(n) })); sw.checked = (initial.properties || []).includes(n); return sw; });
      const properties = h('div', { class: 'dm-stack-xs', 'data-control-properties': '' }, h('p', { class: 'dm-help dm-small', text: t('controlplan.field.properties') }), h('div', { class: 'dm-stack-xs' }, switches));
      const nodes = kind === 'point'
        ? [f.title, inSweden() ? properties : null, f.requirement, f.basis, code, about, h('div', { class: 'dm-form-grid' }, f.method, f.documentation), h('div', { class: 'dm-form-grid' }, f.who, f.role), h('div', { class: 'dm-form-grid' }, f.stage, f.due)]
        : [f.title, kind === 'deviation' ? f.action : null, h('div', { class: 'dm-form-grid' }, f.who, f.role), h('div', { class: 'dm-form-grid' }, f.stage, f.due)];
      const values = () => Object.assign({ kind, title: f.title.value, requirement: f.requirement.value, basis: f.basis.value, method: f.method.value, who: f.who.value, role: f.role.value, stage: f.stage.value, due: f.due.value,
        documentation: f.documentation.value, action: f.action.value, properties: switches.filter((sw) => sw.checked).map((sw) => Number(sw.getAttribute('data-control-property'))) },
        wasteNow() ? { wasteRef: wasteNow() } : {});
      /** A row needs its title: without one the dialog stays, with all that is written. */
      const check = () => { const ok = !!String(f.title.value || '').trim(); f.title.error = ok ? '' : t('controlplan.err.title'); if (!ok) f.title.focus(); return ok; };
      return { nodes, values, title: f.title, check };
    }
    /** A dialog with the fields; resolves with true when the person goes on. */
    function ask(ctx, title, help, nodes, create, check) {
      return ctx.ui.dialog.open({ title, size: 'md', help: 'arenden', body: h('div', { class: 'dm-stack', 'data-control-dialog': '' }, help ? h('p', { class: 'dm-help', text: help }) : null, ...nodes),
        actions: [{ label: t('common.cancel'), value: false }, { label: create || t('controlplan.new.create'), variant: 'primary', value: true, primary: true, check }] });
    }

    /**
     * *Kontrollpunkt*: the dialog for a new point from the 3D view, and the point kept. Null when the person cancels.
     * @param {any} ctx @param {any} ds the model @param {{view: () => any, png: () => string, marked: () => number[]}} hooks
     */
    async function newPoint(ctx, ds, hooks) {
      const { ui, shell } = ctx;
      // The view as it stands when the button is pressed: a new drawing of the model while the dialog is open has none for a while.
      const marked = hooks.marked() || []; const view = hooks.view(); const picture = hooks.png();
      const fields = rowFields('point');
      const ok = await ask(ctx, t('controlplan.new'), marked.length ? t('controlplan.new.marked', { n: i18n.formatNumber(marked.length) }) : t('controlplan.new.unmarked'), fields.nodes, undefined, fields.check);
      if (ok !== true) return null;
      const values = fields.values();
      const guids = await guidsOf(ds.id, marked);
      const shot = await viewpointOf(view, picture, guids);
      const point = await plan.add(ds.id, Object.assign(values, { elementIds: marked, elements: guids, viewpoint: shot.viewpoint, snapshot: shot.snapshot }));
      const msg = t('controlplan.created', { title: point.title });
      shell.log(msg, 'ok');
      ui.toast.show(msg, { kind: 'ok' });
      return point;
    }

    /**
     * The card shown for each model. Kontrollera makes its cards again whenever the model's record changes, which the card's own work
     * does (a send writes the points' topics): the new card takes over what the last one was doing and had to say.
     * @type {Map<string, {s: any, el: HTMLElement, render: () => void}>}
     */
    const shown = new Map();
    /**
     * The card *Kontrollplan* in Kontrollera's model page.
     * @param {any} ctx @param {any} ds the model @returns {HTMLElement & {refresh: () => Promise<void>}}
     */
    function card(ctx, ds) {
      const { ui, shell, store } = ctx;
      const el = /** @type {any} */ (h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'control-plan' }));
      const cde = (ds.source && ds.source.cde) || {};
      for (const [id, c] of shown) if (!c.s.busy && !c.el.isConnected) shown.delete(id);
      const last = shown.get(ds.id);
      const s = last ? last.s : { points: null, facts: null, findings: [], busy: '', error: '', done: '', connectors: [], connector: null, projects: null, projectId: cde.projectId || '', marked: new Set(), open: new Set() };
      const fail = (err) => { s.error = message(err); shell.log(s.error, 'error'); };

      /** The first ventilation control as a point the plan may be given, when the model has ventilation (P-3349); the card does not wait for it. */
      function suggest() {
        if (!inSweden()) return; const points = s.points || [];
        D.ensure(['draw'], () => D.require('data/ventilation-control').planPoint(ds.id, points)).then((point) => { if (s.points === points && JSON.stringify(point) !== JSON.stringify(s.ovk || null)) { s.ovk = point; render(); } }).catch((err) => D.log('control-plan', 'whether the model has ventilation is not known', err));
      }
      /** *Lägg till i planen*: the suggested point in the dialog of a point, where who checks it is filled in. */
      const addOvk = () => work('ovk', async () => {
        const fields = rowFields('point', s.ovk);
        if ((await ask(ctx, t('controlplan.new'), t('ovk.plan.help'), fields.nodes, undefined, fields.check)) !== true) return;
        const made = await plan.add(ds.id, fields.values()); s.done = t('controlplan.created', { title: made.title });
      });
      async function refresh() {
        try {
          s.points = await plan.list(ds.id);
          s.facts = await plan.info(ds.id);
          s.findings = plan.check(s.points, s.facts, undefined, inSweden());
          suggest();
        } catch (err) { fail(err); s.points = s.points || []; }
        if (!s.connectors.length) {
          // The OpenCDE sources whose tier holds the BCF API (as api/families/opencde isOpenCde reads them, without loading the family).
          s.connectors = (await D.require('api/connectors').list()).filter((c) => c.family && c.family.type === 'opencde' && tier.shows('cde.bcf', { server: c.id }));
          s.connector = s.connectors.find((c) => c.id === cde.connectorId) || s.connectors[0] || null;
        }
        render();
      }
      async function work(kind, fn) {
        if (s.busy) return;
        s.busy = kind; s.error = ''; s.done = ''; s.again = () => work(kind, fn); render();
        try { await fn(); } catch (err) { fail(err); }
        s.busy = '';
        await refresh();
      }
      const openInModel = (p) => work('open', async () => {
        const ids = await idsOf(ds.id, p.elements);
        const use = ids.length ? ids : p.elementIds;
        D.require('data/open-in').open({ store: store, shell: ctx.shell }, ds.id, { openElement: { datasetId: ds.id, id: use[0] || null, ids: use, viewpoint: p.viewpoint && (p.viewpoint.perspective_camera || p.viewpoint.orthogonal_camera) ? p.viewpoint : null } });
      });
      /** *Läs ur modellen*: the control plan in the model's IFC file merged into this one per guid (KPL-16, B-126). */
      const fromModel = () => work('fromifc', async () => {
        // The exporter is in the group export, which Bearbeta and Kontrollera do not load.
        const r = await D.ensure(['export'], () => D.require('io/exporters/control-plan-ifc').fromIfc(ds.id));
        s.done = t('controlplan.fromifc.done', { added: r.added, updated: r.updated, verifications: r.verifications }) + (r.missingFiles ? ' ' + t('controlplan.fromifc.missing', { n: r.missingFiles }) : '');
      });
      /**
       * *Skicka med modellen*: the model with this control plan in it as the next version of the model's document or container in
       * the CDE it came from (KPL-17, B-126), through the reviews; the Documents API of OpenCDE carries it, no API of our own.
       */
      const sendWithModel = () => work('sendmodel', () => D.require('ui/datasets/server-send').create(ctx).newVersionOf(ds, { format: 'model-control-plan' }));
      /** *Hämta bilagorna*: the attachments a model named, fetched from the server with the BCF API and checked (KPL-20). */
      const fetchFiles = () => work('fetchfiles', async () => {
        const r = await plan.fetchFiles(ds.id);
        s.done = t('controlplan.files.fetched', { fetched: r.fetched, refused: r.refused, unreachable: r.unreachable });
      });
      /** *Anmälan till nämnden*, *Arbetsplatsbesök*: a row without elements. */
      const addRow = (kind) => work('add', async () => {
        const fields = rowFields(kind);
        if ((await ask(ctx, t('controlplan.new.' + kind), t('controlplan.new.' + kind + '.help'), fields.nodes, undefined, fields.check)) !== true) return;
        const made = await plan.add(ds.id, fields.values());
        s.done = t('controlplan.created.' + kind, { title: made.title });
      });
      /** *Ändra*: what the row says, as when it was made (a point from the risk assessment lacks who checks and against what). */
      const editRow = (p) => work('edit', async () => {
        const fields = rowFields(p.kind, p);
        if ((await ask(ctx, t('controlplan.edit'), t('controlplan.edit.help'), fields.nodes, t('common.save'), fields.check)) !== true) return;
        await plan.edit(ds.id, p.guid, fields.values());
        s.done = t('controlplan.edited', { title: fields.title.value });
      });
      /** *Förfallodag*: a day of its own, or so many days from the start or finish of a task in the model's schedule. */
      const editDue = (p) => work('due', async () => {
        const rows = await scheduleOf(ds.id, p).catch((err) => { D.log('control-plan', err); return []; });
        const due = input('due', p.due, { type: 'date' });
        const link = p.taskRef;
        const task = /** @type {any} */ (h('dm-select', { label: t('controlplan.due.task'), 'data-control-field': 'task' }));
        const { textOf, codeOf } = rows.length ? D.require('data/model-schedule') : { textOf: String, codeOf: () => '' };
        const day = (v) => (v === null ? '–' : textOf(v));
        task.options = [{ value: '', label: t('controlplan.due.own') }].concat(rows.map((r) => ({ value: r.task.guid, label: `${'\u2003'.repeat(r.about ? 0 : r.depth)}${codeOf(r.task) ? codeOf(r.task) + ' ' : ''}${r.task.name || t('controlplan.due.unnamed')} (${day(r.task.start)} – ${day(r.task.finish)})${r.about ? ' · ' + t('controlplan.due.about') : ''}` })));
        task.value = link && rows.some((r) => r.task.guid === link.guid) ? link.guid : '';
        const at = /** @type {any} */ (h('dm-select', { label: t('controlplan.due.at'), 'data-control-field': 'at' }));
        at.options = ['start', 'finish'].map((v) => ({ value: v, label: t('controlplan.due.at.' + v) }));
        at.value = link ? link.at : 'start';
        const days = input('days', String(link ? link.days : 0), { type: 'number', step: '1', help: t('controlplan.due.days.hint') });
        const chosen = () => { const r = rows.find((x) => x.task.guid === task.value); return r ? { task: r.task, link: { guid: r.task.guid, name: r.task.name, at: at.value, days: Number(days.value) || 0 } } : null; };
        const show = () => { const c = chosen(); due.toggleAttribute('disabled', !!c); for (const el of [at, days]) el.toggleAttribute('disabled', !c); if (c) due.value = controlDue.dayFor(c.link, c.task); };
        for (const el of [task, at, days]) for (const type of ['change', 'input']) el.addEventListener(type, show);
        show();
        if ((await ask(ctx, t('controlplan.due'), rows.length ? t('controlplan.due.help') : t('controlplan.due.none'), rows.length ? [task, h('div', { class: 'dm-form-grid' }, at, days), due] : [due], t('common.save'))) !== true) return;
        const c = chosen(); const text = c ? controlDue.dayFor(c.link, c.task) : due.value;
        if (c && !text) throw new Error(t('controlplan.due.noday', { task: c.task.name }));
        await plan.setDue(ds.id, p.guid, text, c ? c.link : null);
        s.done = text ? t('controlplan.due.done', { title: p.title, due: text }) : t('controlplan.due.cleared', { title: p.title });
      });
      /** *Hämta dagar ur tidplanen*: the days of the rows that follow a task, from the schedule as it is in the model now. */
      const followSchedule = () => work('follow', async () => {
        const rows = await scheduleOf(ds.id);
        const r = await plan.followSchedule(ds.id, new Map(rows.map((x) => [x.task.guid, x.task])));
        s.done = t('controlplan.due.followed', { changed: i18n.formatNumber(r.changed), same: i18n.formatNumber(r.same) }) + (r.missing ? ' ' + t('controlplan.due.missing', { n: i18n.formatNumber(r.missing) }) : '');
        shell.log(s.done, r.missing ? 'warn' : 'ok');
      });
      /** *Avvikelse*: what deviates, what is to be done, who does it and by when. */
      const addDeviation = (p) => work('deviation', async () => {
        const title = input('title', t('controlplan.deviation.title', { title: p.title }));
        const action = input('action', '', { type: 'textarea', rows: '3', placeholder: t('controlplan.field.action.placeholder') });
        const who = input('who', ''); const due = input('due', '', { type: 'date' });
        if ((await ask(ctx, t('controlplan.deviation'), t('controlplan.deviation.help', { title: p.title }), [title, action, h('div', { class: 'dm-row-wrap' }, who, due)])) !== true) return;
        await plan.addDeviation(ds.id, p.guid, { title: title.value, action: action.value, who: who.value, due: due.value });
        s.done = t('controlplan.deviation.made', { title: p.title });
      });
      /** *Verifikat*: the result and what shows it. */
      const verify = (p) => work('verify', async () => {
        const results = p.kind === 'notice' || p.kind === 'visit' ? ['held'] : ['pass', 'fail'];
        const result = select('result', results, 'controlplan.result.', results[0], false);
        const value = input('value', ''); const unit = input('unit', '');
        const method = select('method', plan.METHODS, 'controlplan.method.', p.method);
        const note = input('note', '', { type: 'textarea', rows: '3', placeholder: t('controlplan.field.note.placeholder.' + (p.kind === 'visit' ? 'visit' : 'point')) });
        const who = input('who', ''); const date = input('date', D.require('ui/i18n').formatDate(), { type: 'date' });
        /** @type {Array<{name: string, type: string, bytes: Uint8Array}>} */
        const files = [];
        const listEl = h('p', { class: 'dm-help dm-small', 'data-control-files': '' });
        const showFiles = () => { listEl.textContent = files.length ? i18n.listOf(files.map((f) => f.name)) : t('controlplan.files.none'); };
        showFiles();
        const attach = ui.button({ label: t('controlplan.files.add'), icon: 'file', size: 'sm', variant: 'ghost', title: t('controlplan.files.add.hint'), 'data-control-attach': '', onClick: async () => {
          for (const file of await ctx.services.files.pick({ multiple: true, accept: 'image/*,application/pdf,.pdf,.docx,.xlsx,.txt' })) files.push({ name: file.name, type: file.type || 'application/octet-stream', bytes: new Uint8Array(await file.arrayBuffer()) });
          showFiles();
        } });
        const fields = p.kind === 'notice' || p.kind === 'visit' ? [result, note, h('div', { class: 'dm-row-wrap' }, who, date), h('div', { class: 'dm-row-wrap' }, attach), listEl]
          : [result, h('div', { class: 'dm-row-wrap' }, value, unit, method), note, h('div', { class: 'dm-row-wrap' }, who, date), h('div', { class: 'dm-row-wrap' }, attach), listEl];
        if ((await ask(ctx, t('controlplan.verify'), t('controlplan.verify.help', { title: p.title }), fields, t('controlplan.verify.save'))) !== true) return;
        await plan.addVerification(ds.id, p.guid, { result: result.value, value: value.value, unit: unit.value, method: method.value, note: note.value, who: who.value, date: date.value, files });
        s.done = t('controlplan.verified', { title: p.title });
      });
      /**
       * *Krav ur BFS*: a section of a regulation in force on the plan's application date (today without one), the point's property
       * requirements first; found by words, read, and kept with the point with its version.
       */
      const pickRequirement = (p) => work('bfs', async () => {
        const facts = s.facts || await plan.info(ds.id);
        const date = facts.project.applied || D.require('ui/i18n').formatDate();
        const list = await bfs.inForce(date, { properties: p.properties });
        if (!list.length) throw new Error(t('bfs.err.none'));
        const regulation = /** @type {any} */ (h('dm-select', { label: t('bfs.regulation'), 'data-bfs-regulation': '' }));
        regulation.options = list.map((r) => ({ value: r.id, label: `${r.forfattning}${r.forkortning ? ' (' + r.forkortning + ')' : ''} ${r.titel}`.slice(0, 160) }));
        regulation.value = list[0].id;
        const words = /** @type {any} */ (h('dm-input', { label: t('bfs.words'), placeholder: t('bfs.words.placeholder'), 'data-bfs-words': '' }));
        words.value = p.title.split(/\s+/).find((w) => w.length > 4) || '';
        const hitsEl = h('div', { class: 'dm-stack-xs', 'data-bfs-hits': '' });
        const previewEl = h('div', { class: 'dm-stack-xs', 'data-bfs-preview': '' });
        /** @type {any} */ let chosen = null;
        const regOf = () => list.find((r) => r.id === regulation.value) || list[0];
        const find = async () => {
          replace(hitsEl, h('dm-progress', { indeterminate: true }));
          try {
            const hits = await bfs.search(words.value, regOf());
            replace(hitsEl, hits.length ? hits.slice(0, 30).map((x) => h('button', { type: 'button', class: 'dm-list-item', 'data-bfs-hit': x.paragraf, onclick: () => read(x.paragraf) },
              h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: `${x.paragraf.replace(/[_-]/g, ':')} ${x.rubrik}` }), h('span', { class: 'dm-list-sub dm-truncate', text: x.utdrag }))))
              : h('p', { class: 'dm-help dm-small', text: t('bfs.nohits') }));
          } catch (err) { replace(hitsEl, h('p', { class: 'dm-error dm-small', text: message(err) }), consentWay.button(err, find)); }
        };
        const read = async (paragraph) => {
          replace(previewEl, h('dm-progress', { indeterminate: true }));
          try {
            chosen = await bfs.section(regOf(), paragraph);
            replace(previewEl, h('strong', { text: bfs.label(chosen) }), h('p', { class: 'dm-small dm-pre-wrap', 'data-bfs-text': '', text: chosen.text }), sourceLine(chosen));
          } catch (err) { chosen = null; replace(previewEl, h('p', { class: 'dm-error dm-small', text: message(err) }), consentWay.button(err, () => read(paragraph))); }
        };
        words.addEventListener('keydown', (e) => { if (/** @type {KeyboardEvent} */ (e).key === 'Enter') { e.preventDefault(); find(); } });
        const body = [h('p', { class: 'dm-help', text: t('bfs.help', { date }) }), regulation,
          h('div', { class: 'dm-row-wrap' }, words, ui.button({ title: t('tip.bfs.search'), label: t('common.search'), icon: 'search', size: 'sm', 'data-bfs-search': '', onClick: find })), hitsEl, previewEl, sourceLine(null)];
        if ((await ask(ctx, t('bfs.title'), '', body, t('bfs.use'))) !== true) return;
        if (!chosen) { s.done = t('bfs.none.chosen'); return; }
        await plan.setRequirement(ds.id, p.guid, chosen);
        s.done = t('bfs.saved', { ref: bfs.label(chosen) });
      });
      /**
       * *Riskbedömning* (KPL-2): per property requirement the question of Boverket's checklist, the model's elements that bear on it, the
       * suggested moments (each a switch, its title to change) and whether the requirement has critical moments and why. The chosen
       * moments become control points about those elements; the assessment is kept with the plan.
       */
      const assessRisk = () => work('risk', async () => {
        const risk = D.require('data/control-risk');
        const survey = await risk.survey(ds.id);
        const held = (s.facts || await plan.info(ds.id)).risk || {};
        // What an earlier assessment has made points of is in the control plan already: shown as such, and not made once more.
        const there = new Set((await plan.list(ds.id)).map((p) => p.title));
        const rows = survey.map((g) => {
          const critical = /** @type {any} */ (h('dm-switch', { label: t('controlplan.risk.critical'), 'data-risk-critical': String(g.n) }));
          critical.checked = held[g.n] ? !!held[g.n].critical : g.count > 0 && g.moments.length > 0;
          const reason = /** @type {any} */ (h('dm-input', { label: t('controlplan.risk.reason'), placeholder: t('controlplan.risk.reason.placeholder'), 'data-risk-reason': String(g.n) }));
          reason.value = held[g.n] ? held[g.n].reason || '' : '';
          const moments = g.moments.map((m) => {
            const sw = /** @type {any} */ (h('dm-switch', { label: t('controlplan.risk.m.' + m.key), 'data-risk-moment': m.key }));
            const has = there.has(t('controlplan.risk.m.' + m.key));
            sw.checked = has || (!held[g.n] && critical.checked && g.count > 0);
            if (has) { sw.setAttribute('disabled', ''); sw.setAttribute('label', t('controlplan.risk.m.' + m.key) + ' (' + t('controlplan.risk.there') + ')'); }
            return { m, sw, has };
          });
          // A moment chosen is a critical one, and a requirement without critical moments has none chosen: nothing chosen is dropped unsaid.
          for (const x of moments) x.sw.addEventListener('change', () => { if (x.sw.checked) critical.checked = true; });
          critical.addEventListener('change', () => { if (!critical.checked) for (const x of moments) if (!x.has) x.sw.checked = false; });
          const found = g.count ? t('controlplan.risk.found', { n: i18n.formatNumber(g.count), types: g.types.slice(0, 6).join(', ') }) : t('controlplan.risk.found.none');
          const el = h('div', { class: 'dm-stack-xs', 'data-risk': String(g.n) },
            h('h4', { text: `${g.n}. ${t('controlplan.property.' + g.n)}` }),
            h('p', { class: 'dm-help dm-small', text: t('controlplan.risk.q.' + g.n) }),
            h('p', { class: 'dm-help dm-xs', text: found }),
            critical, reason,
            moments.length ? h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-help dm-xs', text: t('controlplan.risk.moments') }), moments.map((x) => x.sw)) : null);
          return { g, critical, reason, moments, el };
        });
        const ok = await ask(ctx, t('controlplan.risk'), t('controlplan.risk.help'), rows.map((r) => r.el), t('controlplan.risk.save'));
        if (ok !== true) return;
        const assessment = {};
        let made = 0;
        for (const r of rows) {
          assessment[r.g.n] = { critical: !!r.critical.checked, reason: r.reason.value };
          if (!r.critical.checked) continue;
          for (const x of r.moments) {
            if (!x.sw.checked || x.has) continue;
            await plan.add(ds.id, Object.assign(risk.pointOf(x.m, r.g.guids), { title: x.sw.getAttribute('label') }));
            made++;
          }
        }
        await plan.setRisk(ds.id, assessment);
        s.done = t('controlplan.risk.saved', { n: i18n.formatNumber(made) });
      });
      /**
       * *Ur IDS* (KPL-9): an IDS file of the workspace, each of its specifications a control point checked by trying the model against
       * it. *Verifikat ur IDS* takes the latest IDS check of the model (IDS-kontroll in Analysera) as verifikat of those points; without
       * one, the check opens on the model with the file.
       */
      const pointsFromIds = () => work('ids', async () => {
        const files = (await datasets.list()).filter((d) => d.kind === 'ids');
        if (!files.length) throw new Error(t('controlplan.ids.none'));
        const sel = /** @type {any} */ (h('dm-select', { label: t('controlplan.ids.file'), 'data-control-ids-file': '' }));
        sel.options = files.map((f) => ({ value: f.id, label: f.name }));
        sel.value = files[0].id;
        if ((await ask(ctx, t('controlplan.ids'), t('controlplan.ids.help'), [sel], t('controlplan.ids.make'))) !== true) return;
        const meta = files.find((f) => f.id === sel.value) || files[0];
        const engine = (await datasets.ensureOpen(meta.id)).engine;
        const r = await engine.exec('select namn, identifierare, krav, beskrivning from data order by nr');
        const specs = (r[0] ? r[0].values : []).map((v) => ({ name: v[0] ? String(v[0]) : '', identifier: v[1] ? String(v[1]) : '', krav: v[2] ? String(v[2]) : '', beskrivning: v[3] ? String(v[3]) : '' }));
        const made = await plan.fromIds(ds.id, meta, specs);
        s.done = t('controlplan.ids.made', { n: i18n.formatNumber(made), file: meta.name });
      });
      const verifyIds = () => work('idsverify', async () => {
        const validation = D.require('data/ifc-validation');
        const check = (await validation.results(ds.id)).ids;
        const idsPoints = (s.points || []).filter((p) => p.idsRef);
        if (!check || !Array.isArray(check.specifications)) {
          s.done = t('controlplan.ids.nocheck'); ui.toast.show(s.done, { kind: 'info' }); // said where the person lands
          const first = idsPoints[0];
          store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'ids', ids: first ? first.idsRef.idsId : undefined } });
          ctx.shell.activate('kontrollera');
          return;
        }
        const meta = await datasets.get(ds.id);
        const r = await plan.verifyFromIds(ds.id, check, meta && meta.updatedAt ? String(meta.updatedAt).slice(0, 16).replace('T', ' ') : '');
        s.done = t('controlplan.ids.verified', { n: i18n.formatNumber(r.made), missing: i18n.formatNumber(r.missing) });
      });
      /**
       * *Avfallshanteringsplan* (KPL-10, PBL 10 kap. 8 a §; for a case from before 2026-07-01 the control plan's own points on waste,
       * 10 kap. 6 § in its older wording): the model's material inventory (analysis/inventory, Analysera's group) as a table of its own:
       * per proposed waste code the mass, volume and area, the building products that can be reused and the hazardous substances the
       * model names, with columns for the receiver and the consignment note as Naturvårdsverket's waste register asks; and a control
       * point per code about its sorting, tried against the masses. Masses and codes are the app's help: neither wording asks for them.
       */
      const wastePlan = () => work('waste', async () => {
        const inventory = await D.ensure(['analysera'], () => D.require('analysis/inventory'));
        const data = await inventory.gather(ds.id);
        const built = inventory.build(data);
        const groups = inventory.wasteGroups(built.rows).filter((g) => g.elements > 0);
        const wording = plan.wordingAt((await D.require('data/rule-dates').dayOf(ds.id)).day);
        const old = wording === 'old' ? '.old' : ''; const lang = i18n.language();
        const reuse = inventory.reuseTable(built.elements, built.rows, data.products);
        const hazards = inventory.hazardTable(built.elements, built.rows, data.hazards);
        const cols = [{ name: 'slag', type: 'text' }, { name: 'avfallskod', type: 'text' }, { name: 'beskrivning', type: 'text' }, { name: 'om_koden', type: 'text' }, { name: 'element', type: 'integer' }, { name: 'massa_kg', type: 'number' },
          { name: 'volym_m3', type: 'number' }, { name: 'area_m2', type: 'number' }, { name: 'guid', type: 'text' }, { name: 'mottagare', type: 'text' }, { name: 'transportor', type: 'text' },
          { name: 'foljesedel', type: 'text' }, { name: 'datum', type: 'date' }];
        const round = (v, n = 1) => (typeof v === 'number' ? Math.round(v * 10 ** n) / 10 ** n : null);
        const about = (g) => [t(g.mixed ? 'controlplan.waste.about.mixed' : 'controlplan.waste.about.code'), g.hazards ? t('controlplan.waste.basis.hazard', { n: g.hazards }) : ''].filter(Boolean).join(' ');
        const rows = groups.map((g) => [t('controlplan.waste.kind.fraction'), g.code, `${g.label}: ${wasteCodes.textOf(g.code, lang)}`, about(g), g.elements, round(g.mass), round(g.volume, 3), round(g.area, 2), null, null, null, null, null]);
        const at = (table, name) => table.columns.findIndex((c) => c.name === name);
        for (const r of reuse.rows) rows.push([t('controlplan.waste.kind.reuse'), null, [r[at(reuse, 'typnamn')], r[at(reuse, 'tillverkare')], r[at(reuse, 'gtin')]].filter(Boolean).join(', '), null, 1, null, null, null, r[at(reuse, 'guid')], null, null, null, null]);
        for (const r of hazards.rows) rows.push([t('controlplan.waste.kind.hazard'), null, `${r[at(hazards, 'uppsattning')]}.${r[at(hazards, 'egenskap')]} = ${r[at(hazards, 'varde')]}`, null, 1, null, null, null, r[at(hazards, 'guid')], null, null, null, null]);
        const source = (/** @type {any} */ (wasteCodes.SOURCES))[lang] || wasteCodes.SOURCES.en;
        const made = await D.require('data/remade').make((d) => !!d.source && d.source.tool === 'waste-plan' && d.source.modelId === ds.id, t('controlplan.waste.table' + old, { name: ds.name, date: D.require('ui/i18n').formatDate() }),
          (name) => datasets.create({ name, columns: cols, rows, source: { kind: 'tool', tool: 'waste-plan', modelId: ds.id }, description: `${t('controlplan.waste.description' + old, { name: ds.name })} ${t('controlplan.waste.source', { source: source.name, wording: source.wording })}` }));
        const points = await plan.fromWaste(ds.id, groups, wording);
        s.done = t('controlplan.waste.made', { name: made.name, fractions: i18n.formatNumber(groups.length), reuse: i18n.formatNumber(reuse.rows.length), hazards: i18n.formatNumber(hazards.rows.length), points: i18n.formatNumber(points.made) }) + (points.kept ? ' ' + t('controlplan.waste.kept', { n: i18n.formatNumber(points.kept) }) : '');
      });
      /** *Projekt och organisation*: the project's facts and the people, rows added and removed in the dialog. */
      const editFacts = () => work('facts', async () => {
        const facts = s.facts || await plan.info(ds.id);
        const pr = facts.project;
        const fields = { consultation: input('consultation', pr.consultation, { type: 'date', help: t('controlplan.field.consultation.help') }), adopted: input('adopted', pr.adopted, { type: 'date', help: t('controlplan.field.adopted.help') }), decision: input('decision', pr.decision), committee: input('committee', pr.committee), property: input('property', pr.property), caseNumber: input('caseNumber', pr.caseNumber), action: input('action.project', pr.action), applied: input('applied', pr.applied, { type: 'date', help: t('controlplan.field.applied.help') }), start: input('start', pr.start, { type: 'date' }), end: input('end', pr.end, { type: 'date' }) };
        const people = facts.organisation.map((x) => Object.assign({}, x));
        const peopleEl = h('div', { class: 'dm-stack-sm', 'data-control-people': '' });
        const drawPeople = () => {
          replace(peopleEl, people.map((x, i) => {
            const role = select('role', plan.ROLES, 'controlplan.role.', x.role);
            role.addEventListener('change', () => { x.role = role.value; });
            const field = (key, k, more) => { const f = input(key, x[k], more); f.addEventListener('input', () => { x[k] = f.value; }); return f; };
            return h('div', { class: 'dm-stack-xs', 'data-control-person': String(i) },
              h('div', { class: 'dm-row-wrap' }, role, field('name', 'name'), field('initials', 'initials')),
              h('div', { class: 'dm-row-wrap' }, field('company', 'company'), field('certificate', 'certificate'), field('certificateUntil', 'certificateUntil', { type: 'date' })),
              field('designed', 'designed'),
              h('div', null, ui.button({ title: t('tip.person.remove'), label: t('controlplan.person.remove'), icon: 'trash-2', size: 'sm', variant: 'ghost', onClick: () => { people.splice(i, 1); drawPeople(); } })));
          }), ui.button({ title: t('tip.person.add'), label: t('controlplan.person.add'), icon: 'plus', size: 'sm', variant: 'ghost', 'data-control-person-add': '', onClick: () => { people.push({ role: '', name: '', initials: '', company: '', certificate: '', certificateUntil: '', designed: '' }); drawPeople(); } }));
        };
        drawPeople();
        const ok = await ask(ctx, t('controlplan.facts'), t('controlplan.facts.help'), [fields.property, h('div', { class: 'dm-form-grid' }, fields.caseNumber, fields.action), h('div', { class: 'dm-form-grid' }, fields.applied, fields.start, fields.end), h('div', { class: 'dm-form-grid', 'data-control-adopted': '' }, fields.consultation, fields.adopted, fields.decision, fields.committee), h('h4', { text: t('controlplan.organisation') }), peopleEl,
          h('p', { class: 'dm-help dm-small', 'data-control-certs': '' }, t('controlplan.cert.lookup') + ' ', ...CERT_REGISTERS.flatMap((r, i) => [i ? ', ' : '', h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer', 'data-control-cert': r.key, text: t('controlplan.cert.' + r.key) })]), '.')], t('common.save'));
        if (ok !== true) return;
        await plan.setInfo(ds.id, { project: { property: fields.property.value, caseNumber: fields.caseNumber.value, action: fields.action.value, applied: fields.applied.value, start: fields.start.value, end: fields.end.value,
          consultation: fields.consultation.value, adopted: fields.adopted.value, decision: fields.decision.value, committee: fields.committee.value }, organisation: people });
        // The process guide's step: the committee has set the plan in the start notice.
        if (fields.adopted.value && fields.adopted.value !== pr.adopted) D.require('data/process-guide').mark(ds.id, 'start', { ok: true }).catch((err) => D.log('process-guide', err));
        s.done = t('controlplan.facts.saved');
      });
      /**
       * *Dokument*: the plan as PDF or Word in one of the municipal column forms (docgen/control-plan-doc), from the copy the review let
       * go, the organisation's names included.
       */
      const makeDocument = () => work('doc', async () => {
        const docs = await D.ensure(['docgen'], () => D.require('docgen/documents'));
        const template = /** @type {any} */ (h('dm-select', { label: t('controlplan.doc.template'), 'data-control-doc-template': '' }));
        const templates = (await docs.list()).filter((d) => d.controlplan);
        template.options = templates.map((d) => ({ value: d.id, label: d.name }));
        template.value = templates[0] ? templates[0].id : '';
        const format = /** @type {any} */ (h('dm-select', { label: t('controlplan.doc.format'), 'data-control-doc-format': '' }));
        format.options = [{ value: 'pdf', label: 'PDF' }, { value: 'docx', label: 'Word (DOCX)' }];
        format.value = 'pdf';
        if ((await ask(ctx, t('controlplan.doc'), t('controlplan.doc.help'), [template, format], t('controlplan.doc.make'))) !== true) return;
        const out = await (await reviewer()).points(ctx, { points: s.points || [], organisation: (s.facts || {}).organisation || [] });
        if (!out) { s.done = t('controlplan.send.cancelled'); return; }
        const generate = D.require('docgen/generate');
        const doc = await docs.get(template.value);
        const made = await generate.generate(doc, ds.id, format.value, { points: out, organisation: out.organisation, filename: t('controlplan.file', { model: ds.name }) });
        ctx.services.files.download(made.blob, made.filename);
        s.done = t('controlplan.doc.saved', { name: made.filename });
      });
      /** *Ladda ned JSON*: the plan in the exchange format kontrollplan.json, checked against its schema, from the reviewed copy. */
      const downloadJson = () => work('json', async () => {
        const out = await (await reviewer()).points(ctx, { points: s.points || [], organisation: (s.facts || {}).organisation || [] });
        if (!out) { s.done = t('controlplan.send.cancelled'); return; }
        const cpdoc = await D.ensure(['docgen'], () => D.require('docgen/control-plan-doc'));
        const facts = Object.assign({}, s.facts || (await plan.info(ds.id)), { organisation: out.organisation || [] });
        const data = cpdoc.toJson(await datasets.get(ds.id), out, facts);
        const errors = cpdoc.validate(await cpdoc.schema(), data);
        if (errors.length) throw new Error(t('controlplan.json.invalid', { errors: errors.slice(0, 3).join('; ') }));
        const name = ctx.services.files.safeName(t('controlplan.file', { model: ds.name }), 'kontrollplan.json');
        ctx.services.files.download(new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }), name);
        s.done = t('controlplan.json.saved', { name });
      });
      /**
       * *Till telefonen* (KPL-8): the control points, notices and site visits as a field form for Dataspatium Mobil, from the copy the
       * review let go; the phone lists them by stage, a QR code on the site opens one, and a row is a verifikat with photos, offline.
       * The form waits in Enheter in Dela, as the other forms for the phone do.
       */
      const sendToPhone = () => work('phone', async () => {
        const out = await (await reviewer()).points(ctx, { points: (s.points || []).filter((p) => p.status !== 'void') });
        if (!out) { s.done = t('controlplan.send.cancelled'); return; }
        const collect = await D.ensure(['field'], () => D.require('data/field-collect'));
        const fieldForm = D.require('data/field-form');
        let table = (await phoneTables(ds.id))[0] || null;
        if (!table) table = await collect.createEmpty(t('controlplan.phone.table', { name: ds.name }), PHONE_COLUMNS, { source: { kind: 'field', format: 'control-plan', modelId: ds.id } });
        const stored = await collect.formFor(table.id);
        const label = (p) => [p.title, p.who].filter(Boolean).join(' – ');
        const config = {
          punkt: { label: t('controlplan.m.point'), required: true, options: out.map((p) => ({ value: p.guid, label: label(p) })) },
          resultat: { label: t('controlplan.field.result'), required: true, options: plan.RESULTS.map((r) => ({ value: r, label: t('controlplan.result.' + r) })) },
          matvarde: { label: t('controlplan.field.value') }, enhet: { label: t('controlplan.field.unit') },
          anmarkning: { label: t('controlplan.field.note'), long: true }, atgard: { label: t('controlplan.m.action'), long: true, description: t('controlplan.m.action.help') },
        };
        const form = Object.assign(stored, {
          title: t('controlplan.phone.form', { name: ds.name }), instructions: t('controlplan.phone.instructions'),
          photo: 'optional', maxPhotos: 5, position: 'optional',
          fields: stored.fields.map((f) => (config[f.name] ? Object.assign({}, f, { include: true }, config[f.name]) : f)),
          controlPlan: { modelId: ds.id, name: ds.name, points: out.map((p) => ({ guid: p.guid, kind: p.kind, kindLabel: p.kind === 'point' ? '' : t('controlplan.kind.' + p.kind), title: p.title, who: p.who, stage: p.stage, due: p.due,
            requirement: p.requirement, method: p.method ? (plan.METHODS.includes(p.method) ? t('controlplan.method.' + p.method) : p.method) : '' })) },
        });
        await collect.save(table.id, form);
        const compiled = await collect.compile(table.id, form);
        const pack = await fieldForm.packForm(compiled);
        store.set({ devicesPending: { name: pack.name, label: compiled.title, blob: pack.blob, kind: 'field-form' } });
        shell.log(t('controlplan.phone.sent', { name: compiled.title }), 'ok');
        store.set({ delaTab: 'devices' });
        shell.activate('dela');
      });
      /**
       * *Från telefonen*: the rows the phone sent back, each once, as verifikat with their photos as attachments; a failed check with
       * an action also a deviation.
       */
      const fromPhone = () => work('fromphone', async () => {
        const fieldForm = await D.ensure(['field'], () => D.require('data/field-form'));
        const dsFiles = D.require('data/dataset-files');
        const taken = await plan.phoneTaken(ds.id);
        const byGuid = new Map((s.points || []).map((p) => [p.guid, p]));
        const done = { rows: 0, deviations: 0, unknown: 0, photos: 0 };
        const ids = [];
        for (const table of await phoneTables(ds.id)) {
          const handle = await datasets.ensureOpen(table.id);
          const names = handle.columns.map((c) => c.name);
          const want = ['punkt', 'resultat', 'matvarde', 'enhet', 'anmarkning', 'atgard', fieldForm.ID_COLUMN, 'insamlad', 'insamlad_av', 'foto'];
          const cols = want.filter((c) => names.includes(c));
          const r = await handle.engine.exec(`select ${cols.map((c) => '"' + c + '"').join(', ')} from data`);
          const imagesId = handle.meta.field && handle.meta.field.imagesId;
          for (const values of r[0] ? r[0].values : []) {
            const row = Object.fromEntries(cols.map((c, i) => [c, values[i]]));
            const rowId = String(row[fieldForm.ID_COLUMN] || '');
            if (!rowId || taken.has(rowId)) continue;
            const point = byGuid.get(String(row.punkt || ''));
            if (!point) { done.unknown++; continue; }
            const files = [];
            for (const name of String(row.foto || '').split(';').map((x) => x.trim()).filter(Boolean)) {
              const got = imagesId ? ((await dsFiles.read(imagesId, name, 'original').catch(() => null)) || (await dsFiles.read(imagesId, name, 'preview').catch(() => null))) : null;
              if (got) { files.push({ name, type: got.type || 'image/jpeg', bytes: got.bytes }); done.photos++; }
            }
            const result = plan.RESULTS.includes(row.resultat) ? row.resultat : (point.kind === 'point' || point.kind === 'deviation' ? 'pass' : 'held');
            await plan.addVerification(ds.id, point.guid, { result, value: row.matvarde === null || row.matvarde === undefined ? '' : String(row.matvarde), unit: row.enhet || '', note: row.anmarkning || '', who: row.insamlad_av || '', date: String(row.insamlad || '').slice(0, 10), files });
            if (result === 'fail' && point.kind === 'point' && String(row.atgard || '').trim()) { await plan.addDeviation(ds.id, point.guid, { action: row.atgard, who: row.insamlad_av || '' }); done.deviations++; }
            ids.push(rowId); done.rows++;
          }
        }
        if (ids.length) await plan.markPhoneTaken(ds.id, ids);
        s.done = done.rows || done.unknown ? t('controlplan.phone.taken', { n: i18n.formatNumber(done.rows), photos: i18n.formatNumber(done.photos), deviations: i18n.formatNumber(done.deviations), unknown: i18n.formatNumber(done.unknown) }) : t('controlplan.phone.none');
      });
      /**
       * *QR-koder*: a page to print with one QR code per control point, notice and visit (the text `dataspatium-kp:<guid>`, nothing
       * else), each with its number and what is checked, from the copy the review let go; built with DOM calls, never from markup.
       */
      const qrSheet = () => work('qr', async () => {
        const out = await (await reviewer()).points(ctx, { points: (s.points || []).filter((p) => p.status !== 'void' && p.kind !== 'deviation') });
        if (!out) { s.done = t('controlplan.send.cancelled'); return; }
        const qr = await D.ensure(['dela'], () => D.require('ui/qr'));
        const files = D.require('platform/files');
        const doc = document.implementation.createHTMLDocument(t('controlplan.qr.title', { model: ds.name }));
        doc.documentElement.lang = i18n.language();
        const meta = doc.createElement('meta'); meta.setAttribute('charset', 'utf-8');
        const policy = doc.createElement('meta'); policy.setAttribute('http-equiv', 'Content-Security-Policy'); policy.setAttribute('content', D.require('platform/page-policy').policy()); doc.head.prepend(meta, policy);
        const style = doc.createElement('style');
        style.textContent = 'body{font-family:sans-serif;margin:12mm}section{display:inline-block;width:60mm;margin:0 6mm 8mm 0;vertical-align:top;break-inside:avoid}img{width:50mm;height:50mm}p{margin:2mm 0;font-size:10pt}';
        doc.head.appendChild(style);
        const h1 = doc.createElement('h1'); h1.textContent = t('controlplan.qr.title', { model: ds.name }); doc.body.appendChild(h1);
        let n = 0;
        for (const p of out) {
          const sec = doc.createElement('section'); sec.setAttribute('data-kp', p.guid);
          const img = doc.createElement('img');
          img.setAttribute('src', await files.blobToDataUrl(await qr.png('dataspatium-kp:' + p.guid, { scale: 6 })));
          img.setAttribute('alt', t('controlplan.qr.alt', { title: p.title }));
          const cap = doc.createElement('p'); cap.textContent = `${++n}. ${p.title}`;
          const sub = doc.createElement('p'); sub.textContent = [p.kind === 'point' ? '' : t('controlplan.kind.' + p.kind), p.stage, p.who].filter(Boolean).join(' · ');
          sec.append(img, cap, sub);
          doc.body.appendChild(sec);
        }
        const html = '<!doctype html>\n' + doc.documentElement.outerHTML;
        const name = ctx.services.files.safeName(t('controlplan.qr.file', { model: ds.name }), 'html');
        ctx.services.files.download(new Blob([html], { type: 'text/html;charset=utf-8' }), name);
        s.done = t('controlplan.qr.saved', { n: i18n.formatNumber(n), name });
      });
      const download = () => work('bcf', async () => {
        // What leaves goes through the review: the copies of the points, never the stored ones.
        const out = await (await reviewer()).points(ctx, { points: s.points || [] });
        if (!out) { s.done = t('controlplan.send.cancelled'); return; }
        const meta = await datasets.get(ds.id);
        const saved = await (await reviewer()).saveBcf(ctx, { project: ds.name, file: t('controlplan.file', { model: ds.name }), build: (author) => plan.toBcf(meta || ds, out, { author }) });
        if (!saved) { s.done = t('controlplan.send.cancelled'); return; }
        s.done = t('controlplan.bcf.saved', { n: i18n.formatNumber((s.points || []).length) });
      });
      async function ready() {
        // The OpenCDE family is the group 'cde' (src/boot.js), loaded on the person's press.
        await D.ensure(['cde']);
        const opencde = D.require('api/families/opencde');
        if (!s.connector) throw new Error(t('controlplan.err.noserver'));
        await signIn.ensure(s.connector.id, { opencde, connector: s.connector });
        if (!s.projects) s.projects = await opencde.projects(s.connector);
        if (!s.projectId || !s.projects.some((p) => p.project_id === s.projectId)) s.projectId = s.projects[0] ? s.projects[0].project_id : '';
        if (!s.projectId) throw new Error(t('controlplan.err.noproject'));
        // The role in the project on a server with Dataregium's control-plan extension (a performer reaches only its own points).
        const kpl = D.require('api/families/kpl');
        s.role = (await kpl.extension(s.connector)) ? await kpl.roleIn(s.connector, s.projectId) : '';
        return opencde;
      }
      const sendAll = () => work('send', async () => {
        const opencde = await ready();
        const project = (s.projects || []).find((p) => p.project_id === s.projectId);
        const out = await (await reviewer()).points(ctx, { points: s.points || [], server: s.connector.name, project: project ? project.name : s.projectId, organisation: (s.facts || {}).organisation || [] });
        if (!out) { s.done = t('controlplan.send.cancelled'); return; }
        const fromHere = cde.connectorId === s.connector.id && cde.projectId === s.projectId;
        const link = fromHere ? async (topic, ext) => {
          try { const file = await opencde.modelFile(s.connector, s.projectId, cde, bcfXml.headerOf(ds)[0]); await opencde.linkTopic(s.connector, s.projectId, topic, ext, file); } catch (err) { shell.log(t('issues.files.failed', { message: message(err) }), 'warn'); }
        } : undefined;
        const r = await plan.send(s.connector, s.projectId, ds.id, { link, points: out, organisation: out.organisation || [] });
        s.done = t('controlplan.sent', { created: i18n.formatNumber(r.created), updated: i18n.formatNumber(r.updated), same: i18n.formatNumber(r.same) }) + (r.comments ? ' ' + t('controlplan.sent.comments', { n: i18n.formatNumber(r.comments) }) : '')
          + (r.properties ? ' ' + t('controlplan.sent.properties', { n: i18n.formatNumber(r.properties) }) : '');
        shell.log(s.done, 'ok');
      });
      const pullAll = () => work('pull', async () => {
        await ready();
        const r = await plan.pull(s.connector, s.projectId, ds.id);
        s.done = t('controlplan.pulled', { changed: i18n.formatNumber(r.changed), missing: i18n.formatNumber(r.missing) })
          + (r.verified || r.failed || r.unsupported ? ' ' + t('controlplan.pulled.signatures', { valid: i18n.formatNumber(r.verified), failed: i18n.formatNumber(r.failed), unsupported: i18n.formatNumber(r.unsupported) }) : '')
          + (r.versions ? ' ' + t('controlplan.pulled.versions', { n: i18n.formatNumber(r.versions), valid: i18n.formatNumber(r.versionsValid || 0) }) : '');
        shell.log(s.done, 'ok');
      });
      /** *Pröva signaturerna*: the server's signatures a model named for its verifikat, fetched and checked (F266 d). */
      const checkSignatures = () => work('checksigs', async () => {
        const r = await plan.checkSignatures(ds.id);
        s.done = t('controlplan.signature.checked', { valid: i18n.formatNumber(r.verified), failed: i18n.formatNumber(r.failed), unsupported: i18n.formatNumber(r.unsupported), unreachable: i18n.formatNumber(r.unreachable) });
        shell.log(s.done, 'ok');
      });

      function verifLine(v) {
        const parts = [v.value ? `${v.value} ${v.unit}`.trim() : '', v.who, v.date, v.files.length ? t('controlplan.files.n', { n: i18n.formatNumber(v.files.length) }) : ''].filter(Boolean).join(' · ');
        // The server's signature as JWS (F266 d) first, then one kept from a server before Dataregium 0.6.0.
        const jws = v.server && v.server.jws;
        const sig = jws ? jws.state || 'signed' : v.server && v.server.signature ? ((v.server.verified && v.server.verified.state) || 'signed') : '';
        const by = jws ? (jws.author ? { who: jws.author, at: jws.signedAt || '' } : null) : v.server && v.server.verified && v.server.verified.user ? { who: v.server.verified.user, at: v.server.verified.signedAt || '' } : null;
        const SIG = { valid: 'ok', invalid: 'error', 'unknown-key': 'warn', unsupported: 'warn', signed: 'accent' };
        return h('li', { class: 'dm-row-wrap dm-xs', 'data-control-verif': v.guid }, h('dm-badge', { kind: v.result === 'fail' ? 'error' : 'ok', text: t('controlplan.result.' + v.result) }),
          sig ? h('dm-badge', { kind: SIG[sig] || 'warn', 'data-control-signature': sig, 'data-control-jws': jws ? '' : null, text: t('controlplan.signature.' + sig), title: by ? t('controlplan.signature.by', by) : null }) : null,
          h('span', { class: 'dm-help', text: [parts, v.note].filter(Boolean).join(' – ') }));
      }
      /** Which cell says what a point lacks; the others stand in the column for what is to be looked at. */
      const CELL = { who: 'who', requirement: 'requirement' };
      /** A fault as a mark: the word in short, the whole sentence in its tip. */
      const mark = (f) => h('dm-badge', { kind: LEVEL[f.level], text: t(CELL[f.code] ? 'controlplan.mark.missing' : i18n.has('controlplan.mark.' + f.code) ? 'controlplan.mark.' + f.code : 'controlplan.level.' + f.level),
        title: t('controlplan.check.' + f.code, f.params || {}), 'data-control-check': f.code });
      const COLUMNS = ['title', 'who', 'stage', 'due', 'requirement', 'faults'];
      /** The points as a table (P-1257): one row each with its faults as marks, the rest folded under it, and boxes to change several at once. */
      function pointTable(points) {
        for (const g of Array.from(s.marked)) if (!points.some((p) => p.guid === g)) s.marked.delete(g);
        const all = /** @type {any} */ (h('input', { type: 'checkbox', 'aria-label': t('controlplan.mark.all'), 'data-tip': t('controlplan.mark.all'), 'data-control-mark-all': '', onchange: () => { s.marked = new Set(all.checked ? points.map((p) => p.guid) : []); render(); } }));
        all.checked = s.marked.size === points.length; all.indeterminate = s.marked.size > 0 && s.marked.size < points.length;
        return h('div', { class: 'dm-stack-xs' },
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: s.marked.size ? t('controlplan.several.n', { n: s.marked.size }) : t('controlplan.several'), icon: 'pencil', size: 'sm', disabled: !s.marked.size, title: t('controlplan.several.tip'), 'data-control-several': '', onClick: editSeveral })),
          h('div', { class: 'dm-control-scroll' }, h('table', { class: 'dm-table dm-small dm-control-table', 'data-control-list': '' },
            h('thead', null, h('tr', null, h('th', { scope: 'col' }, all), COLUMNS.map((c) => h('th', { scope: 'col', text: t(c === 'faults' ? 'controlplan.mark.faults' : 'controlplan.field.' + c) })), h('th', { scope: 'col' }, h('span', { class: 'dm-sr-only', text: t('controlplan.mark.actions') })))),
            points.map(pointRow))));
      }
      /** *Ändra valda*: who, stage, day and requirement for the rows marked; what is left empty stays as it is. */
      const editSeveral = () => work('several', async () => {
        const chosen = (s.points || []).filter((p) => s.marked.has(p.guid)); if (!chosen.length) return;
        const fields = { who: input('who', ''), role: select('role', plan.ROLES, 'controlplan.role.', ''), stage: input('stage', ''), due: input('due', '', { type: 'date' }), requirement: input('requirement', '', { type: 'textarea', rows: '2' }) };
        if ((await ask(ctx, t('controlplan.several.n', { n: chosen.length }), t('controlplan.several.help'), [h('div', { class: 'dm-form-grid' }, fields.who, fields.role), h('div', { class: 'dm-form-grid' }, fields.stage, fields.due), fields.requirement], t('common.save'))) !== true) return;
        const given = Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, String(f.value || '').trim()]).filter(([, v]) => v));
        if (!Object.keys(given).length) { s.done = t('controlplan.several.none'); return; }
        for (const p of chosen) {
          const { requirement: _own, ...others } = given;
          // Only a control point has a requirement; a notice or a visit takes the rest.
          const values = p.kind === 'point' ? given : others;
          if (Object.keys(values).length) await plan.edit(ds.id, p.guid, values);
        }
        s.marked.clear();
        s.done = t('controlplan.several.done', { n: chosen.length });
      });
      function pointRow(p) {
        const status = /** @type {any} */ (h('dm-select', { 'aria-label': t('controlplan.status'), inline: true, 'data-control-status': p.guid }));
        status.options = plan.STATUSES.map((v) => ({ value: v, label: t('controlplan.status.' + v) }));
        status.value = p.status;
        status.addEventListener('change', () => work('status', () => plan.setStatus(ds.id, p.guid, status.value)));
        const point = p.related ? (s.points || []).find((x) => x.guid === p.related) : null;
        const sub = [p.who ? (p.role ? `${p.who} (${t('controlplan.role.' + p.role)})` : p.who) : '', p.method ? (plan.METHODS.includes(p.method) ? t('controlplan.method.' + p.method) : p.method) : '', p.stage, p.due, p.elements.length ? t('issues.elements.n', { n: i18n.formatNumber(p.elements.length) }) : '', p.server ? t('controlplan.onserver', { id: p.server.id || p.server.guid }) : ''].filter(Boolean).join(' · ');
        const findings = s.findings.filter((f) => f.guid === p.guid);
        const of = (cell) => findings.filter((f) => (CELL[f.code] || 'faults') === cell).map(mark);
        const open = s.open.has(p.guid);
        const box = h('input', { type: 'checkbox', checked: s.marked.has(p.guid) ? true : null, 'aria-label': t('controlplan.mark.one', { title: p.title }), 'data-control-mark': p.guid, onchange: (ev) => { if (ev.target.checked) s.marked.add(p.guid); else s.marked.delete(p.guid); render(); } });
        const more = h('tr', { 'data-control-more': '', hidden: open ? null : '' }, h('td', null), h('td', { colspan: String(COLUMNS.length + 1) }, h('div', { class: 'dm-stack-xs' },
          point ? h('p', { class: 'dm-help dm-xs', text: t('controlplan.deviationof', { title: point.title }) }) : null,
          p.properties.length ? h('p', { class: 'dm-help dm-xs', 'data-control-props': '', text: t('controlplan.properties.list', { list: p.properties.join(', ') }) }) : null,
          p.wasteRef ? h('p', { class: 'dm-help dm-xs', 'data-control-wastecode': p.wasteRef.code, text: t('controlplan.waste.codeline', { code: codeText(p.wasteRef.code) }) }) : null,
          p.requirementText ? h('p', { class: 'dm-help dm-xs dm-pre-wrap', 'data-control-reqtext': '', text: p.requirementText.length > 400 ? p.requirementText.slice(0, 399) + '…' : p.requirementText }) : null,
          p.requirementRef ? sourceLine(p.requirementRef) : null,
          p.action ? h('p', { class: 'dm-small', text: t('controlplan.bcf.action', { text: p.action }) }) : null,
          sub ? h('p', { class: 'dm-help dm-xs', text: sub }) : null,
          p.taskRef ? h('p', { class: 'dm-help dm-xs', 'data-control-task': p.taskRef.guid, text: t('controlplan.due.follows.' + p.taskRef.at, { task: p.taskRef.name || t('controlplan.due.unnamed'), n: (p.taskRef.days > 0 ? '+' : '') + i18n.formatNumber(p.taskRef.days) }) }) : null,
          p.verifications.length ? h('ul', { class: 'dm-control-list dm-stack-xs' }, p.verifications.map(verifLine)) : null,
          h('div', { class: 'dm-row-wrap' }, status,
            ui.button({ label: t('controlplan.due'), icon: 'history', size: 'sm', variant: 'ghost', title: t('controlplan.due.hint'), 'data-control-setdue': p.guid, onClick: () => editDue(p) }),
            p.kind === 'point' && inSweden() ? ui.button({ label: t('bfs.button'), icon: 'book-open', size: 'sm', variant: 'ghost', title: t('bfs.button.hint'), 'data-control-bfs': p.guid, onClick: () => pickRequirement(p) }) : null,
            p.kind === 'point' ? ui.button({ label: t('controlplan.deviation'), icon: 'triangle-alert', size: 'sm', variant: 'ghost', title: t('controlplan.deviation.hint'), 'data-control-deviation': p.guid, onClick: () => addDeviation(p) }) : null,
            p.elements.length || p.viewpoint ? ui.button({ label: t('controlplan.show'), icon: 'box', size: 'sm', variant: 'ghost', title: t('controlplan.show.hint'), 'data-control-show': p.guid, onClick: () => openInModel(p) }) : null,
            ui.button({ label: t('common.delete'), icon: 'trash-2', size: 'sm', variant: 'ghost', 'icon-only': true, title: t('controlplan.remove.hint'), 'data-control-remove': p.guid, onClick: () => work('remove', () => plan.remove(ds.id, p.guid)) })))));
        return h('tbody', { 'data-control-point': p.guid, 'data-control-kind': p.kind },
          h('tr', null, h('td', null, box),
            h('td', null, h('div', { class: 'dm-row-wrap' }, p.kind !== 'point' ? h('dm-badge', { kind: 'accent', text: t('controlplan.kind.' + p.kind) }) : null, h('dm-badge', Object.assign({ text: t('controlplan.status.' + p.status) }, BADGE[p.status] ? { kind: BADGE[p.status] } : {})), h('strong', { text: p.title }))),
            h('td', null, p.who, of('who')), h('td', { text: p.stage || '' }), h('td', null, h('div', { class: 'dm-row-wrap' }, p.due || '', dueBadge(p))), h('td', null, p.requirement, of('requirement')), h('td', null, h('div', { class: 'dm-row-wrap' }, of('faults'))),
            h('td', null, h('div', { class: 'dm-row' },
              ui.button({ label: t('controlplan.verify'), icon: 'circle-check', size: 'sm', variant: 'ghost', 'icon-only': true, title: t('controlplan.verify.hint'), 'data-control-verify': p.guid, onClick: () => verify(p) }),
              ui.button({ label: t('common.edit'), icon: 'pencil', size: 'sm', variant: 'ghost', 'icon-only': true, title: t('controlplan.edit.hint'), 'data-control-edit': p.guid, onClick: () => editRow(p) }),
              ui.button({ label: t('controlplan.more'), icon: open ? 'chevron-down' : 'chevron-right', size: 'sm', variant: 'ghost', 'icon-only': true, title: t('controlplan.more.tip'), 'aria-expanded': String(open), 'data-control-open': p.guid, onClick: () => { if (open) s.open.delete(p.guid); else s.open.add(p.guid); render(); } })))),
          more);
      }
      /** The server and its project; neither is changed while something is sent or read, which goes on with them (P-2239). */
      function serverRow() {
        if (!s.connectors.length) return h('p', { class: 'dm-help dm-xs', text: t('controlplan.server.none') });
        const nodes = [];
        if (s.connectors.length > 1) {
          const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('issues.source'), inline: true, disabled: s.busy ? '' : null }));
          sel.options = s.connectors.map((c) => ({ value: c.id, label: c.name }));
          sel.value = s.connector ? s.connector.id : '';
          sel.addEventListener('change', () => { s.connector = s.connectors.find((c) => c.id === sel.value) || null; s.projects = null; s.role = ''; render(); });
          nodes.push(sel);
        }
        if (s.projects && s.projects.length > 1) {
          const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('opencde.project'), inline: true, disabled: s.busy ? '' : null }));
          sel.options = s.projects.map((p) => ({ value: p.project_id, label: p.name }));
          sel.value = s.projectId;
          sel.addEventListener('change', () => { s.projectId = sel.value; s.role = ''; render(); });
          nodes.push(sel);
        }
        const none = !(s.points && s.points.length);
        nodes.push(ui.button({ label: t('controlplan.send'), icon: 'upload', size: 'sm', loading: s.busy === 'send', disabled: none, title: t('controlplan.send.hint', { name: s.connector ? s.connector.name : '' }), 'data-control-send': '', onClick: signIn.onPress(s.connector ? s.connector.id : '', sendAll) }),
          ui.button({ label: t('controlplan.pull'), icon: 'refresh-cw', size: 'sm', variant: 'ghost', loading: s.busy === 'pull', disabled: none || !(s.points || []).some((p) => p.server), title: t('controlplan.pull.hint'), 'data-control-pull': '', onClick: signIn.onPress(s.connector ? s.connector.id : '', pullAll) }));
        if (s.role) nodes.push(h('dm-badge', { kind: 'accent', 'data-control-role': s.role, text: t('controlplan.server.role', { role: t('controlplan.server.role.' + s.role) }) }));
        return h('div', { class: 'dm-row-wrap' }, ...nodes);
      }
      function factsLine() {
        const f = s.facts;
        if (!f || !inSweden()) return null;
        const pr = f.project;
        const wording = plan.wordingOf(pr);
        const text = [pr.property, pr.caseNumber ? t('controlplan.case', { n: pr.caseNumber }) : '', pr.action, wording ? t('controlplan.wording.' + wording) : t('controlplan.wording.unknown'), f.organisation.length ? t('controlplan.people.n', { n: i18n.formatNumber(f.organisation.length) }) : ''].filter(Boolean).join(' · ');
        return h('div', { class: 'dm-row-wrap', 'data-control-facts': '' }, h('span', { class: 'dm-help dm-small', text }),
          ui.button({ label: t('controlplan.risk'), icon: 'triangle-alert', size: 'sm', variant: 'ghost', title: t('controlplan.risk.hint'), 'data-control-risk': '', onClick: assessRisk }),
          ui.button({ label: t('controlplan.facts'), icon: 'building-2', size: 'sm', variant: 'ghost', title: t('controlplan.facts.hint'), 'data-control-facts-edit': '', onClick: editFacts }));
      }
      function checksBlock() {
        const plain = s.findings.filter((f) => !f.guid);
        if (!plain.length) return null;
        return h('div', { class: 'dm-stack-xs', 'data-control-checks': '' }, h('h4', { text: t('controlplan.checks') }),
          h('ul', { class: 'dm-control-list dm-stack-xs' }, plain.map((f) => h('li', { class: 'dm-row dm-small', 'data-control-check': f.code }, h('dm-badge', { kind: LEVEL[f.level], text: t('controlplan.level.' + f.level) }), h('span', { text: t('controlplan.check.' + f.code, f.params || {}) })))));
      }
      /** Draws the card shown now, also when the work was started from the one before it. */
      function render() { const now = shown.get(ds.id); if (now && now.s === s && now.render !== paint) now.render(); paint(); }
      function paint() {
        const points = s.points || [];
        const near = { overdue: 0, today: 0, soon: 0 };
        for (const p of points) { const { state } = controlDue.stateOf(p); if (state in near) near[state]++; }
        const counts = plan.STATUSES.map((v) => [v, points.filter((p) => p.status === v).length]).filter((x) => x[1]);
        replace(el,
          h('h3', { text: t('controlplan.title') }),
          h('p', { class: 'dm-help', text: t('controlplan.help') }),
          s.points === null ? h('dm-progress', { indeterminate: true }) : null,
          factsLine(),
          checksBlock(),
          s.points && !points.length ? h('p', { class: 'dm-help dm-small', 'data-control-empty': '', text: t('controlplan.none') }) : null,
          counts.length ? h('div', { class: 'dm-row-wrap' }, counts.map(([v, n]) => h('dm-badge', Object.assign({ text: `${t('controlplan.status.' + v)}: ${i18n.formatNumber(n)}` }, BADGE[v] ? { kind: BADGE[v] } : {})))) : null,
          near.overdue + near.today + near.soon ? h('p', { class: near.overdue ? 'dm-error dm-small' : 'dm-help dm-small', 'data-control-near': '', text: t('controlplan.due.summary', { overdue: i18n.formatNumber(near.overdue), near: i18n.formatNumber(near.today + near.soon) }) }) : null,
          s.ovk ? h('div', { class: 'dm-row-wrap', 'data-control-ovk': '' }, h('span', { class: 'dm-help dm-small', text: t('ovk.plan.suggest', { title: s.ovk.title }) }),
            ui.button({ label: t('ovk.plan.add'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('ovk.plan.add.tip'), 'data-control-ovk-add': '', onClick: addOvk })) : null,
          points.length ? pointTable(points) : null,
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t('controlplan.new.open'), icon: 'square-check', size: 'sm', title: t('controlplan.new.open.hint'), 'data-control-new': '', onClick: () => { D.require('data/open-in').open({ store: store, shell: ctx.shell }, ds.id); ui.toast.show(t('controlplan.new.how', { menu: t('model.group.review') }), { kind: 'info' }); } }),
            ui.button({ label: t('controlplan.ids'), icon: 'list-checks', size: 'sm', variant: 'ghost', title: t('controlplan.ids.hint'), 'data-control-ids': '', onClick: pointsFromIds }),
            points.some((p) => p.idsRef) ? ui.button({ label: t('controlplan.ids.verify'), icon: 'circle-check', size: 'sm', variant: 'ghost', title: t('controlplan.ids.verify.hint'), 'data-control-ids-verify': '', onClick: verifyIds }) : null,
            points.some((p) => p.taskRef) ? ui.button({ label: t('controlplan.due.follow'), icon: 'history', size: 'sm', variant: 'ghost', loading: s.busy === 'follow', title: t('controlplan.due.follow.hint'), 'data-control-follow': '', onClick: followSchedule }) : null,
            ...(!inSweden() ? [] : [ui.button({ label: t('controlplan.waste'), icon: 'package', size: 'sm', variant: 'ghost', title: t('controlplan.waste.hint'), 'data-control-waste': '', onClick: wastePlan }),
            ui.button({ label: t('controlplan.new.notice'), icon: 'file-output', size: 'sm', variant: 'ghost', title: t('controlplan.new.notice.hint'), 'data-control-add': 'notice', onClick: () => addRow('notice') }),
            ui.button({ label: t('controlplan.new.visit'), icon: 'map-pin', size: 'sm', variant: 'ghost', title: t('controlplan.new.visit.hint'), 'data-control-add': 'visit', onClick: () => addRow('visit') })]),
            ui.button({ label: t('controlplan.fromifc'), icon: 'box', size: 'sm', variant: 'ghost', loading: s.busy === 'fromifc', title: t('controlplan.fromifc.hint'), 'data-control-fromifc': '', onClick: fromModel }),
            points.some((p) => p.verifications.some((v) => v.server && v.server.jws && !v.server.connectorId)) ? ui.button({ label: t('controlplan.signature.check'), icon: 'circle-check', size: 'sm', variant: 'ghost', loading: s.busy === 'checksigs', title: t('controlplan.signature.check.hint'), 'data-control-checksigs': '', onClick: checkSignatures }) : null,
            points.some((p) => p.verifications.some((v) => (v.remote || []).length)) ? ui.button({ label: t('controlplan.files.fetch'), icon: 'download', size: 'sm', variant: 'ghost', loading: s.busy === 'fetchfiles', title: t('controlplan.files.fetch.hint'), 'data-control-fetchfiles': '', onClick: fetchFiles }) : null,
            ds.source && ds.source.cde && ds.source.cde.documentId ? ui.button({ label: t('controlplan.sendmodel'), icon: 'upload', size: 'sm', variant: 'ghost', loading: s.busy === 'sendmodel', disabled: !points.length, title: t('controlplan.sendmodel.hint'), 'data-control-sendmodel': '', onClick: sendWithModel }) : null,
            ui.button({ label: t('controlplan.bcf'), icon: 'download', size: 'sm', variant: 'ghost', loading: s.busy === 'bcf', disabled: !points.length, title: t('controlplan.bcf.hint'), 'data-control-bcf': '', onClick: download }),
            !inSweden() ? null : ui.button({ label: t('controlplan.doc'), icon: 'file-text', size: 'sm', variant: 'ghost', loading: s.busy === 'doc', disabled: !points.length, title: t('controlplan.doc.hint'), 'data-control-doc': '', onClick: makeDocument }),
            ui.button({ label: t('controlplan.phone'), icon: 'smartphone', size: 'sm', variant: 'ghost', loading: s.busy === 'phone', disabled: !points.length, title: t('controlplan.phone.hint'), 'data-control-phone': '', onClick: sendToPhone }),
            ui.button({ label: t('controlplan.phone.back'), icon: 'download', size: 'sm', variant: 'ghost', loading: s.busy === 'fromphone', disabled: !points.length, title: t('controlplan.phone.back.hint'), 'data-control-fromphone': '', onClick: fromPhone }),
            ui.button({ label: t('controlplan.qr'), icon: 'qr-code', size: 'sm', variant: 'ghost', loading: s.busy === 'qr', disabled: !points.length, title: t('controlplan.qr.hint'), 'data-control-qr': '', onClick: qrSheet }),
            ui.button({ label: t('controlplan.json'), icon: 'file-json', size: 'sm', variant: 'ghost', loading: s.busy === 'json', disabled: !points.length, title: t('controlplan.json.hint'), 'data-control-json': '', onClick: downloadJson })),
          serverRow(),
          // In sight wherever in the card the person is (J141).
          s.error || s.done ? h('div', { class: 'dm-card-said dm-stack-xs', role: 'status' }, s.error ? h('p', { class: 'dm-error dm-small', text: s.error }) : null, consentWay.button(s.error, () => s.again()),
            s.done ? h('p', { class: 'dm-success dm-small', 'data-control-done': '', text: s.done }) : null) : null);
      }
      el.refresh = refresh;
      shown.set(ds.id, { s, el, render: paint });
      paint();
      refresh().catch(fail);
      return el;
    }

    /**
     * The building committee's checklist (KPL-12) for a control plan received as `kontrollplan.json` (io/importers/kontrollplan): the
     * questions of Boverket's checklist for reviewing a proposed control plan, each answered from the plan, with the points that lack
     * something named. It reads the table and what came with it; nothing is fetched or sent.
     * @param {any} ctx @param {any} ds the received plan's table
     */
    function committeeCard(ctx, ds) {
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'committee' });
      const planFacts = (ds.source && ds.source.plan) || {};
      (async () => {
        const engine = (await datasets.ensureOpen(ds.id)).engine;
        const r = await engine.exec('select sort, vad, egenskapskrav, krav, metod, vem, roll, skede, datum, dokumentation, status from data order by nr');
        const items = (r[0] ? r[0].values : []).map((v) => ({ kind: v[0], title: v[1] || '', properties: v[2] ? String(v[2]).split(/\s*,\s*/).map(Number).filter(Boolean) : [], requirement: v[3], method: v[4], who: v[5], role: v[6], stage: v[7], due: v[8], documentation: v[9], status: v[10] }));
        const points = items.filter((x) => x.kind === 'point' && x.status !== 'void');
        const checks = Array.isArray(planFacts.checks) ? planFacts.checks : [];
        const unmet = (x) => (x.properties.length ? x.properties.some((n) => n < 1 || n > 11) : !plan.preserves(x.requirement));
        const lacking = (test) => points.filter(test).map((x) => x.title);
        const rows = [
          { key: 'risk', ok: !checks.some((c) => c.code === 'risk.none'), list: [] },
          { key: 'properties', ok: !lacking(unmet).length, list: lacking(unmet) },
          { key: 'what', ok: points.length > 0, list: [] },
          { key: 'requirement', ok: !lacking((x) => !x.requirement).length, list: lacking((x) => !x.requirement) },
          { key: 'who', ok: !lacking((x) => !x.who || !x.role).length, list: lacking((x) => !x.who || !x.role) },
          { key: 'how', ok: !lacking((x) => !x.method).length, list: lacking((x) => !x.method) },
          { key: 'when', ok: !lacking((x) => !x.stage && !x.due).length, list: lacking((x) => !x.stage && !x.due) },
          { key: 'documentation', ok: !lacking((x) => !x.documentation).length, list: lacking((x) => !x.documentation) },
          { key: 'notices', ok: items.some((x) => x.kind === 'notice'), list: [] },
          { key: 'visits', ok: items.some((x) => x.kind === 'visit'), list: [] },
          { key: 'kanamed', ok: !checks.some((c) => c.code === 'noka'), list: [] },
          { key: 'expert', ask: true, ok: !checks.some((c) => c.code === 'expert.own' || c.code === 'expert.tied'), list: [] },
          { key: 'ka', ask: true, ok: !checks.some((c) => c.code === 'ka.own' || c.code === 'ka.designer'), list: [] },
        ];
        const open = items.filter((x) => x.kind === 'deviation' && !['fixed', 'void'].includes(x.status)).length;
        const pr = planFacts.project || {};
        replace(el,
          h('h3', { text: t('controlplan.committee.title') }),
          h('p', { class: 'dm-help', text: t('controlplan.committee.help') }),
          h('p', { class: 'dm-small', 'data-committee-facts': '', text: [pr.property, pr.caseNumber ? t('controlplan.case', { n: pr.caseNumber }) : '', pr.action, planFacts.wording ? t('controlplan.wording.' + planFacts.wording) : ''].filter(Boolean).join(' · ') }),
          h('ul', { class: 'dm-control-list dm-stack-xs' }, rows.map((x) => h('li', { class: 'dm-stack-xs', 'data-committee-check': x.key, 'data-committee-ok': String(x.ok) },
            h('div', { class: 'dm-row' }, h('dm-badge', { kind: x.ok ? 'ok' : x.ask ? 'warn' : 'error', text: t(x.ok ? 'controlplan.committee.ok' : x.ask ? 'controlplan.committee.ask' : 'controlplan.committee.lacks') }), h('span', { text: t('controlplan.committee.q.' + x.key) })),
            x.list.length ? h('p', { class: 'dm-help dm-xs', text: x.list.slice(0, 12).join('; ') + (x.list.length > 12 ? ' …' : '') }) : null))),
          h('p', { class: 'dm-help dm-small', 'data-committee-deviations': '', text: t('controlplan.committee.deviations', { n: i18n.formatNumber(open) }) }));
      })().catch((err) => replace(el, h('p', { class: 'dm-error dm-small', text: message(err) })));
      return el;
    }

    return { committeeCard, newPoint, card, rowFields, viewpointOf, guidsOf, idsOf };
  });
})();
