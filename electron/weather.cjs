// Météo du HUD (option éteinte par défaut) : Open-Meteo, sans compte ni clé.
// Seule la ville choisie par l'utilisateur part sur Internet, en coordonnées arrondies (environ 1 km).
const num = (v, max) => { const n = Number(v); if (v === null || v === '' || !Number.isFinite(n) || Math.abs(n) > max) throw new Error('Lieu invalide'); return n.toFixed(2); };
const cleanPlaces = (j) => (j?.results || []).slice(0, 5).map((r) => ({ name: String(r.name || ''), region: [r.admin1, r.country].filter(Boolean).join(', '), lat: Number(r.latitude), lon: Number(r.longitude) })).filter((r) => r.name && Number.isFinite(r.lat) && Number.isFinite(r.lon));

module.exports = function weather({ ipcMain, getKey, fetchFn = fetch }) {
  const json = async (url) => {
    const r = await fetchFn(url, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(`Open-Meteo : erreur ${r.status}`);
    return r.json();
  };
  const safe = (fn) => async (_e, ...a) => {
    try {
      if (!getKey('settings')?.hudWeather) throw new Error('Météo désactivée');
      return { ok: true, ...(await fn(...a)) };
    } catch (e) { return { ok: false, error: e.name === 'TimeoutError' || /fetch failed/.test(e.message) ? 'Open-Meteo ne répond pas. Vérifiez la connexion.' : String(e.message || e) }; }
  };
  ipcMain.handle('weather:find', safe(async (city) => {
    const name = String(city || '').trim().slice(0, 80);
    if (name.length < 2) throw new Error('Écrivez le nom d’une ville.');
    return { places: cleanPlaces(await json(`https://geocoding-api.open-meteo.com/v1/search?count=5&language=fr&name=${encodeURIComponent(name)}`)) };
  }));
  ipcMain.handle('weather:now', safe(async (place) => {
    const j = await json(`https://api.open-meteo.com/v1/forecast?latitude=${num(place?.lat, 90)}&longitude=${num(place?.lon, 180)}&current=temperature_2m,weather_code`);
    if (!Number.isFinite(j?.current?.weather_code)) throw new Error('Réponse météo illisible');
    return { code: j.current.weather_code, temp: Math.round(j.current.temperature_2m), at: Date.now() };
  }));
};
module.exports.cleanPlaces = cleanPlaces;
