// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Designalternativ (P-329), a panel of the model view's inspector: the questions left open in the design with their alternatives
 * (data/design-options), each a set of elements marked in the view; one alternative is shown at a time, in 3D and in plan, or all; the
 * alternatives are compared by number, volume, area and length per class; and the one chosen for good leaves the others' elements to
 * be deleted, a step in Ändringar.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/design-options-panel', ['ui/base', 'ui/basic', 'data/design-options'], (base, basic, designs) => {
    const { h, t, i18n, replace } = base;
    const DIGITS = { count: 0, volume: 2, grossVolume: 2, area: 1, grossArea: 1, length: 2 };

    /**
     * @param {{model: () => any, marked: () => number[], render: () => void, apply: () => void, remove: (ids: number[]) => Promise<{error?: string}>}} view
     *   model: the dataset; marked: the model's own elements marked; render: the inspector drawn again; apply: what is hidden has changed;
     *   remove: a step that deletes elements, into Ändringar
     */
    function create(view) {
      const s = { open: false, questions: /** @type {any[]} */ ([]), hidden: /** @type {Set<number>} */ (new Set()), readFor: '', name: '', names: /** @type {Record<string, string>} */ ({}), compared: '', rows: /** @type {any[]|null} */ (null), error: '', said: '' };
      const el = h('div', { class: 'dm-stack-sm', 'data-model-designs': '' });
      /** Under the view while the panel is closed and an alternative not shown is hidden: what is hidden, and the way back to everything. */
      const bar = h('div', { class: 'dm-whole-bar', role: 'status', 'data-model-designs-bar': '', hidden: true });
      function drawBar() {
        bar.hidden = s.open || !s.hidden.size;
        if (bar.hidden) { replace(bar); return; }
        const shown = s.questions.filter((q) => q.shown !== null);
        replace(bar, h('span', { class: 'dm-grow', text: t('designs.bar', { n: s.hidden.size, what: shown.map((q) => `${q.name}: ${q.shown}`).join(', ') }) }),
          basic.button({ label: t('designs.bar.all'), icon: 'eye', size: 'sm', title: t('designs.bar.all.tip'), 'data-model-designs-bar-all': '', onClick: () => run(keep(s.questions.map((q) => Object.assign({}, q, { shown: null })))) }),
          basic.button({ label: t('designs.title'), icon: 'copy', size: 'sm', variant: 'ghost', title: t('designs.hint'), 'data-model-designs-bar-open': '', onClick: () => toggle() }));
      }
      const fail = (err) => { s.error = String((err && err.message) || err); D.log('design-options', err); render(); };
      const run = (promise) => { promise.catch(fail); };
      const idOf = () => { const ds = view.model(); return ds ? ds.id : ''; };

      /** The ids hidden now, read from the file's own elements. */
      async function hide(id) {
        const guids = designs.hiddenOf(s.questions);
        const found = guids.length ? await designs.elementsOf(id, guids) : new Map();
        if (idOf() !== id) return;
        const next = new Set([...found.values()].map((x) => x.id)); const same = next.size === s.hidden.size && [...next].every((x) => s.hidden.has(x));
        s.hidden = next; drawBar();
        if (!same) view.apply();
      }
      async function compare(id) {
        const q = s.questions.find((x) => x.name === s.compared);
        const rows = q ? await designs.comparison(id, q.alternatives) : null;
        if (idOf() === id) s.rows = rows;
      }
      /** Reads the model's alternatives when it is another file than last time; asked again meanwhile, the same reading is waited for. */
      let reading = /** @type {Promise<void>} */ (Promise.resolve());
      const read = () => { const before = reading; reading = readNow().then(() => before.catch(() => {})); return reading; };
      async function readNow() {
        const ds = view.model(); if (!ds) return;
        const stamp = ds.id + ':' + (ds.updatedAt || '');
        if (s.readFor === stamp) return;
        s.readFor = stamp;
        const got = await designs.read(ds.id);
        if (idOf() !== ds.id) return;
        s.questions = got;
        await hide(ds.id); await compare(ds.id);
        render();
      }
      /** Keeps the questions, and shows what they say now. @param {any[]} questions */
      async function keep(questions) {
        const id = idOf(); if (!id) return;
        const got = await designs.write(id, questions);
        if (idOf() !== id) return;
        s.questions = got; s.error = ''; s.said = '';
        await hide(id); await compare(id);
        render();
      }
      /** The alternative shown in each question, for a view that is saved. @returns {Promise<Array<{question: string, shown: string|null}>>} */
      async function shown() { await read(); return s.questions.map((q) => ({ question: q.name, shown: q.shown })); }
      /** The alternatives a saved view was kept with, shown again. @param {Array<{question: string, shown: string|null}>} wanted @returns {Promise<string[]>} those that are gone */
      async function choose(wanted) {
        const id = idOf(); await read(); if (idOf() !== id) return [];
        const got = designs.chosen(s.questions, wanted);
        if (got.changed) { const kept = await designs.write(id, got.questions, true); if (idOf() !== id) return []; s.questions = kept; await hide(id); render(); }
        return got.missing;
      }
      /** A question changed, the others as they are. @param {any} q @param {any} more */
      const change = (q, more) => keep(s.questions.map((x) => (x === q ? Object.assign({}, x, more) : x)));
      const changeOne = (q, a, more) => change(q, { alternatives: q.alternatives.map((x) => (x === a ? Object.assign({}, x, more) : x)) });
      async function marked() {
        const guids = await designs.guidsOf(idOf(), view.marked());
        if (!guids.length) { s.said = t('designs.nomarked'); render(); }
        return guids;
      }
      async function addAlternative(q) {
        const name = String(s.names[q.name] || '').trim() || t('designs.alternative.default', { n: q.alternatives.length + 1 });
        if (q.alternatives.some((a) => a.name === name)) { s.said = t('designs.taken', { name }); render(); return; }
        const guids = await marked();
        if (!guids.length) return;
        delete s.names[q.name];
        await change(q, { alternatives: q.alternatives.concat([{ name, guids }]), shown: q.alternatives.length ? name : q.shown });
      }
      async function addMarked(q, a) { const guids = await marked(); if (guids.length) await changeOne(q, a, { guids: a.guids.concat(guids) }); }
      async function takeMarked(q, a) { const guids = new Set(await marked()); if (guids.size) await changeOne(q, a, { guids: a.guids.filter((g) => !guids.has(g)) }); }
      /** The alternative decided on: the elements that only the others have go, as a step the person approves in Ändringar. */
      async function decide(q, a) {
        const mine = new Set(a.guids);
        const found = await designs.elementsOf(idOf(), [...new Set(q.alternatives.filter((x) => x !== a).flatMap((x) => x.guids))].filter((g) => !mine.has(g)));
        const ids = [...found.values()].map((x) => x.id);
        if (!ids.length) { s.said = t('designs.decide.none'); render(); return; }
        const out = (await view.remove(ids)) || {};
        if (!out.error && q.shown !== a.name) await change(q, { shown: a.name });
        s.error = out.error ? String(out.error) : ''; s.said = out.error ? '' : t('designs.decide.done', { n: ids.length, name: a.name });
        render();
      }

      const lacks = (v) => v.of + v.told < v.count;
      const cell = (v, measure) => (!v.of && v.told ? t('designs.compare.told') : v.of ? i18n.formatNumber(v.value, { maximumFractionDigits: DIGITS[measure] }) + (lacks(v) ? ' *' : '') : '–');
      function table(q) {
        if (!s.rows || !s.rows.length) return h('p', { class: 'dm-help dm-small', text: t('designs.compare.none') });
        const partly = s.rows.some((r) => r.values.some((v) => v.of && lacks(v))); const told = s.rows.some((r) => r.values.some((v) => v.told));
        return h('div', { class: 'dm-stack-xs' }, h('div', { class: 'dm-clash-matrix' }, h('table', { class: 'dm-columns-table', 'data-model-designs-table': '' },
          h('thead', null, h('tr', null, h('th', { scope: 'col', text: t('designs.compare.what') }), ...q.alternatives.map((a) => h('th', { scope: 'col', text: a.name })))),
          h('tbody', null, ...s.rows.map((r) => h('tr', { 'data-model-designs-row': r.type + '|' + r.measure }, h('th', { scope: 'row', text: t('designs.measure.' + r.measure, { cls: r.type }) }), ...r.values.map((v) => h('td', { class: 'dm-num', text: cell(v, r.measure) }))))))),
        h('p', { class: 'dm-help dm-xs', text: t('designs.compare.source') + (partly ? ' ' + t('designs.compare.partly') : '') + (told ? ' ' + t('designs.compare.told.help') : '') }));
      }
      function questionPart(q) {
        const show = basic.select(t('designs.show'), [{ value: '', label: t('designs.show.all') }].concat(q.alternatives.map((a) => ({ value: a.name, label: a.name }))), q.shown || '', (v) => run(change(q, { shown: v || null })), { inline: '', title: t('designs.show.tip'), 'data-model-designs-show': q.name });
        const name = /** @type {any} */ (h('dm-input', { label: t('designs.alternative.name'), value: s.names[q.name] || '', inline: '', title: t('designs.alternative.name.tip'), 'data-model-designs-alternative-name': q.name }));
        name.addEventListener('input', () => { s.names[q.name] = String(name.value || ''); });
        return h('div', { class: 'dm-stack-xs', 'data-model-designs-question': q.name },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: q.name }), basic.button({ icon: 'x', size: 'sm', variant: 'ghost', label: t('designs.question.remove', { name: q.name }), title: t('designs.question.remove', { name: q.name }), 'icon-only': '', 'data-model-designs-remove': q.name, onClick: () => run(keep(s.questions.filter((x) => x !== q))) })),
          q.alternatives.length ? show : null,
          ...q.alternatives.map((a) => h('div', { class: 'dm-row-wrap dm-named-row', 'data-model-designs-alternative': a.name }, h('span', { class: 'dm-small dm-grow', text: t('designs.alternative.count', { name: a.name, n: a.guids.length }) }),
            h('div', { class: 'dm-row' }, basic.button({ icon: 'plus', size: 'sm', variant: 'ghost', label: t('designs.alternative.add', { name: a.name }), title: t('designs.alternative.add', { name: a.name }), 'icon-only': '', 'data-model-designs-more': a.name, onClick: () => run(addMarked(q, a)) }),
            basic.button({ icon: 'minus', size: 'sm', variant: 'ghost', label: t('designs.alternative.take', { name: a.name }), title: t('designs.alternative.take', { name: a.name }), 'icon-only': '', 'data-model-designs-less': a.name, onClick: () => run(takeMarked(q, a)) }),
            q.alternatives.length > 1 ? basic.button({ icon: 'check', size: 'sm', variant: 'ghost', label: t('designs.decide'), title: t('designs.decide.tip', { name: a.name }), 'data-model-designs-decide': a.name, onClick: () => run(decide(q, a)) }) : null,
            basic.button({ icon: 'x', size: 'sm', variant: 'ghost', label: t('designs.alternative.remove', { name: a.name }), title: t('designs.alternative.remove', { name: a.name }), 'icon-only': '', 'data-model-designs-drop': a.name, onClick: () => run(change(q, { alternatives: q.alternatives.filter((x) => x !== a) })) })))),
          name, h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('designs.alternative.new'), icon: 'plus', size: 'sm', title: t('designs.alternative.new.tip'), 'data-model-designs-alternative-new': q.name, onClick: () => run(addAlternative(q)) }),
            q.alternatives.length > 1 ? basic.button({ label: t('designs.compare'), icon: 'table', size: 'sm', pressed: String(s.compared === q.name), title: t('designs.compare.tip'), 'data-model-designs-compare': q.name, onClick: () => { s.compared = s.compared === q.name ? '' : q.name; run(compare(idOf()).then(render)); } }) : null),
          s.compared === q.name && q.alternatives.length > 1 ? table(q) : null);
      }
      function addQuestion() {
        const name = s.name.trim() || t('designs.question.default', { n: s.questions.length + 1 });
        if (s.questions.some((q) => q.name === name)) { s.said = t('designs.taken', { name }); render(); return; }
        s.name = '';
        run(keep(s.questions.concat([{ name, shown: null, alternatives: [] }])));
      }
      function render() {
        if (!s.open) return;
        const name = /** @type {any} */ (h('dm-input', { label: t('designs.question.name'), value: s.name, inline: '', title: t('designs.question.name.tip'), 'data-model-designs-name': '' }));
        name.addEventListener('input', () => { s.name = String(name.value || ''); });
        replace(el, s.questions.length ? null : h('p', { class: 'dm-help dm-small', text: t('designs.none') }), ...s.questions.map(questionPart), name,
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('designs.question.new'), icon: 'plus', size: 'sm', title: t('designs.question.new.tip'), 'data-model-designs-new': '', onClick: addQuestion })),
          h('p', { class: 'dm-help dm-xs', role: 'status', 'data-model-designs-said': '', text: s.said }), s.error ? h('p', { class: 'dm-error dm-small', 'data-model-designs-error': '', text: s.error }) : null);
      }
      function toggle() { s.open = !s.open; s.said = ''; s.error = ''; drawBar(); if (s.open) { render(); run(read()); } view.render(); }
      return { el, bar, state: s,
        /** The model's ids hidden by the alternatives not shown. */
        hidden: () => s.hidden,
        toggle, shown, choose,
        /** The model has been drawn: its alternatives are read when the file is another. */
        attach: () => run(read()),
        reset() { Object.assign(s, { open: false, questions: [], hidden: new Set(), readFor: '', name: '', names: {}, compared: '', rows: null, error: '', said: '' }); drawBar(); },
      };
    }
    return { create };
  });
})();
