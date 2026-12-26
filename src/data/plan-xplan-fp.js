// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A German *Flächennutzungsplan* in the exchange standard XPlanung (XPlanGML 4.0 to 6.1), read into the rows of a comprehensive plan
 * (data/plan OP_COLUMNS, P-2736). It is a plan for the authorities and binds nobody else (BauGB § 5 and § 7), so it is kept as a
 * comprehensive plan is and never as one that a building is held against; but its words are its own: `tema` is a heading of the
 * Planzeichenverordnung or what the content is when it is no *Darstellung* of the plan, `innehallstyp` the German name, and no
 * Swedish category stands for any of it (THEMES, which viz/op-symbols draws and lists by).
 *
 * What is the same as in a Bebauungsplan (the names, the codes, the headings) comes from data/plan-xplan. What differs is here: the
 * classes of the FP schema, *Darstellung* in place of *Festsetzung* (code 1000 before 6.0 and 3000 from it, 1500 for the classes of
 * other law before it), and measures for the whole of an area (GFZ, GRZ, BMZ), which stand in `precisering`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-xplan-fp', ['data/geo', 'data/plan-xplan'], (geo, xplan) => {
    const { str, num, list, said, spoken, code } = xplan.TOOLS;
    const { CLASSES, ZONES, KINDS, SPECIAL, STATUS, UNSAID } = xplan.TABLES;
    const H = Object.assign({}, xplan.HEADINGS, { text: 'Textliche Darstellungen', boden: 'Flächen für Aufschüttungen, Abgrabungen und die Gewinnung von Bodenschätzen' });
    /** The theme of the plan's own boundary. */
    const OUTLINE = 'Räumlicher Geltungsbereich';
    /** What the content is by its Rechtscharakter, for the plan's own classes and for those of other law (SO_) before 6.0. */
    const TAKEN = 'Nachrichtliche Übernahmen'; const BOUND = 'Festsetzungen eines Bebauungsplans'; const LAND = 'Inhalte eines Landschaftsplans';
    const CHARACTER = {
      fp: { 1000: 'own', 2000: TAKEN, 3000: 'Hinweise', 4000: 'Vermerke', 5000: 'Kennzeichnungen' },
      so: { 1000: BOUND, 1500: 'own', 1800: LAND, 2000: TAKEN, 3000: 'Hinweise', 4000: 'Vermerke', 5000: 'Kennzeichnungen' },
      new: { 1000: BOUND, 2000: TAKEN, 3000: 'own', 5000: LAND, 5100: LAND, 5200: LAND, 5300: LAND, 6000: 'Hinweise', 7000: 'Kennzeichnungen', 8000: 'Vermerke' },
    };
    /** The themes in the legend's order. */
    const THEMES = [H.art, H.gemein, H.verkehr, H.ver, H.gruen, H.wasser, H.boden, H.land, H.natur, H.denkmal, H.sonst, H.text, TAKEN, 'Kennzeichnungen', 'Vermerke', 'Hinweise', BOUND, LAND, UNSAID, OUTLINE];
    const PLACE = new Map(THEMES.map((name, i) => [name, i]));
    /** A theme's place in the order, -1 for a row of another plan. @param {any} row */
    const placeOf = (row) => { const n = PLACE.get(str(row && row.tema)); return n === undefined ? -1 : n; };
    /** Whether a row is an area with a use of its own, which the map fills. @param {any} row */
    const isUse = (row) => placeOf(row) >= 0 && !!str(row.farg);

    const TYPES = { 1000: 'Flächennutzungsplan', 2000: 'Gemeinsamer Flächennutzungsplan', 3000: 'Regionaler Flächennutzungsplan', 4000: 'Flächennutzungsplan mit regionalplanerischen Festlegungen', 5000: 'Sachlicher Teilflächennutzungsplan', 9999: 'Sonstige Planart' };
    /** The steps that are called something else than a Bebauungsplan's. */
    const STEPS = Object.assign({}, STATUS, { 3000: 'Planbeschluss', 4000: 'Wirksam', 4500: '4500', 45000: '45000', 45001: '45001' });
    const ROADS = Object.assign({}, CLASSES.SO_Strassenverkehr[2], { 1300: 'Ortsdurchfahrt', 1400: 'Sonstiger Verkehrsweg', 14010: 'Überführender Verkehrsweg', 14011: 'Unterführender Verkehrsweg', 140010: 'Überführender Verkehrsweg', 140011: 'Unterführender Verkehrsweg', 140013: 'Landwirtschaftlicher Verkehr', 3000: 'Carsharing', 3100: 'Bikesharing', 3200: 'B+R-Anlage', 3300: 'Parkhaus' });
    const OUTSIDE = { 1000: 'Land- oder Forstwirtschaft', 10000: 'Aussiedlerhof', 10001: 'Altenteil', 10002: 'Reiterhof', 10003: 'Gartenbaubetrieb', 10004: 'Baumschule', 1200: 'Versorgung oder ortsgebundener Betrieb', 12000: 'Wasser', 12001: 'Gas', 12002: 'Wärme', 12003: 'Elektrizität', 12004: 'Telekommunikation', 12005: 'Abwasser', 1400: 'Ortsgebundener Gewerbebetrieb', 1600: 'Besonderes Vorhaben', 1800: 'Erneuerbare Energien', 18000: 'Windenergie', 18001: 'Wasserenergie', 18002: 'Solarenergie', 18003: 'Biomasse', 2000: 'Kernenergie', 20000: 'Nutzung der Kernenergie', 20001: 'Entsorgung radioaktiver Abfälle', 99990: 'Einzelhof', 99991: 'Bebaute Fläche im Außenbereich' };
    const CLIMATE = { 1000: 'Erhalt von Freiflächen mit Vegetation', 10000: 'Erhalt privater Grünflächen', 10001: 'Erhalt öffentlicher Grünflächen', 10002: 'Erhalt einer Kaltluftschneise' };
    /** The classes that say the same as one of a Bebauungsplan. */
    const LIKE = { FP_Gemeinbedarf: 'BP_GemeinbedarfsFlaeche', FP_SpielSportanlage: 'BP_SpielSportanlagenFlaeche', FP_VerEntsorgung: 'BP_VerEntsorgung', FP_Gruen: 'BP_GruenFlaeche', FP_Gewaesser: 'BP_GewaesserFlaeche', FP_Wasserwirtschaft: 'BP_WasserwirtschaftsFlaeche', FP_Landwirtschaft: 'BP_Landwirtschaft', FP_LandwirtschaftsFlaeche: 'BP_Landwirtschaft', FP_WaldFlaeche: 'BP_WaldFlaeche',
      FP_AusgleichsFlaeche: 'BP_AusgleichsFlaeche', FP_SchutzPflegeEntwicklung: 'BP_SchutzPflegeEntwicklungsFlaeche', FP_Kennzeichnung: 'BP_KennzeichnungsFlaeche', FP_UnverbindlicheVormerkung: 'BP_UnverbindlicheVormerkung' };
    /** The others: [heading, name, the codes of what it is for, colour of an area that is a use], as data/plan-xplan's CLASSES. */
    const OWN = {
      FP_Strassenverkehr: [H.verkehr, 'Straßenverkehrsfläche', ROADS, 'gul'], SO_Strassenverkehr: [H.verkehr, 'Straßenverkehrsfläche', ROADS, 'gul'],
      FP_Aufschuettung: [H.boden, 'Fläche für Aufschüttungen', null, 'beige'], FP_Abgrabung: [H.boden, 'Fläche für Abgrabungen', null, 'beige'], FP_Bodenschaetze: [H.boden, 'Fläche für die Gewinnung von Bodenschätzen', null, 'beige'],
      FP_KeineZentrAbwasserBeseitigungFlaeche: [H.ver, 'Baufläche ohne zentrale Abwasserbeseitigung'], FP_ZentralerVersorgungsbereich: [H.sonst, 'Zentraler Versorgungsbereich'],
      FP_AnpassungKlimawandel: [H.sonst, 'Anpassung an den Klimawandel', CLIMATE], FP_NatuerlicherKlimaschutz: [H.natur, 'Natürlicher Klimaschutz'], FP_DarstellungNachLandesrecht: [H.sonst, 'Darstellung nach Landesrecht'], FP_GenerischesObjekt: [H.sonst, 'Sonstige Darstellung'],
      FP_FlaecheOhneDarstellung: [H.sonst, 'Fläche ohne Darstellung', null, 'ljusgrå'], FP_VorbehalteFlaeche: [H.sonst, 'Fläche mit Vorbehalt'], FP_PrivilegiertesVorhaben: [H.sonst, 'Privilegiertes Vorhaben im Außenbereich', OUTSIDE],
      FP_NutzungsbeschraenkungsFlaeche: [H.sonst, 'Nutzungsbeschränkung'], FP_Nutzungsbeschraenkung: [H.sonst, 'Nutzungsbeschränkung'], FP_TextlicheDarstellungsFlaeche: [H.text, 'Fläche mit textlicher Darstellung'], FP_TextAbschnittFlaeche: [H.text, 'Fläche mit textlicher Darstellung'],
    };
    const TEXT = /_TextAbschnitt$/;
    const READ = /^(FP|SO|LP)_/;

    /** The measures an area has, in words. @param {any} q @returns {string[]} */
    function measuresOf(q) {
      const out = [];
      for (const key of ['GFZ', 'GRZ', 'BMZ']) {
        const [top, lo, hi, mean] = [num(q[key]), num(q[key + 'min']), num(q[key + 'max']), num(q[key + 'durchschnittlich'])];
        if (top !== null) out.push(`${key} höchstens ${said(top)}`);
        if (hi !== null) out.push(lo !== null ? `${key} ${said(lo)} bis ${said(hi)}` : `${key} höchstens ${said(hi)}`);
        else if (lo !== null) out.push(`${key} mindestens ${said(lo)}`);
        if (mean !== null) out.push(`${key} durchschnittlich ${said(mean)}`);
      }
      return out;
    }

    /**
     * The features of a file (io/importers/gml read with data/plan-xplan OBJECTS kept) → {plan, rows, plans}, as data/plan-xplan
     * read gives them for a Bebauungsplan. @param {{features: any[], crs: string}} got @param {number} version
     */
    function read(got, version) {
      const features = got.features || []; const rows = [];
      const plans = features.filter((f) => f.type === 'FP_Plan'); const p = (plans[0] && plans[0].props) || {};
      const sections = features.filter((f) => f.type === 'FP_Bereich'); const sectionOf = new Map(sections.map((f) => [str(f.id), str(f.props.name) || str(f.props.nummer)]));
      const texts = features.filter((f) => TEXT.test(f.type));
      const place = (g) => (g ? geo.toWgs84(g, got.crs || undefined) : null);
      const targets = (v) => list(v).map((href) => href.replace(/^.*#/, ''));
      const add = (o) => {
        const geometry = place(o.geometry);
        rows.push({ objektid: str(o.objektid), tema: o.tema, innehallstyp: str(o.innehallstyp), namn: str(o.namn), precisering: (o.precisering || []).map(str).filter(Boolean).join('; '), anvandningsstatus: '', kompletterande: str(o.kompletterande), utbyggnadsordning: '',
          planhandelse: str(o.planhandelse), planhandelse_datum: str(o.planhandelse_datum), beslut: '', geometrityp: geometry ? geometry.type : '', egenskaper: o.facts && Object.keys(o.facts).length ? JSON.stringify(o.facts) : '', lager: '', fil: '', farg: o.farg ? o.farg.charAt(0).toUpperCase() + o.farg.slice(1) : '', ordning: rows.length, geometri: geometry ? JSON.stringify(geometry) : null });
      };
      const status = code(STEPS, p.rechtsstand); const day = (key) => str(p[key]).slice(0, 10);
      const since = str(p.rechtsstand) === '4000' ? day('wirksamkeitsDatum') : str(p.rechtsstand) === '3000' ? day('planbeschlussDatum') : '';

      for (const f of plans) add({ objektid: f.id, tema: OUTLINE, innehallstyp: code(TYPES, f.props.planArt), namn: f.props.name, planhandelse: status, planhandelse_datum: since, geometry: f.geometry });

      for (const f of features) {
        if (!READ.test(f.type) || /_(Plan|Bereich)$/.test(f.type) || TEXT.test(f.type)) continue;
        const q = f.props || {}; const flat = /Polygon/.test((f.geometry && f.geometry.type) || '');
        const [heading, name, names, colour] = OWN[f.type] || CLASSES[LIKE[f.type] || f.type] || [H.sonst, spoken(f.type)];
        const characters = version >= 6 ? CHARACTER.new : /^FP_/.test(f.type) ? CHARACTER.fp : CHARACTER.so;
        const said0 = xplan.characterOf(q); const character = characters[said0] || (!said0 && /^FP_/.test(f.type) ? 'own' : UNSAID);
        const tema = character === 'own' ? heading : character;
        // An area lying over the others (flaechenschluss false) and what another plan or law says fill nothing.
        const fills = (c) => (character === 'own' && flat && str(q.flaechenschluss) !== 'false' ? c || '' : '');
        const facts = xplan.factsOf(q); const inside = sections.length > 1 ? targets(q.gehoertZuBereich || q.gehoertZuFP_Bereich || q.gehoertNachrichtlichZuBereich).map((id) => sectionOf.get(id)).filter(Boolean) : [];
        if (inside.length) facts.bereich = inside.join('; ');
        const base = { objektid: f.id, tema, geometry: f.geometry, facts };
        if (f.type === 'FP_BebauungsFlaeche') {
          const zone = ZONES[str(q.besondereArtDerBaulNutzung)] || KINDS[str(q.allgArtDerBaulNutzung)] || ['', 'Baufläche', 'ljusgrå'];
          const label = str(q.gliederung1);
          const special = list(q.sonderNutzung || q.sondernutzung || q['sondernutzung.allgemein']).filter((c) => c !== '9999').map((c) => code(SPECIAL, c));
          add(Object.assign(base, { tema: character === 'own' ? H.art : tema, innehallstyp: zone[1], namn: !label || !zone[0] || label.startsWith(zone[0]) ? label || zone[0] : zone[0] + ' ' + label, kompletterande: str(q.besondereArtDerBaulNutzung) || str(q.allgArtDerBaulNutzung), farg: fills(zone[2]),
            precisering: special.concat(str(q.nutzungText), str(q['sondernutzung.nutzungText']), measuresOf(q), str(q.text)) }));
          continue;
        }
        const kinds = Object.keys(q).filter((k) => /^(zweckbestimmung|besondereZweckbestimmung|weitere(Besond)?Zweckbestimmung\d*|artDerFestlegung)(\.allgemein)?$/.test(k) || (k === 'massnahme' && f.type === 'FP_AnpassungKlimawandel')).flatMap((k) => list(q[k])).filter((c) => c !== '9999');
        const words = names ? Array.from(new Set(kinds)).map((c) => code(names, c)).join(', ') : '';
        add(Object.assign(base, { innehallstyp: name + (words ? ': ' + words : ''), namn: str(q.gliederung1), kompletterande: kinds.join(', '), farg: fills(colour),
          precisering: [q.abbaugut, q.aufschuettungsmaterial, q.vorbehalt, q.vorhaben, q.vormerkung, q.nutzung, q.kurzbeschreibung, q.textlicheErgaenzung, q['zweckbestimmung.textlicheErgaenzung'], q.sonstZiel, q.text, q.aufschrift] }));
      }

      // The written part: with the areas that point to it, or that it points to (6.1), and for the whole plan when there is none.
      for (const t of texts) {
        const own = new Set(targets(t.props.gehoertZuObjekt));
        const at = features.filter((f) => own.has(str(f.id)) || targets((f.props || {}).refTextInhalt).includes(str(t.id)));
        const text = str(t.props.text) || str(t.props['refText.referenzName']); if (!text) continue;
        const polys = at.flatMap((f) => (!f.geometry ? [] : f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []));
        const character = (version >= 6 ? CHARACTER.new : CHARACTER.fp)[str(t.props.rechtscharakter)] || 'own';
        add({ objektid: t.id, tema: character === 'own' ? H.text : character, innehallstyp: 'Textliche Darstellung', namn: t.props.schluessel, precisering: [text], facts: { geltungsbereich: at.length ? at.map((f) => str(f.id)) : 'Plan' }, geometry: polys.length ? { type: 'MultiPolygon', coordinates: polys } : null });
      }

      const towns = Array.isArray(p.gemeinde) ? p.gemeinde : [];
      const antal = {}; for (const r of rows) antal[r.tema] = (antal[r.tema] || 0) + 1;
      const editions = Array.from(new Set([p].concat(sections.map((f) => f.props)).map(xplan.editionOf).filter(Boolean)));
      const steps = [['Aufstellungsbeschluss', 'aufstellungsbeschlussDatum'], ['Entwurfsbeschluss', 'entwurfsbeschlussDatum'], ['Planbeschluss', 'planbeschlussDatum'], ['Genehmigung', 'genehmigungsDatum'], ['Wirksamkeit', 'wirksamkeitsDatum'], ['Änderungen berücksichtigt bis', 'aenderungenBisDatum'], ['Untergang', 'untergangsDatum']];
      const plan = { slag: 'oversiktsplan', land: 'DE', format: 'flaechennutzungsplan-xplan', objektid: str(plans[0] && plans[0].id), beteckning: str(p.nummer), namn: str(p.name) || 'Flächennutzungsplan', kommun: towns.map((x) => str(x.gemeindeName)).filter(Boolean).join(', '), kommunkod: towns.map((x) => str(x.ags) || str(x.rs)).filter(Boolean).join(', '),
        status, typ: code(TYPES, p.planArt), datumPlanhandelse: since, crs: str(got.crs), xplan: version ? version.toFixed(1) : '', bauNVO: editions.join('; '), antal,
        uppgifter: steps.map(([label, key]) => ({ label, value: day(key) })).concat({ label: 'Sachgebiet', value: str(p.sachgebiet) }).filter((x) => x.value) };
      xplan.addPapers(plan, plans[0], sections);
      plan.olast = xplan.unread(features, (f) => READ.test(f.type) && !/^(SO|LP)_(Plan|Bereich)$/.test(f.type));
      return { plan, rows, plans: plans.length, sheets: xplan.sheetsOf(plans[0], features, /^(FP_Bereich|\w+_Raster\w+)$/) };
    }

    /** What a class is called and its codes in words, from its own table or from the class of a Bebauungsplan that says the same. @param {string} cls */
    const wordsOf = (cls) => /** @type {any} */ (OWN)[cls] || CLASSES[/** @type {any} */ (LIKE)[cls] || cls] || null;
    return { read, placeOf, isUse, wordsOf, THEMES, OUTLINE, TYPES };
  });
})();
