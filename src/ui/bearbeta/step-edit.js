// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The box under a record's line in STEP-kod that changes one of its attributes (B-184, F612 a, UL-130): the schema (IFClite's tables,
 * data/step-attr) chooses the field, so that only a valid value can be given. A number, a whole number or a text has a field; a
 * logical value, a boolean and an enumeration a list of their values; a reference a field for #id, whose record must be of a class
 * the attribute takes; a list, a select's value and a binary are written in STEP form, as the file writes them, and read; Tom ($)
 * shows only where the attribute is optional. The GlobalId and a derived attribute (*) are shown locked, with why in the tip.
 * Lägg till i Ändringar checks the value against the attribute's type in the file's own schema (FILE_SCHEMA), then with IFClite the
 * WHERE rules of the record, of the records that refer to it and of those it refers to, and the INVERSE counts of the latter (only
 * what the change breaks counts), and puts one set_entity_attributes step into Ändringar through the model view's tools (`add`, as
 * the modelling tools and Struktur do). The core tries the rules again on the whole file with IfcOpenShell when the change set is
 * previewed, with the UNIQUE and global rules, and refuses the step with the rule's name (ai/core-words says it in Swedish).
 * Under the field stand the rules of the schema for the record (Regler, folded), those that name the attribute first and with its name
 * marked, and links to the class in the standard and in IFC-Schema-Viewer (P-99).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/step-edit', ['ui/base', 'data/step-attr', 'ai/model-ops', 'data/express-lexer', 'ui/bearbeta/ifc-links'], (base, stepAttr, catalogue, express, ifcLinks) => {
    const { h, t } = base;
    /** The kinds whose value is chosen from a list rather than written. */
    const CHOICES = ['enum', 'logical', 'boolean'];

    /**
     * The schema's rules for a record, folded: {el, own}, `own` how many concern the attribute (its type's, and those that name it).
     * @param {any} attr @param {any} desc
     */
    function rulesOf(attr, desc) {
      const names = desc.attrs.map((a) => a.name);
      let type = attr.type;
      while (type && type.k === 'aggregate') type = type.of;
      const list = stepAttr.resolve(type, desc).names.flatMap((n) => (desc.types[n].rules || []).map((r) => ({ on: desc.types[n].name, label: r.label, unique: false, own: true, pieces: [{ text: r.source, attr: null }] })));
      for (const r of desc.rules || []) {
        const pieces = express.rulePieces(r.source, names);
        list.push({ on: r.on, label: r.label, unique: r.unique, own: pieces.some((p) => p.attr === attr.name), pieces });
      }
      if (!list.length) return { el: null, own: 0 };
      const own = list.filter((r) => r.own);
      const item = (r) => h('li', { 'data-step-edit-rule': r.label, 'data-own': r.own ? '' : null },
        h('span', { class: 'dm-small' }, h('strong', { text: r.label }), ' ', h('span', { class: 'dm-muted', text: r.on })),
        h('code', null, r.unique ? 'UNIQUE ' : '', ...r.pieces.map((p) => (p.attr === attr.name ? h('mark', { text: p.text }) : p.text))));
      const el = h('dm-collapsible', { heading: t('step.edit.rules'), tip: t('step.edit.rules.tip', { attr: attr.name }), count: own.length ? `${own.length}/${list.length}` : String(list.length), level: '2', closed: '', memory: 'step.edit', fold: 'rules', 'data-step-edit-rules': '' },
        h('ul', { class: 'dm-step-rules' }, ...own.concat(list.filter((r) => !r.own)).map(item)));
      return { el, own: own.length };
    }

    /**
     * The box for one attribute of a record.
     * @param {any} ctx shell context
     * @param {{id: number, line: string, rec: any, index: number, desc: any, release: string, fileSchema: string,
     *   reader: {classes: (ids: number[]) => Promise<Record<number, string|null>>, ruleFile: (id: number, targets: number[], max: number) => Promise<{lines: string[], referrers: number[], complete: number[]}>},
     *   session: any, add?: (name: string, args: any) => any, onClose?: () => void, onAdded?: (out: any) => void}} options
     */
    function create(ctx, options) {
      const { ui } = ctx;
      const { rec, index, desc, id } = options;
      const attr = desc.attrs[index];
      const raw = rec.args[index] ? rec.args[index].text : '$';
      const kind = stepAttr.kindOf(attr.type, desc);
      const isLocked = attr.derived || stepAttr.locked(attr, desc);
      const st = { busy: false, error: '', done: false, kind, attr: attr.name, locked: isLocked };
      let current = null;
      try { current = stepAttr.parseValue(raw); } catch (e) { current = null; }

      const typeText = stepAttr.label(attr.type) + (attr.optional ? ' ' + t('step.edit.optional') : '');
      const head = h('div', { class: 'dm-step-edit-head' },
        h('strong', { text: attr.name }),
        h('span', { class: 'dm-small dm-muted', text: `${typeText} · #${id} ${desc.name}` }));
      const about = [rulesOf(attr, desc).el, ifcLinks.row(options.release, desc.name)].filter(Boolean);
      const errorEl = h('p', { class: 'dm-small dm-step-edit-error', role: 'alert', 'data-step-edit-error': '', hidden: true });
      const noteEl = h('p', { class: 'dm-small dm-muted', 'aria-live': 'polite', 'data-step-edit-note': '', hidden: true });
      const el = h('div', { class: 'dm-step-edit', role: 'group', 'aria-label': t('step.edit.box', { attr: attr.name, id: '#' + id }), 'data-step-edit': attr.name });
      el.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
        else if (e.key === 'Enter' && !e.shiftKey && !isLocked && !(e.target instanceof Element && e.target.closest('a, summary'))) { e.preventDefault(); e.stopPropagation(); void apply(); }
      });

      /** The field the kind asks for, seeded with the record's value. @type {any} */ let field = null;
      /** Tom ($) for an optional attribute. @type {any} */ let empty = null;
      if (isLocked) {
        field = h('dm-input', { 'aria-label': attr.name, disabled: '', mono: '', title: attr.derived ? t('step.edit.locked.derived', { attr: attr.name }) : t('step.edit.locked.guid'), 'data-step-edit-field': '' });
        field.value = raw;
        const why = h('p', { class: 'dm-small dm-muted', 'data-step-edit-locked': '', text: attr.derived ? t('step.edit.locked.derived', { attr: attr.name }) : t('step.edit.locked.guid') });
        const closeBtn = ui.button({ label: t('step.edit.close'), size: 'sm', variant: 'ghost', title: t('step.edit.cancel.tip'), 'data-step-edit-cancel': '', onClick: () => close() });
        el.append(head, field, why, h('div', { class: 'dm-step-edit-actions' }, closeBtn), ...about);
        return { el, state: st, field: () => field, empty: () => null, focus: () => closeBtn.focus(), close, apply: async () => false };
      }
      if (CHOICES.includes(kind)) {
        field = h('dm-select', { 'aria-label': attr.name, title: t('step.edit.kind.' + kind), 'data-step-edit-field': '' });
        const items = kind === 'enum' ? stepAttr.resolve(attr.type, desc).base.items : kind === 'logical' ? ['T', 'F', 'U'] : ['T', 'F'];
        field.options = items.map((x) => ({ value: x, label: `.${x}.` }));
        field.value = current && current.k === 'enum' && items.includes(current.v) ? current.v : items[0];
      } else {
        const hint = kind === 'ref' ? t('step.edit.kind.ref', { classes: stepAttr.label(attr.type) })
          : kind === 'list' ? t('step.edit.kind.list', { type: stepAttr.label(attr.type) })
            : kind === 'select' ? t('step.edit.kind.select', { type: stepAttr.label(attr.type) }) : t('step.edit.kind.' + kind);
        field = h('dm-input', { 'aria-label': attr.name, title: hint, placeholder: hint, mono: '', 'data-step-edit-field': '' });
        field.value = seed(current, raw);
      }
      if (attr.optional) {
        empty = h('dm-switch', { label: t('step.edit.empty'), title: t('step.edit.empty.tip'), 'data-step-edit-empty': '' });
        empty.checked = !!current && current.k === 'null';
        const sync = () => field.toggleAttribute('disabled', !!empty.checked);
        empty.addEventListener('change', sync);
        sync();
      }
      const applyBtn = ui.button({ label: t('step.edit.apply'), size: 'sm', variant: 'primary', title: t('step.edit.apply.tip'), 'data-step-edit-apply': '', onClick: () => { void apply(); } });
      const cancelBtn = ui.button({ label: t('step.edit.cancel'), size: 'sm', variant: 'ghost', title: t('step.edit.cancel.tip'), 'data-step-edit-cancel': '', onClick: () => close() });
      el.append(head, h('div', { class: 'dm-step-edit-row' }, field, empty), errorEl, noteEl, h('div', { class: 'dm-step-edit-actions' }, applyBtn, cancelBtn), ...about);

      /** The field's text for the record's value: a text without its quotes, a reference as #id, anything else as the file has it. */
      function seed(node, text) {
        if (!node || node.k === 'null') return '';
        if (kind === 'text' && node.k === 'str') return node.v;
        if ((kind === 'number' || kind === 'integer') && node.k === 'num') return String(node.v);
        if (kind === 'ref' && node.k === 'ref') return '#' + node.v;
        return text;
      }
      function show(text) { st.error = text || ''; errorEl.textContent = st.error; errorEl.hidden = !st.error; }
      function note(text) { noteEl.textContent = text || ''; noteEl.hidden = !text; }
      /** The value given, read as STEP's tree (data/step-attr parseValue): a field of a simple kind is read as that kind. */
      function read() {
        if (empty && empty.checked) return { k: 'null' };
        const text = String(field.value === undefined || field.value === null ? '' : field.value);
        if (CHOICES.includes(kind)) return { k: 'enum', v: text };
        if (kind === 'text') return { k: 'str', v: text };
        if (kind === 'number' || kind === 'integer') {
          // A decimal comma, as Swedish writes it, is a point.
          const s = text.trim().replace(/^([-+]?\d*),(\d+)$/, '$1.$2');
          if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) throw new Error(t(kind === 'integer' ? 'step.edit.err.integer' : 'step.edit.err.number', { where: attr.name }));
          return { k: 'num', v: Number(s), int: !/[.eE]/.test(s) };
        }
        if (kind === 'ref') {
          const m = /^#?\s*(\d+)$/.exec(text.trim());
          if (!m) throw new Error(t('step.edit.err.ref', { where: attr.name, classes: stepAttr.label(attr.type) }));
          return { k: 'ref', v: Number(m[1]) };
        }
        return stepAttr.parseValue(text);
      }
      /**
       * The value checked against the schema and the rules, and its step put into Ändringar; false with the reason shown when it
       * cannot be. @returns {Promise<boolean>}
       */
      async function apply() {
        if (st.busy || st.done) return false;
        st.busy = true; applyBtn.toggleAttribute('disabled', true); show(''); note(t('step.edit.checking'));
        try {
          const node = read();
          const refs = stepAttr.refsOf(node);
          const classes = refs.length ? await options.reader.classes(refs) : {};
          const known = Object.values(classes).filter(Boolean);
          const up = known.length ? await options.session.ancestors(options.release, known) : {};
          const ctx2 = { id, classOf: (r) => classes[r] || null, isA: (c, name) => !!(up[c] && up[c].up.includes(String(name).toUpperCase())),
            nameOf: (c) => (up[c] ? up[c].name : c), textMost: catalogue.LIMITS.entity_text_length };
          const value = stepAttr.checkAttribute(node, attr, desc, ctx2);
          const written = stepAttr.format(value, attr.type, desc);
          if (written === raw) throw new Error(t('step.edit.err.unchanged'));
          const broken = await rulesBroken(written, stepAttr.refsOf(current).concat(refs));
          if (broken.length) {
            throw new Error(broken.slice(0, 3).map((f) => (f.instance && f.instance !== id ? t('step.edit.err.rule.on', { rule: f.rule || f.category, on: f.instance, source: String(f.message || '').replace(/ is (FALSE|UNKNOWN) for .*$/, '') })
              : t('step.edit.err.rule', { rule: f.rule || f.category, source: String(f.message || '').replace(/ is (FALSE|UNKNOWN) for .*$/, '') }))).join(' '));
          }
          const args = { id, attributes: { [attr.name]: value } };
          if (!options.add) throw new Error(t('step.edit.err.noadd'));
          let out = options.add('set_entity_attributes', args) || {};
          if (out.pending && typeof out.pending.then === 'function') {
            note(String(out.error || ''));
            await out.pending.catch(() => null);
            out = options.add('set_entity_attributes', args) || {};
          }
          if (out.error) throw new Error(D.has('ai/core-words') ? D.require('ai/core-words').wordsOf(String(out.error)) : String(out.error));
          st.done = true;
          ui.toast.show(t('step.edit.added', { attr: attr.name, id: '#' + id }), { kind: 'ok' });
          if (options.onAdded) options.onAdded(out);
          close();
          return true;
        } catch (err) {
          show(String((err && err.message) || err));
          return false;
        } finally {
          st.busy = false; note('');
          if (!st.done) applyBtn.toggleAttribute('disabled', false);
        }
      }
      /**
       * The rules the change breaks, in IFClite's validation of a small file before and after (data/step-text ruleFile): the WHERE
       * rules of the record, of the records that refer to it and of those it refers to before or after (`targets`), and the INVERSE
       * counts of the latter; none when the rules cannot be tried here (the core tries the whole file when the step is made).
       * @param {string} written @param {number[]} targets
       */
      async function rulesBroken(written, targets) {
        try {
          const file = await options.reader.ruleFile(id, targets, stepAttr.RULE_RECORDS);
          const before = file.lines;
          if (!before.length) return [];
          const after = [stepAttr.replaceArg(before[0], stepAttr.parseRecord(before[0]), index, written)].concat(before.slice(1));
          const scope = [id].concat(file.referrers, targets);
          return await options.session.rules(options.release, options.fileSchema || options.release, before, after, scope, file.complete);
        } catch (err) {
          D.log('step-edit', err);
          return [];
        }
      }
      function close() {
        if (st.closed) return;
        st.closed = true;
        el.remove();
        if (options.onClose) options.onClose();
      }
      return { el, state: st, field: () => field, empty: () => empty, focus: () => { const input = el.querySelector('input, select'); if (input) /** @type {HTMLElement} */ (input).focus(); }, apply, close };
    }

    return { create };
  });
})();
