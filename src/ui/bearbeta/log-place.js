// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Läge och byggår (P-2002), a section of Loggbok in Bearbeta: what the saved model says of where the building stands, when it was built and what it is
 * known by (analysis/logbook-place), and *Fyll i*, which writes the identity, the years, the use and the property in the standard's own sets as steps in Ändringar.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/log-place', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/bearbeta/op-form', 'analysis/logbook-place'], (base, basic, overlays, opForm, place) => {
    const { h, t, i18n, replace } = base;
    /** @param {{datasetId?: () => string, addAll?: (steps: any[]) => Promise<any>}} options */
    function create(options) {
      const s = { gone: false, place: /** @type {any} */ (null), building: '', open: false, error: '' }; const el = h('div', { class: 'dm-stack-sm', 'data-log-place': '' });
      let form = /** @type {any} */ (null); let turn = 0;
      const building = () => (s.place ? s.place.buildings.find((b) => b.guid === s.building) || s.place.buildings[0] || null : null);
      async function show() {
        const my = ++turn; const id = options.datasetId ? options.datasetId() : ''; if (!id) return;
        try { const got = await place.read(id); if (my !== turn || s.gone) return; s.place = got; s.error = ''; } catch (err) { if (my !== turn || s.gone) return; s.error = String((err && err.message) || err); }
        render();
      }
      function fill() {
        const b = building(); if (!b) return null;
        const field = (key) => ({ key, label: t(key === 'property' ? 'logbook.fact.property' : 'logbook.place.' + key), tip: t(`logbook.place.${key}.tip`) });
        return opForm.create({ name: 'log-place', grid: true, values: { ident: b.ident, built: b.built, refurbished: b.refurbished, use: b.use, property: s.place.property }, label: t('logbook.place.write'), tip: t('logbook.place.write.tip'), fields: ['built', 'refurbished', 'ident', 'use', 'property'].map(field),
          go: async (v) => {
            const steps = place.stepsFor(s.place, b.guid, v); if (!steps.length) return t('logbook.place.err.same');
            const out = options.addAll ? await options.addAll(steps) : null; if (!out || out.refused) return out ? out.refused.error : t('logbook.place.err.same');
            overlays.toast.show(t('logbook.place.written', { n: i18n.formatNumber(steps.length) }), { kind: 'ok' }); s.open = false; render(); return '';
          } });
      }
      function render() {
        if (s.gone) return; if (form) form.destroy(); form = null;
        if (s.error) { replace(el, h('p', { class: 'dm-error dm-small', text: s.error })); return; }
        const x = s.place; if (!x) { replace(el); return; }
        const b = building(); const none = t('logbook.none'); const kv = /** @type {any} */ (h('dm-kv', { 'data-log-place-facts': '' }));
        kv.items = [[t('logbook.place.position'), place.positionText(x)], [t('logbook.place.crs'), place.crsText(x)], [t('logbook.fact.property'), x.property]].concat(b ? place.factsOf(b).map((f) => [f.label, f.value]) : []).map(([label, value]) => ({ label, value: value || none }));
        if (s.open) form = fill();
        replace(el, x.buildings.length > 1 && b ? basic.select(t('logbook.fact.building'), x.buildings.map((y, i) => ({ value: y.guid, label: y.name || `${t('logbook.fact.building')} ${i + 1}` })), b.guid, (v) => { s.building = v; render(); }, { inline: '', 'data-log-place-building': '' }) : null, kv, form ? form.el : null,
          b && options.addAll ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t(s.open ? 'common.cancel' : 'logbook.place.fill'), size: 'sm', icon: s.open ? 'x' : 'pencil', title: t(s.open ? 'logbook.place.cancel.tip' : 'logbook.place.fill.tip'), 'data-log-place-fill': '', onClick: () => { s.open = !s.open; render(); } })) : null);
      }
      return { el, state: s, show, destroy: () => { s.gone = true; turn++; if (form) form.destroy(); } };
    }
    return { id: 'place', title: 'logbook.place.title', create };
  });
})();
