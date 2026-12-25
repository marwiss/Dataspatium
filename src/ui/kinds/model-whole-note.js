// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Says, when a model is opened, that its tables do not hold all that its file has (data/model-whole), and offers to read it anew from its own
 * file. It stands until the person has answered it, and nothing is read without their press. A model is looked at once while the page is open.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/model-whole-note', ['ui/base', 'ui/overlays', 'data/model-whole'], (base, overlays, modelWhole) => {
    const { t, i18n } = base; const { toast } = overlays;
    /** @type {Set<string>} */ const seen = new Set();
    /** @param {{shell: any}} ctx @param {any} ds the model that is opened */
    async function look(ctx, ds) {
      if (!ds || ds.kind !== 'model' || seen.has(ds.id)) return;
      seen.add(ds.id);
      try {
        const got = await modelWhole.lacks(ds.id); if (!got) return;
        const text = t('modelwhole.lacks', { name: got.name, what: got.what }) + ' ' + t('modelwhole.lacks.' + got.original, { size: i18n.formatBytes(got.size) }); ctx.shell.log(text, 'warn');
        toast.show(text, Object.assign({ kind: 'warn', timeout: 0 }, got.original === 'kept' ? { action: { label: t('modelwhole.again'), onClick: () => { void again(ctx, ds); } } } : {}));
      } catch (err) { seen.delete(ds.id); D.log('model-whole', err); }
    }
    async function again(/** @type {{shell: any}} */ ctx, /** @type {any} */ ds) {
      try { await modelWhole.readAgain(ds.id); const text = t('modelwhole.done', { name: ds.name }); ctx.shell.log(text, 'ok'); toast.show(text, { kind: 'ok' }); } catch (err) { seen.delete(ds.id); overlays.failed(ctx.shell, err); }
    }
    return { look, /** Looked at again the next time it is opened. @param {string} id */ forget: (id) => { seen.delete(id); } };
  });
})();
