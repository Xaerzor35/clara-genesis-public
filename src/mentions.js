// Références « @ » dans la discussion (inspiré des context references de Hermes Agent) :
// joindre une note, un contact, un projet, un document, une tâche ou un objectif au message.

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export const MENTION_KINDS = { note: 'Note', contact: 'Contact', project: 'Projet', doc: 'Document', task: 'Tâche', goal: 'Objectif' };

/** Tous les éléments mentionnables, avec le texte joint au message quand on les choisit. */
export function mentionables(data) {
  const out = [];
  for (const n of data.notes || []) out.push({ kind: 'note', id: n.id, label: n.title || 'Note', text: `${n.title}\n${n.body || ''}` });
  for (const c of data.contacts || []) {
    out.push({ kind: 'contact', id: c.id, label: c.name, text: [c.name, c.org && `Organisation : ${c.org}`, c.phones?.length && `Tél : ${c.phones.join(', ')}`,
      c.emails?.length && `E-mail : ${c.emails.join(', ')}`, c.birthday && `Anniversaire : ${c.birthday}`, c.address && `Adresse : ${c.address}`, c.notes].filter(Boolean).join('\n') });
  }
  for (const p of data.projects || []) {
    const ts = (data.tasks || []).filter((t) => t.projectId === p.id);
    out.push({ kind: 'project', id: p.id, label: p.name, text: `Projet « ${p.name} » (${p.status})${p.deadline ? `, échéance ${p.deadline}` : ''}\nObjectif : ${p.desc || '—'}\n`
      + `Tâches :\n${ts.map((t) => `- [${t.done ? 'x' : ' '}] ${t.title}${t.due ? ` (${t.due})` : ''}`).join('\n') || '(aucune)'}\nNotes : ${p.notes || '—'}` });
  }
  for (const d of data.knowledge || []) out.push({ kind: 'doc', id: d.id, label: d.title, text: (d.chunks || []).map((c) => c.text).join('\n').slice(0, 12000) });
  for (const t of (data.tasks || []).filter((x) => !x.done)) {
    out.push({ kind: 'task', id: t.id, label: t.title, text: `Tâche : ${t.title}${t.due ? `\nÉchéance : ${t.due}` : ''}${t.notes ? `\nNotes : ${t.notes}` : ''}`
      + `${t.subtasks?.length ? `\nSous-tâches :\n${t.subtasks.map((s) => `- [${s.done ? 'x' : ' '}] ${s.title}`).join('\n')}` : ''}` });
  }
  for (const g of data.goals || []) out.push({ kind: 'goal', id: g.id, label: g.title, text: `Objectif : ${g.title}${g.deadline ? ` (échéance ${g.deadline})` : ''}${g.why ? `\nPourquoi : ${g.why}` : ''}` });
  return out;
}

/** « @fac » en fin de saisie → « fac » ; sinon null. */
export const mentionQuery = (input) => { const m = /(?:^|\s)@([^\s@]{0,30})$/.exec(input || ''); return m ? m[1] : null; };

export function searchMentions(items, q, max = 8) {
  const nq = norm(q);
  return items.filter((x) => !nq || norm(x.label).includes(nq))
    .sort((a, b) => (norm(a.label).startsWith(nq) ? 0 : 1) - (norm(b.label).startsWith(nq) ? 0 : 1))
    .slice(0, max);
}

/** Retire « @requête » de la fin de la saisie une fois l'élément choisi. */
export const dropMentionQuery = (input) => (input || '').replace(/(^|\s)@[^\s@]{0,30}$/, '$1');
