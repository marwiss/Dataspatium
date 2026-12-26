// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of STEP-kod, the model file's records in the model view (B-183, F611 a, ui/bearbeta/step-view and data/step-text): the tab
 * beside 3D, 2D and Tabell for an IFC model (none for a drawing), its tools in the view bar in place of the modelling tools; a click
 * on a #reference goes to that record and Tillbaka (the button, Alt+Vänsterpil) comes back; the choice follows both ways (an element
 * marked in the table is scrolled to and marked, a click on an element's line chooses it in the model view, a click on another
 * record's line chooses nothing there); the change colours; the search; Bara markeringen med grannar shows exactly the chosen record,
 * the records it refers to and those that refer to it; and a file of 50 000 lines opens in slices without holding the page. Own test
 * data (tests/fixtures/ifc-fixture.js and a file made here).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const model = D.require('data/model');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      return await fn(shell, root);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }
  let ds = null;
  async function house() {
    if (!ds) ds = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'STEP-kod-hus');
    return ds;
  }
  const byName = async (name) => (await model.rowsOf(ds.id, `select rowid, * from data where namn = '${name}'`))[0];
  /** The background classes of a line in the editor. @param {any} cm @param {number} line */
  const classes = (cm, line) => String(cm.lineInfo(line).bgClass || '');
  /** A press of the mouse on a place in the editor, as a person's. @param {any} cm @param {number} line @param {number} ch */
  function press(cm, line, ch) {
    const at = cm.charCoords({ line, ch }, 'window');
    const x = at.left + 1; const y = (at.top + at.bottom) / 2;
    const target = cm.getWrapperElement().querySelector('.CodeMirror-scroll');
    for (const type of ['mousedown', 'mouseup']) target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, view: window }));
  }
  /** The line of a record in the editor's text. @param {any} cm @param {number} id */
  function lineOfId(cm, id) {
    for (let l = 0; l < cm.lineCount(); l++) if (cm.getLine(l).startsWith('#' + id + '=')) return l;
    return -1;
  }

  /** The bar in a phone's width (366 px of 390): what stands past its edge, what is hidden, and what Fler alternativ holds. @param {any} bar */
  async function phoneBar(bar) {
    const was = bar.style.cssText;
    bar.style.cssText = 'flex: none; width: 366px; max-width: 366px;';
    await wait(150);
    const right = bar.getBoundingClientRect().right;
    const tools = /** @type {any[]} */ (Array.from(bar.querySelectorAll('.dm-view-bar-lead :is(dm-button, dm-menu-button, dm-input, dm-select), .dm-view-bar-trail > :is(dm-button, dm-menu-button), :scope > :is(dm-button, dm-menu-button)')));
    const name = (el) => el.getAttribute('label') || el.getAttribute('aria-label') || '';
    const seen = tools.filter((el) => el.getClientRects().length);
    const search = bar.querySelector('[data-bar-slim]').getBoundingClientRect();
    const out = { all: tools.map(name), over: bar.scrollWidth - bar.clientWidth, outside: seen.filter((el) => el.getBoundingClientRect().right > right + 0.5).map(name),
      hidden: tools.filter((el) => el.hidden && el.tagName === 'DM-BUTTON' && el.hasAttribute('data-bar-overflow')).map(name), menu: bar._more.items().map((x) => x.label), search: search.width };
    bar.style.cssText = was;
    await wait(150);
    return out;
  }

  test('step view: the tab STEP-kod beside 3D, 2D and Tabell for an IFC model, its tools in the bar, none for a drawing', async (assert) => {
    await house();
    assert.equal(D.require('ui/bearbeta/model-view').subViews({ model: { format: 'dxf' } }), null, 'a drawing has only its own view');
    await withApp(async (shell, root) => {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'dataset');
      shell.store.set({ selectedId: ds.id });
      shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const tabs = /** @type {any} */ (root.querySelector('[data-view-tabs]'));
      assert.deepEqual(tabs.tabs.map((x) => x.id), ['model:3d', 'model:2d', ...(innerWidth < 1100 ? [] : ['model:both']), 'model:step', 'model:graph', 'table'], '3D, 2D, 3D + 2D where there is room, STEP-kod, Graf, Tabell');
      const tab = /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('[data-view-tabs] [role="tab"]')).find((x) => x.textContent.trim() === t('model.tab.step')));
      assert.ok(tab && tab.getAttribute('data-tip'), 'the tab with its tip');
      tab.click();
      const view = /** @type {HTMLElement} */ (await waitFor(() => { const v = root.querySelector('[data-step-view]'); return v && !(/** @type {any} */ (v)).hidden ? v : null; }, 10000, 'STEP-kod shown'));
      const code = /** @type {any} */ (view.querySelector('[data-step-code]'));
      await waitFor(() => code.cm && code.cm.lineCount() > 20 && (/** @type {any} */ (view.querySelector('[data-step-note]'))).hidden, 20000, 'the records read');
      const cm = code.cm;
      const text = new TextDecoder().decode((await model.original(ds.id)).bytes);
      // The fixture writes one statement per line.
      const statements = text.split('\n').filter((x) => x.trim()).length;
      assert.equal(cm.lineCount(), statements, 'one line per statement');
      assert.equal(cm.getLine(0), 'ISO-10303-21;', 'the file from its first line');
      assert.ok(cm.getOption('readOnly') && !cm.getOption('lineWrapping'), 'read-only and unwrapped');
      assert.ok((/** @type {any} */ (root.querySelector('.dm-model-host:not([data-step-view])'))).hidden, 'the 3D view hidden meanwhile');
      const bar = /** @type {HTMLElement} */ (root.querySelector('dm-view-bar'));
      assert.ok(bar.querySelector('[data-step-tools] [data-step-back]') && bar.querySelector('[data-step-search]') && bar.querySelector('[data-step-near]'), 'Tillbaka, the search and Bara markeringen med grannar in the bar');
      assert.ok(!bar.querySelector('[data-model-tools-strip]'), 'not the modelling tools');
      for (const sel of ['[data-step-back]', '[data-step-prev]', '[data-step-next]', '[data-step-near]']) {
        const b = /** @type {HTMLElement} */ (bar.querySelector(sel + ' button'));
        assert.ok(b && b.getAttribute('data-tip') && b.getAttribute('aria-label'), 'a tip and a name: ' + sel);
      }
      // As narrow as a phone's: nothing past the edge, the search left, and what is not seen is in Fler alternativ.
      const slack = await phoneBar(bar);
      assert.ok(slack.all.length >= 6, 'the tools are there: ' + slack.all.join());
      assert.deepEqual(slack.outside, [], 'no tool past the edge of a bar of 366 px');
      assert.ok(slack.over <= 0, 'the bar itself is no wider: ' + slack.over);
      assert.ok(slack.search >= 90, 'the search still in sight');
      assert.ok(slack.hidden.length && slack.hidden.every((x) => slack.menu.includes(x)), 'the rest in Fler alternativ: ' + slack.hidden.join() + ' / ' + slack.menu.join());
      assert.ok(bar.scrollWidth <= bar.clientWidth + 1, 'whole again at its own width');
      assert.equal(tabs.active, 'model:step', 'the tab STEP-kod active');
      // Back to 3D: the 3D view and the modelling tools again.
      const tab3d = /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('[data-view-tabs] [role="tab"]')).find((x) => x.textContent.trim() === t('bearbeta.tab.model')));
      tab3d.click();
      await waitFor(() => (/** @type {any} */ (view)).hidden, 5000, 'STEP-kod hidden');
      assert.ok(!(/** @type {any} */ (root.querySelector('.dm-model-host:not([data-step-view])'))).hidden, 'the 3D view shown');
      await waitFor(() => root.querySelector('dm-view-bar [data-model-tools-strip]') && !root.querySelector('dm-view-bar [data-step-tools]'), 5000, 'the modelling tools back in the bar');
      return 'ok';
    });
  }, 120000);

  test('step view: a #reference jumps and Tillbaka returns, the choice follows both ways, colours, search and the neighbours', async (assert) => {
    await house();
    const wall = await byName('Vägg 1.1');
    const wall2 = await byName('Vägg 1.2');
    const text = new TextDecoder().decode((await model.original(ds.id)).bytes);
    await withApp(async (shell) => {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'dataset');
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed; left:0; top:0; width:1000px; height:800px; z-index:9001; background:white;';
      const center = document.createElement('div'); center.style.cssText = 'height:700px; display:flex; flex-direction:column;';
      const right = document.createElement('div');
      host.append(center, right);
      document.body.appendChild(host);
      const view = D.require('ui/bearbeta/model-view').create(shell.ctx, { onTable() {} });
      try {
        await view.render(shell.store.get().datasets.find((d) => d.id === ds.id), { center, right });
        assert.equal(view.setView('step'), true, 'STEP-kod chosen');
        const step = view.step;
        await waitFor(() => step.state.done, 20000, 'the records read');
        const cm = await step.editor();
        const wallLine = lineOfId(cm, Number(wall.id));
        const wall2Line = lineOfId(cm, Number(wall2.id));
        assert.ok(wallLine > 0 && wall2Line > 0, 'the walls\' lines');

        // The table's row marked: its record scrolled to and marked.
        await view.mark(Number(wall.rowid));
        await waitFor(() => cm.getCursor().line === wallLine, 3000, 'the wall\'s line');
        assert.ok(classes(cm, wallLine).includes('dm-step-chosen'), 'the wall\'s line marked');
        const shown = cm.getScrollInfo(); const at = cm.heightAtLine(wallLine, 'local');
        assert.ok(at >= shown.top && at <= shown.top + shown.clientHeight, 'the line in view');

        // A click on a reference: its record; Tillbaka (the button) back, and Alt+Vänsterpil too.
        const line = cm.getLine(wallLine);
        const refs = Array.from(line.matchAll(/#(\d+)/g)).slice(1);
        const owner = refs[0];
        const ownerLine = lineOfId(cm, Number(owner[1]));
        press(cm, wallLine, /** @type {number} */ (owner.index) + 1);
        await waitFor(() => cm.getCursor().line === ownerLine, 3000, 'the reference followed');
        assert.equal(view.state.selected, Number(wall.id), 'a jump chooses nothing in the model');
        const backBtn = /** @type {HTMLElement} */ (step.tools.querySelector('[data-step-back]'));
        assert.ok(!backBtn.hasAttribute('disabled'), 'Tillbaka on');
        /** @type {HTMLElement} */ (backBtn.querySelector('button')).click();
        await waitFor(() => cm.getCursor().line === wallLine, 3000, 'back at the wall');
        assert.ok(backBtn.hasAttribute('disabled'), 'Tillbaka off with nothing to go back to');
        const place = refs[refs.length - 2];
        press(cm, wallLine, /** @type {number} */ (place.index) + 2);
        await waitFor(() => cm.getCursor().line === lineOfId(cm, Number(place[1])), 3000, 'another reference followed');
        cm.triggerOnKeyDown({ type: 'keydown', keyCode: 37, altKey: true, preventDefault() {}, stopPropagation() {} });
        await waitFor(() => cm.getCursor().line === wallLine, 3000, 'Alt+Vänsterpil back');

        // A click on another element's line chooses it in the model view; a click on a record that is no element chooses nothing there.
        press(cm, wall2Line, 1);
        await waitFor(() => view.state.selected === Number(wall2.id), 5000, 'the second wall chosen in the model view');
        await waitFor(() => classes(cm, wall2Line).includes('dm-step-chosen') && !classes(cm, wallLine).includes('dm-step-chosen'), 3000, 'its line marked');
        press(cm, ownerLine, 1);
        await waitFor(() => classes(cm, ownerLine).includes('dm-step-chosen'), 3000, 'the record marked here');
        assert.equal(view.state.selected, Number(wall2.id), 'the model\'s choice kept');

        // The change colours on the lines.
        step.setColors([{ kind: 'added', ids: [Number(wall.id)] }, { kind: 'conflict', ids: [Number(wall2.id)] }]);
        await waitFor(() => classes(cm, wallLine).includes('dm-step-added') && classes(cm, wall2Line).includes('dm-step-conflict'), 3000, 'added and conflict');
        const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        for (const k of ['selection', 'added', 'removed', 'changed', 'conflict']) assert.ok(css('--dm-change-' + k) && css('--dm-change-' + k + '-soft'), 'the token --dm-change-' + k);
        assert.equal(css('--dm-change-added'), css('--dm-ok'), 'added is the status ok colour');

        // The search, from its field: Enter goes to the first hit.
        const hits = Array.from({ length: cm.lineCount() }, (_, l) => l).filter((l) => /vägg 1\.2/i.test(cm.getLine(l)));
        assert.ok(hits.includes(wall2Line), 'the wall among the lines that hold its name');
        cm.setCursor({ line: 0, ch: 0 });
        const input = /** @type {HTMLInputElement} */ (step.tools.querySelector('[data-step-search] input'));
        input.value = 'VÄGG 1.2';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        await waitFor(() => cm.getCursor().line === hits[0], 5000, 'the first hit');
        assert.equal(step.tools.querySelector('[data-step-count]').textContent, t('step.search.at', { i: '1', n: String(hits.length) }), 'the first hit of all, without regard to case');
        assert.ok(cm.getWrapperElement().querySelector('.dm-step-hit'), 'the hit marked');

        // Bara markeringen med grannar: the wall, what it refers to and what refers to it, nothing else.
        await view.mark(Number(wall.rowid));
        /** @type {HTMLElement} */ (step.tools.querySelector('[data-step-near] button')).click();
        await waitFor(() => step.state.nearIds && cm.lineCount() < step.state.count, 5000, 'the neighbours alone');
        const records = new Map(text.split(/;\s*\n/).map((s) => /^#(\d+)=/.exec(s.trim()) ? [Number(/^#(\d+)=/.exec(s.trim())[1]), s.trim()] : null).filter(Boolean));
        const own = records.get(Number(wall.id));
        const want = new Set([Number(wall.id)].concat(Array.from(own.replace(/^#\d+=/, '').matchAll(/#(\d+)/g)).map((m) => Number(m[1]))));
        for (const [id, s] of records) if (new RegExp('#' + wall.id + '(?!\\d)').test(s.replace(/^#\d+=/, ''))) want.add(id);
        const got = new Set(Array.from({ length: cm.lineCount() }, (_, l) => Number((/^#(\d+)=/.exec(cm.getLine(l)) || [])[1])));
        assert.deepEqual(Array.from(got).sort((a, b) => a - b), Array.from(want).sort((a, b) => a - b), 'exactly the wall and its neighbours one step away');
        assert.ok(Array.from(got).some((id) => /^IFCRELCONTAINEDINSPATIALSTRUCTURE/.test(records.get(id).replace(/^#\d+=/, ''))), 'the storey\'s containment, which refers to the wall');
        assert.ok(classes(cm, lineOfId(cm, Number(wall.id))).includes('dm-step-chosen'), 'the wall marked among them');
        // A jump to a record shown scrolls to it; a jump from there to one not shown makes that the record shown with its neighbours.
        const placeId = Number(place[1]);
        press(cm, lineOfId(cm, Number(wall.id)), cm.getLine(lineOfId(cm, Number(wall.id))).indexOf('#' + placeId) + 2);
        await waitFor(() => cm.getCursor().line === lineOfId(cm, placeId), 5000, 'the placement among the neighbours');
        assert.equal(step.state.focus[0], Number(wall.id), 'still the wall\'s neighbours');
        const placeText = cm.getLine(lineOfId(cm, placeId));
        const axis = Array.from(placeText.matchAll(/#(\d+)/g)).slice(1).pop();
        const axisId = Number(axis[1]);
        assert.ok(lineOfId(cm, axisId) < 0, 'the placement\'s axis is no neighbour of the wall');
        press(cm, lineOfId(cm, placeId), /** @type {number} */ (axis.index) + 2);
        await waitFor(() => step.state.focus[0] === axisId && lineOfId(cm, axisId) >= 0 && cm.getCursor().line === lineOfId(cm, axisId), 5000, 'the axis with its neighbours');
        assert.ok(lineOfId(cm, placeId) >= 0 && lineOfId(cm, Number(wall.id)) < 0, 'the placement that refers to it shown, the wall no longer');
        /** @type {HTMLElement} */ (step.tools.querySelector('[data-step-near] button')).click();
        await waitFor(() => !step.state.nearIds && cm.lineCount() === step.state.count, 5000, 'the whole file again');
        // Nothing chosen: the record the cursor stands on, as after a search, not an empty view.
        const all = step.state.count; const near = step.tools.querySelector('[data-step-near] button'); step.state.focus = []; cm.setCursor({ line: lineOfId(cm, placeId), ch: 0 }); step.state.focus = [];
        /** @type {HTMLElement} */ (near).click();
        await waitFor(() => step.state.nearIds && cm.lineCount() > 1 && cm.lineCount() < all && step.state.focus[0] === placeId, 5000, 'the record at the cursor with its neighbours');
        return 'ok';
      } finally { view.destroy(); host.remove(); }
    });
  }, 120000);

  test('step view: a file of 50 000 lines opens in slices without holding the page, a long record joined to one line', async (assert) => {
    const N = 50000;
    const head = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", "FILE_NAME('stor.ifc','2026-12-21T12:00:00',(''),(''),'Test','Test','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;'];
    const body = [];
    for (let i = 1; i <= N; i++) body.push(`#${i}=IFCCARTESIANPOINT((${i}.,${i % 97}.,0.));`);
    // A record broken over lines, with a string that keeps its two spaces, and one that refers to the first and the last point.
    body.push(`#${N + 1}=IFCPROPERTYSINGLEVALUE('Namn',\n   $,\n   IFCLABEL('a  b;c'),$);`);
    body.push(`#${N + 2}=IFCPOLYLINE((#1,#${N}));`);
    const bytes = new TextEncoder().encode(head.concat(body, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n') + '\n');
    await withApp(async (shell) => {
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed; left:0; top:0; width:900px; height:600px; z-index:9001; display:flex; flex-direction:column; background:white;';
      document.body.appendChild(host);
      const step = D.require('ui/bearbeta/step-view').create(shell.ctx, { choose() {}, isElement: () => false });
      host.appendChild(step.el);
      try {
        let took = 0;
        // The page's own pauses while the file loads, not those of the app starting or of the tests before (tests/pause).
        const { longest: gap, raw, ticks } = await D.require('tests/pause').longestPause(async () => {
          const t0 = performance.now();
          await step.show('big', async () => bytes);
          await waitFor(() => step.state.done, 60000, 'all lines');
          took = performance.now() - t0;
        });
        const cm = await step.editor();
        console.log(`DATASPATIUM-LOG: step view ${N + 11} lines in ${Math.round(took)} ms, longest slice ${Math.round(step.state.maxSlice)} ms, longest gap ${Math.round(gap)} ms (${Math.round(raw)} ms with the machine's own stops), ${ticks} ticks`);
        assert.equal(step.state.count, head.length + N + 4, 'every statement');
        assert.equal(cm.lineCount(), step.state.count, 'all in the editor');
        assert.ok(gap < 150 && ticks >= Math.min(5, Math.floor(took / 25)), 'the page ran timers while the file loaded: ' + ticks + ' in ' + Math.round(took) + ' ms, longest gap ' + Math.round(gap) + ' ms');
        assert.ok(step.state.maxSlice < 150, 'each slice short: ' + Math.round(step.state.maxSlice) + ' ms');
        assert.equal(cm.getLine(head.length + N), `#${N + 1}=IFCPROPERTYSINGLEVALUE('Namn', $, IFCLABEL('a  b;c'),$);`, 'the broken record on one line, its string whole');
        assert.ok(cm.getWrapperElement().querySelectorAll('.CodeMirror-line').length < 400, 'only the lines in view drawn');
        // A jump to the last point and back, and a search that the worker does over the whole file.
        const poly = head.length + N + 1;
        cm.setCursor({ line: poly, ch: 0 });
        assert.equal(await step.jump(N), true, 'jumped');
        assert.equal(cm.getCursor().line, head.length + N - 1, 'at the last point');
        await step.back();
        assert.equal(cm.getCursor().line, poly, 'back at the polyline');
        await step.runSearch('(49999.,');
        assert.equal(step.state.total, 1, 'one line holds it');
        await step.step(1);
        assert.equal(cm.getCursor().line, head.length + 49998, 'the hit in view');
        assert.equal(await step.jump(N + 50), false, 'a record that is not there');
        return 'ok';
      } finally { step.destroy(); host.remove(); }
    });
  }, 120000, { serial: true });

  test('step view: Ändra attribut opens a box under the line that takes only what the schema allows, and adds one step', async (assert) => {
    const sa = D.require('data/step-attr');
    const recs = ['#1=IFCCARTESIANPOINT((0.,0.,0.));', '#3=IFCAXIS2PLACEMENT3D(#1,$,$);', "#5=IFCRECTANGLEPROFILEDEF(.AREA.,'P',#7,1.,2.);",
      '#6=IFCCARTESIANPOINT((0.,0.));', '#7=IFCAXIS2PLACEMENT2D(#6,$);', '#8=IFCAXIS2PLACEMENT2D(#6,$);', "#9=IFCPROPERTYSINGLEVALUE('P',$,IFCLABEL('x'),$);",
      '#10=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', "#14=IFCPROJECT('2O2Fr$t4X7Zf8NOew3FLOH',$,'Projekt',$,$,$,$,$,$);"];
    const bytes = new TextEncoder().encode(sa.miniFile('IFC4', recs) + '\n');
    await withApp(async (shell) => {
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed; left:0; top:0; width:1000px; height:700px; z-index:9001; display:flex; flex-direction:column; background:white;';
      document.body.appendChild(host);
      const added = [];
      const step = D.require('ui/bearbeta/step-view').create(shell.ctx, { choose() {}, isElement: () => false, canEdit: (id) => (id === 3 ? 'nej' : null),
        add: (name, args) => { added.push([name, args]); return { ok: true }; } });
      host.appendChild(step.el);
      try {
        await step.show('edit', async () => bytes);
        await waitFor(() => step.state.done, 20000, 'the records read');
        const cm = await step.editor();
        const toggle = /** @type {any} */ (step.tools.querySelector('[data-step-edit-toggle]'));
        const tipOf = (b) => (b && (b.querySelector('button[data-tip]') ? b.querySelector('button[data-tip]').getAttribute('data-tip') : (b.getAttribute('title') || b.tipText))) || '';
        assert.ok(toggle && tipOf(toggle), 'Ändra attribut in the bar, with its tip');
        toggle.click();
        assert.equal(step.state.editing, true, 'a click on an attribute now opens its box');
        // A press on XDim opens its box under the line, with a field.
        const l5 = lineOfId(cm, 5);
        press(cm, l5, sa.parseRecord(cm.getLine(l5)).args[3].from);
        await waitFor(() => step.state.edit, 20000, 'the box');
        // The schema's rules for the record, those about the attribute first, and the class's links (P-99).
        const said = step.el.querySelectorAll('[data-step-edit-rule]');
        assert.ok(said.length && said[0].hasAttribute('data-own') && /SELF > 0/.test(said[0].textContent), 'the rule of XDim\'s type first');
        const about = Array.from(step.el.querySelectorAll('[data-ifc-link]')).map((x) => /** @type {HTMLAnchorElement} */ (x));
        assert.deepEqual(about.map((x) => x.href), ['https://standards.buildingsmart.org/IFC/RELEASE/IFC4/ADD2_TC1/HTML/link/ifcrectangleprofiledef.htm', 'https://marwiss.github.io/IFC-Schema-Viewer/#/IFC4/IfcRectangleProfileDef'], 'to the standard and IFC-Schema-Viewer');
        assert.ok(about.every((x) => x.target === '_blank' && /noopener/.test(x.rel)), 'in a tab of their own');
        assert.equal(step.state.edit.attr, 'XDim', 'the attribute pressed');
        let box = step.state.edit.box;
        assert.ok(cm.getWrapperElement().contains(box.el), 'the box under the line, in the editor');
        assert.equal(box.field().tagName, 'DM-INPUT', 'a number has a field');
        assert.equal(box.empty(), null, 'no Tom ($) for a mandatory attribute');
        for (const b of box.el.querySelectorAll('dm-button')) assert.ok(tipOf(b), 'each button with its tip');
        // A value that breaks the schema's rule of IfcPositiveLengthMeasure, and one of the wrong type, are refused and say why.
        box.field().value = '-1';
        assert.equal(await box.apply(), false, '-1 refused');
        assert.ok(/IfcPositiveLengthMeasure\.WR1/.test(box.el.querySelector('[data-step-edit-error]').textContent), 'the rule named');
        box.field().value = 'x';
        assert.equal(await box.apply(), false, 'a text refused');
        assert.equal(box.el.querySelector('[data-step-edit-error]').textContent, t('step.edit.err.number', { where: 'XDim' }), 'what it takes, in the person\'s language');
        box.field().value = '1';
        assert.equal(await box.apply(), false, 'the value it has');
        assert.equal(box.el.querySelector('[data-step-edit-error]').textContent, t('step.edit.err.unchanged'), 'nothing to change');
        assert.equal(added.length, 0, 'nothing added');
        // A decimal comma is a point; the step goes into Ändringar and the box closes.
        box.field().value = '2,5';
        assert.equal(await box.apply(), true, '2,5 taken');
        assert.deepEqual(added.pop(), ['set_entity_attributes', { id: 5, attributes: { XDim: 2.5 } }], 'one step of set_entity_attributes');
        assert.equal(step.state.edit, null, 'the box closed');
        // An enumeration is chosen from its items; an optional attribute can be Tom ($).
        box = await step.edit(5, 'ProfileType');
        assert.equal(box.field().tagName, 'DM-SELECT', 'an enumeration has a list');
        assert.deepEqual(box.field().options.map((o) => o.value), ['CURVE', 'AREA'], 'its items, in the order of the schema');
        box.field().value = 'CURVE';
        assert.equal(await box.apply(), true, 'CURVE taken');
        assert.deepEqual(added.pop(), ['set_entity_attributes', { id: 5, attributes: { ProfileType: { enum: 'CURVE' } } }], 'the enumeration\'s step');
        box = await step.edit(5, 'ProfileName');
        assert.ok(box.empty(), 'Tom ($) for an optional attribute');
        box.empty().checked = true;
        assert.equal(await box.apply(), true, '$ taken');
        assert.deepEqual(added.pop(), ['set_entity_attributes', { id: 5, attributes: { ProfileName: null } }], 'null for $');
        // A reference only to a record of a class the attribute takes.
        box = await step.edit(5, 'Position');
        box.field().value = '#1';
        assert.equal(await box.apply(), false, 'a point is no 2D placement');
        assert.ok(box.el.querySelector('[data-step-edit-error]').textContent.includes('IfcCartesianPoint'), 'the class it is');
        box.field().value = '#8';
        assert.equal(await box.apply(), true, 'another 2D placement taken');
        assert.deepEqual(added.pop(), ['set_entity_attributes', { id: 5, attributes: { Position: { ref: 8 } } }], 'a reference\'s step');
        // A select's typed value.
        box = await step.edit(9, 'NominalValue');
        box.field().value = "IFCLABEL('EI 60')";
        assert.equal(await box.apply(), true, 'a label taken');
        assert.deepEqual(added.pop(), ['set_entity_attributes', { id: 9, attributes: { NominalValue: { type: 'IfcLabel', value: 'EI 60' } } }], 'the typed value');
        // The GlobalId and a derived attribute are locked, with why; the id and class never open a box.
        box = await step.edit(14, 'GlobalId');
        assert.ok(box.state.locked && box.field().hasAttribute('disabled'), 'the GlobalId locked');
        assert.equal(box.el.querySelector('[data-step-edit-locked]').textContent, t('step.edit.locked.guid'), 'why');
        assert.equal(box.el.querySelector('[data-step-edit-apply]'), null, 'nothing to add');
        box = await step.edit(10, 'Dimensions');
        assert.ok(box.state.locked, 'a derived attribute locked');
        step.closeEditor();
        press(cm, l5, 1);
        await wait(300);
        assert.equal(step.state.edit, null, 'no box on the record\'s id');
        assert.equal(await step.edit(3, 'Location'), null, 'a record the model view does not let change');
        // Escape closes the box, and so does turning Ändra attribut off.
        box = await step.edit(5, 'YDim');
        box.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assert.equal(step.state.edit, null, 'Escape closes');
        await step.edit(5, 'YDim');
        step.setEditing(false);
        assert.equal(step.state.edit, null, 'off closes');
        assert.equal(added.length, 0, 'each step taken once');
        return 'ok';
      } finally { step.destroy(); host.remove(); }
    });
  }, 60000);

  test('step view: an attribute changed in STEP-kod is a step in Ändringar, and its line takes the change colour', async (assert) => {
    await house();
    await withApp(async (shell) => {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'dataset');
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed; left:0; top:0; width:1000px; height:800px; z-index:9001; background:white;';
      const center = document.createElement('div'); center.style.cssText = 'height:700px; display:flex; flex-direction:column;';
      const right = document.createElement('div');
      host.append(center, right);
      document.body.appendChild(host);
      const view = D.require('ui/bearbeta/model-view').create(shell.ctx, { onTable() {} });
      try {
        await view.render(shell.store.get().datasets.find((d) => d.id === ds.id), { center, right });
        assert.equal(view.setView('step'), true, 'STEP-kod chosen');
        const step = view.step;
        await waitFor(() => step.state.done, 20000, 'the records read');
        const cm = await step.editor();
        let line = -1;
        // A point of three coordinates, which every placement that refers to it takes.
        for (let l = 0; l < cm.lineCount() && line < 0; l++) if (/^#\d+=IFCCARTESIANPOINT\(\([^,()]+,[^,()]+,[^,()]+\)\)/.test(cm.getLine(l))) line = l;
        const id = Number(/^#(\d+)=/.exec(cm.getLine(line))[1]);
        const box = await step.edit(id, 'Coordinates');
        assert.ok(box, 'the box for a point');
        box.field().value = '(0.,0.,0.125)';
        assert.equal(await box.apply(), true, 'taken, once the change set\'s group has come');
        await waitFor(() => classes(cm, lineOfId(cm, id)).includes('dm-step-changed'), 10000, 'the change colour');
        assert.ok(true, 'the line is coloured as changed');
        return 'ok';
      } finally { view.destroy(); host.remove(); }
    });
  }, 120000);

  test('step view: cleanup', async () => { await datasets.flushSaves(); if (ds) await datasets.remove(ds.id); ds = null; });
})();
