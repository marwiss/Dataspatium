// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ljud among the model tools in Analysera (P-1613, analysis/duct-sound): the sound from units, fans and air terminals in each room as dB(A)
 * with its octave bands and the loudest way part by part, and what the model does not say, which the person gives by the kind of part with
 * its source. A level with something missing is called at most or at least, with the reason, and is green only when that is enough.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/sound-panel', ['ui/base', 'analysis/duct-sound', 'ui/analysis/flow-parts'], (base, sound, parts) => {
    const { h, t, i18n, replace } = base; const { n, nameOf, capital, named } = parts; const SHOWN = 100;
    const say = (/** @type {string} */ key, /** @type {string} */ text) => h('p', { class: 'dm-help dm-small', ['data-dsound-' + key]: '', text }); const headOf = (/** @type {string} */ key) => t('dsound.col.' + key);
    const whyOf = (/** @type {any} */ list) => capital(Array.from(list).map((w) => t('dsound.why.' + w)).join('; ')); const roomName = (/** @type {any} */ r) => r.name || `IfcSpace #${r.id}`;
    /** A part's class, or its kind, in the app's words; IFC's own where the app has none. @param {'typ'|'kind'} group @param {string} name */
    const wordOf = (group, name) => { const key = `dsound.${group}.${name}`; return i18n.has(key) ? t(key) : name; };
    const levelOf = (/** @type {any} */ r) => (r.level === null ? '–' : `${r.sign ? r.sign + ' ' : ''}${n(r.level, 1)}`);

    /** The rooms as a table to save. @param {any} r */
    function tableOf(r) {
      const col = (/** @type {string} */ name, /** @type {string} */ type) => ({ name, type, label: headOf(name) }); const round = (/** @type {number|null} */ v) => (v === null ? null : Math.round(v * 10) / 10);
      return { columns: [col('rum', 'text'), col('niva', 'number'), col('galler', 'text'), col('kanaler', 'number'), col('don', 'number'), ...sound.BANDS.map((f) => ({ name: `hz_${f}`, type: 'number', label: t('dsound.band', { f: n(f) }) })), col('anmarkning', 'text')],
        rows: r.rooms.map((/** @type {any} */ x) => [roomName(x), round(x.level), x.level === null ? t('dsound.unknown') : t('dsound.sign.' + ({ '≤': 'most', '≥': 'least' }[x.sign] || 'whole')), round(x.came), round(x.self), ...sound.BANDS.map((_f, i) => (x.level === null ? null : round(x.bands[i]))), x.why.length ? whyOf(x.why) : null]) };
    }

    /**
     * @param {any} ctx @param {any} ds the model's record @param {HTMLElement} host
     * @param {{isCurrent: () => boolean, save: (out: any) => void, mark: (ids: number[], label: string) => void}} hooks
     */
    async function show(ctx, ds, host, hooks) {
      const { ui } = ctx; replace(host, h('dm-progress', { indeterminate: true, label: t('model.loading') }));
      const got = await sound.load(ds.id); if (!hooks.isCurrent()) return;
      if (!got) { replace(host, h('p', { class: 'dm-help', 'data-dsound-none': '', text: t('dsound.none') })); return; }
      const c = await sound.choice(ds.id); if (!hooks.isCurrent()) return;
      const listed = parts.lists(ui, hooks.mark, 'dsound'); const answers = h('div', { class: 'dm-stack-sm', 'data-dsound': ds.id }); const asked = h('div'); let askedNow = ''; let r = /** @type {any} */ (null);
      const save = ui.button({ label: t('text.create.dataset'), icon: 'table', size: 'sm', title: t('dsound.save.tip'), 'data-dsound-save': '', onClick: () => hooks.save(Object.assign(tableOf(r), { name: `${ds.name}: ${t('model.tool.sound')}` })) });
      const again = () => { sound.keep(ds.id, c).catch((err) => D.log('duct-sound', err)); draw(); };
      const input = (/** @type {string} */ label, /** @type {string} */ title, /** @type {any} */ value, /** @type {any} */ attrs, /** @type {(el: any) => void} */ set) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label, title, value: value === null ? '' : String(value) }, attrs))); el.addEventListener('change', () => { set(el); again(); }); return el; };
      const number = (/** @type {string} */ name, /** @type {number} */ min, /** @type {number} */ max) => input(t('dsound.' + name), t(`dsound.${name}.tip`), /** @type {any} */ (c)[name], { type: 'number', step: 'any', min: String(min), max: String(max), ['data-dsound-' + name]: '' },
        (el) => { const v = el.value === '' ? NaN : Number(el.value); const ok = v >= min && v <= max; if (!ok) el.value = ''; /** @type {any} */ (c)[name] = ok ? v : null; });

      /** What the model does not say of its parts, one line for each kind; the fields stay while the kinds are the same, so that the focus does. */
      function drawAsked() {
        const now = r.asked.map((/** @type {any} */ a) => a.key).join('\n'); if (now === askedNow) return; askedNow = now;
        const line = (/** @type {any} */ a) => {
          const was = c.parts[a.key]; const name = [wordOf('typ', a.typ), a.kind && wordOf('kind', a.kind), a.name].filter(Boolean).join(' · '); const label = a.side === 'own' ? 'power' : a.metre ? 'permetre' : 'takes'; const wrong = h('p', { class: 'dm-error dm-xs', hidden: '', 'data-dsound-wrong': a.key, text: t('dsound.wrong') });
          const clean = (/** @type {any} */ el) => String(el.value || '').trim().slice(0, 200);
          const source = input(t('dsound.source'), t('dsound.source.tip'), was ? was.source : '', { 'data-dsound-part-source': a.key }, (el) => { if (c.parts[a.key]) c.parts[a.key].source = clean(el); });
          const value = input(t('dsound.' + label), t(`dsound.${label}.tip`), was ? was.bands.map((v) => n(v, 3)).join(' ') : '', { 'data-dsound-part': a.key }, (el) => { const v = sound.bandsOf(el.value); const ok = !!v && (a.side === 'own' || v.every((x) => x >= 0)); wrong.toggleAttribute('hidden', ok || !String(el.value || '').trim()); if (ok) c.parts[a.key] = { bands: v, source: clean(source) }; else delete c.parts[a.key]; });
          return h('div', { role: 'group', 'aria-label': `${name}, ${t('dsound.' + label)}` }, h('div', { class: 'dm-small', text: `${name} (${t('dsound.count', { n: n(a.ids.length) })})` }), a.attenuator && a.side === 'loss' ? h('p', { class: 'dm-help dm-xs', text: t('dsound.attenuator') }) : null, a.odd ? h('p', { class: 'dm-help dm-xs', 'data-dsound-odd': '', text: t('dsound.odd') }) : null, h('div', { class: 'dm-form-grid' }, value, source), wrong);
        };
        const group = (/** @type {string} */ side) => { const list = r.asked.filter((/** @type {any} */ a) => a.side === side); return !list.length ? null : h('dm-collapsible', { heading: t('dsound.asked.' + side), count: n(list.length), ['data-dsound-asked-' + side]: String(list.length), closed: list.every((/** @type {any} */ a) => c.parts[a.key]) ? '' : null }, h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-small', text: t(`dsound.asked.${side}.help`) }), list.map(line))); };
        replace(asked, h('div', { class: 'dm-stack-sm' }, group('own'), group('loss')));
      }

      /** One room: its bands, and the loudest way to it part by part. @param {any} x */
      function room(x) {
        const terminal = x.terminals.slice().sort((/** @type {any} */ a, /** @type {any} */ b) => (sound.inA(b.level) || -1e9) - (sound.inA(a.level) || -1e9))[0]; const badge = x.verdict ? h('dm-badge', { kind: x.verdict === 'over' ? 'error' : 'ok', text: t('dsound.' + x.verdict, { n: n(c.limit, 1) }) }) : null;
        return h('dm-collapsible', { heading: roomName(x), count: x.level === null ? '–' : `${levelOf(x)} dB(A)`, closed: '', 'data-dsound-room': String(x.id) }, h('div', { class: 'dm-stack-sm' }, badge, h('p', { class: 'dm-help dm-small', text: x.absorption ? t('dsound.room', { a: n(x.absorption, 1), n: n(x.terminals.length) }) : t('dsound.room.none') }),
          x.level === null ? null : parts.table({ 'data-dsound-bands': '' }, [x.bands], sound.BANDS.map((f, i) => ({ head: t('dsound.band', { f: n(f) }), right: true, cell: (/** @type {any} */ b) => n(b[i], 1) }))),
          terminal && terminal.path.length ? parts.table({ 'data-dsound-way': '' }, terminal.path, [{ head: headOf('del'), cell: (p) => named(p, p.why ? whyOf([p.why]) : '') }, { head: headOf('efter'), right: true, cell: (p) => (p.level === null ? '–' : n(p.level, 1)) }]) : null));
      }

      function draw() {
        r = sound.count(got.net, got.said, c, got.more); save.toggleAttribute('disabled', !r.rooms.length); const over = r.rooms.filter((/** @type {any} */ x) => x.verdict === 'over').length; const known = r.rooms.filter((/** @type {any} */ x) => x.level !== null && !x.sign).length;
        const given = r.asked.filter((/** @type {any} */ a) => c.parts[a.key]); const bare = [[c.distance || c.time || c.limit, c.source, 'given'], [given.length, given.every((/** @type {any} */ a) => c.parts[a.key].source), 'asked']].filter(([v, from]) => v && !from).map((x) => t('dsound.' + x[2]));
        replace(answers, h('div', { class: 'dm-row-wrap', 'data-dsound-counts': [r.rooms.length, known, over, r.roomless.length].join(',') }, h('dm-badge', { text: t('dsound.rooms', { n: n(r.rooms.length) }) }), h('dm-badge', { kind: known === r.rooms.length && known ? 'ok' : 'warn', text: t('dsound.known', { n: n(known) }) }), c.limit ? h('dm-badge', { kind: over ? 'error' : undefined, text: t('dsound.overs', { n: n(over), limit: n(c.limit, 1) }) }) : null),
          bare.length ? say('unsourced', t('dsound.unsourced', { list: bare.join(', ') })) : null, !got.spaces ? say('nospaces', t('dsound.nospaces')) : !c.time && !got.absorbs ? say('noabsorption', t('dsound.noabsorption')) : null, r.rooms.length && !c.limit ? say('unjudged', t('dsound.unjudged')) : null,
          !r.rooms.length ? null : parts.table({ 'data-dsound-rooms': '' }, r.rooms.slice(0, SHOWN), [{ head: headOf('rum'), cell: (x) => [h('div', { text: roomName(x) }), x.why.length ? h('div', { class: 'dm-help dm-xs', text: whyOf(x.why) }) : null] },
            { head: headOf('niva'), right: true, cell: (x) => (x.verdict ? h('dm-badge', { kind: x.verdict === 'over' ? 'error' : 'ok', text: levelOf(x) }) : levelOf(x)) }, { head: headOf('kanaler'), right: true, cell: (x) => (x.level === null ? '–' : n(x.came, 1)) }, { head: headOf('don'), right: true, cell: (x) => (x.level === null ? '–' : n(x.self, 1)) }]),
          r.rooms.length > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: n(r.rooms.length - SHOWN) }) }) : null,
          !r.rooms.length ? null : h('dm-collapsible', { heading: t('dsound.each'), closed: '', 'data-dsound-each': '' }, h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-help dm-small', text: t('dsound.each.help') }), r.rooms.slice(0, SHOWN).map(room))),
          listed('roomless', t('dsound.roomless'), t('dsound.roomless.help'), r.roomless, (x) => nameOf(x)));
        drawAsked();
      }
      const source = input(t('dsound.source'), t('dsound.source.tip'), c.source, { 'data-dsound-source': '' }, (el) => { c.source = String(el.value || '').trim().slice(0, 500); });
      const fields = h('dm-collapsible', { heading: t('dsound.given'), 'data-dsound-given': '' }, h('div', { class: 'dm-form-grid' }, number('time', 0.05, 20), number('distance', 0.1, 50), number('limit', 1, 120), source));
      replace(host, h('div', { class: 'dm-row-end' }, save), h('div', { class: 'dm-stack-sm' }, fields, asked, answers, say('method', t('dsound.method')))); draw();
    }
    return { show, tableOf };
  });
})();
