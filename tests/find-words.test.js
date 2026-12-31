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
      const open = () => Array.from(dlg.querySelectorAll('dm-collapsible[data-op-group]')).filter((/** @type {any} */ x) => x.open).map((x) => x.getAttribute('data-op-group'));
      assert.deepEqual(open(), [], 'every group is a folded row at first'); assert.ok(Array.from(dlg.querySelectorAll('.dm-op-tile')).every((x) => !x.querySelector('.dm-help')), 'no explanation in sight'); assert.equal(dlg.querySelector('[data-op="trim"]').getAttribute('data-tip'), t('op.trim.help'), 'it is the tip');
      /** @type {HTMLElement} */ (dlg.querySelector('[data-op-group="rows"] summary')).click(); assert.deepEqual(open(), ['rows']);
      const field = /** @type {any} */ (dlg.querySelector('[data-op-find]')); const write = (/** @type {string} */ v) => { field.value = v; field.dispatchEvent(new Event('input')); };
      const shown = () => /** @type {HTMLElement[]} */ (Array.from(dlg.querySelectorAll('.dm-op-tile'))).filter((x) => x.checkVisibility());
      for (const [word, id] of OPS()) {
        write(word); const first = shown()[0]; assert.equal(first && first.getAttribute('data-op'), id, `${word}: ${shown().map((x) => x.getAttribute('data-op')).join(', ')}`);
        const why = first.querySelector('.dm-find-why'); const read = first.textContent.toLowerCase();
        assert.deepEqual(open(), groups(), word + ': the groups with something found are open, the others gone'); assert.ok(word.split(' ').every((w) => read.includes(w) || String(first.closest('[data-op-group]').textContent).toLowerCase().includes(w)), word + ': seen why, ' + first.textContent);
        if (word === 'vlookup') assert.ok(why && why.textContent.includes('vlookup'), 'said');
      }
      write(''); assert.deepEqual(Array.from(dlg.querySelectorAll('[data-op]')).map((x) => x.getAttribute('data-op')), was, 'the order as it was'); assert.equal(dlg.querySelector('.dm-find-why'), null); assert.deepEqual(open(), ['rows'], 'the groups stand as before the search'); assert.equal(groups()[0], 'common');
      /** @type {any} */ (dlg).close();
    } finally { for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close(); await Promise.race([done, new Promise((r) => setTimeout(r, 500))]); await datasets.remove(ds.id); }
    return OPS().length + ' words';
  });

  test('find words: with a column chosen the groups that suit it come first among Åtgärder (P-3210)', async (assert) => {
    const ds = await datasets.create({ name: 'Kolumnerna', columns: [{ name: 'ort', type: 'text' }, { name: 'antal', type: 'integer' }, { name: 'dag', type: 'date' }], rows: [['Ale', 1, '2026-01-01'], ['Mora', 2, '2026-02-01']] }); const columns = await datasets.columns(ds.id); const said = [];
    try {
      for (const [name, want] of [[null, ['column', 'values']], ['ort', ['values', 'regex', 'structure', 'column']], ['antal', ['calc', 'values', 'column']], ['dag', ['timeseries', 'calc', 'column']]]) {
        const done = D.require('ui/dialogs').palette({ datasetId: ds.id, kind: 'table', columns, column: columns.find((/** @type {any} */ c) => c.name === name) || null });
        const dlg = /** @type {any} */ (await until(() => { const x = document.querySelector('dialog[open] [data-op-find]'); return x && x.closest('dialog'); }, 'the actions')); const got = Array.from(dlg.querySelectorAll('dm-collapsible[data-op-group]')).map((/** @type {any} */ x) => x.getAttribute('data-op-group'));
        if (name) assert.deepEqual(got.slice(0, want.length), want, name); else said.push(got.length); assert.equal(got.length, said[0], 'no group is gone'); dlg.querySelector('.dm-dialog-actions button').click(); await done;
      }
    } finally { for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close(); await datasets.remove(ds.id); }
    return said[0] + ' groups';
  });

  test('find words: the window of Åtgärder keeps its top edge when a group is opened and when a word is searched, and only grows downwards (P-3210)', async (assert) => {
    const ds = await datasets.create({ name: 'Stilla', columns: [{ name: 'ort', type: 'text' }], rows: [['Ale'], ['Mora']] }); const said = /** @type {string[]} */ ([]);
    try {
      const done = D.require('ui/dialogs').palette({ datasetId: ds.id, kind: 'table', columns: await datasets.columns(ds.id), column: null });
      const field = /** @type {any} */ (await until(() => document.querySelector('dialog[open] [data-op-find]'), 'the actions')); const dlg = field.closest('dialog');
      const box = () => dlg.getBoundingClientRect(); const top = box().top; const low = box().height;
      const still = (/** @type {string} */ when) => { const b = box(); said.push(when + ' ' + Math.round(b.top) + '+' + Math.round(b.height)); assert.ok(Math.abs(b.top - top) < 1, `${when}: the top went from ${top} to ${b.top}`); assert.ok(b.bottom <= window.innerHeight + 1, `${when}: the bottom ${b.bottom} of ${window.innerHeight}`); };
      still('folded');
      const folds = /** @type {any[]} */ (Array.from(dlg.querySelectorAll('[data-op-group] summary'))); assert.ok(folds.length > 3, folds.length + ' groups');
      for (const s of folds) { s.click(); await new Promise((r) => setTimeout(r, 30)); still(String(s.closest('[data-op-group]').getAttribute('data-op-group'))); }
      assert.ok(box().height >= low, 'it grows');
      for (const word of ['qqqq', '']) { field.value = word; field.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 200)); still('searched ' + word); }
      dlg.querySelector('.dm-dialog-actions button').click(); await done;
    } finally { for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close(); await datasets.remove(ds.id); }
    return said.join(', ');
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
      rules.run(); await until(() => { const c = document.querySelector('dialog[open] [data-settings="rulesets"]'); return c && document.activeElement === c; }, 'the card Regler och standarder in view');
      country.run(); const card = await until(() => { const c = document.querySelector('dialog[open] [data-settings="country"]'); return c && document.activeElement === c && c; }, 'the card of the country in view');
      assert.ok(card.querySelector('summary').textContent.toLowerCase().includes(sv() ? 'land' : 'country'), 'which says so in its heading');
      // At the top of what is seen, at whatever width the app was opened in (the gate runs this in 1400 and in 768), and still there once the page has settled.
      await new Promise((r) => setTimeout(r, 1500));
      const now = /** @type {HTMLElement} */ (document.querySelector('dialog[open] [data-settings="country"]')); let box = /** @type {HTMLElement} */ (now.parentElement); while (box.parentElement && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      const off = now.getBoundingClientRect().top - box.getBoundingClientRect().top; const end = box.scrollTop + box.clientHeight >= box.scrollHeight - 2;
      // What takes the focus keeps the height of a control over it (scroll-padding in shell.css), 44 px in 768 and with fingers.
      const pad = parseFloat(getComputedStyle(box).scrollPaddingTop) || 0;
      assert.ok(off > -2 && (off < Math.max(40, pad + 8) || (end && off < box.clientHeight)), `the card at the top of the page: ${Math.round(off)} px down in ${innerWidth}`); assert.equal(document.activeElement, now, 'with the focus');
    } finally { await p.shell.closeSettings(); await p.leave(); }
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

  test('find words: mäta finds Mät, and a short word finds no tool by the middle of Modellera, Model or Modell that all of them begin with (P-3151)', async (assert) => {
    const score = D.require('ui/command-palette').score; const mv = D.require('ui/bearbeta/model-view'); const was = i18n.language(); const said = [];
    try {
      for (const [lang, short, measure] of [['sv', ['el', 'de', 'ode'], ['mäta', 'mät', 'avstånd']], ['en', ['de', 'od', 'el'], ['measure', 'distance']], ['de', ['el', 'od', 'de'], ['messen', 'abstand']]]) {
        await D.ensure(['i18n-' + lang]).catch(() => {}); await i18n.loadLanguage(lang); assert.ok(i18n.setLanguage(lang, { persist: false }) && i18n.language() === lang, lang);
        const cmds = mv.paletteTools(''); const lead = t('model.edit.palette', { tool: '' }).trim(); const answers = (/** @type {string} */ q) => cmds.map((/** @type {any} */ c) => ({ c, s: score(c, q) })).sort((/** @type {any} */ a, /** @type {any} */ b) => b.s - a.s);
        for (const q of short) {
          const named = answers(q).filter((/** @type {any} */ x) => x.s >= 100);
          const wrong = named.filter((/** @type {any} */ x) => { const name = x.c.label.slice(lead.length).toLowerCase(); return !name.includes(q) && !x.c.words.some((/** @type {string} */ w) => w.toLowerCase().includes(q)); }).map((/** @type {any} */ x) => x.c.label);
          assert.equal(wrong.length, 0, `${lang} ${q}: ${wrong.length} of ${cmds.length}, ${wrong.slice(0, 3).join(', ')}`); said.push(`${lang} ${q} ${named.length}`);
        }
        for (const q of measure) assert.equal(answers(q)[0].c.id, 'model-tool:measure', `${lang} ${q}: ${answers(q)[0].c.label}`);
        // What they begin with still finds them all, whole or begun, and with the tool's own name after it.
        for (const q of [lead.replace(':', ''), lead.slice(0, 3)]) assert.ok(answers(q).every((/** @type {any} */ x) => x.s >= 100), lang + ' ' + q);
        assert.equal(answers(`${lead.replace(':', '')} ${t('model.edit.tool.wall')}`)[0].c.id, 'model-tool:wall', lang);
      }
    } finally { i18n.setLanguage(was, { persist: false }); }
    return said.join(', ');
  }, 60000);

  /** The words of the map of the functions (P-3147). */
  const EVERYDAY = ['räkna ihop', 'medelvärde', 'summa', 'dubbletter', 'slå ihop', 'ta bort rad', 'filtrera', 'sortera', 'ny kolumn', 'byt namn', 'excel', 'pdf', 'skriva ut', 'ritning', 'plan', 'snitt', 'fasad', 'mäta', 'avstånd', 'area', 'rumsarea', 'bta', 'mängder', 'kostnad', 'klimat', 'energi', 'krock', 'jämför', 'ändringar', 'regler', 'bygglov', 'ids', 'ärende', 'bcf', 'karta', 'adress', 'koordinater', 'sweref', 'höjd', 'terräng', 'vägg', 'dörr', 'fönster', 'tak', 'trappa', 'golv', 'altan', 'rum', 'möbler', 'rör', 'kanal', 'el', 'våning', 'dölj', 'ångra', 'historik', 'säkerhetskopia', 'papperskorg', 'dela', 'mejla', 'telefon', 'språk', 'mörkt', 'textstorlek', 'hjälp', 'kurs', 'ai', 'fråga ai', 'server', 'logga in', 'python', 'sql', 'import', 'diagram', 'dashboard', 'rapport', 'mall', 'flöde', 'schema', 'tidplan', 'kalkyl', 'underhåll', 'loggbok', 'brand', 'ljud', 'sol', 'ventilation', 'armering', 'punktmoln', 'foto', 'dwg', 'dxf', 'revit', 'landxml', 'geopackage', 'radon', 'export', 'spara'];
  test('find words: the answers of the palette to 98 everyday words with a model open are those it had, but for what stood in the middle of the group\'s name (P-3151)', async (assert) => {
    const p = await D.require('tests/person').start(); let id = '';
    try {
      const meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Huset'); id = meta.id; const store = p.shell.store;
      await until(() => store.get().datasets.some((/** @type {any} */ d) => d.id === id), 'the model listed'); store.set({ selectedId: id }); p.shell.activate('bearbeta');
      let all = /** @type {any[]} */ ([]); for (let i = 0; i < 300 && !all.some((c) => c.id.startsWith('model-head:')); i++) { await new Promise((r) => setTimeout(r, 200)); all = await p.shell.palette.collect(); }
      assert.ok(all.some((c) => c.id.startsWith('model-head:')) && all.some((c) => c.id === 'model-tool:measure'), 'the model\'s commands');
      const find1 = (/** @type {any[]} */ cmds, /** @type {string} */ q) => { const s = find.sift(cmds.map((c) => find.rank(q, { name: c.label, lead: c.lead, words: c.words, more: [c.hint || ''].concat(c.keywords || []).join(' ') }))); return cmds.map((c, i) => ({ c, s: s[i] })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || Number(!!a.c.off) - Number(!!b.c.off)); };
      const before = all.map((c) => Object.assign({}, c, { lead: '', words: c.id === 'model-tool:measure' ? (c.words || []).filter((/** @type {string} */ w) => w !== 'mäta') : c.words })); let changed = 0;
      for (const q of EVERYDAY) {
        const was = find1(before, q); const now = find1(all, q); const wasIds = was.map((x) => x.c.id); const nowIds = now.map((x) => x.c.id);
        const lost = was.filter((x) => !nowIds.includes(x.c.id)); const come = now.filter((x) => !wasIds.includes(x.c.id));
        if (!lost.length && !come.length && wasIds.join() === nowIds.join()) continue;
        changed++; console.log(`DATASPATIUM-LOG: answers | ${q}: ${was.length} -> ${now.length}; gone ${lost.length}; new ${come.map((x) => x.c.label).join(', ') || '-'}; first ${was.slice(0, 3).map((x) => x.c.label).join(', ')} -> ${now.slice(0, 8).map((x) => x.c.label).join(', ')}; kept in the order ${wasIds.filter((x) => nowIds.includes(x)).join() === nowIds.join()}`);
        // The answers before are copies without the group's name (`lead`), so it is read from the command itself.
        for (const x of lost) { const c = all.find((y) => y.id === x.c.id); const lead = String(c.lead || '').toLowerCase(); const rest = c.label.slice(lead.length).toLowerCase(); assert.ok(lead && q.split(' ').some((w) => lead.includes(w) && !rest.includes(w) && !(c.words || []).some((/** @type {string} */ y) => y.toLowerCase().includes(w))), `${q} no longer finds ${c.label}, which has it outside the group's name`); }
        for (const x of come) assert.ok(q === 'mäta' && x.c.id === 'model-tool:measure', `${q} finds ${x.c.label} anew`);
      }
      if (sv()) assert.equal(find1(all, 'mäta')[0].c.id, 'model-tool:measure', 'mäta finds Mät first');
      return `${EVERYDAY.length} words among ${all.length} commands, ${changed} answered otherwise`;
    } finally { await p.leave(); if (id) await datasets.remove(id).catch(() => {}); }
  }, 180000);
})();
