// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands that digitise an older Swedish plan (B-404): create_placed_scan puts a scanned map sheet in its place with pairs of points
 * (P-2849, data/plan-scan), find_scan_areas finds the areas of a placed sheet by its lines or by the legend the person has pointed out
 * (P-2850, data/plan-proposals, data/op-digitise), and read_provisions reads the old provisions with those of today they may be
 * (P-2851, data/plan-reading). The last two leave proposals in the plan's working notes and nothing in the plan: a person compares
 * each with the original in the plan's own view and takes it or leaves it, and only that puts it in the plan, with how it was found.
 * The modules load with their group the first time a command needs them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-scans', ['data/datasets'], (datasets) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p); const say = (/** @type {string} */ k, /** @type {any} */ p) => t('commands.scan.' + k, p);
    const MOST = 200; const round = (/** @type {number} */ v, d = 100) => Math.round(v * d) / d;

    /** @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>}} own */
    function add({ define, dataset }) {
      const kit = () => D.ensure(['recipes', 'plan', 'bearbeta', 'raster', 'ai'], () => ({ scan: D.require('data/plan-scan'), work: D.require('data/plan-work'), underlays: D.require('data/underlays'), proposals: D.require('data/plan-proposals'), digitise: D.require('data/op-digitise'), reading: D.require('data/plan-reading'), tools: D.require('ai/plan-tools') }));
      /** The Swedish plan asked for, with its facts and grid. @param {any} k @param {string} ref */
      async function planOf(k, ref) {
        const d = await dataset(ref); if (d.kind !== 'plan') throw new Error(t('commands.err.plan', { name: d.name })); const info = (await datasets.ensureOpen(d.id)).meta.plan || {};
        if (info.land && info.land !== 'SE') throw new Error(say('err.land', { name: d.name })); return { d, info, comprehensive: info.slag === 'oversiktsplan', crs: k.tools.crsOf(info) };
      }
      /** A sheet of a dataset: its kind, file and page. @param {any} k @param {any} d @param {any} a */
      async function sheetOf(k, d, a) {
        const kind = (k.scan.candidates([d])[0] || {}).kind; if (!kind) throw new Error(say('err.sheet', { name: d.name })); const files = await k.underlays.filesOf(d, kind);
        const file = a.file ? files.find((/** @type {any} */ f) => f.name === a.file || f.name.replace(/^.*\//, '') === a.file) : files[0]; if (!file) throw new Error(say('err.file', { name: a.file || d.name, list: files.slice(0, 20).map((/** @type {any} */ f) => f.name).join(', ') || '–' }));
        const page = kind === 'pdf' ? Number(a.page) || 1 : 0; if (page > file.pages) throw new Error(say('err.page', { page, pages: file.pages })); return Object.assign({ dataset: d.id, kind, file: file.name }, page ? { page } : {});
      }

      define({
        name: 'create_placed_scan',
        async run(/** @type {any} */ a) {
          const k = await kit(); const { d, crs } = await planOf(k, a.plan); const item = await sheetOf(k, await dataset(a.sheet), a); const from = a.crs ? Number(String(a.crs).replace(/^EPSG:/i, '')) : crs;
          const { canvas, dpi: own, small } = await k.scan.sheet(item);
          try {
            const pairs = a.points.map((/** @type {any} */ p, /** @type {number} */ i) => { const at = Number.isFinite(from) ? k.scan.convert(p.easting, p.northing, from, crs) : null; if (!at) throw new Error(say('err.crs', { n: i + 1, crs: String(a.crs || crs) })); return Object.assign({ u: p.x * canvas.width, v: p.y * canvas.height, e: at[0], n: at[1] }, p.out ? { out: true } : {}); });
            const transform = a.transform || 'helmert'; const f = k.scan.fit(pairs, transform); if (!f.ok) throw new Error(t('planscan.err.' + f.reason, { n: f.least }));
            const dpi = Number(a.dpi) > 0 ? Number(a.dpi) : own; const sc = k.scan.scaleOf(f, dpi, a.scale); const sure = k.scan.uncertainty(f, a.scale); const doubt = f.suspect >= 0 ? f.suspect + 1 : null;
            const out = { placed: false, plan: d.id, sheet: item.dataset, file: item.file, page: item.page || null, crs: 'EPSG:' + crs, transform, points: pairs.map((/** @type {any} */ p, /** @type {number} */ i) => ({ point: i + 1, error: f.off[i] === null ? null : round(f.off[i], 1000), out: !!p.out })), mean_error: f.sigma === null ? null : round(f.sigma, 1000), largest_error: round(f.most, 1000), doubtful_point: doubt,
              pixel: round(f.pixel, 1000), rotation: round(f.rotation, 1000), scale: sc ? Math.round(sc.scale) : null, uncertainty: sure, raster: /** @type {string|null} */ (null),
              uncertain: [f.sigma === null ? say('noerror', { n: f.least + 1 }) : '', doubt ? say('doubt', { n: doubt }) : '', sc && sc.wrong ? t('planscan.scale.wrong') : '', a.scale && !sc ? say('nodpi') : '', small ? say('small', { n: Math.max(canvas.width, canvas.height) }) : ''].filter(Boolean) };
            // A point that does not agree with the rest bends the whole map with it: that is told before anything is kept.
            if (doubt && !a.accept_doubtful) return out;
            const done = await k.scan.keep(d.id, Object.assign({}, item, { pairs, transform, scale: a.scale, dpi, small: !!small }), canvas, f, crs); return Object.assign(out, { placed: true, raster: done.raster.id });
          } finally { canvas.width = 0; }
        },
      });

      /** The sheet of the plan's notes that is meant, or the only one. @param {any} k @param {any} notes @param {any} d the dataset asked for, or null @param {any} a */
      function placedOf(k, notes, d, a) {
        const list = notes.scans.filter((/** @type {any} */ s) => (!d || s.dataset === d.id || String(s.raster) === d.id) && (!a.page || !s.page || s.page === a.page) && (!a.file || s.file === a.file));
        if (list.length !== 1) throw new Error(say(list.length ? 'err.which' : 'err.noplace', { n: list.length })); return list[0];
      }
      const idsOf = async (/** @type {string} */ id) => { const at = (await datasets.columns(id)).findIndex((/** @type {any} */ c) => c.name === 'objektid'); return new Set((await datasets.allRows(id)).map((/** @type {any[]} */ r) => String(r[at]))); };
      const STATES = /** @type {Record<string, string>} */ ({ '': 'waiting', ok: 'approved', out: 'left_out' });
      define({
        name: 'find_scan_areas',
        async run(/** @type {any} */ a, /** @type {any} */ ctx = {}) {
          const k = await kit(); const { d, comprehensive, crs } = await planOf(k, a.plan); const at = a.sheet ? await dataset(a.sheet) : null; const notes = await k.work.read(d.id); const o = { lines: a.lines || undefined, least: a.least_area || undefined, signal: ctx.signal }; const most = Math.min(MOST, a.limit || 50);
          const placeIn = (/** @type {any} */ g) => { const c = D.require('data/geo'); const b = k.tools.shared.boxOf(c.mapCoordinates(g, (/** @type {number[]} */ p) => c.fromWgs84(p[0], p[1], crs))); return b.map((/** @type {number} */ v) => round(v, 10)); };
          let entry; let row; let way;
          if (comprehensive) {
            // The legend says what each colour became, and that is the person's to say (data/op-digitise).
            const maps = k.digitise.maps((await datasets.list()).filter((x) => !(ctx.closed && ctx.closed(x.id))), notes).filter((/** @type {any} */ m) => (!at || m.id === at.id) && (!a.file || m.file === a.file)).filter((/** @type {any} */ m, /** @type {number} */ _i, /** @type {any[]} */ all) => all.length === 1 || k.digitise.entryOf(notes, m).legend.length);
            if (maps.length !== 1) throw new Error(say(maps.length ? 'err.which' : 'err.noplace', { n: maps.length })); entry = await k.digitise.find(d.id, maps[0], o); way = 'legend';
            row = (/** @type {any} */ x) => { const l = entry.legend.find((/** @type {any} */ r) => r.id === x.row) || {}; return { area: k.digitise.groundArea(entry, x), extent: placeIn(k.digitise.shapeOf(entry, x.rings)), kind: 'area', colour: l.colour ? k.digitise.hex(l.colour) : null, drawn: null, sign: null, texts: [l.heading].filter(Boolean) }; };
          } else {
            const kept = placedOf(k, notes, at, a); entry = await k.proposals.find(d.id, kept, o); way = 'lines'; const to = k.proposals.placer(kept, entry);
            row = (/** @type {any} */ x) => ({ area: k.proposals.groundArea(kept, x), extent: placeIn(to(x.rings)), kind: x.id === 'plan' ? 'boundary' : x.part ? 'part' : 'area', colour: x.colour || null, drawn: x.seen, sign: x.sign || null, texts: x.texts });
          }
          const ids = await idsOf(d.id); const list = entry.areas; const items = list.slice(0, most).map((/** @type {any} */ x) => { const r = row(x); return Object.assign({ id: x.id }, r, { area: round(r.area, 10), state: STATES[k.proposals.stateOf(x, ids)] }); });
          return { plan: d.id, by: way, count: list.length, truncated: list.length > items.length, crs: 'EPSG:' + crs, areas: items, not_kept: Number(entry.cut) || 0, next: say('next.areas') };
        },
      });

      define({
        name: 'read_provisions',
        async run(/** @type {any} */ a, /** @type {any} */ ctx = {}) {
          const k = await kit(); const { d, info, comprehensive } = await planOf(k, a.plan); if (comprehensive) throw new Error(say('err.detailed', { name: d.name })); const from = await dataset(a.source); const source = k.reading.sources([from], d.id)[0]; if (!source) throw new Error(say('err.source', { name: from.name }));
          const day = String(a.day || info.datumAntagande || info.datumLagakraft || '').slice(0, 10); if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(say('err.day'));
          const item = source.kind === 'text' ? null : await sheetOf(k, from, Object.assign({}, a, { page: null })); const pages = source.kind === 'pdf' ? k.reading.pagesIn(a.pages || '', (await k.underlays.filesOf(from, 'pdf')).find((/** @type {any} */ f) => f.name === item.file).pages) : undefined; if (pages === null) throw new Error(say('err.pages'));
          let read = false; const signal = { stop: false, end: new AbortController() }; const stop = () => { signal.stop = true; signal.end.abort(); }; if (ctx.signal) { if (ctx.signal.aborted) stop(); else ctx.signal.addEventListener('abort', stop, { once: true }); }
          // A picture's text is read on this computer; the reading's own parts are fetched with consent the first time.
          const reader = async (/** @type {Blob} */ picture, /** @type {any} */ how) => { const engine = await D.ensure(['ocr'], () => D.require('engines/ocr')); read = true; return engine.read(picture, Object.assign({ language: 'sv', words: true }, how, ctx.unattended ? { ask: false } : {})); };
          let got; try { got = await k.reading.take(d.id, source, { file: item ? item.file : '', pages, day, signal, read: reader }); } finally { if (read) D.require('engines/ocr').terminate(); }
          const all = k.reading.readings(await k.work.read(d.id)).filter((/** @type {any} */ r) => r.at && r.at.dataset === from.id && (!item || !r.at.file || r.at.file === item.file) && (!pages || !r.at.page || pages.includes(r.at.page))); const shown = all.slice(0, Math.min(MOST, a.limit || 50)); const ways = await k.reading.propose(shown, day);
          return { plan: d.id, source: from.id, day: day || null, found: got.found, pages: got.pages, count: all.length, truncated: all.length > shown.length, provisions: shown.map((/** @type {any} */ r, /** @type {number} */ i) => ({ id: r.id, text: r.original, designation: r.mark || null, where: r.where || null, page: (r.at && r.at.page) || null, read_confidence: r.conf === undefined ? null : Math.round(r.conf), state: STATES[r.state], known: !r.unknown, sure: ways[i].level,
            today: ways[i].options.slice(0, 3).map((/** @type {any} */ w) => ({ catalogue_id: w.entry.uuid, kind: w.entry.typ, designation: String(w.entry.beteckning || '').replace(/#/g, '') || null, provision: w.entry.formulering, values: w.values, likeness: w.score, among: w.among, sure: w.level })) })),
          uncertain: [day ? '' : say('noday'), ways.some((/** @type {any} */ w) => w.early) ? say('early') : '', got.boxesLeft ? say('boxes', { n: got.boxesLeft }) : '', got.small ? say('small', { n: got.small }) : ''].filter(Boolean), next: say('next.provisions') };
        },
      });
    }
    return { add };
  });
})();
