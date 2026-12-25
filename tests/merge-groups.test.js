// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for what a merge says and leaves (P-2325): both sides' own application, person and organisation are one in the merged file,
 * since the schema wants an application once (G718); a wall both moved is one row in Dela with how far each moved it, one choice for all
 * its conflicts and names without the file's codes (G716, G725); a press without a choice says so beside the button (G717); and with
 * every choice for the latest version the merge says that nothing of one's own is left (G728).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const ifcMerge = D.require('data/ifc-merge');
  const enc = new TextEncoder(); const dec = new TextDecoder();
  const g = (/** @type {string} */ n) => '1MergeGroups' + n.padStart(10, '0');
  /** Who made a change, as an app writes it when the file has none: the ids from `n`. */
  const maker = (/** @type {number} */ n, /** @type {string} */ version) => [`#${n}=IFCPERSON($,'Exempel',$,$,$,$,$,$);`, `#${n + 1}=IFCORGANIZATION($,'Exempelbolaget',$,$,$);`,
    `#${n + 2}=IFCPERSONANDORGANIZATION(#${n},#${n + 1},$);`, `#${n + 3}=IFCAPPLICATION(#${n + 1},'${version}','Exempelappen','exempelappen');`, `#${n + 4}=IFCOWNERHISTORY(#${n + 2},#${n + 3},$,.ADDED.,$,$,$,${1700000000 + n});`];
  /** A file with a wall and its quantities. @param {{x?: number, area?: string, more?: string[], history?: string, name?: string}} [o] */
  const model = (o = {}) => `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('m.ifc','2026-12-01T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4X3_ADD2'));\nENDSEC;\nDATA;\n${[
    `#1=IFCPROJECT('${g('1')}',$,'Projekt',$,$,$,$,(#4),#3);`, '#2=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#3=IFCUNITASSIGNMENT((#2));', "#4=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#5,$);",
    '#5=IFCAXIS2PLACEMENT3D(#6,$,$);', '#6=IFCCARTESIANPOINT((0.,0.,0.));',
    `#10=IFCWALL('${g('10')}',${o.history || '$'},'${o.name || 'Ytterv\\X2\\00E4\\X0\\gg'}',$,$,#11,$,$,$);`, '#11=IFCLOCALPLACEMENT($,#12);', '#12=IFCAXIS2PLACEMENT3D(#13,$,$);', `#13=IFCCARTESIANPOINT((${o.x || 0}.,0.,0.));`,
    `#20=IFCQUANTITYAREA('GrossSideArea',$,$,${o.area || '10.'},$);`, `#21=IFCELEMENTQUANTITY('${g('21')}',$,'Qto_WallBaseQuantities',$,$,(#20));`, `#22=IFCRELDEFINESBYPROPERTIES('${g('22')}',$,$,$,(#10),#21);`,
  ].concat(o.more || []).join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
  const count = (/** @type {string} */ text, /** @type {string} */ cls) => (text.match(new RegExp('=' + cls + '\\(', 'g')) || []).length;
  const merge = (/** @type {string} */ ours, /** @type {string} */ theirs, /** @type {any} */ options) => ifcMerge.merge(enc.encode(model()), enc.encode(ours), enc.encode(theirs), options);

  test('merge groups (G718): the application, the person and the organisation both sides added are one in the merged file, and an application in two versions stays two, named apart', async (assert) => {
    const wall = (/** @type {number} */ id, /** @type {number} */ history) => `#${id}=IFCWALL('${g(String(id))}',#${history},'Ny ${id}',$,$,$,$,$,$);`;
    for (const version of ['1.0', '1.1']) {
      const got = await merge(model({ more: maker(30, version).concat(wall(41, 34)) }), model({ more: maker(50, '1.0').concat(wall(61, 54)) }), {});
      assert.ok(got.ok, version + ': clean');
      const text = dec.decode(got.bytes);
      assert.deepEqual(['IFCAPPLICATION', 'IFCPERSON', 'IFCORGANIZATION', 'IFCPERSONANDORGANIZATION', 'IFCOWNERHISTORY'].map((x) => count(text, x)), [version === '1.0' ? 1 : 2, 1, 1, 1, 2], version + ': one of each, an application per version, and both histories: ' + text);
      const defined = new Set(Array.from(text.matchAll(/^#(\d+)=/gm), (m) => m[1]));
      assert.ok(Array.from(text.slice(text.indexOf('DATA;')).replace(/'(?:[^']|'')*'/g, "''").matchAll(/#(\d+)/g), (m) => m[1]).every((x) => defined.has(x)), 'nothing points at a record that went: ' + text);
      assert.ok(text.includes("'1.0','Exempelappen','exempelappen')") && text.includes("'Ny 41'") && text.includes("'Ny 61'"), 'the latest version\'s application, and both walls');
      assert.equal(text.includes("'1.1','Exempelappen','exempelappen 1.1')"), version === '1.1', 'the further version carries its number: ' + text);
    }
    return 'ok';
  }, 60000);

  test('merge groups (G716, G717, G725): a wall both moved is one row with how far, one choice for all its conflicts, and a word when nothing is chosen', async (assert) => {
    await D.ensure(['dela']);
    const { groupsOf, headOf, choiceList } = D.require('ui/share/conflict-groups');
    const ours = model({ x: 1400, area: '12.' }); const theirs = model({ x: 400, area: '11.' });
    const got = await merge(ours, theirs, {});
    const list = ifcMerge.details(got.conflicts, { versionIndex: 5 });
    assert.equal(list.length, 2, 'the point and the area: ' + JSON.stringify(list.map((x) => x.key)));
    const groups = groupsOf(list);
    assert.equal(groups.length, 1, 'one wall');
    const side = t('cde.merge.side.theirs', { latest: '5' }); const head = headOf(groups[0], { theirs: side });
    assert.ok(head.startsWith('Ytterv\u00e4gg') && !head.includes('X2'), 'its name without the file\'s codes: ' + head);
    assert.ok(/1[.,]4 m/.test(head) && /0[.,]4 m/.test(head) && head.includes(side) && head.includes(t('cde.merge.side.ours')), 'how far each moved it: ' + head);
    assert.ok(!D.require('ui/thing-words').mergeName(list[0]).includes('X2'), 'nor in the row under it');
    /** @type {Record<string, string>} */ const picks = {}; let applied = 0;
    const out = choiceList(list, picks, (x) => String(x.key), (x) => ifcMerge.choosable(x), { row: 'data-cde-merge-conflict', theirs: side, apply: () => { applied++; } });
    const box = document.createElement('div'); box.append(...out.rows, /** @type {HTMLElement} */ (out.controls)); document.body.appendChild(box);
    try {
      assert.equal(box.querySelectorAll('[data-cde-merge-element]').length, 1); assert.equal(box.querySelectorAll('details [data-cde-merge-conflict]').length, 2, 'the conflicts under it');
      const go = /** @type {any} */ (box.querySelector('[data-cde-merge-apply]')); const said = /** @type {any} */ (box.querySelector('[data-cde-merge-unchosen]'));
      go.click(); assert.equal(said.textContent, t('cde.merge.choice.empty'), 'told beside the button'); assert.equal(applied, 0);
      const set = (/** @type {any} */ el, /** @type {string} */ v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      const whole = /** @type {any} */ (box.querySelector('[data-cde-merge-pick-element]')); const inner = /** @type {any[]} */ (Array.from(box.querySelectorAll('[data-cde-merge-pick]')));
      set(whole, 'theirs');
      assert.deepEqual(Object.values(picks), ['theirs', 'theirs'], 'the choice is for all of them'); assert.ok(inner.every((x) => x.value === 'theirs') && !said.textContent, 'shown on each, and the word gone');
      set(inner[0], 'ours'); assert.equal(whole.value, '', 'chosen apart, the element has no choice of its own'); set(whole, 'ours'); assert.ok(inner.every((x) => x.value === 'ours'));
      go.click(); assert.equal(applied, 1);
    } finally { box.remove(); }
    const mine = await merge(ours, theirs, { choices: picks });
    assert.ok(mine.ok && dec.decode(mine.bytes).includes('(1400.,0.,0.)') && dec.decode(mine.bytes).includes(',12.,'), 'the whole of my move');
    assert.equal(mine.nothing, false, 'which is something to propose');
    return 'ok';
  }, 60000);

  test('merge groups (G728): with the latest version chosen everywhere nothing of one\'s own is left, but a wall of one\'s own still is', async (assert) => {
    const more = maker(30, '1.0'); const theirs = model({ x: 400, more: maker(50, '1.0') });
    const none = await merge(model({ x: 1400, more }), theirs, { choices: { '*': 'theirs' } });
    assert.ok(none.ok && none.nothing === true, 'nothing left: ' + dec.decode(none.bytes));
    const wall = await merge(model({ x: 1400, more: more.concat(`#41=IFCWALL('${g('41')}',#34,'Min',$,$,$,$,$,$);`) }), theirs, { choices: { '*': 'theirs' } });
    assert.ok(wall.ok && wall.nothing === false, 'the wall is left');
    return 'ok';
  }, 60000);
})();
