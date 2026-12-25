// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** The choice of a design vehicle (P-2045), shared by Körspår and Korsning: the list, what the vehicle is called and what is to be known of its measures. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/vehicle-choice', ['ui/base', 'ui/basic', 'data/design-vehicles'], (base, basic, vehicles) => {
    const { h, t, i18n } = base; const { SOURCE, STANDARDS } = vehicles; const source = `${SOURCE.id} ${SOURCE.edition}`;
    const fmt = (/** @type {number} */ v) => i18n.formatNumber(v, { maximumFractionDigits: 3 }); const list = (/** @type {string[]} */ keys) => keys.map((k) => t('swept.' + k).replace(/ \([^()]*\)$/, '').toLowerCase()).join(', ');
    /** The list, with the person's own measures first. @param {any} v the vehicle @param {() => void} chosen after it has been filled in and kept @param {any} [more] attributes */
    const select = (v, chosen, more = {}) => basic.select(t('swept.standard'), [{ value: '', label: t('swept.standard.none') }].concat(STANDARDS.map((x) => ({ value: x.code, label: t('swept.vehicle.' + x.code) }))), v.standard || '', (code) => { vehicles.choose(v, code); vehicles.keep(v); chosen(); }, Object.assign({ title: t('swept.standard.tip', { source }) }, more));
    /** What the vehicle is called where its result stands: with its source, or that the measures are the person's own. @param {any} v */
    function titleOf(v) {
      const at = vehicles.standingOf(v); if (!at) return v.name || t('swept.form.' + v.form); const named = t(at.changed.length ? 'swept.standard.own' : at.filled.length ? 'swept.standard.filled' : 'swept.standard.named', { code: at.std.code, source }); return v.name && v.name !== at.std.code ? `${v.name}, ${named}` : named;
    }
    /** What is to be known of the design vehicle chosen, as paragraphs. @param {any} v @returns {any[]} */
    function about(v) {
      const at = vehicles.standingOf(v); if (!at) return []; const { std } = at; const p = (/** @type {string} */ key, /** @type {any} */ args = {}, bad = false) => h('p', { class: bad ? 'dm-warn dm-small' : 'dm-help dm-xs', ['data-vehicle-' + key.split('.')[0]]: '', text: t('swept.standard.' + key, args) });
      return [at.missing.length ? p('missing', { code: std.code, list: list(at.missing) }, true) : null, at.changed.length ? p('changed', { code: std.code, list: list(at.changed) }, true) : null, at.filled.length ? p('added', { list: list(at.filled) }) : null,
        p(std.code === 'Mc' ? 'source.table' : 'source', { source, n: std.figure, date: i18n.formatDate ? i18n.formatDate(SOURCE.from) : SOURCE.from }),
        std.turn ? p('turn', { r: fmt(std.turn), w: fmt(/** @type {number} */ (std.path)) }) : null, std.free ? p('free', { m: fmt(std.free) }) : null, std.together ? p('together', { m: fmt(std.together) }) : null,
        p(!std.most ? 'nowheel' : std.most === 40 ? 'wheel40' : 'wheel'), ...(std.notes || []).map((k) => p('note.' + k))].filter(Boolean);
    }
    return { select, titleOf, about, list };
  });
})();
