// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Made fingers for the tests (F879 a): a tap, a swipe, a pinch and a finger held, and Rita opened on a small house at the page's own width. No real touch screen is behind them. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fingers', [], () => {
    const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
    const seen = (/** @type {any} */ el) => !!el && el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0;
    const waitFor = async (/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) => { const end = performance.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (performance.now() > end) throw new Error('waited for ' + what); await wait(40); } };
    const take = Element.prototype.setPointerCapture; const leave = Element.prototype.releasePointerCapture; let next = 200; let lastTap = 0;
    /** A made pointer cannot be captured: that is no fault. Returns what sets it back. */
    function loose() {
      Element.prototype.setPointerCapture = function (id) { try { take.call(this, id); } catch (_e) { /* a made pointer */ } }; Element.prototype.releasePointerCapture = function (id) { try { leave.call(this, id); } catch (_e) { /* a made pointer */ } };
      return () => { Element.prototype.setPointerCapture = take; Element.prototype.releasePointerCapture = leave; };
    }
    const send = (/** @type {any} */ el, /** @type {string} */ type, /** @type {number[]} */ p, /** @type {number} */ id, first = true) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, pointerId: id, pointerType: 'touch', isPrimary: first,
      button: type === 'pointermove' ? -1 : 0, buttons: /up|cancel/.test(type) ? 0 : 1, width: 24, height: 24, clientX: p[0], clientY: p[1] }));
    const under = (/** @type {number[]} */ p) => /** @type {any} */ (document.elementFromPoint(p[0], p[1]) || document.body);
    const apart = async () => { const left = 400 - (performance.now() - lastTap); if (left > 0) await wait(left); };
    const click = (/** @type {any} */ el, /** @type {number[]} */ p) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX: p[0], clientY: p[1] }));
    async function tap(/** @type {number[]} */ p) { await apart(); const el = under(p); const id = next++; send(el, 'pointerdown', p, id); send(el, 'pointerup', p, id); click(el, p); lastTap = performance.now(); await wait(120); }
    async function swipe(/** @type {number[]} */ a, /** @type {number[]} */ b) {
      await apart(); const el = under(a); const id = next++; send(el, 'pointerdown', a, id); await wait(20);
      for (let k = 1; k <= 6; k++) { send(el, 'pointermove', [a[0] + (b[0] - a[0]) * k / 6, a[1] + (b[1] - a[1]) * k / 6], id); await wait(20); } send(el, 'pointerup', b, id); lastTap = performance.now(); await wait(200);
    }
    /** A tap on a control, which must be what lies there. @param {any} el */
    async function press(el) { const r = el.getBoundingClientRect(); const p = [r.left + r.width / 2, r.top + r.height / 2]; if (!el.contains(under(p))) throw new Error(`${el.getAttribute('aria-label') || el.textContent} is not reached`); await tap(p); }
    /**
     * A finger put down and held. `to` moves it, `second` puts another down, `cancel` is the browser taking it, `up` lifts it. @param {number[]} p @param {number} [ms]
     */
    async function hold(p, ms = 650) {
      await apart(); const el = under(p); const id = next++; let at = p; send(el, 'pointerdown', p, id); await wait(ms);
      return {
        to: async (/** @type {number[]} */ q) => { const from = at; for (let k = 1; k <= 4; k++) { at = [from[0] + (q[0] - from[0]) * k / 4, from[1] + (q[1] - from[1]) * k / 4]; send(el, 'pointermove', at, id); await wait(20); } await wait(60); },
        second: async (/** @type {number[]} */ q) => { const other = under(q); const two = next++; send(other, 'pointerdown', q, two, false); await wait(60); send(other, 'pointerup', q, two, false); await wait(20); },
        cancel: async () => { send(el, 'pointercancel', at, id); lastTap = performance.now(); await wait(150); },
        up: async () => { send(el, 'pointerup', at, id); click(el, at); lastTap = performance.now(); await wait(200); },
      };
    }
    /** Rita on a small house of its own, in the whole page. @param {string} name @returns {Promise<any>} */
    async function rita(name) {
      const back = loose(); const root = document.createElement('div'); root.style.cssText = 'position:fixed; inset:0; z-index:9000; background:white;'; document.body.appendChild(root); let id = '';
      const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel));
      const close = async () => { back(); D.require('ui/finger').set(''); root.remove(); D.require('viz/model-draw').clearCache(); if (id) await D.require('data/datasets').remove(id).catch(() => {}); };
      try {
        await D.ensure(['ai', 'kontrollera', 'draw', 'bearbeta']); history.replaceState(null, '', location.pathname + location.search); D.require('ui/finger').set('touch');
        const shell = await D.require('app').start(root); id = (await D.require('io/import').run(D.require('tests/fixtures/drawing-house').ifcFile(), { format: 'model' }, null, name)).id;
        await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'the model in the store'); shell.store.set({ selectedId: id }); shell.activate('rita');
        await waitFor(() => q('[data-model-tools-group="build"]'), 60000, 'Lägg till'); if (innerWidth < 1100) for (const side of ['left', 'right']) if (/sheet|open/.test(q('.dm-shell').getAttribute('data-' + side) || '')) { const b = q(`.dm-${side} .dm-sheet-close button`); if (b) b.click(); }
        const cube = await waitFor(() => { for (const el of root.querySelectorAll('.dm-center *')) if (/** @type {any} */ (el)._dmModel && seen(el)) return el; return null; }, 60000, 'the 3D view'); await wait(600);
        const planEl = () => q('[data-model-plan] .dm-model-plan-map'); const view = () => planEl()._dmStorey;
        const o = { root, q, close, shell, cube, planEl, view,
          steps: () => { const el = q('dm-collapsible[data-model-inspector-section="changes"]'); return el ? Number(String(el.getAttribute('count') || '0').replace(/\D/g, '')) : 0; },
          at: (/** @type {number[]} */ p) => { const px = view().pixelOf(p); const r = planEl().getBoundingClientRect(); return [r.left + px[0], r.top + px[1]]; },
          plan: async () => { q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } })); await waitFor(() => planEl() && view() && seen(planEl()), 30000, 'the plan'); await wait(900); },
          tool: async (/** @type {string} */ name) => { q('[data-model-tools-group="build"]').items().find((/** @type {any} */ x) => x.id === name).onSelect(); await waitFor(() => q('[data-near-row="tool"]') && seen(q('[data-near-row="tool"]')), 5000, 'the tool in hand'); await wait(500); } };
        return o;
      } catch (err) { await close(); throw err; }
    }
    return { wait, waitFor, seen, loose, send, under, tap, press, swipe, hold, rita };
  });
})();
