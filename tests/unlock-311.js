// v3.11.0: password-protected PDFs keep their text when saved, and batch "Remove password".
// Fixtures in tests/fixtures/unlock (user password 1234, owner password own99; other-pw.pdf uses 9999;
// owneronly-aes256.pdf opens without a password but blocks copying). Remake them with make.py (pikepdf).
// Usage: node tests/unlock-311.js smartpdf.html   (exits 1 on failure)
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const FX = path.join(__dirname, 'fixtures', 'unlock');
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  const pg = await ctx.newPage(), errs = [], R = {};
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto('file://' + path.resolve(process.argv[2] || 'smartpdf.html'));
  await pg.waitForFunction(() => typeof decryptPdf === 'function' && !!document.querySelector('#welcome'));
  await pg.waitForTimeout(600);
  const b64 = f => fs.readFileSync(path.join(FX, f)).toString('base64');
  // text of every page through pdf.js, and whether the file is still encrypted
  await pg.evaluate(() => {
    window.__from = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    window.__text = async (u8, password) => {
      const d = await pdfjsLib.getDocument({ data: u8.slice(), isEvalSupported: false, password }).promise, out = [];
      for (let i = 1; i <= d.numPages; i++) out.push((await (await d.getPage(i)).getTextContent()).items.map(t => t.str).join(' '));
      d.destroy(); return out.join(' | ');
    };
    window.__enc = async u8 => { try { await PDFLib.PDFDocument.load(u8); return false; } catch (e) { return /encrypt/i.test(e.message); } };
  });
  // --- 1. decryptPdf on every kind of encryption, user and owner password, wrong password
  const plainSmall = b64('plain.pdf'), plainChrome = b64('chrome.pdf');
  const cases = [
    ['rc4-40-disable.pdf', plainSmall], ['rc4-128-generate.pdf', plainSmall], ['aes128-disable.pdf', plainSmall], ['aes128-nometa-generate.pdf', plainSmall],
    ['aes256-disable.pdf', plainSmall], ['aes256-generate.pdf', plainSmall], ['chrome-aes256.pdf', plainChrome], ['chrome-rc4.pdf', plainChrome]
  ];
  for (const [f, ref] of cases) {
    R['decrypt ' + f] = await pg.evaluate(async ([enc, ref]) => {
      const want = await __text(__from(ref)), o = {};
      for (const pw of ['1234', 'own99']) {
        const out = await decryptPdf(__from(enc), pw);
        o[pw] = !!out && !out.plain && !(await __enc(out)) && (await __text(out)) === want;
        if (o[pw]) {   // links and the document title survive
          const d = await PDFLib.PDFDocument.load(out);
          o[pw + 'links'] = d.getPages().some(p => { const a = p.node.Annots(); return a && a.size() > 0; });
        }
      }
      o.wrong = (await decryptPdf(__from(enc), 'nope')) === null;
      return Object.values(o).every(Boolean) || JSON.stringify(o);
    }, [b64(f), ref]);
  }
  R.ownerOnlyEmpty = await pg.evaluate(async e => { const o = await decryptPdf(__from(e), ''); return !!o && !o.plain && !(await __enc(o)); }, b64('owneronly-aes256.pdf'));
  R.plainIsPlain = await pg.evaluate(async e => !!(await decryptPdf(__from(e), 'x')).plain, plainSmall);
  R.ownEncryptRoundTrip = await pg.evaluate(async e => {
    const locked = await encryptPdf(__from(e), 'abc', { print: true, copy: true, modify: true });
    const out = await decryptPdf(locked, 'abc');
    return !!out && !out.plain && (await __text(out)) === (await __text(__from(e)));
  }, plainChrome);

  // --- 2. Open with the password through the real Open button, then Save as (Ctrl+Shift+S): text kept, no password
  const fc = pg.waitForEvent('filechooser');
  await pg.click('#dnOpen').catch(async () => { await pg.evaluate(() => $('#fOpen').click()); });
  await (await fc).setFiles(path.join(FX, 'chrome-aes256.pdf'));
  await pg.waitForSelector('#mPwd:not([hidden])');
  await pg.fill('#pwIn', '1234'); await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => S.pages.length > 0 && $('#busy').hidden);
  R.openUnlocked = await pg.evaluate(() => S.docs[0].unlocked === true && S.docs[0].enc === false);
  R.openToast = await pg.evaluate(() => [...document.querySelectorAll('.toast, #toast')].some(t => /\u5bc6\u7801|password/i.test(t.textContent)));
  const dl = pg.waitForEvent('download');
  await pg.keyboard.press('Control+Shift+S');
  const saved = path.join(require('os').tmpdir(), 'unlock-311-saved.pdf');
  await (await dl).saveAs(saved);
  R.savedKeepsText = await pg.evaluate(async ([s, ref]) => {
    const u = __from(s);
    if (await __enc(u)) return 'still encrypted';
    const t = await __text(u), want = await __text(__from(ref));
    const d = await PDFLib.PDFDocument.load(u);
    const hasFont = d.getPages().every(p => { const r = p.node.Resources(); return r && r.lookup(PDFLib.PDFName.of('Font')); });
    return (t === want && /Transaction History/.test(t) && hasFont) || JSON.stringify({ t, want, hasFont });
  }, [fs.readFileSync(saved).toString('base64'), plainChrome]);

  // --- 3. Batch: home page card → pick files → one password → zip with the unlocked ones
  await pg.evaluate(() => openBatchAs('unlock'));
  R.batchPwShown = await pg.evaluate(() => !$('#mBatch').hidden && !$('#btPwOpts').hidden && $('input[name="bt"]:checked').value === 'unlock');
  await pg.setInputFiles('#fBatch', ['aes128-disable.pdf', 'aes256-generate.pdf', 'rc4-40-disable.pdf', 'owneronly-aes256.pdf', 'other-pw.pdf', 'plain.pdf'].map(f => path.join(FX, f)));
  await pg.waitForFunction(() => BT.files.length === 6);
  await pg.fill('#btPw', '1234');
  const dz = pg.waitForEvent('download');
  await pg.click('#btGo');
  const zipPath = path.join(require('os').tmpdir(), 'unlock-311.zip');
  await (await dz).saveAs(zipPath);
  await pg.waitForTimeout(400);
  R.batchZip = await pg.evaluate(async ([z, ref]) => {
    const zip = await JSZip.loadAsync(__from(z)), names = Object.keys(zip.files).sort(), want = await __text(__from(ref)), bad = [];
    for (const n of names) { const u = await zip.file(n).async('uint8array'); if ((await __enc(u)) || (await __text(u)) !== want) bad.push(n); }
    return (names.length === 4 && !bad.length && names.every(n => /-(无密码|unlocked)\.pdf$/.test(n))) || JSON.stringify({ names, bad });
  }, [fs.readFileSync(zipPath).toString('base64'), plainSmall]);
  R.batchReportsWrong = await pg.evaluate(() => [...document.querySelectorAll('.toast, #toast')].some(t => /other-pw\.pdf/.test(t.textContent)));

  await b.close();
  R.noPageErrors = errs.length === 0 || errs.join('\n');
  let ok = true;
  for (const [k, v] of Object.entries(R)) { const pass = v === true; ok = ok && pass; console.log((pass ? 'PASS ' : 'FAIL ') + k + (pass ? '' : ' → ' + v)); }
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
