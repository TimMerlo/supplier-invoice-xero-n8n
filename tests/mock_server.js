// Stand-in for Claude and Xero, for testing the whole workflow without any account. Usage: node tests/mock_server.js [port]
const http = require('http'), fs = require('fs'), path = require('path');
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'cases.json'), 'utf8'));
const dir = path.join(__dirname, '../sample/invoices'), files = Object.fromEntries(fs.readdirSync(dir).filter(f => !f.startsWith('.')).map(f => [fs.readFileSync(path.join(dir, f)).toString('base64'), f.replace(/\.\w+$/, '')]));
const contacts = [{ ContactID: '41', Name: 'ABC Furniture' }, { ContactID: '46', Name: 'Bayside Wholesale' }];
const bills = [], seen = new Map(); let mode = 'ok';   // mode: ok | down (every Xero call fails) | refuse (create fails) | lost (bill saved, answer lost once)
http.createServer((req, res) => {
  let body = ''; req.on('data', d => body += d).on('end', () => {
    const u = new URL(req.url, 'http://x'), send = (c, o) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (u.pathname === '/mode') { mode = u.searchParams.get('set'); return send(200, { mode }); }
    if (u.pathname === '/bills') return send(200, bills);
    if (u.pathname === '/v1/messages') { const c = cases[files[JSON.parse(body).messages[0].content[0].source.data]]; return send(200, { content: [{ type: 'text', text: JSON.stringify(c) }] }); }
    if (u.pathname === '/connections') return send(200, [{ tenantId: 'other', tenantName: 'My Real Company' }, { tenantId: 'demo', tenantName: 'Demo Company (Global)' }]);
    if (req.headers['xero-tenant-id'] !== 'demo') return send(403, { Detail: 'wrong company' });
    if (mode === 'down') return send(500, { Detail: 'down' });
    const what = u.pathname.split('/').pop();
    if (req.method === 'PUT') {
      if (mode === 'refuse') return send(400, { Message: 'A validation exception occurred' });
      const id = req.headers['idempotency-key']; if (seen.has(id)) return send(200, { Invoices: [seen.get(id)] });
      const b = JSON.parse(body).Invoices[0]; b.InvoiceID = String(900 + bills.length); b.Total = Math.round(b.LineItems.reduce((s, l) => s + l.LineAmount, 0) * 100) / 100; bills.push(b); seen.set(id, b);
      if (mode === 'lost') { mode = 'ok'; return req.socket.destroy(); }
      return send(200, { Invoices: [b] });
    }
    if (what === 'Contacts') return send(200, { Contacts: contacts });
    if (what === 'Accounts') return send(200, { Accounts: [{ Code: '453', Name: 'Office Expenses', Status: 'ACTIVE' }] });
    const no = ((u.searchParams.get('where') || '').match(/^Type=="ACCPAY" AND InvoiceNumber=="(.*)"$/) || [])[1];
    send(200, { Invoices: bills.filter(b => b.InvoiceNumber === no) });
  });
}).listen(+process.argv[2] || 5690, '127.0.0.1', () => console.log('mock ready'));
