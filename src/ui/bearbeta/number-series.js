// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Numrera i följd in Ändra de markerade (P-122): a mark or a name for each of the marked elements, counted from a first number, as
 * set_attributes steps (IfcElement.Tag or IfcRoot.Name). The first number says how many digits: 01 gives 01, 02 … 10. The order is
 * the one they were marked in, the names they have, or their place: storey by storey from below, then in rows from the top of the
 * plan down, each from the left. The bar code (Pset_ManufacturerOccurrence.BarCode, P-435) names the thing itself, for its reuse; it
 * is a property, so each element has a step of its own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/number-series', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t } = base;
    const ATTRIBUTES = ['tag', 'name', 'barcode'];
    const ORDERS = ['marked', 'place', 'name'];
    /** Elements within this many metres of each other in height, or across a row, are on the same storey or row. */
    const BAND = 1;
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

    /** The elements in the order chosen. @param {any[]} elements @param {string} order @param {((id: number) => number[]|null)|undefined} centre */
    function ordered(elements, order, centre) {
      const list = elements.map((e, i) => ({ e, i, c: order === 'place' && centre ? centre(e.id) : null }));
      if (order === 'name') list.sort((a, b) => collator.compare(String(a.e.name || ''), String(b.e.name || '')) || a.i - b.i);
      if (order === 'place') {
        // Bands from the lowest and the highest one, so that two elements never change order over a rounding edge of their own.
        const band = (rows, k, up) => { rows.sort((a, b) => (up ? a.c[k] - b.c[k] : b.c[k] - a.c[k])); let n = 0; let at = rows.length ? rows[0].c[k] : 0; for (const r of rows) { if (Math.abs(r.c[k] - at) > BAND) { n++; at = r.c[k]; } r[k] = n; } };
        const placed = list.filter((x) => x.c);
        band(placed, 2, true);
        for (const z of new Set(placed.map((x) => x[2]))) band(placed.filter((x) => x[2] === z), 1, false);
        placed.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a.c[0] - b.c[0] || a.i - b.i);
        return placed.concat(list.filter((x) => !x.c)).map((x) => x.e);
      }
      return list.map((x) => x.e);
    }
    /** The n first marks of a series, or null when the first number is none. @param {{prefix: string, start: string, suffix: string}} f @param {number} n */
    function marks(f, n) {
      const start = f.start.trim();
      if (!/^\d{1,9}$/.test(start)) return null;
      return Array.from({ length: n }, (_, i) => f.prefix + String(Number(start) + i).padStart(start.length, '0') + f.suffix);
    }

    /** The marks of a list, each after its type's name and counted within the type: an element without one has the prefix alone. @param {any} f @param {string[]} types the type's name of each */
    function typed(f, types) {
      const seen = new Map();
      return types.map((name) => { const list = seen.get(name) || seen.set(name, marks(Object.assign({}, f, { prefix: name ? name + (f.prefix || '-') : f.prefix }), types.filter((x) => x === name).length)).get(name); return list ? list.shift() : ''; });
    }
    /** @param {{elements: Array<{id: number, name?: string}>, typeName?: (id: number) => string, centre?: (id: number) => number[]|null, max: number, render: () => void}} options max: the most items of a step; typeName: the name of an element's type, '' without one */
    function create(options) {
      const s = { attribute: '', prefix: '', start: '01', suffix: '', order: 'marked', typed: false, open: false };
      const orders = () => ORDERS.filter((o) => o !== 'place' || options.centre);
      const nameOf = (/** @type {number} */ id) => (options.typeName ? options.typeName(id) : '');
      const known = () => options.elements.some((e) => nameOf(e.id));
      const named = (/** @type {any[]} */ list) => (marks(s, 1) && s.typed && known() ? typed(s, list.map((e) => nameOf(e.id))) : marks(s, list.length));
      const preview = () => {
        const n = options.elements.length; const list = named(s.typed ? ordered(options.elements, s.order, options.centre) : options.elements);
        return !list ? t('numberseries.err.start') : n > 3 ? `${list[0]}, ${list[1]} … ${list[n - 1]}` : list.join(', ');
      };
      function row() {
        const line = h('span', { class: 'dm-help dm-xs', role: 'status', 'data-number-series-preview': '', text: preview() });
        const field = (key) => {
          const input = /** @type {any} */ (h('dm-input', { label: t('numberseries.' + key), value: s[key], inline: '', title: t('numberseries.' + key + '.tip'), 'data-number-series': key }));
          input.addEventListener('input', () => { s[key] = String(input.value || ''); line.textContent = preview(); });
          return input;
        };
        const byType = () => { const box = /** @type {any} */ (h('dm-switch', { label: t('numberseries.typed'), title: t('numberseries.typed.tip'), 'data-number-series': 'typed' })); box.checked = s.typed; box.addEventListener('change', () => { s.typed = !!box.checked; line.textContent = preview(); }); return box; };
        const el = /** @type {HTMLDetailsElement} */ (h('details', { class: 'dm-more', 'data-number-series-part': '', open: s.open ? true : null },
          h('summary', { text: t('numberseries.title'), 'data-tip': t('numberseries.tip') }),
          h('div', { class: 'dm-model-tool-fields' },
            basic.select(t('numberseries.attribute'), [{ value: '', label: '–' }].concat(ATTRIBUTES.map((a) => ({ value: a, label: t('numberseries.attribute.' + a) }))), s.attribute, (v) => { s.attribute = v; options.render(); }, { inline: '', 'data-number-series': 'attribute' }),
            s.attribute && known() ? byType() : null,
            ...(s.attribute ? [field('prefix'), field('start'), field('suffix'), basic.select(t('numberseries.order'), orders().map((o) => ({ value: o, label: t('numberseries.order.' + o) })), s.order, (v) => { s.order = v; line.textContent = preview(); }, { inline: '', title: t('numberseries.order.tip'), 'data-number-series': 'order' })] : [])),
          s.attribute ? line : null));
        el.addEventListener('toggle', () => { s.open = el.open; });
        return el;
      }
      /** The steps, none when no attribute is chosen. @returns {{steps: any[], error?: string}} */
      function steps() {
        if (!s.attribute) return { steps: [] };
        const list = ordered(options.elements, s.order, options.centre); const names = named(list);
        if (!names) return { steps: [], error: t('numberseries.err.start') };
        if (s.attribute === 'barcode') return { steps: list.map((e, i) => ({ tool: 'set_properties', args: { ids: [e.id], pset: 'Pset_ManufacturerOccurrence', properties: [{ name: 'BarCode', value: names[i] }] } })) };
        const items = list.map((e, i) => ({ id: e.id, [s.attribute]: names[i] })); const out = [];
        for (let i = 0; i < items.length; i += options.max) out.push({ tool: 'set_attributes', args: { items: items.slice(i, i + options.max) } });
        return { steps: out };
      }
      return { state: s, row, steps };
    }
    return { create, ordered, marks, typed };
  });
})();
