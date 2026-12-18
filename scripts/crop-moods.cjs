// Découpe les planches « C.L.A.R.A. — 8 positions & humeurs » et « 8 autres positions & humeurs » (1536 × 1024)
// → public/assets/clara/mood-<id>.webp (16 humeurs), et les éléments de la bannière et du HUD.
// Usage : node scripts/crop-moods.cjs <planche-humeurs.webp> <planche-autres.webp> [bannière.webp] [hud.webp]
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const [sheetA, sheetB, bannerSheet, hudSheet] = process.argv.slice(2);
const out = path.join(__dirname, '..', 'public', 'assets', 'clara');
fs.mkdirSync(out, { recursive: true });

// Zone image de chaque vignette (entre l'en-tête numéroté et la légende).
const COLS = [[12, 366], [396, 364], [779, 364], [1161, 364]];
const ROWS = [[139, 270], [507, 258]];
const A = ['confiante', 'bienveillante', 'analytique', 'curieuse', 'enthousiaste', 'serieuse', 'apaisee', 'complice'];
const B = ['inspiree', 'attentive', 'reconfortante', 'determinee', 'surprise', 'reflechie', 'vigilante', 'joyeuse'];

async function crop(src, box, file, scale = 2) {
  const meta = await sharp(src).metadata();
  const k = meta.width / 1536;
  const [x, y, w, h] = box.map((v) => Math.round(v * k));
  await sharp(src).extract({ left: x, top: y, width: w, height: h })
    .resize(Math.round(box[2] * scale), Math.round(box[3] * scale), { kernel: 'lanczos3' }).sharpen({ sigma: 0.6 })
    .webp({ quality: 90 }).toFile(path.join(out, file));
}

(async () => {
  for (const [sheet, names] of [[sheetA, A], [sheetB, B]]) {
    for (let i = 0; i < 8; i++) {
      const [x, w] = COLS[i % 4];
      const [y, h] = ROWS[Math.floor(i / 4)];
      await crop(sheet, [x, y, w, h], `mood-${names[i]}.webp`);
    }
  }
  if (bannerSheet) await crop(bannerSheet, [704, 138, 486, 412], 'hero-clara.webp');
  if (hudSheet) {
    await crop(hudSheet, [476, 232, 636, 200], 'hud-planet.webp');
    await crop(hudSheet, [1176, 262, 304, 132], 'hud-map.webp');
  }
  console.log('Humeurs et éléments écrits dans', out);
})();
