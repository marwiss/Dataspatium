// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What is tried in a page of its own, where nothing has been opened before (tests/lazy.html): the page loads itself anew for each step
 * (?first=<step>), keeps what came of it in the session, and tells it as tests of its own when the last one is done, before the others of
 * lazy.test.js. In each step every button that is shown is pressed, so that a part that lacks something it needs says so.
 * The steps texts-<language> and mobile start the app and hold everything but the start list back: a text that the start asks for and
 * that is not among the start's own (src/ui/i18n/start-<language>.js) is a fault, since the person would miss it.
 */
(function () {
  'use strict';
  const KEPT = 'dataspatium.tests.first';
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  /** A text that the start does not use, to see what becomes of one that is asked for too early. */
  const STRANGE = 'bearbeta.redo.none';

  /**
   * Presses every button that is shown, one at a time, and closes what it opened. The buttons are counted anew each time, since a press may
   * draw them again. @param {() => Element[]} within @param {() => any} back brings the page back before the next one @param {number} [most]
   */
  async function press(within, back, most = 80) {
    const shown = () => within().flatMap((el) => Array.from(el.querySelectorAll('dm-button button, button'))).filter((b, i, all) => all.indexOf(b) === i && b.getClientRects().length && !(/** @type {any} */ (b)).disabled);
    let n = 0; const said = new Set();
    for (;;) {
      const next = shown().find((b) => !said.has(name(b))); if (!next || n >= most) return n;
      said.add(name(next)); n += 1; /** @type {any} */ (next).click(); await wait(40);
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
      const release = hold(D); const root = box(); const shell = await D.require('app').start(root); let n = 0;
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
    const n = await press(() => [root], async () => { if (app.state.screen !== 'start') { app.go('start'); await wait(20); } });
    app.go('start'); await released(D, 'sv', release, root); app.destroy();
    return n + ' buttons';
  };

  const ids = Object.keys(STEPS); const params = new URLSearchParams(location.search); const step = params.get('first');
  const kept = () => { try { return JSON.parse(sessionStorage.getItem(KEPT) || '[]'); } catch (_e) { return []; } };
  /** @param {string} id */ const url = (id) => { params.set('first', id); if (/^texts-/.test(id)) params.set('lang', id.slice(6)); else params.delete('lang'); return location.pathname + '?' + params; };
  /** For lazy.test.js: whether this page is one of the steps, and what came of them all once they are done. */
  const first = { going: step !== 'done', results: kept };
  /** @type {any} */ (globalThis).DATASPATIUM_FIRST = first;
  if (!first.going) return;
  // Every button is pressed here, so what would go to the network is asked for, and refused.
  try { localStorage.removeItem('dataspatium.consent'); } catch (_e) { /* no storage */ }
  document.addEventListener('dataspatium:ready', async () => {
    if (!step || !STEPS[step]) { sessionStorage.removeItem(KEPT); location.replace(url(ids[0])); return; }
    const t0 = performance.now(); const row = { id: step, ok: true, text: '' };
    const D = /** @type {any} */ (globalThis).Dataspatium;
    D.require('platform/consent').setAsker(async () => ({ allow: false }));
    try { row.text = await Promise.race([STEPS[step](D), wait(150000).then(() => { throw new Error('not done in 150 s'); })]); } catch (err) { row.ok = false; row.text = String((err && err.stack) || err).slice(0, 1500); }
    row.text += ' in ' + Math.round(performance.now() - t0) + ' ms'; sessionStorage.setItem(KEPT, JSON.stringify(kept().concat([row])));
    location.replace(url(ids[ids.indexOf(step) + 1] || 'done'));
  });
})();
