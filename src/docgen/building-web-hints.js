// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a building's website may tell without anyone having meant it (P-1528): a room named after the one who lives there, a property
 * that names a person, a safe, a key cabinet or a code, and what is marked as inside but is seen from outside. These are guesses from
 * words, wider than what docgen/building-web leaves out by itself, so they are shown to the person, who says what is to be hidden.
 *
 * - `of(content)`: the findings, each {id, kind: 'name'|'fact', why: 'person'|'guard', what, …}.
 * - `hide(content, ids)`: takes the chosen ones out of what the website is made of.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/building-web-hints', [], () => {
    /** What a room or a piece of furniture is called, after the name of the one it belongs to. */
    const PLACE = '(?:\\p{L}*rum(?:met)?|\\p{L}*kontor|ateljé|studio|\\p{L}*skåp|\\p{L}*garderob|\\p{L}*förråd|\\p{L}*säng|skrivbord|\\p{L}*lägenhet|lgh|plats|\\p{L}*room|office|study|den|desk|bed|closet|wardrobe|apartment|flat|suite)';
    /** Those that no one person is meant by. */
    const NOBODY = /^(barnens|barns|gästernas|gästens|gästs|husets|personalens|elevernas|elevens|lärarnas|patientens|patienternas|föräldrarnas|föräldrars|kundens|kundernas|besökarnas|besökares|chefens|skolans|lägenhetens|familjens|pojkarnas|flickornas|herrarnas|damernas|vuxnas|husmors|vaktmästarens|kids'?|kid's|children'?s|parents'?|parent's|guests?'?|guest's|staff'?s?|teachers?'?|teacher's|nurses?'?|nurse's|girls'?|boys'?|ladies'?|men'?s|women'?s|masters?|master's|patient'?s|students?'?|student's|allmänhetens|vindens|källarens|glass?|trappans|grovkökets|sales|class|business|press|process|access|fitness|wellness|express|guess|cross)$/iu;
    const OWNED = new RegExp(`^(\\p{Lu}\\p{Ll}+(?:[sxz]|[:'’]s|['’]))\\s+(?:\\p{Ll}+\\s+)?${PLACE}(?!\\p{L})`, 'u');
    const AFTER = new RegExp(`^\\p{L}*(?:rum|kontor|lägenhet|room|office|apartment|lgh)(?:\\s+\\d+)?\\s*[-–:,(]?\\s+?\\(?(\\p{Lu}\\p{Ll}{2,})\\)?$`, 'iu');
    /** Words that stand after a room's word without being a name. */
    const PLAIN = /^(Norr|Söder|Syd|Öster|Öst|Väster|Väst|Nord|North|South|East|West|Stor|Stort|Stora|Liten|Litet|Lilla|Small|Large|Big|Main|Left|Right|Vänster|Höger|Upper|Lower|Övre|Nedre|Space|Area|Vind|Källare|Entré|Entre|Hall|Kök|Bad|Gäst|Barn|Extra|Plan|Room|Suite|Building|Block|Hus)$/iu;
    const FAMILY = /(?<!\p{L})(?:[Ff]amiljen|[Ff]am\.|[Ff]amily|[Ff]ru|[Hh]err|Mrs?\.?|Ms\.?|Dr\.)\s+(?!Room|Bath|Kitchen|Entr|Area)\p{Lu}\p{Ll}/u;
    const SURNAME = /\p{Lu}\p{Ll}+(?:sson|sdotter|qvist|quist)s?(?!\p{L})/u;
    const PERSON_FACT = /brukare|beställare|byggherre|arkitekt(?!ur)|architect(?!ur)|(?<!\p{L})client|handläggare|signatur|initial(?:er|s)(?!\p{L})|resident(?!ial)|innehavare|nyttjare|hyres|approved ?by|checked ?by|designed ?by|drawn ?by|godkänd ?av|ritad ?av|granskad ?av/iu;
    const GUARD = /kassaskåp|vapenskåp|värdeskåp|(?<!\p{L})(?:bank)?valv(?!\p{L})|säkerhetsrum|panikrum|panic ?room|safe ?room|strong ?room|(?<!\p{L})(?:vault|safe)(?!\p{L})|gun ?(?:safe|cabinet)|server ?(?:rum|room)|nyckel(?!tal|ord)|(?<!\p{L})key ?(?:box|cabinet|safe|code|card)|(?:port|dörr|larm|lås|pass)kod|(?<!\p{L})(?:kod|pin|pin-?kod|cctv|rfid)(?!\p{L})|kamera|camera|väktare|övervak|surveil|access ?(?:control|code)|passer|inbrott|burglar|(?<!k)larm|alarm|(?<![bf])lås(?!sa)/iu;

    /** Whether a name may point out a person. @param {string} name */
    function person(name) {
      const s = String(name || '').trim(); const own = OWNED.exec(s); if (own && !NOBODY.test(own[1])) return true; const after = AFTER.exec(s); if (after && /^\p{Lu}/u.test(after[1]) && !PLAIN.test(after[1])) return true;
      return FAMILY.test(s) || SURNAME.test(s);
    }
    const why = (name) => (person(name) ? 'person' : GUARD.test(String(name || '')) ? 'guard' : '');

    /** @param {any} c what docgen/building-web `choose` gave @returns {Array<{id: string, kind: string, why: string, what: string, values: string[], n: number}>} */
    function of(c) {
      const out = new Map(); const add = (id, kind, reason, what, value) => { let x = out.get(id); if (!x) out.set(id, x = { id, kind, why: reason, what, values: [], n: 0 }); x.n++; if (value && x.values.length < 3 && !x.values.includes(value)) x.values.push(value); };
      const free = !!(c.settings && c.settings.guard); const known = !!(c.settings && c.settings.persons);
      for (const p of c.parts) { const w = why(p.name); if (w === 'person' || (w && !free)) add('name:' + p.name, 'name', w, p.name, ''); }
      c.sets.forEach(([set, rows]) => { for (const [name, value] of rows) { const guard = !free && (GUARD.test(name) || GUARD.test(value)); const who = !known && (PERSON_FACT.test(name) || person(value)); if (guard || who) add('fact:' + JSON.stringify([set, name]), 'fact', who ? 'person' : 'guard', name, value); } });
      return Array.from(out.values()).sort((a, b) => (a.kind === b.kind ? a.what.localeCompare(b.what) : a.kind === 'name' ? -1 : 1));
    }
    /** Takes the chosen findings out: a name becomes that of its kind, a property is gone. The IFC file, which still has them, then stays behind. @param {any} c @param {Set<string>} ids */
    function hide(c, ids) {
      if (!ids.size) return; const label = new Map(c.kinds.map((k) => [k.cls, k.label])); c.settings = Object.assign({}, c.settings, { ifcFile: false });
      c.parts.forEach((p) => { if (ids.has('name:' + p.name)) p.name = label.get(p.cls) || ''; }); for (const r of c.rooms) if (ids.has('name:' + r.name)) r.name = c.parts[r.part].name;
      c.sets = c.sets.map(([set, rows]) => [set, rows.filter(([name]) => !ids.has('fact:' + JSON.stringify([set, name])))]); const gone = new Set(c.sets.map((x, i) => (x[1].length ? -1 : i))); for (const p of c.parts) p.sets = p.sets.filter((i) => !gone.has(i));
    }
    return { of, hide, person, why };
  });
})();
