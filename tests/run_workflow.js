// Whole-workflow test: uploads the invoices to a TEST copy of the workflow that uses tests/mock_server.js.
// Usage: node tests/run_workflow.js http://localhost:5679 http://localhost:5690
const fs = require('fs'), path = require('path');
const [, , N8N, MOCK] = process.argv, dir = path.join(__dirname, '../sample/invoices');
const sleep = ms => new Promise(r => setTimeout(r, ms)), strip = h => h.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
async function page(url, want) { let h = ''; // ask for the status first: opening the page while the workflow is running makes n8n hold the request
  const status = url.replace(/(form-waiting\/\d+)/, '$1/n8n-execution-status'), get = u => fetch(u, { signal: AbortSignal.timeout(3000) }).then(r => r.text()).catch(() => '');
  for (let i = 0; i < 30; i++) { if ((await get(status)).trim() === 'form-waiting') h = await get(url); if (want.test(h)) return h; await sleep(500); } throw new Error('Timeout. Last page: ' + strip(h).slice(0, 300)); }
async function run(file, decision) {
  const f = new FormData(); f.append('field-0', new Blob([fs.readFileSync(path.join(dir, file))], { type: file.endsWith('pdf') ? 'application/pdf' : 'image/jpeg' }), file);
  const r = await fetch(N8N + '/form/bill-entry', { method: 'POST', body: f }).then(r => r.json()), url = r.formWaitingUrl;
  const first = await page(url, /Check and approve|Finished/);
  if (/Finished/.test(first)) return first;
  if (process.env.SHOW) fs.writeFileSync(process.env.SHOW, first);
  if (!decision) throw new Error('approval page was not expected');
  const d = new FormData(); d.append('field-1', decision); d.append('field-2', 'Test Person');
  await fetch(url, { method: 'POST', body: d, signal: AbortSignal.timeout(10000) }).catch(() => {});
  return page(url, /Finished/);
}
(async () => {
  let failed = 0; const count = async () => (await fetch(MOCK + '/bills').then(r => r.json())).length, mode = m => fetch(MOCK + '/mode?set=' + m);
  const t = async (name, file, decision, want, newBills, m = 'ok') => {
    await mode(m); const before = await count(); let h = ''; try { h = await run(file, decision); } catch (e) { h = String(e); }
    const added = await count() - before, ok = want.test(h) && added === newBills; if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${(strip(h).match(/(Bill created|Rejected:|Duplicate:|Stopped:|Xero refused|Please check Xero)[^|]{0,160}/) || [strip(h).slice(0, 250)])[0]} [new bills: ${added}]`); await mode('ok');
  };
  await t('Xero down', '01_correct.pdf', null, /Stopped:/, 0, 'down');
  await t('Xero refuses', '01_correct.pdf', 'Approve', /Xero refused/, 0, 'refuse');
  await t('01 correct', '01_correct.pdf', 'Approve', /Bill created/, 1);
  await t('02 duplicate', '02_duplicate.pdf', null, /Duplicate:/, 0);
  await t('03 wrong total', '03_wrong_total.pdf', null, /Stopped:/, 0);
  await t('04 missing number', '04_missing_number.pdf', null, /Stopped:/, 0);
  await t('05 unknown supplier', '05_unknown_supplier.pdf', null, /Stopped:/, 0);
  await t('06 photo, first answer lost', '06_photo.jpg', 'Approve', /Bill created/, 1, 'lost');
  await t('07 rejected', '07_rejected.pdf', 'Reject', /Rejected:/, 0);
  console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})();
