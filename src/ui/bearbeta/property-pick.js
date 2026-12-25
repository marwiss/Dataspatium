// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Utvalda egenskaper (P-229): the properties and quantities a person wants to see first of every element, such as the fire rating,
 * the load bearing and the width for the building site. They are chosen in the inspector's Egenskaper on an element that has them,
 * and stand above the sets for each element, with a dash where the element has no such value.
 *
 * The choice is the person's own, kept in this browser: for a model from a CDE it holds for the whole project there, as Projektprofil
 * does, else for the model. Nothing is written to the file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/property-pick', ['ui/base', 'platform/storage/idb'], (base, idb) => {
    const { h, t } = base;
    const SETTING = 'model.properties.picked';
    /** How many can be chosen, and how many the menu offers. */
    const MOST = 20; const OFFERED = 80;
    /** Where the choice of a model is kept: with its project on the server, else its own. @param {any} ds */
    function placeOf(ds) {
      const cde = ds && ds.source && ds.source.cde;
      return cde && cde.connectorId && cde.projectId ? `cde:${cde.connectorId}:${cde.projectId}` : `ds:${ds ? ds.id : ''}`;
    }
    /** The choice of a model. @param {any} ds @returns {Promise<Array<{set: string, name: string}>>} */
    async function read(ds) { return listIn(await idb.getSetting(SETTING, {}), ds); }
    /** @param {any} all @param {any} ds @returns {Array<{set: string, name: string}>} */
    function listIn(all, ds) {
      const list = all && all[placeOf(ds)];
      return Array.isArray(list) ? list.filter((x) => x && typeof x.name === 'string').map((x) => ({ set: String(x.set || ''), name: x.name })).slice(0, MOST) : [];
    }
    /** A property or quantity of the standard's sets in the app's words where there is one, else its own name (G577). @param {string|null|undefined} set @param {string} name */
    const wordOf = (set, name) => (/^(Pset_|Qto_)/.test(set || '') && base.i18n.has('ifcvalue.' + name) ? t('ifcvalue.' + name) : name);
    /** The name in the file, for the tip of one that is said in the app's words. @param {string|null|undefined} set @param {string} name */
    const tipOf = (set, name) => (wordOf(set, name) === name ? undefined : `${set}.${name}`);
    const same = (a, b) => a.set === b.set && a.name === b.name;
    /** Puts one in the choice, or takes it out. @param {any} ds @param {{set: string, name: string}} one */
    async function toggle(ds, one) {
      return listIn(await idb.changeSetting(SETTING, {}, (was) => {
        const list = listIn(was, ds); const next = list.some((x) => same(x, one)) ? list.filter((x) => !same(x, one)) : list.concat([one]).slice(0, MOST);
        const all = Object.assign({}, was); if (next.length) all[placeOf(ds)] = next; else delete all[placeOf(ds)];
        return all;
      }), ds);
    }

    /**
     * What the inspector shows above the sets: the chosen ones with this element's values, and the menu that chooses. The first row
     * of a property that both the element and its type have is the element's own, which overrides the type's.
     * @param {any} ds @param {Array<{set: string, name: string, own?: boolean, value: string}>} rows the element's properties and quantities, as shown
     * @param {{kv: (items: any[]) => HTMLElement, changed: () => void, failed: (err: any) => void}} view @returns {Promise<Array<HTMLElement>>}
     */
    async function section(ds, rows, view) {
      const list = await read(ds);
      if (!rows.length && !list.length) return [];
      const of = (one) => { const hits = rows.filter((r) => same(r, one)); return hits.find((r) => r.own) || hits[0] || null; };
      const offered = rows.filter((r, i) => rows.findIndex((x) => same(x, r)) === i).slice(0, OFFERED);
      const menu = /** @type {any} */ (h('dm-menu-button', { label: t('model.picked.choose'), icon: 'list-checks', size: 'sm', variant: 'ghost', title: t('model.picked.choose.tip'), 'data-model-picked-choose': '' }));
      const item = (one, i) => ({ id: 'pick-' + i, label: wordOf(one.set, one.name), tip: tipOf(one.set, one.name), checked: list.some((x) => same(x, one)), onSelect: () => { toggle(ds, { set: one.set, name: one.name }).then(view.changed, view.failed); } });
      // Those chosen that this element lacks stand first, so that they can be let go of from any element.
      const lacking = list.filter((x) => !of(x)); let last = null;
      menu.items = () => (lacking.length ? [{ id: 'set-none', separator: true, label: t('model.picked.elsewhere') }].concat(lacking.map((x, i) => /** @type {any} */ (item(x, 'x' + i)))) : [])
        .concat(offered.flatMap((x, i) => { const head = x.set !== last || !i ? [{ id: 'set-' + i, separator: true, label: x.set || t('model.unnamed') }] : []; last = x.set; return head.concat(/** @type {any} */ (item(x, i))); }));
      const out = [];
      if (list.length) {
        out.push(h('h4', { text: t('model.picked'), 'data-model-kind': 'picked', 'data-model-picked': String(list.length) }),
          view.kv(list.map((x) => { const r = of(x); return { label: wordOf(x.set, x.name), tip: tipOf(x.set, x.name), value: r ? r.value : '–' }; })));
      }
      if (offered.length || lacking.length) out.push(h('div', { class: 'dm-row-wrap' }, menu));
      return out;
    }
    return { MOST, placeOf, read, toggle, section, wordOf, tipOf };
  });
})();
