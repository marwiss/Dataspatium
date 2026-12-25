// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app takes from the core 1.86.0 (catalogue 1.75.0): ports and systems changed in place, elements that meet, entries of a
 * library, who asked for and gave an approval, and the network that follows a move, shown among the changes with the elements it names
 * marked in the model. The last test runs the core (?python=1).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const A = '0Port67890123456789012'; const B = '0Port67890123456789013';
  const wait = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 5000) throw new Error('timeout: ' + what); await new Promise((r) => setTimeout(r, 30)); } };

  test('core 1.86: a port, a system, two elements that meet, a library and an approval are checked, and only what is given goes on the step', async (assert) => {
    await ready(['ai']); const w = D.require('ai/write-tools'); const cs = w.create('core186');
    const step = (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); assert.ok(!/ai\.change\.|undefined|\{\w+\}/.test(out.description), out.description); return cs.ops[cs.ops.length - 1]; };
    const refused = (/** @type {string} */ name, /** @type {any} */ args, /** @type {string} */ part) => { const out = w.call(cs, name, args); assert.ok(out.error && String(out.error).includes(part), `${name}: ${JSON.stringify(out)}`); };
    assert.deepEqual(step('edit_port', { port: A, name: null, flow_direction: 'source', predefined_type: 'duct', system_type: null, object_type: '', at: [1, 0, 0], connected: true }),
      { tool: 'edit_port', port: A, flow_direction: 'SOURCE', predefined_type: 'DUCT', object_type: '', at: [1, 0, 0], connected: true }, 'an empty object type is taken off');
    refused('edit_port', { port: A, connected: true }, 'nothing would change'); refused('edit_port', { port: A, flow_direction: 'OUT' }, 'SOURCEANDSINK'); refused('edit_port', { port: A, at: [1, 2] }, '[x, y, z]');
    assert.deepEqual(step('change_group_class', { ids: [A], ifc_class: 'IfcDistributionSystem', predefined_type: 'ventilation', object_type: null }), { tool: 'change_group_class', ids: [A], ifc_class: 'IfcDistributionSystem', predefined_type: 'VENTILATION' });
    refused('change_group_class', { ids: [A], ifc_class: 'IfcZone' }, 'ifc_class must be one of'); refused('change_group_class', { ids: [A], ifc_class: 'IfcDistributionSystem', predefined_type: 'USERDEFINED' }, 'object_type');
    assert.deepEqual(step('relate_interference', { element: A, other: B, interference_type: 'ProvisionForVoid', implied_order: false, name: null, description: null, remove: null }), { tool: 'relate_interference', element: A, other: B, interference_type: 'ProvisionForVoid', implied_order: false });
    refused('relate_interference', { element: A, other: A }, 'itself');
    assert.deepEqual(step('set_library', { ids: [A], library: 'Produkter', identification: '4711', name: null, location: '', remove: null }), { tool: 'set_library', ids: [A], library: 'Produkter', identification: '4711', location: '' });
    refused('set_library', { ids: [A], library: 'Produkter' }, 'say which entry'); refused('set_library', { ids: [A], library: 'Produkter', location: 'katalogen' }, 'address'); step('set_library', { ids: [A], library: 'Produkter', remove: true });
    const doc = step('set_document', { ids: [A], name: 'Planen', identification: null, location: '', description: null }); assert.deepEqual([doc.identification, doc.location, doc.description], [null, '', null], 'null keeps, an empty text takes it off');
    const ok = step('set_approval', { ids: [A], name: 'Skede 1', requested_by: 'Rör AB', given_by: '' }); assert.deepEqual([ok.requested_by, ok.given_by], ['Rör AB', '']);
    return 'ok';
  });

  test('core 1.86: the core\'s words about the network, and the elements they name', async (assert) => {
    await ready(['ai']); const words = D.require('ai/core-words'); const { t } = D.require('ui/i18n');
    for (const [text, key, params] of /** @type {any[]} */ ([
      ["IfcPipeSegment #9 'R3' is connected to what moves and Rör AB answers for it, so it does not go along; name it in ids too, or leave follow out", 'core.err.flow.party', { element: "IfcPipeSegment #9 'R3'", party: 'Rör AB' }],
      ["port #12 'In' of IfcValve #3 'V' is connected to no port; leave connected null", 'core.err.port.alone', { port: "#12 'In' of IfcValve #3 'V'" }],
      ['IFC2X3 has no IfcRelInterferesElements (IFC4 added it); upgrade the model to IFC4 or IFC 4.3 first', 'core.err.interfere.old', {}],
      ["none of the objects has a reference to that entry of the library 'Produkter'", 'core.err.library.none', { library: 'Produkter' }],
    ])) assert.equal(words.refusalOf(text), t(key, params), text);
    const fall = "the fall of IfcPipeSegment #9 'R3' changed from 10 to 8 per mille; check it"; assert.equal(words.noteOf(fall), t('core.note.flow.fall', { element: "IfcPipeSegment #9 'R3'", was: '1', now: D.require('ui/i18n').formatNumber(0.8) }));
    assert.deepEqual(words.networkOf("IfcPipeSegment #9 'R3' and IfcPipeFitting #7 'B1' went along, connected to what moved"), [9, 7]); assert.deepEqual(words.networkOf(fall), [9]);
    assert.deepEqual(words.networkOf("IfcPipeSegment #5 'R1' turns, and IfcPipeFitting #7 'B1', connected to it, would no longer lie in its line; leave follow out, or make the fitting anew", true), [7], 'the one in the way');
    assert.deepEqual(words.networkOf("IfcBoiler #9 'P' is connected to what moves and keeps its place, so the connection would come apart; name it in ids too, or leave follow out", true), [9]);
    assert.deepEqual(words.networkOf("wall #9 'V' follows no slab"), []);
    return 'ok';
  });

  test('core 1.86: the changes say what followed a move and mark it, and a refusal marks what is in the way', async (assert) => {
    await ready(['ai']); const ifcOps = D.require('data/ifc-ops'); const real = ifcOps.previewChangeset; const { t } = D.require('ui/i18n'); const marked = /** @type {any[]} */ ([]); let p = /** @type {any} */ (null); let id = ''; let answer = /** @type {() => any} */ (() => null);
    try {
      id = (await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'nat.ifc' })], 'nat.ifc'), { format: 'model' }, null, 'Nät')).id;
      p = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: id, mode: 'change', changesApart: true, mark: (/** @type {number[]} */ ids) => marked.push(ids) }); document.body.appendChild(p.changesEl);
      ifcOps.previewChangeset = async () => answer(); const buttons = () => /** @type {any[]} */ (Array.from(p.changesEl.querySelectorAll('[data-changes-network]'))); const press = (/** @type {any} */ b) => (b.querySelector('button') || b).click();
      p.add('transform_elements', { ids: [1], dx: 1, dy: 0, dz: 0, follow: true });
      answer = () => ({ bytes: new Uint8Array(4), report: { created: [], changed: [], deleted: [], steps: [], notes: ["IfcPipeSegment #9 'R3' and IfcPipeFitting #7 'B1' went along, connected to what moved", 'something else'] } });
      await p.preview(); const [one] = await wait(() => (buttons().length ? buttons() : null), 'the button of what followed'); assert.equal(buttons().length, 1, 'only the note about the network'); press(one); assert.deepEqual(marked, [[9, 7]]);
      answer = () => { throw new Error("Traceback (most recent call last):\nDataspatiumError: step 1 (transform_elements): IfcBoiler #11 'Panna' is connected to what moves and keeps its place, so the connection would come apart; name it in ids too, or leave follow out"); };
      p.add('transform_elements', { ids: [1], dx: 0, dy: 1, dz: 0, follow: true }); await p.preview().catch(() => {});
      const err = await wait(() => p.changesEl.querySelector('[data-changes-error]'), 'the refusal'); assert.ok(err.textContent.includes(t('core.err.flow.stays', { element: "IfcBoiler #11 'Panna'" }).replace(/\.$/, '')), err.textContent);
      const way = await wait(() => buttons().find((b) => b.getAttribute('data-changes-network') === '11'), 'what is in the way'); press(way); assert.deepEqual(marked[1], [11]);
      // In a view that can, the rest is see-through round it (G568); and the row beside a plan is called what it is (G569).
      const through = /** @type {any[]} */ ([]); const q = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: id, mode: 'change', changesApart: true, mark: () => through.push('mark'), markThrough: (/** @type {number[]} */ ids) => through.push(ids) });
      try { q.add('transform_elements', { ids: [1], dx: 0, dy: 1, dz: 0, follow: true }); await q.preview().catch(() => {}); press(await wait(() => q.changesEl.querySelector('[data-changes-network]'), 'the button')); assert.deepEqual(through, [[11]]); } finally { q.destroy(); }
      for (const key of ['plan.ai.approved', 'plan.ai.approved.one', 'plan.ai.undo.later']) assert.ok(/verktygsraden/.test(D.require('i18n/sv')[key]), key + ': ' + D.require('i18n/sv')[key]);
    } finally { ifcOps.previewChangeset = real; if (p) { p.destroy(); p.changesEl.remove(); } if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('core 1.86 with Python: the steps of a port, a system, elements that meet and a library go through the core', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'draw', 'bearbeta']); const w = D.require('ai/write-tools'); const cs = w.create('core186'); let id = '';
    try {
      id = (await D.require('io/import').run(new File([D.require('tests/fixtures/core182').house], 'portar.ifc'), { format: 'model' }, null, 'Portar')).id; const wall = Number((await D.require('data/model').rowsOf(id, "select id from data where typ = 'IfcWall' order by id"))[0].id);
      const go = (/** @type {string} */ tool, /** @type {any} */ args) => { const r = w.call(cs, tool, args); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); return r.ref; };
      const pipe = go('create_element', { storey: 'Plan 1', ifc_class: 'IfcPipeSegment', name: 'R', shape: { profile: 'circle', radius: 0.05, path: [[1, 1, 2], [4, 1, 2]] } }); const port = go('create_port', { element: pipe, name: 'A', at: [0, 0, 0] });
      const system = go('create_group', { ifc_class: 'IfcSystem', name: 'KV', ids: [pipe] });
      go('edit_port', { port, name: 'In', flow_direction: 'SINK', predefined_type: 'PIPE' }); go('change_group_class', { ids: [system], ifc_class: 'IfcDistributionSystem', predefined_type: 'DOMESTICCOLDWATER' });
      go('relate_interference', { element: wall, other: pipe, interference_type: 'ProvisionForVoid', implied_order: false }); go('set_library', { ids: [pipe], library: 'Produkter', identification: '4711' });
      const out = await D.require('data/ifc-ops').previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); const text = new TextDecoder().decode(out.bytes);
      for (const part of [/IFCDISTRIBUTIONPORT\([^;]*'In'[^;]*\.SINK\.,\.PIPE\./, /IFCDISTRIBUTIONSYSTEM\([^;]*'KV'[^;]*\.DOMESTICCOLDWATER\./, /IFCRELINTERFERESELEMENTS\([^;]*'ProvisionForVoid'/, /IFCLIBRARYREFERENCE\([^;]*'4711'/]) assert.ok(part.test(text), String(part));
    } finally { if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 300000);

  /** An older file: a new model without its Plan context. @param {string} schema */
  function without(schema) {
    const text = new TextDecoder().decode(D.require('data/ifc-start').write(schema, { project: 'P', site: 'S', building: 'B', storey: 'Plan 1', elevation: 0 }, { fileName: 'x.ifc' }).bytes);
    const plan = /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(\$,'Plan'/.exec(text); if (!plan) throw new Error('a new model has its Plan context');
    return text.split('\n').filter((l) => !/^#\d+=IFCGEOMETRICREPRESENTATION(SUB)?CONTEXT\((\$|'\w+'),'Plan'/.test(l)).join('\n').replace(`,#${plan[1]}),`, '),');
  }
  const count = (/** @type {string} */ text, /** @type {RegExp} */ re) => (text.match(re) || []).length;

  test('core 1.86.1: a new model has one Plan context with its Axis and Annotation from the start (P-1725)', async (assert) => {
    await ready(['ai', 'model-new']);
    for (const schema of ['IFC2X3', 'IFC4', 'IFC4X3_ADD2']) {
      const text = new TextDecoder().decode(D.require('data/ifc-start').write(schema, { project: 'P', site: 'S', site_only: true }, { fileName: 'x.ifc' }).bytes);
      assert.deepEqual([count(text, /IFCGEOMETRICREPRESENTATIONCONTEXT\(/g), count(text, /SUBCONTEXT\('(Axis|Annotation)','Plan'/g), /=IFCPROJECT\([^;]*\(#\d+,#\d+\),#\d+\);/.test(text)], [2, 2, true], schema);
      assert.ok(!without(schema).includes("'Plan',"), 'the older form of the tests below');
    }
    return 'ok';
  });

  test('core 1.86.1 with Python: two people each draw a wall in the same version of a model without a Plan context, and it merges with one context, one map conversion and both axes (P-1725)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'draw', 'bearbeta', 'share']); const made = /** @type {string[]} */ ([]); const merger = D.require('data/ifc-merge'); const decode = (/** @type {Uint8Array} */ b) => new TextDecoder().decode(b);
    const load = async (/** @type {any} */ bytes) => { const { id } = await D.require('io/import').run(new File([bytes], 'grund.ifc'), { format: 'model' }, null, 'Grund'); made.push(id); return id; };
    const stepped = async (/** @type {string} */ id, /** @type {string} */ tool, /** @type {any} */ args) => {
      const w = D.require('ai/write-tools'); const cs = w.create(id); const r = w.call(cs, tool, args); assert.ok(r.ok, JSON.stringify(r));
      const out = await D.require('data/ifc-ops').previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); return out.bytes;
    };
    const wall = (/** @type {number} */ y) => ({ storey: 'Plan 1', start: [0, y], end: [5, y], thickness: 0.2, height: 3, name: 'V' + y });
    const line = (/** @type {number} */ y) => ({ outline: [[0, y], [20, y], [20, y + 20], [0, y + 20]] });
    try {
      for (const [schema, map] of /** @type {Array<[string, boolean]>} */ ([['IFC2X3', false], ['IFC4', false], ['IFC4X3_ADD2', false], ['IFC4', true], ['IFC4X3_ADD2', true]])) {
        const name = schema + (map ? ' on the map' : ''); let base = new TextEncoder().encode(without(schema)); let id = await load(base);
        if (map) { base = await stepped(id, 'set_site', { latitude: 59.33, longitude: 18.06, elevation: 10, crs: 'EPSG:3006', eastings: 674032, northings: 6580822 }); id = await load(base); }
        const got = await merger.merge(base, await stepped(id, 'create_wall', wall(0)), await stepped(id, 'create_wall', wall(4)));
        assert.ok(got.ok, name + ': ' + JSON.stringify((got.conflicts || []).map((/** @type {any} */ c) => [c.entity, c.attributeName]))); const text = decode(got.bytes);
        assert.deepEqual([count(text, /IFCGEOMETRICREPRESENTATIONCONTEXT\(/g), count(text, /IFCMAPCONVERSION\(/g), count(text, /=IFCWALL(STANDARDCASE)?\(/g), count(text, /IFCSHAPEREPRESENTATION\(#\d+,'Axis'/g)], [1, map ? 1 : 0, 2, 2], name);
      }
      // In a new model what does need the Plan context, a line of the plot, merges too: the context is there already.
      const base = D.require('data/ifc-start').write('IFC4', { project: 'P', site: 'S', building: 'B', storey: 'Plan 1', elevation: 0 }, { fileName: 'x.ifc' }).bytes; const id = await load(base);
      const got = await merger.merge(base, await stepped(id, 'create_property_line', line(0)), await stepped(id, 'create_property_line', line(50)));
      assert.ok(got.ok, JSON.stringify(got.conflicts)); assert.deepEqual([count(decode(got.bytes), /IFCGEOMETRICREPRESENTATIONCONTEXT\(/g), count(decode(got.bytes), /=IFCANNOTATION\(/g)], [2, 2]);
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 600000);
})();
