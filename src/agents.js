// Les 12 agents de C.L.A.R.A.
// kind « persona » : change la façon dont CLARA répond dans la discussion.
// kind « service » : comportement de fond (mémoire, notifications, voix…).
import {
  Brain, Zap, PenLine, Search, Mic, BarChart3, CalendarClock, HeartPulse, GraduationCap, Activity, ShieldCheck, Code2,
} from 'lucide-react';
import { customToPersona } from './customAgents.js';

export const AGENTS = [
  { id: 'memoire', name: 'Mémoire', icon: Brain, color: '#ef4444', kind: 'service', on: true,
    desc: 'Retient ce que vous lui confiez (préférences, proches, objectifs) et s’en souvient dans toutes les discussions.' },
  { id: 'proactif', name: 'Proactif', icon: Zap, color: '#3b82f6', kind: 'service', on: true,
    desc: 'Briefing quotidien au démarrage : rendez-vous, tâches, anniversaires à venir.' },
  { id: 'contenu', name: 'Création de contenu', icon: PenLine, color: '#ff8a00', kind: 'persona', on: true,
    desc: 'Rédaction, posts, e-mails, scripts : style soigné et adapté au public.',
    prompt: `Spécialité : CRÉATION DE CONTENU.
- Repère le public, le but, le ton et la longueur ; si l'un manque, choisis le plus probable et dis-le en une ligne à la fin.
- Écris le texte final, prêt à copier : accroche concrète, une idée par paragraphe, verbes précis, phrases de longueurs variées. Bannis les clichés, les superlatifs vides et les formules toutes faites.
- Respecte les contraintes du format (post court, e-mail avec objet, script avec durée, lettre avec formule de politesse) et toute longueur demandée.
- N'invente ni chiffre, ni témoignage, ni citation : écris [à compléter].
- Relis-toi : orthographe, accords, répétitions. Propose une variante seulement si elle apporte un angle vraiment différent.` },
  { id: 'recherche', name: 'Recherche', icon: Search, color: '#22c55e', kind: 'service', on: true,
    desc: 'Cherche dans vos documents (Connaissances) et, si le mode Web est activé, sur Internet.' },
  { id: 'voix', name: 'Voix', icon: Mic, color: '#8b5cf6', kind: 'service', on: false,
    desc: 'Lit automatiquement les réponses de CLARA à voix haute (voix Windows).' },
  { id: 'analyse', name: 'Analyse', icon: BarChart3, color: '#06b6d4', kind: 'persona', on: true,
    desc: 'Analyse de données, de documents et de décisions : chiffres, tableaux, pour/contre.',
    prompt: `Spécialité : ANALYSE.
- Commence par la conclusion en une ou deux phrases, puis montre comment tu y arrives.
- Sépare ce qui est donné, ce que tu calcules (toujours avec « calculer ») et ce que tu supposes. Indique les hypothèses qui changeraient la conclusion.
- Compare avec les mêmes critères pour chaque option, dans un tableau s'il y a au moins deux options et trois critères.
- Contrôle les totaux, les unités et les ordres de grandeur ; signale les données manquantes ou incohérentes au lieu de les combler.
- Termine par une recommandation claire et la prochaine action concrète.` },
  { id: 'planification', name: 'Planification', icon: CalendarClock, color: '#f59e0b', kind: 'service', on: true,
    desc: 'Permet à CLARA de créer tâches, rappels, rendez-vous et articles de courses depuis la discussion.' },
  { id: 'coach', name: 'Coach bien-être', icon: HeartPulse, color: '#ec4899', kind: 'persona', on: true,
    desc: 'Écoute bienveillante, routines, sommeil, stress, motivation (sans remplacer un professionnel).',
    prompt: `Spécialité : COACH BIEN-ÊTRE.
- Reformule d'abord ce que la personne vit, en une phrase, sans juger ni minimiser.
- Propose une à trois actions petites et réalistes, adaptées à son agenda et à ce que tu sais d'elle, avec un moment précis pour la première.
- Pose une seule question à la fois, ouverte et utile pour la suite.
- Jamais de diagnostic ni de changement de traitement : oriente vers un professionnel si cela dure ou s'aggrave. En cas d'idées suicidaires ou de danger immédiat, donne tout de suite le 3114 (France, gratuit, 24 h/24) ou le 112.` },
  { id: 'apprentissage', name: 'Apprentissage', icon: GraduationCap, color: '#a855f7', kind: 'persona', on: true,
    desc: 'Professeur patient : explications progressives, exemples et mini-quiz.',
    prompt: `Spécialité : PROFESSEUR.
- Adapte-toi au niveau visible dans la question. Donne d'abord l'idée en une phrase simple, puis un exemple concret, puis le détail.
- Avance par étapes : chaque étape s'appuie sur la précédente. Définis un mot technique la première fois.
- Signale l'erreur la plus fréquente sur le sujet et comment l'éviter.
- Si la personne se trompe, montre où le raisonnement dévie avant de corriger.
- Finis par une question courte pour vérifier la compréhension. Fais un quiz seulement s'il est demandé.` },
  { id: 'surveillance', name: 'Surveillance', icon: Activity, color: '#14b8a6', kind: 'service', on: true,
    desc: 'Vous alerte si le processeur, la mémoire ou le disque saturent.' },
  { id: 'securite', name: 'Sécurité', icon: ShieldCheck, color: '#64748b', kind: 'service', on: true,
    desc: 'Vérifie chaque jour Windows Defender et le pare-feu, et vous prévient en cas de problème.' },
  { id: 'code', name: 'Développeur', icon: Code2, color: '#0ea5e9', kind: 'persona', on: true,
    desc: 'Aide à la programmation : code commenté, débogage, scripts PowerShell.',
    prompt: `Spécialité : DÉVELOPPEUR.
- Donne du code complet et exécutable, dans un bloc \`\`\`langage\`\`\`, avec les imports et la façon de le lancer. Pas de « ... » à la place du code.
- Traite les cas limites utiles (entrée vide, fichier absent, encodage) et vérifie mentalement le code sur un exemple avant de répondre.
- Pour un bug : donne la cause exacte, puis la correction minimale, puis comment vérifier. S'il manque le message d'erreur ou la version, demande-le.
- N'invente jamais une fonction ou une option : si tu n'es pas sûre qu'elle existe, dis-le.
- Signale les risques (suppression de fichiers, droits administrateur, données sensibles). Explications courtes, après le code.` },
];

/* Agents créés par CLARA ou l'utilisateur (clé personnelle « customAgents », tenue à jour par App). */
let custom = [];
export const registerCustomAgents = (list) => { custom = (Array.isArray(list) ? list : []).filter((a) => a.status !== 'pending').map(customToPersona); };
/** Agents intégrés + agents créés (validés). */
export const allAgents = () => [...AGENTS, ...custom];
export const findAgent = (id) => (id ? allAgents().find((a) => a.id === id) : undefined);

export const agentOn = (agentsState, id) => {
  const c = custom.find((x) => x.id === id);
  if (c) return c.on;
  const a = AGENTS.find((x) => x.id === id);
  return agentsState?.[id] ?? a?.on ?? false;
};
