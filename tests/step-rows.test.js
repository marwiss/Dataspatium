// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests that a change is written as changed STEP rows (P-2312), with the real Pyodide (`?python=1` or cached components): every row the change
 * did not touch is the file's own to the byte and in its place, also when they are not in the order of their ids; what is written says the
 * same as IfcOpenShell's own write of the same model; new rows come last with ids above all before them; a file that cannot be written by
 * rows (one in a comment, several on a line, characters written straight into it) is written whole, and undo gives the file back to the byte. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { house } = D.require('tests/house-fixture');
  const created = /** @type {string[]} */ ([]);
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  const textOf = (/** @type {Uint8Array} */ bytes) => new TextDecoder('latin1').decode(bytes);
  const rowsOf = (/** @type {string} */ text) => text.slice(text.indexOf('\nDATA;')).split(/\r?\n/).filter((x) => x.startsWith('#'));
  const idOf = (/** @type {string} */ row) => Number(row.slice(1, row.indexOf('=')));
  /** The wheel compares each file it writes by rows with IfcOpenShell's own write of the same model, and stops the change when they differ. */
  const PROOF = `
import dataspatium as _d, ifcopenshell as _i
if not hasattr(_d._IfcRows, "plain"):
    _d._IfcRows.plain = _d._IfcRows.write
    def _proof(self, source, path=None):
        if not self.plain(source, path):
            return False
        if path is None:
            path = source + ".gave.ifc"
            _d._ifc_splice(source, self.splices, path)
        whole = path + ".whole.ifc"
        self.model.write(whole)
        said = lambda p: {i: f.by_id(i).to_string(True) for f in [_i.open(p)] for i in f.entity_names()}
        a, b, loose = said(path), said(whole), self.loose or b""
        b = {i: r for i, r in b.items() if not (i < len(loose) and loose[i])}
        head = lambda p: open(p, "rb").read().split(b"DATA;")[0].replace(b"\\r", b"")
        if a != b or head(path) != head(whole):
            raise AssertionError("by rows and whole differ: %s" % sorted(i for i in set(a) | set(b) if a.get(i) != b.get(i))[:10])
        return True
    _d._IfcRows.write = _proof
`;
  const bridgeOf = () => D.require('data/python-bridge').bridge;
  const ready = async () => { if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return false; await bridgeOf().start(); await bridgeOf().ensurePackages(['ifcopenshell']); const r = await bridgeOf().run(PROOF); const bad = r.entries.filter((/** @type {any} */ e) => e.kind === 'error'); if (bad.length) throw new Error(JSON.stringify(bad)); return true; };
  const read = async (/** @type {string} */ text, /** @type {string} */ name) => { const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); created.push(ds.id); return ds.id; };

  test('step rows: a change writes the rows it touched, and every other row stays to the byte (P-2312)', async (assert) => {
    if (!await ready()) return 'skipped: Python components not cached (open the page with ?python=1)';
    const ops = D.require('data/ifc-ops'); const recipes = D.require('data/recipes'); const model = D.require('data/model');
    const { text, ids } = house(); const told = [];
    const [head, body] = [text.slice(0, text.indexOf('\nDATA;') + 7), rowsOf(text)]; const rest = '\nENDSEC;\nEND-ISO-10303-21;\n';
    const mixed = head + body.map((row, i) => ({ row, at: (i * 7919) % body.length })).sort((a, b) => a.at - b.at).map((x) => x.row).join('\n') + rest;
    for (const [name, given] of [['ordnad', text], ['oordnad', mixed], ['windows', text.replace(/\n/g, '\r\n')]]) {
      const id = await read(given, name); const before = rowsOf(given); const known = (await D.require('data/datasets').get(id)).model.maxId; const names = new Map(before.map((r) => [idOf(r), r]));
      const steps = [{ tool: 'set_attributes', items: [{ id: ids['Racke 1'], description: 'Räcke åt söder' }] }, { tool: 'set_properties', ids: [ids['Racke 1']], pset: 'SE_Prov', properties: { Uppgift: 'Ny' } }];
      const seen = await ops.previewChangeset(id, steps); assert.equal(seen.report.errors, 0, name); assert.ok(seen.report.wrote.rows > 0, name + ' by rows: ' + JSON.stringify(seen.report.wrote));
      const after = rowsOf(textOf(seen.bytes)); const kept = after.filter((r) => names.has(idOf(r))); const fresh = after.filter((r) => !names.has(idOf(r)));
      assert.deepEqual(kept.map(idOf), before.map(idOf), name + ': every row in its place');
      const other = kept.filter((r) => names.get(idOf(r)) !== r); assert.ok(other.length && other.length < 6, `${name}: ${other.length} rows written anew`);
      assert.ok(other.some((r) => r.includes('R\\X2\\00E4\\X0\\cke')), 'characters as STEP writes them');
      assert.deepEqual(after.slice(-fresh.length), fresh, name + ': the new rows last'); assert.ok(fresh.length && fresh.every((r) => idOf(r) > known), name + ': above every id before');
      assert.deepEqual([seen.report.losses.instances, seen.report.losses.values, seen.report.entities], [0, 0, after.length], name + ': nothing lost, and counted');
      if (name === 'windows') assert.ok(!/[^\r]\n/.test(textOf(seen.bytes)), 'the file\'s own line ends');
      // Taken away: its rows go, and what named it is written anew without it.
      const less = await ops.previewChangeset(id, [{ tool: 'delete_elements', ids: [ids['Racke 1']], confirm: true }]); assert.ok(less.report.wrote.rows > 0, name);
      const left = rowsOf(textOf(less.bytes)); assert.ok(left.length < before.length && !left.some((r) => new RegExp(`#${ids['Racke 1']}\\b`).test(r.replace(/'[^']*'/g, ''))), name + ': gone, and nothing names it');
      ops.forgetPreview(); told.push(`${name}: ${other.length} + ${fresh.length}`);
      if (name !== 'ordnad') continue;
      const was = textOf((await model.original(id)).bytes);
      await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(steps) }); assert.ok(textOf((await model.original(id)).bytes) !== was);
      await recipes.apply(id, 'ifc_python', { code: `def step(model):\n    model.by_id(${ids['Racke 1']}).Name = "Kodat"\n    return model` });
      const coded = rowsOf(textOf((await model.original(id)).bytes)); assert.equal(coded.filter((r) => names.get(idOf(r)) !== undefined && names.get(idOf(r)) !== r).length, other.length, 'the Python step too writes its rows alone');
      await recipes.undo(id); await recipes.undo(id); assert.equal(textOf((await model.original(id)).bytes), was, 'undone to the byte');
    }
    return told.join(', ');
  }, 600000);

  test('step rows: a file that is not a row for each instance is written whole, and says why (P-2312)', async (assert) => {
    if (!await ready()) return 'skipped: Python components not cached (open the page with ?python=1)';
    const ops = D.require('data/ifc-ops'); const { text, ids } = house(); const old = rowsOf(text)[3]; const said = [];
    for (const [name, given, why] of [['kommentar', text.replace('\nENDSEC;\nEND-ISO', `\n/* before:\n${old} */\nENDSEC;\nEND-ISO`), 'rows'], ['samma rad', text.replace(/;\n#/g, ';#'), 'rows'], ['tecken', text.replace("'Racke 1'", "'Räcke 1'"), 'characters']]) {
      assert.ok(given !== text, name); const id = await read(given, name);
      const seen = await ops.previewChangeset(id, [{ tool: 'set_attributes', items: [{ id: ids['Racke 1'], description: 'Prov' }] }]); assert.deepEqual(seen.report.wrote, { whole: why }, name); assert.ok(textOf(seen.bytes).includes("'Prov'"), name); said.push(name); ops.forgetPreview();
    }
    return said.join(', ');
  }, 600000);


  test('step rows: the model of a preview stays open for the next change of the same file, which then says and writes the same as if it were read, and goes before anything else (P-2312, P-2979)', async (assert) => {
    if (!await ready()) return 'skipped: Python components not cached (open the page with ?python=1)';
    const ops = D.require('data/ifc-ops'); const recipes = D.require('data/recipes'); const model = D.require('data/model'); const { text, ids } = house(); const id = await read(text, 'öppen');
    const plain = (/** @type {string} */ x) => x.replace(/\d{4}-\d\d-\d\dT[\d:]+/g, 'T').replace(/,\d{10}(?=[,)])/g, ',S'); const told = (/** @type {any} */ r) => { const { times: _t, kept: _k, ...rest } = r; return plain(JSON.stringify(rest)); };
    const left = async () => { const r = await bridgeOf().engine.evalJson('__import__("json").dumps(len([m for k, m in _dataspatium._ifc_open_kept.items() if k == "base" and m is not None]))'); return Number(r); };
    const one = [{ tool: 'set_attributes', items: [{ id: ids['Racke 1'], description: 'Räcke åt söder', name: 'Räcket' }] }]; const two = [{ tool: 'set_properties', ids: [ids['Racke 1']], pset: 'SE_Prov', properties: { Uppgift: 'Ny' } }]; const gone = [{ tool: 'delete_elements', ids: [ids['Racke 1']], confirm: true }]; const renewed = [{ tool: 'renew_guids', ids: [ids['Racke 1']], confirm: true }];
    const look = async (/** @type {any[]} */ steps) => { const x = await ops.previewChangeset(id, steps, { changesetId: 'prov-oppen' }); return { report: told(x.report), text: plain(textOf(x.bytes)), kept: x.report.kept }; };
    const fresh = []; for (const steps of [one, two, gone]) { await bridgeOf().engine.evalJson('_dataspatium._ifc_let_go()'); fresh.push(await look(steps)); }
    await bridgeOf().engine.evalJson('_dataspatium._ifc_let_go()'); const used = [];
    for (const n of [0, 1, 2, 1, 0]) { const x = await look([one, two, gone][n]); used.push(x.kept.used); assert.equal(x.text, fresh[n].text, `the file of ${n}`); assert.equal(x.report, fresh[n].report, `the report of ${n}`); }
    assert.deepEqual(used, [0, 1, 1, 1, 1], 'what was removed is put back where it was (P-3166)');
    const anew = await look(renewed); assert.deepEqual([anew.kept.used, anew.kept.left, (await look(two)).kept.used], [1, 1, 1], 'new GlobalIds are taken back too (P-3166)');
    // A change that cannot be taken back leaves no model: it is read again while nobody waits (P-2940). No step is known to be such a one, so the wheel is told that this is.
    const stuck = async () => {
      const set = (/** @type {string} */ to) => bridgeOf().engine.evalJson(`__import__("json").dumps(setattr(_dataspatium._IfcTouched, "back", ${to}))`);
      await set('(lambda real: lambda self: (real(self), "like")[1])(_dataspatium._IfcTouched.__dict__["back"])'); try { assert.equal((await look(one)).kept.left, 0, 'no model is left'); } finally { await set('_dataspatium._IfcTouched.back.__closure__[0].cell_contents'); }
    };
    await stuck(); assert.equal(await bridgeOf().opened, true, 'read again'); assert.equal(await left(), 1);
    const next = await look(two); assert.equal(next.kept.used, 1, 'it is used'); assert.deepEqual([next.text, next.report], [fresh[1].text, fresh[1].report], 'and say the same');
    await stuck(); assert.equal((await look(one)).kept.used, 0, 'who comes at once does not wait for it'); assert.equal(await bridgeOf().opened, false);
    // A step that cannot be done leaves the model as it was, for the next one.
    let said = ''; try { await look([one[0], { tool: 'delete_elements', ids: [999999], confirm: true }]); } catch (err) { said = String((err && err.message) || err); }
    assert.ok(said, 'refused'); assert.equal(await left(), 1); const after = await look(two); assert.equal(after.kept.used, 1, 'the model is there still'); assert.deepEqual([after.text, after.report], [fresh[1].text, fresh[1].report], 'and is the file\'s');
    assert.equal(await left(), 1); await bridgeOf().run('1 + 1'); assert.equal(await left(), 0, 'the person\'s code has the memory to itself');
    // Approved after its preview: the same file, and the model that is open is carried on to it, for change after change (P-3166).
    const start = await look(one); const early = start.kept.token; const approve = async (/** @type {any[]} */ steps, /** @type {string} */ name) => { await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(steps), changeset_id: name }); return plain(textOf((await model.original(id)).bytes)); };
    assert.equal(await approve(one, 'prov-oppen'), start.text, 'approved as shown'); assert.equal(await left(), 1, 'open still');
    const alone = async () => { const x = await look(two); await bridgeOf().engine.evalJson('_dataspatium._ifc_let_go()'); const y = await look(two); assert.deepEqual([x.text, x.report, y.kept.used], [y.text, y.report, 0], 'as the file read anew'); return x.kept.used; };
    assert.equal(await alone(), 1, 'carried on');
    for (const [k, steps] of [[{ tool: 'edit_element', id: ids['Racke 1'], name: 'Andra' }], [{ tool: 'set_properties', ids: [ids['Racke 1']], pset: 'SE_Prov', properties: { Uppgift: 'Tredje' } }], gone].entries()) { await approve(steps, 'prov-oppen-' + k); if (k < 2) assert.equal(await alone(), 1, 'carried on ' + k); }
    // Undone it is the file that the last change was made in, byte for byte, and the model taken back to it is told by the file's sum; undone once more it is
    // one that no open model is of. The token of an earlier change's file never stands for this one's.
    await recipes.undo(id); assert.equal(await alone(), 1, 'the file that the open model is of'); await recipes.undo(id); assert.equal(await alone(), 0, 'the file is another now'); await recipes.redo(id); assert.ok(early && (await look(two)).kept.token !== early, 'a token is one change\'s own');
    const digest = D.require('platform/digest'); await recipes.undo(id); const older = (await model.original(id)).bytes; bridgeOf().made = { token: early, sum: digest.sha256Hex(older) }; assert.equal(await alone(), 0, 'an old token opens nothing');
    // A model that nobody has open any longer is not read again. It is closed before the reading is due, which a slow computer's removing need not be.
    const datasets = D.require('data/datasets'); const isOpen = datasets.isOpen; assert.equal(isOpen(id), true);
    try { datasets.isOpen = (/** @type {string} */ x) => x !== id && isOpen(x); await stuck(); assert.equal(await bridgeOf().opened, false, 'a closed model is left alone'); assert.equal(await left(), 0); } finally { datasets.isOpen = isOpen; }
    await datasets.remove(id); assert.equal(isOpen(id), false, 'a removed model is closed');
    ops.forgetPreview(); return used.join(' ');
  }, 300000);

  test('step rows: one reading of the file says and writes what two do, whatever the steps are, and a file changed in between is read anew (P-2979)', async (assert) => {
    if (!await ready()) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { text, ids } = house(); const bridge = bridgeOf(); await bridge.writeFile('/data/prov/en.ifc', new TextEncoder().encode(text));
    const r = await bridge.run(`
import json, re, os, dataspatium as d
P, OUT, R = "/data/prov/en.ifc", "/data/prov/en-ut.ifc", ${ids['Racke 1']}
m = d._ifc_open(P); st = m.by_type("IfcBuildingStorey")[0].Name; del m
wall = {"tool": "create_wall", "storey": st, "start": [0, 0], "end": [5, 0], "thickness": .2, "height": 2.7, "name": "Ny"}
jobs = {"name": [{"tool": "set_attributes", "items": [{"id": R, "name": "Räcket", "description": "Prov"}]}], "wall": [wall],
 "door": [wall, {"tool": "create_opening", "wall_id": "new-1", "offset": 1, "width": .9, "height": 2.1, "sill": 0, "fill": "door", "name": "D"}],
 "height": [wall, {"tool": "edit_element", "id": "new-1", "height": 2.5}], "delete": [{"tool": "delete_elements", "ids": [R], "confirm": True}],
 "move": [{"tool": "transform_elements", "ids": [R], "dx": .4, "dy": .4, "dz": 0}], "class": [{"tool": "change_class", "ids": [R], "ifc_class": "IfcBuildingElementProxy"}],
 "pset": [{"tool": "set_properties", "ids": [R], "pset": "Pset_RailingCommon", "properties": {"IsExternal": True}}, {"tool": "set_properties", "ids": [R], "pset": "SE_Prov", "properties": {"Egen": "x"}}],
 "slab": [{"tool": "create_slab", "storey": st, "outline": [[0, 0], [8, 0], [8, 5], [0, 5]], "thickness": .2, "name": "B"}]}
S = [json.dumps({"keep": True, "changeset_id": "a"}), json.dumps({"express": True, "changeset_id": "a"})]
same = lambda x: re.sub(r"\\d{4}-\\d\\d-\\d\\dT[\\d:]+", "T", re.sub(r",\\d{10}(?=[,)])", ",S", x))
def go(ops, opts):
    rep = json.loads(d._ifc_changeset(P, json.dumps(ops), OUT, opts)); times = rep.pop("times"); kept = rep.pop("kept", None)
    return same(json.dumps(rep, sort_keys=True)), same(open(OUT, encoding="utf-8").read()), "reread" in times, kept
back, opens, real, out = d._IfcTouched.back, [0], d._ifc_open_lazily, {}
halves = {}
def counted(path, known=False):
    opens[0] += 1
    return real(path, known)
json.dump({"name": "en.ifc", "maxId": 0}, open(P + ".json", "w"))
try:
    d._ifc_open_lazily = counted
    for name, ops in jobs.items():
        for k, opts in enumerate(S):
            d._ifc_let_go(); d._IfcTouched.back = lambda self: None; opens[0] = 0; two = go(ops, opts); n = opens[0]
            d._ifc_let_go(); d._IfcTouched.back = back; opens[0] = 0; one = go(ops, opts)
            out[name + str(k)] = [n, opens[0], one[0] == two[0], one[1] == two[1], one[2], two[2], (one[3] or {}).get("left")]
            if k == 0:
                # The file first and what is tried of it afterwards (B-437), on a model that a change nobody waited for was made in: as in one go.
                d._ifc_changeset_first(P, json.dumps(jobs["wall"]), OUT, opts); first = json.loads(d._ifc_changeset_first(P, json.dumps(ops), OUT, opts)); file = same(open(OUT, encoding="utf-8").read()); late = json.loads(d._ifc_changeset_rest(first["begun"]))
                late.pop("times"); kept = late.pop("kept"); halves[name] = [same(json.dumps(late, sort_keys=True)) == one[0], file == one[1], kept["used"], all(first[x] == late[x] for x in ("created", "changed", "deleted")), "errors" in first, d._ifc_changeset_rest(first["begun"])]
    d._ifc_let_go(); go(jobs["name"], S[0]); opens[0] = 0
    text = open(P, encoding="utf-8").read(); open(P, "w", encoding="utf-8").write(text.replace("'Racke 1'", "'Racke X'")); after = go(jobs["pset"], S[0])
    out["changed"] = [opens[0], after[3]["used"], "'Racke X'" in after[1]]
    t = json.loads(d._ifc_changeset_first(P, json.dumps(jobs["name"]), OUT, S[0]))["begun"]; d._ifc_let_go()
    out["halves"] = [halves, d._ifc_changeset_rest(t), [len(json.loads(d._ifc_changeset(P, json.dumps(jobs["wall"]), OUT, json.dumps(o)))["topology"]) for o in ({"topology": False}, {})]]
finally:
    d._IfcTouched.back, d._ifc_open_lazily = back, real; d._ifc_let_go()
print(json.dumps(out))`);
    const said = r.entries.filter((/** @type {any} */ e) => e.kind !== 'input').map((/** @type {any} */ e) => e.text).join(''); assert.ok(said.includes('{"name0"'), said); const got = JSON.parse(said.slice(said.indexOf('{"name0"')));
    assert.deepEqual(got.changed, [1, 0, true], 'a file that changed in between is another file'); delete got.changed;
    const [halves, let_, topology] = got.halves; delete got.halves; assert.deepEqual([let_, topology], ['null', [0, 1]], 'nothing is left of a change let go of, and the topology is told when it is asked for');
    for (const [name, x] of Object.entries(halves)) assert.deepEqual(x, [true, true, 1, true, false, 'null'], `${name}: the file first and the rest later are what one go gives`); assert.equal(Object.keys(halves).length, 9);
    for (const [name, x] of Object.entries(got)) assert.deepEqual(x.slice(0, 6), [2, 1, true, true, false, true], `${name}: two readings, one, the same report, the same file`);
    assert.equal(Object.keys(got).length, 18); assert.deepEqual([got.name0[6], got.wall0[6], got.delete0[6]], [1, 1, 1], 'the model is there for the next change');
    return Object.keys(got).join(' ');
  }, 600000);

  test('step rows: what a change broke is looked for only near what it touched, and is what the whole model says (P-2940)', async (assert) => {
    if (!await ready()) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { text } = house(); await bridgeOf().writeFile('/data/prov/hus.ifc', new TextEncoder().encode(text));
    const r = await bridgeOf().run(`
import ifcopenshell, json, ifcopenshell.guid, dataspatium as d
base = d._ifc_open("/data/prov/hus.ifc")
def first(m, cls): return next(iter(m.by_type(cls)))
def away(m):
    for r in list(first(m, "IfcRailing").ContainedInStructure): m.remove(r)
def alone(m): m.create_entity("IfcOpeningElement", ifcopenshell.guid.new(), Name="Hal")
def door(m): m.create_entity("IfcDoor", ifcopenshell.guid.new(), Name="Dorr")
def twice(m): m.create_entity("IfcBuildingElementProxy", first(m, "IfcRailing").GlobalId, Name="Dubbel")
def empty(m): first(m, "IfcRelContainedInSpatialStructure").RelatedElements = []
def same(m): first(m, "IfcRailing").Name = "Nytt"
def swap(m): first(m, "IfcRailing").GlobalId = ifcopenshell.guid.new()
out = []
for work in (away, alone, door, twice, empty, same, swap):
    m = d._ifc_open("/data/prov/hus.ifc"); k = d.Known(m, path="/data/prov/hus.ifc"); t = d._IfcTouched(m, k)
    work(m)
    t.let_go(); rows = d._IfcRows(m, t); assert rows.write("/data/prov/hus.ifc", "/data/prov/ut.ifc"), rows.why
    had = d._ifc_integrity(base); whole = [f for k, f in d._ifc_integrity(m).items() if k not in had]
    now, had = d._ifc_guids_after(m, t, {}); real, old = d._Rules(m).guids, d._Rules(base).guids; every = set(real) | set(old)
    guids = {g: now.get(g, 0) for g in every if now.get(g, 0)}
    out.append([work.__name__, d._ifc_integrity_new(base, m, rows.checked()) == whole, guids == real, len(whole), max(guids.values()), {g: had.get(g, 0) for g in every if had.get(g, 0)} == old])
print(json.dumps(out))`);
    const said = r.entries.filter((/** @type {any} */ e) => e.kind !== 'input').map((/** @type {any} */ e) => e.text).join(''); assert.ok(said.includes('[['), said); const got = JSON.parse(said.slice(said.indexOf('[[')));
    assert.ok(got.length === 7 && got.every((/** @type {any[]} */ x) => x[1] === true && x[2] === true && x[5] === true), said);
    const found = Object.fromEntries(got.map((/** @type {any[]} */ x) => [x[0], [x[3] > 0, x[4]]])); assert.deepEqual([found.away, found.alone, found.door, found.twice[1], found.same, found.swap], [[true, 1], [true, 1], [true, 1], 2, [false, 1], [false, 1]], said);
    return said.trim().slice(0, 400);
  }, 180000);

  test('step rows: a file whose places are known is written by them, change after change, just as when it is looked through, and the page puts it together (P-3166)', async (assert) => {
    if (!await ready()) return 'skipped: Python components not cached (open the page with ?python=1)';
    const bridge = bridgeOf(); const { text } = house(); await bridge.writeFile('/data/prov/platser.ifc', new TextEncoder().encode(text));
    const r = await bridge.run(`
import json, os, random, ifcopenshell, dataspatium as d
random.seed(7); P = "/data/prov/platser.ifc"; places, near, most = None, 0, d._IfcRows.BLOCK
try:
    d._IfcRows.BLOCK = 2000
    for step in range(12):
        m = d._ifc_open(P); t = d._IfcTouched(m); d._ifc_hold_ids(m, 0)
        for _ in range(1 + step % 4):
            kind = random.choice(("name", "new", "gone")); there = m.by_type("IfcCartesianPoint") if kind == "gone" else m.by_type("IfcElement")
            if kind == "name": random.choice(there).Name = "x" * random.randint(1, 60)
            elif kind == "new": m.create_entity("IfcBuildingElementProxy", ifcopenshell.guid.new(), Name="Ny")
            else:
                free = [p for p in there if not m.get_inverse(p)] or [m.create_entity("IfcCartesianPoint", (0.0, 1.0))]
                m.remove(free[0])
        t.let_go(); a = d._IfcRows(m, t); b = d._IfcRows(m, t, None, places); assert a.write(P, P + ".a"), a.why; assert b.write(P), b.why
        assert (a.splices, a.before, a.after) == (b.splices, b.before, b.after), step
        near += places is not None and b.places is places; places = b.places.after(b, b.size()); d._ifc_pieces(b.splices, P + ".p")
        if step < 11: os.replace(P + ".a", P)
finally:
    d._IfcRows.BLOCK = most
print(json.dumps([near, len(places.blocks)]))`);
    const said = r.entries.filter((/** @type {any} */ e) => e.kind !== 'input').map((/** @type {any} */ e) => e.text).join(''); assert.ok(/\[11, \d+\]/.test(said), said);
    const [whole, joined] = [await bridge.readFile('/data/prov/platser.ifc.a'), await bridge.engine.readSpliced('/data/prov/platser.ifc', '/data/prov/platser.ifc.p')];
    assert.equal(textOf(joined), textOf(whole), 'the page\'s file'); return said.trim();
  }, 180000);

  test('step rows: what Ändra reads of an element, and a tool taken up in a large model, leave the model open for the change that comes, and a check under way is done anew (P-3166)', async (assert) => {
    if (!await ready()) return 'skipped: Python components not cached (open the page with ?python=1)';
    const ops = D.require('data/ifc-ops'); const bridge = bridgeOf(); const { text, ids } = house(); const id = await read(text, 'öppen i förväg'); const rail = ids['Racke 1']; const steps = [{ tool: 'set_attributes', items: [{ id: rail, description: 'Ny' }] }];
    const used = async (/** @type {string} */ name) => { const x = await ops.previewChangeset(id, steps, { changesetId: name }); assert.equal(x.report.errors, 0, name); return x.report.kept.used; };
    await bridge.run('1 + 1'); assert.equal(bridge.modelsOpen, false); assert.equal(await used('oppen-1'), 0, 'read for the change');
    await bridge.run('1 + 1'); const info = await ops.editInfoOf(id, rail); assert.ok(info.storeys.length); assert.equal(await used('oppen-2'), 1, 'after Ändra'); assert.deepEqual(await ops.editInfoOf(id, rail), info, 'the same read of the model a change was tried in');
    assert.equal((await ops.parametersOf(id, [rail, 999999])).length, 2); assert.equal((await ops.templatesOf(id, [rail])).length, 1); assert.equal(await used('oppen-3'), 1);
    await bridge.run('1 + 1'); assert.equal(await ops.openAhead(id), false, 'a small model is opened in a moment anyway'); assert.equal(await ops.openAhead(id, { least: 0 }), true); assert.equal(await used('oppen-4'), 1, 'after a tool'); assert.equal(await ops.openAhead(id, { least: 0 }), false, 'open already');
    const first = await ops.previewChangeset(id, steps, { changesetId: 'oppen-5', near: 'later' }); await ops.editInfoOf(id, rail); const late = await first.later(); assert.deepEqual([late.failed, !!late.gone, late.report.errors], [false, false, 0], 'its checks are done though something was read in between');
    ops.forgetPreview(); await bridge.run('1 + 1');
  }, 240000);

  test('step rows: the schema\'s rules find on what was written and what it names all that they find in the whole file, in a small model with the rules of the whole file too (P-2953, P-3166)', async (assert) => {
    if (!await ready()) return 'skipped: Python components not cached (open the page with ?python=1)';
    const bridge = bridgeOf(); await bridge.writeFile('/data/prov/regler.ifc', new TextEncoder().encode(house().text));
    const r = await bridge.run(`
import json, ifcopenshell, dataspatium as d
P = "/data/prov/regler.ifc"; base = d._ifc_open(P); had = set(d._ifc_express(base))
def first(m, cls): return next(iter(m.by_type(cls)))
def orphan(m):
    s = next(x for x in m.by_type("IfcProductDefinitionShape")); r = s.Representations[-1]
    s.Representations = [m.create_entity("IfcShapeRepresentation", *[r[k] for k in range(4)])]
def depth(m): first(m, "IfcExtrudedAreaSolid").Depth = -1.0
def name(m): first(m, "IfcProject").Name = None
def psets(m):
    for _ in "ab": m.create_entity("IfcRelDefinesByProperties", ifcopenshell.guid.new(), RelatedObjects=[first(m, "IfcRailing")], RelatingPropertyDefinition=m.create_entity("IfcPropertySet", ifcopenshell.guid.new(), Name="A", HasProperties=[m.create_entity("IfcPropertySingleValue", Name="x")]))
def two(m): m.create_entity("IfcProject", ifcopenshell.guid.new(), Name="Ett till", RepresentationContexts=first(m, "IfcProject").RepresentationContexts, UnitsInContext=first(m, "IfcProject").UnitsInContext)
def same(m): first(m, "IfcRailing").Name = "Nytt"
most, out = d.EXPRESS_MAX_ENTITIES, []
try:
    for work, d.EXPRESS_MAX_ENTITIES in [(w, 0) for w in (orphan, depth, name, psets, same)] + [(w, most) for w in (orphan, depth, name, psets, two, same)]:
        m = d._ifc_open(P); t = d._IfcTouched(m); work(m); t.let_go(); rows = d._IfcRows(m, t); assert rows.write(P, "/data/prov/ut.ifc"), rows.why
        whole = sorted([f["rule"], f["id"]] for k, f in d._ifc_express(m).items() if k not in had and f["rule"])
        got = d._ifc_express_new(base, m, size=1, ids=rows.written(), also=rows.checked(), limit=99)
        out.append([work.__name__, sorted([f["rule"], f["id"]] for f in got["findings"]) == whole, len(whole), got["ran"], (got.get("partial") or {}).get("checked", 0) > 0])
finally:
    d.EXPRESS_MAX_ENTITIES = most
print(json.dumps(out))`);
    const said = r.entries.filter((/** @type {any} */ e) => e.kind !== 'input').map((/** @type {any} */ e) => e.text).join(''); assert.ok(said.includes('[['), said); const got = JSON.parse(said.slice(said.indexOf('[[')));
    const large = [['orphan', true, true, false, true], ['depth', true, true, false, true], ['name', true, true, false, true], ['psets', true, true, false, true], ['same', true, false, false, true]];
    assert.deepEqual(got.map((/** @type {any[]} */ x) => [x[0], x[1], x[2] > 0, x[3], x[4]]), large.concat(large.slice(0, 4).concat([['two', true, true]], [large[4]]).map((x) => [x[0], x[1], x[2], true, false])), said); return said.trim().slice(0, 300);
  }, 180000);

  test('step rows: what the quick check at an approval does not see is told when the whole file has been tried afterwards, and an undone change is not answered for (P-3166)', async (assert) => {
    if (!await ready()) return 'skipped: Python components not cached (open the page with ?python=1)';
    const ops = D.require('data/ifc-ops'); const recipes = D.require('data/recipes'); const later = D.require('data/rules-later'); const bridge = bridgeOf(); const { text } = house(); const id = await read(text, 'regler efteråt');
    const solid = Number((/#(\d+)\s*=\s*IFCEXTRUDEDAREASOLID\(/.exec(text) || [])[1]); const bad = [{ tool: 'set_entity_attributes', id: solid, attributes: { Depth: -1 } }]; const good = [{ tool: 'set_entity_attributes', id: solid, attributes: { Depth: 2.5 } }];
    const rest = bridge.rulesRest; /** @type {any[]} */ const told = []; const off = bridge.on((/** @type {string} */ type, /** @type {any} */ x) => { if (type === 'rules') told.push(x); });
    // The quick check made blind, and the operation's own trial with it: a fault of ours, which only the whole file's run can find.
    const blind = (/** @type {boolean} */ on) => bridge.engine.evalJson(on ? '(setattr(_dataspatium, "_seen", (_dataspatium.broken_rules, _dataspatium._ChangeSet.rules_kept)), setattr(_dataspatium, "broken_rules", lambda *a, **k: {"broken": [], "checked": 1, "global_rules": [], "unread": []}), setattr(_dataspatium._ChangeSet, "rules_kept", lambda *a, **k: None), "null")[-1]'
      : '(setattr(_dataspatium, "broken_rules", _dataspatium._seen[0]), setattr(_dataspatium._ChangeSet, "rules_kept", _dataspatium._seen[1]), "null")[-1]');
    const approve = async (/** @type {any[]} */ steps, /** @type {string} */ name) => { const r = await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(steps), changeset_id: name }); return r.report.express; };
    try {
      bridge.rulesRest = 0; await ops.previewChangeset(id, good, { changesetId: 'efter-1' }); assert.equal(((await later.settled()) || {}).done, true, 'the open model is tried after a preview'); assert.equal(told.length, 0, 'and nothing said of what it had before');
      const sound = await approve(good, 'efter-1'); assert.deepEqual([sound.ran, sound.errors, sound.later], [true, 0, true]); const first = await later.settled(); assert.deepEqual([first.done, first.n, first.unsure, told.length], [true, 0, 0, 0], 'a sound change');
      await blind(true); await ops.previewChangeset(id, bad, { changesetId: 'efter-2' }); assert.equal((await approve(bad, 'efter-2')).errors, 0, 'the quick check is blind');
      const found = await later.settled(); assert.deepEqual([found.n, found.unsure, found.new.map((/** @type {any} */ x) => [x.rule, x.id])], [1, 0, [['IfcPositiveLengthMeasure.WR1', solid]]]); assert.deepEqual(told.map((x) => [x.id, x.n, x.rules]), [[id, 1, ['IfcPositiveLengthMeasure.WR1']]], 'told');
      await recipes.undo(id);
      // Another job takes the model on the way: the file is read again and tried, and what may have been there before is said to be so.
      bridge.rulesRest = 600; await ops.previewChangeset(id, bad, { changesetId: 'efter-3' }); await approve(bad, 'efter-3'); await bridge.run('1 + 1'); const again = await later.settled(); assert.deepEqual([again.done, again.n, again.unsure, told.length], [true, 0, 1, 2]); await recipes.undo(id);
      // Undone before the run: its answer would be of a file that is no more.
      await ops.previewChangeset(id, bad, { changesetId: 'efter-4' }); await approve(bad, 'efter-4'); await recipes.undo(id); assert.equal(await later.settled(), null, 'not answered for'); assert.equal(told.length, 2);
      // Without the model kept open (an approval that no preview went before) the whole file is tried at once, as ever.
      await blind(false); await bridge.run('1 + 1'); const whole = await approve(good, 'efter-5'); assert.deepEqual([whole.ran, whole.errors, whole.later], [true, 0, false]); return JSON.stringify(told.map((x) => [x.n, x.unsure]));
    } finally { off(); bridge.rulesRest = rest; await blind(false).catch(() => {}); }
  }, 300000);

  test('step rows: a file with the same STEP id on two rows is refused with the id, not as one the memory was too small for (P-2312)', async (assert) => {
    const sizes = D.require('data/model-size'); const { t } = D.require('ui/i18n'); const words = t('model.err.twice', { id: '#12' });
    assert.equal(sizes.told(new Error('ValueError: The STEP id #12 stands on more than one row of the file')).message, words);
    const { text, ids } = house(); const rowOf = (/** @type {number} */ id) => text.slice(text.indexOf(`\n#${id}=`)).split('\n')[1]; let said = '';
    const doubled = (/** @type {number} */ id) => text.replace('\nENDSEC;\nEND-ISO', `\n${rowOf(id)}\nENDSEC;\nEND-ISO`);
    try { await read(doubled(ids['Racke 1']), 'dubbel del'); } catch (err) { said = String((err && err.message) || err); }
    assert.equal(said, t('model.err.twice.read', { id: '#' + ids['Racke 1'] }), 'an element: the file is not read in');
    if (!await ready()) return 'the reading alone: Python components not cached (open the page with ?python=1)';
    const point = idOf(rowsOf(text).find((r) => /=\s*IFCCARTESIANPOINT\(/.test(r))); const id = await read(doubled(point), 'dubbel punkt'); said = '';
    try { await D.require('data/ifc-ops').previewChangeset(id, [{ tool: 'set_attributes', items: [{ id: ids['Racke 1'], description: 'Ny' }] }]); } catch (err) { said = String((err && err.message) || err); }
    assert.equal(said, t('model.err.twice', { id: '#' + point }));
    return said;
  }, 180000);
  test('step rows: IFC 4.3 under its earlier names (IFC4X3, IFC4X3_TC1, IFC4X3_ADD1) is shown by both engines, changed, saved as IFC4X3_ADD2 with a word about it, and compared; a file that only the earlier edition writes so keeps its name, and a draft is refused in words', async (assert) => {
    const { t } = D.require('ui/i18n'); const words = D.require('ai/core-words'); const engine = D.require('engines/ifc'); const sizes = D.require('data/model-size'); const { text, ids } = house(); const now = 'IFC4X3_ADD2';
    const as = (/** @type {string} */ name) => text.replace("(('IFC4'))", `(('${name}'))`); const schemaOf = (/** @type {string} */ x) => (/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/.exec(x) || [])[1]; const early = ['IFC4X3', 'IFC4X3_TC1', 'IFC4X3_ADD1'];
    assert.equal(schemaOf(as(now)), now, 'the fixture is given the name');
    const drawn = []; for (const name of [now].concat(early)) for (const one of ['ifclite', 'web-ifc']) drawn.push(`${one}: ${(await engine.meshes(new TextEncoder().encode(as(name)), { engine: one })).elements}`);
    engine.release(); assert.deepEqual(drawn, [0, 1, 2, 3].flatMap(() => drawn.slice(0, 2)), 'as many elements under every name'); assert.ok(!/: 0$/.test(drawn[0]) && !/: 0$/.test(drawn[1]), drawn.join(', '));
    const said = t('core.note.schema.named', { was: 'IFC4X3', now }); assert.equal(words.noteOf(`the file says IFC4X3, which IFC 4.3 was called before it was approved as ${now}; the changed file says that`), said);
    const draft = t('model.err.schema', { name: 'IFC4X3_RC4' }); assert.equal(sizes.told(new Error('SchemaError: Unsupported schema: IFC4X3_RC4')).message, draft);
    if (!await ready()) return 'the engines and the words alone: Python components not cached (open the page with ?python=1)';
    const ops = D.require('data/ifc-ops'); const recipes = D.require('data/recipes'); const model = D.require('data/model'); const datasets = D.require('data/datasets'); const rail = ids['Racke 1'];
    const steps = [{ tool: 'set_attributes', items: [{ id: rail, description: 'Prov' }] }]; const noted = (/** @type {any} */ r) => (r.notes || []).map(words.noteOf).filter((/** @type {string} */ n) => n && n.includes(now));
    const rows = (/** @type {string} */ x) => new Map(rowsOf(x).map((r) => [idOf(r), r]));
    for (const name of early) {
      const given = as(name); const id = await read(given, name); const seen = await ops.previewChangeset(id, steps); assert.equal(seen.report.errors, 0, name); assert.ok(seen.report.wrote.rows > 0, `${name} by rows: ${JSON.stringify(seen.report.wrote)}`);
      assert.equal(schemaOf(textOf(seen.bytes)), now, name); assert.deepEqual(noted(seen.report), [t('core.note.schema.named', { was: name, now })], name + ': said');
      const after = rows(textOf(seen.bytes)); assert.ok([...rows(given)].filter(([i, r]) => after.get(i) !== r).length < 6, name + ': the other rows are the file\'s own'); ops.forgetPreview();
      if (name !== 'IFC4X3') continue;
      const run = await recipes.preview(id, 'ifc_python', { code: `def step(model):\n    model.by_id(${rail}).Name = "Kodat"\n    return model` }).catch((/** @type {any} */ err) => ({ note: String(err) })); assert.ok(String(run.note).includes(said), 'a Python step says it too: ' + run.note);
      const older = await read(given, 'före'); await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(steps) }); assert.equal(schemaOf(textOf((await model.original(id)).bytes)), now, 'saved'); await datasets.saveNow(id); assert.equal((await datasets.get(id)).model.schema, now, 'and what the app says of the model');
      const next = await ops.previewChangeset(id, [{ tool: 'set_attributes', items: [{ id: rail, description: 'Igen' }] }]); assert.deepEqual(noted(next.report), [], 'said once'); ops.forgetPreview();
      const diff = await D.require('data/model-diff').diff(id, { datasetId: older }); assert.deepEqual([diff.onlyHere.length, diff.onlyThere.length, diff.changed.length], [0, 0, 1], 'compared with the file as it was: the railing alone');
      await recipes.undo(id); assert.equal(textOf((await model.original(id)).bytes), given, 'undone to the byte, its own name with it');
    }
    // Three scales in a map conversion, as SierraSoft and RailComplete write them, have no place in IFC4X3_ADD2.
    const old = as('IFC4X3').replace('\nENDSEC;\nEND-ISO', "\n#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#" + /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(text)[1] + ',#990001,1.,2.,3.,1.,0.,1.,$,$);\nENDSEC;\nEND-ISO');
    const kept = await ops.previewChangeset(await read(old, 'tidigare form'), steps); assert.equal(schemaOf(textOf(kept.bytes)), 'IFC4X3', 'its own name'); assert.ok(kept.report.wrote.rows > 0 && textOf(kept.bytes).includes(',1.,2.,3.,1.,0.,1.,$,$);')); assert.deepEqual(noted(kept.report), []); ops.forgetPreview();
    let no = ''; const rc = await read(as('IFC4X3_RC4'), 'utkast'); try { await ops.previewChangeset(rc, steps); } catch (err) { no = String((err && err.message) || err); } assert.equal(no, draft);
    return drawn.slice(0, 2).join(', ');
  }, 600000);
  test('step rows: cleanup', async () => { for (const id of created) await D.require('data/datasets').remove(id).catch(() => {}); if (D.require('data/python-bridge').bridge.engine) await bridgeOf().run('import dataspatium as _d\nif hasattr(_d._IfcRows, "plain"):\n    _d._IfcRows.write = _d._IfcRows.plain\n    del _d._IfcRows.plain').catch(() => {}); return 'ok'; });
})();
