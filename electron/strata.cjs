// Moteur Strata (strata-desktop, https://github.com/Niko1221/Strata) : serveur local au format OpenAI.
// Strata ne sert qu'un modèle à la fois, celui qu'elle a choisi parmi les modèles téléchargés chez elle : CLARA ne lui en impose
// aucun (« strata:auto ») et affiche le nom qu'elle annonce. L'adresse doit rester sur ce PC ; la clé (facultative) est un secret.
const fs = require('fs');
const path = require('path');

const MODEL = 'strata:auto';
// 47831 : application Strata (API publique, sans clé par défaut) ; 8080 : serveur lancé depuis son terminal.
const DEFAULT_PORTS = [47831, 8080];
const isStrata = (m) => /^strata:/.test(String(m || ''));

/** Adresse nettoyée (sans « /v1 » ni barre finale) ; null si elle n'est pas sur ce PC. */
function localBase(url) {
  let u; try { u = new URL(/^https?:\/\//i.test(String(url).trim()) ? String(url).trim() : `http://${String(url).trim()}`); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !/^(127\.0\.0\.1|localhost|\[::1\])$/.test(u.hostname) || u.username) return null;
  return u.origin;
}

/** Adresses à essayer, dans l'ordre : celle de l'utilisateur, le port réglé dans Strata, puis les ports habituels. Vide si l'adresse saisie est refusée. */
function candidates(url, port) {
  const own = String(url || '').trim() ? localBase(url) : undefined;
  if (own === null) return [];
  if (own && own !== 'http://127.0.0.1:8080') return [own]; // adresse choisie par l'utilisateur ; 8080 était la valeur par défaut de la 2.30.0
  return [...new Set([own, ...[port, ...DEFAULT_PORTS].filter(Boolean).map((p) => `http://127.0.0.1:${p}`)].filter(Boolean))];
}

/** Réponse de /v1/models → modèle chargé (ou prêt à l'être) par Strata. */
function readModel(j) {
  const list = (Array.isArray(j?.data) ? j.data : []).filter((x) => x?.owned_by === undefined || x.owned_by === 'strata'); // un autre programme peut occuper 8080
  const m = list.find((x) => (x.status?.value || x.status) === 'loaded') || list[0];
  if (!m?.id) return null;
  const seen = JSON.stringify([m.modalities, m.input_modalities, m.architecture, m.capabilities, m.meta?.modalities] ).toLowerCase();
  return { id: String(m.id), label: String(m.meta?.label || m.id), context: Number(m.context_length || m.max_model_len || m.meta?.n_ctx) || 0, vision: /image|vision/.test(seen), idle: /unloaded|sleep/i.test(String(m.status?.value || m.status || '')) };
}

/** Modèles présents dans le dossier de Strata : un sous-dossier par modèle ; « .part » = téléchargement en cours. */
function scanModels(dir) {
  let subs = []; try { subs = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch { return []; }
  return subs.map((d) => {
    let files = []; try { files = fs.readdirSync(path.join(dir, d.name)); } catch { /* dossier illisible */ }
    const partial = files.some((f) => /\.part$/i.test(f));
    const weights = files.filter((f) => /\.(strata|gguf)(\.part)?$/i.test(f)); if (!weights.length) return null;
    const size = weights.reduce((n, f) => { try { return n + fs.statSync(path.join(dir, d.name, f)).size; } catch { return n; } }, 0);
    return { name: d.name, ready: !partial, size };
  }).filter(Boolean);
}

/** Strata rend les arguments d'un outil dans un autre ordre que celui écrit par le modèle : remis dans l'ordre de la fiche, sinon elle relit tout. */
function orderArgs(messages, tools = []) {
  const order = Object.fromEntries((tools || []).map((t) => [t.function.name, Object.keys(t.function.parameters?.properties || {})]));
  const sort = (f) => {
    const a = f?.arguments; if (!a || typeof a !== 'object' || !order[f.name]) return f;
    return { ...f, arguments: Object.fromEntries([...order[f.name].filter((k) => k in a), ...Object.keys(a).filter((k) => !order[f.name].includes(k))].map((k) => [k, a[k]])) };
  };
  return messages.map((m) => (m.tool_calls ? { ...m, tool_calls: m.tool_calls.map((c) => ({ ...c, function: sort(c.function) })) } : m));
}

/** Demande de CLARA → demande au format OpenAI. */
function toRequest(body, messages, model = 'strata') {
  return {
    model, stream: true, stream_options: { include_usage: true }, messages,
    ...(body.tools?.length ? { tools: body.tools } : {}),
    ...(body.format === 'json' ? { response_format: { type: 'json_object' } } : {}),
    ...(body.options?.temperature != null ? { temperature: body.options.temperature } : {}),
    ...(body.options?.num_predict > 0 ? { max_tokens: body.options.num_predict } : {}),
    reasoning_effort: body.think ? 'medium' : 'none',
  };
}

/** Lit un flux SSE au format OpenAI. `onDelta({ content, thinking })` au fil de l'eau ; renvoie les appels d'outils et les jetons. */
async function readStream(stream, onDelta) {
  const dec = new TextDecoder(); let buf = ''; const calls = []; let tokens = 0;
  const line = (l) => {
    const s = l.trim(); if (!s.startsWith('data:')) return;
    const data = s.slice(5).trim(); if (data === '[DONE]') return;
    let j; try { j = JSON.parse(data); } catch { return; }
    if (j.error) throw new Error(j.error.message || String(j.error));
    if (j.usage?.completion_tokens) tokens = j.usage.completion_tokens;
    const d = j.choices?.[0]?.delta; if (!d) return;
    const thinking = d.reasoning_content || d.reasoning || '';
    if (d.content || thinking) onDelta({ content: d.content || '', thinking });
    for (const tc of d.tool_calls || []) {
      const i = tc.index ?? calls.length; calls[i] ||= { name: '', args: '' };
      if (tc.function?.name) calls[i].name += tc.function.name;
      if (tc.function?.arguments) calls[i].args += tc.function.arguments;
    }
  };
  for await (const chunk of stream) { buf += dec.decode(chunk, { stream: true }); const l = buf.split('\n'); buf = l.pop(); l.forEach(line); }
  if (buf) line(buf);
  const tool_calls = calls.filter(Boolean).map((c) => { let a = {}; try { a = JSON.parse(c.args || '{}'); } catch { /* arguments incomplets */ } return { function: { name: c.name, arguments: a } }; });
  return { tokens, tool_calls: tool_calls.length ? tool_calls : null };
}

const SILENCE = 180000; // chargement du modèle (~50 s) + lecture d'une longue demande (~70 s) : au-delà, Strata est bloquée
const MISSING = 'Strata n’est pas installée sur ce PC : CLARA en a besoin pour répondre (strata-desktop, sur GitHub).';
const OFF = 'Strata ne répond pas. Ouvrez Strata, lancez un modèle, puis réessayez.';
const explain = (status, text) => (status === 401 || status === 403 ? 'Strata demande sa clé : collez-la dans Paramètres › Modèles › Moteur.'
  : status === 503 ? 'Strata n’a pas pu charger son modèle : la carte graphique est occupée par un autre programme.' : `Strata : erreur ${status} ${String(text).slice(0, 200)}`);

function initStrata({ ipcMain, getKey, setKey, toMessages, logError, launch }) {
  const controllers = new Map(); let primeId = null; // lecture d'avance des consignes : toute vraie demande passe devant
  const prefPort = () => { try { return Number(JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA || '', 'Strata', 'shell-prefs.json'), 'utf8').replace(/^\uFEFF/, '')).port) || 0; } catch { return 0; } };
  const headers = () => { const k = getKey('strataKey'); return { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }; };
  const exe = () => { const f = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Strata', 'strata-desktop.exe'); return fs.existsSync(f) ? f : null; };
  const modelsDir = () => {
    try { const d = JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA || '', 'Strata', 'app-settings.json'), 'utf8')).data_dir; return d ? path.join(d, 'Models') : null; } catch { return null; }
  };

  /** Cherche le serveur : la première adresse où Strata annonce un modèle l'emporte. */
  async function find() {
    const urls = candidates(getKey('settings')?.strataUrl || process.env.CLARA_STRATA_URL, prefPort()); // variable : tests
    if (!urls.length) return { error: 'Adresse refusée : Strata doit tourner sur ce PC (127.0.0.1).' };
    let best = { error: exe() ? OFF : MISSING };
    for (const url of urls) {
      try {
        const r = await fetch(`${url}/v1/models`, { headers: headers(), redirect: 'error', signal: AbortSignal.timeout(4000) });
        if (r.status === 401 || r.status === 403) { best = { needKey: true, error: explain(r.status) }; continue; }
        const j = r.ok ? await r.json() : null; const model = readModel(j);
        if (model) return { url, model };
        if (j?.object === 'list' && !best.needKey) best = { error: 'Strata est ouverte, mais aucun modèle n’est lancé. Lancez-en un dans Strata.' };
      } catch { /* rien à cette adresse */ }
    }
    return best;
  }

  async function status() {
    const f = await find();
    return { installed: !!exe(), hasKey: !!getKey('strataKey'), downloaded: scanModels(modelsDir() || ''), up: !!f.model, needKey: !!f.needKey, model: f.model || null, url: f.url || '', error: f.error };
  }

  /** Entrée pour la liste des modèles. */
  async function entry() {
    const s = await status();
    return { name: MODEL, strata: true, size: 0, up: s.up, label: s.model?.label || '', downloaded: s.downloaded, context: s.model?.context || 0, capabilities: ['completion', 'tools', 'thinking', ...(s.model?.vision ? ['vision'] : [])] };
  }

  async function chat(id, body, send) {
    if (primeId) controllers.get(primeId)?.abort();
    primeId = body.prime ? id : null;
    const ctrl = new AbortController(); controllers.set(id, ctrl); const t0 = Date.now(); let first = 0;
    let stuck = false; const guard = setTimeout(() => { stuck = true; ctrl.abort(); }, SILENCE);
    try {
      const { url, model, error } = await find(); if (!url) throw new Error(error);
      let r;
      try { r = await fetch(`${url}/v1/chat/completions`, { method: 'POST', redirect: 'error', signal: ctrl.signal, headers: headers(), body: JSON.stringify(toRequest(body, toMessages({ ...body, messages: orderArgs(body.messages, body.tools) }), model.id)) }); }
      catch (e) { if (ctrl.signal.aborted) throw e; throw new Error(OFF); }
      if (!r.ok) throw new Error(explain(r.status, await r.text()));
      const out = await readStream(r.body, (d) => { if (!first) { first = Date.now(); clearTimeout(guard); } send({ id, ...d }); });
      send({ id, content: '', done: true, tool_calls: out.tool_calls, stats: { tokens: out.tokens, durationMs: Date.now() - (first || t0), promptMs: (first || Date.now()) - t0 } });
    } catch (e) {
      if (stuck) send({ id, error: 'Strata ne répond plus depuis 3 minutes. Relancez son modèle dans Strata.', done: true });
      else if (ctrl.signal.aborted) send({ id, content: '', done: true, aborted: true });
      else { logError('Strata', e.message); send({ id, error: String(e.message || e), done: true }); }
    } finally { clearTimeout(guard); controllers.delete(id); if (primeId === id) primeId = null; }
  }

  ipcMain.handle('strata:status', status);
  ipcMain.handle('strata:setKey', (_e, key) => { setKey('strataKey', String(key || '').trim().slice(0, 400)); return status(); });
  ipcMain.handle('strata:open', () => { const f = exe(); if (!f) return { ok: false, error: MISSING }; launch(f); return { ok: true }; });
  return { isStrata, chat, entry, abort: (id) => { const c = controllers.get(id); if (c) c.abort(); return !!c; } };
}

module.exports = initStrata;
Object.assign(module.exports, { MODEL, isStrata, localBase, candidates, readModel, scanModels, orderArgs, toRequest, readStream });
