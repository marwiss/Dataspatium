// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Many sheets in one go (P-2841): a drawing per storey, per room or per wall of every room (the interior elevations), with the settings
 * they share, named by a pattern and laid several on a sheet. Pure: it gets the storeys and the rooms (viz/model-sheets interiorsOf)
 * and answers the sheets, and what it left out. The names take {storey}, {room}, {side}, {detail} (the place on the sheet, 1, 2 …) and
 * {n} (the sheet's number, {nnn} for 001).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/sheet-sets', ['data/model-drawings'], (drawings) => {
    const OF = ['storeys', 'rooms', 'walls']; const SIDES = ['n', 'e', 's', 'w'];
    /** The most sheets one command makes, and how much of what is around a room its own plan shows (m). */
    const MOST = 500; const AROUND = 0.5;
    const low = (v) => String(v || '').trim().toLowerCase();
    const say = (k, p) => D.t('commands.sheet.' + k, p);
    /** Those asked for by name; one that is not there is an error. @param {any[]} list @param {string[]|null|undefined} names @param {(x: any) => string} nameOf @param {string} key */
    function chosen(list, names, nameOf, key) {
      if (!names || !names.length) return list; const want = new Set(names.map(low)); const have = new Set(list.map((x) => low(nameOf(x)))); const no = names.find((n) => !have.has(low(n)));
      if (no) throw new Error(say(key, { name: no, list: Array.from(new Set(list.map(nameOf))).slice(0, 40).join(', ') || '–' })); return list.filter((x) => want.has(low(nameOf(x))));
    }
    /**
     * @param {{of: string, settings: any, storeys?: string[]|null, rooms?: string[]|null, sides?: string[]|null, per_sheet?: number|null, name?: string|null, start: number}} a
     * @param {{storeys: string[], rooms: any[]}} model @returns {{sheets: any[], views: number, rooms: number, left_out: string[]}}
     */
    function plan(a, model) {
      const own = Object.assign({}, a.settings); const storeys = chosen(model.storeys, a.storeys, (x) => x, 'err.storey'); const left = /** @type {string[]} */ ([]);
      /** The model's name of a room's storey: written with the building where two have the same. */
      const storeyOf = (r) => model.storeys.find((s) => low(s) === low(r.storey)) || model.storeys.find((s) => low(s).endsWith('/' + low(r.storey))) || '';
      const rooms = a.of === 'storeys' ? [] : chosen(model.rooms.filter((r) => !a.storeys || !a.storeys.length || storeys.includes(storeyOf(r))), a.rooms, (r) => r.name, 'err.room');
      /** Groups of views that share sheets: a room's walls never lie with another room's. @type {Array<Array<{drawing: any, words: Record<string, string>}>>} */ const groups = [];
      if (a.of === 'storeys') groups.push(storeys.map((s) => ({ drawing: Object.assign({ kind: 'plan' }, own, { storey: s }), words: { storey: s } })));
      else if (a.of === 'rooms') {
        const list = []; for (const r of rooms) { const s = storeyOf(r); if (!s) { left.push(say('left.storey', { name: r.name })); continue; } const b = r.box; const crop = [b[0] - AROUND, b[1] - AROUND, b[2] + AROUND, b[3] + AROUND].map((v) => Math.round(v * 1000) / 1000); list.push({ drawing: Object.assign({ kind: 'plan' }, own, { storey: s, crop }), words: { storey: s, room: r.name } }); }
        groups.push(list);
      } else {
        for (const r of rooms) {
          const walls = r.walls.filter((w) => !a.sides || !a.sides.length || a.sides.includes(w.compass)); if (!walls.length) { left.push(say('left.walls', { name: r.name })); continue; }
          groups.push(walls.map((w) => ({ drawing: Object.assign({}, own, JSON.parse(JSON.stringify(w.drawing)), { kind: 'section' }), words: { storey: r.storey, room: r.name, side: w.name } })));
        }
      }
      const each = Math.min(drawings.MOST_ALSO + 1, a.per_sheet || (a.of === 'walls' ? drawings.MOST_ALSO + 1 : 1)); const sheets = []; let views = 0;
      for (const list of groups) for (let i = 0; i < list.length; i += each) {
        const n = a.start + sheets.length;
        const all = list.slice(i, i + each).map((v, k) => {
          const text = a.name ? a.name.replace(/\{(storey|room|side|detail|n+)\}/g, (_m, key) => (/^n+$/.test(key) ? String(n).padStart(key.length, '0') : key === 'detail' ? String(k + 1) : v.words[key] || '')).replace(/\s+/g, ' ').trim() : '';
          // A wall's name is printed on its sheet as well; the other drawings print their storey, and their name stands in the lists and in the PDF.
          return Object.assign({}, v.drawing, text ? Object.assign({ name: text }, v.drawing.interior ? { interior: Object.assign({}, v.drawing.interior, { name: text }) } : {}) : {});
        });
        const [first, ...rest] = all; for (const x of rest) for (const k of drawings.OF_SHEET) delete x[k];
        sheets.push(rest.length ? Object.assign(first, { also: rest }) : first); views += all.length;
        if (sheets.length > MOST) throw new Error(say('err.many', { n: MOST }));
      }
      return { sheets, views, rooms: a.of === 'walls' ? groups.length : rooms.length, left_out: left };
    }
    return { OF, SIDES, MOST, plan };
  });
})();
