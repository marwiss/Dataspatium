// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The material passport of a whole building as a document (P-2443): the context of the built-in template Materialpass (docgen/documents),
 * and as `_tables` the sheets of its Excel file, both from analysis/material-passport. The document has the sums and the first parts, the
 * Excel file every part. The first page is the building in brief: its heaviest materials, and what is unknown with the most mass first. What the model does not say follows, with how many parts it is about. Every value is literal text for the
 * Markdown (docgen/markdown.literal); names and contact data are cleaned by docgen/generate (data/handover-texts). Nothing is sent, and
 * the model is not changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/material-passport', ['docgen/markdown', 'data/datasets', 'ui/i18n', 'platform/turns'], (markdown, datasets, i18n, turns) => {
    const t = i18n.t; const lit = markdown.literal; const n = (v) => i18n.formatNumber(Number(v) || 0);
    /** The most rows of a table of the document; the Excel file has them all. */
    const MOST = 300; const MOST_PARTS = 200; const MOST_BRIEF = 8;
    const amount = (v, unit, digits) => (typeof v === 'number' ? `${i18n.formatNumber(v, { maximumFractionDigits: digits })}\u00a0${unit}` : '');
    /** The first GlobalIds, and how many more there are. @param {string[]} list */
    const guidsOf = (list) => lit(list.slice(0, 2).join(' ') + (list.length > 2 ? ' +' + n(list.length - 2) : ''));
    /** @param {any} g */
    const sums = (g) => ({ volym: amount(g.volume, 'm³', 2), area: amount(g.area, 'm²', 1), massa: amount(g.mass, 'kg', 0) + (g.mass !== null && g.noMass ? ' ' + t('passport.partly', { n: n(g.noMass) }) : '') });
    /** Rows of a table of the document. @param {any[]} list @param {(x: any) => any} rowOf @param {number} [most] */
    const listOf = (list, rowOf, most = MOST) => ({ finns: list.length > 0, inga: !list.length, rader: list.slice(0, most).map(rowOf), fler: list.length > most ? lit(t('passport.more', { n: n(list.length - most) })) : '' });

    /** What was read last, for a review, a preview and the document of the same model. @type {{key: string, got: Promise<any>}|null} */
    let memo = null;
    /** @param {string} id @param {any} meta @param {any} options */
    async function read(id, meta, options) {
      const passport = await D.ensure(['analysera'], () => D.require('analysis/material-passport'));
      const key = JSON.stringify([id, meta.updatedAt, meta.name, i18n.locale(), await D.require('analysis/climate').settled(id)]);
      if (!memo || memo.key !== key) { const own = { key, got: passport.gather(id, options).then((raw) => turns.through(passport.buildSteps(raw))) }; memo = own; own.got.catch(() => { if (memo === own) memo = null; }); }
      return { passport, P: await memo.got };
    }

    /** The context of the template. @param {string} id the model's dataset @param {{signal?: AbortSignal, onProgress?: (share: number) => void}} [options] */
    async function context(id, options = {}) {
      const meta = await datasets.get(id); if (!meta) throw new Error(t('err.dataset.gone'));
      const model = D.require('data/model'); if (!model.isModel(meta) || model.isDxf(meta)) throw new Error(t('passport.err.model'));
      const { passport, P } = await read(id, meta, { onProgress: options.onProgress }); if (options.signal && options.signal.aborted) throw new Error('stopped');
      const { classWord } = D.require('ui/thing-words'); const cls = (c) => lit(classWord(String(c || ''))); const bare = t('modeldesc.nostatus'); const status = (s) => lit(passport.statusWord(s) || bare.charAt(0).toUpperCase() + bare.slice(1));
      /** A part by its name, with its class where the name does not say it. @param {any} p */
      const partWord = (p) => { const word = classWord(String(p.cls || '')); return lit(!p.name ? word : p.name.toLowerCase().includes(word.toLowerCase()) ? p.name : `${p.name} (${word})`); };
      const gtin = (v) => (!v ? { gtin: '', kod: '' } : passport.gtinOk(v) ? { gtin: lit(v), kod: '' } : { gtin: '', kod: lit(`${v} (${t('passport.gtin.wrong')})`) });
      const made = (P.version.saved || meta.updatedAt || '').slice(0, 10);
      return {
        datamangd: lit(meta.name), modell: lit(meta.name), beskrivning: lit(meta.description || ''), datum: i18n.formatDate(new Date()), app: `Dataspatium ${D.version}`, _datasetId: id, _tables: await turns.through(passport.tableSteps(P)),
        projekt: lit(P.facts.project), byggnad: lit(P.facts.buildings.join('; ')), fastighet: lit(P.facts.property), adress: lit(P.facts.address), fil: lit(P.version.file), version: lit([P.version.version, made].filter(Boolean).join(', ')),
        antal: n(P.totals.count), volym: amount(P.totals.volume, 'm³', 1) || lit(t('passport.unknown')), massa: P.totals.mass === null ? lit(t('passport.unknown')) : amount(P.totals.mass, 'kg', 0) + (P.totals.noMass ? ' ' + t('passport.partly', { n: n(P.totals.noMass) }) : ''),
        utanmassa: P.totals.noMass ? lit(t('passport.nomass', { n: n(P.totals.noMass), all: n(P.totals.single) }) + (P.totals.partly ? ' ' + t('passport.partial', { mass: amount(P.totals.partly, 'kg', 0) }) : '')) : '',
        rivs: P.totals.gone.count ? [t('passport.gone', { n: n(P.totals.gone.count) }), amount(P.totals.gone.volume, 'm³', 1), P.totals.gone.mass === null ? '' : amount(P.totals.gone.mass, 'kg', 0) + (P.totals.gone.noMass ? ' ' + t('passport.partly', { n: n(P.totals.gone.noMass) }) : '')].filter(Boolean).join(', ') : '',
        farligt: lit(P.hazards.length ? t('passport.brief.hazards', { n: P.hazards.length }) : t('passport.brief.nohazards')),
        tyngsta: listOf(P.heaviest, (g) => Object.assign({ namn: lit(g.name), antal: n(g.count) }, sums(g)), MOST_BRIEF),
        okant: listOf(P.unknown, (g) => ({ namn: lit(g.name || t('passport.nomaterial')), vad: lit(passport.unknownWord(g)), volym: sums(g).volym, massa: amount(g.mass, 'kg', 0) }), MOST_BRIEF),
        saknas: listOf(P.missing, (m) => ({ text: lit(passport.missingWord(m)) })),
        produkter: listOf(P.products, (g) => Object.assign({ namn: lit(g.name || t('passport.noproduct')), klass: cls(g.cls), tillverkare: lit([g.maker, g.model].filter(Boolean).join(', ')), klassning: lit(g.code), status: status(g.status), antal: n(g.count), guid: g.type ? lit(g.type) : guidsOf(g.guids) }, gtin(g.gtin), sums(g))),
        material: listOf(P.materials, (g) => Object.assign({ namn: lit(g.name), kategori: lit(g.category), status: status(g.status), antal: n(g.count), farligt: g.hazard ? lit(t('passport.hazard')) : '', guid: guidsOf(g.guids) }, sums(g))),
        klassningar: listOf(P.classes, (g) => Object.assign({ namn: lit(g.code || t('passport.nocode')), antal: n(g.count), guid: guidsOf(g.guids) }, sums(g))),
        statusar: listOf(P.statuses, (g) => Object.assign({ namn: status(g.status), antal: n(g.count), guid: guidsOf(g.guids) }, sums(g))),
        farliga: listOf(P.hazards, (h) => ({ guid: lit(h.guid), klass: cls(h.cls), namn: lit(h.name), vaning: lit(h.storey), kalla: lit(h.from), vad: lit(h.what), varde: lit(h.value) })),
        delar: listOf(P.parts, (p) => Object.assign({ guid: lit(p.guid), del: partWord(p), klass: cls(p.cls), namn: lit(p.name), vaning: lit(p.storey), material: lit(p.whole ? t('passport.whole') : p.materials.join(', ')), klassning: lit(p.code), status: status(p.status) }, sums(p)), MOST_PARTS),
      };
    }
    return { context };
  });
})();
