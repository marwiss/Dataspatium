// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Jämför ritningar in Kontrollera, for a DXF drawing (P-356): another drawing of the workspace as the earlier or the later
 * issue, and what is new, gone, moved and changed between them (analysis/drawing-diff). The two lie on each other in one picture with
 * a legend: what only the later has in the colour of what is added, what only the earlier has in the colour of what is removed and
 * dashed, so that the colours are not all that tells them apart, and the unchanged faint. A row of the list shows its object in the
 * picture, and the list becomes a table on the button.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/drawing-diff-card', ['ui/base', 'ui/view-bar', 'analysis/drawing-diff', 'data/datasets'], (base, viewBar, diff, datasets) => {
    const { h, t, i18n, replace } = base;
    const STATUS = ['new', 'gone', 'moved', 'changed'];
    const NS = 'http://www.w3.org/2000/svg';
    const fmt = (n, d = 0) => i18n.formatNumber(Number(n) || 0, { maximumFractionDigits: d });
    const part = (name, attrs, text) => { const el = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); if (text !== undefined) el.textContent = text; return el; };

    /** @param {any} ctx shell context @param {any} ds the chosen drawing @returns {{el: HTMLElement, state: any, run: () => Promise<void>}} */
    function create(ctx, ds) {
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'drawing-diff' });
      const list = diff.others(store.get().datasets, ds);
      const s = { otherId: list.length ? list[0].id : '', later: true, busy: false, error: '', result: /** @type {any} */ (null), show: '', sheet: 0, chosen: /** @type {any} */ (null) };

      const pick = /** @type {any} */ (h('dm-select', { label: t('drawdiff.other'), 'data-drawdiff-other': '' }));
      pick.options = list.map((d) => ({ value: d.id, label: d.name })); pick.value = s.otherId;
      pick.addEventListener('change', () => { s.otherId = pick.value; s.result = null; draw(); });
      const order = /** @type {any} */ (h('dm-select', { label: t('drawdiff.order'), 'data-drawdiff-order': '' }));
      order.options = [{ value: 'later', label: t('drawdiff.order.later') }, { value: 'earlier', label: t('drawdiff.order.earlier') }]; order.value = 'later';
      order.addEventListener('change', () => { s.later = order.value === 'later'; s.result = null; draw(); });

      async function run() {
        if (s.busy || !s.otherId) return;
        s.busy = true; s.error = ''; s.result = null; s.chosen = null; s.sheet = 0; s.show = ''; draw();
        try {
          s.result = await diff.run(s.later ? s.otherId : ds.id, s.later ? ds.id : s.otherId);
          const c = s.result.counts; const n = STATUS.reduce((sum, k) => sum + c[k], 0);
          shell.log(t('drawdiff.done', { n: fmt(n) }), n ? 'warn' : 'ok');
        } catch (err) { s.error = String((err && err.message) || err); shell.log(s.error, 'error'); }
        s.busy = false; draw();
      }
      async function table() {
        const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: `${ds.name}: ${t('drawdiff.title')}` });
        if (!name) return;
        try {
          const out = diff.tableOf(s.result);
          const meta = await datasets.create({ name, columns: out.columns, rows: out.rows, source: { kind: 'derived', from: ds.id }, description: t('drawdiff.table.about', { before: s.result.before, after: s.result.after, unit: s.result.units || t('drawdiff.unit.none') }) });
          const msg = t('text.dataset.created', { name: meta.name, rows: fmt(meta.rowCount) });
          shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }

      /** The two drawings on each other, with the pointer, the wheel (while it has the focus) and the bar under it. */
      function picture(sheet) {
        const [x0, y0, x1, y1] = sheet.box; const w = Math.max(x1 - x0, 1e-6); const tall = Math.max(y1 - y0, 1e-6); const edge = Math.max(w, tall) * 0.03;
        const home = { x: -edge, y: -edge, w: w + edge * 2, h: tall + edge * 2 };
        let box = Object.assign({}, home);
        const svg = part('svg', { class: 'dm-drawdiff-svg', preserveAspectRatio: 'xMidYMid meet', 'aria-hidden': 'true' });
        const set = () => svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`);
        const layer = (name, d, texts) => {
          const g = part('g', { 'data-drawdiff-layer': name }); if (d) g.appendChild(part('path', { d }));
          for (const x of texts) { const at = [x.x - x0, y1 - x.y]; g.appendChild(part('text', Object.assign({ x: at[0], y: at[1], 'font-size': x.size }, x.turn ? { transform: `rotate(${x.turn} ${at[0]} ${at[1]})` } : {}), x.text)); }
          return g;
        };
        const here = s.result.changes.filter((c) => c.layout === sheet.name && (!s.show || c.status === s.show));
        const side = (key) => { const own = here.map((c) => c[key]).filter(Boolean); return [own.map((o) => o.d).join(''), own.flatMap((o) => o.texts)]; };
        svg.append(layer('same', sheet.d, sheet.texts), layer('gone', ...side('before')), layer('new', ...side('after')));
        const mark = part('g', { 'data-drawdiff-layer': 'marked' }); svg.appendChild(mark);
        const host = h('div', { class: 'dm-drawdiff-host', tabindex: '0', role: 'img', 'aria-label': t('drawdiff.picture', { before: s.result.before, after: s.result.after }), 'data-drawdiff-picture': '' });
        host.appendChild(svg);
        /** The box as it is drawn: one scale, with margins on the sides that do not fit. */
        const scale = () => { const r = host.getBoundingClientRect(); return Math.max(box.w / Math.max(r.width, 1), box.h / Math.max(r.height, 1)); };
        const zoomAt = (px, py, k) => {
          const r = host.getBoundingClientRect(); const u = scale();
          const cx = box.x + box.w / 2 + (px - r.left - r.width / 2) * u; const cy = box.y + box.h / 2 + (py - r.top - r.height / 2) * u;
          box = { x: cx - (cx - box.x) * k, y: cy - (cy - box.y) * k, w: box.w * k, h: box.h * k }; set();
        };
        const mid = (k) => () => { const r = host.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, k); };
        const pan = (dx, dy) => () => { box.x += box.w * dx; box.y += box.h * dy; set(); };
        host.addEventListener('wheel', (ev) => { if (document.activeElement !== host) return; ev.preventDefault(); zoomAt(ev.clientX, ev.clientY, ev.deltaY > 0 ? 1.2 : 1 / 1.2); }, { passive: false });
        const held = new Map(); let pinch = 0;
        const spread = () => { const [a, b] = Array.from(held.values()); return Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), 1); };
        host.addEventListener('pointerdown', (ev) => { held.set(ev.pointerId, [ev.clientX, ev.clientY]); try { host.setPointerCapture(ev.pointerId); } catch { /* a made event */ } if (held.size === 2) pinch = spread(); });
        host.addEventListener('pointermove', (ev) => {
          const was = held.get(ev.pointerId); if (!was) return;
          held.set(ev.pointerId, [ev.clientX, ev.clientY]);
          if (held.size === 2) { const now = spread(); const [a, b] = Array.from(held.values()); zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, pinch / now); pinch = now; return; }
          const u = scale(); box.x -= (ev.clientX - was[0]) * u; box.y -= (ev.clientY - was[1]) * u; set();
        });
        for (const type of ['pointerup', 'pointercancel']) host.addEventListener(type, (ev) => { held.delete(/** @type {PointerEvent} */ (ev).pointerId); });
        const show = (c) => {
          mark.replaceChildren();
          if (!c) return;
          const boxes = [c.before, c.after].filter(Boolean).map((o) => o.box);
          const b = [Math.min(...boxes.map((q) => q[0])), Math.min(...boxes.map((q) => q[1])), Math.max(...boxes.map((q) => q[2])), Math.max(...boxes.map((q) => q[3]))];
          const room = Math.max(b[2] - b[0], b[3] - b[1], Math.max(w, tall) * 0.01) * 0.15;
          const frame = { x: b[0] - x0 - room, y: y1 - b[3] - room, width: b[2] - b[0] + room * 2, height: b[3] - b[1] + room * 2 };
          mark.appendChild(part('rect', frame));
          const side2 = Math.max(frame.width, frame.height) * 3;
          box = { x: frame.x + frame.width / 2 - side2 / 2, y: frame.y + frame.height / 2 - side2 / 2, w: side2, h: side2 }; set();
        };
        set();
        const bar = viewBar.create({ label: t('viewbar.label'), target: host, actions: { panLeft: pan(-1 / 3, 0), panRight: pan(1 / 3, 0), panUp: pan(0, -1 / 3), panDown: pan(0, 1 / 3), zoomIn: mid(1 / 1.25), zoomOut: mid(1.25), fit: () => { box = Object.assign({}, home); set(); } } });
        return { el: h('div', { class: 'dm-stack-xs' }, host, bar), show };
      }
      const words = (c) => {
        const now = c.after || c.before; const bits = [];
        if (c.status === 'moved') bits.push(t('drawdiff.moved.by', { d: fmt(c.distance, 3), unit: s.result.units }).trim());
        if (c.layer) bits.push(t('drawdiff.was.layer', { was: c.before.layer }));
        if (c.text) bits.push(t('drawdiff.was.text', { was: c.before.text }));
        if (c.color && !c.layer) bits.push(t('drawdiff.was.color'));
        return [t('drawdiff.status.' + c.status), now.type, now.layer, now.text, bits.join('; '), c.layout];
      };
      function answer(r) {
        const total = STATUS.reduce((n, k) => n + r.counts[k], 0);
        const head = h('div', { class: 'dm-row-wrap', 'data-drawdiff-counts': STATUS.map((k) => r.counts[k]).join(',') },
          total ? STATUS.filter((k) => r.counts[k]).map((k) => h('dm-badge', { kind: { new: 'ok', gone: 'error', moved: 'accent', changed: 'warn' }[k], text: `${t('drawdiff.status.' + k)} ${fmt(r.counts[k])}` })) : h('dm-badge', { kind: 'ok', text: t('drawdiff.none') }),
          h('span', { class: 'dm-help dm-small', text: t('drawdiff.same', { n: fmt(r.counts.same) }) }));
        const notes = [
          r.shift ? h('p', { class: 'dm-small', 'data-drawdiff-shift': '', text: t('drawdiff.shift', { x: fmt(r.shift[0], 3), y: fmt(r.shift[1], 3), unit: r.units }) }) : null,
          r.scaled ? h('p', { class: 'dm-help dm-xs', text: t('drawdiff.scaled', { unit: r.units }) }) : null,
          r.units ? null : h('p', { class: 'dm-help dm-xs', text: t('drawdiff.nounit') }),
          r.cut ? h('p', { class: 'dm-error dm-small', text: t('drawdiff.cut') }) : null];
        if (!total) return [head, ...notes];
        const changes = r.changes.filter((c) => !s.show || c.status === s.show);
        if (!r.sheets[s.sheet]) s.sheet = 0;
        const pic = picture(r.sheets[s.sheet]);
        const legend = h('ul', { class: 'dm-row-wrap dm-drawdiff-legend', 'data-drawdiff-legend': '' }, ['new', 'gone', 'same'].map((k) => h('li', { 'data-drawdiff-key': k }, h('span', { class: 'dm-small', text: t('drawdiff.legend.' + k, { before: r.before, after: r.after }) }))));
        const filter = /** @type {any} */ (h('dm-select', { label: t('drawdiff.show'), 'data-drawdiff-show': '' }));
        filter.options = [{ value: '', label: t('drawdiff.show.all') }].concat(STATUS.filter((k) => r.counts[k]).map((k) => ({ value: k, label: t('drawdiff.status.' + k) }))); filter.value = s.show;
        filter.addEventListener('change', () => { s.show = filter.value; s.chosen = null; draw(); });
        const sheets = r.sheets.length > 1 ? /** @type {any} */ (h('dm-select', { label: t('drawdiff.sheet'), 'data-drawdiff-sheet': '' })) : null;
        if (sheets) { sheets.options = r.sheets.map((x, i) => ({ value: String(i), label: x.name || t('drawdiff.sheet.model') })); sheets.value = String(s.sheet); sheets.addEventListener('change', () => { s.sheet = Number(sheets.value); s.chosen = null; draw(); }); }
        const rows = /** @type {any} */ (h('dm-table', { 'data-drawdiff-list': '', 'aria-label': t('drawdiff.list') }));
        const tones = { [t('drawdiff.status.new')]: 'ok', [t('drawdiff.status.gone')]: 'error', [t('drawdiff.status.changed')]: 'warn' };
        rows.setData({
          columns: [['status', { tones }], ['typ'], ['lager'], ['text'], ['what']].concat(r.sheets.length > 1 ? [['layout']] : []).map(([key, more]) => Object.assign({ key, label: t('drawdiff.col.' + key), type: 'text' }, more)),
          rowCount: changes.length, rowProvider: async (start, count) => changes.slice(start, start + count).map(words),
        });
        rows.addEventListener('dm-row', (ev) => {
          const c = changes[/** @type {any} */ (ev).detail.index]; if (!c) return;
          s.chosen = c;
          if (r.sheets[s.sheet].name !== c.layout) { s.sheet = r.sheets.findIndex((x) => x.name === c.layout); draw(); } else pic.show(c);
        });
        if (s.chosen) pic.show(s.chosen);
        return [head, ...notes, h('div', { class: 'dm-row-wrap' }, filter, sheets), legend, pic.el, h('div', { class: 'dm-table-wrap dm-drawdiff-list' }, rows),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('text.create.dataset'), icon: 'table', size: 'sm', title: t('drawdiff.table.hint'), 'data-drawdiff-table': '', onClick: table })),
          h('p', { class: 'dm-help dm-xs', text: t('drawdiff.judge') })];
      }
      function draw() {
        replace(el,
          h('h3', { text: t('drawdiff.title') }),
          h('p', { class: 'dm-help', text: t('drawdiff.help') }),
          ...(list.length ? [h('div', { class: 'dm-row-wrap' }, pick, order),
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('drawdiff.run'), icon: 'layers', size: 'sm', loading: s.busy, title: t('drawdiff.run.hint'), 'data-drawdiff-run': '', onClick: run }))]
            : [h('p', { class: 'dm-help dm-small', 'data-drawdiff-alone': '', text: t('drawdiff.alone') })]),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-drawdiff-error': '', text: s.error }) : null,
          ...(s.result ? answer(s.result) : []));
      }
      draw();
      return { el, state: s, run };
    }

    return { create };
  });
})();
