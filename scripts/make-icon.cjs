// Génère l'icône de l'application (512 px) à partir de l'emblème CLARA.
// Usage : node scripts/make-icon.cjs
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 48 48">
  <defs>
    <radialGradient id="bg" cx="50%" cy="45%" r="60%"><stop offset="0%" stop-color="#1a1f27"/><stop offset="100%" stop-color="#07090c"/></radialGradient>
    <radialGradient id="lg" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#FFB347"/><stop offset="100%" stop-color="#FF8A00"/></radialGradient>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="0.9" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect x="0.5" y="0.5" width="47" height="47" rx="11" fill="url(#bg)"/>
  <g filter="url(#glow)" transform="translate(24 24) scale(0.82) translate(-24 -24)">
    <circle cx="24" cy="24" r="17" stroke="url(#lg)" stroke-width="2.4" fill="none"/>
    <circle cx="24" cy="24" r="21" stroke="#FF8A00" stroke-opacity=".3" stroke-width="1" fill="none"/>
    <path d="M24 1.5v6M24 40.5v6M1.5 24h6M40.5 24h6" stroke="#FF8A00" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M30.5 18a9 9 0 1 0 0 12" stroke="url(#lg)" stroke-width="3.4" stroke-linecap="round" fill="none"/>
  </g>
</svg>`;

(async () => {
  const root = path.join(__dirname, '..');
  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  const png = await sharp(Buffer.from(svg)).resize(512, 512).png().toBuffer();
  fs.writeFileSync(path.join(root, 'build', 'icon.png'), png);
  fs.writeFileSync(path.join(root, 'electron', 'icon.png'), await sharp(png).resize(256, 256).png().toBuffer());
  console.log('Icônes générées : build/icon.png, electron/icon.png');
})();
