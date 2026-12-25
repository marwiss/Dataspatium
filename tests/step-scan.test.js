// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for reading a few statements out of all of an IFC file (P-1444, data/step-scan): on the page and in a worker alike, whatever the
 * size, and what is read so: a model's roofs, frontispieces, external spaces, wholes and buildings. No test reaches the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const enc = new TextEncoder();
  const G = (/** @type {number} */ n) => '0'.repeat(19) + String(n).padStart(3, '0');
  const HEAD = "ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4X3_ADD2'));\nENDSEC;\nDATA;\n";
  /** What stands last in a file: after everything else, where the first megabytes do not reach. */
  const LAST = [
    `#9001=IFCBUILDING('${G(1)}',$,'H\\X2\\00E5\\X0\\llet; norra',$,$,#1,$,$,.ELEMENT.,$,$,$);`,
    `#9002=IFCBUILDINGSTOREY('${G(2)}',$,'Plan \\X2\\00F6\\X0\\vre',$,$,#1,$,$,.ELEMENT.,3.);`,
    `#9003=IFCRELAGGREGATES('${G(3)}',$,$,$,#9001,(#9002,\n#9012));`,
    `#9004 = IFCROOF('${G(4)}',$,'Tak',$,$,#1,$,$,.GABLE_ROOF.);`,
    `#9005=IFCSLAB('${G(5)}',$,'Takfall',$,$,#1,#2,$,$);`,
    `#9006=IFCROOF('${G(6)}',$,'Kupa',$,$,#1,$,$,.SHED_ROOF.);`,
    `#9007=IFCRELAGGREGATES('${G(7)}',$,$,$,#9004,(#9005,#9006));`,
    `#9008=IFCSPACE('${G(8)}',$,'B1',$,$,#1,#2,'Balkong',.ELEMENT.,.EXTERNAL.,$);`,
    `#9009=IFCWALL('${G(9)}',$,'Frontespis mot gatan',$,$,#1,#2,$,$);`,
    `#9010=IFCOPENINGELEMENT('${G(10)}',$,$,$,$,#1,#2,$,$);`,
    `#9011=IFCRELVOIDSELEMENT('${G(11)}',$,$,$,#9009,#9010);`,
    `#9013=IFCRELCONTAINEDINSPATIALSTRUCTURE('${G(13)}',$,$,$,(#9009),#9002);`,
    `#9014=IFCSITE('${G(14)}',$,'Tomten',$,$,#1,$,$,.ELEMENT.,$,$,$,$,$);`,
  ].join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n';
  /** A file of a size, filled with statements nobody asks for. @param {number} size @returns {Uint8Array} */
  function file(size) {
    const fill = enc.encode("#99=IFCPROPERTYSINGLEVALUE('It''s; fill #1=IFCROOF(',$,IFCREAL(1.),$);\n#98=IFCRELAGGREGATES('x',$,$,$,#97,(#96));\n".repeat(5000));
    const [a, b] = [enc.encode(HEAD), enc.encode(LAST)]; const n = Math.ceil(size / fill.length);
    const out = new Uint8Array(a.length + n * fill.length + b.length); out.set(a, 0); for (let i = 0; i < n; i++) out.set(fill, a.length + i * fill.length); out.set(b, out.length - b.length);
    return out;
  }
  /** The meter's reading of a file. @param {Uint8Array} bytes @param {any} [o] */
  async function meter(bytes, o) {
    const [scan, pc, pd] = await D.ensure(['draw', 'bearbeta'], () => ['data/step-scan', 'data/plan-check', 'data/plan-draft'].map((x) => D.require(x)));
    const want = pd.structureParts(true);
    const got = await scan.read(bytes, { ...want, keep: want.keep.concat(['IFCROOF', 'IFCSLAB', 'IFCCOVERING', 'IFCSPACE']), named: pc.RISING },
      { own: [pd.structureIn, true], roofs: [pc.roofIdsOf], rises: [pc.risesOf], open: [pc.externalSpacesOf] }, o);
    const own = await pd.structureFrom(got.own, D.require('platform/turns').pace());
    return { roofs: Array.from(got.roofs).sort(), rises: Array.from(got.rises).sort(), open: Array.from(got.open), roof: own.wholes.get(9004), wall: own.wholes.get(9009), kinds: [9001, 9005, 9009, 1].map(own.kindOf), storey: [9009, 9010].map(own.storeyOf) };
  }
  const WANT = { roofs: [9004, 9005, 9006], rises: [[9006, 9006], [9009, 9009]], open: [9008], roof: [9005, 9006], wall: [9010], kinds: ['BUILDING', 'SLAB', 'WALL', ''], storey: ['Plan övre', 'Plan övre'] };

  test('step scan: the roofs, frontispieces, external spaces and wholes last in a file are read, on the page and in a worker alike', async (assert) => {
    const small = file(1000);
    assert.deepEqual(await meter(small), WANT, 'on the page');
    assert.deepEqual(await meter(small, { here: 0 }), WANT, 'the same file in a worker');
    const live = D.workers.list().length; const big = file(20 * 1024 * 1024); const size = big.length;
    assert.deepEqual(await meter(big), WANT, 'past the first 16 MB');
    assert.equal(big.length, size, 'the caller keeps its bytes'); assert.ok(D.workers.list().length <= live, 'the worker ended');
    return 'ok';
  }, 120000);

  test('step scan: a model\'s buildings and their storeys, site and schema out of all of its file, and none of the other wholes', async (assert) => {
    const [links, parts, model, datasets] = await D.ensure(['draw', 'bearbeta', 'kontrollera'], () => ['data/model-links', 'data/site-parts', 'data/model', 'data/datasets'].map((x) => D.require(x)));
    const real = [datasets.get, datasets.version, model.original]; let asked = 0;
    const [get, version] = [real[0], real[1]];
    try {
      datasets.get = async (/** @type {string} */ id) => (id === 'prov-stor' ? { id } : get.call(datasets, id)); datasets.version = async (/** @type {string} */ id) => (id === 'prov-stor' ? 1 : version.call(datasets, id));
      const bytes = file(17 * 1024 * 1024); model.original = async () => { asked++; return { bytes }; };
      const text = await links.spatialOf('prov-stor');
      assert.deepEqual([parts.buildingNames(text), parts.roadsIn(text).site], [['Hållet; norra'], G(14)]);
      assert.ok(/FILE_SCHEMA\(\('IFC4X3_ADD2'\)\)/.test(text) && text.includes('#9012') && !text.includes('#9007') && text.length < 2000, 'short: ' + text.length);
      await links.spatialOf('prov-stor'); assert.equal(asked, 1, 'read once for a version');
    } finally { [datasets.get, datasets.version, model.original] = real; }
    return 'ok';
  }, 120000);
})();
