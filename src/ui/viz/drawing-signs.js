// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The foldable section *Tecken* of a drawing's form (ui/viz/drawing-parts; P-951): a revision's cloud, a break line, a walking line, a
 * slope, a spot height, the measures of an angle, a radius and a diameter, and lines, placed by clicks in the preview that take hold of the drawn lines'
 * ends. A cloud belongs to a row of the sheet's table of revisions, chosen or made with it. The
 * signs only the model has are fetched here (P-1403). Drawn by viz/sheet-signs.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-signs', ['ui/base', 'ui/basic', 'data/model-drawings', 'ui/viz/drawing-lists'], (base, basic, drawings, lists) => {
    const { h, t } = base;
    /** What each click is for, and what is shown between them. */
    const CLICKS = { cloud: ['corner1', 'corner2'], break: ['start', 'end'], walk: ['start', 'walk', 'more'], slope: ['high', 'low'], level: ['point'], angle: ['corner', 'arm1', 'arm2'], radius: ['arc1', 'arc2', 'arc3'], diameter: ['dia1', 'dia2'], line: ['start', 'walk', 'more'], hidden: ['start', 'walk', 'more'] };
    /** The kinds whose words can be typed. */
    const TYPED = ['walk', 'slope', 'level', 'angle', 'radius', 'diameter', 'line', 'hidden'];
    const NEW = ' new';
    const LEAST = 0.02;

    /** `form` as ui/viz/drawing-parts has it, with revisions() the model's (data/model-drawings revisionsOf) and signsInModel(d) those a drawing lacks; `ask` its clicks. @param {any} form @param {Function} ask @returns {{content: (d: any) => any[]}} */
    function create(form, ask) {
      let kind = 'cloud'; let revision = ''; let typed = '';
      const small = (options) => basic.button(Object.assign({ size: 'sm' }, options));
      const rowsOf = (d) => drawings.revisionRows(form.revisions(), d.document, d.revisions ? d.revisions.rows : []).filter((r) => r.revision);
      const wordOf = (x) => t('drawing.signs.kind.' + x.kind) + (x.kind === 'cloud' ? ` ${x.revision}` : x.text ? `: ${x.kind === 'level' ? t('drawing.signs.typed', { text: x.text }) : x.text}` : '');
      /** Whether the points make the sign: apart, and for a radius not on a line. */
      function good(points) {
        const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]) >= LEAST; const [a, b, c] = points;
        if (drawings.LONG[kind]) return points.length > 1 && points.every((p, i) => !i || far(points[i - 1], p));
        if (kind === 'cloud') return Math.abs(b[0] - a[0]) >= LEAST && Math.abs(b[1] - a[1]) >= LEAST;
        if (points.length === 3 && (!far(a, c) || (kind === 'radius' && (!far(b, c) || Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-4)))) return false;
        return points.length < 2 || far(a, b);
      }
      function place(d) {
        ask(CLICKS[kind].map((w) => 'drawing.signs.pick.' + w), kind === 'cloud' ? true : kind === 'level' ? false : 'line', (points) => {
          if (!good(points)) { form.say(t('drawing.signs.bad')); return; }
          const sign = /** @type {any} */ ({ kind, points });
          if (kind === 'cloud') {
            const rows = rowsOf(d); let mark = rows.some((r) => r.revision === revision) ? revision : revision === NEW ? '' : (rows[0] || {}).revision || '';
            if (!mark) {
              mark = lists.nextOf(rows.length ? rows[0].revision : '') || String(rows.length + 1);
              d.revisions = d.revisions || { rows: [] }; d.revisions.rows.push({ revision: mark, date: new Date().toLocaleDateString('sv-SE'), text: '' });
            } else if (!d.revisions) d.revisions = { rows: [] };
            sign.revision = mark; revision = mark;
          } else if (TYPED.includes(kind) && typed.trim()) sign.text = typed.trim().slice(0, 60);
          d.signs = (d.signs || []).concat([sign]); typed = ''; form.changed(); form.render();
        }, undefined, kind !== 'cloud', drawings.LONG[kind] || 0);
      }
      /** @param {any} d @returns {any[]} */
      function content(d) {
        const rows = rowsOf(d); const list = d.signs || []; const known = new Set(rows.map((r) => r.revision)); const lost = d.revisions ? [...new Set(list.filter((x) => x.kind === 'cloud' && !known.has(x.revision)).map((x) => x.revision))] : [];
        const full = list.length >= drawings.MOST_SIGNS || (kind === 'cloud' && revision === NEW && !!d.revisions && d.revisions.rows.length >= drawings.MOST_REVISIONS);
        const choice = basic.select(t('drawing.signs.kind'), drawings.SIGNS.map((k) => ({ value: k, label: t('drawing.signs.kind.' + k) })), kind, (v) => { kind = v; form.render(); }, { help: t('drawing.signs.help.' + kind), 'data-drawing-sign-kind': '' });
        const which = kind === 'cloud' ? basic.select(t('drawing.signs.revision'), rows.map((r) => ({ value: r.revision, label: [r.revision, r.text].filter(Boolean).join(' ') })).concat([{ value: NEW, label: t('drawing.signs.revision.new') }]), known.has(revision) || revision === NEW ? revision : (rows[0] || { revision: NEW }).revision,
          (v) => { revision = v; form.render(); }, { 'data-drawing-sign-revision': '' }) : null;
        const more = form.signsInModel ? form.signsInModel(d) : [];
        let words = null;
        if (TYPED.includes(kind)) { words = /** @type {any} */ (h('dm-input', { label: t('drawing.signs.text'), help: t(drawings.LONG[kind] || (kind === 'slope' && (d.kind === 'plan' || d.kind === 'ceiling')) ? 'drawing.signs.text.free' : 'drawing.signs.text.own'), 'data-drawing-sign-text': '' })); words.value = typed; words.addEventListener('input', () => { typed = String(words.value); }); }
        return [h('div', { class: 'dm-form-grid' }, choice, which, words),
          h('div', { class: 'dm-row-wrap' }, small({ label: t('drawing.signs.add'), icon: 'plus', title: t(full ? 'drawing.signs.full' : 'drawing.signs.add.tip'), disabled: full, 'data-drawing-sign-add': '', onClick: () => place(d) }),
            more.length ? small({ label: t('drawing.signs.fetch', { n: more.length }), icon: 'download', title: t('drawing.signs.fetch.tip'), 'data-drawing-sign-fetch': String(more.length), onClick: () => { d.signs = list.concat(more).slice(0, drawings.MOST_SIGNS); form.changed(); form.render(); } }) : null),
          lost.length ? h('p', { class: 'dm-help dm-xs', 'data-drawing-sign-lost': '', text: t('drawing.signs.lost', { names: lost.join(', ') }) }) : null,
          list.length ? h('ul', { class: 'dm-drawing-rows' }, list.map((x, i) => h('li', { class: 'dm-row', 'data-drawing-sign-row': x.kind }, h('span', { class: 'dm-grow', text: wordOf(x), title: x.kind === 'level' && x.text ? t('drawing.signs.typed.tip') : null }),
            small({ label: t('drawing.signs.remove', { what: wordOf(x) }), icon: 'trash-2', 'icon-only': true, variant: 'ghost', title: t('drawing.signs.remove', { what: wordOf(x) }), 'data-drawing-sign-remove': '',
              onClick: () => { list.splice(i, 1); if (!list.length) delete d.signs; form.changed(); form.render(); } })))) : null];
      }
      return { content };
    }
    return { create, CLICKS };
  });
})();
