# v2.32.0 : ce que les planches 2 à 8 apportent à CLARA

## Intention
L’auteur a fourni 8 planches de son design system 2.0 (voix, gestes, émotions, états d'interface, capacités, scénarios). Il a validé 5 ajouts : une CLARA plus vivante à l'oral et des réponses réglables. Le portrait et les 16 humeurs de CLARA ne changent pas.

## Ajouts validés
1. **Lecteur vocal sous chaque réponse** : Lire, Pause/Reprendre, Arrêter, Rejouer, vitesse 0,75× / 1× / 1,25×, durée estimée, onde animée pendant la lecture de CE message.
2. **Style et niveau de détail** : style (naturel, pédagogique, formel, créatif), détail (concis, standard, approfondi). Réglages communs (`settings.replyStyle`, `settings.replyDetail`), dans Paramètres › IA et dans la Discussion.
3. **Modes de conversation** : dialogue libre, apprentissage (quiz), idées, pas à pas, collaboratif (`settings.chatMode`). Consigne ajoutée au prompt système, distincte des agents.
4. **Carte de traitement puis « Terminé »** : pendant le travail, étape en cours, barre d'avancement et temps écoulé (composant `Thinking`) ; à la fin, une ligne « Terminé en 12 s · 3 étapes » avec coche, étapes dépliables.
5. **Conseils pour de bons résultats** dans l'écran vide de la Discussion (dépliable).

## Écartés
Nouvelles humeurs (portraits des planches trop petits, avec texte), poses en pied (aucun écran ne les utilise), alerte de sécurité dans l'interface (la confirmation reste la fenêtre native du processus principal, exprès).

## Approches
- Réglages par conversation ou communs : communs retenus (plus simple, comme le modèle ; la consigne s'applique aussi aux demandes à distance).
- Avancement : vrai pourcentage impossible (nombre d'étapes inconnu à l'avance). Retenu : barre qui progresse à chaque étape sans jamais atteindre la fin, sans pourcentage affiché, pour ne rien promettre de faux.
- Durée de lecture : estimée (2,5 mots par seconde à vitesse 1), affichée « ≈ 0:42 ».

## Plan
1. `src/replyStyle.js` (pur) + tests dans `tests/units.spec.js` : listes, `styleRules`, `speechSeconds`, `fmtDuration`, `workProgress`, `doneLine`, `CHAT_TIPS`.
2. `src/voice.js` : `pauseSpeaking`, `resumeSpeaking`, `state.paused`, `state.speakingId` ; option `id` et `rate` de `speak`.
3. `src/components/VoicePlayer.jsx` + styles ; remplace le bouton « Lire » de Chat.
4. `chatPrompt.js` : `styleRules(settings)` après la méthode de l'agent. Chat : menu « Réponses » (mode, style, détail). Paramètres : trois listes près des consignes personnelles.
5. `Thinking` : barre d'avancement ; Chat garde `took` et `doneSteps` au `finalize` ; ligne « Terminé ».
6. Conseils dans l'écran vide.
7. Code Simplifier, lint, build, tests unitaires et application, captures 1200/1600 px, version 2.32.0 (package, changelog, README, CLAUDE.md), commit.
