// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What is wrong with a view as it stands on the screen: cut texts, what lies outside its panel or over something else, faint texts, small
 * press areas, buttons without a tip and text keys that show. Measured in every picture of the scenes (tests/scenes.js, tools/take_pictures.py)
 * and by tests/narrow.test.js in every mode.
 */
(function () {
  'use strict';
  const D = /** @type {any} */ (globalThis).Dataspatium;
  D.define('tests/screen-audit', [], () => {
    /** The first words of the app's text keys (ai, model …). @type {Set<string>|null} */ let first = null;
    const areas = () => first || (first = new Set(D.require('ui/i18n').keys('sv').map((/** @type {string} */ k) => k.split('.')[0])));
    /** What is wrong to the eye: sideways scrolling, texts cut off, buttons on each other, small touch targets, low contrast, keys for texts. @param {ParentNode} [root] the part of the page */
    function audit(root = document.body) {
      /** @type {Set<string>} */ const out = new Set(); const narrow = innerWidth < 1100; const body = document.documentElement;
      const seen = (e) => { if (e.checkVisibility && !e.checkVisibility({ contentVisibilityAuto: true })) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && getComputedStyle(e).visibility !== 'hidden'; };
      const word = (e) => { const data = Array.from(e.attributes).filter((x) => x.name.startsWith('data-') && !/^data-(tip|size|variant)/.test(x.name)).slice(0, 2).map((x) => x.name + (x.value ? '=' + x.value.slice(0, 20) : '')).join(' '); const up = e.closest('[data-card], dialog, .dm-right, .dm-left, .dm-topbar, .dm-toolrow'); return e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : '') + (data ? `[${data}]` : '') + ' "' + ((e.textContent || '').trim() || e.getAttribute('aria-label') || e.getAttribute('data-tip') || '').trim().replace(/\s+/g, ' ').slice(0, 40) + '"' + (up && up !== e ? ' in ' + (up.getAttribute('data-card') || up.className || up.tagName).toString().split(' ')[0] : ''); };
      const rgb = (x) => { const m = /rgba?\(([^)]+)\)/.exec(x); if (!m) return null; const p = m[1].split(/[ ,/]+/).map(Number); return p.length < 4 ? [p[0], p[1], p[2], 1] : p; };
      const lum = (c) => { const f = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
      if (body.scrollWidth > innerWidth + 1) out.add(`PAGE scrolls sideways ${body.scrollWidth} > ${innerWidth}`);
      const buttons = [];
      for (const e of /** @type {any[]} */ (Array.from(root.querySelectorAll('*')))) {
        if (e.closest('svg, .ol-viewport, .leaflet-container, .CodeMirror, .dm-visually-hidden') || e.tagName === 'DM-ICON' || !seen(e)) continue;
        const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); const over = e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2;
        const own = Array.from(e.childNodes).filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim();
        if (over && /auto|scroll/.test(cs.overflowX)) out.add(`SCROLL ${word(e)} ${e.scrollWidth} > ${e.clientWidth}`);
        // How far one has to scroll to see all of it, counted in what is seen at a time.
        if (/auto|scroll/.test(cs.overflowY) && e.clientHeight > 100 && e.scrollHeight > e.clientHeight * 1.1) out.add(`TALL ${word(e)} ${(e.scrollHeight / e.clientHeight).toFixed(1)} times what is seen`);
        if (over && /hidden|clip/.test(cs.overflowX) && own && !e.closest('.dm-left .dm-list-item, .dm-left [role="treeitem"], .dm-left .dm-list-sub, .dm-left .dm-truncate') && !e.getAttribute('data-tip') && !e.title && !e.closest('[data-tip]')) out.add(`CUT ${word(e)} ${e.scrollWidth} > ${e.clientWidth}`);
        const pane = own && e.closest('.dm-right, .dm-left, dialog');
        if (pane) { const p = pane.getBoundingClientRect(); if ((r.right > p.right + 1 || r.left < p.left - 1) && !e.closest('.dm-table-scroll, .dm-gantt, pre')) out.add(`OUTSIDE ${word(e)} by ${Math.round(Math.max(r.right - p.right, p.left - r.left))}`); }
        const key = (/** @type {string} */ x) => /^[a-z][a-z0-9]*(\.[a-zA-Z0-9_]+){1,}$/.test(x) && !/\.[a-z]{2,4}$/.test(x);
        if (own && key(own)) out.add('KEY ' + word(e));
        // What a choice offers is not drawn until it opens; a table's column (towns.Town) is no key.
        if (e.tagName === 'SELECT') for (const x of e.options) if (key(x.text.trim()) && areas().has(x.text.trim().split('.')[0])) out.add(`KEY ${x.text.trim()} in ${word(e)}`);
        if (own && !e.closest('[disabled], [aria-disabled="true"]')) {
          const c = rgb(cs.color); let b = null; for (let p = e; p && !b; p = p.parentElement) { const g = rgb(getComputedStyle(p).backgroundColor); if (g && g[3] > 0.95) b = g; }
          if (c && b && c[3] > 0.95) { const [hi, lo] = [lum(c), lum(b)].sort((m, n) => n - m); const k = (hi + 0.05) / (lo + 0.05); if (k < 4.5) out.add(`CONTRAST ${word(e)} ${k.toFixed(1)}`); }
        }
        // The cube's faces are one control drawn in space.
        if (/^(BUTTON|INPUT|SELECT|SUMMARY|TEXTAREA)$/.test(e.tagName) && !e.closest('dm-viewcube')) {
          buttons.push([e, r]);
          const box = /checkbox|radio/.test(e.type || '') && e.closest('label') ? e.closest('label').getBoundingClientRect() : r;
          if (narrow && e.closest('.dm-shell, dialog, .dm-toast') && (box.height < 43.5 || (e.tagName === 'BUTTON' && box.width < 43.5))) out.add(`SMALL ${word(e)} ${Math.round(box.width)}×${Math.round(box.height)}`);
          if (e.tagName === 'BUTTON' && !e.textContent.trim() && !e.getAttribute('data-tip') && !e.closest('[data-tip]')) out.add('NOTIP ' + word(e));
        }
      }
      for (let i = 0; i < buttons.length; i++) for (let j = i + 1; j < buttons.length; j++) {
        const [a, ra] = buttons[i]; const [b, rb] = buttons[j]; const x0 = Math.max(ra.left, rb.left); const x1 = Math.min(ra.right, rb.right); const y0 = Math.max(ra.top, rb.top); const y1 = Math.min(ra.bottom, rb.bottom);
        if (x1 - x0 < 4 || y1 - y0 < 4 || a.contains(b) || b.contains(a)) continue;
        // A heading keeps room for its own buttons, and the sheet of the narrow window lies over the view.
        if ([a, b].some((e) => e.matches('.dm-collapsible-head')) || (narrow && !a.closest('.dm-right') !== !b.closest('.dm-right'))) continue;
        const hit = document.elementsFromPoint((x0 + x1) / 2, (y0 + y1) / 2); if (a.closest('.dm-menu, .dm-toast') || b.closest('.dm-menu, .dm-toast')) continue; // over the view on purpose
        // Scrolled in under a row that stands at the list's foot with a ground of its own: hidden there, and the press goes to the row.
        const under = (x, y) => { const row = x.closest('.dm-row-stuck'); const at = row ? hit.indexOf(row) : -1; const g = at < 0 ? null : rgb(getComputedStyle(row).backgroundColor); return !!g && g[3] > 0.95 && !row.contains(y) && hit.findIndex((h) => h === y || y.contains(h)) > at; };
        if (under(a, b) || under(b, a)) continue;
        if (hit.some((h) => h === a || a.contains(h)) && hit.some((h) => h === b || b.contains(h))) out.add(`OVERLAP ${word(a)} and ${word(b)}`);
      }
      return Array.from(out).slice(0, 80);
    }
    return { audit };
  });
})();
