// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What is tried in a page of its own, where nothing has been opened before (tests/lazy.html): the page loads itself anew for each step
 * (?first=<step>), keeps what came of it in the session, and tells it as tests of its own when the last one is done, before the others of
 * lazy.test.js. In each step every button that is shown is pressed, so that a part that lacks something it needs says so.
 * The steps texts-<language> and mobile start the app and hold everything but the start list back: a text that the start asks for and
 * that is not among the start's own (src/ui/i18n/start-<language>.js) is a fault, since the person would miss it.
 * The steps soka, visualisera, analysera and kontrollera (P-3171, S8) open that mode before any other, with a table, a model, a plan and a map that
 * the step data has made, and go through their views: a module that is asked for and has not come is a fault, and so is Bearbeta having come.
 * The steps soka-hit and fraga-property go on from Söka as a person does: a hit opened in Bearbeta, a model asked for a property.
 */
(function () {
  'use strict';
  const KEPT = 'dataspatium.tests.first'; const MADE = 'dataspatium.tests.first.made'; const PRESSED = 'dataspatium.tests.first.pressed'; const BEGUN = 'dataspatium.tests.first.begun';
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  /** A text that the start does not use, to see what becomes of one that is asked for too early. */
  const STRANGE = 'bearbeta.redo.none';

  /**
   * Presses every button that is shown, one at a time, and closes what it opened. The buttons are counted anew each time, since a press may
   * draw them again. @param {() => Element[]} within @param {() => any} back brings the page back before the next one @param {number} [most]
   */
  async function press(within, back, most = 80, skip = /** @type {string[]} */ ([])) {
    const shown = () => within().flatMap((el) => Array.from(el.querySelectorAll('dm-button button, button'))).filter((b, i, all) => all.indexOf(b) === i && b.getClientRects().length && !(/** @type {any} */ (b)).disabled && !skip.includes((b.textContent || '').trim()));
    let n = 0; const said = new Set();
    for (;;) {
      const next = shown().find((b) => !said.has(name(b))); if (!next || n >= most) return n;
      said.add(name(next)); n += 1; try { sessionStorage.setItem(PRESSED, name(next)); } catch (_e) { /* no storage */ } /** @type {any} */ (next).click(); await wait(40);
      for (const d of Array.from(document.querySelectorAll('dialog[open]'))) { d.dispatchEvent(new Event('cancel', { cancelable: true })); await wait(10); if (d.isConnected) d.remove(); }
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await back();
    }
  }
  const name = (/** @type {Element} */ b) => (b.closest('[data-source], [data-action], [data-id]') || b).outerHTML.replace(/ (?:id|for|aria-[a-z]+)="[^"]*"/g, '').slice(0, 300);

  /** The app with only its start list, and nothing else let in until `release`. @param {any} D */
  function hold(D) {
    const never = new Promise(() => {}); const prefetch = D.groups.prefetch;
    D.ensure = () => never; D.loadGroup = () => never; D.groups.prefetch = () => ({ cancel() {}, done: never });
    if (D.has('io/import')) D.require('io/import').loadAhead = () => {};
    return () => { D.groups.prefetch = prefetch; return D.loadTexts(); };
  }
  /** What the texts held back give: none that the start asked for, and one that it did not use before is empty until the page is drawn again. */
  async function released(/** @type {any} */ D, /** @type {string} */ lang, /** @type {() => Promise<void>} */ release, /** @type {HTMLElement} */ spot) {
    const i18n = D.require('ui/i18n');
    if (i18n.language() !== lang) throw new Error('the language is ' + i18n.language());
    if (D.has('i18n/' + lang) || !D.has('i18n/start-' + lang)) throw new Error('the whole dictionary had come already');
    const early = D.t(STRANGE); const mark = document.createElement('i'); spot.append(mark);
    await release(); await wait(300);
    const late = i18n.late().filter((/** @type {string} */ k) => k !== STRANGE);
    if (late.length) throw new Error('asked for at the start and not among its texts (tools/shared_glossary.py start_keys): ' + late.join(', '));
    if (early !== '' || D.t(STRANGE) !== D.require('i18n/' + lang)[STRANGE] || !i18n.late().includes(STRANGE)) throw new Error('a text asked for too early: "' + early + '", then "' + D.t(STRANGE) + '"');
    if (mark.isConnected) throw new Error('the page was not drawn again when the texts had come');
  }
  function box() { const root = document.createElement('div'); root.id = 'app'; root.style.cssText = 'position:absolute; left:0; top:0; width:1400px; height:900px; background:var(--dm-bg);'; document.body.append(root); return root; }

  /** @type {Record<string, (D: any) => Promise<string>>} */
  const STEPS = {};
  for (const lang of ['sv', 'en', 'de']) {
    STEPS['texts-' + lang] = async (D) => {
      const release = hold(D); const root = box(); const shell = await D.require('app').start(root); shell.reload = () => {}; let n = 0;
      const meta = await D.require('data/datasets').create({ name: 'Orter', columns: [{ name: 'ort', type: 'text' }, { name: 'n', type: 'integer' }], rows: [['Lund', 1], ['Visby', 2]], source: { kind: 'manual' } });
      const at = (/** @type {string} */ mode, /** @type {string|null} */ id) => async () => {
        if (shell.store.get().selectedId !== id) shell.store.set({ selectedId: id });
        if (!shell.active || shell.active.id !== mode) await shell.activate(mode);
        await wait(20);
      };
      for (const [mode, id] of [['inhamta', null], ['hantera', null], ['hantera', meta.id]]) {
        const back = at(/** @type {string} */ (mode), id); await back(); await wait(200);
        n += await press(() => Array.from(root.querySelectorAll(id ? '.dm-center, .dm-right' : '.dm-topbar, .dm-left, .dm-center, .dm-right, .dm-toolrow')), back);
      }
      // A mode whose scripts have not come yet, and the search with its names of everything.
      shell.activate('bearbeta'); await wait(100); await shell.activate('inhamta');
      shell.palette.open(); await wait(200); for (const d of Array.from(document.querySelectorAll('dialog[open]'))) d.remove();
      root.style.width = '700px'; await wait(200); root.style.width = '1400px'; await wait(100);
      await released(D, lang, release, shell.slots.center); await D.require('data/datasets').remove(meta.id).catch(() => {});
      return n + ' buttons';
    };
  }
  STEPS.mobile = async (D) => {
    if (D.groups.list().length || D.has('ui/shell')) throw new Error('not the mobile page');
    const release = hold(D); const root = box(); root.style.width = '400px'; const app = await D.require('mobile/app').start(root, { hash: '' });
    const n = await press(() => [root], async () => { if (app.state.screen !== 'start') { app.go('start'); await wait(20); } }, 80, [D.t('mobile.models.open')]); // which goes to the app's own page
    app.go('start'); await released(D, 'sv', release, root); app.destroy();
    return n + ' buttons';
  };

  STEPS.data = async (D) => {
    const importer = D.require('io/import'); await D.assets.loadScript('fixtures/wall-grid.js');
    const square = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ d) => ({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
    const at = (/** @type {any} */ position) => [{ geometri: { typ: 'yta', position, koordinatsystemPlan: 'EPSG:3006', dimension: 2 } }];
    const plan = { type: 'FeatureCollection', 'feature:mediatyp': 'application/vnd.lm.detaljplan.v4+json', features: [
      { type: 'Feature', id: 'p1', geometry: null, properties: { 'feature:typ': 'detaljplan', objektidentitet: 'p1', namn: 'Provplan', beteckning: 'DP 1', status: 'laga kraft', kommun: '1280', plangeometri: at(square(374000, 6164000, 200)) } },
      { type: 'Feature', id: 'b1', geometry: null, properties: { 'feature:typ': 'anv\u00e4ndningsbest\u00e4mmelse', detaljplan: 'p1', objektidentitet: 'b1', bestammelseformulering: 'Bost\u00e4der', bestammelsegeometri: at(square(374000, 6164000, 100)) } },
    ] };
    const map = { type: 'FeatureCollection', features: [0, 1, 2, 3].map((i) => ({ type: 'Feature', properties: { namn: 'Yta ' + i, n: i }, geometry: square(15 + i * 0.01, 60, 0.008) })) };
    const table = { name: 'Orter', columns: [{ name: 'ort', type: 'text', label: 'ort' }, { name: 'n', type: 'integer', label: 'n' }, { name: 'v', type: 'number', label: 'v' }], rows: Array.from({ length: 40 }, (_x, i) => ['Ort ' + i, i, i * 1.5]), source: { kind: 'manual' } };
    /** @type {Record<string, string>} */ const made = {};
    made.table = (await D.require('data/datasets').create(table)).id;
    made.model = (await importer.run(new File([D.require('tests/fixtures/wall-grid').ifcText({ walls: 24, storeys: 2 })], 'vaggar.ifc'), { format: 'model' }, null, 'V\u00e4ggar')).id;
    made.plan = (await importer.run(new File([JSON.stringify(plan)], 'plan.json', { type: 'application/json' }), {}, null, 'Provplan')).id;
    made.map = (await importer.run(new File([JSON.stringify(map)], 'ytor.geojson', { type: 'application/geo+json' }), {}, null, 'Ytor')).id;
    await D.require('data/datasets').flushSaves(); sessionStorage.setItem(MADE, JSON.stringify(made)); return Object.keys(made).join(', ');
  };
  /** What is asked for and has not come, also where the code goes on without it, and the faults of a part that is not there. @param {any} D */
  function watch(D) {
    const missing = new Set(); const wrong = new Set();
    const real = D.require; D.require = (/** @type {string} */ name) => { if (!D.has(name)) missing.add(name + ' ' + String(new Error().stack).split('\n').slice(2, 4).map((l) => l.trim().replace(/^.*[/]src[/]/, '')).join(' < ')); return real(name); };
    const note = (/** @type {any} */ err) => { if (err instanceof TypeError || err instanceof ReferenceError) wrong.add(String(err.stack || err).split('\n').slice(0, 3).map((l) => l.trim().replace(/file:.*[/]src[/]/, '')).join(' < ')); };
    addEventListener('error', (ev) => note(ev.error)); addEventListener('unhandledrejection', (ev) => note(ev.reason));
    return { missing, wrong };
  }
  for (const mode of ['soka', 'visualisera', 'analysera', 'kontrollera']) {
    STEPS[mode] = async (D) => {
      const made = JSON.parse(sessionStorage.getItem(MADE) || '{}'); const datasets = D.require('data/datasets');
      const { missing, wrong } = watch(D); const others = new Set(); const told = [];
      // A press may well go on into Bearbeta, or into a group that needs it; the page here stays where it is.
      const list = D.groups.list(); const brings = (/** @type {string} */ name) => name === 'bearbeta' || list.find((/** @type {any} */ g) => g.name === name).needs.some(brings);
      const ensure = D.ensure; D.ensure = (/** @type {any} */ names, /** @type {any} */ then) => { const all = [].concat(names); if (!all.some(brings)) return ensure(names, then); others.add(all.join('+')); return new Promise(() => {}); };
      D.groups.prefetch = () => ({ cancel() {}, done: Promise.resolve() }); D.require('io/import').loadAhead = () => {};
      const root = box(); await D.require('platform/tier').set(3); const t0 = performance.now(); const shell = await D.require('app').start(root); const activate = shell.activate.bind(shell);
      shell.activate = (/** @type {string} */ id, /** @type {any} */ o) => { if (id === mode) return activate(id, o); others.add('#' + id); return Promise.resolve(); };
      const had = list.filter((/** @type {any} */ g) => D.groups.loaded(g.name)).map((/** @type {any} */ g) => g.name); if (had.length) throw new Error('loaded before the mode: ' + had.join(', '));
      shell.store.set({ selectedId: made.table }); await activate(mode); told.push('opened in ' + Math.round(performance.now() - t0) + ' ms');
      // Söka searches without what draws models and charts, which comes with the view a hit opens in (S8).
      const search = async () => {
        if (mode !== 'soka') return; const field = /** @type {any} */ (root.querySelector('.dm-center [data-course="search"]')); if (!field) throw new Error('no field to search in');
        field.value = 'Ort'; field.dispatchEvent(new Event('input')); field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        for (let i = 0; i < 100 && !root.querySelector('.dm-center .dm-search-result'); i++) await wait(50);
        if (!root.querySelector('.dm-center .dm-search-result')) throw new Error('nothing found: ' + root.querySelector('.dm-center').textContent.slice(0, 300));
        if (D.groups.loaded('draw') || D.groups.loaded('model')) throw new Error('the drawing group came with the search'); told.push('found without the drawing group');
      };
      await wait(300); await search();
      const words = ['analysera.run', 'python.start', 'common.delete'].map((k) => D.t(k));
      for (const [kind, id] of Object.entries(made)) {
        const back = async () => { if (shell.store.get().selectedId !== id) { shell.store.set({ selectedId: id }); await wait(100); } };
        await back(); await wait(700); const tabs = () => /** @type {HTMLElement[]} */ (Array.from(root.querySelectorAll('.dm-center [data-view-tabs] button'))); let n = 0; const count = Math.max(1, tabs().length);
        for (let i = 0; i < count; i++) {
          if (tabs()[i]) { tabs()[i].click(); await wait(500); }
          n += await press(() => Array.from(root.querySelectorAll('.dm-center, .dm-right, .dm-toolrow')), back, Math.ceil(70 / count), words);
        }
        if (!root.querySelector('.dm-center').textContent.trim()) throw new Error(kind + ': the workspace is empty');
        if (!(await datasets.get(id))) throw new Error(kind + ': the dataset is gone'); told.push(`${kind} ${n} buttons`);
      }
      await wait(500); if (others.size) told.push('went on to ' + Array.from(others).join(', ')); if (wrong.size) told.push('errors: ' + Array.from(wrong).join(' | '));
      if (D.groups.loaded('bearbeta') || D.has('ui/modes/bearbeta')) throw new Error('Bearbeta came with the mode; ' + told.join('; '));
      if (missing.size) throw new Error('asked for and not there: ' + Array.from(missing).join(' | ') + '; ' + told.join('; '));
      return told.join('; ');
    };
  }
  /** Söka in a page where nothing else has been opened, and nothing held back: what a person does first there. @param {any} D @param {string} dataset @param {(root: HTMLElement, until: (find: () => any, what: string) => Promise<any>) => Promise<string>} go */
  async function firstInSoka(D, dataset, go) {
    const { missing, wrong } = watch(D); const root = box(); const shell = await D.require('app').start(root);
    const until = async (/** @type {() => any} */ find, /** @type {string} */ what) => { for (let i = 0; i < 400; i++) { const found = find(); if (found) return found; await wait(50); } throw new Error('never came: ' + what + '; ' + Array.from(missing).concat(Array.from(wrong)).join(' | ') + '; ' + (root.querySelector('.dm-center') || root).textContent.slice(0, 400)); };
    shell.store.set({ selectedId: JSON.parse(sessionStorage.getItem(MADE) || '{}')[dataset] }); await shell.activate('soka');
    const told = await go(root, until); await wait(300);
    if (missing.size || wrong.size) throw new Error('asked for and not there: ' + Array.from(missing).concat(Array.from(wrong)).join(' | '));
    return told;
  }
  const button = (/** @type {Element} */ root, /** @type {string} */ label) => /** @type {any} */ (Array.from(root.querySelectorAll('.dm-center dm-button')).find((b) => b.getAttribute('label') === label && !b.hasAttribute('disabled')));
  // A hit opened for the first time, all the way into the table in Bearbeta.
  STEPS['soka-hit'] = (D) => firstInSoka(D, 'table', async (root, until) => {
    const field = await until(() => root.querySelector('.dm-center [data-course="search"]'), 'the field');
    field.value = 'Ort 7'; field.dispatchEvent(new Event('input')); field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await until(() => root.querySelector('.dm-center .dm-search-result'), 'the hits'); if (D.groups.loaded('bearbeta')) throw new Error('Bearbeta came before the hit was opened');
    (await until(() => button(root, D.t('soka.open.bearbeta')), 'the way to Bearbeta')).click();
    await until(() => D.has('ui/modes/bearbeta') && Array.from(root.querySelectorAll('.dm-center dm-table')).some((el) => !el.closest('.dm-search-result') && /Ort 7/.test(el.textContent || '')), 'the table in Bearbeta');
    return 'the hit opened in Bearbeta';
  });
  // A model asked for a property in Fråga, whose names come with the drawing group.
  STEPS['fraga-property'] = (D) => firstInSoka(D, 'model', async (root, until) => {
    (await until(() => root.querySelector('.dm-center dm-tabs [data-id="fraga"], .dm-center dm-tabs [data-tab="fraga"]') || Array.from(root.querySelectorAll('.dm-center dm-tabs button')).find((b) => (b.textContent || '').trim() === D.t('soka.tabs.fraga')), 'the tab')).click();
    const all = D.t('fraga.columns.all', { name: '\u0001' }).split('\u0001')[0];
    (await until(() => Array.from(root.querySelectorAll('.dm-center dm-button')).find((b) => (b.getAttribute('label') || '').startsWith(all)), 'the columns')).click();
    if (D.groups.loaded('draw')) throw new Error('the drawing group came before a property was asked for');
    (await until(() => button(root, D.t('fraga.special.property')), 'the condition')).click();
    const names = await until(() => Array.from(root.querySelectorAll('.dm-center dm-select')).find((el) => /** @type {any} */ (el).options.some((/** @type {any} */ o) => o.label === 'Pset_WallCommon: FireRating')), 'the names of the properties');
    names.value = 'Pset_WallCommon\u0000FireRating'; names.dispatchEvent(new Event('change', { bubbles: true }));
    const value = /** @type {any} */ (Array.from(names.parentElement.querySelectorAll('dm-input')).find((el) => el.getAttribute('label') === D.t('fraga.where.value')));
    value.value = 'EI 30'; value.dispatchEvent(new Event('input', { bubbles: true }));
    (await until(() => button(root, D.t('fraga.run')), 'the button that asks')).click();
    const badge = await until(() => root.querySelector('.dm-center .dm-search-head dm-badge'), 'the answer'); const said = badge.getAttribute('text') || badge.textContent;
    if (!/^8\b/.test(said)) throw new Error('not the 8 walls of EI 30 but ' + said);
    return said;
  });
  STEPS.cleanup = async (D) => { const ids = Object.values(JSON.parse(sessionStorage.getItem(MADE) || '{}')); for (const id of ids) await D.require('data/datasets').remove(id, { quiet: true }).catch(() => {}); sessionStorage.removeItem(MADE); return ids.length + ' datasets removed'; };

  const ids = Object.keys(STEPS); const params = new URLSearchParams(location.search); const step = params.get('first');
  const kept = () => { try { return JSON.parse(sessionStorage.getItem(KEPT) || '[]'); } catch (_e) { return []; } };
  /** @param {string} id */ const url = (id) => { params.set('first', id); if (/^texts-/.test(id)) params.set('lang', id.slice(6)); else params.delete('lang'); return location.pathname + '?' + params; };
  /** For lazy.test.js: whether this page is one of the steps, and what came of them all once they are done. */
  const first = { going: step !== 'done', results: kept };
  /** @type {any} */ (globalThis).DATASPATIUM_FIRST = first;
  if (!first.going) return;
  // Every button is pressed here, so what would go to the network is asked for, and refused.
  try { localStorage.removeItem('dataspatium.consent'); } catch (_e) { /* no storage */ }
  window.open = () => null;
  document.addEventListener('dataspatium:ready', async () => {
    if (!step || !STEPS[step]) { sessionStorage.removeItem(KEPT); sessionStorage.removeItem(BEGUN); location.replace(url(ids[0])); return; }
    const t0 = performance.now(); const row = { id: step, ok: true, text: '' };
    const D = /** @type {any} */ (globalThis).Dataspatium;
    const next = (/** @type {string} */ id) => {
      console.log('DATASPATIUM-LOG: first: ' + row.id + (row.ok ? ' ok ' : ' WRONG ') + row.text.replace(/\s+/g, ' ')); sessionStorage.setItem(KEPT, JSON.stringify(kept().concat([row]))); location.replace(url(id));
    };
    // A press that loads the page anew would run the step again for ever.
    if (sessionStorage.getItem(BEGUN) === step) { row.ok = false; row.text = 'the page was loaded anew by a press on ' + sessionStorage.getItem(PRESSED); next(ids[ids.indexOf(step) + 1] || 'done'); return; }
    sessionStorage.setItem(BEGUN, step); addEventListener('pagehide', () => { if (!row.text) console.log('DATASPATIUM-LOG: first: ' + step + ' was left by a press on ' + sessionStorage.getItem(PRESSED)); });
    D.require('platform/consent').setAsker(async () => ({ allow: false }));
    try { row.text = await Promise.race([STEPS[step](D), wait(240000).then(() => { throw new Error('not done in 240 s, last pressed ' + sessionStorage.getItem(PRESSED)); })]); } catch (err) { row.ok = false; row.text = String((err && err.stack) || err).slice(0, 1500); }
    row.text += ' in ' + Math.round(performance.now() - t0) + ' ms';
    next(ids[ids.indexOf(step) + 1] || 'done');
  });
})();
