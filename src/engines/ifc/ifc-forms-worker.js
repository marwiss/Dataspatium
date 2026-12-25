// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * IFC's other two file forms, read into STEP and written out of it (P-431): ifcXML as buildingSMART publishes it for IFC4 ADD2 TC1 and
 * IFC4X3 ADD2 (ISO 10303-28, the XSD files IFC4.xsd and IFC4X3_ADD2.xsd), and ifcJSON as buildingSMART's open repository has it
 * (ifcJSON-4, `version` 0.0.1). The worker's source begins with IFClite's schema tables (vendor ifc-lite-validate), which give every
 * class its attributes in STEP's order with their types; nothing about a class is written here but the few places where the XSD
 * departs from the rule below.
 *
 * ifcXML: a value of a simple type or an enumeration is an XML attribute (enumerations in lower case, lists separated by spaces, a
 * list of lists laid out flat); an entity, a SELECT and lists of them are child elements; a value in a SELECT is `IfcLabel-wrapper`.
 * 23 inverse attributes are written as child elements and the 21 attributes they answer to are left out (INVERSE), so a relationship
 * stands under the object it relates, and the reader puts the attribute back. ifcJSON: every entity is an object with `type`, attribute
 * names begin with a small letter, a value in a SELECT is {type, value}, an entity of its own has `globalId` (a UUID) and is pointed at
 * with {type, ref}.
 *
 * Reading goes through the file in pieces and keeps only the STEP lines and the relationships that wait for their other side. What
 * could not be read is counted: classes and attributes the schema lacks, values of the wrong kind, references to nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumIfcFormsWorker() {
    'use strict';
    const PIECE = 4 << 20;
    /** The inverse attributes the XSD files have, in their order; `1` for one written as the relationship itself, not as a list. */
    const INVERSE = {
      IfcClassification: { HasReferences: 0 }, IfcClassificationReference: { HasReferences: 0 }, IfcContext: { IsDefinedBy: 0, Declares: 0 },
      IfcElement: { HasProjections: 1, HasOpenings: 1 }, IfcGeometricRepresentationContext: { HasSubContexts: 0, HasCoordinateOperation: 1 },
      IfcMaterial: { HasRepresentation: 1 }, IfcMaterialDefinition: { HasProperties: 0 }, IfcObject: { IsDeclaredBy: 1, IsTypedBy: 1, IsDefinedBy: 0 },
      IfcObjectDefinition: { IsNestedBy: 0, IsDecomposedBy: 0 }, IfcOpeningElement: { HasFillings: 1 }, IfcProductDefinitionShape: { HasShapeAspects: 0 },
      IfcProfileDef: { HasProperties: 0 }, IfcRepresentationItem: { StyledByItem: 1 }, IfcSpatialElement: { ContainsElements: 0, ReferencesElements: 0 },
      IfcTessellatedFaceSet: { HasColours: 1, HasTextures: 0 },
    };
    /** Lists of simple values the XSD files write as elements. */
    const AS_ELEMENTS = { InnerCoordIndices: 1, WeightsData: 1, Locations: 1, ReferenceTokens: 1, AddressLines: 1, FontFamily: 1, RasterCode: 1 };
    const NAMESPACE = { IFC4: ['https://standards.buildingsmart.org/IFC/RELEASE/IFC4/ADD2_TC1/XML', 'https://standards.buildingsmart.org/IFC/RELEASE/IFC4/ADD2_TC1/XML/IFC4.xsd'], IFC4X3: ['https://standards.buildingsmart.org/IFC/RELEASE/IFC4/3/ADD2', 'https://standards.buildingsmart.org/IFC/RELEASE/IFC4_3/HTML/IFC4X3_ADD2.xsd'] };
    const FILE_SCHEMA = { IFC2X3: 'IFC2X3', IFC4: 'IFC4', IFC4X3: 'IFC4X3_ADD2' };
    const G64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
    const UUID = /^\{?([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})\}?$/i;

    /** The tables of a release as the reader and the writers ask for them. */
    async function schemaOf(release) {
      const meta = (await self.IfcLiteValidate.loadSchema(release)).meta;
      const ents = new Map(meta.entities.map((e) => [e.name.toUpperCase(), e]));
      const types = new Map(meta.types.map((t) => [t.name.toUpperCase(), t]));
      const known = new Map(); const kinds = new Map();
      const X = {
        release,
        /** A class, or null: {name, abstract, attrs, byName, inv, up, rooted, relation}. @param {string} name */
        cls(name) {
          const key = String(name).toUpperCase();
          if (known.has(key)) return known.get(key);
          const e = ents.get(key);
          if (!e) return null;
          const base = e.supertype ? X.cls(e.supertype) : null;
          const c = { name: e.name, key, abstract: !!e.abstract, up: new Set(base ? base.up : []), chain: (base ? base.chain : []).concat(e.name), attrs: null, byName: new Map(), inv: new Map(base ? base.inv : []), out: [] };
          c.up.add(key);
          const gone = new Set(e.derivedRedeclarations || []);
          c.attrs = (base ? base.attrs : []).concat(e.attributes.map((a) => ({ name: a.name, type: a.type, optional: !!a.optional, owner: e.name, derived: false })))
            .map((a) => (gone.has(a.name) ? Object.assign({}, a, { derived: true }) : a));
          c.attrs.forEach((a, i) => c.byName.set(a.name.toLowerCase(), i));
          for (const v of e.inverse || []) c.inv.set(v.name.toLowerCase(), v);
          c.rooted = c.up.has('IFCROOT'); c.relation = c.up.has('IFCRELATIONSHIP');
          known.set(key, c);
          return c;
        },
        type: (name) => types.get(String(name).toUpperCase()) || null,
        /** What a type is at the bottom: {k: entity|select|enum|simple|list, ...}. */
        kind(t) {
          if (t.k === 'simple') return { k: 'simple', name: t.name };
          if (t.k === 'aggregate') return { k: 'list', of: t.of, low: t.low, high: t.high };
          const key = t.name.toUpperCase();
          if (kinds.has(key)) return kinds.get(key);
          const d = types.get(key);
          const out = !d ? { k: 'entity', name: t.name } : d.kind === 'select' ? { k: 'select', name: d.name } : d.kind === 'enum' ? { k: 'enum', items: new Set(d.items) } : Object.assign({}, X.kind(d.underlying), { defined: d.name });
          kinds.set(key, out);
          return out;
        },
        /** Whether an attribute is an element in ifcXML. */
        asElement(a) {
          if (AS_ELEMENTS[a.name] && !(a.name === 'WeightsData' && a.owner === 'IfcRationalBSplineCurveWithKnots')) return true;
          let k = X.kind(a.type);
          while (k.k === 'list') k = X.kind(k.of);
          return k.k === 'entity' || k.k === 'select';
        },
        /** A class's inverse attributes in ifcXML, by the class that has them: [{name, one, entity, attr}]. */
        written(c) {
          if (c.written) return c.written;
          c.written = new Map();
          for (const n of c.chain) for (const name of Object.keys(INVERSE[n] || {})) { const v = c.inv.get(name.toLowerCase()); if (v) c.written.set(n, (c.written.get(n) || []).concat({ name, one: !!INVERSE[n][name], entity: v.entity.toUpperCase(), attr: v.forAttribute })); }
          return c.written;
        },
        /** The attribute of a class that ifcXML leaves out, since an inverse one says it; -1 when there is none. */
        left(c) {
          if (c.left !== undefined) return c.left;
          c.left = -1;
          for (const n of Object.keys(INVERSE)) {
            const at = X.cls(n); if (!at) continue;
            for (const name of Object.keys(INVERSE[n])) { const v = at.inv.get(name.toLowerCase()); if (v && c.up.has(v.entity.toUpperCase())) c.left = c.byName.get(v.forAttribute.toLowerCase()); }
          }
          return c.left;
        },
      };
      return X;
    }

    // ---- identities --------------------------------------------------------------------------------------------------------
    function shortGuid(hex) {
      let bits = '';
      for (const c of hex) bits += parseInt(c, 16).toString(2).padStart(4, '0');
      let out = G64[parseInt(bits.slice(0, 2), 2)];
      for (let i = 2; i < 128; i += 6) out += G64[parseInt(bits.slice(i, i + 6), 2)];
      return out;
    }
    /** A GlobalId as a UUID; one that is no GlobalId as it is. */
    function longGuid(s) {
      if (!/^[0-3][0-9A-Za-z_$]{21}$/.test(s)) return s;
      let bits = G64.indexOf(s[0]).toString(2).padStart(2, '0');
      for (let i = 1; i < 22; i++) bits += G64.indexOf(s[i]).toString(2).padStart(6, '0');
      let hex = '';
      for (let i = 0; i < 128; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
      return dashed(hex);
    }
    const dashed = (h) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    /** 32 hex digits from a text, the same each time. */
    function hashed(text) {
      const h = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b];
      for (let i = 0; i < text.length; i++) for (let k = 0; k < 4; k++) { h[k] = Math.imul(h[k] ^ (text.charCodeAt(i) + k * 131), 16777619 + k * 2); h[k] ^= h[k] >>> 13; }
      return h.map((x) => (Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0).toString(16).padStart(8, '0')).join('');
    }

    // ---- STEP values as text -----------------------------------------------------------------------------------------------
    function stepText(s) {
      s = String(s);
      if (/^[ -~]*$/.test(s)) return "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
      // A text with a character outside the first plane (an emoji) goes in \X4\: IfcOpenShell reads its surrogate pair in \X2\ as nothing.
      const four = /[\u{10000}-\u{10FFFF}]/u.test(s); const digits = four ? 8 : 4;
      return "'" + s.replace(/[^ -~]+|\\|'/g, (m) => {
        if (m === '\\') return '\\\\';
        if (m === "'") return "''";
        let hex = '';
        for (const c of m) hex += c.codePointAt(0).toString(16).toUpperCase().padStart(digits, '0');
        return (four ? '\\X4\\' : '\\X2\\') + hex + '\\X0\\';
      }) + "'";
    }
    /** A number as STEP writes it, or null. ggRhinoIFC's files (buildingSMART's own examples) have a decimal comma. */
    function stepNumber(v, whole) {
      let s = String(v).trim();
      if (/^[-+]?\d+,\d+(e[-+]?\d+)?$/i.test(s)) s = s.replace(',', '.');
      if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
      s = s.replace(/^\+/, '');
      if (whole) return /^-?\d+$/.test(s) ? s : Number.isInteger(Number(s)) ? String(BigInt(Number(s))) : null;
      const [m, e] = s.toUpperCase().split('E');
      const [int, frac] = m.split('.');
      return (int === '' ? '0' : int === '-' ? '-0' : int) + '.' + (frac || '') + (e === undefined ? '' : 'E' + e);
    }
    const LOGICAL = { true: '.T.', false: '.F.', unknown: '.U.', 1: '.T.', 0: '.F.' };

    /**
     * What both readers build: STEP lines from records whose attributes are STEP texts, the relationships that wait for the side the
     * file says from the other end, and what could not be read.
     */
    function stepBuilder(X, info) {
      let chunk = []; let size = 0; const chunks = []; const encoder = new TextEncoder();
      const ids = new Map(); let next = 1;
      const defined = new Set(); const pointed = new Set(); const closed = new Set();
      /** @type {Map<number, any>} */ const waiting = new Map(); const fills = new Map();
      const facts = { entities: 0, skipped: {}, attributes: {}, values: {}, dangling: 0, incomplete: 0, guids: 0 };
      const count = (o, k) => { o[k] = (o[k] || 0) + 1; };
      const B = {
        facts, X, count,
        fresh: () => next++,
        /** The STEP id of something the file names. */
        idOf(key) { let id = ids.get(key); if (!id) ids.set(key, id = next++); return id; },
        isDefined: (id) => defined.has(id), claim: (id) => defined.add(id),
        ref(id) { pointed.add(id); return '#' + id; },
        put(text) { chunk.push(text); size += text.length; if (size > 1 << 20) B.flush(); },
        flush() { if (chunk.length) { chunks.push(encoder.encode(chunk.join(''))); chunk = []; size = 0; } },
        line(id, c, args) { facts.entities++; B.put('#' + id + '=' + c.key + '(' + args.join(',') + ');\n'); },
        /** A finished record: `args` STEP texts by place, undefined where the file says nothing. */
        done(id, c, args) {
          let wait = false; closed.add(id);
          for (let i = 0; i < c.attrs.length; i++) {
            const a = c.attrs[i];
            if (a.derived) { args[i] = '*'; continue; }
            if (args[i] !== undefined) continue;
            if (a.name === 'GlobalId' && c.rooted) { facts.guids++; args[i] = stepText(shortGuid(hashed(info.name + '#' + id))); }
            else if (!a.optional && B.inverseOf(c, i)) wait = true;
            else if (!a.optional && i !== X.left(c)) { const k = X.kind(a.type); if (k.k === 'list' && !k.low) args[i] = '()'; }
          }
          if (wait || (B.X.left(c) >= 0 && args[B.X.left(c)] === undefined)) { waiting.set(id, { c, args }); return; }
          B.line(id, c, fill(args));
          fills.delete(id);
        },
        /** Whether an inverse attribute of some class answers to an attribute. */
        inverseOf(c, i) { return c.relation && /^Relat(ing|ed)/.test(c.attrs[i].name); },
        /** An object says that a relationship (or a style, a colour map …) points at it. */
        answered(id, attr, owner) {
          if (closed.has(id) && !waiting.has(id)) return;
          if (!fills.has(id)) fills.set(id, []);
          fills.get(id).push(attr.toLowerCase(), owner);
        },
        /** The whole file, when everything is read. */
        finish() {
          for (const [id, w] of waiting) {
            const f = fills.get(id) || [];
            const sides = new Map();
            for (let i = 0; i < f.length; i += 2) { const at = w.c.byName.get(f[i]); if (at !== undefined && w.args[at] === undefined) { if (!sides.has(at)) sides.set(at, new Set()); sides.get(at).add(f[i + 1]); } }
            for (const [at, owners] of sides) {
              const list = X.kind(w.c.attrs[at].type).k === 'list';
              if (!list && owners.size > 1) count(facts.values, w.c.name + '.' + w.c.attrs[at].name);
              w.args[at] = list ? '(' + Array.from(owners, B.ref).join(',') + ')' : B.ref(owners.values().next().value);
            }
            // A relationship nothing says the side of is of no use; one that lacks another side is kept as the file has it.
            const side = X.left(w.c);
            if (w.c.relation && side >= 0 && w.args[side] === undefined) { facts.incomplete++; defined.delete(id); continue; }
            B.line(id, w.c, fill(w.args));
          }
          B.flush();
          const lost = new Set(); for (const id of pointed) if (!defined.has(id)) lost.add(id);
          facts.dangling = lost.size;
          const body = lost.size ? chunks.map((bytes) => encoder.encode(new TextDecoder().decode(bytes).split('\n').map((l) => unpoint(l, lost)).join('\n'))) : chunks;
          const list = (v) => '(' + (v && v.length ? v : ['']).map(stepText).join(',') + ')';
          const h = info.header || {};
          const head = encoder.encode('ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(' + list(h.documentation) + ",'2;1');\nFILE_NAME(" + [stepText(info.name), stepText(h.time || info.created), list(h.author), list(h.organization), stepText(h.preprocessor || info.app), stepText(h.system || ''), stepText(h.authorization || '')].join(',') + ");\nFILE_SCHEMA(('" + FILE_SCHEMA[X.release] + "'));\nENDSEC;\nDATA;\n");
          const all = [head, ...body, encoder.encode('ENDSEC;\nEND-ISO-10303-21;\n')];
          const out = new Uint8Array(all.reduce((n, b) => n + b.length, 0)); let at = 0;
          for (const b of all) { out.set(b, at); at += b.length; }
          return out;
        },
      };
      const fill = (args) => { for (let i = 0; i < args.length; i++) if (args[i] === undefined) args[i] = '$'; return args; };
      return B;
    }
    /** A line without the references in `lost`: out of a list, `$` in a place of its own. */
    function unpoint(line, lost) {
      const eq = line.indexOf('=');
      if (eq < 0 || line.indexOf('#', eq) < 0) return line;
      const parts = line.slice(eq).split(/('[^']*(?:''[^']*)*')/);
      for (let i = 0; i < parts.length; i += 2) parts[i] = parts[i].replace(/#(\d+)/g, (m, n) => (lost.has(Number(n)) ? '\u0001' : m));
      let s = parts.join('');
      if (s.indexOf('\u0001') < 0) return line;
      s = s.replace(/\(([^()']*)\)/g, (m, inner, at) => (at > s.indexOf('(') ? '(' + inner.split(',').filter((x) => x !== '\u0001').join(',') + ')' : m));
      return line.slice(0, eq) + s.replace(/\u0001/g, '$');
    }
    /** An array of texts or arrays as a STEP list. */
    const stepList = (v) => (Array.isArray(v) ? '(' + v.map(stepList).join(',') + ')' : v);
    function shaped(flat, sizes) {
      if (!sizes || sizes.length < 2) return flat;
      const inner = sizes.slice(1).reduce((a, b) => a * b, 1);
      if (!(inner > 0) || flat.length % inner) return null;
      const out = [];
      for (let i = 0; i < flat.length; i += inner) out.push(shaped(flat.slice(i, i + inner), sizes.slice(1)));
      return out;
    }

    /** A single simple value from a text, as STEP; undefined when it is not of the kind. */
    function simpleFrom(k, v) {
      if (k.k === 'enum') { const s = String(v).trim().toUpperCase().replace(/^\.|\.$/g, ''); return k.items.has(s) ? '.' + s + '.' : undefined; }
      switch (k.name) {
        case 'STRING': return stepText(v);
        case 'REAL': case 'NUMBER': { const n = stepNumber(v, false); return n === null ? undefined : n; }
        case 'INTEGER': { const n = stepNumber(v, true); return n === null ? undefined : n; }
        case 'BOOLEAN': case 'LOGICAL': { const s = LOGICAL[String(v).trim().toLowerCase()]; return s && (k.name === 'LOGICAL' || s !== '.U.') ? s : undefined; }
        case 'BINARY': { const s = String(v).trim().toUpperCase(); return /^[0-3][0-9A-F]*$/.test(s) ? '"' + s + '"' : undefined; }
        default: return undefined;
      }
    }
    /** XML's hexadecimal bytes as a STEP binary, whose first digit is the number of bits not used. */
    function binaryFromHex(text, extra) {
      let hex = String(text).replace(/\s+/g, '').toUpperCase(); let unused = Number(extra) || 0;
      if (!/^[0-9A-F]*$/.test(hex)) return undefined;
      while (unused >= 4 && hex[0] === '0') { hex = hex.slice(1); unused -= 4; }
      return unused < 4 ? '"' + unused + hex + '"' : undefined;
    }

    // ---- reading ifcXML ----------------------------------------------------------------------------------------------------
    const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    /** A character by its number; one that no character has is the replacement character, as in a browser. */
    const charOf = (n) => (n <= 0x10ffff ? String.fromCodePoint(n) : '\ufffd');
    const decoded = (s) => (s.indexOf('&') < 0 ? s : s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, e) => (e[0] === '#' ? charOf(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITY[e])));
    /** The text of a file in pieces: `more()` appends the next to `buf` and drops what is before `pos`; false at the end. */
    async function textOf(blob, report) {
      const first = new Uint8Array(await blob.slice(0, 1024).arrayBuffer());
      let encoding = first[0] === 0xff && first[1] === 0xfe ? 'utf-16le' : first[0] === 0xfe && first[1] === 0xff ? 'utf-16be' : 'utf-8';
      const named = encoding === 'utf-8' && /^[^>]*encoding\s*=\s*["']([\w.:-]+)["']/.exec(new TextDecoder('latin1').decode(first));
      if (named && /^</.test(new TextDecoder('latin1').decode(first).trimStart()) && !/^utf-?16/i.test(named[1])) encoding = named[1];
      const decoder = new TextDecoder(encoding);
      let at = 0;
      const T = {
        buf: '', pos: 0, end: false,
        async more() {
          if (T.end) return false;
          const bytes = await blob.slice(at, at + PIECE).arrayBuffer();
          at += bytes.byteLength; T.end = at >= blob.size;
          T.buf = T.buf.slice(T.pos) + decoder.decode(bytes, { stream: !T.end }); T.pos = 0;
          report(blob.size ? at / blob.size : 1);
          return true;
        },
      };
      await T.more();
      return T;
    }
    const TAG = /<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;
    const ATTR = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    /** Every tag and text of an XML file, in order. */
    async function scanXml(T, on) {
      let depth = 0;
      const until = async (mark, from) => { for (let e = T.buf.indexOf(mark, T.pos + from); ; e = T.buf.indexOf(mark, T.pos + from)) { if (e >= 0) return e; if (!(await T.more())) throw new Error('XML: ' + mark); } };
      for (;;) {
        let lt = T.buf.indexOf('<', T.pos);
        while (lt < 0) { if (!(await T.more())) break; lt = T.buf.indexOf('<', T.pos); }
        if (lt < 0) break;
        if (lt > T.pos && depth > 0) { const v = T.buf.slice(T.pos, lt); if (v.trim()) on.text(decoded(v)); }
        T.pos = lt;
        if (T.buf.length - lt < 9) { while (T.buf.length - T.pos < 9 && await T.more()) { /* the next piece */ } }
        const c = T.buf[T.pos + 1];
        if (c === '!') {
          if (T.buf.startsWith('<!--', T.pos)) T.pos = (await until('-->', 4)) + 3;
          else if (T.buf.startsWith('<![CDATA[', T.pos)) { const e = await until(']]>', 9); if (depth > 0) on.text(T.buf.slice(T.pos + 9, e)); T.pos = e + 3; }
          // A document type may name other files and define entities: none is read, an ifcXML file has none.
          else throw new Error('XML: DOCTYPE');
          continue;
        }
        if (c === '?') { T.pos = (await until('?>', 2)) + 2; continue; }
        if (c === '/') { const e = await until('>', 2); depth--; on.close(); T.pos = e + 1; continue; }
        let m = null;
        for (let gt = await until('>', 1); ;) {
          TAG.lastIndex = T.pos; m = TAG.exec(T.buf);
          if (m) break;
          // A ">" inside a value, or a tag cut by the end of the piece.
          const next = T.buf.indexOf('>', gt + 1);
          if (next >= 0 && (T.end || next - T.pos < 1 << 16)) { gt = next; continue; }
          if (!(await T.more())) throw new Error('XML: ' + T.buf.slice(T.pos, T.pos + 60));
          gt = T.pos;
        }
        const attrs = {};
        if (m[2]) { ATTR.lastIndex = 0; for (let a = ATTR.exec(m[2]); a; a = ATTR.exec(m[2])) attrs[a[1]] = decoded(a[2] !== undefined ? a[2] : a[3]); }
        T.pos = TAG.lastIndex;
        on.open(m[1], attrs);
        if (m[3]) on.close(); else depth++;
      }
      if (depth !== 0) throw new Error('XML: ' + depth);
    }
    const local = (name) => name.slice(name.indexOf(':') + 1);
    const releaseIn = (text) => (/IFC4x3|IFC4\/3|IFC4_3/i.test(text) ? 'IFC4X3' : /IFC2x[23]|ifcXML\/IFC2/i.test(text) ? 'IFC2X3' : /IFC4/i.test(text) ? 'IFC4' : '');

    async function readXml(blob, info, report) {
      const T = await textOf(blob, report);
      const start = T.buf.slice(0, 8192);
      if (!/<([\w.-]+:)?(ifcXML|iso_10303_28|uos)[\s>]/.test(start)) throw new Error('notifcxml');
      const X = await schemaOf(releaseIn((/<([\w.-]+:)?(ifcXML|iso_10303_28)[^>]*>/.exec(start) || [''])[0]) || releaseIn(start) || 'IFC4');
      info.header = {};
      const B = stepBuilder(X, info);
      const HEADER = { time_stamp: 'time', author: 'author', organization: 'organization', preprocessor_version: 'preprocessor', originating_system: 'system', authorization: 'authorization', documentation: 'documentation' };
      const MANY = { author: 1, organization: 1, documentation: 1 };
      /** The open elements. what: root, header, skip, entity, attr, inverse, value. */
      const stack = [{ what: 'root' }];
      const top = () => stack[stack.length - 1];

      /** An element that is an entity: the record it opens, or the one it points at. */
      function entity(c, attrs) {
        const f = { what: 'entity', c, id: 0, args: null, sizes: null };
        const to = attrs.ref !== undefined ? attrs.ref : attrs.href;
        let key = attrs.id; if (to !== undefined) key = String(to).replace(/^#/, '');
        f.id = key === undefined ? B.fresh() : B.idOf(key);
        if (to !== undefined) return f;
        if (key !== undefined && B.isDefined(f.id)) return f;
        B.claim(f.id);
        f.args = new Array(c.attrs.length).fill(undefined);
        for (const raw in attrs) {
          if (raw === 'id' || raw === 'pos' || raw === 'path' || raw.indexOf(':') >= 0 || raw === 'xmlns') continue;
          const i = c.byName.get(raw.toLowerCase());
          if (i === undefined) { if (!c.inv.has(raw.toLowerCase())) B.count(B.facts.attributes, c.name + '.' + raw); continue; }
          setText(f, i, attrs[raw]);
        }
        return f;
      }
      /** A simple attribute, or a list of simple values, from a text. */
      function setText(f, i, text) {
        const a = f.c.attrs[i];
        if (a.derived) return;
        const v = fromText(X.kind(a.type), text, a);
        if (v === undefined) B.count(B.facts.values, f.c.name + '.' + a.name); else if (v !== null) f.args[i] = v;
      }
      function fromText(k, text, a) {
        if (k.k !== 'list') return k.k === 'entity' || k.k === 'select' ? undefined : simpleFrom(k, text);
        const sizes = []; let inner = k;
        while (inner.k === 'list') { sizes.push(inner.low === inner.high ? inner.low : 0); inner = X.kind(inner.of); }
        const words = text.trim() ? text.trim().split(/[ \t\r\n]+/) : [];
        if (!words.length) return a && a.optional ? null : '()';
        const flat = [];
        for (const w of words) { const v = inner.name === 'BINARY' ? binaryFromHex(w, 0) : simpleFrom(inner, inner.name === 'STRING' ? w.replace(/\u00a0/g, ' ') : w); if (v === undefined) return undefined; flat.push(v); }
        // A list of lists lies flat: the inner size is the schema's when it is fixed (triangles, points), else it is one list.
        const out = sizes.length < 2 ? flat : shaped(flat, sizes.map((n, j) => (j ? n || flat.length : 0)));
        return out ? stepList(out) : undefined;
      }
      /** An attribute's or an inverse one's element, which may itself be the entity: known when its first child or its end comes. */
      function become(f, attrs) {
        if (f.entity || f.bare) return;
        const k = f.what === 'inverse' ? { k: 'entity', name: f.inv.entity } : f.k;
        if (k.k !== 'entity') { f.bare = true; return; }
        const c = X.cls(f.type || k.name);
        if (!c || c.abstract) { if (attrs || f.type) B.count(B.facts.skipped, c ? c.name : String(f.type || k.name)); f.bare = true; return; }
        f.entity = entity(c, attrs || {});
      }
      function attribute(name, attrs) {
        const f = top(); const e = f.what === 'entity' ? f : f.entity;
        if (!e.args) return { what: 'skip' };
        const low = name.toLowerCase(); const i = e.c.byName.get(low); const inv = e.c.inv.get(low);
        const own = {}; let nil = false; let type = '';
        for (const raw in attrs) { const n = local(raw); if (n === 'nil' && raw !== n) nil = attrs[raw] === 'true' || attrs[raw] === '1'; else if (n === 'type' && raw !== n) type = local(attrs[raw]); else if (n === 'arraySize' || n === 'extraBits') own[n] = attrs[raw]; else if (n !== 'itemType' && n !== 'cType' && n !== 'pos' && !/^xmlns/.test(raw)) own[raw] = attrs[raw]; }
        const n = { what: i !== undefined ? 'attr' : 'inverse', of: e, i, inv, k: i !== undefined ? X.kind(e.c.attrs[i].type) : null, type, items: [], text: '', entity: null, bare: false, sizes: own.arraySize ? own.arraySize.trim().split(/\s+/).map(Number) : null, extra: own.extraBits };
        delete own.arraySize; delete own.extraBits;
        if (i === undefined && !inv) { B.count(B.facts.attributes, e.c.name + '.' + name); return { what: 'skip' }; }
        if (Object.keys(own).length || type) become(n, own); else if (nil) n.bare = true;
        return n;
      }
      /** A child whose name is a class or a type: an entity, or a value of a SELECT. */
      function item(name, attrs) {
        const bare = name.replace(/-wrapper$/, '');
        const c = bare === name ? X.cls(name) : null;
        if (c) { if (c.abstract && attrs.ref === undefined && attrs.href === undefined) { B.count(B.facts.skipped, c.name); return { what: 'skip' }; } return entity(c, attrs); }
        const t = X.type(bare);
        if (t) return { what: 'value', name: t.name, k: X.kind({ k: 'named', name: t.name }), text: '', items: [], extra: attrs.extraBits };
        if (bare === 'Seq-IfcPositiveInteger') return { what: 'value', name: '', k: { k: 'list', of: { k: 'simple', name: 'INTEGER' } }, text: '', items: [] };
        B.count(B.facts.skipped, bare);
        return { what: 'skip' };
      }
      function valueOf(f) {
        if (f.k.k === 'list' && f.items.length) return stepList(f.items);
        if (f.k.name === 'BINARY' && f.k.k !== 'list') return binaryFromHex(f.text, f.extra);
        return fromText(f.k, f.text, null);
      }
      /** The attribute's value when its element ends. */
      function endAttribute(f) {
        const e = f.of; const a = e.c.attrs[f.i];
        if (!f.items.length && !f.text) become(f, null);
        const items = f.entity ? [B.ref(f.entity.id)] : f.items;
        const missing = () => B.count(B.facts.values, e.c.name + '.' + a.name);
        if (a.derived) return;
        if (f.k.k === 'list') {
          if (!items.length && f.text) { setText(e, f.i, f.text); return; }
          if (!items.length) return;
          let inner = X.kind(f.k.of);
          if (inner.k === 'list' && !/^\(/.test(items[0])) { e.shape = (e.shape || []).concat({ i: f.i, items, sizes: f.sizes }); return; }
          e.args[f.i] = stepList(items);
        } else if (items.length) e.args[f.i] = items[0];
        else if (f.text) { if (f.k.name === 'BINARY') { const v = binaryFromHex(f.text, f.extra); if (v) e.args[f.i] = v; else missing(); } else setText(e, f.i, f.text); }
        else if (f.k.name === 'STRING' && f.k.k === 'simple') e.args[f.i] = "''";
      }
      function endEntity(f) {
        if (!f.args) return;
        // A surface's control points and weights lie in one row: their number per row is said, or follows from the knots.
        for (const s of f.shape || []) {
          const nr = (name) => f.args[f.c.byName.get(name)] || '';
          const sum = (nr('umultiplicities').match(/\d+/g) || []).reduce((n, x) => n + Number(x), 0);
          const rows = s.sizes && s.sizes.length > 1 ? s.sizes[0] : sum - Number(nr('udegree')) - 1;
          const made = rows > 0 && s.items.length % rows === 0 ? shaped(s.items, [rows, s.items.length / rows]) : null;
          if (made) f.args[s.i] = stepList(made); else B.count(B.facts.values, f.c.name + '.' + f.c.attrs[s.i].name);
        }
        B.done(f.id, f.c, f.args);
      }

      await scanXml(T, {
        open(tag, attrs) {
          const name = local(tag); const f = top();
          if (f.what === 'skip') { stack.push({ what: 'skip' }); return; }
          if (f.what === 'root') { stack.push(name === 'header' || name === 'iso_10303_28_header' ? { what: 'header', key: '' } : /^Ifc[A-Z]/.test(name) ? item(name, attrs) : { what: 'root' }); return; }
          if (f.what === 'header') { stack.push({ what: 'header', key: HEADER[name] || '', name, text: '' }); return; }
          if (f.what === 'value') { const n = item(name, attrs); stack.push(n); return; }
          const isItem = /^Ifc[A-Z]/.test(name) || /^Seq-/.test(name);
          if (f.what === 'entity') { stack.push(isItem ? { what: 'skip' } : attribute(name, attrs)); return; }
          if (!isItem) become(f, null);
          stack.push(isItem && !f.entity ? item(name, attrs) : f.entity ? attribute(name, attrs) : { what: 'skip' });
        },
        text(s) { const f = top(); if (f.text !== undefined) f.text += s; },
        close() {
          const f = stack.pop(); const parent = top();
          if (f.what === 'header') { const s = String(f.text || '').trim(); if (f.key && s) { if (MANY[f.key]) (info.header[f.key] = info.header[f.key] || []).push(s); else info.header[f.key] = s; } return; }
          if (f.what === 'entity') { endEntity(f); if (parent.items) parent.items.push(parent.what === 'inverse' ? f.id : B.ref(f.id)); return; }
          if (f.what === 'value') {
            const v = valueOf(f);
            if (v === undefined) B.count(B.facts.values, f.name); else if (parent.items) {
              const raw = !f.name || (parent.k && parent.k.k !== 'select' && !(parent.k.k === 'list' && innermost(parent.k).k === 'select'));
              parent.items.push(raw ? v : f.name.toUpperCase() + '(' + v + ')');
            }
            return;
          }
          if (f.what === 'attr') { endAttribute(f); if (f.entity) endEntity(f.entity); return; }
          if (f.what === 'inverse') {
            if (!f.items.length) become(f, null);
            if (f.entity) { endEntity(f.entity); f.items.push(f.entity.id); }
            for (const id of f.items) B.answered(id, f.inv.forAttribute, f.of.id);
          }
        },
      });
      return { bytes: B.finish(), facts: B.facts, release: X.release, version: X.release === 'IFC4X3' ? 'IFC4X3 ADD2' : X.release === 'IFC4' ? 'IFC4 ADD2 TC1' : X.release };

      function innermost(k) { while (k.k === 'list') k = X.kind(k.of); return k; }
    }

    // ---- reading ifcJSON ---------------------------------------------------------------------------------------------------
    /** The end of the JSON value that begins at T.pos, read on as far as needed. */
    async function jsonEnd(T) {
      const MARK = /["{}[\]]/g; let depth = 0; let at = 0;
      const c = T.buf[T.pos];
      if (c !== '{' && c !== '[' && c !== '"') { const re = /[,\]}\s]/g; for (;;) { re.lastIndex = T.pos; const m = re.exec(T.buf); if (m) return m.index; if (!(await T.more())) return T.buf.length; } }
      for (;;) {
        MARK.lastIndex = T.pos + at; const m = MARK.exec(T.buf);
        if (!m) { at = T.buf.length - T.pos; if (!(await T.more())) throw new Error('JSON'); continue; }
        if (m[0] === '"') {
          let e = m.index + 1;
          for (;;) {
            e = T.buf.indexOf('"', e);
            if (e < 0) { const from = m.index - T.pos; const seen = T.buf.length - T.pos; if (!(await T.more())) throw new Error('JSON'); m.index = T.pos + from; e = T.pos + Math.max(from + 1, seen); continue; }
            let back = 0; while (T.buf[e - 1 - back] === '\\') back++;
            if (back % 2 === 0) break;
            e++;
          }
          at = e + 1 - T.pos;
          if (!depth) return e + 1;
          continue;
        }
        depth += m[0] === '{' || m[0] === '[' ? 1 : -1;
        at = m.index + 1 - T.pos;
        if (!depth) return m.index + 1;
      }
    }
    async function skipSpace(T) { for (;;) { const m = /[^\s,:]/g; m.lastIndex = T.pos; const f = m.exec(T.buf); if (f) { T.pos = f.index; return f[0]; } T.pos = T.buf.length; if (!(await T.more())) return ''; } }

    async function readJson(blob, info, report) {
      const T = await textOf(blob, report);
      if (T.buf.charCodeAt(0) === 0xfeff) T.pos = 1;
      let B = null; let X = null; const head = {}; const early = [];
      const begin = async () => {
        const said = String(head.schemaIdentifier || head.fileSchema || head.schemaIdentifiers || '');
        X = await schemaOf(releaseIn(said) || 'IFC4');
        const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map(String);
        info.header = { time: head.timeStamp ? String(head.timeStamp) : '', system: String(head.originatingSystem || ''), preprocessor: String(head.preprocessorVersion || ''), organization: list(head.organization), author: list(head.author) };
        B = stepBuilder(X, info);
      };
      const items = async () => {
        T.pos++;
        for (;;) {
          const c = await skipSpace(T);
          if (c === ']') { T.pos++; return; }
          if (!c) throw new Error('JSON');
          const e = await jsonEnd(T);
          const v = JSON.parse(T.buf.slice(T.pos, e)); T.pos = e;
          object(v, null);
        }
      };
      const c = await skipSpace(T);
      if (c === '[') { await begin(); await items(); } else if (c === '{') {
        T.pos++;
        for (;;) {
          const k = await skipSpace(T);
          if (!k) throw new Error('JSON');
          if (k === '}') break;
          let e = await jsonEnd(T); const key = JSON.parse(T.buf.slice(T.pos, e)); T.pos = e;
          const v = await skipSpace(T);
          if (key === 'data' && v === '[') { await begin(); await items(); continue; }
          e = await jsonEnd(T); head[key] = JSON.parse(T.buf.slice(T.pos, e)); T.pos = e;
        }
        // One object, the project with everything in it, as the repository's Java test set has it.
        if (!B) { if (!/^Ifc[A-Z]/.test(String(head.type))) throw new Error('notifcjson'); early.push(Object.assign({}, head)); head.timeStamp = ''; await begin(); object(early[0], null); }
      } else throw new Error('notifcjson');
      if (!B.facts.entities) throw new Error('notifcjson');
      return { bytes: B.finish(), facts: B.facts, release: X.release, version: 'ifcJSON ' + (head.version || '4') };

      function keyOf(s) { const m = UUID.exec(String(s)); return m ? shortGuid((m[1] + m[2] + m[3] + m[4] + m[5]).toLowerCase()) : String(s); }
      /** An object that is an entity or points at one: its STEP id, 0 when it is neither. @param {any} o @param {string|null} said the class its place says */
      function object(o, said) {
        if (typeof o === 'string') return B.idOf(keyOf(o));
        if (!o || typeof o !== 'object' || Array.isArray(o)) return 0;
        const to = o.ref !== undefined ? o.ref : o.href;
        if (to !== undefined) return B.idOf(keyOf(to));
        const c = X.cls(o.type || said || '');
        if (!c || c.abstract) { B.count(B.facts.skipped, String(o.type || said || '?')); return 0; }
        const key = o.globalId === undefined ? o.GlobalId : o.globalId;
        const id = key ? B.idOf(keyOf(key)) : B.fresh();
        if (B.isDefined(id)) return id;
        // Only a pointer with its class: the entity is somewhere else, or nowhere.
        B.claim(id);
        const args = new Array(c.attrs.length).fill(undefined);
        for (const name in o) {
          if (name === 'type') continue;
          const low = name.toLowerCase();
          if (low === 'globalid') { if (c.rooted) args[c.byName.get(low)] = stepText(keyOf(o[name])); continue; }
          const i = c.byName.get(low); const inv = c.inv.get(low);
          if (i !== undefined) {
            const a = c.attrs[i];
            if (a.derived || o[name] === null || o[name] === undefined) continue;
            const v = value(o[name], X.kind(a.type));
            if (v === undefined) B.count(B.facts.values, c.name + '.' + a.name); else if (!(v === '()' && (a.optional || X.kind(a.type).low))) args[i] = v;
          } else if (inv) {
            for (const x of Array.isArray(o[name]) ? o[name] : [o[name]]) { const other = object(x, inv.entity); if (other) B.answered(other, inv.forAttribute, id); }
          } else if (low !== 'dimensions') B.count(B.facts.attributes, c.name + '.' + name);
        }
        B.done(id, c, args);
        return id;
      }
      /** The value inside {type, value}; the README of the format also has booleanValue and stringValue. */
      function inside(o) { const k = 'value' in o ? 'value' : Object.keys(o).find((n) => /value$/i.test(n)); return k === undefined ? undefined : o[k]; }
      function value(v, k) {
        if (k.k === 'list') {
          if (v && typeof v === 'object' && !Array.isArray(v) && !v.ref && inside(v) !== undefined && X.kind(k.of).k !== 'entity' && X.kind(k.of).k !== 'select') v = inside(v);
          const out = [];
          for (const x of Array.isArray(v) ? v : [v]) { if (x === null) continue; const s = value(x, X.kind(k.of)); if (s !== undefined) out.push(s); else if (X.kind(k.of).k !== 'entity' && X.kind(k.of).k !== 'select') return undefined; }
          return '(' + out.join(',') + ')';
        }
        if (k.k === 'entity') { const id = object(v, k.name); return id ? B.ref(id) : undefined; }
        if (k.k === 'select') {
          if (typeof v === 'string') return B.ref(object(v, null));
          if (!v || typeof v !== 'object') return undefined;
          const t = v.type && !X.cls(v.type) ? X.type(v.type) : null;
          if (!t) { const id = object(v, null); return id ? B.ref(id) : undefined; }
          const s = inside(v) === undefined ? undefined : value(inside(v), X.kind({ k: 'named', name: t.name }));
          return s === undefined ? undefined : t.name.toUpperCase() + '(' + s + ')';
        }
        if (v && typeof v === 'object') v = inside(v);
        return v === undefined || v === null || typeof v === 'object' ? undefined : simpleFrom(k, v);
      }
    }

    // ---- reading STEP, for the writers -------------------------------------------------------------------------------------
    /** Where every record of a STEP file is, how often each is pointed at, and its header. */
    function scanStep(b) {
      const n = b.length; const head = new TextDecoder('latin1').decode(b.subarray(0, Math.min(n, 65536)));
      const dataAt = head.search(/DATA\s*(\([^)]*\))?\s*;/);
      if (!/ISO-10303-21/.test(head.slice(0, 2048)) || dataAt < 0) throw new Error('notifc');
      let cap = 1 << 16; let ids = new Float64Array(cap); let types = new Uint32Array(cap); let starts = new Uint32Array(cap); let ends = new Uint32Array(cap);
      const names = []; const byName = new Map(); let count = 0;
      const grown = (a) => { const c = new (/** @type {any} */ (a.constructor))(cap); c.set(a); return c; };
      for (let i = head.indexOf(';', dataAt) + 1; i < n;) {
        const c = b[i];
        if (c === 47 && b[i + 1] === 42) { i += 2; while (i < n && !(b[i] === 42 && b[i + 1] === 47)) i++; i += 2; continue; }
        if (c === 69 && b[i + 1] === 78 && b[i + 2] === 68) break; // ENDSEC
        if (c !== 35) { i++; continue; }
        let id = 0; i++;
        while (b[i] >= 48 && b[i] <= 57) id = id * 10 + b[i++] - 48;
        while (i < n && b[i] !== 61) i++;
        i++; while (i < n && b[i] <= 32) i++;
        let name = ''; while (i < n && b[i] !== 40 && b[i] > 32) name += String.fromCharCode(b[i++]);
        while (i < n && b[i] !== 40) i++;
        if (count === cap) { cap *= 2; ids = grown(ids); types = grown(types); starts = grown(starts); ends = grown(ends); }
        let t = byName.get(name); if (t === undefined) { byName.set(name, t = names.length); names.push(name.toUpperCase()); }
        ids[count] = id; types[count] = t; starts[count] = i;
        for (let text = false; i < n; i++) { if (b[i] === 39) text = !text; else if (b[i] === 59 && !text) break; }
        ends[count++] = i++;
      }
      const at = new Map(); for (let k = 0; k < count; k++) at.set(ids[k], k);
      const uses = new Uint32Array(count);
      for (let k = 0; k < count; k++) for (let i = starts[k], text = false; i < ends[k]; i++) {
        if (b[i] === 39) text = !text; else if (b[i] === 35 && !text) { let id = 0; while (b[i + 1] >= 48 && b[i + 1] <= 57) id = id * 10 + b[++i] - 48; const j = at.get(id); if (j !== undefined) uses[j]++; }
      }
      const schema = (/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i.exec(head) || ['', ''])[1].toUpperCase();
      return { b, ids, types, starts, ends, names, count, at, uses, schema, header: head.slice(0, dataAt) };
    }
    function unescaped(s) {
      s = s.replace(/''/g, "'");
      if (s.indexOf('\\') < 0) return s;
      return s.replace(/\\X2\\([0-9A-Fa-f]*)\\X0\\|\\X4\\([0-9A-Fa-f]*)\\X0\\|\\X\\([0-9A-Fa-f]{2})|\\S\\(.)|\\P[A-I]\\|\\\\/g, (m, x2, x4, x, up) => {
        if (x2 !== undefined) return (x2.match(/.{4}/g) || []).map((h) => String.fromCharCode(parseInt(h, 16))).join('');
        if (x4 !== undefined) return (x4.match(/.{8}/g) || []).map((h) => charOf(parseInt(h, 16))).join('');
        if (x !== undefined) return String.fromCharCode(parseInt(x, 16));
        return up !== undefined ? String.fromCharCode(up.charCodeAt(0) + 128) : m === '\\\\' ? '\\' : '';
      });
    }
    const utf8 = new TextDecoder('utf-8', { fatal: true }); const latin = new TextDecoder('latin1');
    const TOKEN = /\s*(?:'([^']*(?:''[^']*)*)'|#(\d+)|\.([A-Za-z_][A-Za-z0-9_]*)\.|"([0-9A-Fa-f]*)"|([-+]?\d[\d.]*(?:[Ee][-+]?\d+)?)|([$*])|([A-Za-z_]\w*)\s*\(|([(),]))/y;
    /** A record's attributes: null, '*' as {d}, {s}, {r}, {e}, {b}, {n}, {t, v} and arrays. */
    function recordOf(F, k) {
      const bytes = F.b.subarray(F.starts[k], F.ends[k]); let s;
      try { s = utf8.decode(bytes); } catch (_e) { s = latin.decode(bytes); }
      if (s.indexOf('/*') >= 0) s = s.replace(/\/\*[^']*?\*\//g, '');
      TOKEN.lastIndex = 0;
      const root = []; const stack = [root]; let list = root;
      for (let m = TOKEN.exec(s); m; m = TOKEN.exec(s)) {
        if (m[1] !== undefined) list.push({ s: unescaped(m[1]) });
        else if (m[2] !== undefined) list.push({ r: Number(m[2]) });
        else if (m[3] !== undefined) list.push({ e: m[3].toUpperCase() });
        else if (m[4] !== undefined) list.push({ b: m[4].toUpperCase() });
        else if (m[5] !== undefined) list.push({ n: m[5] });
        else if (m[6] !== undefined) list.push(m[6] === '$' ? null : { d: 1 });
        else if (m[7] !== undefined) { const t = { t: m[7].toUpperCase(), v: [] }; list.push(t); stack.push(t.v); list = t.v; } else if (m[8] === '(') { const l = []; list.push(l); stack.push(l); list = l; } else if (m[8] === ')') { stack.pop(); list = stack[stack.length - 1]; if (!list || list === root) break; }
        if (TOKEN.lastIndex >= s.length) break;
      }
      return root[0] || [];
    }
    const refsIn = (v, out) => { if (Array.isArray(v)) for (const x of v) refsIn(x, out); else if (v && v.r !== undefined) out.push(v.r); else if (v && v.t) refsIn(v.v, out); return out; };
    const xmlText = (s) => String(s).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/[&<>"\t\n\r]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#' + c.charCodeAt(0) + ';'));
    const LOGIC = { T: 'true', F: 'false', U: 'unknown' };

    /** What the two writers share: the file, its schema, what is left out, and the output in pieces. */
    async function writerOf(blob, info, report) {
      const F = scanStep(new Uint8Array(await blob.arrayBuffer()));
      const release = /^IFC2X3/.test(F.schema) ? 'IFC2X3' : /^IFC4X/.test(F.schema) ? 'IFC4X3' : /^IFC4/.test(F.schema) ? 'IFC4' : '';
      if (!release || release === 'IFC2X3' && info.form === 'xml') throw new Error('schema:' + F.schema);
      const X = await schemaOf(release); const encoder = new TextEncoder();
      const clsOf = F.names.map((n) => X.cls(n)); const facts = { entities: 0, skipped: {}, lost: {}, dangling: 0 };
      const parts = []; let chunk = []; let size = 0;
      const W = {
        F, X, release, facts, cls: (k) => clsOf[F.types[k]], written: new Uint8Array(F.count),
        /** The record a value points at: -1 when it is missing or of a class the schema lacks. */
        to(v) { const k = F.at.get(v.r); if (k === undefined || !W.cls(k)) { facts.dangling++; return -1; } return k; },
        put(s) { chunk.push(s); size += s.length; if (size > 1 << 20) W.flush(); },
        flush() { if (size) { parts.push(encoder.encode(chunk.join(''))); chunk = []; size = 0; } },
        lose(name) { facts.lost[name] = (facts.lost[name] || 0) + 1; },
        blob(type) { W.flush(); return new Blob(parts, { type }); },
        step(k) { if (k % 20000 === 0) report(k / F.count); },
      };
      for (let k = 0; k < F.count; k++) if (!W.cls(k)) facts.skipped[F.names[F.types[k]]] = (facts.skipped[F.names[F.types[k]]] || 0) + 1;
      const h = recordHeader(F.header);
      return Object.assign(W, { header: h });
    }
    /** FILE_DESCRIPTION and FILE_NAME of a header. */
    function recordHeader(text) {
      const bytes = new TextEncoder().encode(text); const get = (name) => { const i = text.search(new RegExp(name + '\\s*\\(')); if (i < 0) return []; let j = text.indexOf('(', i); const from = j; for (let q = false; j < text.length; j++) { if (text[j] === "'") q = !q; else if (text[j] === ';' && !q) break; } return recordOf({ b: bytes, starts: [new TextEncoder().encode(text.slice(0, from)).length], ends: [new TextEncoder().encode(text.slice(0, j)).length] }, 0); };
      const one = (v) => (v && v.s) || ''; const many = (v) => (Array.isArray(v) ? v : [v]).map(one).filter(Boolean);
      const d = get('FILE_DESCRIPTION'); const n = get('FILE_NAME');
      return { documentation: many(d[0]), name: one(n[0]), time: one(n[1]), author: many(n[2]), organization: many(n[3]), preprocessor: one(n[4]), system: one(n[5]), authorization: one(n[6]) };
    }

    // ---- writing ifcXML ----------------------------------------------------------------------------------------------------
    const xmlNumber = (n) => n.replace(/^\+/, '').replace(/\.(?=E|$)/i, '');
    async function writeXml(blob, info, report) {
      const W = await writerOf(blob, info, report); const { F, X } = W;
      // The objects each relationship stands under: its side that ifcXML leaves out.
      /** @type {Map<number, Array<[any, number]>>} */ const under = new Map(); const home = new Map();
      for (let k = 0; k < F.count; k++) {
        const c = W.cls(k); if (!c) continue;
        const i = X.left(c); if (i < 0) continue;
        const v = recordOf(F, k)[i];
        for (const id of refsIn(v, [])) {
          const o = F.at.get(id); const oc = o === undefined ? null : W.cls(o); let place = null;
          if (oc) for (const list of X.written(oc).values()) for (const w of list) if (w.attr === c.attrs[i].name && c.up.has(w.entity)) place = w;
          if (!place) { if (o !== undefined) W.lose(c.name + '.' + c.attrs[i].name); continue; }
          F.uses[o]--;
          if (!under.has(o)) under.set(o, []);
          under.get(o).push([place, k]);
          home.set(k, (home.get(k) || 0) + 1);
        }
      }
      const inside = (k) => home.has(k) || F.uses[k] === 1;
      const needsId = (k) => !inside(k) || F.uses[k] + (home.get(k) || 0) > 1;
      /** An entity as an element: whole where it belongs, else a reference. @param {string} tag @param {string|null} said the class its place says */
      function entity(k, tag, said, depth) {
        const c = W.cls(k); const type = said !== null && c.name !== said ? ` xsi:type="${c.name}"` : '';
        if (W.written[k] || (depth && !inside(k)) || depth > 400) { W.put(`<${tag}${type} ref="i${F.ids[k]}" xsi:nil="true"/>`); return; }
        W.written[k] = 1; W.facts.entities++;
        let open = `<${tag}${type}`;
        if (needsId(k) || !depth) open += ` id="i${F.ids[k]}"`;
        const args = recordOf(F, k); const out = X.left(c); const kids = [];
        for (let i = 0; i < c.attrs.length; i++) {
          const a = c.attrs[i]; const v = args[i];
          if (a.derived || v === null || v === undefined || v.d || i === out) continue;
          if (X.asElement(a)) { kids.push([a, v]); continue; }
          const s = simple(v, X.kind(a.type), c.name + '.' + a.name);
          if (s !== null) open += ` ${a.name}="${s}"`;
        }
        const mine = under.get(k) || [];
        if (!kids.length && !mine.length) { W.put(open + '/>'); return; }
        W.put(open + '>');
        // The XSD's order: class by class from the top, each with its own attributes first and then the relationships under it.
        const invs = X.written(c);
        for (const n of c.chain) {
          for (const [a, v] of kids) if (a.owner === n) attribute(a, v, depth);
          for (const w of invs.get(n) || []) {
            const list = mine.filter((x) => x[0].name === w.name).map((x) => x[1]);
            if (!list.length) continue;
            const base = X.cls(w.entity).name;
            if (w.one) for (const r of list) entity(r, w.name, base, depth + 1);
            else { W.put(`<${w.name}>`); for (const r of list) entity(r, W.cls(r).name, null, depth + 1); W.put(`</${w.name}>`); }
          }
        }
        W.put(`</${tag}>`);
      }
      function attribute(a, v, depth) {
        const k = X.kind(a.type);
        if (k.k === 'entity') { const to = v.r === undefined ? -1 : W.to(v); if (to >= 0) entity(to, a.name, k.name, depth + 1); return; }
        if (k.k === 'simple') { if (v.b !== undefined) { const h = hexOf(v.b); W.put(`<${a.name}${h.extra ? ` extraBits="${h.extra}"` : ''}>${h.hex}</${a.name}>`); } return; }
        const nested = k.k === 'list' && X.kind(k.of).k === 'list';
        const size = nested && a.name !== 'InnerCoordIndices' ? ` ifc:arraySize="${v.length} ${(v[0] || []).length}"` : '';
        W.put(`<${a.name}${size}>`);
        if (a.name === 'InnerCoordIndices') for (const x of v) W.put(`<Seq-IfcPositiveInteger-wrapper>${x.map((y) => y.n).join(' ')}</Seq-IfcPositiveInteger-wrapper>`);
        else { let inner = k; let of = a.type; while (inner.k === 'list') { of = inner.of; inner = X.kind(of); } for (const x of nested ? v.flat() : Array.isArray(v) ? v : [v]) member(x, inner, of, depth); }
        W.put(`</${a.name}>`);
      }
      function member(v, k, of, depth) {
        if (!v) return;
        if (v.r !== undefined) { const to = W.to(v); if (to >= 0) entity(to, W.cls(to).name, null, depth + 1); return; }
        const t = v.t ? X.type(v.t) : null; const name = t ? t.name : of.name; const kind = t ? X.kind({ k: 'named', name }) : k;
        const x = t ? v.v[0] : v;
        if (!name || x === undefined) { W.lose(v.t || '?'); return; }
        if (kind.k === 'list' && X.kind(kind.of).k === 'entity') { W.put(`<${name}-wrapper>`); for (const y of x) member(y, X.kind(kind.of), kind.of, depth); W.put(`</${name}-wrapper>`); return; }
        if (x && x.b !== undefined) { const h = hexOf(x.b); W.put(`<${name}-wrapper${h.extra ? ` extraBits="${h.extra}"` : ''}>${h.hex}</${name}-wrapper>`); return; }
        const s = simple(x, kind, name); if (s !== null) W.put(`<${name}-wrapper>${s}</${name}-wrapper>`);
      }
      function simple(v, k, name) {
        if (Array.isArray(v)) {
          const deep = v.some(Array.isArray); const inner = deep ? X.kind(X.kind(k.of).of) : k.k === 'list' ? X.kind(k.of) : k;
          if (deep && X.kind(k.of).low !== X.kind(k.of).high && v.length > 1) W.lose(name);
          return (deep ? v.flat() : v).map((x) => { const s = simple(x, inner, name) || ''; return inner.name === 'STRING' ? s.replace(/ /g, '\u00a0') : s; }).join(' ');
        }
        if (!v) return null;
        if (v.t) return simple(v.v[0], k, name);
        if (v.s !== undefined) return xmlText(v.s);
        if (v.n !== undefined) return xmlNumber(v.n);
        if (v.b !== undefined) return hexOf(v.b).hex;
        if (v.e !== undefined) return k.k === 'enum' ? v.e.toLowerCase() : LOGIC[v.e] || null;
        return null;
      }
      function hexOf(b) { let extra = Number(b[0]) || 0; let hex = b.slice(1); if (hex.length % 2) { hex = '0' + hex; extra += 4; } return { hex, extra }; }

      const [ns, xsd] = NAMESPACE[W.release]; const h = W.header; const time = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/.exec(h.time);
      W.put(`<?xml version="1.0" encoding="UTF-8"?>\n<ifcXML xmlns="${ns}" xmlns:ifc="${ns}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="${ns} ${xsd}">\n<header>`);
      const said = { name: h.name, time_stamp: time ? time[0] : info.created, author: h.author.join(', '), organization: h.organization.join(', '), preprocessor_version: info.app, originating_system: h.system, authorization: h.authorization, documentation: h.documentation.join('\n') };
      for (const n in said) if (said[n]) W.put(`<${n}>${xmlText(said[n])}</${n}>`);
      W.put('</header>\n');
      // An entity inside another is written there. What is left at the end (records that only point at each other) stands on its own, with
      // the id that every reference to it already uses.
      for (let k = 0; k < F.count; k++) { W.step(k); if (W.cls(k) && !W.written[k] && !inside(k)) { entity(k, W.cls(k).name, null, 0); W.put('\n'); } }
      for (let k = 0; k < F.count; k++) if (W.cls(k) && !W.written[k]) { entity(k, W.cls(k).name, null, 0); W.put('\n'); }
      W.put('</ifcXML>\n');
      return { blob: W.blob('application/xml'), facts: W.facts, schema: F.schema };
    }

    // ---- writing ifcJSON ---------------------------------------------------------------------------------------------------
    async function writeJson(blob, info, report) {
      const W = await writerOf(blob, info, report); const { F, X } = W;
      const seed = info.name + W.header.time;
      const keys = new Map(); const keyOf = (k) => {
        if (keys.has(k)) return keys.get(k);
        const c = W.cls(k); let g = '';
        if (c.rooted) { const v = recordOf(F, k)[0]; g = v && v.s ? longGuid(v.s) : ''; }
        if (!g) { const h = hashed(seed + '#' + F.ids[k]); g = dashed(h.slice(0, 12) + '8' + h.slice(13, 16) + 'a' + h.slice(17)); }
        keys.set(k, g); return g;
      };
      // The relationships that point at each object, which the form also writes from the object's side.
      const inverse = new Map();
      for (let k = 0; k < F.count; k++) {
        const c = W.cls(k); if (!c || !c.relation) continue;
        recordOf(F, k).forEach((v, i) => { for (const id of refsIn(v, [])) { const o = F.at.get(id); const oc = o === undefined ? null : W.cls(o); if (!oc || !oc.rooted || !c.attrs[i]) continue; for (const inv of oc.inv.values()) if (inv.forAttribute === c.attrs[i].name && c.up.has(inv.entity.toUpperCase())) { if (!inverse.has(o)) inverse.set(o, new Map()); const m = inverse.get(o); if (!m.has(inv.name)) m.set(inv.name, []); m.get(inv.name).push(k); } } });
      }
      const small = (s) => s[0].toLowerCase() + s.slice(1);
      const inside = (k) => !W.cls(k).rooted && F.uses[k] === 1;
      const number = (n) => n.replace(/^\+/, '').replace(/^(-?)0+(?=\d)/, '$1').replace(/\.(?=E|$)/i, '.0');
      const point = (k) => `{"type":"${W.cls(k).name}","ref":${JSON.stringify(keyOf(k))}}`;
      function entity(k, depth) {
        if (depth && (W.written[k] || !inside(k) || depth > 400)) return point(k);
        W.written[k] = 1; W.facts.entities++;
        const c = W.cls(k); const args = recordOf(F, k);
        let s = `{"type":"${c.name}"`;
        if (c.rooted || !depth) s += `,"globalId":${JSON.stringify(keyOf(k))}`;
        for (let i = 0; i < c.attrs.length; i++) {
          const a = c.attrs[i]; const v = args[i];
          if (a.derived || v === null || v === undefined || v.d || (c.rooted && a.name === 'GlobalId')) continue;
          const x = value(v, X.kind(a.type), depth);
          if (x !== null) s += `,"${small(a.name)}":${x}`;
        }
        for (const [name, list] of inverse.get(k) || []) s += `,"${small(name)}":[${list.map(point).join(',')}]`;
        return s + '}';
      }
      function value(v, k, depth) {
        if (v === null || v === undefined || v.d) return null;
        if (Array.isArray(v)) { const inner = k.k === 'list' ? X.kind(k.of) : k; return '[' + v.map((x) => value(x, inner, depth)).filter((x) => x !== null).join(',') + ']'; }
        if (v.r !== undefined) { const to = W.to(v); return to < 0 ? null : entity(to, depth + 1); }
        if (v.t) { const t = X.type(v.t); if (!t) { W.lose(v.t); return null; } const x = value(v.v[0], X.kind({ k: 'named', name: t.name }), depth); return x === null ? null : `{"type":"${t.name}","value":${x}}`; }
        if (v.s !== undefined) return JSON.stringify(v.s);
        if (v.n !== undefined) return number(v.n);
        if (v.b !== undefined) return JSON.stringify(v.b);
        return k.k === 'enum' ? JSON.stringify(v.e) : v.e === 'T' ? 'true' : v.e === 'F' ? 'false' : '"UNKNOWN"';
      }
      const time = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/.exec(W.header.time);
      W.put(`{\n"type":"ifcJSON",\n"version":"0.0.1",\n"schemaIdentifier":${JSON.stringify(F.schema)},\n"originatingSystem":${JSON.stringify(W.header.system)},\n"preprocessorVersion":${JSON.stringify(info.app)},\n"timeStamp":"${time ? time[0] : info.created}",\n"data":[`);
      let first = true;
      const top = (k) => { const s = entity(k, 0); W.put((first ? '\n' : ',\n') + s); first = false; };
      // The objects first and the relationships last, as the repository's own converter writes them.
      for (const relations of [false, true]) for (let k = 0; k < F.count; k++) { W.step(k); const c = W.cls(k); if (c && c.relation === relations && !W.written[k] && !inside(k)) top(k); }
      for (let k = 0; k < F.count; k++) if (W.cls(k) && !W.written[k]) top(k);
      W.put('\n]\n}\n');
      return { blob: W.blob('application/json'), facts: W.facts, schema: F.schema };
    }

    // What engines/ifc-measures-worker builds on, which adds jobs of its own (IfcFormsMore).
    self.IfcForms = { schemaOf, scanStep, recordOf, stepText, simpleFrom, guidFrom: (key) => shortGuid(hashed(key)) };
    self.onmessage = async (ev) => {
      const msg = ev.data || {}; if (!msg.job) return;
      let last = 0;
      const report = (share) => { if (share - last > 0.01) { last = share; self.postMessage({ progress: share }); } };
      try {
        const run = { 'read-xml': readXml, 'read-json': readJson, 'write-xml': writeXml, 'write-json': writeJson }[msg.job] || (self.IfcFormsMore || {})[msg.job];
        const result = await run(msg.blob, msg.info, report);
        self.postMessage({ ok: true, result }, result.bytes ? [result.bytes.buffer] : []);
      } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); }
    };
    self.postMessage({ ready: true });
  }

  // The page's side is engines/ifc-forms (src/engines/ifc/ifc-forms.js).
  D.define('engines/ifc-forms-worker', [], () => ({ source: () => D.workers.functionSource(dataspatiumIfcFormsWorker) }));
})();
