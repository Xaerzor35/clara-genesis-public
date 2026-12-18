// Recherche globale dans toutes les données de CLARA (pure, testable) : utilisée par Ctrl+K et par l'outil
// « rechercher_partout » (discussion et HUD mains libres : « CLARA, retrouve… »).

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const STOP = new Set(['le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'et', 'ou', 'a', 'au', 'aux', 'en', 'sur', 'pour', 'mon', 'ma', 'mes', 'ce', 'cet', 'cette', 'qui', 'que', 'avec', 'dans']);

/** Mots significatifs de la requête (sans accents ni petits mots). */
export const queryWords = (q) => norm(q).split(/[^a-z0-9@.]+/).filter((w) => w.length >= 2 && !STOP.has(w));

/** Extrait court autour du premier mot trouvé. */
function snippet(text, words, size = 110) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const n = norm(t);
  const i = Math.min(...words.map((w) => n.indexOf(w)).filter((x) => x >= 0), Infinity);
  if (!Number.isFinite(i) || t.length <= size) return t.slice(0, size);
  const start = Math.max(0, i - 35);
  return (start ? '…' : '') + t.slice(start, start + size).trim() + (start + size < t.length ? '…' : '');
}

/**
 * Cherche `query` partout. Tous les mots doivent apparaître (titre + contenu).
 * Renvoie [{ kind, label, sub, go, snippet, score }], les correspondances dans le titre d'abord.
 */
export function searchAll(query, { data = {}, convs = [], mails = [] } = {}, limit = 30) {
  const words = queryWords(query);
  if (!words.length) return [];
  const out = [];
  const add = (kind, go, label, body, sub = kind) => {
    const L = norm(label);
    const all = L + ' ' + norm(body);
    if (!words.every((w) => all.includes(w))) return;
    const score = words.filter((w) => L.includes(w)).length * 2 + 1;
    out.push({ kind, go, label: String(label || '').slice(0, 140), sub, snippet: words.every((w) => L.includes(w)) ? '' : snippet(body, words), score });
  };
  for (const t of data.tasks || []) add('Tâche', t.projectId ? 'projects' : 'tasks', t.title, (t.notes || '') + ' ' + (t.subtasks || []).map((s) => s.title).join(' '), t.done ? 'Tâche terminée' : 'Tâche');
  for (const a of data.agenda || []) add('Agenda', 'agenda', a.title, a.place || '', `Agenda · ${a.date || ''} ${a.time || ''}`.trim());
  for (const r of data.reminders || []) add('Rappel', 'reminders', r.title, '', 'Rappel');
  for (const p of data.projects || []) add('Projet', 'projects', p.name, `${p.desc || ''} ${p.notes || ''}`);
  for (const n of data.notes || []) add('Note', 'notes', n.title, `${n.body || ''} ${(n.tags || []).join(' ')}`);
  for (const m of data.meetings || []) {
    const mn = m.minutes || {};
    add('Réunion', 'meetings', m.title, [mn.resume, ...(mn.decisions || []), ...(mn.actions || []).map((x) => x.titre), m.transcript].filter(Boolean).join(' '),
      `Réunion${m.at ? ` · ${new Date(m.at).toLocaleDateString('fr-FR')}` : ''}`);
  }
  for (const d of data.knowledge || []) add('Document', 'knowledge', d.title, (d.chunks || []).map((c) => c.text).join(' '));
  for (const m of data.memories || []) add('Mémoire', 'knowledge', m.text, '');
  for (const c of data.contacts || []) add('Contact', 'contacts', c.name, `${c.org || ''} ${(c.emails || []).join(' ')} ${c.notes || ''}`);
  for (const m of data.family?.members || []) add('Proche', 'family', m.name, m.notes || '');
  for (const p of data.papers || []) add('Papier', 'papers', p.issuer || p.name, `${p.subject || ''} ${p.summary || ''} ${p.name || ''}`, `Papier${p.due ? ` · échéance ${p.due}` : ''}`);
  for (const p of data.procedures || []) add('Démarche', 'papers', p.title, p.steps.map((s) => `${s.title} ${s.detail}`).join(' '));
  for (const l of data.letters || []) add('Courrier', 'papers', l.object, `${l.recipient || ''} ${l.body || ''}`);
  for (const p of data.parcels || []) add('Colis', 'papers', p.item, `${p.merchant || ''} ${p.order || ''} ${p.tracking || ''}`, `Colis · ${p.status}${p.returnUntil ? ` · retour jusqu’au ${p.returnUntil}` : ''}`);
  for (const m of data.library || []) add('Médiathèque', 'leisure', m.title, `${m.creator || ''} ${m.note || ''}`);
  for (const c of data.flashcards || []) add('Révision', 'revision', c.q, c.a || '', 'Carte de révision');
  for (const g of data.goals || []) add('Objectif', 'goals', g.title, (g.steps || []).map((s) => s.title).join(' '));
  for (const c of convs || []) add('Discussion', 'chat', c.title, (c.messages || []).map((m) => (typeof m.content === 'string' ? m.content : '')).join(' '));
  for (const m of mails || []) add('Mail', 'mails', m.subject, m.from || '', `Mail · ${m.from || ''}`);
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Résumé texte pour le modèle (outil rechercher_partout). */
export function describeResults(results) {
  if (!results.length) return 'Aucun résultat dans les données de l’utilisateur.';
  return results.slice(0, 12).map((r) => `- [${r.sub}] ${r.label}${r.snippet ? ` — « ${r.snippet} »` : ''}`).join('\n');
}
