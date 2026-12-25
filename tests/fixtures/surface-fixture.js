// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A small IFC4 file made for the tests of pictures and colours on surfaces: eight upright or lying squares of 2 × 2 m, 5 m apart
 * along x, each an IfcBuildingElementProxy named after what it shows: a PNG in the file (IfcBlobTexture), pixels in the file
 * (IfcPixelTexture), a picture beside the file (IfcImageTexture), a generator (IfcTextureCoordinateGenerator), a colour map on
 * triangles, one on polygons, a styled face of a B-rep and a shared shape with a colour map; with `polygon` a ninth in IFC 4.3, two
 * polygons with a picture (IfcIndexedPolygonalTextureMap), even on the first and uneven on the second.
 */
(function (root) {
  'use strict';
  const D = root.Dataspatium;
  /** A PNG of 2 × 2 pixels, red, green, blue and white, row by row. */
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFElEQVR4nGP4z8DAAMIM/////w8AH+4F+7C4l8kAAAAASUVORK5CYII=';
  /** @param {{url?: string, pad?: number, polygon?: boolean}} [options] url: the address of the third square's picture; pad: bytes after the first's PNG; polygon: the ninth too @returns {string} */
  function ifc(options = {}) {
    const lines = []; let n = 100;
    const add = (text) => { n++; lines.push(`#${n}=${text};`); return n; };
    const guid = (k) => '0SurfaceFixture' + String(k).padStart(7, '0');
    const product = (k, name, item, type) => {
      const p = add(`IFCCARTESIANPOINT((${k * 5}.,0.,0.))`); const a = add(`IFCAXIS2PLACEMENT3D(#${p},$,$)`); const l = add(`IFCLOCALPLACEMENT(#12,#${a})`);
      const r = add(`IFCSHAPEREPRESENTATION(#9,'Body','${type}',(#${item}))`); const s = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${r}))`);
      return add(`IFCBUILDINGELEMENTPROXY('${guid(k)}',$,'${name}',$,$,#${l},#${s},$,$)`);
    };
    const square = () => { const p = add('IFCCARTESIANPOINTLIST3D(((0.,0.,0.),(2.,0.,0.),(2.,0.,2.),(0.,0.,2.)))'); return add(`IFCTRIANGULATEDFACESET(#${p},$,.F.,((1,2,3),(1,3,4)),$)`); };
    const styled = (item, texture) => {
      const c = add('IFCCOLOURRGB($,0.2,0.4,0.6)'); const sh = add(`IFCSURFACESTYLESHADING(#${c},$)`);
      const t = texture ? add(`IFCSURFACESTYLEWITHTEXTURES((#${texture}))`) : 0;
      const st = add(`IFCSURFACESTYLE('S',.BOTH.,(#${sh}${t ? `,#${t}` : ''}))`); add(`IFCSTYLEDITEM(#${item},(#${st}),$)`);
    };
    const pictured = (k, name, texture) => {
      const item = square(); styled(item, texture);
      const v = add('IFCTEXTUREVERTEXLIST(((0.,0.),(1.,0.),(1.,1.),(0.,1.)))'); add(`IFCINDEXEDTRIANGLETEXTUREMAP((#${texture}),#${item},#${v},((1,2,3),(1,3,4)))`);
      return product(k, name, item, 'Tessellation');
    };
    const hex = Array.from(atob(PNG), (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').toUpperCase();
    const ids = [];
    ids.push(pictured(1, 'Blob', add(`IFCBLOBTEXTURE(.F.,.F.,$,$,$,'PNG',"0${hex}${'00'.repeat(options.pad || 0)}")`)));
    ids.push(pictured(2, 'Pixels', add('IFCPIXELTEXTURE(.T.,.T.,$,$,$,2,2,3,("0FF0000","000FF00","00000FF","0FFFFFF"))')));
    ids.push(pictured(3, 'Image', add(`IFCIMAGETEXTURE(.T.,.T.,$,$,$,'${options.url || 'textures/brick%20wall.png'}')`)));
    { const item = square(); const t = add(`IFCBLOBTEXTURE(.T.,.T.,$,$,$,'PNG',"0${hex}")`); add(`IFCTEXTURECOORDINATEGENERATOR((#${t}),'COORD',$)`); styled(item, t); ids.push(product(4, 'Generated', item, 'Tessellation')); }
    const colours = () => add('IFCCOLOURRGBLIST(((1.,0.,0.),(0.,0.,1.)))');
    { const item = square(); styled(item, 0); add(`IFCINDEXEDCOLOURMAP(#${item},0.5,#${colours()},(1,2))`); ids.push(product(5, 'Colour map', item, 'Tessellation')); }
    {
      const p = add('IFCCARTESIANPOINTLIST3D(((0.,0.,0.),(2.,0.,0.),(2.,0.,2.),(0.,0.,2.),(2.,2.,0.),(2.,2.,2.)))');
      const a = add('IFCINDEXEDPOLYGONALFACE((1,2,3,4))'); const b = add('IFCINDEXEDPOLYGONALFACE((2,5,6,3))'); const item = add(`IFCPOLYGONALFACESET(#${p},.F.,(#${a},#${b}),$)`);
      add(`IFCINDEXEDCOLOURMAP(#${item},$,#${colours()},(1,2))`); ids.push(product(6, 'Polygons', item, 'Tessellation'));
    }
    {
      const P = [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0], [0, 0, 2], [2, 0, 2], [2, 2, 2], [0, 2, 2]].map((q) => add(`IFCCARTESIANPOINT((${q.map((x) => x + '.').join(',')}))`));
      const F = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].map((q) => { const l = add(`IFCPOLYLOOP((${q.map((x) => '#' + P[x]).join(',')}))`); const o = add(`IFCFACEOUTERBOUND(#${l},.T.)`); return add(`IFCFACE((#${o}))`); });
      const shell = add(`IFCCLOSEDSHELL((${F.map((x) => '#' + x).join(',')}))`); const item = add(`IFCFACETEDBREP(#${shell})`); styled(item, 0);
      const c = add('IFCCOLOURRGB($,1.,0.,0.)'); const sh = add(`IFCSURFACESTYLESHADING(#${c},$)`); const st = add(`IFCSURFACESTYLE('Red',.BOTH.,(#${sh}))`); add(`IFCSTYLEDITEM(#${F[1]},(#${st}),$)`);
      ids.push(product(7, 'Brep', item, 'Brep'));
    }
    {
      const item = square(); add(`IFCINDEXEDCOLOURMAP(#${item},$,#${colours()},(1,2))`); const r = add(`IFCSHAPEREPRESENTATION(#9,'Body','Tessellation',(#${item}))`); const m = add(`IFCREPRESENTATIONMAP(#11,#${r})`);
      const o = add('IFCCARTESIANPOINT((0.,0.,0.))'); const t = add(`IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#${o},$,$)`); ids.push(product(8, 'Shared', add(`IFCMAPPEDITEM(#${m},#${t})`), 'MappedRepresentation'));
    }
    if (options.polygon) {
      const p = add('IFCCARTESIANPOINTLIST3D(((0.,0.,0.),(2.,0.,0.),(2.,0.,2.),(0.,0.,2.),(2.,2.,0.),(2.,2.,2.)))');
      const a = add('IFCINDEXEDPOLYGONALFACE((1,2,3,4))'); const b = add('IFCINDEXEDPOLYGONALFACE((2,5,6,3))'); const item = add(`IFCPOLYGONALFACESET(#${p},.F.,(#${a},#${b}),$)`);
      const x = add(`IFCBLOBTEXTURE(.T.,.T.,$,$,$,'PNG',"0${hex}")`); styled(item, x); const v = add('IFCTEXTUREVERTEXLIST(((0.,0.),(1.,0.),(1.,1.),(0.,1.),(0.5,1.)))');
      const i = add(`IFCTEXTURECOORDINATEINDICES((1,2,3,4),#${a})`); const j = add(`IFCTEXTURECOORDINATEINDICES((1,2,5,4),#${b})`); add(`IFCINDEXEDPOLYGONALTEXTUREMAP((#${x}),#${item},#${v},(#${i},#${j}))`);
      ids.push(product(9, 'Polygon picture', item, 'Tessellation'));
    }
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('surfaces.ifc','2026-12-23T00:00:00',(''),(''),'','','');", `FILE_SCHEMA(('${options.polygon ? 'IFC4X3_ADD2' : 'IFC4'}'));`, 'ENDSEC;', 'DATA;',
      '#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#2=IFCUNITASSIGNMENT((#1));', '#7=IFCCARTESIANPOINT((0.,0.,0.));', '#11=IFCAXIS2PLACEMENT3D(#7,$,$);',
      "#8=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#11,$);", "#9=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#8,$,.MODEL_VIEW.,$);",
      `#10=IFCPROJECT('${guid(0)}',$,'Surfaces',$,$,$,$,(#8),#2);`, '#12=IFCLOCALPLACEMENT($,#11);', `#13=IFCSITE('${guid(90)}',$,'Site',$,$,#12,$,$,.ELEMENT.,$,$,$,$,$);`, `#14=IFCRELAGGREGATES('${guid(91)}',$,$,$,#10,(#13));`,
      ...lines, `#${n + 1}=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(92)}',$,$,$,(${ids.map((x) => '#' + x).join(',')}),#13);`, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
  }
  /**
   * The same in IFC2X3: a box whose front has a picture, laid by an IfcAnnotationSurface with an IfcTextureMap in a representation of
   * its own. @param {string} [url] the address of a picture beside the file; else its pixels are in the file @returns {string}
   */
  function old(url) {
    const P = [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0], [0, 0, 2], [2, 0, 2], [2, 2, 2], [0, 2, 2]];
    const F = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    const refs = (list) => '(' + list.map((x) => '#' + x).join(',') + ')';
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('old.ifc','2026-12-23T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC2X3'));", 'ENDSEC;', 'DATA;',
      '#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#2=IFCUNITASSIGNMENT((#1));', '#7=IFCCARTESIANPOINT((0.,0.,0.));', '#11=IFCAXIS2PLACEMENT3D(#7,$,$);', "#8=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#11,$);",
      "#3=IFCPERSON($,$,'',$,$,$,$,$);", "#4=IFCORGANIZATION($,'',$,$,$);", '#5=IFCPERSONANDORGANIZATION(#3,#4,$);', "#6=IFCAPPLICATION(#4,'','','');", '#13=IFCOWNERHISTORY(#5,#6,$,.ADDED.,$,$,$,0);',
      "#10=IFCPROJECT('0SurfaceFixture0000600',#13,'Old',$,$,$,$,(#8),#2);", '#12=IFCLOCALPLACEMENT($,#11);', "#14=IFCSITE('0SurfaceFixture0000601',#13,'Site',$,$,#12,$,$,.ELEMENT.,$,$,$,$,$);", "#15=IFCRELAGGREGATES('0SurfaceFixture0000602',#13,$,$,#10,(#14));",
      ...P.map((p, i) => `#${20 + i}=IFCCARTESIANPOINT((${p.map((x) => x + '.').join(',')}));`),
      ...F.flatMap((q, i) => [`#${30 + i}=IFCPOLYLOOP(${refs(q.map((x) => 20 + x))});`, `#${40 + i}=IFCFACEOUTERBOUND(#${30 + i},.T.);`, `#${50 + i}=IFCFACE((#${40 + i}));`]),
      `#60=IFCCLOSEDSHELL(${refs([50, 51, 52, 53, 54, 55])});`, '#61=IFCFACETEDBREP(#60);', "#62=IFCSHAPEREPRESENTATION(#8,'Body','Brep',(#61));",
      ...[[0, 0], [1, 0], [1, 1], [0, 1]].map((c, i) => `#${70 + i}=IFCTEXTUREVERTEX((${c[0]}.,${c[1]}.));`), '#74=IFCVERTEXBASEDTEXTUREMAP((#70,#71,#72,#73),(#20,#21,#25,#24));', '#75=IFCTEXTUREMAP((#74));', '#76=IFCANNOTATIONSURFACE(#61,#75);',
      "#77=IFCSHAPEREPRESENTATION(#8,'Surface','GeometricSet',(#76));", "#79=IFCBLOBTEXTURE(.T.,.T.,.BUMP.,$,'PNG',.T.);",
      url ? `#80=IFCIMAGETEXTURE(.T.,.T.,.TEXTURE.,$,'${url}');` : '#80=IFCPIXELTEXTURE(.T.,.F.,.TEXTURE.,$,2,2,3,("0FF0000","000FF00","00000FF","0FFFFFF"));',
      '#81=IFCCOLOURRGB($,0.2,0.4,0.6);', '#82=IFCSURFACESTYLESHADING(#81);', '#83=IFCSURFACESTYLEWITHTEXTURES((#79,#80));', "#84=IFCSURFACESTYLE('S',.BOTH.,(#82,#83));", '#85=IFCPRESENTATIONSTYLEASSIGNMENT((#84));', '#86=IFCSTYLEDITEM(#61,(#85),$);',
      '#90=IFCPRODUCTDEFINITIONSHAPE($,$,(#62,#77));', "#91=IFCBUILDINGELEMENTPROXY('0SurfaceFixture0000603',#13,'Old box',$,$,#12,#90,$,$);", "#92=IFCRELCONTAINEDINSPATIALSTRUCTURE('0SurfaceFixture0000604',#13,$,$,(#91),#14);", 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
  }
  D.define('tests/surface-fixture', [], () => ({ ifc, old, PNG }));
})(/** @type {any} */ (globalThis));
