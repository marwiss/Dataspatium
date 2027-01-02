// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The check of a Swedish base map (grundkarta) before a detailed plan is drawn on it: does what was delivered hold for placing the
 * plan's provisions? What is asked for is Lantmäteriet's recommendation HMK Grundkarta 2025, sections 3.3 and 3.4, in the app's words:
 *
 * - the plane system is a local SWEREF 99 zone (SWEREF 99 TM is national, not local), the same in every layer, and heights are RH 2000;
 * - every object tells its position uncertainty (standard uncertainty): at most 0.15 m, and 0.05 m for the objects that matter for
 *   where a provision is placed. Both are where the talk between the customer and the surveyor starts, so both can be changed;
 * - in height the recommendation gives no figure to start from, so there is no limit until the person gives the one agreed on, and what
 *   the map tells of it is shown (most objects may well be two-dimensional and tell nothing);
 * - every object tells how it was surveyed and when. The important ones are surveyed or controlled by measuring; what was digitised or
 *   transformed from an older system is controlled;
 * - the themes that a base map normally has are there: heights, water, roads, railways, overhead lines, buildings and property borders.
 *
 * A base map is a dataset of map layers (GeoPackage) or a table with geometry, whose column `lager` gives the layers if it has one (a
 * drawing made into geodata). A finding counts its objects per layer, since a municipality's map has tens of thousands. A date that
 * many objects of a layer share is pointed out, as 1 January 1990 often stands for an unknown day; it is not refused (P-1309). Which attributes hold the facts is guessed by their names and chosen by the person; which layers or
 * objects are important only the person knows. Deliveries name the same fact differently from layer to layer (ge_lagesosakerhetplan,
 * ho_lagesosakerhetplan): a layer without the chosen attribute is read by its own that surely holds it. A DXF drawing is checked as it
 * is (P-1136): its unit, system and layers, and it is said that it cannot tell the rest. `check` is pure; `read` reads the dataset. Nothing is changed and nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/base-map-check', ['data/datasets', 'data/geo', 'data/kinds', 'viz/leaflet', 'data/dxf-place'], (datasets, geo, kinds, leaflet, { FACTORS }) => {
    const SOURCE = 'HMK Grundkarta 2025';
    /** Metres: where the talk about the uncertainty starts. */
    const LIMITS = { general: 0.15, important: 0.05 };
    const UNITS = { m: 1, cm: 0.01, mm: 0.001 };
    /** The heights a delivery may be said to have; 'none' is a map without heights. */
    const HEIGHTS = ['', 'RH 2000', 'RH 70', 'RH 00', 'local', 'none'];
    /** What each attribute is called in deliveries, the surest first. */
    const NAMES = {
      uncertainty: [/l[aä]gesos[aä]kerhet.*plan|plan.*l[aä]gesos[aä]kerhet/i, /^(?!.*h[oö]jd).*l[aä]gesos[aä]kerhet/i, /^(?!.*h[oö]jd).*(os[aä]kerhet|medelfel|l[aä]gesnoggrannhet|uncertainty|accuracy)/i],
      heightUncertainty: [/l[aä]gesos[aä]kerhet.*h[oö]jd|h[oö]jd.*l[aä]gesos[aä]kerhet/i, /h[oö]jd.*(os[aä]kerhet|medelfel|noggrannhet)|(os[aä]kerhet|medelfel|noggrannhet).*h[oö]jd|(uncertainty|accuracy).*height/i],
      method: [/^(?!.*h[oö]jd).*(l[aä]gesbest[aä]mnings|insamlings?|m[aä]t)metod/i, /metod|method|insamling$/i],
      date: [/aktualitet|inm[aä]tningsdatum|insamlingsdatum|insamlingdatum|kontrolldatum/i, /datum|date|tidpunkt/i],
    };
    /** The themes of a normal base map and the words that layers are named with. */
    const THEMES = {
      heights: /h[oö]jd|kurv|niv[aå]|contour|elevation/i, water: /vatten|vattn|sj[oö]|strand|[aå]kant|b[aä]ck|hydro|water/i, roads: /v[aä]g|gata|trafik|k[oö]rbana|road|street/i,
      railways: /j[aä]rnv|sp[aå]r|rail/i, lines: /ledning|kraftl|el_?n[aä]t|power/i, buildings: /byggnad|hus|building/i, property: /fastighet|gr[aä]ns|registerkart|r[aä]ttighet|servitut|parcel|property/i,
    };
    /** How a method reads: drawn off a map or moved from an older system, or measured where the object is. */
    const METHODS = [['moved', /digit|(?<!laser)skann|(?<!laser)scan|transform|registerkart|vektoriser/i], ['measured', /inm[aä]t|gnss|gps|rtk|total\s?station|geodet|takymet|avv[aä]g|f[aä]ltm[aä]t/i], ['remote', /foto|laser|flyg|dr[oö]nar|stereo|lidar/i]];
    const NAMED = 200;
    /** From how many objects, and what share of a layer's dated ones, a date shared is pointed out: any date, and one that is 1 January. */
    const SAME = { least: 10, any: 0.25, newYear: 0.05 };
    const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** A number as a delivery writes it (0,15 or 0.15), or null. */
    const number = (v) => { const n = str(v) === '' ? NaN : Number(str(v).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : null; };
    /** An object's attributes with those of the objects in it, joined by a point (the national data's nested metadata). */
    function flat(value, before = '', out = /** @type {Record<string, any>} */ ({}), depth = 0) {
      for (const [k, v] of Object.entries(value || {})) {
        if (v && typeof v === 'object' && !Array.isArray(v) && depth < 4) flat(v, before + k + '.', out, depth + 1);
        else if (v !== null && v !== undefined && typeof v !== 'object') out[before + k] = v;
      }
      return out;
    }
    /** The kind of a method's words: 'moved', 'measured', 'remote', 'other', or '' for none. @param {any} v */
    const methodOf = (v) => { const s = str(v); if (!s) return ''; const hit = METHODS.find(([, re]) => /** @type {RegExp} */ (re).test(s)); return hit ? String(hit[0]) : 'other'; };
    /** The local SWEREF 99 zone whose meridian is nearest a longitude. @param {number} lon @returns {number} its EPSG code */
    function zoneAt(lon) {
      const codes = Object.keys(geo.SWEREF_ZONES).map(Number).filter((c) => c !== 3006);
      return codes.reduce((best, c) => (Math.abs(geo.SWEREF_ZONES[c].lon0 - lon) < Math.abs(geo.SWEREF_ZONES[best].lon0 - lon) ? c : best), codes[0]);
    }

    /** Whether a dataset can be a base map: map layers, or a table with a geometry column. @param {any} meta @returns {Promise<boolean>} */
    async function fits(meta) {
      if (!meta) return false;
      if (kinds.isDxf(meta)) return true;
      if (kinds.of(meta) === kinds.PROFILES.layers) return true;
      return kinds.of(meta) === kinds.PROFILES.table && !!leaflet.geometryColumn(await datasets.columns(meta.id));
    }
    /**
     * The system of a table with geometry: the one its import names, else WGS 84 for a GeoJSON file whose coordinates are degrees, since
     * the format has no other (RFC 7946); '' when nothing tells it. @param {any} meta @param {any} shape its first geometry
     */
    function systemOf(meta, shape) {
      const told = geo.crsOfMeta(meta); if (told) return told;
      const o = (meta && meta.importOptions) || {}; const file = str(meta && meta.source && meta.source.fileName);
      if (!o.features && o.format !== 'geojson' && !/\.geojson(l|s|seq)?$/i.test(file)) return '';
      const p = shape ? geo.firstCoordinate(shape.coordinates) : null;
      return p && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90 ? 'EPSG:4326' : '';
    }
    /**
     * The base map as the check reads it.
     * @param {any} meta the dataset
     * @returns {Promise<{layers: Array<{key: string, title: string, crs: string, lon: number|null, count: number, names: string[]}>, objects: Array<{layer: string, id: string, label: string, facts: Record<string, any>}>, names: string[], layered: boolean, drawing?: boolean, unit?: string}>} a layer's `names` are the attributes its objects have
     */
    async function read(meta) {
      if (kinds.isDxf(meta)) return drawing(meta);
      const layered = kinds.of(meta) === kinds.PROFILES.layers; const columns = (await datasets.columns(meta.id)).map((c) => c.name);
      const handle = await datasets.ensureOpen(meta.id); const got = (await handle.engine.exec('select rowid as "__rowid", * from data'))[0]; const rows = got ? got.values : [];
      const at = Object.fromEntries(columns.map((c) => [c, got ? got.columns.indexOf(c) : -1])); const geometry = layered ? 'geometri' : String(leaflet.geometryColumn(await datasets.columns(meta.id)) || '');
      const said = new Map(((meta.layers && meta.layers.lager) || []).map((l) => [str(l.namn), l]));
      /** @type {Map<string, any>} */ const layers = new Map(); const names = new Set(); const objects = [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]; const key = at.lager >= 0 ? str(row[at.lager]) : '';
        let layer = layers.get(key);
        if (!layer) { const l = said.get(key); layer = { key, title: str(l && l.titel) || key || meta.name, crs: layered ? str(l && l.crs) : geo.crsOfMeta(meta), lon: null, count: 0, names: new Set() }; layers.set(key, layer); }
        layer.count++;
        if (layer.lon === null && row[at[geometry]]) {
          let g = geo.parseGeometry(row[at[geometry]]); if (!layered && !layer.crs) layer.crs = systemOf(meta, g); if (g && !layered) g = geo.toWgs84(g, layer.crs);
          const p = g ? geo.firstCoordinate(g.coordinates) : null; if (p && Number.isFinite(p[0]) && Math.abs(p[0]) <= 180) layer.lon = p[0];
        }
        /** @type {Record<string, any>} */ let facts;
        if (layered) { try { facts = flat(JSON.parse(row[at.egenskaper] || '{}')); } catch (_err) { facts = {}; } } else facts = Object.fromEntries(columns.filter((c) => c !== geometry && c !== 'lager').map((c) => [c, row[at[c]]]));
        for (const k of Object.keys(facts)) { names.add(k); layer.names.add(k); }
        const id = layered ? str(row[at.objektid]) : str(row[0]);
        objects.push({ layer: key, id, label: `${layer.title}: ${id}`, facts });
        if (i % 5000 === 4999) await turn();
      }
      return { layers: Array.from(layers.values(), (l) => Object.assign(l, { names: Array.from(l.names) })), objects, names: Array.from(names), layered };
    }
    /** A DXF drawing as the check reads it: the model's objects by their layers, not the sheets', with the unit and the system confirmed at its import, else the file's. @param {any} meta @returns {Promise<any>} */
    async function drawing(meta) {
      const place = meta.model.place || {}; const crs = str(place.crs || meta.model.crs); const unit = str(kinds.drawingUnit(meta.model)); const k = FACTORS[unit] || 1; const b = meta.model.bounds;
      let lon = /** @type {number|null} */ (null);
      if (crs && Array.isArray(b) && b.length === 4 && b.every(Number.isFinite)) {
        const p = [(b[0] + b[2]) / 2 * k, (b[1] + b[3]) / 2 * k]; const w = geo.toWgs84({ type: 'Point', coordinates: place.swapped ? [p[1], p[0]] : p }, crs); const x = w && w.coordinates[0];
        if (typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 180) lon = x;
      }
      const sheets = (await datasets.columns(meta.id)).some((c) => c.name === 'layout'); const { engine } = await datasets.ensureOpen(meta.id);
      const got = (await engine.exec(`select id, lager, typ, text from data${sheets ? " where coalesce(layout, '') = ''" : ''}`))[0]; const layers = new Map(); const objects = [];
      for (const [id, name, type, text] of got ? got.values : []) {
        const key = str(name); const layer = layers.get(key) || { key, title: key || meta.name, crs, lon, count: 0, names: [] }; layers.set(key, layer); layer.count++;
        objects.push({ layer: key, id: str(id), label: `${layer.title}: ${[str(type), str(text) || str(id)].join(' ')}`, facts: {} });
        if (objects.length % 5000 === 0) await turn();
      }
      return { layers: Array.from(layers.values()), objects, names: [], layered: false, drawing: true, unit };
    }

    /**
     * The unit of the uncertainties: as the attribute's name says, else metres when some of them are parts of one and none is 10 or more,
     * which is told; else it is not known and is asked for, as a wrong unit gives a wrong verdict (J146): 1.5 may be metres in an old
     * digitised map and millimetres in a survey.
     * @param {any} map @param {string} name @returns {{unit: string, unitBy: ''|'name'|'values'}} unit '' when it has to be asked for
     */
    function unitOf(map, name) {
      if (!name) return { unit: 'm', unitBy: '' };
      const said = /(?:^|[_\s(.])(mm|cm|m)\)?$/i.exec(name); if (said) return { unit: said[1].toLowerCase(), unitBy: 'name' };
      const { low, high } = rangeOf(map, name);
      if (low === null) return { unit: 'm', unitBy: '' };
      return Number(low) < 1 && Number(high) < 10 ? { unit: 'm', unitBy: 'values' } : { unit: '', unitBy: '' };
    }
    /** The least and the greatest of an attribute's values above nought. @param {any} map @param {string} name @returns {{low: number|null, high: number|null}} */
    function rangeOf(map, name) {
      let low = /** @type {number|null} */ (null); let high = /** @type {number|null} */ (null);
      for (const o of map.objects) { const v = number(o.facts[name]); if (v === null || v <= 0) continue; if (low === null || v < low) low = v; if (high === null || v > high) high = v; }
      return { low, high };
    }
    /** The first of the names that a pattern fits, the surest pattern first, or ''. @param {RegExp[]} patterns @param {string[]} names */
    const guess = (patterns, names) => { for (const re of patterns) { const hit = names.find((n) => re.test(n)); if (hit) return hit; } return ''; };
    /**
     * The settings a map starts with: the attributes guessed by their names, the unit by the values and the heights by the systems.
     * @param {Awaited<ReturnType<typeof read>>} map
     */
    function settings(map) {
      const pick = (what) => guess(NAMES[what], map.names);
      const uncertainty = pick('uncertainty'); const heights = Array.from(new Set(map.layers.map((l) => geo.compoundHeight(l.crs)).filter(Boolean)));
      return { uncertainty, ...unitOf(map, uncertainty || pick('heightUncertainty')), method: pick('method'), date: pick('date'),
        height: heights.length === 1 ? (HEIGHTS.includes(heights[0]) ? heights[0] : 'local') : '', important: /** @type {string[]} */ ([]), flag: '', general: LIMITS.general, special: LIMITS.important, heightUncertainty: pick('heightUncertainty'), highest: /** @type {number|null} */ (null) };
    }

    /**
     * The objects whose date many others of their layer have (SAME), and those dates with how many, the most first.
     * @param {any[]} objects @param {(o: any) => any} dateOf @returns {{objects: any[], dates: Array<{day: string, n: number}>}}
     */
    function sharedDates(objects, dateOf) {
      const dayOf = (v) => { const m = /^(\d{4})-?(\d{2})-?(\d{2})(?!\d)/.exec(str(v)); return m ? `${m[1]}-${m[2]}-${m[3]}` : ''; };
      /** @type {Map<string, Map<string, any[]>>} */ const layers = new Map();
      for (const o of objects) { const day = dayOf(dateOf(o)); if (!day) continue; const by = layers.get(o.layer) || new Map(); layers.set(o.layer, by); if (by.has(day)) by.get(day).push(o); else by.set(day, [o]); }
      const out = []; const days = new Map();
      for (const by of layers.values()) {
        let dated = 0; for (const list of by.values()) dated += list.length;
        for (const [day, list] of by) if (list.length >= SAME.least && list.length >= dated * (day.endsWith('-01-01') ? SAME.newYear : SAME.any)) { for (const o of list) out.push(o); days.set(day, (days.get(day) || 0) + list.length); }
      }
      return { objects: out, dates: Array.from(days, ([day, n]) => ({ day, n })).sort((a, b) => b.n - a.n) };
    }

    /**
     * The findings, a section per question. Pure.
     * @param {Awaited<ReturnType<typeof read>>} map @param {ReturnType<typeof settings>} s
     * @returns {Array<{id: string, findings: Array<{key: string, status: 'ok'|'info'|'warn'|'fail', params: Record<string, any>, objects: Array<{layer: string, id: string, label: string}>, count: number, layers: Array<{title: string, n: number, all: number}>}>}>} `layers`: how many of each layer's objects, the most first
     */
    function check(map, s) {
      /** @param {any[]} objects */
      const perLayer = (objects) => { const n = new Map(); for (const o of objects) n.set(o.layer, (n.get(o.layer) || 0) + 1); return map.layers.filter((l) => n.has(l.key)).map((l) => ({ title: l.title, n: Number(n.get(l.key)), all: l.count })).sort((a, b) => b.n - a.n); };
      const finding = (status, key, params = {}, objects = /** @type {any[]} */ ([])) => ({ key, status, params: Object.assign({ n: objects.length }, params), objects: objects.slice(0, NAMED).map(({ layer, id, label }) => ({ layer, id, label })), count: objects.length, layers: perLayer(objects) });
      const list = (layers) => layers.map((l) => l.title).slice(0, 8).join(', ') + (layers.length > 8 ? ' …' : '');
      /** An object's value of a chosen attribute; in a layer without it, of the layer's own that surely holds the same. */
      const valueOf = (what, patterns = NAMES[what].slice(0, 1)) => {
        const own = new Map(map.layers.map((l) => [l.key, !s[what] || l.names.includes(s[what]) ? s[what] : guess(patterns, l.names)]));
        return (o) => { const k = own.get(o.layer); return k ? o.facts[k] : null; };
      };
      // The plane system.
      const system = []; const by = new Map(); for (const l of map.layers) { const k = l.crs ? geo.crsText(l.crs) || l.crs : ''; by.set(k, (by.get(k) || []).concat(l)); }
      for (const [name, layers] of by) {
        const code = geo.crsCode(layers[0].crs); const local = !!code && code !== 3006 && !!geo.SWEREF_ZONES[code]; const lon = layers.map((l) => l.lon).find((x) => x !== null);
        const near = lon === undefined ? '' : geo.crsLabel('EPSG:' + zoneAt(lon));
        if (local) system.push(finding('ok', 'system.local', { name, layers: list(layers) }));
        else if (!name) system.push(finding('fail', 'system.none', { layers: list(layers) }));
        else system.push(finding(code === 3006 ? 'warn' : 'fail', (code === 3006 ? 'system.tm' : 'system.other') + (near ? '.near' : ''), { name, near, layers: list(layers) }));
      }
      if (map.drawing && map.unit !== 'm') system.push(finding('warn', map.unit ? 'system.unit' : 'system.unit.none', { unit: map.unit }));
      if (by.size > 1) system.push(finding('warn', 'system.several', { count: by.size }));
      // The heights: what the systems say goes before what the person says.
      const said = Array.from(new Set(map.layers.map((l) => geo.compoundHeight(l.crs)).filter(Boolean))); const wrong = said.filter((x) => x !== 'RH 2000');
      const height = wrong.length ? [finding('fail', 'height.other', { name: wrong.join(', ') })]
        : said.length || s.height === 'RH 2000' ? [finding('ok', said.length ? 'height.file' : 'height.said')]
          : s.height === '' ? [finding('warn', 'height.unknown')] : s.height === 'none' ? [finding('info', 'height.none')] : [finding('fail', s.height === 'local' ? 'height.local' : 'height.other', { name: s.height })];
      // Each object's facts.
      const important = (o) => s.important.includes(o.layer) || (!!s.flag && !/^(|0|false|nej|nein|no|n)$/i.test(str(o.facts[s.flag])));
      const main = map.objects.filter(important); const rest = map.objects.filter((o) => !important(o)); const k = UNITS[s.unit] || 1;
      const read = valueOf('uncertainty', NAMES.uncertainty); const of = (o) => { const n = number(read(o)); return n === null ? null : n * k; };
      // The uncertainty in height: what is told, and against the limit agreed on, when there is one.
      if (s.heightUncertainty) {
        const up = valueOf('heightUncertainty', NAMES.heightUncertainty); const told = map.objects.map((o) => ({ o, u: number(up(o)) })).filter((x) => x.u !== null).map((x) => ({ o: x.o, u: Number(x.u) * k })); const limit = s.highest;
        const worst = told.reduce((m, x) => Math.max(m, x.u), 0); const over = limit ? told.filter((x) => x.u > limit + 1e-9).map((x) => x.o) : [];
        if (told.length && !s.unit) height.push(finding('warn', 'height.uncertainty.unit'));
        else height.push(!told.length ? finding('info', 'height.uncertainty.none') : !limit ? finding('info', 'height.uncertainty.told', { told: told.length, all: map.objects.length, worst })
          : over.length ? finding('fail', 'height.uncertainty.over', { limit, worst }, over) : finding('ok', 'height.uncertainty.ok', { limit, all: told.length }));
      } else if (s.highest) height.push(finding('warn', map.drawing ? 'height.uncertainty.drawing' : 'height.uncertainty.nofield'));
      const uncertainty = [];
      if (map.drawing) uncertainty.push(finding('fail', 'uncertainty.drawing'));
      else if (!s.uncertainty) uncertainty.push(finding('fail', 'uncertainty.nofield'));
      else {
        // Without the unit nothing is held against a limit; one read from the values is told, so that it can be tried.
        if (!s.unit) uncertainty.push(finding('warn', 'uncertainty.unit', rangeOf(map, s.uncertainty)));
        else if (s.unitBy === 'values') uncertainty.push(finding('info', 'uncertainty.unit.read', Object.assign({ unit: s.unit }, rangeOf(map, s.uncertainty))));
        for (const [objects, limit, key] of /** @type {Array<[any[], number, string]>} */ ([[main, s.special, 'important'], [rest, s.general, 'general']])) {
          if (!objects.length) continue;
          const over = !s.unit ? [] : objects.filter((o) => { const u = of(o); return u !== null && u > limit + 1e-9; }); const none = objects.filter((o) => of(o) === null);
          if (over.length) uncertainty.push(finding('fail', `uncertainty.${key}.over`, { limit, worst: Math.max(...over.slice(0, 50000).map((o) => Number(of(o)))) }, over));
          if (none.length) uncertainty.push(finding(key === 'important' ? 'fail' : 'warn', `uncertainty.${key}.none`, {}, none));
          if (s.unit && !over.length && !none.length) uncertainty.push(finding('ok', `uncertainty.${key}.ok`, { limit, all: objects.length }));
        }
      }
      if (map.objects.length && !main.length && !map.drawing) uncertainty.push(finding('info', 'uncertainty.nobody', { limit: s.special }));
      // How and when each was surveyed.
      const survey = [];
      const method = valueOf('method'); const date = valueOf('date');
      if (map.drawing) survey.push(finding('warn', 'survey.drawing'));
      else if (!s.method) survey.push(finding('fail', 'survey.nomethod'));
      else {
        const how = new Map(map.objects.map((o) => [o, methodOf(method(o))])); const pick = (objects, kind) => objects.filter((o) => how.get(o) === kind);
        const none = pick(map.objects, ''); const moved = pick(map.objects, 'moved'); const far = main.filter((o) => ['remote', 'other'].includes(String(how.get(o)))); const other = pick(rest, 'other');
        if (none.length) survey.push(finding('warn', 'survey.method.none', {}, none));
        if (moved.length) survey.push(finding('warn', 'survey.moved', {}, moved));
        if (far.length) survey.push(finding('warn', 'survey.important', {}, far));
        if (other.length) survey.push(finding('info', 'survey.other', { methods: Array.from(new Set(other.map((o) => str(method(o))))).slice(0, 8).join(', ') }, other));
        if (!none.length && !moved.length && !far.length) survey.push(finding('ok', 'survey.method.ok', { all: map.objects.length }));
      }
      if (!map.drawing && !s.date) survey.push(finding('warn', 'survey.nodate'));
      else if (!map.drawing) { const none = map.objects.filter((o) => !str(date(o))); survey.push(none.length ? finding('warn', 'survey.date.none', {}, none) : finding('ok', 'survey.date.ok', { all: map.objects.length }));
        const same = sharedDates(map.objects, date); if (same.objects.length) survey.push(finding('info', 'survey.date.same', { dates: same.dates }, same.objects)); }
      // What the layers' names say is there; one layer alone says nothing.
      const content = [];
      if (map.layers.length < 2) content.push(finding('info', 'content.one'));
      else {
        for (const [theme, re] of Object.entries(THEMES)) if (!map.layers.some((l) => re.test(l.title) || re.test(l.key))) content.push(finding('info', 'content.lacks', { theme }));
        if (!content.length) content.push(finding('ok', 'content.ok'));
      }
      return [{ id: 'system', findings: system }, { id: 'height', findings: height }, { id: 'uncertainty', findings: uncertainty }, { id: 'survey', findings: survey }, { id: 'content', findings: content }];
    }
    return { SOURCE, LIMITS, UNITS, HEIGHTS, THEMES, fits, read, settings, unitOf, check, zoneAt, methodOf, flat };
  });
})();
