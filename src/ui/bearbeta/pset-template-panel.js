// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Egenskapsmallar under Modellera: property set templates of the project's own (IfcPropertySetTemplate with IfcSimplePropertyTemplate
 * properties, in the model's IfcProjectLibrary), made by hand as a step of the change set, the same as the AI's (define_pset_template
 * in ai/write-tools). For when IFC's own sets (Pset_…) have no place for a property: the person names the set and its properties; the
 * app invents none (B-134). The model's templates are read from its file by data/ifc-step (templatesOf), without Python, and one can
 * be taken into the form to change it (the core changes a template of the same name in place). Ändra in the inspector then offers a
 * template's properties for the elements it applies to, typed by its measure (ui/bearbeta/element-edit).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/pset-template-panel', ['ui/base', 'ui/basic', 'data/model', 'data/ifc-step'], (base, basic, model, step) => {
    const { h, t, replace } = base;
    /** The measures offered, all values of IfcValue that set_properties writes (the core's value_measures); IfcLabel first. */
    const MEASURES = ['IfcLabel', 'IfcText', 'IfcBoolean', 'IfcInteger', 'IfcReal', 'IfcLengthMeasure', 'IfcPositiveLengthMeasure', 'IfcAreaMeasure', 'IfcVolumeMeasure'];
    /** Gäller: the template types (IfcPropertySetTemplateTypeEnum) by what the form calls them; the core's default first. */
    const APPLIES = { override: 'PSET_TYPEDRIVENOVERRIDE', occurrence: 'PSET_OCCURRENCEDRIVEN', type: 'PSET_TYPEDRIVENONLY' };
    /** buildingSMART's own sets, which no template of the project's may be named as (the write tools refuse them too). */
    const RESERVED = /^(pset|qto)_/i;
    /** An empty property row. */
    const blank = () => ({ name: '', description: '', measure: 'IfcLabel', values: '' });

    /**
     * The step's arguments from the form's state, or an error to show (in the app's language).
     * @param {{name: string, description: string, applies: string, cls: string, props: Array<{name: string, description: string, measure: string, values: string}>}} f
     * @returns {{args?: any, error?: string}}
     */
    function argsOf(f) {
      const name = f.name.trim();
      if (!name) return { error: t('model.psettemplate.noname') };
      if (RESERVED.test(name)) return { error: t('model.psettemplate.reserved') };
      const rows = f.props.filter((p) => p.name.trim() || p.description.trim() || p.values.trim());
      if (!rows.length) return { error: t('model.psettemplate.noprop') };
      if (rows.some((p) => !p.name.trim())) return { error: t('model.psettemplate.propname') };
      const classes = f.cls.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
      const properties = rows.map((p) => {
        const measure = MEASURES.includes(p.measure) ? p.measure : 'IfcLabel';
        const values = measure === 'IfcLabel' ? p.values.split(/[,;]/).map((v) => v.trim()).filter(Boolean) : [];
        return { name: p.name.trim(), description: p.description.trim() || null, measure, values: values.length ? values : null };
      });
      return { args: { name, description: f.description.trim() || null, applicable_entity: classes.length ? classes : null, template_type: APPLIES[f.applies] || null, library: null, properties } };
    }

    /**
     * The panel. `datasetId` gives the model's dataset, whose templates are listed; `add(tool, args)` puts a step in the change set
     * and returns the write tools' result ({error} when refused, {note} when the naming deserves advice).
     * @param {{datasetId?: () => string|null, add: (tool: string, args: any) => any}} options
     */
    function create(options) {
      const el = h('div', { class: 'dm-stack-sm', 'data-pset-template-panel': '' });
      const s = { templates: /** @type {any[]} */ ([]), loading: false, form: { name: '', description: '', applies: 'override', cls: '', props: [blank()] }, error: '', note: '' };

      /** The model's own templates, read from its file. */
      async function load() {
        const id = options.datasetId ? options.datasetId() : null;
        if (!id) { s.templates = []; render(); return; }
        s.loading = true; render();
        try {
          const file = await model.original(id);
          s.templates = file ? ((await step.templates(file.bytes)).templates || []) : [];
        } catch (err) { s.error = String((err && err.message) || err); }
        s.loading = false; render();
      }
      /** A template of the model taken into the form, to change or add to it under its own name. @param {any} x */
      function edit(x) {
        const applies = Object.keys(APPLIES).find((k) => APPLIES[k] === x.templateType) || 'override';
        s.form = { name: x.name, description: x.description || '', applies, cls: (x.applicable || []).filter((c) => c !== 'IfcObject').join(', '),
          props: (x.properties || []).map((p) => ({ name: p.name || '', description: p.description || '', measure: MEASURES.includes(p.measure) ? p.measure : 'IfcLabel', values: (p.values || []).join(', ') })) };
        if (!s.form.props.length) s.form.props = [blank()];
        s.error = ''; s.note = ''; render();
      }
      function make() {
        const got = argsOf(s.form);
        if (got.error) { s.error = got.error; s.note = ''; render(); return; }
        const out = options.add('define_pset_template', got.args) || {};
        if (out.error) { s.error = String(out.error); s.note = ''; render(); return; }
        // The write tools' naming advice (country-origin-project_Name, PascalCase) is told in the app's language.
        s.error = ''; s.note = t('model.psettemplate.added', { name: got.args.name }) + (out.note ? ' ' + t('model.psettemplate.advice') : '');
        s.form = { name: '', description: '', applies: 'override', cls: '', props: [blank()] };
        render();
      }
      /** A text field of the form or of a property row. */
      const field = (label, value, attr, onSet) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value, inline: '' }, attr)));
        input.addEventListener('change', () => onSet(String(input.value || '')));
        return input;
      };
      /** A line of a template of the model: its name, what it applies to and its properties, with Ändra. @param {any} x */
      function templateLine(x) {
        const props = (x.properties || []).map((p) => (p.values ? `${p.name} (${p.values.join('/')})` : `${p.name} (${p.measure || 'IfcLabel'})`)).join(', ');
        return h('div', { class: 'dm-row-wrap', 'data-pset-template-item': x.name },
          h('span', { class: 'dm-small dm-grow', text: t('model.psettemplate.item', { name: x.name, applies: (x.applicable || []).join(', ') || 'IfcObject', props }) }),
          basic.button({ icon: 'pencil', size: 'sm', variant: 'ghost', title: t('model.psettemplate.edit.tip', { name: x.name }), 'aria-label': t('model.psettemplate.edit.tip', { name: x.name }), 'data-pset-template-edit': x.name, onClick: () => edit(x) }));
      }
      function propRow(p, i) {
        const label = p.measure === 'IfcLabel';
        return h('div', { class: 'dm-row-wrap', 'data-pset-template-prop': String(i) },
          field(t('model.psettemplate.prop.name'), p.name, { 'data-pset-template-prop-name': String(i), title: t('model.psettemplate.prop.name.tip') }, (v) => { p.name = v; }),
          field(t('model.psettemplate.prop.description'), p.description, { 'data-pset-template-prop-description': String(i) }, (v) => { p.description = v; }),
          basic.select(t('model.psettemplate.prop.measure'), MEASURES.map((m) => ({ value: m, label: t('model.psettemplate.measure.' + m) })), p.measure, (v) => { p.measure = v; render(); }, { inline: '', 'data-pset-template-prop-measure': String(i) }),
          label ? field(t('model.psettemplate.prop.values'), p.values, { 'data-pset-template-prop-values': String(i), title: t('model.psettemplate.prop.values.tip') }, (v) => { p.values = v; }) : null,
          s.form.props.length > 1 ? basic.button({ icon: 'x', size: 'sm', variant: 'ghost', title: t('model.psettemplate.prop.remove'), 'aria-label': t('model.psettemplate.prop.remove'), 'data-pset-template-prop-remove': String(i), onClick: () => { s.form.props.splice(i, 1); render(); } }) : null);
      }
      function render() {
        const f = s.form;
        replace(el,
          h('h4', { text: t('model.psettemplate.title') }),
          h('p', { class: 'dm-help dm-xs', text: t('model.psettemplate.hint') }),
          s.loading ? h('p', { class: 'dm-help dm-xs', 'data-pset-template-loading': '', text: t('model.psettemplate.loading') })
            : s.templates.length ? h('div', { class: 'dm-stack-sm', 'data-pset-template-list': String(s.templates.length) }, ...s.templates.map(templateLine))
              : h('p', { class: 'dm-help dm-xs', 'data-pset-template-none': '', text: t('model.psettemplate.none') }),
          h('div', { class: 'dm-row-wrap' },
            field(t('model.psettemplate.name'), f.name, { 'data-pset-template-name': '', title: t('model.psettemplate.name.tip') }, (v) => { f.name = v; }),
            field(t('model.psettemplate.description'), f.description, { 'data-pset-template-description': '' }, (v) => { f.description = v; }),
            basic.select(t('model.psettemplate.applies'), Object.keys(APPLIES).map((k) => ({ value: k, label: t('model.psettemplate.applies.' + k) })), f.applies, (v) => { f.applies = v; }, { inline: '', title: t('model.psettemplate.applies.tip'), 'data-pset-template-type': '' }),
            field(t('model.psettemplate.class'), f.cls, { 'data-pset-template-class': '', title: t('model.psettemplate.class.tip') }, (v) => { f.cls = v; })),
          ...f.props.map(propRow),
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('model.psettemplate.prop.add'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('model.psettemplate.prop.add.tip'), 'data-pset-template-prop-add': '', onClick: () => { f.props.push(blank()); render(); } }),
            basic.button({ label: t('model.psettemplate.make'), icon: 'check', size: 'sm', title: t('model.psettemplate.make.tip'), 'data-pset-template-make': '', onClick: make }),
            options.datasetId ? basic.button({ label: t('model.psettemplate.reload'), icon: 'rotate-cw', size: 'sm', variant: 'ghost', title: t('model.psettemplate.reload.tip'), 'data-pset-template-reload': '', onClick: () => { void load(); } }) : null),
          s.note ? h('p', { class: 'dm-help dm-xs', 'data-pset-template-note': '', text: s.note }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-pset-template-error': '', text: s.error }) : null);
      }
      render();
      void load();
      return { el, state: s, load, render, edit };
    }
    return { create, argsOf, MEASURES, APPLIES };
  });
})();
