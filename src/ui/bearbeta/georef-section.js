// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Georeferering (B-201), the content of the section in the model view's inspector: where the model's georeference sits and what
 * deviates from the native IFC form (data/model-links georefOf: data/georef diagnose and data/federation compareGeoref), in one plain
 * sentence per file, the deviations as short lines, the step that puts them right as a button, and the values under Tekniska värden.
 * The steps go into each file's own change set and move nothing on the map: normalize_georeference for a site that is turned or
 * moved, Placera på kartan for a model without a place, and for a linked model without one the host's conversion. As a linked model
 * shares the host's project coordinates only until the host's site is moved, the host's step takes the links' steps with it. A model
 * without a place whose linked model has one is offered that one's. A model far from its origin, or with the map's coordinates twice, is
 * moved to the origin with rebase_coordinates (P-639), the files in the same coordinates by the same point, once the person has agreed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/georef-section', ['ui/base', 'ui/basic', 'data/model-links', 'data/federation', 'ui/bearbeta/georef-site', 'ui/overlays', 'data/georef'], (base, basic, modelLinks, fed, siteFix, overlays, georef) => {
    const { h, t, i18n } = base;
    /** What stands with the technical values: true, but nothing to act on. */
    const MINOR = new Set(['crs_name', 'no_latitude', 'latlon_preset', 'psets_on_site', 'other_operation']);
    /** Said by the file's sentence already. */
    const SAID = new Set(['no_map_conversion', 'map_in_site', 'map_in_geometry']);
    /** What map coordinates in the site bring along, and their repair takes away: not told or counted beside them. */
    const ALONG = new Set(['site_offset', 'far_from_origin', 'no_map_conversion']);
    /** Whether the core writes true north in TrueNorth (F662 a), as its catalogue says; one that writes the map's north has nothing to mend it with. */
    const writesTrue = () => D.require('ai/model-ops').TOOLS.some((x) => x.name === 'normalize_georeference' && /meridian convergence/i.test(x.description));
    const mendable = (f) => f.code !== 'true_north_is_grid' || writesTrue();
    const inSite = (d) => d.findings.find((f) => f.code === 'map_in_site') || null;
    /** Map coordinates the file says nothing about, in the site or in the elements themselves (P-639). */
    const mapped = (d) => inSite(d) || d.findings.find((f) => f.code === 'map_in_geometry') || null;
    const fmt = (v, digits = 2) => i18n.formatNumber(Number(v) || 0, { maximumFractionDigits: digits });

    // ---- the words, shared with the card in Kontrollera (ui/kinds/georef-card) ------------------------------------------------
    const nameOf = (d) => fed.epsgOf(d.placement.crs) || d.placement.crs;
    /** Where a file's georeference stands, in one sentence. @param {any} d the diagnosis */
    function sentence(d) {
      const has = (code) => d.findings.find((f) => f.code === code);
      if (inSite(d)) return t('georef.state.site');
      if (mapped(d)) return t('georef.state.geometry');
      if (!d.placement) return t(has('latlon_preset') ? 'georef.state.preset' : (has('no_map_conversion') || {}).latLon ? 'georef.state.latlon' : 'georef.state.none');
      if (!nameOf(d)) return t('georef.state.nocrs');
      if (!fed.epsgOf(d.placement.crs)) return t('georef.state.unknown', { crs: d.placement.crs });
      return t(d.findings.some((f) => f.level !== 'info') ? 'georef.state.map' : 'georef.state.ok', { crs: nameOf(d) });
    }
    /** A finding in words. @param {any} f */
    const told = (f) => t('georef.find.' + f.code + (f.code === 'crs_name' && !f.epsg ? '.unknown' : ''), { north: fmt(f.north), expected: fmt(f.expected), rotation: fmt(f.rotation), turn: fmt(Math.abs(f.rotation)), distance: fmt(f.distance), km: fmt(f.distance / 1000, 1), scale: fmt(f.scale, 7), unit: fmt(f.unit, 7), ppm: fmt(georef.perKm(f), 0), context: f.context, name: f.name, crs: f.crs, epsg: f.epsg });
    const line = (f) => h('li', { class: (f.level === 'error' ? 'dm-error' : f.level === 'warn' ? 'dm-warn' : 'dm-help') + ' dm-small', 'data-georef-finding': f.code, text: told(f) });
    /** A file's findings as lines, but those its sentence and the technical values tell; null without any. @param {any} d @param {number} slot */
    function list(d, slot) {
      const said = d.findings.filter((f) => !SAID.has(f.code) && !MINOR.has(f.code) && !(inSite(d) && ALONG.has(f.code)) && (!slot || f.level !== 'info') && mendable(f));
      return said.length ? h('ul', { class: 'dm-stack-xs' }, ...said.map(line)) : null;
    }
    /** How a linked model stands to the model, in one sentence; null when neither is georeferenced. @param {any} c compareGeoref's @param {string} host */
    function standing(c, host) {
      if (c.state === 'none') return null;
      return h('p', { class: (c.level === 'warn' ? 'dm-warn' : 'dm-help') + ' dm-small', 'data-georef-standing': c.state,
        text: t('georef.link.' + (c.moved ? 'moved' : c.unsure ? 'crs.name' : c.state === 'mixed' ? 'mixed.' + c.missing : c.state), { name: host, distance: fmt(c.distance, 1), rotation: fmt(c.rotation) }) });
    }
    /** What deviates in a file, and in how it stands to the model; a file without a place is counted once, by its own finding. @param {any} d @param {any} [c] */
    const deviations = (d, c) => d.findings.filter((f) => f.level !== 'info' && !(inSite(d) && ALONG.has(f.code))).length + (c && c.level === 'warn' && c.state !== 'mixed' ? 1 : 0);

    /**
     * @param {{datasetId: string, name: () => string, changed: () => void, waiting: (slot: number) => boolean, add: (slot: number, args: any, tool?: string) => Promise<any>, place: () => void, align?: (slot: number) => void, building?: () => void}} options
     *   waiting: whether the change set of a file (0 the model, else the link's slot) has the step; add: the step into it; place: open Placera på kartan;
     *   align: open Placera mot en länkad modell (ui/bearbeta/place-link) for a link;
     *   building: open Ny byggnad på platsen (ui/bearbeta/site-building) for the model
     * @returns {{read: (bounds: any) => Promise<void>, content: () => {deviations: number, nodes: HTMLElement[]}|null}}
     */
    function create(options) {
      let got = /** @type {any} */ (null); let seq = 0; let busy = false;
      /** The files whose technical values are unfolded, kept while the inspector is drawn again. */
      const unfolded = new Set();
      const site = siteFix.create({ changed: options.changed, datasetId: options.datasetId });

      async function read(bounds) {
        const my = ++seq;
        const next = await modelLinks.georefOf(options.datasetId, { bounds, extents: true });
        if (my !== seq) return;
        got = next;
        options.changed();
      }

      /** The steps in turn, one press at a time. @param {Array<[number, any, string?]>} steps */
      async function run(steps) {
        if (busy) return;
        busy = true;
        try { for (const [slot, args, tool] of steps) { const out = await options.add(slot, args, tool); if (out && out.error) break; } } finally { busy = false; }
        options.changed();
      }
      /** The links that lose their footing when the model's site moves: without a place of their own, and given one with it. */
      const following = () => got.links.map((l, i) => ({ slot: l.slot, give: got.compare.links[i].give })).filter((x) => x.give && !options.waiting(x.slot));
      /** The model without a place, which takes the link's before the link's site moves. @param {number} slot */
      const leading = (slot) => got.links.map((l, i) => ({ slot: 0, from: l.slot, give: got.compare.links[i].take })).filter((x) => x.from === slot && x.give && !options.waiting(0));

      /**
       * The files that lie in the same map coordinates without a conversion, which get the same with the one whose site has them, so
       * that all lie as they do; that one last, as the others' steps are approved first. @param {number} slot @param {any} args
       */
      const together = (slot, args) => [{ slot: 0, d: got.host }].concat(got.links.map((l) => ({ slot: l.slot, d: l.diagnosis })))
        .filter((x) => x.slot !== slot && !x.d.placement && x.d.movable && !options.waiting(x.slot) && x.d.findings.some((f) => f.code === 'map_in_site' || f.code === 'far_from_origin'))
        .map((x) => /** @type {[number, any]} */ ([x.slot, args])).concat([[slot, args]]);

      /** Whether two files' conversions are one, so that their coordinates are too. @param {any} p @param {any} q */
      const alike = (p, q) => (!p || !q ? !p && !q : ['eastings', 'northings', 'height', 'rotation', 'scale'].every((k) => Math.abs((Number(p[k]) || 0) - (Number(q[k]) || 0)) < 1e-6));
      /**
       * The coordinates moved so that a point becomes the origin, in the file and in those that lie in the same coordinates with the same
       * fault, by the same point, as they lie together only then. @param {number} slot @param {any} d @param {any} f the finding @param {any} args
       */
      async function rebase(slot, d, f, args) {
        const files = [{ slot: 0, name: options.name(), d: got.host }].concat(got.links.map((l) => ({ slot: l.slot, name: l.name, d: l.diagnosis })))
          .filter((x) => x.slot === slot || (!options.waiting(x.slot) && x.d.movable && alike(x.d.placement, d.placement) && x.d.findings.some((y) => y.code === f.code)));
        const said = t(args.conversion === 'keep' ? 'georef.rebase.confirm.twice' : 'georef.rebase.confirm', { files: i18n.listOf(files.map((x) => x.name)), point: args.point.slice(0, 2).map((v) => fmt(v, 3)).join(' · ') });
        if (!(await overlays.dialog.confirm(said, { title: t('georef.rebase.title'), okLabel: t('georef.rebase.ok') })) || options.waiting(slot)) return;
        await run(files.map((x) => /** @type {[number, any, string]} */ ([x.slot, Object.assign({}, args, { confirm: true }), 'rebase_coordinates'])));
      }

      /** A file's button for the findings a step puts right, or what waits. @param {number} slot @param {any} d @param {string} name */
      function fixes(slot, d, name) {
        // Bearbeta's view tells what is wrong; it is put right in Rita (P-1068).
        if (options.look && options.look()) return d.findings.some((f) => f.fix) ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('georef.fix.rita'), icon: 'pen-tool', size: 'sm', title: t('rita.open.tip'), 'data-georef-rita': String(slot), onClick: options.onRita })) : null;
        if (options.waiting(slot)) {
          const first = !slot && got.links.some((l, i) => got.compare.links[i].give && options.waiting(l.slot));
          return h('p', { class: 'dm-help dm-small', 'data-georef-waiting': String(slot), text: (slot ? t('georef.waiting.link', { name }) : t('georef.waiting')) + (first ? ' ' + t('georef.waiting.order') : '') });
        }
        const at = mapped(d);
        if (at && at.fix) {
          const far = at.code === 'map_in_geometry' ? d.findings.find((f) => f.code === 'far_from_origin' && f.point && (f.point[0] || f.point[1])) : null;
          return site.view(slot, at, (args) => { void run(together(slot, args)); }, far ? (crs) => { void rebase(slot, d, far, { point: far.point, conversion: 'move', crs }); } : null);
        }
        const some = d.findings.filter((f) => f.fix === 'normalize' && mendable(f));
        const buttons = [];
        if (some.length) {
          const site = some.some((f) => f.code === 'site_rotated' || f.code === 'site_offset');
          // What shares the file's project coordinates only until its site is moved goes first: the links, or for a link the model.
          const along = !site ? [] : slot ? leading(slot) : following();
          buttons.push(basic.button({ label: t(site ? 'georef.fix.normalize' : 'georef.fix.north'), icon: 'check', size: 'sm', title: t(!site ? 'georef.fix.north.tip' : !along.length ? 'georef.fix.normalize.tip' : slot ? 'georef.fix.normalize.host.tip' : 'georef.fix.normalize.links.tip', { name: options.name() }), 'data-georef-normalize': String(slot),
            onClick: () => run(along.map((x) => /** @type {[number, any]} */ ([x.slot, x.give])).concat([[slot, {}]])) }));
        }
        // The doubled coordinates first: they are large too, and one move puts both right.
        const off = d.findings.find((f) => f.code === 'map_twice') || d.findings.find((f) => f.code === 'far_from_origin');
        if (off && off.fix && !some.length) {
          const twice = off.code === 'map_twice';
          buttons.push(basic.button({ label: t('georef.fix.rebase'), icon: 'move', size: 'sm', title: t(twice ? 'georef.fix.rebase.twice.tip' : 'georef.fix.rebase.tip'), 'data-georef-rebase': off.code,
            onClick: () => { void rebase(slot, d, off, { point: off.point, conversion: twice ? 'keep' : 'move' }); } }));
        }
        // The panel works on the model in the view; a linked model is placed in its own.
        if (!slot && d.findings.some((f) => f.fix === 'place')) buttons.push(basic.button({ label: t('place.button'), icon: 'map-pin', size: 'sm', title: t('georef.fix.place.tip'), 'data-georef-place': '', onClick: options.place }));
        return buttons.length ? h('div', { class: 'dm-row-wrap' }, ...buttons) : null;
      }
      function values(slot, d) {
        const el = /** @type {any} */ (h('dm-kv')); const p = d.place; const s = d.site;
        el.items = [{ label: 'LoGeoRef', value: String(d.level) }, p ? { label: t('georef.value.crs'), value: p.crs || '–' } : null,
          p ? { label: t('georef.value.origin'), value: [p.eastings, p.northings, p.height].map((v) => fmt(v, 3)).join(' · ') } : null, p ? { label: t('georef.value.rotation'), value: fmt(p.rotation, 4) + '°' } : null,
          p ? { label: t('georef.value.scale'), value: fmt(p.scale, 7) } : null, s ? { label: t('georef.value.site'), value: `${fmt(s.rotation, 4)}° · ${s.offset.map((v) => fmt(v, 3)).join(' · ')} m` } : null,
          d.trueNorth ? { label: 'TrueNorth', value: fmt(d.trueNorth.rotation, 4) + '°' } : null].filter(Boolean);
        const minor = d.findings.filter((f) => MINOR.has(f.code));
        const fold = h('details', { class: 'dm-more', 'data-georef-values': String(slot), open: unfolded.has(slot) ? true : null }, h('summary', { text: t('georef.values') }), el, minor.length ? h('ul', { class: 'dm-stack-xs' }, ...minor.map(line)) : null);
        fold.addEventListener('toggle', () => { if (/** @type {HTMLDetailsElement} */ (fold).open) unfolded.add(slot); else unfolded.delete(slot); });
        return fold;
      }
      /** How a linked model stands to the host, and the conversion of the one that has it offered to the one without. */
      function against(l, c) {
        const host = options.name();
        const out = [standing(c, host)];
        if (options.look && options.look()) return out;
        const offer = (slot, g, name, label, attr) => {
          if (g && !options.waiting(slot)) out.push(h('div', { class: 'dm-row-wrap' }, basic.button({ label, icon: 'map-pin', size: 'sm', [attr]: String(l.slot),
            title: t('georef.fix.give.tip', { link: name, crs: g.crs, eastings: fmt(g.eastings, 3), northings: fmt(g.northings, 3), height: fmt(g.height, 3), rotation: fmt(g.rotation) }), onClick: () => run([[slot, g]]) })));
        };
        offer(l.slot, c.give, l.name, t('georef.fix.give'), 'data-georef-give');
        offer(0, c.take, host, t('georef.fix.take'), 'data-georef-take');
        if (options.align) out.push(h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('placelink.open'), icon: 'move', size: 'sm', variant: 'ghost', title: t('placelink.open.tip', { name: l.name, host }), 'data-georef-align': String(l.slot), onClick: () => options.align(l.slot) })));
        return out;
      }
      function block(slot, d, name, rest) {
        return h('div', { class: 'dm-stack-xs', 'data-georef-file': String(slot) }, slot || got.links.length ? h('h4', { text: name }) : null,
          h('p', { class: 'dm-small', 'data-georef-state': d.placement ? 'map' : 'none', text: sentence(d) }),
          list(d, slot), ...rest, fixes(slot, d, name), values(slot, d));
      }
      /** A new building on the model's site, once the model has a place on the map that nothing waits to change. */
      const onSite = () => (options.building && got.host.placement && !options.waiting(0) ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('sitebuilding.title'), icon: 'building-2', size: 'sm', variant: 'ghost', title: t('sitebuilding.tip', { name: options.name() }), 'data-georef-building': '', onClick: options.building })) : null);
      /** The section's nodes with the number of deviations; null before the files are read, and for a model without an IFC file. */
      function content() {
        if (!got) return null;
        return { deviations: got.links.reduce((n, l, i) => n + deviations(l.diagnosis, got.compare.links[i]), deviations(got.host)),
          nodes: [block(0, got.host, options.name(), [onSite()])].concat(got.links.map((l, i) => block(l.slot, l.diagnosis, l.name, against(l, got.compare.links[i])))) };
      }
      return { read, content };
    }
    return { create, words: { sentence, list, standing, deviations, writesTrue, told } };
  });
})();
