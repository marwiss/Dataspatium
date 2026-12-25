// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The script and the style of a building's website (docgen/building-web, P-1474–P-1477). `page` is a standalone function without outer
 * references that the site carries as its file sida.js, with the viewer of docgen/web-scene: it shows the building, turns storeys and
 * kinds on and off, moves a cut, tells of the part that is chosen, marks it in 3D, in the list and in the drawings at the same time,
 * answers the site's lasting addresses (#del/…, #ritning/…, #vy/…) and makes their QR codes. The list, the drawings and the links work
 * without it. Everything it writes is text, never markup, and it fetches nothing. The drawings of a large building are most of the page:
 * each lies in a <noscript>, which a browser with scripts reads as one text, and is drawn from the page's own text when it is unfolded (P-1755).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/building-web-page', ['docgen/plan-web-page', 'docgen/web-find'], (planPage, webFind) => {
    /** The site's script. @param {any} viewer docgen/web-scene's @param {any} finder docgen/web-find's find */
    function page(viewer, finder) {
      const win = /** @type {any} */ (window); const $ = (id) => /** @type {any} */ (document.getElementById(id)); const all = (q, from) => /** @type {any[]} */ (Array.from((from || document).querySelectorAll(q)));
      // Before anything else, so that the drawings unfold also when the model's file is missing.
      let dress = (/** @type {any} */ _svg) => {}; const packed = new Map(); for (const d of all('.ritning')) { const e = d.querySelector('noscript'); if (e) packed.set(d, { e, text: '' }); }
      /** The markup of a drawing that is not drawn yet, read once. */
      const markup = (d) => { const p = packed.get(d); if (p && !p.text) { p.text = p.e.textContent; p.e.textContent = ''; } return p ? p.text : ''; };
      /** Draws a drawing the first time it is needed. @param {any} d its place */
      function unpack(d) { const words = markup(d); if (!words) return; const { e } = packed.get(d); packed.delete(d); const svg = new DOMParser().parseFromString(words, 'text/html').querySelector('svg'); if (svg) { e.replaceWith(svg); dress(svg); } }
      document.addEventListener('toggle', (e) => { const d = /** @type {any} */ (e.target); if (d.open) unpack(d); }, true); for (const d of all('.ritning[open]')) unpack(d);
      const B = win.dmBuilding; if (!B) return;
      const make = (tag, cls, words) => { const e = document.createElement(tag); if (cls) e.className = cls; if (words !== undefined) e.textContent = words; return e; };
      const T = B.texts; const say = (key, params) => String(T[key] || '').replace(/\{(\w+)\}/g, (_m, k) => String(params && params[k] !== undefined ? params[k] : '')); const parts = B.parts; const NAME = 1; const KIND = 2; const LEVEL = 3; const FACTS = 4; const SETS = 5;
      document.documentElement.classList.add('skript');
      const byId = new Map(); parts.forEach((p, i) => { if (p[0]) byId.set(p[0], i); }); const ground = new Set(); B.kinds.forEach((k, i) => { if (k.ground) ground.add(i); });
      const still = () => win.matchMedia('(prefers-reduced-motion: reduce)').matches; const number = (v) => Number(v).toLocaleString(B.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      const hashOf = (kind, id) => `#${kind}/${encodeURIComponent(id)}`; const plain = (s) => { try { return decodeURIComponent(s); } catch (_e) { return s; } };
      let now = location.hash;
      /** The page's address with this end, kept in the browser's history; a page shown inside another may have none. */
      const addressed = (hash) => { if (hash === now) return; now = hash; try { history.pushState(null, '', location.href.split('#')[0] + hash); } catch (_e) { /* the page goes on without it */ } };
      const answer = $('platssvar'); const tell = (words) => { answer.textContent = words; };
      const message = (words, link) => { const e = $('meddelande'); e.replaceChildren(make('span', '', words)); if (link) { const a = /** @type {any} */ (make('a', '', T.older)); a.href = link; e.append(' ', a); } e.hidden = !words; if (words) { e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest' }); } };

      // ---- the building -----------------------------------------------------------------------------------------------------------
      const main = []; parts.forEach((p, i) => { if (!ground.has(p[KIND])) main.push(i); }); const HOME = [-0.62, -0.72, 0.42]; let chosen = /** @type {number|null} */ (null);
      $('laddar').hidden = false; const V = viewer(win.dmThree, B.surfaces, $('kartyta'), { mark: B.mark, still, label: T.label, main, pick: (i) => { if (i === null) clear(true); else choose(i, {}); } });
      const ready = V.ready.then((ok) => { $('laddar').hidden = true; if (!ok) { document.documentElement.classList.add('utan-bild'); $('kartyta').append(make('p', 'not', T.nomodel)); } return ok; });

      const levelBoxes = all('[data-vaning]'); const kindBoxes = all('[data-slag]');
      function shown() { const off = new Set(levelBoxes.filter((b) => !b.checked).map((b) => Number(b.dataset.vaning))); const gone = new Set(kindBoxes.filter((b) => !b.checked).map((b) => Number(b.dataset.slag))); V.hide((i) => off.has(parts[i][LEVEL]) || gone.has(parts[i][KIND])); }
      const way = $('snittval'); const at = $('snittlage'); const flip = $('vand'); let sign = 1;
      const span = (axis) => { const b = V.boxOf(main.length ? main : null) || [0, 0, 0, 1, 1, 1]; return [b[axis] - 0.05, b[axis + 3] + 0.05]; };
      function cut() {
        if (!way) return; const on = way.value !== ''; at.disabled = flip.disabled = !on; if (!on) { V.section(null); $('snittsvar').textContent = ''; return; }
        const axis = Number(way.value); const [lo, hi] = span(axis); const v = lo + ((hi - lo) * Number(at.value)) / 1000; V.section({ axis, at: v, sign });
        const words = axis === 2 && B.levels.length ? say('above.level', { n: number(v - B.levels[0].floor), name: B.levels[0].name }) : number(v - lo) + ' m'; $('snittsvar').textContent = words; at.setAttribute('aria-valuetext', words);
      }
      function setCut(axis, v, s) { if (!way) return; sign = s; way.value = String(axis); const [lo, hi] = span(axis); at.value = String(Math.round(((v - lo) / (hi - lo)) * 1000)); cut(); }
      if (way) {
        way.addEventListener('change', () => { sign = way.value === '1' ? -1 : 1; if (way.value === '2' && B.levels.length) setCut(2, B.levels[0].floor + 1.2, 1); else { at.value = '500'; cut(); } });
        at.addEventListener('input', cut); flip.addEventListener('click', () => { sign = 0 - sign; cut(); });
      }
      for (const b of levelBoxes.concat(kindBoxes)) b.addEventListener('change', shown);
      const everything = () => { for (const b of levelBoxes.concat(kindBoxes)) b.checked = true; shown(); if (way) { way.value = ''; cut(); } };

      // ---- the part that is chosen ---------------------------------------------------------------------------------------------------
      const listed = (i) => (parts[i][0] ? $('del/' + parts[i][0]) : null);
      function marks(i) { for (const e of all('.vald')) e.classList.remove('vald'); if (i === null) return; for (const g of all(`[data-del="${i}"]`)) g.classList.add('vald'); const li = listed(i); if (li) li.classList.add('vald'); }
      function clear(leave) { chosen = null; V.mark(null); marks(null); $('valt').hidden = true; $('valt').replaceChildren(); tell(''); if (leave && now.startsWith('#del/')) addressed(''); }
      const button = (words, data, value) => { const b = /** @type {any} */ (make('button', 'knapp', words)); b.type = 'button'; b.dataset[data] = value || ''; return b; };
      const facts = (list) => { const dl = make('dl'); for (const [k, v] of list) dl.append(make('dt', '', k), make('dd', '', v)); return dl; };
      const drawnIn = (i) => { const q = `data-del="${i}"`; const has = all('.ritning').map((d) => (packed.has(d) ? markup(d).includes(q) : !!d.querySelector(`[${q}]`))); return B.drawings.filter((_d, k) => has[k]); };
      /** @param {number} i @param {{move?: boolean, address?: boolean}} o */
      function choose(i, o) {
        const p = parts[i]; if (!p) return; chosen = i;
        // What is pointed out is shown: its storey and its kind on, and a cut that takes it away off.
        let back = false; for (const b of levelBoxes) if (Number(b.dataset.vaning) === p[LEVEL] && !b.checked) { b.checked = true; back = true; } for (const b of kindBoxes) if (Number(b.dataset.slag) === p[KIND] && !b.checked) { b.checked = true; back = true; } if (back) shown();
        const box = V.boxOf([i]); const c = V.cut; if (c && box && (c.sign > 0 ? box[c.axis] >= c.at : box[c.axis + 3] <= c.at)) { way.value = ''; cut(); }
        V.mark(i); marks(i); if (o.move) V.fit([i]);
        const e = $('valt'); const head = make('div', 'rad'); const title = make('h2', '', p[NAME]); title.id = 'valtnamn'; head.append(title, button(T.close, 'bort')); const level = p[LEVEL] >= 0 ? B.levels[p[LEVEL]].name : '';
        const tools = make('p', 'val'); tools.append(button(T.zoom, 'nara')); if (p[0]) tools.append(button(T.copy, 'kopieradel'), button(T.qr, 'qr', 'del'));
        const told = [[T['fact.kind'], B.kinds[p[KIND]].label]].concat(level ? [[T['fact.level'], level]] : [], p[FACTS]); e.replaceChildren(head, tools, facts(told));
        for (const k of p[SETS]) { const [name, list] = B.sets[k]; const d = make('details'); d.append(make('summary', '', name), facts(list)); e.append(d); }
        const drawn = drawnIn(i); if (drawn.length) { const line = make('p', 'liten', T['drawings.in'] + ' '); drawn.forEach((d, k) => { const a = /** @type {any} */ (make('a', '', d.title)); a.href = hashOf('ritning', d.key); line.append(k ? ', ' : '', a); }); e.append(line); }
        e.hidden = false; e.scrollTop = 0; tell(say('chosen.is', { name: p[NAME] })); if (p[0] && o.address !== false) addressed(hashOf('del', p[0]));
      }

      // ---- the drawings ----------------------------------------------------------------------------------------------------------------
      const pressed = (svg) => svg.addEventListener('click', (e) => {
        const d = B.drawings[Number(svg.dataset.ritning)]; const cutAt = e.target.closest && e.target.closest('.snitt, text') ? e.target.closest('[data-del]') : null; if (cutAt) { choose(Number(cutAt.dataset.del), { move: true }); return; }
        const m = svg.getScreenCTM(); if (!m || !d) return; const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); const u = p.x / 1000; const v = p.y / -1000; const [zero, right, up, look] = d.place;
        const i = V.ray([0, 1, 2].map((k) => zero[k] + right[k] * u + up[k] * v), look, true); const near = i === null && e.target.closest ? e.target.closest('[data-del]') : null;
        if (i !== null) choose(i, { move: true }); else if (near) choose(Number(near.dataset.del), { move: true }); else clear(true);
      });
      dress = (svg) => { pressed(svg); if (chosen !== null) for (const g of all(`[data-del="${chosen}"]`, svg)) g.classList.add('vald'); }; for (const svg of all('svg[data-ritning]')) dress(svg);
      function openDrawing(key) { const e = $('ritning/' + key); if (!e) { message(T.nodrawing); return; } unpack(e); e.open = true; const s = e.querySelector('summary'); s.focus({ preventScroll: true }); e.scrollIntoView({ block: 'start', behavior: still() ? 'auto' : 'smooth' }); }

      // ---- lasting addresses -------------------------------------------------------------------------------------------------------------
      const round = (v) => Math.round(v * 100) / 100;
      /** The view as an address: names and not numbers of storeys and kinds, so that it holds when the next version has more of them. */
      function viewHash() {
        const out = []; const c = V.camera; if (c) out.push('k=' + c.map(round).join(',')); if (V.cut) out.push(`s=${V.cut.axis},${round(V.cut.at)},${V.cut.sign}`);
        const off = levelBoxes.filter((b) => !b.checked).map((b) => (Number(b.dataset.vaning) < 0 ? '-' : 'n' + encodeURIComponent(B.levels[Number(b.dataset.vaning)].name))); if (off.length) out.push('v=' + off.join(','));
        const gone = kindBoxes.filter((b) => !b.checked).map((b) => B.kinds[Number(b.dataset.slag)].cls); if (gone.length) out.push('t=' + gone.join(',')); if (chosen !== null && parts[chosen][0]) out.push('d=' + encodeURIComponent(parts[chosen][0])); return '#vy/' + out.join('&');
      }
      function openView(words) {
        const v = /** @type {Record<string, string>} */ ({}); for (const x of words.split('&')) { const k = x.indexOf('='); if (k > 0) v[x.slice(0, k)] = x.slice(k + 1); }
        const off = new Set((v.v || '').split(',').filter(Boolean).map((x) => (x === '-' ? x : 'n' + plain(x.slice(1))))); const gone = new Set((v.t || '').split(','));
        for (const b of levelBoxes) { const k = Number(b.dataset.vaning); b.checked = !off.has(k < 0 ? '-' : 'n' + B.levels[k].name); } for (const b of kindBoxes) b.checked = !gone.has(B.kinds[Number(b.dataset.slag)].cls); shown();
        const s = (v.s || '').split(',').map(Number); if (way) { if (s.length === 3 && s.every(Number.isFinite) && [0, 1, 2].includes(s[0])) setCut(s[0], s[1], s[2] < 0 ? -1 : 1); else { way.value = ''; cut(); } }
        const id = v.d ? plain(v.d) : ''; if (byId.has(id)) choose(byId.get(id), { address: false }); else { clear(false); if (id) lost(id); }
        const k = (v.k || '').split(',').map(Number); if (k.length === 6 && k.every((x) => Number.isFinite(x) && Math.abs(x) < 1e5)) V.go(k);
      }
      function lost(id) { const was = Object.prototype.hasOwnProperty.call(B.before, id) ? B.before[id] : null; if (!was) message(T.nopart); else message(say('gone', { name: was[0], version: was[1] }), was[2] ? was[2] + hashOf('del', id) : ''); }
      function go(hash) {
        const m = /^#(del|ritning|vy)\/(.*)$/.exec(hash); now = hash; $('meddelande').hidden = true; if (!m) { if (!hash) clear(false); return; }
        if (m[1] === 'vy') { openView(m[2]); return; } const id = plain(m[2]); if (m[1] === 'ritning') { openDrawing(id); return; }
        if (byId.has(id)) choose(byId.get(id), { move: true }); else { clear(false); lost(id); }
      }
      win.addEventListener('hashchange', () => { if (location.hash !== now) go(location.hash); });

      /** Where the page is reached: its own address, or the one it was made for when it is opened from a folder; empty when neither is known. */
      function whereabouts() { if (/^https?:$/.test(location.protocol)) return location.href.split('#')[0]; return /^https?:\/\//.test(B.address) ? B.address.split('#')[0] : ''; }
      async function copy(words) {
        try { await navigator.clipboard.writeText(words); return true; } catch (_e) { /* the older way, which a page from a folder has */ }
        const f = /** @type {any} */ (make('textarea')); f.value = words; const host = $('qrruta').open ? $('qrruta') : document.body; host.append(f); const was = /** @type {any} */ (document.activeElement); f.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (_e) { ok = false; } f.remove(); if (was && was.focus) was.focus({ preventScroll: true }); return ok;
      }
      const linkTo = (hash) => (whereabouts() || location.href.split('#')[0]) + hash; const copied = (hash, el) => copy(linkTo(hash)).then((ok) => { const words = ok ? T.copied : T.notcopied; const was = el.dataset.ord || el.textContent; el.dataset.ord = was; el.textContent = words; tell(words); setTimeout(() => { el.textContent = was; }, 2500); });
      let coded = '';
      function code(hash) {
        coded = hash; const home = whereabouts(); const place = $('qrkod'); place.replaceChildren(); $('qradress').textContent = home ? home + hash : T['qr.file'];
        if (home) {
          const q = win.qrcode(0, 'M'); q.addData(home + hash); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
          const NS = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(NS, 'svg'); const path = document.createElementNS(NS, 'path'); svg.setAttribute('viewBox', `0 0 ${n + 8} ${n + 8}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', T.qr); svg.setAttribute('shape-rendering', 'crispEdges'); path.setAttribute('d', d); svg.append(path); place.append(svg);
        }
        const r = $('qrruta'); if (!r.open) r.showModal();
      }

      // ---- what is pressed ------------------------------------------------------------------------------------------------------------------
      const cameras = { hela: () => V.look(HOME), in: () => V.zoom(0.8), ut: () => V.zoom(1.25), vanster: () => V.turn(-0.26, 0), hoger: () => V.turn(0.26, 0), ovan: () => V.look([0, -0.001, 1]) };
      document.addEventListener('click', (e) => {
        const a = /** @type {any} */ (e.target).closest('a[href^="#"]');
        if (a) { const to = a.getAttribute('href'); if (e.ctrlKey || e.metaKey || e.shiftKey || !/^#(del|ritning|vy)\//.test(to)) return; e.preventDefault(); addressed(to); go(to); return; }
        const b = /** @type {any} */ (e.target).closest('button'); if (!b) return; const d = b.dataset; const own = chosen === null ? '' : hashOf('del', parts[chosen][0]);
        if (d.kamera) cameras[d.kamera](); else if (d.bara !== undefined) { for (const x of levelBoxes) x.checked = x.dataset.vaning === d.bara; shown(); } else if (d.allt !== undefined) everything();
        else if (d.bort !== undefined) { const li = chosen === null ? null : listed(chosen); clear(true); const back = li && li.offsetParent ? li.querySelector('a') : $('kartyta').querySelector('canvas'); if (back) back.focus({ preventScroll: true }); } else if (d.nara !== undefined) V.fit([/** @type {number} */ (chosen)]);
        else if (d.kopieradel !== undefined) copied(own, b); else if (d.vy !== undefined) { const h = viewHash(); addressed(h); copied(h, b); } else if (d.qr) code(d.qr === 'del' ? own : viewHash()); else if (d.kopiera !== undefined) copied(coded, b); else if (d.stang !== undefined) $('qrruta').close(); else if (d.skrivut !== undefined) win.print();
      });

      // ---- the search -----------------------------------------------------------------------------------------------------------------------
      const F = finder(); const { fold } = F; const field = $('sokord'); let rows = /** @type {any} */ (null); let typing = 0;
      // The hits are shown a portion at a time (P-1632), since a page that lays out every part of a large building at once stands still.
      const PORTION = 100; let most = PORTION; const more = /** @type {any} */ (button('', 'fler')); more.id = 'fler'; more.hidden = true; $('delar').append(more);
      function search() {
        const terms = F.terms(field.value); if (!rows) rows = all('.vaning li').map((e) => ({ e, words: fold(e.textContent) })); let n = 0; const seen = new Set();
        for (const r of rows) { const hit = terms.every((x) => r.words.includes(x)); if (hit) n++; const show = hit && (!terms.length || n <= most); if (r.e.hidden === show) r.e.hidden = !show; if (show) { seen.add(r.e.closest('.slag')); seen.add(r.e.closest('.vaning')); } }
        for (const g of all('.slag')) g.hidden = !seen.has(g); for (const g of all('.vaning')) { const any = seen.has(g); g.hidden = !any; g.open = terms.length > 0 && any; }
        const left = terms.length ? Math.max(0, n - most) : 0; more.hidden = !left; more.textContent = left ? say('hits.more', { n: Math.min(PORTION, left) }) : '';
        $('traffantal').textContent = !terms.length ? '' : !n ? T.nohits : left ? say('hits.some', { shown: most, n }) : say('hits', { n });
      }
      /** The next portion, with the focus on its first hit. */
      more.addEventListener('click', () => { const before = new Set(rows.filter((r) => !r.e.hidden)); most += PORTION; search(); const next = rows.find((r) => !r.e.hidden && !before.has(r)); const a = next && next.e.querySelector('a'); if (a) a.focus(); });
      field.addEventListener('input', () => { clearTimeout(typing); typing = win.setTimeout(anew, 200); });
      function anew() { clearTimeout(typing); typing = 0; most = PORTION; search(); }
      // The arrows go among the hits in sight, Enter opens the first and Esc empties the search (P-1745).
      F.keys({ field, list: $('byggdelar'), hits: () => all('.vaning[open] li:not([hidden]) a'), empty: () => { field.value = ''; anew(); }, now: () => { if (typing) anew(); } });

      // On paper what is ticked is unfolded and whole, whatever the search has hidden, and of the rest only what is open; afterwards the page is as it was (P-1681).
      let folded = /** @type {Array<() => void>|null} */ (null); const ticked = (id) => !!$(id) && $(id).checked;
      win.addEventListener('beforeprint', () => {
        if (folded) return; const back = /** @type {Array<() => void>} */ ([]); folded = back; const open = (q) => { for (const d of all(q)) if (!d.open) { d.open = true; back.push(() => { d.open = false; }); } };
        open('#valt details'); if (ticked('skrivritningar')) { all('.ritning').forEach(unpack); open('.ritning'); } if (!ticked('skrivdelar')) return;
        open('.vaning'); for (const e of all('.vaning, .slag, .vaning li')) if (e.hidden) { e.hidden = false; back.push(() => { e.hidden = true; }); }
      });
      win.addEventListener('afterprint', () => { if (folded) for (const f of folded) f(); folded = null; });

      // What stands still at the top: the header with date and status in a wide window, the building in a narrow one.
      // Everything is measured before anything is set, or the page would be laid out twice; the observer calls the first time by itself, when the page has been laid out.
      const room = () => {
        const e = $('karta'); const high = document.querySelector('.sidhuvud').offsetHeight; const top = high + $('skede').offsetHeight; const own = e.offsetHeight; const stays = getComputedStyle(e).position === 'sticky' && getComputedStyle($('skede')).position !== 'sticky' && own < win.innerHeight * 0.9;
        const root = document.documentElement.style; for (const [k, v] of [['--huvud', high], ['--topp', top], ['--karta', stays ? own : 0]]) if (root.getPropertyValue(String(k)) !== v + 'px') root.setProperty(String(k), v + 'px');
      };
      win.addEventListener('resize', room); if (win.ResizeObserver) new win.ResizeObserver(room).observe($('karta')); else room();
      win.dmPage = { ready, go, viewer: V, view: viewHash, get chosen() { return chosen; } };
      ready.then(() => { if (now) go(now); });
    }

    /** What the building's page adds to the style of the plan's (docgen/plan-web-page). @returns {string} */
    const css = () => `.byggnad .hoppa:focus{z-index:30}
#platssvar{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
html:not(.skript) .bara-skript,.utan-bild #verktyg [data-kamera],.utan-bild #verktyg [data-vy],.utan-bild #verktyg [data-qr],.utan-bild #visa{display:none}
.byggnad #kartyta{height:42vh;overflow:hidden;background:#eef1f4}.byggnad #kartyta canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}.byggnad #kartyta img{width:100%;height:100%;object-fit:contain}.byggnad .not{padding:1rem;margin:0}.utan-bild .byggnad #kartyta{height:auto!important;flex:none!important;min-height:0!important}
.byggnad #kartyta canvas:focus-visible{outline:3px solid #1c2026;outline-offset:-3px}.smal{min-width:44px;justify-content:center}.smal path{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.val{display:flex;flex-wrap:wrap;gap:.4rem;margin:.4rem 0;align-items:center}#valt summary{padding:.6rem 0}
.reglage{list-style:none;margin:0;padding:0}.reglage li{display:flex;flex-wrap:wrap;gap:.2rem .8rem;justify-content:space-between;align-items:center;border-bottom:1px solid #d9dce1}.reglage label{display:flex;gap:.6rem;align-items:center;min-height:44px;flex:1 1 9rem}.reglage input{width:1.35rem;height:1.35rem;flex:none;margin:0}.reglage .val{margin:.2rem 0}
#snitt select{font:inherit;min-height:44px;padding:.4rem .7rem;border:1px solid #5b626d;border-radius:6px;background:#fff;color:inherit}@supports (font:-apple-system-body){#snitt select{appearance:none;-webkit-appearance:none;padding-right:2rem;background-image:linear-gradient(45deg,transparent 50%,#5b626d 50%),linear-gradient(-45deg,transparent 50%,#5b626d 50%);background-size:.35rem .35rem;background-position:right 1rem center,right .65rem center;background-repeat:no-repeat}}#snitt input[type=range]{width:100%;min-height:44px;margin:0}#snitt label{font-weight:600}select:focus-visible{outline:3px solid #1c2026;outline-offset:2px}
.vaning ul{padding-left:1.2rem}.vaning li{padding:.35rem 0;scroll-margin-top:calc(var(--karta,0px) + 1rem)}.vaning li a{display:inline-block;padding:.35rem 0}.vaning li.vald{background:#fff0e6;box-shadow:-6px 0 0 #fff0e6,-10px 0 0 #e8590c}.slag h3{margin:.8em 0 .2em}
.ritning{scroll-margin-top:calc(var(--karta,0px) + .5rem);border-bottom:1px solid var(--linje)}.ritning svg{display:block;width:100%;min-width:34rem;height:auto;max-height:80vh;background:#fff;cursor:pointer;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;fill:#1c2026}
.linje,.mark{fill:none;stroke:#5b626d;stroke-width:1px;vector-effect:non-scaling-stroke}.mark{stroke:#9aa1ab}.snitt{fill:#4a515c;fill-rule:evenodd;stroke:#1c2026;stroke-width:1.5px;vector-effect:non-scaling-stroke}.vald>.linje,.vald>.mark{stroke:#c2410c;stroke-width:3px}.vald>.snitt{fill:#e8590c;stroke:#c2410c;stroke-width:3px}.vald>text{fill:#c2410c;font-weight:700}
#qrruta{border:1px solid #5b626d;border-radius:8px;padding:1rem 1.25rem;width:min(24rem,calc(100vw - 2rem));color:inherit}#qrruta h2{margin:0 0 .5rem}#qrruta::backdrop{background:rgba(28,32,38,.5)}#qrkod svg{display:block;width:100%;max-width:18rem;margin:auto;background:#fff}
@media (min-width:60em){.byggnad #kartyta{height:auto}.byggnad .text{max-width:46rem}}
@media (min-width:60em) and (min-height:40em){.skript .byggnad .sidhuvud,.skript .byggnad .skede{position:sticky;top:0;z-index:6}.skript .byggnad .skede{top:var(--huvud,0px)}.skript .byggnad .kartdel{top:var(--topp,0px);height:calc(100vh - var(--topp,0px))}.skript .byggnad .ritning,.skript .byggnad .vaning li,.skript .byggnad #meddelande{scroll-margin-top:calc(var(--topp,0px) + 1rem)}}
@media (max-width:59.99em){.byggnad #kartyta{height:36vh}.byggnad .kartknappar{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:thin}.byggnad .kartknappar>*{flex:none}}
@media (max-width:59.99em) and (max-height:30em){.byggnad #kartyta{height:80vh}}
@media print{.byggnad .kartdel:has(#valt:not([hidden])) #kartyta{height:84mm!important}.byggnad .sidhuvud,.byggnad .skede{position:static!important}.byggnad #kartyta{height:98mm;background:none}#visa,#papper,#qrruta,#platssvar,.byggnad .text .bara-skript,#delar>p,.skript .ritning:not([open]),.skript .vaning:not([open]),.skript #ritningar:not(:has(.ritning[open])),.skript #delar:not(:has(.vaning[open])){display:none!important}.ritning{break-inside:avoid}.ritning .tabell{margin:.3rem 0}.ritning svg{min-width:0;max-height:72mm}.ritning svg.mellan{max-height:110mm}.ritning svg.stor{max-height:235mm}.byggnad h2{margin:.6em 0 .3em}.byggnad .vaning summary{font-size:1.15rem}.byggnad .slag h3{font-size:1rem;margin:.5em 0 .1em}.byggnad footer{break-inside:avoid;break-before:avoid;padding:.3rem 1.25rem}.byggnad footer p{display:inline;orphans:4;widows:4}.byggnad footer p::after{content:" "}.byggnad summary{list-style:none;min-height:0;padding:.3rem 0;break-after:avoid}.slag ul{columns:2;margin:.2rem 0}.vaning li{padding:.05rem 0;break-inside:avoid}.vaning li a{padding:0}.vaning li.vald{box-shadow:none;font-weight:700}}
`;
    /** The site's script as a file. @param {any} viewer @returns {string} */
    const code = (viewer) => `${planPage.NOTICE}(${page.toString()})(${viewer.toString()},${webFind.find.toString()});\n`;
    const MIT = 'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';
    const LICENCES = `Webbplatsen är skapad med Dataspatium (https://marwiss.github.io/Dataspatium/).\n\nsida.js och stil.css kommer från Dataspatium och har licensen Creative Commons Erkännande 4.0 (CC BY 4.0): de får användas, ändras och spridas när Dataspatium anges som källa.\nsida.js and stil.css come from Dataspatium and are licensed under Creative Commons Attribution 4.0 (CC BY 4.0): they may be used, changed and shared when Dataspatium is named as the source.\nhttps://creativecommons.org/licenses/by/4.0/\n\n`
      + `modell.js, texterna och ritningarna hör till den som publicerar sidan.\nmodell.js, the texts and the drawings belong to whoever publishes the page.\n\nthree.js är three.js / three.js is three.js. MIT License, Copyright © 2010-2026 three.js authors. https://threejs.org/\nqr.js är / is qrcode-generator. MIT License, Copyright (c) 2009 Kazuhiko Arase. http://www.d-project.com/\nQR Code is a registered trademark of DENSO WAVE INCORPORATED.\n\n${MIT}\n`;
    return { code, css, LICENCES, MIT };
  });
})();
