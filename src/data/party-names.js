// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Who a party of a delivery is (P-1202): a person, an organisation or a role, told from the words a text gives. A role before or after
 * a name (Projektledare Eva Ek) stays in the document and only the name counts. What reads as a name but has neither a given name nor
 * an organisation's word is `unsure`: the review asks about it on its own, and the safe default treats it as a person.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/party-names', [], () => {
    /** Words of an organisation: a name with one is no person's. */
    const ORGANISATION = new RegExp('(?:^|[^\\p{L}])(?:ab|hb|kb|as|a/s|asa|aps|oy|oyj|inc|ltd|llc|gmbh|ag|plc|ek\\.?\\s*för\\.?|kommun|region|länsstyrelsen?|statens'
      + '|\\p{L}*(?:verket|styrelsen|myndigheten|nämnden|bolaget|föreningen|stiftelsen|gruppen|konsult(?:er)?|arkitekter|ingenjörer|bygg|byggnads|fastigheter|bostäder|entreprenad|anläggning|förvaltning(?:en)?|avdelning(?:en)?|kontor(?:et)?|projektering|installation(?:er)?|teknik|energi|ventilation|universitet(?:et)?|högskolan?|sjukhus(?:et)?|kyrkan?|skolan?|museet)'
      + '|group|architects?|engineers?|engineering|construction|consult(?:ing|ants?)?|council|authority|agency|university|department|office|studio|partners?|holding|invest|service|solutions|systems|projekt|international|vvs|rör'
      + '|sverige|norge|danmark|finland|suomi|ísland|island|norden|nordic|nordiska|scandinavia|sweden|norway|denmark|iceland|europe)(?![\\p{L}])', 'iu');
    /** One word of a role: it says what somebody does, never who it is. */
    const ROLE = new RegExp('^(?:(?:\\p{L}+[-/])*\\p{L}*(?:ledare|chef|samordnare|handläggare|konstruktör|projektör|ingenjör|arkitekt|granskare|förvaltare|beställare|mottagare|leverantör|entreprenör|kontrollant|administratör|direktör|koordinator|strateg|konsult)(?:n|en)?'
      + '|(?:bim|cad|vdc|gis)|byggherren?|ombud(?:et)?|sakkunnig[ae]?|ansvarig[ae]?|ansv|teknisk|tekniska|biträdande|vice|vd|kontakt(?:person)?|via|genom|att|attn|c/o|av|by'
      + '|project|design|technical|manager|leader|lead|coordinator|engineer|architect|director|officer|owner|client|contractor|supplier|reviewer|inspector|contact)[.:]?$', 'iu');
    const WORD = "\\p{Lu}[\\p{L}'’.-]*";
    const PERSON = new RegExp(`^${WORD}(?:\\s+(?:(?:af|von|van|de|der|la|da|al)\\s+)*${WORD}){1,3}$`, 'u');
    /** Common given names in the Nordic countries, the first part of a double name counts as well (Lars-Erik). */
    const GIVEN = new Set(('adam agneta albin alexander alexandra alf alfred ali alice allan alma amanda amir anders andreas andré anette anita anja ann anna anne anneli annette annika anton antti arne arvid astrid august axel barbro beata bengt benjamin benny berit bernt birgit birgitta bjarne björn bjørn bo britt bror börje camilla carin carina carl carolina caroline catarina catharina cecilia charlotta charlotte christer christian christina christoffer claes clara conny dag dan daniel daniela david dennis ebba edvard eero egil einar eino eirik elin elina elisabet elisabeth ella ellen elsa elias emelie emil emilia emma emmanuel erik erika erkki ester eva evelina fatima felix filip folke frank fredrik frida frode gabriel gabriella geir georg gerd gert greger greta gudrun gun gunilla gunnar gustaf gustav göran hanna hannah hanne hans harald harri hassan heidi heikki helen helena helene helge henning henrik henry herman hilda hugo håkan håkon ibrahim ida inga ingela inger ingrid ingvar irene isabella isabelle isak ivar jacob jakob jan jane janne jari jarl jenny jens jesper jessica joakim johan johanna johannes john johnny jon jonas jonathan jorma josef josefin josefine jukka julia juha jörgen jørgen kaj kalle karen kari karin karl karolina katarina katja kenneth kent kerstin kim kirsten kjell klara klas knut kristian kristin kristina kristoffer kurt lars lasse leena leif lena lennart leo lina linda linn linnea lisa lisbeth liv lotta louise lovisa lucas ludvig lukas magdalena magnus maja malin marcus margareta mari maria marianne marie marika markku markus martin martina matilda mats mattias matti maud max mia michael mikael mikko minna mohamed mohammed mona monica monika morten märta nadia natalie nicklas niclas nicole niklas nils nina noah ola olav ole oliver olle olof olov ove oscar oskar otto patricia patrik paul pauli pekka pelle per pernilla peter petra pia pontus paula rasmus rebecka reidar rickard rikard robert robin roger roland rolf ronny ronja rune sabina samuel sandra sara sebastian seppo sigrid simon siri siv sofia sofie solveig staffan stefan stein stella sten stig stina sture susanna susanne svante sven svend sverre sören søren tage tapio teemu terje therese thomas thor thorsten tim timo tina tobias tom tomas tommy tone tor torbjörn tord tore torsten tove trond ulf ulla ulrika ulrik urban vera veronica victor victoria viktor viktoria vilhelm ville vivianne walter wilhelm william yngve yvonne åke åsa åse ört östen').split(' '));
    const given = (word) => GIVEN.has(String(word).toLowerCase()) || GIVEN.has(String(word).toLowerCase().split('-')[0]);

    /** A text's people by the words of one part between separators. @param {string} part @returns {{name: string, sure: boolean}|null} null: no name of a person's */
    function inPart(part) {
      const words = part.split(/\s+/).filter(Boolean); const all = words.length;
      while (words.length && ROLE.test(words[0])) words.shift();
      while (words.length && ROLE.test(words[words.length - 1])) words.pop();
      const name = words.join(' ').replace(/^['’"”]+|['’"”]+$/g, '');
      if (!name || ORGANISATION.test(name)) return null;
      // A role with a given name alone: Projektledare Eva.
      if (words.length === 1) return all > 1 && /^\p{Lu}/u.test(name) && given(name) ? { name, sure: true } : null;
      if (!PERSON.test(name)) return null;
      if (words.some(given) || /^\p{Lu}\.?$/u.test(words[0]) || /(?:sson|ssen|sdotter|sdóttir|inen)$/iu.test(words[words.length - 1])) return { name, sure: true };
      // An acronym among ordinary words is a company's (WSP Mark); all in capitals says nothing.
      const caps = words.filter((w) => w.length > 1 && w === w.toUpperCase()).length;
      return caps && caps < words.length ? null : { name, sure: false };
    }
    /**
     * Who some names of parties are. @param {string[]} parties
     * @returns {{people: string[], unsure: string[]}} the names of people, and those that can be a company's as well
     */
    function split(parties) {
      const people = new Set(); const unsure = new Set();
      for (const party of parties) {
        const plain = String(party).replace(/\S+@\S+/g, ' ').replace(/[\d+()-]*\d{3,}[\d ()-]*/g, ' ');
        // Surname first, as a register has it: Ek, Eva.
        const rest = plain.replace(new RegExp(`(${WORD}),[ \\t]*(${WORD})(?=\\s*(?:$|[;/()\\n<>]))`, 'gu'), (all, last, first) => { if (!given(first) || given(last) || ORGANISATION.test(last) || ROLE.test(last)) return all; people.add(all.trim()); return ' ; '; });
        for (const part of rest.split(/[,;:/()\n<>|]+|\s+[-–—]\s+|\s+(?:och|samt|og|ja|and|eller|or)\s+/u)) { const found = inPart(part.trim()); if (found) (found.sure ? people : unsure).add(found.name); }
      }
      return { people: Array.from(people), unsure: Array.from(unsure).filter((x) => !people.has(x)) };
    }
    return { split };
  });
})();
