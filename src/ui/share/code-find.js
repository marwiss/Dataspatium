// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a code read or typed means among the models of this browser (P-222): a link of the app's (data/deep-link), a GlobalId, or an
 * element's own mark as the labels print it (data/element-ids: BarCode, SerialNumber, Tag, GTIN). The chosen model is searched before the
 * others, and the others only when it has no hit. Nothing is opened here, and a code is never used as a web address.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/code-find', ['data/datasets', 'data/deep-link'], (datasets, deepLink) => {
    /** The longest code, and the most elements told of. */
    const LONGEST = 2000; const MOST = 50;
    const GUID = /^[0-3][0-9A-Za-z_$]{21}$/;
    /** What a web address, a mail, a network or a contact in a code begins with. */
    const ADDRESS = /^(www\.|[a-z][a-z0-9+.-]*:\/\/|(https?|javascript|data|blob|file|mailto|tel|sms|smsto|geo|wifi|begin|mecard|otpauth|dataspatium[a-z-]*):)/i;
    /** The text without the space round it; a GlobalId printed on two lines is one word again. */
    const clean = (text) => { const s = String(text || '').trim(); const whole = s.replace(/\s+/g, ''); return GUID.test(whole) ? whole : s; };
    /** Whether a text can be a label's own mark: one short line that is no address. @param {string} text */
    const isMark = (text) => { const s = clean(text); return s.length > 0 && s.length <= 200 && !/[\r\n]/.test(s) && !ADDRESS.test(s); };
    /** Whether a code the camera sees is worth stopping for. @param {string} text */
    const takes = (text) => { const s = clean(text); return s.length <= LONGEST && (!!deepLink.parse(s) || isMark(s)); };

    /** The elements of a model with a mark. @param {any} ds @param {string} mark @returns {Promise<any[]>} */
    async function inModel(ds, mark) {
      const guid = GUID.test(mark);
      try {
        const { engine } = await datasets.ensureOpen(ds.id);
        const ids = D.require('data/element-ids'); const sets = [ids.OCCURRENCE, 'BarCode', ids.OCCURRENCE, 'SerialNumber', ids.PRODUCT, 'GlobalTradeItemNumber'];
        const sql = guid ? 'guid = ?' : 'tagg = ? collate nocase or id in (select id from _properties where varde = ? collate nocase and ((uppsattning = ? and namn = ?) or (uppsattning = ? and namn = ?) or (uppsattning = ? and namn = ?)))';
        const r = await engine.exec(`select id, guid, typ, namn, vaning from data where guid is not null and (${sql}) order by id limit ${MOST}`, guid ? [mark] : [mark, mark, ...sets]);
        return (r[0] ? r[0].values : []).map((x) => ({ dataset: ds, id: Number(x[0]), guid: String(x[1]), cls: String(x[2] || ''), name: String(x[3] || ''), storey: String(x[4] || '') }));
      } catch (err) { D.log('code-find', ds.name, err); return []; }
    }
    /**
     * @param {string} text @param {any[]} list the browser's datasets @param {string|null} [first] the id of the chosen one
     * @returns {Promise<{route: {mode: string, object: string}|null, hits: any[]}>} the link's route, or the elements that have the mark
     */
    async function find(text, list, first = null) {
      const s = clean(text); const route = s.length <= LONGEST ? deepLink.parse(s) : null;
      if (route || !isMark(s)) return { route, hits: [] };
      await D.ensure(['bearbeta'], () => D.require('data/element-ids'));
      const models = list.filter((d) => d.kind === 'model'); const chosen = models.find((d) => d.id === first);
      const got = chosen ? await inModel(chosen, s) : [];
      if (!got.length) for (const d of models) if (d !== chosen && got.length < MOST) got.push(...await inModel(d, s));
      return { route: null, hits: got.slice(0, MOST) };
    }
    /** The route to a hit. @param {any} hit */
    const routeOf = (hit) => /** @type {any} */ (deepLink.parse(deepLink.linkOf(hit.dataset, { element: hit.guid })));
    return { MOST, isMark, takes, find, routeOf };
  });
})();
