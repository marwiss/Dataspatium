// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for the beginner's course (Grundkurs): texts, start rules, progress and the "do it for me" actions. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const i18n = D.require('ui/i18n');
  const t = i18n.t;
  const courseMod = D.require('ui/course');
  D.require('ui/components');

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) {
      if (await fn()) return;
      if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label);
      await wait(50);
    }
  }
  /** Run `fn` with the saved course progress replaced, and put the original back afterwards. */
  async function withSavedState(value, fn) {
    const before = localStorage.getItem(courseMod.KEY);
    if (value === null) localStorage.removeItem(courseMod.KEY); else localStorage.setItem(courseMod.KEY, JSON.stringify(value));
    try { return await fn(); } finally { if (before === null) localStorage.removeItem(courseMod.KEY); else localStorage.setItem(courseMod.KEY, before); }
  }
  /** Poll the course until the task of step `id` counts as done. */
  async function settle(course, id) { await waitFor(async () => { await course.tick(); return course.isDone(id); }, 8000, id + ' done'); }
  /** A shell stand-in with a real store; enough for opening, navigating and the start rules. */
  function fakeShell(datasets) {
    const store = D.require('ui/state').createStore({ mode: 'inhamta', datasets, selectedId: null, lastRun: null, lastExport: null });
    const toasts = [];
    return { store, toasts, activate(id) { store.set({ mode: id }); }, log() {}, toast(message, options) { toasts.push({ message, options }); } };
  }

  test('course: every step has its texts in all seven languages', async (assert) => {
    for (const l of i18n.LANGUAGES) await i18n.loadLanguage(l.code);
    assert.equal(courseMod.STEPS.length, 13);
    assert.deepEqual(courseMod.shownSteps(), courseMod.STEPS, 'every step where Rita shows; tests/rita has the course without it');
    assert.deepEqual(courseMod.STEPS.map((s) => s.id), ['welcome', 'import', 'manage', 'search', 'draw', 'process', 'check', 'sql', 'r', 'viz', 'export', 'share', 'finish']);
    for (const lang of i18n.LANGUAGES.map((l) => l.code)) {
      for (const step of courseMod.STEPS) {
        for (const part of ['title', 'p1']) {
          const key = `course.${step.id}.${part}`;
          assert.ok(i18n.tIn(lang, key) !== key, `${lang} ${key}`);
        }
        if (step.mode) for (const part of ['task', 'done']) assert.ok(i18n.tIn(lang, `course.${step.id}.${part}`) !== `course.${step.id}.${part}`, `${lang} ${step.id}.${part}`);
      }
      // The column the course creates must be a plain identifier in SQL and R.
      assert.ok(/^[a-z][a-z0-9_]*$/.test(i18n.tIn(lang, 'course.process.column')), lang + ' column name');
    }
    return courseMod.STEPS.length + ' steps';
  });

  test('course: its words are those of any pointer (P-2377)', (assert) => {
    for (const [lang, word] of [['sv', /klick/i], ['en', /\bclick/i]]) {
      for (const key of i18n.keys(lang).filter((k) => k.startsWith('course.'))) assert.ok(!word.test(i18n.tIn(lang, key)), `${lang} ${key}`);
    }
  });

  test('course: leaves an empty workspace to its first page, remembers closing and finishing, is offered once to existing users', async (assert) => {
    await withSavedState(null, async () => {
      const shell = fakeShell([]);
      const course = courseMod.create(shell);
      course.autoStart();
      assert.ok(!course.isOpen() && !shell.toasts.length && !courseMod.load(), 'nothing over the first page, which has the course as Visa mig hur (P-2396)');
      course.open();
      assert.equal(course.step, 'welcome');
      const panel = document.querySelector('.dm-floating');
      assert.ok(panel, 'floating panel in the page');
      assert.equal(panel.querySelector('.dm-floating-title').textContent, t('course.welcome.title'));
      assert.ok(panel.querySelector('.dm-floating-meta').textContent.includes(t('course.step', { n: 1, total: 13 })), 'step counter');
      course.next();
      assert.equal(course.step, 'import');
      assert.ok(panel.querySelector('.dm-course-task'), 'task box');
      assert.ok(panel.textContent.includes(t('first.example')) && panel.textContent.includes(t('common.import')), 'task names the source and the button to click');
      assert.equal(courseMod.load().status, 'open');
      // Until the user is in the step's mode, that mode's button is highlighted.
      course.next();
      assert.equal(course.step, 'manage');
      const btn = document.createElement('button');
      btn.className = 'dm-mode-btn'; btn.setAttribute('data-mode', 'hantera'); document.body.appendChild(btn);
      shell.store.set({ mode: 'inhamta' });
      await course.tick();
      assert.ok(btn.classList.contains('dm-course-target'), 'mode button highlighted');
      course.panel().collapse(true);
      await course.tick();
      assert.ok(!btn.classList.contains('dm-course-target'), 'no highlight while minimised');
      btn.remove();
      course.close();
      assert.ok(!course.isOpen() && !document.querySelector('.dm-floating'), 'closed');
      assert.deepEqual(courseMod.load(), { status: 'closed', step: 2 });
      // A closed course stays closed at the next start, and opening it again resumes where the user left off.
      course.autoStart();
      assert.ok(!course.isOpen(), 'not reopened automatically');
      course.open();
      assert.equal(course.step, 'manage');
      course.open(courseMod.STEPS.length - 1);
      assert.equal(course.step, 'finish');
      course.finish();
      assert.equal(courseMod.load().status, 'done');
      course.open();
      assert.equal(course.step, 'welcome', 'a finished course starts from the beginning');
      course.close();
    });
    await withSavedState(null, async () => {
      const shell = fakeShell([{ id: 'x', name: 'Befintlig' }]);
      const course = courseMod.create(shell);
      course.autoStart();
      assert.ok(!course.isOpen(), 'not opened over an existing workspace');
      assert.equal(shell.toasts.length, 1);
      assert.equal(shell.toasts[0].message, t('course.offer'));
      assert.equal(courseMod.load().status, 'offered');
      course.autoStart();
      assert.equal(shell.toasts.length, 1, 'offered only once');
    });
    return 'ok';
  });

  test('course: "Do it for me" imports the example, adds a column, runs SQL and makes a chart in the real app', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const datasets = D.require('data/datasets');
    const charts = D.require('viz/charts');
    const before = new Set((await datasets.list()).map((d) => d.id));
    let shell = null;
    try {
      await withSavedState({ status: 'closed', step: 0 }, async () => {
        history.replaceState(null, '', location.pathname + location.search);
        shell = await D.require('app').start(root);
        const course = shell.course;
        course.open(1);
        await course.perform('import');
        const example = await courseMod.findExample();
        assert.ok(example, 'example dataset exists');
        await settle(course, 'import');
        assert.equal(shell.store.get().selectedId, example.id, 'example selected');

        course.open(3);
        await course.perform('search');
        assert.equal(shell.store.get().mode, 'soka');
        await settle(course, 'search');
        assert.ok(shell.store.get().lastSearch.hits > 0, 'the search found rows');
        assert.ok(root.querySelector('.dm-center .dm-search-result'), 'search results shown');

        course.open(4);
        await course.perform('draw');
        assert.equal(shell.store.get().mode, 'rita');
        await settle(course, 'draw');
        await waitFor(() => root.querySelector('[data-rita-none]'), 10000, 'what Rita says of a table');

        course.open(5);
        await course.perform('process');
        assert.equal(shell.store.get().mode, 'bearbeta');
        await settle(course, 'process');
        assert.ok((await datasets.columns(example.id)).some((c) => c.name === t('course.process.column')), 'column added');
        assert.equal((await datasets.columns(example.id)).find((c) => c.name === t('course.process.column')).type, 'number', 'as by hand: a decimal number, sorted and summed as one (J153)');
        for (const lang of ['sv', 'en']) for (const c of (await datasets.columns(example.id)).filter((x) => x.name !== t('course.process.column'))) assert.ok(i18n.tIn(lang, 'course.import.done').includes(c.name), `${lang}: the first step names ${c.name}`);

        course.open(6);
        assert.equal(course.step, 'check');
        await course.tick();
        assert.ok(!course.isDone('check'), 'the check is not done before there is a rule');
        await course.perform('check');
        assert.equal(shell.store.get().mode, 'kontrollera');
        await settle(course, 'check');
        await course.perform('check');
        assert.equal((await datasets.get(example.id)).rules.length, 1, 'one rule, also when asked twice');
        await waitFor(() => { const card = root.querySelector('.dm-center [data-kontrollera-own]'); return card && card.getAttribute('data-kontrollera-own-rules') === '1'; }, 10000, 'the rule tried in Kontrollera');
        assert.equal(root.querySelector('.dm-center [data-kontrollera-own]').getAttribute('data-kontrollera-own-broken'), '0', 'the rule is met');

        course.open(7);
        await course.perform('sql');
        assert.equal(shell.store.get().mode, 'analysera');
        await waitFor(() => { const r = shell.store.get().lastRun; return r && r.lang === 'sql'; }, 10000, 'SQL run');
        await settle(course, 'sql');
        await waitFor(() => root.querySelector('.dm-center dm-table'), 5000, 'SQL result table');
        const counties = await D.require('data/query').select(example.id, 'select count(distinct lan) as n from data', { limit: 10 });
        assert.equal(Number(counties.values[0][0]), 21, 'the query groups 21 counties');

        // Highlight: in Analysera the R step needs no mode button; elsewhere the mode button is marked.
        course.open(8);
        shell.activate('hantera');
        await course.tick();
        assert.ok(root.querySelector('.dm-mode-btn[data-mode="analysera"]').classList.contains('dm-course-target'), 'Analysera highlighted');

        course.open(9);
        await course.perform('viz');
        assert.equal(shell.store.get().mode, 'visualisera');
        await settle(course, 'viz');
        const made = await charts.list(example.id);
        assert.equal(made.length, 1);
        assert.equal(made[0].vega.type, 'barh');
        assert.equal(made[0].vega.state.x.field, 'lan');

        course.open(10);
        await course.perform('export');
        assert.equal(shell.store.get().mode, 'exportera');
        await course.tick();
        assert.ok(!course.isDone('export'), 'export not done before a file is exported');
        shell.store.set({ lastExport: { at: Date.now() } });
        await settle(course, 'export');

        course.open(11);
        await course.perform('share');
        assert.equal(shell.store.get().mode, 'dela');
        await settle(course, 'share');

        course.open(2);
        await course.perform('manage');
        await settle(course, 'manage');
        course.close();
      });
      return 'ok';
    } finally {
      for (const d of await datasets.list()) {
        if (before.has(d.id)) continue;
        for (const c of await charts.list(d.id)) await charts.remove(c.id);
        await datasets.remove(d.id);
      }
      for (const el of Array.from(document.querySelectorAll('.dm-floating'))) el.remove();
      root.remove();
    }
  }, 90000);

  test('course: the check step is done by the person the way the task says', async (assert) => {
    const datasets = D.require('data/datasets');
    const before = new Set((await datasets.list()).map((d) => d.id));
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      await withSavedState({ status: 'closed', step: 0 }, async () => {
        const shell = await D.require('app').start(root);
        const course = shell.course;
        course.open(6);
        await course.perform('import');
        await shell.activate('kontrollera');
        await waitFor(() => root.querySelector('[data-kontrollera-own-open]'), 10000, 'the button Regler');
        root.querySelector('[data-kontrollera-own-open]').click();
        const inDialog = (sel, text) => Array.from(document.querySelectorAll('dialog[open] ' + sel)).find((el) => el.getAttribute('label') === text);
        await waitFor(() => inDialog('dm-select', t('rules.type')), 10000, 'the dialog');
        const type = inDialog('dm-select', t('rules.type'));
        type.value = 'unique'; type.dispatchEvent(new Event('change'));
        await waitFor(() => inDialog('dm-button', t('rules.add')), 5000, t('rules.add'));
        inDialog('dm-button', t('rules.add')).querySelector('button').click();
        await settle(course, 'check');
        await waitFor(() => inDialog('dm-button', t('common.close')), 5000, t('common.close'));
        inDialog('dm-button', t('common.close')).querySelector('button').click();
        await waitFor(() => { const card = root.querySelector('[data-kontrollera-own]'); return card && card.getAttribute('data-kontrollera-own-rules') === '1'; }, 10000, 'the rule on the card');
        course.close();
      });
      return 'ok';
    } finally {
      for (const d of await datasets.list()) if (!before.has(d.id)) await datasets.remove(d.id);
      for (const el of Array.from(document.querySelectorAll('.dm-floating'))) el.remove();
      root.remove();
    }
  }, 60000);

  test('course: every step that points at a control finds it, in sight, in its mode, or the button that opens the panel it lies in', async (assert) => {
    const datasets = D.require('data/datasets');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const ds = await datasets.create({ name: 'Kursens tabell', columns: [{ name: 'namn', type: 'text' }], rows: [['a'], ['b']] });
    try {
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id });
      const steps = courseMod.STEPS.filter((s) => s.target);
      for (const step of steps) {
        await shell.activate(step.mode);
        await waitFor(() => courseMod.pointsAt(step.target, root).some((el) => el.getClientRects().length > 0), 10000, `${step.id}: ${step.target} in ${step.mode}`);
      }
      assert.ok(steps.length >= 5, steps.map((s) => s.id).join(', '));
      return steps.length + ' steps';
    } finally { root.remove(); await datasets.remove(ds.id); }
  }, 60000);
})();
