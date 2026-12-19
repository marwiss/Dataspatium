// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's drawings in Visualisera (K7, B-143): the chosen drawing of the model's definition (data/model-drawings) with its
 * settings and a preview of its sheet (viz/model-sheets), drawn again shortly after a setting changes. A plan has its storey, cut
 * height, view depth and the doors' and windows' label (an attribute or a property, by its path); a section its letter, direction,
 * line and view depth; an elevation its side; each its phase after Pset_*Common.Status (everything, a demolition plan or what
 * will stand), the phases of the work whose elements alone it shows (B3: the model's IfcTask, when it has any) and the model's
 * document (IfcDocumentInformation) that fills the title block; under *Fler alternativ* the rule, as
 * IDS's applicability. The settings are kept in the model dataset's file, not in the IFC file; *Ny ritning* adds a copy of the
 * drawing and *Ta bort* removes it. The sheet is out as SVG or PDF through the chart's export; Exportera gives them all.
 * B-147: *Skriv ritningarna i modellen* turns the definition into steps (viz/model-sheets' ifcStepsOf: create_drawing for a drawing
 * the model lacks, update_drawing for one it has, and the materials' hatching) and hands them to the model's change set in Bearbeta
 * as the card Native IFC does; the definition remembers each drawing's GlobalId, found by its name once the model has it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-form', ['ui/base', 'ui/basic', 'data/model-drawings', 'data/datasets'], (base, basic, drawings, datasets) => {
    const { h, t, i18n, replace } = base;
    /** How long after a change the preview is drawn again and the definition kept (ms). */
    const WAIT = 400;
    const SIDE_NAMES = { '-y': '−Y', '+x': '+X', '+y': '+Y', '-x': '−X' };

    /** A drawing's name in the list. @param {any} d */
    function titleOf(d) {
      const phase = d.phase ? ` (${t('drawing.form.phase.' + d.phase)})` : '';
      if (d.kind === 'plan') return `${t('drawing.plan')} ${d.storey}${phase}`;
      if (d.kind === 'section') return `${t('drawing.section', { name: `${d.id}-${d.id}` })}${phase}`;
      return `${t('drawing.form.elevation', { side: SIDE_NAMES[d.side] || d.side })}${phase}`;
    }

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
      const about = h('p', { class: 'dm-help dm-small', 'data-drawing-about': '' });
      const preview = h('div', { class: 'dm-stack-sm' }, img, about);
      let def = null; let storeys = []; let docs = []; let phases = []; let url = ''; let timer = 0; let turn = 0; let gone = false; let built = null; let writing = false;
      const sheets = () => D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));

      const number = (label, value, set, attrs = {}) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ type: 'number', step: '0.1', label }, attrs)));
        el.value = typeof value === 'number' ? String(value) : '';
        el.addEventListener('change', () => { const v = String(el.value).trim().replace(',', '.'); set(v === '' ? undefined : Number(v)); later(true); });
        return el;
      };
      const text = (label, value, set, attrs = {}) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ label }, attrs)));
        el.value = value || '';
        el.addEventListener('change', () => { set(String(el.value).trim() || undefined); later(true); });
        return el;
      };
      const choose = (label, opts, value, set, attrs = {}) => basic.select(label, opts, value, (v) => { set(v); later(true); }, attrs);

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
      function render() {
        const d = def.drawings[state.index] || def.drawings[0];
        if (!d) { replace(side); return; }
        const pick = basic.select(t('drawing.form.drawing'), def.drawings.map((x, i) => ({ value: String(i), label: titleOf(x) })), String(state.index),
          (v) => { state.index = Number(v); if (options.onPick) options.onPick(state.index); render(); later(false); }, { 'data-drawing-pick': '' });
        const fields = [];
        if (d.kind === 'plan') {
          fields.push(choose(t('drawing.form.storey'), storeys.map((s) => ({ value: s, label: s })), d.storey, (v) => { d.storey = v; }, { 'data-drawing-storey': '' }),
            number(t('drawing.form.cut'), d.cut, (v) => { d.cut = v; }, { help: t('drawing.form.cut.help'), 'data-drawing-cut': '' }),
            number(t('drawing.form.depth'), d.depth, (v) => { d.depth = v; }, { help: t('drawing.form.depth.plan'), 'data-drawing-depth': '' }),
            text(t('drawing.form.labels'), d.labels, (v) => { d.labels = v; }, { help: t('drawing.form.labels.help'), placeholder: 'Tag', 'data-drawing-labels': '' }));
        } else if (d.kind === 'section') {
          fields.push(text(t('drawing.form.letter'), d.id, (v) => { d.id = v || 'A'; }, { 'data-drawing-letter': '' }),
            choose(t('drawing.form.axis'), [{ value: 'y', label: t('drawing.form.axis.y') }, { value: 'x', label: t('drawing.form.axis.x') }], d.axis, (v) => { d.axis = v; }, { 'data-drawing-axis': '' }),
            number(t('drawing.form.at'), d.at, (v) => { d.at = v; }, { help: t('drawing.form.at.help'), 'data-drawing-at': '' }),
            number(t('drawing.form.depth'), d.depth, (v) => { d.depth = v; }, { help: t('drawing.form.depth.section'), 'data-drawing-depth': '' }));
        } else {
          fields.push(choose(t('drawing.form.side'), drawings.SIDES.map((s) => ({ value: s, label: SIDE_NAMES[s] })), d.side, (v) => { d.side = v; }, { 'data-drawing-side': '' }));
        }
        fields.push(choose(t('drawing.form.phase'), drawings.PHASES.map((p) => ({ value: p, label: t('drawing.form.phase.' + (p || 'all')) })), d.phase || '', (v) => { d.phase = v || undefined; },
          { help: t('drawing.form.phase.help'), 'data-drawing-phase': '' }));
        if (phases.length) fields.push(phasesField(d));
        if (docs.length) {
          fields.push(choose(t('drawing.form.document'), [{ value: '', label: t('drawing.form.document.none') }].concat(docs.map((x) => ({ value: x.identification, label: [x.identification, x.name].filter(Boolean).join(' ') }))),
            d.document || '', (v) => { d.document = v || undefined; }, { 'data-drawing-document': '' }));
        }
        const rule = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', mono: true, label: t('drawing.form.rule'), help: t('drawing.form.rule.help'), 'data-drawing-rule': '' }));
        rule.value = d.include ? JSON.stringify(d.include) : '';
        rule.addEventListener('change', () => {
          const v = String(rule.value).trim();
          try { d.include = v ? JSON.parse(v) : undefined; later(true); } catch (err) { about.textContent = t('drawing.form.rule.bad', { message: String((err && err.message) || err) }); }
        });
        const add = basic.button({ label: t('drawing.form.add'), icon: 'plus', size: 'sm', title: t('drawing.form.add.hint'), 'data-drawing-add': '',
          onClick: () => { const copy = JSON.parse(JSON.stringify(d)); delete copy.ifc; def.drawings.splice(state.index + 1, 0, copy); state.index++; if (options.onPick) options.onPick(state.index); render(); later(true); } });
        const remove = basic.button({ label: t('drawing.form.remove'), icon: 'trash-2', size: 'sm', title: t('drawing.form.remove.hint'), disabled: def.drawings.length < 2, 'data-drawing-remove': '',
          onClick: () => { if (def.drawings.length < 2) return; def.drawings.splice(state.index, 1); state.index = Math.max(0, state.index - 1); if (options.onPick) options.onPick(state.index); render(); later(true); } });
        const write = options.ctx ? basic.button({ label: t('drawing.form.write'), icon: 'save', size: 'sm', loading: writing, title: t('drawing.form.write.hint'), 'data-drawing-write': '', onClick: () => writeAll() }) : null;
        replace(side, pick, h('div', { class: 'dm-form-grid' }, ...fields),
          h('details', { class: 'dm-more' }, h('summary', { text: t('common.more') }), rule),
          h('div', { class: 'dm-row-wrap' }, add, remove, write),
          h('p', { class: 'dm-help dm-xs', text: t('drawing.form.about') }));
      }

      async function draw(keep) {
        const mine = ++turn;
        about.textContent = t('drawing.form.busy');
        try {
          // The definition checked before it is drawn and kept: a wrong path or rule says so here and keeps the last good one.
          const clean = drawings.normalise(def, storeys);
          if (keep) await drawings.write(id, clean);
          const mod = await sheets();
          const ds = await datasets.get(id);
          const got = await mod.sheetsOf(ds, clean, state.index);
          if (gone || mine !== turn) return;
          if (!got.sheets.length) { built = null; img.removeAttribute('src'); about.textContent = t('drawing.form.nosheet'); return; }
          built = D.require('viz/plan-sheet').build(got.sheets[0]);
          const next = URL.createObjectURL(new Blob([built.pages[0]], { type: 'image/svg+xml' }));
          if (url) URL.revokeObjectURL(url);
          url = next; img.src = url;
          about.textContent = t('drawing.form.sheet', { scale: i18n.formatNumber(built.scale), n: state.index + 1, of: def.drawings.length });
        } catch (err) {
          if (options.log) options.log(String((err && err.message) || err), 'error');
          if (!gone && mine === turn) about.textContent = String((err && err.message) || err);
        }
      }
      function later(keep) { clearTimeout(timer); timer = setTimeout(() => draw(keep), WAIT); }

      /**
       * Every drawing of the definition as steps to the model's change set in Bearbeta (B-147), as the card Native IFC hands its
       * steps over; the GlobalIds of the drawings the model has are kept in the definition.
       */
      async function writeAll() {
        if (writing || !def) return;
        writing = true; render();
        try {
          const clean = drawings.normalise(def, storeys);
          const mod = await sheets();
          const got = await mod.ifcStepsOf(await datasets.get(id), clean, { nameOf: titleOf });
          if (gone) return;
          got.drawings.forEach((d, i) => { if (d.ifc && def.drawings[i]) def.drawings[i].ifc = d.ifc; });
          await drawings.write(id, def);
          if (!got.steps.some((s) => /_drawing$/.test(s.tool))) { about.textContent = t('drawing.form.write.none'); return; }
          options.ctx.store.set({ selectedId: id, openModelAi: { datasetId: id, mode: 'change', steps: got.steps } });
          options.ctx.shell.activate('bearbeta');
        } catch (err) {
          if (options.log) options.log(String((err && err.message) || err), 'error');
          if (!gone) about.textContent = String((err && err.message) || err);
        } finally { writing = false; if (!gone) render(); }
      }
      /** The GlobalIds of the drawings the model has by their names, remembered in the definition (after the change set's approval). */
      async function remember() {
        const known = await drawings.inModel(id);
        let found = false;
        for (const d of def.drawings) {
          if (d.ifc && known.some((x) => x.guid === d.ifc)) continue;
          const hit = known.find((x) => x.name.toLowerCase() === titleOf(d).toLowerCase() && !def.drawings.some((o) => o.ifc === x.guid));
          if (hit) { d.ifc = hit.guid; found = true; }
        }
        if (found && !gone) await drawings.write(id, def);
      }

      (async () => {
        try {
          def = await drawings.read(id);
          const meta = await datasets.get(id);
          storeys = ((meta && meta.model && meta.model.storeys) || []).map((s) => String(s.name));
          docs = await drawings.documentsOf(id);
          phases = (await drawings.phasesOf(id)).filter((p, i, all) => all.findIndex((x) => x.name === p.name) === i);
          if (gone) return;
          if (!(state.index >= 0 && state.index < def.drawings.length)) state.index = 0;
          render();
          draw(false);
          await remember();
        } catch (err) { about.textContent = String((err && err.message) || err); }
      })();

      /** The sheet shown, as SVG or PDF. */
      async function blob(format) {
        if (!built) await draw(false);
        if (!built) throw new Error(t('drawing.form.nosheet'));
        const mod = await sheets();
        if (format === 'pdf') return D.require('viz/plan-sheet').toPdf(built, { title: titleOf(def.drawings[state.index]) });
        return new Blob([mod.svgOfBuilt([built])], { type: 'image/svg+xml' });
      }
      return { side, preview, blob, dispose: () => { gone = true; clearTimeout(timer); if (url) URL.revokeObjectURL(url); url = ''; } };
    }
    return { create, titleOf };
  });
})();
