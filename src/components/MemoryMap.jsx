import { useMemo, useRef, useState } from 'react';
import { Network, Trash2, Save, ZoomIn, ZoomOut, Maximize } from 'lucide-react';
import { buildGraph, layout, neighbors, NODE_TYPES } from '../memoryGraph.js';

const W = 1000; const H = 640;
const FILTERS = ['person', 'project', 'goal', 'doc', 'note', 'memory'];

/** Carte de la mémoire : vue en graphe de ce que CLARA sait, cliquable pour corriger. */
export default function MemoryMap({ data }) {
  const [hide, setHide] = useState({});
  const [sel, setSel] = useState(null);
  const [edit, setEdit] = useState('');
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const drag = useRef(null);
  const graph = useMemo(() => {
    const g = buildGraph({ family: data.family, contacts: data.contacts, projects: data.projects, goals: data.goals, knowledge: data.knowledge, notes: data.notes, memories: data.memories, tasks: data.tasks });
    const nodes = g.nodes.filter((n) => !hide[n.type]);
    const ids = new Set(nodes.map((n) => n.id));
    return { nodes, edges: g.edges.filter((e) => ids.has(e.a) && ids.has(e.b)) };
  }, [data.family, data.contacts, data.projects, data.goals, data.knowledge, data.notes, data.memories, data.tasks, hide]);
  const pos = useMemo(() => layout(graph, { w: W, h: H }), [graph]);
  const node = graph.nodes.find((n) => n.id === sel);
  const near = node ? neighbors(graph, node.id) : [];
  const nearIds = new Set(near.map((n) => n.id));
  const pick = (n) => { setSel(n?.id || null); setEdit(n?.type === 'memory' ? n.text : ''); };

  const saveMemory = () => {
    const id = node.ref.id; const text = edit.trim();
    if (text.length < 4) return;
    data.setMemories((l) => l.map((m) => (m.id === id ? { ...m, text } : m)));
    data.log?.(`Mémoire corrigée : ${text.slice(0, 60)}`);
  };
  const delMemory = () => { data.removeWithUndo(data.setMemories, (m) => m.id === node.ref.id, 'Souvenir oublié'); setSel(null); };
  const onWheel = (e) => setView((v) => ({ ...v, k: Math.max(0.4, Math.min(3, v.k * (e.deltaY < 0 ? 1.1 : 0.9))) }));

  return (
    <section className="card mem-map">
      <div className="card-head"><Network size={18} className="ic" /><h3>Carte de la mémoire</h3>
        <span className="muted" style={{ marginLeft: 'auto', fontSize: 12.5 }}>{graph.nodes.length} éléments · {graph.edges.length} liens</span></div>
      <div className="mm-bar">
        {FILTERS.map((t) => <button key={t} className={'pill mm-f ' + t + (hide[t] ? '' : ' ok')} onClick={() => setHide({ ...hide, [t]: !hide[t] })}>{NODE_TYPES[t].label}s</button>)}
        <span style={{ flex: 1 }} />
        <button className="icon-btn" title="Zoom +" onClick={() => setView((v) => ({ ...v, k: Math.min(3, v.k * 1.2) }))}><ZoomIn size={15} /></button>
        <button className="icon-btn" title="Zoom −" onClick={() => setView((v) => ({ ...v, k: Math.max(0.4, v.k / 1.2) }))}><ZoomOut size={15} /></button>
        <button className="icon-btn" title="Recentrer" onClick={() => setView({ k: 1, x: 0, y: 0 })}><Maximize size={15} /></button>
      </div>
      <div className="mm-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} className="mm-svg" onWheel={onWheel}
          onMouseDown={(e) => { if (e.target.tagName === 'svg') drag.current = { x: e.clientX, y: e.clientY, v: view }; }}
          onMouseMove={(e) => { const d = drag.current; if (d) setView({ ...d.v, x: d.v.x + (e.clientX - d.x) / d.v.k, y: d.v.y + (e.clientY - d.y) / d.v.k }); }}
          onMouseUp={() => { drag.current = null; }} onMouseLeave={() => { drag.current = null; }}
          onClick={(e) => { if (e.target.tagName === 'svg') pick(null); }} role="img" aria-label="Carte de la mémoire">
          <g transform={`translate(${W / 2} ${H / 2}) scale(${view.k}) translate(${-W / 2 + view.x} ${-H / 2 + view.y})`}>
            {graph.edges.map((e, i) => {
              const a = pos[e.a]; const b = pos[e.b];
              const on = sel && (e.a === sel || e.b === sel);
              return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={'mm-edge' + (on ? ' on' : sel ? ' dim' : '')} />;
            })}
            {graph.nodes.map((n) => {
              const p = pos[n.id]; const r = NODE_TYPES[n.type].r;
              const dim = sel && n.id !== sel && !nearIds.has(n.id);
              return (
                <g key={n.id} transform={`translate(${p.x} ${p.y})`} className={`mm-node ${n.type}${n.id === sel ? ' sel' : ''}${dim ? ' dim' : ''}`} onClick={(e) => { e.stopPropagation(); pick(n); }} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && pick(n)}>
                  <circle r={r} />
                  <text y={r + 13} textAnchor="middle">{n.label.length > 24 ? n.label.slice(0, 23) + '…' : n.label}</text>
                  <title>{`${NODE_TYPES[n.type].label} : ${n.text || n.label}`}</title>
                </g>
              );
            })}
          </g>
        </svg>
        {node && (
          <aside className="mm-side">
            <span className={'chip mm-f ' + node.type}>{NODE_TYPES[node.type].label}</span>
            <h4>{node.type === 'memory' ? 'Souvenir' : node.label}</h4>
            {node.sub && <small className="muted">{node.sub}</small>}
            {node.type === 'memory' && (
              <>
                <textarea className="field" rows={4} value={edit} onChange={(e) => setEdit(e.target.value)} aria-label="Texte du souvenir" />
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="pill" onClick={saveMemory} disabled={edit.trim() === node.text}><Save size={12} /> Corriger</button>
                  <button className="pill" onClick={delMemory}><Trash2 size={12} /> Oublier</button>
                </div>
              </>
            )}
            <b style={{ fontSize: 12.5, marginTop: 6 }}>Lié à ({near.length})</b>
            <div className="mm-near">{near.map((n) => <button key={n.id} className={'pill mm-f ' + n.type} onClick={() => pick(n)}>{n.label}</button>)}{!near.length && <small className="muted">Aucun lien trouvé.</small>}</div>
          </aside>
        )}
      </div>
      <p className="muted" style={{ fontSize: 11.5, margin: '6px 0 0' }}>Les liens viennent d’un nom cité (un souvenir qui parle de « Julie », une note sur un projet) ou des tâches communes. Molette pour zoomer, glisser le fond pour déplacer.</p>
    </section>
  );
}
