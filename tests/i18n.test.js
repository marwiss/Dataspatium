// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for internationalisation: the dictionaries, the fallback to English and Swedish, persistence and locale formatting. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const i18n = D.require('ui/i18n');
  const vizLocale = D.require('viz/locale');
  /** In the alphabetical order of the languages' own names: Deutsch, English, Svenska. */
  const CODES = ['de', 'en', 'sv'];
  /** The languages that have every key; the others show English (then Swedish) where they lack one (F49 a). */
  const COMPLETE = ['sv', 'en'];
  const placeholders = (s) => (String(s).match(/\{[a-zA-Z_]+\}/g) || []).sort().join(' ');
  const spaces = (s) => String(s).replace(/[  ]/g, ' ');

  test('i18n: Swedish and English with identical key sets, the others without stale keys; no empty texts, matching placeholders', async (assert) => {
    assert.deepEqual(i18n.LANGUAGES.map((l) => l.code), CODES);
    // Only the active language loads at the start (tests/i18n-start.test.js); the others are fetched on demand.
    for (const code of CODES) assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
    const svKeys = i18n.keys('sv');
    assert.ok(svKeys.length > 1200, 'Swedish dictionary has ' + svKeys.length + ' keys');
    const svSet = new Set(svKeys);
    for (const code of CODES) {
      const keys = i18n.keys(code);
      const own = new Set(keys);
      // New texts are written in Swedish and English only (F49 a): those two have every key, the others may lack keys
      // (English shows there) but never have a key Swedish lacks.
      if (COMPLETE.includes(code)) assert.deepEqual(svKeys.filter((k) => !own.has(k)), [], code + ': missing keys');
      assert.deepEqual(keys.filter((k) => !svSet.has(k)), [], code + ': stale keys (not in Swedish)');
      const empty = keys.filter((k) => !String(i18n.tIn(code, k)).trim());
      assert.deepEqual(empty, [], code + ': empty texts');
      const bad = keys.filter((k) => placeholders(i18n.tIn('sv', k)) !== placeholders(i18n.tIn(code, k)));
      assert.deepEqual(bad, [], code + ': placeholder mismatch');
    }
  });

  test('i18n: a key a translation lacks shows English, then Swedish; the singular comes from the same dictionary', async (assert) => {
    for (const code of ['sv', 'en', 'de']) assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
    assert.deepEqual(i18n.chain('de'), ['de', 'en', 'sv']);
    assert.deepEqual(i18n.chain('sv'), ['sv', 'en']);
    assert.deepEqual(i18n.chain('en'), ['en', 'sv']);
    // Test keys put into the loaded dictionaries (the registry hands out the same objects) and taken out again.
    const dicts = { sv: D.require('i18n/sv'), en: D.require('i18n/en'), de: D.require('i18n/de') };
    const added = {
      sv: { 'test.fallback.both': 'Svenska {x}', 'test.fallback.sv': 'Bara svenska', 'test.fallback.pages': '{n} sidor', 'test.fallback.pages.one': '{n} sida', 'test.fallback.own': '{n} filer', 'test.fallback.own.one': '{n} fil' },
      en: { 'test.fallback.both': 'English {x}', 'test.fallback.pages': '{n} pages', 'test.fallback.pages.one': '{n} page', 'test.fallback.own': '{n} files', 'test.fallback.own.one': '{n} file' },
      de: { 'test.fallback.own': '{n} Dateien' },
    };
    const before = i18n.language();
    try {
      for (const [code, entries] of Object.entries(added)) Object.assign(dicts[code], entries);
      assert.ok(i18n.setLanguage('de', { persist: false }));
      assert.equal(i18n.t('test.fallback.both', { x: 1 }), 'English 1', 'a key only in Swedish and English shows English in German');
      assert.equal(i18n.t('test.fallback.sv'), 'Bara svenska', 'a key only in Swedish shows Swedish');
      assert.equal(i18n.t('test.fallback.none'), 'test.fallback.none', 'a key nowhere stays visible');
      assert.equal(i18n.t('test.fallback.pages', { n: 1 }), '1 page', 'the English singular with the English text');
      assert.equal(i18n.t('test.fallback.pages', { n: 3 }), '3 pages');
      assert.equal(i18n.t('test.fallback.own', { n: 1 }), '1 Dateien', 'German without its own singular keeps its own text, not English');
      assert.equal(i18n.t('common.save'), 'Speichern', 'a key German has stays German');
      assert.equal(i18n.has('test.fallback.both'), true);
      assert.equal(i18n.tIn('de', 'test.fallback.both', { x: 2 }), 'English 2', 'tIn falls back the same way');
      assert.equal(i18n.tIn('de', 'test.fallback.sv'), 'Bara svenska');
      assert.equal(i18n.tIn('de', 'test.fallback.pages', { n: 1 }), '1 page', 'tIn takes the singular too');
      assert.ok(i18n.setLanguage('en', { persist: false }));
      assert.equal(i18n.t('test.fallback.sv'), 'Bara svenska', 'English falls back to Swedish');
      assert.ok(i18n.setLanguage('sv', { persist: false }));
      assert.equal(i18n.t('test.fallback.both', { x: 3 }), 'Svenska 3');
    } finally {
      for (const [code, entries] of Object.entries(added)) for (const key of Object.keys(entries)) delete dicts[code][key];
      i18n.setLanguage(before, { persist: false });
    }
  });

  test('i18n: t() translates, substitutes parameters, falls back to Swedish and keeps unknown keys visible', (assert) => {
    const before = i18n.language();
    try {
      assert.ok(i18n.setLanguage('en', { persist: false }));
      assert.equal(i18n.language(), 'en');
      assert.equal(i18n.t('common.save'), 'Save');
      assert.equal(i18n.t('common.rows', { n: 42 }), '42 rows');
      assert.equal(i18n.t('common.rows'), '{n} rows', 'missing parameter stays visible');
      assert.equal(i18n.t('no.such.key'), 'no.such.key');
      assert.equal(i18n.has('common.save'), true);
      assert.equal(i18n.has('no.such.key'), false);
      assert.equal(i18n.tIn('de', 'common.save'), 'Speichern');
      assert.equal(i18n.tIn('xx', 'common.save'), 'Save', 'an unknown language falls back to English (loaded here)');
      assert.equal(D.t, i18n.t, 'Dataspatium.t is the shared translator');
      assert.equal(document.documentElement.lang, 'en');
      assert.equal(i18n.locale(), 'en-GB');
      assert.ok(i18n.docsUrl().endsWith('/docs/en/README.md'));
      assert.equal(i18n.setLanguage('xx'), false, 'unknown codes are rejected');
      assert.equal(i18n.language(), 'en');
    } finally {
      i18n.setLanguage(before, { persist: false });
    }
    assert.equal(i18n.t('common.save'), 'Spara');
    assert.ok(i18n.docsUrl().endsWith('#readme'), 'Swedish docs are the repository README');
  });

  test('i18n: a text inside a sentence keeps the capital of a German noun', async (assert) => {
    const before = i18n.language(); await i18n.loadLanguage('de');
    try {
      i18n.setLanguage('de', { persist: false });
      const words = D.require('ui/thing-words');
      assert.equal(words.classWord('IfcWall'), 'Wand');
      assert.equal(words.wordsOf({ cls: 'IfcWall', name: 'V1' }), 'V1 (Wand)');
      for (const [said, small] of [['Strom', 'Strom'], ['Fossile Brennstoffe', 'fossile Brennstoffe'], ['Höhe des Bords', 'Höhe des Bords'], ['Nicht bestanden', 'nicht bestanden'], ['Im Text genannt', 'im Text genannt'], ['Inhaltstyp', 'Inhaltstyp'], ['Neubau', 'Neubau'], ['Schlechter', 'schlechter'], ['Unverändert', 'unverändert'], ['Links angeschlagen, Drehflügeltür', 'links angeschlagen, Drehflügeltür'], ['Nach links, Schiebetür', 'nach links, Schiebetür'], ['Zwei Felder nebeneinander', 'zwei Felder nebeneinander']]) assert.equal(D.inline(said), small);
      i18n.setLanguage('sv', { persist: false });
      assert.equal(D.inline('Höjd'), 'höjd'); assert.equal(words.wordsOf({ cls: 'IfcWall', name: 'V1' }), 'V1 (vägg)');
    } finally { i18n.setLanguage(before, { persist: false }); }
  });

  test('i18n: the German texts write their numbers with a decimal comma, as the Swedish do', async (assert) => {
    await i18n.loadLanguage('de'); const wrong = [];
    for (const key of i18n.keys('de')) {
      const de = i18n.tIn('de', key).replace(/Version \d+\.\d+/g, '');
      for (const number of i18n.tIn('sv', key).match(/(?<![\d.,])\d+,\d+(?![\d,.]*\d)/g) || []) if (new RegExp('(?<![\\d.,])' + number.replace(',', '\\.') + '(?!\\d|\\.\\d)').test(de)) wrong.push(`${key}: ${number}`);
    }
    assert.deepEqual(wrong, []);
  });

  test('i18n: the choice is remembered in localStorage and detected on the next start', (assert) => {
    const saved = localStorage.getItem(i18n.KEY);
    try {
      assert.equal(i18n.hasChoice(), true, 'the test page pins a language');
      i18n.setLanguage('de');
      assert.equal(localStorage.getItem(i18n.KEY), 'de');
      assert.equal(i18n.detect(), 'de');
      localStorage.removeItem(i18n.KEY);
      assert.equal(i18n.hasChoice(), false, 'no saved choice means the first-start chooser is shown');
      assert.ok(CODES.includes(i18n.detect()), 'without a choice the browser language picks one of them');
    } finally {
      if (saved) localStorage.setItem(i18n.KEY, saved); else localStorage.removeItem(i18n.KEY);
      i18n.setLanguage(saved || 'sv', { persist: false });
    }
  });

  test('i18n: a sentence filled in before a full stop gives one stop, not two', (assert) => {
    const say = (/** @type {string} */ error) => i18n.t('review.ifc.start.failed', { error });
    assert.equal(say('Nätet svarar inte.'), say('Nätet svarar inte')); assert.ok(!say('Nätet svarar inte.').includes('..'), say('Nätet svarar inte.'));
    assert.ok(say('Hämtar ...').includes('...'), 'an ellipsis stays');
  });

  test('i18n: numbers follow the language locale', (assert) => {
    const before = i18n.language();
    // Grouping characters can differ between browsers' locale data, so the test checks the decimal separator and that some grouping is applied.
    try {
      for (const code of CODES) {
        i18n.setLanguage(code, { persist: false });
        const s = spaces(i18n.formatNumber(1234.5));
        const m = s.match(/^1(\D)234(\D)5$/);
        assert.ok(m, code + ' groups thousands: ' + s);
        assert.equal(m[2], code === 'en' ? '.' : ',', code + ' decimal separator');
        assert.ok(m[1] !== m[2], code + ' grouping differs from the decimal separator');
      }
      i18n.setLanguage('sv', { persist: false });
      // viz/locale is built once per page load for the language the page started in (Swedish on the test page).
      assert.equal(vizLocale.locale, 'sv-SE');
      assert.equal(vizLocale.numberLocale.decimal, ',', 'decimal separator for charts');
      assert.equal(spaces(vizLocale.numberLocale.thousands), ' ', 'thousands separator for charts');
      assert.equal(vizLocale.timeLocale.months.length, 12, 'month names');
      assert.equal(vizLocale.timeLocale.months[0], 'januari');
      assert.equal(vizLocale.NUMBER_FORMATS[1].label, 'Heltal (1 234)');
      assert.equal(spaces(i18n.formatBytes(1536000)), '1,5 MB');
      assert.equal(i18n.formatBytes(512), '512 B');
      assert.equal(i18n.formatNumber(''), '');
      assert.equal(i18n.formatNumber('abc'), 'abc');
      assert.equal(i18n.formatDateTime('2026-11-03T09:05:00'), '2026-11-03 09:05');
      const midnight = new Date(2026, 10, 3, 0, 5);
      assert.equal([i18n.formatDate(midnight), i18n.formatDate(midnight.toISOString()), i18n.formatDate('2026-11-03'), i18n.formatDate('')].join(), '2026-11-03,2026-11-03,2026-11-03,', 'the day on the user\'s clock');
    } finally {
      i18n.setLanguage(before, { persist: false });
    }
  });

  test('i18n: a merge that settled one conflict and moved one id says it in the singular, and the list of one keeps its heading (R4)', (assert) => {
    const tIn = (key, params) => i18n.tIn('sv', key, params);
    assert.ok(tIn('cde.merge.resolved.history', { n: '1' }).includes('en krock'), tIn('cde.merge.resolved.history', { n: '1' }));
    assert.ok(tIn('cde.merge.resolved', { n: '1' }).includes('(1)'), 'the heading of a list of one: ' + tIn('cde.merge.resolved', { n: '1' }));
    assert.ok(tIn('cde.send.renumbered.also', { n: '1' }).includes('ett id'), tIn('cde.send.renumbered.also', { n: '1' }));
    assert.ok(tIn('cde.send.renumbered.also', { n: '2' }).includes('2 id'));
    // A patch of one instance (R6, FU-3679), and of the choice settled.
    assert.ok(tIn('cde.send.patch', { n: 1, sent: '1 kB', file: '2 kB' }).includes('en ändrad instans'), tIn('cde.send.patch', { n: 1, sent: '1 kB', file: '2 kB' }));
    assert.ok(tIn('cde.merge.chosen', { n: 1 }).includes('ditt val'));
  });

  test('i18n: a text with several counts takes the singular for each count that is one', (assert) => {
    const sv = (params) => i18n.tIn('sv', 'designcheck.summary', params);
    assert.equal(sv({ rooms: 5, doors: 1, stairs: 1, floors: 2, s: 3 }), '5 rum · 1 dörr · 1 trappa eller ramp · 2 bjälklag · 3 s');
    assert.equal(sv({ rooms: 5, doors: 0, stairs: '2', floors: 2, s: 3 }), '5 rum · 0 dörrar · 2 trappor och ramper · 2 bjälklag · 3 s');
    assert.equal(i18n.tIn('en', 'designcheck.summary', { rooms: 1, doors: '1', stairs: 11, floors: 1, s: 3 }), '1 room · 1 door · 11 stairs and ramps · 1 floor slab · 3 s');
    // Without its count the word stands in the plural beside the visible placeholder.
    assert.ok(i18n.tIn('en', 'designcheck.summary').startsWith('{rooms} rooms'));
  });

  test('i18n: names one after the other as a sentence has them, and the rest counted (P-1753)', async (assert) => {
    const before = i18n.language(); const names = ['a.ifc', 'b.ifc', 'c.ifc'];
    try {
      for (const [code, all, two, more] of [['sv', 'a.ifc, b.ifc och c.ifc', 'a.ifc och b.ifc', 'a.ifc och 2 till'], ['en', 'a.ifc, b.ifc and c.ifc', 'a.ifc and b.ifc', 'a.ifc and 2 more'], ['de', 'a.ifc, b.ifc und c.ifc', 'a.ifc und b.ifc', 'a.ifc und 2 weitere']]) {
        await i18n.loadLanguage(code); i18n.setLanguage(code, { persist: false });
        assert.deepEqual([i18n.listOf(names), i18n.listOf(names.slice(0, 2)), i18n.listOf(names, 1), i18n.listOf(names, 3), i18n.listOf(['a.ifc'], 0, 3)], [all, two, more, all, more], code);
        assert.deepEqual([i18n.listOf(['a.ifc']), i18n.listOf([])], ['a.ifc', '']);
      }
    } finally { i18n.setLanguage(before, { persist: false }); }
  });

  test('i18n: every inline plural is well formed and names a count that the text shows', async (assert) => {
    for (const code of ['sv', 'en', 'de']) {
      await i18n.loadLanguage(code);
      const dict = D.require('i18n/' + code); const bad = [];
      for (const [key, text] of Object.entries(dict)) {
        for (const m of String(text).matchAll(/\{(\w+)\|[^}]*\}?/g)) {
          if (!/^\{\w+\|[^{}|]+\|[^{}|]+\}$/.test(m[0]) || !text.includes('{' + m[1] + '}')) bad.push(key);
        }
      }
      assert.deepEqual(bad, [], code);
    }
  });
})();
