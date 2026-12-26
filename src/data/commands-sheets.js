// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands for a model's sheets (P-2838, B-412): which sheets it has with every setting (list_sheets, list_sheet_settings), a sheet
 * made, changed and taken away (add_sheet, update_sheet, delete_sheet), what the title block says on all of them (update_title_block)
 * and one sheet drawn (render_sheet). They change the definition *Ritningar* keeps with the model (data/model-drawings), never the IFC
 * file, and a setting that is not taken is an error that says how its value is written. The whole set goes out with export_dataset.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-sheets', ['data/datasets', 'data/model-drawings', 'data/sheet-settings', 'data/title-block', 'data/dataset-files', 'data/sheet-sets'], (datasets, drawings, settings, titleBlock, dsFiles, sets) => {
    const t = (k, p) => D.t(k, p); const say = (k, p) => t('commands.sheet.' + k, p);
    /** The width of a sheet's picture, in pixels. */
    const WIDTH = 2400;
    const copy = (v) => JSON.parse(JSON.stringify(v));

    /** @param {{define: (what: any) => any, modelDataset: (ref: string) => Promise<any>, dataset: (ref: string) => Promise<any>, keep: (files: any[], made?: any) => string[], origin: (ids: string[], how?: any) => Promise<any>}} own */
    function add({ define, dataset, modelDataset, keep, origin }) {
      /** A drawing as an answer has it: a map's picture is told of and not sent. */
      const shown = (d) => { const x = copy(d); for (const y of [x].concat(x.also || [])) if (y.picture) y.picture = true; return x; };
      const row = (d, i) => ({ sheet: i + 1, title: drawings.titleOf(d), settings: shown(d) });
      const blockOf = (def) => { const b = def.block || {}; return Object.assign(Object.fromEntries(titleBlock.FIELDS.map((k) => [k, b[k] || null])), { logo: !!b.logo }); };
      const settingsOf = (textOf) => { let v; try { v = JSON.parse(textOf || '{}'); } catch (_e) { throw new Error(t('commands.err.json')); } if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(t('commands.err.json')); return v; };
      /** What of a sheet's labels says nothing in the model, or null. */
      const noteOf = async (id, d) => { const tags = drawings.flat([d]).flatMap((x) => x.tags || []); return (tags.length && (await D.ensure(['bearbeta'], () => D.require('data/drawing-labels').lackingOf(id, tags)))) || null; };
      function numbered(def, n) { if (!def.drawings[n - 1]) throw new Error(say('err.number', { n, of: def.drawings.length })); return n - 1; }
      /** The drawing with the settings asked for, checked: null takes one away, and what is not taken is an error. */
      async function changed(id, had, given) {
        const asked = Object.assign({}, given); if (typeof asked.schedule === 'string') { if (!settings.READY.includes(asked.schedule)) throw new Error(say('err.value', { name: 'schedule', value: settings.SETTINGS.schedule[0] })); asked.schedule = D.require('analysis/schedule').template(asked.schedule); }
        for (const key of Object.keys(asked)) if (!settings.SETTINGS[key]) throw new Error(say('err.unknown', { name: key, list: Object.keys(settings.SETTINGS).join(', ') }));
        const next = Object.assign({}, had); for (const [key, v] of Object.entries(asked)) if (v === null) delete next[key]; else next[key] = v;
        // An overview map's picture is not sent out, so a sheet's own list written back has it again.
        const maps = (had.also || []).filter((x) => x.kind === 'map' && x.picture); if (Array.isArray(next.also)) next.also = next.also.map((x) => (x && x.kind === 'map' && x.picture === true ? Object.assign({}, x, { picture: (maps.find((m) => m.scale === x.scale) || {}).picture }) : x));
        if (!drawings.KINDS.includes(next.kind)) throw new Error(say('err.value', { name: 'kind', value: settings.SETTINGS.kind[0] }));
        let got; try { got = drawings.normalise({ drawings: [next] }).drawings[0]; } catch (err) { throw new Error(D.require('data/query').words(err)); }
        const lost = settings.lost(asked, got);
        if (lost) { const [key] = lost.split(/[.[]/); const [value, kinds] = settings.SETTINGS[key]; throw new Error(kinds && !kinds.includes(got.kind) ? say('err.kind', { name: key, kind: got.kind, list: kinds.join(', ') }) : say('err.value', { name: lost, value })); }
        const all = drawings.flat([got]); const storeys = await drawings.storeysIn(id); const low = (v) => String(v || '').toLowerCase();
        for (const d of all) if (d.kind === 'plan' || d.kind === 'ceiling') { const at = storeys.find((s) => low(s) === low(d.storey)); if (!at) throw new Error(say('err.storey', { name: d.storey || '', list: storeys.join(', ') })); d.storey = at; }
        if (asked.document) { const docs = (await drawings.documentsOf(id)).map((x) => x.identification); if (!docs.includes(got.document)) throw new Error(say('err.document', { name: got.document, list: Array.from(new Set(docs)).join(', ') || '–' })); }
        if (asked.phases && asked.phases.length) { const names = (await drawings.phasesOf(id)).map((x) => x.name); const no = got.phases.find((x) => !names.includes(x)); if (no) throw new Error(say('err.phase', { name: no, list: Array.from(new Set(names)).join(', ') || '–' })); }
        for (const ref of Object.keys(asked.linked || {})) if (!(await datasets.get(ref))) throw new Error(t('commands.err.missing', { what: t('commands.what.dataset'), ref }));
        return got;
      }

      define({
        name: 'list_sheet_settings',
        async run(a) { return { settings: settings.list(a.kind) }; },
      });
      define({
        name: 'list_sheets',
        async run(a) {
          const d = await modelDataset(a.dataset); const def = await drawings.read(d.id); const kept = (await datasets.ensureOpen(d.id)).meta.drawings;
          return { sheets: def.drawings.map(row), title_block: blockOf(def), defined: !!(kept && Array.isArray(kept.drawings)), storeys: await drawings.storeysIn(d.id), documents: (await drawings.documentsOf(d.id)).map((x) => ({ identification: x.identification, name: x.name, revision: x.revision })) };
        },
      });
      define({
        name: 'add_sheet',
        async run(a) {
          const d = await modelDataset(a.dataset); const asked = settingsOf(a.settings); const got = await changed(d.id, {}, asked); let at = 0;
          const def = await drawings.change(d.id, (x) => {
            // A section without a letter gets the first free one: two called A–A cannot be told apart, in the set or on the plan.
            if (got.kind === 'section' && !asked.id) { const taken = new Set(drawings.flat(x.drawings).filter((s) => s.kind === 'section').map((s) => s.id)); got.id = Array.from({ length: 702 }, (_x, i) => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26))).find((s) => !taken.has(s)) || 'A'; }
            at = a.before ? numbered(x, a.before) : x.drawings.length; x.drawings.splice(at, 0, got); return x; });
          return Object.assign(row(def.drawings[at], at), { sheets: def.drawings.length, note: await noteOf(d.id, got) });
        },
      });
      define({
        name: 'update_sheet',
        async run(a) {
          const d = await modelDataset(a.dataset); const asked = settingsOf(a.settings); const was = await drawings.read(d.id); const at = numbered(was, a.sheet); const got = await changed(d.id, was.drawings[at], asked);
          const def = await drawings.change(d.id, (x) => { x.drawings[at] = got; return x; });
          return Object.assign(row(def.drawings[at], at), { before: shown(was.drawings[at]), note: await noteOf(d.id, got) });
        },
      });
      /** What create_sheets makes, before it is made: the sheets, where they go and how many there are. */
      async function manyOf(a) {
        const d = await modelDataset(a.dataset); const def = await drawings.read(d.id); const own = settingsOf(a.settings);
        const at = a.before ? numbered(def, a.before) : def.drawings.length; const storeys = await drawings.storeysIn(d.id);
        for (const k of ['line', 'crop', 'interior', 'across', 'along', 'also', 'slot', 'name', 'storey', 'detail'].concat(a.of === 'storeys' ? [] : ['kind', 'turn'])) if (own[k] !== undefined && own[k] !== null) throw new Error(say('err.own', { name: k }));
        const rooms = a.of === 'storeys' ? [] : await (await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'))).interiorsOf(d);
        const got = sets.plan({ of: a.of, settings: own, storeys: a.storeys, rooms: a.rooms, sides: a.sides, per_sheet: a.per_sheet, name: a.name, start: a.start === undefined ? at + 1 : a.start }, { storeys, rooms });
        if (!got.sheets.length) throw new Error(say(a.of === 'storeys' ? 'err.nostoreys' : 'err.norooms') + (got.left_out.length ? ' ' + got.left_out.slice(0, 5).join(' ') : ''));
        // The settings they share are the same on each, so the first says whether they can be taken.
        const first = got.sheets[0]; await changed(d.id, {}, Object.assign({}, own, first)); const clean = drawings.normalise({ drawings: got.sheets }).drawings;
        const list = clean.map((x, i) => ({ sheet: at + 1 + i, titles: drawings.onSheet(x).filter(drawings.isDrawing).map(drawings.titleOf) }));
        return { id: d.id, at, clean, list, answer: { sheets: clean.length, views: got.views, rooms: got.rooms, list: list.slice(0, 100), left_out: got.left_out, note: await noteOf(d.id, clean[0]) } };
      }
      define({
        name: 'check_sheets',
        async run(a) { return (await manyOf(a)).answer; },
      });
      define({
        name: 'create_sheets',
        // Each sheet with what lies on it stands in the question.
        async explain(a) { return { steps: (await manyOf(a)).list.map((x) => ({ n: String(x.sheet), title: x.titles.join(', '), args: {} })) }; },
        async run(a) {
          const got = await manyOf(a); const def = await drawings.change(got.id, (x) => { x.drawings.splice(got.at, 0, ...got.clean); return x; });
          return Object.assign(got.answer, { total: def.drawings.length });
        },
      });
      define({
        name: 'delete_sheet',
        async run(a) {
          const d = await modelDataset(a.dataset); let gone = null;
          const def = await drawings.change(d.id, (x) => { const at = numbered(x, a.sheet); if (x.drawings.length < 2) throw new Error(say('err.last')); gone = x.drawings.splice(at, 1)[0]; return x; });
          return { deleted: shown(gone), sheets: def.drawings.length };
        },
      });
      define({
        name: 'update_title_block',
        async run(a) {
          const d = await modelDataset(a.dataset); const set = /** @type {any} */ ({});
          for (const key of titleBlock.FIELDS) if (a[key] !== undefined) set[key] = a[key];
          if (a.logo !== undefined && !a.logo) set.logo = null;
          if (a.logo) {
            const from = await dataset(a.logo); const whole = await dsFiles.list(from.id, 'original'); const which = whole.length ? 'original' : 'preview'; const files = whole.length ? whole : await dsFiles.list(from.id, which); const file = a.logo_file ? files.find((f) => f.name === a.logo_file) : files[0];
            const got = file ? await dsFiles.read(from.id, file.name, which) : null; if (!got) throw new Error(say('err.logo', { name: from.name, list: files.map((f) => f.name).slice(0, 20).join(', ') || '–' }));
            set.logo = await titleBlock.logoFrom(new File([got.bytes], /** @type {any} */ (file).name, { type: got.type }));
          }
          const def = await drawings.change(d.id, (x) => { x.block = titleBlock.normalise(Object.assign({}, x.block, set)) || undefined; return x; });
          return { title_block: blockOf(def) };
        },
      });
      define({
        name: 'render_sheet',
        async run(a, ctx = {}) {
          const d = await modelDataset(a.dataset); const def = await drawings.read(d.id); const at = numbered(def, a.sheet); const format = a.format || 'png'; const made = await origin([d.id]);
          const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); let note = ''; const o = { only: at, signal: ctx.signal, tell: (text) => { note = text; } };
          let blob;
          if (format === 'pdf') blob = await sheets.pdfOf(d.id, o);
          else { blob = await sheets.svgOf(d.id, o); if (format === 'png') { const out = D.require('viz/export'); const text = await blob.text(); blob = await out.svgToPng(text, { scale: WIDTH / out.svgSize(text).width, background: '#ffffff' }); } }
          const title = drawings.titleOf(def.drawings[at]); const file = { name: D.require('platform/files').safeName(`${d.name} ${title}`, format), blob };
          // The picture in the answer (data/picture-answers); a PDF stays a file.
          const shown = format === 'pdf' ? {} : await ctx.show(await D.require('data/commands-pictures').pictureOf([file]), { datasets: [d], more: title });
          const [kept] = keep([file], made);
          return Object.assign({ file: kept, title, note: note || null }, shown);
        },
      });
    }
    return { add };
  });
})();
