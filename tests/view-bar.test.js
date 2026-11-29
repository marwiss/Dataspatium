// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for dm-view-bar (ui/view-bar, F146): only the buttons a view has callbacks for, each with its tip and key, the keys in the
 * view and in the bar (not in a field), the choice tools pressed as the view says, and Avmarkera off with nothing chosen.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const viewBar = D.require('ui/view-bar');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (el, k, extra = {}) => el.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, extra)));

  test('view bar: only the view\'s buttons, with tips and keys, the keys in the view, the tools pressed as the view says', async (assert) => {
    const calls = [];
    const st = { mode: '', chosen: 0 };
    const act = (id) => () => { calls.push(id); };
    const target = document.createElement('div'); target.tabIndex = 0;
    const field = document.createElement('input');
    target.appendChild(field);
    const bar = viewBar.create({ actions: { panLeft: act('panLeft'), panRight: act('panRight'), zoomIn: act('zoomIn'), zoomOut: act('zoomOut'), fit: act('fit'), select: () => { st.mode = 'select'; }, selectBox: () => { st.mode = 'box'; }, deselect: () => { st.chosen = 0; calls.push('deselect'); } }, target, state: () => st });
    document.body.append(target, bar);
    try {
      const tools = Array.from(bar.querySelectorAll('[data-view-tool]')).map((b) => b.getAttribute('data-view-tool'));
      assert.deepEqual(tools, ['panLeft', 'panRight', 'zoomIn', 'zoomOut', 'fit', 'select', 'selectBox', 'deselect'], 'only the buttons the view supports, in order');
      assert.equal(bar.getAttribute('role'), 'toolbar');
      const tip = (id) => { const b = bar.querySelector(`[data-view-tool="${id}"] button`); return b ? b.getAttribute('data-tip') : ''; };
      assert.equal(tip('panLeft'), `${t('viewbar.panLeft')} (←)`, 'the tip names the key');
      assert.ok(Array.from(bar.querySelectorAll('button')).every((b) => b.getAttribute('aria-label')), 'every button has a name');
      const icons = Array.from(bar.querySelectorAll('[data-view-tool]')).map((b) => b.getAttribute('icon'));
      assert.deepEqual(icons, ['chevron-left', 'chevron-right', 'plus', 'minus', 'scan-line', 'mouse-pointer-2', 'square-dashed', 'x'], 'the icons of the app\'s set');
      assert.ok(icons.every((n) => D.assets.info(`lucide/icons/${n}.svg`)), 'every icon ships with the app');
      // Keys in the view.
      key(target, 'ArrowLeft'); key(target, '+'); key(target, 'f'); key(field, 'ArrowRight');
      await wait(20);
      assert.deepEqual(calls, ['panLeft', 'zoomIn', 'fit'], 'the keys in the view, not in a field: ' + calls.join(','));
      // The choice tools follow the view's state.
      const pressed = (id) => bar.querySelector(`[data-view-tool="${id}"] button`).getAttribute('aria-pressed');
      assert.ok(/** @type {any} */ (bar.querySelector('[data-view-tool="deselect"]')).disabled, 'Avmarkera off with nothing chosen');
      /** @type {HTMLElement} */ (bar.querySelector('[data-view-tool="selectBox"] button')).click();
      await wait(20);
      assert.equal(pressed('selectBox'), 'true'); assert.equal(pressed('select'), 'false');
      st.chosen = 2; bar.sync();
      assert.ok(!(/** @type {any} */ (bar.querySelector('[data-view-tool="deselect"]')).disabled), 'Avmarkera on with something chosen');
      key(target, 'Escape');
      await wait(20);
      assert.ok(calls.includes('deselect') && st.chosen === 0, 'Escape clears the choice');
      // A view with no callbacks has no bar.
      const none = viewBar.create({ actions: {} });
      document.body.appendChild(none);
      assert.ok(none.hidden, 'hidden without tools');
      none.remove();
    } finally { target.remove(); bar.remove(); }
  });
})();
