// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A set of drawings of one building (P-2969): finds the sections and elevations among the pages of a dataset's PDF documents, reads their
 * heights (data/drawing-heights) and says what the model lacks of them as steps: the storeys, each storey's floor and the roof. Shared by
 * the command read_drawing_heights, by read_drawing_parts with heights_from, and by *Bygg delar* and *En våning per sida*. What is not sure
 * is said with why, and what no drawing says gets no step.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/drawing-set', ['data/drawing-heights', 'data/drawing-parts', 'data/page-storeys', 'data/underlays', 'data/underlay-drawing', 'data/pdf-lines', 'data/house-steps'], (heights, parts, pages, underlays, drawings, pdfLines, houses) => {
    const say = (key, params) => D.t('drawing.heights.' + key, params);
    /** Scales assumed when a page says none, and how far two measures may lie apart (m). */
    const ASSUMED = 100; const NEAR = 0.05;
    const mm = (v) => Math.round(v * 1000) / 1000 + 0;
    const plain = (s) => String(s || '').trim().toLowerCase();

    /**
     * The pages of a dataset's PDF documents that are a section or an elevation, read. @param {any} ds
     * @param {{file?: string|null, pages?: number[]|null, scale?: number|null, known?: string[], signal?: AbortSignal}} [o] pages: those to read, whatever they say they are
     * @returns {Promise<{seen: Array<{read: any, from: {name: string, file: string, page: number, kind: string, title: string}, scale: number, scaleSure: boolean, scan: boolean}>, plans: number, unread: number[]}>}
     */
    async function gather(ds, o = {}) {
      const files = (await underlays.filesOf(ds, 'pdf')).filter((f) => !o.file || f.name === o.file); const seen = []; let plans = 0; const unread = [];
      const stopped = () => { if (o.signal && o.signal.aborted) throw new DOMException('stopped', 'AbortError'); };
      for (const file of files) {
        const doc = await D.require('engines/pdf').open((await underlays.bytesOf({ dataset: ds.id, kind: 'pdf', file: file.name }, 'original')).bytes); const found = [];
        try {
          for (let n = 1; n <= Math.min(doc.numPages, pages.MOST); n++) {
            stopped(); if (o.pages && !o.pages.includes(n)) continue;
            const texts = await pdfLines.texts(await doc.getPage(n)); const kind = heights.kindOf(texts); if (!texts.length) unread.push(n);
            if (!kind && !o.pages) { plans++; continue; }
            const title = texts.filter((x) => heights.kindOf([x])).sort((a, b) => b.h - a.h)[0]; found.push({ n, kind: kind || 'section', title: title ? title.text.slice(0, 80) : '' });
          }
        } finally { await doc.destroy(); }
        for (const x of found) {
          stopped(); const item = { dataset: ds.id, kind: 'pdf', file: file.name, page: x.n };
          const got = await drawings.read(item, { signal: o.signal }).catch((err) => { if (err && err.name === 'AbortError') throw err; D.log('drawing-set', err); unread.push(x.n); return null; }); if (!got) continue;
          const scale = o.scale || got.scale.own || ASSUMED; const read = heights.read(got.source, { factor: underlays.UNITS.pt * scale, kind: /** @type {'section'|'elevation'} */ (x.kind), known: o.known });
          seen.push({ read, from: { name: ds.name, file: file.name, page: x.n, kind: x.kind, title: x.title }, scale, scaleSure: !!(o.scale || got.scale.own), scan: got.from === 'scan' });
        }
      }
      return { seen, plans, unread };
    }
    /** Where a value was read, in words. @param {any} from */
    const sourceOf = (from) => say('from', { title: from.title || say('kind.' + from.kind), page: from.page });

    /** A storey's walls' outer outline in its plane, or null. @param {any} plan data/ifc-step's storey */
    function footprintOf(plan) {
      const rings = ((plan && plan.outlines) || []).filter((x) => /Wall/.test(x.type) && x.rings && x.rings[0]).map((x) => x.rings[0]); if (rings.length < 3) return null;
      const segs = rings.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]])).filter((s) => Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]) > 1e-4);
      const out = parts.areas(segs, 0.01).outer.map((x) => x.ring).sort((a, b) => houses.areaOf(b) - houses.areaOf(a))[0]; if (!out || out.length < 3) return null;
      // Corners on a straight side are no corners.
      let ring = out.map((p) => [mm(p[0]), mm(p[1])]); ring = ring.filter((p, i) => { const a = ring[(i + ring.length - 1) % ring.length]; const b = ring[(i + 1) % ring.length]; return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 0.001 * (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1); });
      const turn = ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0); return ring.length < 3 ? null : turn < 0 ? ring.reverse() : ring;
    }
    /** The extent of points along a direction. @param {number[][]} ring @param {number[]} r */
    const along = (ring, r) => { const v = ring.map((p) => p[0] * r[0] + p[1] * r[1]); return [Math.min(...v), Math.max(...v)]; };

    /**
     * What the drawings say together, set against the model, and the steps for what it lacks. @param {any[]} seen `gather`'s
     * @param {{storeys: Array<{key: string, plan: any}>, hasRoof: boolean, building?: string}} model
     * @returns {{storeys: any[], floors: any[], roof: any|null, steps: any[], notes: string[]}} each value with `sure`, `why` (keys) and `from`
     */
    function against(seen, model) {
      const all = heights.together(seen); const notes = []; const steps = []; const list = model.storeys; const low = seen.some((x) => !x.scaleSure) ? ['scale'] : [];
      const of = (name) => list.find((x) => plain(x.plan.name) === plain(name)) || null; const levelOf = (x) => (x.plan.elevation === null || x.plan.elevation === undefined ? NaN : Number(x.plan.elevation));
      // Drawings that count from the sea and a model that counts from its own floor: the same difference on every storey they share.
      const met = all.storeys.map((x) => { const m = of(x.name); return m ? levelOf(m) - x.level : NaN; }).filter(Number.isFinite); const shift = met.length > 1 && Math.max(...met) - Math.min(...met) <= heights.SAME && Math.abs(met[0]) > heights.SAME ? mm(met[0]) : 0;
      if (shift) notes.push(say('note.shift', { by: D.require('ui/i18n').formatNumber(shift, { maximumFractionDigits: 3 }) }));
      const storeys = all.storeys.map((x) => { const m = of(x.name); const level = mm(x.level + shift); const was = m ? levelOf(m) : null; const why = x.why.concat(low, was !== null && Math.abs(was - level) > heights.SAME ? ['model'] : []); return { name: m ? m.plan.name : x.name, level, inModel: was, differs: x.differs, from: x.from, why, sure: !why.length }; });
      if (!met.length && storeys.length && Math.abs(storeys[0].level) > 10) notes.push(say('note.sea'));
      const fresh = storeys.filter((x) => x.inModel === null);
      if (fresh.length) steps.push({ tool: 'create_storeys_and_grid', args: Object.assign({ storeys: fresh.map((x) => ({ name: x.name, elevation: x.level, description: null, long_name: null })), grid: null }, model.building ? { building: model.building } : {}) });

      const look = (x, plan) => heights.facing(x.read.grid, pages.axesOf(list.map((y) => y.plan), plan));
      const floors = all.floors.map((x) => {
        const m = of(x.storey); const why = x.why.concat(low); const out = { storey: x.storey, thickness: x.thickness, from: x.from, differs: x.differs, inset: /** @type {number|null} */ (null), inModel: false, why, sure: false };
        const ring = m && footprintOf(m.plan); out.inModel = !!m && !!ring && (m.plan.outlines || []).some((y) => /Slab/.test(y.type) && !y.over && houses.areaOf(y.rings[0]) > 0.5 * houses.areaOf(ring));
        if (m && ring && !out.inModel) {
          // Between the walls or out under them, as the section has it.
          const page = seen.find((y) => y.from === x.from[0]); const way = page && look(page, m.plan); const span = page && page.read.floors.find((y) => plain(y.storey) === plain(x.storey)).span;
          if (way && span) { const [a, b] = along(ring, way.r); const d = [span[0] + way.at - a, b - span[1] - way.at]; if (Math.abs(d[0] - d[1]) <= 2 * NEAR && d[0] > -NEAR) out.inset = d[0] + d[1] < 2 * NEAR ? 0 : mm((d[0] + d[1]) / 2); else why.push('edge'); } else why.push('edge');
          steps.push({ tool: 'create_slab', args: { storey: m.key, outline: out.inset ? houses.inset(ring, out.inset) : ring, thickness: x.thickness, name: null, type: null } });
        }
        out.sure = !why.length; return out;
      });

      // A cover over a terrace is no roof of the house: one counts when it covers half of it, or when its outline cannot be read.
      const over = list.flatMap((x) => (x.plan.outlines || []).filter((y) => y.over && /Roof|Slab/.test(y.type) && y.rings && y.rings[0]).map((y) => houses.areaOf(y.rings[0]))); const largest = Math.max(0, ...list.map((x) => { const ring = footprintOf(x.plan); return ring ? houses.areaOf(ring) : 0; })); const roofed = model.hasRoof && (!over.length || over.reduce((n, v) => n + v, 0) > 0.5 * largest);
      let roof = /** @type {any} */ (null);
      if (all.roof) {
        const r = all.roof; const why = r.why.concat(low); const top = list.slice().sort((a, b) => levelOf(b) - levelOf(a)).find((x) => footprintOf(x.plan)); const gable = seen.find((x) => x.read.roof && x.read.roof.span && x.read.roof.shape === r.shape); const way = top && gable && look(gable, top.plan);
        roof = { shape: r.shape, pitch: r.pitch, eaves: r.eaves === null ? null : mm(r.eaves + shift), ridge: r.ridge === null ? null : mm(r.ridge + shift), overhang: /** @type {number|null} */ (null), thickness: r.thickness || null, storey: top ? top.key : null, said: r.said, from: r.from, inModel: roofed, why, sure: false };
        if (top && r.shape === 'gable' && r.pitch !== null && !roofed && fresh.length === 0) {
          const ring = /** @type {number[][]} */ (footprintOf(top.plan)); let direction = /** @type {number|null} */ (null);
          if (way) {
            const [a, b] = along(ring, way.r); roof.overhang = Math.max(0, mm(((b - a) * -1 + (r.span[1] - r.span[0])) / 2)); direction = (Math.atan2(way.out[1], way.out[0]) * 180 / Math.PI + 360) % 180;
            // The ridge the eaves and the pitch give, against the one drawn.
            if (roof.eaves !== null && roof.ridge !== null && Math.abs(roof.eaves + (b - a) / 2 * Math.tan(r.pitch * Math.PI / 180) - roof.ridge) > 0.1) why.push('sum');
          } else why.push('direction');
          if (roof.eaves === null) why.push('noeaves'); if (!roof.thickness) why.push('nothick');
          const axis = direction === null ? null : direction < 0.5 || direction > 179.5 ? 'x' : Math.abs(direction - 90) < 0.5 ? 'y' : null;
          steps.push({ tool: 'create_roof', args: Object.assign({ storey: top.key, shape: 'gable', outline: ring, pitch: r.pitch, overhang: roof.overhang, thickness: roof.thickness, ridge: axis, base: roof.eaves === null ? null : mm(roof.eaves - levelOf(top)), name: null }, axis || direction === null ? {} : { direction: mm(direction) }) });
        } else if (!roofed && r.shape !== 'gable') why.push('noshape');
        roof.sure = !why.length;
      }
      return { storeys, floors, roof, steps, notes };
    }

    /**
     * The heights a plan's doors and windows get, put on the finds: `height`, `sill` and `heightFrom`, and why they are not sure. A window no elevation
     * shows keeps the measure asked for and says so. @param {any} finds @param {any[]} seen @param {string} storey @param {any[]} axes the model's grid in the storey's plane
     */
    function lift(finds, seen, storey, axes) {
      const own = finds.grid ? finds.grid.axes.filter((x) => x.tag).map((x) => { const l = Math.hypot(x.end[0] - x.start[0], x.end[1] - x.start[1]) || 1; return { tag: String(x.tag).toUpperCase(), u: [(x.end[0] - x.start[0]) / l, (x.end[1] - x.start[1]) / l], c: x.start }; }) : [];
      const got = heights.match(finds, seen.map((x) => ({ read: x.read, look: heights.facing(x.read.grid, own.length ? own : axes), from: x.from })), storey);
      for (const x of finds.openings) {
        const y = got.by.get(x.id);
        if (y) { Object.assign(x, { sill: y.sill, height: y.height, heightFrom: y.from }); if (y.why.length) { x.why = (x.why || []).concat(y.why.map((w) => 'height.' + w)); x.sure = false; } } else if (got.missing.includes(x.id) && x.kind === 'window') { x.why = (x.why || []).concat('height.missing'); x.sure = false; }
      }
      return got;
    }
    const words = (/** @type {any[]} */ list) => Array.from(new Set(list.map(sourceOf))).join('; '); const reasons = (/** @type {any} */ x) => x.why.map((/** @type {string} */ w) => say('why.' + w));
    const num = (/** @type {number} */ v, /** @type {number} */ digits) => D.require('ui/i18n').formatNumber(v, { maximumFractionDigits: digits });
    /**
     * The measures the drawings give a storey's own parts: how high its walls are and how thick its floor is, each with its source in `notes`.
     * @param {any[]} seen @param {any} at the storey's plan @param {Array<{key: string, plan: any}>} storeys @param {{wallHeight?: boolean, slabThickness?: boolean}} [said] those a person has given
     * @returns {{wallHeight?: number, slabThickness?: number, notes: string[]}}
     */
    function measures(seen, at, storeys, said = {}) {
      const out = /** @type {{wallHeight?: number, slabThickness?: number, notes: string[]}} */ ({ notes: [] }); const all = against(seen, { storeys, hasRoof: true }); const floor = all.floors.find((x) => plain(x.storey) === plain(at.name));
      if (floor && !said.slabThickness) { out.slabThickness = floor.thickness; out.notes.push([say('note.slab', { t: num(floor.thickness * 1000, 0), from: words(floor.from) })].concat(reasons(floor)).join(' ')); }
      const level = Number(at.elevation) || 0; if (said.wallHeight || storeys.some((x) => Number(x.plan.elevation) > level + 0.5)) return out;
      // The top storey of the model: up to the next one drawn, else to the eaves.
      const above = all.storeys.find((x) => x.level > level + 0.5); const roof = all.roof; const eaves = roof && roof.eaves !== null ? roof.eaves - level : NaN;
      if (above) { out.wallHeight = mm(above.level - level); out.notes.push([say('note.wall.next', { h: num(out.wallHeight, 3), name: above.name, from: words(above.from) })].concat(reasons(above)).join(' ')); } else if (eaves >= 1 && eaves <= 8) { out.wallHeight = mm(eaves); out.notes.push(say('note.wall', { h: num(out.wallHeight, 3), from: words(roof.from) })); }
      return out;
    }
    /** What `lift` found, in words. @param {{by: Map<string, any>, missing: string[]}} got */
    function liftNotes(got) {
      const by = new Map(); for (const x of got.by.values()) { const s = sourceOf(x.from); by.set(s, (by.get(s) || 0) + 1); }
      return Array.from(by, ([s, n]) => say('note.openings', { n, from: s })).concat(got.missing.length ? [say('note.missing', { n: got.missing.length })] : []);
    }
    return { gather, against, lift, liftNotes, measures, sourceOf, words, reasons, footprintOf };
  });
})();
