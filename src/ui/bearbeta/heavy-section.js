// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tyngsta byggdelarna, a section of the model view's inspector (P-960): the elements with the most triangles in the 3D view, one by one or
 * together by class and type, each with its share of the whole. A row marks its elements. Counted from what is drawn; nothing is read
 * again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/heavy-section', ['ui/base', 'ui/basic', 'data/datasets'], (base, basic, datasets) => {
    const { h, t, i18n, replace } = base;
    /** The rows shown at first, and how many more each time (P-1104). */
    const MOST = 20; const STEP = 80;
    /** Triangles per element of what is drawn (viz/model-draw's meshes: per element [batch, first index, indices] in turn), the most first. @param {any} meshes @returns {Array<{id: number, n: number}>} */
    function weights(meshes) {
      const out = [];
      for (const [id, list] of meshes.byElement) { let n = 0; for (let k = 0; k + 2 < list.length; k += 3) { const b = meshes.batches[list[k]]; if (b && !b.points) n += list[k + 2] / 3; } if (n) out.push({ id: Number(id), n: Math.round(n) }); }
      return out.sort((a, b) => b.n - a.n || a.id - b.id);
    }
    /** The elements by class and type, the heaviest group first. @param {Array<{id: number, n: number}>} list @param {Map<number, {typ: string, namn: string, typnamn: string}>} about */
    function groups(list, about) {
      const by = new Map();
      for (const e of list) { const a = about.get(e.id); const typ = a ? a.typ : ''; const typnamn = a ? a.typnamn : ''; const key = JSON.stringify([typ, typnamn]); const g = by.get(key) || { typ, name: typnamn, n: 0, ids: [] }; g.n += e.n; g.ids.push(e.id); by.set(key, g); }
      return [...by.values()].sort((a, b) => b.n - a.n);
    }
    /** @param {{dataset: () => any, meshes: () => any, mark: (ids: number[]) => void}} o the model shown, what 3D draws of it, and the marking */
    function create(o) {
      const el = h('div', { class: 'dm-stack-sm', 'data-heavy': '' });
      const s = { by: 'type', meshes: /** @type {any} */ (null), list: /** @type {any[]} */ ([]), about: new Map(), rows: MOST }; let turn = 0;
      /** Read when the section is open and what is drawn is not what was counted. */
      async function sync() {
        const fold = /** @type {any} */ (el.closest('dm-collapsible')); const ds = o.dataset(); const meshes = o.meshes();
        if (!ds || !meshes || (fold && !fold.open) || s.meshes === meshes) return;
        const my = ++turn; s.meshes = meshes; s.rows = MOST; s.list = weights(meshes); s.about = new Map();
        const r = await (await datasets.ensureOpen(ds.id)).engine.exec('select id, typ, namn, typnamn from data').catch(() => []);
        if (my !== turn) return;
        for (const [id, typ, namn, typnamn] of r[0] ? r[0].values : []) s.about.set(Number(id), { typ: String(typ || ''), namn: String(namn || ''), typnamn: String(typnamn || '') });
        render();
      }
      function render() {
        const all = s.list.reduce((n, e) => n + e.n, 0); const num = { class: 'dm-num' };
        const rows = s.by === 'type' ? groups(s.list, s.about) : s.list.map((e) => { const a = s.about.get(e.id); return { typ: a ? a.typ : '', name: a ? a.namn || a.typnamn : '', n: e.n, ids: [e.id] }; });
        if (!rows.length) { replace(el, h('p', { class: 'dm-help dm-small', text: t('heavy.none') })); return; }
        replace(el, basic.select(t('heavy.by'), ['type', 'element'].map((v) => ({ value: v, label: t('heavy.by.' + v) })), s.by, (v) => { s.by = v; s.rows = MOST; render(); }, { inline: '', title: t('heavy.by.tip'), 'data-heavy-by': '' }),
          h('table', { class: 'dm-columns-table' }, h('thead', null, h('tr', null, h('th', { scope: 'col', text: t(s.by === 'type' ? 'heavy.by.type' : 'heavy.by.element') }), h('th', Object.assign({ scope: 'col', text: t('model.field.triangles') }, num)))),
            h('tbody', null, rows.slice(0, s.rows).map((g) => h('tr', { 'data-heavy-row': String(g.n), 'data-count': String(g.ids.length) },
              h('td', null, h('button', { type: 'button', class: 'dm-gantt-label', 'data-tip': t('heavy.mark.tip'), onClick: () => o.mark(g.ids), text: ([g.name, g.typ].filter(Boolean).join(' · ') || t('heavy.unnamed')) + (s.by === 'type' ? ` (${i18n.formatNumber(g.ids.length)})` : '') })),
              h('td', Object.assign({ text: `${i18n.formatNumber(g.n)} (${i18n.formatNumber(100 * g.n / all, { maximumFractionDigits: 1 })}\u00a0%)` }, num)))))),
          rows.length > s.rows ? h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(rows.length - s.rows) }) }),
            basic.button({ label: t('heavy.more'), size: 'sm', variant: 'ghost', title: t('heavy.more.tip'), 'data-heavy-more': '', onClick: () => { s.rows += STEP; render(); } })) : null);
      }
      return { el, state: s, sync, destroy: () => { turn++; el.remove(); } };
    }
    return { create, weights, groups };
  });
})();
