import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  X, Mic, MicOff, House, MessageSquareText, Search, Layers, Sparkles, BarChart3, Settings, Wifi, WifiOff, Bluetooth, Cloud, CloudOff,
  CircleCheck, Info, TriangleAlert, OctagonAlert, LayoutGrid, Share2, MoreHorizontal, Cpu, MemoryStick, HardDrive,
} from 'lucide-react';
import { listenUtterance, transcribe, speak, stopSpeaking, spokenSentences, releaseMic } from '../voice.js';
import { ensureVoiceConsent } from './Mic.jsx';
import { Markdown } from './Markdown.jsx';
import { MOOD_FOR, moodSrc, CLARA_MOODS, CLARA_POSES, claraPoseSrc, hudPose } from '../clara.js';
import { useSysStats } from '../hooks/useStats.js';
import { RingGauge, ActivityBars } from './HomeBanner.jsx';
import { Timeline, NextEvent, TodayTasks, FocusTimer, Subtitles, AnswerCards, StatCurves, Dial, CircuitFloor, useWeather, useHudFx, still } from './HudParts.jsx';
import { dayTimeline, nextEvent, countdown, todayTasks, answerCards, dayTint, isIdle, dialEvents, daylight, hudSuggestions } from '../hud.js';
import { ClaraText } from './ui.jsx';
import { usePowerSaving, useWeakGpu } from '../power.js';

const STOP_RE = /^\s*(stop|arr[êe]te|au revoir|bonne nuit|merci,? c'est tout|c'est tout|fin de (la )?conversation)\W*$/i;
const OFFER_MS = 6000; const CLEAR_MS = 30000;
const LABEL = { listening: 'Je vous écoute…', transcribing: 'Je réfléchis à ce que vous avez dit…', thinking: 'CLARA réfléchit…', speaking: 'CLARA vous répond', paused: 'En pause' };
export const HUD_VARIANTS = [
  { id: 'cockpit', sym: 'α', label: 'Cockpit', sub: 'immersif, complet' },
  { id: 'ops', sym: 'β', label: 'Opérationnel', sub: 'équilibré, productif' },
  { id: 'minimal', sym: 'γ', label: 'Minimal', sub: 'discret, essentiel' },
];
const STATES = {
  ok: { icon: CircleCheck, title: 'Optimal', cls: 'ok' },
  info: { icon: Info, title: 'Info', cls: 'info' },
  warn: { icon: TriangleAlert, title: 'Attention', cls: 'warn' },
  alert: { icon: OctagonAlert, title: 'Alerte', cls: 'alert' },
};

/** Conversation vocale continue, affichée en HUD (planches « Variante α Cockpit » et « Système d'interface informatif »). */
/** Briefing vocal du matin (option « hudBriefing ») : une fois par jour, à la première ouverture du HUD. */
export const BRIEFING_PROMPT = "Fais-moi mon briefing en moins de 6 phrases, à l'oral : les rendez-vous du jour, les tâches en retard ou prévues aujourd'hui, et où en sont mes objectifs. Termine par la priorité n°1.";

export default function HandsFree({ settings, setSettings, data = {}, onAsk, onClose, onNavigate, initial = '' }) {
  const initialRef = useRef(initial);
  const [phase, setPhase] = useState('listening');
  const [heard, setHeard] = useState('');
  const [answer, setAnswer] = useState('');
  const [sub, setSub] = useState(0); // phrase lue en ce moment (sous-titres)
  const [error, setError] = useState('');
  const [boot, setBoot] = useState(() => !still()); // séquence d'allumage ; l'écoute commence sans l'attendre
  const [idle, setIdle] = useState(false);
  const active = useRef(Date.now());
  const touched = useRef(0); // dernière action à la souris ou au clavier (les bruits du micro ne comptent pas)
  const [offer, setOffer] = useState(false); // réponse terminée : les suggestions reviennent dessous
  const [paused, setPaused] = useState(false);
  const [brief, setBrief] = useState(false); // briefing en cours : micro coupé, sans afficher « En pause »
  const [now, setNow] = useState(new Date());
  const [doneAt, setDoneAt] = useState(0); // fin de la dernière réponse : pose « Terminé » un court instant
  const [online, setOnline] = useState(navigator.onLine);
  const [bt, setBt] = useState(false); // icône seulement si le PC signale un adaptateur Bluetooth (pas de faux indicateur)
  useEffect(() => {
    let alive = true;
    navigator.bluetooth?.getAvailability?.().then((v) => alive && setBt(!!v)).catch(() => {});
    return () => { alive = false; };
  }, []);
  const { stats, net, hist } = useSysStats(2000);
  const wave = useRef();
  const reticle = useRef();
  const root = useRef();
  const ring = useRef();
  const sky = useRef();
  const cities = useRef();
  const ctrl = useRef(null);
  const variant = HUD_VARIANTS.some((v) => v.id === settings.hudVariant) ? settings.hudVariant : 'cockpit';
  const saving = usePowerSaving(settings); const weak = useWeakGpu(); const lite = saving || weak;
  // Changement de variante : les panneaux glissent vers leur nouvelle place (View Transitions), sauf animations réduites ou batterie.
  const setVariant = (v) => {
    if (v === variant) return;
    const apply = () => setSettings((s) => ({ ...s, hudVariant: v }));
    if (!document.startViewTransition || still() || lite) { apply(); return; }
    const html = document.documentElement; html.dataset.hudMove = '1';
    const tr = document.startViewTransition(() => flushSync(apply));
    const end = () => { delete html.dataset.hudMove; };
    tr.ready.catch(() => {}); tr.finished.then(end, end);
  };
  const ph = paused ? 'paused' : phase;
  const mood = error ? 'surprise' : MOOD_FOR[ph];
  const poseId = hudPose({ phase: ph, error: !!error, idle, doneAgo: doneAt ? now - doneAt : Infinity });
  const pose = CLARA_POSES.find((p) => p.id === poseId);
  const cloud = String(settings.model || '').startsWith('cloud:');

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const up = () => setOnline(navigator.onLine);
    window.addEventListener('online', up); window.addEventListener('offline', up);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', up); };
  }, []);

  const minute = Math.floor(now.getTime() / 60000);
  const day = useMemo(() => daylight(now), [minute]);
  const weather = useWeather(settings.hudWeather, settings.weatherPlace);
  const wake = () => { active.current = Date.now(); setIdle(false); };
  useHudFx({ root, wave, scope: reticle, ring, sky, cities, weather, day, phase: ph, alert: !!error, lite, soft: weak, onVoice: wake });
  const touch = () => { touched.current = Date.now(); wake(); };
  useEffect(() => { const t = setTimeout(() => setBoot(false), 1200); return () => clearTimeout(t); }, []);
  // Veille : toute activité la quitte. La touche qui réveille ne déclenche rien d'autre (sauf Échap).
  useEffect(() => { active.current = Date.now(); setIdle(false); }, [ph, error, variant]);
  useEffect(() => { if (isIdle(ph, active.current, now.getTime(), error)) setIdle(true); }, [now]);
  // Après une réponse : suggestions au bout de 6 s, puis échange effacé après 30 s sans souris ni clavier (il reste dans la Discussion).
  const waiting = ph !== 'thinking' && ph !== 'speaking'; // un bruit (« transcribing ») ne relance pas le compteur
  useEffect(() => {
    setOffer(false);
    if (!waiting || (!heard && !answer)) return undefined;
    const from = Date.now();
    const t = setInterval(() => {
      if (Date.now() - from >= OFFER_MS) setOffer(true);
      if (Date.now() - Math.max(from, touched.current) >= CLEAR_MS) { setHeard(''); setAnswer(''); }
    }, 1000);
    return () => clearInterval(t);
  }, [waiting, heard, answer]);
  useEffect(() => {
    const key = (e) => { if (idle && e.key !== 'Escape') { e.preventDefault(); e.stopPropagation(); } touch(); };
    window.addEventListener('pointermove', touch); window.addEventListener('pointerdown', touch); window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointermove', touch); window.removeEventListener('pointerdown', touch); window.removeEventListener('keydown', key, true); };
  }, [idle]);

  useEffect(() => {
    if (paused || brief) return undefined;
    if (!ensureVoiceConsent(settings, setSettings)) { onClose(); return undefined; }
    const ac = new AbortController();
    ctrl.current = ac;
    const model = settings.voiceModel || 'Xenova/whisper-base';
    (async () => {
      while (!ac.signal.aborted) {
        try {
          let text = initialRef.current.trim();
          initialRef.current = '';
          if (!text) {
            setPhase('listening');
            const audio = await listenUtterance({ waitForSpeech: true, silenceMs: 1200, startTimeoutMs: 120000, signal: ac.signal });
            if (!audio || ac.signal.aborted) continue;
            setPhase('transcribing');
            text = (await transcribe(audio, model)).trim();
          }
          if (!text || ac.signal.aborted) continue;
          setHeard(text);
          setError('');
          if (STOP_RE.test(text)) { await speak('À bientôt !', settings); onClose(); return; }
          setPhase('thinking');
          setAnswer('');
          const reply = await new Promise((res) => onAsk(text, { silent: true, onDone: res }));
          if (ac.signal.aborted) return;
          setAnswer(reply);
          setSub(0);
          setPhase('speaking');
          await speak(reply, settings, { onSentence: setSub });
          setDoneAt(Date.now());
        } catch (e) {
          setError(e.message || String(e));
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    })();
    return () => { ac.abort(); stopSpeaking(); releaseMic(); };
  }, [paused, brief]);  

  useEffect(() => { document.querySelector('.hud-actions .hex')?.focus(); }, []);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const load = Math.max(stats.cpu || 0, stats.ram || 0);
  const st = error ? 'alert' : load > 92 || (stats.disk || 0) > 95 ? 'warn' : ph === 'listening' || ph === 'transcribing' ? 'info' : 'ok';
  const stMsg = {
    alert: error, warn: load > 92 ? 'PC très chargé : réponses plus lentes.' : 'Disque presque plein.',
    info: LABEL[ph], ok: ph === 'paused' ? 'Micro en pause.' : 'Système stable et nominal.',
  }[st];
  const S = STATES[st];
  // Résumé de la journée : micro coupé pendant que CLARA parle (sinon elle s'entendrait).
  const say = (label, prompt = label) => {
    if (brief) return;
    setBrief(true);
    setPhase('thinking');
    setAnswer('');
    setHeard(label);
    setError('');
    onAsk(prompt, { silent: true, onDone: async (reply) => {
      setAnswer(reply);
      setSub(0);
      setPhase('speaking');
      try { await speak(reply, settings, { onSentence: setSub }); setDoneAt(Date.now()); } finally { setBrief(false); }
    } });
  };
  const briefing = () => say('Mon briefing', BRIEFING_PROMPT);
  // Briefing automatique : première ouverture du HUD de la journée (option, désactivée par défaut).
  useEffect(() => {
    const key = 'clara.hudBriefing';
    const today = new Date().toDateString();
    if (!settings.hudBriefing || initial || localStorage.getItem(key) === today || !settings.voiceConsent) return;
    localStorage.setItem(key, today);
    briefing();
  }, []);  
  const go = (p) => { onClose(); onNavigate?.(p); };
  const actions = [
    { icon: House, label: 'Accueil', run: () => go('home') },
    { icon: MessageSquareText, label: 'Discussion', run: () => go('chat') },
    { icon: Search, label: 'Rechercher', run: () => go('knowledge') },
    { icon: paused ? Mic : MicOff, label: paused ? 'Reprendre l’écoute' : 'Mettre en pause', run: () => setPaused((p) => !p), on: !paused },
    { icon: Sparkles, label: 'Ma journée', run: briefing, on: brief },
    { icon: BarChart3, label: 'Statistiques', run: () => go('stats') },
    { icon: Settings, label: 'Réglages', run: () => go('settings') },
  ];
  const dateStr = now.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  const timeStr = now.toLocaleTimeString('fr-FR');
  const linePx = Math.max(380, Math.min(760, window.innerWidth - 700));
  const line = useMemo(() => dayTimeline(data.agenda, data.reminders, now, { px: linePx }), [data.agenda, data.reminders, minute, linePx]);
  const dial = useMemo(() => dialEvents(data.agenda, now), [data.agenda, minute]);
  const next = useMemo(() => nextEvent(data.agenda, now), [data.agenda, minute]);
  const tasks = useMemo(() => todayTasks(data.tasks, now), [data.tasks, minute]);
  const cards = useMemo(() => (answer ? answerCards(heard, data, now) : []), [answer, heard, data.agenda, data.tasks, data.reminders, data.focus, minute]);
  const ideas = useMemo(() => hudSuggestions(data, now), [data.agenda, data.tasks, minute]);
  const said = useMemo(() => spokenSentences(answer), [answer]);
  const gauge = (v) => (boot ? 0 : v); // les jauges montent à l'allumage
  const moodInfo = CLARA_MOODS.find((m) => m.id === mood);

  return (
    <div ref={root} className={`hud v-${variant} ph-${ph} t-${dayTint(now)}${error ? ' st-alert' : ''}${boot ? ' boot' : ''}${idle ? ' idle' : ''}${lite ? ' lite' : ''}${weather ? ' w-' + weather.kind : ''}`} role="dialog" aria-label="Mode mains libres">
      <canvas className="hud-sky" ref={sky} aria-hidden="true" />
      <CircuitFloor />
      {weather?.kind === 'fog' && <div className="hud-fog" aria-hidden="true" />}
      <div className="hud-frame">
        <div className="hud-glow" aria-hidden="true" />
        {boot && <svg className="hud-trace" aria-hidden="true"><rect x="1" y="1" rx="21" pathLength="1" /></svg>}
        <div className="hud-top">
          <div className="hud-variants" role="group" aria-label="Variante du HUD">
            {HUD_VARIANTS.map((v) => (
              <button key={v.id} className={variant === v.id ? 'on' : ''} onClick={() => setVariant(v.id)} title={`${v.label} (${v.sub})`}>
                <b>{v.sym}</b> {v.label}</button>
            ))}
          </div>
          <button className="hud-close" onClick={onClose} title="Quitter le mode mains libres (Échap, ou dites « stop »)"><X size={18} /></button>
        </div>

        {variant === 'ops' && (
          <nav className="hud-sidenav" aria-label="Navigation">
            {[[House, 'home', 'Accueil'], [LayoutGrid, 'tasks', 'Tâches'], [Layers, 'projects', 'Projets'], [BarChart3, 'stats', 'Statistiques'], [Share2, 'agents', 'Agents'], [Settings, 'settings', 'Réglages']].map(([I, p, l]) => (
              <button key={p} aria-label={l} onClick={() => go(p)}><I size={20} /><span className="hud-tip" aria-hidden="true">{l}</span></button>
            ))}
          </nav>
        )}

        {variant !== 'minimal' && (
          <section className="hud-left">
            <div className="hud-id">
              <div className="hud-avatar">{settings.hudPoses !== false
                ? <img className="pose" src={claraPoseSrc(pose.id)} alt={`CLARA : ${pose.label}`} key={pose.id} style={{ objectPosition: `${pose.pos} 30%` }} />
                : <img src={moodSrc(mood)} alt={moodInfo?.label || ''} key={mood} />}</div>
              <div className="hud-name">
                <ClaraText />
                <div className="hud-wave" ref={wave} aria-hidden="true">{Array.from({ length: 22 }, (_, i) => <i key={i} />)}</div>
                <small>{moodInfo?.label} · {moodInfo?.hint}</small>
              </div>
            </div>
            <div className={'hud-state ' + S.cls}>
              <S.icon size={26} />
              <div><span className="tech">Système</span><b className="tech">{S.title}</b><small>{stMsg}</small></div>
            </div>
            {variant === 'ops' ? (
              <div className="hud-bars">
                {[[Cpu, 'CPU', stats.cpu, 'var(--green)'], [MemoryStick, 'RAM', stats.ram, 'var(--orange)'], [HardDrive, 'Disque', stats.disk, 'var(--cyan)']].map(([I, l, v, c]) => (
                  <div key={l} className="hb">
                    <I size={14} /><span className="tech">{l}</span><b>{v ?? '—'} %</b>
                    <div className="track"><i style={{ width: `${gauge(v) || 0}%`, background: c, boxShadow: `0 0 8px ${c}` }} /></div>
                  </div>
                ))}
                <StatCurves hist={hist} now={now.getTime()} />
              </div>
            ) : <TodayTasks tasks={tasks} onOpen={() => go('tasks')} />}
          </section>
        )}

        <section className="hud-center">
          {variant !== 'minimal' && <Timeline line={line} />}
          <div className="hud-scope" ref={reticle}>
            {variant !== 'minimal' && <img src="./assets/clara/hud-planet.webp" alt="" className="hud-planet" draggable="false" />}
            {variant !== 'minimal' && <div className="hud-earth" aria-hidden="true">
              <div className="he-day" style={{ background: `linear-gradient(90deg, ${day.map((d) => `rgba(var(--day-rgb), ${(d * 0.5).toFixed(2)})`).join(', ')})` }} />
              <div className="he-clouds" /><canvas ref={cities} />
            </div>}
            <div className="rt rt-sweep" />
            {[0, 1, 2].map((i) => <div key={i} className="rt rt-w" style={{ animationDelay: `${i * 0.7}s` }} />)}
            <canvas className="rt rt-spec" ref={ring} aria-hidden="true" />
            <div className="rt rt1" /><div className="rt rt2" /><div className="rt rt3" />
            <Dial dial={dial} />
            <div className="rt-core"><span>C</span></div>
          </div>
          <div className="hud-phase tech" aria-live="polite">{LABEL[ph]}</div>
          {idle ? (
            <div className="hud-idle">
              <b>{now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</b>
              <span>{next ? `${next.title}, ${next.running ? 'encore' : 'dans'} ${countdown(next.minutes)}` : 'Rien de prévu.'}</span>
            </div>
          ) : (
            <div className="hud-talk">
              {heard && !offer && <div className="hud-heard">« {heard} »</div>}
              {cards.length > 0 && <AnswerCards cards={cards} focus={data.focus} onOpen={go} />}
              {answer && (ph === 'speaking' ? <Subtitles list={said} current={sub} />
                : cards.length ? <details className="hud-answer"><summary>Réponse complète</summary><Markdown text={answer} /></details>
                  : <div className="hud-answer" aria-live="polite"><Markdown text={answer} /></div>)}
              {(offer || (!heard && !answer)) && (ph === 'listening' || ph === 'paused') && (
                <div className="hud-ideas"><span className="tech">Dites ou touchez</span>
                  <div>{ideas.map((x) => <button key={x.text} onClick={() => (x.brief ? briefing() : say(x.text))}>« {x.text} »</button>)}</div></div>
              )}
            </div>
          )}
        </section>

        {variant !== 'minimal' && (
          <section className="hud-right">
            <div className="hud-clock">
              <div><small className="tech">{dateStr}</small><b>{timeStr}</b>
                {weather && <small className="hud-wx" title="Source : Open-Meteo">{weather.temp}° · {weather.label} · {settings.weatherPlace.name}</small>}</div>
              <div className="hud-links">
                <span title={online ? 'Réseau connecté' : 'Hors ligne'} className={online ? 'on' : ''}>{online ? <Wifi size={19} /> : <WifiOff size={19} />}</span>
                {bt && <span title="Bluetooth disponible" className="on"><Bluetooth size={19} /></span>}
                <span title={cloud ? 'Modèle en ligne actif' : 'IA 100 % locale'} className={cloud ? 'on warn' : ''}>{cloud ? <Cloud size={19} /> : <CloudOff size={19} />}</span>
              </div>
            </div>
            <NextEvent next={next} onOpen={() => go('agenda')} />
            {variant === 'ops' && <TodayTasks tasks={tasks} onOpen={() => go('tasks')} />}
            <FocusTimer focus={data.focus} onOpen={() => go('focus')} />
            <div className="hud-telemetry">
              <span><i className="tech">Modèle</i> {cloud ? 'en ligne' : (settings.model || 'local').split(':')[0]}</span>
              <span><i className="tech">Réseau</i> ↓ {stats.rx ?? '—'} · ↑ {stats.tx ?? '—'} Ko/s</span>
              <span><i className="tech">GPU</i> {stats.gpu ?? '—'} %</span>
              <ActivityBars values={net} n={30} />
            </div>
            {variant === 'cockpit' && <div className="hud-rings"><RingGauge value={gauge(stats.cpu)} size={70} stroke={6} label={`${stats.cpu ?? 0}%`} sub="CPU" tone="var(--green)" />
              <RingGauge value={gauge(stats.ram)} size={70} stroke={6} label={`${stats.ram ?? 0}%`} sub="RAM" /><RingGauge value={gauge(stats.disk)} size={70} stroke={6} label={`${stats.disk ?? 0}%`} sub="Disque" tone="var(--cyan)" /></div>}
          </section>
        )}

        <div className="hud-actions" role="toolbar" aria-label="Actions rapides (flèches gauche et droite)"
          onKeyDown={(e) => {
            // Navigation au clavier entre les boutons hexagonaux
            const btns = [...e.currentTarget.querySelectorAll('button')];
            const i = btns.indexOf(document.activeElement);
            const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
            if (e.key === 'Home') { e.preventDefault(); btns[0]?.focus(); }
            else if (e.key === 'End') { e.preventDefault(); btns[btns.length - 1]?.focus(); }
            else if (k) { e.preventDefault(); btns[(i + k + btns.length) % btns.length]?.focus(); }
          }}>
          {actions.map(({ icon: I, label, run, on }) => (
            <span key={label} className="hex-wrap"><button className={'hex' + (on ? ' on' : '')} onClick={run} aria-label={label}><I size={22} /></button><span className="hud-tip" aria-hidden="true">{label}</span></span>
          ))}
          {variant === 'minimal' && <span className="hex-wrap"><button className="hex" onClick={() => setVariant('cockpit')} aria-label="Afficher tout"><MoreHorizontal size={22} /></button><span className="hud-tip" aria-hidden="true">Afficher tout</span></span>}
        </div>

        <div className={'hud-toast ' + S.cls} role={st === 'alert' ? 'alert' : 'status'}><S.icon size={18} /><div><b>{S.title}</b><small>{stMsg}</small></div></div>
        <div className="hud-hint">Dites « stop » ou « au revoir » pour terminer · Échap pour quitter</div>
      </div>
    </div>
  );
}
