// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The dialog that makes an ICDD container (ISO 21597, io/exporters/icdd; P-435) of chosen datasets, each in its whole file format:
 * the links that the app knows of go with it, a table's rows to the elements of the model they are about and a dataset to what it was
 * made from. The review before sharing comes first, and copies go; the file is the person's download.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/icdd', ['ui/base', 'data/datasets', 'data/kinds', 'data/share-scan', 'ui/share/review', 'io/exporters/icdd'], (base, datasets, kinds, shareScan, review, icdd) => {
    const { h, t, i18n } = base;
    /** The columns that hold an element's GlobalId in the app's own tables. */
    const GUIDS = ['guid', 'element_guid', 'globalid', 'ifc_guid'];
    const GUID = /^[0-3][0-9A-Za-z_$]{21}$/;

    /** ISO's two ontology files as the person chose them, by name: kept in memory until the app is closed, and stored nowhere. @type {Record<string, Uint8Array>} */
    let own = {};
    const ontologies = () => own;
    /** Whether the container lacks one of them. */
    const lacking = () => icdd.ONTOLOGIES.some((name) => !own[name]);
    /** Where the person chooses ISO's two files, which then go into the container unchanged (P-1793). @param {any} ui @returns {HTMLElement} */
    function ontologyField(ui) {
      const input = /** @type {HTMLInputElement} */ (h('input', { type: 'file', accept: '.rdf,.owl,.xml', multiple: '', hidden: '', 'data-icdd-ontology-file': '' }));
      const told = h('div', { class: 'dm-stack-xs', 'aria-live': 'polite' });
      const show = (/** @type {string[]} */ refused = []) => {
        const have = icdd.ONTOLOGIES.filter((name) => own[name]); const parts = [];
        if (have.length) parts.push(h('p', { class: 'dm-small', 'data-icdd-ontology': String(have.length), text: t(lacking() ? 'icdd.ontology.half' : 'icdd.ontology.both', { names: i18n.listOf(have), left: i18n.listOf(icdd.ONTOLOGIES.filter((name) => !own[name])) }) }),
          ui.button({ label: t('icdd.ontology.drop'), icon: 'x', size: 'sm', variant: 'ghost', title: t('icdd.ontology.drop.tip'), 'data-icdd-ontology-drop': '', onClick: () => { own = {}; show(); } }));
        if (refused.length) parts.push(h('p', { class: 'dm-error dm-small', role: 'alert', 'data-icdd-ontology-error': '', text: t('icdd.ontology.not', { names: i18n.listOf(refused, 5) }) }));
        told.replaceChildren(...parts);
      };
      input.addEventListener('change', async () => {
        const refused = [];
        for (const file of Array.from(input.files || [])) {
          const bytes = file.size > icdd.MAX_ONTOLOGY ? new Uint8Array(0) : await file.arrayBuffer().then((b) => new Uint8Array(b), () => new Uint8Array(0));
          const name = icdd.ontologyOf(bytes);
          if (name) own = Object.assign({}, own, { [name]: bytes }); else refused.push(file.name);
        }
        input.value = ''; show(refused);
      });
      show();
      return h('div', { class: 'dm-stack-sm', 'data-icdd-ontologies': '' }, h('p', { class: 'dm-help dm-small' }, h('span', { text: t('icdd.ontology') + ' ' }), h('a', { href: icdd.ONTOLOGY, target: '_blank', rel: 'noopener', text: t('icdd.ontology.where') })),
        h('div', { class: 'dm-row-wrap' }, input, ui.button({ label: t('icdd.ontology.pick'), icon: 'upload', size: 'sm', title: t('icdd.ontology.pick.tip'), 'data-icdd-ontology-pick': '', onClick: () => input.click() })), told);
    }

    /** What a dataset was made from: its source's datasets, and the model an issue or validation table is about. @param {any} meta */
    function originsOf(meta) {
      const s = (meta && meta.source) || {};
      return Array.from(new Set([].concat(s.from || [], (s.cde && s.cde.modelId) || []).map(String)));
    }
    /** A column's values as text. @param {string} id @param {string} column */
    async function valuesOf(id, column) {
      const at = (await datasets.columns(id)).findIndex((c) => c.name === column);
      return at < 0 ? [] : (await datasets.allRows(id)).map((r) => String(r[at] === null || r[at] === undefined ? '' : r[at]));
    }
    /**
     * The links among chosen datasets. A row is only linked to an element that the model has, and a column or a row the review took
     * away is not named. @param {any[]} metas @param {Record<string, any>} transform the review's choices
     */
    async function linksOf(metas, transform) {
      const byId = new Map(metas.map((m) => [m.id, m])); const out = [];
      for (const meta of metas) for (const from of originsOf(meta)) {
        const origin = byId.get(from);
        if (!origin || origin.id === meta.id) continue;
        const whole = [{ key: meta.id }, { key: from }];
        const names = kinds.of(meta) === kinds.PROFILES.table && kinds.of(origin) === kinds.PROFILES.model && !shareScan.changes(transform[meta.id] || {}) ? (await datasets.columns(meta.id)).map((c) => c.name) : [];
        const column = names.find((c) => GUIDS.includes(c.toLowerCase()));
        const have = column ? new Set(await valuesOf(from, 'guid')) : null;
        const marked = have ? Array.from(new Set(await valuesOf(meta.id, column))).filter((g) => GUID.test(g) && have.has(g)) : [];
        if (!marked.length) { out.push(whole); continue; }
        for (const g of marked) out.push([{ key: meta.id, id: g, field: column }, { key: from, id: g, field: 'GlobalId' }]);
      }
      return out;
    }

    /**
     * Datasets as documents of a container, each in its whole file format and as the review lets it leave.
     * @param {any} ctx @param {string[]} ids @param {Record<string, any>} transform the review's choices
     * @returns {Promise<{metas: any[], documents: Array<{key: string, name: string, file: string, bytes: Uint8Array}>, pictures: string[]}>}
     */
    async function documentsOf(ctx, ids, transform) {
      const metas = []; const documents = []; const pictures = [];
      for (const id of ids) {
        const meta = await datasets.get(id); const tr = transform[id] || {};
        const format = kinds.of(meta).wholeFormat || 'csv';
        const out = shareScan.changes(tr) ? await shareScan.exportCopy(meta, format, tr) : await ctx.services.exporter.exportDataset(id, format);
        metas.push(meta);
        // The pictures on a model's surfaces that are files of their own are no document of the package, which is said.
        if (format === 'model-original' && /^IFC/i.test(String((meta.model || {}).schema || ''))) pictures.push(...(await D.ensure(['model'], () => D.require('data/model-surfaces').outside(meta)).catch(() => ({ kept: [] }))).kept);
        documents.push({ key: id, name: await shareScan.nameOf(meta, tr), file: out.filename, bytes: new Uint8Array(await out.blob.arrayBuffer()) });
      }
      return { metas, documents, pictures };
    }

    /** @param {any} ctx the mode's context @param {{datasetIds?: string[]}} [options] preselected @returns {Promise<any|null>} */
    async function create(ctx, options = {}) {
      const { ui, services, store, shell } = ctx;
      const list = store.get().datasets;
      const name = /** @type {any} */ (h('dm-input', { label: t('icdd.name'), 'data-icdd-name': '' }));
      name.value = t('icdd.default');
      const chosen = new Set(options.datasetIds || []);
      const switches = list.map((d) => {
        const sw = /** @type {any} */ (h('dm-switch', { label: `${kinds.nameAmong(d, store.get().datasets)} (${kinds.summary(d)})`, 'data-icdd-dataset': d.id }));
        sw.checked = chosen.has(d.id);
        sw.addEventListener('change', () => { if (sw.checked) chosen.add(d.id); else chosen.delete(d.id); });
        return sw;
      });
      const body = h('div', { class: 'dm-stack', 'data-icdd': '' }, h('p', { class: 'dm-help', text: t('icdd.help') }), name, h('h4', { text: t('shell.datasets') }), h('div', { class: 'dm-stack-sm' }, switches), ontologyField(ui));
      const ask = async () => (await ui.dialog.open({ title: t('icdd.title'), size: 'md', body,
        actions: [{ label: t('common.cancel'), value: false }, { label: t('icdd.create'), variant: 'primary', value: true, primary: true, check: () => { if (chosen.size) return true; ui.toast.show(t('icdd.none'), { kind: 'warn' }); return false; } }] })) === true ? list.map((d) => d.id).filter((id) => chosen.has(id)) : null;
      const author = await D.require('data/comments').author();
      const went = await review.after(ask, (those, back) => review.review(ctx, those, { to: { kind: 'icdd' }, author, back }));
      if (!went) return null; const { answer: ids, reviewed } = went;
      try {
        const { metas, documents, pictures } = await documentsOf(ctx, ids, reviewed.transform);
        const label = String(name.value || '').trim() || t('icdd.default');
        const made = await icdd.build({ name: label, creator: reviewed.author, documents, links: await linksOf(metas, reviewed.transform), note: t('icdd.readme'), ontologies: own });
        const file = services.files.safeName(label, 'icdd');
        services.files.download(made.blob, file);
        const done = t('icdd.done', { name: file, n: i18n.formatNumber(documents.length), links: i18n.formatNumber(made.links) }) + (made.left ? ' ' + t('icdd.left', { n: i18n.formatNumber(made.left) }) : '') + (pictures.length ? ' ' + t('icdd.pictures', { names: i18n.listOf(pictures, 5) }) : '');
        shell.log(done, 'ok'); ui.toast.show(done, { kind: made.left ? 'warn' : 'ok' });
        return made;
      } catch (err) {
        const said = String((err && err.message) || err);
        shell.log(said, 'error'); ui.toast.show(said, { kind: 'error' });
        return null;
      }
    }
    return { create, ontologyField, ontologies, lacking, linksOf, originsOf, documentsOf };
  });
})();
