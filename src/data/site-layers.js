// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Map layers of the workspace under a storey in plan (PLAN 25 step 8 P1 e, B-106 E12): property boundaries and existing buildings
 * that the person has fetched in Inhämta (Lantmäteriet's property division and buildings, a municipality's WFS, a file), carried
 * from their own system into the model's coordinates through its georeference (data/plan-underlay.fromTMOf), for the storey's plan
 * view to draw under the elements and snap to.
 * - A layer is a dataset with geometries (viz/leaflet.drawable). Its rows within REACH metres of the model's origin are read in
 *   batches; a polygon of a building layer is drawn as a building, every other polygon or line as a boundary.
 * - A building layer is told by its name or its columns (byggnad, building, bygning, rakennus), and in a file of several layers
 *   (the kind layers, a GeoPackage) by each row's layer; the person can see which way it went by the colour.
 * - The source's accuracy is read from a column that says it (lägesosäkerhet, noggrannhet, kvalitet, accuracy, uncertainty): numbers
 *   as their range in metres, words as the values found. A layer without one says that the source does not give it: the drawn
 *   boundary is the register's line, not a surveyed one (SOU 2025:80).
 * Nothing is fetched here: the person fetches the layers in Inhämta, or a CDE project's in the plan's own list, with that source's consent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/site-layers', ['data/datasets', 'data/geo', 'viz/leaflet', 'data/plan-underlay', 'ui/i18n'], (datasets, geo, leaflet, planUnderlay, i18n) => {
    /** At most this many shapes are carried from a layer, and rows are read this many at a time. */
    const MAX = 800;
    const BATCH = 2000;
    /** The most of a shape's values that are shown at a click. */
    const MOST_FACTS = 60;
    const BUILDING = /byggnad|building|bygning|bygg|rakennus|hús|\bhus\b/i;
    const ACCURACY = /l[äa]gesos[äa]kerhet|noggrannhet|n[øo]yaktighet|n[øo]jagtighed|tarkkuus|kvalitet|accuracy|uncertainty|precision/i;
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    const r1 = (v) => Math.round(v * 10) / 10; const mm = (v) => Math.round(v * 1000) / 1000;

    /**
     * The workspace's datasets that can be drawn as layers under a plan: tables and files of layers with places, not plans or models.
     * @param {any[]} list the workspace's datasets @returns {Promise<Array<{id: string, name: string}>>}
     */
    async function candidatesIn(list) {
      const out = [];
      for (const ds of list || []) {
        if (!ds || !ds.id) continue;
        const kind = ds.kind || 'table';
        if (kind !== 'table' && kind !== 'layers') continue;
        let ok = false;
        try { ok = await leaflet.drawable(ds.id); } catch (err) { D.log('site-layers', err); }
        if (ok) out.push({ id: ds.id, name: String(ds.name || ds.id) });
      }
      return out;
    }

    /** Whether a layer is one of buildings, by its name or its columns. @param {string} name @param {Array<{name: string}>} columns */
    const isBuildings = (name, columns) => BUILDING.test(name) || columns.some((c) => /^(byggnadstyp|byggnadsandamal|husnummer|building_?type|bygningstype)$/i.test(c.name));

    /**
     * The source's accuracy from the values of a column that says it, or null when no column does.
     * @param {string} column @param {any[]} values @returns {{column: string, min: number|null, max: number|null, words: string[]}}
     */
    function accuracyOf(column, values) {
      const nums = values.map((v) => (typeof v === 'number' ? v : Number(String(v).replace(',', '.')))).filter((v) => Number.isFinite(v));
      const words = Array.from(new Set(values.filter((v) => v !== null && v !== '' && !Number.isFinite(Number(String(v).replace(',', '.')))).map(String))).slice(0, 3);
      return { column, min: nums.length ? mm(Math.min(...nums)) : null, max: nums.length ? mm(Math.max(...nums)) : null, words };
    }

    /** The columns a shape's label is read from by default. */
    const LABELS = /^(fastighetsbeteckning|beteckning|name|namn|husnummer|objektidentitet)$/i;
    /**
     * The site conditions a layer tells of, by its name (P3, B-106 E12): strandskydd, lämningar (fornlämningar and cultural
     * remains), skyddad natur (nature reserves, Natura 2000, national parks, biotope protection), riksintressen, översvämning, skred (landslides; MCF's stability mapping, IB-20 d), and
     * mark (soil, bedrock, groundwater); null for a layer of none of them. @param {string} name
     */
    function themeOf(name) {
      const hit = THEMES.find(([, re]) => re.test(String(name || '')));
      return hit ? hit[0] : null;
    }
    const THEMES = [['strandskydd', /strandskydd/i], ['lamning', /fornl[äa]mning|kulturhistorisk|l[äa]mning|forns[öo]k|arkreg/i],
      ['natur', /naturreservat|natura\s*2000|nationalpark|naturv[åa]rds|biotopskydd|skyddad natur|naturminne|skyddade omr/i],
      ['riksintresse', /riksintresse/i], ['oversvamning', /[öo]versv[äa]mning|flood/i],
      ['skred', /skred|landslide|stabilitet/i], ['mark', /jordart|berggrund|grundvatten|\bsgu\b/i]];
    /** The corners of the box around a geometry's coordinates, or null: a large area may hold the model though no point of it is near. */
    function cornersOf(coordinates) {
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      const walk = (c) => {
        if (!Array.isArray(c)) return;
        if (typeof c[0] === 'number') { b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]); return; }
        for (const x of c) walk(x);
      };
      walk(coordinates);
      return b[0] <= b[2] && b[1] <= b[3] ? [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]] : null;
    }

    /**
     * A layer's shapes near a model, in the model's coordinates, as items for viz/ol-storey.setUnderlay.
     * @param {string} id the layer's dataset @param {{toTM: (x: number, y: number) => number[]}} place the model's placement
     * @param {{labels?: RegExp, points?: boolean}} [opts] the columns a shape's label is read from, the first one the layer has (a property's designation
     *   and a building's name by default); points: also the points (trees, wells, fixed points), as items of the kind point with `at`
     *   and no rings
     * @returns {Promise<{id: string, name: string, source: any, kind: 'parcel'|'building'|'mixed', items: Array<{kind: string, rings: number[][][], line?: boolean, area?: boolean, at?: number[], label: string, row: number}>, rows: number, truncated: boolean, accuracy: {column: string, min: number|null, max: number|null, words: string[]}|null}|null>}
     *   null when the model is not on the map or the dataset has no geometries
     */
    async function layerOf(id, place, opts = {}) {
      const fromTM = place ? planUnderlay.fromTMOf(place) : null;
      if (!fromTM) return null;
      const handle = await datasets.ensureOpen(id);
      const geometry = leaflet.geometryColumn(handle.columns);
      if (!geometry) return null;
      const name = String((handle.meta && handle.meta.name) || id);
      const kind = isBuildings(name, handle.columns) ? 'building' : 'parcel';
      const accCol = (handle.columns.find((c) => ACCURACY.test(c.name)) || {}).name || null;
      const crs = geo.crsOfMeta(handle.meta) || undefined;
      const o = place.toTM(0, 0); const reach = planUnderlay.REACH;
      const box = [o[0] - reach, o[1] - reach, o[0] + reach, o[1] + reach];
      /** A point of the layer in SWEREF 99 TM. */
      const toTM = (p, projected) => {
        if (!projected) return geo.wgs84ToSweref(p[0], p[1]);
        const ll = geo.toWgs84({ type: 'Point', coordinates: p }, crs);
        return ll ? geo.wgs84ToSweref(ll.coordinates[0], ll.coordinates[1]) : null;
      };
      /** Whether the box around a geometry comes near the model's, from its corners in SWEREF 99 TM. */
      const near = (corners) => {
        const c = (corners || []).filter(Boolean); if (!c.length) return false;
        const xs = c.map((p) => p[0]); const ys = c.map((p) => p[1]);
        return Math.max(...xs) >= box[0] - reach && Math.min(...xs) <= box[2] + reach && Math.max(...ys) >= box[1] - reach && Math.min(...ys) <= box[3] + reach;
      };
      const items = []; const accValues = []; let rows = 0; let truncated = false;
      const labelCol = (handle.columns.find((c) => (opts.labels || LABELS).test(c.name)) || {}).name || null;
      const lagerCol = handle.columns.some((c) => c.name === 'lager') ? 'lager' : null;
      const cols = [q(geometry), accCol ? q(accCol) : 'null', labelCol ? q(labelCol) : 'null', lagerCol ? q(lagerCol) : 'null'];
      const kindsSeen = new Set();
      for (let last = 0; ;) {
        const r = await handle.engine.exec(`select rowid, ${cols.join(', ')} from data where rowid > ? order by rowid limit ${BATCH}`, [last]);
        const batch = r[0] ? r[0].values : [];
        if (!batch.length) break;
        for (const row of batch) {
          last = Number(row[0]);
          let shape = null;
          try { shape = geo.parseGeometry(row[1]); } catch (_err) { shape = null; }
          if (!shape || !shape.coordinates) continue;
          const projected = geo.isProjected([shape]);
          // A cheap test on the shape's box first: most of a municipality's rows lie far away.
          const corners = cornersOf(shape.coordinates);
          if (!corners || !near(corners.map((p) => toTM(p, projected)))) continue;
          const toModel = (p) => { const tm = toTM(p, projected); return tm ? fromTM(tm[0], tm[1]) : null; };
          const ringsOf = (rings) => rings.map((ring) => ring.map(toModel).filter(Boolean));
          const parts = shape.type === 'Polygon' ? [{ rings: ringsOf(shape.coordinates), line: false, area: true }]
            : shape.type === 'MultiPolygon' ? shape.coordinates.map((p) => ({ rings: ringsOf(p), line: false, area: true }))
              : shape.type === 'LineString' ? [{ rings: ringsOf([shape.coordinates]), line: true }]
                : shape.type === 'MultiLineString' ? [{ rings: ringsOf(shape.coordinates), line: true }]
                  : opts.points && /^(Multi)?Point$/.test(shape.type) ? ringsOf([shape.type === 'Point' ? [shape.coordinates] : shape.coordinates])[0].map((at) => ({ rings: [], line: false, at })) : [];
          if (!parts.length) continue;
          rows++;
          if (accCol) accValues.push(row[2]);
          for (const part of parts) {
            if (items.length >= MAX) { truncated = true; break; }
            const text = labelCol ? String(row[3] === null || row[3] === undefined ? '' : row[3]) : '';
            if (part.at) { items.push({ kind: 'point', rings: [], at: part.at, label: text, row: last }); continue; }
            const k = lagerCol && row[4] !== null && row[4] !== undefined ? (BUILDING.test(String(row[4])) ? 'building' : 'parcel') : kind;
            kindsSeen.add(k);
            items.push({ kind: k, rings: part.rings, line: part.line || k !== 'building', area: !!part.area, label: text, row: last });
          }
          if (truncated) break;
        }
        if (truncated) break;
        await breathe();
      }
      return { id, name, source: (handle.meta && handle.meta.source) || null, kind: kindsSeen.size === 1 ? Array.from(kindsSeen)[0] : kindsSeen.size ? 'mixed' : kind, items, rows, truncated, accuracy: accCol ? accuracyOf(accCol, accValues) : null };
    }

    /**
     * What a layer says of one of its shapes: the row's values without the geometry and the empty ones, at most MOST_FACTS of them.
     * @param {string} id the layer's dataset @param {number} row an item's `row` @returns {Promise<Array<{label: string, value: string}>>}
     */
    async function factsOf(id, row) {
      // Decimals with the language's sign; a whole number may be a designation and is left as it is.
      const said = (v) => (v === null || v === undefined ? '' : typeof v === 'number' && !Number.isInteger(v) ? i18n.formatNumber(v, { maximumFractionDigits: 9 }) : String(v));
      const handle = await datasets.ensureOpen(id);
      const geometry = leaflet.geometryColumn(handle.columns);
      const cols = handle.columns.filter((c) => c.name !== geometry && !/^(geometry_type|geometri_typ)$/.test(c.name));
      if (!cols.length) return [];
      const r = await handle.engine.exec(`select ${cols.map((c) => q(c.name)).join(', ')} from data where rowid = ?`, [row]);
      const values = (r[0] && r[0].values[0]) || [];
      return cols.map((c, i) => ({ label: String(c.label || c.name), value: said(values[i]).slice(0, 500) })).filter((x) => x.value !== '').slice(0, MOST_FACTS);
    }

    /** The box of a layer's reach round a point in SWEREF 99 TM, in degrees (west, south, east, north), for a server's bbox. @param {number[]} o */
    function boxAround(o) {
      const r = planUnderlay.REACH;
      const c = [[-r, -r], [r, -r], [r, r], [-r, r]].map((d) => geo.swerefToWgs84(o[0] + d[0], o[1] + d[1]));
      return [Math.min(...c.map((p) => p[0])), Math.min(...c.map((p) => p[1])), Math.max(...c.map((p) => p[0])), Math.max(...c.map((p) => p[1]))];
    }

    return { MAX, THEMES, boxAround, candidatesIn, layerOf, factsOf, accuracyOf, isBuildings, themeOf };
  });
})();
