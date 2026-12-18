// Formulaires PDF : lecture des champs (AcroForm) et enregistrement d'une COPIE remplie. L'original n'est jamais modifié.
const fs = require('fs');
const path = require('path');

/** Champs d'un PDF : [{ name, type, options, value }]. */
async function readFields(bytes) {
  const { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList } = require('pdf-lib');
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  return form.getFields().map((f) => {
    const name = f.getName();
    if (f instanceof PDFTextField) return { name, type: 'text', value: f.getText() || '', max: f.getMaxLength() || null };
    if (f instanceof PDFCheckBox) return { name, type: 'checkbox', value: f.isChecked() };
    if (f instanceof PDFDropdown || f instanceof PDFOptionList) return { name, type: 'choice', options: f.getOptions(), value: f.getSelected()[0] || '' };
    if (f instanceof PDFRadioGroup) return { name, type: 'radio', options: f.getOptions(), value: f.getSelected() || '' };
    return { name, type: 'other' };
  }).filter((f) => f.type !== 'other').slice(0, 300);
}

/** Remplit une copie. values : { [nom du champ]: texte | booléen }. */
async function fillPdf(bytes, values) {
  const { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList } = require('pdf-lib');
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  let n = 0;
  for (const f of form.getFields()) {
    if (!(f.getName() in values)) continue;
    const v = values[f.getName()];
    try {
      if (f instanceof PDFTextField) { const s = String(v ?? ''); const max = f.getMaxLength(); f.setText(max ? s.slice(0, max) : s); n++; }
      else if (f instanceof PDFCheckBox) { if (v === true) f.check(); else f.uncheck(); n++; }
      else if ((f instanceof PDFDropdown || f instanceof PDFOptionList) && f.getOptions().includes(v)) { f.select(v); n++; }
      else if (f instanceof PDFRadioGroup && f.getOptions().includes(v)) { f.select(v); n++; }
    } catch { /* champ ignoré */ }
  }
  return { bytes: await doc.save(), filled: n };
}

module.exports = function forms({ ipcMain, dialog, getWin, app, shell }) {
  const opened = new Map(); // jeton → chemin choisi par l'utilisateur
  ipcMain.handle('form:open', async () => {
    const r = await dialog.showOpenDialog(getWin(), { properties: ['openFile'], filters: [{ name: 'Formulaire PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const file = r.filePaths[0];
    if (fs.statSync(file).size > 30 * 1024 * 1024) return { ok: false, error: 'PDF trop volumineux (30 Mo maximum).' };
    try {
      const bytes = fs.readFileSync(file);
      const fields = await readFields(bytes);
      let text = '';
      try { const { extractText, getDocumentProxy } = await import('unpdf'); text = (await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true })).text.slice(0, 12000); } catch { /* texte facultatif */ }
      const token = Math.random().toString(36).slice(2);
      opened.set(token, file);
      return { ok: true, token, name: path.basename(file), fields, text };
    } catch (e) { return { ok: false, error: 'Lecture impossible : ' + e.message }; }
  });
  ipcMain.handle('form:save', async (_e, token, values) => {
    const file = opened.get(token);
    if (!file) return { ok: false, error: 'Rouvrez le formulaire.' };
    const def = path.join(app.getPath('documents'), path.basename(file, '.pdf') + ' - rempli.pdf');
    const r = await dialog.showSaveDialog(getWin(), { defaultPath: def, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return null;
    if (path.resolve(r.filePath) === path.resolve(file)) return { ok: false, error: 'Choisissez un autre nom : l’original n’est jamais écrasé.' };
    const out = await fillPdf(fs.readFileSync(file), values || {});
    fs.writeFileSync(r.filePath, out.bytes);
    shell.showItemInFolder(r.filePath);
    return { ok: true, path: r.filePath, filled: out.filled };
  });
};
module.exports.readFields = readFields;
module.exports.fillPdf = fillPdf;
