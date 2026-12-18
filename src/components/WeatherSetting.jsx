import { useState } from 'react';
import { Loader2, MapPin, Search } from 'lucide-react';
import { bridge } from '../bridge.js';
import { Switch } from './ui.jsx';

/** Réglage « Météo dans le HUD » : éteint par défaut, la ville est choisie à la main. */
export function WeatherSetting({ settings, setSettings }) {
  const [city, setCity] = useState('');
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (p) => setSettings((s) => ({ ...s, ...p }));
  const place = settings.weatherPlace;
  const search = async () => {
    if (!city.trim() || busy) return;
    setBusy(true); setErr(''); setFound(null);
    const r = await bridge.weather.find(city).catch((e) => ({ ok: false, error: e.message }));
    setBusy(false);
    if (!r.ok) setErr(r.error); else if (!r.places.length) setErr('Ville introuvable.'); else setFound(r.places);
  };
  return (
    <>
      <div className="opt">
        <div><b>Météo dans le HUD</b><small>Température, pluie, neige ou brume à l'écran. La position de la ville choisie est envoyée à Open-Meteo toutes les 30 minutes, quand le HUD est ouvert.</small></div>
        <Switch on={!!settings.hudWeather} onChange={(v) => set({ hudWeather: v })} title="Météo dans le HUD" />
      </div>
      {settings.hudWeather && (
        <div className="weather-pick">
          {place && <p><MapPin size={14} /> {place.name}{place.region ? `, ${place.region}` : ''}</p>}
          <div className="form-row">
            <input className="field" placeholder={place ? 'Changer de ville' : 'Votre ville'} aria-label="Ville pour la météo" value={city} onChange={(e) => setCity(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} />
            <button className="btn" onClick={search} disabled={busy || !city.trim()}>{busy ? <Loader2 size={15} className="spin" /> : <Search size={15} />} Chercher la ville</button>
          </div>
          {err && <p className="mcp-error">{err}</p>}
          {found && <div className="pchips">{found.map((p) => <button key={`${p.lat},${p.lon}`} className="pchip" onClick={() => { set({ weatherPlace: p }); setFound(null); setCity(''); }}>{p.name}{p.region ? `, ${p.region}` : ''}</button>)}</div>}
        </div>
      )}
    </>
  );
}
