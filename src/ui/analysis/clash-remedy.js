// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Åtgärdsförslag for the clash chosen in Kollisioner (P-429), on the button: the hole and the moves analysis/clash-remedy reckons, each
 * a line with its measure and what it would meet instead. A move opens as a step in Ändringar in the model that has the element, and
 * the hole in the one that has the wall or the slab, where the person looks at it and approves; the clash stays until the check is run again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/clash-remedy', ['ui/base', 'analysis/clash-remedy'], (base, remedy) => {
    const { h, t, i18n, replace } = base;
    const mm = (v) => i18n.formatNumber(Math.round(v * 1000));
    const m2 = (v) => i18n.formatNumber(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const nameOf = (x) => D.require('ui/thing-words').rowWords(x);

    /** A move in words: up or down, or how far along the model's x and y. @param {number[]} v metres @param {number} distance */
    function moveText(v, distance) {
      if (v[2]) return t(v[2] > 0 ? 'clash.remedy.up' : 'clash.remedy.down', { mm: mm(distance) });
      return t('clash.remedy.side', { mm: mm(distance), x: mm(v[0]), y: mm(v[1]) });
    }

    /**
     * @param {any} ctx shell context @param {any} result the check's, made in the app @param {any} row analyse's row: {clash, sort}
     * @returns {HTMLElement}
     */
    function create(ctx, result, row) {
      const { ui, store, shell } = ctx; const c = row.clash;
      const el = h('div', { class: 'dm-stack-xs', 'data-clash-remedy': '' });
      const s = { busy: false, error: '', got: /** @type {any} */ (null) };
      async function find() {
        if (s.busy) return;
        s.busy = true; s.error = ''; draw();
        try { s.got = await remedy.propose(result, c, { moves: row.sort.moves }); } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; draw();
      }
      /** Opens the steps in the model that has the element. @param {any} one the element @param {Promise<any[]>} made */
      async function open(one, made) {
        try {
          const steps = await made;
          if (!steps.length) { ui.toast.show(t('clash.remedy.hole.cannot'), { kind: 'warn' }); return; }
          D.require('data/open-in').open({ store, shell }, one.datasetId, { openModelAi: { datasetId: one.datasetId, mode: 'change', steps } });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }
      function moveLine(m, i) {
        const names = m.hits.slice(0, 3).map(nameOf).join(', ') + (m.hits.length > 3 ? ' …' : '');
        return h('li', { 'data-clash-remedy-move': String(m.hits.length) }, h('div', { class: 'dm-row-wrap' },
          h('span', { class: 'dm-small dm-grow', text: moveText(m.move, m.distance) + (m.hits.length ? ' ' + t('clash.remedy.hits', { n: m.hits.length, names }) : '') }),
          ui.button({ label: t('clash.remedy.open'), icon: 'move', size: 'sm', title: t('clash.remedy.open.hint'), 'data-clash-remedy-open': String(i), onClick: () => open(s.got.mover, remedy.stepsOf(result, s.got.mover, m.move, s.got.with, s.got.joined.length > 0)) })));
      }
      function draw() {
        const g = s.got; const o = g && g.opening;
        replace(el,
          g ? null : h('div', { class: 'dm-row-end' }, ui.button({ label: t('clash.remedy.find'), icon: 'wand-sparkles', size: 'sm', loading: s.busy, title: t('clash.remedy.find.hint'), 'data-clash-remedy-find': '', onClick: find })),
          s.error ? h('p', { class: 'dm-error dm-small', text: s.error }) : null,
          !g ? null : h('p', { class: 'dm-small', text: t('clash.remedy.who', { name: nameOf(g.mover), mm: mm(g.gap) }) }),
          g && g.with.length ? h('p', { class: 'dm-help dm-small', 'data-clash-remedy-with': String(g.with.length), text: t('clash.remedy.with') }) : null,
          o ? h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-small dm-grow', 'data-clash-remedy-opening': `${o.width}x${o.height}`, text: t('clash.remedy.opening', { w: mm(o.width), h: mm(o.height), x: m2(o.centre[0]), y: m2(o.centre[1]), z: m2(o.centre[2]) }) }),
            /^Ifc(Wall|Slab)/.test(g.host.typ) ? ui.button({ label: t('clash.remedy.open'), icon: 'circle-dot', size: 'sm', title: t('clash.remedy.hole.hint'), 'data-clash-remedy-hole': '', onClick: () => open(g.host, remedy.holeOf(result, g.host, o)) }) : null) : null,
          g && g.moves.length ? h('ul', { class: 'dm-stack-xs' }, g.moves.map(moveLine)) : null,
          g && g.joined.length ? h('p', { class: 'dm-help dm-small', 'data-clash-remedy-joined': String(g.joined.length), text: t('clash.remedy.joined', { n: g.joined.length, names: g.joined.slice(0, 3).join(', ') + (g.joined.length > 3 ? ' …' : '') }) }) : null,
          g && !g.moves.length ? h('p', { class: 'dm-help dm-small', 'data-clash-remedy-none': '', text: t('clash.remedy.none', { m: i18n.formatNumber(remedy.MOST) }) }) : null,
          g ? h('p', { class: 'dm-help dm-xs', text: t('clash.remedy.judge') }) : null);
      }
      draw();
      return el;
    }
    return { create, moveText };
  });
})();
