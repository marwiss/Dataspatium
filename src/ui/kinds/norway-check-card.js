// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Pröva mot plan- og bygningsloven* in Kontrollera for an IFC model while the country for modelling is Norway (PLAN 9 d,
 * B-131): on the person's press the building is measured from the model (data/plan-meter partsOf, over the model's own finished
 * ground when it draws one) and judged by data/norway-check: the eaves and ridge heights against pbl § 29-4 første ledd, the
 * distance to the boundary each facade needs (andre ledd), and a free-standing building without application after SAK10 § 4-1 a. Each finding names its section and what
 * was assumed, and the card says that it is a support: a plan's own provisions go before § 29-4, and the municipality decides.
 * Nothing in the model changes, and nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/norway-check-card', ['ui/base', 'data/plan-check', 'data/plan-meter', 'data/norway-check'], (base, planCheck, planMeter, norway) => {
    const { h, t, i18n, replace } = base;
    const BADGE = { ok: 'ok', fail: 'error', unknown: null };
    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
    const m = (v) => (v === null || v === undefined ? t('norway.none') : i18n.formatNumber(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' m');
    const m2 = (v) => (v === null || v === undefined ? t('norway.none') : i18n.formatNumber(v, { maximumFractionDigits: 1 }) + ' m²');

    /** The building of a model and its findings. @param {string} id */
    async function run(id) {
      const parts = await planMeter.partsOf(id);
      if (!parts.parts.some((p) => p.tris.length)) throw new Error(t('plancheck.err.empty'));
      const { groundAt, finished } = planMeter.groundsOf(parts, null);
      const building = await planCheck.buildingOf(parts.parts, parts.place, { groundAt, turn, levels: parts.levels });
      return norway.check(building, { groundAt, finished });
    }

    /** @param {any} ctx @param {any} ds the model dataset */
    function card(ctx, ds) {
      const { ui } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'norway-check' });
      const st = { busy: false, error: '', result: /** @type {any} */ (null) };
      async function press() {
        if (st.busy) return;
        st.busy = true; st.error = ''; st.result = null; draw();
        try { st.result = await run(ds.id); } catch (err) { st.error = String((err && err.message) || err); }
        st.busy = false; draw();
      }
      /** A measure against its limit as a line. @param {any} x @param {string} prefix */
      const line = (x, prefix) => h('li', { class: 'dm-small', 'data-norway-measure': x.what, 'data-status': x.status },
        h('dm-badge', { text: t('norway.status.' + x.status), kind: BADGE[x.status] }), ' ',
        t(prefix + x.what, { value: x.what === 'area' || x.what === 'bra' ? m2(x.value) : m(x.value), limit: x.what === 'area' || x.what === 'bra' ? m2(x.limit) : m(x.limit) }));
      function findingOf(f) {
        const head = h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('norway.check.' + f.check) + ' (' + f.rule + ')' }),
          h('dm-badge', { text: t('norway.status.' + f.status), kind: BADGE[f.status] }));
        const body = f.check === 'height' ? h('ul', { class: 'dm-stack-xs' }, f.measures.map((x) => line(x, 'norway.height.')))
          : f.check === 'distance' ? h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-small', 'data-norway-needs': String(f.needs), text: t('norway.distance.needs', { needs: m(f.needs) }) }),
            f.facades.length ? h('ul', { class: 'dm-stack-xs' }, f.facades.map((x) => h('li', { class: 'dm-small', 'data-norway-facade': String(x.bearing),
              text: t('norway.distance.facade', { bearing: x.bearing, height: m(x.height), needs: m(x.needs) }) }))) : null)
            : h('ul', { class: 'dm-stack-xs' }, f.conditions.map((x) => line(x, 'norway.exempt.')));
        return h('div', { class: 'dm-stack-xs', 'data-norway-finding': f.check, 'data-status': f.status }, head, body,
          h('p', { class: 'dm-help dm-xs', text: f.assume.map((a) => t('norway.assume.' + a)).join(' ') }));
      }
      /** The building's measures as a list. @param {any} x */
      function measuresOf(x) {
        const kv = /** @type {any} */ (h('dm-kv', { 'data-norway-measures': '' }));
        kv.items = [{ label: t('norway.bya'), value: m2(x.bya) }, { label: t('norway.bta'), value: m2(x.bta) },
          { label: t('norway.eaves'), value: m(x.eaves) }, { label: t('norway.ridge'), value: m(x.ridge) },
          { label: t('norway.ground'), value: x.level === null ? t('norway.ground.lowest') : m(x.level) }];
        return kv;
      }
      function draw() {
        const r = st.result;
        replace(el,
          h('h3', { text: t('norway.title') }),
          h('p', { class: 'dm-help', text: t('norway.help') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('norway.run'), icon: 'ruler', size: 'sm', loading: st.busy, title: t('norway.run.hint'), 'data-norway-run': '', onClick: press })),
          st.error ? h('p', { class: 'dm-error dm-small', 'data-norway-error': '', text: st.error }) : null,
          r ? measuresOf(r.measures) : null,
          r ? h('div', { class: 'dm-stack-sm' }, r.findings.map(findingOf)) : null,
          r ? h('p', { class: 'dm-help dm-xs', text: t('norway.support') }) : null);
      }
      draw();
      return el;
    }
    return { card, run };
  });
})();
