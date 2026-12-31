// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The map of the functions (P-3147): the scenes `karta-*` go through the modes with tests/census and hand out, as a page of their own, what
 * each view holds: every control with its area, section, tip and choices, and how many words, cards and buttons are in sight.
 */
(function () {
  'use strict';
  const D = /** @type {any} */ (globalThis).Dataspatium;
  D.define('tests/census-scenes', ['tests/census', 'tests/scenes'], (C, scenes) => {
    const { s } = scenes; const { wait, q, all } = s; const store = () => D.shell.store;
    const MODES = ['inhamta', 'hantera', 'soka', 'rita', 'bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela'];
    const slug = (/** @type {string} */ x) => x.toLowerCase().replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
    const scene = (/** @type {string} */ name, /** @type {any} */ run, /** @type {any} */ o = {}) => scenes.SCENES.push(Object.assign({ name: 'karta-' + name, async run() {
      await D.require('platform/tier').set(2); await s.app(); let out = /** @type {any[]} */ ([]); let part = 0;
      const flush = async () => { if (!out.length) return; const data = JSON.stringify(out).replace(/</g, '\\u003c'); out = []; await s.page('data' + String(++part).padStart(2, '0'), `<!doctype html><meta charset="utf-8"><title>Karta</title><script type="application/json">${data}</script>`, 'true'); };
      const note = async (/** @type {string} */ label, /** @type {any} */ opt = {}) => {
        let got; try { got = Object.assign({ state: label }, await C.take(opt)); } catch (err) { got = { state: label, error: String(err) }; } out.push(got);
        if (opt.pic) { const sizes = /** @type {any} */ ({}); got.sizes = sizes; await s.shot(slug(label), { before: () => { sizes[innerWidth] = sizes[innerWidth] || C.count(); } }); }
        if (out.length >= 8) await flush();
      };
      const tryIt = async (/** @type {string} */ label, /** @type {() => Promise<any>} */ fn) => { try { await fn(); } catch (err) { out.push({ state: label, error: String((err && err.message) || err) }); } };
      const add = (/** @type {any} */ x) => { out.push(x); };
      await tryIt(name, () => run({ note, tryIt, add, flush })); await flush();
    } }, o));
    /** Every tab of the first row in the work area, and those of a second row. */
    async function walk(/** @type {any} */ t, /** @type {string} */ prefix, /** @type {any} */ o = {}) {
      const row = (/** @type {number} */ i) => { const x = all('.dm-center dm-tabs').filter((e) => e.getBoundingClientRect().height); return x[i] ? /** @type {any[]} */ (Array.from(x[i].querySelectorAll('[role="tab"]'))) : []; };
      const name = (/** @type {any} */ e) => C.sq(e.textContent); const names = row(0).map(name);
      for (const n of names) await t.tryIt(prefix + '/' + n, async () => {
        row(0).find((e) => name(e) === n).click(); await wait(1200); await t.note(prefix + '/' + n, { pic: o.pic });
        for (const m of row(1).map(name)) await t.tryIt(prefix + '/' + n + '/' + m, async () => {
          const b = row(1).find((e) => name(e) === m); b.click(); await wait(900); await t.note(prefix + '/' + n + '/' + m, { menus: false });
          for (const k of row(2).map(name)) await t.tryIt(prefix + '/' + n + '/' + m + '/' + k, async () => { row(2).find((e) => name(e) === k).click(); await wait(900); await t.note(prefix + '/' + n + '/' + m + '/' + k, { menus: false }); });
        });
      });
    }
    const modes = (/** @type {string} */ what, /** @type {any} */ make, /** @type {any} */ o = {}) => scene(what, async (/** @type {any} */ t) => {
      const ds = make ? await make() : null;
      for (const m of MODES) await t.tryIt(what + '/' + m, async () => { await s.mode(m, ds); await wait(ds && ds.kind === 'model' ? 3000 : 700); await t.note(what + '/' + m, { pic: true }); });
    }, o);
    const map = () => { const f = (/** @type {number} */ i) => ({ type: 'Feature', properties: { namn: 'Yta ' + i, area: 100 * i }, geometry: { type: 'Polygon', coordinates: [[[18 + i / 100, 59.3], [18.005 + i / 100, 59.3], [18.005 + i / 100, 59.305], [18 + i / 100, 59.305], [18 + i / 100, 59.3]]] } }); return s.file('ytor.geojson', JSON.stringify({ type: 'FeatureCollection', features: [1, 2, 3, 4].map(f) }), 'Ytor'); };

    modes('tom', null, { widths: [390] }); modes('tabell', () => s.table(), { widths: [390] }); modes('modell', () => s.house(), { widths: [390] }); modes('plan', () => s.plan()); modes('ytor', map);
    scene('inhamta', async (/** @type {any} */ t) => {
      await s.mode('inhamta'); const ids = all('.dm-left [data-source]').map((e) => e.getAttribute('data-source'));
      for (const id of ids) await t.tryIt(id, async () => { await D.shell.activate('inhamta'); const e = await s.until(() => q(`.dm-left [data-source="${id}"]`), id, 8000); e.click(); await wait(1500); await t.note('inhamta/' + id, { pic: true }); });
    });
    scene('hantera', async (/** @type {any} */ t) => {
      const table = await s.table(); await s.mode('hantera', table); await walk(t, 'hantera/tabell', { pic: true });
      const model = await s.house(); await s.mode('hantera', model); await wait(1500); await walk(t, 'hantera/modell');
      for (const id of ['__workspace', '__flows', '__library', '__saved', '__servers', '__trash']) await t.tryIt(id, async () => { store().set({ selectedId: id }); await wait(1800); await t.note('hantera/' + id, { pic: true }); await walk(t, 'hantera/' + id); });
    });
    scene('kontroller', async (/** @type {any} */ t) => {
      const ds = await s.house(); await s.mode('kontrollera', ds); await wait(2500); D.require('tests/open-check').groups(document); const ids = all('[data-check-open]').map((e) => e.getAttribute('data-check-open')); t.add({ state: 'kontroller/lista', ids });
      for (const id of ids) await t.tryIt(id, async () => { await s.until(() => D.require('tests/open-check').step(document, id), id, 8000); await wait(700); await t.note('kontroller/' + id, { menus: false, pic: id === ids[0] }); });
    });
    /** The list of checks: how far a person has to scroll and how much there is to read to reach three common checks and three that are seldom used (P-3195). */
    scene('kontrolista', async (/** @type {any} */ t) => {
      const ds = await s.house(); await s.mode('kontrollera', ds); const every = await s.until(() => q('[data-checks-every]'), 'Alla kontroller', 20000); await wait(2500); if (!every.open) every.querySelector('summary').click(); await wait(600);
      const pane = () => { let e = q('[data-checks-every]'); while (e && !(/auto|scroll/.test(getComputedStyle(e).overflowY) && e.clientHeight)) e = e.parentElement; return e; };
      const group = (/** @type {string} */ g) => q(`[data-check-group="${g}"] [data-part="main"]`); const WANT = [['clash', 'model', 'krock'], ['rooms', 'model', 'rum'], ['compare', 'versions', 'jämför'], ['naming', 'names', 'namnr'], ['engine-compare', 'versions', 'motor'], ['plan-remarks', 'site', 'anm']];
      const measure = () => {
        const box = pane(); const high = box.clientHeight; const out = /** @type {any} */ ({ width: innerWidth, height: high, windows: Math.round(100 * box.scrollHeight / high) / 100, words: (q('[data-checks-every]').innerText.match(/[\p{L}\p{N}][\p{L}\p{N}\-.,:/%²³]*/gu) || []).length, inSight: C.count().words, checks: {} });
        /** Scrolls until the thing is in sight, as little as is needed, and gives how many windows that was. */
        const far = (/** @type {any} */ el) => { const r = el.getBoundingClientRect(); const b = box.getBoundingClientRect(); const d = r.bottom > b.top + high ? r.bottom - b.top - high : r.top < b.top ? r.top - b.top : 0; box.scrollTop += d; return Math.round(100 * Math.abs(d) / high) / 100; };
        for (const [id, g, word] of WANT) {
          const row = () => q(`[data-check-row="${id}"]`); box.scrollTop = 0; const x = /** @type {any} */ ({}); out.checks[id] = x;
          if (row()) x.list = { presses: 1, windows: far(row()) }; else { const head = far(group(g)); group(g).click(); x.list = { presses: 2, windows: Math.round(100 * (head + far(row()))) / 100 }; group(g).click(); }
          const field = q('[data-find-field]'); if (!field) continue;
          box.scrollTop = 0; const at = far(field); const put = (/** @type {string} */ v) => { field.control.value = v; field.control.dispatchEvent(new Event('input', { bubbles: true })); };
          put(word); x.field = { presses: 2, typed: word.length, windows: Math.round(100 * (at + (row() ? far(row()) : 99))) / 100, hits: all('[data-check-row]').length }; put('');
        }
        box.scrollTop = 0; return out;
      };
      const shot = async (/** @type {string} */ label, /** @type {any} */ o = {}) => { const sizes = /** @type {any} */ ({}); await s.shot(label, { show: o.show, before: () => { if (!o.plain) sizes[innerWidth] = measure(); } }); if (!o.plain) t.add({ state: label, sizes }); };
      const show = '[data-checks-every]'; await shot('vikt', { show });
      await D.require('data/ifc-validation').record(ds.id, 'native', { state: 'warn', count: 2 }); await wait(900); await shot('fynd', { show });
      const field = q('[data-find-field]'); if (!field) return; const put = async (/** @type {string} */ v) => { field.control.value = v; field.control.dispatchEvent(new Event('input', { bubbles: true })); await wait(300); };
      await put('krock'); await shot('sok', { show, plain: true }); await put('altan'); await shot('inga', { show, plain: true });
    }, { widths: [390] });
    scene('analys', async (/** @type {any} */ t) => {
      await s.mode('analysera', await s.table()); await walk(t, 'analysera/tabell'); await s.mode('analysera', await s.house()); await wait(2000); await walk(t, 'analysera/modell');
      await s.mode('analysera', await map()); await walk(t, 'analysera/ytor');
    });
    scene('diagram', async (/** @type {any} */ t) => {
      const dialog = async () => { s.press(await s.until(() => q('[data-course="new-chart"]'), 'Nytt diagram', 8000)); await s.until(() => q('dialog[open] [data-kind]'), 'the kinds', 8000); await wait(900); };
      for (const [what, make] of /** @type {any[]} */ ([['tabell', () => s.table()], ['modell', () => s.house()], ['ytor', map]])) {
        const ds = await make(); await s.mode('visualisera', ds); await dialog(); await t.note('visualisera/' + what + '/nytt', { pic: true }); const kinds = all('dialog[open] [data-kind]').filter((e) => !e.disabled).map((e) => e.getAttribute('data-kind')); const shut = () => { const d = q('dialog[open]'); if (d) { const b = /** @type {any} */ (Array.from(d.querySelectorAll('.dm-dialog-actions button'))[0]); if (b) b.click(); } };
        shut(); await wait(300);
        for (const k of kinds.filter((x) => what === 'tabell' || (what === 'modell' ? x === 'model' : x === 'map'))) await t.tryIt(k, async () => {
          D.shell.store.set({ selectedId: ds.id }); await dialog(); q(`dialog[open] [data-kind="${k}"]`).click(); await wait(2600); await t.note('visualisera/' + what + '/' + k, { pic: true }); shut(); await wait(200);
          const g = q('[data-viz-gallery]'); if (g) { g.click(); await wait(500); const d = q('dialog[open]'); if (d) { const b = Array.from(d.querySelectorAll('.dm-dialog-actions button')).pop(); if (b) /** @type {any} */ (b).click(); await wait(400); } }
        });
      }
    });
    scene('export', async (/** @type {any} */ t) => {
      for (const [what, make] of /** @type {any[]} */ ([['tabell', () => s.table()], ['modell', () => s.house()], ['plan', () => s.plan()]])) {
        await s.mode('exportera', await make()); await wait(1200); const pick = () => all('.dm-center dm-select').find((x) => (x.options || []).some((/** @type {any} */ o) => o.value === 'csv' || o.value === 'model-storeys')); const ids = pick() ? pick().options.flatMap((/** @type {any} */ o) => (o.options ? o.options : [o])).map((/** @type {any} */ o) => o.value) : [];
        for (const id of ids) await t.tryIt(id, async () => { const p = pick(); p.value = id; p.dispatchEvent(new Event('change', { bubbles: true })); await wait(800); await t.note('exportera/' + what + '/' + id, { menus: false }); });
        await walk(t, 'exportera/' + what, { pic: what === 'tabell' });
      }
    });
    scene('dela', async (/** @type {any} */ t) => { await s.mode('dela', await s.table()); await walk(t, 'dela/tabell', { pic: true }); await s.mode('dela', await s.house()); await wait(1200); await walk(t, 'dela/modell'); });
    scene('soka', async (/** @type {any} */ t) => { await s.mode('soka', await s.table()); await walk(t, 'soka/tabell', { pic: true }); });
    const WORDS = D.require('tests/fixtures/palette-words').WORDS.map((/** @type {string[]} */ x) => x[0]);
    const palette = async (/** @type {any} */ t, /** @type {string} */ state) => {
      await D.shell.palette.open(); const field = await s.until(() => q('.dm-palette-input'), 'the palette', 8000); await wait(500); const rows = () => all('.dm-palette-item').map((e) => ({ n: C.sq((e.querySelector('.dm-list-main') || e).innerText), g: C.sq((e.querySelector('.dm-palette-group') || {}).textContent), off: e.getAttribute('aria-disabled') === 'true' || undefined })); const more = () => Number((q('[data-palette-more]') || { getAttribute: () => 0 }).getAttribute('data-palette-more')) || 0;
      const answers = /** @type {any} */ ({ '': { n: rows().length + more(), rows: rows() } });
      for (const w of WORDS) { field.value = w; field.dispatchEvent(new Event('input', { bubbles: true })); await wait(20); const r = rows(); answers[w] = { n: r.length + more(), rows: r.slice(0, 6) }; }
      t.add({ state: 'palett/' + state, answers });
      // Every command as the ranking reads it, in the three languages.
      const i18n = D.require('ui/i18n'); const lang = i18n.language();
      for (const code of ['sv', 'en', 'de']) { await i18n.loadLanguage(code); i18n.setLanguage(code, { persist: false }); t.add({ state: `kommandon/${state}/${code}`, commands: (await D.shell.palette.collect()).map((/** @type {any} */ c) => [c.id, c.label, c.lead || '', c.words || [], [c.hint || ''].concat(c.keywords || []).join(' '), c.off ? 1 : 0, c.place === undefined ? 99 : c.place, c.group || '']) }); }
      i18n.setLanguage(lang, { persist: false }); field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(300); await t.flush();
    };
    scene('topp', async (/** @type {any} */ t) => {
      const menus = async (/** @type {string} */ label) => { const o = /** @type {any} */ ({ state: 'topp/' + label, bar: [] }); for (const b of all('.dm-topbar button').filter(C.vis)) { const it = /** @type {any} */ ({ n: C.nameOf(b), tip: b.getAttribute('data-tip') || (b.closest('[data-tip]') || b).getAttribute('data-tip'), k: C.kindOf(b) }); if (b.matches('.dm-tb-activity, .dm-tb-notices') || b.closest('dm-menu-button')) it.menu = await C.menu(b); o.bar.push(it); } t.add(o); };
      await s.mode('inhamta'); await menus('tom'); await palette(t, 'tom'); const table = await s.table(); await s.mode('bearbeta', table); await palette(t, 'tabell'); const house = await s.house(); await s.mode('bearbeta', house); await wait(2500); await palette(t, 'modell'); await s.mode('rita', house); await wait(1500); await palette(t, 'modell-rita');
      await D.shell.palette.open(); await wait(600); await s.shot('palett'); const f = q('.dm-palette-input'); f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(200);
      await D.shell.showHelp(); await wait(1500); await t.note('hjalpen', { pic: true, menus: false }); for (const d of all('dialog[open]')) { const b = d.querySelector('.dm-dialog-close, [aria-label="Stäng"]'); if (b) (b.querySelector('button') || b).click(); } await wait(300);
      await D.require('platform/tier').set(3); await wait(800); await menus('niva-3'); await D.shell.openAssistant(); await wait(1500); await t.note('assistenten', { pic: true });
    });
    scene('element', async (/** @type {any} */ t) => {
      const text = D.require('tests/fixtures/drawing-house').ifcText({}); const ds = await s.model(text, 'Kvarnen A-modell'); const wall = s.ids(text, 'IFCWALL')[0]; const door = s.ids(text, 'IFCDOOR')[0];
      const find = async (/** @type {string} */ state) => { // people's words in the menus with a search field
        for (const b of all('.dm-toolrow dm-menu-button, .dm-center dm-menu-button, .dm-toolrow [aria-haspopup]').filter(C.vis)) { const e = b.querySelector('button') || b; e.click(); await wait(250); const m = all('.dm-menu').pop(); const field = m && m.querySelector('.dm-menu-find'); if (field) { const a = /** @type {any} */ ({}); for (const w of WORDS) { field.value = w; field.dispatchEvent(new Event('input', { bubbles: true })); await wait(10); const r = Array.from(m.querySelectorAll('.dm-menu-item')).filter((/** @type {any} */ x) => !x.hidden).map((/** @type {any} */ x) => C.sq(x.querySelector('.dm-menu-label').textContent)); a[w] = { n: r.length, rows: r.slice(0, 5) }; } t.add({ state: 'menysok/' + state + '/' + C.nameOf(e), answers: a }); } if (m) { document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(80); } }
      };
      await s.open(ds, [wall]); await t.note('bearbeta/vagg', { pic: true }); if (door) { await s.open(ds, [door]); await t.note('bearbeta/dorr', { pic: true }); } await find('bearbeta');
      await s.draw(ds, [wall]); await t.note('rita/vagg', { pic: true }); await find('rita');
      await t.tryIt('rita/2d', async () => { const b = all('.dm-center [role="tab"], .dm-center .dm-view-head button').find((e) => /^2D/.test(C.sq(e.textContent))); b.click(); await wait(2500); await t.note('rita/2d', { pic: true }); });
      for (const id of ['wall', 'door', 'slab', 'roof', 'space', 'stair']) await t.tryIt('rita/verktyg/' + id, async () => { await s.menu('build', id); await wait(900); await t.note('rita/verktyg/' + id, { pic: id === 'wall' || id === 'roof', menus: false }); });
    }, { widths: [390] });
    // Lägg till and Ändra in Rita as they were, with the explanations under the names, and with the names alone (P-3196, B-444), and how far one scrolls in each.
    for (const [scene2, group, ids] of /** @type {Array<[string, string, string[]]>} */ ([['meny-namn', 'build', ['wall', 'door', 'window', 'slab', 'roof', 'space', 'alignment', 'terrain']], ['meny-andra', 'modify', ['move', 'copy', 'flip', 'totype', 'phases', 'delete']]])) scenes.SCENES.push({ name: scene2, widths: [390], async run() {
      await D.require('platform/tier').set(2); await s.app(); await s.draw(await s.model(D.require('tests/fixtures/drawing-house').ifcText({}), 'Kvarnen A-modell')); await wait(1500); const got = /** @type {Record<string, any>} */ ({});
      const shut = () => { const m = D.require('ui/menu').current(); if (m) m.close(false); };
      for (const form of group === 'build' ? ['fore', 'efter', 'mark', 'tips'] : ['fore', 'efter', 'tips']) {
        await s.shot(form, { before: async () => {
          D.require('ui/tooltip').hide(); shut(); await wait(300); const b = q(`.dm-toolrow [data-model-tools-group="${group}"]`); const items = b.items; b.toggleAttribute('names-only', group === 'build' || form !== 'fore'); const tabs = b.tabs; if (form === 'fore') b.tabs = null; const press = b.querySelector('button');
          // In the narrow windows a finger opens it, as on a phone, and no tip comes by itself; `tips` shows the one of the item held.
          if (innerWidth < 1100) for (const type of ['pointerdown', 'pointerup']) press.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch', isPrimary: true, pointerId: 5, clientX: 5, clientY: 5 }));
          // Ta bort stood last, under a heading of its own.
          if (form === 'fore' && group === 'modify') b.items = () => { const l = items(); const d = l.find((/** @type {any} */ x) => x.id === 'delete'); return l.filter((/** @type {any} */ x) => x !== d).concat({ id: 'section:delete', separator: true, label: d.label }, Object.assign({}, d, { apart: false })); };
          press.click(); await wait(400); if (form === 'mark') { q('.dm-menu [data-menu-tab="land"]').click(); await wait(200); } const m = got[form + ' ' + innerWidth] = C.longMenu(ids); if (form === 'tips') m.over = C.tipsOver(); b.items = items; b.tabs = tabs;
          if (form === 'tips') { const x = q(`.dm-menu [data-menu-item="${ids[2]}"]`); x.scrollIntoView({ block: 'nearest' }); D.require('ui/tooltip').show(x); }
        } }); D.require('ui/tooltip').hide(); shut();
      }
      const rows = Object.entries(got).map(([k, m]) => `<tr>${[k, m && m.items, m && m.columns, m && m.windows, m && m.words, m && m.seen].concat(m ? m.turns.map((/** @type {any[]} */ x) => x[1]) : []).concat(m && m.over ? Object.values(m.over) : []).map((x) => `<td>${x}</td>`).join('')}</tr>`).join('');
      await s.page('matt', `<!doctype html><meta charset="utf-8"><title>${group}</title><style>td,th{border:1px solid #999;padding:4px 8px;font:14px sans-serif}</style><table><tr>${['form width', 'items', 'columns', 'windows', 'words', 'words seen'].concat(ids.map((x) => 'windows down to ' + x), ['tips', 'over the field', 'over its row', 'over other rows', 'outside', 'narrowest']).map((x) => `<th>${x}</th>`).join('')}</tr>${rows}</table>`, 'true');
    } });
    // Everything in Rita's tool row, where it stands and how wide, with nothing chosen, a wall chosen and a tool in the hand, and what Fler alternativ holds (P-3246).
    scenes.SCENES.push({ name: 'rad-rita', widths: [390], async run() {
      await D.require('platform/tier').set(2); await s.app(); const text = D.require('tests/fixtures/drawing-house').ifcText({}); const ds = await s.model(text, 'Kvarnen A-modell'); const got = /** @type {any[][]} */ ([]);
      const read = (/** @type {string} */ state) => {
        const bar = q('.dm-toolrow'); const at = `${state} ${innerWidth}`; const r0 = bar.getBoundingClientRect(); got.push([at, 'RADEN', '', Math.round(r0.left), Math.round(r0.width), Math.round(r0.height), '']);
        const shown = Array.from(bar.querySelectorAll('dm-button, dm-menu-button, button, [data-toolrow-grip]')).filter((e) => C.vis(e) && !(e.tagName === 'BUTTON' && e.parentElement && e.parentElement.closest('dm-button, dm-menu-button')));
        for (const e of /** @type {any[]} */ (shown)) { const r = e.getBoundingClientRect(); const items = typeof e.items === 'function' ? e.items().filter(Boolean) : null; const b = e.querySelector('button') || e; got.push([at, C.nameOf(b), e.getAttribute('data-tip') || b.getAttribute('data-tip') || '', Math.round(r.left), Math.round(r.width), Math.round(r.height), items ? items.filter((/** @type {any} */ x) => !x.separator).map((/** @type {any} */ x) => x.label).join(', ') : '']); }
      };
      const pick = async (/** @type {string} */ to) => { const b = all('.dm-center [role="tab"], .dm-center .dm-view-head button').find((e) => new RegExp('^' + to + '$').test(C.sq(e.textContent))); if (b) b.click(); await wait(2200); };
      await s.draw(ds); await wait(1500); await s.shot('3d', { before: async () => { await wait(500); read('3D'); } }); await s.shot('vy', { before: async () => { const m = D.require('ui/menu').current(); if (m) m.close(false); await wait(500); const b = Array.from(document.querySelectorAll('.dm-toolrow [data-view-tool="viewMenu"], .dm-toolrow [data-view-bar-more]')).find(C.vis); if (b) { b.querySelector('button').click(); await wait(300); } } }); { const m = D.require('ui/menu').current(); if (m) m.close(false); } await pick('2D'); await s.shot('2d', { before: async () => { await wait(500); read('2D'); } });
      await s.menu('build', 'wall'); await wait(900); await s.shot('verktyg', { before: async () => { await wait(500); read('2D, Vägg i handen'); } });
      await s.draw(ds, [s.ids(text, 'IFCWALL')[0]]); await wait(1500); await s.shot('vald', { before: async () => { await wait(500); read('en vägg vald'); } });
      const T = D.require('platform/text'); await s.page('matt', `<!doctype html><meta charset="utf-8"><title>Raden</title><style>td,th{border:1px solid #999;padding:2px 6px;font:12px sans-serif}</style><table><tr>${['läge', 'namn', 'tips', 'x', 'bredd', 'höjd', 'innehåll'].map((x) => `<th>${x}</th>`).join('')}</tr>${got.map((r) => `<tr>${r.map((x) => `<td>${T.escapeHtml(String(x))}</td>`).join('')}</tr>`).join('')}</table>`, 'true');
    } });
    // The same with a finger (F878 a): the row of what is chosen or in hand.
    scenes.SCENES.push({ name: 'rad-finger', finger: true, async run() {
      await D.require('platform/tier').set(2); await s.app(); const text = D.require('tests/fixtures/drawing-house').ifcText({}); const ds = await s.model(text, 'Kvarnen A-modell'); const got = /** @type {any[][]} */ ([]);
      const read = (/** @type {string} */ state, where = '.dm-toolrow') => {
        if (!q(where) || !C.vis(q(where))) return; const bar = q(where); const at = `${state} ${innerWidth}`; const r0 = bar.getBoundingClientRect(); got.push([at, 'RADEN', '', Math.round(r0.left), Math.round(r0.width), Math.round(r0.height), '']);
        const shown = Array.from(bar.querySelectorAll('dm-button, dm-menu-button, button, [data-toolrow-grip]')).filter((e) => C.vis(e) && !(e.tagName === 'BUTTON' && e.parentElement && e.parentElement.closest('dm-button, dm-menu-button')));
        for (const e of /** @type {any[]} */ (shown)) { const r = e.getBoundingClientRect(); const items = typeof e.items === 'function' ? e.items().filter(Boolean) : null; const b = e.querySelector('button') || e; got.push([at, C.nameOf(b), e.getAttribute('data-tip') || b.getAttribute('data-tip') || '', Math.round(r.left), Math.round(r.width), Math.round(r.height), items ? items.filter((/** @type {any} */ x) => !x.separator).map((/** @type {any} */ x) => x.label).join(', ') : '']); }
      };
      const pick = async (/** @type {string} */ to) => { const b = all('.dm-center [role="tab"], .dm-center .dm-view-head button').find((e) => new RegExp('^' + to + '$').test(C.sq(e.textContent))); if (b) b.click(); await wait(2200); };
      await s.draw(ds); await wait(1500); await s.shot('3d', { before: async () => { await wait(500); read('3D'); } }); await s.shot('vy', { before: async () => { const m = D.require('ui/menu').current(); if (m) m.close(false); await wait(500); const b = Array.from(document.querySelectorAll('.dm-toolrow [data-view-tool="viewMenu"], .dm-toolrow [data-view-bar-more]')).find(C.vis); if (b) { b.querySelector('button').click(); await wait(300); } } }); { const m = D.require('ui/menu').current(); if (m) m.close(false); } await pick('2D'); await s.shot('2d', { before: async () => { await wait(500); read('2D'); } });
      await s.menu('build', 'wall'); await wait(900); await s.shot('verktyg', { before: async () => { await wait(500); read('2D, Vägg i handen'); read('2D, Vägg i handen, egna raden', '.dm-near-row'); } });
      // The first point set with a made finger: the way out, what to do next and Klar in one row.
      const take = Element.prototype.setPointerCapture; Element.prototype.setPointerCapture = function (id) { try { take.call(this, id); } catch (_e) { /* a made pointer */ } };
      try {
        await s.shot('forsta', { before: async () => {
          await wait(500); if (!q('.dm-near-row [data-model-tools-finish]')) {
            const plan = q('[data-model-plan] .dm-model-plan-map'); const px = plan._dmStorey.pixelOf([2, 3.4]); const r = plan.getBoundingClientRect(); const at = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + px[0], clientY: r.top + px[1] }; const el = document.elementFromPoint(at.clientX, at.clientY) || plan;
            for (const type of ['pointerdown', 'pointerup']) el.dispatchEvent(new PointerEvent(type, Object.assign({ pointerId: 321, pointerType: 'touch', isPrimary: true, button: 0, buttons: type === 'pointerdown' ? 1 : 0 }, at)));
            el.dispatchEvent(new MouseEvent('click', Object.assign({ detail: 1 }, at))); await wait(600);
          } } });
      } finally { Element.prototype.setPointerCapture = take; }
      await s.draw(ds, [s.ids(text, 'IFCWALL')[0]]); await wait(1500); await s.shot('vald', { before: async () => { await wait(500); read('en vägg vald'); read('en vägg vald, egna raden', '.dm-near-row'); } });
      const T = D.require('platform/text'); await s.page('matt', `<!doctype html><meta charset="utf-8"><title>Raden</title><style>td,th{border:1px solid #999;padding:2px 6px;font:12px sans-serif}</style><table><tr>${['läge', 'namn', 'tips', 'x', 'bredd', 'höjd', 'innehåll'].map((x) => `<th>${x}</th>`).join('')}</tr>${got.map((r) => `<tr>${r.map((x) => `<td>${T.escapeHtml(String(x))}</td>`).join('')}</tr>`).join('')}</table>`, 'true');
    } });
    // The sight of a finger held still with a tool in hand, in 3D and on the plan (F879 a, G1), and the plan map's menu (G2). The finger is put down anew for each picture.
    scenes.SCENES.push({ name: 'finger-sikte', finger: true, async run() {
      const fingers = D.require('tests/fingers'); const back = fingers.loose(); /** @type {any} */ let held = null; const free = async () => { if (held) await held.cancel(); held = null; };
      const pick = async (/** @type {string} */ to) => { const b = all('.dm-center [role="tab"], .dm-center .dm-view-head button').find((e) => new RegExp('^' + to + '$').test(C.sq(e.textContent))); if (b) b.click(); await wait(2200); };
      try {
        await D.require('platform/tier').set(2); await s.app(); const ds = await s.model(D.require('tests/fixtures/drawing-house').ifcText({}), 'Kvarnen A-modell'); await s.draw(ds); await wait(1500); await s.menu('build', 'wall'); await wait(900);
        await s.shot('3d', { before: async () => { await free(); await wait(500); const r = q('.dm-model-canvas').getBoundingClientRect(); const line = q('.dm-model-hint'); const foot = line && C.vis(line) ? Math.min(r.bottom, line.getBoundingClientRect().top) : r.bottom; held = await fingers.hold([r.left + r.width * 0.5, foot - 24], 700); } }); await free(); await pick('2D');
        const plan = () => q('[data-model-plan] .dm-model-plan-map'); const at = (/** @type {number[]} */ p) => { const px = plan()._dmStorey.pixelOf(p); const r = plan().getBoundingClientRect(); return [r.left + px[0], r.top + px[1] + 64]; };
        await fingers.tap([at([2, 3.4])[0], at([2, 3.4])[1] - 64]); // Another theme draws the plan anew, and the finger must be put on the new one.
        await s.shot('2d', { before: async () => { await free(); await wait(2500); held = await fingers.hold(at([4.4, 3.4]), 700); } });
        await s.shot('2d-avbryt', { before: async () => { await free(); await wait(2500); const p = at([4.4, 3.4]); held = await fingers.hold(p, 700); await held.to([plan().getBoundingClientRect().left + 1, p[1]]); } }); await free();
        const made = await s.plan(); await s.mode('bearbeta', made); await wait(1500);
        await s.shot('karta-meny', { before: async () => { document.querySelectorAll('.dm-menu').forEach((m) => m.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))); document.querySelectorAll('.dm-toasts button').forEach((b) => b.click()); await wait(700); const m = q('.dm-plan-view'); m._dmPlan.map.renderSync(); const px = m._dmPlan.map.getPixelFromCoordinate(m._dmPlan.toMap([15.215, 59.28])); const r = m.querySelector('.ol-viewport').getBoundingClientRect(); const x = await fingers.hold([r.left + px[0], r.top + px[1]], 700); await x.up(); await wait(300); } });
      } finally { await free(); back(); }
    } });
    scene('kolumn', async (/** @type {any} */ t) => {
      await s.mode('bearbeta', await s.table()); await wait(900); const th = all('.dm-center [role="columnheader"], .dm-center th').filter(C.vis)[3]; th.click(); await wait(900); await t.note('bearbeta/kolumn', { pic: true });
      const cell = all('.dm-center td, .dm-center [role="gridcell"]').filter(C.vis)[4]; if (cell) { cell.click(); await wait(500); await t.note('bearbeta/ruta', { pic: true }); cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 500, clientY: 400 })); await wait(300); const m = q('.dm-menu'); t.add({ state: 'bearbeta/ruta/hogerklick', menu: m ? Array.from(m.querySelectorAll('.dm-menu-item')).map((x) => C.sq(x.textContent)) : null }); }
    });
    scene('mobil', async (/** @type {any} */ t) => {
      const box = document.createElement('div'); box.id = 'karta-mobil'; box.style.cssText = 'position:fixed;inset:0;background:var(--dm-bg);overflow:auto;z-index:9000'; document.body.append(box); await D.require('mobile/app').start(box, { hash: '' }); await wait(900); await t.note('mobil/start', { root: '#karta-mobil', pic: true }); t.add({ state: 'mobil/text', text: C.sq(box.innerText) });
    }, { widths: [390] });
    return {};
  });
})();
