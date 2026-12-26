// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Every setting a model's sheet has (data/model-drawings), as a table for programs (P-2838): what it is called, how its value is
 * written and which kinds of drawing have it; the words are the texts `sheetset.<name>`. data/model-drawings passes over what it
 * cannot take, as a received file needs; a command must not, so `lost` names what was asked for and not taken. A setting the drawings
 * get and this table lacks stops tools/check_ways.py.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/sheet-settings', ['data/model-drawings'], (drawings) => {
    const one = (list) => list.map((v) => JSON.stringify(v)).join(' | '); const M = 'number (m)'; const DRAWN = ['plan', 'ceiling', 'section', 'elevation']; const FLAT = ['plan', 'ceiling'];
    /** A selection as IDS writes its facets, and the app's own schedules, which a sheet can name. */
    const FACET = '[{"entity": {"name": "IFCDOOR"}}, {"property": {"propertySet": "Pset_DoorCommon", "baseName": "IsExternal", "value": "TRUE"}}]'; const READY = Object.keys(D.require('analysis/schedule').TEMPLATES);
    /** name → [how the value is written, the kinds that have it (null for all), what it is when it is left out] @type {Record<string, [string, string[]|null, any?]>} */
    const SETTINGS = {
      kind: [one(drawings.KINDS), null], name: ['text', DRAWN], storey: ['text', FLAT], cut: ['number (m), 0.1 to 20', FLAT], depth: ['number (m), 0 to 1000', ['plan', 'ceiling', 'section']], above: ['number (m), 0 to 100', ['plan']],
      id: ['text, up to 8', ['section']], axis: ['"x" | "y"', ['section'], 'y'], at: [M, ['section']], line: ['[[x, y], [x, y]] (m)', ['section']], flip: ['true | false', ['section'], false], side: [one(drawings.SIDES), ['elevation'], '-y'],
      turn: ['"building" | degrees, -45 to 45', DRAWN, 0], paper: [one(drawings.PAPERS), null, 'A3'], orientation: ['"landscape" | "portrait"', DRAWN, 'landscape'], scale: ['50 for 1:50', DRAWN], crop: ['[u0, v0, u1, v1] (m), null for an open side', DRAWN], detail: ['text, up to 8; needs crop', DRAWN],
      text: ['mm, 1 to 20', DRAWN], notes: ['[{"text": text, "at": [x, y], "to": [x, y]}]', DRAWN], signs: ['[{"kind": ' + one(drawings.SIGNS) + ', "points": [[x, y], …], "text": text, "revision": text}]', DRAWN], tags: ['[{"cls": "IFCWALL", "paths": ["Name", "Pset_WallCommon.FireRating"], "only": [GlobalId]}]', DRAWN],
      labels: ['a path, such as "Tag"', ['plan']], keynotes: [one(drawings.KEYNOTES), DRAWN], legend: ['true | false', DRAWN, false], measures: [one(drawings.MEASURES), FLAT, 'walls'], colours: [one(drawings.COLOURS), ['plan']], styles: ['"app"', DRAWN], look: ['{"cut", "open", "seen": mm, "ink": "#rrggbb", "fill": ' + one(drawings.LOOK_FILLS) + ', "fillColor": "#rrggbb", "angles": [degrees], "spacing", "hatch": mm, "wide": 0.5 to 1, "italic": true, "from": text}', DRAWN], hidden: ['"dashed"', ['section', 'elevation']], grid: ['true | false', DRAWN, true],
      services: [`{"show": ${one(drawings.SERVICES.show)}, "lines": ${one(drawings.SERVICES.lines)}, "say": [${one(drawings.SERVICES.say)}], "flow": true | false}`, ['plan']], linked: ['{dataset id: "full" | "grey"}', DRAWN], phase: [one(drawings.PHASES), DRAWN, ''], phases: ['[text]', DRAWN], include: [FACET, DRAWN],
      document: ['text', null], revisions: ['{"rows": [{"revision": text, "date": "YYYY-MM-DD", "text": text, "status": ' + one(drawings.DOCUMENT_STATUSES) + '}]}', DRAWN], qr: ['true | false', null, false], sets: ['[text]', null],
      also: ['[a drawing as this, or {"kind": "view3d", "from": ' + one(drawings.CORNERS) + '}, or {"kind": "map", "scale": ' + one(drawings.MAP_SCALES) + '}]', DRAWN], slot: ['number from 0', DRAWN, 0],
      schedule: [`${one(READY)} | {"name": text, "applicability": ${FACET}, "columns": [{"path": "Tag", "Name": text}, {"path": "Pset_DoorCommon.FireRating"}]}`, ['schedule']], tasks: ['{"id": GlobalId, "name": text}', ['schedule']], diagram: [`{"form": ${one(drawings.DIAGRAM.form)}, "show": ${one(drawings.DIAGRAM.show)}, "system": text}`, ['schedule']],
      profile: ['{"line": GlobalId, "name": text, "from": m, "to": m, "scale": number, "ratio": number, "pipes": true}', ['schedule']],
      interior: ['{"name": text, "height": [z0, z1]}; needs line', ['section']], across: ['{"line": text, "station": text, "point": [x, y, z]}; needs line', ['section']], along: ['{"line": GlobalId, "name": text, "from": m, "to": m, "n": number, "of": number, "top": m}', ['plan']],
    };
    /** Kept by the app itself: the GlobalId of the drawing the model has. */
    const OWN = ['ifc'];
    /** The settings of a kind in words. @param {string} [kind] @returns {Array<{setting: string, value: string, kinds: string[], without: any, about: string}>} */
    const list = (kind) => Object.entries(SETTINGS).filter(([, x]) => !kind || !x[1] || x[1].includes(kind)).map(([setting, [value, kinds, without]]) => ({ setting, value, kinds: kinds || drawings.KINDS, without: without === undefined ? null : without, about: D.t('sheetset.' + setting) }));

    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b); const isList = (v) => Array.isArray(v) || (v && Array.isArray(v.rows));
    const length = (v) => (Array.isArray(v) ? v : v.rows).length;
    /** Whether two words are the same, however they were written; a path is kept in a form of its own (data/model-drawings throws on a wrong one). */
    const alike = (a, b) => same(a, b) || String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
    /** The words in a list's entries that were cut or passed over: a note's text, a sign's, a revision's. */
    const cut = (asked, got) => asked.findIndex((x, i) => x && typeof x === 'object' && ['text', 'revision', 'status', 'kind'].some((k) => typeof x[k] === 'string' && x[k].trim() && !alike(x[k], got[i][k] === undefined ? '' : got[i][k])));
    /**
     * The first setting asked for that the sheet did not take, or took as something else; '' when all are there.
     * @param {any} asked what was asked for @param {any} got the drawing as data/model-drawings keeps it @returns {string}
     */
    function lost(asked, got) {
      for (const [key, v] of Object.entries(asked)) {
        if (v === null || v === undefined || (key === 'kind' && alike(v, got.kind))) continue;
        const known = SETTINGS[key]; const now = got[key]; if (!known || (known[1] && !known[1].includes(got.kind))) return key;
        if (now === undefined) { if ((known[2] !== undefined && alike(known[2], v)) || (isList(v) && !length(v))) continue; return key; }
        if (isList(v)) {
          if (!isList(now) || length(now) !== length(v)) return key;
          if (key === 'also') { for (const [i, x] of v.entries()) { const bad = drawings.KINDS.includes(x.kind) ? lost(x, now[i]) : Object.keys(x).find((k) => k !== 'picture' && !alike(x[k], now[i][k])); if (bad) return `also.${bad}`; } continue; }
          const at = key === 'include' ? -1 : cut(v.rows || v, now.rows || now); if (at >= 0) return `${key}[${at}]`; continue;
        }
        if (typeof v !== 'object') { if (key !== 'labels' && !alike(v, now)) return key; continue; }
        const bad = Object.keys(v).find((k) => v[k] !== null && v[k] !== false && v[k] !== '' && (now[k] === undefined || (typeof v[k] !== 'object' && !alike(v[k], now[k])))); if (bad && key !== 'schedule') return `${key}.${bad}`;
      }
      return '';
    }
    return { SETTINGS, OWN, READY, list, lost };
  });
})();
