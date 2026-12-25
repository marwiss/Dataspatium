// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Varianter (P-999), under the steps in Ändringar: one of the steps with up to four other values (data/step-variants), one
 * under the other for each of area, volume, climate and cost so that none is out of sight in a narrow inspector (P-1376), counted as Nyckeltal counts them (analysis/live-figures) and without the core; Räkna exakt lets the
 * core make each variant on a copy. What has no value says so and is never a zero. The model and the steps are as they were until one is
 * chosen: then its step takes the old one's place, and the change set is previewed and approved as always.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/step-variants', ['ui/base', 'ui/basic', 'data/step-variants', 'ai/write-tools', 'ai/many-steps', 'ai/core-words'], (base, basic, variants, writeTools, many, coreWords) => {
    const { h, t, i18n, replace } = base;
    const FIGURES = ['floor', 'wall', 'volume', 'climate', 'cost'];
    const n = (/** @type {number} */ v, /** @type {number} */ d) => i18n.formatNumber(v, { maximumFractionDigits: d });
    const short = (/** @type {string} */ text) => (text.length > 60 ? text.slice(0, 59) + '\u2026' : text);
    /** The steps with an element of a type as thick as its type, which the core reads from it. @param {any[]} ops @param {any[]} types */
    const widened = (ops, types) => many.each(ops).map((/** @type {any} */ op) => { const type = op && /^create_(wall|slab)$/.test(op.tool) && !op.thickness && op.type ? types.find((x) => String(x.ref) === String(op.type)) : null; return type && type.width > 0 ? Object.assign({}, op, { thickness: type.width }) : op; });

    /**
     * @param {{datasetId: string, changeset: () => any, types: () => any[], storeys: () => any[], swap: (ops: any[], from: number, count: number) => boolean, said: (text: string) => void, stepText?: (op: any) => string}} o
     *   stepText: a step's words as the list of steps has them; changeset: the open one; storeys: the storeys with their plans; swap: the change set's steps are these now, `count` from `from` on being others
     * @returns {(ops: any[]) => HTMLElement|null} the part for the steps, null when none has a value to vary
     */
    function create(o) {
      const el = h('div', { class: 'dm-stack-sm', 'data-variants': '' });
      const s = { open: false, at: -1, key: '', text: '', refs: /** @type {any[]} */ ([]), busy: '', error: '', exact: false, cols: /** @type {any[]|null} */ (null) };
      let sources = /** @type {any[]} */ ([]); let seen = /** @type {any[]} */ ([]); let turn = 0;
      const sourceNow = () => sources.find((x) => x.at === s.at) || sources[sources.length - 1];
      const valueNow = () => { const list = sourceNow().values; return list.find((/** @type {any} */ x) => x.key === s.key) || list[0]; };
      const forget = () => { turn++; s.cols = null; s.busy = ''; s.error = ''; s.exact = false; };
      const labelOf = (/** @type {any} */ v) => (sourceNow().group ? v.label : t('variants.value.' + v.key) + (v.unit ? ` (${v.unit})` : ''));
      const saidOf = (/** @type {any} */ value, /** @type {any} */ v) => (value.key === 'type' ? (value.options.find((/** @type {any} */ x) => x.ref === v) || { name: value.label }).name : n(v, 3) + (value.unit ? (value.unit === '°' ? '°' : ' ' + value.unit) : ''));

      /** The figures of one column's steps. @param {any} live @param {any} col @param {any} source */
      async function count(live, col, source) {
        const got = await live.of(o.datasetId, FIGURES, col.bytes ? { ops: col.ops, storeys: o.storeys(), candidate: col.bytes } : { ops: widened(col.ops, o.types()), storeys: o.storeys() });
        // The step varied is one that only the core can do: the figures would be those of the model without it.
        col.apart = source.count === 1 && got.left.includes(col.ops[source.at].tool);
        col.figures = got.figures; col.left = got.left.length; col.bytes = null;
      }
      /** The variants made and counted; with `exact` each is first made by the core on a copy of the model. @param {boolean} exact */
      async function compare(exact) {
        const cs = o.changeset(); const source = sourceNow(); const value = valueNow(); if (!cs || !source || s.busy) return;
        let list = s.refs.slice();
        if (value.key !== 'type') { const got = variants.numbers(s.text); if (got.wrong) { s.error = t('variants.err.number', { text: got.wrong }); s.cols = null; draw(); return; } list = got.list; }
        list = list.filter((v) => v !== value.value);
        if (!list.length || list.length > variants.MOST) { s.error = t(list.length ? 'variants.err.many' : 'variants.err.none', { n: variants.MOST }); s.cols = null; draw(); return; }
        const my = ++turn; s.error = ''; s.exact = exact;
        const cols = [{ now: true, value: value.value, ops: cs.ops.slice() }].concat(list.map((v) => Object.assign({ now: false, value: v, ops: [] }, variants.variant(cs, source, value.key, v)))).map((x) => /** @type {any} */ (Object.assign(x, { said: saidOf(value, x.value) })));
        s.busy = t('variants.counting'); s.cols = null; draw();
        try {
          const live = await D.ensure(['kontrollera'], () => D.require('analysis/live-figures'));
          for (const [i, col] of cols.entries()) {
            if (my !== turn) return;
            if (col.error !== undefined) { col.error = coreWords.wordsOf(col.error) || t('variants.err.step'); continue; }
            if (exact) {
              s.busy = t('variants.exact.busy', { i: i + 1, n: cols.length }); draw();
              try {
                const out = await D.require('data/ifc-ops').previewChangeset(o.datasetId, writeTools.toModel(Object.assign({}, cs, { ops: col.ops })), { changesetId: cs.id });
                col.bytes = out.bytes; col.errors = Number(out.report && out.report.errors) || 0;
              } catch (err) {
                // Python or the internet refused stops all of them; a step the core refuses is that variant's.
                if (err && /** @type {any} */ (err).name === 'ConsentError') throw err;
                col.error = coreWords.refusalOf(err); continue;
              }
            }
            await count(live, col, source);
          }
          if (my !== turn) return;
          s.cols = cols;
        } catch (err) { if (my !== turn) return; D.log('variants', err); s.error = String((err && /** @type {any} */ (err).message) || err); }
        s.busy = ''; draw();
      }
      /** @param {any} col */
      function choose(col) {
        const source = sourceNow(); const said = col.said;
        if (!o.swap(col.ops, source.at, source.count)) return;
        forget(); s.open = false; s.text = ''; s.refs = []; o.said(t('variants.chosen', { value: said }));
      }

      /** Why a figure has no value, by what is missing: what has not been fetched or counted is another matter than what the model lacks (P-1377). @param {string} missing */
      const lacks = (missing) => t(missing === 'climate' || missing === 'climatebr18' ? 'variants.unfetched' : missing === 'step' ? 'variants.uncounted' : 'variants.missing');
      /** A figure of a variant: its number with the difference to the step as it is, or in words why there is none. @param {any} col @param {string} id @param {any} first the figures of the step as it is */
      function cell(col, id, first) {
        const attrs = { class: 'dm-num', 'data-variants-cell': id }; const f = col.figures.find((/** @type {any} */ x) => x.id === id);
        const missing = col.apart ? 'step' : f.missing; if (missing) return h('td', Object.assign({ 'data-missing': missing }, attrs), h('span', { class: 'dm-help dm-xs', text: lacks(missing) }));
        const digits = id === 'cost' ? 0 : 1; const was = !col.now && !first.apart && first.figures ? first.figures.find((/** @type {any} */ x) => x.id === id) : null; const diff = was && !was.missing ? f.value - was.value : 0;
        return h('td', Object.assign({ 'data-value': String(f.value) }, attrs), h('div', { text: `${n(f.value, digits)} ${f.unit}` }),
          Math.abs(diff) >= 0.5 / 10 ** digits ? h('div', { class: 'dm-help dm-xs', 'data-variants-diff': String(diff), text: (diff > 0 ? '+' : '\u2212') + n(Math.abs(diff), digits) }) : null,
          f.without ? h('div', { class: 'dm-warn dm-xs', 'data-variants-without': String(f.without), text: t('variants.without', { n: f.without }) }) : null);
      }
      const nameOf = (/** @type {any} */ c) => [h('div', { text: c.said }), c.now ? h('div', { class: 'dm-help dm-xs', text: t('variants.now') }) : null];
      /** A figure with a row for each variant under it, or one line when none of them has it. @param {string} id @param {any[]} counted @param {any} first */
      function group(id, counted, first) {
        const f = counted.map((c) => c.figures.find((/** @type {any} */ x) => x.id === id)); const none = f.length && !counted.some((c) => c.apart) && f.every((x) => x.missing && x.missing === f[0].missing) ? f[0].missing : '';
        const head = h('th', { scope: 'rowgroup', colspan: none ? null : '2', text: t('livefig.' + id) });
        return h('tbody', { 'data-variants-row': id }, none ? h('tr', null, head, cell(counted[0], id, first)) : h('tr', null, head),
          ...(none ? [] : counted.map((c) => h('tr', { 'data-variants-of': String(c.value) }, h('td', null, ...nameOf(c)), cell(c, id, first)))));
      }
      /** @param {any[]} cols */
      function table(cols) {
        const first = cols[0]; const counted = cols.filter((c) => c.figures); const left = Math.max(0, ...counted.map((c) => (c.apart ? 0 : c.left)));
        const why = Array.from(new Set(FIGURES.map((id) => { const f = counted.length ? counted[0].figures.find((/** @type {any} */ x) => x.id === id) : null; return f && f.missing ? t('board.missing.' + f.missing) : ''; }).filter(Boolean)));
        const notes = [counted.some((c) => c.apart) ? t('variants.apart') : '', left ? t('model.plan.meter.left', { n: left }) : '', ...Array.from(new Set(counted.flatMap((c) => c.figures.map((/** @type {any} */ f) => f.source).filter(Boolean)))).map((source) => t('livefig.source', { source }))].filter(Boolean);
        const refused = cols.filter((c) => c.error !== undefined).map((c) => h('p', { class: 'dm-warn dm-small', 'data-variants-refused': String(c.value), text: t('variants.refused', { value: c.said, error: c.error }) }));
        const exact = s.exact ? null : h('div', null, basic.button({ label: t('variants.exact'), icon: 'cpu', size: 'sm', title: t('variants.exact.tip'), 'data-variants-exact': '', onClick: () => { void compare(true); } }));
        // Nothing to show before the core has counted: the line that says so, and the button (G384).
        if (!s.exact && counted.length && counted.every((c) => c.apart)) return h('div', { class: 'dm-stack-xs', 'data-variants-apart': '' }, h('p', { class: 'dm-small', text: t('variants.apart') }), ...refused, exact);
        return h('div', { class: 'dm-stack-xs' }, h('table', { class: 'dm-columns-table', 'data-variants-table': s.exact ? 'exact' : 'draft' },
          ...(counted.length ? FIGURES.map((id) => group(id, counted, first)) : []),
          h('tbody', null, h('tr', null, h('th', { scope: 'rowgroup', colspan: '2', text: t('variants.title.pick') })),
            ...cols.map((c) => h('tr', { 'data-variants-column': String(c.value) }, h('td', null, ...nameOf(c)), h('td', { class: 'dm-num' }, c.error !== undefined ? h('span', { class: 'dm-help dm-xs', text: t('variants.no') })
              : c.now ? null : basic.button({ label: t('variants.choose'), icon: 'check', size: 'sm', title: t('variants.choose.tip', { value: c.said }), 'data-variants-choose': String(c.value), onClick: () => choose(c) })))))),
        ...refused,
        ...cols.filter((c) => c.errors).map((c) => h('p', { class: 'dm-warn dm-small', text: t('variants.errors', { value: c.said, n: c.errors }) })),
        why.length ? h('p', { class: 'dm-help dm-xs', 'data-variants-missing': '', text: why.join(' ') }) : null,
        notes.length ? h('p', { class: 'dm-help dm-xs', 'data-variants-notes': '', text: notes.join(' ') }) : null,
        exact);
      }
      /** The types chosen, each taken away by its button, and a list to take one more from. @param {any} value */
      function typeFields(value) {
        const left = value.options.filter((/** @type {any} */ x) => !s.refs.includes(x.ref));
        return [left.length && s.refs.length < variants.MOST ? basic.select(t('variants.types'), [{ value: '', label: t('variants.types.pick') }].concat(left.map((/** @type {any} */ x) => ({ value: String(x.ref), label: x.name }))), '', (/** @type {string} */ v) => { const one = value.options.find((/** @type {any} */ x) => String(x.ref) === v); if (one) { s.refs.push(one.ref); forget(); draw(); } }, { inline: '', title: t('variants.types.tip'), 'data-variants-types': '' }) : null,
          s.refs.length ? h('div', { class: 'dm-row-wrap' }, ...s.refs.map((ref) => basic.button({ label: saidOf(value, ref), icon: 'x', size: 'sm', variant: 'ghost', title: t('variants.types.remove', { name: saidOf(value, ref) }), 'data-variants-type': String(ref), onClick: () => { s.refs = s.refs.filter((x) => x !== ref); forget(); draw(); } }))) : null];
      }
      function form() {
        const source = sourceNow(); const value = valueNow();
        const title = (/** @type {any} */ x) => { const op = seen[x.at]; return `${i18n.formatNumber(x.at + 1)}. ${x.title || short((o.stepText && o.stepText(op)) || '') || (i18n.has('ai.tool.' + op.tool) ? t('ai.tool.' + op.tool) + (op.name ? ': ' + op.name : '') : short(writeTools.describe(op)))}`; };
        const step = sources.length > 1 ? basic.select(t('variants.step'), sources.map((x) => ({ value: String(x.at), label: title(x) })), String(source.at), (/** @type {string} */ v) => { s.at = Number(v); s.key = ''; s.text = ''; s.refs = []; forget(); draw(); }, { inline: '', title: t('variants.step.tip'), 'data-variants-step': '' }) : h('p', { class: 'dm-small', text: title(source) });
        const which = basic.select(t('variants.what'), source.values.map((/** @type {any} */ x) => ({ value: x.key, label: labelOf(x) })), value.key, (/** @type {string} */ v) => { s.key = v; s.text = ''; s.refs = []; forget(); draw(); }, { inline: '', title: t('variants.what.tip'), 'data-variants-what': '' });
        const numberField = () => {
          const input = /** @type {any} */ (h('dm-input', { label: t('variants.values'), value: s.text, inline: '', placeholder: t('variants.values.example'), title: t('variants.values.tip', { n: variants.MOST }), 'data-variants-values': '' }));
          input.addEventListener('input', () => { s.text = String(input.value || ''); });
          input.addEventListener('keydown', (/** @type {KeyboardEvent} */ ev) => { if (ev.key === 'Enter') { ev.preventDefault(); void compare(false); } });
          return input;
        };
        return [step, which, h('p', { class: 'dm-help dm-small', 'data-variants-now': '', text: t('variants.is', { value: saidOf(value, value.value) }) }), ...(value.key === 'type' ? typeFields(value) : [numberField()]),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('variants.compare'), icon: 'table', size: 'sm', loading: !!s.busy, disabled: !!s.busy, title: t('variants.compare.tip'), 'data-variants-compare': '', onClick: () => { void compare(false); } })),
          s.busy ? h('p', { class: 'dm-help dm-small', role: 'status', text: s.busy }) : null, s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-variants-error': '', text: s.error }) : null, s.cols ? table(s.cols) : null];
      }
      function draw() {
        replace(el, h('div', null, basic.button({ label: t('variants.title'), icon: 'table', size: 'sm', variant: 'ghost', title: t('variants.tip'), 'aria-expanded': String(s.open), 'data-variants-open': '', onClick: () => { s.open = !s.open; draw(); } })), ...(s.open && sources.length ? form() : []));
      }
      return (ops) => {
        // Another step, or one more: what was compared is of other steps than these.
        const same = seen.length === ops.length && seen.every((x, i) => x === ops[i]); const had = sources.map((x) => x.values.length).join();
        if (!same) { const at = seen[s.at]; seen = ops.slice(); forget(); if (at && seen[s.at] !== at) { s.at = -1; s.key = ''; s.text = ''; s.refs = []; } }
        sources = variants.sources(ops, o.types());
        if (!sources.length) return null;
        if (!same || !el.firstChild || had !== sources.map((x) => x.values.length).join()) draw();
        return el;
      };
    }
    return { create };
  });
})();
