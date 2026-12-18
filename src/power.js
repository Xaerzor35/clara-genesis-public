// Mode économie d'énergie : sur batterie, CLARA décharge le modèle de la mémoire et espace ses vérifications.
import { useEffect, useState } from 'react';
import { bridge } from './bridge.js';

let onBattery = false;
const subs = new Set();
bridge.power?.get?.().then((v) => { onBattery = !!v; subs.forEach((f) => f(onBattery)); }).catch(() => {});
bridge.power?.onChange?.((v) => { onBattery = !!v; subs.forEach((f) => f(onBattery)); });

export const isOnBattery = () => onBattery;
/** Abonnement aux changements batterie / secteur (renvoie la fonction de désabonnement). */
export const onPowerChange = (fn) => { subs.add(fn); return () => subs.delete(fn); };
/** Économie active = sur batterie ET option activée (par défaut). */
export const isSaving = (settings) => onBattery && settings?.batterySaver !== false;

/** PC sans carte graphique utilisable (affichage calculé par le processeur) : effets lourds coupés, sinon l'interface se fige. */
let weak = false;
const weakSubs = new Set();
bridge.power?.weak?.().then((v) => { weak = !!v; weakSubs.forEach((f) => f(weak)); }).catch(() => {});
export function useWeakGpu() {
  const [v, setV] = useState(weak);
  useEffect(() => { weakSubs.add(setV); setV(weak); return () => weakSubs.delete(setV); }, []);
  return v;
}

export function useOnBattery() {
  const [v, setV] = useState(onBattery);
  useEffect(() => { subs.add(setV); setV(onBattery); return () => subs.delete(setV); }, []);
  return v;
}
export const usePowerSaving = (settings) => useOnBattery() && settings?.batterySaver !== false;
