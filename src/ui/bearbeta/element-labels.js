// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Etiketter med QR-kod (P-435, P-222), a dialog from the model view's menu Data: a PDF of labels for the marked elements, or for all the
 * rooms, storeys, doors or equipment. The code holds what the person chooses: the element's own mark (bar code, serial number, Tag, GTIN or
 * GlobalId), which any reader reads as text, or a link that opens the element in the app (data/deep-link; ui/share/element-qr reads
 * it). Elements without the mark are counted and left out; Ändra de markerade numbers them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/element-labels', ['ui/base', 'ui/basic', 'ui/overlays', 'data/datasets', 'data/element-ids', 'data/deep-link', 'platform/files'], (base, basic, overlays, datasets, elementIds, deepLink, files) => {
    const { h, t, i18n } = base;
    const SHEETS = ['3x8', '2x7', '4x10'];
    /** The labels a PDF may have: hundreds of sheets are no use and take long to make. */
    const MAX = 500;
    /** What the labels can be made for, beside the marked elements: the classes. */
    const SETS = { rooms: ['IfcSpace'], storeys: ['IfcBuildingStorey'], doors: ['IfcDoor'], equipment: ['IfcTransportElement', 'IfcElectricAppliance', 'IfcSanitaryTerminal', 'IfcUnitaryEquipment', 'IfcAirTerminal', 'IfcPump', 'IfcFan', 'IfcBoiler', 'IfcValve', 'IfcSensor', 'IfcFireSuppressionTerminal', 'IfcFlowTerminal', 'IfcEnergyConversionDevice', 'IfcFlowMovingDevice', 'IfcFurniture', 'IfcFurnishingElement'] };
    /** The ids of a set's elements, one more than MAX at most. @param {string} id the model @param {string} what a key of SETS */
    async function idsOf(id, what) {
      const { engine } = await datasets.ensureOpen(id); const types = SETS[what] || [];
      const r = await engine.exec(`select id from data where guid is not null and typ in (${types.map(() => '?').join(', ')}) order by vaning, namn, id limit ${MAX + 1}`, types);
      return (r[0] ? r[0].values : []).map((x) => Number(x[0]));
    }
    /** What can be typed instead of a link's code (ui/share/code-find): the element's own mark when no other has it, else its GlobalId. @param {any} e @param {any[]} all */
    const typed = (e, all) => ['tag', 'barcode', 'serial'].map((k) => (all.filter((x) => x[k] === e[k]).length === 1 ? e[k] : '')).find((s) => s && s.length <= 22) || e.guid;
    /** The labels whose code opens the element in the app; the element's name stands beside it, and last what can be typed. @param {any} ds the model's record @param {any[]} elements */
    const linksOf = (ds, elements) => elements.filter((e) => e.guid).map((e) => ({ code: deepLink.linkOf(ds, { element: e.guid }), title: e.name || e.tag || e.cls, lines: [[e.type, e.cls].filter(Boolean).join(' · '), e.cls === 'IfcBuildingStorey' ? '' : e.storey], typed: typed(e, elements) }));
    /** @param {any[]} elements element-ids' read @param {string} kind @returns {any[]} */
    const labelsOf = (elements, kind) => elements.filter((e) => e[kind]).map((e) => ({ code: e[kind], title: e[kind], lines: [e.name || e.type, e.cls, e.storey] }));

    /** @param {{id: string, name: string}} ds @param {Array<number>} ids the marked elements @returns {Promise<{name: string, labels: number}|null>} */
    async function open(ds, ids) {
      const o = { what: ids.length ? 'marked' : 'rooms', kind: '', sheet: SHEETS[0] };
      let elements = /** @type {any[]} */ ([]); let cut = false; let asked = 0; let reading = Promise.resolve();
      const record = await datasets.get(ds.id);
      const has = (kind) => elements.filter((e) => e[kind === 'link' ? 'guid' : kind]).length;
      /** The elements of the choice; the code is the first mark that every one has, each its own, until the person has chosen. */
      const load = async () => {
        const mine = ++asked; const list = o.what === 'marked' ? ids : await idsOf(ds.id, o.what);
        const got = await elementIds.read(ds.id, list.slice(0, MAX));
        if (mine !== asked) return;
        elements = got; cut = list.length > MAX;
      };
      await load();
      o.kind = elementIds.KINDS.find((k) => k !== 'gtin' && elements.length && new Set(elements.map((e) => e[k]).filter(Boolean)).size === elements.length) || 'guid';
      const says = h('p', { class: 'dm-help', 'data-labels-count': '' });
      const count = () => {
        const own = o.kind !== 'link'; const n = has(o.kind); const codes = new Set(elements.map((e) => e[own ? o.kind : 'guid']).filter(Boolean));
        says.setAttribute('data-labels-count', String(n));
        says.textContent = [t('labels.count', { n }), own && n < elements.length ? t('labels.without', { n: elements.length - n }) : '', codes.size < n && o.kind !== 'gtin' ? t('labels.same', { n: n - codes.size }) : '', o.kind === 'gtin' ? t('labels.gtin') : '',
          own ? '' : t('labels.link.help'), !own && D.capabilities.isFileProtocol ? t('labels.link.file', { address: deepLink.HOME }) : '', cut ? t('labels.many', { n: i18n.formatNumber(MAX) }) : ''].filter(Boolean).join(' ');
      };
      count();
      const ok = await overlays.dialog.open({ title: t('labels.title'), size: 'sm',
        body: h('div', { class: 'dm-stack' },
          basic.select(t('labels.what'), (ids.length ? [{ value: 'marked', label: t('labels.what.marked', { n: i18n.formatNumber(ids.length) }) }] : []).concat(Object.keys(SETS).map((k) => ({ value: k, label: t('labels.what.' + k) }))), o.what, (v) => { o.what = v; reading = load().then(count); reading.catch((err) => D.log('element-labels', err)); }, { 'data-labels': 'what' }),
          basic.select(t('labels.kind'), elementIds.KINDS.concat(['link']).map((k) => ({ value: k, label: t('labels.kind.' + k) })), o.kind, (v) => { o.kind = v; count(); }, { 'data-labels': 'kind' }),
          basic.select(t('labels.sheet'), SHEETS.map((k) => ({ value: k, label: t('labels.sheet.' + k) })), o.sheet, (v) => { o.sheet = v; }, { 'data-labels': 'sheet' }), says),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('labels.make'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      await reading;
      const labels = o.kind === 'link' ? linksOf(record || ds, elements) : labelsOf(elements, o.kind);
      if (!labels.length) { overlays.toast.show(t('labels.none'), { kind: 'warn' }); return null; }
      const name = files.safeName(t('labels.name', { name: ds.name }), 'pdf');
      files.download(await D.require('viz/element-labels').pdf(labels, o.sheet, t('labels.name', { name: ds.name })), name);
      return { name, labels: labels.length };
    }
    return { MAX, SETS, idsOf, linksOf, labelsOf, open };
  });
})();
