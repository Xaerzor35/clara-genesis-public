// Parler à CLARA depuis Telegram : bot personnel créé par l'utilisateur (@BotFather), interrogé par « long polling »
// (aucun serveur ni port ouvert). Seules les discussions jumelées avec un code à usage unique sont écoutées.
// Jeton : clé secrète `telegramToken` ; état (discussions jumelées, activation) : clé `telegramState`.
// Les demandes arrivent dans CLARA comme celles du compagnon mobile (`remote:ask`), marquées « à distance » :
// les outils sensibles (commandes, fichiers, MCP avec confirmation) y sont refusés.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/** Pièce jointe d'un message Telegram : { fileId, name, kind: 'voice' | 'image' | 'doc', size } ou null. */
function attachmentOf(msg) {
  if (msg.voice) return { fileId: msg.voice.file_id, name: `vocal-${msg.date}.ogg`, kind: 'voice', size: msg.voice.file_size, mime: msg.voice.mime_type || 'audio/ogg' };
  if (msg.audio) return { fileId: msg.audio.file_id, name: msg.audio.file_name || `audio-${msg.date}.mp3`, kind: 'voice', size: msg.audio.file_size, mime: msg.audio.mime_type || 'audio/mpeg' };
  if (msg.photo?.length) { const p = msg.photo[msg.photo.length - 1]; return { fileId: p.file_id, name: `photo-${msg.date}.jpg`, kind: 'image', size: p.file_size, mime: 'image/jpeg' }; }
  if (msg.document) {
    const name = safeName(msg.document.file_name || `fichier-${msg.date}`);
    return { fileId: msg.document.file_id, name, kind: /^image\//.test(msg.document.mime_type || '') ? 'image' : 'doc', size: msg.document.file_size, mime: msg.document.mime_type || '' };
  }
  return null;
}
/** Nom de fichier sans caractère interdit ni chemin. */
const safeName = (n) => path.basename(String(n || 'fichier')).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120) || 'fichier';

/** Découpe une réponse pour Telegram (4096 caractères max par message), de préférence sur les paragraphes. */
function splitMessage(text, max = 4000) {
  const out = [];
  let rest = String(text || '').trim() || '…';
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n\n', max);
    if (cut < max / 2) cut = rest.lastIndexOf('\n', max);
    if (cut < max / 2) cut = rest.lastIndexOf(' ', max);
    if (cut < max / 2) cut = max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  out.push(rest);
  return out;
}

/** Code de jumelage reconnu dans « /start 123456 » ou « 123456 ». */
const pairCodeIn = (text) => (String(text || '').match(/^\s*(?:\/start\s+)?(\d{6})\s*$/) || [])[1] || null;

const PAIR_MAX_MISSES = 5;
/**
 * Essai de jumelage d'un inconnu. Bon code encore valable → relié, code consommé. Après 5 codes faux, le code est
 * annulé (il faut en afficher un nouveau) : on ne peut pas essayer le million de combinaisons. Message sans code : rien ne change.
 */
function pairTry(pair, code, now = Date.now()) {
  if (!pair || now >= pair.until) return { ok: false, pair: null };
  if (!code) return { ok: false, pair };
  if (code === pair.code) return { ok: true, pair: null };
  const misses = (pair.misses || 0) + 1;
  return { ok: false, pair: misses >= PAIR_MAX_MISSES ? null : { ...pair, misses } };
}

module.exports = function telegram({ ipcMain, getKey, setKey, getWin, logError, dataDir }) {
  const API = (m) => `https://api.telegram.org/bot${getKey('telegramToken')}/${m}`;
  const state = () => getKey('telegramState') || { enabled: false, chats: [], offset: 0, notify: true };
  const save = (patch) => setKey('telegramState', { ...state(), ...patch });
  let pair = null; // { code, until }
  let running = false;
  let lastError = '';
  let bot = null;
  const pending = new Map();
  const warned = new Set();

  async function api(method, body, timeoutMs = 20000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const r = await fetch(API(method), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), signal: ctrl.signal });
      const j = await r.json();
      if (!j.ok) throw new Error(j.description || `Telegram ${r.status}`);
      return j.result;
    } finally { clearTimeout(t); }
  }
  const sendText = async (chatId, text) => { for (const part of splitMessage(text)) await api('sendMessage', { chat_id: chatId, text: part }).catch((e) => logError('Telegram', e.message)); };
  /** Envoie un vocal (OGG Opus → bulle vocale ; autre format → fichier audio). */
  async function sendVoice(chatId, v) {
    const buf = Buffer.from(String(v.data || ''), 'base64');
    if (!buf.length || buf.length > 20 * 1024 * 1024) return;
    const form = new FormData();
    form.append('chat_id', String(chatId));
    const isOgg = v.mime === 'audio/ogg';
    form.append(isOgg ? 'voice' : 'document', new Blob([buf], { type: v.mime }), `clara.${v.ext || 'ogg'}`);
    if (isOgg && v.seconds) form.append('duration', String(v.seconds));
    const r = await fetch(API(isOgg ? 'sendVoice' : 'sendDocument'), { method: 'POST', body: form }).then((x) => x.json()).catch((e) => ({ description: e.message }));
    if (!r.ok) logError('Telegram', r.description || 'envoi du vocal impossible');
  }
  const send = async (chatId, answer) => {
    if (answer && typeof answer === 'object') { await sendText(chatId, answer.text); if (answer.voice) await sendVoice(chatId, answer.voice); return; }
    await sendText(chatId, answer);
  };

  /** Télécharge une pièce jointe (20 Mo max, limite de Telegram) dans <données>/inbox. */
  async function download(att) {
    if (att.size && att.size > 20 * 1024 * 1024) throw new Error('Fichier trop volumineux (20 Mo maximum par Telegram).');
    const f = await api('getFile', { file_id: att.fileId });
    const r = await fetch(`https://api.telegram.org/file/bot${getKey('telegramToken')}/${f.file_path}`);
    if (!r.ok) throw new Error('Téléchargement impossible (' + r.status + ')');
    const buf = Buffer.from(await r.arrayBuffer());
    const dir = path.join(dataDir(), 'inbox');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(3).toString('hex')}-${safeName(att.name)}`);
    fs.writeFileSync(file, buf);
    return { kind: att.kind, name: safeName(att.name), path: file, mime: att.mime, ...(att.kind !== 'doc' && buf.length < 12 * 1024 * 1024 ? { data: buf.toString('base64') } : {}) };
  }

  function askClara(text, chatId, file) {
    const w = getWin();
    if (!w) return Promise.resolve('CLARA n’est pas prête, réessayez dans un instant.');
    const id = 'tg' + crypto.randomBytes(6).toString('hex');
    const typing = setInterval(() => api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {}), 4500);
    api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});
    return new Promise((resolve) => {
      const t = setTimeout(() => { pending.delete(id); resolve('Désolée, la réponse a pris trop de temps.'); }, 240000);
      pending.set(id, (answer, extra) => { clearTimeout(t); resolve(extra?.voice ? { text: answer, voice: extra.voice } : answer); });
      w.webContents.send('remote:ask', { id, text: String(text).slice(0, 4000), source: 'telegram', ...(file ? { file } : {}) });
    }).finally(() => clearInterval(typing));
  }
  ipcMain.on('remote:answer', (_e, id, text, extra) => { const p = pending.get(id); if (p) { pending.delete(id); p(text, extra); } });

  async function handle(msg) {
    const chat = msg.chat?.id;
    const text = msg.text || msg.caption || '';
    if (!chat) return;
    const st = state();
    const known = st.chats.some((c) => c.id === chat);
    const code = pairCodeIn(text);
    if (!known) {
      const tried = pairTry(pair, code);
      pair = tried.pair;
      if (tried.ok) {
        const name = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ') || msg.chat.title || 'Telegram';
        save({ chats: [...st.chats, { id: chat, name, at: Date.now() }] });
        getWin()?.webContents.send('telegram:changed');
        return send(chat, `Bonjour ${msg.from?.first_name || ''} ! Cette discussion est maintenant reliée à CLARA. Écrivez-moi comme dans l'application.\n/oublier pour délier cette discussion.`);
      }
      if (!warned.has(chat)) { warned.add(chat); return send(chat, 'Ce bot est privé. Pour le relier, ouvrez CLARA › Intégrations › Telegram et envoyez le code affiché.'); }
      return;
    }
    if (/^\/oublier\b/i.test(text)) {
      save({ chats: st.chats.filter((c) => c.id !== chat) });
      getWin()?.webContents.send('telegram:changed');
      return send(chat, 'Discussion déliée. CLARA ne lira plus vos messages ici.');
    }
    if (/^\/start\b/i.test(text)) return send(chat, 'Je vous écoute !');
    const att = attachmentOf(msg);
    if (att) {
      let file;
      try { file = await download(att); } catch (e) { return send(chat, 'Je n’ai pas pu récupérer ce fichier : ' + e.message); }
      return send(chat, await askClara(msg.caption || '', chat, file));
    }
    if (!text.trim()) return send(chat, 'Envoyez-moi un texte, un vocal, une photo ou un document.');
    await send(chat, await askClara(text, chat));
  }

  async function loop() {
    if (running) return;
    running = true;
    while (state().enabled && getKey('telegramToken')) {
      try {
        const updates = await api('getUpdates', { offset: state().offset || 0, timeout: 50, allowed_updates: ['message'] }, 65000);
        lastError = '';
        for (const u of updates) {
          save({ offset: u.update_id + 1 });
          if (u.message) handle(u.message).catch((e) => logError('Telegram', e.message));
        }
      } catch (e) {
        lastError = e.name === 'AbortError' ? '' : e.message;
        if (lastError) { logError('Telegram', lastError); await new Promise((r) => setTimeout(r, /Unauthorized|Not Found/i.test(lastError) ? 60000 : 10000)); }
      }
    }
    running = false;
  }

  const status = () => ({ enabled: !!state().enabled, hasToken: !!getKey('telegramToken'), bot, chats: state().chats.map((c) => ({ id: c.id, name: c.name, at: c.at })),
    notify: state().notify !== false, running, error: lastError, pairCode: pair && Date.now() < pair.until ? pair.code : null });

  ipcMain.handle('telegram:status', () => status());
  ipcMain.handle('telegram:setToken', async (_e, token) => {
    const t = String(token || '').trim();
    if (!t) { setKey('telegramToken', undefined); save({ enabled: false }); bot = null; return status(); }
    if (!/^\d+:[\w-]{30,}$/.test(t)) return { ...status(), error: 'Ce jeton ne ressemble pas à un jeton de bot Telegram (123456:ABC…).' };
    const prev = getKey('telegramToken');
    setKey('telegramToken', t);
    try { const me = await api('getMe'); bot = me.username; save({ offset: 0 }); return status(); } catch (e) { setKey('telegramToken', prev); return { ...status(), error: 'Jeton refusé par Telegram : ' + e.message }; }
  });
  ipcMain.handle('telegram:enable', (_e, on) => { save({ enabled: !!on }); if (on) loop(); return status(); });
  ipcMain.handle('telegram:notify', (_e, on) => { save({ notify: !!on }); return status(); });
  ipcMain.handle('telegram:pair', () => { pair = { code: String(crypto.randomInt(100000, 1000000)), until: Date.now() + 10 * 60000, misses: 0 }; return status(); });
  ipcMain.handle('telegram:unpair', (_e, id) => { save({ chats: state().chats.filter((c) => c.id !== id) }); return status(); });

  /** Relaie une notification (rappel, routine…) vers les discussions jumelées, si l'utilisateur l'a choisi. */
  function forward(title, body) {
    const st = state();
    if (!st.enabled || st.notify === false || !getKey('telegramToken')) return;
    for (const c of st.chats) send(c.id, `🔔 ${title}\n${body || ''}`.trim());
  }

  setTimeout(() => {
    if (state().enabled && getKey('telegramToken')) { api('getMe').then((me) => { bot = me.username; }).catch(() => {}); loop(); }
  }, 8000);
  return { forward };
};

module.exports.splitMessage = splitMessage;
module.exports.pairCodeIn = pairCodeIn;
module.exports.pairTry = pairTry;
module.exports.attachmentOf = attachmentOf;
module.exports.safeName = safeName;
