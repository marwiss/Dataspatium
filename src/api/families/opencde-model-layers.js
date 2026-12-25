// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The geodata layers of one of a server's information models together (P-533): the collections of the model's member containers
 * (`extensions.geo.model_collections_url`, `…/collections?model={model_id}`) read page by page into the rows of one `layers` dataset.
 * Every address is made here from the source's own address and the capabilities' path; of a next page only its query is taken, so
 * the token never follows a link the answer gives.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/families/opencde-model-layers', ['api/families/opencde', 'api/families/opencde-geo', 'data/plan'], (opencde, cdeGeo, plan) => {
    const t = (k, p) => D.t(k, p);
    const encode = encodeURIComponent;
    const LIMIT = 1000;
    /** The most features read for a model; more than so is said, never left out in silence. */
    const MAX = 200000;

    /** Whether the server lists the collections of an information model. @param {any} caps */
    const offered = (caps) => { const g = cdeGeo.geoOf(caps); return !!g && typeof g.model_collections_url === 'string' && g.model_collections_url.startsWith('/') && !g.model_collections_url.startsWith('//'); };
    const base = (cde) => String(cde.baseUrl || '').trim().replace(/\/+$/, '');
    /** The query of the link to the next page, or '' when there is none. @param {any} doc @param {string} here */
    function nextQuery(doc, here) {
      const link = (Array.isArray(doc && doc.links) ? doc.links : []).find((l) => l && l.rel === 'next' && typeof l.href === 'string');
      if (!link) return '';
      try { return new URL(link.href, here).search; } catch (_e) { return ''; }
    }

    /**
     * Read the layers of an information model. @param {any} cde the OpenCDE source @param {any} caps its capabilities
     * @param {string} projectId @param {string} modelId
     * @param {{onRows: (rows: any[][]) => any, signal?: AbortSignal, max?: number}} options rows as plan-delivery's LAYER_COLUMNS
     * @returns {Promise<{filer: string[], lager: any[], tomma: string[], features: number, truncated: boolean}>}
     */
    async function read(cde, caps, projectId, modelId, options) {
      if (!offered(caps)) throw new Error(t('cdegeo.model.err.server'));
      const max = options.max || MAX;
      const at = base(cde) + cdeGeo.geoOf(caps).model_collections_url.split('{project_id}').join(encode(projectId)).split('{model_id}').join(encode(modelId));
      const doc = await opencde.api(cde, at, { signal: options.signal });
      const list = (doc && Array.isArray(doc.collections) ? doc.collections : []).filter((c) => c && typeof c.id === 'string' && c.id);
      const out = { filer: /** @type {string[]} */ ([]), lager: /** @type {any[]} */ ([]), tomma: /** @type {string[]} */ ([]), features: 0, truncated: false };
      /** The name of a layer's document in the dataset, one of its own also when two documents have the same title. */
      const names = new Map();
      for (const c of list) {
        // The collection's id is {document_id}.{layer}; its description names the document and the version.
        const dot = c.id.indexOf('.');
        const document = dot > 0 ? c.id.slice(0, dot) : c.id;
        const namn = dot > 0 ? c.id.slice(dot + 1) : c.id;
        if (!names.has(document)) {
          const title = String(c.description || document);
          names.set(document, Array.from(names.values()).includes(title) ? `${title} (${document.slice(0, 8)})` : title);
        }
        const fil = names.get(document);
        if (out.features >= max) { out.truncated = true; break; }
        const items = `${cdeGeo.geoUrl(cde, caps, projectId)}/collections/${encode(c.id)}/items`;
        const types = new Map(); const asked = new Set();
        let count = 0; let query = '?limit=' + LIMIT;
        while (query && !asked.has(query)) {
          asked.add(query);
          const page = await opencde.api(cde, items + query, { signal: options.signal, headers: { Accept: 'application/geo+json, application/json' } });
          const all = page && Array.isArray(page.features) ? page.features : [];
          const features = all.slice(0, max - out.features);
          const rows = features.map((f, i) => {
            const g = f && f.geometry && f.geometry.type ? f.geometry : null;
            if (g) types.set(g.type, (types.get(g.type) || 0) + 1);
            const id = f && f.id !== undefined && f.id !== null ? String(f.id) : String(count + i + 1);
            return [namn, fil, id, g ? g.type : '', g ? plan.geometryText(g, null) : null, JSON.stringify((f && f.properties) || {}), out.features + i];
          });
          if (rows.length) await options.onRows(rows);
          count += rows.length; out.features += rows.length;
          const following = nextQuery(page, items);
          if (features.length < all.length || (following && out.features >= max)) { out.truncated = true; break; }
          query = all.length ? following : '';
        }
        if (!count) { out.tomma.push(namn); continue; }
        if (!out.filer.includes(fil)) out.filer.push(fil);
        out.lager.push({ namn, titel: String(c.title || namn), fil, geometrityp: Array.from(types.entries()).sort((a, b) => b[1] - a[1]).map((x) => x[0])[0] || '', antal: count, crs: 'EPSG:4326' });
      }
      return out;
    }

    return { MAX, offered, read };
  });
})();
