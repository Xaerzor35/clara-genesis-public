// Sous-titres en direct : nettoyage des segments transcrits, détection du français, traduction. Logique pure, testée.

const NOISE = /^\s*[[(]?\s*(musique|music|silence|bruit|noise|applaudissements|applause|rires|laughter|sous-titr|subtitles? by|merci d.avoir regard|thanks? for watching|♪+)/i;

/** Segment vide ou artefact de Whisper (« [Musique] », « Merci d'avoir regardé »…). */
export const isNoise = (t) => !String(t || '').trim() || NOISE.test(t) || /^[\s.…,!?♪-]+$/.test(t);

const FR_WORDS = /\b(le|la|les|des|une|est|et|que|qui|pas|pour|dans|avec|sur|nous|vous|je|tu|il|elle|ce|cette|mais|ou|donc|très|aussi|être|avoir|fait|c'est|j'ai|il y a)\b/gi;
/** Le texte est-il (probablement) déjà en français ? */
export function looksFrench(text) {
  const t = String(text || '');
  const words = t.split(/\s+/).filter(Boolean).length;
  if (words < 3) return /[éèêàçù]/i.test(t) || (t.match(FR_WORDS) || []).length > 0;
  return (t.match(FR_WORDS) || []).length / words >= 0.12 || /[éèêàçùœ]/i.test(t) && (t.match(FR_WORDS) || []).length >= 1;
}

export const translatePrompt = (text, lang = 'français') => `Traduis ce sous-titre en ${lang}, fidèlement et naturellement. Réponds uniquement avec la traduction.\n\n${String(text).slice(0, 1500)}`;

/** Ajoute un segment aux lignes affichées (garde les `max` dernières, fusionne les morceaux très courts). */
export function pushLine(lines, text, max = 3) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return lines;
  const last = lines[lines.length - 1];
  if (last && last.length < 40 && !/[.!?…]$/.test(last)) return [...lines.slice(0, -1), `${last} ${t}`].slice(-max);
  return [...lines, t].slice(-max);
}
