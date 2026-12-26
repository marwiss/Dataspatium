// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Files that a search result points at, such as the assets of a STAC search: a dataset fetched from a connector with
 * `files: {column, hosts}` lists the addresses in that column. A file is fetched with the connector's key only when its
 * host is one the connector names, so the key never goes anywhere else, and with the person's login there when that host refuses
 * the key's token and takes one (api/file-host, as for the orthophoto); the files the app reads (also inside a ZIP) are imported
 * as datasets: a GeoPackage as one per layer, the GeoTIFF files of one batch as one raster, and LAS and LAZ as a point cloud
 * each (LAZ is unpacked by a component fetched after consent). The others are saved on the computer.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/files', ['api/connectors', 'api/auth', 'api/http', 'api/file-host', 'data/datasets', 'io/import', 'platform/storage/zip', 'platform/files', 'platform/tier'], (connectors, auth, http, fileHost, datasets, importer, zip, platformFiles, tier) => {
    /** Files the app reads as datasets; a ZIP is opened and the same kinds are taken from inside it. */
    const READABLE = /\.(gpkg|geojson|tiff?|gtiff|las|laz|zip)$/i;
    const INSIDE = /\.(gpkg|geojson|tiff?|gtiff|las|laz)$/i;
    const RASTER = /\.(tiff?|gtiff)$/i;
    /** At most this many files are fetched at a time. */
    const MAX_FILES = 20;
    const nameOf = (url) => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || '') || 'fil'; } catch (_e) { return 'fil'; } };
    const hostOf = (url) => { try { return new URL(url).host; } catch (_e) { return ''; } };

    /**
     * The files a dataset points at, with its connector, or null when the dataset did not come from a connector with files or the
     * tier in effect hides that connector (platform/tier: Lantmäteriet's STAC is a geodata service).
     * @param {any} ds dataset metadata
     * @returns {Promise<{connector: any, files: Array<{url: string, name: string, importable: boolean, terms: any}>}|null>}
     */
    async function of(ds) {
      const source = ds && ds.source;
      if (!source || source.kind !== 'api' || !source.connectorId) return null;
      const connector = await connectors.get(source.connectorId);
      const spec = connector && connector.files;
      if (!spec || !spec.column || !tier.showsConnector(connector)) return null;
      const index = (await datasets.columns(ds.id)).findIndex((c) => c.name === spec.column);
      if (index < 0) return null;
      // The licence and the credit of the collection the files are of go along to what is read in.
      const terms = connectors.termsOf(connector, (connector.endpoints || []).find((e) => e.id === source.endpointId), source.params);
      const seen = new Set(); const files = [];
      for (const row of await datasets.query(ds.id, { limit: 10000 })) {
        const url = row[index];
        // Real files are on https; the app's own virtual addresses never leave the page (tests and bundled examples).
        if (typeof url !== 'string' || !/^(https|dataspatium-asset):\/\//i.test(url) || seen.has(url)) continue;
        seen.add(url);
        files.push({ url, name: nameOf(url), importable: READABLE.test(nameOf(url)), terms });
      }
      return { connector, files };
    }

    /** What the files of one batch share, so that the login is asked for once. */
    function readingOf(connector, options) { return { connector, signal: options.signal, login: options.login !== undefined ? options.login : fileHost.asker(connector), asking: null }; }
    /**
     * One file as a File. A host the source does not name comes from the rows, so the person is asked for it by itself. The connector's key goes along only to the hosts in `files.hosts`, and the login for them (`files.basic`)
     * never through the user's proxy or the bridge.
     * @param {any} connector @param {string} url @param {{signal?: AbortSignal, login?: (() => Promise<boolean>)|null, reading?: any}} [options]
     *   login: asks for the file host's login in place of the key panel; reading: shared by the files of one batch (readingOf)
     */
    async function fetchFile(connector, url, options = {}) {
      const hosts = (connector.files && connector.files.hosts) || [];
      let req = { url, method: 'GET', headers: { Accept: '*/*' } };
      if (hosts.includes(hostOf(url))) req = await auth.apply(connector, req, { signal: options.signal });
      const res = await fileHost.withLogin(options.reading || readingOf(connector, options), url, (login) => http.request(Object.assign({}, req, login ? { headers: { Accept: '*/*', Authorization: login }, direct: true } : {},
        { responseType: 'arraybuffer', retries: 1, rateKey: connector.id, signal: options.signal, timeoutMs: 600000, perHost: !hosts.includes(hostOf(url)) })));
      if (!res.ok) throw fileHost.refused(connector, url, res.status) || http.httpError(res, connector.name);
      return new File([res.buffer], nameOf(url), { type: (res.contentType || '').split(';')[0].trim() || 'application/octet-stream' });
    }

    /** The files to read from one fetched file: itself, or those the app reads inside a ZIP. @param {File} file @returns {Promise<File[]>} */
    async function unpack(file) {
      if (!/\.zip$/i.test(file.name)) return [file];
      const entries = await zip.readZip(file);
      return Object.entries(entries)
        .filter(([path, bytes]) => bytes && bytes.byteLength && INSIDE.test(path) && !/(^|\/)(__MACOSX|\.)/.test(path))
        .map(([path, bytes]) => new File([bytes], path.split('/').pop() || path));
    }

    /** What a dataset read from a file keeps of its terms: in its source, and in the description where it has none. */
    function withTerms(meta, terms, source) {
      const text = terms ? connectors.termsText(terms) : '';
      return Object.assign({ source: Object.assign({}, meta.source || {}, source, terms && terms.license ? { license: terms.license.name } : {}, terms && terms.attribution ? { attribution: terms.attribution } : {}) }, text && !meta.description ? { description: text } : {});
    }

    /** The GeoTIFF files of a batch as one raster with a row per file, as when they are dropped together; those it could not read are told. */
    async function importRasters(parts, connector, result) {
      if (!parts.length) return;
      try {
        const meta = await importer.runFiles(parts.map((p) => p.file), { format: 'raster' }, parts.length === 1 ? importer.baseName(parts[0].file.name) : undefined);
        const urls = Array.from(new Set(parts.map((p) => p.url)));
        const terms = parts[0].terms; const patch = withTerms(meta, terms, Object.assign({ url: urls[0], connectorName: connector.name }, urls.length > 1 ? { urls } : {}));
        if (terms && meta.raster) Object.assign(patch, { raster: Object.assign({}, meta.raster, { attribution: meta.raster.attribution || terms.attribution || null, license: meta.raster.license || terms.license }) });
        result.datasets.push(await datasets.updateMeta(meta.id, patch) || meta);
        for (const s of (meta.raster && meta.raster.skipped) || []) result.errors.push(`${s.name}: ${s.error}`);
      } catch (err) { result.errors.push(`${parts.map((p) => p.file.name).join(', ')}: ${(err && err.message) || err}`); }
    }

    /** A file as datasets: every layer of a GeoPackage, otherwise the file itself. Each remembers the address it came from. */
    async function importOne(file, url, connector, terms) {
      const out = [];
      const base = importer.baseName(file.name);
      if (/\.gpkg$/i.test(file.name)) {
        // The GeoPackage reader loads with the group 'plan' (src/boot.js).
        const info = await D.ensure(['plan'], () => D.require('io/importers/sqlite').preview(file, { previewRows: 1 }));
        for (const table of info.tables) out.push(await importer.run(file, { table }, null, info.tables.length > 1 ? `${base}: ${table}` : base));
      } else out.push(await importer.run(file, {}, null, base));
      for (const meta of out) await datasets.updateMeta(meta.id, withTerms(meta, terms, { url, connectorName: connector.name }));
      return out;
    }

    /**
     * Fetch the files and import those the app reads as datasets, or save the files on the computer (`save: true`).
     * @param {any} connector @param {Array<{url: string, name: string, terms?: any}>} list
     * @param {{save?: boolean, signal?: AbortSignal, login?: (() => Promise<boolean>)|null, onProgress?: (info: {i: number, n: number, name: string}) => void}} [options]
     * @returns {Promise<{datasets: any[], saved: number, errors: string[]}>}
     */
    async function fetchAll(connector, list, options = {}) {
      const chosen = list.slice(0, MAX_FILES);
      const result = { datasets: [], saved: 0, errors: [] };
      const reading = readingOf(connector, options);
      const rasters = []; const few = datasets.fewOpen();
      for (let i = 0; i < chosen.length; i++) {
        if (options.signal && options.signal.aborted) break;
        const item = chosen[i];
        if (options.onProgress) options.onProgress({ i: i + 1, n: chosen.length, name: item.name });
        try {
          const file = await fetchFile(connector, item.url, { signal: options.signal, reading });
          if (options.save) { platformFiles.download(file, file.name); result.saved++; continue; }
          for (const part of await unpack(file)) {
            if (RASTER.test(part.name)) rasters.push({ file: part, url: item.url, terms: item.terms });
            else result.datasets.push(...(await importOne(part, item.url, connector, item.terms)));
          }
        } catch (err) { result.errors.push(`${item.name}: ${(err && err.message) || err}`); }
        await few.trim();
      }
      few.stop();
      await importRasters(rasters, connector, result);
      return result;
    }

    return { of, fetchFile, unpack, fetchAll, MAX_FILES };
  });
})();
