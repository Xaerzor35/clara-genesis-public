# Serveur vocal local de CLARA : Chatterbox multilingue (Resemble AI, licence MIT), en français.
# Lancé par l'application (electron/chatterbox.cjs) dans son propre environnement Python.
# N'écoute que sur 127.0.0.1 et exige un jeton : rien n'est accessible depuis le réseau.
#
#   python chatterbox_server.py --port 8799 --token XXX      → serveur
#   python chatterbox_server.py --prefetch                   → télécharge le modèle puis quitte
import argparse
import inspect
import io
import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ap = argparse.ArgumentParser()
ap.add_argument('--port', type=int, default=8799)
ap.add_argument('--token', default='')
ap.add_argument('--prefetch', action='store_true')
ap.add_argument('--cpu', action='store_true')
args = ap.parse_args()

import torch  # noqa: E402
import soundfile as sf  # noqa: E402
from chatterbox.mtl_tts import ChatterboxMultilingualTTS  # noqa: E402

device = 'cuda' if torch.cuda.is_available() and not args.cpu else 'cpu'
print(f'[chatterbox] torch {torch.__version__}, device={device}', flush=True)


def load():
    try:
        return ChatterboxMultilingualTTS.from_pretrained(device=device, t3_model='v3')
    except TypeError:  # versions sans le choix du modèle t3
        return ChatterboxMultilingualTTS.from_pretrained(device=device)


model = load()
print('[chatterbox] modèle prêt', flush=True)
if args.prefetch:
    sys.exit(0)

GEN_PARAMS = set(inspect.signature(model.generate).parameters)
lock = threading.Lock()  # une seule synthèse à la fois sur la carte graphique


def synth(body):
    text = str(body.get('text', '')).strip()[:1200]
    if not text:
        raise ValueError('texte vide')
    kw = {'language_id': body.get('language') or 'fr'}
    ref = body.get('ref')
    if ref and os.path.isfile(ref):
        kw['audio_prompt_path'] = ref
    for k in ('exaggeration', 'cfg_weight', 'temperature'):
        if body.get(k) is not None:
            kw[k] = float(body[k])
    kw = {k: v for k, v in kw.items() if k in GEN_PARAMS}
    with lock, torch.inference_mode():
        wav = model.generate(text, **kw)
    buf = io.BytesIO()
    sf.write(buf, wav.squeeze().detach().cpu().numpy(), model.sr, format='WAV', subtype='PCM_16')
    return buf.getvalue()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):  # silencieux
        pass

    def _auth(self):
        if args.token and self.headers.get('X-Token') != args.token:
            self.send_response(403); self.end_headers(); return False
        return True

    def do_GET(self):
        if not self._auth():
            return
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps({'ok': True, 'device': device, 'sr': model.sr}).encode())

    def do_POST(self):
        if not self._auth():
            return
        try:
            n = int(self.headers.get('Content-Length', 0))
            body = json.loads(self.rfile.read(n) or b'{}')
            data = synth(body)
            self.send_response(200)
            self.send_header('Content-Type', 'audio/wav')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except Exception as e:  # noqa: BLE001
            msg = str(e).encode('utf-8', 'replace')[:2000]
            self.send_response(500)
            self.send_header('Content-Type', 'text/plain; charset=utf-8')
            self.end_headers()
            self.wfile.write(msg)


srv = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
print(f'[chatterbox] écoute sur 127.0.0.1:{args.port}', flush=True)
srv.serve_forever()
