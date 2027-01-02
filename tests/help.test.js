// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for help inside the app: the embedded handbook, search, links between documents, the ? button of dialogs and F1. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('tests/harness').restores('dataspatium.textsize', 'palette:recent');
  const i18n = D.require('ui/i18n');
  const t = i18n.t;

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label);
      await wait(50);
    }
  }

  test('help: the handbook loads with sections and slugs, searches, and finds a Swedish section in English', async (assert) => {
    const help = D.require('ui/help');
    assert.equal(help.slug('Granskning före delning'), 'granskning-före-delning');
    assert.equal(help.slug('R, SQL & regex: tips!'), 'r-sql-regex-tips');
    assert.deepEqual(help.parseRef('dela#enheter'), { doc: 'dela', section: 'enheter' });
    const c = help.compile('# Rubrik\n\nText med `kod` och [länk](soka.md#listor).\n\n```r\nx <- 1\n```\n\n![Bild](images/x.png)\n\n| a | b |\n|---|--:|\n| 1 | 2 |\n\n## Del två\n\nMer text.\n');
    assert.deepEqual(c.blocks.map((b) => b.type), ['heading', 'paragraph', 'code', 'image', 'table', 'heading', 'paragraph'], c.blocks.map((b) => b.type).join(','));
    assert.equal(c.title, 'Rubrik');
    assert.equal(c.blocks[2].text, 'x <- 1');
    assert.deepEqual(c.sections.map((s) => s.slug), ['rubrik', 'del-två']);
    assert.ok(c.sections[0].text.includes('kod') && c.sections[0].text.includes('x <- 1'), 'section text for search');
    const sv = await help.load('sv');
    assert.equal(sv.docs.length, help.DOCS.length);
    for (const d of sv.docs) { assert.ok(d.title && d.title !== d.id, 'title of ' + d.id); assert.ok(d.sections.length > 1, 'sections of ' + d.id); }
    assert.ok(sv.byId.get('dela').sections.some((s) => s.slug === 'enheter'), 'dela has Enheter');
    const table = help.compile('# T\n\n| A | B |\n| --- | --- |\n| [`set_group`](#setgroup) | Samlar **rum** |\n').sections[0].text;
    assert.ok(table.includes('set_group Samlar rum') && !/[`\]*]/.test(table), 'a table is searched and quoted as it reads: ' + table);
    const hits = help.search(sv, 'QR');
    assert.ok(hits.length > 0, 'QR is found');
    assert.ok(hits.every((x) => (x.section.title + ' ' + x.section.text).toLowerCase().includes('qr')), 'every hit contains the word');
    assert.equal(help.search(sv, 'xyzzyqwv').length, 0);
    const en = await help.load('en');
    assert.equal(en.docs.length, help.DOCS.length);
    const enSection = await help.resolveSection(en, 'dela', 'enheter');
    assert.ok(enSection, 'Swedish slug resolves in English');
    assert.ok(en.byId.get('dela').sections.some((s) => s.slug === enSection), 'to an English heading: ' + enSection);
    assert.equal(await help.resolveSection(sv, 'dela', 'finns-inte'), null);
    return 'ok';
  }, 20000);

  test('help: a document or section missing in a translation is shown in English, then Swedish', async (assert) => {
    const help = D.require('ui/help');
    // A document: the first of the language, English and Swedish that tools/wrap_local.py embedded it in.
    const saved = { de: D.assets.info('docs/de/dela.md'), en: D.assets.info('docs/en/dela.md') };
    try {
      D.assets.addEntries({ 'docs/de/dela.md': undefined });
      assert.equal(help.docLanguage('de', 'dela'), 'en', 'missing in German: English');
      D.assets.addEntries({ 'docs/en/dela.md': undefined });
      assert.equal(help.docLanguage('de', 'dela'), 'sv', 'missing in German and English: Swedish');
      assert.equal(help.docLanguage('en', 'dela'), 'sv');
    } finally {
      D.assets.addEntries({ 'docs/de/dela.md': saved.de, 'docs/en/dela.md': saved.en });
    }
    assert.equal(help.docLanguage('en', 'dela'), 'en', 'restored');
    // A section: a translation with fewer headings than the Swedish one lacks sections added later, so a Swedish
    // slug is looked up in the English document instead of by position.
    const [sv, en] = [await help.load('sv'), await help.load('en')];
    const enDela = en.byId.get('dela');
    assert.equal(enDela.sections.length, sv.byId.get('dela').sections.length, 'the shipped translation shares the structure');
    const own = await help.locate(en, 'dela', 'enheter');
    assert.ok(own.doc === enDela && own.slug && own.slug !== 'enheter', 'found in English by position: ' + own.slug);
    const short = Object.assign({}, enDela, { lang: 'de', sections: enDela.sections.slice(0, -1) });
    const lagging = { lang: 'de', docs: en.docs.map((d) => (d.id === 'dela' ? short : d)), byId: new Map(en.byId) };
    lagging.byId.set('dela', short);
    assert.equal(await help.resolveSection(lagging, 'dela', 'enheter'), null, 'no position to trust in a lagging translation');
    const found = await help.locate(lagging, 'dela', 'enheter');
    assert.ok(found.doc === enDela && found.doc.lang === 'en', 'shown in English');
    assert.ok(enDela.sections.some((s) => s.slug === found.slug), 'at the English heading: ' + found.slug);
    const none = await help.locate(lagging, 'dela', 'finns-inte');
    assert.ok(none.doc === short && none.slug === null, 'a section nowhere: the document in its own language');
    return 'ok';
  }, 30000);

  test('help: the panel opens at a section, searches, follows links, and is reachable from dialogs, the palette and F1', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    const help = D.require('ui/help');
    const overlays = D.require('ui/overlays');
    const { h } = D.require('ui/base');
    const closeAll = () => { for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); };
    try {
      shell.activate('bearbeta');
      const panel = await help.open({ doc: 'dela', section: 'enheter' });
      const dlg = /** @type {HTMLDialogElement} */ (panel.el.closest('dialog'));
      assert.ok(dlg && dlg.open, 'dialog open');
      assert.equal(panel.state.doc, 'dela'); assert.equal(panel.state.section, 'enheter');
      assert.equal(panel.el.querySelectorAll('.dm-help-nav .dm-list-item').length - panel.el.querySelectorAll('.dm-help-nav [data-key*="#"] .dm-list-item').length, help.DOCS.length, 'contents list');
      assert.ok(panel.el.querySelector('.dm-help-nav [data-key="dela#enheter"] .dm-list-item[aria-current="true"]'), 'the chapter shown is marked under its document');
      assert.ok(!panel.el.querySelector('.dm-help-nav [data-key^="soka#"]'), 'the other documents are folded');
      assert.ok(panel.el.querySelector('.dm-help-content [data-section="enheter"]'), 'heading in content');
      assert.ok(panel.el.querySelector('.dm-help-nav .dm-list-item[aria-current="true"]'), 'current document marked');
      // On a phone the contents lie behind a row that says where one is (J1).
      const row = panel.el.querySelector('[data-help-where]'); const place = panel.el.querySelector('.dm-help-body'); const narrow = matchMedia('(max-width: 759px)').matches; const seen = (/** @type {string} */ sel) => panel.el.querySelector(sel).getClientRects().length > 0;
      assert.ok(/ › Enheter$/.test(row.textContent) && row.getAttribute('aria-label').startsWith(t('help.contents') + ': '), 'says where: ' + row.textContent); assert.deepEqual([seen('[data-help-where]'), seen('.dm-help-nav'), seen('.dm-help-content')], narrow ? [true, false, true] : [false, true, true], 'the row on a phone alone');
      row.click(); assert.ok(place.hasAttribute('data-contents') && row.getAttribute('aria-expanded') === 'true', 'unfolded'); if (narrow) assert.ok(seen('.dm-help-nav') && !seen('.dm-help-content') && panel.el.querySelector('.dm-help-nav').contains(document.activeElement), 'the contents in place of the text');
      /** @type {HTMLElement} */ (panel.el.querySelector('.dm-help-nav [data-key="soka"] .dm-list-item')).click(); await waitFor(() => panel.state.doc === 'soka' && !place.hasAttribute('data-contents'), 3000, 'chosen, and the text again'); assert.equal(row.getAttribute('aria-expanded'), 'false'); await panel.show('dela', 'enheter');
      // Search lists hits; a hit opens its section.
      panel.search('QR');
      const hit = /** @type {HTMLElement} */ (panel.el.querySelector('.dm-help-hit'));
      assert.ok(hit, 'hits listed');
      const count = panel.el.querySelectorAll('.dm-help-hit').length;
      assert.ok(panel.el.textContent.includes(t('help.hits', { n: panel.state.hits.length })), 'hit count shown');
      hit.click();
      await waitFor(() => panel.state.doc && panel.state.section, 2000, 'hit opened');
      // Back to the hits from the one opened; an emptied search goes to the document that was read.
      const read = panel.state.doc;
      /** @type {HTMLElement} */ (panel.el.querySelector('[data-help-back] button')).click();
      await waitFor(() => panel.el.querySelectorAll('.dm-help-hit').length === count, 2000, 'the hits again');
      panel.search('');
      await waitFor(() => panel.state.doc === read, 2000, 'the document read before the search');
      assert.ok(!panel.el.querySelector('[data-help-back]'), 'no way back without a search');
      // A link to another document opens it in the panel; external links open in a new tab.
      await panel.show('lagen');
      const link = /** @type {HTMLElement} */ (panel.el.querySelector('.dm-help-content a[data-doc]'));
      assert.ok(link, 'lagen links to other documents');
      const targetDoc = link.getAttribute('data-doc');
      link.click();
      await waitFor(() => panel.state.doc === targetDoc, 2000, 'link followed');
      await panel.show('licenser');
      const ext = Array.from(panel.el.querySelectorAll('.dm-help-content a')).find((a) => /^https?:/.test(a.getAttribute('href') || ''));
      assert.ok(ext && ext.getAttribute('target') === '_blank' && ext.getAttribute('rel') === 'noopener', 'external link in a new tab');
      // A second open navigates the same panel.
      const again = await help.open({ doc: 'soka' });
      assert.ok(again === panel && panel.state.doc === 'soka', 'same panel');
      panel.close();
      await waitFor(() => !help.current(), 2000, 'panel closed');
      // A dialog with help: 'doc#section' has a ? button that opens the section.
      const dlgDone = overlays.dialog.open({ title: 'Test', body: h('p', { text: 'x' }), help: 'dela#enheter' });
      const btn = await waitFor(() => Array.from(document.querySelectorAll('dialog[open] .dm-dialog-head dm-button')).find((b) => b.getAttribute('label') === t('help.open')), 2000, '? button');
      /** @type {HTMLElement} */ (btn.querySelector('button')).click();
      const p2 = await waitFor(() => help.current(), 3000, 'help from the dialog');
      await waitFor(() => p2.state.doc === 'dela' && p2.state.section === 'enheter', 3000, 'right section');
      p2.close();
      await waitFor(() => !help.current(), 2000, 'closed again');
      closeAll(); await dlgDone;
      // F1 opens the chapter of the active mode.
      shell.store.set({ selectedId: null }); shell.onKey(new KeyboardEvent('keydown', { key: 'F1', cancelable: true }));
      const p3 = await waitFor(() => help.current(), 3000, 'F1');
      await waitFor(() => p3.state.doc === 'bearbeta', 3000, 'Bearbeta chapter');
      p3.close();
      await waitFor(() => !help.current(), 2000, 'closed after F1');
      // Modes without a document of their own open the chapter of lagen.md that carries their name.
      shell.activate('exportera');
      const p4 = await shell.showHelp();
      assert.equal(p4.state.doc, 'lagen'); assert.ok(p4.state.section, 'chapter found: ' + p4.state.section);
      p4.close();
      await waitFor(() => !help.current(), 2000, 'closed after Exportera');
      // In Bearbeta a building opens Se en modell and a plan Planer, in Rita Modellera and Planer; else the mode decides (G767).
      const at = async (/** @type {string} */ mode, /** @type {string} */ kind) => { const x = await shell.showHelp.call({ store: { get: () => ({ mode, selectedId: 'x', datasets: [{ id: 'x', kind }] }) }, toast() {} }); return x.state.doc; };
      assert.deepEqual([await at('rita', 'model'), await at('bearbeta', 'model'), await at('rita', 'plan'), await at('bearbeta', 'table'), await at('visualisera', 'model')], ['modellera', 'cad-bim', 'planer', 'bearbeta', 'visualisera']);
      help.current().close(); await waitFor(() => !help.current(), 2000, 'closed after the kinds');
      // The palette lists the handbook's documents, and Lämna förslag.
      const cmds = await help.commands();
      assert.equal(cmds.length, help.DOCS.length + 1, 'and Lämna förslag');
      assert.ok(cmds.every((c) => c.id.startsWith('help:') && c.label && typeof c.run === 'function'), 'palette commands');
      return 'ok';
    } finally {
      closeAll();
      shell.activate('hantera');
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }, 40000);

  test('help: a search shows the five best hits, each by a whole sentence, and all of them on request', async (assert) => {
    const help = D.require('ui/help');
    const made = help.compile('# Bok\n\nInledning.\n\n## Ett\n\nFörst en mening, t.ex. om annat. Här sparas ingenting. Sist en till!\n\n## Två\n\n- En punkt utan slut\n- Tryck på Spara här\n\n## Tre\n\n' + 'ord '.repeat(80) + 'spara ' + 'ord '.repeat(80) + '\n');
    const quotes = Object.fromEntries(help.search({ docs: [{ id: 'b', title: 'Bok', sections: made.sections }] }, 'spara').map((x) => [x.section.title, x.snippet]));
    assert.equal(quotes['Ett'], 'Här sparas ingenting.', 'the sentence alone'); assert.equal(quotes['Två'], 'Tryck på Spara här', 'the item of the list alone');
    assert.ok(/^… ord .*spara$|^… ord .*spara …$/.test(quotes['Tre']) && quotes['Tre'].length <= 210, 'one too long is cut between words, with the word in it: ' + quotes['Tre']);
    const both = help.compile('# Bok\n\nDet antagna. Man kan ta bort en rad.\n').sections;
    assert.equal(help.search({ docs: [{ id: 'b', title: 'Bok', sections: both }] }, 'ta bort')[0].snippet, 'Man kan ta bort en rad.', 'the sentence that has both words, not the first letters inside another');
    const panel = await help.open({ doc: 'soka' });
    const shown = () => panel.el.querySelectorAll('.dm-help-hit').length; const more = () => /** @type {any} */ (panel.el.querySelector('[data-help-all] button'));
    try {
      panel.search('IFC'); const total = panel.state.hits.length; assert.ok(total > 5, 'many hits: ' + total); assert.equal(shown(), 5);
      assert.ok(more().textContent.includes(t('help.hits.all', { n: total })), 'how many there are: ' + more().textContent);
      const fifth = panel.el.querySelectorAll('.dm-help-hit')[4]; more().click();
      assert.equal(shown(), total); assert.ok(!more(), 'no button left'); assert.ok(panel.el.querySelectorAll('.dm-help-hit')[4] === fifth, 'those already read stay where they are');
      assert.ok(document.activeElement === panel.el.querySelectorAll('.dm-help-hit')[5], 'the focus on the first of the others');
      // From one of the others the way back leads to all of them; another search begins with the best again.
      /** @type {HTMLElement} */ (panel.el.querySelectorAll('.dm-help-hit')[6]).click(); await waitFor(() => panel.el.querySelector('[data-help-back] button'), 5000, 'the hit opened');
      /** @type {HTMLElement} */ (panel.el.querySelector('[data-help-back] button')).click(); await waitFor(() => shown() === total, 5000, 'all hits again');
      panel.search('ifc'); assert.equal(shown(), 5);
      const few = help.search(await help.load(), 'IfcSpace').length; if (few && few <= 5) { panel.search('IfcSpace'); assert.ok(!more(), 'five or fewer are all shown at once'); }
    } finally { panel.close(); await waitFor(() => !help.current(), 5000, 'closed'); }
    return 'ok';
  }, 30000);

  test('help: a search shows the headings that have the words before the texts, and what can be done at once above them (F692 a)', async (assert) => {
    const help = D.require('ui/help');
    const section = (title, text) => ({ slug: help.slug(title), title, level: 2, text });
    const made = { docs: [{ id: 'a', title: 'A', sections: [section('Berättelsen om en karta', 'Här står ta bort en rad mitt i texten.'), section('Datamängder', 'Man kan ta bort mycket, en rad i taget.'), section('Rader', 'Den som vill ta bort en rad gör så.'), section('Så kan du ta bort en rad', 'Tryck på raden.')] }] };
    assert.deepEqual(help.search(made, 'ta bort en rad').map((x) => x.section.title), ['Så kan du ta bort en rad', 'Rader', 'Berättelsen om en karta', 'Datamängder'], 'the heading as written, more of the words in the heading, less of them, the words in the text only');
    // A word that only begins another, in a heading, does not go before the word itself in a text.
    const tasks = { docs: [{ id: 'a', title: 'A', sections: [section('link_tasks', 'Anger ordningen, eller tar bort den.'), section('Grafer', 'Du kan ta bort noder.'), section('Ta bort noder', 'Tryck på noden.')] }] };
    assert.deepEqual(help.search(tasks, 'ta bort').map((x) => x.section.title), ['Ta bort noder', 'Grafer', 'link_tasks']);
    const sv = await help.load('sv');
    const hits = help.search(sv, 'versioner'); const flags = hits.map((x) => x.inTitle);
    assert.ok(hits.length && flags.lastIndexOf(true) < (flags.indexOf(false) < 0 ? flags.length : flags.indexOf(false)), 'no text before a heading: ' + flags.join(' '));
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    const theme = D.require('ui/theme'); const was = theme.textSize();
    try {
      const panel = await help.open({ doc: 'soka' });
      panel.search(t('shell.textsize'));
      const button = await waitFor(() => panel.el.querySelector('[data-help-action="text:large"] button'), 10000, 'the command above the hits');
      assert.ok(button.closest('[data-help-actions]').compareDocumentPosition(panel.el.querySelector('.dm-help-hits')) & Node.DOCUMENT_POSITION_FOLLOWING, 'before the hits');
      /** @type {HTMLElement} */ (button).click();
      await waitFor(() => !help.current() && theme.textSize() === 'large', 5000, 'the handbook closed and the command run');
    } finally {
      theme.setTextSize(was);
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      shell.activate('hantera'); history.replaceState(null, '', location.pathname + location.search); root.remove();
    }
    return 'ok';
  }, 40000);

  test('help: the foot is the course, feedback and the version, which has the update and the documentation; the cross closes (J3)', async (assert) => {
    const help = D.require('ui/help'); const updates = D.require('platform/updates'); const check = updates.check;
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    try {
      let asked = 0; updates.check = async () => { asked++; return { newer: false, current: D.version, latest: D.version, url: '' }; };
      const panel = await help.open({ doc: 'anvandarguide' }); const at = (/** @type {string} */ sel) => /** @type {any} */ (panel.el.querySelector(sel));
      assert.deepEqual(Array.from(panel.el.querySelectorAll('.dm-help-foot button'), (b) => b.textContent.trim()), [t('course.title'), t('feedback.title'), t('app.version', { version: D.version })]);
      const dialog = panel.el.closest('dialog'); assert.equal(dialog.querySelectorAll('.dm-dialog-actions button').length, 0, 'no row of buttons under the foot');
      for (const keys of ['Alt+1', 'Alt+0', 'Ctrl+K', 'F1']) assert.ok(at('.dm-help-content').textContent.includes(keys), keys + ' in the chapter');
      at('[data-help-version] button').click(); const items = await waitFor(() => { const list = Array.from(document.querySelectorAll('[role="menuitem"]')); return list.length ? list : null; }, 5000, 'the menu of the version');
      assert.equal(items.length, 2); assert.ok(items[0].textContent.includes(t('update.check')) && items[1].textContent.includes(t('shell.help.docs.link')), items.map((x) => x.textContent).join(' | ')); assert.equal(asked, 0, 'nothing is asked before the press');
      /** @type {HTMLElement} */ (items[0]).click(); await waitFor(() => at('[data-help-update]').textContent === t('update.latest', { version: D.version }), 5000, 'the answer in the foot'); assert.equal(asked, 1);
      at('[data-help-course] button').click(); await waitFor(() => !help.current() && shell.course.isOpen(), 5000, 'the course in place of the handbook'); shell.course.close();
      // From Ctrl+K as before: the update is asked for and answered in the handbook.
      const commands = await shell.palette.collect(); for (const id of ['help', 'course', 'update']) assert.ok(commands.some((/** @type {any} */ c) => c.id === id), id);
      await shell.palette.run(commands.find((/** @type {any} */ c) => c.id === 'update')); await waitFor(() => asked === 2 && help.current() && help.current().el.querySelector('[data-help-update]').textContent, 10000, 'asked from the palette');
      /** @type {HTMLElement} */ (help.current().el.closest('dialog').querySelector('.dm-dialog-close button')).click(); await waitFor(() => !help.current(), 5000, 'the cross closes');
    } finally {
      updates.check = check; if (shell.course.isOpen()) shell.course.close();
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      shell.activate('hantera'); history.replaceState(null, '', location.pathname + location.search); root.remove();
    }
    return 'ok';
  }, 40000);
})();
