// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A German plan out of a map service's answer, with an arc and an edge that one area borrows from the other, made a plan file, changed and
 * tried against schema files (P-2909). The plan, the answer and the schemas are invented: the schemas say only how the shapes of the
 * test are built and that each has its gml:id, and the standard's own are in no test. The trial itself needs Python (?python=1).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets'); const { bent, served, G } = D.require('tests/fixtures/xplan-plan'); const enc = new TextEncoder();
  const XS = 'xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:gml="http://www.opengis.net/gml/3.2" elementFormDefault="qualified"'; const X = 'http://www.xplanung.de/xplangml/6/0'; const ID = '<xs:attribute ref="gml:id" use="required"/>';
  const el = (/** @type {string} */ name, /** @type {string} */ inner, more = '') => `<xs:element name="${name}"><xs:complexType>${inner}${more}</xs:complexType></xs:element>`; const seq = (/** @type {string[]} */ ...list) => `<xs:sequence>${list.join('')}</xs:sequence>`; const any = '<xs:any processContents="lax" minOccurs="0" maxOccurs="unbounded"/>';
  const ref = (/** @type {string} */ name, more = '') => `<xs:element ref="gml:${name}"${more}/>`; const one = (/** @type {string[]} */ ...names) => `<xs:choice>${names.map((n) => ref(n)).join('')}</xs:choice>`; const MANY = ' maxOccurs="unbounded"'; const PLACE = '<xs:attribute name="srsName" type="xs:string"/><xs:attribute name="srsDimension" type="xs:string"/>';
  const schemas = () => [
    ['gml.xsd', `<xs:schema ${XS} targetNamespace="http://www.opengis.net/gml/3.2"><xs:attribute name="id" type="xs:ID"/><xs:simpleType name="numbers"><xs:list itemType="xs:double"/></xs:simpleType><xs:element name="posList" type="gml:numbers"/>${el('boundedBy', seq('<xs:any processContents="skip"/>'))}${el('featureMember', seq('<xs:any processContents="lax"/>'))}`
      + el('LineString', seq(ref('posList')), ID + PLACE) + el('Arc', seq(ref('posList'))) + el('LineStringSegment', seq(ref('posList'))) + el('segments', `<xs:choice${MANY}>${ref('Arc')}${ref('LineStringSegment')}</xs:choice>`) + el('Curve', seq(ref('segments')), ID + PLACE)
      + el('baseCurve', '<xs:anyAttribute processContents="skip"/>') + el('OrientableCurve', seq(ref('baseCurve')), '<xs:attribute name="orientation" type="xs:string"/>' + ID) + el('curveMember', one('LineString', 'Curve', 'OrientableCurve')) + el('Ring', seq(ref('curveMember', MANY))) + el('LinearRing', seq(ref('posList')))
      + el('exterior', one('LinearRing', 'Ring')) + el('interior', one('LinearRing', 'Ring')) + el('Polygon', seq(ref('exterior'), ref('interior', ' minOccurs="0"' + MANY)), ID + PLACE) + '</xs:schema>'],
    ['plan.xsd', `<xs:schema ${XS} targetNamespace="${X}"><xs:import namespace="http://www.opengis.net/gml/3.2" schemaLocation="gml.xsd"/>${el('XPlanAuszug', seq(ref('boundedBy', ' minOccurs="0"'), ref('featureMember', MANY)), '<xs:attribute ref="gml:id"/>')}`
      + el('position', one('Polygon')) + el('raeumlicherGeltungsbereich', one('Polygon')) + ['BP_Plan', 'BP_Bereich', 'BP_BaugebietsTeilFlaeche', 'BP_UeberbaubareGrundstuecksFlaeche', 'BP_GruenFlaeche', 'XP_TextAbschnitt'].map((c) => el(c, seq(any), ID)).join('') + '</xs:schema>'],
  ].map(([path, text]) => ({ path, bytes: enc.encode(text) }));
  const load = async () => { await D.ensure(['plan', 'import', 'export', 'xplan', 'engines', 'kontrollera', 'flows']); return { ops: D.require('data/xplan-ops'), checks: D.require('data/xplan-check'), bridge: D.require('data/python-bridge').bridge }; };
  const read = async (/** @type {string} */ text) => datasets.get((await D.require('io/import').run(new File([text], 'svar.gml'), {}, null, null)).id);

  test('xplan-service: a service\'s answer with arcs and borrowed edges becomes a plan file that follows the schemas chosen, also after the areas are straightened and divided (P-2909)', async (assert) => {
    const country = D.require('data/country'); const was = country.choice(); await country.set('DE'); const real = /[?&]python=1/.test(location.search) || !!(await D.require('engines/python/catalog').cachedRuntime()); const k = Object.assign(await load(), { schema: real ? D.require('data/xplan-schema') : null }); const made = /** @type {string[]} */ ([]);
    const text = async (/** @type {string} */ id) => (await k.ops.fileOf(id)).text; const follows = async (/** @type {string} */ id, /** @type {string} */ what) => {
      const c = await k.checks.check(await text(id)); assert.deepEqual([c.findings, c.cover], [[], 'tried'], what + ': the app\'s own checks'); if (!real) return; const r = await k.schema.run(id, schemas()); assert.deepEqual([r.status, r.used, r.missing, r.open, r.bad, r.findings], ['follows', 2, [], [], [], []], what + ': ' + JSON.stringify(r)); };
    try {
      if (real) await k.bridge.start();
      for (const lend of [false, true]) {
        const ds = await read(served(bent('6.0', lend))); made.push(ds.id); if (real) assert.equal((await k.schema.run(ds.id, schemas())).status, 'untried', 'the answer itself is no plan file');
        const r = await D.require('data/commands').run('change_plan', { dataset: ds.id, steps: JSON.stringify([{ tool: 'make_plan_file' }]), note: null }, { approve: async () => true }); assert.ok(r.ok && r.result.done, JSON.stringify(r));
        const now = await text(ds.id); assert.ok(/<xplan:XPlanAuszug /.test(now) && now.split('<gml:Arc>').length === (lend ? 2 : 3) && /<gml:OrientableCurve /.test(now) === lend, 'with its arcs'); await follows(ds.id, lend ? 'borrowed' : 'arcs');
        await k.ops.change(ds.id, [{ do: 'straighten', id: 'gr' }]); await follows(ds.id, 'straightened'); await k.ops.change(ds.id, [{ do: 'split', id: 'gr', line: { type: 'LineString', coordinates: G([[90, 50], [210, 50]]) }, as: 'neu' }]); await follows(ds.id, 'divided');
      }
      const bare = await read(bent('6.0').replace(/<gml:Curve gml:id="[^"]*">/, '<gml:Curve>')); made.push(bare.id); assert.deepEqual((await k.checks.check(await text(bare.id))).findings.map((/** @type {any} */ f) => [f.what, f.id, f.value]), [['noshapeid', 'wa', 1]]);
      if (real) { const r = await k.schema.run(bare.id, schemas()); assert.deepEqual([r.status, r.findings.map((/** @type {any} */ f) => [f.id, /Curve/.test(f.path)])], ['fail', [['wa', true]]], 'and the schemas say the same: ' + JSON.stringify(r)); }
    } finally { await country.set(was); for (const id of made) await datasets.remove(id).catch(() => {}); }
    return real ? 'ok' : 'ok, the schemas not tried: Python components not cached (open the page with ?python=1)';
  }, 600000);
})();
