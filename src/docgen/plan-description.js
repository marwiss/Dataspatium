// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A Swedish detailed plan's description (planbeskrivning, PBL 4 kap. 31 §) begun as a Word document: the themes and groups of the
 * annex to Boverket's BFS 2020:8 as headings (data/plan-themes), filled with what the plan holds (purpose, period, uses with their
 * areas, provisions with their motives, case facts) and the rest marked *Skrivs av kommunen* with the section that asks for it and
 * Boverket's words for what belongs there. Nothing is made up: what the plan does not say is never filled in. Asked for are the
 * groups that PBL 4 kap. 33–33 b §§ and BFS 2020:8 2 kap. 1–14 §§ require of every plan, and those the plan's own content brings
 * about (allmän plats, vattenområde, markreservat, fastighetsindelning, rivningsförbud …); the other groups are only named, to be
 * taken in when they matter. The words are Swedish in every language of the app, since the document is a Swedish municipality's.
 * The Word file carries Lantmäteriet's Planbeskrivning 2.0 too (BFS 2020:8 3 kap. 4 §): each group's text and each provision's motive
 * is a bookmark, sorted by theme and group in a custom XML part, the motives tied to their provisions and the rest to the plan area,
 * so that io/importers/planbeskrivning reads it back as data.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/plan-description', ['data/plan', 'data/geo', 'data/plan-geometry', 'data/plan-legend', 'data/plan-themes', 'data/plan-exchange', 'docgen/markdown', 'platform/text'], (plan, geo, pg, legend, planThemes, exchange, markdown, { escapeHtml }) => {
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const lit = (v) => markdown.literal(str(v));
    const TODO = 'Skrivs av kommunen';
    const BFS = 'BFS 2020:8 2 kap. ';
    const has = (r, re) => re.test([r.kategori, r.underkategori, r.formulering].map(str).join(' '));
    /** Square metres in Swedish: whole ones under a hectare, else hectares with one decimal. */
    const area = (m2) => (m2 < 10000 ? `${Math.round(m2).toLocaleString('sv-SE')} m²` : `${(Math.round(m2 / 1000) / 10).toLocaleString('sv-SE')} hektar`);
    /** To be written: the section that asks for it, and what is to be said. */
    const todo = (ref, what) => `**${TODO}** (${lit(ref)}): ${lit(what)}`;

    /** What the plan holds, once, for every group. @param {any} info `_meta.plan` @param {any[]} rows row objects */
    function read(info, rows) {
      const uses = rows.filter((r) => r.objekttyp === 'anvandning');
      const provisions = rows.filter((r) => ['anvandning', 'egenskap', 'administrativ', 'overgang'].includes(r.objekttyp) && (str(r.beteckning) || str(r.formulering)));
      const wholes = rows.filter((r) => r.objekttyp === 'planomrade').map((r) => geo.parseGeometry(r.geometri)).filter(Boolean);
      return { info, rows, uses, provisions, of: (form) => uses.filter((r) => pg.formOf(r) === form), some: (re) => provisions.filter((r) => has(r, re)), size: wholes.reduce((n, g) => n + plan.areaM2(g, info.crs), 0) };
    }
    /** Provisions as a list, each designation and wording once, with its areas' size when asked. */
    function listed(rows, sized, crs) {
      const by = new Map();
      for (const r of rows) {
        const key = str(r.beteckning) + '\u0000' + str(r.formulering);
        const g = sized ? geo.parseGeometry(r.geometri) : null;
        const hit = by.get(key) || { r, m2: 0 };
        hit.m2 += g ? plan.areaM2(g, crs) : 0; by.set(key, hit);
      }
      return Array.from(by.values()).map(({ r, m2 }) => `- ${[str(r.beteckning) ? `**${lit(r.beteckning)}**` : '', lit(plan.shownTemplate(r.formulering))].filter(Boolean).join(' ')}${m2 >= 1 ? ` (${area(m2)})` : ''}`);
    }

    /**
     * What is asked per theme and group: `when` the plan's content brings it about (else always), `known` the lines the plan gives,
     * `ask` what is left to write, [section, words], '' for Boverket's own description of the group; null when nothing is left.
     * @type {Array<{tema: string, grupp: string, when?: (x: any) => boolean, known?: (x: any) => string[], ask?: (x: any) => Array<[string, string]>}>}
     */
    const ASKED = [
      { tema: 'Detaljplanens syfte', grupp: 'Syfte', known: (x) => (str(x.info.syfte).trim() ? [lit(x.info.syfte)] : []),
        ask: (x) => (str(x.info.syfte).trim() ? [] : [[BFS + '1 §', 'Uttryck kort vad detaljplanen ska möjliggöra och vilka värden på platsen eller i omgivningen som regleringen ska förhålla sig till.']]) },
      { tema: 'Beskrivning av detaljplanen', grupp: 'Hela detaljplanen',
        known: (x) => [x.size >= 1 ? `Planområdet är ${area(x.size)}.` : '', x.uses.length ? 'Planen anger användningarna:' : '', '', ...listed(x.uses, true, x.info.crs)],
        ask: () => [[BFS + '2 § 1–2', 'Beskriv markanvändningen och den utveckling som kommunen har avsett, och detaljplanens omfattning och lokalisering.'],
          [BFS + '2 § 4 och PBL 4 kap. 33 § första stycket 4', 'Redovisa hur olika intressen enligt 2 kap. PBL har hanterats och vägts mot varandra, med övervägandena bakom planens utformning.'],
          ['PBL 4 kap. 33 § andra stycket', 'Lägg in det illustrationsmaterial som behövs för att förstå planen.']] },
      { tema: 'Beskrivning av detaljplanen', grupp: 'Genomförandetid', known: (x) => time(x), ask: (x) => (time(x).length ? [] : [[BFS + '2 § 3 och PBL 4 kap. 21 §', 'Ange genomförandetiden, minst fem och högst femton år. Saknas tiden i planen räknas den som femton år (PBL 4 kap. 23 §).']]) },
      { tema: 'Beskrivning av detaljplanen', grupp: 'Allmän plats', when: (x) => x.of('allman').length > 0, known: (x) => listed(x.of('allman'), true, x.info.crs).concat('', listed(x.some(/huvudman/i))),
        ask: () => [[BFS + '2 § 3', 'Beskriv de allmänna platserna och vem som är huvudman för dem.']] },
      { tema: 'Beskrivning av detaljplanen', grupp: 'Kvartersmark', when: (x) => x.of('kvarter').length > 0, known: (x) => listed(x.of('kvarter'), true, x.info.crs), ask: () => [[BFS + '2 § 1', '']] },
      { tema: 'Beskrivning av detaljplanen', grupp: 'Vattenområde', when: (x) => x.of('vatten').length > 0, known: (x) => listed(x.of('vatten'), true, x.info.crs), ask: () => [[BFS + '2 § 1', '']] },
      { tema: 'Beskrivning av detaljplanen', grupp: 'Befintligt', ask: () => [['PBL 4 kap. 33 § första stycket 1', '']] },
      { tema: 'Beskrivning av detaljplanen', grupp: 'Varför ändring av detaljplan valts', when: (x) => /ändring/i.test(str(x.info.beslutstyp)), ask: () => [[BFS + '15 §', 'Ange avsikten med ändringen, varför ändring valts i stället för upphävande eller ny detaljplan, vad som ändras och konsekvenserna av det.']] },
      { tema: 'Beskrivning av detaljplanen', grupp: 'Ärendeinformation', known: (x) => caseFacts(x.info) },
      { tema: 'Motiv till detaljplanens regleringar', grupp: 'Motiv till reglering', known: (x) => motives(x), ask: (x) => (x.provisions.length ? [] : [[BFS + '3 §', 'Redovisa motiven till de enskilda regleringarna utifrån detaljplanens syfte och 2 kap. PBL.']]) },
      { tema: 'Genomförandefrågor', grupp: 'Mark- och utrymmesförvärv', when: (x) => x.of('allman').length > 0, ask: () => [[BFS + '4 §', 'Redovisa vilka rättigheter och skyldigheter som följer av huvudmannaskapet: de förvärv som måste ske, det som huvudmannen och staten är skyldiga att lösa in, och det som huvudmannen och kommunen får lösa in.']] },
      { tema: 'Genomförandefrågor', grupp: 'Fastighetsrättsliga frågor', known: (x) => listed(x.some(/markreservat|gemensamhetsanläggning|fastighetsindelning|rättighetsområde/i)),
        ask: (x) => [['PBL 4 kap. 33 § tredje stycket', 'Redovisa de fastighetsrättsliga åtgärder som behövs och deras konsekvenser för fastighetsägarna och andra berörda.'],
          ...(x.some(/markreservat/i).length ? [[BFS + '5 §', 'Redovisa möjligheterna till markåtkomst för markreservaten.']] : []),
          ...(x.some(/fastighetsindelning|rättighetsområde/i).length ? [[BFS + '6–7 §§', 'Redovisa hur fastighetsindelningen, gemensamhetsanläggningarna och rättigheterna är avsedda att genomföras och vem som står för kostnaderna.']] : [])] },
      { tema: 'Genomförandefrågor', grupp: 'Tekniska frågor', ask: () => [['PBL 4 kap. 33 § tredje stycket och ' + BFS + '8 §', 'Redovisa de tekniska åtgärder som behövs, och vem som ansvarar för utbyggnad och drift av allmänna platser och av vatten- och avloppsanläggningar.']] },
      { tema: 'Genomförandefrågor', grupp: 'Ekonomiska frågor', ask: () => [[BFS + '9 §', 'Redovisa en ekonomisk bedömning av vad genomförandet kan antas innebära för berörda parter, med kostnadsfördelning och betalningsansvar.'],
        [BFS + '10–11 §§', 'Redovisa om planavgift tas ut vid bygglov, och om planen kan antas innebära skada som ger rätt till ersättning eller inlösen.']] },
      { tema: 'Genomförandefrågor', grupp: 'Organisatoriska frågor', ask: () => [['PBL 4 kap. 33 § tredje stycket', 'Redovisa de organisatoriska åtgärderna, och om kommunen avser att ingå exploateringsavtal eller genomföra markanvisningar, med avtalens huvudsakliga innehåll och konsekvenser.'],
        [BFS + '8 §, allmänt råd', 'Redovisa en tidplan för när och i vilken ordning detaljplanen är avsedd att genomföras.']] },
      { tema: 'Genomförandefrågor', grupp: 'Kulturvärden', when: (x) => x.some(CULTURE).length > 0, known: (x) => listed(x.some(CULTURE)), ask: () => [['BFS 2020:8, bilagan', '']] },
      { tema: 'Genomförandefrågor', grupp: 'Prövning enligt annan lagstiftning', ask: () => [[BFS + '2 § 5 och 12 §', 'Redovisa de prövningar enligt annan lagstiftning som har genomförts under processen och de som genomförandet kan antas medföra, eller att det inte finns några.']] },
      { tema: 'Planeringsunderlag', grupp: 'Kommunala', known: (x) => (Array.isArray(x.info.handlingar) ? x.info.handlingar.filter((d) => d && d.namn).map((d) => `- ${lit(d.namn)}`) : []), ask: () => [[BFS + '13 §', 'Sammanställ de kommunala underlagen, med en sammanfattning av innehållet och de slutsatser som varit relevanta för planen.']] },
      { tema: 'Planeringsunderlag', grupp: 'Utredningar', ask: () => [[BFS + '13 §', 'Sammanställ utredningarna, med en sammanfattning av innehållet och de slutsatser som varit relevanta för planen.'],
        ['PBL 4 kap. 33 § första stycket 6', 'Ange om något underlag har tagits fram av en enskild, vilket det i så fall är och vem som har tagit fram det.']] },
      { tema: 'Planeringsförutsättningar', grupp: 'Kommunala', ask: () => [['PBL 4 kap. 33 § första stycket 1', ''], ['PBL 4 kap. 33 § första stycket 5', 'Ange om planen avviker från översiktsplanen, på vilket sätt den i så fall gör det och skälen för avvikelsen.']] },
      ...['Riksintressen', 'Miljökvalitetsnormer', 'Miljö', 'Hälsa och säkerhet', 'Geotekniska förhållanden', 'Kulturmiljö', 'Trafik'].map((grupp) => ({ tema: 'Planeringsförutsättningar', grupp, ask: () => /** @type {any} */ ([['PBL 4 kap. 33 § första stycket 1', '']]) })),
      { tema: 'Konsekvenser', grupp: 'Fastigheter och rättigheter', ask: () => [['PBL 4 kap. 33 § första stycket 4', '']] },
      { tema: 'Konsekvenser', grupp: 'Natur', ask: () => [['PBL 4 kap. 33 § första stycket 4', '']] },
      { tema: 'Konsekvenser', grupp: 'Miljö', ask: () => [['PBL 4 kap. 33 b och 34 §§', 'Ange skälen för bedömningen om en betydande miljöpåverkan inte kan antas. Kan den antas ska redovisningen ha det innehåll som följer av 6 kap. miljöbalken.']] },
      { tema: 'Konsekvenser', grupp: 'Miljökvalitetsnormer', ask: () => [['PBL 4 kap. 33 § första stycket 4', '']] },
      { tema: 'Konsekvenser', grupp: 'Hälsa och säkerhet', ask: (x) => [['PBL 4 kap. 33 § första stycket 4', ''],
        ...(x.uses.some((r) => /bost(ad|äder)/i.test(str(r.kategori) + ' ' + str(r.formulering))) ? [['PBL 4 kap. 33 a §', 'Planen anger bostäder: redovisa beräknade värden för omgivningsbuller vid bostadsbyggnadens fasad och vid en uteplats, om det inte kan anses obehövligt med hänsyn till bullersituationen.']] : [])] },
      { tema: 'Konsekvenser', grupp: 'Sociala', ask: () => [['PBL 4 kap. 33 § första stycket 4', '']] },
      { tema: 'Konsekvenser', grupp: 'Trafik', ask: () => [['PBL 4 kap. 33 § första stycket 4', '']] },
    ];
    const CULTURE = /rivningsförbud|kulturvärde|varsamhet|bevara/i;

    /** The groups of the annex that this plan's description has to say something of, as the empty document asks for them. @param {any} info @param {any[]} rows @returns {Array<{tema: string, grupp: string}>} */
    function asked(info, rows) { const x = read(info || {}, rows || []); return ASKED.filter((q) => (!q.when || q.when(x)) && q.ask).map((q) => ({ tema: q.tema, grupp: q.grupp })); }
    /** The period as the plan gives it: its own provisions, else the fact with its start and end. */
    function time(x) {
      const own = x.provisions.filter((r) => legend.isTime(r));
      if (own.length) return listed(own);
      const v = legend.timeOf(x.info);
      return v ? [lit(v.text) + (v.end ? ` Den slutar ${lit(v.end)}.` : '')] : [];
    }
    /** The case's facts (BFS 2020:8 2 kap. 14 §): what the plan has, and what it lacks said as such. */
    function caseFacts(info) {
      const facts = [['Beteckning', info.beteckning], ['Namn', info.namn], ['Kommun', [info.kommun, info.kommunkod].filter(Boolean).join(' ')], ['Diarienummer', info.diarienummer], ['Status', info.status], ['Påbörjad', info.datumPaborjat], ['Beslut', info.beslutstyp], ['Antagen', info.datumAntagande], ['Laga kraft', info.datumLagakraft]];
      return ['| Uppgift | Värde |', '| --- | --- |', ...facts.map(([k, v]) => `| ${k} | ${str(v).trim() ? lit(v) : 'Anges av kommunen'} |`)];
    }
    /** The provisions with the same designation, wording and motive together, in their order. @returns {any[][]} */
    function alike(x) {
      const seen = new Map();
      for (const r of x.provisions) { const key = [r.beteckning, r.formulering, str(r.etikett).trim()].map(str).join('\u0000'); seen.set(key, (seen.get(key) || []).concat([r])); }
      return Array.from(seen.values());
    }
    /** Every provision once with its motive, or that it is to be written (BFS 2020:8 2 kap. 3 §). */
    function motives(x) {
      const seen = alike(x);
      if (!seen.length) return [];
      return ['| Beteckning | Bestämmelse | Motiv |', '| --- | --- | --- |', ...seen.map(([r]) => `| ${lit(r.beteckning)} | ${lit(plan.shownTemplate(r.formulering))} | ${str(r.etikett).trim() ? lit(r.etikett) : `${TODO} (${BFS}3 §)`} |`)];
    }

    /** A name both Word's bookmarks and the specification's IdentitetType take: a letter first, letters, digits and _, 40 at most. */
    function nameOf(words, used) {
      const base = str(words).replace(/[^A-Za-zÅÄÖåäö0-9]+/g, '_').replace(/^[^A-Za-zÅÄÖåäö]+|_+$/g, '').slice(0, 34) || 'Omfattning';
      let name = base;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base}_${n}`;
      used.add(name.toLowerCase());
      return name;
    }
    /**
     * The plan description as Markdown, and its extents: per piece of the text its name, theme and group, and for the motives the
     * provisions each row is about. Pure. @param {any} info the plan's facts (`_meta.plan`) @param {any[]} rows its row objects
     * @param {any[]} themes data/plan-themes load() @param {boolean} [digitised] an older plan's map made into a plan file: Boverket's words on what that is
     * @returns {{text: string, left: number, pieces: Array<{text: string, extent?: {name: string, tema: string, grupp: string}, motives?: Array<{name: string, tema: string, grupp: string, refs: string[]}>}>}}
     *   `left` how many places are left to write
     */
    function toMarkdown(info, rows, themes, digitised = false) {
      const x = read(info || {}, rows || []);
      const name = str(x.info.namn).trim() || str(x.info.beteckning).trim();
      /** @type {any[]} */ const pieces = []; const used = new Set();
      const say = (...lines) => pieces.push({ text: lines.join('\n') });
      say('# Planbeskrivning', '', name ? `**${lit(name)}**` : '', '',
        `Dokumentet följer temana i bilagan till Boverkets föreskrifter om planbeskrivning (BFS 2020:8). Det som planen innehåller är ifyllt; det som återstår är märkt ${TODO}, med den bestämmelse som kräver det. Beskrivningarna av temana är Boverkets.`, '');
      if (digitised) say(lit(exchange.DIGITISED), '');
      let left = 0;
      for (const tema of themes) {
        say(`## ${lit(tema.namn)}`, '');
        const rest = [];
        for (const g of tema.grupper) {
          const a = ASKED.find((q) => q.tema === tema.namn && q.grupp === g.namn && (!q.when || q.when(x)));
          if (!a) { if (g.namn !== 'Annat') rest.push(g.namn); continue; }
          if (tema.grupper.length > 1) say(`### ${lit(g.namn)}`, '');
          const known = a.known ? a.known(x) : [];
          const lines = known.some(Boolean) ? [...known, ''] : [];
          for (const [ref, what] of a.ask ? a.ask(x) : []) { lines.push(todo(ref, what || g.beskrivning), ''); left++; }
          left += known.filter((k) => k.includes(TODO) || k.includes('Anges av kommunen')).length;
          if (!lines.length) continue;
          const at = { tema: tema.namn, grupp: g.namn };
          const piece = { text: lines.join('\n') };
          if (g.namn === 'Motiv till reglering' && x.provisions.length) {
            pieces.push(Object.assign(piece, { motives: alike(x).map((list) => Object.assign({ name: nameOf('Motiv_' + str(list[0].beteckning), used), refs: list.map((r) => plan.normId(r.objektid)).filter(Boolean) }, at)) }));
          } else pieces.push(Object.assign(piece, { extent: Object.assign({ name: nameOf(g.namn, used) }, at) }));
        }
        if (rest.length) say(`Tas med när det är aktuellt: ${rest.map(lit).join('; ')}.`, '');
      }
      return { text: pieces.map((p) => p.text).join('\n'), left, pieces };
    }
    const NS = 'http://namespace.lantmateriet.se/distribution/geodatakatalog/planbeskrivning/v2';
    const UUID = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
    /** Planbeskrivning 2.0 as XML, or '' when the plan has no identity to refer to. @param {any} info @param {any[]} extents @param {{id: string, now: string}} o */
    function toXml(info, extents, o) {
      const ref = plan.normId(info && info.objektid);
      if (!UUID.test(ref) || !extents.length) return '';
      const el = (tag, v) => `<app:${tag}>${escapeHtml(str(v))}</app:${tag}>`;
      const one = (e) => `<app:Omfattning>${el('identitet', e.name)}${(e.refs && e.refs.length ? e.refs.map((r) => el('planbestammelsereferens', r)) : [el('planomrade', 'true')]).map((l) => `<app:Lage>${l}</app:Lage>`).join('')}<app:Indelning>${el('tema', e.tema)}${el('grupp', e.grupp)}${e.undergrupp ? el('undergrupp', e.undergrupp) : ''}</app:Indelning></app:Omfattning>`;
      return `<?xml version="1.0" encoding="UTF-8"?><app:Planbeskrivning xmlns:app="${NS}">${el('objektidentitet', o.id)}${el('versionGiltigFran', o.now)}${el('detaljplansreferens', ref)}`
        + `<app:Objektmetadata>${el('programvara', 'Dataspatium')}${el('programvaruversion', D.version)}</app:Objektmetadata>${extents.map(one).join('')}</app:Planbeskrivning>`;
    }
    /** The document in Word. @param {any} info @param {any[]} rows @param {string} title @param {boolean} [digitised] @returns {Promise<{blob: Blob, left: number}>} */
    async function toDocx(info, rows, title, digitised = false) {
      const { left, pieces } = toMarkdown(info, rows, await planThemes.load(), digitised);
      const blocks = pieces.flatMap((p) => {
        const made = markdown.parse(p.text).blocks;
        if (p.motives) return made.map((b) => (b.type === 'table' ? Object.assign({}, b, { bookmarks: p.motives.map((m) => m.name) }) : b));
        return p.extent ? [{ type: 'bookmark', name: p.extent.name }, ...made, { type: 'bookmark', name: p.extent.name, end: true }] : made;
      });
      const extents = pieces.flatMap((p) => p.motives || (p.extent ? [p.extent] : []));
      const customXml = toXml(info, extents, { id: crypto.randomUUID(), now: new Date().toISOString().replace(/\.\d+Z$/, 'Z') });
      return { blob: await D.require('docgen/builders-office').toDocx({ blocks }, { title, customXml }), left };
    }
    return { TODO, ASKED, asked, toMarkdown, toXml, toDocx };
  });
})();
