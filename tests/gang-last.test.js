// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through the last names that no test had pressed (P-2097): a load's note and an earlier logbook's file, a whole diverging track moved along, another profile
 * at the end of a sweep, a sign's board material, the picture on the terrain kept in the model, and the maps read for a view. The services are stood in for: nothing goes to the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { walk, take, waitFor, wait } = D.require('tests/gang'); const { draw } = D.require('tests/gang-steps');
  const w = walk(test, 'last'); const { step, end } = w;
  const G = (/** @type {number} */ n) => '0Las' + String(n).padStart(18, '0');
  const wallOf = (/** @type {string} */ text) => Number((/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\(/m.exec(text) || [])[1]);
  const withLines = (/** @type {string} */ text, /** @type {string[]} */ lines) => text.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines.join('\n') + '\nENDSEC;' + gap + 'END-ISO');
  const steps = (/** @type {any} */ g) => g.seen('.dm-right [data-ai-changes] li').map((/** @type {any} */ x) => x.textContent.replace(/\s+/g, ' ').trim());
  /** The tool's card: in the panel to the right, and in a narrow window above the plan. */
  const card = (/** @type {any} */ g) => { const x = g.root.querySelector('[data-model-tools-build]'); return x ? g.read(x.closest('.dm-right') ? '.dm-right' : '.dm-center') : ''; };
  /** In a narrow window the panel to the right lies over the drawing: put away before the tool is used on. */
  const aside = async (/** @type {any} */ g) => { if (innerWidth < 1100 && g.names('').includes('Stäng panelen')) { await g.press('Stäng panelen'); await wait(400); } };
  /** What the person picks in the computer's own dialog. */
  async function picking(/** @type {File[]} */ given, /** @type {() => Promise<any>} */ fn) { const files = D.require('platform/files'); const real = files.pick; files.pick = async () => given; try { return await fn(); } finally { files.pick = real; } }
  /** Loggbok over the model, read and led to a section. */
  async function logbook(/** @type {any} */ g, /** @type {string} */ section) {
    await g.press('Data', { last: true }); await wait(300); await g.press('Loggbok', { inside: '.dm-menu' }); await waitFor(() => g.root.querySelector(`[data-logbook-section="${section}"]`), 30000, 'the logbook'); await wait(1500);
  }
  /** A tool of the menu Lägg till. */
  async function tool(/** @type {any} */ g, /** @type {string} */ name) {
    const m = await waitFor(() => g.root.querySelector('[data-model-tools-group="build"]'), 20000, 'Lägg till'); const it = m.items().flatMap((/** @type {any} */ x) => [x].concat(x.items || [])).find((/** @type {any} */ x) => x.id === name); if (!it) throw new Error('no tool ' + name); it.onSelect(); await wait(600);
  }

  step('Bifoga vågsedel (Avfall, ett lass)', async (assert, g) => {
    const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }); const text = withLines(plain, [`#97001=IFCWORKSCHEDULE('${G(1)}',$,'Avfallsplan',$,$,'WASTE','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);`,
      `#97002=IFCTASK('${G(2)}',$,'Tegel',$,$,$,$,$,$,.F.,$,$,.DISPOSAL.);`, `#97003=IFCRELASSIGNSTOCONTROL('${G(3)}',$,$,$,(#97002),$,#97001);`, `#97004=IFCRELASSIGNSTOPROCESS('${G(4)}',$,$,$,(#${wallOf(plain)}),$,#97002,$);`]);
    const ds = await draw(g, w, text, 'avfall.ifc', 'Gångens avfall'); await logbook(g, 'waste'); await g.press('Utfört', { inside: '[data-logbook-section="waste"]' }); await wait(300);
    await picking([new File(['95 kg'], 'sedel.txt', { type: 'text/plain' })], () => g.press('Bifoga vågsedel')); await waitFor(() => g.names('[data-logbook-section="waste"]').includes('sedel.txt'), 5000, 'the note by its name');
    const f = g.seen('[data-logbook-section="waste"] input').find((/** @type {any} */ x) => /kg/i.test((x.labels && x.labels[0] && x.labels[0].textContent) || x.getAttribute('aria-label') || '')); assert.ok(f, 'the weight: ' + g.read('[data-logbook-section="waste"]').slice(0, 600)); await g.write(f, '95');
    await g.press('Lägg till lasset'); await waitFor(async () => (await D.require('data/log-files').list(ds.id)).length === 1, 15000, 'the note kept; ' + g.read('[data-logbook-section="waste"]').slice(0, 600)); const [kept] = await D.require('data/log-files').list(ds.id); assert.equal(kept.name, 'sedel.txt');
    const said = steps(g); assert.ok(said.some((/** @type {string} */ x) => x.includes('sedel.txt')), 'the note in a step: ' + said.join(' | ')); return said.join(' | ');
  }, 240000);

  step('Välj en loggbok (Fortsätt från en tidigare loggbok)', async (assert, g) => {
    const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }); const wall = wallOf(plain); const old = withLines(plain, [`#97001=IFCWORKSCHEDULE('${G(1)}',$,'Loggbok',$,$,'LOGBOOK','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.ACTUAL.);`, `#97002=IFCTASK('${G(2)}',$,'Putsning','Hela fasaden',$,$,$,'COMPLETED',$,.F.,$,#97005,.MAINTENANCE.);`,
      "#97005=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2025-05-12T00:00:00',$,1.);", `#97003=IFCRELASSIGNSTOCONTROL('${G(3)}',$,$,$,(#97002),$,#97001);`, `#97004=IFCRELASSIGNSTOPROCESS('${G(4)}',$,$,$,(#${wall}),$,#97002,$);`]);
    await D.ensure(['ai', 'analysera', 'import', 'export', 'draw']); const was = await take(old, 'forra.ifc', { format: 'model' }, 'Gångens förra hus'); w.at.made.push(was.id); const book = D.require('analysis/logbook'); const data = JSON.stringify(book.dataOf(book.build(await book.gather(was.id), { name: 'Förra', date: '2026-06-01' })));
    await draw(g, w, plain, 'nya.ifc', 'Gångens nya hus'); await logbook(g, 'follow'); await picking([new File([data], 'loggboken.json')], () => g.press('Välj en loggbok')); const box = await waitFor(() => g.seen('[data-log-follow-event] input')[0], 30000, 'the event of the file; ' + g.read('[data-log-follow]').slice(0, 600)); assert.ok(g.read('[data-log-follow]').includes('Putsning'));
    const why = await g.at(box); assert.equal(why, ''); await g.press('Lägg bland ändringarna'); await waitFor(() => steps(g).some((/** @type {string} */ x) => x.includes('Putsning')), 20000, 'the event in Ändringar; ' + g.read('[data-log-follow]').slice(0, 600)); return steps(g).join(' | ');
  }, 240000);

  step('Flytta hela stickspåret (Rita om efter linjen)', async (assert, g) => {
    const text = await D.require('tests/fixtures/turnout-fixture').text(); const { alignments } = await D.require('data/ifc-step').details('alignments', 'gang-last', async () => new TextEncoder().encode(text)); const [main, branch] = alignments; const drafts = D.require('data/alignment-draft').draftOf;
    const ds = await draw(g, w, text, 'vaxel.ifc', 'Gångens växel'); const longer = drafts(branch).horizontal.concat({ type: 'line', length: 200, start_radius: null, end_radius: null });
    g.shell.store.set({ openModelAi: { datasetId: ds.id, mode: 'change', steps: [{ tool: 'edit_alignment', args: { id: branch.guid, horizontal: longer } }, { tool: 'edit_alignment', args: { id: main.guid, start: [90, 70] } }] } }); await waitFor(() => steps(g).length === 2, 30000, 'the lines changed; ' + g.read('.dm-right').slice(0, 500));
    await aside(g); await tool(g, 'lineredraw'); await waitFor(() => /Flytta hela stickspåret/.test(card(g)), 30000, 'the switch'); const before = card(g); await g.press('Flytta hela stickspåret'); await wait(500); g.say('before: ' + before.slice(0, 700)); g.say('after: ' + card(g).slice(0, 700));
    assert.ok(/Växel 1/.test(g.read('[data-model-tools-build="lineredraw.follows"]')), 'the turnout comes along'); const n = steps(g).length; await aside(g); await g.press('Rita om'); await waitFor(() => steps(g).length > n, 20000, 'the track moved'); return steps(g).join(' | ');
  }, 240000);

  step('I slutet × mm (Svep längs linje, egen profil)', async (assert, g) => {
    await draw(g, w, D.require('tests/fixtures/changed-road-fixture').text, 'svep.ifc', 'Gångens svep'); await tool(g, 'sweep'); await g.choose('Del', 'Egen profil'); await wait(300); await g.press('Rita profil'); await waitFor(() => g.top(), 10000, 'the profile\'s dialog'); await g.choose('Börja från', 'Vinkel'); await wait(300); await g.press('Använd profilen', { inside: 'dialog[open]' }); await wait(500);
    await g.press('Annan profil i slutet'); await waitFor(() => g.top(), 10000, 'the end\'s dialog'); const cells = g.seen('dialog[open] [data-profile-cell] input'); const high = Math.max(...cells.map((/** @type {any} */ x) => Number(x.value.replace(',', '.')) || 0)); assert.ok(high > 0, 'measures');
    for (let i = 0; i < cells.length; i++) { const x = g.seen('dialog[open] [data-profile-cell] input')[i]; if (Number(x.value.replace(',', '.')) === high) await g.write(x, String(high * 2)); } await g.press('Använd profilen', { inside: 'dialog[open]' }); await wait(500);
    const button = g.names('').find((/** @type {string} */ x) => /^I slutet /.test(x)); assert.ok(button && /^I slutet \d+(,\d)? × \d+(,\d)? mm$/.test(button) && button.replace(/[^\d×]/g, '').split('×').some((/** @type {string} */ v) => Number(v) === high * 2), 'its measures: ' + button + ' of ' + high);
    await g.press(button); await waitFor(() => g.top(), 10000, 'opened again'); assert.ok(g.seen('dialog[open] [data-profile-cell] input').some((/** @type {any} */ x) => Number(x.value.replace(',', '.')) === high * 2), 'the profile at the end as it was left'); await g.press('Använd profilen', { inside: 'dialog[open]' }); await wait(300);
    await g.press('Längs hela linjen'); await waitFor(() => steps(g).length === 1, 15000, 'the sweep; ' + g.read('.dm-right').slice(0, 900)); return button + ': ' + steps(g).join(' | ');
  }, 240000);

  step('Tavlans material (Vägmärke)', async (assert, g) => {
    await draw(g, w, D.require('tests/fixtures/changed-road-fixture').text, 'marke.ifc', 'Gångens vägmärke'); await g.press('2D'); await waitFor(() => { const m = /** @type {any} */ (g.root.querySelector('[data-model-plan] .dm-model-plan-map')); return m && m._dmStorey; }, 60000, 'the plan; ' + g.read('.dm-center').slice(0, 400)); await wait(1000); await tool(g, 'roadsign');
    if (!g.seen('[data-model-tools-build="roadsign.board"]').length) { await g.press(/^Fler alternativ/, { inside: g.root.querySelector('.dm-center [data-model-tools-build]') ? '.dm-center' : '.dm-right' }); await wait(300); } await g.write('Tavlans material', 'Plywood');
    const at = [125, 64.4]; const now = /** @type {any} */ (g.root.querySelector('[data-model-plan] .dm-model-plan-map'))._dmStorey; now.map.updateSize(); if (now.fit) now.fit(); await wait(800); now.map.renderSync(); const el = now.map.getViewport(); const px = now.pixelOf(at); const b = el.getBoundingClientRect(); const x = b.left + px[0]; const y = b.top + px[1]; const hit = document.elementFromPoint(x, y); assert.ok(hit && el.contains(hit), 'the line in the plan at ' + px + ' of ' + b.width + ' x ' + b.height);
    const target = /** @type {any} */ (hit); target.setPointerCapture = () => {}; for (const type of ['pointermove', 'pointerdown', 'pointerup']) target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, isPrimary: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: x, clientY: y }));
    await waitFor(() => steps(g).length > 3, 20000, 'the sign; ' + g.read('.dm-right').slice(0, 900)); const said = steps(g); assert.ok(said.some((/** @type {string} */ s) => /Plywood/.test(s)), 'the board of plywood: ' + said.join(' | ')); return said.join(' | ');
  }, 240000);

  /** An image of 8 by 8 pixels in the place of the service's. */
  async function image() { const c = document.createElement('canvas'); c.width = 8; c.height = 8; /** @type {any} */ (c.getContext('2d')).fillRect(0, 0, 8, 8); return /** @type {Blob} */ (await new Promise((done) => c.toBlob(done))); }
  /** The orthophoto and the topographic map stood in for, each asked view kept. */
  async function services(/** @type {(asked: any[]) => Promise<any>} */ fn, bounds = null) {
    await D.ensure(['kontrollera']); const cog = D.require('api/orthophoto-cog'); const topo = D.require('api/topo-map'); const choice = D.require('ui/viz/basemap-choice'); const photos = D.require('viz/orthophotos'); const blob = await image(); const asked = /** @type {any[]} */ ([]); const was = { cog: cog.load, topo: topo.load, ensure: choice.ensure, ready: photos.ready };
    const answer = (/** @type {string} */ what, /** @type {string} */ words) => async (/** @type {number[]} */ box) => { asked.push([what, box]); return { url: URL.createObjectURL(blob), blob, bounds: bounds || [[box[1], box[0]], [box[3], box[2]]], resolution: 0.16, years: [2025], items: [{}], grid: 3857, attribution: words }; };
    cog.load = /** @type {any} */ (answer('ortho', 'Ortofoto © Lantmäteriet (2025)')); topo.load = /** @type {any} */ (answer('topo', 'Topografisk webbkarta © Lantmäteriet')); choice.ensure = async () => true; photos.ready = () => true;
    try { return await fn(asked); } finally { cog.load = was.cog; topo.load = was.topo; choice.ensure = was.ensure; photos.ready = was.ready; }
  }

  step('Spara bilden i modellen (Planen på platsen)', async (assert, g) => {
    const geo = D.require('data/geo'); const corner = (/** @type {number} */ e, /** @type {number} */ n) => { const ll = geo.swerefToWgs84(e, n, 3006); return [ll[1], ll[0]]; };
    return services(async (asked) => {
      const ds = await draw(g, w, D.require('tests/fixtures/terrain-fixture').text(), 'mark.ifc', 'Gångens mark'); await g.press('Visa', { last: true }); await wait(300); g.say('the menu: ' + g.names('.dm-menu').join(' | ')); await g.press('Planen på platsen', { inside: '.dm-menu' }); await g.press('Ortofoto på terrängen', { ms: 30000 }); await waitFor(() => asked.length === 1, 20000, 'the picture asked for');
      const from = g.saved.length; await g.press('Spara bilden i modellen', { ms: 30000 }); const file = await g.file(from); g.say('the file: ' + JSON.stringify(Object.keys(file))); await waitFor(() => steps(g).length === 1, 20000, 'the step; ' + g.read('.dm-right').slice(0, 600)); const own = await D.require('data/model').rowsOf(ds.id, "select name from _files where kind = 'texture'"); assert.equal(own.length, 1, 'the picture is kept with the model'); return steps(g).join(' | ');
    }, /** @type {any} */ ([corner(673960, 6580040), corner(674040, 6579960)]));
  }, 240000);

  step('Hämta kartan för vyn, Hämta ortofoto för vyn', async (assert, g) => services(async (asked) => {
    const ds = await take('namn;lat;lon\nA;59.33;18.05\nB;59.331;18.053\n', 'punkter.csv', {}, 'Gångens punkter'); w.at.made.push(ds.id); await g.show(ds, 'bearbeta'); await g.press('Karta'); await wait(1500);
    for (const [name, button, what] of [[/^Ortofoto – Lantmäteriet/, 'Hämta ortofoto för vyn', 'ortho'], [/^Topografisk webbkarta – Lantmäteriet \(fil\)/, 'Hämta kartan för vyn', 'topo']]) {
      await g.choose('Tjänst', name); await waitFor(() => asked.some((x) => x[0] === what), 20000, 'read when it is chosen'); await wait(800); const n = asked.length; await g.press(/^(\+|Zooma in)/, { inside: '.dm-center' }); await wait(1200);
      const before = asked.length; assert.equal(before, n, 'a move alone reads nothing'); await g.press(String(button)); await waitFor(() => asked.length === before + 1 && asked[before][0] === what, 20000, 'read for the new view'); assert.ok(asked[before][1][2] - asked[before][1][0] < asked[before - 1][1][2] - asked[before - 1][1][0], 'a smaller view'); await wait(500);
    }
    assert.ok(!g.seen('.dm-toast').some((/** @type {any} */ x) => /fel|gick inte/i.test(x.textContent)), g.read('.dm-toast')); return asked.map((x) => x[0]).join(' ');
  }), 240000);
  step('Kablar där modellen inte anger ledaren (Elgrupper)', async (assert, g) => {
    const m = D.require('tests/fixtures/electric-net').make('IFC4', {}); const text = m.text.replace("'CrossSectionalArea',$,IFCAREAMEASURE(10.0E-6)", "'OuterDiameter',$,IFCAREAMEASURE(10.0E-6)"); assert.ok(text !== m.text); const ds = await take(text, 'el.ifc', { format: 'model' }, 'Gångens el'); w.at.made.push(ds.id);
    await g.show(ds, 'analysera'); await wait(800); await g.press('Energi, klimat och livslängd'); await wait(400); const more = D.t('common.tabs.more'); if (!g.names('.dm-center').includes('Elgrupper')) { await g.press(more, { inside: '.dm-center', last: true }); await wait(300); } await g.press('Elgrupper'); await waitFor(() => g.seen('[data-elload-asked]').length, 60000, 'the cables; ' + g.read('.dm-center').slice(0, 600)); const box = '[data-elload-asked]'; if (!g.seen('[data-elload-area]').length) await g.press(/^Kablar där modellen inte anger ledaren/);
    assert.deepEqual([g.seen(box)[0].getAttribute('data-elload-asked'), g.seen('[data-elload-area]').length, g.seen('[data-elload-metal]').length], ['1', 1, 0], 'one type, asked for its area and not for the material the model has: ' + g.read(box));
    const drop = () => g.read('[data-elload]'); const before = drop(); await g.write('Ledararea (mm²)', '10'); await waitFor(() => drop() !== before, 10000, 'counted anew'); const e = D.require('analysis/electrical-load'); assert.deepEqual(Object.entries((await e.choice(ds.id)).cables), [['Typ K4', { area: 10, metal: '' }]]); await D.require('platform/storage/idb').deleteSetting('electric.' + ds.id).catch(() => {}); return g.read(box);
  }, 120000);
  end();
})();
