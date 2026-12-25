// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A detailed plan in 3D on its website (P-1482), and a building tried against it (P-1483): one more part of docgen/plan-web's page.
 *
 * - `gather(model, o)`: the plan's height volumes (data/plan-volumes, the same as the IFC file of the building rights) and the ground they
 *   stand on: the terrain that the plan's 3D view has read or the workspace has. Without one the ground is flat, and the page says so.
 * - `building(model, id)`: a reviewed copy of a model with a place on the map: only its outside (docgen/building-web), and what the plan
 *   check (ui/kinds/plan-check-card) measured, one line for every provision that holds where it stands. What the check cannot measure is
 *   Okänt, never left out.
 * - `part(model, a, w)`: the section of the page: its words, readable without 3D, and its files. The heavy ones (three.js and the
 *   surfaces) are read first when the visitor presses the button.
 *
 * The scene is docgen/web-scene's: bodies in metres, X to the east and Y to the north of SWEREF 99 TM, counted from the plan's middle.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/plan-web-3d', ['data/plan', 'data/plan-volumes', 'data/plan-check', 'data/plan-geometry', 'data/mesh-model', 'data/geo', 'viz/plan-3d', 'docgen/web-scene', 'docgen/building-web', 'docgen/building-web-page', 'docgen/plan-web-3d-page', 'ui/kinds/plan-check-card', 'platform/turns', 'platform/text', 'ui/i18n'],
    (plan, planVolumes, planCheck, pg, meshModel, geo, plan3d, scenes, buildingWeb, buildingPage, pageFile, checkCard, turns, text, i18n) => {
      const LANG = 'sv'; const esc = text.escapeHtml; const str = (v) => (v === null || v === undefined ? '' : String(v)); const encode = (s) => new TextEncoder().encode(s);
      const num = (v, most = 1) => Number(v).toLocaleString('sv-SE', { maximumFractionDigits: most }); const level = (v) => (v < 0 ? '−' : '+') + Math.abs(v).toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
      const known = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)); const hashOf = (id) => `#bestammelse/${encodeURIComponent(id)}`;
      /** The most triangles the ground is drawn with, and how clear a height's body is. */
      const GROUND = 12000; const CLEAR = 0.42;
      /** #rrggbb as the scene's colour. */
      const colourOf = (hex, a) => { const m = /^#([0-9a-f]{6})$/i.exec(str(hex)); const n = m ? parseInt(m[1], 16) : 0xc8c8c8; return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a]; };
      const wgs = (e, n) => geo.swerefToWgs84(e, n);

      /**
       * The plan's heights and its ground. @param {any} model docgen/plan-web's, changed in place @param {{groundAt?: ((lon: number, lat: number) => number|null)|null}} [o] groundAt: the terrain read for the plan the copy was made of
       * @returns {Promise<any>} model.room
       */
      async function gather(model, o = {}) {
        const v = await planVolumes.volumesOf(model.id, o.groundAt ? { groundAt: o.groundAt } : {});
        // The check of a building reads the ground under the plan it is given, which is the copy.
        if (v.groundAt) plan3d.keepGround(model.id, v.groundAt);
        model.room = { volumes: v.volumes, left: v.left, levelled: v.levelled, groundAt: v.groundAt, building: null,
          // What the page and the search for personal data ask of it, so that they need not know this module.
          texts: () => textsOf(model), change: (instead) => change(model, instead), part: (a, w) => part(model, a, w) };
        return model.room;
      }

      // ---- a building ---------------------------------------------------------------------------------------------------------------
      /** A finding's number and its limit with their unit. */
      function amounts(f) {
        const unit = { height: 'm', absolute: 'm', area: 'm²', gross: 'm²', pitch: '°', boundary: 'm', bs39: 'm', buried: 'm' }[f.check]; const by = f.check === 'area' || f.check === 'gross' ? 0 : 1;
        const of = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? '' : f.check === 'absolute' ? level(Number(v)) + ' m' : num(v, by) + (unit === '°' ? '°' : unit ? ' ' + unit : ''));
        if (f.share !== undefined && f.value === undefined) return { value: num(f.share * 100, 0) + ' %', limit: '' };
        return { value: of(f.value), limit: of(f.limit) };
      }
      /**
       * A building tried against the plan, for the page. @param {any} model after `gather` @param {string} id a reviewed copy of the model @param {any[]} list the workspace's datasets, for the property boundaries
       * @returns {Promise<any>} model.room.building: {body, findings: [{status, title, value, limit, said, ids}]}
       */
      async function building(model, id, list) {
        const room = model.room; const w = (key, params) => i18n.tIn(LANG, 'planweb.page.dp.room.' + key, params); const result = await checkCard.run(id, model.id, list); const b = result.building; const place = b.place;
        const m = await buildingWeb.gather(id); const c = await buildingWeb.choose(m, Object.assign(buildingWeb.defaults(m), { scope: 'outside', drawings: false, basics: false, sets: [], lang: LANG }));
        // Its heights as the model says them; when it does not, or the plan's ground is not known, it stands with its lowest point on the ground.
        const mid = b.ring.reduce((s, p) => [s[0] + p[0] / b.ring.length, s[1] + p[1] / b.ring.length], [0, 0]); const own = room.levelled && Number.isFinite(place.z0) && place.z0 !== null; const under = !own && room.groundAt ? room.groundAt(...wgs(mid[0], mid[1])) : !own && room.levelled && room.volumes.length ? Math.min(...room.volumes.map((v) => v.bottom)) : 0; const lift = own ? place.z0 : (Number(under) || 0) - b.base;
        const by = new Map(); const pace = turns.pace();
        // The ground is the plan's, not the model's own.
        for (const p of c.parts.filter((x) => !/^Ifc(Site|GeographicElement)/.test(x.cls))) {
          for (const x of p.pieces) {
            const key = x.colour.join(' '); if (!by.has(key)) by.set(key, { colour: x.colour, pos: [], index: [] }); const to = by.get(key); const from = to.pos.length / 3;
            for (let i = 0; i < x.pos.length; i += 3) { const [e, n] = place.toTM(x.pos[i] + c.origin[0], x.pos[i + 1] + c.origin[1]); to.pos.push(e, n, x.pos[i + 2] + c.origin[2] + lift); }
            for (const i of x.index) to.index.push(from + i);
          }
          if (pace.due()) await pace.rest();
        }
        const findings = result.findings.filter((f) => f.check !== 'complement').map((f) => {
          // Another dataset's name is the workspace's own matter.
          const g = f.sources && f.sources.length ? Object.assign({}, f, { sources: [w('sources')] }) : f; const words = checkCard.wordsOf(g, LANG);
          return Object.assign({ status: f.status, title: words.title, said: [words.said, words.assumed].filter(Boolean).join(' '), ids: f.rows.map((r) => plan.normId(r.objektid)).filter(Boolean) }, amounts(f));
        });
        room.building = { pieces: Array.from(by.values()), findings, samples: b.samples || [], told: !own, ground: result.ground.from, failed: findings.some((f) => f.status === 'fail') };
        return room.building;
      }
      /** The texts of a building's findings, which hold the model's own names of storeys. @param {any} model @returns {string[]} */
      const textsOf = (model) => (model.room && model.room.building ? model.room.building.findings.map((f) => f.said).filter(Boolean) : []);
      /** @param {any} model changed in place @param {Map<string, string>} instead */
      function change(model, instead) {
        const to = (v) => (instead.has(v) ? /** @type {string} */ (instead.get(v)) : v);
        if (model.room && model.room.building) for (const f of model.room.building.findings) f.said = to(f.said);
      }

      // ---- the bodies ---------------------------------------------------------------------------------------------------------------
      const open = (ring) => { const out = []; for (const p of ring) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.005) out.push([p[0], p[1]]); } while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 0.005) out.pop(); return out; };
      /** Polygons as a list of open rings with their triangles, in turns: an outline may have thousands of corners. */
      async function flat(polys, pace) {
        const out = []; for (const rings of polys.map((rings) => rings.map(open).filter((r) => r.length >= 3)).filter((r) => r.length)) { const [x0, y0] = rings[0][0]; out.push({ rings, points: rings.flat(), index: await meshModel.triangulateInTurns(rings.map((r) => r.map((p) => [p[0] - x0, p[1] - y0, 0])), pace) }); }
        return out;
      }
      /** Raises polygons from `under` to `over`: its floor, its top and its sides. */
      async function raised(polys, under, over, colour) {
        const pos = []; const index = []; const pace = turns.pace();
        for (const { rings, points, index: tri } of await flat(polys, pace)) {
          const from = pos.length / 3; const n = points.length; for (const z of [under, over]) for (const p of points) pos.push(p[0], p[1], z);
          for (let i = 0; i + 2 < tri.length; i += 3) index.push(from + tri[i], from + tri[i + 2], from + tri[i + 1], from + n + tri[i], from + n + tri[i + 1], from + n + tri[i + 2]);
          let at = from; for (const r of rings) { for (let i = 0; i < r.length; i++) { const a = at + i; const b = at + ((i + 1) % r.length); index.push(a, b, b + n, a, b + n, a + n); } at += r.length; }
        }
        return { colour, pos, index };
      }
      /** Lays polygons on the ground: triangles whose sides are no longer than `step`, so that they follow it. */
      async function laid(polys, zAt, step, colour) {
        const pos = []; const index = []; const pace = turns.pace();
        for (const { points, index: tri } of await flat(polys, pace)) {
          const list = []; const at = new Map(); for (let i = 0; i + 2 < tri.length; i += 3) list.push([points[tri[i]], points[tri[i + 1]], points[tri[i + 2]]]);
          const corner = (p) => { const key = p[0].toFixed(3) + ' ' + p[1].toFixed(3); let k = at.get(key); if (k === undefined) { k = pos.length / 3; at.set(key, k); pos.push(p[0], p[1], zAt(p[0], p[1])); } return k; };
          while (list.length) {
            const t = /** @type {number[][]} */ (list.pop()); const d = [0, 1, 2].map((k) => Math.hypot(t[k][0] - t[(k + 1) % 3][0], t[k][1] - t[(k + 1) % 3][1])); const k = d.indexOf(Math.max(...d));
            if (d[k] > step) { const a = t[k]; const b = t[(k + 1) % 3]; const c = t[(k + 2) % 3]; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; list.push([a, m, c], [m, b, c]); } else index.push(corner(t[0]), corner(t[1]), corner(t[2]));
            if (pace.due()) await pace.rest();
          }
        }
        return { colour, pos, index };
      }
      /** The scene's bodies and what each is. @param {any} model @param {any} a docgen/plan-web-detail's areas @param {any} w */
      async function bodiesOf(model, a, w) {
        const room = model.room; const list = []; const about = []; const at = new Map(); a.areas.forEach((x, i) => { for (const id of x.ids) if (!at.has(id)) at.set(id, i); });
        const uses = a.places.map((p, y) => ({ p, y, area: planCheck.areaOf(p.rows[0]) })).filter((x) => x.area && x.area.polys.length); const pts = uses.flatMap((x) => x.area.polys.flatMap((r) => r[0])).concat(room.volumes.flatMap((v) => v.polys.flatMap((r) => r[0])));
        if (!pts.length) return null;
        const box = pts.reduce((m, p) => [Math.min(m[0], p[0]), Math.min(m[1], p[1]), Math.max(m[2], p[0]), Math.max(m[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]); const mid = [Math.round((box[0] + box[2]) / 2), Math.round((box[1] + box[3]) / 2)];
        // The ground: the terrain where there is one, and flat where it ends or is not known.
        const low = room.volumes.length ? Math.min(...room.volumes.map((v) => v.bottom)) : 0; const read = (e, n) => { const p = wgs(e, n); const z = room.groundAt ? room.groundAt(p[0], p[1]) : null; return Number.isFinite(z) && z !== null ? Number(z) : null; };
        const zAt = (e, n) => { const z = read(e, n); return z === null ? low : z; }; const floor = room.groundAt ? Math.floor(Math.min(low, ...uses.map((x) => { const p = pg.pole(x.area.polys[0], 1); return zAt(p[0], p[1]); }))) : Math.floor(low);
        const size = uses.reduce((n, x) => n + x.area.area, 0); const step = room.groundAt ? Math.max(2, Math.sqrt((size * 4) / GROUND)) : Infinity;
        const near = (piece, up = 0) => { for (let i = 0; i < piece.pos.length; i += 3) { piece.pos[i] -= mid[0]; piece.pos[i + 1] -= mid[1]; piece.pos[i + 2] += up - floor; } return { colour: piece.colour, pos: Float32Array.from(piece.pos), index: Uint32Array.from(piece.index) }; };
        for (const { p, y, area } of uses) { list.push({ pieces: [near(await laid(area.polys, zAt, step, colourOf(plan.fillOf(p.lead), 1)))] }); about.push({ s: 'yta', y, i: -1, name: p.name, words: p.size }); }
        const useAt = (x, y) => uses.find((u) => u.area.polys.some((rings) => pg.inPolygon(x, y, rings)));
        const heights = [];
        for (const v of room.volumes) {
          const inside = pg.pole(v.polys[0], 1); const use = useAt(inside[0], inside[1]); const id = plan.normId(v.row.objektid); const i = at.has(id) ? at.get(id) : -1; const upper = plan3d.heightOf(v.row).absolute !== null || (known(v.row.underkant) && known(v.row.overkant));
          // One that stands on the ground goes down to it also where the ground falls.
          const under = known(v.row.underkant) || !room.groundAt ? v.bottom : Math.min(v.bottom, ...v.polys.flatMap((rings) => rings[0].map((q) => zAt(q[0], q[1])))); const top = v.bottom + v.height;
          const words = known(v.row.underkant) && upper ? w('dp.room.between', { from: level(v.bottom), to: level(top) }) : upper ? w('dp.room.zero', { to: level(top), height: num(v.height) }) : w('dp.room.over', { height: num(v.height) }) + (room.levelled ? ' ' + w('dp.room.top', { to: level(top) }) : '');
          const name = i >= 0 ? a.areas[i].name : [str(v.name), str(v.text)].filter(Boolean).join(' '); heights.push({ body: list.length, i, name, words });
          list.push({ pieces: [near(await raised(v.polys, under, top, colourOf(use ? plan.fillOf(use.p.lead) : '#c8c8c8', CLEAR)))] }); about.push({ s: 'hojd', y: -1, i, name, words });
        }
        let house = -1; if (room.building) { house = list.length; list.push({ pieces: room.building.pieces.map((x) => near({ colour: x.colour, pos: x.pos.slice(), index: x.index })) }); about.push({ s: 'byggnad', y: -1, i: -1, name: w('dp.room.building'), words: '' }); }
        return { list, about, heights, house };
      }

      // ---- the section ----------------------------------------------------------------------------------------------------------------
      const STATUS = { ok: 'ja', fail: 'nej', unknown: 'okant' };
      /** The findings, and every other provision that holds where the building stands. The time to carry the plan out in is no provision a building is tried against (P-1711). @param {any} model @param {any} a @returns {any[]} */
      function rowsOf(model, a) {
        const b = model.room.building; const at = new Map(); a.areas.forEach((x, i) => { for (const id of x.ids) if (!at.has(id)) at.set(id, i); }); const out = b.findings.map((f) => Object.assign({}, f, { areas: Array.from(new Set(f.ids.map((id) => at.get(id)).filter((i) => i !== undefined))) }));
        const said = new Set(out.flatMap((f) => f.areas)); const holds = new Set(a.everywhere); const within = (rows) => rows.some((r) => { const x = planCheck.areaOf(r); return x && b.samples.some((p) => p[0] >= x.box[0] && p[0] <= x.box[2] && p[1] >= x.box[1] && p[1] <= x.box[3] && x.polys.some((rings) => pg.inPolygon(p[0], p[1], rings))); });
        for (const p of a.places) if (within([p.rows[0]])) { for (const o of p.whole) holds.add(o); for (const o of p.part) { const own = model.rows.filter((r) => a.areas[a.objects[o][0]].ids.includes(plan.normId(r.objektid))); if (within(own) || own.some((r) => !planCheck.areaOf(r))) holds.add(o); } }
        const rest = Array.from(new Set(Array.from(holds, (o) => a.objects[o][0]))).filter((i) => !said.has(i) && a.areas[i].trace !== 'time').sort((x, y) => x - y);
        return out.concat(rest.map((i) => ({ status: 'unknown', title: '', value: '', limit: '', said: '', areas: [i] })));
      }
      /**
       * The section of the page. @param {any} model @param {any} a @param {(key: string, params?: any) => string} w
       * @returns {Promise<{id: string, title: string, html: string, files: Record<string, Uint8Array>, scripts: string[], css: string, licence: string}|null>} null for a plan without areas
       */
      async function part(model, a, w) {
        const room = model.room; const got = room ? await bodiesOf(model, a, w) : null; if (!got) return null;
        const nameOf = (i, name) => (i >= 0 && a.areas[i].id ? `<a href="${esc(hashOf(a.areas[i].id))}">${esc(a.areas[i].name)}</a>` : esc(name)); const status = (s) => `<strong class="utfall ${STATUS[s]}">${esc(i18n.tIn(LANG, 'plancheck.status.' + s))}</strong>`;
        const surfaces = await scenes.encode(got.list); const three = await scenes.three(); const kb = Math.round((three.length + JSON.stringify(surfaces).length) / 1000);
        const switches = [got.heights.length ? `<label><input type="checkbox" checked data-rum-visa="hojd">${esc(w('dp.room.heights'))}</label>` : '', got.house >= 0 ? `<label><input type="checkbox" checked data-rum-visa="byggnad">${esc(w('dp.room.building'))}</label>` : ''].join('');
        const button = (key, act, label) => `<button type="button" class="knapp" data-rum="${act}"${label ? ` aria-label="${esc(w(label))}" title="${esc(w(label))}"` : ''}>${key}</button>`;
        // Equal heights of one provision are told once, with how many areas they are.
        const lines = new Map(); for (const x of got.heights) { const k = x.i + '\u0000' + x.name + '\u0000' + x.words; if (!lines.has(k)) lines.set(k, Object.assign({ bodies: [] }, x)); lines.get(k).bodies.push(x.body); }
        const heights = lines.size ? `<table><thead><tr><th scope="col">${esc(w('dp.room.provision'))}</th><th scope="col">${esc(w('dp.room.height'))}</th></tr></thead><tbody>${Array.from(lines.values(), (x) => `<tr><td>${nameOf(x.i, x.name)}${x.bodies.length > 1 ? ` <span class="liten">(${esc(w('dp.room.areas', { n: x.bodies.length }))})</span>` : ''}</td><td>${esc(x.words)} <button type="button" class="knapp" data-rum-mark="${x.bodies.join(' ')}" aria-label="${esc(w('dp.room.show.this', { name: x.name }))}">${esc(w('dp.room.show'))}</button></td></tr>`).join('')}</tbody></table>` : `<p>${esc(w('dp.room.none'))}</p>`;
        const left = Array.from(new Set(room.left.map((r) => { const i = a.areas.findIndex((x) => x.ids.includes(plan.normId(r.objektid))); return i >= 0 ? a.areas[i].name : str(r.formulering); }).filter(Boolean)));
        let tried = '';
        if (room.building) {
          const rows = rowsOf(model, a); const count = (s) => rows.filter((r) => r.status === s).length;
          tried = `<h3 id="provning">${esc(w('dp.room.tried'))}</h3><p>${esc(w('dp.room.basis'))}</p><p>${esc(w('dp.room.count', { ok: count('ok'), fail: count('fail'), unknown: count('unknown') }))}</p>`
            + `<div class="tabell"><table class="utfallen" role="table"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">${esc(w('dp.room.provision'))}</th><th role="columnheader" scope="col">${esc(w('dp.room.measured'))}</th><th role="columnheader" scope="col">${esc(w('dp.room.limit'))}</th><th role="columnheader" scope="col">${esc(w('dp.room.outcome'))}</th></tr></thead><tbody role="rowgroup">${rows.map((r) => `<tr role="row"><td role="cell">${r.areas.length ? r.areas.map((i) => nameOf(i, '')).join('<br>') : esc(r.title)}${r.areas.length && r.title ? `<br><span class="liten">${esc(r.title)}</span>` : ''}</td><td role="cell" data-ord="${esc(w('dp.room.measured'))}">${esc(r.value || '–')}</td><td role="cell" data-ord="${esc(w('dp.room.limit'))}">${esc(r.limit || '–')}</td><td role="cell">${status(r.status)}<br><span class="liten">${esc(r.said || w('dp.room.unmeasured'))}</span></td></tr>`).join('')}</tbody></table></div>`
            + `<p class="liten">${esc(w(room.building.told ? 'dp.room.stands' : 'dp.room.levels'))}</p>`;
        }
        const html = `<p>${esc(w('dp.room.lead'))}</p><p class="verktyg"><button type="button" class="knapp" id="rum-oppna">${esc(w('dp.room.open'))}</button> <span class="liten">${esc(w('dp.room.size', { size: num(kb / 1000) }))}</span></p><noscript><p>${esc(w('dp.room.noscript'))}</p></noscript>`
          + `<div id="rum" hidden data-laser="${esc(w('dp.room.loading'))}" data-fel="${esc(w('dp.room.failed'))}"><div id="rumyta"></div><p id="rum-valt" class="liten" role="status"></p><div class="verktyg">${button(esc(w('dp.room.whole')), 'hela')}${button('+', 'in', 'zoomin')}${button('−', 'ut', 'zoomout')}${button('↺', 'v', 'dp.room.left')}${button('↻', 'h', 'dp.room.right')}${button(esc(w('dp.room.above')), 'ovan')}${switches}</div></div>`
          + `<p class="liten">${esc(w(room.groundAt ? 'dp.room.ground' : 'dp.room.flat'))}</p>${tried}<h3>${esc(w('dp.room.heights'))}</h3>${heights}${left.length ? `<p>${esc(w('dp.room.lost', { names: left.join('; ') }))}</p>` : ''}`;
        const data = { surfaces, bodies: got.about, texts: { label: w('dp.room.label'), nomodel: w('dp.room.nomodel') } };
        return { id: 'tredim', title: w(room.building ? 'dp.room.title.building' : 'dp.room.title'), html, scripts: ['tredim-sida.js'], css: pageFile.CSS, licence: `\n${w('dp.room.licence')}\n\n${buildingPage.MIT}\n`,
          files: { 'tredim-sida.js': encode(pageFile.code(scenes.viewer)), 'tredim.js': encode('window.dmPlan3d = ' + JSON.stringify(data) + ';\n'), 'three.js': encode(three) } };
      }
      return { gather, building, textsOf, change, bodiesOf, rowsOf, part };
    });
})();
