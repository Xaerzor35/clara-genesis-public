import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Plus, Trash2, ChevronRight, Square, MessageSquare, Cpu, Copy, Paperclip, Globe, X, FileText, BookOpen, Link2, MonitorUp, Image as ImageIc, FileDown,
  PenLine, RefreshCw, Check, Brain, BookMarked, GraduationCap, Search, Lock, LockOpen, Cloud, Pin, PinOff, Folder, FolderPlus, FolderInput,
  CalendarDays, AlarmClock, SquareCheckBig, Goal, Sun, Lightbulb, Presentation, ListChecks,
} from 'lucide-react';
import PromptLibrary from '../components/PromptLibrary.jsx';
import PdfViewer from '../components/PdfViewer.jsx';
import { bridge, usePersistent, uid } from '../bridge.js';
import { closeCut, hasOpen } from '../chatCut.js';
import { LogoMark, Wordmark, onPress } from '../components/ui.jsx';
import Overlay from '../components/Overlay.jsx';
import MicButton, { voiceHint } from '../components/Mic.jsx';
import { allAgents, findAgent, agentOn } from '../agents.js';
import { startTask, endTask, setAbort, isStopped } from '../activityBus.js';
import { askOnce, docSource, modelLabel, isCloudModel, isStrataModel, pickVision, rankPassages, STRATA_MODEL } from '../ai.js';
import { activeSkills, parseSkillCommand } from '../skills.js';
import { helpForQuestion } from '../help.js';
import { systemPrompt } from '../chatPrompt.js';
import { prime, renew, strataTurn, keepLive, isLive, moreFor } from '../strataLive.js';
import { kindOf, expertFor, selectTools, chatOptions, fitHistory, fitDocument, searchQuery, reviewAnswer, callKey, MORE_TOOLS, moreToolsResult, LAST_ROUND, REPEATED, falseClaim, NOT_DONE } from '../brain.js';
import { mentionables, mentionQuery, searchMentions, dropMentionQuery, MENTION_KINDS } from '../mentions.js';
import { buildTools, executeTool, isAction } from '../tools.js';
import { pushStep, chatIdeas } from '../chatSteps.js';
import VoicePlayer, { LevelWave } from '../components/VoicePlayer.jsx';
import RefineMenu from '../components/RefineMenu.jsx';
import { deckFromMarkdown } from '../makers.js';
import { planTasks } from '../tasks.js';
import ReplyTune from '../components/ReplyTune.jsx';
import { CHAT_TIPS } from '../replyStyle.js';
import Thinking, { DoneLine } from '../components/Thinking.jsx';
import ChatActions from '../components/ChatActions.jsx';
import { speak, useVoice } from '../voice.js';
import { UserAvatar } from '../components/AvatarPicker.jsx';
import { faceSrc, MOOD_FOR } from '../clara.js';
import { flyMessage, takeOff } from '../motion.js';

export { Markdown } from '../components/Markdown.jsx';
export { shrinkImage, loadAttachment } from '../attachments.js';
import { Markdown } from '../components/Markdown.jsx';
import { shrinkImage, loadAttachment } from '../attachments.js';
import { matchScenario, scenarioPrompt } from '../scenarios.js';

/* --- Mode de secours (modèle sans outils) : actions par balises --- */
const ACTION_RE = /\[\[(TACHE|RAPPEL|AGENDA|MEMOIRE|COURSE)\s*:([^\]]+)\]\]/g;
const ASKED_RE = /\b(ajoute|ajouter|rajoute|mets?|mettre|note|noter|rappelle|rappeler|rappel|programme|planifie|crée|créer|cree|inscris|réserve|agenda|rendez-vous|rdv|tâche|tache|liste|courses|acheter|n'oublie|pense à|minuteur|alarme)/i;

async function runLegacyActions(content, ctx, userText) {
  const labels = [];
  const plan = ASKED_RE.test(userText);
  const map = { TACHE: 'creer_tache', RAPPEL: 'creer_rappel', AGENDA: 'ajouter_agenda', MEMOIRE: 'memoriser', COURSE: 'ajouter_courses' };
  for (const m of content.matchAll(ACTION_RE)) {
    const [, kind, raw] = m;
    if (kind !== 'MEMOIRE' && !plan) continue;
    const p = raw.split('|').map((x) => x.trim());
    const args = { TACHE: { titre: p[0] }, RAPPEL: { quand: p[0], texte: p[1] }, AGENDA: { date: p[0], heure: p[1], titre: p[2], duree: p[3] },
      MEMOIRE: { fait: p[0] }, COURSE: { articles: p[0].split(',') } }[kind];
    const r = await executeTool({ function: { name: map[kind], arguments: args } }, ctx);
    if (r.label) labels.push(r.label);
  }
  return labels;
}

const IDEA_ICONS = { agenda: CalendarDays, late: AlarmClock, task: SquareCheckBig, goal: Goal, day: Sun, write: PenLine, learn: GraduationCap, idea: Lightbulb };
const strip = (s) => (s || '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(ACTION_RE, '').trim();


const MAX_ROUNDS = 8;
/** Message au format du modèle. Un document long est réduit aux passages utiles à la question ; ceux des messages passés, davantage. */
const toApi = (m, i, list) => {
  if (m.role === 'assistant') return { role: 'assistant', content: strip(m.content) };
  const att = (m.files || []).filter((f) => f.text).map((f) => `\n\n--- Fichier joint : ${f.name} ---\n${fitDocument(f.text, list[list.length - 1].content, i === list.length - 1 ? 26000 : 9000)}`).join('');
  const images = (m.files || []).filter((f) => f.image).map((f) => f.image);
  return { role: 'user', content: m.content + att, ...(images.length ? { images } : {}) };
};

export default function Chat({ settings, setSettings, models, aiOnline, data, home, pendingPrompt, clearPending, onExport }) {
  const [convs, setConvs, convsLoaded] = usePersistent('conversations', []);
  const [prompts, setPrompts] = usePersistent('prompts', []);
  const [activeId, setActiveId] = useState(null);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [agentId, setAgentId] = useState('');
  const [streaming, setStreaming] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [passage, setPassage] = useState(null); // citation exacte d'un document
  const [pdfView, setPdfView] = useState(null); // { path, passage, title }
  // Organisation : dossiers, épingles, recherche dans tous les messages
  const [chatFolders, setChatFolders] = usePersistent('chatFolders', []);
  const [folder, setFolder] = useState('all');
  const [newFolder, setNewFolder] = useState(null);
  const [moving, setMoving] = useState(null);
  const [q, setQ] = useState('');
  const [flash, setFlash] = useState(null);
  const folders = [...new Set([...(chatFolders || []), ...convs.map((c) => c.folder).filter(Boolean)])];
  const patchConv = (id, patch) => setConvs((l) => l.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const addFolder = () => { const n = (newFolder || '').trim(); if (n && !folders.includes(n)) setChatFolders((l) => [...(l || []), n]); setNewFolder(null); if (n) setFolder(n); };
  const removeFolder = (f) => {
    if (!window.confirm(`Supprimer le dossier « ${f} » ? Les discussions qu'il contient sont conservées.`)) return;
    setChatFolders((l) => (l || []).filter((x) => x !== f));
    setConvs((l) => l.map((c) => (c.folder === f ? { ...c, folder: null } : c)));
    setFolder('all');
  };
  const shownConvs = convs
    .filter((c) => folder === 'all' || (folder === 'pinned' ? c.pinned : c.folder === folder))
    .map((c, i) => [c, i]).sort((a, b) => (!!b[0].pinned - !!a[0].pinned) || a[1] - b[1]).map(([c]) => c);
  const hits = q.trim().length >= 2 ? findInConvs(convs, q) : [];
  const openHit = (h) => {
    setActiveId(h.id);
    setFlash(h.idx);
    setTimeout(() => document.querySelector(`.msg[data-i="${h.idx}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 120);
    setTimeout(() => setFlash(null), 2200);
  };
  const [editing, setEditing] = useState(null); // { i, text }
  const [libOpen, setLibOpen] = useState(false);
  const voice = useVoice();
  const endRef = useRef();
  const convsRef = useRef(convs); convsRef.current = convs;
  const dataRef = useRef(data); dataRef.current = data;
  const settingsRef = useRef(settings); settingsRef.current = settings;
  // Strata : consignes lues d'avance dès qu'une nouvelle discussion est ouverte
  const strataUp = !!models.find((m) => m.strata)?.up;
  useEffect(() => { if (strataUp && !activeId && !streaming && !pendingPrompt && document.documentElement.dataset.saving !== 'true') prime(ctxRef.current); }, [strataUp, activeId, streaming, settings.model]);
  /** Modèle en ligne proposé pour « Réessayer avec ☁ ». */
  const cloudRetry = settings.cloudRetryModel && models.some((m) => m.name === settings.cloudRetryModel) ? settings.cloudRetryModel : models.find((m) => m.cloud)?.name;
  const ctxRef = useRef({}); ctxRef.current = { data, settings, home, convs };
  const turnsRef = useRef({}); const stopWait = useRef(null);
  const running = useRef(new Map()); // uiId → tour (null tant qu'il se prépare) : ce qui est en cours dans cette page
  // Page quittée pendant une réponse : la demande s'arrête, la réponse reçue jusque-là est gardée (sinon : sablier pour toujours)
  useEffect(() => () => {
    const cut = new Map([...running.current].map(([id, t]) => [id, t || {}]));
    if (!cut.size) return;
    for (const t of cut.values()) {
      t.gone = true; if (t.reqId) bridge.ai.abort(t.reqId);
      if (t.taskId) endTask(t.taskId, { ok: false, aborted: true });
      t.onDone?.(strip(t.display) || 'Réponse interrompue.');
    }
    bridge.store.get('conversations').then((l) => { if (Array.isArray(l)) bridge.store.set('conversations', closeCut(l, cut)); });
  }, []);
  // Au retour, une réponse restée « en cours » (CLARA fermée pendant qu'elle écrivait) n'a plus de tour : on la ferme
  const staleDone = useRef(false);
  useEffect(() => {
    if (staleDone.current || !convsLoaded.current) return;
    staleDone.current = true;
    const live = new Set(running.current.keys());
    if (hasOpen(convs, live)) setConvs((l) => closeCut(l, new Map(), live));
  }, [convs]);

  const active = convs.find((c) => c.id === activeId) || null;
  useEffect(() => { if (active) setAgentId(active.agent || ''); }, [activeId]);  
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [active?.messages]);
  const flight = useRef(null); // question écrite au clavier, en route vers sa bulle
  useLayoutEffect(() => {
    if (!flight.current) return;
    endRef.current?.scrollIntoView({ block: 'end' });
    flyMessage(flight.current, [...document.querySelectorAll('.msg.user .bubble')].at(-1));
    flight.current = null;
  }, [active?.messages]);

  const patchMsg = (msgUid, fn) => setConvs((list) => list.map((c) => {
    const idx = c.messages.findIndex((m) => m.uid === msgUid);
    if (idx < 0) return c;
    const msgs = [...c.messages];
    const next = fn({ ...msgs[idx] });
    if (next.pending && next.status && next.status !== msgs[idx].status) next.steps = pushStep(next.steps, next.status);
    msgs[idx] = next;
    return { ...c, messages: msgs };
  }));

  /* ------------------ moteur de tour (outils en plusieurs allers-retours) ------------------ */
  const startRound = (turn) => {
    if (turn.gone) return; // page quittée pendant une action
    running.current.set(turn.uiId, turn);
    const id = uid();
    turn.reqId = id; turn.roundText = ''; turn.toolCalls = [];
    turnsRef.current[id] = turn;
    if (!turn.taskId) turn.taskId = startTask({ label: turn.user || 'Discussion', agent: findAgent(turn.agent || turn.expert)?.name || null, source: turn.remote ? 'à distance' : 'discussion' });
    setAbort(turn.taskId, () => bridge.ai.abort(id));
    setStreaming(id);
    const s = settingsRef.current;
    const cloud = isCloudModel(turn.model);
    const last = turn.round >= MAX_ROUNDS - 1;
    if (last && !turn.closing) { turn.closing = true; turn.api.push({ role: 'user', content: LAST_ROUND }); }
    const tools = turn.tools?.length && (cloud || !last) ? turn.tools : null;
    const think = !turn.noThink && !!s.think;
    const options = chatOptions({ kind: turn.kind, think, settings: s });
    bridge.ai.chat(id, {
      model: turn.model, stream: true, think,
      options,
      messages: turn.api,
      ...(tools ? { tools } : {}),
    });
  };

  const summarize = async (convId) => {
    const c = convsRef.current.find((x) => x.id === convId);
    if (!c || c.messages.length < 24 || isLive(convId)) return;
    const upTo = c.messages.length - 12;
    if ((c.summaryUpTo || 0) >= upTo - 6) return;
    const chunk = c.messages.slice(c.summaryUpTo || 0, upTo).map((m) => `${m.role === 'user' ? 'Utilisateur' : 'CLARA'} : ${strip(m.content).slice(0, 1200)}`).join('\n');
    try {
      const sum = await askOnce({ model: settingsRef.current.model,
        prompt: `${c.summary ? 'Résumé existant :\n' + c.summary + '\n\n' : ''}Nouveaux échanges :\n${chunk}\n\nRédige un résumé factuel et compact (10 lignes maximum) de toute la conversation : sujets, décisions, informations importantes, questions en suspens.` });
      setConvs((l) => l.map((x) => (x.id === convId ? { ...x, summary: sum, summaryUpTo: upTo } : x)));
    } catch { /* résumé facultatif */ }
  };

  const finalize = async (turn, ch, error) => {
    running.current.delete(turn.uiId);
    if (!error && !ch.aborted && !turn.legacy && !turn.acted && falseClaim(strip(turn.display), turn.user)) turn.display += NOT_DONE;
    let labels = turn.labels;
    if (!error && turn.legacy) labels = [...labels, ...(await runLegacyActions(turn.display, ctxRef.current, turn.user))];
    patchMsg(turn.uiId, (m) => ({
      ...m, content: turn.display, pending: false, status: null, steps: undefined, startedAt: undefined, stats: ch.stats,
      done: !error && !ch.aborted && m.startedAt && m.steps?.length > 1 ? { ms: Date.now() - m.startedAt, steps: m.steps } : undefined, error: error || undefined,
      actions: labels.length ? labels : undefined, acts: turn.acts?.length ? turn.acts : undefined, sources: turn.sources.length ? turn.sources : undefined,
      genImages: turn.images?.length ? turn.images : undefined,
      pendingMemories: turn.memories?.length ? turn.memories : undefined,
      pendingSkills: turn.skillProps?.length ? turn.skillProps : undefined,
      model: turn.model, fellBack: turn.fellBack || undefined,
    }));
    if (turn.live && !turn.fellBack && !error && !ch.aborted && !turn.closing && !turn.legacy) { keepLive(turn); if (document.documentElement.dataset.saving !== 'true') setTimeout(() => renew(ctxRef.current, turn.convId), 300); }
    setStreaming(null);
    endTask(turn.taskId, { ok: !error, aborted: !!ch.aborted });
    if (!error && !ch.aborted && !turn.silent && (turn.speak || agentOn(dataRef.current.agents, 'voix'))) {
      speak(strip(turn.display), settingsRef.current);
    }
    turn.onDone?.(error ? `Désolée, une erreur est survenue : ${error}` : strip(turn.display));
    setTimeout(() => summarize(turn.convId), 500);
  };

  const handleTools = async (turn) => {
    turn.api.push({ role: 'assistant', content: turn.roundText, tool_calls: turn.toolCalls, ...(turn.raw ? { _raw: turn.raw } : {}) });
    turn.raw = null;
    if (isStrataModel(turn.model)) turn.display = ''; // elle annonce l'action, puis la redit une fois faite
    if (turn.display.trim()) turn.display = turn.display.trimEnd() + '\n\n';
    for (const call of turn.toolCalls) {
      const name = call.function?.name; const key = callKey(call);
      if (name === MORE_TOOLS || turn.seen.has(key)) {
        if (name === MORE_TOOLS) turn.tools = turn.live && !turn.fellBack ? moreFor(turn, call.function?.arguments?.besoin || '') : turn.allTools;
        turn.api.push({ role: 'tool', content: name === MORE_TOOLS ? moreToolsResult(turn.tools) : REPEATED, tool_name: name });
        continue;
      }
      turn.seen.add(key);
      patchMsg(turn.uiId, (m) => ({ ...m, status: `Action : ${call.function?.name?.replace(/_/g, ' ')}…` }));
      const r = await executeTool(call, { ...ctxRef.current, remote: turn.remote, agentRights: turn.agentRights, taskId: turn.taskId, userText: turn.user, flags: turn.flags, batch: turn.toolCalls });
      if (r.label) { turn.labels.push(r.label); if (r.entry) turn.acts = [...(turn.acts || []), { id: r.entry, label: r.label }]; }
      if (r.created || r.memory || r.skill || (r.label && isAction(name))) turn.acted = true;
      if (r.sources) turn.sources.push(...r.sources);
      if (r.images) turn.images = [...(turn.images || []), ...r.images];
      if (r.memory) turn.memories = [...(turn.memories || []), r.memory];
      if (r.skill) turn.skillProps = [...(turn.skillProps || []), r.skill];
      turn.api.push({ role: 'tool', content: r.result, tool_name: call.function?.name });
    }
    patchMsg(turn.uiId, (m) => ({ ...m, actions: [...turn.labels], status: 'Rédaction de la réponse…' }));
    turn.round++;
    if (isStopped(turn.taskId)) { finalize(turn, { aborted: true }, null); return; }
    startRound(turn);
  };

  useEffect(() => bridge.ai.onChunk((ch) => {
    const turn = turnsRef.current[ch.id];
    if (!turn) return;
    if (ch.thinking && !turn.thinkShown) { turn.thinkShown = true; patchMsg(turn.uiId, (m) => ({ ...m, status: 'Réflexion approfondie…' })); }
    if (ch.content) { turn.roundText += ch.content; turn.display += ch.content; turn.thinkShown = false; }
    if (ch.tool_calls?.length) turn.toolCalls.push(...ch.tool_calls);
    if (ch.raw) turn.raw = ch.raw; // modèles en ligne (Claude) : blocs d'origine à renvoyer tels quels dans la boucle d'outils
    if (ch.content) {
      patchMsg(turn.uiId, (m) => ({ ...m, content: turn.display, status: null }));
      // Diffusion au fil de l'eau (fenêtre rapide), au plus toutes les 120 ms
      if (turn.onProgress && Date.now() - (turn.lastProgress || 0) > 120) { turn.lastProgress = Date.now(); turn.onProgress(strip(turn.display)); }
    }
    if (!ch.done) return;
    delete turnsRef.current[ch.id];
    if (ch.error) {
      if (turn.tools && /support.*tools|tools.*not supported/i.test(ch.error)) {
        turn.tools = null; turn.legacy = true;
        turn.api[0] = { role: 'system', content: systemPrompt(settingsRef.current, dataRef.current, turn.agent || turn.expert, { ...turn.ctx, legacy: true }) };
        startRound(turn);
        return;
      }
      if (isCloudModel(turn.model) && !turn.fellBack && !ch.aborted) {
        turn.fellBack = ch.error;
        turn.model = STRATA_MODEL;
        turn.api = turn.api.map(({ _raw, ...m }) => m);
        // Un modèle en ligne reçoit tous les outils ; un modèle local s'y perd (réponse hors sujet, action non demandée) : on refait le tri
        if (turn.tools) turn.tools = turn.pickTools({ always: turn.api.flatMap((m) => m.tool_calls || []).map((c) => c.function?.name) });
        patchMsg(turn.uiId, (m) => ({ ...m, model: STRATA_MODEL, status: 'Modèle en ligne indisponible : réponse avec Strata…' }));
        startRound(turn);
        return;
      }
      finalize(turn, ch, ch.error);
      return;
    }
    if (turn.toolCalls.length && turn.round < MAX_ROUNDS - 1 && !ch.aborted) { handleTools(turn); return; }
    // Relecture : action annoncée sans outil, étape promise et non faite, réponse vide → une correction (deux au plus)
    const fix = !ch.aborted && turn.fixes < 2 && turn.round < MAX_ROUNDS - 1 && !turn.legacy
      ? reviewAnswer(strip(turn.roundText), { acted: turn.acted, tried: turn.seen.size > 0, hasTools: !!turn.tools?.length, asked: turn.user }) : null;
    if (fix) {
      turn.fixes++; turn.round++;
      if (strip(turn.roundText)) { turn.before = turn.display; turn.api.push({ role: 'assistant', content: strip(turn.roundText), ...(turn.raw ? { _raw: turn.raw } : {}) }); } else turn.noThink = true;
      turn.raw = null; turn.display = '';
      turn.api.push({ role: 'user', content: '[Contrôle automatique] ' + fix });
      patchMsg(turn.uiId, (m) => ({ ...m, status: 'Vérification de la réponse…' }));
      startRound(turn);
      return;
    }
    if (!strip(turn.display) && turn.before) turn.display = turn.before;
    finalize(turn, ch);
  }), []);  

  const pickModel = (files, content = '', agent = '') => {
    const needVision = files.some((f) => f.image);
    // Modèle choisi pour cet agent (Agents IA › modèle)
    const agentModel = agent && settings.agentModels?.[agent];
    if (!needVision && agentModel && models.some((m) => m.name === agentModel)) return agentModel;
    const cur = models.find((m) => m.name === settings.model);
    // Choix automatique : modèle rapide pour les questions courtes et simples
    if (!needVision && !files.length && settings.autoRoute && isCloudModel(settings.model) && settings.fastModel && settings.fastModel !== settings.model
      && models.some((m) => m.name === settings.fastModel) && !agent && content.length < 160
      && !/\b(analys|expliqu|r[ée]dig|[ée]cri|code|programm|plan|compar|r[ée]sum|tradu|calcul|pourquoi|d[ée]taill|strat[ée]g|projet)/i.test(content)) {
      return settings.fastModel;
    }
    if (!needVision || cur?.capabilities?.includes('vision')) return settings.model;
    return pickVision(settings, models) || settings.model;
  };

  const send = async (text, { convId = activeId, files = attachments, agent = agentId, viaVoice = false, silent = false, onDone, onProgress, keepConv, truncateAt, forceModel, remote = false } = {}) => {
    const content = text.trim();
    if (!content && !files.length) return;
    if (settings.childMode && content && !remote) data.childReport?.(content);
    if (streaming) { onDone?.('Un instant, je termine ma réponse précédente.'); return; }
    if (!settings.model) { alert('Aucun modèle sélectionné. Allez dans Paramètres.'); onDone?.('Aucun modèle n’est sélectionné.'); return; }
    let conv = convsRef.current.find((c) => c.id === convId);
    if (!conv) {
      conv = { id: uid(), title: (content || files[0]?.name || 'Discussion').slice(0, 48), created: Date.now(), agent, messages: [] };
      setActiveId(conv.id);
    }
    // Modifier / régénérer : on repart de ce point de la conversation
    if (truncateAt != null) conv = { ...conv, messages: conv.messages.slice(0, truncateAt), summary: truncateAt < (conv.summaryUpTo || 0) ? '' : conv.summary, summaryUpTo: Math.min(conv.summaryUpTo || 0, truncateAt) };
    if (keepConv) keepConv.current = conv.id;
    let model = forceModel || pickModel(files, content, agent);
    if (conv.private && isCloudModel(model)) model = STRATA_MODEL; // discussion privée : jamais en ligne
    if (files.some((f) => f.image) && !models.find((m) => m.name === model)?.capabilities?.includes('vision')) {
      alert('Aucun modèle ne voit les images pour l’instant. Ouvrez Strata et lancez un modèle qui voit les images, puis réessayez.');
      return;
    }
    const uiId = uid(); running.current.set(uiId, null);
    // Scénario vocal (« CLARA, bonne nuit ») : la phrase lance la routine correspondante, avec les outils de la discussion
    const scen = !files.length && truncateAt == null ? matchScenario(content, data.routines || []) : null;
    if (scen) data.setRoutines?.((l) => l.map((x) => (x.id === scen.id ? { ...x, lastAt: Date.now() } : x)));
    const userMsg = { role: 'user', at: Date.now(), content: scen ? scenarioPrompt(scen, content) : content || (files.some((f) => f.image) ? 'Décris et analyse cette image.' : 'Analyse ce fichier.'),
      files: files.map((f) => (f.image ? { name: f.name, image: f.image } : { name: f.name, text: f.text.slice(0, 150000) })) };
    const history = [...conv.messages, userMsg];
    if (content && text === input && truncateAt == null && !viaVoice && !silent && !remote) flight.current = takeOff(document.querySelector('.composer textarea'));
    setConvs((list) => [{ ...conv, agent, messages: [...history, { role: 'assistant', content: '', pending: true, uid: uiId, model, agent, status: 'Réflexion…', steps: ['Réflexion'], startedAt: Date.now() }] },
      ...list.filter((c) => c.id !== conv.id)]);
    setInput(''); setAttachments([]);
    dataRef.current.log(`Question à CLARA : ${(content || files[0]?.name || '').slice(0, 40)}`);

    // Contexte : documents (RAG automatique) et liens collés par l'utilisateur
    const d = dataRef.current;
    // « /savoir-faire » en tête du message : la méthode est donnée au modèle pour ce tour
    const cmd = parseSkillCommand(content, d.skills);
    if (cmd.used.length) d.setSkills((l) => l.map((x) => (cmd.used.some((k) => k.id === x.id) ? { ...x, uses: (x.uses || 0) + 1, lastUsed: Date.now() } : x)));
    const ctx = { rag: [], web: [], summary: conv.summary || '', skillsUsed: cmd.used, help: helpForQuestion(content) };
    if (agentOn(d.agents, 'recherche') && d.knowledge.length && (cmd.rest || content) && !cmd.used.length) {
      // Deux mots de la question au moins : un seul mot en commun donne trop de passages hors sujet
      ctx.rag = rankPassages(d.knowledge, searchQuery(content, conv.messages.filter((m) => m.role === 'user').pop()?.content), { k: 5, words: 2 });
    }
    const urls = settings.web ? content.match(/https?:\/\/[^\s)]+/g) || [] : [];
    for (const u of urls.slice(0, 2)) {
      patchMsg(uiId, (m) => ({ ...m, status: 'Lecture de la page Web…' }));
      const r = await bridge.web.fetch(u);
      if (r.ok) ctx.web.push({ title: r.title, url: u, text: r.text.slice(0, 6000) });
    }

    // Beaucoup de souvenirs : ceux qui ont un rapport avec la demande passent devant
    const query = searchQuery(content, conv.messages.filter((m) => m.role === 'user').pop()?.content);
    // Aucun agent choisi : CLARA prend d'elle-même la méthode du spécialiste adapté
    const expert = agent || settings.childMode || cmd.used.length || scen ? '' : expertFor(content, (id) => agentOn(d.agents, id));
    Object.assign(ctx, { query });

    ctxRef.current.convId = conv.id;
    const agentRights = findAgent(agent)?.custom ? findAgent(agent).rights : undefined;
    const allTools = buildTools({ ...ctxRef.current, agentRights });
    const recent = conv.messages.slice(-2).map((m) => strip(m.content)).join(' ');
    const pickTools = (opts) => selectTools(allTools, userMsg.content, { recent, ...opts });
    const tools = pickTools({ all: isCloudModel(model) });
    const turn = {
      uiId, convId: conv.id, model, agent, user: content, speak: viaVoice, silent, onDone, onProgress, ctx, remote, agentRights,
      tools, allTools, pickTools, expert, kind: kindOf(content, { agent: agent || expert, files: files.length }), seen: new Set(), flags: new Set(ctx.web?.length ? ['untrusted'] : []), fixes: 0, acted: false, files: files.length,
      legacy: false, round: 0, display: '', labels: [],
      sources: [...ctx.rag.map(docSource), ...ctx.web.map((w) => ({ type: 'web', label: w.title, url: w.url }))],
      api: [
        { role: 'system', content: systemPrompt(settings, d, agent || expert, { ...ctx, hasTools: tools.length > 0 }) },
        ...history.slice(conv.summaryUpTo || 0).slice(-16).map(toApi),
      ],
    };
    running.current.set(uiId, turn);
    if (isStrataModel(model)) {
      const past = turn.api.slice(1, -1); while (past.length && past[0].role !== 'user') past.shift();
      setStreaming(uiId); // les consignes sont peut-être encore en lecture : « Arrêter » doit marcher aussi pendant cette attente
      const ready = await Promise.race([strataTurn(ctxRef.current, { ...ctx, agent, expert, conv, past, user: turn.api.at(-1), allTools, text: userMsg.content }), new Promise((ok) => { stopWait.current = () => ok(null); })]);
      stopWait.current = null;
      if (!ready) { finalize(turn, { aborted: true }); return; }
      Object.assign(turn, ready);
    }
    turn.api = fitHistory(turn.api, turn.tools);
    startRound(turn);
  };

  // Demande venant d'une autre page (accueil, fichiers, agents, fenêtre rapide…)
  useEffect(() => {
    if (!pendingPrompt) return;
    const { text = '', files = [], agent, voice: v, silent, onDone, onProgress, keepConv, remote } = pendingPrompt;
    // Mains libres / fenêtre rapide : on poursuit la même conversation pour garder le contexte.
    const convId = keepConv ? (convsRef.current.find((c) => c.id === keepConv.current)?.id || null) : null;
    setActiveId(convId);
    if (agent !== undefined) setAgentId(agent);
    if (/[:\n]\s*$/.test(text) && !files.length) { setInput(text); }
    else if (files.length && !text) { setAttachments(files); }
    else if (text || files.length) {
      setTimeout(() => send(text, { convId, files, agent: agent ?? agentId, viaVoice: v, silent, onDone, onProgress, keepConv, remote }), 0);
    }
    clearPending();
  }, [pendingPrompt]);  

  const attach = async () => {
    for (const p of await bridge.fs.pickFiles()) {
      try { const a = await loadAttachment(p); setAttachments((l) => [...l, a]); } catch (e) { alert(e.message); }
    }
  };
  const captureScreen = async () => {
    const r = await bridge.sys.screenshot();
    if (!r.ok) return alert('Capture impossible : ' + r.error);
    const image = await shrinkImage(r.image, 'image/png');
    setAttachments((l) => [...l, { name: `Capture ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`, image }]);
  };

  /** Régénère la réponse d'index i (renvoie le message utilisateur qui la précède). */
  const regenerate = (i, forceModel) => {
    const msgs = active.messages;
    const u = msgs.slice(0, i).map((m, j) => [m, j]).reverse().find(([m]) => m.role === 'user');
    if (!u) return;
    const [um, ui] = u;
    send(um.content, { convId: active.id, files: um.files || [], agent: active.agent || '', truncateAt: ui, forceModel });
  };
  /** Remplace un message envoyé, puis relance la conversation à partir de lui. */
  const saveEdit = (i, text) => {
    const um = active.messages[i];
    setEditing(null);
    if (!text.trim() || text.trim() === um.content) return;
    send(text, { convId: active.id, files: um.files || [], agent: active.agent || '', truncateAt: i });
  };
  const confirmMemory = (msgUid, memId, keep) => {
    if (keep) data.setMemories((l) => l.map((m) => (m.id === memId ? { ...m, pending: false } : m)));
    else data.setMemories((l) => l.filter((m) => m.id !== memId));
    patchMsg(msgUid, (m) => ({ ...m, pendingMemories: (m.pendingMemories || []).map((x) => (x.id === memId ? { ...x, state: keep ? 'kept' : 'forgotten' } : x)) }));
  };

  const confirmSkill = (msgUid, skillId, keep) => {
    const prop = convsRef.current.flatMap((c) => c.messages).find((m) => m.uid === msgUid)?.pendingSkills?.find((x) => x.id === skillId);
    if (prop?.kind === 'agent' || prop?.kind === 'revision') {
      data.reviewAgentProposal?.(skillId, prop.kind, keep);
      patchMsg(msgUid, (m) => ({ ...m, pendingSkills: (m.pendingSkills || []).map((x) => (x.id === skillId ? { ...x, state: keep ? 'kept' : 'forgotten' } : x)) }));
      return;
    }
    if (keep) data.setSkills((l) => l.map((k) => (k.id === skillId ? { ...k, pending: false } : k)));
    else data.setSkills((l) => l.filter((k) => k.id !== skillId));
    patchMsg(msgUid, (m) => ({ ...m, pendingSkills: (m.pendingSkills || []).map((x) => (x.id === skillId ? { ...x, state: keep ? 'kept' : 'forgotten' } : x)) }));
    if (keep) data.log('Nouveau savoir-faire : ' + (data.skills.find((k) => k.id === skillId)?.title || ''));
  };

  // Suggestions pendant la saisie : « / » = savoir-faire, « @ » = référence à joindre
  const [suggIdx, setSuggIdx] = useState(0);
  const slashQ = /^\/([a-z0-9-]*)$/i.exec(input)?.[1];
  const atQ = slashQ == null ? mentionQuery(input) : null;
  const suggestions = slashQ != null
    ? activeSkills(data.skills).filter((k) => k.slug.startsWith(slashQ.toLowerCase())).slice(0, 8).map((k) => ({ key: k.id, kind: 'skill', label: '/' + k.slug, sub: k.description || k.title, k }))
    : atQ != null ? searchMentions(mentionables(data), atQ).map((x) => ({ key: x.kind + x.id, kind: x.kind, label: x.label, sub: MENTION_KINDS[x.kind], x })) : [];
  const pickSuggestion = (sg) => {
    if (sg.kind === 'skill') setInput(sg.label + ' ');
    else { setAttachments((l) => [...l.filter((f) => f.name !== `${MENTION_KINDS[sg.x.kind]} : ${sg.x.label}`), { name: `${MENTION_KINDS[sg.x.kind]} : ${sg.x.label}`, text: sg.x.text }]); setInput(dropMentionQuery(input)); }
    setSuggIdx(0);
  };

  const remove = (id) => {
    const c = convs.find((x) => x.id === id);
    data.removeWithUndo(setConvs, (x) => x.id === id, `Discussion « ${(c?.title || '').slice(0, 40)} » supprimée`);
    if (id === activeId) setActiveId(null);
  };
  const persona = findAgent(agentId);
  const hint = voiceHint(voice);
  const lastAi = active?.messages.findLastIndex((m) => m.role === 'assistant') ?? -1;
  // Diaporama tiré de la réponse (titres et listes), sans repasser par l'IA.
  const saveDeck = async (text) => {
    const deck = deckFromMarkdown(strip(text), active?.title || 'Réponse de CLARA');
    if (!deck) { alert('Cette réponse est trop courte pour en faire un diaporama.'); return; }
    const r = await bridge.pptx.save(deck);
    if (r && !r.ok && !r.canceled) alert(r.error);
  };
  // Plan d'action de la réponse → tâches (annulables depuis le bandeau).
  const addPlanTasks = (text) => {
    const open = new Set((data.tasks || []).filter((t) => !t.done).map((t) => t.title.trim().toLowerCase()));
    const titles = planTasks(strip(text)).filter((t) => !open.has(t.toLowerCase()));
    if (!titles.length) { alert('Ces tâches sont déjà dans votre liste.'); return; }
    const now = Date.now();
    const items = titles.map((title, k) => ({ id: uid(), title, done: false, created: now - k, due: null, priority: 1, repeat: null, status: 'todo', subtasks: [] }));
    data.addWithUndo(data.setTasks, items, items.length > 1 ? `${items.length} tâches créées dans Tâches` : '1 tâche créée dans Tâches');
  };

  return (
    <div className="page" style={{ paddingBottom: 18 }}>
      <div className="chat">
        <div className="card" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <button className="btn" style={{ justifyContent: 'center', marginBottom: 14 }} onClick={() => { setActiveId(null); setInput(''); setAttachments([]); }}>
            <Plus size={16} /> Nouvelle discussion
          </button>
          <div className="conv-search">
            <Search size={13} />
            <input placeholder="Rechercher dans les discussions" value={q} onChange={(e) => setQ(e.target.value)} />
            {q && <button onClick={() => setQ('')} title="Effacer"><X size={12} /></button>}
          </div>
          {!q && (
            <div className="conv-folders">
              <button className={folder === 'all' ? 'on' : ''} onClick={() => setFolder('all')}>Toutes</button>
              {convs.some((c) => c.pinned) && <button className={folder === 'pinned' ? 'on' : ''} onClick={() => setFolder('pinned')}><Pin size={11} /> Épinglées</button>}
              {folders.map((f) => (
                <button key={f} className={folder === f ? 'on' : ''} onClick={() => setFolder(f)} onDoubleClick={() => removeFolder(f)} title="Double-clic pour supprimer le dossier"><Folder size={11} /> {f}</button>
              ))}
              {newFolder === null
                ? <button onClick={() => setNewFolder('')} title="Nouveau dossier"><FolderPlus size={12} /></button>
                : <input autoFocus className="conv-newf" placeholder="Nom du dossier" value={newFolder} onChange={(e) => setNewFolder(e.target.value)}
                  onBlur={() => setNewFolder(null)} onKeyDown={(e) => { if (e.key === 'Enter') addFolder(); if (e.key === 'Escape') setNewFolder(null); }} />}
            </div>
          )}
          <div className="convs">
            {convs.length === 0 && <div className="dim" style={{ fontSize: 12, padding: 8 }}>Vos discussions restent sur ce PC.</div>}
            {q ? (
              <>
                {hits.map((h) => (
                  <div key={h.id + ':' + h.idx} className={'c hit' + (h.id === activeId ? ' active' : '')} role="button" tabIndex={0} onClick={() => openHit(h)} onKeyDown={onPress(() => openHit(h))}>
                    <div><b>{h.title}</b><small>{h.before}<mark>{h.match}</mark>{h.after}</small></div>
                  </div>
                ))}
                {!hits.length && q.trim().length >= 2 && <div className="dim" style={{ fontSize: 12, padding: 8 }}>Aucun message ne contient « {q} ».</div>}
              </>
            ) : shownConvs.map((c) => {
              const a = findAgent(c.agent);
              return (
                <div key={c.id} className={'c' + (c.id === activeId ? ' active' : '')} role="button" tabIndex={0}
                  onClick={() => setActiveId(c.id)} onKeyDown={onPress(() => setActiveId(c.id))} style={{ cursor: 'pointer' }}>
                  {a ? <a.icon size={14} color={a.color} /> : <MessageSquare size={14} />}<span title={c.title}>{c.title}</span>
                  {c.pinned && <Pin size={11} className="pin-on" />}
                  <div className="c-tools"><button className="del" onClick={(e) => { e.stopPropagation(); patchConv(c.id, { pinned: !c.pinned }); }} title={c.pinned ? 'Désépingler' : 'Épingler'}>{c.pinned ? <PinOff size={13} /> : <Pin size={13} />}</button>
                  <button className="del" onClick={(e) => { e.stopPropagation(); setMoving(moving === c.id ? null : c.id); }} title="Ranger dans un dossier"><FolderInput size={13} /></button>
                  <button className="del" onClick={(e) => { e.stopPropagation(); remove(c.id); }} title="Supprimer"><Trash2 size={13} /></button></div>
                  {moving === c.id && (
                    <div className="conv-move" onClick={(e) => e.stopPropagation()}>
                      <button className={!c.folder ? 'on' : ''} onClick={() => { patchConv(c.id, { folder: null }); setMoving(null); }}>Aucun dossier</button>
                      {folders.map((f) => <button key={f} className={c.folder === f ? 'on' : ''} onClick={() => { patchConv(c.id, { folder: f }); setMoving(null); }}><Folder size={11} /> {f}</button>)}
                      {!folders.length && <span className="dim">Créez d'abord un dossier (+ ci-dessus).</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className={'card thread' + (dragOver ? ' drag' : '')}
          onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDragOver(true); } }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false); }}
          onDrop={async (e) => {
            e.preventDefault();
            setDragOver(false);
            for (const file of [...e.dataTransfer.files]) {
              const p = bridge.fs.pathFor(file);
              if (!p) continue;
              try { const a = await loadAttachment(p); setAttachments((l) => [...l, a]); } catch (err) { alert(err.message); }
            }
          }}>
          {dragOver && <div className="drop-hint"><Paperclip size={28} /> Déposez vos fichiers ici (PDF, Word, Excel, images, textes)</div>}
          <div className="thread-head">
            <LogoMark size={28} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{active ? active.title : 'Nouvelle discussion'}</div>
              <div className="dim" style={{ fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                <i className={'dot' + (aiOnline || isCloudModel(settings.model) ? '' : ' off')} style={{ width: 6, height: 6, marginRight: 6, ...(isCloudModel(settings.model) ? { background: '#3b82f6', color: '#3b82f6' } : {}) }} />
                {isCloudModel(settings.model) ? <span className="cloud-warn">☁ Modèle en ligne : vos messages sont envoyés au fournisseur ({modelLabel(settings.model).split(' · ')[1].replace(' (en ligne)', '')})</span> : aiOnline ? (active?.summary ? 'IA locale · conversation longue résumée automatiquement' : 'IA locale via Strata — vos données restent sur ce PC') : 'Strata ne répond pas : ouvrez-la et lancez un modèle'}
                {!aiOnline && !isCloudModel(settings.model) && bridge.isDesktop && (
                  <button className="pill" style={{ marginLeft: 8, padding: '2px 9px', fontSize: 11 }}
                    onClick={async () => { const r = await bridge.strata.open(); if (!r.ok) alert(r.error); }}>Ouvrir Strata</button>
                )}
              </div>
            </div>
            <select value={agentId} onChange={(e) => setAgentId(e.target.value)} title="Agent spécialisé">
              <option value="">CLARA — général</option>
              {allAgents().filter((a) => a.kind === 'persona' && agentOn(data.agents, a.id)).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <ReplyTune settings={settings} setSettings={setSettings} />
            <button className={'pill' + (settings.web ? ' web-on' : '')} onClick={() => setSettings((s) => ({ ...s, web: !s.web }))}
              title={settings.web ? 'Mode Web activé : CLARA peut chercher sur Internet' : 'Mode hors ligne'}>
              <Globe size={13} /> <span className="th-t">{settings.web ? 'Web activé' : 'Hors ligne'}</span></button>
            {active && (
              <button className={'pill' + (active.private ? ' web-on' : '')} onClick={() => patchConv(active.id, { private: !active.private })}
                title={active.private ? 'Discussion privée : elle reste 100 % locale, même si le modèle principal est en ligne' : 'Rendre cette discussion privée (100 % locale)'}>
                {active.private ? <Lock size={13} /> : <LockOpen size={13} />} <span className="th-t">{active.private ? 'Privée' : 'Normale'}</span></button>
            )}
            <Cpu size={15} className="muted" />
            <select aria-label="Modèle d'IA" value={settings.model} onChange={(e) => setSettings((s) => ({ ...s, model: e.target.value }))}>
              {models.map((m) => (
                <option key={m.name} value={m.name}>{modelLabel(m.name)}{m.capabilities?.includes('vision') ? ' 👁' : ''}</option>
              ))}
            </select>
          </div>

          <div className="messages">
            {!active && (
              <div className="empty-chat">
                {persona && <persona.icon size={56} color={persona.color} />}
                <h2>{persona ? <>Agent <span className="accent">{persona.name}</span></> : <>Bonjour{settings.userName ? ` ${settings.userName}` : ''}, je suis</>}</h2>
                {!persona && <Wordmark baseline={false} size={48} />}
                <p>{persona ? persona.desc : 'Posez une question, joignez un fichier, montrez-moi votre écran ou parlez au micro.'}</p>
                {!persona && <div className="chat-ideas">{chatIdeas(settings.childMode ? {} : data).map((x) => {
                  const I = IDEA_ICONS[x.kind];
                  return (
                    <button key={x.title} onClick={() => { if (/:\s*$/.test(x.prompt)) { setInput(x.prompt); document.querySelector('.composer textarea')?.focus(); } else send(x.prompt); }}>
                      <span className="ci-box"><I size={19} /></span><span><b>{x.title}</b><small>{x.sub}</small></span></button>
                  );
                })}</div>}
                <details className="chat-tips">
                  <summary>Conseils pour de bonnes réponses</summary>
                  <ul>{CHAT_TIPS.map((t) => <li key={t}>{t}</li>)}</ul>
                </details>
              </div>
            )}
            {active?.messages.map((m, i) => (
              <div key={i} data-i={i} className={'msg ' + m.role + (flash === i ? ' flash' : '')}>
                <div className="who" style={m.role === 'user'
                  ? { background: '#2a2016', border: '1px solid rgba(255,138,0,.5)' }
                  : { background: '#0b0e11', border: '1px solid #232a33' }}>
                  {m.role === 'user' ? <UserAvatar settings={settings} size={32} className="avatar chat-avatar" />
                    : settings.claraFace === 'logo' ? <LogoMark size={22} /> : <img className="clara-bubble" alt="CLARA" src={faceSrc(settings.claraMoodAuto === false ? settings.claraFace
                      : streaming && i === active.messages.length - 1 ? MOOD_FOR.thinking
                        : String(m.content || '').startsWith('⚠') ? MOOD_FOR.error : settings.claraFace)} />}
                </div>
                <div style={{ minWidth: 0 }}>
                  {m.files?.length > 0 && (
                    <div className="att-row">{m.files.map((f, j) => (f.image
                      ? <img key={j} className="att-img" src={`data:image/jpeg;base64,${f.image}`} alt={f.name} title={f.name} />
                      : <span key={j} className="att"><FileText size={12} />{f.name}</span>))}</div>
                  )}
                  {editing?.i === i ? (
                    <div className="edit-box">
                      <textarea aria-label="Modifier le message" className="field" autoFocus rows={Math.min(8, editing.text.split('\n').length + 1)} value={editing.text}
                        onChange={(e) => setEditing({ i, text: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(i, editing.text); } if (e.key === 'Escape') setEditing(null); }} />
                      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 6 }}>
                        <button className="pill" onClick={() => setEditing(null)}>Annuler</button>
                        <button className="btn" style={{ padding: '6px 12px' }} onClick={() => saveEdit(i, editing.text)} disabled={!!streaming}><Check size={14} /> Envoyer</button>
                      </div>
                      <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>La suite de la conversation sera remplacée par la nouvelle réponse.</div>
                    </div>
                  ) : (
                  <div className="bubble">
                    {m.role === 'assistant' ? <Markdown text={strip(m.content)} live={!!m.pending} /> : m.content}
                    {m.pending && (!strip(m.content) || m.status) && <Thinking steps={m.steps} status={m.status} />}
                    {m.pending && strip(m.content) && !m.status && <span className="cursor" />}
                    {m.error && <div className="error">⚠ {m.error}</div>}
                  </div>
                  )}
                  {m.role === 'user' && editing?.i !== i && !streaming && (
                    <div className="meta msg-tools">
                      <button title="Modifier ce message" onClick={() => setEditing({ i, text: m.content })}><PenLine size={12} /> Modifier</button>
                    </div>
                  )}
                  {m.genImages?.length > 0 && (
                    <div className="gen-images">{m.genImages.map((g, j) => <img key={j} src={`data:image/png;base64,${g}`} alt="Image générée par CLARA" />)}</div>
                  )}
                  {m.sources?.length > 0 && (
                    <div className="sources">{m.sources.map((s, j) => (
                      <button key={j} className="att" title={s.url || (s.text ? 'Voir le passage cité' : s.label)} onClick={() => (s.url ? bridge.open(s.url) : s.text ? setPassage(s) : s.convId && setActiveId(s.convId))}>
                        {s.type === 'web' ? <Link2 size={11} /> : s.type === 'conv' ? <MessageSquare size={11} /> : <BookOpen size={11} />}{s.label.slice(0, 40)}</button>
                    ))}</div>
                  )}
                  {m.done && !m.pending && <DoneLine done={m.done} />}
                  {m.actions && !m.pending && <ChatActions labels={m.actions} acts={m.acts} data={data} />}
                  {m.pendingMemories?.length > 0 && (
                    <div className="tool-row">
                      {m.pendingMemories.map((pm) => (
                        <span key={pm.id} className={'mem-chip ' + (pm.state || '')}>
                          <Brain size={11} />{pm.state === 'forgotten' ? <s>{pm.text}</s> : pm.text}
                          {!pm.state && <>
                            <button title="Oui, retiens-le" onClick={() => confirmMemory(m.uid, pm.id, true)}><Check size={12} /></button>
                            <button title="Non, oublie" onClick={() => confirmMemory(m.uid, pm.id, false)}><X size={12} /></button>
                          </>}
                          {pm.state === 'kept' && <i>retenu</i>}
                          {pm.state === 'forgotten' && <i>oublié</i>}
                        </span>
                      ))}
                    </div>
                  )}
                  {m.pendingSkills?.length > 0 && (
                    <div className="tool-row">
                      {m.pendingSkills.map((ps) => (
                        <span key={ps.id} className={'mem-chip skill-chip ' + (ps.state || '')}>
                          <GraduationCap size={11} />{ps.state ? ps.title : ps.kind === 'agent' ? <>Créer l’agent « {ps.title} » ?</> : ps.kind === 'revision' ? <>Améliorer l’agent « {ps.title} » ?</> : <>Garder la méthode « {ps.title} » ?</>}
                          {!ps.state && <>
                            <button title={ps.kind ? 'Oui, valider' : 'Oui, garde ce savoir-faire'} onClick={() => confirmSkill(m.uid, ps.id, true)}><Check size={12} /></button>
                            <button title="Non merci" onClick={() => confirmSkill(m.uid, ps.id, false)}><X size={12} /></button>
                          </>}
                          {ps.state === 'kept' && <i>{ps.kind === 'agent' ? 'agent créé' : ps.kind === 'revision' ? 'agent amélioré' : 'savoir-faire ajouté'}</i>}
                          {ps.state === 'forgotten' && <i>ignoré</i>}
                        </span>
                      ))}
                    </div>
                  )}
                  {m.role === 'assistant' && !m.pending && (
                    <div className="meta" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <span>{modelLabel(m.model)}{m.agent ? ' · ' + findAgent(m.agent)?.name : ''}{m.stats?.tokens ? ` · ${m.stats.tokens} tokens${m.stats.durationMs ? ` · ${(m.stats.tokens / Math.max(1, m.stats.durationMs / 1000)).toFixed(1)} tok/s` : ''}` : ''}</span>
                      <button title="Copier" onClick={() => navigator.clipboard.writeText(strip(m.content))}><Copy size={12} /></button>
                      <VoicePlayer id={m.uid || `${active.id}:${i}`} text={strip(m.content)} settings={settings} />
                      {onExport && <button title="Exporter en Word ou PDF" onClick={() => onExport(active?.title || 'Réponse de CLARA', strip(m.content))}><FileDown size={12} /></button>}
                      <button title="Transformer en diaporama PowerPoint" onClick={() => saveDeck(m.content)}><Presentation size={12} /></button>
                      {planTasks(strip(m.content)).length > 0 && <button title="Créer les tâches de ce plan" onClick={() => addPlanTasks(m.content)}><ListChecks size={12} /></button>}
                      {!streaming && <button title="Régénérer cette réponse" onClick={() => regenerate(i)}><RefreshCw size={12} /></button>}
                      {!streaming && i === lastAi && <RefineMenu onPick={send} />}
                      {!streaming && cloudRetry && !isCloudModel(m.model) && !active?.private && (
                        <button className="retry-cloud" title={`Réessayer cette question avec ${modelLabel(cloudRetry)} (vos messages seront envoyés au fournisseur)`} onClick={() => regenerate(i, cloudRetry)}>
                          <Cloud size={12} /> Réessayer en ligne</button>
                      )}
                      {m.fellBack && <span className="fell-back" title={m.fellBack}>{m.fellFrom === 'strata' ? 'réponse de secours' : 'réponse locale : modèle en ligne indisponible'}</span>}
                    </div>
                  )}
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>

          {attachments.length > 0 && (
            <div className="att-row" style={{ padding: '10px 18px 0' }}>
              {attachments.map((f, i) => (
                <span key={i} className="att">{f.image ? <ImageIc size={12} /> : <FileText size={12} />}{f.name}
                  <button onClick={() => setAttachments((a) => a.filter((_, j) => j !== i))} title={`Retirer ${f.name}`}><X size={11} /></button></span>
              ))}
            </div>
          )}
          {hint && <div className="voice-hint">{voice.status === 'recording' && <LevelWave live />}{hint}</div>}
          <div className="composer">
            {passage && (
        <Overlay label="Source de la réponse" onClose={() => setPassage(null)} boxClass="export-box passage-box" style={{ paddingTop: '14vh', zIndex: 150 }}>
            <div className="card-head"><BookOpen size={18} className="ic" /><h3>Source {passage.n ? `[${passage.n}]` : ''} — {passage.doc || passage.label}</h3>
              <button className="icon-btn right" onClick={() => setPassage(null)} title="Fermer"><X size={15} /></button></div>
            <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>Passage exact du document utilisé par CLARA pour répondre :</p>
            <blockquote className="passage">{passage.text}</blockquote>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              {(() => {
                const doc = (data.knowledge || []).find((d) => d.id === passage.docId);
                return doc && /\.pdf$/i.test(doc.source || '') && bridge.isDesktop
                  ? <button className="pill" onClick={() => { setPdfView({ path: doc.source, passage: passage.text, title: doc.title }); setPassage(null); }}>Voir dans le PDF</button>
                  : null;
              })()}
              <button className="pill" onClick={() => navigator.clipboard?.writeText(`« ${passage.text} » — ${passage.doc}`)}>Copier la citation</button>
            </div>
        </Overlay>
      )}
      {pdfView && <PdfViewer {...pdfView} onClose={() => setPdfView(null)} />}
      {libOpen && <PromptLibrary prompts={prompts} setPrompts={setPrompts} current={input} onPick={(t) => setInput(t)} onClose={() => setLibOpen(false)} />}
            <button className={'icon-btn' + (libOpen ? ' on' : '')} title="Mes demandes enregistrées" onClick={() => setLibOpen((v) => !v)}><BookMarked size={16} /></button>
            <button className="icon-btn" title="Joindre un fichier (PDF, Word, Excel, image, texte)" onClick={attach} disabled={!bridge.isDesktop}><Paperclip size={16} /></button>
            <button className="icon-btn" title="Analyser mon écran" onClick={captureScreen} disabled={!bridge.isDesktop}><MonitorUp size={16} /></button>
            <MicButton settings={settings} setSettings={setSettings} size={42} className="mic small"
              onText={(t) => send(t, { viaVoice: true })} />
            {suggestions.length > 0 && (
              <div className="suggest-pop">
                <div className="sp-head">{slashQ != null ? 'Savoir-faire' : 'Joindre au message'}</div>
                {suggestions.map((sg, i) => (
                  <button key={sg.key} className={i === suggIdx % suggestions.length ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); pickSuggestion(sg); }}>
                    <b>{sg.label}</b><small>{sg.sub}</small></button>
                ))}
              </div>
            )}
            <textarea rows={Math.min(6, input.split('\n').length)} value={input} autoFocus
              placeholder={persona ? `Écrivez à l'agent ${persona.name}…` : 'Écrivez à CLARA…  / savoir-faire  @ joindre'}
              onChange={(e) => setInput(e.target.value)}
              onPaste={async (e) => {
                const item = [...e.clipboardData.items].find((x) => x.type.startsWith('image/'));
                if (!item) return;
                e.preventDefault();
                const b64 = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(',')[1]); fr.readAsDataURL(item.getAsFile()); });
                const image = await shrinkImage(b64, item.type);
                setAttachments((l) => [...l, { name: 'Image collée', image }]);
              }}
              onKeyDown={(e) => {
                if (suggestions.length) {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setSuggIdx((i) => i + 1); return; }
                  if (e.key === 'ArrowUp') { e.preventDefault(); setSuggIdx((i) => (i + suggestions.length - 1) % suggestions.length); return; }
                  if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && (atQ != null || !activeSkills(data.skills).some((k) => '/' + k.slug === input.trim())))) {
                    e.preventDefault(); pickSuggestion(suggestions[suggIdx % suggestions.length]); return;
                  }
                }
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input); }
              }} />
            {streaming
              ? <button className="send" onClick={() => { stopWait.current?.(); bridge.ai.abort(streaming); }} title="Arrêter"><Square size={18} fill="#1b1b1b" /></button>
              : <button className="send" onClick={() => send(input)} disabled={!input.trim() && !attachments.length} title="Envoyer"><ChevronRight size={26} strokeWidth={2.4} /></button>}
          </div>
        </div>
      </div>
    </div>
  );
}

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** Recherche plein texte dans tous les messages (accents ignorés), avec extrait autour du mot trouvé. */
export function findInConvs(convs, query, max = 60) {
  const nq = norm(query.trim());
  if (!nq) return [];
  const out = [];
  for (const c of convs) {
    if (norm(c.title).includes(nq) && !(c.messages || []).some((m) => norm(m.content).includes(nq))) {
      out.push({ id: c.id, title: c.title, idx: 0, before: '', match: c.title, after: '' });
    }
    (c.messages || []).forEach((m, idx) => {
      if (m.role === 'tool' || typeof m.content !== 'string') return;
      const p = norm(m.content).indexOf(nq);
      if (p < 0) return;
      const s = Math.max(0, p - 40);
      out.push({ id: c.id, title: c.title, idx, before: (s ? '…' : '') + m.content.slice(s, p), match: m.content.slice(p, p + nq.length), after: m.content.slice(p + nq.length, p + nq.length + 60) + '…' });
    });
    if (out.length >= max) break;
  }
  return out.slice(0, max);
}