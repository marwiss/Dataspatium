// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The same cleaned copy as docgen/word-clean makes, of a text document in OpenDocument (.odt, .ott; P-1727). There every tracked change
 * is kept apart from the text, so the text as it stands reads as with each of them accepted; comments, hidden text, index entries, the
 * values of fields, embedded files and whole earlier versions are left out, and only the parts that something still points at go along,
 * with a manifest, facts and settings written anew. Charts and formulas follow, cleaned the same way; other objects leave their picture.
 * Called by word-clean, which lends its tools; a reason not to clean the file is thrown as there.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/odt-clean', ['platform/turns', 'platform/text'], (turns, text) => {
    const esc = text.escapeHtml; const NS = 'urn:oasis:names:tc:opendocument:xmlns:';
    const SORT = 'application/vnd.oasis.opendocument.'; const TEXTS = new Set(['text', 'text-template']); const DRAWN = /^application\/vnd\.oasis\.opendocument\.(?:chart|formula)(?:-template)?$/;
    const every = (/** @type {any} */ root) => /** @type {any[]} */ (Array.from(root.getElementsByTagName('*')));
    /** The short name of a namespace: `text`, `draw`, `loext`, `dc` … whatever prefix the file has. */
    const short = (/** @type {string|null} */ ns) => { const s = String(ns || ''); if (/purl\.org\/dc\//.test(s)) return 'dc'; if (/w3\.org\/1999\/xlink/.test(s)) return 'xlink'; if (/w3\.org\/1999\/xhtml/.test(s)) return 'xhtml'; if (/openoffice\.org\/2009\/office/.test(s)) return 'officeooo'; if (/w3\.org\/2002\/xforms/.test(s)) return 'xforms'; const m = /xmlns:([\w-]+):/.exec(s); return m ? m[1].replace(/-compatible$/, '').replace(/^xsl-fo$/, 'fo').replace(/^drawing$/, 'draw') : ''; };
    const q = (/** @type {any} */ e) => short(e.namespaceURI) + ':' + e.localName;
    const at = (/** @type {any} */ e, name) => { for (const a of /** @type {any[]} */ (Array.from(e.attributes))) if (q(a) === name) return String(a.value); return ''; };
    const node = (/** @type {any} */ e, name) => /** @type {any} */ (Array.from(e.attributes).find((a) => q(a) === name)) || null;
    const all = (root, ...names) => every(root).filter((e) => names.includes(q(e)));
    const up = (/** @type {any} */ e, name) => { for (let p = e.parentElement; p; p = p.parentElement) if (q(p) === name) return p; return null; };
    const unwrap = (/** @type {any} */ e) => { while (e.firstChild) e.parentNode.insertBefore(e.firstChild, e); e.remove(); };
    const said = (/** @type {any} */ e) => String(e.textContent).replace(/\s+/g, ' ').trim();

    /** Fields whose value comes from the one who opens the file, from its facts or from somewhere else: what they show stays as text. */
    const FIELDS = new Set(['author-name', 'author-initials', 'initial-creator', 'creator', 'printed-by', 'printed-date', 'printed-time', 'creation-date', 'creation-time', 'modification-date', 'modification-time', 'editing-cycles', 'editing-duration', 'file-name', 'template-name', 'title', 'subject', 'keywords', 'description', 'user-defined',
      'sender-firstname', 'sender-lastname', 'sender-initials', 'sender-title', 'sender-position', 'sender-email', 'sender-phone-private', 'sender-fax', 'sender-company', 'sender-phone-work', 'sender-street', 'sender-city', 'sender-postal-code', 'sender-country', 'sender-state-or-province',
      'database-display', 'database-name', 'database-row-number', 'dde-connection', 'variable-set', 'variable-get', 'variable-input', 'user-field-get', 'user-field-input', 'expression', 'text-input', 'conditional-text', 'bibliography-mark', 'execute-macro', 'meta', 'meta-field', 'drop-down'].map((x) => 'text:' + x));
    const GONE = new Set(['text:label', 'text:database-next', 'text:database-row-select', 'text:variable-decls', 'text:user-field-decls', 'text:dde-connection-decls', 'text:alphabetical-index-auto-mark-file', 'office:dde-source', 'form:connection-resource']);
    const INDEX = /^text:(?:alphabetical-index|toc|user-index)-mark(-start|-end)?$/;
    /** None of these may be in the copy. */
    const NEVER = new Set(['text:tracked-changes', 'table:tracked-changes', 'text:changed-region', 'text:change', 'text:change-start', 'text:change-end', 'office:annotation', 'office:annotation-end', 'text:hidden-text', 'text:hidden-paragraph', 'office:script', 'text:script', 'draw:object-ole', 'draw:plugin', 'draw:applet', 'draw:floating-frame']);

    /** Whether a style hides its text, by the styles it stands on; those of the part itself go before the common ones. @param {any[]} roots */
    function hiding(roots) {
      const own = new Map(); for (const root of roots) if (root) for (const s of all(root, 'style:style')) {
        const key = at(s, 'style:family') + '|' + at(s, 'style:name'); if (own.has(key)) continue; const p = Array.from(s.children).find((c) => q(c) === 'style:text-properties'); const d = p ? at(p, 'text:display') : ''; own.set(key, { hides: d ? d === 'none' : null, based: at(s, 'style:parent-style-name') });
      }
      return (family, name) => { for (let key = family + '|' + name, n = 0; name && own.has(key) && n < 20; key = family + '|' + /** @type {any} */ (own.get(key)).based, n++) { const x = /** @type {any} */ (own.get(key)); if (x.hides !== null) return x.hides; } return null; };
    }
    const SEEN = /^(?:draw:|dr3d:|text:(?:s|tab|line-break|note)$)/;
    /** Text in a hidden style, in a hidden section, field or row, and in a header that is turned off. */
    function unhide(/** @type {any} */ root, hides, count) {
      let n = 0; const drop = (e) => { if (!root.contains(e)) return; if (said(e) || every(e).some((x) => SEEN.test(q(x)))) n++; e.remove(); }; const yes = (e, name) => at(e, name) === 'true';
      for (const e of all(root, 'text:section')) { if (at(e, 'text:display') === 'none' || yes(e, 'text:is-hidden')) drop(e); else for (const a of ['text:display', 'text:condition']) { const x = node(e, a); if (x) e.removeAttributeNode(x); } }
      for (const e of all(root, 'text:hidden-paragraph')) { if (!root.contains(e)) continue; if (yes(e, 'text:is-hidden')) drop(up(e, 'text:p') || up(e, 'text:h') || e); else unwrap(e); }
      for (const e of all(root, 'text:hidden-text')) { if (!root.contains(e)) continue; if (yes(e, 'text:is-hidden')) { n++; e.remove(); } else { if (!e.firstChild) e.textContent = at(e, 'text:string-value'); unwrap(e); } }
      for (const e of all(root, 'text:variable-set', 'text:user-field-get', 'text:expression')) if (at(e, 'text:display') === 'none') { if (root.contains(e)) { n++; e.remove(); } }
      for (const e of all(root, 'table:table-row')) if (['collapse', 'filter'].includes(at(e, 'table:visibility'))) drop(e);
      for (const e of all(root, 'table:table')) if (root.contains(e) && !all(e, 'table:table-row').length) e.remove();
      for (const e of every(root).filter((x) => at(x, 'draw:display') === 'none')) drop(e);
      for (const e of every(root).filter((x) => /^(?:header|footer)(?:-left|-first)?$/.test(x.localName) && at(x, 'style:display') === 'false')) drop(e);
      for (const e of all(root, 'form:hidden')) { n++; e.remove(); }
      for (const e of every(root).filter((x) => INDEX.test(q(x)))) { if (!q(e).endsWith('-end')) n++; e.remove(); }
      const walk = (el, hidden) => {
        let had = false;
        for (const c of /** @type {any[]} */ (Array.from(el.childNodes))) {
          if (c.nodeType === 3) { if (hidden && c.nodeValue) { if (c.nodeValue.trim()) had = true; c.remove(); } continue; } if (c.nodeType !== 1) continue; const name = q(c);
          if (name === 'text:p' || name === 'text:h') { const by = hides('paragraph', at(c, 'text:style-name')); walk(c, by === true); if (by && !said(c) && !every(c).some((x) => SEEN.test(q(x))) && Array.from(c.parentElement.children).some((x) => x !== c && /^text:[ph]$/.test(q(x)))) c.remove(); }
          else if (name === 'text:span' || name === 'text:a') { const by = hides('text', at(c, 'text:style-name')); walk(c, by === null ? hidden : by); if (!c.childNodes.length) c.remove(); }
          else if (hidden && SEEN.test(name)) { if (!/^text:(s|tab|line-break)$/.test(name)) had = true; c.remove(); }
          else had = walk(c, hidden && !/^(?:table|office):/.test(name)) || had;
        }
        if (had && /^text:(?:p|h|span|a)$/.test(q(el))) { n++; return false; } return had;
      };
      walk(root, false); count('hidden', n);
    }

    const UNIT = { cm: 1, mm: 0.1, in: 2.54, pt: 2.54 / 72, pc: 2.54 / 6, px: 2.54 / 96 };
    const cm = (/** @type {string} */ s) => { const m = /^\s*(-?[\d.]+)\s*(cm|mm|in|pt|pc|px)\s*$/.exec(s || ''); return m ? Number(m[1]) * UNIT[m[2]] : NaN; };
    /** Dots per centimetre as the file says, or a screen's. @param {Uint8Array} b @param {string} sort @returns {number[]} across and down */
    function density(b, sort) {
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength); const ok = (x, y) => (x >= 8 && y >= 8 && x <= 1000 && y <= 1000 ? [x, y] : [96 / 2.54, 96 / 2.54]);
      if (sort === 'png') for (let i = 8; i + 12 <= b.length; i += 12 + v.getUint32(i)) { const kind = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]); if (kind === 'IDAT') break; if (kind === 'pHYs' && b[i + 16] === 1) return ok(v.getUint32(i + 8) / 100, v.getUint32(i + 12) / 100); }
      if (sort === 'jpeg' && b.length > 20 && b[3] === 0xe0 && b[6] === 0x4a && b[13]) { const k = b[13] === 1 ? 2.54 : 1; return ok(v.getUint16(14) / k, v.getUint16(16) / k); }
      return ok(0, 0);
    }

    /** @param {Record<string, Uint8Array>} parts @param {any} tools word-clean's: parse, stopped, PATH, HEAD, plain, sortOf, cut, zip */
    async function cleaned(parts, tools) {
      const { parse, stopped, HEAD } = tools; const removed = /** @type {Record<string, number>} */ ({}); const count = (kind, n) => { if (n) removed[kind] = (removed[kind] || 0) + n; };
      const names = new Set(); const name = (s) => { if (String(s || '').trim()) names.add(String(s).trim()); }; const beside = new Set(); const linked = new Set(); let cropped = 0; let unseen = 0; let odd = 0;
      const list = Object.keys(parts).filter((n) => !n.endsWith('/')); const sort = parts.mimetype ? new TextDecoder().decode(parts.mimetype).trim() : ''; if (sort === SORT + 'text-master') throw stopped('parts'); if (!sort.startsWith(SORT) || !TEXTS.has(sort.slice(SORT.length))) throw stopped('kind');
      if (!parts['META-INF/manifest.xml']) throw stopped('broken'); const manifest = parse(parts['META-INF/manifest.xml']).documentElement; if (all(manifest, 'manifest:encryption-data').length) throw stopped('locked');
      const types = new Map(all(manifest, 'manifest:file-entry').map((e) => [at(e, 'manifest:full-path'), at(e, 'manifest:media-type')]));
      if (list.some((n) => /^META-INF\/.*signatures.*\.xml$/i.test(n))) throw stopped('signed');
      if (list.some((n) => /^(?:Scripts|Dialogs)\//i.test(n) || (/^Basic\//i.test(n) && !/\/?script-l[bc]\.xml$/i.test(n)))) throw stopped('macros'); if (!parts['content.xml']) throw stopped('broken');

      // The file's own facts: only its title and language stay; and the settings that say how the text is laid out.
      const facts = { title: '', language: '' }; const version = at(manifest, 'manifest:version') || '1.2';
      if (parts['meta.xml']) for (const e of every(parse(parts['meta.xml']).documentElement)) {
        const n = q(e); const v = said(e); if (n === 'meta:template') { count('paths', 1); continue; } if (!v || e.children.length) continue;
        if (n === 'dc:title' || n === 'dc:language') facts[e.localName] = v; else if (['dc:creator', 'meta:initial-creator', 'meta:printed-by'].includes(n)) name(v); else if (['dc:subject', 'dc:description', 'meta:keyword', 'meta:user-defined'].includes(n)) count('facts', 1);
      }
      let settings = '';
      if (parts['settings.xml']) {
        const root = parse(parts['settings.xml']).documentElement; const items = all(root, 'config:config-item');
        if (all(root, 'config:config-item-map-indexed', 'config:config-item-map-named', 'config:config-item-set').some((e) => at(e, 'config:name') === 'ModifyPasswordInfo' && all(e, 'config:config-item').length) || items.some((e) => at(e, 'config:name') === 'RedlineProtectionKey' && said(e))) throw stopped('locked');
        const kept = items.filter((e) => /configuration-settings$/.test(at(e.parentElement, 'config:name')) && (/^(?:boolean|short|int|long|double)$/.test(at(e, 'config:type')) || (at(e, 'config:name') === 'PrinterIndependentLayout' && /^[\w-]+$/.test(said(e)))) && !/rsid/i.test(at(e, 'config:name')));
        if (kept.length) settings = `${HEAD}<office:document-settings xmlns:office="${NS}office:1.0" xmlns:config="${NS}config:1.0" xmlns:ooo="http://openoffice.org/2004/office" office:version="${esc(version)}"><office:settings><config:config-item-set config:name="ooo:configuration-settings">${kept.map((e) => `<config:config-item config:name="${esc(at(e, 'config:name'))}" config:type="${esc(at(e, 'config:type'))}">${esc(said(e))}</config:config-item>`).join('')}</config:config-item-set></office:settings></office:document-settings>`;
      }
      if (parts['manifest.rdf'] && every(parse(parts['manifest.rdf']).documentElement).some((e) => !/w3\.org\/1999\/02\/22-rdf|docs\.oasis-open\.org\/ns\/office/.test(String(e.namespaceURI)))) count('custom', 1);
      for (const n of list) if (/^Versions\//i.test(n)) count('embedded', 1); else if (!/^(?:mimetype|(?:content|styles|meta|settings|VersionList|current)\.xml|manifest\.rdf|layout-cache|META-INF\/.*|(?:Thumbnails|Configurations2|Basic|Pictures|Media|Fonts|ObjectReplacements|Obj(?:ect)?\s?\d*|Math\w*)\/.*|Obj(?:ect)?\s?\d+)$/i.test(n) && !/^[^/]+\/$/.test(types.get(n.split('/')[0] + '/') ? n.split('/')[0] + '/' : '')) count('other', 1);

      const out = /** @type {Record<string, any>} */ ({}); const files = new Set(); const mimes = new Map(); const pieces = new Map();
      const queue = [{ dir: '', kind: 'text' }]; const done = new Set(['']);
      while (queue.length) {
        const { dir, kind } = /** @type {any} */ (queue.shift()); const docs = {}; for (const n of ['content.xml', 'styles.xml']) if (parts[dir + n]) docs[n] = parse(parts[dir + n]); const common = docs['styles.xml'] ? all(docs['styles.xml'].documentElement, 'office:styles')[0] : null;
        for (const [part, doc] of Object.entries(docs)) {
          const root = /** @type {any} */ (doc.documentElement); await turns.next(); const hides = hiding([root, common]);
          if (all(root, 'text:script', 'office:script').length) throw stopped('macros'); if (all(root, 'text:section-source').some((e) => at(e, 'xlink:href')) || all(root, 'office:dde-source').some((e) => q(e.parentElement) === 'text:section')) throw stopped('parts');
          if (every(root).some((e) => ['text:protection-key', 'table:protection-key'].some((a) => at(e, a)))) throw stopped('locked');

          // Comments and changes: the text itself is as with every change accepted.
          for (const e of all(root, 'office:annotation')) count('comments', 1); for (const e of all(root, 'text:changed-region')) count('changes', 1); for (const e of all(root, 'dc:creator')) name(said(e));
          for (const e of all(root, 'text:tracked-changes', 'table:tracked-changes', 'text:change', 'text:change-start', 'text:change-end', 'office:annotation', 'office:annotation-end')) e.remove();
          const shownFields = new Set(all(root, 'text:user-field-get', 'text:user-field-input').map((e) => at(e, 'text:name'))); count('hidden', all(root, 'text:user-field-decl').filter((e) => !shownFields.has(at(e, 'text:name'))).length);
          unhide(root, hides, count); await turns.next();
          const events = every(root).filter((e) => q(e) === 'office:event-listeners' || (e.localName === 'event-listeners' && short(e.namespaceURI) === 'script')); if (events.length) count('other', events.length); for (const e of events) e.remove();
          for (const e of every(root).filter((x) => q(x) === 'xforms:model')) if (root.contains(e)) { count('custom', 1); e.remove(); }
          for (const e of every(root)) if (GONE.has(q(e))) e.remove(); for (const e of all(root, ...FIELDS)) unwrap(e);
          // What a program beside the word processor keeps in the names of marks and sections.
          for (const e of every(root)) { const a = node(e, 'text:name'); if (!a || !/[{}]/.test(a.value)) continue; const mark = /^text:reference-mark(-start|-end)?$/.exec(q(e)); if (!mark || mark[1] !== '-end') count('other', 1); if (mark) e.remove(); else a.value = `Avsnitt-${++odd}`; }

          // Objects: a chart or a formula goes along, anything else leaves its picture.
          for (const e of all(root, 'draw:object', 'draw:object-ole', 'draw:plugin', 'draw:applet', 'draw:floating-frame')) {
            const folder = at(e, 'xlink:href').replace(/^\.\//, '').replace(/\/$/, '') + '/'; const inline = /** @type {any} */ (e.firstElementChild);
            if (q(e) === 'draw:object' && ((inline && inline.localName === 'math') || (parts[folder + 'content.xml'] && DRAWN.test(types.get(folder) || '')))) { if (!inline && !done.has(folder)) { done.add(folder); queue.push({ dir: folder, kind: 'drawn' }); mimes.set(folder, types.get(folder)); } continue; }
            count('embedded', 1); e.remove();
          }
          for (const e of all(root, 'draw:image')) { const f = e.parentElement; if (/\.svgz?$/i.test(at(e, 'xlink:href')) && Array.from(f.children).some((x) => x !== e && q(x) === 'draw:image' && !/\.svgz?$/i.test(at(x, 'xlink:href')))) e.remove(); }

          // Addresses: of a part, of the web, or on someone's computer.
          let paths = 0;
          for (const e of every(root)) {
            const a = node(e, 'xlink:href'); if (!a || !root.contains(e) || q(e) === 'draw:object') continue; const to = a.value; const own = decode(to.replace(/^\.\//, '')); const link = /^(?:text|draw):a$/.test(q(e));
            if (!to || to.startsWith('#') || (parts[dir + own] !== undefined) || (/^(?:https?:|mailto:|tel:)/i.test(to) && link)) continue;
            if (!/^(?:https?|ftp|mailto|tel|vnd\.[\w.]+):/i.test(to)) paths++; else if (!link && /^https?:/i.test(to)) linked.add(to); if (link) unwrap(e); else e.remove();
          }
          for (const e of all(root, 'draw:frame')) if (root.contains(e) && !Array.from(e.children).some((c) => !/^(?:svg:(?:title|desc)|draw:(?:glue-point|contour-\w+|image-map))$/.test(q(c)))) e.remove();
          for (const e of every(root).concat(root)) for (const a of /** @type {any[]} */ (Array.from(e.attributes))) {
            if (a.namespaceURI === 'http://www.w3.org/2000/xmlns/') continue; const n = q(a);
            if (/rsid$/i.test(a.localName) || n.startsWith('xhtml:') || /^loext:data-binding/.test(n) || /^form:(?:command|datasource|command-type)$/.test(n) || /protection-key/.test(a.localName)) { e.removeAttributeNode(a); continue; }
            if (n !== 'xlink:href' && a.value.length > 3 && /[\\/]/.test(a.value)) { const s = a.value.replace(tools.PATH, () => { paths++; return ''; }); if (s !== a.value) a.value = s; }
          }
          count('paths', paths); await crops(root, dir);
          const walk = doc.createTreeWalker(root, 128 | 64); const notes = []; while (walk.nextNode()) notes.push(walk.currentNode); for (const x of notes) /** @type {any} */ (x).remove();
          for (const e of every(root)) { if (NEVER.has(q(e))) throw stopped('broken'); const to = at(e, 'xlink:href'); if (to && q(e) !== 'draw:object' && !/^(?:#|[a-z]+:)/i.test(to)) { const n = dir + decode(to.replace(/^\.\//, '')); if (parts[n] !== undefined) files.add(n); } }
          const words = (e) => { const s = said(e); if (s) beside.add(s); }; for (const e of all(root, 'text:p', 'text:h')) if (kind === 'drawn' || part === 'styles.xml' || up(e, 'draw:text-box') || up(e, 'draw:custom-shape')) words(e);
          out[dir + part] = HEAD + new XMLSerializer().serializeToString(root); mimes.set(dir + part, 'text/xml');
        }
      }
      for (const n of files) { const bytes = parts[n]; const font = /font|\.(?:ttf|otf|ttc|woff2?)$/i.test((types.get(n) || '') + n); if (!font && !tools.sortOf(bytes)) unseen++; out[n] = font ? bytes : tools.plain(bytes); if (!mimes.has(n)) mimes.set(n, types.get(n) || ''); }
      if (facts.title) beside.add(facts.title);
      if (facts.title || facts.language) { out['meta.xml'] = `${HEAD}<office:document-meta xmlns:office="${NS}office:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="${esc(version)}"><office:meta>${Object.entries(facts).filter(([, v]) => v).map(([k, v]) => `<dc:${k}>${esc(v)}</dc:${k}>`).join('')}</office:meta></office:document-meta>`; mimes.set('meta.xml', 'text/xml'); }
      if (settings) { out['settings.xml'] = settings; mimes.set('settings.xml', 'text/xml'); }
      const entry = (path, mime, more) => `<manifest:file-entry manifest:full-path="${esc(path)}"${more || ''} manifest:media-type="${esc(mime)}"/>`;
      const whole = Object.assign({ mimetype: sort }, out, { 'META-INF/manifest.xml': `${HEAD}<manifest:manifest xmlns:manifest="${NS}manifest:1.0" manifest:version="${esc(version)}">${entry('/', sort, ` manifest:version="${esc(version)}"`)}${Array.from(mimes, ([n, m]) => entry(n, m || '')).join('')}</manifest:manifest>` });
      count('names', names.size); count('linked', linked.size);
      return { bytes: new Uint8Array(await (await tools.zip.createZip(whole, { stored: ['mimetype'] })).arrayBuffer()), stop: '', removed, cropped, unseen, beside: Array.from(beside) };

      function decode(s) { try { return decodeURIComponent(s); } catch (_err) { return s; } }
      /** What is cut away of a picture is cut for good where its measures are certain: the frame then has the shape of what is shown. */
      async function crops(root, dir) {
        const styles = new Map(all(root, 'style:style').filter((s) => at(s, 'style:family') === 'graphic').map((s) => [at(s, 'style:name'), s])); const bare = new Map();
        for (const f of all(root, 'draw:frame')) {
          const image = /** @type {any} */ (Array.from(f.children).find((c) => q(c) === 'draw:image')); const style = styles.get(at(f, 'draw:style-name')); const props = style && Array.from(style.children).find((c) => q(c) === 'style:graphic-properties'); const clip = props ? at(props, 'fo:clip') : ''; const m = /^rect\((.*)\)$/.exec(clip.trim()); if (!image || !m) continue;
          const [top, right, bottom, left] = m[1].trim().split(/[\s,]+/).map((s) => cm(s) || 0); if (![top, right, bottom, left].some((x) => x > 0)) continue;
          const href = node(image, 'xlink:href'); const from = href ? dir + decode(href.value.replace(/^\.\//, '')) : ''; const bytes = parts[from]; const got = bytes && !dir && [top, right, bottom, left].every((x) => x >= 0) ? await piece(from, bytes, { top, right, bottom, left }, cm(at(f, 'svg:width')), cm(at(f, 'svg:height'))) : '';
          if (!got) { cropped++; continue; } href.value = got; count('cut', 1); const mime = Array.from(image.attributes).find((a) => /** @type {any} */ (a).localName === 'mime-type'); if (mime) /** @type {any} */ (mime).value = mimes.get(got);
          const id = at(f, 'draw:style-name'); if (!bare.has(id)) { const copy = style.cloneNode(true); node(copy, 'style:name').value = id + '-beskuren'; const own = /** @type {any} */ (Array.from(copy.children).find((c) => q(c) === 'style:graphic-properties')); own.removeAttributeNode(node(own, 'fo:clip')); style.parentNode.insertBefore(copy, style.nextSibling); bare.set(id, id + '-beskuren'); } node(f, 'draw:style-name').value = bare.get(id);
        }
      }
      async function piece(from, bytes, c, wide, high) {
        const key = [from, c.top, c.right, c.bottom, c.left].join('|'); if (pieces.has(key)) return pieces.get(key); let made = '';
        try {
          const kind = tools.sortOf(bytes); const image = await createImageBitmap(new Blob([/** @type {any} */ (bytes)], { type: 'image/' + kind })); const [x, y] = density(bytes, kind); const w = image.width / x; const h = image.height / y; image.close();
          const shown = (w - c.left - c.right) / (h - c.top - c.bottom); const got = shown > 0 && Math.abs(shown / (wide / high) - 1) < 0.03 ? await tools.cut(bytes, { l: c.left / w, r: c.right / w, t: c.top / h, b: c.bottom / h }) : null;
          if (got) { made = `Pictures/beskuren${pieces.size + 1}.${got.ending}`; parts[made] = got.bytes; mimes.set(made, 'image/' + got.ending); }
        } catch (err) { D.log('odt-clean', 'a picture could not be measured', err); }
        pieces.set(key, made); await turns.next(); return made;
      }
    }
    return { cleaned };
  });
})();
