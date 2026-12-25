// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The map layers chosen for a model (data/site-layers), under the storey's plan and on the ground in 3D: the layers shown with their
 * source's accuracy, and the list that adds one of the workspace or of a CDE project's geodata (P-441). The layers are the same in
 * both views. A project's geodata that is not among the sources yet is offered for a model fetched from it, and becomes a source when
 * the person chooses it. A layer the server keeps in several versions can be shown in an older one, and a click on a layer's shape tells
 * what the layer says of it (picked). A server is asked only when the person chooses its layer or its project.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/map-layers', ['ui/base', 'ui/basic', 'ui/overlays', 'data/site-layers', 'data/plan-underlay', 'ui/consent-way'], (base, basic, overlays, siteLayers, planUnderlay, consentWay) => {
    const { h, t, i18n } = base;
    /** The refused choice of each set of chosen layers. @type {WeakMap<any, {err: any, asked: any}>} */
    const refusals = new WeakMap();
    /** A line on the ground follows it with a corner at least every this many metres, and lies this far over it. */
    const STEP = 5;
    const OVER = 0.05;
    /** Half the width, and the height, of the mark that shows a point in 3D (metres). */
    const MARK = 0.5;
    /** How near a line or a point a click takes it, in pixels. */
    const PICK = 6;

    /** The layers of the CDE projects' geodata the workspace has as sources (api/families/opencde-geo); nothing is asked of a server. */
    async function servedLayers() {
      const list = await D.require('api/connectors').list().catch(() => []);
      return list.filter((c) => c.family && c.family.cde).flatMap((c) => (c.endpoints || []).filter((e) => /^collection-/.test(String(e.id)))
        .map((e) => ({ value: `cde|${c.id}|${e.id}`, source: c.id, endpoint: e.id, project: `${c.family.cde.connectorId}|${c.family.cde.projectId}`, versions: ((e.geo && e.geo.versions) || []).map((v) => v.index), label: t('model.plan.layer.served', { name: e.name, project: String(c.family.cde.projectName || c.name) }) })));
    }
    /**
     * The project a model was fetched from, when its geodata is none of the workspace's sources: from what the workspace knows alone.
     * @param {any} cde the model's `source.cde` @param {Array<{project: string}>} served
     */
    async function projectOf(cde, served) {
      if (!cde || !cde.connectorId || !cde.projectId || served.some((x) => x.project === `${cde.connectorId}|${cde.projectId}`)) return null;
      const connector = await D.require('api/connectors').get(cde.connectorId).catch(() => null);
      return connector ? { connector, project_id: String(cde.projectId), name: String(cde.projectName || cde.projectId) } : null;
    }
    function accuracyText(a) {
      if (!a) return t('model.plan.layer.accuracy.none');
      if (a.min !== null) return t(a.min === a.max ? 'model.plan.layer.accuracy.one' : 'model.plan.layer.accuracy.range', { column: a.column, min: i18n.formatNumber(a.min), max: i18n.formatNumber(a.max) });
      return a.words.length ? t('model.plan.layer.accuracy.words', { column: a.column, values: a.words.join(', ') }) : t('model.plan.layer.accuracy.none');
    }

    /** The choice in the list that fetches the project's layers. */
    const PROJECT = 'cde-project';
    /**
     * The controls of the layers for one view of the model.
     * @param {{chosen: Map<string, any>, place: any, datasets: any[], alive: () => boolean, changed: () => void, ground?: boolean, cde?: any}} o chosen: the layers shown, by
     *   dataset, which the two views share; place: the model's placement on the map; changed: draw them and these controls anew; ground: the 3D view's words;
     *   cde: the model's `source.cde`, whose project's geodata is offered
     * @returns {Promise<{shown: () => HTMLElement[], add: () => HTMLElement|null}>} a line per layer shown, and the list (or why there is none)
     */
    async function create(o) {
      const candidates = await siteLayers.candidatesIn(o.datasets); let served = await servedLayers(); let project = await projectOf(o.cde, served);
      const words = o.ground ? { add: t('model.site.layer.add'), hint: t('model.site.layer.add.hint') } : { add: t('model.plan.layer.add'), hint: t('model.plan.layer.add.hint') };
      /** The choice whose internet access was refused, with its way on beside the list (P-1000): kept with the chosen layers, for the 3D view makes its controls anew each time it draws the site (P-1512). @param {any} asked {id} of a layer, or {layer, version} */
      const failed = (err, asked) => { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); if (consentWay.refused(err)) refusals.set(o.chosen, { err, asked }); else refusals.delete(o.chosen); };
      const again = (asked) => (asked.id ? choose({ value: asked.id, disabled: false }) : o.chosen.has(asked.layer) ? take(o.chosen.get(asked.layer), asked.version, { disabled: false }) : o.changed());
      async function choose(sel) {
        let id = sel.value;
        if (!id) return;
        const asked = id; refusals.delete(o.chosen);
        const none = (text) => { overlays.toast.show(text, { kind: 'warn' }); o.changed(); };
        try {
          if (id === PROJECT && project) {
            // The project's geodata becomes a source, and its layers join the list.
            sel.disabled = true;
            const mine = project;
            const r = await D.ensure(['cde', 'sources'], async () => {
              const caps = await D.require('api/families/opencde').capabilities(mine.connector);
              return D.require('api/families/opencde-geo').addSource(mine.connector, mine, caps);
            });
            served = await servedLayers(); project = await projectOf(o.cde, served);
            if (!o.alive()) return;
            if (r.discoveryError) { overlays.toast.show(r.discoveryError, { kind: 'error' }); o.changed(); return; }
            const n = served.filter((x) => x.source === r.connector.id).length;
            if (n) { overlays.toast.show(t('model.plan.layer.project.done', { n, name: mine.name }), { kind: 'ok' }); o.changed(); } else none(t('model.plan.layer.project.empty', { name: mine.name }));
            return;
          }
          const from = served.find((c) => c.value === id);
          if (from) {
            sel.disabled = true;
            const meta = await fetchLayer(from, null);
            if (!o.alive()) return;
            if (!meta) { none(t('model.plan.layer.served.empty', { name: from.label })); return; }
            id = meta.id;
            candidates.push({ id, name: meta.name });
          }
          const layer = await siteLayers.layerOf(id, o.place, { points: true });
          if (!o.alive()) return;
          if (!layer || !layer.items.length) { none(t('model.plan.layer.empty')); return; }
          o.chosen.set(id, layer);
        } catch (err) { failed(err, { id: asked }); }
        if (o.alive()) o.changed();
      }
      /** A layer of a CDE project read round the model, and kept as a dataset like any other layer. @param {any} from @param {number|null} version */
      function fetchLayer(from, version) {
        const box = siteLayers.boxAround(o.place.toTM(0, 0));
        return D.ensure(['sources'], () => D.require('api/families/opencde-geo').layerAround(from.source, from.endpoint, box, { version }));
      }
      const servedOf = (l) => { const src = l.source; return src && src.kind === 'api' ? served.find((c) => c.source === src.connectorId && c.endpoint === src.endpointId) : null; };
      /** Another version of a shown layer in its place. @param {any} l @param {string} value @param {any} sel */
      async function take(l, value, sel) {
        const from = servedOf(l); if (!from || value === String((l.source.params && l.source.params.version) || '')) return;
        sel.disabled = true; refusals.delete(o.chosen);
        try {
          const got = await fetchLayer(from, Number(value) || null);
          if (!o.alive()) return;
          const layer = got ? await siteLayers.layerOf(got.id, o.place, { points: true }) : null;
          if (!o.alive()) return;
          if (got) candidates.push({ id: got.id, name: got.name });
          // The other version takes the shown one's place; both stay in the workspace.
          if (layer && layer.items.length) { o.chosen.delete(l.id); o.chosen.set(got.id, layer); } else overlays.toast.show(t('model.plan.layer.served.empty', { name: from.label }), { kind: 'warn' });
        } catch (err) { failed(err, { layer: l.id, version: value }); }
        if (o.alive()) o.changed();
      }
      /** The choice of a shown layer's version, or null for a layer of no CDE project or of one version. @param {any} l */
      function versionOf(l) {
        const src = l.source; const from = servedOf(l);
        if (!from || from.versions.length < 2) return null;
        const now = String((src.params && src.params.version) || '');
        const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('model.plan.layer.version', { name: l.name }), inline: true, title: t('model.plan.layer.version.tip'), 'data-model-plan-layer-version': l.id }));
        sel.options = [{ value: '', label: t('cdegeo.version.latest', { n: from.versions[0] }) }].concat(from.versions.slice(1).map((n) => ({ value: String(n), label: t('cdegeo.version.n', { n }) })));
        sel.value = now;
        sel.addEventListener('change', () => { void take(l, sel.value, sel); });
        return sel;
      }
      function shown() {
        return Array.from(o.chosen.values()).flatMap((l) => {
          const off = t(o.ground ? 'model.site.layer.remove' : 'model.plan.layer.remove', { name: l.name });
          return [h('span', { class: 'dm-help dm-xs', 'data-model-plan-layer': l.id, 'data-model-plan-layer-kind': l.kind, text: t('model.plan.layer', { name: l.name, n: i18n.formatNumber(l.rows) }) + ' ' + accuracyText(l.accuracy) + (l.truncated ? ' ' + t('model.plan.layer.truncated', { n: i18n.formatNumber(l.items.length) }) : '') }),
            versionOf(l), basic.button({ label: off, icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: off, 'data-model-plan-layer-remove': l.id, onClick: () => { o.chosen.delete(l.id); o.changed(); } })].filter(Boolean);
        });
      }
      function add() {
        const free = candidates.filter((c) => !o.chosen.has(c.id));
        if (!free.length && !served.length && !project) return o.chosen.size ? null : h('span', { class: 'dm-help dm-xs', 'data-model-plan-layer-none': '', text: t('model.plan.layer.none') });
        const sel = /** @type {any} */ (h('dm-select', { 'aria-label': words.add, inline: true, title: words.hint, 'data-model-plan-layer-add': '' }));
        sel.options = [{ value: '', label: words.add }].concat(free.map((c) => ({ value: c.id, label: c.name })), served.map((c) => ({ value: c.value, label: c.label })), project ? [{ value: PROJECT, label: t('model.plan.layer.project', { name: project.name }) }] : []);
        sel.value = '';
        sel.addEventListener('change', () => { void choose(sel); });
        const no = refusals.get(o.chosen); const way = no ? consentWay.button(no.err, () => again(no.asked)) : null;
        return way ? h('span', { class: 'dm-row-wrap' }, sel, way) : sel;
      }
      return { shown, add };
    }

    /**
     * The layers' outlines, and a cross with an upright for each point, as lines on the ground for the 3D view's setSite, in the model's own metres.
     * @param {Iterable<any>} layers data/site-layers layerOf @param {number} level the height where the ground is not known
     * @param {((x: number, y: number) => number|null)|null} [groundAt] @returns {Array<{kind: string, points: number[][]}>}
     */
    function linesOf(layers, level, groundAt) {
      const reach = planUnderlay.REACH * 2;
      const at = (x, y) => { const g = groundAt ? groundAt(x, y) : null; return [x, y, (typeof g === 'number' && Number.isFinite(g) ? g : level) + OVER]; };
      const out = [];
      const all = Array.from(layers);
      for (const l of all) for (const item of l.items) {
        if (!item.at) continue;
        const [x, y] = item.at;
        if (Math.abs(x) > reach || Math.abs(y) > reach) continue;
        const foot = at(x, y); const z = foot[2];
        out.push({ kind: 'point', points: [[x - MARK, y, z], [x + MARK, y, z]] }, { kind: 'point', points: [[x, y - MARK, z], [x, y + MARK, z]] }, { kind: 'point', points: [foot, [x, y, z + MARK * 2]] });
      }
      for (const l of all) for (const item of l.items) for (const ring of item.rings) {
        let points = /** @type {number[][]} */ ([]);
        const end = () => { if (points.length > 1) out.push({ kind: item.kind, points }); points = []; };
        for (let i = 1; i < ring.length; i++) {
          const a = ring[i - 1]; const p = ring[i];
          // A side far from the model is left out: it would only stretch the view.
          if (Math.min(a[0], p[0]) > reach || Math.max(a[0], p[0]) < -reach || Math.min(a[1], p[1]) > reach || Math.max(a[1], p[1]) < -reach) { end(); continue; }
          if (!points.length) points.push(at(a[0], a[1]));
          const n = groundAt ? Math.max(1, Math.min(400, Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / STEP))) : 1;
          for (let k = 1; k <= n; k++) points.push(at(a[0] + (p[0] - a[0]) * k / n, a[1] + (p[1] - a[1]) * k / n));
        }
        end();
      }
      return out;
    }
    /** The distance from a point to a segment. */
    function toSegment(q, a, b) {
      const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l2 = dx * dx + dy * dy;
      const k = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
      return Math.hypot(a[0] + k * dx - q[0], a[1] + k * dy - q[1]);
    }
    /** Whether a point lies in an area, its holes taken out. */
    function holds(rings, q) {
      let hit = false;
      for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > q[1]) !== (r[j][1] > q[1]) && q[0] < ((r[j][0] - r[i][0]) * (q[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit;
      return hit;
    }
    const sizeOf = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(a / 2); };
    /**
     * The shape of the layers at a point of the model: the nearest point or line within reach, else the smallest area that holds it.
     * @param {Iterable<any>} layers data/site-layers layerOf @param {number[]} q @param {number} reach in metres
     * @returns {{layer: any, item: any}|null}
     */
    function itemAt(layers, q, reach) {
      let near = null; let d = reach; let area = null; let size = Infinity;
      for (const layer of layers) for (const item of layer.items) {
        if (item.at || !item.area) {
          let e = item.at ? Math.hypot(item.at[0] - q[0], item.at[1] - q[1]) : Infinity;
          if (!item.at) for (const r of item.rings) for (let i = 1; i < r.length; i++) e = Math.min(e, toSegment(q, r[i - 1], r[i]));
          if (e <= d) { d = e; near = { layer, item }; }
        } else if (item.rings[0] && holds(item.rings, q)) {
          const a = sizeOf(item.rings[0]);
          if (a < size) { size = a; area = { layer, item }; }
        }
      }
      return near || area;
    }
    /**
     * Where a view's ray meets the ground: its height at the point when it is read, else the level.
     * @param {{origin: number[], direction: number[]}} ray @param {number} level @param {((x: number, y: number) => number|null)|null} [groundAt] @returns {number[]|null}
     */
    function onGround(ray, level, groundAt) {
      const { origin: a, direction: d } = ray;
      if (!(d[2] < -1e-6)) return null;
      let z = level; let p = /** @type {number[]} */ ([]);
      for (let i = 0; i < 8; i++) {
        const k = (z - a[2]) / d[2];
        if (k < 0) return null;
        p = [a[0] + k * d[0], a[1] + k * d[1]];
        const g = groundAt ? groundAt(p[0], p[1]) : null; const next = typeof g === 'number' && Number.isFinite(g) ? g : level;
        if (Math.abs(next - z) < 0.01) break;
        z = next;
      }
      return p;
    }
    /**
     * The shape under a click in either view, a line or a point within PICK pixels. @param {Iterable<any>} layers
     * @param {(x: number, y: number) => {origin: number[], direction: number[]}} rayIfc the view's @param {number[]} at the click's pixel
     * @param {number} level @param {((x: number, y: number) => number|null)|null} [groundAt]
     */
    function picked(layers, rayIfc, at, level, groundAt) {
      const q = onGround(rayIfc(at[0], at[1]), level, groundAt);
      if (!q) return null;
      const side = onGround(rayIfc(at[0] + PICK, at[1]), level, groundAt);
      return itemAt(layers, q, side ? Math.hypot(side[0] - q[0], side[1] - q[1]) : 0);
    }
    return { create, linesOf, itemAt, onGround, picked };
  });
})();
