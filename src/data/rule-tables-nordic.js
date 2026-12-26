// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The rules with a number of Norway, Denmark, Finland, Iceland, Åland, the Faroe Islands and Greenland that data/rule-library tries on a model (P-1504, F664), read
 * in the texts of the acts 2026-12-23. Each says what it measures (`tells`, a measure of data/rule-tables), its limit, its section and
 * the section's own words; data/rule-tables adds how it is measured. Where a section gives several figures by what the building or the
 * room is for, which a model does not say, `min` or `max` is the figure that no case goes past and `judge` the strictest one: between
 * them a person judges, and `cond` (a rulelib.cond.<id>) says which figure is for what. `soft`: the model does not show all that the
 * section asks, so what is past the limit is for a person to judge as well. `advice: 'guide'`: the act itself says that the figure is a
 * way to meet the rule and that another may do (Iceland's viðmiðunarreglur, Denmark's "anses som opfyldt, når").
 *
 * `advice: 'refer'`: the figure stands in guidance whose text is not free to give again, so there is no quote but a link (P-1534).
 * The rules on rooms, distances between buildings, the rescue service's ways and escape windows' height over the ground were read 2026-12-25 (P-1766).
 * Germany's building acts belong to a state each (P-2732): the table DE has Hesse's, read 2026-12-25,
 * and North Rhine-Westphalia's and Bavaria's, read 2026-12-26 (P-2768); a state's sets apply only where it is chosen.
 * Pure data.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/rule-tables-nordic', ['data/rulesets'], (rulesets) => {
    /** What a frame and leaf may take of a door's or a window's width or height, in metres. */
    const FRAME = 0.1;
    const SOFT = { soft: true }; const GUIDE = { advice: 'guide', soft: true }; const REFER = { advice: 'refer', soft: true };
    /**
     * A table's maker: a rule of a country's set. @param {string} country @param {Record<string, string>} acts the act by subject, as the register names it
     * @param {string} [state] the state whose act it is
     * @returns {(subject: string, tells: string, section: string, limit: any, quote: string, id?: string) => any}
     */
    const of = (country, acts, state) => (subject, tells, section, limit, quote, id = tells) => {
      const { act: other, ...rest } = limit; const a = rulesets.act(other || acts[subject]); const set = rulesets.list(country, subject).find((s) => s.values && s.values.rules && !s.values.as && s.state === state);
      if (!set) throw new Error(`No set with rules in the register: ${country} ${subject}`);
      return Object.assign({ id: `${country.toLowerCase()}${state ? '-' + state.toLowerCase() : ''}-${id}`, tells, set: set.id, subject, property: 0, foreign: true, regulation: { id: a.id, forfattning: a.short || a.name, ikraft: a.from, link: a.url, wording: a.wording || '' }, paragraph: section, section, quote, written: '2026-12-23' }, rest);
    };
    const window = (/** @type {number} */ width, /** @type {number} */ height) => ({ min: width, judge: width + FRAME, also: [{ value: 'height', min: height, judge: height + FRAME, soft: true }, { value: 'sum', min: 1.5, judge: 1.5 + 2 * FRAME, soft: true, quiet: true }], cond: 'exit', soft: true });
    /** The rules of P-1766 were read on their own day. */
    const later = (/** @type {any} */ rule) => Object.assign(rule, { written: '2026-12-25' });
    const over = (/** @type {number} */ storeys) => ({ when: { field: 'storeys', over: storeys } });

    const no = of('NO', { access: 'FOR-2017-06-19-840', safety: 'FOR-2017-06-19-840', fire: 'NO-VTEK17' });
    const NO = () => [
      no('access', 'ramp-slope', '§ 12-16', { max: 1 / 12, judge: 1 / 15, cond: 'ramp15' }, 'stigning maksimum 1:15. For strekninger under 3,0 m kan stigningen være maksimum 1:12'),
      no('access', 'door-width', '§ 12-13', Object.assign({ min: 0.76, judge: 0.86 + FRAME, cond: 'no.door' }, SOFT), 'Dører internt i boenheter skal ha fri bredde på minimum 0,76 m'),
      no('access', 'lifts', '§ 12-3', Object.assign({ min: 1, cond: 'no.lift' }, over(2), SOFT), 'Det er krav om heis i bygninger med tre etasjer eller flere som har boenhet'),
      no('access', 'lift-size', '§ 12-3', Object.assign({ min: 1.1, also: [{ value: 'long_side', min: 1.6, judge: 2.1, soft: true }], cond: 'no.car' }, SOFT), 'innvendig størrelse på minimum 1,1 m x 2,1 m'),
      no('access', 'walk-slope', '§ 8-6', Object.assign({ max: 1 / 12, judge: 1 / 15, cond: 'no.walk' }, SOFT), 'stigning som ikke er brattere enn 1:15, unntatt for strekninger inntil 5,0 m'),
      no('access', 'walk-width', '§ 8-6', Object.assign({ min: 1.4, judge: 1.8, cond: 'no.walk.width' }, SOFT), 'fri bredde minimum 1,8 m, unntatt for strekninger inntil 5,0 m som kan ha fri bredde minimum 1,4 m'),
      later(no('access', 'room-height', '§ 12-7', Object.assign({ min: 2.2, judge: 2.4, cond: 'no.room' }, SOFT), 'Rom for varig opphold skal ha høyde minimum 2,4 m')),
      later(no('access', 'passage-height', '§ 12-7', Object.assign({ min: 2.2, cond: 'no.homes' }, SOFT), 'Rom som ikke er for varig opphold skal ha høyde minimum 2,2 m')),
      later(no('access', 'home-store', '§ 12-10', Object.assign({ min: 2.5, cond: 'no.store' }, SOFT), 'skal arealet være minimum 2,5 m')),
      later(no('access', 'home-store', '§ 12-10', Object.assign({ min: 5, when: { field: 'area', over: 50 }, cond: 'no.store.large' }, SOFT), 'Boenheten skal ha oppbevaringsplass eller bod på minimum 5,0 m', 'home-store-50')),
      later(no('access', 'view-sill', '§ 13-8', Object.assign({ max: 1, when: { field: 'living', over: 0 }, cond: 'no.view', act: 'NO-VTEK17-13-8' }, REFER), '')),
      no('safety', 'door-height', '§ 12-13', { min: 2, judge: 2 + FRAME, cond: 'frame' }, 'Dører skal ha fri høyde på minimum 2,0 m'),
      no('safety', 'stair-headroom', '§ 12-14', { min: 2, judge: 2.1, cond: 'no.stair' }, 'internt i en boenhet skal ha bredde på trappeløpet på minimum 0,80 m og fri høyde på minimum 2,0 m'),
      no('safety', 'stair-clear', '§ 12-14', Object.assign({ min: 2, judge: 2.1, cond: 'no.stair' }, SOFT), 'fri høyde på minimum 2,0 m'),
      no('safety', 'stair-handrails', '§ 12-14', Object.assign({ min: 2, cond: 'handrail' }, SOFT), 'Trappen skal ha sikker avgrensing og håndløper på begge sider'),
      no('safety', 'ramp-handrails', '§ 12-16', Object.assign({ min: 2, cond: 'handrail' }, SOFT), 'Ramper skal ha håndløper på begge sider'),
      no('safety', 'floor-edge', '§ 12-11', Object.assign({ max: 0 }, SOFT), 'Nivåforskjeller på mer enn 0,5 m skal sikres med rekkverk'),
      no('safety', 'guard-height', '§ 12-15', Object.assign({ min: 0.9, judge: 1, cond: 'no.guard' }, SOFT), 'Rekkverk i trapper og ramper skal ha høyde minimum 0,9 m'),
      no('safety', 'guard-height', '§ 12-15', Object.assign({ min: 1.2, when: { field: 'fall', over: 10 }, cond: 'no.guard.high' }, SOFT), 'minimum 1,2 m der nivåforskjellen er mer enn 10,0 m', 'guard-height-10'),
      no('safety', 'guard-openings', '§ 12-15', Object.assign({ max: 0.1, cond: 'no.guard.open' }, SOFT), 'Åpninger i rekkverket skal være maksimum 0,10 m opp til en høyde på minimum 0,75 m'),
      no('safety', 'glass-sill', '§ 12-17', Object.assign({ min: 0.8, unless: 'safe', cond: 'no.glass' }, SOFT), 'skal sikres mot sammenstøt og fall opp til høyde minimum 0,8 m over gulv'),
      no('safety', 'door-stair', '§ 12-14', Object.assign({ min: 0.3, judge: 0.5, cond: 'no.landing', act: 'NO-VTEK17-12-14' }, REFER), ''),
      no('fire', 'escape-window', '§ 11-13', Object.assign(window(0.5, 0.6), REFER), ''),
      no('fire', 'escape-sill', '§ 11-13', Object.assign({ max: 1, cond: 'exit' }, REFER), ''),
      later(no('fire', 'escape-rise', '§ 11-13', Object.assign({ max: 7.5, judge: 5, cond: 'no.rise' }, REFER), '')),
      later(no('fire', 'building-gap', '§ 11-6', Object.assign({ min: 8, cond: 'no.gap', act: 'FOR-2017-06-19-840' }, SOFT), 'Mellom lave byggverk skal det være minimum 8,0 m innbyrdes avstand')),
    ];

    const dk = of('DK', { access: 'BEK2019-1399', safety: 'BEK2019-1399', fire: 'DK-BR18-5-VEJL' });
    const DK = () => [
      dk('access', 'ramp-slope', '§ 56', Object.assign({ max: 0.05, cond: 'dk.common' }, SOFT), 'Ramper må ikke udføres med en større hældning end 1:20'),
      dk('access', 'door-width', '§ 208', Object.assign({ min: 0.77, judge: 0.77 + FRAME, cond: 'dk.door' }, SOFT), 'skal have en fri passagebredde på mindst 0,77 m'),
      dk('access', 'lifts', '§ 244', Object.assign({ min: 1, cond: 'dk.lift' }, over(2), SOFT), 'I bygninger med 3 etager og derover skal der installeres mindst én elevator'),
      dk('safety', 'stair-headroom', '§ 57', Object.assign({ min: 2.1, cond: 'dk.common' }, GUIDE), 'den fri højde målt lodret over hvert trins forkant og i trappens ganglinje er mindst 2,10 m'),
      dk('safety', 'stair-clear', '§ 57', Object.assign({ min: 2.1, cond: 'dk.common' }, GUIDE), 'i trappens ganglinje er mindst 2,10 m'),
      dk('safety', 'stair-riser', '§ 57', Object.assign({ max: 0.18, cond: 'dk.common' }, GUIDE), 'Trappens stigning (lodrette højde på trinnet) må ikke være større end 0,18 m'),
      dk('safety', 'stair-handrails', '§ 61', Object.assign({ min: 2, cond: 'dk.handrail' }, SOFT), 'skal forsynes med håndlister i begge sider'),
      dk('safety', 'ramp-handrails', '§ 56', Object.assign({ min: 2, cond: 'dk.ramp' }, SOFT), 'Ramper skal forsynes med håndlister i begge sider'),
      dk('safety', 'floor-edge', '§ 58', Object.assign({ max: 0, cond: 'fall05' }, SOFT), 'skal under hensyn til bygningens anvendelse sikres med værn'),
      dk('safety', 'guard-height', '§ 58', Object.assign({ min: 0.8, judge: 1.2, cond: 'dk.guard' }, GUIDE), 'Højden på værn eller rækværker er mindst 1,0 m'),
      dk('fire', 'escape-window', '2.4.2', Object.assign(window(0.5, 0.6), REFER), ''),
      dk('fire', 'escape-sill', '2.4.2', Object.assign({ max: 1.2, cond: 'exit' }, REFER), ''),
      later(dk('fire', 'escape-rise', '5.2.3', Object.assign({ max: 23.2, judge: 10.8, cond: 'dk.rise', act: 'DK-BR18-5-5-VEJL' }, REFER), '')),
      later(dk('fire', 'building-gap', '4.4.14', Object.assign({ min: 5, judge: 10, cond: 'dk.gap', act: 'DK-BR18-5-4-VEJL' }, REFER), '')),
      later(dk('fire', 'rescue-distance', '5.2.1', Object.assign({ max: 80, judge: 80 / Math.SQRT2, cond: 'dk.hose', act: 'DK-BR18-5-5-VEJL' }, REFER), '')),
      later(dk('fire', 'road-width', '5.2.2', Object.assign({ min: 3, cond: 'dk.road', act: 'DK-BR18-5-5-VEJL' }, REFER), '')),
      later(dk('fire', 'road-slope', '5.2.2', Object.assign({ max: 0.1, act: 'DK-BR18-5-5-VEJL' }, REFER), '')),
      later(dk('fire', 'ladder-area', '5.2.3', Object.assign({ min: 5.5, also: [{ value: 'long', min: 12, soft: true }], cond: 'dk.ladder', act: 'DK-BR18-5-5-VEJL' }, REFER), '')),
      later(dk('fire', 'ladder-slope', '5.2.3', Object.assign({ max: 0.05, cond: 'dk.ladder', act: 'DK-BR18-5-5-VEJL' }, REFER), '')),
    ];

    const fi = of('FI', { access: 'FI2017-241', safety: 'FI2017-1007', fire: 'FI2017-1007' });
    const FI = () => [
      fi('access', 'ramp-slope', '2 §', { max: 0.08, judge: 0.05, cond: 'fi.ramp' }, 'Luiskan kaltevuus saa olla enintään viisi prosenttia. Jos korkeusero on enintään 1 000 millimetriä, luiskan kaltevuus saa kuitenkin olla enintään kahdeksan prosenttia'),
      fi('access', 'door-width', '4 §', Object.assign({ min: 0.8, judge: 0.85 + FRAME, cond: 'fi.door' }, SOFT), 'vapaan leveyden on oltava vähintään 800 millimetriä'),
      fi('access', 'lifts', '7 §', Object.assign({ min: 1, cond: 'fi.lift' }, over(2), SOFT), 'Asuinrakennuksessa on oltava portaiden lisäksi hissi'),
      fi('access', 'lift-size', '7 §', Object.assign({ min: 1.1, also: [{ value: 'long_side', min: 1.4, soft: true }] }, SOFT), 'korin on oltava vähintään 1 100 millimetriä leveä ovisivultaan ja vähintään 1 400 millimetriä syvä'),
      fi('access', 'walk-slope', '2 §', Object.assign({ max: 0.05, cond: 'fi.walk' }, SOFT), 'Ulkotilassa sijaitsevan kulkuväylän kaltevuus saa olla enintään viisi prosenttia'),
      fi('access', 'walk-width', '2 §', Object.assign({ min: 1.2, cond: 'fi.walk' }, SOFT), 'Rakennukseen on oltava vähintään 1 200 millimetriä leveä'),
      later(fi('access', 'room-height', '4 §', Object.assign({ min: 2.2, judge: 2.5, cond: 'fi.room', act: 'FI2024-631' }, SOFT), 'Rumshöjden i bostadsrum, inkvarteringsrum och arbetsutrymmen ska vara minst 2,5 meter')),
      later(fi('access', 'room-area', '4 §', Object.assign({ min: 7, cond: 'fi.room.area', act: 'FI2024-631' }, SOFT), 'ska dock alltid vara minst 7 kvadratmeter')),
      later(fi('access', 'window-free', '5 §', Object.assign({ min: 8, cond: 'fi.free', act: 'FI2024-631' }, SOFT), 'Framför huvudfönstret ska det dock finnas minst 8 meter obebyggt område')),
      later(fi('access', 'home-area', '7 §', Object.assign({ min: 16, judge: 20, cond: 'fi.home', act: 'FI2024-631' }, SOFT), 'En bostadslägenhets bostadsyta ska vara minst 20 kvadratmeter')),
      later(fi('access', 'storey-height', '10 §', Object.assign({ min: 3, cond: 'fi.storey', act: 'FI2024-631' }, SOFT), 'Våningshöjden i flervåningshus ska vara minst tre meter')),
      fi('safety', 'stair-headroom', '14 §', { min: 1.95, judge: 2.1, cond: 'fi.stair' }, 'Den fria höjden i en trappa får vara 1 950 millimeter'),
      fi('safety', 'stair-clear', '14 §', Object.assign({ min: 1.95, judge: 2.1, cond: 'fi.stair' }, SOFT), 'i en trappa får vara 1 950 millimeter'),
      fi('safety', 'passage-height', '14 §', { min: 2.1 }, 'Rumshöjden i en förbindelseled ska vara minst 2 100 millimeter'),
      fi('safety', 'stair-riser', '4 §', { max: 0.22, judge: 0.16, cond: 'fi.riser' }, 'ska ha en steghöjd på högst 220 millimeter'),
      fi('safety', 'stair-riser', '8 §', Object.assign({ max: 0.1, as: 'stair-openings', cond: 'risers' }, SOFT), 'Mellan trappsteg får det rymmas en kub med en kantlängd på högst 100 millimeter', 'stair-openings'),
      fi('safety', 'stair-handrails', '9 §', Object.assign({ min: 2, cond: 'handrail' }, SOFT), 'ska ha ledstänger hela vägen och på båda sidorna om trappan eller rampen'),
      fi('safety', 'ramp-handrails', '9 §', Object.assign({ min: 2, cond: 'handrail' }, SOFT), 'på båda sidorna om trappan eller rampen'),
      fi('safety', 'door-stair', '6 §', Object.assign({ min: 0.4, judge: 1.5, cond: 'fi.landing' }, SOFT), 'vid rampens eller trapploppets sidovägg vara minst 400 millimeter och vid den bakre väggen minst 1 500 millimeter'),
      fi('safety', 'floor-edge', '7 §', Object.assign({ max: 0 }, SOFT), 'räcke på de platser där fallhöjden överstiger en halv meter'),
      fi('safety', 'guard-height', '7 §', Object.assign({ min: 0.9, judge: 1, cond: 'fi.guard' }, SOFT), 'Räckets totala höjd ska vara en meter, om fallhöjden är högst sex meter'),
      fi('safety', 'guard-height', '7 §', Object.assign({ min: 1.2, when: { field: 'fall', over: 6 }, cond: 'fi.guard.high' }, SOFT), 'Om fallhöjden är högre, ska räckets totala höjd vara 1,2 meter', 'guard-height-6'),
      fi('safety', 'guard-openings', '8 §', Object.assign({ max: 0.1, cond: 'fi.open' }, SOFT), 'rymmas en kub med en kantlängd på högst 100 millimeter. Genom öppningar i skyddande delar av annat slag'),
      fi('safety', 'guard-gap', '8 §', Object.assign({ max: 0.05 }, SOFT), 'avsatsens eller stegets övre yta eller kant får det rymmas en kub med en kantlängd på högst 50 millimeter'),
      fi('fire', 'escape-window', '15 §', window(0.5, 0.6), 'ska vara minst 600 millimeter hög och 500 millimeter bred, dock så att summan av höjden och bredden är minst 1 500 millimeter'),
      later(fi('fire', 'building-gap', '29 §', Object.assign({ min: 8, cond: 'fi.gap', act: 'FI2017-848' }, SOFT), 'Om avståndet mellan grannbyggnader är mindre än 8 meter')),
    ];

    const is = of('IS', { access: 'IS2012-112', safety: 'IS2012-112', fire: 'IS2012-112' });
    const IS = () => [
      is('access', 'ramp-slope', 'gr. 6.4.11', Object.assign({ max: 1 / 12, judge: 0.05, cond: 'is.ramp' }, GUIDE), 'Skábrautir skulu að jafnaði ekki vera brattari en 1:20'),
      is('access', 'door-width', 'gr. 6.4.3', Object.assign({ min: 0.7, judge: 0.83 + FRAME, cond: 'is.door' }, SOFT), 'umferðarbreidd dyra innanhúss vera að lágmarki 0,70 m'),
      is('access', 'lifts', 'gr. 6.4.12', Object.assign({ min: 1, cond: 'is.lift' }, over(2), SOFT), 'Í öllum byggingum sem eru þrjár hæðir eða hærri skal minnst vera ein lyfta'),
      is('access', 'lifts', 'gr. 6.4.12', Object.assign({ min: 2, cond: 'is.lift.tall' }, over(7), SOFT), 'Í byggingum sem eru átta hæðir eða hærri skulu minnst vera tvær lyftur', 'lifts-tall'),
      is('access', 'lift-size', 'gr. 6.4.12', Object.assign({ min: 1.1, also: [{ value: 'long_side', min: 2.1, soft: true }], cond: 'is.car' }, SOFT), 'skulu vera með innanmál minnst 1,10 m x 2,10 m'),
      is('safety', 'door-height', 'gr. 6.4.3', Object.assign({ min: 2, judge: 2.07 + FRAME, cond: 'is.door.height' }, SOFT), 'samsvarandi hæð minnst 2,00 m'),
      is('safety', 'stair-headroom', 'gr. 6.4.8', { min: 2.1 }, 'Hindrunarlaus ganghæð í stigum bygginga skal vera minnst 2,10m'),
      is('safety', 'stair-clear', 'gr. 6.4.8', Object.assign({ min: 2.1 }, SOFT), 'ganghæð í stigum bygginga skal vera minnst 2,10m'),
      is('safety', 'stair-riser', 'gr. 6.4.9', Object.assign({ max: 0.18, cond: 'is.riser' }, SOFT), 'Uppstig þrepa skal vera á bilinu 120 - 180 mm'),
      is('safety', 'stair-riser', 'gr. 6.4.6', Object.assign({ max: 0.089, as: 'stair-openings', cond: 'risers' }, SOFT), 'Bil milli þrepa í opnum stigum bygginga má ekki vera meira en 89 mm', 'stair-openings'),
      is('safety', 'stair-handrails', 'gr. 6.5.1', Object.assign({ min: 2, cond: 'is.handrail' }, SOFT), 'Handrið/handlistar skulu vera báðum megin á öllum stigum/tröppum og skábrautum'),
      is('safety', 'ramp-handrails', 'gr. 6.5.1', Object.assign({ min: 2, cond: 'handrail' }, SOFT), 'báðum megin á öllum stigum/tröppum og skábrautum'),
      is('safety', 'floor-edge', 'gr. 6.5.1', Object.assign({ max: 0, cond: 'fall05' }, SOFT), 'annars staðar þar sem hætta er á falli'),
      is('safety', 'guard-height', 'gr. 6.5.4', Object.assign({ min: 0.9, judge: 1.2, cond: 'is.guard' }, SOFT), 'skulu aldrei vera lægri en 0,90 m'),
      is('safety', 'guard-openings', 'gr. 6.5.3', Object.assign({ max: 0.089, cond: 'is.open' }, SOFT), 'Op í handriði mega ekki vera meira en 89 mm að breidd upp að 0,80 m hæð'),
      is('safety', 'guard-gap', 'gr. 6.5.3', Object.assign({ max: 0.089 }, SOFT), 'bil milli handriðs og þreps sé hvergi meira en 89 mm'),
      is('fire', 'escape-window', 'gr. 9.5.5', Object.assign(window(0.6, 0.6), GUIDE), 'Breidd björgunarops skal vera minnst 0,60 m og hæð minnst 0,60 m'),
      is('fire', 'escape-sill', 'gr. 9.5.5', Object.assign({ max: 1.2, cond: 'exit' }, GUIDE), 'Hæð frá gólfi að björgunaropi má ekki vera meiri en 1,20 m'),
    ];

    const ax = of('AX', { access: 'AX2015-5', safety: 'AX2015-5', fire: 'AX2015-5' });
    const AX = () => [
      ax('access', 'ramp-slope', '3:1422', { max: 1 / 12 }, 'Ramper ska luta högst 1:12'),
      ax('access', 'lifts', '3:143a', Object.assign({ min: 1, cond: 'ax.lift' }, over(2), SOFT), 'ska byggnad med fler än en våning vara försedd med en eller flera hissar eller andra lyftanordningar'),
      ax('access', 'lifts', '3:144', Object.assign({ min: 2, cond: 'storeys10' }, over(10)), 'Ytterligare en personhiss ska finnas i byggnader som har fler än tio plan', 'lifts-tall'),
      ax('access', 'walk-slope', '3:1222', Object.assign({ max: 1 / 12 }, SOFT), 'De ska luta högst 1:12'),
      ax('access', 'setdown-distance', '3:122', Object.assign({ max: 25, judge: 25 / Math.SQRT2, cond: 'straight' }, SOFT), 'inom 25 meters gångavstånd från en tillgänglig och användbar entré'),
      ax('safety', 'door-height', '8:34', { min: 2, judge: 2 + FRAME, cond: 'frame' }, 'Den fria höjden i utrymningsvägar, trappor, dörrar'),
      ax('safety', 'stair-headroom', '8:34', { min: 2 }, 'trappor, dörrar och andra kommunikationsutrymmen ska vara minst 2,00 meter'),
      ax('safety', 'stair-clear', '8:34', { min: 2 }, 'ska vara minst 2,00 meter'),
      ax('safety', 'passage-height', '8:34', { min: 2 }, 'andra kommunikationsutrymmen ska vara minst 2,00 meter'),
      ax('safety', 'window-sill', '8:231', Object.assign({ min: 1.8, when: { field: 'fall', over: 1.995 }, cond: 'child' }, SOFT), 'karmunderkant sitter lägre än 1,8 meter över golvet'),
      ax('safety', 'floor-edge', '8:2321', Object.assign({ max: 0 }, SOFT), 'ska räcken byggas när fallhöjden överstiger 0,5 meter'),
      ax('safety', 'stair-handrails', '8:2322', Object.assign({ min: 1, cond: 'ax.handrail' }, SOFT), 'Ramper och trappor ska ha balansstöd i form av ledstänger'),
      ax('safety', 'ramp-handrails', '8:2322', Object.assign({ min: 1, cond: 'ax.handrail' }, SOFT), 'ska ha balansstöd i form av ledstänger'),
      ax('fire', 'escape-window', '5:226', window(0.5, 0.6), 'ha en fri öppning med minst 0,50 meter bredd'),
      ax('fire', 'escape-sill', '5:226', Object.assign({ max: 1.2, cond: 'exit' }, SOFT), 'ha ett avstånd från underkant till golv, plattform eller liknande på högst 1,20 meter'),
    ];

    // The order prints its rules and its guidance in two columns; what is guidance is a way to meet the rule.
    const fo = of('FO', { access: 'FO2016-72', safety: 'FO2016-72' });
    const FO = () => [
      fo('access', 'ramp-slope', 'kap. 3.2.2 stk. 3', Object.assign({ max: 0.05, cond: 'dk.common' }, SOFT), 'Rampur skulu vera við halli á í mesta lagi 1:20'),
      fo('access', 'door-width', 'kap. 3.3.3 stk. 1', Object.assign({ min: 0.77, judge: 0.77 + FRAME, cond: 'fo.door' }, SOFT), 'skulu hava eitt frítt op á í minsta lagi 0,77 m'),
      fo('access', 'lifts', 'kap. 3.2.2 stk. 6', Object.assign({ min: 1, cond: 'fo.lift' }, over(2), SOFT), 'Í bygningum við 3 hæddum ella meira skal í minsta lagi ein sjálvvirkandi lyfta'),
      fo('access', 'walk-width', 'kap. 2.4.3 stk. 2', Object.assign({ min: 1.3, cond: 'fo.walk' }, SOFT), 'skulu vera í minsta lagi 1,3 m breið og við javnari og fastari álegging'),
      fo('safety', 'stair-headroom', 'kap. 3.2.2 stk. 4', Object.assign({ min: 2.1, cond: 'dk.common' }, GUIDE), 'og fría loftshæddin er í minsta lagi 2,1 m'),
      fo('safety', 'stair-clear', 'kap. 3.2.2 stk. 4', Object.assign({ min: 2.1, cond: 'dk.common' }, GUIDE), 'fría loftshæddin er í minsta lagi 2,1 m'),
      fo('safety', 'stair-riser', 'kap. 3.2.2 stk. 5', Object.assign({ max: 0.18, cond: 'dk.common' }, SOFT), 'Uppstig á trappum má í mesta lagi vera 180 mm'),
      fo('safety', 'stair-handrails', 'kap. 3.2.3 stk. 1', Object.assign({ min: 2, cond: 'fo.handrail' }, GUIDE), 'Kravið kann lúkast við at seta upp handlistar báðumegin trappurnar'),
      fo('safety', 'ramp-handrails', 'kap. 3.2.2 stk. 3', Object.assign({ min: 1, cond: 'fo.ramp' }, SOFT), 'Rampur skulu hava handlista ella gelendara'),
      fo('safety', 'floor-edge', 'kap. 3.2.3 stk. 1', Object.assign({ max: 0, cond: 'fall05' }, SOFT), 'har hæddarmunur er, eru somuleiðis fevnd av ásetingini'),
      fo('safety', 'guard-height', 'kap. 3.2.3 stk. 1', Object.assign({ min: 0.8, judge: 1.2, cond: 'fo.guard' }, GUIDE), 'Hæddin á verju ella rekkverki eigur at vera minst 1,0 m'),
    ];

    // BR06 prints its rules to the left and its guidance to the right; these are rules (P-1686).
    const gl = of('GL', { access: 'GL2006-13', safety: 'GL2006-13', fire: 'GL2006-13' });
    const GL = () => [
      gl('access', 'ramp-slope', 'kap. 4.2.2 stk. 4', Object.assign({ max: 0.05, cond: 'dk.common' }, SOFT), 'Ramper må ikke udføres med større hældning end 1:20'),
      gl('access', 'door-width', 'kap. 4.2.1 stk. 8', Object.assign({ min: 0.77, judge: 0.77 + FRAME, cond: 'gl.door' }, SOFT), 'Døre i fælles adgangsveje skal have en bredde på mindst 77 cm'),
      gl('access', 'lifts', 'kap. 4.2.1 stk. 4', Object.assign({ min: 1, cond: 'gl.lift' }, over(2), SOFT), 'med offentlig adgang skal installeres mindst en elevator, der kan betjene hver etage'),
      gl('access', 'walk-width', 'kap. 2.6.3 stk. 2', Object.assign({ min: 1.3, cond: 'fo.walk' }, SOFT), 'til indgange i bygninger skal være mindst 1,3 m bredt'),
      gl('safety', 'stair-headroom', 'kap. 4.2.3 stk. 3', Object.assign({ min: 2, cond: 'dk.common' }, SOFT), 'Den fri højde over trapper skal være mindst 2,0 m'),
      gl('safety', 'stair-clear', 'kap. 4.2.3 stk. 3', Object.assign({ min: 2, cond: 'dk.common' }, SOFT), 'fri højde over trapper skal være mindst 2,0 m'),
      gl('safety', 'stair-riser', 'kap. 4.2.3 stk. 3', Object.assign({ max: 0.18, cond: 'dk.common' }, SOFT), 'Stigningen må ikke være større end 180 mm'),
      gl('safety', 'stair-handrails', 'kap. 4.2.4 stk. 3', Object.assign({ min: 1, judge: 2, cond: 'gl.handrail' }, SOFT), 'I beboelsesbygninger kan trapper forsynes med håndliste i kun en side'),
      gl('safety', 'ramp-handrails', 'kap. 4.2.4 stk. 3', Object.assign({ min: 2, cond: 'dk.ramp' }, SOFT), 'Ramper med en hældning på mere end 1:25 skal forsynes med håndlister i begge sider'),
      gl('safety', 'floor-edge', 'kap. 4.3.6 stk. 1', Object.assign({ max: 0, cond: 'fall05' }, SOFT), 'Altaner skal sikres med værn eller rækværk'),
      gl('safety', 'guard-height', 'kap. 4.2.4 stk. 1', Object.assign({ min: 0.8, judge: 1.2, cond: 'gl.guard' }, SOFT), 'Højden på værn eller rækværk skal være mindst 1,0 m'),
      gl('fire', 'escape-window', 'kap. 6.6.1 stk. 2', { min: 0.5, judge: 0.5 + FRAME, also: [{ value: 'height', min: 0.5, judge: 0.6 + FRAME, soft: true }, { value: 'sum', min: 1.5, judge: 1.5 + 2 * FRAME, soft: true, quiet: true }], cond: 'gl.window', soft: true }, 'Højden skal være mindst 0,6 m og bredden mindst 0,5 m'),
      gl('fire', 'escape-sill', 'kap. 6.6.1 stk. 4', Object.assign({ max: 1.2, cond: 'exit' }, SOFT), 'Fra gulv til underkant af redningsåbninger må der højst være 1,2 m'),
    ];
    // Hesse, HBO. What rests on DIN 18065 and DIN 18040 is not tried; the set names them.
    const he = of('DE', { access: 'DE-HE-HBO2018', safety: 'DE-HE-HBO2018', fire: 'DE-HE-HBO2018' }, 'HE');
    const DE = () => [
      he('access', 'room-height', '§ 50 Abs. 1', Object.assign({ min: 2.1, judge: 2.4, cond: 'de.room' }, SOFT), 'Aufenthaltsräume müssen eine lichte Raumhöhe von mindestens 2,40 m, in Keller- und Dachgeschossen von mindestens 2,20 m haben'),
      he('access', 'door-width', '§ 40 Abs. 3', Object.assign({ min: 0.9, judge: 0.9 + FRAME, cond: 'de.door' }, SOFT), 'Eingangstüren von Wohnungen, die über Aufzüge erreichbar sein müssen, müssen eine lichte Durchgangsbreite von mindestens 0,90 m haben'),
      he('access', 'lifts', '§ 42 Abs. 5', Object.assign({ min: 1, when: { field: 'rise', over: 13 }, cond: 'de.lift' }, SOFT), 'von mehr als 13 m müssen Aufzüge in ausreichender Zahl haben'),
      he('access', 'lift-size', '§ 42 Abs. 6', Object.assign({ min: 1.1, also: [{ value: 'long_side', min: 2.1, soft: true }], cond: 'de.car' }, SOFT), 'müssen eine nutzbare Grundfläche von mindestens 1,10 m x 2,10 m haben'),
      he('access', 'lift-door', '§ 42 Abs. 6', Object.assign({ min: 0.9, judge: 0.9 + FRAME, cond: 'de.liftdoor' }, SOFT), 'Türen müssen eine lichte Durchgangsbreite von mindestens 0,90 m haben'),
      he('access', 'home-reach', '§ 54 Abs. 1', Object.assign({ max: 0, cond: 'de.homes' }, SOFT), 'müssen mindestens 20 Prozent der Wohnungen barrierefrei erreichbar und zugänglich sein, höchstens jedoch 20 Wohnungen'),
      he('safety', 'stair-handrails', '§ 37 Abs. 6', Object.assign({ min: 1, cond: 'de.handrail' }, SOFT), 'Treppen müssen einen festen und griffsicheren Handlauf haben'),
      he('safety', 'floor-edge', '§ 41 Abs. 1', Object.assign({ max: 0, when: { field: 'fall', over: 1 }, cond: 'de.edge' }, SOFT), 'unmittelbar an mehr als 1 m tiefer liegende Flächen angrenzen'),
      he('safety', 'window-sill', '§ 41 Abs. 3', Object.assign({ min: 0.8, when: { field: 'fall', over: 1 }, cond: 'de.sill' }, SOFT), 'Außer im Erdgeschoss müssen Fensterbrüstungen mindestens 0,80 m, bei einer Absturzhöhe über 12 m mindestens 0,90 m hoch sein'),
      he('safety', 'window-sill', '§ 41 Abs. 3', Object.assign({ min: 0.9, when: { field: 'fall', over: 12 }, cond: 'de.sill.high' }, SOFT), 'bei einer Absturzhöhe über 12 m mindestens 0,90 m hoch sein', 'window-sill-12'),
      he('safety', 'guard-height', '§ 41 Abs. 4', Object.assign({ min: 0.9, judge: 1, cond: 'de.guard' }, SOFT), 'Andere notwendige Umwehrungen müssen folgende Mindesthöhen haben'),
      he('safety', 'guard-height', '§ 41 Abs. 4', Object.assign({ min: 1.1, when: { field: 'fall', over: 12 }, cond: 'de.guard.high' }, SOFT), 'bei Absturzhöhen von mehr als 12 m: 1,10 m', 'guard-height-12'),
      he('safety', 'guard-openings', '§ 41 Abs. 5', Object.assign({ max: 0.12, cond: 'de.open' }, SOFT), 'mindestens in einer Richtung nicht breiter als 0,12 m sein'),
      he('safety', 'guard-gap', '§ 41 Abs. 5', Object.assign({ max: 0.06, cond: 'children' }, SOFT), 'und der zu sichernden Fläche darf nicht größer als 0,06 m sein'),
      he('fire', 'escape-window', '§ 40 Abs. 5', Object.assign({ min: 0.9, judge: 0.9 + FRAME, also: [{ value: 'height', min: 1.2, judge: 1.2 + FRAME, soft: true }], cond: 'de.window' }, SOFT), 'müssen im Lichten mindestens 0,90 m x 1,20 m groß'),
      he('fire', 'escape-sill', '§ 40 Abs. 5', Object.assign({ max: 1.2, cond: 'exit' }, SOFT), 'nicht höher als 1,20 m über der Fußbodenoberkante angeordnet sein'),
      he('fire', 'escape-rise', '§ 36 Abs. 3', Object.assign({ max: 8, cond: 'de.rise' }, SOFT), 'mehr als 8 m über der Geländeoberfläche liegt, dürfen nur errichtet werden, wenn die Feuerwehr über die erforderlichen Rettungsgeräte'),
    ].concat(WORK()).map(later).concat(STATES().concat(FIVE()).map((/** @type {any} */ r) => Object.assign(r, { written: '2026-12-26' })));
    // North Rhine-Westphalia and Bavaria (P-2768). What rests on DIN 18065 and DIN 18040 is not tried, nor the dwellings that must be reached without barriers (§ 49, Art. 48).
    const nw = of('DE', { access: 'DE-NW-BAUO2018', safety: 'DE-NW-BAUO2018', fire: 'DE-NW-BAUO2018' }, 'NW');
    const by = of('DE', { access: 'DE-BY-BAYBO', safety: 'DE-BY-BAYBO', fire: 'DE-BY-BAYBO' }, 'BY');
    // Baden-Württemberg and Lower Saxony, the latter with its regulation. The wheelchair users' rooms rest on DIN 18040 there too.
    const bw = of('DE', { access: 'DE-BW-LBO', safety: 'DE-BW-LBO', fire: 'DE-BW-LBO' }, 'BW');
    const ni = of('DE', { access: 'DE-NI-NBAUO', safety: 'DE-NI-NBAUO', fire: 'DE-NI-DVONBAUO' }, 'NI');
    const car = (/** @type {string} */ cond) => Object.assign({ min: 1.1, also: [{ value: 'long_side', min: 1.4, judge: 2.1, soft: true }], cond }, SOFT);
    // Saxony, Berlin, Hamburg, Rhineland-Palatinate, Brandenburg, Bremen and Thuringia (P-2923). The acts' own words stand here for all but Bremen and Thuringia: the terms of the sites they were read at do not say that they may be repeated, so those two have the figure and the section alone. A stair's width (LBauO RP § 33 (5)) is not tried, as the app does not measure it.
    const maker = (/** @type {string} */ state, /** @type {string} */ id) => of('DE', { access: id, safety: id, fire: id }, state);
    const sn = maker('SN', 'DE-SN-SAECHSBO'); const be = maker('BE', 'DE-BE-BAUOBLN'); const hh = maker('HH', 'DE-HH-HBAUO'); const rp = maker('RP', 'DE-RP-LBAUO'); const bb = maker('BB', 'DE-BB-BBGBO'); const hb = maker('HB', 'DE-HB-BREMLBO'); const th = maker('TH', 'DE-TH-THUERBO');
    const DOOR = 0.9 + FRAME;
    /** What these four took from the model building act in the same words. @param {any} r the state's maker @param {{door: string, window: string, car: string, m?: string, by?: string, guard?: string}} s the subsections and the words that differ */
    function MODEL(r, s) {
      const m = s.m || ' m'; const by_ = s.by || ' x ';
      return [
        r('access', 'door-width', '§ 37 Abs. ' + s.door, Object.assign({ min: 0.9, judge: DOOR, cond: 'de.door' }, SOFT), `die über Aufzüge erreichbar sein müssen, müssen eine lichte Durchgangsbreite von mindestens 0,90${m} haben`),
        r('access', 'lift-size', '§ 39 Abs. 5', car(s.car), `zur Aufnahme eines Rollstuhls von mindestens 1,10${m}${by_}1,40${m} haben`),
        r('access', 'lift-door', '§ 39 Abs. 5', Object.assign({ min: 0.9, judge: DOOR, cond: 'de.state.liftdoor' }, SOFT), `Türen müssen eine lichte Durchgangsbreite von mindestens 0,90${m} haben`),
        r('safety', 'stair-handrails', '§ 34 Abs. 6', Object.assign({ min: 1, cond: 'de.handrail' }, SOFT), 'Treppen müssen einen festen und griffsicheren Handlauf haben'),
        r('safety', 'floor-edge', '§ 38 Abs. 1', Object.assign({ max: 0, when: { field: 'fall', over: 1 }, cond: 'de.edge' }, SOFT), `unmittelbar an mehr als 1${m} tiefer liegende Flächen angrenzen`),
        r('safety', 'guard-height', '§ 38 Abs. 4', Object.assign({ min: 0.9, when: { field: 'fall', over: 1 }, cond: s.guard || 'de.nw.guard' }, SOFT), 'Andere notwendige Umwehrungen müssen folgende Mindesthöhen haben'),
        r('safety', 'guard-height', '§ 38 Abs. 4', Object.assign({ min: 1.1, when: { field: 'fall', over: 12 }, cond: 'de.guard.high' }, SOFT), `Umwehrungen von Flächen mit mehr als 12${m} Absturzhöhe 1,10${m}`, 'guard-height-12'),
        r('fire', 'escape-window', '§ 37 Abs. ' + s.window, Object.assign({ min: 0.9, judge: DOOR, also: [{ value: 'height', min: 1.2, judge: 1.2 + FRAME, soft: true }], cond: 'de.window' }, SOFT), `müssen im Lichten mindestens 0,90${m}${by_}1,20${m}`),
        r('fire', 'escape-sill', '§ 37 Abs. ' + s.window, Object.assign({ max: 1.2, cond: 'exit' }, SOFT), `nicht höher als 1,20${m} über der Fußbodenoberkante angeordnet sein`),
      ];
    }
    /** The window sills and the greatest height for the fire brigade's ladders, in three of them. @param {any} r @param {string} [m] */
    const SILLS = (r, m = ' m') => [
      r('safety', 'window-sill', '§ 38 Abs. 3', Object.assign({ min: 0.8, when: { field: 'fall', over: 1 }, cond: 'de.state.sill' }, SOFT), `Fensterbrüstungen von Flächen mit einer Absturzhöhe bis zu 12${m} müssen mindestens 0,80${m}`),
      r('safety', 'window-sill', '§ 38 Abs. 3', Object.assign({ min: 0.9, when: { field: 'fall', over: 12 }, cond: 'de.sill.high' }, SOFT), `von Flächen mit mehr als 12${m} Absturzhöhe mindestens 0,90${m} hoch sein`, 'window-sill-12'),
      r('fire', 'escape-rise', '§ 33 Abs. 3', Object.assign({ max: 8, cond: 'de.rise' }, SOFT), 'dürfen nur errichtet werden, wenn die Feuerwehr über die erforderlichen Rettungsgeräte'),
    ];
    const tall = (/** @type {any} */ r, /** @type {string} */ cond, /** @type {string} */ quote) => r('access', 'lifts', '§ 39 Abs. 4', Object.assign({ min: 1, when: { field: 'rise', over: 13 }, cond }, SOFT), quote);
    const homes = (/** @type {any} */ r, /** @type {string} */ cond, /** @type {number} */ n, quote = 'müssen die Wohnungen eines Geschosses barrierefrei', section = '§ 50 Abs. 1') => r('access', 'home-storey', section, Object.assign({ max: 0, when: { field: 'homes', over: n }, cond }, SOFT), quote);
    const FIVE = () => [
      sn('access', 'room-height', '§ 47 Abs. 1', Object.assign({ min: 2.3, judge: 2.4, cond: 'de.sn.room' }, SOFT), 'Aufenthaltsräume müssen eine lichte Raumhöhe von mindestens 2,40 m haben'),
      tall(sn, 'de.state.lift', 'von mehr als 13 m müssen Aufzüge in ausreichender Zahl haben'), homes(sn, 'de.state.homes', 2), ...MODEL(sn, { door: '2', window: '4', car: 'de.by.car', by: ' mal ' }), ...SILLS(sn),
      be('access', 'room-height', '§ 47 Abs. 1', Object.assign({ min: 2.2, judge: 2.4, cond: 'de.by.room' }, SOFT), 'Aufenthaltsräume müssen eine lichte Raumhöhe von mindestens 2,40 m haben'),
      be('access', 'lifts', '§ 39 Abs. 4', Object.assign({ min: 1, cond: 'de.be.lift' }, over(4), SOFT), 'Gebäude mit mehr als vier oberirdischen Geschossen müssen Aufzüge in ausreichender Zahl haben'), homes(be, 'de.be.homes', 2), ...MODEL(be, { door: '3', window: '5', car: 'de.be.car', guard: 'de.ni.guard' }), ...SILLS(be),
      be('safety', 'guard-openings', '§ 38 Abs. 5', Object.assign({ max: 0.12, cond: 'de.be.open' }, SOFT), 'mindestens in einer Richtung nicht breiter als 0,12 m sein'),
      be('safety', 'guard-gap', '§ 38 Abs. 5', Object.assign({ max: 0.04, cond: 'de.be.gap' }, SOFT), 'Ein waagerechter Zwischenraum zwischen Umwehrung und der zu sichernden Fläche darf nicht größer als 0,04 m sein'),
      hh('access', 'room-height', '§ 47 Abs. 1', Object.assign({ min: 2.3, judge: 2.4, cond: 'de.hh.room' }, SOFT), 'Aufenthaltsräume müssen eine lichte Raumhöhe von mindestens 2,40 m haben'),
      tall(hh, 'de.hh.lift', 'von mehr als 13 m müssen Aufzüge in ausreichender Zahl haben'), homes(hh, 'de.hh.homes', 2), ...MODEL(hh, { door: '3', window: '5', car: 'de.by.car' }),
      hh('safety', 'window-sill', '§ 38 Abs. 3', Object.assign({ min: 0.8, when: { field: 'fall', over: 1 }, cond: 'de.hh.sill' }, SOFT), 'Brüstungen mit einer Mindesttiefe von 0,15 m zur Umgrenzung von Flächen mit einer Absturzhöhe bis zu 12 m müssen mindestens 0,80 m'),
      hh('safety', 'window-sill', '§ 38 Abs. 3', Object.assign({ min: 0.9, when: { field: 'fall', over: 12 }, cond: 'de.sill.high' }, SOFT), 'von Flächen mit mehr als 12 m Absturzhöhe mindestens 0,90 m hoch sein', 'window-sill-12'),
      rp('access', 'room-height', '§ 43 Abs. 1', Object.assign({ min: 2.2, judge: 2.4, cond: 'de.rp.room' }, SOFT), 'Aufenthaltsräume müssen eine für ihre Benutzung ausreichende Grundfläche und eine lichte Höhe von 2,40 m haben'),
      rp('access', 'lifts', '§ 36 Abs. 4', Object.assign({ min: 1, cond: 'de.rp.lift' }, over(4), SOFT), 'mit mehr als vier Geschossen über der Geländeoberfläche müssen Aufzüge in ausreichender Zahl eingebaut und betrieben werden'),
      rp('access', 'lift-size', '§ 36 Abs. 4', car('de.be.car'), 'zur Aufnahme eines Rollstuhls von 1,10 m x 1,40 m haben'),
      rp('access', 'lift-door', '§ 36 Abs. 4', Object.assign({ min: 0.9, judge: DOOR, cond: 'de.state.liftdoor' }, SOFT), 'Türen müssen eine lichte Durchgangsbreite von 0,90 m haben'),
      rp('access', 'home-share', '§ 51 Abs. 1', Object.assign({ max: 0, cond: 'de.rp.homes' }, SOFT), 'dass von den ersten drei Wohnungen eine und von jeweils acht weiteren Wohnungen zusätzlich eine Wohnung barrierefrei und uneingeschränkt mit dem Rollstuhl nutzbar ist'),
      rp('safety', 'stair-handrails', '§ 33 Abs. 7', Object.assign({ min: 1, cond: 'de.handrail' }, SOFT), 'Treppen müssen mindestens einen festen und griffsicheren Handlauf haben'),
      rp('safety', 'floor-edge', '§ 38 Abs. 1', Object.assign({ max: 0, when: { field: 'fall', over: 1 }, cond: 'de.edge' }, SOFT), 'bei einer Absturzhöhe von mehr als 1 m; dies gilt nicht, wenn die Umwehrung dem Zweck der Flächen widerspricht'),
      rp('safety', 'window-sill', '§ 38 Abs. 4', Object.assign({ min: 0.8, when: { field: 'fall', over: 1 }, cond: 'de.sill' }, SOFT), 'Fensterbrüstungen müssen bis zu 12 m Absturzhöhe 0,80 m, im Übrigen 0,90 m hoch sein'),
      rp('safety', 'window-sill', '§ 38 Abs. 4', Object.assign({ min: 0.9, when: { field: 'fall', over: 12 }, cond: 'de.sill.high' }, SOFT), 'im Übrigen 0,90 m hoch sein', 'window-sill-12'),
      rp('safety', 'guard-height', '§ 38 Abs. 3', Object.assign({ min: 0.9, when: { field: 'fall', over: 1 }, cond: 'de.nw.guard' }, SOFT), 'sowie von Flächen bis zu 12 m Absturzhöhe müssen 0,90 m, mit mehr als 12 m Absturzhöhe 1,10 m hoch sein'),
      rp('safety', 'guard-height', '§ 38 Abs. 3', Object.assign({ min: 1.1, when: { field: 'fall', over: 12 }, cond: 'de.guard.high' }, SOFT), 'mit mehr als 12 m Absturzhöhe 1,10 m hoch sein', 'guard-height-12'),
      rp('fire', 'escape-window', '§ 37 Abs. 2', Object.assign({ min: 0.9, judge: DOOR, also: [{ value: 'height', min: 1.2, judge: 1.2 + FRAME, soft: true }], cond: 'de.rp.window' }, SOFT), 'die als Rettungswege dienen, müssen im Lichten 0,90 m breit und 1,20 m hoch sein'),
      rp('fire', 'escape-sill', '§ 37 Abs. 2', Object.assign({ max: 1.2, cond: 'exit' }, SOFT), 'ihre Brüstungshöhe darf 1,20 m nicht überschreiten'),
      rp('fire', 'escape-rise', '§ 15 Abs. 4', Object.assign({ max: 8, cond: 'de.rp.rise' }, SOFT), 'diese Stellen dürfen bei Gebäuden der Gebäudeklassen 2 und 3 nicht mehr als 8 m über der Geländeoberfläche liegen'),
      bb('access', 'room-height', '§ 47 Abs. 1', Object.assign({ min: 2.2, judge: 2.3, cond: 'de.bw.room' }, SOFT), 'Aufenthaltsräume müssen eine lichte Raumhöhe von mindestens 2,30 Meter haben'),
      tall(bb, 'de.bb.lift', 'mit einer Höhe von mehr als 13 Meter müssen Aufzüge in ausreichender Zahl haben'), homes(bb, 'de.bb.homes', 4), ...MODEL(bb, { door: '3', window: '5', car: 'de.by.car', m: ' Meter' }), ...SILLS(bb, ' Meter'),
      hb('access', 'room-height', '§ 47 Abs. 1', Object.assign({ min: 2.2, judge: 2.4, cond: 'de.by.room' }, SOFT), ''),
      hb('access', 'lifts', '§ 39 Abs. 4', Object.assign({ min: 1, when: { field: 'rise', over: 10.25 }, cond: 'de.hb.lift' }, SOFT), ''), homes(hb, 'de.hb.homes', 2, ''),
      hb('safety', 'stair-handrails', '§ 34 Abs. 6', Object.assign({ min: 1, judge: 2, cond: 'de.ni.handrail' }, SOFT), ''),
      hb('safety', 'floor-edge', '§ 38 Abs. 1', Object.assign({ max: 0, when: { field: 'fall', over: 1 }, cond: 'de.edge' }, SOFT), ''),
      hb('safety', 'window-sill', '§ 38 Abs. 3', Object.assign({ min: 0.8, when: { field: 'fall', over: 1 }, cond: 'de.state.sill' }, SOFT), ''),
      hb('safety', 'window-sill', '§ 38 Abs. 3', Object.assign({ min: 0.9, when: { field: 'fall', over: 12 }, cond: 'de.sill.high' }, SOFT), '', 'window-sill-12'),
      hb('safety', 'guard-height', '§ 38 Abs. 4', Object.assign({ min: 0.8, judge: 0.9, when: { field: 'fall', over: 1 }, cond: 'de.hb.guard' }, SOFT), ''),
      hb('safety', 'guard-height', '§ 38 Abs. 4', Object.assign({ min: 1.1, when: { field: 'fall', over: 12 }, cond: 'de.guard.high' }, SOFT), '', 'guard-height-12'),
      hb('safety', 'guard-openings', '§ 38 Abs. 5', Object.assign({ max: 0.12, cond: 'de.hb.open' }, SOFT), ''),
      hb('fire', 'escape-window', '§ 37 Abs. 4', Object.assign({ min: 0.9, judge: DOOR, also: [{ value: 'height', min: 1.2, judge: 1.2 + FRAME, soft: true }], cond: 'de.window' }, SOFT), ''),
      hb('fire', 'escape-sill', '§ 37 Abs. 4', Object.assign({ max: 1.2, cond: 'exit' }, SOFT), ''),
      th('access', 'room-height', '§ 50 Abs. 1', Object.assign({ min: 2.2, judge: 2.4, cond: 'de.by.room' }, SOFT), ''),
      th('access', 'door-width', '§ 40 Abs. 3', Object.assign({ min: 0.9, judge: DOOR, cond: 'de.door' }, SOFT), ''),
      th('access', 'lifts', '§ 42 Abs. 4', Object.assign({ min: 1, when: { field: 'rise', over: 13 }, cond: 'de.hh.lift' }, SOFT), ''),
      th('access', 'lift-size', '§ 42 Abs. 5', car('de.by.car'), ''),
      th('access', 'lift-door', '§ 42 Abs. 5', Object.assign({ min: 0.9, judge: DOOR, cond: 'de.state.liftdoor' }, SOFT), ''),
      homes(th, 'de.th.homes', 2, '', '§ 53 Abs. 1'),
      th('safety', 'stair-handrails', '§ 37 Abs. 6', Object.assign({ min: 1, cond: 'de.handrail' }, SOFT), ''),
      th('safety', 'floor-edge', '§ 41 Abs. 1', Object.assign({ max: 0, when: { field: 'fall', over: 1 }, cond: 'de.edge' }, SOFT), ''),
      th('safety', 'window-sill', '§ 41 Abs. 3', Object.assign({ min: 0.8, when: { field: 'fall', over: 1 }, cond: 'de.state.sill' }, SOFT), ''),
      th('safety', 'window-sill', '§ 41 Abs. 3', Object.assign({ min: 0.9, when: { field: 'fall', over: 12 }, cond: 'de.sill.high' }, SOFT), '', 'window-sill-12'),
      th('safety', 'guard-height', '§ 41 Abs. 3', Object.assign({ min: 0.9, when: { field: 'fall', over: 1 }, cond: 'de.nw.guard' }, SOFT), ''),
      th('safety', 'guard-height', '§ 41 Abs. 3', Object.assign({ min: 1.1, when: { field: 'fall', over: 12 }, cond: 'de.guard.high' }, SOFT), '', 'guard-height-12'),
      th('fire', 'escape-window', '§ 40 Abs. 5', Object.assign({ min: 0.9, judge: DOOR, also: [{ value: 'height', min: 1.2, judge: 1.2 + FRAME, soft: true }], cond: 'de.window' }, SOFT), ''),
      th('fire', 'escape-sill', '§ 40 Abs. 5', Object.assign({ max: 1.2, cond: 'exit' }, SOFT), ''),
      th('fire', 'escape-rise', '§ 36 Abs. 3', Object.assign({ max: 8, cond: 'de.rise' }, SOFT), ''),
    ];
    function STATES() {
      const dvo = (/** @type {any} */ limit) => Object.assign({ act: 'DE-NI-DVONBAUO' }, limit, SOFT);
      return [
        nw('access', 'room-height', '§ 46 Abs. 1', Object.assign({ min: 2.2, judge: 2.4, cond: 'de.nw.room' }, SOFT), 'Aufenthaltsräume müssen eine lichte Raumhöhe von mindestens 2,40 m haben'),
        nw('access', 'door-width', '§ 37 Abs. 3', Object.assign({ min: 0.9, judge: 0.9 + FRAME, cond: 'de.nw.door' }, SOFT), 'Eingangstüren von Wohnungen müssen eine lichte Durchgangsbreite von mindestens 0,90 m haben'),
        nw('access', 'lifts', '§ 39 Abs. 4', Object.assign({ min: 1, cond: 'de.nw.lift' }, over(3), SOFT), 'mit mehr als drei oberirdischen Geschossen müssen Aufzüge in ausreichender Zahl haben'),
        nw('access', 'lift-size', '§ 39 Abs. 5', car('de.nw.car'), 'müssen eine nutzbare Grundfläche von mindestens 1,10 m x 2,10 m und zur Aufnahme eines Rollstuhls von mindestens 1,10 m x 1,40 m haben'),
        nw('access', 'lift-door', '§ 39 Abs. 5', Object.assign({ min: 0.9, judge: 0.9 + FRAME, cond: 'de.state.liftdoor' }, SOFT), 'Türen müssen eine lichte Durchgangsbreite von mindestens 0,90 m haben'),
        nw('safety', 'stair-handrails', '§ 34 Abs. 6', Object.assign({ min: 1, cond: 'de.handrail' }, SOFT), 'Treppen müssen einen festen und griffsicheren Handlauf haben'),
        nw('safety', 'floor-edge', '§ 38 Abs. 1', Object.assign({ max: 0, when: { field: 'fall', over: 1 }, cond: 'de.edge' }, SOFT), 'unmittelbar an mehr als 1 m tiefer liegende Flächen angrenzen'),
        nw('safety', 'window-sill', '§ 38 Abs. 3', Object.assign({ min: 0.8, when: { field: 'fall', over: 1 }, cond: 'de.state.sill' }, SOFT), 'Fensterbrüstungen von Flächen mit einer Absturzhöhe bis zu 12 m müssen mindestens 0,80 m'),
        nw('safety', 'window-sill', '§ 38 Abs. 3', Object.assign({ min: 0.9, when: { field: 'fall', over: 12 }, cond: 'de.sill.high' }, SOFT), 'von Flächen mit mehr als 12 m Absturzhöhe mindestens 0,90 m hoch sein', 'window-sill-12'),
        nw('safety', 'guard-height', '§ 38 Abs. 4', Object.assign({ min: 0.9, when: { field: 'fall', over: 1 }, cond: 'de.nw.guard' }, SOFT), 'Umwehrungen von Flächen mit einer Absturzhöhe von 1 m bis zu 12 m 0,90 m'),
        nw('safety', 'guard-height', '§ 38 Abs. 4', Object.assign({ min: 1.1, when: { field: 'fall', over: 12 }, cond: 'de.guard.high' }, SOFT), 'Umwehrungen von Flächen mit mehr als 12 m Absturzhöhe 1,10 m', 'guard-height-12'),
        nw('fire', 'escape-window', '§ 37 Abs. 5', Object.assign({ min: 0.8, judge: 0.9 + FRAME, also: [{ value: 'height', min: 1, judge: 1.2 + FRAME, soft: true }], cond: 'de.nw.window' }, SOFT), 'müssen im Lichten mindestens 0,90 m x 1,20 m groß'),
        nw('fire', 'escape-sill', '§ 37 Abs. 5', Object.assign({ max: 1.2, cond: 'exit' }, SOFT), 'nicht höher als 1,20 m über der Fußbodenoberkante angeordnet sein'),
        nw('fire', 'escape-rise', '§ 33 Abs. 3', Object.assign({ max: 8, cond: 'de.rise' }, SOFT), 'mehr als 8 m über der Geländeoberfläche liegt, dürfen nur errichtet werden, wenn die Feuerwehr über die erforderlichen Rettungsgeräte'),
        bw('access', 'room-height', '§ 34 Abs. 1', Object.assign({ min: 2.2, judge: 2.3, cond: 'de.bw.room' }, SOFT), 'Die lichte Höhe von Aufenthaltsräumen muss mindestens betragen'),
        bw('access', 'lifts', '§ 29 Abs. 2', Object.assign({ min: 1, when: { field: 'rise', over: 13 }, cond: 'de.bw.lift' }, SOFT), 'von mehr als 13 m müssen Aufzüge in ausreichender Zahl haben'),
        bw('access', 'lift-size', '§ 29 Abs. 6', car('de.by.car'), 'müssen eine nutzbare Grundfläche von mindestens 1,1 m Breite und 2,1 m Tiefe, zur Aufnahme eines Rollstuhls von mindestens 1,1 m Breite und 1,4 m Tiefe haben'),
        bw('access', 'lift-door', '§ 29 Abs. 6', Object.assign({ min: 0.9, judge: 0.9 + FRAME, cond: 'de.state.liftdoor' }, SOFT), 'Türen müssen eine lichte Durchgangsbreite von mindestens 0,9 m haben'),
        bw('safety', 'stair-handrails', '§ 28 Abs. 5', Object.assign({ min: 1, cond: 'de.bw.handrail' }, SOFT), 'Treppen müssen mindestens einen festen und griffsicheren Handlauf haben'),
        bw('safety', 'floor-edge', '§ 16 Abs. 4', Object.assign({ max: 0, when: { field: 'fall', over: 1 }, cond: 'de.edge' }, SOFT), 'unmittelbar an mehr als 1 m tiefer liegende Flächen angrenzen'),
        bw('safety', 'window-sill', '§ 16 Abs. 6', Object.assign({ min: 0.8, judge: 0.9, when: { field: 'fall', over: 1 }, cond: 'de.bw.sill' }, SOFT), 'notwendige Umwehrungen und Fensterbrüstungen müssen mindestens 0,9 m hoch sein'),
        bw('safety', 'guard-height', '§ 16 Abs. 6', Object.assign({ min: 0.8, judge: 0.9, when: { field: 'fall', over: 1 }, cond: 'de.bw.guard' }, SOFT), 'Die Höhe darf auf 0,8 m verringert werden, wenn die Tiefe des oberen Abschlusses der Umwehrung mindestens 0,2 m beträgt'),
        bw('safety', 'guard-openings', '§ 16 Abs. 8', Object.assign({ max: 0.12, cond: 'de.bw.open' }, SOFT), 'bei vertikaler Anordnung der Brüstungselemente nicht breiter als 12 cm sein'),
        bw('safety', 'guard-gap', '§ 16 Abs. 7', Object.assign({ max: 0.06, cond: 'de.bw.gap' }, SOFT), 'und den zu sichernden Flächen darf waagerecht gemessen nicht mehr als 6 cm betragen'),
        bw('fire', 'escape-window', '§ 28c Abs. 2', Object.assign({ min: 0.6, judge: 0.9 + FRAME, also: [{ value: 'height', min: 0.9, judge: 1.2 + FRAME, soft: true }], cond: 'de.bw.window' }, SOFT), 'müssen im Lichten mindestens 0,9 m breit und 1,2 m hoch sein'),
        bw('fire', 'escape-sill', '§ 28c Abs. 2', Object.assign({ max: 1.2, cond: 'exit' }, SOFT), 'nicht höher als 1,2 m über der Fußbodenoberkante angeordnet sein'),
        ni('access', 'room-height', '§ 43 Abs. 1', Object.assign({ min: 2.2, judge: 2.4, cond: 'de.ni.room' }, SOFT), 'eine lichte Höhe von mindestens 2,40 m über mindestens zwei Dritteln ihrer Grundfläche haben'),
        ni('access', 'room-area', '§ 28 Abs. 1', dvo({ min: 6, cond: 'de.ni.area' }), 'Aufenthaltsräume, ausgenommen Küchen, müssen eine Grundfläche von mindestens 6 m² haben'),
        ni('access', 'door-width', '§ 20 Abs. 3', dvo({ min: 0.9, judge: 0.9 + FRAME, cond: 'de.door' }), 'müssen eine lichte Durchgangsbreite von mindestens 0,90 m haben'),
        ni('access', 'lifts', '§ 38 Abs. 2', Object.assign({ min: 1, when: { field: 'rise', over: 12.25 }, cond: 'de.ni.lift' }, SOFT), 'deren Fußboden mehr als 12,25 m über der Eingangsebene liegt, müssen Aufzüge in ausreichender Zahl und Anordnung haben'),
        ni('access', 'lift-size', '§ 21 Abs. 4', dvo(car('de.ni.car')), 'muss die Fahrkorbgrundfläche mindestens 1,10 m × 1,40 m betragen, wenn Rollstühle aufzunehmen sind'),
        ni('safety', 'stair-handrails', '§ 34 Abs. 3', Object.assign({ min: 1, judge: 2, cond: 'de.ni.handrail' }, SOFT), 'Notwendige Treppen müssen beiderseits Handläufe haben'),
        ni('safety', 'floor-edge', '§ 4 Abs. 1', dvo({ max: 0, when: { field: 'fall', over: 1 }, cond: 'de.edge' }), 'mehr als 1 m tiefer liegenden Flächen benachbart sind'),
        ni('safety', 'window-sill', '§ 4 Abs. 3', dvo({ min: 0.8, when: { field: 'fall', over: 1 }, cond: 'de.state.sill' }), 'Fensterbrüstungen müssen bei einer Absturzhöhe von 1 m bis 12 m mindestens 0,80 m'),
        ni('safety', 'window-sill', '§ 4 Abs. 3', dvo({ min: 0.9, when: { field: 'fall', over: 12 }, cond: 'de.sill.high' }), 'bei einer Absturzhöhe von mehr als 12 m mindestens 0,90 m hoch sein', 'window-sill-12'),
        ni('safety', 'guard-height', '§ 4 Abs. 2', dvo({ min: 0.9, when: { field: 'fall', over: 1 }, cond: 'de.ni.guard' }), 'müssen bei einer Absturzhöhe bis zu 12 m mindestens 0,90 m'),
        ni('safety', 'guard-height', '§ 4 Abs. 2', dvo({ min: 1.1, when: { field: 'fall', over: 12 }, cond: 'de.guard.high' }), 'im Übrigen mindestens 1,10 m hoch sein', 'guard-height-12'),
        ni('safety', 'guard-openings', '§ 4 Abs. 4', dvo({ max: 0.12, cond: 'de.open' }), 'bei einer Breite von mehr als 12 cm nicht höher als 12 cm'),
        ni('safety', 'guard-gap', '§ 4 Abs. 4', dvo({ max: 0.06, cond: 'children' }), 'und den zu sichernden Flächen darf nicht größer als 6 cm sein'),
        ni('fire', 'escape-window', '§ 20 Abs. 2', Object.assign({ min: 0.9, judge: 0.9 + FRAME, also: [{ value: 'height', min: 1.2, judge: 1.2 + FRAME, soft: true }], cond: 'de.window' }, SOFT), 'müssen im Lichten mindestens 0,90 m × 1,20 m sein'),
        ni('fire', 'escape-sill', '§ 20 Abs. 2', Object.assign({ max: 1.2, cond: 'exit' }, SOFT), 'Die Höhe ihrer Brüstungen darf nicht mehr als 1,20 m betragen'),
        by('access', 'room-height', 'Art. 45 Abs. 1', Object.assign({ min: 2.2, judge: 2.4, cond: 'de.by.room' }, SOFT), 'Aufenthaltsräume müssen eine lichte Raumhöhe von mindestens 2,40 m, im Dachgeschoss über der Hälfte ihrer Nutzfläche 2,20 m haben'),
        by('access', 'door-width', 'Art. 35 Abs. 2', Object.assign({ min: 0.9, judge: 0.9 + FRAME, cond: 'de.door' }, SOFT), 'Eingangstüren von Wohnungen, die über Aufzüge erreichbar sein müssen, müssen eine lichte Durchgangsbreite von mindestens 0,90 m haben'),
        by('access', 'lifts', 'Art. 37 Abs. 4', Object.assign({ min: 1, when: { field: 'rise', over: 13 }, cond: 'de.by.lift' }, SOFT), 'von mehr als 13 m müssen Aufzüge in ausreichender Zahl haben'),
        by('access', 'lift-size', 'Art. 37 Abs. 5', car('de.by.car'), 'müssen eine nutzbare Grundfläche von mindestens 1,10 m x 2,10 m, zur Aufnahme eines Rollstuhls von mindestens 1,10 m x 1,40 m haben'),
        by('access', 'lift-door', 'Art. 37 Abs. 5', Object.assign({ min: 0.9, judge: 0.9 + FRAME, cond: 'de.state.liftdoor' }, SOFT), 'Türen müssen eine lichte Durchgangsbreite von mindestens 0,90 m haben'),
        by('safety', 'stair-handrails', 'Art. 32 Abs. 6', Object.assign({ min: 1, cond: 'de.by.handrail' }, SOFT), 'Treppen müssen einen festen und griffsicheren Handlauf haben'),
        by('safety', 'floor-edge', 'Art. 36 Abs. 1', Object.assign({ max: 0, when: { field: 'fall', over: 0.5 }, cond: 'de.by.edge' }, SOFT), 'unmittelbar an mehr als 0,50 m tiefer liegende Flächen angrenzen'),
        by('fire', 'escape-window', 'Art. 35 Abs. 4', Object.assign({ min: 0.6, judge: 0.6 + FRAME, also: [{ value: 'height', min: 1, judge: 1 + FRAME, soft: true }], cond: 'de.by.window' }, SOFT), 'müssen in der Breite mindestens 0,60 m, in der Höhe mindestens 1 m groß'),
        by('fire', 'escape-sill', 'Art. 35 Abs. 4', Object.assign({ max: 1.2, cond: 'exit' }, SOFT), 'nicht höher als 1,20 m über der Fußbodenoberkante angeordnet sein'),
        by('fire', 'escape-rise', 'Art. 31 Abs. 3', Object.assign({ max: 8, cond: 'de.rise' }, SOFT), 'mehr als 8 m über der Geländeoberfläche liegt, dürfen nur errichtet werden, wenn die Feuerwehr über die erforderlichen Rettungsgeräte'),
      ];
    }
    // The federation's technical rules for workplaces (P-2738), only where the person has chosen them. A larger room asks for more height; the figures hold for the whole model, as it does not say what is a workplace.
    const asr = of('DE', { work: 'DE-ASR-A1.2' });
    function WORK() {
      const a18 = (/** @type {any} */ limit) => Object.assign({ act: 'DE-ASR-A1.8' }, limit, REFER); const over2 = (/** @type {number} */ floor) => ({ when: { field: 'floor', over: floor } });
      return [
        asr('work', 'work-area', '5 Abs. 3', Object.assign({ min: 8, cond: 'de.asr.area' }, REFER), ''),
        asr('work', 'work-height', '6 Abs. 2', Object.assign({ min: 2.5, cond: 'de.asr.height' }, REFER), ''),
        asr('work', 'work-height', '6 Abs. 2', Object.assign({ min: 2.5, judge: 2.75, cond: 'de.asr.lower' }, over2(50), REFER), '', 'work-height-50'),
        asr('work', 'work-height', '6 Abs. 2', Object.assign({ min: 2.75, judge: 3, cond: 'de.asr.lower' }, over2(100), REFER), '', 'work-height-100'),
        asr('work', 'work-height', '6 Abs. 2', Object.assign({ min: 3, judge: 3.25, cond: 'de.asr.lower' }, over2(2000), REFER), '', 'work-height-2000'),
        asr('work', 'passage-height', '4.2 Abs. 7', a18({ min: 2, judge: 2.1 }), '', 'work-passage-height'),
        asr('work', 'door-height', '4.2 Abs. 7', a18({ min: 1.95, judge: 2.1 + FRAME, cond: 'frame' }), '', 'work-door-height'),
        asr('work', 'stair-riser', '4.5 Abs. 4', a18({ max: 0.19, cond: 'de.asr.riser' }), '', 'work-stair-riser'),
        asr('work', 'guard-height', '4.5 Abs. 7', a18({ min: 1, cond: 'de.asr.guard' }), '', 'work-guard-height'),
        asr('work', 'guard-height', '4.5 Abs. 7', a18({ min: 1.1, when: { field: 'fall', over: 12 }, cond: 'de.guard.high' }), '', 'work-guard-height-12'),
        asr('work', 'guard-openings', '4.5 Abs. 9', a18({ max: 0.18, cond: 'de.asr.guard' }), '', 'work-guard-openings'),
        asr('work', 'door-width', '5 Abs. 6', Object.assign({ min: 0.8, judge: 0.9 + FRAME, cond: 'de.asr.door', act: 'DE-ASR-A2.3' }, REFER), '', 'work-door-width'),
      ];
    }
    return { NO, DK, FI, IS, AX, FO, GL, DE };
  });
})();
