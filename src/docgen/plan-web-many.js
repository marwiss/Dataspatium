// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * All of a municipality's detailed plans in one map, for the website that docgen/plan-web builds (P-1485). Each plan is read and drawn by
 * docgen/plan-web-detail as on a website of its own, and this puts them together: far off the plan areas by how far each plan has come, with
 * their names; near the plans' own symbols; and at a place what every plan there says, plan by plan. The page's script is the detailed
 * plan's own (docgen/plan-web-detail-page), which takes `plans` beside the rest.
 *
 * A municipality may have hundreds of plans, and a phone is to open the page: karta.js holds the plan areas alone, and what a plan says is a
 * file of its own (planer/<name>.js, taken as a script when the map comes near it or an address asks for it), with the same in words as a page
 * beside it (planer/<name>.html, without script). sok.js, the words to search among, is taken with the first search (P-1563).
 *
 * The lasting addresses are those of a detailed plan, and #plan/<object identity> for a plan. Its functions are those that docgen/plan-web
 * asks of docgen/plan-web-detail.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/plan-web-many', ['data/plan', 'data/plan-stages', 'data/geo', 'platform/text', 'platform/turns', 'ui/i18n', 'docgen/word-html', 'docgen/web-package', 'docgen/plan-web-detail', 'docgen/plan-web-detail-page'],
    (plan, stages, geo, text, turns, i18n, word, webPackage, detail, { digest }) => {
      const LANG = 'sv'; const esc = text.escapeHtml; const str = (v) => (v === null || v === undefined ? '' : String(v)); const clean = (v) => str(v).replace(/\s+/g, ' ').trim();
      const hashOf = (kind, id) => `#${kind}/${encodeURIComponent(id)}`; const said = (key) => i18n.tIn(LANG, 'planweb.page.' + key);
      /** The page's words that are this map's own, in place of a detailed plan's. */
      const OWN = ['skip.areas', 'map.label', 'noscript', 'whole', 'search', 'areas', 'areas.how', 'data', 'stage', 'dp.still', 'dp.outsideplan', 'dp.outsidehow', 'dp.nosuchplace', 'dp.zoomlabels', 'noarea', 'download.geojson', 'dp.download.svg'];
      const WORDS = Object.assign({}, detail.WORDS, Object.fromEntries(OWN.map((k) => [k, 'many.' + k.replace(/^dp\./, '')])), { 'dp.everything': 'many.provisions' });
      const TEXTS = detail.TEXTS.concat('everything', 'zoomplans', 'severalplans', 'site', 'noplan', 'goneplan', 'loading', 'notloaded');
      /** How a plan area is drawn far off, by how far the plan has come: told apart by the line as well as by the colour. */
      const LOOKS = { lagakraft: { stroke: '#0b4f8a', fill: 'rgba(11,79,138,0.18)', dash: null }, antagen: { stroke: '#0b4f8a', fill: 'rgba(11,79,138,0.06)', dash: [14, 5] }, pagar: { stroke: '#9c2f00', fill: 'rgba(156,47,0,0.08)', dash: [6, 5] }, okand: { stroke: '#4a515c', fill: 'rgba(74,81,92,0.06)', dash: [2, 4] } };
      const lookOf = (stage) => (LOOKS[stage] ? stage : ['arbete', 'samrad', 'granskning'].includes(stage) ? 'pagar' : 'okand');

      /**
       * The plans as one model. @param {Array<{model: any, site?: string}>} list each from plan-web-detail's gather, with the address of its own website
       * @param {{kommun: string}} o @returns {any}
       */
      function join(list, o) {
        const plans = list.map((x) => { const stage = stages.stageOf(x.model.info); return { model: x.model, site: x.site || '', stage, day: stages.dayOf(x.model.info, stage), links: linksOf(x.model.info) }; });
        const title = o.kommun ? i18n.tIn(LANG, 'planweb.page.many.title', { name: o.kommun }) : said('many.title.plain');
        return { kind: 'detaljplaner', title, info: { namn: title, kommun: o.kommun }, plans, rows: [], docs: [], sections: [], files: [], papers: [], other: null, missing: [] };
      }
      /** The addresses of the plan's own papers, as its data names them. @param {any} info */
      const linksOf = (info) => (Array.isArray(info.handlingar) ? info.handlingar : []).map((x) => [clean(x.namn || x.roll), word.address(str(x.lank))]).filter(([name, href]) => name && /^https?:/i.test(href));
      /** @param {any} model @returns {string[]} */
      const textsOf = (model) => [model.title, str(model.info.kommun)].concat(model.plans.flatMap((p) => detail.textsOf(p.model)));
      /** @param {any} model changed in place @param {Map<string, string>} instead */
      function change(model, instead) {
        const turn = (s) => (instead.has(s) ? str(instead.get(s)) : s); model.title = turn(model.title); model.info.namn = turn(model.info.namn); model.info.kommun = turn(model.info.kommun);
        for (const p of model.plans) { detail.change(p.model, instead); p.links = linksOf(p.model.info); }
      }
      /** The stage in words, with its day. */
      const stageWords = (p) => [lookOf(p.stage) === 'okand' ? said(p.stage === stages.ENDED ? 'many.ended' : 'many.nostage') : said('stage.' + p.stage), p.day].filter(Boolean).join(' ');

      /**
       * Every plan's provisions, areas and drawing after one another, each counted on from the ones before. @param {any} model @param {(key: string, params?: any) => string} w
       * @returns {Promise<any>} as plan-web-detail's areasOf, with `parts`: each plan's own
       */
      async function areasOf(model, w) {
        const areas = []; const groups = []; const groupAt = new Map(); const symbols = []; const symbolAt = new Map(); const features = []; const places = []; const objects = []; const swatches = []; const parts = []; const plans = []; const lines = new Set(); let unplaced = 0; const pace = turns.pace(); const taken = new Set(); const names = new Set(); const pieces = []; const words = [];
        const at = (list, map, key, x) => { if (!map.has(key)) { map.set(key, list.length); list.push(x); } return map.get(key); };
        const own = at(groups, groupAt, 'plan', { id: 'plan', label: w('many.areas') });
        for (const [k, p] of model.plans.entries()) {
          const a = await detail.areasOf(p.model, w); const name = p.model.title; let id = plan.normId(p.model.info.objektid) || webPackage.slug(name, 'plan'); for (let n = 2, base = id; taken.has(id); n++) id = `${base}-${n}`; taken.add(id);
          const area = areas.length; const facts = [[w('many.fact.stage'), stageWords(p)]]; areas.push({ id: '', ids: [], name, group: own, facts, motives: [], sections: [], trace: '', plan: k }); swatches.push('');
          const base = areas.length; const firstObject = objects.length; const firstPlace = places.length; const group = a.groups.map((g) => at(groups, groupAt, g.id + '|' + g.label, g)); const look = a.symbols.map((s) => at(symbols, symbolAt, JSON.stringify(s), s));
          a.areas.forEach((x, i) => { areas.push(Object.assign({}, x, { group: group[x.group], facts: [[w('many.fact.plan'), name]].concat(x.facts), trace: `${id}|${x.trace}`, plan: k })); swatches.push(a.coded.has(i) ? '' : a.swatches[i].replace(/tecken-t/g, `tecken-p${k}t`)); });
          for (const [i, m, v] of a.objects) objects.push([i + base, m, v]);
          for (const f of a.features) { const q = f.properties; features.push(Object.assign({}, f, { properties: Object.assign({}, q, { i: q.p ? area : q.i < 0 ? -1 : q.i + base, g: q.p ? own : group[q.g] || 0, s: look[q.s] }, q.p ? { p: k + 1 } : {}, q.o === undefined ? {} : { o: q.o + firstObject }, q.y === undefined ? {} : { y: q.y + firstPlace }) })); }
          for (const x of a.places) places.push(Object.assign({}, x, { whole: x.whole.map((o) => o + firstObject), part: x.part.map((o) => o + firstObject), plan: k }));
          a.lineTypes.forEach((x) => lines.add(x)); unplaced += a.unplaced;
          // What the plan's own file holds, counted from its own first; the page counts it on when it takes it.
          const seen = a.areas.map((x) => ({ id: x.id, ids: x.ids, name: x.name, group: group[x.group], facts: x.facts, motives: x.motives, sections: [] }));
          pieces.push(JSON.stringify({ areas: seen, objects: a.objects, everywhere: a.everywhere, places: a.data.places, edges: a.data.edges, blocks: a.data.blocks, geo: { type: 'FeatureCollection', features: a.features.filter((f) => !f.properties.p).map((f) => Object.assign({}, f, { properties: Object.assign({}, f.properties, { g: group[f.properties.g] || 0, s: look[f.properties.s] }) })) } }));
          for (const x of a.areas) if (x.id) words.push([k, x.id, x.name, x.motives.join(' ')]);
          const short = name.replace(/^(?:förslag till )?(?:ändring av )?detaljplan(?:en)? för\s+/i, ''); let file = webPackage.slug(short); for (let n = 2, first = file; names.has(file); n++) file = `${first}-${n}`; names.add(file);
          parts.push(a); plans.push({ file, v: digest(pieces[k]), has: Array.from(new Set(a.areas.concat(a.places).flatMap((x) => x.ids).map(digest))).join(' '), id, name, short, look: lookOf(p.stage), stage: stageWords(p), site: p.site, everywhere: [] });
          if (pace.due()) await pace.rest();
        }
        return { areas, groups, symbols, features, unplaced, address: 'bestammelse', places, objects, everywhere: [], swatches, lineTypes: Array.from(lines), parts, plans, pieces, words,
          data: { kind: 'detaljplaner', address: 'bestammelse', objects: [], everywhere: [], places: [], edges: [], blocks: [], plans, looks: LOOKS, words: digest(JSON.stringify(words)),
            areas: plans.map((p, k) => Object.assign({}, areas.find((x) => x.plan === k), { trace: undefined })), geo: { type: 'FeatureCollection', features: features.filter((f) => f.properties.p).map((f) => Object.assign({}, f, { properties: Object.assign({}, f.properties, { i: f.properties.p - 1 }) })) } } };
      }

      /** The legend: the plan areas far off, then the plans' uses, lines and signs, each once. A designation (e1 …) means one thing in one plan and another in the next: it is told with its plan. @param {any} a */
      function legendHtml(a) {
        const swatch = (l) => `<svg width="36" height="20" viewBox="0 0 36 20" aria-hidden="true"><rect x="2" y="2" width="32" height="16" fill="${l.fill}" stroke="${l.stroke}" stroke-width="2.5"${l.dash ? ` stroke-dasharray="${l.dash.join(' ')}"` : ''}/></svg>`;
        const far = Object.keys(LOOKS).filter((k) => a.plans.some((p) => p.look === k)); const seen = new Set();
        const once = a.swatches.map((s, i) => { const x = a.areas[i]; const key = x.group + '|' + x.name; if (!s || seen.has(key)) return ''; seen.add(key); return s; });
        return `<h3>${esc(said('many.areas'))}</h3><ul>${far.map((k) => `<li>${swatch(LOOKS[k])}<span>${esc(said('many.look.' + k))}</span></li>`).join('')}</ul>${detail.legendHtml(Object.assign({}, a, { swatches: once }))}`;
      }
      /** The plans by name, for the contents. @param {any} a */
      const byName = (a) => a.plans.map((p, k) => ({ p, k })).sort((x, y) => x.p.short.localeCompare(y.p.short, 'sv', { numeric: true }));
      /** @param {any} a */
      const contentsHtml = (a) => byName(a).map(({ p }) => `<li><a href="${esc(hashOf('plan', p.id))}">${esc(p.name)}</a> <span class="liten">${esc(p.stage)}</span></li>`).join('');
      /** A plan's website and papers. @param {any} p @param {any} m @param {any} w @param {string} up the way to the page's folder from here */
      const linkList = (p, m, w, up) => { const links = (p.site ? [[w('dp.site'), /^https?:/i.test(p.site) ? p.site : up + p.site]] : []).concat(m.links); return links.length ? `<ul>${links.map(([name, to]) => `<li><a href="${esc(to)}" rel="noopener">${esc(name)}</a></li>`).join('')}</ul>` : ''; };
      /** Every plan with its facts and the way to all that holds in it. @param {any} a @param {any} w @param {Set<string>} _taken @param {any} model */
      function listedHtml(a, w, _taken, model) {
        return byName(a).map(({ p, k }) => {
          const m = model.plans[k]; const href = hashOf('plan', p.id); const purpose = clean(m.model.info.syfte);
          return `<article id="${esc('plan/' + p.id)}" data-titel="${esc(p.name)}" data-adress="${esc(href)}" data-omraden="${k}"><h3>${esc(p.name)}</h3>`
            + `<p class="verktyg"><button type="button" class="knapp" data-visa="" aria-label="${esc(w('showmap') + ': ' + p.name)}">${esc(w('showmap'))}</button><button type="button" class="knapp" data-lank="${esc(href)}" data-titel="${esc(p.name)}" aria-label="${esc(w('copy') + ': ' + p.name)}">${esc(w('copy'))}</button></p>`
            + `<div class="brod"><p>${esc(p.stage)}</p>${purpose ? `<p>${esc(purpose)}</p>` : ''}</div><p><a href="planer/${esc(p.file)}.html">${esc(w('many.provisions'))}<span class="dold">: ${esc(p.name)}</span></a></p>${linkList(p, m, w, '')}</article>`;
        }).join('\n');
      }
      /**
       * The files of the plans, each with its data and its page. @param {any} a @param {any} model @param {any} w @param {(title: string) => string} head a page's head, beside the start page
       * @returns {Promise<Record<string, Uint8Array>>}
       */
      async function files(a, model, w, head) {
        const out = /** @type {Record<string, Uint8Array>} */ ({}); const encode = (s) => new TextEncoder().encode(s); const pace = turns.pace();
        for (const [k, p] of a.plans.entries()) {
          out[`planer/${p.file}.js`] = encode(`dmDel(${k}, ${a.pieces[k]});\n`); const purpose = clean(model.plans[k].model.info.syfte);
          // Its headings one step up, under the plan's name, and its links to the map on the start page.
          const listed = detail.listedHtml(a.parts[k], w, new Set()).replace(/<(\/?)h([34])>/g, (_m, end, n) => `<${end}h${Number(n) - 1}>`).replace(/ href="#/g, ' href="../index.html#');
          out[`planer/${p.file}.html`] = encode(head(p.name).replace('href="stil.css"', 'href="../stil.css"') + `<body><main class="text" id="text"><p><a href="${esc('../index.html' + hashOf('plan', p.id))}">${esc(w('many.back'))}</a></p><h1>${esc(p.name)}</h1><p>${esc(p.stage)}</p>${purpose ? `<p>${esc(purpose)}</p>` : ''}${linkList(p, model.plans[k], w, '../')}<div class="omraden">${listed}</div></main></body></html>\n`);
          if (pace.due()) await pace.rest();
        }
        out['sok.js'] = encode(`window.dmSok = ${JSON.stringify(a.words)};\n`); return out;
      }
      /** What the next version is to know of this one. @param {any} a */
      const links = (a) => Object.assign(detail.links(a), { plan: Object.fromEntries(a.plans.map((p) => [p.id, p.name])) });
      /** The plan areas as a picture, for the page without script. @param {any} _model @param {any} a @returns {Uint8Array} */
      function still(_model, a) {
        const W = 1000; const own = a.features.filter((f) => f.properties.p); let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
        const polys = own.map((f) => ({ l: LOOKS[a.plans[f.properties.p - 1].look], name: a.plans[f.properties.p - 1].name, rings: (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []).flat().map((r) => r.map((p) => { const m = geo.fromWgs84(p[0], p[1], 3857) || [0, 0]; x0 = Math.min(x0, m[0]); x1 = Math.max(x1, m[0]); y0 = Math.min(y0, m[1]); y1 = Math.max(y1, m[1]); return m; })) }));
        const side = Math.max(x1 - x0, y1 - y0, 1); const s = polys.length ? (W - 40) / side : 1; const width = polys.length ? Math.round((x1 - x0) * s) + 40 : W; const height = polys.length ? Math.round((y1 - y0) * s) + 40 : 100; const n = (v) => Math.round(v * 10) / 10;
        return new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#ffffff"/>${polys.map((p) => `<path d="${p.rings.map((r) => 'M' + r.map((q) => `${n((q[0] - x0) * s + 20)} ${n((y1 - q[1]) * s + 20)}`).join('L') + 'Z').join('')}" fill="${p.l.fill}" fill-rule="evenodd" stroke="${p.l.stroke}" stroke-width="2"${p.l.dash ? ` stroke-dasharray="${p.l.dash.join(' ')}"` : ''}><title>${esc(p.name)}</title></path>`).join('')}</svg>`);
      }
      /** @param {any} model */
      const report = (model) => model.plans.map((p) => detail.report(p.model)).reduce((s, r) => ({ provisions: s.provisions + r.provisions, reasonless: s.reasonless + r.reasonless }), { provisions: 0, reasonless: 0 });
      return { WORDS, TEXTS, LOOKS, join, textsOf, change, areasOf, legendHtml, contentsHtml, listedHtml, files, extras: () => [], lead: detail.lead, links, downloads: async () => [], still, report };
    });
})();
