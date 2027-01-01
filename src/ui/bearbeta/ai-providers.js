// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The AI providers' dialog, shared by every AI panel (the model's, the plan's and the AI assistant): the list of providers with
 * where each key is, and a provider's form (B-83). The model is chosen from the kind's own list, the server's list fetched on the
 * person's press (Hämta modellistan) or written in (Annan modell …). The key is written, never shown: it is kept for this session
 * or stored encrypted with the passphrase (api/secrets), the form says which of session, stored and unlocked, stored and locked
 * (with Lås upp) or missing, and Spara tries it first with the cheapest real call and says OK or what to do. Every call to the provider
 * waits for the person's press and the consent for its host. The panels' notice of a missing or locked key and their choice of
 * model come from here too, and each provider's row opens the assistant's question suite (ui/bearbeta/ai-suite).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ai-providers', ['ui/base', 'ui/basic', 'ui/overlays', 'ai/providers', 'api/secrets'], (base, basic, overlays, providers, secrets) => {
    const { h, t, i18n } = base;
    const OTHER = '\u0000other';
    const KEEPS = ['session', 'saved'];
    const BADGE = { session: 'ok', saved: 'ok', locked: 'warn', local: 'accent', missing: 'warn' };
    const errText = (err) => String((err && err.message) || err);

    /** The badge of a key's state. @param {string} state */
    const keyBadge = (state) => h('dm-badge', { kind: BADGE[state] || 'warn', 'data-ai-key-state': state, text: t('ai.key.state.' + state) });

    /** Unlocks the stored keys with the passphrase; says how many, or why not. @returns {Promise<boolean>} */
    async function unlock() {
      const pass = await overlays.dialog.passphrase(t('api.key.unlock'));
      if (pass === null) return false;
      try { const n = await providers.unlockKeys(pass); overlays.toast.show(t('api.key.unlocked', { n }), { kind: 'ok' }); return true; } catch (err) { overlays.toast.show(errText(err), { kind: 'error' }); return false; }
    }

    /**
     * A panel's view of where the chosen provider's key is, kept up to date: `refresh` reads it again (true when it changed), a
     * change of the keys (set, stored, locked, unlocked) calls `onChange` when it changed, and `destroy` stops listening.
     * @param {() => any} provider the chosen provider, or null @param {() => void} onChange
     */
    function keyWatch(provider, onChange) {
      const w = {
        state: 'missing',
        async refresh() {
          const p = provider();
          const next = p ? await providers.keyState(p) : 'missing';
          const changed = next !== w.state;
          w.state = next;
          return changed;
        },
        destroy: () => {},
      };
      w.destroy = providers.subscribeKeys(() => { w.refresh().then((changed) => { if (changed) onChange(); }); });
      return w;
    }
    /**
     * The panels' notice about the chosen provider's key: missing, or stored and locked with Lås upp; nothing when the key is there
     * or not needed. @param {any} provider @param {string} state from providers.keyState @param {() => void} [onUnlocked]
     */
    function keyNotice(provider, state, onUnlocked) {
      if (!provider || (state !== 'missing' && state !== 'locked')) return null;
      if (state === 'missing') return h('p', { class: 'dm-help dm-xs', 'data-ai-key-notice': 'missing', text: t('ai.key.missing', { name: provider.name }) });
      return h('div', { class: 'dm-row-wrap', 'data-ai-key-notice': 'locked' },
        h('p', { class: 'dm-help dm-xs dm-grow', text: t('ai.key.locked', { name: provider.name }) }),
        basic.button({ label: t('api.key.unlock'), icon: 'lock', size: 'sm', title: t('ai.key.unlock.hint'), 'data-ai-unlock': '', onClick: async () => { if (await unlock() && onUnlocked) onUnlocked(); } }));
    }

    /**
     * The name a server on the person's own computer has a model under, from its fetched list: "llama3.2" is what Ollama lists as
     * "llama3.2:latest". Null when the server lacks it; undefined when that is not known (no list fetched, or a service whose list need
     * not name every model it answers to). @param {string} model @param {{baseUrl: string, models?: string[]}} provider
     */
    function servedAs(model, provider) {
      const list = provider.models || [];
      if (!list.length || !providers.isLocal(provider.baseUrl)) return undefined;
      return [model, model + ':latest'].find((m) => list.includes(m)) || null;
    }
    /** A model's name in the choice, marked when the server has said it lacks it (G552). @param {string} model @param {any} provider */
    const modelLabel = (model, provider) => (servedAs(model, provider) === null ? t('ai.model.absent', { model }) : model);

    /**
     * The panel's choice of the chosen provider's model: the provider's list (providers.modelsFor) and Annan modell …; a choice is
     * kept with the provider. @param {any} provider @param {(err: any) => void} fail
     */
    function modelSelect(provider, fail) {
      const sel = /** @type {any} */ (h('dm-select', { label: t('ai.model'), title: t('ai.model.hint'), 'data-ai-model': '' }));
      if (!provider) return null;
      sel.options = providers.modelsFor(provider).map((m) => ({ value: m, label: modelLabel(m, provider) })).concat([{ value: OTHER, label: t('ai.model.other') }]);
      sel.value = provider.model;
      sel.addEventListener('change', async () => {
        let model = sel.value;
        if (model === OTHER) {
          model = await overlays.dialog.prompt(t('ai.model.own'), { title: t('ai.model.other'), value: provider.model });
          if (model === null || !String(model).trim()) { sel.value = provider.model; return; }
        }
        try { await providers.setModel(provider.id, String(model).trim()); } catch (err) { fail(err); }
      });
      return sel;
    }

    /**
     * What a panel shows while no AI is added: the two kinds to choose between, each opening the form filled in for it (C1).
     * @param {(saved: any) => void} onDone after the form, with the saved provider or null
     */
    function choose(onDone) {
      const way = (/** @type {string} */ id, /** @type {string} */ preset, /** @type {string} */ icon) => basic.button({ label: t('ai.choose.' + id), title: t('ai.choose.' + id + '.tip'), icon, 'data-ai-choose': id, onClick: () => ways.edit(null, preset).then(onDone) });
      return h('div', { class: 'dm-stack-sm', 'data-ai-none': '' }, h('p', { text: t('ai.choose') }), h('div', { class: 'dm-row-wrap' }, way('here', 'ollama', 'cpu'), way('net', 'anthropic', 'globe')));
    }

    /** The dialog that lists the providers with where their keys are, and adds, changes or removes one. */
    async function manage(_ctx) {
      for (;;) {
        const all = await providers.list();
        const states = await Promise.all(all.map((p) => providers.keyState(p)));
        let done = () => {};
        // The name and the address have the dialog's whole width; the badge and the buttons stand under them (G550).
        const rows = all.map((p, i) => h('div', { class: 'dm-stack-xs', 'data-ai-provider': p.id },
          h('div', { class: 'dm-small', 'data-ai-provider-name': '' }, h('strong', { text: p.name }), ` · ${t('ai.kind.' + p.kind)} · ${p.model} · ${providers.hostOf(p.baseUrl)}`),
          h('div', { class: 'dm-row-wrap' }, keyBadge(states[i]),
          basic.button({ label: t('common.edit'), size: 'sm', title: t('ai.providers.edit.hint'), onClick: () => done({ edit: p }) }),
          _ctx && _ctx.store ? basic.button({ label: t('ai.suite.open'), icon: 'list-checks', size: 'sm', variant: 'ghost', title: t('ai.suite.open.hint'), 'data-ai-suite-open': p.id, onClick: () => done({ suite: p }) }) : null,
          basic.button({ label: t('ai.providers.remove'), size: 'sm', variant: 'ghost', title: t('ai.providers.remove.hint'), onClick: () => done({ remove: p }) }))));
        const locked = states.includes('locked');
        const chosen = await overlays.dialog.open({
          title: t('ai.providers.title'),
          help: 'ai#nyckeln',
          body: (finish) => { done = finish; return h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help', text: t('ai.providers.hint') }), rows.length ? rows : h('p', { class: 'dm-help', text: t('ai.providers.empty') }),
            locked ? basic.button({ label: t('api.key.unlock'), icon: 'lock', size: 'sm', title: t('ai.key.unlock.hint'), 'data-ai-unlock': '', onClick: () => finish({ unlock: true }) }) : null); },
          actions: [{ label: t('common.close'), value: null }, { label: t('ai.providers.add'), variant: 'primary', value: 'add', primary: true }],
        });
        if (!chosen) return;
        if (chosen === 'add') await edit(null);
        else if (chosen.unlock) await unlock();
        else if (chosen.edit) await edit(chosen.edit);
        else if (chosen.suite) await D.require('ui/bearbeta/ai-suite').open(_ctx, chosen.suite);
        else if (chosen.remove) { if (await overlays.dialog.confirm(t('ai.providers.remove.confirm', { name: chosen.remove.name }), { danger: true })) await providers.remove(chosen.remove.id); }
      }
    }

    /**
     * One provider's form: the service, its key and its model; the API, the name, the address and how the key is kept stand under
     * Fler alternativ, open for a service of one's own (C2). The key is never shown again; the form says where it is kept, and Spara
     * tries it: when the service does not take it the form stays, and a second Spara with nothing changed saves all the same.
     * @param {any} existing @param {string} [from] the preset a new one starts from @returns {Promise<any>} the saved provider, or null
     */
    async function edit(existing, from = '') {
      const start = existing ? undefined : providers.PRESETS.find((p) => p.id === (from || 'anthropic'));
      const values = Object.assign({ kind: 'anthropic', name: '', baseUrl: providers.KINDS.anthropic.baseUrl, model: providers.KINDS.anthropic.model, models: undefined }, start ? { kind: start.kind, name: t(start.nameKey), baseUrl: start.baseUrl, model: start.model } : {}, existing || {});
      let error = ''; let chosen = start ? start.id : ''; let tried = '';
      let keep = existing && (await providers.keyState(existing)) === 'saved' ? 'saved' : 'session';
      for (;;) {
        const state = existing ? await providers.keyState(existing) : 'missing';
        // A service on the person's own computer needs no key, also before it is saved and when the address is written.
        const stateNow = () => (state !== 'missing' && state !== 'local' ? state : providers.isLocal(baseUrl.value) ? 'local' : 'missing');
        const badge = h('span', null); const showState = () => { const now = stateNow(); badge.replaceChildren(keyBadge(now)); badge.hidden = now === 'missing' && !!key.value; };
        const preset = /** @type {any} */ (h('dm-select', { label: t('ai.preset') }));
        preset.options = providers.PRESETS.map((p) => ({ value: p.id, label: t(p.nameKey) })).concat([{ value: '', label: t('ai.preset.own') }]);
        preset.value = chosen;
        const kind = /** @type {any} */ (h('dm-select', { label: t('ai.kind') }));
        kind.options = Object.keys(providers.KINDS).map((k) => ({ value: k, label: t(providers.KINDS[k].labelKey) }));
        kind.value = values.kind;
        const name = /** @type {any} */ (h('dm-input', { label: t('ai.name'), value: values.name }));
        const baseUrl = /** @type {any} */ (h('dm-input', { label: t('ai.baseUrl'), value: values.baseUrl, placeholder: 'https://…' }));
        // The model: the kind's list, the server's once fetched, and a name of one's own.
        const model = /** @type {any} */ (h('dm-select', { label: t('ai.model'), 'data-ai-form-model': '' }));
        const own = /** @type {any} */ (h('dm-input', { label: t('ai.model.own'), 'data-ai-form-model-own': '' }));
        const form = () => ({ id: existing ? existing.id : undefined, kind: kind.value, name: String(name.value || '').trim() || providers.hostOf(baseUrl.value), baseUrl: String(baseUrl.value || '').trim(), model: chosenModel(), models: values.models });
        const fillModels = (wanted) => {
          const list = providers.modelsFor({ kind: kind.value, baseUrl: baseUrl.value, models: values.models, model: '' });
          const pick = wanted && list.includes(wanted) ? wanted : wanted ? OTHER : list[0] || OTHER;
          model.options = list.map((m) => ({ value: m, label: modelLabel(m, { baseUrl: baseUrl.value, models: values.models }) })).concat([{ value: OTHER, label: t('ai.model.other') }]);
          model.value = pick;
          own.value = pick === OTHER ? wanted || '' : '';
          own.hidden = pick !== OTHER;
        };
        const chosenModel = () => (model.value === OTHER ? String(own.value || '').trim() : model.value);
        fillModels(values.model);
        // Whether an OpenAI-compatible model sees pictures (F139 a): preset from the model's name until the person sets it; Claude
        // always does, so the switch shows only for the other kind.
        const images = /** @type {any} */ (h('dm-switch', { label: t('ai.images'), title: t('ai.images.hint'), 'data-ai-form-images': '' }));
        const imagesByName = () => providers.seesByName(chosenModel());
        const showImages = () => { images.hidden = kind.value === 'anthropic'; if (typeof values.images !== 'boolean') images.checked = imagesByName(); };
        images.checked = typeof values.images === 'boolean' ? values.images : imagesByName();
        images.addEventListener('change', () => { values.images = !!images.checked; });
        showImages();
        model.addEventListener('change', () => { own.hidden = model.value !== OTHER; if (!own.hidden) own.focus(); showImages(); });
        own.addEventListener('input', showImages);
        kind.addEventListener('change', () => { fillModels(providers.KINDS[kind.value] ? providers.KINDS[kind.value].model : ''); showImages(); });
        baseUrl.addEventListener('input', showState);
        preset.addEventListener('change', () => { chosen = preset.value; say(''); const p = providers.PRESETS.find((x) => x.id === chosen); if (!p) { more.open = true; if (providers.PRESETS.some((x) => t(x.nameKey) === name.value)) name.value = ''; return; } kind.value = p.kind; name.value = t(p.nameKey); baseUrl.value = p.baseUrl; if (providers.isLocal(p.baseUrl)) more.open = true; values.models = undefined; fillModels(p.model); showImages(); showState(); });
        // The most tools of a call (B-329): empty is the provider's own limit, 128 for OpenAI and none for the others.
        const most = /** @type {any} */ (h('dm-input', { label: t('ai.tools.most'), type: 'number', min: '1', step: '1', value: values.maxTools ? String(values.maxTools) : '', help: t('ai.tools.most.help'), 'data-ai-form-most': '' }));
        const status = h('p', { class: 'dm-help dm-xs', 'data-ai-form-status': '', role: 'status', 'aria-live': 'polite' });
        const say = (text, kindOf) => { status.textContent = text; status.className = kindOf === 'error' ? 'dm-error dm-small' : kindOf === 'ok' ? 'dm-small' : 'dm-help dm-xs'; status.setAttribute('data-ai-form-status', kindOf || ''); };
        const key = /** @type {any} */ (h('dm-input', { label: t('ai.key'), type: 'password', autocomplete: 'off', help: t(existing ? 'ai.key.hint' : 'ai.key.hint.new'), placeholder: state === 'session' || state === 'saved' ? t('ai.key.kept') : '', 'data-ai-form-key': '' }));
        const keepSel = basic.select(t('ai.key.keep'), KEEPS.map((k) => ({ value: k, label: t('ai.key.keep.' + k) })), keep, (v) => { keep = KEEPS.includes(v) ? v : 'session'; }, { title: t('ai.key.keep.hint'), 'data-ai-form-keep': '' });
        const fetchModels = basic.button({ label: t('ai.model.fetch'), icon: 'refresh-cw', size: 'sm', title: t('ai.model.fetch.hint'), 'data-ai-fetch-models': '', onClick: async () => {
          const wanted = chosenModel();
          fetchModels.setAttribute('loading', ''); say(t('ai.model.fetching'));
          try {
            const got = await providers.fetchModels(form(), { key: String(key.value || '') });
            values.models = got;
            // A model the server lacks would only give an error at the first question: its first one that writes text is chosen instead.
            const has = servedAs(wanted, { baseUrl: baseUrl.value, models: got });
            const next = has === null ? got.find((m) => !/embed/i.test(m)) || got[0] : has || wanted;
            fillModels(next); showImages();
            say(got.length ? t('ai.model.fetched', { n: i18n.formatNumber(got.length) }) + (has === null && wanted ? ' ' + t('ai.model.fetched.other', { wanted, model: next }) : '') : t('ai.model.fetched.none'), got.length ? 'ok' : '');
          } catch (err) { say(errText(err), 'error'); }
          fetchModels.removeAttribute('loading');
        } });
        /** What could not be tried, or was refused, the last time Spara was pressed: pressed again with the same, it is saved. */
        let refused = '';
        /** Spara's own try of the key (B-83), when there is one or the service is on this computer. @returns {Promise<boolean>} whether to save */
        const tries = async () => {
          tried = ''; const p = form(); const typed = String(key.value || ''); const mark = JSON.stringify([p, typed]);
          if (mark === refused || (!typed && !providers.isLocal(p.baseUrl) && !(existing && providers.hasKey(existing.id)))) return true;
          say(t('ai.key.testing'));
          const r = await providers.testKey(p, { key: typed }).catch((err) => ({ ok: false, message: errText(err) }));
          if (r.ok) { tried = typed || !providers.isLocal(p.baseUrl) ? r.message : t('ai.test.ok.local', { host: providers.hostOf(p.baseUrl) }); return true; }
          refused = mark; say(r.message + ' ' + t('ai.key.test.again'), 'error'); return false;
        };
        const again = (fn) => async () => { if (await fn()) done('again'); };
        let done = () => {};
        const keyRow = h('div', { class: 'dm-row-wrap' },
          state === 'locked' ? basic.button({ label: t('api.key.unlock'), icon: 'lock', size: 'sm', title: t('ai.key.unlock.hint'), 'data-ai-unlock': '', onClick: again(unlock) }) : null,
          existing && state !== 'missing' && state !== 'local' ? basic.button({ label: t('api.key.forget'), icon: 'trash-2', size: 'sm', variant: 'ghost', title: t('ai.key.forget.hint'), 'data-ai-forget-key': '', onClick: again(async () => { await providers.forgetKey(existing.id); return true; }) }) : null);
        // A service that is none of those to choose is the person's own, and what it needs is in sight; so is a field that was wrong, and
        // the button that fetches the models of one's own computer: the model chosen beforehand may not be there.
        const ownService = existing ? !providers.PRESETS.some((p) => p.kind === values.kind && p.baseUrl === values.baseUrl) : !chosen;
        const more = /** @type {HTMLDetailsElement} */ (h('details', { class: 'dm-more', 'data-ai-form-more': '', open: ownService || providers.isLocal(baseUrl.value) || !!values.maxTools || !!error }, h('summary', { text: t('common.more') }),
          h('div', { class: 'dm-stack-sm' }, kind, name, baseUrl, keepSel, h('div', null, fetchModels), images, most)));
        key.addEventListener('input', showState); showState();
        const body = (finish) => {
          done = finish;
          return h('div', { class: 'dm-stack-sm' }, existing ? null : preset, h('div', { class: 'dm-row-end' }, key, badge), keyRow.childElementCount ? keyRow : null,
            model, own, status, more, error ? h('p', { class: 'dm-error', 'data-ai-form-error': '', text: error }) : null);
        };
        const ok = await overlays.dialog.open({ title: existing ? t('ai.providers.edit') : t('ai.providers.add'), help: 'ai#nyckeln', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true, check: tries }] });
        Object.assign(values, { kind: kind.value, name: name.value, baseUrl: baseUrl.value, model: chosenModel(), maxTools: Number(most.value) > 0 ? Math.floor(Number(most.value)) || undefined : undefined });
        if (ok === 'again') { error = ''; continue; }
        if (ok !== true) return null;
        let saved;
        try { saved = await providers.save(values); } catch (err) { error = errText(err); continue; }
        // Saved from here on: a wrong passphrase comes back to the same provider, never to a new one.
        values.id = saved.id; existing = saved;
        try {
          const message = [tried, await keepKey(saved, String(key.value || ''), keep)].filter(Boolean).join(' ');
          if (message) overlays.toast.show(message, { kind: 'ok', timeout: 7000 });
          return saved;
        } catch (err) { error = errText(err); }
      }
    }
    /**
     * The key kept as the person chose: for the session, or stored encrypted (also a key already given in this session); a stored
     * key the person now keeps for the session only is no longer stored. Returns the confirmation to show, or '' when nothing
     * changed. @param {any} saved @param {string} typed @param {string} keep
     */
    async function keepKey(saved, typed, keep) {
      const before = await providers.keyState(saved);
      if (keep === 'saved' && (typed || before === 'session')) {
        const pass = await overlays.dialog.passphrase(t('api.key.save'), { fresh: await secrets.isNew() });
        if (pass === null) { if (typed) providers.setKey(saved.id, typed); return typed ? t('ai.key.done.session', { name: saved.name }) : ''; }
        await providers.saveKey(saved.id, typed || null, pass).catch((err) => { if (typed) providers.setKey(saved.id, typed); throw err; });
        return t('ai.key.done.saved', { name: saved.name });
      }
      if (keep === 'session' && before === 'saved') {
        await providers.unstoreKey(saved.id);
        if (typed) providers.setKey(saved.id, typed);
        return t('ai.key.done.session', { name: saved.name });
      }
      if (!typed) return '';
      providers.setKey(saved.id, typed);
      return t('ai.key.done.session', { name: saved.name });
    }
    const ways = { manage, choose, edit, keyBadge, keyNotice, keyWatch, modelSelect, unlock, OTHER };
    return ways;
  });
})();
