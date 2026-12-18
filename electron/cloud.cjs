// Modèles en ligne (optionnels) : Claude (Anthropic), GPT (OpenAI), Gemini (Google), Mistral.
// Les clés d'accès restent dans le processus principal (stockage chiffré, clé « cloudKeys » jamais
// envoyée à l'interface ni synchronisée). Les modèles s'appellent « cloud:<fournisseur>:<id> » et passent
// par le même canal que Strata (« ai:chunk »), donc la discussion, les routines et
// les outils fonctionnent sans changement.
const Anthropic = require('@anthropic-ai/sdk');

const PROVIDERS = {
  anthropic: { label: 'Claude (Anthropic)', site: 'https://console.anthropic.com/settings/keys' },
  openai: { label: 'GPT (OpenAI)', base: 'https://api.openai.com/v1', site: 'https://platform.openai.com/api-keys' },
  gemini: { label: 'Gemini (Google)', base: 'https://generativelanguage.googleapis.com/v1beta/openai', site: 'https://aistudio.google.com/apikey' },
  mistral: { label: 'Mistral', base: 'https://api.mistral.ai/v1', site: 'https://console.mistral.ai/api-keys' },
};
// Modèles conseillés par défaut (les autres restent proposés à partir de la liste du fournisseur).
const RECOMMENDED = { anthropic: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'] };
// Modèles Claude qui acceptent les repli automatiques en cas de refus (paramètre « fallbacks »).
const FALLBACK_OK = /^claude-(fable-5-2|fable-5-1|opus-5-5|opus-5|sonnet-5-5)$/;

// Tarifs publics en $ par million de jetons (entrée, sortie). Claude : grille officielle d'Anthropic.
// Pour les autres fournisseurs, l'utilisateur peut saisir ses tarifs (clé « cloudPrices »).
const PRICES = {
  'anthropic:claude-fable-5-2': [8, 40], 'anthropic:claude-fable-5-1': [10, 50], 'anthropic:claude-fable-5': [10, 50],
  'anthropic:claude-opus-5-5': [4, 20], 'anthropic:claude-opus-5': [5, 25], 'anthropic:claude-opus-4-8': [5, 25],
  'anthropic:claude-opus-4-7': [5, 25], 'anthropic:claude-opus-4-6': [5, 25],
  'anthropic:claude-sonnet-5-5': [2, 10], 'anthropic:claude-sonnet-5': [2, 10], 'anthropic:claude-sonnet-4-6': [3, 15],
  'anthropic:claude-haiku-5-5': [0.1, 0.5], 'anthropic:claude-haiku-4-5': [1, 5],
};
/** Coût en $ d'un appel (null si le tarif est inconnu). */
function costOf(provider, model, inTok, outTok, custom = {}) {
  const p = custom[`${provider}:${model}`] || PRICES[`${provider}:${model}`];
  if (!p) return null;
  return ((inTok || 0) * p[0] + (outTok || 0) * p[1]) / 1e6;
}
const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

const isCloud = (m) => /^cloud:[a-z]+:/.test(String(m || ''));
const parseModel = (m) => { const [, provider, ...rest] = String(m).split(':'); return { provider, id: rest.join(':') }; };

/** Garde uniquement les modèles de discussion dans la liste d'un fournisseur. */
function chatOnly(provider, ids) {
  const bad = /(embed|tts|whisper|audio|realtime|transcribe|image|dall-e|moderation|search|computer|codex|ocr|veo|imagen|aqa|learnlm|sora|babbage|davinci|instruct)/i;
  return ids.filter((id) => !bad.test(id) && (provider !== 'openai' || /^(gpt|o\d|chatgpt)/i.test(id))).map((id) => id.replace(/^models\//, ''));
}

module.exports = initCloud;
module.exports.chatOnly = chatOnly;
module.exports.costOf = costOf;
function initCloud({ ipcMain, getKey, setKey, logError }) {
  const keys = () => getKey('cloudKeys') || {};
  const state = () => getKey('cloudModels') || {}; // { [provider]: { all: [], enabled: [], seen: [], checkedAt } }
  const saveState = (s) => setKey('cloudModels', s);
  const controllers = new Map();

  /* Consommation du mois (clé « cloudUsage ») et plafond mensuel (réglage « cloudBudget », en $). */
  const usage = () => { const u = getKey('cloudUsage') || {}; return u.month === monthKey() ? u : { month: monthKey(), models: {} }; };
  const monthCost = () => Object.values(usage().models).reduce((s, m) => s + (m.cost || 0), 0);
  function record(provider, model, inTok, outTok) {
    const u = usage();
    const k = `${provider}:${model}`;
    const m = u.models[k] || { in: 0, out: 0, cost: 0, calls: 0, priced: true };
    const c = costOf(provider, model, inTok, outTok, getKey('cloudPrices') || {});
    u.models[k] = { in: m.in + (inTok || 0), out: m.out + (outTok || 0), cost: m.cost + (c || 0), calls: m.calls + 1, priced: m.priced && c != null };
    setKey('cloudUsage', u);
  }
  ipcMain.handle('cloud:usage', () => ({ ...usage(), total: monthCost(), budget: Number(getKey('settings')?.cloudBudget) || 0, prices: getKey('cloudPrices') || {} }));
  ipcMain.handle('cloud:setPrice', (_e, k, inP, outP) => {
    const p = { ...(getKey('cloudPrices') || {}) };
    if (inP == null && outP == null) delete p[k]; else p[k] = [Number(inP) || 0, Number(outP) || 0];
    setKey('cloudPrices', p);
    return true;
  });

  async function listModels(provider) {
    const key = keys()[provider];
    if (!key) throw new Error('Clé d’accès manquante');
    if (provider === 'anthropic') {
      const client = new Anthropic({ apiKey: key });
      const ids = [];
      for await (const m of client.models.list()) ids.push(m.id);
      return ids;
    }
    const r = await fetch(`${PROVIDERS[provider].base}/models`, { headers: { Authorization: `Bearer ${key}` } });
    if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
    const j = await r.json();
    return chatOnly(provider, (j.data || []).map((m) => m.id));
  }

  /** Rafraîchit la liste d'un fournisseur ; renvoie les modèles apparus depuis la dernière fois. */
  async function refresh(provider) {
    const all = (await listModels(provider)).sort();
    const s = state();
    const cur = s[provider] || { enabled: [], seen: [] };
    const fresh = all.filter((id) => !(cur.seen || []).includes(id));
    const first = !(cur.seen || []).length;
    const enabled = first ? all.filter((id) => (RECOMMENDED[provider] || []).includes(id)) : (cur.enabled || []).filter((id) => all.includes(id));
    saveState({ ...s, [provider]: { ...cur, all, enabled, seen: [...new Set([...(cur.seen || []), ...all])], checkedAt: Date.now(), newIds: first ? [] : fresh } });
    return first ? [] : fresh;
  }

  ipcMain.handle('cloud:status', () => {
    const k = keys();
    const s = state();
    return Object.fromEntries(Object.entries(PROVIDERS).map(([id, p]) => [id, {
      label: p.label, site: p.site, hasKey: !!k[id], keyHint: k[id] ? `…${k[id].slice(-4)}` : '',
      all: s[id]?.all || [], enabled: s[id]?.enabled || [], newIds: s[id]?.newIds || [], checkedAt: s[id]?.checkedAt || 0,
    }]));
  });
  ipcMain.handle('cloud:setKey', async (_e, provider, key) => {
    if (!PROVIDERS[provider]) return { ok: false, error: 'Fournisseur inconnu' };
    const k = { ...keys() };
    if (!key) { delete k[provider]; setKey('cloudKeys', k); const s = { ...state() }; delete s[provider]; saveState(s); return { ok: true }; }
    k[provider] = String(key).trim();
    setKey('cloudKeys', k);
    try { await refresh(provider); return { ok: true }; } catch (err) {
      const status = err.status || Number((/^(\d{3})\b/.exec(err.message) || [])[1]);
      if (status === 401 || status === 403) { // clé refusée : on ne la garde pas
        const k2 = { ...keys() }; delete k2[provider]; setKey('cloudKeys', k2);
        return { ok: false, error: `Clé refusée par ${PROVIDERS[provider].label} : vérifiez qu’elle est complète et active.` };
      }
      return { ok: false, error: `Clé enregistrée, mais ${PROVIDERS[provider].label} est injoignable pour l’instant (${String(err.message).slice(0, 80)}). Réessayez avec « Actualiser ».` };
    }
  });
  ipcMain.handle('cloud:refresh', async (_e, provider) => {
    const out = {};
    for (const p of provider ? [provider] : Object.keys(keys())) {
      try { out[p] = { ok: true, newIds: await refresh(p) }; } catch (err) { out[p] = { ok: false, error: err.message }; }
    }
    return out;
  });
  ipcMain.handle('cloud:enable', (_e, provider, id, on) => {
    const s = state();
    const cur = s[provider] || { enabled: [] };
    const enabled = on ? [...new Set([...(cur.enabled || []), id])] : (cur.enabled || []).filter((x) => x !== id);
    saveState({ ...s, [provider]: { ...cur, enabled, newIds: (cur.newIds || []).filter((x) => x !== id) } });
    return true;
  });

  /** Modèles en ligne activés, au format de « ai:models » (pour les sélecteurs de l'interface). */
  function enabledModels() {
    const k = keys();
    const s = state();
    return Object.keys(PROVIDERS).filter((p) => k[p]).flatMap((p) => (s[p]?.enabled || []).map((id) => ({
      name: `cloud:${p}:${id}`, label: id, provider: p, providerLabel: PROVIDERS[p].label, cloud: true, size: 0,
      capabilities: ['completion', 'tools', ...(p === 'mistral' && !/pixtral|medium|large/i.test(id) ? [] : ['vision'])],
    })));
  }

  /* --------------------------- Claude (SDK officiel) --------------------------- */
  function toAnthropic(body) {
    const system = body.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const msgs = [];
    let pending = [];
    let n = 0;
    const flushTools = () => { if (pending.length) { msgs.push({ role: 'user', content: pending }); pending = []; } };
    const ids = []; // identifiants des tool_use en attente de résultat, dans l'ordre
    for (const m of body.messages) {
      if (m.role === 'system') continue;
      if (m.role === 'tool') {
        pending.push({ type: 'tool_result', tool_use_id: ids.shift() || `call_${n++}`, content: String(m.content || '') });
        continue;
      }
      flushTools();
      if (m.role === 'assistant') {
        if (Array.isArray(m._raw) && m._raw.length) {
          msgs.push({ role: 'assistant', content: m._raw }); // blocs d'origine renvoyés tels quels (pensée préservée)
          m._raw.filter((b) => b.type === 'tool_use').forEach((b) => ids.push(b.id));
          continue;
        }
        const content = [];
        if (m.content) content.push({ type: 'text', text: m.content });
        for (const c of m.tool_calls || []) {
          const id = `call_${n++}`;
          ids.push(id);
          content.push({ type: 'tool_use', id, name: c.function?.name, input: typeof c.function?.arguments === 'string' ? JSON.parse(c.function.arguments || '{}') : (c.function?.arguments || {}) });
        }
        if (content.length) msgs.push({ role: 'assistant', content });
        continue;
      }
      const content = [...(m.images || []).map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), { type: 'text', text: m.content || '…' }];
      msgs.push({ role: 'user', content });
    }
    flushTools();
    const tools = (body.tools || []).map((t) => ({ name: t.function.name, description: t.function.description, input_schema: t.function.parameters }));
    return { system, messages: msgs, tools };
  }

  async function chatAnthropic(id, model, body, send, signal) {
    const client = new Anthropic({ apiKey: keys().anthropic });
    const { system, messages, tools } = toAnthropic(body);
    const params = {
      model, max_tokens: 64000, messages,
      ...(system ? { system } : {}),
      ...(tools.length ? { tools } : {}),
      ...(body.think ? { output_config: { effort: 'high' } } : {}),
    };
    const fb = FALLBACK_OK.test(model);
    const stream = fb
      ? client.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal })
      : client.messages.stream(params, { signal });
    stream.on('text', (t) => send({ id, content: t }));
    const msg = await stream.finalMessage();
    const u = msg.usage || {};
    record('anthropic', model, (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), u.output_tokens || 0);
    if (msg.stop_reason === 'refusal') {
      send({ id, content: '\n\n(Le modèle a refusé de répondre à cette demande.)', done: true, stats: { tokens: msg.usage?.output_tokens } });
      return;
    }
    const calls = msg.content.filter((b) => b.type === 'tool_use').map((b) => ({ function: { name: b.name, arguments: b.input || {} } }));
    send({
      id, content: '', done: true, tool_calls: calls.length ? calls : null, raw: msg.content,
      stats: { tokens: msg.usage?.output_tokens, durationMs: 0 },
    });
  }

  /* ------------------- GPT / Gemini / Mistral (format OpenAI) ------------------- */
  function toOpenAI(provider, body) {
    const msgs = [];
    const ids = [];
    let n = 0;
    for (const m of body.messages) {
      if (m.role === 'tool') { msgs.push({ role: 'tool', tool_call_id: ids.shift() || `call_${n++}`, content: String(m.content || '') }); continue; }
      if (m.role === 'assistant') {
        const tc = (m.tool_calls || []).map((c) => { const cid = `call_${n++}`; ids.push(cid); return { id: cid, type: 'function', function: { name: c.function?.name, arguments: typeof c.function?.arguments === 'string' ? c.function.arguments : JSON.stringify(c.function?.arguments || {}) } }; });
        msgs.push({ role: 'assistant', content: m.content || '', ...(tc.length ? { tool_calls: tc } : {}) });
        continue;
      }
      if (m.role === 'user' && m.images?.length) {
        msgs.push({ role: 'user', content: [{ type: 'text', text: m.content || '' }, ...m.images.map((d) => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${d}` } }))] });
        continue;
      }
      msgs.push({ role: m.role === 'system' && provider === 'openai' ? 'developer' : m.role, content: m.content || '' });
    }
    return msgs;
  }

  async function chatOpenAI(id, provider, model, body, send, signal) {
    const t0 = Date.now();
    const req = {
      model, stream: true, messages: toOpenAI(provider, body),
      ...(body.tools?.length ? { tools: body.tools } : {}),
      ...(provider === 'openai' ? { max_completion_tokens: 32000 } : { max_tokens: 8192 }),
      stream_options: { include_usage: true },
    };
    const r = await fetch(`${PROVIDERS[provider].base}/chat/completions`, {
      method: 'POST', signal, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${keys()[provider]}` }, body: JSON.stringify(req),
    });
    if (!r.ok) throw new Error(`${PROVIDERS[provider].label} : ${r.status} ${(await r.text()).slice(0, 300)}`);
    const dec = new TextDecoder();
    let buf = '';
    const calls = [];
    let tokens = 0;
    let inTokens = 0;
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        const s = line.trim();
        if (!s.startsWith('data:')) continue;
        const data = s.slice(5).trim();
        if (data === '[DONE]') continue;
        let j; try { j = JSON.parse(data); } catch { continue; }
        if (j.usage?.completion_tokens) tokens = j.usage.completion_tokens;
        if (j.usage?.prompt_tokens) inTokens = j.usage.prompt_tokens;
        const d = j.choices?.[0]?.delta;
        if (!d) continue;
        if (d.content) send({ id, content: d.content });
        for (const tc of d.tool_calls || []) {
          const i = tc.index ?? calls.length;
          calls[i] ||= { name: '', args: '' };
          if (tc.function?.name) calls[i].name += tc.function.name;
          if (tc.function?.arguments) calls[i].args += tc.function.arguments;
        }
      }
    }
    record(provider, model, inTokens, tokens);
    const tool_calls = calls.filter(Boolean).map((c) => { let a = {}; try { a = JSON.parse(c.args || '{}'); } catch { /* arguments incomplets */ } return { function: { name: c.name, arguments: a } }; });
    send({ id, content: '', done: true, tool_calls: tool_calls.length ? tool_calls : null, stats: { tokens, durationMs: Date.now() - t0 } });
  }

  /** Appelé par « ai:chat » quand le modèle est en ligne. */
  async function chat(id, body, send) {
    const { provider, id: model } = parseModel(body.model);
    const ctrl = new AbortController();
    controllers.set(id, ctrl);
    try {
      if (!keys()[provider]) throw new Error(`Aucune clé d’accès pour ${PROVIDERS[provider]?.label || provider} (Paramètres › Modèles).`);
      const budget = Number(getKey('settings')?.cloudBudget) || 0;
      if (budget > 0 && monthCost() >= budget) throw new Error(`plafond mensuel atteint (${monthCost().toFixed(2)} $ sur ${budget} $)`);
      if (provider === 'anthropic') await chatAnthropic(id, model, body, send, ctrl.signal);
      else await chatOpenAI(id, provider, model, body, send, ctrl.signal);
    } catch (err) {
      if (ctrl.signal.aborted) send({ id, content: '', done: true, aborted: true });
      else {
        const msg = err instanceof Anthropic.AuthenticationError ? 'clé d’accès refusée'
          : err instanceof Anthropic.RateLimitError ? 'limite d’utilisation atteinte, réessayez plus tard'
            : err instanceof Anthropic.APIError ? `erreur ${err.status} : ${err.message}` : String(err.message || err);
        logError('Modèle en ligne', `${body.model} : ${msg}`);
        send({ id, error: msg, done: true });
      }
    } finally { controllers.delete(id); }
  }
  const abort = (id) => { const c = controllers.get(id); if (c) { c.abort(); return true; } return false; };

  return { _toAnthropic: toAnthropic, _toOpenAI: toOpenAI, isCloud, chat, abort, enabledModels, refreshAll: () => Promise.all(Object.keys(keys()).map((p) => refresh(p).catch(() => []))) };
};
