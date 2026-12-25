// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a name with å, € and an emoji through each of the app's writers and readers of STEP (P-867): a character outside the first
 * plane goes in \X4\, since IfcOpenShell reads its surrogate pair in \X2\ as nothing, and both ways of writing it are read.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const NAME = 'V\u00e5g \u20ac \u{1F600}';
  const WIDE = 'V\\X4\\000000E5\\X0\\g \\X4\\000020AC\\X0\\ \\X4\\0001F600\\X0\\';
  const PAIR = 'V\\X2\\00E5\\X0\\g \\X2\\20AC\\X0\\ \\X2\\D83DDE00\\X0\\';
  const enc = (s) => new TextEncoder().encode(s); const dec = (b) => new TextDecoder().decode(b);
  const FILE = (name) => ['ISO-10303-21;', 'HEADER;', "FILE_NAME('','',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', "#1=IFCWALL('0Emoji0000000000000001',$,'" + name + "',$,$,$,$,$,$);",
    `#10=IFCPROPERTYSET('0Emoji0000000000000002',$,'${name}',$,(#20));`, "#20=IFCPROPERTYSINGLEVALUE('X',$,IFCBOOLEAN(.T.),$);", "#30=IFCRELDEFINESBYPROPERTIES('0Emoji0000000000000003',$,$,$,(#1),#10);", 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');

  test('STEP strings: å, € and an emoji are written in \\X4\\ by the app\'s own writers, and a text without one as before (P-867)', async (assert) => {
    const step = D.require('data/ifc-step');
    assert.equal(step.stepString(NAME), `'${WIDE}'`);
    assert.equal(step.stepString("V\u00e5g's \\"), "'V\\X2\\00E5\\X0\\g''s \\\\'");
    assert.equal(step.stepString(NAME, 7), "'" + WIDE + "'", 'the emoji counts as one'); assert.equal(step.stepString(NAME, 6), "'V\\X2\\00E5\\X0\\g \\X2\\20AC\\X0\\ '");
    const attr = await D.ensure(['bearbeta'], () => D.require('data/step-attr'));
    assert.equal(attr.encodeString(NAME), step.stepString(NAME), 'the two write alike');
    // Out as ifcJSON and ifcXML and in again: the forms' worker writes the STEP file.
    const datasets = D.require('data/datasets'); const importer = D.require('io/import'); const made = [];
    const load = async (file) => { const ds = await importer.run(file, {}, null, file.name); made.push(ds.id); return ds; };
    try {
      const m = D.require('tests/fixtures/small-ifc').start({ name: 'emoji.ifc', storeys: ['Plan 1'] });
      m.contain(m.storeys[0], [m.add(`IFCWALL('${m.G()}',$,'${PAIR}',$,$,#${m.place()},#${m.box(4, 0.2, 3)},$,.SOLIDWALL.)`)]);
      const ds = await load(m.file());
      const names = async (id) => (await (await datasets.ensureOpen(id)).engine.exec("select namn from data where typ = 'IfcWall'"))[0].values.map((r) => r[0]);
      assert.deepEqual(await names(ds.id), [NAME], 'a surrogate pair is read');
      assert.ok(dec((await D.require('data/model').original(ds.id)).bytes).includes(PAIR), 'and the file kept as it is');
      for (const form of ['ifcxml', 'ifcjson']) {
        const out = await D.require('io/export').exportDataset(ds.id, 'model-' + form); const back = await load(new File([out.blob], 'tillbaka.' + form));
        assert.deepEqual(await names(back.id), [NAME], form); const text = dec((await D.require('data/model').original(back.id)).bytes);
        assert.ok(text.includes(`'${WIDE}'`) && !/\\X2\\[0-9A-F]*D83D/.test(text), form + ': ' + (/IFCWALL\([^;]*/.exec(text) || [''])[0]);
      }
    } finally { for (const id of made) await datasets.remove(id, { quiet: true }).catch(() => {}); }
    return 'ok';
  }, 90000);

  test('STEP strings: an emoji is read in \\X4\\ and as a surrogate pair by every reader (P-867)', async (assert) => {
    await D.ensure(['kontrollera', 'import', 'bearbeta']);
    const needed = D.require('data/ifc-needed'); const attr = D.require('data/step-attr');
    const words = D.require('ui/thing-words');
    for (const raw of [WIDE, PAIR]) {
      const r = await needed.filter(enc(FILE(raw)), [{ sets: [NAME], names: null }]);
      assert.equal(r.count.setsGone, 0, 'the set by its name: ' + raw); assert.equal(dec(r.bytes), FILE(raw), 'its bytes as they were');
      assert.equal(attr.decodeString(raw), NAME); assert.ok(words.recordLabels(FILE(raw), [1]).get(1).endsWith(NAME), words.recordLabels(FILE(raw), [1]).get(1));
    }
    return 'ok';
  }, 60000);
})();
