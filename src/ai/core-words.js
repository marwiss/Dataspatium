// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The core's errors in the app's language (PLAN 15, the second round of Modellera): ifc-model-ops and the write tools answer in
 * English, since the AI reads their words; a person who models with the mouse reads the errors met most often in Swedish or
 * English from the app's own texts, with the names and numbers the core gave. An error that matches none of the patterns is shown
 * as the core wrote it, so that nothing is lost.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/core-words', ['ui/base'], (base) => {
    const { t } = base;
    /**
     * The known errors: a pattern over the core's text and the key of the app's text, with the pattern's groups as its values in
     * order (`names`). The first that matches wins; the most specific stand first.
     * @type {Array<{re: RegExp, key: string, names: string[]}>}
     */
    const PATTERNS = [
      { re: /^no storey named '?(.*?)'?; the storeys are (.*)$/, key: 'core.err.nostorey', names: ['storey', 'storeys'] },
      { re: /^storeys of \d+ buildings are named '([^']*)'/, key: 'core.err.twinstorey', names: ['storey'] },
      { re: /^the model has no storey/, key: 'core.err.nostoreys', names: [] },
      { re: /^no element with (?:id|GlobalId) '?([^']*?)'?$/, key: 'core.err.noelement', names: ['id'] },
      { re: /outline crosses itself or encloses no area/, key: 'core.err.outline.crosses', names: [] },
      { re: /^outline must be at least three/, key: 'core.err.outline.few', names: [] },
      { re: /^an outline has at most (\d+) corners/, key: 'core.err.outline.many', names: ['n'] },
      { re: /^start and end are the same point/, key: 'core.err.samepoint', names: [] },
      { re: /^(.+?) is not a slab: /, key: 'core.err.notslab', names: ['element'] },
      { re: /^(.+?) is not a wall: /, key: 'core.err.notwall', names: ['element'] },
      { re: /^nothing of (.+?)'s outline lies inside its walls' faces/, key: 'core.err.cover.nothing', names: ['element'] },
      { re: /^the ceiling of (.+?) would lie on its floor/, key: 'core.err.cover.ceiling', names: ['element'] },
      { re: /^the cladding of (.+?) from ([-\d.]+) to ([-\d.]+) m above storey '[^']*' would not lie on the wall, whose body goes from ([-\d.]+) to ([-\d.]+) m/, key: 'core.err.cover.cladding', names: ['element', 'from', 'to', 'low', 'high'] },
      { re: /^(.+?) is not an outer wall of the rooms of storey/, key: 'core.err.cover.side', names: ['element'] },
      { re: /^nothing of (.+?)'s (top|bottom) is left to cover/, key: 'core.err.cover.slab', names: ['element', 'side'] },
      { re: /^(.+?) is not one extruded profile with straight edges/, key: 'core.err.cover.form', names: ['element'] },
      { re: /^(.+?) would reach beyond wall #(\d+)/, key: 'core.err.opening.beyond', names: ['element', 'wall'] },
      { re: /^the opening lies outside slab #(\d+)/, key: 'core.err.slabhole.outside', names: ['slab'] },
      { re: /^room (\d+): no closed room on storey '([^']*)' has/, key: 'core.err.room.open', names: ['n', 'storey'] },
      { re: /^room (\d+) on storey '([^']*)' lies in the space '([^']*)' already/, key: 'core.err.room.taken', names: ['n', 'storey', 'space'] },
      { re: /^(.+?) are on different storeys/, key: 'core.err.storeys.differ', names: ['elements'] },
      { re: /^(.+?) do not meet end to end: ([-\d.e]+) m lie between them/, key: 'core.err.walls.apart', names: ['walls', 'gap'] },
      { re: /^a building's name cannot have a slash/, key: 'core.err.building.slash', names: [] },
      { re: /^the change set holds (\d+) steps already/, key: 'core.err.full', names: ['n'] },
      { re: /^type (\S+) is a (\w+) type; /, key: 'core.err.type.kind', names: ['type', 'kind'] },
      { re: /^type (\S+) is not a type/, key: 'core.err.type.none', names: ['type'] },
    ];
    /**
     * An error of the core or of the write tools in the app's language: its own words for an error it knows, the names and numbers
     * the core gave kept as they were; else the core's text unchanged. @param {string} message @returns {string}
     */
    function wordsOf(message) {
      const text = String(message || '').trim();
      for (const p of PATTERNS) {
        const m = p.re.exec(text);
        if (!m) continue;
        return t(p.key, Object.fromEntries(p.names.map((name, i) => [name, m[i + 1]])));
      }
      return text;
    }
    return { wordsOf, PATTERNS };
  });
})();
