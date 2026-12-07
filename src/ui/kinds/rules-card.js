// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Regler med paragraf* in Kontrollera for an IFC model (PLAN 28 step 7, P5): on the person's press the wheel measures the
 * model (data/ifc-ops.ruleMeasuresOf, which may start Python as the other cards do) and data/rule-library tries the measures against
 * its rules. Each rule shows its section, its status and the elements, worst first, and on a second press the section's text in force
 * from Boverket's statute book (api/bfs, with consent), with a warning when the rule's words no longer stand in it. The card always
 * says that it is a support and that a person says which doors and ramps a section applies to. *Som IDS-fil* makes the rules an IDS
 * dataset (data/rule-library toIds), one specification per rule named by its section, and *Gör kontrollpunkter* makes a control
 * point per rule that found elements (data/control-plan fromRules). Nothing in the model's file changes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/rules-card', ['ui/base', 'data/rule-library'], (base, library) => {
    const { h, t, i18n, replace } = base;
    const BADGE = { ok: 'ok', warn: 'warn', fail: 'error', unknown: null, none: null };
    /** Elements shown per rule. */
    const SHOWN = 5;

    /** @param {any} ctx @param {any} ds the model dataset */
    function card(ctx, ds) {
      const { ui } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'rules' });
      const st = { busy: false, error: '', results: /** @type {any[]|null} */ (null), sections: /** @type {Record<string, any>} */ ({}), ids: /** @type {any} */ (null), points: /** @type {any} */ (null) };
      async function run() {
        if (st.busy) return;
        st.busy = true; st.error = ''; st.results = null; draw();
        try {
          st.results = library.evaluate(await D.require('data/ifc-ops').ruleMeasuresOf(ds.id));
          D.require('data/process-guide').mark(ds.id, 'rules', { ok: !st.results.some((r) => r.status === 'fail') }).catch((err) => D.log('process-guide', err));
        } catch (err) { st.error = String((err && err.message) || err); }
        st.busy = false; draw();
      }
      async function show(rule) {
        const s = st.sections[rule.id] = { busy: true, error: '', got: null };
        draw();
        try { s.got = await library.verify(rule); } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; draw();
      }
      /** The rules as an IDS file among the datasets, named by the file's title. */
      async function asIds() {
        if (st.ids && st.ids.busy) return;
        st.ids = { busy: true }; draw();
        try {
          const title = 'SE-Dataspatium_Regler';
          const xml = library.toIds({ title, instructions: (rule) => `${t('rulelib.rule.' + rule.id)}. ${t('rulelib.ids.instr.' + rule.measure)}` });
          const meta = await D.require('io/import').run(new File([xml], title + '.ids', { type: 'application/xml' }), { format: 'ids' }, null, title);
          st.ids = { name: meta.name || title, id: meta.id };
        } catch (err) { st.ids = { error: String((err && err.message) || err) }; }
        draw();
      }
      /** A control point per rule that found elements, in the model's control plan. */
      async function toPoints() {
        if (!st.results || (st.points && st.points.busy)) return;
        st.points = { busy: true }; draw();
        try { st.points = { made: await D.require('data/control-plan').fromRules(ds.id, st.results) }; } catch (err) { st.points = { error: String((err && err.message) || err) }; }
        draw();
      }
      const value = (rule, v, also) => (rule.also && v !== null && also && also.every((x) => x !== null)
        ? t('rulelib.value.size', { a: i18n.formatNumber(v, { maximumFractionDigits: 2 }), b: also.map((x) => i18n.formatNumber(x, { maximumFractionDigits: 2 })).join(' × ') })
        : v === null ? t('rulelib.value.none') : rule.measure === 'ramps' ? t('rulelib.value.slope', { n: i18n.formatNumber(1 / v, { maximumFractionDigits: 1 }) }) : rule.unit === 'count' ? t('rulelib.value.count', { n: v }) : t('rulelib.value.metres', { v: i18n.formatNumber(v, { maximumFractionDigits: 2 }) }));
      /** The section's text in force, its version and source, and whether the rule's words still stand in it. */
      function sectionPart(rule) {
        const s = st.sections[rule.id];
        if (!s) return null;
        if (s.busy) return h('p', { class: 'dm-help dm-xs', text: t('rulelib.section.loading') });
        if (s.error) return h('p', { class: 'dm-error dm-small', 'data-rules-section-error': rule.id, text: s.error });
        const sec = s.got.section;
        return h('div', { class: 'dm-stack-xs', 'data-rules-section': rule.id, 'data-rules-changed': String(s.got.changed) },
          s.got.changed ? h('p', { class: 'dm-error dm-small', text: t('rulelib.changed', { written: rule.written, quote: rule.quote }) }) : h('p', { class: 'dm-help dm-xs', text: t('rulelib.unchanged', { written: rule.written }) }),
          h('strong', { class: 'dm-small', text: s.got.label }), h('p', { class: 'dm-small dm-pre-wrap', 'data-bfs-text': '', text: sec.text }),
          h('p', { class: 'dm-help dm-xs', text: t('bfs.source.line', { link: sec.link || library.reference(rule), inforce: sec.inForce || '–', updated: sec.updated || '–' }) }));
      }
      function rulePart(r) {
        const rule = r.rule;
        const counts = ['fail', 'warn', 'unknown', 'ok'].filter((k) => r.counts[k]).map((k) => t('rulelib.count.' + k, { n: i18n.formatNumber(r.counts[k]) })).join(' · ');
        const shown = r.items.filter((x) => x.status !== 'ok').slice(0, SHOWN);
        const rest = r.items.filter((x) => x.status !== 'ok').length - shown.length;
        return h('div', { class: 'dm-stack-xs', 'data-rules-rule': rule.id, 'data-rules-status': r.status },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('rulelib.rule.' + rule.id) }), h('dm-badge', { text: t('rulelib.status.' + r.status), kind: BADGE[r.status] })),
          h('p', { class: 'dm-help dm-xs', text: library.reference(rule) + ' · ' + t('rulelib.rule.' + rule.id + '.help') }),
          counts ? h('p', { class: 'dm-small', 'data-rules-counts': '', text: counts }) : null,
          shown.length ? h('ul', { class: 'dm-stack-xs' }, shown.map((x) => h('li', { class: x.status === 'fail' ? 'dm-small dm-error' : 'dm-small', 'data-rules-item': x.guid, 'data-rules-item-status': x.status, text: `${x.label} (${x.guid}): ${value(rule, x.value, x.also)}` }))) : null,
          rest > 0 ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: i18n.formatNumber(rest) }) }) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('rulelib.section'), icon: 'book-open', size: 'sm', loading: !!(st.sections[rule.id] && st.sections[rule.id].busy), title: t('rulelib.section.hint'), 'data-rules-show': rule.id, onClick: () => show(rule) })),
          sectionPart(rule));
      }
      function draw() {
        replace(el,
          h('h3', { text: t('rulelib.title') }),
          h('p', { class: 'dm-help', text: t('rulelib.help') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('rulelib.run'), icon: 'ruler', size: 'sm', loading: st.busy, title: t('rulelib.run.hint'), 'data-rules-run': '', onClick: run }),
            ui.button({ label: t('rulelib.ids'), icon: 'list-checks', size: 'sm', variant: 'ghost', loading: !!(st.ids && st.ids.busy), title: t('rulelib.ids.hint'), 'data-rules-ids': '', onClick: asIds })),
          st.ids && st.ids.error ? h('p', { class: 'dm-error dm-small', 'data-rules-ids-error': '', text: st.ids.error }) : null,
          st.ids && st.ids.id ? h('p', { class: 'dm-help dm-xs', 'data-rules-ids-done': st.ids.id, text: t('rulelib.ids.done', { name: st.ids.name }) }) : null,
          st.error ? h('p', { class: 'dm-error dm-small', 'data-rules-error': '', text: st.error }) : null,
          st.results ? st.results.map(rulePart) : null,
          st.results && st.results.some((r) => r.items.length) ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('rulelib.points'), icon: 'square-check', size: 'sm', variant: 'ghost',
            loading: !!(st.points && st.points.busy), title: t('rulelib.points.hint'), 'data-rules-points': '', onClick: toPoints })) : null,
          st.points && st.points.error ? h('p', { class: 'dm-error dm-small', 'data-rules-points-error': '', text: st.points.error }) : null,
          st.points && typeof st.points.made === 'number' ? h('p', { class: 'dm-help dm-xs', 'data-rules-points-made': String(st.points.made), text: t('rulelib.points.made', { n: st.points.made }) }) : null,
          st.results ? h('p', { class: 'dm-help dm-xs', text: t('rulelib.support') }) : null);
      }
      draw();
      return el;
    }
    return { card };
  });
})();
