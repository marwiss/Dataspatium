// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building class Br0–Br3 of the fire rules (PLAN 30 c): BFS 2024:7 2 kap. 5–8 §§ as BFS 2025:10 worded them (in force
 * 2025-12-01), counted from what a model gives and what a person says. The sections count "plan ovan mark" and "plan under mark" and
 * leave out the top storey above ground where people do not stay for long and an entresol of at most half the storey below and at
 * most 100 m² (500 m² in storage and industry or 200 m² otherwise in class 3); neither the regulation, Boverket's term bank nor its
 * guidance defines a storey, so which storeys are below ground where the ground slopes, which are entresols and whether people stay
 * on the top one is for a person to say. More than two storeys below ground always make class 0; classes 1–3 count the storeys above
 * ground only, and the exception for one- or two-dwelling houses and their complementary buildings decides three storeys (class 2,
 * not 1) and two (class 3 whatever the building area). The class is support for the fire safety and the control plan, never a
 * decision. Under BBR 5:22 (advice, for older cases, P-1588) the class goes by the occupancy class too: `classifyOlder`. IFC's place for it is Pset_BuildingCommon.FireProtectionClass. The sources are kept in the study of measured concepts.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/fire-class', ['data/rulesets'], (rulesets) => {
    /** The regulation as the statute book's service names it, with the amendment the sections are read in. */
    const ACT = rulesets.act('BFS2024-7');
    const REGULATION = { id: ACT.id, forfattning: ACT.name, amended: ACT.amended, ikraft: ACT.amendedFrom, link: ACT.url };
    /** What the building is, as the exception names it: a one- or two-dwelling house, a complementary building to one, or other. */
    const KINDS = ['other', 'house', 'complement'];
    /** The building area above which two storeys make class 2 (7 § 1, 8 § 2), in m². */
    const AREA_LIMIT = rulesets.valuesOf('se-fire-bfs2024').classArea;
    /** The value written in Pset_BuildingCommon.FireProtectionClass. */
    const LABELS = ['Br0', 'Br1', 'Br2', 'Br3'];
    /** OccupancyType words that name a one- or two-dwelling house (Swedish and English). */
    const HOUSE = /(en|tv[åa])[-\s]?bostadshus|sm[åa]hus|villa|parhus|radhus|single[-\s]?family|two[-\s]?family|one[-\s]?family|detached|semi[-\s]?detached/i;
    const COMPLEMENT = /komplementbyggnad|garage|carport|friggebod|f[öo]rr[åa]d|uthus|attefallshus|shed|outbuilding/i;

    /**
     * What a building is, from its OccupancyType (Pset_BuildingCommon): `house` or `complement` when the words name one, else
     * `other`; a person can say otherwise. @param {any} occupancy @returns {'house'|'complement'|'other'}
     */
    function kindOf(occupancy) {
      const s = String(occupancy || '');
      if (COMPLEMENT.test(s)) return 'complement';
      if (HOUSE.test(s)) return 'house';
      return 'other';
    }

    /**
     * The class of a building. The storeys counted are those the model gives above ground less the top one when people do not stay
     * there and the entresols that are not counted; a count that would go below nought stays at nought.
     * @param {{above: number|null, below: number|null, area?: number|null, kind?: string, topNoStay?: boolean, entresols?: number}} b
     * @returns {{cls: number|null, label: string, section: string, point: string, above: number|null, below: number|null, needs: string[]}}
     *   cls null when the class cannot be said without what `needs` names (the storeys, or the building area)
     */
    function classify(b) {
      const kind = KINDS.includes(String(b.kind)) ? String(b.kind) : 'other';
      const given = (v) => v !== null && v !== undefined && Number.isFinite(Number(v));
      const below = given(b.below) ? Math.max(0, Math.round(Number(b.below))) : null;
      const above = given(b.above) ? Math.max(0, Math.round(Number(b.above)) - (b.topNoStay ? 1 : 0) - Math.max(0, Math.round(Number(b.entresols || 0)))) : null;
      const out = (cls, section, point, needs = []) => ({ cls, label: cls === null ? '' : LABELS[cls], section, point, above, below, needs });
      if (below !== null && below > 2) return out(0, '2 kap. 5 §', '2');
      if (above === null) return out(null, '', '', ['above']);
      if (above > 20) return out(0, '2 kap. 5 §', '1');
      const house = kind === 'house' || kind === 'complement';
      if (above >= 3) return above === 3 && house ? out(2, '2 kap. 7 §', '2') : out(1, '2 kap. 6 §', '');
      if (above === 2) {
        if (house) return out(3, '2 kap. 8 §', '3');
        if (!given(b.area)) return out(null, '', '', ['area']);
        return Number(b.area) > AREA_LIMIT ? out(2, '2 kap. 7 §', '1') : out(3, '2 kap. 8 §', '2');
      }
      return out(3, '2 kap. 8 §', '1');
    }

    /** The occupancy classes BBR 5:21 tells apart. */
    const OCCUPANCY = ['1', '2A', '2B', '2C', '3', '4', '5A', '5B', '5C', '5D', '6'];
    /**
     * The class by BBR 5:22, whose advice goes by the storeys, the occupancy class and, for an assembly hall, where it lies and for how many.
     * Storeys below ground do not count there. Where the building has several occupancy classes the person tries them one at a time.
     * @param {{above: number|null, below?: number|null, area?: number|null, kind?: string, entresols?: number, occupancy?: string, place?: string, people?: number|null, attic?: boolean, walled?: boolean}} b
     *   place: 'ground' (in or under the ground storey) or 'upper'; attic: more than two dwellings with rooms in the attic; walled: fire walls divide it into parts of at most `classArea`
     * @returns {ReturnType<typeof classify> & {act: string, note?: string}} `note`: 'large', a larger building with 5C is to be class 0
     */
    function classifyOlder(b) {
      const f = rulesets.valuesOf('se-fire-bbr'); const given = (/** @type {any} */ v) => v !== null && v !== undefined && Number.isFinite(Number(v));
      const above = given(b.above) ? Math.max(0, Math.round(Number(b.above)) - Math.max(0, Math.round(Number(b.entresols || 0)))) : null; const o = OCCUPANCY.includes(String(b.occupancy)) ? String(b.occupancy) : b.kind === 'house' ? '3' : '';
      const out = (/** @type {number|null} */ cls, /** @type {string[]} */ needs = []) => Object.assign({ cls, label: cls === null ? '' : LABELS[cls], section: cls === null ? '' : 'avsnitt 5:22', point: '', above, below: given(b.below) ? Number(b.below) : null, needs, act: rulesets.act('BFS2011-6').name }, o === '5C' && cls ? { note: 'large' } : {});
      if (o === '5D' || (above !== null && above > f.classStoreys)) return out(0);
      if (above === null) return out(null, ['above']);
      if (!o) return out(null, ['occupancy']);
      const hall = f.classPeople[o];
      if (hall) {
        if (b.place !== 'ground' && b.place !== 'upper') return out(null, ['place']);
        const most = hall[b.place];
        if (most !== undefined) { if (!given(b.people)) return out(null, ['people']); if (Number(b.people) > most) return out(0); }
      }
      if (above >= 3) return out(above === 3 && b.kind === 'house' ? 2 : 1);
      if (above === 2) {
        if (['4', '5A', '5B', '5C'].includes(o) || (hall && b.place === 'upper')) return out(1);
        if (hall || (o === '3' && b.attic)) return out(2);
        if (b.walled) return out(3);
        return given(b.area) ? out(Number(b.area) > f.classArea ? 2 : 3) : out(null, ['area']);
      }
      return out(hall || o === '5B' || o === '5C' ? 2 : 3);
    }
    /** The class by an edition of the rules. @param {any} b @param {string} [key] the fire set's, 'bbr' for the older @returns {any} */
    const classOf = (b, key) => (key === 'bbr' ? classifyOlder(b) : classify(b));

    /** The section a class rests on in words, e.g. "BFS 2024:7 2 kap. 7 § 1". @param {{section: string, point: string, act?: string}} c */
    const reference = (c) => (c.section ? `${c.act || REGULATION.forfattning} ${c.section}${c.point ? ' ' + c.point : ''}` : '');

    /**
     * The step that writes the class in the model, as the write tools take it: Pset_BuildingCommon.FireProtectionClass on the
     * building. @param {string} guid the building's GlobalId @param {number} cls
     */
    const stepFor = (guid, cls) => ({ tool: 'set_properties', args: { ids: [guid], pset: 'Pset_BuildingCommon', properties: [{ name: 'FireProtectionClass', value: LABELS[cls] }] } });

    return { REGULATION, KINDS, AREA_LIMIT, LABELS, OCCUPANCY, kindOf, classify, classifyOlder, classOf, reference, stepFor };
  });
})();
