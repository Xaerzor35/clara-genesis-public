// Tests de bout en bout de l'application Windows.
// Chaque lancement utilise un dossier de données temporaire (CLARA_USER_DATA) : les vraies données ne sont jamais touchées.
import { test, expect, _electron as electron } from '@playwright/test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

/** Fausse Strata : un modèle et une réponse (texte, morceaux ou appel d'outil) par demande. Les demandes reçues sont gardées, sans les lectures d'avance (« Bonjour CLARA. », « Merci CLARA. »), comptées dans `primed`. */
const fakeStrata = async (answer, { key = '', pause = 0, slowStart = 0 } = {}) => {
  const asked = []; const primed = [];
  const srv = http.createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    if (key && req.headers.authorization !== `Bearer ${key}`) { res.writeHead(401); res.end('{}'); return; }
    if (req.url === '/v1/models') { res.end(JSON.stringify({ data: [{ id: 'Qwen4-35B-A3B', context_length: 65536 }] })); return; }
    const q = JSON.parse(b); const last = q.messages.at(-1); const hello = /^(Bonjour|Merci) CLARA\.$/.test(last.content);
    if (!hello) asked.push(q); else if (slowStart && /^Bonjour/.test(last.content)) await new Promise((ok) => setTimeout(ok, slowStart)); // première lecture des consignes
    for (const x of [hello ? 'Bonjour !' : answer(last)].flat()) {
      res.write(`data: ${JSON.stringify({ choices: [{ delta: typeof x === 'string' ? { content: x } : { tool_calls: [{ index: 0, function: x }] } }] })}\n\n`);
      if (pause) await new Promise((ok) => setTimeout(ok, pause));
    }
    res.end('data: [DONE]\n\n'); if (hello) primed.push(q);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  return { asked, primed, url: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((ok) => { srv.close(ok); srv.closeAllConnections(); }) };
};

const ROOT = path.resolve(import.meta.dirname, '..');
let app;
let page;
let dataDir;

test.beforeAll(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clara-test-'));
  // CLARA_EXE=release\win-unpacked\CLARA-Genesis-Local.exe → teste la version empaquetée (installateur)
  const packaged = process.env.CLARA_EXE;
  app = await electron.launch({
    executablePath: packaged || path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe'),
    // CLARA_STRATA_URL : adresse où rien ne répond, pour ne jamais faire travailler la vraie Strata
    // CLARA_ARGS=--disable-gpu → comme un PC sans carte graphique (et comme la CI GitHub)
    args: [...(packaged ? [] : [ROOT]), ...(process.env.CLARA_ARGS || '').split(' ').filter(Boolean)],
    env: { ...process.env, CLARA_USER_DATA: dataDir, CLARA_STRATA_URL: 'http://127.0.0.1:9', VITE_DEV_SERVER_URL: '' },
  });
  page = await app.firstWindow();
  // Sur la CI GitHub : journaux de l'application (erreurs, plantages, fenêtres) pour comprendre un échec à distance
  if (process.env.CI) {
    const log = (...a) => console.log('[app]', ...a);
    app.process().stderr?.on('data', (d) => log('stderr', String(d).trim().slice(0, 400)));
    app.on('window', (w) => log('fenêtre', w.url()));
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log('console', m.type(), m.text().slice(0, 300)); });
    page.on('pageerror', (e) => log('pageerror', e.message));
    page.on('crash', () => log('PLANTAGE du rendu'));
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) log('navigation', f.url()); });
  }
  await page.waitForLoadState('domcontentloaded');
});

test.afterAll(async () => {
  await app?.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  await app?.close().catch(() => {});
  // Windows libère les fichiers avec un léger délai : on réessaie, sans faire échouer les tests
  try { fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch { /* dossier temporaire */ }
});

// En cas d'échec : capture de la fenêtre (jointe au rapport de la CI GitHub)
test.afterEach(async ({}, info) => { // eslint-disable-line no-empty-pattern -- Playwright exige un objet déstructuré
  if (info.status !== info.expectedStatus && page) await page.screenshot({ path: info.outputPath('fenetre.png') }).catch(() => {});
});

/** Ouvre un onglet, au besoin par le menu « Plus ». */
const openTab = async (name) => {
  const b = page.locator('.tabs button', { hasText: name });
  const more = page.locator('.tabs-more > button');
  await expect(b.or(more).first()).toBeVisible();
  if (!(await b.count())) await more.click();
  await b.first().click();
};
const nav = (label) => page.locator('.nav-row > button:not(.nav-star)', { hasText: label }).first();

test('démarre et affiche le premier lancement guidé', async () => {
  await expect(page).toHaveTitle(/C\.L\.A\.R\.A/);
  const onboarding = page.locator('.onboarding');
  await expect(onboarding).toBeVisible();
  // Le tutoriel est proposé d'abord : « Oui » ouvre le guide PDF (lecteur simulé ici), puis l'étape 1 s'affiche
  await expect(onboarding).toContainText('Voulez-vous voir le tutoriel');
  await app.evaluate(({ shell }) => { globalThis.opened = []; globalThis.realOpen = shell.openPath; shell.openPath = async (f) => { globalThis.opened.push(f); return globalThis.opened.length === 1 ? 'Aucun lecteur' : ''; }; });
  await onboarding.getByRole('button', { name: 'Oui', exact: true }).click();
  await expect(onboarding.getByRole('alert')).toContainText('Aucun lecteur'); // échec signalé, la question reste
  await onboarding.getByRole('button', { name: 'Oui', exact: true }).click();
  await expect(onboarding).toContainText('Bienvenue');
  const opened = await app.evaluate(({ shell }) => { shell.openPath = globalThis.realOpen; return globalThis.opened; });
  expect(opened[1]).toMatch(/CLARA-Genesis-Guide-complet\.pdf$/);
  expect(fs.existsSync(opened[1])).toBe(true);
  // Nouvelle fenêtre : « Non » mène directement à l'étape 1
  await page.reload();
  await onboarding.getByRole('button', { name: 'Non', exact: true }).click();
  await onboarding.locator('input.field').first().fill('Testeur');
  await page.getByRole('button', { name: 'Passer' }).click();
  await expect(onboarding).toHaveCount(0);
  await expect(page.locator('.hero2 .hello')).toContainText('Testeur');
});

test('tutoriel : proposé une seule fois à qui utilisait déjà CLARA', async () => {
  const old = await page.evaluate(async () => { const st = window.clara.store; const s = await st.get('settings'); const { guideAsked, ...rest } = s; await st.set('settings', { ...rest, lastSeenVersion: '2.27.0' }); return guideAsked; });
  expect(old).toBe(true); // déjà répondu au premier lancement
  await page.reload();
  const ask = page.locator('.ob-intro');
  await expect(ask).toContainText('Voulez-vous voir le tutoriel');
  await expect(page.locator('.whatsnew')).toHaveCount(0); // « Quoi de neuf » attend la réponse
  await ask.getByRole('button', { name: 'Non', exact: true }).click();
  await expect(ask).toHaveCount(0);
  await page.locator('.whatsnew').getByRole('button', { name: 'C\'est noté' }).click();
  await expect.poll(() => page.evaluate(async () => (await window.clara.store.get('settings')).guideAsked)).toBe(true);
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator('.hero2 .hello')).toContainText('Testeur');
  await page.waitForTimeout(800);
  await expect(page.locator('.ob-intro')).toHaveCount(0);
});

test('menu : les groupes se déplient, un favori passe en tête', async () => {
  const shut = page.locator('.nav-section[aria-expanded="false"]');
  await expect(shut).toHaveCount(3);
  while (await shut.count()) await shut.first().click(); // dépliés pour toute la suite (choix enregistré)
  const star = () => page.locator('.nav-row', { hasText: 'Photos' }).locator('.nav-star');
  await page.locator('.nav-row', { hasText: 'Photos' }).hover();
  await star().click();
  await expect(page.locator('.nav-row').first()).toContainText('Photos');
  await page.locator('.nav-row').first().hover();
  await star().click();
  await expect(page.locator('.nav-row').first()).toContainText('Accueil');
});

test('toutes les pages s’ouvrent sans plantage', async () => {
  const labels = await page.locator('.nav-row > button:not(.nav-star)').allInnerTexts();
  expect(labels.length).toBeGreaterThanOrEqual(18);
  for (const raw of labels) {
    const label = raw.split('\n')[0].trim();
    if (process.env.CI) console.log('[page]', label, new Date().toISOString().slice(11, 19));
    await nav(label).click();
    await expect(page.locator('.crash'), `page « ${label} »`).toHaveCount(0);
    await expect(page.locator('.main')).not.toBeEmpty();
  }
});

test('ajoute une tâche puis la retrouve dans le tableau de bord', async () => {
  await nav('Tâches').click();
  await page.getByPlaceholder('Ajouter une tâche…').fill('Tâche de test automatique');
  await page.getByPlaceholder('Ajouter une tâche…').press('Enter');
  const item = page.locator('.task', { hasText: 'Tâche de test automatique' });
  await expect(item).toBeVisible();
  await item.locator('.check').click();
  await nav('Tableau de bord').click();
  await expect(page.locator('.stat-tile').first()).toContainText('1');
});

test('supprimer une tâche puis « Annuler » la restaure', async () => {
  await nav('Tâches').click();
  await page.getByPlaceholder('Ajouter une tâche…').fill('Tâche à restaurer');
  await page.getByPlaceholder('Ajouter une tâche…').press('Enter');
  const item = page.locator('.task', { hasText: 'Tâche à restaurer' });
  await item.getByTitle('Supprimer').click();
  await expect(item).toHaveCount(0);
  await page.locator('.undo-btn', { hasText: 'Annuler' }).click(); // une notification peut s'afficher en même temps
  await expect(page.locator('.task', { hasText: 'Tâche à restaurer' })).toBeVisible();
});

test('crée une note et la relie à une autre', async () => {
  await nav('Notes').click();
  await page.getByRole('button', { name: /Nouvelle note/ }).click();
  await page.locator('.note-bar .title-input').fill('Idées vacances');
  await page.locator('.note-text').fill('Penser à [[Liste de bagages]]');
  await page.getByRole('button', { name: /Lire/ }).click();
  await page.locator('.wikilink', { hasText: 'Liste de bagages' }).click();
  await expect(page.locator('.note-bar .title-input')).toHaveValue('Liste de bagages');
  await expect(page.locator('.note-item')).toHaveCount(2);
});

test('éditeur de notes : liste continuée, case cochée, annulation', async () => {
  await nav('Notes').click();
  await page.getByRole('button', { name: /Nouvelle note/ }).click();
  const ed = page.locator('.note-text');
  await ed.click();
  for (const k of ['- [ ] pain', 'éclair']) { await page.keyboard.type(k); await page.keyboard.press('Enter'); }
  await page.keyboard.press('Enter'); // puce vide : la liste s'arrête
  await page.keyboard.type('fin');
  await expect(ed.locator('.ln')).toHaveText(['- [ ] pain', '- [ ] éclair', 'fin']);
  await ed.locator('.box').first().click();
  await expect(ed.locator('.ln').first()).toHaveText('- [x] pain');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await expect(ed).toHaveText('');
  await page.keyboard.press('Control+z');
  await expect(ed.locator('.ln')).toHaveCount(3);
  await page.locator('.note-bar [title="Supprimer"]').click();
});

test('agenda : le calendrier de CLARA remplit la date du rendez-vous', async () => {
  await nav('Agenda').click();
  await page.getByRole('button', { name: 'Rendez-vous' }).click();
  await page.getByPlaceholder(/Titre de l/).fill('Rendez-vous du calendrier');
  const date = page.locator('.page input[type=date]').first();
  const box = await date.boundingBox();
  await page.mouse.click(box.x + box.width - 14, box.y + box.height / 2);
  await page.locator('.dp-quick button', { hasText: 'Demain' }).click();
  const tomorrow = await page.evaluate(() => { const d = new Date(Date.now() + 86400000); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, '0')).join('-'); });
  await expect(date).toHaveValue(tomorrow);
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect.poll(() => page.evaluate(async () => (await window.clara.store.get('agenda'))?.find((e) => e.title === 'Rendez-vous du calendrier')?.date)).toBe(tomorrow);
});

test('discussion : façon de répondre choisie, conseils affichés', async () => {
  await nav('Discussion').click();
  await page.getByRole('button', { name: /Nouvelle discussion/ }).first().click();
  await page.locator('.chat-tips summary').click();
  await expect(page.locator('.chat-tips li')).toHaveCount(5);
  const choice = (name) => page.locator('.rt-panel label').filter({ has: page.locator('b', { hasText: new RegExp(`^${name}$`) }) });
  await page.locator('.reply-tune summary').click();
  await choice('Idées').click();
  await choice('Concis').click();
  await expect.poll(() => page.evaluate(async () => { const s = await window.clara.store.get('settings'); return `${s.chatMode}/${s.replyDetail}`; })).toBe('idees/concis');
  await page.keyboard.press('Escape');
  await expect(page.locator('.reply-tune')).not.toHaveAttribute('open', '');
  await page.locator('.reply-tune summary').click();
  for (const t of ['Dialogue libre', 'Standard']) await choice(t).click();
  await page.keyboard.press('Escape');
});

test('le bouton Retour remonte l’historique (onglets compris)', async () => {
  await nav('Agenda').click();
  await nav('Paramètres').click();
  await openTab('Apparence');
  await page.locator('.back-btn').click();
  await expect(page.locator('.tabs button.active')).toContainText('Général');
  await page.locator('.back-btn').click();
  await expect(page.locator('.nav button.active')).toContainText('Agenda');
});

test('le mode Focus démarre, s’affiche partout et s’arrête', async () => {
  await nav('Focus').click();
  await page.getByRole('button', { name: /Commencer/ }).click();
  await nav('Accueil').click();
  const bar = page.locator('.focus-bar');
  await expect(bar).toBeVisible();
  await bar.locator('.fb-btn').last().click();
  await expect(bar).toHaveCount(0);
});

test('le thème clair et l’accent s’appliquent', async () => {
  await nav('Paramètres').click();
  await openTab('Apparence');
  await page.locator('.theme-card', { hasText: 'Clair' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.locator('.theme-card', { hasText: 'Sombre' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('humeurs : choix dans Apparence, appliqué à la discussion', async () => {
  await page.locator('.clara-moods .clara-face', { hasText: 'Joyeuse' }).click();
  await expect(page.locator('.clara-moods .clara-face.on')).toHaveText(/Joyeuse/);
  await expect(page.locator('.clara-moods img')).toHaveCount(16);
  await page.locator('.clara-moods .clara-face', { hasText: 'Bienveillante' }).click();
  // Les 4 boutons de la bannière se choisissent
  await page.locator('.banner-actions-pick select').first().selectOption('focus');
  await nav('Accueil').click();
  await expect(page.locator('.hero2 .hx-btn').first()).toHaveText('Focus');
  await nav('Paramètres').click();
  await openTab('Apparence');
  await page.locator('.banner-actions-pick select').first().selectOption('comprendre');
});

test('petit robot : raconte une blague, en raconte une autre, s’en va avec Échap', async () => {
  const robot = page.locator('.joke');
  await page.getByRole('button', { name: 'Une blague maintenant' }).click();
  await expect(robot).toContainText('Psst');
  await expect(robot.locator('.punch')).toBeVisible({ timeout: 12000 });
  expect(await robot.locator('img').evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
  const first = await robot.locator('.punch').innerText();
  await robot.getByRole('button', { name: 'Chatouiller le robot' }).click();
  await expect(robot.locator('img')).toHaveAttribute('src', /surprise|rires/);
  await robot.getByRole('button', { name: 'Une autre' }).click();
  await expect(robot.locator('.punch')).toHaveCount(0);
  await expect(robot.locator('.punch')).toBeVisible({ timeout: 12000 });
  expect(await robot.locator('.punch').innerText()).not.toBe(first);
  await page.keyboard.press('Escape');
  await expect(robot).toHaveCount(0);
  // Coupé pour la suite : il ne doit pas apparaître pendant un autre test
  const pace = page.getByRole('group', { name: 'Fréquence des blagues' });
  await pace.getByRole('button', { name: 'Jamais' }).click();
  await expect(pace.getByRole('button', { name: 'Jamais' })).toHaveAttribute('aria-pressed', 'true');
});

test('bannière d’accueil : 4 actions, question, journée', async () => {
  await nav('Accueil').click();
  const hero = page.locator('.hero2');
  await expect(hero.locator('.hx-btn')).toHaveCount(4);
  await expect(hero.locator('.hero2-status')).toContainText(/Local|En ligne/);
  await expect(hero.locator('.day-next .db-track u')).toHaveCount(1);
  await expect(hero.locator('.day-todo')).toBeVisible();
  await expect(page.locator('.home .gauges')).toBeVisible(); // l'état du PC est sous la bannière
  // Raccourcis : 8 affichés, tous sur demande
  await expect(page.locator('.shortcuts .tile')).toHaveCount(8);
  await page.getByRole('button', { name: 'Voir les 20' }).click();
  await expect(page.locator('.shortcuts .tile')).toHaveCount(20);
  await page.getByRole('button', { name: 'Voir moins' }).click();
  // La zone de question et les tâches du jour ne sont pas répétées sous la bannière
  await expect(page.locator('.home .prompt')).toHaveCount(0);
  await hero.locator('.hero2-prompt input').fill('test');
  await expect(hero.locator('.hero2-prompt .go')).toBeEnabled();
  await hero.locator('.hero2-prompt input').fill('');
});

test('aide : bouton « ? », fiche de la page et recherche', async () => {
  await nav('Accueil').click();
  await page.getByTitle('Aide de cette page (F1)').click();
  const help = page.getByRole('dialog', { name: 'Aide de CLARA' });
  await expect(help.locator('h3')).toHaveText('L’écran d’accueil');
  await help.getByLabel('Chercher dans l’aide').fill('créer une routine');
  await expect(help.locator('h3')).toHaveText('Routines et file de nuit');
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await page.keyboard.press('F1'); await expect(help).toBeVisible(); await page.keyboard.press('F1'); await expect(help).toHaveCount(0);
});

test('pages vides : un exemple à essayer, rien de créé sans clic', async () => {
  await nav('Papiers').click();
  await page.getByRole('button', { name: 'Voir un exemple' }).click();
  const card = page.locator('.paper', { hasText: 'Assurance du Phare' });
  await expect(card).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await card.getByTitle('Retirer').click();
  await expect(card).toHaveCount(0);
  await nav('Veille').click();
  await page.getByRole('button', { name: 'Sorties au cinéma' }).click();
  await expect(page.getByPlaceholder(/Prix de l’électricité/)).toHaveValue('Sorties au cinéma');
  await expect(page.locator('.watch')).toHaveCount(0); // seulement prérempli
  await page.getByRole('button', { name: 'Annuler' }).click();
  await nav('Connaissances').click();
  await expect(page.getByRole('button', { name: 'Essayer avec un exemple' })).toBeVisible();
  await nav('Accueil').click();
});

test('mode mains libres : HUD, variantes α β γ, Échap pour quitter', async () => {
  page.once('dialog', (d) => d.accept()); // accord vocal (rien n'est téléchargé tant qu'on ne parle pas)
  await page.locator('.hud-launch').click();
  const hud = page.locator('.hud');
  await expect(hud).toBeVisible();
  await expect(hud).toHaveClass(/v-cockpit/);
  await expect(hud.locator('.hex')).toHaveCount(7);
  await expect(hud.locator('.hud-line .hl-now')).toHaveCount(1);
  await expect(hud.locator('.hud-next')).toBeVisible();
  await expect(hud.locator('.hud-rings .ring-gauge')).toHaveCount(3);
  await expect(hud.locator('.hud-bars')).toHaveCount(0); // plus de doublon avec les anneaux
  await expect(hud).not.toHaveClass(/boot/);
  await expect(hud.locator('.hud-clock b')).toHaveText(/\d{2}:\d{2}:\d{2}/);
  await hud.locator('.hud-variants button', { hasText: 'Opérationnel' }).click();
  await expect(hud).toHaveClass(/v-ops/);
  await expect(hud.locator('.hud-sidenav button')).toHaveCount(6);
  await expect(hud.locator('.hud-bars .hb')).toHaveCount(3);
  await hud.locator('.hud-variants button', { hasText: 'Minimal' }).click();
  await expect(hud).toHaveClass(/v-minimal/);
  await expect(hud.locator('.hud-left')).toHaveCount(0);
  await hud.locator('.hud-variants button', { hasText: 'Cockpit' }).click();
  // Clavier : flèches pour passer d'un bouton hexagonal à l'autre
  await hud.locator('.hex').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(hud.locator('.hex').nth(1)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(hud.locator('.hex').last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(hud).toHaveCount(0);
});

test('tableau de bord : bandeau HUD avec carte d’état et jauges', async () => {
  await nav('Tableau de bord').click();
  await expect(page.locator('.hud-strip .status-card')).toBeVisible();
  await expect(page.locator('.hud-strip .ring-gauge')).toHaveCount(3);
});

test('les données sont chiffrées sur le disque', async () => {
  await page.waitForTimeout(1500); // écriture différée
  const enc = path.join(dataDir, 'clara-data.enc');
  expect(fs.existsSync(enc)).toBe(true);
  expect(fs.readFileSync(enc).toString('latin1')).not.toContain('Testeur');
});

test('compagnon mobile : code obligatoire, puis accès à la liste de courses', async () => {
  const port = 18765; // port de test : ne gêne pas un CLARA déjà ouvert sur 8765
  await page.evaluate(async (p) => { const s = await window.clara.store.get('settings'); await window.clara.store.set('settings', { ...s, companionPort: p }); }, port);
  await page.reload(); // l'interface relit les réglages (sinon elle réécrirait l'ancien port)
  // Comme un utilisateur : Paramètres › Connexions › définir le code › activer
  await nav('Paramètres').click();
  await openTab('Connexions');
  await page.getByPlaceholder(/Code d.accès/).fill('246813');
  await page.getByRole('button', { name: /Définir le code/ }).click();
  await expect(page.getByRole('button', { name: /Changer le code/ })).toBeVisible();
  await page.locator('.opt', { hasText: 'Activer le compagnon mobile' }).locator('.switch').click();
  await expect.poll(() => page.evaluate(() => window.clara.companion.status().then((r) => r.running))).toBe(true);
  await expect(page.locator('.companion-urls')).toContainText(`https://`); // chiffré par défaut
  // Certificat créé par le PC lui-même : on l'accepte, comme le ferait l'utilisateur sur son téléphone
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
  const base = `https://127.0.0.1:${port}`;
  // Jumelage par QR code : code à usage unique
  const pairing = await page.evaluate(() => window.clara.companion.pair());
  expect(pairing.ok).toBe(true);
  const code = pairing.url.split('#pair=')[1];
  expect((await fetch(base + '/api/pair', { method: 'POST', body: JSON.stringify({ code }) })).status).toBe(200);
  expect((await fetch(base + '/api/pair', { method: 'POST', body: JSON.stringify({ code }) })).status).toBe(401); // usage unique
  expect((await fetch(base + '/')).status).toBe(200);
  // Installable sur l'écran d'accueil du téléphone
  expect((await (await fetch(base + '/manifest.webmanifest')).json()).short_name).toBe('CLARA');
  const icon = await fetch(base + '/icon-192.png');
  expect(icon.headers.get('content-type')).toBe('image/png');
  expect((await icon.arrayBuffer()).byteLength).toBeGreaterThan(500);
  expect((await fetch(base + '/api/summary')).status).toBe(401); // sans code : refusé
  expect((await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ pin: '0000' }) })).status).toBe(401);
  const { token } = await (await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ pin: '246813' }) })).json();
  const auth = { Authorization: 'Bearer ' + token };
  const after = await (await fetch(base + '/api/shopping', { method: 'POST', headers: auth, body: JSON.stringify({ name: 'Pain depuis le téléphone' }) })).json();
  expect(after.shopping.map((x) => x.name)).toContain('Pain depuis le téléphone');
  // Charte 2.0 : portrait « humeur » servi par le PC, carte d'état sur la page ; noms de fichiers contrôlés
  const moodImg = await fetch(base + '/mood/vigilante.webp');
  expect(moodImg.headers.get('content-type')).toBe('image/webp');
  expect((await fetch(base + '/mood/..%2F..%2Fpackage.webp')).status).not.toBe(200);
  expect(await (await fetch(base + '/')).text()).toContain('id="status"');
  expect(typeof (await (await fetch(base + '/api/summary', { headers: auth })).json()).late).toBe('number');
  // L'application se met à jour en direct
  await nav('Maison & Famille').click();
  await openTab('Liste de courses');
  await expect(page.locator('.item', { hasText: 'Pain depuis le téléphone' })).toBeVisible();
  // Certificat de confiance : téléchargeable, et il valide la connexion pour l'adresse du PC (sans désactiver la vérification)
  const der = Buffer.from(await (await fetch(base + '/clara-ca.crt')).arrayBuffer());
  const caPem = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
  const lanIp = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))\./.test(i.address))?.address;
  if (lanIp) {
    const tls = await import('tls');
    const verdict = await new Promise((res) => {
      const sock = tls.connect({ host: '127.0.0.1', port, ca: caPem, checkServerIdentity: (h, c) => tls.checkServerIdentity(lanIp, c) }, () => { res('ok'); sock.end(); });
      sock.on('error', (e) => res(e.code || e.message));
    });
    expect(verdict).toBe('ok');
  }
  // On coupe le compagnon par l'interface
  await nav('Paramètres').click();
  await openTab('Connexions');
  await page.locator('.opt', { hasText: 'Activer le compagnon mobile' }).locator('.switch').click();
  await expect.poll(() => page.evaluate(() => window.clara.companion.status().then((r) => r.running))).toBe(false);
});

test('synchronisation : fichier chiffré AES illisible sans la phrase secrète', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clara-sync-'));
  await page.evaluate(async (d) => {
    await window.clara.sync.setSecret('phrase-secrete-de-test');
    const s = await window.clara.store.get('settings');
    await window.clara.store.set('settings', { ...s, syncEnabled: true, syncFolder: d, syncEvery: 60 });
  }, dir);
  const r = await page.evaluate(() => window.clara.sync.now());
  expect(r.ok).toBe(true);
  const file = path.join(dir, 'clara-sync.bin');
  expect(fs.existsSync(file)).toBe(true);
  const raw = fs.readFileSync(file);
  expect(raw.subarray(0, 10).toString()).toBe('CLARASYNC1');
  expect(raw.toString('latin1')).not.toContain('Testeur');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('profil chiffré : données illisibles tant que le coffre est verrouillé', async () => {
  const r = await page.evaluate(async () => {
    const v = window.clara.vault;
    await window.clara.store.set('ptest1:tasks', [{ id: 'x', title: 'Secret de Léa' }]);
    const en = await v.enable('ptest1', '1357');
    await v.lock('ptest1');
    const locked = await window.clara.store.get('ptest1:tasks');
    const bad = await v.unlock('ptest1', '0000');
    const good = await v.unlock('ptest1', '1357');
    const open = await window.clara.store.get('ptest1:tasks');
    await v.lock('ptest1');
    const rec = await v.recover('ptest1', en.recoveryCode, '8642');
    const afterRec = await window.clara.store.get('ptest1:tasks');
    const oldPin = await v.unlock('ptest1', '1357');
    const off = await v.disable('ptest1', '8642');
    return { en: en.ok, code: !!en.recoveryCode, locked, bad: bad.ok, good: good.ok, title: open?.[0]?.title, rec: rec.ok, afterRec: afterRec?.[0]?.title, oldPin: oldPin.ok, off: off.ok, status: await v.status() };
  });
  expect(r).toMatchObject({ en: true, code: true, locked: undefined, bad: false, good: true, title: 'Secret de Léa', rec: true, afterRec: 'Secret de Léa', oldPin: false, off: true });
  expect(r.status.ptest1).toBeUndefined();
});

test('voix Chatterbox : état détecté sans rien télécharger', async () => {
  const st = await page.evaluate(() => window.clara.cb.status());
  expect(st.installed).toBe(false); // dossier de test vierge : rien d'installé
  expect(typeof st.gpu).toBe('boolean');
  expect(st).toHaveProperty('python');
  const r = await page.evaluate(() => window.clara.cb.speak('Bonjour', {}));
  expect(r.ok).toBe(false);
  expect(r.error).toMatch(/non installée/);
});

test('modèles en ligne : aucune clé par défaut, clé invalide refusée proprement', async () => {
  const st = await page.evaluate(() => window.clara.cloud.status());
  expect(Object.keys(st)).toEqual(['anthropic', 'openai', 'gemini', 'mistral']);
  expect(Object.values(st).every((p) => !p.hasKey)).toBe(true);
  const models = await page.evaluate(() => window.clara.ai.models());
  expect((models.models || []).some((m) => m.cloud)).toBe(false); // 100 % local tant qu'aucune clé n'est saisie
});
test('actions personnalisées : appel de l’adresse avec la précision échappée', async () => {
  const http = await import('http');
  let got = null;
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { got = { method: req.method, body: b }; res.end('ok'); }); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + srv.address().port + '/hook';
  const r = await page.evaluate(([u]) => window.clara.actions.run(u, 'POST', '{"piece": "{texte}"}', 'salon "bleu"'), [url]);
  srv.close();
  expect(r).toMatchObject({ ok: true, status: 200 });
  expect(got.method).toBe('POST');
  expect(JSON.parse(got.body)).toEqual({ piece: 'salon "bleu"' });
  const bad = await page.evaluate(() => window.clara.actions.run('file:///C:/Windows', 'GET'));
  expect(bad.ok).toBe(false);
});

test('mini-CLARA flottante : la bulle suit le réglage', async () => {
  const toggle = (on) => page.evaluate(async (v) => { const s = await window.clara.store.get('settings'); await window.clara.store.set('settings', { ...s, bubble: v }); }, on);
  await toggle(true);
  await expect.poll(() => app.windows().some((w) => w.url().endsWith('#bubble'))).toBe(true);
  const bubble = app.windows().find((w) => w.url().endsWith('#bubble'));
  await expect(bubble.locator('.mini-bubble img')).toBeVisible();
  // Humeur passagère : CLARA réfléchit → analytique ; écoute → attentive ; retour au repos
  await page.evaluate(() => window.clara.bubble.state('thinking'));
  await expect(bubble.locator('.mini-bubble')).toHaveClass(/st-thinking/);
  await expect(bubble.locator('.mini-bubble img')).toHaveAttribute('src', /mood-analytique/);
  await page.evaluate(() => window.clara.bubble.state('listening'));
  await expect(bubble.locator('.mini-bubble img')).toHaveAttribute('src', /mood-attentive/);
  await page.evaluate(() => window.clara.bubble.state('idle'));
  await expect(bubble.locator('.mini-bubble')).not.toHaveClass(/st-/);
  await toggle(false);
  await expect.poll(() => app.windows().some((w) => w.url().endsWith('#bubble'))).toBe(false);
});

test('secrets : jamais lisibles ni modifiables par l’interface', async () => {
  const r = await page.evaluate(async () => {
    const c = window.clara;
    const setOk = await c.store.set('cloudKeys', { anthropic: 'faux' });
    const tok = await c.update.token('jeton-de-test');
    const read = await Promise.all(['cloudKeys', 'companionPin', 'mailSecret', 'syncSecret', 'updateToken', 'mcpServers', 'telegramToken', 'discordToken'].map((k) => c.store.get(k)));
    const cleared = await c.update.token('');
    return { setOk, tok, read, cleared };
  });
  expect(r.setOk).toBe(false);
  expect(r.tok.hasToken).toBe(true);
  expect(r.read.every((v) => v === undefined)).toBe(true);
  expect(r.cleared.hasToken).toBe(false);
});

test('fichier de données abîmé : copie gardée, utilisateur prévenu, sauvegardes automatiques suspendues', async () => {
  fs.mkdirSync(path.join(dataDir, 'data'), { recursive: true }); fs.writeFileSync(path.join(dataDir, 'data', 'pzz_notes.enc'), 'pas des données');
  await app.evaluate(({ dialog }) => { globalThis.boxes = []; globalThis.realBox = dialog.showMessageBox; dialog.showMessageBox = async (...a) => { globalThis.boxes.push(a.at(-1)); return { response: 0 }; }; });
  try {
    expect(await page.evaluate(() => window.clara.store.get('pzz:notes'))).toBeUndefined();
    await expect.poll(() => app.evaluate(() => globalThis.boxes.length), { timeout: 8000 }).toBe(1);
    const box = await app.evaluate(() => globalThis.boxes[0]);
    expect(box.message).toMatch(/pas pu être lue/); expect(box.detail).toMatch(/vos notes/);
    expect(fs.readdirSync(path.join(dataDir, 'data')).some((f) => /^pzz_notes\.enc\.illisible-/.test(f))).toBe(true);
  } finally {
    await app.evaluate(({ dialog }) => { dialog.showMessageBox = globalThis.realBox; });
    for (const f of fs.readdirSync(path.join(dataDir, 'data')).filter((x) => x.startsWith('pzz_notes'))) fs.rmSync(path.join(dataDir, 'data', f), { force: true });
  }
});

test('pages web : adresses de ce PC et du réseau local refusées', async () => {
  const r = await page.evaluate(() => Promise.all(['http://127.0.0.1:47831/v1/models', 'http://192.168.1.1/', 'http://[::1]:8765/', 'http://localhost/', 'file:///C:/Windows/win.ini',
    // la même adresse écrite autrement (IPv6) : l'URL la récrit en hexadécimal
    'http://[::ffff:127.0.0.1]:47831/', 'http://[::ffff:192.168.1.1]/', 'http://[::7f00:1]/', 'http://[fe80::1]/'].map((u) => window.clara.web.fetch(u))));
  for (const x of r) expect(x.ok).toBe(false);
  expect(r[0].error).toMatch(/réseau local/);
});

test('import d’une sauvegarde : données remplacées, secrets de ce PC gardés', async () => {
  const file = path.join(dataDir, 'export-test.json');
  await app.evaluate(({ dialog }, f) => { globalThis.realDlg = [dialog.showSaveDialog, dialog.showOpenDialog]; dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, file);
  try {
    expect((await page.evaluate(() => window.clara.update.token('jeton-garde'))).hasToken).toBe(true);
    await page.evaluate(() => window.clara.store.export());
    const exp = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(JSON.stringify(exp)).not.toContain('jeton-garde'); // l'export n'emporte pas les secrets
    exp.tasks = [...(exp.tasks || []), { id: 'imp1', title: 'Tâche importée', done: false, created: 1, priority: 1, subtasks: [] }];
    fs.writeFileSync(file, JSON.stringify(exp));
    expect(await page.evaluate(() => window.clara.store.import())).toBe(true);
    expect((await page.evaluate(() => window.clara.store.get('tasks'))).some((t) => t.id === 'imp1')).toBe(true);
    expect((await page.evaluate(() => window.clara.update.token())).hasToken).toBe(true);
  } finally {
    await page.evaluate(() => window.clara.update.token(''));
    await app.evaluate(({ dialog }) => { [dialog.showSaveDialog, dialog.showOpenDialog] = globalThis.realDlg; });
    await page.reload();
  }
});

test('discussion quittée pendant une réponse : réponse gardée, plus de sablier', async () => {
  const srv = await fakeStrata(() => ['Début ', 'de ', 'la ', 'longue ', 'réponse ', 'qui ', 'ne ', 'finit ', 'pas'], { pause: 700 });
  const before = await page.evaluate(() => window.clara.store.get('settings'));
  try {
    await page.evaluate(([s, url]) => window.clara.store.set('settings', { ...s, strataUrl: url, warmup: false }), [before, srv.url]);
    await page.reload(); await nav('Discussion').click(); await page.getByRole('button', { name: /Nouvelle discussion/ }).click();
    const box = page.locator('.composer textarea');
    await box.fill('Raconte-moi une histoire très longue'); await box.press('Enter');
    await expect(page.locator('.msg.assistant .bubble').last()).toContainText('Début');
    await nav('Tâches').click();
    await expect.poll(async () => {
      const l = await page.evaluate(() => window.clara.store.get('conversations'));
      const m = l.find((c) => c.messages.some((x) => /histoire très longue/.test(x.content)))?.messages.at(-1);
      return m && !m.pending && /Début/.test(m.content) && /interrompue/.test(m.error || '');
    }, { timeout: 8000 }).toBe(true);
    await nav('Discussion').click();
    await expect(page.locator('.msg.assistant .cursor')).toHaveCount(0);
  } finally {
    await page.evaluate((s) => window.clara.store.set('settings', s), before); await page.reload(); await srv.close();
  }
});

test('discussion : ajuster la dernière réponse, langue des réponses, volume', async () => {
  const srv = await fakeStrata((m) => (/3 points clés/.test(m.content) ? 'Un. Deux. Trois.' : 'Le soleil donne de la lumière, les panneaux en font de l’électricité.'));
  const before = await page.evaluate(() => window.clara.store.get('settings'));
  try {
    await page.evaluate(([s, url]) => window.clara.store.set('settings', { ...s, strataUrl: url, warmup: false, replyLang: 'question', voiceVolume: 0.6 }), [before, srv.url]);
    await page.reload(); await nav('Discussion').click(); await page.getByRole('button', { name: /Nouvelle discussion/ }).click();
    const box = page.locator('.composer textarea');
    await box.fill('Explique-moi l’énergie solaire'); await box.press('Enter');
    await expect(page.locator('.msg.assistant .bubble').last()).toContainText('panneaux');
    // La langue choisie part dans les consignes.
    expect(srv.asked.at(-1).messages[0].content).toMatch(/Langue : réponds dans la langue/);
    await expect(page.getByRole('button', { name: 'Transformer en diaporama PowerPoint' }).last()).toBeVisible();
    await page.locator('.refine summary').click();
    await page.getByRole('menuitem', { name: 'En 3 points' }).click();
    await expect(page.locator('.msg.assistant .bubble').last()).toContainText('Un. Deux. Trois.');
    // Un seul menu « Ajuster » : sous la dernière réponse.
    await expect(page.locator('.refine')).toHaveCount(1);
    await nav('Paramètres').click(); await openTab('Voix');
    await expect(page.getByText('Volume de la voix : 60 %')).toBeVisible();
  } finally {
    await page.evaluate((s) => window.clara.store.set('settings', s), before); await page.reload(); await srv.close();
  }
});

test('discussion : plan d’action en tâches (annulable) ; HUD : réglage des poses', async () => {
  const srv = await fakeStrata(() => 'Voici le plan :\n\n1. Appeler la mairie\n2. Remplir le formulaire de demande');
  const before = await page.evaluate(() => window.clara.store.get('settings'));
  try {
    await page.evaluate(([s, url]) => window.clara.store.set('settings', { ...s, strataUrl: url, warmup: false }), [before, srv.url]);
    await page.reload(); await nav('Discussion').click(); await page.getByRole('button', { name: /Nouvelle discussion/ }).click();
    const box = page.locator('.composer textarea');
    await box.fill('Comment refaire ma carte d’identité ?'); await box.press('Enter');
    await expect(page.locator('.msg.assistant .bubble').last()).toContainText('Remplir le formulaire');
    await page.getByRole('button', { name: 'Créer les tâches de ce plan' }).last().click();
    await expect(page.getByText('2 tâches créées dans Tâches')).toBeVisible();
    const titles = () => page.evaluate(async () => ((await window.clara.store.get('tasks')) || []).map((t) => t.title));
    await expect.poll(titles).toEqual(expect.arrayContaining(['Appeler la mairie', 'Remplir le formulaire de demande']));
    await page.getByRole('button', { name: /^Annuler/ }).first().click();
    await expect.poll(titles).not.toContain('Appeler la mairie');
    await nav('Paramètres').click(); await openTab('Apparence');
    await expect(page.getByRole('switch', { name: 'Poses de CLARA dans le mode mains libres' })).toHaveAttribute('aria-checked', 'true');
  } finally {
    await page.evaluate((s) => window.clara.store.set('settings', s), before); await page.reload(); await srv.close();
  }
});

test('agents créés : création, choix dans la discussion, nouvelle version et retour', async () => {
  await nav('Agents IA').click();
  await openTab('Mes agents');
  await page.getByRole('button', { name: /Créer un agent/ }).click();
  const form = page.locator('.agent-form');
  await form.locator('.form-row').nth(0).locator('input').fill('Coach entretien');
  await form.locator('.form-row').nth(1).locator('input').fill('Prépare mes entretiens d’embauche');
  await form.locator('textarea').first().fill('Tu es un coach d’entretien : tu poses une question à la fois et tu corriges mes réponses.');
  await page.getByRole('button', { name: /Créer l’agent/ }).click();
  const card = page.locator('.agent-card.custom', { hasText: 'Coach entretien' });
  await expect(card).toContainText('v1');
  // nouvelle version puis retour arrière
  await card.getByTitle('Modifier').click();
  await form.locator('textarea').first().fill('Tu es un coach d’entretien exigeant : une question à la fois, puis une note sur 10.');
  await page.getByRole('button', { name: /Enregistrer/ }).click();
  await expect(card).toContainText('v2');
  page.once('dialog', (d) => d.accept());
  await card.getByTitle(/Revenir à la version 1/).click();
  await expect(card).toContainText('v3');
  // l'agent se choisit dans la discussion
  await nav('Discussion').click();
  await expect(page.locator('select[title="Agent spécialisé"] option', { hasText: 'Coach entretien' })).toHaveCount(1);
});

test('réglages : mises à jour (dépôt privé) et briefing vocal du matin', async () => {
  await nav('Paramètres').click();
  await openTab('Windows');
  const card = page.locator('.card', { hasText: 'Mises à jour' });
  await expect(card).toContainText('rien n’est téléchargé sans votre clic');
  await expect(card.locator('input[type=password]')).toBeVisible();
  await openTab('Apparence');
  const brief = page.locator('.opt', { hasText: 'Briefing vocal du matin' });
  await expect(brief).toBeVisible();
  await brief.locator('.switch, button, [role=switch]').first().click();
  await expect.poll(() => page.evaluate(async () => (await window.clara.store.get('settings')).hudBriefing)).toBe(true);
  await brief.locator('.switch, button, [role=switch]').first().click();
  await expect.poll(() => page.evaluate(async () => (await window.clara.store.get('settings')).hudBriefing)).toBe(false);
});

test('recherche globale (Ctrl+K) : s’ouvre et répond sans résultat inventé', async () => {
  await nav('Notes').click();
  await page.keyboard.press('Control+k');
  const box = page.locator('.search-box');
  await expect(box).toBeVisible();
  await box.locator('input').fill('zzz-introuvable');
  await expect(box).toContainText('Aucun résultat');
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab'); // le focus reste dans la fenêtre
  await expect(box.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
});

test('agenda : « +N autres » montre toute la journée ; une conversation s’ouvre avec Entrée', async () => {
  const before = await page.evaluate(async () => {
    const d = new Date().toLocaleDateString('sv-SE');
    const old = { agenda: await window.clara.store.get('agenda') || [], conversations: await window.clara.store.get('conversations') || [] };
    await window.clara.store.set('agenda', Array.from({ length: 7 }, (_, i) => ({ id: 'plein' + i, title: `Plein ${i}`, date: d, time: `${10 + i}:00` })));
    await window.clara.store.set('conversations', [{ id: 'clavier', title: 'Ouverte au clavier', created: Date.now(), messages: [{ role: 'user', content: 'Bonjour' }] }, ...old.conversations]);
    return old;
  });
  await page.reload();
  await nav('Agenda').click();
  await page.getByRole('button', { name: 'Mois', exact: true }).click();
  await page.locator('.cal-cell.today .cal-more').click();
  await expect(page.locator('.cal-week')).toContainText('Plein 6');
  await nav('Discussion').click();
  const conv = page.locator('.convs .c', { hasText: 'Ouverte au clavier' });
  await conv.focus();
  await page.keyboard.press('Enter');
  await expect(conv).toHaveClass(/active/);
  await page.evaluate(async (old) => { for (const k in old) await window.clara.store.set(k, old[k]); }, before);
  await page.reload();
});

test('fichiers au clavier : flèches, Entrée ouvre un dossier, Retour arrière remonte', async () => {
  await nav('Fichiers').click();
  await page.getByRole('button', { name: 'Disque C:' }).click();
  const users = page.locator('.frow', { hasText: /^(Users|Utilisateurs)/ }).first();
  await users.focus();
  await page.keyboard.press('ArrowDown');
  await expect(users).not.toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(users).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.crumbs button')).toHaveCount(2);
  await expect(page.locator('.file-list .frow').first()).toBeFocused();
  await page.keyboard.press('Backspace');
  await expect(page.locator('.crumbs button')).toHaveCount(1);
});

test('tous les interrupteurs et champs des Paramètres ont un nom', async () => {
  await nav('Paramètres').click();
  for (const t of ['Général', 'Apparence', 'Modèles', 'Voix', 'Connexions', 'Windows']) {
    await openTab(t);
    await expect(page.locator('.tabs button[aria-current]')).toContainText(t);
    const bare = await page.locator('.main').evaluate((m) => [...m.querySelectorAll('.switch, input, select, textarea')]
      .filter((e) => !e.ariaLabel && !e.title && !e.placeholder && !e.labels?.length).map((e) => e.outerHTML.slice(0, 120)));
    expect(bare).toEqual([]);
  }
});

/** PDF minimal (texte Helvetica), une ligne par page. */
function makePdf(lines) {
  const objs = [];
  const add = (o) => { objs.push(o); return objs.length; };
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pagesId = objs.length + 1 + lines.length * 2;
  const kids = [];
  for (const line of lines) {
    const stream = 'BT /F1 14 Tf 60 700 Td (' + line.replace(/[()\\]/g, '') + ') Tj ET';
    const c = add('<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
    kids.push(add('<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ' + font + ' 0 R >> >> /Contents ' + c + ' 0 R >>'));
  }
  add('<< /Type /Pages /Kids [' + kids.map((k2) => k2 + ' 0 R').join(' ') + '] /Count ' + kids.length + ' >>');
  const cat = add('<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>');
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = out.length;
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + cat + ' 0 R >>\nstartxref\n' + x + '\n%%EOF';
  return Buffer.from(out, 'latin1');
}

test('citation : le PDF s’ouvre à la page du passage, surligné', async () => {
  const file = path.join(os.tmpdir(), 'clara-test-citation.pdf');
  fs.writeFileSync(file, makePdf(['Introduction generale du contrat de location', 'Le preavis de resiliation est de trois mois pour le locataire']));
  await page.evaluate(async (src) => {
    const k = await window.clara.store.get('knowledge') || [];
    await window.clara.store.set('knowledge', [{ id: 'dpdf', title: 'Contrat de test', source: src, model: 'x', chars: 100, at: Date.now(), chunks: [{ text: 'Le preavis de resiliation est de trois mois pour le locataire', emb: [1] }] }, ...k]);
    const c = await window.clara.store.get('conversations') || [];
    await window.clara.store.set('conversations', [{ id: 'cpdf', title: 'Question contrat', created: Date.now(), messages: [
      { role: 'user', content: 'Quel préavis ?' },
      { role: 'assistant', content: 'Trois mois [1].', sources: [{ type: 'doc', n: 1, label: '[1] Contrat de test', doc: 'Contrat de test', docId: 'dpdf', text: 'Le preavis de resiliation est de trois mois pour le locataire' }] },
    ] }, ...c]);
  }, file);
  await page.reload();
  await nav('Discussion').click();
  await page.locator('.convs .c', { hasText: 'Question contrat' }).click();
  await page.locator('.sources .att', { hasText: 'Contrat de test' }).click();
  await page.getByRole('button', { name: 'Voir dans le PDF' }).click();
  await expect(page.locator('.pdf-box')).toContainText('Page 2 / 2', { timeout: 20000 });
  await expect.poll(() => page.locator('.pdf-hl').count()).toBeGreaterThan(0);
  await page.locator('.pdf-box button[title="Fermer"]').click();
  fs.rmSync(file, { force: true });
});

test('sauvegardes vérifiées ; réunions et notes dans des fichiers séparés', async () => {
  await page.evaluate(async () => {
    await window.clara.store.set('meetings', [{ id: 'm1', title: 'Réunion test', at: Date.now(), transcript: 'texte de test' }]);
    await window.clara.store.set('notes', [{ id: 'n1', title: 'Note test', body: 'contenu' }]);
  });
  await expect.poll(() => fs.existsSync(path.join(dataDir, 'data', 'meetings.enc')) || fs.existsSync(path.join(dataDir, 'data', 'meetings.json'))).toBe(true);
  await expect.poll(() => fs.existsSync(path.join(dataDir, 'data', 'notes.enc')) || fs.existsSync(path.join(dataDir, 'data', 'notes.json'))).toBe(true);
  const name = await page.evaluate(() => window.clara.backup.now());
  expect(name).toMatch(/^clara-/);
  const h = await page.evaluate(() => window.clara.backup.verify());
  expect(h.count).toBeGreaterThan(0);
  expect(h.bad).toEqual([]);
  const health = await page.evaluate(() => window.clara.backup.health());
  expect(health.lastNewOk).toBeTruthy();
  expect(health.usbLast).toBeNull();
});

test('repli : modèle en ligne indisponible, Strata répond avec une liste d’outils triée, pas celle du modèle en ligne', async () => {
  const srv = await fakeStrata(() => 'SECOURS');
  const before = await page.evaluate(() => window.clara.store.get('settings'));
  try {
    await page.evaluate(([s, url]) => window.clara.store.set('settings', { ...s, strataUrl: url, model: 'cloud:anthropic:claude-opus-5-5' }), [before, srv.url]);
    await page.reload();
    await nav('Discussion').click();
    await page.getByRole('button', { name: /Nouvelle discussion/ }).click();
    const box = page.locator('.composer textarea');
    await box.fill('Réponds uniquement par le mot : SECOURS');
    await box.press('Enter');
    await expect(page.locator('.fell-back').last()).toBeVisible({ timeout: 30000 });
    await expect(page.locator('.msg.assistant .bubble').last()).toContainText('SECOURS');
    const names = srv.asked.find((x) => x.messages.at(-1).content.includes('SECOURS')).tools.map((t) => t.function.name);
    expect(names).toContain('calculer');
    expect(names).not.toContain('controler_pc');
  } finally {
    await page.evaluate((s) => window.clara.store.set('settings', s), before);
    await page.reload();
    srv.close();
  }
});

test('v2.14 : sous-titres en direct (fenêtre séparée) et santé du PC (lecture seule)', async () => {
  const [cap] = await Promise.all([app.waitForEvent('window'), page.evaluate(() => window.clara.captions.toggle())]);
  await cap.waitForLoadState('domcontentloaded');
  expect(cap.url()).toMatch(/#captions$/);
  // Sans accord vocal, la fenêtre explique quoi faire au lieu d'écouter
  await expect(cap.locator('.cap-text')).toContainText(/Activez d’abord la voix|J’écoute/);
  await page.evaluate(() => window.clara.captions.toggle());
  const raw = await page.evaluate(() => window.clara.pc.health({}));
  expect(Array.isArray(raw.volumes)).toBe(true);
  expect(raw.updates).toBeNull(); // recherche Windows Update seulement à la demande
});

test('v2.15 : santé, inventaire, voiture, plantes, mémoires, atelier, devoirs, fichiers, contrôle du PC', async () => {
  await nav('Maison & Famille').click();
  const tab = openTab;
  await tab('Santé');
  await page.getByPlaceholder('Médicament').fill('Médoc test');
  await page.getByLabel('Heures de prise').fill('00:00');
  await page.getByLabel('Stock').fill('10');
  await page.getByRole('button', { name: 'Ajouter' }).first().click();
  const dose = page.locator('.item.dose', { hasText: 'Médoc test' });
  await expect(dose).toBeVisible();
  await dose.getByRole('button', { name: 'Pris' }).click();
  await expect(page.locator('.item', { hasText: 'stock 9' })).toBeVisible();
  const h = await page.evaluate(() => window.clara.store.get('household'));
  expect(Object.values(h.doses)[0].taken).toBe(true);
  await tab('Inventaire');
  await page.getByPlaceholder('Objet (ex. Lave-linge)').fill('Télé test');
  await page.getByLabel('Valeur').fill('450');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.locator('h3', { hasText: '450 €' })).toBeVisible();
  await tab('Voiture');
  await page.getByPlaceholder('Nom (ex. Clio grise)').fill('Auto test');
  await page.getByRole('button', { name: 'Ajouter' }).click();
  await expect(page.getByText('Échéances de Auto test')).toBeVisible();
  await tab('Plantes');
  await expect(page.getByRole('button', { name: /Reconnaître une plante/ })).toBeVisible();
  await tab('Mémoires');
  await expect(page.getByRole('button', { name: /Enregistrer/ })).toBeVisible();
  await expect(page.locator('.crash')).toHaveCount(0);

  await nav('Atelier').click();
  await page.getByRole('button', { name: 'Vide' }).click();
  await page.locator('textarea[placeholder="Écrivez ici…"]').fill('Il était une fois un test.');
  await expect(page.getByText('6 mots').first()).toBeVisible();
  for (const t of ['Livre audio', 'Traduction', 'Diaporama']) { await tab(t); await expect(page.locator('.crash')).toHaveCount(0); }
  await nav('Révision').click();
  await expect(page.getByText('Aide aux devoirs')).toBeVisible();
  await nav('Fichiers').click();
  await expect(page.getByText('Retrouver un fichier par sa description')).toBeVisible();

  // Processus principal : refus propres, aucun chemin libre
  expect((await page.evaluate(() => window.clara.fsearch.scan())).ok).toBe(false); // aucun dossier autorisé
  expect((await page.evaluate(() => window.clara.fsearch.open('C:/Windows/notepad.exe'))).ok).toBe(false);
  expect((await page.evaluate(() => window.clara.out.write('inconnu', 'x.mp3', 'AA=='))).ok).toBe(false);
  expect((await page.evaluate(() => window.clara.pc.control('formater_disque'))).ok).toBe(false);
  expect((await page.evaluate(() => window.clara.pc.control('fermer', 'bad;name'))).ok).toBe(false);
});

test('v2.16 : démarches, courriers, colis, énergie, loisirs, presse-papiers, espaces, photos', async () => {
  const tab = openTab;
  await nav('Papiers').click();
  await tab('Démarches');
  await page.getByLabel('Date de la démarche').fill('2030-05-10');
  await page.getByRole('button', { name: 'Créer la démarche' }).click();
  await expect(page.locator('.card.procedure h3')).toHaveText('Déménagement');
  await page.locator('.card.procedure').getByRole('button', { name: 'Courrier' }).first().click();
  await expect(page.getByLabel('Type de courrier')).toHaveValue('preavis');
  await page.getByLabel('Texte du courrier').fill('Madame, Monsieur, je donne congé du logement.');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(page.getByText('Mes courriers')).toBeVisible();
  await tab('Colis');
  await page.getByPlaceholder('Article acheté').fill('Casque test');
  await page.getByLabel('Statut du colis').selectOption('livré');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.locator('.item.parcel', { hasText: 'Casque test' }).getByText('Garantie jusqu’au')).toBeVisible();

  await nav('Maison & Famille').click();
  await tab('Énergie');
  await page.getByPlaceholder('Appareil (ex. radiateur du bureau)').fill('Radiateur test');
  await page.getByPlaceholder('Watts').fill('1000');
  await page.getByPlaceholder('Heures/jour').fill('1');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.locator('.item', { hasText: 'Radiateur test' })).toContainText('73');

  await nav('Loisirs').click();
  await expect(page.getByPlaceholder('Nom du personnage')).toBeVisible();
  await tab('Médiathèque');
  await expect(page.locator('.crash')).toHaveCount(0);
  await nav('Outils').click();
  await expect(page.getByText('Espaces de travail')).toBeVisible();
  await expect(page.getByText('Historique du presse-papiers')).toBeVisible();
  await nav('Photos').click();
  await expect(page.locator('.crash')).toHaveCount(0);

  // Processus principal : données protégées, historique éteint par défaut, refus propres
  const r = await page.evaluate(async () => {
    const c = window.clara;
    return { set: await c.store.set('workspaces', [{ id: 'x', name: 'x', apps: [{ exe: 'C:/Windows/notepad.exe' }] }]), get: await c.store.get('clipItems'), ws: await c.ws.list(), clips: await c.clips.list(), open: await c.ws.open('x'), album: await c.photos.album('C:/', '', []), trash: await c.photos.trash(['C:/Windows/notepad.exe']), ha: await c.ha.energy() };
  });
  expect(r.set).toBe(false);
  expect(r.get).toBeFalsy();
  expect([r.ws, r.clips]).toEqual([[], []]);
  expect(r.open.ok).toBe(false);
  expect(r.album.moved).toEqual([]);
  expect(r.trash.trashed).toEqual([]);
  expect(r.ha.ok).toBe(false);
});

test('moteur Strata : ancien réglage Ollama repris, modèle annoncé, réponse avec outil, Strata arrêtée', async () => {
  const strata = await fakeStrata((m) => (/deuxième question/.test(m.content) ? 'Deuxième réponse.' : m.role === 'tool' ? 'La tâche est ajoutée par Strata.'
    : { name: 'creer_tache', arguments: '{"titre":"Essai Strata"}' }), { key: 'cle-de-test' });
  const { asked } = strata;
  const keep = await page.evaluate(async () => Object.fromEntries(await Promise.all(['settings', 'tasks'].map(async (k) => [k, await window.clara.store.get(k)]))));
  const ask = async (t) => { await nav('Discussion').click(); await page.getByRole('button', { name: /Nouvelle discussion/ }).click(); const box = page.locator('.composer textarea'); await box.fill(t); await box.press('Enter'); };
  try {
    await page.evaluate(([x, u]) => window.clara.store.set('settings', { ...x, ollamaUrl: 'http://127.0.0.1:11434', strataUrl: u, model: 'qwen3:8b' }), [keep.settings, strata.url]);
    await page.reload();
    await nav('Paramètres').click(); await openTab('Modèles');
    await expect.poll(() => page.evaluate(async () => { const s = await window.clara.store.get('settings'); return [s.model, 'ollamaUrl' in s]; })).toEqual(['strata:auto', false]);
    await expect(page.locator('.engine-now')).toContainText('demande sa clé');
    await page.getByLabel(/Clé d’accès de Strata/).fill('cle-de-test');
    await page.locator('.card', { has: page.locator('#strata-key') }).getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.locator('.engine-now')).toContainText('Qwen4-35B-A3B');
    expect(await page.evaluate(() => window.clara.store.get('strataKey'))).toBeUndefined(); // secret
    const weak = await page.evaluate(() => document.documentElement.dataset.saving === 'true'); // sans carte graphique : pas d'amorce depuis la discussion
    if (!weak) { await nav('Discussion').click(); await expect.poll(() => strata.primed.length).toBeGreaterThan(0); await page.waitForTimeout(300); }
    await ask('Ajoute une tâche : Essai Strata');
    await expect(page.locator('.msg.assistant .bubble').last()).toContainText('ajoutée par Strata');
    expect(asked[1].messages.at(-1).tool_call_id).toBe(asked[1].messages.at(-2).tool_calls[0].id);
    await expect.poll(() => page.evaluate(async () => (await window.clara.store.get('tasks')).some((t) => t.title === 'Essai Strata'))).toBe(true);
    // Amorce lue d'avance, puis chaque demande prolonge la précédente mot pour mot : sinon Strata relit tout
    if (!weak) expect(asked[0].messages.slice(1, 3).map((m) => m.content)).toEqual(['Bonjour CLARA.', 'Bonjour !']);
    const again = page.locator('.composer textarea'); await again.fill('Une deuxième question'); await again.press('Enter');
    await expect(page.locator('.msg.assistant .bubble').last()).toContainText('Deuxième réponse');
    const [before, after] = asked.slice(-2);
    expect(after.messages.slice(0, before.messages.length)).toEqual(before.messages); expect(after.tools).toEqual(before.tools);
    expect(after.messages[before.messages.length]).toEqual({ role: 'assistant', content: 'La tâche est ajoutée par Strata.' });
    await strata.close();
    await ask('Bonjour, dis un mot');
    await expect(page.locator('.msg.assistant .bubble').last()).toContainText(/Strata (ne répond pas|n’est pas installée)/); // pas installée : serveur de GitHub
    await nav('Paramètres').click(); await openTab('Modèles');
    await expect(page.locator('.engine-now')).toContainText(/ne répond pas|n’est pas installée/);
  } finally {
    await page.evaluate(async (k) => { await window.clara.strata.setKey(''); for (const [n, v] of Object.entries(k)) await window.clara.store.set(n, v); }, keep);
    await page.reload(); strata.close();
  }
});

test('Strata : question simple sans outils, puis discussion relue d’avance avec les outils', async () => {
  test.skip(await page.evaluate(() => document.documentElement.dataset.saving === 'true'), 'sans carte graphique : aucune lecture d’avance');
  const srv = await fakeStrata((m) => (/Japon/.test(m.content) ? 'Tokyo.' : 'Oui.'), { slowStart: 6000 });
  const before = await page.evaluate(() => window.clara.store.get('settings'));
  try {
    await page.evaluate(([s, url]) => window.clara.store.set('settings', { ...s, strataUrl: url }), [before, srv.url]);
    await page.reload(); await nav('Discussion').click(); await page.getByRole('button', { name: /Nouvelle discussion/ }).click();
    const box = page.locator('.composer textarea');
    const ask = async (t, a) => { await box.fill(t); await box.press('Enter'); await expect(page.locator('.msg.assistant .bubble').last()).toContainText(a); };
    await ask('Quelle est la capitale du Japon ?', 'Tokyo');
    expect(srv.asked[0].tools).toBeUndefined(); // partie sans attendre la lecture des consignes
    const ready = () => srv.primed.find((q) => q.messages.at(-1).content === 'Merci CLARA.');
    await expect.poll(() => !!ready()).toBe(true); await page.waitForTimeout(400);
    expect(ready().tools.map((t) => t.function.name)).toContain('creer_tache');
    await ask('Ajoute une tâche : essai', 'Oui');
    const next = srv.asked.find((q) => /essai/.test(q.messages.at(-1).content));
    expect(next.messages.slice(0, ready().messages.length)).toEqual(ready().messages); expect(next.tools).toEqual(ready().tools); // prolongée mot pour mot
  } finally {
    await page.evaluate((s) => window.clara.store.set('settings', s), before); await page.reload(); await srv.close();
  }
});

test('mouvements : cadre du menu, question envoyée, carte d’un projet ; rien ne reste après, rien en animations réduites', async () => {
  test.skip(await page.evaluate(() => document.documentElement.dataset.soft === 'true'), 'sans carte graphique, les mouvements sont coupés exprès');
  // Note les doubles temporaires et les transitions : trop brefs pour être attrapés par un simple « attendre visible »
  const watch = () => page.evaluate(() => {
    window.__seen = new Set(); window.__obs?.disconnect();
    window.__obs = new MutationObserver((l) => l.forEach((m) => {
      m.addedNodes.forEach((n) => ['nav-slide', 'msg-fly'].forEach((c) => n.classList?.contains(c) && window.__seen.add(c)));
      if (m.target.dataset?.cardMove) window.__seen.add('card');
    }));
    window.__obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-card-move'] });
  });
  const seen = () => page.evaluate(() => [...window.__seen].sort());
  const tour = async () => {
    await watch();
    await nav('Accueil').click();
    await nav('Projets').click();
    await page.locator('.project-card', { hasText: 'Projet mouvement' }).click();
    await expect(page.locator('.title-input')).toHaveValue('Projet mouvement');
    await page.getByRole('button', { name: 'Tous les projets' }).click();
    await expect(page.locator('.project-card', { hasText: 'Projet mouvement' })).toBeVisible();
    await nav('Discussion').click();
    await page.getByRole('button', { name: /Nouvelle discussion/ }).click();
    await page.locator('.composer textarea').fill('Bonjour du test');
    await page.locator('.composer textarea').press('Enter');
    await expect(page.locator('.msg.user .bubble').last()).toBeVisible();
    await expect(page.locator('.msg.user .bubble').last()).toHaveText('Bonjour du test');
    await expect(page.locator('.nav-slide, .msg-fly, .nav.sliding, html[data-card-move]')).toHaveCount(0);
  };
  const srv = await fakeStrata(() => 'Bonjour');
  const before = await page.evaluate(() => window.clara.store.get('settings'));
  try {
    await page.evaluate(([s, url]) => window.clara.store.set('settings', { ...s, strataUrl: url, batterySaver: false, reduceMotion: false }), [before, srv.url]);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.reload();
    await nav('Projets').click();
    await page.getByRole('button', { name: 'Nouveau projet' }).click();
    await page.getByPlaceholder('Nom du projet').fill('Projet mouvement');
    await page.getByRole('button', { name: 'Créer', exact: true }).click();
    await expect(page.locator('.title-input')).toHaveValue('Projet mouvement');
    // Couleur par défaut : absente de la v2.23.1 à la v2.25.0
    await expect.poll(() => page.evaluate(async () => (await window.clara.store.get('projects')).find((p) => p.name === 'Projet mouvement')?.color)).toMatch(/^#[0-9a-f]{6}$/i);
    await tour();
    expect(await seen()).toEqual(['card', 'msg-fly', 'nav-slide']);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await tour();
    expect(await seen()).toEqual([]);
  } finally {
    await page.emulateMedia({ reducedMotion: null });
    await page.evaluate((s) => window.clara.store.set('settings', s), before);
    await page.reload();
    srv.close();
  }
});

test('mouvements : tâche rangée, carte du tableau, mots de la réponse ; rien en animations réduites', async () => {
  test.skip(await page.evaluate(() => document.documentElement.dataset.soft === 'true'), 'sans carte graphique, les mouvements sont coupés exprès');
  const words = ['Voici ', 'la ', 'réponse ', 'du ', 'test.'];
  const srv = await fakeStrata(() => words, { pause: 120 });
  const keep = await page.evaluate(async () => Object.fromEntries(await Promise.all(['settings', 'tasks', 'projects'].map(async (k) => [k, await window.clara.store.get(k)]))));
  const run = async () => {
    await page.evaluate(async ([s, url]) => {
      const S = window.clara.store.set; const due = new Date().toLocaleDateString('sv');
      await S('settings', { ...s, strataUrl: url, batterySaver: false, reduceMotion: false });
      await S('projects', [{ id: 'flip', name: 'Projet rangé', desc: '', deadline: '', color: '#3b82f6', status: 'actif', notes: '', created: 1 }]);
      await S('tasks', ['Un', 'Deux', 'Trois', 'Quatre'].map((t, i) => ({ id: 'f' + i, title: `Rangée ${t}`, done: false, created: 9 - i, due, projectId: 'flip', status: 'todo', priority: 1, subtasks: [] })));
    }, [keep.settings, srv.url]);
    await page.reload();
    // Compte les mouvements lancés par motion.js, par étape
    await page.evaluate(() => {
      window.__moves = []; const o = Element.prototype.animate;
      Element.prototype.animate = function (k, t) { if (t?.id === 'flip' || this.classList.contains('row-fly')) window.__moves.push(this.classList.contains('row-fly') ? 'vol' : 'ligne'); return o.call(this, k, t); };
    });
    const moves = () => page.evaluate(() => window.__moves.splice(0).sort());
    const out = {};
    await nav('Tâches').click();
    await page.locator('.task', { hasText: 'Rangée Un' }).locator('.check').first().click();
    await expect(page.locator('.page .task', { hasText: 'Rangée Un' })).toHaveCount(0);
    out.tab = await moves();
    await nav('Projets').click();
    await page.locator('.project-card', { hasText: 'Projet rangé' }).click();
    await page.locator('.item', { hasText: 'Rangée Deux' }).locator('.check').click();
    await expect(page.locator('.page .item.done')).toHaveCount(2);
    await expect(page.locator('.page .item').first()).toContainText('Rangée Trois');
    out.list = await moves();
    await page.getByTitle('Kanban').click();
    await page.locator('.kb-card', { hasText: 'Rangée Trois' }).getByTitle('Colonne suivante').click();
    await expect(page.locator('[data-status="doing"] .kb-card')).toHaveText(/Rangée Trois/);
    out.board = await moves();
    await page.locator('.kb-card', { hasText: 'Rangée Quatre' }).dragTo(page.locator('[data-status="done"]'));
    await expect(page.locator('[data-status="done"] .kb-card', { hasText: 'Rangée Quatre' })).toHaveCount(1);
    out.drop = await moves();
    await expect(page.locator('.row-fly')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('[data-flip]')].filter((e) => e.getAttribute('style')).length)).toBe(0);
    await nav('Discussion').click();
    await page.getByRole('button', { name: /Nouvelle discussion/ }).click();
    await page.locator('.composer textarea').fill('Question du test');
    await page.locator('.composer textarea').press('Enter');
    out.word = await page.locator('.md-w').first().evaluate((e) => getComputedStyle(e).animationName);
    await expect(page.locator('.msg.assistant .bubble').last()).toContainText('Voici la réponse du test.');
    await expect(page.locator('.md-w')).toHaveCount(0); // le texte redevient simple une fois écrit
    return out;
  };
  try {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const on = await run();
    expect(on.tab).toContain('vol');
    expect(on.tab).toContain('ligne');
    for (const k of ['list', 'board', 'drop']) expect(on[k], k).toContain('ligne');
    expect(on.word).toBe('mdWord');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await run()).toEqual({ tab: [], list: [], board: [], drop: [], word: 'none' });
  } finally {
    await page.emulateMedia({ reducedMotion: null });
    await page.evaluate(async (k) => { for (const [n, v] of Object.entries(k)) await window.clara.store.set(n, v); }, keep);
    await page.reload();
    srv.close();
  }
});
