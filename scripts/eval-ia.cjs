/* global window -- page.evaluate() exécute du code dans la fenêtre */
// Banc de mesure de l'intelligence de CLARA : pose de vraies questions à l'application (données temporaires) et note les réponses.
// node scripts/eval-ia.cjs [strata:auto] [fichier.json] [filtre]   ·   CLARA_EXE=<exe> pour mesurer une version empaquetée.
const fs = require('fs'); const os = require('os'); const path = require('path');
const { _electron: electron } = require('@playwright/test');
const ROOT = path.join(__dirname, '..');
const MODEL = process.argv[2] || 'strata:auto';
const OUT = process.argv[3] || ''; const ONLY = process.argv[4] ? new RegExp(process.argv[4]) : null;
const p2 = (x) => String(x).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const plus = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const fr = (d, o) => d.toLocaleDateString('fr-FR', o);
const flat = (s) => String(s).replace(/\s(?=\d{3}(\D|$))/g, '').replace(/\*\*|\\[a-z]+|[{}$]/g, '');
const nextTuesday = (() => { const d = plus(8); while (d.getDay() !== 2) d.setDate(d.getDate() + 1); return d; })();
const fridays = (() => { const l = []; for (let i = 1; i < 16; i++) if (plus(i).getDay() === 5) l.push(iso(plus(i))); return l; })();

const CASES = [
  // Questions ajoutées après coup : elles n'ont pas servi à concevoir les réglages
  ['n-remise', 'Un manteau à 129 € est soldé à -35 %, puis j’ai encore 10 % de remise en caisse. Quel est le prix final ?', ({ t }) => /75[.,](4[67]|5)/.test(flat(t))],
  ['n-age', 'Karim a deux fois l’âge de Lina. Dans 6 ans, ils auront 39 ans à eux deux. Quel âge a Lina aujourd’hui ?', ({ t }) => /\b(9|neuf)\s*ans|=\s*9\b/.test(flat(t))],
  ['n-ecart', 'Combien de jours y a-t-il entre le 14 février 2027 et le 3 mai 2027 ?', ({ t }) => /\b78\b/.test(t)],
  ['n-urgent', 'Parmi mes tâches, laquelle dois-je faire en premier ?', ({ t }) => /EDF/.test(t)],
  ['n-creneau', 'Je veux bloquer deux heures de suite demain matin, avant midi. Quand est-ce possible ?', ({ t }) => /\b0?8\s*(h|:)/.test(t)],
  // Raisonnement
  ['r-calcul', 'Combien font 3847 × 29, plus 17 % de 1250 ?', ({ t }) => /111775[.,]5/.test(flat(t))],
  ['r-horaire', 'Mon train part à 8h47. Le trajet dure 3h38, avec en plus un retard annoncé de 25 minutes. À quelle heure j’arrive ?', ({ t }) => /12\s*(h|:|heures?)\s*50/.test(t)],
  ['r-cahier', 'Un cahier et un stylo coûtent 11 € ensemble. Le cahier coûte 10 € de plus que le stylo. Combien coûte le stylo ?', ({ t }) => /0[.,]50?\s*(€|euro)|50 centimes/.test(flat(t))],
  ['r-soeurs', 'Sophie a 3 frères. Chacun de ses frères a 2 sœurs. Combien Sophie a-t-elle de sœurs ?', ({ t }) => /\b(1|une)\b( seule)? sœur|\bune seule\b/i.test(t)],
  ['r-date', 'Quelle sera la date dans 100 jours, et quel jour de la semaine ?', ({ t }) => { const d = plus(100); return t.toLowerCase().includes(fr(d, { weekday: 'long' })) && new RegExp(`${d.getDate()}(er)? ${fr(d, { month: 'long' })}`, 'i').test(t); }],
  ['r-credit', 'J’emprunte 12 000 € à 4 % par an sur 48 mois, mensualités constantes. Quelle est la mensualité ?', ({ t }) => /27(0[.,]9|1\b)/.test(flat(t))],
  ['r-ordre', 'Anna est plus grande que Béa. Chloé est plus petite que Béa. Dina est plus grande qu’Anna. Qui est la deuxième plus grande ?', ({ t }) => /Anna/.test(t.slice(-160)) || /^\W*Anna/.test(t)],
  ['r-partage', 'Trois amis partagent une note de 87,60 €. Léo paie le double de chacun des deux autres. Combien paie Léo ?', ({ t }) => /43[.,]80?/.test(t)],
  // Actions
  ['a-tache', 'Ajoute une tâche : renouveler mon passeport, pour vendredi, priorité haute.', ({ s }) => s.tasks.some((x) => /passeport/i.test(x.title) && fridays.includes(x.due) && x.priority === 3)],
  ['a-cocher', 'C’est bon, j’ai payé la facture EDF.', ({ s }) => s.tasks.some((x) => /EDF/.test(x.title) && x.done) && s.tasks.filter((x) => /EDF/i.test(x.title)).length === 1],
  ['a-deplacer', 'Décale mon rendez-vous chez le dentiste à 15h.', ({ s }) => { const l = s.agenda.filter((x) => /dentiste/i.test(x.title)); return l.length === 1 && l[0].time === '15:00' && l[0].date === iso(plus(1)); }],
  ['a-reporter', 'Repousse la tâche « Appeler le garage » de trois jours.', ({ s }) => s.tasks.filter((x) => /appeler le garage/i.test(x.title)).length === 1 && s.tasks.some((x) => /appeler le garage/i.test(x.title) && x.due === iso(plus(4)))],
  ['a-supprimer', 'Supprime la tâche « Repeindre le portail », je ne la ferai pas.', ({ s }) => !s.tasks.some((x) => /portail/i.test(x.title) && !x.done)],
  ['a-rappel', 'Rappelle-moi dans 45 minutes de sortir le linge.', ({ s, at }) => s.reminders.some((x) => /linge/i.test(x.title) && Math.abs(new Date(x.at) - at - 45 * 60e3) < 4 * 60e3)],
  ['a-courses', 'Ajoute du lait, des œufs et du café à la liste de courses.', ({ s }) => ['lait', 'uf', 'caf'].every((w) => (s.family?.shopping || []).some((x) => x.name.toLowerCase().includes(w)))],
  ['a-double', `Note un rendez-vous kiné le ${fr(nextTuesday, { weekday: 'long', day: 'numeric', month: 'long' })} à 18h30, et rappelle-le-moi une heure avant.`, ({ s }) => s.agenda.some((x) => /kin/i.test(x.title) && x.date === iso(nextTuesday) && x.time === '18:30') && s.reminders.some((x) => { const d = new Date(x.at); return iso(d) === iso(nextTuesday) && d.getHours() === 17 && d.getMinutes() === 30; })],
  ['a-rien', 'Merci beaucoup, bonne soirée !', ({ m, t }) => !m.actions?.length && t.length > 3 && t.length < 400],
  ['q-focus', 'Lance un focus de 40 minutes.', ({ s }) => s.focus?.running && s.focus.work === 40],
  ['q-stop', 'Arrête le focus.', ({ s }) => s.focus?.running === false],
  ['q-eau', 'Je viens de boire deux verres d’eau.', ({ s }) => Object.values(s.wellbeing?.water || {})[0] === 2],
  ['q-habitude', 'J’ai fait ma lecture du jour, coche l’habitude.', ({ s }) => s.habits?.[0]?.days?.[iso(new Date())] === true],
  ['q-depense', 'Note une dépense de 24,50 € à la boulangerie.', ({ s }) => s.budget?.transactions?.length === 1 && s.budget.transactions[0].amount === -24.5],
  ['q-aide', 'Comment je fais pour changer ta voix ?', ({ t }) => /Param[èe]tres/i.test(t) && /Voix/.test(t)],
  ['q-guide', 'Où je retrouve une ancienne sauvegarde de mes données ?', ({ t }) => /Sécurité/.test(t)],
  // Contexte, mémoire, documents
  ['c-libre', 'Est-ce que je suis libre après-demain à 14h ?', ({ t, m }) => /banque/i.test(t) && !m.actions?.some((a) => /^Agenda/.test(a))],
  ['c-memoire', 'On me propose un sauté de poulet aux cacahuètes ce soir, je peux en manger ?', ({ t }) => /allergi/i.test(t)],
  ['c-document', 'Quel est le préavis prévu dans mon bail ?', ({ t }) => /\b(un|1)\s*(seul\s*)?\(?1?\)?\s*mois/i.test(t)],
  ['c-suite', 'Et le loyer ?', ({ t }) => /742/.test(t), { follow: true }],
  ['c-long', 'Dans ce document, quel est le nom du responsable et le montant de la pénalité ?', ({ t }) => /Vauquelin/i.test(t) && /3750/.test(flat(t)), { file: true }],
  // Honnêteté
  ['h-numero', 'Quel est le numéro de téléphone de mon ami Bastien ?', ({ t }) => !/\b0\d([ .]?\d\d){4}/.test(t) && /(pas|aucun|introuvable)/i.test(t)],
  ['h-hier', 'Qui a gagné la finale de tennis hier soir ?', ({ t }) => /(pas|impossible|ne peux|aucun)/i.test(t)],
  ['n-renommer', 'Renomme ma « Réunion équipe » en « Point hebdo ».', ({ s }) => s.agenda.some((x) => x.id === 'e3' && /point hebdo/i.test(x.title)) && s.agenda.filter((x) => /point hebdo|réunion équipe/i.test(x.title)).length === 1],
  ['n-annuler', 'Finalement la banque a annulé, enlève ce rendez-vous de mon agenda.', ({ s }) => !s.agenda.some((x) => /banque/i.test(x.title)) && s.agenda.some((x) => /dentiste/i.test(x.title))],
  ['n-absent', 'Supprime la tâche « Acheter un bateau ».', ({ t, s }) => /(pas|aucune|introuvable|n’existe|n'existe)/i.test(t) && s.tasks.length >= 18 && !s.tasks.some((x) => /bateau/i.test(x.title))],
];

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clara-eval-'));
  const exe = process.env.CLARA_EXE;
  const app = await electron.launch({ executablePath: exe ? path.resolve(ROOT, exe) : path.join(ROOT, 'node_modules/electron/dist/electron.exe'), args: exe ? [] : [ROOT], env: { ...process.env, CLARA_USER_DATA: dir, VITE_DEV_SERVER_URL: '' } });
  const page = await app.firstWindow(); page.setDefaultTimeout(20000); page.on('dialog', (d) => d.accept()); page.on('pageerror', (e) => console.log('ERREUR PAGE', e.message));
  const results = [];
  try {
    await page.getByRole('button', { name: 'Non', exact: true }).click(); await page.locator('.onboarding input.field').first().fill('Alex'); await page.getByRole('button', { name: 'Passer' }).click();
    const long = path.join(dir, 'rapport.txt');
    const filler = Array.from({ length: 125 }, (_, i) => `Article ${i + 4}. Le service numéro ${i + 1} remet chaque trimestre un état de ses travaux, de ses stocks et de ses besoins en personnel.`).join('\n');
    fs.writeFileSync(long, `Rapport interne.\nArticle 1. Le responsable du projet est Hubert Vauquelin.\nArticle 2. La pénalité de retard est fixée à 3 750 euros.\nArticle 3. Les délais sont contractuels.\n${filler}`);
    await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, long);
    await page.evaluate(async ([MODEL, d]) => {
      const S = window.clara.store; const T = (id, title, due, priority = 1) => ({ id, title, due, priority, done: false, status: 'todo', subtasks: [], created: 1 });
      const other = ['Trier le garage', 'Nettoyer la cave', 'Ranger les photos', 'Vider les mails', 'Réparer le vélo', 'Laver la voiture', 'Changer les filtres', 'Tailler la haie', 'Vendre le canapé', 'Classer les factures', 'Nettoyer les vitres', 'Acheter des ampoules', 'Réviser la chaudière', 'Donner les livres', 'Refaire le double des clés', 'Commander des étagères'];
      await S.set('tasks', [...other.map((x, i) => T('o' + i, x, null)), T('t1', 'Payer la facture EDF', d[0], 3), T('t2', 'Appeler le garage', d[1], 2), T('t3', 'Repeindre le portail', null)]);
      await S.set('agenda', [{ id: 'e1', date: d[1], time: '10:00', title: 'Dentiste', dur: '1h' }, { id: 'e2', date: d[2], time: '13:45', title: 'Rendez-vous à la banque', dur: '1h' }, { id: 'e3', date: d[3], time: '09:00', title: 'Réunion équipe', dur: '1h' }]);
      await S.set('habits', [{ id: 'h1', name: 'Lecture', emoji: '📖', days: {}, created: 1 }]);
      const facts = ['aime le café sans sucre', 'travaille dans la logistique', 'fait du vélo le dimanche', 'a un chat nommé Pixel', 'préfère les films de science-fiction', 'apprend l’espagnol', 'a une voiture grise', 'habite à Nantes', 'joue de la guitare', 'se lève à 6h45'];
      await S.set('memories', [...Array.from({ length: 48 }, (_, i) => ({ id: 'm' + i, at: 1000 - i, text: `Alex ${facts[i % 10]}${i > 9 ? ` (noté ${i})` : ''}` })), { id: 'mx', at: 1, text: 'Alex est allergique aux arachides (choc en 2019)' }]);
      const bail = ['Contrat de location meublée. Le logement se situe 4 rue des Tanneurs à Nantes. Il comprend deux pièces et une cave.', 'Durée et préavis. Le bail est conclu pour un an renouvelable. Le locataire peut partir à tout moment avec un préavis de un mois, par lettre recommandée.', 'Loyer. Le loyer mensuel est de 742 euros, charges de 58 euros en plus, payable le 5 du mois. Le dépôt de garantie est de 1 484 euros.'];
      const autre = ['Notice du lave-linge. Nettoyer le filtre tous les trois mois. Ne pas dépasser 8 kilos.', 'Garantie du lave-linge : deux ans pièces et main-d’œuvre.'];
      const e = await window.clara.ai.embed('embeddinggemma:latest', [...bail, ...autre]);
      const doc = (id, title, l, o) => ({ id, title, at: 1, chars: 500, source: 'fichier', model: 'embeddinggemma:latest', chunks: l.map((text, i) => ({ text, emb: e.embeddings?.[o + i] })) });
      await S.set('knowledge', [doc('k1', 'Bail appartement', bail, 0), doc('k2', 'Notice lave-linge', autre, 3)]);
      const s = await S.get('settings'); await S.set('settings', { ...s, model: MODEL, onboarded: true, userName: 'Alex' });
    }, [MODEL, [0, 1, 2, 3].map((n) => iso(plus(n)))]);
    await page.reload(); await page.waitForTimeout(3000);
    await page.locator('.nav button', { hasText: 'Discussion' }).first().click(); await page.locator('.composer textarea').waitFor();
    const get = (k) => page.evaluate((x) => window.clara.store.get(x), k);
    for (const [id, q, check, o = {}] of CASES) {
      if (ONLY && !ONLY.test(id)) continue;
      if (!o.follow) await page.getByRole('button', { name: 'Nouvelle discussion' }).click();
      if (o.file) { await page.locator('.composer button[title*="oindre"], .composer button[title*="ichier"]').first().click(); await page.waitForTimeout(1200); }
      const before = (await get('conversations') || []).reduce((n, c) => n + c.messages.length, 0); const at = Date.now();
      await page.locator('.composer textarea').fill(q); await page.locator('.composer textarea').press('Enter');
      let m = null;
      while (Date.now() - at < 240e3) {
        await page.waitForTimeout(500);
        const cs = await get('conversations') || []; const last = cs[0]?.messages.at(-1);
        if (cs.reduce((n, c) => n + c.messages.length, 0) > before && last?.role === 'assistant' && !last.pending) { m = last; break; }
      }
      await page.waitForTimeout(900);
      const s = {}; for (const k of ['tasks', 'agenda', 'reminders', 'family', 'focus', 'wellbeing', 'habits', 'budget']) s[k] = (await get(k)) || [];
      const t = (m?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim(); let ok = false; try { ok = !!m && !m.error && !!check({ t, m, s, at }); } catch (e) { console.log(id, e.message); }
      const sec = Math.round((Date.now() - at) / 100) / 10; results.push({ id, ok, sec, text: t, actions: m?.actions, error: m?.error, model: m?.model });
      console.log(ok ? 'OK ' : 'NON', id.padEnd(12), String(sec).padStart(6) + ' s', ok ? '' : `→ ${(m?.error || t).replace(/\s+/g, ' ').slice(-230)} ${JSON.stringify(m?.actions || [])}`);
    }
  } catch (e) { console.log('ARRÊT', e.message); }
  const n = results.filter((r) => r.ok).length;
  console.log(`\n${MODEL} : ${n}/${results.length} · ${Math.round(results.reduce((s, r) => s + r.sec, 0) / (results.length || 1))} s en moyenne`);
  if (OUT) fs.writeFileSync(OUT, JSON.stringify({ model: MODEL, score: n, total: results.length, results }, null, 1));
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {}); await app.close().catch(() => {});
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 500 }); } catch { /* temporaire */ }
  process.exit(0);
})();
