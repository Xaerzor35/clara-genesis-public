# Installer C.L.A.R.A Genesis, pas à pas

Ce guide part de zéro : un PC Windows sur lequel rien n'est installé. Comptez 20 à 30 minutes, plus le téléchargement d'un modèle d'IA.

**Sommaire**
1. [Ce qu'il faut](#1-ce-quil-faut)
2. [Installer les outils (Git et Node.js)](#2-installer-les-outils-git-et-nodejs)
3. [Installer Strata, le moteur d'IA](#3-installer-strata-le-moteur-dia)
4. [Télécharger et lancer CLARA](#4-télécharger-et-lancer-clara)
5. [Le premier lancement](#5-le-premier-lancement)
6. [Créer un installateur Windows (facultatif)](#6-créer-un-installateur-windows-facultatif)
7. [Activer les fonctions facultatives](#7-activer-les-fonctions-facultatives)
8. [Mettre à jour CLARA](#8-mettre-à-jour-clara)
9. [Où sont mes données, et comment tout désinstaller](#9-où-sont-mes-données-et-comment-tout-désinstaller)
10. [En cas de problème](#10-en-cas-de-problème)
11. [Pour les développeurs](#11-pour-les-développeurs)

---

## 1. Ce qu'il faut

| | Minimum | Conseillé |
|---|---|---|
| Système | Windows 10 ou 11, 64 bits | Windows 11 |
| Mémoire | 8 Go | 16 Go ou plus |
| Carte graphique | aucune (l'IA tourne alors sur le processeur, lentement) | NVIDIA avec 8 Go de mémoire vidéo |
| Disque libre | 5 Go | 20 Go (modèles d'IA, voix) |
| Internet | pour l'installation seulement | |

Une fois installée, CLARA fonctionne **sans Internet** : l'IA, la voix et la reconnaissance vocale tournent sur votre PC.

---

## 2. Installer les outils (Git et Node.js)

CLARA est fournie sous forme de code source. Deux outils gratuits servent à la récupérer et à la lancer.

### Git (pour télécharger le code)
1. Ouvrez <https://git-scm.com/download/win> et téléchargez « 64-bit Git for Windows Setup ».
2. Lancez l'installateur et gardez tous les choix proposés (« Next » jusqu'au bout).

> Sans Git, vous pouvez aussi télécharger le code en ZIP : sur la page du dépôt GitHub, bouton vert **Code › Download ZIP**, puis clic droit sur le fichier › **Extraire tout**. Passez alors directement à l'étape 4, point 3.

### Node.js (pour lancer CLARA)
1. Ouvrez <https://nodejs.org/> et téléchargez la version **LTS** (22 ou plus récente).
2. Lancez l'installateur et gardez les choix proposés.

### Vérifier
Ouvrez **PowerShell** (touche Windows, tapez « PowerShell », Entrée), puis tapez :

```powershell
git --version
node --version
npm --version
```

Chaque commande doit afficher un numéro de version. Si l'une répond « n'est pas reconnu », fermez PowerShell, rouvrez-le et réessayez : Windows ne voit les nouveaux programmes qu'après réouverture.

---

## 3. Installer Strata, le moteur d'IA

CLARA ne contient pas d'IA elle-même : elle utilise **[Strata](https://github.com/Niko1221/Strata)**, un moteur qui fait tourner des modèles d'IA sur votre PC.

1. Ouvrez <https://github.com/Niko1221/Strata> et suivez ses instructions d'installation.
2. Ouvrez Strata, téléchargez-y un modèle (un modèle de 4 à 8 milliards de paramètres convient à une carte de 8 Go), puis **lancez-le**.
3. Laissez Strata ouverte pendant que vous utilisez CLARA.

CLARA trouve Strata toute seule (adresse `http://127.0.0.1:47831`, ou le port choisi dans Strata). Vous n'avez rien à régler.

> Si un jeu ou un autre programme occupe la carte graphique, Strata peut être bloquée : fermez-le.

---

## 4. Télécharger et lancer CLARA

1. Dans PowerShell, placez-vous où ranger CLARA, par exemple vos Documents :

   ```powershell
   cd $HOME\Documents
   ```

2. Téléchargez le code. Remplacez l'adresse par celle du dépôt, visible sous le bouton vert **Code** de la page GitHub :

   ```powershell
   git clone https://github.com/<compte>/<dépôt>.git clara-genesis
   ```

3. Entrez dans le dossier et installez les composants (quelques minutes, environ 600 Mo) :

   ```powershell
   cd clara-genesis
   npm install
   ```

4. **Electron** : avec npm 11, le programme Electron n'est pas toujours téléchargé par `npm install`. Lancez cette commande dans tous les cas ; elle ne fait rien s'il est déjà là :

   ```powershell
   node node_modules/electron/install.js
   ```

5. Lancez CLARA :

   ```powershell
   npm start
   ```

   L'interface est compilée (environ 10 secondes), puis la fenêtre de CLARA s'ouvre.

Pour la relancer plus tard : ouvrez PowerShell, tapez `cd $HOME\Documents\clara-genesis`, puis `npm start`. Ou créez un installateur (étape 6) pour l'avoir dans le menu Démarrer.

---

## 5. Le premier lancement

CLARA vous propose d'abord son **guide illustré** (PDF), puis vous accompagne en quatre écrans :

1. **Bienvenue** : votre prénom et, si vous voulez, un avatar.
2. **Mon cerveau** : CLARA vérifie que Strata répond. Si la carte est rouge, ouvrez Strata et lancez un modèle (étape 3), puis cliquez sur **Vérifier**.
3. **Mes agents** : les assistants qui travaillent en arrière-plan (mémoire, rappels, surveillance…). Vous pourrez changer d'avis plus tard.
4. **Protection** : vos données sont déjà chiffrées. Un code PIN est facultatif. Le mode Web reste éteint si vous ne l'allumez pas.

Ensuite :
- **Aide** : la touche **F1**, ou le bouton **?** en haut, ouvre l'aide de la page affichée. « Tutoriel », en bas des pages, rouvre le guide PDF.
- **Téléchargements** : la reconnaissance vocale, les voix Piper et l'analyse de photos ne sont téléchargées que lorsque vous les activez, après une fenêtre qui annonce leur taille.
- **Pare-feu** : Windows peut afficher une alerte au premier démarrage. Elle ne concerne que le compagnon mobile (section 7) ; vous pouvez refuser si vous ne l'utilisez pas.

---

## 6. Créer un installateur Windows (facultatif)

Pour installer CLARA comme un programme normal (menu Démarrer, raccourci sur le bureau) :

```powershell
npm run dist
```

L'installateur apparaît dans le dossier `release\` : `CLARA-Genesis-Local-Setup-<version>.exe`. Double-cliquez dessus.

- Windows peut afficher « Windows a protégé votre ordinateur » : l'installateur n'est pas signé par un certificat payant. Cliquez sur **Informations complémentaires › Exécuter quand même**.
- Si `npm run dist` échoue avec « Cannot create symbolic link », relancez PowerShell **en tant qu'administrateur** (clic droit › Exécuter en tant qu'administrateur) et refaites la commande une fois.
- Le guide PDF est copié dans `Documents\CLARA Genesis`.

---

## 7. Activer les fonctions facultatives

Tout ce qui suit est **éteint au départ**. Rien n'est téléchargé ni envoyé sans votre accord.

### Parler à CLARA (reconnaissance vocale)
**Paramètres › Voix › Reconnaissance vocale** : préparez-la une fois. Le modèle Whisper (de 40 à 250 Mo selon la précision choisie) est téléchargé après votre accord, puis tout se fait hors ligne. Cliquez ensuite sur le micro dans la Discussion, ou ouvrez le **mode mains libres** depuis l'accueil.

### Les voix de CLARA
**Paramètres › Voix** :
- **Windows** : les voix françaises déjà installées sur votre PC. Rien à télécharger.
- **Piper** : voix plus naturelles, hors ligne, 60 à 75 Mo par voix. Le bouton télécharge le moteur et la voix choisie.
- **Chatterbox** : la plus expressive, mais lourde (environ 7 Go). Il faut **Python 3.10 à 3.13** (<https://www.python.org/downloads/>, cochez « Add python.exe to PATH » pendant l'installation) et, de préférence, une carte NVIDIA. CLARA installe le reste dans son propre dossier.

### Mails (lecture seule)
Page **Mails** : choisissez votre service (Gmail, Outlook, Orange, Free, SFR), votre adresse et un **mot de passe d'application**, à créer dans la sécurité de votre compte mail. N'utilisez pas votre mot de passe habituel. CLARA lit, trie et résume ; elle n'envoie et ne supprime jamais rien.

### CLARA sur votre téléphone (compagnon mobile)
**Paramètres › Connexions** :
1. Définissez un code d'accès de 6 à 8 chiffres.
2. Activez le compagnon. Windows demande d'autoriser CLARA sur le **réseau privé** : acceptez.
3. Scannez le QR code avec votre téléphone, connecté au **même Wi-Fi** que le PC.

La connexion est chiffrée (HTTPS). Pour que le téléphone affiche un cadenas, installez une fois le certificat de confiance proposé sous le QR code. Le compagnon ne fonctionne pas hors de chez vous : utilisez Telegram ou Discord pour cela.

### Telegram
**Intégrations › Telegram** :
1. Dans Telegram, ouvrez **@BotFather** et envoyez `/newbot`.
2. Choisissez un nom, puis copiez le jeton qu'il vous donne.
3. Collez-le dans CLARA, cliquez sur **Relier une discussion** et envoyez au bot le code à 6 chiffres affiché.

Les messages passent par les serveurs de Telegram. Aucun port n'est ouvert sur votre PC.

### Discord
**Intégrations › Discord** :
1. Sur <https://discord.com/developers/applications>, créez une application, puis onglet **Bot › Reset Token**, et copiez le jeton.
2. Onglet **Installation** : cochez « User Install » (ou invitez le bot sur un serveur à vous).
3. Pour qu'il lise un salon de notes, activez aussi **Message Content Intent** dans l'onglet Bot.
4. Collez le jeton dans CLARA, cliquez sur **Relier mon compte Discord** et envoyez au bot, en message privé, le code affiché.

### Outils d'autres programmes (MCP)
**Intégrations › Serveurs MCP** : ajoutez un serveur, ou partez d'un modèle prêt. Beaucoup de serveurs MCP ont besoin de Node.js (déjà installé) ou de `uv` pour Python. Les actions qui modifient quelque chose vous sont toujours confirmées.

### Commandes et fichiers
**Intégrations › Commandes et fichiers** : CLARA peut lancer des commandes PowerShell et gérer des fichiers, **uniquement dans les dossiers que vous autorisez**. Chaque commande et chaque modification s'affiche dans une fenêtre de Windows que vous validez. Les suppressions vont à la Corbeille.

### Modèles en ligne
**Paramètres › Modèles** : vous pouvez ajouter un modèle en ligne (Claude, GPT, Gemini, Mistral) avec votre propre clé. Ce qui lui est envoyé quitte alors votre PC. Un plafond de dépense mensuel se règle au même endroit. Les discussions marquées « privées » restent toujours sur Strata.

### Recherche Web
Bouton **globe** dans la Discussion. Éteint par défaut : CLARA ne va sur Internet que si vous l'allumez.

### Photos
Page **Photos** : ajoutez un dossier. La première fois, CLARA demande l'accord pour télécharger l'outil d'analyse d'images (environ 150 Mo). Vous retrouvez ensuite une photo en la décrivant (« chien dans la neige »).

### Sauvegardes, autres PC, clé USB
- **Sauvegardes automatiques** : une par jour, sept gardées (page **Sécurité**).
- **Clé USB** (Paramètres › Connexions) : une sauvegarde chiffrée par une phrase secrète, restaurable sur un autre PC.
- **Plusieurs PC** : synchronisation par un dossier partagé (OneDrive, NAS…), chiffrée par une phrase secrète.

---

## 8. Mettre à jour CLARA

Dans le dossier de CLARA :

```powershell
git pull
npm install
npm start
```

Vos données ne sont pas touchées : elles sont rangées à part (section 9). Si vous utilisez l'installateur, refaites `npm run dist` puis installez le nouveau fichier par-dessus l'ancien.

---

## 9. Où sont mes données, et comment tout désinstaller

- **Vos données** : `%APPDATA%\CLARA Genesis Local\` (tapez ce chemin dans la barre d'adresse de l'Explorateur). Elles sont **chiffrées par Windows** : un autre compte Windows ou un autre PC ne peut pas les lire.
- **Les voix et modèles téléchargés** : dans ce même dossier.
- **Exporter** : page **Sécurité › Exporter une sauvegarde**. Les mots de passe et jetons ne sont jamais exportés.

**Désinstaller** :
1. Version installée : **Paramètres Windows › Applications › CLARA Genesis Local › Désinstaller**. Version lancée avec `npm start` : supprimez le dossier `clara-genesis`.
2. Pour effacer aussi vos données : supprimez `%APPDATA%\CLARA Genesis Local\`.
3. Strata, Node.js, Git et Python se désinstallent séparément, depuis **Applications**.

---

## 10. En cas de problème

| Ce que vous voyez | Que faire |
|---|---|
| `git`, `node` ou `npm` « n'est pas reconnu » | Fermez et rouvrez PowerShell. Sinon, réinstallez l'outil (section 2). |
| `npm start` : « Electron failed to install correctly », ou rien ne s'ouvre | `node node_modules/electron/install.js`, puis `npm start`. |
| « Strata ne répond pas » | Ouvrez Strata et **lancez un modèle**. Puis, dans CLARA, carte du moteur › **Vérifier**. |
| Réponses très lentes | Prenez un modèle plus petit dans Strata, et fermez les programmes qui utilisent la carte graphique (jeux, montage vidéo). |
| Le micro ne fait rien | Paramètres Windows › Confidentialité › **Microphone** : autorisez les applications de bureau. Puis Paramètres › Voix › Reconnaissance vocale. |
| Le téléphone n'ouvre pas le compagnon | Même Wi-Fi que le PC ; réseau Windows réglé sur **privé** ; CLARA autorisée dans le pare-feu (Pare-feu Windows › Autoriser une application). |
| « Trop de codes faux » sur le téléphone | La connexion par code est suspendue une heure : utilisez le QR code depuis le PC. |
| `npm run dist` : « Cannot create symbolic link » | Relancez PowerShell en administrateur, une fois. |
| Autre erreur | Le journal `%APPDATA%\CLARA Genesis Local\logs\erreurs.log` indique la cause. En cas de plantage, l'écran d'erreur propose aussi **Voir le journal**. |

Pour signaler un bug, ouvrez un ticket (« Issue ») sur la page GitHub du projet, avec la version (en bas à gauche de CLARA) et le message d'erreur. Pour une **faille de sécurité**, ne donnez pas de détails dans un ticket public : utilisez l'onglet **Security** du dépôt, ou ouvrez un ticket demandant un contact privé.

---

## 11. Pour les développeurs

```powershell
npm run dev                               # interface + Electron, rechargement à chaud
npm run lint                              # ESLint (0 erreur exigée)
npx playwright test tests/units.spec.js   # tests unitaires (quelques secondes)
npm test                                  # build + application réelle + unitaires
```

- Les tests de l'application utilisent un dossier de données temporaire : vos vraies données ne sont jamais touchées.
- L'architecture, les conventions et les pièges connus sont décrits dans [CLAUDE.md](CLAUDE.md).
- Code sous licence MIT ([LICENSE](LICENSE)) ; images de CLARA sous [LICENCE-IMAGES.md](LICENCE-IMAGES.md) ; composants tiers dans [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
