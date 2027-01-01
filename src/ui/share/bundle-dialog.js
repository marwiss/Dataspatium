// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Sharing bundles: the dialog that creates one (chosen datasets plus charts, dashboards, templates, notebooks
 * and scripts, with a message and the sender's name), the summary shown when a bundle or a GitHub folder comes
 * in, and the report of what a restore brought. Used by Dela, by Hantera's restore zone and by the GitHub card.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/bundle', ['ui/base'], (base) => {
    const { h, t, i18n } = base;

    /**
     * Selective sharing bundle: chosen datasets plus charts, dashboards, templates, notebooks and scripts.
     * @param {any} ctx the mode context (ui, services, store, shell)
     * @param {{datasetIds?: string[]}} [options] preselected datasets (default: all)
     */
    /**
     * The bundle dialog: choose datasets and contents, review, build. Downloads the file unless `options.deliver(blob, name)`
     * takes it (Dela sends it to a CDE that way). Returns the build result, or null when cancelled.
     * @param {any} ctx @param {{datasetIds?: string[], deliver?: (blob: Blob, name: string) => Promise<void>}} [options]
     */
    async function shareBundle(ctx, options = {}) {
      const { ui, services, store, shell } = ctx;
      const all = store.get().datasets;
      const first = new Set(options.datasetIds || []);
      // The ones chosen beforehand first, so that they are not spread among all the others.
      const list = all.filter((d) => first.has(d.id)).concat(all.filter((d) => !first.has(d.id)));
      const comments = D.require('data/comments');
      const author = await comments.author();
      // What was written stays when the review after it is stopped: asked for again with the same datasets chosen, the package has it.
      const texts = ['name', 'message'].map((x) => `bundle.${x}:${(options.datasetIds || []).join()}`); const forget = () => base.forgetText(...texts);
      const name = /** @type {any} */ (base.keepText(texts[0], h('dm-input', { label: t('bundle.name') }), t('bundle.default.name')));
      const authorIn = /** @type {any} */ (h('dm-input', { label: t('comments.author'), help: t('bundle.author.help') }));
      authorIn.value = author;
      const message = /** @type {any} */ (base.keepText(texts[1], h('dm-input', { type: 'textarea', rows: '3', label: t('bundle.message'), help: t('bundle.message.help') })));
      const chosen = new Set(options.datasetIds || list.map((d) => d.id));
      const kinds = D.require('data/kinds');
      /** Datasets that go without their files, to make the bundle smaller. */
      const withoutFiles = new Set();
      /** A dataset with files says how large they are and can leave them behind. */
      const filesChoice = (d) => {
        if (!kinds.of(d).files) return null;
        const sw = /** @type {any} */ (h('dm-switch', { label: t(kinds.of(d).files === 'pictures' ? 'bundle.files.pictures' : 'bundle.files.originals') }));
        sw.checked = true;
        sw.addEventListener('change', () => { if (sw.checked) withoutFiles.delete(d.id); else withoutFiles.add(d.id); });
        const size = h('span', { class: 'dm-help dm-small' });
        const line = h('div', { class: 'dm-bundle-files' }, sw, size);
        // What the switch leaves behind: for a kind whose pictures the app made itself (a raster's previews) only the originals,
        // so a raster without originals (a saved orthophoto) has no switch.
        D.require('data/dataset-files').list(d.id, kinds.of(d).derived ? 'original' : undefined).then((files) => {
          if (!files.length) { line.remove(); return; }
          size.textContent = i18n.formatBytes(files.reduce((n, f) => n + f.size, 0));
        }).catch((err) => D.log('bundle', err));
        return line;
      };
      /** @type {Array<() => void>} */
      const follows = [];
      const switchOf = (d) => {
        const sw = /** @type {any} */ (h('dm-switch', { label: `${kinds.nameAmong(d, list)} (${kinds.summary(d)})` }));
        sw.checked = chosen.has(d.id);
        // The files' choice stands only under a dataset that goes along.
        const files = filesChoice(d);
        const follow = () => { if (files) files.hidden = !sw.checked; };
        sw.addEventListener('change', () => { if (sw.checked) chosen.add(d.id); else chosen.delete(d.id); follow(); told(); });
        follow(); follows.push(follow);
        return h('div', { class: 'dm-stack-xs' }, sw, files);
      };
      const switches = list.map(switchOf);
      /** Every dataset on the list on or off in one press. @param {boolean} on */
      const chooseAll = (on) => {
        for (const d of list) { if (on) chosen.add(d.id); else chosen.delete(d.id); }
        for (const el of switches) /** @type {any} */ (el.querySelector('dm-switch')).checked = on;
        for (const follow of follows) follow();
        told();
      };
      const allRow = list.length > 3 ? h('div', { class: 'dm-row-wrap', 'data-bundle-all': '' },
        ui.button({ title: t('tip.package.all'), label: t('api.picker.all'), size: 'sm', variant: 'ghost', onClick: () => chooseAll(true) }), ui.button({ title: t('tip.package.none'), label: t('api.picker.none'), size: 'sm', variant: 'ghost', onClick: () => chooseAll(false) })) : null;
      // What lies in the trash goes only when chosen here, one by one (F131 b).
      const trash = store.get().trash || [];
      const trashSwitches = trash.map(switchOf);
      const inc = { charts: true, dashboards: true, documents: true, notebooks: true, scripts: true, lists: true };
      const incSwitches = Object.keys(inc).map((k) => {
        const sw = /** @type {any} */ (h('dm-switch', { label: t('bundle.include.' + k) }));
        sw.checked = true;
        sw.addEventListener('change', () => { inc[k] = sw.checked; told(); });
        return sw;
      });
      // What goes along is said: how many of the datasets, and how many charts, templates, scripts and lists, by name when opened.
      const going = h('h4', { 'data-bundle-going': '' }); const also = h('summary'); const names = h('p', { class: 'dm-help dm-own-name', 'data-bundle-also-names': '' }); let turn = 0;
      const told = async () => {
        const now = ++turn;
        going.textContent = t('bundle.datasets.going', { n: list.filter((d) => chosen.has(d.id)).length, of: list.length });
        const found = await services.workspace.bundleExtras(Array.from(chosen), inc).catch((/** @type {any} */ err) => { D.log('bundle', err); return null; });
        if (now !== turn) return;
        also.textContent = t('bundle.also', { n: found ? found.length : '?' }); names.textContent = (found || []).map((/** @type {any} */ x) => x.name).join(', ');
      };
      await told();
      const dpSwitch = /** @type {any} */ (h('dm-switch', { label: t('bundle.datapackage'), 'data-bundle-datapackage': '' }));
      // The selection, if the user has one in a dataset on the list: send all of it or only that.
      const selected = D.require('data/selection').get();
      const onlySwitch = selected && list.some((d) => d.id === selected.datasetId) ? /** @type {any} */ (h('dm-switch', { label: t('bundle.only.selection', { n: i18n.formatNumber(selected.rowids.length) }) })) : null;
      const unapproved = list.some((d) => d.kind === 'model') ? await D.ensure(['model'], () => D.require('ui/share/unapproved-note').all(ctx, list, null)) : null;
      const body = h('div', { class: 'dm-stack' },
        h('p', { class: 'dm-help', text: t('bundle.help') }), unapproved, name, message, authorIn,
        going, onlySwitch, allRow, list.length ? h('div', { class: 'dm-stack-sm' }, switches) : h('p', { class: 'dm-help', text: t('datasets.empty') }),
        trash.length ? h('details', { class: 'dm-more', 'data-bundle-trash': '' }, h('summary', { text: t('bundle.trash', { n: trash.length }) }), h('p', { class: 'dm-help', text: t('bundle.trash.help') }), h('div', { class: 'dm-stack-sm' }, trashSwitches)) : null,
        h('details', { class: 'dm-more', 'data-bundle-also': '' }, also, h('div', { class: 'dm-row-wrap' }, incSwitches), names),
        // The tables also as a Frictionless data package (CSV and schema) for programs without the app (io/datapackage).
        h('details', { class: 'dm-more' }, h('summary', { text: t('common.more') }), dpSwitch, h('p', { class: 'dm-help dm-xs', text: t('bundle.datapackage.help') })));
      const box = () => ui.dialog.open({ title: t('bundle.title'), help: 'dela', body, size: 'lg', actions: [{ label: t('common.cancel'), value: false }, { label: t('bundle.create'), variant: 'primary', value: true, primary: true, check: () => { if (chosen.size || Object.values(inc).some(Boolean)) return true; ui.toast.show(t('bundle.nothing'), { kind: 'warn' }); return false; } }] });
      // Personal data in the chosen datasets: keep, pseudonymise or drop in the copy before it leaves the app (ui/share/review, the
      // group 'share' in src/boot.js).
      const review = await D.ensure(['share'], () => D.require('ui/share/review'));
      const went = await review.after(async () => { if (await box() === true) return true; forget(); return null; }, (_ok, back) => review.review(ctx, Array.from(chosen), { include: inc, to: { kind: 'bundle' }, back }));
      if (!went) return null; const { reviewed } = went;
      for (const id of withoutFiles) {
        if (!chosen.has(id)) continue;
        const tr = reviewed.transform[id] || (reviewed.transform[id] = { drop: [], hash: [], mask: [], side: {} });
        tr.originals = true;
      }
      if (onlySwitch && onlySwitch.checked) {
        const tr = reviewed.transform[selected.datasetId] || (reviewed.transform[selected.datasetId] = { drop: [], hash: [], mask: [], side: {} });
        tr.only = selected.rowids;
      }
      try {
        shell.setStatus('saving');
        const label = name.value.trim() || t('bundle.default.name');
        if (authorIn.value.trim() !== author) await comments.setAuthor(authorIn.value);
        const res = await services.workspace.bundle({ name: label, datasetIds: Array.from(chosen), include: inc, author: authorIn.value.trim(), message: message.value, transform: reviewed.transform, extras: reviewed.extras || {}, datapackage: !!dpSwitch.checked });
        const note = review.summary(reviewed.transform);
        if (note) shell.log(note, 'info');
        const file = services.files.safeName(label, 'dataspatium.zip');
        if (options.deliver) await options.deliver(res.blob, file); else services.files.download(res.blob, file);
        forget();
        shell.log(t('bundle.done', { name: file, n: res.counts.datasets }), 'ok');
        ui.toast.show(t('bundle.done', { name: file, n: res.counts.datasets }), { kind: 'ok' });
        shell.setStatus('saved');
        return res;
      } catch (err) {
        shell.log(String((err && err.message) || err), 'error');
        ui.toast.show(String((err && err.message) || err), { kind: 'error' });
        shell.setStatus('saved');
        return null;
      }
    }

    /** Log and announce what a restore brought in. */
    function reportRestore(ctx, res) {
      const { ui, shell } = ctx;
      // Everything was here already: nothing came in, and that is no success to report as one.
      if (!res.imported.length && !(res.replaced || []).length && res.existing) {
        shell.log(t('datasets.restore.none'), 'info'); ui.toast.show(t('datasets.restore.none'), { kind: 'info' });
        for (const s of res.skipped) shell.log(s, 'warn');
        return;
      }
      const text = res.replaced && res.replaced.length ? t('datasets.restore.done.replaced', { n: res.imported.length, replaced: res.replaced.length }) : t('datasets.restore.done', { n: res.imported.length });
      shell.log(text, 'ok');
      const first = res.imported[0] || (res.replaced || [])[0];
      // The way on to what came in.
      ui.toast.show(text, first ? { kind: 'ok', timeout: 8000, action: { label: t('bundle.open.show'), onClick: () => { ctx.store.set({ selectedId: first.id }); shell.activate('hantera'); } } } : { kind: 'ok' });
      if (res.existing) shell.log(t('datasets.restore.existing', { n: res.existing }), 'info');
      for (const s of res.skipped) shell.log(s, 'warn');
    }

    /**
     * What a bundle or a GitHub folder brings: sender, message, the changes per dataset and, for datasets that
     * already exist here, whether to take the incoming version. Resolves with {replaceIds} or null when cancelled.
     */
    async function incomingSummary(ctx, opened, title) {
      const { ui } = ctx;
      const manifest = opened.manifest || {};
      const existing = new Map((opened.existing || []).map((d) => [d.id, d]));
      const replaceSet = new Set();
      const changes = new Map((manifest.changes || []).map((c) => [c.id, c]));
      const sender = [manifest.author, manifest.created ? i18n.formatDateTime(manifest.created) : ''].filter(Boolean).join(', ');
      const sections = (manifest.datasets || []).map((d) => {
        const here = existing.get(d.id);
        const steps = (changes.get(d.id) || { entries: [] }).entries;
        const nodes = [h('h4', { class: 'dm-own-name' }, d.name, ' ', h('dm-badge', { kind: here ? 'warn' : 'ok', text: here ? t('bundle.open.exists') : t('bundle.open.new') }))];
        if (steps.length) {
          nodes.push(h('ul', { class: 'dm-help' }, steps.slice(-8).map((s) => h('li', { text: `${i18n.formatDateTime(s.ts)}: ${s.text}` }))));
          if (steps.length > 8) nodes.push(h('p', { class: 'dm-help', text: t('bundle.open.more', { n: steps.length - 8 }) }));
        }
        if (here) {
          const sw = /** @type {any} */ (h('dm-switch', { label: t('bundle.open.replace', { name: here.local }) }));
          sw.addEventListener('change', () => { if (sw.checked) replaceSet.add(d.id); else replaceSet.delete(d.id); });
          nodes.push(sw);
        }
        return h('div', { class: 'dm-stack-sm' }, nodes);
      });
      const body = h('div', { class: 'dm-stack' },
        h('p', { class: 'dm-help', text: manifest.author ? t('bundle.open.from', { sender }) : t('bundle.open.unsigned', { sender }) }),
        manifest.message ? h('div', { class: 'dm-card' }, h('p', { text: manifest.message })) : null,
        sections.length ? h('div', { class: 'dm-stack' }, sections) : h('p', { class: 'dm-help', text: t('bundle.open.nodatasets') }),
        existing.size ? h('p', { class: 'dm-help', text: t('bundle.open.replace.help') }) : null);
      const ok = await ui.dialog.open({ title, body, size: 'lg', actions: [{ label: t('common.cancel'), value: false }, { label: t('bundle.open.ok'), variant: 'primary', value: true, primary: true }] });
      return ok === true ? { replaceIds: Array.from(replaceSet) } : null;
    }

    /**
     * Open a bundle (or a backup) file: show the incoming summary for bundles, then restore.
     * @param {any} ctx @param {File|Blob} file @param {{strict?: boolean, from?: string}} [options] strict: the file waits somewhere until it is
     *   taken in, so what fails is thrown (`told`), and so is a cancel (`later`), for the file to stay where it waits; from: who it comes from
     */
    async function receiveFile(ctx, file, options = {}) {
      const { services, shell, ui } = ctx;
      const later = () => { if (options.strict) throw Object.assign(new Error(t('bundle.open.later')), { told: true, later: true }); return null; };
      try {
        const opened = await services.workspace.inspect(file).catch((err) => { D.log('share', 'the file is no package', err); throw new Error(t('bundle.open.notbundle')); });
        // Packages from the field come in by the same doors as bundles.
        const field = D.require('data/field-form').fromEntries(opened.entries, opened.manifest);
        if (field) return await D.ensure(['field'], () => D.require('ui/field/receive').open(ctx, field, { from: options.from, later }));
        // Another ZIP would be read as an empty backup, and nothing would be said.
        if (!opened.manifest && !Object.keys(opened.entries).some((p) => /\.sqlite$/i.test(p) || /^(charts|dashboards|documents|notebooks|scripts|lists)\//.test(p))) throw new Error(t('bundle.open.notbundle'));
        let replaceIds = [];
        if (opened.manifest && opened.manifest.kind === 'bundle') {
          const choice = await incomingSummary(ctx, opened, t('bundle.open.title', { name: opened.manifest.name || t('bundle.default.name') }));
          if (!choice) return later();
          replaceIds = choice.replaceIds;
        }
        const res = await services.workspace.restore(opened, { replaceIds });
        reportRestore(ctx, res);
        return res;
      } catch (err) {
        if (err && err.later) { shell.log(err.message, 'info'); ui.toast.show(err.message, { kind: 'info' }); throw err; }
        shell.log(String((err && err.message) || err), 'error');
        ui.toast.show(t('common.error') + ': ' + ((err && err.message) || err), { kind: 'error' });
        if (options.strict) throw Object.assign(err instanceof Error ? err : new Error(String(err)), { told: true });
        return null;
      }
    }

    return { shareBundle, incomingSummary, reportRestore, receiveFile };
  });
})();
