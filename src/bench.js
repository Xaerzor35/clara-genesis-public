// Banc d'essai des modèles locaux : mêmes tâches pour chaque modèle, note (vérification automatique ou
// relecture par le modèle principal) et vitesse. Logique pure, testée.

export const BENCH_TASKS = [
  { id: 'resume', name: 'Résumé', kind: 'judge',
    prompt: 'Résume en 3 puces ce texte : « La mairie annonce la fermeture de la piscine municipale du 3 au 21 mars pour la vidange annuelle. Pendant cette période, les abonnés peuvent accéder gratuitement à la piscine de la commune voisine sur présentation de leur carte. Les cours d’aquagym sont reportés en avril, et les créneaux scolaires sont maintenus à la piscine voisine. »',
    criteria: '3 puces, dates exactes (3 au 21 mars), accès gratuit voisin avec la carte, aquagym reportée en avril, scolaires maintenus. Rien d’inventé.' },
  { id: 'mail', name: 'Rédaction', kind: 'judge',
    prompt: 'Écris un mail court et poli à mon propriétaire, M. Durand, pour signaler une fuite sous l’évier de la cuisine depuis hier et demander l’intervention d’un plombier cette semaine.',
    criteria: 'Formule de politesse, mentionne la fuite sous l’évier depuis hier, demande un plombier cette semaine, ton poli, court, en français correct.' },
  { id: 'json', name: 'Extraction', kind: 'json',
    prompt: 'Extrais les informations de ce message et réponds UNIQUEMENT en JSON {"nom": "", "date": "AAAA-MM-JJ", "montant": nombre} : « Facture EDF du 12 février 2027, montant à payer 84,30 euros. »',
    expect: { nom: /edf/i, date: '2027-02-12', montant: 84.3 } },
  { id: 'calcul', name: 'Raisonnement', kind: 'answer',
    prompt: 'Un abonnement coûte 12,50 € par mois. Avec une remise de 20 % sur l’année entière, combien paie-t-on pour 12 mois ? Donne le calcul puis le résultat final sur la dernière ligne sous la forme « Résultat : X € ».',
    expect: /r[ée]sultat\s*:\s*120([,.]0+)?\s*€/i },
];

/** Note (0 à 10) d'une réponse vérifiable automatiquement ; null si la tâche demande une relecture. */
export function autoScore(task, answer) {
  const a = String(answer || '');
  if (task.kind === 'answer') return task.expect.test(a) ? 10 : /120/.test(a) ? 5 : 0;
  if (task.kind === 'json') {
    let j;
    try { j = JSON.parse((a.match(/\{[\s\S]*\}/) || [''])[0]); } catch { return 0; }
    let pts = 1;
    if (task.expect.nom.test(String(j.nom || ''))) pts += 3;
    if (String(j.date || '') === task.expect.date) pts += 3;
    if (Math.abs(Number(String(j.montant).replace(',', '.')) - task.expect.montant) < 0.01) pts += 3;
    return pts;
  }
  return null;
}

/** Consigne de relecture (réponse JSON {"note": 0-10, "raison": "..."}). */
export const judgePrompt = (task, answer) => `Tu notes la réponse d'un assistant, de 0 à 10, avec exigence.
Demande : ${task.prompt}
Critères attendus : ${task.criteria}
Réponse à noter :
"""${String(answer || '').slice(0, 3000)}"""
Réponds UNIQUEMENT en JSON : {"note": nombre de 0 à 10, "raison": "une phrase"}`;

/** Note lue dans la réponse du relecteur (bornée 0-10). */
export function parseJudge(j) {
  const n = Number(j?.note);
  return Number.isFinite(n) ? Math.max(0, Math.min(10, Math.round(n))) : null;
}

/** Synthèse par modèle : note moyenne (sur 10), secondes moyennes, nombre de tâches. Classement : note puis vitesse. */
export function summarize(results = []) {
  const by = {};
  for (const r of results) {
    const m = (by[r.model] ||= { model: r.model, notes: [], secs: [], fails: 0 });
    if (r.score != null) m.notes.push(r.score); else m.fails++;
    if (r.ms != null) m.secs.push(r.ms / 1000);
  }
  const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  return Object.values(by).map((m) => ({ model: m.model, note: avg(m.notes) == null ? null : Math.round(avg(m.notes) * 10) / 10, seconds: avg(m.secs) == null ? null : Math.round(avg(m.secs) * 10) / 10, tasks: m.notes.length, fails: m.fails }))
    .sort((a, b) => (b.note ?? -1) - (a.note ?? -1) || (a.seconds ?? 1e9) - (b.seconds ?? 1e9));
}

/** Meilleur modèle pour une tâche donnée (ou au global). */
export function bestFor(results, taskId = null) {
  const s = summarize(taskId ? results.filter((r) => r.task === taskId) : results).filter((x) => x.note != null);
  return s[0]?.model || null;
}
