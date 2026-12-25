// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building's or a site's address (IfcPostalAddress), read from the model's file by its STEP id: `_entities` leaves the addresses out, since most
 * of them are people's. Only the lines, the postal code and the town are read, never whom to ask, a telephone number or a mail address.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/postal-address', ['data/model', 'data/ifc-step', 'analysis/schedule'], (model, step, schedule) => {
    const text = (v) => { const x = v && typeof v === 'object' && v.t !== undefined ? v.v : v; return typeof x === 'string' || typeof x === 'number' ? String(x).trim() : ''; };
    /** An address' arguments in one line: the lines, the postal code and the town. @param {any[]} a */
    const lineOf = (a) => (Array.isArray(a[4]) ? a[4].map(text) : []).concat([[text(a[8]), text(a[6])].filter(Boolean).join(' ')]).filter(Boolean).join(', ');
    /**
     * The addresses with these STEP ids, by id; an empty map when there is none to read or the file is not kept.
     * @param {string} id the model's dataset @param {Array<number|null>} ids @returns {Promise<Map<number, string>>}
     */
    async function read(id, ids) {
      const wanted = /** @type {number[]} */ (Array.from(new Set(ids.filter((x) => typeof x === 'number')))); const out = new Map(); if (!wanted.length) return out;
      const own = await model.original(id).catch((err) => { D.log('postal-address', err); return null; }); if (!own || !own.bytes) return out;
      for (const [at, cls, args] of await step.entities(own.bytes, wanted)) if (cls === 'IFCPOSTALADDRESS') { const line = lineOf(schedule.argsOf(args)); if (line) out.set(Number(at), line); }
      return out;
    }
    return { read };
  });
})();
