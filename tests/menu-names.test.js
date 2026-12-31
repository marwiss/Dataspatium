// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of a menu that shows only the names (ui/menu `names`, B-444): the explanations as tips, whole groups in columns, the keys, the search and Lägg till in Rita. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('ui/components');
  const menu = D.require('ui/menu'); const tooltip = D.require('ui/tooltip'); const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const key = (/** @type {any} */ el, /** @type {string} */ k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const idOf = (/** @type {any} */ el) => el && el.getAttribute('data-menu-item'); const now = () => idOf(document.activeElement);
  /** Four groups of six, the last item off. @param {string[]} [chosen] */
  const items = (chosen = []) => ['Väggar', 'Tak', 'Mark', 'Spår'].flatMap((g, i) => [{ id: 'g' + i, separator: true, label: g }].concat(Array.from({ length: 6 }, (_, k) => /** @type {any} */ ({
    id: `i${i}${k}`, label: `${g} ${k}`, hint: `Förklaring om ${g.toLowerCase()} nummer ${k} med ett sällsynt${k === 4 && i === 2 ? ' murmeldjur' : ''} (V${k})`, keys: 'V' + k, disabled: i === 3 && k === 5, onSelect: () => chosen.push(`i${i}${k}`) }))));
  const open = (/** @type {any} */ o = {}) => menu.open(Object.assign({ items: items(), x: 10, y: 10, find: 'Sök', names: true, label: 'Lägg till' }, o));

  test('menu of names: only the names and their letters stand there, the explanation is the tip and is read out, and nothing is gone (P-3196)', async (assert) => {
    await wait(100); const m = open();
    try {
      const all = /** @type {any[]} */ (Array.from(m.el.querySelectorAll('[data-menu-item]'))); assert.equal(all.length, 24); assert.equal(m.el.querySelectorAll('.dm-menu-hint').length, 0, 'no explanation in sight');
      const one = all[4]; const said = items()[5].hint; assert.deepEqual([one.querySelector('.dm-menu-label').textContent, one.querySelector('.dm-menu-keys').textContent, one.getAttribute('data-tip'), one.getAttribute('aria-description')], ['Väggar 4', 'V4', said, said]);
      const parts = Array.from(m.el.querySelectorAll('[role="group"]')); assert.deepEqual(parts.map((p) => [p.getAttribute('aria-label'), p.querySelectorAll('[data-menu-item]').length]), [['Väggar', 6], ['Tak', 6], ['Mark', 6], ['Spår', 6]]);
      const columns = new Set(all.map((x) => Math.round(x.getBoundingClientRect().left))); assert.equal(columns.size, 2, 'columns at ' + innerWidth);
      for (const p of parts) assert.equal(new Set(Array.from(p.children, (x) => Math.round(x.getBoundingClientRect().left))).size, 1, p.getAttribute('aria-label') + ' in one column');
      if (innerWidth < 1100) assert.ok(all.every((x) => x.getBoundingClientRect().height >= 43.5), 'rows for a finger');
    } finally { m.close(false); }
    const plain = menu.open({ items: items(), x: 10, y: 10 }); try { assert.equal(plain.el.querySelectorAll('.dm-menu-hint').length, 24, 'a menu that does not ask is as before'); assert.ok(!plain.el.querySelector('.dm-menu-keys, .dm-menu-columns')); } finally { plain.close(false); }
    return 'ok';
  });

  test('menu of names: the arrows go down through the groups and across to the item beside, and what is off says why when pressed (P-3196)', async (assert) => {
    await wait(100); tooltip.install(); const chosen = /** @type {string[]} */ ([]); const m = open({ items: items(chosen) });
    try {
      assert.equal(now(), 'i00'); key(document.activeElement, 'ArrowDown'); assert.equal(now(), 'i01'); for (let i = 0; i < 5; i++) key(document.activeElement, 'ArrowDown'); assert.equal(now(), 'i10', 'on into the next group');
      key(document.activeElement, 'Home'); key(document.activeElement, 'ArrowDown'); key(document.activeElement, 'ArrowRight');
      { const a = m.el.querySelector('[data-menu-item="i01"]').getBoundingClientRect(); const b = /** @type {any} */ (document.activeElement).getBoundingClientRect(); assert.ok(b.left > a.left + 50 && Math.abs(b.top - a.top) < 40, 'beside it: ' + now()); key(document.activeElement, 'ArrowRight'); assert.ok(now() !== 'i01', 'no further'); key(document.activeElement, 'ArrowLeft'); assert.equal(now(), 'i01', 'and back'); }
      const off = /** @type {any} */ (m.el.querySelector('[data-menu-item="i35"]')); off.scrollIntoView(); await wait(150); off.click(); const tip = /** @type {any} */ (document.getElementById(tooltip.ID)); assert.ok(m.el.isConnected && !chosen.length, 'not chosen'); assert.ok(tip && !tip.hidden && tip.textContent.startsWith('Förklaring om spår nummer 5'), 'why it is off');
      const t = tip.getBoundingClientRect(); const o = off.getBoundingClientRect(); assert.ok(t.bottom <= o.top + 0.5 || t.top >= o.bottom - 0.5 || t.left >= o.right - 0.5 || t.right <= o.left + 0.5, 'not over the item itself');
      off.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', isPrimary: true })); /** @type {any} */ (m.el.querySelector('[data-menu-item="i02"]')).click(); assert.deepEqual(chosen, ['i02']);
    } finally { tooltip.hide(); m.close(false); }
    return 'ok';
  });

  test('menu of names: the search finds by the explanation too and then shows it, the best first in one column, and all comes back as it was (P-3196)', async (assert) => {
    await wait(100); const m = open();
    try {
      const field = /** @type {any} */ (m.el.querySelector('.dm-menu-find')); field.focus(); const write = (/** @type {string} */ s) => { field.value = s; field.dispatchEvent(new Event('input')); };
      const shown = () => Array.from(m.el.querySelectorAll('[data-menu-item]:not([hidden])')).filter((x) => x.getClientRects().length).map(idOf); const before = shown();
      write('murmeldjur'); assert.deepEqual(shown(), ['i24']); assert.equal(document.activeElement, field, 'the field keeps the focus'); assert.ok(m.el.querySelector('[data-menu-item="i24"]').textContent.includes('murmeldjur'), 'seen why');
      write('tak'); assert.deepEqual(shown(), ['i10', 'i11', 'i12', 'i13', 'i14', 'i15']); assert.equal(m.el.querySelectorAll('.dm-menu-hint').length, 0, 'found by name: no explanation'); assert.equal(new Set(Array.from(m.el.querySelectorAll('[data-menu-item]:not([hidden])')).filter((x) => x.getClientRects().length).map((x) => Math.round(x.getBoundingClientRect().left))).size, 1, 'one column');
      write('altan'); assert.deepEqual([shown(), m.el.querySelector('[data-menu-none]').textContent], [[], D.t('menu.find.none')]);
      write(''); assert.deepEqual(shown(), before, 'as it was'); assert.equal(m.el.querySelectorAll('.dm-menu-hint').length, 0);
    } finally { m.close(false); }
    return 'ok';
  });

  test('menu of names: a tip never lies over the search field or its own row, nor over the rows beside, at a computer, a tablet and a phone (P-3196)', async (assert) => {
    await wait(100); tooltip.install(); const real = innerWidth; const own = Object.getOwnPropertyDescriptor(window, 'innerWidth'); const told = /** @type {string[]} */ ([]); const long = 'En takkupa på ett sadeltak, valmat tak eller pulpettak: klicka på takfallet där den ska sitta. Den får väggar, eget tak, ett hål i taket och ett fönster. (DM)';
    const many = items().concat(items().map((/** @type {any} */ x) => Object.assign({}, x, { id: 'n' + x.id, hint: long }))); const meet = (/** @type {any} */ a, /** @type {any} */ b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
    // The window's own width and, with the menu as wide as it is there, a tablet's, a narrow one's and a phone's; `full`: a menu that leaves no room beside it.
    for (const [width, menuWidth, full] of /** @type {Array<[number, number, boolean]>} */ ([[real, 0, false], [768, 520, false], [390, 235, false], [390, 374, true]])) {
      if (width > real) continue; let m = /** @type {any} */ (null);
      try {
        Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => width }); m = open({ items: many, x: 8, y: 8 }); if (menuWidth) Object.assign(m.el.style, { left: '8px', width: menuWidth + 'px', minWidth: '0px', maxWidth: 'none' }); if (menuWidth === 235) m.el.querySelector('.dm-menu-columns').style.columns = 'auto'; Object.assign(m.el.style, { top: '8px', height: innerHeight - 16 + 'px', maxHeight: 'none' });
        const field = m.el.querySelector('.dm-menu-find'); const all = /** @type {any[]} */ (Array.from(m.el.querySelectorAll('[data-menu-item]'))); let others = 0;
        for (const x of all) {
          x.scrollIntoView({ block: 'nearest' }); assert.ok(tooltip.show(x), `${width}: ${idOf(x)} has a tip`); const tip = /** @type {any} */ (document.getElementById(tooltip.ID)); const r = tip.getBoundingClientRect(); const at = `${width} (menu ${Math.round(m.el.getBoundingClientRect().width)}), ${idOf(x)}: `;
          assert.ok(!meet(r, field.getBoundingClientRect()), at + 'over the search field'); assert.ok(!meet(r, x.getBoundingClientRect()), at + 'over its own row'); assert.ok(r.left >= 0 && r.top >= 0 && r.right <= width && r.bottom <= innerHeight, at + 'outside the window');
          assert.ok(tip.scrollWidth <= tip.clientWidth, at + 'a word is cut'); const hit = all.filter((y) => y !== x && meet(r, y.getBoundingClientRect())).length; others = Math.max(others, hit); if (!full) assert.equal(hit, 0, at + 'over other rows');
        }
        assert.ok(others <= 8, `${width}: over ${others} rows`); told.push(`${width}/${menuWidth || 'own'}: over ${others} other rows at most`);
      } finally { tooltip.hide(); if (m) m.close(false); if (own) Object.defineProperty(window, 'innerWidth', own); else delete (/** @type {any} */ (window)).innerWidth; }
    }
    assert.equal(innerWidth, real);
    // A tip made narrow leaves the next one its width.
    const b = document.createElement('button'); b.setAttribute('data-tip', long); b.style.cssText = 'position:fixed; left:40px; top:40px;'; document.body.append(b); try { tooltip.show(b); assert.equal(/** @type {any} */ (document.getElementById(tooltip.ID)).style.maxWidth, ''); } finally { tooltip.hide(); b.remove(); }
    return told.join('; ');
  });

  test('menu of names: opened with a finger no tip comes by itself, only when an item is held; with the keyboard the first item tells its own (P-3196)', async (assert) => {
    tooltip.install(); tooltip.hide(); const chosen = /** @type {string[]} */ ([]); const b = /** @type {any} */ (document.createElement('dm-menu-button')); b.setAttribute('label', 'Lägg till'); b.setAttribute('find', 'Sök'); b.setAttribute('names-only', ''); b.style.cssText = 'position:fixed; left:8px; bottom:8px;'; b.items = () => items(chosen); document.body.append(b); await wait(50);
    const inner = b.querySelector('button'); const tip = () => { const x = document.getElementById(tooltip.ID); return x && !x.hidden ? x.textContent : ''; };
    const finger = (/** @type {any} */ el, /** @type {string} */ type) => { const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', isPrimary: true, pointerId: 7, clientX: r.left + 5, clientY: r.top + 5 })); };
    const tap = (/** @type {any} */ el) => { finger(el, 'pointerdown'); finger(el, 'pointerup'); finger(el, 'pointerout'); el.click(); };
    try {
      tap(inner); let m = /** @type {any} */ (menu.current()); assert.ok(m && now() === 'i00', 'open, with the focus on the first'); await wait(tooltip.PRESS_DELAY + 200); assert.equal(tip(), '', 'no tip by itself');
      const held = m.el.querySelector('[data-menu-item="i03"]'); finger(held, 'pointerdown'); await wait(tooltip.PRESS_DELAY + 150); assert.ok(tip().startsWith('Förklaring om väggar nummer 3'), 'held: its tip'); finger(held, 'pointerup'); held.click(); assert.deepEqual([chosen, menu.current() === m], [[], true], 'who reads has not chosen'); tooltip.hide(); await wait(450);
      tap(held); assert.deepEqual([chosen, tip()], [['i03'], ''], 'a tap chooses');
      inner.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); inner.click(); m = menu.current(); assert.ok(tip().startsWith('Förklaring om väggar nummer 0'), 'by the keyboard: ' + tip());
    } finally { tooltip.hide(); const m = menu.current(); if (m) m.close(false); b.remove(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true })); }
    return 'ok';
  });

  test('menu of names: two tabs show one half at a time, the menu and the focus stand still, the keys go between them, and the search finds in both (F878 a)', async (assert) => {
    const chosen = /** @type {string[]} */ ([]); const list = items(chosen).map((x) => Object.assign(x, { tab: /^(g|i)[01]/.test(x.id) || x.id === 'g0' ? 'a' : 'b' })).filter((x) => !/^i3[1-5]/.test(x.id));
    const m = open({ items: list, x: 10, y: innerHeight - 10, tabs: { open: 'a', list: [{ id: 'a', label: 'Byggnad' }, { id: 'b', label: 'Mark och väg' }] } });
    try {
      const shown = () => Array.from(m.el.querySelectorAll('.dm-menu-item')).filter((/** @type {any} */ x) => x.getClientRects().length).map(idOf); const tab = (/** @type {string} */ id) => /** @type {any} */ (m.el.querySelector(`[data-menu-tab="${id}"]`)); const box = () => { const r = m.el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
      const press = (/** @type {string} */ k, shiftKey = false) => /** @type {Element} */ (document.activeElement).dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true })); const at = box(); const field = /** @type {any} */ (m.el.querySelector('.dm-menu-find'));
      assert.deepEqual([shown().length, now(), tab('a').getAttribute('aria-selected'), tab('b').getAttribute('aria-selected')], [12, 'i00', 'true', 'false']); assert.ok(m.el.querySelector('[role="menu"]').id === tab('a').getAttribute('aria-controls') && !m.el.matches('[role="menu"]'), 'the tabs are not inside the menu');
      if (matchMedia('(max-width: 1099px), (any-pointer: coarse)').matches) assert.ok(tab('a').getBoundingClientRect().height >= 43.5, 'high enough for a finger');
      tab('b').click(); assert.deepEqual(shown(), ['i20', 'i21', 'i22', 'i23', 'i24', 'i25', 'i30']); assert.deepEqual(box(), at, 'the menu stands still'); assert.equal(document.activeElement, tab('b'), 'the focus on the tab'); assert.deepEqual([tab('a').tabIndex, tab('b').tabIndex], [-1, 0]);
      press('ArrowRight'); assert.equal(document.activeElement, tab('a')); assert.equal(shown().length, 12); press('ArrowLeft'); assert.equal(document.activeElement, tab('b')); press('Home'); assert.equal(document.activeElement, tab('a')); press('End'); assert.equal(document.activeElement, tab('b')); assert.deepEqual(box(), at);
      press('Tab'); assert.equal(now(), 'i20', 'Tab goes into the list'); press('ArrowDown'); assert.equal(now(), 'i21'); press('Tab', true); assert.equal(document.activeElement, tab('b')); press('Tab', true); assert.equal(document.activeElement, field); press('Tab'); assert.equal(document.activeElement, tab('b'));
      field.focus(); field.value = '0'; field.dispatchEvent(new Event('input')); assert.deepEqual(shown().slice().sort(), ['i00', 'i10', 'i20', 'i30'], 'found under both'); assert.ok([tab('a'), tab('b')].every((x) => x.getAttribute('aria-selected') === 'false'));
      tab('a').click(); assert.ok(field.value === '' && shown().length === 12, 'a tab ends the search'); press('ArrowDown'); press('Enter'); assert.deepEqual(chosen, ['i00']); assert.ok(!menu.current());
    } finally { m.close(false); }
    return 'ok';
  });

  test('menu of names: Lägg till opens on Byggnad, and on Mark och väg only where the model has nothing but roads or ground (F878 a)', async (assert) => {
    await D.ensure(['bearbeta', 'model-tools']).catch(() => null); const order = D.require('ui/bearbeta/tool-order'); const on = (/** @type {string[]} */ ...x) => order.opensOn(['IfcProject', 'IfcSite', 'IfcCartesianPoint'].concat(x));
    assert.deepEqual([on(), on('IfcBuilding', 'IfcBuildingStorey'), on('IfcWall'), on('IfcWall', 'IfcGeographicElement'), on('IfcAlignment', 'IfcCourse', 'IfcDoor')], Array(5).fill('building'), 'empty, a building, and both');
    assert.deepEqual([on('IfcAlignment', 'IfcAlignmentSegment'), on('IfcRoad', 'IfcCourse', 'IfcBuilding', 'IfcBuildingStorey'), on('IfcGeographicElement'), on('IfcRailway', 'IfcRail')], Array(4).fill('land'));
    let classes = /** @type {string[]} */ ([]); const strip = D.require('ui/bearbeta/model-tools').create({ handle: () => null, storeys: () => [], add: () => ({}), classes: () => classes }); document.body.appendChild(strip.el);
    try {
      await wait(300); const said = /** @type {string[]} */ ([]);
      for (const [list, tab, tool] of /** @type {Array<[string[], string, string]>} */ ([[[], 'building', 'wall'], [['IfcAlignment'], 'land', 'terrain'], [['IfcWall', 'IfcAlignment'], 'building', 'wall']])) {
        classes = list; const b = /** @type {any} */ (strip.el.querySelector('[data-model-tools-group="build"]')); const n = b.items().filter((/** @type {any} */ x) => !x.separator); b.querySelector('button').click(); const m = menu.current();
        try { assert.equal(m.el.querySelector('[data-menu-tab][aria-selected="true"]').getAttribute('data-menu-tab'), tab, list.join()); const seen = Array.from(m.el.querySelectorAll('[data-menu-item]')).filter((/** @type {any} */ x) => x.getClientRects().length); assert.ok(seen.some((x) => idOf(x) === tool)); assert.equal(m.el.querySelectorAll('[data-menu-item]').length, n.length, 'every tool is there'); said.push(`${tab} ${seen.length} of ${n.length}`); } finally { m.close(false); }
        await wait(300);
      }
      return said.join('; ');
    } finally { strip.destroy(); strip.el.remove(); }
  });

  test('menu of names: Lägg till in Rita and Ändra have every tool with its name, its letters and its tip, Ta bort among the first (P-3196, F875 a)', async (assert) => {
    await D.ensure(['bearbeta', 'model-tools']).catch(() => null); const tools = D.require('ui/bearbeta/model-tools'); const strip = tools.create({ handle: () => null, storeys: () => [], add: () => ({}) }); document.body.appendChild(strip.el);
    const said = /** @type {string[]} */ ([]);
    try {
      await wait(300); const of = (/** @type {string} */ g) => /** @type {any} */ (strip.el.querySelector(`[data-model-tools-group="${g}"]`)); assert.ok(of('build').hasAttribute('names-only') && of('modify').hasAttribute('names-only'));
      of('build').querySelector('button').click(); const m = menu.current(); const want = of('build').items().filter((/** @type {any} */ x) => !x.separator);
      try {
        const got = /** @type {any[]} */ (Array.from(m.el.querySelectorAll('[data-menu-item]'))); assert.deepEqual(got.map(idOf), want.map((/** @type {any} */ x) => x.id)); assert.ok(got.every((x) => x.getAttribute('data-tip') && x.getAttribute('aria-description') && x.querySelector('dm-icon, svg, .dm-icon')), 'each with a tip and an icon');
        assert.equal(m.el.querySelector('[data-menu-item="wall"] .dm-menu-keys').textContent, D.require('ui/bearbeta/model-keys').KEYS.wall); const box = m.el; const turns = box.scrollHeight / box.clientHeight;
        assert.ok(turns < (innerWidth >= 1100 ? 1.5 : 2.2), 'about one window, two with rows for a finger: ' + turns.toFixed(2)); assert.equal(new Set(got.filter((x) => !x.hidden).map((x) => Math.round(x.getBoundingClientRect().left))).size, 2, 'two columns at ' + innerWidth); said.push(`Lägg till ${got.length} tools, ${turns.toFixed(2)} windows of ${box.clientHeight} px at ${innerWidth}`);
      } finally { m.close(false); }
      of('modify').querySelector('button').click(); const c = menu.current(); const asked = of('modify').items().filter((/** @type {any} */ x) => !x.separator);
      try {
        const got = /** @type {any[]} */ (Array.from(c.el.querySelectorAll('[data-menu-item]'))); assert.deepEqual(got.map(idOf), asked.map((/** @type {any} */ x) => x.id)); assert.equal(got.length, 24, 'none gone'); assert.deepEqual(got.slice(0, 6).map(idOf), ['move', 'copy', 'rotate', 'mirror', 'array', 'delete'], 'Ta bort with the common ones');
        assert.equal(c.el.querySelectorAll('.dm-menu-hint').length, 0); for (const x of got) { const k = x.querySelector('.dm-menu-keys'); assert.ok(x.getAttribute('data-tip') && x.getAttribute('aria-description') === x.getAttribute('data-tip'), idOf(x)); if (k) assert.ok(x.getAttribute('data-tip').endsWith(`(${k.textContent})`), idOf(x) + ' tells its letters'); }
        const over = got[4].getBoundingClientRect(); const del = got[5].getBoundingClientRect(); assert.ok(del.left === over.left && del.top - over.bottom >= 8 && del.top - over.bottom < over.height, `Ta bort kept from Upprepa, by less than a row: ${del.top - over.bottom}`);
        const box = c.el; assert.ok(box.scrollHeight <= box.clientHeight + 1, `all in sight: ${box.scrollHeight} of ${box.clientHeight}`); said.push(`Ändra ${got.length} tools, ${box.clientHeight} px of ${innerHeight}`);
      } finally { c.close(false); }
      return said.join('; ');
    } finally { strip.destroy(); strip.el.remove(); }
  });
})();
