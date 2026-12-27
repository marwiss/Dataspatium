// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An architect applies for a building permit and an official at the building committee tries it (B-168), through the interface alone
 * (tests/person): a detailed plan, the property and a model from files, the model against the plan, the site plan with its measures,
 * the application's package with drawings, the official's review with the findings as issues and a request for completion, the house
 * moved and submitted again, the permit, the control plan with its controlling official, the technical consultation and the start
 * notice, and a control done on the phone. Modules only make the files the persons bring, and read the outcome. The IDS and schema
 * checks need Python and answer here as they do for a model that meets them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('planBuildings');
  const { test } = D.require('tests/harness');
  const { journey, waitFor } = D.require('tests/person');
  const { t } = D.require('ui/i18n');
  const datasets = D.require('data/datasets');
  const geo = D.require('data/geo');
  const LONG = 240000;
  /** The property's south-west corner in Örebro, in SWEREF 99 TM: 60 × 100 m, with prickmark on its eastern half. */
  const E = 512000; const N = 6571000;
  const ll = (e, n) => geo.toWgs84({ type: 'Point', coordinates: [E + e, N + n] }, 'EPSG:3006').coordinates;
  const box = (w, s, e, n) => ({ type: 'Polygon', coordinates: [[ll(w, s), ll(e, s), ll(e, n), ll(w, n), ll(w, s)]] });
  /** The day n days from today, as a date field writes it. */
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const pdf = async (blob) => (await blob.slice(0, 5).text()) === '%PDF-';

  // ---- the files the persons bring ----
  /** The house as the architect exports it, its building classed in Boverket's catalogue of purposes, which the map data needs. */
  const modelFile = (name, e, n) => {
    const text = D.require('tests/fixtures/drawing-house').ifcText({ map: [E + e, N + n] }); const building = /#(\d+)=\s*IFCBUILDING\(/.exec(text)[1];
    return new File([text.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => `#99801=IFCCLASSIFICATION('Boverket',$,$,'Boverket_Andamalskatalogen',$,$,$);\n#99802=IFCCLASSIFICATIONREFERENCE($,'2300','Bostad',#99801,$,$);\n#99803=IFCRELASSOCIATESCLASSIFICATION('0AndamalHuset000000001',$,$,$,(#${building}),#99802);\nENDSEC;${gap}END-ISO`)], name);
  };
  const parcelFile = () => new File([JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { fastighet: 'Provby 1:2' }, geometry: box(0, 0, 60, 100) }] })], 'Fastigheter.geojson', { type: 'application/geo+json' });
  /** The detailed plan as the municipality delivers it: housing, a ridge of at most 8 m, 200 m² and prickmark in the east. */
  async function planFile() {
    await D.ensure(['recipes', 'export']);
    const edit = D.require('data/plan-edit'); const catalog = D.require('data/plan-catalog');
    const meta = await D.require('data/plan-new').createDetailed({ name: 'Kvarteret Lovet', beteckning: 'DP 2020:4', kommunkod: '1880', syfte: 'Bostäder' });
    const value = (entry, v) => Object.fromEntries(edit.variablesOf(entry.formulering).slice(0, 1).map((x) => [x.name, v]));
    try {
      await edit.addProvision(meta.id, { objekttyp: 'planomrade', geometry: box(0, 0, 60, 100) });
      await edit.addProvision(meta.id, { objekttyp: 'anvandning', geometry: box(0, 0, 60, 100), entry: await catalog.get('f9e056a6-cda8-4b92-a15d-dc70d61dfa36') });
      for (const [id, v] of [['ee5f8de3-89b0-479a-a5cb-7439d40623e8', '8'], ['2bd7f01b-ac79-45b4-a24d-093620e7e2f2', '200']]) { const entry = await catalog.get(id); await edit.addProvision(meta.id, { objekttyp: 'egenskap', geometry: box(0, 0, 60, 100), entry, values: value(entry, v) }); }
      const prick = (await catalog.common('egenskap')).find((x) => /får inte förses med byggnad/i.test(x.formulering));
      await edit.addProvision(meta.id, { objekttyp: 'egenskap', geometry: box(30, 0, 60, 100), entry: prick });
      await edit.setFacts(meta.id, { status: 'laga kraft', datumStatusforandring: '2020-06-01', datumLagakraft: '2020-06-01', genomforandetid: '60' });
      return new File([await D.require('io/exporters/detaljplan').toBlob(meta.id)], 'Kvarteret Lovet.geojson', { type: 'application/geo+json' });
    } finally { await datasets.remove(meta.id); }
  }

  // ---- the checks that need Python ----
  /** Run with the IDS and the schema met by the model, as the checks answer then. @param {() => Promise<any>} fn */
  async function checked(fn) {
    await D.ensure(['kontrollera']);
    const analysis = D.require('analysis/model'); const permit = D.require('data/permit-ready');
    const real = [analysis.idsCheck, analysis.schemaCheck];
    const specs = permit.specsOf((await D.require('analysis/ids-presets').load(permit.IDS)).text);
    const columns = (names) => names.map((name) => ({ name }));
    analysis.idsCheck = async () => ({ columns: columns(['specifikation', 'krav', 'status', 'guid', 'typ', 'namn', 'orsak']), rows: [], summary: { specs: specs.map((s) => ({ name: s.name, status: true })) } });
    analysis.schemaCheck = async () => ({ columns: columns(['niva', 'typ', 'id', 'guid', 'attribut', 'meddelande']), rows: [] });
    try { return await fn(); } finally { [analysis.idsCheck, analysis.schemaCheck] = real; }
  }

  // ---- what the persons do more than once ----
  const card = (name, rest = '') => `:is(.dm-center, .dm-right) [data-card="${name}"] ${rest}`.trim();
  /** Kontrollera with a dataset chosen in the list, its own cards drawn. */
  async function look(p, id, name) {
    await p.mode('kontrollera');
    const old = p.shell.store.get().selectedId === id ? null : p.see(card(name));
    if (p.shell.store.get().selectedId !== id) await p.pick(id);
    await waitFor(() => { const el = D.require('tests/open-check').step(p.root, name) || p.see(card(name)); return el && el !== old; }, 30000, 'the card ' + name);
  }
  /** The model tried against the plan. @returns {Promise<Record<string, string>>} the status of each finding */
  async function tryPlan(p, id) {
    await look(p, id, 'plan-check');
    await p.choose('[data-plancheck-plan]', made.plan, 'the plan');
    await p.press('[data-plancheck-run]', 'the check');
    await waitFor(() => p.see('[data-plancheck-result]') || p.see('[data-plancheck-error]'), 60000, 'the result');
    if (p.see('[data-plancheck-error]')) throw new Error(p.see('[data-plancheck-error]').textContent);
    return Object.fromEntries(p.all('[data-plancheck-finding]').map((x) => [x.getAttribute('data-plancheck-finding'), x.getAttribute('data-plancheck-status')]));
  }
  /** Redo för bygglov, and the package saved. @returns {Promise<File>} */
  const apply = (p, id) => checked(async () => {
    await look(p, id, 'permit');
    await p.press('[data-permit-run]', 'Redo för bygglov');
    const ready = await waitFor(() => p.see('[data-permit-ready]') || p.see('[data-permit-error]'), 60000, 'the report');
    if (ready.getAttribute('data-permit-ready') !== 'true') throw new Error('not ready: ' + ready.parentElement.textContent);
    p.saved.length = 0;
    await p.press('[data-permit-package]', 'the package');
    await waitFor(() => p.saved.length || p.see('[data-permit-error]'), 180000, 'the package saved');
    if (!p.saved.length) throw new Error(p.see('[data-permit-error]').textContent);
    // The building as map data (P-1089, P-1204): the model has a place, a height and a purpose, so it is in the package.
    const inside = await D.require('platform/storage/zip').readZip(new Uint8Array(await p.saved[0].blob.arrayBuffer())); const say = new TextDecoder().decode(inside[t('permitpkg.index') + '.txt']);
    const mapped = Object.keys(inside).find((x) => x.startsWith(t('permitpkg.folder.geodata') + '/'));
    if (!mapped || !say.includes(t('permitpkg.building')) || say.includes(t('permitpkg.drawings.none'))) throw new Error('the building or the drawings are not in the package: ' + say);
    const features = JSON.parse(new TextDecoder().decode(inside[mapped])).features; const purpose = features[0].properties.andamalskatalogreferens;
    const corner = features.map((f) => f.geometry).filter(Boolean).flatMap((g) => g.coordinates.flat(Infinity)).slice(0, 2);
    if (!purpose || purpose.kod !== '2300' || Math.abs(corner[0] - E) > 100 || Math.abs(corner[1] - N) > 100) throw new Error('the map data is not of this house: ' + JSON.stringify([purpose, corner]));
    return new File([p.saved[0].blob], p.saved[0].name, { type: 'application/zip' });
  });
  /** Press what lets the control plan out, let the review through and take the file. */
  async function letOut(p, what, label, before) {
    p.saved.length = 0;
    await p.press(what, label);
    if (before) await before();
    await p.until('[data-review-controlplan]', 'the review before ' + label, 15000);
    await p.press(p.named(t('review.continue'), ''), 'on from the review');
  }
  const file = (p, label) => waitFor(() => p.saved[0], 60000, label);
  const save = (p) => p.press(p.named(t('common.save'), ''), 'Spara');
  const closed = () => waitFor(() => !document.querySelector('dialog[open]'), 8000, 'the dialog closed');
  const levels = (p) => p.all('[data-control-check]').map((x) => x.getAttribute('data-control-check'));

  const made = /** @type {any} */ ({});
  /** The datasets that were here before the journey; every other one goes at its end. */
  let first = /** @type {Set<string>|null} */ (null);
  async function note(at) {
    const all = (await datasets.list()).map((d) => d.id);
    if (!first) first = new Set(all);
    for (const id of all) if (!first.has(id) && !at.made.includes(id)) at.made.push(id);
  }
  /** What the parts before number `n` leave, made anew. */
  async function from(n, p, at) {
    await note(at);
    for (const id of at.made.splice(0)) await datasets.remove(id).catch(() => {});
    const importer = D.require('io/import');
    const bring = async (f, o) => (await importer.run(f, o || {}, null, f.name.replace(/\.[^.]+$/, ''))).id;
    made.issues = null;
    made.plan = await bring(await planFile());
    await bring(parcelFile());
    made.house = await bring(modelFile('Villan.ifc', 24, 20), { format: 'model' });
    const packageOf = async (id) => checked(async () => {
      const pkg = D.require('data/permit-package'); const own = await D.require('data/model').original(id);
      const got = await pkg.build({ model: { name: own.name, bytes: own.bytes }, drawings: null, report: await D.require('data/permit-ready').run(id), facts: { model: (await datasets.get(id)).name, date: day(0) } });
      return new File([got.blob], got.name, { type: 'application/zip' });
    });
    if (n > 2) made.application = await packageOf(made.house);
    if (n > 3) made.received = await bring(made.application);
    if (n > 4) { made.moved = await bring(modelFile('Villan flyttad.ifc', 10, 20), { format: 'model' }); }
    if (n > 5) {
      const plan = D.require('data/control-plan');
      await plan.setInfo(made.moved, { project: { property: 'Provby 1:2', caseNumber: 'BN 2026-77', action: 'Nybyggnad', applied: '2026-12-01', start: day(30), consultation: day(14) }, organisation: [{ role: 'client', name: 'Byggherren AB' }, { role: 'ka', name: 'Kim Kontroll', initials: 'KK' }] });
      await plan.setRisk(made.moved, { 1: { critical: true } });
      await plan.add(made.moved, { title: 'Armering', properties: [1], requirement: 'Konstruktionshandlingen', method: 'visual', documentation: 'self', who: 'EE', role: 'contractor', stage: 'Före gjutning' });
      await plan.add(made.moved, { kind: 'notice', title: 'Färdig grund' }); await plan.add(made.moved, { kind: 'visit', title: 'Rest stomme' });
    }
    await note(at);
    await waitFor(() => p.shell.store.get().datasets.some((d) => d.id === (made.moved && n > 4 ? made.moved : made.house)), 8000, 'the datasets in the list');
  }
  const { part, end } = journey('journey, a building permit', test, from);

  part('the plan, the property and the model from their files', async (assert, p, at) => {
    await note(at);
    const delivered = await planFile();
    const plan = await p.takeIn([delivered]);
    made.plan = plan.id;
    assert.equal(plan.kind, 'plan', 'a plan');
    await p.takeIn([parcelFile()]);
    const house = await p.takeIn([modelFile('Villan.ifc', 24, 20)]);
    made.house = house.id;
    await note(at);
    assert.equal(house.kind, 'model', 'a model');
  }, LONG);

  part('the model against the plan, its areas and heights, and the site plan with its distances', async (assert, p) => {
    const found = await tryPlan(p, made.house);
    const said = JSON.stringify(found);
    assert.deepEqual([found.height, found.area, found.prick], ['ok', 'ok', 'fail'], 'under the ridge, within the area, on the prickmark: ' + said);
    const place = p.see('[data-plan-basis-is]');
    assert.equal(place && place.getAttribute('data-plan-basis-is'), 'detaljplan', 'the plan holds the place');
    assert.ok(!/\bnew\b/.test(p.see('[data-plan-basis-plan]').textContent), 'a source is told in words');
    p.saved.length = 0;
    await p.press('[data-plancheck-siteplan]', 'the site plan');
    const sheet = await file(p, 'the site plan');
    assert.ok(/\.pdf$/.test(sheet.name) && await pdf(sheet.blob), sheet.name);
    const words = (await p.until('[data-plancheck-siteplan-saved]', 'said saved')).textContent;
    assert.ok(/1:\d+/.test(words) && !/\b0 /.test(words), 'with its scale and its distances to the boundaries: ' + words);
  }, LONG);

  part('ready for the permit, and the package with the model, the drawings and the site plan', async (assert, p) => {
    made.application = await apply(p, made.house);
    const names = Object.keys(await D.require('platform/storage/zip').readZip(made.application)).filter((x) => !x.endsWith('/'));
    assert.deepEqual([names.filter((x) => /\.ifc$/.test(x)).length, names.filter((x) => /\.pdf$/.test(x)).length, names.filter((x) => /\.json$/.test(x)).length], [1, 2, 1], names.join(', '));
    assert.ok(p.see('[data-permit-place="detaljplan"]').textContent.includes('DP 2020:4'), 'the plan named in the report');
  }, LONG);

  part('the official takes in the package, finds the house on the prickmark, saves the finding as an issue and asks for a completion', async (assert, p, at) => {
    const got = await p.takeIn([made.application]);
    made.received = got.id; await note(at);
    await look(p, got.id, 'permit-review');
    assert.equal((await p.until('[data-permit-review-files]', 'the card has read what was tried here')).getAttribute('data-permit-review-files'), 'ok', 'every file as it was listed');
    const found = await tryPlan(p, got.id);
    assert.equal(found.prick, 'fail', 'the same finding as the applicant had');
    p.saved.length = 0;
    await p.press('[data-plancheck-issues]', 'the findings as issues');
    const bcf = await file(p, 'the issues');
    assert.ok(/\.bcfzip$/.test(bcf.name), bcf.name);
    made.issues = new File([bcf.blob], bcf.name);
    await look(p, got.id, 'permit-review');
    await p.write('[data-permit-review-case]', 'BN 2026-77');
    await p.choose('[data-permit-review-outcome]', 'komplettering', 'the outcome');
    await p.write('[data-permit-review-note]', 'Huset står på mark som inte får förses med byggnad.');
    await p.press('[data-permit-review-decide]', 'the decision');
    await p.until('[data-permit-review-decided="komplettering"]', 'kept');
    assert.ok(!p.see('[data-permit-review-next]'), 'nothing granted yet');
  }, LONG);

  part('the architect reads the issue, moves the house and applies again, and the official sees that it is moved and grants the permit', async (assert, p, at) => {
    if (made.issues) {
      const issues = await p.takeIn([made.issues]);
      await note(at);
      const told = JSON.stringify(await datasets.allRows(issues.id));
      assert.ok(told.includes(t('plancheck.check.prick')), 'the finding among the issues: ' + told.slice(0, 300));
    }
    made.moved = (await p.takeIn([modelFile('Villan flyttad.ifc', 10, 20)])).id;
    const found = await tryPlan(p, made.moved);
    assert.ok(found.prick !== 'fail' && found.height === 'ok' && found.area === 'ok', JSON.stringify(found));
    const second = await p.takeIn([await apply(p, made.moved)]);
    await note(at);
    await look(p, second.id, 'permit-review');
    await p.choose('[data-permit-review-against]', made.received, 'the last submission');
    await p.press('[data-permit-review-compare]', 'the comparison');
    const moved = await p.until('[data-permit-review-moved]', 'told that it is moved', 60000);
    assert.equal(moved.getAttribute('data-permit-review-moved'), '14.00', 'fourteen metres');
    assert.equal(p.see('[data-permit-review-changes]').getAttribute('data-permit-review-changes'), '0,0,0', 'the elements themselves the same');
    await p.write('[data-permit-review-case]', 'BN 2026-77');
    await p.choose('[data-permit-review-outcome]', 'beviljat', 'the outcome');
    await p.press('[data-permit-review-decide]', 'the decision');
    await p.until('[data-permit-review-decided="beviljat"]', 'granted');
    assert.ok(p.see('[data-permit-review-next]'), 'what comes next is said');
  }, LONG);

  part('the control plan: who, the risks, a point made whole, a notice and a visit, as PDF and to the committee', async (assert, p, at) => {
    await look(p, made.moved, 'control-plan');
    await p.press('[data-control-facts-edit]', 'project and organisation');
    for (const [k, v] of [['property', 'Provby 1:2'], ['caseNumber', 'BN 2026-77'], ['action.project', 'Nybyggnad'], ['applied', '2026-12-01'], ['start', day(30)], ['consultation', day(14)]]) await p.write(`[data-control-field="${k}"]`, v);
    await p.press('[data-control-person-add]', 'the client');
    await p.choose('[data-control-person="0"] [data-control-field="role"]', 'client');
    await p.write('[data-control-person="0"] [data-control-field="name"]', 'Byggherren AB');
    await save(p); await closed();
    await waitFor(() => levels(p).includes('noka'), 10000, 'told that nobody is the controlling official');
    await waitFor(() => levels(p).includes('consultation.ahead'), 10000, 'and when the technical consultation is');
    await p.press('[data-control-facts-edit]', 'the facts again');
    await p.press('[data-control-person-add]', 'the controlling official');
    await p.choose('[data-control-person="1"] [data-control-field="role"]', 'ka');
    await p.write('[data-control-person="1"] [data-control-field="name"]', 'Kim Kontroll');
    await p.write('[data-control-person="1"] [data-control-field="initials"]', 'KK');
    await save(p); await closed();
    await waitFor(() => !levels(p).includes('noka'), 10000, 'the controlling official is there');
    // The risks: the load-bearing parts alone, with the first moment suggested for them.
    await p.press('[data-control-risk]', 'the risk assessment');
    await p.until('[data-risk="1"]', 'the questions', 15000);
    const set = (sw, on) => { if (!!sw.checked !== on) sw.querySelector('input').click(); };
    for (const sw of p.all('[data-risk-critical]')) set(sw, sw.getAttribute('data-risk-critical') === '1');
    p.all('[data-risk="1"] [data-risk-moment]').forEach((sw, i) => set(sw, i === 0));
    await p.press(p.named(t('controlplan.risk.save'), ''), 'the assessment');
    await closed();
    await p.until('[data-control-point] [data-control-check="who"]', 'the point lacks who checks');
    await p.press('[data-control-edit]', 'Ändra');
    await p.write('[data-control-field="requirement"]', 'Konstruktionshandlingen');
    await p.write('[data-control-field="who"]', 'EE');
    await p.choose('[data-control-field="role"]', 'contractor');
    await save(p); await closed();
    await waitFor(() => !p.see('[data-control-point] [data-control-check]'), 10000, 'the point whole');
    for (const [kind, title] of [['notice', 'Färdig grund'], ['visit', 'Rest stomme']]) {
      await p.press(`[data-control-add="${kind}"]`, kind);
      await p.write('[data-control-field="title"]', title);
      await p.press(p.named(t('controlplan.new.create'), ''), 'added');
      await p.until(`[data-control-kind="${kind}"]`, title);
    }
    await letOut(p, '[data-control-doc]', 'the document', async () => { await p.until('[data-control-doc-template]', 'the forms', 20000); await p.press(p.named(t('controlplan.doc.make'), ''), 'make it'); });
    assert.ok(await pdf((await file(p, 'the control plan as PDF')).blob), 'a PDF');
    await letOut(p, '[data-control-json]', 'the exchange file');
    const json = await file(p, 'kontrollplan.json');
    const received = await p.takeIn([new File([json.blob], json.name, { type: 'application/json' })]);
    await note(at);
    await look(p, received.id, 'committee');
    await p.until('[data-committee-check="kanamed"]', 'the committee\'s questions', 15000);
    assert.deepEqual(p.all('[data-committee-check]').filter((x) => x.getAttribute('data-committee-ok') !== 'true').map((x) => x.getAttribute('data-committee-check')), [], 'nothing is lacking');
  }, LONG);

  part('the start notice after the technical consultation', async (assert, p) => {
    await look(p, made.moved, 'control-plan');
    await p.press('[data-control-facts-edit]', 'project and organisation');
    for (const [k, v] of [['consultation', day(-2)], ['adopted', day(0)], ['decision', 'Startbesked 12'], ['committee', 'Byggnadsnämnden'], ['start', day(-1)]]) await p.write(`[data-control-field="${k}"]`, v);
    await save(p); await closed();
    await waitFor(() => levels(p).includes('start.before'), 10000, 'a start before the notice is told');
    await p.press('[data-control-facts-edit]', 'the start mended');
    await p.write('[data-control-field="start"]', day(7));
    await save(p); await closed();
    await waitFor(() => !levels(p).some((c) => /start|consultation/.test(c)), 10000, 'in order');
    const steps = await D.require('data/process-guide').marks(made.moved);
    assert.ok(steps.start && steps.start.ok === true, 'the step in the process guide');
  });

  part('a control done on the phone comes back as a verification with its deviation', async (assert, p, at) => {
    const plan = D.require('data/control-plan');
    const mobile = D.require('mobile/app'); const fieldForm = D.require('data/field-form'); const idb = D.require('platform/storage/idb');
    await look(p, made.moved, 'control-plan');
    await letOut(p, '[data-control-phone]', 'the phone');
    const pending = await waitFor(() => p.shell.store.get().devicesPending, 20000, 'the form for the phone');
    const form = (await fieldForm.readPackage(pending.blob)).manifest.form;
    await note(at);
    const point = (await plan.list(made.moved)).find((x) => x.kind === 'point');
    const phone = document.createElement('div'); phone.style.cssText = 'position:absolute; left:-10000px; top:0; width:360px; height:800px;'; document.body.appendChild(phone);
    let app = null;
    try {
      p.shell.store.set({ devicesPending: null });
      app = await mobile.start(phone, { hash: '' });
      const kept = await mobile.keep(pending.blob, pending.name, 'Datorn');
      app.state.bundles = await mobile.listBundles();
      await app.field.adopt(kept);
      await app.field.open((await mobile.listBundles()).find((x) => x.kind === 'form' && x.form.id === form.id));
      (await waitFor(() => phone.querySelector(`[data-kp-point="${point.guid}"]`), 8000, 'the point on the phone')).click();
      await waitFor(() => phone.querySelector(`[data-kp-head="${point.guid}"]`), 5000, 'its form');
      const set = (name, value) => { const el = /** @type {any} */ (phone.querySelector(`[data-field="${name}"]`)); el.value = value; el.dispatchEvent(new Event(el.tagName === 'DM-SELECT' ? 'change' : 'input', { bubbles: true })); };
      set('resultat', 'fail'); set('anmarkning', 'En stång saknas'); set('atgard', 'Lägg i stången');
      /** @type {any} */ (Array.from(phone.querySelectorAll('dm-button')).find((x) => x.getAttribute('label') === t('common.save')).querySelector('button')).click();
      await waitFor(() => app.field.rows.length === 1, 8000, 'kept on the phone');
      const back = (await app.field.packages(app.field.rows))[0];
      const opening = D.require('ui/share/bundle').receiveFile(p.shell.ctx, new File([back.data], back.name, { type: 'application/zip' }));
      const go = await waitFor(() => Array.from(document.querySelectorAll('dialog[open] .dm-dialog-actions dm-button button')).pop(), 8000, 'the rows to take in');
      /** @type {any} */ (go).click();
      await opening;
    } finally {
      if (app) {
        for (const r of await idb.getSetting('mobile.field.rows.' + form.id, []) || []) for (const ph of r.photos || []) await idb.deleteBlob('mfield:' + ph.name);
        await idb.setSetting('mobile.field.rows.' + form.id, []); await idb.setSetting('mobile.field.draft.' + form.id, null);
        app.destroy();
        for (const x of await mobile.listBundles()) await mobile.removeBundle(x.id);
      }
      phone.remove();
    }
    await look(p, made.moved, 'control-plan');
    await p.press('[data-control-fromphone]', 'Från telefonen', 20000);
    await p.until('[data-control-kind="deviation"]', 'the deviation in the plan', 20000);
    await note(at);
    const rows = await plan.list(made.moved);
    const done = rows.find((x) => x.guid === point.guid);
    assert.deepEqual([done.status, done.verifications.map((v) => [v.result, v.note])], ['deviation', [['fail', 'En stång saknas']]], 'the verification');
    assert.equal(rows.find((x) => x.kind === 'deviation').action, 'Lägg i stången', 'and what is to be done');
    assert.deepEqual(p.asked, [], 'nothing asked for or fetched on the whole way');
  }, LONG);
  end();
})();
