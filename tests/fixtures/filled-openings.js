// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A wall of a house being converted (P-2546), as IFC holds it: 6 m long, 0.3 m thick and 3 m high, standing already, with two openings of a
 * square metre and two fillings in each. In the first a window is demolished and the hole bricked up: the window DEMOLISH and an IfcWall NEW.
 * In the second a window is put in where the wall was whole: the window NEW, and the piece of wall that is taken out an IfcWall DEMOLISH.
 * Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/filled-openings', ['tests/fixtures/small-ifc'], (small) => {
    /** @returns {{file: File, ids: Record<string, number>}} */
    function make() {
      const s = small.start({ name: 'ombyggnad.ifc' }); const ids = /** @type {Record<string, number>} */ ({});
      const status = (id, set, value) => s.add(`IFCRELDEFINESBYPROPERTIES('${s.G()}',$,$,$,(#${id}),#${s.add(`IFCPROPERTYSET('${s.G()}',$,'${set}',$,(#${s.add(`IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('${value}')),$)`)}${set === 'Pset_WallCommon' ? `,#${s.add("IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.T.),$)")},#${s.add("IFCPROPERTYSINGLEVALUE('ThermalTransmittance',$,IFCTHERMALTRANSMITTANCEMEASURE(0.5),$)")}` : ''}))`)})`);
      const wall = (name, x, z, dx, dz, value) => { const w = ids[name] = s.add(`IFCWALL('${s.G()}',$,'${name}',$,$,#${s.place(x, 0, z)},#${s.box(dx, 0.3, dz)},$,.SOLIDWALL.)`); status(w, 'Pset_WallCommon', value); s.quantities([w], 'Qto_WallBaseQuantities', dx > 1 ? { NetVolume: ['VOLUME', 4.8], NetSideArea: ['AREA', 16] } : { NetVolume: ['VOLUME', 0.3], NetSideArea: ['AREA', 1] }); return w; };
      const host = wall('Vagg', 0, 0, 6, 3, 'EXISTING');
      for (const [name, x, window, piece, value] of /** @type {any[]} */ ([['Igen', -1.5, 'DEMOLISH', 'NEW', 'DEMOLISH'], ['Hal', 1.5, 'NEW', 'DEMOLISH', 'NEW']])) {
        const o = ids['Oppning ' + name] = s.add(`IFCOPENINGELEMENT('${s.G()}',$,'Oppning ${name}',$,$,#${s.place(x, 0, 1)},#${s.box(1, 0.5, 1)},$,.OPENING.)`); status(o, 'Pset_OpeningElementCommon', value);
        const f = ids['Fonster ' + name] = s.add(`IFCWINDOW('${s.G()}',$,'Fonster ${name}',$,$,#${s.place(x, 0, 1)},#${s.box(1, 0.1, 1)},$,1.,1.,.WINDOW.,$,$)`); status(f, 'Pset_WindowCommon', window);
        s.properties([f], 'Pset_Prov', { X: "IFCLABEL('x')" });
        const w = wall('Bit ' + name, x, 1, 1, 1, piece);
        s.add(`IFCRELVOIDSELEMENT('${s.G()}',$,$,$,#${host},#${o})`);
        for (const x2 of [f, w]) s.add(`IFCRELFILLSELEMENT('${s.G()}',$,$,$,#${o},#${x2})`);
      }
      const all = ['Vagg', 'Fonster Igen', 'Bit Igen', 'Fonster Hal', 'Bit Hal'].map((n) => ids[n]);
      s.contain(s.storeys[0], all); s.add(`IFCRELASSOCIATESMATERIAL('${s.G()}',$,$,$,${s.list([ids.Vagg, ids['Bit Igen'], ids['Bit Hal']])},#${s.add("IFCMATERIAL('Tegel',$,'brick')")})`);
      return { file: s.file(), ids };
    }
    return { make };
  });
})();
