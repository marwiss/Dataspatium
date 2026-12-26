// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for what a merge says and leaves (P-2325): both sides' own application, person and organisation are one in the merged file,
 * since the schema wants an application once (G718); a wall both moved is one row in Dela with how far each moved it, one choice for all
 * its conflicts and names without the file's codes (G716, G725); a press without a choice says so beside the button (G717); and with
 * every choice for the latest version the merge says that nothing of one's own is left (G728). A wall two moved is one question with what follows (P-3056), its rooms are
 * worked out before the model goes (P-3061), and the version names the conflict it settles (P-3060).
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
    assert.ok(/1[.,]4 m/.test(head) && /0[.,]4 m/.test(head) && head.includes(side) && head.includes(t('cde.merge.ask', { name: '\u0001', ours: '\u0001', theirs: '\u0001', side }).split('\u0001')[2]), 'how far each moved it: ' + head);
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

  /**
   * An invented house of its own (P-3056): the inner wall 'IV K' with a door between the rooms K and V, as an app writes it, with the
   * rooms' areas and boundaries worked out from the wall; and a door 'Gamla' in the outer wall. A side moves the wall to `x`, writes
   * the boundaries anew under GlobalIds of its own (`own`), and has taken the old door away (`gone`) or only stamped it (`stamp`).
   * @param {{x?: number, own?: string, gone?: boolean, stamp?: boolean}} [o]
   */
  const house = (o = {}) => {
    const x = o.x || 6000; const n = o.own ? (o.own === 'a' ? 300 : 400) : 100; const id = (/** @type {string} */ s) => g(o.own ? o.own + s : s);
    const bound = (/** @type {number} */ k, /** @type {number} */ room, /** @type {number} */ by, /** @type {string} */ name) => [`#${n + k}=IFCRELSPACEBOUNDARY1STLEVEL('${id('9' + k)}',$,'${name}',$,#${room},#${by},#${n + k + 1},.PHYSICAL.,.INTERNAL.,$);`,
      `#${n + k + 1}=IFCCONNECTIONSURFACEGEOMETRY(#${n + k + 2},$);`, `#${n + k + 2}=IFCPLANE(#${n + k + 3});`, `#${n + k + 3}=IFCAXIS2PLACEMENT3D(#${n + k + 4},$,$);`, `#${n + k + 4}=IFCCARTESIANPOINT((${x}.,0.,${k}.));`];
    const placed = (/** @type {number} */ k, /** @type {string} */ to, /** @type {string} */ point) => [`#${k}=IFCLOCALPLACEMENT(${to},#${k + 1});`, `#${k + 1}=IFCAXIS2PLACEMENT3D(#${k + 2},$,$);`, `#${k + 2}=IFCCARTESIANPOINT((${point}));`];
    const area = (/** @type {number} */ k, /** @type {number} */ room, /** @type {number} */ v) => [`#${k}=IFCQUANTITYAREA('NetFloorArea',$,$,${v}.,$);`, `#${k + 1}=IFCELEMENTQUANTITY('${g(String(k + 1))}',$,'Qto_SpaceBaseQuantities',$,$,(#${k}));`, `#${k + 2}=IFCRELDEFINESBYPROPERTIES('${g(String(k + 2))}',$,$,$,(#${room}),#${k + 1});`];
    return model({ more: [
      ...placed(24, '$', `${x}.,0.,0.`), `#30=IFCWALL('${g('30')}',$,'IV K',$,$,#24,$,$,$);`,
      ...placed(31, '#24', '0.,900.,0.'), `#34=IFCOPENINGELEMENT('${g('34')}',$,'Hal K',$,$,#31,$,$,$);`, `#35=IFCRELVOIDSELEMENT('${g('35')}',$,$,$,#30,#34);`,
      ...placed(36, '#31', '0.,0.,0.'), `#39=IFCDOOR('${g('39')}',$,'Dörr K',$,$,#36,$,$,2100.,900.,$,$,$);`, `#40=IFCRELFILLSELEMENT('${g('40')}',$,$,$,#34,#39);`,
      `#50=IFCSPACE('${g('50')}',$,'101',$,$,#51,$,'Kök',.ELEMENT.,.INTERNAL.,$);`, ...placed(51, '$', '0.,0.,0.'), `#60=IFCSPACE('${g('60')}',$,'102',$,$,#61,$,'Vardagsrum',.ELEMENT.,.INTERNAL.,$);`, ...placed(61, '$', `${x}.,0.,0.`),
      ...area(70, 50, x / 100), ...area(80, 60, 120 - x / 100), ...bound(0, 50, 30, 'K wall'), ...bound(10, 60, 30, 'V wall'), ...bound(20, 50, 39, 'K door'),
      ...(o.stamp ? maker(200, '1.0') : []), ...(o.gone ? [] : [`#90=IFCOPENINGELEMENT('${g('90')}',${o.stamp ? '#204' : '$'},'Hal G',$,$,$,$,$,$);`, `#91=IFCRELVOIDSELEMENT('${g('91')}',$,$,$,#10,#90);`, `#92=IFCDOOR('${g('92')}',${o.stamp ? '#204' : '$'},'Gamla',$,$,$,$,$,2100.,900.,$,$,$);`, `#93=IFCRELFILLSELEMENT('${g('93')}',$,$,$,#90,#92);`]),
    ] });
  };
  const houses = (/** @type {any} */ options) => ifcMerge.merge(enc.encode(house()), enc.encode(house({ x: 5600, own: 'a', stamp: true })), enc.encode(house({ x: 6400, own: 'b', gone: true })), options);
  /** The boundaries of a file: whose room, by what, and where the surface stands. @param {string} text */
  const boundaries = (text) => Array.from(text.matchAll(/^#\d+=IFCRELSPACEBOUNDARY1STLEVEL\('[^']*',[^,]*,'([^']*)',\$,#(\d+),#(\d+),#(\d+)/gm), (m) => {
    let at = m[4]; for (let i = 0; i < 3; i++) at = (new RegExp(`^#${at}=[A-Z0-9]+\\(#(\\d+)`, 'm').exec(text) || [])[1];
    return `${m[1]} ${(new RegExp(`^#${at}=IFCCARTESIANPOINT\\(\\((\\d+)`, 'm').exec(text) || [])[1]}`;
  }).sort();

  test('merge groups (P-3056, P-3061): a wall two people moved is one question with the two places and what follows, an answer holds for all of it, and a door only stamped stays deleted', async (assert) => {
    await D.ensure(['dela']);
    const { groupsOf, choiceList, choiceWords } = D.require('ui/share/conflict-groups');
    const got = await houses({}); const list = ifcMerge.details(got.conflicts, { versionIndex: 2 }); const side = t('cde.merge.side.theirs', { latest: '2' });
    assert.ok(list.length > 3, 'conflicts in the file: ' + list.length); assert.equal(groupsOf(list).length, 1, 'one question: ' + JSON.stringify(groupsOf(list).map((x) => [x.key, x.list.map((y) => y.key)])));
    assert.deepEqual(got.resolved.filter((x) => x.untouched && /DOOR$/i.test(String(x.entity))).map((x) => x.chosen), ['theirs'], 'the door the other took away is no question: ' + JSON.stringify(got.resolved.map((x) => [x.entity, x.chosen, x.untouched])));
    // A name both have written is asked about for itself, beside the move.
    const both = await ifcMerge.merge(enc.encode(house()), enc.encode(house({ x: 5600, own: 'a' }).replace("'IV K'", "'IV K1'")), enc.encode(house({ x: 6400, own: 'b' }).replace("'IV K'", "'IV K2'")), {});
    const two = groupsOf(ifcMerge.details(both.conflicts, { versionIndex: 2 })); assert.deepEqual([two.length, two.filter((x) => x.cause).length], [2, 1], 'the move and the name: ' + JSON.stringify(two.map((x) => [x.key, x.list.map((y) => y.key)])));
    /** @type {Record<string, string>} */ const picks = {}; const state = /** @type {any} */ ({});
    const out = choiceList(list, picks, (x) => String(x.key), (x) => ifcMerge.choosable(x), { row: 'data-cde-merge-conflict', theirs: side, note: { max: 2000, state, before: 'Väggen flyttad' } });
    assert.equal(out.asked, 1);
    const box = document.createElement('div'); box.append(...out.rows, /** @type {HTMLElement} */ (out.controls)); document.body.appendChild(box);
    try {
      const asks = /** @type {any} */ (box.querySelector('[data-cde-merge-cause="moved"] .dm-choice-row')).textContent;
      const five = D.require('ui/i18n').formatNumber(5.6) + ' m'; const six = D.require('ui/i18n').formatNumber(6.4) + ' m';
      assert.ok(asks.startsWith(t('cde.merge.ask', { name: 'IV K', ours: five, theirs: six, side })), 'in words: ' + asks);
      assert.ok(['Dörr K', 'Kök', 'Vardagsrum'].every((x) => asks.includes(x)) && asks.includes(t('cde.merge.ask.rooms')) && !/IFC|#\d/.test(asks), 'and what follows: ' + asks);
      const whole = /** @type {any} */ (box.querySelector('[data-cde-merge-pick-element]')); const field = /** @type {any} */ (box.querySelector('[data-cde-merge-message]'));
      assert.equal(field.value, 'Väggen flyttad', 'nothing chosen yet');
      whole.value = 'ours'; whole.dispatchEvent(new Event('change', { bubbles: true }));
      const line = t('cde.merge.said.cause.ours', { name: 'IV K', ours: five, theirs: six, side });
      assert.deepEqual(field.value.split('\n'), ['Väggen flyttad', t('cde.merge.said', { side }), line], 'the choice in the message (P-3060)');
      assert.deepEqual(choiceWords(list, picks, side), [line]);
      field.value = 'Med egna ord'; field.dispatchEvent(new Event('input', { bubbles: true }));
      /** @type {any} */ (box.querySelector('[data-cde-merge-all="theirs"]')).click();
      assert.deepEqual([field.value, state.text], ['Med egna ord', 'Med egna ord'], 'what the person wrote stays');
    } finally { box.remove(); }
    for (const [choices, x] of /** @type {[any, number][]} */ ([[picks, 6400], [{ '*': 'ours' }, 5600], [Object.fromEntries(list.map((y) => [y.key, 'ours'])), 5600]])) {
      const r = await houses({ choices }); assert.ok(r.ok, x + ': ' + JSON.stringify(r.conflicts).slice(0, 300)); const text = dec.decode(r.bytes);
      assert.deepEqual(boundaries(text), [`K door ${x}`, `K wall ${x}`, `V wall ${x}`], x + ': every boundary once, at the wall chosen');
      assert.deepEqual(Array.from(text.matchAll(/'NetFloorArea',\$,\$,(\d+)/g), (m) => Number(m[1])), [x / 100, 120 - x / 100], x + ': the areas follow'); assert.ok(!text.includes("'Gamla'") && !text.includes("'Hal G'"), x + ': the old door is not brought back');
      const defined = new Set(Array.from(text.matchAll(/^#(\d+)=/gm), (m) => m[1])); const loose = Array.from(text.slice(text.indexOf('DATA;')).replace(/'(?:[^']|'')*'/g, "''").matchAll(/#(\d+)/g), (m) => m[1]).filter((k) => !defined.has(k));
      assert.deepEqual(loose, [], 'no reference to a record that went');
    }
    return 'ok';
  }, 60000);

  test('merge groups (P-3083): what the losing side alone worked out from its wall goes back with the choice, and what it meant for itself stays', async (assert) => {
    /** The house with a wall that ends at the inner one. @param {any} o @param {number} [long] */
    const built = (o, long = 6000) => house(o).replace('ENDSEC;\nEND-ISO', [`#510=IFCWALL('${g('110')}',$,'Tv\\X2\\00E4\\X0\\r',$,$,#511,#514,$,$);`, '#511=IFCLOCALPLACEMENT($,#512);', '#512=IFCAXIS2PLACEMENT3D(#513,$,$);', '#513=IFCCARTESIANPOINT((0.,3000.,0.));', '#514=IFCPRODUCTDEFINITIONSHAPE($,$,(#515));', "#515=IFCSHAPEREPRESENTATION(#4,'Body','SweptSolid',(#516));",
      '#516=IFCEXTRUDEDAREASOLID(#517,#5,#519,2700.);', `#517=IFCRECTANGLEPROFILEDEF(.AREA.,$,#518,${long}.,100.);`, `#518=IFCAXIS2PLACEMENT2D(#520,$);`, '#519=IFCDIRECTION((0.,0.,1.));', `#520=IFCCARTESIANPOINT((${long / 2}.,0.));`, `#521=IFCRELCONNECTSPATHELEMENTS('${g('121')}',$,$,$,$,#510,#30,(),(),.ATEND.,.ATPATH.);`,
      `#522=IFCRELSPACEBOUNDARY1STLEVEL('${g('122')}',$,'K tv',$,#50,#510,$,.PHYSICAL.,.INTERNAL.,$);`, 'ENDSEC;', 'END-ISO'].join('\n'));
    // Mine moves the wall and nothing else, as an app that works out no rooms does; theirs has moved it and all that follows.
    const base = built({}); const ours = base.replace('#26=IFCCARTESIANPOINT((6000.', '#26=IFCCARTESIANPOINT((5600.'); assert.ok(ours !== base);
    const theirs = built({ x: 6400 }, 6400).replace("'Kök'", "'Stora rummet'"); const go = (/** @type {string} */ other, /** @type {any} */ o) => ifcMerge.merge(enc.encode(base), enc.encode(ours), enc.encode(other), o);
    const asked = await go(theirs, {}); const list = ifcMerge.details(asked.conflicts, { versionIndex: 2 }); await D.ensure(['dela']); const { groupsOf, headOf } = D.require('ui/share/conflict-groups'); const head = headOf(groupsOf(list)[0], { theirs: 'version 2' });
    assert.ok(['Vardagsrum', 'Tvär', 'Kök'].every((x) => head.includes(x)), 'told before the choice: ' + head);
    const areas = (/** @type {string} */ text) => Array.from(text.matchAll(/'NetFloorArea',\$,\$,(\d+)/g), (m) => Number(m[1])); const long = (/** @type {string} */ text) => Number((/IFCRECTANGLEPROFILEDEF\(\.AREA\.,\$,#518,(\d+)/.exec(text) || [])[1]);
    const mine = await go(theirs, { choices: { '*': 'ours' } }); assert.ok(mine.ok, JSON.stringify(mine.conflicts).slice(0, 300)); const text = dec.decode(mine.bytes);
    assert.deepEqual([areas(text), long(text), /#520=IFCCARTESIANPOINT\(\((\d+)/.exec(text)[1], text.includes('((5600.,0.,0.))'), /#63=IFCCARTESIANPOINT\(\((\d+)/.exec(text)[1]], [[60, 60], 6000, '3000', true, '6000'], 'back to where it was for the wall chosen: ' + text.slice(-3000));
    assert.ok(text.includes("'Stora rummet'"), 'the name they gave the room stays: ' + (/#50=.*/.exec(text) || [])[0]); assert.ok(mine.followed.length === 3 && ifcMerge.tells(mine)[0].includes('Vardagsrum'), 'and it is told: ' + JSON.stringify(mine.followed)); assert.equal(mine.outlines.length, 0);
    const other = await go(theirs, { choices: { '*': 'theirs' } }); assert.deepEqual([areas(dec.decode(other.bytes)), long(dec.decode(other.bytes)), other.followed.length], [[64, 56], 6400, 0], 'the other answer takes all of theirs');
    // Theirs has moved a further wall round the kitchen and lengthened the cross wall by more: both are their own, and the room is told of.
    const further = built({ x: 6400 }, 7000).replace('#13=IFCCARTESIANPOINT((0.,', '#13=IFCCARTESIANPOINT((-900.,').replace('ENDSEC;\nEND-ISO', `#530=IFCRELSPACEBOUNDARY1STLEVEL('${g('130')}',$,'K yttre',$,#50,#10,$,.PHYSICAL.,.EXTERNAL.,$);\nENDSEC;\nEND-ISO`);
    const kept = await go(further, { choices: { '*': 'ours' } }); assert.ok(kept.ok); const now = dec.decode(kept.bytes);
    assert.deepEqual([long(now), areas(now), now.includes('((-900.,0.,0.))')], [7000, [64, 60], true], 'what was not a consequence stays: ' + JSON.stringify(kept.followed));
    assert.deepEqual(kept.outlines.map((x) => [x.name, x.walls.length > 1]), [['Kök', true]], 'the room with walls from both: ' + JSON.stringify(kept.outlines)); assert.ok(ifcMerge.tells(kept).pop().includes('Kök'));
    return 'ok';
  }, 60000);

  test('merge groups (P-3056): a long list opens in full, and a choice for a row there counts', async (assert) => {
    await D.ensure(['dela']);
    const list = Array.from({ length: 24 }, (_x, i) => ({ key: `k${i}.Name`, guid: g(String(500 + i)), attribute: 'Name', op: 'set', base: 'A', ours: 'B', theirs: 'C' }));
    /** @type {Record<string, string>} */ const picks = {}; const out = D.require('ui/share/conflict-groups').choiceList(list, picks, (x) => String(x.key), () => true, { row: 'data-cde-merge-conflict', theirs: 'version 2' });
    const box = document.createElement('div'); box.append(...out.rows); document.body.appendChild(box);
    try {
      assert.equal(out.asked, 24); assert.equal(box.querySelectorAll('[data-cde-merge-conflict]').length, 20);
      const rest = /** @type {any} */ (box.querySelector('details[data-cde-merge-rest="4"]')); assert.equal(rest.querySelector('summary').textContent, t('cde.merge.rest', { n: '4' }));
      rest.open = true; await new Promise((done) => setTimeout(done, 50));
      assert.equal(box.querySelectorAll('[data-cde-merge-conflict]').length, 24, 'all of them');
      const last = /** @type {any} */ (box.querySelector('[data-cde-merge-pick="k23.Name"]')); last.value = 'ours'; last.dispatchEvent(new Event('change', { bubbles: true }));
      assert.deepEqual(picks, { 'k23.Name': 'ours' });
    } finally { box.remove(); }
    return 'ok';
  }, 30000);

  test('merge groups (P-3056): what one side took away is asked about first, by itself, and a choice for all opens what was hidden and names it', async (assert) => {
    await D.ensure(['dela']); const { groupsOf, choiceList } = D.require('ui/share/conflict-groups');
    // The door one side took away and the other named, beside the wall both moved.
    const named = (/** @type {string} */ s) => s.replace("'Gamla'", "'Gamla 2'"); assert.ok(house({}).includes("'Gamla'") && !house({ x: 6400, own: 'b', gone: true }).includes("'Gamla'"), 'the door stands in one only');
    const got = await ifcMerge.merge(enc.encode(house()), enc.encode(named(house({ x: 5600, own: 'a', stamp: true }))), enc.encode(house({ x: 6400, own: 'b', gone: true })), {}); const asked = groupsOf(ifcMerge.details(got.conflicts, { versionIndex: 2 }));
    assert.deepEqual(asked.map((x) => x.cause && x.cause.kind), ['deleted', 'moved'], JSON.stringify(asked.map((x) => [x.key, x.list.map((y) => y.key)]))); assert.ok(asked[0].cause.roots[0].name.includes('Gamla'), asked[0].cause.roots[0].name);
    // Kept, the door stands in its hole in the wall again; let go of, nothing of it is left.
    for (const side of ['ours', 'theirs']) {
      const r = await ifcMerge.merge(enc.encode(house()), enc.encode(named(house({ x: 5600, own: 'a', stamp: true }))), enc.encode(house({ x: 6400, own: 'b', gone: true })), { choices: { '*': side } }); assert.ok(r.ok, JSON.stringify(r.conflicts).slice(0, 300)); const text = dec.decode(r.bytes);
      assert.deepEqual([/^#92=IFCDOOR\(.*'Gamla 2'/m, /^#90=IFCOPENINGELEMENT/m, /^#91=IFCRELVOIDSELEMENT\(.*#10,#90\)/m, /^#93=IFCRELFILLSELEMENT\(.*#90,#92\)/m].map((x) => x.test(text)), Array(4).fill(side === 'ours'), side);
    }
    const list = Array.from({ length: 23 }, (_x, i) => ({ key: `k${i}.Name`, guid: g(String(500 + i)), attribute: 'Name', op: 'set', base: 'A', ours: 'B', theirs: 'C', elements: [{ guid: g(String(500 + i)), type: 'IFCWALL', name: 'V' + i }], elementsTotal: 1 }));
    list.push(/** @type {any} */ ({ key: 'door', kind: 'delete-modify', deletedBy: 'theirs', guid: g('600'), elements: [{ guid: g('600'), type: 'IFCDOOR', name: 'Dörr sovrum 2' }], elementsTotal: 1 }));
    /** @type {Record<string, string>} */ const picks = {}; const out = choiceList(list, picks, (x) => x.elements[0].name, () => true, { row: 'data-cde-merge-conflict', theirs: 'version 2' }); const box = document.createElement('div'); box.append(...out.rows, /** @type {HTMLElement} */ (out.controls)); document.body.appendChild(box);
    try {
      assert.equal(/** @type {any} */ (box.querySelector('[data-cde-merge-conflict]')).textContent.startsWith('Dörr sovrum 2'), true, 'the door taken away stands first');
      const seen = () => Array.from(box.querySelectorAll('[data-cde-merge-conflict]')); assert.equal(seen().length, 20);
      /** @type {any} */ (box.querySelector('[data-cde-merge-all="ours"]')).click(); await new Promise((done) => setTimeout(done, 50));
      assert.equal(seen().length, 24, 'the rest opened, each once'); assert.ok(seen().every((x) => /** @type {any} */ (x.querySelector('dm-select')).value === 'ours'), 'each with its answer'); assert.deepEqual(picks, { '*': 'ours' });
      const said = /** @type {any} */ (box.querySelector('[data-cde-merge-unchosen]')).textContent; assert.ok(['V19', 'V20', 'V21', 'V22'].every((x) => said.includes(x)) && !said.includes('V18'), 'what was hidden is named: ' + said);
    } finally { box.remove(); }
    return 'ok';
  }, 60000);

  test('merge groups (P-3060): a version made of the choices names the conflict it settles where the server takes it, and goes without where it does not, or no longer has it', async (assert) => {
    const { opencde, families } = await D.ensure(['cde'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    const server = D.require('tests/fixtures/version-server'); const connectors = D.require('api/connectors');
    for (const settles of [true, false]) {
      const base = 'dataspatium-asset://tests/settles-' + settles; const options = { settles, strict: false }; const world = server.create({ [base]: 'anna' }, options); let connector = /** @type {any} */ (null);
      try {
        connector = (await families.createConnector('opencde', { baseUrl: base, clientId: 'dataspatium', clientSecret: '' })).connector; await opencde.login(connector, { popup: world.signIn, redirectUri: server.REDIRECT });
        const up = (/** @type {string|Uint8Array} */ body, /** @type {any} */ o) => opencde.uploadDocument(connector, new File([/** @type {any} */ (body)], 'hus.ifc'), Object.assign({ redirectUri: server.REDIRECT, popup: world.uploadPage }, o));
        const starts = () => world.requests.filter((r) => /\/upload-documents$/.test(r.url)).map((r) => JSON.parse(String(r.body)).files[0]);
        await up(model(), { projectId: server.PROJECT }); await up(model({ x: 400 }), { documentId: server.DOC, baseVersionIndex: 1 });
        const refused = await up(model({ x: 1400 }), { documentId: server.DOC, baseVersionIndex: 1, message: 'Min' }).catch((/** @type {any} */ e) => e);
        assert.equal(refused.status, 412); assert.ok(/^[0-9a-f]{40}$/.test(refused.conflictCommit), 'kept on a branch');
        const third = await up(model({ x: 1400 }), { documentId: server.DOC, baseVersionIndex: 2, message: 'Vald', resolvesConflict: refused.conflictCommit });
        assert.equal(Number(third.version_index), 3); assert.equal(starts().pop().resolves_conflict_commit, settles ? refused.conflictCommit : undefined, settles ? 'named' : 'a server that does not know the field is not sent it');
        const list = (await opencde.history(connector, server.DOC)).entries; const commit = await opencde.versionCommit(connector, server.DOC, 3);
        assert.deepEqual([list[0].resolves, commit.resolves, commit.sideCommit], [settles, settles, settles ? refused.conflictCommit : null], 'read back');
        if (!settles) continue;
        const before = starts().length;
        const fourth = await up(model({ x: 1500 }), { documentId: server.DOC, baseVersionIndex: 3, message: 'Igen', resolvesConflict: 'ab'.repeat(20) });
        assert.equal(Number(fourth.version_index), 4); assert.deepEqual(starts().slice(before).map((x) => 'resolves_conflict_commit' in x), [true, false], 'gone there: sent again without it');
        // Any other refusal is said as it is, and nothing is sent again.
        options.strict = true; const count = starts().length; const other = await up(model({ x: 1600 }), { documentId: server.DOC, baseVersionIndex: 4, message: 'Fel', resolvesConflict: 'cd'.repeat(20) }).catch((/** @type {any} */ e) => e); options.strict = false;
        assert.deepEqual([other.status, other.field, starts().length - count], [400, 'message', 1], 'another field: ' + other.message);
      } finally { world.stop(); if (connector) { await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id); } }
    }
    return 'ok';
  }, 60000);

  test('merge groups (P-3003): a window\'s boundary that pointed at the wall\'s new one does not hang when the room\'s boundaries are the other side\'s, whichever side is chosen', async (assert) => {
    // Both drew at the wall of one room, and the core gave the wall's two parts a boundary each: one side's go (P-3061), and what pointed at them must not be left hanging.
    const bound = (/** @type {number} */ id, /** @type {number} */ by, /** @type {string} */ up) => `#${id}=IFCRELSPACEBOUNDARY1STLEVEL('${g(String(id))}',$,$,$,#30,#${by},$,.PHYSICAL.,.EXTERNAL.,${up});`;
    const glass = (/** @type {number} */ id) => `#${id}=IFCWINDOW('${g(String(id))}',$,'F${id}',$,$,$,$,$,$,$,$,$,$);`;
    const room = [`#30=IFCSPACE('${g('30')}',$,'203',$,$,$,$,'Allrum',$,$,$);`, glass(40)];
    const base = model({ more: room.concat(bound(50, 10, '$'), bound(51, 40, '#50')) });
    const theirs = (/** @type {number} */ x) => model({ x, more: room.concat(bound(50, 10, '$'), bound(51, 40, '#50'), bound(80, 10, '$')) });
    // The window's boundary at the wall's new part, a window only this side has drawn with one of its own there, and last the wall's old boundary taken away as well.
    const mine = (/** @type {number} */ x) => model({ x, more: room.concat(glass(45), bound(50, 10, '$'), bound(51, 40, '#60'), bound(60, 10, '$'), bound(61, 45, '#60')) });
    const bare = (/** @type {number} */ x) => model({ x, more: room.concat(bound(51, 40, '#60'), bound(60, 10, '$')) });
    const run = (/** @type {string} */ ours, /** @type {string} */ other, /** @type {any} */ choices) => ifcMerge.merge(enc.encode(base), enc.encode(ours), enc.encode(other), choices ? { choices } : {});
    const whole = (/** @type {any} */ got, /** @type {string} */ what) => {
      assert.ok(got.ok && got.bytes, what + ': merged, ' + JSON.stringify(got.conflicts)); const text = dec.decode(got.bytes); const defined = new Set(Array.from(text.matchAll(/^#(\d+)=/gm), (m) => m[1]));
      const hang = Array.from(text.slice(text.indexOf('DATA;')).replace(/'(?:[^']|'')*'/g, "''").matchAll(/#(\d+)/g), (m) => m[1]).filter((x) => !defined.has(x)); assert.deepEqual(hang, [], what + ': nothing points at a record that went');
      return (/** @type {string} */ n) => { const m = new RegExp(`IFCRELSPACEBOUNDARY1STLEVEL\\('${g(n).replace(/\$/g, '\\$')}'.*,([^,]*)\\);`).exec(text); return m ? m[1] : 'gone'; };
    };
    const free = whole(await run(mine(0), theirs(0), null), 'nothing to choose');
    assert.deepEqual([free('50'), free('51'), free('60'), free('61'), free('80')], ['$', '#50', 'gone', '$', '$'], 'the old window points where it did, the new one nowhere, and the wall has the latest version\'s boundaries');
    const asked = await run(mine(1400), theirs(400), null); assert.ok(!asked.ok && asked.conflicts.length === 1, 'the wall\'s place is asked about: ' + JSON.stringify(asked.conflicts));
    const key = ifcMerge.details(asked.conflicts, { versionIndex: 2 })[0].key;
    for (const choices of [{ '*': 'ours' }, { '*': 'theirs' }, { [key]: 'ours' }, { [key]: 'theirs' }]) {
      const what = JSON.stringify(choices); const side = Object.values(choices)[0]; const at = whole(await run(mine(1400), theirs(400), choices), what);
      assert.ok(at('60') === 'gone' || at('80') === 'gone', what + ': one side\'s boundaries of the wall'); assert.ok(at('51') !== 'gone' && at('61') !== 'gone', what + ': both windows keep theirs');
      const text = dec.decode((await run(mine(1400), theirs(400), choices)).bytes); assert.ok(text.includes(side === 'ours' ? '((1400.,0.,0.))' : '((400.,0.,0.))'), what + ': the wall where that side has it');
    }
    const gone = whole(await run(bare(0), theirs(0), null), 'the old boundary taken away'); assert.deepEqual([gone('50'), gone('51'), gone('60'), gone('80')], ['gone', '$', 'gone', '$'], 'nowhere, since what it pointed at before went too');
    return 'ok';
  }, 60000);

  test('merge groups (P-3061): a merge that left rooms to work out is asked about before it goes, and goes only on an answer', async (assert) => {
    await D.ensure(['dela']);
    const { roomsFirst } = D.require('ui/share/cde-send'); const rooms = D.require('data/merge-rooms'); const datasets = D.require('data/datasets'); const real = Object.assign({}, rooms);
    const ds = await datasets.create({ name: 'Rum', columns: [{ name: 'a', type: 'text' }], rows: [['1']], source: { kind: 'test', cde: { versionIndex: 2 } } });
    /** @type {any[]} */ const asked = []; let reply = /** @type {any} */ (false); let works = true; let ran = 0;
    const ui = { dialog: { open: async (/** @type {any} */ o) => { asked.push(o); return reply; } } };
    const left = () => ({ rooms: [{ id: 50, guid: g('50'), name: 'Kök' }], nameless: 0, through: [], state: 'due', detail: '' });
    try {
      rooms.ready = () => false; rooms.recompute = async (/** @type {string} */ id, /** @type {any} */ x) => { ran++; if (works) { x.state = 'done'; await rooms.keepDue(id, x); } else { x.state = 'failed'; x.detail = 'inget Python i provet'; } };
      assert.deepEqual(await roomsFirst(ui, ds.id), { go: true, note: '' }, 'nothing left: nothing asked'); assert.equal(asked.length, 0);
      await rooms.keepDue(ds.id, left(), 2);
      assert.deepEqual(await roomsFirst(ui, ds.id), { go: false, note: '' }, 'a dialog closed sends nothing'); assert.ok(asked[0].body.textContent.includes('Kök'), 'the room is named'); assert.equal(ran, 0, 'and Python is not started');
      reply = 'anyway'; assert.deepEqual(await roomsFirst(ui, ds.id), { go: true, note: t('mergerooms.ask.note', { names: 'Kök' }) }, 'sent as it is, the message says so');
      works = false; reply = 'work'; const open = ui.dialog.open; ui.dialog.open = async (o) => { const r = await open(o); reply = false; return r; };
      assert.equal((await roomsFirst(ui, ds.id)).go, false); assert.ok(asked[asked.length - 1].body.textContent.includes('inget Python i provet'), 'a failure is told and asked about again');
      works = true; rooms.ready = () => true; const n = asked.length;
      assert.equal((await roomsFirst(ui, ds.id)).go, true); assert.equal(asked.length, n, 'worked out without a question when Python runs'); assert.deepEqual(await rooms.due(ds.id), [], 'and done');
      await rooms.keepDue(ds.id, left(), 1); assert.deepEqual(await rooms.due(ds.id), [], 'another version stands there now');
    } finally { Object.assign(rooms, real); await datasets.remove(ds.id); }
    return 'ok';
  }, 60000);
})();
