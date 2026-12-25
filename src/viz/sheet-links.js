// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The models linked to a model (data/model-links) on its drawings (P-952; viz/model-sheets, `linked` of data/model-drawings): each file
 * as the model's own parts are drawn (`full`), thin in one grey (`grey`), or not at all, placed where the 3D view has it. The drawing's
 * rule, status and phases choose among a file's own elements too, its doors have their swing on a plan, and the model's measures stand clear
 * of what the files draw (P-1035). The files'
 * meshes are one with the model's (viz/model-draw federate), so that the cut, the hidden lines and the DXF take them alike. The measures,
 * the levels, the rooms and the keynotes stay the model's own, a file drawn in full has the labels chosen for its classes too (P-1464), and nothing of a linked file is written to the model's IFC.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-links', ['data/model-links', 'data/model-plans', 'data/model-drawings', 'data/datasets', 'viz/model-draw', 'viz/theme', 'ui/i18n'], (links, modelPlans, drawings, datasets, draw, theme, i18n) => {
    const t = (k, p) => i18n.t(k, p);
    /** How far from the model a linked file's parts are drawn, and may widen the sheet (metres). */
    const FAR = 50;
    /** What lies around a building and never widens its sheet. */
    const GROUND = /^Ifc(Site|GeographicElement|CivilElement)$/i;
    const SLOT = draw.FEDERATION_SLOT;

    /**
     * The files that any of the drawings shows, their meshes merged with the model's; kept while the files, their versions and their places are the same.
     * @param {any} c viz/model-sheets contextOf's @param {string[]} wanted the datasets' ids
     */
    async function read(c, wanted) {
      const placed = (await links.placedFiles(c.id)).slice(1).filter((f) => wanted.includes(f.id)); const given = await links.places(c.id); const files = [];
      for (const f of placed) files.push(Object.assign(f, { at: await datasets.version(f.id) }));
      const key = JSON.stringify(files.map((f) => [f.id, f.at, f.slot, f.placed.matrix, given[f.id]]));
      if (c.links && c.links.key === key) return c.links;
      const parts = []; const got = []; const missing = []; const elements = new Map(c.elements);
      for (const f of files) {
        try {
          const meta = await datasets.get(f.id); const m = await links.meshesOf(f.id);
          // A point cloud has no lines to draw.
          if (!m || !m.batches.some((b) => !b.points)) { missing.push(f); continue; }
          let geo = f.placed.matrix || (links.isMesh(meta) ? links.meshShift(meta, c.m.meshes, m) : null); if (given[f.id] && links.isMesh(meta)) geo = links.movedMatrix(geo, given[f.id]);
          for (const [id, el] of await drawings.elementsOf(f.id)) elements.set(f.slot * SLOT + id, el);
          parts.push({ slot: f.slot, meshes: m, geo }); got.push({ slot: f.slot, id: f.id, name: f.name, geo });
        } catch (err) { D.log('sheet-links', err); missing.push(f); }
      }
      const meshes = parts.length ? await draw.federate(c.m.meshes, parts) : null; const near = [];
      if (meshes) {
        const { min, max } = c.box;
        for (const id of meshes.byElement.keys()) if (id >= SLOT) { const b = modelPlans.extentOf(meshes, [id]); if ([0, 1].every((k) => b.min[k] <= max[k] + FAR && b.max[k] >= min[k] - FAR)) near.push({ id, z: [b.min[2], b.max[2]] }); }
      }
      c.links = { key, files: got, missing, near, context: Object.assign({}, c, { m: Object.assign({}, c.m, { meshes: meshes || c.m.meshes }), elements, seen: new Map() }) };
      return c.links;
    }
    /** A point of a file in its own coordinates as the model has it: the file's place in the 3D view, whose y is up. @param {number[]|null} geo @param {number[]} p */
    function placed(geo, p) {
      if (!geo) return p; const w = [p[0], p[2], -p[1]]; const u = [0, 1, 2].map((k) => geo[k] * w[0] + geo[4 + k] * w[1] + geo[8 + k] * w[2] + geo[12 + k]);
      return [u[0], -u[2], u[1]];
    }
    /** The file's own plan (data/ifc-step), read once; a file that is no IFC has none. @param {any} f read's file */
    async function stepsOf(f) {
      if (!f.steps) { try { const file = await D.require('data/model').original(f.id); f.steps = file ? (await D.require('data/ifc-step').plan(file.bytes)).storeys || [] : []; } catch (err) { D.log('sheet-links', 'plan', err); f.steps = []; } }
      return f.steps;
    }
    /**
     * What a drawing shows of the linked files; null when it shows none. `context` is the model with the files for what is cut and seen,
     * ids(from, to) their elements between two heights, asked (and asks, the same as a set) what in them is no part of a building, full the files drawn as the model itself with where their elements' ids begin, own(list) a list without them and view(lists) what the sheet needs to know.
     * @param {any} c contextOf's @param {any} d the drawing @param {any[]} list all the drawings, whose files are read together @param {(file: {id: string, elements: {get: (id: number) => any}, phases: any[], asks: Set<number>, all: number[]}) => Promise<(id: number) => boolean>} takes which of a file's own elements the drawing's rule, status and phases take
     */
    async function of(c, d, list, takes) {
      if (!d.linked) return null;
      const all = await read(c, [...new Set(list.concat([d]).flatMap((x) => Object.keys(x.linked || {})))]); const files = all.files.filter((f) => d.linked[f.id]);
      const how = new Map(files.map((f) => [f.slot, d.linked[f.id]])); const grey = (id) => id >= SLOT && how.get(Math.floor(id / SLOT)) === 'grey';
      const look = { cls: 'LINKED', cut: 0.18, seen: 0.13, mark: '', color: theme.tokens().drawing.linked, dash: [], material: '', hatch: null };
      const own = (rows) => rows.filter((x) => (typeof x === 'number' ? x : x.id) < SLOT);
      const take = new Map(); const asked = /** @type {number[]} */ ([]); const asks = new Set();
      for (const f of files) {
        const elements = { get: (id) => all.context.elements.get(f.slot * SLOT + id) }; if (!f.phases) f.phases = await drawings.phasesOf(f.id).catch(() => []);
        // A file without classes to choose by, as a mesh, is drawn whole. What is asked for or kept free in it is dashed, as the model's own is (P-2531).
        try {
          const rule = /** @type {any} */ (await takes({ id: f.id, elements, phases: f.phases, asks: await drawings.asksOf(f.id), all: all.near.filter((x) => Math.floor(x.id / SLOT) === f.slot).map((x) => x.id % SLOT) }));
          take.set(f.slot, rule); for (const id of rule.asked || []) { asked.push(f.slot * SLOT + id); asks.add(f.slot * SLOT + id); }
        } catch (err) { D.log('sheet-links', 'rule', err); }
      }
      const near = all.near.filter((x) => { const slot = Math.floor(x.id / SLOT); return how.has(slot) && (!take.has(slot) || take.get(slot)(x.id % SLOT)); });
      return {
        context: all.context, grey, look, own, asked, asks, full: files.filter((f) => how.get(f.slot) === 'full').map((f) => ({ id: f.id, slot: f.slot * SLOT })), ids: (from = -Infinity, to = Infinity) => near.filter((x) => x.z[1] >= from && x.z[0] <= to).map((x) => x.id),
        /** The files' doors cut at a height with their leaves and swings, in the model's coordinates. @param {number} z @param {(step: any) => any[]} fillsOf @returns {Promise<Array<{id: number, lines: number[][][], unsure: boolean}>>} */
        doors: async (z, fillsOf) => {
          const out = []; const shown = new Set(near.map((x) => x.id));
          for (const f of files) {
            const at = (step) => placed(f.geo, (step.frame || { origin: [0, 0, 0] }).origin)[2]; const under = (await stepsOf(f)).filter((s) => at(s) <= z + 0.01 && z - at(s) < 4).sort((a, b) => at(b) - at(a)); if (!under.length) continue;
            for (const step of under.filter((s) => at(under[0]) - at(s) < 0.01)) for (const x of fillsOf(step)) { const id = f.slot * SLOT + x.id; if (x.lines.length && shown.has(id)) out.push({ id, unsure: x.unsure, lines: x.lines.map((l) => l.map((p) => placed(f.geo, [p[0], p[1], 0]).slice(0, 2))) }); }
          }
          return out;
        },
        /** @param {any[][]} lists what is cut (segments) and what is seen (edges) */
        view: (lists) => {
          const box = [Infinity, Infinity, -Infinity, -Infinity]; let n = 0; const boxes = [];
          for (const e of lists.flat()) {
            if (e.id < SLOT) continue; n++;
            if (asks.has(e.id) || GROUND.test((all.context.elements.get(e.id) || {}).cls || '')) continue;
            const s = e.segments || e.edges; if (!s.length) continue; const b = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i + 1 < s.length; i += 2) { if (s[i] < b[0]) b[0] = s[i]; if (s[i] > b[2]) b[2] = s[i]; if (s[i + 1] < b[1]) b[1] = s[i + 1]; if (s[i + 1] > b[3]) b[3] = s[i + 1]; }
            boxes.push(b); if (!grey(e.id)) for (const k of [0, 1]) { box[k] = Math.min(box[k], b[k]); box[k + 2] = Math.max(box[k + 2], b[k + 2]); }
          }
          return { n, box: Number.isFinite(box[0]) ? box : null, boxes, grey, files: files.map((f) => ({ name: f.name, how: d.linked[f.id] })), missing: all.missing.filter((f) => d.linked[f.id]).map((f) => f.name) };
        },
      };
    }
    /** How far the files drawn in full reach outside a drawing, [left, lower, right, upper] in metres; null when they do not, or a part of the drawing is shown. @param {any} V of's view @param {number[]} ext @param {number[]|null} box */
    function spillOf(V, ext, box) {
      if (!V || !V.box || box) return null;
      const out = [ext[0] - V.box[0], ext[1] - V.box[1], V.box[2] - ext[2], V.box[3] - ext[3]].map((v) => Math.min(FAR, Math.max(0, v)));
      return out.some((v) => v > 0.001) ? out : null;
    }
    /** How far past its own place a measure is moved to stand clear of a neighbour (mm); past that it stays. */
    const MOVED = 60;
    /**
     * How far outside a side a line of measures stands clear of what the linked files draw: at `off`, else past them (mm).
     * @param {any} V of's view @param {number[]} ext @param {string} side '-y', '-x', '+y' or '+x' @param {number} off @param {number} tall what the line takes with its words @param {number} scale
     */
    function offsetOf(V, ext, side, off, tall, scale) {
      if (!V || !V.boxes || !V.boxes.length) return off;
      const f = 1000 / scale; const k = side[1] === 'x' ? 0 : 1; const plus = side[0] === '+'; const lo = ext[1 - k]; const hi = ext[3 - k];
      // Each box along the side as how far out it begins and ends.
      const over = V.boxes.filter((b) => b[1 - k] < hi && b[3 - k] > lo).map((b) => (plus ? [(b[k] - ext[k + 2]) * f, (b[k + 2] - ext[k + 2]) * f] : [(ext[k] - b[k + 2]) * f, (ext[k] - b[k]) * f]));
      let at = off; for (let i = 0; i < 40; i++) { const hit = over.filter((b) => b[0] < at + tall && b[1] > at - 1.5); if (!hit.length) return at; at = Math.max(...hit.map((b) => b[1])) + 3; if (at > off + MOVED) return off; }
      return off;
    }
    /** The millimetres a sheet needs outside the drawing with that at a scale. @param {number[]} need @param {number[]|null} spill @param {number} scale */
    const wider = (need, spill, scale) => (spill ? need.map((v, i) => (spill[i] > 0.001 ? Math.max(v, (spill[i] * 1000) / scale + 3) : v)) : need);
    /** Where the drawing is cut when linked files are on it, which may go on past it (the sheet's frame cuts them too); null without them. @param {any} V @param {number[]} ext */
    const windowOf = (V, ext) => (V && V.n ? [ext[0] - FAR, ext[1] - FAR, ext[2] + FAR, ext[3] + FAR] : null);
    /** The column's list of the files. @param {any} V @returns {any[]} */
    const sectionsOf = (V) => (V && (V.files.length || V.missing.length) ? [{ heading: t('drawing.linked'), lines: V.files.map((f) => t('drawing.linked.line.' + f.how, { name: f.name })).concat(V.missing.map((name) => t('drawing.linked.line.missing', { name }))) }] : []);
    /** Without what is drawn in grey, for the legend. @param {any} V @param {any[]|undefined} list */
    const inked = (V, list) => (V && list ? list.filter((e) => !V.grey(e.id)) : list);
    /** For the tests. @param {any} V */
    const factsOf = (V) => (V ? { linked: { n: V.n, files: V.files, missing: V.missing } } : {});
    return { FAR, SLOT, read, of, placed, offsetOf, spillOf, wider, windowOf, sectionsOf, inked, factsOf };
  });
})();
