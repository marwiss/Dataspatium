// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The answer of a map service (WFS) with a German plan made a plan file of its own (P-2826): the change `whole` of data/xplan-edit
 * writes the collection as an XPlanAuszug, each object in a gml:featureMember. What the objects say stays as it is written; only the
 * wrapping goes, an object the service sent twice stands once, and a reference by the service's address to an object that came along
 * becomes one within the file. An answer the service cut short is refused. Whether the service sent everything the plan has it does
 * not say: a reference that leads out of the file is found by data/xplan-check.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/xplan-whole', ['data/xplan-doc', 'data/xplan-edit'], (docs, edit) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** The namespaces that are the service's own and go with its wrapping. */
    const SERVICE = /^http:\/\/www\.opengis\.net\/(wfs|ows|fes|ogc)(\/|$)/;
    const COLLECTION = /^(Simple)?FeatureCollection$/; const MEMBER = /^(featureMembers?|member|additionalObjects)$/;
    /** Whether a file is a service's answer. @param {any} doc */
    const isAnswer = (doc) => COLLECTION.test(doc.root.local);
    const spaces = (/** @type {any} */ n) => Object.entries(n.attrs).filter(([k, v]) => /^xmlns(:|$)/.test(k) && !SERVICE.test(String(v)));
    const write = (/** @type {Array<[string, any]>} */ list) => list.map(([k, v]) => ` ${k}="${docs.escape(v).replace(/"/g, '&quot;')}"`).join('');

    /** @param {any} doc @param {any} c {id: the new file's gml:id} */
    function whole(doc, c) {
      const { root, text } = doc; if (!isAnswer(doc)) throw new Error(t('xplan.err.iswhole')); if (!doc.x || !doc.g) throw new Error(t('xplan.err.root')); const out = []; const seen = new Set(); let kept = 0;
      const tags = (/** @type {any} */ n, /** @type {string} */ open, /** @type {string} */ close) => { out.push({ at: n.start, del: text.slice(n.start, n.open), ins: open }, { at: n.close, del: text.slice(n.close, n.end), ins: close }); };
      // Nested collections answer several questions in one: their objects stand beside each other here.
      const walk = (/** @type {any} */ box) => {
        const [has, sent] = [Number(box.attrs.numberMatched), Number(box.attrs.numberReturned)]; if (box.children.some((/** @type {any} */ x) => x.local === 'truncatedResponse') || (Number.isFinite(has) && Number.isFinite(sent) && sent < has)) throw new Error(t('xplan.err.partial', { n: Number.isFinite(sent) ? sent : '?', all: Number.isFinite(has) ? has : '?' }));
        for (const m of box.children) {
          if (m.local === 'boundedBy' && box === root && m.children.some((/** @type {any} */ x) => x.name === doc.g + 'Envelope')) { tags(m, `<${doc.g}boundedBy>`, `</${doc.g}boundedBy>`); continue; }
          if (!MEMBER.test(m.local) || !m.children.length) { out.push(edit.gone(doc, m)); continue; }
          if (m.children.length === 1 && COLLECTION.test(m.children[0].local)) { const inner = m.children[0]; if (inner.bare) { out.push(edit.gone(doc, m)); continue; } out.push({ at: m.start, del: text.slice(m.start, inner.open), ins: '' }, { at: inner.close, del: text.slice(inner.close, m.end), ins: '' }); walk(inner); continue; }
          // The prefixes a wrapping declares go with the object.
          const own = new Map(); for (let n = m; n && n !== root; n = n.parent) for (const [k, v] of spaces(n)) if (!own.has(k)) own.set(k, v); const at = `<${doc.g}featureMember${write(Array.from(own).filter(([k, v]) => root.attrs[k] !== v))}>`; const end = `</${doc.g}featureMember>`; let from = m.start; let last = '';
          for (const o of m.children) { const id = docs.idOf(o); const again = !!id && seen.has(id); if (id) seen.add(id); if (!again) kept++; out.push({ at: from, del: text.slice(from, again ? o.end : o.start), ins: again ? last : last + at }); from = o.end; last = again ? '' : end; }
          out.push({ at: from, del: text.slice(from, m.end), ins: last });
        }
      };
      walk(root); if (!kept) throw new Error(t('xplan.err.empty'));
      out.push({ at: root.start, del: text.slice(root.start, root.open), ins: `<${doc.x}XPlanAuszug${write(spaces(root))} ${doc.g}id="${c.id || edit.newId()}">` }, { at: root.close, del: text.slice(root.close, root.end), ins: `</${doc.x}XPlanAuszug>` });
      const free = (/** @type {any} */ n) => { for (const s of out) if (n.start >= s.at && n.start < s.at + s.del.length) return false; return true; };
      for (const e of docs.all(root)) for (const [k, v] of Object.entries(e.attrs)) { if (!/(^|:)href$/.test(k) || /^#/.test(String(v))) continue; const m = /(?:[#=/:]|%23)([A-Za-z_][\w.-]*)$/.exec(String(v)); if (!m || !seen.has(m[1]) || !free(e)) continue; const tag = text.slice(e.start, e.bare ? e.end : e.open); const a = new RegExp(`(\\s${k.replace(/[^\w:.-]/g, '')}\\s*=\\s*)(["'])([^"']*)\\2`).exec(tag); if (a) out.push({ at: e.start + a.index, del: a[0], ins: `${a[1]}"#${m[1]}"` }); }
      return out;
    }
    return { whole, isAnswer };
  });
})();
