/** Les cinq humeurs, dessinées au trait dans la couleur d'accent (à la place des émojis). */
export const MOOD_LABELS = { 1: 'Difficile', 2: 'Bof', 3: 'Neutre', 4: 'Bien', 5: 'Super' };
const MOUTH = { 1: 'M15.5 34.5Q24 25.5 32.5 34.5', 2: 'M16.5 33Q24 28.5 31.5 33', 3: 'M16.5 31.5H31.5', 4: 'M16 29.5Q24 36 32 29.5', 5: 'M14.5 28Q24 41 33.5 28Z' };
const EYES = { 1: 'M15 21.5l4.5-2M33 21.5l-4.5-2', 2: 'M17.5 19.5v2.5M30.5 19.5v2.5', 3: 'M17.5 19v3M30.5 19v3', 4: 'M17.5 18.5v3.5M30.5 18.5v3.5', 5: 'M14.5 21.5q3-4.5 6 0M27.5 21.5q3-4.5 6 0' };

/** Contenu SVG seul (repère 48 × 48), pour l'axe d'un graphique. */
export const FaceMark = ({ v }) => <><circle cx="24" cy="24" r="18" /><path d={EYES[v]} /><path d={MOUTH[v]} className={v === 5 ? 'mf-open' : ''} /></>;

export default function MoodFace({ v, size = 34, title }) {
  return <svg className={'mood-face m' + v} width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={title || MOOD_LABELS[v]}><FaceMark v={v} /></svg>;
}
