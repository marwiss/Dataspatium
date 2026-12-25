// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Vad fattas, beside Används i while Objekt is shown (P-2663): what the workspace's requirement lists ask of the object, aspect by aspect, with
 * what the app reads of it under each (data/loin-review), and the person's own answer with day and reason. The app never says whether a form is
 * enough; that a property is not there is a fact, and is told. One answers for the object or for all of its type, and goes on to the next object left.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/object-needs', ['ui/base', 'ui/basic', 'ui/overlays', 'data/datasets', 'data/comments'], (base, basic, overlays, datasets, comments) => {
    const { h, t, i18n, replace } = base;
    const n = (/** @type {number} */ v) => i18n.formatNumber(v);
    const metres = (/** @type {number} */ v) => i18n.formatNumber(Math.round(v * 1000) / 1000) + ' m';
    const KIND = { yes: 'ok', no: 'warn', na: null };
    /** The lists chosen, by model. @type {Map<string, string>} */ const chosen = new Map();

    /** What the app reads for an aspect, in words. @param {string} aspect @param {any} f @param {any} row */
    function factLines(aspect, f, row) {
      const none = t('loin.fact.none');
      if (aspect === 'uppbyggnad') return [f.parts ? t('loin.fact.parts', { n: n(f.parts) }) + ': ' + f.kinds.map((/** @type {any} */ k) => `${n(k.n)} ${k.cls}`).join(', ') : t('loin.fact.noparts'),
        f.layers.length ? t('loin.fact.layers', { n: n(f.layers.length) }) + ': ' + f.layers.map((/** @type {any} */ l) => [l.name, l.thickness ? `${n(Math.round(l.thickness * 10000) / 10)} mm` : ''].filter(Boolean).join(' ')).join(', ') : ''].filter(Boolean);
      if (aspect === 'lage') return [f.storey ? t('loin.fact.storey', { name: f.storey }) : t('loin.fact.nostorey'), f.at ? t('loin.fact.at', { at: f.at.map(metres).join(', ') }) : ''].filter(Boolean);
      if (aspect === 'utseende') return [f.material ? t('loin.fact.material', { name: f.material }) : t('loin.fact.nomaterial'), t(f.styled ? 'loin.fact.styled' : 'loin.fact.unstyled')];
      if (aspect === 'egenskap') { const mine = String(row.egenskap).split(/[;\n]/).map((x) => x.trim()); return f.properties.filter((/** @type {any} */ p) => mine.includes(p.name)).map((/** @type {any} */ p) => (p.value ? `${p.name}: ${p.value}` : t('loin.fact.missing', { name: p.name }))); }
      if (aspect === 'dokument') return [f.documents ? t('loin.fact.documents', { n: n(f.documents) }) : t('loin.fact.nodocuments')];
      if (!f.body.length) return [f.parts ? t('loin.fact.bodyinparts') : t('loin.fact.nobody')];
      if (aspect === 'dimensionalitet') return [t(f.body.every((/** @type {any} */ b) => b.kind === 'curve') ? 'loin.fact.lines' : f.body.every((/** @type {any} */ b) => b.kind === 'surface' || b.kind === 'curve') ? 'loin.fact.surface' : 'loin.fact.solid')];
      const kinds = f.body.slice(0, 6).map((/** @type {any} */ b) => { const size = b.sizes.concat(b.depth ? [b.depth] : []).map(metres).join(' × '); return [i18n.has('loin.fact.kind.' + b.base) ? t('loin.fact.kind.' + b.base) : none, size, b.faces ? t('loin.fact.faces', { n: n(b.faces) }) : '', b.cuts ? t('loin.fact.cuts', { n: n(b.cuts) }) : ''].filter(Boolean).join(', '); });
      if (f.body.length > 6) kinds.push(t('loin.fact.more', { n: n(f.body.length - 6) }));
      return aspect === 'parametrik' ? kinds : kinds.concat(f.openings ? t('loin.fact.openings', { n: n(f.openings) }) : []);
    }

    /** The question: the answer, for what, why and by whom. @param {{what: string, facts: string[], type: string, ofType: number, byType: boolean, mayType: boolean, was: any}} o @returns {Promise<{answer: string, type: boolean, why: string, who: string}|null>} */
    async function ask(o) {
      const field = (/** @type {any} */ x) => /** @type {any} */ (h('dm-input', x)); const said = (/** @type {any} */ x) => String(x.value || '').trim();
      const answer = basic.select(t('loin.review.answer'), [{ value: '', label: '–' }, ...['yes', 'no', 'na'].map((a) => ({ value: a, label: t('loin.review.' + a) }))], o.was ? o.was.answer : '', () => {}, { required: '', title: t('loin.review.answer.tip'), 'data-loin-review-answer': '' });
      const scope = o.mayType ? basic.select(t('loin.review.scope'), [{ value: 'one', label: t('loin.review.scope.one') }, { value: 'type', label: t('loin.review.scope.type', { name: o.type, n: n(o.ofType) }) }], o.byType ? 'type' : 'one', () => {}, { title: t('loin.review.scope.tip'), 'data-loin-review-scope': '' }) : null;
      const why = field({ type: 'textarea', rows: '3', required: '', label: t('approve.why'), help: t('loin.review.why.help'), maxlength: '1000', value: o.was ? o.was.why : '', 'data-loin-review-why': '' });
      const who = field({ label: t('clash.approver'), help: t('loin.review.who.help'), maxlength: '80', value: await comments.approver().catch(() => ''), 'data-loin-review-who': '' });
      const check = () => { const empty = [/** @type {any} */ (answer), why].filter((x) => { x.error = said(x) ? '' : t('field.err.required'); return !said(x); }); if (empty.length) empty[0].focus(); return !empty.length; };
      const ok = await overlays.dialog.open({ title: t('loin.review.title'), body: h('div', { class: 'dm-stack-sm', 'data-loin-review-ask': '' }, h('p', { text: o.what }), h('div', { class: 'dm-help dm-small' }, h('span', { text: t('loin.review.reads') }), h('ul', null, o.facts.map((x) => h('li', { text: x })))), answer, scope, why, who),
        actions: [{ label: t('common.cancel'), value: null }, { label: t('loin.review.keep'), variant: 'primary', primary: true, value: 'ok', check }] });
      if (ok !== 'ok') return null;
      await comments.setApprover(said(who)).catch((err) => D.log('object-needs', err));
      return { answer: said(answer), type: !!scope && said(scope) === 'type', why: said(why), who: said(who) };
    }

    /**
     * @param {any} ctx shell context @param {{dataset: () => any, shape: (id: number) => Promise<any>, name: (id: number) => string, byType: () => boolean, open: (id: number) => void, log: (err: any) => void}} host
     *   shape: data/ifc-step shape's answer for an element of the file shown; byType: the object was opened as its type
     */
    function create(ctx, host) {
      const el = h('div', { class: 'dm-stack-sm', 'data-object-needs': '' });
      const s = { id: 0, lists: /** @type {any[]} */ ([]), list: '', rows: /** @type {any[]} */ ([]), facts: /** @type {any} */ (null), given: /** @type {Map<string, any>} */ (new Map()), guid: '', type: 0, typeGuid: '', ofType: 0, left: /** @type {number|null} */ (null), ready: false, busy: false }; let turn = 0;
      const need = () => D.require('data/loin-review');
      async function load() {
        const ds = host.dataset(); const id = s.id; const mine = ++turn; if (!ds || !id) return;
        await D.ensure(['issues']); const matrix = D.require('data/loin-matrix'); const review = need(); const lists = [];
        for (const d of await datasets.list()) if (!d.trashed && (!d.kind || d.kind === 'table')) { try { if (matrix.isMatrix((await datasets.columns(d.id)).map((/** @type {any} */ c) => c.name))) lists.push(d); } catch (err) { D.log('object-needs', d.id, err); } }
        const list = lists.some((d) => d.id === chosen.get(ds.id)) ? String(chosen.get(ds.id)) : lists.length ? lists[0].id : '';
        const all = list ? await matrix.rowsOf(list) : []; const rows = await review.forElement(ds.id, all, id); const links = await review.links(ds.id); const type = links.types.get(id) || 0;
        const shape = rows.length ? await host.shape(id).catch((err) => { D.log('object-needs', err); return null; }) : null; const facts = rows.length ? await review.factsOf(ds.id, id, shape, rows) : null;
        const given = await review.answers(ds.id); let ofType = 0; for (const x of links.types.values()) if (x === type) ofType++;
        const far = rows.length ? await review.progress(ds.id, rows, id) : [];
        if (mine !== turn) return;
        Object.assign(s, { lists, list, rows, facts, given, guid: links.guids.get(id) || '', type, typeGuid: links.guids.get(type) || '', ofType, left: (far.find((/** @type {any} */ x) => x.next !== null) || { next: null }).next, ready: true }); draw();
      }
      const read = () => load().catch((err) => { D.log('object-needs', err); replace(el, h('p', { class: 'dm-error dm-small', role: 'alert', text: String((err && err.message) || err) })); });
      const run = async (/** @type {() => Promise<any>} */ work) => { if (s.busy) return; s.busy = true; try { await work(); await load(); } catch (err) { host.log(err); } s.busy = false; };
      const judge = (/** @type {any} */ row, /** @type {string} */ aspect, /** @type {any} */ was) => run(async () => {
        const review = need(); const id = host.dataset().id; const { facts, guid, typeGuid } = s; const mayType = !!typeGuid && !review.OWN.has(aspect);
        const got = await ask({ what: `${t('loin.matrix.col.' + aspect)}: ${row[aspect]}`, facts: factLines(aspect, facts, row), type: s.type ? host.name(s.type) : '', ofType: s.ofType, byType: was ? was.type : host.byType(), mayType, was }); if (!got) return;
        await review.give(id, { row, aspect, guid: got.type ? typeGuid : guid, type: got.type, facts, answer: got.answer, why: got.why, who: got.who });
      });
      function aspectOf(/** @type {any} */ row, /** @type {string} */ aspect) {
        const x = need().answerOf(s.given, row, aspect, s.guid, s.typeGuid, s.facts);
        return h('li', { class: 'dm-stack-xs', 'data-object-need-aspect': aspect, 'data-answer': x ? x.answer : '' },
          h('div', { class: 'dm-row' }, h('span', { class: 'dm-grow dm-small', text: `${t('loin.matrix.col.' + aspect)}: ${row[aspect]}` }), h('dm-badge', { kind: x && !x.changed ? KIND[/** @type {'yes'|'no'|'na'} */ (x.answer)] : null, text: t(x ? 'loin.review.' + x.answer : 'loin.review.none') })),
          h('ul', { class: 'dm-help dm-xs', 'data-object-need-facts': '' }, factLines(aspect, s.facts, row).map((text) => h('li', { text }))),
          x ? h('p', { class: 'dm-xs', 'data-object-need-said': '', text: [i18n.formatDate(x.at), x.who || t('comments.anonymous'), x.type ? t('loin.review.bytype') : ''].filter(Boolean).join(' · ') + '. ' + x.why }) : null,
          x && x.changed ? h('p', { class: 'dm-warn dm-xs', 'data-object-need-changed': '', text: t(x.type ? 'loin.review.differs' : 'loin.review.changed') }) : null,
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t(x ? 'loin.review.again' : 'loin.review.do'), icon: 'square-check', size: 'sm', variant: 'ghost', title: t('loin.review.do.tip'), disabled: !s.guid, 'data-object-need-judge': '', onClick: () => judge(row, aspect, x) }),
            x ? basic.button({ label: t('loin.review.back'), icon: 'undo-2', size: 'sm', variant: 'ghost', title: t('loin.review.back.tip'), 'data-object-need-back': '', onClick: () => run(() => need().takeBack(host.dataset().id, x.key)) }) : null));
      }
      function draw() {
        const ds = host.dataset(); if (!s.ready || !ds) { replace(el, h('p', { class: 'dm-help dm-small', role: 'status', text: t('object.reading') })); return; }
        const review = need(); const all = s.rows.flatMap((row) => review.aspectsOf(row).map((/** @type {string} */ a) => review.answerOf(s.given, row, a, s.guid, s.typeGuid, s.facts))); const missing = s.facts ? s.facts.properties.filter((/** @type {any} */ p) => !p.value) : []; const answered = all.filter(Boolean).length; const old = all.filter((x) => x && x.changed).length;
        const toList = basic.button({ label: t('loin.review.lists'), icon: 'list-checks', size: 'sm', variant: 'ghost', title: t('loin.review.lists.tip'), 'data-object-needs-lists': '', onClick: () => { ctx.store.set({ selectedId: ds.id, openCheck: { datasetId: ds.id, check: 'loin-need' } }); ctx.shell.activate('kontrollera'); } });
        replace(el, s.lists.length > 1 ? basic.select(t('loin.need.list'), s.lists.map((d) => ({ value: d.id, label: d.name })), s.list, (/** @type {string} */ v) => { chosen.set(ds.id, v); void read(); }, { title: t('loin.need.list.tip'), 'data-object-needs-list': '' }) : null,
          s.rows.length ? h('p', { class: 'dm-small', role: 'status', 'data-object-needs-sum': `${answered}/${all.length}`, 'data-object-needs-stale': String(old), text: [t('loin.review.sum', { done: n(answered), of: n(all.length) }), old ? t('loin.review.stale', { n: old, of: n(answered) }) : '', missing.length ? t('loin.review.sum.missing', { n: n(missing.length), names: missing.map((/** @type {any} */ p) => p.name).join(', ') }) : ''].filter(Boolean).join(' ') }) : h('p', { class: 'dm-help dm-small', 'data-object-needs-none': '', text: t(s.lists.length ? 'loin.review.norows' : 'loin.review.nolists') }),
          s.rows.map((row) => h('div', { class: 'dm-stack-xs', 'data-object-need': row.element }, h('strong', { class: 'dm-small', text: [row.element + (row.predefinedtype ? '.' + row.predefinedtype : ''), [row.standard, row.beteckning || row.lod].filter(Boolean).join(', ')].filter(Boolean).join(' · ') }),
            h('p', { class: 'dm-help dm-xs', text: [row.syfte, row.skede].filter(Boolean).join(' · ') }), h('ul', { class: 'dm-stack-sm' }, review.aspectsOf(row).map((/** @type {string} */ a) => aspectOf(row, a))))),
          h('div', { class: 'dm-row-wrap' }, s.left !== null ? basic.button({ label: t('loin.review.next'), icon: 'chevron-right', size: 'sm', title: t('loin.review.next.tip'), 'data-object-needs-next': '', onClick: () => host.open(/** @type {number} */ (s.left)) }) : null, toList));
      }
      /** The object to show; read anew when it is another, or when asked. @param {number} id @param {boolean} [anew] */
      function sync(id, anew = false) { if (id === s.id && s.ready && !anew) return; if (id !== s.id) s.ready = false; s.id = id; if (!s.ready) draw(); void read(); }
      return { el, sync };
    }
    return { create, factLines };
  });
})();
