import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import QuickApp from './components/QuickApp.jsx';
import DictatePill from './components/DictatePill.jsx';
import Bubble from './components/Bubble.jsx';
import Captions from './components/Captions.jsx';
import { IconDefs } from './components/ui.jsx';
import DatePopup from './components/DatePopup.jsx';
import './fonts.css';
import './styles.css';

// Même page pour toutes les fenêtres : #quick = question rapide, #dictate = pastille de dictée.
const Root = location.hash === '#quick' ? QuickApp : location.hash === '#dictate' ? DictatePill : location.hash === '#bubble' ? Bubble : location.hash === '#captions' ? Captions : App;
createRoot(document.getElementById('root')).render(<><IconDefs /><Root /><DatePopup /></>);
