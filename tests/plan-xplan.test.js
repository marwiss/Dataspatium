// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/* German Bebauungspläne in XPlanGML (P-2732). The plan is invented; the forms of 4.1, 5.4 and 6.0 follow the standard's schemas. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ring = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map((p) => p.join(' ')).join(' ');
  const E0 = 480000; const N0 = 5524000;
  const poly = (x, y, w, h, srs = 'EPSG:25832') => `<gml:Polygon srsName="${srs}"><gml:exterior><gml:LinearRing><gml:posList>${ring(E0 + x, N0 + y, w, h)}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon>`;
  const line = (pts) => `<gml:LineString srsName="EPSG:25832"><gml:posList>${pts.map(([x, y]) => (E0 + x) + ' ' + (N0 + y)).join(' ')}</gml:posList></gml:LineString>`;
  const m = (xml) => `<gml:featureMember>${xml}</gml:featureMember>`;
  const x = (name, id, inner) => m(`<xplan:${name} gml:id="${id}">${inner}</xplan:${name}>`);
  const v = (name, value, uom) => `<xplan:${name}${uom ? ` uom="${uom}"` : ''}>${value}</xplan:${name}>`;
  const ref = (name, id) => `<xplan:${name} xlink:href="#${id}"/>`;
  const height = (parts) => `<xplan:hoehenangabe><xplan:XP_Hoehenangabe>${parts}</xplan:XP_Hoehenangabe></xplan:hoehenangabe>`;
  const file = (version, members) => `<?xml version="1.0" encoding="UTF-8"?>
<xplan:XPlanAuszug xmlns:xplan="http://www.xplanung.de/xplangml/${version}" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:xlink="http://www.w3.org/1999/xlink" gml:id="auszug">${members}</xplan:XPlanAuszug>`;
  const plan = (extra = '') => x('BP_Plan', 'p', v('name', 'Am Probeweg') + v('nummer', '12-3') + extra + `<xplan:raeumlicherGeltungsbereich>${poly(0, 0, 200, 100)}</xplan:raeumlicherGeltungsbereich><xplan:gemeinde><xplan:XP_Gemeinde>${v('ags', '06999001')}${v('gemeindeName', 'Musterstadt')}</xplan:XP_Gemeinde></xplan:gemeinde>` + v('planArt', '10001') + v('rechtsstand', '4000') + v('satzungsbeschlussDatum', '2024-05-02') + v('inkrafttretensDatum', '2024-06-01') + ref('bereich', 'b'));
  const PLAN6 = file('6/0', plan(v('bezugshoehe', '110', 'm'))
    + x('BP_Bereich', 'b', v('nummer', '0') + `<xplan:versionBauNVO><xplan:XP_GesetzlicheGrundlage>${v('name', 'BauNVO')}${v('datum', '2023-07-03')}</xplan:XP_GesetzlicheGrundlage></xplan:versionBauNVO>`)
    + x('BP_BaugebietsTeilFlaeche', 'wa', v('gliederung1', '1') + height(v('hoehenbezug', '2000') + v('bezugspunkt', '1000') + v('h', '6.5', 'm')) + height(v('hoehenbezug', '1200') + v('bezugspunkt', '2000') + v('h', '122.5', 'm')) + v('rechtscharakter', '1000') + ref('refTextInhalt', 't1') + ref('wirdDargestelltDurch', 'ppo') + `<xplan:position>${poly(0, 0, 100, 100)}</xplan:position>` + v('flaechenschluss', 'true') + v('MaxZahlWohnungen', '2') + v('GFZ', '0.8') + v('GRZ', '0.4') + v('Zmin', '1') + v('Zmax', '2')
      + `<xplan:dachgestaltung><xplan:BP_Dachgestaltung>${v('DNmin', '30', 'grad')}${v('DNmax', '45', 'grad')}${v('dachform', '3100')}</xplan:BP_Dachgestaltung></xplan:dachgestaltung><xplan:dachgestaltung><xplan:BP_Dachgestaltung>${v('DN', '5', 'grad')}${v('dachform', '1000')}</xplan:BP_Dachgestaltung></xplan:dachgestaltung>`
      + v('besondereArtDerBaulNutzung', '1200') + v('bauweise', '1000') + v('bebauungsArt', '4000'))
    + x('BP_UeberbaubareGrundstuecksFlaeche', 'ub', v('rechtscharakter', '1000') + `<xplan:position>${poly(10, 10, 60, 30)}</xplan:position>` + v('flaechenschluss', 'false') + height(v('hoehenbezug', '3000') + v('bezugspunkt', '6000') + v('hZwingend', '9', 'm')) + v('Zzwingend', '2'))
    + x('BP_BauLinie', 'bl', v('rechtscharakter', '1000') + `<xplan:position>${line([[10, 10], [70, 10]])}</xplan:position>`)
    + x('BP_GruenFlaeche', 'gr', v('rechtscharakter', '1000') + `<xplan:position>${poly(100, 0, 60, 100)}</xplan:position>` + v('flaechenschluss', 'true') + `<xplan:zweckbestimmung><xplan:BP_KomplexeZweckbestGruen>${v('allgemein', '1600')}</xplan:BP_KomplexeZweckbestGruen></xplan:zweckbestimmung>`)
    + x('SO_Strassenverkehr', 'st', v('rechtscharakter', '1000') + `<xplan:position>${poly(160, 0, 40, 100)}</xplan:position>` + v('flaechenschluss', 'true'))
    + x('BP_KennzeichnungsFlaeche', 'ke', v('rechtscharakter', '7000') + `<xplan:position>${poly(0, 0, 20, 20)}</xplan:position>` + v('flaechenschluss', 'false') + v('zweckbestimmung', '4000'))
    + x('SO_Denkmalschutzrecht', 'dm', `<xplan:position>${poly(80, 80, 10, 10)}</xplan:position>` + v('artDerFestlegung', '1100'))
    + x('BP_TextAbschnitt', 't1', v('schluessel', '1.1') + v('text', 'Gartenbaubetriebe sind nicht zulässig.') + v('rechtscharakter', '1000'))
    + x('BP_TextAbschnitt', 't2', v('schluessel', '2') + v('text', 'Niederschlagswasser ist zu versickern.') + v('rechtscharakter', '6000'))
    + x('XP_PPO', 'ppo', `<xplan:position><gml:Point srsName="EPSG:25832"><gml:pos>${E0 + 50} ${N0 + 50}</gml:pos></gml:Point></xplan:position>`));
  const as = (text, name = 'plan.gml') => new File([text], name, { type: '' });
  const readOf = async (text) => { await D.ensure(['plan', 'import']); return D.require('io/importers/detaljplan').read(as(text)); };
  const rowsBy = (rows) => Object.fromEntries(rows.map((r) => [r.objektid, r]));

  test('plan-xplan: a Bebauungsplan of XPlanung 6.0 becomes a plan with one row per Festsetzung (P-2732)', async (assert) => {
    const got = await readOf(PLAN6); const by = rowsBy(got.rows); const p = got.plan;
    assert.equal(got.format, 'bebauungsplan-xplan');
    assert.deepEqual([p.land, p.namn, p.beteckning, p.kommun, p.kommunkod, p.status, p.typ, p.datumLagakraft, p.datumAntagande, p.crs, p.xplan, p.bauNVO], ['DE', 'Am Probeweg', '12-3', 'Musterstadt', '06999001', 'In Kraft getreten', 'Qualifizierter Bebauungsplan', '2024-06-01', '2024-05-02', 'EPSG:25832', '6.0', '2023-07-03']);
    assert.equal(p.hojdsystem, 'EPSG:7837');
    assert.deepEqual([by.wa.objekttyp, by.wa.beteckning, by.wa.formulering, by.wa.kategori, by.wa.farg], ['anvandning', 'WA 1', 'Allgemeines Wohngebiet', 'Art der baulichen Nutzung', 'Röd']);
    assert.deepEqual([by['wa:GRZ'].varde, by['wa:GRZ'].vardetyp, by['wa:GRZ'].formulering], ['0.4', 'höchstens', 'Grundflächenzahl (GRZ) höchstens 0,4']);
    assert.equal(by['wa:Zmax'].formulering, 'Zahl der Vollgeschosse (Z) mindestens 1 und höchstens 2'); assert.equal(by['wa:Zmax'].beteckning, 'I–II'); assert.equal(JSON.parse(by['wa:Zmax'].egenskaper).min, 1);
    assert.equal(by['ub:Zzwingend'].beteckning, '(II)'); assert.equal(by['ub:Zzwingend'].vardetyp, 'zwingend');
    assert.equal(by['wa:MaxZahlWohnungen'].varde, '2'); assert.deepEqual([by['wa:bauweise'].beteckning, by['wa:bebauungsArt'].beteckning], ['o', 'ED']);
    assert.equal(by['wa:dach1:neigung'].formulering, 'Dachneigung mindestens 30° und höchstens 45° bei Satteldach'); assert.equal(by['wa:dach2:neigung'].formulering, 'Dachneigung höchstens 5° bei Flachdach');
    assert.deepEqual([by.ub.objekttyp, by.bl.formulering, by.gr.objekttyp, by.gr.formulering, by.st.objekttyp, by.st.kategori], ['egenskap', 'Baulinie', 'anvandning', 'Grünfläche: Spielplatz', 'anvandning', 'Verkehrsflächen']);
    assert.ok(!by.ppo && !by.b, 'what is only for the drawing is no provision');
    const lon = JSON.parse(by.wa.geometri).coordinates[0][0]; assert.ok(Math.abs(lon[0] - 8.72) < 0.02 && Math.abs(lon[1] - 49.87) < 0.02, lon.join());
    return got.rows.length + ' rows';
  });

  test('plan-xplan: a height keeps what it is measured to, from where and in which system, and only a top bounds a building (P-2732)', async (assert) => {
    await D.ensure(['plan', 'import', 'visualisera']); const heightOf = D.require('data/plan-xplan').heightOf;
    const by = rowsBy((await readOf(PLAN6)).rows);
    assert.equal(by['wa:hoehe1'].formulering, 'Traufhöhe höchstens 6,5 m über Geländeoberkante'); assert.deepEqual(heightOf(by['wa:hoehe1']), { height: null, absolute: null }, 'the eaves are not the top');
    assert.equal(by['wa:hoehe2'].formulering, 'Firsthöhe höchstens 122,5 m ü. NHN (DHHN2016)'); assert.deepEqual(heightOf(by['wa:hoehe2']), { height: null, absolute: 122.5 });
    assert.equal(by['ub:hoehe1'].formulering, 'Gebäudehöhe zwingend 9 m über der Bezugshöhe des Plans'); assert.deepEqual(heightOf(by['ub:hoehe1']), { height: null, absolute: 119 }, 'from the plan\'s own reference height');
    assert.deepEqual(D.require('viz/plan-3d').heightOf(by['wa:hoehe2']), { height: null, absolute: 122.5 });
    // Version 5.4 calls the same code only NHN, which is no levelling network; a height with no point of reference bounds no building.
    const area = (h) => x('BP_BaugebietsTeilFlaeche', 'a', h + v('rechtscharakter', '1000') + `<xplan:position>${poly(0, 0, 50, 50)}</xplan:position>` + v('flaechenschluss', 'true') + v('besondereArtDerBaulNutzung', '1700') + v('dachform', '1000') + v('DNZwingend', '3', 'grad'));
    const old = await readOf(file('5/4', plan() + area(height(v('hoehenbezug', '1000') + v('bezugspunkt', '3000') + v('h', '130', 'm')) + height(v('hoehenbezug', '1000') + v('h', '104', 'm')) + height(v('hoehenbezug', '2000') + v('bezugspunkt', '5000') + v('hMin', '4', 'm') + v('hMax', '12', 'm')))));
    const o = rowsBy(old.rows);
    assert.equal(old.plan.hojdsystem, undefined); assert.equal(o['a:hoehe1'].formulering, 'Oberkante höchstens 130 m ü. NHN');
    assert.equal(o['a:hoehe2'].formulering, 'Höhenangabe 104 m ü. NHN'); assert.deepEqual(heightOf(o['a:hoehe2']), { height: null, absolute: null });
    assert.equal(o['a:hoehe3'].formulering, 'Höhe baulicher Anlagen 4 bis 12 m über Geländeoberkante'); assert.deepEqual(heightOf(o['a:hoehe3']), { height: 12, absolute: null });
    assert.equal(o['a:dach'].formulering, 'Dachform: Flachdach'); assert.equal(o['a:dach:neigung'].vardetyp, 'zwingend');
    return 'ok';
  });

  test('plan-xplan: on the map the plan\'s designations are written as they are, no index of the app\'s own and each value beside its word (P-2737)', async (assert) => {
    const pg = D.require('data/plan-geometry'); const area = (id, more) => x('BP_BaugebietsTeilFlaeche', id, v('rechtscharakter', '1000') + `<xplan:position>${poly(id === 'a' ? 0 : 60, 0, 50, 50)}</xplan:position>` + v('flaechenschluss', 'true') + v('GFZ', '0.8') + v('GRZ', '0.4') + v('Z', '2') + v('besondereArtDerBaulNutzung', '1200') + v('bauweise', '1000') + more);
    const { rows } = await readOf(file('6/0', plan() + area('a', '') + area('b', v('nutzungText', 'nur Wohngebäude'))));
    const blocks = pg.labelBlocks(pg.featuresOf(rows, (p) => D.require('data/geo').wgs84ToSweref(p[0], p[1])).areas).map((b) => b.block).filter((b) => b.big);
    assert.equal(blocks.length, 2); for (const b of blocks) assert.ok(b.big === 'WA' && ['GRZ 0,4', 'GFZ 0,8', 'II', 'o'].every((w) => b.rows.some((r) => r.split('  ').includes(w))) && b.rows.every((r) => r.split('  ').length <= 2), JSON.stringify(b));
    return JSON.stringify(blocks[0]);
  });

  test('plan-xplan: what does not bind stands apart, by the codes of the file\'s own version, and texts lie where they hold (P-2732)', async (assert) => {
    const by = rowsBy((await readOf(PLAN6)).rows);
    assert.deepEqual([by.ke.objekttyp, by.ke.kategori, by.ke.formulering], ['administrativ', 'Kennzeichnungen', 'Kennzeichnung: Boden mit umweltgefährdenden Stoffen belastet']);
    assert.deepEqual([by.dm.objekttyp, by.dm.kategori, by.dm.underkategori], ['administrativ', 'Ohne Angabe des Rechtscharakters', 'Stadterhaltung und Denkmalschutz']);
    assert.deepEqual([by.t1.beteckning, by.t1.kategori, JSON.parse(by.t1.geometri).type], ['1.1', 'Textliche Festsetzungen', 'MultiPolygon']);
    assert.deepEqual([by.t2.kategori, by.t2.geometri, JSON.parse(by.t2.egenskaper).geltungsbereich], ['Hinweise', null, 'Plan']);
    // 3000 was a Hinweis and 5000 a Kennzeichnung before 6.0; 5000 is a landscape plan's Festsetzung from it.
    const one = (version, c) => file(version, plan() + x('BP_KennzeichnungsFlaeche', 'k', v('rechtscharakter', c) + `<xplan:position>${poly(0, 0, 20, 20)}</xplan:position>`));
    const kind = async (version, c) => rowsBy((await readOf(one(version, c))).rows).k.kategori;
    assert.deepEqual([await kind('4/1', '3000'), await kind('5/4', '5000'), await kind('6/0', '7000'), await kind('6/0', '5000')], ['Hinweise', 'Kennzeichnungen', 'Kennzeichnungen', 'Ohne Angabe des Rechtscharakters']);
    return 'ok';
  });

  test('plan-xplan: version 6.1, arcs, a system named only on the whole, and a class of its own that is not known (P-2732)', async (assert) => {
    // Half a circle of radius 10 on a square of 20, through an arc and a chain of curves; the system stands only on the plan's envelope.
    const at = (px, py) => (E0 + px) + ' ' + (N0 + py);
    const round = `<gml:Polygon><gml:exterior><gml:Ring><gml:curveMember><gml:CompositeCurve><gml:curveMember><gml:LineString><gml:posList>${at(0, 20)} ${at(0, 0)} ${at(20, 0)} ${at(20, 20)}</gml:posList></gml:LineString></gml:curveMember><gml:curveMember><gml:Curve><gml:segments><gml:Arc><gml:posList>${at(20, 20)} ${at(10, 30)} ${at(0, 20)}</gml:posList></gml:Arc></gml:segments></gml:Curve></gml:curveMember></gml:CompositeCurve></gml:curveMember></gml:Ring></gml:exterior></gml:Polygon>`;
    const bare = (s) => s.replace(/ srsName="[^"]*"/g, '');
    const envelope = `<gml:boundedBy><gml:Envelope srsName="http://www.opengis.net/def/crs/EPSG/0/25832"><gml:lowerCorner>${at(0, 0)}</gml:lowerCorner><gml:upperCorner>${at(200, 100)}</gml:upperCorner></gml:Envelope></gml:boundedBy>`;
    const got = await readOf(file('6/1', envelope + bare(plan()) + x('BP_UeberbaubareGrundstuecksFlaeche', 'r', v('rechtscharakter', '1000') + `<xplan:position>${round}</xplan:position>` + v('GRZ', '0.3')) + x('BP_NeueKlasse', 'n', v('rechtscharakter', '1000') + `<xplan:position>${bare(poly(0, 0, 5, 5))}</xplan:position>`)));
    const by = rowsBy(got.rows); assert.deepEqual([got.plan.xplan, got.plan.crs, by['r:GRZ'].varde], ['6.1', 'EPSG:25832', '0.3']);
    const pts = JSON.parse(by.r.geometri).coordinates[0].map((q) => D.require('data/geo').tmFromWgs84(q[0], q[1], { lon0: 9, k0: 0.9996, falseE: 500000, falseN: 0 }));
    let area = 0; for (let n = 1; n < pts.length; n += 1) area += (pts[n - 1][0] * pts[n][1] - pts[n][0] * pts[n - 1][1]) / 2;
    assert.ok(Math.abs(Math.abs(area) - (400 + Math.PI * 50)) < 3, String(area));
    assert.ok(/Neue ?Klasse/i.test(by.n.formulering), by.n.formulering);
    return by.n.formulering + ' ' + area;
  });

  test('plan-xplan: the file is imported as a plan and the plans of the standard that the app does not read are left to the GML reader (P-2732)', async (assert) => {
    await D.ensure(['plan', 'import', 'kontrollera']); const importer = D.require('io/import'); const made = [];
    try {
      const f = as(PLAN6, 'probeweg.gml'); const seen = await importer.preview(f, {}); assert.equal(seen.importer, 'detaljplan'); assert.equal(seen.planFormat, 'bebauungsplan-xplan');
      const meta = await importer.run(f, {}, null, null); made.push(meta);
      assert.deepEqual([meta.kind, meta.name, meta.plan.land], ['plan', 'Am Probeweg', 'DE']);
      const legend = D.require('data/plan-legend').sections({ rows: (await readOf(PLAN6)).rows, info: meta.plan });
      assert.equal(legend.title, 'Festsetzungen'); assert.ok(legend.parts.some((s) => s.sub === 'Grünflächen') && legend.parts.some((s) => s.id === 'admin'), JSON.stringify(legend.parts.map((s) => [s.id, s.sub])));
      const volumes = await D.require('data/plan-volumes').volumesOf(meta.id, { groundAt: () => 110 });
      assert.deepEqual([volumes.zone, volumes.system, volumes.volumes.map((o) => Math.round(o.height * 10) / 10).sort((p, q) => p - q)], [25832, 'DHHN2016', [9, 12.5]]);
      const ifc = D.require('data/plan-volumes').ifcText(volumes); assert.ok(/IFCPROJECTEDCRS\('EPSG:25832','ETRS89 \/ UTM 32N',\$,'DHHN2016'/.test(ifc));
    } finally { for (const d of made) await D.require('data/datasets').remove(d.id); }
    const sniff = D.require('data/plan-xplan').sniff; const head = '<xplan:XPlanAuszug xmlns:xplan="http://www.xplanung.de/xplangml/5/4">';
    assert.ok(sniff(PLAN6) && sniff(head) && !sniff(head + '<xplan:RP_Plan gml:id="f">') && !sniff('<gml:FeatureCollection>'));
    const told = await readOf(file('6/0', x('BP_BauLinie', 'l', `<xplan:position>${line([[0, 0], [5, 5]])}</xplan:position>`))).then(() => '', (err) => err.message);
    assert.ok(/BP_Plan/.test(told), told);
    // The surveying authorities' own name for the system, easting first, with a height system after it.
    const info = D.require('io/importers/gml').srsInfo('urn:adv:crs:ETRS89_UTM33*DE_DHHN2016_NH'); assert.deepEqual([info.code, info.yx], [25833, false]);
    return 'ok';
  });
})();
