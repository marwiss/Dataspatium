// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Pictures of the views kept with a model in 3D (`_meta.savedViews`, ui/bearbeta/model-scene) for its description (P-1144, P-1343): each
 * from its own camera with its section, whose cut faces are filled, the linked models it shows in their places (viz/sheet-links), and
 * the elements in the colours of its Färga efter (data/model-status). A view without colours is grey, and so is what a colouring does
 * not name. The colours have numbers in the picture, and their words are told beside it, so that the words are text in the document.
 * What is slow, the linked models' shapes and the elements' colours, is read once for all the views.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/kept-views', ['viz/model-axo', 'viz/sheet-links', 'data/model-links', 'data/model-status', 'data/datasets', 'viz/theme', 'ui/i18n', 'data/view-visibility'], (axo, sheetLinks, links, modelStatus, datasets, theme, i18n, visibility) => {
    const { t } = i18n; const SLOT = sheetLinks.SLOT;
    /** @param {string} v a colour as a style sheet writes it @returns {number[]|null} red, green and blue 0-255 */
    function rgbOf(v) {
      const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(v).trim());
      if (hex) { const s = hex[1].length === 3 ? hex[1].replace(/./g, '$&$&') : hex[1]; return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)); }
      const m = /^rgb\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(String(v)); return m ? m.slice(1, 4).map(Number) : null;
    }
    /**
     * The colours of a colouring, as the model's 3D view has them; null for none and for the issues', which are not the model's.
     * @param {any} meta the model @param {string} by @param {Array<{slot: number, id: string, name: string}>} files the model first @param {number[]} ids what is drawn, of every file
     * @returns {Promise<{title: string, colours: Map<number, number[]>, legend: Array<{word: (seen: Set<number>) => string, ids: number[], rgb: number[]}>}|null>} legend with what is drawn, of every file; word what it is called of the elements that show
     */
    async function coloursOf(meta, by, files, ids) {
      const property = modelStatus.propertyOf(by); const mode = property ? 'property' : by; if (!mode || !i18n.has('modeldesc.colour.' + mode) || (mode === 'property' && !property)) return null;
      const across = (nameOf) => modelStatus.groupsByValue(ids.map((id) => /** @type {[number, any]} */ ([id, nameOf(Math.floor(id / SLOT), id % SLOT)]))); const at = new Map(files.map((f) => [f.slot, f]));
      /** @type {{groups: any[], legend: any[]}} */ let got;
      if (mode === 'file') {
        const { palette } = theme.tokens(); const groups = files.map((f, i) => ({ value: f.name, color: palette[i % palette.length], ids: ids.filter((id) => Math.floor(id / SLOT) === f.slot) })).filter((g) => g.ids.length);
        got = { groups, legend: groups.map((g) => ({ value: g.value, color: g.color, n: g.ids.length })) };
      } else if (mode === 'party') {
        const metas = (await Promise.all(files.map((f) => datasets.get(f.id)))).filter(Boolean); const of = D.require('data/model-parties').namer(metas); got = across((slot, id) => of(at.has(slot) ? at.get(slot).id : '', id));
      } else if (mode === 'discipline') {
        const triage = D.require('analysis/clash-triage'); const coverings = D.require('analysis/clash-coverings'); const of = new Map();
        for (const f of files) { const r = await (await datasets.ensureOpen(f.id)).engine.exec('select id, typ, namn from data'); const covers = await coverings.read(f.id); of.set(f.slot, new Map((r[0] ? r[0].values : []).map((x) => [Number(x[0]), triage.disciplineOf({ typ: String(x[1] || ''), namn: String(x[2] || ''), covers: covers.get(Number(x[0])) }, f.name)]))); }
        got = across((slot, id) => { const d = of.has(slot) && of.get(slot).get(id); return d ? t('clash.discipline.' + d) : ''; });
      } else if (property) got = await modelStatus.byProperty(meta.id, property, ids.filter((id) => id < SLOT));
      else if (mode === 'status') got = await modelStatus.of(meta.id);
      else if (mode === 'approval') got = modelStatus.groupsByValue(await D.require('data/model-approvals').pairs(meta.id));
      else if (mode === 'system') got = await modelStatus.bySystem(files.map((f) => ({ id: f.id, idOf: (el) => f.slot * SLOT + el })));
      else got = await modelStatus.byColumn(meta.id, /** @type {any} */ (mode));
      const there = new Set(ids); const colours = new Map(); for (const g of got.groups) { const rgb = rgbOf(g.color); if (rgb) for (const id of g.ids) colours.set(Number(id), rgb); }
      const word = (l, each, seen) => (l.missing ? t(mode === 'system' ? 'model.color.system.missing' : 'model.color.missing') : l.other ? t('model.color.other', { n: i18n.formatNumber(each ? each.filter((list) => list.some((id) => seen.has(Number(id)))).length : Number(l.value)) }) : l.status !== undefined ? (i18n.has('model.status.' + l.status) ? t('model.status.' + l.status) : l.status) : String(l.value));
      return { title: t('modeldesc.colour.' + mode, { name: property ? property.name : '' }), colours, legend: got.legend.map((l, i) => ({ word: (/** @type {Set<number>} */ seen) => word(l, got.groups[i].each, seen), ids: got.groups[i].ids.map(Number).filter((id) => there.has(id)), rgb: rgbOf(l.color) || [255, 255, 255] })) };
    }

    /**
     * The views' pictures, one at a time. @param {any} c viz/model-sheets contextOf's @param {any[]} views the kept views
     * @returns {Promise<(v: any, w: number, h: number) => Promise<{png: ArrayBuffer|null, title: string, legend: Array<{word: string, n: number}>, missing: string[]}>>}
     *   png the picture's bytes, null when the view has no camera that can be used or sees nothing; missing the linked files it shows that could not be drawn
     */
    async function of(c, views) {
      const meta = await datasets.get(c.id); const hidden = (v, id) => (v.hidden || []).includes(id);
      const all = await links.read(c.id); const wanted = all.filter((id) => views.some((v) => v.viewpoint && !hidden(v, id)));
      let linked = /** @type {any} */ (null); if (wanted.length) try { linked = await sheetLinks.read(c, wanted); } catch (err) { D.log('kept-views', 'links', err); }
      const meshes = linked ? linked.context.m.meshes : c.m.meshes; const slots = new Map([[0, c.id]]); for (const f of linked ? linked.files : []) slots.set(f.slot, f.id);
      const files = [{ slot: 0, id: c.id, name: String((meta && meta.name) || '') }].concat(linked ? linked.files.map((f) => ({ slot: f.slot, id: f.id, name: f.name })) : []);
      const ids = c.all.concat(linked ? Array.from(meshes.byElement.keys()).filter((id) => id >= SLOT) : []); const colourings = new Map();
      const coloursFor = (by) => { if (!colourings.has(by)) colourings.set(by, coloursOf(meta, by, files, ids).catch((err) => { D.log('kept-views', 'colours', err); return null; })); return colourings.get(by); };
      const seenBy = async (vis) => { if (!visibility.narrows(vis)) return null; const got = new Set((await visibility.find(files, visibility.guidsIn(vis))).ids); return vis.default_visibility !== false ? (id) => !got.has(id) : got.size ? (id) => got.has(id) : null; };
      // What only asks for room (a clearance, a zone, a proposal for a hole) is no body, and the section leaves it unfilled (P-2573).
      const bare = new Set(c.asks || []); for (const f of linked ? linked.files : []) for (const id of await D.require('data/model-drawings').asksOf(f.id)) bare.add(f.slot * SLOT + id);
      return async (v, w, h) => {
        const axes = axo.axesOfView(v.viewpoint, { caps: !(v.looks && v.looks.caps === false) }); const none = { png: null, title: '', legend: [], missing: [] };
        if (!axes) return none; axes.lens.bare = bare;
        // What the view hides (P-2550); what it draws see-through is drawn as the rest, and one whose elements are all gone shows everything.
        const own = v.seeThrough ? null : await seenBy(v.visibility);
        const shown = ids.filter((id) => { const file = slots.get(Math.floor(id / SLOT)); return file !== undefined && !hidden(v, file) && (!own || own(id)); }); const colour = v.colorBy ? await coloursFor(v.colorBy) : null;
        // Only what the picture shows is explained: not what has no shape, what the section takes away or what stands behind something else.
        /** @type {any[]} */ let legend = []; const explain = (/** @type {Set<number>} */ seen) => { legend = (colour ? colour.legend : []).map((l) => ({ word: l.word(seen), n: l.ids.filter((id) => seen.has(id)).length, rgb: l.rgb })).filter((l) => l.n); return legend.map((l) => l.rgb); };
        const png = await axo.png(meshes, shown, c.toModel, axes, w, h, colour ? colour.colours : undefined, explain);
        return { png, title: colour ? colour.title : '', legend: legend.map((l) => ({ word: l.word, n: l.n })), missing: (linked ? linked.missing : []).filter((f) => !hidden(v, f.id)).map((f) => f.name) };
      };
    }
    return { of, coloursOf, rgbOf };
  });
})();
