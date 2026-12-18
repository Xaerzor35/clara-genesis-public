// Découpe les 30 avatars de la planche « Avatars de profil » (1536 × 1024) en images 256 × 256.
// Usage : node scripts/crop-avatars.cjs <planche.webp>
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const src = process.argv[2];
const out = path.join(__dirname, '..', 'public', 'assets', 'avatars');
fs.mkdirSync(out, { recursive: true });

// Centres des médaillons (x par colonne, y par rangée) et demi-taille du carré découpé.
const COLS = [195, 334, 470, 606, 743, 880, 1017, 1155, 1293, 1435];
const ROWS = [250, 478, 708];
const HALF = 58;

(async () => {
  const img = sharp(src);
  const meta = await img.metadata();
  const sx = meta.width / 1536;
  const sy = meta.height / 1024;
  let n = 0;
  for (const y of ROWS) {
    for (const x of COLS) {
      n++;
      const left = Math.round((x - HALF) * sx);
      const top = Math.round((y - HALF) * sy);
      const size = Math.round(HALF * 2 * sx);
      await sharp(src).extract({ left, top, width: size, height: size })
        .resize(256, 256, { kernel: 'lanczos3' })
        .sharpen({ sigma: 0.6 })
        .png()
        .toFile(path.join(out, String(n).padStart(2, '0') + '.png'));
    }
  }
  console.log(`${n} avatars écrits dans ${out}`);
})();
