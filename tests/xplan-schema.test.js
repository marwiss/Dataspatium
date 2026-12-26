// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/* A German plan's file against schema files of the person's own (P-2825): which files are taken, the card's words, the command, and with Python the trial itself. The plan and the schemas are invented; the standard's own are in no test. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p); const datasets = D.require('data/datasets'); const { make } = D.require('tests/fixtures/xplan-plan'); const enc = new TextEncoder();
  const load = async () => { await D.ensure(['plan', 'import', 'xplan', 'engines', 'kontrollera', 'flows']); return { schema: D.require('data/xplan-schema'), bridge: D.require('data/python-bridge').bridge }; };
  const until = async (/** @type {() => any} */ fn, /** @type {string} */ label, ms = 20000) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => { setTimeout(r, 30); }); } };
  const failed = async (/** @type {() => any} */ fn) => { try { await fn(); } catch (err) { return String(/** @type {any} */ (err).message); } return ''; };
  const XS = 'xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:gml="http://www.opengis.net/gml/3.2" elementFormDefault="qualified"';
  /** Schemas for the test's plan: what stands in one, and texts with their three properties. */
  const files = () => ({
    'standard/xplan/plan.xsd': `<xs:schema ${XS} targetNamespace="http://www.xplanung.de/xplangml/6/0"><xs:include schemaLocation="text.xsd"/><xs:import namespace="http://www.opengis.net/gml/3.2" schemaLocation="http://schemas.example.invalid/gml/3.2.1/gml.xsd"/><xs:element name="XPlanAuszug"><xs:complexType><xs:sequence><xs:element ref="gml:boundedBy"/><xs:element ref="gml:featureMember" maxOccurs="unbounded"/></xs:sequence><xs:attribute ref="gml:id"/></xs:complexType></xs:element></xs:schema>`,
    'standard/xplan/text.xsd': `<xs:schema ${XS} xmlns:x="http://www.xplanung.de/xplangml/6/0" targetNamespace="http://www.xplanung.de/xplangml/6/0"><xs:import namespace="http://www.opengis.net/gml/3.2" schemaLocation="../anderswo/gml.xsd"/><xs:simpleType name="Zahl"><xs:restriction base="xs:string"><xs:enumeration value="1000"/><xs:enumeration value="3000"/></xs:restriction></xs:simpleType><xs:element name="XP_TextAbschnitt"><xs:complexType><xs:sequence><xs:element name="schluessel" type="xs:string"/><xs:element name="text" type="xs:string"/><xs:element name="rechtscharakter" type="x:Zahl"/></xs:sequence><xs:attribute ref="gml:id" use="required"/></xs:complexType></xs:element></xs:schema>`,
    'standard/gml/3.2.1/gml.xsd': `<xs:schema ${XS} targetNamespace="http://www.opengis.net/gml/3.2"><xs:attribute name="id" type="xs:ID"/><xs:element name="boundedBy"><xs:complexType><xs:sequence><xs:any processContents="skip"/></xs:sequence></xs:complexType></xs:element><xs:element name="featureMember"><xs:complexType><xs:sequence><xs:any processContents="lax"/></xs:sequence></xs:complexType></xs:element></xs:schema>`,
  });
  const zipOf = async (/** @type {Record<string, string>} */ all, name = 'schemas.zip') => new File([await D.require('platform/storage/zip').createZip(Object.fromEntries(Object.entries(all).map(([k, v]) => [k, enc.encode(v)])))], name);
  const planOf = async (/** @type {string} */ text) => { const meta = await D.require('io/importers/detaljplan').importFile(new File([text], 'plan.gml'), {}, 'Schemaplan'); return datasets.get(meta.id); };

  test('xplan-schema: schema files are taken from files and a ZIP with their places, nothing else is, and a place outside the folder never (P-2825)', async (assert) => {
    const { schema } = await load(); const got = await schema.filesOf([await zipOf(Object.assign({ '../ute.xsd': '<a/>', 'lies.txt': 'x', '__MACOSX/._plan.xsd': 'x' }, files())), new File(['<a/>'], 'extra.xsd'), new File(['x'], 'bild.png')]);
    assert.deepEqual(got.map((/** @type {any} */ x) => x.path).sort(), ['extra.xsd', 'standard/gml/3.2.1/gml.xsd', 'standard/xplan/plan.xsd', 'standard/xplan/text.xsd']); assert.equal(await failed(() => schema.filesOf([new File(['x'], 'bild.png')])), t('xplan.schema.err.none'));
    const was = schema.LIMITS.files; try { schema.LIMITS.files = 2; for (const f of [await zipOf(files())]) assert.equal(await failed(() => schema.filesOf([f])), t('xplan.schema.err.large', { n: 2, max: 60 })); } finally { schema.LIMITS.files = was; }
    const r = (/** @type {any} */ o) => Object.assign({ status: 'partly', namespace: 'n', main: ['a'], used: 3, missing: [], bad: [], open: [], findings: [], more: false }, o); const texts = [r({ missing: [{ address: 'x', namespace: 'y' }] }), r({ bad: ['q.xsd'] }), r({ open: ['z'] }), r({ status: 'follows' }), r({ status: 'untried' }), r({ status: 'fail', findings: [1, 2] })].map((x) => [schema.said(x)].concat(schema.gaps(x)).join(' '));
    for (const x of texts) assert.ok(!/xplan\.schema|\{\w+\}/.test(x), x); assert.deepEqual(texts.map((x) => /giltig|\bvalid\b/i.test(x)), texts.map(() => false), 'no answer calls a plan valid'); assert.ok(texts.slice(0, 3).every((x) => x.startsWith(t('xplan.schema.partly')) && x.length > t('xplan.schema.partly').length + 10));
    return texts.length + ' answers';
  }, 30000);

  test('xplan-schema: the card says what was found, what is missing and what is not tried, and shows the object (P-2825)', async (assert) => {
    const { schema, bridge } = await load(); const ds = await planOf(make('6.0')); const own = bridge.runXsd; const shown = /** @type {string[]} */ ([]); const asked = /** @type {any[]} */ ([]); let answer = /** @type {any} */ (null); bridge.runXsd = async (/** @type {any} */ bytes, /** @type {any[]} */ list, /** @type {number} */ limit) => { asked.push([new TextDecoder().decode(bytes) === make('6.0'), list.length, limit]); return answer; };
    const card = D.require('ui/kinds/xplan-schema-card').create(ds, (/** @type {string} */ id) => shown.push(id), (/** @type {string} */ id) => id === 'wa'); document.body.append(card.el); const q = (/** @type {string} */ s) => /** @type {any} */ (card.el.querySelector(s));
    try {
      answer = { whole: false, namespace: 'n', main: ['plan.xsd'], used: 2, missing: [{ address: 'http://schemas.example.invalid/gml.xsd', namespace: 'g' }], bad: [], open: ['x'], findings: [], more: false }; await card.go([await zipOf(files())]); assert.deepEqual(asked, [[true, 3, 500]], 'the file as it is now, and every schema');
      assert.equal(q('[data-xplan-schema-status]').getAttribute('data-xplan-schema-status'), 'partly'); assert.ok(card.el.textContent.includes(t('xplan.schema.missing', { n: 1 })) && card.el.textContent.includes('schemas.example.invalid') && card.el.textContent.includes(t('xplan.schema.not'))); assert.ok(!card.el.textContent.includes(t('xplan.schema.status.follows')));
      answer = Object.assign({}, answer, { whole: true, missing: [], open: [], findings: [{ id: 'wa', cls: 'BP_BaugebietsTeilFlaeche', path: 'x', reason: 'fel' }, { id: 'weg', cls: 'BP_X', path: 'y', reason: '<b>annat</b>' }] }); q('[data-xplan-schema-again]').click(); await until(() => q('[data-xplan-schema-status="fail"]'), 'the second answer');
      const buttons = q('[data-xplan-schema-findings]').querySelectorAll('dm-button'); assert.equal(buttons.length, 1, 'only an object the plan has can be shown'); buttons[0].click(); assert.deepEqual(shown, ['wa']); assert.ok(!q('b') && card.el.textContent.includes('<b>annat</b>'), 'as text'); for (const b of card.el.querySelectorAll('dm-button')) assert.ok(b.getAttribute('data-tip') || b.title || b.querySelector('[data-tip]'), b.textContent);
      answer = Object.assign({}, answer, { findings: [] }); await card.go(null); assert.ok(q('[data-xplan-schema-status="follows"]')); answer = Object.assign({}, answer, { main: [] }); await card.go(null); assert.ok(q('[data-xplan-schema-status="untried"]')); await card.go([new File(['x'], 'a.txt')]); assert.equal(q('[role="alert"]').textContent, t('xplan.schema.err.none'));
    } finally { bridge.runXsd = own; card.el.remove(); schema.forget(); await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('xplan-schema with Python: a plan that follows, one that differs, files that are missing or of another version, and the command (P-2825)', async (assert) => {
    if (!(/[?&]python=1/.test(location.search) || !!(await D.require('engines/python/catalog').cachedRuntime()))) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { schema, bridge } = await load(); await bridge.start(); await until(() => bridge.state !== 'busy', 'Python', 60000); const nets = D.net.log ? D.net.log().length : 0; const list = async (/** @type {Record<string, string>} */ all) => schema.filesOf([await zipOf(all)]); const ds = await planOf(make('6.0')); const all = files(); /** @type {any} */ let bad = null;
    try {
      const whole = await schema.run(ds.id, await list(all)); assert.deepEqual([whole.status, whole.main, whole.used, whole.missing, whole.open, whole.findings], ['follows', ['standard/xplan/plan.xsd'], 3, [], [], []], JSON.stringify(whole));
      const { 'standard/gml/3.2.1/gml.xsd': _gml, ...less } = all; const part = await schema.run(ds.id, await list(less)); assert.ok(part.status !== 'follows' && part.missing.some((/** @type {any} */ x) => x.address.includes('schemas.example.invalid')), JSON.stringify(part)); assert.ok(schema.gaps(part).length);
      const bomb = await schema.run(ds.id, await list(Object.assign({}, all, { 'standard/x.xsd': `<!DOCTYPE a [<!ENTITY b "c">]><xs:schema ${XS}/>` }))); assert.deepEqual([bomb.status, bomb.bad], ['partly', ['standard/x.xsd']], 'one with an entity is not read');
      const other = await schema.run(ds.id, await list({ 'gml.xsd': all['standard/gml/3.2.1/gml.xsd'] })); assert.equal(other.status, 'untried'); const no = await D.require('data/commands').run('check_plan_schema', { dataset: ds.id, schemas_base64: '!', limit: null }); assert.ok(no.ok === false && no.error, JSON.stringify(no));
      bad = await planOf(make('6.0').replace(/(<xplan:schluessel>1\.1<\/xplan:schluessel>)(.*?)<xplan:rechtscharakter>1000/s, '$1$2<xplan:rechtscharakter>77')); const wrong = await schema.run(bad.id, await list(all)); assert.deepEqual([wrong.status, wrong.findings.map((/** @type {any} */ f) => [f.id, f.cls, f.path])], ['fail', [['t1', 'XP_TextAbschnitt', 'XP_TextAbschnitt/rechtscharakter']]], JSON.stringify(wrong.findings));
      const zip = await zipOf(all); const text = btoa(String.fromCharCode(...new Uint8Array(await zip.arrayBuffer()))); const ran = await D.require('data/commands').run('check_plan_schema', { dataset: bad.id, schemas_base64: text, limit: null }); assert.ok(ran.ok, String(ran.error)); const out = ran.result; assert.deepEqual([out.status, out.findings.length, out.findings[0].id, out.missing, out.truncated], ['fail', 1, 't1', [], false], JSON.stringify(out)); assert.equal(out.summary, t('xplan.schema.fail', { n: 1 }));
      if (D.net.log) assert.equal(D.net.log().length, nets, 'nothing was fetched for the schemas');
    } finally { await datasets.remove(ds.id).catch(() => {}); if (bad) await datasets.remove(bad.id).catch(() => {}); }
    return 'ok';
  }, 300000);
})();
