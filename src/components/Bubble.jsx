import { useEffect, useRef, useState } from 'react';
import { bridge } from '../bridge.js';
import { faceSrc, greetingMood, MOOD_FOR, moodId, applyAppearance } from '../clara.js';

/**
 * Mini-CLARA flottante : clic = question rapide, glisser = déplacer, clic droit = menu,
 * fichier déposé dessus = analyse dans la Discussion.
 */
export default function Bubble() {
  const [over, setOver] = useState(false);
  const drag = useRef(null);
  const [mood, setMood] = useState(() => greetingMood());
  const [chosen, setChosen] = useState(null);
  const [live, setLive] = useState(null); // état passager : réflexion, écoute, notification…
  useEffect(() => {
    let t;
    const off = bridge.bubble.onState((state, ms) => {
      clearTimeout(t);
      setLive(state && state !== 'idle' && MOOD_FOR[state] ? state : null);
      if (ms) t = setTimeout(() => setLive(null), ms);
    });
    return () => { clearTimeout(t); off(); };
  }, []);
  useEffect(() => {
    document.body.classList.add('quick-body', 'bubble-body');
    // Lecture seule des réglages : humeur choisie et couleur d'accent (la bulle n'écrit jamais dans le stockage).
    const load = () => bridge.store.get('settings').then((st) => {
      applyAppearance(st || {});
      setChosen(st?.claraFace && st.claraFace !== 'logo' ? moodId(st.claraFace) : null);
    }).catch(() => {});
    load();
    // Humeur selon l'heure, revue toutes les 10 min
    const t = setInterval(() => { setMood(greetingMood()); load(); }, 600000);
    return () => clearInterval(t);
  }, []);
  const shown = over ? MOOD_FOR.explore : live ? MOOD_FOR[live] : (chosen || mood);

  const down = (e) => {
    if (e.button !== 0) return;
    drag.current = { x: e.screenX, y: e.screenY, moved: 0 };
    const move = (ev) => {
      const d = drag.current; if (!d) return;
      const dx = ev.screenX - d.x; const dy = ev.screenY - d.y;
      if (dx || dy) { d.moved += Math.abs(dx) + Math.abs(dy); d.x = ev.screenX; d.y = ev.screenY; bridge.bubble.move(dx, dy); }
    };
    const up = () => {
      window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up);
      const d = drag.current; drag.current = null;
      if (d && d.moved < 5) bridge.bubble.click(); else bridge.bubble.moved();
    };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  };

  return (
    <div className={'mini-bubble' + (over ? ' over' : '') + (live ? ` st-${live}` : '')} title="CLARA : cliquer pour poser une question, déposer un fichier pour l’analyser"
      onMouseDown={down} onContextMenu={(e) => { e.preventDefault(); bridge.bubble.menu(); }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; const p = f && bridge.fs.pathFor(f); if (p) bridge.bubble.file(p); }}>
      <span className="bb-ring" aria-hidden="true" />
      <span className="bb-arc" aria-hidden="true" />
      <img src={faceSrc(shown)} alt="CLARA" draggable="false" key={shown} />
      <span className="bb-badge" aria-hidden="true">C</span>
      <span className="bb-dot" aria-hidden="true" />
    </div>
  );
}
