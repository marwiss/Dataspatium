// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A municipality's map of its plans (P-715): one row per plan with its outline, designation, name, date and category, as Umeå
 * publishes *Gällande detaljplaner*. Such a file is a layer of many plans and holds no provisions, so it is no plan dataset; but it
 * says that a detailed plan or area regulations hold a place, and which. The kind is read from the category's words:
 * *Områdesbestämmelse* and *Ändringsområdesbestämmelse* are area regulations (PBL 4 kap. 41–42 §§); *Detaljplan* and its changes,
 * and the older *Stadsplan* and *Byggnadsplan*, which apply as detailed plans, are detailed plans. Other words are left out.
 * The outlines are no property boundaries: data/plan-meter leaves these layers out where it reads those.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-maps', ['data/datasets', 'data/geo', 'viz/leaflet', 'data/plan-check', 'data/site-layers'], (datasets, geo, leaflet, planCheck, siteLayers) => {
    /** The columns that say a plan's category, its designation, name, date and status. */
    const COLUMNS = { kategori: /^(plan_?)?(kategori|typ)$|^plan_?form$/i, beteckning: /^(akt_?bet(eckning)?|beteckning|plan_?(nummer|nr|id|beteckning)|akt_?(nummer|nr|id))$/i,
      namn: /^((popul[aä]r|plan)?_?namn?|name)$/i, datum: /^(datum.*|.*laga_?kraft.*|beslutsdatum|antagen)$/i, status: /^(plan_?)?status$/i };
    /** Rows read at a time. */
    const BATCH = 200;
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** @type {Map<string, {v: any, rows: any[]|null}>} */
    const cache = new Map();

    /** 'omradesbestammelser', 'detaljplan' or '' for a category's words. @param {any} category */
    function slagOf(category) {
      const s = str(category);
      if (/omr[aå]desbest/i.test(s)) return 'omradesbestammelser';
      return /detaljplan|stadsplan|byggnadsplan/i.test(s) ? 'detaljplan' : '';
    }
    /** The columns of a layer that can be a map of plans, or null: it has a category and a designation or a name. @param {Array<{name: string}>} columns */
    function columnsOf(columns) {
      const out = {};
      for (const [key, re] of Object.entries(COLUMNS)) { const c = (columns || []).find((x) => re.test(x.name)); if (c) out[key] = c.name; }
      return out.kategori && (out.beteckning || out.namn) ? out : null;
    }

    /** A map's plans with their areas, or null when the layer is no map of plans; cached per version. @param {string} id */
    async function read(id) {
      const v = await datasets.version(id);
      const hit = cache.get(id);
      if (hit && hit.v === v) return hit.rows;
      const handle = await datasets.ensureOpen(id);
      const cols = columnsOf(handle.columns); const geometry = leaflet.geometryColumn(handle.columns);
      let rows = null;
      if (cols && geometry) {
        const keys = Object.keys(COLUMNS); const crs = geo.crsOfMeta(handle.meta) || undefined;
        for (let last = 0; ;) {
          const r = await handle.engine.exec(`select rowid, ${q(geometry)}, ${keys.map((k) => (cols[k] ? q(cols[k]) : 'null')).join(', ')} from data where rowid > ? order by rowid limit ${BATCH}`, [last]);
          const batch = r[0] ? r[0].values : [];
          if (!batch.length) break;
          for (const row of batch) {
            last = Number(row[0]);
            const facts = Object.fromEntries(keys.map((k, i) => [k, str(row[i + 2])]));
            const slag = slagOf(facts.kategori);
            if (!slag || !row[1]) continue;
            const g = geo.toWgs84(geo.parseGeometry(row[1]), crs);
            const area = g ? planCheck.areaOf({ geometri: g }) : null;
            if (area) (rows = rows || []).push(Object.assign(facts, { slag, datum: facts.datum.slice(0, 10), area }));
          }
          await breathe();
        }
      }
      cache.set(id, { v, rows });
      return rows;
    }
    /** Whether a layer is a map of plans. @param {string} id */
    async function isPlanMap(id) { return !!(await read(id)); }

    /**
     * The plans the workspace's maps of plans show at a place, newest first. @param {{e: number, n: number}} at SWEREF 99 TM
     * @param {any[]} list the workspace's datasets
     * @returns {Promise<Array<{map: string, name: string, slag: string, kategori: string, beteckning: string, namn: string, datum: string, status: string, got: string}>>}
     */
    async function plansAt(at, list) {
      const out = [];
      for (const c of await siteLayers.candidatesIn(list)) {
        let rows = null;
        try { rows = await read(c.id); } catch (err) { D.log('plan-maps', err); }
        const ds = (list || []).find((x) => x && x.id === c.id) || {};
        for (const x of rows || []) {
          if (!planCheck.inArea(x.area, at.e, at.n)) continue;
          out.push({ map: c.id, name: c.name, slag: x.slag, kategori: x.kategori, beteckning: x.beteckning, namn: x.namn, datum: x.datum, status: x.status, got: str((ds.source && ds.source.fetchedAt) || ds.createdAt).slice(0, 10) });
        }
      }
      return out.sort((a, b) => b.datum.localeCompare(a.datum));
    }
    return { slagOf, columnsOf, isPlanMap, plansAt };
  });
})();
