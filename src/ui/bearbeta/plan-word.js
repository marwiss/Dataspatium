// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A municipality's ordinary Word file taken into use (data/plan-word, docgen/word-tags); the file itself is never changed, what is made
 * is a copy with bookmarks.
 *
 * `sections` (P-1266): the headings of a comprehensive plan's Word file made into sections, with the areas each seems to be about as
 * proposals the person ticks or leaves out. The copy becomes the plan's text and the original stays among its files; the links are made
 * as one step that can be undone.
 * `tagDescription` (P-1267): a detailed plan's description tagged as Lantmäteriet's Planbeskrivning 2.0: each heading's theme and
 * group, and the motives with their provisions, gone through by the person; what the plan's provisions and the annex still ask for is
 * told beside it. The tagged copy is downloaded, nothing is sent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-word', ['ui/base', 'data/datasets', 'data/dataset-files', 'data/plan-delivery', 'data/plan-word', 'data/plan-edit', 'data/plan-themes', 'docgen/word-tags', 'platform/files'], (base, datasets, dsFiles, delivery, word, planEdit, themes, wordTags, files) => {
    const { h, t, i18n, replace } = base;
    const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const stemOf = (name) => String(name).split('/').pop().replace(/\.docx$/i, '');
    /** The plan's rows as objects. @param {string} id */
    async function rowsOf(id) { const names = (await datasets.columns(id)).map((c) => c.name); return (await datasets.allRows(id)).map((r) => /** @type {any} */ (Object.fromEntries(names.map((n, i) => [n, r[i]])))); }
    /** A tick with its words. @param {any} x what is ticked, by its `on` @param {any} attrs @param {string} words @param {() => void} changed */
    function tickOf(x, attrs, words, changed) {
      const box = /** @type {any} */ (h('input', Object.assign({ type: 'checkbox' }, attrs))); box.checked = x.on;
      box.addEventListener('change', () => { x.on = box.checked; changed(); }); return h('label', { class: 'dm-check' }, box, h('span', { text: words }));
    }
    const notes = (got) => [got.guessed ? h('p', { class: 'dm-warn dm-small', 'data-planword-guessed': '', text: t('planword.guessed') }) : null, got.signed ? h('p', { class: 'dm-warn dm-small', text: t('planword.signed') }) : null];

    /**
     * @param {any} ctx shell context @param {string} id the comprehensive plan's dataset @param {{name: string, kind: string}} f its Word file
     * @returns {Promise<null|{sections: number, links: number, file: string}>} null when the person did not go through with it
     */
    async function sections(ctx, id, f) {
      const file = await dsFiles.read(id, f.name, f.kind); if (!file) throw new Error(t('document.original.missing'));
      const got = await wordTags.read(file.bytes); if (!got.parts.length) throw new Error(t('planword.err.none'));
      // A bookmark another of the plan's documents has is taken: the links go by it in the map's file (G669).
      const others = (await delivery.sectionsOf(id)).filter((x) => x.dokument !== f.name).map((x) => x.avsnitt); const list = word.sections(got.parts, await rowsOf(id), got.names.concat(others)); const count = h('p', { class: 'dm-small', role: 'status', 'data-planword-count': '' });
      const idsOf = (x) => Array.from(new Set(x.links.filter((l) => l.on).flatMap((l) => l.ids)));
      const tell = () => { count.classList.remove('dm-error'); const on = list.filter((x) => x.on); count.textContent = t('planword.count', { n: on.length, links: on.reduce((n, x) => n + idsOf(x).length, 0) }); };
      const item = (x, i) => h('div', { class: 'dm-stack-xs', 'data-planword-part': x.key },
        x.had ? h('div', { class: 'dm-row-wrap' }, h('span', { text: x.title }), h('dm-badge', { text: t('planword.had') })) : tickOf(x, { 'data-planword-on': x.key }, x.title, tell),
        got.parts[i].path.length ? h('span', { class: 'dm-help dm-small', text: got.parts[i].path.join(' › ') }) : null,
        ...(x.had ? [] : x.links.map((l) => tickOf(l, { 'data-planword-link': l.label }, t(l.why === 'name' ? 'planword.link.name' : 'planword.link.type', { name: l.label, n: l.ids.length }), tell))));
      tell();
      const check = () => { if (list.some((x) => x.on)) return true; count.classList.add('dm-error'); count.textContent = t('planword.err.choose'); return false; };
      const ok = await ctx.ui.dialog.open({ title: t('planword.sections'), help: 'planer', size: 'lg', body: h('div', { class: 'dm-stack', 'data-planword-dialog': 'sections' }, h('p', { class: 'dm-help', text: t('planword.sections.note', { file: f.name }) }), ...notes(got), count, h('div', { class: 'dm-stack-sm' }, ...list.map(item))),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('planword.sections.make'), value: true, variant: 'primary', check }] });
      if (ok !== true) return null;
      const chosen = list.filter((x) => x.on); const made = await wordTags.tag(file.bytes, chosen.map((x) => ({ name: x.name, from: x.from, to: x.to })));
      let stored = ''; let links = 0;
      // The copy, the original's new role, the sections and the links: one step to take back (P-1314).
      await (await D.ensure(['recipes'], () => D.require('data/recipes'))).together(id, t('planword.sections'), async () => {
        const added = await delivery.addFiles(id, [new File([/** @type {any} */ (made)], t('planword.sections.file', { name: stemOf(f.name) }) + '.docx', { type: TYPE })], { instead: f.name }); stored = added.added[0].namn;
        const now = new Map((await delivery.sectionsOf(id)).filter((s) => s.dokument === stored).map((s) => [s.avsnitt, s])); const steps = [];
        for (const x of chosen) {
          const s = now.get(x.name); if (!s) continue; const at = { avsnitt: s.avsnitt, dokument: s.dokument }; const ids = idsOf(x);
          if (x.typ && x.typ !== s.typ) steps.push({ op: 'plan_section_set', params: Object.assign({}, at, { typ: x.typ }) });
          // What the reading took from the areas' names is no longer a guess once the person has gone through it.
          const guessed = s.objekt.filter((_o, i) => s.kallor[i] === 'text'); if (guessed.length) steps.push({ op: 'plan_unlink', params: Object.assign({}, at, { objekt: JSON.stringify(guessed) }) });
          if (ids.length) { steps.push({ op: 'plan_link', params: Object.assign({}, at, x.typ ? { typ: x.typ } : {}, { objekt: JSON.stringify(ids) }) }); links += ids.length; }
        }
        if (steps.length) await planEdit.applyChanges(id, steps, { tool: 'plan-word', at: new Date().toISOString() });
      });
      await datasets.flushSaves();
      const said = t('planword.sections.made', { n: chosen.length, links, file: stored }); ctx.shell.log(said, 'ok'); ctx.ui.toast.show(said, { kind: 'ok', timeout: 9000 });
      return { sections: chosen.length, links, file: stored };
    }

    /**
     * @param {any} ctx shell context @param {string} id the detailed plan's dataset @param {File} [given] the Word file; asked for without one
     * @returns {Promise<null|{blob: Blob, name: string, parts: number}>} null when the person did not go through with it
     */
    async function tagDescription(ctx, id, given) {
      const file = given || (await files.pick({ accept: '.docx' }))[0]; if (!file) return null;
      const info = (await datasets.ensureOpen(id)).meta.plan || {}; await D.ensure(['export']); const description = D.require('docgen/plan-description');
      if (!description.toXml(info, [{ name: 'x', tema: 'x', grupp: 'x' }], { id: 'x', now: 'x' })) throw new Error(t('planword.err.noid'));
      const bytes = new Uint8Array(await file.arrayBuffer()); const got = await wordTags.read(bytes);
      if (got.tagged) throw new Error(t('planword.err.tagged')); if (!got.parts.length) throw new Error(t('planword.err.none'));
      const rows = await rowsOf(id); const annex = await themes.load(); const list = word.tags(got.parts, rows, annex, got.names); const provisions = word.provisions(rows); const asked = description.asked(info, rows);
      const placeKey = (x) => [x.tema, x.grupp, x.undergrupp].join('|'); const placeText = (x) => (x.grupp ? [x.tema, x.grupp, x.undergrupp].filter(Boolean).join(' › ') : t('planword.place.none'));
      const all = annex.flatMap((a) => a.grupper.flatMap((/** @type {any} */ g) => [''].concat((g.undergrupper || []).map((/** @type {any} */ u) => u.namn)).map((u) => ({ tema: a.namn, grupp: g.namn, undergrupp: u }))));
      const places = [{ value: '||', label: t('planword.place.none') }].concat(all.map((x) => ({ value: placeKey(x), label: placeText(x) })));
      const left = h('div', { class: 'dm-stack-sm', role: 'status', 'data-planword-left': '' });
      const names = (l) => { const some = l.slice(0, 8).join('; '); return l.length > 8 ? t('planword.more', { names: some, n: l.length - 8 }) : some; };
      function tell() {
        const on = list.filter((x) => x.on); const without = word.without(list, rows); const has = new Set(on.map((x) => x.tema + '|' + x.grupp)); const empty = asked.filter((a) => !has.has(a.tema + '|' + a.grupp)); const unsure = on.filter((x) => !x.sure).length;
        replace(left, h('p', { class: 'dm-small', 'data-planword-count': '', text: t('planword.tags.count', { n: on.length, of: list.length }) + (unsure ? ' ' + t('planword.tags.unsure', { n: unsure }) : '') }),
          without.length ? h('p', { class: 'dm-warn dm-small', 'data-planword-without': String(without.length), text: t('planword.tags.without', { names: names(without.map((p) => p.label)) }) }) : null,
          empty.length ? h('p', { class: 'dm-small', 'data-planword-empty': String(empty.length), text: t('planword.tags.empty', { names: names(empty.map((a) => a.grupp)) }) }) : null);
      }
      function item(x) {
        const el = h('div', { class: 'dm-stack-xs', 'data-planword-part': x.key, 'data-planword-kind': x.kind });
        const drawn = (/** @type {boolean} */ open) => {
          // A piece without a place cannot be ticked: its place is asked for instead.
          const tick = tickOf(x, { 'data-planword-on': x.key }, x.title, () => { if (x.on && !x.grupp) x.on = false; drawn(!x.grupp); tell(); }); const of = provisions.find((p) => p.key === x.provision);
          const pick = (label, attr, options, value, change) => { const s = /** @type {any} */ (h('dm-select', { label, [attr]: '' })); s.options = options; s.value = value; s.addEventListener('change', () => { change(s.value); x.sure = true; drawn(true); tell(); }); return s; };
          const place = open ? pick(t('planword.place'), 'data-planword-place', places, placeKey(x), (v) => { [x.tema, x.grupp, x.undergrupp] = v.split('|'); x.on = !!x.grupp; if (x.grupp !== 'Motiv till reglering') x.provision = ''; }) : null;
          const about = open && x.grupp === 'Motiv till reglering' ? pick(t('planword.provision'), 'data-planword-provision', [{ value: '', label: t('planword.provision.none') }].concat(provisions.map((p) => ({ value: p.key, label: p.label }))), x.provision, (v) => { x.provision = v; }) : null;
          replace(el, h('div', { class: 'dm-row-wrap' }, tick, x.sure || !x.on ? null : h('dm-badge', { kind: 'warn', text: t('planword.unsure') })),
            open ? h('div', { class: 'dm-stack-sm' }, place, about)
              : h('button', { type: 'button', class: 'dm-list-item', 'data-planword-open': x.key, 'data-tip': t('planword.place.change'), onclick: () => drawn(true) }, h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-list-sub', text: placeText(x) }), of ? h('span', { class: 'dm-list-sub', text: t('planword.about', { name: of.label }) }) : null)));
        };
        drawn(false); return el;
      }
      tell();
      const ok = await ctx.ui.dialog.open({ title: t('planword.tags'), help: 'planer', size: 'lg', body: h('div', { class: 'dm-stack', 'data-planword-dialog': 'tags' }, h('p', { class: 'dm-help', text: t('planword.tags.note', { file: file.name }) }), ...notes(got), left, h('div', { class: 'dm-stack-sm' }, ...list.map(item))),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('planword.tags.make'), value: true, variant: 'primary', check: () => list.some((x) => x.on) }] });
      if (ok !== true) return null;
      const chosen = list.filter((x) => x.on && x.grupp); const customXml = description.toXml(info, word.extents(chosen, rows), { id: crypto.randomUUID(), now: new Date().toISOString().replace(/\.\d+Z$/, 'Z') });
      const made = await wordTags.tag(bytes, chosen.map((x) => ({ name: x.name, from: x.from, to: x.to })), { customXml });
      const blob = new Blob([/** @type {any} */ (made)], { type: TYPE }); const name = t('planword.tags.file', { name: stemOf(file.name) }) + '.docx';
      files.download(blob, name); const said = t('planword.tags.made', { n: i18n.formatNumber(chosen.length), file: name }); ctx.shell.log(said, 'ok'); ctx.ui.toast.show(said, { kind: 'ok', timeout: 9000 });
      return { blob, name, parts: chosen.length };
    }
    return { sections, tagDescription };
  });
})();
