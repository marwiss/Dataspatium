// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The place's basis for trying a building (prövningsgrund, PLAN 25 step 8 P1 a), at the top of the card Pröva mot detaljplanen
 * and of Placera på kartan: detaljplan, områdesbestämmelser, ingen plan or okänt (data/plan-basis), with each plan's designation,
 * status, date and source, the plans there that do not apply, and the comprehensive plan's areas as guidance. Where the basis is
 * unknown the person can fetch plans (Inhämta), search Lantmäteriet's plans at the place and fetch one of them (PLAN 25 step 8
 * P1 a2: api/ngp-plans.searchNear, with the source's key and consent, on the person's press only), or confirm that the municipality
 * says the place has none; a confirmation can be taken back. Otherwise only the workspace's plans are read.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/plan-basis-view', ['ui/base', 'ui/basic', 'data/plan-basis'], (base, basic, planBasis) => {
    const { h, t, i18n, replace } = base;
    const KIND = { detaljplan: null, omradesbestammelser: null, forslag: 'warn', ingen: null, okand: 'warn' };
    /** Lantmäteriet's NGP API for detailed plans (presets/api). */
    const NGP = 'lantmateriet-ngp-detaljplan';
    const metres = (v) => i18n.formatNumber(Math.round(v), { maximumFractionDigits: 0 });

    /**
     * @param {{modelId: string, datasets: () => any[], onFetch?: () => void, onBasis?: (result: any) => void}} options
     *   datasets: the workspace's datasets; onFetch: open the place where plans are fetched; onBasis: told each basis found
     * @returns {{el: HTMLElement, state: any, update: (at: {e: number, n: number}|null, where?: string) => Promise<void>, refresh: () => Promise<void>}}
     *   update: the place in SWEREF 99 TM and what it is (origin, building, extent), or null when the model is not on the map
     */
    function create(options) {
      const s = { at: /** @type {{e: number, n: number}|null} */ (null), where: 'origin', result: /** @type {any} */ (null), busy: false, error: '', placed: false, seq: 0, found: /** @type {any} */ (null), searching: false, taking: '' };
      const el = h('div', { class: 'dm-stack-xs', 'data-plan-basis': '' });

      async function refresh() {
        const my = ++s.seq;
        if (!s.at) { s.result = null; render(); return; }
        s.busy = true; s.error = ''; render();
        try {
          const got = await planBasis.basisOf(options.modelId, s.at, options.datasets());
          if (my !== s.seq) return;
          s.result = got;
          if (options.onBasis) options.onBasis(got);
        } catch (err) { if (my === s.seq) { s.error = String((err && err.message) || err); D.log('plan-basis', err); } }
        if (my === s.seq) { s.busy = false; render(); }
      }
      /** @param {{e: number, n: number}|null} at @param {string} [where] */
      function update(at, where = 'origin') {
        s.placed = true;
        s.at = at && Number.isFinite(at.e) && Number.isFinite(at.n) ? { e: at.e, n: at.n } : null;
        s.where = where;
        return refresh();
      }
      /** The NGP source and api/ngp-plans, loaded with the group Inhämta's sources on the first press. */
      async function ngpSource() {
        const ngp = await D.ensure(['sources'], () => D.require('api/ngp-plans'));
        const connector = await D.require('api/connectors').get(NGP);
        if (!connector) throw new Error(t('planbasis.search.noconnector'));
        return { ngp, connector };
      }
      /** Search Lantmäteriet's plans at the place (the person's press). */
      async function search() {
        if (!s.at || s.searching) return;
        s.searching = true; s.error = ''; s.found = null; render();
        try {
          const { ngp, connector } = await ngpSource();
          s.found = await ngp.searchNear(connector, s.at);
        } catch (err) { s.error = String((err && err.message) || err); D.log('plan-basis', err); }
        s.searching = false; render();
      }
      /** Fetch one plan found and keep it as a plan dataset; the basis is read again. @param {any} hit */
      async function take(hit) {
        if (s.taking) return;
        s.taking = hit.id; s.error = ''; render();
        try {
          const { ngp, connector } = await ngpSource();
          await ngp.fetchPlan(connector, hit, {});
          s.found = null;
        } catch (err) { s.error = String((err && err.message) || err); D.log('plan-basis', err); }
        s.taking = '';
        await refresh();
      }
      async function confirm(none) {
        if (!s.at) return;
        try {
          if (none) await planBasis.confirmNone(options.modelId, s.at); else await planBasis.withdraw(options.modelId);
        } catch (err) { s.error = String((err && err.message) || err); render(); return; }
        await refresh();
      }

      /** The plans holding the place that do not apply, each with its status. */
      const goneList = (r) => r.gone.map((p) => `${p.namn || p.name} (${p.status})`).join(', ');
      /** A plan as one line: its name and designation, status, date and source. */
      function planLine(p) {
        const name = [p.namn || p.name, p.beteckning && p.beteckning !== p.namn ? `(${p.beteckning})` : ''].filter(Boolean).join(' ');
        const parts = [name, p.status, p.datum ? t('planbasis.date', { date: p.datum }) : ''].filter(Boolean).join(', ');
        // A plan made in the app, or one whose source is only its own name, has no source to tell.
        const from = p.from && p.from !== p.name ? p.from : '';
        const source = from ? ' ' + t('planbasis.source', { from, date: p.got || '–' }) : p.got ? ' ' + t('planbasis.since', { date: p.got }) : '';
        return h('li', { class: 'dm-small', 'data-plan-basis-plan': p.id, text: parts + '.' + source });
      }
      /** The plans a map of plans shows at the place: category, designation, name and date as the map has them. @param {any[]} mapped */
      const mapLines = (mapped) => h('ul', { class: 'dm-stack-xs' }, mapped.map((m) => h('li', { class: 'dm-small', 'data-plan-basis-mapped': m.slag,
        text: t('planbasis.mapped', { map: m.name, plan: [m.kategori, m.beteckning, m.namn, m.datum, m.status].filter(Boolean).join(', ') }) + (m.got ? ' ' + t('planbasis.source', { from: m.name, date: m.got }) : '') })));
      function render() {
        if (!s.placed) { replace(el); return; }
        const r = s.result;
        const head = h('div', { class: 'dm-row-wrap' }, h('strong', { class: 'dm-small', text: t('planbasis.title') }),
          r ? h('dm-badge', { kind: KIND[r.basis], 'data-plan-basis-is': r.basis, text: t('planbasis.' + r.basis) }) : null);
        if (!s.at) { replace(el, head, h('p', { class: 'dm-help dm-small', 'data-plan-basis-noplace': '', text: t('planbasis.noplace') }),
          options.onPlace ? h('div', null, basic.button({ label: t('place.button'), icon: 'map-pin', size: 'sm', title: t('georef.fix.place.tip'), 'data-plan-basis-place': '', onClick: options.onPlace })) : null); return; }
        const where = h('p', { class: 'dm-help dm-xs', text: t('planbasis.at.' + s.where, { e: metres(s.at.e), n: metres(s.at.n) }) });
        if (!r) { replace(el, head, where, s.error ? h('p', { class: 'dm-error dm-small', text: s.error }) : h('p', { class: 'dm-help dm-small', text: t('planbasis.reading') })); return; }
        const parts = [];
        const mapped = r.mapped || [];
        if (!r.plans.length && (r.basis === 'detaljplan' || r.basis === 'omradesbestammelser')) {
          // Known from a map of plans alone: the plan's provisions are fetched, or read at the municipality.
          parts.push(mapLines(mapped), h('p', { class: 'dm-help dm-small', text: t('planbasis.mapped.help') }),
            h('div', { class: 'dm-row-wrap' },
              r.basis === 'detaljplan' ? basic.button({ label: t('planbasis.search'), icon: 'search', size: 'sm', loading: s.searching, title: t('planbasis.search.tip'), 'data-plan-basis-search': '', onClick: () => search() }) : null,
              options.onFetch ? basic.button({ label: t('planbasis.fetch'), icon: 'download', size: 'sm', variant: 'ghost', title: t('planbasis.fetch.tip'), 'data-plan-basis-fetch': '', onClick: () => options.onFetch && options.onFetch() }) : null));
        } else if (r.basis === 'detaljplan' || r.basis === 'omradesbestammelser') {
          parts.push(h('ul', { class: 'dm-stack-xs' }, r.plans.map(planLine)), h('p', { class: 'dm-help dm-small', text: t('planbasis.' + r.basis + '.help') }));
        } else if (r.basis === 'forslag') {
          // A proposal used as the basis (F517 a): said plainly that it has not gained legal force.
          parts.push(h('ul', { class: 'dm-stack-xs' }, r.plans.map(planLine)), h('p', { class: 'dm-warn dm-small', 'data-plan-basis-proposal': '', text: t('planbasis.forslag.help') }));
        } else if (r.basis === 'ingen') {
          parts.push(h('p', { class: 'dm-help dm-small', text: t('planbasis.ingen.help', { date: r.confirmed.date }) }),
            h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('planbasis.withdraw'), size: 'sm', variant: 'ghost', title: t('planbasis.withdraw.tip'), 'data-plan-basis-withdraw': '', onClick: () => confirm(false) })));
        } else {
          // A plan that holds the place but does not apply (a proposal, or repealed) is named here, not taken for one that misses it.
          const why = r.gone.length ? t('planbasis.okand.gone', { list: goneList(r) }) : (r.held ? t('planbasis.okand.outside', { n: r.held }) : t('planbasis.okand.none')) + ' ' + t('planbasis.okand.help');
          parts.push(h('p', { class: 'dm-help dm-small', 'data-plan-basis-why': r.gone.length ? 'gone' : 'outside', text: why }),
            h('div', { class: 'dm-row-wrap' },
              basic.button({ label: t('planbasis.search'), icon: 'search', size: 'sm', loading: s.searching, title: t('planbasis.search.tip'), 'data-plan-basis-search': '', onClick: () => search() }),
              options.onFetch ? basic.button({ label: t('planbasis.fetch'), icon: 'download', size: 'sm', variant: 'ghost', title: t('planbasis.fetch.tip'), 'data-plan-basis-fetch': '', onClick: () => options.onFetch && options.onFetch() }) : null,
              basic.button({ label: t('planbasis.confirm'), size: 'sm', variant: 'ghost', title: t('planbasis.confirm.tip'), 'data-plan-basis-confirm': '', onClick: () => confirm(true) })));
        }
        if (r.plans.length || r.basis === 'ingen') { if (mapped.length) parts.push(mapLines(mapped)); }
        if (s.found && (r.basis === 'okand' || !r.plans.length)) {
          const f = s.found;
          parts.push(f.plans.length
            ? h('ul', { class: 'dm-stack-xs', 'data-plan-basis-found': String(f.plans.length) }, f.plans.map((p) => h('li', { class: 'dm-row-wrap dm-small', 'data-plan-basis-hit': p.id },
              h('span', { text: [[p.namn, p.beteckning && p.beteckning !== p.namn ? `(${p.beteckning})` : ''].filter(Boolean).join(' '), p.status, p.kommun, p.datum ? t('planbasis.date', { date: p.datum }) : ''].filter(Boolean).join(', ') }),
              basic.button({ label: t('planbasis.take'), icon: 'download', size: 'sm', loading: s.taking === p.id, title: t('planbasis.take.tip'), 'data-plan-basis-take': p.id, onClick: () => take(p) }))))
            : h('p', { class: 'dm-help dm-small', 'data-plan-basis-found': '0', text: t('planbasis.found.none') }));
          if (f.more) parts.push(h('p', { class: 'dm-help dm-xs', text: t('planbasis.found.more', { n: f.plans.length }) }));
        }
        if (r.gone.length && r.basis !== 'okand') parts.push(h('p', { class: 'dm-help dm-xs', 'data-plan-basis-gone': String(r.gone.length), text: t('planbasis.gone', { list: goneList(r) }) }));
        if (r.overview.length) parts.push(h('p', { class: 'dm-help dm-xs', 'data-plan-basis-overview': String(r.overview.length), text: t('planbasis.overview', { list: r.overview.map((o) => [o.tema, o.namn || o.precisering].filter(Boolean).join(': ')).join('; ') }) }));
        replace(el, head, where, ...parts, s.error ? h('p', { class: 'dm-error dm-small', text: s.error }) : null);
      }
      render();
      return { el, state: s, update, refresh };
    }
    return { create };
  });
})();
