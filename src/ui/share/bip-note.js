// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The export with the property set BIP (data/bip-places, P-1623), seen before it is made: how many objects lack each property, the form BPD is given in, and, for
 * a file that has a set BIP already, what is to stand where it says something else, and its facts moved to IFC's places.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/bip-note', ['ui/base', 'ui/basic', 'ui/overlays'], (base, basic, overlays) => {
    const { h, t, i18n, replace } = base;
    /** The choices and what the last moving left, by the model, while the page is open. @type {Map<string, any>} */
    const states = new Map();
    const stateOf = (id) => { let s = states.get(id); if (!s) { s = { none: 'O', keep: false, bpd: '', left: [] }; states.set(id, s); } return s; };
    /** What was chosen for a model, as options of the export. @param {any} ds */
    const options = (ds) => { const s = stateOf(ds.id); return Object.assign({ none: s.none, keep: s.keep }, s.bpd ? { bpd: s.bpd } : {}); };
    const kit = () => D.ensure(['kontrollera'], () => D.require('data/bip-places'));

    /** @param {any} ds the model @param {{choices?: boolean}} [o] choices: false where only the kept form of BPD goes with the export */
    function create(ds, o = {}) {
      const s = stateOf(ds.id); let got = /** @type {any} */ (null); let error = ''; let busy = false; const fmt = (n) => i18n.formatNumber(n); const objects = (n) => t('bip.objects', { n });
      const el = h('div', { class: 'dm-stack-xs', 'data-bip-note': '' }, h('dm-progress', { indeterminate: true, label: t('bip.reading') }));
      const small = (key, args, more) => h('p', Object.assign({ class: 'dm-help dm-small', text: t(key, args) }, more || {}));
      async function choose(value) {
        const [form, none] = value.split('.'); s.bpd = form; s.none = none || 'O'; const m = await kit();
        await D.require('platform/storage/idb').setSetting(m.SETTING, form); draw(m);
      }
      async function move() {
        if (busy) return; busy = true; error = ''; const m = await kit(); draw(m);
        try { const done = await m.apply(ds.id); s.left = done.left; overlays.toast.show(t('bip.moved', { n: done.written }), { kind: done.written ? 'ok' : 'warn' }); got = await m.look(ds.id); } catch (err) { error = String((err && err.message) || err); }
        busy = false; draw(m);
      }
      function draw(m) {
        const less = m.NAMES.filter((n) => got.lacks[n]);
        replace(el, small('bip.about'),
          got.all ? h('p', { class: 'dm-small', 'data-bip-all': String(got.all), text: less.length ? t('bip.lacks.head', { all: fmt(got.all) }) : t('bip.whole', { n: got.all }) }) : small('bip.none', {}, { 'data-bip-none': '' }),
          got.all && less.length ? h('ul', { class: 'dm-small' }, less.map((n) => h('li', { 'data-bip-lacks': n, 'data-n': String(got.lacks[n]), text: `${n}: ${objects(got.lacks[n])}` + (n === 'SystemID' && got.loose ? ' ' + t('bip.loose', { n: fmt(got.loose), all: fmt(got.flows) }) : '') }))) : null,
          got.several ? small('bip.several', { objects: objects(got.several) }, { 'data-bip-several': String(got.several) }) : null,
          got.numeric ? small('bip.numeric', { objects: objects(got.numeric) }, { 'data-bip-numeric': String(got.numeric) }) : null,
          o.choices === false || !got.all ? null : h('div', { class: 'dm-row-wrap' },
            basic.select(t('bip.bpd'), ['id', 'answer.O', 'answer.N'].map((v) => ({ value: v, label: t('bip.bpd.' + v) })), s.bpd === 'answer' ? 'answer.' + s.none : 'id', (v) => { choose(v).catch((err) => { error = String(err.message || err); draw(m); }); }, { 'data-bip-bpd': '', title: t('bip.bpd.tip') }),
            got.differ ? basic.select(t('bip.differ'), [{ value: 'places', label: t('bip.differ.places') }, { value: 'set', label: t('bip.differ.set') }], s.keep ? 'set' : 'places', (v) => { s.keep = v === 'set'; }, { 'data-bip-differ': String(got.differ) }) : null),
          got.differ ? small('bip.differ.help', { objects: objects(got.differ) }) : null,
          got.grouped ? h('div', { class: 'dm-row-wrap', 'data-bip-has': String(got.grouped) }, h('span', { class: 'dm-small dm-grow', text: t('bip.has', { objects: objects(got.grouped) }) }),
            got.writes && o.choices !== false ? basic.button({ label: t('bip.move'), icon: 'folder-input', size: 'sm', loading: busy, title: t('bip.move.tip'), 'data-bip-move': '', onClick: move }) : null) : null,
          got.grouped && !got.writes ? small('bip.old.schema') : null,
          s.left.length && got.grouped ? h('ul', { class: 'dm-small', 'data-bip-left': String(s.left.length) }, s.left.map((x) => h('li', { 'data-bip-why': x.why, text: t('bip.why.' + x.why, { name: x.name, value: x.value, objects: objects(x.n) }) }))) : null,
          error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: error }) : null);
      }
      kit().then(async (m) => { if (!s.bpd) s.bpd = await m.form(); got = await m.look(ds.id); draw(m); }).catch((err) => replace(el, h('p', { class: 'dm-error dm-small', role: 'alert', text: String((err && err.message) || err) })));
      return el;
    }
    return { create, options };
  });
})();
