// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the STEP patch (data/ifc-patch, B-167): an instance replaced in place, one deleted with its line, two added before ENDSEC
 * and the header changed give the new file byte for byte, also with CRLF and with `;` and `#9=` inside a quoted string; a moved
 * instance or a byte above 0x7F gives no patch; a patch that does not fit the base is refused; and a file above the inline limit is
 * compared in a worker with the same result.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const patcher = D.require('data/ifc-patch');
  const enc = (s) => new TextEncoder().encode(s);
  const dec = (b) => new TextDecoder().decode(b);
  const head = (stamp) => `HEADER;\nFILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');\nFILE_NAME('house.ifc','${stamp}',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\n`;
  const file = (stamp, lines, eol = '\n') => ('ISO-10303-21;\n' + head(stamp) + 'DATA;\n' + lines.map((l) => l + '\n').join('') + 'ENDSEC;\nEND-ISO-10303-21;\n').replace(/\n/g, eol);
  const BASE = ["#1=IFCPROJECT('0xP',$,'House',$,$,$,$,$,$);", "#2=IFCWALL('1aW',$,'Wall; north',$,$,$,$,$,$);",
    "#3=IFCLABEL('see #9=IFCWALL(;)');", "/* a comment */", "#4=IFCSLAB('2bS',$,'Slab',$,$,$,$,$,$);", "#5=IFCRELAGGREGATES('3cR',$,$,$,#1,(#2,#4));"];
  const NEXT = ["#1=IFCPROJECT('0xP',$,'House',$,$,$,$,$,$);", "#2=IFCWALL('1aW',$,'Wall; north side',$,$,$,$,$,$);",
    "#3=IFCLABEL('see #9=IFCWALL(;)');", "/* a comment */", "#5=IFCRELAGGREGATES('3cR',$,$,$,#1,(#2,#6));",
    "#6=IFCSLAB('4dS',$,'Slab B',$,$,$,$,$,$);", "#7=IFCLABEL('it''s new');"];

  test('ifc patch: replaced, deleted, added and the header give the new file byte for byte, in LF and CRLF', async (assert) => {
    for (const eol of ['\n', '\r\n']) {
      const base = enc(file('2026-12-20T10:00:00', BASE, eol)); const next = enc(file('2026-12-20T11:00:00', NEXT, eol));
      const got = await patcher.diff(base, next);
      assert.ok(got.patch, 'a patch: ' + got.why);
      assert.deepEqual(got.stats, { replaced: 2, added: 2, deleted: 1, header: true, instances: 6 }, 'what changed');
      assert.deepEqual(got.patch.lines.map((x) => [x[0], x[1] === null]), [[2, false], [4, true], [5, false], [6, false], [7, false]], 'by id: replaced and deleted in the base\'s order, added last');
      assert.ok(/^HEADER;[\s\S]*ENDSEC;$/.test(got.patch.header) && got.patch.header.includes('11:00:00'), 'the whole header section');
      assert.ok(/^[0-9a-f]{64}$/.test(got.base_sha256) && /^[0-9a-f]{64}$/.test(got.result_sha256) && got.base_sha256 !== got.result_sha256, 'both files\' SHA-256');
      assert.equal(dec(patcher.apply(base, got.patch)), dec(next), 'applied, the new file' + (eol === '\n' ? '' : ' with CRLF'));
      const same = await patcher.diff(base, base);
      assert.deepEqual(same.patch, { header: null, lines: [] }, 'nothing changed, an empty patch');
    }
    return 'ok';
  });

  test('ifc patch: a moved instance or a byte above 0x7F gives no patch, and a patch that does not fit is refused', async (assert) => {
    const base = enc(file('t', BASE));
    const moved = enc(file('t', [BASE[0], BASE[2], BASE[1], ...BASE.slice(3)]));
    assert.equal((await patcher.diff(base, moved)).why, 'mismatch', 'an instance moved: the whole file goes');
    const wide = new Uint8Array([...enc(file('t', BASE.slice(0, 2))), 0xd8]);
    assert.equal((await patcher.diff(base, wide)).why, 'wide', 'a byte above 0x7F');
    const refused = (patch) => { try { patcher.apply(base, patch); return ''; } catch (err) { return String(err.message); } };
    assert.ok(refused({ header: null, lines: [[9, null]] }).startsWith('invalid_patch'), 'deleting what the base lacks');
    assert.ok(refused({ header: null, lines: [[2, "#3=IFCWALL('x');"]] }).startsWith('invalid_patch'), 'a text for another id');
    assert.ok(refused({ header: null, lines: [[2, "#2=IFCWALL('x');\n#8=IFCWALL('y');"]] }).startsWith('invalid_patch'), 'two lines in one entry');
    assert.ok(refused({ header: null, lines: [[2, null], [2, null]] }).startsWith('invalid_patch'), 'an id twice');
    assert.ok(refused({ header: null, lines: [[2, "#2=IFCWALL('x\fy');"]] }).startsWith('invalid_patch'), 'a control byte outside 0x09 and 0x20-0x7E');
    return 'ok';
  });

  test('ifc patch: a ; inside a comment in an instance does not end it, and #id = with spaces is an instance', async (assert) => {
    const lines = ["#1=IFCPROJECT('0xP',$,'House',$,$,$,$,$,$);", "#2=IFCWALL('1aW',$,/* old; name */'Wall',$,$,$,$,$,$);", "#3 = IFCLABEL('it''s; here');"];
    const base = enc(file('t', lines));
    const next = enc(file('t', [lines[0], "#2=IFCWALL('1aW',$,/* new; name */'Wall B',$,$,$,$,$,$);", "#3 = IFCLABEL('it''s; there');"]));
    const got = await patcher.diff(base, next);
    assert.ok(got.patch, 'a patch: ' + got.why);
    assert.deepEqual(got.patch.lines.map((x) => x[0]), [2, 3], 'the two instances, each whole');
    assert.equal(dec(patcher.apply(base, got.patch)), dec(next), 'applied, the new file');
    return 'ok';
  });

  test('ifc patch: a file above the inline limit is compared in a worker, with the same patch', async (assert) => {
    const n = Math.ceil(patcher.INLINE_MAX / 60) + 100;
    const lines = []; for (let i = 1; i <= n; i++) lines.push(`#${i}=IFCCARTESIANPOINT((${i}.,${i * 2}.,0.)); `.trim());
    const changed = lines.slice(); changed[10] = '#11=IFCCARTESIANPOINT((11.5,22.,0.));'; changed.splice(20, 1); changed.push(`#${n + 1}=IFCDIRECTION((0.,0.,1.));`);
    const base = enc(file('t', lines)); const next = enc(file('t', changed));
    assert.ok(base.byteLength + next.byteLength > patcher.INLINE_MAX, 'above the limit');
    const got = await patcher.diff(base, next);
    assert.deepEqual(got.stats, { replaced: 1, added: 1, deleted: 1, header: false, instances: n }, 'from the worker');
    assert.deepEqual(got.patch, patcher.kernel().diff(new TextDecoder('latin1').decode(base), new TextDecoder('latin1').decode(next)).patch, 'the same as inline');
    assert.ok(got.bytes < next.byteLength / 1000, `the patch ${got.bytes} bytes against the file's ${next.byteLength}`);
    assert.equal(dec(patcher.apply(base, got.patch)), dec(next), 'applied, the new file');
    return 'ok';
  }, 60000);
})();
