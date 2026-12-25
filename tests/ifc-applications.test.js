// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for one IfcApplication per program (G718): the schema allows an identifier once (UR1) and a full name with its version once (UR2),
 * and a server refuses to publish a version with two. A merge never leaves two, whether both sides added the program or the latest version
 * had it twice already.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ifcMerge = D.require('data/ifc-merge');
  const enc = new TextEncoder(); const dec = new TextDecoder();
  const g = (/** @type {number} */ n) => '1Applications' + String(n).padStart(9, '0');
  /** A program with who used it and an owner history of its own, from the id `n`. */
  const program = (/** @type {number} */ n, /** @type {string} */ version, id = 'exempelappen', name = 'Exempelappen') => [`#${n}=IFCPERSON($,'Exempel',$,$,$,$,$,$);`, `#${n + 1}=IFCORGANIZATION($,'Exempelbolaget #${n > 0 ? 7 : 0}',$,$,$);`,
    `#${n + 2}=IFCPERSONANDORGANIZATION(#${n},#${n + 1},$);`, `#${n + 3}=IFCAPPLICATION(#${n + 1},'${version}','${name}','${id}');`, `#${n + 4}=IFCOWNERHISTORY(#${n + 2},#${n + 3},$,.NOCHANGE.,$,$,$,${1700000000 + n});`];
  const wall = (/** @type {number} */ id, /** @type {number} */ history) => `#${id}=IFCWALL('${g(id)}',#${history},'Wall #${id}',$,$,$,$,$,$);`;
  const model = (/** @type {string[]} */ ...more) => `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('m.ifc','2026-12-01T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4X3_ADD2'));\nENDSEC;\nDATA;\n${[
    `#1=IFCPROJECT('${g(1)}',$,'Projekt',$,$,$,$,(#4),#3);`, '#2=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#3=IFCUNITASSIGNMENT((#2));', "#4=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#5,$);",
    '#5=IFCAXIS2PLACEMENT3D(#6,$,$);', '#6=IFCCARTESIANPOINT((0.,0.,0.));'].concat(more).join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
  const apps = (/** @type {string} */ text) => Array.from(text.matchAll(/^#(\d+)=IFCAPPLICATION\(([^\n]*)\);/gm), (m) => ({ id: Number(m[1]), args: m[2] }));
  /** The ids a text's records name that no record has. */
  function loose(/** @type {string} */ text) {
    const has = new Set(Array.from(text.matchAll(/^#(\d+)=/gm), (m) => m[1]));
    return Array.from(text.slice(text.indexOf('DATA;')).replace(/'(?:[^']|'')*'/g, "''").matchAll(/#(\d+)/g), (m) => m[1]).filter((x) => !has.has(x));
  }
  /** The program each wall's owner history names. */
  const usedBy = (/** @type {string} */ text) => Array.from(text.matchAll(/=IFCOWNERHISTORY\(#\d+,#(\d+),/g), (m) => Number(m[1]));
  const merge = (/** @type {string} */ base, /** @type {string} */ ours, /** @type {string} */ theirs) => ifcMerge.merge(enc.encode(base), enc.encode(ours), enc.encode(theirs));

  test('ifc applications (G718): a merge leaves one of a program both sides added, by its identifier (UR1) or by its name and version (UR2), and the owner histories name it', async (assert) => {
    for (const [what, mine] of /** @type {[string, string[]][]} */ ([['alike', program(30, '1.0')], ['another identifier', program(30, '1.0', 'exempelappen-2')], ['another name', program(30, '1.0', 'exempelappen', 'Appen')]])) {
      const got = await merge(model(), model(...mine, wall(40, 34)), model(...program(50, '1.0'), wall(60, 54)));
      assert.ok(got.ok, what + ': clean'); const text = dec.decode(got.bytes); const left = apps(text);
      assert.deepEqual(left.map((x) => x.id), [53], what + ': the latest version\'s stands: ' + text);
      assert.deepEqual(usedBy(text), [53, 53], what + ': both histories name it'); assert.deepEqual(loose(text), [], what + ': nothing points at what went');
      assert.ok(text.includes("'Wall #40'") && text.includes("'Wall #60'") && text.includes("'Exempelbolaget #7'"), what + ': the texts are left alone');
    }
    return 'ok';
  }, 60000);

  test('ifc applications (P-6): two programs, one on each side, both stand, and each object\'s owner history names its own', async (assert) => {
    const got = await merge(model(), model(...program(30, '1.0', 'en-annan', 'En annan'), wall(40, 34)), model(...program(50, '1.0'), wall(60, 54)));
    assert.ok(got.ok); const text = dec.decode(got.bytes); assert.deepEqual(loose(text), []);
    assert.deepEqual(apps(text).map((x) => x.args.replace(/^#\d+,/, '')).sort(), ["'1.0','En annan','en-annan'", "'1.0','Exempelappen','exempelappen'"], text);
    /** The program a wall was made in: through its owner history. */
    const madeIn = (/** @type {number} */ n) => { const h = new RegExp(`=IFCWALL\\('[^']*',#(\\d+),'Wall #${n}'`).exec(text); const a = new RegExp(`#${h && h[1]}=IFCOWNERHISTORY\\(#\\d+,#(\\d+),`).exec(text); return (apps(text).find((x) => a && x.id === Number(a[1])) || { args: '' }).args.replace(/^.*,/, ''); };
    assert.deepEqual([madeIn(40), madeIn(60)], ["'en-annan'", "'exempelappen'"], text);
    return 'ok';
  }, 60000);

  test('ifc applications (P-6): the same program in two versions, one on each side, stays as two named apart, and each object\'s owner history names the version it was made in', async (assert) => {
    /** Each program as [version, name, identifier], and the version each wall was made in. */
    const said = (/** @type {string} */ text) => apps(text).map((x) => x.args.replace(/^#\d+,/, '').replace(/'/g, '').split(',')).sort();
    const madeIn = (/** @type {string} */ text, /** @type {number} */ n) => { const h = new RegExp(`=IFCWALL\\('[^']*',#(\\d+),'Wall #${n}'`).exec(text); const a = new RegExp(`#${h && h[1]}=IFCOWNERHISTORY\\(#\\d+,#(\\d+),`).exec(text); return (apps(text).find((x) => a && x.id === Number(a[1])) || { args: '' }).args.split(',')[1]; };
    const run = async (/** @type {string} */ a, /** @type {string} */ b, /** @type {string} */ c) => { const got = await merge(a, b, c); assert.ok(got.ok, JSON.stringify(got.conflicts)); const text = dec.decode(got.bytes); assert.deepEqual(loose(text), []); assert.equal(dec.decode((await merge(a, b, c)).bytes), text, 'the same again'); return text; };
    const mine = model(...program(30, '1.1'), wall(40, 34)); const latest = model(...program(50, '1.0'), wall(60, 54));
    const text = await run(model(), mine, latest);
    assert.deepEqual(said(text), [['1.0', 'Exempelappen', 'exempelappen'], ['1.1', 'Exempelappen', 'exempelappen 1.1']], 'the latest version\'s keeps its name: ' + text);
    assert.deepEqual([madeIn(text, 40), madeIn(text, 60)], ["'1.1'", "'1.0'"]);
    // Merged on: a third in 1.1, who has the plain identifier, is the one already named with its version; one in 1.2 is a third.
    const next = await run(model(), model(...program(70, '1.1'), wall(80, 74)), text); assert.deepEqual(said(next), said(text)); assert.equal(madeIn(next, 80), "'1.1'");
    const third = await run(model(), model(...program(70, '1.2'), wall(80, 74)), text); assert.deepEqual(said(third).map((x) => x[2]), ['exempelappen', 'exempelappen 1.1', 'exempelappen 1.2']); assert.equal(madeIn(third, 80), "'1.2'");
    // The name with the version is another program's already: numbered, as the core does; and one written with a character outside ASCII stands as written.
    const other = await run(model(), mine, model(...program(50, '1.0'), ...program(70, '9', 'exempelappen 1.1', 'En annan'), wall(60, 54)));
    assert.deepEqual(said(other).map((x) => x[2]), ['exempelappen', 'exempelappen 1.1 (2)', 'exempelappen 1.1']);
    const odd = await run(model(), model(...program(30, '1.1', 'm\\X2\\00E4\\X0\\tare'), wall(40, 34)), model(...program(50, '1.0', 'm\\X2\\00E4\\X0\\tare'), wall(60, 54)));
    assert.deepEqual(said(odd).map((x) => x[2]), ['m\\X2\\00E4\\X0\\tare', 'm\\X2\\00E4\\X0\\tare 1.1']);
    // Too long to hold the version: one stands, as the rules want.
    const long = 'x'.repeat(253); assert.equal(said(await run(model(), model(...program(30, '1.1', long), wall(40, 34)), model(...program(50, '1.0', long), wall(60, 54)))).length, 1);
    return 'ok';
  }, 60000);

  test('ifc applications (G718): a program that stood twice in the latest version, or in both, is one after the merge', async (assert) => {
    const twice = program(30, '1.0').concat(program(50, '1.0'), wall(40, 34), wall(60, 54));
    for (const [what, base] of /** @type {[string, string][]} */ ([['in both', model(...twice)], ['in the latest alone', model()]])) {
      const ours = base === model() ? model(wall(80, 94), ...program(90, '1.0')) : model(...twice, wall(80, 54));
      const got = await merge(base, ours, model(...twice, wall(70, 34)));
      assert.ok(got.ok, what); const text = dec.decode(got.bytes);
      assert.deepEqual(apps(text).map((x) => x.id), [33], what + ': ' + text); assert.ok(usedBy(text).every((x) => x === 33), what); assert.deepEqual(loose(text), [], what);
      assert.ok(text.includes("'Wall #70'") && text.includes("'Wall #80'"), what + ': both walls');
    }
    return 'ok';
  }, 60000);

  test('ifc applications (G718): work begun in one version of a program and gone on with in the next has the next in common with a colleague who has it alone, and keeps the first', async (assert) => {
    // The program names itself with its version when the file has it in another (UR1), so the colleague's has the same name and version by another identifier.
    const org = "#30=IFCORGANIZATION('Exempelappen','Exempelappen',$,$,$);"; const user = ["#31=IFCPERSON($,'Exempel',$,$,$,$,$,$);", '#32=IFCPERSONANDORGANIZATION(#31,#30,$);'];
    const history = (/** @type {number} */ id, /** @type {number} */ app) => `#${id}=IFCOWNERHISTORY(#32,#${app},$,.ADDED.,$,$,$,${1700000000 + id});`;
    const mine = model(org, ...user, "#33=IFCAPPLICATION(#30,'1.0','Exempelappen','exempelappen');", history(34, 33), "#35=IFCAPPLICATION(#30,'1.1','Exempelappen','exempelappen 1.1');", history(36, 35), wall(40, 34), wall(41, 36));
    const latest = model(org, ...user, "#33=IFCAPPLICATION(#30,'1.1','Exempelappen','exempelappen');", history(34, 33), wall(60, 34));
    const got = await merge(model(), mine, latest); assert.ok(got.ok, 'clean'); const text = dec.decode(got.bytes);
    assert.deepEqual(apps(text).map((x) => x.args.replace(/^#\d+,/, '')).sort(), ["'1.0','Exempelappen','exempelappen 1.0'", "'1.1','Exempelappen','exempelappen'"], text); assert.deepEqual(loose(text), []);
    assert.equal(usedBy(text).filter((x) => x === 33).length, 2, 'what both made in the next is of one program');
    assert.ok([40, 41, 60].every((n) => text.includes(`'Wall #${n}'`)), 'the walls of both');
    return 'ok';
  }, 60000);
})();
