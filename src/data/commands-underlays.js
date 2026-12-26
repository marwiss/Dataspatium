// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands for a drawing under a model (B-412): add_underlay lays a PDF page, a DXF drawing or a picture under a storey with its
 * scale and place (P-2818, as *Underlag* does), list_underlays and delete_underlay read and take away, and read_drawing_parts reads
 * building parts out of it (P-2819, as *Bygg delar* does) and answers every find with how sure it is, and the steps for change_model.
 * What the app does not know is said in `uncertain`, never passed over: a scale nobody has stated, a place that is only a start, a
 * find that has to be looked at. Marking the parts as not verified is an approval (IfcApproval), which is the person's, so the steps
 * leave it out and say so. The modules load with their group the first time a command needs them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-underlays', ['data/datasets'], (datasets) => {
    const t = (k, p) => D.t(k, p); const say = (k, p) => t('commands.underlay.' + k, p);
    /** The scale a page or a picture is laid at when nothing says one, points of paper per millimetre, and the A series' long sides (mm). */
    const ASSUMED = 100; const MM = 72 / 25.4; const PAPERS = [1189, 841, 594, 420, 297, 210];
    /** Two scales farther apart than this share are two different ones, and the most finds in an answer. */
    const NEAR = 0.02; const MOST_FINDS = 300;
    const round = (v, d = 1000) => Math.round(v * d) / d;
    const pt = (p) => [round(p[0]), round(p[1])];
    const num = (v, digits = 1) => D.require('ui/i18n').formatNumber(v, { maximumFractionDigits: digits });
    const ratio = (n) => '1:' + num(n, n < 20 ? 2 : 0);

    /** @param {{define: (what: any) => any, modelDataset: (ref: string) => Promise<any>, dataset: (ref: string) => Promise<any>}} own */
    function add({ define, dataset, modelDataset }) {
      const kit = () => D.ensure(['bearbeta', 'ai'], () => ({ underlays: D.require('data/underlays'), reading: D.require('data/underlay-drawing'), parts: D.require('data/drawing-parts'), finds: D.require('data/drawing-finds'), set: D.require('data/drawing-set'), pages: D.require('data/page-storeys'),
        apart: D.require('data/drawings-apart'), halves: D.require('data/drawing-halves'), note: D.require('ui/bearbeta/scale-note'), sizes: D.require('data/drawing-scale'), straight: D.require('data/picture-straight'), tools: D.require('ui/bearbeta/model-tools'), place: D.require('data/underlay-place'), storey: D.require('viz/ol-storey') }));

      /** The model's storeys with their plans, each by the key the steps and the underlays name it with. */
      async function storeysOf(k, d) {
        const file = await D.require('data/model').original(d.id); if (!file || !file.bytes) throw new Error(t('model.err.nofile'));
        const plans = ((await D.require('data/ifc-step').plan(file.bytes)) || {}).storeys || [];
        return plans.map((plan) => ({ key: k.tools.storeyKey(plan, plans), plan }));
      }
      /** The storey asked for by its name, building/name or GlobalId; without one the storey the tools would start on. */
      function storeyOf(k, list, ref) {
        if (!list.length) throw new Error(say('err.nostorey'));
        const low = (v) => String(v || '').trim().toLowerCase(); const want = low(ref);
        if (!want) { const first = k.tools.startStorey(list.map((x) => x.plan)); return list.find((x) => x.plan === first) || list[0]; }
        const hits = list.filter((x) => low(x.key) === want || String(x.plan.gid || '') === String(ref)); const named = hits.length ? hits : list.filter((x) => low(x.plan.name) === want);
        if (named.length !== 1) throw new Error(say(named.length ? 'err.storey.twice' : 'err.storey', { name: String(ref), list: list.map((x) => x.key).join(', ') }));
        return named[0];
      }
      /** A drawing's own unit in what a person measures on it: millimetres of paper, the drawing's own units, pixels. */
      const perOwn = (kind) => (kind === 'pdf' ? MM : 1);

      /** What the page says and is: the paper, the scale it states, its lines for the grid; a page that cannot be read as lines says why. */
      async function pageFacts(k, item, src) {
        const out = { paper: /** @type {any} */ (null), own: /** @type {number|null} */ (null), said: /** @type {number[]} */ ([]), from: item.kind, source: /** @type {any} */ (null) };
        if (item.kind === 'pdf') {
          const size = src.size.map((v) => round(v / MM, 10)); const long = Math.max(...size); const short = Math.min(...size);
          const i = PAPERS.findIndex((x) => Math.abs(x - long) <= 0.03 * x && Math.abs(x / Math.SQRT2 - short) <= 0.03 * x); out.paper = { width: size[0], height: size[1], name: i < 0 ? null : 'A' + i };
        }
        if (item.kind === 'image') { out.from = 'scan'; return out; }
        if (item.kind === 'dxf') return out;
        try { const got = await k.reading.read(item); Object.assign(out, { own: got.scale.own, said: got.scale.said, from: got.from, source: got.source }); } catch (err) { D.log('commands', err); }
        return out;
      }
      /** The box of what stands on a storey, null for an empty one. */
      function boxOf(plan) {
        const pts = (plan.outlines || []).flatMap((x) => (x.rings && x.rings[0]) || []).concat((plan.axes || []).flatMap((x) => x.pts || []), (plan.grids || []).flatMap((x) => x.pts || []));
        return pts.length ? [0, 1].flatMap((f) => [0, 1].map((i) => pts.reduce((m, p) => (f ? Math.max(m, p[i]) : Math.min(m, p[i])), f ? -Infinity : Infinity))) : null;
      }
      const pair = (v, name) => { if (!Array.isArray(v) || v.length !== 2 || v.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite))) throw new Error(say('err.points', { name })); return v; };
      const same = (x, y) => x.dataset === y.dataset && x.storey === y.storey && (x.file || '') === (y.file || '') && (x.page || 1) === (y.page || 1);
      /** An underlay as an answer has it: its number, what it shows and how it lies. */
      async function row(item, i) {
        const ds = await datasets.get(item.dataset);
        return { underlay: i + 1, drawing: item.dataset, name: ds ? ds.name : null, kind: item.kind, file: item.file || null, page: item.kind === 'pdf' ? item.page || 1 : null, storey: item.storey, origin: item.origin, scale: item.scale, rotation: item.rotation, units: item.units, visible: item.visible, opacity: item.opacity };
      }
      /** An underlay by its number in the model. */
      function numbered(list, n) {
        if (!list.length) throw new Error(say('err.none'));
        const at = n === undefined && list.length === 1 ? 0 : Number(n) - 1;
        if (!list[at]) throw new Error(say(n === undefined ? 'err.which' : 'err.number', { n: String(n), of: list.length })); return at;
      }

      /** The other sheets of a storey divided on several, among the model's underlays, when this is one of them too. */
      async function beside(k, id, item, storey, view) {
        const out = /** @type {any[]} */ ([]); if (!view || !k.halves.isPart(view)) return out;
        for (const [i, x] of (await k.underlays.read(id)).entries()) {
          if (x.kind !== 'pdf' || x.storey !== item.storey || same(x, item)) continue; const read = await k.reading.read(x).catch((err) => { D.log('commands', err); return null; }); if (!read || read.from !== 'pdf') continue;
          const other = k.halves.viewOf(read, x, storey); if (k.halves.isPart(other)) out.push({ item: x, view: other, underlay: i + 1, name: (other.drawings[other.which] || {}).name || x.file || '' });
        }
        return out;
      }
      const apartFrom = (n, name, off) => say(off === null ? 'halves.none' : 'halves.off', { n, name, off: num(off || 0, 2) });
      const partsOf = (drawings, which) => drawings.map((x, i) => ({ part: i + 1, name: x.name || null, scale: x.scale || null, read: i === which, proposed: x.guess ? x.guess.sure : null }));
      /** The extent of a box of the drawing in the storey's plane. */
      const corners = (k, item, b) => { const { to } = k.underlays.transformOf(item); const p = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(to); return [0, 1].flatMap((f) => [0, 1].map((i) => Math[f ? 'max' : 'min'](...p.map((q) => q[i])))); };

      define({
        name: 'list_underlays',
        async run(a) { const k = await kit(); const list = await k.underlays.read((await modelDataset(a.dataset)).id); return { underlays: await Promise.all(list.map(row)) }; },
      });
      define({
        name: 'delete_underlay',
        async run(a) { const k = await kit(); const d = await modelDataset(a.dataset); let at = 0; const left = await k.underlays.change(d.id, (list) => { at = numbered(list, a.underlay); return list.filter((_x, i) => i !== at); }); return { deleted: at + 1, left: left.length }; },
      });
      define({
        name: 'add_underlay',
        async run(a) {
          const k = await kit(); const d = await modelDataset(a.dataset); const from = await dataset(a.drawing);
          const kind = (k.underlays.candidates([from])[0] || {}).kind; if (!kind) throw new Error(say('err.kind', { name: from.name }));
          const storeys = await storeysOf(k, d); const at = storeyOf(k, storeys, a.storey); const plan = at.plan;
          const files = kind === 'dxf' ? [] : await k.underlays.filesOf(from, kind); const file = a.file ? files.find((f) => f.name === a.file) : files[0];
          if (kind !== 'dxf' && !file) throw new Error(say('err.file', { name: String(a.file || ''), list: files.map((f) => f.name).slice(0, 20).join(', ') }));
          if (a.page && (kind !== 'pdf' || a.page > file.pages)) throw new Error(say('err.page', { n: a.page, of: kind === 'pdf' ? file.pages : 1 }));
          const long = a.length || (a.paper_length ? a.paper_length / 100 * (a.scale || ASSUMED) : 0); if ((a.length ? 1 : 0) + (a.paper_length ? 1 : 0) + (a.model_points ? 1 : 0) > 1) throw new Error(say('err.lengths')); if (a.length && a.scale) throw new Error(say('err.length.scale'));
          if (!!a.drawing_points !== !!(a.model_points || long)) throw new Error(say('err.pair'));
          if (a.model_points && (a.origin || a.scale || a.rotation)) throw new Error(say('err.both'));
          if (a.units && kind !== 'dxf') throw new Error(say('err.units'));
          const item = k.underlays.normalize({ dataset: from.id, kind, file: file && file.name, page: a.page, storey: at.key, origin: [0, 0], scale: kind === 'dxf' ? 1 : ASSUMED, rotation: a.rotation || 0, units: kind === 'dxf' ? a.units || 'mm' : undefined, opacity: a.opacity === undefined ? 0.6 : a.opacity, visible: true });
          let src = await k.underlays.sourceOf(item); const came = src.size;
          if (a.corners) {
            // A photo made straight: the points are still those of the picture as it came.
            if (kind !== 'image') throw new Error(say('err.corners.kind')); const got = Array.isArray(a.corners) && a.corners.every((p) => Array.isArray(p) && p.length === 2) ? k.straight.cornersOf(a.corners.map((p) => [p[0] / came[0], 1 - p[1] / came[1]])) : null; if (!got) throw new Error(t('model.plan.underlays.straight.bad'));
            item.corners = got; src = await k.underlays.sourceOf(item);
          }
          const uncertain = /** @type {string[]} */ ([]);
          if (kind === 'dxf') { if (!a.units && src.units) item.units = src.units; if (src.swapped) item.swapped = true; if (!a.units && !src.units) uncertain.push(say('units')); if (src.cut) uncertain.push(t('model.plan.underlays.cut')); }
          const page = await pageFacts(k, item, src);
          // A sheet with several drawings: the storey's own, or the one asked for, in the scale written at it.
          const viewed = () => (kind === 'pdf' && page.source ? k.halves.viewOf(page, item, at.key, a.part) : null); let view = viewed(); const shown = view && view.drawings[view.which]; if (a.part && !shown) throw new Error(say('err.part', { n: a.part, of: view ? view.drawings.length : 0 }));
          if (view && !a.part && k.apart.isGuess(view.drawings)) uncertain.push(k.apart.told(view.drawings, at.key) + ' ' + say('sheet.guess'));
          if (a.part) item.drawing = a.part - 1; else if (shown && view && view.drawings.length > 1 && !k.apart.isOf(shown.name, at.key)) uncertain.push(say('sheet.other', { name: shown.name || String(view.which + 1), list: view.drawings.map((x) => x.name || '-').join('; ') }));
          const said = (shown && shown.scale) || page.own;
          let scaled = kind === 'dxf' ? 'drawing' : said ? 'drawing' : 'assumed'; if (said) item.scale = said;
          if (a.scale && !long) { item.scale = a.scale; scaled = 'given'; }
          const ownPoints = () => pair(a.drawing_points, 'drawing_points').map((p) => k.straight.between(item.corners, came).to(p.map((v) => v * perOwn(kind))));
          if (long) { const own = ownPoints(); const got = k.underlays.oneLength(item, own[0], own[1], long); if (!got) throw new Error(t('model.plan.underlays.cal.same')); item.scale = got.scale; scaled = 'length'; if (a.paper_length) uncertain.push(say('paper')); }
          let placed = ''; let sure = true;
          if (a.model_points) {
            const own = ownPoints(); const to = pair(a.model_points, 'model_points');
            const got = k.underlays.twoPoint(own[0], own[1], to[0], to[1], item.units, item.swapped); if (!got) throw new Error(t('model.plan.underlays.cal.same'));
            Object.assign(item, got); placed = 'points'; scaled = 'points';
          } else if (a.origin) { if (a.origin.length !== 2) throw new Error(say('err.origin')); item.origin = a.origin.slice(); placed = 'given'; }
          const box = boxOf(plan); view = viewed(); const others = await beside(k, d.id, item, at.key, view);
          if (!placed && kind === 'dxf') {
            // The drawing's own coordinates, or where its coordinate system and the model's put it.
            const got = a.rotation || a.scale || long ? null : await k.place.find(d.id, item, src, (p) => k.storey.toPlan(k.storey.frameOf(plan), p)).catch((err) => { D.log('commands', err); return null; });
            if (got && got.at) { Object.assign(item, got.at); placed = 'map'; } else {
              placed = 'drawing'; const ext = k.underlays.extentOf(item, src); sure = !!box && ext[0] <= box[2] && ext[2] >= box[0] && ext[1] <= box[3] && ext[3] >= box[1];
              if (got && got.crs) uncertain.push(t(got.why === 'far' ? 'model.plan.underlays.map.far' : 'model.plan.underlays.map.none', { km: num(Math.round((got.distance || 0) / 1000)), crs: got.crs }));
              if (!sure) uncertain.push(say(box ? 'place.outside' : 'place.drawing'));
            }
          }
          if (!placed && page.source && !a.rotation) {
            // The grid lines of the page on the model's own of the same names.
            const axes = k.pages.axesOf(storeys.map((x) => x.plan), plan); const grid = axes.length || others.length ? k.pages.gridOf(view ? { items: view.items } : page.source) : [];
            const by = (lines) => (grid.length && lines.length ? k.pages.byGrid([{ page: 1, on: true, grid, scanned: page.from === 'scan', scale: item.scale }], { scale: item.scale, typed: true, axes: lines }, () => [0, 0]).get(1) : null);
            // Then on those of the storey's other sheet, and else by the match line the two have.
            const met = by(axes) || others.map((x) => by(k.halves.axesOf(x))).find(Boolean); const line = met || !view ? null : others.map((x) => k.halves.byLine(x, { item, view })).find(Boolean);
            if (line) { Object.assign(item, line); placed = 'line'; sure = false; uncertain.push(say('place.line')); }
            if (met) { Object.assign(item, met); placed = 'grid'; if (scaled === 'assumed') scaled = 'grid'; }
          }
          if (!placed) {
            // Nothing says where: its middle on the storey's, else its lower left corner in the origin.
            const ext = shown ? corners(k, item, shown.box) : k.underlays.extentOf(item, src); item.origin = [0, 1].map((i) => round(item.origin[i] - (box ? (ext[i] + ext[i + 2] - box[i] - box[i + 2]) / 2 : ext[i]))); placed = box ? 'middle' : 'corner'; sure = false; uncertain.push(say('place.' + placed));
          }
          if (scaled === 'assumed') uncertain.unshift(say(kind === 'image' ? 'scale.picture' : page.said.length ? 'scale.several' : 'scale.unsaid', { list: page.said.map(ratio).join(', '), n: ratio(ASSUMED) }));
          else if (said && scaled !== 'drawing' && Math.abs(item.scale - said) > NEAR * said) uncertain.unshift(say('scale.other', { used: ratio(item.scale), said: ratio(said) }));
          if (page.from === 'scan') uncertain.push(say('scan'));
          for (const x of others) { const met = k.halves.compare({ item, view }, x); if (!k.halves.agrees(met)) uncertain.push(apartFrom(x.underlay, x.name, Number.isFinite(met.worst) ? met.worst : null)); }
          let i = -1; let replaced = false;
          const kept = await k.underlays.change(d.id, (list) => { i = list.findIndex((x) => same(x, item)); replaced = i >= 0; if (!replaced) return (i = list.length, list.concat(item)); list[i] = item; return list; });
          const ext = k.underlays.extentOf(kept[i], src).map((v) => round(v));
          return Object.assign(await row(kept[i], i), { replaced, paper: page.paper, scale_stated: said, scales_mentioned: page.said, scale_from: scaled, scale_sure: scaled !== 'assumed', placed_by: placed, place_sure: sure, extent: ext, parts: partsOf(view ? view.drawings : [], view ? view.which : -1), uncertain });
        },
      });

      // ---------------------------------------------------------------------------- the parts in the drawing
      const KINDS = ['wall', 'door', 'window', 'opening', 'column', 'slab', 'hole', 'deck', 'canopy', 'stair', 'ramp', 'railing', 'space', 'axis'];
      const pointsOf = (x) => (x.line ? x.line : x.start && x.end ? [x.start].concat(x.through ? [x.through] : [], [x.end]) : x.pts || (x.ring ? x.ring : x.at ? [x.at] : [])).map(pt);
      /** The layers and blocks as the choice has them: the roles asked for over those their names propose. */
      function rolesOf(k, summary, asked) {
        const names = new Set(summary.layers.concat(summary.blocks).map((x) => x.name)); const strange = Object.keys(asked).filter((n) => !names.has(n));
        if (strange.length) throw new Error(say('err.layer', { name: strange[0], list: Array.from(names).slice(0, 40).join('; ') }));
        for (const [name, role] of Object.entries(asked)) if (role && !k.parts.ROLES.includes(role)) throw new Error(say('err.role', { name, role: String(role), list: k.parts.ROLES.join(', ') }));
        const of = (list) => Object.fromEntries(list.map((x) => [x.name, x.name in asked ? asked[x.name] || '' : x.guess || '']));
        return { layers: of(summary.layers), blocks: of(summary.blocks) };
      }
      /** What a dataset's sections and elevations say of a storey's heights: on the finds, and as the measures of the rest, with the source in `notes`. */
      async function heightsFor(k, got, from, at, storeys, a, notes, signal) {
        const { seen } = await read(k, from, { known: storeys.map((x) => x.plan.name), signal }, notes); const lifted = k.set.lift(got, seen, at.plan.name, k.pages.axesOf(storeys.map((x) => x.plan), at.plan));
        const own = k.set.measures(seen, at.plan, storeys, { wallHeight: !!a.wall_height, slabThickness: !!a.slab_thickness }); notes.push(...k.set.liftNotes(lifted), ...own.notes);
        return { seen, measures: Object.fromEntries(Object.entries({ wallHeight: own.wallHeight, slabThickness: own.slabThickness }).filter(([, v]) => v !== undefined)) };
      }
      /** The sections and elevations of a dataset, with what is not sure of them in `notes`. */
      async function read(k, from, o, notes) {
        if ((k.underlays.candidates([from])[0] || {}).kind !== 'dxf' && !(await k.underlays.filesOf(from, 'pdf')).length) throw new Error(t('drawing.heights.err.kind', { name: from.name }));
        const got = await k.set.gather(from, o); if (!got.seen.length) throw new Error(t('drawing.heights.err.none', { name: from.name })); const list = (test) => got.seen.filter(test).map((x) => x.from.page).join(', ');
        if (got.unread.length) notes.push(t('drawing.heights.note.unread', { pages: got.unread.join(', ') })); const [assumed, scans] = [list((x) => !x.scaleSure), list((x) => x.scan)];
        if (assumed) notes.push(got.seen.some((x) => x.from.dxf) ? say('units') : t('drawing.heights.note.assumed', { n: ASSUMED, pages: assumed })); if (scans) notes.push(t('drawing.heights.note.scan', { pages: scans })); const split = list((x) => x.scan && x.from.part); if (split) notes.push(t('drawing.heights.note.split', { pages: split })); return got;
      }
      define({
        name: 'read_drawing_heights',
        async run(a, ctx = {}) {
          const k = await kit(); const d = await modelDataset(a.dataset); const storeys = await storeysOf(k, d); const notes = [t('drawing.heights.note.unverified')];
          const { seen } = await read(k, await dataset(a.drawing), { file: a.file, pages: a.pages, scale: a.scale, known: storeys.map((x) => x.plan.name), signal: ctx.signal }, notes);
          const file = await D.require('data/model').original(d.id); const plans = await k.set.plansOf(storeys, await k.underlays.read(d.id), seen, { signal: ctx.signal }); const got = k.set.against(seen, { storeys, plans, hasRoof: /=\s*IFCROOF\s*\(/i.test(new TextDecoder('latin1').decode(file.bytes)) });
          const words = (x) => ({ sure: x.sure, reasons: x.why.map((w) => t('drawing.heights.why.' + w)), from: Array.from(new Set(x.from.map(k.set.sourceOf))) });
          return { pages: seen.map((x) => ({ file: x.from.file, page: x.from.page, part: x.from.part || null, kind: x.from.kind, title: x.from.title, scale: x.scale, scale_stated: x.scaleSure, levels: x.read.levels.map((y) => ({ text: y.text, level: y.z, of: y.role, off_by: y.off })), openings: x.read.openings.map((y) => ({ kind: y.kind, storey: y.storey, sill: y.sill, height: y.height, width: y.width })) })),
            storeys: got.storeys.map((x) => ({ name: x.name, level: x.level, in_model: x.inModel, differs: x.differs, ...words(x) })), floors: got.floors.map((x) => ({ storey: x.storey, thickness: x.thickness, in_model: x.inModel, differs: x.differs, ...words(x), parts: x.parts, openings: x.openings.map((y) => ({ area: y.area, said: y.said || null, signs: y.signs, sure: y.sure, reasons: y.why.map((w) => t('model.plan.parts.why.' + w)), in_steps: y.inStep })) })),
            roof: got.roof && { shape: got.roof.shape, pitch: got.roof.pitch, eaves: got.roof.eaves, ridge: got.roof.ridge, overhang: got.roof.overhang, thickness: got.roof.thickness, in_model: got.roof.inModel, ...words(got.roof), level: got.roof.level === undefined ? null : got.roof.level, parapet: got.roof.parapet || null, over_rooms: got.roof.over ? { name: got.roof.over.name, level: got.roof.over.level, area: got.roof.over.area, thickness: got.roof.over.thickness, differs: got.roof.over.differs, in_model: got.roof.over.inModel, ...words(got.roof.over) } : null }, notes: notes.concat(got.notes), steps: k.set.flat(got.steps).map((x) => ({ tool: x.tool, arguments: x.args })) };
        },
      });
      define({
        name: 'read_drawing_parts',
        async run(a, ctx = {}) {
          const k = await kit(); const d = await modelDataset(a.dataset); const list = await k.underlays.read(d.id); const no = numbered(list, a.underlay); const item = list[no];
          const object = (text) => { let v; try { v = JSON.parse(text || '{}'); } catch (_e) { v = null; } if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(t('commands.err.json')); return v; };
          const asked = object(a.roles); const stairsAs = object(a.stairs);
          const storeys = await storeysOf(k, d); const at = storeys.find((x) => x.key === item.storey); if (!at) throw new Error(say('err.storey', { name: item.storey, list: storeys.map((x) => x.key).join(', ') }));
          const read = await k.reading.read(item, { signal: ctx.signal }); const notes = /** @type {string[]} */ ([]);
          const whole = await k.halves.read(item, read, list, { storey: at.key, part: a.part || undefined, alone: a.join === false, signal: ctx.signal });
          for (const x of whole.joined) notes.push(say('halves.joined', { n: x.underlay, name: x.name, by: x.by.map((w) => say('halves.by.' + w)).join(', '), off: num(x.off * 1000, 0) })); for (const x of whole.apart) notes.push(apartFrom(x.underlay, x.name, x.off));
          const session = await k.parts.open(whole.source, k.underlays.transformOf(item).factor);
          try {
            const { summary } = session; const roles = rolesOf(k, summary, asked); const drawings = whole.drawings.length ? whole.drawings : summary.drawings || [];
            if (a.part && !drawings[a.part - 1]) throw new Error(say('err.part', { n: a.part, of: drawings.length }));
            const which = a.part ? a.part - 1 : k.apart.which(drawings, item, at.key); if (which < 0 && k.apart.isGuess(drawings)) notes.unshift(k.apart.told(drawings, at.key) + ' ' + say('sheet.guess')); const lay = which < 0 ? null : k.finds.laid(drawings, item, at.plan, which);
            const spot = Object.assign({}, item, lay ? { origin: lay.origin } : {}); const { factor } = k.underlays.transformOf(spot);
            const beside = k.finds.gridsBeside(storeys, [], at.key, at.plan, t('model.plan.parts.grid.name')); const existing = Object.assign(k.finds.existingOf(at.plan, [], at.key, (p) => p), { lines: beside.lines });
            const rise = a.stair_rise || k.finds.heightOf(at.plan, storeys.map((x) => x.plan), true);
            const place = { origin: spot.origin, factor, angle: (Number(spot.rotation) || 0) * Math.PI / 180, swapped: !!spot.swapped }; const area = which < 0 || whole.joined.length ? null : k.apart.areaOf(drawings[which], factor); const stated = (drawings[which] && drawings[which].scale) || read.scale.own;
            const got = await session.recognise({ place, layers: roles.layers, blocks: roles.blocks, area, picked: null, tolerances: {}, rise, existing });
            const heights = a.heights_from ? await heightsFor(k, got, await dataset(a.heights_from), at, storeys, a, notes, ctx.signal) : null;
            for (const [id, v] of Object.entries(stairsAs)) {
              const i = got.stairs.findIndex((x) => x.id === id); if (i < 0) throw new Error(say('err.stair', { id, list: got.stairs.map((x) => x.id).join(', ') || '-' }));
              const n = v && v.risers; if (!v || typeof v !== 'object' || (n !== undefined && n !== null && !(Number.isInteger(n) && n >= 2 && n <= 100))) throw new Error(say('err.risers', { id }));
              got.stairs[i] = k.parts.stairAs(got.stairs[i], { risers: n || null, reverse: typeof v.reverse === 'boolean' ? v.reverse : null });
            }
            notes.push(...k.set.tell(got, await session.lines(), { place, area, plan: at.plan, seen: heights ? heights.seen : null, axes: k.pages.axesOf(storeys.map((x) => x.plan), at.plan), had: existing }));
            const all = got.walls.concat(got.openings, got.columns, got.slabs, got.holes, got.decks, got.canopies, got.stairs, got.ramps, got.rails, got.spaces, got.grid ? got.grid.axes : []);
            const out = new Set(a.leave_out || []); const strange = Array.from(out).filter((id) => !all.some((x) => x.id === id)); if (strange.length) throw new Error(say('err.find', { id: strange[0] }));
            const kept = (x) => !x.exists && !x.off && !out.has(x.id) && (x.sure || a.uncertain !== false) && (!x.wall || !x.wall.find || kept(all.find((w) => w.id === x.wall.find))) && (!x.slab || kept(all.find((s) => s.id === x.slab)));
            const M = Object.fromEntries(Object.entries(k.finds.MEASURES).map(([key, m]) => [key, m.value]));
            const measures = Object.assign(M, { wallHeight: k.finds.heightOf(at.plan, storeys.map((x) => x.plan)), stairRise: rise }, heights ? heights.measures : {}, Object.fromEntries(Object.entries({ wallHeight: a.wall_height, doorHeight: a.door_height, windowHeight: a.window_height, sill: a.sill, slabThickness: a.slab_thickness }).filter(([, v]) => v !== undefined)));
            const types = (await D.require('data/type-library').typesOf(d.id)).filter((x) => x.kind && x.guid).map((x) => ({ ref: x.guid, kind: x.kind, name: x.name || null, width: (x.layers || []).length ? x.layers.reduce((n, l) => n + (Number(l.thickness) || 0), 0) : (x.opening && x.opening.width) || null, height: (x.opening && x.opening.height) || null }));
            const made = k.parts.steps(got, Object.assign({ keep: kept, storey: at.key, room: D.require('ai/model-ops').LIMITS.max_steps, types: k.finds.chosenTypes(got, (kind) => types.filter((x) => x.kind === kind), {}, measures), newTypes: types, existingWalls: existing.walls.map((w) => w.pts),
              gridName: beside.name, spaceName: t('model.edit.space.name.default'), deckName: t('model.plan.parts.find.deck'), canopyName: t('model.plan.parts.find.canopy'), parapetName: t('model.plan.parts.parapet.name'), slabUnder: (ring) => k.set.slabUnder(at.plan, ring), typeName: (x) => k.finds.typeName(x, measures), spaceHeight: null, mark: null }, measures));
            // What is unsure comes first and is always there; the sure ones are cut when the answer is full.
            const order = all.slice().sort((x, y) => Number(!!x.sure) - Number(!!y.sure)); const unsure = all.filter((x) => !x.sure).length; const shown = order.slice(0, Math.max(MOST_FINDS, unsure));
            const words = (x) => (x.exists ? ['exists'] : []).concat(x.why || []).map((w) => t('model.plan.parts.why.' + w));
            const counts = KINDS.map((kind) => { const of = all.filter((x) => x.kind === kind); return { kind, found: of.length, uncertain: of.filter((x) => !x.sure).length, in_model: of.filter((x) => x.exists).length, in_steps: of.filter((x) => made.taken.has(x.id)).length }; }).filter((x) => x.found);
            if (!Object.values(roles.layers).concat(Object.values(roles.blocks)).some(Boolean)) notes.push(say('noroles'));
            else {
              // What was left unread by its layer's name alone: the person's texts and lines may lie there.
              const unread = summary.layers.filter((x) => !roles.layers[x.name] && !(x.name in asked) && x.lines + x.closed + x.texts > 0 && !/-(seen|hidden|above|layers|section)$/i.test(x.name));
              if (unread.length) notes.push(say('unread', { list: unread.slice(0, 8).map((x) => say('unread.one', { name: x.name, lines: num(x.lines + x.closed), texts: num(x.texts) })).join('; ') + (unread.length > 8 ? '; …' : '') }));
            }
            const waiting = got.holes.filter((x) => x.slab === undefined && kept(x) && !made.taken.has(x.id)).length; if (waiting) notes.push(t('drawing.heights.note.holes', { n: waiting }));
            if (summary.cut) notes.push(t('model.plan.parts.cut'));
            if (stated && Math.abs(stated - item.scale) > NEAR * item.scale) notes.push(say('scale.other', { used: ratio(item.scale), said: ratio(stated) }));
            if (item.kind !== 'dxf') { notes.push(say('unverified')); if (!stated) notes.push(say('scale.unproved', { n: item.kind === 'image' ? num(item.scale, 2) : ratio(item.scale) })); }
            // What the doors say of the scale: a suggestion for the person, told at once when no building is like what it is now.
            const facts = await k.reading.factsFor(item, read.source, ctx.signal).catch((err) => { D.log('commands', err); return null; }); const hint = facts && k.note.suggested(item, facts); const size = facts && k.note.words(item, facts, item.scale); const door = facts && k.sizes.seen(facts, k.underlays.transformOf(item).factor).door;
            if (size && size.odd) notes.unshift(size.text + ' ' + t('model.plan.scale.' + size.odd));
            if (read.from === 'scan') notes.push(say('texts'));
            if (lay && lay.moved) notes.push(say('moved', { x: num(lay.origin[0], 3), y: num(lay.origin[1], 3) }));
            if (made.rest) notes.push(t('model.plan.parts.rest', { n: made.rest, max: D.require('ai/model-ops').LIMITS.max_steps }));
            if (made.leftOut.open) notes.push(t('model.plan.parts.unwalled', { n: made.leftOut.open }));
            const grain = (Number(read.source && read.source.grain) || 0) * factor * 1000;
            return { underlay: no + 1, storey: at.key, read_from: read.from, scale: item.scale, scale_stated: stated, scale_suggested: hint ? hint.scale : null, door_width: door ? round(door) : null, exact_mm: read.from === 'dxf' ? null : Math.max(1, Math.round(grain)),
              layers: summary.layers.map((x) => ({ name: x.name, role: roles.layers[x.name] || null, block: false })).concat(summary.blocks.map((x) => ({ name: x.name, role: roles.blocks[x.name] || null, block: true }))),
              parts: partsOf(drawings, which), joined: whole.joined.map((x) => ({ underlay: x.underlay, name: x.name, by: x.by, off: x.off })), not_joined: whole.apart.map((x) => ({ underlay: x.underlay, name: x.name, off: x.off })),
              measures: { wall_height: measures.wallHeight, door_height: measures.doorHeight, window_height: measures.windowHeight, sill: measures.sill, slab_thickness: measures.slabThickness, stair_rise: measures.stairRise },
              counts, uncertain: unsure, finds: shown.map((x) => ({ id: x.id, kind: x.kind, what: k.finds.labelOf(x), sure: !!x.sure, reasons: words(x), about: k.finds.aboutOf(x), in_steps: made.taken.has(x.id), points: pointsOf(x), ...(['space', 'stair', 'ramp', 'wall', 'column', 'door', 'window', 'opening'].includes(x.kind) && (x.level || x.z || x.base) ? { level: x.level || x.z || x.base } : {}), ...(x.rise ? { rise: x.rise } : {}), ...(x.kind === 'railing' || x.parapet ? { height: x.height || null } : {}), ...(heights && (x.kind === 'door' || x.kind === 'window') ? { height: x.height || null, sill: x.sill === undefined ? null : x.sill, height_from: x.heightFrom ? k.set.sourceOf(x.heightFrom) : null } : {}) })), finds_cut: all.length - shown.length,
              not_read: Object.entries(got.left).filter(([, n]) => n > 0).map(([key, n]) => t('model.plan.parts.left.' + key, { n: num(n) })), notes, steps: whole.apart.length ? [] : made.steps.map((x) => ({ tool: x.tool, arguments: x.args })) };
          } finally { session.close(); }
        },
      });

      // ---------------------------------------------------------------------------- the look of a drawing (P-2833)
      const lookOut = (look) => { if (!look) return null; const { from: _from, fillColor, ...rest } = look; return Object.assign(rest, fillColor ? { fill_color: fillColor } : {}); };
      define({
        name: 'read_drawing_look',
        async run(a, ctx = {}) {
          const k = await kit(); const d = await modelDataset(a.dataset); const list = await k.underlays.read(d.id); const no = numbered(list, a.underlay);
          const got = await D.require('data/drawing-look').read(list[no], { scale: a.scale || null, signal: ctx.signal });
          return { underlay: no + 1, drawing: got.from, look: lookOut(got.look), text_height: got.text, font: got.font, walls_by_name: got.sure, notes: got.notes };
        },
      });
      define({
        name: 'change_drawing_look',
        async run(a) {
          const d = await modelDataset(a.dataset); const drawings = D.require('data/model-drawings'); let chosen = /** @type {any[]} */ ([]);
          if (!a.look && a.text_height === undefined && a.reset !== true) throw new Error(t('drawing.look.err.none'));
          await drawings.change(d.id, (def) => {
            const all = drawings.flat(def.drawings).filter((x) => x.kind !== 'schedule');
            chosen = a.drawing ? all.filter((x) => drawings.titleOf(x) === a.drawing) : all; if (!chosen.length) throw new Error(t('drawing.look.err.drawing', { name: String(a.drawing || ''), list: all.map((x) => drawings.titleOf(x)).join(', ') }));
            for (const x of chosen) {
              if (a.reset === true) { delete x.look; delete x.text; }
              if (a.look) { const { fill_color: colour, ...rest } = a.look; const given = Object.assign({}, rest, colour ? { fillColor: colour } : {}); const next = drawings.lookOf(Object.assign({}, x.look, Object.fromEntries(Object.entries(given).filter(([, v]) => v !== null && v !== undefined)))); if (next) x.look = next; }
              if (a.text_height !== undefined) x.text = a.text_height;
            }
            return def;
          });
          return { drawings: chosen.map((x) => ({ drawing: drawings.titleOf(x), look: lookOut(x.look), text_height: x.text || null })) };
        },
      });
    }
    return { add, ASSUMED };
  });
})();
