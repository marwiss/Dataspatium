// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The shapes of a library's types, for their pictures (F521 a): a type has no placement of its own, so a copy of the library's
 * file is given one IfcBuildingElementProxy per type at the origin, which the 3D view draws like any element. A type with
 * RepresentationMaps gets a proxy that maps the first of them (IfcMappedItem), as an occurrence of the type would; a type with only
 * a material layer set, such as most wall and slab types, gets a sample of its layers, one metre of wall standing on its axis or
 * one square metre of slab, each layer in a colour of the palette (outside first). The copy is never kept as a dataset and the
 * library is untouched. `build` is the pure part, `showcase` reads a library of the workspace, or of the server a model came from
 * (its file fetched once a session on the person's choice), and keeps the result while the library's content is the same.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/type-shapes', ['data/type-library', 'data/datasets'], (typeLibrary, datasets) => {
    /** The kinds whose layers lie flat (a slab, a roof, a covering); the others stand like a wall. */
    const FLAT = new Set(['slab', 'roof', 'covering']);
    /** The length and the height of a sample of layers, in metres. */
    const SAMPLE = 1;
    /** The proxies' GlobalIds: a fixed prefix and the type's number in base 64 (IFC's alphabet). */
    const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
    const guidOf = (n) => { let s = ''; let v = n; do { s = B64[v % 64] + s; v = Math.floor(v / 64); } while (v > 0); return ('3Dmtyp' + '0'.repeat(22)).slice(0, 22 - s.length) + s; };
    /** A STEP real: always with its decimal point, never in exponent form. @param {number} v */
    const real = (v) => (Math.round(v * 1e6) / 1e6).toFixed(6).replace(/0+$/, '');
    /** A STEP text, quotes doubled and only printable ASCII kept (a name is only a label here). @param {any} v */
    const str = (v) => `'${String(v || '').replace(/[^\x20-\x7e]/g, '?').replace(/'/g, "''").slice(0, 80)}'`;
    /** #rrggbb as three fractions. @param {string} hex */
    const rgbOf = (hex) => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || '').trim()); return m ? [1, 2, 3].map((i) => parseInt(m[i], 16) / 255) : [0.6, 0.6, 0.6]; };

    /**
     * A copy of a library's file with a proxy per type that has a shape, and the proxies' STEP ids by the types' GlobalIds.
     * @param {Uint8Array} bytes the library's IFC file
     * @param {Array<{guid: string, name?: string|null, kind?: string|null, maps?: number[], pieces?: any[], layers?: Array<{material: string|null, thickness: number}>}>} types
     *   as data/ifc-step types reads them
     * @param {{schema: string, maxId: number, metres: number, context: number|null}} shape the file's facts (data/ifc-step types)
     * @param {string[]} palette the colours of the layers (#rrggbb)
     * @returns {{bytes: Uint8Array, proxies: Map<string, number>, layered: Set<string>}}
     */
    function build(bytes, types, shape, palette) {
      const x2 = /^IFC2X3/.test(shape.schema);
      const unit = shape.metres > 0 ? 1 / shape.metres : 1;
      let next = Math.max(0, shape.maxId) + 1;
      const lines = [];
      const add = (body) => { const id = next++; lines.push(`#${id}=${body};`); return id; };
      const origin = add('IFCCARTESIANPOINT((0.,0.,0.))');
      const up = add('IFCDIRECTION((0.,0.,1.))');
      const place = add(`IFCLOCALPLACEMENT($,${'#' + add(`IFCAXIS2PLACEMENT3D(#${origin},$,$)`)})`);
      const context = shape.context || add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${add(`IFCAXIS2PLACEMENT3D(#${origin},$,$)`)},$)`);
      /** The style of a layer's colour, as each schema wants it. */
      const styles = new Map();
      const styleOf = (hex) => {
        if (styles.has(hex)) return styles.get(hex);
        const [r, g, b] = rgbOf(hex);
        const colour = add(`IFCCOLOURRGB($,${real(r)},${real(g)},${real(b)})`);
        const surface = add(`IFCSURFACESTYLE($,.BOTH.,(#${add(x2 ? `IFCSURFACESTYLESHADING(#${colour})` : `IFCSURFACESTYLESHADING(#${colour},$)`)}))`);
        const id = x2 ? add(`IFCPRESENTATIONSTYLEASSIGNMENT((#${surface}))`) : surface;
        styles.set(hex, id);
        return id;
      };
      const proxies = new Map(); const layered = new Set();
      types.forEach((t, n) => {
        let rep = null;
        const pieces = (t.pieces || []).filter((p) => p.map);
        if (pieces.length) {
          // A type made of parts (P-2635): each part's own shape where it stands in the type.
          const dir = (v) => '#' + add(`IFCDIRECTION((${v.map(real).join(',')}))`);
          rep = add(`IFCSHAPEREPRESENTATION(#${context},'Body','MappedRepresentation',(${pieces.map((p) => `#${add(`IFCMAPPEDITEM(#${p.map},#${add(`IFCCARTESIANTRANSFORMATIONOPERATOR3D(${dir(p.at.x)},${dir(p.at.y)},#${add(`IFCCARTESIANPOINT((${p.at.o.map((c) => real(c * unit)).join(',')}))`)},$,${dir(p.at.z)})`)})`)}`).join(',')}))`);
        } else if (t.maps && t.maps.length) {
          const op = add(`IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#${origin},$,$)`);
          rep = add(`IFCSHAPEREPRESENTATION(#${context},'Body','MappedRepresentation',(#${add(`IFCMAPPEDITEM(#${t.maps[0]},#${op})`)}))`);
        } else if (t.layers && t.layers.length) {
          const flat = FLAT.has(String(t.kind || ''));
          const side = SAMPLE * unit;
          const solids = [];
          let at = 0;
          t.layers.forEach((layer, i) => {
            const th = layer.thickness * unit;
            // A wall's layers side by side across its axis (y), a slab's one under the other from its top (z).
            const centre = flat ? [side / 2, side / 2] : [side / 2, at + th / 2];
            const profile = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${add(`IFCAXIS2PLACEMENT2D(#${add(`IFCCARTESIANPOINT((${real(centre[0])},${real(centre[1])}))`)},$)`)},${real(side)},${real(flat ? side : th)})`);
            const base = add(`IFCAXIS2PLACEMENT3D(#${add(`IFCCARTESIANPOINT((0.,0.,${real(flat ? -(at + th) : 0)}))`)},$,$)`);
            const solid = add(`IFCEXTRUDEDAREASOLID(#${profile},#${base},#${up},${real(flat ? th : side)})`);
            add(`IFCSTYLEDITEM(#${solid},(#${styleOf(palette[i % palette.length])}),$)`);
            solids.push(solid);
            at += th;
          });
          rep = add(`IFCSHAPEREPRESENTATION(#${context},'Body','SweptSolid',(${solids.map((s) => '#' + s).join(',')}))`);
          layered.add(t.guid);
        }
        if (rep === null) return;
        const product = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${rep}))`);
        proxies.set(t.guid, add(`IFCBUILDINGELEMENTPROXY('${guidOf(n)}',$,${str(t.name)},$,$,#${place},#${product},$,$)`));
      });
      // The new lines go just before the DATA section's ENDSEC, the last one in the file.
      const text = new TextDecoder('latin1').decode(bytes);
      const end = text.lastIndexOf('ENDSEC;');
      if (end < 0) throw new Error(D.t('model.types.shape.err'));
      const head = bytes.subarray(0, end);
      const added = new TextEncoder().encode(lines.join('\n') + '\n');
      const out = new Uint8Array(head.length + added.length + bytes.length - end);
      out.set(head, 0); out.set(added, head.length); out.set(bytes.subarray(end), head.length + added.length);
      return { bytes: out, proxies, layered };
    }

    /** The showcases kept per library and its content (datasets.version). */
    const kept = new Map();
    /**
     * The showcase of a library of the workspace: its types with their shapes, built once per version of its content.
     * @param {string} id the library's dataset @param {string[]} palette
     * @returns {Promise<{bytes: Uint8Array, proxies: Map<string, number>, layered: Set<string>, key: string}|null>} null without a file
     */
    async function showcase(id, palette) {
      id = String(id);
      // A library of the server's is kept per its version, and its file is fetched once a session (data/type-library fileOf).
      const stamp = typeLibrary.isRemote(id) ? 'server-' + typeLibrary.remoteVersion(id) : await datasets.version(id);
      const key = `${id}|${stamp}`;
      const old = kept.get(id);
      if (old && old.key === key) return old;
      const bytes = await typeLibrary.fileOf(id);
      if (!bytes) return null;
      const read = await typeLibrary.shapesOf(id);
      const made = Object.assign(build(bytes, read.types, read.shape, palette), { key });
      kept.set(id, made);
      return made;
    }

    return { build, showcase, SAMPLE };
  });
})();
