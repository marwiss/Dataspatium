// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Hämta mallar under Egenskapsmallar (P-110): property set templates of a template file (an IFC file of the organisation or the
 * project, opened from the computer) or of another model of the workspace, taken into this model's project library as
 * define_pset_template steps. The file is read by data/ifc-step's worker and only its templates are used; nothing of it is written
 * before the person has chosen the templates and approved the steps. What a step cannot carry is said for each template: IFC's own
 * sets (Pset_, Qto_), quantity templates, and properties of other kinds than single values and lists of choices.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/template-fetch', ['ui/base', 'ui/basic', 'platform/files', 'data/datasets', 'data/model', 'data/ifc-step', 'ai/write-tools'], (base, basic, files, datasets, model, step, writeTools) => {
    const { h, t, i18n, replace } = base;
    /** The kinds of simple property template a step writes; without a kind the reader found one of them. */
    const KINDS = ['P_SINGLEVALUE', 'P_ENUMERATEDVALUE'];

    /**
     * What each template of a file gives: the step's arguments, the notes to show, and why it cannot be taken when it cannot.
     * @param {any[]} templates data/ifc-step's @param {string[]} own the names the model has, whose templates the step changes in place
     * @returns {Array<{name: string, args: any, notes: string[], refused: string}>}
     */
    function offers(templates, own) {
      const seen = new Set();
      return templates.map((x) => {
        const notes = []; const quantity = /^QTO_/.test(x.templateType || '');
        const props = (x.properties || []).filter((p) => !p.kind || KINDS.includes(p.kind));
        const left = (x.properties || []).length - props.length + (Number(x.omitted) || 0);
        const properties = props.map((p) => ({ name: p.name, description: p.description, measure: p.values ? 'IfcLabel' : p.measure || 'IfcLabel', values: p.values }));
        const args = { name: x.name, description: x.description, applicable_entity: x.applicable.length ? x.applicable : null, template_type: x.templateType && x.templateType !== 'NOTDEFINED' ? x.templateType : null, library: null, properties };
        let refused = '';
        if (/^(pset|qto)_/i.test(x.name)) refused = t('templatefetch.standard');
        else if (quantity) refused = t('templatefetch.quantity');
        else if (!properties.length) refused = t('templatefetch.empty');
        else if (seen.has(x.name.toLowerCase())) refused = t('templatefetch.twice');
        else refused = String(writeTools.call(writeTools.create('trial'), 'define_pset_template', args).error || '');
        seen.add(x.name.toLowerCase());
        if (!refused && left) notes.push(t('templatefetch.left', { n: left }));
        if (!refused && own.some((n) => n.toLowerCase() === x.name.toLowerCase())) notes.push(t('templatefetch.exists'));
        return { name: x.name, args, notes, refused };
      });
    }

    /**
     * @param {{datasetId?: () => string|null, own: () => string[], add: (tool: string, args: any) => any, edit: (template: any) => void}} options
     *   own: the names of the model's templates; edit: a template taken into the panel's form
     */
    function create(options) {
      const el = h('details', { class: 'dm-more', 'data-template-fetch': '' });
      const s = { models: /** @type {any[]} */ ([]), from: '', source: '', templates: /** @type {any[]} */ ([]), offers: /** @type {ReturnType<typeof offers>} */ ([]), chosen: new Set(), busy: false, note: '', error: '' };
      el.addEventListener('toggle', () => { if (/** @type {HTMLDetailsElement} */ (el).open && !s.models.length) void listModels(); });
      async function listModels() {
        const here = options.datasetId ? options.datasetId() : null;
        const all = await datasets.list();
        s.models = all.filter((d) => d.model && d.model.format === 'ifc' && d.id !== here).map((d) => ({ id: String(d.id), name: String(d.name || d.id) }));
        render();
      }
      /** A file's or a model's templates read and offered. @param {File|string} source */
      async function take(source) {
        s.busy = true; s.error = ''; s.note = ''; s.offers = []; s.chosen = new Set(); s.source = typeof source === 'string' ? source : ''; render();
        try {
          const original = typeof source === 'string' ? await model.original(source) : null;
          const bytes = typeof source === 'string' ? original && original.bytes : new Uint8Array(await source.arrayBuffer());
          s.from = typeof source === 'string' ? (s.models.find((x) => x.id === source) || {}).name || '' : source.name;
          s.templates = bytes ? (await step.templates(bytes)).templates : [];
          s.offers = offers(s.templates, options.own());
          s.offers.forEach((x, i) => { if (!x.refused) s.chosen.add(i); });
          if (!s.offers.length) s.error = t('templatefetch.none', { name: s.from });
        } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; render();
      }
      /** The chosen templates as steps, in the file's order. */
      function fetchChosen() {
        s.error = ''; let n = 0;
        for (const i of Array.from(s.chosen).sort((a, b) => a - b)) {
          const out = options.add('define_pset_template', s.offers[i].args) || {};
          if (out.error) { s.error = `${s.offers[i].name}: ${out.error}`; break; }
          s.chosen.delete(i); n++;
        }
        s.note = n ? t('templatefetch.added', { n }) : '';
        render();
      }
      function line(x, i) {
        const box = /** @type {any} */ (h('dm-switch', { label: x.name, disabled: x.refused ? true : null, 'data-template-fetch-item': x.name }));
        box.checked = s.chosen.has(i);
        box.addEventListener('change', () => { if (box.checked) s.chosen.add(i); else s.chosen.delete(i); render(); });
        const props = x.args.properties.map((p) => p.name).join(', ');
        return h('div', { class: 'dm-stack-xs' }, h('div', { class: 'dm-row' }, h('div', { class: 'dm-grow' }, box),
          x.refused ? null : basic.button({ icon: 'pencil', size: 'sm', variant: 'ghost', title: t('templatefetch.edit.tip', { name: x.name }), 'aria-label': t('templatefetch.edit.tip', { name: x.name }), 'data-template-fetch-edit': x.name, onClick: () => options.edit(s.templates[i]) })),
        h('span', { class: 'dm-help dm-xs', text: [props, ...x.notes, x.refused].filter(Boolean).join(' · ') }));
      }
      function render() {
        const open = /** @type {HTMLDetailsElement} */ (el).open;
        replace(el, h('summary', { text: t('templatefetch.title'), 'data-tip': t('templatefetch.tip') }),
          h('div', { class: 'dm-stack-sm' },
            h('div', { class: 'dm-row-wrap' },
              basic.button({ label: t('templatefetch.file'), icon: 'upload', size: 'sm', variant: 'ghost', loading: s.busy, title: t('templatefetch.file.tip'), 'data-template-fetch-file': '', onClick: async () => { const [file] = await files.pick({ accept: '.ifc' }); if (file) void take(file); } }),
              s.models.length ? basic.select(t('templatefetch.model'), [{ value: '', label: '–' }].concat(s.models.map((x) => ({ value: x.id, label: x.name }))), s.source, (v) => { if (v) void take(v); }, { inline: '', 'data-template-fetch-model': '' }) : null),
            ...s.offers.map(line),
            s.offers.length ? basic.button({ label: t('templatefetch.add', { n: i18n.formatNumber(s.chosen.size) }), icon: 'plus', size: 'sm', disabled: s.chosen.size ? null : true, title: t('templatefetch.add.tip'), 'data-template-fetch-add': '', onClick: fetchChosen }) : null,
            s.note ? h('p', { class: 'dm-help dm-xs', role: 'status', 'data-template-fetch-note': '', text: s.note }) : null,
            s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-template-fetch-error': '', text: s.error }) : null));
        /** @type {HTMLDetailsElement} */ (el).open = open;
      }
      render();
      // What a file gave and is not fetched yet waits for the panel drawn next, as the form does (P-1250).
      const here = options.datasetId ? options.datasetId() : null;
      if (here) D.require('ui/bearbeta/unsaved').attach({ datasetId: here, key: 'template-fetch', name: t('templatefetch.title'), el: null,
        read: () => (s.chosen.size ? { from: s.from, source: s.source, templates: s.templates, chosen: Array.from(s.chosen) } : null),
        write: (d) => { s.from = d.from; s.source = d.source; s.templates = d.templates; s.chosen = new Set(d.chosen); s.offers = offers(d.templates, options.own()); /** @type {HTMLDetailsElement} */ (el).open = true; render(); } });
      /** The offers against the model's templates as they are now, the choice as it was. */
      function again() { if (s.templates.length) { s.offers = offers(s.templates, options.own()); render(); } }
      return { el, state: s, take, fetchChosen, render, again };
    }
    return { create, offers };
  });
})();
