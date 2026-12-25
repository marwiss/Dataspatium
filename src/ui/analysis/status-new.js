// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which doors and windows that follow their wall for want of a status of their own are new (P-2571). The model does not say it, so the person
 * chooses: nothing is chosen beforehand, and it says so. They are listed by type, a type at a time or one by one. Those chosen get Status NEW in
 * IFC's own common set through the model's change set, where it is seen and approved, and undone in one step. Only classes that have Status are
 * offered (data/draw-status), and none in IFC2X3, whose common sets lack it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/status-new', ['ui/base', 'ui/overlays', 'data/draw-status', 'data/open-in'], (base, overlays, drawStatus, openIn) => {
    const { h, t, i18n } = base;
    /** The most elements a step takes (data/log-steps). */ const MOST_IDS = 500;
    /** The most named one by one in a type; the rest go with the type. */ const MOST = 50;
    /**
     * What can be given a status of its own: what fills the opening, also where only its parts are counted.
     * @param {any[]} left climate.decide().left @param {any[]} all every element the calculation knows @param {string} schema
     * @returns {{list: any[], without: number}} `without` those whose class has no Status
     */
    function candidates(left, all, schema) {
      const by = new Map(all.concat(left).map((e) => [e.id, e])); const found = new Map();
      for (const e of left) {
        if (!e.hosted || e.hasParts) continue;
        let at = e; const seen = new Set();
        while (at && (at.host === null || at.host === undefined) && !seen.has(at.id)) { seen.add(at.id); at = by.get(at.parent); }
        const one = at && at.host !== null && at.host !== undefined ? at : e; found.set(one.id, one);
      }
      const list = Array.from(found.values()); const fit = list.filter((e) => drawStatus.takes(e.typ, schema));
      return { list: fit.map((e) => ({ id: e.id, name: e.namn || e.typnamn || e.guid || String(e.id), type: e.typnamn || '', cls: e.typ, storey: e.vaning || '', wall: (by.get(e.host) || {}).namn || '' })), without: list.length - fit.length };
    }
    /** The steps of the change set. @param {number[]} ids */
    const stepsOf = (ids) => { const out = []; for (let i = 0; i < ids.length; i += MOST_IDS) out.push({ tool: 'set_status', args: { ids: ids.slice(i, i + MOST_IDS), status: 'NEW' } }); return out; };
    /** By type, or by class for those without one, the largest first. @param {any[]} list */
    function groupsOf(list) {
      const by = new Map(); for (const e of list) { const key = e.type ? 't:' + e.type : 'c:' + e.cls; if (!by.has(key)) by.set(key, { label: e.type ? `${e.type} · ${e.cls}` : t('standing.new.notype', { cls: e.cls }), items: [] }); by.get(key).items.push(e); }
      return Array.from(by.values()).sort((a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label));
    }

    /** @param {any} ctx the mode's, with store and shell @param {any} ds the model @param {{list: any[], without: number}} found candidates() @returns {Promise<boolean>} whether steps were handed over */
    async function choose(ctx, ds, found) {
      const { list, without } = found; const on = new Set(); const redraw = /** @type {Array<() => void>} */ ([]);
      const count = h('p', { class: 'dm-small', role: 'status', 'data-status-new-count': '0' }); const error = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: '' });
      const say = () => { for (const fn of redraw) fn(); count.dataset.statusNewCount = String(on.size); count.textContent = t('standing.new.count', { n: i18n.formatNumber(on.size), m: i18n.formatNumber(list.length) }); if (on.size) error.hidden = true; };
      const put = (/** @type {any[]} */ items, /** @type {boolean} */ to) => { for (const e of items) if (to) on.add(e.id); else on.delete(e.id); say(); };
      const tick = (/** @type {any[]} */ items, /** @type {string} */ label, /** @type {Record<string, string>} */ attrs) => {
        const box = /** @type {HTMLInputElement} */ (h('input', Object.assign({ type: 'checkbox' }, attrs)));
        box.addEventListener('change', () => put(items, box.checked));
        redraw.push(() => { const n = items.filter((e) => on.has(e.id)).length; box.checked = n === items.length; box.indeterminate = n > 0 && n < items.length; });
        return h('label', { class: 'dm-check' }, box, h('span', { text: label }));
      };
      const groups = groupsOf(list).map((g) => h('div', { class: 'dm-card dm-stack-sm', 'data-status-new-group': g.label }, tick(g.items, t('standing.new.group', { name: g.label, n: i18n.formatNumber(g.items.length) }), { 'data-status-new-all': '' }),
        h('details', { class: 'dm-more' }, h('summary', { text: t('standing.new.each') }), h('div', { class: 'dm-stack-xs' },
          g.items.slice(0, MOST).map((/** @type {any} */ e) => tick([e], [e.name, e.storey, e.wall ? t('standing.new.in', { wall: e.wall }) : ''].filter(Boolean).join(' · '), { 'data-status-new': String(e.id) })),
          g.items.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('standing.new.more', { n: i18n.formatNumber(g.items.length - MOST) }) }) : null))));
      const every = tick(list, t('standing.new.every', { n: i18n.formatNumber(list.length) }), { 'data-status-new-every': '' });
      say();
      const ok = await overlays.dialog.open({ title: t('standing.new.title'), size: 'md',
        body: h('div', { class: 'dm-stack', 'data-status-new-dialog': '' }, h('p', { class: 'dm-help', text: t('standing.new.help') }), without ? h('p', { class: 'dm-help dm-small', 'data-status-new-without': String(without), text: t('standing.new.without', { n: i18n.formatNumber(without) }) }) : null,
          groups.length > 1 ? every : null, groups, count, error),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('standing.new.ok'), title: t('standing.new.ok.tip'), variant: 'primary', value: true, primary: true, check: () => { if (on.size) return true; error.textContent = t('standing.new.none'); error.hidden = false; return false; } }] });
      if (ok !== true || !on.size) return false;
      await openIn.open(ctx, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps: stepsOf(list.filter((e) => on.has(e.id)).map((e) => e.id)) } });
      return true;
    }
    return { candidates, stepsOf, choose };
  });
})();
