// Formulaires administratifs : ce que CLARA sait de l'utilisateur → valeurs proposées pour les champs. Logique pure, testée.
// Rien n'est inventé : un champ inconnu reste vide et est signalé.

/** Fiche de faits connus (prénom, fiche utilisateur, mémoire, proches, papiers). */
export function knownFacts({ settings = {}, userProfile, memories = [], family = {}, papers = [] } = {}) {
  const lines = [];
  if (settings.userName) lines.push(`Prénom ou nom d'usage : ${settings.userName}`);
  const prof = typeof userProfile === 'string' ? userProfile : userProfile?.text || '';
  if (prof) lines.push(`Fiche : ${prof.slice(0, 2500)}`);
  for (const m of memories.slice(0, 40)) lines.push(`- ${m.text}`);
  for (const p of (family.members || []).slice(0, 12)) lines.push(`Proche : ${p.name}${p.relation ? ` (${p.relation})` : ''}${p.birthday ? `, né(e) le ${p.birthday}` : ''}`);
  for (const p of papers.slice(0, 20)) if (p.issuer || p.reference) lines.push(`Papier : ${p.issuer || p.name}${p.reference ? `, référence ${p.reference}` : ''}`);
  return lines.join('\n');
}

const fieldLine = (f) => `- "${f.name}" (${f.type}${f.options?.length ? ` parmi : ${f.options.slice(0, 15).join(' | ')}` : ''}${f.max ? `, ${f.max} caractères max` : ''})`;

export const formPrompt = (fields, facts, docText = '') => `Tu aides à remplir un formulaire administratif français.
Informations connues sur l'utilisateur :
${facts || '(rien)'}
${docText ? `\nTexte du formulaire (pour comprendre les champs) :\n${docText.slice(0, 5000)}\n` : ''}
Champs du formulaire :
${fields.slice(0, 120).map(fieldLine).join('\n')}

Règles : remplis UNIQUEMENT les champs dont la valeur est certaine d'après les informations connues. N'invente jamais (numéro de sécurité sociale, IBAN, adresse… inconnus = ne pas remplir). Dates au format JJ/MM/AAAA. Cases à cocher : true/false. Listes : une des options exactes.
Réponds UNIQUEMENT en JSON : {"nom exact du champ": valeur, ...}`;

/** Valeurs validées : seulement des champs existants, au bon type, options respectées. */
export function normalizeFill(fields, json) {
  const out = {};
  if (!json || typeof json !== 'object') return out;
  for (const f of fields) {
    if (!(f.name in json)) continue;
    const v = json[f.name];
    if (v == null || v === '') continue;
    if (f.type === 'checkbox') { if (typeof v === 'boolean') out[f.name] = v; else if (/^(true|oui|x|vrai)$/i.test(String(v))) out[f.name] = true; }
    else if (f.type === 'choice' || f.type === 'radio') { const o = (f.options || []).find((x) => x.toLowerCase() === String(v).toLowerCase()); if (o) out[f.name] = o; }
    else { const s = String(v).trim(); if (s) out[f.name] = f.max ? s.slice(0, f.max) : s.slice(0, 500); }
  }
  return out;
}

/** Libellé lisible d'un nom de champ technique (« nom_naissance » → « Nom naissance »). */
export const fieldLabel = (name) => {
  const s = String(name).split('.').pop().replace(/\[\d+\]$/, '').replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : name;
};
