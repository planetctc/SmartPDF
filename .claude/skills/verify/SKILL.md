---
name: verify
description: How to run smartpdf.html in a headless browser and drive changed features through the real UI.
---
# Verify smartPDF changes

smartPDF is one file, `smartpdf.html`. The web build is what you can drive here; desktop-only paths (`DESK.on`: Neutralino, PowerShell, `%APPDATA%`) can't run on Linux.

## Launch
- Serve it, don't use file://: `python3 -m http.server 8765 --bind 127.0.0.1` from a copy's folder, open `http://127.0.0.1:8765/smartpdf.html`.
- Playwright from the global install (`require('playwright')`), viewport 1400x900. The UI follows the browser locale, so headless Chromium shows **English** labels (search the Ctrl+K palette in English).
- Open files through the real Open button: add `ctx.addInitScript(() => { window.showOpenFilePicker = undefined; })` so `pickOpen` falls back to `#fOpen` and Playwright's `filechooser` event fires.
- Make fixture PDFs inside the page with the bundled `PDFLib`, return base64, write to disk, then open them with the button.

## Gotchas
- OCR (web) loads tesseract.js from cdn.jsdelivr.net, which the sandbox blocks. `npm pack tesseract.js@5.1.1 tesseract.js-core@5.1.1 @tesseract.js-data/eng@1.0.0 @tesseract.js-data/chi_sim@1.0.0`, untar, and `ctx.route('https://cdn.jsdelivr.net/npm/**')` to the files. Language data is requested WITHOUT a version: `@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz`.
- Crash recovery (web): use `launchPersistentContext` on a temp profile, edit, wait for the 60 s autosave, `pkill -9` Chromium, relaunch with `page.clock.setFixedTime(now + 5 min)` before `goto` (web treats autosaves older than 3 min as orphaned).
- Toasts sit over the bottom of the screen and can intercept clicks there.
