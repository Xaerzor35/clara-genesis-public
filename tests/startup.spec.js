// Mesure du démarrage (opt-in : CLARA_PERF=1) : temps jusqu'à l'accueil affiché, sur un dossier de données temporaire.
import { test, expect, _electron as electron } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..');
test.skip(!process.env.CLARA_PERF, 'mesure de performance : CLARA_PERF=1');

test('démarrage : accueil affiché rapidement', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clara-start-'));
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const t0 = Date.now();
    const app = await electron.launch({ executablePath: path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe'), args: [ROOT],
      env: { ...process.env, CLARA_USER_DATA: dataDir, VITE_DEV_SERVER_URL: '' } });
    const page = await app.firstWindow();
    await page.locator('.hero2, .onboarding').first().waitFor({ timeout: 30000 });
    runs.push(Date.now() - t0);
    const ob = page.locator('.onboarding');
    if (await ob.count()) { await page.getByRole('button', { name: 'Non', exact: true }).click(); await page.getByRole('button', { name: 'Passer' }).click(); }
    await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
    await app.close().catch(() => {});
  }
  console.log('Démarrage (ms) :', runs.join(' / '));
  try { fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch { /* temporaire */ }
  expect(Math.min(...runs)).toBeLessThan(8000);
});
