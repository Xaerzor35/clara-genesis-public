import { useState } from 'react';
import { FaceMark, MOOD_LABELS } from './MoodFace.jsx';

/* Repères communs aux graphiques du tableau de bord et de Bien-être */
export const W = 560; export const padL = 34; export const padB = 22; export const padT = 18;

/** Légende commune : cette semaine en couleur d'accent, la précédente en gris. */
export const Legend = () => <div className="ch-legend"><span><i className="cur" /> 7 derniers jours</span><span><i className="prev" /> 7 jours d'avant</span></div>;

/** Infobulle : les deux valeurs du jour, avec leurs dates. */
export const Tip = ({ p, x, show }) => (
  <div className="tip" style={{ left: `${Math.max(16, Math.min(84, (x / W) * 100))}%` }}>
    <span><i className="cur" /> <b>{show(p.value)}</b> {p.full}</span><span><i className="prev" /> <b>{show(p.prev)}</b> {p.prevFull}</span>
  </div>
);

/** Humeur : deux courbes sur une échelle de 1 à 5. Un jour sans saisie coupe la courbe. */
export default function MoodChart({ points, label }) {
  const [hover, setHover] = useState(null);
  const H = 160; const bw = (W - padL) / points.length;
  const x = (i) => padL + bw * i + bw / 2; const y = (v) => padT + (H - padT - padB) * (1 - (v - 1) / 4);
  const path = (k) => points.map((p, i) => (p[k] == null ? '' : `${i && points[i - 1][k] != null ? 'L' : 'M'}${x(i)} ${y(p[k])}`)).join('');
  const show = (v) => (v == null ? 'non noté' : `${MOOD_LABELS[Math.round(v)]} ${v.toFixed(1).replace('.', ',')} / 5`);
  return (
    <div className="chart" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={label}>
        {[1, 3, 5].map((t) => <g key={t}><line x1={padL} x2={W} y1={y(t)} y2={y(t)} className="grid" /><g className="mood-face" transform={`translate(2 ${y(t) - 12}) scale(.5)`}><FaceMark v={t} /></g></g>)}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={H - padB} className="cross" />}
        <path d={path('prev')} className="line prev" /><path d={path('value')} className="line" />
        {points.map((p, i) => (
          <g key={p.key} tabIndex={0} role="img" aria-label={`${p.full} : ${show(p.value)}, la semaine d'avant ${show(p.prev)}`} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
            <rect x={x(i) - bw / 2} y={padT} width={bw} height={H - padT - padB} fill="transparent" />
            {p.prev != null && <circle cx={x(i)} cy={y(p.prev)} r="4" className="dot prev" />}
            {p.value != null && <circle cx={x(i)} cy={y(p.value)} r={hover === i ? 6 : 4.5} className="dot" />}
            <text x={x(i)} y={H - 6} className={'axis' + (i === points.length - 1 ? ' today' : '')} textAnchor="middle">{p.label}</text>
          </g>
        ))}
      </svg>
      {hover != null && <Tip p={points[hover]} x={x(hover)} show={show} />}
      <Legend />
    </div>
  );
}
