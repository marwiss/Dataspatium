// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * People's own words in the search (P-2392): every word the persons of the usability trial wrote finds the right action or tool
 * first, says by what word when the name does not hold it, the most common actions stand on top, and an aggregated column reads
 * as Summa Kronor while steps still find it as sum_Kronor.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const find = D.require('ui/find-words'); const i18n = D.require('ui/i18n'); const t = i18n.t;
  const datasets = D.require('data/datasets');
  const sv = () => i18n.language() === 'sv';
  const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (let i = 0; i < 200; i++) { const got = fn(); if (got) return got; await new Promise((r) => setTimeout(r, 25)); } throw new Error('never: ' + what); };
  /** What was written, and the action that is to be first. */
  const OPS = () => (sv() ? [['räkna ihop', 'aggregate'], ['summera', 'aggregate'], ['summa', 'aggregate'], ['per grupp', 'aggregate'], ['medelvärde', 'aggregate'], ['slå ihop', 'join'], ['jämföra listor', 'join'], ['vilka saknas', 'join'], ['vlookup', 'join'],
    ['koppla datamängder', 'join'], ['dubb', 'remove_duplicates'], ['samma rad', 'remove_duplicates'], ['ta bort en rad', 'delete_rows'], ['byta ut', 'replace_text'], ['avrunda', 'round_numbers'], ['formel', 'add_column'], ['anonymisera', 'pseudonymize']]
    : [['add up', 'aggregate'], ['sum', 'aggregate'], ['per group', 'aggregate'], ['average', 'aggregate'], ['merge', 'join'], ['compare lists', 'join'], ['missing', 'join'], ['vlookup', 'join'], ['duplicates', 'remove_duplicates'], ['delete a row', 'delete_rows'], ['formula', 'add_column']]);
  const TOOLS = () => (sv() ? [['golv', 'slab'], ['altan', 'slab'], ['trall', 'slab'], ['platta', 'slab'], ['tjocklek', 'wall'], ['stolpe', 'column'], ['staket', 'railing'], ['kakel', 'covering'], ['stuga', 'house'], ['tomtgräns', 'propertyline']]
    : [['floor', 'slab'], ['deck', 'slab'], ['patio', 'slab'], ['thickness', 'wall'], ['post', 'column'], ['fence', 'railing'], ['cottage', 'house']]);

  test('find words: among Åtgärder a person\'s own word gives the right action first and says why; the most common stand on top and in their groups (P-2392)', async (assert) => {
    const ds = await datasets.create({ name: 'Utgifter', columns: [{ name: 'kategori', type: 'text' }, { name: 'Kronor', type: 'integer' }], rows: [['Mat', 100], ['Hyra', 900], ['Mat', 50]] });
    const done = D.require('ui/dialogs').palette({ datasetId: ds.id, kind: 'table', columns: await datasets.columns(ds.id) });
    try {
      const dlg = /** @type {HTMLElement} */ (await until(() => { const x = document.querySelector('dialog[open] [data-op-find]'); return x && x.closest('dialog'); }, 'the actions'));
      const groups = () => Array.from(dlg.querySelectorAll('[data-op-group]:not([hidden])')).map((x) => x.getAttribute('data-op-group'));
      assert.equal(groups()[0], 'common'); assert.deepEqual(Array.from(dlg.querySelectorAll('[data-op-common]')).map((x) => x.getAttribute('data-op-common')), find.COMMON);
      assert.ok(find.COMMON.every((id) => dlg.querySelector(`[data-op="${id}"]`)), 'and in their own groups');
      const was = Array.from(dlg.querySelectorAll('[data-op]')).map((x) => x.getAttribute('data-op'));
      const field = /** @type {any} */ (dlg.querySelector('[data-op-find]')); const write = (/** @type {string} */ v) => { field.value = v; field.dispatchEvent(new Event('input')); };
      const shown = () => /** @type {HTMLElement[]} */ (Array.from(dlg.querySelectorAll('.dm-op-tile'))).filter((x) => x.getClientRects().length);
      for (const [word, id] of OPS()) {
        write(word); const first = shown()[0]; assert.equal(first && first.getAttribute('data-op'), id, `${word}: ${shown().map((x) => x.getAttribute('data-op')).join(', ')}`);
        const why = first.querySelector('.dm-find-why'); const read = first.textContent.toLowerCase();
        assert.ok(word.split(' ').every((w) => read.includes(w) || String(first.closest('[data-op-group]').textContent).toLowerCase().includes(w)), word + ': seen why, ' + first.textContent);
        if (word === 'vlookup') assert.ok(why && why.textContent.includes('vlookup'), 'said');
      }
      write(''); assert.deepEqual(Array.from(dlg.querySelectorAll('[data-op]')).map((x) => x.getAttribute('data-op')), was, 'the order as it was'); assert.equal(dlg.querySelector('.dm-find-why'), null); assert.equal(groups()[0], 'common');
      /** @type {any} */ (dlg).close();
    } finally { for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close(); await Promise.race([done, new Promise((r) => setTimeout(r, 500))]); await datasets.remove(ds.id); }
    return OPS().length + ' words';
  });

  test('find words: golv, altan and tjocklek find the tool in the menu of Rita and in the command palette, and say by what (P-2392)', async (assert) => {
    const menu = D.require('ui/menu'); const mt = D.require('ui/bearbeta/model-tools');
    const names = mt.GROUPS.filter(([g]) => g === 'build').flatMap(([, list]) => list);
    assert.ok(names.includes('slab') && names.includes('house'), names.join(', '));
    const items = names.map((/** @type {string} */ id) => ({ id, label: t('model.edit.tool.' + id), hint: t('model.edit.tool.' + id + '.tip'), words: find.of('tool', id), onSelect: () => {} }));
    const m = menu.open({ items, x: 10, y: 10, find: 'Sök' });
    try {
      const field = /** @type {HTMLInputElement} */ (m.el.querySelector('.dm-menu-find'));
      for (const [word, id] of TOOLS()) {
        field.value = word; field.dispatchEvent(new Event('input'));
        const all = Array.from(m.el.querySelectorAll('[data-menu-item]:not([hidden])')); const it = all.find((x) => x.getAttribute('data-menu-item') === id);
        assert.ok(it, `${word}: ${all.map((x) => x.getAttribute('data-menu-item')).join(', ')}`); assert.ok(it.textContent.toLowerCase().includes(word), word + ': seen why, ' + it.textContent);
      }
      field.value = ''; field.dispatchEvent(new Event('input')); assert.equal(m.el.querySelector('.dm-find-why'), null);
    } finally { m.close(false); }
    const palette = D.require('ui/command-palette'); const tools = D.require('ui/bearbeta/model-view').paletteTools('').map((c) => Object.assign(c, { run: () => {} }));
    const drawn = sv() ? [['rita vägg', 'wall'], ['rita golv', 'slab'], ['rita fönster', 'window'], ['sätta in dörr', 'door']] : [['draw wall', 'wall'], ['draw floor', 'slab'], ['draw window', 'window'], ['put in door', 'door']]; // G765
    for (const [word, id] of TOOLS().concat(drawn)) { const best = tools.map((c) => ({ c, s: palette.score(c, word) })).sort((a, b) => b.s - a.s)[0]; assert.equal(best.c.id, 'model-tool:' + id, word); }
    return TOOLS().length + ' words';
  });

  test('find words: land, regler, normer, lagar and a country\'s name find the setting of the country, and Regler och standarder is a command of its own (P-2412)', async (assert) => {
    const person = D.require('tests/person'); const p = await person.start();
    try {
      const all = await p.shell.palette.collect(); const score = D.require('ui/command-palette').score; const settings = all.filter((/** @type {any} */ c) => c.id.startsWith('setting:'));
      const country = settings.find((/** @type {any} */ c) => c.id === 'setting:country'); const rules = settings.find((/** @type {any} */ c) => c.id === 'setting:rulesets'); assert.ok(country && rules, 'both');
      assert.equal(rules.label, t('rulesets.title'));
      const both = sv() ? ['regler', 'normer', 'standarder', 'lagar', 'föreskrifter'] : ['rules', 'norms', 'standards', 'laws', 'regulations'];
      for (const w of both) assert.ok(score(country, w) >= 3 && score(rules, w) >= 3, w);
      for (const w of (sv() ? ['land', 'byta land', 'nationellt paket'] : ['country', 'change country', 'national package']).concat(['SE', 'NO', 'FI'].map((c) => t('country.' + c)))) {
        const best = all.map((/** @type {any} */ c) => ({ c, s: score(c, w) })).sort((/** @type {any} */ a, /** @type {any} */ b) => b.s - a.s)[0]; assert.equal(best.c.id, 'setting:country', w);
      }
      rules.run(); await until(() => { const c = p.root.querySelector('.dm-center [data-settings="rulesets"]'); return c && document.activeElement === c; }, 'the card Regler och standarder in view');
      country.run(); const card = await until(() => { const c = p.root.querySelector('.dm-center [data-settings="country"]'); return c && document.activeElement === c && c; }, 'the card of the country in view');
      assert.ok(card.querySelector('h3').textContent.toLowerCase().includes(sv() ? 'land' : 'country'), 'which says so in its heading');
      // At the top of what is seen, at whatever width the app was opened in (the gate runs this in 1400 and in 768), and still there once the page has settled.
      await new Promise((r) => setTimeout(r, 1500));
      const now = /** @type {HTMLElement} */ (p.root.querySelector('.dm-center [data-settings="country"]')); let box = /** @type {HTMLElement} */ (now.parentElement); while (box.parentElement && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      const off = now.getBoundingClientRect().top - box.getBoundingClientRect().top; const end = box.scrollTop + box.clientHeight >= box.scrollHeight - 2;
      // What takes the focus keeps the height of a control over it (scroll-padding in shell.css), 44 px in 768 and with fingers.
      const pad = parseFloat(getComputedStyle(box).scrollPaddingTop) || 0;
      assert.ok(off > -2 && (off < Math.max(40, pad + 8) || (end && off < box.clientHeight)), `the card at the top of the page: ${Math.round(off)} px down in ${innerWidth}`); assert.equal(document.activeElement, now, 'with the focus');
    } finally { await p.leave(); }
    return 'ok';
  }, 60000);

  test('find words: a column counted per group reads as Summa Kronor and keeps the name that steps know, and the dialog of two lists speaks plainly (P-2392)', async (assert) => {
    const derive = D.require('data/derive'); const recipes = D.require('data/recipes'); const names = D.require('data/column-names'); const made = [];
    try {
      const ds = await datasets.create({ name: 'Utgifter', columns: [{ name: 'kategori', type: 'text' }, { name: 'Kronor', type: 'integer' }], rows: [['Mat', 100], ['Hyra', 900], ['Mat', 50]] }); made.push(ds.id);
      const sum = await derive.aggregate(ds.id, { groupBy: ['kategori'], aggregations: [{ column: 'Kronor', fn: 'sum' }, { fn: 'count' }, { column: 'Kronor', fn: 'max', as: 'dyrast' }], name: 'Per grupp' }); made.push(sum.id);
      const cols = await datasets.columns(sum.id); assert.deepEqual(cols.map((c) => c.name), ['kategori', 'sum_Kronor', 'count_rader', 'dyrast'], 'the names as they were');
      assert.deepEqual(cols.map((c) => names.labelOf(c, sum)), ['kategori', t('agg.sum') + ' Kronor', t('agg.count'), 'dyrast']); assert.ok(names.aboutOf(cols[1], sum).includes('sum_Kronor'), 'and the header tells it');
      const ran = await recipes.replay(sum.id, [{ op: 'rename_column', params: { column: 'sum_Kronor', name: 'kr' } }]); assert.ok(ran.every((r) => r.ok), 'a step saved before finds it');
      const other = await datasets.create({ name: 'Budget', columns: [{ name: 'kategori', type: 'text' }, { name: 'tak', type: 'integer' }], rows: [['Mat', 200]] }); made.push(other.id);
      const done = D.require('ui/dialogs').joinDialog({ datasetId: ds.id, kind: 'table', columns: await datasets.columns(ds.id) });
      const type = /** @type {HTMLElement} */ (await until(() => Array.from(document.querySelectorAll('dialog[open] dm-select')).find((x) => x.textContent.includes(t('join.type.left'))), 'the dialog'));
      assert.ok(type.textContent.includes(t('join.type.inner'))); assert.ok(document.querySelector('dialog[open]').textContent.includes(t('join.left.key')));
      assert.ok((type.outerHTML + type.parentElement.outerHTML).includes(t('join.type.tip')), 'the words of databases in the tip');
      /** @type {any} */ (type.closest('dialog')).close(); await Promise.race([done, new Promise((r) => setTimeout(r, 500))]);
    } finally { for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close(); for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  });

  test('find words: what is found by its name stands before what only its explanation holds, and the middle of a word in an explanation counts only when nothing has the name (P-2992)', async (assert) => {
    const rank = (/** @type {string} */ q, /** @type {any} */ x) => find.rank(q, x);
    const split = { name: 'Teilen', more: 'Trennt eine Wand' }; const wall = { name: 'Wand', more: 'Bauteile mit zwei Klicks' }; const parts = { name: 'Schichten', more: 'Zerlegt die Wand in Teile' };
    const got = [wall, parts, split].map((x) => rank('teile', x)); assert.ok(got[2].score > got[1].score && got[1].score > got[0].score && got[0].score > 0, JSON.stringify(got));
    assert.deepEqual(find.sift(got).map((s) => s > 0), [false, true, true], 'the middle of Bauteile left out'); assert.ok(find.sift([got[0]])[0] > 0, 'but found when nothing has the name');
    // Two words: both in the name beats the name's beginning and an explanation.
    assert.ok(rank('vägg mot', { name: 'Skjut vägg mot vägg', more: '' }).score > rank('vägg mot', { name: 'Vägg', more: 'Klicka mot modellen' }).score);
    // The German menus of Rita: the tools whose names hold the word come first, and not nearly all of them.
    const menu = D.require('ui/menu'); const mt = D.require('ui/bearbeta/model-tools'); const was = i18n.language(); await D.ensure(['i18n-de']).catch(() => {});
    try {
      if (i18n.setLanguage('de', { persist: false }) && i18n.language() === 'de') {
        for (const [group, sections] of mt.GROUPS.map((/** @type {any} */ g) => [g[0], g[1]])) {
          const items = sections.map((/** @type {string} */ id) => ({ id, label: t('model.edit.tool.' + id), hint: t('model.edit.tool.' + id + '.tip'), words: find.of('tool', id), onSelect: () => {} })); if (items.length < 12) continue;
          const m = menu.open({ items: [{ separator: true, id: 'one', label: 'Eins' }].concat(items.slice(0, 6), [{ separator: true, id: 'two', label: 'Zwei' }], items.slice(6)), x: 10, y: 10, find: 'Suche' });
          try {
            const field = /** @type {HTMLInputElement} */ (m.el.querySelector('.dm-menu-find')); field.focus(); const all = () => Array.from(m.el.querySelectorAll('[data-menu-item]')).map((x) => x.getAttribute('data-menu-item')); const before = all();
            field.value = 'teile'; field.dispatchEvent(new Event('input')); assert.equal(document.activeElement, field, 'the field keeps the focus');
            const shown = Array.from(m.el.querySelectorAll('[data-menu-item]:not([hidden]) .dm-menu-label')).map((x) => String(x.textContent).toLowerCase()); const named = items.filter((/** @type {any} */ x) => x.label.toLowerCase().includes('teile')).length;
            if (named) assert.ok(shown[0].includes('teile') && shown.length <= named + 3, group + ': ' + shown.join(', '));
            field.value = ''; field.dispatchEvent(new Event('input')); assert.deepEqual(all(), before, 'the order as it was');
          } finally { m.close(false); }
        }
      }
    } finally { i18n.setLanguage(was, { persist: false }); }
    return 'ok';
  });
})();
