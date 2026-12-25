// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building in its plan as a page for the neighbours' hearing (grannehörande; PLAN 28.8, L4, B-106 A5 item 35): the building
 * checked against a detailed plan, seen in the plan's 3D view from the four quarters (viz/plan-3d pictures), with the plan, the
 * model and the numbers the check measured. One HTML file that holds its pictures and asks the network for nothing, with no
 * script; every text is escaped and only PNG and JPEG pictures as data addresses are taken in. It is a basis for the hearing, never
 * the decision, and the page says so.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/neighbour-page', ['viz/dashboards', 'platform/text'], (dashboards, text) => {
    const esc = text.escapeHtml;
    const CSS = '<style>.dm-n-views{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin:0 0 24px}'
      + '.dm-n-views figure{margin:0}.dm-n-views img{width:100%;height:auto;border:1px solid currentColor}'
      + '.dm-n-facts{border-collapse:collapse;margin:0 0 24px}.dm-n-facts th{text-align:left;font-weight:600;padding:4px 16px 4px 0}.dm-n-facts td{padding:4px 0}</style>';
    /** A picture the page takes in: a PNG or JPEG as a data address, nothing that points elsewhere. */
    const PICTURE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/;

    /**
     * The page. @param {{title: string, intro: string, facts: Array<{label: string, value: string}>, views: Array<{label: string, src: string}>,
     *   note: string, generatedText?: string}} o @returns {Promise<Blob>} the HTML
     */
    async function build(o) {
      const views = (o.views || []).filter((v) => PICTURE.test(String(v.src || '')));
      const facts = (o.facts || []).map((f) => `<tr><th scope="row">${esc(f.label)}</th><td>${esc(f.value)}</td></tr>`).join('');
      const figures = views.map((v) => `<figure><img src="${esc(v.src)}" alt="${esc(v.label)}"><figcaption>${esc(v.label)}</figcaption></figure>`).join('');
      const after = CSS + (facts ? `<table class="dm-n-facts">${facts}</table>` : '') + (figures ? `<div class="dm-n-views">${figures}</div>` : '') + `<p>${esc(o.note)}</p>`;
      return dashboards.toHtml({ name: o.title, description: o.intro }, { resolved: [], after, generatedText: o.generatedText || '' });
    }

    return { build, PICTURE };
  });
})();
