// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The checks of Kontrollera as commands (P-2783, F819 a; data/check-register, data/check-answer, data/check-runs): every post has what
 * runs it, the addresses take their arguments and refuse others, the answer has the card's rows, and what was not tried never reads as
 * "no findings". Made-up models only; every answer is compared with the register.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); commands.setStrict(true);
  const datasets = D.require('data/datasets'); const register = D.require('data/check-register');
  const read = (/** @type {string|ArrayBuffer} */ text, /** @type {string} */ name, more = {}) => D.ensure(['import'], () => D.require('io/import').run(new File([text], name), more, null, name.replace(/\.\w+$/, '')));
  /** Runs an address and holds the answer to what it says of itself. */
  async function ask(assert, address, ds, args = {}, options = {}) {
    const got = await commands.run(address, Object.assign({ dataset: ds.id }, args), options); assert.ok(got.ok, `${address}: ${got.error}`); const r = got.result; const states = new Set((r.checks || []).map((c) => c.status));
    const found = ['fail', 'warn', 'info'].some((s) => states.has(s));
    if (r.checks) assert.equal(r.status, found ? 'findings' : !states.has('pass') ? 'untried' : r.untried.length ? 'partly' : 'none', `${address}: the status is of what was tried`);
    if (r.checks) assert.ok(['unread', 'off'].every((s) => !states.has(s)) || r.untried.length, `${address}: a check left untried is told`);
    for (const u of r.untried) assert.ok(u.reason && !/^(\w+\.)+\w+$|undefined|\{\w+\}/.test(u.reason), `${address}: the reason in words: ${u.reason}`);
    for (const s of [r.summary, ...r.notes, ...(r.checks || []).map((c) => c.title)]) assert.ok(!/^[a-z]\w*(\.\w+)+$|undefined|\{\w+\}/.test(s), `${address}: ${s}`);
    for (const row of r.rows) assert.equal(row.length, r.columns.length, address);
    return r;
  }

  test('check commands: every post has what runs it, and its arguments are what the module takes (P-2783)', async (assert) => {
    const runs = await D.ensure(['kontrollera', 'analysera'], () => D.require('data/check-runs').RUNS);
    assert.deepEqual(register.of('check').map((e) => e.address.slice(6)).sort(), Object.keys(runs).sort(), 'the register and the runners');
    const of = (name, arg) => register.entry(name).parameters.properties[arg].enum;
    assert.deepEqual([of('check.clearance', 'kind'), of('check.sight', 'kind'), of('check.sight', 'kind').length > 3], [D.require('analysis/line-clearance').KINDS, D.require('analysis/line-sight').KINDS, true]);
    assert.deepEqual(of('check.line_check', 'speed'), D.require('data/road-rules').SPEEDS);
    for (const e of register.ENTRIES) assert.equal(commands.check(e.parameters, e.example).join(), '', e.address + ': the example fits');
    const all = await commands.run('list_checks', { dataset: null }); assert.ok(all.ok && all.result.checks.some((c) => c.address === 'check.health' && c.for === 'model'), JSON.stringify(all).slice(0, 300));
    const same = await commands.run('list_operations', { group: 'check' }); assert.deepEqual(same.result.operations.map((o) => o.address), all.result.checks.map((c) => c.address), 'list_operations knows them too');
    for (const e of register.ENTRIES) assert.ok(register.called(e.address, e.address.split('.')[0]) !== e.address, e.address + ' has its name in the app');
    const told = await commands.run('describe_operation', { operation: 'check.rooms' }); assert.ok(told.ok && told.result.parameters.properties.least && told.result.writes === false, JSON.stringify(told));
    return `${register.of('check').length} checks`;
  });

  test('check commands: a house is tried by its cards\' checks, and what is not tried never reads as no findings (P-2783)', async (assert) => {
    const made = /** @type {string[]} */ ([]);
    try {
      const { text } = D.require('tests/house-fixture').house(); const ds = await read(text, 'Hus.ifc'); made.push(ds.id); const before = (await datasets.get(ds.id)).updatedAt;
      const health = await ask(assert, 'check.health', ds); const own = await D.require('analysis/model-health').run(ds.id);
      assert.deepEqual(health.checks.map((c) => [c.id, c.status, c.count]), own.checks.map((c) => [c.id, c.status, c.count]), 'the card\'s own answer');
      assert.equal(health.total, own.checks.filter((c) => ['fail', 'info'].includes(c.status)).reduce((n, c) => n + c.count, 0));
      const cut = await ask(assert, 'check.health', ds, { limit: 1 }); if (health.total > 1) assert.ok(cut.rows.length === 1 && cut.truncated && cut.total === health.total, 'limit cuts the rows and says so');
      const rooms = await ask(assert, 'check.rooms', ds); assert.ok(rooms.untried.some((u) => u.checks.includes('R08') && u.why === 'off') && rooms.status !== 'none', JSON.stringify(rooms.untried));
      const least = await ask(assert, 'check.rooms', ds, { least: 1000 }); assert.ok(least.status === 'findings' && least.rows.some((r) => r[0] === 'R08') && !least.untried.some((u) => u.checks.includes('R08')), JSON.stringify(least.checks));
      const design = await ask(assert, 'check.design', ds, { guard: 1.9 }); const as = await D.require('analysis/design-checks').run(ds.id, { guard: 1.9 }); assert.deepEqual(design.checks.map((c) => c.count), as.checks.map((c) => c.count), 'the argument reaches the check');
      for (const name of ['furniture', 'import', 'logcheck']) await ask(assert, 'check.' + name, ds);
      // A house without pipes, a line or a terrain has nothing to try: that is no "none".
      for (const name of ['network', 'road_delivery', 'line_report', 'road_parts', 'line_check', 'buried', 'terrain', 'clearance', 'sight']) { const r = await ask(assert, 'check.' + name, ds); assert.deepEqual([r.status, r.untried[0].why, r.rows.length], ['untried', 'absent', 0], name); }
      const python = D.require('data/python-bridge').bridge; const state = python.state;
      if (state !== 'ready' && state !== 'busy') { const r = await ask(assert, 'check.suspects', ds); assert.deepEqual([r.status, r.untried[0].why, python.state], ['untried', 'python', state], 'a read from outside starts no Python'); }
      for (const [name, args, word] of /** @type {any[]} */ ([['check.rooms', { most: 3 }, /most/], ['check.rooms', { least: 'sju' }, /least/], ['check.nowhere', {}, /nowhere/], ['check.cant', {}, /speed/], ['check.network', { fall: 10 }, /source/], ['check.cloud', { cloud: 'Ingen' }, /Ingen/]])) {
        const no = await commands.run(name, Object.assign({ dataset: ds.id }, args)); assert.ok(!no.ok && word.test(no.error), `${name} ${JSON.stringify(args)}: ${no.error}`);
      }
      const table = await datasets.create({ name: 'Kontrollprov tabell', columns: [{ name: 'a', type: 'text' }], rows: [['x']] }); made.push(table.id); const kind = await commands.run('run_check', { dataset: table.id, check: 'health', arguments: null, limit: null }); assert.ok(!kind.ok && /model/.test(kind.error), kind.error);
      assert.equal((await datasets.get(ds.id)).updatedAt, before, 'nothing changed the model'); return `${health.total} findings, ${rooms.untried.length} untried of the rooms`;
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  });

  test('check commands: a road, a track, pipes and points are tried with the arguments given (P-2783)', async (assert) => {
    const made = /** @type {string[]} */ ([]); const keep = (/** @type {any} */ ds) => { made.push(ds.id); return ds; };
    try {
      const road = keep(await read(D.require('tests/fixtures/road-fixture').text(1), 'Provväg.ifc')); const { lines } = await D.require('analysis/line-clearance').linesOf(road.id);
      for (const [name, args] of /** @type {any[]} */ ([['road_delivery', {}], ['line_report', { gap: 2 }], ['line_check', { speed: 80 }], ['terrain', { spike: 0.5 }], ['clearance', { line: lines[0].name, kind: 'own', need: 5 }], ['sight', { kind: 'bus', speed: 60, line: lines[0].key }]])) {
        const r = await ask(assert, 'check.' + name, road, args); assert.ok(r.checks.length && r.summary, name + ': ' + JSON.stringify(r).slice(0, 200));
      }
      const delivery = await ask(assert, 'check.road_delivery', road); assert.ok(delivery.untried.some((u) => u.checks.includes('D08')), 'no IDS chosen is told');
      const m = D.require('tests/fixtures/small-ifc').start({ name: 'del.ifc' }); const whole = m.add(`IFCROAD('${m.G()}',$,'Vägen',$,$,#${m.place()},$,$,.ELEMENT.,.NOTDEFINED.)`); m.aggregate(m.site, [whole]);
      m.aggregate(whole, [m.add(`IFCROADPART('${m.G()}',$,'Körbanan',$,$,#${m.place()},$,$,.ELEMENT.,.LONGITUDINAL.,.CARRIAGEWAY.)`)]);
      const parts = keep(await read(m.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))"), 'Vägdelar.ifc')); const facts = await ask(assert, 'check.road_parts', parts); assert.ok(facts.rows.length === 2 && facts.status === 'findings', JSON.stringify(facts).slice(0, 400));
      const lost = await commands.run('check.clearance', { dataset: road.id, line: 'Ingen linje' }); assert.ok(!lost.ok && /Ingen linje/.test(lost.error), lost.error);
      const track = keep(await read(D.require('tests/fixtures/track-fixture').text, 'Provspår.ifc')); const cant = await ask(assert, 'check.cant', track, { speed: 160 }); assert.ok(cant.total > 0 && cant.columns.length === 10, JSON.stringify(cant.columns));
      // The points of the road, 5 mm up: a table for the line, a file of points for the elements.
      const pts = keep(await datasets.create({ name: 'Provpunkter', columns: ['Punkt', 'X_koordinat (m)', 'Y_koordinat (m)', 'Höjd'].map((name, i) => ({ name, type: i ? 'number' : 'text' })), rows: Array.from({ length: 60 }, (_x, i) => ['P' + i, -3 + i * 0.6, -4, 0]) }));
      const off = await commands.run('check.linedev', { dataset: road.id, cloud: 'Provpunkter', reach: 3000, few: 1 }); assert.ok(off.ok ? off.result.columns.length > 3 : /\S/.test(off.error), 'the points are found by their name'); assert.ok(off.ok || !/Provpunkter/.test(off.error), off.error);
      assert.ok(pts.id); return `${cant.total} measures`;
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  });
})();
