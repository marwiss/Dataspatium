// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What Boverket's open services say of the place, under *Platsens förutsättningar* in the card Pröva mot detaljplanen (P-714,
 * P-716): a picture of one kind of national interest round the building, from Boverket's viewing service; the national interests the building stands in (api/national-interests) and the characteristic climate loads there
 * (api/climate-loads), each fetched on a press of its own, after the consent. Facts with their source and what they do not say,
 * never a decision nor a design value. A source held back (the preset's `held`, api/connectors) has no button here, and with both
 * held the part is empty.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const SVG = 'http://www.w3.org/2000/svg';
  D.define('ui/kinds/site-sources-view', ['ui/base', 'api/national-interests', 'api/climate-loads'], (base, interests, loads) => {
    const { h, t, replace } = base;

    /** @param {any} ui shell context's components @returns {{el: HTMLElement, place: (ring: number[][]|null) => Promise<void>}} */
    function create(ui) {
      const el = h('div', { class: 'dm-stack-sm', 'data-site-sources': '' });
      const s = { ring: /** @type {number[][]|null} */ (null), seq: 0, busy: '', error: '', offered: { interests: false, loads: false }, found: /** @type {any[]|null} */ (null), climate: /** @type {any[]|null} */ (null), kind: 'kulturmiljo', view: /** @type {any} */ (null) };
      const forget = () => { if (s.view) URL.revokeObjectURL(s.view.url); s.view = null; };

      /** The building's outline in SWEREF 99 TM, or null: a new place forgets what was fetched for the last. */
      async function place(ring) {
        const my = ++s.seq;
        s.ring = ring && ring.length >= 4 && ring.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])) ? ring : null;
        forget(); s.found = null; s.climate = null; s.error = ''; s.busy = '';
        const [a, b] = s.ring ? await Promise.all([interests.source(), loads.source()]).catch((err) => { D.log('site-sources', err); return [null, null]; }) : [null, null];
        if (my !== s.seq) return;
        s.offered = { interests: !!a, loads: !!b };
        draw();
      }
      /** @param {'interests'|'loads'|'view'} what */
      async function fetchIt(what) {
        if (s.busy || !s.ring) return;
        const my = s.seq; const ring = s.ring;
        s.busy = what; s.error = ''; draw();
        try {
          if (what === 'view') { const got = await interests.picture(ring, s.kind); if (my !== s.seq) return; forget(); const { blob, ...told } = got; s.view = Object.assign(told, { url: URL.createObjectURL(blob), ring }); }
          else if (what === 'interests') { const got = await interests.at(ring); if (my !== s.seq) return; s.found = got; }
          else {
            const n = ring.length - 1;
            const mid = ring.slice(0, n).reduce((m, p) => ({ e: m.e + p[0] / n, n: m.n + p[1] / n }), { e: 0, n: 0 });
            const got = await loads.around(mid); if (my !== s.seq) return; s.climate = got;
          }
        } catch (err) { if (my !== s.seq) return; s.error = String((err && err.message) || err); D.log('site-sources', err); }
        s.busy = ''; draw();
      }
      const interestsPart = () => (!s.found ? null : h('div', { class: 'dm-stack-xs', 'data-site-interests': String(s.found.length) },
        s.found.length ? h('ul', { class: 'dm-stack-xs' }, s.found.map((x) => h('li', { class: 'dm-small', 'data-interest': x.kind },
          h('strong', { text: t('interests.kind.' + x.kind) + (x.name ? ': ' + x.name : '') }), x.section ? ' ' + t('interests.section', { chapter: x.section.split(':')[0], section: x.section.split(':')[1] }) : null,
          h('div', { class: 'dm-help dm-xs' }, t('interests.layer', { layer: x.layer }) + (x.authority ? ' ' + t('interests.authority', { authority: x.authority }) : ''),
            x.link ? ' ' : null, x.link ? h('a', { href: x.link, target: '_blank', rel: 'noopener noreferrer', text: t('interests.more') }) : null))))
          : h('p', { class: 'dm-small', text: t('interests.none') }),
        h('p', { class: 'dm-help dm-xs', text: t('interests.support', { kinds: interests.NOT_MAPPED.map((k) => D.inline(t('interests.kind.' + k))).join(', ') }) })));
      const sectionOf = (/** @type {string} */ section) => t('interests.section', { chapter: section.split(':')[0], section: section.split(':')[1] });
      /**
       * The picture with the building drawn over it: it says by eye whether the building stands within. Boverket lets it be looked at and
       * not worked on: it lives in this element alone, under an address of the page's own, names its source in itself, is no dataset, is
       * given to no document, package, export or AI, and is not printed (components.css).
       */
      const viewPart = () => {
        if (!s.view) return null;
        const v = s.view; const make = (/** @type {string} */ name, /** @type {Record<string, any>} */ at) => { const el2 = document.createElementNS(SVG, name); for (const [k, x] of Object.entries(at)) el2.setAttribute(k, String(x)); return el2; };
        const name = t('interests.kind.' + v.kind); const svg = make('svg', { viewBox: `0 0 ${v.side} ${v.side}`, role: 'img', 'aria-label': t('interests.view.alt', { kind: name }), width: '100%', class: 'dm-site-picture' });
        const points = v.ring.map((/** @type {number[]} */ p) => `${(p[0] - v.box[0]).toFixed(1)},${(v.box[3] - p[1]).toFixed(1)}`).join(' ');
        svg.append(make('image', { href: v.url, width: v.side, height: v.side }), make('polygon', { points, class: 'dm-site-picture-edge' }), make('polygon', { points, class: 'dm-site-picture-building' }), make('circle', { cx: v.side / 2, cy: v.side / 2, r: 60, class: 'dm-site-picture-edge' }), make('circle', { cx: v.side / 2, cy: v.side / 2, r: 60, class: 'dm-site-picture-ring' }));
        for (const part of ['edge', 'words']) { const words = make('text', { x: 30, y: v.side - 40, class: 'dm-site-picture-' + part }); words.textContent = t('interests.view.source'); svg.append(words); }
        return h('div', { class: 'dm-stack-xs', 'data-site-view': v.kind }, h('p', { class: 'dm-small' }, h('strong', { text: name }), ' ' + sectionOf(v.section) + ' ' + t('interests.authority', { authority: v.authority || t('interests.county') })), svg,
          h('p', { class: 'dm-help dm-xs', text: t('interests.view.support', { side: v.side / 1000, kinds: interests.NOT_MAPPED.map((k) => D.inline(t('interests.kind.' + k))).join(', ') }) }),
          h('a', { class: 'dm-small', href: 'https://www.boverket.se/sv/PBL-kunskapsbanken/riksintressen/kartor/', target: '_blank', rel: 'noopener noreferrer', text: t('interests.view.page') }));
      };
      const chooser = () => {
        const pick = /** @type {any} */ (h('dm-select', { label: t('interests.view.kind'), 'data-site-view-kind': '' }));
        pick.options = interests.KINDS.map(([kind]) => ({ value: String(kind), label: t('interests.kind.' + kind) })); pick.value = s.kind; pick.disabled = !!s.busy;
        pick.addEventListener('change', () => { s.kind = pick.value; forget(); s.error = ''; draw(); }); return pick;
      };
      const loadsPart = () => {
        if (!s.climate) return null;
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = s.climate.map((x) => ({ label: t('climateloads.' + x.load), value: x.value === null ? t('climateloads.outside') : `${x.value} ${x.unit}`.trim() + (x.others.length ? ' ' + t('climateloads.others', { values: x.others.join('; ') }) : '') }));
        return h('div', { class: 'dm-stack-xs', 'data-site-loads': '' }, kv, h('p', { class: 'dm-help dm-xs', text: t('climateloads.support') }));
      };
      function draw() {
        const button = (what, key) => ui.button({ label: t(key), icon: 'download', size: 'sm', variant: 'ghost', loading: s.busy === what, disabled: !!s.busy && s.busy !== what, title: t(key + '.hint'), 'data-site-fetch': what, onClick: () => fetchIt(what) });
        replace(el, s.ring ? h('div', { class: 'dm-stack-xs' }, chooser(), h('div', { class: 'dm-row-wrap' }, button('view', 'interests.view'))) : null,
          s.ring && (s.offered.interests || s.offered.loads) ? h('div', { class: 'dm-row-wrap' }, s.offered.interests ? button('interests', 'interests.fetch') : null, s.offered.loads ? button('loads', 'climateloads.fetch') : null) : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-site-sources-error': '', text: s.error }) : null,
          viewPart(), interestsPart(), loadsPart());
      }
      return { el, place };
    }
    return { create };
  });
})();
