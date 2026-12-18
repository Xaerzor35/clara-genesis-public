# Composants tiers

C.L.A.R.A Genesis s'appuie sur les composants libres suivants. Chacun garde sa propre licence ; leur texte complet est dans `node_modules/<nom>/LICENSE` après `npm install`.

## Livrés avec l'application

| Composant | Licence |
|---|---|
| electron | MIT |
| react, react-dom | MIT |
| lucide-react | ISC |
| @huggingface/transformers (Whisper, CLIP dans le navigateur) | Apache-2.0 |
| onnxruntime-web (fichiers WASM copiés dans `public/ort/`) | MIT |
| pdfjs-dist | Apache-2.0 |
| @anthropic-ai/sdk | Apache-2.0 |
| docx, exceljs, pptxgenjs, pdf-lib, unpdf | MIT |
| mammoth | BSD-2-Clause |
| jszip | MIT ou GPL-3.0-or-later (utilisé ici sous MIT) |
| imapflow, mailparser | MIT |
| qrcode, selfsigned, @peculiar/x509, @peculiar/asn1-* | MIT |
| systeminformation | MIT |
| electron-updater | MIT |
| @breezystack/lamejs (encodage MP3) | **LGPL-3.0** |
| Montserrat (@fontsource-variable/montserrat) | SIL Open Font License 1.1 |
| Michroma (@fontsource/michroma) | SIL Open Font License 1.1 |

### Note sur lamejs (LGPL-3.0)

`@breezystack/lamejs` est intégré au build de l'interface par Vite. Son code source est disponible sur npm et dans `node_modules/@breezystack/lamejs`. Vous pouvez le remplacer par une autre version en modifiant `package.json`, puis en reconstruisant (`npm run build`).

### Note sur les polices (OFL 1.1)

Montserrat et Michroma sont distribuées sous SIL Open Font License 1.1. Elles peuvent être utilisées, modifiées et redistribuées avec l'application, mais pas vendues seules.

## Outils de développement (non livrés)

vite, @vitejs/plugin-react, eslint et ses extensions, globals, @playwright/test (Apache-2.0), electron-builder, concurrently, cross-env, wait-on : MIT sauf mention contraire.

## Téléchargés par l'utilisateur, après son accord

Ces éléments ne sont pas dans le dépôt. CLARA les télécharge seulement si l'utilisateur l'accepte, et chacun garde sa licence :

- modèles Whisper (reconnaissance vocale, Hugging Face) ;
- voix Piper (chaque voix a sa propre licence, indiquée sur sa fiche) ;
- Chatterbox TTS et PyTorch (environnement Python séparé) ;
- modèle CLIP pour la recherche de photos ;
- [Strata](https://github.com/Niko1221/Strata), moteur d'IA local, installé à part.
