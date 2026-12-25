// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card that tries a model's floor area against the building right under the Danish, Finnish, Åland, Faroese or Greenlandic package (data/floor-area-check;
 * P-147, P-1668, P-1715), in the form of the Norwegian card (ui/kinds/norway-check-card). The person gives the plot's area and what the plan says; the
 * model is measured on the press. Each storey is shown with what counts at least and at most and why, then the law's own words with
 * their address. Nothing in the model changes and nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/floor-area-card', ['ui/base', 'data/datasets', 'data/country', 'data/floor-area-check', 'data/plan-check', 'data/plan-meter', 'analysis/area-measure'], (base, datasets, country, floorArea, planCheck, planMeter, areaMeasure) => {
    const { h, t, i18n, replace } = base;
    const BADGE = { ok: 'ok', fail: 'error', whole: 'warn', judge: null, plot: null, limit: null, none: null };
    const num = (v) => i18n.formatNumber(v, { maximumFractionDigits: 1 });
    /** One number, or the least and the most. @param {number} low @param {number} high @param {string} unit */
    const span = (low, high, unit) => (low === high ? num(low) : num(low) + '–' + num(high)) + ' ' + unit;

    /** The ground along the building in the model's heights, from the ground the model draws itself; null without one. @param {string} id */
    async function groundOf(id) {
      try {
        const parts = await planMeter.partsOf(id); const { groundAt } = planMeter.groundsOf(parts, null);
        if (!groundAt || !parts.place) return null;
        const building = await planCheck.buildingOf(parts.parts, parts.place, { groundAt, turn: () => new Promise((r) => setTimeout(r, 0)), levels: parts.levels });
        const ring = building.outline && building.outline.length >= 4 ? building.outline : building.ring || [];
        if (building.z0 === null || building.z0 === undefined || ring.length < 4) return null;
        const along = planCheck.levelAlong(ring, groundAt);
        return along.min === null || along.missing ? null : { min: along.min - building.z0, max: /** @type {number} */ (along.max) - building.z0, buried: planCheck.buriedOf(building, along.mean), sunk: building.sunk };
      } catch (err) { D.log('floor-area', err); return null; }
    }
    /** The plot's area as the model gives it (Qto_SiteBaseQuantities.GrossArea on IfcSite), or null. @param {string} id */
    async function plotOf(id) {
      const r = await (await datasets.ensureOpen(id)).engine.exec("select q.varde from _quantities q join _entities e on e.id = q.id where upper(e.typ) = 'IFCSITE' and q.namn = 'GrossArea' and q.varde > 0 limit 1");
      return r[0] && r[0].values[0] ? Number(r[0].values[0][0]) : null;
    }
    /** The heights and distances of the Faroese or Greenlandic building right, or null for a model that cannot be measured so; one without a place on the map in its own axes. @param {string} id @param {string} kind @param {any[]} storeys @param {'FO'|'GL'} code */
    async function rightOf(id, kind, storeys, code) {
      try {
        const parts = await planMeter.partsOf(id, null, { unplaced: true }); if (!parts.parts.some((p) => p.tris.length)) return null; const { groundAt } = parts.place ? planMeter.groundsOf(parts, null) : { groundAt: null };
        return floorArea.rightOf(await planCheck.buildingOf(parts.parts, parts.place || { toTM: (x, y) => [x, y], z0: null }, { groundAt, turn: () => new Promise((r) => setTimeout(r, 0)), levels: parts.levels }), kind, storeys, groundAt, code);
      } catch (err) { D.log('floor-area', err); return null; }
    }
    /** @param {string} id @param {'DK'|'FI'|'AX'|'FO'|'GL'} code @param {any} facts */
    async function run(id, code, facts) {
      const got = await areaMeasure.measure(id, { gross: true });
      const result = floorArea.check(got, code, facts, got.storeys.length ? await groundOf(id) : null);
      return code === 'FO' || code === 'GL' ? Object.assign(result, { right: await rightOf(id, facts.kind, result.storeys, code) }) : result;
    }

    /** @param {any} ctx @param {any} ds the model dataset @param {'DK'|'FI'|'AX'|'FO'|'GL'} code */
    function card(ctx, ds, code) {
      const { ui } = ctx; const key = code.toLowerCase(); const byRatio = floorArea.BY_RATIO[code];
      const st = { busy: false, error: '', result: /** @type {any} */ (null) };
      const facts = /** @type {any} */ ({ kind: 'detached', plot: null, limit: null, others: null, homes: null });
      const answer = h('div', { class: 'dm-stack-sm', 'aria-live': 'polite' });
      const fail = (err) => { D.require('ui/overlays').failed(ctx.shell, err); };
      const input = (name, unit) => /** @type {any} */ (h('dm-input', { type: 'number', min: '0', step: 'any', label: t('floorarea.' + name + (name === 'limit' ? '.' + key : '')) + (unit ? ` (${unit})` : ''), help: name === 'limit' ? t('floorarea.limit.hint.' + key) : null, 'data-floor-field': name }));
      /** @type {Record<string, any>} */
      const fields = {};
      if (byRatio) { fields.kind = h('dm-select', { label: t('floorarea.kind'), 'data-floor-field': 'kind' }); fields.kind.options = Object.keys(byRatio.ratios).map((v) => ({ value: v, label: t('floorarea.kind.' + v, { n: byRatio.ratios[v] }) })); }
      if (code === 'GL') { fields.kind = h('dm-select', { label: t('floorarea.kind'), 'data-floor-field': 'kind' }); fields.kind.options = Object.keys(floorArea.GL.small).map((v) => ({ value: v, label: t('floorarea.kind.gl.' + v) })); }
      if (code !== 'FI' && code !== 'GL') fields.plot = input('plot', 'm²');
      fields.limit = input('limit', byRatio ? '%' : 'm²'); fields.others = input('others', 'm²');
      if (byRatio || code === 'GL') fields.homes = input('homes', '');
      let touched = false;
      const show = () => { if (code === 'GL' && facts.kind !== 'etage') facts.kind = 'other'; for (const k of Object.keys(fields)) fields[k].value = facts[k] === null ? '' : String(facts[k]); };
      for (const k of Object.keys(fields)) fields[k].addEventListener('change', () => { touched = true; facts[k] = k === 'kind' ? fields[k].value : Number(fields[k].value) || null; st.result = null; draw(); floorArea.keep(ds.id, code, facts).catch(fail); });

      async function press() {
        if (st.busy) return;
        st.busy = true; st.error = ''; st.result = null; draw();
        try { st.result = await run(ds.id, code, facts); } catch (err) { st.error = String((err && err.message) || err); }
        st.busy = false; draw();
      }
      const term = (k) => country.term(k, code) || t('country.term.' + k);
      const metres = (v) => (v === null ? t('norway.none') : i18n.formatNumber(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' m');
      /** The heights, the storeys and the distances of BK17 kap. 2.2.3. @param {any} x floorArea.rightOf's */
      const rightPart = (x) => h('div', { class: 'dm-stack-xs', 'data-floor-right': '' }, h('strong', { class: 'dm-small', text: t('floorarea.right' + (code === 'GL' ? '.gl' : '')) }),
        h('ul', { class: 'dm-stack-xs' }, x.measures.map((m) => h('li', { class: 'dm-small', 'data-floor-measure': m.what, 'data-status': m.status }, h('dm-badge', { text: t('floorarea.status.' + m.status), kind: BADGE[m.status] }), ' ', t('floorarea.right.' + m.what, m.what === 'storeys' ? { value: m.value, limit: m.limit } : { value: metres(m.value), limit: metres(m.limit) })))),
        x.facades.length ? h('ul', { class: 'dm-stack-xs' }, x.facades.map((f) => h('li', { class: 'dm-small', 'data-floor-facade': String(f.bearing) }, t('floorarea.right.facade', { bearing: f.bearing, height: metres(f.height), needs: metres(f.needs) })))) : null,
        h('p', { class: 'dm-help dm-xs', text: t('floorarea.right.ground.' + x.ground) + ' ' + t('floorarea.right.note' + (code === 'GL' ? '.gl' : '')) }));
      function resultOf(r) {
        const kv = /** @type {any} */ (h('dm-kv', { 'data-floor-measures': '' }));
        kv.items = [{ label: term('bta'), value: span(r.low, r.high, 'm²') }, byRatio && r.ratio ? { label: term('density'), value: span(r.ratio.low, r.ratio.high, '%') } : null,
          r.limit ? { label: t('floorarea.may.' + r.limitFrom), value: num(r.limit) + (byRatio ? ' %' : ' m²') } : null].filter(Boolean);
        const lang = country.termLanguage() || '';
        return [
          h('div', { class: 'dm-row', 'data-floor-status': r.status }, h('dm-badge', { text: t('floorarea.status.' + r.status), kind: BADGE[r.status] })),
          h('p', { class: 'dm-small', text: t('floorarea.says.' + r.status + (r.status === 'plot' || (r.status === 'limit' && code !== 'GL') ? '' : '.' + key)) }),
          r.status === 'none' ? null : kv,
          h('ul', { class: 'dm-stack-xs' }, r.storeys.map((s) => h('li', { class: 'dm-small', 'data-floor-storey': s.name }, `${s.name}: ${span(s.low, s.high, 'm²')}`, s.why.length ? '. ' + s.why.map((w) => t('floorarea.why.' + w + (w.startsWith('basement') || w === 'attic' || w === 'voids' ? '.' + key : ''))).join(' ') : ''))),
          (r.buried !== undefined || r.sunk) && !r.right ? h('p', { class: 'dm-small', 'data-floor-buried': '', text: t(r.sunk ? 'floorarea.sunk' : 'floorarea.buried') }) : null, r.right ? rightPart(r.right) : null,
          h('p', { class: 'dm-help dm-xs', text: [r.small ? t('floorarea.small' + (code === 'DK' ? '' : '.' + key), { area: num(r.small) }) : '', r.unmeasured.length ? t('floorarea.unmeasured', { names: r.unmeasured.join(', ') }) : '', r.thick ? t('floorarea.thick', { area: num(r.thick) }) : '', r.missing ? t('floorarea.missing', { n: r.missing }) : '', t('floorarea.left.' + key), t('floorarea.support')].filter(Boolean).join(' ') }),
          h('details', { 'data-floor-law': '' }, h('summary', { class: 'dm-small', text: t('floorarea.law') }), floorArea.QUOTES[code].map((q) => { const l = q.text[lang] ? lang : Object.keys(q.text)[0]; return h('p', { class: 'dm-small' }, h('a', { href: (q.urls && q.urls[l]) || q.url, target: '_blank', rel: 'noopener', text: q.rule }), ': ', h('q', { lang: l, text: q.text[l] })); })),
        ];
      }
      function draw() {
        replace(answer,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('floorarea.run'), icon: 'ruler', size: 'sm', loading: st.busy, title: t('floorarea.run.hint'), 'data-floor-run': '', onClick: press })),
          st.error ? h('p', { class: 'dm-error dm-small', 'data-floor-error': '', text: st.error }) : null, ...(st.result ? resultOf(st.result) : []));
      }
      draw();
      floorArea.read(ds.id, code).then(async (kept) => { if (!kept.plot && fields.plot) kept.plot = await plotOf(ds.id); if (!touched) { Object.assign(facts, kept); show(); } }).catch(fail);
      return h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'floor-area', 'data-floor-code': code },
        h('h3', { text: t('floorarea.title.' + key) }), h('p', { class: 'dm-help', text: t('floorarea.help.' + key) }),
        h('div', { class: 'dm-row-wrap' }, Object.values(fields)), answer);
    }
    return { card, run, plotOf };
  });
})();
