// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of data/step-attr, the schema behind STEP-kod's Ändra attribut (B-184, F612 a), in IFC2X3, IFC4 and IFC 4.3 (the file's own
 * FILE_SCHEMA): a value is written as ISO 10303-21 has it and exactly as IfcOpenShell writes it (texts with apostrophes, backslashes,
 * å/ä/ö, an emoji and a line break; REALs such as 1, 1e-12 and -0) and read back the same by STEP-kod's reader (data/step-text and
 * parseValue) and by IFClite; each kind of value the schema does not allow is refused with its own message (the GlobalId, a derived
 * attribute, $ where the attribute is mandatory, a wrong simple type, an enumeration's item, a reference of a class the attribute does
 * not take or to no record or to itself, a list outside its bounds, a repeat in a SET or a LIST OF UNIQUE, a typed value its select
 * does not hold, U+0000); and the rules a change breaks are found with IFClite on the small file data/step-text gives: a type's WHERE
 * rule, the WHERE rule of a record that refers to the one changed, the entity's own rule and an INVERSE count, while a rule the file
 * broke already does not count. The expected texts are IfcOpenShell 0.8's own output (ifc-model-ops' test_part21_round_trip).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const sa = D.require('data/step-attr');
  const stepText = D.require('data/step-text');
  /** IFClite's tables and the file's own schema. */
  const SCHEMAS = [['IFC2X3', 'IFC2X3'], ['IFC4', 'IFC4'], ['IFC4X3', 'IFC4X3_ADD2']];
  const TEXTS = [["it's", "'it''s'"], ['back\\slash', "'back\\\\slash'"], ['åäö', "'\\X2\\00E500E400F6\\X0\\'"],
    ['emoji \u{1F600}', "'emoji \\X4\\0001F600\\X0\\'"], ['line\nbreak', "'line\\X2\\000A\\X0\\break'"],
    ['å \u{1F600}', "'\\X4\\000000E5\\X0\\ \\X4\\0001F600\\X0\\'"], ['\\X2\\00E5\\X0\\', "'\\\\X2\\\\00E5\\\\X0\\\\'"]];
  const REALS = [[1, '1.'], [1e-12, '1.E-12'], [-0, '-0.'], [0.1, '0.1'], [1e20, '1.E+20'], [2.5e-5, '2.5E-05'], [100, '100.'], [10000, '10000.'],
    [100000, '1.E+05'], [0.001, '0.001'], [0.0001, '1.E-04'], [123456789.125, '123456789.125'], [1e15, '1.E+15'], [1234567890123456, '1234567890123456.'],
    [1.7976931348623157e308, '1.7976931348623157E+308'], [-1.5, '-1.5'], [1e-7, '1.E-07'], [120000, '120000.']];
  const STRING = { k: 'simple', name: 'STRING' };
  const REAL = { k: 'simple', name: 'REAL' };

  /** The records of a small model in a release: points, placements, a profile, a project, a unit, a property, loops and aggregations. */
  function records(rel) {
    const own = rel === 'IFC2X3' ? '#90' : '$';
    return [
      '#1=IFCCARTESIANPOINT((0.,0.,0.));', '#3=IFCAXIS2PLACEMENT3D(#1,$,$);',
      "#5=IFCRECTANGLEPROFILEDEF(.AREA.,'P',#7,1.,2.);", '#6=IFCCARTESIANPOINT((0.,0.));', '#7=IFCAXIS2PLACEMENT2D(#6,$);',
      "#8=IFCPROPERTYSINGLEVALUE('P',$,IFCLABEL('x'),$);", '#9=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);',
      '#10=IFCPOLYLOOP((#1,#11,#12));', '#11=IFCCARTESIANPOINT((1.,0.,0.));', '#12=IFCCARTESIANPOINT((0.,1.,0.));', '#13=IFCPOLYLINE((#1,#11));',
      `#14=IFCPROJECT('2O2Fr$t4X7Zf8NOew3FLOH',${own},'Projekt',$,$,$,$,$,$);`,
      `#20=IFCBUILDINGELEMENTPROXY('1kTvXnbbzCWw8lcMd1dR4o',${own},'A',$,$,$,$,$,$);`,
      `#21=IFCBUILDINGELEMENTPROXY('0kTvXnbbzCWw8lcMd1dR4o',${own},'B',$,$,$,$,$,$);`,
      `#22=IFCBUILDINGELEMENTPROXY('2kTvXnbbzCWw8lcMd1dR4o',${own},'C',$,$,$,$,$,$);`,
      `#23=IFCRELAGGREGATES('3kTvXnbbzCWw8lcMd1dR4o',${own},$,$,#20,(#21));`,
      `#24=IFCRELAGGREGATES('3kTvXnbbzCWw8lcMd1dR4p',${own},$,$,#20,(#22));`,
      // A 3D placement whose point is 2D: a fault of the file, which a change elsewhere on it does not answer for.
      '#30=IFCAXIS2PLACEMENT3D(#31,$,$);', '#31=IFCCARTESIANPOINT((1.,1.));',
    ];
  }
  const bytesOf = (fileSchema, recs) => new TextEncoder().encode(sa.miniFile(fileSchema, recs) + '\n');
  /** All the lines a reader gives. @param {any} reader */
  async function allLines(reader) {
    const out = [];
    for (;;) { const part = await reader.next(100000); if (part === null) return out; out.push(...part.split('\n')); }
  }
  /** IFClite's value: a whole REAL comes as {value}. @param {any} v */
  const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) && 'value' in v ? v.value : v);

  test('step attr: a value written as ISO 10303-21 and IfcOpenShell write it, read back the same by STEP-kod and IFClite', async (assert) => {
    const session = sa.session();
    try {
      const desc = { types: {} };
      for (const [text, want] of TEXTS) assert.equal(sa.format(text, STRING, desc), want, 'the text ' + JSON.stringify(text));
      for (const [v, want] of REALS) assert.equal(sa.format(v, REAL, desc), want, 'the REAL ' + v);
      assert.equal(sa.format(3, { k: 'simple', name: 'INTEGER' }, desc), '3', 'an INTEGER without a point');
      assert.equal(sa.format({ enum: 'AREA' }, null, desc), '.AREA.', 'an enumeration');
      assert.equal(sa.format(true, { k: 'simple', name: 'BOOLEAN' }, desc), '.T.', 'a BOOLEAN');
      assert.equal(sa.format('UNKNOWN', { k: 'simple', name: 'LOGICAL' }, desc), '.U.', 'a LOGICAL UNKNOWN');
      assert.equal(sa.format({ type: 'IfcLabel', value: "it's" }, null, desc), "IFCLABEL('it''s')", 'a typed value of a select');
      assert.equal(sa.format(null, STRING, desc), '$', '$');
      for (const [rel, fileSchema] of SCHEMAS) {
        const recs = TEXTS.map(([text], i) => `#${i + 1}=IFCPROPERTYSINGLEVALUE(${sa.format(text, STRING, desc)},$,$,$);`)
          .concat(REALS.map(([v], i) => `#${100 + i}=IFCCARTESIANPOINT((${sa.format(v, REAL, desc)}));`));
        const reader = await stepText.open(bytesOf(fileSchema, recs));
        try {
          assert.equal(reader.schema, fileSchema, rel + ': the file\'s schema');
          assert.equal(sa.releaseOf(reader.schema), rel, rel + ': IFClite\'s tables for it');
          const lines = await allLines(reader);
          const read = await session.read(rel, fileSchema, recs, TEXTS.map((_, i) => i + 1).concat(REALS.map((_, i) => 100 + i)));
          TEXTS.forEach(([text, want], i) => {
            const line = `#${i + 1}=IFCPROPERTYSINGLEVALUE(${want},$,$,$);`;
            assert.ok(lines.includes(line), `${rel}: the line ${line}`);
            assert.equal(sa.parseValue(sa.parseRecord(line).args[0].text).v, text, `${rel}: STEP-kod reads ${want}`);
            assert.equal(read[i + 1][0], text, `${rel}: IFClite reads ${want}`);
          });
          REALS.forEach(([v, want], i) => {
            assert.ok(lines.includes(`#${100 + i}=IFCCARTESIANPOINT((${want}));`), `${rel}: the line of ${want}`);
            assert.ok(Object.is(sa.parseValue(want).v, v), `${rel}: STEP-kod reads ${want} as ${v}`);
            assert.ok(Object.is(plain(read[100 + i][0][0]), v), `${rel}: IFClite reads ${want} as ${v}`);
          });
        } finally { reader.close(); }
      }
    } finally { session.close(); }
  }, 60000);

  test('step attr: the rules of a class and those above it, and the attributes a rule names (P-99)', async (assert) => {
    const { rulePieces, tokenize } = D.require('data/express-lexer');
    const named = (text, names) => rulePieces(text, names).filter((p) => p.attr).map((p) => p.attr);
    assert.deepEqual(named("(NOT (EXISTS (Axis))) OR (Axis.Dim = 3)", ['Axis', 'Dim']), ['Axis', 'Axis'], 'another record\'s attribute is not the record\'s');
    assert.deepEqual(named("EXISTS (SELF\\IfcObject.ObjectType) AND (SELF.Name <> 'Tag')", ['Name', 'ObjectType', 'Tag']), ['ObjectType', 'Name'], 'SELF\'s own, and no word in a string');
    assert.equal(rulePieces('a <= Axis.Dim', ['Axis']).map((p) => p.text).join(''), 'a <= Axis.Dim', 'the text whole');
    assert.deepEqual(rulePieces("'open", ['open']), [{ text: "'open", attr: null }], 'a text that cannot be read is one piece');
    assert.deepEqual(tokenize('x <= 1.5E3 (* a (* b *) *) -- c').map((k) => k.v), ['x', '<=', '1.5E3'], 'remarks are skipped');
    const session = sa.session();
    try {
      for (const [rel] of SCHEMAS) {
        const wall = await session.describe(rel, 'IFCWALL');
        assert.ok(wall.rules.some((r) => r.on === 'IfcWall' && !r.unique && r.source), rel + ': IfcWall\'s own rule');
        assert.ok(wall.rules.some((r) => r.on === 'IfcRoot' && r.unique && r.source === 'GlobalId'), rel + ': UNIQUE from IfcRoot');
        assert.equal(wall.rules[0].on, 'IfcWall', rel + ': the class\'s own first');
        const profile = await session.describe(rel, 'IFCRECTANGLEPROFILEDEF');
        assert.ok(profile.types.IFCPOSITIVELENGTHMEASURE.rules.some((r) => /SELF > 0/.test(r.source)), rel + ': the rule of XDim\'s type');
      }
    } finally { session.close(); }
  }, 60000);

  test('step attr: what the schema does not allow is refused with its own message, in IFC2X3, IFC4 and IFC 4.3', async (assert) => {
    const session = sa.session();
    try {
      for (const [rel, fileSchema] of SCHEMAS) {
        const recs = records(rel);
        const classes = Object.fromEntries(recs.map((r) => { const m = sa.parseRecord(r); return [m.id, m.cls]; }));
        const up = await session.ancestors(rel, Object.values(classes));
        const ctxOf = (id) => ({ id, classOf: (x) => classes[x] || null, isA: (c, n) => !!(up[c] && up[c].up.includes(String(n).toUpperCase())), nameOf: (c) => (up[c] ? up[c].name : c), textMost: 10000 });
        const attrOf = async (cls, name) => { const desc = await session.describe(rel, cls); return { desc, attr: desc.attrs.find((a) => a.name === name) }; };
        /** The value given to the attribute of a record: its JSON form, or the key of the message that refuses it. */
        const tried = async (id, cls, name, text) => {
          const { desc, attr } = await attrOf(cls, name);
          assert.ok(attr, `${rel}: ${cls} has ${name}`);
          try { return { value: sa.checkAttribute(typeof text === 'string' ? sa.parseValue(text) : text, attr, desc, ctxOf(id)) }; } catch (err) { return { key: err.key || String(err.message) }; }
        };
        const refused = async (id, cls, name, text, key) => assert.equal((await tried(id, cls, name, text)).key, key, `${rel}: ${cls}.${name} = ${JSON.stringify(text)}`);
        const accepted = async (id, cls, name, text, want) => assert.deepEqual(await tried(id, cls, name, text), { value: want }, `${rel}: ${cls}.${name} = ${JSON.stringify(text)}`);
        await refused(14, 'IfcProject', 'GlobalId', "'0YvctVUKr0kugbFTf53O9L'", 'step.edit.locked.guid');
        await refused(9, 'IfcSIUnit', 'Dimensions', '#1', 'step.edit.locked.derived');
        await refused(5, 'IfcRectangleProfileDef', 'XDim', '$', 'step.edit.err.null');
        await refused(5, 'IfcRectangleProfileDef', 'XDim', "'x'", 'step.edit.err.number');
        await refused(5, 'IfcRectangleProfileDef', 'ProfileType', '.WHOLE.', 'step.edit.err.enum');
        await refused(5, 'IfcRectangleProfileDef', 'Position', '#1', 'step.edit.err.class');
        await refused(5, 'IfcRectangleProfileDef', 'Position', '#999', 'step.edit.err.missing');
        await refused(5, 'IfcRectangleProfileDef', 'Position', '#5', 'step.edit.err.self');
        await refused(5, 'IfcRectangleProfileDef', 'Position', '*', 'step.edit.err.derived');
        await refused(1, 'IfcCartesianPoint', 'Coordinates', '(1.,2.,3.,4.)', 'step.edit.err.count');
        await refused(1, 'IfcCartesianPoint', 'Coordinates', '(1.,$)', 'step.edit.err.nullitem');
        await refused(10, 'IfcPolyLoop', 'Polygon', '(#1,#11,#12,#1)', 'step.edit.err.unique');
        await refused(23, 'IfcRelAggregates', 'RelatedObjects', '(#21,#21)', 'step.edit.err.set');
        await refused(8, 'IfcPropertySingleValue', 'Name', { k: 'str', v: 'nul\u0000' }, 'step.edit.err.textchar');
        await refused(8, 'IfcPropertySingleValue', 'Name', { k: 'str', v: 'half \ud800' }, 'step.edit.err.textchar');
        await refused(8, 'IfcPropertySingleValue', 'Name', { k: 'str', v: 'x'.repeat(256) }, 'step.edit.err.text');
        await refused(8, 'IfcPropertySingleValue', 'NominalValue', 'IFCWALL(1)', 'step.edit.err.type');
        await refused(8, 'IfcPropertySingleValue', 'NominalValue', "'x'", 'step.edit.err.select');
        await refused(8, 'IfcPropertySingleValue', 'NominalValue', 'IFCINTEGER(1.5)', 'step.edit.err.integer');
        await accepted(5, 'IfcRectangleProfileDef', 'XDim', '2.5', 2.5);
        await accepted(5, 'IfcRectangleProfileDef', 'ProfileName', '$', null);
        await accepted(5, 'IfcRectangleProfileDef', 'ProfileType', '.CURVE.', { enum: 'CURVE' });
        await accepted(13, 'IfcPolyline', 'Points', '(#1,#11,#12,#1)', [{ ref: 1 }, { ref: 11 }, { ref: 12 }, { ref: 1 }]);
        await accepted(8, 'IfcPropertySingleValue', 'NominalValue', "IFCLABEL('EI 60')", { type: 'IfcLabel', value: 'EI 60' });
        await accepted(8, 'IfcPropertySingleValue', 'Name', { k: 'str', v: 'emoji \u{1F600}' }, 'emoji \u{1F600}');
      }
    } finally { session.close(); }
  }, 60000);

  test('step attr: the rules a change breaks, on the record, on a record that refers to it and in an INVERSE count; old faults do not count', async (assert) => {
    const session = sa.session();
    try {
      for (const [rel, fileSchema] of SCHEMAS) {
        const recs = records(rel);
        const reader = await stepText.open(bytesOf(fileSchema, recs));
        try {
          /** The rules broken when an attribute of a record gets a text, as STEP-kod's box tries them. */
          const broken = async (id, index, text, targets = []) => {
            const file = await reader.ruleFile(id, targets, sa.RULE_RECORDS);
            assert.equal(sa.parseRecord(file.lines[0]).id, id, `${rel}: the record first`);
            const after = [sa.replaceArg(file.lines[0], sa.parseRecord(file.lines[0]), index, text)].concat(file.lines.slice(1));
            return (await session.rules(rel, fileSchema, file.lines, after, [id].concat(file.referrers, targets), file.complete)).map((f) => `${f.rule}@${f.instance}`);
          };
          assert.deepEqual(await broken(5, 3, '-1.'), ['IfcPositiveLengthMeasure.WR1@5'], `${rel}: a type's WHERE rule`);
          // The point becomes 2D under a 3D placement, a loop and a polyline whose other points are 3D.
          const flat = await broken(1, 0, '(1.,2.)');
          assert.ok(flat.includes(rel === 'IFC2X3' ? 'IfcAxis2Placement3D.WR1@3' : 'IfcAxis2Placement3D.LocationIs3D@3'), `${rel}: the rule of the placement that refers to the point: ${flat}`);
          assert.ok(flat.some((x) => /^IfcPolyLoop\.\w+@10$/.test(x)) && flat.some((x) => /^IfcPolyline\.\w+@13$/.test(x)), `${rel}: the loop's and the polyline's rules: ${flat}`);
          assert.equal(flat.length, 3, `${rel}: nothing else`);
          assert.deepEqual(await broken(23, 4, '#21', [20, 21]), [rel === 'IFC2X3' ? 'IfcRelDecomposes.WR31@23' : 'IfcRelAggregates.NoSelfReference@23'], `${rel}: the entity's own rule`);
          assert.deepEqual(await broken(24, 5, '(#21)', [22, 21]), ['inverse-cardinality@21'], `${rel}: a part in two aggregations`);
          assert.deepEqual(await broken(31, 0, '(2.,2.)'), [], `${rel}: the 2D point of a 3D placement was a fault before`);
          assert.deepEqual(await broken(5, 3, '3.'), [], `${rel}: a good value breaks nothing`);
        } finally { reader.close(); }
      }
    } finally { session.close(); }
  }, 60000);
})();
