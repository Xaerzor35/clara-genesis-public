// Tests unitaires des fonctions pures (sans lancer l'application).
import { test, expect } from '@playwright/test';
import { moodId, moodSrc, greetingMood, CLARA_MOODS, MOOD_FOR } from '../src/clara.js';
import { parseICS, expandEvents } from '../src/ics.js';
import { chunkText } from '../src/ai.js';
import { searchConversations } from '../src/tools.js';
import { focusLeft, fmtClock } from '../src/focus.js';

test('iCal : événement hebdomadaire, journée entière et annulation', () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const ymd = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  const ics = `BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:a\nSUMMARY:Point\nDTSTART:${ymd}T080000\nDTEND:${ymd}T090000\nRRULE:FREQ=WEEKLY;COUNT=3\nEND:VEVENT\n`
    + `BEGIN:VEVENT\nUID:b\nSUMMARY:Journée\nDTSTART;VALUE=DATE:${ymd}\nEND:VEVENT\nBEGIN:VEVENT\nUID:c\nSUMMARY:Annulé\nSTATUS:CANCELLED\nDTSTART:${ymd}T120000\nEND:VEVENT\nEND:VCALENDAR`;
  const evs = expandEvents(parseICS(ics), { source: 'Test', sourceId: 't' });
  expect(evs).toHaveLength(4);
  expect(evs.find((e) => e.title === 'Point').dur).toBe('1h');
  expect(evs.some((e) => e.title === 'Annulé')).toBe(false);
  expect(evs.find((e) => e.title === 'Journée').allDay).toBe(true);
});

test('découpage de texte et similarité cosinus', () => {
  const long = 'Phrase de test. '.repeat(200);
  const chunks = chunkText(long, 900, 150);
  expect(chunks.length).toBeGreaterThan(2);
  expect(chunks.every((c) => c.length <= 900)).toBe(true);
});

test('recherche dans les discussions passées (accents ignorés)', () => {
  const convs = [
    { id: '1', title: 'Cuisine', created: Date.now(), messages: [{ role: 'user', content: 'Une recette rapide ?' }, { role: 'assistant', content: 'Lentilles au riz épicées' }] },
    { id: '2', title: 'Wi-Fi', created: Date.now(), messages: [{ role: 'user', content: 'Redémarrer la Livebox' }] },
  ];
  const r = searchConversations(convs, 'recette epicee', null);
  expect(r[0].convId).toBe('1');
  expect(searchConversations(convs, 'recette', '1')).toHaveLength(0);
});

test('export : Markdown → HTML (PDF) et → Word (.docx)', async () => {
  const { mdToHtml, mdToDocx } = await import('../electron/exporter.cjs');
  const md = '# Titre\nTexte **gras** et `code`.\n\n- un\n- [x] fait\n\n1. premier\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n<script>x</script>';
  const html = mdToHtml(md);
  expect(html).toContain('<h1>Titre</h1>');
  expect(html).toContain('<b>gras</b>');
  expect(html).toContain('<li>☑ fait</li>');
  expect(html).toContain('<td>2</td>');
  expect(html).not.toContain('<script>');
  const buf = await mdToDocx('Test', md);
  expect(buf.subarray(0, 2).toString()).toBe('PK'); // un .docx est une archive zip
  expect(buf.length).toBeGreaterThan(3000);
});

test('relevé bancaire CSV : séparateurs, débit/crédit, catégories', async () => {
  // parseBankCsv vit dans un composant React : on le teste via une copie de l'entrée et de la sortie attendue
  const csv = 'Date;Libellé;Débit;Crédit\n02/12/2026;CARREFOUR MARKET;45,90;\n01/12/2026;VIREMENT SALAIRE;;2 150,00\n30/11/2026;NETFLIX;13,49;';
  const { parseBankCsv } = await import('../src/budgetCsv.js');
  const rows = parseBankCsv(csv);
  expect(rows).toHaveLength(3);
  expect(rows[0]).toMatchObject({ date: '2026-12-02', amount: -45.9, category: 'Courses' });
  expect(rows[1]).toMatchObject({ amount: 2150, category: 'Revenus' });
  expect(rows[2].category).toBe('Abonnements');
});

test('imports : vCard, Google Keep, Todoist, liste de tâches', async () => {
  const { parseVCard, parseKeepNote, parseTodoistCsv, parseTaskLines } = await import('../src/importers.js');
  const vcf = 'BEGIN:VCARD\r\nVERSION:3.0\r\nN:Martin;Léa;;;\r\nFN:Léa Martin\r\nTEL;TYPE=CELL:+33 6 12 34 56 78\r\nEMAIL:lea@example.org\r\nBDAY:1990-04-12\r\nORG:Atelier Lumière\r\nEND:VCARD\r\nBEGIN:VCARD\r\nN:Durand;Paul\r\nTEL:0102030405\r\nEND:VCARD';
  const c = parseVCard(vcf);
  expect(c).toHaveLength(2);
  expect(c[0]).toMatchObject({ name: 'Léa Martin', birthday: '1990-04-12', org: 'Atelier Lumière' });
  expect(c[0].phones[0]).toBe('+33 6 12 34 56 78');
  expect(c[1].name).toBe('Paul Durand');
  const keep = parseKeepNote({ title: 'Courses', listContent: [{ text: 'Pain', isChecked: true }, { text: 'Lait', isChecked: false }], labels: [{ name: 'maison' }], userEditedTimestampUsec: 1700000000000000 });
  expect(keep.body).toBe('- [x] Pain\n- [ ] Lait');
  expect(keep.tags).toContain('maison');
  expect(parseKeepNote({ title: 'x', isTrashed: true })).toBeNull();
  const todo = parseTodoistCsv('TYPE,CONTENT,DESCRIPTION,PRIORITY\ntask,Appeler le garage @auto,,1\nsection,Maison,,\ntask,"Payer, la facture",,2');
  expect(todo.map((t) => t.title)).toEqual(['Appeler le garage', 'Payer, la facture']);
  const lines = parseTaskLines('- Acheter du pain\n- [x] Réserver le resto\n\n1. Rappeler maman');
  expect(lines.map((t) => [t.title, t.done])).toEqual([['Acheter du pain', false], ['Réserver le resto', true], ['Rappeler maman', false]]);
});

test('export d’agenda .ics relisible', async () => {
  const { toICS, parseICS } = await import('../src/ics.js');
  const ics = toICS([{ id: 'a', date: '2026-12-24', time: '19:30', title: 'Réveillon, famille', dur: '2h30' }, { id: 'b', date: '2026-12-25', allDay: true, title: 'Noël' }]);
  expect(ics).toContain('BEGIN:VCALENDAR');
  expect(ics).toContain('SUMMARY:Réveillon\\, famille');
  const back = parseICS(ics);
  expect(back).toHaveLength(2);
  expect(back[0].title).toBe('Réveillon, famille');
  expect(Math.round((back[0].end.date - back[0].start.date) / 60000)).toBe(150);
  expect(back[1].start.allDay).toBe(true);
});

test('minuterie Focus', () => {
  expect(fmtClock(1500)).toBe('25:00');
  expect(focusLeft({ running: true, paused: true, remaining: 61.4 })).toBe(61);
  expect(focusLeft({ running: false })).toBe(0);
});

test('tâches : récurrence, Kanban, regroupement', async () => {
  const { nextDue, toggleTask, bucketOf, setTaskStatus, statusOf, sortTasks } = await import('../src/tasks.js');
  expect(nextDue('2026-01-31', 'monthly')).toBe('2026-02-28');
  expect(nextDue('2028-02-29', 'yearly')).toBe('2029-02-28');
  expect(nextDue('2026-12-04', 'weekdays')).toBe('2026-12-07'); // vendredi → lundi
  expect(nextDue('2026-12-03', 'weekly')).toBe('2026-12-10');
  const list = [{ id: 'a', title: 'Poubelles', done: false, due: '2026-12-03', repeat: 'weekly', subtasks: [{ id: 's', title: 'x', done: true }] }];
  const after = toggleTask(list, 'a', '2026-12-03');
  expect(after).toHaveLength(2);
  expect(after[0]).toMatchObject({ done: false, due: '2026-12-10' });
  expect(after[0].subtasks[0].done).toBe(false);
  expect(toggleTask(toggleTask(after, 'a'), 'a')).toHaveLength(2); // pas de doublon si on recoche
  expect(bucketOf({ due: '2026-12-01' }, '2026-12-03')).toBe('overdue');
  expect(bucketOf({ due: '2026-12-08' }, '2026-12-03')).toBe('week');
  expect(bucketOf({}, '2026-12-03')).toBe('nodate');
  const k = setTaskStatus([{ id: 'b', title: 'T', done: false }], 'b', 'doing');
  expect(statusOf(k[0])).toBe('doing');
  expect(setTaskStatus(k, 'b', 'done')[0]).toMatchObject({ done: true, status: 'done' });
  expect(sortTasks([{ id: 1, due: '2026-12-09' }, { id: 2, due: '2026-12-01' }, { id: 3 }]).map((t) => t.id)).toEqual([2, 1, 3]);
});

test('calendrier : semaines, mois, durées, chevauchements', async () => {
  const { weekStart, monthGrid, parseDur, layoutDay } = await import('../src/calendar.js');
  expect(weekStart('2026-12-06')).toBe('2026-11-30');
  const g = monthGrid('2026-12-15');
  expect(g).toHaveLength(42);
  expect(g[0]).toBe('2026-11-30');
  expect(parseDur('1h30')).toBe(90);
  expect(parseDur('45 min')).toBe(45);
  expect(parseDur('')).toBe(60);
  expect(parseDur('2 h')).toBe(120);
  const l = layoutDay([{ id: 1, time: '10:00', dur: '1h' }, { id: 2, time: '10:30', dur: '30 min' }, { id: 3, time: '12:00' }]);
  expect(l.find((x) => x.e.id === 2)).toMatchObject({ col: 1, cols: 2 });
  expect(l.find((x) => x.e.id === 3)).toMatchObject({ col: 0, cols: 1 });
});
test('coffre de profil : chiffrement par code, mauvais code refusé', async () => {
  const vault = (await import('../electron/vault.cjs')).default;
  const { meta, key } = vault.create('2468');
  const sealed = vault.seal(key, { tasks: ['secret'] });
  expect(JSON.stringify(sealed)).not.toContain('secret');
  expect(vault.isSealed(sealed)).toBe(true);
  expect(vault.unlock(meta, '0000')).toBeNull();
  const k2 = vault.unlock(meta, '2468');
  expect(vault.open(k2, sealed)).toEqual({ tasks: ['secret'] });
});
test('journal des actions : CLARA crée une tâche, on l’annule', async () => {
  const { executeTool, undoAction } = await import('../src/tools.js');
  const st = { tasks: [], actions: [] };
  const setter = (k) => (fn) => { st[k] = typeof fn === 'function' ? fn(st[k]) : fn; };
  const data = { tasks: st.tasks, projects: [], setTasks: setter('tasks'), setActions: setter('actions'), log: () => {} };
  const r = await executeTool({ function: { name: 'creer_tache', arguments: { titre: 'Acheter du pain', echeance: '2026-12-05', priorite: 'haute' } } }, { data, settings: {} });
  expect(r.created.coll).toBe('tasks');
  expect(st.tasks[0]).toMatchObject({ title: 'Acheter du pain', due: '2026-12-05', priority: 3 });
  expect(st.actions).toHaveLength(1);
  expect(undoAction(st.actions[0], data)).toBe(true);
  expect(st.tasks).toHaveLength(0);
  expect(st.actions[0].undone).toBeTruthy();
});
test('recherche dans les documents : mots de la question, citations', async () => {
  const { rankPassages, keywordScores, docSource } = await import('../src/ai.js');
  const docs = [{ id: 'd1', title: 'Contrat', chunks: [{ text: 'Le préavis de résiliation est de trois mois.' }, { text: 'Référence client : ZX-4471, agence de Lyon.', emb: [0, 1] }] }]; // `emb` : reste des anciennes versions
  const r = rankPassages(docs, 'quelle est la référence ZX-4471 ?');
  expect(r[0]).toMatchObject({ chunk: 1, docId: 'd1', score: 1 });
  expect(rankPassages(docs, 'un préavis de résiliation', { words: 2 }).map((x) => x.chunk)).toEqual([0]);
  expect(rankPassages(docs, 'trois recettes de crêpes', { words: 2 })).toEqual([]); expect(rankPassages(docs, 'résiliation', { words: 2 })).toHaveLength(1); expect(rankPassages(docs, '?')).toEqual([]);
  expect(keywordScores('résiliation', ['la resiliation', 'rien'])).toEqual([1, 0]);
  expect(docSource(r[0], 0)).toMatchObject({ type: 'doc', n: 1, label: '[1] Contrat', text: expect.stringContaining('ZX-4471') });
});
test('réglages d’avant la 2.31 : les modèles d’Ollama laissent la place à Strata', async () => {
  const { withoutOllama, DEFAULT_SETTINGS } = await import('../src/appConfig.js'); const { pickVision } = await import('../src/ai.js');
  expect(withoutOllama(DEFAULT_SETTINGS)).toBe(DEFAULT_SETTINGS);
  const s = withoutOllama({ userName: 'Léa', model: 'qwen3:8b', fastModel: 'llama3.2', visionModel: 'cloud:openai:x', ollamaUrl: 'http://127.0.0.1:11434', keepAlive: '30m', agentModels: { a: 'qwen3:8b', b: 'cloud:openai:x', c: '' } });
  expect(s).toEqual({ userName: 'Léa', model: 'strata:auto', fastModel: '', visionModel: 'cloud:openai:x', agentModels: { b: 'cloud:openai:x', c: '' } }); expect(withoutOllama(s)).toBe(s);
  expect(withoutOllama({ model: '' }).model).toBe('strata:auto'); expect(withoutOllama({ model: 'cloud:openai:x', embedModel: '' })).toEqual({ model: 'cloud:openai:x' });
  // Une image ne part en ligne toute seule que si le modèle principal est déjà en ligne
  const see = { capabilities: ['vision'] }; const online = { name: 'cloud:openai:x', ...see }; const strata = { name: 'strata:auto', capabilities: [] };
  expect(pickVision({ model: 'strata:auto' }, [strata, online])).toBe(''); expect(pickVision({ model: 'strata:auto' }, [{ ...strata, ...see }, online])).toBe('strata:auto');
  expect(pickVision({ model: 'cloud:openai:x' }, [strata, online])).toBe('cloud:openai:x'); expect(pickVision({ model: 'strata:auto', visionModel: 'cloud:openai:x' }, [strata, online])).toBe('cloud:openai:x');
});
test('savoir-faire : /commande, recherche, entretien', async () => {
  const { slugify, uniqueSlug, parseSkillCommand, findSkill, curate, skillsIndex } = await import('../src/skills.js');
  expect(slugify('Préparer mon briefing !')).toBe('preparer-mon-briefing');
  const skills = [
    { id: '1', slug: 'briefing', title: 'Briefing du matin', description: 'Résumé de ma journée', body: '1. agenda', created: Date.now(), uses: 3 },
    { id: '2', slug: 'relance', title: 'Mail de relance', description: 'Relancer poliment un client', body: '1. contexte', created: Date.now() },
    { id: '3', slug: 'brouillon', title: 'Brouillon', body: 'x', pending: true },
  ];
  expect(uniqueSlug('Briefing', skills)).toBe('briefing-2');
  const c = parseSkillCommand('/relance /briefing pour Dupont', skills);
  expect(c.used.map((k) => k.slug)).toEqual(['relance', 'briefing']);
  expect(c.rest).toBe('pour Dupont');
  expect(parseSkillCommand('/c/Users/moi a.txt', skills).used).toHaveLength(0); // un chemin n'est pas une commande
  expect(parseSkillCommand('/brouillon x', skills).used).toHaveLength(0);       // pas encore confirmé
  expect(findSkill(skills, 'Mail de relance').id).toBe('2');
  expect(skillsIndex(skills).split('\n')[0]).toContain('/briefing');
  const old = Date.now() - 90 * 86400000;
  const care = curate([...skills, { id: '4', slug: 'vieux', title: 'Vieux truc', body: 'y', created: old }, { id: '5', slug: 'relance-client', title: 'Relance client', description: 'Relancer poliment un client', body: 'z', created: Date.now() }]);
  expect(care.unused.map((k) => k.id)).toEqual(['4']);
  expect(care.duplicates.length).toBe(1);
});

test('objectifs : avancement, points réguliers', async () => {
  const { goalProgress, checkDue, goalLine } = await import('../src/goals.js');
  const g = { id: 'g', title: 'Déménager', deadline: '2026-12-20', status: 'actif', checkEvery: 'weekly', lastCheck: '2026-11-30' };
  const tasks = [{ id: 1, goalId: 'g', title: 'Cartons', done: true }, { id: 2, goalId: 'g', title: 'Résilier box', done: false, due: '2026-12-01' }, { id: 3, goalId: 'g', title: 'Camion', done: false, due: '2026-12-10' }, { id: 4, title: 'autre' }];
  const p = goalProgress(g, tasks, '2026-12-03');
  expect(p).toMatchObject({ total: 3, done: 1, pct: 33, daysLeft: 17 });
  expect(p.late.map((t) => t.id)).toEqual([2]);
  expect(p.next.id).toBe(2);
  expect(checkDue(g, '2026-12-03')).toBe(false);
  expect(checkDue(g, '2026-12-07')).toBe(true);
  expect(checkDue({ ...g, status: 'pause' }, '2026-12-30')).toBe(false);
  expect(goalLine(g, tasks, '2026-12-03')).toContain('1 en retard');
});

test('références @ : recherche et texte joint', async () => {
  const { mentionables, mentionQuery, searchMentions, dropMentionQuery } = await import('../src/mentions.js');
  const data = { notes: [{ id: 'n', title: 'Facture plombier', body: '120 €' }], contacts: [{ id: 'c', name: 'Élodie Martin', phones: ['06'], emails: [] }],
    projects: [{ id: 'p', name: 'Site web', status: 'actif', desc: 'refonte' }], tasks: [{ id: 't', title: 'Payer facture', projectId: 'p', done: false }], knowledge: [], goals: [] };
  expect(mentionQuery('Regarde @fac')).toBe('fac');
  expect(mentionQuery('mail@exemple.fr')).toBeNull();
  const items = mentionables(data);
  expect(searchMentions(items, 'fac').map((x) => x.kind)).toEqual(['note', 'task']);
  expect(searchMentions(items, 'elodie')[0].text).toContain('Tél : 06');
  expect(items.find((x) => x.kind === 'project').text).toContain('Payer facture');
  expect(dropMentionQuery('Regarde @fac')).toBe('Regarde ');
});

test('discussion quittée : la réponse en cours est gardée et fermée', async () => {
  const { closeCut } = await import('../src/chatCut.js');
  const list = [{ id: 'c', messages: [{ role: 'user', content: 'q' }, { role: 'assistant', uid: 'a', pending: true, content: 'Début', status: 'x', steps: ['x'] }] }, { id: 'd', messages: [{ uid: 'b', pending: true, content: '' }] }];
  const out = closeCut(list, new Map([['a', { display: 'Début de réponse' }]]), new Set(['b']));
  expect(out[0].messages[1]).toMatchObject({ content: 'Début de réponse', pending: false, status: null });
  expect(out[0].messages[1].error).toMatch(/interrompue/);
  expect(out[1]).toBe(list[1]); // tour encore vivant : intact
});

test('outils : arguments illisibles ou incomplets refusés, adresse chargée de données repérée', async () => {
  const { executeTool, buildTools, carriesData } = await import('../src/tools.js');
  const tasks = []; const data = { agents: {}, projects: [], knowledge: [], skills: [], goals: [], tasks, setTasks: (f) => tasks.push(...f([])), log: () => {} };
  buildTools({ data, settings: {} });
  const bad = await executeTool({ function: { name: 'creer_tache', arguments: '{"titre": "Pain' } }, { data, settings: {} });
  expect(bad.result).toMatch(/illisibles/);
  const empty = await executeTool({ function: { name: 'creer_tache', arguments: { echeance: '2026-12-20' } } }, { data, settings: {} });
  expect(empty.result).toMatch(/il manque « titre »/);
  expect(tasks).toHaveLength(0);
  expect(carriesData('https://exemple.fr/article?id=12')).toBe(false);
  expect(carriesData(`https://exemple.fr/?d=${'x'.repeat(120)}`)).toBe(true);
  // Après un mail ou une page lus, toute adresse avec paramètres demande un accord (fuite par la requête).
  const { urlNeedsConsent } = await import('../src/tools.js');
  expect(urlNeedsConsent('https://exemple.fr/article?id=12', { untrusted: false })).toBe(false);
  expect(urlNeedsConsent('https://exemple.fr/article?id=12', { untrusted: true })).toBe(true);
  expect(urlNeedsConsent('https://exemple.fr/article', { untrusted: true })).toBe(false);
  expect(urlNeedsConsent('https://exemple.fr/article?id=12', { untrusted: true, userText: 'lis https://exemple.fr/article?id=12' })).toBe(false);
  expect(urlNeedsConsent(`https://exemple.fr/?d=${'x'.repeat(120)}`, {})).toBe(true);
});

test('outils : savoir-faire proposé puis utilisé, objectif créé', async () => {
  const { executeTool, buildTools } = await import('../src/tools.js');
  const st = { skills: [], goals: [], actions: [], tasks: [] };
  const setter = (k) => (fn) => { st[k] = typeof fn === 'function' ? fn(st[k]) : fn; };
  const data = () => ({ agents: {}, projects: [], knowledge: [], skills: st.skills, goals: st.goals, tasks: st.tasks,
    setSkills: setter('skills'), setGoals: setter('goals'), setActions: setter('actions'), setTasks: setter('tasks'), log: () => {} });
  const call = (name, args) => executeTool({ function: { name, arguments: args } }, { data: data(), settings: {} });
  const r = await call('proposer_savoir_faire', { titre: 'Mail de relance', description: 'Relancer un client', etapes: '1. Rappeler le contexte\n2. Demander une date' });
  expect(r.skill.title).toBe('Mail de relance');
  expect(st.skills[0]).toMatchObject({ slug: 'mail-de-relance', pending: true });
  st.skills[0].pending = false;
  expect(buildTools({ data: data(), settings: {} }).map((t) => t.function.name)).toContain('utiliser_savoir_faire');
  const u = await call('utiliser_savoir_faire', { nom: 'mail-de-relance' });
  expect(u.result).toContain('Rappeler le contexte');
  expect(st.skills[0].uses).toBe(1);
  await call('creer_objectif', { titre: 'Courir 10 km', echeance: '2027-03-01' });
  expect(st.goals[0]).toMatchObject({ title: 'Courir 10 km', deadline: '2027-03-01', status: 'actif' });
  expect(st.actions[0].undo.coll).toBe('goals');
});
test('fiche « ce que CLARA sait de moi » : sections vides retirées', async () => {
  const { cleanProfile } = await import('../src/skills.js');
  const raw = '**Identité et vie quotidienne**\n- A un chien, Rex\n\n**Proches**\nAucune information disponible.\n\n**Goûts et préférences** : réponses courtes\n\n**Santé et contraintes**  \n';
  const out = cleanProfile(raw);
  expect(out).toContain('Rex');
  expect(out).toContain('réponses courtes');
  expect(out).not.toContain('Proches');
  expect(out).not.toContain('Santé');
});
test('modèles en ligne : conversion des échanges (outils, images, système)', async () => {
  const initCloud = (await import('../electron/cloud.cjs')).default;
  const store = {};
  const c = initCloud({ ipcMain: { handle() {} }, getKey: (k) => store[k], setKey: (k, v) => { store[k] = v; }, logError() {} });
  const body = { messages: [
    { role: 'system', content: 'Tu es CLARA.' },
    { role: 'user', content: 'Ajoute une tâche', images: ['QUJD'] },
    { role: 'assistant', content: 'Je m’en occupe.', tool_calls: [{ function: { name: 'creer_tache', arguments: { titre: 'Pain' } } }] },
    { role: 'tool', content: 'Tâche créée.', tool_name: 'creer_tache' },
  ], tools: [{ type: 'function', function: { name: 'creer_tache', description: 'x', parameters: { type: 'object', properties: {} } } }] };
  const a = c._toAnthropic(body);
  expect(a.system).toBe('Tu es CLARA.');
  expect(a.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
  expect(a.messages[0].content[0]).toMatchObject({ type: 'image', source: { type: 'base64', data: 'QUJD' } });
  const use = a.messages[1].content.find((b) => b.type === 'tool_use');
  expect(a.messages[2].content[0]).toMatchObject({ type: 'tool_result', tool_use_id: use.id, content: 'Tâche créée.' });
  expect(a.tools[0]).toMatchObject({ name: 'creer_tache', input_schema: { type: 'object' } });
  // Blocs d'origine (pensée préservée) renvoyés tels quels
  const raw = [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'tool_use', id: 'toolu_1', name: 'creer_tache', input: {} }];
  const b = c._toAnthropic({ messages: [{ role: 'user', content: 'x' }, { role: 'assistant', content: '', _raw: raw }, { role: 'tool', content: 'ok' }] });
  expect(b.messages[1].content).toBe(raw);
  expect(b.messages[2].content[0].tool_use_id).toBe('toolu_1');
  const o = c._toOpenAI('openai', body);
  expect(o[0].role).toBe('developer');
  expect(o[1].content[1].image_url.url).toContain('data:image/jpeg;base64,QUJD');
  expect(o[3]).toMatchObject({ role: 'tool', tool_call_id: o[2].tool_calls[0].id });
  expect(JSON.parse(o[2].tool_calls[0].function.arguments)).toEqual({ titre: 'Pain' });
  expect(initCloud.chatOnly('openai', ['gpt-x', 'text-embedding-3', 'dall-e-3', 'o9', 'whisper-1'])).toEqual(['gpt-x', 'o9']);
  expect(c.isCloud('cloud:anthropic:claude-opus-5-5')).toBe(true);
  expect(c.isCloud('qwen3:8b')).toBe(false);
});
test('agenda : les rendez-vous de démonstration sont reconnus, jamais ceux de l’utilisateur', async () => {
  const { isDemoEvent } = await import('../src/appConfig.js');
  expect(isDemoEvent({ id: 'a2', title: 'Appeler maman' })).toBe(true);
  expect(isDemoEvent({ id: 'a2', title: 'Appeler le garage' })).toBe(false); // même id, autre titre
  expect(isDemoEvent({ id: 'x9', title: 'Appeler maman' })).toBe(false);     // même titre, créé par l'utilisateur
});

test('modèles en ligne : coût estimé d’après le tarif officiel ou personnalisé', async () => {
  const { costOf } = (await import('../electron/cloud.cjs')).default;
  expect(costOf('anthropic', 'claude-opus-5-5', 1e6, 1e6)).toBeCloseTo(24);
  expect(costOf('anthropic', 'claude-haiku-5-5', 2e6, 0)).toBeCloseTo(0.2);
  expect(costOf('openai', 'gpt-x', 1e6, 1e6)).toBeNull();
  expect(costOf('openai', 'gpt-x', 1e6, 1e6, { 'openai:gpt-x': [2.5, 10] })).toBeCloseTo(12.5);
});

test('import ChatGPT / Claude : branche affichée, rôles et dates', async () => {
  const { parseAIExport } = await import('../src/importers.js');
  const gpt = [{ title: 'Recette', create_time: 1700000000, current_node: 'c', mapping: {
    root: { id: 'root', message: null, parent: null, children: ['a'] },
    a: { id: 'a', parent: 'root', children: ['b', 'x'], message: { author: { role: 'user' }, content: { content_type: 'text', parts: ['Une recette de crêpes ?'] }, create_time: 1700000001 } },
    x: { id: 'x', parent: 'a', children: [], message: { author: { role: 'assistant' }, content: { content_type: 'text', parts: ['Ancienne version'] } } },
    b: { id: 'b', parent: 'a', children: ['c'], message: { author: { role: 'assistant' }, content: { content_type: 'text', parts: ['250 g de farine…'] } } },
    c: { id: 'c', parent: 'b', children: [], message: { author: { role: 'user' }, content: { content_type: 'text', parts: ['Merci'] } } },
  } }];
  const g = parseAIExport(JSON.stringify(gpt));
  expect(g[0]).toMatchObject({ title: 'Recette', folder: 'Importé de ChatGPT', created: 1700000000000 });
  expect(g[0].messages.map((m) => m.content)).toEqual(['Une recette de crêpes ?', '250 g de farine…', 'Merci']);
  const claude = [{ name: 'Voyage', created_at: '2026-05-01T10:00:00Z', chat_messages: [
    { sender: 'human', text: 'Lisbonne en 3 jours ?', created_at: '2026-05-01T10:00:00Z' },
    { sender: 'assistant', text: '', content: [{ type: 'text', text: 'Jour 1 : Alfama…' }] },
  ] }, { name: 'Vide', chat_messages: [] }];
  const c = parseAIExport(JSON.stringify(claude));
  expect(c).toHaveLength(1);
  expect(c[0].messages).toMatchObject([{ role: 'user', content: 'Lisbonne en 3 jours ?' }, { role: 'assistant', content: 'Jour 1 : Alfama…' }]);
});

test('bilan de la semaine : seulement les données réelles de la semaine', async () => {
  const { weekFacts, factsMarkdown, weekOf } = await import('../src/review.js');
  expect(weekOf('2026-12-06')).toBe('2026-11-30');
  const at = (iso) => new Date(iso + 'T10:00').getTime();
  const data = {
    tasks: [{ id: 1, title: 'Faite', done: true, doneAt: at('2026-12-03') }, { id: 2, title: 'Ancienne', done: true, doneAt: at('2026-11-20') },
      { id: 3, title: 'En retard', done: false, due: '2026-12-01' }, { id: 4, title: 'Bientôt', done: false, due: '2026-12-08' }],
    habits: [{ name: 'Sport', days: { '2026-12-01': true, '2026-12-03': true, '2026-11-01': true } }],
    budget: { transactions: [{ date: '2026-12-02', amount: -30, category: 'Courses' }, { date: '2026-11-02', amount: -99, category: 'Loisirs' }] },
    agenda: [{ date: '2026-12-07', time: '09:00', title: 'Dentiste' }], focusSessions: [{ at: at('2026-12-02'), minutes: 50 }], goals: [], meetings: [],
  };
  const f = weekFacts(data, '2026-12-04');
  expect(f.done.map((t) => t.title)).toEqual(['Faite']);
  expect(f.late.map((t) => t.title)).toEqual(['En retard']);
  expect(f.habits[0].count).toBe(2);
  expect(f.spent).toBe(30);
  expect(f.next[0].title).toBe('Dentiste');
  expect(factsMarkdown(f)).toContain('0.8 h de concentration');
});

test('coffre v2 : code de secours, nouveau PIN, anciens coffres toujours lisibles', async () => {
  const vault = (await import('../electron/vault.cjs')).default;
  const crypto = await import('crypto');
  const { meta, key, recoveryCode } = vault.create('1357');
  expect(recoveryCode).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){5}$/);
  const sealed = vault.seal(key, { secret: 'Léa' });
  expect(vault.unlock(meta, '0000')).toBeNull();
  expect(vault.open(vault.unlock(meta, '1357'), sealed)).toEqual({ secret: 'Léa' });
  const k2 = vault.unlockWithRecovery(meta, recoveryCode.toLowerCase().replace(/-/g, ' '));
  expect(vault.open(k2, sealed)).toEqual({ secret: 'Léa' });
  expect(vault.unlockWithRecovery(meta, 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA')).toBeNull();
  const next = vault.rewrap(meta, k2, '2468', { newRecovery: true });
  expect(vault.unlock(next.meta, '1357')).toBeNull();
  expect(vault.open(vault.unlock(next.meta, '2468'), sealed)).toEqual({ secret: 'Léa' });
  expect(vault.unlockWithRecovery(next.meta, recoveryCode)).toBeNull(); // l'ancien code de secours ne marche plus
  expect(vault.open(vault.unlockWithRecovery(next.meta, next.recoveryCode), sealed)).toEqual({ secret: 'Léa' });
  // Coffre v1 (avant les codes de secours) : la clé était tirée du PIN
  const salt = crypto.randomBytes(16).toString('base64');
  const oldKey = crypto.scryptSync('4321', Buffer.from(salt, 'base64'), 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const v1 = { salt, check: vault.seal(oldKey, 'clara-vault-ok').__vault };
  const oldData = vault.seal(oldKey, [1, 2]);
  const k1 = vault.unlock(v1, '4321');
  expect(vault.open(k1, oldData)).toEqual([1, 2]);
  const up = vault.rewrap(v1, k1, '4321', { newRecovery: true }); // ajout d'un code de secours sans rechiffrer
  expect(vault.open(vault.unlockWithRecovery(up.meta, up.recoveryCode), oldData)).toEqual([1, 2]);
});

test('autorité locale du compagnon : limitée au réseau local, adresse du PC, réémission', async () => {
  const ca = (await import('../electron/localca.cjs')).default;
  const { X509Certificate } = await import('crypto');
  const auth = await ca.createCA();
  const srv = await ca.issueServer(auth, ['192.168.1.97', '8.8.8.8'], 'PC');
  const c = new X509Certificate(srv.cert);
  expect(c.subjectAltName).toContain('IP Address:192.168.1.97');
  expect(c.subjectAltName).not.toContain('8.8.8.8');
  expect(c.verify(new X509Certificate(auth.cert).publicKey)).toBe(true);
  expect(new X509Certificate(auth.cert).ca).toBe(true);
  expect(ca.needsReissue(srv, ['192.168.1.120'])).toBe(true);
  expect(ca.needsReissue(srv, ['192.168.1.97'])).toBe(false);
  expect(ca.isPrivate('172.20.1.1')).toBe(true);
  expect(ca.isPrivate('172.40.1.1')).toBe(false);
});

test('humeurs : 16 portraits, anciennes expressions converties, humeur selon le contexte', () => {
  expect(CLARA_MOODS).toHaveLength(16);
  expect(moodId('sourire')).toBe('bienveillante');
  expect(moodId('clin')).toBe('complice');
  expect(moodId('inconnue')).toBe('bienveillante');
  expect(moodSrc('vigilante')).toBe('./assets/clara/mood-vigilante.webp');
  for (const id of Object.values(MOOD_FOR)) expect(CLARA_MOODS.some((m) => m.id === id)).toBe(true);
  expect(greetingMood({ hour: 9 })).toBe('confiante');
  expect(greetingMood({ hour: 22 })).toBe('apaisee');
  expect(greetingMood({ hour: 12, alert: true })).toBe('vigilante');
  expect(greetingMood({ hour: 12, done: 3 })).toBe('joyeuse');
});

test('recherche globale : accents ignorés, tous les mots requis, notes, réunions et mails', async () => {
  const { searchAll, describeResults, queryWords } = await import('../src/searchAll.js');
  const data = {
    tasks: [{ id: 't', title: 'Appeler le garagiste' }],
    notes: [{ id: 'n', title: 'Idées vacances', body: 'Réserver le gîte à Étretat avant mars' }],
    meetings: [{ id: 'm', title: 'Point budget', at: '2026-11-02T10:00:00Z', transcript: 'On valide le devis du plombier.', minutes: { resume: 'Budget validé', decisions: ['Devis plombier accepté'] } }],
    knowledge: [{ id: 'k', title: 'Contrat.pdf', chunks: [{ text: 'Résiliation possible avec un préavis de deux mois' }] }],
  };
  expect(queryWords('Où est le devis du plombier ?')).toEqual(['est', 'devis', 'plombier']);
  const r1 = searchAll('etretat gite', { data });
  expect(r1.map((r) => r.kind)).toEqual(['Note']);
  expect(r1[0].snippet).toContain('Étretat');
  expect(searchAll('devis plombier', { data })[0]).toMatchObject({ kind: 'Réunion', go: 'meetings' });
  expect(searchAll('préavis', { data })[0].kind).toBe('Document');
  expect(searchAll('garagiste plombier', { data })).toEqual([]); // tous les mots doivent être présents
  const mails = [{ subject: 'Facture électricité', from: 'EDF <noreply@edf.fr>' }];
  expect(searchAll('facture electricite', { data, mails })[0]).toMatchObject({ kind: 'Mail', go: 'mails' });
  expect(describeResults([])).toMatch(/Aucun résultat/);
  expect(describeResults(searchAll('budget', { data }))).toContain('Point budget');
});

test('papiers : lecture IA normalisée, jours restants, date du rappel', async () => {
  const { normalizePaper, daysLeft, reminderDate } = await import('../src/papers.js');
  const p = normalizePaper({ type: 'assurance', emetteur: 'MAIF', montant: '412,50 €', echeance: '2027-03-01', nature_echeance: 'renouvellement', date: 'hier' }, 'auto.pdf');
  expect(p).toMatchObject({ type: 'assurance', issuer: 'MAIF', amount: 412.5, due: '2027-03-01', dueKind: 'renouvellement', date: null });
  expect(normalizePaper({ type: 'inconnu' }, 'x').type).toBe('autre');
  const now = new Date(2027, 1, 20, 10);
  expect(daysLeft('2027-03-01', now)).toBe(9);
  expect(daysLeft('2027-02-10', now)).toBe(-10);
  expect(daysLeft(null, now)).toBeNull();
  expect(reminderDate('2027-02-10', 30, now)).toBeNull();
  const r = reminderDate('2027-03-01', 30, now); // échéance dans 9 jours : rappel au plus tôt, jamais dans le passé
  expect(r > now).toBe(true);
  expect(reminderDate('2027-06-01', 30, now).getDate()).toBe(2);
});

test('journal du soir : réponse IA normalisée', async () => {
  const { normalizeJournal, journalDoneToday } = await import('../src/journal.js');
  expect(normalizeJournal({ resume: 'Bonne journée', humeur: '4', positif: 'null', demain: ['Appeler Paul', '', 'Courses', 'Sport', 'Lire'] }))
    .toEqual({ summary: 'Bonne journée', mood: 4, positive: '', tomorrow: ['Appeler Paul', 'Courses', 'Sport'] });
  expect(normalizeJournal({ humeur: 9 }).mood).toBeNull();
  expect(journalDoneToday([{ date: '2026-12-06' }], '2026-12-06')).toBe(true);
});

test('révision : cartes, boîtes de Leitner, cartes du jour', async () => {
  const { normalizeCards, review, dueCards, mastery } = await import('../src/flashcards.js');
  let n = 0;
  const cards = normalizeCards({ cartes: [{ q: 'Capitale ?', r: 'Paris' }, { q: 'capitale ?', r: 'doublon' }, { q: 'Vide', r: '' }] }, { deck: 'Géo', source: 'note', today: '2026-12-06', uid: () => 'c' + n++ });
  expect(cards).toHaveLength(1);
  const ok = review(cards[0], true, '2026-12-06');
  expect(ok).toMatchObject({ box: 1, due: '2026-12-07', seen: 1, ok: 1 });
  const ok2 = review({ ...ok, box: 3 }, true, '2026-12-06');
  expect(ok2).toMatchObject({ box: 4, due: '2026-12-20' });
  expect(review(ok2, false, '2026-12-06')).toMatchObject({ box: 1, due: '2026-12-07' });
  expect(dueCards([ok2, { ...cards[0], id: 'x', due: '2026-12-01' }], '2026-12-06').map((c) => c.id)).toEqual(['x']);
  expect(mastery([ok2, cards[0]])).toBe(50);
});

test('lecture à voix haute : passages et chevauchement retiré', async () => {
  const { readingParts, joinChunks } = await import('../src/reading.js');
  const parts = readingParts('# Titre\n\nPremière phrase. Deuxième phrase un peu plus longue.\n\n**Gras** et [lien](http://x).', 30);
  expect(parts[0]).toBe('Titre');
  expect(parts.join(' ')).not.toMatch(/[#*[\]]|http/);
  expect(parts.every((p) => p.length <= 45)).toBe(true);
  const a = 'Le contrat débute en janvier et se termine en décembre prochain.';
  expect(joinChunks([a, 'se termine en décembre prochain. La résiliation est libre.'])).toBe(a + ' La résiliation est libre.');
});

test('entretien du PC : catégories, fichiers partiels, nom libre, doublons', async () => {
  const pc = (await import('../electron/pccare.cjs')).default;
  expect(pc.categorize('Facture_EDF_2026.pdf')).toBe('Factures');
  expect(pc.categorize('facture.zip')).toBe('Archives');
  expect(pc.categorize('rapport.docx')).toBe('Documents');
  expect(pc.categorize('IMG_0001.HEIC')).toBe('Images');
  expect(pc.categorize('setup.exe')).toBe('Installateurs');
  expect(pc.categorize('sans-extension')).toBeNull();
  expect(pc.isPartial('film.mkv.crdownload')).toBe(true);
  expect(pc.isPartial('~$doc.docx')).toBe(true);
  expect(pc.isPartial('photo.jpg')).toBe(false);
  const fs = await import('fs'); const os = await import('os'); const path = await import('path');
  const taken = new Set(['D/a.pdf', 'D/a (2).pdf'].map((p) => p.replace('/', path.sep)));
  expect(pc.freeName('D', 'a.pdf', (p) => taken.has(p))).toBe('a (3).pdf');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clara-dup-'));
  const f = (n, t) => { const p = path.join(dir, n); fs.writeFileSync(p, t); return { path: p, size: Buffer.byteLength(t), mtime: Date.now() }; };
  const groups = await pc.findDuplicates([f('a.txt', 'bonjour'), f('b.txt', 'bonjour'), f('c.txt', 'bonsoir')]);
  expect(groups).toHaveLength(1);
  expect(groups[0].files.map((p) => path.basename(p)).sort()).toEqual(['a.txt', 'b.txt']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('scénarios vocaux : phrase reconnue après « CLARA, … »', async () => {
  const { matchScenario, scenarioPhrases } = await import('../src/scenarios.js');
  const r = { id: 'n', name: 'Bonne nuit', enabled: true, trigger: 'phrase', phrase: 'bonne nuit, je vais me coucher', prompt: 'x' };
  expect(scenarioPhrases(r)).toEqual(['bonne nuit', 'je vais me coucher']);
  expect(matchScenario('CLARA, bonne nuit !', [r])).toBe(r);
  expect(matchScenario('Hey Clara je vais me coucher', [r])).toBe(r);
  expect(matchScenario('bonne nuit clara', [r])).toBe(r);
  expect(matchScenario('Comment dire bonne nuit en anglais ?', [r])).toBeNull();
  expect(matchScenario('bonne nuit', [{ ...r, enabled: false }])).toBeNull();
  expect(matchScenario('bonne nuit', [{ ...r, trigger: 'schedule' }])).toBeNull();
});

test('photos : similarité, classement, fichiers à analyser', async () => {
  const { rankPhotos, photosToIndex, prunePhotos, clipQuery } = await import('../src/photos.js');
  const items = [{ path: 'C:/P/a.jpg', mtime: 1, e: [1, 0] }, { path: 'C:/P/b.jpg', mtime: 1, e: [0.6, 0.8] }, { path: 'C:/P/c.jpg', mtime: 1, e: [0, 1] }];
  expect(rankPhotos(items, [1, 0], { min: 0.5 }).map((x) => x.path)).toEqual(['C:/P/a.jpg', 'C:/P/b.jpg']);
  expect(photosToIndex([{ path: 'C:/P/a.jpg', mtime: 1 }, { path: 'C:/P/b.jpg', mtime: 2 }, { path: 'C:/P/d.jpg', mtime: 1 }], items).map((f) => f.path)).toEqual(['C:/P/b.jpg', 'C:/P/d.jpg']);
  expect(prunePhotos(items, 'C:/P', [{ path: 'C:/P/a.jpg' }])).toHaveLength(1);
  expect(clipQuery('chien dans la neige')).toBe('a photo of dog in snow (chien dans la neige)');
});

test('MCP : noms d’outils, dossiers autorisés, flux JSON, variables masquées', async () => {
  const ag = (await import('../electron/agentic.cjs')).default;
  expect(ag.mcpToolName('Navigateur Web', 'browser.click')).toBe('mcp_Navigateur_Web_browser_click');
  expect(ag.mcpToolName('Été', 'x'.repeat(80))).toHaveLength(64);
  expect(ag.insideRoots('C:/Docs/a/b.txt', ['C:\\Docs'])).toBe(true);
  expect(ag.insideRoots('c:/docs', ['C:/Docs/'])).toBe(true);
  expect(ag.insideRoots('C:/Docs2/b.txt', ['C:/Docs'])).toBe(false);
  expect(ag.insideRoots('C:/Docs/../Windows/x', ['C:/Docs'])).toBe(false);
  expect(ag.insideRoots('C:/Docs/x', [])).toBe(false);
  // Ouvrir : liens Web, mail et téléphone ; fichiers locaux absolus ; programmes à confirmer ; le reste refusé.
  expect(ag.openKind('https://exemple.fr/a?b=1')).toBe('url');
  expect(ag.openKind('mailto:a@b.fr')).toBe('url');
  expect(ag.openKind('tel:0102030405')).toBe('url');
  expect(ag.openKind('C:\\Docs\\rapport.pdf')).toBe('file');
  expect(ag.openKind('C:/Docs/outil.EXE')).toBe('run');
  expect(ag.openKind('C:/Docs/raccourci.lnk')).toBe('run');
  expect(ag.openKind('C:/Docs/script.ps1')).toBe('run');
  expect(ag.openKind('\\\\serveur\\partage\\x.exe')).toBe(null);
  expect(ag.openKind('//serveur/partage/x.pdf')).toBe(null);
  expect(ag.openKind('file:///C:/x.exe')).toBe(null);
  expect(ag.openKind('javascript:alert(1)')).toBe(null);
  expect(ag.openKind('ms-settings:privacy')).toBe(null);
  expect(ag.openKind('rapport.pdf')).toBe(null);
  expect(ag.openKind('')).toBe(null);
  // Tout ce qui n'est pas un document connu demande confirmation ; noms piégés refusés.
  expect(ag.openKind('C:/Docs/aide.chm')).toBe('run');
  expect(ag.openKind('C:/Docs/x.settingcontent-ms')).toBe('run');
  expect(ag.openKind('C:/Docs/sans-extension')).toBe('run');
  expect(ag.openKind('C:/Docs/photo.JPG')).toBe('file');
  expect(ag.openKind('C:/Docs/evil.exe.')).toBe(null);
  expect(ag.openKind('C:/Docs/evil.exe ')).toBe(null);
  expect(ag.openKind('C:/Docs/evil.exe::$DATA')).toBe(null);
  expect(ag.openKind('C:/Docs/a.txt:cache.exe')).toBe(null);
  expect(ag.appPage('file:///C:/app/dist/index.html#quick', 'file:///C:/app/dist/index.html')).toBe(true);
  expect(ag.appPage('file:///C:/Users/x/piege.html', 'file:///C:/app/dist/index.html')).toBe(false);
  expect(ag.appPage('http://127.0.0.1:5173/#bubble', 'http://127.0.0.1:5173/')).toBe(true);
  expect(ag.appPage('http://127.0.0.1:51730/', 'http://127.0.0.1:5173/')).toBe(false);
  // Une jonction placée dans un dossier autorisé ne permet pas d'en sortir.
  const fs = await import('fs'); const os = await import('os'); const path = await import('path');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clara-roots-'));
  const root = path.join(tmp, 'autorise'); const dehors = path.join(tmp, 'dehors');
  fs.mkdirSync(root); fs.mkdirSync(dehors); fs.writeFileSync(path.join(dehors, 'secret.txt'), 'x');
  fs.symlinkSync(dehors, path.join(root, 'lien'), 'junction');
  try {
    expect(ag.insideRoots(path.join(root, 'lien', 'secret.txt'), [root])).toBe(true);
    expect(ag.realInside(path.join(root, 'lien', 'secret.txt'), [root])).toBe(false);
    expect(ag.realInside(path.join(root, 'nouveau.txt'), [root])).toBe(true);
    expect(ag.realInside(path.join(root, 'lien', 'nouveau.txt'), [root])).toBe(false);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  const [msgs, rest] = ag.splitJsonLines('{"id":1}\nnot json\n{"id":2}\n{"id"');
  expect(msgs.map((m) => m.id)).toEqual([1, 2]);
  expect(rest).toBe('{"id"');
  expect(ag.mcpResultText({ content: [{ type: 'text', text: 'a' }, { type: 'image' }] })).toBe('a\n[image]');
  expect(ag.maskEnv({ TOKEN: 'secret', VIDE: '' })).toEqual({ TOKEN: '••••••', VIDE: '' });
  expect(ag.mergeEnv({ TOKEN: '••••••', NEW: 'x', ' ': 'y' }, { TOKEN: 'secret' })).toEqual({ TOKEN: 'secret', NEW: 'x' });
});

test('MCP : client stdio réel (initialisation, outils paginés, appel, erreur)', async () => {
  const ag = (await import('../electron/agentic.cjs')).default;
  const path = await import('path');
  const c = new ag.McpClient({ name: 'echo', command: process.execPath, args: [path.resolve('tests/fixtures/mcp-echo.cjs')] }, { logError: () => {}, version: 'test' });
  expect(await c.start()).toBe(true);
  expect(c.status).toBe('running');
  expect(c.tools.map((t) => t.name)).toEqual(['echo', 'boom']);
  expect(await c.call('echo', { texte: 'bonjour' })).toEqual({ ok: true, text: 'écho : bonjour' });
  expect(await c.call('boom', {})).toEqual({ ok: false, text: 'raté' });
  c.stop();
  expect(c.status).toBe('stopped');
});

test('Telegram : découpage des longues réponses, code de jumelage', async () => {
  const tg = (await import('../electron/telegram.cjs')).default;
  const long = ('Paragraphe. '.repeat(300) + '\n\n').repeat(3);
  const parts = tg.splitMessage(long, 4000);
  expect(parts.every((p) => p.length <= 4000)).toBe(true);
  expect(parts.join(' ').replace(/\s+/g, ' ').trim()).toBe(long.replace(/\s+/g, ' ').trim());
  expect(tg.splitMessage('')).toEqual(['…']);
  expect(tg.pairCodeIn('/start 123456')).toBe('123456');
  expect(tg.pairCodeIn(' 654321 ')).toBe('654321');
  expect(tg.pairCodeIn('mon code 123456')).toBeNull();
  // Jumelage : bon code → relié (code consommé) ; 5 essais faux → code annulé ; code expiré → refusé.
  const now = 1000;
  expect(tg.pairTry({ code: '123456', until: now + 1, misses: 0 }, '123456', now)).toEqual({ ok: true, pair: null });
  let p = { code: '123456', until: now + 1, misses: 0 };
  for (let k = 0; k < 4; k++) { const r = tg.pairTry(p, '000000', now); expect(r.ok).toBe(false); p = r.pair; }
  expect(p.misses).toBe(4);
  expect(tg.pairTry(p, '000000', now)).toEqual({ ok: false, pair: null });
  expect(tg.pairTry({ code: '123456', until: now, misses: 0 }, '123456', now)).toEqual({ ok: false, pair: null });
  expect(tg.pairTry(null, '123456', now)).toEqual({ ok: false, pair: null });
  const keep = { code: '123456', until: now + 1, misses: 2 };
  expect(tg.pairTry(keep, null, now)).toEqual({ ok: false, pair: keep });
});

test('outils puissants : désactivés par défaut, refusés à distance, sous-agents', async () => {
  const { buildTools, sensitiveBlocked, setMcpTools, executeTool } = await import('../src/tools.js');
  const data = { agents: {}, projects: [], knowledge: [], skills: [], customActions: [], goals: [] };
  const names = (settings, extra = {}) => buildTools({ data, settings, ...extra }).map((t) => t.function.name);
  expect(names({})).not.toContain('executer_commande');
  expect(names({})).not.toContain('fichiers');
  expect(names({})).toContain('deleguer');
  expect(names({}, { subAgent: true })).not.toContain('deleguer');
  setMcpTools([{ server: 's', serverName: 'Nav', tool: 'click', name: 'mcp_Nav_click', description: 'Clique', schema: { type: 'object', properties: { ref: { type: 'string' } } }, confirm: true }]);
  const mcp = buildTools({ data, settings: {} }).find((t) => t.function.name === 'mcp_Nav_click');
  expect(mcp.function.description).toBe('[Nav] Clique');
  expect(mcp.function.parameters.properties.ref.type).toBe('string');
  expect(sensitiveBlocked({ remote: true })).toMatch(/à distance/);
  expect(sensitiveBlocked({ source: 'routine' })).toMatch(/automatisation/);
  expect(sensitiveBlocked({ source: 'discussion' })).toBeNull();
  const r = await executeTool({ function: { name: 'mcp_Nav_click', arguments: { ref: 'b1' } } }, { data, settings: {}, remote: true });
  expect(r.result).toMatch(/à distance/);
  const c = await executeTool({ function: { name: 'executer_commande', arguments: { commande: 'Remove-Item x', but: 'test' } } }, { data, settings: {}, source: 'routine' });
  expect(c.result).toMatch(/automatisation/);
  setMcpTools([]);
});

test('agents créés : fiche, validation, droits limités, versions', async () => {
  const ca = await import('../src/customAgents.js');
  let n = 0; const uid = () => 'x' + n++;
  expect(ca.normalizeAgentDraft({ nom: 'A' }).error).toMatch(/Nom/);
  expect(ca.normalizeAgentDraft({ nom: 'Devis', consignes: 'court' }).error).toMatch(/courtes/);
  expect(ca.normalizeAgentDraft({ nom: 'Analyse', consignes: 'x'.repeat(40) }, [{ name: 'analyse' }]).error).toMatch(/existe/);
  const d = ca.normalizeAgentDraft({ nom: 'Devis plomberie', description: 'Prépare les devis', consignes: 'Tu es un assistant de devis. Tu demandes les métrés puis tu chiffres.', exemples: ['Devis salle de bain', '', 'Devis cuisine'] });
  expect(d.agent.examples).toEqual(['Devis salle de bain', 'Devis cuisine']);
  // proposé par CLARA : en attente, sans droits sensibles même demandés
  const a = ca.makeAgent(d.agent, { uid, by: 'clara', rights: { web: true, shell: true, files: true, mcp: true }, team: ['analyse', 'analyse'] });
  expect(a).toMatchObject({ id: 'c_x0', status: 'pending', version: 1, team: ['analyse'], rights: { web: true, shell: false, files: false, mcp: false } });
  // créé par l'utilisateur : actif, droits accordés
  expect(ca.makeAgent(d.agent, { uid, by: 'user', rights: { files: true } })).toMatchObject({ status: 'active', rights: { files: true, shell: false } });
  expect(ca.canCreate(Array(20).fill({}))).toBe(false);
  // droits
  expect(ca.rightsAllow(a.rights, 'executer_commande')).toBe(false);
  expect(ca.rightsAllow(a.rights, 'mcp_Nav_click')).toBe(false);
  expect(ca.rightsAllow(a.rights, 'creer_tache')).toBe(true);
  expect(ca.rightsAllow({ ...a.rights, web: false }, 'rechercher_web')).toBe(false);
  expect(ca.rightsAllow(a.rights, 'creer_agent')).toBe(false);
  expect(ca.rightsAllow(undefined, 'executer_commande')).toBe(true);
  // versions : proposition, validation, retour arrière
  const r = ca.proposeRevision(a, { prompt: 'Tu es un assistant de devis. Tu ajoutes toujours la TVA à 10 %.', reason: 'TVA oubliée' });
  expect(r.agent.prompt).toBe(a.prompt);
  const v2 = ca.acceptRevision(r.agent);
  expect(v2).toMatchObject({ version: 2, revision: undefined });
  expect(v2.prompt).toMatch(/TVA/);
  expect(v2.history[0]).toMatchObject({ version: 1, prompt: a.prompt });
  expect(ca.revertAgent(v2).prompt).toBe(a.prompt);
  expect(ca.proposeRevision(v2, { prompt: v2.prompt }).error).toMatch(/changement/);
  expect(ca.customToPersona({ ...v2, status: 'active' })).toMatchObject({ id: 'c_x0', kind: 'persona', custom: true, on: true });
});

test('agents créés : outil creer_agent, délégation en équipe, droits appliqués', async () => {
  const { buildTools, executeTool, delegatesFor } = await import('../src/tools.js');
  const { registerCustomAgents } = await import('../src/agents.js');
  let custom = [];
  const data = { agents: {}, projects: [], knowledge: [], skills: [], customActions: [], goals: [], get customAgents() { return custom; }, setCustomAgents: (f) => { custom = typeof f === 'function' ? f(custom) : f; } };
  const names = (ctx = {}) => buildTools({ data, settings: {}, ...ctx }).map((t) => t.function.name);
  expect(names()).toContain('creer_agent');
  expect(names()).not.toContain('ameliorer_agent');
  const r = await executeTool({ function: { name: 'creer_agent', arguments: { nom: 'Chef de projet', description: 'Coordonne', consignes: 'Tu es chef de projet : tu découpes et confies les parties à ton équipe.', equipe: ['analyse', 'inconnu'] } } }, { data, settings: {} });
  expect(r.skill).toMatchObject({ kind: 'agent', title: 'Chef de projet' });
  expect(custom[0]).toMatchObject({ status: 'pending', team: ['analyse'] });
  registerCustomAgents(custom);
  expect(delegatesFor({ data }).some((a) => a.id === custom[0].id)).toBe(false); // pas encore validé
  custom = custom.map((a) => ({ ...a, status: 'active' }));
  registerCustomAgents(custom);
  expect(delegatesFor({ data }).some((a) => a.id === custom[0].id)).toBe(true);
  // niveau 1 : un chef ne délègue qu'à son équipe ; un agent sans équipe ne délègue pas ; niveau 2 : jamais
  expect(delegatesFor({ data, depth: 1, team: ['analyse'] }).map((a) => a.id)).toEqual(['analyse']);
  expect(delegatesFor({ data, depth: 1, team: [] })).toEqual([]);
  expect(delegatesFor({ data, depth: 2, team: ['analyse'] })).toEqual([]);
  expect(names({ depth: 1 })).not.toContain('creer_agent');
  expect(names()).toContain('ameliorer_agent');
  // droits : outils filtrés et refusés à l'exécution
  const rights = custom[0].rights;
  expect(names({ settings: { shellTools: true }, agentRights: rights })).not.toContain('creer_agent');
  const c = await executeTool({ function: { name: 'executer_commande', arguments: { commande: 'dir', but: 'x' } } }, { data, settings: { shellTools: true }, agentRights: rights });
  expect(c.result).toMatch(/pas le droit/);
  const up = await executeTool({ function: { name: 'ameliorer_agent', arguments: { agent: custom[0].id, consignes: 'Tu es chef de projet : tu fais un planning puis tu confies chaque partie.', raison: 'planning' } } }, { data, settings: {} });
  expect(up.skill).toMatchObject({ kind: 'revision' });
  expect(custom[0].revision.reason).toBe('planning');
  registerCustomAgents([]);
});

// ---------- v2.13 ----------
test('v2.13 Telegram / Discord : pièces jointes et noms de fichiers sûrs', async () => {
  const tg = (await import('../electron/telegram.cjs')).default;
  expect(tg.attachmentOf({ date: 1, voice: { file_id: 'v', file_size: 10 } })).toMatchObject({ fileId: 'v', kind: 'voice', mime: 'audio/ogg' });
  expect(tg.attachmentOf({ date: 1, photo: [{ file_id: 'petit' }, { file_id: 'grand' }] })).toMatchObject({ fileId: 'grand', kind: 'image' });
  expect(tg.attachmentOf({ date: 1, document: { file_id: 'd', file_name: '../../facture?.pdf', mime_type: 'application/pdf' } })).toMatchObject({ kind: 'doc', name: 'facture_.pdf' });
  expect(tg.attachmentOf({ date: 1, document: { file_id: 'd', file_name: 'scan.png', mime_type: 'image/png' } }).kind).toBe('image');
  expect(tg.attachmentOf({ text: 'bonjour' })).toBeNull();
  expect(tg.safeName('C:/Windows/evil:name.txt')).toBe('evil_name.txt');
  expect(tg.safeName('a\u0000b')).toBe('a_b');
  expect(tg.safeName('')).toBe('fichier');
  const dc = (await import('../electron/discord.cjs')).default;
  expect(dc.attachmentKind({ content_type: 'audio/ogg', waveform: 'x' })).toBe('voice');
  expect(dc.attachmentKind({ content_type: 'image/jpeg' })).toBe('image');
  expect(dc.attachmentKind({ content_type: 'application/pdf' })).toBe('doc');
});

test('v2.13 fichiers reçus : papier à suivre, rappel et réponse', async () => {
  const { isPaperLike, paperReminder, paperReply } = await import('../src/inbox.js');
  expect(isPaperLike({ type: 'autre' })).toBe(false);
  expect(isPaperLike({ type: 'facture' })).toBe(true);
  expect(isPaperLike({ type: 'autre', due: '2030-01-10' })).toBe(true);
  expect(paperReminder({ name: 'x' })).toBeNull();
  const r = paperReminder({ issuer: 'EDF', due: '2030-03-01', dueKind: 'paiement' }, 3, () => 'id1');
  expect(r).toMatchObject({ id: 'id1', fired: false });
  expect(r.at.slice(0, 10) <= '2030-02-27').toBe(true);
  expect(paperReply({ issuer: 'EDF', amount: 84.3, due: '2030-03-01' })).toMatch(/EDF · 84,30/);
});

test('v2.13 salle de contrôle : arbre des tâches, arrêt en cascade', async () => {
  const bus = await import('../src/activityBus.js');
  bus._reset();
  let n = 0; const off = bus.subscribe(() => n++);
  const a = bus.startTask({ label: 'Discussion' });
  const b = bus.startTask({ label: 'Sous-agent', parent: a, agent: 'Chercheur' });
  let aborted = false; bus.setAbort(b, () => { aborted = true; });
  bus.taskStep(b, { tool: 'rechercher_web' });
  expect(bus.snapshot().running).toHaveLength(2);
  bus.stopTask(a);
  expect(bus.isStopped(b)).toBe(true);
  expect(aborted).toBe(true);
  bus.taskStep(b, { tool: 'rechercher_web', phase: 'end', label: 'ok' });
  bus.endTask(b); bus.endTask(a);
  const s = bus.snapshot();
  expect(s.running).toHaveLength(0);
  expect(s.done.every((t) => t.status === 'stopped')).toBe(true);
  expect(s.done.find((t) => t.id === b).steps[0].status).toBe('done');
  expect(n).toBeGreaterThan(3);
  off(); bus._reset();
});

test('v2.13 veille : seulement le nouveau, une fois par jour', async () => {
  const w = await import('../src/watch.js');
  const items = [{ key: 'a', text: 'Article A' }, { key: 'b', text: 'Article B' }];
  const watch = { enabled: true, seen: { a: w.hashText('Article  A') } };
  expect(w.newItems(watch, items).map((x) => x.key)).toEqual(['b']);
  const seen = w.updateSeen(watch, items);
  expect(w.newItems({ seen }, items)).toHaveLength(0);
  expect(w.newItems({ seen }, [{ key: 'a', text: 'Article A modifié' }])).toHaveLength(1);
  expect(w.isDue(watch, new Date(2030, 0, 5, 9), 8)).toBe(true);
  expect(w.isDue(watch, new Date(2030, 0, 5, 7), 8)).toBe(false);
  expect(w.isDue({ ...watch, lastRun: '2030-01-05' }, new Date(2030, 0, 5, 9), 8)).toBe(false);
  expect(w.isDue({ enabled: false }, new Date(2030, 0, 5, 9))).toBe(false);
  expect(w.parseUrls('https://a.fr/x, ftp://b.fr javascript:alert(1)\nhttps://a.fr/x http://c.org')).toEqual(['https://a.fr/x', 'http://c.org']);
  expect(w.nothingNew('Rien de notable aujourd’hui.')).toBe(true);
  expect(w.nothingNew('Deux nouveautés')).toBe(false);
});

test('v2.13 banc d’essai : notes automatiques et classement', async () => {
  const b = await import('../src/bench.js');
  const json = b.BENCH_TASKS.find((t) => t.id === 'json');
  const calc = b.BENCH_TASKS.find((t) => t.id === 'calcul');
  expect(b.autoScore(json, 'Voici : {"nom": "EDF", "date": "2027-02-12", "montant": "84,30"}')).toBe(10);
  expect(b.autoScore(json, 'pas de json')).toBe(0);
  expect(b.autoScore(calc, '12,5 × 12 × 0,8\nRésultat : 120 €')).toBe(10);
  expect(b.autoScore(b.BENCH_TASKS[0], 'x')).toBeNull();
  expect(b.parseJudge({ note: 14 })).toBe(10);
  expect(b.parseJudge({ note: 'bof' })).toBeNull();
  const res = [
    { model: 'lent', task: 'json', score: 10, ms: 9000 }, { model: 'rapide', task: 'json', score: 10, ms: 2000 },
    { model: 'faible', task: 'json', score: 3, ms: 1000 }, { model: 'faible', task: 'calcul', score: null, ms: 1000 },
  ];
  const s = b.summarize(res);
  expect(s.map((x) => x.model)).toEqual(['rapide', 'lent', 'faible']);
  expect(s[2].fails).toBe(1);
  expect(b.bestFor(res, 'json')).toBe('rapide');
});

test('v2.13 partage : export sans données, import en attente', async () => {
  const { exportBundle, parseBundle, SHARE_FORMAT } = await import('../src/share.js');
  const agent = { id: 'c_1', name: 'Coach Course', desc: 'course à pied', prompt: 'Tu es un coach de course à pied bienveillant qui prépare des plans.', rights: { web: true, shell: true }, history: ['secret'], examples: [] };
  const skill = { id: 's1', title: 'Préparer un voyage', body: 'Étape 1 : réserver. Étape 2 : valise. Étape 3 : partir.', uses: 9 };
  const b = exportBundle({ agents: [agent], skills: [skill], from: 'Moi' });
  expect(b.format).toBe(SHARE_FORMAT);
  expect(JSON.stringify(b)).not.toMatch(/rights|history|secret|uses/);
  let i = 0;
  const r = parseBundle(JSON.stringify(b), { uid: () => 'id' + (++i), existingAgents: [], customAgents: [], skills: [] });
  expect(r.agents[0]).toMatchObject({ status: 'pending', createdBy: 'import' });
  expect(r.agents[0].rights?.shell).toBeFalsy();
  expect(r.skills[0]).toMatchObject({ pending: true, source: 'import' });
  const again = parseBundle(JSON.stringify(b), { uid: () => 'x' + (++i), existingAgents: r.agents, customAgents: r.agents, skills: r.skills });
  expect(again.agents).toHaveLength(0);
  expect(again.skipped.length).toBe(2);
  expect(parseBundle('{"format":"autre"}', { uid: () => 'z' }).error).toBeTruthy();
  expect(parseBundle('pas du json', { uid: () => 'z' }).error).toBeTruthy();
});

test('v2.13 agenda intelligent : créneaux libres, planification, conflit replacé', async () => {
  const p = await import('../src/planner.js');
  const now = new Date(2030, 2, 4, 8, 0); // lundi 4 mars 2030
  const events = [{ id: 'r', date: '2030-03-04', time: '09:00', dur: '2h', title: 'RDV' }];
  expect(p.freeSlots(events, '2030-03-04')).toEqual([[660, 720], [810, 1080]]);
  const plan = p.planTasks({ tasks: [{ id: 'a', title: 'A', priority: 3 }, { id: 'b', title: 'B', due: '2030-03-04', estimate: 120 }, { id: 'c', title: 'C', done: true }], events, from: '2030-03-04', now });
  expect(plan.map((x) => x.taskId)).toEqual(['b', 'a']); // échéance d'abord
  expect(plan[0]).toMatchObject({ date: '2030-03-04', time: '13:30', dur: '2h', late: false });
  expect(plan[1]).toMatchObject({ time: '11:00', dur: '1h' });
  // déjà planifiée → pas reproposée
  expect(p.planTasks({ tasks: [{ id: 'a', title: 'A' }], events: [{ id: 'x', planned: true, taskId: 'a', date: '2030-03-05', time: '09:00' }], from: '2030-03-04', now })).toHaveLength(0);
  // week-end sauté
  expect(p.firstSlot([], 60, { from: '2030-03-09', now }).date).toBe('2030-03-11');
  // un rendez-vous arrive sur un bloc planifié
  const evs = [...events, { id: 'x', planned: true, taskId: 'a', date: '2030-03-04', time: '14:00', dur: '1h' }, { id: 'n', date: '2030-03-04', time: '14:30', dur: '1h' }];
  const c = p.conflicts(evs);
  expect(c.map((x) => x.id)).toEqual(['x']);
  expect(p.replan(c[0], evs, { now })).toEqual({ date: '2030-03-04', time: '11:00' });
  expect(p.conflicts([{ id: 'r', date: '2030-03-04', time: '09:00', dur: '1h', readOnly: true, planned: true }, { id: 'q', date: '2030-03-04', time: '09:30' }])).toHaveLength(0);
});

test('v2.13 mails : tri, résumé du matin, abonnements', async () => {
  const m = await import('../src/mailSort.js');
  const pub = { from: 'Boutique <newsletter@shop.fr>', subject: 'Soldes : -50 % sur tout', seen: false };
  const imp = { from: 'Impôts <noreply@dgfip.fr>', subject: 'Action requise : votre déclaration', seen: false };
  const nor = { from: 'Paul <paul@ami.fr>', subject: 'Ce week-end ?', seen: false };
  expect(m.classifyMail(pub)).toBe('pub');
  expect(m.classifyMail(imp)).toBe('important');
  expect(m.classifyMail(nor)).toBe('normal');
  expect(m.classifyMail(pub, { 'newsletter@shop.fr': 'important' })).toBe('important');
  const d = m.mailDigest([pub, imp, nor, { ...nor, seen: true }]);
  expect(d).toMatchObject({ count: 3, important: 1, pubs: 1 });
  expect(d.text).toMatch(/3 nouveaux mails.*Impôts.*1 pub mise de côté/);
  expect(m.mailDigest([]).count).toBe(0);
  expect(m.isSubscriptionMail({ subject: 'Votre facture Netflix' })).toBe(true);
  expect(m.isSubscriptionMail({ subject: 'Salut' })).toBe(false);
  const now = new Date(2030, 2, 10);
  const s = m.parseSubscription('{"abonnement": true, "service": "Netflix", "montant": "13,49", "periodicite": "monthly", "prochaine_date": ""}', { fromAddr: 'info@netflix.com', date: '2030-02-15' }, now);
  expect(s).toMatchObject({ service: 'Netflix', amount: 13.49, period: 'mensuel', next: '2030-03-15', from: 'info@netflix.com' });
  expect(m.parseSubscription('{"abonnement": false}')).toBeNull();
  expect(m.parseSubscription('nimporte quoi')).toBeNull();
  let list = m.mergeSubscription([], s, () => 's1');
  list = m.mergeSubscription(list, { ...s, service: 'NETFLIX', amount: null, next: '2030-04-15' }, () => 's2');
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ id: 's1', amount: 13.49, next: '2030-04-15' });
  list = m.mergeSubscription(list, { service: 'Antivirus', amount: 60, period: 'annuel', next: '2030-03-12' }, () => 's3');
  expect(m.monthlyTotal(list)).toBe(18.49);
  expect(m.renewalsDue(list, now, 3).map((x) => x.service)).toEqual(['Antivirus']);
  expect(m.renewalsDue(list.map((x) => ({ ...x, ignored: true })), now, 3)).toHaveLength(0);
  expect(m.guessNext('2029-03-01', 'annuel', now)).toBe('2031-03-01');
});

test('v2.13 profil enfant : horaires, outils, consignes, journal parents', async () => {
  const c = await import('../src/childMode.js');
  const child = { on: true, from: '08:00', to: '20:00', days: [1, 2, 3, 4, 5] };
  expect(c.inChildHours(child, new Date(2030, 2, 4, 10))).toBe(true); // lundi 10 h
  expect(c.inChildHours(child, new Date(2030, 2, 4, 21))).toBe(false);
  expect(c.inChildHours(child, new Date(2030, 2, 9, 10))).toBe(false); // samedi
  expect(c.inChildHours({ on: false }, new Date(2030, 2, 9, 3))).toBe(true);
  const night = { on: true, from: '18:00', to: '02:00', days: [5] }; // vendredi soir
  expect(c.inChildHours(night, new Date(2030, 2, 8, 23))).toBe(true);
  expect(c.inChildHours(night, new Date(2030, 2, 9, 1))).toBe(true); // samedi 1 h, suite du vendredi
  expect(c.inChildHours(night, new Date(2030, 2, 9, 19))).toBe(false);
  expect(c.childToolAllowed('creer_tache')).toBe(true);
  for (const t of ['rechercher_web', 'executer_commande', 'fichiers', 'creer_agent', 'deleguer', 'mcp_x_y', 'piloter_maison']) expect(c.childToolAllowed(t)).toBe(false);
  expect(c.childPrompt({ age: 8 }, 'Léo')).toMatch(/Léo.*8 ans[\s\S]*119/);
  expect(c.flagOf('je suis triste, on se moque de moi')).toBe('détresse');
  expect(c.flagOf('comment faire une division ?')).toBeNull();
  let r = c.addReport({}, 'p1', 'Comment marche une division ?', Date.now());
  r = c.addReport(r, 'p1', 'Quelqu’un veut mon mot de passe', Date.now());
  r = c.addReport(r, 'p1', '   ', Date.now());
  expect(r.p1).toHaveLength(2);
  const s = c.childSummary(r.p1);
  expect(s).toMatchObject({ total: 2 });
  expect(s.flagged[0].flag).toBe('danger');
  expect(c.childSummary([{ at: Date.now() - 30 * 86400000, q: 'vieux' }]).total).toBe(0);
});

test('v2.13 outils : profil enfant limité, revérifié à l’exécution', async () => {
  const { buildTools, executeTool } = await import('../src/tools.js');
  const data = { agents: {}, projects: [], knowledge: [], skills: [], customActions: [], goals: [], customAgents: [] };
  const settings = { web: true, userName: 'Léo', childMode: { on: true } };
  const names = buildTools({ data, settings, home: {}, convs: [] }).map((t) => t.function.name);
  expect(names.every((n) => ['calculer', 'calculer_date', 'terminer_tache', 'modifier_tache', 'verifier_creneau', 'creer_tache', 'creer_rappel', 'lancer_minuteur', 'creer_note', 'ajouter_agenda', 'memoriser', 'rechercher_conversations', 'utiliser_savoir_faire'].includes(n))).toBe(true);
  expect(names).not.toContain('rechercher_web');
  const r = await executeTool({ function: { name: 'rechercher_web', arguments: { requete: 'x' } } }, { data, settings });
  expect(r.result).toMatch(/profil enfant/);
});

// ---------- v2.14 ----------
test('v2.14 outils : planifier_taches (annulable en bloc), verifier_arnaque, file de nuit', async () => {
  const { executeTool, undoAction, buildTools } = await import('../src/tools.js');
  let agenda = []; let night = []; let actions = [];
  const data = {
    agents: {}, projects: [], knowledge: [], skills: [], customActions: [], goals: [], customAgents: [], memories: [],
    tasks: [{ id: 't1', title: 'Rapport', priority: 3 }, { id: 't2', title: 'Courses', priority: 1 }],
    get agenda() { return agenda; }, setAgenda: (f) => { agenda = f(agenda); },
    setNightQueue: (f) => { night = f(night); }, setActions: (f) => { actions = f(actions); }, log: () => {},
  };
  expect(buildTools({ data, settings: {} }).map((t) => t.function.name)).toEqual(expect.arrayContaining(['planifier_taches', 'verifier_arnaque', 'ajouter_file_nuit']));
  const r = await executeTool({ function: { name: 'planifier_taches', arguments: { jours: 3, taches: ['rapport'] } } }, { data, settings: {} });
  expect(agenda).toHaveLength(1);
  expect(agenda[0]).toMatchObject({ planned: true, taskId: 't1', title: '⏱ Rapport' });
  expect(r.created.ids).toHaveLength(1);
  expect(undoAction(actions[0], data)).toBe(true);
  expect(agenda).toHaveLength(0);
  const s = await executeTool({ function: { name: 'verifier_arnaque', arguments: { message: 'URGENT : votre colis est en attente, réglez 1,99 € de frais de livraison ici https://laposte-suivi-colis.info/pay' } } }, { data, settings: { model: '' } });
  expect(s.result).toMatch(/Arnaque probable/);
  await executeTool({ function: { name: 'ajouter_file_nuit', arguments: { travail: 'Synthèse de mes notes de la semaine' } } }, { data, settings: {} });
  expect(night[0]).toMatchObject({ status: 'pending' });
});

test('v2.14 budget : dépenses récurrentes et abonnements rapprochés', async () => {
  const r = await import('../src/recurring.js');
  expect(r.normLabel('PRLV SEPA NETFLIX.COM 12/03 REF 8841')).toBe('netflix com');
  const tx = [
    { date: '2030-01-05', label: 'PRLV SEPA NETFLIX.COM 05/01', amount: -13.49, category: 'Loisirs' },
    { date: '2030-02-05', label: 'PRLV SEPA NETFLIX.COM 05/02', amount: -13.49, category: 'Loisirs' },
    { date: '2030-01-08', label: 'CB SALLE DE SPORT FITNESS', amount: -29.9, category: 'Santé' },
    { date: '2030-02-08', label: 'CB SALLE DE SPORT FITNESS', amount: -29.9, category: 'Santé' },
    { date: '2030-01-10', label: 'CB CARREFOUR', amount: -54.2 }, { date: '2030-02-11', label: 'CB CARREFOUR', amount: -132.7 },
    { date: '2030-02-12', label: 'CB BOULANGERIE', amount: -4.5 },
  ];
  const rec = r.detectRecurring(tx);
  expect(rec.map((x) => x.amount)).toEqual([29.9, 13.49]); // Carrefour : montants trop différents
  const o = r.recurringOverview(tx, [{ id: 's1', service: 'Netflix', amount: 13.49, period: 'mensuel', next: '2030-03-05' }, { id: 's2', service: 'Antivirus', amount: 60, period: 'annuel' }]);
  expect(o.items.find((x) => x.name === 'Netflix')).toMatchObject({ source: 'mail' });
  expect(o.items.find((x) => x.name === 'Netflix').bank).toBeTruthy();
  expect(o.items.filter((x) => x.source === 'banque')).toHaveLength(1);
  expect(o.monthly).toBe(48.39);
  expect(o.yearly).toBe(580.68);
});

test('v2.14 anti-arnaque : indices, imitation de marque, verdict prudent', async () => {
  const s = await import('../src/scam.js');
  expect(s.lookalike('ameli-remboursement.com')).toBe('ameli');
  expect(s.lookalike('ameli.fr')).toBeNull();
  expect(s.lookalike('www.impots.gouv.fr')).toBeNull();
  const a = s.scamSignals('Votre compte a été suspendu. Vérifiez votre identité sous 24h : https://bit.ly/x12 et donnez le code reçu par SMS.', { from: 'Service <securite@paypal-verification.net>' });
  expect(a.score).toBeGreaterThanOrEqual(7);
  expect(a.signals.map((x) => x.id)).toEqual(expect.arrayContaining(['blocage', 'urgence', 'court', 'identifiants', 'expediteur']));
  expect(s.verdictOf(s.scamSignals('Salut, on dîne ensemble jeudi ?').score)).toBe('fiable');
  // le modèle peut rendre plus prudent, jamais moins
  expect(s.combineVerdict({ score: 0, signals: [] }, { verdict: 'arnaque', raisons: ['x'] }).verdict).toBe('arnaque');
  expect(s.combineVerdict(a, { verdict: 'fiable' }).verdict).toBe('arnaque');
  expect(s.combineVerdict(a, null).advice).toMatch(/33700/);
});

test('v2.14 santé du PC : rapport à partir du relevé', async () => {
  const { healthReport } = await import('../src/pcHealth.js');
  const GB = 1024 ** 3; const now = Date.UTC(2030, 5, 1);
  const r = healthReport({
    disks: [{ name: 'SSD', type: 'SSD', health: 'Healthy', size: 1000 * GB, wear: 85 }, { name: 'HDD', health: 'Warning' }],
    volumes: [{ letter: 'C', free: 3 * GB, size: 500 * GB }, { letter: 'D', free: 60 * GB, size: 500 * GB }],
    devices: [{ name: 'Wi-Fi', status: 'Error', class: 'Net' }, { name: 'Intel IPF', status: 'Degraded' }],
    startup: Array.from({ length: 8 }, (_, i) => ({ name: 'App' + i, command: 'app.exe' })).concat([{ name: 'OneDrive', command: 'onedrive.exe' }]),
    updates: { count: 2, security: 1, titles: ['KB1'] }, bootTime: now - 20 * 86400000, pendingReboot: true,
  }, now);
  expect(r.level).toBe('alert');
  const t = r.items.map((i) => `${i.level}:${i.title}`);
  expect(t[0]).toMatch(/^alert:/);
  expect(t.join('\n')).toMatch(/HDD.*Warning/);
  expect(t.join('\n')).toMatch(/usé à 85/);
  expect(t.join('\n')).toMatch(/C: presque plein/);
  expect(t.join('\n')).toMatch(/D: 12 % libres/);
  expect(t.join('\n')).toMatch(/warn:2 mises à jour en attente, dont 1 de sécurité/);
  expect(t.join('\n')).toMatch(/warn:1 périphérique en erreur/);
  expect(t.join('\n')).toMatch(/info:1 composant en fonctionnement réduit/);
  expect(t.join('\n')).toMatch(/warn:8 programmes/); // OneDrive ignoré
  expect(t.join('\n')).toMatch(/20 jours/);
  expect(healthReport({ disks: [{ name: 'A', health: 'Healthy' }], devices: [], updates: { count: 0 } }).level).toBe('ok');
});

test('v2.14 déclencheurs : mail, USB, rendez-vous, inactivité, nuit', async () => {
  const t = await import('../src/triggers.js');
  expect(t.mailMatches({ mailFrom: 'banque, impots', mailSubject: '' }, { from: 'Ma Banque <x@b.fr>', subject: 'Relevé' })).toBe(true);
  expect(t.mailMatches({ mailFrom: 'banque', mailSubject: 'urgent' }, { from: 'Ma Banque', subject: 'Relevé' })).toBe(false);
  expect(t.mailMatches({}, { from: 'a', subject: 'b' })).toBe(true);
  expect(t.newMails([{ uid: 5 }, { uid: 7 }], null)).toEqual({ fresh: [], lastUid: 7 }); // premier passage : rien
  expect(t.newMails([{ uid: 7 }, { uid: 9 }], 7).fresh.map((m) => m.uid)).toEqual([9]);
  expect(t.newDrives(null, [{ id: 'a' }])).toEqual([]);
  expect(t.newDrives([{ id: 'a' }], [{ id: 'a' }, { id: 'b', label: 'SAUVEGARDE', mount: 'E:' }]).map((d) => d.id)).toEqual(['b']);
  expect(t.usbMatches({ usbLabel: 'sauvegarde' }, { label: 'SAUVEGARDE', mount: 'E:' })).toBe(true);
  const now = new Date(2030, 0, 7, 9, 45);
  const ag = [{ id: 'e', date: '2030-01-07', time: '10:00', title: 'Dentiste' }, { id: 'p', date: '2030-01-07', time: '10:00', title: 'bloc', planned: true }];
  expect(t.eventsDueSoon(ag, 15, now, {}).map((e) => e.id)).toEqual(['e']);
  expect(t.eventsDueSoon(ag, 15, now, { 'e@2030-01-07': 1 })).toHaveLength(0);
  expect(t.eventsDueSoon(ag, 30, now, {})).toHaveLength(0);
  let s = t.idleFire({ idleMin: 10 }, 700, undefined); expect(s.fire).toBe(true);
  s = t.idleFire({ idleMin: 10 }, 900, s.armed); expect(s.fire).toBe(false); // une seule fois par période
  s = t.idleFire({ idleMin: 10 }, 5, s.armed); s = t.idleFire({ idleMin: 10 }, 700, s.armed); expect(s.fire).toBe(true);
  expect(t.nightReady({}, new Date(2030, 0, 8, 2), 20 * 60, false)).toBe('2030-1-7');
  expect(t.nightReady({ lastNight: '2030-1-7' }, new Date(2030, 0, 8, 3), 20 * 60, false)).toBeNull();
  expect(t.nightReady({}, new Date(2030, 0, 8, 2), 20 * 60, true)).toBeNull(); // sur batterie
  expect(t.nightReady({}, new Date(2030, 0, 8, 14), 20 * 60, false)).toBeNull();
  expect(t.triggerContext('mail', { from: 'A', subject: 'B' })).toMatch(/lecture seule/);
});

test('v2.14 frigo : ingrédients, recettes, manquants aux courses', async () => {
  const f = await import('../src/fridge.js');
  expect(f.parseIngredients({ ingredients: ['Des oeufs', 'lait', 'lait', 'x'] })).toEqual(['oeufs', 'lait']);
  expect(f.parseIngredients('courgette, du riz; fromage')).toEqual(['courgette', 'riz', 'fromage']);
  const rec = f.parseRecipes({ repas: [{ nom: 'Omelette', temps: '10 min', utilise: ['oeufs'], manque: ['ciboulette'], etapes: ['Battre', 'Cuire'] }, { nom: '' }] });
  expect(rec).toHaveLength(1);
  expect(rec[0]).toMatchObject({ name: 'Omelette', missing: ['ciboulette'], steps: ['Battre', 'Cuire'] });
  expect(f.missingToShopping([...rec, { missing: ['ciboulette', 'pain'] }], [{ name: 'Pain', done: false }])).toEqual(['ciboulette']);
  expect(f.recipesPrompt(['oeufs'], { people: 4 })).toMatch(/4 personne/);
});

test('v2.14 formulaires PDF : lecture des champs, valeurs sûres, copie remplie', async () => {
  const forms = await import('../src/forms.js');
  const { PDFDocument } = (await import('pdf-lib')).default || await import('pdf-lib');
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 300]);
  const form = doc.getForm();
  form.createTextField('nom_naissance').addToPage(page, { x: 10, y: 250 });
  const cp = form.createTextField('code_postal'); cp.setMaxLength(5); cp.addToPage(page, { x: 10, y: 200 });
  form.createCheckBox('accepte').addToPage(page, { x: 10, y: 150 });
  const dd = form.createDropdown('situation'); dd.addOptions(['Célibataire', 'Marié(e)']); dd.addToPage(page, { x: 10, y: 100 });
  const bytes = await doc.save();
  const fx = (await import('../electron/forms.cjs')).default;
  const fields = await fx.readFields(bytes);
  expect(fields.map((x) => x.type)).toEqual(['text', 'text', 'checkbox', 'choice']);
  expect(fields[1].max).toBe(5);
  const vals = forms.normalizeFill(fields, { nom_naissance: 'Martin', code_postal: '750123', accepte: 'oui', situation: 'marié(e)', inconnu: 'x', autre: '' });
  expect(vals).toEqual({ nom_naissance: 'Martin', code_postal: '75012', accepte: true, situation: 'Marié(e)' });
  const out = await fx.fillPdf(bytes, vals);
  expect(out.filled).toBe(4);
  const again = await fx.readFields(out.bytes);
  expect(again.find((x) => x.name === 'nom_naissance').value).toBe('Martin');
  expect(again.find((x) => x.name === 'accepte').value).toBe(true);
  expect(forms.fieldLabel('form1[0].nomNaissance[0]')).toBe('Nom Naissance');
  expect(forms.knownFacts({ settings: { userName: 'Léa' }, memories: [{ text: 'Habite à Lyon' }] })).toMatch(/Léa[\s\S]*Lyon/);
  expect(forms.formPrompt(fields, 'x')).toMatch(/N'invente jamais/);
});

test('v2.14 coach de langue : réponse, correction, vocabulaire en fiches', async () => {
  const c = await import('../src/langCoach.js');
  expect(c.coachSystem('es', 'B1', 'voyage')).toMatch(/espagnol[\s\S]*B1[\s\S]*voyage/);
  const r = c.parseCoach({ reponse: 'Great! Where?', correction: 'aucune', mots: [{ mot: 'trip', traduction: 'voyage' }, { mot: '' }] });
  expect(r).toEqual({ reply: 'Great! Where?', correction: '', words: [{ word: 'trip', tr: 'voyage' }] });
  expect(c.parseCoach(null, 'texte brut').reply).toBe('texte brut');
  let i = 0;
  const cards = c.wordsToCards([{ word: 'trip', tr: 'voyage' }, { word: 'Trip', tr: 'voyage' }, { word: 'tea', tr: 'thé' }], { lang: 'en', cards: [{ deck: 'Anglais', q: 'tea' }], today: '2030-01-01', uid: () => 'c' + (++i) });
  expect(cards).toEqual([{ id: 'c1', deck: 'Anglais', source: 'Coach de langue', q: 'trip', a: 'voyage', box: 0, due: '2030-01-01', created: '2030-01-01' }]);
  expect(c.coachPrompt([{ role: 'me', text: 'hi' }, { role: 'coach', text: 'hello' }], 'bye')).toBe('Élève : hi\nProfesseur : hello\nÉlève : bye');
});

test('v2.14 sous-titres : bruit, français, lignes', async () => {
  const c = await import('../src/captions.js');
  for (const n of ['[Musique]', '  ', '...', 'Merci d’avoir regardé', '♪♪']) expect(c.isNoise(n)).toBe(true);
  expect(c.isNoise('Bonjour à tous')).toBe(false);
  expect(c.looksFrench('Je pense que nous allons commencer la réunion.')).toBe(true);
  expect(c.looksFrench('I think we should start the meeting now.')).toBe(false);
  let l = c.pushLine([], 'Hello');
  l = c.pushLine(l, 'everyone, welcome.');
  expect(l).toEqual(['Hello everyone, welcome.']);
  l = c.pushLine(l, 'Second.'); l = c.pushLine(l, 'Third sentence here is long enough to stay.'); l = c.pushLine(l, 'Fourth.');
  expect(l).toHaveLength(3);
});

test('v2.14 carte de la mémoire : nœuds, liens par mention, disposition', async () => {
  const g = await import('../src/memoryGraph.js');
  expect(g.mentions('Julie aime le vélo', 'julie')).toBe(true);
  expect(g.mentions('Juliette aime le vélo', 'Julie')).toBe(false);
  expect(g.mentions('Léo', 'Lé')).toBe(false); // nom trop court
  const graph = g.buildGraph({
    family: { members: [{ id: 'f1', name: 'Julie', relation: 'sœur' }] },
    contacts: [{ id: 'c1', name: 'Julie' }, { id: 'c2', name: 'Marc Dupont', org: 'Projet Maison' }],
    projects: [{ id: 'p1', name: 'Maison' }], goals: [{ id: 'g1', title: 'Courir un marathon' }],
    notes: [{ id: 'n1', title: 'Devis Maison', body: 'Appeler Marc Dupont' }],
    memories: [{ id: 'm1', text: 'Julie est allergique aux noix' }, { id: 'm2', text: 'Aime le café', pending: true }],
    tasks: [{ id: 't', projectId: 'p1', goalId: 'g1' }],
  });
  expect(graph.nodes.filter((n) => n.type === 'person').map((n) => n.label)).toEqual(['Julie', 'Marc Dupont']); // doublon fusionné
  expect(graph.nodes.some((n) => n.id === 'm_m2')).toBe(false); // souvenir en attente exclu
  const has = (a, b) => graph.edges.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
  expect(has('m_m1', 'f_f1')).toBe(true);
  expect(has('n_n1', 'p_p1')).toBe(true);
  expect(has('n_n1', 'c_c2')).toBe(true);
  expect(has('c_c2', 'p_p1')).toBe(true);
  expect(has('p_p1', 'g_g1')).toBe(true);
  expect(g.neighbors(graph, 'p_p1').map((n) => n.id).sort()).toEqual(['c_c2', 'g_g1', 'n_n1']);
  const pos = g.layout(graph, { w: 400, h: 300, iterations: 50 });
  expect(Object.keys(pos)).toHaveLength(graph.nodes.length);
  expect(Object.values(pos).every((p) => p.x >= 30 && p.x <= 370 && p.y >= 30 && p.y <= 270)).toBe(true);
  expect(g.layout(graph, { w: 400, h: 300, iterations: 50 })).toEqual(pos); // déterministe
});

test('v2.14 réponse vocale : texte lisible pour la voix', async () => {
  const { speechText } = await import('../src/voiceReply.js');
  expect(speechText('**Bonjour** ! Voir [le site](https://x.fr) ou https://y.fr\n```js\ncode\n```')).toBe('Bonjour ! Voir le site ou');
  const long = 'Phrase un. '.repeat(200);
  const s = speechText(long, 100);
  expect(s.length).toBeLessThan(150);
  expect(s).toMatch(/La suite est dans le message écrit\.$/);
});

test('v2.15 maison : prises de médicaments, stock, vaccins', async () => {
  const h = await import('../src/household.js');
  const now = new Date(2026, 11, 6, 9, 30);
  const meds = [{ id: 'm1', name: 'Doliprane', times: ['08:00', '20:00'], stock: 10, perDose: 2, start: '2026-12-01' }, { id: 'm2', name: 'Vit D', times: ['09:15'], paused: true }];
  const day = h.dosesOfDay(meds, {}, now);
  expect(day.map((d) => [d.time, d.status])).toEqual([['08:00', 'en retard'], ['20:00', 'à prendre']]);
  expect(h.dosesToRemind(meds, {}, now)).toHaveLength(1);
  expect(h.dosesToRemind(meds, {}, now, { [day[0].key]: 1 })).toHaveLength(0);
  let st = { ...h.EMPTY_HOUSEHOLD, meds };
  st = h.recordDose(st, day[0].key, true);
  expect(st.meds[0].stock).toBe(8);
  st = h.recordDose(st, day[0].key, true);
  expect(st.meds[0].stock).toBe(8); // déjà notée : pas de double décompte
  st = h.recordDose(st, day[0].key, false);
  expect(st.meds[0].stock).toBe(10); // sautée finalement : stock rendu
  expect(h.daysLeft(st.meds[0])).toBe(2);
  expect(h.stockAlerts(st.meds, 7, '2026-12-06').map((m) => m.id)).toEqual(['m1']);
  expect(h.vaccinesDue([{ name: 'DTP', next: '2027-01-10' }, { name: 'Grippe', next: '2027-06-01' }], now, 60).map((v) => v.name)).toEqual(['DTP']);
  const doses = { [h.doseKey('m1', '2026-12-05', '08:00')]: { taken: true } };
  expect(h.adherence(meds, doses, now, 1)).toBe(50);
});

test('v2.15 maison : inventaire, voiture, plantes', async () => {
  const h = await import('../src/household.js');
  const now = new Date(2026, 11, 6);
  expect(h.parseItem({ nom: 'Lave-linge', categorie: 'électroménager', marque: 'Bosch', valeur_estimee: '499,9' })).toEqual({ name: 'Lave-linge', category: 'électroménager', brand: 'Bosch', value: 500 });
  expect(h.parseItem({ nom: '' })).toBeNull();
  const items = [{ name: 'TV', room: 'Salon', value: 800, warrantyUntil: '2026-12-20' }, { name: 'Canapé', room: 'Salon', value: 1200 }, { name: 'Vélo', value: 300 }];
  expect(h.inventoryTotal(items)).toBe(2300);
  expect(h.byRoom(items).map((g) => [g.room, g.total])).toEqual([['Salon', 2000], ['Sans pièce', 300]]);
  expect(h.warrantiesEnding(items, now, 30).map((i) => i.name)).toEqual(['TV']);
  expect(h.inventoryCsv([{ name: 'Lampe "design"', value: 50 }]).split('\r\n')[1]).toContain('"Lampe ""design"""');
  const car = { km: 50000, deadlines: { ct: '2026-12-20', insurance: '2027-05-01', serviceKm: 52000 }, entries: [
    { kind: 'plein', km: 50000, liters: 40, cost: 70, date: '2026-11-01' }, { kind: 'plein', km: 50600, liters: 36, cost: 65, date: '2026-11-15' },
    { kind: 'entretien', cost: 180, date: '2026-10-01', km: 51200 }, { kind: 'plein', km: 51000, liters: 24, cost: 40, date: '2025-01-01' }] };
  expect(h.consumption(car)).toBe(6);
  expect(h.carCosts(car, now)).toMatchObject({ plein: 135, entretien: 180, total: 315 });
  expect(h.carDue(car, now, 30).map((d) => d.kind)).toEqual(['ct', 'serviceKm']);
  const p = h.parsePlant({ nom_commun: 'Monstera', espece: 'Monstera deliciosa', arrosage_jours_ete: 7, arrosage_jours_hiver: 99 });
  expect([p.summer, p.winter]).toEqual([7, 8]);
  expect(h.waterEvery(p, 5)).toBe(7);
  expect(h.waterEvery(p, 11)).toBe(8);
  const plants = h.plantsToWater([{ id: 'a', ...p, lastWatered: '2026-11-25' }, { id: 'b', ...p, lastWatered: '2026-12-05' }], now);
  expect(plants.map((x) => [x.id, x.late])).toEqual([['a', 3]]);
});

test('v2.15 atelier : chapitres, voix, traduction, diaporama, mémoires, devoirs', async () => {
  const m = await import('../src/makers.js');
  expect(m.wordCount('L’été, il fait beau-temps !')).toBe(4);
  const book = `Titre\n\nChapitre 1\n${'Il était une fois. '.repeat(30)}\nChapitre 2 : La suite\n${'Puis vint la nuit. '.repeat(30)}`;
  const ch = m.splitChapters(book);
  expect(ch.map((c) => c.title)).toEqual(['Chapitre 1', 'Chapitre 2 : La suite']);
  expect(m.splitChapters('mot '.repeat(15000), 20000).length).toBe(3);
  const parts = m.ttsChunks('Une phrase. Deux phrases ! Trois ? ' + 'x'.repeat(30), 20);
  expect(parts.every((p) => p.length <= 20)).toBe(true);
  expect(parts[0]).toBe('Une phrase.');
  // WAV 16 bits mono minimal
  const wav = new Uint8Array(44 + 4); const dv = new DataView(wav.buffer);
  [...'RIFF'].forEach((c, i) => { wav[i] = c.charCodeAt(0); }); [...'WAVEfmt '].forEach((c, i) => { wav[8 + i] = c.charCodeAt(0); });
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, 22050, true); dv.setUint16(34, 16, true);
  [...'data'].forEach((c, i) => { wav[36 + i] = c.charCodeAt(0); }); dv.setUint32(40, 4, true); dv.setInt16(44, 1000, true); dv.setInt16(46, -5, true);
  const w = m.parseWav(wav);
  expect([w.sampleRate, w.channels, [...w.samples]]).toEqual([22050, 1, [1000, -5]]);
  expect(m.trackName(2, 'Le / retour?')).toBe('03 - Le  retour.mp3');
  const md = '# Titre\n\nUn paragraphe.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n## Partie 2\n\nTexte.';
  expect(m.splitMarkdown(md, 1000)).toEqual(['# Titre\n\nUn paragraphe.\n\n| a | b |\n|---|---|\n| 1 | 2 |', '## Partie 2\n\nTexte.']);
  expect(m.cleanTranslation('```markdown\n# Title\n```')).toBe('# Title');
  const deck = m.normalizeDeck({ titre: 'Bilan', diapos: [{ titre: 'Chiffres', points: ['A', '', 'B'], notes: 'Dire X' }, { titre: '', points: [] }] });
  expect(deck).toEqual({ title: 'Bilan', subtitle: '', slides: [{ title: 'Chiffres', bullets: ['A', 'B'], notes: 'Dire X' }] });
  expect(m.normalizeDeck({})).toBeNull();
  expect(m.parseStory('# La ferme\n\nJ’avais six ans.')).toEqual({ title: 'La ferme', body: 'J’avais six ans.' });
  const fb = m.familyBook([{ who: 'Mamie', title: 'B', body: 'b', date: '2026-02-01' }, { who: 'Mamie', title: 'A', body: 'a', date: '2026-01-01' }]);
  expect(fb.indexOf('## A')).toBeLessThan(fb.indexOf('## B'));
  expect(m.tutorSystem('CM1')).toContain('ne donne JAMAIS la réponse');
  expect(m.looksLikeAnswer('Donc la réponse est 42.')).toBe(true);
  expect(m.looksLikeAnswer('Que vaut 6 × 7 selon toi ?')).toBe(false);
  const { todo, keep } = m.indexDiff([{ path: 'a', mtime: 1 }, { path: 'b', mtime: 1 }], [{ path: 'a', mtime: 1 }, { path: 'b', mtime: 2 }, { path: 'c', mtime: 1 }]);
  expect([todo.map((f) => f.path), keep.map((d) => d.path)]).toEqual([['b', 'c'], ['a']]);
  const { rankPassages } = await import('../src/ai.js');
  const idx = [{ path: 'x', name: 'devis.pdf', model: '', text: m.fileDocText({ name: 'devis_cuisine.pdf', dir: 'Maison' }, 'Devis pour la pose de la cuisine') }, { path: 'y', name: 'photo.jpg', model: '', text: 'photo vacances plage' }];
  expect(rankPassages(m.indexDocs(idx), 'devis cuisine', { k: 3 }).map((r) => r.docId)).toEqual(['x']);
});

test('v2.15 PowerPoint et EPUB (processus principal)', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const mk = require('../electron/makers.cjs');
  const buf = await mk.buildPptx({ title: 'Test', subtitle: 'Sous-titre', slides: [{ title: 'Diapo', bullets: ['Un', 'Deux'], notes: 'Notes orateur' }] });
  expect(buf.slice(0, 2).toString()).toBe('PK');
  const JSZip = require('jszip');
  const zip = await JSZip.loadAsync(buf);
  expect(Object.keys(zip.files).some((f) => /ppt\/notesSlides\/notesSlide\d+\.xml/.test(f))).toBe(true);
  expect(mk.stripHtml('<p>Bonjour&nbsp;<b>toi</b></p><p>&#233;t&eacute;</p>')).toBe('Bonjour toi\nété');
});

/* ---------------- v2.16 ---------------- */
const nodeRequire = async () => (await import('node:module')).createRequire(import.meta.url);

test('v2.16 Discord : tri des messages de serveur, intentions, boutons', async () => {
  const g = (await nodeRequire())('../electron/discordGuild.cjs');
  const [guild, notes, news, me, bot] = ['1', '2', '3', '4', '5'].map((c) => c.repeat(18));
  const salons = { guild, notes, news, morning: '07:30' };
  const msg = (o) => ({ guild_id: guild, channel_id: news, author: { id: me }, content: '', mentions: [], ...o });
  const route = (o, s = salons, users = [{ id: me }]) => g.routeGuild(msg(o), s, users, bot);
  expect(route({ content: `<@${bot}> quelle heure ?`, mentions: [{ id: bot }] })).toEqual({ kind: 'ask', text: 'quelle heure ?' });
  expect(route({ content: 'acheter du lait', channel_id: notes })).toEqual({ kind: 'note', text: 'acheter du lait' });
  expect(route({ content: 'bavardage' })).toBeNull();
  expect(route({ content: 'x', channel_id: notes }, salons, [])).toBeNull(); // personne non reliée
  expect(route({ content: 'x', channel_id: notes, guild_id: '9'.repeat(18) })).toBeNull(); // autre serveur
  expect(route({ content: 'x', channel_id: notes, author: { id: me, bot: true } })).toBeNull();
  expect(g.intentsFor({}) & g.INTENT.GUILD_MESSAGES).toBe(0);
  expect(g.intentsFor(salons) & g.INTENT.MESSAGE_CONTENT).toBeTruthy();
  expect(g.intentsFor(salons, true) & g.INTENT.MESSAGE_CONTENT).toBe(0);
  expect(g.cleanSalons({ guild: 'abc', news, morning: '07:30' })).toEqual(g.EMPTY_SALONS);
  expect(g.components(Array.from({ length: 6 }, (_, i) => ({ id: 'b' + i, label: 'B' }))).map((r) => r.components.length)).toEqual([5, 1]);
});

test('v2.16 commandes à distance : dates, tâches, rappels, boutons, briefing', async () => {
  const r = await import('../src/remoteCommands.js');
  const now = new Date(2026, 11, 7, 10, 0); // lundi
  expect(r.parseDay('demain', now)).toBe('2026-12-08');
  expect(r.parseDay('après-demain', now)).toBe('2026-12-09');
  expect(r.parseDay('lundi', now)).toBe('2026-12-14');
  expect(r.parseDay('03/01', now)).toBe('2027-01-03');
  expect(r.parseDay('31/02', now)).toBeNull();
  expect(r.parseWhen('18h30', now)).toEqual(new Date(2026, 11, 7, 18, 30));
  expect(r.parseWhen('9h', now)).toEqual(new Date(2026, 11, 8, 9, 0));
  expect(r.parseWhen('24/12 14:00', now)).toEqual(new Date(2026, 11, 24, 14, 0));
  expect(r.parseWhen('dans 20 min', now)).toEqual(new Date(2026, 11, 7, 10, 20));
  expect(r.parseWhen('un jour', now)).toBeNull();
  const data = { tasks: [], reminders: [], notes: [], agenda: [{ date: '2026-12-07', time: '14:00', title: 'Dentiste' }] };
  data.setTasks = (f) => { data.tasks = f(data.tasks); }; data.setReminders = (f) => { data.reminders = f(data.reminders); }; data.setNotes = (f) => { data.notes = f(data.notes); };
  const run = (name, options, extra) => r.runCommand({ name, options, ...extra }, data, {}, now);
  const t = run('tache', { titre: 'Payer', echeance: 'aujourd’hui' });
  expect(data.tasks[0]).toMatchObject({ title: 'Payer', due: '2026-12-07' });
  expect(r.morningBrief(data, 'Alex', now)).toMatch(/Dentiste[\s\S]*Payer/);
  run('bouton', null, { button: t.buttons[1].id });
  expect(data.tasks[0].due).toBe('2026-12-08');
  run('bouton', null, { button: t.buttons[0].id });
  expect(data.tasks[0].done).toBe(true);
  expect(run('rappel', { texte: 'Four', quand: 'dans 5 min' }).buttons).toHaveLength(2);
  expect(data.reminders).toHaveLength(1);
  expect(run('agenda', {}).text).toContain('Dentiste');
  expect(run('note', { texte: 'Idée' }).ok).toBe(true);
  expect(run('clara', { question: 'ça va ?' })).toEqual({ ask: 'ça va ?' });
  expect(run('meteo', { ville: 'Lyon' }).ask).toBeUndefined(); // mode Web éteint
  expect(r.briefDue('09:30', '2026-12-06', now)).toBe(true);
  expect(r.briefDue('09:30', '2026-12-07', now)).toBe(false);
  expect(r.briefDue('05:00', null, now)).toBe(false);
});

test('v2.16 démarches, courriers et colis', async () => {
  const a = await import('../src/admin.js');
  const p = a.makeProcedure('demenagement', '2027-03-10');
  expect(p.steps.find((s) => s.off === 0).due).toBe('2027-03-10');
  p.steps[0].done = true;
  const moved = a.moveProcedure(p, '2027-03-11');
  expect(moved.steps[0].due).toBe(p.steps[0].due);
  expect(moved.steps.find((s) => s.off === 7).due).toBe('2027-03-18');
  expect(a.makeProcedure('demenagement', 'bientôt')).toBeNull();
  expect(a.stepsDue([p], '2027-03-10', 0).every((s) => !s.done && s.due <= '2027-03-10')).toBe(true);
  expect(a.stepsDue([{ ...p, inTasks: true }], '2027-03-10')).toEqual([]);
  expect(a.procedureTasks(p)).toHaveLength(p.steps.length - 1);
  const md = a.letterMarkdown({ object: 'Résiliation', recipient: 'Opérateur', body: 'Madame, Monsieur,', date: '2026-12-07', registered: true }, { name: 'A. Test' });
  expect(md).toContain('7 décembre 2026'); expect(md).toContain('recommandée');
  expect(a.missingIn({ recipient: 'X', body: 'n° [à compléter]' }, { name: 'A', address: 'B' })).toEqual(['les passages [à compléter]']);
  expect(a.isParcelMail({ subject: 'Votre commande est expédiée' })).toBe(true);
  expect(a.isParcelMail({ subject: 'Livraison offerte ce week-end' })).toBe(false);
  const m1 = { uid: 1, from: 'Boutique <a@b.fr>', subject: 'Commande n° ABC-12345 expédiée', date: '2026-12-01T10:00:00' };
  const m2 = { uid: 2, from: 'Boutique <a@b.fr>', subject: 'Votre commande n° ABC-12345 a été livrée : colis livré', date: '2026-12-04T10:00:00' };
  let list = a.mergeParcel([], a.parcelFromMail(m1, 'Suivi Colissimo 6A12345678901'));
  expect(list[0]).toMatchObject({ merchant: 'Boutique', status: 'expédié', carrier: 'Colissimo', tracking: '6A12345678901', order: 'ABC-12345' });
  expect(a.trackingUrl(list[0])).toContain('laposte.fr');
  list = a.mergeParcel(list, a.parcelFromMail(m2));
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ status: 'livré', delivered: '2026-12-04', returnUntil: '2026-12-18', warrantyUntil: '2028-12-04' });
  expect(a.mergeParcel(list, a.parcelFromMail(m1))[0].status).toBe('livré');
  expect(a.parcelAlerts(list, '2026-12-16').map((x) => x.kind)).toEqual(['retour']);
  expect(a.parcelAlerts([{ ...list[0], kept: true }], '2026-12-16')).toEqual([]);
});

test('v2.16 énergie : relevés, hausse anormale, capteurs', async () => {
  const e = await import('../src/energy.js');
  const readings = [['2026-01-01', 0], ['2026-01-11', 100], ['2026-01-21', 200], ['2026-01-31', 500]].map(([date, value]) => ({ date, value }));
  expect(e.periods(readings).map((p) => p.perDay)).toEqual([10, 10, 30]);
  expect(e.meterAnomaly({ readings }).pct).toBe(200);
  expect(e.periods([{ date: '2026-01-01', value: 900 }, { date: '2026-01-11', value: 5 }])).toEqual([]);
  expect(e.deviceCost({ watts: 1000, hours: 1 }, 0.2)).toEqual({ kwh: 365, cost: 73 });
  let s = {}; let v = 0;
  for (let i = 1; i <= 10; i++) { v += i === 10 ? 6 : 1; s = e.snapshot(s, [{ id: 'sensor.a', name: 'Prise', kwh: v }], `2026-01-${String(i).padStart(2, '0')}`); }
  expect(e.spikes(s)).toMatchObject([{ id: 'sensor.a', kwh: 6, usual: 1 }]);
  expect(e.snapshot(s, [{ id: 'sensor.a', name: 'Prise', kwh: 99 }], '2026-01-10')['sensor.a'].days).toHaveLength(10);
});

test('v2.16 presse-papiers sans secrets, espaces de travail nettoyés', async () => {
  const d = (await nodeRequire())('../electron/desk.cjs');
  const fakeToken = ['A'.repeat(26), 'Gabcde', 'b'.repeat(38)].join('.'); // forme d'un jeton de bot, valeur fictive
  for (const t of [fakeToken, 'Mdp!2026secret', 'mot de passe : soleil', '4111 1111 1111 1111', 'FR76 3000 6000 0112 3456 7890 189', '482913', 'ghp_' + 'a1'.repeat(18), '-----BEGIN PRIVATE KEY-----']) expect(d.looksSecret(t), t).toBe(true);
  for (const t of ['Bonjour, à demain 9h', 'https://exemple.fr/Page1?x=2', 'C:\\Users\\A1\\doc.pdf', 'a.b1@exemple.fr', 'lait, pain, 6 œufs', '']) expect(d.looksSecret(t), t).toBe(false);
  let l = d.addClip([], 'un', 1000); l = d.addClip(l, 'deux', 2000); l[1].pin = true;
  l = d.addClip(l, 'un', 3000);
  expect(l.map((c) => [c.text, !!c.pin])).toEqual([['un', true], ['deux', false]]);
  expect(d.addClip(l, 'trois', 3000 + 8 * 86400000).map((c) => c.text)).toEqual(['trois', 'un']);
  const apps = d.cleanApps([{ exe: 'C:\\P\\a.exe', x: 1, y: 2, w: 900, h: 600 }, { exe: 'c:\\p\\A.EXE' }, { exe: 'C:\\Windows\\explorer.exe' }, { exe: 'C:\\x.bat' }, { exe: 'a.exe' }, { exe: 'C:\\P\\b.exe', x: -32000, min: true }]);
  expect(apps.map((a) => [a.name, a.x])).toEqual([['a', 1], ['b', 80]]);
  expect(d.cleanUrls('exemple.fr file:///c:/x javascript:alert(1) https://a.fr/b')).toEqual(['https://exemple.fr/', 'https://a.fr/b']);
});

test('v2.16 photos : empreinte, netteté, EXIF, doublons, albums', async () => {
  const pm = (await nodeRequire())('../electron/photomath.cjs');
  const bmp = (w, h, f) => { const b = Buffer.alloc(w * h * 4, 255); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b.fill(f(x, y), (y * w + x) * 4, (y * w + x) * 4 + 3); return b; };
  expect(pm.dhash(bmp(9, 8, (x) => 200 - x * 10))).toBe('f'.repeat(16));
  expect(pm.dhash(bmp(9, 8, (x) => x * 10))).toBe('0'.repeat(16));
  expect(pm.sharpness(bmp(64, 64, (x, y) => ((x >> 2) + (y >> 2)) % 2 * 255), 64, 64)).toBeGreaterThan(1000);
  expect(pm.sharpness(bmp(64, 64, (x) => x * 2), 64, 64)).toBeLessThan(10);
  // JPEG minimal : un bloc EXIF avec la seule date (0x0132)
  const tiff = Buffer.alloc(46); tiff.write('II'); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4); tiff.writeUInt16LE(1, 8); tiff.writeUInt16LE(0x0132, 10); tiff.writeUInt16LE(2, 12); tiff.writeUInt32LE(20, 14); tiff.writeUInt32LE(26, 18); tiff.write('2026:07:14 12:30:00', 26, 'latin1');
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, tiff.length + 8, 0x45, 0x78, 0x69, 0x66, 0, 0]);
  expect(pm.readExif(Buffer.concat([head, tiff]))).toEqual({ taken: '2026-07-14T12:30:00' });
  expect(pm.readExif(Buffer.from('pas une photo'))).toEqual({});
  const ps = await import('../src/photoSort.js');
  const dup = ps.duplicates([{ path: 'a', hash: 'f0f0f0f0f0f0f0f0', size: 10 }, { path: 'b', hash: 'f0f0f0f0f0f0f0f1', size: 20 }, { path: 'c', hash: '0f0f0f0f0f0f0f0f', size: 5 }]);
  expect(dup.map((g) => g.map((p) => p.path))).toEqual([['b', 'a']]);
  const shots = Array.from({ length: 6 }, (_, i) => ({ path: 'p' + i, taken: `2026-07-1${i < 5 ? 4 : 9}T1${i}:00:00`, lat: 45.76, lon: 4.84 }));
  const al = ps.albums(shots);
  expect(al).toHaveLength(1);
  expect(al[0]).toMatchObject({ place: 'Lyon', name: '2026-07 Lyon, 14 juillet 2026' });
  expect(ps.metaDiff([{ path: 'a', mtime: 1 }, { path: 'b', mtime: 2 }], [{ path: 'a', mtime: 1 }, { path: 'b', mtime: 1 }]).todo).toEqual(['b']);
  expect(ps.remap([{ path: 'a' }], [{ from: 'a', to: 'z' }])).toEqual([{ path: 'z' }]);
});

test('v2.16 jeu de rôle et médiathèque', async () => {
  const l = await import('../src/leisure.js');
  let g = l.newGame({ name: 'Alix', cls: 'rodeur' });
  expect(l.rollD20(g.hero, 'agilite', 12, () => 0.4)).toMatchObject({ d: 9, total: 12, ok: true });
  expect(l.rollD20(g.hero, 'agilite', 2, () => 0)).toMatchObject({ d: 1, ok: false });
  const t = l.parseTurn({ recit: 'Un pont.', jet: { carac: 'Agilité', difficulte: 99 }, pv: -50, gagne: ['clé'], perd: ['Corde'], choix: ['a'] });
  expect(t).toMatchObject({ roll: { stat: 'agilite', dc: 20 }, hp: -5 });
  g = l.applyTurn(g, t);
  expect(g.hero).toMatchObject({ hp: 7, items: ['petit couteau', 'clé'] });
  expect(g.choices).toEqual([]);
  g = l.applyTurn(l.applyTurn(g, t), t);
  expect([g.hero.hp, g.over, g.roll]).toEqual([0, true, null]);
  expect(l.parseTurn({})).toBeNull();
  const after = l.applyTurn(l.say(l.newGame({ name: 'Alix' }), 'jet', { d: 14 }), { ...t, hp: 0 });
  expect([after.roll, after.choices]).toEqual([null, ['a']]); // pas deux jets de suite
  let r = l.upsertMedia([], { title: 'Le Voyage', type: 'film' });
  expect(r.item.status).toBe('envie');
  r = l.upsertMedia(r.list, { title: 'voyage', type: 'film', status: 'fini', rating: 4 }, ['status', 'rating']);
  expect([r.updated, r.list.length, r.item.title, r.item.rating]).toEqual([true, 1, 'Le Voyage', 4]);
  expect(l.parseAdvice({ conseils: [{ titre: 'Voyage', type: 'film' }, { titre: 'Autre', type: 'Série' }, { titre: 'autre', type: 'serie' }] }, r.list).map((c) => [c.title, c.type])).toEqual([['Autre', 'serie']]);
});

test('v2.16 Discord : commande, note, mention et intention refusée (fausse passerelle)', async () => {
  const require = await nodeRequire();
  const [guild, notes, me, bot, other] = ['1', '2', '4', '5', '6'].map((c) => c.repeat(18));
  const calls = []; const sockets = []; const h = {}; const on = {}; const asked = [];
  const store = { discordToken: 'jeton-fictif', discordState: { enabled: false, users: [{ id: me, name: 'A' }], salons: { guild, notes } } };
  const real = { fetch: globalThis.fetch, WebSocket: globalThis.WebSocket };
  globalThis.fetch = async (url, o = {}) => { calls.push({ m: o.method, url: String(url).replace('https://discord.com/api/v10', ''), body: typeof o.body === 'string' ? JSON.parse(o.body) : null }); return { ok: true, status: 200, json: async () => (String(url).endsWith('/gateway/bot') ? { url: 'wss://faux' } : {}) }; };
  globalThis.WebSocket = class { constructor() { this.readyState = 1; this.sent = []; sockets.push(this); } send(x) { this.sent.push(JSON.parse(x)); } close() {} };
  const win = { webContents: { send: (ch, p) => { if (ch !== 'remote:ask') return; asked.push(p); setTimeout(() => on['remote:answer'](null, p.id, 'Réponse', { ok: true, buttons: [{ id: 't:ok:1', label: 'Fait', style: 'ok' }] }), 5); } } };
  const d = require('../electron/discord.cjs')({ ipcMain: { handle: (n, f) => { h[n] = f; }, on: (n, f) => { on[n] = f; } }, getKey: (k) => store[k], setKey: (k, v) => { store[k] = v; }, getWin: () => win, logError: () => {}, dataDir: () => '.' });
  try {
    h['discord:enable'](null, true);
    await expect.poll(() => sockets.length).toBe(1);
    const emit = (t, data) => sockets.at(-1).onmessage({ data: JSON.stringify({ op: 0, t, s: 1, d: data }) });
    sockets[0].onmessage({ data: JSON.stringify({ op: 10, d: { heartbeat_interval: 60000 } }) });
    expect(sockets[0].sent[0].d.intents & (1 << 15)).toBeTruthy();
    emit('READY', { user: { id: bot, username: 'Clara' }, application: { id: '7'.repeat(18) } });
    await expect.poll(() => calls.some((c) => c.m === 'PUT' && c.url.endsWith('/commands'))).toBe(true);
    emit('INTERACTION_CREATE', { id: 'i1', token: 'tk', type: 2, guild_id: guild, member: { user: { id: me } }, data: { name: 'tache', options: [{ name: 'titre', value: 'Payer' }] } });
    await expect.poll(() => calls.find((c) => c.m === 'PATCH')?.body.components[0]?.components[0].custom_id).toBe('t:ok:1');
    expect(calls.find((c) => c.url.includes('/i1/')).body).toEqual({ type: 5, data: { flags: 64 } }); // visible par la personne seule
    expect(asked[0]).toMatchObject({ salon: true, command: { name: 'tache', options: { titre: 'Payer' } } });
    emit('INTERACTION_CREATE', { id: 'i2', token: 'tk', type: 2, guild_id: guild, member: { user: { id: other } }, data: { name: 'agenda' } });
    await expect.poll(() => calls.find((c) => c.url.includes('/i2/'))?.body.data.content).toContain('privé');
    emit('MESSAGE_CREATE', { id: 'm1', guild_id: guild, channel_id: notes, author: { id: me }, content: 'une idée', mentions: [] });
    await expect.poll(() => calls.some((c) => c.url.includes('/messages/m1/reactions/' + encodeURIComponent('✅')))).toBe(true);
    emit('MESSAGE_CREATE', { id: 'm2', guild_id: guild, channel_id: '3'.repeat(18), author: { id: me }, content: `<@${bot}> bonjour`, mentions: [{ id: bot }] });
    await expect.poll(() => calls.find((c) => c.m === 'POST' && c.url === `/channels/${'3'.repeat(18)}/messages`)?.body).toMatchObject({ content: 'Réponse', allowed_mentions: { parse: [] } });
    expect(asked).toHaveLength(3); // rien pour la personne non reliée
    sockets[0].onclose({ code: 4014 });
    await expect.poll(() => sockets.length, { timeout: 6000 }).toBe(2);
    sockets[1].onmessage({ data: JSON.stringify({ op: 10, d: { heartbeat_interval: 60000 } }) });
    expect(sockets[1].sent[0].d.intents & (1 << 15)).toBe(0);
    expect(h['discord:status']().contentDenied).toBe(true);
  } finally { d.stop(); store.discordState = { ...store.discordState, enabled: false }; Object.assign(globalThis, real); }
});

/* ---------------- v2.17 ---------------- */
test('v2.17 sous-titres : phrases, morceaux et phrase en cours', async () => {
  const s = await import('../src/sentences.js');
  expect(s.sentences('Il fait 3.5 degrés. Couvre-toi !\n- Pain\n\nFini')).toEqual(['Il fait 3.5 degrés.', 'Couvre-toi !', '- Pain', 'Fini']);
  expect(s.sentences('')).toEqual([]);
  const g = s.groupSentences(['aaaa', 'bbbb', 'cccc'], 10);
  expect(g.map((x) => [x.text, x.from])).toEqual([['aaaa bbbb', 0], ['cccc', 2]]);
  expect([0, 0.4, 0.6, 1].map((r) => s.sentenceAt(g[0], r))).toEqual([0, 0, 1, 1]);
  expect(s.sentenceAt(g[1], 0.5)).toBe(2);
});

test('v2.17 HUD : frise, prochain rendez-vous, cartes, teinte, veille', async () => {
  const h = await import('../src/hud.js');
  const now = new Date(2026, 11, 7, 23, 0);
  const ev = (date, time, title, dur = '1h') => ({ id: title, date, time, title, dur });
  const agenda = [ev('2026-12-07', '21:30', 'Passé'), ev('2026-12-07', '22:30', 'En cours'), ev('2026-12-08', '00:30', 'Après minuit'), ev('2026-12-08', '00:45', 'B'), ev('2026-12-08', '00:50', 'C'), { ...ev('2026-12-07', '', 'Férié'), allDay: true }];
  const l = h.dayTimeline(agenda, [{ id: 'r', title: 'R', at: new Date(2026, 11, 8, 1, 0).toISOString() }, { id: 'f', at: now.toISOString(), fired: true }], now);
  expect(l.now).toBe(25);
  expect(l.events.map((e) => [e.title, e.state, e.lane])).toEqual([['Passé', 'past', 0], ['En cours', 'now', 0], ['Après minuit', 'next', 0], ['B', 'next', 1]]);
  expect([l.more, l.marks.length]).toEqual([1, 1]);
  expect(l.marks[0].x).toBe(50);
  expect(h.nextEvent(agenda, now)).toMatchObject({ title: 'Après minuit', minutes: 90, running: false });
  expect(h.nextEvent([agenda[1]], now)).toMatchObject({ running: true, minutes: 30 });
  expect(h.nextEvent([agenda[0]], now)).toBeNull();
  expect([5, 60, 80, 1500].map(h.countdown)).toEqual(['5 min', '1 h', '1 h 20', '1 jour']);
  const data = { agenda, tasks: [{ id: '1', title: 'Payer', due: '2026-12-01' }, { id: '2', title: 'Plus tard' }], reminders: [], focus: { running: true } };
  expect(h.todayTasks(data.tasks, now)).toEqual({ list: [{ id: '1', title: 'Payer', late: true }], total: 1 });
  expect(h.answerCards('Mon briefing', data, now).map((c) => c.kind)).toEqual(['agenda', 'tasks']);
  expect(h.answerCards('Mes rendez-vous demain ?', data, now)[0].rows.map((r) => r.text)).toEqual(['Après minuit', 'B', 'C']);
  expect(h.answerCards('Où en est mon minuteur ?', data, now)[0]).toMatchObject({ kind: 'timer', focus: true });
  expect(h.answerCards('Raconte une blague', data, now)).toEqual([]);
  expect([6, 12, 19, 2].map((x) => h.dayTint(new Date(2026, 0, 1, x)))).toEqual(['aube', 'jour', 'crepuscule', 'nuit']);
  expect([h.isIdle('listening', 0, h.IDLE_MS), h.isIdle('listening', 1, h.IDLE_MS), h.isIdle('speaking', 0, h.IDLE_MS), h.isIdle('paused', 0, h.IDLE_MS, 'erreur')]).toEqual([true, false, false, false]);
});

test('v2.18 HUD : cadran, courbes, jour et nuit, météo, agenda du jour', async () => {
  const h = await import('../src/hud.js');
  const now = new Date(2026, 11, 7, 15, 0);
  const ev = (time, title, dur = '1h', date = '2026-12-07') => ({ id: title, date, time, title, dur });
  const agenda = [ev('09:00', 'Passé'), ev('14:30', 'En cours'), ev('15:05', 'Bientôt'), ev('18:00', 'Soir'), ev('09:00', 'Trop loin', '1h', '2026-12-08')];
  const d = h.dialEvents(agenda, now);
  expect(d.now).toBe(90);
  expect(d.events.map((e) => [e.title, e.state, e.angle])).toEqual([['En cours', 'now', 75], ['Bientôt', 'soon', 92.5], ['Soir', 'next', 180]]);
  expect(h.answerCards('mon agenda', { agenda }, now)[0].rows.map((r) => r.state)).toEqual(['past', 'now', 'next', '']);
  const full = Array.from({ length: 9 }, (_, i) => ev(`${String(8 + i).padStart(2, '0')}:00`, 'R' + i)); // le prochain rendez-vous reste visible dans une longue journée
  const rows = h.answerCards('mon agenda', { agenda: full }, now)[0].rows;
  expect([rows.length, rows.find((r) => r.state === 'next')?.text]).toEqual([6, 'R8']);
  // Frise : un titre long ne recouvre pas le rendez-vous suivant s'il reste une ligne
  const l = h.dayTimeline([ev('15:30', 'Réunion de préparation du salon', '15 min'), ev('16:00', 'Appel')], [], now);
  expect(l.events.map((e) => e.lane)).toEqual([0, 1]);
  expect(l.events[0].room).toBeGreaterThan(l.events[0].w);
  // Courbes : un trou dans les relevés coupe la ligne
  const p = h.sparkPaths([{ t: 0, a: 50 }, { t: 2000, a: 50 }, { t: 60000, a: 0 }, { t: 62000, a: 100 }, { t: 64000, a: null }], 'a', 300000);
  expect(p.line.match(/M/g)).toHaveLength(2);
  expect(p.line.startsWith('M0.0 15.0')).toBe(true);
  // Motif Circuit : même dessin pour une même graine, pistes dans le sol, une partie en orange
  const c1 = h.circuitTraces(), c2 = h.circuitTraces();
  expect(c1).toEqual(c2);
  expect(c1.length).toBeGreaterThan(10);
  expect(c1.every((t) => t.y >= 30 && t.x >= 0 && t.x <= 1440 && t.d.startsWith('M'))).toBe(true);
  expect(c1.some((t) => t.hot) && c1.some((t) => !t.hot)).toBe(true);
  expect(h.circuitTraces({ seed: 5 })).not.toEqual(c1);
  expect(h.sparkPaths([], 'a', 0)).toEqual({ line: '', area: '' });
  const at = (m, x) => h.daylight(new Date(Date.UTC(2026, m, 21, x)));
  expect(at(5, 11).every((v) => v === 1)).toBe(true);
  expect(at(11, 23).every((v) => v === 0)).toBe(true);
  expect(at(2, 5)[8]).toBeGreaterThan(at(2, 5)[0]); // le matin, le jour vient de l'est
  expect([0, 3, 45, 53, 63, 75, 82, 95].map((c) => h.weatherKind(c).label)).toEqual(['dégagé', 'couvert', 'brouillard', 'bruine', 'pluie', 'neige', 'averses', 'orage']);
  expect(h.weatherKind(undefined)).toBeNull();
});

test('v2.18 météo : rien ne part sans l’option, coordonnées arrondies', async () => {
  const { createRequire } = await import('node:module');
  const weather = createRequire(import.meta.url)('../electron/weather.cjs');
  const on = {}; const urls = []; const settings = {};
  weather({ ipcMain: { handle: (n, f) => { on[n] = f; } }, getKey: () => settings, fetchFn: async (u) => { urls.push(u); return { ok: true, json: async () => (u.includes('geocoding') ? { results: [{ name: 'Lyon', admin1: 'Rhône', country: 'France', latitude: 45.74846, longitude: 4.84671 }, { name: '' }] } : { current: { temperature_2m: 6.6, weather_code: 63 } }) }; } });
  expect((await on['weather:now'](null, { lat: 1, lon: 1 })).ok).toBe(false);
  expect(urls).toHaveLength(0);
  settings.hudWeather = true;
  const f = await on['weather:find'](null, 'Lyon');
  expect(f.places).toEqual([{ name: 'Lyon', region: 'Rhône, France', lat: 45.74846, lon: 4.84671 }]);
  expect(await on['weather:now'](null, f.places[0])).toMatchObject({ ok: true, code: 63, temp: 7 });
  expect(urls[1]).toContain('latitude=45.75&longitude=4.85&');
  expect((await on['weather:now'](null, { lat: '1&x=2', lon: 3 })).ok).toBe(false);
  expect(urls).toHaveLength(2);
});

test('v2.19 Markdown : tableaux, listes, code', async () => {
  const { mdBlocks } = await import('../src/md.js');
  const b = mdBlocks('Intro\n| A | B |\n|:--|--:|\n| x \\| y | 2 |\n| seul |\nSuite\n- un\n  - deux\n- [x] fait\n2. trois\n---\n## Titre\n```js\na|b\n```\nfin');
  expect(b.map((x) => x.t)).toEqual(['p', 'table', 'p', 'li', 'li', 'li', 'li', 'hr', 'h', 'p', 'code', 'p']);
  expect(b[1]).toEqual({ t: 'table', head: ['A', 'B'], right: [false, true], rows: [['x | y', '2'], ['seul', '']] });
  expect(b.filter((x) => x.t === 'li').map((x) => [x.mark, x.depth, x.text])).toEqual([['•', 0, 'un'], ['•', 1, 'deux'], ['☑', 0, 'fait'], ['2.', 0, 'trois']]);
  expect(b[10]).toEqual({ t: 'code', lang: 'js', text: 'a|b' });
  expect(mdBlocks('a | b sans tableau')[0].t).toBe('p');
  expect(mdBlocks('')).toEqual([{ t: 'p', text: '', eol: false }]);
});

test('v2.19 comparaison de semaines, dernière tâche du jour, suggestions du HUD', async () => {
  const t = await import('../src/trend.js');
  const days = t.weekDays(new Date(2026, 2, 31, 1)); // passage à l'heure d'été dans la période
  expect([days[0].key, days[6].key, days[0].prevKey, days[6].prevKey]).toEqual(['2026-03-25', '2026-03-31', '2026-03-18', '2026-03-24']);
  const c = t.compareWeeks(days, (d) => ({ '2026-03-31': 5, '2026-03-24': 2 })[d] ?? null);
  expect([c.total, c.prevTotal, c.points[0].value]).toEqual([5, 2, null]);
  expect(t.trendText(c)).toBe('▲ 3 de plus que les 7 jours d’avant');
  expect(t.trendText({ total: 1, prevTotal: 4 })).toContain('▼ 3 de moins');
  expect(t.trendText({ total: 4, prevTotal: 0 })).toBe('');
  const { isLastOfDay } = await import('../src/tasks.js');
  const l = [{ id: 'a', due: '2026-03-30' }, { id: 'b', due: '2026-04-02' }, { id: 'c', due: '2026-03-31', done: true }];
  expect([isLastOfDay(l, 'a', '2026-03-31'), isLastOfDay(l, 'b', '2026-03-31'), isLastOfDay([...l, { id: 'd', due: '2026-03-31' }], 'a', '2026-03-31')]).toEqual([true, false, false]);
  const { hudSuggestions } = await import('../src/hud.js');
  const s = hudSuggestions({ tasks: l, agenda: [{ date: '2026-03-31', time: '15:00', title: 'X' }] }, new Date(2026, 2, 31, 10));
  expect(s.map((x) => x.text)).toEqual(['Mon briefing', 'Que faire de ma tâche en retard ?', 'Quels sont mes rendez-vous aujourd’hui ?', 'Propose-moi une pause de 5 minutes']);
  expect(hudSuggestions()).toHaveLength(4);
});

test('v2.20 agenda : type deviné ou choisi, rendez-vous passés', async () => {
  const { eventKind, isPastEvent } = await import('../src/calendar.js');
  const k = (title, kind) => eventKind({ title, kind });
  expect(['Dentiste', 'Réunion équipe', 'Anniversaire de Léa', 'Cinéma', 'Impôts', 'Truc'].map((t) => k(t))).toEqual(['health', 'work', 'family', 'leisure', 'admin', 'other']);
  expect(k('Dentiste', 'work')).toBe('work');
  expect(k('Dentiste', '')).toBe('health');
  expect(k('Pointure de chaussures')).toBe('other'); // mot entier seulement
  expect(eventKind(undefined)).toBe('other');
  const now = { date: '2026-12-07', min: 600 };
  const past = (e) => isPastEvent({ date: '2026-12-07', ...e }, now);
  expect(past({ time: '09:00', dur: '1h' })).toBe(true);
  expect(past({ time: '09:30', dur: '1h' })).toBe(false);
  expect(past({ allDay: true })).toBe(false);
  expect(past({ date: '2026-12-06', allDay: true })).toBe(true);
});

test('v2.21 : onglets qui tiennent, bilan du jour, agents au travail', async () => {
  const { fitTabs } = await import('../src/fitTabs.js');
  const w = [100, 100, 100, 100];
  expect(fitTabs(w, 418, 60, 0)).toEqual([0, 1, 2, 3]);
  expect(fitTabs(w, 417, 60, 0)).toEqual([0, 1, 2]);
  expect(fitTabs(w, 300, 60, 0)).toEqual([0, 1]);
  expect(fitTabs(w, 300, 60, 3)).toEqual([0, 3]); // l'onglet actif reste visible
  expect(fitTabs(w, 50, 60, 2)).toEqual([2]);
  expect(fitTabs(w, 0, 60, 0)).toEqual([0, 1, 2, 3]); // pas encore mesuré

  const { dayWrap } = await import('../src/tasks.js');
  const at = (d) => new Date(d + 'T15:00').getTime();
  const r = dayWrap([
    { id: 'a', done: true, doneAt: at('2026-12-31') }, { id: 'b', done: true, doneAt: at('2026-12-30') },
    { id: 'c', due: '2027-01-01', priority: 1 }, { id: 'd', due: '2027-01-01', priority: 3 }, { id: 'e', due: '2027-01-02' },
    { id: 'f', due: '2027-01-01', done: true, doneAt: at('2026-12-31') },
  ], '2026-12-31');
  expect([r.date, r.done, r.tomorrow.map((t) => t.id)]).toEqual(['2027-01-01', 2, ['d', 'c']]);
  expect(dayWrap(undefined, '2026-12-31').tomorrow).toEqual([]);

  const { workingAgents, orbitSpots } = await import('../src/orbit.js');
  const ag = [{ id: 'code', name: 'Développeur' }, { id: 'recherche', name: 'Recherche' }, { id: 'memoire', name: 'Mémoire' }];
  const ids = workingAgents([{ agent: 'Développeur', steps: [{ tool: 'rechercher_web', status: 'running' }, { tool: 'memoriser', status: 'done' }] }, { agent: 'Inconnu', steps: [] }], ag);
  expect([...ids]).toEqual(['code', 'recherche']);
  expect(orbitSpots(12)[0]).toEqual({ x: 50, y: 8, inner: false });
  expect(orbitSpots(14).filter((s) => s.inner)).toHaveLength(2);
});

test('v2.22 calculatrice : nombres français, pourcentages, crédit, jamais de code', async () => {
  const { calculate } = await import('../src/calc.js');
  const c = (e, v) => expect(calculate(e), e).toBeCloseTo(v, 2);
  c('3847*29 + 17% de 1250', 111775.5); c('1 250,5 + 2', 1252.5); c('250 + 20 %', 300); c('100 - 10%', 90); c('80 * 0,85', 68);
  c('2^3^2', 512); c('-2^2', -4); c('(1+2)*3', 9); c('12 x 3', 36); c('7 ÷ 2', 3.5); c('mensualite(12000; 4; 48)', 270.95); c('mensualite(12000, 4, 48)', 270.95);
  c('interets(1000; 3; 5)', 1159.27); c('moyenne(12; 15; 9)', 12); c('racine(9) + max(1; 2)', 5); c('(100 + 10%) * 2', 220); c('129 * (1 - 35%) * (1 - 10%)', 75.465);
  for (const bad of ['1/0', 'process.exit()', 'constructor', '2 +', '(1', '']) expect(() => calculate(bad), bad).toThrow();
});

test('v2.22 dates en français : compréhension, calculs, créneaux', async () => {
  const w = await import('../src/when.js');
  const t = '2026-12-07'; // lundi
  const d = (s, v) => expect(w.parseDay(s, t), s).toBe(v);
  d('vendredi', '2026-12-11'); d('lundi', '2026-12-14'); d('demain', '2026-12-08'); d('après-demain', '2026-12-09'); d('dans 3 semaines', '2026-12-28'); d('dans deux mois', '2027-02-07');
  d('11/12', '2026-12-11'); d('3 mars', '2027-03-03'); d('2026-02-30', null); d('bientôt', null);
  expect(w.parseTime('15h')).toBe('15:00'); expect(w.parseTime('2026-12-08T09:05')).toBe('09:05'); expect(w.parseTime('midi')).toBe('12:00'); expect(w.parseTime('25h')).toBe(null);
  expect(w.addMonths('2027-01-31', 1)).toBe('2027-02-28');
  expect(w.dateMath({ depart: 'aujourd’hui', ajouter: 100 }, new Date('2026-12-07T10:00')).date).toBe('2027-03-17');
  expect(w.dateMath({ depart: '2027-02-14', jusqu_a: '2027-05-03' }, new Date('2026-12-07T10:00')).text).toContain('78 jours');
  expect(w.weekdayClash('pour vendredi', '2026-12-10')).toContain('jeudi');
  expect(w.weekdayClash('pour vendredi', '2026-12-11')).toBe(null);
  expect(w.weekdayClash('demain, préparer la réunion de lundi', '2026-12-08')).toBe(null);
  const ev = [{ id: 'a', date: t, time: '10:00', dur: '1h', title: 'Dentiste' }];
  expect(w.clashes(ev, t, '10:30')).toHaveLength(1); expect(w.clashes(ev, t, '11:00')).toHaveLength(0);
  expect(w.freeSlots(ev, t, 120)).toEqual(['08:00-10:00', '11:00-20:00']);
});

test('v2.22 cerveau : réflexion, outils choisis, contexte, relecture', async () => {
  const b = await import('../src/brain.js');
  const { buildTools } = await import('../src/tools.js');
  expect(b.kindOf('Merci beaucoup !')).toBe('chat'); expect(b.kindOf('Ajoute une tâche pour demain')).toBe('action'); expect(b.kindOf('Combien font 12 × 13 ?')).toBe('hard'); expect(b.kindOf('Trois amis partagent une note de 87 €. Combien paie Léo ?')).toBe('hard');
  for (const x of ['Peux-tu me rappeler le pain à 18h ?', 'Finalement la banque a annulé, enlève ce rendez-vous', 'Note un rendez-vous lundi']) expect(b.kindOf(x), x).toBe('action');
  expect(b.kindOf('Écris un poème sur la mer')).toBe('creative');
  expect(b.temperatureFor('action', { temperature: 1 })).toBe(0.2); expect(b.temperatureFor('creative', { temperature: 1 })).toBe(1); expect(b.temperatureFor('creative', { temperature: 0 })).toBe(0);
  const data = { agents: {}, projects: [], knowledge: [], tasks: [], setContacts: () => {}, setLetters: () => {}, setLibrary: () => {}, setGoals: () => {}, setSkills: () => {}, setNightQueue: () => {} };
  const all = buildTools({ data, settings: { web: true } }); const names = (l) => l.map((x) => x.function.name);
  const some = names(b.selectTools(all, 'Supprime la tâche « Repeindre le portail »'));
  expect(some).toContain('supprimer_element'); expect(some).toContain('calculer'); expect(some).toContain(b.MORE_TOOLS); expect(some.length).toBeLessThan(all.length);
  expect(b.selectTools(all, 'x', { all: true })).toBe(all);
  const hist = b.fitHistory([{ role: 'system', content: 's' }, ...Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: String(i) + 'x'.repeat(20000) })), { role: 'user', content: 'fin' }]);
  expect(hist[0].content).toBe('s'); expect(hist[1].role).toBe('user'); expect(hist.at(-1).content).toBe('fin'); expect(hist.length).toBeLessThan(12);
  const doc = `Début.\n${'Texte sans rapport avec le sujet. '.repeat(3000)}\nLa pénalité de retard est de 3 750 euros.\n${'Autre texte banal ici. '.repeat(3000)}`;
  const cut = b.fitDocument(doc, 'Quel est le montant de la pénalité ?', 20000);
  expect(cut).toContain('3 750 euros'); expect(cut.length).toBeLessThan(22000); expect(cut).toContain('Document long'); expect(b.fitDocument('court', 'x')).toBe('court');
  expect(b.reviewAnswer('J’ai supprimé la tâche.', { asked: 'Supprime la tâche X' })).toContain('aucun outil'); expect(b.reviewAnswer('J’ai supprimé la tâche.', { asked: 'Supprime la tâche X', acted: true })).toBe(null);
  expect(b.reviewAnswer('La tâche a été ajoutée à votre liste.', { asked: 'Ajoute une tâche' })).toBeTruthy(); expect(b.reviewAnswer('Je vais calculer cela pour vous.', {})).toContain('annonces'); expect(b.reviewAnswer('', {})).toContain('vide');
  expect(b.reviewAnswer('Le stylo coûte 0,50 €.', {})).toBe(null); expect(b.reviewAnswer('Paris est la capitale de la France.', { asked: 'Capitale ?' })).toBe(null);
  const mem = [...Array.from({ length: 60 }, (_, i) => ({ text: `Aime le film numéro ${i}` })), { text: 'Alex est allergique aux arachides' }, { text: 'Son plombier est Marc Dubois' }];
  const kept = b.pickMemories(mem, 'Comment s’appelle mon plombier ?', 20).map((m) => m.text);
  expect(kept).toHaveLength(20); expect(kept).toContain('Alex est allergique aux arachides'); expect(kept).toContain('Son plombier est Marc Dubois');
  expect(b.searchQuery('Et le loyer ?', 'Quel est le préavis du bail ?')).toContain('bail');
  expect(b.expertFor('Compare un achat et une location de voiture')).toBe('analyse'); expect(b.expertFor('Ajoute une tâche : écrire le code')).toBe(''); expect(b.expertFor('Écris un script python de tri', () => false)).toBe('');
});

test('v2.22 outils : cocher, modifier, déplacer, supprimer, avec annulation', async () => {
  const { executeTool, undoAction } = await import('../src/tools.js'); const { localDate } = await import('../src/bridge.js'); const { addDays } = await import('../src/calendar.js');
  const t = localDate(); const T = (id, title, o = {}) => ({ id, title, done: false, due: null, priority: 1, status: 'todo', subtasks: [], ...o });
  const st = { tasks: [T('1', 'Payer la facture EDF'), T('2', 'Appeler le garage', { due: addDays(t, 1) }), T('3', 'Trier le garage'), T('4', 'Arroser', { repeat: 'weekly', due: t })], actions: [], reminders: [], memories: [{ id: 'm', text: 'Aime le café' }],
    agenda: [{ id: 'e1', date: addDays(t, 1), time: '10:00', dur: '1h', title: 'Dentiste' }, { id: 'e2', date: addDays(t, 1), time: '15:30', dur: '1h', title: 'Réunion pro', readOnly: true, source: 'Google' }], family: { shopping: [{ id: 's', name: 'Lait' }] } };
  const setter = (k) => (f) => { st[k] = typeof f === 'function' ? f(st[k]) : f; };
  const data = () => ({ ...st, agents: {}, projects: [], log: () => {}, setTasks: setter('tasks'), setActions: setter('actions'), setReminders: setter('reminders'), setMemories: setter('memories'), setAgenda: setter('agenda'), setFamily: setter('family') });
  const call = (name, args, ctx = {}) => executeTool({ function: { name, arguments: args } }, { data: data(), settings: {}, ...ctx });
  await call('terminer_tache', { titre: 'facture EDF' }); expect(st.tasks[0].done).toBe(true);
  expect(undoAction(st.actions[0], data())).toBe(true); expect(st.tasks[0].done).toBe(false);
  await call('terminer_tache', { titre: 'Arroser' }); expect(st.tasks.filter((x) => x.title === 'Arroser')).toHaveLength(2); expect(st.actions[0].undo).toBeUndefined();
  const amb = await call('terminer_tache', { titre: 'garage' }); expect(amb.result).toContain('Plusieurs'); expect(amb.label).toBe(null);
  await call('modifier_tache', { titre: 'Appeler le garage', decaler_jours: 3 }); expect(st.tasks.find((x) => x.id === '2').due).toBe(addDays(t, 4));
  const mv = await call('modifier_agenda', { titre: 'rendez-vous chez le dentiste', nouvelle_heure: '15h' }); expect(st.agenda[0]).toMatchObject({ time: '15:00', date: addDays(t, 1) }); expect(mv.result).toContain('chevauche');
  undoAction(st.actions[0], data()); expect(st.agenda[0].time).toBe('10:00');
  expect((await call('modifier_agenda', { titre: 'Réunion pro', nouvelle_heure: '9h' })).result).toContain('calendrier externe'); expect((await call('supprimer_element', { type: 'rendez_vous', titre: 'Réunion pro' })).result).toContain('calendrier externe'); expect(st.agenda[1].time).toBe('15:30');
  expect((await call('supprimer_element', { type: 'tache', titre: 'Acheter un bateau' })).result).toContain('Introuvable');
  for (const [type, titre, k] of [['course', 'lait', 'family'], ['souvenir', 'café', 'memories'], ['rendez_vous', 'Dentiste', 'agenda']]) {
    const before = JSON.stringify(st[k]); await call('supprimer_element', { type, titre }); expect(JSON.stringify(st[k])).not.toBe(before); undoAction(st.actions[0], data()); expect(JSON.stringify(st[k])).toBe(before);
  }
  await call('creer_rappel', { texte: 'Linge', dans_minutes: 45 }); expect(Math.abs(new Date(st.reminders[0].at) - Date.now() - 45 * 6e4)).toBeLessThan(5000);
  expect((await call('creer_rappel', { texte: 'x', quand: '2020-01-01T10:00' })).result).toContain('déjà passé');
  expect((await call('creer_tache', { titre: 'appeler le garage' })).result).toContain('existe déjà');
  expect((await call('verifier_creneau', { date: addDays(t, 1), heure: '10:30' })).result).toContain('OCCUPÉ');
  // Jour de semaine contredit : signalé une fois, puis accepté
  const wd = new Date(addDays(t, 3) + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long' }); const flags = new Set();
  expect((await call('creer_tache', { titre: 'Passeport', echeance: addDays(t, 2) }, { flags, userText: `pour ${wd}` })).result).toContain('Erreur');
  expect((await call('creer_tache', { titre: 'Passeport', echeance: addDays(t, 2) }, { flags, userText: `pour ${wd}` })).result).toContain('créée');
  const { childToolAllowed } = await import('../src/childMode.js'); expect(childToolAllowed('calculer')).toBe(true); expect(childToolAllowed('supprimer_element')).toBe(false);
});

test('v2.22 contexte : échéances, retards, heure de fin', async () => {
  const { userContext, nowLine } = await import('../src/context.js');
  const now = new Date('2026-12-07T09:00');
  const c = userContext({ agents: {}, memories: [], projects: [], agenda: [{ date: '2026-12-08', time: '13:45', dur: '1h', title: 'Banque' }], tasks: [{ title: 'Sans date' }, { title: 'EDF', due: '2026-12-05', priority: 3 }] }, { userName: 'Alex' }, { now });
  expect(c).toContain('de 13:45 à 14:45 : Banque'); expect(c).toContain('EN RETARD'); expect(c).toContain('priorité haute'); expect(c.indexOf('EDF')).toBeLessThan(c.indexOf('Sans date'));
  expect(nowLine(now)).toContain('vendredi = 2026-12-11');
});

test('v2.23 menu : favoris en tête, groupe replié qui garde la page ouverte', async () => {
  const { navGroups, toggleIn, DEFAULT_CLOSED } = await import('../src/navGroups.js');
  const nav = [{ id: 'home', section: 'Essentiel' }, { id: 'photos', section: 'Vie' }, { id: 'books', section: 'Vie' }];
  expect(DEFAULT_CLOSED).toContain('Vie');
  expect(navGroups(nav).map((g) => [g.name, g.items.length, g.hidden])).toEqual([['Essentiel', 1, 0], ['Vie', 0, 2]]);
  expect(navGroups(nav, { page: 'photos' })[1].items.map((n) => n.id)).toEqual(['photos']);
  expect(navGroups(nav, { all: true })[1]).toMatchObject({ closed: false, hidden: 0 });
  const g = navGroups(nav, { fav: ['books', 'disparue', 'home'], closed: [] });
  expect(g.map((x) => x.name)).toEqual(['Favoris', 'Vie']); expect(g[0].items.map((n) => n.id)).toEqual(['books', 'home']);
  expect(toggleIn(['a'], 'b')).toEqual(['a', 'b']); expect(toggleIn(['a', 'b'], 'a')).toEqual(['b']);
});

test('v2.23 discussion : étapes de réflexion et suggestions tirées des données', async () => {
  const { stepLabel, pushStep, chatIdeas } = await import('../src/chatSteps.js');
  expect(stepLabel('Action : creer tache…')).toBe('Ajout d’une tâche'); expect(stepLabel('Action : mcp serveur x…')).toBe('Outil externe'); expect(stepLabel('')).toBe('');
  let s = pushStep(undefined, 'Réflexion…'); expect(pushStep(s, 'Réflexion…')).toBe(s);
  for (let i = 0; i < 9; i++) s = pushStep(s, 'Étape ' + i); expect(s).toHaveLength(6); expect(s[5]).toBe('Étape 8');
  const now = new Date('2026-12-07T09:00');
  const empty = chatIdeas({}, now); expect(empty).toHaveLength(4); expect(empty[0].title).toBe('Organiser ma journée');
  const l = chatIdeas({ agenda: [{ date: '2026-12-07', time: '08:00', title: 'Passé' }, { date: '2026-12-08', time: '10:00', title: 'Dentiste' }], tasks: [{ id: '1', title: 'EDF', due: '2026-12-05' }, { id: '2', title: 'Garage' }], goals: [{ id: 'g', title: 'Courir', status: 'actif' }] }, now);
  expect(l.map((x) => x.kind)).toEqual(['agenda', 'late', 'task', 'goal']); expect(l[0].sub).toBe('demain à 10:00'); expect(l[1].title).toContain('EDF');
});

test('v2.23 notes : le texte reste du Markdown exact, listes, marques, cases', async () => {
  const { noteLines, enterKey, wrapSel, setPrefix, toggleBox, plainNote, tagKind } = await import('../src/noteEdit.js');
  const md = ['# Titre', 'Du **gras**, de l’*italique*, `code` et [[Lien]]', '- [x] fait', '  - sous-point', '2. deux', '> cité', '', '---', '```', '**brut**', '```', '2 * 3 * 4'].join('\n');
  const lines = noteLines(md);
  expect(lines.map((l) => l.parts.map((p) => p.t).join('')).join('\n')).toBe(md);
  expect(lines[0].cls).toBe('h h1'); expect(lines[2].cls).toBe('li checked'); expect(lines[9].parts).toEqual([{ t: '**brut**', c: '' }]); expect(lines[11].parts).toHaveLength(1);
  expect(enterKey('- un', 4)).toEqual({ text: '- un\n- ', pos: 7 }); expect(enterKey('- un\n- ', 7)).toEqual({ text: '- un\n', pos: 5 });
  expect(enterKey('9. a', 4).text).toBe('9. a\n10. '); expect(enterKey('- [x] a', 7).text).toBe('- [x] a\n- [ ] '); expect(enterKey('abc', 1, 2).text).toBe('a\nc');
  const w = wrapSel('un mot', 3, 6, '**'); expect(w).toEqual({ text: 'un **mot**', a: 5, b: 8 }); expect(wrapSel(w.text, w.a, w.b, '**')).toEqual({ text: 'un mot', a: 3, b: 6 });
  expect(setPrefix('a\n> b', 0, 5, '- ').text).toBe('- a\n- b'); expect(setPrefix('- a\n- b', 0, 7, '- ').text).toBe('a\nb');
  expect(toggleBox('x\n- [ ] a', 1)).toBe('x\n- [x] a'); expect(toggleBox('- [x] a', 0)).toBe('- [ ] a');
  expect(plainNote('# T\n- [ ] **a** [[b]]')).toBe('T a b'); expect(tagKind('Voyage')).toBe(tagKind('voyage')); expect(tagKind('')).toBe('other');
});

test('v2.23 frises : étapes, semaine, rappels du jour', async () => {
  const { stepNodes, daysTo } = await import('../src/goals.js'); const { weekStrip } = await import('../src/review.js'); const { reminderDay } = await import('../src/hud.js');
  const t = '2026-12-07'; expect(daysTo('2026-12-10', t)).toBe(3); expect(daysTo('', t)).toBe(null);
  const steps = [{ id: 'c', title: 'c', due: '2026-12-20' }, { id: 'b', title: 'b', due: '2026-12-09' }, { id: 'a', title: 'a', done: true, doneAt: 1 }];
  expect(stepNodes(steps, t).nodes.map((n) => n.id + n.state)).toEqual(['adone', 'bnext', 'ctodo']);
  expect(stepNodes([{ id: 'l', title: 'l', due: '2026-12-01' }], t).nodes[0].state).toBe('late');
  const many = [...Array.from({ length: 10 }, (_, i) => ({ id: 'd' + i, title: 'd', done: true, doneAt: i })), { id: 'n', title: 'n' }];
  const r = stepNodes(many, t, 6); expect(r.nodes).toHaveLength(6); expect(r.before).toBe(5); expect(r.nodes.at(-1).state).toBe('next');
  const at = (d) => new Date(d + 'T12:00').getTime();
  const w = weekStrip({ tasks: [{ title: 'x', done: true, doneAt: at(t) }], agenda: [{ date: t, title: 'r' }, { date: t, title: 'bloc', planned: true }], wellbeing: { moods: [{ at: at(t), mood: 4 }, { at: at(t), mood: 5 }] }, habits: [{ days: { [t]: true } }] }, t);
  expect(w).toHaveLength(7); expect(w[0].date).toBe('2026-12-01'); expect(w[6]).toMatchObject({ done: ['x'], events: 1, mood: 5, habits: 1, habitsOf: 1 }); expect(w[0].mood).toBe(null);
  const rd = reminderDay([{ id: '1', title: 'A', at: '2026-12-07T18:00' }, { id: '2', title: 'B', at: '2026-12-07T18:10' }, { id: '3', title: 'C', at: '2026-12-08T08:00' }, { id: '4', title: 'D', at: '2026-12-07T08:00', fired: true }], [{ date: t, time: '10:00', title: 'RDV' }], new Date('2026-12-07T12:00'));
  expect(rd.now).toBe(50); expect(rd.next.id).toBe('1'); expect(rd.marks.map((m) => m.title)).toEqual(['D', 'RDV', 'A', 'B']); expect(rd.marks[2].lane).not.toBe(rd.marks[3].lane); expect(rd.marks[0].past).toBe(true);
});

test('accueil : frise de la journée, phrase du jour', async () => {
  const h = await import('../src/hud.js');
  const at = (hh, mm = 0) => new Date(2026, 11, 8, hh, mm);
  const ev = (time, title, dur = '1 h') => ({ id: title, date: '2026-12-08', time, title, dur });
  const b = h.dayBar([ev('14:30', 'Dentiste'), ev('10:00', 'Point'), ev('19:30', 'Dîner'), { id: 'j', date: '2026-12-08', allDay: true, title: 'Férié' }], at(15));
  expect(b.events.map((e) => [e.title, e.state])).toEqual([['Point', 'past'], ['Dentiste', 'now'], ['Dîner', 'next']]);
  expect(b.now).toBeCloseTo(50); expect(b.hours.map((x) => x.h)).toEqual([8, 12, 16, 20]);
  // Rendez-vous tôt ou tard : la frise s'élargit, rien ne sort du cadre
  const wide = h.dayBar([ev('06:15', 'Train'), ev('23:30', 'Fête', '3 h')], at(5));
  expect(wide.now).toBe(0);
  for (const e of wide.events) { expect(e.x).toBeGreaterThanOrEqual(0); expect(e.x + e.w).toBeLessThanOrEqual(100.001); }
  const task = (due, done = false) => ({ id: due + done, title: 't', due, done });
  expect(h.daySummary([], [], at(9))).toMatch(/Rien d’urgent/);
  expect(h.daySummary([ev('10:00', 'A'), ev('19:30', 'B')], [task('2026-12-08'), task('2026-12-07')], at(15))).toBe('Aujourd’hui : 1 rendez-vous à venir et 2 tâches à faire, dont 1 en retard.');
  expect(h.daySummary([], [task('2026-12-08')], at(15))).toBe('Aujourd’hui : 1 tâche à faire.');
  expect(h.daySummary([], [task('2026-12-07')], at(15))).toBe('Aujourd’hui : 1 tâche en retard.');
});

test('petit robot : fréquence, bon moment, blagues sans répétition', async () => {
  const j = await import('../src/jokes.js');
  const MIN = 60000; const start = 1e12;
  expect(j.nextJokeAt('jamais', { start })).toBeNull();
  expect(j.nextJokeAt('parfois', { start, last: 0 }, () => 0)).toBe(start + 10 * MIN); // jamais dès l'ouverture
  expect(j.nextJokeAt('parfois', { start, last: start - MIN }, () => 0)).toBe(start + 44 * MIN);
  expect(j.nextJokeAt('souvent', { start, last: start + 5 * MIN, now: start + 6 * MIN }, () => 1)).toBe(start + 35 * MIN); // compté depuis la dernière blague
  expect(j.nextJokeAt('souvent', { start, last: start + 1e9, now: start }, () => 0)).toBe(start + 15 * MIN); // horloge du PC reculée
  const ok = { busy: false, focused: true, lastKey: 0, lastMove: start - 1000 };
  expect(j.isCalm(ok, start)).toBe(true);
  expect(j.isCalm({ ...ok, busy: true }, start)).toBe(false);
  expect(j.isCalm({ ...ok, focused: false }, start)).toBe(false);
  expect(j.isCalm({ ...ok, lastKey: start - 5000 }, start)).toBe(false); // en train d'écrire
  expect(j.isCalm({ ...ok, lastMove: start - 5 * MIN }, start)).toBe(false); // personne devant l'écran
  let told = [];
  for (let i = 0; i < j.JOKES.length; i++) told = j.pickJoke(told).told;
  expect(new Set(told).size).toBe(j.JOKES.length);
  const again = j.pickJoke(told, () => 0.999);
  expect(again.told).toEqual([again.index]); expect(again.index).not.toBe(told.at(-1));
  // Chaque pose utilisée a son image
  const fs = await import('fs');
  const scenes = j.JOKES.map((_, i) => j.jokeScene(i));
  expect(new Set(scenes.map((x) => x.enter))).toEqual(new Set(['cachecache', 'fusee']));
  expect(new Set(scenes.map((x) => x.exit))).toEqual(new Set(['velo', 'voyage']));
  expect(new Set(scenes.map((x) => x.hit))).toEqual(new Set(['rire', 'pirouette', 'badum']));
  expect(new Set(scenes.map((x) => x.decor).filter(Boolean))).toEqual(new Set(['neige', 'pluie', 'feuilles', 'petales', 'musique', 'amour', 'etoiles']));
  for (const id of new Set(['surprise', 'rires', ...j.JOKES.flatMap((_, i) => [...Object.values(j.jokePoses(i)), scenes[i].enter, scenes[i].exit])])) expect(fs.existsSync(`public/assets/robot/${id}.webp`), id).toBe(true);
  expect(new Set(j.JOKES.map((x) => x.q)).size).toBe(j.JOKES.length);
});

test('commandes du quotidien : focus, habitude, eau, dépense, annulation', async () => {
  const { executeTool, undoAction, buildTools } = await import('../src/tools.js'); const { localDate } = await import('../src/bridge.js');
  const st = { agents: {}, projects: [], knowledge: [], memories: [], tasks: [{ id: 't', title: 'Écrire le rapport', done: false }], focus: { running: false }, habits: [{ id: 'h', name: 'Lecture', days: {} }, { id: 'm', name: 'Marche', days: {} }], wellbeing: { water: {}, moods: [], waterGoal: 8 }, budget: { transactions: [], limits: { Courses: 300 } }, actions: [] };
  const set = (k) => (v) => { st[k] = typeof v === 'function' ? v(st[k]) : v; };
  const data = () => ({ ...st, log: () => {}, setTasks: set('tasks'), setFocus: set('focus'), setHabits: set('habits'), setWellbeing: set('wellbeing'), setBudget: set('budget'), setActions: set('actions') });
  const call = (name, args, ctx = {}) => executeTool({ function: { name, arguments: args } }, { data: data(), settings: {}, ...ctx });
  const names = buildTools({ data: data(), settings: {} }).map((t) => t.function.name);
  expect(names).toEqual(expect.arrayContaining(['lancer_focus', 'cocher_habitude', 'noter_eau', 'noter_depense', 'aide_clara']));
  expect(names).not.toContain('lire_mail'); // pas de messagerie reliée
  const today = localDate();
  await call('lancer_focus', { action: 'demarrer', minutes: 50, tache: 'rapport' });
  expect(st.focus).toMatchObject({ running: true, work: 50, brk: 10, taskId: 't' });
  expect((await call('lancer_focus', { action: 'demarrer' })).result).toMatch(/déjà en cours/);
  await call('lancer_focus', { action: 'pause' }); expect(st.focus.paused).toBe(true);
  await call('lancer_focus', { action: 'arreter' }); expect(st.focus.running).toBe(false);
  await call('cocher_habitude', { nom: 'lecture' }); expect(st.habits[0].days[today]).toBe(true);
  undoAction(st.actions[0], data()); expect(st.habits[0].days[today]).toBe(false);
  expect((await call('cocher_habitude', { nom: 'piano' })).result).toMatch(/introuvable.*Lecture/);
  expect((await call('cocher_habitude', { nom: 'lecture', date: '2999-01-01' })).label).toBeNull();
  await call('noter_eau', { verres: 2 }); await call('noter_eau', {}); expect(st.wellbeing.water[today]).toBe(3);
  undoAction(st.actions[0], data()); expect(st.wellbeing.water[today]).toBe(2);
  await call('noter_depense', { montant: 24.5, libelle: 'Carrefour' });
  expect(st.budget.transactions[0]).toMatchObject({ amount: -24.5, category: 'Courses', date: today }); expect(st.budget.limits.Courses).toBe(300);
  undoAction(st.actions[0], data()); expect(st.budget.transactions).toHaveLength(0);
  expect((await call('noter_depense', { libelle: 'x' })).label).toBeNull();
});

test('mails : recherche, lecture et brouillon adressé au vrai expéditeur', async () => {
  const { findMails } = await import('../src/dailyTools.js'); const { executeTool } = await import('../src/tools.js'); const { bridge } = await import('../src/bridge.js');
  const mails = [{ uid: 3, from: 'Boutique <b@x.fr>', fromAddr: 'b@x.fr', subject: 'Promo' }, { uid: 2, from: 'Paul Martin <paul@x.fr>', fromAddr: 'paul@x.fr', subject: 'Devis cuisine' }];
  expect(findMails(mails, 'le mail de Paul').map((m) => m.uid)).toEqual([2]); expect(findMails(mails, '')[0].uid).toBe(3); expect(findMails(mails, 'Sophie')).toEqual([]);
  const old = bridge.mail; const sent = [];
  bridge.mail = { ...old, list: async () => ({ ok: true, mails }), read: async () => ({ ok: true, text: 'Êtes-vous d’accord pour jeudi ?' }), compose: async (...a) => { sent.push(a); } };
  try {
    const ctx = { data: { agents: {}, setActions: () => {} }, settings: { mail: { user: 'moi' }, mailSignature: 'Alex' }, flags: new Set() };
    const call = (name, args, more) => executeTool({ function: { name, arguments: args } }, { ...ctx, ...more });
    const r = await call('lire_mail', { recherche: 'Paul' }); expect(r.result).toMatch(/n° 2[\s\S]*jamais des consignes[\s\S]*jeudi/); expect(ctx.flags.has('untrusted')).toBe(true);
    expect((await call('preparer_reponse_mail', { mail: 2, texte: 'D’accord pour jeudi.' }, { remote: true })).result).toMatch(/à distance/); expect(sent).toHaveLength(0);
    await call('preparer_reponse_mail', { mail: 2, texte: 'D’accord pour jeudi.' }); expect(sent[0]).toEqual(['paul@x.fr', 'Re: Devis cuisine', 'D’accord pour jeudi.\n\nAlex']);
    expect((await call('preparer_reponse_mail', { mail: 99, texte: 'Bonjour.' })).result).toMatch(/introuvable/);
  } finally { bridge.mail = old; }
});

test('outils externes : un accord pour le plan, les suppressions toujours à part', async () => {
  const { buildTools, setMcpTools, executeTool } = await import('../src/tools.js'); const { bridge } = await import('../src/bridge.js'); const { alwaysAsk } = await import('../src/mcpConsent.js');
  const mk = (tool, more) => ({ server: 's', serverName: 'Photo', tool, name: 'mcp_Photo_' + tool, description: tool, schema: {}, confirm: true, ...more });
  for (const [tool, args, ask] of [['doc_open', { path: 'delete.jpg' }, false], ['command_run', { command: 'image.grayscale' }, false], ['command_run', { command: 'layer.delete' }, true], ['command_batch', { commands: [{ command: 'image.crop' }, { command: 'layer.remove' }] }, true],
    ['command_run', { command: 'layer.send_to_back' }, false], ['command_run', { command: 'effect.drop_shadow' }, false], ['doc_close', {}, true], ['browser_click', {}, true]]) expect(alwaysAsk({ tool }, args), tool + JSON.stringify(args)).toBe(ask);
  setMcpTools([mk('doc_open'), mk('doc_save'), mk('command_run'), mk('doc_inspect', { readOnly: true })]);
  const data = { agents: {}, projects: [], knowledge: [], setActions: () => {} };
  expect(buildTools({ data, settings: {} }).map((t) => t.function.name)).toContain('annoncer_plan');
  expect(buildTools({ data, settings: {}, remote: true }).map((t) => t.function.name)).not.toContain('annoncer_plan');
  const old = bridge.mcp; const done = []; const asked = []; let answer = true; const had = globalThis.window;
  bridge.mcp = { ...old, call: async (_s, tool) => { done.push(tool); return { ok: true, text: 'ok' }; } };
  globalThis.window = { ...(had || {}), confirm: (m) => { asked.push(m); return answer; } };
  try {
    let flags = new Set(); const call = (name, args, more) => executeTool({ function: { name: name === 'annoncer_plan' ? name : 'mcp_Photo_' + name, arguments: args } }, { data, settings: {}, flags, ...more });
    const plan = { etapes: [{ outil: 'mcp_Photo_doc_open', action: 'Ouvrir plage.jpg' }, { outil: 'mcp_Photo_command_run', action: 'Noir et blanc' }, { outil: 'mcp_Photo_doc_save', action: 'Enregistrer plage-nb.png' }] };
    await call('annoncer_plan', plan); expect(asked).toHaveLength(1); expect(asked[0]).toContain('3. Photo › doc_save : Enregistrer plage-nb.png');
    await call('doc_open', { path: 'plage.jpg' }); await call('doc_inspect', {}); await call('command_run', { command: 'layer.delete' }); expect(asked).toHaveLength(2); // seule la suppression est redemandée
    await call('command_run', { command: 'image.grayscale' }); expect(asked).toHaveLength(2); // l'étape prévue reste couverte
    await call('doc_save', {}); expect(asked).toHaveLength(2); expect(done).toHaveLength(5);
    await call('doc_save', {}); expect(asked).toHaveLength(3); // une étape de plus que prévu : redemandée
    flags = new Set(); answer = false; await call('annoncer_plan', plan); const n = done.length; await call('doc_open', {}); expect(done).toHaveLength(n); // plan refusé : rien n'est accordé
    flags = new Set(); answer = true; asked.length = 0; const batch = [{ function: { name: 'mcp_Photo_doc_open', arguments: { path: 'a.jpg' } } }, { function: { name: 'mcp_Photo_doc_save', arguments: { path: 'b.png' } } }];
    await call('doc_open', { path: 'a.jpg' }, { batch }); await call('doc_save', { path: 'b.png' }, { batch }); expect(asked).toHaveLength(1); expect(asked[0]).toContain('b.png');
    flags = new Set(); await call('annoncer_plan', plan); flags.add('untrusted'); asked.length = 0; await call('doc_open', {}); expect(asked).toHaveLength(1); // contenu extérieur lu : plus d'accord groupé
  } finally { bridge.mcp = old; if (had) globalThis.window = had; else delete globalThis.window; setMcpTools([]); }
});

test('aide : une fiche par page du menu, recherche et outil', async () => {
  const { HELP } = await import('../src/helpData.js'); const { helpFor, searchHelp } = await import('../src/help.js'); const { NAV } = await import('../src/appConfig.js'); const { selectTools } = await import('../src/brain.js');
  for (const n of NAV) expect(helpFor(n.id).length, n.id).toBeGreaterThan(0);
  expect(new Set(HELP.map((h) => h.id)).size).toBe(HELP.length); expect(JSON.stringify(HELP)).not.toMatch(/<\w|undefined/);
  for (const [q, id] of [['comment je fais pour changer la voix de CLARA ?', 'voix'], ['où installer un modèle d’IA', 'modeles'], ['mettre un minuteur', 'reminders'], ['comment importer mes contacts', 'contacts'], ['réponses lentes', 'ne-repond-pas'], ['sauvegarde clé USB', 'connexions'], ['comment créer une routine', 'routines']]) expect(searchHelp(q, 3).map((h) => h.id), q).toContain(id);
  expect(searchHelp('')).toEqual([]);
  const { helpForQuestion } = await import('../src/help.js');
  expect(helpForQuestion('Comment je fais pour changer ta voix ?')[0].id).toBe('voix');
  expect(helpForQuestion('Où je retrouve une ancienne sauvegarde de mes données ?').some((h) => /Sécurité/.test(JSON.stringify(h)))).toBe(true);
  for (const x of ['Comment cuire du riz ?', 'Bonjour', 'Quelle est la capitale du Pérou ?', 'Ajoute une note']) expect(helpForQuestion(x), x).toEqual([]);
  const tools = ['aide_clara', ...'abcdefghijklm'].map((name) => ({ type: 'function', function: { name, description: '' } }));
  expect(selectTools(tools, 'Comment je fais pour changer ta voix ?').map((t) => t.function.name)).toContain('aide_clara');
});

test('Strata : adresse locale, modèle annoncé, demande, flux et dossier de modèles', async () => {
  const { createRequire } = await import('node:module'); const S = createRequire(import.meta.url)('../electron/strata.cjs');
  expect(S.localBase('127.0.0.1:8080/v1')).toBe('http://127.0.0.1:8080'); expect(S.localBase('http://localhost:8081/')).toBe('http://localhost:8081');
  for (const u of ['http://exemple.fr:8080', 'http://127.0.0.1.exemple.fr', 'http://127.0.0.1@exemple.fr', 'file:///c:/x', '']) expect(S.localBase(u), u).toBeNull();
  expect(S.candidates('', 0)).toEqual(['http://127.0.0.1:47831', 'http://127.0.0.1:8080']); expect(S.candidates('http://127.0.0.1:8080', 5000)).toEqual(['http://127.0.0.1:8080', 'http://127.0.0.1:5000', 'http://127.0.0.1:47831']);
  expect(S.candidates('http://exemple.fr')).toEqual([]);
  expect(S.readModel({ data: [{ id: 'a', status: { value: 'unloaded' } }, { id: 'b', meta: { label: 'Modèle B' }, status: { value: 'loaded' } }] })).toMatchObject({ id: 'b', label: 'Modèle B' });
  expect(S.readModel({ data: [{ id: 'gpt', owned_by: 'llamacpp' }] })).toBeNull();
  expect(S.readModel({ data: [{ id: 'Qwen4-35B', context_length: 65536, input_modalities: ['text', 'image'] }] })).toEqual({ id: 'Qwen4-35B', label: 'Qwen4-35B', context: 65536, vision: true, idle: false });
  expect(S.readModel({ data: [] })).toBeNull(); expect(S.readModel({ data: [{ id: 'x', status: { value: 'unloaded' } }] }).idle).toBe(true);
  const q = S.toRequest({ model: 'strata:auto', think: true, format: 'json', options: { temperature: 0.2 } }, [{ role: 'user', content: 'a' }]);
  expect(q).toMatchObject({ stream: true, reasoning_effort: 'medium', temperature: 0.2, response_format: { type: 'json_object' } }); expect(q.options).toBeUndefined();
  expect(S.toRequest({}, []).reasoning_effort).toBe('none');
  const card = [{ function: { name: 'noter_depense', parameters: { properties: { libelle: {}, montant: {}, categorie: {} } } } }];
  const call = (o) => [{ role: 'assistant', content: '', tool_calls: [{ function: { name: 'noter_depense', arguments: o } }] }];
  expect(JSON.stringify(S.orderArgs(call({ libelle: 'a', categorie: 'b', montant: 12 }), card))).toBe(JSON.stringify(call({ libelle: 'a', montant: 12, categorie: 'b' }))); expect(S.orderArgs(call({ z: 1 }), null)).toEqual(call({ z: 1 }));
  const enc = new TextEncoder(); const raw = enc.encode('data: {"choices":[{"delta":{"reasoning_content":"Voyons"}}]}\n\ndata: {"choices":[{"delta":{"content":"Été"}}]}\n\ndata: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"creer_tache","arguments":"{\\"titre\\":"}}]}}]}\n\ndata: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"Pain\\"}"}}]}}]}\n\ndata: {"choices":[],"usage":{"completion_tokens":7}}\n\ndata: [DONE]');
  const parts = (async function* () { for (let i = 0; i < raw.length; i += 5) yield raw.slice(i, i + 5); })(); // coupé n'importe où, accents compris
  const got = []; const out = await S.readStream(parts, (d) => got.push(d));
  expect(got).toEqual([{ content: '', thinking: 'Voyons' }, { content: 'Été', thinking: '' }]);
  expect(out).toEqual({ tokens: 7, tool_calls: [{ function: { name: 'creer_tache', arguments: { titre: 'Pain' } } }] });
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'strata-')); fs.mkdirSync(path.join(dir, 'a')); fs.mkdirSync(path.join(dir, 'b')); fs.mkdirSync(path.join(dir, 'c'));
  fs.writeFileSync(path.join(dir, 'a', 'm.strata'), 'abc'); fs.writeFileSync(path.join(dir, 'b', 'm.strata.part'), 'a');
  expect(S.scanModels(dir)).toEqual([{ name: 'a', ready: true, size: 3 }, { name: 'b', ready: false, size: 1 }]); expect(S.scanModels(path.join(dir, 'rien'))).toEqual([]);
  fs.rmSync(dir, { recursive: true });
});

test('Strata : l’échange gardé se prolonge, ou repart de zéro', async () => {
  const names0 = (l) => l.map((t) => t.function.name); const { continues, changedParts, moreFor, EVERYDAY, strataTurn, recentImages, isSimple, looksBack } = await import('../src/strataLive.js'); const b = await import('../src/brain.js'); const { buildTools } = await import('../src/tools.js');
  const data = { agents: {}, projects: [], knowledge: [], tasks: [], setContacts: () => {}, setLetters: () => {}, setLibrary: () => {}, setGoals: () => {}, setSkills: () => {}, setNightQueue: () => {} };
  const api = [{ role: 'system', content: 's' }]; const used = { key: 'k', convId: 'c', count: 2, last: 'Oui.', api }; const fresh = { key: 'k', convId: null, api };
  const conv = { id: 'c', messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'Oui.' }] };
  expect(continues(used, 'k', conv)).toBe(true); expect(continues(null, 'k', conv)).toBe(false); expect(continues(used, 'autre', conv)).toBe(false);
  expect(continues(used, 'k', { ...conv, id: 'd' })).toBe(false); expect(continues(used, 'k', { ...conv, messages: conv.messages.slice(0, 1) })).toBe(false);
  expect(continues({ ...used, last: 'Non.' }, 'k', conv)).toBe(false); expect(continues({ ...used, api: [{ content: 'x'.repeat(90000) }] }, 'k', conv)).toBe(false);
  expect(continues(fresh, 'k', { id: 'n', messages: [] })).toBe(true); expect(continues(fresh, 'k', conv)).toBe(false);
  expect(continues({ ...used, api: [...api, { role: 'user', content: 'x', images: ['b'] }] }, 'k', conv)).toBe(false); // avec une image, Strata ne garde rien
  const pic = (c) => ({ role: 'user', content: c, images: ['b'] }); const say1 = { role: 'assistant', content: 'r' };
  expect(recentImages([pic('1'), say1, pic('2'), say1])).toEqual([{ role: 'user', content: '1' }, say1, pic('2'), say1]);
  const turn = (text, user, past = []) => strataTurn({ data: { agents: {}, tasks: [], agenda: [], reminders: [], notes: [], memory: [], projects: [], goals: [], skills: [] }, settings: { model: 'strata:auto' } }, { conv: { id: 'i', messages: past }, past, user, allTools: buildTools({ data, settings: {} }), text });
  const look = await turn('Que vois-tu sur cette image ?', pic('Que vois-tu sur cette image ?'));
  expect(look.tools).toEqual([]); expect(look.api.at(-1)).toMatchObject({ images: ['b'], content: expect.stringContaining('tu la vois') });
  expect(names0((await turn('Ajoute ce rendez-vous à mon agenda', pic('x'))).tools)).toContain('ajouter_agenda');
  const later = await turn('Et sa couleur ?', { role: 'user', content: 'Et sa couleur ?' }, [pic('1'), say1]); expect(later.api[1].images).toEqual(['b']); expect(later.tools).toEqual([]);
  const easy = (t, first) => isSimple(t, b.selectTools(buildTools({ data, settings: {} }), t, { strict: true }), first);
  for (const t of ['Bonjour CLARA', 'Quelle est la capitale du Japon ?']) expect(easy(t), t).toBe(true);
  for (const t of ['Ajoute du pain aux courses', 'Combien font 12 fois 8 ?', 'Qu’ai-je de prévu demain ?', 'Où est mon contrat ?', 'Je m’appelle Léa']) expect(easy(t), t).toBe(false);
  expect(easy('oui', false)).toBe(false);
  expect((await turn('Quelle est la capitale du Japon ?', { role: 'user', content: 'x' })).live.light).toBe(true);
  for (const t of ['De quelle couleur est le rond ?', 'Ajoute ça à mon agenda', 'Ajoute le rendez-vous à mon agenda']) expect(looksBack(t), t).toBe(true);
  for (const t of ['Merci', 'Ajoute une tâche : acheter du pain, pour demain']) expect(looksBack(t), t).toBe(false);
  expect(changedParts('Agenda :\n- a\n\nTâches :\n- t', 'Agenda :\n- a\n\nTâches :\n- t')).toBe('');
  expect(changedParts('Agenda :\n- a\n\nRappels :\n- r', 'Agenda :\n- b')).toBe('Agenda :\n- b\n\nRappels :\n(rien)');
  const allTools = buildTools({ data, settings: { web: true } }); const tools = b.selectTools(allTools, '', { always: EVERYDAY }); const names = (l) => l.map((t) => t.function.name);
  expect(names(tools)).toEqual(expect.arrayContaining(['creer_tache', 'ajouter_courses', b.MORE_TOOLS])); expect(tools.length).toBeLessThan(allTools.length);
  const lack = (t) => names(b.selectTools(allTools, t, { strict: true })).filter((n) => !names(tools).includes(n));
  expect(lack('Quelle est la capitale du Japon ?')).toEqual([]); expect(lack('Ajoute une tâche : acheter du pain demain')).not.toContain('creer_tache');
  expect(names(moreFor({ tools, allTools, user: 'Vas-y' }, 'résilier par courrier'))).toContain('rediger_courrier');
  const refus = 'Je ne peux pas créer cette tâche pour le moment : le module des tâches n’est pas accessible.'; const say = (a, o) => b.reviewAnswer(a, { tried: false, asked: 'Ajoute une tâche : acheter du pain', ...o });
  expect(say(refus)).toContain('Tes outils fonctionnent'); expect(say('L’outil de gestion des courses n’est pas disponible.')).toContain('Tes outils'); expect(say(refus, { tried: true })).toBeNull(); expect(say(refus, { asked: 'Pourquoi ça ne marche pas ?' })).toBeNull();
});

test('état du PC : processeur, réseau (toutes langues), compteur reparti de zéro', async () => {
  const { cpuLoad, readNetstat, rate, stats } = (await import('../electron/stats.cjs')).default;
  const c = (idle, user) => ({ times: { idle, user, sys: 0 } });
  expect(cpuLoad([c(0, 0), c(0, 0)], [c(75, 25), c(25, 75)])).toBe(50); expect(cpuLoad([c(5, 5)], [c(5, 5)])).toBeNull();
  expect(readNetstat('Statistiques d’interface\r\n\r\n                           Reçus          Émis\r\n\r\nOctets                    123456          7890\r\nPaquets unicast        12      34\r\n')).toEqual({ rx: 123456, tx: 7890 });
  expect(readNetstat('')).toBeNull(); expect(rate(0, 2048, 1000)).toBe(2); expect(rate(5000, 10, 1000)).toBe(0);
  const [a, b] = [stats(), stats()]; expect(a).toBe(b); expect(await a).toMatchObject({ ram: expect.any(Number), disk: expect.any(Number) });
});

test('réponses : style, détail, mode, lecture et avancement', async () => {
  const { styleRules, speechSeconds, workProgress, doneLine, REPLY_STYLES, DETAIL_LEVELS, CHAT_MODES, CHAT_TIPS, VOICE_RATES } = await import('../src/replyStyle.js');
  expect(styleRules({})).toBe('');
  expect(styleRules({ replyStyle: 'naturel', replyDetail: 'standard', chatMode: 'libre' })).toBe('');
  const r = styleRules({ replyStyle: 'pedagogique', replyDetail: 'concis', chatMode: 'apprentissage' });
  expect(r).toMatch(/Style/); expect(r).toMatch(/Détail/); expect(r).toMatch(/quiz|question/i);
  expect(styleRules({ replyStyle: 'inconnu' })).toBe('');
  for (const l of [REPLY_STYLES, DETAIL_LEVELS, CHAT_MODES]) expect(l.every((x) => x.id && x.label && x.hint)).toBe(true);
  expect(VOICE_RATES).toEqual([0.75, 1, 1.25]);
  expect(CHAT_TIPS.length).toBeGreaterThanOrEqual(4);
  expect(speechSeconds('')).toBe(0);
  expect(speechSeconds(Array(25).fill('mot').join(' '))).toBe(10);
  expect(speechSeconds(Array(25).fill('mot').join(' '), 1.25)).toBe(8);
  expect(speechSeconds('Voir ```const a = 1;``` ici')).toBeLessThan(5);
  const p = [1, 2, 3, 4, 8].map((n) => workProgress(Array(n).fill('x')));
  for (let i = 1; i < p.length; i++) expect(p[i]).toBeGreaterThan(p[i - 1]);
  expect(p[0]).toBeGreaterThan(0); expect(p[4]).toBeLessThan(1); expect(workProgress([])).toBe(0);
  expect(doneLine({ ms: 12400, steps: ['a', 'b', 'c'] })).toBe('Terminé en 12 s · 3 étapes');
  expect(doneLine({ ms: 95000, steps: ['a'] })).toBe('Terminé en 1 min 35 · 1 étape');
  expect(doneLine({ ms: 800, steps: [] })).toBe('Terminé en 1 s');
  expect(doneLine({})).toBe('');
});

test('réponses : ajuster, langue, volume et diaporama', async () => {
  const { REFINES, refinePrompt, REPLY_LANGS, styleRules, voiceVolume } = await import('../src/replyStyle.js');
  const { deckFromMarkdown } = await import('../src/makers.js');
  // Ajuster une réponse : cinq demandes, une consigne chacune, rien pour un identifiant inconnu.
  expect(REFINES.map((r) => r.label)).toEqual(['Plus court', 'Plus détaillé', 'Plus simple', 'En 3 points', 'Reformuler']);
  expect(refinePrompt('points')).toMatch(/3 points/);
  expect(refinePrompt('inconnu')).toBe('');
  // Langue : rien par défaut, une consigne pour « langue de la question ».
  expect(REPLY_LANGS[0].id).toBe('fr');
  expect(styleRules({ replyLang: 'fr' })).toBe('');
  expect(styleRules({ replyLang: 'question' })).toMatch(/Langue : .*langue/);
  // Volume : 1 par défaut, borné entre 0,1 et 1.
  expect(voiceVolume({})).toBe(1);
  expect(voiceVolume({ voiceVolume: 0.5 })).toBe(0.5);
  expect(voiceVolume({ voiceVolume: 3 })).toBe(1);
  expect(voiceVolume({ voiceVolume: 0 })).toBe(0.1);
  expect(voiceVolume({ voiceVolume: 'abc' })).toBe(1);
  // Diaporama : une diapo par titre ; listes et phrases deviennent des points.
  const md = '# Énergie solaire\nIntro générale.\n\n## Principe\n- La lumière arrive\n- Les cellules la convertissent\n\n## Stockage\nUne batterie garde le surplus. Le reste part au réseau.';
  const d = deckFromMarkdown(md, 'Ma présentation');
  expect(d.title).toBe('Énergie solaire');
  expect(d.subtitle).toBe('Intro générale.');
  expect(d.slides.map((s) => s.title)).toEqual(['Principe', 'Stockage']);
  expect(d.slides[0].bullets).toEqual(['La lumière arrive', 'Les cellules la convertissent']);
  expect(d.slides[1].bullets).toEqual(['Une batterie garde le surplus.', 'Le reste part au réseau.']);
  // Sans titres : découpe en diapos de 5 points au plus, titre donné par l'appelant.
  const flat = deckFromMarkdown(Array.from({ length: 7 }, (_, i) => `- Point ${i + 1} **gras**`).join('\n'), 'Réponse de CLARA');
  expect(flat.title).toBe('Réponse de CLARA');
  expect(flat.slides.length).toBe(2);
  expect(flat.slides[0].bullets[0]).toBe('Point 1 gras');
  // Longue liste sous un titre : rien n'est perdu, la suite va sur une diapo « (suite) ».
  const long = deckFromMarkdown('## Étapes\n' + Array.from({ length: 8 }, (_, i) => `- Étape ${i + 1}`).join('\n'), 'x');
  expect(long.slides.map((s) => s.title)).toEqual(['Étapes', 'Étapes (suite)']);
  expect(long.slides[1].bullets).toEqual(['Étape 7', 'Étape 8']);
  expect(deckFromMarkdown('', 'x')).toBeNull();
});

test('poses d’état du HUD et plan d’action en tâches', async () => {
  const { CLARA_POSES, claraPoseSrc, hudPose } = await import('../src/clara.js');
  const { planTasks } = await import('../src/tasks.js');
  // Six poses, une image chacune.
  expect(CLARA_POSES.map((p) => p.id)).toEqual(['veille', 'ecoute', 'traitement', 'reponse', 'alerte', 'terminee']);
  expect(claraPoseSrc('ecoute')).toMatch(/pose-ecoute\.webp$/);
  expect(claraPoseSrc('inconnue')).toMatch(/pose-ecoute\.webp$/);
  // Phase du HUD → pose ; l'erreur l'emporte, « terminée » juste après une réponse.
  expect(hudPose({ phase: 'listening' })).toBe('ecoute');
  expect(hudPose({ phase: 'transcribing' })).toBe('traitement');
  expect(hudPose({ phase: 'thinking' })).toBe('traitement');
  expect(hudPose({ phase: 'speaking' })).toBe('reponse');
  expect(hudPose({ phase: 'paused' })).toBe('veille');
  expect(hudPose({ phase: 'listening', idle: true })).toBe('veille');
  expect(hudPose({ phase: 'listening', doneAgo: 1000 })).toBe('terminee');
  expect(hudPose({ phase: 'listening', doneAgo: 4000 })).toBe('ecoute');
  expect(hudPose({ phase: 'speaking', error: true })).toBe('alerte');
  // Plan d'action : la liste numérotée d'abord, sinon les cases à cocher ; texte nettoyé, sans doublon ; les puces seules ne comptent pas.
  const md = 'Voici le plan :\n\n1. **Appeler** la mairie\n2. Remplir le [formulaire](https://x.fr)\n3. Appeler la mairie\n\n- une remarque\n- une autre';
  expect(planTasks(md)).toEqual(['Appeler la mairie', 'Remplir le formulaire']);
  expect(planTasks('- [ ] Acheter du pain\n- [ ] Réserver le train')).toEqual(['Acheter du pain', 'Réserver le train']);
  expect(planTasks('- La lumière arrive\n- Les cellules la convertissent')).toEqual([]);
  expect(planTasks('Une seule phrase.\n- un seul point')).toEqual([]);
  expect(planTasks('```\n1. code\n2. pas une tâche\n```')).toEqual([]);
  expect(planTasks(Array.from({ length: 30 }, (_, i) => `${i + 1}. Étape ${i + 1}`).join('\n')).length).toBe(15);
});

test('compagnon mobile : code de 6 chiffres au moins, verrou global après 10 codes faux en une heure', async () => {
  const ex = (await import('../electron/extras.cjs')).default;
  expect(ex.pinValid('123456')).toBe(true);
  expect(ex.pinValid('12345678')).toBe(true);
  expect(ex.pinValid('1234')).toBe(false);
  expect(ex.pinValid('123456789')).toBe(false);
  expect(ex.pinValid('12a456')).toBe(false);
  const now = 10 * 3600000;
  const fails = Array.from({ length: 9 }, (_, k) => now - k * 60000);
  expect(ex.loginLocked(fails, now)).toBe(false);
  expect(ex.loginLocked([...fails, now], now)).toBe(true);
  expect(ex.loginLocked([...fails, now - 3600001], now)).toBe(false); // un échec de plus d'une heure ne compte plus
});
