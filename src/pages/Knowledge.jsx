import { useState } from 'react';
import MemoryMap from '../components/MemoryMap.jsx';
import { Network } from 'lucide-react';
import { Layers, Brain, FileText, Plus, Trash2, Search, Upload, Loader2, ClipboardPaste, GraduationCap, UserRound, Sparkles } from 'lucide-react';
import { askOnce } from '../ai.js';
import { profilePrompt, cleanProfile } from '../skills.js';
import SkillsTab from './Skills.jsx';
import { Markdown } from '../components/Markdown.jsx';
import { bridge, uid } from '../bridge.js';
import { rankPassages, fmtBytes } from '../ai.js';
import { PageTitle, Tabs, Switch, Empty } from '../components/ui.jsx';
import { FolderSync, FolderOpen, RefreshCw } from 'lucide-react';

function WatchFolder({ w }) {
  const [msg, setMsg] = useState('');
  const st = w.status;
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="card-head"><FolderSync size={18} className="ic" /><h3>Dossier surveillé</h3>
        {w.folder && <span className="right"><Switch label="Dossier surveillé" on={w.enabled} onChange={w.toggle} /></span>}</div>
      <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>
        Tout document ajouté ou modifié dans ce dossier (textes, PDF, Word, Excel{w.ocr ? ', PDF scannés lus par vision' : ''}) est indexé automatiquement dans les Connaissances.</p>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="btn ghost" onClick={w.pick} disabled={!bridge.isDesktop}><FolderOpen size={15} /> {w.folder ? 'Changer de dossier' : 'Choisir un dossier'}</button>
        {w.folder && <code className="muted" style={{ fontSize: 12 }}>{w.folder}</code>}
        {w.folder && w.enabled && <button className="pill" onClick={async () => { const n = await w.scan(); setMsg(n ? `${n} fichier(s) à indexer` : 'Tout est déjà à jour.'); }}><RefreshCw size={12} /> Indexer maintenant</button>}
      </div>
      {(st.queue > 0 || st.current) && <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}><Loader2 size={13} className="spin" /> {st.current} · {st.queue} en attente</p>}
      {(st.done > 0 || st.errors > 0 || msg) && !st.current && <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>{msg} {st.done ? `${st.done} document(s) indexé(s) depuis le démarrage.` : ''} {st.errors ? `${st.errors} erreur(s) (voir le journal).` : ''}</p>}
    </div>
  );
}

import ReadAloud from '../components/ReadAloud.jsx';
import { joinChunks } from '../reading.js';

export default function Knowledge({ data, indexDoc, onAsk, watch, settings = {}, initialTab }) {
  const { memories, setMemories, knowledge, setKnowledge } = data;
  const [tab, setTab] = useState(initialTab || 'docs');
  return (
    <div className="page">
      <PageTitle icon={Layers} title="Connaissances" sub="La mémoire de CLARA et vos documents, indexés et consultés 100 % en local." />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'docs', label: 'Documents', icon: FileText, count: knowledge.length },
        { id: 'memory', label: 'Mémoire', icon: Brain, count: memories.length },
        { id: 'skills', label: 'Savoir-faire', icon: GraduationCap, count: (data.skills || []).filter((k) => !k.pending && !k.archived).length },
        { id: 'map', label: 'Carte', icon: Network },
        { id: 'search', label: 'Recherche', icon: Search },
      ]} />
      {tab === 'map' && <MemoryMap data={data} />}
      {tab === 'docs' && watch && <WatchFolder w={watch} />}
      {tab === 'docs' && <Docs knowledge={knowledge} setKnowledge={setKnowledge} indexDoc={indexDoc} onAsk={onAsk} settings={settings} />}
      {tab === 'memory' && <ProfileSheet data={data} settings={settings} />}
      {tab === 'memory' && <Memory memories={memories} setMemories={setMemories} removeWithUndo={data.removeWithUndo} />}
      {tab === 'skills' && <SkillsTab data={data} settings={settings} onAsk={onAsk} />}
      {tab === 'search' && <SearchTab knowledge={knowledge} />}
    </div>
  );
}

const EXAMPLE = { title: 'Exemple : notice de la cafetière', text: `Notice de la cafetière Aroma 12 (document d’exemple, appareil fictif).
Détartrage : à faire tous les deux mois, ou dès que le voyant orange clignote. Versez un demi-litre d’eau et 100 ml de vinaigre blanc dans le réservoir, lancez un cycle sans café, puis rincez avec deux cycles d’eau claire.
Filtre à eau : à changer tous les trois mois.
Garantie : deux ans à partir de la date d’achat, sur présentation de la facture. Le verre de la carafe n’est pas couvert.
Pannes : si l’eau ne coule plus, débranchez l’appareil, attendez dix minutes, puis faites un détartrage.` };

function Docs({ knowledge, setKnowledge, indexDoc, onAsk, settings = {} }) {
  const [paste, setPaste] = useState(null);
  const [busy, setBusy] = useState(null);

  const run = async (name, text, source) => {
    setBusy({ name, done: 0, total: 1 });
    let ok = true;
    try { await indexDoc(name, text, source, (done, total) => setBusy({ name, done, total })); }
    catch (e) { ok = false; alert(`Indexation de « ${name} » impossible : ${e.message}`); }
    setBusy(null);
    return ok;
  };

  const tryExample = async () => { if (await run(EXAMPLE.title, EXAMPLE.text, 'exemple')) onAsk('Que dit la notice de la cafetière sur le détartrage ?'); };
  const importFiles = async () => {
    const paths = await bridge.fs.pickFiles();
    for (const p of paths) {
      try {
        // Textes, PDF, Word, Excel ; PDF scannés et images lus par le modèle de vision
        const { readTextSmart } = await import('../ocr.js');
        setBusy({ name: p.split(/[\\/]/).pop() + ' (lecture)', done: 0, total: 1 });
        const t = await readTextSmart(p, (i, n) => setBusy({ name: `${p.split(/[\\/]/).pop()} — page ${i}/${n} lue par vision`, done: i, total: n }));
        await run(t.name, t.text, p);
      } catch (e) { setBusy(null); alert(`${p.split(/[\\/]/).pop()} : ${e.message}`); }
    }
  };

  return (
    <>
      <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
        <button className="btn" onClick={importFiles} disabled={!!busy}><Upload size={15} /> Importer des fichiers</button>
        <button className="btn ghost" onClick={() => setPaste({ title: '', text: '' })} disabled={!!busy}><ClipboardPaste size={15} /> Coller un texte</button>
        {busy && <span className="muted" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Loader2 size={15} className="spin" /> Indexation de « {busy.name} » : {busy.done}/{busy.total} passages</span>}
      </div>
      {paste && (
        <div className="card glow" style={{ marginBottom: 16 }}>
          <input className="field" placeholder="Titre" value={paste.title} onChange={(e) => setPaste({ ...paste, title: e.target.value })} style={{ marginBottom: 10 }} />
          <textarea className="field" rows={8} placeholder="Collez ici un texte, une procédure, des notes…" value={paste.text} onChange={(e) => setPaste({ ...paste, text: e.target.value })} />
          <div style={{ display: 'flex', gap: 10, marginTop: 10, justifyContent: 'flex-end' }}>
            <button className="btn ghost" onClick={() => setPaste(null)}>Annuler</button>
            <button className="btn" disabled={!paste.text.trim()} onClick={() => { const p = paste; setPaste(null); run(p.title.trim() || p.text.slice(0, 40), p.text, 'texte collé'); }}>Indexer</button>
          </div>
        </div>
      )}
      <div className="list">
        {knowledge.map((d) => (
          <div className="item" key={d.id}>
            <FileText size={18} color="#FF8A00" />
            <div className="txt">
              <div>{d.title}</div>
              <div className="muted" style={{ fontSize: 11.5 }}>{d.chunks.length} passage(s) · {fmtBytes(d.chars)} · {new Date(d.at).toLocaleDateString('fr-FR')} · {d.source}</div>
            </div>
            <button className="pill" onClick={() => onAsk(`Résume le document « ${d.title} » de ma base de connaissances.`)}>Résumer</button>
            <ReadAloud id={'doc:' + d.id} text={joinChunks((d.chunks || []).map((c) => c.text))} settings={settings} compact />
            <button className="muted" onClick={() => window.confirm(`Retirer « ${d.title} » des connaissances ?`) && setKnowledge((l) => l.filter((x) => x.id !== d.id))} title="Retirer des connaissances"><Trash2 size={15} /></button>
          </div>
        ))}
        {!knowledge.length && !paste && <Empty icon={Layers} action="Choisir des documents" onAction={importFiles} disabled={!!busy}
          more={<button className="btn ghost" onClick={tryExample} disabled={!!busy}>Essayer avec un exemple</button>}>Ajoutez vos documents : notes, procédures, cours, contrats… Quand l'agent Recherche est actif, CLARA s'en sert pour répondre et cite ses sources. L’exemple ajoute une petite notice fictive, puis pose une question dessus.</Empty>}
      </div>
    </>
  );
}

function Memory({ memories, setMemories, removeWithUndo }) {
  const [text, setText] = useState('');
  const add = () => { if (text.trim()) { setMemories((m) => [{ id: uid(), text: text.trim(), at: Date.now() }, ...m]); setText(''); } };
  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>Ce que CLARA sait de vous. Elle complète cette liste quand vous lui confiez une information durable (si l'agent Mémoire est actif). Vous gardez la main : modifiez ou supprimez librement.</p>
      <div className="form-row">
        <input className="field" placeholder="Ex. : Je suis allergique aux arachides. Ma fille s'appelle Léa." value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn" onClick={add}><Plus size={16} /> Retenir</button>
      </div>
      <div className="list">
        {memories.map((m) => (
          <div className="item" key={m.id}>
            <Brain size={16} color="#ef4444" />
            {m.pending && <button className="chip" title="Confirmer ce souvenir" onClick={() => setMemories((l) => l.map((x) => (x.id === m.id ? { ...x, pending: false } : x)))}>à confirmer ✓</button>}
            <input aria-label="Souvenir" className="inline-edit txt" value={m.text} onChange={(e) => setMemories((l) => l.map((x) => (x.id === m.id ? { ...x, text: e.target.value } : x)))} />
            <span className="muted" style={{ fontSize: 11 }}>{new Date(m.at).toLocaleDateString('fr-FR')}</span>
            <button className="muted" title="Oublier" onClick={() => removeWithUndo(setMemories, (x) => x.id === m.id, 'Souvenir oublié')}><Trash2 size={15} /></button>
          </div>
        ))}
        {!memories.length && <Empty icon={Brain} action="Confier une information" focus="Ex. : Je suis allergique">Aucun souvenir pour l'instant.</Empty>}
      </div>
    </>
  );
}

function SearchTab({ knowledge }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const go = () => { if (q.trim()) setRes(rankPassages(knowledge, q, { k: 8 })); };
  return (
    <>
      <div className="form-row">
        <input className="field" placeholder="Mots à retrouver dans vos documents…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
        <button className="btn" onClick={go} disabled={!q.trim()}><Search size={15} /> Chercher</button>
      </div>
      <div className="list">
        {res?.map((r, i) => (
          <div className="card" key={i} style={{ padding: 14 }}>
            <div style={{ display: 'flex', gap: 10, marginBottom: 6 }}><b style={{ fontWeight: 500 }}>{r.doc}</b>
              <span className="chip" style={{ marginLeft: 'auto' }}>pertinence {(r.score * 100).toFixed(0)} %</span></div>
            <div className="muted" style={{ fontSize: 13, whiteSpace: 'pre-wrap', userSelect: 'text' }}>{r.text.slice(0, 600)}{r.text.length > 600 ? '…' : ''}</div>
          </div>
        ))}
        {res && !res.length && <p className="muted">Aucun résultat.</p>}
      </div>
    </>
  );
}

/** Fiche « Ce que CLARA sait de moi » : lisible, modifiable, injectée dans chaque discussion. */
function ProfileSheet({ data, settings }) {
  const { userProfile = { text: '' }, setUserProfile, memories } = data;
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(null);
  const update = async () => {
    setBusy(true);
    try {
      const text = await askOnce({ model: settings.model, temperature: 0.2, prompt: profilePrompt(settings.userName, userProfile.text, memories.filter((m) => !m.pending)) });
      setUserProfile({ text: cleanProfile(text), updatedAt: Date.now(), memCount: memories.length });
      data.log('Fiche « Ce que CLARA sait de moi » mise à jour');
    } catch (e) { alert('Mise à jour impossible : ' + e.message); }
    setBusy(false);
  };
  const stale = memories.length && memories.length !== (userProfile.memCount ?? -1);
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="card-head"><UserRound size={18} className="ic" /><h3>Ce que CLARA sait de moi</h3>
        <div className="right" style={{ display: 'flex', gap: 8 }}>
          {draft == null && <button className="pill" onClick={() => setDraft(userProfile.text || '')}>Modifier</button>}
          <button className="pill" onClick={update} disabled={busy || !settings.model || draft != null}>{busy ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />} Mettre à jour avec mes souvenirs</button>
        </div></div>
      <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>
        Une fiche claire, tenue à jour à partir de vos souvenirs, que CLARA lit avant chaque réponse. Vous pouvez y écrire vous-même, par exemple « Réponds-moi en 5 lignes maximum ».
        {userProfile.updatedAt ? ` Mise à jour le ${new Date(userProfile.updatedAt).toLocaleDateString('fr-FR')}.` : ''}{stale && draft == null ? ' De nouveaux souvenirs ne sont pas encore intégrés.' : ''}</p>
      {draft != null ? (
        <>
          <textarea className="field" rows={12} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={'**Comment me répondre**\n- Court et concret\n\n**Goûts et préférences**\n- …'} />
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 10 }}>
            <button className="btn ghost" onClick={() => setDraft(null)}>Annuler</button>
            <button className="btn" onClick={() => { setUserProfile({ ...userProfile, text: draft.trim(), updatedAt: Date.now() }); setDraft(null); }}>Enregistrer</button>
          </div>
        </>
      ) : userProfile.text
        ? <div className="profile-sheet"><Markdown text={userProfile.text} /></div>
        : <p className="muted" style={{ margin: 0 }}>Fiche vide. Cliquez sur « Mettre à jour avec mes souvenirs » pour que CLARA la rédige{memories.length ? ` à partir de vos ${memories.length} souvenirs` : ''}, ou « Modifier » pour l'écrire vous-même.</p>}
    </div>
  );
}