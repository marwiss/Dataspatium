// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The repair of map coordinates written in IfcSite without a map conversion (P-567), a part of the section Georeferering
 * (ui/bearbeta/georef-section): the project's own axes are then the map's, so its origin is the map's (0, 0) unturned, and
 * normalize_georeference with that conversion takes the site's place and turn into it. Nothing moves; what the file never said is the
 * coordinate system, so the person chooses it among those the coordinates can be in (data/georef systemsAt), the country's first,
 * each with the municipality it would put the building in. Coordinates in the elements themselves (map_in_geometry, P-639) get the
 * same conversion, which gives the model its place, or are moved to
 * the origin with one that takes the move up (rebase_coordinates). A latitude and longitude in the site that agree with one choose it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/georef-site', ['ui/base', 'ui/basic', 'data/geo', 'data/country', 'data/boundaries'], (base, basic, geo, country, boundaries) => {
    const { h, t } = base;
    /** The boundary sets of municipalities (data/boundaries), by the lands they cover. */
    const SETS = ['kommuner', 'kommuner-dk', 'kommuner-no', 'kunnat-fi'];
    /** Whether a point lies in a ring (even-odd). @param {number} x @param {number} y @param {number[][]} ring */
    function inside(x, y, ring) {
      let hit = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
      return hit;
    }
    /** The municipality at a point, from the boundaries that ship with the app; '' when none covers it. @param {number} lon @param {number} lat */
    async function municipality(lon, lat) {
      for (const set of SETS) {
        for (const f of await boundaries.features(set)) {
          const g = f.geometry; const polys = !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
          if (polys.some((rings) => rings.length && inside(lon, lat, rings[0]) && !rings.slice(1).some((r) => inside(lon, lat, r)))) return String(f.name || '');
        }
      }
      return '';
    }
    /** The choices for a finding map_in_site: the country's systems first, else as systemsAt has them. @param {any} f */
    function choices(f) {
      const own = country.profile().crs.plan.map(String);
      const mine = f.systems.filter((x) => own.includes(x.value));
      return mine.concat(f.systems.filter((x) => !own.includes(x.value)));
    }

    /** @param {{changed: () => void, datasetId?: string}} options changed: draw the section again; datasetId: the model, whose choice waits for the next time it is shown */
    function create(options) {
      /** The system chosen in each file, and the municipalities read for its coordinates. @type {Map<number, {at: string, value: string, names: Record<string, string>, read: boolean, own?: boolean}>} */
      const files = new Map();
      /** The systems the person chose in the view before (ui/bearbeta/unsaved), by the coordinates they were chosen for. @type {Record<string, string>} */
      let left = {};
      if (options.datasetId) D.require('ui/bearbeta/unsaved').attach({ datasetId: options.datasetId, key: 'georef-site', el: null, write: (d) => { left = d; },
        read: () => { const own = Object.assign({}, left, Object.fromEntries(Array.from(files, ([slot, x]) => [slot + ' ' + x.at, x.own ? x.value : '']).filter((x) => x[1]))); return Object.keys(own).length ? own : null; } });
      function stateOf(slot, f) {
        const at = f.eastings + ' ' + f.northings;
        let s = files.get(slot);
        if (s && s.at === at) return s;
        const list = choices(f); const own = country.profile().crs.plan.map(String);
        // Chosen by itself only when nothing else is likely: the site's latitude and longitude say it, or one of the country's fits.
        const mine = list.filter((x) => own.includes(x.value));
        const sure = list.find((x) => x.near) || (mine.length === 1 ? mine[0] : list.length === 1 ? list[0] : null);
        const kept = list.find((x) => x.value === left[slot + ' ' + at]);
        s = { at, value: kept ? kept.value : sure ? sure.value : '', names: {}, read: false };
        files.set(slot, s);
        const mineNow = s;
        Promise.all(list.map(async (x) => { mineNow.names[x.value] = await municipality(x.lon, x.lat); })).then(() => { mineNow.read = true; options.changed(); }, (err) => D.log('georef-site', err));
        return s;
      }
      /**
       * The choice and its button. @param {number} slot @param {any} f the finding map_in_site @param {(args: any) => void} run the step's
       *   arguments, on the press @param {((crs: string) => void)|null} [move] the coordinates moved to the origin too, for those in the shapes
       */
      function view(slot, f, run, move = null) {
        const s = stateOf(slot, f); const inShapes = f.code === 'map_in_geometry';
        const list = choices(f).slice().sort((a, b) => (s.names[a.value] ? 0 : 1) - (s.names[b.value] ? 0 : 1));
        const items = (s.value ? [] : [{ value: '', label: t('georef.site.choose') }]).concat(list.map((x) => ({ value: x.value, label: geo.crsText('EPSG:' + x.value) + (s.names[x.value] ? ' · ' + s.names[x.value] : '') })));
        return h('div', { class: 'dm-stack-xs', 'data-georef-site': String(slot) },
          basic.select(t('georef.value.crs'), items, s.value, (v) => { s.value = v; s.own = true; options.changed(); }, { inline: '', title: t(inShapes ? 'georef.geometry.crs.tip' : 'georef.site.crs.tip'), 'data-georef-site-crs': '' }),
          h('div', { class: 'dm-row-wrap' },
            move ? basic.button({ label: t('georef.fix.rebase'), icon: 'move', size: 'sm', disabled: s.value ? null : '', title: t(s.value ? 'georef.fix.rebase.tip' : 'georef.site.choose.tip'), 'data-georef-rebase': f.code, onClick: () => { if (s.value) move('EPSG:' + s.value); } }) : null,
            basic.button({ label: t(inShapes ? 'georef.fix.geometry' : 'georef.fix.normalize'), icon: 'check', size: 'sm', disabled: s.value ? null : '', title: t(s.value ? (inShapes ? 'georef.geometry.fix.tip' : 'georef.site.fix.tip') : 'georef.site.choose.tip'), 'data-georef-site-fix': String(slot),
            onClick: () => { if (s.value) run({ crs: 'EPSG:' + s.value, eastings: 0, northings: 0, height: 0, rotation: 0 }); } })));
      }
      return { view };
    }
    return { create, municipality, choices };
  });
})();
