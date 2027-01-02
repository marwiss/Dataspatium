// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The settings (P-3217, P-3270): the cog in the top bar opens what holds for the whole app over the active mode and gives the
 * mode back when closed, also by Back; every setting is one line with what holds now, folds out, and is found in the field and in the
 * palette. What belongs to the workspace has its rows on the workspace's page in Hantera, and is found from the settings too.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const i18n = D.require('ui/i18n'); const t = i18n.t; const theme = D.require('ui/theme');
  const sv = () => i18n.language() === 'sv';
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (/** @type {() => any} */ fn, /** @type {string} */ what, ms = 10000) => { const t0 = performance.now(); for (;;) { const got = fn(); if (got) return got; if (performance.now() - t0 > ms) throw new Error('never: ' + what); await wait(25); } };
  const NAMES = ['language', 'look', 'tier', 'country', 'rulesets', 'network', 'components']; const WORKSPACE = ['backup', 'restore', 'folder', 'storage'];
  const page = () => /** @type {any} */ (document.querySelector('dialog[open] [data-page="settings"]')); const row = (/** @type {string} */ name) => page() && page().querySelector(`[data-settings="${name}"]`);
  const place = (/** @type {any} */ p, /** @type {string} */ name) => p.root.querySelector(`.dm-center [data-settings="${name}"]`);
  const names = (/** @type {any} */ el) => Array.from(el.querySelectorAll('[data-settings]')).map((/** @type {any} */ x) => x.getAttribute('data-settings'));
  const fold = (/** @type {any[]} */ rows) => { for (const x of rows) if (x.open) x.querySelector('summary').click(); };
  const says = (/** @type {any} */ el) => el.querySelector('.dm-collapsible-count').textContent;
  /** The app in the mode Exportera. @param {(p: any, menu: () => Promise<void>) => Promise<any>} fn `menu` opens the settings from the top bar */
  async function app(fn) {
    const p = await D.require('tests/person').start();
    try {
      await p.shell.activate('exportera');
      const menu = async () => {
        p.root.querySelector('[data-topbar-settings] button').click(); await until(() => row('components'), 'the settings');
      };
      return await fn(p, menu);
    } finally { await p.shell.closeSettings(); await p.leave(); }
  }

  test('settings: the cog in the top bar opens them with one press over the mode, each is one folded row with what holds now, and Back and Stäng give the mode back', async (assert) => app(async (p, menu) => {
    const modes = p.root.querySelectorAll('.dm-mode-btn').length; const kept = p.root.querySelector('.dm-center').firstElementChild; const at = location.hash; await menu(); fold(NAMES.map(row));
    assert.deepEqual(names(page()), NAMES, 'the settings of the app, each once'); assert.equal(p.root.querySelectorAll('.dm-mode-btn').length, modes, 'no mode more');
    const said = NAMES.map((n) => { const s = row(n).querySelector('summary'); assert.ok(!row(n).open, n + ' is folded'); assert.equal(s.querySelector('[role="heading"]').textContent, row(n).getAttribute('heading'), n + ' is a heading'); assert.ok(says(row(n)), n + ' says what holds'); return says(row(n)); });
    const body = page().closest('.dm-dialog-body'); assert.ok(body.scrollHeight <= body.clientHeight + 1, `${body.scrollHeight} px in ${body.clientHeight}`);
    const same = (/** @type {string} */ how) => { assert.equal(p.shell.store.get().mode, 'exportera', how); assert.ok(kept && p.root.querySelector('.dm-center').firstElementChild === kept, how + ': the mode as it was'); assert.equal(location.hash, at, how); };
    row('tier').querySelector('summary').click(); assert.ok(row('tier').open, 'folded out');
    history.back(); await until(() => !page(), 'closed by Back'); await wait(200); same('Back');
    history.forward(); await until(() => row('components'), 'open again by Forward'); assert.ok(NAMES.every((n) => !row(n).open), 'and all folded again'); page().closest('dialog').querySelector('.dm-dialog-actions button').click(); await until(() => !page() && !(history.state && history.state.dmSettings), 'closed by Stäng'); same('Stäng');
    return said.join(' | ');
  }), 60000);

  test('top bar: what has no room there has a row in the activity\'s panel, and only then; the language\'s tip says which one holds (B-464)', async (assert) => app(async (p) => {
    const s = p.shell; const bar = s.topbar; const was = bar.style.width; const rowOf = (/** @type {string} */ id) => p.root.querySelector(`[data-topbar-away="${id}"]`);
    assert.ok(p.root.querySelector('[data-topbar-language] button').getAttribute('aria-label').includes(i18n.LANGUAGES.find((/** @type {any} */ l) => l.code === i18n.language()).label), 'the language in use');
    assert.ok(!p.root.querySelector('[data-topbar-more]'), 'no menu of three dots');
    for (const [id, btn] of [['palette', s.paletteBtn], ['assistant', s.assistantEl]]) assert.equal(rowOf(id).hidden, btn.hidden || btn.getClientRects().length > 0, id + ' stands in one place');
    const old = s.paletteBtn.style.display; s.paletteBtn.style.display = 'none';
    try { s.fitTopbar(); assert.ok(!rowOf('palette').hidden, 'the search has a row when it has no room'); s.activityBtn.click(); rowOf('palette').click(); await until(() => document.querySelector('dialog[open] input'), 'the search'); document.querySelector('dialog[open]').dispatchEvent(new Event('cancel', { cancelable: true })); } finally { s.paletteBtn.style.display = old; bar.style.width = was; s.fitTopbar(); }
    assert.equal(rowOf('palette').hidden, true); return 'ok';
  }), 60000);

  test('settings: the workspace keeps its own rows, the warning in front and one way to the settings', async (assert) => app(async (p) => {
    await p.shell.openWorkspace(); await until(() => place(p, 'storage'), 'the workspace'); fold(WORKSPACE.map((n) => place(p, n)));
    assert.deepEqual(names(p.root.querySelector('.dm-center')), WORKSPACE, 'what is the workspace\'s, each once'); assert.ok(p.root.querySelector('[data-storage-warning]').checkVisibility(), 'that the browser can be emptied is in sight');
    assert.ok(place(p, 'backup').querySelector('[data-backup]').checkVisibility(), 'and so is the backup'); for (const n of ['backup', 'folder', 'storage']) assert.ok(says(place(p, n)), n);
    const ways = p.root.querySelectorAll('.dm-center [data-open-settings] button'); assert.equal(ways.length, 1); ways[0].click(); await until(() => row('tier'), 'the settings from there'); return 'ok';
  }), 60000);

  test('settings: every setting is found in the command palette and stands folded out with the focus, and an old and a new address lead right', async (assert) => app(async (p) => {
    const score = D.require('ui/command-palette').score; const all = await p.shell.palette.collect();
    const words = /** @type {Array<[string, string, string]>} */ (sv() ? [['inställningar', 'settings', ''], ['arbetsyta', 'workspace', ''], ['språk', 'lang', ''], ['utseende', 'setting:look', 'look'], ['mörkt läge', 'theme:dark', ''], ['textstorlek', 'text:normal', ''], ['nivå', 'tier', 'tier'], ['land', 'setting:country', 'country'], ['regler och standarder', 'setting:rulesets', 'rulesets'], ['internetåtkomst', 'setting:network', 'network'], ['komponenter', 'setting:components', 'components'], ['säkerhetskopiera', 'setting:backup', 'backup'], ['återställ från', 'setting:restore', 'restore'], ['portabel mapp', 'setting:folder', 'folder'], ['lagringsplats', 'setting:storage', 'storage']]
      : [['language', 'lang', ''], ['appearance', 'setting:look', 'look'], [t('tier.title'), 'tier', 'tier'], [t('country.title'), 'setting:country', 'country'], [t('rulesets.title'), 'setting:rulesets', 'rulesets'], [t('consent.settings.title'), 'setting:network', 'network'], [t('components.title'), 'setting:components', 'components'], [t('datasets.backup'), 'setting:backup', 'backup'], [t('datasets.restore'), 'setting:restore', 'restore'], [t('folder.title'), 'setting:folder', 'folder'], [t('datasets.storage.place'), 'setting:storage', 'storage']]);
    const wrong = /** @type {string[]} */ ([]);
    for (const [word, id, name] of words) {
      const best = all.map((/** @type {any} */ c) => ({ c, s: score(c, word) })).sort((/** @type {any} */ a, /** @type {any} */ b) => b.s - a.s)[0]; if (best.c.id !== id) wrong.push(`${word}: ${best.c.id}`); if (!name) continue;
      const cmd = all.find((/** @type {any} */ c) => c.id === id); assert.ok(cmd, id); cmd.run(); const where = () => (WORKSPACE.includes(name) ? !page() && place(p, name) : row(name));
      await until(() => where() && where().open && document.activeElement === where(), name + ' folded out with the focus');
    }
    assert.deepEqual(wrong, [], 'the first answers');
    // The address of a setting opens it, and one of the workspace's rows is found where it stands.
    await p.shell.activate('exportera'); const at = location.hash; location.hash = '#/installningar/country'; await until(() => row('country') && row('country').open, 'by its address'); assert.equal(p.shell.store.get().mode, 'exportera'); assert.equal(location.hash, at);
    await p.shell.closeSettings(); location.hash = '#/installningar/backup'; await until(() => !page() && place(p, 'backup') && place(p, 'backup').open, 'the backup by such an address'); return words.length + ' words';
  }), 90000);

  test('settings: the field finds a setting by its name, by people\'s words and by what is written in it, finds what is the workspace\'s and leads there, and puts the folds back', async (assert) => app(async (p, menu) => {
    await menu(); fold(NAMES.map(row)); const find = (/** @type {string} */ v) => { const f = page().querySelector('[data-settings-find]'); f.value = v; f.dispatchEvent(new Event('input')); return Array.from(page().querySelectorAll('[data-settings], [data-settings-away]')).filter((x) => x.checkVisibility()).map((x) => x.getAttribute('data-settings') || x.getAttribute('data-settings-away')); };
    assert.ok(find(t('tier.title')).includes('tier'), 'by name'); assert.ok(!row('tier').open, 'as it stood');
    assert.ok(find('photon').includes('network'), 'by what is written in it'); assert.ok(row('network').open, 'and folded out');
    // What goes to a service and what the switches let in stands in sight; the rest is told in the fold (P-3273).
    for (const key of ['mapstart.photon.short', 'bridge.relay.short', 'remote.short']) assert.ok(Array.from(row('network').querySelectorAll('p')).some((/** @type {any} */ x) => x.textContent === t(key) && x.checkVisibility()), key);
    const more = row('network').querySelector('[data-network-more]'); assert.ok(!more.open && ['consent.hosts.hint', 'mapstart.photon.help', 'bridge.relay.help', 'remote.help'].every((key) => more.textContent.includes(t(key))), 'nothing of what was told is gone');
    assert.deepEqual(find('qqqq'), []); assert.ok(page().querySelector('[role="status"]').checkVisibility(), 'nothing found is said');
    assert.deepEqual(find(''), NAMES, 'all, and nothing of the workspace\'s'); assert.ok(!row('network').open, 'folded again');
    for (const [word, name] of [[t('datasets.backup.row'), 'backup'], [t('datasets.restore'), 'restore'], ['usb', 'folder'], [t('folder.title'), 'folder'], [t('datasets.storage.place'), 'storage']]) assert.ok(find(word).includes(name), `${word}: ${find(word)}`);
    find('usb'); page().querySelector('[data-settings-away="folder"]').click(); await until(() => !page() && place(p, 'folder') && place(p, 'folder').open, 'the folder on the workspace\'s page'); return 'ok';
  }), 60000);

  test('settings: a choice is seen in its row, the look follows the top bar, and a row stays folded out with its focus when they are drawn again', async (assert) => {
    const was = { theme: theme.get(), text: theme.textSize() }; const consent = D.require('platform/consent'); const kept = localStorage.getItem('dataspatium.consent'); localStorage.removeItem('dataspatium.consent');
    try {
      return await app(async (p, menu) => {
        await menu(); const pick = (/** @type {any} */ el, /** @type {string} */ v) => { el.value = v; el.dispatchEvent(new Event('change')); };
        if (!row('look').open) row('look').querySelector('summary').click(); const themes = () => Array.from(row('look').querySelectorAll('[data-settings-theme] [role="radio"]')); const held = () => themes().filter((x) => x.getAttribute('aria-checked') === 'true').map((x) => x.getAttribute('data-theme-choice'));
        assert.deepEqual(themes().map((x) => x.textContent), ['light', 'dark', 'auto'].map((x) => t('settings.theme.' + x)), 'the three in sight'); assert.deepEqual(held(), [theme.get()], 'and which holds');
        themes()[1].click(); assert.deepEqual(held(), ['dark'], 'one press'); assert.ok(says(row('look')).includes(t('settings.theme.dark')), says(row('look'))); assert.equal(theme.get(), 'dark');
        pick(row('look').querySelector('[data-settings-text]'), 'large'); assert.ok(says(row('look')).includes(t('settings.text.large')), says(row('look')));
        const cmds = p.shell.builtinCommands().filter((/** @type {any} */ c) => c.id.startsWith('theme:')); assert.deepEqual(cmds.map((/** @type {any} */ c) => c.id), ['theme:light', 'theme:dark', 'theme:auto'], 'each by its name in the palette');
        cmds[0].run(); assert.equal(theme.get(), 'light'); assert.ok(says(row('look')).includes(t('settings.theme.light')), 'the palette\'s choice is seen here'); assert.deepEqual(held(), ['light']);
        themes()[0].focus(); themes()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true })); assert.deepEqual(held(), ['auto'], 'the arrows go round'); assert.equal(document.activeElement, themes()[2]);
        const map = Array.from(row('network').querySelectorAll('.dm-setting-choices dm-select')); assert.equal(map.length, consent.PURPOSES.length, 'one line for each purpose');
        assert.ok(map.every((x) => x.getAttribute('title') || x.getAttribute('data-tip')) && map.every((x) => !x.getAttribute('help')), 'what each is for is its tip');
        const el = /** @type {any} */ (map.find((x) => x.getAttribute('label') === t('consent.purpose.basemaps'))); const before = await consent.state('basemaps');
        try { pick(el, 'denied'); await until(() => says(row('network')).includes(t('consent.now.denied', { n: 1 })), 'the no in the row'); } finally { await consent.set('basemaps', before === 'ask' ? null : before); }
        const old = row('look'); const tier = D.require('platform/tier'); const level = tier.choice(); if (!row('tier').open) row('tier').querySelector('summary').click(); const other = /** @type {any} */ (row('tier').querySelector('[data-tier="documents"]')); other.focus(); other.click();
        try { await until(() => row('look') && row('look') !== old, 'drawn again'); assert.ok(row('look').open, 'still folded out'); assert.equal(document.activeElement && document.activeElement.getAttribute('data-tier'), 'documents', 'the focus on what was chosen'); assert.equal(p.shell.store.get().mode, 'exportera'); } finally { await tier.set(level); }
        return says(row('look'));
      });
    } finally { theme.set(was.theme); theme.setTextSize(was.text); if (kept !== null) localStorage.setItem('dataspatium.consent', kept); }
  }, 60000);
})();
