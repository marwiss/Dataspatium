// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A Norwegian plan's regulated height (*RpRegulertHøyde*) read as what it is (P-719). In the product specification of 2026
 * (Reguleringsplan 5.0) the number `regulertHøyde` is either a height in a height system (*kotehøyde*) or a height over a named
 * ground, and `typeHøyde` says what is measured: eaves (*gesimshøyde* GH), ridge (*mønehøyde* MH), the graded level (*planeringshøyde*
 * PH) or the terrain (TH). In the earlier specification (2019) it is always a level, and `høydereferansesystem` is mandatory. So:
 * - `terrengreferanse` given: metres over that ground;
 * - else `høydereferansesystem` given: a level in that system;
 * - neither, or both: not said, and the app says so instead of guessing (102.5 m is no building height, and 9 m is no level).
 * Only an eaves or ridge level limits a building upwards (`overkant`). Pure. Schema: skjema.geonorge.no, Reguleringsplan/2026.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/no-height', [], () => {
    /** What is measured, by SOSI's code and its name. */
    const KINDS = { gh: 'gesimshøyde', gesimshoyde: 'gesimshøyde', mh: 'mønehøyde', monehoyde: 'mønehøyde', ph: 'planeringshøyde', planeringshoyde: 'planeringshøyde', th: 'terrenghøyde', terrenghoyde: 'terrenghøyde' };
    /** The ground a height is measured from; the schema itself spells the existing terrain without its second e. */
    const GROUNDS = { ferdigplanertterreng: 'ferdig planert terreng', gateniva: 'gatenivå', eksisterendeterreng: 'eksisterende terreng', eksistrendeterreng: 'eksisterende terreng' };
    /** The height systems the app names by their code (data/geo HEIGHT_SYSTEMS); the others keep their name. */
    const SYSTEMS = { nn2000: 'EPSG:5941' };
    const plain = (s) => String(s === null || s === undefined ? '' : s).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').replace(/[^a-z0-9]/g, '');
    const text = (v) => (v === null || v === undefined ? '' : String(v).trim());
    /** A number as a Norwegian reads it. @param {number} v */
    const said = (v) => String(v).replace('.', ',');

    /**
     * @param {{value: any, type?: any, ground?: any, system?: any}} o the attributes as the file has them
     * @returns {{basis: 'level'|'ground'|'unknown', value: number, kind: string, formulering: string, overkant: number|null, system: string, facts: Record<string, string>}|null}
     *   null without a number
     */
    function read(o) {
      const raw = text(o.value).replace(/\s/g, '').replace(',', '.');
      const value = raw ? Number(raw) : NaN;
      if (!Number.isFinite(value)) return null;
      const kind = KINDS[plain(o.type)] || '';
      const ground = GROUNDS[plain(o.ground)] || text(o.ground);
      const system = text(o.system);
      const basis = ground && system ? 'unknown' : ground ? 'ground' : system ? 'level' : 'unknown';
      const what = kind || (text(o.type) ? `høyde (${text(o.type)})` : 'høyde');
      const formulering = basis === 'ground' ? `Regulert ${what} ${said(value)} m over ${ground}`
        : basis === 'level' ? `Regulert ${what} kote ${said(value)} (${system})`
          : `Regulert ${what} ${said(value)} m, ${ground ? 'oppgitt både som kote og over terreng' : 'ikke oppgitt om det er kote eller høyde over terreng'}`;
      const facts = {};
      if (kind || text(o.type)) facts.typeHoyde = kind || text(o.type);
      if (ground) facts.terrengreferanse = ground;
      if (system) facts.hoydereferansesystem = system;
      return { basis, value, kind, formulering, overkant: basis === 'level' && (kind === 'gesimshøyde' || kind === 'mønehøyde') ? value : null, system: basis === 'level' ? SYSTEMS[plain(system)] || system : '', facts };
    }
    return { read };
  });
})();
