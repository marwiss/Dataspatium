// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A house left open (P-3068, P-3067): a made-up house of two storeys under a gable roof whose gables end at the eaves, whose upper rooms have no
 * ceiling, whose upper storey no stair reaches and one of whose rooms has no door, and the same house in order. Brister names each part, says why and
 * has the tool that mends it, and so has the answer to an AI; a change set whose walls end below its roof says so in the step's answer. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const { t } = D.require('ui/i18n');
  const OPEN = ['D01', 'D03', 'D04', 'D11', 'D12'];
  const TAN = Math.tan(Math.PI / 6);
  /** The roof's underside over y: 30 degrees from the outer faces of the long walls, the house 6 m deep inside them. @param {number} y */
  const under = (y) => 5.4 + (Math.min(y, 6 - y) + 0.2) * TAN;

  /**
   * The house as IFC4 text: every part a profile in y and z drawn out along x. `right`: in order.
   * @param {boolean} right @returns {{text: string, ids: Record<string, number>}}
   */
  function house(right) {
    const lines = /** @type {string[]} */ ([]); const ids = /** @type {Record<string, number>} */ ({}); let g = 0;
    const add = (/** @type {string} */ s) => { lines.push(`#${lines.length + 1}=${s};`); return lines.length; };
    const guid = () => ('0Open' + String(++g).padStart(17, '0')); const n = (/** @type {number} */ v) => { const s = String(Number(v.toFixed(6))); return s.includes('.') ? s : s + '.'; };
    const o = add('IFCCARTESIANPOINT((0.,0.,0.))'); const x = add('IFCDIRECTION((1.,0.,0.))'); const y = add('IFCDIRECTION((0.,1.,0.))'); const z = add('IFCDIRECTION((0.,0.,1.))');
    const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${add(`IFCAXIS2PLACEMENT3D(#${o},#${z},#${x})`)},$)`); const units = add(`IFCUNITASSIGNMENT((#${add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')}))`);
    const project = add(`IFCPROJECT('${guid()}',$,'Provhus',$,$,$,$,(#${ctx}),#${units})`); const building = add(`IFCBUILDING('${guid()}',$,'Hus',$,$,$,$,$,.ELEMENT.,$,$,$)`);
    const storeys = [['Plan 1', 0], ['Plan 2', 2.7]].map(([name, e]) => add(`IFCBUILDINGSTOREY('${guid()}',$,'${name}',$,$,$,$,$,.ELEMENT.,${n(Number(e))})`));
    const holds = (/** @type {number} */ whole, /** @type {number[]} */ parts) => add(`IFCRELAGGREGATES('${guid()}',$,$,$,#${whole},(${parts.map((p) => '#' + p).join(',')}))`);
    holds(project, [building]); holds(building, storeys);
    const inside = /** @type {number[][]} */ ([[], []]); const rooms = /** @type {number[][]} */ ([[], []]);
    const place = add(`IFCLOCALPLACEMENT($,#${add(`IFCAXIS2PLACEMENT3D(#${o},#${z},#${x})`)})`);
    /** @param {string} cls @param {string} name @param {number|null} on @param {number} x0 @param {number} x1 @param {number[][]} ring y and z @param {string} rest */
    const part = (cls, name, on, x0, x1, ring, rest) => {
      const line = add(`IFCPOLYLINE((${ring.concat([ring[0]]).map((p) => '#' + add(`IFCCARTESIANPOINT((${n(p[0])},${n(p[1])}))`)).join(',')}))`);
      const at = add(`IFCAXIS2PLACEMENT3D(#${add(`IFCCARTESIANPOINT((${n(x0)},0.,0.))`)},#${x},#${y})`); const solid = add(`IFCEXTRUDEDAREASOLID(#${add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${line})`)},#${at},#${z},${n(x1 - x0)})`);
      const id = add(`${cls}('${guid()}',$,'${name}',$,$,#${place},#${add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${solid}))`)}))`)},${rest})`);
      ids[name] = id; if (on !== null) (cls === 'IFCSPACE' ? rooms : inside)[on].push(id); return id;
    };
    const box = (/** @type {number} */ y0, /** @type {number} */ y1, /** @type {number} */ z0, /** @type {number} */ z1) => [[y0, z0], [y1, z0], [y1, z1], [y0, z1]];
    const outer = /** @type {number[]} */ ([]);
    for (const [i, e] of [0, 2.7].entries()) {
      const top = i ? 5.4 : 2.4; const s = i + 1; const gable = i && right ? [[-0.2, e], [6.2, e], [6.2, top], [3, under(3)], [-0.2, top]] : box(-0.2, 6.2, e, top);
      outer.push(part('IFCWALL', `Sida S${s}`, i, 0, 8, box(-0.2, 0, e, top), '$,$'), part('IFCWALL', `Sida N${s}`, i, 0, 8, box(6, 6.2, e, top), '$,$'), part('IFCWALL', `Gavel V${s}`, i, -0.2, 0, gable, '$,$'), part('IFCWALL', `Gavel O${s}`, i, 8, 8.2, gable, '$,$'));
      part('IFCWALL', `Innervagg ${s}`, i, 5, 5.1, box(0, 6, e, i ? 5 : 2.4), '$,$');
    }
    const space = '$,.ELEMENT.,.SPACE.,$';
    // On the lower storey the kitchen and the living room are one open space, and the store lies behind the wall; the upper has a bedroom and a bath.
    part('IFCSPACE', 'Kok', 0, 0, 5, box(0, 3, 0, 2.4), space); part('IFCSPACE', 'Vardagsrum', 0, 0, 5, box(3, 6, 0, 2.4), space); part('IFCSPACE', 'Forrad', 0, 5.1, 8, box(0, 6, 0, 2.4), space);
    part('IFCSPACE', 'Sovrum', 1, 0, 5, box(0, 6, 2.7, 5), space); part('IFCSPACE', 'Bad', 1, 5.1, 8, box(0, 6, 2.7, 5), space);
    part('IFCSLAB', 'Platta', 0, -0.2, 8.2, box(-0.2, 6.2, -0.2, 0), '$,.BASESLAB.'); part('IFCSLAB', 'Bjalklag', 1, -0.2, 8.2, box(-0.2, 6.2, 2.4, 2.7), '$,.FLOOR.');
    if (right) part('IFCCOVERING', 'Innertak', 1, 0, 8, box(0, 6, 5, 5.03), '$,.CEILING.');
    const front = part('IFCDOOR', 'Entre', 0, 1, 2, box(-0.15, -0.05, 0, 2.1), '$,2.1,1.,.DOOR.,$,$'); const inner = [part('IFCDOOR', 'Dorr 2', 1, 5.02, 5.08, box(2, 3, 2.7, 4.8), '$,2.1,1.,.DOOR.,$,$')];
    if (right) inner.push(part('IFCDOOR', 'Dorr 1', 0, 5.02, 5.08, box(2, 3, 0, 2.1), '$,2.1,1.,.DOOR.,$,$'));
    if (right) part('IFCTRANSPORTELEMENT', 'Hiss', 0, 3, 4.2, box(4, 5.4, 0, 5), '$,.ELEVATOR.');
    // A carport by itself: a roof, a low wall and posts. No room, so nothing to close.
    part('IFCWALL', 'Carportvagg', 0, 14, 14.1, box(0, 6, 0, 1.2), '$,$'); for (const [k, px] of [11, 14].entries()) part('IFCCOLUMN', `Stolpe ${k + 1}`, 0, px, px + 0.1, box(5.9, 6, 0, 2.4), '$,.COLUMN.');
    const slab = (/** @type {number} */ a, /** @type {number} */ b) => [[a, under(a)], [b, under(b)], [b, under(b) + 0.2], [a, under(a) + 0.2]];
    const faces = [part('IFCSLAB', 'Takfall S', null, -0.6, 8.6, slab(-0.6, 3), '$,.ROOF.'), part('IFCSLAB', 'Takfall N', null, -0.6, 8.6, slab(3, 6.6), '$,.ROOF.')]; const flat = part('IFCSLAB', 'Carporttak', 0, 10.8, 14.3, box(-0.2, 6.2, 2.4, 2.6), '$,.ROOF.'); void flat;
    ids.Tak = add(`IFCROOF('${guid()}',$,'Tak',$,$,#${place},$,$,.GABLE_ROOF.)`); inside[1].push(ids.Tak); holds(ids.Tak, faces);
    const say = (/** @type {string} */ set, /** @type {number[]} */ list, /** @type {string} */ v) => add(`IFCRELDEFINESBYPROPERTIES('${guid()}',$,$,$,(${list.map((q) => '#' + q).join(',')}),#${add(`IFCPROPERTYSET('${guid()}',$,'${set}',$,(#${add(`IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(${v}),$)`)}))`)})`);
    say('Pset_DoorCommon', [front], '.T.'); say('Pset_DoorCommon', inner, '.F.'); say('Pset_WallCommon', outer.concat(ids.Carportvagg), '.T.');
    storeys.forEach((s, i) => { add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid()}',$,$,$,(${inside[i].map((q) => '#' + q).join(',')}),#${s})`); holds(s, rooms[i]); });
    return { text: ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('hus.ifc','2026-12-26T12:00:00',(''),(''),'Prov','Prov','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n'), ids };
  }
  const box = (/** @type {number} */ id, /** @type {string} */ kind, /** @type {number[]} */ [x, y, z], /** @type {number[]} */ [X, Y, Z], /** @type {any} */ more = {}) => Object.assign({ id, kind, storey: 'Plan 1', pos: [x, y, z, X, y, z, X, Y, z, x, Y, z, x, y, Z, X, y, Z, X, Y, Z, x, Y, Z], ix: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] }, more);
  const made = /** @type {string[]} */ ([]);
  const take = async (/** @type {any} */ text, /** @type {string} */ name) => { const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds; };
  const clean = async () => { for (const id of made.splice(0)) await datasets.remove(id).catch(() => {}); };

  test('open house: a gable that ends below the roof, rooms without a ceiling, a storey without a stair and a room without a door are found, and a right house has none (P-3068)', async (assert) => {
    const design = await D.ensure(['draw'], () => D.require('analysis/design-checks')); const names = (/** @type {any} */ r, /** @type {Record<string, number>} */ ids) => Object.fromEntries(OPEN.map((id) => [id, r.checks.find((/** @type {any} */ c) => c.id === id).ids.map((/** @type {number} */ x) => Object.keys(ids).find((k) => ids[k] === x)).sort()]));
    try {
      const bad = house(false); const r = await design.run((await take(bad.text, 'Oppet hus')).id);
      assert.deepEqual(names(r, bad.ids), { D01: ['Forrad'], D03: ['Bad', 'Sovrum'], D04: [], D11: ['Gavel O2', 'Gavel V2'], D12: ['Bad', 'Sovrum'] });
      const gable = r.checks.find((/** @type {any} */ c) => c.id === 'D11'); const said = design.detailOf(gable, gable.found[0]); assert.ok(gable.found[0].amount > 1.6 && gable.found[0].amount < 1.95 && /1[.,]\d/.test(said) && !/designcheck|\{/.test(said), said);
      assert.ok(r.checks.filter((/** @type {any} */ c) => OPEN.includes(c.id) && c.count).every((/** @type {any} */ c) => c.status === 'fail'), 'and none of them left as not made');
      const good = house(true); const right = await design.run((await take(good.text, 'Helt hus')).id);
      assert.deepEqual(names(right, good.ids), { D01: [], D03: [], D04: [], D11: [], D12: [] }, 'the same house in order, with an open kitchen, an attic without rooms and a carport');
      assert.deepEqual(right.checks.filter((/** @type {any} */ c) => OPEN.includes(c.id)).map((/** @type {any} */ c) => c.status), OPEN.map(() => 'pass'));
    } finally { await clean(); }
    return 'ok';
  }, 240000);

  test('open house: a split level, thick walls at steep eaves, a wall over the attic floor, a hall of two storeys and a model without a way in (P-3068)', async (assert) => {
    const core = (await D.ensure(['draw'], () => D.require('analysis/design-core'))).dataspatiumDesignCore; const run = (/** @type {any[]} */ items) => { const f = core({ items }).findings; return Object.fromEntries(OPEN.map((id) => [id, f[id].map((/** @type {any} */ x) => x.id === null ? x.storey : x.id)]).filter(([, l]) => l.length)); };
    const roof = (/** @type {number} */ id, /** @type {number[]} */ xs, /** @type {number} */ y0, /** @type {number} */ z0, /** @type {number} */ y1, /** @type {number} */ z1) => { const b = box(id, 'roof', [xs[0], y0, 0], [xs[1], y1, 1], { group: 90 }); [z0, z0, z1, z1, z0 + 0.2, z0 + 0.2, z1 + 0.2, z1 + 0.2].forEach((v, i) => { b.pos[i * 3 + 2] = v; }); return b; };
    // Half a storey up with no wall between: joined, and the wall under its floor's edge is an inner one.
    const split = [box(1, 'room', [0, 0, 0], [4, 4, 2.4]), box(2, 'room', [4, 0, 1.2], [8, 4, 3.6], { storey: 'Mellanplan' }), box(3, 'wall', [4, 0, 0], [4.2, 4, 1]), box(4, 'floor', [-0.2, -0.2, 2.4], [4, 4.2, 2.6]), box(5, 'floor', [4, 0, 1], [8, 4, 1.2]), box(6, 'roof', [4, -0.2, 3.6], [8.2, 4.2, 3.8]),
      box(7, 'door', [1, -0.15, 0], [2, -0.05, 2.1], { external: true })];
    assert.deepEqual(run(split), {}, 'a split level');
    // Walls of 0.4 m under a roof of 45 degrees that rests on their outer faces: at the middle the roof is 0.2 m up.
    const steep = [box(1, 'room', [0, 0, 0], [6, 4, 2.4]), box(2, 'cover', [0, 0, 2.4], [6, 4, 2.42]), box(3, 'wall', [-0.4, -0.4, 0], [6.4, 0, 2.6]), box(4, 'wall', [-0.4, 4, 0], [6.4, 4.4, 2.6]), roof(5, [-0.8, 6.8], -0.8, 2.2, 2, 5), roof(6, [-0.8, 6.8], 2, 5, 4.8, 2.2), box(7, 'door', [1, -0.2, 0], [2, -0.1, 2.1], { external: true })];
    assert.deepEqual(run(steep), {}, 'along the eaves');
    const ends = (/** @type {number} */ top) => [box(8, 'wall', [-0.4, 0, 0], [0, 4, top]), box(9, 'wall', [6, 0, 0], [6.4, 4, top])]; assert.deepEqual(run(steep.concat(ends(2.6))), { D11: [8, 9] }, 'and its gables');
    assert.deepEqual(run(steep.concat(ends(2.6), box(10, 'wall', [-0.4, 0, 2.6], [0, 4, 5]), box(11, 'wall', [6, 0, 2.6], [6.4, 4, 5]))), {}, 'with a wall of its own up in the gable');
    const attic = box(12, 'floor', [-0.4, -0.4, 2.6], [6.4, 4.4, 2.8]); assert.deepEqual(run(steep.concat(ends(2.6), attic)), { D11: [8, 9] }, 'open over the attic floor too');
    assert.deepEqual(run(steep.concat(ends(2.6), attic).map((x) => (x.id === 8 ? Object.assign({}, x, { external: false }) : x))), { D11: [9] }, 'not one that is said to be inside');
    // A hall of two storeys: open to the room over half of it, which has the roof near.
    const hall = (/** @type {any[]} */ ...more) => [box(1, 'room', [0, 0, 0], [6, 4, 2.4]), box(2, 'room', [0, 0, 2.7], [6, 4, 5], { storey: 'Plan 2' }), box(3, 'floor', [4, 0, 2.4], [6, 4, 2.7]), box(4, 'roof', [-0.4, -0.4, 5], [6.4, 4.4, 5.2]), ...more];
    // No door leads in from outside: the storey is told all the same, until a stair goes there.
    assert.deepEqual(run(hall()), { D01: [1, 2], D03: ['Plan 2'] }); const steps = Array.from({ length: 15 }, (_x, i) => box(20 + i, 'stair', [0.5 + i * 0.25, 1, 0], [0.75 + i * 0.25, 2, (i + 1) * 0.18], { group: 20 })); assert.deepEqual(run(hall(...steps)), {}, 'with a stair');
    assert.deepEqual(run(hall(...steps).filter((x) => x.kind !== 'roof')), { D12: [2] }, 'without a roof');
    const bare = D.require('analysis/design-checks').resultOf(core({ items: [box(1, 'room', [0, 0, 0], [6, 4, 2.4])] })); assert.ok(bare.unread.some((/** @type {any} */ u) => u.why === 'cover') && bare.checks.find((/** @type {any} */ c) => c.id === 'D12').status === 'unread' && bare.absent.includes('D11'), 'a model of rooms alone is not tried');
    return 'ok';
  }, 120000);

  test('open house: a floor that is missing between two rooms is a fault, an atrium is told as a note, and a stairwell, a shaft and a right floor are neither (P-3077)', async (assert) => {
    const core = (await D.ensure(['draw'], () => D.require('analysis/design-core'))).dataspatiumDesignCore; const design = D.require('analysis/design-checks');
    const of = (/** @type {any[]} */ items) => { const f = core({ items }).findings; return Object.fromEntries(['D13', 'D14'].map((id) => [id, f[id].map((/** @type {any} */ x) => [x.id, x.detail, x.others[0], x.amount])]).filter(([, l]) => l.length)); };
    const ground = box(3, 'floor', [-0.2, -0.2, -0.2], [12.2, 6.2, 0]); const low = [box(1, 'room', [0, 0, 0], [6, 6, 2.4]), box(2, 'room', [6.1, 0, 0], [12, 6, 2.4]), ground]; const up = [box(11, 'room', [0, 0, 2.7], [6, 6, 5]), box(12, 'room', [6.1, 0, 2.7], [12, 6, 5])];
    assert.deepEqual(of([...low, ...up, box(4, 'floor', [-0.2, -0.2, 2.4], [12.2, 6.2, 2.7])]), {}, 'a floor between'); assert.deepEqual(of([...low, ...up, box(4, 'floor', [-0.2, -0.2, 2.1], [12.2, 6.2, 2.4])]), {}, 'its build-up not drawn');
    assert.deepEqual(of([...low, ...up]), { D13: [[11, 'none', 1, 36], [12, 'none', 2, 35.4]] }, 'none at all on the storey'); assert.deepEqual(of([...low, ...up, box(5, 'cover', [0, 0, 2.38], [12, 6, 2.4])]).D13.length, 2, 'a ceiling carries nobody');
    const half = box(4, 'floor', [6, -0.2, 2.4], [12.2, 6.2, 2.7]); assert.deepEqual(of([...low, ...up, half]), { D14: [[11, 'open', 1, 36]] }, 'an atrium beside a floor');
    const door = box(6, 'door', [6, 2, 2.7], [6.1, 3, 4.8]); assert.deepEqual(of([...low, ...up, half, door]), { D13: [[11, 'door', 1, 36]] }, 'a door that leads out into it'); assert.deepEqual(of([...low, ...up, half, door, box(7, 'floor', [5, -0.2, 2.4], [6, 6.2, 2.7])]).D13, undefined, 'and onto a gallery');
    const steps = Array.from({ length: 15 }, (_x, i) => box(20 + i, 'stair', [0.5 + i * 0.3, 0.2, 0], [0.8 + i * 0.3, 3.2, (i + 1) * 0.18], { group: 20 })); assert.deepEqual(of([...low, ...up, half, ...steps]), {}, 'a stairwell');
    assert.deepEqual(of([box(1, 'room', [0, 0, 0], [1.2, 1.2, 2.4]), box(11, 'room', [0, 0, 2.7], [1.2, 1.2, 5]), ground, half]), {}, 'a shaft'); assert.deepEqual(of([box(1, 'room', [0, 0, 0], [6, 6, 5]), ground, half, up[1], low[1]]), {}, 'one room through two storeys');
    const said = design.resultOf(core({ items: [...low, ...up, half] }), { rows: new Map([[1, { namn: 'Hall', typ: 'IfcSpace', guid: 'h' }], [11, { namn: 'Ljusgard', typ: 'IfcSpace', guid: 'l' }]]) }); const note = said.checks.find((/** @type {any} */ c) => c.id === 'D14');
    assert.deepEqual([note.status, note.severity, said.checks.find((/** @type {any} */ c) => c.id === 'D13').status], ['info', 'info', 'pass']); const words = design.detailOf(note, note.found[0]); assert.ok(words.includes('Hall') && /36/.test(words) && !/[{}]|designcheck/.test(words), words);
    assert.ok(design.resultOf(core({ items: low })).absent.includes('D13'), 'one storey: nothing to try'); const none = design.resultOf(core({ items: [low[0], up[0]] })); assert.ok(none.unread.some((/** @type {any} */ u) => u.why === 'floor') && none.checks.find((/** @type {any} */ c) => c.id === 'D13').status !== 'pass', 'no floors in the model: not tried');
    return 'ok';
  }, 60000);

  test('open house: the gable over the attic floor is a wall of its own, drawn along the lower one as far as the roof lies clear of the floor, and brought up (P-3077)', async (assert) => {
    await D.ensure(['draw', 'kontrollera', 'ai']); const core = D.require('analysis/design-core').dataspatiumDesignCore; const design = D.require('analysis/design-checks'); const { mendOf, stepsOf } = D.require('analysis/defect-mends');
    const fall = (/** @type {number} */ id, /** @type {number} */ y0, /** @type {number} */ z0, /** @type {number} */ y1, /** @type {number} */ z1) => { const b = box(id, 'roof', [-0.6, y0, 0], [8.6, y1, 1], { group: 90 }); [z0, z0, z1, z1, z0 + 0.2, z0 + 0.2, z1 + 0.2, z1 + 0.2].forEach((v, i) => { b.pos[i * 3 + 2] = v; }); return b; };
    // Walls 0.2 m thick to 2.5, the attic floor to 2.8, the roof at 45 degrees from 2.6 over the outer face: the floor's top meets it 0.2 m in.
    const items = [box(1, 'room', [0, 0, 0], [8, 6, 2.4]), box(2, 'floor', [-0.2, -0.2, 2.5], [8.2, 6.2, 2.8]), box(3, 'wall', [-0.2, 0, 0], [0, 6, 2.5]), box(4, 'wall', [8, 0, 0], [8.2, 6, 2.5]), box(5, 'wall', [-0.2, -0.2, 0], [8.2, 0, 2.5]), box(6, 'wall', [-0.2, 6, 0], [8.2, 6.2, 2.5]), fall(7, -0.6, 2.2, 3, 5.8), fall(8, 3, 5.8, 6.6, 2.2)];
    const got = core({ items }).findings.D11; assert.deepEqual(got.map((/** @type {any} */ x) => [x.id, x.detail, x.to, x.rest && [x.rest.roof, Math.round(x.rest.lay * 1000) / 1000, x.rest.width]]), [[3, 'above', null, [90, 2.8, 0.2]], [4, 'above', null, [90, 2.8, 0.2]]]);
    const rest = got[0].rest; assert.ok(Math.abs(rest.from[0] + 0.1) < 1e-6 && Math.abs(Math.min(rest.from[1], rest.till[1]) - 0.04) < 0.03 && Math.abs(Math.max(rest.from[1], rest.till[1]) - 5.96) < 0.03, JSON.stringify(rest));
    // The attic is a storey of its own, turned a quarter and moved: the step is in its plane. A wall whose form the core reads is copied, another has its thickness.
    const storeys = [{ id: 50, gid: 'P1', name: 'Plan 1', frame: { origin: [0, 0, 0], angle: 0 }, axes: [], outlines: [{ id: 3 }, { id: 4 }] }, { id: 51, gid: 'V', name: 'Vind', frame: { origin: [10, 0, 2.7], angle: Math.PI / 2 }, axes: [], outlines: [] }];
    const c = design.resultOf(core({ items }), { storeys, fits: new Set([90, 3]) }).checks.find((/** @type {any} */ x) => x.id === 'D11'); const mend = mendOf('design', c); assert.deepEqual(mend.steps.map((/** @type {any} */ s) => s.tool), ['create_wall', 'extend_walls', 'create_wall', 'extend_walls']);
    const [a, b] = [mend.steps[0].args, mend.steps[2].args]; assert.deepEqual([a.storey, a.base, a.like, a.thickness, b.like, b.thickness, mend.steps[1].args, mend.steps[3].args], ['V', 0.1, 3, undefined, undefined, 0.2, { ids: ['new-1'], to: 90 }, { ids: ['new-2'], to: 90 }]);
    assert.ok(Math.abs(a.start[1] - 10.1) < 1e-3 && Math.abs(a.end[1] - 10.1) < 1e-3 && Math.abs(Math.abs(a.end[0] - a.start[0]) - 5.92) < 0.06, JSON.stringify(a));
    // Together with another mend that makes walls the refs are counted on, and one approved is left out.
    const both = stepsOf([{ mend }, { mend: { steps: mend.steps.map((/** @type {any} */ s) => (s.args.ids ? s : { tool: s.tool, args: Object.assign({}, s.args, { base: 1 }) })), order: 36 } }]).steps; assert.deepEqual(both.filter((/** @type {any} */ s) => s.args.ids).map((/** @type {any} */ s) => s.args.ids[0]), ['new-1', 'new-2', 'new-3', 'new-4']);
    assert.deepEqual(mendOf('design', Object.assign({}, c, { ids: [4] })).steps.map((/** @type {any} */ s) => s.args.ids || s.args.thickness), [0.2, ['new-1']]); assert.equal(mendOf('design', design.resultOf(core({ items })).checks.find((/** @type {any} */ x) => x.id === 'D11')), null, 'a roof of another form is the person\'s');
    return 'ok';
  }, 60000);

  test('open house: Brister has the tool for each, the walls the core can take go up in one step, and an AI is told why and what comes next (P-3068)', async (assert) => {
    await D.ensure(['kontrollera', 'draw']); const { mendOf, nextOf } = D.require('analysis/defect-mends'); const design = D.require('analysis/design-checks');
    const raw = { rooms: 1, covered: 1, roofs: 1, outer: 1, entrances: 1, doors: 0, beams: 0, stairs: 0, floors: 1, unswung: 0, headroom: [], findings: { D11: [[7, 90], [8, 90], [9, 91], [10, 90]].map(([id, to]) => ({ id, to, detail: 'open', amount: 1, length: 2, storey: '' })) } };
    const c = design.resultOf(raw, { fits: new Set([7, 8, 9, 90]) }).checks.find((/** @type {any} */ x) => x.id === 'D11');
    assert.deepEqual([c.count, mendOf('design', c).steps], [4, [{ tool: 'extend_walls', args: { ids: [7, 8], to: 90 } }]], 'a wall or a roof of another form is the person\'s'); assert.deepEqual(mendOf('design', Object.assign({}, c, { ids: [8] })).steps[0].args.ids, [8], 'not one approved');
    assert.equal(mendOf('design', design.resultOf(raw).checks.find((/** @type {any} */ x) => x.id === 'D11')), null);
    assert.deepEqual([nextOf({ key: 'design/D06' }), nextOf({ key: 'design/D12', open: [{ id: 4 }, { id: 5 }] })], [null, [{ tool: 'create_coverings', args: { ids: [4, 5], predefined_type: 'CEILING' } }]]);
    const overlays = D.require('ui/overlays'); const handed = /** @type {any[]} */ ([]);
    try {
      const ds = await take(house(false).text, 'Oppet hus'); const card = D.require('ui/kinds/defects-card').create({ ui: { button: D.require('ui/basic').button, toast: overlays.toast, dialog: overlays.dialog }, store: { get: () => ({}), set: (/** @type {any} */ x) => handed.push(x) }, shell: { log() {}, activate() {} } }, await datasets.get(ds.id));
      document.body.append(card.el);
      try {
        await card.run();
        for (const [code, tool] of [['D01', 'door'], ['D03', 'stair'], ['D11', 'extend'], ['D12', 'covering']]) {
          const row = /** @type {any} */ (card.el.querySelector(`[data-defect="design/${code}"]`)); assert.ok(row && row.textContent.includes(t(`designcheck.${code}.why`)), code);
          const button = row.querySelector(`[data-defect-${tool}]`); assert.ok(button, `${code}: ${tool}`); handed.length = 0; button.click(); assert.ok(handed.some((x) => x.openModelBuild && x.openModelBuild.tool === tool && x.openModelDefects.datasetId === ds.id), JSON.stringify(handed));
        }
      } finally { card.el.remove(); }
      const got = (await D.require('data/commands').run('check.defects', { dataset: ds.id })).result; const of = (/** @type {string} */ id) => got.checks.find((/** @type {any} */ x) => x.id === 'design/' + id);
      assert.deepEqual(['D01', 'D03', 'D11', 'D12'].map((id) => [of(id).why, of(id).next[0].tool]), [['D01', 'create_opening'], ['D03', 'create_element'], ['D11', 'extend_walls'], ['D12', 'create_coverings']].map(([id, tool]) => [t(`designcheck.${id}.why`), tool]));
      assert.ok(got.rows.some((/** @type {any[]} */ r) => String(r.join()).includes('Gavel V2')), 'and names the part');
    } finally { await clean(); }
    return 'ok';
  }, 240000);

  const OUTLINE = [[0, 0], [8, 0], [8, 6], [0, 6]];
  const ring = (/** @type {string} */ storey, height = 2.6) => OUTLINE.map((start, i) => ['create_wall', { storey, start, end: OUTLINE[(i + 1) % 4], height, thickness: 0.2, name: ['Sida S', 'Gavel O', 'Sida N', 'Gavel V'][i] }]);
  const gable = (/** @type {string} */ storey, more = {}) => ['create_roof', Object.assign({ storey, shape: 'gable', outline: [[-0.1, -0.1], [8.1, -0.1], [8.1, 6.1], [-0.1, 6.1]], pitch: 30, overhang: 0.4, thickness: 0.2, name: 'Tak' }, more)];

  test('open house: an AI that draws a roof, edits it or draws a wall under it is told which walls end below it, and extend_walls ends it (P-3067)', async (assert) => {
    await D.ensure(['ai', 'wall-tops']); const writer = D.require('ai/step-writer'); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('ingen modell');
    const call = async (/** @type {any[]} */ [tool, args]) => { const out = await writer.call(cs, tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out)); return out; };
    assert.equal((await call(['create_storeys_and_grid', { storeys: [{ name: 'Plan 1', elevation: 0 }, { name: 'Plan 2', elevation: 2.8 }], grid: null }])).next, undefined);
    for (const step of ring('Plan 1').concat(ring('Plan 2'))) assert.equal((await call(step)).next, undefined, 'no roof yet'); const refs = cs.ops.filter((/** @type {any} */ op) => op.tool === 'create_wall' && op.storey === 'Plan 2').map((/** @type {any} */ op) => op.ref);
    const roof = await call(gable('Plan 2')); assert.deepEqual(roof.next, { tool: 'extend_walls', args: { ids: [refs[1], refs[3]], to: roof.ref } }); assert.ok(roof.note.includes("'Gavel O'") && roof.note.includes("'Gavel V'") && !roof.note.includes('Sida'), roof.note);
    const lower = await call(['edit_element', { id: roof.ref, pitch: 20 }]); assert.deepEqual(lower.next, roof.next, 'the roof edited');
    assert.equal((await call(['edit_element', { id: refs[0], thickness: 0.3 }])).next, undefined, 'a wall\'s thickness says nothing');
    assert.equal((await call(['extend_walls', roof.next.args])).next, undefined); const again = await call(['edit_element', { id: roof.ref, pitch: 35 }]); assert.deepEqual([again.next.args.ids.map(String).sort(), again.next.args.to], [[refs[1], refs[3]].sort(), roof.ref], 'they were fitted to the roof as it was');
    // A wall drawn under the roof along its gable afterwards, and one inside.
    await call(['extend_walls', again.next.args]); const late = await call(['create_wall', { storey: 'Plan 2', start: [8, 1], end: [8, 5], height: 2.6, thickness: 0.2 }]); assert.deepEqual(late.next, { tool: 'extend_walls', args: { ids: [late.ref], to: roof.ref } });
    assert.equal((await call(['create_wall', { storey: 'Plan 2', start: [4, 0], end: [4, 6], height: 2.4, thickness: 0.1 }])).next, undefined, 'an inner wall is no gable');
    const hip = writeTools.create('valmat'); for (const [tool, args] of /** @type {any[]} */ (ring('Plan 1').concat([gable('Plan 1', { shape: 'hip' })]))) { const out = await writer.call(hip, tool, args); assert.deepEqual([out.ok, out.next], [true, undefined], 'a hipped roof has no gable'); }
    return 'ok';
  }, 60000);

  test('open house: a change set sent as a command tells of the walls once (P-3067)', async (assert) => {
    await D.ensure(['ai', 'wall-tops']); const { told } = D.require('data/roof-gaps'); const commands = D.require('data/commands');
    try {
      const ds = await take(D.require('tests/house-fixture').house({ rooms: false }).text, 'Hus'); const ask = async (/** @type {any[]} */ steps) => (await commands.run('check_model_changes', { dataset: ds.id, steps: JSON.stringify(steps.map(([tool, args]) => Object.assign({ tool }, args))), preview: false })).result;
      const far = (/** @type {any[]} */ steps) => steps.map(([tool, a]) => [tool, Object.assign({}, a, a.start ? { start: [a.start[0] + 20, a.start[1]], end: [a.end[0] + 20, a.end[1]] } : { outline: a.outline.map((/** @type {number[]} */ p) => [p[0] + 20, p[1]]) })]);
      const got = await ask(far([gable('Plan 2', { base: 2.6 })].concat(ring('Plan 2')))); assert.equal(got.wrong, 0, JSON.stringify(got.steps)); const next = got.steps.filter((/** @type {any} */ s) => s.next);
      assert.ok(next.length === 2 && next.every((/** @type {any} */ s) => s.next.tool === 'extend_walls' && s.next.args.to === got.steps[0].ref) && new Set(next.flatMap((/** @type {any} */ s) => s.next.args.ids)).size === 2, 'each gable once: ' + JSON.stringify(got.steps));
      const mended = await ask(far([gable('Plan 2', { base: 2.6 })].concat(ring('Plan 2'))).concat([['extend_walls', { ids: next.flatMap((/** @type {any} */ s) => s.next.args.ids), to: got.steps[0].ref }]])); assert.ok(mended.wrong === 0 && !mended.steps.some((/** @type {any} */ s) => s.next), JSON.stringify(mended.steps));
      // The house of the file has no pitched roof, so nothing is said of its walls.
      assert.equal(await told(ds.id, [{ tool: 'edit_element', id: 1, pitch: 3 }], { tool: 'edit_element', id: 1, pitch: 3 }), null);
    } finally { await clean(); }
    return 'ok';
  }, 120000);

  test('open house: a roof of a file is read from its slabs, whose ridge is no side of it (P-3067)', async (assert) => {
    await D.ensure(['ai', 'wall-tops']); const { ended, levels } = D.require('data/roof-gaps');
    // A plan as data/ifc-step reads it: two slabs that meet in the ridge at y 3.
    const slope = Math.tan(Math.PI / 6); const wall = (/** @type {number} */ id, /** @type {number[][]} */ pts) => ({ axis: { id, guid: 'w' + id, type: 'IfcWall', pts }, outline: { id, guid: 'w' + id, type: 'IfcWall', name: 'Vagg ' + id, rings: [pts.concat(pts.slice().reverse().map((p) => [p[0] + 0.1, p[1] + 0.1]))], top: 2.6 } });
    const list = OUTLINE.map((p, i) => wall(i + 1, [p, OUTLINE[(i + 1) % 4]])).concat([wall(5, [[0, 3], [8, 3]])]); const part = (/** @type {number} */ id, /** @type {number} */ a, /** @type {number} */ b, /** @type {number[]} */ under) => ({ id, guid: 's' + id, type: 'IfcSlab', name: '', rings: [[[-0.4, a], [8.4, a], [8.4, b], [-0.4, b]]], under });
    const plan = { id: 50, name: 'Plan 1', elevation: 0, axes: list.map((x) => x.axis), outlines: list.map((x) => x.outline).concat(/** @type {any[]} */ ([part(81, -0.4, 3, [0, slope, 2.6 + 0.1 * slope]), part(82, 3, 6.4, [0, -slope, 2.6 + 6.1 * slope])])), roofs: [{ id: 80, guid: 'tak', name: 'Tak', parts: [81, 's81', 82, 's82'] }] };
    const found = (/** @type {any[]} */ ops) => ended(levels([plan], ops), ops).map((/** @type {any} */ x) => [x.to, x.walls.map((/** @type {any} */ w) => w.id)]); assert.deepEqual(found([]), [[80, [2, 4]]], 'the gables, and not the wall under the ridge'); assert.deepEqual(found([{ tool: 'extend_walls', ids: ['w2', 4], to: 80 }]), []);
    // Edited, it is measured in its new form (P-3078): walls that reach the roof as it is are below it when it is made steeper or lifted, and those below it are not when it is laid flatter.
    const forms = D.require('data/roof-forms'); const at = Object.assign(plan.roofs[0], { shape: 'gable', at: [-0.1, -0.1] }); for (const x of plan.outlines) if (x.id > 80) Object.assign(x, { whole: 80 }).rings[0] = x.rings[0].map(([a, b]) => [a < 0 ? -0.5 : 8.5, b < 0 ? -0.5 : b > 6 ? 6.5 : b]);
    const form = forms.read(plan, at); assert.deepEqual([form.shape, form.outline.map((/** @type {number[]} */ p) => p.map((v) => Math.round(v * 100) / 100)), ...[form.overhang, form.pitch, form.base].map((v) => Math.round(v * 1000) / 1000)], ['gable', [[-0.1, -0.1], [8.1, -0.1], [8.1, 6.1], [-0.1, 6.1]], 0.4, 30, 2.6]);
    const edit = (/** @type {any} */ more) => Object.assign({ tool: 'edit_element', id: 80 }, more); const top = (/** @type {number} */ v) => { for (const x of plan.outlines) if (x.id === 2 || x.id === 4) x.top = v; }; const ridge = 2.6 + 3.1 * slope;
    top(ridge); assert.deepEqual([found([]), found([edit({ overhang: 0.6 })])], [[], []], 'walls up to the roof as it is'); assert.deepEqual(found([edit({ pitch: 40 })]), [[80, [2, 4]]], 'steeper'); assert.deepEqual(found([edit({ base: 3 })]), [[80, [1, 2, 3, 4]]], 'lifted off its walls'); assert.deepEqual(found([edit({ pitch: 40 }), edit({ id: 'tak', pitch: 30 })]), [], 'and back');
    assert.deepEqual(found([edit({ pitch: 40 }), { tool: 'extend_walls', ids: [2, 4], to: 80 }]), [], 'brought up after it'); top(2.6); assert.deepEqual(found([edit({ pitch: 2 })]), [], 'flatter: the gables are right again'); assert.deepEqual(found([edit({ pitches: [30, 30, 30, 30] })]), [], 'hipped: no gable left');
    assert.deepEqual([forms.edited(form, { lower_pitch: 60 }), found([edit({ pitch: 40, pitches: [40, 40, 40, 40] })]), found([{ tool: 'transform_elements', ids: [80], dx: 1 }])], [null, [], []], 'nothing is said of what the core refuses, or of a roof that is moved');
    for (const [shape, more] of /** @type {any[]} */ ([['hip', { pitch: 25 }], ['shed', { pitch: 12, direction: 270 }], ['gambrel', { pitch: 25, lower_pitch: 60, break: 1 }], ['mansard', { pitch: 20, lower_pitch: 65, break: 0.8 }], ['flat', { pitch: 0 }], ['hip', { pitches: [30, null, 45, null] }], ['gable', { pitch: 35, l: true }]])) {
      const outline = more.l ? [[1, 1], [11, 1], [11, 6], [6, 6], [6, 12], [1, 12]] : [[1, 1], [9, 1], [9, 7], [1, 7]]; const got = D.require('data/roof-faces').roofFaces(Object.assign({ shape, outline, overhang: 0.5 }, more), null); assert.ok(got, shape);
      const slabs = got.faces.map((/** @type {any} */ f, /** @type {number} */ i) => ({ id: 100 + i, guid: '', type: 'IfcSlab', rings: [f.ring], under: [f.plane.gx, f.plane.gy, f.plane.c + 2.5] })); const read = forms.read({ outlines: slabs }, { id: 99, shape, at: [1, 1], parts: slabs.map((/** @type {any} */ x) => x.id) });
      assert.ok(read && Math.abs(read.base - 2.5) < 1e-6 && Math.abs(read.overhang - 0.5) < 1e-6 && read.outline.length === outline.length, shape + ': ' + JSON.stringify(read)); const again = D.require('data/roof-faces').roofFaces(read, null); assert.equal(again.faces.length, got.faces.length, shape);
    }
    return 'ok';
  }, 60000);

  test('open house with Python: the walls Brister names go up to the roof with its step, and then it is closed (P-3068)', async (assert) => {
    let asked = false; try { asked = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { /* no address */ }
    if (!asked && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['kontrollera', 'engines', 'ai', 'draw']); const { bridge } = D.require('data/python-bridge'); await bridge.start(); const writeTools = D.require('ai/write-tools'); const design = D.require('analysis/design-checks'); const { mendOf } = D.require('analysis/defect-mends');
    const change = async (/** @type {string} */ id, /** @type {any[]} */ steps) => { const cs = writeTools.create(id); for (const [tool, args] of steps) { const out = writeTools.call(cs, tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out)); } const out = await D.require('data/ifc-ops').previewChangeset(id, writeTools.toModel(cs), { changesetId: cs.id }); assert.equal(Number(out.report.errors) || 0, 0, JSON.stringify(out.report.findings)); return out.bytes; };
    const count = (/** @type {any} */ r) => Object.fromEntries(['D11', 'D12'].map((id) => [id, r.checks.find((/** @type {any} */ c) => c.id === id).count]));
    try {
      const empty = await take((await bridge.runIfcNewModel('IFC4', { project: 'P', site: 'Tomten', building: 'Hus', storey: 'Plan 1', elevation: 0 }, { fileName: 'p.ifc' })).bytes, 'Prov tom');
      const open = await take(await change(empty.id, [...ring('Plan 1'), gable('Plan 1', { base: 2.6 }), ['create_spaces', { storey: 'Plan 1', rooms: [{ at: [4, 3], index: null, name: 'Rum', long_name: null, number: null, room_type: null }], height: 2.4 }]]), 'Oppet');
      const before = await design.run(open.id); assert.deepEqual(count(before), { D11: 2, D12: 1 }); const mend = mendOf('design', before.checks.find((/** @type {any} */ c) => c.id === 'D11')); assert.ok(mend && mend.steps.length === 1 && mend.steps[0].args.ids.length === 2, JSON.stringify(mend));
      const room = before.checks.find((/** @type {any} */ c) => c.id === 'D12').ids; const shut = await take(await change(open.id, [[mend.steps[0].tool, mend.steps[0].args], ['create_coverings', { ids: room, predefined_type: 'CEILING', thickness: 0.013 }]]), 'Stangt');
      assert.deepEqual(count(await design.run(shut.id)), { D11: 0, D12: 0 });
      // With an attic floor on its walls the gables above it are walls of their own (P-3077).
      const attic = await take(await change(empty.id, [['create_storeys_and_grid', { storeys: [{ name: 'Vind', elevation: 2.8 }], grid: null }], ...ring('Plan 1', 2.55), ['create_slab', { storey: 'Vind', outline: [[-0.1, -0.1], [8.1, -0.1], [8.1, 6.1], [-0.1, 6.1]], thickness: 0.25, name: 'Vindsbjalklag' }], gable('Vind', { base: -0.1 }), ['create_spaces', { storey: 'Plan 1', rooms: [{ at: [4, 3], index: null, name: 'Rum', long_name: null, number: null, room_type: null }], height: 2.5 }]]), 'Vind');
      const over = (await design.run(attic.id)).checks.find((/** @type {any} */ c) => c.id === 'D11'); assert.deepEqual(over.found.map((/** @type {any} */ x) => x.detail), ['above', 'above'], JSON.stringify(over.found)); const walls = mendOf('design', over); assert.ok(walls && walls.steps.length === 4, JSON.stringify(walls));
      const closed = await take(await change(attic.id, walls.steps.map((/** @type {any} */ s) => [s.tool, s.args])), 'Vind stangd'); assert.equal(count(await design.run(closed.id)).D11, 0, 'closed by the ready steps');
    } finally { await clean(); }
    return 'ok';
  }, 600000);
})();
