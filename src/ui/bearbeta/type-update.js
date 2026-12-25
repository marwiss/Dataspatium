// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Uppdatera från biblioteket (P-2640): before a type becomes as its library's is now, what that does is told: what differs, how many objects
 * have the type, what happens to the parts of a type made of parts, which types of parts come or follow, and what stays as it is (the core's
 * library_update_facts through data/ifc-ops libraryUpdateOf). The dialog is that of Uppdatera typen (ui/bearbeta/type-follow).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-update', ['ui/base', 'ui/bearbeta/type-follow'], (base, follow) => {
    const { h, t, i18n } = base;
    const n = (/** @type {number} */ v) => i18n.formatNumber(v);
    const differs = (/** @type {string[]} */ of) => (of || []).map((x) => t('model.types.differs.' + x)).join(', ');
    /** What the core says it would do, in words. @param {any} got @param {boolean} pending whether steps that wait are counted in @returns {HTMLElement[]} */
    function told(got, pending) {
      const p = (/** @type {string} */ key, /** @type {string} */ text) => h('p', { ['data-type-follow-' + key]: '', text });
      if (got.refused) return [p('refused', D.require('ai/core-words').wordsOf(got.refused))];
      const types = got.types || {}; const kept = types.kept || []; const updated = types.updated || []; const same = !(got.differs || []).length && !updated.length && !(types.new || []).length;
      const rows = /** @type {any[][]} */ ([]);
      if ((got.differs || []).length) rows.push([t('model.types.ask.differs'), differs(got.differs)]);
      for (const k of ['moved', 'retyped', 'removed', 'added']) if ((got[k] || []).length) rows.push([t('object.follow.' + k), follow.counted(got[k])]);
      if ((got.kept || []).length) rows.push([t('object.follow.kept'), follow.counted(got.kept.map((/** @type {any} */ x) => t('object.follow.kept.row', { name: x.name, why: t('object.follow.why.' + x.why) })))]);
      if ((types.new || []).length) rows.push([t('model.types.ask.new'), follow.counted(types.new)]);
      if (updated.length) rows.push([t('model.types.ask.updated'), follow.counted(updated.map((/** @type {any} */ x) => t('model.types.ask.updated.row', { name: x.type.name, what: differs(x.differs), n: x.elements })))]);
      if (kept.length) rows.push([t('model.types.ask.kept'), follow.counted(kept.map((/** @type {any} */ x) => t('model.types.ask.kept.row', { name: x.name, what: differs(x.differs) })))]);
      return [p('count', (same && got.compared ? t('model.types.ask.same') + ' ' : '') + t('model.types.ask.count', { n: got.elements })),
        ...(rows.length ? [Object.assign(/** @type {any} */ (h('dm-kv', { 'data-type-follow-lists': '' })), { items: rows.map(([label, value]) => ({ label, value })) })] : []),
        ...(got.compared ? [] : [p('units', t('model.types.ask.units'))]),
        ...((got.untied || []).length ? [p('untied', t('object.follow.untied', { n: got.untied.length }))] : []), ...(pending ? [h('p', { class: 'dm-help dm-small', text: t('object.follow.pending') })] : [])];
    }
    /** @param {{name: string, library: string, pending: boolean, read: () => Promise<any>}} o @returns {Promise<boolean>} whether the type is to be updated */
    const ask = (o) => follow.ask({ name: o.name, pending: o.pending, read: o.read, told, title: t('model.types.ask.title', { name: o.name, library: o.library }), reading: t('model.types.ask.reading') });
    return { ask, told };
  });
})();
