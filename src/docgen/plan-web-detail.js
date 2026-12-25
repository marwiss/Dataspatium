// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A detailed plan for the website that docgen/plan-web builds (P-1478–P-1481, P-1484): what the plan holds, and the parts of the page that
 * are a detailed plan's own. The page's frame, its text, its search, its package and its settings are those of every plan (docgen/plan-web).
 *
 * - `gather(id)`: the plan's rows and facts; `describe(model, file)` adds the planbeskrivning, tied to the provisions by the file's own
 *   references (Lantmäteriet's Planbeskrivning 2.0) or, without them, by its words (data/plan-word), which the page then says.
 * - `areasOf(model, w)`: provisions of the same designation and wording as one, each use area with everything that holds in all or in part
 *   of it, the boundaries and designation blocks of BFS 2020:6 (data/plan-geometry), and the map's data for the page's own script
 *   (docgen/plan-web-detail-page).
 * - `extras`: the stage's papers and what changed since another version, each a part of the page of its own. The plan in 3D, which is
 *   heavier, is made by docgen/plan-web-3d when the model has its heights gathered (P-1482).
 *
 * The lasting addresses are #bestammelse/<object identity>, #yta/<object identity of its use> and #plats/<latitude>,<longitude>. An
 * identity that is gone in the next version is led to the provision with the same words, or to the use area at the same place.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/plan-web-detail', ['data/plan', 'data/plan-geometry', 'data/plan-legend', 'data/plan-stages', 'data/plan-papers', 'data/geo', 'data/datasets', 'viz/plan-symbols', 'viz/svg-context', 'viz/plan-sheet', 'platform/turns', 'platform/text', 'ui/i18n', 'docgen/word-html', 'data/text-changes'],
    (plan, pg, legend, stages, papers, geo, datasets, symbols, svgContext, sheets, turns, text, i18n, word, textChanges) => {
      const LANG = 'sv'; const esc = text.escapeHtml; const str = (v) => (v === null || v === undefined ? '' : String(v)); const clean = (v) => str(v).replace(/\s+/g, ' ').trim();
      const encode = (s) => new TextEncoder().encode(s); const sv = (n, most = 0) => Number(n).toLocaleString('sv-SE', { maximumFractionDigits: most });
      const size = (m2) => (m2 < 10000 ? `${sv(Math.max(1, m2))} m²` : `${sv(m2 / 10000, 1)} hektar`);
      const known = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
      const mercator = (p) => geo.fromWgs84(p[0], p[1], 3857) || [0, 0]; const cm = (p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];
      const hashOf = (kind, id) => `#${kind}/${encodeURIComponent(id)}`;
      /** The page's words that are a detailed plan's own, in place of the general ones. */
      const WORDS = { 'skip.areas': 'dp.skip.areas', 'map.label': 'dp.map.label', noscript: 'dp.noscript', legend: 'dp.legend', search: 'dp.search', notext: 'dp.notext', areas: 'dp.areas', 'areas.how': 'dp.areas.how', nosections: 'dp.nosections', noarea: 'dp.noarea', gonearea: 'dp.gonearea', 'hits.areas': 'dp.hits.areas', 'comment.how': 'dp.comment.how', 'access.map': 'dp.access.map', 'concerns.all': 'dp.concerns.all', 'download.geojson': 'dp.download.geojson' };

      /** The words the page's script needs beside the general ones (docgen/plan-web-detail-page). */
      const TEXTS = ['here', 'outsideplan', 'outsidehow', 'inplace', 'nouse', 'whole', 'part', 'motive', 'reasons', 'nomotive', 'zoomlabels', 'movedplace', 'goneplace', 'nosuchplace'];

      // ---- what the plan holds --------------------------------------------------------------------------------------------------
      /** @param {string} id the plan (a reviewed copy) @returns {Promise<any>} */
      async function gather(id) {
        const meta = await datasets.get(id);
        if (!meta || !meta.plan || meta.plan.slag !== 'detaljplan') throw new Error(D.t('planweb.err.kind'));
        const input = await sheets.inputOf(meta, await stages.rowsOf(id)); const info = JSON.parse(JSON.stringify(meta.plan));
        return { kind: 'detaljplan', id, title: str(info.namn) || meta.name, info, input, rows: input.rows, docs: [], sections: [], files: [], papers: [], other: null, crs: geo.crsOfMeta(meta), missing: [] };
      }
      /** Every text among the plan's facts, which the review's table does not show. @param {any} v @param {(s: string) => string} [turn] @returns {any} */
      const eachFact = (v, turn) => (typeof v === 'string' ? turn(v) : Array.isArray(v) ? v.map((x) => eachFact(x, turn)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, eachFact(x, turn)])) : v);
      /** The texts beside the Word file that would leave: the plan's facts and the sections as read. @param {any} model @returns {string[]} */
      function textsOf(model) {
        const out = []; eachFact(model.info, (s) => { if (s.trim()) out.push(s); return s; });
        return out.concat([model.title], model.sections.flatMap((s) => [s.rubrik, s.text]).filter(Boolean), model.other && model.other.doc ? word.textsOf(model.other.doc) : [], model.room ? model.room.texts() : []);
      }
      /** @param {any} model changed in place @param {Map<string, string>} instead */
      function change(model, instead) {
        const turn = (s) => (instead.has(s) ? str(instead.get(s)) : s);
        model.info = eachFact(model.info, turn); model.input.info = model.info; model.title = turn(model.title); model.changed = true;
        if (model.other && model.other.doc) word.change(model.other.doc, instead);
        for (const s of model.sections) { s.rubrik = turn(s.rubrik); s.text = turn(s.text); }
        if (model.room) model.room.change(instead);
      }
      /**
       * The planbeskrivning, tied to the provisions. @param {any} model changed in place @param {{name: string, bytes: Uint8Array}|null} file null takes it away
       * @returns {Promise<{linked: 'file'|'words'|'none', motives: number, other: boolean}>} other: the file names another plan
       */
      async function describe(model, file) {
        model.docs = []; model.sections = []; model.files = []; model.link = 'none';
        if (!file) return { linked: 'none', motives: 0, other: false };
        await D.ensure(['import', 'export', 'bearbeta']); const reader = D.require('io/importers/planbeskrivning'); const tagger = D.require('docgen/word-tags'); const words = D.require('data/plan-word');
        const asFile = new File([/** @type {any} */ (file.bytes)], file.name); let bytes = file.bytes; let sections = []; let other = false; let link = 'none';
        if (await reader.sniff(asFile)) {
          const got = await reader.read(asFile); const by = new Map(); link = 'file';
          other = !!plan.normId(got.ref) && !!plan.normId(model.info.objektid) && plan.normId(got.ref) !== plan.normId(model.info.objektid);
          for (const r of got.rows) {
            const s = by.get(r.omfattning) || { avsnitt: r.omfattning, rubrik: r.rubrik || '', text: r.text || '', typ: '', motive: /motiv/i.test(r.grupp), objekt: [], kallor: [], helaPlanen: false }; by.set(r.omfattning, s);
            const refs = [r.planbestammelsereferens, r.objektreferens].map(plan.normId).filter((x) => x && x !== plan.normId(model.info.objektid));
            for (const x of refs) if (!s.objekt.includes(x)) { s.objekt.push(x); s.kallor.push('modell'); }
            if (Number(r.planomrade) === 1 || !refs.length) s.helaPlanen = true;
          }
          sections = Array.from(by.values());
        } else {
          // An ordinary Word file: its headings and motives found by their words, in a copy that never leaves.
          const got = await tagger.read(file.bytes);
          if (got.parts.length) {
            const list = words.tags(got.parts, model.rows, await D.require('data/plan-themes').load(), got.names).filter((x) => x.on && x.grupp); const extents = new Map(words.extents(list, model.rows).map((x) => [x.name, x.refs || []]));
            if (list.length) {
              link = 'words'; bytes = await tagger.tag(file.bytes, list.map((x) => ({ name: x.name, from: x.from, to: x.to })));
              const read = new Map((await D.require('data/plan-delivery').readDocx(bytes)).map((b) => [b.name, b]));
              sections = list.map((x) => { const refs = extents.get(x.name) || []; const b = read.get(x.name); return { avsnitt: x.name, rubrik: (b && b.rubrik) || x.title, text: b ? b.text : '', typ: '', motive: x.kind === 'motive', objekt: refs, kallor: refs.map(() => 'text'), helaPlanen: !refs.length }; });
            }
          }
        }
        const doc = await word.read(await D.require('docgen/word-clean').readable(bytes)); const there = new Set(doc.parts.flatMap((p) => p.names));
        model.docs = [{ name: file.name, role: 'textdokument', doc }]; model.files = [{ role: 'textdokument', name: file.name, bytes: file.bytes }]; model.link = link;
        model.sections = sections.filter((s) => there.has(s.avsnitt)); model.missing = sections.filter((s) => !there.has(s.avsnitt)).map((s) => s.rubrik || s.avsnitt);
        return { linked: link, motives: model.sections.filter((s) => s.motive && s.objekt.length).length, other };
      }

      // ---- the provisions, the areas and the map --------------------------------------------------------------------------------
      /** The heights a provision holds between, in words. */
      const heights = (r, w) => { const h = (v) => (Number(v) < 0 ? '−' : '+') + Math.abs(Number(v)).toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 2 }); return known(r.underkant) && known(r.overkant) ? w('dp.height.both', { from: h(r.underkant), to: h(r.overkant) }) : known(r.overkant) ? w('dp.height.to', { to: h(r.overkant) }) : known(r.underkant) ? w('dp.height.from', { from: h(r.underkant) }) : ''; };
      /** What a provision's row adds to its wording: its value where the wording has none, its heights and how long it holds. */
      function valueOf(r, w) {
        const out = []; const raw = clean(r.varde); const facts = pg.factsOf(r);
        if (raw && !/^[[{]/.test(raw) && !/\d/.test(str(r.formulering)) && !legend.inWording(raw, r.formulering)) { const n = Number(raw.replace(',', '.')); out.push([Number.isFinite(n) ? sv(n, 3) : raw, clean(r.enhet)].filter(Boolean).join(' ')); }
        const h = heights(r, w); if (h) out.push(h);
        if (known(facts.giltighetstid)) out.push(w('dp.valid', { n: Number(facts.giltighetstid) }));
        return out.join('. ');
      }
      /** The words a provision is known by from one version to the next. */
      const traceOf = (r) => [r.objekttyp, clean(r.beteckning), clean(r.formulering)].join('|').toLowerCase();
      const boxOf = (rings) => pg.extentOf([{ rings }]); const apart = (a, b) => a[0] >= b[2] || b[0] >= a[2] || a[1] >= b[3] || b[1] >= a[3];
      /** Points spread over a polygon, its pole first. */
      function samples(rings) {
        const out = [pg.pole(rings, 0.5)]; const e = boxOf(rings); const N = 14;
        for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = e[0] + ((i + 0.5) * (e[2] - e[0])) / N; const y = e[1] + ((j + 0.5) * (e[3] - e[1])) / N; if (pg.distance(x, y, rings) > 0.2) out.push([x, y]); }
        return out;
      }
      const geometryOf = (r, model) => { let g = null; try { g = r.geometri ? geo.parseGeometry(r.geometri) : null; if (g && geo.isProjected([g])) g = geo.toWgs84(g, model.crs || undefined); } catch (_e) { g = null; } return g && (g.coordinates || g.geometries) ? g : null; };
      const fine = (c) => (Array.isArray(c[0]) ? c.map(fine) : [Math.round(c[0] * 1e8) / 1e8, Math.round(c[1] * 1e8) / 1e8]);
      const feature = (g, properties) => ({ type: 'Feature', geometry: g.coordinates ? { type: g.type, coordinates: fine(g.coordinates) } : { type: g.type, geometries: g.geometries.map((x) => ({ type: x.type, coordinates: fine(x.coordinates) })) }, properties });

      /**
       * The provisions, the use areas and the map. @param {any} model @param {(key: string, params?: any) => string} w the page's words
       * @returns {Promise<any>} what docgen/plan-web's build takes: areas (the provisions), groups, symbols, features, unplaced, address, and `data`, `places`
       */
      async function areasOf(model, w) {
        const rows = model.rows; const entryOf = model.input.entryOf; const codes = pg.designations(rows); const pace = turns.pace();
        const motiveOf = new Map(); const concern = new Map();
        for (const s of model.sections) s.objekt.forEach((o, i) => { const k = pg.idKey(o); if (!concern.has(k)) concern.set(k, []); concern.get(k).push([s, s.kallor[i] === 'text']); if (s.motive && s.text && !motiveOf.has(k)) motiveOf.set(k, clean(s.text)); });
        const areas = []; const groups = []; const objects = []; const objectOf = new Map(); const everywhere = []; let unplaced = 0; const swatches = []; const coded = new Set();
        for (const part of legend.sections({ rows, info: {}, entryOf, lineTypes: [] }).parts) {
          const heading = i18n.tIn(LANG, part.headingKey) + (part.subKey ? ': ' + i18n.tIn(LANG, part.subKey).toLowerCase() : ''); const g = groups.length; groups.push({ id: part.id, label: heading });
          for (const item of part.items || (part.groups || []).flatMap((x) => x.items)) {
            const own = item.rows; const r0 = own[0]; const i = areas.length; const code = codes.has(r0) ? codes.get(r0) : pg.subscript(r0.beteckning); const ids = Array.from(new Set(own.map((r) => plan.normId(r.objektid)).filter(Boolean)));
            const motives = []; const values = []; let m2 = 0; let whole = false; let placed = 0;
            for (const r of own) {
              const motive = clean(r.etikett) || motiveOf.get(pg.idKey(r.objektid)) || ''; if (motive && !motives.includes(motive)) motives.push(motive); const v = valueOf(r, w); if (v && !values.includes(v)) values.push(v);
              const g1 = geometryOf(r, model); const o = objects.length; objects.push([i, motive ? motives.indexOf(motive) : -1, v]); objectOf.set(r, o);
              if (g1) { placed++; m2 += plan.areaM2(g1, model.crs); } else if (!str(r.geometri).trim()) { everywhere.push(o); whole = true; } else unplaced++;
            }
            const uses = Array.from(new Set(own.flatMap((r) => pg.partOf(rows, r)))); const seen = new Set(); const sections = [];
            for (const id of ids) for (const [s, inferred] of concern.get(pg.idKey(id)) || []) if (!seen.has(s.avsnitt)) { seen.add(s.avsnitt); sections.push([s.avsnitt, s.rubrik || s.avsnitt, inferred]); }
            const facts = [['dp.fact.kind', heading], ['dp.fact.category', [r0.kategori, r0.underkategori].map(clean).filter((x, n, all) => x && all.indexOf(x) === n && x !== clean(r0.formulering)).join(', ')], ['dp.fact.value', values.join('; ')], ['dp.fact.uses', uses.map((u) => [pg.subscript(u.beteckning), clean(u.formulering)].filter(Boolean).join(' ')).join(', ')],
              ['dp.fact.where', whole ? w('dp.everywhere') : m2 ? w('dp.where', { n: placed, size: size(m2) }) : w('dp.where.plain', { n: placed })]].filter(([, v]) => v).map(([k, v]) => [w(String(k)), v]);
            areas.push({ id: ids[0] || '', ids, name: [code, clean(r0.formulering) || clean(r0.kategori)].filter(Boolean).join(' '), group: g, facts, motives, sections, trace: traceOf(r0) });
            swatches.push(item.swatch ? svgOf(item.swatch, `t${i}`) : ''); if (item.swatch && item.swatch.kind === 'block') coded.add(i);
          }
        }
        // The time the plan is to be carried out in, as a sentence when no provision says it.
        const time = legend.timeOf(model.info);
        if (time && !rows.some((r) => legend.isTime(r))) {
          const length = i18n.tIn(LANG, time.years !== null ? 'plan.time.years' : 'plan.time.months', { n: time.years !== null ? time.years : time.months });
          const own = str(model.info.genomforandetidStartar).slice(0, 10) === time.start && time.start; const words = own ? i18n.tIn(LANG, 'plan.time.from', { length, start: time.start }) : i18n.tIn(LANG, 'plan.time.lagakraft', { length });
          groups.push({ id: 'time', label: i18n.tIn(LANG, 'plan.provisions.time') }); everywhere.push(objects.length); objects.push([areas.length, -1, '']);
          areas.push({ id: '', ids: [], name: words, group: groups.length - 1, facts: time.end ? [[w('dp.fact.ends'), time.end]] : [], motives: [], sections: [], trace: 'time' }); swatches.push('');
        }

        // The use areas, and what holds in all or in part of each: sampled, so that a border drawn a few centimetres apart is no part.
        const drawn = pg.featuresOf(rows, mercator, entryOf); const byUse = new Map();
        for (const a of drawn.areas) if (a.kind === 'use') { const k = a.rows[0]; if (!byUse.has(k)) byUse.set(k, { rows: a.rows, lead: a.row, parts: [] }); byUse.get(k).parts.push(a.rings); }
        const props = new Map(); for (const a of drawn.areas) if (a.kind === 'prop' || a.kind === 'sec') { if (!props.has(a.row)) props.set(a.row, []); props.get(a.row).push({ rings: a.rings, box: boxOf(a.rings) }); }
        const marks = new Map(); for (const l of drawn.lines) { if (!objectOf.has(l.row)) continue; if (!marks.has(l.row)) marks.set(l.row, []); marks.get(l.row).push(l.coords); }
        const places = []; const useOf = new Map();
        for (const u of byUse.values()) {
          const spread = u.parts.map((rings) => ({ rings, box: boxOf(rings), at: samples(rings) })); const total = spread.reduce((n, p) => n + p.at.length, 0); const whole = u.rows.map((r) => objectOf.get(r)).filter((o) => o !== undefined); const part = [];
          for (const [row, polys] of props) {
            if (!objectOf.has(row)) continue; let n = 0; let near = false;
            for (const p of spread) for (const q of polys.filter((x) => !apart(x.box, p.box))) { near = true; for (const [x, y] of p.at) if (pg.inPolygon(x, y, q.rings)) n++; }
            if (n >= total) whole.push(objectOf.get(row)); else if (n || (near && polys.some((q) => { const [x, y] = pg.pole(q.rings, 0.5); return spread.some((p) => pg.distance(x, y, p.rings) > 0.2); }))) part.push(objectOf.get(row));
            if (pace.due()) await pace.rest();
          }
          // A line or a point on the border counts: a stretch without an exit lies there.
          for (const [row, lines] of marks) if (lines.some((c) => c.some((p, i) => spread.some((q) => pg.distance(p[0], p[1], q.rings) > -1 && (c.length < 2 || pg.distance((p[0] + (c[i + 1] || c[i - 1])[0]) / 2, (p[1] + (c[i + 1] || c[i - 1])[1]) / 2, q.rings) > -1))))) part.push(objectOf.get(row));
          const m2 = u.rows[0] ? plan.areaM2(geometryOf(u.rows[0], model), model.crs) : 0; const ids = Array.from(new Set(u.rows.map((r) => plan.normId(r.objektid)).filter(Boolean))); const biggest = u.parts.slice().sort((x, y) => Math.abs(pg.ringArea(y[0])) - Math.abs(pg.ringArea(x[0])))[0]; const mid = pg.pole(biggest, 0.5); const at = geo.mercatorToWgs84(mid[0], mid[1]);
          const name = Array.from(new Set(u.rows.map((r) => areas[objects[objectOf.get(r)][0]].name))).join(' + '); useOf.set(u.rows[0], places.length);
          places.push({ id: ids[0] || '', ids, name, size: size(m2), at: at.map((v) => Math.round(v * 1e7) / 1e7), whole, part, lead: u.lead, rows: u.rows });
          if (pace.due()) await pace.rest();
        }
        // Areas of one use are told apart by a number.
        const alike = new Map(); for (const p of places) alike.set(p.name, (alike.get(p.name) || 0) + 1); const nth = new Map();
        for (const p of places) if (alike.get(p.name) > 1) { nth.set(p.name, (nth.get(p.name) || 0) + 1); p.name = w('dp.place.nth', { name: p.name, n: nth.get(p.name) }); }

        // The map: each provision's geometry with its look, the uses lowest.
        const list = []; const at = new Map(); const features = []; const look = (s) => { const k = JSON.stringify(s); if (!at.has(k)) { at.set(k, list.length); list.push(s); } return at.get(k); };
        const lineAt = new Map(drawn.lines.map((l) => [l.row, l]));
        const put = (r, s, extra) => { const g = geometryOf(r, model); const o = objectOf.get(r); if (g) features.push(feature(g, Object.assign({ i: o === undefined ? -1 : objects[o][0], g: o === undefined ? 0 : areas[objects[o][0]].group, s: look(s) }, o === undefined ? {} : { o }, extra))); };
        for (const r of rows.filter((x) => x.objekttyp === 'planomrade')) put(r, { mark: 'none' }, { p: 1 });
        for (const u of byUse.values()) u.rows.forEach((r) => put(r, r === u.lead ? { mark: 'use', fill: plan.fillOf(r) } : { mark: 'none' }, { y: useOf.get(u.rows[0]) }));
        const used = new Set(Array.from(byUse.values()).flatMap((u) => u.rows));
        for (const r of rows.filter((x) => objectOf.has(x) && !used.has(x))) { const l = lineAt.get(r); if (l) put(r, { mark: 'sign', sign: l.symbol || '', text: l.height || '' }); else { const p = pg.patternOf(r, entryOf(r)); put(r, p ? { mark: 'pattern', pattern: p } : pg.kindOf(r) ? { mark: 'none' } : { mark: 'other' }); } }
        if (pace.due()) await pace.rest();
        const edges = pg.boundaries(drawn.areas); if (pace.due()) await pace.rest();
        const blocks = pg.labelBlocks(drawn.areas).map((b) => ({ id: b.id, block: b.block, anchor: cm(b.anchor), rings: b.rings.map((r) => r.map(cm)) }));
        const inPlan = drawn.areas.filter((a) => a.kind === 'plan').map((a) => a.rings);
        return { areas, groups, symbols: list, features, unplaced, address: 'bestammelse', places, objects, everywhere, swatches, coded, lineTypes: edges.types, inPlan,
          data: { kind: 'detaljplan', address: 'bestammelse', objects, everywhere, places: places.map((p) => ({ id: p.id, ids: p.ids, name: p.name, size: p.size, whole: p.whole, part: p.part })), edges: edges.chains.map((c) => ({ t: c.type, c: c.coords.map(cm) })), blocks } };
      }

      // ---- the lists of the page ---------------------------------------------------------------------------------------------------
      /** A swatch as SVG with the map's own drawing (viz/plan-symbols on viz/svg-context). @param {any} s @param {string} id */
      function svgOf(s, id) {
        return symbols.onPaper(() => { const sw = symbols.swatchOf(s); const ctx = svgContext.create({ idPrefix: 'tecken-' + id }); symbols.paintSwatch(sw, ctx, 1); return `<svg width="${sw.w}" height="${sw.h}" viewBox="0 0 ${sw.w} ${sw.h}" aria-hidden="true">${ctx.toSvg()}</svg>`; });
      }
      /** The legend: the boundaries, then the provisions with their designations by part. */
      function legendHtml(a) {
        const lines = a.lineTypes.map((id) => `<li>${svgOf({ kind: 'line', id }, 'g' + id)}${esc(i18n.tIn(LANG, 'plan.line.' + id))}</li>`).join('');
        return (lines ? `<h2>${esc(i18n.tIn(LANG, 'plan.provisions.lines'))}</h2><ul>${lines}</ul>` : '')
          + a.groups.map((g, gi) => { const own = a.areas.map((x, i) => [x, i]).filter(([x, i]) => x.group === gi && a.swatches[i]); return own.length ? `<h2>${esc(g.label)}</h2><ul>${own.map(([x, i]) => `<li>${a.swatches[i]}<span>${esc(x.name)}</span></li>`).join('')}</ul>` : ''; }).join('');
      }
      /**
       * Every use area with what holds in it, and every provision with its motive: the map in words, for whoever does not see it.
       * @param {any} a from areasOf @param {(key: string, params?: any) => string} w @param {Set<string>} taken the sections that are on the page
       * @param {Set<string>} [ids] the ids that are on the page already
       */
      function listedHtml(a, w, taken, ids = new Set()) {
        const once = (kind, list) => list.map((id) => `${kind}/${id}`).filter((id) => !id.endsWith('/') && !ids.has(id) && ids.add(id));
        const anchors = (list) => list.map((id) => `<span id="${esc(id)}"></span>`).join('');
        const name = (x) => (x.id ? `<a href="${esc(hashOf('bestammelse', x.id))}">${esc(x.name)}</a>` : esc(x.name));
        const line = (o) => { const [i, , v] = a.objects[o]; return name(a.areas[i]) + (v ? ` <span class="liten">(${esc(v)})</span>` : ''); };
        const list = (objects) => `<ul>${Array.from(new Set(objects.map(line))).map((x) => `<li>${x}</li>`).join('')}</ul>`;
        const places = a.places.map((p) => { const [first, ...more] = once('yta', p.ids); return `<details${first ? ` id="${esc(first)}"` : ''}><summary>${esc(p.name)} (${esc(p.size)})</summary>${anchors(more)}${p.id ? `<p class="liten paskarm"><a href="${esc(hashOf('yta', p.id))}">${esc(w('showmap'))}<span class="dold">: ${esc(p.name)}</span></a></p>` : ''}<h4>${esc(w('dp.whole'))}</h4>${list(p.whole)}${p.part.length ? `<h4>${esc(w('dp.part'))} <span class="paskarm">${esc(w('dp.part.map'))}</span></h4>${list(p.part)}` : ''}</details>`; }).join('');
        const provisions = a.groups.map((g, gi) => { const own = a.areas.filter((x) => x.group === gi); return own.length ? `<h4>${esc(g.label)}</h4><ul class="bestammelser">${own.map((x) => { const [first, ...more] = once('bestammelse', x.ids); return `<li${first ? ` id="${esc(first)}"` : ''}>${anchors(more)}${x.id ? `<a href="${esc(hashOf('bestammelse', x.id))}">${esc(x.name)}</a>` : esc(x.name)}`
          + (x.facts.slice(1).length || x.facts.length === 1 ? `<br><span class="liten">${x.facts.filter(([k]) => k !== w('dp.fact.kind')).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join('. ')}</span>` : '')
          + (x.motives.length ? x.motives.map((m) => `<br>${esc(w('dp.motive'))} ${esc(m)}`).join('') : x.id ? `<br><span class="liten">${esc(w('dp.nomotive'))}</span>` : '')
          + (x.sections.length ? `<br><span class="liten">${esc(w('sections'))}: ${x.sections.map(([n, title, inferred]) => (taken.has(n) ? `<a href="${esc(hashOf('avsnitt', n))}">${esc(title)}</a>` : esc(title)) + (inferred ? ` (${esc(w('inferred'))})` : '')).join(', ')}</span>` : '') + '</li>'; }).join('')}</ul>` : ''; }).join('');
        const all = a.everywhere.length ? `<h4>${esc(w('dp.all'))}</h4>${list(a.everywhere)}` : '';
        return `<h3>${esc(w('dp.places'))}</h3>${all}${places || `<p>${esc(w('dp.noplaces'))}</p>`}<h3>${esc(w('dp.provisions'))}</h3>${provisions}`;
      }

      // ---- the stage's papers, and what changed ---------------------------------------------------------------------------------------
      /** The papers that were chosen, by sort. @param {any} model @param {any} w @param {(p: any) => string} put lays a file in the package and gives its path */
      function papersHtml(model, w, put, bytesWords) {
        const list = model.papers.filter((p) => p.bytes || p.url); if (!list.length) return '';
        const sorts = papers.SORTS.map((s) => [s, list.filter((p) => p.sort === s)]).filter(([, own]) => own.length);
        return `<ul>${sorts.map(([s, own]) => own.map((p) => { const label = i18n.tIn(LANG, 'planweb.paper.' + s); const words = p.name && p.name !== label ? `${label}: ${p.name}` : label; return p.bytes ? `<li><a href="${esc(put(p))}">${esc(words)}</a> <span class="liten">${esc(p.ending.toUpperCase())}, ${esc(bytesWords(p.bytes.byteLength))}</span></li>` : `<li><a href="${esc(p.url)}" rel="noopener">${esc(words)}</a></li>`; }).join('')).join('')}</ul>`;
      }
      /** What is another in this version of the plan than in the other one: in words, and as areas for the map. @param {any} model @param {any} a @param {any} w */
      function changesOf(model, a, w) {
        const o = model.other; if (!o) return null;
        const r = stages.compare(o.rows, model.rows, 'detaljplan', { rows: true }); const items = []; const features = [];
        const codes = new Map([...pg.designations(o.rows), ...pg.designations(model.rows)]); const named = (r) => [codes.get(r) || '', clean(r.formulering)].filter(Boolean).join(' ');
        const words = (x) => (x.rows[0].objekttyp === 'planomrade' ? i18n.tIn(LANG, 'plan.type.planomrade') : [named(x.rows[0]) || x.text, heights(x.rows[0], w)].filter(Boolean).join('. ')); const m2 = (x) => (x.area >= 1 ? size(x.area) : '');
        /** Draw what one side has and the other has not. */
        const draw = (k, now, was) => { const has = new Set(now.map(pg.geometryKey)); const had = new Set(was.map(pg.geometryKey)); for (const [side, rows, other] of [[1, now, had], [0, was, has]]) for (const x of /** @type {any[]} */ (rows)) { const g = geometryOf(x, side ? model : o); if (g && (!(/** @type {Set<string>} */ (other)).has(pg.geometryKey(x)) || (side && !features.some((f) => f.properties.k === k)))) features.push(feature(g, { k, n: side })); } };
        const add = (sort, name, html, now, was) => { draw(items.length, now, was); items.push({ sort, name, html, n: items.length }); };
        for (const x of r.changed) add('changed', words(x.to), `${esc(w('dp.change.was'))} <del>${esc(words(x.from))}</del><br>${esc(w('dp.change.now'))} <ins>${esc(words(x.to))}</ins>`, x.to.rows, x.from.rows);
        for (const x of r.added) add('added', words(x), `<ins>${esc(words(x))}</ins>${m2(x) ? ` (${esc(m2(x))})` : ''}`, x.rows, []);
        for (const x of r.removed) add('removed', words(x), `<del>${esc(words(x))}</del>${m2(x) ? ` (${esc(m2(x))})` : ''}`, [], x.rows);
        for (const x of r.moved) add('moved', words(x.to), `${esc(words(x.to))}: ${esc(w('dp.change.area', { from: m2(x.from) || w('dp.change.count', { n: x.from.count }), to: m2(x.to) || w('dp.change.count', { n: x.to.count }) }))}`, x.to.rows, x.from.rows);
        // The same provision with another reason for it.
        const reasons = (rows) => { const by = new Map(); for (const x of rows) { const m = clean(x.etikett); if (!m) continue; const k = traceOf(x); if (!by.has(k)) by.set(k, { rows: [], said: new Set() }); by.get(k).rows.push(x); by.get(k).said.add(m); } return by; };
        const before = reasons(o.rows);
        for (const [k, x] of reasons(model.rows)) { const was = before.get(k); const now = Array.from(x.said).sort().join(' '); const then = was ? Array.from(was.said).sort().join(' ') : ''; if (was && then !== now) add('motive', `${w('dp.change.motive')}, ${named(x.rows[0])}`, `${esc(named(x.rows[0]))}<br>${esc(w('dp.change.was'))} <del>${esc(then)}</del><br>${esc(w('dp.change.now'))} <ins>${esc(now)}</ins>`, x.rows, x.rows); }
        const shown = new Set(features.map((f) => f.properties.k));
        const html = ['changed', 'added', 'removed', 'moved', 'motive'].map((sort) => { const own = items.filter((x) => x.sort === sort); return own.length ? `<h3>${esc(w('dp.change.' + sort))}</h3><ul>${own.map((x) => `<li>${x.html}${shown.has(x.n) ? ` <button type="button" class="knapp" data-andring="${x.n}" aria-label="${esc(w('showmap') + ': ' + x.name)}">${esc(w('showmap'))}</button>` : ''}</li>`).join('')}</ul>` : ''; }).join('');
        const tail = items.length ? `<p class="verktyg"><button type="button" class="knapp" data-andring="alla">${esc(w('dp.change.all'))}</button></p><p class="liten">${esc(w('dp.change.key', { label: o.label }))}</p>` : '';
        return { html: `<p>${esc(w(items.length ? 'dp.change.lead' : 'dp.change.none', { label: o.label, n: r.same }))}</p>${tail}${html}`, features, count: items.length };
      }
      /** A Word file's text by its headings: each with its place among the file's parts and its paragraphs, a table's row as one. @param {any} doc @returns {Array<{title: string, lines: string[], at: number}>} */
      function sectionsOf(doc) {
        const out = []; const lines = (blocks) => blocks.flatMap((b) => (b.kind === 'table' ? b.rows.map((r) => r.cells.map((c) => lines(c.blocks).join(' ')).filter(Boolean).join(' | ')) : b.kind === 'box' ? lines(b.blocks) : [clean(word.wordsOf(b.nodes || []))])).filter(Boolean);
        // A part without a heading is what a bookmark cut off from the one before.
        doc.parts.forEach((p, at) => { if (p.title || !out.length) out.push({ title: p.title, lines: [], at }); out[out.length - 1].lines.push(...lines(p.blocks.filter((b, i) => i || b.kind !== 'heading'))); });
        return out;
      }
      /** What is another in the planbeskrivning than in the other version's, section by section (P-1535). @param {any} model @param {any} w @param {(part: number) => string} href */
      function textHtml(model, w, href) {
        const o = model.other; if (!o || !o.doc || !model.docs.length) return '';
        const now = sectionsOf(model.docs[0].doc); const list = textChanges.compare(sectionsOf(o.doc), now); const head = `<h3>${esc(w('dp.change.text'))}</h3>`; if (!list.length) return head + `<p>${esc(w('dp.change.text.none', { label: o.label }))}</p>`;
        const runs = (side, tag) => side.map((r) => { const s = r.text.trim(); const gap = r.text.slice(0, r.text.length - r.text.trimStart().length); return r.other && s ? `${gap}<${tag}>${esc(s)}</${tag}>` : esc(r.text); }).join(''); const row = (key, html) => `${esc(w('dp.change.' + key))} ${html}`;
        const line = (c) => (c.op === 'changed' ? row('was', runs(c.from, 'del')) + '<br>' + row('now', runs(c.to, 'ins')) : c.op === 'in' ? row('new', `<ins>${esc(c.text)}</ins>`) : row('gone', `<del>${esc(c.text)}</del>`));
        return `${head}<p>${esc(w('dp.change.text.lead', { label: o.label, n: list.length }))}</p>` + list.map((x) => `<details><summary>${esc(x.title || w('dp.change.text.start'))}${x.op === 'changed' ? '' : ` (${esc(w('dp.change.text.' + x.op))})`}</summary>${x.at >= 0 ? `<p><a href="${esc(href(now[x.at].at))}">${esc(w('dp.change.text.read'))}</a></p>` : ''}${x.changes.length ? `<ul>${x.changes.map((c) => `<li>${line(c)}</li>`).join('')}</ul>` : ''}</details>`).join('');
      }
      /**
       * The page's own parts, before the plan's text: {id, title, html}. @param {any} model @param {any} a @param {any} w
       * @param {{put: (p: any) => string, bytesWords: (n: number) => string, href?: (part: number) => string}} o  `href`: the address of a part of the planbeskrivning @returns {Array<{id: string, title: string, html: string}>}
       */
      function extras(model, a, w, o) {
        const out = []; const purpose = clean(model.info.syfte);
        if (purpose && !model.docs.length) out.push({ id: 'syfte', title: w('dp.purpose'), html: `<p>${esc(purpose)}</p>` });
        const files = papersHtml(model, w, o.put, o.bytesWords); if (files) out.push({ id: 'handlingar', title: w('dp.papers'), html: files });
        const changes = changesOf(model, a, w); if (changes) { out.push({ id: 'andringar', title: w('dp.changes', { label: model.other.label }), html: changes.html + textHtml(model, w, o.href || (() => '#text')) }); a.data.changes = { type: 'FeatureCollection', features: changes.features }; }
        return out;
      }
      /** Lead the addresses of an earlier version on to what is the same thing now. @param {any} a @param {any} known the earlier version's, {bestammelse: {id: [name, version, address, trace]}, yta: …} @returns {Record<string, Record<string, string>>} */
      function lead(a, known) {
        const out = { bestammelse: {}, yta: {} }; const here = new Set(a.areas.flatMap((x) => x.ids)); const uses = new Set(a.places.flatMap((p) => p.ids)); const by = new Map(a.areas.filter((x) => x.id).map((x) => [x.trace, x.id]));
        for (const [id, v] of Object.entries((known || {}).bestammelse || {})) if (!here.has(id) && by.has(str(v[3]))) out.bestammelse[id] = by.get(str(v[3]));
        const polygons = a.features.filter((f) => f.properties.y !== undefined).map((f) => ({ y: f.properties.y, polys: f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [] }));
        for (const [id, v] of Object.entries((known || {}).yta || {})) { const at = str(v[3]).split(',').map(Number); if (uses.has(id) || at.length !== 2 || !at.every(Number.isFinite)) continue; const hit = polygons.find((p) => p.polys.some((rings) => pg.inPolygon(at[0], at[1], rings))); if (hit && a.places[hit.y].id) out.yta[id] = a.places[hit.y].id; }
        return out;
      }
      /** What the next version is to know of this one's provisions and areas. @param {any} a */
      const links = (a) => ({ bestammelse: Object.fromEntries(a.areas.flatMap((x) => x.ids.map((id) => [id, [x.name, x.trace]]))), yta: Object.fromEntries(a.places.flatMap((p) => p.ids.map((id) => [id, [p.name, p.at.join(',')]]))) });

      // ---- the files ---------------------------------------------------------------------------------------------------------------------
      /** The plan's data as files: the national exchange format and a GeoPackage. The masked facts are written into the copy first. @param {any} model */
      async function downloads(model) {
        const out = []; await D.ensure(['export']); const exporter = D.require('io/exporters/detaljplan');
        if (model.changed) { const { engine, meta } = await datasets.ensureOpen(model.id); await engine.run("insert or replace into _meta (key, value) values ('plan', ?)", [JSON.stringify(model.info)]); meta.plan = model.info; await datasets.save(model.id); model.changed = false; }
        if (model.rows.some((r) => r.objekttyp === 'planomrade')) out.push({ ending: '-nationell.geojson', bytes: new Uint8Array(await (await exporter.toBlob(model.id)).arrayBuffer()), key: 'dp.download.national', more: 'dp.download.more' });
        out.push({ ending: '.gpkg', bytes: (await exporter.toGeoPackage(model.id)).bytes, key: 'dp.download.gpkg', more: 'dp.download.more' });
        return out;
      }
      /** The plan as a picture, for the page without script and for a letter. @param {any} model @returns {Uint8Array} */
      const still = (model) => encode(sheets.picture(model.input, { width: 1000, height: 700, list: false, idPrefix: 'karta' }).svg);
      /** What the person ought to mend. @param {any} model */
      const report = (model) => {
        const own = model.rows.filter((r) => ['anvandning', 'egenskap', 'administrativ'].includes(r.objekttyp) && (str(r.beteckning) || str(r.formulering))); const has = new Set(model.sections.filter((s) => s.motive).flatMap((s) => s.objekt.map(pg.idKey)));
        return { provisions: new Set(own.map(traceOf)).size, reasonless: new Set(own.filter((r) => !clean(r.etikett) && !has.has(pg.idKey(r.objektid))).map(traceOf)).size };
      };
      return { WORDS, TEXTS, gather, describe, textsOf, change, areasOf, legendHtml, listedHtml, extras, lead, links, downloads, still, report };
    });
})();
