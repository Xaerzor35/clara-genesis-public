// Faux serveur MCP (stdio) pour les tests : un outil « echo » et un outil « boom » en erreur.
/* global process */
let buf = '';
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  buf += d;
  const lines = buf.split('\n');
  buf = lines.pop();
  for (const l of lines) {
    if (!l.trim()) continue;
    const m = JSON.parse(l);
    if (m.method === 'initialize') { process.stderr.write('journal du serveur\n'); send({ id: m.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'echo', version: '1' } } }); }
    else if (m.method === 'tools/list' && !m.params?.cursor) send({ id: m.id, result: { tools: [{ name: 'echo', description: 'Répète', inputSchema: { type: 'object', properties: { texte: { type: 'string' } } } }], nextCursor: 'p2' } });
    else if (m.method === 'tools/list') send({ id: m.id, result: { tools: [{ name: 'boom', inputSchema: { type: 'object' } }] } });
    else if (m.method === 'tools/call' && m.params.name === 'echo') send({ id: m.id, result: { content: [{ type: 'text', text: 'écho : ' + m.params.arguments.texte }] } });
    else if (m.method === 'tools/call') send({ id: m.id, result: { isError: true, content: [{ type: 'text', text: 'raté' }] } });
    else if (m.id != null) send({ id: m.id, error: { code: -32601, message: 'inconnu' } });
  }
});
