// Test de charge (à la demande) : CLARA_PERF=1 npx playwright test tests/perf.spec.js
// 1 000 discussions, 200 documents indexés, 5 000 tâches, 300 notes, 100 réunions, dans un dossier temporaire.
import { test, expect, _electron as electron } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..');
test.skip(!process.env.CLARA_PERF, 'Test de charge : lancer avec CLARA_PERF=1');
test.setTimeout(600000);

let app; let page; let dataDir;
const times = {};


test.beforeAll(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clara-perf-'));
  app = await electron.launch({ executablePath: path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe'), args: [ROOT], env: { ...process.env, CLARA_USER_DATA: dataDir, VITE_DEV_SERVER_URL: '' } });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  // Données volumineuses, écrites par le canal normal de stockage
  const t0 = Date.now();
  await page.evaluate(async () => {
    const W = 'projet budget réunion facture voyage santé école jardin voiture contrat banque assurance travail famille maison sport lecture recette cuisine vacances'.split(' ');
    const ph = (n, s) => Array.from({ length: n }, (_, i) => W[(s * 7 + i * 13) % W.length]).join(' ');
    const now = Date.now();
    const s = { onboarded: true, guideAsked: true, userName: 'Charge', lastSeenVersion: '9.9.9', model: 'qwen3:8b' };
    await window.clara.store.set('settings', s);
    await window.clara.store.set('tasks', Array.from({ length: 5000 }, (_, i) => ({ id: 't' + i, title: 'Tâche ' + i + ' ' + ph(4, i), done: i % 3 === 0, doneAt: i % 3 === 0 ? now - i * 60000 : null, created: now - i * 3600000, due: i % 4 ? new Date(now + (i % 40 - 20) * 86400000).toISOString().slice(0, 10) : null, priority: (i % 3) + 1 })));
    await window.clara.store.set('conversations', Array.from({ length: 1000 }, (_, c) => ({ id: 'c' + c, title: 'Discussion ' + c + ' ' + ph(3, c), created: now - c * 7200000,
      messages: Array.from({ length: 20 }, (_, m) => ({ role: m % 2 ? 'assistant' : 'user', content: ph(m % 2 ? 80 : 15, c * 20 + m), at: now - c * 7200000 + m * 1000 })) })));
    const emb = (seed) => Array.from({ length: 768 }, (_, i) => Math.round(Math.sin(seed + i) * 1e4) / 1e4);
    await window.clara.store.set('knowledge', Array.from({ length: 200 }, (_, d) => ({ id: 'd' + d, title: 'Document ' + d, source: 'texte collé', model: 'embeddinggemma:latest', chars: 18000, at: now,
      chunks: Array.from({ length: 20 }, (_, k) => ({ text: ph(150, d * 20 + k), emb: emb(d * 20 + k) })) })));
    await window.clara.store.set('notes', Array.from({ length: 300 }, (_, n) => ({ id: 'n' + n, title: 'Note ' + n, body: ph(300, n), tags: [], created: now, updated: now })));
    await window.clara.store.set('meetings', Array.from({ length: 100 }, (_, m) => ({ id: 'm' + m, title: 'Réunion ' + m, at: now - m * 86400000, seconds: 3600, transcript: ph(6000, m), status: 'new' })));
  });
  times.ecriture = Date.now() - t0;
});

test.afterAll(async () => {
  console.log('\nMESURES (ms) :', JSON.stringify(times));
  const sizes = {};
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else sizes[path.relative(dataDir, p)] = Math.round(fs.statSync(p).size / 1024) + ' Ko'; });
  walk(dataDir);
  console.log('FICHIERS :', JSON.stringify(Object.fromEntries(Object.entries(sizes).filter(([k]) => /enc|json/.test(k) && !/backups/.test(k)))));
  await app?.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  await app?.close().catch(() => {});
  try { fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch { /* temporaire */ }
});

const nav = (label) => page.locator('.nav-row > button:not(.nav-star)', { hasText: label }).first();
const timed = async (name, fn) => { const t = Date.now(); await fn(); times[name] = Date.now() - t; };

test('charge : démarrage et pages', async () => {
  await timed('rechargement', async () => { await page.reload(); await expect(page.locator('.home')).toBeVisible({ timeout: 60000 }); });
  await timed('taches', async () => { await nav('Tâches').click(); await expect(page.locator('.task').first()).toBeVisible(); });
  await timed('taches_toutes', async () => { await page.locator('.tabs button', { hasText: 'Toutes' }).click(); await expect(page.locator('.task-group').first()).toBeVisible(); });
  await timed('cocher_tache', async () => { await page.locator('.task .check').first().click(); await page.waitForTimeout(50); });
  await timed('discussion', async () => { await nav('Discussion').click(); await expect(page.locator('.convs .c').first()).toBeVisible(); });
  await timed('recherche_messages', async () => { await page.locator('.conv-search input').fill('assurance'); await expect(page.locator('.convs .c.hit').first()).toBeVisible(); });
  await timed('agenda', async () => { await nav('Agenda').click(); await expect(page.locator('.page-title')).toBeVisible(); });
  await timed('tableau_de_bord', async () => { await nav('Tableau de bord').click(); await expect(page.locator('.week-review')).toBeVisible(); });
  await timed('connaissances', async () => { await nav('Connaissances').click(); await expect(page.locator('.page-title')).toBeVisible(); });
  await timed('notes', async () => { await nav('Notes').click(); await expect(page.locator('.page-title')).toBeVisible(); });
  await timed('reunions', async () => { await nav('Réunions').click(); await expect(page.locator('.mt-item').first()).toBeVisible(); });
  await timed('sauvegarde', async () => { await page.evaluate(() => window.clara.backup.now()); });
  for (const [k, v] of Object.entries(times)) if (k !== 'ecriture' && k !== 'sauvegarde' && v >= 0) expect.soft(v, k).toBeLessThan(3000);
});

test('charge : recherche par mots sur 4 000 passages', async () => {
  const ms = await page.evaluate(async () => {
    const docs = await window.clara.store.get('knowledge');
    const t = performance.now();
    // Même calcul que ai.js › rankPassages, sur tous les passages
    const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const q = ['assurance', 'voiture', 'contrat'];
    let best = 0;
    for (const d of docs) for (const c of d.chunks) { const tk = norm(c.text).split(/[^a-z0-9]+/); let s = 0; for (const w of q) if (tk.includes(w)) s++; if (s > best) best = s; }
    return Math.round(performance.now() - t);
  });
  times.recherche_mots_cles_4000 = ms;
  expect(ms).toBeLessThan(2000);
});

