// Santé du PC : analyse du relevé (disques, Windows Update, pilotes, démarrage). Lecture seule, logique pure, testée.

const GB = 1024 ** 3;
const days = (a, b) => Math.floor((a - b) / 86400000);

/** Programmes connus pour rien coûter au démarrage (pilotes, sécurité, synchro système). */
const SAFE_STARTUP = /(securityhealth|windows defender|realtek|nvidia|amd|intel|onedrive|synaptics|elan|logitech|dolby|waves|igfx|rtkaud|clara)/i;

/**
 * Rapport à partir du relevé brut de `pc:health`.
 * Renvoie { level: 'ok'|'info'|'warn'|'alert', items: [{ level, area, title, detail }] }.
 */
export function healthReport(raw = {}, now = Date.now()) {
  const items = [];
  const add = (level, area, title, detail = '') => items.push({ level, area, title, detail });

  for (const d of raw.disks || []) {
    const bad = d.health && !/^healthy$/i.test(d.health);
    if (bad) add('alert', 'Disques', `Disque « ${d.name} » : état ${d.health}`, 'Sauvegardez vos fichiers importants dès maintenant (Sécurité › Sauvegardes, ou disque USB) et faites vérifier le disque.');
    else add('ok', 'Disques', `Disque « ${d.name} » en bonne santé`, [d.type, d.size ? `${Math.round(d.size / GB)} Go` : ''].filter(Boolean).join(' · '));
    if (d.wear != null && d.wear >= 80) add('warn', 'Disques', `Disque « ${d.name} » usé à ${d.wear} %`, 'Prévoyez son remplacement et gardez des sauvegardes à jour.');
    if (d.temp != null && d.temp >= 60) add('warn', 'Disques', `Disque « ${d.name} » chaud (${d.temp} °C)`, 'Vérifiez la ventilation du PC.');
  }
  for (const v of raw.volumes || []) {
    if (!v.size) continue;
    const pct = Math.round((v.free / v.size) * 100);
    if (pct < 8 || v.free < 5 * GB) add('alert', 'Espace', `${v.letter}: presque plein (${Math.round(v.free / GB)} Go libres)`, 'Videz la Corbeille et les Téléchargements (Outils › Entretien).');
    else if (pct < 15) add('warn', 'Espace', `${v.letter}: ${pct} % libres`, 'Pensez à faire de la place.');
  }

  if (raw.updates?.count != null) {
    if (raw.updates.count > 0) add(raw.updates.security ? 'warn' : 'info', 'Windows Update', `${raw.updates.count} mise${raw.updates.count > 1 ? 's' : ''} à jour en attente${raw.updates.security ? `, dont ${raw.updates.security} de sécurité` : ''}`, (raw.updates.titles || []).slice(0, 3).join(' ; '));
    else add('ok', 'Windows Update', 'Windows est à jour');
  } else if (raw.lastHotfix) {
    const age = days(now, raw.lastHotfix);
    if (age > 45) add('warn', 'Windows Update', `Dernière mise à jour installée il y a ${age} jours`, 'Ouvrez Paramètres › Windows Update pour vérifier.');
  }
  if (raw.pendingReboot) add('info', 'Windows Update', 'Un redémarrage est en attente pour terminer des mises à jour');
  if (raw.bootTime && days(now, raw.bootTime) >= 14) add('info', 'Système', `PC allumé sans redémarrage depuis ${days(now, raw.bootTime)} jours`, 'Un redémarrage libère la mémoire et applique les mises à jour.');

  const badDev = (raw.devices || []).filter((d) => /^error$/i.test(d.status || ''));
  const degraded = (raw.devices || []).filter((d) => /^degraded$/i.test(d.status || ''));
  if (badDev.length) add('warn', 'Pilotes', `${badDev.length} périphérique${badDev.length > 1 ? 's' : ''} en erreur`, badDev.slice(0, 4).map((d) => `${d.name} (${d.class || d.status})`).join(' ; ') + '. Mettez à jour le pilote depuis le site du fabricant ou Windows Update.');
  else if (raw.devices) add('ok', 'Pilotes', 'Aucun périphérique en erreur');
  if (degraded.length) add('info', 'Pilotes', `${degraded.length} composant${degraded.length > 1 ? 's' : ''} en fonctionnement réduit`, degraded.slice(0, 3).map((d) => d.name).join(' ; ') + '. Souvent sans conséquence ; une mise à jour du pilote du fabricant peut le corriger.');

  const startup = (raw.startup || []).filter((s) => !SAFE_STARTUP.test(`${s.name} ${s.command}`));
  if (startup.length > 6) add('warn', 'Démarrage', `${startup.length} programmes se lancent au démarrage`, `Désactivables dans le Gestionnaire des tâches › Démarrage : ${startup.slice(0, 6).map((s) => s.name).join(', ')}…`);
  else if (startup.length) add('info', 'Démarrage', `${startup.length} programme${startup.length > 1 ? 's' : ''} au démarrage`, startup.map((s) => s.name).join(', '));

  const rank = { ok: 0, info: 1, warn: 2, alert: 3 };
  const level = items.reduce((m, i) => (rank[i.level] > rank[m] ? i.level : m), 'ok');
  items.sort((a, b) => rank[b.level] - rank[a.level]);
  return { level, items };
}
