import { useEffect, useRef, useState } from 'react';
import { CalendarDays, CalendarClock, SquareCheckBig, Timer, Bell } from 'lucide-react';
import { getLevel, getSpectrum } from '../voice.js';
import { focusLeft, fmtClock } from '../focus.js';
import { bridge } from '../bridge.js';
import { circuitTraces, countdown, sparkPaths, weatherKind } from '../hud.js';
import { CITIES } from '../hudCities.js';

const TRACES = circuitTraces();
const CHIPS = [[250, 160], [1130, 140]];

/** Sol du HUD, motif « Circuit » : pistes de circuit imprimé (couleur de la phase, quelques-unes orange) et deux puces. Dessin fixe. */
export function CircuitFloor() {
  return (
    <svg className="hud-circuit" viewBox="0 0 1440 340" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {TRACES.map((t, i) => (
        <g key={i} className={t.hot ? 'hot' : ''} style={{ '--a': t.alpha }}>
          <path d={t.d} strokeWidth={t.thick ? 2.2 : 1.2} />
          {t.halo && <circle className="halo" cx={t.x} cy={t.y} r="9" />}
          <circle className="pad" cx={t.x} cy={t.y} r="3.5" />
        </g>
      ))}
      {CHIPS.map(([cx, cy]) => (
        <g key={cx} className="chip">
          <rect x={cx - 34} y={cy - 22} width="68" height="44" rx="4" />
          {Array.from({ length: 6 }, (_, i) => <path key={i} d={`M${cx - 28 + i * 11} ${cy - 22} v-7 M${cx - 28 + i * 11} ${cy + 22} v7`} />)}
        </g>
      ))}
    </svg>
  );
}

/** Frise de la journée : heures graduées, rendez-vous, rappels, aiguille sur maintenant. */
export function Timeline({ line }) {
  return (
    <div className="hud-line" role="img" aria-label={`Frise de la journée : ${line.events.map((e) => `${e.time} ${e.title}`).join(', ') || 'aucun rendez-vous'}`}>
      {line.hours.map((h) => <span key={h.x} className={'hl-tick' + (h.major ? ' major' : '') + (Math.abs(h.x - line.now) < 2.8 ? ' near' : '')} style={{ left: h.x + '%' }}>{h.label && <i>{h.label}</i>}</span>)}
      {line.events.map((e) => <span key={e.id} className={`hl-ev ${e.state} l${e.lane}${e.x > 72 ? ' end' : ''}`} style={{ left: e.x + '%', width: e.w + '%' }}>
        <b style={{ maxWidth: `${(e.room / e.w) * 100}%` }}><time>{e.time} </time>{e.title}</b></span>)}
      {line.marks.map((m) => <span key={m.id} className="hl-mark" style={{ left: m.x + '%' }} title={`Rappel ${m.time} : ${m.title}`} />)}
      <span className="hl-now" style={{ left: line.now + '%' }} />
      {line.more > 0 && <small className="hl-more">+{line.more}</small>}
    </div>
  );
}

export function NextEvent({ next, onOpen }) {
  return (
    <button className="hud-card hud-next" onClick={onOpen} title="Ouvrir l’agenda">
      <span className="tech"><CalendarClock size={14} /> {next?.running ? 'En cours' : 'Prochain rendez-vous'}</span>
      {next ? <><b>{next.title}</b><em>{next.running ? `encore ${countdown(next.minutes)}` : `dans ${countdown(next.minutes)}`}</em>
        <small>{new Date(next.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}, {next.time}{next.place ? ` · ${next.place}` : ''}</small></>
        : <small>Rien de prévu dans les 7 jours.</small>}
    </button>
  );
}
export function TodayTasks({ tasks, onOpen }) {
  return (
    <button className="hud-card hud-tasks" onClick={onOpen} title="Ouvrir les tâches">
      <span className="tech"><SquareCheckBig size={14} /> À faire aujourd’hui{tasks.total ? ` (${tasks.total})` : ''}</span>
      {tasks.list.map((t) => <span key={t.id} className={'ht-row' + (t.late ? ' late' : '')}>{t.title}</span>)}
      {tasks.total > tasks.list.length && <small>et {tasks.total - tasks.list.length} autre(s)</small>}
      {!tasks.total && <small>Tout est fait.</small>}
    </button>
  );
}
/** Minuterie Focus (rien si elle est arrêtée). Le parent se redessine chaque seconde. */
export function FocusTimer({ focus, onOpen }) {
  if (!focus?.running) return null;
  const left = focusLeft(focus); const total = Math.max(1, (focus.mode === 'work' ? focus.work : focus.brk) * 60);
  return (
    <button className="hud-card hud-focus" onClick={onOpen} title="Ouvrir Focus">
      <span className="tech"><Timer size={14} /> {focus.paused ? 'Focus en pause' : focus.mode === 'work' ? 'Focus' : 'Pause'}</span>
      <em>{fmtClock(left)}</em>
      <span className="track"><i style={{ width: `${Math.min(100, (1 - left / total) * 100)}%` }} /></span>
      {focus.taskTitle && <small>{focus.taskTitle}</small>}
    </button>
  );
}

/** Sous-titres : phrase en cours en grand, les autres atténuées ; la liste défile toute seule. */
export function Subtitles({ list, current }) {
  const box = useRef();
  useEffect(() => {
    const b = box.current; const el = b?.children[current];
    if (el) b.scrollTo({ top: el.offsetTop - b.clientHeight / 2 + el.offsetHeight / 2, behavior: still() ? 'auto' : 'smooth' });
  }, [current]);
  return <div className="hud-subs" ref={box}>{list.map((s, i) => <p key={i} className={i === current ? 'on' : i < current ? 'said' : ''}>{s.replace(/^[-•]\s*/, '')}</p>)}</div>;
}

const CARD_ICON = { agenda: CalendarDays, tasks: SquareCheckBig, timer: Bell };
export function AnswerCards({ cards, focus, onOpen }) {
  return (
    <div className="hud-cards">{cards.map((c) => { const I = CARD_ICON[c.kind]; return (
      <section key={c.kind} className={'hud-card k-' + c.kind}>
        <button className="tech" onClick={() => onOpen(c.page)}><I size={14} /> {c.title}</button>
        {c.focus && <FocusTimer focus={focus} onOpen={() => onOpen('focus')} />}
        {c.rows.map((r, i) => <div key={i} className={'hc-row' + (r.late ? ' late' : '') + (r.state ? ' is-' + r.state : '')}>{r.lead && <b>{r.lead}</b>}<span>{r.text}</span>{(r.state === 'now' || r.state === 'next') && <em>{r.state === 'now' ? 'en cours' : 'prochain'}</em>}</div>)}
        {c.more > 0 && <small>et {c.more} autre(s)</small>}
        {!c.rows.length && !c.focus && <small>{c.empty}</small>}
      </section>); })}</div>
  );
}

/** Courbes des 5 dernières minutes (variante Opérationnel). Réseau : échelle calée sur le maximum relevé. */
export function StatCurves({ hist, now }) {
  const top = Math.max(10, ...hist.map((p) => p.net || 0)); const last = hist[hist.length - 1] || {};
  return (
    <div className="hud-curves">
      <span className="tech">5 dernières minutes</span>
      {[['cpu', 'CPU', 'var(--green)', 100, '%'], ['ram', 'RAM', 'var(--orange)', 100, '%'], ['net', 'Réseau', 'var(--cyan)', top, 'Ko/s']].map(([k, label, color, max, unit]) => {
        const p = sparkPaths(hist, k, now, { max });
        return (
          <figure key={k} style={{ color }} aria-label={`${label} : ${last[k] ?? 'inconnu'} ${unit}`}>
            <figcaption><span>{label}</span><b>{last[k] ?? '—'} {unit}</b></figcaption>
            <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path className="a" d={p.area} /><path className="l" d={p.line} /></svg>
          </figure>
        );
      })}
    </div>
  );
}

/** Cadran de 12 h sur le réticule : un point par rendez-vous, un repère pour l'heure actuelle. */
export function Dial({ dial }) {
  const at = (deg) => ({ left: `${50 + 50 * Math.sin((deg * Math.PI) / 180)}%`, top: `${50 - 50 * Math.cos((deg * Math.PI) / 180)}%` });
  return (
    <div className="rt rt-dial">
      {dial.events.length > 0 && <i className="now" style={{ ...at(dial.now), rotate: `${dial.now}deg` }} />}
      {dial.events.map((e) => <span key={e.id} className={e.state} style={at(e.angle)} title={`${e.time} ${e.title}`} />)}
    </div>
  );
}

/** Météo du lieu choisi (option « hudWeather »), relue toutes les 30 min. Rien si elle est inconnue ou trop ancienne. */
export function useWeather(on, place) {
  const [w, setW] = useState(null);
  const id = on && place ? `${place.lat},${place.lon}` : '';
  useEffect(() => {
    if (!id) { setW(null); return undefined; }
    let alive = true;
    const load = () => bridge.weather.now(place).then((r) => { if (alive) setW((old) => (r.ok ? { ...r, ...weatherKind(r.code) } : old && Date.now() - old.at < 2 * 3600000 ? old : null)); }).catch(() => {});
    load(); const t = setInterval(load, 30 * 60000);
    return () => { alive = false; clearInterval(t); };
  }, [id]);
  return w;
}

/** Animations réduites : réglage de CLARA ou de Windows. */
export const still = () => document.documentElement.dataset.reduceMotion === 'true' || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const BANDS = 36;
const fit = (c) => { const d = Math.min(2, window.devicePixelRatio || 1); const w = Math.round(c.clientWidth * d); const h = Math.round(c.clientHeight * d); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return c.getContext('2d'); };

/**
 * Boucle d'animation du HUD : onde, spectre circulaire, réticule, lueur du cadre, particules et profondeur.
 * Une seule boucle, hors de React. Animations réduites : seule l'onde (retour du micro) reste. Batterie (`lite`) : 20 images/s, sans particules ni profondeur.
 */
export function useHudFx({ root, wave, scope, ring, sky, cities, weather, day, phase, alert, lite, soft, onVoice }) {
  const live = useRef({});
  live.current = { phase, alert, lite, soft, onVoice, weather, day };
  useEffect(() => {
    let raf; let last = 0; let lvl = 0; let rot = 0; let px = 0; let py = 0; let tone = ''; let toneFor = '';
    const mouse = { x: 0, y: 0 }; const bands = new Float32Array(BANDS); const spec = new Float32Array(BANDS);
    const dots = Array.from({ length: 60 }, () => ({ x: Math.random(), y: Math.random(), z: 0.2 + Math.random() * 0.8, v: 0.2 + Math.random() }));
    const drops = Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random(), z: 0.35 + Math.random() * 0.65, k: Math.random() * 6.3 }));
    const lamps = CITIES.map(([x, y]) => ({ x: x / 1000, y: y / 1000, k: Math.random() * 6.3, v: 0.4 + Math.random() * 1.4 }));
    const move = (e) => { mouse.x = (e.clientX / window.innerWidth) * 2 - 1; mouse.y = (e.clientY / window.innerHeight) * 2 - 1; };
    window.addEventListener('pointermove', move);
    const frame = (t) => {
      raf = requestAnimationFrame(frame);
      const s = live.current;
      if (s.lite && t - last < (s.soft ? 190 : 48)) return;
      const dt = Math.min(4, (t - last) / 16.7); last = t;
      const calm = still(); const raw = getLevel();
      if (raw > 0.22 && s.phase === 'listening') s.onVoice();
      lvl += (raw - lvl) * Math.min(1, 0.3 * dt);
      if (s.phase !== 'paused') rot += (0.15 + lvl * 2) * dt;
      const bars = wave.current?.children || [];
      for (let i = 0; i < bars.length; i++) bars[i].style.transform = `scaleY(${0.15 + Math.min(1, lvl * 2.2) * (0.35 + (Math.sin(i * 0.9 + (calm ? 0 : rot * 0.2)) * 0.5 + 0.5) * 0.65)})`;
      const r = root.current; if (!r) return;
      const key = s.phase + s.alert; if (key !== toneFor) { toneFor = key; tone = getComputedStyle(r).getPropertyValue('--tone-rgb').trim() || '255, 255, 255'; }
      const glow = r.querySelector('.hud-glow'); if (glow) glow.style.opacity = String(calm ? 0.35 : Math.min(1, 0.25 + lvl * 1.1));
      if (calm) { for (const l of [sky.current, cities.current]) l?.getContext('2d').clearRect(0, 0, l.width, l.height);
        ring.current?.getContext('2d').clearRect(0, 0, ring.current.width, ring.current.height); return; }
      scope.current?.style.setProperty('--rot', `${rot}deg`); scope.current?.style.setProperty('--lvl', String(lvl));

      if (ring.current) {
        const talking = s.phase === 'listening' || s.phase === 'speaking';
        const real = talking && getSpectrum(spec);
        const c = fit(ring.current); const w = ring.current.width; const R = w / 2; const r0 = R * 0.78;
        c.clearRect(0, 0, w, w); c.lineWidth = Math.max(1.5, w / 130); c.lineCap = 'round';
        for (let i = 0; i < BANDS; i++) {
          const goal = !talking ? 0 : real ? spec[i] : lvl * (0.4 + 0.6 * Math.abs(Math.sin(i * 1.7 + rot * 0.15)));
          bands[i] += (goal - bands[i]) * Math.min(1, (goal > bands[i] ? 0.5 : 0.15) * dt);
          const len = R * (0.015 + bands[i] * 0.18);
          c.strokeStyle = `rgba(${tone}, ${0.3 + bands[i] * 0.7})`;
          for (const side of [1, -1]) { // symétrique : graves en bas, aigus en haut
            const a = Math.PI / 2 + side * ((i + 0.5) / BANDS) * Math.PI;
            c.beginPath(); c.moveTo(R + Math.cos(a) * r0, R + Math.sin(a) * r0); c.lineTo(R + Math.cos(a) * (r0 + len), R + Math.sin(a) * (r0 + len)); c.stroke();
          }
        }
      }
      if (s.lite) { px = 0; py = 0; } else { px += (mouse.x - px) * 0.06 * dt; py += (mouse.y - py) * 0.06 * dt; }
      r.style.setProperty('--px', px.toFixed(3)); r.style.setProperty('--py', py.toFixed(3));
      if (sky.current) {
        const c = fit(sky.current); const { width: w, height: h } = sky.current;
        c.clearRect(0, 0, w, h);
        if (!s.lite) for (const d of dots) {
          d.y -= 0.00012 * d.v * dt * (1 + lvl * 4); if (d.y < 0) { d.y = 1; d.x = Math.random(); }
          const size = d.z * 2.2; c.fillStyle = `rgba(${tone}, ${d.z * 0.45})`;
          c.fillRect(d.x * w - px * d.z * 34, d.y * h - py * d.z * 22, size, size);
        }
        const wx = s.weather;
        if (!s.lite && wx?.power > 0 && (wx.kind === 'rain' || wx.kind === 'snow')) {
          const snow = wx.kind === 'snow'; const u = h / 860; const count = Math.round(drops.length * wx.power);
          c.lineCap = 'round';
          for (let i = 0; i < count; i++) {
            const d = drops[i];
            d.y += (snow ? 0.0011 : 0.013) * d.z * dt; if (d.y > 1.05) { d.y = -0.05; d.x = Math.random(); }
            const x = d.x * w + (snow ? Math.sin(t / 1400 + d.k) * 14 * u : -d.y * 40 * u) - px * d.z * 20; const y = d.y * h;
            if (snow) { c.fillStyle = `rgba(235, 243, 255, ${d.z * 0.5})`; c.beginPath(); c.arc(x, y, d.z * 2.4 * u, 0, 7); c.fill(); }
            else { c.strokeStyle = `rgba(150, 195, 255, ${d.z * 0.28})`; c.lineWidth = d.z * 1.3 * u; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 1.6 * u, y + 24 * d.z * u); c.stroke(); }
          }
        }
      }
      if (cities.current) { // lumières des villes : elles scintillent là où il fait nuit
        const c = fit(cities.current); const { width: w, height: h } = cities.current;
        c.clearRect(0, 0, w, h);
        if (!s.lite) for (const l of lamps) {
          const dark = 1 - (s.day[Math.round(l.x * (s.day.length - 1))] || 0);
          const a = dark * Math.max(0, Math.sin((t / 1000) * l.v + l.k)) ** 3; if (a < 0.03) continue;
          const R = w / 260; const x = l.x * w; const y = l.y * h;
          const g = c.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, `rgba(255, 236, 190, ${a})`); g.addColorStop(0.35, `rgba(255, 180, 80, ${a * 0.5})`); g.addColorStop(1, 'rgba(255, 150, 40, 0)');
          c.fillStyle = g; c.fillRect(x - R, y - R, R * 2, R * 2);
        }
      }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointermove', move); };
  }, []);
}
