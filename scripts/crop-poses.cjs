// Découpe les 6 poses d'état de CLARA (planche n°08 « États d'interface ») dans public/assets/clara/pose-<id>.webp.
// Usage : node scripts/crop-poses.cjs <planche-08.webp>
// Repères pris sur la planche en 1920 px de large ; ils sont mis à l'échelle si l'image est plus grande.
const path = require('path');
const sharp = require('sharp');

// [x, y, largeur, hauteur] : le personnage et son geste, sans les panneaux de texte à droite.
const POSES = {
  veille: [185, 142, 300, 226],
  ecoute: [715, 142, 300, 226],
  reponse: [1262, 142, 300, 226],
  traitement: [175, 420, 300, 230],
  alerte: [705, 420, 295, 230],
  terminee: [1245, 420, 300, 230],
};
const SCALE = 2;

(async () => {
  const src = process.argv[2];
  if (!src) { console.error('Usage : node scripts/crop-poses.cjs <planche-08.webp>'); process.exit(1); }
  const meta = await sharp(src).metadata();
  const k = meta.width / 1920;
  const out = path.join(__dirname, '..', 'public', 'assets', 'clara');
  for (const [id, box] of Object.entries(POSES)) {
    const [x, y, w, h] = box.map((v) => Math.round(v * k));
    await sharp(src).extract({ left: x, top: y, width: w, height: h })
      .resize(Math.round(box[2] * SCALE), Math.round(box[3] * SCALE), { kernel: 'lanczos3' }).sharpen({ sigma: 0.6 })
      .webp({ quality: 86 }).toFile(path.join(out, `pose-${id}.webp`));
    console.log(`pose-${id}.webp`);
  }
})();
