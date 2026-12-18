import { useState } from 'react';
import { PenTool, Headphones, Languages, Presentation, Feather } from 'lucide-react';
import { PageTitle, Tabs } from '../components/ui.jsx';
import WritingStudio from '../components/WritingStudio.jsx';
import AudioBook from '../components/AudioBook.jsx';
import DocTranslate from '../components/DocTranslate.jsx';
import SlideMaker from '../components/SlideMaker.jsx';

/** Atelier : écriture, livres audio, traduction de documents, diaporamas. Tout est fait sur ce PC. */
export default function Studio({ data, settings }) {
  const [tab, setTab] = useState('write');
  return (
    <div className="page">
      <PageTitle icon={Feather} title="Atelier" sub="Écrire un livre, en faire un livre audio, traduire un document, préparer un diaporama — sans rien envoyer en ligne." />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'write', label: 'Écriture', icon: PenTool, count: (data.writings || []).length || undefined },
        { id: 'audio', label: 'Livre audio', icon: Headphones },
        { id: 'translate', label: 'Traduction', icon: Languages },
        { id: 'slides', label: 'Diaporama', icon: Presentation },
      ]} />
      {tab === 'write' && <WritingStudio data={data} settings={settings} />}
      {tab === 'audio' && <AudioBook settings={settings} />}
      {tab === 'translate' && <DocTranslate settings={settings} />}
      {tab === 'slides' && <SlideMaker data={data} settings={settings} />}
    </div>
  );
}
