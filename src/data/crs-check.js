// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The check of a model's coordinate system without Python: the faults, levels and codes of the check `crs` of the basic
 * requirements (python/dataspatium.py `_ifc_basics`, which the card Grunduppgifter runs), read from the statements the georeference
 * is in (data/georef headOf, data/model-links headOfBytes). *Redo för bygglov* (data/permit-ready) uses it. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/crs-check', ['data/photo-camera', 'data/georef'], (camera, georef) => {
    const EPSG = /^EPSG:\d+$/;
    /** SWEREF 99 with RH 2000 as one compound system (EPSG 5845 to 5857), which gives the height by itself. */
    const compound = (code) => { const n = /^EPSG:(\d+)$/.exec(code); return !!n && Number(n[1]) >= 5845 && Number(n[1]) <= 5857; };
    const given = (v) => v !== undefined && !['$', '', '*'].includes(String(v).trim());
    const str = (v) => { const m = /^'([\s\S]*)'$/.exec(String(v === undefined ? '' : v).trim()); return m ? m[1].replace(/''/g, "'") : ''; };

    /**
     * @param {string} head the file's statements about its georeference, or the file itself
     * @returns {{key: 'crs', status: 'ok'|'warn'|'fail', facts: {crs: string, height: string, conversions: number}, faults: Array<{code: string, level: 'warn'|'fail', count: number, examples: string[]}>}}
     */
    function check(head) {
      const text = String(head || '');
      const schema = ((/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i.exec(text) || [])[1] || '').toUpperCase();
      const list = (cls) => Array.from(text.matchAll(new RegExp('(#\\d+)\\s*=\\s*(' + cls + ')\\s*\\(((?:\'(?:[^\']|\'\')*\'|[^\';])*)\\)\\s*;', 'gi')), (m) => ({ id: m[1], cls: m[2].toUpperCase(), args: camera.argsOf(m[3]) }));
      const out = /** @type {any} */ ({ key: 'crs', status: 'ok', facts: { crs: '', height: '', conversions: 0 }, faults: [] });
      const fault = (code, level, examples) => {
        if (!examples.length) return;
        out.faults.push({ code, level, count: examples.length, examples: examples.slice(0, 8) });
        if (level === 'fail' || out.status === 'ok') out.status = level;
      };
      if (/^IFC2X/.test(schema)) {
        const place = georef.placementOf(text);
        if (!place) {
          // The sets are not in the standard, so that they lack is a warning, and the site's place is asked for instead.
          fault('no_map_sets', 'warn', ['ePSet_MapConversion']);
          fault('no_latlon', 'fail', list('IFCSITE').filter((s) => !given(s.args[9]) || !given(s.args[10])).map((s) => `${s.id} IfcSite ${str(s.args[2])}`));
          return out;
        }
        const code = place.crs.trim();
        out.facts = { crs: code, height: place.vertical, conversions: 1 };
        fault('no_crs', 'fail', code ? [] : ['ePSet_ProjectedCRS']);
        fault('not_epsg', 'fail', code && !EPSG.test(code) ? [`ePSet_ProjectedCRS '${code}'`] : []);
        fault('no_height', 'warn', code && !place.vertical && !compound(code) ? [`ePSet_ProjectedCRS '${code}'`] : []);
        return out;
      }
      // A system whose name is no EPSG code may give it in IFC 4.3's IfcWellKnownText (P-1428).
      const crs = list('IFC(?:PROJECTED|GEOGRAPHIC)CRS').map((x) => {
        const projected = x.cls === 'IFCPROJECTEDCRS'; const name = str(x.args[0]).trim(); const height = projected ? str(x.args[3]) : '';
        const said = EPSG.test(name) ? null : georef.crsOf(text, x.id);
        return said && EPSG.test(said.crs) ? { id: x.id, name: said.crs, projected, height: height || (projected ? said.vertical : '') } : { id: x.id, name, projected, height };
      });
      const conversions = list('IFCMAPCONVERSION(?:SCALED)?').length;
      const told = (x) => `${x.id} ${x.projected ? 'IfcProjectedCRS' : 'IfcGeographicCRS'} '${x.name}'`;
      out.facts = { crs: crs[0] ? crs[0].name : '', height: crs[0] ? crs[0].height : '', conversions };
      fault('no_crs', 'fail', crs.length ? [] : ['IfcProjectedCRS']);
      fault('not_epsg', 'fail', crs.filter((x) => !EPSG.test(x.name)).map(told));
      fault('no_conversion', 'fail', crs.length && !conversions ? ['IfcMapConversion'] : []);
      fault('no_height', 'warn', crs.filter((x) => x.projected && !x.height && !compound(x.name)).map(told));
      return out;
    }
    return { check };
  });
})();
