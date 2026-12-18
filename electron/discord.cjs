// Parler à CLARA depuis Discord : bot personnel (portail développeurs Discord), en messages privés et, si
// l'utilisateur le choisit, dans UN serveur : mention, salon de notes, salon d'annonces, commandes « / » (voir discordGuild.cjs).
// Connexion sortante à la passerelle WebSocket de Discord (aucun port ouvert). Seules les personnes jumelées
// par un code à usage unique sont écoutées. Jeton : clé secrète `discordToken` ; état : `discordState`.
// Les demandes arrivent comme celles de Telegram (`remote:ask`, source « discord ») : outils sensibles refusés.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { splitMessage, pairCodeIn, pairTry, safeName } = require('./telegram.cjs');
const { COMMANDS, cleanSalons, intentsFor, routeGuild, optionsOf, components, guessSalons } = require('./discordGuild.cjs');

const API = 'https://discord.com/api/v10';
const NO_PING = { parse: [] }; // une réponse de l'IA ne doit jamais notifier @everyone ni quelqu'un d'autre

/** Type de pièce jointe Discord → 'voice' | 'image' | 'doc'. */
function attachmentKind(a) {
  const t = a.content_type || '';
  if (a.waveform || /^audio\//.test(t)) return 'voice';
  if (/^image\//.test(t)) return 'image';
  return 'doc';
}

module.exports = function discord({ ipcMain, getKey, setKey, getWin, logError, dataDir }) {
  const state = () => getKey('discordState') || { enabled: false, users: [], notify: true };
  const save = (patch) => setKey('discordState', { ...state(), ...patch });
  const token = () => getKey('discordToken');
  let ws = null; let beat = null; let seq = null; let bot = null; let lastError = ''; let connected = false; let retry = null;
  let pair = null;
  let botId = ''; let appId = ''; let contentDenied = false;
  const salons = () => cleanSalons(state().salons);
  const pending = new Map();
  const warned = new Set();
  const dmChannels = new Map(); // userId → channelId

  async function rest(method, route, body) {
    const r = await fetch(API + route, { method, headers: { Authorization: `Bot ${token()}`, 'Content-Type': 'application/json', 'User-Agent': 'DiscordBot (local, 1.0)' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 204) return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.message || `Discord ${r.status}`);
    return j;
  }
  const sendText = async (channelId, text, buttons) => {
    const parts = splitMessage(text, 1900);
    for (let i = 0; i < parts.length; i++) {
      await rest('POST', `/channels/${channelId}/messages`, { content: parts[i], allowed_mentions: NO_PING, ...(buttons?.length && i === parts.length - 1 ? { components: components(buttons) } : {}) })
        .catch((e) => logError('Discord', e.message));
    }
  };
  async function sendFile(channelId, v) {
    const buf = Buffer.from(String(v.data || ''), 'base64');
    if (!buf.length || buf.length > 8 * 1024 * 1024) return;
    const form = new FormData();
    form.append('payload_json', JSON.stringify({ content: '' }));
    form.append('files[0]', new Blob([buf], { type: v.mime }), `clara.${v.ext || 'ogg'}`);
    const r = await fetch(API + `/channels/${channelId}/messages`, { method: 'POST', headers: { Authorization: `Bot ${token()}`, 'User-Agent': 'DiscordBot (local, 1.0)' }, body: form }).catch((e) => ({ ok: false, statusText: e.message }));
    if (!r.ok) logError('Discord', 'envoi du vocal impossible : ' + (r.status || r.statusText));
  }
  const send = async (channelId, answer) => {
    if (answer && typeof answer === 'object') { await sendText(channelId, answer.text, answer.buttons); if (answer.voice) await sendFile(channelId, answer.voice); return; }
    await sendText(channelId, answer);
  };
  async function dmChannel(userId) {
    if (!dmChannels.has(userId)) dmChannels.set(userId, (await rest('POST', '/users/@me/channels', { recipient_id: userId })).id);
    return dmChannels.get(userId);
  }

  async function download(a) {
    if (a.size > 25 * 1024 * 1024) throw new Error('Fichier trop volumineux (25 Mo maximum).');
    const r = await fetch(a.url);
    if (!r.ok) throw new Error('Téléchargement impossible (' + r.status + ')');
    const buf = Buffer.from(await r.arrayBuffer());
    const dir = path.join(dataDir(), 'inbox');
    fs.mkdirSync(dir, { recursive: true });
    const name = safeName(a.filename);
    const file = path.join(dir, `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(3).toString('hex')}-${name}`);
    fs.writeFileSync(file, buf);
    const kind = attachmentKind(a);
    return { kind, name, path: file, mime: a.content_type || '', ...(kind !== 'doc' && buf.length < 12 * 1024 * 1024 ? { data: buf.toString('base64') } : {}) };
  }

  /** Commande simple (tâche, agenda, note…) traitée par l'interface, sans passer par l'IA. */
  function runCommand(command) {
    const w = getWin();
    if (!w) return Promise.resolve('CLARA n’est pas prête, réessayez dans un instant.');
    const id = 'dc' + crypto.randomBytes(6).toString('hex');
    return new Promise((resolve) => {
      const t = setTimeout(() => { pending.delete(id); resolve('Désolée, la réponse a pris trop de temps.'); }, 240000);
      pending.set(id, (answer, extra) => { clearTimeout(t); resolve(extra ? { text: answer, ...extra } : answer); });
      w.webContents.send('remote:ask', { id, text: '', source: 'discord', salon: !!command.salon, command });
    });
  }

  function askClara(text, channelId, file, salon = false) {
    const w = getWin();
    if (!w) return Promise.resolve('CLARA n’est pas prête, réessayez dans un instant.');
    const id = 'dc' + crypto.randomBytes(6).toString('hex');
    const typing = setInterval(() => rest('POST', `/channels/${channelId}/typing`).catch(() => {}), 8000);
    rest('POST', `/channels/${channelId}/typing`).catch(() => {});
    return new Promise((resolve) => {
      const t = setTimeout(() => { pending.delete(id); resolve('Désolée, la réponse a pris trop de temps.'); }, 240000);
      pending.set(id, (answer, extra) => { clearTimeout(t); resolve(extra?.voice ? { text: answer, voice: extra.voice } : answer); });
      w.webContents.send('remote:ask', { id, text: String(text).slice(0, 4000), source: 'discord', salon, ...(file ? { file } : {}) });
    }).finally(() => clearInterval(typing));
  }
  ipcMain.on('remote:answer', (_e, id, text, extra) => { const p = pending.get(id); if (p) { pending.delete(id); p(text, extra); } });

  /** Message d'un serveur : seulement le serveur choisi, les personnes reliées, une mention ou le salon de notes. */
  async function onGuildMessage(m) {
    const r = routeGuild(m, state().salons, state().users, botId);
    if (!r) return;
    if (r.kind === 'note') {
      const a = await runCommand({ name: 'note', options: { texte: r.text }, salon: true });
      const ok = typeof a === 'object' ? a.ok !== false : !/^Désolée|pas prête/.test(a);
      await rest('PUT', `/channels/${m.channel_id}/messages/${m.id}/reactions/${encodeURIComponent(ok ? '✅' : '⚠️')}/@me`).catch((e) => logError('Discord', 'réaction : ' + e.message));
      return;
    }
    let file;
    if (m.attachments?.[0]) { try { file = await download(m.attachments[0]); } catch (e) { await send(m.channel_id, 'Je n’ai pas pu récupérer ce fichier : ' + e.message); return; } }
    await send(m.channel_id, await askClara(r.text, m.channel_id, file, true));
  }

  /** Commandes « / » et boutons. Réponse visible seulement par la personne dans un serveur. */
  async function onInteraction(i) {
    const user = i.member?.user || i.user;
    const cb = (type, data) => rest('POST', `/interactions/${i.id}/${i.token}/callback`, { type, ...(data ? { data } : {}) });
    const flags = i.guild_id ? 64 : 0;
    const known = state().users.some((u) => u.id === user?.id);
    if (!known || (i.guild_id && i.guild_id !== salons().guild)) {
      await cb(4, { content: known ? 'Ce serveur n’est pas relié. Choisissez-le dans CLARA › Intégrations › Discord › Salons.' : 'Ce bot est privé. Pour le relier : CLARA › Intégrations › Discord.', flags: 64 });
      return;
    }
    const edit = async (a) => {
      const r = typeof a === 'object' && a ? a : { text: a };
      const parts = splitMessage(r.text || 'Fait.', 1900);
      await rest('PATCH', `/webhooks/${appId}/${i.token}/messages/@original`, { content: parts[0], allowed_mentions: NO_PING, components: components(r.buttons) });
      for (const p of parts.slice(1)) await rest('POST', `/webhooks/${appId}/${i.token}`, { content: p, flags, allowed_mentions: NO_PING });
    };
    if (i.type === 2) { await cb(5, { flags }); await edit(await runCommand({ name: i.data.name, options: optionsOf(i.data), salon: !!i.guild_id })); }
    else if (i.type === 3) { await cb(6); await edit(await runCommand({ name: 'bouton', button: i.data.custom_id, salon: !!i.guild_id })); }
  }
  async function registerCommands() {
    const hash = crypto.createHash('sha1').update(appId + JSON.stringify(COMMANDS)).digest('hex');
    if (!appId || state().cmdHash === hash) return;
    // Si le type d'installation « utilisateur » n'est pas coché sur le portail, Discord refuse ces champs : on s'en passe.
    await rest('PUT', `/applications/${appId}/commands`, COMMANDS)
      .catch(() => rest('PUT', `/applications/${appId}/commands`, COMMANDS.map(({ contexts, integration_types, ...c }) => c)));
    save({ cmdHash: hash });
  }

  async function onMessage(m) {
    if (m.author?.bot) return;
    if (m.guild_id) return onGuildMessage(m);
    const user = m.author.id;
    const ch = m.channel_id;
    const st = state();
    const known = st.users.some((u) => u.id === user);
    const text = m.content || '';
    if (!known) {
      const code = pairCodeIn(text);
      const tried = pairTry(pair, code);
      pair = tried.pair;
      if (tried.ok) {
        save({ users: [...st.users, { id: user, name: m.author.global_name || m.author.username, at: Date.now() }] });
        dmChannels.set(user, ch);
        getWin()?.webContents.send('discord:changed');
        return send(ch, `Bonjour ${m.author.global_name || m.author.username} ! Vous êtes relié(e) à CLARA. Écrivez-moi ici comme dans l'application.\n!oublier pour vous délier.`);
      }
      if (!warned.has(user)) { warned.add(user); return send(ch, 'Ce bot est privé. Pour le relier, ouvrez CLARA › Intégrations › Discord et envoyez le code affiché.'); }
      return;
    }
    dmChannels.set(user, ch);
    if (/^!oublier\b/i.test(text)) {
      save({ users: st.users.filter((u) => u.id !== user) });
      getWin()?.webContents.send('discord:changed');
      return send(ch, 'Vous êtes délié(e). CLARA ne lira plus vos messages ici.');
    }
    const att = m.attachments?.[0];
    if (att) {
      let file;
      try { file = await download(att); } catch (e) { return send(ch, 'Je n’ai pas pu récupérer ce fichier : ' + e.message); }
      return send(ch, await askClara(text, ch, file));
    }
    if (!text.trim()) return;
    await send(ch, await askClara(text, ch));
  }

  function stop() {
    clearInterval(beat); clearTimeout(retry); beat = null; connected = false;
    if (ws) { try { ws.onclose = null; ws.close(); } catch { /* déjà fermée */ } ws = null; }
  }
  async function connect() {
    stop();
    if (!state().enabled || !token()) return;
    try {
      const g = await rest('GET', '/gateway/bot');
      ws = new WebSocket(`${g.url}/?v=10&encoding=json`);
    } catch (e) { lastError = /401|Unauthorized/i.test(e.message) ? 'Jeton refusé par Discord : il a été changé ou supprimé. Copiez-en un nouveau depuis le portail développeur de Discord (Bot › Reset Token), puis collez-le ici.' : e.message; logError('Discord', e.message); retry = setTimeout(connect, /401|Unauthorized/i.test(e.message) ? 300000 : 30000); return; }
    ws.onmessage = (ev) => {
      let p; try { p = JSON.parse(ev.data); } catch { return; }
      if (p.s != null) seq = p.s;
      if (p.op === 10) {
        clearInterval(beat);
        beat = setInterval(() => ws?.readyState === 1 && ws.send(JSON.stringify({ op: 1, d: seq })), p.d.heartbeat_interval);
        ws.send(JSON.stringify({ op: 2, d: { token: token(), intents: intentsFor(state().salons, contentDenied), properties: { os: 'windows', browser: 'clara', device: 'clara' } } }));
      } else if (p.op === 1) ws.send(JSON.stringify({ op: 1, d: seq }));
      else if (p.op === 7 || p.op === 9) { ws.close(); }
      else if (p.op === 0 && p.t === 'READY') {
        bot = p.d.user?.username; botId = p.d.user?.id || ''; appId = p.d.application?.id || ''; connected = true; lastError = '';
        registerCommands().catch((e) => logError('Discord', 'commandes : ' + e.message));
        getWin()?.webContents.send('discord:changed'); }
      else if (p.op === 0 && p.t === 'INTERACTION_CREATE') onInteraction(p.d).catch((e) => logError('Discord', 'commande : ' + e.message));
      else if (p.op === 0 && p.t === 'MESSAGE_CREATE') onMessage(p.d).catch((e) => logError('Discord', e.message));
    };
    ws.onerror = () => { lastError = 'Connexion à Discord interrompue.'; };
    ws.onclose = (ev) => {
      clearInterval(beat); connected = false;
      if (ev.code === 4004) { lastError = 'Jeton refusé par Discord.'; return; }
      if (ev.code === 4014 && salons().notes && !contentDenied) { contentDenied = true; getWin()?.webContents.send('discord:changed'); retry = setTimeout(connect, 2000); return; }
      if (ev.code === 4014) { lastError = 'Intention « messages privés » non autorisée pour ce bot.'; return; }
      if (state().enabled) retry = setTimeout(connect, 15000);
    };
  }

  const status = () => ({ enabled: !!state().enabled, hasToken: !!token(), bot, connected, error: lastError, notify: state().notify !== false, salons: salons(), contentDenied, appId,
    users: state().users.map((u) => ({ id: u.id, name: u.name, at: u.at })), pairCode: pair && Date.now() < pair.until ? pair.code : null });

  ipcMain.handle('discord:status', () => status());
  ipcMain.handle('discord:setToken', async (_e, t) => {
    const v = String(t || '').trim();
    if (!v) { stop(); setKey('discordToken', undefined); save({ enabled: false }); bot = null; return status(); }
    const prev = token();
    setKey('discordToken', v);
    try { const me = await rest('GET', '/users/@me'); bot = me.username; lastError = ''; if (state().enabled) connect(); return status(); } catch (e) { setKey('discordToken', prev); return { ...status(), error: 'Jeton refusé par Discord : ' + e.message }; }
  });
  ipcMain.handle('discord:enable', (_e, on) => { save({ enabled: !!on }); if (on) connect(); else stop(); return status(); });
  ipcMain.handle('discord:notify', (_e, on) => { save({ notify: !!on }); return status(); });
  ipcMain.handle('discord:pair', () => { pair = { code: String(crypto.randomInt(100000, 1000000)), until: Date.now() + 10 * 60000, misses: 0 }; return status(); });
  ipcMain.handle('discord:unpair', (_e, id) => { save({ users: state().users.filter((u) => u.id !== id) }); return status(); });

  /** Serveurs du bot et leurs salons textuels (pour les choisir dans Intégrations). */
  ipcMain.handle('discord:guilds', async () => {
    try {
      const guilds = await rest('GET', '/users/@me/guilds');
      const out = [];
      for (const g of guilds.slice(0, 20)) {
        const ch = (await rest('GET', `/guilds/${g.id}/channels`)).filter((c) => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position).map((c) => ({ id: c.id, name: c.name }));
        out.push({ id: g.id, name: g.name, channels: ch, guess: guessSalons(ch) });
      }
      return { ok: true, guilds: out };
    } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('discord:setSalons', (_e, v) => {
    const before = intentsFor(state().salons, contentDenied);
    save({ salons: cleanSalons(v) });
    if (v?.retryContent) contentDenied = false;
    if (state().enabled && (v?.retryContent || before !== intentsFor(state().salons, contentDenied))) connect();
    return status();
  });
  /** Message de CLARA dans le salon d'annonces choisi (briefing du matin) ; jamais ailleurs. */
  ipcMain.handle('discord:post', async (_e, text) => {
    const ch = salons().news;
    if (!ch || !state().enabled || !token()) return { ok: false, error: 'Aucun salon d’annonces choisi.' };
    try {
      for (const part of splitMessage(String(text || ''), 1900)) await rest('POST', `/channels/${ch}/messages`, { content: part, allowed_mentions: NO_PING });
      return { ok: true };
    } catch (e) { logError('Discord', 'annonce : ' + e.message); return { ok: false, error: e.message }; }
  });

  async function forward(title, body) {
    const st = state();
    if (!st.enabled || st.notify === false || !token()) return;
    if (salons().notifyInNews) { await sendText(salons().news, `🔔 **${title}**\n${body || ''}`.trim()); return; }
    for (const u of st.users) { try { await send(await dmChannel(u.id), `🔔 ${title}\n${body || ''}`.trim()); } catch (e) { logError('Discord', e.message); } }
  }

  setTimeout(() => { if (state().enabled && token()) connect(); }, 9000);
  return { forward, stop };
};

module.exports.attachmentKind = attachmentKind;
