// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of core 1.125.0 in the app: files that count angles otherwise merged into one, either way, a unit that one of them does not name,
 * told in the app's words (P-770, G703), and two versions compared from their changed rows with the answer of both files read whole (P-2310).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const enc = new TextEncoder(); const text = (/** @type {Uint8Array} */ b) => new TextDecoder().decode(b);
  const house = () => D.require('tests/fixtures/ifc').ifcText({ walls: 2 });
  const top = (/** @type {string} */ s) => Math.max(...Array.from(s.matchAll(/^#(\d+)\s*=/gm), (m) => Number(m[1])));
  const end = (/** @type {string} */ s, /** @type {string[]} */ rows) => s.replace(/ENDSEC;\s*END-ISO/, rows.join('\n') + '\n$&');
  /** The house with a wall that leans by so many degrees, said in the file's angle unit. @param {boolean} degrees @param {string} guid */
  function leaning(degrees, guid) {
    let s = house(); let id = top(s); const wall = /** @type {RegExpExecArray} */ (/#(\d+)\s*=\s*IFCWALL\w*\(/.exec(s))[1]; const rows = []; const add = (/** @type {string} */ x) => { rows.push(`#${++id}=${x};`); return id; };
    if (degrees) {
      const rad = add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)'); const by = add(`IFCMEASUREWITHUNIT(IFCPLANEANGLEMEASURE(0.0174532925),#${rad})`); const deg = add(`IFCCONVERSIONBASEDUNIT(#${add('IFCDIMENSIONALEXPONENTS(0,0,0,0,0,0,0)')},.PLANEANGLEUNIT.,'degree',#${by})`);
      const old = /** @type {RegExpExecArray} */ (/#(\d+)\s*=\s*IFCSIUNIT\(\*,\.PLANEANGLEUNIT\.[^;]*;/.exec(s)); s = s.replace(new RegExp(`(IFCUNITASSIGNMENT\\([^;]*)#${old[1]}\\b`), `$1#${deg}`);
    }
    const slope = add(`IFCPROPERTYSINGLEVALUE('Lutning',$,IFCPLANEANGLEMEASURE(${degrees ? '30.' : String(Math.PI / 6)}),$)`); const set = add(`IFCPROPERTYSET('${guid}S',$,'Prov ${guid[0]}',$,(#${slope}))`); add(`IFCRELDEFINESBYPROPERTIES('${guid}R',$,$,$,(#${wall}),#${set})`);
    return end(s, rows);
  }
  const slopes = (/** @type {string} */ s) => Array.from(s.matchAll(/'Lutning',\$,IFCPLANEANGLEMEASURE\(([^)]*)\)/g), (m) => Number(m[1]));

  const ready = () => D.ensure(['engines', 'bearbeta', 'step'], () => null);
  const skip = async () => (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime()) ? 'skipped: Python components not cached (open the page with ?python=1)' : '');

  test('core 1.125: a file in degrees merged into one in radians and the other way, every angle as large as it was', async (assert) => {
    const no = await skip(); if (no) return no; await ready(); const { bridge } = D.require('data/python-bridge'); await bridge.start(); const said = [];
    for (const [base, other, want] of [[false, true, Math.PI / 6], [true, false, 30]]) {
      const files = [leaning(!!base, '1Lutningaringradantal'), leaning(!!other, '2Lutningaringradantal')].map((x) => enc.encode(x));
      const refused = await bridge.runIfcMerge(files[0], [files[1]], 'base', 'origin'); assert.deepEqual([refused.ok, refused.code], [false, 'units'], String(refused.error));
      const yes = await bridge.runIfcMerge(files[0], [files[1]], 'base', 'origin', false, true); assert.ok(yes.ok, String(yes.error));
      const got = slopes(text(/** @type {Uint8Array} */ (yes.bytes))); assert.ok(got.length >= 1 && got.every((x) => Math.abs(x - Number(want)) < 1e-5), JSON.stringify(got)); said.push(got.length);
      assert.deepEqual(yes.report.inputs[0].units, { angle: other ? ['deg', 'rad'] : ['rad', 'deg'] });
    }
    return said.join(' ');
  }, 300000);

  test('core 1.125: a file that names no unit of area takes the other\'s, and the report says so with the file\'s name', async (assert) => {
    const no = await skip(); if (no) return no; await ready(); const { bridge } = D.require('data/python-bridge'); await bridge.start(); const t = D.require('ui/i18n').t; const plain = house();
    const area = /** @type {RegExpExecArray} */ (/#(\d+)\s*=\s*IFCSIUNIT\(\*,\.AREAUNIT\./.exec(plain))[1]; const bare = plain.replace(new RegExp(`(IFCUNITASSIGNMENT\\([^;]*?),?#${area}\\b,?`), '$1,'); assert.ok(bare !== plain);
    for (const [base, other, name] of [[plain, bare, 'Länk'], [bare, plain, 'Huset']]) {
      const out = await bridge.runIfcMerge(enc.encode(String(base)), [enc.encode(String(other))], 'base', 'origin'); assert.ok(out.ok, String(out.error));
      const own = name === 'Länk' ? out.report.inputs[0].units_taken : out.report.units_taken; assert.ok(own && own.area && own.area.unit === 'm2', JSON.stringify(own));
      const el = D.require('ui/bearbeta/merge-report').create(out.report, ['Länk'], 'Huset'); const line = /** @type {any} */ (el).querySelector('[data-merge-units-taken] li').textContent;
      assert.equal(line, t('model.federation.merge.taken' + (own.area.held ? '.held' : ''), { name: String(name), kind: t('model.federation.merge.unitless.area') }));
    }
    return 'ok';
  }, 300000);

  test('core 1.125: two versions compared from their changed rows, as from both files whole, in the browser\'s IfcOpenShell', async (assert) => {
    const no = await skip(); if (no) return no; await ready(); const { bridge } = D.require('data/python-bridge'); await bridge.start(); const was = house(); const now = was.replace("IFCLABEL('EI60')", "IFCLABEL('EI30')").replace("'Vägg 2.1'", "'Vägg 2.1 ny'"); assert.ok(now !== was);
    await bridge.writeFile('/data/step/a-1125.ifc', enc.encode(was)); await bridge.writeFile('/data/step/b-1125.ifc', enc.encode(now));
    const run = await bridge.run(['import ifc_model_ops as core', 'import json', 'x, y = [core.compare_versions("/data/step/a-1125.ifc", "/data/step/b-1125.ifc", whole=w) for w in (False, True)]', 'print("LÄST", x.pop("read"), y.pop("read"), x.pop("why"), y.pop("why"), x == y, len(x["changed"]))',
      'c = core.check_changes("/data/step/a-1125.ifc", "/data/step/b-1125.ifc")', 'print("PRÖVAT", c["why"], 0 < c["checked"] < c["instances"])'].join('\n'));
    const said = run.entries.map((/** @type {any} */ e) => e.text).join(''); assert.ok(said.includes('LÄST part whole None asked True 2') && said.includes('PRÖVAT None True'), said);
    return 'ok';
  }, 300000);

  test('core 1.126: a placement with too few arguments is compared as the whole files say, and the quick check names its row', async (assert) => {
    const no = await skip(); if (no) return no; await ready(); const { bridge } = D.require('data/python-bridge'); await bridge.start(); const was = house();
    const place = /** @type {RegExpExecArray} */ (/#(\d+)\s*=\s*IFCLOCALPLACEMENT\([^,]*,#(\d+)\);/.exec(was))[2]; const now = was.replace(new RegExp(`(#${place}\\s*=\\s*IFCAXIS2PLACEMENT3D\\()[^,]*,`), '$1'); assert.ok(now !== was);
    await bridge.writeFile('/data/step/a-1126.ifc', enc.encode(was)); await bridge.writeFile('/data/step/b-1126.ifc', enc.encode(now));
    const run = await bridge.run(['import ifc_model_ops as core', 'x, y = [core.compare_versions("/data/step/a-1126.ifc", "/data/step/b-1126.ifc", whole=w) for w in (False, True)]', 'x.pop("read"), y.pop("read"), x.pop("why"), y.pop("why")', 'print("LIKA", x == y, len(x["changed"]) > 0)',
      'c = core.check_changes("/data/step/a-1126.ifc", "/data/step/b-1126.ifc")', `print("FEL", c["ok"], any(f["id"] == ${place} and "2 arguments" in f["message"] for f in c["findings"]))`].join('\n'));
    const said = run.entries.map((/** @type {any} */ e) => e.text).join(''); assert.ok(said.includes('LIKA True True') && said.includes('FEL False True'), said);
    return 'ok';
  }, 300000);
})();
