// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the model view's head, bar and inspector (F585 d, F586 a, B-150, B-151): the head has only the name, its count and the
 * tabs 3D, 2D, Tabell and Struktur; the view bar has the modelling tools at its start (no Modellera), the navigation in the middle
 * and the menus Visa, Granska and Data at its end, each a menu over the real buttons, which keep their hooks, states and tips; the
 * inspector has Fråga AI on top and the folding sections Visning och filter (Färga efter by status, class and the rest with a
 * legend), Modellen, Klass och egenskaper and Detaljnivå och geometri; Ritningar into Visualisera; Ändringar with steps; and the
 * menus' actions in the command palette. Own test data (tests/fixtures/ifc-fixture.js).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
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
   * The head's four tabs each whole and on top where they stand, nothing else in it but the title (F586 a), and a title that ends in
   * an ellipsis without its count and with the whole name as its tip (B-144). @param {any} assert @param {HTMLElement} head
   * @param {string} name
   */
  function checkTabs(assert, head, name) {
    const tabs = Array.from(head.querySelectorAll('[role="tab"]'));
    assert.deepEqual(tabs.map((x) => x.textContent.trim()), [t('bearbeta.tab.model'), t('model.tab.2d'), t('bearbeta.tab.table'), t('model.structure.tab')], 'the tabs 3D, 2D, Tabell and Struktur');
    const hr = head.getBoundingClientRect();
    for (const tab of tabs) {
      const r = tab.getBoundingClientRect();
      assert.ok(r.width > 20 && r.left >= hr.left - 0.5 && r.right <= hr.right + 0.5, 'a tab inside the head: ' + tab.textContent);
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      assert.ok(hit && hit.closest('[role="tab"]') === tab, `the tab ${tab.textContent} seen, not covered (${hit && hit.tagName} at ${innerWidth} px)`);
    }
    assert.equal(head.querySelectorAll('dm-button, dm-menu-button, dm-select, dm-input').length, 0, 'no buttons, menus or fields in the head');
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
      shell.activate('bearbeta');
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
        assert.ok(el.hasAttribute('icon-only') && b.getAttribute('aria-label') && (b.getAttribute('data-tip') || b.getAttribute('title')), 'a symbol with a name and a tip: ' + (b.getAttribute('aria-label') || el.outerHTML.slice(0, 80)));
      }
      assert.ok(bar.scrollWidth <= bar.clientWidth + 1, `the bar fits: ${bar.scrollWidth} of ${bar.clientWidth} at ${innerWidth} px`);
      // Below 760 px every target in the bar is 44 px (CLAUDE.md, the narrow layouts).
      if (innerWidth < 760) for (const el of shown) assert.ok(el.getBoundingClientRect().height >= 44 - 0.5, 'a touch target of 44 px: ' + el.tagName + ' ' + el.getBoundingClientRect().height);
      for (const g of ['view', 'review', 'data']) assert.ok(root.querySelector(`[data-model-group="${g}"] button`).getAttribute('data-tip'), g + ' has a tip');
      // The inspector: Fråga AI on top, then the sections; Färga efter and the filters in Visning och filter (F585 d, B-150).
      const right = /** @type {HTMLElement} */ (root.querySelector('.dm-right') || root);
      await waitFor(() => right.querySelector('[data-model-inspector-section="element"]'), 5000, 'the sections');
      assert.ok(right.querySelector('[data-model-ai-row]') && right.querySelector('[data-model-ai-row]') === right.querySelector('[data-model-ai-row], [data-model-inspector-section]'), 'Fråga AI first');
      assert.deepEqual(Array.from(right.querySelectorAll('[data-model-inspector-section]')).map((x) => x.getAttribute('data-model-inspector-section')).slice(0, 3), ['view', 'model', 'element'], 'Visning och filter, Modellen, Klass och egenskaper');
      const controls = /** @type {HTMLElement} */ (right.querySelector('[data-model-inspector-section="view"] [data-model-controls]'));
      assert.ok(controls && controls.firstElementChild && controls.firstElementChild.hasAttribute('data-model-color'), 'Färga efter first among the filters');
      // No running text between the sections (B-151): the inspector's own paragraphs stand inside a section.
      const loose = Array.from(right.querySelectorAll(':scope > p, :scope > .dm-help'));
      assert.equal(loose.length, 0, 'no text between the sections: ' + loose.map((x) => x.textContent).join(' | '));
      // Visa: the toggles as ticked items with tips; a press goes to the real button.
      let menu = await openGroup(root, 'view');
      const ids = (m) => Array.from(m.querySelectorAll('[data-menu-item]')).map((x) => x.getAttribute('data-menu-item'));
      assert.deepEqual(ids(menu), ['zoom-marked', 'section', 'isolate', 'ghost', 'site', 'ortho', 'nav-orbit', 'nav-walk', 'nav-fly', 'loose'], 'Visa');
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
      // Data: Kalkylark's own items in its place, between separators, and Ritningar.
      menu = await openGroup(root, 'data');
      assert.ok(!ids(menu).includes('ai'), 'Fråga AI is the inspector\'s (B-150)');
      for (const x of ['place', 'phases', 'underlays', 'classify', 'selection', 'model-sheet-export', 'model-sheet-export-csv', 'model-sheet-import', 'chart', 'drawings', 'actions']) assert.ok(ids(menu).includes(x), 'Data has ' + x + ': ' + ids(menu).join(', '));
      assert.ok(menu.querySelectorAll('.dm-menu-sep').length >= 2, 'Kalkylark between separators');
      closeMenu();
      // Färg efter: by class, by status, and none, each with its legend in the inspector.
      const color = /** @type {any} */ (root.querySelector('[data-model-color]'));
      assert.deepEqual(color.options.map((o) => o.value).slice(0, 6), ['', 'status', 'class', 'storey', 'material', 'classification'], 'the colour modes');
      color.value = 'class'; color.dispatchEvent(new Event('change'));
      const classes = await waitFor(() => root.querySelector('[data-model-color-legend="class"] [data-model-color-value="IfcWall"]'), 8000, 'the legend by class');
      assert.ok(/IfcWall \(\d+\)/.test(classes.textContent), 'a value and its count: ' + classes.textContent);
      color.value = 'status'; color.dispatchEvent(new Event('change'));
      await waitFor(() => root.querySelector('[data-model-color-legend="status"] [data-model-status="NEW"]') && root.querySelector('[data-model-status="EXISTING"]'), 8000, 'the legend by status');
      assert.ok(root.querySelector('[data-model-status="NEW"]').textContent.includes(t('model.status.NEW')), 'the status in words');
      color.value = ''; color.dispatchEvent(new Event('change'));
      await waitFor(() => !root.querySelector('[data-model-color-legend]'), 5000, 'no legend without colours');
      // Ritningar: the model's drawings in Visualisera, one press away.
      menu = await openGroup(root, 'data');
      /** @type {HTMLElement} */ (menu.querySelector('[data-menu-item="drawings"]')).click();
      await waitFor(() => shell.store.get().mode === 'visualisera', 5000, 'Visualisera');
      const shownAs = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-viz-layout [data-model-view]'), 15000, 'the model picture with its choice of view'));
      assert.equal(shownAs.value, 'drawings', 'the drawings shown');
      assert.ok(!shell.store.get().openModelDrawings, 'the request taken');
      return 'ok';
    } finally {
      closeMenu();
      root.remove();
      if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {});
    }
  }, 180000);

  test('model head: the four tabs whole with a long title, the title cut short before the head takes two rows', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    let meta = null;
    const name = 'Ett bostadshus i trä med ett mycket långt namn, arkitektur (IFC4, 11 MB)';
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      meta = await theModel(name);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset');
      shell.store.set({ selectedId: meta.id });
      shell.activate('bearbeta');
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
      return 'ok';
    } finally {
      root.remove();
      if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {});
    }
  }, 120000);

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
      shell.activate('bearbeta');
      const card = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('.dm-right [data-changes-panel] [data-ai-changes] li'), 20000, 'the card Ändringar with its step')).closest('[data-changes-panel]');
      const heading = /** @type {HTMLElement} */ (card.querySelector('[data-changes-heading]'));
      assert.ok((heading.getAttribute('title') || heading.getAttribute('data-tip') || '').includes(t('changes.hint')), 'what Ändringar is, as the heading\'s tip (B-151)');
      assert.ok(!card.textContent.includes(t('changes.hint')) && !card.textContent.includes(t('ai.change.python')), 'no running text in the card');
      const first = /** @type {HTMLElement} */ (root.querySelector('.dm-right [data-model-inspector-section]'));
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
        assert.ok(cmds.some((c) => c.id === 'model-head:data:drawings') && cmds.some((c) => c.id === 'model-tool:wall'), 'the groups beside the tools');
        assert.ok(!cmds.some((c) => c.id.startsWith('model-similar:')), 'no Välj lika before an element is chosen');
        // Välj lika among the actions (B-143, Söka): with a wall chosen, the same class marks every wall.
        const rowid = (await D.require('data/model').rowsOf(meta.id, `select rowid from data where id = ${Number(wall.id)}`))[0].rowid;
        await view.mark(Number(rowid));
        const same = view.commands().find((c) => c.id === 'model-similar:class');
        assert.ok(same, 'Välj lika: Samma klass');
        same.run();
        const walls = (await D.require('data/model').rowsOf(meta.id, "select count(*) as n from data where typ = 'IfcWall'"))[0].n;
        await waitFor(() => view.state.picked.length === Number(walls), 5000, 'every wall marked');
        // Färg efter from the view: the class colours the walls, the legend counts them.
        /** @type {any} */ (right.querySelector('[data-model-color]')).value = 'storey';
        right.querySelector('[data-model-color]').dispatchEvent(new Event('change'));
        await waitFor(() => right.querySelector('[data-model-color-legend="storey"] li'), 8000, 'the legend by storey');
        assert.equal(view.state.colorBy, 'storey', 'the choice kept');
      } finally { view.destroy(); host.remove(); }
      return 'ok';
    } finally {
      root.remove();
      if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {});
    }
  }, 180000);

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
})();
