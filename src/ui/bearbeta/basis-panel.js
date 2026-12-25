// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Projektets grund (P-78), a panel in the model view's inspector: the units of the IfcProject (IfcUnitAssignment), its representation
 * contexts with their subcontexts, precision and true north, and the schema of the file with what another schema (IFC2X3, IFC4,
 * IFC4X3) lacks of the classes the file uses (data/model-basis). A unit, a context or the project chosen opens in the same card as
 * Struktur's objects (ui/bearbeta/record-card), whose changes are steps in Ändringar. A unit changed changes what the numbers of the
 * file mean and converts none, which stands beside the unit; *Byt enheter* (set_units) asks whether the numbers are recalculated, *Ny
 * kontext* makes a context (create_context), *Ändra norr* turns true north (set_true_north), and *Skriv om* makes a new model of this one
 * in a later schema (the core's migrate_schema in Python). The panel reads the file shown and leaves it as it is.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/basis-panel', ['ui/base', 'ui/basic', 'data/model-basis', 'data/step-attr', 'ui/bearbeta/record-card', 'ui/bearbeta/op-form', 'ai/model-ops', 'data/upgrade-cost'], (base, basic, basis, stepAttr, recordCard, opForm, catalogue, cost) => {
    const { h, t, i18n, replace } = base;
    const RELEASES = ['IFC2X3', 'IFC4', 'IFC4X3'];
    /** The most classes named that another schema lacks. */
    const MOST = 30;
    /** The kinds of unit named in the person's language; any other by its IFC name. */
    const KINDS = ['LENGTHUNIT', 'AREAUNIT', 'VOLUMEUNIT', 'PLANEANGLEUNIT', 'SOLIDANGLEUNIT', 'MASSUNIT', 'TIMEUNIT', 'THERMODYNAMICTEMPERATUREUNIT', 'MONETARYUNIT', 'FORCEUNIT', 'PRESSUREUNIT', 'POWERUNIT', 'ENERGYUNIT', 'FREQUENCYUNIT', 'ELECTRICCURRENTUNIT', 'ELECTRICVOLTAGEUNIT', 'LUMINOUSFLUXUNIT', 'ILLUMINANCEUNIT'];
    /** set_units' fields with the unit each is of, and what Skriv om writes of a release. */
    const FIELDS = { length: 'LENGTHUNIT', area: 'AREAUNIT', volume: 'VOLUMEUNIT', angle: 'PLANEANGLEUNIT', pressure: 'PRESSUREUNIT' };
    const LATER = { IFC4: 'IFC4', IFC4X3: 'IFC4X3_ADD2' };
    /** The names conversion based units have in files, as set_units' own: a file's DEGREE and the list's deg are one choice. */
    const NAMES = /** @type {Record<string, string>} */ ({ degree: 'deg', degrees: 'deg', foot: 'ft', feet: 'ft', inch: 'in', 'square foot': 'ft2', 'square inch': 'in2', 'cubic foot': 'ft3', 'cubic inch': 'in3' });
    const unitText = (u) => { const own = NAMES[String(u).toLowerCase()] || String(u); return own === 'deg' ? t('basis.unit.degrees') : own.replace(/2$/, '²').replace(/3$/, '³'); };
    const kindOf = (kind) => (KINDS.includes(kind) ? t('basis.unit.' + kind) : kind);

    /**
     * @param {any} ctx shell context
     * @param {{add: (name: string, args: any) => Promise<any>, ops: () => any[], canEdit?: (id: number) => string|null, tables?: () => Promise<any>, name?: () => string}} hooks add: a step into Ändringar; ops: the
     *   change set's; canEdit: why a record cannot be changed now; tables: the schemas' classes (data/ids-lint);
     *   name: the model's, for the one Skriv om makes
     */
    function create(ctx, hooks) {
      const s = { gone: false, key: /** @type {any} */ (null), error: '', read: /** @type {any} */ (null), open: 0, target: '', lacks: /** @type {any} */ (null), checking: false, writing: false, instances: 0, bytes: 0 };
      /** Stops the rewriting under way. */ let stopping = /** @type {AbortController|null} */ (null); /** How far it has come. */ let along = cost.follow();
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-model-basis': '' });
      const card = recordCard.create(ctx, { add: hooks.add, ops: hooks.ops, canEdit: hooks.canEdit });
      /** The form open: {name, view}. */ let form = /** @type {any} */ (null);
      let turn = 0; let bytesOf = /** @type {null|(() => Promise<Uint8Array|null>)} */ (null);

      /** The file shown: read once per version, the record opened kept. @param {any} key @param {() => Promise<Uint8Array|null>} bytes */
      async function show(key, bytes) {
        if (s.key === key && !s.error) return;
        const my = ++turn;
        s.key = key; s.error = ''; bytesOf = bytes; render();
        try {
          const file = await bytes();
          if (!file) throw new Error(t('model.structure.nofile'));
          const read = await basis.load(file);
          if (my !== turn || s.gone) return;
          s.read = read; s.bytes = file.byteLength; s.instances = Object.values(read.counts).reduce((n, x) => n + x, 0); if (form) openForm(form.name, true);
          if (s.target) await compare(s.target);
          if (my !== turn || s.gone) return;
          if (s.open) card.show({ id: s.open, key, bytes });
        } catch (err) { if (my !== turn || s.gone) return; s.error = String((err && err.message) || err); s.read = null; }
        render();
      }
      /** A record opened in the card, or put away when it is open. @param {number} id */
      function open(id) {
        s.open = s.open === id ? 0 : id;
        if (s.open && bytesOf) card.show({ id, key: s.key, bytes: bytesOf });
        render();
      }
      /** What another schema lacks of the file's classes. @param {string} target */
      async function compare(target) {
        s.target = target; s.lacks = null;
        const from = s.read ? stepAttr.releaseOf(s.read.schema) : null;
        if (!target || !from) { render(); return; }
        s.checking = true; render();
        try { const got = await (hooks.tables ? hooks.tables() : D.require('data/ids-lint').tables()); if (s.target === target && s.read) s.lacks = basis.lacking(s.read.counts, got, from, target); }
        catch (err) { s.error = String((err && err.message) || err); }
        s.checking = false; render();
      }

      /** A step into Ändringar, its refusal as the form's error. */
      const step = async (tool, args) => { const out = (await hooks.add(tool, args)) || {}; if (!out.error) ctx.ui.toast.show(t('basis.added'), { kind: 'ok' }); return out.error || ''; };
      const FORMS = {
        units: () => {
          const now = (kind) => { const u = s.read.units.filter((x) => x.kind === kind); return u.length === 1 ? unitText(u[0].symbol) : ''; }; // of two, nothing says which holds
          const own = Object.fromEntries(Object.entries(FIELDS).map(([k, kind]) => [k, (/** @type {string[]} */ (catalogue.ENUMS[k + '_units'])).find((u) => unitText(u) === now(kind)) || '']));
          return opForm.create({ name: 'units', label: t('basis.units.change'), tip: t('basis.units.change.tip'), values: Object.assign({ currency: now('MONETARYUNIT'), convert: 'true' }, own),
            fields: Object.entries(FIELDS).map(([key, kind]) => /** @type {any} */ ({ key, type: 'select', label: t('basis.unit.' + kind), tip: t('basis.units.pick.tip'), options: () => opForm.choices(catalogue.ENUMS[key + '_units'], unitText, own[key] ? undefined : now(kind) || '–') }))
              .concat([{ key: 'currency', label: t('basis.unit.MONETARYUNIT'), tip: t('costs5d.add.currency.tip') },
                { key: 'convert', type: 'select', label: t('basis.units.numbers'), tip: t('basis.units.numbers.tip'), options: () => opForm.choices(['true', 'false'], (v) => t('basis.units.numbers.' + v)) }]),
            go: (v) => {
              const args = /** @type {any} */ ({});
              for (const key of Object.keys(FIELDS)) if (v[key] && v[key] !== own[key]) args[key] = v[key];
              const measures = Object.keys(args).length > 0;
              const currency = String(v.currency).trim().toUpperCase();
              if (currency && currency !== now('MONETARYUNIT')) args.currency = currency;
              if (!Object.keys(args).length) return t('basis.units.same');
              return step('set_units', Object.assign(args, measures ? { convert: v.convert === 'true' } : {}));
            } });
        },
        context: () => opForm.create({ name: 'context', label: t('basis.context.make'), tip: t('basis.context.make.tip'), values: { type: 'Model', identifier: 'Body', view: 'MODEL_VIEW' },
          fields: [{ key: 'type', type: 'select', label: t('basis.context.type'), tip: t('basis.context.type.tip'), options: () => opForm.choices(catalogue.ENUMS.context_types, (x) => t('basis.context.type.' + x)) },
            { key: 'identifier', label: t('basis.context.identifier'), tip: t('basis.context.identifier.tip') },
            { key: 'view', type: 'select', label: t('basis.context.view'), tip: t('basis.context.view.tip'), options: () => opForm.choices(catalogue.ENUMS.target_views, (x) => x) }],
          go: (v) => { const id = String(v.identifier).trim(); return step('create_context', { type: v.type, identifier: id || null, target_view: id ? v.view : null }); } }),
        north: () => {
          const top = s.read.contexts.find((c) => c.north !== null);
          return opForm.create({ name: 'north', label: t('basis.north.change'), tip: t('basis.north.change.tip'), values: { angle: top ? String(top.north) : '' }, fields: [{ key: 'angle', type: 'number', label: t('basis.north.angle'), tip: t('basis.north.angle.tip') }],
            go: (v) => { const angle = opForm.number(v.angle); return !Number.isFinite(angle) ? t('basis.north.none') : step('set_true_north', { angle }); } });
        },
      };
      /** A form opened in its part, or closed when it is open (`keep`: drawn anew). @param {string} name @param {boolean} [keep] */
      function openForm(name, keep) {
        const same = form && form.name === name;
        if (form) form.view.destroy();
        form = same && !keep ? null : { name, view: /** @type {any} */ (FORMS)[name]() };
        render();
      }
      const formPart = (name, key) => [h('div', { class: 'dm-row-wrap' }, basic.button({ label: t(key), size: 'sm', variant: 'ghost', icon: 'pencil', pressed: String(!!form && form.name === name), title: t(key + '.tip'), 'data-basis-form': name, onClick: () => openForm(name) })), form && form.name === name ? form.view.el : null];
      /** Taking true north away is a press of its own (G299): an empty field is a field nothing was written in. */
      const northOff = () => (form && form.name === 'north' && s.read.contexts.some((c) => c.north !== null)
        ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('basis.north.remove'), icon: 'trash-2', size: 'sm', variant: 'ghost', title: t('basis.north.remove.tip'), 'data-basis-north-remove': '',
          onClick: async () => { const error = await step('set_true_north', { angle: null }); if (error) ctx.ui.toast.show(opForm.said(error), { kind: 'error' }); } })) : null);
      /** The model in the later schema chosen, as a new model; this one stays. @returns {Promise<any>} */
      async function rewrite() {
        const schema = /** @type {any} */ (LATER)[s.target];
        if (!schema || !bytesOf || s.writing) return null;
        s.writing = true; s.error = ''; const mine = stopping = new AbortController(); along = cost.follow(); render();
        try {
          const bytes = await bytesOf();
          if (!bytes) throw new Error(t('model.structure.nofile'));
          const name = `${(hooks.name && hooks.name()) || (s.read.project && s.read.project.name) || 'IFC'} (${s.target})`;
          const intake = D.require('data/model-intake');
          const up = await intake.upgrade(bytes, name + '.ifc', schema, mine.signal, along.tell);
          const made = await D.require('io/import').run(new File([up.bytes], name + '.ifc'), { format: 'model' }, null, name);
          const facts = intake.upgradeFacts(up.info);
          ctx.ui.toast.show(t('basis.rewrite.done', { name }), { kind: 'ok' });
          if (facts.length && ctx.ui.dialog) void ctx.ui.dialog.open({ title: name, body: h('div', { class: 'dm-stack-sm', 'data-basis-rewritten': '' }, h('p', { text: t('basis.rewrite.told') }), h('dl', { class: 'dm-small' }, facts.map((f) => [h('dt', { text: f.label }), h('dd', { text: f.value })]))), actions: [{ label: t('common.close'), value: null, primary: true }] });
          return made;
        } catch (err) { ctx.ui.toast.show(mine.signal.aborted ? t('basis.rewrite.stopped') : opForm.said((err && err.message) || err), { kind: mine.signal.aborted ? 'info' : 'error' }); return null; } finally { s.writing = false; stopping = null; render(); }
      }
      const row = (id, text, more, tip) => h('div', { class: 'dm-row-wrap', 'data-basis-record': String(id) },
        basic.button({ label: text, size: 'sm', variant: 'ghost', pressed: String(s.open === id), title: tip || t('basis.open.tip'), 'data-basis-open': String(id), onClick: () => open(id) }), more ? h('span', { class: 'dm-small dm-muted', text: more }) : null);
      const heading = (key) => h('h4', { title: t(key + '.tip'), text: t(key) });
      /** The card of the record opened, under the part it belongs to. */
      const cardOf = (ids, note) => (s.open && ids.includes(s.open) ? h('div', { class: 'dm-stack-xs' }, note ? h('p', { class: 'dm-small', 'data-basis-note': '', text: note }) : null, card.el) : null);
      function contextRow(c) {
        const name = [c.identifier, c.type].filter(Boolean).join(' · ') || '#' + c.id;
        const facts = [c.dimension ? c.dimension + 'D' : '', c.view, c.scale ? '1:' + i18n.formatNumber(Math.round(1 / c.scale)) : '', c.precision !== null ? t('basis.context.precision', { n: i18n.formatNumber(c.precision, { maximumFractionDigits: 12 }) }) : '',
          c.north !== null ? t('basis.context.north', { n: i18n.formatNumber(c.north, { maximumFractionDigits: 4 }) }) : '', c.own ? '' : t('basis.context.loose')].filter(Boolean).join(', ');
        const line = row(c.id, name, facts);
        if (c.parent !== null) line.style.paddingLeft = 'var(--dm-s-4)';
        return line;
      }
      function render() {
        if (s.gone) return;
        const b = s.read;
        if (s.error) { replace(el, h('p', { class: 'dm-error dm-small', 'data-basis-error': '', text: s.error })); return; }
        if (!b) { replace(el, h('p', { class: 'dm-muted dm-small', text: t('model.structure.reading') })); return; }
        const from = stepAttr.releaseOf(b.schema);
        const others = RELEASES.filter((x) => x !== from);
        const lacks = s.lacks;
        replace(el,
          b.project ? h('div', { class: 'dm-stack-xs' }, heading('basis.project'), row(b.project.id, b.project.name || 'IfcProject', ''), cardOf([b.project.id], '')) : null,
          h('div', { class: 'dm-stack-xs', 'data-basis-units': String(b.units.length) }, heading('basis.units'),
            b.units.length ? b.units.map((u) => row(u.id, kindOf(u.kind), unitText(u.symbol) + (u.factor !== null && u.cls === 'IFCCONVERSIONBASEDUNIT' && unitText(u.symbol) !== t('basis.unit.degrees') ? ` (${i18n.formatNumber(u.factor)})` : ''))) : h('p', { class: 'dm-small dm-muted', text: t('basis.units.none') }),
            cardOf(b.units.map((u) => u.id), t('basis.units.note')), formPart('units', 'basis.units.set')),
          h('div', { class: 'dm-stack-xs', 'data-basis-contexts': String(b.contexts.length) }, heading('basis.contexts'),
            b.contexts.length ? b.contexts.map(contextRow) : h('p', { class: 'dm-small dm-muted', text: t('basis.contexts.none') }), cardOf(b.contexts.map((c) => c.id), ''), formPart('context', 'basis.context.new'), formPart('north', 'basis.north.set'), northOff()),
          h('div', { class: 'dm-stack-xs', 'data-basis-schema': String(from || b.schema) }, heading('basis.schema'), h('p', { class: 'dm-small', text: b.schema || '–' }),
            from ? h('div', { class: 'dm-model-tool-fields' }, basic.select(t('basis.schema.compare'), [{ value: '', label: '–' }].concat(others.map((x) => ({ value: x, label: x }))), s.target, (v) => { void compare(v); }, { inline: '', title: t('basis.schema.compare.tip'), 'data-basis-target': '' })) : null,
            from && LATER[s.target] && RELEASES.indexOf(s.target) > RELEASES.indexOf(from) ? h('div', { class: 'dm-stack-xs', 'data-basis-cost': '' }, cost.words(s.instances, s.bytes, from).map((w) => h('p', { class: w.kind === 'warn' ? 'dm-warn dm-small' : 'dm-help dm-small', text: w.text })), basic.button({ label: t('basis.rewrite', { schema: s.target }), size: 'sm', variant: 'ghost', icon: 'copy', disabled: s.writing ? '' : null, title: t('basis.rewrite.tip'), 'data-basis-rewrite': s.target, onClick: () => { void rewrite(); } })) : null,
            s.writing ? h('div', { class: 'dm-stack-xs' }, along.bar(t('basis.rewrite.busy')), h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('common.cancel'), icon: 'x', size: 'sm', variant: 'ghost', title: t('basis.rewrite.stop.tip'), disabled: stopping && stopping.signal.aborted ? '' : null, 'data-basis-rewrite-stop': '', onClick: () => { if (stopping) { stopping.abort(); render(); } } }))) : null,
            s.checking ? h('dm-progress', { indeterminate: true, label: t('basis.schema.checking') }) : null,
            lacks ? h('p', { class: 'dm-small', role: 'status', 'data-basis-lacks': String(lacks.length), text: lacks.length ? t('basis.schema.lacks', { schema: s.target, n: i18n.formatNumber(lacks.length) }) : t('basis.schema.whole', { schema: s.target }) }) : null,
            lacks && lacks.length ? h('ul', { class: 'dm-small' }, lacks.slice(0, MOST).map((x) => h('li', { 'data-basis-lack': x.cls, text: `${x.cls} (${i18n.formatNumber(x.n)})` }))) : null,
            lacks && lacks.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(lacks.length - MOST) }) }) : null));
      }
      render();
      return { el, state: s, card, show, open, openForm, form: () => form, compare, rewrite, render, destroy: () => { if (form) form.view.destroy(); s.gone = true; turn++; card.destroy(); el.remove(); } };
    }
    return { create };
  });
})();
