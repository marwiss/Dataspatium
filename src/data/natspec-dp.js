// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The requirements of Lantmäteriet's national information specification Detaljplan 4.1 as Dataregium's check
 * `detaljplan_natspec` names them (copied from Dataregium's opencde/geo/natspec-detaljplan-4.1.json, SA-321): an id, the
 * level the national geodata platform gives a failure (stop or warning), whether the server checks it, the source and the
 * words in Swedish and English, our own words of the specification and its guidance. `findings` reads the server's detail of a
 * failed or warned check (`stop: DP-0003 (<object>); warning: …`) into those words.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/natspec-dp', ['ui/i18n'], (i18n) => {
    /** @type {Array<{id: string, level: string, checked: boolean, needs?: string, source: string, sv: string, en: string}>} */
    const REQUIREMENTS = [
      {"id": "DP-Krav-0002", "level": "stop", "checked": true, "source": "natspec 4.1, 6", "sv": "Varje detaljplan har en geometri.", "en": "Every plan has a geometry."},
      {"id": "DP-Krav-0003", "level": "stop", "checked": true, "source": "natspec 4.1, 6", "sv": "Varje planbestämmelse har en geometri.", "en": "Every plan provision has a geometry."},
      {"id": "DP-Krav-0004", "level": "stop", "checked": true, "source": "natspec 4.1, 6", "sv": "Objekten har informationsmodellens form: obligatoriska uppgifter finns och har rätt typ.", "en": "The objects have the information model's form: the mandatory attributes are there, of the right type."},
      {"id": "DP-Krav-0005", "level": "stop", "checked": true, "source": "natspec 4.1, 6", "sv": "Objekten följer informationsmodellens regler: en bestämmelse hör till en detaljplan i leveransen.", "en": "The objects follow the information model's rules: a provision belongs to a plan of the delivery."},
      {"id": "DP-Krav-0006", "level": "stop", "checked": true, "source": "natspec 4.1, 6", "sv": "Värdena hör till kodlistorna, också referenssystemen (EPSG:3006–3018, höjd EPSG:5613).", "en": "The values belong to the code lists, the reference systems too (EPSG:3006–3018, height EPSG:5613)."},
      {"id": "DP-Krav-0011", "level": "warning", "checked": true, "source": "natspec 4.1, 6; vägledning 3.5, 7.1", "sv": "Bestämmelser i en plan påbörjad efter 2021-12-31 ligger inte 0,1–0,4 m från varandra.", "en": "Provisions of a plan begun after 2021-12-31 do not lie 0.1–0.4 m apart."},
      {"id": "DP-Krav-0012", "level": "warning", "checked": true, "source": "natspec 4.1, 6; vägledning 3.5, 7.1", "sv": "Bestämmelser i en plan påbörjad före 2022-01-01 ligger inte 0,1–1,9 m från varandra.", "en": "Provisions of a plan begun before 2022-01-01 do not lie 0.1–1.9 m apart."},
      {"id": "DP-Krav-0013", "level": "warning", "checked": true, "source": "natspec 4.1, 6; vägledning 3.5, 7.1", "sv": "Bestämmelseytor i en plan påbörjad efter 2021-12-31 överlappar inte med mindre än 5 m².", "en": "Provision areas of a plan begun after 2021-12-31 do not overlap by less than 5 m²."},
      {"id": "DP-Krav-0014", "level": "warning", "checked": true, "source": "natspec 4.1, 6; vägledning 3.5, 7.1", "sv": "Bestämmelseytor i en plan påbörjad före 2022-01-01 överlappar inte med mindre än 5 m².", "en": "Provision areas of a plan begun before 2022-01-01 do not overlap by less than 5 m²."},
      {"id": "DP-Krav-0017", "level": "warning", "checked": true, "needs": "catalogue", "source": "natspec 4.1, 6", "sv": "Bestämmelseformuleringen stämmer med Boverkets planbestämmelsekatalog.", "en": "A provision's wording matches Boverket's catalogue of plan provisions."},
      {"id": "DP-Krav-0018", "level": "stop", "checked": true, "source": "natspec 4.1, 6", "sv": "Ingen gränslinje korsar sig själv.", "en": "No boundary crosses itself."},
      {"id": "BAS-005", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "Leveransen har inga historiska versioner (inget \"version giltig till\").", "en": "The delivery holds no historical versions (no \"version valid to\")."},
      {"id": "BAS-006", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "Ingen text är tom eller bara blanktecken.", "en": "No text is empty or blank."},
      {"id": "BAS-010", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "En referens har identitet eller länk.", "en": "A reference has an identity or a link."},
      {"id": "BAS-011", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "En tidsperiods från-datum är före dess till-datum.", "en": "A period's start is before its end."},
      {"id": "DP-0002", "level": "stop", "checked": true, "source": "natspec 4.1, 6; vägledning 3.5, 7.2.1", "sv": "Hela planområdet täcks av bestämmelser, inom 10 cm.", "en": "The provisions cover the whole plan area, within 10 cm."},
      {"id": "DP-0003", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1 och 7.2.1", "sv": "Ingen bestämmelse ligger mer än 10 cm utanför planområdet.", "en": "No provision lies more than 10 cm outside the plan area."},
      {"id": "DP-0004", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "Plangeometrin är en yta eller en kropp.", "en": "The plan's geometry is a surface or a solid."},
      {"id": "DP-0005", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "En plan med laga kraft har beteckning, kvalitetsbeskrivningar, planbeskrivning och minst en bestämmelse.", "en": "A plan in force has a designation, quality descriptions, a plan description and at least one provision."},
      {"id": "DP-0009", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "Ett bestämmelsevärde av typen decimaltal har värdetyp och enhet.", "en": "A decimal provision value has a value type and a unit."},
      {"id": "DP-0010", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "Planer påbörjade efter 2021-12-31 har tidpunkt och metod för lägesbestämning; osäkert läge anges inte.", "en": "Plans begun after 2021-12-31 give when and how positions were determined; uncertain position is not given."},
      {"id": "DP-0012", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "En bestämmelse i en plan med laga kraft påbörjad efter 2021-12-31 har en planbestämmelsebeskrivning.", "en": "A provision of a plan in force begun after 2021-12-31 has a description."},
      {"id": "DP-0014", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "En plan med laga kraft har en beslutshandling med plankarta.", "en": "A plan in force has a decision document holding the plan map."},
      {"id": "DP-0015", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "Vertikal avgränsning bara på bestämmelser med punkt, linje eller yta.", "en": "A vertical limit only on provisions that are a point, a line or a surface."},
      {"id": "DP-0016", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "Vertikal avgränsning bara på planer med yta.", "en": "A vertical limit only on plans that are a surface."},
      {"id": "DP-0017", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "En plan med laga kraft har beslutsinformation med diarienummer, beslutstyp, beslutshandling, datumen och genomförandetiden.", "en": "A plan in force has decision information with the case number, decision type, decision document, dates and implementation period."},
      {"id": "DP-0018", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "En bestämmelsegeometri är en punkt, linje, yta eller kropp, inte en multigeometri.", "en": "A provision's geometry is a point, a line, a surface or a solid, not a multi-geometry."},
      {"id": "DP-0019", "level": "stop", "checked": false, "source": "vägledning 3.5, 7.1", "sv": "En teknisk anläggning anges med den generella bestämmelsen \"Tekniska anläggningar\".", "en": "A technical installation uses the general provision \"Tekniska anläggningar\"."},
      {"id": "DP-0020", "level": "stop", "checked": false, "source": "vägledning 3.5, 7.1", "sv": "Motivet till en teknisk anläggning är bara \"Tekniska anläggningar\".", "en": "The motive of a technical installation is only \"Tekniska anläggningar\"."},
      {"id": "DP-0021", "level": "stop", "checked": false, "source": "vägledning 3.5, 7.1", "sv": "Formuleringen av en teknisk anläggning är bara \"Tekniska anläggningar\".", "en": "The wording of a technical installation is only \"Tekniska anläggningar\"."},
      {"id": "DP-0022", "level": "stop", "checked": false, "source": "vägledning 3.5, 7.1", "sv": "Variabler i en formulering ur katalogen anges som bestämmelsevärden, och inga andra.", "en": "Variables of a wording from the catalogue are given as provision values, and no others."},
      {"id": "DP-0023", "level": "stop", "checked": true, "source": "vägledning 3.5, 7.1", "sv": "Ursprunglig geometri anger varken format eller typ.", "en": "An original geometry gives neither format nor type."},
    ];
    const BY_ID = new Map(REQUIREMENTS.map((r) => [r.id, r]));
    /**
     * The findings in a check's detail, each with its requirement's words in the UI language (Swedish where the language is
     * Swedish, else English) or null for an id the list does not know; "and N more" is kept as `more`.
     * @param {string} detail @returns {{items: Array<{level: string, id: string, object: string, text: string|null}>, more: number}}
     */
    function findings(detail) {
      const items = []; let more = 0;
      const sv = String(i18n.language ? i18n.language() : 'sv') === 'sv';
      for (const part of String(detail || '').split(/;\s*/)) {
        const m = /^(stop|warning):\s*([A-Za-z]+-(?:[A-Za-z]+-)?\d+)\s*(?:\((.*)\))?$/.exec(part.trim());
        if (m) {
          const r = BY_ID.get(m[2]);
          items.push({ level: m[1], id: m[2], object: m[3] || '', text: r ? (sv ? r.sv : r.en) : null });
          continue;
        }
        const n = /^and (\d+) more$/.exec(part.trim());
        if (n) more = Number(n[1]);
      }
      return { items, more };
    }
    /** A requirement with its words in the UI language, or null. @param {string} id @returns {{id: string, level: string, source: string, text: string}|null} */
    function requirement(id) {
      const r = BY_ID.get(id);
      return r ? { id: r.id, level: r.level, source: r.source, text: String(i18n.language ? i18n.language() : 'sv') === 'sv' ? r.sv : r.en } : null;
    }
    return { VERSION: "4.1", REQUIREMENTS, findings, requirement };
  });
})();
