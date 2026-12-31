// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a view holds as it stands: every control with its area, the sections it lies in (those folded at first marked), its tip and choices, the
 * menus' entries, and how many words, cards and buttons are in sight. For the scenes karta-* (tests/census-scenes.js; P-3147).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/census', [], () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const sq = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    const ZONES = [['meny', '.dm-menu'], ['dialog', 'dialog[open]'], ['topp', '.dm-topbar'], ['vänster', '.dm-left'], ['inspektör', '.dm-right'], ['verktygsrad', '.dm-toolrow'], ['logg', '.dm-drawer'], ['flytande', '.dm-floating'], ['toast', '.dm-toasts'], ['mitten', '.dm-center']];
    const zone = (e) => { for (const [n, s] of ZONES) if (e.closest(s)) return n; return 'annat'; };
    const CTRL = 'button, a[href], summary, input:not([type=hidden]), select, textarea, [role="tab"], [role="treeitem"], [role="option"], [role="switch"], [role="slider"], [role="menuitem"], [role="menuitemcheckbox"], .CodeMirror';
    const vis = (e) => { if (!e.checkVisibility || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
    const clip = (r, e) => { let x0 = Math.max(0, r.left), y0 = Math.max(0, r.top), x1 = Math.min(innerWidth, r.right), y1 = Math.min(innerHeight, r.bottom); for (let p = e; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (/auto|scroll|hidden|clip/.test(c.overflowX + c.overflowY)) { const q = p.getBoundingClientRect(); x0 = Math.max(x0, q.left); y0 = Math.max(y0, q.top); x1 = Math.min(x1, q.right); y1 = Math.min(y1, q.bottom); } } return x1 - x0 > 3 && y1 - y0 > 3; };
    const inView = (e) => vis(e) && clip(e.getBoundingClientRect(), e.parentElement);
    const nameOf = (e) => {
      const lab = e.labels && e.labels[0] ? sq(e.labels[0].textContent) : ''; const host = e.closest('dm-input, dm-select, dm-switch, dm-button, dm-menu-button, dm-code');
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)) return lab || sq(e.getAttribute('aria-label')) || sq(host && (host.getAttribute('label') || host.getAttribute('aria-label'))) || sq(e.placeholder) || e.type;
      if (e.classList.contains('CodeMirror')) return 'kodruta';
      return (sq(e.innerText || e.textContent) || sq(e.getAttribute('aria-label')) || sq(e.getAttribute('data-tip')) || sq(e.title)).slice(0, 110);
    };
    const kindOf = (e) => {
      const t = e.tagName, r = e.getAttribute('role');
      if (t === 'SUMMARY') return 'avsnitt'; if (r === 'tab') return 'flik'; if (r === 'treeitem') return 'trädrad'; if (r === 'option') return 'listrad';
      if (e.closest('dm-menu-button') || e.getAttribute('aria-haspopup')) return 'menyknapp';
      if (t === 'SELECT') return 'val'; if (t === 'INPUT') return /checkbox|radio/.test(e.type) || r === 'switch' ? 'kryss' : e.type === 'file' ? 'fil' : 'fält'; if (t === 'TEXTAREA' || e.classList.contains('CodeMirror')) return 'fält'; if (t === 'A') return 'länk';
      return r === 'switch' ? 'kryss' : 'knapp';
    };
    const controls = (root) => Array.from(root.querySelectorAll(CTRL)).filter((e) => !(e.parentElement && e.parentElement.closest('button, a[href], [role="tab"], [role="option"], .CodeMirror')) && !e.closest('.ol-viewport .ol-attribution'));
    const words = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}\-.,:/%²³]*/gu) || []).length;
    function text() { // words seen now, by zone
      const out = {}; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const range = document.createRange();
      for (let n; (n = w.nextNode());) { const p = n.parentElement; const s = sq(n.data); if (!s || !p || p.closest('script, style, option, .dm-visually-hidden, .dm-tooltip, .CodeMirror-measure') || !vis(p)) continue; range.selectNodeContents(n); const r = range.getBoundingClientRect(); if (r.width < 2 || !clip(r, p)) continue; const z = zone(p); out[z] = (out[z] || 0) + words(s); }
      return out;
    }
    function count() {
      const cs = controls(document.body).filter(inView); const by = {};
      for (const e of cs) { const z = zone(e); by[z] = by[z] || {}; const k = kindOf(e); by[z][k] = (by[z][k] || 0) + 1; }
      const seen = (s) => Array.from(document.querySelectorAll(s)).filter(inView);
      return { controls: by, n: cs.length, words: text(), cards: seen('.dm-card').length, cardsAll: Array.from(document.querySelectorAll('.dm-card')).filter(vis).length, primary: seen('.dm-shell [variant="primary"], .dm-shell .dm-btn[data-variant="primary"], .dm-shell .dm-btn-primary').map((e) => sq(e.innerText)), tables: seen('table, dm-table').length, scrolls: Array.from(document.querySelectorAll('.dm-center, .dm-center *, .dm-right *, .dm-left *')).filter((e) => vis(e) && e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => zone(e) + ' ' + (e.scrollHeight / e.clientHeight).toFixed(1) + '×').slice(0, 8), nocontrolname: cs.filter((e) => !nameOf(e)).length };
    }
    async function menu(btn) {
      const had = document.querySelectorAll('dialog[open]').length; btn.click(); await wait(180); const asked = Array.from(document.querySelectorAll('dialog[open]')); if (asked.length > had) { const d = /** @type {any} */ (asked.pop()); const said = 'dialog: ' + sq(d.innerText).slice(0, 200); const no = d.querySelector('.dm-dialog-actions button'); if (no) no.click(); else d.close(); await wait(200); return said; } const m = Array.from(document.querySelectorAll('.dm-menu')).pop(); if (!m) { const id = btn.getAttribute('aria-controls'); const p = id && document.getElementById(id); const pop = (p && vis(p) && p) || Array.from(document.querySelectorAll('.dm-popover, .dm-tb-panel')).find(vis); const got = pop ? controls(pop).map((e) => kindOf(e) + ': ' + nameOf(e)) : null; const said = pop ? sq(pop.innerText).slice(0, 200) : ''; document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); if (btn.getAttribute('aria-expanded') === 'true') btn.click(); await wait(60); return got ? { panel: got, said } : null; }
      const out = []; for (const x of m.querySelectorAll('.dm-menu-heading, .dm-menu-item')) { if (x.matches('.dm-menu-heading')) out.push('# ' + sq(x.textContent)); else if (x.matches('.dm-menu-item')) { const l = x.querySelector('.dm-menu-label'); out.push((x.getAttribute('aria-disabled') ? '(av) ' : '') + sq(l ? l.textContent : x.textContent)); } }
      const find = !!m.querySelector('.dm-menu-find'); document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(60); const left = document.querySelector('.dm-menu'); if (left) left.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(40);
      return { find, items: out };
    }
    async function take(o = {}) {
      const res = { at: location.hash, title: sq((document.querySelector('.dm-center h1, .dm-center h2') || {}).textContent), count: count() };
      if (o.only === 'count') return res;
      const roots = o.root ? [document.querySelector(o.root)] : ['.dm-left', '.dm-center', '.dm-right', '.dm-toolrow'].map((s) => document.querySelector('.dm-shell > ' + s) || document.querySelector(s)).concat(Array.from(document.querySelectorAll('dialog[open], .dm-floating')));
      const first = new Map(); const note = () => { for (const r of roots) if (r) for (const d of r.querySelectorAll('details')) if (!first.has(d)) first.set(d, d.open); };
      for (let i = 0; i < 3; i++) { note(); let any = false; for (const [d, was] of first) if (!d.open && !d.dataset.census) { d.dataset.census = '1'; d.open = true; any = true; } if (!any) break; await wait(500); }
      const list = []; const heads = (e) => { const p = []; for (let d = e.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) { const s = d.querySelector(':scope > summary'); if (s && s !== e) p.unshift(sq((s.querySelector('.dm-collapsible-title') || s).textContent) + (first.get(d) ? '' : '▸')); } return p; };
      for (const r of roots) { if (!r) continue; for (const e of controls(r)) { const v = vis(e); if (!v && !(e.closest('dm-switch'))) continue; const own = e.tagName === 'SUMMARY' ? e.parentElement : null; const card = e.closest('.dm-card'); const ch = card && card.querySelector('h2, h3, h4, .dm-card-title');
        list.push({ z: zone(e), k: kindOf(e), n: nameOf(e), tip: sq((e.closest('[data-tip]') || e).getAttribute('data-tip')).slice(0, 160) || undefined, i: heads(e), c: ch ? sq(ch.textContent).slice(0, 60) : undefined, shut: own ? !first.get(own) : undefined, off: e.disabled || e.getAttribute('aria-disabled') === 'true' || undefined, o: e.tagName === 'SELECT' ? Array.from(e.options).map((x) => sq(x.text)).slice(0, 60) : undefined, prim: e.matches('[data-variant="primary"], .dm-btn-primary') || !!e.closest('dm-button[variant="primary"]') || undefined, el: e }); } }
      if (o.menus !== false) for (const x of list) if (x.k === 'menyknapp' && !x.off && x.z !== 'topp') { try { x.menu = await menu(x.el) || undefined; } catch (err) { x.menu = String(err); } }
      for (const x of list) delete x.el; for (const [d, was] of first) { if (!was) d.open = false; delete d.dataset.census; }
      res.text = sq((document.querySelector('.dm-center') || {}).innerText).slice(0, 3000); res.right = sq((document.querySelector('.dm-right') || {}).innerText).slice(0, 800); res.list = list; return res;
    }
    /** How far one scrolls in the menu that is open, its words, and in which window of it each of some items stands. @param {string[]} ids */
    function longMenu(ids) {
      const m = document.querySelector('.dm-menu'); if (!m) return null; const box = m.getBoundingClientRect(); const items = Array.from(m.querySelectorAll('.dm-menu-item')).filter((x) => x.getClientRects().length);
      const at = (/** @type {Element} */ x) => { const r = x.getBoundingClientRect(); return { x: Math.round(r.left - box.left), end: r.bottom - box.top + m.scrollTop }; };
      return { width: innerWidth, items: items.length, columns: new Set(items.map((x) => at(x).x)).size, windows: Number((m.scrollHeight / m.clientHeight).toFixed(2)), words: words(/** @type {any} */ (m).innerText), seen: (count().words || {}).meny || 0,
        turns: ids.map((id) => { const x = m.querySelector(`[data-menu-item="${id}"]`); return [id, x && !x.getClientRects().length ? 'other tab' : x ? Number(Math.max(0, at(x).end / m.clientHeight - 1).toFixed(2)) : 'none']; }) };
    }
    /** What the tips of an open menu lie over, each shown in turn: how many tips over the search field, over their own row, over another row, and beside the window. */
    function tipsOver() {
      const m = document.querySelector('.dm-menu'); if (!m) return null; const tips = D.require('ui/tooltip'); const field = m.querySelector('.dm-menu-find'); const got = { tips: 0, field: 0, own: 0, others: 0, out: 0, narrowest: 999 };
      const items = Array.from(m.querySelectorAll('.dm-menu-item')); const meet = (/** @type {DOMRect} */ a, /** @type {DOMRect} */ b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
      for (const x of items) {
        x.scrollIntoView({ block: 'nearest' }); if (!tips.show(x)) continue; got.tips++; const t = /** @type {HTMLElement} */ (document.getElementById(tips.ID)).getBoundingClientRect(); const frame = m.getBoundingClientRect(); got.narrowest = Math.min(got.narrowest, Math.round(t.width));
        if (field && meet(t, field.getBoundingClientRect())) got.field++; if (meet(t, x.getBoundingClientRect())) got.own++; if (meet(t, frame) && items.some((y) => y !== x && meet(t, y.getBoundingClientRect()))) got.others++;
        if (t.left < 0 || t.top < 0 || t.right > innerWidth || t.bottom > innerHeight) got.out++;
      }
      tips.hide(); m.scrollTop = 0; return got;
    }
    return { take, count, menu, longMenu, tipsOver, wait, controls, nameOf, vis, kindOf, inView, sq };
  });
})();
