// Copie le moteur ONNX Runtime (WASM) utilisé par la reconnaissance vocale dans public/ort/.
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'node_modules', '@huggingface', 'transformers', 'dist');
const dst = path.join(__dirname, '..', 'public', 'ort');
fs.mkdirSync(dst, { recursive: true });
for (const f of fs.readdirSync(src).filter((n) => /^ort-wasm-simd-threaded\.jsep\.(mjs|wasm)$/.test(n))) {
  const to = path.join(dst, f);
  if (!fs.existsSync(to) || fs.statSync(to).size !== fs.statSync(path.join(src, f)).size) fs.copyFileSync(path.join(src, f), to);
}
