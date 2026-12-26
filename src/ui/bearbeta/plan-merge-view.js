// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Slå ihop två kopior* in a plan's inspector (P-378 a): this plan and another edited copy of it, merged against the version both came
 * from (data/plan-merge). The app proposes the version nearest the copy, and the person may choose another. What only one of them
 * changed is told in short; what both changed is a list of conflicts with a choice for each, and both sides' shapes on the map (this
 * plan's whole, the copy's dashed). Nothing is written before every conflict has its choice and the person presses Slå ihop; then the
 * plan as it was is kept as a version, and the merge is one step to undo. The other copy is never changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-merge-view', ['ui/base', 'ui/basic', 'viz/theme', 'data/geo', 'data/plan-merge'], (base, basic, theme, geo, planMerge) => {
    const { h, t, i18n, replace } = base;
    /** At most this many conflicts, and lines of what is taken, are listed; the buttons for all take the rest too. */
    const SHOWN = 40;
    const TAKEN = 8;
    const fmt = (n) => i18n.formatNumber(n);

    /**
     * @param {any} ctx shell context
     * @param {{ds: any, other: {id: string, name: string}, map: () => any, onDone: () => void, onClose: () => void}} o map: the plan's map
     *   (viz/ol-plan), or null in 3D; onDone: the plan was changed; onClose: the person closed the part
     */
    function create(ctx, o) {
      const el = h('div', { class: 'dm-stack-sm', 'data-plan-merge': o.other.id });
      const s = { busy: 'read', error: '', ours: /** @type {any} */ (null), theirs: /** @type {any} */ (null), bases: /** @type {any[]} */ ([]), baseId: '', choices: /** @type {Record<string, string>} */ ({}), result: /** @type {any} */ (null), shown: '' };
      let gone = false;
      const failed = (err) => { s.busy = ''; s.error = String((err && err.message) || err); D.log('plan-merge', err); draw(); };

      async function load() {
        s.busy = 'read'; draw();
        s.ours = await planMerge.stateOfDataset(o.ds.id); s.theirs = await planMerge.stateOfDataset(o.other.id);
        s.bases = await planMerge.bases(o.ds.id, o.other.id, ctx.store.get().datasets);
        if (gone) return;
        s.baseId = s.bases.length ? s.bases[0].id : ''; s.busy = '';
        again();
      }
      function again() {
        const from = s.bases.find((b) => b.id === s.baseId);
        s.result = from ? planMerge.merge(from.state, s.ours, s.theirs, s.choices) : null;
        if (s.shown && !(s.result && s.result.conflicts.some((c) => c.key === s.shown))) show('');
        draw();
      }
      async function apply() {
        if (s.busy || !s.result || s.result.open) return;
        s.busy = 'apply'; draw();
        const done = await planMerge.apply(o.ds.id, s.ours, s.result, { id: o.other.id, name: o.other.name, state: s.theirs });
        show('');
        ctx.shell.log(t('planmerge.done', { name: o.other.name, n: fmt(done.rows) }), 'ok');
        ctx.ui.toast.show(t('planmerge.done', { name: o.other.name, n: fmt(done.rows) }), { kind: 'ok' });
        o.onDone();
      }

      // ---- both sides on the map ------------------------------------------------------------------------------------
      const shapesOf = (c) => ['ours', 'theirs'].map((side) => ({ type: 'Feature', geometry: geo.parseGeometry(c.geometry[side]), properties: { side } })).filter((f) => f.geometry);
      /** A conflict's two shapes over the plan, or none. @param {string} key */
      function show(key) {
        const m = o.map();
        s.shown = '';
        if (!m || !m.drawShapes) return;
        const c = key && s.result ? s.result.conflicts.find((x) => x.key === key) : null;
        const tk = theme.tokens();
        m.drawShapes(c ? shapesOf(c) : [], (f) => (f.properties.side === 'ours' ? { color: tk.accent, weight: 3, fillOpacity: 0.1 } : { color: tk.warn, weight: 3, fillOpacity: 0.1, dashArray: '8 6' }));
        if (!c) { m.el.removeAttribute('data-plan-merge-shown'); return; }
        s.shown = key; m.el.setAttribute('data-plan-merge-shown', String(shapesOf(c).length)); m.fitShapes();
      }

      // ---- the part -------------------------------------------------------------------------------------------------
      const baseLabel = (b, i) => [t('planmerge.base.' + b.kind, { name: b.name, label: b.label }), b.day, i === 0 ? t('planmerge.base.nearest') : ''].filter(Boolean).join(', ');
      const side = (c, which) => (c.gone === which ? t('cde.send.conflict.deleted') : c[which] || (c.group === 'geometry' ? t('planmerge.shape') : t('planmerge.empty')));
      function conflictRow(c) {
        const pick = /** @type {any} */ (h('dm-select', { label: t('cde.merge.choice'), 'data-plan-merge-pick': c.key }));
        pick.options = [{ value: '', label: t('cde.merge.choice.none') }, { value: 'ours', label: t('cde.merge.choice.ours') }, { value: 'theirs', label: t('planmerge.choice.theirs') }];
        pick.value = s.choices[c.key] || '';
        pick.addEventListener('change', () => { if (pick.value) s.choices[c.key] = pick.value; else delete s.choices[c.key]; again(); });
        const name = c.group === 'egenskaper' ? c.fact : i18n.has('planmerge.group.' + c.group) ? t('planmerge.group.' + c.group) : i18n.has('plan.field.' + c.group) ? t('plan.field.' + c.group) : c.group;
        const m = o.map();
        return h('li', { class: 'dm-stack-xs', 'data-plan-merge-conflict': c.key },
          h('strong', { class: 'dm-small', text: `${c.label}: ${name}` }),
          h('span', { class: 'dm-small', text: t('planmerge.sides', { ours: side(c, 'ours'), theirs: side(c, 'theirs') }) }),
          c.base && c.group !== 'geometry' ? h('span', { class: 'dm-help dm-xs', text: t('planmerge.was', { base: c.base }) }) : null,
          h('div', { class: 'dm-row-wrap' }, pick,
            m && m.drawShapes && c.what === 'area' && shapesOf(c).length ? basic.button({ label: t('planmerge.map'), icon: 'eye', size: 'sm', variant: 'ghost', pressed: s.shown === c.key ? 'true' : 'false', title: t('planmerge.map.hint'), 'data-plan-merge-map': c.key, onClick: () => { show(s.shown === c.key ? '' : c.key); draw(); } }) : null));
      }
      function takenPart(taken) {
        // Of the plan's facts it is said which: that a merge moves the plan to another status is no small thing.
        const factOf = (/** @type {any} */ f) => `${i18n.has('plan.field.' + f.key) ? t('plan.field.' + f.key) : f.key}: ${f.from || t('planmerge.empty')} → ${f.to || t('planmerge.empty')}`;
        const line = (x) => h('li', { class: 'dm-small', text: t('planmerge.op.' + x.op, { text: x.facts ? `${x.text} (${x.facts.map(factOf).join('; ')})` : x.text }) });
        return h('div', { class: 'dm-stack-xs', 'data-plan-merge-taken': String(taken.length) },
          h('p', { class: 'dm-small', text: t(taken.length ? 'planmerge.taken' : 'planmerge.taken.none', { n: fmt(taken.length) }) }),
          h('ul', { class: 'dm-stack-xs' }, taken.slice(0, TAKEN).map(line), taken.length > TAKEN ? h('li', { class: 'dm-help dm-small', text: t('planstages.more', { n: fmt(taken.length - TAKEN) }) }) : null));
      }
      function draw() {
        if (gone) return;
        const parts = [h('p', { class: 'dm-help dm-small', text: t('planmerge.help', { name: o.other.name }) })];
        const close = basic.button({ title: t('tip.plan.merge.close'), label: t('common.close'), size: 'sm', variant: 'ghost', 'data-plan-merge-close': '', onClick: () => o.onClose() });
        if (s.busy === 'read') parts.push(h('dm-progress', { indeterminate: true, said: true, label: t('planmerge.reading') }));
        else if (!s.bases.length && !s.error) parts.push(h('p', { class: 'dm-small', 'data-plan-merge-nobase': '', text: t('planmerge.nobase') }));
        else if (s.bases.length) {
          const from = /** @type {any} */ (h('dm-select', { label: t('planmerge.base'), help: t('planmerge.base.help'), 'data-plan-merge-base': '' }));
          from.options = s.bases.map((b, i) => ({ value: b.id, label: baseLabel(b, i) }));
          from.value = s.baseId;
          from.addEventListener('change', () => { s.baseId = from.value; s.choices = {}; again(); });
          parts.push(from);
        }
        const r = s.busy === 'read' ? null : s.result;
        if (r) {
          parts.push(takenPart(r.taken));
          if (r.conflicts.length) {
            const all = (which) => { for (const c of r.conflicts) s.choices[c.key] = which; again(); };
            parts.push(h('div', { class: 'dm-stack-sm', 'data-plan-merge-conflicts': String(r.conflicts.length) },
              h('strong', { class: 'dm-small', text: t('planmerge.conflicts', { n: fmt(r.conflicts.length) }) }),
              h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('cde.merge.choice.all.ours'), size: 'sm', title: t('planmerge.all.ours.hint'), 'data-plan-merge-all': 'ours', onClick: () => all('ours') }),
                basic.button({ label: t('planmerge.all.theirs'), size: 'sm', title: t('planmerge.all.theirs.hint'), 'data-plan-merge-all': 'theirs', onClick: () => all('theirs') })),
              h('ul', { class: 'dm-stack-sm' }, r.conflicts.slice(0, SHOWN).map(conflictRow), r.conflicts.length > SHOWN ? h('li', { class: 'dm-help dm-small', text: t('planstages.more', { n: fmt(r.conflicts.length - SHOWN) }) }) : null)));
          }
          const nothing = !r.taken.length && !r.conflicts.length;
          if (r.open) parts.push(h('p', { class: 'dm-help dm-small', 'data-plan-merge-open': String(r.open), text: t('planmerge.open', { n: fmt(r.open) }) }));
          parts.push(h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('planmerge.apply'), icon: 'combine', size: 'sm', loading: s.busy === 'apply', disabled: !!r.open || nothing, title: t('planmerge.apply.hint'), 'data-plan-merge-apply': '', onClick: () => apply().catch(failed) }), close));
        } else parts.push(h('div', { class: 'dm-row-wrap' }, close));
        if (s.error) parts.push(h('p', { class: 'dm-error dm-small', text: s.error }));
        replace(el, ...parts);
      }
      const ready = load().catch(failed);
      return { el, state: s, ready, other: o.other, datasetId: o.ds.id, mapDrawn: () => { if (s.shown) show(s.shown); }, destroy: () => { show(''); gone = true; } };
    }
    return { create };
  });
})();
