// Capture « chat-refine » pour le guide : réponse en titres et listes, menu « Ajuster » ouvert, bouton diaporama visible.
// Lancer d'abord l'interface seule : npx vite (http://127.0.0.1:5173). Écrit jpg/chat-refine.jpg.
const { chromium } = require('../../node_modules/@playwright/test');
(async () => {
  const b = await chromium.launch({ channel: 'msedge' });
  const p = await b.newPage({ viewport: { width: 1400, height: 860 } });
  await p.addInitScript(() => {
    if (localStorage.getItem('clara:settings')) return;
    const now = Date.now();
    localStorage.setItem('clara:settings', JSON.stringify({ onboarded: true, guideAsked: true, userName: 'Camille', voiceConsent: true, jokes: 'never', lastSeenVersion: '2.33.0' }));
    localStorage.setItem('clara:conversations', JSON.stringify([{ id: 'c1', title: 'Énergie solaire', updatedAt: now, messages: [
      { role: 'user', content: 'Prépare-moi un exposé sur l’énergie solaire pour la classe de ma fille.' },
      { role: 'assistant', uid: 'a1', model: 'strata:auto', content: '# L’énergie solaire\nUne énergie gratuite et renouvelable.\n\n## Le principe\n- Le soleil envoie de la lumière\n- Les panneaux la transforment en électricité\n- Un onduleur l’adapte à la maison\n\n## Les avantages\n- Pas de pollution en fonctionnement\n- Des panneaux qui durent 25 ans\n\n## Les limites\nLa nuit, il n’y a pas de production. Une batterie garde le surplus de la journée.' },
    ] }]));
  });
  await p.goto('http://127.0.0.1:5173/');
  await p.waitForTimeout(2500);
  for (let i = 0; i < 3 && await p.locator('.overlay').count(); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
  await p.locator('.nav-row > button:not(.nav-star)', { hasText: 'Discussion' }).first().click();
  await p.getByText('Énergie solaire', { exact: true }).first().click();
  await p.waitForTimeout(600);
  await p.locator('.msg.assistant .bubble').last().evaluate((e) => e.scrollIntoView({ block: 'end' }));
  await p.locator('.refine summary').click();
  await p.waitForTimeout(400);
  const box = (sel) => p.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; });
  console.log(JSON.stringify({ bubble: await box('.msg.assistant .bubble'), deck: await box('button[title="Transformer en diaporama PowerPoint"]'), refine: await box('.refine summary'), menu: await box('.refine-menu') }));
  await p.screenshot({ path: __dirname + '/jpg/chat-refine.jpg', type: 'jpeg', quality: 90 });
  await b.close();
})();
