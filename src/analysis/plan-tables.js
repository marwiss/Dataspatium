// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The tables of a plan that the Plan tab in Analysera shows and the commands analysis.plan_* answer (P-2783): a summary, the provisions
 * area by area, the areas per use (per land and water use type for a comprehensive plan), every catalogue reference tried against
 * Boverket's Planbestämmelsekatalogen (embedded copy), and a search in the catalogue. The logic lives in data/plan and
 * data/plan-catalog. No DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/plan-tables', ['data/datasets', 'data/plan', 'data/plan-catalog', 'viz/data', 'ui/i18n'], (datasets, plan, catalog, vizData, i18n) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    const TOOLS = ['summary', 'provisions', 'areas', 'catalog', 'search'];
    const MAX_ROWS = 20000;
    const slagOf = (/** @type {any} */ ds) => (ds && ds.plan && ds.plan.slag === 'oversiktsplan' ? 'oversiktsplan' : 'detaljplan');
    // Boverket's catalogue applies to Swedish plans only; plans from other countries get the other tools.
    const inCatalog = (/** @type {any} */ ds) => !(ds && ds.plan && ds.plan.land && ds.plan.land !== 'SE');
    const toolsFor = (/** @type {any} */ ds) => (inCatalog(ds) ? TOOLS : TOOLS.filter((id) => id !== 'catalog' && id !== 'search'));
    const col = (name, type = 'text', label) => ({ name, type, label: label || t('plan.col.' + name) });
    const typeLabel = (typ) => (D.require('ui/i18n').has('plan.type.' + typ) ? t('plan.type.' + typ) : typ);
    const themeLabel = (key) => (D.require('ui/i18n').has('plan.theme.' + key) ? t('plan.theme.' + key) : key);

    function countBy(rows, fn) { const out = {}; for (const r of rows) { const k = fn(r) || '?'; out[k] = (out[k] || 0) + 1; } return out; }

    /** The tables of the plans read last: the rows of one version, and their check against the catalogue. */
    function create() {
      let cache = /** @type {any} */ ({ id: null, updatedAt: null, rows: [], check: null });
      async function rowsOf(ds) {
        if (cache.id === ds.id && cache.updatedAt === ds.updatedAt) return cache.rows;
        const cols = await datasets.columns(ds.id);
        const data = await vizData.fetchRows(ds.id, { fields: cols.map((c) => c.name), limit: MAX_ROWS });
        cache = { id: ds.id, updatedAt: ds.updatedAt, rows: data.rows, check: null };
        return cache.rows;
      }
      async function checkOf(ds) {
        const rows = await rowsOf(ds);
        if (!cache.check) cache.check = await plan.checkCatalog(rows);
        return cache.check;
      }
      /**
       * A tool's table. @param {any} ds the plan, or null for the search @param {string} tool one of TOOLS
       * @param {{query?: string, typ?: string, form?: string, current?: boolean, most?: number}} [o] what is searched for
       * @returns {Promise<any>} {columns, rows, note, name}, or null
       */
      async function compute(ds, tool, o = {}) {
        if (tool === 'search') {
          if (!(o.query || '').trim() && !o.typ && !o.form) return { columns: [col('beteckning'), col('formulering')], rows: [], note: t('plan.search.hint'), name: t('plan.tool.search') };
          const hits = await catalog.search(o.query || '', { typ: o.typ || undefined, form: o.form || undefined, current: o.current !== false, limit: o.most || 500 });
          const cat = await catalog.load();
          return {
            columns: [col('typ'), col('anvandningsform'), col('beteckning'), col('kod'), col('formulering'), col('kategori'), col('underkategori'), col('farg'), col('start'), col('slut'), col('uuid')],
            rows: hits.map((r) => [typeLabel(r.typ), r.form, r.beteckning, r.kod, r.formulering, r.kategori, r.underkategori, r.farg, r.start, r.slut, r.uuid]),
            note: t('plan.search.result', { n: i18n.formatNumber(hits.length), release: cat.release }), name: t('plan.search.dataset', { q: (o.query || '').trim() || t('plan.search.all') }),
          };
        }
        const rows = await rowsOf(ds);
        const op = slagOf(ds) === 'oversiktsplan';
        if (tool === 'summary') {
          const info = ds.plan || {};
          const counts = op ? countBy(rows, (r) => r.tema) : countBy(rows, (r) => r.objekttyp);
          const list = [
            [t('plan.field.slag'), D.require('data/kinds').planName(ds)], [t('common.name'), info.namn || ds.name], info.beteckning && [t('plan.field.beteckning'), info.beteckning],
            (info.kommun || info.kommunkod) && [t('plan.field.kommun'), [info.kommun, info.kommunkod].filter(Boolean).join(' ')], info.typ && [t('plan.field.typ'), info.typ], info.status && [t('plan.field.status'), info.status],
            info.datumPaborjat && [t('plan.field.paborjat'), info.datumPaborjat], info.datumAntagande && [t('plan.field.antagande'), info.datumAntagande], info.datumLagakraft && [t(inCatalog(ds) ? 'plan.field.lagakraft' : 'plan.field.force'), info.datumLagakraft],
            info.genomforandetid && [t('plan.field.genomforandetid'), info.genomforandetid], info.anvandbarhet && [t('plan.field.anvandbarhet'), info.anvandbarhet], info.syfte && [t('plan.field.syfte'), info.syfte],
            [t('plan.field.objects'), i18n.formatNumber(rows.length)],
          ].filter(Boolean);
          for (const [k, n] of Object.entries(counts)) list.push([op ? themeLabel(k) : typeLabel(k), i18n.formatNumber(n)]);
          if (!op) {
            if (inCatalog(ds)) {
              const check = await checkOf(ds);
              const c = check.counts;
              list.push([t('plan.catalog.release'), check.release], [t('plan.state.ok'), i18n.formatNumber(c.ok || 0)], [t('plan.state.ersatt'), i18n.formatNumber(c.ersatt || 0)], [t('plan.state.upphord'), i18n.formatNumber(c.upphord || 0)], [t('plan.state.okand'), i18n.formatNumber(c.okand || 0)], [t('plan.state.saknas'), i18n.formatNumber(c.saknas || 0)]);
            }
            const areaTotal = plan.areasByUse(rows, 'detaljplan', info.crs).total;
            if (areaTotal) list.push([t('plan.col.area_ha'), i18n.formatNumber(Math.round(areaTotal / 100) / 100)]);
          }
          return { columns: [col('falt'), col('varde')], rows: list.map(([k, v]) => [k, String(v)]), note: '', name: t('plan.summary.dataset', { name: ds.name }) };
        }
        if (tool === 'provisions') {
          if (op) {
            return { columns: [col('tema'), col('innehallstyp'), col('namn'), col('precisering'), col('kompletterande'), col('anvandningsstatus'), col('planhandelse'), col('planhandelse_datum'), col('geometrityp')],
              rows: rows.map((r) => [themeLabel(r.tema), r.innehallstyp, r.namn, r.precisering, r.kompletterande, r.anvandningsstatus, r.planhandelse, r.planhandelse_datum, r.geometrityp]), note: t('plan.provisions.note.op', { n: i18n.formatNumber(rows.length) }), name: t('plan.provisions.dataset', { name: ds.name }) };
          }
          // Another country's provisions have no place in Boverket's catalogue: its columns are left out.
          const own = inCatalog(ds); const check = own ? await checkOf(ds) : { items: [] };
          const stateOf = new Map(check.items.map((i) => [i.row, i]));
          const list = rows.filter((r) => r.objekttyp !== 'planomrade');
          return {
            columns: [col('objekttyp'), col('beteckning'), col('formulering'), col('kategori'), col('underkategori'), col('anvandningsform'), col('varde')].concat(own ? [col('kod'), col('katalogstatus'), col('katalogreferens')] : []),
            rows: list.map((r) => { const c = stateOf.get(r); return [typeLabel(r.objekttyp), r.beteckning, r.formulering, r.kategori, r.underkategori, r.anvandningsform, [r.vardetyp, r.varde, r.enhet].filter(Boolean).join(' ')].concat(own ? [r.kod || (c && c.entry ? c.entry.kod : ''), c ? t('plan.state.' + c.state) : '', r.katalogreferens] : []); }),
            note: t('plan.provisions.note', { n: i18n.formatNumber(list.length) }), name: t('plan.provisions.dataset', { name: ds.name }), markdown: true,
          };
        }
        if (tool === 'areas') {
          const areas = plan.areasByUse(rows, op ? 'oversiktsplan' : 'detaljplan', ((ds && ds.plan) || {}).crs);
          return {
            columns: [col(op ? 'innehallstyp' : 'beteckning'), col('formulering'), col('antal', 'integer'), col('area_m2', 'number'), col('area_ha', 'number'), col('andel_procent', 'number')],
            rows: areas.map((e) => [e.key, e.label, e.count, Math.round(e.area), Math.round(e.area / 100) / 100, Math.round(e.share * 1000) / 10]),
            note: t('plan.areas.note', { n: i18n.formatNumber(areas.length), total: i18n.formatNumber(Math.round(areas.total / 100) / 100) }), name: t('plan.areas.dataset', { name: ds.name }),
          };
        }
        if (tool === 'catalog') {
          if (op) return { columns: [col('falt'), col('varde')], rows: [], note: t('plan.catalog.notforop'), name: '' };
          const check = await checkOf(ds);
          return {
            columns: [col('katalogstatus'), col('beteckning'), col('formulering'), col('katalogreferens'), col('kod'), col('katalogformulering'), col('formulering_stammer'), col('ersatts_av'), col('giltig')],
            rows: check.items.map((i) => [t('plan.state.' + i.state), i.row.beteckning, i.row.formulering, i.row.katalogreferens, i.entry ? i.entry.kod : '', i.entry ? i.entry.formulering : '', i.entry ? (i.formulationMatches ? t('common.yes') : t('common.no')) : '', (i.replacements || []).map((x) => `${x.kod || x.beteckning} (${x.uuid})`).join('; '), i.entry ? `${i.entry.start || ''} – ${catalog.isCurrent(i.entry) ? t('plan.catalog.current') : i.entry.slut || ''}` : '']),
            note: t('plan.catalog.note', { release: check.release, ok: i18n.formatNumber(check.counts.ok || 0), other: i18n.formatNumber(check.items.length - (check.counts.ok || 0)) }), name: t('plan.catalog.dataset', { name: ds.name }),
          };
        }
        return null;
      }
      return { compute, rowsOf, checkOf };
    }
    return { TOOLS, create, toolsFor, slagOf, inCatalog };
  });
})();
