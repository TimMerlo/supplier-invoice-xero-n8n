# Writes tests/cases.json and the fake invoices in sample/invoices/ (needs Google Chrome; macOS).
# Everything is invented. The supplier names are the ones in Xero's Demo Company (Global), so the demo company already knows them.
import json, copy, html, pathlib, subprocess, tempfile
root = pathlib.Path(__file__).resolve().parents[2]
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

BASE = {'supplier': 'ABC Furniture', 'invoice_no': 'AF-20418', 'invoice_date': '2026-12-14', 'due_date': '2027-01-13', 'currency': 'USD',
  'lines': [
    {'description': 'Steel shelving unit, 5 shelves', 'qty': 4, 'unit_price': 89.50, 'amount': 358.00},
    {'description': 'Packing tape, box of 36', 'qty': 3, 'unit_price': 42.00, 'amount': 126.00},
    {'description': 'Safety gloves, pair', 'qty': 25, 'unit_price': 6.40, 'amount': 160.00}],
  'subtotal': 644.00, 'tax': 51.52, 'total': 695.52}
def case(**kw):
    c = copy.deepcopy(BASE); c.update(kw); return c
LUMBER = [{'description': 'Pine board 2x4, 8 ft', 'qty': 60, 'unit_price': 5.25, 'amount': 315.00},
          {'description': 'Plywood sheet 4x8, 1/2 in', 'qty': 12, 'unit_price': 38.75, 'amount': 465.00}]
CASES = {
  '01_correct': case(),
  '02_duplicate': case(),
  '03_wrong_total': case(invoice_no='AF-20431', total=965.52),
  '04_missing_number': case(invoice_no=None),
  '05_unknown_supplier': case(supplier='Blue Heron Office Supply', invoice_no='BH-7702'),
  '06_photo': case(supplier='Bayside Wholesale', invoice_no='BW-3389', invoice_date='2026-12-16', due_date='2027-01-15',
                   lines=LUMBER, subtotal=780.00, tax=62.40, total=842.40),
  '07_rejected': case(invoice_no='AF-20455', invoice_date='2026-12-18', due_date='2027-01-17', lines=[
                   {'description': 'Cordless drill kit', 'qty': 2, 'unit_price': 149.00, 'amount': 298.00}], subtotal=298.00, tax=23.84, total=321.84),
}
def page(c, photo):
    e = lambda s: html.escape(str(s)); m = lambda v: f'{v:,.2f}'
    rows = ''.join(f"<tr><td>{e(l['description'])}</td><td class=r>{l['qty']}</td><td class=r>{m(l['unit_price'])}</td><td class=r>{m(l['amount'])}</td></tr>" for l in c['lines'])
    no = f"<div>Invoice number: <b>{e(c['invoice_no'])}</b></div>" if c['invoice_no'] else ''
    extra = '''body{background:linear-gradient(120deg,#6b4a2f,#94683f 45%,#5a3c25);height:1500px;overflow:hidden}
      .p{width:760px;height:1010px;margin:150px auto;padding:55px;background:linear-gradient(100deg,#f3efe4,#fffdf6 40%,#d9d3c4);transform:perspective(1800px) rotateX(9deg) rotateY(-7deg) rotate(3.5deg);box-shadow:18px 25px 45px #0009;filter:blur(.5px) contrast(.9)}''' if photo else ''
    return f'''<meta charset=utf-8><style>@page{{size:A4;margin:16mm}}*{{box-sizing:border-box}}body{{font:15px Arial;color:#222;margin:0}}h1{{font-size:30px;margin:0 0 4px}}
      .t{{display:flex;justify-content:space-between;margin-bottom:28px}}.t>div{{line-height:1.6}}table{{width:100%;border-collapse:collapse;margin:22px 0}}th{{text-align:left;background:#e8edf2}}td,th{{padding:9px;border-bottom:1px solid #bbb}}.r{{text-align:right}}
      .s{{margin-left:auto;width:270px;line-height:1.9}}.s div{{display:flex;justify-content:space-between}}.f{{margin-top:50px;color:#666;font-size:12px}}{extra}</style><div class=p>
      <div class=t><div><h1>{e(c['supplier'])}</h1>100 Example Street, Demo City, CA 90000</div><div><h1>INVOICE</h1>{no}<div>Invoice date: {c['invoice_date']}</div><div>Due date: {c['due_date']}</div></div></div>
      <div><b>Bill to</b><br>Demo Buyer Company<br>1 Sample Avenue, Demo City, CA 90000</div>
      <table><tr><th>Description<th class=r>Qty<th class=r>Unit price<th class=r>Amount</tr>{rows}</table>
      <div class=s><div><span>Subtotal</span><span>{m(c['subtotal'])}</span></div><div><span>Sales tax</span><span>{m(c['tax'])}</span></div><div><b>Total {c['currency']}</b><b>{m(c['total'])}</b></div></div>
      <div class=f>DEMO DOCUMENT - FAKE DATA</div></div>'''
(root / 'tests/cases.json').write_text(json.dumps(CASES, indent=2))
out = root / 'sample/invoices'
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
    base = [CHROME, '--headless=new', '--disable-gpu', '--no-first-run', f'--user-data-dir={t}/profile']
    for name, c in CASES.items():
        photo = name == '06_photo'
        src = pathlib.Path(t) / f'{name}.html'; src.write_text(page(c, photo))
        if photo:
            png = f'{t}/{name}.png'
            subprocess.run(base + ['--window-size=1100,1400', f'--screenshot={png}', src.as_uri()], check=True, capture_output=True, timeout=60)
            subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '55', png, '--out', str(out / f'{name}.jpg')], check=True, capture_output=True)
        else:
            subprocess.run(base + ['--no-pdf-header-footer', f"--print-to-pdf={out / (name + '.pdf')}", src.as_uri()], check=True, capture_output=True, timeout=60)
        print('made', name)
