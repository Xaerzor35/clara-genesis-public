// État du PC (CPU, RAM, disque, GPU, réseau) : UN seul relevé partagé par tous les écrans ouverts.
// Le rythme est celui de l'abonné le plus pressé (ex. HUD 2 s par-dessus l'accueil 3 s → un relevé toutes les 2 s, pas deux).
import { useEffect, useState } from 'react';
import { bridge } from '../bridge.js';

const subs = new Map(); // id → { interval, set }
let last = {};
let net = []; // historique réseau (Ko/s reçus + envoyés), 30 derniers relevés
let hist = []; // CPU, RAM et réseau des 5 dernières minutes (courbes du HUD)
let timer = null;
let current = 0;
let seq = 0;

function tick() {
  bridge.sys.stats().then((s) => {
    last = s || {};
    if (last.rx != null) net = [...net, (last.rx || 0) + (last.tx || 0)].slice(-30);
    const t = Date.now();
    hist = [...hist.filter((p) => p.t > t - 305000), { t, cpu: last.cpu, ram: last.ram, net: last.rx == null ? null : (last.rx || 0) + (last.tx || 0) }];
    for (const { set } of subs.values()) set({ stats: last, net, hist });
  }).catch(() => {});
}

function reschedule() {
  const next = subs.size ? Math.min(...[...subs.values()].map((x) => x.interval)) : 0;
  if (next === current) return;
  clearInterval(timer);
  timer = null;
  current = next;
  if (next) timer = setInterval(tick, next);
}

/** Abonnement à l'état du PC ; renvoie { stats, net, hist }. */
export function useSysStats(interval = 3000) {
  const [state, set] = useState({ stats: last, net, hist });
  useEffect(() => {
    const id = ++seq;
    subs.set(id, { interval, set });
    const first = subs.size === 1;
    reschedule();
    if (first || !last.cpu) tick(); else set({ stats: last, net, hist });
    return () => { subs.delete(id); reschedule(); };
  }, [interval]);
  return state;
}

/** Raccourci : seulement les valeurs. */
export const useStats = (interval = 3000) => useSysStats(interval).stats;
