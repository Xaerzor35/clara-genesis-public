// Nouveautés par version, affichées une fois après chaque mise à jour (« Quoi de neuf »).
export const APP_VERSION = '2.34.0';

export const CHANGELOG = [
  {
    version: '2.34.0', date: '2026-12', title: 'Les poses de CLARA',
    items: [
      'Mode mains libres : CLARA prend la pose qui correspond à ce qu’elle fait (écoute, travail, réponse, alerte, terminé, veille), dans le même cadre. Réglage dans Paramètres › Apparence pour revenir aux portraits d’humeur.',
      'Discussion : quand une réponse contient un plan numéroté, un bouton crée les tâches correspondantes en un clic (sans doublon), avec « Annuler ».',
    ],
  },
  {
    version: '2.33.0', date: '2026-12', title: 'Ajuster, diaporama et volume',
    items: [
      'Discussion : « Ajuster » sous la dernière réponse la refait plus courte, plus détaillée, plus simple, en 3 points ou reformulée, dans la même discussion.',
      'Discussion : un bouton transforme une réponse en diaporama PowerPoint (un titre = une diapo, les listes deviennent des points), sans repasser par l’IA.',
      'Discussion : pendant que vous parlez au micro, une petite onde suit votre voix.',
      'Paramètres › Voix : volume de la voix de CLARA (voix Windows, Piper et Chatterbox).',
      'Paramètres › Personnalité : langue des réponses, toujours en français ou dans la langue de votre question.',
    ],
  },
  {
    version: '2.32.0', date: '2026-12', title: 'Voix et réponses à votre façon',
    items: [
      'Discussion : sous chaque réponse, un lecteur vocal (lire, pause, arrêter, rejouer), la vitesse 0,75× / 1× / 1,25×, la durée et une onde pendant la lecture.',
      'Discussion : bouton « Façon de répondre » pour choisir le mode (dialogue libre, apprentissage avec quiz, idées, pas à pas, collaboratif), le style (naturel, pédagogique, formel, créatif) et le niveau de détail (concis, standard, approfondi). Aussi dans Paramètres › Personnalité de CLARA.',
      'Pendant le travail, une barre d’avancement sous les étapes ; à la fin, « Terminé en 12 s · 3 étapes », avec les étapes à déplier.',
      'Écran vide de la Discussion : conseils pour obtenir de bonnes réponses.',
    ],
  },
  {
    version: '2.31.4', date: '2026-12', title: 'Correctif de sécurité',
    items: [
      'Lecture de pages : une adresse de ce PC ou du réseau local écrite autrement (en IPv6) est maintenant refusée elle aussi.',
      'Code plus simple autour de Strata, des sauvegardes et de la synchronisation, sans changement pour vous.',
    ],
  },
  {
    version: '2.31.3', date: '2026-12', title: 'Vos données mieux protégées',
    items: [
      'Fichier de données abîmé : CLARA garde une copie, vous prévient et suspend les sauvegardes automatiques pour ne pas remplacer les bonnes.',
      'Importer une sauvegarde ou restaurer depuis une clé USB garde vos clés et codes (Telegram, compagnon, modèles en ligne). Une copie de sécurité est faite avant.',
      'Synchronisation entre PC : une copie est faite avant de prendre la version de l’autre PC, et vos changements non envoyés ne sont plus oubliés au redémarrage.',
      'Quitter la discussion pendant une réponse : la réponse reçue est gardée, sans sablier sans fin.',
      'Commande PowerShell trop longue pour être montrée en entier : refusée. Lecture de pages : les adresses de ce PC et du réseau local sont refusées, et une adresse chargée de données demande votre accord.',
      'CLARA ne dit plus « c’est fait » quand une application n’a pas pu s’ouvrir ou quand l’action reçue était incomplète.',
    ],
  },
  {
    version: '2.31.2', date: '2026-12', title: 'Des réponses plus rapides',
    items: [
      'Question simple juste après l’ouverture de CLARA : réponse environ trois fois plus rapide avec Strata.',
      'Après une image ou une question simple, CLARA prépare la suite pendant que vous lisez : l’action suivante attend beaucoup moins.',
    ],
  },
  {
    version: '2.31.1', date: '2026-12', title: 'CLARA plus légère',
    items: [
      'Les jauges de l’accueil et du HUD ne lancent plus de programmes Windows en arrière-plan toutes les 3 secondes : moins de processeur utilisé, surtout sur un petit PC.',
    ],
  },
  {
    version: '2.31.0', date: '2026-12', title: 'Strata seule, plus simple',
    items: [
      'CLARA n’utilise plus Ollama : Strata suffit. Votre réglage passe à Strata tout seul.',
      'Paramètres › Modèles : une seule carte dit si Strata est prête, et quel modèle elle a lancé.',
      'Strata fermée ou sans modèle : CLARA le dit et propose de l’ouvrir.',
      'Documents, fichiers et souvenirs : la recherche se fait par mots, sans modèle à installer.',
      'Discussion privée : toujours avec Strata, même si votre modèle principal est en ligne.',
      'Images : avec Strata, la réponse arrive environ trois fois plus vite, et CLARA ne dit plus qu’elle ne voit pas l’image.',
    ],
  },
  {
    version: '2.30.3', date: '2026-12', title: 'Strata répond plus vite',
    items: [
      'CLARA prépare Strata dès l’ouverture : la réponse commence en quelques secondes au lieu de 30 ou plus.',
      'Dans une même discussion, Strata ne relit plus tout à chaque message.',
      'Avec Strata, la réflexion approfondie ne démarre que si vous l’activez.',
      'Un outil annoncé « indisponible » sans avoir été essayé : CLARA recommence d’elle-même.',
    ],
  },
  {
    version: '2.30.2', date: '2026-12', title: 'Jauges plus lisibles',
    items: [
      'État système : le chiffre est centré dans l’anneau, le nom est placé dessous.',
    ],
  },
  {
    version: '2.30.1', date: '2026-12', title: 'Strata trouvée toute seule',
    items: [
      'CLARA trouve l’application Strata sans adresse ni clé à saisir.',
      'Les modèles téléchargés dans Strata apparaissent dans « Modèles installés ».',
      'La carte graphique est libérée d’Ollama avant chaque demande à Strata.',
    ],
  },
  {
    version: '2.30.0', date: '2026-12', title: 'Le moteur Strata',
    items: [
      'Paramètres › Modèles › Moteur : choisissez Ollama ou Strata.',
      'Avec Strata, c’est elle qui choisit parmi les modèles téléchargés chez elle ; CLARA affiche lequel.',
      'Strata arrêtée ? Ollama répond à sa place, et CLARA vous le dit.',
    ],
  },
  {
    version: '2.29.0', date: '2026-12', title: 'Demandez, elle le fait',
    items: [
      'Par écrit ou à la voix : lancez un Focus, cochez une habitude, notez un verre d’eau ou une dépense.',
      'Mails : CLARA lit un mail entier et ouvre un brouillon de réponse dans votre messagerie. Vous l’envoyez vous-même.',
      'Outils externes (ArtCraft…) : un seul accord pour tout le plan. Les suppressions restent demandées une par une.',
      'Bouton « ? » en haut de chaque page (ou F1) : l’aide de la page et une recherche dans tout le guide.',
      'Demandez « comment je fais pour… » : CLARA répond avec les étapes du guide.',
      'Routines, Veille, Connaissances et Papiers : des exemples à essayer quand la page est vide.',
      'PC sans carte graphique : affichage allégé automatique, le mode mains libres ne se fige plus.',
    ],
  },
  {
    version: '2.28.1', date: '2026-12', title: 'Le tutoriel proposé à tous',
    items: [
      'Après la mise à jour, CLARA propose le tutoriel une fois, même si vous l’utilisiez déjà.',
    ],
  },
  {
    version: '2.28.0', date: '2026-12', title: 'Le guide complet, livré avec CLARA',
    items: [
      'Installation : le guide illustré (PDF, 55 pages) est copié dans Documents › CLARA Genesis.',
      'Premier lancement : CLARA propose de voir le tutoriel avant de commencer, par Oui ou Non.',
      'Le guide se rouvre à tout moment avec « Tutoriel », en bas des pages.',
    ],
  },
  {
    version: '2.27.0', date: '2026-12', title: 'Un HUD façon circuit',
    items: [
      'Mains libres : le sol du HUD est fait de pistes de circuit lumineuses, à la couleur de l’état de CLARA.',
      'Mains libres : les cartes ont un fond en fibre de carbone et une bande hachurée orange.',
      'Tâches : une tâche cochée file vers « Terminées » ; les autres comblent le vide.',
      'Tableau des tâches : la carte se soulève et se pose dans sa nouvelle colonne.',
      'Discussion : les mots de la réponse arrivent en orange, puis prennent leur couleur.',
      'Ces mouvements s’arrêtent avec « Réduire les animations » ou en économie de batterie.',
    ],
  },
  {
    version: '2.26.0', date: '2026-12', title: 'Des mouvements plus naturels',
    items: [
      'Menu : le cadre orange glisse d’une page à l’autre.',
      'Discussion : votre question part du champ de saisie et rejoint la conversation.',
      'Projets : la carte s’agrandit pour devenir la page du projet, puis se referme. La liste retrouve sa position.',
      'Projets : un nouveau projet reçoit de nouveau une couleur si vous n’en choisissez pas.',
      'Ces mouvements s’arrêtent avec « Réduire les animations » ou en économie de batterie.',
    ],
  },
  {
    version: '2.25.0', date: '2026-12', title: 'Le petit robot raconte des blagues',
    items: [
      'Un petit robot passe de temps en temps raconter une blague, sans bruit : 115 blagues, 50 poses.',
      'Il arrive en fusée ou en cache-cache, rit, fait des pirouettes et repart à vélo. Cliquez dessus pour le chatouiller.',
      'Il se tait pendant le mode Focus, un enregistrement, une réponse de CLARA ou quand vous écrivez.',
      'Fréquence au choix, de Jamais à Souvent : Paramètres › Apparence.',
    ],
  },
  {
    version: '2.24.0', date: '2026-12', title: 'Un accueil centré sur votre journée',
    items: [
      'Accueil : prochain rendez-vous avec compte à rebours, frise de la journée et tâches à cocher, dès l’ouverture.',
      'Accueil : votre journée résumée en une phrase ; l’état du PC passe sous la bannière.',
      'Raccourcis : les 8 que vous utilisez le plus, et les 20 en un clic.',
      'Menu plus calme : icônes grises, l’orange est réservé à la page ouverte.',
      'Messages en bas à droite : la recherche, la cloche et l’heure restent visibles.',
      'Accueil : un événement sans heure ne bloque plus la page.',
    ],
  },
  {
    version: '2.23.1', date: '2026-12', title: 'Plus lisible, et utilisable au clavier',
    items: [
      'Agenda, vue Mois : « +N autres » ouvre la semaine du jour choisi, avec tous ses rendez-vous.',
      'Thème clair : citation de l’accueil, étiquettes de tâches et alertes plus lisibles.',
      'Accueil : les longs liens restent dans leur carte et le pied de page est toujours en bas.',
      'Clavier : Entrée ouvre une discussion ou un dossier ; Échap ferme les fenêtres.',
      'Fichiers : flèches pour se déplacer, Retour arrière pour remonter d’un dossier.',
      'Suppressions : « Annuler » aussi pour le budget, les sous-tâches, les courses, la famille et les voyages.',
      'Accessibilité : boutons, champs et interrupteurs sont annoncés par les lecteurs d’écran ; les animations suivent le réglage de Windows.',
      'Modèle en ligne indisponible : le modèle local qui prend le relais répond mieux et ne tente plus d’action non demandée.',
    ],
  },
  {
    version: '2.23.0', date: '2026-12', title: 'Dix écrans redessinés',
    items: [
      'Discussion : pendant la réflexion, un réticule animé et les étapes en direct. Sous la réponse, les actions faites, chacune avec « Annuler ».',
      'Discussion : quatre suggestions tirées de votre agenda, de vos tâches et de vos objectifs.',
      'Agenda : une seule barre de boutons ; la semaine entière s’affiche dès l’ouverture.',
      'Tableau de bord : anneaux, trois chiffres clés et les 7 derniers jours en un coup d’œil.',
      'Projets et Objectifs : anneau de progression, prochaine étape, échéance et frise des étapes.',
      'Notes : la mise en forme se voit pendant l’écriture ; étiquettes colorées ; barre d’outils et Ctrl+Z.',
      'Contacts : fiche complète avec appel, mail et anniversaire. Rappels : compte à rebours et frise de la journée.',
      'Bien-être : visages dessinés, verres qui se remplissent, courbe d’humeur.',
      'Menu : groupes repliables et favoris en tête (l’étoile au survol).',
      'Messages en haut de la fenêtre ; listes, cases et calendriers au style de CLARA.',
    ],
  },
  {
    version: '2.22.0', date: '2026-12', title: 'CLARA et ses agents, plus intelligents',
    items: [
      'Agenda et tâches : CLARA sait maintenant cocher, reporter, déplacer, renommer et supprimer, au lieu d’ajouter un doublon. Tout s’annule dans le journal des actions.',
      'Calculs et dates exacts : pourcentages, crédits, écarts entre deux dates et créneaux libres sont calculés par l’application, plus « de tête ».',
      'Réflexion automatique : CLARA prend le temps de réfléchir aux questions difficiles, si le modèle local en est capable. Réglable dans Paramètres › IA locale.',
      'Raisonnement : les questions difficiles partent vers le modèle local qui raisonne le mieux sur votre PC, et les problèmes chiffrés sont résolus deux fois pour vérification.',
      'Relecture : si elle annonce une action ou un calcul sans l’avoir fait, elle se corrige avant de répondre.',
      'Mémoire : les souvenirs utiles à la question passent devant ; allergies et santé ne sont jamais oubliées.',
      'Documents longs : les passages utiles sont retrouvés au lieu d’être coupés ou refusés.',
      'Agents : méthodes de travail complètes, choix automatique du bon spécialiste, et ils connaissent votre contexte quand CLARA leur confie un travail.',
      'File de nuit : chaque travail est relu et corrigé avant de vous être remis.',
      'Recherche Web : trois pages lues et recoupées au lieu d’une.',
    ],
  },
  {
    version: '2.21.0', date: '2026-12', title: 'Pages rangées et salle de contrôle en orbite',
    items: [
      'Tâches : quand tout est coché, un écran « Journée terminée » montre les tâches de demain.',
      'Onglets : toujours une seule ligne ; ceux qui ne tiennent pas sont dans le menu « Plus ».',
      'Accueil : tuiles sur deux rangées, les 12 agents en pastilles et des suggestions plus larges.',
      'Focus : le minuteur devient un grand viseur gradué.',
      'Salle de contrôle : les agents entourent l’emblème et s’allument quand ils travaillent.',
      'Réunions, Veille, Mails et Rappels : mise en page reprise, même largeur sur toutes les pages.',
      'Connaissances, Intégrations, Loisirs, Atelier et Proches : une illustration et un bouton pour commencer.',
      'Sécurité : tout l’état de protection visible d’un coup d’œil.',
    ],
  },
  {
    version: '2.20.2', date: '2026-12', title: 'Tâches plus sobres',
    items: ['Cocher une tâche ne lance plus de particules : le trait se dessine, c’est tout.'],
  },
  {
    version: '2.20.1', date: '2026-12', title: 'Nouvelle signature de CLARA',
    items: ['Le nom C.L.A.R.A a une nouvelle écriture : le C reprend l’emblème, avec GENESIS dessous. Elle apparaît dans la bannière, le menu, la Discussion, le tableau de bord, le HUD, les profils et sur le téléphone.'],
  },
  {
    version: '2.20.0', date: '2026-12', title: 'Agenda en couleurs et messages regroupés',
    items: [
      'Agenda : une couleur par type de rendez-vous, une ligne « maintenant » et les heures passées estompées.',
      'Messages dans CLARA : un seul style, empilés, avec le temps restant et un bouton « Annuler » bien visible. Quand CLARA est au premier plan, les notifications s’affichent ici (les rappels passent toujours par Windows).',
      'HUD : après une réponse, les suggestions reviennent ; l’échange s’efface au bout de 30 secondes et reste dans la Discussion.',
      'Accueil : la bannière et les titres tiennent sur les petits écrans.',
      'Paramètres sur deux colonnes, Tâches sur toute la largeur, et aperçus fidèles des ambiances en thème clair.',
      'Discussion : la zone de saisie grandit avec le texte.',
      'Démarrage : l’emblème se dessine pendant le chargement.',
    ],
  },
  {
    version: '2.19.1', date: '2026-12', title: 'HUD mieux aligné',
    items: [
      'HUD : « Je vous écoute… » reste centré sous le cercle, même quand la souris bouge.',
      'HUD Cockpit : le cercle et la barre de boutons sont sur le même axe.',
    ],
  },
  {
    version: '2.19.0', date: '2026-12', title: 'Ambiances et finitions',
    items: [
      'Trois nouvelles ambiances : Orbite, Aurore et Graphite (Paramètres › Apparence).',
      'Menu de gauche repliable en icônes : bouton en bas du menu ou Ctrl+B.',
      'Accueil : le ciel de la bannière suit l’heure, comme dans le HUD.',
      'HUD Cockpit : quelques phrases à dire ou à toucher quand rien n’est en cours.',
      'Discussion : le texte apparaît en douceur, vrais tableaux, blocs de code avec bouton Copier.',
      'Tâches : le trait se dessine, avec des étincelles, et un message quand la journée est finie.',
      'Tableau de bord : comparaison avec les 7 jours d’avant, valeurs au survol ou au clavier.',
      'En-têtes : les boutons passent à la ligne quand la place manque.',
      'Espacements identiques sur toutes les pages.',
      'Barres de défilement fines, visibles seulement au survol.',
    ],
  },
  {
    version: '2.18.0', date: '2026-12', title: 'HUD vivant et pages plus accueillantes',
    items: [
      'HUD : rendez-vous passés atténués, rendez-vous en cours et prochain mis en valeur.',
      'HUD : titres complets sur la frise, et au survol quand la place manque.',
      'HUD Opérationnel : courbes du processeur, de la mémoire et du réseau sur 5 minutes.',
      'HUD : nom des boutons au survol, bouton actif allumé.',
      'HUD : la planète suit le jour et la nuit réels, avec nuages et villes qui scintillent.',
      'HUD : vos rendez-vous des 12 prochaines heures sur le réticule, comme sur une horloge.',
      'HUD : météo à l’écran (éteinte par défaut, Paramètres › Apparence).',
      'HUD : les panneaux glissent quand vous changez de variante.',
      'Transitions douces entre les pages, coupées sur batterie ou si les animations sont réduites.',
      'Pages vides : un dessin et un bouton pour commencer.',
    ],
  },
  {
    version: '2.17.1', date: '2026-12', title: 'Réticule du HUD recentré',
    items: ['Le réticule animé est exactement centré sur celui de la planète, à toutes les tailles de fenêtre.'],
  },
  {
    version: '2.17.0', date: '2026-12', title: 'Un HUD mains libres plus vivant et plus utile',
    items: [
      'Frise de la journée à la place de la boussole : rendez-vous, rappels et heure actuelle.',
      'Prochain rendez-vous avec compte à rebours, tâches du jour et minuterie Focus.',
      'Le réticule change de couleur et de mouvement selon que CLARA écoute, réfléchit, répond ou attend.',
      'Spectre de la voix autour du réticule, et cadre qui s’illumine quand on parle.',
      'Sous-titres synchronisés, et cartes agenda, tâches ou rappels selon votre question.',
      'Séquence d’allumage, effet de profondeur, teinte selon l’heure et veille après 2 minutes.',
      'Correction : le micro est vraiment libéré quand vous fermez le mode mains libres ou le mettez en pause.',
      'Animations coupées si vous les réduisez dans Réglages ou Windows, allégées sur batterie.',
    ],
  },
  {
    version: '2.16.0', date: '2026-12', title: 'Discord complet, démarches, énergie et loisirs',
    items: [
      'Discord : mentionnez CLARA dans un salon, commandes /tache, /agenda, /rappel, /meteo… et boutons « Fait » / « Reporter ».',
      'Discord : un salon dont les messages deviennent des notes, un salon d’annonces pour le briefing du matin et les alertes.',
      'Papiers › Démarches : déménagement, naissance, décès, achat immobilier, avec étapes datées et courriers liés.',
      'Papiers › Courriers : résiliation, réclamation, mise en demeure, préavis… rédigés avec vous, en Word ou PDF.',
      'Papiers › Colis : commandes repérées dans vos mails, alerte avant la fin du délai de retour et de la garantie.',
      'Maison & Famille › Énergie : relevés, coût par appareil, capteurs Home Assistant, consommation inhabituelle signalée.',
      'Outils › Espaces de travail : « ouvre mon espace Travail » lance vos programmes et replace les fenêtres.',
      'Outils › Historique du presse-papiers (éteint par défaut) : recherche, épingles, traduction, résumé.',
      'Photos › Ranger mes photos : doublons, photos floues, albums par date et lieu.',
      'Nouvelle page Loisirs : jeu de rôle mené par CLARA et médiathèque avec conseils selon vos goûts.',
      'Correction : l’export de vos données en clair ne contient plus aucun jeton (Telegram, Discord, mises à jour, MCP).',
    ],
  },
  {
    version: '2.15.0', date: '2026-12', title: 'Maison, Atelier et contrôle du PC à la voix',
    items: [
      'Maison & Famille › Santé : traitements, prises « pris / sauté », stock de boîtes, carnet de vaccination, rappels.',
      'Maison & Famille › Inventaire : objets photographiés et reconnus, valeur, garantie, facture liée aux Papiers, export pour l’assurance.',
      'Maison & Famille › Voiture : pleins, entretiens, consommation, dépenses, contrôle technique, assurance et vidange rappelés.',
      'Maison & Famille › Plantes : reconnaissance par photo et rappels d’arrosage selon l’espèce et la saison.',
      'Maison & Famille › Mémoires : un proche raconte, CLARA met en récit, le livre de famille se fait en PDF.',
      'Nouvelle page Atelier : écrire un livre avec l’aide de CLARA, livre audio MP3, traduction de documents Word, diaporama PowerPoint.',
      'Révision › Aide aux devoirs : photo de l’exercice, explications pas à pas, sans donner la réponse.',
      'Dites « monte le son », « mets en pause », « verrouille le PC »… Éteindre ou fermer sans enregistrer demandent une confirmation.',
      'Fichiers : retrouvez un fichier en le décrivant (« le devis de la cuisine »), dans vos dossiers autorisés.',
    ],
  },
  {
    version: '2.14.0', date: '2026-12', title: 'Anti-arnaque, santé du PC, file de nuit et sous-titres',
    items: [
      'Sécurité › Anti-arnaque : collez un mail ou un SMS, CLARA dit si c’est une arnaque et pourquoi. Les mails suspects sont signalés.',
      'Sécurité › Santé du PC : disques, espace, mises à jour Windows, pilotes et programmes au démarrage (rapport seulement).',
      'Routines : nouveaux déclencheurs (un mail arrive, PC inactif, clé USB branchée, batterie, avant un rendez-vous).',
      'Agents IA › File de nuit : confiez un travail long, il est fait la nuit et vous attend au réveil.',
      'Dites « planifie mes tâches » : CLARA les place dans l’agenda (annulable d’un clic).',
      'Telegram / Discord : à un vocal, CLARA répond aussi en vocal (voix Piper locale).',
      'Budget : abonnements et prélèvements récurrents, coût par an et économie si vous résiliez.',
      'Famille › Menus : photo du frigo → idées de repas → menu et liste de courses.',
      'Papiers : pré-remplissage des formulaires PDF (copie enregistrée, l’original reste intact).',
      'Révision : coach de langue à voix haute (anglais, espagnol, allemand, italien, portugais) avec corrections.',
      'Réunions : sous-titres en direct du son du PC ou du micro, traduits en français.',
      'Connaissances › Carte : vos proches, projets, notes et souvenirs reliés en graphe, cliquable pour corriger.',
    ],
  },
  {
    version: '2.13.0', date: '2026-12', title: 'Messageries, veille, agenda intelligent et profil enfant',
    items: [
      'Telegram : envoyez un vocal (transcrit sur le PC), une photo ou un fichier. Une facture est rangée dans Papiers avec son rappel.',
      'Discord : parlez à CLARA en message privé, comme sur Telegram (jumelage par code).',
      'Salle de contrôle : voyez en direct ce que font CLARA, ses agents et vos routines, et arrêtez-les d’un clic.',
      'Veille : CLARA surveille un sujet ou des pages chaque matin et ne vous signale que ce qui est nouveau.',
      'Agents IA › Banc d’essai : notez vos modèles sur des tâches réelles et attribuez le meilleur à chaque agent.',
      'Agents IA › Partage : exportez vos agents et savoir-faire dans un fichier, importez ceux d’un proche (à valider).',
      'Agenda : « Planifier mes tâches » les place dans vos créneaux libres ; si un rendez-vous arrive dessus, CLARA les déplace et vous prévient.',
      'Mails : pubs masquées, expéditeurs importants, résumé du matin et suivi des abonnements avec rappel avant renouvellement (toujours en lecture seule).',
      'Famille › Profils enfants : pages et outils limités, plages horaires, langage adapté et résumé de la semaine pour les parents.',
    ],
  },
  {
    version: '2.12.0', date: '2026-12', title: 'CLARA crée ses propres agents',
    items: [
      'Dites « crée-moi un agent pour… » : CLARA rédige sa fiche (avec l’aide d’autres agents si besoin) et vous la validez d’un clic.',
      'Agents IA › Mes agents : créez aussi les vôtres, CLARA peut rédiger les consignes à partir de votre besoin.',
      'Un agent créé se choisit dans la discussion, reçoit des sous-tâches de CLARA et peut coordonner une petite équipe d’agents.',
      'CLARA propose d’améliorer un agent ; vous validez, et les 5 versions précédentes restent disponibles.',
      'Droits limités par défaut : un agent créé n’a ni commandes, ni fichiers, ni outils MCP, sauf si vous les lui accordez.',
    ],
  },
  {
    version: '2.11.0', date: '2026-12', title: 'Intégrations : MCP, Telegram, commandes, sous-agents',
    items: [
      'Serveurs MCP : branchez un navigateur piloté, vos fichiers, une mémoire en graphe ou tout autre serveur MCP ; leurs outils s’ajoutent à ceux de CLARA.',
      'Telegram : parlez à CLARA depuis votre téléphone, où que vous soyez, et recevez-y vos rappels. Bot personnel, relié par un code.',
      'Commandes PowerShell et gestion de fichiers : désactivées par défaut, chaque action passe par une fenêtre de confirmation Windows.',
      'Sous-agents : CLARA confie une partie d’une demande à un agent spécialisé (Analyse, Rédaction…) puis assemble le résultat.',
      'Par sécurité, rien de sensible ne se lance depuis Telegram, le téléphone ou une routine.',
    ],
  },
  {
    version: '2.10.0', date: '2026-12', title: 'CLARA s’occupe du quotidien',
    items: [
      '« Qu’est-ce que je vois ? » (Ctrl+Maj+E) : CLARA regarde l’écran et vous explique simplement ce qu’il montre.',
      'Papiers : déposez une facture, un contrat ou un avis d’impôt, CLARA en tire l’échéance et vous la rappelle à temps.',
      'Mails : brouillon de réponse au ton choisi (cordial, formel, bref), avec votre signature. CLARA n’envoie jamais rien seule.',
      'Journal du soir : racontez votre journée à voix haute, CLARA la résume et prépare vos tâches de demain.',
      'Révision : CLARA crée des cartes de révision à partir de vos notes ou documents et vous les fait réviser au bon moment.',
      'Lecture à voix haute des notes et documents, avec reprise là où vous vous étiez arrêté.',
      'Réunions : sous-titres traduits en direct (anglais, espagnol, allemand…).',
      'Entretien du PC : alerte disque presque plein, rangement du dossier Téléchargements (annulable) et doublons vers la Corbeille.',
      'Scénarios vocaux : « CLARA, bonne nuit » éteint les lumières, prépare le réveil et résume votre journée de demain.',
      'Photos : retrouvez une photo en la décrivant (« chien dans la neige »), analyse 100 % locale.',
    ],
  },
  {
    version: '2.9.0', date: '2026-12', title: 'Retrouver, être prévenu, rester à jour',
    items: [
      'Recherche partout : « CLARA, retrouve le devis du plombier » cherche dans vos notes, réunions, tâches, documents, contacts, discussions et mails, à l’écrit comme dans le HUD.',
      'Ctrl+K retrouve aussi les notes, réunions, objectifs et contacts, avec un extrait du passage.',
      'Compagnon mobile : alertes sur le téléphone pour vos rappels et 10 minutes avant vos rendez-vous.',
      'Mini-CLARA change d’humeur selon ce que fait CLARA : elle réfléchit, écoute, vous alerte ou se réjouit.',
      'Mises à jour : CLARA annonce la nouvelle version et sa taille ; rien n’est téléchargé sans votre clic. Dépôt privé possible.',
    ],
  },
  {
    version: '2.8.0', date: '2026-12', title: 'HUD partout et démarrage plus rapide',
    items: [
      'Le mot d’éveil « CLARA » ouvre directement le HUD mains libres (réglable), et un briefing vocal du matin peut s’y lancer seul.',
      'Les 4 actions de la bannière d’accueil se choisissent dans Réglages › Apparence.',
      'Compagnon mobile, fenêtre rapide, pastille de dictée, profils et « Quoi de neuf » passent à la charte 2.0, avec les humeurs de CLARA.',
      'HUD utilisable au clavier (flèches, Début, Fin) et contraste renforcé plus lisible.',
      'Démarrage plus rapide : les écrans lourds se chargent à la demande.',
    ],
  },
  {
    version: '2.7.0', date: '2026-12', title: 'Nouvelle charte « UI Design System 2.0 »',
    items: [
      'Nouvelle bannière d’accueil : salutation, 4 actions (Comprendre, Assister, Anticiper, Évoluer), zone de question intégrée et panneau « Ce PC » en direct.',
      '16 humeurs de CLARA : elle change d’expression selon le contexte (attentive quand elle écoute, analytique quand elle réfléchit, vigilante en cas d’alerte, joyeuse quand vous avancez).',
      'Mode mains libres en HUD : réticule, boussole, état du système, horloge, réseau et actions rapides hexagonales, en trois variantes (α Cockpit, β Opérationnel, γ Minimal).',
      'Palette 2.0 (orange #FF7A00, accent cyan) et polices Montserrat + Michroma, fournies avec l’application.',
    ],
  },
  {
    version: '2.6.0', date: '2026-12', title: 'Sécurité et fiabilité',
    items: [
      'Base de l’application mise à jour (Electron 45) : correctifs de sécurité à jour.',
      'Sauvegardes vérifiées : chaque sauvegarde est relue aussitôt, contrôle complet chaque mois, rappel si aucune copie hors du PC depuis 30 jours.',
      'Profils chiffrés : code de secours à imprimer, et « Code oublié ? » pour récupérer le profil.',
      'Réunions et notes rangées dans des fichiers séparés : CLARA reste rapide avec beaucoup de données.',
      'Liste des tâches nettement plus rapide avec des milliers de tâches.',
    ],
  },
  {
    version: '2.5.0', date: '2026-12', title: 'Réunions, bilan et confort',
    items: [
      'Réunions et mémos vocaux : CLARA enregistre, transcrit sur ce PC, puis rédige le compte rendu, les décisions et les tâches.',
      'Bilan de la semaine (Tableau de bord) : vos vrais chiffres, le commentaire de CLARA et vos 3 priorités, exportable en PDF.',
      'Import de vos discussions ChatGPT ou Claude, avec des souvenirs proposés à confirmer.',
      'Actions personnalisées : déclenchez un scénario Home Assistant, IFTTT ou n8n en le demandant à CLARA.',
      'Mini-CLARA flottante : une bulle toujours visible pour poser une question ou déposer un fichier.',
      'Citations : « Voir dans le PDF » ouvre le document à la bonne page, passage surligné.',
      'Modèles en ligne : « Réessayer en ligne », suivi des coûts avec plafond mensuel, discussions privées 100 % locales, repli automatique sur le modèle local.',
      'Nouvelle typographie des titres, éléments factices retirés (rendez-vous d’exemple, faux liens, compteur).',
    ],
  },
  {
    version: '2.4.0', date: '2026-12', title: 'Modèles en ligne et mises à jour',
    items: [
      'Facultatif : connectez Claude, GPT, Gemini ou Mistral avec votre propre clé (Paramètres › Modèles). Ils apparaissent avec ☁ ; la barre du haut indique « En ligne » quand l’un d’eux est utilisé.',
      'Mises à jour des modèles : CLARA vérifie chaque semaine vos modèles Ollama et les nouveautés des fournisseurs connectés, puis vous propose de les installer (taille annoncée).',
      'Les clés d’accès sont chiffrées sur ce PC, jamais synchronisées ni exportées.',
    ],
  },
  {
    version: '2.3.0', date: '2026-12', title: 'CLARA apprend avec vous',
    items: [
      'Savoir-faire : des méthodes que CLARA garde et réutilise. Tapez « / » dans la discussion pour en appliquer une ; CLARA peut aussi en proposer après une tâche réussie.',
      'Apprendre un savoir-faire depuis un texte, un fichier, une page Web ou une discussion (Connaissances › Savoir-faire), avec un entretien hebdomadaire (doublons, inutilisés).',
      'Fiche « Ce que CLARA sait de moi » : un résumé clair de vos souvenirs, modifiable, lu avant chaque réponse.',
      'Objectifs suivis dans la durée : CLARA les découpe en étapes datées et fait le point avec vous.',
      'Tapez « @ » dans la discussion pour joindre une note, un contact, un projet, un document, une tâche ou un objectif.',
      'Nouvelle voix expressive Chatterbox, gratuite et 100 % locale (Paramètres › Voix).',
    ],
  },
  {
    version: '2.2.0', date: '2026-12', title: 'Organisation et confidentialité',
    items: [
      'Tâches complètes : échéance, priorité, répétition, sous-tâches et filtres Aujourd’hui / Cette semaine.',
      'Agenda en vue Semaine et Mois : glissez un rendez-vous ou une tâche pour le déplacer.',
      'Projets en tableau Kanban (À faire, En cours, Terminé).',
      'Profils de la famille chiffrés avec leur propre code.',
      'Journal des actions de CLARA, avec un bouton Annuler.',
      'Recherche dans les documents plus précise (sens + mots-clés), citations exactes cliquables.',
      'Discussions : dossiers, épingles et recherche dans tous les messages.',
      'Comparatif des modèles installés sur vos propres questions.',
      'Accueil personnalisable, économie d’énergie sur batterie, compagnon installable sur le téléphone.',
    ],
  },
  {
    version: '2.1.0', date: '2026-12', title: 'Confort au quotidien',
    items: [
      'Annuler après une suppression, compatibilité des modèles avec votre PC.',
      'Modifier / régénérer une réponse, bibliothèque de prompts, confirmation des souvenirs.',
      'Compagnon mobile en HTTPS avec jumelage par QR code, sauvegarde sur clé USB.',
    ],
  },
  {
    version: '2.0.0', date: '2026-12', title: 'CLARA Genesis 2',
    items: ['Notes, Focus, Mails, Contacts, profils famille, mises à jour automatiques.'],
  },
];

const cmp = (a, b) => {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
};
/** Entrées plus récentes que `seen` (toutes si `seen` est vide), jusqu'à `current`. */
export const newSince = (seen, current = APP_VERSION) => CHANGELOG.filter((c) => (!seen || cmp(c.version, seen) > 0) && cmp(c.version, current) <= 0);
