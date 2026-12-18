// Mouvements entre deux états de l'interface : repère du menu, message envoyé, carte qui s'ouvre.
// Hors de React : un double temporaire fait le trajet, l'élément réel est déjà à sa place.

/** Animations coupées : réglage de CLARA, réglage de Windows ou économie de batterie. */
export const calm = () => { const d = document.documentElement.dataset; return d.reduceMotion === 'true' || d.saving === 'true' || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; };

const copyStyle = (from, to, keys) => { const cs = getComputedStyle(from); for (const k of keys) to.style[k] = cs[k]; };

/** Menu : le cadre orange glisse de la page `from` à la page `to`. Sans effet si l'une des deux est dans un groupe replié. */
export function slideNav(nav, from, to) {
  if (!nav) return;
  const old = nav.querySelector('.nav-slide');
  const at = (id) => { const b = nav.querySelector(`[data-nav="${id}"]`); return b && { b, y: b.parentElement.offsetTop + b.offsetTop, x: b.parentElement.offsetLeft + b.offsetLeft, h: b.offsetHeight, w: b.offsetWidth }; };
  const a = at(from); const z = at(to);
  // Clic pendant le trajet précédent : on repart d'où le cadre se trouve
  const y0 = old ? new DOMMatrix(getComputedStyle(old).transform).m42 : a?.y;
  old?.getAnimations().forEach((x) => x.cancel()); // retire aussi l'ancien double
  if (!z || y0 == null || from === to || calm()) return;
  const g = document.createElement('div'); g.className = 'nav-slide'; g.setAttribute('aria-hidden', 'true');
  copyStyle(z.b, g, ['backgroundImage', 'backgroundColor', 'borderRadius', 'boxShadow', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth']);
  g.style.left = `${z.x}px`; g.style.width = `${z.w}px`;
  nav.append(g); nav.classList.add('sliding');
  const stretch = Math.min(40, Math.abs(z.y - y0) * 0.5); // s'étire un peu en route, sans couvrir tout le menu
  const px = (y, h) => ({ transform: `translateY(${y}px)`, height: `${h}px` });
  const end = () => { g.remove(); if (!nav.querySelector('.nav-slide')) nav.classList.remove('sliding'); };
  g.animate([px(y0, z.h), px((y0 + z.y - stretch) / 2, z.h + stretch), px(z.y, z.h)], { duration: 340, easing: 'ease-out' }).finished.then(end, end);
}

const zoom = () => Number(document.documentElement.style.zoom) || 1;

/** Position du champ de saisie au moment de l'envoi (null si les animations sont coupées). */
export const takeOff = (field) => (field && !calm() ? field.getBoundingClientRect() : null);

/** Discussion : la question part du champ de saisie (`from`) et rejoint sa bulle. */
export function flyMessage(from, bubble) {
  if (!from || !bubble) return;
  const row = bubble.closest('.msg');
  if (row) row.style.animation = 'none'; // le trajet remplace l'apparition habituelle
  const to = bubble.getBoundingClientRect();
  if (!to.width || to.height > window.innerHeight * 0.4) return; // très long message : il apparaît directement
  const z = zoom();
  const g = document.createElement('div'); g.className = 'msg-fly'; g.setAttribute('aria-hidden', 'true'); g.textContent = bubble.textContent;
  copyStyle(bubble, g, ['backgroundColor', 'color', 'font', 'lineHeight', 'padding', 'whiteSpace', 'overflowWrap', 'borderRadius', 'border']);
  Object.assign(g.style, { left: `${to.left / z}px`, top: `${to.top / z}px`, width: `${to.width / z}px`, height: `${to.height / z}px` });
  document.body.append(g);
  bubble.style.visibility = 'hidden';
  const end = () => { g.remove(); bubble.style.visibility = ''; };
  g.animate([{ transform: `translate(${(from.left - to.left) / z}px, ${(from.top - to.top) / z}px)`, backgroundColor: 'transparent', borderColor: 'transparent' }, { transform: 'none' }],
    { duration: 420, easing: 'cubic-bezier(.3, .9, .3, 1)' }).finished.then(end, end);
}

/** Carte qui s'agrandit en page, ou l'inverse (View Transitions). `apply` change l'affichage aussitôt (`flushSync`) ; renvoie une promesse tenue à la fin. */
export function morph(apply) {
  if (!document.startViewTransition || calm()) { apply(); return Promise.resolve(); }
  const html = document.documentElement; html.dataset.cardMove = '1';
  const tr = document.startViewTransition(apply);
  tr.ready.catch(() => {});
  const end = () => { delete html.dataset.cardMove; };
  return tr.finished.then(end, end);
}

/**
 * Liste ou tableau : chaque ligne (`data-flip`) glisse de son ancienne place à la nouvelle, celle déplacée (`id`) passe au-dessus.
 * `apply` change l'affichage aussitôt (`flushSync`). `from` : endroit où une carte a été lâchée. `to` : où file une ligne qui quitte la page.
 */
export function rearrange(scope, id, apply, { from, to } = {}) {
  if (!scope?.isConnected || calm()) { apply(); return; } // page quittée entre-temps : rien à animer
  const rows = () => [...scope.querySelectorAll('[data-flip]')];
  const before = new Map(rows().map((e) => [e.dataset.flip, e.getBoundingClientRect()]));
  const start = from || before.get(id);
  const copy = scope.querySelector(`[data-flip="${CSS.escape(id)}"]`)?.cloneNode(true);
  apply();
  const list = rows();
  // Mouvement précédent pas fini : les places de départ en tiennent compte, les places d'arrivée non
  list.forEach((e) => e.getAnimations().forEach((a) => a.id === 'flip' && a.cancel()));
  const z = zoom(); const after = list.map((e) => [e, e.getBoundingClientRect()]);
  const seen = (r) => r.bottom > 0 && r.top < window.innerHeight;
  for (const [e, r] of after) {
    const me = e.dataset.flip === id; const b = me ? start : before.get(e.dataset.flip);
    if (!b || !(seen(b) || seen(r))) continue;
    const x = (b.left - r.left) / z; const y = (b.top - r.top) / z;
    if (Math.abs(x) < 1 && Math.abs(y) < 1) continue;
    if (me) lift(e, x, y, !!from);
    else {
      settle(e);
      e.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { id: 'flip', duration: 380, easing: OUT });
    }
  }
  const target = to && scope.querySelector(to);
  if (copy && start && target && !list.some((e) => e.dataset.flip === id)) leave(copy, start, target);
}
const OUT = 'cubic-bezier(.2, .8, .2, 1)';
const settle = (e) => { e.style.position = ''; e.style.zIndex = ''; e.style.background = ''; };

/** La ligne déplacée se soulève et se pose ; d'une colonne à l'autre, elle s'incline. Lâchée à la souris, elle se pose seulement. */
function lift(e, x, y, dropped) {
  const tilt = Math.abs(x) > 40 ? -Math.sign(x) * 4 : 0; const shadow = '0 14px 28px rgba(0, 0, 0, .4)';
  e.style.position = 'relative'; e.style.zIndex = '4'; e.style.background = 'var(--surface)'; // opaque : le texte du dessous ne se voit pas au travers
  const a = { transform: `translate(${x}px, ${y}px)` }; const z = { transform: 'none' };
  const frames = dropped ? [{ ...a, boxShadow: shadow }, z] : [a, { transform: `translate(${x / 2}px, ${y / 2 - (tilt ? 10 : 0)}px) rotate(${tilt}deg) scale(1.03)`, boxShadow: shadow }, z];
  const move = e.animate(frames, { id: 'flip', duration: dropped ? 260 : 520, easing: dropped ? OUT : 'ease-in-out' });
  // Repris par un autre mouvement : c'est lui qui remettra la ligne à son niveau
  const end = () => { if (!e.getAnimations().some((m) => m.id === 'flip' && m !== move)) settle(e); };
  move.finished.then(end, end);
}

/** La ligne n'est plus dans la page : son double rejoint `target` (l'onglet « Terminées »). */
function leave(g, r, target) {
  const z = zoom(); const t = target.getBoundingClientRect();
  g.removeAttribute('data-flip'); g.classList.add('row-fly', 'ticking'); g.setAttribute('aria-hidden', 'true'); g.inert = true;
  Object.assign(g.style, { left: `${r.left / z}px`, top: `${r.top / z}px`, width: `${r.width / z}px`, height: `${r.height / z}px` });
  document.body.append(g);
  const x = (t.left + t.width / 2 - r.left - r.width / 2) / z; const y = (t.top + t.height / 2 - r.top - r.height / 2) / z;
  const end = () => { g.remove(); };
  g.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${x * 0.5}px, ${y * 0.6}px) scale(.45, .7)`, opacity: 0.9, offset: 0.55 }, { transform: `translate(${x}px, ${y}px) scale(.06, .4)`, opacity: 0 }],
    { duration: 520, easing: 'ease-in-out' }).finished.then(end, end);
  target.animate([{ color: 'var(--orange)', transform: 'none' }, { color: 'var(--orange)', transform: 'scale(1.08)' }, { transform: 'none' }], { duration: 420, delay: 430, easing: 'ease-out' });
}
