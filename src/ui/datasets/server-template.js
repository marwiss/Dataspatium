// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The template for information containers of a project that is there already (Dataregium's `container-template`, P-170): what it has
 * now, the status codes above all, and for the project's manager another of the server's templates, such as the Swedish one with BL
 * for a permit's documents. A project made with the server's own template had no way to it in the app. The change goes under If-Match;
 * the containers there keep their identifiers, types and classifications, and the server says who may change it.
 *
 * The template's own fields and code lists are the project's to fill (K1, K2): the server's templates leave the project's list empty, so
 * no container gets an identifier until they are. And the containers there are held against the template, as a table.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/server-template', ['ui/base', 'data/container-template'], (base, containerTemplate) => {
    const { h, t, i18n } = base;
    const labelOf = (name) => (name === 'neutral' ? t('admin.project.containers.none') : i18n.has('admin.project.containers.' + name) ? t('admin.project.containers.' + name) : name);

    /** What a container lacks, in words. @param {{id: string, detail: string}} gap */
    const gapText = (gap) => t('cde.gap.' + gap.id, { detail: gap.detail });

    /**
     * @param {{ctx: any, whereOf: (node: any) => any, signedIn: (at: any) => Promise<any>, ask: Function, toast: Function, fail: (err: any) => void, reload: (id: string) => void}} host
     *   lent by ui/datasets/server-send
     */
    function create(host) {
      const { ctx, whereOf, signedIn, ask, toast, fail, reload } = host;
      /** @param {any} node the project's row */
      async function choose(node) {
        const at = whereOf(node); const c = at && await signedIn(at);
        if (!c) return;
        try {
          const got = await c.opencde.containerTemplate(c.connector, at.project);
          if (!got || !got.data) throw new Error(t('cde.container.none'));
          const now = got.data; const presets = (Array.isArray(now.presets) ? now.presets : []).filter((x) => typeof x === 'string' && x);
          const codes = (Array.isArray(now.status_codes) ? now.status_codes : []).filter((x) => x && x.code);
          const which = /** @type {any} */ (h('dm-select', { label: t('cde.template.new'), 'data-server-template': '' }));
          which.options = [{ value: '', label: t('cde.template.keep') }].concat(presets.filter((x) => x !== now.name).map((x) => ({ value: x, label: labelOf(x) }))); which.value = '';
          const note = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: true, 'data-server-template-refused': '', text: t('cde.template.manager') });
          const done = await ask({
            title: t('cde.template.title', { name: node.label || at.project }), help: 'anvandarguide#servern-i-hantera',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'template' }, h('p', { text: t('cde.template.now', { name: now.name ? labelOf(String(now.name)) : t('cde.template.own') }) }),
              codes.length ? h('details', { class: 'dm-more' }, h('summary', { text: t('cde.template.status', { n: codes.length }) }), h('ul', { class: 'dm-list dm-small', 'data-server-template-codes': String(codes.length) }, codes.map((x) => h('li', { text: x.title ? `${x.code} – ${x.title}` : String(x.code) })))) : null,
              h('p', { class: 'dm-help dm-small', text: t('cde.template.hint') }), which, now.name && presets.includes(now.name) ? null : h('p', { class: 'dm-help dm-small', text: t('cde.template.lost') }), note),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.template.go'), variant: 'primary', value: true, primary: true }],
          }, { preset: which }, async () => {
            note.hidden = true;
            if (!which.value) { which.error = t('cde.template.pick'); return false; }
            try { await c.opencde.setContainerTemplate(c.connector, at.project, which.value, got.etag); } catch (err) { if (!err || err.status !== 403) throw err; note.hidden = false; return false; }
          });
          if (!done) return;
          toast(t('cde.template.done', { name: node.label || at.project, template: labelOf(which.value) }));
        } catch (err) { fail(err); }
        reload(at.projectRow);
      }

      const area = (label, value, attr, help) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label, rows: '4', help: help || '' }, attr))); el.value = value; return el; };
      /** The error of a code list at its field, in words, with the line. */
      const wrong = (el, parsed) => { el.error = parsed.error ? t('cde.lists.err.' + parsed.error.why, { line: parsed.error.line, code: parsed.error.code }) : ''; return !!parsed.error; };

      /** A field of the identifier as inputs: its title, whether it is a code list or a running number, and which. */
      function fieldForm(f, moved) {
        const title = /** @type {any} */ (h('dm-input', { label: t('cde.lists.field.title'), maxlength: '200', 'data-lists-title': '' })); title.value = f.title || f.name || '';
        const kind = /** @type {any} */ (h('dm-select', { label: t('cde.lists.field.kind'), 'data-lists-kind': '' }));
        kind.options = ['codes', 'digits'].map((v) => ({ value: v, label: t('cde.lists.field.' + v) })); kind.value = f.digits ? 'digits' : 'codes';
        const codes = area(t('cde.lists.codes'), containerTemplate.format(f.codes), { 'data-lists-codes': f.name || '' });
        const digits = /** @type {any} */ (h('dm-input', { type: 'number', min: '1', max: '10', step: '1', label: t('cde.lists.digits'), 'data-lists-digits': '' })); digits.value = String(f.digits || 4);
        const shown = () => { codes.hidden = kind.value !== 'codes'; digits.hidden = kind.value === 'codes'; };
        kind.addEventListener('change', shown); shown();
        const button = (what, icon) => ctx.ui.button({ label: t('cde.lists.' + what), icon, 'icon-only': true, size: 'sm', variant: 'ghost', title: t('cde.lists.' + what), ['data-lists-' + what]: '', onClick: () => moved(form, what) });
        const up = button('up', 'arrow-up');
        const el = h('div', { class: 'dm-stack-xs dm-card', 'data-lists-field': f.name || '' }, h('div', { class: 'dm-row-wrap dm-lists-head' }, title, kind, up, button('remove', 'trash-2')), codes, digits);
        const form = {
          el, up, name: String(f.name || ''),
          /** The field as the template has it, or null when something in it is wrong, told there. @param {string[]} taken */
          read(taken) {
            const name = String(title.value || '').trim(); title.error = name ? '' : t('cde.lists.err.title');
            const n = Number(digits.value); const parsed = containerTemplate.parse(codes.value);
            digits.error = kind.value === 'codes' || (Number.isInteger(n) && n >= 1 && n <= 10) ? '' : t('cde.lists.err.digits');
            if (kind.value === 'codes' ? wrong(codes, parsed) : digits.error) return null;
            if (!name) return null;
            const key = form.name || containerTemplate.keyOf(name, taken);
            return Object.assign({ name: key, title: name }, kind.value === 'codes' ? { codes: parsed.codes } : { digits: n });
          },
        };
        return form;
      }

      /** The project's own fields and code lists, written by its manager and put as the whole template under If-Match. @param {any} node the project's row */
      async function lists(node) {
        const at = whereOf(node); const c = at && await signedIn(at);
        if (!c) return;
        try {
          const got = await c.opencde.containerTemplate(c.connector, at.project);
          if (!got || !got.data) throw new Error(t('cde.container.none'));
          const now = got.data; const id = now.identifier || {}; const cls = now.classification || {}; const presets = Array.isArray(now.presets) ? now.presets : [];
          const delimiter = /** @type {any} */ (h('dm-select', { label: t('cde.lists.delimiter'), 'data-lists-delimiter': '' }));
          delimiter.options = containerTemplate.DELIMITERS.map((v) => ({ value: v, label: v })); delimiter.value = id.delimiter || '-';
          const box = h('div', { class: 'dm-stack-sm' }); let forms = /** @type {any[]} */ ([]);
          const add = h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ label: t('cde.lists.add'), icon: 'plus', size: 'sm', title: t('cde.lists.add.tip'), 'data-lists-add': '', onClick: () => { forms.push(fieldForm({}, moved)); draw(); } }));
          const draw = () => { base.keepFocus(box, () => box.replaceChildren(...forms.map((f) => f.el))); forms.forEach((f, i) => { f.up.toggleAttribute('disabled', i === 0); }); add.hidden = forms.length >= containerTemplate.LIMITS.fields; };
          const moved = (form, what) => {
            const i = forms.indexOf(form);
            if (what === 'remove') forms.splice(i, 1); else if (i > 0) forms.splice(i - 1, 2, form, forms[i - 1]);
            draw();
          };
          forms = (Array.isArray(id.fields) ? id.fields : []).map((f) => fieldForm(f, moved)); draw();
          const status = area(t('cde.lists.status'), containerTemplate.format(now.status_codes), { 'data-lists-status': '' });
          const system = /** @type {any} */ (h('dm-input', { label: t('cde.lists.system'), help: t('cde.lists.system.help'), maxlength: '100', 'data-lists-system': '' })); system.value = cls.system || '';
          const classes = area(t('cde.lists.classes'), containerTemplate.format(cls.codes), { 'data-lists-classes': '' }, t('cde.lists.classes.help'));
          const types = area(t('cde.lists.types'), (Array.isArray(now.container_types) ? now.container_types : []).join('\n'), { 'data-lists-types': '' }, t('cde.lists.types.help'));
          const note = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: true, 'data-lists-note': '' });
          const say = (words) => { note.textContent = t(words); note.hidden = false; return false; };
          const part = (key, open, ...els) => h('dm-collapsible', { heading: t('cde.lists.' + key), closed: open ? null : '', 'data-lists-part': key }, h('div', { class: 'dm-stack-sm' }, els));
          const parts = [part('part.identifier', true, delimiter, box, add), part('part.status', false, status), part('part.classification', false, system, classes), part('part.types', false, types)];
          const done = await ask({
            title: t('cde.lists.title', { name: node.label || at.project }), help: 'anvandarguide#servern-i-hantera',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'lists' }, note, h('p', { class: 'dm-help', text: t('cde.lists.hint') }), parts),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }],
          }, {}, async () => {
            note.hidden = true;
            const taken = forms.map((f) => f.name).filter(Boolean); const fields = [];
            for (const f of forms) { const x = f.read(taken); fields.push(x); if (x) taken.push(x.name); }
            const st = containerTemplate.parse(status.value, containerTemplate.LIMITS.status); const cl = containerTemplate.parse(classes.value); const ty = containerTemplate.parseTypes(types.value);
            const name = String(system.value || '').trim();
            const bad = [wrong(status, st), wrong(classes, cl), !!ty.bad];
            types.error = ty.bad ? t('cde.lists.err.type', { type: ty.bad }) : !ty.types.length || ty.types.length > containerTemplate.LIMITS.types ? t('cde.lists.err.types') : '';
            if (!st.error && !st.codes.length) status.error = t('cde.lists.err.status');
            system.error = !name && cl.codes.length ? t('cde.lists.err.system') : '';
            if (fields.includes(null) || bad.some(Boolean) || status.error || types.error || system.error) {
              // What is wrong is seen: the folded parts that hold it are opened.
              for (const p of /** @type {any[]} */ (parts)) if (Array.from(p.querySelectorAll('dm-input')).some((el) => /** @type {any} */ (el).error)) p.open = true;
              return say('cde.lists.err');
            }
            if (!fields.length) return say('cde.lists.err.fields');
            const { presets: _presets, ...rest } = now;
            const template = Object.assign(rest, { name: presets.includes(now.name) || !now.name ? String(node.label || at.project).slice(0, 100) : now.name, identifier: { delimiter: delimiter.value, fields }, status_codes: st.codes, classification: { system: name || null, codes: cl.codes }, container_types: ty.types });
            try { await c.opencde.putContainerTemplate(c.connector, at.project, template, got.etag); } catch (err) { if (!err || err.status !== 403) throw err; return say('cde.lists.manager'); }
          });
          if (!done) return;
          toast(t('cde.lists.done', { name: node.label || at.project }));
        } catch (err) { fail(err); }
        reload(at.projectRow);
      }

      /** The project's containers held against its template, as a table: what each lacks, most first. Nothing on the server changes. @param {any} node the project's row */
      async function check(node) {
        const at = whereOf(node); const c = at && await signedIn(at);
        if (!c) return;
        try {
          const [tpl, list] = await Promise.all([c.opencde.containerTemplate(c.connector, at.project), c.opencde.containersIn(c.connector, at.project)]);
          if (!tpl || !tpl.data) throw new Error(t('cde.container.none'));
          const { rows, lacking } = containerTemplate.checkRows(tpl.data, list, gapText);
          const meta = await D.require('data/datasets').create({ name: t('cde.against.name', { project: node.label || at.project }), columns: containerTemplate.CHECK.map((x) => Object.assign({}, x)), rows, description: t('cde.against.description', { n: rows.length, lacking }),
            source: { kind: 'derived', cdeList: { connectorId: at.pl.connectorId, connectorName: c.connector.name, projectId: at.project, projectName: node.label || '', what: 'template', at: new Date().toISOString() } } });
          toast(lacking ? t('cde.against.done', { n: rows.length, lacking }) : t('cde.against.none', { n: rows.length }));
          ctx.store.set({ selectedId: meta.id });
        } catch (err) { fail(err); }
      }
      return { choose, lists, check };
    }
    return { create, gapText };
  });
})();
