// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the walks with Python share (tests/gang-python, tests/gang-approve): a part chosen by its row in Struktur, the steps previewed and approved by their buttons, and the made file read
 * here, line for line, so that what the app says is held against the file and not against itself.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/gang-steps', ['tests/gang'], (gang) => {
    const { take, waitFor, wait } = gang;
    const python = () => new URLSearchParams(location.search).get('python') === '1';
    /** A STEP file as its lines: the class and the arguments of each, and what a line leads to. @param {string} text */
    function lines(text) {
      const all = new Map(Array.from(text.matchAll(/^#(\d+)\s*=\s*([A-Z0-9_]+)\s*\(([\s\S]*?)\)\s*;\s*$/gm), (m) => [Number(m[1]), { id: Number(m[1]), cls: m[2], args: m[3] }]));
      const refs = (/** @type {string} */ s) => Array.from(String(s).matchAll(/#(\d+)/g), (m) => Number(m[1]));
      /** Every line reached from one. @param {number[]} from */
      const from = (from) => { const seen = new Set(from); const left = from.slice(); while (left.length) for (const x of refs((all.get(Number(left.pop())) || { args: '' }).args)) if (!seen.has(x)) { seen.add(x); left.push(x); } return Array.from(seen, (x) => all.get(x)).filter(Boolean); };
      const of = (/** @type {RegExp} */ cls) => Array.from(all.values()).filter((x) => cls.test(x.cls));
      const named = (/** @type {RegExp} */ cls, /** @type {string} */ name) => of(cls).find((x) => x.args.includes(`'${name}'`));
      return { all, refs, from, of, named, text };
    }
    const file = async (/** @type {string} */ id) => lines(new TextDecoder().decode((await D.require('data/model').original(id)).bytes));
    async function draw(g, w, text, name, title) { const ds = await take(text, name, { format: 'model' }, title); w.at.made.push(ds.id); await wait(1500); await g.show(ds, 'rita'); await waitFor(() => g.seen('[data-model-frame] .dm-model-host canvas').length, 90000, 'the model drawn'); await wait(800); return ds; }
    /** A part by its row in Struktur, in the structure named. */
    async function part(g, name, structure) {
      if (!g.seen('[data-model-structure-tree]').length) { await g.press('Struktur', { inside: '.dm-left' }); await waitFor(() => g.seen('[data-model-structure-tree]').length, 15000, 'the tree'); }
      if (structure) { await g.choose(g.seen('[data-model-structure-choose]')[0], structure); await wait(800); }
      const search = g.seen('[data-model-structure-search]')[0]; if (search) { await g.write(search, name); await wait(1000); }
      const row = () => g.seen('.dm-left [data-model-structure-tree] [data-part="main"]').find((x) => x.textContent.includes(name)); const el = await waitFor(row, 10000, `the row ${name}; ${g.read('.dm-left').slice(-500)}`); const why = await g.at(el); if (why) throw new Error(`the row ${name} is ${why}`); await wait(700);
    }
    /** The steps that wait, previewed and approved by their buttons; what the app says of it. */
    async function approve(g, id) {
      await waitFor(() => g.seen('[data-ai-preview]').length, 20000, 'Ändringar; ' + g.read('.dm-right').slice(0, 700)); await wait(500); g.say('the steps: ' + g.read('.dm-right').slice(0, 900));
      const was = new TextDecoder().decode((await D.require('data/model').original(id)).bytes); await g.press('Förhandsvisa', { inside: '[data-ai-preview]' }); const ready = () => { const b = /** @type {any} */ (g.seen('[data-ai-approve]')[0]); return b && !b.disabled && !b.hasAttribute('loading') && !g.seen('[data-ai-preview][loading]').length ? b : null; };
      await wait(1500); await waitFor(ready, 280000, 'the preview; ' + g.read('.dm-toast')); g.say('previewed: ' + g.read('.dm-right').slice(0, 1200)); await g.press('Godkänn', { inside: '[data-ai-approve]' });
      const told = new Set(); await waitFor(async () => { for (const el of g.seen('.dm-toast')) told.add(el.textContent.replace(/\s+/g, ' ').trim()); if (g.top()) { g.say('asked: ' + g.read()); await g.press(/^(Ta bort och godkänn|Godkänn|Ja)/, { inside: 'dialog[open]' }); await wait(400); } return new TextDecoder().decode((await D.require('data/model').original(id)).bytes) !== was; }, 200000, 'the model changed');
      await wait(800); for (const el of g.seen('.dm-toast')) told.add(el.textContent.replace(/\s+/g, ' ').trim()); const said = Array.from(told).join(' || '); g.say('approved: ' + said); return said;
    }
    return { python, lines, file, draw, part, approve };
  });
})();
