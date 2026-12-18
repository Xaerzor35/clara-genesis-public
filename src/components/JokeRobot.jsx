import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { usePersistent } from '../bridge.js';
import { useVoice } from '../voice.js';
import { isRecording } from '../meeting.js';
import { snapshot } from '../activityBus.js';
import { calm } from '../motion.js';
import { JOKES, isCalm, jokePoses, jokeScene, nextJokeAt, pickJoke, poseSrc } from '../jokes.js';

const NEXT = { peek: 'ask', ask: 'wait', wait: 'tell' };
const STEP_MS = { peek: 2300, wait: 1300, tell: 11000, bye: 900 };
/** Temps de lecture de la question avant le suspense. */
const askMs = (q) => Math.min(4500, 1500 + q.length * 32);
const TURN_MS = 260; // quart de tour de la pirouette : le robot est de profil, la pose change

/** Décor animé : une dizaine d'éléments, répartis sans hasard pour rester stables entre deux rendus. */
const GLYPH = { neige: '❄', musique: '♪', amour: '♥', etoiles: '✦' };
const Decor = ({ kind }) => (
  <div className={`joke-fx fx-${kind}`} aria-hidden="true">
    {Array.from({ length: 10 }, (_, i) => (
      <i key={i} style={{ left: `${(i * 37 + 6) % 96}%`, '--i': i, animationDelay: `${-((i * 0.73) % 3.2)}s`, animationDuration: `${2.6 + (i % 3) * 0.6}s` }}>{GLYPH[kind] ? `${GLYPH[kind]}︎` : ''}</i>
    ))}
  </div>
);

/** Espaces insécables : un « ? » ne se retrouve jamais seul à la ligne. */
const glue = (t) => t.replace(/ (?=[?!:;»%])/g, '\u00A0').replace(/« /g, '«\u00A0');

/** Question dite mot à mot (le texte est complet dès le départ : la bulle ne change pas de taille). */
const Spoken = ({ text }) => <p>{glue(text).split(' ').map((w, i) => <span key={i} style={{ animationDelay: `${i * 0.09}s` }}>{w} </span>)}</p>;

/** Petit robot qui passe raconter une blague. `busy` : il attend ; `away` : il attend, et s'en va s'il est là. */
export default function JokeRobot({ pace, busy, away }) {
  const [memo, setMemo] = usePersistent('jokesTold', { told: [], last: 0 });
  const [show, setShow] = useState(null); // { index, step: 'peek' | 'ask' | 'wait' | 'tell' | 'bye', still }
  const [turned, setTurned] = useState(false); // pirouette : pose changée à mi-tour
  const [poke, setPoke] = useState(null); // chatouille : 'oh', 'hihi', puis 'done'
  const box = useRef(null);
  const tilt = useRef(null);
  const voice = useVoice();
  const [start] = useState(() => Date.now());
  const seen = useRef({ lastKey: 0, lastMove: 0 });
  const live = useRef({});
  live.current = { memo, busy: busy || away || voice.speaking || voice.status !== 'idle' };

  const go = (next) => { setShow(next); setTurned(false); setPoke(null); };
  const tell = (step) => {
    const { index, told } = pickJoke(live.current.memo.told);
    setMemo({ told, last: Date.now() });
    const { enter, exit } = jokeScene(index);
    for (const p of [...Object.values(jokePoses(index)), enter, exit, 'surprise', 'rires']) new Image().src = poseSrc(p); // prêtes avant de changer de pose
    go({ index, step, still: calm() });
  };
  const close = () => { if (show && show.step !== 'bye') go(show.still ? null : { ...show, step: 'bye' }); };
  const act = useRef({});
  act.current = { tell, close };

  // Présence devant l'écran, et bouton « Une blague maintenant » des Paramètres
  useEffect(() => {
    const key = () => { seen.current.lastKey = Date.now(); };
    const move = () => { seen.current.lastMove = Date.now(); };
    const now = () => act.current.tell('peek');
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('clara:joke', now);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointermove', move); window.removeEventListener('clara:joke', now); };
  }, []);

  // Prochaine apparition : à l'heure dite, puis dès que le moment est calme
  useEffect(() => {
    const at = nextJokeAt(pace, { start, last: memo.last });
    if (at === null || show) return undefined;
    const t = setInterval(() => {
      const now = Date.now();
      if (now < at) return;
      const occupied = live.current.busy || isRecording() || snapshot().running.length > 0 || !!document.querySelector('.overlay, .notif-layer, [role="dialog"]');
      if (isCalm({ busy: occupied, focused: document.hasFocus(), ...seen.current }, now)) act.current.tell('peek');
    }, 5000);
    return () => clearInterval(t);
  }, [pace, memo.last, start, !show]);

  // Coucou, question, suspense, chute, puis départ (en pause tant que la souris ou le clavier est dessus)
  useEffect(() => {
    if (!show) return undefined;
    let t = setTimeout(function next() {
      if (show.step === 'bye') go(null);
      else if (show.step !== 'tell') go({ ...show, step: NEXT[show.step] });
      else if (box.current?.matches(':hover, :has(:focus-visible)')) t = setTimeout(next, 2000);
      else act.current.close();
    }, show.step === 'ask' ? askMs(JOKES[show.index].q) : STEP_MS[show.step]);
    return () => clearTimeout(t);
  }, [show]);

  const scene = show && jokeScene(show.index);
  const telling = show?.step === 'tell';
  useEffect(() => {
    if (!telling || show.still || scene.hit !== 'pirouette') return undefined;
    const t = setTimeout(() => setTurned(true), TURN_MS);
    return () => clearTimeout(t);
  }, [show]);

  useEffect(() => {
    if (poke !== 'oh' && poke !== 'hihi') return undefined;
    const t = setTimeout(() => setPoke(poke === 'oh' ? 'hihi' : 'done'), poke === 'oh' ? 450 : 1500);
    return () => clearTimeout(t);
  }, [poke]);

  // Le moment devient mauvais (Focus, mains libres) : il disparaît aussitôt
  useEffect(() => { if (away) go(null); }, [away]);

  useEffect(() => {
    if (!show) return undefined;
    const esc = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) act.current.close(); };
    // Il s'incline vers la souris
    const look = (e) => {
      const el = tilt.current;
      if (!el || show.still) return;
      const r = el.parentElement.getBoundingClientRect();
      const lim = (v) => Math.max(-14, Math.min(14, v / 30)).toFixed(1);
      el.style.transform = `perspective(600px) rotateY(${lim(e.clientX - r.x - r.width / 2)}deg) rotateX(${lim(r.y + r.height / 2 - e.clientY)}deg)`;
    };
    window.addEventListener('keydown', esc);
    window.addEventListener('pointermove', look, { passive: true });
    return () => { window.removeEventListener('keydown', esc); window.removeEventListener('pointermove', look); };
  }, [!show]);

  if (!show) return null;
  const { step, still } = show;
  const { q, a } = JOKES[show.index];
  const poses = jokePoses(show.index);
  const laugh = scene.hit === 'pirouette' && !turned && !still ? poses.ask : poses.laugh;
  const pose = poke === 'oh' ? 'surprise' : poke === 'hihi' ? 'rires' : { peek: scene.enter, ask: poses.ask, wait: poses.ask, tell: laugh, bye: scene.exit }[step];
  const move = poke === 'oh' || poke === 'hihi' ? `poke-${poke}` : step === 'wait' ? 'lean' : telling && !poke ? `hit-${scene.hit}` : '';
  const haha = !still && (poke === 'hihi' || (telling && !poke && scene.hit === 'rire'));
  return (
    <aside className={'joke' + (still ? ' still' : '')} aria-label="Blague du petit robot" ref={box}>
      {step !== 'bye' && (
        <div className="joke-say">
          <div role="status">
            {step === 'peek' ? <p>Psst… j’en ai une bonne !</p> : <Spoken key={show.index} text={q} />}
            {telling && <p className="punch">{glue(a)}</p>}
          </div>
          {step === 'wait' && <div className="joke-dots" aria-hidden="true"><i /><i /><i /></div>}
          {telling && <div className="joke-row"><button className="btn ghost sm" onClick={() => tell('ask')}>Une autre</button></div>}
          <button className="joke-x" onClick={close} aria-label="Renvoyer le robot" title="Renvoyer le robot (Échap)"><X size={15} /></button>
        </div>
      )}
      <div className={'joke-bot' + (step === 'peek' ? ` in-${scene.enter}` : step === 'bye' ? ` out-${scene.exit}` : '')}>
        {step === 'peek' && scene.enter === 'fusee' && <span className="joke-trail" />}
        <div className="joke-tilt" ref={tilt}>
          <button className={`joke-stage ${move}`} aria-label="Chatouiller le robot" onMouseDown={(e) => e.preventDefault()}
            onClick={() => { if (step !== 'bye' && poke !== 'oh') setPoke('oh'); }}>
            <img key={pose} src={poseSrc(pose)} alt="" draggable={false} />
          </button>
        </div>
        {scene.decor && !still && step !== 'peek' && step !== 'bye' && <Decor kind={scene.decor} />}
        {haha && <div className="joke-haha" aria-hidden="true"><b>ha</b><b>ha</b><b>hi</b><b>ha</b></div>}
      </div>
    </aside>
  );
}
