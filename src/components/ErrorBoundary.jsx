import { Component } from 'react';
import { AlertTriangle, RotateCcw, FileText, Home } from 'lucide-react';
import { bridge } from '../bridge.js';

// Erreurs globales (scripts, promesses non gérées) → journal local
if (typeof window !== 'undefined' && !window.__claraErrHooks) {
  window.__claraErrHooks = true;
  window.addEventListener('error', (e) => bridge.log.error('interface', `${e.message} @ ${e.filename}:${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => bridge.log.error('interface (promesse)', e.reason?.stack || String(e.reason)));
}

/**
 * Filet de sécurité : si une page plante, on affiche un message et un bouton pour la recharger
 * au lieu d'un écran vide. L'erreur est écrite dans le journal local (Paramètres › Windows).
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    bridge.log.error(`page « ${this.props.name || '?'} »`, `${error?.stack || error}\n${info?.componentStack || ''}`);
  }

  componentDidUpdate(prev) {
    // Changer de page efface l'erreur
    if (prev.name !== this.props.name && this.state.error) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page">
        <div className="crash card">
          <AlertTriangle size={40} />
          <h2>Cette page a rencontré un problème</h2>
          <p className="muted">Vos données ne sont pas touchées. L'incident a été noté dans le journal local.</p>
          <code>{String(this.state.error?.message || this.state.error).slice(0, 240)}</code>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button className="btn" onClick={() => this.setState({ error: null })}><RotateCcw size={15} /> Réessayer</button>
            {this.props.onHome && <button className="btn ghost" onClick={() => { this.setState({ error: null }); this.props.onHome(); }}><Home size={15} /> Accueil</button>}
            <button className="btn ghost" onClick={() => bridge.log.open()}><FileText size={15} /> Voir le journal</button>
          </div>
        </div>
      </div>
    );
  }
}
