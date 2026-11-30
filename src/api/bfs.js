// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Boverket's statute book (Boverkets författningssamling, BFS) for the requirements of a control plan (KPL-3). It is read through the
 * preset boverket-forfattningssamling, so the address lives in one place; nothing is fetched before the person presses a button, and
 * api/http asks the consent for the purpose api and the host api.boverket.se (answers with CORS for every origin, file:// included,
 * tried with curl 2026-12-01).
 * - `inForce(date)`: the base regulations in force on a day: in force from `ikraft` and not repealed before it. The day is the
 *   plan's application date, so that a case under the old rules gets BBR (BFS 2011:6) and a new one the new building rules
 *   (BFS 2026:9, in force 2026-10-01); without a date, today.
 * - `search(text, regulation)`: the sections of one regulation where the words stand.
 * - `section(regulation, paragraph)`: a section's text, as plain text (the service's HTML is read with DOMParser and only its text
 *   kept; nothing of it is put in the page as HTML), with the version: the regulation's designation, entry into force and the time
 *   the service last updated it.
 * The terms of use (Boverket, May 2024): the text in the service is no official version and has no legal force; the printed
 * regulation applies. The app names the source with a link and says so, and nothing suggests that Boverket stands behind the app.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/bfs', ['api/connectors'], (connectors) => {
    const CONNECTOR = 'boverket-forfattningssamling';
    /** Where the source is named (Boverket's page on the statute book). */
    const SOURCE_URL = 'https://www.boverket.se/sv/lag--ratt/boverkets-forfattningar/';
    /** Most of a section's text kept with a control point. */
    const MAX_TEXT = 4000;
    /** @type {any} */ let override = null;
    /** @type {any[]|null} */ let regulations = null;

    /** Another connector instead of the preset (tests point it at a virtual address); null restores the preset. @param {any} connector */
    function setConnector(connector) { override = connector || null; regulations = null; }
    async function connector() {
      const c = override || (await connectors.get(CONNECTOR));
      if (!c) throw new Error(D.t('bfs.err.noconnector'));
      return c;
    }
    function endpoint(c, id) {
      const ep = (c.endpoints || []).find((e) => e.id === id);
      if (!ep) throw new Error(D.t('bfs.err.noconnector'));
      return ep;
    }
    /** One call through api/runner (the group 'families'), the raw JSON answer. */
    async function call(id, params, options = {}) {
      const c = await connector();
      const runner = await D.ensure(['families'], () => D.require('api/runner'));
      const r = await runner.fetchTable(c, endpoint(c, id), params, { firstPageOnly: true, signal: options.signal });
      return r.meta ? r.meta.firstData : null;
    }
    const day = (v) => String(v || '').slice(0, 10);
    /**
     * Whether a regulation is in force on a day: in force from its `ikraft`, and not repealed on or before the day.
     * @param {any} r metadata from the service @param {string} date YYYY-MM-DD
     */
    function inForceOn(r, date) {
      const from = day(r.ikraft); const gone = day(r.upphavdDatum || r.upphavd || r.Upphavd);
      return (!from || from <= date) && (!gone || gone > date);
    }
    /**
     * The words of a regulation's title for each property requirement of PBL 8 kap. 4 § (the new building rules have one regulation
     * per requirement, BFS 2024:6–13 and 2026:4 and 9).
     */
    const PROPERTY_WORDS = { 1: /bärförmåga/i, 2: /brand/i, 3: /hygien/i, 4: /säkerhet vid användning/i, 5: /buller/i, 6: /energihushållning/i, 7: /lämplighet/i,
      8: /tillgänglighet/i, 9: /avfall/i, 10: /bredband/i, 11: /mobilitet/i };
    /**
     * The order the list is offered in: the regulations of the point's property requirements first, then the building rules (BBR) and
     * EKS, then the others by designation. @param {any} r @param {number[]} properties
     */
    function rank(r, properties) {
      const text = `${r.forkortning || ''} ${r.titel || ''}`;
      if (properties.some((n) => PROPERTY_WORDS[n] && PROPERTY_WORDS[n].test(text))) return 0;
      if (/byggregler|^BBR/i.test(text)) return 1;
      if (/\bEKS\b|europeiska konstruktionsstandarder/i.test(text)) return 2;
      return 3;
    }
    /**
     * The base regulations in force on a day, the regulations of the point's property requirements first. The list is fetched once
     * per session. @param {string} [date] YYYY-MM-DD, today when empty
     * @param {{signal?: AbortSignal, properties?: number[]}} [options]
     * @returns {Promise<Array<{id: string, forfattning: string, titel: string, forkortning: string, ikraft: string, fulltext: boolean, link: string}>>}
     */
    async function inForce(date, options = {}) {
      const when = day(date) || new Date().toISOString().slice(0, 10);
      if (!regulations) {
        const data = await call('forfattningar', { typ: 'grundforfattning' }, options);
        regulations = (Array.isArray(data) ? data : []).filter((r) => r && r.id);
      }
      return regulations.filter((r) => inForceOn(r, when))
        .sort((a, b) => rank(a, options.properties || []) - rank(b, options.properties || []) || String(a.forfattning).localeCompare(String(b.forfattning), 'sv', { numeric: true }))
        .map((r) => ({ id: String(r.id), forfattning: String(r.forfattning || r.id), titel: String(r.titel || ''), forkortning: String(r.forkortning || ''), ikraft: day(r.ikraft), fulltext: r.apiHarFulltext !== false, link: String(r.dokumentlank || '') }));
    }
    /**
     * The sections of a regulation where the words stand. @param {string} text at least three characters @param {{forfattning: string}} regulation
     * @param {{signal?: AbortSignal}} [options] @returns {Promise<Array<{paragraf: string, rubrik: string, utdrag: string}>>}
     */
    async function search(text, regulation, options = {}) {
      const words = String(text || '').trim();
      if (words.length < 3) throw new Error(D.t('bfs.err.short'));
      const data = await call('sok', { text: words, grundforfattning: regulation.forfattning }, options);
      const out = [];
      for (const hit of Array.isArray(data) ? data : []) {
        for (const p of Array.isArray(hit.paragrafer) ? hit.paragrafer : []) {
          if (!p || !p.paragraf || out.some((x) => x.paragraf === p.paragraf)) continue;
          out.push({ paragraf: String(p.paragraf), rubrik: plain(p.rubrik), utdrag: plain(p.utdrag) });
        }
      }
      return out;
    }
    /** HTML from the service as plain text: parsed, never put in the page. @param {any} html */
    function plain(html) {
      const s = String(html || '');
      if (!/[<&]/.test(s)) return s.trim();
      const doc = new DOMParser().parseFromString(`<!doctype html><body>${s}`, 'text/html');
      return String(doc.body.textContent || '').replace(/\s+/g, ' ').trim();
    }
    /** The text of a section of the content tree, its headings and blocks in order. */
    function textOf(node, out) {
      if (!node || typeof node !== 'object') return;
      const props = node.egenskaper || {};
      if (props.rubrik) out.push(plain(props.rubrik));
      if (node.kategori === 'allmant_rad') out.push(D.t('bfs.advice'));
      for (const b of Array.isArray(node.block) ? node.block : []) blockText(b, out);
      for (const sub of Array.isArray(node.underavsnitt) ? node.underavsnitt : []) textOf(sub, out);
    }
    function blockText(b, out) {
      if (!b || typeof b !== 'object') return;
      const type = String(b.typ || '').trim();
      if (type === 'figur' || type === 'formel') { const p = b.egenskaper || {}; out.push(plain(p.rubrik || p.beskrivning || '')); return; }
      if (b.format === 'html' && b.data) out.push(plain(b.data));
      for (const sub of Array.isArray(b.delblock) ? b.delblock : []) blockText(sub, out);
    }
    /**
     * The section in the tree whose `paragraf` is the one asked for (the service answers with the path down to it), and the headings
     * on the way, e.g. "2 kap. …", "Brandsluss", "22 §".
     */
    function find(node, paragraph, path = []) {
      if (!node || typeof node !== 'object') return null;
      const here = (node.egenskaper || {}).rubrik ? path.concat([plain(node.egenskaper.rubrik)]) : path;
      if ((node.egenskaper || {}).paragraf === paragraph) return { node, path: here };
      for (const sub of Array.isArray(node.underavsnitt) ? node.underavsnitt : []) { const hit = find(sub, paragraph, here); if (hit) return hit; }
      return null;
    }
    /** A heading that only numbers a section (22 §, 5:221). */
    const numbering = (h) => /^(\d+\s*[a-z]?\s*§|\d+:\d+[a-z]?)$/i.test(String(h || '').trim());
    /**
     * A section's text with its version: the regulation, the section and its heading, the text (at most MAX_TEXT characters), and when
     * the regulation came into force and the service last updated it. @param {{id: string, forfattning: string, forkortning?: string, ikraft?: string, link?: string}} regulation
     * @param {string} paragraph as the search gave it, e.g. 5_2 @param {{signal?: AbortSignal}} [options]
     */
    async function section(regulation, paragraph, options = {}) {
      const meta = await call('forfattning', { id: regulation.id }, options);
      const tree = await call('innehall', { id: regulation.id, paragraf: paragraph }, options);
      const roots = Array.isArray(tree) ? tree : [tree];
      let hit = null;
      for (const r of roots) { hit = find(r, paragraph); if (hit) break; }
      const node = hit ? hit.node : roots[0];
      // The nearest heading in words above or at the section (BBR's own "5:221 Klassbeteckningar", or the new rules' "Brandsluss").
      const words = hit ? hit.path.filter((x) => x && !numbering(x) && x !== 'Regler' && !/^Innehåll$/i.test(x)) : [];
      const parts = [];
      textOf(node, parts);
      let text = parts.filter(Boolean).join('\n');
      if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT - 1) + '…';
      const heading = words.length ? words[words.length - 1] : plain((node && node.egenskaper && node.egenskaper.rubrik) || '');
      const updated = meta && Number(meta.apiUppdaterat) ? new Date(Number(meta.apiUppdaterat)).toISOString().slice(0, 10) : '';
      return {
        regulation: String(regulation.forfattning), abbreviation: String(regulation.forkortning || (meta && meta.forkortning) || ''), id: String(regulation.id), paragraph: String(paragraph),
        heading, text, inForce: day((meta && meta.ikraft) || regulation.ikraft), updated, link: String((meta && meta.dokumentlank) || regulation.link || ''), fetched: new Date().toISOString().slice(0, 10),
      };
    }
    /** The section's reference in words, e.g. "BFS 2026:9 (BBR) 5:2 Brandskydd". @param {any} ref */
    function label(ref) {
      if (!ref) return '';
      const sec = String(ref.paragraph || '').replace(/[_-]/g, ':');
      const name = ref.regulation + (ref.abbreviation ? ` (${ref.abbreviation})` : '');
      return [name, ref.heading && ref.heading.startsWith(sec) ? ref.heading : [sec, ref.heading].filter(Boolean).join(' ')].filter(Boolean).join(' ');
    }

    return { CONNECTOR, SOURCE_URL, MAX_TEXT, setConnector, inForce, inForceOn, search, section, plain, label };
  });
})();
