// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the rule library (PLAN 28 step 7, P5; data/rule-library, ui/kinds/rules-card): the rules with their sections, the
 * measures tried against them (fail, to judge, unknown, met), the section's text in force fetched through api/bfs from a virtual
 * service, the warning when a rule's words no longer stand in its section, and the card; with the real Pyodide (`?python=1` or cached
 * components) the wheel measures a model with a door, a ramp and a stair with handrails on both sides made by ifc-model-ops. The stairs
 * are tried against BFS 2024:9 only where it has numbers, with no rule for the rise or going.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const library = D.require('data/rule-library');
  const BASE = 'dataspatium-asset://tests/rulebfs';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(20); }
  }
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  /** The section the virtual service answers with; a test changes its wording. */
  const served = { text: 'En ramp, som är till för att uppfylla kraven enligt 1 § och 2 § andra stycket, ska luta&nbsp;högst 1:12. Ett vilplan ska vara utformat med hänsyn till användningen.', calls: [] };
  D.net.virtual('tests/rulebfs/', (url) => {
    const u = new URL(url);
    const path = String(url).slice(BASE.length).split('?')[0];
    served.calls.push(path + (u.searchParams.get('paragraf') ? '#' + u.searchParams.get('paragraf') : ''));
    const ok = (data) => Promise.resolve({ kind: 'text', data: JSON.stringify(data) });
    if (path === '/forfattningar/BFS2024-12') return ok({ id: 'BFS2024-12', forfattning: 'BFS 2024:12', typ: 'grundforfattning', ikraft: '2025-07-01', apiUppdaterat: Date.UTC(2024, 10, 22), dokumentlank: 'https://rinfo.boverket.se/BFS2024-12/pdf/BFS2024-12.pdf' });
    if (path === '/forfattningar/BFS2024-12/innehall') {
      return ok({ kategori: 'rubrik', egenskaper: { paragraf: 'regler', rubrik: 'Regler' }, underavsnitt: [{ kategori: 'rubrik', egenskaper: { paragraf: '2', rubrik: '2 kap. Utformningskrav vid uppförande av nya byggnader', niva: 1 }, underavsnitt: [{ kategori: 'rubrik', egenskaper: { rubrik: 'Kommunikationsutrymmen', niva: 2 }, underavsnitt: [{ kategori: 'rubrik', egenskaper: { paragraf: '2-4', rubrik: '4 §', niva: 5 }, underavsnitt: [
        { kategori: 'foreskrift', block: [{ typ: 'text', format: 'html', data: served.text }] }] }] }] }] });
    }
    return Promise.resolve({ kind: 'text', data: '{"message":"Not Found"}', status: 404 });
  });
  async function withBfs(fn) {
    const bfs = D.require('api/bfs');
    const preset = await D.require('api/connectors').get(bfs.CONNECTOR);
    bfs.setConnector(Object.assign({}, preset, { id: 'test-rulebfs', baseUrl: BASE }));
    try { return await fn(); } finally { bfs.setConnector(null); }
  }
  const MEASURES = {
    ramps: [{ guid: 'R-ok', label: '#1 IfcRampFlight', slope: 0.083333, clear_width: 1.3 }, { guid: 'R-steep', label: '#2 IfcRampFlight', slope: 0.1, clear_width: 1.2 }, { guid: 'R-none', label: '#3 IfcRampFlight', slope: null, clear_width: null }],
    doors: [{ guid: 'D-narrow', label: '#4 IfcDoor', width: 0.7, height: 2.1 }, { guid: 'D-judge', label: '#5 IfcDoor', width: 0.85, height: 2.05 }, { guid: 'D-ok', label: '#6 IfcDoor', width: 1, height: 1.95 }],
    buildings: [{ guid: 'B-low', label: '#7 IfcBuilding', rise: 0.5, storeys: 1, lifts: 0 }, { guid: 'B-lift', label: '#8 IfcBuilding', rise: 36, storeys: 12, lifts: 1 },
      { guid: 'B-stairs', label: '#9 IfcBuilding', rise: 3, storeys: 2, lifts: 0 }, { guid: 'B-tower', label: '#12 IfcBuilding', rise: 45, storeys: 15, lifts: 2 }],
    lifts: [{ guid: 'L-ok', label: '#10 IfcTransportElement', short_side: 1.1, long_side: 2.1, firefighting: 1 }, { guid: 'L-small', label: '#11 IfcTransportElement', short_side: 1, long_side: 2.4, firefighting: 0 },
      { guid: 'L-short', label: '#13 IfcTransportElement', short_side: 1.2, long_side: 2, firefighting: 1 }],
  };

  test('rule library: every rule names its regulation, section, words and day, and the measures are tried as fail, to judge, unknown or met', (assert) => {
    assert.deepEqual(library.RULES.map((r) => r.id), ['ramp-slope', 'door-passage', 'door-headroom', 'level-lift', 'lift-size', 'lifts-tall', 'firelift-car', 'stair-headroom', 'stair-openings', 'stair-handrails']);
    for (const r of library.RULES) {
      assert.ok(/^BFS\d{4}-\d+$/.test(r.regulation.id) && /^BFS \d{4}:\d+$/.test(r.regulation.forfattning) && /^\d+-\d+$/.test(r.paragraph), r.id + ': the section as the service names it');
      assert.ok(r.quote.length > 10 && /^\d{4}-\d{2}-\d{2}$/.test(r.written) && (r.max !== undefined || r.min !== undefined), r.id + ': its words, day and limit');
      assert.ok(t('rulelib.rule.' + r.id) !== 'rulelib.rule.' + r.id && t('rulelib.rule.' + r.id + '.help') !== 'rulelib.rule.' + r.id + '.help', r.id + ': its texts');
    }
    assert.equal(library.reference(library.RULES[0]), 'BFS 2024:12 2 kap. 4 §');
    const [ramp, passage, headroom, lift, car, tall, fire] = library.evaluate(MEASURES);
    assert.equal(ramp.status, 'fail', 'the steep ramp fails the rule');
    assert.deepEqual(ramp.items.map((x) => [x.guid, x.status]), [['R-steep', 'fail'], ['R-none', 'unknown'], ['R-ok', 'ok']], 'worst first; exactly 1:12 meets it');
    assert.deepEqual(ramp.counts, { fail: 1, warn: 0, unknown: 1, ok: 1 });
    assert.deepEqual(passage.items.map((x) => [x.guid, x.status]), [['D-narrow', 'fail'], ['D-judge', 'warn'], ['D-ok', 'ok']], 'under 0.80 fails, under 0.90 is to judge');
    assert.deepEqual(headroom.items.map((x) => [x.guid, x.status]), [['D-ok', 'fail'], ['D-judge', 'warn'], ['D-narrow', 'ok']], 'under 2.00 fails, under 2.10 is to judge');
    assert.deepEqual(lift.items.map((x) => [x.guid, x.status, x.value]), [['B-stairs', 'fail', 3], ['B-low', 'ok', 0.5], ['B-lift', 'ok', 36], ['B-tower', 'ok', 45]], 'over 1 m without a lift fails; a lift meets it whatever the difference');
    assert.equal(library.reference(lift.rule), 'BFS 2024:12 2 kap. 2 §');
    assert.deepEqual(car.items.map((x) => [x.guid, x.status]), [['L-small', 'fail'], ['L-ok', 'ok'], ['L-short', 'ok']], 'a short side under 1.10 m fails; exactly 1.10 m meets it');
    assert.deepEqual(fire.items.map((x) => [x.guid, x.status, x.value, x.also]), [['L-short', 'fail', 1.2, [2]], ['L-ok', 'ok', 1.1, [2.1]]], 'only firefighting lifts; a long side under 2.1 m fails as well');
    assert.deepEqual(tall.items.map((x) => [x.guid, x.status, x.value]), [['B-lift', 'fail', 1], ['B-tower', 'ok', 2]], 'only buildings over ten storeys, which need more than one lift');
    assert.equal(library.ruleFor(library.requirementOf(tall.rule), 'Hissen ska ... ' + tall.rule.quote + '.').id, 'lifts-tall', 'two rules on one section: by its words');
    assert.equal(library.ruleFor(library.requirementOf(tall.rule)).id, 'lift-size', 'without words the first');
    const none = library.evaluate({ ramps: [], doors: [{ guid: 'D', label: '', width: 0.9, height: 2.1 }] });
    assert.deepEqual(none.map((r) => r.status), ['none', 'ok', 'ok', 'none', 'none', 'none', 'none', 'none', 'none', 'none'], 'no ramp: nothing to try');
    assert.equal(library.statusOf(library.RULES[0], 1 / 12 + 1e-5), 'ok', 'rounding in the model meets the limit');
    return 'ok';
  });

  test('rule library: stairs against BFS 2024:9 (free height, openings between treads, handrails; 11 § as information), and no rule for the rise or going', async (assert) => {
    const stairs = [{ guid: 'S-low', label: '#20 IfcStair', flights: 1, headroom: 1.9, riser_height: 0.17, handrails: 1 },
      { guid: 'S-ok', label: '#21 IfcStair', flights: 2, headroom: 2.1, riser_height: 0.1, handrails: 2 },
      { guid: 'S-none', label: '#22 IfcStair', flights: 0, headroom: null, riser_height: null, handrails: 0 }];
    const got = library.evaluate({ stairs });
    const by = (id) => got.find((r) => r.rule.id === id);
    const head = by('stair-headroom');
    const open = by('stair-openings');
    const rails = by('stair-handrails');
    assert.deepEqual([head, open, rails].map((r) => library.reference(r.rule)), ['BFS 2024:9 2 kap. 25 §', 'BFS 2024:9 2 kap. 6 §', 'BFS 2024:9 2 kap. 12 §'], 'each names its section');
    assert.deepEqual(head.items.map((x) => [x.guid, x.status]), [['S-low', 'fail'], ['S-none', 'unknown'], ['S-ok', 'ok']], 'under 2.00 m fails; no headroom is unknown');
    assert.deepEqual(open.items.map((x) => [x.guid, x.status]), [['S-low', 'warn'], ['S-none', 'unknown'], ['S-ok', 'ok']], 'a riser over 100 mm is to judge (closed risers leave no opening); at most 100 mm meets it');
    assert.deepEqual(rails.items.map((x) => [x.guid, x.status, x.value]), [['S-low', 'warn', 1], ['S-none', 'warn', 0], ['S-ok', 'ok', 2]], 'fewer than two handrails is to judge, never a failure');
    assert.deepEqual(library.RULES.filter((r) => r.measure === 'stairs').map((r) => [r.value, r.max ?? null, r.min ?? null]), [['headroom', null, 2], ['riser_height', 0.1, null], ['handrails', null, 2]],
      'the regulations give no measure for the rise or going, so no rule tries them: the riser only bounds the opening between treads');
    assert.equal(library.ruleFor(library.requirementOf(head.rule), 'Den fria höjden ska vara minst 2,00 meter i utrymningspassager, trappor, dörrar och andra kommunikationsutrymmen.').id, 'stair-headroom', 'the longer words of 2 kap. 25 § are the stair\'s');
    assert.equal(library.ruleFor(library.requirementOf(head.rule), 'Den fria höjden ska vara minst 2,00 meter.').id, 'door-headroom', 'the door\'s words alone are the door\'s');
    const ops = D.require('data/ifc-ops');
    const real = ops.ruleMeasuresOf;
    ops.ruleMeasuresOf = async () => ({ ramps: [], doors: [], buildings: [], lifts: [], stairs });
    const el = D.require('ui/kinds/rules-card').card({ ui: { button: D.require('ui/basic').button } }, { id: 'model-stairs' });
    document.body.appendChild(el);
    try {
      /** @type {any} */ (el.querySelector('[data-rules-run]')).click();
      const card = await waitFor(() => el.querySelector('[data-rules-rule="stair-handrails"]'), 3000, 'the stair rules');
      assert.equal(card.getAttribute('data-rules-status'), 'warn');
      assert.ok(card.textContent.includes('BFS 2024:9 2 kap. 12 §') && card.querySelector('[data-rules-item="S-low"]').textContent.includes(t('rulelib.value.count', { n: 1 })), card.textContent);
      assert.equal(el.querySelector('[data-rules-rule="stair-headroom"]').getAttribute('data-rules-status'), 'fail');
      const guards = el.querySelector('[data-rules-guards]');
      assert.ok(guards && guards.textContent.includes('11 §') && guards.textContent === t('rulelib.stairs.guards'), 'the guards for young children as information');
    } finally { ops.ruleMeasuresOf = real; el.remove(); }
    return 'ok';
  });

  test('rule library: the section in force comes from the statute book, as plain text with its version, and a changed wording is flagged', async (assert) => {
    const rule = library.RULES[0];
    await withBfs(async () => {
      served.calls.length = 0;
      const got = await library.verify(rule);
      assert.deepEqual(served.calls, ['/forfattningar/BFS2024-12', '/forfattningar/BFS2024-12/innehall#2-4'], 'the regulation and the section asked for');
      assert.equal(got.changed, false, 'the words stand (a non-breaking space read as a space): ' + got.section.text);
      assert.equal(got.section.inForce, '2025-07-01');
      assert.ok(got.label.startsWith('BFS 2024:12 2:4'), got.label);
      served.text = 'En ramp ska luta högst 1:15. Ett vilplan ska finnas.';
      const changed = await library.verify(rule);
      assert.equal(changed.changed, true, 'the rule\'s words are gone from the section');
    });
    served.text = 'En ramp, som är till för att uppfylla kraven enligt 1 § och 2 § andra stycket, ska luta högst 1:12.';
    return 'ok';
  });

  test('rule library: the AI reads a section by its rule or by regulation and paragraph, and is told what to give', async (assert) => {
    const tools = D.require('ai/model-tools');
    assert.ok(tools.TOOLS.some((x) => x.name === 'check_rules') && tools.TOOLS.some((x) => x.name === 'read_section'), 'the two rule tools are offered');
    await withBfs(async () => {
      const byRule = await tools.call('none', 'read_section', { rule: 'ramp-slope', regulation: null, paragraph: null });
      assert.ok(byRule.text && byRule.text.includes('högst 1:12') && byRule.changed === false && byRule.reference === 'BFS 2024:12 2 kap. 4 §' && byRule.quote === 'ska luta högst 1:12', JSON.stringify(byRule).slice(0, 300));
      served.calls.length = 0;
      const byParagraph = await tools.call('none', 'read_section', { rule: null, regulation: 'BFS 2024:12', paragraph: '2 kap. 4 §' });
      assert.ok(byParagraph.text && byParagraph.text.includes('högst 1:12') && byParagraph.in_force === '2025-07-01', JSON.stringify(byParagraph).slice(0, 300));
      assert.deepEqual(served.calls, ['/forfattningar/BFS2024-12', '/forfattningar/BFS2024-12/innehall#2-4'], '2 kap. 4 § is asked for as 2-4');
    });
    const unknown = await tools.call('none', 'read_section', { rule: 'stair-rise', regulation: null, paragraph: null });
    assert.ok(unknown.error && unknown.error.includes('ramp-slope'), 'an unknown rule names the rules: ' + unknown.error);
    const bad = await tools.call('none', 'read_section', { rule: null, regulation: 'BBR', paragraph: '5' });
    assert.ok(bad.error && /BFS 2024:12/.test(bad.error), 'bad arguments say what to give: ' + bad.error);
    return 'ok';
  });

  test('rule library: the rules as an IDS file with their sections (P5), read by the IDS importer, and made a dataset from the card', async (assert) => {
    const xml = library.toIds({ title: 'Regler & mer', date: '2026-12-07', instructions: (r) => 'Läs <' + r.id + '>' });
    const ids = await D.ensure(['import'], () => D.require('io/importers/ids'));
    const got = await ids.read(xml);
    assert.equal(got.info.title, 'Regler & mer', 'the title, escaped and read back');
    assert.deepEqual(got.specifications.map((s) => [s.name, s.identifier, s.ifcVersion]), [
      ['BFS 2024:12 2 kap. 4 §', 'ramp-slope', 'IFC4, IFC4X3_ADD2'],
      ['BFS 2024:12 1 kap. 6 §', 'door-passage', 'IFC4, IFC4X3_ADD2'], ['BFS 2024:12 1 kap. 6 §', 'door-passage', 'IFC4'],
      ['BFS 2024:9 2 kap. 25 §', 'door-headroom', 'IFC4, IFC4X3_ADD2'], ['BFS 2024:9 2 kap. 25 §', 'door-headroom', 'IFC4'],
      ['BFS 2024:12 2 kap. 5 §', 'lift-size', 'IFC4, IFC4X3_ADD2']], 'one specification per rule and class, named by its section');
    assert.ok(xml.includes('<name><simpleValue>IFCTRANSPORTELEMENT</simpleValue></name><predefinedType><simpleValue>ELEVATOR</simpleValue></predefinedType>'), 'a lift by its predefined type');
    assert.ok(/ClearWidth<\/simpleValue><\/baseName><value><xs:restriction base="xs:double"><xs:minInclusive value="1.1"\/>/.test(xml) && /ClearDepth<\/simpleValue><\/baseName><value><xs:restriction base="xs:double"><xs:minInclusive value="1.1"\/>/.test(xml), 'the short side: both clear width and depth');
    assert.equal(got.specifications[1].description, library.RULES[1].quote, 'the section\'s words');
    assert.equal(got.specifications[0].instructions, 'Läs <ramp-slope>');
    assert.ok(xml.includes('<xs:maxInclusive value="' + Math.atan(1 / 12) + '"/>'), 'a slope as an angle in radians, in SI units as IDS has it');
    assert.ok(/Qto_DoorBaseQuantities<\/simpleValue><\/propertySet><baseName><simpleValue>Width<\/simpleValue><\/baseName><value><xs:restriction base="xs:double"><xs:minInclusive value="0.8"\/>/.test(xml), 'a door\'s width from its quantities, which a checker converts to metres');
    assert.equal((xml.match(/cardinality="optional"/g) || []).length, 7, 'an element without the value is not failed');
    assert.ok(!xml.includes('level-lift') && !xml.includes('2 kap. 2 §') && !xml.includes('firelift-car') && !xml.includes('lifts-tall'), 'not the rules whose conditions IDS cannot say');
    // From the card: a dataset of the kind ids.
    const datasets = D.require('data/datasets');
    const el = D.require('ui/kinds/rules-card').card({ ui: { button: D.require('ui/basic').button } }, { id: 'model-rules' });
    document.body.appendChild(el);
    let made = '';
    try {
      /** @type {any} */ (el.querySelector('[data-rules-ids]')).click();
      const done = await waitFor(() => el.querySelector('[data-rules-ids-done]') || el.querySelector('[data-rules-ids-error]'), 10000, 'the IDS dataset');
      made = done.getAttribute('data-rules-ids-done') || '';
      assert.ok(made, done.textContent);
      const meta = await datasets.get(made);
      assert.deepEqual([meta.kind, meta.name], ['ids', 'SE-Dataspatium_Regler']);
      assert.ok(done.textContent.includes('SE-Dataspatium_Regler'));
    } finally { el.remove(); if (made) await datasets.remove(made).catch(() => {}); }
    return 'ok';
  }, 30000);

  test('rule library: the card tries the rules on the press, lists the elements worst first, and shows the section with its source on a second press', async (assert) => {
    const ops = D.require('data/ifc-ops');
    const real = ops.ruleMeasuresOf;
    let asked = null;
    ops.ruleMeasuresOf = async (id) => { asked = id; return MEASURES; };
    const ui = { button: D.require('ui/basic').button };
    const el = D.require('ui/kinds/rules-card').card({ ui }, { id: 'model-rules' });
    document.body.appendChild(el);
    try {
      await withBfs(async () => {
        assert.ok(!el.querySelector('[data-rules-rule]'), 'nothing before the press');
        /** @type {any} */ (el.querySelector('[data-rules-run]')).click();
        const ramp = await waitFor(() => el.querySelector('[data-rules-rule="ramp-slope"]'), 3000, 'the rules');
        assert.equal(asked, 'model-rules');
        assert.equal(ramp.getAttribute('data-rules-status'), 'fail');
        assert.ok(ramp.textContent.includes('BFS 2024:12 2 kap. 4 §') && ramp.textContent.includes('1:10'), 'the section and the slope as 1:n: ' + ramp.textContent);
        assert.deepEqual(Array.from(ramp.querySelectorAll('[data-rules-item]')).map((x) => x.getAttribute('data-rules-item')), ['R-steep', 'R-none'], 'the elements not met, worst first; those met are counted');
        assert.ok(ramp.querySelector('[data-rules-item="R-none"]').textContent.includes(t('rulelib.value.none')));
        assert.equal(el.querySelector('[data-rules-rule="door-passage"]').getAttribute('data-rules-status'), 'fail');
        assert.ok(el.textContent.includes(t('rulelib.support')), 'a support, not a decision');
        assert.ok(!el.querySelector('[data-rules-guards]'), 'no stairs: nothing on guards');
        /** @type {any} */ (ramp.querySelector('[data-rules-show="ramp-slope"]')).click();
        const sec = await waitFor(() => el.querySelector('[data-rules-section="ramp-slope"]'), 5000, 'the section');
        assert.equal(sec.getAttribute('data-rules-changed'), 'false');
        assert.ok(sec.querySelector('[data-bfs-text]').textContent.includes('högst 1:12'), 'the text in force');
        assert.ok(sec.textContent.includes('2025-07-01') && sec.textContent.includes('rinfo.boverket.se'), 'with its version and source');
        assert.ok(!sec.querySelector('a, img, script'), 'plain text');
      });
    } finally { ops.ruleMeasuresOf = real; el.remove(); }
    return 'ok';
  });

  test('building class: BFS 2024:7 2 kap. 5–8 §§ from the storeys, the building area and what the person says (PLAN 30 c)', (assert) => {
    const fire = D.require('data/fire-class');
    const cls = (b) => { const c = fire.classify(b); return c.cls === null ? 'needs ' + c.needs.join(',') : `${c.label} ${fire.reference(c)}`; };
    assert.equal(cls({ above: 1, below: 0 }), 'Br3 BFS 2024:7 2 kap. 8 § 1', 'one storey');
    assert.equal(cls({ above: 2, below: 1, area: 150 }), 'Br3 BFS 2024:7 2 kap. 8 § 2', 'two storeys, at most 200 m²');
    assert.equal(cls({ above: 2, below: 0, area: 200 }), 'Br3 BFS 2024:7 2 kap. 8 § 2', 'exactly 200 m² is "högst 200"');
    assert.equal(cls({ above: 2, below: 0, area: 200.5 }), 'Br2 BFS 2024:7 2 kap. 7 § 1', 'larger than 200 m²');
    assert.equal(cls({ above: 2, below: 0 }), 'needs area', 'two storeys without the area cannot be said');
    assert.equal(cls({ above: 2, below: 0, kind: 'house' }), 'Br3 BFS 2024:7 2 kap. 8 § 3', 'a two-storey house whatever its area');
    assert.equal(cls({ above: 3, below: 0, kind: 'house' }), 'Br2 BFS 2024:7 2 kap. 7 § 2', 'a three-storey house');
    assert.equal(cls({ above: 3, below: 0, kind: 'complement' }), 'Br2 BFS 2024:7 2 kap. 7 § 2', 'a complementary building to a house');
    assert.equal(cls({ above: 3, below: 0, kind: 'other' }), 'Br1 BFS 2024:7 2 kap. 6 §', 'three storeys otherwise');
    assert.equal(cls({ above: 4, below: 0, kind: 'house' }), 'Br1 BFS 2024:7 2 kap. 6 §', 'four storeys, a house too');
    assert.equal(cls({ above: 20, below: 2 }), 'Br1 BFS 2024:7 2 kap. 6 §', 'twenty storeys and two below');
    assert.equal(cls({ above: 21, below: 0 }), 'Br0 BFS 2024:7 2 kap. 5 § 1', 'more than twenty');
    assert.equal(cls({ above: 21, below: 0, topNoStay: true }), 'Br1 BFS 2024:7 2 kap. 6 §', 'the top storey without lasting stay is not counted');
    assert.equal(cls({ above: 3, below: 0, entresols: 1, area: 300 }), 'Br2 BFS 2024:7 2 kap. 7 § 1', 'an entresol not counted');
    assert.equal(cls({ above: 1, below: 3 }), 'Br0 BFS 2024:7 2 kap. 5 § 2', 'more than two below ground');
    assert.equal(cls({ above: null, below: 3 }), 'Br0 BFS 2024:7 2 kap. 5 § 2', 'below ground decides without the storeys above');
    assert.equal(cls({ above: null, below: 0 }), 'needs above');
    assert.equal(cls({ above: 1, below: 0, topNoStay: true, entresols: 2 }), 'Br3 BFS 2024:7 2 kap. 8 § 1', 'never fewer than none');
    assert.deepEqual(['Villa', 'Enbostadshus', 'Garage', 'Kontor', '', null].map(fire.kindOf), ['house', 'house', 'complement', 'other', 'other', 'other']);
    assert.deepEqual(fire.stepFor('B-1', 2), { tool: 'set_properties', args: { ids: ['B-1'], pset: 'Pset_BuildingCommon', properties: [{ name: 'FireProtectionClass', value: 'Br2' }] } });
    const tools = D.require('ai/write-tools');
    const cs = tools.create('none');
    const step = fire.stepFor('2O2Fr$t4X7Zf8NOew3FLOH', 1);
    const got = tools.call(cs, step.tool, step.args);
    assert.ok(!got || !got.error, 'the write tools take the step: ' + JSON.stringify(got));
    assert.deepEqual(tools.toWheel(cs)[0].properties, { FireProtectionClass: 'Br1' });
    return 'ok';
  });

  test('building class: the card counts each building, takes what the person says and writes the class in the model as one step (PLAN 30 c)', async (assert) => {
    const ops = D.require('data/ifc-ops');
    const recipes = D.require('data/recipes');
    const real = ops.ruleMeasuresOf; const realApply = recipes.apply;
    const applied = [];
    ops.ruleMeasuresOf = async () => Object.assign({}, MEASURES, { buildings: [
      { guid: '3vB2YO$MX4xv5uCqZZG05x', label: '#20 IfcBuilding', rise: 3, storeys: 3, lifts: 0, above: 2, below: 1, by_level: 1, footprint: 250, occupancy: 'Villa', fire_class: null },
      { guid: 'B-set', label: '#21 IfcBuilding', rise: 0, storeys: 1, lifts: 0, above: 1, below: 0, by_level: 0, footprint: null, occupancy: null, fire_class: 'Br3' }] });
    recipes.apply = async (id, op, params) => { applied.push({ id, op, params }); return {}; };
    const el = D.require('ui/kinds/rules-card').card({ ui: { button: D.require('ui/basic').button } }, { id: 'model-fire' });
    document.body.appendChild(el);
    try {
      /** @type {any} */ (el.querySelector('[data-rules-run]')).click();
      const villa = await waitFor(() => el.querySelector('[data-fireclass-building="3vB2YO$MX4xv5uCqZZG05x"]'), 3000, 'the building');
      const part = () => /** @type {HTMLElement} */ (el.querySelector('[data-fireclass-building="3vB2YO$MX4xv5uCqZZG05x"]'));
      const shown = () => { const p = part().querySelector('[data-fireclass-class]'); return p ? p.getAttribute('data-fireclass-class') : 'needs ' + part().querySelector('[data-fireclass-needs]').getAttribute('data-fireclass-needs'); };
      assert.ok(villa.querySelector('[data-fireclass-by-level="1"]'), 'a storey counted by its level is said');
      assert.equal(shown(), 'Br3', 'a two-storey villa');
      assert.ok(part().textContent.includes('2 kap. 8 § 3'), part().textContent);
      const field = (key) => /** @type {any} */ (part().querySelector(`[data-fireclass-field="${key}"]`));
      const set = (key, v) => { const f = field(key); if (key === 'kind') f.value = v; else if (key === 'topNoStay') f.checked = v; else f.value = v; f.dispatchEvent(new Event('change', { bubbles: true })); };
      set('kind', 'other');
      assert.equal(shown(), 'Br2', 'another building of 250 m² on two storeys');
      set('area', '');
      assert.equal(shown(), 'needs area');
      set('area', '180');
      assert.equal(shown(), 'Br3');
      set('below', '3');
      assert.equal(shown(), 'Br0', 'three storeys below ground');
      assert.ok(el.querySelector('[data-fireclass-building="B-set"] [data-fireclass-model="Br3"]'), 'the class already in the model');
      assert.ok(!el.querySelector('[data-fireclass-write="B-set"]'), 'nothing to write when the model has the class');
      /** @type {any} */ (part().querySelector('[data-fireclass-write="3vB2YO$MX4xv5uCqZZG05x"]')).click();
      await waitFor(() => part().querySelector('[data-fireclass-written]') || part().querySelector('[data-fireclass-error]'), 5000, 'written');
      assert.ok(part().querySelector('[data-fireclass-written="Br0"]'), part().textContent);
      assert.equal(applied.length, 1, 'one step');
      assert.equal(applied[0].op, 'ifc_changeset');
      assert.deepEqual(JSON.parse(applied[0].params.changes), [{ tool: 'set_properties', ids: ['3vB2YO$MX4xv5uCqZZG05x'], pset: 'Pset_BuildingCommon', properties: { FireProtectionClass: 'Br0' } }]);
      assert.ok(/^[0-9a-f]{32}$/.test(applied[0].params.changeset_id) && JSON.parse(applied[0].params.provenance).section === 'BFS 2024:7 2 kap. 5 § 2', applied[0].params.provenance);
      assert.ok(!part().querySelector('[data-fireclass-write]'), 'written: nothing more to write');
    } finally { ops.ruleMeasuresOf = real; recipes.apply = realApply; el.remove(); }
    return 'ok';
  });

  test('rule library: the card makes a control point per rule that found elements (T5), with its section as the requirement, and none twice', async (assert) => {
    const ops = D.require('data/ifc-ops');
    const cp = D.require('data/control-plan');
    const datasets = D.require('data/datasets');
    const real = ops.ruleMeasuresOf;
    ops.ruleMeasuresOf = async () => MEASURES;
    const model = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Regelpunkter');
    const el = D.require('ui/kinds/rules-card').card({ ui: { button: D.require('ui/basic').button } }, { id: model.id });
    document.body.appendChild(el);
    try {
      assert.ok(!el.querySelector('[data-rules-points]'), 'no button before the rules are tried');
      /** @type {any} */ (el.querySelector('[data-rules-run]')).click();
      const press = async () => {
        /** @type {any} */ (await waitFor(() => el.querySelector('[data-rules-points]:not([disabled])'), 3000, 'the button')).click();
        const done = await waitFor(() => el.querySelector('[data-rules-points-made]') || el.querySelector('[data-rules-points-error]'), 10000, 'the points');
        assert.ok(done.hasAttribute('data-rules-points-made'), done.textContent);
        return Number(done.getAttribute('data-rules-points-made'));
      };
      assert.equal(await press(), 7, 'one point per rule');
      const points = await cp.list(model.id);
      assert.deepEqual(points.map((p) => library.ruleFor(p.requirementRef, p.requirementText) && library.ruleFor(p.requirementRef, p.requirementText).id), ['ramp-slope', 'door-passage', 'door-headroom', 'level-lift', 'lift-size', 'lifts-tall', 'firelift-car'], 'each read back as its rule');
      const ramp = points[0];
      assert.deepEqual([ramp.title, ramp.method, ramp.documentation, ramp.requirement, ramp.requirementText], [t('rulelib.rule.ramp-slope'), 'measure', 'protocol', 'BFS 2024:12 2 kap. 4 §', library.RULES[0].quote]);
      assert.deepEqual(ramp.properties, [8]);
      assert.deepEqual(points[2].properties, [4], 'free height is safety in use');
      assert.deepEqual(ramp.elements, ['R-steep', 'R-none', 'R-ok'], 'the elements the rule found');
      assert.deepEqual([ramp.requirementRef.regulation, ramp.requirementRef.paragraph, ramp.requirementRef.id], ['BFS 2024:12', '2-4', 'BFS2024-12']);
      assert.ok(ramp.basis.includes('3') && ramp.basis.includes('1'), ramp.basis);
      assert.equal(await press(), 0, 'a rule that has its point gets no new one');
      assert.equal((await cp.list(model.id)).length, 7);
      assert.deepEqual(points[6].properties, [2], 'the firefighting lift is safety in case of fire');
    } finally { ops.ruleMeasuresOf = real; el.remove(); await datasets.remove(model.id).catch(() => {}); }
    return 'ok';
  }, 30000);

  test('rule library: Pyodide measures a ramp and a door made by ifc-model-ops', async (assert) => {
    const catalog = D.require('engines/python/catalog');
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const { bridge } = D.require('data/python-bridge');
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const code = [
      'import json, ifcopenshell, dataspatium, ifc_model_ops',
      'm = ifc_model_ops.new_model(schema="IFC4X3_ADD2")',
      'cs = dataspatium._ChangeSet(m)',
      'cs.apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}, {"name": "Plan 2", "elevation": 3}], "grid": None},',
      '  {"tool": "create_wall", "storey": "Plan 1", "start": [0, 0], "end": [6, 0], "thickness": 0.2, "height": 3, "name": "W1"},',
      '  {"tool": "create_opening", "wall_id": "new-1", "offset": 1, "width": 0.85, "height": 2.1, "sill": 0, "fill": "door", "name": "D1"},',
      '  {"tool": "create_element", "storey": "Plan 1", "ifc_class": "IfcRamp", "name": "R1", "at": [12, 0], "shape": None, "ramp": {"length": 5, "rise": 0.5, "width": 1.3, "thickness": None, "landing": 1.5}},',
      '  {"tool": "create_element", "storey": "Plan 1", "ifc_class": "IfcStair", "name": "S1", "at": [20, 2], "z": 0, "rotation": None, "shape": None, "stair": {"risers": None, "riser_height": None, "tread_length": None, "width": 1, "thickness": 0.2, "landing": None, "rise": None, "max_riser": 0.18, "end": [20, 6.5]}, "part_of": None, "host": None},',
      '  {"tool": "create_element", "storey": None, "ifc_class": "IfcRailing", "predefined_type": "HANDRAIL", "name": "S1 rails", "at": None, "z": None, "rotation": None, "shape": None, "stair": None, "railing": {"path": None, "height": 0.9, "rail": 0.04, "spacing": 1.2, "panel": None, "sides": "both", "inset": 0.05}, "part_of": "new-4", "host": None}])',
      'print("MEASURES", json.dumps(dataspatium._ifc_rule_measures(m)))',
    ].join('\n');
    const out = await bridge.run(code);
    const text = out.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join('');
    const line = text.split('\n').find((l) => l.startsWith('MEASURES '));
    assert.ok(line, 'measured: ' + JSON.stringify(out.entries.map((e) => (e.text || '').slice(0, 600))));
    const measures = JSON.parse(line.slice(9));
    assert.equal(measures.ramps.length, 1);
    assert.ok(Math.abs(measures.ramps[0].slope - 0.1) < 1e-6 && Math.abs(measures.ramps[0].clear_width - 1.3) < 1e-6, JSON.stringify(measures.ramps));
    assert.ok(Math.abs(measures.doors[0].width - 0.85) < 1e-6 && Math.abs(measures.doors[0].height - 2.1) < 1e-6, JSON.stringify(measures.doors));
    assert.ok(measures.buildings.length === 1 && Math.abs(measures.buildings[0].rise - 3) < 1e-6 && measures.buildings[0].storeys === 2 && measures.buildings[0].lifts === 0, JSON.stringify(measures.buildings));
    const house = measures.buildings[0];
    assert.ok(house.above === 2 && house.below === 0 && house.by_level === 2 && house.footprint === null && house.fire_class === null, 'two storeys above ground by their level (PLAN 30 c): ' + JSON.stringify(house));
    assert.equal(measures.stairs.length, 1, JSON.stringify(measures.stairs));
    const stair = measures.stairs[0];
    assert.ok(stair.handrails === 2 && stair.riser_height > 0.1 && stair.riser_height <= 0.18 && stair.headroom === null, 'one railing along both sides is two handrails; the rise from the riser height; no headroom in the model: ' + JSON.stringify(stair));
    const [ramp, passage, headroom, lift] = library.evaluate(measures);
    assert.deepEqual([ramp.status, passage.status, headroom.status, lift.status], ['fail', 'warn', 'ok', 'fail'], '1:10 is too steep, 0.85 m to judge, 2.10 m met, two storeys 3 m apart without a lift');
    // The AI's check_rules tries the same measures while Python runs, with the elements worst first.
    const ops = D.require('data/ifc-ops');
    const real = ops.ruleMeasuresOf;
    ops.ruleMeasuresOf = async () => MEASURES;
    try {
      const got = await D.require('ai/model-tools').call('none', 'check_rules', {});
      assert.ok(Array.isArray(got.rules) && got.rules.length === 10, JSON.stringify(got).slice(0, 300));
      assert.deepEqual(got.rules.filter((r) => r.soft).map((r) => r.rule), ['stair-openings', 'stair-handrails'], 'the AI is told which rules only warn');
      assert.equal(got.rules.find((r) => r.rule === 'level-lift').unless, 'lifts', 'the AI is told what meets the rule whatever the value');
      const slope = got.rules.find((r) => r.rule === 'ramp-slope');
      assert.ok(slope.status === 'fail' && slope.bound === 'max' && slope.reference === 'BFS 2024:12 2 kap. 4 §' && slope.elements[0].guid === 'R-steep', JSON.stringify(slope));
      assert.equal(got.rules.find((r) => r.rule === 'door-passage').judge_from, 0.9, 'from where a person judges');
    } finally { ops.ruleMeasuresOf = real; }
    return 'ok';
  }, 600000);
})();
