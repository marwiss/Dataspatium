// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The script of a detailed plan's 3D part on its website (docgen/plan-web-3d, P-1482, P-1483). `page` is a standalone function that the
 * site carries as tredim-sida.js: on a press it reads three.js and the surfaces, which are files of the site's own, and shows them
 * with docgen/web-scene's viewer. What is pressed in 3D is marked on the map and told with a link to its provision, and a provision that is
 * opened on the map is marked in 3D. It writes text, never markup.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/plan-web-3d-page', ['docgen/plan-web-page'], (planPage) => {
    /** @param {any} viewer docgen/web-scene's */
    function page(viewer) {
      const win = /** @type {any} */ (window); const plan = win.dmPlan; const $ = (id) => /** @type {any} */ (document.getElementById(id)); const button = $('rum-oppna'); if (!plan || !button) return;
      let V = /** @type {any} */ (null); let B = /** @type {any} */ (null); let ready = /** @type {Promise<boolean>|null} */ (null); const off = new Set();
      const still = () => win.matchMedia('(prefers-reduced-motion: reduce)').matches;
      /** A file of the site's own, read when it is needed. */
      const load = (name, there) => new Promise((done, bad) => { if (win[there]) { done(null); return; } const s = document.createElement('script'); s.src = name; s.onload = done; s.onerror = () => { s.remove(); bad(new Error(name)); }; document.head.append(s); });
      /** What a body is, told under the picture with the way to its provision. */
      function tell(i, more) {
        const p = $('rum-valt'); p.replaceChildren(); if (i === null) return; const b = B.bodies[i]; const id = b.i >= 0 ? plan.areas[b.i].id : b.y >= 0 ? plan.places[b.y].id : '';
        if (id) { const a = document.createElement('a'); a.textContent = b.name; a.href = (b.i >= 0 ? '#bestammelse/' : '#yta/') + encodeURIComponent(id); p.append(a); } else if (b.s === 'byggnad' && $('provning')) { const a = document.createElement('a'); a.textContent = b.name; a.href = '#provning'; p.append(a); } else p.append(b.name);
        if (b.words) p.append(': ' + b.words); if (more > 1) p.append(' (' + more + ')');
      }
      function open() {
        if (ready) return ready;
        const said = button.textContent; button.disabled = true; button.textContent = $('rum').dataset.laser || said;
        ready = Promise.all([load('three.js', 'dmThree'), load('tredim.js', 'dmPlan3d')]).then(() => {
          B = win.dmPlan3d; $('rum').hidden = false; const el = $('rumyta');
          V = viewer(win.dmThree, B.surfaces, el, { mark: plan.mark, still, label: B.texts.label, pick: (i) => { const list = i === null ? [] : alike(i); V.mark(list); tell(i, list.length); if (plan.point) { const b = i === null ? null : B.bodies[i]; plan.point(b ? b.i : -1, b ? b.y : -1); } } });
          return V.ready;
        }).then((ok) => { button.parentElement.hidden = true; if (!ok) { $('rumyta').textContent = B.texts.nomodel; $('rum').classList.add('utan-bild'); } win.dmRum = { viewer: V, bodies: B.bodies }; return ok; },
          () => { ready = null; button.disabled = false; button.textContent = said; const p = $('rum-valt'); $('rum').hidden = false; p.textContent = $('rum').dataset.fel; return false; });
        return ready;
      }
      /** The bodies of the same provision or area as this one: it may lie in several places. */
      function alike(i) { const b = B.bodies[i]; if (b.i < 0 && b.y < 0) return [i]; return B.bodies.map((x, k) => (x.s === b.s && x.i === b.i && x.y === b.y ? k : -1)).filter((k) => k >= 0); }
      /** Marks bodies, and has all of them in view. */
      function show(list, fit) { if (!V || !list.length) return; if (off.delete(B.bodies[list[0]].s)) paint(); V.mark(list); tell(list[0], list.length); if (fit) V.fit(list); }
      function paint() { V.hide((i) => off.has(B.bodies[i].s)); for (const box of /** @type {any} */ (document.querySelectorAll('[data-rum-visa]'))) box.checked = !off.has(box.dataset.rumVisa); }
      button.addEventListener('click', () => { open().then((ok) => { const c = $('rumyta').querySelector('canvas'); if (ok && c) c.focus({ preventScroll: true }); }); });
      document.addEventListener('click', (e) => {
        const el = /** @type {any} */ (e.target).closest('[data-rum], [data-rum-mark]'); if (!el) return;
        if (el.dataset.rumMark) { const list = el.dataset.rumMark.split(' ').map(Number); open().then(() => { if (V) { show(list, true); const b = B.bodies[list[0]]; if (plan.point) plan.point(b.i, b.y); $('rum').scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' }); } }); return; }
        if (!V) return; const act = el.dataset.rum; if (act === 'hela') V.look(null); else if (act === 'ovan') V.look([0, -0.001, 1]); else if (act === 'in') V.zoom(0.8); else if (act === 'ut') V.zoom(1.25); else V.turn(act === 'v' ? -0.3 : 0.3, 0);
      });
      for (const box of /** @type {any} */ (document.querySelectorAll('[data-rum-visa]'))) box.addEventListener('change', () => { if (box.checked) off.delete(box.dataset.rumVisa); else off.add(box.dataset.rumVisa); if (V) paint(); });
      // The map tells which provision or area it has opened.
      plan.told = (kind, n) => { if (V) show(B.bodies.map((b, i) => (b[kind] === n ? i : -1)).filter((i) => i >= 0), false); };
    }
    const CSS = `#rumyta{position:relative;height:52vh;min-height:16rem;background:#eef1f4;border:1px solid var(--linje);overflow:hidden}#rumyta canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}#rumyta canvas:focus-visible{outline:3px solid #1c2026;outline-offset:-3px}#rumyta img{width:100%;height:100%;object-fit:contain}
#rum-valt{min-height:1.5em;margin:.4rem 0}#rum label{display:inline-flex;align-items:center;gap:.5rem;min-height:44px}#rum input{width:1.35rem;height:1.35rem;margin:0}#rum .verktyg .knapp{min-width:44px;justify-content:center}.utan-bild #rumyta{height:auto;min-height:0;padding:1rem}
.utfall{white-space:nowrap}.utfall.nej{color:#9c2f00}.utfall.ja{color:#0a5c2e}#tredim table{width:100%}#tredim table .knapp{margin-left:.4rem}#tredim,#provning,#rum{scroll-margin-top:calc(var(--karta,0px) + 1rem)}
@media (max-width:59.99em){#rumyta{height:36vh;min-height:12rem}}
@media (max-width:40em){.utfallen,.utfallen tbody,.utfallen tr,.utfallen td{display:block}.utfallen thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.utfallen tr{border:1px solid var(--linje);margin:0 0 .8rem;padding:.35rem 0}.utfallen td{border:0;padding:.2rem .6rem}.utfallen td[data-ord]::before{content:attr(data-ord) ": "}}
@media print{#rum[hidden]{display:none}#rumyta{height:110mm}}
`;
    /** The file. @param {any} viewer @returns {string} */
    const code = (viewer) => `${planPage.NOTICE}(${page.toString()})(${viewer.toString()});\n`;
    return { code, page, CSS };
  });
})();
