// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An older comprehensive plan's headings put to today's ÖP catalogue (P-1130). The catalogue has no older content types and Boverket has
 * published no table from the old words, so these are the app's own proposals from the words of the heading, never an answer: the
 * person chooses, or says that the heading has no counterpart. The municipality's heading is kept word for word beside the type.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/op-headings', ['data/op-catalog', 'data/plan'], (opCatalog, plan) => {
    const LAND = 'markochvattenanvandning'; const AIM = 'utvecklingsinriktning'; const RISK = 'klimatrelateradrisk';
    const VALUED = 'sarskiltvardefullabyggnadsverkallmannaplatserochbebyggelseomraden';
    /** What the words of a heading point to: [the word, the group, the content type; without one the group itself]. A word is looked for from its start (^) or anywhere in a compound. @type {Array<[RegExp, string, string]>} */
    const RULES = [
      [/riksintress/, 'riksintressenop', ''], [/strandnära|^lis$/, 'lis', ''],
      [/översvämning/, RISK, 'Risk för översvämning'], [/^skred|skredrisk/, RISK, 'Risk för skred'], [/^ras$|rasrisk/, RISK, 'Risk för ras'], [/erosion/, RISK, 'Risk för erosion'],
      [/bostad|bostäder|villa|småhus|flerbostad|fritidshus|fritidsbebyggelse|friliggande/, LAND, 'Bostadsbebyggelse'],
      [/arbetsområde|arbetsplats|industri|verksamhet|^småföretag/, LAND, 'Verksamheter'],
      [/^centrum|centrumbebyggelse|centrumområde|stadsbygd|innerstad|blandad|mångfunktionell|^blandstad/, LAND, 'Funktionsblandad bebyggelse'],
      [/skol(a|or|område)$|vård(central|hem|boende)|^sjukhus|^service|^allmänt$|^allmän$|offentlig|^kyrk|begravning/, LAND, 'Service'],
      [/^skog/, LAND, 'Skogsbruk'], [/jordbruk|^åker|odlingsmark|betesmark|lantbruk/, LAND, 'Jordbruk'], [/landsbygd|glesbygd/, LAND, 'Landsbygd'], [/renskötsel|rennäring/, LAND, 'Renskötsel'],
      [/friluft|rekreation|idrott|motions|^camping|^golf|^badplats|koloni/, LAND, 'Friluftsliv och rekreation'], [/grönområde|^park$|^parker$|parkmark|grönyt/, LAND, 'Grönområde'],
      [/^natur|odlingslandskap|kulturlandskap/, LAND, 'Natur- och kulturlandskap'], [/kulturmiljö|kulturhistorisk|bevarande/, VALUED, ''], [/kulturmiljö|kulturhistorisk/, LAND, 'Natur- och kulturlandskap'],
      [/^vatten$|^vattenområde|^sjö(ar)?$|^hav$|^vattendrag/, LAND, 'Vatten'], [/^yrkesfiske/, LAND, 'Yrkesfiske'], [/vattenbruk|fiskodling/, LAND, 'Vattenbruk'],
      [/teknisk|reningsverk|avlopp|avfall|deponi|kraftledning|värmeverk|vattentäkt|vattenverk|vindkraft|vattenkraft|kraftverk|^energi/, LAND, 'Teknisk infrastruktur'],
      [/^väg|vägar$|riksväg|genomfart|trafikled|förbifart|^gat(a|or)$|^trafik/, LAND, 'Vägtrafik'], [/järnväg|bangård|^spår/, LAND, 'Järnväg'], [/^flyg/, LAND, 'Luftfart'], [/^hamn|farled|sjöfart/, LAND, 'Sjöfart'],
      [/grönstruktur|grönstråk|grönkil|blåstruktur|ekologisk/, AIM, 'Grön- och blåstruktur'], [/utbyggnad|utredning|exploatering|^framtida|^ny$|^nya$|utveckling|förtätning/, AIM, 'Bebyggelsestruktur'], [/kommunikation|kollektivtrafik|gång-|cykel/, AIM, 'Kommunikation'],
    ];
    const words = (v) => opCatalog.fold(v).split(/[^\p{L}\p{N}-]+/u).filter((w) => w.length > 1);
    /** A word of a name in the catalogue that says something by itself. */
    const SMALL = new Set(['och', 'av', 'för', 'i', 'på', 'med', 'enligt', 'annan', 'övriga', 'område', 'områden', 'kommunens']);

    /**
     * The content types a heading may be today, the likeliest first. @param {string} heading @param {number} [most]
     * @returns {Promise<Array<{tema: string, typ: string, group: string, why: string}>>} why: the heading's word that pointed there
     */
    async function suggest(heading, most = 3) {
      const own = words(heading); if (!own.length) return [];
      const cat = await opCatalog.load(); const last = cat.versions.length - 1; const roots = new Map(cat.rows.filter((r) => !r.parent && r.names[last]).map((r) => [opCatalog.fold(r.names[last]), r]));
      const groups = Object.entries(plan.OP_CATEGORIES).filter(([k]) => !['plangeometri', 'omrade', 'underlag', 'lansstyrelsensinvandning', 'konsekvenser'].includes(k));
      const typesOf = (name) => { const root = roots.get(opCatalog.fold(name)); return root ? cat.rows.filter((r) => r.parent === root.uuid && r.names[last]).map((r) => r.names[last]) : []; };
      const found = []; const add = (tema, typ, why, n) => { const had = found.find((f) => f.tema === tema && f.typ === typ); if (had) { had.n = Math.max(had.n, n); return; } found.push({ tema, typ, group: plan.OP_CATEGORIES[tema], why, n }); };
      // A name of the catalogue in the heading says more than a word that only points to it.
      for (const [tema, name] of groups) for (const typ of typesOf(name)) {
        const names = words(typ).filter((w) => !SMALL.has(w)); const hits = names.filter((w) => own.includes(w)); if (hits.length && hits.length === names.length) add(tema, typ, hits.join(' '), (tema === LAND ? 3 : 2) + names.length);
      }
      RULES.forEach(([re, tema, typ], i) => { const w = own.find((x) => re.test(x)); if (w) add(tema, typ || plan.OP_CATEGORIES[tema], w, 2 - own.indexOf(w) * 0.1 - i * 0.001); });
      return found.sort((a, b) => b.n - a.n).slice(0, most).map(({ tema, typ, group, why }) => ({ tema, typ, group, why }));
    }
    return { RULES, suggest };
  });
})();
