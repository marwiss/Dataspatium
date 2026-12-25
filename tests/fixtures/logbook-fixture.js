// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** A house for the logbook's tests and pictures: products, a hazard, documents and a way to take a wall down. Made-up data only. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/logbook', ['tests/fixtures/ifc'], (fixture) => {
    /** A small house: two walls of one type with their maker, a third wall that holds asbestos, and a door without a type. */
    function ifcText() {
      const made = fixture.ifcText({ walls: 3 });
      const walls = Array.from(made.matchAll(/#(\d+)=\s*IFCWALL(?:STANDARDCASE)?\(/g)).map((m) => m[1]);
      // The fixture's own wall type keeps the third wall only.
      const base = made.replace(/(IFCRELDEFINESBYTYPE\([^(]*\()[^)]*(\),)/, (_m, a, b) => a + '#' + walls[2] + b);
      const g = (n) => '0Loggbok' + String(n).padStart(14, '0');
      const lines = ["#90001=IFCPROPERTYSINGLEVALUE('Manufacturer',$,IFCLABEL('Prov | Tegel AB'),$);", "#90002=IFCPROPERTYSINGLEVALUE('GlobalTradeItemNumber',$,IFCIDENTIFIER('4006381333931'),$);",
        "#90003=IFCDOCUMENTREFERENCE('https://example.invalid/blad.pdf','SDB-1','S\\X2\\00E4\\X0\\kerhetsdatablad tegel',$,$);", "#90004=IFCPROPERTYREFERENCEVALUE('PerformanceCertificate',$,$,#90005);", "#90005=IFCDOCUMENTREFERENCE($,'DoP-7','Intyg 7',$,$);",
        `#90006=IFCPROPERTYSET('${g(1)}',$,'Pset_ManufacturerTypeInformation',$,(#90001,#90002,#90004));`, "#90007=IFCPROPERTYSINGLEVALUE('Demontering',$,IFCLABEL('Skruvad, ring 070-123 45 67'),$);", `#90008=IFCPROPERTYSET('${g(2)}',$,'Prov',$,(#90007));`,
        `#90009=IFCWALLTYPE('${g(3)}',$,'Tegelv\\X2\\00E4\\X0\\gg',$,$,(#90006,#90008),$,$,$,.STANDARD.);`, `#90010=IFCRELDEFINESBYTYPE('${g(4)}',$,$,$,(#${walls[0]},#${walls[1]}),#90009);`, `#90011=IFCRELASSOCIATESDOCUMENT('${g(5)}',$,$,$,(#90009),#90003);`,
        "#90012=IFCPROPERTYSINGLEVALUE('Asbest',$,IFCLABEL('Ja'),$);", `#90013=IFCPROPERTYSET('${g(6)}',$,'Farliga \\X2\\00E4\\X0\\mnen',$,(#90012));`, `#90014=IFCRELDEFINESBYPROPERTIES('${g(7)}',$,$,$,(#${walls[2]}),#90013);`,
        // The day the two walls were put in place, and two documents told by their purpose and by their file's name only.
        "#90015=IFCPROPERTYSINGLEVALUE('InstallationDate',$,IFCDATE('2026-05-03'),$);", `#90016=IFCPROPERTYSET('${g(8)}',$,'Pset_InstallationOccurrence',$,(#90015));`, `#90017=IFCRELDEFINESBYPROPERTIES('${g(9)}',$,$,$,(#${walls[0]},#${walls[1]}),#90016);`,
        "#90018=IFCDOCUMENTINFORMATION('D-9','Blad 9',$,$,'Sk\\X2\\00F6\\X0\\tselanvisning',$,$,$,$,$,$,$,$,$,$,$,$);", `#90019=IFCRELASSOCIATESDOCUMENT('${g(10)}',$,$,$,(#90009),#90018);`,
        "#90020=IFCDOCUMENTREFERENCE('https://example.invalid/EPD_tegel.pdf','D-10','Blad 10',$,$);", `#90021=IFCRELASSOCIATESDOCUMENT('${g(11)}',$,$,$,(#90009),#90020);`];
      return base.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines.join('\n') + '\nENDSEC;' + gap + 'END-ISO');
    }
    /** The logbook's house with a status and a classification on two walls and a name with a phone number on the third. */
    function passportText() {
      const text = ifcText(); const walls = Array.from(text.matchAll(/#(\d+)=\s*IFCWALL(?:STANDARDCASE)?\(/g)).map((m) => m[1]);
      const k = (/** @type {number} */ n) => '0Pass' + String(n).padStart(17, '0');
      const status = (n, wall, value) => [`#${n}=IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('${value}')),$);`, `#${n + 1}=IFCPROPERTYSET('${k(n + 1)}',$,'Pset_WallCommon',$,(#${n}));`, `#${n + 2}=IFCRELDEFINESBYPROPERTIES('${k(n + 2)}',$,$,$,(#${wall}),#${n + 1});`];
      const lines = [...status(95001, walls[0], 'EXISTING'), ...status(95011, walls[1], 'DEMOLISH'), "#95021=IFCCLASSIFICATION($,$,$,'Prov',$,$,$);", "#95022=IFCCLASSIFICATIONREFERENCE($,'V1','Tegel',#95021,$,$);", `#95023=IFCRELASSOCIATESCLASSIFICATION('${k(95023)}',$,$,$,(#${walls[0]}),#95022);`,
        // The density of the concrete, so that a mass can be reckoned.
        ...Array.from(text.matchAll(/#(\d+)=\s*IFCMATERIAL\('Betong'/g)).slice(0, 1).flatMap((m) => ["#95031=IFCPROPERTYSINGLEVALUE('MassDensity',$,IFCMASSDENSITYMEASURE(2400.),$);", `#95032=IFCMATERIALPROPERTIES('Pset_MaterialCommon',$,(#95031),#${m[1]});`])];
      return text.replace(new RegExp(`(#${walls[2]}=\\s*IFCWALL(?:STANDARDCASE)?\\('[^']*',[^,]*,')[^']*'`), "$1Ring 070-123 45 67'").replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines.join('\n') + '\nENDSEC;' + gap + 'END-ISO');
    }
    return { ifcText, passportText };
  });
})();
