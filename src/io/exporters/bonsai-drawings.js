// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A copy of a model whose drawings open as drawings in Bonsai (P-864, B-288; Exportera's format model-drawings-bonsai). The app keeps a
 * drawing IFC's own way (B-134, B-147): a camera with its view volume as a 'Box', the view and the scale in its sub-context, texts and
 * signs as annotations. Bonsai opens a drawing only when it finds more, which this writes into the copy and nowhere else:
 * - a body of the view volume, an IfcBlock in an IfcCsgSolid in Model/Body/MODEL_VIEW, from the camera to the far end;
 * - its property set EPset_Drawing with the view, the scale and what is drawn, the paths those Bonsai fills with its own files;
 * - the file the drawing is written to, as the drawing's document reference;
 * - a sheet's references to its layout, its title block and its drawings, of which Bonsai makes the sheet;
 * - in the drawing's group only what is drawn; the elements a rule has chosen are named in the set (Include) instead;
 * - a label with its leader as one shape, and a reflected ceiling's camera turned as Bonsai has it; and in IFC4 a header that does not say ReferenceView, which would leave the walls uncut (F659).
 * A drawing that already has such a body is another program's, and is left as it is. The model in the app is never changed.
 * The STEP text is changed in a worker (data/step-attr's way of writing a text), and all else in the file stays character for character.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumBonsaiWorker() {
    'use strict';
    /** The file's statements: id, class and where each stands, and the records' order. @param {string} text */
    function scan(text) {
      var at = new Map(); var by = new Map(); var most = 0; var n = text.length; var i = 0; var last = 0;
      while (i < n) {
        var c = text.charCodeAt(i);
        if (c <= 32) { i++; continue; }
        if (c === 47 && text.charCodeAt(i + 1) === 42) { var e = text.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
        var s = i; var inStr = false;
        while (i < n) { c = text.charCodeAt(i); if (c === 39) inStr = !inStr; else if (c === 59 && !inStr) break; i++; }
        if (text.charCodeAt(s) === 35) {
          var m = /^#(\d+)\s*=\s*([A-Za-z][A-Za-z0-9_]*)\s*\(/.exec(text.slice(s, Math.min(i, s + 120)));
          if (m) { var r = { id: Number(m[1]), cls: m[2].toUpperCase(), from: s, open: s + m[0].length, to: i }; at.set(r.id, r); if (r.id > most) most = r.id; if (!by.has(r.cls)) by.set(r.cls, []); by.get(r.cls).push(r); last = i + 1; }
        }
        i++;
      }
      return { at: at, by: by, most: most, last: last };
    }
    /** A list's parts as they stand, split at its own commas. @param {string} s */
    function split(s) {
      var out = []; var depth = 0; var inStr = false; var start = 0;
      for (var i = 0; i < s.length; i++) {
        var c = s[i];
        if (c === "'") inStr = !inStr; else if (inStr) continue; else if (c === '(') depth++; else if (c === ')') depth--; else if (c === ',' && !depth) { out.push(s.slice(start, i).trim()); start = i + 1; }
      }
      var rest = s.slice(start).trim(); if (rest || out.length) out.push(rest);
      return out;
    }
    /** A record's attributes as they stand. */
    function args(text, r) { return split(text.slice(r.open, text.lastIndexOf(')', r.to))); }
    /** The parts of a list in brackets, or none. @param {string} s */
    function list(s) { return s && s[0] === '(' ? split(s.slice(1, -1)) : []; }
    /** @param {string} s @returns {number} the id a reference has, 0 for anything else */
    function ref(s) { var m = /^#(\d+)$/.exec(s || ''); return m ? Number(m[1]) : 0; }
    /** A STEP string's text. @param {string} raw */
    function plain(raw) {
      if (!raw || raw[0] !== "'") return '';
      return raw.slice(1, -1).replace(/''/g, "'").replace(/\\X2\\([0-9A-Fa-f]*)\\X0\\|\\X4\\([0-9A-Fa-f]*)\\X0\\|\\X\\([0-9A-Fa-f]{2})|\\S\\([\s\S])|\\\\/g, function (all, x2, x4, x1, s1) {
        var out = ''; var k;
        if (x2 !== undefined) { for (k = 0; k + 3 < x2.length; k += 4) out += String.fromCharCode(parseInt(x2.slice(k, k + 4), 16)); return out; }
        if (x4 !== undefined) { for (k = 0; k + 7 < x4.length; k += 8) out += String.fromCodePoint(Math.min(0x10FFFF, parseInt(x4.slice(k, k + 8), 16))); return out; }
        return x1 !== undefined ? String.fromCharCode(parseInt(x1, 16)) : s1 !== undefined ? String.fromCharCode(s1.charCodeAt(0) + 128) : '\\';
      });
    }
    /** A text as a STEP string. @param {string} s */
    function quoted(s) {
      return "'" + Array.from(s).map(function (c) { var p = c.codePointAt(0) || 0; return p > 0xFFFF ? '\\X4\\' + p.toString(16).toUpperCase().padStart(8, '0') + '\\X0\\' : p < 32 || p > 126 ? '\\X2\\' + p.toString(16).toUpperCase().padStart(4, '0') + '\\X0\\' : c === "'" ? "''" : c === '\\' ? '\\\\' : c; }).join('') + "'";
    }
    /** A new GlobalId: 128 random bits in IFC's 22 characters. */
    function guid() {
      var b = crypto.getRandomValues(new Uint8Array(22)); var abc = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
      return Array.from(b, function (x, i) { return abc[x & (i ? 63 : 3)]; }).join('');
    }
    /** A name as a file's, on every system. @param {string} s */
    function fileName(s) { return s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/, '').trim().slice(0, 120) || 'ritning'; }
    /** A number as a REAL. @param {number} v */
    function real(v) { var s = String(Math.round(v * 1e9) / 1e9).toUpperCase(); var p = s.split('E'); return (p[0].indexOf('.') < 0 ? p[0] + '.' : p[0]) + (p[1] ? 'E' + p[1] : ''); }

    /**
     * The copy. @param {string} text the IFC file @param {{papers?: Record<string, string>}} o the paper of each sheet by its identification
     * @returns {{text: string, made: string[], kept: string[], left: string[], sheets: string[]}}
     */
    function dress(text, o) {
      var f = scan(text); var all = function (cls) { return f.by.get(cls) || []; }; var of = function (r) { return args(text, r); }; var next = f.most; var add = []; var changed = new Map();
      var put = function (body) { next++; add.push('#' + next + '=' + body + ';'); return '#' + next; };
      var change = function (r, a) { changed.set(r.id, '#' + r.id + '=' + r.cls + '(' + a.join(',') + ')'); };
      var made = []; var kept = []; var left = []; var sheets = []; var ours = new Map(); var files = new Set(); var gone = new Set(); var held = new Set();
      // The representations that something else than their product names, such as a layer, stay.
      ['IFCPRESENTATIONLAYERASSIGNMENT', 'IFCPRESENTATIONLAYERWITHSTYLE', 'IFCSHAPEASPECT'].forEach(function (cls) { all(cls).forEach(function (r) { of(r).forEach(function (x) { list(x).forEach(function (y) { held.add(ref(y)); }); }); }); });
      var isDrawing = function (r) { return !!r && r.cls === 'IFCANNOTATION' && plain(of(r)[4]).toUpperCase() === 'DRAWING'; };
      var body = all('IFCGEOMETRICREPRESENTATIONSUBCONTEXT').find(function (r) { var a = of(r); return plain(a[0]) === 'Body' && plain(a[1]) === 'Model' && a[8] === '.MODEL_VIEW.'; }); var context = body ? '#' + body.id : '';
      var groups = new Map(); all('IFCRELASSIGNSTOGROUP').forEach(function (r) { var g = f.at.get(ref(of(r)[6])); if (g && plain(of(g)[4]).toUpperCase() === 'DRAWING') list(of(r)[4]).forEach(function (x) { if (isDrawing(f.at.get(ref(x)))) groups.set(ref(x), r); }); });
      var documents = new Map(); all('IFCRELASSOCIATESDOCUMENT').forEach(function (r) { var a = of(r); var d = f.at.get(ref(a[5])); if (d && d.cls === 'IFCDOCUMENTREFERENCE') list(a[4]).forEach(function (x) { if (!documents.has(ref(x))) documents.set(ref(x), d); }); });
      all('IFCDOCUMENTREFERENCE').forEach(function (r) { files.add(plain(of(r)[0]).toLowerCase()); });

      all('IFCANNOTATION').filter(isDrawing).forEach(function (r) {
        var a = of(r); var name = plain(a[2]) || 'Ritning'; var shape = f.at.get(ref(a[6]));
        var shapes = shape ? list(of(shape)[2]).map(function (x) { return f.at.get(ref(x)); }).filter(Boolean) : [];
        if (shapes.some(function (x) { return plain(of(x)[2]) === 'CSG'; })) { kept.push(name); return; }
        var box = shapes.find(function (x) { return plain(of(x)[1]) === 'Box'; }); var size = box ? f.at.get(ref(list(of(box)[3])[0])) : null; var view = box ? f.at.get(ref(of(box)[0])) : null; var doc = documents.get(r.id); var rel = groups.get(r.id);
        if (!shape || !size || size.cls !== 'IFCBOUNDINGBOX' || !view || view.cls !== 'IFCGEOMETRICREPRESENTATIONSUBCONTEXT' || !doc || !rel) { left.push(name); return; }
        var v = of(view); var b = of(size); var corner = f.at.get(ref(b[0])); var far = corner ? -Number(list(of(corner)[0])[2]) : NaN; if (!(far > 0)) { left.push(name); return; }
        if (!context) context = put("IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*," + v[6] + ',$,.MODEL_VIEW.,$)');
        // The body begins at the camera, as Bonsai's own does, also when the volume does not.
        var solid = put('IFCCSGSOLID(' + put('IFCBLOCK(' + put('IFCAXIS2PLACEMENT3D(' + b[0] + ',$,$)') + ',' + b[1] + ',' + b[2] + ',' + real(far) + ')') + ')');
        var s = of(shape); s[2] = '(' + list(s[2]).concat(put('IFCSHAPEREPRESENTATION(' + context + ",'Body','CSG',(" + solid + '))')).join(',') + ')'; change(shape, s);

        // What the group holds beside the drawing's own: the elements its rule has chosen, which Bonsai looks for in the set.
        var g = of(rel); var own = []; var chosen = []; list(g[4]).forEach(function (x) { var e = f.at.get(ref(x)); if (e && e.cls === 'IFCANNOTATION') own.push(x); else if (e) chosen.push(plain(of(e)[0])); });
        var over = /REFLECTED/.test(v[8]); var more = own.flatMap(function (x) { return ref(x) === r.id ? [] : suited(f.at.get(ref(x)), over); });
        if (chosen.length || more.length) { g[4] = '(' + own.concat(more).join(',') + ')'; change(rel, g); }
        if (over) { a[5] = turned(a[5]); change(r, a); }

        var share = Number(v[7]); var ratio = share > 0 ? 1 / share : 100; var up = ratio < 1; var n = String(Math.round((up ? 1 / ratio : ratio) * 1000) / 1000); var pair = up ? [n, '1'] : ['1', n];
        var label = function (x) { return 'IFCLABEL(' + quoted(x) + ')'; }; var yes = function (on) { return 'IFCBOOLEAN(' + (on ? '.T.' : '.F.') + ')'; };
        var set = [['TargetView', label(String(v[8]).replace(/\./g, ''))], ['Scale', label(pair.join('/'))], ['HumanScale', label(pair.join(':'))], ['HasUnderlay', yes(false)], ['HasLinework', yes(true)], ['HasAnnotation', yes(true)], ['GlobalReferencing', yes(true)]]
          .concat([['Stylesheet', 'default.css'], ['Markers', 'markers.svg'], ['Symbols', 'symbols.svg'], ['Patterns', 'patterns.svg'], ['ShadingStyles', 'shading_styles.json']].map(function (x) { return [x[0], label('drawings/assets/' + x[1])]; }));
        if (chosen.length) set.push(['Include', 'IFCTEXT(' + quoted(chosen.join(', ')) + ')']);
        var props = set.map(function (x) { return put('IFCPROPERTYSINGLEVALUE(' + quoted(x[0]) + ',$,' + x[1] + ',$)'); });
        put('IFCRELDEFINESBYPROPERTIES(' + quoted(guid()) + ',' + a[1] + ',$,$,(#' + r.id + '),' + put('IFCPROPERTYSET(' + quoted(guid()) + ',' + a[1] + ",'EPset_Drawing',$,(" + props.join(',') + '))') + ')');

        var d = of(doc); var path = plain(d[0]);
        if (!path) { var base = fileName(name); path = 'drawings/' + base + '.svg'; for (var k = 2; files.has(path.toLowerCase()); k++) path = 'drawings/' + base + ' (' + k + ').svg'; files.add(path.toLowerCase()); d[0] = quoted(path); change(doc, d); }
        ours.set(ref(d[4]), path); made.push(name);
      });

      /**
       * An annotation of the drawing as Bonsai draws it. A text and its line become one shape (its TEXT_LEADER), and so does a height with its mark: Bonsai
       * takes away a SECTION_LEVEL without a storey, and stops at a PLAN_LEVEL that is a point. A slope says its own text, and a cloud's mark is a text of its own.
       * `over`: a reflected ceiling's, whose texts turn with its camera. @returns {string[]} the annotations added to the drawing
       */
      function suited(e, over) {
        var a = of(e); var type = plain(a[4]).toUpperCase(); var level = type === 'SECTION_LEVEL' || type === 'PLAN_LEVEL';
        var shape = f.at.get(ref(a[6])); var s = shape ? of(shape) : null; var both = s ? list(s[2]).map(function (x) { return f.at.get(ref(x)); }) : [];
        var words = both.find(function (x) { return x && plain(of(x)[2]) === 'Text'; }); var other = both.find(function (x) { return x && x !== words; }); if (type === 'TEXT' && both.length === 1 && over) { a[5] = turned(a[5]); change(e, a); }
        if (both.length !== 2 || !words || !other || held.has(other.id) || held.has(words.id)) return [];
        var text = of(words); var line = of(other); var literal = f.at.get(ref(list(text[3])[0]));
        if (type === 'FALL' && a[3] === '$' && literal) { a[3] = of(literal)[0]; change(e, a); }
        if (type === 'REVISION_CLOUD') { s[2] = '(#' + other.id + ')'; change(shape, s); return [put('IFCANNOTATION(' + [quoted(guid()), a[1], a[2], '$', quoted('TEXT'), over ? turned(a[5]) : a[5], put('IFCPRODUCTDEFINITIONSHAPE($,$,(#' + words.id + '))')].concat(a.slice(7)).join(',') + ')')]; }
        if (type !== 'TEXT' && !level) return [];
        var spots = pointsOf(line[3]); if (!spots.length) return []; if (level) spots = [[0, 0, 0], spots[0]];
        if (over) { a[5] = turned(a[5]); spots = spots.map(function (p) { return [-p[0], -p[1], p[2]]; }); }
        var path = put('IFCPOLYLINE((' + spots.map(function (p) { return put('IFCCARTESIANPOINT((' + p.map(function (x) { return real(x || 0); }).join(',') + '))'); }).join(',') + '))');
        a[4] = quoted('TEXT_LEADER'); change(e, a);
        text[2] = quoted('Annotation3D'); text[3] = '(' + [path].concat(list(text[3])).join(',') + ')'; change(words, text); gone.add(other.id); s[2] = '(#' + words.id + ')'; change(shape, s);
        return [];
      }
      /** The points of the first line, or the point, of some items: a curve set's, a polyline's or an indexed curve's. @param {string} items @returns {number[][]} */
      function pointsOf(items) {
        var x = f.at.get(ref(list(items)[0])); if (x && /^IFCGEOMETRIC(CURVE)?SET$/.test(x.cls)) x = f.at.get(ref(list(of(x)[0])[0])); if (!x) return [];
        var numbers = function (l) { var p = list(l).map(Number); return p.length === 2 ? p.concat(0) : p; };
        if (x.cls === 'IFCCARTESIANPOINT') return [numbers(of(x)[0])];
        if (x.cls === 'IFCPOLYLINE') return list(of(x)[0]).map(function (q) { var o1 = f.at.get(ref(q)); return o1 ? numbers(of(o1)[0]) : [0, 0, 0]; });
        var held1 = x.cls === 'IFCINDEXEDPOLYCURVE' ? f.at.get(ref(of(x)[0])) : null; return held1 ? list(of(held1)[0]).map(numbers) : [];
      }
      /** A ceiling's camera, or a text on it, turned half a turn about its own axis: Bonsai mirrors the camera, so that its ceiling lies as the plan. The app's has its right to the left. */
      function turned(placement) {
        var l = f.at.get(ref(placement)); var x = l && l.cls === 'IFCLOCALPLACEMENT' ? f.at.get(ref(of(l)[1])) : null; if (!x || x.cls !== 'IFCAXIS2PLACEMENT3D') return placement;
        var p = of(x); var way = f.at.get(ref(p[2])); var d = way ? list(of(way)[0]).map(Number) : [1, 0, 0];
        return put('IFCLOCALPLACEMENT(' + of(l)[0] + ',' + put('IFCAXIS2PLACEMENT3D(' + p[0] + ',' + p[1] + ',' + put('IFCDIRECTION((' + d.map(function (v) { return real(-v || 0); }).join(',') + '))') + ')') + ')');
      }

      // The sheets: what Bonsai makes each of. The drawings' own files are made first, in Bonsai.
      var refsOf = new Map(); all('IFCDOCUMENTREFERENCE').forEach(function (r) { var a = of(r); var i = ref(a[4]); if (i) refsOf.set(i, (refsOf.get(i) || []).concat([a])); });
      all('IFCDOCUMENTINFORMATIONRELATIONSHIP').forEach(function (r) {
        var a = of(r); var sheet = f.at.get(ref(a[2])); var on = list(a[3]).map(ref).filter(function (x) { return ours.has(x); }); if (!sheet || !on.length) return;
        var s = of(sheet); var refs = refsOf.get(sheet.id) || []; if (plain(s[6]).toUpperCase() !== 'SHEET' || refs.some(function (x) { return plain(x[3]) === 'LAYOUT'; })) return;
        var ident = plain(s[0]); var name = plain(s[1]); var paper = (o.papers || {})[ident] || 'A3';
        var point = function (where, what, number) { put('IFCDOCUMENTREFERENCE(' + quoted(where) + ',' + (number ? quoted(String(number)) : '$') + ',$,' + quoted(what) + ',#' + sheet.id + ')'); };
        point('layouts/' + fileName(ident + ' - ' + name) + '.svg', 'LAYOUT', 0); point('layouts/titleblocks/' + paper + '.svg', 'TITLEBLOCK', 0);
        on.forEach(function (x, i) { point(ours.get(x), 'DRAWING', i + 1); }); sheets.push(ident || name);
      });

      if (!made.length) return { text: text, made: made, kept: kept, left: left, sheets: sheets };
      // The changed records where they stood, the new ones after the last.
      var out = []; var from = 0;
      Array.from(changed.keys()).concat(Array.from(gone)).map(function (id) { return f.at.get(id); }).sort(function (x, y) { return x.from - y.from; }).forEach(function (r) { out.push(text.slice(from, r.from), changed.get(r.id) || ''); from = gone.has(r.id) ? r.to + 1 : r.to; });
      out.push(text.slice(from, f.last), '\n' + add.join('\n'), text.slice(f.last)); var whole = out.join('');
      if (/FILE_SCHEMA\s*\(\s*\(\s*'IFC4'/i.test(whole.slice(0, 5000))) whole = whole.slice(0, 5000).replace(/ViewDefinition\s*\[[^\]']*ReferenceView[^\]']*\]/i, 'ViewDefinition [notYetAssigned]') + whole.slice(5000);
      return { text: whole, made: made, kept: kept, left: left, sheets: sheets };
    }
    self.onmessage = function (ev) {
      var msg = ev.data || {}; if (msg.type !== 'dress') return;
      try { var got = dress(new TextDecoder('utf-8').decode(new Uint8Array(msg.bytes)), msg.options || {}); var bytes = new TextEncoder().encode(got.text).buffer; self.postMessage({ ok: true, bytes: bytes, made: got.made, kept: got.kept, left: got.left, sheets: got.sheets }, /** @type {any} */ ([bytes])); } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); }
    };
    self.postMessage({ ready: true });
  }

  D.define('io/exporters/bonsai-drawings', ['data/datasets', 'data/model-drawings', 'platform/turns'], (datasets, drawings, turns) => {
    const t = (key, params) => D.t(key, params);
    /**
     * A copy of an IFC file with what Bonsai needs to open its drawings. @param {Uint8Array} bytes the file, copied @param {{papers?: Record<string, string>}} [options]
     * @returns {Promise<{bytes: Uint8Array, made: string[], kept: string[], left: string[], sheets: string[]}>} the drawings' names: made ready, another program's kept as they are, and those that lack a part
     */
    async function dress(bytes, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      const worker = D.workers.create({ namespace: 'bonsai-drawings', source: D.workers.functionSource(dataspatiumBonsaiWorker), name: 'bonsai-drawings' });
      try {
        return await new Promise((resolve, reject) => {
          worker.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.ready) { worker.postMessage({ type: 'dress', bytes: copy, options }, [copy]); return; }
            if (msg.ok) resolve({ bytes: new Uint8Array(msg.bytes), made: msg.made, kept: msg.kept, left: msg.left, sheets: msg.sheets }); else if (msg.ok === false) reject(new Error(msg.error));
          };
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'Bonsai')));
        });
      } finally { worker.terminate(); }
    }

    /** What the copy leaves out of a definition, as keys of `export.bonsai.lost.*`. @param {any} def the model's drawings @returns {string[]} */
    function lostOf(def) {
      const list = (def && def.drawings) || []; const also = list.flatMap((d) => d.also || []); const every = drawings.flat(list); const out = [];
      if (list.some((d) => d.kind === 'schedule')) out.push('tables');
      if (also.some((x) => x.kind === 'view3d' || x.kind === 'map')) out.push('pictures');
      if (every.some((d) => d.linked && Object.values(d.linked).some(Boolean))) out.push('linked');
      return out;
    }

    /**
     * The file for Exportera: the model's drawings written into a copy by the core's own steps (viz/model-sheets' ifcStepsOf), then made
     * ready for Bonsai. The dataset is untouched. @param {string} id @returns {Promise<{blob: Blob, note: string}>}
     */
    async function make(id) {
      const ds = await datasets.get(id); if (!ds) throw new Error(t('drawing.err.none'));
      const schema = String((ds.model && ds.model.schema) || ''); if (/^IFC2X/i.test(schema)) throw Object.assign(new Error(t('drawing.form.write.schema')), { told: true });
      const [sheets, tools] = [D.require('viz/model-sheets'), await D.ensure(['ai'], () => D.require('ai/write-tools'))];
      const got = await sheets.ifcStepsOf(ds, undefined, { nameOf: drawings.titleOf }); const steps = got.steps.filter((s) => /_drawing$/.test(s.tool));
      if (!steps.length && !got.kept.length) throw Object.assign(new Error(t('drawing.form.write.none')), { told: true });
      let bytes;
      if (steps.length) {
        const cs = tools.create(id);
        for (const s of steps) { const out = tools.call(cs, s.tool, tools.rebase(s.args, cs.refs)); if (!out.ok) throw new Error(`${s.args.name || s.tool}: ${out.error || JSON.stringify(out)}`); }
        bytes = (await D.require('data/ifc-ops').previewChangeset(id, tools.toWheel(cs))).bytes;
      } else bytes = (await D.require('data/model').original(id)).bytes;
      const papers = Object.fromEntries(got.drawings.filter((d) => d.document).map((d) => [d.document, d.paper || 'A3']));
      const copy = await dress(bytes, { papers });
      const note = [t('export.bonsai.done', { n: copy.made.length }), copy.sheets.length ? t('export.bonsai.sheets', { names: copy.sheets.join(', ') }) : '', copy.kept.length ? t('export.bonsai.kept', { names: copy.kept.join(', ') }) : '', copy.left.length ? t('export.bonsai.left', { names: copy.left.join(', ') }) : '',
        ...got.signsGone.map((x) => t('export.bonsai.signs', x)), ...got.symbolsLeft.map((x) => t('drawing.form.write.symbols', x)), ...got.axesLeft.map((x) => t('drawing.form.write.axes.' + x.why, { name: x.name, n: x.n }))].filter(Boolean).join(' ');
      return { blob: await turns.blob(copy.bytes, 'application/x-step'), note };
    }
    return { dress, lostOf, make };
  });
})();
