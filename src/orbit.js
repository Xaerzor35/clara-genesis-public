// Salle de contrôle : quels agents travaillent, et où les placer autour de l'emblème (sans React, testable).

/** Agent de service qui correspond à un outil en cours. */
const SERVICE = [
  ['memoire', /^(memoriser|rechercher_conversations)$/],
  ['recherche', /^(rechercher_(web|documents|partout|contact)|lire_page_web|chercher_fichier)$/],
  ['analyse', /^calculer$/],
  ['planification', /^(creer_(tache|rappel|objectif|demarche)|calculer_date|terminer_tache|modifier_(tache|agenda)|supprimer_element|verifier_creneau|ajouter_(agenda|courses|file_nuit)|planifier_taches|point_objectifs|lancer_minuteur|lancer_focus)$/],
  ['surveillance', /^etat_pc$/],
  ['securite', /^verifier_arnaque$/],
];

/** Identifiants des agents au travail : nommés par la tâche, ou déduits de l'outil en cours. */
export function workingAgents(running, agents) {
  const ids = new Set();
  for (const t of running || []) {
    const a = t.agent && agents.find((x) => x.name === t.agent);
    if (a) ids.add(a.id);
    for (const s of t.steps || []) if (s.status === 'running') {
      const m = SERVICE.find(([, re]) => re.test(s.tool));
      if (m && agents.some((x) => x.id === m[0])) ids.add(m[0]);
    }
  }
  return ids;
}

/** Positions en % sur deux anneaux : 12 agents au plus sur l'anneau extérieur, les suivants à l'intérieur. */
export function orbitSpots(n, outer = 42, inner = 25) {
  const first = Math.min(n, 12);
  return Array.from({ length: n }, (_, i) => {
    const on = i < first; const k = on ? i : i - first; const len = on ? first : n - first;
    const a = -Math.PI / 2 + (2 * Math.PI * (k + (on ? 0 : 0.5))) / len; const r = on ? outer : inner;
    return { x: Math.round((50 + r * Math.cos(a)) * 100) / 100, y: Math.round((50 + r * Math.sin(a)) * 100) / 100, inner: !on };
  });
}
