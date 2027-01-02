// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What Boverket's form for a climate declaration asks for beyond the figures per category (P-861; BFS 2021:7, 3 § points to the
 * form; its items are listed at boverket.se, Uppgifter som ska ingå i en klimatdeklaration, read as changed 9 June 2026):
 *   - the building: municipality, place in SWEREF 99 TM, use, storeys, garage, solar cells, balconies and access balconies; and the gross area of
 *     each use where the building has several, as Boverket's file has a field for each (P-2544, analysis/climate-xml). The person
 *     gives them; the model only proposes its place on the map and its storeys above and below ground, and only when it states them;
 *   - the materials of the load-bearing parts in per cent of the weight, foundation and other parts apart;
 *   - A1–A3, A4 and the waste of A5 each split into generic and specific data, and the energy of the building site by itself;
 *   - the coverage (täckningsgrad), a whole number from 50 to 100: the cost or weight of the products that are counted over that of all
 *     products in the load-bearing parts, the envelope and the interior walls. The model cannot tell what it lacks, so it is never
 *     derived from it. The products' impact is divided by it, and the energy of the building site is added after that.
 * The form takes whole numbers, so the sums are rounded last. No DOM, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-form', ['data/datasets', 'data/geo', 'data/georef', 'data/model-links', 'ui/i18n'], (datasets, geo, georef, links, i18n) => {
    const t = (k, p) => D.t(k, p);
    /** The form's uses of a building; one or more. */
    const USES = ['smahus', 'flerbostadshus', 'specialbostad', 'forskola', 'grundskola', 'gymnasieskola', 'kontor', 'handel', 'ovrigt'];
    /** Whole numbers of the form, with their unit. */
    const NUMBERS = [['north', 'm'], ['east', 'm'], ['storeys', ''], ['basements', ''], ['garage', 'm² BTA'], ['solar', 'm²'], ['balconyGlazed', 'm² BTA'], ['balconyOpen', 'm² OPA'], ['galleryGlazed', 'm² BTA'], ['galleryOpen', 'm² OPA']];
    const TEXTS = ['municipality', 'how', 'other'];
    const COVERAGE = [50, 100];
    const finite = (v) => typeof v === 'number' && Number.isFinite(v);
    const whole = (v) => (finite(v) && v >= 0 ? Math.round(v) : null);
    /**
     * @typedef {{municipality: string, how: string, other: string, uses: string[], areas: Record<string, number>, north: number|null, east: number|null, storeys: number|null, basements: number|null, garage: number|null,
     *   solar: number|null, balconyGlazed: number|null, balconyOpen: number|null, galleryGlazed: number|null, galleryOpen: number|null, coverage: number|null}} Entered
     */
    /** What the person has entered, clean. @param {any} v @returns {Entered} */
    function clean(v) {
      const o = v || {};
      return /** @type {any} */ (Object.assign(Object.fromEntries(TEXTS.map((k) => [k, String(o[k] || '').trim()])), Object.fromEntries(NUMBERS.map(([k]) => [k, whole(o[k])])),
        { uses: USES.filter((u) => Array.isArray(o.uses) && o.uses.includes(u)), areas: Object.fromEntries(USES.filter((u) => o.areas && typeof o.areas === 'object' && whole(o.areas[u]) !== null).map((u) => [u, whole(o.areas[u])])), coverage: whole(o.coverage) }));
    }
    /** The coverage when it is one the form takes, else null. @param {Entered} e */
    const coverageOf = (e) => (e.coverage !== null && e.coverage >= COVERAGE[0] && e.coverage <= COVERAGE[1] ? e.coverage : null);

    /**
     * What the model states of the form's items, for the person to take: its zero point in SWEREF 99 TM when it stands on the map, and
     * its storeys above and below ground when every storey has Pset_BuildingStoreyCommon.AboveGround. @param {string} id
     * @returns {Promise<{place: {north: number, east: number}|null, storeys: {storeys: number, basements: number}|null}>}
     */
    async function proposals(id) {
      const place = await links.placementOf(id).catch((err) => { D.log('climate-form', err); return null; });
      const ll = place && place.crs ? georef.lonLatOf(place.crs, place.eastings, place.northings) : null;
      const at = ll ? geo.wgs84ToSweref(ll[0], ll[1]) : null;
      const { engine } = await datasets.ensureOpen(id);
      const got = await engine.exec("select e.id, max(p.varde) from _entities e left join _properties p on p.id = e.id and p.uppsattning = 'Pset_BuildingStoreyCommon' and p.namn = 'AboveGround' where upper(e.typ) = 'IFCBUILDINGSTOREY' group by e.id");
      const said = (got[0] ? got[0].values : []).map((r) => (/^(1|true|\.?t\.?|ja|sant)$/i.test(String(r[1])) ? true : /^(0|false|\.?f\.?|nej|nein|falskt)$/i.test(String(r[1])) ? false : null));
      return { place: at && at.every(finite) ? { north: Math.round(at[1]), east: Math.round(at[0]) } : null,
        storeys: said.length && said.every((v) => v !== null) ? { storeys: said.filter((v) => v).length, basements: said.filter((v) => !v).length } : null };
    }

    /** The materials of a category by weight, by the climate database's own groups. @param {any[]} rows climate.compute @param {string} category */
    function weights(rows, category) {
      const by = new Map(); let mass = 0; let without = 0;
      for (const r of rows) {
        if (r.category !== category) continue;
        if (!finite(r.mass)) { without++; continue; }
        const name = r.resource ? r.resource.category || r.resource.name : t('climate.form.nogroup');
        by.set(name, (by.get(name) || 0) + r.mass); mass += r.mass;
      }
      return { list: mass > 0 ? Array.from(by.entries()).sort((a, b) => b[1] - a[1]).map(([name, m]) => ({ name, mass: m, share: m / mass * 100 })) : [], without };
    }
    /**
     * The form's figures. @param {{rows: any[], energy: number|null, area: number|null, entered: Entered}} o `rows` those of the four categories
     * @returns {{a13: number[], a4: number[], spill: number[], products: number, energy: number|null, coverage: number|null, uplifted: number|null, total: number|null, perArea: number|null, weights: Record<string, any>}}
     *   `a13`, `a4` and `spill` are [generic, specific or the project's]; `products` before the uplift; without a valid coverage nothing is uplifted, and without the energy of the building site there is no total
     */
    function figures(o) {
      const a13 = [0, 0]; const spill = [0, 0]; const a4 = [0, 0];
      for (const r of o.rows) {
        if (!r.gwp) continue;
        a13[r.specific ? 1 : 0] += r.gwp.a1a3 || 0; a4[r.transport ? 1 : 0] += r.gwp.a4 || 0; spill[r.specific && r.specific.a5 ? 1 : 0] += r.gwp.a5 || 0;
      }
      const products = a13[0] + a13[1] + a4[0] + a4[1] + spill[0] + spill[1];
      const coverage = coverageOf(o.entered);
      const uplifted = coverage === null ? null : products / (coverage / 100);
      const total = uplifted === null || o.energy === null ? null : uplifted + o.energy;
      return { a13, a4, spill, products, energy: o.energy, coverage, uplifted, total, perArea: total !== null && o.area ? total / o.area : null, weights: { grund: weights(o.rows, 'grund'), barande: weights(o.rows, 'barande') } };
    }

    /**
     * @typedef {{id: string, label: string, value: number|null, unit: string, text: string, must: boolean, given: boolean}} Line one item of the form
     */
    /**
     * The form's items in its own order, with what is known of each. @param {{property: string, area: number|null, entered: Entered, figures: any}} o
     * @returns {Array<{id: string, label: string, lines: Line[]}>}
     */
    function lines(o) {
      const e = o.entered; const f = o.figures;
      const L = (k) => t('climate.form.' + k);
      const line = (id, label, value, unit, text, must) => { const given = value !== null || !!text; return { id, label, value, unit: value === null ? '' : unit, text: given ? text : t(must ? 'climate.form.missing' : 'climate.builder.none'), must: !!must, given }; };
      const num = (id, must) => line(id, L(id), /** @type {any} */ (e)[id], (NUMBERS.find((x) => x[0] === id) || [])[1] || '', '', must);
      const kg = (id, v, must = true) => line(id, L(id), v === null ? null : Math.round(v), 'kg CO₂e', '', must);
      const weight = (key) => {
        const w = f.weights[key]; const label = t('climate.cat.' + key);
        const out = w.list.map((x) => line('weight.' + key, `${label}: ${x.name}`, Math.round(x.share * 10) / 10, '%', '', true));
        if (!out.length) out.push(line('weight.' + key, label, null, '%', '', true));
        if (w.without) out.push(line('without.' + key, label, null, '', t('climate.form.noweight', { n: i18n.formatNumber(w.without) }), false));
        return out;
      };
      const group = (id, list) => ({ id, label: L('group.' + id), lines: list });
      return [
        group('identity', [line('property', t('climate.fact.property'), null, '', o.property, true), line('municipality', L('municipality'), null, '', e.municipality, true), num('north', true), num('east', true)]),
        group('building', [line('uses', L('uses'), null, '', e.uses.map((u) => t('climate.use.' + u)).join(', '), true), line('area', t('climate.area'), o.area === null ? null : Math.round(o.area), 'm²', '', true)].concat(e.uses.length > 1 ? e.uses.map((u) => line('usearea.' + u, t('climate.form.usearea', { use: t('climate.use.' + u) }), finite(e.areas[u]) ? e.areas[u] : null, 'm²', '', true)) : [],
          [num('storeys', true)], ['basements', 'garage', 'solar', 'balconyGlazed', 'balconyOpen', 'galleryGlazed', 'galleryOpen'].map((k) => num(k, false)))),
        group('weight', weight('grund').concat(weight('barande'))),
        group('impact', [kg('a13generic', f.a13[0]), kg('a13specific', f.a13[1]), kg('a4generic', f.a4[0]), kg('a4project', f.a4[1]), kg('spillgeneric', f.spill[0]), kg('spillspecific', f.spill[1]),
          line('coverage', L('coverage'), f.coverage, '%', '', true), kg('uplifted', f.uplifted), kg('energy', f.energy), kg('total', f.total, false),
          line('perarea', L('perarea'), f.perArea === null ? null : Math.round(f.perArea * 10) / 10, 'kg CO₂e/m² BTA', '', false)]),
        group('other', [line('how', L('how'), null, '', e.how, false), line('other', L('other'), null, '', e.other, false)]),
      ];
    }
    /** The compulsory items that are missing, by label; the coverage, the area and the weights have points of their own. @param {any[]} groups lines */
    const missing = (groups) => groups.flatMap((g) => g.lines).filter((x) => x.must && !x.given && ['property', 'municipality', 'north', 'east', 'uses', 'usearea', 'storeys'].includes(x.id.split('.')[0])).map((x) => x.label);

    return { USES, NUMBERS, TEXTS, COVERAGE, clean, coverageOf, proposals, weights, figures, lines, missing };
  });
})();
