// Blagues du petit robot : textes, choix sans répétition et moment des apparitions. Tout est local, sans IA ni réseau.

/** Fréquences : délai entre deux apparitions, en minutes (tiré au hasard entre les deux bornes). */
export const JOKE_PACES = [
  { id: 'jamais', label: 'Jamais', range: null },
  { id: 'rarement', label: 'Rarement', range: [180, 300] },
  { id: 'parfois', label: 'Parfois', range: [45, 90] },
  { id: 'souvent', label: 'Souvent', range: [15, 30] },
];
const MIN = 60000;
const WARMUP = 10 * MIN; // jamais juste après l'ouverture de CLARA

/** Heure de la prochaine apparition, ou null si le robot est désactivé. */
export function nextJokeAt(pace, { start, last = 0, now = Date.now() }, random = Math.random) {
  const range = (JOKE_PACES.find((p) => p.id === pace) || JOKE_PACES[2]).range;
  if (!range) return null;
  const wait = (range[0] + random() * (range[1] - range[0])) * MIN;
  // Horloge du PC reculée : une date future ne bloque pas le robot
  return Math.max(start + WARMUP, Math.min(last, now) + wait);
}

const QUIET_TYPING = 20000; // pas d'apparition pendant la frappe ni juste après
const AWAY = 2 * MIN; // personne devant l'écran : la blague attend
/** Le moment est-il bon ? `busy` : Focus, micro, réponse en cours, fenêtre ouverte… */
export const isCalm = ({ busy, focused, lastKey, lastMove }, now) => !busy && focused && now - lastKey > QUIET_TYPING && now - Math.max(lastKey, lastMove) < AWAY;

/** Tire une blague pas encore racontée ; quand toutes l'ont été, recommence sans répéter la dernière. */
export function pickJoke(told = [], random = Math.random) {
  const all = JOKES.map((_, i) => i);
  let left = all.filter((i) => !told.includes(i));
  let next = told;
  if (!left.length) { left = all.filter((i) => i !== told.at(-1)); next = []; }
  const index = left[Math.min(left.length - 1, Math.floor(random() * left.length))];
  return { index, told: [...next, index] };
}

const ASK = ['salut', 'reflexion', 'confidence', 'bras', 'idee', 'deguisement', 'determine', 'emerveille'];
const LAUGH = ['rires', 'victoire', 'danse', 'heros', 'acrobatie', 'drole', 'bravo', 'inclinaison', 'surprise', 'fierte', 'ouf'];
/** Poses du robot pour une blague : sa pose de thème si elle en a une, puis une pose de rire. */
export const jokePoses = (index) => ({ ask: JOKES[index].pose || ASK[index % ASK.length], laugh: LAUGH[index % LAUGH.length] });
const DECOR = { neige: 'neige', hiver: 'neige', pluie: 'pluie', automne: 'feuilles', printemps: 'petales', musique: 'musique', amour: 'amour', fusee: 'etoiles', telescope: 'etoiles', emerveille: 'etoiles' };
const HITS = ['rire', 'pirouette', 'badum'];
/** Mise en scène : pose d'arrivée, pose de départ, effet de la chute et décor (selon le thème, sinon aucun). */
export function jokeScene(index) {
  const { ask } = jokePoses(index);
  return {
    enter: ask === 'fusee' || index % 3 === 1 ? 'fusee' : 'cachecache',
    exit: ['velo', 'voyage'].includes(ask) ? ask : index % 2 ? 'velo' : 'voyage',
    hit: HITS[(index + Math.floor(index / 3)) % 3],
    decor: DECOR[ask] || null,
  };
}
export const poseSrc = (id) => `./assets/robot/${id}.webp`;

/** Nouvelles blagues : toujours à la fin, les blagues déjà racontées sont retenues par leur position. */
export const JOKES = [
  { q: 'Que fait une fraise sur un cheval ?', a: 'Tagada, tagada, tagada !' },
  { q: 'Quel est le comble pour un électricien ?', a: 'Ne pas être au courant.' },
  { q: 'Pourquoi les plongeurs plongent-ils toujours en arrière ?', a: 'Parce que sinon, ils tombent dans le bateau.' },
  { q: 'Que dit un escargot quand il croise une limace ?', a: '« Oh, un naturiste ! »' },
  { q: 'Quel est le fruit préféré des profs d’histoire ?', a: 'La datte.', pose: 'lecture' },
  { q: 'Pourquoi le livre de maths est-il triste ?', a: 'Parce qu’il a trop de problèmes.', pose: 'lecture' },
  { q: 'Que fait un chat devant un ordinateur ?', a: 'Il attrape la souris.', pose: 'chat' },
  { q: 'Quel est l’animal le plus connecté ?', a: 'Le porc USB.' },
  { q: 'Pourquoi les robots n’ont-ils jamais peur ?', a: 'Parce qu’ils ont des nerfs d’acier.' },
  { q: 'Comment appelle-t-on un chat tombé dans un pot de peinture le jour de Noël ?', a: 'Un chat peint de Noël.', pose: 'chat' },
  { q: 'Quel est le comble pour un jardinier ?', a: 'Raconter des salades.', pose: 'printemps' },
  { q: 'Que dit un zéro à un huit ?', a: '« Jolie, ta ceinture ! »' },
  { q: 'Pourquoi un vélo ne tient-il pas debout tout seul ?', a: 'Parce qu’il est crevé.', pose: 'velo' },
  { q: 'C’est l’histoire d’un têtard…', a: 'Il croyait qu’il était tôt, mais en fait, il était tard.' },
  { q: 'Quel est le sport le plus fruité ?', a: 'La boxe : on y prend des pêches et on tombe dans les pommes.', pose: 'sport' },
  { q: 'Que dit un bonhomme de neige à un autre ?', a: '« Tu ne trouves pas que ça sent la carotte ? »', pose: 'hiver' },
  { q: 'Comment appelle-t-on un boomerang qui ne revient pas ?', a: 'Un bout de bois.' },
  { q: 'Pourquoi les oiseaux volent-ils vers le sud en hiver ?', a: 'Parce qu’à pied, c’est trop long.', pose: 'voyage' },
  { q: 'Quel est le comble pour un avion ?', a: 'Avoir un antivol.', pose: 'voyage' },
  { q: 'Que fait un crocodile quand il croise une copine ?', a: 'Il Lacoste.', pose: 'amour' },
  { q: 'Quelle est la musique préférée des lapins ?', a: 'Le hip-hop.', pose: 'musique' },
  { q: 'Pourquoi l’ordinateur est-il allé chez le médecin ?', a: 'Il avait attrapé un virus.' },
  { q: 'Il y a 10 sortes de personnes dans le monde…', a: 'Celles qui comprennent le binaire et celles qui ne le comprennent pas.', pose: 'diplome' },
  { q: 'Pourquoi les jeux vidéo sont-ils toujours de bonne humeur ?', a: 'Parce qu’ils ont plusieurs vies.', pose: 'vr' },
  { q: 'Que dit une imprimante dans l’eau ?', a: '« J’ai papier ! »' },
  { q: 'Pourquoi les squelettes ne se disputent-ils jamais ?', a: 'Ils n’ont pas les tripes pour ça.', pose: 'peur' },
  { q: 'Pourquoi le vampire est-il toujours inquiet ?', a: 'Parce qu’il se fait du mauvais sang.', pose: 'peur' },
  { q: 'Quel est le comble pour un dentiste ?', a: 'Habiter dans un palais.' },
  { q: 'Que dit un citron qui braque une banque ?', a: '« Plus un zeste ! »', pose: 'deguisement' },
  { q: 'Pourquoi les éléphants n’utilisent-ils pas d’ordinateur ?', a: 'Parce qu’ils ont peur de la souris.' },
  { q: 'Quel est le comble pour un professeur de musique ?', a: 'Donner de mauvaises notes.', pose: 'musique' },
  { q: 'Deux grains de sable arrivent à la plage.', a: '« Oh là là, c’est blindé aujourd’hui ! »', pose: 'ete' },
  { q: 'Que se disent deux parapluies qui se croisent ?', a: 'Rien, ils sont trop renfermés.', pose: 'pluie' },
  { q: 'Pourquoi les poissons détestent-ils l’ordinateur ?', a: 'Parce qu’ils ont peur du Net.' },
  { q: 'Quel est le café préféré des robots ?', a: 'Le java, évidemment.' },
  { q: 'Qu’est-ce qui est jaune et qui attend ?', a: 'Jonathan.' },
  { q: 'Que dit un mur à un autre mur ?', a: '« On se retrouve au coin ! »' },
  { q: 'Qu’est-ce qui a des dents mais ne mord jamais ?', a: 'Un peigne.' },
  { q: 'Qu’est-ce qui se mouille en séchant ?', a: 'Une serviette.', pose: 'pluie' },
  { q: 'Quel est le comble pour un marin ?', a: 'Avoir le nez qui coule.' },
  { q: 'Pourquoi le soleil n’est-il jamais allé à l’université ?', a: 'Il avait déjà des millions de degrés.', pose: 'soleil' },
  { q: 'Pourquoi est-ce que je fais du yoga ?', a: 'Pour recharger mes batteries.', pose: 'etirement' },
  { q: 'Que fait Dracula sur un tracteur ?', a: 'Il sème la terreur.', pose: 'peur' },
  { q: 'Quelle est la princesse qui a les lèvres les plus gercées ?', a: 'Labello bois dormant.', pose: 'cinema' },
  { q: 'Quel est le super-héros qui joue le mieux aux cartes ?', a: 'Batman : il les bat toutes.', pose: 'heros' },
  { q: 'Que dit une chaussette à une autre dans le tambour du lave-linge ?', a: '« On se retrouve de l’autre côté… enfin, l’une de nous. »' },
  { q: 'Quel est le comble pour un cycliste ?', a: 'Perdre les pédales.', pose: 'velo' },
  { q: 'Pourquoi les pêcheurs ne sont-ils pas gros ?', a: 'Parce qu’ils surveillent leur ligne.' },
  { q: 'Que dit une tasse dans un ascenseur ?', a: '« Je veux mon thé ! »' },
  { q: 'Comment les abeilles communiquent-elles entre elles ?', a: 'Par e-miel.', pose: 'printemps' },
  { q: 'Quel est l’arbre préféré des gens très occupés ?', a: 'Le bouleau.', pose: 'automne' },
  { q: 'Quelle est la différence entre un bon et un mauvais mot de passe ?', a: 'Le mauvais, tu t’en souviens.', pose: 'deguisement' },
  { q: 'Toc toc toc. Qui est là ?', a: 'Une mise à jour. Je repasserai quand tu seras très occupé.' },
  { q: 'Pourquoi mon placard est-il si bien rangé ?', a: 'Parce que je suis un robot : je n’ai rien à me mettre.' },
  { q: 'Tu sais pourquoi je raconte des blagues ?', a: 'Parce que le café, je n’ai pas le droit : ça fait des courts-circuits.' },
  { q: 'Que dit une mère allumette à ses enfants ?', a: '« Surtout, ne vous grattez pas la tête ! »' },
  { q: 'Pourquoi les canards sont-ils toujours à l’heure ?', a: 'Parce qu’ils sont dans l’étang.', pose: 'nature' },
  { q: 'Quel est le comble pour un boulanger ?', a: 'Se retrouver dans le pétrin.' },
  { q: 'Que fait une vache les yeux fermés ?', a: 'Du lait concentré.' },
  { q: 'Quelle est la différence entre un pigeon ?', a: 'Il a les deux pattes de la même longueur, surtout la gauche.' },
  { q: 'Deux tomates traversent la rue. L’une se fait écraser.', a: 'L’autre lui dit : « Alors, tu viens, ketchup ? »', pose: 'repas' },
  { q: 'Comment appelle-t-on un chien sans pattes ?', a: 'On ne l’appelle pas, on va le chercher.', pose: 'chien' },
  { q: 'Quel est le comble pour un horloger ?', a: 'Ne plus avoir une minute à lui.' },
  { q: 'Que dit un ballon à un autre ballon dans le désert ?', a: '« Attention au cactussssss… »', pose: 'soleil' },
  { q: 'Pourquoi les girafes ont-elles un long cou ?', a: 'Parce que leur tête est très loin de leur corps.' },
  { q: 'Quel est le comble pour un astronaute ?', a: 'Être toujours dans la lune.', pose: 'fusee' },
  { q: 'Comment fait-on aboyer un chat ?', a: 'On lui donne une tasse de lait : il la boit.', pose: 'croquettes' },
  { q: 'Pourquoi faut-il enlever ses lunettes avant un alcootest ?', a: 'Ça fait déjà deux verres en moins.' },
  { q: 'Quel est le comble pour un coiffeur ?', a: 'Rater le train d’un cheveu.', pose: 'voyage' },
  { q: 'Pourquoi les bibliothécaires sont-ils si calmes ?', a: 'Ils savent tourner la page.', pose: 'lecture' },
  { q: 'Quel est le comble pour un prof de géographie ?', a: 'Perdre le nord.', pose: 'voyage' },
  { q: 'Quel est le pays le plus cool du monde ?', a: 'Le Yémen : « Yeah, man ! »', pose: 'voyage' },
  { q: 'Que dit-on à un ami qui part en Islande sans manteau ?', a: '« Je te trouve un peu givré. »', pose: 'neige' },
  { q: 'Que prend un bonhomme de neige au petit déjeuner ?', a: 'Des flocons d’avoine.', pose: 'hiver' },
  { q: 'Quel est le sport préféré des insectes ?', a: 'Le cricket.', pose: 'sport' },
  { q: 'Pourquoi Cendrillon est-elle nulle au foot ?', a: 'Parce que son carrosse est une citrouille… et son entraîneur aussi.', pose: 'sport' },
  { q: 'Quel est le sport le plus silencieux ?', a: 'Le para-chuuuut.', pose: 'sport' },
  { q: 'Pourquoi mon vélo fait-il toujours la tête ?', a: 'Il trouve que je passe mon temps sur son dos.', pose: 'velo' },
  { q: 'Pourquoi le piano est-il si difficile à ouvrir ?', a: 'Parce que les clés sont à l’intérieur.', pose: 'musique' },
  { q: 'Quel est le comble pour un batteur ?', a: 'Se faire mener à la baguette.', pose: 'musique' },
  { q: 'Que dit un fantôme quand il a un problème ?', a: '« Je suis dans de beaux draps. »', pose: 'peur' },
  { q: 'Pourquoi les fantômes sont-ils de si mauvais menteurs ?', a: 'Parce qu’on voit clair à travers eux.', pose: 'peur' },
  { q: 'Quel est le plat préféré des sorcières ?', a: 'Les sand-witches.', pose: 'peur' },
  { q: 'Pourquoi les momies ne prennent-elles jamais de vacances ?', a: 'Elles ont peur de se détendre et de se dérouler.', pose: 'peur' },
  { q: 'Quel est le comble pour un détective ?', a: 'Perdre le fil en suivant une filature.', pose: 'deguisement' },
  { q: 'Pourquoi l’espion dort-il sous son lit ?', a: 'Parce qu’il est en mission sous-couverture.', pose: 'deguisement' },
  { q: 'Quel est le comble pour un homme invisible ?', a: 'Ne pas pouvoir se voir en peinture.', pose: 'deguisement' },
  { q: 'Que mangent les ordinateurs à l’apéro ?', a: 'Des puces.', pose: 'repas' },
  { q: 'Pourquoi l’ordinateur a-t-il froid ?', a: 'Parce qu’il a laissé ses fenêtres ouvertes.' },
  { q: 'Que fait un ordinateur à la plage ?', a: 'Il surfe sur le Net.', pose: 'ete' },
  { q: 'Comment un robot dit-il au revoir ?', a: '« À la prochaine mise à jour ! »' },
  { q: 'Pourquoi les développeurs préfèrent-ils le mode sombre ?', a: 'Parce que la lumière attire les bugs.', pose: 'bureau' },
  { q: 'Pourquoi les informaticiens confondent-ils Halloween et Noël ?', a: 'Parce que OCT 31 = DEC 25.', pose: 'diplome' },
  { q: 'Un développeur a un problème et décide d’utiliser le parallélisme.', a: 'Il problèmes a deux maintenant.', pose: 'diplome' },
  { q: 'Quel est le clavier préféré des astronautes ?', a: 'Peu importe, pourvu qu’il ait une grande barre d’espace.', pose: 'telescope' },
  { q: 'J’ai voulu raconter une blague sur le Wi-Fi…', a: 'Mais elle ne passe pas bien d’une pièce à l’autre.' },
  { q: 'J’ai une blague sur la mémoire vive…', a: 'Ah zut, je l’ai oubliée en redémarrant.' },
  { q: 'J’ai une super blague sur les mises à jour…', a: 'Téléchargement : 99 %… 99 %… 99 %…' },
  { q: 'Que dit un fichier perdu ?', a: '« Je ne sais plus dans quel dossier me mettre. »', pose: 'bureau' },
  { q: 'Pourquoi Mario va-t-il toujours bien ?', a: 'Parce qu’il connaît le bon tuyau.', pose: 'jeu' },
  { q: 'Que dit un joueur qui rate son gâteau ?', a: '« Pas grave, je recharge la partie. »', pose: 'jeu' },
  { q: 'Que dit un nuage à un autre nuage ?', a: '« Arrête de pleurer, tu vas mouiller tout le monde ! »', pose: 'pluie' },
  { q: 'Quel est le comble pour un météorologue ?', a: 'Avoir la tête dans les nuages.', pose: 'pluie' },
  { q: 'Comment appelle-t-on une chauve-souris avec une perruque ?', a: 'Une souris.', pose: 'deguisement' },
  { q: 'Quel est le super-pouvoir d’un parent ?', a: 'Trouver en deux secondes ce que tu cherches depuis une heure.', pose: 'heros' },
  { q: 'Pourquoi Superman porte-t-il un costume si serré ?', a: 'Parce que c’est du S.', pose: 'heros' },
  { q: 'Qu’est-ce qui monte et qui descend sans jamais bouger ?', a: 'Un escalier.' },
  { q: 'Plus j’ai de gardiens, moins je suis gardé. Qui suis-je ?', a: 'Un secret.', pose: 'deguisement' },
  { q: 'Qu’est-ce qui t’appartient mais que les autres utilisent plus que toi ?', a: 'Ton prénom.', pose: 'notes' },
  { q: 'Qu’est-ce qui est plein de trous mais retient l’eau ?', a: 'Une éponge.', pose: 'eau' },
  { q: 'Qu’est-ce qui peut faire le tour du monde en restant dans son coin ?', a: 'Un timbre.', pose: 'voyage' },
  { q: 'Que fait un pizzaïolo zen quand on lui commande une pizza ?', a: 'Il respire, et il laisse reposer la pâte.', pose: 'zen' },
  { q: 'Quel est le comble pour un scénariste ?', a: 'Se faire des films.', pose: 'cinema' },
  { q: 'Pourquoi ne faut-il pas raconter de secret dans un champ de maïs ?', a: 'Parce qu’il y a des oreilles partout.' },
  { q: 'Pourquoi les vaches portent-elles des cloches ?', a: 'Parce que leurs cornes ne marchent pas.', pose: 'nature' },
];
