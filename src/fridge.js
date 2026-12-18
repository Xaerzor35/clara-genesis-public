// Frigo → menus : ingrédients vus sur une photo (modèle de vision local), recettes, manquants vers les courses.
// Logique pure, testée.

export const FRIDGE_PROMPT = 'Liste les aliments et ingrédients visibles sur cette photo de frigo ou de placard (en français, au singulier, sans marque). '
  + 'Réponds UNIQUEMENT en JSON : {"ingredients": ["oeuf", "lait", ...]}';

const clean = (s) => String(s || '').toLowerCase().trim().replace(/^(des?|du|la|le|les|l’|l')\s+/i, '').replace(/\s+/g, ' ').slice(0, 40);

/** Liste d'ingrédients propre et sans doublon (réponse JSON du modèle, tableau ou texte « a, b, c »). */
export function parseIngredients(input) {
  const list = Array.isArray(input) ? input : Array.isArray(input?.ingredients) ? input.ingredients : String(input || '').split(/[,;\n]/);
  return [...new Set(list.map(clean).filter((x) => x.length >= 2))].slice(0, 40);
}

export const recipesPrompt = (ingredients, { prefs = '', people = 2, count = 4 } = {}) => `J'ai ces ingrédients : ${ingredients.join(', ')}.
On suppose disponibles : sel, poivre, huile, eau.
Propose ${count} repas simples du quotidien pour ${people} personne(s), qui utilisent surtout ces ingrédients (le moins d'achats possible).${prefs ? `\nContraintes : ${prefs}` : ''}
Réponds UNIQUEMENT en JSON : {"repas": [{"nom": "...", "temps": "25 min", "utilise": ["..."], "manque": ["..."], "etapes": ["...", "..."]}]}`;

/** Recettes normalisées depuis la réponse du modèle. */
export function parseRecipes(j) {
  const list = Array.isArray(j?.repas) ? j.repas : Array.isArray(j) ? j : [];
  return list.filter((r) => String(r?.nom || '').trim()).slice(0, 8).map((r) => ({
    name: String(r.nom).trim().slice(0, 80),
    time: String(r.temps || '').slice(0, 20),
    uses: parseIngredients(r.utilise || []),
    missing: parseIngredients(r.manque || []),
    steps: (Array.isArray(r.etapes) ? r.etapes : String(r.etapes || '').split('\n')).map((s) => String(s).trim()).filter(Boolean).slice(0, 12),
  }));
}

/** Articles manquants à ajouter aux courses (sans ceux déjà sur la liste, non cochés). */
export function missingToShopping(recipes, shopping = []) {
  const have = new Set(shopping.filter((x) => !x.done).map((x) => clean(x.name)));
  const out = [];
  for (const r of recipes) for (const m of r.missing) if (!have.has(m)) { have.add(m); out.push(m); }
  return out;
}
