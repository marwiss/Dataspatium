// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the road markings by the rules (P-2173): the symbols reckoned from the figures' measures, a surface with a hole, a marking
 * carried over to a line that was changed, and Vägmarkering with the rules' lines and symbols. Made-up roads, nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (/** @type {number} */ a, /** @type {number} */ b, d = 1e-3) => Math.abs(a - b) <= d;
  const ready = () => D.ensure(['ai', 'bearbeta', 'step'], () => null);
  const marking = () => D.require('data/rulesets').of('se-road-vgu2').values.marking;
  const area = (/** @type {number[][]} */ r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  const straight = { length: 100, at: (/** @type {number} */ d) => ({ x: d, y: 0, z: 0 }) };
  /** An arc to the left of a radius, rising. @param {number} r @param {number} [rise] */
  const arc = (r, rise = 0) => ({ length: 100, at: (/** @type {number} */ d) => ({ x: r * Math.sin(d / r), y: r - r * Math.cos(d / r), z: d * rise }) });
  /** A flat road from -4 to 4 m over 100 m, with a hole 10–12 m along it and from -1 to 1 m across when asked. @param {boolean} holed */
  function road(holed) {
    const xs = [0, 10, 12, 100]; const ys = [-4, -1, 1, 4]; const out = /** @type {number[]} */ ([]);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { if (holed && i === 1 && j === 1) continue; const [a, b, c, d] = [[xs[i], ys[j], 0], [xs[i + 1], ys[j], 0], [xs[i + 1], ys[j + 1], 0], [xs[i], ys[j + 1], 0]]; out.push(...a, ...b, ...c, ...a, ...c, ...d); }
    return out;
  }

  test('road symbols: the outlines are reckoned from the measures of the figures, both ways round and across the road (P-2173)', async (assert) => {
    await ready(); const Y = D.require('data/road-symbols'); const M = marking(); const of = (/** @type {string} */ id, /** @type {any} */ o) => Y.drawn(M, id, o);
    assert.equal(D.require('data/rulesets').of('se-road-vgu1').values.marking, M, 'the same figures in both editions');
    // The areas as worked out by hand from the figures' numbers.
    for (const [id, m2, long] of /** @type {any[]} */ ([['ahead5', 1.4, 5], ['ahead75', 1.9, 7.5], ['turn5', 1.595, 5], ['turn75', 2.145, 7.5]])) { const [ring] = of(id)[0]; assert.ok(near(area(ring), m2) && near(Math.max(...ring.map((/** @type {number[]} */ p) => p[1])), long), id + ' ' + area(ring)); }
    const foot = (/** @type {'LEFT'|'RIGHT'} */ side) => of('turn5', { side })[0][0].filter((/** @type {number[]} */ p) => near(p[1], 0)).map((/** @type {number[]} */ p) => p[0]).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b); const [l, r] = [foot('LEFT'), foot('RIGHT')]; assert.ok(l.length === 2 && l[0] > 0 && r[1] < 0 && near(l[0], -r[1]) && near(l[1], -r[0]), 'the left one is the right one mirrored, in the middle: ' + JSON.stringify([l, r]));
    // The change of lane: 2.0 m head, 1.5 m base, the corners where the angle of 70 gon puts them.
    const change = of('change75')[0][0]; for (const [x, y] of [[-0.6, 0], [-0.419, 5.5], [0.6, 7.5], [0.262, 4.163]]) assert.ok(change.some((/** @type {number[]} */ p) => near(p[0], x, 0.002) && near(p[1], y, 0.002)), `${x}, ${y}: ${JSON.stringify(change)}`);
    const [outer, inner] = of('yield3')[0]; assert.deepEqual(outer, [[0, 0], [1, 3], [-1, 3]], 'its point to the driver'); assert.ok(near(3 - inner[1][1], 0.5) && near(inner[0][1] / Math.sqrt(10), 0.1), 'filled 0.5 m, sides 0.10 m wide');
    assert.deepEqual([of('giveway', { span: 3.5 }).length, of('crossing', { span: 3.5, length: 2.5 }).length, of('giveway', { span: 0.4 }).length], [4, 4, 0]);
    assert.deepEqual(of('crossing', { span: 3.5, length: 2.5 })[0][0], [[-1.75, 0], [-1.25, 0], [-1.25, 2.5], [-1.75, 2.5]]);
    // Laid 2 m to the left of a line at 20 m, and for those who drive against it.
    const at = (/** @type {boolean} */ against) => Y.placed(straight, 20, 2, against, of('ahead5'))[0][0].find((/** @type {number[]} */ p) => near(Math.abs(p[0] - 20), 5)); assert.deepEqual([at(false), at(true)].map((p) => p && p.map((v) => Math.round(v * 1000) / 1000)), [[25, 2], [15, 2]]);
    for (const x of M.lines) for (const line of Object.values(x.lines)) assert.ok(line.length === 3 && line[0] >= 0.1 && (line === x.lines.warning || !line[1] === !line[2]) && /K2376(69|75)/.test(x.rule), x.road);
    // Every line of the table bound to its number: whole ones are M8, along the edge as well (TSFS 2010:171 2 kap. 20 §).
    const numbers = Object.fromEntries(M.lines.map((/** @type {any} */ x) => [x.road, Object.entries(x.lines).map(([k, line]) => `${k} ${line[1] ? 'dashed' : 'whole'} ${Y.numberOf(k, line)}`).join(', ')]));
    const dashed = 'edge dashed M2, centre dashed M1, ramp dashed M1, warning dashed M3'; assert.deepEqual(numbers, { motorway: 'edge whole M8, lane dashed M1, ramp dashed M1', divided: 'edgeLeft whole M8, edgeRight whole M8, lane dashed M1, ramp dashed M1', rural: dashed, ruralQuiet: dashed, urbanFast: dashed, urbanSlow: dashed });
    // The warning line has its dash and its width from the regulation and no gap, for none of the rules says one.
    assert.deepEqual(M.lines.filter((/** @type {any} */ x) => x.lines.warning).map((/** @type {any} */ x) => [x.road, ...x.lines.warning, x.rules.warning.split(',')[0]]), [['rural', 0.15, 9, null], ['ruralQuiet', 0.1, 9, null], ['urbanFast', 0.1, 9, null], ['urbanSlow', 0.1, 9, null]].map((x) => [...x, 'TSFS 2010:171 2 kap. 8 §']));
    // Rows: 20 and 25 m between the arrows of lanes; before a lane ends 20, 40, 60 and 25, 50, 75, 100 m, the first with its point there.
    assert.deepEqual([Y.rowOf(M, 'ahead5', { count: 3 }), Y.rowOf(M, 'turn75', { count: 2 }), Y.rowOf(M, 'turn75', {}), Y.rowOf(M, 'change75', { speed: '70' }), Y.rowOf(M, 'change75', { speed: '90' }).at, Y.rowOf(M, 'change75', {}).at, Y.rowOf(M, 'yield3', { count: 3 }).at],
      [{ at: [0, 20, 40], rule: 'K237770' }, { at: [0, 25], rule: 'K237770' }, { at: [0], rule: '' }, { at: [7.5, 27.5, 67.5, 127.5], rule: 'K237776' }, [7.5, 32.5, 82.5, 157.5, 257.5], [7.5], [0]]);
    assert.equal(M.symbols.stopline.rule, 'TSFS 2010:171 3 kap. 4 §', 'where its width is said');
    return 'ok';
  });

  test('road symbols: a hole in the surface is left unpainted along a line and in an area, and a symbol\'s own opening too (P-2173)', async (assert) => {
    await ready(); const R = D.require('data/road-marking'); const on = (/** @type {boolean} */ holed) => { const mesh = R.meshOf(road(holed)); const height = D.require('data/road-masses').groundOf([mesh]); return { height, ground: R.groundFrom(mesh, height) }; };
    const whole = on(false); const holed = on(true); assert.deepEqual([whole.ground.holes.length, holed.ground.holes.length, holed.ground.height(11, 0), holed.ground.height(11, 5)], [0, 1, 0, null]);
    const paint = (/** @type {any} */ g) => R.alongLine(straight, { from: 5, to: 20, width: 0.2, dash: null, gap: null, left: () => 0 }, g.height, 5000, g.ground);
    const [a, b] = [paint(whole), paint(holed)]; assert.ok(near(a.area, 3, 0.01) && near(b.area, 2.6, 0.01) && near(b.length, 13, 0.02), JSON.stringify([a.area, b.area, b.length]));
    assert.ok(b.faces.every((/** @type {number[][]} */ f) => { const x = f.reduce((s, p) => s + p[0], 0) / f.length; return x <= 10.001 || x >= 11.999; }), 'nothing over the hole');
    const box = [[9, -2], [13, -2], [13, 2], [9, 2]]; assert.ok(near(holed.ground.lay([[box]]).area, 12, 0.01), 'less the hole'); assert.equal(holed.ground.lay([[[[9, 3], [13, 3], [13, 5], [9, 5]]]]).error, 'outside', 'beside the road is still refused');
    const Y = D.require('data/road-symbols'); const yields = Y.drawn(marking(), 'yield3'); const laid = whole.ground.lay(Y.placed(straight, 30, 0, false, yields)); assert.ok(near(laid.area, area(yields[0][0]) - area(yields[0][1]), 0.005), String(laid.area));
    assert.equal(whole.ground.lay(Y.placed(straight, 30, 0, false, Y.drawn(marking(), 'turn5'))).faces.length, 1, 'an arrow on a flat road is one face');
    return 'ok';
  });

  test('road symbols: a marking keeps its place along a line that is changed, divided where the new line bends, and a symbol keeps its shape (P-2173)', async (assert) => {
    await ready(); const R = D.require('data/road-marking'); const [was, now] = [straight, arc(80, 0.02)];
    const line = [[[10, 1.9, 0.05], [40, 1.9, 0.05], [40, 2.1, 0.05], [10, 2.1, 0.05]]]; const got = /** @type {any} */ (R.follow(line, was, now));
    assert.ok(got.faces.length > 4 && near(got.area, 30 * (80 - 2) / 80 * 0.2, 0.02), JSON.stringify([got.faces.length, got.area]));
    for (const [x, y, z] of got.faces.flat()) { const r = Math.hypot(x, y - 80); const d = 80 * Math.atan2(x, 80 - y); assert.ok(near(r, r > 78 ? 78.1 : 77.9, 0.006) && near(z, d * 0.02 + 0.05, 0.002) && d > 9.99 && d < 40.01, [x, y, z].join()); }
    const back = /** @type {any} */ (R.follow(got.faces, now, was)); for (const [x, y, z] of back.faces.flat()) assert.ok((near(y, 1.9, 0.008) || near(y, 2.1, 0.008)) && near(z, 0.05, 0.002) && x > 9.98 && x < 40.02, 'and back: ' + [x, y, z].join());
    const arrow = [[[20, -2, 0], [25, -2, 0], [25, -1, 0], [20, -1, 0]]]; const flat = /** @type {any} */ (R.follow(arrow, was, arc(80), true)); assert.ok(flat.faces.length === 1 && near(flat.area, 5, 0.001), JSON.stringify(flat));
    assert.deepEqual(R.follow(line, was, Object.assign({}, straight, { length: 30 })), { error: 'beyond', at: 40 }, 'the line became shorter than the marking lies');
    return 'ok';
  });

  test('road symbols: Vägmarkering takes the rules\' measures with their requirement and sets a symbol where the line is clicked (P-2173)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const w = D.require('ai/write-tools'); const cs = w.create('roadsymbol'); const { h } = D.require('ui/base');
    const LINE = { name: 'Väg 1', description: null, start: [0, 0], direction: 0, horizontal: [{ type: 'line', length: 100, start_radius: null, end_radius: null }], start_height: 0, vertical: [{ type: 'gradient', length: 100, start_gradient: 0, end_gradient: 0 }], start_station: null, cant: [], rail_head_distance: null };
    const made = w.call(cs, 'create_alignment', LINE); assert.ok(!made.error, made.error);
    const s = /** @type {any} */ ({ tool: 'roadmark', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const none = () => document.createElement('span'); const corners = road(true);
    const add = (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); if (out.error) s.error = out.error; return !out.error; };
    const addAll = (/** @type {any[]} */ list) => { const refs = /** @type {any[]} */ ([]); return list.every((x) => { const ok = add(x.tool, typeof x.args === 'function' ? x.args(refs) : x.args); if (ok) refs.push(cs.ops[cs.ops.length - 1].ref); return ok; }); };
    const options = /** @type {any} */ ({ schema: () => 'IFC4X3_ADD2', ops: () => cs.ops, marked: () => [7], volume: async () => corners });
    const { roadmark: tool, state } = D.require('ui/bearbeta/line-tools').create({ s, options, add, addAll, storeyArg: () => null, render() {}, toModel: (/** @type {number[]} */ p) => p, fromModel: (/** @type {number[]} */ p) => p, num: none, optionalNumber: none, textField: none });
    const o = state.roadmark; const fields = () => h('div', null, tool.fields()); const text = () => fields().textContent || ''; const pick = (/** @type {string} */ key, /** @type {string} */ value) => { const el = /** @type {any} */ (fields().querySelector(`[data-model-tools-build="roadmark.${key}"]`)); assert.ok(el, key); el.value = value; el.dispatchEvent(new Event('change')); };
    fields(); await new Promise((r) => { setTimeout(r, 40); });
    assert.ok(text().includes(t('model.edit.roadmark.holes', { n: 1 })), text());
    // The kinds of road have a row to themselves in the panel, and each is short enough to be read whole at its width.
    const dock = h('div', { class: 'dm-model-tool-dock', style: 'width:300px' }, h('div', { class: 'dm-model-tool-fields' }, tool.fields())); document.body.append(dock);
    try {
      await new Promise((r) => { setTimeout(r, 40); }); const long = /** @type {any} */ (dock.querySelector('[data-model-tools-build="roadmark.road"]')); const grid = /** @type {any} */ (dock.querySelector('.dm-model-tool-fields')); const box = long.getBoundingClientRect();
      assert.ok(long.hasAttribute('data-long') && box.width > 0.9 * grid.clientWidth - 20, `${box.width} of ${grid.clientWidth}`);
      const select = long.querySelector('select'); const style = getComputedStyle(select); const ink = /** @type {any} */ (document.createElement('canvas').getContext('2d')); ink.font = `${style.fontSize} ${style.fontFamily}`; const wide = Math.max(...Array.from(select.options, (/** @type {any} */ x) => ink.measureText(x.textContent).width));
      assert.ok(wide < select.clientWidth - 30, `${wide} in ${select.clientWidth}`);
    } finally { dock.remove(); }
    // The rules' measures in the fields; once changed they are one's own.
    pick('road', 'rural'); assert.deepEqual([o.painted, o.width, o.dash, o.gap], ['edge', 0.15, '1', '2']); assert.ok(/TRVINFRA-00396.*K237669/.test(text()), text());
    pick('painted', 'centre'); assert.deepEqual([o.width, o.dash, o.gap], [0.15, '3', '9']); const props = () => cs.ops.filter((/** @type {any} */ x) => x.tool === 'set_properties').pop().properties.DiagramNumber;
    tool.place([20, 0]); tool.place([44, 0]); let op = cs.ops.find((/** @type {any} */ x) => x.tool === 'create_surface_feature'); assert.equal(s.error, ''); assert.deepEqual([op.name, op.length, /K237669/.test(op.description)], [t('model.edit.roadmark.painted.centre'), 6, true]); assert.deepEqual(props(), 'M1');
    o.width = 0.2; assert.ok(!/K237669/.test(text()), 'own measures name no rule');
    // The whole edge line of a motorway is M8 in the model.
    pick('road', 'motorway'); pick('painted', 'edge'); assert.deepEqual([o.width, o.dash, o.gap], [0.3, '', '']); tool.place([50, 0]); tool.place([60, 0]); assert.deepEqual([s.error, props()], ['', 'M8']);
    // The warning line leaves the gap to the one who paints, says so, and keeps its source once it is given.
    pick('road', 'rural'); pick('painted', 'warning'); assert.deepEqual([o.width, o.dash, o.gap], [0.15, '9', '']); assert.ok(text().includes(t('model.edit.roadmark.nogap')) && /TSFS 2010:171 2 kap. 8 §/.test(text()), text());
    tool.place([10, 0]); tool.place([20, 0]); assert.equal(s.error, t('model.edit.roadmark.wrong.dashes')); tool.leave(); s.error = ''; o.gap = '3'; assert.ok(!text().includes(t('model.edit.roadmark.nogap')) && /2 kap. 8 §/.test(text())); tool.place([30, 0]); tool.place([54, 0]); assert.deepEqual([s.error, props()], ['', 'M3']);
    // An area closed to traffic, corner by corner, one marking of its own kind.
    let m = cs.ops.length; o.way = 'hatched'; o.areafor = 'town'; assert.ok(/K237725/.test(text()), text()); for (const p of [[60, -3], [80, -3], [80, 0]]) tool.place(p); s.hover = [60, 0]; assert.ok(tool.sketch().length > 5, 'seen before it is set'); tool.place([60, 0]); tool.end();
    assert.deepEqual([s.error, cs.ops[m].kind, cs.ops[m].name, props()], ['', 'HATCHMARKING', t('model.edit.roadmark.kind.HATCHMARKING'), 'M9']); assert.ok(cs.ops[m].faces.length > 8 && /K237725/.test(cs.ops[m].description));
    // Three arrows in a row, 20 m apart back from the first, each a marking of its own; and none where the line is too short.
    Object.assign(o, { way: 'symbol', symbol: 'ahead5', count: 3, left: 0 }); m = cs.ops.length; tool.place([60, 0]); const row = cs.ops.slice(m).filter((/** @type {any} */ x) => x.tool === 'create_surface_feature'); assert.deepEqual([s.error, row.map((/** @type {any} */ x) => Math.round(Math.min(...x.faces.flat().map((/** @type {number[]} */ p) => p[0]))))], ['', [60, 40, 20]]);
    assert.ok(/K237772, K237770/.test(row[0].description), row[0].description); assert.deepEqual([cs.ops[cs.ops.length - 1].ids.length, props()], [3, 'M19']); tool.place([30, 0]); assert.equal(s.error, t('model.edit.roadmark.wrong.row')); s.error = '';
    Object.assign(o, { symbol: 'change75', speed: '' }); assert.ok(text().includes(t('model.edit.roadmark.nofigure'))); m = cs.ops.length; tool.place([90, 0]); assert.equal(Math.round(Math.max(...cs.ops[m].faces.flat().map((/** @type {number[]} */ p) => p[0])) * 100), 9000, 'its point where the line of the lane ends'); o.count = 1;
    // A symbol where the line is clicked, 2 m to the right, seen before it is set.
    Object.assign(o, { way: 'symbol', symbol: 'turn5', side: 'RIGHT', left: -2 }); assert.ok(/K237772/.test(text())); s.hover = [50, 0]; assert.equal(tool.sketch().length, 3); let n = cs.ops.length; tool.place([50, 0]);
    op = cs.ops[n]; assert.deepEqual([s.error, op.kind, op.name, op.faces.length, op.length], ['', 'SYMBOLMARKING', t('model.edit.roadmark.symbol.turn5'), 1, null]); assert.ok(op.faces[0].every((/** @type {number[]} */ p) => p[0] > 49.99 && p[0] < 55.01 && near(p[1], -2, 0.51)), JSON.stringify(op.faces[0])); assert.deepEqual(props(), 'M19');
    Object.assign(o, { symbol: 'giveway', span: 3.5 }); n = cs.ops.length; tool.place([70, 0]); assert.deepEqual([s.error, cs.ops[n].kind, cs.ops[n].faces.length], ['', 'PAVEMENTSURFACEMARKING', 4]);
    o.span = 0.3; tool.place([80, 0]); assert.equal(s.error, t('model.edit.roadmark.wrong.room')); o.span = 9; s.error = ''; o.symbol = 'stopline'; tool.place([80, 0]); assert.equal(s.error, t('model.edit.roadmark.wrong.outside'));
    // After a step that changes a line the surface is no longer where it was read.
    s.error = ''; o.span = 3.5; assert.ok(!w.call(cs, 'edit_alignment', { id: cs.ops[0].ref, start: [0, 1] }).error); tool.place([80, 1]); assert.equal(s.error, t('model.edit.roadmark.linemoved'));
    return 'ok';
  }, 60000);
})();
