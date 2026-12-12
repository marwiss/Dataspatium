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
 * decision; IFC's place for it is Pset_BuildingCommon.FireProtectionClass. The sources are kept in the study of measured concepts.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/fire-class', [], () => {
    /** The regulation as the statute book's service names it, with the amendment the sections are read in. */
    const REGULATION = { id: 'BFS2024-7', forfattning: 'BFS 2024:7', amended: 'BFS 2025:10', ikraft: '2025-12-01', link: 'https://rinfo.boverket.se/BFS2024-7/pdf/BFS2024-7.pdf' };
    /** What the building is, as the exception names it: a one- or two-dwelling house, a complementary building to one, or other. */
    const KINDS = ['other', 'house', 'complement'];
    /** The building area above which two storeys make class 2 (7 § 1, 8 § 2), in m². */
    const AREA_LIMIT = 200;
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

    /** The section a class rests on in words, e.g. "BFS 2024:7 2 kap. 7 § 1". @param {{section: string, point: string}} c */
    const reference = (c) => (c.section ? `${REGULATION.forfattning} ${c.section}${c.point ? ' ' + c.point : ''}` : '');

    /**
     * The step that writes the class in the model, as the write tools take it: Pset_BuildingCommon.FireProtectionClass on the
     * building. @param {string} guid the building's GlobalId @param {number} cls
     */
    const stepFor = (guid, cls) => ({ tool: 'set_properties', args: { ids: [guid], pset: 'Pset_BuildingCommon', properties: [{ name: 'FireProtectionClass', value: LABELS[cls] }] } });

    return { REGULATION, KINDS, AREA_LIMIT, LABELS, kindOf, classify, reference, stepFor };
  });
})();
