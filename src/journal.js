// Journal du soir : la dictée de la journée devient un résumé, une humeur et les tâches du lendemain (fonctions pures, testées).

export const journalPrompt = (name, text, date) => `Date : ${date}. ${name} raconte sa journée (dictée vocale, peut contenir des erreurs de transcription) :
"""
${String(text || '').slice(0, 8000)}
"""
Réponds UNIQUEMENT en JSON :
{"resume": "3 phrases maximum, à la 2e personne, bienveillant",
 "humeur": 1 à 5 (1 = difficile, 3 = neutre, 5 = super), d'après ce qui est dit,
 "positif": "une chose positive de la journée, ou null",
 "demain": ["jusqu'à 3 actions concrètes pour demain, seulement si elles découlent de ce qui est dit"]}`;

/** Normalise la réponse du modèle. */
export function normalizeJournal(j) {
  const mood = Math.round(Number(j?.humeur));
  return {
    summary: String(j?.resume || '').trim().slice(0, 600),
    mood: mood >= 1 && mood <= 5 ? mood : null,
    positive: j?.positif && j.positif !== 'null' ? String(j.positif).slice(0, 200) : '',
    tomorrow: (Array.isArray(j?.demain) ? j.demain : []).map((x) => String(x || '').trim()).filter(Boolean).slice(0, 3),
  };
}

/** Le journal du soir a-t-il déjà été fait aujourd'hui ? */
export const journalDoneToday = (journal = [], today) => journal.some((e) => e.date === today);
