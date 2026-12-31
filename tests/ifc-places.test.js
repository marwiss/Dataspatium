// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The places of the attributes the app reads from STEP records, held against the schema and not against a file somebody made:
 * tests/fixtures/schema-file writes a file with every class of a release from IFClite's tables, and tells of a value that is asked for
 * what its attribute does not hold. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const RELEASES = ['IFC2X3', 'IFC4', 'IFC4X3'];
  const VALIDATE = 'ifc-lite-validate/validate.js';
  /** What IFC2X3 calls the enumeration that became PredefinedType. */
  const FORMER = ['ShapeType', 'OperationType', 'BarRole', 'InteriorOrExteriorSpace', 'WorkControlType', 'DistributionPointFunction', 'InventoryType', 'ProcedureType'];
  /** Readers that ask any value what it is, whatever the class: what an object is made of, its references, its literals, and whether a class has a kind (whose place the first test holds). */
  const ANY = /\b(hashValue|graphRelSides|graphRefs|graphLiteral|predefinedOf|kindIn)\b/;

  /** Runs in the worker, after the reader and the fixture's functions. */
  function schemaGlue() {
    var own = self.onmessage; var /** @type {any[]} */ told = []; var any = self;
    self.onmessage = function (ev) {
      var m = ev.data;
      if (m.schemaOf) {
        any.IfcLiteValidate.loadSchema(m.schemaOf).then(function (schema) {
          var made = any.schemaFixture.file(schema);
          any.schemaFixture.watch(self, made, function (cls, attribute, asked, stack) { if (told.length < 4000) told.push([cls, attribute, asked, stack]); });
          var classes = schema.meta.entities.filter(function (e) { return !e.abstract; }).map(function (e) { return [e.name, schema.entity(e.name).attributes.map(function (a) { return a.name; })]; });
          any.postMessage({ made: made, classes: classes });
        }, function (err) { any.postMessage({ failed: String(err) }); });
      } else if (m.told) { any.postMessage({ heard: told }); told = []; } else if (own) { any.dataspatiumHeard = {}; own.call(self, ev); }
    };
  }

  /** The app's reader with IFClite's tables and the watch, and the file of a release. @param {string} release */
  async function reader(release) {
    await D.ensure(['model', 'step']); const fx = D.require('tests/fixtures/schema-file');
    const step = String(D.require('data/ifc-step-worker').source()).replace(/\r\n/g, '\n'); const end = 'try { return listIn(); } finally { bytesIn = NONE; }';
    if (step.split(end).length !== 2) throw new Error('argsOf in data/ifc-step has another end: the watch must follow it');
    const source = [await D.assets.loadText(VALIDATE), step.replace(end, end.replace('listIn()', 'self.dataspatiumTraced(f, k, listIn())'))]
      .concat(['data/ifc-shape', 'data/ifc-details', 'data/health-mends', 'data/ifc-structures', 'data/derived-graph', 'data/import-scan', 'data/names-worker'].map((n) => D.require(n).workerSource()))
      .concat(`self.schemaFixture = { file: ${fx.file.toString()}, watch: ${fx.watch.toString()} };`, D.workers.functionSource(schemaGlue)).join('\n');
    const worker = D.workers.create({ namespace: 'ifc-places', source, name: 'ifc-places' });
    const say = (msg, done) => new Promise((resolve, reject) => {
      worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'worker')));
      worker.onmessage = (ev) => { const m = ev.data || {}; if (m.failed || m.ok === false) reject(new Error((msg.type || msg.schemaOf) + ': ' + (m.failed || m.error))); else if (done(m)) resolve(m); };
      worker.postMessage(msg);
    });
    const { made, classes } = await say({ schemaOf: release }, (m) => m.made); const bytes = new TextEncoder().encode(made.text);
    return {
      made, classes, stop: () => worker.terminate(), heard: async () => (await say({ told: true }, (m) => m.heard)).heard,
      ask: async (type, more = {}) => { const m = await say(Object.assign({ id: 1, type, bytes: bytes.slice().buffer, max: 1000 }, more), (x) => x.ok || x.tables); return m.result; },
    };
  }
  /** One release's file and the attributes of its classes, by class in capitals. */
  const attributesOf = (classes) => new Map(classes.map(([name, list]) => [name.toUpperCase(), list]));
  /** What each record says as its PredefinedType, by its id. */
  function kindsIn(made, attributes) {
    const { argsOf } = D.require('analysis/schedule'); const out = new Map();
    for (const m of made.text.matchAll(/^#(\d+)=\s*(\w+)\((.*)\);\s*$/gm)) { const at = (attributes.get(m[2]) || []).indexOf('PredefinedType'); const v = at < 0 ? null : argsOf(m[3])[at]; out.set(Number(m[1]), v && v.e ? v.e : null); }
    return out;
  }
  /** What was misread, a line for each place in the code: not by the readers that ask any value. @param {any[]} heard @param {RegExp} any */
  function misread(heard, any) {
    const lines = new Map();
    for (const [cls, attribute, asked, stack] of heard) {
      if (any.test(stack)) continue;
      const at = stack.split('\n').slice(1).filter((x) => !/\btold\b|\bget\b|schema-file/.test(x)).slice(0, 3).map((x) => x.trim().replace(/\(?(blob|file|https?):[^ )]*?\/(src\/)?([\w./-]*:\d+:\d+)\)?/g, '$3')).join(' < ');
      const got = lines.get(at) || new Set(); got.add(`${cls}.${attribute}`); lines.set(at, got.add(asked === 'r' ? 'as a reference' : 'as an enumeration'));
    }
    return Array.from(lines, ([at, got]) => `${Array.from(got).slice(0, 6).join(', ')} (${got.size - 1}) at ${at}`.slice(0, 400));
  }

  test('ifc places: PredefinedType is where the schema has it, for every class of IFC2X3, IFC4 and IFC 4.3', async (assert) => {
    await D.ensure(['places', 'model']); const places = D.require('data/ifc-places'); let n = 0;
    for (const release of RELEASES) {
      const r = await reader(release); r.stop(); const wrong = [];
      for (const [name, list] of r.classes) {
        if (list[0] !== 'GlobalId' || /^IfcRel(?!eren)|Propert|Quantit|Template/.test(name)) continue;
        const is = list.indexOf('PredefinedType'); const said = places.predefined(name.toUpperCase(), release === 'IFC2X3'); n++;
        // A class without one may be given a place past its attributes, or IFC2X3's former name of it.
        if (is >= 0 ? said !== is : said >= 0 && /Type$|Role$|Space$|Function$/.test(list[said] || '') && !FORMER.includes(list[said])) wrong.push(`${release} ${name}: ${said}, not ${is}`);
      }
      assert.deepEqual(wrong, []);
    }
    assert.ok(n > 800, 'classes tried: ' + n);
    return n + ' classes';
  });

  for (const release of RELEASES) {
    test(`ifc places: the reader takes no attribute for another in a file with every class of ${release}`, async (assert) => {
      let elements = 0; let nodes = 0;
      const r = await reader(release); const attributes = attributesOf(r.classes); const ids = r.made.ids; const all = Object.values(ids); const kinds = kindsIn(r.made, attributes);
      const guidOf = (id) => (new RegExp(`^#${id}=\\s*\\w+\\('([^']+)'`, 'm').exec(r.made.text) || [])[1];
      try {
        for (const type of ['summary', 'plan', 'drawing', 'terrain', 'types', 'materialSets', 'templates', 'approvals', 'health', 'imported', 'setup', 'placements', 'classes', 'personal', 'injection', 'tables']) await r.ask(type);
        if (ids.IfcWorkPlan) await r.ask('controlplan', { guid: guidOf(ids.IfcWorkPlan) });
        await r.ask('anchors', { guids: [guidOf(ids.IfcWall)] }); await r.ask('typeNames', { ids: all }); await r.ask('part', { ids: [ids.IfcWall] }); await r.ask('health-mends', { outside: [ids.IfcWall], untyped: [ids.IfcWall] });
        const key = { key: 'k', bytes: undefined }; await r.ask('gover', { key: 'k' }); await r.ask('gclasses', key); await r.ask('gstruct', { ...key, ids: all }); await r.ask('grooms', key); await r.ask('gflow', key);
        for (let i = 0; i < all.length; i += 60) await r.ask('gnear', { ...key, ids: all.slice(i, i + 60), depth: 1 });
        for (const what of ['boundaries', 'layers', 'alignments']) await r.ask('gdetails', { ...key, what });
        await r.ask('graph', { release }); for (const x of ['IfcWall', 'IfcColumn', 'IfcDoor']) await r.ask('gshape', { ...key, element: ids[x] });
        const climate = await r.ask('climate'); const structures = await r.ask('structures');
        assert.deepEqual(misread(await r.heard(), ANY), [], release);
        const old = (id) => release === 'IFC2X3' && !(attributes.get(new RegExp(`^#${id}=\\s*(\\w+)`, 'm').exec(r.made.text)[1]) || []).includes('PredefinedType');
        // IFC2X3's former names of it are taken too, so a class without PredefinedType is not compared there.
        assert.deepEqual(climate.elements.filter((e) => !old(e[0]) && (e[1] || null) !== kinds.get(e[0])).map((e) => `${release} #${e[0]} ${e[1]}, not ${kinds.get(e[0])}`), [], 'the kinds of the climate calculation'); elements += climate.elements.length;
        const own = Object.entries(structures.nodes).filter(([id]) => kinds.has(Number(id)) && !old(Number(id)));
        assert.deepEqual(own.filter(([id, x]) => (x.p || null) !== (kinds.get(Number(id)) === 'NOTDEFINED' ? null : kinds.get(Number(id)))).map(([id, x]) => `${release} ${x.c} ${x.p}, not ${kinds.get(Number(id))}`), [], 'the kinds of the relations view'); nodes += own.length;
      } finally { r.stop(); }
      assert.ok(elements > 50 && nodes > 50, `elements ${elements}, nodes ${nodes}`);
      return `${elements} elements, ${nodes} nodes`;
    }, 60000);
  }

  test('ifc places: the page\'s own readers take no attribute for another either', async (assert) => {
    await D.ensure(['kontrollera', 'analysera', 'exportera', 'docgen', 'ifcx']); const schedule = D.require('analysis/schedule'); const argsOf = schedule.argsOf; const fx = D.require('tests/fixtures/schema-file'); const failed = []; const wrong = []; let read = 0;
    // These too ask any value what it is: the words of a document's attributes, and whether an attribute that does not go along says something.
    const any = /\b(says|text|textOf)\b|\bref\b.*ifcx-from-model/;
    for (const release of RELEASES) {
      const r = await reader(release); r.stop();
      const ds = await D.require('io/import').run(new File([r.made.text], 'schema.ifc'), { format: 'model' }, null, 'Schema ' + release); const { engine } = await datasets.ensureOpen(ds.id);
      const classOf = new Map((await engine.exec('select upper(typ), attribut from _entities'))[0].values.map((x) => [String(x[1] || ''), String(x[0])]));
      const /** @type {any[]} */ heard = []; const scope = /** @type {any} */ ({ String, Number });
      const readers = {
        areas: () => D.require('analysis/areas').areasOf(ds.id), energy: () => D.require('analysis/energy').envelopeOf(ds.id), logbook: () => D.require('analysis/logbook').documentsOf(ds.id),
        design: () => D.require('analysis/design-checks').facts(ds.id), rooms: () => D.require('analysis/room-checks').roomsOf(ds.id), codes: () => D.require('data/class-edition').systems(ds.id),
        ifcx: () => D.require('data/ifcx-from-model').losses(ds.id), documents: () => D.require('data/model-drawings').documentsOf(ds.id), revisions: () => D.require('data/model-drawings').revisionsOf(ds.id),
        phases: () => D.require('data/model-drawings').phasesOf(ds.id), work: () => D.require('data/model-drawings').workSchedulesOf(ds.id), titles: () => D.require('data/title-block').propertyOf(ds.id),
        // Its walls have no shell, which is said once they are read.
        building: () => D.require('io/exporters/building').read(ds.id).catch((err) => { if (err.name === 'TypeError') throw err; }), description: () => D.require('docgen/model-description').context(ds.id),
        furniture: () => D.require('analysis/furniture-checks').run(ds.id), voids: () => D.require('analysis/void-provisions').read(ds.id),
      };
      try {
        fx.watch(scope, r.made, (cls, attribute, asked, stack) => { heard.push([cls, attribute, asked, stack]); });
        schedule.argsOf = (text) => { const args = argsOf(text); const cls = classOf.get(String(text || '')); if (!cls) return args; read++; return scope.dataspatiumTraced({ typeNames: [cls], types: [0] }, 0, args); };
        for (const [name, run] of Object.entries(readers)) { scope.dataspatiumHeard = {}; await run().catch((err) => { failed.push(`${release} ${name}: ${String((err && err.message) || err)}`); }); }
      } finally { schedule.argsOf = argsOf; for (const proto of [String.prototype, Number.prototype]) for (const k of ['e', 'r']) delete /** @type {any} */ (proto)[k]; await datasets.remove(ds.id); }
      wrong.push(...misread(heard, any).map((x) => release + ' ' + x));
    }
    assert.deepEqual([wrong, failed], [[], []]); assert.ok(read > 300, 'records read: ' + read);
    return read + ' records';
  }, 120000);

  test('ifc places: an assembly, a piece of furniture and a schedule\'s attribute take their kind, not where they are put together', async (assert) => {
    await D.ensure(['places']); const { predefinedOf } = D.require('data/ifc-places'); const { argsOf } = D.require('analysis/schedule'); const kind = (cls, text, old) => predefinedOf(cls, argsOf(text), old);
    assert.deepEqual([kind('IFCELEMENTASSEMBLY', "'g',$,'T',$,$,$,$,$,.SITE.,.TRUSS."), kind('IFCFURNITURETYPE', "'g',$,'S',$,$,$,$,$,$,.FACTORY.,.CHAIR."), kind('IFCFURNITURETYPE', "'g',$,'S',$,$,$,$,$,$,.FACTORY.", true),
      kind('IFCDOORSTYLE', "'g',$,'D',$,$,$,$,$,.SINGLE_SWING_LEFT.,.WOOD.,.F.,.F."), kind('IFCBUILDINGELEMENTPROXY', "'g',$,'P',$,$,$,$,$,.ELEMENT.", true), kind('IFCVIRTUALELEMENT', "'g',$,'V',$,$,$,$,'T1',.PROVISIONFORVOID.")],
    ['TRUSS', 'CHAIR', null, null, null, 'PROVISIONFORVOID']);
    return 'ok';
  });
})();
