// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Modellen mot ritningen in Kontrollera (P-2831): the drawings that lie under the model's storeys (Underlag in Bearbeta) read
 * and set against its walls, openings, columns and rooms (analysis/drawing-check), as a list of checks (ui/kinds/check-list). The
 * person chooses the drawing and the limits and, once it has been read, what its layers and blocks are where their names do not say it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/drawing-check-card', ['ui/base', 'ui/basic', 'ui/kinds/check-list', 'analysis/drawing-check'], (base, basic, checkList, checks) => {
    const { h, t, i18n, replace } = base; const say = (/** @type {string} */ k, /** @type {any} */ p) => t('drawcheck.' + k, p);
    const fmt = (/** @type {any} */ n) => i18n.formatNumber(Number(n) || 0);
    /**
     * @param {any} ctx shell context @param {any} ds the chosen model dataset
     * @returns {{el: HTMLElement, state: any, run: () => Promise<void>}}
     */
    function create(ctx, ds) {
      const { ui, store, shell } = ctx; const s = { drawing: '', exact: checks.LIMITS.exact, near: checks.LIMITS.near }; const roles = /** @type {Map<string, string>} */ (new Map()); let open = false; let layersOpen = false;
      const pick = h('div', { class: 'dm-stack-xs', 'data-drawcheck-drawings': '' });
      checks.drawingsOf(ds.id).then((/** @type {any[]} */ list) => {
        pick.setAttribute('data-drawcheck-drawings', String(list.length));
        replace(pick, !list.length ? h('p', { class: 'dm-help dm-small', text: say('none') }) : list.length > 1 ? basic.select(say('drawing'), [{ value: '', label: say('drawing.all') }].concat(list.map((x) => ({ value: x.key, label: `${x.name} (${x.item.storey})` }))), s.drawing, (/** @type {string} */ v) => { s.drawing = v; }, { 'data-drawcheck-pick': '' })
          : h('p', { class: 'dm-help dm-small', text: say('drawing.one', { name: list[0].name, storey: list[0].item.storey }) }));
      }).catch((/** @type {any} */ err) => D.log('drawing-check-card', err));
      const fields = /** @type {const} */ (['exact', 'near']).map((key) => {
        const el = /** @type {any} */ (h('dm-input', { type: 'number', min: '1', max: '5000', step: '1', label: say(key), help: say(key + '.help'), ['data-drawcheck-' + key]: '' })); el.value = String(Math.round(s[key] * 1000));
        el.addEventListener('change', () => { const v = Number(el.value); if (el.value !== '' && v > 0) s[key] = Math.min(5000, v) / 1000; s.near = Math.max(s.near, s.exact); fields.forEach((f, i) => { f.value = String(Math.round(s[/** @type {const} */ (['exact', 'near'])[i]] * 1000)); }); });
        return el;
      });
      const folded = (/** @type {string} */ heading, /** @type {any} */ content, /** @type {boolean} */ now, /** @type {(v: boolean) => void} */ keep, /** @type {any} */ at) => { const box = /** @type {any} */ (h('dm-collapsible', Object.assign({ heading, closed: now ? null : '' }, at), content)); box.addEventListener('dm-toggle', () => keep(box.open)); return box; };
      /** What each layer and block of the drawings read is taken for. @param {any} r */
      function layersOf(r) {
        const all = new Map(); for (const d of r.drawings) for (const [what, list] of /** @type {Array<[string, any[]]>} */ ([['layers', d.layers], ['blocks', d.blocks]])) for (const x of list) if (!all.has(x.name)) all.set(x.name, { name: x.name, role: roles.has(x.name) ? roles.get(x.name) : x.role, what });
        if (!all.size) return null;
        return folded(say('layers'), h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-help dm-xs', text: say('layers.help') }), Array.from(all.values(), (x) => basic.select(x.name || '–', [{ value: '', label: t('model.plan.parts.role.none') }].concat((x.what === 'layers' ? checks.ROLES : checks.BLOCK_ROLES).map((/** @type {string} */ v) => ({ value: v, label: t('model.plan.parts.role.' + v) }))), x.role, (/** @type {string} */ v) => { roles.set(x.name, v); }, { 'data-drawcheck-role': x.name }))), layersOpen, (v) => { layersOpen = v; }, { 'data-drawcheck-layers': '' });
      }
      /** Points the finds out in the model, also those the model has nothing of. @param {any} c */
      const show = (c) => D.require('data/open-in').open({ store, shell }, ds.id, { openModelSpots: { datasetId: ds.id, spots: checks.spotsOf(c) } });
      return checkList.create(ctx, ds, {
        name: 'drawing', key: 'drawcheck', icon: 'scan-line', detail: checks.detailOf, table: checks.tableOf, summary: checks.summaryOf, passed: (/** @type {any} */ r) => (r.unread.length ? 'drawcheck.passed.part' : ''), spots: checks.spotsOf,
        run: (id) => checks.run(id, Object.assign({}, s, { drawing: s.drawing || null, layers: Array.from(roles, ([name, role]) => ({ name, role })) })),
        options: () => h('div', { class: 'dm-stack-sm' }, pick, folded(t('common.more'), h('div', { class: 'dm-row-wrap' }, fields), open, (v) => { open = v; }, { 'data-drawcheck-options': '' })),
        rows: (c) => (c.ids.length ? null : h('div', { class: 'dm-row-wrap' }, ui.button({ label: say('show'), icon: 'scan-line', size: 'sm', title: say('show.tip', { n: fmt(c.count) }), 'data-drawcheck-show': c.id, onClick: () => show(c) }))),
        note: (r) => h('div', { class: 'dm-stack-xs' }, r.none ? null : checks.notesOf(r).map((/** @type {string} */ x) => h('p', { class: 'dm-help dm-small', 'data-drawcheck-note': '', text: x })),
          r.unread.length ? h('div', { class: 'dm-stack-xs' }, h('strong', { class: 'dm-small', text: say('unread') }), h('ul', { class: 'dm-stack-xs' }, r.unread.map((/** @type {any} */ u) => h('li', { class: 'dm-small', 'data-drawcheck-unread': u.why, text: checks.unreadText(u) })))) : null, layersOf(r), r.drawings.length ? h('p', { class: 'dm-help dm-xs', text: say('scope') }) : null),
      });
    }
    return { create };
  });
})();
