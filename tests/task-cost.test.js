// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The common tasks measured (P-3145): what is counted and how stands in tests/task-cost.js. Only when asked for, ?files=task-cost, so in a
 * commit message of a prov/ branch [files=task-cost] [768]. The log has a line MATT for every press and a table at the end. A figure
 * that changes fails nothing; a task that cannot be done to its end does.
 *
 * Each task is walked twice: the counts of both are to agree, and are told when they do not; the time is told for both.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const cost = D.require('tests/task-cost');
  const asked = /(^|,)(tests\/)?task-cost(\.test\.js)?(,|$)/.test(new URLSearchParams(location.search).get('files') || '');
  const say = (/** @type {string} */ text) => console.log('DATASPATIUM-LOG: MATT | ' + text);
  const COUNTS = ['clicks', 'typed', 'keys', 'dialogs', 'files', 'modes', 'scrolls', 'far', 'longest', 'wordless', 'read', 'seenMean', 'seenMost', 'endWords', 'messages'];
  const done = /** @type {any[]} */ ([]);

  test('task cost: the words on a page are counted as a person sees them', async (assert) => {
    const box = document.createElement('div'); box.style.cssText = 'position:fixed; inset:0; z-index:9999; background:#fff;';
    const part = (/** @type {string} */ css, /** @type {string} */ text) => { const el = document.createElement('div'); el.style.cssText = css; el.textContent = text; box.append(el); return el; };
    document.body.append(box);
    try {
      // A message left by an earlier test lies in the top layer, over the box: its words are not of this page.
      const over = cost.seen();
      part('', 'ett två – tre'); part('display:none', 'dolt'); part('visibility:hidden', 'dolt'); part('opacity:0', 'dolt'); part('height:20px; overflow:hidden; line-height:20px; width:60px', 'syns\nborta borta borta borta'.replace('\n', ' '));
      part('position:absolute; top:-100px', 'utanför'); part('position:absolute; top:200px', 'under'); part('position:absolute; top:190px; left:0; width:300px; height:60px; background:#fff', '');
      const field = document.createElement('input'); field.value = 'fyra fem'; box.append(field); const table = document.createElement('table'); table.innerHTML = '<thead><tr><th>rubrik</th></tr></thead><tbody><tr><td>cell cell</td></tr></tbody>'; box.append(table);
      const all = cost.seen(); assert.deepEqual({ words: all.words - over.words, data: all.data - over.data }, { words: 3 + 1 + 2 + 1, data: 2 });
    } finally { box.remove(); }
    return 'ok';
  });

  for (const task of cost.TASKS) test(`task cost: ${task.name}`, async () => {
    if (!asked) return 'skipped: measured with ?files=task-cost';
    const one = await cost.measure(task); if (!one) return 'skipped: measured with ?python=1'; const two = await cost.measure(task); done.push({ one, two });
    say(`== ${task.id}: ${task.name}; från ${task.from}; svaret: ${one.said}`);
    for (const s of one.steps) { say(`${task.id} | steg: ${s.label} | appen ${s.ms} ms`); for (const p of s.presses) say(`${task.id} |   ${p.kind} "${p.on.slice(0, 80)}"${p.chosen ? ` -> "${p.chosen}"` : ''} i ${p.part} | syns ${p.words} ord + ${p.data} i tabell | läsa ${p.read}${p.scrolled ? ` | måste rulla ${p.far.toFixed(1)} fönster` : ''}${p.long > 1.05 ? ` | rutan är ${p.long.toFixed(1)} fönster` : ''}`); }
    const differs = COUNTS.filter((k) => one[k] !== two[k]); if (differs.length) say(`${task.id} | ANDRA GÅNGEN ANNORLUNDA: ` + differs.map((k) => `${k} ${one[k]} -> ${two[k]}`).join(', '));
    const second = two.steps.flatMap((/** @type {any} */ x) => x.presses);
    one.steps.flatMap((/** @type {any} */ x) => x.presses).forEach((/** @type {any} */ a, /** @type {number} */ i) => { const b = second[i]; if (!b || a.words !== b.words || a.read !== b.read || a.on !== b.on) say(`${task.id} | tryck ${i + 1} "${a.on.slice(0, 40)}": syns ${a.words} -> ${b ? b.words : '-'}, läsa ${a.read} -> ${b ? b.read : '-'}`); });
    if (one.asked.length || one.stopped) say(`${task.id} | frågor om nätet: ${one.asked.join(', ') || 'inga'}; stoppade anrop: ${one.stopped}`);
    return `${one.clicks} clicks, ${one.typed} typed, ${one.read} words to read`;
  }, task.python ? 1200000 : 300000);

  test('task cost: the table', async () => {
    if (!asked) return 'skipped: measured with ?files=task-cost';
    say(`regler ${cost.RULES}, fönstrets innermått ${innerWidth}x${innerHeight}, ${D.version || ''}`);
    say('| uppgift | klick | tecken | tangenter | dialoger | filval | lägesbyten | rulla | rulla, fönster | längsta rutan, fönster | utan ord | ord att läsa | ord som syns, medel | ord som syns, mest | ord i slutet | meddelanden | tid 1 (ms) | tid 2 (ms) | långsammast |');
    for (const { one: a, two: b } of done) say(`| ${a.id} | ${a.clicks} | ${a.typed} | ${a.keys} | ${a.dialogs} | ${a.files} | ${a.modes} | ${a.scrolls} | ${a.far} | ${a.longest} | ${a.wordless} | ${a.read} | ${a.seenMean} | ${a.seenMost} | ${a.endWords} | ${a.messages} | ${a.ms} | ${b.ms} | ${a.slowest.label} ${a.slowest.ms} |`);
    return `${done.length} of ${cost.TASKS.length} tasks`;
  });
})();
