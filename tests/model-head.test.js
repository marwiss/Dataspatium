// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the model view's head, bar and inspector (F585 d, F586 a, B-150, B-151): the head has only the name, its count and the
 * tabs 3D, 2D, STEP-kod and Tabell; the view bar has the modelling tools at its start (no Modellera), the navigation in the middle
 * and the menus Visa, Granska and Data at its end, each a menu over the real buttons, which keep their hooks, states and tips; the
 * inspector has the folding sections Visning och filter (Färga efter by status, class and the rest with a
 * legend), Modellen and Detaljnivå och geometri with Fråga AI last among them, and what is chosen before them (P-3164); Ritningar into Visualisera; Ändringar with steps; and the
 * menus' actions in the command palette. Own test data (tests/fixtures/ifc-fixture.js).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test, restores } = D.require('tests/harness'); restores('model.inspector', 'ai.section');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition', /** @type {() => string} */ now = () => '') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label + ' ' + now()); await wait(40); }
  }
  const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();
  /** The menu of a group of the head, opened by its button. @param {Element} root @param {string} id */
  async function openGroup(root, id) {
    const open = D.require('ui/menu').current();
    if (open) open.close(false);
    // A press within 250 ms of a menu closing is taken as the press that closed it (ui/menu), as a person's never is.
    await wait(300);
    press(/** @type {Element} */ (root.querySelector(`[data-model-group="${id}"]`)));
    return /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('.dm-menu'), 3000, 'the menu ' + id));
  }
  const closeMenu = () => { const m = D.require('ui/menu').current(); if (m) m.close(false); };
  /**
   * The head's three tabs each whole and on top where they stand, nothing else in it but the title (F586 a), and a title that ends in
   * an ellipsis without its count and with the whole name as its tip (B-144). @param {any} assert @param {HTMLElement} head
   * @param {string} name
   */
  function checkTabs(assert, head, name) {
    const tabs = Array.from(head.querySelectorAll('[role="tab"]'));
    // Struktur is a section of the object panel (B-155), not a tab.
    // Rita has the drawn views only; the code, the graph and the table are Bearbeta's.
    const rita = !!document.querySelector('.dm-mode-btn[data-mode="rita"][aria-current="page"]');
    assert.deepEqual(tabs.map((x) => x.textContent.trim()), [t('bearbeta.tab.model'), t('model.tab.2d'), ...(innerWidth < 1100 ? [] : [t('model.tab.both')]), ...(rita ? [t('object.tab')] : [t('model.tab.step'), t('model.tab.graph'), t('bearbeta.tab.table')])], 'the tabs 3D, 2D, STEP-kod, Graf and Tabell');
    const hr = head.getBoundingClientRect();
    for (const tab of tabs) {
      const r = tab.getBoundingClientRect();
      assert.ok(r.width > 20 && r.left >= hr.left - 0.5 && r.right <= hr.right + 0.5, 'a tab inside the head: ' + tab.textContent);
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      assert.ok(hit && hit.closest('[role="tab"]') === tab, `the tab ${tab.textContent} seen, not covered (${hit && hit.tagName} at ${innerWidth} px)`);
    }
    // The one main action a head may have (B-150): the way to Rita, in 3D and 2D while that mode is on trial.
    const besides = Array.from(head.querySelectorAll('dm-button, dm-menu-button, dm-select, dm-input')).filter((x) => !x.closest('.dm-unseen') && !x.closest('[data-model-drawings-head]'));
    // Ritningar stands beside the tabs (X2), inside the head and seen.
    const ways = head.querySelector('.dm-view-tabs-wrap > [data-model-drawings-head]'); if (ways) { const r = ways.getBoundingClientRect(); assert.ok(r.width > 40 && r.right <= hr.right + 0.5, `Ritningar inside the head at ${innerWidth} px: ${r.left}-${r.right} of ${hr.left}-${hr.right}`); }
    assert.ok(besides.length <= 1 && besides.every((x) => x.hasAttribute('data-model-draw')), 'no menus or fields in the head, and no button but Rita: ' + besides.map((x) => x.outerHTML.slice(0, 80)).join(', '));
    const nameEl = /** @type {HTMLElement} */ (head.querySelector('.dm-view-title .dm-truncate'));
    const badge = /** @type {HTMLElement} */ (head.querySelector('.dm-view-title dm-badge'));
    if (nameEl.scrollWidth > nameEl.clientWidth + 1) assert.ok(badge.hidden && nameEl.getAttribute('data-tip') === name, 'a name cut short: no count, the whole name as its tip');
    else assert.ok(!nameEl.hasAttribute('data-tip'), 'a whole name, no tip');
  }
  /** The model with storeys and status (the fixture's groups), imported. */
  async function theModel(name) {
    return D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2, groups: true }), { format: 'model' }, null, name);
  }

  test('model head: only the name and the tabs; the tools, the navigation and Visa, Granska and Data in the bar, the fields in the inspector, by mouse and keys', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    let meta = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      meta = await theModel('AC20-Huvudhuset (KIT)');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset');
      shell.store.set({ selectedId: meta.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const head = /** @type {HTMLElement} */ (root.querySelector('[data-model-head]'));
      const bar = /** @type {HTMLElement} */ (root.querySelector('dm-view-bar[data-sides]'));
      await wait(300);
      // The bar's parts and their widths, in the log, to see the layout at each width.
      const box = (el) => { const r = el.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; };
      console.log(`DATASPATIUM-LOG: model bar at ${innerWidth}: head ${box(head)}, bar ${box(bar)} (${bar.scrollWidth}/${bar.clientWidth}), ` + Array.from(bar.children).filter((el) => !(/** @type {any} */ (el)).hidden).map((el) => `${el.tagName.toLowerCase()}.${el.className || el.getAttribute('data-view-tool') || ''} ${box(el)}`).join(', '));
      // The head: the title and the four tabs, nothing else (F586 a).
      checkTabs(assert, head, 'AC20-Huvudhuset (KIT)');
      assert.ok(!root.querySelector('[data-model-tools-toggle]') && !root.querySelector('[data-model-view]') && !root.querySelector('[data-model-changes-status]'), 'no Modellera, no Vy, no status of Ändringar');
      // The bar: the tools first, the navigation, the menus last; all symbols with tips, on one line.
      const lead = /** @type {HTMLElement} */ (bar.querySelector('.dm-view-bar-lead'));
      const trail = /** @type {HTMLElement} */ (bar.querySelector('.dm-view-bar-trail'));
      for (const sel of ['[data-model-tools-group="build"]', '[data-model-tools-group="modify"]', '[data-model-tool="measure"]', '[data-model-tools-snapping]', '[data-model-tools-undo]', '[data-model-tools-redo]', '[data-model-tools-storey]']) assert.ok(lead.querySelector(sel), 'the tools have ' + sel);
      assert.deepEqual(Array.from(trail.querySelectorAll(':scope > dm-menu-button')).map((el) => el.getAttribute('data-model-group')), ['view', 'review', 'data'], 'Visa, Granska and Data at the end');
      assert.ok(Array.from(trail.querySelectorAll('[data-model-group-items]')).every((el) => /** @type {any} */ (el).hidden), 'the groups\' buttons out of sight');
      const nav = /** @type {HTMLElement} */ (bar.querySelector('[data-view-tool="select"]'));
      assert.ok(lead.getBoundingClientRect().right <= nav.getBoundingClientRect().left + 0.5 && nav.getBoundingClientRect().right <= trail.getBoundingClientRect().left + 0.5, 'tools, navigation, menus from left to right');
      const shown = Array.from(bar.querySelectorAll(':is(dm-button, dm-menu-button)')).filter((el) => !(/** @type {any} */ (el)).hidden && !el.closest('[hidden]'));
      for (const el of shown) {
        const b = /** @type {HTMLElement} */ (el.querySelector('button'));
        // Lägg till and Ändra say their word where there is room (P-2391); the others are symbols.
        assert.ok((el.hasAttribute('icon-only') || el.hasAttribute('data-word-first')) && b.getAttribute('aria-label') && (b.getAttribute('data-tip') || b.getAttribute('title')), 'a symbol with a name and a tip: ' + (b.getAttribute('aria-label') || el.outerHTML.slice(0, 80)));
      }
      assert.ok(bar.scrollWidth <= bar.clientWidth + 1, `the bar fits: ${bar.scrollWidth} of ${bar.clientWidth} at ${innerWidth} px`);
      // Below 760 px every target in the bar is 44 px (CLAUDE.md, the narrow layouts).
      if (innerWidth < 760) for (const el of shown) assert.ok(el.getBoundingClientRect().height >= 44 - 0.5, 'a touch target of 44 px: ' + el.tagName + ' ' + el.getBoundingClientRect().height);
      for (const g of ['view', 'review', 'data']) assert.ok(root.querySelector(`[data-model-group="${g}"] button`).getAttribute('data-tip'), g + ' has a tip');
      // The inspector: the model's sections with Fråga AI last, then the empty Klass och egenskaper; Färga efter and the filters in Visning och filter (F585 d, B-150).
      const right = /** @type {HTMLElement} */ (root.querySelector('.dm-right') || root);
      await waitFor(() => right.querySelector('[data-model-inspector-section="element"]'), 5000, 'the sections');
      // Fråga AI a section of its own (B-153) after the model's, which it reads (P-3164), its heading the toggle; nothing but sections in the inspector (B-154).
      const aiSection = right.querySelector('dm-collapsible[data-ai-section="model"]');
      assert.ok(aiSection && aiSection.querySelector('summary[data-model-ai-toggle]') && aiSection.nextElementSibling && aiSection.nextElementSibling.getAttribute('data-model-inspector-section') === 'element', 'Fråga AI last among the model\'s, as a section');
      const pane = /** @type {HTMLElement} */ (aiSection.parentElement);
      assert.ok(Array.from(pane.children).every((x) => x.tagName === 'DM-COLLAPSIBLE'), 'only sections: ' + Array.from(pane.children).map((x) => x.tagName).join(' '));
      assert.deepEqual(Array.from(right.querySelectorAll('[data-model-inspector-section]')).map((x) => x.getAttribute('data-model-inspector-section')).slice(0, 2), ['view', 'model'], 'Visning och filter, Modellen first with nothing chosen');
      const controls = /** @type {HTMLElement} */ (right.querySelector('[data-model-inspector-section="view"] [data-model-controls]'));
      assert.ok(controls && controls.firstElementChild && controls.firstElementChild.hasAttribute('data-model-color'), 'Färga efter first among the filters');
      // No running text between the sections (B-151): the inspector's own paragraphs stand inside a section.
      const loose = Array.from(right.querySelectorAll(':scope > p, :scope > .dm-help'));
      assert.equal(loose.length, 0, 'no text between the sections: ' + loose.map((x) => x.textContent).join(' | '));
      // Visa: the toggles as ticked items with tips; a press goes to the real button.
      let menu = await openGroup(root, 'view');
      const ids = (m) => Array.from(m.querySelectorAll('[data-menu-item]')).map((x) => x.getAttribute('data-menu-item'));
      assert.deepEqual(ids(menu), ['zoom-marked', 'section', 'scene', 'views', 'designs', 'isolate', 'ghost', 'site', 'ortho', 'nav-orbit', 'nav-walk', 'nav-fly', 'nav-walls', 'north-project', 'north-map', 'drawings', 'loose'], 'Visa');
      assert.ok(['section', 'isolate', 'ghost', 'site', 'ortho'].map((x) => menu.querySelector(`[data-menu-item="${x}"]`)).every((x) => x.getAttribute('role') === 'menuitemcheckbox' && x.getAttribute('aria-checked') === 'false' && x.getAttribute('data-tip')), 'toggles, off, with tips');
      if (innerWidth < 1100) assert.ok(menu.querySelector('[data-menu-item]').getBoundingClientRect().height >= 44 - 0.5, 'menu items of 44 px');
      /** @type {HTMLElement} */ (menu.querySelector('[data-menu-item="ghost"]')).click();
      await waitFor(() => root.querySelector('[data-model-ghost] button').getAttribute('aria-pressed') === 'true', 3000, 'Genomskinligt on');
      menu = await openGroup(root, 'view');
      assert.equal(menu.querySelector('[data-menu-item="ghost"]').getAttribute('aria-checked'), 'true', 'the item shows it on');
      /** @type {HTMLElement} */ (menu.querySelector('[data-menu-item="ghost"]')).click();
      // The keys: the arrow down opens the group's menu with the focus on its first item, Escape closes it and gives the focus back.
      const viewBtn = /** @type {HTMLElement} */ (root.querySelector('[data-model-group="view"] button'));
      viewBtn.focus();
      viewBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      menu = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('.dm-menu'), 3000, 'the menu by keys'));
      assert.equal(document.activeElement && document.activeElement.getAttribute('data-menu-item'), 'zoom-marked', 'the focus on the first item');
      menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      assert.equal(document.activeElement && document.activeElement.getAttribute('data-menu-item'), 'section', 'the arrow moves');
      menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      assert.ok(!document.querySelector('.dm-menu') && document.activeElement === viewBtn, 'Escape closes and gives the focus back');
      // Granska: Jämför versioner as a toggle that opens its panel; the link to Kontrollera.
      menu = await openGroup(root, 'review');
      assert.ok(['compare', 'control-point', 'kontrollera'].every((x) => ids(menu).includes(x)), 'Granska: ' + ids(menu).join(', '));
      /** @type {HTMLElement} */ (menu.querySelector('[data-menu-item="compare"]')).click();
      await waitFor(() => root.querySelector('[data-model-compare-toggle]').getAttribute('pressed') === 'true', 3000, 'Jämför versioner pressed');
      menu = await openGroup(root, 'review');
      assert.equal(menu.querySelector('[data-menu-item="compare"]').getAttribute('aria-checked'), 'true', 'Jämför versioner open');
      /** @type {HTMLElement} */ (menu.querySelector('[data-menu-item="compare"]')).click();
      await waitFor(() => root.querySelector('[data-model-compare-toggle]').getAttribute('pressed') === 'false', 3000, 'Jämför versioner closed');
      // Data: three headings, and Kalkylark one choice with a menu of its own (X3).
      menu = await openGroup(root, 'data');
      assert.ok(!ids(menu).includes('ai'), 'Fråga AI is the inspector\'s (B-150)');
      for (const x of ['place', 'phases', 'underlays', 'classify', 'selection', 'sheet', 'chart']) assert.ok(ids(menu).includes(x), 'Data has ' + x + ': ' + ids(menu).join(', '));
      assert.deepEqual(Array.from(menu.querySelectorAll('.dm-menu-heading'), (x) => x.textContent), ['plan', 'describe', 'join'].map((x) => t('model.group.data.' + x)), 'the three headings');
      /** @type {HTMLElement} */ (menu.querySelector('[data-menu-item="sheet"]')).click(); menu = /** @type {HTMLElement} */ (await waitFor(() => { const m = /** @type {any} */ (document.querySelector('.dm-menu')); return m && m.querySelector('[data-menu-item="model-sheet-export"]') && m; }, 3000, 'the sheets\' own menu'));
      for (const x of ['model-sheet-export', 'model-sheet-export-csv', 'model-sheet-export-ods', 'model-sheet-import']) assert.ok(ids(menu).includes(x), 'Kalkylark has ' + x);
      closeMenu();
      // Färg efter: by class, by status, and none, each with its legend in the inspector.
      const color = /** @type {any} */ (root.querySelector('[data-model-color]'));
      assert.deepEqual(color.options.map((o) => o.value).slice(0, 8), ['', 'status', 'class', 'storey', 'material', 'classification', 'system', 'approval'], 'the colour modes');
      color.value = 'class'; color.dispatchEvent(new Event('change'));
      const classes = await waitFor(() => root.querySelector('[data-model-color-legend="class"] [data-model-color-value="IfcWall"]'), 8000, 'the legend by class');
      assert.ok(/IfcWall \(\d+\)/.test(classes.textContent), 'a value and its count: ' + classes.textContent);
      color.value = 'status'; color.dispatchEvent(new Event('change'));
      await waitFor(() => root.querySelector('[data-model-color-legend="status"] [data-model-status="NEW"]') && root.querySelector('[data-model-status="EXISTING"]'), 8000, 'the legend by status');
      assert.ok(root.querySelector('[data-model-status="NEW"]').textContent.includes(t('model.status.NEW')), 'the status in words');
      // By a property of the person's own choice (P-916): its values with counts, and a row for those without one.
      color.value = 'property'; color.dispatchEvent(new Event('change'));
      const props = await waitFor(() => { const x = root.querySelector('[data-model-color-property]'); return x && /** @type {any} */ (x).options.length > 1 && x; }, 8000, 'the model\'s properties');
      const one = props.options.find((o) => /\|Status$/.test(o.value)); assert.ok(one && /Status \(\d+\)/.test(one.label), 'the property and how many have it: ' + props.options.map((o) => o.label).join(', '));
      props.value = one.value; props.dispatchEvent(new Event('change'));
      const legend = await waitFor(() => root.querySelector('[data-model-color-legend="property"] [data-model-color-missing]') && root.querySelector('[data-model-color-legend="property"]'), 8000, 'the legend by property');
      assert.ok(/NEW \(\d+\)/.test(legend.textContent) && new RegExp(t('model.color.missing') + ' \\(\\d+\\)').test(legend.textContent), 'the values and those without: ' + legend.textContent);
      assert.equal(color.value, 'property', 'the choice stands');
      color.value = ''; color.dispatchEvent(new Event('change'));
      await waitFor(() => !root.querySelector('[data-model-color-legend]'), 5000, 'no legend without colours');
      // Ritningar: the model's drawings in Visualisera, one press away, in Visa.
      menu = await openGroup(root, 'view');
      /** @type {HTMLElement} */ (menu.querySelector('[data-menu-item="drawings"]')).click();
      await waitFor(() => shell.store.get().mode === 'visualisera', 5000, 'Visualisera');
      const shownAs = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-right .dm-viz-side [data-model-view]'), 15000, 'the model picture with its choice of view'));
      assert.equal(shownAs.value, 'drawings', 'the drawings shown');
      assert.ok(!shell.store.get().openModelDrawings, 'the request taken');
      return 'ok';
    } finally {
      closeMenu();
      root.remove();
      if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {});
    }
  }, 180000);

  test('model head: a mesh is offered nothing that takes an IFC file, and the axis up is chosen in the inspector (G461, G462)', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root); let meta = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      meta = await D.require('io/import').run(new File(['o Skiva\nv 0 0 0\nv 4 0 0\nv 4 3 0\nv 0 3 0\nv 0 0 1\nf 1 2 3 4\nf 1 2 5\n'], 'skiva.obj'), {}, null, 'Skivan');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset');
      shell.store.set({ selectedId: meta.id }); shell.activate('rita');
      await waitFor(() => root.querySelector('[data-model-frame] .dm-model-host canvas'), 60000, 'the mesh in 3D');
      const items = await waitFor(() => root.querySelector('[data-model-place-toggle]'), 10000, 'the menu Data');
      assert.ok(items, 'Placera is there');
      for (const id of ['phases', 'schedule4d', 'costs5d', 'logbook', 'basis', 'photos']) assert.ok(!root.querySelector(`[data-menu-id="${id}"]`), id + ' is not offered');
      const up = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-mesh-up]'), 10000, 'the axis up'));
      assert.equal(up.value, 'y', 'as an OBJ is read');
      up.value = 'z'; up.dispatchEvent(new Event('change'));
      const datasets = D.require('data/datasets');
      await waitFor(async () => (await datasets.ensureOpen(meta.id)).meta.model.up === 'z', 20000, 'turned');
      await waitFor(() => { const x = /** @type {any} */ (root.querySelector('[data-model-mesh-up]')); return x && x.value === 'z' && root.querySelector('[data-model-frame] .dm-model-host canvas'); }, 20000, 'drawn anew and said');
      assert.equal((await D.require('data/datasets').ensureOpen(meta.id)).meta.model.up, 'z');
    } finally {
      root.remove(); D.require('viz/model-draw').clearCache();
      if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {});
    }
    return 'ok';
  }, 120000);

  test('model head: the four tabs whole with a long title, the title cut short before the head takes two rows', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    let meta = null;
    // Longer than the head is wide also where the tabs have a row of their own (a narrow head with the main action Rita).
    const name = 'Ett bostadshus i trä med ett mycket långt namn, arkitektur och konstruktion för bygglov, relationshandling (IFC4, 11 MB)';
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      meta = await theModel(name);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset');
      shell.store.set({ selectedId: meta.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const head = /** @type {HTMLElement} */ (root.querySelector('[data-model-head]'));
      await wait(300);
      checkTabs(assert, head, name);
      const nameEl = /** @type {HTMLElement} */ (head.querySelector('.dm-view-title .dm-truncate'));
      assert.ok(nameEl.scrollWidth > nameEl.clientWidth + 1, 'the long name cut short');
      const title = head.querySelector('.dm-view-title').getBoundingClientRect();
      const tabs = head.querySelector('.dm-view-tabs-wrap').getBoundingClientRect();
      // At 1400 px with both panels the title keeps its row with the tabs (the view keeps its height); narrower it has a row of its own.
      if (innerWidth >= 1400) assert.ok(Math.abs(title.top + title.height / 2 - (tabs.top + tabs.height / 2)) < 4, 'one row at ' + innerWidth);
      assert.ok(title.width >= 100, 'the title keeps some room: ' + Math.round(title.width));
      // In Bearbeta too, with two views more, Ritningar beside them and Rita at the end.
      shell.activate('bearbeta'); const draw = await waitFor(() => root.querySelector('[data-model-head] [data-model-draw]'), 30000, 'Rita in the head'); await wait(300); const whole = root.querySelector('[data-model-head]'); checkTabs(assert, whole, name);
      const r = draw.getBoundingClientRect(); const row = whole.querySelector('.dm-view-title').getBoundingClientRect(); if (innerWidth >= 1400) assert.ok(Math.abs(r.top + r.height / 2 - (row.top + row.height / 2)) < 4, `Rita on the row of the name: ${r.top} and ${row.top}, the head ${whole.getBoundingClientRect().height} px`);
      return 'ok';
    } finally {
      root.remove();
      if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {});
    }
  }, 120000);

  test('model head: what is chosen has the inspector\'s first sections, the model\'s come after it and Fråga AI last, in Rita and in Bearbeta (P-3164)', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:700px; z-index:9000; background:white;'; document.body.appendChild(root);
    const folds = D.require('ui/tree').asAtFirst(); let meta = null;
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); meta = await theModel('Ordningshuset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset'); const right = /** @type {HTMLElement} */ (root.querySelector('.dm-right'));
      const walls = (await D.require('data/model').rowsOf(meta.id, "select id from data where typ = 'IfcWall' order by id limit 2")).map((r) => Number(r.id));
      const names = () => Array.from(right.querySelectorAll('[data-model-inspector-section], [data-ai-section]')).map((x) => x.getAttribute('data-model-inspector-section') || 'ai'); const part = (/** @type {string} */ id) => /** @type {any} */ (right.querySelector(`[data-model-inspector-section="${id}"]`));
      const OF_MODEL = ['line-strip', 'view', 'model', 'figures', 'details-alignments', 'analysis', 'georef', 'heavy', 'detail', 'ai']; const said = [];
      for (const mode of ['rita', 'bearbeta']) {
        if (mode === 'rita') {
          shell.store.set({ selectedId: meta.id }); await shell.activate('rita'); await waitFor(() => root.querySelector('.dm-model-host dm-viewcube') && names().includes('heavy'), 30000, 'the model');
          const free = names(); assert.ok(free[0] === 'view' && free.at(-1) === 'element' && free.at(-2) === 'ai', 'nothing chosen, the model first: ' + free.join(', '));
        }
        await shell.activate('hantera'); shell.store.set({ selectedId: meta.id, openElement: { datasetId: meta.id, id: walls[0] } }); await shell.activate(mode);
        await waitFor(() => names()[0] === 'element' && part('shape') && names().includes('heavy'), 30000, 'the wall first in ' + mode, () => names().join(', ')); const got = names(); const from = got.findIndex((x) => OF_MODEL.includes(x));
        assert.ok(from > 2 && got.slice(from).every((x) => OF_MODEL.includes(x)) && got.at(-1) === 'ai' && got.includes('model') && got.includes('view'), mode + ': ' + got.join(', '));
        shell.showInspector(); // a drawer in a narrow window
        // What is seen, pressed with Tab and read aloud has one order. A section that has nothing to say of this wall is not drawn.
        const heads = Array.from(/** @type {Element} */ (/** @type {Element} */ (right.querySelector('[data-ai-section]')).parentElement).querySelectorAll(':scope > dm-collapsible > details > summary')).filter((x) => x.getClientRects().length); const tops = heads.map((x) => x.getBoundingClientRect().top);
        assert.ok(tops.length > 5 && tops.every((y, i) => !i || y > tops[i - 1]) && heads.every((x) => { /** @type {HTMLElement} */ (x).focus(); return document.activeElement === x; }), `the same order to the eye and the keyboard: ${tops.map(Math.round).join(', ')}`); said.push(mode + ': ' + got.join(' '));
      }
      // Fråga AI opened from its heading at the end comes into sight.
      /** @type {HTMLElement} */ (right.querySelector('summary[data-model-ai-toggle]')).click(); const panel = await waitFor(() => right.querySelector('[data-ai-section] [data-ai-panel]'), 30000, 'the panel Fråga AI'); await wait(200);
      const a = panel.getBoundingClientRect(); const b = right.getBoundingClientRect(); assert.ok(a.top < b.bottom - 100 && a.top >= b.top - 1, `the panel is seen: ${a.top} in ${b.top}-${b.bottom}`);
      // Read far down, another wall chosen shows its own sections; what was folded stays folded.
      await shell.activate('hantera'); const view = D.require('ui/bearbeta/model-view').create(shell.ctx, { onTable() {} }); const host = document.createElement('div'); host.style.cssText = 'position:absolute; left:-10000px; width:1000px;'; document.body.append(host);
      const center = document.createElement('div'); center.style.height = '500px'; const pane = document.createElement('div'); pane.style.cssText = 'height:200px; overflow:auto;'; host.append(center, pane);
      try {
        await view.render(shell.store.get().datasets.find((d) => d.id === meta.id), { center, right: pane }); const rows = await D.require('data/model').rowsOf(meta.id, `select rowid, id from data where id in (${walls.join(', ')}) order by id`); const own = () => /** @type {any} */ (pane.querySelector('[data-model-inspector-section="model"]'));
        const choose = async (/** @type {any} */ r) => { await view.mark(Number(r.rowid)); await waitFor(() => pane.getAttribute('data-item') === `${meta.id}|${r.id}` && pane.querySelector('[data-model-inspector-section="shape"]'), 15000, 'the wall ' + r.id); };
        await choose(rows[0]); assert.ok(own().open, 'Modellen open at first'); own().querySelector('summary').click(); await waitFor(() => !own().open, 3000, 'Modellen folded');
        pane.scrollTop = pane.scrollHeight; assert.ok(pane.scrollTop > 50, 'the panel is longer than its place'); await choose(rows[1]); await waitFor(() => pane.scrollTop === 0, 3000, 'the other wall\'s sections in sight', () => String(pane.scrollTop)); assert.ok(!own().open, 'Modellen is folded still');
      } finally { view.destroy(); host.remove(); }
      return said.join('; ');
    } finally { folds(); root.remove(); if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {}); }
  }, 180000);

  test('model head: steps handed over show Ändringar on top of the inspector with its words as a tip, and the menus are commands', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    let meta = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      meta = await theModel('Ändringshuset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset');
      const wall = (await D.require('data/model').rowsOf(meta.id, "select id from data where typ = 'IfcWall' order by id limit 1"))[0];
      // Steps handed over as other modes hand theirs (Analysera, Kontrollera, Visualisera).
      shell.store.set({ selectedId: meta.id, openModelAi: { datasetId: meta.id, mode: 'change', steps: [{ tool: 'set_status', args: { ids: [Number(wall.id)], status: 'NEW' } }] } });
      shell.activate('rita');
      const card = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('.dm-right [data-changes-panel] [data-ai-changes] li'), 20000, 'the card Ändringar with its step')).closest('[data-changes-panel]');
      // Ändringar a section (B-154): its heading, its count of steps, and what it is as the heading's tip (B-151).
      const changes = /** @type {HTMLElement} */ (card.closest('dm-collapsible[data-model-inspector-section="changes"]'));
      const heading = /** @type {HTMLElement} */ (changes && changes.querySelector('summary[data-changes-heading]'));
      assert.ok(heading && heading.textContent.includes(t('changes.title')) && changes.getAttribute('count') === '1', 'the section Ändringar with its step counted');
      assert.ok((heading.getAttribute('title') || heading.getAttribute('data-tip') || '').includes(t('changes.hint')), 'what Ändringar is, as the heading\'s tip (B-151)');
      assert.ok(!card.textContent.includes(t('changes.hint')) && !card.textContent.includes(t('ai.change.python')), 'no running text in the card');
      const first = /** @type {HTMLElement} */ (root.querySelector('.dm-right [data-model-inspector-section="view"]'));
      assert.ok(card.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING, 'Ändringar over the sections');
      // The groups' actions are commands of the palette (G9), "Visa: Snitt".
      const view = D.require('ui/bearbeta/model-view').create(shell.ctx, { onTable() {} });
      const host = document.createElement('div');
      host.style.cssText = 'position:absolute; left:-10000px; width:1000px; height:800px;';
      const center = document.createElement('div'); center.style.height = '700px';
      const right = document.createElement('div');
      host.append(center, right);
      document.body.appendChild(host);
      try {
        await view.render(shell.store.get().datasets.find((d) => d.id === meta.id), { center, right });
        const cmds = view.commands();
        const section = cmds.find((c) => c.id === 'model-head:view:section');
        assert.ok(section && section.label === t('model.head.palette', { group: t('model.group.view'), action: t('model.section') }), 'Visa: Snitt');
        assert.ok(cmds.some((c) => c.id === 'model-head:view:drawings') && cmds.some((c) => c.id === 'model-tool:wall'), 'the groups beside the tools');
        assert.ok(cmds.filter((c) => c.id.startsWith('model-similar:')).every((c) => c.off === t('palette.off.element')) && cmds.some((c) => c.id === 'model-similar:class'), 'Välj lika says that an element is to be marked first (P-915)');
        assert.ok(!section.off && cmds.every((c) => c.off || typeof c.run === 'function'), 'what can be used has nothing in its way');
        // Välj lika among the actions (B-143, Söka): with a wall chosen, the same class marks every wall.
        const rowid = (await D.require('data/model').rowsOf(meta.id, `select rowid from data where id = ${Number(wall.id)}`))[0].rowid;
        await view.mark(Number(rowid));
        const same = view.commands().find((c) => c.id === 'model-similar:class');
        assert.ok(same && !same.off, 'Välj lika: Samma klass');
        same.run();
        const walls = (await D.require('data/model').rowsOf(meta.id, "select count(*) as n from data where typ = 'IfcWall'"))[0].n;
        await waitFor(() => view.state.picked.length === Number(walls), 5000, 'every wall marked');
        // Färg efter from the view: the class colours the walls, the legend counts them.
        /** @type {any} */ (right.querySelector('[data-model-color]')).value = 'storey';
        right.querySelector('[data-model-color]').dispatchEvent(new Event('change'));
        // It has failed now and then without a known cause: the message says how far the choice came (state, legend read, legend drawn).
        try { await waitFor(() => right.querySelector('[data-model-color-legend="storey"] li'), 8000, 'the legend by storey'); } catch (e) {
          const log = Array.from(root.querySelectorAll('li[data-kind="error"]')).map((x) => x.textContent).slice(-3);
          throw new Error(e.message + ' ' + JSON.stringify({ colorBy: view.state.colorBy, read: view.state.colorLegend.length, drawn: !!right.querySelector('[data-model-color-legend]'), selects: right.querySelectorAll('[data-model-color]').length, canvas: !!center.querySelector('canvas'), log }));
        }
        assert.equal(view.state.colorBy, 'storey', 'the choice kept');
      } finally { view.destroy(); host.remove(); }
      return 'ok';
    } finally {
      root.remove();
      if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {});
    }
  }, 180000);

  test('model head: Ny våning without a tool loads the steps\' part, so the first Lägg till is a step, not "still loading"', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    let meta = null;
    const realHas = D.has; const realEnsure = D.ensure;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      meta = await theModel('Våningshuset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset');
      shell.store.set({ selectedId: meta.id });
      shell.activate('rita');
      const menu = /** @type {any} */ (await waitFor(() => document.querySelector('[data-model-tools-storey]'), 30000, 'the storey menu'));
      // As on a first visit: the AI's group not yet loaded. Opening the form must start loading it (k1 through the interface).
      const asked = [];
      D.has = (name) => (name === 'ui/bearbeta/ai-panel' ? false : realHas.call(D, name));
      D.ensure = (groups, ...rest) => { asked.push(...groups); return realEnsure.call(D, groups, ...rest); };
      const item = menu.items().find((x) => x.id === 'new');
      item.onSelect();
      D.has = realHas; D.ensure = realEnsure;
      assert.ok(asked.includes('ai'), 'Ny våning asks for the AI\'s group');
      const form = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('[data-model-tools-storey-form]'), 5000, 'the form'));
      const name = /** @type {any} */ (form.querySelector('[data-model-tools-storey-name]'));
      name.value = 'Vind'; name.dispatchEvent(new Event('change'));
      const elev = /** @type {any} */ (form.querySelector('[data-model-tools-storey-elevation]'));
      elev.value = '6'; elev.dispatchEvent(new Event('change'));
      await waitFor(() => realHas.call(D, 'ui/bearbeta/ai-panel'), 20000, 'the AI\'s group');
      press(/** @type {Element} */ (form.querySelector('[data-model-tools-storey-add]')));
      await waitFor(() => root.querySelector('.dm-right [data-changes-panel] [data-ai-changes] li'), 10000, 'the step in Ändringar');
      assert.ok(!root.textContent.includes(t('model.edit.loading')), 'no "still loading"');
      return 'ok';
    } finally {
      D.has = realHas; D.ensure = realEnsure;
      root.remove();
      if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {});
    }
  }, 120000);

  test('model head: Egenskapsmallar opened before the steps\' part has come is drawn once it has (K2 through the interface)', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    let meta = null;
    const realHas = D.has;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      meta = await theModel('Mallhuset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset');
      shell.store.set({ selectedId: meta.id });
      shell.activate('rita');
      const toggle = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('[data-model-tools-templates-toggle]'), 30000, 'Egenskapsmallar'));
      // As on a first visit: neither the AI's group nor the templates' panel here when the button is pressed.
      const late = ['ui/bearbeta/ai-panel', 'ui/bearbeta/pset-template-panel'];
      D.has = (name) => (late.includes(name) ? false : realHas.call(D, name));
      press(toggle);
      assert.ok(!root.querySelector('[data-pset-template-make]'), 'not drawn while its part is missing');
      D.has = realHas;
      await waitFor(() => root.querySelector('[data-pset-template-make]'), 20000, 'the templates\' panel once the part has come');
      return 'ok';
    } finally {
      D.has = realHas;
      root.remove();
      if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {});
    }
  }, 120000);

  test('model head: Färg efter groups values by count in the palette and the rest together', async (assert) => {
    const status = await D.ensure(['bearbeta'], () => D.require('data/model-status'));
    const tk = D.require('viz/theme').tokens();
    const pairs = [];
    let id = 1;
    // Ten values, the first most common: the palette's colours but the last for the seven most common, the rest together.
    for (let v = 0; v < 10; v++) for (let k = 0; k < 10 - v; k++) pairs.push([id++, 'V' + v]);
    pairs.push([id++, ''], [id++, null]);
    const out = status.groupsByValue(pairs);
    assert.equal(out.groups.length, tk.palette.length, 'as many groups as colours');
    assert.deepEqual(out.legend.slice(0, 3).map((l) => [l.value, l.n]), [['V0', 10], ['V1', 9], ['V2', 8]], 'the most common first');
    const rest = out.legend[out.legend.length - 1];
    assert.ok(rest.other && rest.value === '3' && rest.n === 3 + 2 + 1, 'the rest together: ' + JSON.stringify(rest));
    assert.equal(out.groups[out.groups.length - 1].color, tk.palette[tk.palette.length - 1], 'in the palette\'s last colour');
    assert.ok(out.groups.every((g) => tk.palette.includes(g.color)), 'only the palette');
    assert.equal(status.groupsByValue([[1, 'A'], [2, 'B']]).groups.length, 2, 'few values, no rest');
  });

  test('model head: Hantera\'s card Typer opens the model in Bearbeta with Typer shown in the inspector (B-143)', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    let meta = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      meta = await theModel('Typhuset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset');
      shell.store.set({ selectedId: meta.id });
      shell.activate('hantera');
      const open = await waitFor(() => root.querySelector('[data-card="types"] [data-hantera-types]'), 8000, 'the card Typer');
      /** @type {HTMLElement} */ (open.querySelector('button') || open).click();
      await waitFor(() => shell.store.get().mode === 'rita', 5000, 'Rita');
      await waitFor(() => root.querySelector('.dm-right [data-type-library]'), 20000, 'Typer in the inspector');
      assert.equal(shell.store.get().openModelTypes, null, 'the wish is taken once');
      return 'ok';
    } finally {
      root.remove();
      if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {});
    }
  }, 60000);
})();
