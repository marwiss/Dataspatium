// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for what the start loads of the languages: the chosen dictionary (with the English texts that German lacks,
 * en-missing.js, F49 a), or the chooser's words and the browser's language; and that German shows those English texts
 * without en.js, which loads only for a key the excerpt lacks too, and sv.js only for a key en.js lacks as well.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const i18n = D.require('ui/i18n');
  const CODES = ['sv', 'de', 'en'];
  /** The languages taken out after 0.2.0 (B-411): who chose one, or whose browser asks for one, gets Swedish. */
  const RETIRED = ['da', 'nb', 'nn', 'fi', 'is'];
  /** The languages that may lack keys and show English there; the start loads the English texts they lack with them. */
  const FALLBACK_EN = ['de'];
  const withEnglish = (code) => (FALLBACK_EN.includes(code) ? [code, 'en-missing'] : [code]);
  /** The chooser's keys (chooseLanguage in src/ui/shell/shell.js; CHOOSER_KEYS in tools/shared_glossary.py). */
  const CHOOSER_KEYS = ['lang.title', 'lang.first.title', 'lang.first.hint', 'lang.first.keep'];
  const base = () => /** @type {any} */ (globalThis).DATASPATIUM_BASE || '';
  /** The excerpt of English, loaded as a start in German loads it. */
  async function excerpt() {
    if (!D.has('i18n/en-missing')) await D.assets.loadScript(base() + 'src/ui/i18n/en-missing.js');
    return D.require('i18n/en-missing');
  }

  test('i18n start: the first start loads the chooser\'s words and the browser language, a choice its own dictionary, the English excerpt with German', (assert) => {
    const boot = D.boot;
    assert.ok(boot && typeof boot.chosenLanguages === 'function', 'src/boot.js exposes its choice');
    assert.deepEqual(boot.LANGUAGES, CODES); assert.deepEqual(boot.RETIRED, RETIRED);
    assert.deepEqual(boot.FALLBACK_EN, FALLBACK_EN);
    const first = (prefs) => boot.chosenLanguages({ search: '', stored: null, prefs });
    const browser = [
      [['en-US', 'sv'], 'en'], [['sv-SE'], 'sv'], [['sv-FI', 'fi'], 'sv'], [['fi-FI'], 'sv'], [['FI', 'en'], 'sv'], [['da-DK'], 'sv'],
      [['is'], 'sv'], [['no'], 'sv'], [['nb-NO'], 'sv'], [['nn-NO', 'en'], 'sv'], [['de-DE', 'fr-FR'], 'de'], [['de-AT', 'da'], 'de'], [['fr-FR', 'pl'], 'en'], [['fr'], 'en'], [['fr-FR', 'da'], 'sv'], [[], 'sv'],
    ];
    for (const [prefs, code] of browser) {
      assert.deepEqual(first(prefs), ['languages'].concat(withEnglish(code)), 'no choice, browser ' + prefs.join(','));
      assert.equal(i18n.browserLanguage(prefs), code, 'ui/i18n detects the same language for ' + prefs.join(','));
    }
    // A stored choice loads its own dictionary, and the English texts German lacks; Swedish and English
    // load alone; an unknown stored code counts as no choice. The mobile page loads the same files (src/boot.js MOBILE).
    for (const code of FALLBACK_EN) assert.deepEqual(boot.chosenLanguages({ search: '', stored: code, prefs: ['sv'] }), [code, 'en-missing'], code + ' with the English excerpt');
    assert.deepEqual(boot.chosenLanguages({ search: '', stored: 'sv', prefs: ['en'] }), ['sv']);
    assert.deepEqual(boot.chosenLanguages({ search: '', stored: 'en', prefs: ['sv'] }), ['en']);
    assert.deepEqual(boot.chosenLanguages({ search: '', stored: 'xx', prefs: ['de'] }), ['languages', 'de', 'en-missing']);
    for (const code of RETIRED) {
      assert.deepEqual(boot.chosenLanguages({ search: '', stored: code, prefs: ['en'] }), ['sv'], code + ' chosen before: Swedish, without the chooser');
      assert.deepEqual(boot.chosenLanguages({ search: '?lang=' + code, stored: 'en', prefs: ['en'] }), ['sv'], code + ' in a link');
      assert.deepEqual(boot.chosenLanguages({ search: '', stored: null, preset: code, prefs: ['en'] }), ['sv'], code + ' set by the deployment');
    }
    // ?lang= wins over the stored choice; an unknown one is ignored.
    assert.deepEqual(boot.chosenLanguages({ search: '?lang=de', stored: 'sv', prefs: ['en'] }), ['de', 'en-missing']);
    assert.deepEqual(boot.chosenLanguages({ search: '?course=off&lang=de', stored: null, prefs: ['en'] }), ['de', 'en-missing']);
    assert.deepEqual(boot.chosenLanguages({ search: '?lang=en', stored: 'de', prefs: ['de'] }), ['en']);
    assert.deepEqual(boot.chosenLanguages({ search: '?lang=xx', stored: 'de', prefs: ['en'] }), ['de', 'en-missing']);
    assert.deepEqual(boot.chosenLanguages({ search: '?lang=xx', stored: null, prefs: ['en'] }), ['languages', 'en']);
    // The test page pins Swedish (tests/setup.js), so its start loaded the Swedish dictionary and nothing else of the languages.
    assert.deepEqual(boot.chosenLanguages(), ['sv']);
    assert.ok(i18n.loaded().includes('sv'), 'Swedish loaded on the test page');
  });

  test('i18n start: languages.js holds exactly the chooser\'s keys in all three languages, as the dictionaries say them', async (assert) => {
    if (!D.has('i18n/languages')) await D.assets.loadScript(base() + 'src/ui/i18n/languages.js');
    const words = D.require('i18n/languages');
    assert.deepEqual(Object.keys(words), CODES, 'one entry per language, in the chooser\'s order');
    for (const code of CODES) {
      assert.deepEqual(Object.keys(words[code]), CHOOSER_KEYS, code + ': the chooser\'s keys and no others');
      assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
      for (const key of CHOOSER_KEYS) assert.equal(words[code][key], i18n.tIn(code, key), code + ' ' + key + ' (run python tools/shared_glossary.py)');
    }
    // Swedish and English have every key, which lets the start load either alone; German may lack keys (the English
    // texts they lack show there, from en-missing.js), but it has no key Swedish lacks.
    const svKeys = new Set(i18n.keys('sv'));
    for (const code of CODES) {
      const keys = i18n.keys(code);
      assert.deepEqual(keys.filter((k) => !svKeys.has(k)), [], code + ': keys Swedish lacks');
      if (!FALLBACK_EN.includes(code)) assert.equal(keys.length, svKeys.size, code + ': as many keys as Swedish');
    }
  });

  test('i18n start: en-missing.js holds the English texts of exactly the keys that German lacks, each with its singular', async (assert) => {
    for (const code of CODES) assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
    const words = await excerpt();
    const en = D.require('i18n/en');
    const enKeys = i18n.keys('en');
    const lacked = new Set(FALLBACK_EN.flatMap((code) => { const own = new Set(i18n.keys(code)); return enKeys.filter((k) => !own.has(k)); }));
    for (const k of Array.from(lacked)) if (k + '.one' in en) lacked.add(k + '.one');
    assert.deepEqual(Object.keys(words), enKeys.filter((k) => lacked.has(k)), 'the keys, in the order of en.js (run python tools/shared_glossary.py)');
    assert.deepEqual(Object.keys(words).filter((k) => words[k] !== en[k]), [], 'the texts of en.js');
    return Object.keys(words).length + ' keys';
  });

  test('i18n start: German shows the English texts it lacks from the excerpt without en.js, a key missing there too loads en.js, and Swedish comes after it', async (assert) => {
    for (const code of ['sv', 'de', 'en']) assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
    const words = await excerpt();
    const sv = D.require('i18n/sv');
    const en = D.require('i18n/en');
    // Test keys put into the excerpt and the dictionaries (the registry hands out the same objects as ui/i18n reads) and taken
    // out again, so that the test does not depend on which keys the translations lack today.
    const lacked = 'test.excerpt.lacked'; // in the excerpt, as one that German lacks
    const stale = 'test.excerpt.stale'; // in sv.js and en.js only: a new key before tools/shared_glossary.py has run
    const swedish = 'test.excerpt.swedish'; // in sv.js only: a new key before its English text
    const loaded = (code) => i18n.loaded().includes(code);
    const until = async (code) => { const t0 = performance.now(); while (!loaded(code) && performance.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 20)); return loaded(code); };
    const before = i18n.language();
    try {
      Object.assign(words, { [lacked]: 'From the excerpt' });
      Object.assign(en, { [lacked]: 'From the excerpt', [stale]: 'New in en.js' });
      Object.assign(sv, { [lacked]: 'Från utdraget', [stale]: 'Ny i sv.js', [swedish]: 'Bara i sv.js' });
      assert.ok(i18n.setLanguage('de', { persist: false }));
      // As a start in German: its own dictionary and the excerpt, neither en.js nor sv.js.
      i18n.unloadLanguage('en');
      i18n.unloadLanguage('sv');
      assert.ok(!loaded('en') && !loaded('sv'), 'neither en.js nor sv.js loaded: ' + i18n.loaded().join(','));
      assert.equal(i18n.t(lacked), 'From the excerpt', 'the English text from the excerpt');
      assert.equal(i18n.has(lacked), true, 'has() sees the excerpt');
      assert.equal(i18n.tIn('de', lacked), 'From the excerpt', 'tIn reads the excerpt too');
      assert.equal(i18n.t('common.save'), 'Speichern', 'a key German has stays German');
      assert.ok(!loaded('en') && !loaded('sv'), 'and neither is loaded after them');
      // A key that German and the excerpt lack loads en.js, which shows it from then on, and not sv.js as well: Swedish has
      // no key that English lacks once the dictionaries are complete.
      assert.equal(i18n.has(stale), false, 'not in German or the excerpt, and Swedish is not loaded');
      assert.equal(i18n.t(stale), stale, 'the key itself until en.js is there');
      assert.ok(await until('en'), 'en.js loaded for a key the excerpt lacks');
      assert.ok(!loaded('sv'), 'and sv.js not with it');
      assert.equal(i18n.t(stale), 'New in en.js', 'the key shows in English');
      assert.ok(!loaded('sv'), 'and sv.js is still not loaded');
      // A key that en.js lacks as well loads sv.js on a lookup after en.js is there.
      assert.equal(i18n.t(swedish), swedish, 'the key itself until sv.js is there');
      assert.ok(await until('sv'), 'sv.js loaded for a key en.js lacks too');
      assert.equal(i18n.t(swedish), 'Bara i sv.js', 'the key shows in Swedish');
    } finally {
      delete words[lacked];
      for (const key of [lacked, stale]) delete en[key];
      for (const key of [lacked, stale, swedish]) delete sv[key];
      await i18n.loadLanguage('sv');
      await i18n.loadLanguage('en');
      i18n.setLanguage(before, { persist: false });
    }
  });

  test('i18n start: the start\'s own texts are the dictionaries\', the same keys in every language, and a tenth of them (P-3170)', async (assert) => {
    let keys = null;
    for (const code of CODES) {
      assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
      if (!D.has('i18n/start-' + code)) await D.assets.loadScript(base() + 'src/ui/i18n/start-' + code + '.js');
      const early = D.require('i18n/start-' + code); const own = D.require('i18n/' + code);
      assert.deepEqual(Object.keys(early).filter((k) => early[k] !== own[k]), [], code + ': the texts of the dictionary (run python tools/shared_glossary.py)');
      const mine = Object.keys(early).concat(FALLBACK_EN.includes(code) ? Object.keys(await excerpt()).filter((k) => keys && keys.includes(k)) : []).sort();
      if (keys) assert.deepEqual(mine, keys, code + ': the same keys as Swedish'); else keys = mine;
      for (const k of ['mode.inhamta', 'lang.first.title', 'list.more', 'mobile.paired']) assert.ok(k in early, code + ' ' + k);
      assert.ok(mine.length < i18n.keys(code).length / 5, code + ': the start does not take most of the dictionary: ' + mine.length + ' of ' + i18n.keys(code).length);
    }
    assert.deepEqual(D.groups.start().filter((p) => /i18n/.test(p)), ['src/ui/i18n/sv.js', 'src/ui/i18n/i18n.js'], 'this page, which loads every group at start, has the whole dictionary from the beginning');
    assert.deepEqual(i18n.late(), [], 'and no text is asked for too early');
    return keys.length + ' keys';
  });

  test('i18n start: a language the interface no longer has gives Swedish, without a question, and the saved choice is left (B-411)', async (assert) => {
    const saved = localStorage.getItem(i18n.KEY); const was = location.href;
    try {
      for (const code of RETIRED) {
        localStorage.setItem(i18n.KEY, code); assert.deepEqual([i18n.detect(), i18n.hasChoice(), localStorage.getItem(i18n.KEY)], ['sv', true, code], code);
        assert.deepEqual([await i18n.loadLanguage(code), i18n.setLanguage(code)], [false, false], code + ' is not loaded, nor chosen');
        history.replaceState(null, '', location.pathname + '?lang=' + code); assert.equal(i18n.detect(), 'sv', '?lang=' + code); history.replaceState(null, '', was);
      }
      assert.ok(!Array.from(document.scripts).some((x) => /i18n\/(da|nb|nn|fi|is)\.js/.test(x.src)), 'no such dictionary asked for');
    } finally { history.replaceState(null, '', was); if (saved === null) localStorage.removeItem(i18n.KEY); else localStorage.setItem(i18n.KEY, saved); }
  });
})();
