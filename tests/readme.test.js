// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The manual check "a new user follows only the README" as a test (queue AB): the Swedish README's section *Kom
 * igång* (embedded for this test by tools/wrap_local.py as presets/help/readme.js) is read, and what it tells the reader to press is
 * pressed in the running app, by the words the README uses: *Inhämta*, a file dropped on the area or *Exempeldata* and
 * *Importera*, the modes of step 4 in their order, and the backup under *Hantera > Arbetsyta*. A word the README names that the
 * app does not show fails the test, so the README and the app cannot drift apart. The first start's language and course are
 * tested in i18n-start.test.js and course.test.js. Nothing goes to the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(50); } }
  /** The words a passage sets in italics (*…*), in order. @param {string} s */
  const italics = (s) => Array.from(s.matchAll(/(?<!\*)\*([^*\n]+)\*(?!\*)/g)).map((m) => m[1].trim());
  /** The visible text of an element, without the icons' labels. @param {Element} el */
  const textOf = (el) => String(/** @type {HTMLElement} */ (el).innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  /** The button in `root` whose text is `label`. */
  const buttonIn = (root, label) => Array.from(root.querySelectorAll('dm-button')).find((b) => textOf(b) === label && !(/** @type {any} */ (b.querySelector('button')) || {}).disabled);
  const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();

  test('readme: a new user who follows only the README gets from the start to a dataset, the modes and a backup', async (assert) => {
    const text = await D.assets.loadText('README.md');
    const start = text.indexOf('## Kom igång');
    const end = text.indexOf('\n## ', start + 3);
    assert.ok(start >= 0 && end > start, 'the README has its section for getting started');
    const section = text.slice(start, end);
    const steps = {};
    for (const m of section.matchAll(/\n(\d)\. \*\*[^*]+\*\*([\s\S]*?)(?=\n\d\. \*\*|\n\n)/g)) steps[m[1]] = m[2];
    assert.deepEqual(Object.keys(steps), ['1', '2', '3', '4'], 'four steps');
    assert.ok(/Grundkurs/.test(steps['2']) && t('course.title').startsWith('Grundkurs'), 'step 2 names the course by its name in the app');

    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const before = new Set((await datasets.list()).map((d) => d.id));
    let shell = null; const tier = D.require('platform/tier'); const had = tier.choice();
    try {
      // A new user has made no choice of tier; the tests otherwise run in Experimentell.
      await tier.set(2);
      history.replaceState(null, '', location.pathname + location.search);
      shell = await D.require('app').start(root);
      const modeLabels = () => Array.from(root.querySelectorAll('.dm-mode-btn[data-mode]')).map((b) => textOf(b));
      await waitFor(() => modeLabels().length === D.require('ui/shell').shownModes().length, 8000, 'the modes');

      // Step 3: Inhämta, then Exempeldata and Importera.
      const three = italics(steps['3']);
      assert.equal(three[0], modeLabels()[0], 'step 3 starts in the first mode');
      shell.activate('inhamta');
      const examples = three.find((w) => w === t('examples.title'));
      assert.ok(examples, 'step 3 names Exempeldata as the app does: ' + three.join(', '));
      const sourceRow = await waitFor(() => Array.from(root.querySelectorAll('.dm-left [data-source]')).find((el) => textOf(el).startsWith(examples)), 8000, 'the row Exempeldata');
      /** @type {HTMLElement} */ (sourceRow).click();
      const importWord = three.find((w) => w === t('common.import'));
      assert.ok(importWord, 'step 3 names Importera');
      const importButton = await waitFor(() => { const card = root.querySelector('.dm-center [data-example]'); return card ? buttonIn(card, importWord) : null; }, 8000, 'Importera on an example');
      press(importButton);
      await waitFor(async () => (await datasets.list()).some((d) => !before.has(d.id)), 20000, 'the example in the workspace');

      // Step 3 again, with a file dropped on the area: the app shows what the file holds, and Importera reads it in.
      /** @type {HTMLElement} */ (root.querySelector('.dm-left [data-source="file"]')).click();
      const zone = await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 8000, 'the area to drop a file on');
      const dt = new DataTransfer();
      dt.items.add(new File(['kommun;invånare\nLomma;25000\nLund;128000\n'], 'kommuner.csv', { type: 'text/csv' }));
      zone.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      // A table shows its rows first, then its columns (Nästa), and is read in with Importera.
      await waitFor(() => /Lomma/.test(textOf(root.querySelector('.dm-center') || root)), 15000, 'the preview of the file');
      const next = t('common.next');
      const first = await waitFor(() => buttonIn(root.querySelector('.dm-center'), importWord) || buttonIn(root.querySelector('.dm-center'), next), 8000, 'Importera or Nästa');
      if (textOf(first) === next) {
        assert.ok(section.includes('*' + next + '*'), 'the README says that a table asks for Nästa before Importera');
        press(first);
      }
      press(await waitFor(() => buttonIn(root.querySelector('.dm-center'), importWord), 8000, 'Importera after the columns'));
      await waitFor(async () => (await datasets.list()).some((d) => !before.has(d.id) && d.name && /kommuner/i.test(d.name)), 20000, 'the file as a dataset');

      // Step 4: the modes as the README names them, in the app's order after Inhämta.
      const four = italics(steps['4']);
      assert.deepEqual(four, modeLabels().slice(1), 'the modes of step 4 are the app\'s, in its order');

      // The backup under Hantera > Arbetsyta.
      const backup = /under \*([^*>]+) > ([^*]+)\*/.exec(section);
      assert.ok(backup, 'the README says where the backup is');
      const modeId = D.require('ui/shell').shownModes()[modeLabels().indexOf(backup[1].trim())];
      assert.ok(modeId, 'the backup\'s mode is a mode: ' + backup[1]);
      shell.activate(modeId);
      const row = await waitFor(() => Array.from(root.querySelectorAll('.dm-left [data-tree-row]')).find((el) => textOf(el.querySelector('[data-part="main"]') || el).startsWith(backup[2].trim())), 8000, 'the row ' + backup[2]);
      /** @type {HTMLElement} */ (row.querySelector('[data-part="main"]')).click();
      await waitFor(() => buttonIn(root.querySelector('.dm-center'), t('datasets.backup')) || Array.from(root.querySelectorAll('.dm-center dm-button')).find((b) => textOf(b) === t('datasets.backup')), 8000, 'Säkerhetskopiera arbetsytan');
      assert.ok(/säkerhetskopia/i.test(section), 'and the README calls it a backup');
      return 'ok';
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      await datasets.flushSaves();
      for (const d of await datasets.list()) if (!before.has(d.id)) await datasets.remove(d.id).catch(() => {});
      root.remove(); await tier.set(had || 3);
      history.replaceState(null, '', location.pathname + location.search);
    }
  }, 90000);
})();
