// Fichiers reçus à distance (Telegram, Discord) : vocal → transcription locale, facture → Papiers, document → Connaissances.
import { uid, localDate } from './bridge.js';
import { askOnce, parseJson } from './ai.js';
import { paperPrompt, normalizePaper, reminderDate, reminderTitle, DUE_KINDS } from './papers.js';

/** Le document ressemble-t-il à un papier administratif à suivre ? (logique pure) */
export const isPaperLike = (p) => !!p && (p.type !== 'autre' || !!p.due || p.amount != null);

/** Rappel d'un papier (ou null), N jours avant l'échéance. */
export function paperReminder(p, before = 30, makeId = uid) {
  const at = p?.due ? reminderDate(p.due, before) : null;
  return at ? { id: makeId(), at: at.toISOString(), title: reminderTitle(p), fired: false } : null;
}

/** Résumé court d'un papier enregistré, pour la réponse sur le téléphone. */
export function paperReply(p) {
  const bits = [p.issuer || p.subject || p.name];
  if (p.amount != null) bits.push(p.amount.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }));
  let s = `Rangé dans Papiers : ${bits.join(' · ')}.`;
  if (p.due) s += ` ${DUE_KINDS[p.dueKind] || 'Échéance'} le ${new Date(p.due + 'T12:00').toLocaleDateString('fr-FR')}${p.reminderId ? ', je vous le rappellerai à temps' : ''}.`;
  if (p.summary) s += `\n${p.summary}`;
  return s;
}

/** Décode un audio (ogg/opus, mp3…) en échantillons mono 16 kHz pour Whisper. */
export async function decodeAudio(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const ctx = new OfflineAudioContext(1, 16000, 16000);
  const buf = await ctx.decodeAudioData(bytes.buffer);
  const off = new OfflineAudioContext(1, Math.ceil(buf.duration * 16000), 16000);
  const src = off.createBufferSource();
  src.buffer = buf; src.connect(off.destination); src.start();
  return (await off.startRendering()).getChannelData(0);
}

/**
 * Traite un fichier reçu. Renvoie { reply } (réponse directe) ou { ask: { text, files } } (à poser à CLARA).
 * deps : { settings, data, indexDoc, transcribe, loadAttachment, shrinkImage, ocrImage }
 */
export async function handleInbox(file, caption, deps) {
  const { settings: st, data } = deps;
  const text = String(caption || '').trim();
  if (file.kind === 'voice') {
    if (!st.voiceConsent) return { reply: 'La reconnaissance vocale n’est pas activée dans CLARA (Paramètres › Voix). Envoyez-moi plutôt un message écrit.' };
    const said = (await deps.transcribe(await decodeAudio(file.data), st.voiceModel)).trim();
    if (!said) return { reply: 'Je n’ai rien compris dans ce vocal.' };
    return { ask: { text: said, heard: said } };
  }
  if (!st.model) return { reply: 'Aucun modèle d’IA n’est choisi dans CLARA.' };
  // Avec une légende : c'est une question sur le fichier
  const att = file.kind === 'image' ? { name: file.name, image: await deps.shrinkImage(file.data, file.mime || 'image/jpeg') } : await deps.loadAttachment(file.path);
  if (text) return { ask: { text, files: [att] } };
  // Sans légende : papier à suivre ? sinon document à garder (ou photo à décrire)
  let content = att.text;
  if (att.image) { try { content = await deps.ocrImage(att.image); } catch { content = ''; } }
  if (content && content.trim().length > 40) {
    const p = { id: uid(), path: file.path, added: Date.now(), source: 'à distance', ...normalizePaper(parseJson(await askOnce({ model: st.model, json: true, temperature: 0.1, prompt: paperPrompt(file.name, content, localDate()) })), file.name) };
    if (isPaperLike(p)) {
      const r = st.paperAutoRemind !== false ? paperReminder(p, st.paperRemindDays ?? 30) : null;
      if (r) { p.reminderId = r.id; data.setReminders((l) => [...l, r]); }
      data.setPapers((l) => [p, ...(l || [])]);
      data.log?.(`Papier reçu à distance : ${p.issuer || file.name}`);
      return { reply: paperReply(p) };
    }
    if (att.text) {
      await deps.indexDoc(file.name, att.text, 'à distance');
      return { reply: `Ajouté à vos connaissances : « ${file.name} ». Vous pouvez maintenant me poser des questions dessus.` };
    }
  }
  return { ask: { text: att.image ? 'Décris cette image et dis-moi ce qu’il faut en retenir.' : 'Résume ce document.', files: [att] } };
}
