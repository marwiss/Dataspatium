// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the inspector's sections (ui/bearbeta/inspector-sections, B-153, B-154, F589): Fråga AI a section that opens and
 * closes the view's AI and remembers its fold, the other sections folded while a tool works with a fold by hand kept until the tool
 * is let go, a card headed by its own heading, and a section that stands alone shown without its heading.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('ai.section');
  const { test } = D.require('tests/harness');
  const sections = D.require('ui/bearbeta/inspector-sections');
  const tree = D.require('ui/tree');
  const { h } = D.require('ui/base');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(20); }
  }
  /** A box on the page for the sections, removed after. */
  async function inBox(fn) {
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute; left:-10000px; width:320px;';
    document.body.appendChild(box);
    try { return await fn(box); } finally { box.remove(); }
  }
  const VIEW = 'test-inspector';

  test('inspector sections: Fråga AI opens and closes the AI by its heading, and the fold is remembered per view', async (assert) => {
    const memory = tree.memory(sections.AI_MEMORY, false);
    await memory.ready;
    memory.setOpen(VIEW, false);
    await inBox(async (box) => {
      const calls = [];
      const panel = h('div', { 'data-test-ai': '' });
      const draw = (shown) => sections.ai({ view: VIEW, shown, panel, toggleAttr: 'data-test-ai-toggle', onOpen: () => calls.push('open'), onClose: () => calls.push('close') });
      let el = draw(false);
      box.replaceChildren(el);
      const head = /** @type {HTMLElement} */ (el.querySelector('summary[data-test-ai-toggle]'));
      assert.ok(head && el.hasAttribute('data-ai-section') && head.getAttribute('data-tip'), 'a section with the hook and a tip on its heading');
      assert.ok(!box.querySelector('[data-test-ai]'), 'folded, no panel');
      head.click();
      await waitFor(() => calls.length === 1, 3000, 'opened');
      assert.deepEqual(calls, ['open']);
      assert.ok(await sections.remembered(VIEW), 'the fold remembered');
      el = draw(true);
      box.replaceChildren(el);
      assert.ok(box.querySelector('[data-test-ai]') && /** @type {any} */ (el).details.open, 'drawn open with the panel in it');
      /** @type {HTMLElement} */ (el.querySelector('summary')).click();
      await waitFor(() => calls.length === 2, 3000, 'closed');
      assert.deepEqual(calls, ['open', 'close']);
      assert.ok(!(await sections.remembered(VIEW)), 'and remembered folded');
    });
    return 'ok';
  });

  test('inspector sections: while a tool works the sections start folded, a fold by hand lasts until the tool is let go, and Fråga AI folds unless held', async (assert) => {
    await inBox(async (box) => {
      const make = (working) => sections.fold({ view: VIEW, id: 'facts', heading: 'Fakta', memory: 'test.inspector', working }, h('p', { text: 'x' }));
      let el = make(true);
      box.replaceChildren(el);
      assert.ok(!(/** @type {any} */ (el).details.open), 'folded while a tool works');
      /** @type {HTMLElement} */ (el.querySelector('summary')).click();
      await waitFor(() => /** @type {any} */ (el).details.open, 3000, 'opened by hand');
      await wait(30);
      el = make(true);
      box.replaceChildren(el);
      assert.ok(/** @type {any} */ (el).details.open, 'opened by hand, it stays open while the tool works');
      sections.fold({ view: VIEW, id: 'other', heading: 'Annat', memory: 'test.inspector', working: false });
      el = make(true);
      assert.ok(el.hasAttribute('closed'), 'the tool let go and chosen again: folded again');
      const held = sections.fold({ view: VIEW, id: 'changes', heading: 'Ändringar', memory: 'test.inspector', working: true, held: true });
      assert.ok(!held.hasAttribute('closed'), 'a held section stays open while a tool works');
      const ai = sections.ai({ view: VIEW, shown: true, panel: h('div'), working: true, toggleAttr: 'data-x', onOpen() {}, onClose() {} });
      const busy = sections.ai({ view: VIEW, shown: true, panel: h('div'), working: true, held: true, toggleAttr: 'data-x', onOpen() {}, onClose() {} });
      assert.ok(ai.hasAttribute('closed') && !busy.hasAttribute('closed'), 'Fråga AI folds while a tool works, unless the AI is busy');
      const tool = sections.tool({ heading: 'Ny vägg · Plan 1', tip: 'Ritar en vägg', attrs: { 'data-x-tool': '' } }, h('div'));
      assert.ok(!tool.hasAttribute('closed') && tool.classList.contains('dm-inspector-tool') && tool.getAttribute('heading') === 'Ny vägg · Plan 1', 'the tool\'s section open, headed by the tool');
    });
    return 'ok';
  });

  test('inspector sections: a card is headed by its own heading, and a section alone is shown without one (F589)', async (assert) => {
    await inBox(async (box) => {
      const card = h('div', { class: 'dm-card' }, h('h4', { text: 'Faser' }), h('p', { text: 'innehåll' }));
      const el = sections.fromCard({ view: VIEW, id: 'phases', heading: 'Reserv', memory: 'test.inspector' }, card);
      box.replaceChildren(el);
      assert.equal(el.getAttribute('heading'), 'Faser', 'the card\'s heading');
      assert.ok(!card.classList.contains('dm-card') && getComputedStyle(/** @type {Element} */ (card.querySelector('h4'))).display === 'none', 'not drawn twice');
      const lone = sections.fold({ view: VIEW, id: 'one', heading: 'Ensam', memory: 'test.inspector', attrs: { 'data-x-lone': '7' } }, h('p', { 'data-x-body': '' }));
      sections.place(box, [lone, null]);
      const plain = /** @type {HTMLElement} */ (box.firstElementChild);
      assert.ok(plain && plain.tagName === 'DIV' && plain.getAttribute('data-x-lone') === '7' && plain.querySelector('[data-x-body]') && !box.querySelector('summary'), 'alone: its content without a heading, its hooks kept');
      const ai = sections.ai({ view: VIEW, shown: false, toggleAttr: 'data-x', onOpen() {}, onClose() {} });
      sections.place(box, [ai]);
      assert.ok(box.querySelector('summary[data-x]'), 'Fråga AI alone keeps its heading, which opens it');
      sections.place(box, [sections.fold({ view: VIEW, id: 'a', heading: 'A', memory: 'test.inspector' }), sections.fold({ view: VIEW, id: 'b', heading: 'B', memory: 'test.inspector' })]);
      assert.equal(box.querySelectorAll('dm-collapsible').length, 2, 'two are two sections');
    });
    return 'ok';
  });

  test('inspector sections: the count of a long heading stands clear of the buttons, also when they grow', async (assert) => {
    // The width of the buttons is told by a ResizeObserver, which is called as a frame is drawn: Firefox draws none while a page is new,
    // and this test can be among the first of a run.
    const t0 = performance.now(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const drawn = Math.round(performance.now() - t0);
    await inBox(async (box) => {
      const el = /** @type {any} */ (h('dm-collapsible', { heading: 'Personuppgifter och upprepade program i ägarhistoriken', count: '2', closed: '' }));
      const button = h('button', { type: 'button' }); button.style.cssText = 'width:60px; height:20px; padding:0;';
      el.actions = [button];
      box.replaceChildren(el);
      const count = /** @type {HTMLElement} */ (el.querySelector('.dm-collapsible-count'));
      const clear = () => { const c = count.getBoundingClientRect(); return c.width > 0 && c.right <= button.getBoundingClientRect().left; };
      await waitFor(clear, 3000, 'the count beside the button');
      button.style.width = '120px';
      await waitFor(clear, 3000, 'the count beside the grown button');
      assert.ok(clear());
    });
    return `the page draws after ${drawn} ms`;
  });
})();
