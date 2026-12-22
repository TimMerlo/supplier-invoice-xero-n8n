// Real test: uploads the invoices to the live workflow, which uses real Claude and the Xero demo company.
// Usage: node tests/run_real.js 01            (one or more invoice numbers; up to 3 run at the same time)
// Invoices 01 and 06 are approved and create bills in the demo company. 02 needs 01 to be there already.
const fs = require('fs'), path = require('path');
const N8N = process.env.N8N || 'http://localhost:5678', dir = path.join(__dirname, '../sample/invoices');
const plan = { '01': ['Approve', /Bill created/], '02': [null, /Duplicate:/], '03': [null, /Stopped:/], '04': [null, /Stopped:/], '05': [null, /Stopped:/], '06': ['Approve', /Bill created/], '07': ['Reject', /Rejected:/] };
const sleep = ms => new Promise(r => setTimeout(r, ms)), strip = h => h.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
async function page(url, want) { let h = ''; const end = Date.now() + 45000;
  const status = url.replace(/(form-waiting\/\d+)/, '$1/n8n-execution-status'), get = u => fetch(u, { signal: AbortSignal.timeout(5000) }).then(r => r.text()).catch(() => '');
  while (Date.now() < end) { if ((await get(status)).trim() === 'form-waiting') h = await get(url); if (want.test(h)) return h; await sleep(500); } throw new Error('Timeout. Last page: ' + strip(h).slice(0, 300)); }
async function run(no) {
  const file = fs.readdirSync(dir).find(f => f.startsWith(no)), [decision, want] = plan[no], t0 = Date.now(); let h = '';
  try {
    const f = new FormData(); f.append('field-0', new Blob([fs.readFileSync(path.join(dir, file))], { type: file.endsWith('pdf') ? 'application/pdf' : 'image/jpeg' }), file);
    const r = await fetch(N8N + '/form/bill-entry', { method: 'POST', body: f }), body = await r.text(); let url;
    try { url = JSON.parse(body).formWaitingUrl; } catch { throw new Error('Upload failed: ' + r.status + ' ' + strip(body).slice(0, 200)); }
    h = await page(url, /Check and approve|Finished/);
    if (!/Finished/.test(h)) {
      if (!decision) throw new Error('approval page was not expected: ' + strip(h).slice(0, 400));
      const d = new FormData(); d.append('field-1', decision); d.append('field-2', 'Test Person');
      await fetch(url, { method: 'POST', body: d, signal: AbortSignal.timeout(20000) }).catch(() => {});
      h = await page(url, /Finished/);
    } else if (decision) throw new Error('stopped before approval: ' + strip(h).slice(0, 500));
  } catch (e) { h = String(e); }
  const ok = want.test(h) && !/^Error/.test(h);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${file} (${((Date.now() - t0) / 1000).toFixed(1)} s): ${(strip(h).match(/(Bill created|Rejected:|Duplicate:|Stopped:)[^|]{0,260}/) || [strip(h).slice(0, 500)])[0]}`);
  return ok;
}
(async () => { const list = process.argv.slice(2), res = []; await Promise.all([0, 1, 2].map(async () => { while (list.length) res.push(await run(list.shift())); })); process.exit(res.every(Boolean) ? 0 : 1); })();
