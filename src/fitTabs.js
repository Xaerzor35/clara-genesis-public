// Onglets sur une seule ligne : lesquels tiennent, lesquels vont dans le menu « Plus » (sans React, testable).

/** Indices des onglets affichés. `widths` = largeurs naturelles, `room` = place, `more` = largeur du bouton « Plus ». L'onglet actif reste toujours visible. */
export function fitTabs(widths, room, more, active = 0, gap = 6) {
  const all = widths.map((_, i) => i);
  const total = (list) => list.reduce((s, i) => s + widths[i], 0) + gap * Math.max(0, list.length - 1);
  if (!room || total(all) <= room) return all;
  const max = room - more - gap;
  const shown = [];
  for (const i of all) { if (total([...shown, i]) > max) break; shown.push(i); }
  if (active >= 0 && !shown.includes(active)) {
    while (shown.length && total([...shown, active]) > max) shown.pop();
    shown.push(active);
  }
  return shown;
}
