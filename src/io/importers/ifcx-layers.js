// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * IFCX files chosen together (P-253): a base and its layers are read as one model. As a shapefile's parts go with its .shp, the files
 * of a model become one File, the base, with every file in `dmLayers`, weakest first, which io/importers/model reads.
 *
 * Files with the same IfcProject node are one model; a file without a project (a layer of properties, a changed window) goes to the
 * model whose nodes it names most, and stands on its own when it names none. In a model the files with the project come first, then
 * a file after those it lists among its imports, else by name. The person may change the order in Inhämta. The files are read in a
 * worker of their own; IFClite's reader is not needed for it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** Runs in the worker. */
  function dataspatiumIfcxHeads() {
    'use strict';
    self.onmessage = function (ev) {
      var out = ev.data.files.map(function (bytes) {
        try {
          var json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes)));
          var projects = []; var paths = new Set(); var named = new Set();
          json.data.forEach(function (n) {
            if (!n || typeof n.path !== 'string') return;
            paths.add(n.path); named.add(n.path);
            var c = n.attributes && n.attributes['bsi::ifc::class'];
            if (c && c.code === 'IfcProject') projects.push(n.path);
            [n.children, n.inherits].forEach(function (o) { Object.keys(o || {}).forEach(function (k) { if (typeof o[k] === 'string') named.add(o[k]); }); });
          });
          return { id: String((json.header && json.header.id) || ''), imports: (Array.isArray(json.imports) ? json.imports : []).map(function (x) { return String((x && x.uri) || ''); }), projects: projects, paths: Array.from(paths), named: Array.from(named) };
        } catch (_e) { return null; }
      });
      self.postMessage(out);
    };
  }

  D.define('io/importers/ifcx-layers', [], () => {
    const isIfcx = (file) => /\.ifcx$/i.test(String((file && file.name) || ''));
    /** A file whose text is larger is not read to find its model: it stands on its own. */
    const MAX = 200 * 1024 * 1024;

    /** @param {File[]} files @returns {Promise<any[]>} per file its id, imports, projects and nodes; null for one that is no IFCX */
    async function heads(files) {
      const bytes = await Promise.all(files.map((f) => (f.size > MAX ? new ArrayBuffer(0) : f.arrayBuffer())));
      const worker = D.workers.create({ namespace: 'ifcx-layers', source: D.workers.functionSource(dataspatiumIfcxHeads), name: 'ifcx-layers' });
      try {
        return await new Promise((resolve, reject) => {
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'IFCX worker')));
          worker.onmessage = (ev) => resolve(ev.data);
          worker.postMessage({ files: bytes }, bytes);
        });
      } finally { worker.terminate(); }
    }
    /**
     * Which files are one model, each group's files weakest first, as indices.
     * @param {any[]} list heads()' answers @param {string[]} names @returns {number[][]}
     */
    function groups(list, names) {
      const byName = (a, b) => names[a].localeCompare(names[b], undefined, { numeric: true });
      const models = /** @type {Array<{projects: Set<string>, files: number[]}>} */ ([]);
      const alone = []; const loose = [];
      list.forEach((x, i) => {
        if (!x) { alone.push([i]); return; }
        if (!x.projects.length) { loose.push(i); return; }
        const hit = models.find((m) => x.projects.some((p) => m.projects.has(p)));
        if (hit) { hit.files.push(i); for (const p of x.projects) hit.projects.add(p); } else models.push({ projects: new Set(x.projects), files: [i] });
      });
      // A layer may name what another layer brings, so they are placed until none more finds a model.
      const paths = models.map((m) => new Set(m.files.flatMap((i) => list[i].paths)));
      let left = loose.sort(byName);
      for (let more = true; more && left.length;) {
        more = false;
        left = left.filter((i) => {
          const hits = paths.map((set) => list[i].named.reduce((n, p) => n + (set.has(p) ? 1 : 0), 0));
          const most = Math.max(0, ...hits);
          if (!most) return true;
          const m = hits.indexOf(most);
          models[m].files.push(i); for (const p of list[i].paths) paths[m].add(p);
          more = true;
          return false;
        });
      }
      for (const m of models) {
        const base = m.files.filter((i) => list[i].projects.length).sort((a, b) => list[b].paths.length - list[a].paths.length || byName(a, b));
        const order = base.concat(m.files.filter((i) => !list[i].projects.length));
        // A file goes after those it imports by their id.
        const done = []; const on = new Set();
        const put = (i) => {
          if (on.has(i)) return;
          on.add(i);
          for (const j of order) if (j !== i && list[j].id && list[i].imports.includes(list[j].id)) put(j);
          done.push(i);
        };
        order.forEach(put);
        m.files = done;
      }
      return models.map((m) => m.files).concat(alone, left.map((i) => [i]));
    }
    /** Files as one model, weakest first: the first of them with all in `dmLayers`. @param {File[]} files @returns {File} */
    function join(files) {
      const base = files[0];
      const out = new File([base], base.name, { type: base.type, lastModified: base.lastModified });
      const path = /** @type {any} */ (base).webkitRelativePath || /** @type {any} */ (base).dmPath;
      if (path) /** @type {any} */ (out).dmPath = path;
      /** @type {any} */ (out).dmLayers = files.slice();
      return out;
    }
    /** @param {any} file @returns {File[]} a joined file's files, weakest first; the file itself when it is alone */
    const layersOf = (file) => (file && Array.isArray(file.dmLayers) && file.dmLayers.length ? file.dmLayers : [file]);
    /** A choice of files with the IFCX files of each model joined; the others as they are. @param {File[]} files @returns {Promise<File[]>} */
    async function bundle(files) {
      const mine = files.filter((f) => isIfcx(f) && !(/** @type {any} */ (f).dmLayers));
      if (mine.length < 2) return files;
      const sets = groups(await heads(mine), mine.map((f) => f.name));
      return files.filter((f) => !mine.includes(f)).concat(sets.map((set) => (set.length > 1 ? join(set.map((i) => mine[i])) : mine[set[0]])));
    }
    /** The layers with one of them moved a step. @param {File} file @param {number} at @param {number} by @returns {File} */
    function moved(file, at, by) {
      const list = layersOf(file).slice(); const to = at + by;
      if (to < 0 || to >= list.length) return file;
      list.splice(to, 0, ...list.splice(at, 1));
      return join(list);
    }
    return { isIfcx, heads, groups, join, layersOf, bundle, moved };
  });
})();
