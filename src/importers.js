// Lecture des formats d'autres applications (sans dépendance à React, testable) :
// contacts vCard (.vcf), notes Google Keep (Takeout .json), tâches Todoist (.csv), liste de tâches texte.
import { uid } from './bridge.js';

const unfold = (t) => t.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
const unesc = (s) => (s || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();

/** vCard 2.1 / 3.0 / 4.0 → contacts. */
export function parseVCard(text) {
  const out = [];
  let c = null;
  for (const line of unfold(text).split('\n')) {
    if (/^BEGIN:VCARD/i.test(line)) { c = { id: uid(), name: '', emails: [], phones: [], birthday: '', org: '', notes: '', address: '' }; continue; }
    if (/^END:VCARD/i.test(line)) { if (c && (c.name || c.emails.length || c.phones.length)) out.push(c); c = null; continue; }
    if (!c) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const key = line.slice(0, i).split(';')[0].replace(/^item\d+\./i, '').toUpperCase();
    const val = line.slice(i + 1);
    if (key === 'FN') c.name = unesc(val);
    else if (key === 'N' && !c.name) c.name = unesc(val.split(';').slice(0, 2).reverse().join(' '));
    else if (key === 'EMAIL' && val) c.emails.push(unesc(val));
    else if (key === 'TEL' && val) c.phones.push(unesc(val).replace(/^tel:/i, ''));
    else if (key === 'BDAY') {
      const m = val.match(/(\d{4}|--)-?(\d{2})-?(\d{2})/);
      if (m) c.birthday = `${m[1] === '--' ? '0000' : m[1]}-${m[2]}-${m[3]}`;
    } else if (key === 'ORG') c.org = unesc(val.split(';')[0]);
    else if (key === 'NOTE') c.notes = unesc(val);
    else if (key === 'ADR') c.address = unesc(val.split(';').filter(Boolean).join(', '));
  }
  return out;
}

/** Une note Google Keep exportée via Google Takeout (un fichier .json par note). */
export function parseKeepNote(json) {
  const n = typeof json === 'string' ? JSON.parse(json) : json;
  if (!n || n.isTrashed) return null;
  const list = (n.listContent || []).map((x) => `- [${x.isChecked ? 'x' : ' '}] ${x.text}`).join('\n');
  const body = [n.textContent || '', list].filter(Boolean).join('\n\n').trim();
  if (!n.title && !body) return null;
  const ts = n.userEditedTimestampUsec ? Math.round(n.userEditedTimestampUsec / 1000) : Date.now();
  return {
    id: uid(), title: n.title || body.split('\n')[0].slice(0, 60) || 'Note Keep', body,
    tags: [...(n.labels || []).map((l) => l.name), 'keep'], pinned: !!n.isPinned, created: ts, updated: ts,
  };
}

/** Export CSV de Todoist (colonnes TYPE, CONTENT, DESCRIPTION, PRIORITY, DATE…). */
export function parseTodoistCsv(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!lines.length) return [];
  const split = (l) => l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"').trim());
  const head = split(lines[0]).map((h) => h.toUpperCase());
  const iType = head.indexOf('TYPE');
  const iContent = head.indexOf('CONTENT');
  if (iContent < 0) return [];
  return lines.slice(1).map(split).filter((c) => (iType < 0 || c[iType] === 'task') && c[iContent])
    .map((c) => ({ id: uid(), title: c[iContent].replace(/\s*@\w+/g, '').trim(), done: false, created: Date.now() }));
}

/** Liste de tâches en texte : une tâche par ligne (puces et cases acceptées). */
export function parseTaskLines(text) {
  return text.replace(/\r/g, '').split('\n')
    .map((l) => ({ raw: l.trim(), done: /^\s*[-*•]?\s*\[x\]/i.test(l) }))
    .map(({ raw, done }) => ({ title: raw.replace(/^[-*•]\s*/, '').replace(/^\[[ xX]\]\s*/, '').replace(/^\d+[.)]\s*/, '').trim(), done }))
    .filter((t) => t.title)
    .map((t) => ({ id: uid(), title: t.title, done: t.done, created: Date.now(), ...(t.done ? { doneAt: Date.now() } : {}) }));
}

/* ------------------------------------------------------------------ */
/* Discussions exportées de ChatGPT ou de Claude (conversations.json)  */
/* ------------------------------------------------------------------ */
const textOf = (parts) => (parts || []).map((p) => (typeof p === 'string' ? p : p?.text || '')).filter(Boolean).join('\n').trim();

/** ChatGPT : arbre « mapping » ; on suit la branche affichée (current_node → racine). */
function fromChatGPT(c) {
  const map = c.mapping || {};
  const chain = [];
  let node = c.current_node && map[c.current_node] ? c.current_node : Object.keys(map).find((k) => !map[k].children?.length);
  const seen = new Set();
  while (node && map[node] && !seen.has(node)) { seen.add(node); chain.push(map[node]); node = map[node].parent; }
  const messages = chain.reverse().map((n) => n.message).filter(Boolean)
    .filter((m) => ['user', 'assistant'].includes(m.author?.role) && m.content?.content_type !== 'code' && (m.recipient || 'all') === 'all')
    .map((m) => ({ role: m.author.role, content: textOf(m.content?.parts) || String(m.content?.text || ''), at: m.create_time ? Math.round(m.create_time * 1000) : undefined }))
    .filter((m) => m.content);
  return { title: c.title || 'Discussion ChatGPT', created: c.create_time ? Math.round(c.create_time * 1000) : Date.now(), messages, folder: 'Importé de ChatGPT' };
}

/** Claude : liste « chat_messages » (sender human / assistant). */
function fromClaude(c) {
  const messages = (c.chat_messages || []).map((m) => ({
    role: m.sender === 'human' ? 'user' : 'assistant',
    content: (m.text || textOf((m.content || []).filter((b) => b.type === 'text'))).trim(),
    at: m.created_at ? Date.parse(m.created_at) : undefined,
  })).filter((m) => m.content);
  return { title: c.name || 'Discussion Claude', created: c.created_at ? Date.parse(c.created_at) : Date.now(), messages, folder: 'Importé de Claude' };
}

/** Reconnaît le format (ChatGPT ou Claude) et renvoie des discussions au format de CLARA. */
export function parseAIExport(text) {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : data.conversations || [];
  return list.map((c) => (c.mapping ? fromChatGPT(c) : c.chat_messages ? fromClaude(c) : null))
    .filter((c) => c && c.messages.length)
    .map((c) => ({ id: uid(), agent: '', imported: true, ...c, title: c.title.slice(0, 80) }));
}

/** Consigne : souvenirs durables à proposer à partir des messages de l'utilisateur. */
export const memoriesFromChatsPrompt = (name, userMessages) => `Voici des messages écrits par ${name} dans d'anciennes discussions avec un assistant :\n\n${userMessages.map((m) => '- ' + m.replace(/\s+/g, ' ').slice(0, 300)).join('\n')}\n\n`
  + `Relève au maximum 12 informations DURABLES sur ${name} lui-même (métier, proches, goûts, contraintes, projets au long cours), chacune en une phrase autonome. `
  + 'Ignore les questions ponctuelles, le code et les sujets de culture générale. Réponds uniquement en JSON : {"faits": ["…"]}';
