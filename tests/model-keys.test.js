// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of Modellera's two-letter shortcuts (P-118, ui/bearbeta/model-keys): every tool has its own, and only in the view. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  test('model keys: every tool and panel has two letters of its own, which work in the view, not in a field, with Ctrl, while walking or too late', async (assert) => {
    await D.ensure(['bearbeta'], () => null);
    const keys = D.require('ui/bearbeta/model-keys'); const tools = D.require('ui/bearbeta/model-tools');
    const names = tools.GROUPS.flatMap(([, list]) => list).concat(['batch', 'phases', 'anyclass']);
    assert.deepEqual(names.filter((n) => !keys.KEYS[n]), [], 'every tool has letters');
    const all = Object.values(keys.KEYS);
    assert.equal(new Set(all).size, all.length, 'each its own');
    assert.ok(all.every((k) => /^[A-Z]{2}$/.test(k) && !/^[FO]/.test(k)), 'none begins as the view\'s own F and O');
    const view = document.createElement('div'); view.tabIndex = 0;
    const field = document.createElement('input'); view.appendChild(field);
    document.body.appendChild(view);
    const ran = []; const seen = []; let walking = false;
    let chosen = false; let removed = 0;
    const off = keys.attach([view, null], { run: (name) => ran.push(name), busy: () => walking, remove: () => { if (chosen) removed++; return chosen; } });
    view.addEventListener('keydown', (ev) => seen.push(ev.key));
    const press = (key, el = view, more = {}) => el.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key, bubbles: true, cancelable: true }, more)));
    try {
      press('w'); press('a');
      assert.deepEqual([ran, seen], [['wall'], ['w']], 'the second letter is taken');
      press('x'); press('r'); press('f');
      assert.deepEqual([ran.slice(1), seen.includes('f')], [['roof'], false], 'F as a second letter does not fit the view');
      press('w', field); press('a', field); press('w', view, { ctrlKey: true }); press('a');
      walking = true; press('w'); press('a'); walking = false;
      press('w'); press('1'); press('a');
      assert.equal(ran.length, 2, 'nowhere else');
      press('Delete'); chosen = true; press('Delete', field); press('Delete', view, { ctrlKey: true });
      assert.equal(removed, 0, 'Delete does nothing with nothing chosen, in a field or with Ctrl');
      assert.equal(press('Delete'), false, 'Delete is taken'); assert.equal(removed, 1, 'and takes the chosen away');
      off(); press('Delete'); assert.equal(removed, 1); press('d'); press('r');
      assert.equal(ran.length, 2, 'and not after the view is gone');
    } finally { view.remove(); }
    return 'ok';
  });
})();
