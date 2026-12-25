// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The characteristic climate loads where a building stands, from Boverket's open API Klimatlaster (P-716): snow load, wind speed and
 * the highest and lowest temperature, from the maps of BFS 2024:6 (figures 4:2–4:5). The service takes the *northing* as `x-koord`
 * and the easting as `y-koord`; the other way round it answers 404, as it does outside the map. The zones have sharp edges and
 * Boverket advises whoever stands near one to ask for several points, so four points AROUND metres away are asked too, and values
 * that differ are told. Guidance with its source, never a design value: the printed regulation applies, and altitude, terrain, shape
 * and rounding are the structural engineer's. The values are text as the service gives them and may be ranges.
 * The address is the preset boverket-klimatlaster's, whose `held` keeps the source from being offered until the terms have been
 * accepted (api/connectors). Asked only on the person's press, after the consent for the purpose api and the host.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/climate-loads', ['api/connectors', 'api/http'], (connectors, http) => {
    const CONNECTOR = 'boverket-klimatlaster';
    const LOADS = ['snolast', 'vindlast', 'maxtemp', 'mintemp'];
    /** Metres to the four points around. */
    const AROUND = 1000;
    /** @type {any} */ let override = null;
    /** Another connector instead of the preset (tests point it at a virtual address); null restores the preset. @param {any} connector */
    function setConnector(connector) { override = connector || null; }
    /** The source, or null while it is held back. */
    async function source() { return override || connectors.get(CONNECTOR); }

    /** A load's address at a place. @param {string} base @param {string} load @param {{e: number, n: number}} at SWEREF 99 TM */
    const urlOf = (base, load, at) => `${base}/${load}?x-koord=${Math.round(at.n)}&y-koord=${Math.round(at.e)}`;
    /** An answer's value and unit, or null without a value. @param {string} text */
    function read(text) {
      let data = null;
      try { data = JSON.parse(text); } catch (_e) { return null; }
      const value = data && data['värde'] !== null && data['värde'] !== undefined ? String(data['värde']).trim() : '';
      return value ? { value, unit: String(data.enhet || '').trim(), about: String(data.beskrivning || '').trim() } : null;
    }
    /**
     * The loads at a place, each with the other values found around it.
     * @param {{e: number, n: number}} at SWEREF 99 TM @param {{signal?: AbortSignal}} [options]
     * @returns {Promise<Array<{load: string, value: string|null, unit: string, others: string[]}>>} value null outside the map
     */
    async function around(at, options = {}) {
      const c = await source();
      if (!c) throw new Error(D.t('climateloads.err.held'));
      const ask = async (load, p) => {
        const res = await http.request({ url: urlOf(c.baseUrl, load, p), method: 'GET', rateKey: c.id, rateLimit: c.rateLimit, cors: c.cors, signal: options.signal });
        if (res.status === 404) return null;
        if (!res.ok) throw http.httpError(res, c.name);
        const got = read(res.text);
        if (!got) throw new Error(D.t('climateloads.err.answer'));
        return got;
      };
      const points = [[AROUND, 0], [-AROUND, 0], [0, AROUND], [0, -AROUND]].map(([e, n]) => ({ e: at.e + e, n: at.n + n }));
      const out = [];
      for (const load of LOADS) {
        const here = await ask(load, at);
        const others = [];
        if (here) for (const p of points) { const v = await ask(load, p); if (v && v.value !== here.value && !others.includes(v.value)) others.push(v.value); }
        out.push({ load, value: here ? here.value : null, unit: here ? here.unit : '', others });
      }
      return out;
    }
    return { CONNECTOR, LOADS, AROUND, source, setConnector, urlOf, read, around };
  });
})();
