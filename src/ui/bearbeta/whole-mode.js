// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Wholes in the model view (P-944 to P-947): going into a whole made of parts (an IfcElementAssembly, a roof, a stair …) and out of it
 * level by level, as Redigera form goes into one slab; and what is done with parts and wholes, the same in the inspector's Helhet, in
 * Struktur's row menu and in Sammansättning. Inside, the rest of the model is drawn faintly, the line at the view's foot says where one
 * is with every level as a link, and what the tools draw becomes parts of the whole (model-tools' `within`). It is no mode of the app:
 * every tool and view works inside as outside. The wholes are read from the model's structures (data/model-wholes).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/whole-mode', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-wholes', 'ai/write-tools'], (base, basic, overlays, wholes, writeTools) => {
    const { h, t, i18n, replace } = base;
    const ICONS = { enter: 'log-in', whole: 'box', parts: 'list-checks', here: 'folder-input', out: 'undo-2', above: 'arrow-up', move: 'arrow-right-left', group: 'grid-2x2', dissolve: 'x', alike: 'refresh-cw', release: 'link' };
    /** The actions that stand as buttons in the inspector; the others in the menu beside them. */
    /** What takes a part out of its whole. */ const LEAVES = ['here', 'out', 'above', 'move'];
    const FIRST = ['enter', 'whole', 'parts', 'here', 'alike'];

    /**
     * @param {{key: () => string|null, read: () => any, load: () => Promise<any>, may: () => boolean, chosen: () => number[], choose: (ids: number[]) => any,
     *   add: (tool: string, args: any) => Promise<any>, form: (choice: string, node: any) => void, refOf: (id: number) => number|string|null,
     *   busy: () => boolean, quiet?: () => boolean, focus?: () => void, alike?: () => {key: string, read: () => Promise<any>}|null, pane: () => HTMLElement|null, show: (ids: number[]|null, inside: number|null) => void, changed: () => void, words?: () => Promise<string>, log?: (err: any) => void}} host
     *   key: the dataset; read: its structures when they are read and of the file drawn, else null; load: reads them; may: whether the
     *   model can have wholes, so that they are read for what is chosen; refOf: how a step names an element, one that the change set makes by
     *   its ref (null when it has none); alike: what data/alike-parts compares the assemblies of a type by, of the file shown; quiet: Objekt (ui/bearbeta/object-view) is shown, which has the line at the foot and the keys; words: the change set's last step, in words with the elements' names; busy: a tool is at work; show: draws these in full and the rest faintly, null all
     */
    function create(host) {
      const s = { inside: /** @type {number|null} */ (null), of: /** @type {string|null} */ (null), ix: /** @type {any} */ (null), names: new Map() };
      const failed = (err) => { if (host.log) host.log(err); else D.log('whole-mode', err); };
      const quietly = (p) => { Promise.resolve(p).catch(failed); };

      /**
       * The wholes of the file drawn; while it is read anew, those of the file before, whose elements keep their ids. A whole that the
       * change set makes is stayed in also while its preview is away (a step came), as its ref still names it.
       */
      function index() {
        const key = host.key();
        if (s.of !== key) { s.of = key; s.ix = null; s.inside = null; s.names.clear(); }
        const read = host.read();
        if (read && (!s.ix || s.ix.read !== read)) { s.ix = wholes.indexOf(read); if (s.inside !== null && !s.ix.nodes[s.inside] && typeof host.refOf(s.inside) !== 'string') s.inside = null; }
        return s.ix;
      }
      /** The wholes, read first when they are not. */
      async function ready() { if (!host.read()) await host.load(); return index(); }
      const inside = () => { index(); return s.inside; };
      /** What is drawn in full while one is inside, else null. @returns {number[]|null} */
      const visible = () => { const ix = index(); return ix && s.inside !== null && ix.nodes[s.inside] ? wholes.within(ix, s.inside) : null; };
      const nameOf = (id) => { const n = s.ix && s.ix.nodes[id]; const name = (n && (n.n || n.c)) || s.names.get(id) || String(id); s.names.set(id, name); return name; };

      // ---- in and out ----------------------------------------------------------------------------------------
      function go(id) { s.inside = id; draw(); host.show(visible(), id); }
      /** Into a whole. @param {number} id @param {number|null} [from] the element it was entered through, whose part of it is chosen */
      function enter(id, from = null) {
        const ix = index();
        if (!ix || !ix.down.has(id)) return false;
        go(id);
        if (host.focus) host.focus();
        const part = from === null ? null : wholes.partTowards(ix, from, id);
        quietly(host.choose(part === null ? [] : [part]));
        return true;
      }
      /** Into the whole that an element leads to (data/model-wholes inward); false when there is none. @param {number} id */
      function enterFrom(id) {
        const ix = index();
        const to = ix ? wholes.inward(ix, Number(id), s.inside) : null;
        return to !== null && enter(to, to === Number(id) ? null : Number(id));
      }
      /** The same, with the structures read first when they are not. @param {number} id @returns {boolean|Promise<boolean>} */
      const enterSoon = (id) => (host.read() ? enterFrom(id) : ready().then(() => enterFrom(id)));
      /** One level up, or all the way out: the whole left stays chosen. @param {number|null} [to] the level to stop at, null out of all */
      function up(to) {
        const ix = index(); const was = s.inside;
        if (was === null || !ix) return false;
        const over = wholes.chain(ix, was);
        const next = to === undefined ? (over.length ? over[0] : null) : to;
        go(next);
        quietly(host.choose([next === null && to === null && over.length ? over[over.length - 1] : was]));
        return true;
      }
      const leave = () => up(null);
      /** Stands in a whole, or in none, without choosing or showing anything: Objekt shows what it opens itself. @param {number|null} id */
      function stand(id) { const ix = index(); s.inside = id !== null && ix && ix.down.has(id) ? id : null; draw(); }

      // ---- the line at the view's foot -----------------------------------------------------------------------
      const bar = h('nav', { class: 'dm-whole-bar', 'aria-label': t('model.whole.bar'), 'data-whole-bar': '', hidden: true });
      let kept = /** @type {HTMLElement|null} */ (null);
      function draw() {
        const ix = index(); const at = s.inside;
        const away = at === null || !ix || (!!host.quiet && host.quiet());
        bar.hidden = away;
        if (at === null || !ix || away) { replace(bar); return; }
        const over = wholes.chain(ix, at).reverse();
        const n = (ix.down.get(at) || []).length;
        replace(bar, h('span', { class: 'dm-muted', text: t('model.whole.inside') }),
          ...over.flatMap((id) => [basic.button({ label: nameOf(id), size: 'sm', variant: 'ghost', title: t('model.whole.level.tip', { name: nameOf(id) }), 'data-whole-level': String(id), onClick: () => { up(id); } }), h('span', { class: 'dm-muted', 'aria-hidden': 'true', text: '›' })]),
          h('strong', { 'aria-current': 'location', 'data-whole-inside': String(at), text: nameOf(at) }), n ? h('span', { class: 'dm-muted', 'data-whole-count': String(n), text: t('model.whole.count', { n: i18n.formatNumber(n) }) }) : null,
          basic.button({ label: t('model.whole.up'), icon: 'arrow-up', size: 'sm', variant: 'ghost', title: t('model.whole.up.tip'), 'data-whole-up': '', onClick: () => { up(); } }),
          over.length ? basic.button({ label: t('model.whole.done'), icon: 'check', size: 'sm', variant: 'ghost', title: t('model.whole.done.tip'), 'data-whole-done': '', onClick: () => { leave(); } }) : null);
      }
      /** Esc goes one level up while no tool works, and Enter in the 3D view goes in; the plan's own Enter comes by onEdit. @param {KeyboardEvent} ev */
      function onKey(ev) {
        if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.defaultPrevented || host.busy() || (host.quiet && host.quiet())) return;
        const at = /** @type {HTMLElement} */ (ev.target);
        if (!at || !at.closest || !at.closest('.dm-model-host, .dm-model-plan-map, .dm-whole-bar')) return;
        if (ev.key === 'Escape' && inside() !== null) { ev.preventDefault(); ev.stopImmediatePropagation(); up(); return; }
        const ids = host.chosen();
        if (ev.key !== 'Enter' || at.nodeName !== 'CANVAS' || ids.length !== 1 || !(host.read() || host.may())) return;
        const went = enterSoon(ids[0]);
        if (went === true) { ev.preventDefault(); ev.stopImmediatePropagation(); } else if (went) quietly(went);
      }
      /** What is stood in drawn in full again; while Objekt is open it alone says what is shown, so that a view made anew never puts back what the person has left (P-3327). */
      function again() { if (!(host.quiet && host.quiet())) host.show(visible(), s.inside); }
      /** The line and the keys put in the view's pane, which is made anew with the view, and what is drawn in full given to it. */
      function attach() {
        const pane = host.pane();
        if (pane && pane !== kept) { if (kept) kept.removeEventListener('keydown', onKey, true); kept = pane; pane.addEventListener('keydown', onKey, true); }
        if (pane && bar.parentElement !== pane) { pane.insertBefore(bar, pane.querySelector(':scope > [data-model-tools-prompt], :scope > dm-view-bar')); overlays.toast.above(bar); }
        if (inside() !== null && !host.read()) quietly(ready().then(() => { draw(); again(); }));
        draw();
        if (s.inside !== null) again();
      }

      // ---- what is done with parts and wholes ----------------------------------------------------------------
      const labelOf = (id, ids) => (id === 'alike' ? t('model.whole.alike', { n: i18n.formatNumber(wholes.alike(index(), ids[0]).length) }) : t('model.whole.' + id));
      /**
       * The actions for these elements, as a menu's items. @param {number[]} ids @param {{done?: () => void}} [o] done: after a step was laid
       * @returns {Array<{id: string, label: string, icon: string, tip: string, disabled: boolean, onSelect: () => void}>}
       */
      function items(ids, o = {}) {
        const ix = index(); const list = ids.map(Number);
        if (!ix) return [];
        return wholes.actionsFor(ix, list, s.inside).filter((id) => !wholes.TOOLS[id] || writeTools.has(wholes.TOOLS[id]))
          .map((id) => {
            // What would leave its whole without a part is refused by the core: the button says so before it is tried (G354).
            const empty = LEAVES.includes(id) ? wholes.emptied(ix, list) : null;
            return { id, label: labelOf(id, list), icon: ICONS[id], disabled: empty !== null, tip: empty === null ? t(`model.whole.${id}.tip`) : t('model.whole.last', { name: nameOf(empty) }), onSelect: () => quietly(run(id, list, o)) };
          });
      }
      /** The others of an assembly's type compared with it (data/alike-parts), once for each file shown. @type {{key: string, id: number, rows: any[]|null, got: Promise<any[]|null>}|null} */
      let compared = null;
      /** @param {number} id @returns {Promise<any[]|null>} null when the file cannot be read so */
      function compare(id) {
        const src = host.alike ? host.alike() : null; if (!src) return Promise.resolve(null);
        if (!compared || compared.key !== src.key || compared.id !== id) {
          const mine = compared = { key: src.key, id, rows: /** @type {any[]|null} */ (null), got: /** @type {Promise<any[]|null>} */ (Promise.resolve(null)) };
          mine.got = Promise.resolve(src.read()).then((facts) => { mine.rows = facts ? D.require('data/alike-parts').compare(facts, id) : null; return mine.rows; });
        }
        return compared.got;
      }
      /** What has come to differ among the alike, for the assembly chosen or the one a part of which is; null while it is not known or when none differs. @param {any} ix @param {number[]} ids */
      function unlike(ix, ids) {
        if (!host.alike || !writeTools.has('update_alike_assemblies')) return null; const id = [ids[0]].concat(wholes.chain(ix, ids[0])).find((x) => wholes.alike(ix, x).length); if (id === undefined) return null;
        const src = host.alike(); if (!src) return null;
        if (!compared || compared.key !== src.key || compared.id !== id) { compare(id).then((rows) => { if (rows && rows.some((r) => !r.alike) && host.chosen().length) host.changed(); }, failed); return null; }
        const rows = compared.rows; const n = rows ? rows.filter((r) => !r.alike).length : 0; if (!rows || !n) return null;
        return h('div', { class: 'dm-row-wrap', 'data-whole-unlike': String(n) }, h('p', { class: 'dm-small', text: t('model.whole.unlike', { n: i18n.formatNumber(n), all: i18n.formatNumber(rows.length), name: nameOf(id) }) }),
          basic.button({ label: t('model.whole.unlike.show'), icon: 'refresh-cw', size: 'sm', title: t('model.whole.unlike.tip'), 'data-whole-unlike-show': '', onClick: () => quietly(run('alike', [id])) }));
      }
      /** One action carried out. @param {string} id @param {number[]} ids @param {{done?: () => void}} [o] @returns {Promise<boolean>} */
      async function run(id, ids, o = {}) {
        const ix = await ready();
        if (!ix || !ids.length) return false;
        if (id === 'enter') return enterFrom(ids[0]);
        if (id === 'whole') { await host.choose([ix.up.get(ids[0])]); return true; }
        if (id === 'parts') { await host.choose((ix.down.get(ids[0]) || []).slice()); return true; }
        const named = ids.map((x) => host.refOf(x)); const here = s.inside === null ? null : host.refOf(s.inside);
        if (named.some((x) => x === null)) { overlays.toast.show(t('step.edit.new'), { kind: 'info' }); return false; }
        if (id === 'move') { host.form('change-into', Object.assign({}, ix.nodes[ids[0]], { id: ids[0] })); return true; }
        let step = wholes.stepOf(id, named, here);
        if (!step) return false;
        if (id === 'alike') {
          const others = wholes.alike(ix, ids[0]); const type = ix.nodes[/** @type {number} */ (ix.typeOf.get(ids[0]))];
          const rows = await compare(ids[0]).catch((err) => { failed(err); return null; });
          if (rows) {
            const got = /** @type {any} */ (await D.require('ui/bearbeta/alike-dialog').ask({ name: nameOf(ids[0]), type: (type && type.n) || '', rows })); if (!got) return false;
            const list = (got.update || [got.release]).map((/** @type {number} */ x) => host.refOf(x)); if (list.some((/** @type {any} */ x) => x === null)) { overlays.toast.show(t('step.edit.new'), { kind: 'info' }); return false; }
            step = got.update ? { tool: step.tool, args: Object.assign({}, step.args, { ids: list }) } : wholes.stepOf('release', list, null) || step;
          } else if (!(await overlays.dialog.confirm(t('model.whole.alike.confirm', { n: i18n.formatNumber(others.length), type: (type && type.n) || '', name: nameOf(ids[0]) }), { title: t('model.whole.alike', { n: i18n.formatNumber(others.length) }), okLabel: t('model.whole.alike.ok') }))) return false;
        }
        const out = (await host.add(step.tool, step.args)) || {};
        if (out.error) { overlays.toast.show(String(out.error), { kind: 'error' }); return false; }
        overlays.toast.show(t('model.whole.laid', { step: (host.words && (await host.words())) || String(out.description || '') }), { kind: 'ok' });
        if (o.done) o.done();
        host.changed();
        return true;
      }

      /** Helhet in the inspector: the levels over what is chosen as links, and the actions; null when it is neither a whole nor a part. */
      function section() {
        const ids = host.chosen().map(Number);
        if (!ids.length) return null;
        if (!host.read() && host.may()) { const had = s.ix; quietly(ready().then((ix) => { if (ix && ix !== had && host.chosen().length) host.changed(); })); }
        const ix = index();
        if (!ix) return null;
        const list = items(ids); const first = ids[0]; const same = ids.every((x) => ix.up.get(x) === ix.up.get(first));
        const over = same ? wholes.chain(ix, first).reverse() : [];
        const parts = ids.length === 1 ? (ix.down.get(first) || []).length : 0;
        if (!list.length && !over.length && !parts) return null;
        const button = (x) => basic.button({ label: x.label, icon: x.icon, size: 'sm', title: x.tip, disabled: x.disabled ? '' : null, 'data-whole-action': x.id, onClick: x.onSelect });
        const rest = list.filter((x) => !FIRST.includes(x.id));
        const more = rest.length && !(host.look && host.look()) ? /** @type {any} */ (h('dm-menu-button', { label: t('model.whole.more'), icon: 'pencil', size: 'sm', title: t('model.whole.more.tip'), 'data-whole-more': '' })) : null;
        if (more) more.items = () => items(ids).filter((x) => !FIRST.includes(x.id));
        return h('div', { class: 'dm-stack-sm', 'data-whole-section': String(first) },
          over.length ? h('nav', { class: 'dm-row-wrap', 'aria-label': t('model.whole.over') }, h('span', { class: 'dm-small dm-muted', text: t('model.whole.over') }),
            ...over.flatMap((id, i) => [i ? h('span', { class: 'dm-muted', 'aria-hidden': 'true', text: '›' }) : null, basic.button({ label: nameOf(id), size: 'sm', variant: 'ghost', title: t('model.whole.choose.tip', { name: nameOf(id), cls: (ix.nodes[id] && ix.nodes[id].c) || '' }), 'data-whole-link': String(id), onClick: () => quietly(host.choose([id])) })]).filter(Boolean)) : null,
          parts ? h('p', { class: 'dm-small', 'data-whole-parts': String(parts), text: t('model.whole.holds', { n: i18n.formatNumber(parts) }) }) : null,
          h('div', { class: 'dm-row-wrap' }, ...list.filter((x) => FIRST.includes(x.id)).map(button), more), host.look && host.look() ? null : unlike(ix, ids));
      }
      function destroy() { if (kept) kept.removeEventListener('keydown', onKey, true); kept = null; bar.remove(); s.inside = null; s.ix = null; }
      return { state: s, index, ready, inside, visible, enter, enterFrom, enterSoon, up, leave, stand, attach, items, run, section, bar, destroy,
        /** The ids with a whole's parts beside it, for the 3D view. @param {number[]} ids */ expand: (ids) => { const ix = index(); return ix ? wholes.expand(ix, ids.map(Number)) : ids; },
        /** @param {number} id */ wholeOf: (id) => { const ix = index(); const w = ix ? ix.up.get(Number(id)) : undefined; return w === undefined ? null : w; },
        /** The wholes over an element, the nearest first. @param {number} id */ over: (id) => (s.ix ? wholes.chain(s.ix, Number(id)) : []),
        /** @param {number} id */ isWhole: (id) => { const ix = index(); return !!ix && ix.down.has(Number(id)); } };
    }
    return { create, ICONS };
  });
})();
