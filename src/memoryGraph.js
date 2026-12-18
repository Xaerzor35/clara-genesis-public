// Carte de la mémoire : proches, contacts, projets, objectifs, documents, notes et souvenirs reliés entre eux.
// Les liens viennent des données (tâche → projet, étape → objectif) ou d'un nom cité dans un texte. Logique pure, testée.

export const NODE_TYPES = {
  person: { label: 'Personne', r: 16 },
  project: { label: 'Projet', r: 16 },
  goal: { label: 'Objectif', r: 14 },
  doc: { label: 'Document', r: 12 },
  note: { label: 'Note', r: 11 },
  memory: { label: 'Souvenir', r: 9 },
};

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** Le nom apparaît-il comme mot entier dans le texte ? (au moins 3 lettres) */
export function mentions(text, name) {
  const n = norm(name).trim();
  if (n.length < 3) return false;
  const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(norm(text));
}

/** Nœuds et liens à partir des données de l'application. */
export function buildGraph({ family = {}, contacts = [], projects = [], goals = [], knowledge = [], notes = [], memories = [], tasks = [] } = {}, { maxMemories = 80, maxNotes = 40 } = {}) {
  const nodes = []; const edges = []; const seen = new Set();
  const add = (n) => { if (!seen.has(n.id)) { seen.add(n.id); nodes.push(n); } };
  const people = [];
  for (const m of family.members || []) { const n = { id: 'f_' + (m.id || m.name), type: 'person', label: m.name, sub: m.relation || 'proche', ref: { coll: 'family', id: m.id } }; add(n); people.push(n); }
  for (const c of contacts) {
    if (people.some((p) => norm(p.label) === norm(c.name))) continue;
    const n = { id: 'c_' + c.id, type: 'person', label: c.name, sub: c.org || 'contact', ref: { coll: 'contacts', id: c.id } }; add(n); people.push(n);
  }
  for (const p of projects) add({ id: 'p_' + p.id, type: 'project', label: p.name, sub: p.status || '', ref: { coll: 'projects', id: p.id } });
  for (const g of goals) add({ id: 'g_' + g.id, type: 'goal', label: g.title, sub: g.status || '', ref: { coll: 'goals', id: g.id } });
  for (const d of knowledge) add({ id: 'd_' + d.id, type: 'doc', label: d.title, sub: d.source || '', text: (d.chunks || []).slice(0, 3).map((c) => c.text || c).join(' ').slice(0, 3000), ref: { coll: 'knowledge', id: d.id } });
  for (const n of notes.slice(0, maxNotes)) add({ id: 'n_' + n.id, type: 'note', label: n.title || 'Note', text: n.body || '', ref: { coll: 'notes', id: n.id } });
  for (const m of memories.filter((x) => !x.pending).slice(0, maxMemories)) add({ id: 'm_' + m.id, type: 'memory', label: m.text.length > 42 ? m.text.slice(0, 40) + '…' : m.text, text: m.text, ref: { coll: 'memories', id: m.id } });

  const link = (a, b, why) => { if (a !== b && !edges.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a))) edges.push({ a, b, why }); };
  // Liens structurels : tâches d'un projet ↔ objectif, via le projet ou l'objectif de la tâche
  for (const t of tasks) if (t.projectId && t.goalId) link('p_' + t.projectId, 'g_' + t.goalId, 'tâche commune');
  // Liens par mention : un nom de personne, de projet ou d'objectif cité dans un texte
  const named = nodes.filter((n) => ['person', 'project', 'goal'].includes(n.type));
  for (const n of nodes) {
    const text = `${n.type === 'memory' ? '' : n.label} ${n.text || ''} ${n.sub || ''}`;
    for (const t of named) if (t.id !== n.id && mentions(text, t.label)) link(n.id, t.id, 'mentionné');
  }
  return { nodes: nodes.filter((n) => n.type !== 'memory' || edges.some((e) => e.a === n.id || e.b === n.id) || nodes.length < 60), edges: edges.filter((e) => seen.has(e.a) && seen.has(e.b)) };
}

/** Disposition par forces (déterministe) : positions dans [0, w] × [0, h]. */
export function layout(graph, { w = 900, h = 600, iterations = 220 } = {}) {
  const N = graph.nodes.length;
  const pos = new Map();
  graph.nodes.forEach((n, i) => {
    const a = (i / Math.max(1, N)) * Math.PI * 2; const r = Math.min(w, h) * (0.25 + 0.2 * ((i * 7) % 5) / 5);
    pos.set(n.id, { x: w / 2 + Math.cos(a) * r, y: h / 2 + Math.sin(a) * r, vx: 0, vy: 0 });
  });
  const k = Math.sqrt((w * h) / Math.max(1, N)) * 0.6;
  for (let it = 0; it < iterations; it++) {
    const t = 1 - it / iterations;
    for (const a of graph.nodes) {
      const p = pos.get(a.id);
      for (const b of graph.nodes) {
        if (a === b) continue;
        const q = pos.get(b.id); const dx = p.x - q.x; const dy = p.y - q.y; const d2 = dx * dx + dy * dy + 0.01;
        const f = (k * k) / d2; p.vx += dx * f * 0.02; p.vy += dy * f * 0.02;
      }
    }
    for (const e of graph.edges) {
      const p = pos.get(e.a); const q = pos.get(e.b); const dx = q.x - p.x; const dy = q.y - p.y; const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (d - k) * 0.04; p.vx += (dx / d) * f; p.vy += (dy / d) * f; q.vx -= (dx / d) * f; q.vy -= (dy / d) * f;
    }
    for (const n of graph.nodes) {
      const p = pos.get(n.id);
      p.vx += (w / 2 - p.x) * 0.004; p.vy += (h / 2 - p.y) * 0.004;
      const sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy) || 1; const max = 12 * t + 0.5;
      p.x += (p.vx / sp) * Math.min(sp, max); p.y += (p.vy / sp) * Math.min(sp, max);
      p.x = Math.max(30, Math.min(w - 30, p.x)); p.y = Math.max(30, Math.min(h - 30, p.y));
      p.vx *= 0.5; p.vy *= 0.5;
    }
  }
  return Object.fromEntries([...pos].map(([id, p]) => [id, { x: Math.round(p.x), y: Math.round(p.y) }]));
}

/** Voisins d'un nœud. */
export const neighbors = (graph, id) => graph.edges.filter((e) => e.a === id || e.b === id).map((e) => graph.nodes.find((n) => n.id === (e.a === id ? e.b : e.a))).filter(Boolean);
