// Agent « sans écran » : enchaîne réflexion et outils (tâches, rappels, recherche, mémoire…)
// pour exécuter une demande en plusieurs étapes. Utilisé par les routines et automatisations.
import { bridge, uid } from './bridge.js';
import { buildTools, executeTool, isAction } from './tools.js';
import { isCloudModel, askOnce, parseJson } from './ai.js';
import { kindOf, selectTools, chatOptions, reviewAnswer, callKey, MORE_TOOLS, moreToolsResult, LAST_ROUND, REPEATED, critiquePrompt, reasonPrompt, isPuzzle, falseClaim, NOT_DONE } from './brain.js';
import { startTask, endTask, isStopped, setAbort } from './activityBus.js';

function chatOnce(body, taskId) {
  return new Promise((resolve, reject) => {
    const id = uid();
    setAbort(taskId, () => bridge.ai.abort(id));
    let content = '';
    const calls = [];
    const off = bridge.ai.onChunk((ch) => {
      if (ch.id !== id) return;
      content += ch.content || '';
      if (ch.tool_calls?.length) calls.push(...ch.tool_calls);
      if (ch.done) {
        off();
        if (ch.error) reject(new Error(ch.error)); else resolve({ content: content.replace(/<think>[\s\S]*?<\/think>/g, '').trim(), calls });
      }
    });
    bridge.ai.chat(id, body);
  });
}

/**
 * Exécute une demande avec outils, jusqu'à `maxRounds` allers-retours.
 * `verify` : deuxième lecture du résultat, puis une correction si besoin (travaux sans surveillance).
 * Renvoie { text, actions: [libellés des actions faites] }.
 */
export async function runAgent({ model, system, prompt, ctx: ctx0, maxRounds = 8, verify = false, label, agentName }) {
  const taskId = startTask({ label: label || prompt, agent: agentName || null, parent: ctx0.taskId || null, source: ctx0.source || 'routine' });
  const ctx = { ...ctx0, taskId };
  try {
    const out = await loop({ model, system, prompt, ctx, maxRounds, verify, taskId });
    endTask(taskId, { ok: true, aborted: isStopped(taskId) });
    return out;
  } catch (e) { endTask(taskId, { ok: false, aborted: isStopped(taskId) }); throw e; }
}

async function loop({ model, system, prompt, ctx, maxRounds, verify, taskId }) {
  const settings = ctx.settings || {}; const kind = kindOf(prompt);
  const deep = kind === 'hard' || (verify && kind !== 'action');
  const cloud = isCloudModel(model);
  const all = buildTools(ctx);
  let tools = selectTools(all, prompt, { all: cloud });
  let think = !!settings.think;
  const messages = [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }];
  if (deep && !think && !cloud && isPuzzle(prompt)) {
    const plan = await askOnce({ model, temperature: 0.2, prompt: reasonPrompt(prompt) }).catch(() => '');
    if (plan) messages[messages.length - 1].content += `\n\n[Raisonnement préparatoire, à contrôler]\n${plan.slice(0, 4000)}`;
  }
  const actions = []; const seen = new Set();
  let useTools = tools.length > 0; let acted = false; let fixes = 0; let best = '';
  for (let round = 0; round < maxRounds; round++) {
    if (isStopped(taskId)) return { text: 'Arrêté par l’utilisateur.', actions };
    const last = round === maxRounds - 1;
    if (last && round) messages.push({ role: 'user', content: LAST_ROUND });
    const give = useTools && (cloud || !last || !round) ? tools : null;
    const options = chatOptions({ kind, think, settings });
    let r;
    try {
      r = await chatOnce({
        model, stream: true, think, options, messages,
        ...(give ? { tools: give } : {}),
      }, taskId);
    } catch (e) {
      if (isStopped(taskId)) return { text: 'Arrêté par l’utilisateur.', actions };
      if (useTools && /support.*tools/i.test(e.message)) { useTools = false; round--; continue; }
      throw e;
    }
    if (isStopped(taskId)) return { text: (r.content ? r.content + '\n\n' : '') + '(Arrêté par l’utilisateur.)', actions };
    if (!r.calls.length || last) {
      const text = r.content || best;
      if (last) return { text: text || 'Je n’ai pas réussi à terminer ce travail.', actions };
      let fix = fixes < 2 ? reviewAnswer(r.content, { acted, hasTools: useTools, asked: prompt }) : null;
      if (!fix && verify && !messages.some((m) => m.verified)) {
        const c = parseJson(await askOnce({ model, json: !think, temperature: 0.1, think, prompt: critiquePrompt(prompt, r.content) }).catch(() => ''));
        const bad = c?.ok === false && Array.isArray(c.defauts) ? c.defauts.filter(Boolean).slice(0, 6) : [];
        if (bad.length) fix = `Une relecture a trouvé ces défauts :\n${bad.map((x) => '- ' + (typeof x === 'string' ? x : JSON.stringify(x))).join('\n')}\nCorrige ceux qui sont justifiés et rends la version finale COMPLÈTE, sans parler de la relecture.`;
        if (bad.length) messages.push({ role: 'assistant', content: r.content, verified: true });
      }
      if (!fix) return { text: !acted && falseClaim(text, prompt) ? text + NOT_DONE : text, actions };
      fixes++; think = think && !!r.content;
      if (r.content) { best = r.content; if (!messages[messages.length - 1].verified) messages.push({ role: 'assistant', content: r.content }); }
      messages.push({ role: 'user', content: '[Contrôle automatique] ' + fix });
      continue;
    }
    if (r.content) best = r.content;
    messages.push({ role: 'assistant', content: r.content, tool_calls: r.calls });
    for (const call of r.calls) {
      const name = call.function?.name; const key = callKey(call);
      let result;
      if (name === MORE_TOOLS) { tools = all; result = moreToolsResult(all); }
      else if (seen.has(key)) result = REPEATED;
      else {
        seen.add(key);
        const res = await executeTool(call, { source: 'routine', userText: prompt, ...ctx, batch: r.calls });
        if (res.label) { actions.push(res.label); if (isAction(name)) acted = true; }
        if (res.created) acted = true;
        result = res.result;
      }
      messages.push({ role: 'tool', content: result, tool_name: name });
    }
  }
  return { text: best || 'Je n’ai pas réussi à terminer ce travail.', actions };
}
