// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The settings as rows (P-3217): Inställningar in the top bar's menu opens the workspace's page, where every setting is one line with
 * what holds now, folds out, is found in the field and in the palette, and stays folded out when the page is drawn again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const i18n = D.require('ui/i18n'); const t = i18n.t; const theme = D.require('ui/theme');
  const sv = () => i18n.language() === 'sv';
  const until = async (/** @type {() => any} */ fn, /** @type {string} */ what, ms = 10000) => { const t0 = performance.now(); for (;;) { const got = fn(); if (got) return got; if (performance.now() - t0 > ms) throw new Error('never: ' + what); await new Promise((r) => setTimeout(r, 25)); } };
  const NAMES = ['language', 'look', 'tier', 'country', 'rulesets', 'network', 'components', 'backup', 'restore', 'folder', 'storage'];
  /** The app with the settings opened from the top bar's menu. @param {(p: any, row: (name: string) => any, find: (v: string) => string[]) => Promise<any>} fn */
  async function settings(fn) {
    const p = await D.require('tests/person').start();
    try {
      p.root.querySelector('[data-topbar-more] button').click();
      /** @type {HTMLElement} */ (await until(() => document.querySelector('.dm-menu [data-menu-item="settings"]'), 'Inställningar in the menu')).click();
      const row = (/** @type {string} */ name) => p.root.querySelector(`.dm-center [data-settings="${name}"]`);
      await until(() => row('storage'), 'the settings'); await new Promise((r) => setTimeout(r, 300));
      const find = (/** @type {string} */ v) => { const f = p.root.querySelector('[data-settings-find]'); f.value = v; f.dispatchEvent(new Event('input')); return NAMES.filter((n) => !row(n).hidden); };
      return await fn(p, row, find);
    } finally { await p.leave(); }
  }

  test('settings: the menu of the top bar opens them, each is one folded row with what holds now, and the warning stands in front', async (assert) => settings(async (p, row) => {
    assert.deepEqual(Array.from(p.root.querySelectorAll('.dm-center [data-settings]')).map((x) => x.getAttribute('data-settings')), NAMES, 'every setting, each once');
    // What an earlier test left folded out is folded again: the rows are kept while the app is open.
    for (const n of NAMES) if (row(n).open) row(n).querySelector('summary').click();
    const said = NAMES.map((n) => { const s = row(n).querySelector('summary'); assert.ok(!row(n).open, n + ' is folded'); assert.equal(s.querySelector('[role="heading"]').textContent, row(n).getAttribute('heading'), n + ' is a heading'); return s.querySelector('.dm-collapsible-count').textContent; });
    NAMES.forEach((n, i) => assert.ok(said[i] || n === 'restore', n + ' says what holds'));
    assert.ok(p.root.querySelector('[data-storage-warning]').checkVisibility(), 'that the browser can be emptied is in sight');
    assert.ok(row('backup').querySelector('[data-backup]').checkVisibility(), 'and so is the backup');
    const tall = Array.from(p.root.querySelectorAll('.dm-center *')).filter((x) => /auto|scroll/.test(getComputedStyle(x).overflowY)).find((x) => x.contains(row('tier'))); assert.ok(tall.scrollHeight <= tall.clientHeight + 1, `the page is ${tall.scrollHeight} px in ${tall.clientHeight}`);
    return said.join(' | ');
  }), 60000);

  test('settings: every setting is found in the command palette and stands folded out with the focus', async (assert) => settings(async (p, row) => {
    const score = D.require('ui/command-palette').score; const all = await p.shell.palette.collect();
    const words = /** @type {Array<[string, string, string]>} */ (sv() ? [['språk', 'lang', ''], ['utseende', 'setting:look', 'look'], ['mörkt läge', 'theme', ''], ['nivå', 'tier', 'tier'], ['land', 'setting:country', 'country'], ['regler och standarder', 'setting:rulesets', 'rulesets'], ['internetåtkomst', 'setting:network', 'network'], ['komponenter', 'setting:components', 'components'], ['säkerhetskopiera', 'setting:backup', 'backup'], ['återställ från', 'setting:restore', 'restore'], ['portabel mapp', 'setting:folder', 'folder'], ['lagringsplats', 'setting:storage', 'storage']]
      : [['language', 'lang', ''], ['appearance', 'setting:look', 'look'], [t('tier.title'), 'tier', 'tier'], [t('country.title'), 'setting:country', 'country'], [t('rulesets.title'), 'setting:rulesets', 'rulesets'], [t('consent.settings.title'), 'setting:network', 'network'], [t('components.title'), 'setting:components', 'components'], [t('datasets.backup'), 'setting:backup', 'backup'], [t('datasets.restore'), 'setting:restore', 'restore'], [t('folder.title'), 'setting:folder', 'folder'], [t('datasets.storage.place'), 'setting:storage', 'storage']]);
    for (const [word, id, name] of words) {
      const best = all.map((/** @type {any} */ c) => ({ c, s: score(c, word) })).sort((/** @type {any} */ a, /** @type {any} */ b) => b.s - a.s)[0]; assert.equal(best.c.id, id, word); if (!name) continue;
      best.c.run(); await until(() => row(name) && row(name).open && document.activeElement === row(name), name + ' folded out with the focus');
    }
    const under = all.filter((/** @type {any} */ c) => score(c, t('shell.settings')) > 0).map((/** @type {any} */ c) => c.id); assert.ok(under.includes('workspace') && under.includes('setting:network'), 'Inställningar finds the page: ' + under.join(', '));
    return words.length + ' words';
  }), 90000);

  test('settings: the field finds a setting by its name, by people\'s words and by what is written in it, and puts the folds back', async (assert) => settings(async (p, row, find) => {
    for (const n of NAMES) if (row(n).open) row(n).querySelector('summary').click();
    assert.ok(find(t('tier.title')).includes('tier'), 'by name'); assert.ok(!row('tier').open, 'as it stood');
    assert.deepEqual(find('photon'), ['network'], 'by what is written in it'); assert.ok(row('network').open, 'and folded out');
    assert.ok(find(sv() ? 'usb' : 'usb').includes('folder'), 'by people\'s words');
    assert.deepEqual(find('qqqq'), []); assert.ok(p.root.querySelector('.dm-settings [role="status"]').checkVisibility(), 'nothing found is said');
    assert.equal(find('').length, NAMES.length); assert.ok(!row('network').open, 'folded again');
    find('qqqq'); p.shell.openSetting('country'); await until(() => row('country') && !row('country').hidden && row('country').open, 'a setting asked for is not left out by what was written'); return 'ok';
  }), 60000);

  test('settings: a choice is seen in its row, the look follows the top bar, and a row stays folded out when the page is drawn again', async (assert) => {
    const was = { theme: theme.get(), text: theme.textSize() }; const consent = D.require('platform/consent'); const kept = localStorage.getItem('dataspatium.consent'); localStorage.removeItem('dataspatium.consent');
    try {
      return await settings(async (p, row) => {
        const says = (/** @type {string} */ n) => row(n).querySelector('.dm-collapsible-count').textContent; const pick = (/** @type {any} */ el, /** @type {string} */ v) => { el.value = v; el.dispatchEvent(new Event('change')); };
        if (!row('look').open) row('look').querySelector('summary').click(); pick(row('look').querySelector('[data-settings-theme]'), 'dark'); assert.ok(says('look').includes(t('settings.theme.dark')), says('look')); assert.equal(theme.get(), 'dark');
        pick(row('look').querySelector('[data-settings-text]'), 'large'); assert.ok(says('look').includes(t('settings.text.large')), says('look'));
        p.shell.toggleTheme(); assert.ok(says('look').includes(t('settings.theme.' + theme.get())) && row('look').querySelector('[data-settings-theme]').value === theme.get(), 'the top bar\'s choice is seen here');
        const map = Array.from(row('network').querySelectorAll('.dm-setting-choices dm-select')); assert.equal(map.length, consent.PURPOSES.length, 'one line for each purpose');
        assert.ok(map.every((x) => x.getAttribute('title') || x.getAttribute('data-tip')) && map.every((x) => !x.getAttribute('help')), 'what each is for is its tip');
        const el = /** @type {any} */ (map.find((x) => x.getAttribute('label') === t('consent.purpose.basemaps'))); const before = await consent.state('basemaps');
        try { pick(el, 'denied'); await until(() => says('network').includes(t('consent.now.denied', { n: 1 })), 'the no in the row: ' + says('network')); } finally { await consent.set('basemaps', before === 'ask' ? null : before); }
        const old = row('look'); p.shell.store.set({ datasets: p.shell.store.get().datasets.slice() }); await until(() => row('look') && row('look') !== old, 'drawn again'); assert.ok(row('look').open, 'still folded out'); return says('look');
      });
    } finally { theme.set(was.theme); theme.setTextSize(was.text); if (kept !== null) localStorage.setItem('dataspatium.consent', kept); }
  }, 60000);
})();
