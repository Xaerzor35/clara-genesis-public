// Publie la version courante sur GitHub (« releases ») : installateur, latest.yml (mises à jour) et notes du changelog.
// Usage : npm run release            (dépôt = remote « origin », jeton = session `gh auth login`)
//         npm run release -- --dry   (vérifie seulement, ne publie rien)
// Rien n'est publié si le dépôt local n'est pas propre ou pas poussé, ou si la version existe déjà.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DRY = process.argv.includes('--dry');
const GH = process.platform === 'win32' && fs.existsSync('C:\\Program Files\\GitHub CLI\\gh.exe') ? 'C:\\Program Files\\GitHub CLI\\gh.exe' : 'gh';
const GIT = process.platform === 'win32' && fs.existsSync('C:\\Program Files\\Git\\cmd\\git.exe') ? 'C:\\Program Files\\Git\\cmd\\git.exe' : 'git';
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', ...opts });
const fail = (msg) => { console.error(`✗ ${msg}`); process.exit(1); };

const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const tag = `v${version}`;

// 1. Dépôt propre, branche main, tout est poussé
if (run(GIT, ['status', '--porcelain']).trim()) fail('Des modifications ne sont pas validées (git commit).');
if (run(GIT, ['rev-parse', '--abbrev-ref', 'HEAD']).trim() !== 'main') fail('Publiez depuis la branche main.');
run(GIT, ['fetch', '-q', 'origin', 'main']);
if (run(GIT, ['rev-parse', 'HEAD']).trim() !== run(GIT, ['rev-parse', 'origin/main']).trim()) fail('La branche main n’est pas à jour sur GitHub (git push).');

// 2. Dépôt GitHub et jeton de la session gh (jamais affiché)
let repo;
try { repo = JSON.parse(run(GH, ['repo', 'view', '--json', 'owner,name'])); } catch { fail('GitHub CLI non connecté : lancez « gh auth login ».'); }
const token = run(GH, ['auth', 'token']).trim();
if (!token) fail('Aucun jeton GitHub : lancez « gh auth login ».');

// 3. Version pas encore publiée
let exists = true;
try { run(GH, ['release', 'view', tag, '--json', 'tagName'], { stdio: 'pipe' }); } catch { exists = false; }
if (exists) fail(`La version ${tag} est déjà publiée. Augmentez la version dans package.json et src/changelog.js.`);

// 4. Notes de version depuis src/changelog.js (même texte que « Quoi de neuf »)
const src = fs.readFileSync(path.join(ROOT, 'src', 'changelog.js'), 'utf8');
const block = src.split(/\n\s*\{\s*\n/).find((b) => b.includes(`version: '${version}'`));
if (!block) fail(`Aucune entrée ${version} dans src/changelog.js.`);
const title = (/title:\s*'([^']*)'/.exec(block) || [])[1] || tag;
const items = [...block.matchAll(/^\s*(['"])(.*)\1,\s*$/gm)].map((m) => `- ${m[2].replace(/\\(['"])/g, '$1')}`);
const notes = `## ${title}\n\n${items.join('\n')}\n`;

console.log(`→ ${repo.owner.login}/${repo.name} ${tag} : ${title} (${items.length} nouveautés)`);
if (DRY) { console.log(notes); console.log('✓ Vérifications passées (--dry : rien publié).'); process.exit(0); }

// 5. Construction + envoi (electron-builder crée la release avec l'installateur et latest.yml)
const env = { ...process.env, GH_TOKEN: token };
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], { stdio: 'inherit', env, shell: process.platform === 'win32' });
run(npx, ['electron-builder', '--win', '--publish', 'always',
  '-c.publish.provider=github', `-c.publish.owner=${repo.owner.login}`, `-c.publish.repo=${repo.name}`, '-c.publish.releaseType=release'],
{ stdio: 'inherit', env, shell: process.platform === 'win32' });

// 6. Titre et notes de la release
const notesFile = path.join(ROOT, 'release', 'notes.md');
fs.writeFileSync(notesFile, notes);
run(GH, ['release', 'edit', tag, '--title', `CLARA Genesis ${version} — ${title}`, '--notes-file', notesFile], { env });
console.log(`✓ Publiée : https://github.com/${repo.owner.login}/${repo.name}/releases/tag/${tag}`);
