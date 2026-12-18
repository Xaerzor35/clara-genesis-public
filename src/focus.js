// Mode Focus (Pomodoro) : état partagé et utilitaires.
export const FOCUS_PRESETS = [
  { id: 'pomodoro', label: 'Pomodoro', work: 25, brk: 5 },
  { id: 'long', label: 'Concentration', work: 50, brk: 10 },
  { id: 'deep', label: 'Travail profond', work: 90, brk: 15 },
  { id: 'court', label: 'Sprint', work: 15, brk: 3 },
];

/** Secondes restantes de la session en cours. */
export const focusLeft = (f) => {
  if (!f?.running) return 0;
  if (f.paused) return Math.max(0, Math.round(f.remaining || 0));
  return Math.max(0, Math.round((f.endsAt - Date.now()) / 1000));
};

export const fmtClock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function startFocus(setFocus, { work, brk, taskId = null, taskTitle = '' }) {
  setFocus({ running: true, paused: false, mode: 'work', work, brk, endsAt: Date.now() + work * 60000, startedAt: Date.now(), taskId, taskTitle, cycle: 1 });
}
export function pauseFocus(setFocus) {
  setFocus((f) => (f?.running ? (f.paused
    ? { ...f, paused: false, endsAt: Date.now() + (f.remaining || 0) * 1000 }
    : { ...f, paused: true, remaining: Math.max(0, (f.endsAt - Date.now()) / 1000) }) : f));
}
export const stopFocus = (setFocus) => setFocus({ running: false });
