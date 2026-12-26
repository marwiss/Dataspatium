// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The same dataset changed in two real tabs (P-2346): the test page opens itself in a window of its own, the app starts in both over the same storage,
 * and the choice is made with the pointer. The window (?tab=other) does what it is asked by messages and says nothing in the log.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const { t } = D.require('ui/i18n');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (/** @type {() => any} */ fn, /** @type {string} */ what, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + what); await wait(50); } };
  const NAME = 'Två riktiga flikar';

  /** What a person does in one tab, the same in both. */
  function person() {
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; inset:0; z-index:1; background:white;'; document.body.appendChild(root); let shell = /** @type {any} */ (null);
    /** Presses the middle of what is seen there, and refuses when something else lies over it. @param {any} el */
    const point = (el) => {
      const target = el.querySelector('button') || el; target.scrollIntoView({ block: 'nearest' }); const r = target.getBoundingClientRect(); const at = { bubbles: true, cancelable: true, composed: true, view: window, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
      const hit = document.elementFromPoint(at.clientX, at.clientY); if (!hit || !(target.contains(hit) || hit.contains(target))) throw new Error('covered: ' + (hit ? hit.outerHTML.slice(0, 200) : 'outside the window'));
      for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) hit.dispatchEvent(new (type.startsWith('pointer') ? PointerEvent : MouseEvent)(type, Object.assign({ isPrimary: true, pointerId: 1, pointerType: 'mouse', buttons: /down$/.test(type) ? 1 : 0 }, at)));
    };
    /** Waits until an element stands still, as a person does who is to press it: a message slides in, and moves when another comes. @param {() => any} find */
    const still = async (find) => { let was = ''; await until(async () => { const el = find(); const r = el && (el.querySelector('button') || el).getBoundingClientRect(); const is = r ? `${r.left} ${r.top}` : ''; const same = is !== '' && is === was; was = is; if (!same) await wait(250); return same; }, 'it stands still'); return find(); };
    const toast = () => Array.from(document.querySelectorAll('.dm-toast')).find((x) => (x.textContent || '').includes(NAME) && x.querySelector(`dm-button[label="${t('datasets.clash.choose')}"]`));
    const value = async (/** @type {string} */ id) => String((await datasets.query(id))[0][0]);
    return {
      async start(/** @type {string} */ id) { history.replaceState(null, '', location.pathname + location.search); shell = await D.require('app').start(root); await shell.reloadDatasets(); shell.store.set({ selectedId: id }); return value(id); },
      value,
      /** Changes the only row and saves, as the app does after an edit. */
      async change(/** @type {string} */ id, /** @type {string} */ to) { const { engine } = await datasets.ensureOpen(id); await engine.run('update data set a = ?', [to]); datasets.scheduleSave(id, 0); await until(() => datasets.inClash(id) || !(datasets.hasPendingSaves(id) || datasets.holds(id)), 'saved or asked'); return datasets.inClash(id); },
      /** Changes the only row without saving it yet, as in the moment before the app saves by itself; `save` is that moment. */
      async edit(/** @type {string} */ id, /** @type {string} */ to) { const { engine } = await datasets.ensureOpen(id); await engine.run('update data set a = ?', [to]); datasets.scheduleSave(id, 600000); return true; },
      async save(/** @type {string} */ id) { datasets.scheduleSave(id, 0); await until(() => datasets.inClash(id) || !(datasets.hasPendingSaves(id) || datasets.holds(id)), 'saved or asked'); return datasets.inClash(id); },
      asked: () => !!toast(),
      /** Chooses with the pointer: the message's button, and the answer in the dialog. @returns {Promise<string>} the dataset open then */
      async choose(/** @type {string} */ id, /** @type {string} */ what) {
        await until(toast, 'the message'); point(await still(() => { const said = toast(); return said && said.querySelector(`dm-button[label="${t('datasets.clash.choose')}"]`); })); const body = await until(() => document.querySelector(`[data-clash="${id}"]`), 'the dialog'); await wait(300);
        point(body.closest('dialog').querySelector(`[data-clash-choice="${what}"]`)); await until(() => !datasets.inClash(id) && !toast(), 'the choice'); await until(() => !datasets.hasPendingSaves(id), 'it is saved'); await wait(300); return shell.store.get().selectedId;
      },
      /** The tab is taken up again, as the browser tells it. */
      async look() { await datasets.lookAgain(); return true; },
      end() { root.remove(); document.querySelectorAll('.dm-toast').forEach((x) => x.remove()); return true; },
    };
  }

  if (/[?&]tab=other/.test(location.search)) {
    test('real tabs: the other tab', async () => {
      const opener = /** @type {any} */ (window.opener); const me = /** @type {any} */ (person());
      window.addEventListener('message', async (ev) => {
        const m = ev.data; if (!m || m.kind !== 'real-tabs' || !m.call) return;
        try { opener.postMessage({ kind: 'real-tabs', no: m.no, answer: await me[m.call](...m.args) }, '*'); } catch (err) { opener.postMessage({ kind: 'real-tabs', no: m.no, error: String((err && /** @type {any} */ (err).message) || err) }, '*'); }
      });
      opener.postMessage({ kind: 'real-tabs', ready: true }, '*'); await new Promise(() => {}); // until the first tab closes it
    }, 900000);
    return;
  }

  test('real tabs: the same dataset changed in two windows of the browser is asked about in the one that saves last, and the choice is made with the pointer (P-2346)', async (assert) => {
    const url = new URL(location.href); url.search = '?files=real-tabs&tab=other'; url.hash = '';
    /** @type {Map<number, {resolve: (v: any) => void, reject: (e: any) => void}>} */ const waiting = new Map(); let ready = false; let no = 0; const made = /** @type {string[]} */ ([]);
    const hear = (/** @type {MessageEvent} */ ev) => { const m = ev.data; if (!m || m.kind !== 'real-tabs') return; if (m.ready) { ready = true; return; } const w = waiting.get(m.no); if (!w) return; waiting.delete(m.no); if (m.error) w.reject(new Error('in the other tab: ' + m.error)); else w.resolve(m.answer); };
    window.addEventListener('message', hear);
    const other = window.open(url.href, '_blank', 'popup,width=1200,height=800'); if (!other) { window.removeEventListener('message', hear); return 'skipped: this browser lets no page open a window without a press (tools/run-tests.ps1 allows it)'; }
    const there = (/** @type {string} */ call, /** @type {any[]} */ ...args) => new Promise((resolve, reject) => { const mine = ++no; waiting.set(mine, { resolve, reject }); other.postMessage({ kind: 'real-tabs', no: mine, call, args }, '*'); setTimeout(() => { if (waiting.delete(mine)) reject(new Error('no answer from the other tab: ' + call)); }, 60000); });
    const here = person();
    try {
      const { id } = await datasets.create({ name: NAME, columns: [{ name: 'a', type: 'text', label: 'a' }], rows: [['först']] }); made.push(id); await datasets.flushSaves();
      await until(() => ready, 'the other tab', 180000); assert.deepEqual([await here.start(id), await there('start', id)], ['först', 'först'], 'both see the same storage');

      // The other tab saves first; this one saves last, is asked, and keeps its own.
      await here.edit(id, 'min'); assert.equal(await there('change', id, 'andras'), false, 'the first to save is not asked'); assert.equal(await here.save(id), true, 'the last is'); assert.equal(await here.value(id), 'min', 'and nothing is taken from it');
      await here.choose(id, 'mine'); await there('look'); await until(async () => (await there('value', id)) === 'min', 'the other tab reads what was kept'); assert.equal(await there('asked'), false, 'without a question');

      // Now the other tab is the last, and takes the one saved here.
      await there('edit', id, 'andras två'); assert.equal(await here.change(id, 'min två'), false); assert.equal(await there('save', id), true); await there('choose', id, 'theirs'); assert.deepEqual([await there('value', id), await here.value(id)], ['min två', 'min två'], 'both have the same');

      // And both are kept: the copy is made where the choice was, and is there in the other tab.
      await here.edit(id, 'min tre'); assert.equal(await there('change', id, 'andras tre'), false); assert.equal(await here.save(id), true); const copy = await here.choose(id, 'copy'); made.push(copy); assert.ok(copy && copy !== id, 'the copy is opened');
      assert.deepEqual([await here.value(id), await here.value(copy), await there('value', id), await there('value', copy)], ['andras tre', 'min tre', 'andras tre', 'min tre']);
    } finally { other.close(); window.removeEventListener('message', hear); here.end(); await wait(300); for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 420000);
})();
