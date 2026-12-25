// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The foldable section *Etiketter på byggdelar* of a drawing's form (ui/viz/drawing-form; P-950): which classes have labels on the
 * drawing and which of their attributes and properties the labels say, chosen among those the model has, on all of the class or on those clicked in the drawing (P-1464). Drawn by viz/sheet-tags.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-tags', ['ui/base', 'ui/basic', 'ui/thing-words', 'data/model-drawings', 'data/drawing-labels', 'ui/viz/drawing-pick'], (base, basic, things, drawings, labels, picks) => {
    const { h, t } = base;
    const { OWN, ROOM, classesOf, pathsOf } = labels;
    /** A path in words, the set after the property's name. @param {string} path */
    function wordOf(path) {
      const key = 'drawing.tags.path.' + path; if (OWN.concat(ROOM).includes(path)) return t(key);
      const at = path.indexOf('.'); return at < 0 ? path : `${path.slice(at + 1)} (${path.slice(0, at)})`;
    }

    /** `form`: id of the model, changed() after a setting, render() to draw the form again, say(text), built() the sheet shown and pick(words, test, done) a click in it. @param {any} form @returns {{sections: (d: any) => HTMLElement[]}} */
    function create(form) {
      let open = false; let cls = ''; let path = ''; /** @type {any[]|null} */ let classes = null; let reading = false; const paths = new Map();
      const small = (options) => basic.button(Object.assign({ size: 'sm' }, options));
      const nameOf = (x) => { const known = (classes || []).find((c) => c.cls === x); const word = things.classWord(known ? known.name : x); return word.charAt(0).toLocaleUpperCase() + word.slice(1); };
      /** Reads what the chosen class has, once, and draws the form again. */
      async function read() {
        if (reading) return; reading = true;
        try {
          if (!classes) classes = await classesOf(form.id);
          if (!cls && classes.length) cls = (classes.find((x) => /^IFC(WALL|WALLSTANDARDCASE)$/.test(x.cls)) || classes[0]).cls;
          if (cls && !paths.has(cls)) paths.set(cls, await pathsOf(form.id, cls));
        } catch (err) { form.say(String((err && err.message) || err)); classes = classes || []; if (cls && !paths.has(cls)) paths.set(cls, OWN); } finally { reading = false; }
        form.render();
      }
      function chooser(d) {
        if (!classes || (cls && !paths.has(cls))) { void read(); return h('p', { class: 'dm-help dm-small', text: t('drawing.tags.reading') }); }
        if (!classes.length) return h('p', { class: 'dm-help dm-small', text: t('drawing.tags.none') });
        const has = (d.tags || []).find((x) => x.cls === cls); const left = (paths.get(cls) || []).filter((p) => !has || !has.paths.includes(p)); if (!left.includes(path)) path = left[0] || '';
        const full = !path || (has ? has.paths.length >= drawings.MOST_PATHS : (d.tags || []).length >= drawings.MOST_TAGGED);
        return h('div', { class: 'dm-stack-sm' }, h('div', { class: 'dm-form-grid' },
          basic.select(t('drawing.tags.class'), classes.map((x) => ({ value: x.cls, label: `${nameOf(x.cls)} (${x.n})` })), cls, (v) => { cls = v; path = ''; form.render(); }, { 'data-drawing-tags-class': '' }),
          basic.select(t('drawing.tags.path'), left.map((p) => ({ value: p, label: wordOf(p) })), path, (v) => { path = v; }, { 'data-drawing-tags-path': '' })),
        h('div', { class: 'dm-row-wrap' }, small({ label: t('drawing.tags.add'), icon: 'plus', title: t(full && path ? 'drawing.tags.full' : 'drawing.tags.add.tip'), disabled: full, 'data-drawing-tags-add': '',
          onClick: () => { if (!path) return; const list = d.tags || (d.tags = []); const own = list.find((x) => x.cls === cls); if (own) own.paths.push(path); else list.push({ cls, paths: [path] }); path = ''; form.changed(); form.render(); } })));
      }
      const read2 = picks.reader(form.id);
      /** Clicks on the drawing's elements of a class, each labelled or no longer, until Esc. @param {any} d @param {any} x one of the drawing's tags */
      async function choose(d, x) {
        const who = await read2(); const at = (p) => { const b = form.built(); return b && b.snaps ? picks.elementAt(b.snaps(), p, (1.5 * b.view.scale) / 1000, (el) => { const e = who.of(el); return !!e && e.cls === x.cls && !!e.guid; }) : null; };
        const next = () => form.pick(['drawing.tags.pick'], (p) => (at(p) ? '' : t('drawing.tags.pick.none', { cls: nameOf(x.cls) })), ([p]) => {
          const { guid } = /** @type {any} */ (who.of(/** @type {any} */ (at(p)).id)); const had = x.only || []; const only = had.includes(guid) ? had.filter((g) => g !== guid) : had.concat(guid).slice(0, drawings.MOST_ONLY);
          if (only.length) x.only = only; else delete x.only;
          form.changed(); form.render(); if ((d.tags || []).includes(x)) next();
        });
        next();
      }
      const which = (d, x) => h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help dm-xs', 'data-drawing-tags-which': String(x.only ? x.only.length : 0), text: x.only ? t('drawing.tags.only', { n: x.only.length }) : t('drawing.tags.every') }),
        small({ label: t('drawing.tags.choose'), icon: 'square-check', title: t('drawing.tags.choose.tip'), 'data-drawing-tags-choose': '', onClick: () => { void choose(d, x); } }),
        x.only ? small({ label: t('drawing.tags.all'), icon: 'x', title: t('drawing.tags.all.tip'), 'data-drawing-tags-all': '', onClick: () => { delete x.only; form.changed(); form.render(); } }) : null);
      const row = (d, x) => h('fieldset', { class: 'dm-stack-xs', 'data-drawing-tags-row': x.cls }, h('legend', { class: 'dm-small', text: nameOf(x.cls) }), h('div', { class: 'dm-row-wrap' },
        x.paths.map((p) => small({ label: wordOf(p), icon: 'x', title: t('drawing.tags.remove', { what: wordOf(p), cls: nameOf(x.cls) }), 'data-drawing-tags-remove': p,
          onClick: () => { x.paths = x.paths.filter((y) => y !== p); d.tags = d.tags.filter((y) => y.paths.length); if (!d.tags.length) delete d.tags; form.changed(); form.render(); } }))), form.pick && x.cls !== 'IFCSPACE' ? which(d, x) : null);
      const section = (d) => h('details', { class: 'dm-more', open: open ? true : null, 'data-drawing-section': 'tags', ontoggle: (ev) => { const was = open; open = ev.target.open; if (open && !was) form.render(); } }, h('summary', { text: t('drawing.tags') }),
        h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-xs', text: t('drawing.tags.about') }), (d.tags || []).map((x) => row(d, x)), open ? chooser(d) : null));
      return { sections: (d) => (d.kind === 'schedule' ? [] : [section(d)]) };
    }
    return { create, wordOf };
  });
})();
