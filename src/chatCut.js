const CUT = 'Réponse interrompue : la discussion a été quittée avant la fin.';
/** Message « en cours » dont le tour ne vit plus (`keep` : uid des tours encore en cours). */
const open = (m, keep) => m.pending && !keep.has(m.uid);
/** Une discussion a-t-elle une réponse restée « en cours » ? */
export const hasOpen = (list, keep = new Set()) => list.some((c) => c.messages?.some((m) => open(m, keep)));
/** Réponses restées « en cours » sans tour vivant (discussion quittée, CLARA fermée) : réponse gardée, sablier retiré. */
export const closeCut = (list, cut, keep = new Set()) => list.map((c) => (!c.messages?.some((m) => open(m, keep)) ? c : {
  ...c, messages: c.messages.map((m) => {
    if (!open(m, keep)) return m;
    const text = cut.get(m.uid)?.display ?? m.content ?? '';
    return { ...m, content: text, pending: false, status: null, steps: undefined, error: m.error || CUT };
  }),
}));
