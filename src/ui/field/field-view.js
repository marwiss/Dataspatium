// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Insamling i fält in Inhämta, a part of the source Mobilen (ui/field/mobile-source): choose a dataset (or start an empty one),
 * decide which columns the phone asks for, with labels, choices, position and photos, and send the form to Dataspatium Mobil.
 * The form is kept in the dataset. What leaves the computer is shown first: columns, labels, choices and rules, never rows.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/field/field-view', ['ui/base', 'data/datasets', 'data/field-collect'], (base, datasets, collect) => {
    const { h, t, i18n, replace } = base;
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    const MAX_CHOICES = 200;

    /** Choices as the user edits them: one per line, "code = label" or just the value. */
    function optionsText(options) {
      return (options || []).map((o) => (String(o.label) === String(o.value) || o.label === undefined ? String(o.value) : `${o.value} = ${o.label}`)).join('\n');
    }
    /** @param {string} text @param {string} type */
    function parseOptions(text, type) {
      const numeric = type === 'integer' || type === 'number';
      return String(text || '').split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
        const at = line.indexOf('=');
        const value = (at > 0 ? line.slice(0, at) : line).trim();
        const label = (at > 0 ? line.slice(at + 1) : line).trim();
        const n = Number(value.replace(',', '.'));
        return { value: numeric && Number.isFinite(n) ? n : value, label };
      });
    }

    /**
     * @param {any} ctx the mode context
     * @param {{embedded?: boolean, onSend?: () => void}} [options] embedded: drawn under the heading of the view it is part of;
     *   onSend: called once the reviewed form waits for the phone in `devicesPending` (else Enheter in Dela opens)
     */
    function create(ctx, options = {}) {
      const { ui, store, shell, services } = ctx;
      const s = { id: null, form: null };
      let slots = null; let seq = 0; let saveTimer = 0;
      const fail = (err) => { const m = String((err && err.message) || err); shell.log(m, 'error'); ui.toast.show(m, { kind: 'error' }); };
      const tables = () => store.get().datasets.filter((d) => !d.kind || d.kind === 'table');

      /** @param {{center: HTMLElement, right: HTMLElement}} target */
      function render(target) {
        slots = target;
        if (!s.id) { const selected = store.get().selectedId; if (tables().some((d) => d.id === selected)) s.id = selected; }
        return draw();
      }
      async function flush() {
        clearTimeout(saveTimer); saveTimer = 0;
        if (s.id && s.form) await collect.save(s.id, s.form);
      }
      function destroy() { seq++; slots = null; if (saveTimer) flush().catch(fail); }
      /** The form is saved shortly after each change, so nothing is lost when the view is left. */
      function touch() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { flush().catch(fail); }, 500); }

      async function choose(id) {
        if (saveTimer) await flush();
        s.id = id || null; s.form = null;
        await draw();
      }
      async function draw() {
        if (!slots) return;
        const my = ++seq;
        const list = tables();
        if (s.id && !list.some((d) => d.id === s.id)) { s.id = null; s.form = null; }
        if (s.id && !s.form) s.form = await collect.formFor(s.id);
        const right = await inspector();
        if (my !== seq || !slots) return;
        const head = options.embedded ? null : h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('smartphone', 20), t('field.title')));
        const pick = /** @type {any} */ (h('dm-select', { label: t('field.dataset') }));
        pick.options = [{ value: '', label: t('field.dataset.choose') }].concat(list.map((d) => ({ value: d.id, label: d.name })));
        pick.value = s.id || '';
        pick.addEventListener('change', () => { choose(pick.value).catch(fail); });
        const top = h('div', { class: 'dm-row-wrap' }, h('div', { class: 'dm-grow' }, pick), ui.button({ label: t('field.new.dataset'), icon: 'plus', title: t('field.new.dataset.hint'), onClick: () => newDataset().catch(fail) }));
        const body = s.form ? editor() : h('dm-empty-state', { icon: 'smartphone', heading: t('field.empty'), text: t('field.empty.hint') });
        replace(slots.center, head, h('p', { class: 'dm-help', text: t('field.about') }), top, body);
        D.require('ui/pane-sections').render(slots.right, 'pane.right.inhamta', right);
      }

      // ---- a new, empty dataset ---------------------------------------------------------------------------------
      async function newDataset() {
        const name = /** @type {any} */ (h('dm-input', { label: t('field.new.name') }));
        const columns = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '7', mono: true, label: t('field.new.columns'), help: t('field.new.columns.help', { types: ['text', 'integer', 'number', 'date', 'boolean'].map((x) => t('type.' + x).toLowerCase()).join(', ') }) }));
        const ok = await ui.dialog.open({ title: t('field.new.dataset'), help: 'insamling#formuläret', body: h('div', { class: 'dm-stack' }, name, columns), actions: [{ label: t('common.cancel'), value: false }, { label: t('field.new.create'), variant: 'primary', value: true, primary: true }] });
        if (ok !== true) return;
        const meta = await collect.createEmpty(name.value.trim() || t('field.new.default'), columns.value);
        s.id = meta.id; s.form = null;
        store.set({ selectedId: meta.id });
        await draw();
      }

      // ---- the form ---------------------------------------------------------------------------------------------
      function textInput(key, value, onChange, attrs = {}) {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label: t(key) }, attrs)));
        input.value = value === undefined || value === null ? '' : value;
        input.addEventListener('input', () => { onChange(input.value); touch(); });
        return input;
      }
      function choice(key, values, value, onChange, labelOf) {
        const sel = /** @type {any} */ (h('dm-select', { label: t(key) }));
        sel.options = values.map((v) => ({ value: String(v), label: labelOf(v) }));
        sel.value = String(value);
        sel.addEventListener('change', () => { onChange(sel.value); touch(); });
        return sel;
      }
      function toggle(key, on, onChange) {
        const sw = /** @type {any} */ (h('dm-switch', { label: t(key) }));
        sw.checked = !!on;
        sw.addEventListener('change', () => { onChange(sw.checked); touch(); });
        return sw;
      }
      /** The values in a column as choices: only on request, and shown in the box before anything is sent. */
      async function fillChoices(field, box) {
        const handle = await datasets.ensureOpen(s.id);
        const res = await handle.engine.exec(`select distinct ${q(field.name)} from data where ${q(field.name)} is not null and cast(${q(field.name)} as text) != '' order by 1 limit ${MAX_CHOICES + 1}`);
        const values = res[0] ? res[0].values.map((r) => r[0]) : [];
        if (!values.length) { ui.toast.show(t('field.field.choices.none'), { kind: 'info' }); return; }
        if (values.length > MAX_CHOICES) ui.toast.show(t('field.field.choices.many', { n: MAX_CHOICES }), { kind: 'warn' });
        field.options = values.slice(0, MAX_CHOICES).map((v) => ({ value: v, label: String(v) }));
        box.value = optionsText(field.options);
        touch();
      }
      function fieldRow(field) {
        const details = h('div', { class: 'dm-stack-sm' });
        details.hidden = field.include === false;
        const include = /** @type {any} */ (h('dm-switch', { label: field.name }));
        include.checked = field.include !== false;
        include.addEventListener('change', () => { field.include = include.checked; details.hidden = !include.checked; touch(); });
        const box = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', mono: true, label: t('field.field.choices'), help: t('field.field.choices.help') }));
        box.value = optionsText(field.options);
        box.addEventListener('input', () => { field.options = parseOptions(box.value, field.type); touch(); });
        details.append(
          textInput('field.field.label', field.label, (v) => { field.label = v.trim() || field.name; }),
          h('div', { class: 'dm-row-wrap' },
            toggle('field.field.required', field.required, (v) => { field.required = v; }),
            toggle('field.field.sticky', field.sticky, (v) => { field.sticky = v; }),
            field.type === 'text' ? toggle('field.field.long', field.long, (v) => { field.long = v; }) : null),
          field.type === 'boolean' ? h('span') : h('details', { class: 'dm-more' }, h('summary', { text: t('field.field.choices') }),
            h('div', { class: 'dm-stack-sm' }, box, h('div', null, ui.button({ label: t('field.field.fill'), icon: 'list', size: 'sm', title: t('field.field.fill.hint'), onClick: () => fillChoices(field, box).catch(fail) })))));
        return h('div', { class: 'dm-card dm-stack-sm dm-field-row', 'data-field': field.name },
          h('div', { class: 'dm-row' }, h('div', { class: 'dm-grow' }, include), h('dm-badge', { text: t('type.' + field.type) })), details);
      }
      function editor() {
        const form = s.form;
        // Only a form with photos can take a photo's time.
        const photoTime = h('div', { class: 'dm-stack-xs', 'data-form-phototime': '', hidden: form.photo === 'off' ? '' : null },
          toggle('field.form.phototime', form.photoTime, (v) => { form.photoTime = v; }), h('p', { class: 'dm-help dm-xs', text: t('field.form.phototime.help') }));
        const settings = h('div', { class: 'dm-card dm-stack-sm' },
          textInput('field.form.title', form.title, (v) => { form.title = v.trim() || form.datasetName; }),
          textInput('field.form.instructions', form.instructions, (v) => { form.instructions = v; }, { type: 'textarea', rows: '2', help: t('field.form.instructions.help') }),
          h('div', { class: 'dm-row-wrap' },
            choice('field.form.position', ['off', 'optional', 'required'], form.position, (v) => { form.position = v; }, (v) => t('field.level.' + v)),
            choice('field.form.photo', ['off', 'optional', 'required'], form.photo, (v) => { form.photo = v; photoTime.hidden = v === 'off'; }, (v) => t('field.level.' + v))),
          h('details', { class: 'dm-more' }, h('summary', { text: t('common.more') }),
            toggle('field.form.prefill', form.prefill, (v) => { form.prefill = v; }),
            h('p', { class: 'dm-help dm-xs', text: t('field.form.prefill.help') }),
            photoTime,
            h('div', { class: 'dm-row-wrap' },
              choice('field.form.size', [2048, 1280, 0], form.photoMaxSide === undefined ? 2048 : form.photoMaxSide, (v) => { form.photoMaxSide = Number(v); }, (v) => t('field.size.' + v)),
              textInput('field.form.max', form.maxPhotos, (v) => { const n = Number(v); form.maxPhotos = Number.isInteger(n) && n > 0 ? Math.min(n, 20) : 5; }, { type: 'number', min: '1', max: '20' }))));
        const actions = h('div', { class: 'dm-row-wrap' },
          ui.button({ label: t('field.send.phone'), icon: 'smartphone', variant: 'primary', title: t('field.send.phone.hint'), onClick: () => sendToPhone().catch(fail) }),
          ui.button({ label: t('field.save.file'), icon: 'download', title: t('field.save.file.hint'), onClick: () => saveFile().catch(fail) }));
        return h('div', { class: 'dm-stack' }, settings, h('h4', { text: t('field.fields') }), form.fields.map(fieldRow), actions);
      }

      // ---- what leaves the computer ---------------------------------------------------------------------------
      /** Everything in the form the user is about to send. @returns {Promise<any|null>} the package, or null when cancelled */
      async function review() {
        if (!s.form.fields.some((f) => f.include !== false)) { ui.toast.show(t('field.err.nofields'), { kind: 'warn' }); return null; }
        // Read only: the dataset is touched when the person has gone on (K38).
        const seen = await collect.look(s.id, s.form); const compiled = seen.form;
        const leave = new Set(seen.personal.filter((p) => p.start === 'drop').map((p) => p.column));
        const asked = seen.rows ? seen.personal.map((p) => {
          const sel = /** @type {any} */ (h('dm-select', { label: p.kind === 'text' ? t('review.part.text', { column: p.column, n: i18n.formatNumber(p.n) }) : `${t('review.kind.' + p.kind)}: ${p.column}`, 'data-field-personal': p.column }));
          sel.options = [{ value: 'drop', label: t('field.review.leave') }, { value: 'keep', label: t('review.choice.keep') }]; sel.value = p.start;
          sel.addEventListener('change', () => { if (sel.value === 'keep') leave.delete(p.column); else leave.add(p.column); });
          return sel;
        }) : [];
        const n = i18n.formatNumber;
        const choices = compiled.fields.filter((f) => f.options && f.options.length);
        const body = h('div', { class: 'dm-stack' },
          h('p', { 'data-field-rows': String(seen.rows), text: !seen.rows ? t('field.review.text') : t(seen.rows < seen.total ? 'field.review.rows.some' : 'field.review.rows', { n: n(seen.rows), total: n(seen.total) }) + (seen.positions ? ' ' + t('field.review.rows.positions') : '') }),
          h('ul', null, compiled.fields.map((f) => h('li', { text: f.label === f.name ? f.name : `${f.label} (${f.name})` }))),
          choices.length ? h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-help', text: t('field.review.choices') }), h('ul', null, choices.map((f) => h('li', { class: 'dm-help', text: `${f.label}: ${f.options.map((o) => o.label).join(', ')}` })))) : null,
          compiled.rules.length ? h('p', { class: 'dm-help', text: t('field.review.rules', { n: i18n.formatNumber(compiled.rules.length) }) }) : null,
          asked.length ? h('div', { class: 'dm-stack-sm' }, h('h4', { text: t('field.review.personal') }), h('p', { class: 'dm-help dm-small', text: t('field.review.personal.help') }), asked) : null,
          seen.adds.length ? h('p', { class: 'dm-help', 'data-field-adds': seen.adds.join(' '), text: t('field.review.adds', { n: seen.adds.length, names: seen.adds.join(', ') }) }) : null);
        const ok = await ui.dialog.open({ title: t('field.review.title'), help: 'insamling#formuläret', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('field.review.go'), variant: 'primary', value: true, primary: true }] });
        if (ok !== true) return null;
        if (compiled.fields.every((f) => leave.has(f.name))) { ui.toast.show(t('field.err.nofields'), { kind: 'warn' }); return null; }
        return collect.packageForm(s.id, s.form, { leave: seen.rows ? Array.from(leave) : [] });
      }
      async function sendToPhone() {
        const pack = await review();
        if (!pack) return;
        store.set({ devicesPending: { name: pack.name, label: pack.form.title, blob: pack.blob, kind: 'field-form' } });
        if (options.onSend) { options.onSend(); return; }
        store.set({ delaTab: 'devices' });
        shell.activate('dela');
      }
      async function saveFile() {
        const pack = await review();
        if (!pack) return;
        services.files.download(pack.blob, pack.name);
        shell.log(t('field.saved.file', { name: pack.name }), 'ok');
      }

      // ---- inspector --------------------------------------------------------------------------------------------
      /**
       * The inspector's sections (ui/pane-sections, B-154): the steps, the rules the phone checks, the rows changed on two phones and
       * the latest imports.
       * @returns {Promise<Array<{id: string, title: string, content: any, tip?: string, count?: number}>>}
       */
      async function inspector() {
        const items = [{ id: 'steps', title: t('field.steps'), content: h('ol', { class: 'dm-stack-xs' }, ['1', '2', '3', '4'].map((n) => h('li', { class: 'dm-help', text: t('field.steps.' + n) }))) }];
        if (!s.id || !s.form) return items;
        try {
          const compiled = await collect.compile(s.id, s.form);
          items.push({ id: 'rules', title: t('field.rules'), content: [h('p', { class: 'dm-help dm-small', text: compiled.rules.length ? t('field.rules.phone', { n: i18n.formatNumber(compiled.rules.length) }) : t('field.rules.none') }),
            compiled.leftToComputer.length ? h('p', { class: 'dm-help dm-small', text: t('field.rules.left') }) : null,
            compiled.leftToComputer.length ? h('ul', null, compiled.leftToComputer.map((x) => h('li', { class: 'dm-help', text: x }))) : null] });
        } catch (err) { D.log('field', 'compile', err); }
        const handle = await datasets.ensureOpen(s.id);
        const field = handle.meta.field || {};
        // Rows changed on two phones (IB-17): the person chooses which values apply, one row at a time.
        const conflicts = await collect.conflictsOf(s.id);
        if (conflicts.length) {
          const settle = (c, take) => collect.settle(s.id, c, take).then(() => draw()).catch(fail);
          const { formatCell } = D.require('ui/table');
          const shown = (v, type) => (v === null || v === undefined || v === '' ? t('field.conflicts.empty') : typeof v === 'string' && type !== 'date' && type !== 'datetime' && type !== 'boolean' ? v : formatCell(v, type));
          const placed = (c) => { const device = c.device || t('p2p.device.phone'); const when = i18n.formatDateTime(c.at); return c.row === null ? t('field.conflicts.gone', { device, when }) : t(c.name ? 'field.conflicts.named' : 'field.conflicts.place', { n: i18n.formatNumber(c.row), name: c.name.length > 60 ? c.name.slice(0, 59) + '…' : c.name, device, when }); };
          items.push({ id: 'conflicts', title: t('field.conflicts'), tip: t('field.conflicts.help'), count: conflicts.length, content:
            h('ul', { class: 'dm-stack-xs', 'data-field-conflicts': String(conflicts.length) }, conflicts.slice(-20).reverse().map((c) => h('li', { 'data-field-conflict': c.id },
              h('p', { class: 'dm-help', text: placed(c) }),
              c.row === null ? null : c.values.length ? h('ul', { class: 'dm-stack-xs' }, c.values.map((x) => h('li', { class: 'dm-help', text: t('field.conflicts.value', { label: x.label, phone: shown(x.phone, x.type), table: shown(x.table, x.type) }) }))) : h('p', { class: 'dm-help', text: t('field.conflicts.same') }),
              h('div', { class: 'dm-row-wrap' },
                c.row === null ? null : ui.button({ label: t('field.conflicts.take'), size: 'sm', title: t('field.conflicts.take.hint'), 'data-field-conflict-take': '', onClick: () => settle(c, true) }),
                ui.button({ label: t('field.conflicts.keep'), size: 'sm', title: t('field.conflicts.keep.hint'), 'data-field-conflict-keep': '', onClick: () => settle(c, false) }))))) });
        }
        const imports = (field.imports || []).slice().reverse();
        // What a delivery did, in words: a changed row is no new one, and neither is nothing (P-2608).
        const broughtOf = (x) => i18n.listOf([['rows', x.rows], ['updated', x.updated], ['conflicts', x.conflicts], ['photos', x.photos]].filter(([, n]) => n > 0).map(([k, n]) => t('field.imports.' + k, { n: i18n.formatNumber(n) }))) || t('field.imports.nothing');
        if (imports.length) {
          items.push({ id: 'imports', title: t('field.imports'), content: [h('ul', { class: 'dm-stack-xs' }, imports.slice(0, 8).map((x) => h('li', { class: 'dm-help', text: t('field.imports.line', { when: i18n.formatDateTime(x.at), device: x.device || t('p2p.device.phone'), what: broughtOf(x) }) }))),
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('field.open.table'), icon: 'table', size: 'sm', title: t('field.open.table.hint'), onClick: () => { D.require('data/open-in').open({ store, shell }, s.id); } }),
              field.imagesId ? ui.button({ label: t('field.open.images'), icon: 'image', size: 'sm', title: t('field.open.images.hint'), onClick: () => { D.require('data/open-in').open({ store, shell }, field.imagesId); } }) : null)] });
        }
        return items;
      }

      return { render, destroy, state: s, flush };
    }

    return { create, optionsText, parseOptions };
  });
})();
