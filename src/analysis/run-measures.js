// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The size of the installations' parts and the length of pipes, ducts and cables for the lists of them (P-1606), out of what IFC has of
 * them: a port's own size (Pset_DistributionPortTypePipe or …Duct, else the profile of its material), else the profile of the pipe or
 * duct itself, or of the one connected to the port, since a fitting often says nothing of its size; and the length along the line the
 * body follows. A nominal diameter is written DN, another Ø, in millimetres. Nothing is written to the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/run-measures', ['data/model', 'data/ifc-step', 'data/run-line', 'analysis/network-checks', 'platform/turns', 'ui/i18n'], (model, ifcStep, runLine, network, turns, i18n) => {
    const mm = (v) => i18n.formatNumber(v * 1000, { maximumFractionDigits: 1, useGrouping: false });
    /** A profile's size in words. @param {{w: number, h: number, round: boolean}|null} z */
    const ofProfile = (z) => (!z ? '' : z.round ? 'Ø' + mm(z.w) : `${mm(Math.max(z.w, z.h))}×${mm(Math.min(z.w, z.h))}`);
    /** What a port says of its own size (data/ifc-shape's portOf), in words; '' when it says nothing. */
    function ofPort(p) {
      if (!p) return '';
      if (p.nominal) return 'DN' + mm(p.nominal);
      if (p.outer) return 'Ø' + mm(p.outer);
      if (p.width) return p.height ? ofProfile({ w: p.width, h: p.height, round: false }) : 'Ø' + mm(p.width);
      return ofProfile(p.profile);
    }
    const first = (x) => Number((/[\d.,]+/.exec(x) || ['0'])[0].replace(',', '.')); const order = (a, b) => first(b) - first(a);

    /**
     * The sizes and lengths of a network's parts. @param {any} net network-checks' networkOf @param {Map<number, any>} sizes the ports' by id @param {Map<number, any>} runs the bodies by element
     * @returns {Map<number, {size: string|null, length: number|null, shape: boolean}>} `shape`: the size is a profile's and not said by a port; the length in metres
     */
    const measure = (net, sizes, runs) => turns.whole(measured(net, sizes, runs));
    /** measure's work, with its rests (P-1847). @param {any} net @param {Map<number, any>} sizes @param {Map<number, any>} runs @returns {Generator<any, Map<number, any>, any>} */
    function* measured(net, sizes, runs) {
      const out = new Map(); const own = (n) => { const r = runs.get(n.id); return ofProfile(r && r.size); };
      for (const n of net.nodes.values()) {
        if (out.size % 100 === 0) yield;
        const said = n.ports.map((p) => ofPort(sizes.get(p.id))); const self = own(n); const run = network.RUN.test(n.typ); let list; let shape = false;
        if (run) {
          // One size along the whole: what its ports agree on, else its own profile.
          const one = Array.from(new Set(said.filter(Boolean))); const agreed = one.length === 1 && said.every(Boolean);
          list = agreed || (!self && one.length) ? one : [self]; shape = !agreed && !!self;
        } else {
          list = n.ports.map((p, i) => said[i] || p.to.map((o) => ofPort(sizes.get(o.id)) || (o.owner && network.RUN.test(o.owner.typ) ? own(o.owner) : '')).find(Boolean) || '');
          shape = list.some((x, i) => x && !said[i]);
          if (!list.some(Boolean) && /FITTING$/i.test(n.typ) && self) { list = [self]; shape = true; }
        }
        const size = Array.from(new Set(list.filter(Boolean))).sort(order).join(' / ') || null;
        const line = run ? runLine.lineOf(runs.get(n.id)) : null;
        out.set(n.id, { size, length: line ? line.length : null, shape });
      }
      return out;
    }

    /** The same of a model dataset. @param {string} datasetId @param {string} key what holds its file in the worker (data/ifc-step) */
    async function read(datasetId, key) {
      const { net } = await network.load(datasetId); if (!net.nodes.size) return new Map();
      const file = await model.original(datasetId).catch(() => null); if (!file) return measure(net, new Map(), new Map());
      const bytes = async () => file.bytes; const mapped = (work) => work.then((x) => new Map(x)).catch((err) => { D.log('run-measures', err); return new Map(); });
      const sizes = net.ports.size ? await mapped(ifcStep.portSizes(key, bytes, Array.from(net.ports.keys()))) : new Map();
      const runs = await mapped(ifcStep.runShapes(key, bytes, Array.from(net.nodes.values()).filter((n) => /(SEGMENT|FITTING)$/i.test(n.typ)).map((n) => n.id)));
      return turns.through(measured(net, sizes, runs));
    }
    return { ofPort, ofProfile, measure, measured, read };
  });
})();
