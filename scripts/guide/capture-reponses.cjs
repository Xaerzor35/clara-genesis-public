/* global window */
// Capture « chat-reply » pour le guide : Discussion avec le menu « Façon de répondre » ouvert et le lecteur vocal actif.
// Lancer d'abord l'interface seule : npx vite (http://127.0.0.1:5173). Écrit jpg/chat-voice.jpg et jpg/chat-reply.jpg.
const { chromium } = require('../../node_modules/@playwright/test');
(async () => {
  const b = await chromium.launch({ channel: 'msedge' });
  const p = await b.newPage({ viewport: { width: 1400, height: 860 } });
  await p.addInitScript(() => {
    if (localStorage.getItem('clara:settings')) return;
    const now = Date.now();
    localStorage.setItem('clara:settings', JSON.stringify({ onboarded: true, guideAsked: true, userName: 'Camille', voiceConsent: true, jokes: 'never', lastSeenVersion: '2.32.0', chatMode: 'apprentissage' }));
    localStorage.setItem('clara:conversations', JSON.stringify([{ id: 'c1', title: 'Énergie solaire', updatedAt: now, messages: [
      { role: 'user', content: 'Peux-tu m’expliquer le principe de l’énergie solaire, à l’oral ?' },
      { role: 'assistant', uid: 'a1', model: 'strata:auto', content: 'Le soleil envoie de la lumière. Les panneaux photovoltaïques la transforment en électricité grâce à des cellules en silicium. Cette électricité est continue : un onduleur la rend alternative pour la maison. Le surplus peut être stocké dans une batterie ou revendu au réseau.\n\n**Petit quiz** : à quoi sert l’onduleur ?', done: { ms: 12400, steps: ['Réflexion', 'Recherche dans vos données', 'Calcul'] } },
    ] }]));
  });
  await p.goto('http://127.0.0.1:5173/');
  await p.waitForTimeout(2500);
  for (let i = 0; i < 3 && await p.locator('.overlay').count(); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
  await p.locator('.nav-row > button:not(.nav-star)', { hasText: 'Discussion' }).first().click();
  await p.getByText('Énergie solaire', { exact: true }).first().click();
  await p.waitForTimeout(600);
  await p.evaluate(() => { const s = window.speechSynthesis; s.speak = () => {}; s.pause = () => {}; });
  await p.locator('.vplay button').first().click();
  await p.waitForTimeout(400);
  await p.screenshot({ path: __dirname + '/jpg/chat-voice.jpg', type: 'jpeg', quality: 90 });
  await p.locator('.reply-tune summary').click();
  await p.waitForTimeout(600);
  const box = (sel) => p.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; });
  console.log(JSON.stringify({ tune: await box('.reply-tune summary'), panel: await box('.rt-panel'), legends: await p.locator('.rt-panel legend').evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; })), vplay: await box('.vplay'), vrate: await box('.vrate'), done: await box('.done-line summary') }));
  await p.screenshot({ path: __dirname + '/jpg/chat-reply.jpg', type: 'jpeg', quality: 90 });
  await b.close();
})();
