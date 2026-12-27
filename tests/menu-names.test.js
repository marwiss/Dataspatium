// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of a menu that shows only the names (ui/menu `names`, B-444): the explanations as tips, whole groups in columns, the keys, the search and Lägg till in Rita. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('ui/components');
  const menu = D.require('ui/menu'); const tooltip = D.require('ui/tooltip'); const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const wide = () => innerWidth >= 760;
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
      const columns = new Set(all.map((x) => Math.round(x.getBoundingClientRect().left))); assert.equal(columns.size, wide() ? 2 : 1, 'columns at ' + innerWidth);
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
      if (wide()) { const a = m.el.querySelector('[data-menu-item="i01"]').getBoundingClientRect(); const b = /** @type {any} */ (document.activeElement).getBoundingClientRect(); assert.ok(b.left > a.left + 50 && Math.abs(b.top - a.top) < 40, 'beside it: ' + now()); key(document.activeElement, 'ArrowRight'); assert.ok(now() !== 'i01', 'no further'); key(document.activeElement, 'ArrowLeft'); assert.equal(now(), 'i01', 'and back'); } else assert.equal(now(), 'i01', 'one column: it stays');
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

  test('menu of names: Lägg till in Rita has every tool with its name, its letters and its tip, and Ändra is as it was (P-3196)', async (assert) => {
    await D.ensure(['bearbeta', 'model-tools']).catch(() => null); const tools = D.require('ui/bearbeta/model-tools'); const strip = tools.create({ handle: () => null, storeys: () => [], add: () => ({}) }); document.body.appendChild(strip.el);
    try {
      await wait(300); const of = (/** @type {string} */ g) => /** @type {any} */ (strip.el.querySelector(`[data-model-tools-group="${g}"]`)); assert.ok(of('build').hasAttribute('names-only') && !of('modify').hasAttribute('names-only'));
      of('build').querySelector('button').click(); const m = menu.current(); const want = of('build').items().filter((/** @type {any} */ x) => !x.separator);
      try {
        const got = /** @type {any[]} */ (Array.from(m.el.querySelectorAll('[data-menu-item]'))); assert.deepEqual(got.map(idOf), want.map((/** @type {any} */ x) => x.id)); assert.ok(got.every((x) => x.getAttribute('data-tip') && x.getAttribute('aria-description') && x.querySelector('dm-icon, svg, .dm-icon')), 'each with a tip and an icon');
        assert.equal(m.el.querySelector('[data-menu-item="wall"] .dm-menu-keys').textContent, D.require('ui/bearbeta/model-keys').KEYS.wall); const box = m.el; const turns = box.scrollHeight / box.clientHeight;
        if (innerWidth >= 1100 && innerHeight >= 900) assert.ok(turns < 1.5, 'about one window: ' + turns.toFixed(2)); return `${got.length} tools, ${turns.toFixed(2)} windows of ${box.clientHeight} px at ${innerWidth}`;
      } finally { m.close(false); }
    } finally { strip.destroy(); strip.el.remove(); }
  });
})();
