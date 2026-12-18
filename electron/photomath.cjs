// Mesures sur les photos, sans dépendance : empreinte visuelle (dHash), netteté, date et lieu EXIF.
const grey = (b, i) => b[i] * 0.114 + b[i + 1] * 0.587 + b[i + 2] * 0.299; // BGRA

/** Empreinte de 64 bits (16 caractères hexadécimaux) d'un bitmap BGRA de 9 × 8 pixels. */
function dhash(bmp) {
  if (!bmp || bmp.length < 9 * 8 * 4) return '';
  let out = '';
  for (let y = 0; y < 8; y++) {
    let byte = 0;
    for (let x = 0; x < 8; x++) byte = (byte << 1) | (grey(bmp, (y * 9 + x) * 4) > grey(bmp, (y * 9 + x + 1) * 4) ? 1 : 0);
    out += byte.toString(16).padStart(2, '0');
  }
  return out;
}

/** Netteté : variance du laplacien de la zone la plus nette (grille 4 × 4), pour ne pas accuser un ciel uni ou un fond flou. */
function sharpness(bmp, w, h) {
  if (!bmp || w < 16 || h < 16 || bmp.length < w * h * 4) return null;
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = grey(bmp, i * 4);
  let best = 0;
  for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
    let n = 0; let sum = 0; let sq = 0;
    for (let y = Math.max(1, Math.floor((ty * h) / 4)); y < Math.min(h - 1, Math.floor(((ty + 1) * h) / 4)); y++) {
      for (let x = Math.max(1, Math.floor((tx * w) / 4)); x < Math.min(w - 1, Math.floor(((tx + 1) * w) / 4)); x++) {
        const i = y * w + x; const l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
        n++; sum += l; sq += l * l;
      }
    }
    if (n) best = Math.max(best, sq / n - (sum / n) ** 2);
  }
  return Math.round(best);
}

/** Date de prise de vue (AAAA-MM-JJTHH:MM:SS) et position GPS d'un JPEG. Renvoie {} si absentes ou illisibles. */
function readExif(buf) {
  try {
    if (buf.readUInt16BE(0) !== 0xffd8) return {};
    let p = 2;
    while (p + 4 < buf.length && buf[p] === 0xff) {
      const marker = buf[p + 1]; const len = buf.readUInt16BE(p + 2);
      if (marker === 0xe1 && buf.toString('latin1', p + 4, p + 8) === 'Exif') return parseTiff(buf.subarray(p + 10, p + 2 + len));
      if (marker === 0xda) break;
      p += 2 + len;
    }
  } catch { /* EXIF abîmé */ }
  return {};
}
function parseTiff(b) {
  const le = b.toString('latin1', 0, 2) === 'II';
  const u16 = (o) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o)); const u32 = (o) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
  const ifd = (o) => { const m = {}; if (!o || o + 2 > b.length) return m; const n = Math.min(u16(o), 300); for (let i = 0; i < n; i++) { const e = o + 2 + i * 12; if (e + 12 > b.length) break; m[u16(e)] = { count: u32(e + 4), at: e + 8 }; } return m; };
  const ascii = (t) => (t ? b.toString('latin1', t.count > 4 ? u32(t.at) : t.at, (t.count > 4 ? u32(t.at) : t.at) + t.count).replace(/\0/g, '').trim() : '');
  const ratios = (t) => [0, 1, 2].map((i) => { const o = u32(t.at) + i * 8; const d = u32(o + 4); return d ? u32(o) / d : 0; });
  const out = {};
  const main = ifd(u32(4));
  const exif = main[0x8769] ? ifd(u32(main[0x8769].at)) : {};
  const m = (ascii(exif[0x9003]) || ascii(exif[0x9004]) || ascii(main[0x0132])).match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
  if (m && m[1] > '1900' && m[2] !== '00') out.taken = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
  try {
    const gps = main[0x8825] ? ifd(u32(main[0x8825].at)) : {};
    if (gps[2] && gps[4]) {
      const deg = (t) => { const [d, mn, s] = ratios(t); return d + mn / 60 + s / 3600; };
      const lat = deg(gps[2]) * (ascii(gps[1]) === 'S' ? -1 : 1); const lon = deg(gps[4]) * (ascii(gps[3]) === 'W' ? -1 : 1);
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)) { out.lat = Math.round(lat * 1e4) / 1e4; out.lon = Math.round(lon * 1e4) / 1e4; }
    }
  } catch { /* position illisible : on garde la date */ }
  return out;
}
module.exports = { dhash, sharpness, readExif };
