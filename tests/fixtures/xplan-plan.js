// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Plans in XPlanGML for the tests, all of them invented (P-2792): `make` writes one of any version, `area`, `box` and `G` are shapes by its corner. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/xplan-plan', [], () => {
    const E0 = 480000; const N0 = 5524000; const G = (/** @type {number[][]} */ a) => a.map((p) => [E0 + p[0], N0 + p[1]]); const area = (/** @type {number[][]} */ a) => ({ type: 'Polygon', coordinates: [G(a.concat([a[0]]))] });
    const box = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    /** A plan of any version, in the layout of a file from another program, with things the app does not know. @param {string} version @param {string} [kind] @param {any} [o] */
    function make(version, kind = 'BP', o = {}) {
      const six = version >= '6'; const four = version < '5'; const F = kind === 'FP'; const nl = '\r\n'; const srs = o.srs || 'EPSG:25832'; const pt = (/** @type {number[]} */ p) => { const a = (E0 + p[0]).toFixed(3); const b = (N0 + p[1]).toFixed(3); return o.yx ? `${b} ${a}` : `${a} ${b}`; };
      let shapes = 0; const poly = (/** @type {number[][]} */ a) => `<gml:Polygon gml:id="f${++shapes}" srsName="${srs}"><gml:exterior><gml:LinearRing><gml:posList>${a.concat([a[0]]).map(pt).join(' ')}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon>`;
      const x = (/** @type {string} */ n, /** @type {string} */ id, /** @type {string[]} */ parts) => `\t<gml:featureMember>${nl}\t\t<xplan:${n} gml:id="${id}">${parts.map((p) => `${nl}\t\t\t${p}`).join('')}${nl}\t\t</xplan:${n}>${nl}\t</gml:featureMember>${nl}`; const v = (/** @type {string} */ n, /** @type {string} */ s) => `<xplan:${n}>${s}</xplan:${n}>`; const ref = (/** @type {string} */ n, /** @type {string} */ id) => `<xplan:${n} xlink:href="#${id}"/>`;
      const law = F && six ? '3000' : '1000'; const place = (/** @type {string} */ cls, /** @type {string} */ id, /** @type {number[][]} */ a, /** @type {boolean} */ covers, /** @type {string[]} */ parts, /** @type {string[]} */ texts = []) => x(cls, id, [v('gliederung1', id), ...(four ? [...texts.map((q) => ref('refTextInhalt', q)), v('rechtscharakter', law), ref(`gehoertZu${kind}_Bereich`, 'b')] : [ref('gehoertZuBereich', 'b'), v('rechtscharakter', law), ...texts.map((q) => ref('refTextInhalt', q))]), `<xplan:position>${poly(a)}</xplan:position>`, v('flaechenschluss', String(covers)), ...parts]);
      const text = (/** @type {string} */ id, /** @type {string} */ key, /** @type {string} */ s) => x((six || version < '4.1' ? 'XP' : kind) + '_TextAbschnitt', id, [v('schluessel', key), v('text', s)].concat(version < '4.1' ? [] : v('rechtscharakter', law))); const ids = F ? ['wa', 'gr'] : ['wa', 'ub', 'gr'];
      return `<?xml version="1.0" encoding="UTF-8"?>${nl}<!-- aus einem anderen Programm > unverändert -->${nl}<xplan:XPlanAuszug xmlns:xplan="http://www.xplanung.de/xplangml/${version.replace('.', '/')}" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:eigen="urn:beispiel" gml:id="a">${nl}`
        + `\t<gml:boundedBy><gml:Envelope srsName="${srs}"><gml:lowerCorner>${pt([0, 0])}</gml:lowerCorner><gml:upperCorner>${pt([200, 100])}</gml:upperCorner></gml:Envelope></gml:boundedBy>${nl}`
        + x(kind + '_Plan', 'p', [v('name', 'Am Probeweg &amp; Süd'), v('nummer', '12-3'), '<!-- Hinweis -->', `<xplan:raeumlicherGeltungsbereich>${poly(box(0, 0, 200, 100))}</xplan:raeumlicherGeltungsbereich>`, ref('texte', 't2'), `<xplan:gemeinde><xplan:XP_Gemeinde>${v('ags', '06999001')}${v('gemeindeName', 'Musterstadt')}</xplan:XP_Gemeinde></xplan:gemeinde>`, v('planArt', F ? '1000' : '10001'), v('rechtsstand', '4000'), ref('bereich', 'b')])
        + x(kind + '_Bereich', 'b', [v('nummer', '0'), ...(four ? [ref('gehoertZuPlan', 'p')] : []), ...ids.map((i) => ref(four ? `inhalt${kind[0]}Plan` : 'planinhalt', i)), ...(four ? [] : [ref('gehoertZuPlan', 'p')])])
        + (F ? place('FP_BebauungsFlaeche', 'wa', box(0, 0, 100, 100), true, [v('GRZ', '0.40'), v('allgArtDerBaulNutzung', '1000')], ['t1']) + place('FP_Gruen', 'gr', box(100, 0, 100, 100), true, [])
          : place('BP_BaugebietsTeilFlaeche', 'wa', box(0, 0, 100, 100), true, [v('GFZ', '0.8'), v('GRZ', '0.40'), v('Z', '2'), v('besondereArtDerBaulNutzung', '1200'), v('bauweise', '1000'), '<eigen:notiz art="x"><![CDATA[bleibt < so >]]></eigen:notiz>'], ['t1']) + place('BP_UeberbaubareGrundstuecksFlaeche', 'ub', box(10, 10, 60, 30), false, []) + place('BP_GruenFlaeche', 'gr', box(100, 0, 100, 100), true, []))
        + text('t1', '1.1', 'Gartenbaubetriebe sind nicht zulässig.') + text('t2', '2', 'Niederschlagswasser ist zu versickern.') + `\t<gml:featureMember><eigen:Ding gml:id="z"><eigen:wert>1</eigen:wert></eigen:Ding></gml:featureMember>${nl}</xplan:XPlanAuszug>${nl}<!-- Ende -->`;
    }
    return { E0, N0, G, area, box, make };
  });
})();
