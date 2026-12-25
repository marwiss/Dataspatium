// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The structure of a PDF document (tagged PDF), which jsPDF does not write: what draws the text opens an element, marks what it
 * draws as the element's content, and closes it; page foots, lines and backgrounds are marked as artifacts. viz/pdfa then writes the
 * elements as objects when it writes the file again, in the order they were opened, which is the reading order.
 * inspect() finds what keeps such a file from PDF/UA-1 as far as a program can tell; whether an alternative text says what a
 * picture shows only a person can.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/pdf-tags', [], () => {
    /** Above this number of elements (a table of very many cells) the file is left without structure: each is an object of its own. */
    const MAX_ELEMENTS = 50000;
    /** @typedef {{s: string, kids: any[], parent: any, alt?: string, attributes?: string, n?: number}} Element */

    /** The structure of one jsPDF document while it is drawn. @param {any} doc */
    function create(doc) {
      /** @type {Element} */ const root = { s: 'Document', kids: [], parent: null };
      const elements = [root]; /** The elements of each page by their content's number. @type {Element[][]} */ const pages = [];
      let current = root; let heading = 0;
      const page = () => doc.internal.getCurrentPageInfo().pageNumber;
      const api = {
        root, elements, pages,
        /** Open an element under the open one. @param {string} s @param {{alt?: string, attributes?: string}} [more] @returns {Element} */
        open(s, more = {}) { const e = Object.assign({ s, kids: [], parent: current }, more); current.kids.push(e); elements.push(e); current = e; return e; },
        close() { current = current.parent || root; },
        /** Go on in an element that was closed (the rest of a table's cell on the next page). @param {Element} e */
        resume(e) { current = e; },
        /** Start the open element's content on this page; end() before anything else is marked and before the page ends. */
        begin() {
          const p = page(); const list = pages[p - 1] || (pages[p - 1] = []);
          current.kids.push({ page: p, mcid: list.length });
          doc.internal.write(`/${current.s} <</MCID ${list.length}>> BDC`);
          list.push(current);
        },
        /** Start what is no part of the text; end() after it. */
        skip() { doc.internal.write('/Artifact BMC'); },
        end() { doc.internal.write('EMC'); },
        /** @param {() => void} draw */
        content(draw) { api.begin(); draw(); api.end(); },
        /** Mark what is no part of the text. @param {() => void} draw @param {boolean} [foot] a page foot */
        artifact(draw, foot) { if (foot) doc.internal.write('/Artifact <</Type /Pagination /Subtype /Footer>> BDC'); else api.skip(); draw(); api.end(); },
        /** The whole page as one picture. @param {string} alt @param {number} w @param {number} h in points @param {() => Promise<any>} draw */
        async figure(alt, w, h, draw) {
          api.resume(root); api.open('Figure', { alt, attributes: `/O /Layout /Placement /Block /BBox [0 0 ${w.toFixed(2)} ${h.toFixed(2)}]` });
          api.begin(); try { await draw(); } finally { api.end(); api.close(); }
        },
        /** A heading's element: levels never skip, whatever the document's headings do. @param {number} level @returns {string} */
        headingOf(level) { heading = Math.max(1, Math.min(level, heading + 1, 6)); return 'H' + heading; },
        /**
         * The open link's area on this page. @param {{x: number, y: number, w: number, h: number}} box in points from the page's upper left
         * corner @param {string} url in ASCII @param {string} text what the link says
         */
        link(box, url, text) { const h = doc.internal.pageSize.getHeight(); current.kids.push({ link: { page: page(), rect: [box.x, h - box.y - box.h, box.x + box.w, h - box.y], url, text } }); },
      };
      return api;
    }

    /**
     * Write the structure into a file's objects. @param {Map<number, any>} objects
     * @param {any} tags from create() @param {number[]} pages the page objects in order @param {number} first the first free number
     * @param {(s: string) => string} text makes a PDF text string @param {() => any} pause lets the page run now and then
     * @returns {Promise<string>} what the catalog needs, '' without a structure
     */
    async function write(objects, tags, pages, first, text, pause) {
      if (tags.elements.length > MAX_ELEMENTS) return '';
      const put = (n, head) => objects.set(n, { head, data: null });
      const parents = first + 1; let next = first + 2;
      for (const e of tags.elements) e.n = next++;
      const nums = pages.map((_n, i) => `${i} [${(tags.pages[i] || []).map((e) => `${e.n} 0 R`).join(' ')}]`);
      const annotations = pages.map(() => /** @type {number[]} */ ([]));
      let key = pages.length;
      const kid = (e, k) => {
        if (k.s) return `${k.n} 0 R`;
        if (!k.link) return `<</Type /MCR /Pg ${pages[k.page - 1]} 0 R /MCID ${k.mcid}>>`;
        const n = next++; const l = k.link; annotations[l.page - 1].push(n);
        put(n, `<</Type /Annot /Subtype /Link /F 4 /Rect [${l.rect.map((v) => v.toFixed(2)).join(' ')}] /Border [0 0 0] /StructParent ${key} /Contents ${text(l.text)} /A <</S /URI /URI (${l.url.replace(/[\\()]/g, '\\$&')})>>>>`);
        nums.push(`${key++} ${e.n} 0 R`);
        return `<</Type /OBJR /Pg ${pages[l.page - 1]} 0 R /Obj ${n} 0 R>>`;
      };
      for (const e of tags.elements) {
        if (e.n % 64 === 0) await pause();
        put(e.n, `<<\n/Type /StructElem\n/S /${e.s}\n/P ${e.parent ? e.parent.n : first} 0 R\n${e.alt ? `/Alt ${text(e.alt)}\n` : ''}${e.attributes ? `/A <<${e.attributes}>>\n` : ''}/K [${e.kids.map((k) => kid(e, k)).join('\n')}]\n>>`);
      }
      put(first, `<<\n/Type /StructTreeRoot\n/K [${tags.root.n} 0 R]\n/ParentTree ${parents} 0 R\n/ParentTreeNextKey ${key}\n>>`);
      put(parents, `<<\n/Nums [${nums.join('\n')}]\n>>`);
      pages.forEach((n, i) => {
        const o = objects.get(n);
        o.head = o.head.replace(/>>$/, `/Tabs /S\n/StructParents ${i}\n${annotations[i].length ? `/Annots [${annotations[i].map((a) => `${a} 0 R`).join(' ')}]\n` : ''}>>`);
      });
      return `/MarkInfo <</Marked true>>\n/StructTreeRoot ${first} 0 R`;
    }

    /** Operators that paint: text, paths, pictures and form objects. */
    const PAINTS = /^(Tj|TJ|'|"|S|s|f|F|f\*|B|B\*|b|b\*|sh|Do)$/;
    /** The marks among a page's operators, which are given in pieces that end between two words: add(piece), and end() gives the faults. */
    function marks() {
      const faults = new Set(); let depth = 0;
      return {
        add(content) {
          for (const word of content.replace(/<[0-9a-f]*>/gi, ' ').split(/\s+/)) {
            if (word === 'BDC' || word === 'BMC') { depth++; if (depth > 1) faults.add('marks'); }
            else if (word === 'EMC') { depth--; if (depth < 0) faults.add('marks'); }
            else if (!depth && PAINTS.test(word)) faults.add('unmarked');
          }
        },
        end() { if (depth) faults.add('marks'); return Array.from(faults); },
      };
    }
    /**
     * What keeps a file with a structure from PDF/UA-1. @param {Map<number, string>} heads the objects' dictionaries, their literal
     * strings emptied @param {string} root the catalog @param {Array<{head: string, faults: string[]}>} pages each page with its marks' faults
     * @param {() => any} pause lets the page run now and then @returns {Promise<string[]>}
     */
    async function inspect(heads, root, pages, pause) {
      const faults = new Set();
      if (!/\/MarkInfo <<\/Marked true>>/.test(root) || !/\/StructTreeRoot \d+ 0 R/.test(root)) return ['untagged'];
      if (!/\/Lang \(\)/.test(root) || !/\/DisplayDocTitle true/.test(root)) faults.add('title or language');
      for (const p of pages) {
        if (!/\/Tabs \/S\b/.test(p.head) || !/\/StructParents \d+/.test(p.head)) faults.add('page');
        for (const f of p.faults) faults.add(f);
      }
      let level = 0;
      for (const [n, head] of heads) {
        if (n % 64 === 0) await pause();
        const s = (/^<<\n\/Type \/StructElem\n\/S \/(\w+)\n/.exec(head) || ['', ''])[1];
        if (s === 'Figure' && !/\/Alt </.test(head)) faults.add('figure');
        if (s === 'Table') {
          const kids = Array.from((/\/K \[([^]*)\]/.exec(head) || ['', ''])[1].matchAll(/^(\d+) 0 R$/gm), (m) => (/\n\/S \/(\w+)\n/.exec(heads.get(Number(m[1])) || '') || ['', ''])[1]);
          if (kids.includes('THead') && !kids.includes('TBody')) faults.add('table');
        }
        if (s === 'TH' && !/\/Scope \/Column/.test(head)) faults.add('table');
        const h = /^H(\d)$/.exec(s);
        if (h) { if (Number(h[1]) > level + 1) faults.add('headings'); level = Number(h[1]); }
        if (/\/Subtype \/Link\b/.test(head) && !(/\/StructParent \d+/.test(head) && /\/Contents <FEFF[0-9A-F]+>/.test(head))) faults.add('link');
      }
      return Array.from(faults);
    }

    return { create, write, marks, inspect, MAX_ELEMENTS };
  });
})();
