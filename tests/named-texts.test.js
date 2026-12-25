// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app and its guides call the app's own parts is what those parts are called. English texts name a mode by its English name,
 * and every word that a guide sets in italics is a text of the app, a source's name, a section of the guides, or one of the names
 * below, which belong to something else. So a button that gets another name cannot keep the old one in a guide.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const i18n = D.require('ui/i18n');
  const LANGS = ['sv', 'en'];
  const squash = (/** @type {any} */ s) => String(s || '').replace(/\s+/g, ' ').trim();
  const bare = (/** @type {any} */ s) => squash(s).replace(/^[ .,:;…()”“"/]+|[ .,:;…()”“"/]+$/g, '');
  /** A guide's text without its code. @param {string} s */
  const prose = (s) => s.replace(/\r/g, '').replace(/```[^]*?```/g, '').replace(/`[^`\n]*(?:\n[^`\n]*)?`/g, '`');

  /** In italics in a guide without being the app's: written as `bare` leaves them, by what they are. */
  const OTHERS = /** @type {Record<string, string[]>} */ ({
    'the texts of Dataregium, of its example project and of Praxi\'s list of statuses': [
      'Building permit', 'Demolition permit', 'Tillåt och logga in', 'Allow and sign in', 'Revisionslogg', 'Audit log', 'Spara och fortsätt', 'Save and continue',
      'Kan inte fortsätta', 'Cannot continue', 'Okänd klient', 'Unknown client', 'Redirect-URI:n är inte registrerad för den här klienten', 'The redirect URI is not registered for this client',
      'The user name or password is not correct', 'För många misslyckade försök för det här användarnamnet', 'Too many failed attempts for this user name',
      'Inloggningsformuläret har gått ut eller manipulerats. Börja om', 'The sign-in form has expired or was tampered with. Start again', 'Kopiera adressen', 'Copy the address', 'Ett annat konto', 'Another account',
      'Ska åtgärdas', 'Ny granskning', 'Har åtgärdats', 'Ny kommentar', 'Avvisad', 'Godkänd', 'Använd Praxis statusar', 'manager',
    ],
    'the messages of the bridge and of services': ['Provider cannot be found', 'Dataleverantören hittades inte', 'Fel eller saknad token', 'Wrong or missing token', 'Bryggan svarar inte', 'The bridge does not answer', 'Servern krypterar inte anslutningen', 'The server does not encrypt the connection', 'Service WFS is disabled (ServiceUnavailable'],
    'the buttons of browsers, GitHub, Windows, QGIS, FreeCAD and Lantmäteriet\'s portals': [
      'Assets', 'Alla filer', 'All files', 'Local Network Access', 'Unregister', 'Installera', 'Install', 'Extrahera alla', 'Extract all', 'Pull requests: Read and write', 'IfcOpenShell update', 'Pixel', 'Detaljplaner (Bfs 2020:6', 'Nationella geodataplattformen',
      'Applications', 'ADD NEW APPLICATION', 'Unlimited', 'Subscriptions', 'SUBSCRIBE APIS', 'GeodatakatalogSökning', 'GeodatakatalogNedladdning', 'Application Keys', 'GENERATE KEYS', 'Consumer Key', 'Consumer Secret',
    ],
    'columns, layers and values of files': [
      'andrad', 'ja', 'nej', 'okänt', 'kalla', 'extras', 'Node', 'features', 'Digitala gränser', 'NGP_Detaljplan_yta', 'SWEREF99 15 00', 'SWEREF 99 16 30', 'LandXML 1.2', 'ADDED', 'MODIFIED', 'Dataspatium - Dataspatium - version',
      'Common, som NEW, EXISTING och DEMOLISH', 'Common, such as NEW, EXISTING and DEMOLISH',
    ],
    'examples of what a person writes or reads': [
      'Folkmängd 2024', 'Stockholms län (01', 'Berg, Anna', 'Prästbordet', '22-HAV-1125', 'beam', 'handrail', 'sink', 'PCB i fogmassan runt fönstren', 'PCB in the sealant around the windows',
      'på materialet Betong', 'on the material Betong', 'på profilen L40 90x225', 'on the profile L40 90x225',
    ],
    'the words of plan maps and provisions': [
      'Bestämmelsen har inte tolkats [orsak:text]', 'för kvartersmark', 'for development land', 'för vattenområde', 'for water areas', 'e₁', 'GATA₁', 'GATA₂', 'C', 'C₁', 'CH', 'II', 'IIv', '+45,0', '+20,0',
      'markens medelnivå invid byggnaden', 'the ground\'s mean level beside the building', 'meter från fastighetsgräns', 'inte närmare fastighetsgräns än', 'Byggnaders användning',
      'Gränsbeteckningar', 'Användning av mark och vatten', 'Grundkartans beteckningar', 'Skala 1:1 000 (A1), 1:2 000 (A3', 'Detaljplan för', 'PLANKARTA 2(2', 'Högsta nockhöjd', 'Högsta nockhöjd är [höjd] meter', 'totalhöjd', 'byggnadshöjd',
      'Högsta', 'Lägsta', 'Antal våningar', 'Största takvinkel', 'Minsta takvinkel', 'Största', 'Minsta bruttoarea', 'ovan mark', 'minst', 'Ställningstagande',
    ],
    'terms and signs': ['katastrofal backtracking', 'catastrophic backtracking', 'cross-origin isolated', '⋯'],
  });

  /** Where italics are names of tests, of works and of the core's operations. */
  const OWN_ITALICS = ['sakerhet', 'licenser', 'modelloperationer'];

  test('named texts: an English text names a mode by its English name', async (assert) => {
    await i18n.loadLanguage('en');
    const sv = D.require('i18n/sv'); const en = D.require('i18n/en');
    const modes = Object.keys(en).filter((k) => /^mode\.[a-z]+$/.test(k) && sv[k] !== en[k] && typeof sv[k] === 'string').map((k) => sv[k]);
    assert.ok(modes.length >= 10, 'the modes: ' + modes.join(', '));
    // RITA's plug-ins for QGIS are named so in every language.
    const wrong = new RegExp(`(?<![\\p{L}\\d_{.'/#-])(?:${modes.join('|')})(?![\\p{L}\\d_])(?! (?:Detaljplan|Översiktsplan))`, 'u');
    const found = Object.keys(en).filter((k) => typeof en[k] === 'string' && wrong.test(en[k])).map((k) => k + ': ' + en[k].slice(0, 120));
    for (const id of D.require('ui/help').DOCS || (await D.require('ui/help').load('en')).byId.keys()) {
      const text = prose(String(await D.assets.loadText(`docs/en/${id}.md`))).replace(id === 'sakerhet' ? /\*[^*\n]+\*/g : /(?!)/g, '');
      for (const line of text.split('\n')) if (wrong.test(line)) found.push(id + ': ' + line.slice(0, 160));
    }
    assert.deepEqual(found, [], 'Swedish names of modes in English');
    return modes.join(', ');
  }, 60000);

  test('named texts: what a guide sets in italics is what the app says', async (assert) => {
    await i18n.loadLanguage('en');
    const sources = await Promise.all(D.assets.names('presets/api/').concat(D.assets.names('presets/geodata/')).map((/** @type {string} */ n) => D.assets.loadText(n)));
    const used = new Set(); const counts = /** @type {Record<string, number>} */ ({});
    const others = new Set(Object.values(OTHERS).flat());
    const lost = /** @type {string[]} */ ([]);
    for (const lang of LANGS) {
      const book = await D.require('ui/help').load(lang);
      const known = new Set(); const low = (/** @type {string} */ x) => x.toLowerCase(); const varied = /** @type {RegExp[]} */ ([]);
      /** A text, the parts of it between what varies, and what stands before a parenthesis or a colon. @param {string} v */
      const learn = (v) => {
        known.add(low(bare(v)));
        for (const part of v.split(/\{[^{}]*\}|…/)) known.add(low(bare(part)));
        if (v.length < 200) for (const end of [' (', '. ', ': ', ', ']) if (v.includes(end)) known.add(low(bare(v.slice(0, v.indexOf(end)))));
        if (/\{/.test(v) && v.length < 120 && v.replace(/\{[^{}]*\}/g, '').trim().length > 5) varied.push(new RegExp('^' + bare(v).split(/\{[^{}]*\}/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+') + '$'));
      };
      for (const v of Object.values(D.require('i18n/' + lang))) if (typeof v === 'string') learn(v);
      for (const text of sources) for (const m of String(text).matchAll(/"(?:name|title|label|sv|en)":\s*"((?:[^"\\]|\\.)*)"/g)) learn(m[1]);
      // The app's own texts that say where something is, "Dela › Till CDE".
      for (const [key, v] of Object.entries(D.require('i18n/' + lang))) {
        if (typeof v !== 'string' || key === 'github.token.help') continue; // the token's help names GitHub's own menus
        for (const m of v.matchAll(/ [›→] (?=\p{Lu})([^›→{]+)/gu)) {
          const words = squash(m[1]).split(' ');
          if (!words.some((_w, i) => known.has(low(bare(words.slice(0, i + 1).join(' ')))))) lost.push(`${lang}, ${key}: › ${m[1]}`);
        }
      }
      const docs = new Map();
      for (const id of book.byId.keys()) docs.set(id, prose(String(await D.assets.loadText(`docs/${lang}/${id}.md`))));
      // "see *X* below": a section or a paragraph that begins with its name in bold.
      for (const text of docs.values()) for (const m of text.matchAll(/^#+ (.+)$|\*\*([^*]+)\*\*/gm)) known.add(low(bare(m[1] || m[2])));
      for (const [id, text] of docs) {
        if (OWN_ITALICS.includes(id)) continue;
        for (const m of text.replace(/\*\*[^*]+\*\*/g, '').matchAll(/(?<![*\p{L}])\*([^*\s][^*]*?)\*(?!\*)/gu)) {
          for (const piece of squash(m[1]).split(/ [>›→] |…/)) {
            const x = bare(piece); if (!x) continue;
            counts[lang] = (counts[lang] || 0) + 1;
            if (known.has(low(x)) || varied.some((re) => re.test(x))) continue;
            if (others.has(x)) used.add(x); else lost.push(`${lang}/${id}: ${x}`);
          }
        }
      }
    }
    assert.deepEqual(lost, [], 'not what the app says; correct the guide, or add it to OTHERS here when it is not the app\'s');
    assert.deepEqual(Array.from(others).filter((x) => !used.has(x)), [], 'in OTHERS without need');
    return JSON.stringify(counts);
  }, 60000);
})();
