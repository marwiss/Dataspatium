// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Objekt, a tab of Rita beside 3D and 2D (P-2638): one object, or a type through its first occurrence, by itself in 3D or in plan, with
 * the rest of the model away or drawn faintly. Delar in the object panel is its tree: the parts right under it, those alike as one row
 * with their number, and the material layers of a wall, a slab or a roof that has no parts; Typer lists the types there are to open. A
 * part is gone into and out of again, the object's other parts drawn faintly meanwhile; the line over the view tells the way there, and Används i in the inspector tells which wholes it is a part of and how often its type occurs.
 *
 * The view draws nothing itself: model-view shows what `visible` says in the 3D view and the plan it has, and the tools work as
 * elsewhere, inside the whole that ui/bearbeta/whole-mode then stands in, so that what is drawn becomes parts of it. One view for the form
 * and for how the parts are put together, since each part is an object in its turn (F803 a, B-380).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/object-view', ['ui/base', 'ui/basic', 'ui/tree', 'data/object-parts'], (base, basic, trees, parts) => {
    const { h, t, i18n, replace } = base;
    /** Elements whose layers are read for the tree at most. */ const MOST_LAYERS = 12;
    /** The state of a view that has opened nothing. open: Objekt is shown; id: the object; top: the one opened, null when its wholes are levels above it; type: the type it was opened as; faint: the rest is drawn faintly */
    const fresh = () => ({ open: false, id: /** @type {number|null} */ (null), top: /** @type {number|null} */ (null), type: /** @type {number|null} */ (null), faint: false, /** The type shown as it was read, to know it again when the ids are others. */ as: /** @type {any} */ (null), /** The ref of a type that waits, shown when it is drawn. */ await: /** @type {string|null} */ (null) });

    /**
     * @param {{state: () => ReturnType<typeof fresh>, read: () => any, load: () => Promise<any>, whole: () => any, chosen: () => number[], choose: (ids: number[]) => any,
     *   layers: (id: number) => Promise<Array<{name: string, thickness: number}>>, typeShape: (type: number|null) => Promise<Array<{name: string, thickness: number}>>, clear: () => void, drawn: (id: number) => boolean, show: () => void, fit: () => void, flat: () => boolean, setFlat: (on: boolean) => void,
     *   back: () => void, changed: () => void, left: () => void, busy: () => boolean, pane: () => HTMLElement|null, focus: () => void, tools: () => any[], editType: (id: number) => (() => void)|null, followType: (id: number, name: string) => (() => void)|null, splitType: (id: number, name: string, back: boolean) => (() => void)|null, newType: () => (() => void)|null, waiting: () => Array<{ref: string, name: string, cls: string, formed: boolean}>, bare: (id: number) => boolean, giveForm: (id: number, name: string) => (() => void)|null, drawForm: (id: number|string, name: string) => (() => void)|null, changeClass: (id: number|string, name: string) => (() => void)|null, madeOf: (ref: string) => number|null, showTypes?: () => void, makeType: (id: number) => {run: () => void, off: string}|null, placeType: (id: number) => (() => void)|null, log: (err: any) => void}} host
     *   read, load: the file's structures, as ui/bearbeta/whole-mode takes them; whole: that mode; layers: an element's material layers, from the file; drawn: whether the 3D view has an element's shape; show: draws what `visible` says; fit: shows all of it;
     *   typeShape: draws a type that has no occurrences by itself and gives its layers, null: draws none; clear: the panels that lie over the view on a narrow screen go;
     *   back: leaves Objekt; changed: the tabs and the inspector follow; left: the object panel does; tools: a menu's items; editType: opens Redigera typ on a type, null when it takes none of its kind; splitType: Dela upp i delar on a door or window type, or Rita som en form on one made of parts (`back`; P-2641), null for other types; newType: Ny typ without a form, waiting: those begun that nothing draws yet, bare: whether a type lacks a form, giveForm: an object's form to such a type, drawForm: Rita form on a type without parts (P-2639), changeClass: Ändra klass on a type (P-2706); madeOf: the id a preview gave what the step with a ref makes, null when it is not drawn; makeType: Gör till typ on an object without a type (P-2635), `off` why it cannot be, null when the object takes none; placeType: Placera on a type, null when no tool sets it out; showTypes: the object panel comes forward
     */
    function create(host) {
      const quietly = (p) => { Promise.resolve(p).catch(host.log); };
      const st = () => host.state();
      const tell = (/** @type {string} */ what) => { const g = /** @type {any} */ (globalThis); const s = st(); (g.P3327 = g.P3327 || []).push(`${Math.round(performance.now())} ${what} [id ${s.id} type ${s.type} open ${s.open} chosen ${host.chosen()} read ${!!host.read()}]`); };
      let ix = /** @type {any} */ (null);
      /** The structures' index, made anew when they are read anew; an object that has gone from the file is let go. */
      function index() {
        const read = host.read();
        if (read && (!ix || ix.read !== read)) { ix = parts.indexOf(read); const s = st(); if (s.id !== null && !ix.nodes[s.id]) Object.assign(s, { id: null, top: null }); if (s.type !== null) s.type = sameType(s.type, s.as); if (s.type !== null) s.as = asRead(s.type); }
        return ix;
      }
      const asRead = (/** @type {number} */ ty) => { const n = ix.nodes[ty] || {}; return { g: n.g, c: n.c, n: n.n }; };
      /** A type after the file was read anew: the same id, else the one with its GlobalId, else the only one of its class and name (a type begun has its GlobalId first when it is approved). @param {number} ty @param {any} was @returns {number|null} */
      function sameType(ty, was) {
        const n = ix.nodes[ty]; if (ix.usedBy.has(ty) && (!was || (n && (n.g === was.g || n.c === was.c)))) return ty; if (!was) return null;
        const all = /** @type {number[]} */ (Array.from(ix.usedBy.keys())); const by = all.find((id) => was.g && ix.nodes[id].g === was.g); if (by !== undefined) return by;
        const named = all.filter((id) => ix.nodes[id].c === was.c && ix.nodes[id].n === was.n); return named.length === 1 ? named[0] : null;
      }
      async function ready() { if (!host.read()) await host.load(); return index(); }
      const name = (id) => parts.nameOf(ix, id);
      /** What is shown by itself, or null: everything. @returns {number[]|null} */
      const visible = () => { const s = st(); const x = s.open ? index() : null; return x && s.id !== null && x.nodes[s.id] ? parts.within(x, s.id) : lone() !== null ? [] : null; };
      /** The type shown that nothing is of, or null. @returns {number|null} */
      const lone = () => { const s = st(); return s.open && s.id === null && s.type !== null && index() ? s.type : null; };
      let loneLayers = /** @type {any[]} */ ([]);
      /** The type without occurrences drawn over the model, or taken away again. */
      function drawLone() {
        const ty = lone(); if (ty === null) loneLayers = [];
        quietly(host.typeShape(ty).then((rows) => { if (ty === null || lone() !== ty) return; loneLayers = rows || []; drawParts(); }));
      }

      /** What besides it is drawn faintly: true for all the rest, else the other parts of the object opened, none at its top. @returns {true|number[]} */
      const faint = () => { const s = st(); if (s.faint) return true; const x = index(); return x && s.id !== null && x.nodes[s.id] ? parts.within(x, parts.levels(x, s.id, s.top)[0]) : []; };

      // ---- opening, in and out -------------------------------------------------------------------------------
      /** Shows an object, with what of it is chosen: itself, or the part one comes from. @param {number} id @param {number} [chosen] */
      function go(id, chosen) {
        tell('go ' + id + ' ' + String(new Error().stack).split('\n').slice(1, 5).map((x) => x.trim().replace(/file:.*\//, '')).join(' < '));
        st().id = id; drawLone(); host.clear();
        // The tools draw into the whole one stands in; a part without parts leaves them in the whole that has it.
        host.whole().stand(ix.down.has(id) ? id : ix.up.has(id) ? ix.up.get(id) : null);
        host.show(); host.fit(); draw(); host.left(); host.changed();
        quietly(host.choose([chosen === undefined ? id : chosen]));
      }
      /**
       * Öppna för sig: an element of the model, or with `type` a type through an occurrence. @param {number} id @returns {Promise<boolean>}
       */
      async function open(id, type = /** @type {number|null} */ (null)) {
        const x = await ready(); if (!x || !x.nodes[id]) return false;
        Object.assign(st(), { open: true, type, top: type === null ? null : id, as: type === null ? null : asRead(type), await: null });
        go(id); host.focus();
        return true;
      }
      /** A type opened through its first occurrence that has a shape, or by itself when it has none. @param {number} type */
      async function openType(type) {
        tell('openType asked ' + type); const x = await ready(); tell('openType ready ' + type + ' ' + !!(x && x.usedBy.has(type))); if (!x || !x.usedBy.has(type)) return false;
        const id = parts.occurrenceOf(x, type, host.drawn); if (id !== null) return open(id, type);
        Object.assign(st(), { open: true, id: null, top: null, type, as: asRead(type), await: null }); if (host.flat()) host.setFlat(false);
        host.whole().stand(null); quietly(host.choose([])); host.clear(); host.show(); drawLone(); draw(); host.left(); host.changed(); host.focus();
        return true;
      }
      /** What an id of Struktur opens: an element, or a type with occurrences; null when it is neither. @param {number} id @returns {(() => void)|null} */
      function opener(id) {
        const x = index(); if (!x || !x.nodes[id]) return null;
        if (x.usedBy.has(id)) return () => quietly(openType(id));
        return x.nodes[id].x ? () => quietly(open(id)) : null;
      }
      /** The tab pressed: the element chosen alone, unless it is one of the object last shown; else that object; else what there is to choose. */
      async function enter() {
        tell('enter'); const s = st(); s.open = true; draw(); host.left(); host.changed();
        const x = await ready(); if (!s.open || st() !== s) return;
        const chosen = host.chosen(); const last = s.id; const one = chosen.length === 1 && x && x.nodes[chosen[0]] && x.nodes[chosen[0]].x ? chosen[0] : null;
        if (one !== null && !(last !== null && parts.within(x, last).includes(one))) { await open(one); return; }
        if (last !== null) { go(last, one === null ? undefined : one); return; }
        if (s.type !== null) { await openType(s.type); return; }
        draw(); host.left(); host.changed();
      }
      /** Out of Objekt, the object kept for the next time. */
      function leave() {
        const s = st(); if (!s.open) return;
        s.open = false; drawLone(); host.whole().stand(null); host.show(); draw(); host.left(); host.changed();
      }
      /** Into the part that an element met in the view lies in or is; with no object open, or outside it, the whole that it leads to. @param {number} id @returns {boolean} */
      function enterFrom(id) {
        const s = st(); const x = index(); if (!x || !x.nodes[id] || !x.nodes[id].x) return false;
        if (s.id !== null) { const path = parts.levels(x, id); const at = path.indexOf(s.id); if (at === path.length - 1) return false; if (at >= 0) { go(path[at + 1]); return true; } }
        quietly(open(parts.levels(x, id)[0]));
        return true;
      }
      /** One level up, what was left chosen; from the one opened, back to the model. */
      function up() {
        const s = st(); const x = index(); const was = s.id;
        const path = x && was !== null ? parts.levels(x, was, s.top) : [];
        if (path.length > 1 && was !== null) go(path[path.length - 2], was); else host.back();
      }

      // ---- the line over the view -----------------------------------------------------------------------
      const bar = h('nav', { class: 'dm-whole-bar dm-object-bar', 'aria-label': t('object.bar'), 'data-object-bar': '', hidden: true });
      let kept = /** @type {HTMLElement|null} */ (null);
      /** What lies over the view's corner (the measures) keeps clear of the line, whose height follows the room it has. */
      const sized = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (kept) kept.style.setProperty('--dm-object-bar-h', bar.offsetHeight + 'px'); }) : null; if (sized) sized.observe(bar);
      function draw() {
        const s = st(); const x = index(); bar.hidden = !s.open;
        if (kept) kept.toggleAttribute('data-object-open', s.open);
        if (!s.open) { replace(bar); return; }
        if (host.waiting().map((w) => w.ref + w.name + w.cls + w.formed).join('|') !== waited && typesEl.firstChild) drawTypes();
        const tools = host.tools(); const menu = tools.length ? /** @type {any} */ (h('dm-menu-button', { label: t('object.tools'), icon: 'pencil', size: 'sm', variant: 'ghost', title: t('object.tools.tip'), 'data-object-tools': '' })) : null;
        if (menu) menu.items = () => typeItems().concat(host.tools()).filter(Boolean);
        const alone = lone();
        if (alone !== null) {
          replace(bar, h('strong', { 'aria-current': 'location', 'data-object-shown-type': String(alone), text: name(alone) }), h('span', { class: 'dm-muted', 'data-object-unused': '', text: '· ' + unused(alone) }), host.bare(alone) ? asButton(drawItem(alone), 'data-object-draw') : null, placeButton(alone, 'data-object-place'),
            basic.button({ label: t('object.back'), icon: 'arrow-up', size: 'sm', variant: 'ghost', title: t('object.back.tip'), 'data-object-up': '', onClick: up }), menu);
          return;
        }
        if (!x || s.id === null) {
          const one = host.chosen().length === 1;
          replace(bar, h('span', { role: 'status', 'data-object-none': '', text: t(x ? 'object.none' : 'object.reading') }),
            x && host.showTypes ? basic.button({ label: t('object.types'), icon: 'shapes', size: 'sm', variant: 'ghost', title: t('object.types.go.tip'), 'data-object-types-go': '', onClick: typesInSight }) : null,
            x && one ? basic.button({ label: t('object.open'), icon: 'shapes', size: 'sm', title: t('object.open.tip'), 'data-object-open-chosen': '', onClick: () => quietly(open(host.chosen()[0])) }) : null, menu);
          return;
        }
        const path = parts.levels(x, s.id, s.top); const flat = host.flat(); const n = (x.down.get(s.id) || []).length;
        const side = (on, key) => basic.button({ label: t(key), size: 'sm', variant: 'ghost', pressed: String(flat === on), title: t(on ? 'object.2d.tip' : 'object.3d.tip'), 'data-object-flat': String(on), onClick: () => { if (host.flat() !== on) host.setFlat(on); } });
        replace(bar, s.type !== null && x.nodes[s.type] ? h('span', { class: 'dm-muted', 'data-object-type': String(s.type), title: t('object.type.tip'), text: t('object.type', { name: name(s.type) }) }) : null,
          ...path.slice(0, -1).flatMap((id, i) => [basic.button({ label: name(id), size: 'sm', variant: 'ghost', title: t('model.whole.level.tip', { name: name(id) }), 'data-object-level': String(id), onClick: () => go(id, path[i + 1]) }), h('span', { class: 'dm-muted', 'aria-hidden': 'true', text: '›' })]),
          h('strong', { 'aria-current': 'location', 'data-object-shown': String(s.id), text: name(s.id) }), n ? h('span', { class: 'dm-muted', text: '· ' + t('model.whole.count', { n: i18n.formatNumber(n) }) }) : null,
          hits(parts.usedIn(x, s.id)),
          basic.button({ label: t(path.length > 1 ? 'model.whole.up' : 'object.back'), icon: 'arrow-up', size: 'sm', variant: 'ghost', title: t(path.length > 1 ? 'model.whole.up.tip' : 'object.back.tip'), 'data-object-up': '', onClick: up }),
          h('span', { class: 'dm-row-wrap', role: 'group', 'aria-label': t('object.side') }, side(false, 'bearbeta.tab.model'), side(true, 'model.tab.2d')),
          basic.button({ label: t('object.faint'), icon: 'square-dashed', size: 'sm', variant: 'ghost', pressed: String(s.faint), title: t('object.faint.tip'), 'data-object-faint': '', onClick: () => { s.faint = !s.faint; draw(); host.show(); } }), menu);
      }
      /** A type that waits, shown by itself as soon as a preview has drawn it. @param {string} ref */
      function awaitType(ref) { st().await = ref; refresh(); if (st().await !== null) typesInSight(ref); }
      /** The object panel's Objekttyper, which may lie far below the datasets: opened and in sight, with the focus in its search, or the row of a type that waits. @param {string} [ref] */
      function typesInSight(ref) {
        host.showTypes(); const fold = /** @type {any} */ (typesEl.closest('dm-collapsible')); if (fold && fold.reveal) fold.reveal();
        requestAnimationFrame(() => { const row = ref ? Array.from(typesEl.querySelectorAll('[data-object-waiting]')).find((x) => x.getAttribute('data-object-waiting') === ref) : null; if (row) { row.scrollIntoView({ block: 'center' }); return; }
          (fold || typesEl).scrollIntoView({ block: 'start' }); const find = /** @type {any} */ (typesEl.querySelector('[data-object-types-search] input, [data-object-new-type] button')); if (find) find.focus({ preventScroll: true }); });
      }
      /** What a type without occurrences is said to be: a part of other types, or not used. @param {number} ty */
      const unused = (ty) => { const over = parts.typesOver(index(), ty); return over.length ? t('object.type.part', { name: over.map(name).join(', ') }) : t('object.type.unused'); };
      /** What a change of it meets, in the line: the types and objects it is a part of, else how often its type occurs. @param {any} u */
      function hits(u) {
        const n = (v) => i18n.formatNumber(v);
        const text = u.count ? (u.types ? t('object.hits.types', { types: t('object.hits.ntypes', { n: n(u.types) }), objects: t('object.hits.nobjects', { n: n(u.count) }) }) : t('object.hits.objects', { objects: t('object.hits.nobjects', { n: n(u.count) }) })) : u.type && u.type.count > 1 ? t('object.occurrences', { n: n(u.type.count) }) : '';
        return text ? h('span', { class: 'dm-muted', 'data-object-hits': String(u.count), title: t('object.hits.tip'), text: '· ' + text }) : null;
      }
      /** The type that the line's and the inspector's buttons are about: that shown, else the one of the object. @returns {number|null} */
      const typeHere = () => { const s = st(); const x = index(); if (!x) return null; if (lone() !== null) return lone(); const ty = s.id === null ? undefined : x.typeBy.get(s.id); return ty === undefined ? null : ty; };
      const placeButton = (/** @type {number|null} */ ty, /** @type {string} */ attr) => { const run = ty === null ? null : host.placeType(ty); if (!run && ty !== null && host.newType() && host.bare(ty)) return basic.button({ label: t('object.place'), icon: 'type-place', size: 'sm', disabled: '', title: t('object.formless.place'), [attr]: String(ty) }); return run ? basic.button({ label: t('object.place'), icon: 'type-place', size: 'sm', title: t('object.place.tip', { name: name(ty) }), [attr]: String(ty), onClick: run }) : null; };
      const makeButton = (/** @type {number|null} */ id, /** @type {string} */ attr) => {
        const got = id === null || index().typeBy.has(id) ? null : host.makeType(id); if (!got) return null;
        return basic.button({ label: t('object.totype'), icon: 'package', size: 'sm', disabled: got.off ? '' : null, title: got.off || t('object.totype.tip', { name: name(id) }), [attr]: String(id), onClick: got.run });
      };
      /** Ge en typ formen from an object without a type, and Ändra klass on a type (P-2706), for the menu and the inspector. */
      const formItem = (/** @type {number|null} */ id) => { const run = id === null || index().typeBy.has(id) ? null : host.giveForm(id, name(id)); return run ? { id: 'give-form', label: t('object.form'), icon: 'shapes', tip: t('object.form.tip', { name: name(/** @type {number} */ (id)) }), onSelect: run } : null; };
      const classItem = (/** @type {number|null} */ ty) => { const run = ty === null ? null : host.changeClass(ty, name(ty)); return run ? { id: 'type-class', label: t('object.class'), icon: 'tag', tip: t('object.class.tip', { name: name(/** @type {number} */ (ty)) }), onSelect: run } : null; };
      /** Rita form on a type that is not made of parts (P-2639). */
      const drawItem = (/** @type {number|null} */ ty) => { const run = ty === null || parts.madeOf(index(), ty).length ? null : host.drawForm(ty, name(ty)); return run ? { id: 'draw-type', label: t('solids.open'), icon: 'square-pen', tip: t('solids.open.tip', { name: name(/** @type {number} */ (ty)) }), onSelect: run } : null; };
      const asButton = (/** @type {any} */ x, /** @type {string} */ attr) => (x ? basic.button({ label: x.label, icon: x.icon, size: 'sm', title: x.tip, [attr]: '', onClick: x.onSelect }) : null);
      /** Uppdatera typen for an occurrence of a type made of parts (P-2636). @param {number} id @param {{id: number, name: string}} ty */
      const followOf = (id, ty) => (parts.madeOf(index(), ty.id).length ? host.followType(id, ty.name) : null);
      const followButton = (/** @type {number} */ id, /** @type {any} */ ty) => { const run = followOf(id, ty); return run ? basic.button({ label: t('object.follow'), icon: 'refresh-cw', size: 'sm', title: t('object.follow.tip', { name: ty.name }), 'data-object-used-follow': String(id), onClick: run }) : null; };
      /** Dela upp i delar for a door or window type, or Rita som en form for one that is (ui/bearbeta/fill-parts). @param {number} ty */
      const splitOf = (ty) => { const back = parts.madeOf(index(), ty).length > 0; const run = host.splitType(ty, name(ty), back); const key = back ? 'object.unsplit' : 'object.split'; return run ? { id: 'split-type', label: t(key), icon: back ? 'undo-2' : 'door-open', tip: t(key + '.tip', { name: name(ty) }), onSelect: run } : null; };
      const splitButton = (/** @type {number} */ ty) => { const x = splitOf(ty); return x ? basic.button({ label: x.label, icon: x.icon, size: 'sm', title: x.tip, 'data-object-used-split': String(ty), onClick: x.onSelect }) : null; };
      /** Gör till typ for an object without a type, else Placera and Redigera typ for its type. */
      function typeItems() {
        const s = st(); const x = index(); if (!x) return []; const ty = typeHere(); const run = ty === null ? null : host.placeType(ty); const got = s.id !== null && ty === null ? host.makeType(s.id) : null;
        const follow = s.id !== null && ty !== null && x.typeBy.get(s.id) === ty ? followOf(s.id, { id: ty, name: name(ty) }) : null;
        return [got ? { id: 'to-type', label: t('object.totype'), icon: 'package', tip: got.off || t('object.totype.tip', { name: name(s.id) }), disabled: !!got.off, onSelect: got.off ? undefined : got.run } : null, ty === null ? formItem(s.id) : null,
          run ? { id: 'place-type', label: t('object.place.named', { name: name(ty) }), icon: 'type-place', tip: t('object.place.tip', { name: name(ty) }), onSelect: run } : null,
          follow ? { id: 'follow-type', label: t('object.follow'), icon: 'refresh-cw', tip: t('object.follow.tip', { name: name(ty) }), onSelect: follow } : null, ty === null ? null : splitOf(ty), typeItem(), drawItem(ty), classItem(ty)].filter(Boolean);
      }
      /** Redigera typ for the type of what is chosen, else of the object shown. */
      function typeItem() {
        const s = st(); const x = index(); const one = host.chosen().length === 1 ? host.chosen()[0] : s.id; const ty = x && one !== null ? x.typeBy.get(one) : lone() !== null ? lone() : undefined;
        const run = ty === undefined || ty === null ? null : host.editType(ty);
        return run ? { id: 'edit-type', label: t('object.type.edit', { name: name(ty) }), icon: 'layers', tip: t('model.typemaker.edit.tip'), onSelect: run } : null;
      }
      /** Esc goes a level up while no tool works; Enter in the 3D view goes into what is chosen. Before whole-mode's own keys, which rest meanwhile. @param {KeyboardEvent} ev */
      function onKey(ev) {
        if (!st().open || ev.ctrlKey || ev.metaKey || ev.altKey || ev.defaultPrevented || host.busy()) return;
        const at = /** @type {HTMLElement} */ (ev.target);
        if (!at || !at.closest || !at.closest('.dm-model-host, .dm-model-plan-map, .dm-whole-bar, .dm-object-type-view')) return;
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); up(); return; }
        if (ev.key !== 'Enter' || at.nodeName !== 'CANVAS') return;
        const ids = host.chosen(); if (ids.length === 1 && enterFrom(ids[0])) { ev.preventDefault(); ev.stopImmediatePropagation(); }
      }
      /** The line and the keys put in the view's pane, made anew with the view. Called before whole-mode's own. */
      function attach() {
        const pane = host.pane();
        if (pane && pane !== kept) { if (kept) kept.removeEventListener('keydown', onKey, true); kept = pane; pane.addEventListener('keydown', onKey, true); }
        if (pane && bar.parentElement !== pane) pane.prepend(bar);
        draw();
      }
      /** The structures were read anew, or the view was drawn anew: what is shown follows. */
      function refresh() {
        const s = st(); if (!s.open) return; tell('refresh');
        const had = ix; const x = index();
        if (!x) { quietly(ready().then((got) => { if (got && st().open) refresh(); })); return; }
        if (s.await !== null) { const made = host.madeOf(s.await); if (made !== null && x.usedBy.has(made)) { quietly(openType(made)); return; } }
        if (s.id !== null) host.whole().stand(x.down.has(s.id) ? s.id : x.up.has(s.id) ? x.up.get(s.id) : null);
        // The type shown by itself has got an occurrence, which then is what shows it.
        if (lone() !== null && x.usedBy.get(s.type).length) { quietly(openType(/** @type {number} */ (s.type))); return; }
        host.show(); drawLone(); draw(); if (had !== x || !partsEl.firstChild) { drawParts(); drawTypes(); }
      }

      // ---- Delar and Typer in the object panel ---------------------------------------------------------------
      const partsEl = h('div', { 'data-object-parts': '' }); const typesEl = h('div', { 'data-object-types': '' });
      /** The rows folded out by the person. */ const folds = new Map();
      const layersRead = /** @type {Map<string, any[]>} */ (new Map()); let layersOf = /** @type {any} */ (null); let turn = 0;
      const open1 = (node) => { const go1 = /** @type {any} */ (basic.button({ label: t('object.into'), icon: 'log-in', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('object.into.tip'), 'data-object-into': String(node.id), onClick: () => { const p = parts.levels(ix, node.id); const at = p.indexOf(/** @type {number} */ (st().id)); if (at >= 0) go(node.id); } })); return go1; };
      function drawParts() {
        const s = st(); const x = index(); const mine = ++turn;
        if (!s.open) { replace(partsEl); return; }
        const alone = lone();
        if (!x || (s.id === null && alone === null)) { replace(partsEl, h('p', { class: 'dm-help dm-small', text: t(x ? 'object.parts.none' : 'object.reading') })); return; }
        if (layersOf !== x.read) { layersRead.clear(); layersOf = x.read; }
        const wanted = /** @type {number[]} */ ([]);
        const layers = (id) => {
          if (id !== alone && !parts.mayHaveLayers(x, id)) return [];
          const got = id === alone ? loneLayers : layersRead.get(String(id)); if (!got) { if (wanted.length < MOST_LAYERS) wanted.push(id); return []; }
          return got.map((l, i) => ({ id: `layer:${id}:${i}`, label: l.name || t('object.layer', { n: i + 1 }), icon: 'layers', sub: [t('object.layer.kind'), l.thickness ? t('object.layer.thickness', { mm: i18n.formatNumber(Math.round(l.thickness * 10000) / 10) }) : ''].filter(Boolean).join(' · '), rowAttrs: { 'data-object-layer': String(i) }, mainClass: 'dm-muted', data: { of: id } }));
        };
        const rowOf = (g, over, first = false) => {
          const under = over.includes(g.id) ? [] : parts.partsOf(x, g.id).map((c) => rowOf(c, over.concat(g.id)));
          const all = under.length ? under : layers(g.id);
          return { id: over.concat(g.id).join('/'), label: g.ids.length > 1 ? t('object.times', { name: g.name, n: i18n.formatNumber(g.ids.length) }) : g.name, sub: g.name === g.cls ? '' : g.cls, icon: 'box', current: first,
            rowAttrs: { 'data-object-part': String(g.id), 'data-object-n': String(g.ids.length) }, trailing: first ? undefined : open1(g), children: all.length ? all : undefined, data: { ids: g.ids, id: g.id, first } };
        };
        const top = /** @type {number} */ (s.id === null ? alone : s.id); const root = rowOf({ ids: [top], id: top, name: name(top), cls: String((x.nodes[top] || {}).c || '') }, [], true);
        // A type made of parts shows what each occurrence gets, down through the types of the parts (P-2635).
        const typeRows = (/** @type {number} */ ty, /** @type {number[]} */ over) => (over.includes(ty) ? [] : parts.madeOf(x, ty)).map((g, i) => { const under = g.type === null ? [] : typeRows(g.type, over.concat(ty));
          return { id: over.concat(ty, i).join('/') + ':t', label: g.n > 1 ? t('object.times', { name: g.name, n: i18n.formatNumber(g.n) }) : g.name, sub: g.name === g.cls ? '' : g.cls, icon: 'box', rowAttrs: { 'data-object-type-part': String(g.type), 'data-object-n': String(g.n) }, children: under.length ? under : undefined, data: { type: g.type } }; });
        if (alone !== null) { const inside = typeRows(alone, []); if (inside.length) root.children = inside; }
        const view = trees.create({ label: t('object.parts'), nodes: [root], simple: true, guides: true, activeId: root.id,
          // The level one stands in and the one below; the rest as the person folds it out.
          expansion: { isOpen: (id) => (folds.has(id) ? folds.get(id) : id === root.id), setOpen: (id, on) => { folds.set(id, !!on); } },
          onActivate: (node) => { const d = node.data || {}; if (alone !== null) { if (!d.type) return false; quietly(openType(d.type)); return true; } quietly(host.choose(d.ids ? d.ids.slice() : [d.of])); return true; },
          onKey: (ev, node) => { const d = node.data || {}; if (ev.key !== 'Enter' || !ev.shiftKey || d.first || !d.id) return false; go(d.id); return true; } });
        view.el.addEventListener('dblclick', (ev) => { const row = /** @type {HTMLElement} */ (ev.target).closest('[data-object-part]'); const id = row ? Number(row.getAttribute('data-object-part')) : null; if (id !== null && id !== st().id) go(id); });
        replace(partsEl, view.el, root.children || wanted.length ? null : h('p', { class: 'dm-help dm-small', 'data-object-noparts': '', text: t(alone === null ? 'object.parts.empty' : 'object.type.noparts') }));
        if (wanted.length) quietly(Promise.all(wanted.map((id) => host.layers(id).catch((err) => { host.log(err); return []; }).then((rows) => { layersRead.set(String(id), rows || []); }))).then(() => { if (mine === turn && layersOf === x.read) drawParts(); }));
      }
      let search = ''; /** The waiting types drawn in the tree. */ let waited = '';
      function drawTypes() {
        const s = st(); const x = index(); if (!s.open || !x) { replace(typesEl); return; }
        const all = parts.typesOf(x).map((c) => ({ cls: c.cls, types: c.types.slice() })); const wait = host.waiting(); waited = wait.map((w) => w.ref + w.name + w.cls + w.formed).join('|');
        for (const w of wait) { if (!folds.has('cls:' + w.cls)) folds.set('cls:' + w.cls, true); // Its class stays open when the preview has drawn it and it waits no more.
          let c = all.find((k) => k.cls === w.cls); if (!c) { c = { cls: w.cls, types: [] }; all.push(c); } c.types.push({ id: w.ref, name: w.name, count: 0, waits: true, formed: w.formed }); }
        const begin = host.newType(); const fresh = begin ? basic.button({ label: t('object.new'), icon: 'plus', size: 'sm', title: t('object.new.tip'), 'data-object-new-type': '', onClick: begin }) : null;
        const small = (/** @type {any} */ y) => { const run = host.drawForm(y.id, y.name); const tag = classButton(y); const pen = run ? basic.button({ label: t('solids.open'), icon: 'square-pen', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('solids.open.tip', { name: y.name }), 'data-object-waiting-draw': y.id, onClick: run }) : null; return pen || tag ? h('span', { class: 'dm-row' }, pen, tag || null) : undefined; };
        const classButton = (/** @type {any} */ y) => { const run = host.changeClass(y.id, y.name); return run ? basic.button({ label: t('object.class'), icon: 'tag', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('object.class.tip', { name: y.name }), 'data-object-waiting-class': y.id, onClick: run }) : undefined; };
        if (!all.length) { replace(typesEl, h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-small', text: t('object.types.none') }), fresh)); return; }
        const nodes = all.map((c) => ({ id: 'cls:' + c.cls, label: c.cls, icon: 'folder', count: c.types.length, children: c.types.map((y) => ({ id: 'type:' + y.id, label: y.name, sub: y.waits ? t(y.formed ? 'object.new.formed' : 'object.new.waiting') : y.count ? t('object.occurrences', { n: i18n.formatNumber(y.count) }) : host.bare(y.id) ? t('object.formless') : unused(y.id), icon: 'shapes', current: y.id === s.type, rowAttrs: y.waits ? { 'data-object-waiting': y.id } : { 'data-object-open-type': String(y.id) }, trailing: y.waits ? small(y) : undefined, data: y.waits ? null : y })) }));
        const view = trees.create({ label: t('object.types'), nodes, simple: true, guides: true, filter: search, activeId: s.type === null ? null : 'type:' + s.type, expansion: { isOpen: (id) => (folds.has(id) ? folds.get(id) : all.length === 1 || wait.some((w) => 'cls:' + w.cls === id)), setOpen: (id, on) => { folds.set(id, !!on); } },
          onActivate: (node) => { if (!node.data) return false; quietly(openType(node.data.id)); return true; } });
        const find = /** @type {any} */ (h('dm-input', { type: 'search', 'aria-label': t('object.types.search'), placeholder: t('object.types.search'), 'data-object-types-search': '' })); find.value = search;
        find.addEventListener('input', () => { search = find.value.trim(); view.update({ filter: search, openAll: !!search }); });
        replace(typesEl, h('div', { class: 'dm-stack-sm' }, find, view.el, fresh));
      }
      /** The object panel's sections while Objekt is shown. */
      function sections() {
        if (!st().open) return [];
        drawParts(); drawTypes();
        return [{ id: 'object-parts', title: t('object.parts'), content: partsEl }, { id: 'object-types', title: t('object.types'), content: typesEl }];
      }

      // ---- Används i in the inspector ------------------------------------------------------------------------
      /** What the inspector's sections are about: what is chosen alone, else the object shown; null while Objekt is not. @returns {number|null} */
      function subject() { const s = st(); const x = s.open ? index() : null; const ids = host.chosen(); return !x ? null : ids.length === 1 && x.nodes[ids[0]] && x.nodes[ids[0]].x ? ids[0] : s.id; }
      /** Används i for what `subject` says; null while Objekt is not shown. @returns {HTMLElement|null} */
      function used() {
        const s = st(); const x = s.open ? index() : null; const one = subject();
        const alone = lone();
        if (alone !== null && x) { const run = host.editType(alone); return h('div', { class: 'dm-stack-sm', 'data-object-used': String(alone) }, h('p', { class: 'dm-small', 'data-object-used-type': '', text: parts.typesOver(x, alone).length ? unused(alone) : t('object.type.unused.long', { name: name(alone) }) }), host.bare(alone) ? h('p', { class: 'dm-small', 'data-object-formless': '', text: t('object.formless.place') }) : null, placeButton(alone, 'data-object-used-place'), asButton(drawItem(alone), 'data-object-used-draw'), asButton(classItem(alone), 'data-object-used-class'), splitButton(alone), run ? basic.button({ label: t('model.typemaker.edit'), icon: 'pencil', size: 'sm', title: t('model.typemaker.edit.tip'), 'data-object-used-edit': '', onClick: run }) : null); }
        if (!x || one === null || !x.nodes[one]) return null;
        const u = parts.usedIn(x, one); const ty = u.type; const edit = ty ? host.editType(ty.id) : null;
        const line = (key, text) => h('p', { class: 'dm-small', ['data-object-used-' + key]: '', text });
        return h('div', { class: 'dm-stack-sm', 'data-object-used': String(one) },
          ty ? line('type', t('object.used.type', { name: ty.name, n: i18n.formatNumber(ty.count) })) : line('type', t('object.used.untyped')),
          ty ? followButton(one, ty) : makeButton(one, 'data-object-used-totype'), ty ? null : asButton(formItem(one), 'data-object-used-form'),
          ty ? h('div', { class: 'dm-row-wrap' }, s.type === ty.id && s.id === s.top ? null : basic.button({ label: t('object.open.type'), icon: 'shapes', size: 'sm', title: t('object.open.type.tip'), 'data-object-used-open': '', onClick: () => quietly(openType(ty.id)) }), placeButton(ty.id, 'data-object-used-place'), splitButton(ty.id),
            edit ? basic.button({ label: t('model.typemaker.edit'), icon: 'pencil', size: 'sm', title: t('model.typemaker.edit.tip'), 'data-object-used-edit': '', onClick: edit }) : null, asButton(drawItem(ty.id), 'data-object-used-draw')) : null,
          line('wholes', u.count ? t('object.used.wholes', { n: i18n.formatNumber(u.count) }) : t('object.used.nowhole')),
          u.wholes.length ? h('div', { class: 'dm-row-wrap' }, ...u.wholes.slice(0, 20).map((g) => basic.button({ label: g.ids.length > 1 ? t('object.times', { name: g.name, n: i18n.formatNumber(g.ids.length) }) : g.name, size: 'sm', variant: 'ghost', title: t('object.used.open.tip', { name: g.name, cls: g.cls }), 'data-object-used-whole': String(g.id), onClick: () => quietly(open(g.id)) }))) : null);
      }
      function destroy() { if (kept) { kept.removeEventListener('keydown', onKey, true); kept.removeAttribute('data-object-open'); kept.style.removeProperty('--dm-object-bar-h'); } if (sized) sized.disconnect(); kept = null; bar.remove(); ix = null; }
      return { typesInSight, awaitType, occurs: (/** @type {number} */ ty) => { const x = index(); return !!x && (x.usedBy.get(ty) || []).length > 0; }, typeOf: (/** @type {number} */ id) => { const x = index(); if (!x) return null; if (x.usedBy.has(id)) return null; const ty = x.typeBy.get(id); return ty === undefined ? null : ty; }, ready, visible, lone, faint, open, openType, opener, enter, enterFrom, leave, up, attach, refresh, sections, subject, used, draw, destroy, bar };
    }
    return { create, fresh };
  });
})();
