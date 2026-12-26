// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Nyckeltal, a section of the model view's inspector (P-990): two or three figures the person has chosen, counted again a moment after
 * each step of Ändringar while the section is open (analysis/live-figures), with the difference the steps make. The choice is kept in
 * the browser for every model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/live-figures-section', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, i18n, replace } = base;
    /** How long after the last change the figures are counted, so that drawing stays smooth (ms). */
    const WAIT = 300;
    /** @param {{dataset: () => any, draft: () => {ops: any[], storeys: any[], candidate: Uint8Array|null}}} o the model shown and what is drawn in it */
    function create(o) {
      const el = h('div', { class: 'dm-stack-sm', 'data-live-figures': '' });
      const s = { chosen: /** @type {string[]|null} */ (null), choosing: false, got: /** @type {any} */ (null), error: '', key: '', drawn: '', candidate: /** @type {any} */ (null) }; let timer = 0; let turn = 0;
      const kit = () => D.ensure(['kontrollera'], () => D.require('analysis/live-figures'));
      const open = () => { const fold = /** @type {any} */ (el.closest('dm-collapsible')); return el.isConnected && !!fold && !!fold.open; };
      const n = (v, d) => i18n.formatNumber(v, { maximumFractionDigits: d });
      /** Counted when the section is open and something has changed since. */
      function sync() { clearTimeout(timer); if (open()) timer = window.setTimeout(() => { count().catch((err) => D.log('live-figures', err)); }, WAIT); }
      async function count() {
        const ds = o.dataset(); if (!ds || !open()) return;
        const kitNow = await kit(); if (!s.chosen) s.chosen = await kitNow.chosen();
        const climate = s.chosen.includes('climate'); if (climate) await D.ensure(['analysera'], () => D.require('analysis/climate-external').watch(ds.id, el, { alive: () => open() && (o.dataset() || {}).id === ds.id && /** @type {string[]} */ (s.chosen).includes('climate'), done: sync }));
        const stamp = climate ? await kitNow.stamp(ds.id) : ''; const d = o.draft(); const key = JSON.stringify([ds.id, ds.updatedAt, s.chosen, d.ops, stamp]);
        if (s.key === key && s.drawn === ds.id && s.candidate === d.candidate) return;
        const my = ++turn; s.key = key; s.candidate = d.candidate; if (s.drawn !== ds.id) { s.got = null; render(); }
        try { const got = await kitNow.of(ds.id, s.chosen, d); if (my !== turn) return; s.got = got; s.error = ''; } catch (err) { if (my !== turn) return; s.key = ''; s.got = null; s.error = String((err && err.message) || err); }
        s.drawn = ds.id; render();
      }
      async function pick(id, on) {
        const kitNow = await kit(); const list = /** @type {string[]} */ (s.chosen).filter((x) => x !== id).concat(on ? [id] : []);
        if (!list.length || list.length > kitNow.MOST) { render(); return; }
        s.chosen = kitNow.FIGURES.filter((x) => list.includes(x)); kitNow.forget(); render(); await kitNow.choose(s.chosen); await count();
      }
      function valueOf(f) {
        if (f.missing) return h('span', { class: 'dm-help', 'data-live-figure': f.id, 'data-missing': f.missing, text: t('board.missing.' + f.missing) });
        const digits = f.id === 'cost' ? 0 : 1; const diff = f.value - f.before; const step = 0.5 / 10 ** digits;
        return h('span', { 'data-live-figure': f.id, 'data-value': String(f.value) }, h('strong', { text: `${n(f.value, digits)} ${f.unit}` }),
          Math.abs(diff) >= step ? h('span', { class: 'dm-help', 'data-live-diff': String(diff), text: ` (${diff > 0 ? '+' : '\u2212'}${n(Math.abs(diff), digits)})` }) : null);
      }
      function render() {
        const list = s.chosen || []; const got = s.got; const all = D.has('analysis/live-figures') ? D.require('analysis/live-figures') : null;
        const kv = /** @type {any} */ (h('dm-kv')); kv.items = got ? got.figures.map((f) => ({ label: t('livefig.' + f.id), value: valueOf(f) })) : [];
        const without = got ? got.figures.filter((f) => f.without) : [];
        const notes = got ? [got.drafted ? t('model.plan.meter.drafted', { n: got.drafted }) : '', got.left.length ? t('model.plan.meter.left', { n: got.left.length }) : '', ...without.map((f) => t('livefig.without.' + f.id, { n: f.without })), ...got.figures.filter((f) => f.source).map((f) => t('livefig.source', { source: f.source }))].filter(Boolean) : [];
        replace(el, got ? kv : s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error }) : h('p', { class: 'dm-help dm-small', text: t('livefig.counting') }),
          notes.length ? h('p', { class: 'dm-help dm-small', 'data-live-notes': '', text: notes.join(' ') }) : null,
          basic.button({ label: t('livefig.choose'), size: 'sm', variant: 'ghost', title: t('livefig.choose.tip'), 'aria-expanded': String(s.choosing), 'data-live-choose': '', onClick: () => { s.choosing = !s.choosing; render(); } }),
          s.choosing && all ? h('div', { class: 'dm-stack-xs', role: 'group', 'aria-label': t('livefig.choose') }, ...all.FIGURES.map((id) => { const on = list.includes(id);
            return h('label', { class: 'dm-check' }, h('input', { type: 'checkbox', checked: on, disabled: (on ? list.length === 1 : list.length >= all.MOST) || null, 'data-live-pick': id, onchange: (ev) => { void pick(id, !!ev.target.checked); } }), h('span', { text: t('livefig.' + id) })); }),
            list.length >= all.MOST ? h('p', { class: 'dm-help dm-xs', 'data-live-full': '', text: t('livefig.full') }) : null) : null);
      }
      render();
      return { el, state: s, sync, count, destroy: () => { clearTimeout(timer); turn++; el.remove(); } };
    }
    return { create };
  });
})();
