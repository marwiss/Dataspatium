// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Modell ur foton* (P-153): a building part measured out of photos by hand. The person chooses photos or a film, marks the same
 * corners in two or more of them, gives one known measure and what is plumb or on the floor; data/photo-solve finds the cameras and
 * the points and says how well it went, with the worst point named; the points become walls, a slab, openings and a roof
 * (data/photo-parts), which go into the change set as steps to preview and approve, marked as not verified (IfcApproval). Each photo
 * can then be laid over the model in Foto i modellen. The marking has help (P-154): printed
 * markers found with their size (data/photo-markers) and corners followed through the photos (data/photo-match), which are proposed and never
 * taken in by themselves. The photos stay in the browser; the marks are kept with the image collection.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/photo-model', ['ui/base', 'ui/basic', 'ui/collapsible', 'ui/overlays', 'data/datasets', 'data/dataset-files', 'data/exif', 'data/photo-solve', 'data/photo-match', 'data/photo-markers', 'data/photo-parts', 'data/film-frames', 'viz/photo-marker-sheet', 'viz/ol-storey', 'platform/storage/idb'], (base, basic, collapsible, overlays, datasets, dsFiles, exif, solver, matcher, markers, parts, film, sheets, olStorey, idb) => {
    const { h, t, i18n, replace } = base;
    const say = (key, params) => t('photomodel.' + key, params);
    const FORM = 'dataspatium-photo-points/1';
    const SVG = 'http://www.w3.org/2000/svg';
    /** How near (pixels on the screen) a click takes a mark, and how large one is drawn. */
    const REACH = 9; const SIZE = 6; const ZOOM = 1.4;
    const SHAPES = ['', 'gable', 'hip', 'shed', 'flat'];
    /** Pixels, millimetres and metres in words. */
    const px = (v) => i18n.formatNumber(v, { maximumFractionDigits: 1 }); const mm = (v) => i18n.formatNumber(Math.round(v * 1000)); const metres = (v) => i18n.formatNumber(Math.round(v * 1000) / 1000, { maximumFractionDigits: 3 });
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/\s/g, '').replace(',', '.').replace('−', '-'); return /^-?(\d+\.?\d*|\.\d+)$/.test(x) ? Number(x) : NaN; };
    const svg = (tag, attrs, ...children) => { const el = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) el.setAttribute(k, String(v)); el.append(...children); return el; };
    const clone = (x) => JSON.parse(JSON.stringify(x));

    /** The marks as they begin, or as they were kept with the collection. @param {any} kept */
    function dataOf(kept) {
      const empty = { form: FORM, points: [], measures: [], upright: [], parts: [], origin: '', along: '', place: { x: 0, y: 0, angle: 0 }, storey: '', thickness: parts.DEFAULTS.thickness, slab: parts.DEFAULTS.slab, roof: parts.DEFAULTS.roof, existing: true, mark: true, solved: false, model: '', markers: { side: 0.16 } };
      return kept && kept.form === FORM ? Object.assign(empty, clone(kept)) : empty;
    }
    /** The first name of A, B … Z, A1 … that no point has. */
    function nextName(points) { const used = new Set(points.map((p) => p.name)); for (let i = 0; ; i++) { const n = String.fromCharCode(65 + (i % 26)) + (i > 25 ? Math.floor(i / 26) : ''); if (!used.has(n)) return n; } }
    const nextId = (list, letter) => { let n = list.length + 1; while (list.some((x) => x.id === letter + n)) n++; return letter + n; };
    /** The printed markers among the points: their number and corners in order. @param {any[]} points @returns {Array<{id: number, corners: any[]}>} */
    function markersOf(points) { const by = new Map(); for (const p of points) if (p.marker) { if (!by.has(p.marker.id)) by.set(p.marker.id, []); by.get(p.marker.id)[p.marker.corner] = p; } return Array.from(by, ([id, corners]) => ({ id, corners })).sort((a, b) => a.id - b.id); }
    /** The markers' sides as measures: they give the scale, or check it when the person has measured something. */
    const sidesOf = (data, check) => (data.markers.side > 0 ? markersOf(data.points).flatMap((m) => [0, 1, 2, 3].filter((i) => m.corners[i] && m.corners[(i + 1) % 4]).map((i) => ({ a: m.corners[i].id, b: m.corners[(i + 1) % 4].id, length: data.markers.side, check, marker: m.id }))) : []);
    /**
     * What the solution says of the markers' sides: how many were solved, their mean against the side given, and those that differ from
     * the others so much that they must have been moved, bent or printed in another size. @param {any} data @param {any} got the solution
     */
    function markerCheck(data, got) {
      const size = new Map(got.measures.filter((m) => m.solved).map((m) => [m.a + ' ' + m.b, m.solved / m.length])); const all = []; for (const m of markersOf(data.points)) { const r = sidesOf({ points: m.corners.filter(Boolean), markers: data.markers }, false).map((x) => size.get(x.a + ' ' + x.b)).filter(Boolean); if (r.length) all.push({ id: m.id, ratio: r.reduce((s, v) => s + v, 0) / r.length }); }
      if (!all.length) return null; const mid = all.map((x) => x.ratio).sort((a, b) => a - b)[all.length >> 1]; return { n: all.length, mean: all.reduce((s, x) => s + x.ratio, 0) / all.length, most: Math.max(...all.map((x) => Math.abs(x.ratio - 1))), odd: all.length < 3 ? [] : all.filter((x) => Math.abs(x.ratio / mid - 1) > 0.06).map((x) => x.id) };
    }
    /** The solver's task: the pictures that have marks, in the order of `pics`. @param {any} data @param {any[]} pics */
    function taskOf(data, pics) {
      const own = data.measures.filter((m) => m.a && m.b && m.a !== m.b && m.length > 0);
      const used = pics.filter((p) => data.points.some((x) => x.marks[p.name])); const at = new Map(used.map((p, i) => [p.name, i])); const floor = data.points.filter((p) => p.floor).map((p) => p.id);
      return { names: used.map((p) => p.name), task: { pictures: used.map((p) => ({ w: p.w, h: p.h, f: p.f, trust: p.trust, lens: p.lens })), points: data.points.map((p) => ({ id: p.id, marks: Object.fromEntries(Object.entries(p.marks).filter(([n]) => at.has(n)).map(([n, m]) => [at.get(n), m])) })),
        measures: own.map((m, i) => ({ a: m.a, b: m.b, length: m.length, check: i > 0 })).concat(sidesOf(data, own.length > 0)), upright: data.upright.filter((x) => x.foot && x.top && x.foot !== x.top), level: floor.length >= 3 ? [floor] : [], origin: data.origin || floor[0] || undefined, along: (data.along !== (data.origin || floor[0]) && data.along) || (data.origin ? undefined : floor[1]) || undefined } };
    }

    /**
     * Opens Modell ur foton for a model. @param {any} ctx @param {any} ds the model
     * @param {{storeys: () => string[], startStorey: () => string, planOf: (key: string) => any, load: () => Promise<void>, add: (steps: any[], from: string) => any}} host what the model gives, as Bygg delar has it
     * @param {{onPanel?: (panel: any) => void}} [options]
     */
    async function open(ctx, ds, host, options = {}) {
      const { store, shell } = ctx; await host.load();
      const s = { id: '', pics: /** @type {any[]} */ ([]), data: dataOf(null), got: /** @type {any} */ (null), names: /** @type {string[]} */ ([]), stale: false, error: '', busy: '', point: '', /** The point made last, which is being marked. */ fresh: '', part: '', finds: /** @type {any} */ (null), offers: /** @type {any} */ (null), told: /** @type {string[]} */ ([]), sheet: 'a4', count: 12, panes: [{ name: '', box: /** @type {any} */ (null) }, { name: '', box: /** @type {any} */ (null) }] };
      let alive = true; let finish = /** @type {(value: any) => void} */ (() => {}); let job = /** @type {AbortController|null} */ (null); let keep = 0;
      const el = h('div', { class: 'dm-pm', 'data-photo-model': '' }); const boards = [0, 1].map(() => h('div', { class: 'dm-pm-pane' })); const side = h('div', { class: 'dm-pm-side' }); const folds = new Map(); const boardOf = /** @type {any[]} */ ([null, null]);
      el.append(h('div', { class: 'dm-pm-pictures' }, boards), side);
      const say_ = (err) => { s.error = String((err && err.message) || err); s.busy = ''; shell.log(s.error, 'error'); if (alive) drawSide(); };
      const collections = () => (store.get().datasets || []).filter((d) => d.kind === 'images' && !d.trashed);
      const pointOf = (id) => s.data.points.find((p) => p.id === id); const nameOf = (id) => { const p = pointOf(id); return p ? p.name : '–'; }; const solvedOf = (id) => { const p = s.got && s.got.points.find((x) => x.id === id); return p && p.at ? p : null; };
      const cameraOf = (name) => { const i = s.names.indexOf(name); return s.got && i >= 0 ? s.got.cameras[i] : null; };
      // The collection holds the photos whole, so each change is kept apart as a small draft, and the collection is written once, at the end.
      // Only marks that were read from the collection shown, and changed since, are written to it: one still being read keeps its own.
      const draft = 'photomodel.draft.' + ds.id; let read = ''; let dirty = false; let edits = 0; let turn = 0;
      const wrong = (err) => D.require('ui/overlays').failed(shell, err);
      const note = () => idb.setSetting(draft, { id: s.id, data: clone(s.data) }).catch(wrong);
      function save() { if (!s.id || read !== s.id) return; dirty = true; clearTimeout(keep); keep = window.setTimeout(note, 400); }
      async function flush() {
        clearTimeout(keep); keep = 0; if (!dirty || !s.id || read !== s.id) return; dirty = false; const id = s.id; const data = clone(s.data);
        // What the collection would not take is left in the draft, which the next opening reads, and is tried again.
        try { await datasets.updateMeta(id, { photoPoints: data }, { quiet: true }); if (!dirty) await idb.setSetting(draft, null); } catch (err) { wrong(err); if (read === id) dirty = true; await idb.setSetting(draft, { id, data }).catch(wrong); }
      }
      /** Something the solution rests on changed. */
      function changed() { edits++; s.stale = !!s.got; build(); save(); draw(); }

      // ---- the pictures
      async function choose(id, kept) {
        // Two chosen quickly: the last one is shown, also when what the first left behind took long to keep.
        const mine = ++turn; await flush(); if (mine !== turn) return; if (job) { job.abort(); job = null; } read = ''; dirty = false; s.busy = ''; s.id = id; s.got = null; s.finds = null; s.error = ''; s.point = ''; s.part = ''; s.offers = null; s.told = []; s.stale = false; s.pics = []; s.data = dataOf(null); s.names = []; if (!id) { draw(); return; } s.busy = 'open'; draw();
        const handle = await datasets.ensureOpen(id); const res = await handle.engine.exec('select fil, bredd, hojd from data order by fil'); const pics = [];
        for (const [name, w, hgt] of (res[0] ? res[0].values : [])) {
          const file = (await dsFiles.read(id, String(name), 'original').catch(() => null)) || (await dsFiles.read(id, String(name), 'preview').catch(() => null)); if (!file || !(w > 0 && hgt > 0)) continue;
          const jpeg = file.bytes[0] === 0xFF && file.bytes[1] === 0xD8; const ex = (jpeg && exif.parse(file.bytes)) || null; const lens = solver.focalOf(ex, Number(w), Number(hgt));
          pics.push({ name: String(name), w: Number(w), h: Number(hgt), f: lens.f, trust: lens.trust, from: lens.from, lens: ex ? [ex.make, ex.model].filter(Boolean).join(' ') : '', url: (await dsFiles.url(id, String(name), 'original').catch(() => '')) || await dsFiles.url(id, String(name), 'preview') });
        }
        if (!alive || s.id !== id) return;
        s.pics = pics; s.data = dataOf(kept || handle.meta.photoPoints); read = id; dirty = !!kept; s.data.model = ds.id; if (!host.storeys().includes(s.data.storey)) s.data.storey = host.startStorey(); s.busy = '';
        s.panes = [0, 1].map((i) => ({ name: (pics[i] || pics[0] || { name: '' }).name, box: null })); draw();
        if (s.data.solved) await solve();
      }
      /** Photos and films from the computer as a new image collection, the films as their sharpest frames. */
      async function pick() {
        const files = await ctx.services.files.pick({ accept: 'image/*,video/*', multiple: true }); if (files.length) await take(files);
      }
      async function take(files) {
        const stop = job = new AbortController(); s.error = '';
        try {
          const all = []; for (const f of files) {
            if (!/^video\//.test(f.type) && !/\.(mp4|mov|webm|m4v)$/i.test(f.name)) { all.push(f); continue; }
            s.busy = 'film'; drawSide(); try { all.push(...await film.frames(f, { signal: stop.signal, progress: (n, of) => { const e = side.querySelector('[data-photo-model-busy]'); if (e) e.textContent = say('film.at', { n: i18n.formatNumber(n), of: i18n.formatNumber(of) }); } })); } catch (err) { if (err && /** @type {any} */ (err).code === 'play') throw new Error(say('film.bad', { name: f.name })); throw err; }
          }
          s.busy = 'open'; drawSide(); const meta = await (await D.ensure(['import'], () => D.require('io/importers/images'))).importFiles(all, { originals: true, beside: true }, say('collection', { name: ds.name })); await shell.reloadDatasets(); if (alive && !stop.signal.aborted) await choose(meta.id);
        } catch (err) { if (err && err.name === 'AbortError') { s.busy = ''; draw(); } else say_(err); } finally { if (job === stop) job = null; }
      }

      // ---- one picture with its marks
      function pane(i) {
        const p = s.panes[i]; const pic = s.pics.find((x) => x.name === p.name); const host_ = boards[i]; host_.setAttribute('data-photo-model-pane', String(i)); boardOf[i] = null;
        if (!pic) { replace(host_, h('div', { class: 'dm-pm-empty dm-help', text: i ? say('pane.none') : s.busy === 'open' ? say('busy.open') : say('pane.first') })); return; }
        const board = /** @type {any} */ (svg('svg', { class: 'dm-pm-board', tabindex: '0', role: 'application', 'aria-label': say('pane.label', { name: pic.name }), 'data-photo-model-board': pic.name })); boardOf[i] = board;
        const image = svg('image', { href: pic.url, x: 0, y: 0, width: pic.w, height: pic.h }); const marks = svg('g', {}); board.append(image, marks);
        const view = () => { const r = board.getBoundingClientRect(); const k = Math.min((r.width || 1) / p.box.w, (r.height || 1) / p.box.h); return { r, k, ox: ((r.width || 1) - p.box.w * k) / 2, oy: ((r.height || 1) - p.box.h * k) / 2 }; };
        const at = (ev) => { const v = view(); return [p.box.x + (ev.clientX - v.r.left - v.ox) / v.k, p.box.y + (ev.clientY - v.r.top - v.oy) / v.k]; };
        const zoom = (by, about) => { const w = Math.min(pic.w, Math.max(pic.w / 40, p.box.w / by)); const k = w / p.box.w; const c = about || [p.box.x + p.box.w / 2, p.box.y + p.box.h / 2]; p.box = { x: c[0] - (c[0] - p.box.x) * k, y: c[1] - (c[1] - p.box.y) * k, w, h: p.box.h * k }; if (w === pic.w) p.box = null; paint(); };
        const whole = () => ({ x: 0, y: 0, w: pic.w, h: pic.h });
        function paint() {
          if (!p.box) p.box = whole();
          board.setAttribute('viewBox', `${p.box.x} ${p.box.y} ${p.box.w} ${p.box.h}`); const u = 1 / view().k; const out = []; const cam = cameraOf(pic.name);
          const active = pointOf(s.point); const line = (pts, cls) => svg('polyline', { points: pts.map((q) => q.map((v) => v.toFixed(1)).join(',')).join(' '), class: cls, 'stroke-width': 1.5 * u });
          // The parts' own lines, then where the point sought lies along the line from the other pictures, then the marks.
          if (cam && s.finds) for (const w of s.finds.walls) { const f = w.face; const z = [w.base, w.base + w.height]; const ring = [[...f[0], z[0]], [...f[1], z[0]], [...f[1], z[1]], [...f[0], z[1]], [...f[0], z[0]]].map((q) => solver.kernel.see(cam, q)); if (ring.every(Boolean)) out.push(line(ring, 'dm-pm-wall')); }
          if (cam && active && !solvedOf(s.point) && !active.marks[pic.name]) for (const [n, m] of Object.entries(active.marks)) { const from = cameraOf(n); if (from) out.push(line(solver.kernel.trail(from, cam, m), 'dm-pm-trail')); }
          for (const q of s.data.points) {
            const mark = q.marks[pic.name]; const x = solvedOf(q.id); const seen = cam && x ? solver.kernel.see(cam, x.at) : null; const here = mark || seen; if (!here || (!mark && !seen)) continue; const on = q.id === s.point; const inPart = s.part && (s.data.parts.find((y) => y.id === s.part) || { points: [] }).points.includes(q.id);
            const g = svg('g', { class: 'dm-pm-mark' + (mark ? '' : ' dm-pm-seen') + (on ? ' dm-pm-on' : '') + (inPart ? ' dm-pm-chosen' : '') + (s.got && s.got.worst === q.id && !s.stale && x && x.most > s.got.wide * 2 ? ' dm-pm-worst' : ''), 'data-photo-model-mark': q.id });
            if (mark && seen) g.append(line([mark, seen], 'dm-pm-miss')); const r = SIZE * u;
            g.append(svg('circle', { cx: here[0], cy: here[1], r, 'stroke-width': 2 * u })); if (mark) g.append(svg('path', { d: `M${here[0] - 2 * r} ${here[1]}h${4 * r}M${here[0]} ${here[1] - 2 * r}v${4 * r}`, 'stroke-width': u })); const label = svg('text', { x: here[0] + 1.6 * r, y: here[1] - 1.2 * r, 'font-size': 13 * u, 'stroke-width': 3 * u }); label.textContent = !q.marker || on ? q.name : q.marker.corner ? '' : String(q.marker.id); g.append(label); out.push(g);
          }
          // What the comparison proposes, the one looked at now the clearest.
          for (const o of s.offers ? s.offers.list : []) {
            const m = o.marks[pic.name]; if (!m) continue; const now = o === s.offers.now; const cls = 'dm-pm-offer' + (now ? ' dm-pm-on' : '') + (unsure(o) ? ' dm-pm-unsure' : ''); const r = SIZE * u; const q = o.quads && o.quads[pic.name];
            out.push(svg('path', { class: cls, d: q ? `M${q.map((c) => c.map((v) => v.toFixed(1)).join(' ')).join('L')}Z` : `M${m[0] - r} ${m[1]}L${m[0]} ${m[1] - r}L${m[0] + r} ${m[1]}L${m[0]} ${m[1] + r}Z`, 'stroke-width': (now ? 3 : 1.5) * u })); if (q) { const label = svg('text', { class: 'dm-pm-offer-name', x: q[0][0], y: q[0][1] - r, 'font-size': 13 * u, 'stroke-width': 3 * u }); label.textContent = String(o.marker); out.push(label); }
          }
          marks.replaceChildren(...out);
        }
        const near = (q) => { const k = REACH / view().k; let best = null; const cam = cameraOf(pic.name); for (const x of s.data.points) { const so = solvedOf(x.id); const m = x.marks[pic.name] || (s.part && cam && so && solver.kernel.see(cam, so.at)); if (!m) continue; const d = Math.hypot(m[0] - q[0], m[1] - q[1]); if (d <= k && (!best || d < best.d)) best = { x, d }; } return best && best.x; };
        /** A click: in a part's list the point there; else a new point gets its mark, also close to another (G511), the mark there is chosen, or the point sought gets its. */
        function click(q) {
          if (q[0] < 0 || q[1] < 0 || q[0] > pic.w || q[1] > pic.h) return; const offer = s.offers && s.offers.list.find((o) => { const m = o.marks[pic.name]; return m && Math.hypot(m[0] - q[0], m[1] - q[1]) <= Math.max(REACH / view().k, o.side ? o.side / 2 : 0); }); if (offer) { look(offer); return; } const hit = near(q); const part = s.part && s.data.parts.find((x) => x.id === s.part);
          if (part) { if (hit) toPart(part, hit.id); return; }
          const fresh = s.point && s.point === s.fresh && !pointOf(s.point).marks[pic.name]; if (hit && hit.id !== s.point && !fresh) { s.point = hit.id; draw(); return; }
          let p0 = pointOf(s.point); if (!p0) { p0 = addPoint(); } p0.marks[pic.name] = q.map((v) => Math.round(v * 10) / 10); changed();
        }
        let down = /** @type {any} */ (null);
        board.addEventListener('pointerdown', (ev) => { if (ev.button) return; down = { x: ev.clientX, y: ev.clientY, box: Object.assign({}, p.box), k: view().k, moved: false }; try { board.setPointerCapture(ev.pointerId); } catch (_e) { /* a made event has no pointer to hold */ } });
        board.addEventListener('pointermove', (ev) => { if (!down) return; const [dx, dy] = [ev.clientX - down.x, ev.clientY - down.y]; if (!down.moved && Math.hypot(dx, dy) < 4) return; down.moved = true; p.box = Object.assign({}, down.box, { x: down.box.x - dx / down.k, y: down.box.y - dy / down.k }); paint(); });
        board.addEventListener('pointerup', (ev) => { const was = down; down = null; if (was && !was.moved) { board.focus({ preventScroll: true }); click(at(ev)); } }); board.addEventListener('pointercancel', () => { down = null; });
        board.addEventListener('wheel', (ev) => { ev.preventDefault(); zoom(ev.deltaY < 0 ? ZOOM : 1 / ZOOM, at(ev)); }, { passive: false });
        board.addEventListener('keydown', (ev) => {
          const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key]; const q = pointOf(s.point); const m = q && q.marks[pic.name];
          if (step) { ev.preventDefault(); const k = ev.shiftKey ? 10 : 1; if (m) { q.marks[pic.name] = [m[0] + step[0] * k, m[1] + step[1] * k]; changed(); } else { p.box.x += step[0] * p.box.w / 20 * k; p.box.y += step[1] * p.box.h / 20 * k; paint(); } }
          else if (ev.key === '+' || ev.key === '=') zoom(ZOOM); else if (ev.key === '-') zoom(1 / ZOOM); else if (ev.key === 'Delete' && m) { ev.preventDefault(); delete q.marks[pic.name]; changed(); } else if (ev.key === 'Enter') { ev.preventDefault(); click([p.box.x + p.box.w / 2, p.box.y + p.box.h / 2]); } else if (ev.key.toLowerCase() === 'n' && !ev.ctrlKey && !ev.metaKey) { addPoint(); draw(); }
        });
        const text = h('span', { class: 'dm-help dm-xs', 'data-photo-model-pane-text': '' });
        const tell = () => { const c = cameraOf(pic.name); text.textContent = [say('pane.marks', { n: i18n.formatNumber(s.data.points.filter((x) => x.marks[pic.name]).length) }), !s.got ? '' : c ? say('pane.px', { px: px(c.px) }) : say('pane.out'), pic.from === 'default' ? say('pane.lens') : ''].filter(Boolean).join(' · '); };
        replace(host_, h('div', { class: 'dm-row-wrap dm-pm-bar' }, basic.select('', s.pics.map((x) => ({ value: x.name, label: x.name })), p.name, (v) => { p.name = v; p.box = null; const o = s.offers && s.offers.now; if (o && o.marks[v]) closeTo(i, v, o); pane(i); }, { 'aria-label': say('pane.pick'), 'data-photo-model-pick': String(i) }),
          basic.button({ label: say('zoom.in'), icon: 'plus', size: 'sm', variant: 'ghost', 'icon-only': true, onClick: () => zoom(ZOOM) }), basic.button({ label: say('zoom.out'), icon: 'minus', size: 'sm', variant: 'ghost', 'icon-only': true, onClick: () => zoom(1 / ZOOM) }),
          text), board);
        board.paint = () => { tell(); paint(); }; board.paint(); requestAnimationFrame(() => { if (alive && board.isConnected) paint(); });
      }

      // ---- the points, the measures and what is plumb
      function addPoint() { const p = { id: nextId(s.data.points, 'p'), name: nextName(s.data.points), floor: false, marks: {} }; s.data.points.push(p); s.point = s.fresh = p.id; s.part = ''; save(); return p; }
      function without(id) { const d = s.data; d.points = d.points.filter((p) => p.id !== id); d.measures = d.measures.filter((m) => m.a !== id && m.b !== id); d.upright = d.upright.filter((m) => m.foot !== id && m.top !== id); for (const x of d.parts) x.points = x.points.filter((p) => p !== id); if (d.origin === id) d.origin = ''; if (d.along === id) d.along = ''; if (s.point === id) s.point = ''; }
      function toPart(part, id) { if (part.points[part.points.length - 1] === id) part.points.pop(); else if (!part.points.includes(id)) part.points.push(id); build(); save(); draw(); }
      const pointOptions = (none) => [{ value: '', label: none }].concat(s.data.points.map((p) => ({ value: p.id, label: p.name })));
      const pointSelect = (label, value, onValue, attrs) => basic.select('', pointOptions('–'), value, onValue, Object.assign({ 'aria-label': label }, attrs));
      /** A field for a length in metres, or empty when `blank` may be. */
      function lengthField(label, value, onValue, o = {}) {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value: value === null || value === undefined ? '' : metres(value), inputmode: 'decimal', placeholder: o.placeholder }, o.attrs))); const [lo, hi] = o.limits || [0.01, 200];
        input.addEventListener('change', () => { const text = String(input.value || '').trim(); if (!text && o.blank) { input.removeAttribute('error'); onValue(null); return; } const v = numberOf(text); if (v >= lo && v <= hi) { input.removeAttribute('error'); onValue(v); } else input.setAttribute('error', say('bad.number', { from: metres(lo), to: metres(hi) })); });
        return input;
      }
      const away = (label, onClick, attrs) => basic.button(Object.assign({ label, icon: 'trash-2', size: 'sm', variant: 'ghost', 'icon-only': true, onClick }, attrs));

      // ---- help with the marking: markers found and corners compared, always proposed first
      /** A proposal nothing speaks against but nothing confirms either, or that was hard to read. */
      const unsure = (o) => !!o.why;
      const picOf = (name) => s.pics.find((x) => x.name === name); const has = (p, pic) => !!p.marks[pic.name];
      /** A picture's grey values at most `side` pixels large, with its lens. */
      async function greyOf(pic, side) { const g = await matcher.greyOf(await blobOf(pic), side); const k = g.w / pic.w; const cam = !s.stale && cameraOf(pic.name); return { k, cam, task: { w: g.w, h: g.h, g: g.g, f: (cam ? cam.f : pic.f) * k, k: cam ? cam.k : 0, trust: pic.trust, lens: pic.lens } }; }
      const small = (m, k) => m.map((v) => v * k - 0.5); const large = (m, k) => m.map((v) => Math.round((v + 0.5) / k * 10) / 10);
      const progress = (key, n, of) => { const e = side.querySelector('[data-photo-model-busy]'); if (e) e.textContent = say(key, { n: i18n.formatNumber(n), of: i18n.formatNumber(of) }); };
      /** One search at a time: what it finds is proposed, what it says is told, and a stopped one leaves nothing. @param {string} busy @param {(stop: AbortSignal) => Promise<{list: any[], told: string[]}>} work */
      async function search(busy, work) {
        if (job) job.abort(); const stop = job = new AbortController(); s.error = ''; s.offers = null; s.told = []; s.busy = busy; drawSide();
        try { const got = await work(stop.signal); if (!alive || job !== stop) return; s.told = got.told; if (got.list.length) { s.offers = { list: got.list, now: null }; s.part = ''; s.point = ''; } } catch (err) { if (job !== stop || !alive || (err && /** @type {any} */ (err).name === 'AbortError')) return; s.error = String((err && /** @type {any} */ (err).message) || err); } finally { if (job === stop) { job = null; s.busy = ''; draw(); } }
      }
      /** Compares the two pictures shown. The left one's marks are sought in the right one, and more corners are proposed. */
      async function suggest() {
        const [a, b] = s.panes.map((p) => picOf(p.name)); if (!a || !b || a === b) { s.error = say('offer.two'); drawSide(); return; }
        await search('match', async (stop) => {
          const ga = await greyOf(a); const gb = await greyOf(b); if (stop.aborted) return { list: [], told: [] };
          const got = await matcher.match({ a: ga.task, b: gb.task, marks: s.data.points.filter((p) => has(p, a) && !has(p, b)).map((p) => ({ id: p.id, at: small(p.marks[a.name], ga.k) })), taken: s.data.points.filter((p) => has(p, a) && has(p, b)).map((p) => small(p.marks[a.name], ga.k)), cameras: ga.cam && gb.cam ? [ga.cam, gb.cam] : undefined }, stop);
          return { list: got.found.map((o) => ({ id: o.id, marks: { [a.name]: large(o.a, ga.k), [b.name]: large(o.b, gb.k) }, why: 'two' })), told: got.found.length ? [] : [say('offer.none')] };
        });
      }
      /** Follows corners through all the pictures, the person's own marks too. */
      async function suggestAll() {
        const pics = s.pics.slice(0, matcher.MOST);
        await search('tracks', async (stop) => {
          const grey = []; for (const p of pics) { grey.push(await greyOf(p, pics.length > matcher.LARGE ? 1200 : matcher.SIDE)); if (stop.aborted) return { list: [], told: [] }; }
          const own = s.data.points.filter((p) => !p.marker && pics.some((x) => has(p, x))).map((p) => ({ id: p.id, at: Object.fromEntries(pics.map((x, i) => [i, p.marks[x.name] && small(p.marks[x.name], grey[i].k)]).filter((x) => x[1])) }));
          const got = await matcher.tracks({ pictures: grey.map((g) => g.task), marks: own }, stop, (n, of) => progress('tracks.at', n, of));
          const list = got.found.map((o) => ({ id: o.id, marks: Object.fromEntries(Object.entries(o.at).map(([i, m]) => [pics[i].name, large(m, grey[i].k)])), why: o.why })); const apart = pics.filter((_, i) => got.out.includes(i) || !got.linked.some((x) => x.includes(i))).map((p) => p.name);
          return { list, told: [list.length ? '' : say('offer.none'), list.length && !got.tried ? say('told.untried') : '', list.length && apart.length ? say('told.apart', { names: apart.join(', ') }) : '', s.pics.length > pics.length ? say('told.first', { n: i18n.formatNumber(pics.length) }) : ''].filter(Boolean) };
        });
      }
      /** Looks for printed markers in all the pictures. */
      async function findMarkers() {
        const pics = s.pics.slice();
        await search('markers', async (stop) => {
          const got = await markers.find(pics.length, async (i) => matcher.greyOf(await blobOf(pics[i]), markers.SIDE), { signal: stop, progress: (n) => progress('markers.at', n, pics.length) }); const known = new Map(markersOf(s.data.points).map((m) => [m.id, m])); const by = new Map(); const twice = [];
          got.forEach((g, i) => { for (const id of g.twice) twice.push(say('told.twice', { id, name: pics[i].name })); for (const m of g.found) { const was = known.get(m.id); if (was && was.corners.every((c) => c && has(c, pics[i]))) continue; if (!by.has(m.id)) by.set(m.id, { id: null, marker: m.id, marks: {}, quads: {}, side: 0, why: '' }); const o = by.get(m.id); const q = m.corners.map((c) => c.map((v) => Math.round(v * 100) / 100)); o.quads[pics[i].name] = q; o.marks[pics[i].name] = [0, 1].map((k) => (q[0][k] + q[1][k] + q[2][k] + q[3][k]) / 4); o.side = Math.max(o.side, m.side); if (m.wrong || m.small) o.why = m.wrong ? 'mended' : 'small'; } });
          const alone = Array.from(by.values()).filter((o) => !known.has(o.marker) && Object.keys(o.marks).length < 2); for (const o of alone) by.delete(o.marker); const list = Array.from(by.values()).sort((a, b) => a.marker - b.marker);
          return { list, told: [list.length ? '' : say(known.size ? 'told.nomore' : 'told.nomarkers'), ...twice, alone.length ? say('told.alone', { ids: alone.map((o) => o.marker).sort((a, b) => a - b).join(', ') }) : ''].filter(Boolean) };
        });
      }
      async function blobOf(pic) { const file = (await dsFiles.read(s.id, pic.name, 'original')) || await dsFiles.read(s.id, pic.name, 'preview'); return new Blob([file.bytes], { type: file.type }); }
      /** The sheets of markers as a PDF; their size becomes the size expected while no marker has been taken in. */
      async function printSheets() {
        const files = ctx.services.files; const sheet = sheets.SHEETS[s.sheet]; files.download(await sheets.pdf(s.count, s.sheet, say('sheet.title')), files.safeName(say('sheet.file', { mm: sheet.side }), 'pdf')); if (!alive) return;
        if (!markersOf(s.data.points).length) { s.data.markers.side = sheet.side / 1000; save(); } drawSide();
      }
      /** A picture shown close to a proposal. */
      function closeTo(i, name, o) { const pic = picOf(name); const [x, y] = o.marks[name]; const w = o.side ? Math.min(pic.w, o.side * 4) : pic.w / 6; const hgt = w * pic.h / pic.w; s.panes[i] = Object.assign(s.panes[i], { name, box: { x: x - w / 2, y: y - hgt / 2, w, h: hgt } }); }
      /** Both pictures close to a proposal: those shown when it is in them, else the first that have it. */
      function look(o) { s.offers.now = o; const names = Object.keys(o.marks); const [a, b] = s.panes.map((p) => p.name); const left = o.marks[a] ? a : names.find((n) => n !== b) || names[0]; const right = o.marks[b] && b !== left ? b : names.find((n) => n !== left); closeTo(0, left, o); if (right) closeTo(1, right, o); draw(); }
      /** Takes proposals or refuses them, and goes on to the next. @param {any[]} list @param {boolean} yes */
      function judge(list, yes) {
        const f = s.offers; const at = Math.max(0, f.list.indexOf(list[0])); if (yes) for (const o of list) take1(o);
        f.list = f.list.filter((o) => !list.includes(o)); f.now = null; s.point = ''; if (!f.list.length) { s.offers = null; for (const p of s.panes) p.box = null; } if (yes) { edits++; s.stale = !!s.got; build(); save(); } if (s.offers && list.length === 1) look(f.list[Math.min(at, f.list.length - 1)]); else draw();
      }
      function take1(o) {
        if (!o.marker) { let p = o.id && pointOf(o.id); if (!p) { p = addPoint(); Object.assign(p.marks, o.marks); } else for (const [n, m] of Object.entries(o.marks)) if (!p.marks[n]) p.marks[n] = m; return; }
        for (let i = 0; i < 4; i++) { let p = s.data.points.find((x) => x.marker && x.marker.id === o.marker && x.marker.corner === i); if (!p) { p = addPoint(); p.name = `${o.marker}:${i + 1}`; p.marker = { id: o.marker, corner: i }; } for (const [n, q] of Object.entries(o.quads)) if (!p.marks[n]) p.marks[n] = q[i]; }
      }
      /** The proposal looked at in each picture that has it. */
      function crops(o) {
        return h('div', { class: 'dm-pm-crops' }, Object.entries(o.marks).map(([name, m]) => { const pic = picOf(name); const w = o.side ? o.side * 2 : Math.max(pic.w, pic.h) / 24; const at = svg('svg', { viewBox: `${m[0] - w / 2} ${m[1] - w / 2} ${w} ${w}`, 'aria-hidden': 'true' }, svg('image', { href: pic.url, x: 0, y: 0, width: pic.w, height: pic.h })); const q = o.quads && o.quads[name]; at.append(svg('path', { class: 'dm-pm-offer dm-pm-on', 'stroke-width': w / 60, d: q ? `M${q.map((c) => c.join(' ')).join('L')}Z` : `M${m[0] - w / 5} ${m[1]}h${w / 2.5}M${m[0]} ${m[1] - w / 5}v${w / 2.5}` }));
          return h('button', { type: 'button', class: 'dm-pm-crop', 'data-tip': name, 'aria-label': say('offer.crop', { name }), 'data-photo-model-crop': name, onclick: () => { closeTo(1, name, o); draw(); } }, at); }));
      }
      function drawOffers() {
        const f = s.offers; if (!f) return null; const o = f.now; const i = f.list.indexOf(o); const n = i18n.formatNumber(f.list.length); const sure = f.list.filter((x) => !unsure(x)); const some = sure.length && sure.length < f.list.length; const marker = !!f.list[0].marker;
        return h('div', { class: 'dm-stack-sm', 'data-photo-model-offers': String(f.list.length) }, h('p', { class: 'dm-small', role: 'status', text: o ? say(o.marker ? 'offer.marker' : o.id ? 'offer.mark' : 'offer.at', { n: i18n.formatNumber(i + 1), of: n, name: o.id ? nameOf(o.id) : '', id: o.marker, photos: i18n.formatNumber(Object.keys(o.marks).length) }) : say(marker ? 'offer.markers' : some ? 'offer.n.mixed' : sure.length ? 'offer.n' : 'offer.n.unsure', { n: i18n.formatNumber(f.list.length) }) }),
          !o && sure.length < f.list.length ? h('p', { class: 'dm-small dm-pm-warn', 'data-photo-model-unsure': String(f.list.length - sure.length), text: say('offer.unsure', { n: i18n.formatNumber(f.list.length - sure.length) }) }) : null, o && o.why ? h('p', { class: 'dm-small dm-pm-warn', 'data-photo-model-unsure': o.why, text: say('unsure.' + o.why) }) : null, o ? crops(o) : null,
          o ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: say('offer.yes'), icon: 'check', size: 'sm', title: say('offer.yes.tip'), 'data-photo-model-offer-yes': '', onClick: () => judge([o], true) }), basic.button({ label: say('offer.no'), icon: 'x', size: 'sm', title: say('offer.no.tip'), 'data-photo-model-offer-no': '', onClick: () => judge([o], false) })) : basic.button({ label: say('offer.review'), icon: 'eye', size: 'sm', title: say('offer.review.tip'), 'data-photo-model-offer-review': '', onClick: () => look(f.list[0]) }),
          h('div', { class: 'dm-row-wrap' }, sure.length ? basic.button({ label: say(some ? 'offer.sure' : 'offer.all', { n: i18n.formatNumber(sure.length) }), size: 'sm', variant: 'ghost', title: say(some ? 'offer.sure.tip' : 'offer.all.tip'), [some ? 'data-photo-model-offer-sure' : 'data-photo-model-offer-all']: '', onClick: () => judge(sure, true) }) : null, basic.button({ label: say('offer.drop'), size: 'sm', variant: 'ghost', title: say('offer.drop.tip'), 'data-photo-model-offer-drop': '', onClick: () => judge(f.list.slice(), false) })));
      }
      function drawAuto() {
        const off = !!s.busy || s.pics.length < 2; const go = (key, look1, attr, work) => basic.button({ label: say(key), ...look1, size: 'sm', title: say(key + '.tip'), disabled: off, [attr]: '', onClick: () => { work().catch(say_); } }); const busy = ['match', 'tracks', 'markers'].includes(s.busy);
        const mmField = lengthField(say('markers.side'), s.data.markers.side * 1000, (v) => { s.data.markers.side = v / 1000; changed(); }, { limits: [20, 2000], attrs: { title: say('markers.side.tip'), 'data-photo-model-marker-side': '' } });
        return section('auto', false, help('auto.help'), h('div', { class: 'dm-row-wrap' }, go('markers', { icon: 'qr-code' }, 'data-photo-model-markers', findMarkers), go('tracks', { icon: 'images' }, 'data-photo-model-tracks', suggestAll), go('offer', { icon: 'columns-3' }, 'data-photo-model-offer', suggest), busy ? basic.button({ title: t('tip.stop'), label: t('common.cancel'), size: 'sm', variant: 'ghost', 'data-photo-model-stop': '', onClick: () => { if (job) job.abort(); } }) : null), matcher.secondsFor(s.pics.length) > 45 ? h('p', { class: 'dm-help dm-xs', 'data-photo-model-time': '', text: say('tracks.time', { n: i18n.formatNumber(Math.min(s.pics.length, matcher.MOST)), m: Math.ceil(matcher.secondsFor(s.pics.length) / 60) }) }) : null, s.told.length ? h('div', { class: 'dm-stack-xs', role: 'status', 'data-photo-model-told': '' }, s.told.map((x) => h('p', { class: 'dm-small', text: x }))) : null, drawOffers(),
          h('div', { class: 'dm-row-wrap dm-pm-fields' }, mmField), help('sheet.help'), h('div', { class: 'dm-row-wrap dm-pm-fields' }, basic.select(say('sheet.kind'), Object.entries(sheets.SHEETS).map(([k, x]) => ({ value: k, label: say('sheet.' + k, { mm: x.side }) })), s.sheet, (v) => { s.sheet = v; }, { 'data-photo-model-sheet': '' }), basic.select(say('sheet.count'), [6, 12, 24, 48].map((v) => ({ value: String(v), label: i18n.formatNumber(v) })), String(s.count), (v) => { s.count = Number(v); })), basic.button({ label: say('sheet'), icon: 'download', size: 'sm', title: say('sheet.tip'), 'data-photo-model-print': '', onClick: () => { printSheets().catch(say_); } }));
      }

      // ---- the solution
      async function solve() {
        if (job) job.abort(); const mine = job = new AbortController(); const before = edits; const { names, task } = taskOf(s.data, s.pics); s.busy = 'solve'; s.error = ''; drawSide();
        try {
          const got = await solver.solve(task, mine.signal); if (!alive || job !== mine) return; s.got = got; s.names = names; s.stale = edits !== before; s.data.solved = true;
        } catch (err) { if (job !== mine || !alive) return; s.got = null; const code = /** @type {any} */ (err).code; s.error = code === 'shared' || code === 'start' ? say('err.' + code) : String((err && /** @type {any} */ (err).message) || err); }
        job = null; s.busy = ''; build(); save(); draw();
      }
      function build() { s.finds = s.got && s.data.parts.length ? parts.build(s.data.parts, s.got, s.data) : null; }
      /** The height of the photos' zero above the storey: the first room's floor lies on it. */
      const lift = () => { const f = s.finds; const x = f && (f.slabs[0] || f.walls[0]); return x ? -(x.top === undefined ? x.base : x.top) : 0; };
      const placeNow = () => Object.assign({}, s.data.place, { z: lift() });
      /** The steps of the parts now. */
      function stepsNow() {
        const d = new Date(); const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, '0')).join('-'); const meta = (store.get().datasets || []).find((x) => x.id === s.id); const name = meta ? meta.name : say('title');
        const mark = s.data.mark ? { name: t('model.plan.parts.mark.name', { name }), status: t('model.plan.parts.mark.status'), description: say('mark.why', { name, px: px(s.got.px) }), date: day } : null;
        return parts.steps(s.finds, { storey: s.data.storey, place: placeNow(), names: Object.fromEntries(['wall', 'slab', 'roof', 'door', 'window', 'opening'].map((k) => [k, say('name.' + k)])), status: s.data.existing ? 'EXISTING' : null, mark });
      }
      async function add() {
        const steps = stepsNow(); const out = host.add(steps, 'photos'); if (out.refused) { s.error = t('model.plan.parts.refused', { error: out.refused.error }); drawSide(); return; }
        ctx.ui.toast.show(t('model.plan.parts.added', { n: i18n.formatNumber(out.added) }), { kind: 'ok' }); await flush(); finish(true);
      }
      /** A photo's solved camera in the model's own coordinates. */
      function cameraIn(name) {
        const cam = cameraOf(name); if (!cam) return null; const p = placeNow(); const frame = olStorey.frameOf(host.planOf(s.data.storey)); const v = solver.placementOf(cam); const w = olStorey.toWorld(frame, parts.placer(p)([v.x, v.y]), v.z + p.z);
        return { x: w[0], y: w[1], z: w[2], heading: (v.heading - p.angle - frame.angle * 180 / Math.PI + 720) % 360, tilt: v.tilt, roll: v.roll, fov: v.fov };
      }
      async function compare() { const name = cameraOf(s.panes[0].name) ? s.panes[0].name : s.names[s.got.cameras.findIndex(Boolean)]; const cam = cameraIn(name); if (!cam) return; await flush(); store.set({ photoPending: { modelId: ds.id, solved: { imagesId: s.id, name, storey: s.data.storey, camera: cam } } }); finish(true); shell.activate('kontrollera'); }

      // ---- the steps beside the pictures
      const section = (key, closed, ...body) => { const c = collapsible.create({ heading: say('step.' + key), closed: folds.has(key) ? folds.get(key) : closed, attrs: { 'data-photo-model-step': key } }, h('div', { class: 'dm-stack-sm' }, ...body)); c.addEventListener('toggle', (ev) => { const d = /** @type {any} */ (ev.target); if (d && d.open !== undefined) folds.set(key, !d.open); }, true); return c; };
      const help = (key, params) => h('p', { class: 'dm-help dm-xs', text: say(key, params) });
      function drawPictures() {
        const list = collections();
        return section('pictures', false, basic.select(say('collection.pick'), [{ value: '', label: say('collection.none') }].concat(list.map((d) => ({ value: d.id, label: d.name }))), s.id, (v) => { choose(v).catch(say_); }, { 'data-photo-model-collection': '' }),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: say('pick'), icon: 'folder-open', size: 'sm', title: say('pick.tip'), 'data-photo-model-files': '', disabled: !!s.busy, onClick: () => pick().catch(say_) }), s.busy === 'film' ? basic.button({ title: t('tip.stop'), label: t('common.cancel'), size: 'sm', variant: 'ghost', onClick: () => { if (job) job.abort(); } }) : null),
          help('pictures.help'));
      }
      function drawPoints() {
        const active = pointOf(s.point); const rows = s.data.points.filter((p) => !p.marker).map((p) => {
          const x = solvedOf(p.id); const n = Object.keys(p.marks).length; const say2 = [say('point.in', { n: i18n.formatNumber(n) }), x ? say('point.px', { px: px(x.px) }) : s.got && n > 1 ? say('point.out') : '', x && x.sigma ? say('point.mm', { mm: mm(x.sigma) }) : ''].filter(Boolean).join(' · ');
          return h('button', { class: 'dm-list-item', type: 'button', 'aria-current': p.id === s.point ? 'true' : null, 'data-photo-model-point': p.id, onclick: () => { const part = s.part && s.data.parts.find((y) => y.id === s.part); if (part) { toPart(part, p.id); return; } s.point = s.point === p.id ? '' : p.id; draw(); } }, h('span', { class: 'dm-list-main' }, h('span', { text: p.name }), h('span', { class: 'dm-list-sub', text: say2 })));
        });
        const groups = markersOf(s.data.points).map((m) => { const c = m.corners.filter(Boolean); const x = c.map((p) => solvedOf(p.id)).filter(Boolean); const on = !!(active && active.marker && active.marker.id === m.id);
          return h('button', { class: 'dm-list-item', type: 'button', 'aria-current': on ? 'true' : null, 'data-photo-model-marker': String(m.id), onclick: () => { s.part = ''; s.point = on ? '' : c[0].id; draw(); } }, h('span', { class: 'dm-list-main' }, h('span', { text: say('marker.name', { id: m.id }) }), h('span', { class: 'dm-list-sub', text: [say('point.in', { n: i18n.formatNumber(Object.keys(c[0].marks).length) }), x.length ? say('point.px', { px: px(Math.max(...x.map((p) => p.px))) }) : s.got ? say('point.out') : ''].filter(Boolean).join(' · ') }))); });
        const marked = active && active.marker ? s.data.points.filter((p) => p.marker && p.marker.id === active.marker.id) : active ? [active] : [];
        const name = active && !active.marker ? /** @type {any} */ (h('dm-input', { label: say('point.name'), value: active.name, 'data-photo-model-name': '' })) : null; if (name) name.addEventListener('change', () => { const v = String(name.value || '').trim().slice(0, 40); if (v) { active.name = v; save(); draw(); } });
        const floor = active ? /** @type {any} */ (h('dm-switch', { label: say('point.floor'), title: say('point.floor.tip'), 'data-photo-model-floor': '' })) : null; if (floor) { floor.checked = !!active.floor; floor.addEventListener('change', () => { for (const p of marked) p.floor = !!floor.checked; changed(); }); }
        return section('points', false, help(s.part ? 'points.help.part' : 'points.help'), rows.length + groups.length ? h('div', { class: 'dm-list dm-list-scroll' }, rows, groups) : null, active ? h('div', { class: 'dm-stack-sm' }, name, floor) : null,
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: say('point.add'), icon: 'plus', size: 'sm', title: say('point.add.tip'), 'data-photo-model-add-point': '', onClick: () => { addPoint(); draw(); } }), active ? basic.button({ title: t('tip.pm.drop'), label: say('point.drop', { name: active.marker ? say('marker.name', { id: active.marker.id }) : active.name }), icon: 'trash-2', size: 'sm', variant: 'ghost', 'data-photo-model-drop-point': '', onClick: () => { for (const p of marked) without(p.id); changed(); } }) : null));
      }
      function drawMeasures() {
        const d = s.data; const checks = (s.got && !s.stale && s.got.measures) || []; let k = 0; const rows = d.measures.map((m, i) => { const whole = m.a && m.b && m.a !== m.b && m.length > 0; const got = whole ? checks[k++] : null; return h('div', { class: 'dm-stack-xs', 'data-photo-model-measure': String(i) }, h('div', { class: 'dm-row-wrap' }, pointSelect(say('measure.a'), m.a, (v) => { m.a = v; changed(); }), pointSelect(say('measure.b'), m.b, (v) => { m.b = v; changed(); }), lengthField('', m.length, (v) => { m.length = v; changed(); }, { placeholder: say('measure.m'), attrs: { 'aria-label': say('measure.length'), 'data-photo-model-length': '' } }), away(say('measure.drop'), () => { d.measures.splice(i, 1); changed(); })),
          h('span', { class: 'dm-help dm-xs', 'data-photo-model-error': '', text: !i ? say('measure.scale') : got && got.error !== null ? say('measure.check', { m: metres(got.solved), mm: (got.error > 0 ? '+' : '') + mm(got.error) }) : say('measure.is.check') })); });
        const plumb = d.upright.map((x, i) => h('div', { class: 'dm-row-wrap', 'data-photo-model-plumb': String(i) }, pointSelect(say('plumb.foot'), x.foot, (v) => { x.foot = v; changed(); }), h('span', { class: 'dm-help dm-xs', text: say('plumb.under') }), pointSelect(say('plumb.top'), x.top, (v) => { x.top = v; changed(); }), away(say('plumb.drop'), () => { d.upright.splice(i, 1); changed(); })));
        return section('measures', false, help('measures.help'), ...rows, markersOf(d.points).length ? h('p', { class: 'dm-help dm-xs', 'data-photo-model-marker-scale': '', text: say(d.measures.some((m) => m.a && m.b && m.a !== m.b && m.length > 0) ? 'markers.check' : 'markers.scale', { mm: mm(d.markers.side) }) }) : null, basic.button({ label: say('measure.add'), icon: 'ruler', size: 'sm', title: say('measure.add.tip'), 'data-photo-model-add-measure': '', onClick: () => { d.measures.push({ a: '', b: '', length: null }); save(); drawSide(); } }), help('plumb.help'), ...plumb, basic.button({ label: say('plumb.add'), icon: 'plus', size: 'sm', title: say('plumb.add.tip'), 'data-photo-model-add-plumb': '', onClick: () => { d.upright.push({ foot: '', top: '' }); save(); drawSide(); } }));
      }
      function drawSolve() {
        const g = s.got; const worst = g && g.worst ? solvedOf(g.worst) : null; const out = g ? g.cameras.filter((c) => !c).length : 0;
        const told = !g ? null : h('div', { class: 'dm-stack-xs', role: 'status', 'data-photo-model-result': String(g.px.toFixed(2)) }, s.stale ? h('p', { class: 'dm-small dm-pm-warn', text: say('stale') }) : null, h('p', { class: 'dm-small', text: say('result', { n: i18n.formatNumber(g.points.filter((p) => p.at).length), photos: i18n.formatNumber(g.cameras.length - out), px: px(g.px) }) }),
          worst ? h('p', { class: 'dm-small', 'data-photo-model-worst': worst.id }, h('span', { text: say(worst.most > g.wide * 2 ? 'worst.bad' : 'worst', { name: nameOf(worst.id), picture: s.names[worst.picture], px: px(worst.most) }) }), ' ', basic.button({ title: t('tip.pm.worst'), label: say('worst.show'), size: 'sm', variant: 'ghost', onClick: () => { s.point = worst.id; s.part = ''; const pic = s.names[worst.picture]; const m = (pointOf(worst.id) || { marks: {} }).marks[pic]; const p = s.pics.find((x) => x.name === pic); if (m && p) s.panes[0] = { name: pic, box: { x: m[0] - p.w / 12, y: m[1] - p.h / 12, w: p.w / 6, h: p.h / 6 } }; draw(); } })) : null,
          out ? h('p', { class: 'dm-small dm-pm-warn', text: say('out', { n: i18n.formatNumber(out), names: s.names.filter((_, i) => !g.cameras[i]).join(', ') }) }) : null, g.scale ? null : h('p', { class: 'dm-small dm-pm-warn', 'data-photo-model-noscale': '', text: say('noscale') }), drawMarkerCheck(), g.up === 'pictures' ? h('p', { class: 'dm-small dm-pm-warn', text: say('noup') }) : null);
        return h('div', { class: 'dm-stack-sm', 'data-photo-model-solve': '' }, s.busy ? h('p', { class: 'dm-small', role: 'status', 'data-photo-model-busy': s.busy, text: say('busy.' + s.busy) }) : null, s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-photo-model-fault': '', text: s.error }) : null, basic.button({ label: say('solve'), icon: 'play', title: say('solve.tip'), variant: s.got && !s.stale ? 'default' : 'primary', disabled: !!s.busy || s.data.points.length < 5, 'data-photo-model-solve-do': '', onClick: () => { solve().catch(say_); } }), told);
      }
      /** What the markers say of the scale, or against it. */
      function drawMarkerCheck() {
        const c = !s.stale && s.got.scale ? markerCheck(s.data, s.got) : null; if (!c) return null; const own = s.got.measures.length && !s.got.measures[0].check && s.data.measures.some((m) => m.a === s.got.measures[0].a && m.b === s.got.measures[0].b); const pct = (v) => i18n.formatNumber(Math.abs(v) * 100, { maximumFractionDigits: 1 }); const off = own && Math.abs(c.mean - 1) > 0.02;
        return h('div', { class: 'dm-stack-xs', 'data-photo-model-marker-check': own ? 'check' : 'scale' }, h('p', { class: 'dm-small' + (off ? ' dm-pm-warn' : ''), text: own ? say(off ? 'check.off' : 'check.ok', { pct: pct(c.mean - 1) }) : say('check.scale', { n: i18n.formatNumber(c.n), pct: pct(c.most) }) }), c.odd.length ? h('p', { class: 'dm-small dm-pm-warn', 'data-photo-model-odd': c.odd.join(' '), text: say('check.odd', { ids: c.odd.join(', ') }) }) : null);
      }
      function drawParts() {
        const d = s.data; const f = s.finds; const more = (x) => {
          const wall = x.kind === 'room' || x.kind === 'wall'; const out = [];
          if (wall) out.push(lengthField(say('part.thickness'), x.thickness || d.thickness, (v) => { x.thickness = v; build(); save(); draw(); }, { limits: parts.LIMITS.thickness }), lengthField(say('part.height'), x.height || null, (v) => { x.height = v || undefined; build(); save(); draw(); }, { blank: true, placeholder: say('part.height.auto'), limits: parts.LIMITS.height }), basic.select(say('part.face'), ['', ...(x.kind === 'room' ? ['outside', 'inside'] : ['right', 'left'])].map((v) => ({ value: v, label: say('face.' + (v || 'auto')) })), x.face || '', (v) => { x.face = v; build(); save(); draw(); }, { title: say('part.face.tip'), 'data-photo-model-face': '' }));
          if (x.kind === 'roof') out.push(basic.select(say('part.shape'), SHAPES.map((v) => ({ value: v, label: say('shape.' + (v || 'auto')) })), x.shape || '', (v) => { x.shape = v; build(); save(); draw(); }, { 'data-photo-model-shape': '' }), basic.select(say('part.side'), ['', 'under'].map((v) => ({ value: v, label: say('side.' + (v || 'top')) })), x.side || '', (v) => { x.side = v; build(); save(); draw(); }, { title: say('part.side.tip') }));
          return h('div', { class: 'dm-row-wrap dm-pm-fields' }, out);
        };
        const rows = d.parts.map((x) => {
          const on = x.id === s.part; const why = f && f.problems.find((p) => p.id === x.id); const mine = f ? ['walls', 'slabs', 'openings', 'roofs'].flatMap((k) => f[k].filter((y) => y.part === x.id).map((y) => Object.assign({ list: k }, y))) : []; const off = Math.max(0, ...mine.map((y) => y.off)); const m = mine[0]; const slabOff = mine.some((y) => y.list === 'slabs' && !parts.level(y, placeNow()));
          const facts = m ? [m.list === 'walls' ? say('fact.wall', { n: i18n.formatNumber(mine.filter((y) => y.list === 'walls').length), h: metres(m.height) }) + (m.measured ? '' : ' ' + say('fact.assumed')) : m.list === 'openings' ? say('fact.opening', { w: metres(m.width), h: metres(m.height), sill: metres(m.sill + lift()) }) : m.list === 'roofs' ? say('fact.roof', { shape: say('shape.' + m.shape), pitch: px(m.pitch || 0) }) + (m.mirrored ? ' ' + say('fact.mirrored') : '') : '', say('fact.off', { mm: mm(off) }), slabOff ? say('fact.slab') : ''].filter(Boolean).join(' · ') : '';
          return h('div', { class: 'dm-stack-xs dm-pm-part', 'data-photo-model-part': x.id }, h('div', { class: 'dm-row-wrap' }, h('button', { class: 'dm-list-item', type: 'button', 'aria-current': on ? 'true' : null, onclick: () => { s.part = on ? '' : x.id; s.point = ''; draw(); } }, h('span', { class: 'dm-list-main' }, h('span', { text: say('kind.' + x.kind) + ': ' + (x.points.map(nameOf).join(', ') || say('part.empty')) }), why ? h('span', { class: 'dm-list-sub dm-error', 'data-photo-model-why': why.why, text: say('why.' + why.why) }) : facts ? h('span', { class: 'dm-list-sub', text: facts }) : null)), away(say('part.drop'), () => { d.parts = d.parts.filter((y) => y !== x); if (on) s.part = ''; build(); save(); draw(); })), on ? h('p', { class: 'dm-help dm-xs', text: say('part.help.' + x.kind) }) : null, on ? more(x) : null);
        });
        const kind = basic.select('', [{ value: '', label: say('part.add') }].concat(Object.keys(parts.KINDS).map((k) => ({ value: k, label: say('kind.' + k) }))), '', (v) => { if (!v) return; const x = { id: nextId(d.parts, 'd'), kind: v, points: [] }; d.parts.push(x); s.part = x.id; s.point = ''; build(); save(); draw(); }, { 'aria-label': say('part.add'), 'data-photo-model-add-part': '' });
        return section('parts', !s.got && !d.parts.length, help('parts.help'), ...rows, kind);
      }
      function drawPlace() {
        const d = s.data; const sw = (key, attrs) => { const e = /** @type {any} */ (h('dm-switch', Object.assign({ label: say(key), title: say(key + '.tip') }, attrs))); e.checked = !!d[key]; e.addEventListener('change', () => { d[key] = !!e.checked; save(); }); return e; }; const made = s.finds && ['walls', 'slabs', 'openings', 'roofs'].some((k) => s.finds[k].length); const ready = made && s.got && s.got.scale && !s.stale && !s.busy && d.storey;
        // What is taken when nothing is chosen, by the point's name, as taskOf takes it; an axis has no way toward its own start (G513).
        const floor = d.points.filter((p) => p.floor); const start = d.origin || (floor[0] || {}).id; const auto = (key, p, none) => (p ? say(key, { name: p.name }) : say(none));
        const num = (label, key, attrs) => lengthField(label, d.place[key], (v) => { d.place[key] = v; build(); save(); draw(); }, { limits: [-100000, 100000], attrs });
        return section('place', !made, help('place.help'), basic.select(say('storey'), host.storeys().map((k) => ({ value: k, label: k })), d.storey, (v) => { d.storey = v; save(); drawSide(); }, { 'data-photo-model-storey': '' }),
          h('div', { class: 'dm-row-wrap dm-pm-fields' }, basic.select(say('origin'), pointOptions(auto('origin.auto', floor[0], 'origin.lowest')), d.origin, (v) => { d.origin = v; if (d.along === v) d.along = ''; changed(); }, { 'data-photo-model-origin': '' }), basic.select(say('along'), pointOptions(auto('along.auto', d.origin ? null : floor[1], 'along.far')).filter((x) => !x.value || x.value !== start), d.along === start ? '' : d.along, (v) => { d.along = v; changed(); }, { title: say('along.tip'), 'data-photo-model-along': '' }), num(say('place.x'), 'x', { 'data-photo-model-x': '' }), num(say('place.y'), 'y'), num(say('place.angle'), 'angle')),
          sw('existing'), sw('mark', { 'data-photo-model-marked': '' }),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('model.plan.parts.add'), icon: 'plus', variant: ready ? 'primary' : 'default', title: say(!made ? 'add.none' : s.got && !s.got.scale ? 'noscale' : s.stale ? 'stale' : 'add.tip'), disabled: !ready, 'data-photo-model-add': '', onClick: () => add().catch(say_) }), basic.button({ label: say('compare'), icon: 'image', size: 'sm', title: say('compare.tip'), disabled: !(s.got && s.got.scale && !s.stale), 'data-photo-model-compare': '', onClick: () => compare().catch(say_) })));
      }
      function drawSide() { if (!alive) return; const top = side.scrollTop; const fields = () => Array.from(/** @type {NodeListOf<HTMLElement>} */ (side.querySelectorAll('input, select, button, summary'))); const at = fields().indexOf(/** @type {any} */ (document.activeElement)); replace(side, drawPictures(), s.id && read === s.id ? [drawAuto(), drawPoints(), drawMeasures(), drawSolve(), drawParts(), drawPlace()] : drawSolveNote()); side.scrollTop = top; const next = at >= 0 && !side.contains(document.activeElement) && fields()[at]; if (next) next.focus({ preventScroll: true }); }
      const drawSolveNote = () => h('div', { class: 'dm-stack-sm' }, s.busy ? h('p', { class: 'dm-small', role: 'status', 'data-photo-model-busy': s.busy, text: say('busy.' + s.busy) }) : null, s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-photo-model-fault': '', text: s.error }) : null);
      /** The pictures keep their elements while only the marks change, so that a dragged or focused one stays. */
      function draw() { if (!alive) return; for (const i of [0, 1]) { const b = boardOf[i]; const kept = b && b.isConnected && b.getAttribute('data-photo-model-board') === s.panes[i].name && document.activeElement === b; if (kept) { b.paint(); continue; } pane(i); } drawSide(); }

      draw(); const marked = (await datasets.list()).filter((d) => d.kind === 'images' && d.photoPoints); const latest = marked.find((d) => d.photoPoints.model === ds.id); const left = await idb.getSetting(draft, null);
      if (left && collections().some((d) => d.id === left.id)) choose(left.id, left.data).catch(say_); else if (latest) choose(latest.id).catch(say_);
      const panel = { state: s, el, choose, take, suggest, suggestAll, findMarkers, printSheets, redraw: draw, solve, stepsNow, cameraIn, add, compare, close: () => finish(false), get board() { return boardOf; } }; if (options.onPanel) options.onPanel(panel);
      try { return await overlays.dialog.open({ title: say('title.of', { name: ds.name }), size: 'xl', body: (done) => { finish = done; return el; }, actions: [{ label: t('common.close'), value: false }] }); } finally { alive = false; if (job) job.abort(); await flush(); }
    }
    return { open, dataOf, taskOf, nextName, markersOf, markerCheck, FORM };
  });
})();
