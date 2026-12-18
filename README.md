# C.L.A.R.A Genesis

Assistant personnel pour Windows (Electron + React), avec une IA **100 % locale** via **[Strata](https://github.com/Niko1221/Strata)**. Vos données restent sur votre PC, chiffrées. L'interface est en français.

## Prérequis
- Windows 10 ou 11 (64 bits).
- [Node.js](https://nodejs.org/) 22 LTS ou plus récent, et [Git](https://git-scm.com/download/win).
- [Strata](https://github.com/Niko1221/Strata) installée et ouverte, avec un modèle lancé. CLARA la trouve toute seule.
- Une carte graphique de 8 Go est conseillée pour l'IA locale. Sans elle, Strata fonctionne, mais plus lentement.

## Installer et lancer

> **Première installation ?** Suivez le guide pas à pas : **[INSTALLATION.md](INSTALLATION.md)** (outils, Strata, lancement, voix, téléphone, Telegram, Discord, dépannage, désinstallation).

En bref, si Git, Node.js et Strata sont déjà installés :
```
git clone <adresse-du-dépôt>
cd clara-genesis
npm install
npm start        # compile l'interface puis ouvre l'application
npm run dev      # mode développement (rechargement à chaud)
npm run dist     # crée l'installateur Windows dans release/
```

Avec npm 11, le binaire d'Electron n'est pas toujours téléchargé par `npm install`. Si `npm start` ne trouve pas Electron, lancez `node node_modules/electron/install.js`.

Au premier lancement, CLARA demande votre prénom et vérifie que Strata répond. Rien n'est téléchargé sans votre accord (voix, reconnaissance vocale, recherche de photos).

## Tests
```
npm run lint
npx playwright test tests/units.spec.js   # tests unitaires
npm test                                  # build + application réelle + unitaires
```

## Données et confidentialité
- Tout est stocké dans `%APPDATA%\CLARA Genesis Local\`, chiffré par Windows (DPAPI). Aucun envoi externe par défaut.
- Le mode Web, les modèles en ligne, Telegram, Discord, le compagnon mobile et les mails sont **désactivés** tant que vous ne les activez pas.
- Les clés et jetons que vous saisissez ne sont jamais renvoyés à l'interface, ni exportés.

## Sécurité
CLARA peut, si vous l'activez, lancer des commandes, manipuler des fichiers, piloter des outils MCP et ouvrir un serveur sur votre réseau local (compagnon mobile, port 8765, code PIN obligatoire). Chaque action sensible demande une confirmation de Windows. N'activez ces fonctions que sur un réseau de confiance.

Pour signaler une faille, ouvrez une demande privée (« Security advisory ») sur le dépôt plutôt qu'un ticket public.

## Licence
- **Code** : licence MIT, voir [LICENSE](LICENSE).
- **Images de CLARA** (portraits, poses, avatars, robot, icône, guide) : tous droits réservés, voir [LICENCE-IMAGES.md](LICENCE-IMAGES.md).
- **Composants tiers** : voir [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Structure
- `electron/main.cjs` : processus principal (stockage chiffré, IA, fichiers, système)
- `electron/preload.cjs` : pont sécurisé `window.clara`
- `src/bridge.js` : accès au pont (et repli pour le navigateur)
- `src/styles.css` : design system
- `src/pages/` : les pages de l'application
- `CLAUDE.md` : notes d'architecture détaillées

## Modules
| Module | Contenu |
|---|---|
| Discussion | Streaming, agents spécialisés, pièces jointes, RAG sur vos documents, mode Web (Bing/Wikipédia, désactivé par défaut), micro, lecture vocale |
| Projets | Projets, progression, notes, « Planifier avec CLARA » (génère les tâches) |
| Agents IA | 12 agents activables : Mémoire, Proactif, Recherche, Voix, Planification, Surveillance, Sécurité + 5 personas |
| Agenda / Tâches / Rappels | Notifications Windows, minuteurs |
| Fichiers | Navigateur de dossiers, analyse par CLARA, ajout aux Connaissances |
| Outils | Infos PC, processus, lanceurs d'applis, raccourcis Paramètres Windows, nettoyage %TEMP% |
| Maison & Famille | Proches + anniversaires, liste de courses, menus générés par l'IA |
| Bien-être | Hydratation, journal d'humeur, respiration guidée, rappels de pause |
| Connaissances | Mémoire à long terme, documents indexés, recherche par mots |
| Sécurité | Defender / pare-feu, code PIN, export / restauration / effacement des données |

Recherche globale : `Ctrl+K`.

## Actions de l'IA
CLARA peut créer tâches, rappels, rendez-vous, articles de courses et souvenirs depuis la discussion
(« Rappelle-moi d'appeler Paul demain à 10h »). Les actions de planification ne s'exécutent
que si votre message les demande explicitement.

## Nouveautés v1.2
- **Outils natifs** : CLARA agit via du vrai *function calling* (tâches, rappels, agenda, courses, mémoire,
  recherche documents/Web, état du PC, applications, maison connectée), avec repli automatique sur l'ancien
  système de balises pour les modèles sans outils.
- **Données chiffrées** (DPAPI Windows via `safeStorage`) dans `%APPDATA%\CLARA Genesis Local\clara-data.enc`.
- **Zone de notification + raccourci global** `Ctrl+Maj+Espace` (fenêtre « question rapide ») + démarrage avec Windows.
- **PDF, Word, Excel, images** (avec un modèle de Strata qui voit les images), capture « Analyser mon écran », coller une image.
- **Gestionnaire de modèles** (Paramètres › Modèles), **routines programmées** (Agents IA › Routines),
  notifications cliquables, rappels reportables.
- **Voix neuronale Piper**, **mot d'activation « Hey CLARA »**, **mode mains libres** avec avatar animé.
- **Home Assistant** (Maison & Famille › Maison connectée) et **calendriers iCal** Google/Outlook (Agenda).
- **Premier lancement guidé**, bannière personnalisable, résumé automatique des longues conversations.

## Nouveautés v1.5
- **Stockage séparé** : les gros volumes (discussions, documents indexés, historiques) ont chacun leur fichier chiffré
  dans `data/`, et les **sauvegardes automatiques** chiffrées se font chaque jour (7 conservées, restauration dans Sécurité).
- **Profils famille** : écran « Qui utilise CLARA ? », un avatar, un PIN, des discussions, une mémoire, des tâches et un agenda par profil.
- **Apparence** : thème sombre, clair ou « comme Windows », 6 couleurs d'accent, taille de l'interface, contraste renforcé,
  animations réduites, **visage de CLARA** (8 expressions) et **poses animées** en mode mains libres.
- **IA** : suggestions vivantes sur l'accueil, outil « discussions passées », choix automatique d'un modèle rapide.
- **Windows** : dictée partout (`Ctrl+Maj+D`), assistant presse-papiers (`Ctrl+Maj+X`), réponse affichée au fil de l'eau dans la fenêtre rapide.
- **Tableau de bord** avec graphiques, **centre de notifications** (cloche), retour d'onglet, glisser-déposer dans la discussion.

## Nouveautés v2.0
- **Rapidité et fiabilité** : préchauffage du modèle au démarrage (`keep_alive` réglable), filet anti-plantage par page
  avec journal local (`logs/erreurs.log`), pages chargées à la demande, mise à jour en direct entre fenêtres.
- **Notes** (Markdown, liens `[[Titre]]`, liens retour, étiquettes, indexation automatique dans les Connaissances).
- **Focus** (Pomodoro, tâche en cours, notifications coupées, bandeau sur toutes les pages, statistiques).
- **Habitudes** (Bien-être), **Budget** (import CSV bancaire, catégories, plafonds) et **Voyages** (bagages, itinéraire, rappels) dans Maison & Famille.
- **Documents scannés** lus par le modèle de vision local, **dossier surveillé** auto-indexé.
- **Export Word / PDF** des réponses, notes et brouillons d'e-mails.
- **Automatisations** : les routines peuvent agir (outils) et se déclencher à l'arrivée d'un fichier.
- **Studio d'images** via un serveur Stable Diffusion local (Automatic1111 / Forge avec `--api`), outil `generer_image`.
- **Compagnon mobile** (Wi-Fi local, code PIN), **synchronisation entre PC** (AES-256-GCM, phrase secrète), **Mails** (IMAP, lecture seule).

## Tests
```
npm test            # vite build + tous les tests (Playwright) : application réelle + tests unitaires
npm run test:unit   # tests unitaires seulement (rapides)
```
Les tests de bout en bout lancent l'application avec un dossier de données temporaire (`CLARA_USER_DATA`) :
les vraies données ne sont jamais touchées. Strata est simulée : la vraie n'est jamais sollicitée.

## Nouveautés v2.1
- **Versionnage Git** du projet, **installateur testé** (la suite de tests tourne aussi sur la version empaquetée).
- **Annuler** après une suppression (bandeau 7 s ou `Ctrl+Z`).
- Discussion : **modifier un message**, **régénérer une réponse**, **bibliothèque de demandes**, **modèle par agent**, **souvenirs à confirmer**.
- Compagnon mobile en **HTTPS** + **jumelage par QR code** (code à usage unique, 10 min).
- **Sauvegarde automatique sur clé USB / disque externe**, chiffrée par phrase secrète (restaurable sur un autre PC).
- **Contacts** (import vCard), **imports** Google Keep / Todoist / liste de tâches, **envoi d'événements vers Outlook / Google** (.ics).
- **Mises à jour automatiques** depuis les « releases » d'un dépôt GitHub.

## Nouveautés v2.2
- **Tâches complètes** : échéance, priorité, répétition (quotidienne, jours ouvrés, hebdo, mensuelle, annuelle), sous-tâches, notes, filtres *Aujourd'hui / Cette semaine / Toutes / Sans échéance / Terminées*. CLARA peut fixer échéance, priorité et répétition.
- **Agenda Semaine / Mois** : glisser-déposer des rendez-vous (et des échéances de tâches), double-clic sur un jour pour ajouter.
- **Projets en Kanban** (À faire / En cours / Terminé), glisser-déposer entre colonnes.
- **Profils secondaires chiffrés avec leur propre code** (AES-256-GCM, clé scrypt gardée en mémoire seulement pendant que le profil est ouvert). Le profil principal reste protégé par Windows (DPAPI) et son PIN.
- **Journal des actions de CLARA** (Agents IA › Journal) avec **Annuler**.
- **Recherche hybride** dans les documents (sens + mots-clés) et **citations exactes** : cliquer sur une source affiche le passage utilisé.
- **Discussions** : dossiers, épingles, recherche dans tous les messages (avec surlignage du message trouvé).
- **Comparatif des modèles** (Paramètres › Modèles) : vitesse, délai de première réponse, réponses côte à côte.
- **Accueil personnalisable** (masquer, déplacer, changer de colonne, bloc « Tâches du jour »), panneau **Quoi de neuf** après une mise à jour.
- **Économie d'énergie sur batterie** : le modèle est libéré de la mémoire, les vérifications de fond sont espacées.
- **Compagnon installable** sur l'écran d'accueil du téléphone (manifeste, icônes).
- Code : `App.jsx` allégé (`src/appConfig.js`, `src/hooks/useBackgroundJobs.js`), **ESLint** (`npm run lint`), **CI GitHub Actions** (`.github/workflows/ci.yml`, active une fois le projet sur GitHub).

## Nouveautés v2.3 (idées reprises de Hermes Agent, en 100 % local)
- **Savoir-faire** (Connaissances › Savoir-faire) : méthodes réutilisables. `/nom` au début d'un message pour en appliquer une (taper `/` affiche la liste) ; seuls leur nom et leur description sont dans le prompt, CLARA charge le contenu à la demande (outil `utiliser_savoir_faire`). Après une tâche en plusieurs étapes, CLARA peut **proposer** d'en garder une (à confirmer). **Apprendre** depuis un texte, un fichier, une page Web ou une discussion. **Entretien** hebdomadaire : doublons et savoir-faire inutilisés depuis 2 mois.
- **Fiche « Ce que CLARA sait de moi »** (Connaissances › Mémoire) : synthèse lisible des souvenirs, modifiable, injectée dans chaque discussion, mise à jour automatiquement chaque semaine quand de nouveaux souvenirs arrivent.
- **Objectifs** (nouvelle page) : un but sur plusieurs semaines, découpé en étapes datées (des tâches liées), points réguliers (notification + « Faire le point » avec CLARA). CLARA peut en créer (outil `creer_objectif`).
- **Références `@`** dans la discussion : joindre une note, un contact, un projet, un document, une tâche ou un objectif au message.

## Nouveautés v2.4
- **Modèles en ligne (facultatif)** : Claude (SDK officiel Anthropic, Opus 5.5 / Sonnet 5.5 / Haiku 5.5 conseillés, repli automatique en cas de refus), GPT, Gemini et Mistral (API compatibles OpenAI), avec votre clé. Les modèles `cloud:<fournisseur>:<id>` passent par le même canal que Strata : discussion, outils, routines, comparatif fonctionnent à l'identique. Les clés (clé `cloudKeys`) restent dans le processus principal, chiffrées, exclues de la synchronisation et de l'export en clair. Indicateur « En ligne » dans la barre du haut et la discussion.
- **Nouveaux modèles en ligne** : chaque semaine (désactivable), détection des nouveaux modèles chez les fournisseurs connectés, avec une notification.
- L'export JSON en clair n'inclut plus aucun secret (clés, phrases secrètes, code du compagnon).

## Nouveautés v2.5
- **Réunions et mémos vocaux** (page Réunions) : enregistrement par segments de 30 s transcrits en local (Whisper), ou import d'un fichier audio ; compte rendu (résumé, décisions, actions, questions), tâches cochées créées en un clic, note, export PDF/Word.
- **Bilan de la semaine** (Tableau de bord) : faits calculés à partir des vraies données (tâches, objectifs, habitudes, budget, Focus, réunions, semaine à venir), commentaire de CLARA, export, note ; rappel le dimanche soir.
- **Import ChatGPT / Claude** (Paramètres › Général › Importer) : le .zip d'export ou conversations.json ; discussions rangées dans un dossier dédié ; souvenirs proposés, à confirmer.
- **Actions personnalisées** (Paramètres › Connexions) : adresse de webhook + méthode + corps JSON avec `{texte}` ; outil `lancer_action` (confirmation par défaut), appel fait par le processus principal (10 s maximum).
- **Mini-CLARA flottante** (Paramètres › Windows) : bulle toujours visible (clic = question rapide, fichier déposé = analyse, clic droit = menu), position mémorisée.
- **Citations PDF** : « Voir dans le PDF » ouvre une visionneuse intégrée (pdf.js) à la page du passage, surligné ; marche aussi pour les documents déjà indexés.
- **Modèles en ligne** : « Réessayer en ligne » sous une réponse locale ; suivi des coûts (tarifs officiels Claude, tarifs saisis pour les autres) et plafond mensuel ; cadenas « discussion privée » (toujours locale) ; repli automatique sur le modèle local si le modèle en ligne échoue.
- Interface : titres en Sora (fournie hors ligne), échelle typographique, focus clavier visible ; plus aucun contenu factice (rendez-vous d'exemple, faux liens, compteur erroné, courbe réseau désormais réelle).

## Nouveautés v2.17 (HUD mains libres)

- **Informations utiles** : frise de la journée, prochain rendez-vous avec compte à rebours, tâches du jour, minuterie Focus.
- **Phases visibles** : écoute en cyan, réflexion avec balayage radar, réponse avec ondes, pause en gris. Le spectre suit la voix ; avec les voix Windows, il est simulé d'après une animation, car Windows ne donne pas accès au son.
- **Réponses** : sous-titres synchronisés et cartes (agenda, tâches, rappels) remplies avec vos données.
- **Ambiance** : allumage, profondeur, teinte selon l'heure, veille après 2 minutes sans activité.

## Nouveautés v2.34 (les poses de CLARA)
- Mode mains libres : CLARA prend la pose qui correspond à ce qu’elle fait (écoute, travail, réponse, alerte, terminé, veille), dans le même cadre. Réglage dans Paramètres › Apparence pour revenir aux portraits d’humeur.
- Discussion : quand une réponse contient un plan numéroté, un bouton crée les tâches correspondantes en un clic (sans doublon), avec « Annuler ».

## Nouveautés v2.33 (ajuster, diaporama et volume)
- Discussion : « Ajuster » sous la dernière réponse la refait plus courte, plus détaillée, plus simple, en 3 points ou reformulée, dans la même discussion.
- Discussion : un bouton transforme une réponse en diaporama PowerPoint (un titre = une diapo, les listes deviennent des points), sans repasser par l’IA.
- Discussion : pendant que vous parlez au micro, une petite onde suit votre voix.
- Paramètres › Voix : volume de la voix de CLARA (voix Windows, Piper et Chatterbox).
- Paramètres › Personnalité : langue des réponses, toujours en français ou dans la langue de votre question.

## Nouveautés v2.32 (voix et réponses à votre façon)
- Discussion : sous chaque réponse, un lecteur vocal (lire, pause, arrêter, rejouer), la vitesse 0,75× / 1× / 1,25×, la durée et une onde pendant la lecture.
- Discussion : bouton « Façon de répondre » pour choisir le mode (dialogue libre, apprentissage avec quiz, idées, pas à pas, collaboratif), le style (naturel, pédagogique, formel, créatif) et le niveau de détail (concis, standard, approfondi). Aussi dans Paramètres › Personnalité de CLARA.
- Pendant le travail, une barre d’avancement sous les étapes ; à la fin, « Terminé en 12 s · 3 étapes », avec les étapes à déplier.
- Écran vide de la Discussion : conseils pour obtenir de bonnes réponses.

## Nouveautés v2.30 (moteur Strata)
- **Paramètres › Modèles** : état de [Strata](https://github.com/Niko1221/Strata), modèle lancé et modèles téléchargés. C'est Strata qui choisit et télécharge les modèles.
- Strata doit tourner sur ce PC. Si elle est fermée ou sans modèle, CLARA le dit et propose de l'ouvrir. Depuis la 2.31, Ollama n'est plus utilisé.

## Nouveautés v2.29 (demandez, elle le fait)
- **Par écrit ou à la voix** : lancer, mettre en pause ou arrêter un Focus, cocher une habitude, noter un verre d'eau ou une dépense. Chaque action s'annule dans le journal.
- **Mails** : CLARA lit un mail entier et ouvre un brouillon de réponse dans votre messagerie. Elle n'envoie rien.
- **Outils externes (serveurs MCP)** : un seul accord pour tout le plan. Suppressions, code et navigateur restent confirmés un par un, comme toute étape après la lecture d'un mail ou d'une page Web.
- **Aide** : bouton « ? » (ou F1) sur chaque page, recherche dans le guide, réponses à « comment je fais pour… ».
- **Pages vides** : exemples à essayer dans Routines, Veille, Connaissances et Papiers.
- **PC sans carte graphique** : affichage allégé automatique.

## Nouveautés v2.27 (HUD circuit)

- **Mains libres** : sol en pistes de circuit lumineuses, cartes en fibre de carbone.
- **Tâches et tableau** : la tâche cochée file vers « Terminées », la carte du tableau se pose dans sa colonne.
- **Discussion** : les mots de la réponse arrivent en orange.

## Nouveautés v2.26 (mouvements)

- **Menu, discussion, projets** : le cadre du menu glisse d’une page à l’autre, la question envoyée rejoint la conversation, la carte d’un projet s’agrandit en page.
- **Réglage** : aucun de ces mouvements si les animations sont réduites ou en économie de batterie.
- **Correction** : un nouveau projet reçoit de nouveau une couleur par défaut.

## Nouveautés v2.25 (petit robot)

- **Petit robot** : il passe de temps en temps raconter une blague (115 blagues locales, sans IA ni Internet), avec des animations selon le thème. Échap le renvoie.
- **Réglage** : Paramètres › Apparence, de « Jamais » à « Souvent ». Il se tait pendant le mode Focus, un enregistrement ou la frappe, et reste immobile si les animations sont réduites.

## Nouveautés v2.24 (accueil centré sur la journée)
- Accueil : prochain rendez-vous avec compte à rebours, frise de la journée et tâches à cocher ; l’état du PC passe sous la bannière.
- Raccourcis : les 8 plus utilisés, les 20 en un clic.
- Menu : icônes grises, orange réservé à la page ouverte. Messages en bas à droite.

## Nouveautés v2.23 (dix écrans redessinés)
- Discussion : pendant la réflexion, un réticule animé et les étapes en direct. Sous la réponse, les actions faites, chacune avec « Annuler ».
- Discussion : quatre suggestions tirées de votre agenda, de vos tâches et de vos objectifs.
- Agenda : une seule barre de boutons ; la semaine entière s’affiche dès l’ouverture.
- Tableau de bord : anneaux, trois chiffres clés et les 7 derniers jours en un coup d’œil.
- Projets et Objectifs : anneau de progression, prochaine étape, échéance et frise des étapes.
- Notes : la mise en forme se voit pendant l’écriture ; étiquettes colorées ; barre d’outils et Ctrl+Z.
- Contacts : fiche complète avec appel, mail et anniversaire. Rappels : compte à rebours et frise de la journée.
- Bien-être : visages dessinés, verres qui se remplissent, courbe d’humeur.
- Menu : groupes repliables et favoris en tête (l’étoile au survol).
- Messages en haut de la fenêtre ; listes, cases et calendriers au style de CLARA.
- 2.23.1 : thème clair plus lisible, navigation au clavier, « Annuler » sur plus de suppressions, contrôles annoncés par les lecteurs d’écran, relais plus fiable vers le modèle local.

## Nouveautés v2.22 (intelligence)
- Agenda et tâches : CLARA sait maintenant cocher, reporter, déplacer, renommer et supprimer, au lieu d’ajouter un doublon. Tout s’annule dans le journal des actions.
- Calculs et dates exacts : pourcentages, crédits, écarts entre deux dates et créneaux libres sont calculés par l’application, plus « de tête ».
- Réflexion approfondie : à activer dans Paramètres › Général (plus lente, plus précise).
- Relecture : si elle annonce une action ou un calcul sans l’avoir fait, elle se corrige avant de répondre.
- Mémoire : les souvenirs utiles à la question passent devant ; allergies et santé ne sont jamais oubliées.
- Documents longs : les passages utiles sont retrouvés au lieu d’être coupés ou refusés.
- Agents : méthodes de travail complètes, choix automatique du bon spécialiste, et ils connaissent votre contexte quand CLARA leur confie un travail.
- File de nuit : chaque travail est relu et corrigé avant de vous être remis.
- Recherche Web : trois pages lues et recoupées au lieu d’une.

## Nouveautés v2.21 (pages rangées)
- Tâches : quand tout est coché, un écran « Journée terminée » montre les tâches de demain.
- Onglets : toujours une seule ligne ; ceux qui ne tiennent pas sont dans le menu « Plus ».
- Accueil : tuiles sur deux rangées, les 12 agents en pastilles et des suggestions plus larges.
- Focus : le minuteur devient un grand viseur gradué.
- Salle de contrôle : les agents entourent l’emblème et s’allument quand ils travaillent.
- Réunions, Veille, Mails et Rappels : mise en page reprise, même largeur sur toutes les pages.
- Connaissances, Intégrations, Loisirs, Atelier et Proches : une illustration et un bouton pour commencer.
- Sécurité : tout l’état de protection visible d’un coup d’œil.

## Nouveautés v2.20 (agenda et messages)

- **Agenda** : une couleur par type (travail, santé, famille, loisirs, démarches, autre). Le type est deviné d'après le titre et se change dans la vue Liste. Une ligne indique l'heure actuelle et les heures passées sont estompées.
- **Messages dans CLARA** : trois au plus, empilés, 7 secondes chacun, en pause sous la souris. Quand CLARA est au premier plan, ils remplacent les notifications Windows, sauf pour les rappels.
- **HUD** : les suggestions reviennent 6 secondes après une réponse. L'échange s'efface après 30 secondes sans souris ni clavier et reste dans la Discussion.
- **Mise en page** : Paramètres sur deux colonnes, Tâches sur toute la largeur, accueil adapté aux petits écrans, zone de saisie qui grandit avec le texte.

## Nouveautés v2.19 (ambiances et finitions)

- **Ambiances** (Paramètres › Apparence) : Genesis, Orbite, Aurore ou Graphite. Elles changent le fond, les cartes et les lueurs, en thème sombre comme en thème clair, et se combinent avec la couleur d'accent.
- **Menu repliable** : bouton en bas du menu ou `Ctrl+B`.
- **Discussion** : tableaux, listes et blocs de code mis en forme, avec un bouton Copier.
- **Tableau de bord** : chaque graphique compare les 7 derniers jours aux 7 précédents.
- **HUD Cockpit** : suggestions à dire ou à toucher. **Tâches** : petite animation quand vous cochez.

## Nouveautés v2.18 (HUD et pages)

- **HUD** : agenda plus lisible, courbes sur 5 minutes, rendez-vous sur le réticule, planète éclairée selon l'heure réelle.
- **Météo du HUD** (Paramètres › Apparence, éteinte par défaut) : choisissez une ville. Sa position arrondie est envoyée à Open-Meteo toutes les 30 minutes, seulement quand le HUD est ouvert.
- **Pages** : transitions douces, et un bouton pour commencer quand une page est vide. Les animations sont coupées sur batterie.

## Nouveautés v2.16 (Discord, démarches, énergie, loisirs)

- **Discord** (Intégrations › Discord) : choisissez un serveur et ses salons. CLARA répond quand on la mentionne, transforme les messages d'un salon en notes et publie le briefing du matin et les alertes dans un salon d'annonces. Commandes `/clara`, `/tache`, `/taches`, `/agenda`, `/rappel`, `/note`, `/courses`, `/meteo`. Seuls les comptes reliés sont écoutés. Le salon de notes demande l'option « Message Content Intent » dans le portail développeur de Discord.
- **Papiers** : démarches (étapes datées, délais indicatifs à vérifier sur service-public.fr), courriers (Word ou PDF, rien n'est envoyé), colis repérés dans les mails en lecture seule.
- **Énergie** (Maison & Famille) : relevés de compteurs, coût des appareils, capteurs d'énergie de Home Assistant.
- **Outils** : espaces de travail (programmes et fenêtres) ; historique du presse-papiers, éteint par défaut. Ce qui ressemble à un mot de passe, un jeton ou une carte bancaire n'est pas gardé, mais cette détection peut se tromper.
- **Photos** : doublons, photos floues et albums. Les photos vont à la Corbeille après confirmation ; le dernier rangement s'annule.
- **Loisirs** : jeu de rôle (dés, fiche de personnage, voix, illustrations du Studio) et médiathèque.

## Nouveautés v2.15 (maison, atelier, contrôle du PC)
- **Santé** (Maison & Famille) : traitements (heures, dose, pour qui, fin), prises « pris / sauté » (le stock baisse seulement si pris), jours de boîte restants, observance sur 7 jours, carnet de vaccination ; rappels Windows à l'heure de prise, alertes de stock et de vaccins. Outil `noter_prise`. Aide-mémoire seulement, aucun avis médical.
- **Inventaire** : photo → objet reconnu par le modèle de vision local (nom, catégorie, marque, valeur estimée), pièce, date d'achat, garantie, n° de série, facture liée à un document des Papiers ; total par pièce ; export tableur (CSV) et PDF pour l'assurance ; garanties qui se terminent signalées.
- **Voiture** : carnet (pleins, entretiens, réparations), consommation L/100 km, dépenses sur 12 mois, échéances contrôle technique / assurance / entretien (date ou kilométrage) rappelées.
- **Plantes** : reconnaissance par photo, fréquence d'arrosage été / hiver modifiable, rappel du jour.
- **Mémoires de famille** : enregistrement (Whisper local) → récit fidèle mis en forme → livre de famille PDF regroupé par conteur.
- **Atelier** (nouvelle page) :
  - *Écriture* : plan proposé à partir d'une idée, chapitres, plan et personnages, aide de l'IA (continuer, réécrire la sélection, relecture d'éditeur, cohérence), export Word ;
  - *Livre audio* : EPUB / PDF / Word / texte → un MP3 par chapitre (voix Piper locale, encodeur MP3 intégré), dossier choisi par l'utilisateur ;
  - *Traduction* : Word / PDF / texte → Word traduit, titres, listes et tableaux gardés ;
  - *Diaporama* : note ou document → plan modifiable → PowerPoint (.pptx) avec notes de l'orateur.
- **Aide aux devoirs** (Révision) : photo de l'exercice ou énoncé écrit → tuteur qui explique et questionne sans jamais donner la réponse (garde-fou si la réponse lui échappe) ; disponible sur un profil enfant.
- **Contrôle du PC** (outil `controler_pc`) : volume, muet, lecture / pause, piste suivante, luminosité, réduire ou fermer un programme, tout réduire, verrouiller ; veille, extinction, redémarrage (60 s, annulable) et fermeture forcée demandent une confirmation à l'écran et sont refusés à distance. Désactivable par le réglage `pcControl: false`.
- **Recherche de fichiers par description** (Fichiers, outil `chercher_fichier`) : index des dossiers autorisés (nom, dossier, début du contenu), seuls les fichiers modifiés sont relus ; ouverture limitée aux documents, images et médias.

## Nouveautés v2.14 (anti-arnaque, santé du PC, file de nuit, sous-titres)
- **Anti-arnaque** (Sécurité, outil `verifier_arnaque`, bouton « Arnaque ? » dans Mails) : indices (urgence, blocage, petits frais, codes, cartes prépayées, faux conseiller, lien raccourci, domaine qui imite une marque) + avis du modèle local ; le verdict garde toujours le plus prudent. Aucun lien n'est ouvert.
- **Santé du PC** (Sécurité) : SMART des disques (usure, température si disponible), espace, Windows Update (recherche à la demande), redémarrage en attente, périphériques en erreur, programmes au démarrage. Lecture seule.
- **Déclencheurs de routines** : mail reçu (expéditeur / mots de l'objet), PC inactif N min, lecteur USB branché, batterie / secteur, N min avant un rendez-vous, file de nuit.
- **File de nuit** (Agents IA) : travaux longs exécutés entre 1 h et 6 h (réglable) si le PC est inactif depuis 15 min et sur secteur ; CLARA empêche la mise en veille pendant le travail ; notification au réveil. Outil `ajouter_file_nuit`.
- **Outil `planifier_taches`** : planification depuis la discussion, annulable en bloc dans le journal.
- **Réponse vocale** Telegram / Discord : voix Piper → OGG Opus (bulle vocale Telegram, fichier sur Discord). Réglage dans Intégrations.
- **Budget › Abonnements et dépenses récurrentes** : prélèvements repérés dans les relevés (au moins 2 mois, montant stable), rapprochés des abonnements trouvés dans les mails ; coût mensuel et annuel.
- **Frigo → menus** (Famille › Menus) : photo analysée par le modèle de vision local, recettes, ajout au menu et manquants aux courses.
- **Formulaires PDF** (Papiers) : champs AcroForm lus et remplis par `pdf-lib` ; CLARA ne propose que ce qu'elle sait (fiche, mémoire, proches, papiers) ; une copie est enregistrée, l'original n'est jamais modifié.
- **Coach de langue** (Révision) : conversation écrite ou à voix haute (Whisper local), corrections en français, vocabulaire vers les fiches de révision.
- **Sous-titres en direct** (Réunions) : fenêtre toujours au premier plan, son du PC (capture loopback, réservée à cette fenêtre) ou micro, traduction en français si besoin.
- **Carte de la mémoire** (Connaissances › Carte) : graphe proches / contacts / projets / objectifs / documents / notes / souvenirs ; un souvenir se corrige ou s'oublie d'un clic.

## Nouveautés v2.13 (messageries, veille, agenda intelligent, profil enfant)
- **Telegram enrichi** : vocaux transcrits localement (Whisper, avec votre accord vocal), photos et fichiers (20 Mo max, rangés dans `inbox/` du dossier de données). Avec une légende, CLARA répond à la demande ; sans légende, une facture ou un courrier est analysé et rangé dans Papiers (avec rappel), un autre document est indexé dans Connaissances.
- **Discord** (Intégrations) : bot personnel en messages privés uniquement, jumelage par code, `!oublier` pour délier ; notifications relayées comme Telegram. Les mêmes refus s'appliquent à distance (commandes, fichiers, MCP sensibles).
- **Salle de contrôle** : arbre des tâches en cours (discussion, sous-agents, routines) avec leurs outils, bouton Arrêter par tâche et « Tout arrêter ».
- **Veille** : sujets (recherche Web) ou pages à surveiller, une fois par jour à l'heure choisie ; seul le nouveau est résumé. Nécessite le mode Web.
- **Banc d'essai** (Agents IA) : 4 tâches (résumé, rédaction, extraction JSON, calcul), notes automatiques ou relues par le modèle principal, vitesse ; attribution du meilleur modèle à un agent ou comme modèle rapide.
- **Partage** (Agents IA) : fichier `.clara.json` avec seulement les fiches (nom, consignes, méthodes) ; à l'import, tout arrive « proposé », avec les droits par défaut.
- **Agenda intelligent** : « Planifier mes tâches » (heures de travail, pause déjeuner, jours ouvrés ; échéances puis priorité). Les blocs ⏱ en conflit avec un nouveau rendez-vous sont replacés automatiquement (désactivable).
- **Mails** : filtres Sans les pubs / Importants / Tout, étiquette par expéditeur, résumé du matin en notification, **Abonnements** repérés dans les factures (modèle local), coût mensuel, rappel 2 jours avant le renouvellement. Rien n'est envoyé ni déplacé.
- **Profil enfant** (Famille › Profils enfants, depuis le profil principal) : discussion, agenda, tâches, notes, focus et révisions seulement ; pas d'Internet, de fichiers ni de commandes ; plages horaires ; consignes adaptées à l'âge ; résumé de la semaine avec sujets sensibles signalés.

## Nouveautés v2.12 (agents créés par CLARA)
- **Création par CLARA** : outil `creer_agent` (nom, description, consignes, exemples, équipe, recherche Web). L'agent arrive « proposé » : boutons Valider / Refuser sous la réponse ou dans Agents IA › Mes agents. CLARA peut faire rédiger ou relire la fiche par un autre agent (`deleguer`) avant de la proposer.
- **Création manuelle** (Agents IA › Mes agents) : besoin en une phrase → « CLARA le rédige », ou formulaire libre.
- **Utilisation** : choix dans la discussion, délégation par CLARA, modèle propre (sélecteur sur la carte).
- **Équipes** : un agent avec une équipe (5 agents max) peut leur confier des sous-tâches ; un seul niveau, pas de boucle.
- **Évolution** : outil `ameliorer_agent` (nouvelle version proposée, à valider) ; modification manuelle = nouvelle version ; retour à la version précédente (5 gardées).
- **Droits** : Recherche Web, Fichiers, Commandes, Outils MCP par agent. CLARA ne peut proposer que la recherche Web ; le reste, vous seul l'accordez (et les réglages d'Intégrations et confirmations s'appliquent toujours). Un agent créé ne peut ni créer ni modifier d'agents. 20 agents au plus.

## Nouveautés v2.11 (intégrations)
Nouvelle page **Intégrations** (menu Système). Tout y est désactivé par défaut.
- **Serveurs MCP** (Model Context Protocol, transport stdio) : n'importe quel serveur (commande + arguments + variables d'environnement chiffrées). Modèles prêts : Navigateur (`@playwright/mcp`), Fichiers, Mémoire, Réflexion. Leurs outils apparaissent dans la discussion, les routines et les sous-agents (`mcp_<serveur>_<outil>`). Option « Demander mon accord avant chaque utilisation » (par défaut).
- **Telegram** : bot personnel (@BotFather), jeton chiffré sur le PC, interrogation par « long polling » (aucun port ouvert), jumelage par code à 6 chiffres valable 10 min, `/oublier` pour délier. Option : recevoir aussi les notifications.
- **Commandes PowerShell** : fenêtre de confirmation Windows posée par le processus principal pour chaque commande, sortie limitée, arrêt après 2 min, journal.
- **Fichiers** : seulement dans les dossiers autorisés ; lire / lister / chercher immédiat ; écrire, déplacer, copier, supprimer (Corbeille) après confirmation.
- **Sous-agents** : outil `deleguer` vers les agents spécialisés actifs (avec leur modèle) ; un sous-agent ne délègue pas à son tour.
- **Sécurité** : depuis Telegram, le compagnon mobile ou une routine, CLARA refuse commandes, écritures de fichiers et outils MCP soumis à accord.

## Nouveautés v2.10 (CLARA s'occupe du quotidien)
- **« Qu'est-ce que je vois ? »** (`Ctrl+Maj+E`, réglable) : capture de l'écran sous la souris, puis explication simple par un modèle de vision local.
- **Papiers** (menu Vie) : factures, contrats, avis d'impôt (PDF ou photo, lue par OCR) → type, émetteur, montant, échéance ; rappel automatique N jours avant (30 par défaut).
- **Mails** : brouillon de réponse modifiable, ton cordial / formel / bref, intention en une phrase, signature et style dans les réglages mail. Toujours aucun envoi automatique.
- **Journal du soir** (Bien-être) : 2 minutes de dictée → résumé, humeur, point positif, tâches proposées pour demain.
- **Révision** (Organisation) : cartes question/réponse générées depuis une note, un document ou un texte ; répétition espacée (boîtes de Leitner : 1, 3, 7, 14, 30, 60 jours).
- **Lecture à voix haute** des notes et documents, par passages, avec reprise.
- **Réunions** : langue parlée au choix (ou détection) et sous-titres traduits toutes les ~12 s.
- **Entretien** (Outils) : alerte disque presque plein (au plus une par jour), rangement des Téléchargements par catégories (Factures, Documents, Images…), annulable ; doublons (même contenu) à la Corbeille. Seuls les fichiers directement dans Téléchargements et vieux de plus d'une heure sont touchés.
- **Scénarios vocaux** (Agents IA › Routines, déclencheur « Phrase dite à CLARA ») : modèle « Bonne nuit » (lumières, réveil, résumé de demain).
- **Photos** (menu Vie) : index local des dossiers choisis avec le modèle CLIP (environ 150 Mo, téléchargé seulement après accord), recherche par description.

## Nouveautés v2.9 (retrouver, être prévenu, rester à jour)
- **Recherche partout** : outil `rechercher_partout` (« CLARA, retrouve… ») dans notes, réunions (compte rendu et transcription), tâches, agenda, rappels, projets, objectifs, documents, mémoire, contacts, proches, discussions et 40 derniers mails ; fonctionne aussi dans le HUD mains libres. Ctrl+K utilise la même recherche, avec extrait.
- **Alertes sur le téléphone** (compagnon mobile, bouton « M'alerter sur ce téléphone ») : rappels à l'heure, rendez-vous 10 min avant ; programmées dans la page, sans service de notification externe, tant que la page reste ouverte.
- **Mini-CLARA vivante** : la bulle passe en « réflexion » pendant une réponse, « écoute » en mode mains libres, « vigilante » ou « joyeuse » selon les notifications.
- **Mises à jour** : notification de nouvelle version, taille annoncée, téléchargement seulement après clic ; jeton de dépôt privé gardé dans le processus principal (jamais synchronisé ni exporté).
- **Publication** : `npm run release` (voir plus bas).
- **Sécurité** : l'interface ne peut plus lire ni modifier les secrets (clés en ligne, code et certificats du compagnon, mots de passe mail, synchro, clé USB, jeton de mise à jour).
- **CI GitHub** : lint, compilation et tests à chaque envoi sur `main`.

## Nouveautés v2.8 (HUD partout, démarrage)
- **Mot d'éveil → HUD** : dire « CLARA » ouvre le mode mains libres en HUD avec la question déjà posée (Réglages › Voix, interrupteur « Ouvrir le HUD mains libres »).
- **Briefing vocal du matin** (Réglages › Apparence) : à la première ouverture du HUD de la journée, CLARA résume agenda, tâches et rappels.
- **Actions de la bannière** au choix (Réglages › Apparence) parmi 14 : Comprendre, Assister, Anticiper, Évoluer, Ma journée, Note, Focus, Tâches, Agenda, Rappels, Objectifs, Mails, Courses, Une idée.
- **Charte 2.0** sur le compagnon mobile (carte d'état, humeur selon l'heure, navigation hexagonale), la fenêtre rapide, la pastille de dictée, l'écran des profils et « Quoi de neuf ».
- **Accessibilité** : HUD au clavier (flèches, Début, Fin, focus visible), annonces pour lecteurs d'écran, contraste renforcé plus marqué.
- **Démarrage plus rapide** : discussion, agenda, tâches, famille, recherche et HUD chargés à la demande (fichier principal 494 → 403 Ko).

## Nouveautés v2.7 (charte « UI Design System 2.0 »)
- **Bannière d'accueil** refaite d'après le plan de référence : salutation, 4 actions, zone de question intégrée (joindre, Web, réflexion, micro), état « Sécurisé · Local · Privé », panneau « Ce PC » (processeur, mémoire, disque), activité réseau et citation.
- **16 humeurs de CLARA** (Confiante, Bienveillante, Analytique, Curieuse, Enthousiaste, Sérieuse, Apaisée, Complice, Inspirée, Attentive, Réconfortante, Déterminée, Surprise, Réfléchie, Vigilante, Joyeuse), au choix dans Réglages › Apparence, et choisies automatiquement selon le contexte.
- **Mode mains libres en HUD** : identité + onde vocale, état système (Optimal, Info, Attention, Alerte), réticule et boussole animés par la voix, horloge, réseau, télémétrie, actions hexagonales. Variantes α Cockpit, β Opérationnel (navigation latérale), γ Minimal. Échap pour quitter.
- **Palette 2.0** (primaire #FF7A00, secondaire #FFB347, accent cyan #00D1FF, fond #0B0B0F, surface #111827) et **polices** Montserrat (texte) + Michroma (équivalent libre d'Eurostile Extended, rubriques et HUD), toutes deux hors ligne.

## Nouveautés v2.6 (fiabilité)
- **Electron 45** (au lieu de 33, qui n'avait plus de correctifs de sécurité). Les données existantes, chiffrées avec l'ancienne version, s'ouvrent normalement (vérifié sur une copie).
- **Sauvegardes vérifiées** : chaque sauvegarde locale est relue et déchiffrée aussitôt écrite ; vérification complète chaque mois (ou « Vérifier les sauvegardes » dans Sécurité) ; la copie sur clé USB est relue aussi ; rappel hebdomadaire si aucune copie hors du PC depuis 30 jours.
- **Code de secours** des profils chiffrés (coffre v2 : clé de données aléatoire enveloppée par le PIN et par le code de secours) ; « Code oublié ? » sur l'écran de déverrouillage ; les anciens coffres peuvent recevoir un code de secours sans rechiffrement.
- **Gros volumes** : `meetings` et `notes` dans des fichiers séparés ; test de charge `CLARA_PERF=1 npx playwright test tests/perf.spec.js` (1 000 discussions, 200 documents, 5 000 tâches) : tous les écrans en moins de 0,4 s, liste des tâches affichée par paquets de 150.

## Installateur, publication, signature
```
npm run dist                 # → release/CLARA-Genesis-Local-Setup-<version>.exe
node scripts/make-icon.cjs   # régénère l'icône depuis l'emblème
```
- **Tester la version empaquetée** (sans l'installer) :
  `$env:CLARA_EXE = "release\win-unpacked\CLARA-Genesis-Local.exe"; npx playwright test tests/app.spec.js`
- **Publier une mise à jour** : augmenter `version` dans `package.json` et ajouter l'entrée dans `src/changelog.js`, valider et pousser (`git push`), puis
  `npm run release` (ou `npm run release -- --dry` pour vérifier sans rien publier). Le script utilise le dépôt `origin` et la session `gh auth login` :
  il refuse de publier si des modifications ne sont pas validées ou poussées, ou si la version existe déjà ; il envoie l'installateur, `latest.yml` et les notes du changelog.
  Dans CLARA : Paramètres › Windows › Mises à jour (propriétaire, dépôt et, pour un dépôt privé, un jeton GitHub en lecture seule).
- **Signer l'installateur** (supprime l'alerte SmartScreen) : avec un certificat de signature de code,
  définir `CSC_LINK` (chemin du .pfx) et `CSC_KEY_PASSWORD` avant `npm run dist` ; electron-builder signe automatiquement.
- Sous Windows sans droits administrateur, electron-builder peut échouer à extraire `winCodeSign` (liens symboliques macOS) :
  l'extraire une fois avec `node_modules\7zip-bin\win\x64\7za.exe x <archive>.7z -o%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0`.

## Voix
- Écoute : Whisper (transformers.js, WASM) exécuté localement. Le modèle est téléchargé une seule
  fois depuis Hugging Face après votre accord, puis tout fonctionne hors ligne.
- Parole : voix françaises installées sur Windows, voix neuronales **Piper** (légères), ou voix expressive **Chatterbox** (Resemble AI, MIT).
- **Chatterbox** (Paramètres › Voix) : installé à la demande (~7 Go : PyTorch CUDA 12.8 ou CPU, dépendances, modèle multilingue) dans `%APPDATA%\CLARA Genesis Local\chatterbox` avec le Python 3.10–3.13 du PC. Un serveur local (127.0.0.1 + jeton) est lancé au premier usage. Réglages : expressivité, rythme, voix de référence (un enregistrement que l'on a le droit d'utiliser). En cas d'échec, CLARA retombe sur la voix Windows. Le projet Chatterbox n'est plus maintenu depuis août 2026 (code libre archivé).

## Note installation (npm 11 / Node 26)
npm 11 bloque le script d'installation d'Electron. Si `electron.exe` manque :
lancer `node install.js` dans `node_modules/electron`, ou extraire le zip
du cache `%LOCALAPPDATA%\electron\Cache` dans `node_modules/electron/dist`
et créer `node_modules/electron/path.txt` contenant `electron.exe`.
