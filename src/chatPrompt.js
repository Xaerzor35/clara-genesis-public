// Consignes données au modèle dans la discussion.
import { childPrompt } from './childMode.js';
import { styleRules } from './replyStyle.js';
import { findAgent, agentOn } from './agents.js';
import { skillsIndex, skillText } from './skills.js';
import { helpText } from './help.js';
import { userContext, nowLine } from './context.js';
import { PRINCIPLES, TOOL_RULES } from './brain.js';

/** Ce qui ne sert qu'à la demande en cours : savoir-faire appelé, guide, extraits de documents, pages Web. */
export function aboutAsk({ skillsUsed = [], help = [], rag = [], web = [] }) {
  let p = '';
  if (skillsUsed.length) p += `\n\nL'utilisateur te demande d'appliquer ce${skillsUsed.length > 1 ? 's' : ''} savoir-faire :\n${skillsUsed.map(skillText).join('\n\n')}`;
  if (help.length) p += `\n\nGuide de ton application. Si la question porte sur ton utilisation, réponds avec ces étapes et ces noms de menus exacts, sans rien inventer ; sinon, ignore-les :\n\n${help.map(helpText).join('\n\n')}`;
  if (rag.length) {
    p += `\n\nExtraits des documents de l'utilisateur — utilise-les UNIQUEMENT s'ils répondent à sa dernière question, et cite alors tes sources par leur numéro entre crochets, par exemple [1] :\n`
      + rag.map((r, i) => `[${i + 1}] « ${r.doc} » :\n${r.text}`).join('\n\n');
  }
  if (web.length) p += `\n\nPages Web partagées par l'utilisateur :\n` + web.map((r) => `${r.title} — ${r.url}\n${r.text}`).join('\n\n');
  return p;
}

/** Consignes complètes de la discussion. `stable` : sans rien de propre à cette demande (voir strataLive.js). */
export function systemPrompt(settings, data, agentId, { rag = [], web = [], summary = '', legacy = false, hasTools = false, skillsUsed = [], query = '', help = [], stable = false }) {
  const agents = data.agents;
  // Ordre voulu : règles stables d'abord, puis ce que CLARA sait, puis ce qui concerne cette demande, et la date en dernier
  let p = `Tu es C.L.A.R.A (Genesis), l'assistante personnelle de ${settings.userName}, dans son application Windows. Ses données sont gardées sur son PC.
Personnalité : chaleureuse, claire, concise, proactive, bienveillante. Tu réponds en français sauf demande contraire.
Réponds toujours au DERNIER message de l'utilisateur ; ne répète jamais une réponse précédente.

${PRINCIPLES}`;
  if (hasTools) p += `\n\n${TOOL_RULES}`;
  if (hasTools && stable) p += "\n- Tes outils fonctionnent pendant toute la discussion : ne dis jamais qu'un outil est indisponible sans l'avoir appelé.";
  const persona = findAgent(agentId)?.prompt;
  if (persona) p += `\n\n${persona}`;
  const style = styleRules(settings);
  if (style) p += `\n\n${style}`;
  p += `\n\n${userContext(data, settings, { query })}`;
  const idx = skillsIndex(data.skills);
  if (idx && hasTools) p += `\n\nTes savoir-faire (méthodes enregistrées ; charge celui qui correspond avec l'outil utiliser_savoir_faire) :\n${idx}`;
  p += aboutAsk({ skillsUsed });
  if (summary) p += `\n\nRésumé du début de cette conversation :\n${summary}`;
  if (legacy) {
    const actions = [];
    if (agentOn(agents, 'planification')) actions.push('[[TACHE: titre]]', '[[RAPPEL: AAAA-MM-JJTHH:MM | texte]]', '[[AGENDA: AAAA-MM-JJ | HH:MM | titre | durée]]', '[[COURSE: article1, article2]]');
    if (agentOn(agents, 'memoire')) actions.push(`[[MEMOIRE: phrase complète, ex. « Le chien de ${settings.userName} s'appelle Rex »]]`);
    if (actions.length) p += `\n\nPour agir dans l'application, ajoute à la fin de ta réponse une ligne par action :\n${actions.join('\n')}\nSeulement si l'utilisateur le demande.`;
  }
  p += aboutAsk({ help, rag, web });
  if (settings.persona) p += `\n\nConsignes personnelles : ${settings.persona}`;
  if (settings.childMode) p += childPrompt(settings.childMode, settings.userName);
  return `${p}\n\n${stable ? nowLine().split('\n')[1] : nowLine()}`;
}
