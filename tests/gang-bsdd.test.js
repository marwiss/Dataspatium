// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through bSDD in Kontrollera against an answer made up here (tests/fixtures/bsdd-service): the dictionaries, the check, a class taken into an IDS file and out of it, and the file opened in Kontrollera.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { walk, take, waitFor, wait, say } = D.require('tests/gang');
  void take; void waitFor; void wait; void say;
  const w = walk(test, 'bsdd'); const { step, end } = w; const fixture = D.require('tests/fixtures/bsdd-service'); let ds = /** @type {any} */ (null);
  async function card(g) {
    await D.ensure(['kontrollera', 'ai']); D.require('api/bsdd').setBase(fixture.BASE); if (!ds) { ds = await fixture.made(); w.at.made.push(ds.id); } await g.show(ds, 'kontrollera'); await wait(600); if (!g.seen('[data-check-group]').length) await g.press('Alla kontroller', { ms: 20000 });
    if (!g.seen('[data-check-open="bsdd"]').length) await g.write('Sök kontroll', 'bsdd'); // the groups start folded: found by its name
    const row = await waitFor(() => g.seen('[data-check-open="bsdd"]')[0], 20000, 'the row; ' + g.names('.dm-center').join(' | ')); const why = await g.at(row); if (why) throw new Error('the row is ' + why); await waitFor(() => g.names().includes('Pröva mot bSDD'), 10000, 'the card; ' + g.names().join(' | '));
  }
  step('Pröva mot bSDD', async (assert, g) => {
    await card(g); await g.press('Pröva mot bSDD'); const box = await waitFor(() => g.seen('[data-bsdd-result]')[0], 30000, 'the result; ' + g.read('.dm-right')); const said = box.innerText.replace(/\s+/g, ' '); g.say('the result: ' + said); assert.ok(/LoadBearing|Fire|Stud|V1/.test(said), said); return said.slice(0, 500);
  });
  step('Ordböcker', async (assert, g) => {
    await card(g); if (!g.seen('[data-bsdd-result]').length) await g.press('Pröva mot bSDD'); await wait(800); if (g.names().includes('Ordböcker')) { await g.press('Ordböcker'); await wait(600); return g.read('.dm-right').slice(0, 400); }
    // A system without an address is what the button is for: a second model has one.
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }); const wall = /#(\d+)=\s*IFCWALL/.exec(text)[1]; const own = text.replace(/ENDSEC;\s*END-ISO/, `#990001=IFCCLASSIFICATION('Bolaget','1',$,'Hus',$,$,$);\n#990002=IFCCLASSIFICATIONREFERENCE($,'V1','Inner wall',#990001,$,$);\n#990003=IFCRELASSOCIATESCLASSIFICATION('0Gang0000000000000bsdd',$,$,$,(#${wall}),#990002);\nENDSEC;\nEND-ISO`);
    ds = await take(own, 'utanadress.ifc', { format: 'model' }, 'Utan adress'); w.at.made.push(ds.id); await card(g); await g.press('Pröva mot bSDD'); await waitFor(() => g.names().includes('Ordböcker'), 20000, 'Ordböcker; ' + g.read('.dm-right')); g.say('before: ' + g.read('[data-bsdd-unread]')); await g.press('Ordböcker'); await wait(800); const sel = await waitFor(() => g.seen('[data-bsdd-unread] dm-select')[0], 10000, 'the dictionaries'); const offers = sel.options.map((o) => o.label); assert.ok(offers.some((o) => /^Hus 1\.0/.test(o)), offers.join(' | '));
    await g.choose(sel, offers.find((o) => /^Hus 1\.0/.test(o))); await wait(1500); const said = g.read('.dm-right'); g.say('with the dictionary said: ' + said.slice(0, 1200)); return offers.join(' | ');
  });
  step('Ta bort ur filen, Öppna i Kontrollera', async (assert, g) => {
    await card(g); const label = D.t('bsddids.open'); await g.press(label); await waitFor(() => g.top(), 8000, 'the dialog'); g.say('the dialog: ' + g.read()); await g.write(D.t('profile.bsdd.search'), 'vägg'); g.say('buttons: ' + g.names().join(' | ')); await g.press(/^Sök/, { inside: 'dialog[open]' }); await wait(800); g.say('found: ' + g.names().join(' | ') + ' // ' + g.read()); await g.press(new RegExp('^' + D.t('bsddids.take') + '$'), { inside: 'dialog[open]' }); await wait(800); g.say('taken: ' + g.names().join(' | '));
    const box = await waitFor(() => g.seen('[data-bsdd-taken]')[0], 8000, 'the class taken; ' + g.read()); if (!g.names().includes('Ta bort ur filen')) await g.at(box.querySelector('summary, button, [role="button"]')); await g.press('Ta bort ur filen'); await wait(200); assert.equal(g.seen('[data-bsdd-taken]').length, 0, 'gone from the file'); await g.press(new RegExp('^' + D.t('bsddids.take') + '$'), { inside: 'dialog[open]' }); await wait(600);
    const go = g.names().filter((x) => /[Gg]ör|[Ss]kapa|[Ss]para/.test(x)); g.say('ways on: ' + go.join(' | ')); await g.press(go[go.length - 1]); await wait(1500); g.say('after: ' + g.names().join(' | ').slice(0, 900) + ' // ' + g.read('.dm-toast')); const made = g.shell.store.get().datasets.find((d) => d.kind === 'ids'); if (made) w.at.made.push(made.id); await g.press('Öppna i Kontrollera'); await wait(1500); const st = g.shell.store.get(); return `${st.mode}, ${made && made.name}, chosen ${st.selectedId === (made && made.id)}`;
  });
  test('gang bsdd: put back', async () => { D.require('api/bsdd').setBase(null); return 'ok'; });
  end();
})();
