// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A made-up road as a LandXML 1.2 file (P-1090): 200 m straight, a clothoid of 60 m to a bend to the left with the radius 300 m and
 * half a radian, a clothoid out and 100 m straight, 570 m in all. Its points come from the clothoid's power series, not from the app's
 * own reckoning. The stations begin at 1200 and jump from 1400 to 2000, and the profile has each of LandXML's vertical curves.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/landxml-road', [], () => {
    const E0 = 674012.5; const N0 = 6580020; const HEADING = 0.3; const R = 300; const L = 60; const TURN = 0.5;
    /** A clothoid from straight to R after L metres: how far on and how far aside it ends. */
    function clothoid() {
      const tau = L / (2 * R); let x = 0; let y = 0; let term = 1;
      for (let n = 0; n < 12; n++) { const share = L * term / (2 * n + 1); const s = Math.floor(n / 2) % 2 ? -1 : 1; if (n % 2) y += s * share; else x += s * share; term *= tau / (n + 1); }
      return { x, y, tau };
    }
    /** The road's points, [east, north], in their order: where it begins, the ends of its parts, and the bend's centre and the tangents' points. */
    function points() {
      const c = clothoid(); const go = (p, h, on, left = 0) => [p[0] + Math.cos(h) * on - Math.sin(h) * left, p[1] + Math.sin(h) * on + Math.cos(h) * left];
      const h1 = HEADING + c.tau; const h2 = h1 + TURN; const h3 = h2 + c.tau;
      const a = [E0, N0]; const b = go(a, HEADING, 200); const s = go(b, HEADING, c.x, c.y); const centre = go(s, h1, 0, R); const e = go(centre, h2, 0, -R); const f = go(e, h3, c.x, -c.y); const g = go(f, h3, 100);
      return { a, b, s, centre, e, f, g, pi1: go(b, HEADING, c.x - c.y / Math.tan(c.tau)), pi2: go(e, h2, c.y / Math.sin(c.tau)), end: h3 };
    }
    const PROFILE = '<ProfAlign name="Projekterad"><PVI>1200 50</PVI><ParaCurve length="80">1350 53</ParaCurve><UnsymParaCurve lengthIn="40" lengthOut="60">1500 51.5</UnsymParaCurve><CircCurve length="75" radius="5000">1650 53</CircCurve><PVI>1770 52.4</PVI></ProfAlign><ProfSurf name="Mark"><PntList2D>1200 49 1770 51</PntList2D></ProfSurf>';
    /**
     * The file. @param {{crs?: string, name?: string, line?: string, profile?: string, more?: string, unit?: string}} [o] crs: the element, line: what
     * stands after the last segment in plan, more: after the profile
     */
    function text(o = {}) {
      const p = points(); const at = (tag, q) => `<${tag}>${q[1].toFixed(6)} ${q[0].toFixed(6)}</${tag}>`;
      const plan = `<Line><Start pntRef="A"/>${at('End', p.b)}</Line><Spiral length="60" radiusStart="INF" radiusEnd="300" rot="ccw" spiType="clothoid">${at('Start', p.b)}${at('PI', p.pi1)}${at('End', p.s)}</Spiral>`
        + `<Curve rot="ccw" radius="300">${at('Start', p.s)}${at('Center', p.centre)}${at('End', p.e)}</Curve><Spiral length="60" radiusStart="300" radiusEnd="INF" rot="ccw" spiType="clothoid">${at('Start', p.e)}${at('PI', p.pi2)}${at('End', p.f)}</Spiral><Line>${at('Start', p.f)}${at('End', p.g)}</Line>${o.line || ''}`;
      return `<?xml version="1.0" encoding="UTF-8"?>
<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2" date="2026-12-01" time="12:00:00">
<Units><Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars"/></Units>
${o.crs === undefined ? '<CoordinateSystem epsgCode="3006" name="SWEREF 99 TM" verticalDatum="RH 2000"/>' : o.crs}
<CgPoints>${at('CgPoint', p.a).replace('<CgPoint>', '<CgPoint name="A">')}</CgPoints>
<Alignments><Alignment name="${o.name || 'Kvarnvägen'}" length="570" staStart="1200" desc="Påhittad väg"><CoordGeom>${plan}</CoordGeom><StaEquation staAhead="2000" staBack="1400" staInternal="1400" staIncrement="increasing"/>
<Profile>${o.profile === undefined ? PROFILE : o.profile}</Profile><CrossSects><CrossSect sta="1200"/><CrossSect sta="1220"/></CrossSects></Alignment>${o.more || ''}</Alignments>
</LandXML>`;
    }
    return { text, points, E0, N0, HEADING };
  });
})();
