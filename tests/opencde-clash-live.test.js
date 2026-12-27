// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A conflict's values through the whole of the app against a real Dataregium (P-3141): two people change the same fire rating and the same
 * measures of a wall and a door, both send from Dela, and the second reads what each value was from the start, is here and is on the server,
 * with its unit, chooses, sends, and finds what was chosen in the version's message. The receipt stands where it stood until the server has
 * checked the version, and no message lies over it. tools/check_dataregium.py runs it. Runs only with ?cdeclash=1 and a server on this computer.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const params = new URLSearchParams(location.search); const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  const BASE = (params.get('cde') || '').replace(/\/+$/, ''); const HELPER = (params.get('cdehelper') || '').replace(/\/+$/, ''); const CLIENT = params.get('cdeclient') || '';
  if (params.get('cdeclash') !== '1' || !LOCAL.test(BASE) || !LOCAL.test(HELPER) || !CLIENT || !/^https?:$/.test(location.protocol)) {
    test('opencde clash live: skipped', async () => 'skipped: give ?cdeclash=1&cde=<server on this computer>&cdehelper=<helper>&cdeclient=<client id>');
    return;
  }
  const { t, formatNumber } = D.require('ui/i18n'); const opencde = D.require('api/families/opencde'); const connectors = D.require('api/connectors'); const datasets = D.require('data/datasets');
  const log = (/** @type {string} */ text) => console.log('DATASPATIUM-LOG: cdeclash ' + text); const short = (/** @type {any} */ x, n = 700) => String(JSON.stringify(x)).slice(0, n); const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const RUN = Date.now().toString(36); const said = (/** @type {any} */ el) => String((el && el.textContent) || '').replace(/\s+/g, ' ').trim();
  /** @param {() => any} fn @param {number} ms @param {() => string} label */
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label()); await wait(100); } }
  const press = (/** @type {any} */ el) => { el.scrollIntoView({ block: 'nearest' }); (el.querySelector('button') || el).click(); };
  /** The house in millimetres with the first wall's fire rating and length and the door's width as given. @param {{fire?: string, length?: string, width?: string}} o */
  function house(o) {
    let text = D.require('tests/fixtures/ifc').ifcText({ walls: 4, name: 'provhus.ifc' }).replace(/[^\x00-\x7f]/g, (/** @type {string} */ x) => '\\X2\\' + x.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\');
    const first = (/** @type {string} */ from, /** @type {string} */ to) => { const out = text.replace(from, to); if (!text.includes(from)) throw new Error('not in the house: ' + from); text = out; };
    first("IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('EI60'),$)", `IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('${o.fire || 'EI60'}'),$)`); first("IFCQUANTITYLENGTH('Length',$,$,4000.,$)", `IFCQUANTITYLENGTH('Length',$,$,${o.length || '4000.'},$)`);
    first("'D1',2100.,900.,", `'D1',2100.,${o.width || '900.'},`); return text;
  }

  test('opencde clash live: two people change one fire rating and the same measures, and Dela, the receipt and the version\'s message say it (P-3141)', async (assert) => {
    const enc = new TextEncoder(); const who = /** @type {Record<string, any>} */ ({}); const made = /** @type {string[]} */ ([]);
    const base = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: BASE, clientId: CLIENT, clientSecret: '' })).connector;
    const person = async (/** @type {string} */ name, /** @type {string} */ scope) => {
      const c = JSON.parse(JSON.stringify(base)); Object.assign(c, { id: 'cde-clash-' + name, name: 'Provserver ' + name }); c.auth.scope = scope; who[name] = await connectors.save(c);
      await opencde.login(who[name], { popup: async (/** @type {string} */ url) => { const j = await (await fetch(`${HELPER}/authorize?${new URLSearchParams({ url, user: name })}`)).json(); if (j.error) throw new Error('helper: ' + j.error); return j.callback; }, redirectUri: location.origin + '/oauth-callback.html' });
    };
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:100vw; height:100vh; z-index:5;'; let shell = /** @type {any} */ (null); let going = true;
    /** What is not as it should be: all of it is told, not only the first. */ const wrong = /** @type {string[]} */ ([]); const holdsThat = (/** @type {any} */ ok, /** @type {string} */ what) => { if (!ok) { wrong.push(what); log('WRONG ' + what.slice(0, 1700)); } };
    try {
      await person('admin', 'profile bcf documents admin'); for (const name of ['officer', 'inspection_manager']) await person(name, 'profile bcf documents project');
      const users = await opencde.api(who.admin, '/admin/api/users'); const p = await opencde.api(who.admin, '/admin/api/projects', { method: 'POST', json: { name: 'Dataspatium krock ' + RUN } }); const pid = String(p.project_id || p.id);
      for (const [name, role] of [['officer', 'manager'], ['inspection_manager', 'editor']]) { const u = (users.items || users.users || []).find((/** @type {any} */ x) => x.username === name); await opencde.api(who.admin, `/admin/api/projects/${pid}/members/${encodeURIComponent(String(u.user_id || u.id))}`, { method: 'PUT', json: { role } }); }
      await connectors.remove(who.admin.id); const doc = String((await opencde.createContainer(who.officer, pid, { title: 'Krockhuset ' + RUN, path: '/Prov', message: 'Från början' }, new File([house({})], 'provhus.ifc'))).container.document_id);

      history.replaceState(null, '', location.pathname + location.search); document.body.appendChild(root); shell = await D.require('app').start(root); await D.ensure(['recipes', 'cde', 'dela', 'share', 'model']);
      // The questions on the way, as before anything is shared, are answered: names stay, since the server is the people's own, and on.
      void (async () => { while (going) { const d = Array.from(document.querySelectorAll('dialog[open]')).pop(); const yes = d && d.querySelector('dm-button[variant="primary"]'); const names = /** @type {any} */ (d && d.querySelector('[data-review-server-choice]')); if (names && !names.value) { names.value = 'keep'; names.dispatchEvent(new Event('change', { bubbles: true })); } if (d && yes) { log('asked: ' + said(d).slice(0, 300)); press(yes); await wait(400); } await wait(100); } })();
      const mine = async (/** @type {string} */ name, /** @type {any} */ change) => {
        const entry = await waitFor(async () => (await opencde.filesList(who[name], pid)).find((/** @type {any} */ f) => f.documentId === doc), 60000, () => 'the document'); const d = await opencde.importFile(who[name], { project_id: pid, name: 'Krock' }, entry); made.push(d.id);
        await datasets.updateMeta(d.id, { name: 'Huset hos ' + name }); D.require('data/ifc-ops').hold(d.id, enc.encode(house(change)), 'provhus.ifc', {}); await D.require('data/recipes').apply(d.id, 'ifc_stored', { version: 0, renumbered: 0 }, {}); return d.id;
      };
      const a = await mine('officer', { fire: 'EI90', length: '4100.5', width: '1000.' }); const b = await mine('inspection_manager', { fire: 'EI30', length: '4250.', width: '1100.' }); await shell.reloadDatasets();
      const center = () => /** @type {HTMLElement} */ (root.querySelector('.dm-center')); const find = (/** @type {string} */ x) => /** @type {any} */ (center().querySelector(x)); const panel = () => shell.modes.get('dela').cdePanel; const at = () => ` in Dela: ${said(center()).slice(0, 900)}`;
      /** Dela on a dataset, and its version sent with the button. @param {string} id */
      const open = async (id) => { shell.store.set({ selectedId: id, delaTab: 'cde' }); shell.activate('dela'); await waitFor(() => find('[data-cde-send-version]') && !panel().state.busy && panel().state.projects, 30000, () => 'Skicka som version' + at()); };
      /**
       * From the moment the receipt is there until the server has checked the version and a while after: where it stands in the window, whether it is
       * whole in sight, and which messages lie over it. @param {string} what
       */
      const watched = async (what) => {
        await waitFor(() => !panel().state.busy && find('[data-cde-done]'), 120000, () => 'the receipt' + at()); const tops = /** @type {number[]} */ ([]); const lay = /** @type {Map<string, number>} */ (new Map()); const out = new Set(); let done = 0; const t0 = performance.now();
        while (performance.now() - t0 < 90000 && (!done || performance.now() - done < 6000)) {
          await new Promise((r) => requestAnimationFrame(r)); const el = find('[data-cde-done]'); if (!el) { out.add('gone'); continue; } const r = el.getBoundingClientRect(); const c = center().getBoundingClientRect(); tops.push(Math.round(r.top));
          if (r.top < c.top - 1 || r.bottom > c.bottom + 1) out.add(`${Math.round(r.top)}–${Math.round(r.bottom)} outside ${Math.round(c.top)}–${Math.round(c.bottom)}`);
          for (const m of Array.from(document.querySelectorAll('.dm-toast'))) { const x = m.getBoundingClientRect(); if (x.width && x.left < r.right && r.left < x.right && x.top < r.bottom && r.top < x.bottom) { const of = said(m).slice(0, 200); lay.set(of, (lay.get(of) || 0) + 1); } }
          const checking = panel().state.checking; if (!done && (!checking || checking.status !== 'pending')) done = performance.now();
        }
        // A message gives way in the frames after the receipt is drawn, before anyone can read it: a quarter of a second is not over it.
        const over = new Set(Array.from(lay).filter(([, n]) => n > 15).map(([of, n]) => `${of} (${n})`)); const told = said(find('[data-cde-done]')); log(`${what}: "${told}"; ${tops.length} pictures, at ${Math.min(...tops)}–${Math.max(...tops)}; check: ${short(panel().state.checking && [panel().state.checking.status, panel().state.checking.text])}; over it: ${short([...over])}; ${short([...out])}`);
        assert.ok(done, what + ': the check came to an end'); holdsThat(Math.max(...tops) - Math.min(...tops) <= 2, `${what}: the receipt moved: ${Math.min(...tops)}–${Math.max(...tops)}`); holdsThat(!over.size, `${what}: a message lay over the receipt: ${short([...over])}`); holdsThat(!out.size, `${what}: the receipt was not whole in sight: ${short([...out])}`); return told;
      };

      await open(a); press(find('[data-cde-send-version]')); assert.ok((await watched('the first')).includes('2'), 'version 2');
      await open(b); const field = find('[data-cde-message]'); field.value = 'Bredare dörr'; field.dispatchEvent(new Event('input', { bubbles: true })); press(find('[data-cde-send-version]'));
      const box = () => find('[data-cde-conflicts]'); await waitFor(() => box() && !panel().state.busy && !panel().state.conflict.reading && box().querySelector('[data-cde-merge-apply]'), 120000, () => 'the conflict' + at());

      const c = panel().state.conflict; const side = t('cde.merge.side.theirs', { latest: '2' }); const flat = (/** @type {any} */ x) => String(x || '').replace(/[^\S\n]/g, ' '); const mm = (/** @type {number} */ n) => flat(formatNumber(n)) + ' mm'; const wall = 'Vägg 1.1';
      const line = (/** @type {string} */ what, /** @type {string} */ from, /** @type {string} */ ours, /** @type {string} */ theirs) => t('cde.merge.value', { what, base: from, ours, theirs, side }); const on = (/** @type {string} */ key) => t('cde.merge.value.on', { name: t('ifcvalue.' + key), element: wall });
      log('the server\'s: ' + short(c.details, 2500)); log('the app\'s: ' + short(c.own, 2500)); const own = said(box()); log('Dela: ' + own.slice(0, 1500)); assert.ok(c.own && c.own.length === 3, 'read here too: ' + short(c.own, 1500));
      const fire = line(on('FireRating'), 'EI60', 'EI30', 'EI90'); const long = line(on('Length'), mm(4000), mm(4250), mm(4100.5)); const wide = [mm(900), mm(1100), mm(1000)];
      const right = (/** @type {string} */ words, /** @type {string} */ from) => {
        for (const x of [fire, long]) holdsThat(words.includes(x), `${from}: "${x}" in ${words.slice(0, 1500)}`); const [x, y, z] = wide; const door = line('§', x, y, z).split('§')[1]; holdsThat(words.includes(door) && /Dörr 1/i.test(words), `${from}: the door "${door}" in ${words.slice(0, 1500)}`); holdsThat(!/IFC[A-Z]|IfcLabel|#\d/.test(words), from + ': no code of the file: ' + words.slice(0, 1500));
      };
      right(own, 'the app\'s own reading');
      // The server's own rows, which the person reads when the versions cannot be fetched.
      const kept = c.own; c.own = null; panel().render(); await waitFor(() => c.labels, 20000, () => 'the names'); await wait(500); right(said(box()), 'the server\'s rows'); c.own = kept; panel().render();

      const rowOf = (/** @type {string} */ text) => /** @type {any} */ (Array.from(box().querySelectorAll('[data-cde-conflict-row]')).find((x) => said(x).includes(text))); const choose = (/** @type {string} */ text, /** @type {string} */ to) => { const row = rowOf(text); const pick = row && row.querySelector('dm-select'); assert.ok(pick, 'a choice for ' + text); pick.value = to; pick.dispatchEvent(new Event('change', { bubbles: true })); };
      choose('EI60', 'ours'); choose(mm(4250), 'theirs'); choose(mm(1100), 'ours'); const wrote = flat(box().querySelector('[data-cde-merge-message]').value); log('the message as it stands: ' + short(wrote));
      const chosen = [t('cde.merge.said.cause.ours', { name: on('FireRating'), ours: 'EI30', theirs: 'EI90', side }), t('cde.merge.said.cause.theirs', { name: on('Length'), ours: mm(4250), theirs: mm(4100.5), side })];
      const holds = (/** @type {string} */ words, /** @type {string} */ from) => { for (const x of ['Bredare dörr', t('cde.merge.said', { side }), ...chosen]) holdsThat(words.includes(x), `${from}: "${x}" in ${words}`); holdsThat(words.split('\n').some((x) => /Dörr 1/i.test(x) && x.includes(mm(1100)) && x.includes(mm(1000))), from + ': the door in ' + words); };
      holds(wrote, 'before it is sent'); press(box().querySelector('[data-cde-merge-apply]'));
      assert.ok((await watched('the second')).includes('3'), 'version 3'); assert.ok(!box() && !panel().state.error, 'nothing left to settle' + at());

      const versions = await opencde.documentVersions(who.officer, [doc]); assert.equal(Number(versions[0].version_index), 3, short(versions));
      const last = await opencde.versionCommit(who.officer, doc, 3); log('the version\'s entry: ' + short(last, 2000)); holds(flat(last.message), 'the version\'s message on the server');
      const text = new TextDecoder().decode(await opencde.baseFile(who.officer, { documentId: doc, versionIndex: 3 })); assert.ok(text.includes("'FireRating',$,IFCLABEL('EI30')") && /'Length',\$,\$,4100\.5,/.test(text) && /'D1',2100\.,1100\.,/.test(text) && !text.includes('EI90'), 'each as chosen'); assert.deepEqual(wrong, []);
      return navigator.userAgent.replace(/.* /, '');
    } finally {
      going = false; document.querySelectorAll('.dm-toast').forEach((x) => x.remove()); if (shell && shell.destroy) shell.destroy(); root.remove(); history.replaceState(null, '', location.pathname + location.search);
      for (const id of made) await datasets.remove(id).catch(() => null); for (const c of Object.values(who)) { await opencde.logout(c).catch(() => null); await connectors.remove(c.id).catch(() => null); }
    }
  }, 900000);
})();
