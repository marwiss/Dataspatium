// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A detailed plan's own part of the website's script (P-1478, P-1479, P-1481, P-1484). `detail` is a standalone function that sida.js
 * carries beside docgen/plan-web-page's `page`, which calls it with what it shares: it draws the plan's symbols, boundaries and designations
 * (the very functions of viz/plan-symbols and viz/plan-labels, every designation in view or none), tells everything that holds at a place
 * in the map, by pointer or keyboard, opens a use area or a place by its lasting address, and shows what changed since another version.
 * It writes text, never markup, and fetches nothing. With `plans` (docgen/plan-web-many, P-1485) the map holds many plans: far off it shows
 * the plan areas and their names, and what holds at a place is told plan by plan. What a plan
 * says is a file of its own (planer/…, P-1563), a script of the site that is taken when the map is near the plan or an address asks for it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/plan-web-detail-page', ['viz/plan-symbols', 'viz/plan-labels'], (symbols, labels) => {
    /** A short name of an identity or of a file's content. @param {string} s */
    const digest = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
    /** @param {any} o what docgen/plan-web-page shares @param {any} S viz/plan-symbols' drawing @param {any} L viz/plan-labels' placing @param {(s: string) => string} digest */
    function detail(o, S, L, digest) {
      const { win, O, plan, T, $, all, make, link, head, hashOf, addressed, say, wide, put, shows, under, uncover, fitTo, panel, bring, learn, show } = o;
      const ratio = win.devicePixelRatio || 1; const kept = new Map(); const cached = (k, fn) => { if (!kept.has(k)) kept.set(k, fn()); return kept.get(k); };
      const NEAR = 8; const LONG = 280; const CLOSE = () => ({ padding: [40, 40, 40 + under(), 60], maxZoom: 19 }); let map = /** @type {any} */ (null); let source = /** @type {any} */ (null); let signs = /** @type {any} */ (null); let note = /** @type {any} */ (null);

      // ---- the drawing --------------------------------------------------------------------------------------------------------------
      const ctx = O ? document.createElement('canvas').getContext('2d') : null; const RANK = ['sec', 'both', 'prop', 'use', 'plan'];
      const drawn = (zIndex, fn) => new O.style.Style({ zIndex, renderer: (c, st) => fn(st.context, c, st.pixelRatio, st) });
      /** Every line of a geometry as the renderer gives it: one, or a list of them. */
      const each = (c, fn) => { if (typeof c[0][0] === 'number') fn(c); else c.forEach((x) => each(x, fn)); };
      /** Many plans: from this many metres on the map a pixel, only the plan areas are drawn. */
      const plans = plan.plans || null; const FAR = 4; const far = (r) => !!plans && r > FAR;
      function planLook(k) {
        return cached('p' + k, () => { const l = plan.looks[plans[k].look]; return new O.style.Style({ zIndex: 0, stroke: new O.style.Stroke({ color: l.stroke, width: 2.5, lineDash: l.dash || undefined }), fill: new O.style.Fill({ color: l.fill }) }); });
      }
      function style(f, r) {
        if (far(r)) return f.get('p') ? planLook(f.get('p') - 1) : null;
        const s = plan.symbols[f.get('s')]; const point = /Point/.test(f.getGeometry().getType());
        return cached('s' + f.get('s') + point, () => {
          if (!s || s.mark === 'none') return null; const st = O.style;
          if (s.mark === 'use') { const n = parseInt(String(s.fill).slice(1), 16); return new st.Style({ zIndex: 0, fill: new st.Fill({ color: `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${plan.tiles.length ? 0.7 : 1})` }) }); }
          if (s.mark === 'pattern') return new st.Style({ zIndex: 2, fill: new st.Fill({ color: S.pattern(ctx, s.pattern, ratio) }) });
          if (s.mark === 'other') return new st.Style({ zIndex: 1, stroke: new st.Stroke({ color: '#000000', width: 1, lineDash: [4, 4] }), image: new st.Circle({ radius: 4, stroke: new st.Stroke({ color: '#000000', width: 1 }) }) });
          const sign = S.SYMBOLS[s.sign];
          if (point) return drawn(4, (c, at, p) => each(typeof at[0] === 'number' ? [at] : at, (list) => list.forEach((q) => { if (s.sign === 'nollplan') sign.draw(c, [q], p, s.text); else { c.save(); c.beginPath(); c.arc(q[0], q[1], 3 * p, 0, Math.PI * 2); c.fillStyle = '#000000'; c.fill(); c.restore(); } })));
          return drawn(4, (c, at, p) => each(at, (line) => (sign && s.sign !== 'nollplan' ? sign : S.LINE.prop).draw(c, line, p)));
        });
      }
      /** The boundaries and the designations over the areas. */
      const edgesOf = (list) => list.map((e) => { const f = new O.Feature(new O.geom.LineString(e.c)); f.set('t', e.t); return f; }); let edges = /** @type {any} */ (null);
      function layers() {
        edges = new O.source.Vector({ features: edgesOf(plan.edges) });
        signs = new O.layer.Vector({ className: 'planlager', zIndex: 1, source: new O.source.Vector(), style: (f) => f.get('look'), updateWhileInteracting: false });
        return [new O.layer.Vector({ className: 'planlager', source: edges, style: (f, r) => far(r) ? null : cached('t' + f.get('t'), () => drawn(RANK.indexOf(f.get('t')), (c, at, p) => S.LINE[f.get('t')].draw(c, at, p))) }), signs].concat(plans ? [names()] : []);
      }
      /** The plans' names far off, those that have room. */
      function names() {
        const source = new O.source.Vector({ features: new O.format.GeoJSON().readFeatures({ type: 'FeatureCollection', features: plan.geo.features.filter((f) => f.properties.p) }, { featureProjection: 'EPSG:3857' }) }); const st = O.style;
        return new O.layer.Vector({ className: 'planlager', declutter: true, source, style: (f, r) => (far(r) ? cached('n' + f.get('p'), () => new st.Style({ text: new st.Text({ text: plans[f.get('p') - 1].short, font: '600 13px system-ui, "Segoe UI", sans-serif', overflow: true, fill: new st.Fill({ color: '#1c2026' }), stroke: new st.Stroke({ color: '#ffffff', width: 4 }) }) })) : null) });
      }
      // ---- many plans: what each says is taken when it is asked for ----------------------------------------------------------------------
      const taken = new Set(); const asked = new Map();
      /** One of the site's own files. @param {string} src @returns {Promise<boolean>} */
      const script = (src) => new Promise((done) => { const s = document.createElement('script'); s.onload = () => done(true); s.onerror = () => { s.remove(); done(false); }; s.src = src; document.head.append(s); });
      /** What a plan says, counted on from what is here already. */
      function take(k, d) {
        if (taken.has(k)) return; taken.add(k); const A = plan.areas.length; const B = plan.objects.length; const P = plan.places.length; const on = (list) => list.map((n) => n + B);
        for (const x of d.areas) { x.plan = k; plan.areas.push(x); } for (const [i, m, v] of d.objects) plan.objects.push([i + A, m, v]); plans[k].everywhere = on(d.everywhere);
        d.places.forEach((p, i) => { p.plan = k; p.whole = on(p.whole); p.part = on(p.part); plan.places.push(p); for (const id of p.ids) if (!placeOf.has(id)) placeOf.set(id, P + i); });
        for (const f of d.geo.features) { const q = f.properties; if (q.i >= 0) q.i += A; if (q.o !== undefined) q.o += B; if (q.y !== undefined) q.y += P; }
        for (const b of d.blocks) plan.blocks.push(b); const features = source ? new O.format.GeoJSON().readFeatures(d.geo, { featureProjection: 'EPSG:3857' }) : []; learn(A, features); if (source) { source.addFeatures(features); edges.addFeatures(edgesOf(d.edges)); }
      }
      if (plans) win.dmDel = take;
      /** @param {number} k @returns {Promise<boolean>} whether the plan's file came */
      function load(k) {
        if (taken.has(k)) return Promise.resolve(true); if (asked.has(k)) return asked.get(k); const p = plans[k];
        const it = script('planer/' + p.file + '.js?v=' + p.v).then((ok) => { asked.delete(k); return ok && taken.has(k); }); asked.set(k, it); return it;
      }
      /** The plans in view, taken when the map is near; one that did not come is tried again when the map has moved. */
      function near() {
        const list = []; source.forEachFeatureIntersectingExtent(map.getView().calculateExtent(map.getSize()), (f) => { const k = f.get('p') - 1; if (k >= 0 && !taken.has(k) && !asked.has(k) && !list.includes(k)) list.push(k); });
        if (list.length) Promise.all(list.map(load)).then((all) => { if (all.includes(true)) place(); });
      }
      /** Take the plan an identity is in, when it is not here. @param {string} id @param {(ok: boolean) => void} then @returns {boolean} whether there is something to wait for */
      function wait(id, then) {
        if (!plans) return false; const keys = [digest(id), digest(id.toLowerCase())]; const list = plans.map((p, k) => k).filter((k) => !taken.has(k) && plans[k].has.split(' ').some((x) => keys.includes(x)));
        if (list.length) Promise.all(list.map(load)).then((all) => then(all.every(Boolean))); return list.length > 0;
      }
      let searching = false; const words = (then) => { if (searching) return; searching = true; script('sok.js?v=' + plan.words).then((ok) => { searching = false; if (ok) then(); }); };

      /** The designations in view, all or none (a detailed plan is binding), placed again when the map has come to rest. @returns {boolean} whether the map was there to place them on */
      function place() {
        const size = map.getSize(); if (!size || !size[0] || !size[1] || !map.getPixelFromCoordinate(map.getView().getCenter())) return false;
        if (far(map.getView().getResolution())) { signs.getSource().clear(); note.hidden = false; if (note.textContent !== T.zoomplans) note.textContent = T.zoomplans; return true; }
        if (plans) near();
        const view = { w: size[0], h: size[1] }; const list = L.candidates(plan.blocks, (c) => map.getPixelFromCoordinate(c), view); const r = L.place(list, view); const s = signs.getSource(); s.clear();
        note.hidden = r.ok || !list.length; const text = T.zoomlabels; if (!note.hidden && note.textContent !== text) note.textContent = text;
        if (!r.ok) return true;
        const leader = drawn(1, (c, at, p) => S.drawLeader(c, at, p)); const add = (g, look) => { const f = new O.Feature(g); f.set('look', look); s.addFeature(f); }; const back = (p) => map.getCoordinateFromPixel(p);
        for (const x of r.placed) {
          if (x.leader) add(new O.geom.LineString(x.leader.map(back)), leader);
          add(new O.geom.Point(back([(x.x0 + x.x1) / 2, (x.y0 + x.y1) / 2])), cached('b' + !!x.leader + JSON.stringify(x.c.block), () => drawn(2, (c, at, p) => S.drawBlock(c, at[0], at[1], p, x.c.block, 0, !!x.leader))));
        }
        return true;
      }
      /** @param {any} m the map @param {any} src the areas' source */
      function start(m, src) {
        // The 3D part (docgen/plan-web-3d-page) marks here what is pressed there.
        plan.point = (i, y) => put(source.getFeatures().filter((f) => (i >= 0 ? f.get('i') === i : y >= 0 && f.get('y') === y)));
        map = m; source = src; note = make('p', 'kartnotis'); note.setAttribute('role', 'status'); note.hidden = true; $('kartyta').append(note);
        // OpenLayers tells of a rest only from its second frame, and a map that nobody touches may have but one.
        const first = () => { map.un('postrender', first); if (!place()) map.once('postrender', () => setTimeout(first)); }; map.on('postrender', first);
        map.on('moveend', place); $('kartyta').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === $('kartyta')) { e.preventDefault(); middle(); } });
      }

      /** How far down the note about zooming in reaches on the map, with some air, whether it is shown just now or not. */
      function room() { const was = [note.hidden, note.textContent]; note.hidden = false; note.textContent = T.zoomplans; const down = note.offsetTop + note.offsetHeight + 12; [note.hidden, note.textContent] = was; return down; }

      // ---- what holds at a place ----------------------------------------------------------------------------------------------------
      const placeOf = new Map(); plan.places.forEach((p, i) => p.ids.forEach((id) => { if (!placeOf.has(id)) placeOf.set(id, i); }));
      const of = (y) => source.getFeatures().filter((f) => f.get('y') === y);
      /** A provision's reason; a long one is folded. */
      function reason(motives) {
        if (!motives.length) return make('p', 'liten', T.nomotive);
        const box = make('div'); for (const m of motives) { if (m.length > LONG) { const d = make('details'); d.append(make('summary', '', T.motive), make('p', '', m)); box.append(d); } else box.append(make('p', 'liten', T.motive + ' ' + m)); } return box;
      }
      /** The provisions of some objects by the plan's own parts, equal ones as one, with value, reason and sections. */
      function provisions(objects, into, level = 'h3') {
        const by = new Map(); for (const n of objects) { const [i, m, v] = plan.objects[n]; if (!by.has(i)) by.set(i, { i, motives: new Set(), values: new Set() }); const x = by.get(i); if (m >= 0) x.motives.add(plan.areas[i].motives[m]); if (v) x.values.add(v); }
        plan.groups.forEach((g, gi) => {
          const own = Array.from(by.values()).filter((x) => plan.areas[x.i].group === gi).sort((a, b) => a.i - b.i); if (!own.length) return;
          const ul = make('ul'); into.append(make(level, '', g.label), ul);
          for (const x of own) {
            const a = plan.areas[x.i]; const li = make('li'); li.append(a.id ? link(a.name, hashOf('bestammelse', a.id)) : make('span', '', a.name));
            if (x.values.size) li.append(make('span', '', ' (' + Array.from(x.values).join('; ') + ')'));
            if (a.id || x.motives.size) li.append(reason(Array.from(x.motives)));
            if (a.sections.length) { const s = make('p', 'liten', T.sections + ' '); a.sections.forEach(([name, title, inferred], n) => { if (n) s.append(', '); s.append(link(title, hashOf('avsnitt', name))); if (inferred) s.append(' (' + T.inferred + ')'); }); li.append(s); }
            ul.append(li);
          }
        });
      }
      const copyButton = (address, title) => { const b = /** @type {any} */ (make('button', 'knapp', T.copy)); b.type = 'button'; b.dataset.lank = address; b.dataset.titel = title; b.setAttribute('aria-label', T.copy + ': ' + title); return b; };
      /** What holds at a point of the map. @param {number[]} at @param {{focus?: boolean, address?: boolean, follow?: boolean}} how */
      function here(at, how) {
        const res = map.getView().getResolution(); const reach = NEAR * res; const hit = []; let y = -1; let inside = !source.getFeatures().some((f) => f.get('p'));
        for (const f of source.getFeaturesInExtent(O.extent.buffer([at[0], at[1], at[0], at[1]], reach))) {
          const g = f.getGeometry(); const c = g.getClosestPoint(at);
          if (/Polygon/.test(g.getType()) ? !g.intersectsCoordinate(at) : !g.intersectsCoordinate(at) && Math.hypot(c[0] - at[0], c[1] - at[1]) > reach) continue;
          if (f.get('p')) inside = true; else { if (f.get('y') !== undefined) y = f.get('y'); if (f.get('o') !== undefined && !hit.includes(f.get('o'))) hit.push(f.get('o')); }
        }
        const ll = O.proj.toLonLat(at); const address = '#plats/' + ll[1].toFixed(6) + ',' + ll[0].toFixed(6); const dot = new O.Feature(new O.geom.Point(at)); say('');
        inside = inside || hit.length > 0; put(inside && y >= 0 ? of(y).concat(dot) : [dot]); if (how.address) addressed(address);
        panel.replaceChildren(head(inside ? T.here : T.outsideplan)); panel.dataset.plats = '';
        if (inside) {
          if (y >= 0) { const p = plan.places[y]; const line = make('p', '', T.inplace + ' '); line.append(p.id ? link(p.name, hashOf('yta', p.id)) : p.name, ' (' + p.size + ')'); panel.append(line); } else panel.append(make('p', '', T.nouse));
          provisions(hit.concat(plan.everywhere), panel);
        } else panel.append(make('p', '', T.outsidehow));
        panel.append(copyButton(address, inside && y >= 0 ? plan.places[y].name : T.here)); panel.hidden = false; panel.scrollTop = 0;
        if (how.focus) panel.querySelector('h2').focus({ preventScroll: true });
        // The text follows: the first section about what holds here, else the use in the list of areas.
        if (inside && how.follow && wide()) { const first = hit.map((n) => plan.areas[plan.objects[n][0]].sections[0]).find(Boolean); bring(first ? 'avsnitt/' + first[0] : y >= 0 && plan.places[y].id ? 'yta/' + plan.places[y].id : ''); }
      }
      /** A plan's stage, and the way to all that holds in it and to its own website. */
      function planFacts(k, into) { const p = plans[k]; into.append(make('p', 'liten', p.stage)); const all = make('p'); const a = link(T.everything, 'planer/' + p.file + '.html'); a.append(make('span', 'dold', ': ' + p.name)); all.append(a); into.append(all); if (p.site) { const line = make('p', 'liten'); line.append(link(T.site, p.site)); into.append(line); } }
      /** What every plan at a point says, plan by plan; far off only which plans they are. @param {number[]} at @param {{focus?: boolean, address?: boolean, follow?: boolean, again?: boolean}} how `again`: when the plans' files have come, or not */
      function herePlans(at, how) {
        const res = map.getView().getResolution(); const off = far(res); const reach = NEAR * res; const own = new Map(); const near = []; const of1 = (k) => { if (!own.has(k)) own.set(k, { hit: [], y: -1 }); return own.get(k); };
        for (const f of source.getFeaturesInExtent(O.extent.buffer([at[0], at[1], at[0], at[1]], reach))) {
          const g = f.getGeometry(); const c = g.getClosestPoint(at); const from = g.intersectsCoordinate(at) ? 0 : Math.hypot(c[0] - at[0], c[1] - at[1]);
          if (f.get('p')) { if (!from) of1(f.get('p') - 1); else if (off && from <= reach) near.push([from, f.get('p') - 1]); continue; }
          if (off || (/Polygon/.test(g.getType()) ? from : from > reach) || !(f.get('i') >= 0)) continue;
          const x = of1(plan.areas[f.get('i')].plan); if (f.get('y') !== undefined) x.y = f.get('y'); if (f.get('o') !== undefined && !x.hit.includes(f.get('o'))) x.hit.push(f.get('o'));
        }
        const late = off ? [] : Array.from(own.keys()).filter((k) => !taken.has(k)); const waiting = late.length && !how.again ? make('p', 'liten', T.loading) : null;
        // Far off a small plan is hard to hit: the nearest one counts when none is hit.
        if (!own.size && near.length) of1(near.sort((a, b) => a[0] - b[0])[0][1]);
        const ll = O.proj.toLonLat(at); const address = '#plats/' + ll[1].toFixed(6) + ',' + ll[0].toFixed(6); const dot = new O.Feature(new O.geom.Point(at)); const list = Array.from(own.keys()).sort((a, b) => a - b); say('');
        put(source.getFeatures().filter((f) => (off ? own.has(f.get('p') - 1) : list.some((k) => own.get(k).y >= 0 && own.get(k).y === f.get('y')))).concat(dot)); if (how.address) addressed(address);
        panel.replaceChildren(head(list.length ? T.here : T.outsideplan)); panel.dataset.plats = ''; if (!list.length) panel.append(make('p', '', T.outsidehow)); if (list.length > 1) panel.append(make('p', '', T.severalplans));
        for (const k of list) {
          const x = own.get(k); const h = make('h3'); h.append(link(plans[k].name, hashOf('plan', plans[k].id))); panel.append(h); planFacts(k, panel); if (off) continue;
          if (late.includes(k)) { if (!waiting) panel.append(make('p', '', T.notloaded)); continue; }
          if (x.y >= 0) { const p = plan.places[x.y]; const line = make('p', '', T.inplace + ' '); line.append(p.id ? link(p.name, hashOf('yta', p.id)) : p.name, ' (' + p.size + ')'); panel.append(line); } else panel.append(make('p', '', T.nouse));
          provisions(x.hit.concat(plans[k].everywhere), panel, 'h4');
        }
        if (waiting) { waiting.setAttribute('role', 'status'); panel.append(waiting); Promise.all(late.map(load)).then(() => { if (waiting.isConnected && !panel.hidden) herePlans(at, { focus: how.focus, again: true }); }); }
        if (off && list.length) panel.append(make('p', 'liten', T.zoomplans));
        panel.append(copyButton(address, list.length === 1 ? plans[list[0]].name : T.here)); panel.hidden = false; panel.scrollTop = 0; if (how.focus) panel.querySelector('h2').focus({ preventScroll: true });
        if (list.length && how.follow && wide()) bring('plan/' + plans[list[0]].id);
      }
      /** A plan with its area on the map and its part of the text. */
      function openPlan(k) {
        const p = plans[k]; const own = source.getFeatures().filter((f) => f.get('p') === k + 1); say(''); put(own); const x = O.extent.createEmpty(); for (const f of own) O.extent.extend(x, f.getGeometry().getExtent());
        panel.replaceChildren(head(p.name)); planFacts(k, panel); panel.append(copyButton(hashOf('plan', p.id), p.name)); panel.hidden = false; panel.scrollTop = 0; fitTo(() => x, CLOSE); panel.querySelector('h2').focus({ preventScroll: true }); if (wide()) bring('plan/' + p.id);
      }
      const tell = (at, how) => { (plans ? herePlans : here)(at, how); uncover(at); };
      /** The name under the pointer: the use area's, or far off the plan's. @param {any} f */
      const nameOf = (f) => (f.get('p') ? (far(map.getView().getResolution()) ? plans[f.get('p') - 1].short : '') : f.get('y') !== undefined && plan.places[f.get('y')] ? plan.places[f.get('y')].name : '');
      const middle = () => tell(map.getView().getCenter(), { focus: true, address: true, follow: true });
      const inPlan = (k) => { const line = make('p', 'liten'); line.append(link(plans[k].name, hashOf('plan', plans[k].id)), '. ' + plans[k].stage); return line; };
      /** A use area with what holds in all and in part of it. */
      function openPlace(i, words) {
        if (plan.told) plan.told('y', i); const p = plan.places[i]; const own = of(i); say(words || ''); put(own); const x = O.extent.createEmpty(); for (const f of own) O.extent.extend(x, f.getGeometry().getExtent());
        panel.replaceChildren(head(p.name)); if (plans) panel.append(inPlan(p.plan)); panel.append(make('p', '', p.size)); const whole = make('div'); whole.append(make('p', 'liten', T.whole)); provisions(p.whole.concat(plans ? plans[p.plan].everywhere : plan.everywhere), whole); panel.append(whole);
        if (p.part.length) { const some = make('div'); some.append(make('p', 'liten', T.part)); provisions(p.part, some); panel.append(some); }
        if (p.id) panel.append(copyButton(hashOf('yta', p.id), p.name)); panel.hidden = false; panel.scrollTop = 0; fitTo(() => x, CLOSE); panel.querySelector('h2').focus({ preventScroll: true });
      }
      /** Open an address of an area or a place. @returns {boolean} whether there is such a one */
      function open(kind, id) {
        if (!map) { show(); return true; }
        if (kind === 'plats') {
          const m = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(id); if (!m) return false; const at = O.proj.fromLonLat([Number(m[2]), Number(m[1])]); if (!at.every(Number.isFinite)) return false;
          const v = map.getView(); v.cancelAnimations(); v.setCenter(at); if (v.getZoom() < 17) v.setZoom(17); tell(at, { focus: true }); return true;
        }
        if (kind === 'plan') { const k = plans.findIndex((p) => p.id === id || p.id === id.toLowerCase()); if (k >= 0) openPlan(k); return k >= 0; }
        const i = placeOf.has(id) ? placeOf.get(id) : placeOf.get(id.toLowerCase()); if (i !== undefined) { openPlace(i); return true; }
        const to = placeOf.get((plan.alias.yta || {})[id]); if (to === undefined) return false; openPlace(to, T.movedplace); return true;
      }

      // ---- what changed ------------------------------------------------------------------------------------------------------------------
      /** The older version's areas dashed and this one's drawn through, told apart also without colours. */
      function changeStyle(f) {
        return cached('c' + f.get('n'), () => { const st = O.style; const now = f.get('n') === 1; const colour = now ? '#0b4f8a' : '#9c2f00'; const dash = now ? undefined : [10, 7];
          return [new st.Style({ zIndex: 3, stroke: new st.Stroke({ color: '#ffffff', width: 6 }) }), new st.Style({ zIndex: now ? 4 : 5, stroke: new st.Stroke({ color: colour, width: 3, lineDash: dash }), fill: new st.Fill({ color: now ? 'rgba(11,79,138,0.12)' : 'rgba(0,0,0,0)' }), image: new st.Circle({ radius: 8, stroke: new st.Stroke({ color: colour, width: 3, lineDash: now ? undefined : [3, 3] }) }) })]; });
      }
      let changes = /** @type {any} */ (null);
      function showChange(which) {
        if (!map) return; if (!changes) changes = new O.format.GeoJSON().readFeatures(plan.changes, { featureProjection: 'EPSG:3857' });
        const own = which === 'alla' ? changes : changes.filter((f) => String(f.get('k')) === which); panel.hidden = true; put(own); const x = O.extent.createEmpty(); for (const f of own) O.extent.extend(x, f.getGeometry().getExtent());
        fitTo(() => x, CLOSE); const h = $('andringar').querySelector('h2'); if (h) shows(h.textContent); if (!wide()) $('karta').scrollIntoView({ block: 'start' });
      }
      for (const b of all('[data-andring]')) b.addEventListener('click', () => showChange(b.dataset.andring));
      const centre = $('mitt'); if (centre) centre.addEventListener('click', () => { if (map) middle(); });

      /** What a provision's panel has beside its facts. @param {any} a */
      const facts = (a) => { if (plan.told) plan.told('i', plan.areas.indexOf(a)); if (plans) panel.append(inPlan(a.plan)); panel.append(make('h3', '', T.reasons), reason(a.motives.map(String))); };
      return { style, layers, start, nameOf, room, place, here: tell, open, changeStyle, facts, wait, words };
    }
    /** The function with its drawing, as the source of one expression. @returns {string} */
    const source = () => `(o) => (${detail.toString()})(o, SYMBOLS, (${labels.standalone()})(SYMBOLS), ${digest.toString()})`;
    return { source: () => `(() => {\nconst SYMBOLS = ${symbols.standalone()};\nreturn ${source()};\n})()`, detail, digest };
  });
})();
