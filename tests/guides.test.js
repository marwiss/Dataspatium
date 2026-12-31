// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The guides for whoever tries the app out (P-2721, P-2722): what they call the app's texts is what the app says, their links lead
 * somewhere, and their steps are walked in the app as they are written, by the names read on the screen. An AI is a mock here, and
 * nothing is fetched. Each walk is made in Swedish, English and German. The steps that read shapes or change a model need Python (?python=1).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test, restores } = D.require('tests/harness');
  restores('ai.lastProvider', 'ai.section', 'kontrollera.every', 'kontrollera.checks');
  const { start, waitFor, wait } = D.require('tests/person');
  const a11y = D.require('tests/a11y');
  const i18n = D.require('ui/i18n');
  const t = i18n.t;
  const LANGS = /** @type {Array<'sv'|'en'|'de'>} */ (['sv', 'en', 'de']);
  const GUIDES = ['testa', 'ifc-klasser', 'fraga-modellen', 'ofullstandigt-underlag'];
  const say = (/** @type {string} */ text) => console.log('DATASPATIUM-LOG: GUIDE | ' + text.replace(/\s+/g, ' ').slice(0, 900));
  const squash = (/** @type {any} */ s) => String(s || '').replace(/\s+/g, ' ').trim();

  test('guides: what stands in italics is a text of the app, every link leads to a section, and the languages say the same (P-2721, P-2740)', async (assert) => {
    const help = D.require('ui/help');
    await i18n.loadLanguage('en'); await i18n.loadLanguage('de');
    /** @type {Record<string, any>} */ const made = {};
    for (const lang of LANGS) {
      const book = await help.load(lang);
      const texts = Object.values(D.require('i18n/' + lang)).filter((v) => typeof v === 'string');
      const plain = new Set(texts);
      // A text with a part that varies: {n} stands for anything.
      const varied = texts.filter((v) => /\{\w+\}/.test(v) && v.replace(/\{[^{}]*\}/g, '').trim().length > 5).map((v) => new RegExp('^' + v.split(/\{[^{}]*\}/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+') + '$'));
      // The whole handbook in German: tests/named-texts.test.js reads the Swedish and the English one.
      const ids = lang === 'de' ? book.docs.filter((/** @type {any} */ d) => d.lang === 'de').map((/** @type {any} */ d) => d.id) : GUIDES;
      if (lang === 'de') assert.ok(ids.length >= 28, 'the short handbook is shown in German: ' + ids.length);
      for (const id of ids) {
        const text = String(await D.assets.loadText(`docs/${lang}/${id}.md`)).replace(/\r/g, '');
        const said = Array.from(text.replace(/`[^`]*`/g, '').replace(/\*\*[^*]+\*\*/g, '').matchAll(/\*([^*]+)\*/g), (m) => squash(m[1]));
        const wrong = said.filter((s) => s.split(' > ').some((x) => !plain.has(x) && !varied.some((re) => re.test(x))));
        assert.deepEqual(wrong, [], `${lang}/${id}: not what the app says`);
        const lost = Array.from(text.matchAll(/\]\(([^)\s]+)\)/g), (m) => m[1]).filter((x) => !/^https:/.test(x)).filter((x) => {
          const [file, hash] = x.split('#'); const doc = book.byId.get(file ? file.replace(/\.md$/, '') : id);
          return !doc || (hash && !doc.sections.some((/** @type {any} */ s) => s.slug === decodeURIComponent(hash)));
        });
        assert.deepEqual(lost, [], `${lang}/${id}: links that lead nowhere`);
        made[lang + id] = { lang: book.byId.get(id).lang, labels: said.length, sections: book.byId.get(id).sections.length, words: text.split(/\s+/).length };
      }
    }
    for (const id of GUIDES) for (const lang of ['en', 'de']) {
      assert.equal(made[lang + id].lang, lang, `${id} is shown in its own language`);
      assert.equal(made['sv' + id].sections, made[lang + id].sections, `${lang}/${id}: as many sections`); assert.equal(made['sv' + id].labels, made[lang + id].labels, `${lang}/${id}: as many of the app's texts`);
    }
    return JSON.stringify(made);
  }, 30000);

  // ---- a person who follows a guide ----
  const V = { p: /** @type {any} */ (null), before: /** @type {Set<string>} */ (new Set()), undo: /** @type {Array<() => any>} */ ([]) };
  const OWN = i18n.language();
  /** What the person writes, in the language of the guide. */
  const WORDS = {
    sv: { part: 'byggdelsdel', sand: 'Sandbädd', doors: 'Hur många dörrar har modellen, och i vilka våningar står de?', answer: 'Modellen har 5 dörrar', house: 'Guidens hus', brief: 'Ett litet bostadshus i tegel från 1920-talet, sadeltak.', high: 'Hur hög är en våning?', unknown: 'Vet inte', guess: 'Jag antar 2,7 m.' },
    en: { part: 'element part', sand: 'Sand bedding', doors: 'How many doors does the model have, and on which storeys are they?', answer: 'The model has 5 doors', house: 'The guide\'s house', brief: 'A small brick house from the 1920s, gable roof.', high: 'How high is a storey?', unknown: 'Don\'t know', guess: 'I assume 2.7 m.' },
    de: { part: 'element part', sand: 'Sandbett', doors: 'Wie viele Türen hat das Modell, und in welchen Geschossen stehen sie?', answer: 'Das Modell hat 5 Türen', house: 'Das Haus der Anleitung', brief: 'Ein kleines Backsteinhaus aus den 1920er Jahren, Satteldach.', high: 'Wie hoch ist ein Geschoss?', unknown: 'Weiß ich nicht', guess: 'Ich nehme 2,7 m an.' },
  };
  /** The app started in a language, as after the reload that a choice of language makes. @param {'sv'|'en'|'de'} lang */
  async function begin(lang) {
    if (V.p && i18n.language() === lang) return V.p;
    await end();
    await i18n.loadLanguage(lang); i18n.setLanguage(lang, { persist: false });
    V.before = new Set((await D.require('data/datasets').list('all')).map((/** @type {any} */ d) => d.id));
    V.p = await start();
    return V.p;
  }
  async function end() {
    if (!V.p) return;
    await V.p.leave(); V.p = null;
    for (const f of V.undo.splice(0).reverse()) await f();
    const datasets = D.require('data/datasets');
    for (const d of await datasets.list('all')) if (!V.before.has(d.id)) await datasets.remove(d.id).catch(() => {});
  }
  const PRESSED = 'button, a[href], summary, [role="tab"], [role="treeitem"], [role="menuitem"]';
  const shown = (/** @type {Element} */ el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && a11y.exposed(el); };
  /** What can be pressed and is called that, in a dialog first. @param {string} name @param {string} [inside] */
  function named(name, inside = '') {
    const all = (inside.startsWith('dialog') ? Array.from(document.querySelectorAll(inside + ' :is(' + PRESSED + ')')) : V.p.all((inside ? inside + ' ' : '') + ':is(' + PRESSED + ')')).concat(Array.from(document.querySelectorAll('.dm-menu ' + ':is(' + PRESSED + ')'))).filter(shown);
    all.reverse();
    // A source's name is followed by what it is, in the same button.
    return all.find((/** @type {Element} */ el) => squash(a11y.nameOf(el)) === name || squash(el.textContent) === name) || all.find((/** @type {Element} */ el) => squash(a11y.nameOf(el)).startsWith(name + ' ')) || null;
  }
  /** A panel in sight: in a narrow window it is a sheet that its button at the top opens. @param {'left'|'right'} side */
  async function pane(side) {
    if (shown(await waitFor(() => V.p.see('.dm-' + side), 10000, 'the panel ' + side))) return;
    await press(t('shell.toggle.' + side)); await waitFor(() => shown(V.p.see('.dm-' + side)), 5000, 'the panel ' + side + ' in sight');
  }
  /** @param {string} name @param {string} [inside] @param {number} [ms] */
  async function press(name, inside, ms = 15000) {
    if (inside && inside.startsWith('.dm-left')) await pane('left'); else if (inside && /^(\.dm-right|\[data-ai-panel)/.test(inside)) await pane('right');
    const el = await waitFor(() => { const x = named(name, inside); return x && !x.disabled && x.getAttribute('aria-disabled') !== 'true' && !x.closest('[data-held]') ? x : null; }, ms, `"${name}"${inside ? ' in ' + inside : ''}`)
      .catch((/** @type {any} */ err) => { throw new Error(err.message + '; there is: ' + Array.from(new Set(V.p.all((inside ? inside + ' ' : '') + ':is(' + PRESSED + ')').filter(shown).map((/** @type {Element} */ x) => squash(a11y.nameOf(x)).slice(0, 40)))).slice(0, 80).join(' | ')); });
    /** @type {any} */ (el).click(); await wait(80);
  }
  /** Fråga AI, first in the panel to the right, opened: it stays open for the next time once it has been. */
  async function askAi() {
    await pane('right'); await waitFor(() => named(t('ai.button'), '.dm-right'), 60000, 'Fråga AI');
    for (let i = 0; i < 2 && !aiPanel(); i++) { await press(t('ai.button'), '.dm-right', 60000); await waitFor(aiPanel, 3000, 'the panel').catch(() => null); }
  }
  const aiPanel = () => V.p.see('[data-ai-panel]');
  /** A field of the app by its label. @param {string} label */
  const field = (label) => V.p.all('dm-input, dm-select, dm-switch').reverse().find((/** @type {any} */ x) => shown(x) && squash(x.getAttribute('label') || x.label || x.getAttribute('aria-label')) === label) || null;
  /** @param {string} label @param {string} value the text of a choice, or what is written */
  async function fill(label, value) {
    const el = await waitFor(() => field(label), 10000, `the field "${label}"`);
    if (el.matches('dm-select')) {
      const o = await waitFor(() => (el.isConnected ? el : field(label)).options.find((/** @type {any} */ x) => squash(x.label) === value || String(x.value) === value), 10000, `${value} among ${label}: ${(el.options || []).map((/** @type {any} */ x) => x.label).slice(0, 40).join(' | ')}`);
      const now = el.isConnected ? el : field(label); now.value = o.value; now.dispatchEvent(new Event('change', { bubbles: true }));
    } else { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
    await wait(80);
  }
  /** A bundled example taken in from its card, and chosen. @param {string} source its name to the left @param {string} card */
  async function example(source, card) {
    const { p } = V; const had = new Set(p.shell.store.get().datasets.map((/** @type {any} */ d) => d.id));
    await p.mode('inhamta'); await press(source, '.dm-left');
    await press(t('common.import'), card);
    const ds = await waitFor(() => p.shell.store.get().datasets.find((/** @type {any} */ d) => !had.has(d.id)), 60000, 'the example taken in');
    say(`${source}: ${ds.name}, ${ds.schema || ''}`);
    p.shell.store.set({ selectedId: ds.id });
    return ds;
  }
  const python = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  const HOUSE = '[data-example="bjorreds-vangar-hus"]'; const FZK = '[data-sample-model="ac20-fzk-haus"]';

  for (const lang of LANGS) test(`guides: Är IFC-klasserna rätt? in ${lang}, from the checks to a class changed by hand`, async (assert) => {
    if (!python()) return 'skipped: needs Python (?python=1)';
    const p = await begin(lang); const w = WORDS[lang];
    const house = await example(t('examples.title'), HOUSE);
    const { rowsOf } = D.require('data/model');
    const proxies = async () => (await rowsOf(house.id, "select namn from data where typ = 'IfcBuildingElementProxy' order by namn")).map((/** @type {any} */ r) => r.namn);
    say('proxies: ' + (await proxies()).join(', '));
    await p.mode('kontrollera');
    // As the guide says: Alla kontroller is opened first, unless it was left open.
    if (!(await waitFor(() => p.see('[data-checks-every]'), 30000, 'the checks')).open) await press(t('kontrollera.checks.back'), '', 30000);
    // The groups start folded (P-3195), unless the person has opened them before.
    if (!named(t('kontrollera.classes'))) await press(t('checks.group.names'), '', 30000);
    await press(t('kontrollera.classes'), '', 30000);
    await press(t('kontrollera.classes.run'), '', 30000);
    await waitFor(() => p.see('[data-classes-summary], [data-classes-error]'), 400000, 'the report');
    say('the card: ' + squash(p.see('[data-card="classes"]').textContent));
    assert.equal(p.see('[data-classes-check="proxies"]').getAttribute('data-classes-count'), '3');
    // The check that reads the shapes: what it finds is a suspicion, and nothing is changed by looking.
    await press(t('suspects.title'), '', 30000);
    await press(t('suspects.run'), '', 30000);
    await waitFor(() => p.see('[data-suspects-summary], [data-suspects-error]'), 400000, 'the suspected classes');
    const suspects = p.see('[data-card="suspects"]'); say('suspected: ' + squash(suspects.textContent));
    assert.ok(!p.see('[data-suspects-error]'), 'the shapes were read');
    say('suspected, by check: ' + Array.from(suspects.querySelectorAll('[data-suspects-check]'), (/** @type {any} */ x) => x.getAttribute('data-suspects-check') + ' ' + x.getAttribute('data-suspects-count')).join(', '));
    const tick = suspects.querySelector('[data-suspects-row]');
    if (tick) {
      tick.closest('dm-collapsible').querySelector('summary').click(); tick.click();
      await waitFor(() => { const b = named(t('importcheck.take')); return b && !b.disabled; }, 5000, 'the ticked proposal ready for the changes');
      tick.click();
    }
    assert.equal((await proxies()).length, 3, 'nothing changed by itself');
    await p.mode('rita');
    await pane('left');
    const section = await waitFor(() => p.see('.dm-left dm-collapsible[data-pane-section="structure"]'), 60000, 'Struktur');
    if (!section.details.open) section.querySelector('summary').click();
    await waitFor(() => p.see('[data-model-structure-tree] [role="treeitem"]'), 60000, 'the tree');
    await fill(t('model.structure.search'), 'sand bedding');
    const row = await waitFor(() => p.all('[data-model-structure-tree] [role="treeitem"]').find((/** @type {any} */ x) => /sand bedding/.test(x.textContent)), 15000, 'the element in the tree');
    row.click();
    await press(t('element.edit.open'), '.dm-right', 30000);
    await fill(t('element.edit.ifcclass.search'), w.part);
    const to = await waitFor(() => { const x = field(t('element.edit.ifcclass.to')); return x && x.options.some((/** @type {any} */ o) => o.value === 'IfcBuildingElementPart') ? x : null; }, 120000, 'the classes found');
    say(`classes for ${w.part}: ` + to.options.map((/** @type {any} */ o) => o.label).join(' | '));
    await fill(t('element.edit.ifcclass.to'), 'IfcBuildingElementPart').catch((/** @type {any} */ err) => { throw new Error(err.message + ' ' + squash(p.see('.dm-right').textContent).slice(0, 600)); });
    say('the form: ' + squash(p.see('.dm-right').textContent).slice(0, 700));
    await fill(t('element.edit.ifcclass.predefined'), 'USERDEFINED'); await fill(t('element.edit.ifcclass.objecttype'), w.sand);
    await press(t('element.edit.add'), '.dm-right');
    await press(t('ai.change.preview'), '.dm-right', 30000);
    await waitFor(() => p.see('[data-ai-report], [data-changes-error]') && !named(t('ai.change.preview'), '.dm-right [loading]'), 400000, 'the preview');
    say('the preview: ' + squash((p.see('[data-ai-report]') || p.see('[data-changes-error]')).textContent));
    await press(t('ai.change.approve'), '.dm-right', 60000);
    await waitFor(async () => (await proxies()).length === 2, 60000, 'the class changed');
    assert.deepEqual(await proxies(), ['geo-reference', 'origin']);
    return 'ok';
  }, 900000);

  const BASE = 'dataspatium-asset://tests/guides';
  const words = (/** @type {string} */ text) => ({ id: 'm', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 80, output_tokens: 30 } });
  const world = { bodies: /** @type {string[]} */ ([]), script: /** @type {any[]} */ ([]) };
  /** A provider added in the dialog as the guide says, answered by a mock. @param {any[]} script */
  async function mocked(script) {
    const http = D.require('api/http'); const real = http.request; const providers = D.require('ai/providers');
    world.script = script; world.bodies = [];
    D.net.virtual('tests/guides/', async (/** @type {any} */ url) => (String(url).endsWith('/v1/messages') ? { kind: 'text', data: JSON.stringify(world.script.shift() || words('Klart.')), status: 200 } : { kind: 'text', data: '{}', status: 404 }));
    http.request = (/** @type {any} */ req) => { if (String(req.url).startsWith(BASE) && req.body) world.bodies.push(String(req.body)); return real(req); };
    const made = await providers.save({ id: 'guides-mock', kind: 'anthropic', name: 'Mock', baseUrl: BASE + '/', model: 'claude-test' });
    providers.setKey(made.id, 'sk-test-guides');
    V.undo.push(() => { http.request = real; return providers.remove(made.id); });
    D.require('platform/consent').setAsker(async (/** @type {string} */ purpose) => { V.p.asked.push(purpose); return { allow: purpose === 'ai', remember: false }; });
  }

  for (const lang of LANGS) test(`guides: Fråga modellen med AI in ${lang}, from the example model to the answer's elements marked`, async (assert) => {
    const p = await begin(lang); const w = WORDS[lang];
    const ds = await example(t('samples.title'), FZK);
    await p.mode('bearbeta');
    await askAi();
    await waitFor(() => p.see('[data-ai-panel]'), 10000, 'the panel'); await pane('right');
    say('the panel, no provider: ' + squash(p.see('[data-ai-panel]').textContent));
    await press(t('ai.providers.manage'));
    await press(t('ai.providers.add'));
    await waitFor(() => p.see('dialog[open] dm-input') || document.querySelector('dialog[open] dm-input'), 5000, 'the form of a provider');
    say('the provider\'s form: ' + Array.from(document.querySelectorAll('dialog[open] :is(dm-input, dm-select, dm-switch, dm-button)')).map((/** @type {any} */ x) => x.getAttribute('label') || x.label || squash(x.textContent)).join(' | '));
    await press(t('common.cancel'));
    await waitFor(() => { const d = document.querySelector('dialog[open]'); return d && d.textContent.includes(t('ai.providers.title')); }, 5000, 'the list again');
    await press(t('common.close'), 'dialog[open] .dm-dialog-actions');
    await waitFor(() => !document.querySelector('dialog[open]'), 5000, 'the dialog closed');
    const doors = (await D.require('data/model').rowsOf(ds.id, "select id from data where typ = 'IfcDoor' order by id")).map((/** @type {any} */ r) => Number(r.id));
    const count = async (/** @type {string} */ typ) => Number((await D.require('data/model').rowsOf(ds.id, `select count(*) as n from data where typ = '${typ}'`))[0].n);
    assert.deepEqual([doors.length, await count('IfcWindow'), await count('IfcSpace')], [5, 11, 7], 'the answers the guide gives');
    await mocked([{ id: 'm1', content: [{ type: 'tool_use', id: 'u1', name: 'query_elements', input: { ifc_class: 'IfcDoor' } }], stop_reason: 'tool_use', usage: { input_tokens: 80, output_tokens: 30 } },
      words(`${w.answer}: ${doors.map((/** @type {number} */ x) => '#' + x).join(', ')}.`)]);
    // The provider is added: the panel opened anew knows it.
    await press(t('ai.button'), '.dm-right', 60000); await wait(200); await askAi();
    await pane('right');
    await waitFor(() => p.see('[data-ai-panel] [data-ai-run], [data-ai-panel] dm-button') && field(t('ai.mode')), 10000, 'the provider in the panel');
    await fill(t('ai.question'), w.doors);
    await press(t('ai.ask'), '[data-ai-panel]');
    await waitFor(() => p.see('[data-ai-answer], [data-ai-error]'), 20000, 'the answer');
    say('the panel, answered: ' + squash(p.see('[data-ai-panel]').textContent));
    const mark = t('ai.mark', { n: '5' });
    await press(mark, '[data-ai-panel]');
    await waitFor(async () => { const s = D.require('data/selection').get(); return s && s.datasetId === ds.id && s.rowids.length === 5; }, 5000, 'the doors chosen');
    return 'ok';
  }, 180000);

  for (const lang of LANGS) test(`guides: Modell ur ofullständigt underlag in ${lang}, from the brief to the AI's question`, async (assert) => {
    const p = await begin(lang); const w = WORDS[lang];
    if (!(await D.require('ai/providers').list()).some((/** @type {any} */ x) => x.id === 'guides-mock')) await mocked([]);
    await p.mode('inhamta');
    await press(t('import.sources.newmodel'), '.dm-left');
    await fill(t('newmodel.name'), w.house); await fill(t('newmodel.brief'), w.brief);
    say('the form: ' + V.p.all('.dm-center :is(dm-input, dm-select, dm-switch, dm-button)').filter(shown).map((/** @type {any} */ x) => x.getAttribute('label') || squash(x.textContent)).join(' | '));
    await press(t('newmodel.create'));
    await press(t('newmodel.build'), '', 60000);
    await waitFor(() => p.see('[data-ai-form-box]'), 60000, 'Bygg från beskrivning'); await pane('right');
    say('the panel: ' + p.all('[data-ai-panel] :is(dm-input, dm-select, dm-switch, dm-button)').filter(shown).map((/** @type {any} */ x) => x.getAttribute('label') || x.label || squash(x.textContent)).join(' | '));
    await fill(t('ai.build.form.storeys'), '2'); await fill(t('ai.build.form.length'), '9'); await fill(t('ai.build.form.width'), '7');
    await fill(t('ai.build.purpose'), t('ai.build.purpose.volume')); await fill(t('ai.build.stage'), t('ai.build.stage.existing'));
    world.script = [{ id: 'm1', content: [{ type: 'tool_use', id: 'u1', name: 'ask_person', input: { question: w.high, options: [{ label: '2,7 m', description: null }, { label: w.unknown, description: null }], allow_free: true } }], stop_reason: 'tool_use', usage: { input_tokens: 80, output_tokens: 30 } }, words(w.guess)];
    world.bodies = [];
    await press(t('ai.build.run'), '[data-ai-panel]');
    await waitFor(() => p.see('[data-ai-panel]').textContent.includes(w.high), 20000, 'the question');
    say('the question: ' + squash(p.see('[data-ai-panel]').textContent).slice(0, 500));
    const first = JSON.parse(world.bodies[0]); say('the brief sent: ' + squash(JSON.stringify(first.messages[0].content)));
    assert.ok(/1920/.test(world.bodies[0]) && /9/.test(world.bodies[0]), 'what was written and filled in goes along');
    return 'ok';
  }, 180000);

  test('guides: cleanup', async () => {
    await end(); i18n.setLanguage(OWN, { persist: false });
    return 'ok';
  });
})();
