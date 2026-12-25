// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's floor area against the building right in Denmark, Finland, Åland, the Faroe Islands and Greenland: the plot ratio (bebyggelsesprocent)
 * by BR18 §§ 170 and 453–455, the floor area (kerrosala, våningsyta) by the Construction Act 751/2023 7–9 §§ and by Åland's PBL 2 § and
 * PBF 20 §, and the ratio (byggistig) of BK17 kap. 2.2.1 and 1A.1.3 with the heights, storeys and distances of 2.2.3 (P-1668). In
 * Greenland BR06 has rules for counting the area (kap. 3.1) but no ratio: a local plan gives one, and 2.4 stk. 5 the height and storeys
 * that cannot be refused (P-1715).
 * The storeys are measured on the rooms' and walls' bodies (analysis/area-measure with `gross`). The laws leave to a person what a
 * model does not say: whether an attic can be used, how much of a basement stands above ground, what a shaft or a garage is. Such
 * parts give two areas, the least and the most that can count, and only an answer that both give is said; between them it is for a
 * person to judge. A wall, a room or a storey the model lacks is not measured.
 *
 * Read in the original 2026-12-23: BEK nr 1399 af 12/12/2019 (BR18) as changed by BEK nr 1673 af 11/12/2023 nos. 49–51 (in force
 * 2024-01-01; BEK nr 1228 af 03/12/2026 does not touch these sections); Rakentamislaki 751/2023 as in force, in Finnish and Swedish;
 * plan- och bygglag (2008:102) and plan- och byggförordning (2008:107) för landskapet Åland; kunngerð nr. 72 frá 27. juni 2016 (BK17);
 * Hjemmestyrets bekendtgørelse nr. 13 af 18. august 2006 (BR06), whose left column is the rule and the right one guidance.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/floor-area-check', ['platform/storage/idb', 'data/rulesets', 'data/norway-check', 'data/plan-check'], (idb, rulesets, norway, planCheck) => {
    const BR18 = 'https://www.retsinformation.dk/eli/lta/2019/1399'; const BR18_2023 = 'https://www.retsinformation.dk/eli/lta/2023/1673';
    const PBL_AX = 'https://www.regeringen.ax/alandsk-lagstiftning/alex/2008102'; const PBF_AX = 'https://www.regeringen.ax/alandsk-lagstiftning/alex/2008107';
    const RL_FI = 'https://www.finlex.fi/fi/lainsaadanto/2023/751'; const RL_SV = 'https://www.finlex.fi/sv/lagstiftning/2023/751';
    /** BR18's figures (data/rulesets): the ratio up to which the municipality cannot refuse by the building's kind, what of garages and
     * sheds is left out, and how far under its ceiling the ground may lie before a basement counts, metres. */
    const { ratios: RATIOS, small: SMALL, smallShare: SMALL_SHARE, basement: BASEMENT } = rulesets.valuesOf('dk-area-br18');
    /** BK17's: the ratios and what is left out by the kind of building, the heights and storeys, and the distance to the boundary. */
    const FO = rulesets.valuesOf('fo-area-bk17'); const BK17 = 'https://logir.fo/kunngerd/72-fra-27-06-2016-um-um-bygningskunngerd-2017';
    /** BR06's: what of garages is left out, the basement, and the height and storeys that cannot be refused. */
    const GL = rulesets.valuesOf('gl-area-br06'); const BR06 = 'https://nalunaarutit.gl/groenlandsk-lovgivning/2006/bkg-13-2006?sc_lang=da';
    /** The packages whose act gives a ratio of the plot. @type {Record<string, {ratios: Record<string, number>, small: Record<string, number|null>}>} */
    const BY_RATIO = { DK: { ratios: RATIOS, small: SMALL }, FO: { ratios: FO.ratios, small: FO.small } };
    /** Åland's: how high the floor above a storey partly over ground lies when it counts, metres, and the plot's building right where a plan says nothing, %. */
    const { above: ABOVE, ratio: AX_RATIO } = rulesets.valuesOf('ax-area-pbl');
    /** The share by which a measured area may be off (the grid, the walls' joints): nearer the limit than this is not said. */
    const MARGIN = 0.01;
    /** The law's own words, by package and language; the texts of an act are not protected works. @type {Record<string, Array<{rule: string, url: string, text: Record<string, string>, urls?: Record<string, string>}>>} */
    const QUOTES = {
      DK: [
        { rule: 'BR18 § 455, stk. 1', url: BR18_2023, text: { da: 'Etageareal beregnes ved sammenlægning af bruttoarealerne af samtlige etager, herunder indskudte etager, kældre og udnyttelige tagetager samt altanlukninger, udestuer, forbindelsesgange og lignende.' } },
        { rule: 'BR18 § 453', url: BR18, text: { da: 'Ved bebyggelsesprocenten forstås etagearealets procentvise andel af grundens areal.' } },
        { rule: 'BR18 § 170, stk. 2', url: BR18, text: { da: 'Kommunalbestyrelsen kan ikke nægte at godkende en bygnings etageareal, når bebyggelsesprocenten ikke overstiger: 1) 60 pct. for etageboligbebyggelse. 2) 40 pct. for helt eller delvist sammenbyggede enfamiliehuse, herunder dobbelthuse, rækkehuse, kædehuse og lignende tæt/lav bebyggelse. 3) 30 pct. for fritliggende en- og tofamiliehuse med vandret lejlighedsskel beliggende i et parcelhusområde. 4) 15 pct. for sommerhuse. 5) 45 pct. for anden bebyggelse […]' } },
      ],
      FI: [
        { rule: '751/2023 9 §', url: RL_FI, urls: { sv: RL_SV }, text: {
          fi: 'Rakennuksen kerrosalaan lasketaan kerrosten alat ulkoseinien ulkopinnan mukaan laskettuina ja se kellarikerroksen tai ullakon ala, johon sijoitetaan tai voidaan näiden tilojen sijainnin, yhteyksien, koon, valoisuuden ja muiden ominaisuuksien vuoksi sijoittaa rakennuksen pääasiallisen käyttötarkoituksen mukaisia tiloja.',
          sv: 'Till byggnadens våningsyta räknas våningarnas ytor beräknade enligt ytterväggarnas utsidor och sådan källarvåningsyta eller vindsyta där lokaler avsedda för byggnadens huvudsakliga ändamål placeras eller med avseende på dessa lokalers läge, förbindelser, storlek, ljus och andra egenskaper kan placeras.' } },
        { rule: '751/2023 7 §', url: RL_FI, urls: { sv: RL_SV }, text: { fi: 'Rakennusoikeus voidaan ilmaista kerrosalana taikka kolmiulotteisesti joko kuutiometreinä tai rakennusalan rajana ja harjakorkeutena.',
          sv: 'Byggrätten kan uttryckas som våningsyta eller tredimensionellt antingen i kubikmeter eller som gräns för byggnadsarean och höjd till taknocken.' } },
      ],
      AX: [
        { rule: 'PBL (2008:102) 2 § 18 p.', url: PBL_AX, text: { sv: 'våningsyta: våningarnas ytor beräknade efter ytterväggarnas utsidor och källar- och vindsyta där lokaler avsedda för byggnadens huvudsakliga ändamål placeras eller med tanke på dessa lokalers läge, förbindelse, storlek, ljus och andra egenskaper kan placeras. Om ytterväggen är tjockare än 250 millimeter får byggnadens våningsyta överstiga den tillåtna våningsytan med den yta som följer av detta' } },
        { rule: 'PBF (2008:107) 20 §', url: PBF_AX, text: { sv: 'Om inte annat bestämts i en plan utgör tomtens byggnadsrätt uttryckt i kvadratmeter våningsyta högst 15 procent av tomtens areal.' } },
      ],
      FO: [
        { rule: 'BK17 2.2.1, stk. 1', url: BK17, text: { fo: 'Tá byggistigið verður roknað út, má hæddarvíddin á bygging í mesta lagi vera: 1) 60 fyri bygging í fleiri hæddum (íbúðarhús) í økjum, sum í byggisamtyktini eru løgd út til endamálið. 2) 40 fyri heilt ella lutvíst samanbygd einbýlishús, herundir tvíhús, raðhús og líknandi tætta/lága bygging. 3) 30 fyri einbýlishús og frítíðarhús í økjum, sum í byggisamtyktini eru løgd út til endamálið. 4) 45 fyri aðra bygging.' } },
        { rule: 'BK17 2.2.3.1, stk. 1', url: BK17, text: { fo: 'Kommunali byggimyndugleikin kann ikki nokta at góðkenna bygningshædd sbrt. kap. 2.2, tá ið byggingin er í 2 hæddum, og eingin partur av útveggunum er hægri enn 6 m, og mønan ikki er hægri enn 9 m frá planeringshæddini.' } },
        { rule: 'BK17 2.2.3.2, stk. 1', url: BK17, text: { fo: 'Kommunali byggimyndugleikin kann ikki nokta at góðkenna bygningshædd og fráleikaviðurskifti fyri einbýlishús og tvíhús, tá ið treytirnar í nr. 1 og 2 eru loknar. 1) Útveggur móti granna- og vegamarki: 2,4 x fráleikan til grannamark og gøtu. 2) Minsti fráleiki til veg, gøtu og grannamark: 2,5 m.' } },
        { rule: 'BK17 1A.1.3, stk. 1', url: BK17, text: { fo: 'Samlaða hæddarvíddin fyri ein bygning verður roknað út við at leggja saman hæddarvíddirnar á øllum hæddunum, íroknað kjallara- og loftshæddir, altanir, sum kunnu latast aftur, útistovur, sambindingargongir og líknandi.' } },
      ],
      GL: [
        { rule: 'BR06 2.3, stk. 2', url: BR06, text: { da: 'Medmindre der i lokal- eller kommuneplan fastsættes andet om forholdene, skal bygningers afstand fra midte af vej være mindst 7,5 m. Ved korte stikveje, veje af privat karakter og stier kan kommunalbestyrelsen nedsætte afstanden til 3 m.' } },
        { rule: 'BR06 2.4, stk. 5', url: BR06, text: { da: 'Kommunalbestyrelsen kan ikke nægte at godkende en bygningshøjde, når bebyggelsens højde ved det ansøgte ikke overstiger 2 etager og ingen del af bygningens ydervægge eller tag er hævet mere end 7,5 m over terræn.' } },
        { rule: 'BR06 3.1, stk. 1', url: BR06, text: { da: 'En bebyggelses etageareal beregnes ved sammenlægning af bruttoarealerne af samtlige etager, herunder kældre og udnyttelige tagetager, med de begrænsninger og udvidelser, der fremgår af stk. 2 - 4.' } },
        { rule: 'BR06 3.1, stk. 4', url: BR06, text: { da: 'For garager, carporte, udhuse, drivhuse, skure og lignende bygninger gælder følgende regler: 1) ved samlede boligbebyggelser med både lodret og vandret lejlighedsskel beregnes et fradrag på 10 m² pr. bolig, og 2) ved andre bebyggelser medregnes arealer i kælder ikke. Andre garagearealer, herunder selvstændige garagebygninger, medregnes kun med den del af arealet, der overstiger 25 pct. af bebyggelsens øvrige etageareal.' } },
      ],
    };
    const BELOW = /källare|kælder|kjeller|kellari|basement/i;
    const ATTIC = /\bvind\b|vindsvåning|tagetage|\bloft\b|ullakko|attic/i;
    const SMALLROOM = /garage|carport|udhus|uthus|drivhus|\bskur\b|autotalli/i;
    /** The categories of an area that serves the building's main use. */
    const MAIN = new Set(['BOA', 'LOA', 'BRA-I']);
    const r1 = (v) => Math.round(v * 10) / 10;
    const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

    /**
     * What each storey gives at least and at most, and why they differ.
     * @param {any} got analysis/area-measure's measure with `gross` @param {'DK'|'FI'|'AX'|'FO'|'GL'} code
     * @param {{min: number, max: number}|null} ground the ground along the building in the model's heights, null when the model draws none
     * @returns {Array<{name: string, low: number, high: number, why: string[], thick: number}>}
     */
    function storeysOf(got, code, ground) {
      const danish = code === 'DK' || code === 'GL'; // the same words on basements and attics
      const list = got.storeys.filter((s) => s.full !== null && s.full !== undefined);
      const order = list.slice().sort((a, b) => a.floor - b.floor);
      return list.map((s) => {
        const at = order.indexOf(s); const next = order.slice(at + 1).find((x) => x.floor > s.floor + 0.5) || null;
        const rooms = got.rooms.filter((r) => r.storey === s.name && r.measured !== null);
        const top = next ? Math.min(s.top, next.floor) : s.top; const main = Math.min(s.full, sum(rooms.filter((r) => MAIN.has(String(r.use).toUpperCase())), (r) => r.measured + (r.low || 0)));
        /** @type {string[]} */ const why = []; let low = s.full; let high = s.full;
        // What the storey is towards the ground: over it, under it, or for a person to say.
        const under = !!next && (BELOW.test(s.name) || s.elevation < -0.5 || (!!ground && s.floor < ground.min - 0.3));
        if (under) {
          let says = code === 'FO' ? 'counts' : ''; // 1A.1.3 stk. 1 counts every basement
          if (ground && danish) says = ground.max <= top - (code === 'GL' ? GL.basement : BASEMENT) ? 'counts' : ground.min > top - (code === 'GL' ? GL.basement : BASEMENT) ? 'out' : '';
          else if (ground && code === 'FI') { const mid = (s.floor + top) / 2; says = ground.max < mid ? 'counts' : ''; } else if (ground && next.floor - ground.max > ABOVE) says = 'counts';
          if (says === 'out') return { name: s.name, low: 0, high: 0, why: ['basement.out'], thick: 0 };
          if (says === 'counts') why.push('basement.counts');
          else { low = danish ? 0 : main; why.push('basement'); }
        } else if (!next && at > 0 && (ATTIC.test(s.name) || s.full - s.tall > Math.max(0.5, s.full * 0.02))) {
          low = !BY_RATIO[code] && !danish ? main : main > 0 ? Math.min(s.tall, s.full) : 0; why.push('attic');
        }
        if (s.voids > 0.5) { high += s.voids; why.push('voids'); }
        return { name: s.name, low: r1(low), high: r1(high), why, thick: r1(s.thick || 0) };
      });
    }

    /**
     * The check. @param {any} got @param {'DK'|'FI'|'AX'|'FO'|'GL'} code
     * @param {{kind?: string, plot?: number|null, limit?: number|null, others?: number|null, homes?: number|null}} facts `limit` the plan's own: % in Denmark, m² elsewhere
     * @param {{min: number, max: number, buried?: number|null, sunk?: boolean}|null} [ground] with `buried` the whole building lies under it, and with `sunk` its walls do, and then it says nothing of its storeys (G658, P-2319)
     * @returns {{storeys: ReturnType<typeof storeysOf>, low: number, high: number, small: number, others: number, thick: number, limit: number|null, limitFrom: 'plan'|'law'|'', ratio: {low: number, high: number}|null,
     *   status: 'ok'|'fail'|'whole'|'judge'|'plot'|'limit'|'none', missing: number, unmeasured: string[]}} `unmeasured`: storeys with walls but no measured room; `whole`: over the ratio of § 170, so that the municipality weighs the whole (§§ 169 and 187)
     */
    function check(got, code, facts, ground = null) {
      if (ground && ground.buried !== null && ground.buried !== undefined) return Object.assign(check(got, code, facts, null), { buried: ground.buried });
      if (ground && ground.sunk) return Object.assign(check(got, code, facts, null), { sunk: true });
      const ratio = BY_RATIO[code]; const garages = code === 'GL' ? GL.small : ratio && ratio.small; const storeys = storeysOf(got, code, ground); const kind = code === 'GL' ? (facts.kind === 'etage' ? 'etage' : 'other') : RATIOS[facts.kind || ''] ? String(facts.kind) : 'detached';
      const others = Math.max(0, Number(facts.others) || 0); const plot = Number(facts.plot) > 0 ? Number(facts.plot) : null; const own = Number(facts.limit) > 0 ? Number(facts.limit) : null;
      let low = sum(storeys, (s) => s.low); const high = sum(storeys, (s) => s.high) + others;
      let small = 0; let left = 0;
      if (garages) {
        // Rooms the names call a garage or a shed: up to the free area they may be left out, but the name is no proof of it.
        // Those of a storey that may not count have nothing to leave out.
        const sheds = got.rooms.filter((r) => r.measured !== null && SMALLROOM.test(`${r.name} ${r.longName}`) && storeys.some((s) => s.name === r.storey && s.low > 0)); const size = (r) => r.measured + (r.low || 0); const area = sum(sheds, size);
        // BR06 3.1 stk. 4 nr. 2 leaves out a garage in the basement whole.
        const under = code === 'GL' && kind === 'other' ? sum(sheds.filter((r) => storeys.some((s) => s.name === r.storey && s.why.includes('basement.counts'))), size) : 0;
        const free = garages[kind] === null ? under + (code === 'GL' ? GL.smallShare : SMALL_SHARE) * Math.max(0, low - area) : Number(garages[kind]) * Math.max(1, Math.round(Number(facts.homes) || 1));
        small = r1(Math.min(area, free, low)); low -= small;
        // What is left of the free area may be a garage or a shed among the plot's other buildings.
        left = Math.min(others, Math.max(0, free - small)); small = r1(small + left);
      }
      low += others - left;
      const thick = garages ? 0 : r1(sum(storeys, (s) => s.thick));
      const base = { storeys, low: r1(low), high: r1(high), small, others, thick, ratio: plot ? { low: r1(low / plot * 100), high: r1(high / plot * 100) } : null, missing: got.withoutShape || 0,
        unmeasured: got.storeys.filter((s) => s.full === null || s.full === undefined).map((s) => s.name).concat(got.empty || []) };
      const limitFrom = /** @type {'plan'|'law'|''} */ (own ? 'plan' : code === 'FI' || code === 'GL' ? '' : 'law');
      const limit = own || (ratio ? ratio.ratios[kind] : code === 'AX' && plot ? r1(plot * AX_RATIO / 100) : null);
      const say = (status) => Object.assign(base, { limit, limitFrom, status });
      if (!storeys.length) return say('none');
      if (!plot && (ratio || (code === 'AX' && !own))) return say('plot');
      if (!limit) return say('limit');
      const most = ratio ? limit * /** @type {number} */ (plot) / 100 : limit;
      if (high * (1 + MARGIN) <= most) return say(base.missing || base.unmeasured.length ? 'judge' : 'ok');
      // A wall over 250 mm lets the area exceed what is permitted by what the wall takes (751/2023 9 §, PBL 2 § 18 p.).
      if (low * (1 - MARGIN) > most + thick) return say(ratio && !own ? 'whole' : 'fail');
      return say('judge');
    }

    /**
     * The building against BK17 kap. 2.2.3: its walls, ridge and storeys, and the distance to the boundary each facade asks for. The
     * municipality sets the level the heights are counted from (1A.1.4), so they are over the ground the model draws, else over the
     * building's lowest point. A gable over the limit whose eaves are under it is for a person, as is a storey that may count. In Greenland
     * the storeys and the highest of its walls and roof by BR06 2.4 stk. 5; over them the municipality judges, which is no refusal.
     * @param {any} building data/plan-check buildingOf's @param {string} kind @param {ReturnType<typeof storeysOf>} storeys @param {((e: number, n: number) => number|null)|null} groundAt @param {'FO'|'GL'} [code]
     */
    function rightOf(building, kind, storeys, groundAt, code = 'FO') {
      const rule = kind === 'summer' ? FO.heights.summer : FO.heights.usual; const ring = building.outline && building.outline.length >= 4 ? building.outline : building.ring || [];
      const along = groundAt && building.z0 !== null && building.z0 !== undefined && ring.length >= 4 ? planCheck.levelAlong(ring, groundAt) : null; const level = along && along.mean !== null && !along.missing ? along.mean : null; const under = planCheck.buriedOf(building, level) !== null ? 'buried' : building.sunk ? 'sunk' : '';
      const over = (z) => (z === null || z === undefined || !Number.isFinite(z) || under ? null : Math.round((level !== null ? building.z0 + z - level : z - building.base) * 100) / 100);
      const state = (v, limit) => (v === null || v < 0 ? 'judge' : v > limit + norway.TOL ? 'whole' : v <= limit - norway.TOL ? 'ok' : 'judge');
      const facades = (building.facades || []).filter((f) => f && f.edge); const eaves = over(norway.eavesOf(facades)); const walls = facades.length ? over(Math.max(...facades.map((f) => f.edge.max))) : null; const ridge = over(building.roofTop === null || building.roofTop === undefined ? building.top : building.roofTop);
      const sure = storeys.filter((s) => s.low > 0 && !s.why.includes('attic') && !s.why.some((w) => w.startsWith('basement'))).length; const may = storeys.filter((s) => s.high > 0 && !(kind === 'summer' && s.why.includes('attic'))).length;
      if (code === 'GL') {
        const top = ridge === null && walls === null ? null : Math.max(ridge === null ? -Infinity : ridge, walls === null ? -Infinity : walls); const all = storeys.filter((s) => s.high > 0).length;
        return { ground: under || (level !== null ? 'terrain' : 'lowest'), facades: [], measures: [{ what: 'top', value: top, limit: GL.height, status: state(top, GL.height) }, { what: 'storeys', value: all, limit: GL.storeys, status: !storeys.length ? 'judge' : sure > GL.storeys ? 'whole' : all <= GL.storeys ? 'ok' : 'judge' }] };
      }
      return { ground: under || (level !== null ? 'terrain' : 'lowest'),
        measures: [{ what: 'wall', value: walls, limit: rule.wall, status: state(walls, rule.wall) === 'whole' && state(eaves, rule.wall) !== 'whole' ? 'judge' : state(walls, rule.wall) }, { what: 'ridge', value: ridge, limit: rule.ridge, status: state(ridge, rule.ridge) },
          { what: 'storeys', value: may, limit: rule.storeys, status: !storeys.length ? 'judge' : sure > rule.storeys ? 'whole' : may <= rule.storeys ? 'ok' : 'judge' }],
        facades: kind === 'detached' || kind === 'summer' ? facades.map((f) => { const height = over(f.edge.max); return { bearing: f.bearing, height, needs: Math.max(FO.distance.least, kind === 'detached' && height !== null ? Math.ceil(height / FO.distance.times * 100 - 1e-6) / 100 : 0) }; }) : [] };
    }

    const PREFIX = 'floor-area:';
    const clean = (v) => { const n = (x) => (Number(x) > 0 && Number.isFinite(Number(x)) ? Number(x) : null); return { kind: v && RATIOS[v.kind] ? v.kind : 'detached', plot: n(v && v.plot), limit: n(v && v.limit), others: n(v && v.others), homes: n(v && v.homes) }; };
    /** What the person has said of a model's plot. @param {string} id @param {string} code */
    const read = async (id, code) => clean(await idb.getSetting(PREFIX + code + ':' + id, null));
    /** @param {string} id @param {string} code @param {any} facts */
    const keep = (id, code, facts) => idb.setSetting(PREFIX + code + ':' + id, clean(facts));

    return { BY_RATIO, GL, rightOf, RATIOS, SMALL, QUOTES, AX_RATIO, storeysOf, check, read, keep };
  });
})();
