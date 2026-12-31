// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Opening a model without reading the values of its rows (P-3199): which files are plainly sound, and that every other one is opened as ever, so
 * that what is wrong with it is said in the same words at the same moment.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const HEAD = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('m.ifc','2026-01-01T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n"; const END = 'ENDSEC;\nEND-ISO-10303-21;\n';
  const ROWS = ["#1=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'P',$,$,$,$,(#5),#2);", '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#4=IFCAXIS2PLACEMENT3D(#6,$,$);', "#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,$);", '#6=IFCCARTESIANPOINT((0.,0.,0.));',
    "#7=IFCWALL('1YvctVUKr0kugbFTf53O9L',$,'V',$,$,#8,$,$,.SOLIDWALL.);", '#8=IFCLOCALPLACEMENT($,#4);', "#9=IFCPROPERTYSET('2YvctVUKr0kugbFTf53O9L',$,'SE_Prov',$,(#10,#11));", "#10=IFCPROPERTYSINGLEVALUE('A',$,IFCLABEL('x'),$);", "#11=IFCPROPERTYSINGLEVALUE('B',$,IFCREAL(1.5),$);", "#12=IFCRELDEFINESBYPROPERTIES('3YvctVUKr0kugbFTf53O9L',$,$,$,(#7),#9);"];
  const made = (rows = ROWS, head = HEAD, end = END) => head + rows.join('\n') + '\n' + end;
  const sub = (/** @type {number} */ i, /** @type {string} */ row) => made(ROWS.map((r, k) => (k === i - 1 ? row : r)));
  const wall = (/** @type {string} */ name) => sub(7, `#7=IFCWALL('1YvctVUKr0kugbFTf53O9L',$,${name},$,$,#8,$,$,.SOLIDWALL.);`);
  /** A file, and how many rows are plainly sound: below 0 when characters are to be written otherwise first. @type {Array<[string, string, number]>} */
  const FILES = [
    ['sound', made(), 12], ['with CRLF', made().replace(/\n/g, '\r\n'), 12], ['with blanks', sub(6, '#6 = IFCCARTESIANPOINT ( ( 0. ,\n 0. , 0. ) ) ;'), 12], ['a row in a string', wall("'V;#6=(''x'');'"), 12], ['an owner history', made(ROWS.concat(['#13=IFCOWNERHISTORY($,$,$,.ADDED.,1796224289,$,$,1796224289);'])), 13], ['the largest whole number', sub(3, '#3=IFCCARTESIANPOINTLIST2D(((2147483647,-2147483648)));'), 12], ['one more', sub(3, '#3=IFCCARTESIANPOINTLIST2D(((2147483648,0)));'), 0], ['one less', sub(3, '#3=IFCCARTESIANPOINTLIST2D(((0,-2147483649)));'), 0],
    ['an empty list', sub(6, '#6=IFCCARTESIANPOINT(());'), 12],
    ['a list in a list', made(ROWS.concat(['#13=IFCCARTESIANPOINTLIST3D(((0.,0.,0.),(1.,2.,3.)));'])), 13], ['escaped characters', wall("'V\\X2\\00E4\\X0\\gg'"), -12], ['raw characters', wall("'V\u00e4gg'"), -12],
    ['a reference to nothing', sub(8, '#8=IFCLOCALPLACEMENT($,#99);'), 12], ['too few values', sub(7, "#7=IFCWALL('1YvctVUKr0kugbFTf53O9L',$,'V');"), 12], ['a class that is not there', sub(7, "#7=IFCWALLX('1YvctVUKr0kugbFTf53O9L',$,'V',$,$,#8,$,$,.SOLIDWALL.);"), 12],
    ['cut in a row', made().slice(0, -160), 0], ['cut between rows', HEAD + ROWS.slice(0, 9).join('\n') + '\n', 0], ['cut in a string', HEAD + ROWS.slice(0, 6).join('\n') + "\n#7=IFCWALL('1Yvct", 0], ['without an end', made(ROWS, HEAD, ''), 0], ['empty', '', 0], ['words alone', 'hej hej\n', 0],
    ['two dots in a number', sub(6, '#6=IFCCARTESIANPOINT((0.,1.2.3,0.));'), 0], ['what is no value', sub(6, '#6=IFCCARTESIANPOINT((0.,@!,0.));'), 0], ['words between rows', made(ROWS.slice(0, 6).concat(['hej hopp;'], ROWS.slice(6))), 0], ['a comment', made(ROWS.slice(0, 6).concat(['/* #7=IFCWALL(); */'], ROWS.slice(6))), 0],
    ['a comment in a row', sub(6, "#6=IFCCARTESIANPOINT(/* a ' */(0.,0.,0.));"), 0], ['a class in small letters', sub(6, '#6=IfcCartesianPoint((0.,0.,0.));'), 0], ['no class', sub(6, '#6=((0.,0.,0.));'), 0], ['an id over 32 bits', made().replace(/#11(?=[=)])/g, '#4294967000'), 0], ['the id 0', made(ROWS.concat(['#0=IFCCARTESIANPOINT((1.,2.,3.));'])), 0]];
  const latin = (/** @type {string} */ s) => Uint8Array.from(s, (c) => c.charCodeAt(0));

  test('row check: a file whose every row is plainly well written is told from every other, with how many rows it has (P-3199)', async (assert) => {
    const { rowsOf } = D.require('engines/python/row-check');
    for (const [name, text, want] of FILES) { const got = rowsOf(latin(text)); assert.equal(got.plain ? got.rows : 0 - got.rows, want, name); }
    const { rootsOf } = D.require('engines/python/row-check'); const seen = /** @type {any} */ ({}); rowsOf(latin(made()), seen); const all = ['IFCPROJECT', 'IFCWALL', 'IFCPROPERTYSET'];
    const got = rootsOf(seen, all); const pairs = new Uint32Array(got.guids.buffer); assert.deepEqual([got.rows, pairs.length, got.lacking, got.unowned], [12, 6, [], true]); assert.deepEqual([pairs[0], pairs[2], pairs[4]].sort(), [1, 7, 9]);
    assert.ok(seen.names.includes('IFCSIUNIT') && !seen.names.some((/** @type {string} */ n) => !/^IFC[A-Z0-9]+$/.test(n))); assert.equal(rootsOf(seen, all.concat('IFCSIUNIT')), null, 'a rooted row without a GlobalId');
    // Cut anywhere, it is never sound.
    const whole = made().trimEnd(); for (let n = 0; n < whole.length; n++) if (rowsOf(latin(whole.slice(0, n))).rows) throw new Error('taken for whole when cut at ' + n);
    return FILES.length + ' files';
  });

  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  test('row check: a model opened without its values says, holds and writes what it does when all of it is read; a broken one is refused in the same words when it is opened; and its file may be replaced meanwhile (P-3199)', async (assert) => {
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { bridge } = D.require('data/python-bridge'); await bridge.start(); await bridge.ensurePackages(['ifcopenshell']);
    const py = (/** @type {string} */ code, /** @type {string} */ call) => bridge.engine.evalJson(`(exec(${JSON.stringify(code)}, vars(_dataspatium)), ${call})[1]`);
    const HELP = `def _try_open(path):
    import re, json
    def told(m):
        if m is None:
            return None
        out = [sorted(m.entity_names()), m.get_max_id(), [x.id() for x in m.by_type("IfcRoot")], re.sub(r"FILE_NAME[^\\n]*", "", m.to_string())]
        for i in m.entity_names():
            try:
                out.append([i, m.by_id(i).is_a(), repr(m.by_id(i).get_info(recursive=False)), sorted(x.id() for x in m.get_inverse(m.by_id(i)))])
            except Exception as err:
                out.append([i, type(err).__name__ + str(err)])
        return out
    said = []
    for way in (_ifc_open, _ifc_open_lazily):
        try:
            said.append(["opened", told(way(path))])
        except Exception as err:
            said.append(["refused", type(err).__name__ + ": " + str(err)])
    return json.dumps(said)
def _try_hold(path):
    import json
    globals()["_held"] = _ifc_open_lazily(path)
    return json.dumps(len(_held.entity_names()))
def _try_held():
    import json
    m = globals().pop("_held")
    return json.dumps([m.by_id(7).Name, m.by_id(9).Name, len(m.to_string().splitlines())])
`;
    // What is known of the whole model is the same whoever reads it: the check on its way through the file, the core out of its text or the core of the model.
    const KNOWN = `def _try_known(path):
    import json
    m = _ifc_open_lazily(path, True)
    told, plain, asked = _ifc_known(m, path), Known(m, path=path), Known(m)
    of = lambda k: [k.count, k.top, list(k.guids), sorted(k.void), k.unowned]
    return json.dumps([_SPF_LAZILY[0], of(told) == of(plain) == of(asked), told.count, len(told.guids), len(told.void), told.unowned, _ifc_roots(m, path) is None])
`;
    const rel = "#13=IFCRELDEFINESBYPROPERTIES('3YvctVUKr0kugbFTf53O9L',$,$,$,(#7),"; const own = (/** @type {string} */ s) => s.replace("FILE_SCHEMA(('IFC4'))", "FILE_SCHEMA(('IFC2X3'))");
    for (const [name, text, want] of /** @type {Array<[string, string, any[]]>} */ ([['as it is', made(), [12, 4, 0, false]], ['a set', made(ROWS.concat([rel + '#9);'])), [13, 5, 0, false]], ['a set that is not there', made(ROWS.concat([rel + '#99);'])), [13, 5, 1, false]],
      ['a name like a GlobalId', sub(10, "#10=IFCPROPERTYSINGLEVALUE('4YvctVUKr0kugbFTf53O9L',$,IFCLABEL('x'),$);"), [12, 4, 0, false]], ['no owner', own(made()), [12, 4, 0, true]], ['a short GlobalId', sub(7, "#7=IFCWALL('kort',$,'V',$,$,#8,$,$,.SOLIDWALL.);"), [12, 4, 0, false]]])) {
      await bridge.writeFile('/data/prov/kand.ifc', latin(text)); const got = await py(KNOWN, '_dataspatium._try_known("/data/prov/kand.ifc")'); assert.deepEqual(got, ['', true, ...want, true], name);
    }
    const opened = /** @type {string[]} */ ([]); const refused = /** @type {string[]} */ ([]);
    for (const [name, text] of FILES) {
      await bridge.engine.writeFile('/data/rader.ifc', latin(text).buffer); const got = await py(HELP, '_dataspatium._try_open("/data/rader.ifc")'); const [whole, lazy] = typeof got === 'string' ? JSON.parse(got) : got;
      assert.deepEqual(lazy, whole, name); (whole[0] === 'opened' ? opened : refused).push(name);
    }
    assert.ok(opened.includes('sound') && refused.includes('two dots in a number'), `opened: ${opened.join(', ')}; refused: ${refused.join(', ')}`);
    // The file that an open model reads is never the one written after it at the same place.
    await bridge.engine.writeFile('/data/rader.ifc', latin(made()).buffer); await py(HELP, '_dataspatium._try_hold("/data/rader.ifc")');
    await bridge.engine.writeFile('/data/rader.ifc', latin('something else that is shorter').buffer); const held = await py('', '_dataspatium._try_held()'); const [w, s] = typeof held === 'string' ? JSON.parse(held) : held; assert.deepEqual([w, s], ['V', 'SE_Prov']);
    await bridge.engine.unlink('/data/rader.ifc').catch(() => {}); return `opened ${opened.length}, refused ${refused.length}: ${refused.join(', ')}`;
  }, 600000);
})();
