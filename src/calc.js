// Calculatrice sûre pour CLARA : analyse l'expression, n'exécute jamais de code (pur, testable).
// Nombres « 1 250,5 », opérateurs + - × ÷ ^ %, parenthèses, constantes pi et e, fonctions ci-dessous.

const FNS = {
  racine: Math.sqrt, sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, plancher: Math.floor, floor: Math.floor, plafond: Math.ceil, ceil: Math.ceil,
  min: Math.min, max: Math.max, somme: (...l) => l.reduce((a, b) => a + b, 0), moyenne: (...l) => l.reduce((a, b) => a + b, 0) / l.length,
  arrondi: (x, n = 0) => Math.round(x * 10 ** n) / 10 ** n, round: (x, n = 0) => Math.round(x * 10 ** n) / 10 ** n,
  mod: (a, b) => a % b,
  // capital, taux annuel en %, nombre de mois
  mensualite: (c, t, n) => { const i = t / 1200; return i ? (c * i) / (1 - (1 + i) ** -n) : c / n; },
  // capital, taux annuel en %, années (intérêts composés)
  interets: (c, t, n) => c * (1 + t / 100) ** n,
};
const CONST = { pi: Math.PI, e: Math.E };

function tokenize(src) {
  let s = String(src || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[×∙·]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/\*\*/g, '^').replace(/√/g, 'racine').replace(/[€$£]/g, '')
    .replace(/(\d)[\s_](?=\d{3}(\D|$))/g, '$1').replace(/=\s*\??\s*$/, '').trim();
  if (s.length > 500) throw new Error('expression trop longue');
  const out = []; let depth = 0; const fnDepth = [];
  while (s) {
    let m;
    const inFn = fnDepth.length && fnDepth[fnDepth.length - 1] === depth;
    if ((m = /^\s+/.exec(s))) { /* espace */ }
    // Dans une fonction la virgule sépare les valeurs ; ailleurs elle marque les décimales
    else if ((m = (inFn ? /^(\d+(\.\d+)?|\.\d+)(e[+-]?\d+)?/ : /^(\d+([.,]\d+)?|[.,]\d+)(e[+-]?\d+)?/).exec(s))) out.push({ n: Number(m[0].replace(',', '.')) });
    else if ((m = /^[a-z]+/.exec(s))) {
      if (m[0] === 'x' && out.length) out.push({ o: '*' }); // « 12 x 3 »
      else if (m[0] === 'de') out.push({ o: '*' }); // « 17 % de 1250 »
      else if (Object.hasOwn(FNS, m[0])) { out.push({ f: m[0] }); if (/^[a-z]+\s*\(/.test(s)) fnDepth.push(depth + 1); }
      else if (Object.hasOwn(CONST, m[0])) out.push({ n: CONST[m[0]] });
      else throw new Error(`« ${m[0]} » inconnu`);
    } else if ((m = /^[-+*/^%();,]/.exec(s))) {
      if (m[0] === '(') depth++;
      if (m[0] === ')') { if (fnDepth[fnDepth.length - 1] === depth) fnDepth.pop(); depth--; }
      out.push({ o: m[0] === ';' ? ',' : m[0] });
    } else throw new Error(`caractère « ${s[0]} » inattendu`);
    s = s.slice(m[0].length);
  }
  return out;
}

/** Évalue une expression. Lève une erreur claire si elle est mal écrite. « 250 + 20 % » = 300, comme sur une calculatrice. */
export function calculate(expr) {
  const t = tokenize(expr); let i = 0;
  const is = (o) => t[i]?.o === o;
  const eat = (o) => { if (!is(o)) throw new Error(`« ${o} » attendu`); i++; };
  // Le « % » est un pourcentage, sauf suivi d'une valeur (« 17 % de », « 17 % * » restent des pourcentages)
  const atom = () => {
    const k = t[i++];
    if (!k) throw new Error('expression incomplète');
    if (k.n !== undefined) return k.n;
    if (k.f) { eat('('); const args = []; if (!is(')')) { args.push(sum()); while (is(',')) { i++; args.push(sum()); } } eat(')'); return FNS[k.f](...args); }
    if (k.o === '(') { const v = sum(); eat(')'); return v; }
    throw new Error(`« ${k.o} » mal placé`);
  };
  const power = () => { const b = atom(); if (is('^')) { i++; return b ** unary(); } return b; };
  const unary = () => { if (is('-')) { i++; return -unary(); } if (is('+')) { i++; return unary(); } return power(); };
  let pct = false;
  const post = () => { let v = unary(); pct = false; while (is('%')) { i++; v /= 100; pct = true; } return v; };
  const prod = () => { let v = post(); while (is('*') || is('/')) { const o = t[i++].o; const b = post(); v = o === '*' ? v * b : v / b; pct = false; } return v; };
  const sum = () => { let v = prod(); while (is('+') || is('-')) { const o = t[i++].o; let b = prod(); if (pct) b *= v; pct = false; v = o === '+' ? v + b : v - b; } return v; };
  const r = sum();
  if (i < t.length) throw new Error('expression mal écrite');
  if (!Number.isFinite(r)) throw new Error('résultat impossible (division par zéro ?)');
  return Math.round(r * 1e10) / 1e10;
}
