// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Laga nätet in the card Installationernas nät (P-1608): what can be mended in the network of a file from another program
 * (analysis/network-mends), on the button, a row each with its reason and all of them ticked, so that the person takes away what is not
 * wanted. The rest become steps in the model's change set, where they are seen, approved and undone as any other; what is not certain
 * stands below with why, and a button that marks its parts.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/network-mends', ['ui/base', 'ui/collapsible', 'analysis/network-mends', 'data/selection'], (base, _collapsible, mends, selection) => {
    const { h, t, i18n, replace } = base;
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);
    /** The rows shown at once; the rest come when they are asked for. */
    const SHOWN = 10;

    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {HTMLElement} */
    function create(ctx, ds) {
      const { ui, shell } = ctx;
      const el = h('div', { class: 'dm-stack-sm', 'data-network-mends': '' });
      const s = { busy: false, error: '', found: /** @type {any} */ (null), chosen: new Set(), whole: new Set(), open: new Set() };

      async function find() {
        if (s.busy) return;
        s.busy = true; s.error = ''; draw();
        try {
          s.found = await mends.run(ds.id); s.chosen = new Set(s.found.proposals); s.whole.clear();
          s.open = new Set(s.found.proposals.slice(0, 1).map((p) => p.kind));
          shell.log(t('netmend.done', { n: s.found.proposals.length }), 'ok');
        } catch (err) { s.error = String((err && err.message) || err); shell.log(s.error, 'error'); }
        s.busy = false; draw();
      }
      function take() {
        const { steps, left } = mends.stepsOf(s.found, s.chosen); if (!steps.length) return;
        if (left) ui.toast.show(t('netmend.left', { n: fmt(left) }), { kind: 'info' });
        D.require('data/open-in').open(ctx, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps } });
      }
      async function mark(x) {
        const label = t('netmend.unsure.' + x.why, { n: x.n }); const made = await selection.setFromWhere(ds.id, `id in (${x.ids.map(Number).join(', ')})`, [], label);
        if (!made) { ui.toast.show(t('selection.none'), { kind: 'info' }); return; }
        ui.toast.show(t('selection.made', { n: fmt(made.rowids.length) }), { kind: 'ok' }); D.require('data/open-in').open(ctx, ds.id);
      }

      const bar = { said: h('span', { class: 'dm-small', 'aria-live': 'polite', 'data-network-mends-chosen': '' }), btn: /** @type {any} */ (null) };
      const takes = () => { const ports = mends.portsOf(s.chosen); return s.found.proposals.filter((p) => s.chosen.has(p) && mends.possible(p, s.chosen, ports)).length; };
      function count() { const n = takes(); bar.said.textContent = t('netmend.chosen', { n }); if (bar.btn) bar.btn.disabled = !n; }
      /** The new system's name, the person's to change (G498). An empty one, or one that another system has, is not taken. @param {any} p @param {() => void} rows */
      function called(p, rows) {
        const i = /** @type {any} */ (h('dm-input', { label: t('netmend.system.name'), maxlength: '200', 'data-network-mend-name': p.type })); i.value = p.name;
        i.addEventListener('change', () => {
          const name = String(i.value || '').trim(); const taken = mends.isTaken(s.found, p, name); i.error = !name ? t('netmend.system.name.none') : taken ? t('netmend.system.name.taken') : '';
          if (!name || taken || name === p.name) return; p.name = name; rows();
        });
        return i;
      }
      function group(kind) {
        const all = s.found.proposals.filter((p) => p.kind === kind); if (!all.length) return null;
        const list = h('ul', { class: 'dm-stack-xs' });
        const rows = () => replace(list, all.slice(0, s.whole.has(kind) ? undefined : SHOWN).map((p) => {
          const words = mends.wordsOf(p); const can = mends.possible(p, s.chosen);
          return h('li', {}, h('label', { class: 'dm-check dm-check-whole' },
            h('input', { type: 'checkbox', checked: s.chosen.has(p) && can ? true : null, disabled: can ? null : true, 'data-network-mend': kind, onchange: (ev) => { if (ev.target.checked) s.chosen.add(p); else s.chosen.delete(p); again(kind); } }),
            h('span', { class: 'dm-stack-xs' }, h('span', { class: 'dm-small', text: words.text }), h('span', { class: 'dm-help dm-xs', text: can ? words.why : t('netmend.join.needs') }))), kind === 'system' ? called(p, rows) : null);
        }), all.length > SHOWN && !s.whole.has(kind) ? h('li', {}, ui.button({ label: t('importcheck.all', { n: fmt(all.length) }), title: t('tip.import.all'), size: 'sm', variant: 'ghost', 'data-network-mends-all': kind, onClick: () => { s.whole.add(kind); rows(); } })) : null);
        redraws.set(kind, rows); rows();
        const tick = (on) => () => { for (const p of all) if (on) s.chosen.add(p); else s.chosen.delete(p); rows(); again(kind); };
        const box = /** @type {any} */ (h('dm-collapsible', { heading: t('netmend.kinds.' + kind), count: fmt(all.length), closed: s.open.has(kind) ? null : '', 'data-network-mends-kind': kind }, h('div', { class: 'dm-stack-xs' }, list,
          all.length > 1 ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('importcheck.tick'), title: t('tip.import.tick'), size: 'sm', variant: 'ghost', 'data-network-mends-tick': kind, onClick: tick(true) }), ui.button({ label: t('importcheck.untick'), title: t('tip.import.untick'), size: 'sm', variant: 'ghost', 'data-network-mends-untick': kind, onClick: tick(false) })) : null)));
        box.addEventListener('dm-toggle', (e) => { if (e.target === box) { if (box.open) s.open.add(kind); else s.open.delete(kind); } });
        return box;
      }
      /** The rows by kind, drawn again without the box pressed losing the focus. */
      const redraws = new Map();
      /** A port taken away takes its connections with it. */
      function again(kind) { if (kind === 'port' && redraws.has('join')) redraws.get('join')(); count(); }
      function draw() {
        const f = s.found; redraws.clear(); bar.btn = null;
        const some = f && f.proposals.length > 0;
        replace(el,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('netmend.find'), icon: 'wand-sparkles', size: 'sm', loading: s.busy, variant: some ? 'ghost' : undefined, title: t('netmend.find.tip'), 'data-network-mends-find': '', onClick: find })),
          s.error ? h('p', { class: 'dm-error dm-small', text: s.error }) : null,
          f && f.other ? h('p', { class: 'dm-help dm-small', 'data-network-mends-other': '', text: t('importcheck.other') }) : null,
          f && !f.other && !some ? h('p', { class: 'dm-help dm-small', 'data-network-mends-none': '', text: t(f.unsure.length ? 'netmend.none.unsure' : 'netmend.none') }) : null,
          some ? mends.KINDS.map(group) : null,
          some ? h('div', { class: 'dm-row-wrap' }, (bar.btn = ui.button({ label: t('importcheck.take'), icon: 'chevron-right', size: 'sm', title: t('netmend.take.tip'), 'data-network-mends-take': '', onClick: take })), bar.said) : null,
          f && f.unsure.length ? h('div', { class: 'dm-stack-xs' }, h('strong', { class: 'dm-small', text: t('netmend.unsure') }), h('ul', { class: 'dm-stack-xs' }, f.unsure.map((x) => h('li', { class: 'dm-row', 'data-network-unsure': x.why, 'data-network-unsure-n': String(x.n) },
            h('div', { class: 'dm-grow dm-stack-xs' }, h('span', { class: 'dm-small', text: t('netmend.unsure.' + x.why, { n: x.n }) }), h('span', { class: 'dm-help dm-xs', text: x.names.join(' · ') + (x.n > x.names.length ? ' …' : '') })),
            // A system is no part of the model that can be marked.
            ['untold', 'mixed', 'twice', 'classless'].includes(x.why) ? null : ui.button({ label: t('modelhealth.mark'), icon: 'scan-line', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('modelhealth.mark.hint'), 'data-network-unsure-mark': x.why, onClick: () => mark(x).catch((err) => D.require('ui/overlays').failed(null, err)) }))))) : null);
        if (some) count();
      }
      draw();
      return el;
    }
    return { create };
  });
})();
