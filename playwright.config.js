// Tests de bout en bout : lancent la vraie application Electron (après `vite build`).
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 120000,
  workers: 1,
  // Sur la CI, les tests de l'application partagent un seul lancement : après 3 échecs, inutile d'attendre les suivants.
  maxFailures: process.env.CI ? 3 : 0,
  reporter: [['list']],
  expect: { timeout: 15000 },
});
