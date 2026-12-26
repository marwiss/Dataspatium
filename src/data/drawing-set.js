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
  D.define('data/drawing-set', ['data/drawing-heights', 'data/drawing-storey', 'data/drawing-parts', 'data/drawing-finds', 'data/drawings-apart', 'data/page-storeys', 'data/underlays', 'data/underlay-drawing', 'data/pdf-lines', 'data/house-steps'], (heights, storeyOf, parts, finds, apart, pages, underlays, drawings, pdfLines, houses) => {
    const say = (key, params) => D.t('drawing.heights.' + key, params);
    /** Scales assumed when a page says none, and how far two measures may lie apart (m). */
    const ASSUMED = 100; const NEAR = 0.05;
    const mm = (v) => Math.round(v * 1000) / 1000 + 0;
    const plain = (s) => String(s || '').trim().toLowerCase();

    /**
     * The pages of a dataset's PDF documents, or the drawings of a DXF file, that are a section or an elevation, read. @param {any} ds
     * @param {{file?: string|null, pages?: number[]|null, scale?: number|null, known?: string[], signal?: AbortSignal}} [o] pages: those to read, whatever they say they are
     * @returns {Promise<{seen: Array<{read: any, from: {name: string, file: string, page: number, kind: string, title: string}, scale: number, scaleSure: boolean, scan: boolean, roofPlan?: boolean}>, plans: number, unread: number[]}>}
     */
    async function gather(ds, o = {}) {
      if ((underlays.candidates([ds])[0] || {}).kind === 'dxf') return ofDxf(ds, o);
      const files = (await underlays.filesOf(ds, 'pdf')).filter((f) => !o.file || f.name === o.file); const seen = []; let plans = 0; let roofPlan = false; const unread = [];
      const stopped = () => { if (o.signal && o.signal.aborted) throw new DOMException('stopped', 'AbortError'); };
      for (const file of files) {
        const doc = await D.require('engines/pdf').open((await underlays.bytesOf({ dataset: ds.id, kind: 'pdf', file: file.name }, 'original')).bytes); const found = [];
        try {
          for (let n = 1; n <= Math.min(doc.numPages, pages.MOST); n++) {
            stopped(); if (o.pages && !o.pages.includes(n)) continue;
            const texts = await pdfLines.texts(await doc.getPage(n)); const kind = heights.kindOf(texts); if (!texts.length) unread.push(n);
            if (!kind && texts.some((x) => heights.ROOF_PLAN.test(x.text))) roofPlan = true; if (!kind && !o.pages) { plans++; continue; }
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
      if (roofPlan) for (const x of seen) x.roofPlan = true; return { seen, plans, unread };
    }
    /** The same of a DXF drawing, whose sections and elevations lie beside each other in one file: they are numbered as they lie, from the left. @param {any} ds @param {any} o as `gather` @returns {Promise<any>} */
    async function ofDxf(ds, o) {
      const item = underlays.normalize({ dataset: ds.id, kind: 'dxf', storey: '', origin: [0, 0], scale: 1, rotation: 0, units: 'mm', opacity: 1, visible: true }); const src = /** @type {any} */ (await underlays.sourceOf(item)); const unit = src.units || 'mm'; const seen = []; let plans = 0; let roofPlan = false; const unread = [];
      const { source } = await drawings.read(item, { signal: o.signal }); const factor = underlays.UNITS[unit] * (o.scale || 1); const session = await parts.open(source, factor);
      try {
        const all = (await session.lines()).items.map((x) => (src.swapped ? Object.assign({}, x, x.pts ? { pts: x.pts.map((p) => [p[1], p[0]]) } : {}, x.c ? { c: [x.c[1], x.c[0]] } : {}) : x)); const list = src.swapped ? [] : session.summary.drawings || [];
        for (const [i, d] of (list.length ? list : [null]).entries()) {
          if (o.signal && o.signal.aborted) throw new DOMException('stopped', 'AbortError'); if (o.pages && !o.pages.includes(i + 1)) continue; const b = d && apart.areaOf(d, factor); const within = (p) => !b || (p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]);
          const items = b ? all.filter((x) => within(x.c || x.pts[0])) : all; const texts = items.filter((x) => x.kind === 'text'); const kind = (d && d.kind === 'plan' && !o.pages ? '' : heights.kindOf(d && d.name ? [{ text: d.name, h: 1 }].concat(texts.map((x) => Object.assign({}, x, { h: 0 }))) : texts)); if (!texts.length) unread.push(i + 1);
          if (!kind && texts.some((x) => heights.ROOF_PLAN.test(x.text))) roofPlan = true; if (!kind && !o.pages) { plans++; continue; }
          const title = (d && d.name) || (texts.filter((x) => heights.kindOf([x])).sort((x, y) => y.h - x.h)[0] || { text: '' }).text;
          seen.push({ read: heights.read({ items }, { factor, kind: /** @type {'section'|'elevation'} */ (kind || 'section'), known: o.known }), from: { name: ds.name, file: ds.name, page: i + 1, kind: kind || 'section', title: title.slice(0, 80), dxf: true }, scale: o.scale || 1, scaleSure: !!src.units, scan: false });
        }
      } finally { session.close(); }
      if (roofPlan) for (const x of seen) /** @type {any} */ (x).roofPlan = true; return { seen, plans, unread };
    }
    /** The datasets whose sections and elevations could say the heights, besides the drawing's own. @param {any[]} list @param {string} own @returns {Array<{id: string, name: string}>} */
    const sources = (list, own) => underlays.candidates(list).filter((x) => x.kind !== 'image' && x.id !== own).map((x) => ({ id: x.id, name: x.name }));
    /** Where a value was read, in words. @param {any} from */
    const sourceOf = (from) => (from.dxf ? say('from.file', { title: from.title || say('kind.' + from.kind), name: from.name }) : fromPage(from)); const fromPage = (from) => say('from', { title: from.title || say('kind.' + from.kind), page: from.page });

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

    /** The grid the plan's finds have, else the model's, in the storey's plane. @param {any} got @param {any[]} axes */
    function gridIn(got, axes) {
      const own = got.grid ? got.grid.axes.filter((x) => x.tag).map((x) => { const l = Math.hypot(x.end[0] - x.start[0], x.end[1] - x.start[1]) || 1; return { tag: String(x.tag).toUpperCase(), u: [(x.end[0] - x.start[0]) / l, (x.end[1] - x.start[1]) / l], c: x.start }; }) : []; return own.length ? own : axes;
    }
    const centre = (r) => [0, 1].map((k) => (Math.min(...r.map((p) => p[k])) + Math.max(...r.map((p) => p[k]))) / 2); const near = (a, b, d) => Math.hypot(a[0] - b[0], a[1] - b[1]) < d; const same = (r, q) => near(centre(r), centre(q), 0.2) && Math.abs(houses.areaOf(r) - houses.areaOf(q)) < 0.1 * houses.areaOf(r);
    /**
     * What the plan says of its storey besides its parts (data/drawing-storey), checked against the sections and put on the finds: openings in the floor, rooms at a height of their own, ramps, railings and a roof's
     * parapet. @param {any} got kernel `recognise`'s finds @param {any} source the drawing @param {{place: any, area?: number[]|null, plan: any, seen?: any[]|null, axes?: any[], had?: any}} o plan: the storey; had: what it has already (drawing-finds' existingOf)
     * @returns {string[]} what a person should know, in words
     */
    function tell(got, source, o) {
      const level = Number(o.plan.elevation) || 0; const roof = heights.ROOF_PLAN.test(String(o.plan.name || '')); const seen = o.seen || []; const all = seen.length ? heights.together(seen) : null; const notes = [];
      const own = storeyOf.read(source, o.place, got, { level, area: o.area || null }); const lost = all ? storeyOf.confirm(own.voids, seen, o.plan.name, gridIn(got, o.axes || [])) : [];
      const here = all && (all.storeys.find((x) => plain(x.name) === plain(o.plan.name)) || (all.deck && (roof || plain(all.deck.name) === plain(o.plan.name)) ? all.deck : null)); const base = here ? here.level : level;
      storeyOf.apply(got, own, { roof, level, crown: all && all.crown ? mm(all.crown.level - base) : null, heights: all ? seen.filter((x) => x.read.kind === 'section').flatMap((x) => x.read.levels.map((y) => mm(y.z - base + level))) : null });
      const had = o.had || {}; const within = (r, p) => { const b = [0, 1].map((k) => [Math.min(...r.map((q) => q[k])), Math.max(...r.map((q) => q[k]))]); return b.every(([lo, hi], k) => p[k] > lo - 0.2 && p[k] < hi + 0.2); };
      for (const x of got.holes) if ((had.holes || []).some((r) => same(x.ring, r))) x.exists = true; for (const x of got.ramps) if ((had.ramps || []).some((r) => within(x.ring, centre(r)))) x.exists = true; for (const x of got.rails) if ((had.rails || []).some((r) => near(centre(x.line), centre(r), 0.3))) x.exists = true;
      for (const x of lost) notes.push(say('note.gap', { from: sourceOf(x.from), w: num(x.gap[1] - x.gap[0], 2) })); if (own.loose.length) notes.push(say('note.loose', { list: Array.from(new Set(own.loose)).slice(0, 6).join('; ') }));
      if (own.marks.length && !own.zeroSure) notes.push(say('note.zero', { z: num(own.zero, 3) })); const bare = own.marks.length ? got.spaces.filter((x) => x.unlevelled && !x.off) : []; if (bare.length && got.spaces.some((x) => x.level)) notes.push(say('note.unlevelled', { list: bare.slice(0, 8).map((x) => [x.number, x.name].filter(Boolean).join(' ') || '-').join(', ') }));
      return notes;
    }
    /** The model's floor that a ring lies in, for an opening in it: the smallest there is. @param {any} plan @param {number[][]} ring @returns {number|null} */
    function slabUnder(plan, ring) {
      const c = centre(ring); const hits = ((plan && plan.outlines) || []).filter((x) => /Slab/.test(x.type) && !x.over && x.rings && x.rings[0] && houses.areaOf(x.rings[0]) > houses.areaOf(ring) && parts.inside(x.rings[0], c)).sort((a, b) => houses.areaOf(a.rings[0]) - houses.areaOf(b.rings[0])); return hits.length ? hits[0].id : null;
    }
    const kept = /** @type {Map<string, any>} */ (new Map());
    /**
     * Each storey's plan read for what its floor needs: the openings, the rooms at a height of their own and the walls between. Only underlays that lie on the storeys are read. @param {Array<{key: string, plan: any}>} storeys
     * @param {any[]} list the model's underlays @param {any[]} seen `gather`'s @param {{signal?: AbortSignal, given?: Map<string, any>}} [o] given: finds already made, by storey
     * @returns {Promise<Map<string, {finds: any, unread: boolean}>>}
     */
    async function plansOf(storeys, list, seen, o = {}) {
      const out = new Map();
      for (const at of storeys) {
        if (o.given && o.given.has(at.key)) { out.set(at.key, { finds: o.given.get(at.key), unread: false }); continue; }
        for (const item of list.filter((x) => x.storey === at.key && x.kind !== 'image')) {
          const axes = pages.axesOf(storeys.map((x) => x.plan), at.plan); const key = JSON.stringify([item, at.plan.name, at.plan.elevation, axes, seen.map((x) => [x.from.file, x.from.page, x.scale])]); let got = kept.get(key);
          if (!got) {
            let session = /** @type {any} */ (null);
            try {
              const read = await drawings.read(item, { signal: o.signal }); session = await parts.open(read.source, underlays.transformOf(item).factor); const { summary } = session; const which = apart.forStorey(summary.drawings || [], at.key); const lay = which < 0 ? null : finds.laid(summary.drawings, item, at.plan, which);
              const spot = Object.assign({}, item, lay ? { origin: lay.origin } : {}); const { factor } = underlays.transformOf(spot); const roles = (x) => Object.fromEntries(x.map((y) => [y.name, y.guess || ''])); const place = { origin: spot.origin, factor, angle: (Number(spot.rotation) || 0) * Math.PI / 180, swapped: !!spot.swapped }; const area = which < 0 ? null : apart.areaOf(summary.drawings[which], factor);
              const found = await session.recognise({ place, layers: roles(summary.layers), blocks: roles(summary.blocks), area, picked: null, tolerances: {}, rise: finds.heightOf(at.plan, storeys.map((x) => x.plan), true), existing: {} }); tell(found, await session.lines(), { place, area, plan: at.plan, seen, axes }); got = { finds: found, unread: false };
              kept.set(key, got); if (kept.size > 20) kept.delete(kept.keys().next().value);
            } catch (err) { if (err && /** @type {any} */ (err).name === 'AbortError') throw err; D.log('drawing-set', err); got = { finds: null, unread: true }; } finally { if (session) session.close(); }
          }
          if (got.finds || !out.has(at.key)) out.set(at.key, got); if (got.finds && got.finds.walls.length) break;
        }
      }
      return out;
    }
    /** The steps with their refs counted: a floor's openings follow it, and what has none of its own comes last. @param {any[]} steps `against`'s @returns {Array<{tool: string, args: any}>} */
    function flat(steps) {
      const out = []; let n = 0; for (const x of steps) { out.push({ tool: x.tool, args: x.args }); const ref = `new-${++n}`; for (const ring of x.openings || []) { out.push({ tool: 'create_slab_opening', args: { slab_id: ref, outline: ring, at: null, width: null, length: null, depth: null, side: null, name: null } }); n++; } } return out;
    }

    /**
     * What the drawings say together, set against the model, and the steps for what it lacks. @param {any[]} seen `gather`'s
     * @param {{storeys: Array<{key: string, plan: any}>, hasRoof: boolean, building?: string, plans?: Map<string, {finds: any, unread: boolean}>}} model plans: `plansOf`'s, for the floors' openings and levels
     * @returns {{storeys: any[], floors: any[], roof: any|null, steps: any[], notes: string[]}} each value with `sure`, `why` (keys) and `from`; the steps go through `flat`
     */
    function against(seen, model) {
      const all = heights.together(seen); const notes = []; const steps = []; const list = model.storeys; const low = seen.some((x) => !x.scaleSure) ? ['scale'] : [];
      const of = (name) => list.find((x) => plain(x.plan.name) === plain(name)) || null; const levelOf = (x) => (x.plan.elevation === null || x.plan.elevation === undefined ? NaN : Number(x.plan.elevation));
      // The roof is a storey of its own when it has a plan or rooms, or when the model has it so.
      const deck = all.deck; const above = deck ? all.others.filter((x) => x.level > deck.level + 1.8) : []; const decked = !!deck && (!!of(deck.name) || list.some((x) => heights.ROOF_PLAN.test(String(x.plan.name || ''))) || above.length > 0 || seen.some((x) => x.roofPlan)); const levelsAll = decked ? all.storeys.concat([deck]) : all.storeys;
      // Drawings that count from the sea and a model that counts from its own floor: the same difference on every storey they share.
      const met = levelsAll.map((x) => { const m = of(x.name); return m ? levelOf(m) - x.level : NaN; }).filter(Number.isFinite); const shift = met.length > 1 && Math.max(...met) - Math.min(...met) <= heights.SAME && Math.abs(met[0]) > heights.SAME ? mm(met[0]) : 0;
      if (shift) notes.push(say('note.shift', { by: D.require('ui/i18n').formatNumber(shift, { maximumFractionDigits: 3 }) }));
      const storeys = levelsAll.map((x) => { const m = of(x.name); const level = mm(x.level + shift); const was = m ? levelOf(m) : null; const why = x.why.concat(low, was !== null && Math.abs(was - level) > heights.SAME ? ['model'] : []); return { name: m ? m.plan.name : x.name, level, inModel: was, differs: x.differs, from: x.from, why, sure: !why.length }; });
      if (!met.length && storeys.length && Math.abs(storeys[0].level) > 10) notes.push(say('note.sea'));
      const fresh = storeys.filter((x) => x.inModel === null);
      const later = []; if (fresh.length) later.push({ tool: 'create_storeys_and_grid', args: Object.assign({ storeys: fresh.map((x) => ({ name: x.name, elevation: x.level, description: null, long_name: null })), grid: null }, model.building ? { building: model.building } : {}) });

      const look = (x, plan) => heights.facing(x.read.grid, pages.axesOf(list.map((y) => y.plan), plan));
      const highest = list.slice().sort((a, b) => levelOf(b) - levelOf(a)).find((x) => footprintOf(x.plan)); const floors = all.floors.map((x) => {
        const m = of(x.storey); const isDeck = !!deck && plain(x.storey) === plain(deck.name); const why = x.why.concat(low); const out = { storey: x.storey, thickness: x.thickness, from: x.from, differs: x.differs, inset: /** @type {number|null} */ (null), inModel: false, openings: /** @type {any[]} */ ([]), parts: /** @type {any[]} */ ([]), why, sure: false };
        const read = m && model.plans ? model.plans.get(m.key) : null; const told = read && read.finds; if (read && read.unread) why.push('unreadplan');
        // The roof reaches out over the walls of the storey below, whether anything stands on it or not.
        const ring = m && ((isDeck && highest && levelOf(highest) < levelOf(m) ? footprintOf(highest.plan) : null) || footprintOf(m.plan)); out.inModel = !!m && !!ring && (m.plan.outlines || []).some((y) => /Slab/.test(y.type) && !y.over && houses.areaOf(y.rings[0]) > 0.5 * houses.areaOf(ring));
        if (m && ring && !out.inModel) {
          // Between the walls or out under them, as the section has it.
          const page = seen.find((y) => y.from === x.from[0]); const way = page && look(page, m.plan); const span = page && page.read.floors.find((y) => plain(y.storey) === plain(x.storey)).span;
          if (way && span) { const [a, b] = along(ring, way.r); const d = [span[0] + way.at - a, b - span[1] - way.at]; if (Math.abs(d[0] - d[1]) <= 2 * NEAR && d[0] > -NEAR) out.inset = d[0] + d[1] < 2 * NEAR ? 0 : mm((d[0] + d[1]) / 2); else why.push('edge'); } else why.push('edge');
          const whole = out.inset ? houses.inset(ring, out.inset) : ring; const odd = told ? told.spaces.filter((y) => y.level && !y.off) : []; let bits = told ? storeyOf.floors(whole, odd, told.walls) : null; if (told && !bits) why.push('split'); if (odd.some((y) => (y.why || []).includes('zero') || (y.why || []).includes('levelunseen'))) why.push('odd');
          bits = bits || [{ ring: whole, level: 0 }]; const holes = told ? told.holes : []; out.parts = bits.map((y) => ({ level: y.level, area: mm(houses.areaOf(y.ring)) }));
          out.openings = holes.map((y) => ({ area: mm(houses.areaOf(y.ring)), ring: y.ring, said: y.said, signs: y.signs, why: y.why, sure: y.sure, inStep: y.sure && bits.some((z) => parts.inside(z.ring, centre(y.ring))) }));
          for (const y of bits) steps.push({ tool: 'create_slab', args: Object.assign({ storey: m.key, outline: y.ring, thickness: x.thickness, name: null, type: null }, y.level ? { top: y.level } : {}), openings: holes.filter((z) => z.sure && parts.inside(y.ring, centre(z.ring))).map((z) => z.ring) });
        }
        out.sure = !why.length; return out;
      });

      // A cover over a terrace is no roof of the house: one counts when it covers half of it, or when its outline cannot be read.
      const over = list.flatMap((x) => (x.plan.outlines || []).filter((y) => y.over && /Roof|Slab/.test(y.type) && y.rings && y.rings[0]).map((y) => houses.areaOf(y.rings[0]))); const largest = Math.max(0, ...list.map((x) => { const ring = footprintOf(x.plan); return ring ? houses.areaOf(ring) : 0; })); const roofed = model.hasRoof && (!over.length || over.reduce((n, v) => n + v, 0) > 0.5 * largest);
      let roof = /** @type {any} */ (null);
      if (all.roof && !decked) {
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
      } else if (deck) {
        // A flat roof: the floor of the roof's own storey, else a flat roof over the highest one; and one over the rooms that stand on it.
        const why = deck.why.concat(low); const floor = floors.find((x) => plain(x.storey) === plain(deck.name)); const th = floor ? floor.thickness : null; const base = mm(deck.level + shift);
        roof = { shape: 'flat', pitch: 0, eaves: null, ridge: null, level: base, overhang: null, thickness: th, storey: decked ? (of(deck.name) || { key: deck.name }).key : highest ? highest.key : null, said: deck.name, from: deck.from, inModel: decked ? !!floor && floor.inModel : roofed, why, sure: false, parapet: all.crown ? mm(all.crown.level - deck.level) : null, over: null };
        const flatOver = (key, ring, underside, thickness) => steps.push({ tool: 'create_roof', args: { storey: key, shape: 'flat', outline: ring, pitch: null, overhang: null, thickness, ridge: null, base: mm(underside), name: null } });
        if (!decked && highest && !roofed) { if (!th) why.push('nothick'); flatOver(highest.key, footprintOf(highest.plan), base - (th || 0.25) - levelOf(highest), th); }
        const m = decked ? of(deck.name) : null; const top = above[0]; const read = m && model.plans ? model.plans.get(m.key) : null; const told = read && read.finds; const inside = told ? told.walls.filter((x) => x.indoor) : [];
        if (m && top && inside.length > 2) {
          const ring = footprintOf({ outlines: inside.map((w) => { const l = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) || 1; const [ux, uy] = [(w.end[0] - w.start[0]) / l, (w.end[1] - w.start[1]) / l]; const h = w.t / 2; const c = (p, k, d) => [p[0] + ux * k * h - uy * d * h, p[1] + uy * k * h + ux * d * h]; return { type: 'IfcWall', rings: [[c(w.start, -1, -1), c(w.end, 1, -1), c(w.end, 1, 1), c(w.start, -1, 1)]] }; }) });
          const covered = ring && (m.plan.outlines || []).some((x) => x.over && /Roof|Slab/.test(x.type) && x.rings && x.rings[0] && houses.areaOf(x.rings[0]) > 0.5 * houses.areaOf(ring)); const whyOver = ['nothick'].concat(low);
          if (ring) { roof.over = { name: top.name, level: mm(top.level + shift), area: mm(houses.areaOf(ring)), inModel: !!covered, why: whyOver, sure: false, from: [top.from] }; if (!covered) flatOver(m.key, ring, top.level - deck.level - 0.25, null); }
        }
        roof.sure = !why.length;
      }
      if (list.some((x) => (x.plan.stairs || []).length || (x.plan.outlines || []).some((y) => /Stair/.test(y.type))) && steps.some((x) => x.tool === 'create_slab')) notes.push(say('note.stairs'));
      steps.push(...later);
      return { storeys, floors, roof, steps, notes };
    }

    /**
     * The heights a plan's doors and windows get, put on the finds: `height`, `sill` and `heightFrom`, and why they are not sure. A window no elevation
     * shows keeps the measure asked for and says so. @param {any} finds @param {any[]} seen @param {string} storey @param {any[]} axes the model's grid in the storey's plane
     */
    function lift(finds, seen, storey, axes) {
      const grid = gridIn(finds, axes); const got = heights.match(finds, seen.map((x) => ({ read: x.read, look: heights.facing(x.read.grid, grid), from: x.from })), storey);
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
      const more = heights.together(seen); const above = all.storeys.concat(more.deck ? [Object.assign({}, more.deck, { why: more.deck.why.slice() })] : [], more.others.filter((x) => more.deck && x.level > more.deck.level && level > more.deck.level - 0.5).map((x) => ({ name: x.name, level: x.level, from: [x.from], why: [] }))).sort((x, y) => x.level - y.level).find((x) => x.level > level + 1.8); const roof = all.roof; const eaves = roof && roof.eaves !== null ? roof.eaves - level : NaN;
      if (above) { out.wallHeight = mm(above.level - level); out.notes.push([say('note.wall.next', { h: num(out.wallHeight, 3), name: above.name, from: words(above.from) })].concat(reasons(above)).join(' ')); } else if (eaves >= 1 && eaves <= 8) { out.wallHeight = mm(eaves); out.notes.push(say('note.wall', { h: num(out.wallHeight, 3), from: words(roof.from) })); }
      return out;
    }
    /** What `lift` found, in words. @param {{by: Map<string, any>, missing: string[]}} got */
    function liftNotes(got) {
      const by = new Map(); for (const x of got.by.values()) { const s = sourceOf(x.from); by.set(s, (by.get(s) || 0) + 1); }
      return Array.from(by, ([s, n]) => say('note.openings', { n, from: s })).concat(got.missing.length ? [say('note.missing', { n: got.missing.length })] : []);
    }
    return { gather, sources, against, plansOf, tell, flat, slabUnder, lift, liftNotes, measures, sourceOf, words, reasons, footprintOf };
  });
})();
