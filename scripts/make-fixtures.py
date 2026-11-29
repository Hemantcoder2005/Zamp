"""Deterministic synthetic PDFs; no real supplier or payment data."""
from pathlib import Path
import pymupdf as fitz

OUT = Path(__file__).resolve().parents[1] / 'bruno' / 'fixtures'
OUT.mkdir(parents=True, exist_ok=True)
LINES = ['INVOICE', 'Vendor: Example Supplies Ltd', 'Invoice Number: INV-1001', 'Invoice Date: 2026-11-29', 'Currency: USD', 'Description: Office chairs', 'Quantity: 2', 'Unit price: 50.00', 'Total: USD 100.00']


def native(lines):
    pdf = fitz.open()
    p = pdf.new_page(width=595, height=842)
    for i, line in enumerate(lines):
        p.insert_text((60, 70 + i * 30), line, fontsize=14)
    return pdf


def save(pdf, name):
    pdf.save(OUT / name, deflate=True)
    pdf.close()


save(native(LINES), 'native-invoice.pdf')
save(native([x for x in LINES if not x.startswith('Invoice Number')]), 'missing-number.pdf')
save(native(['PURCHASE ORDER', 'Vendor: Example Supplies Ltd', 'PO Number: PO-1001', 'Date: 2026-11-29', 'Currency: USD', 'Total: USD 100.00']), 'purchase-order.pdf')
save(native(LINES + ['Grand Total: USD 110.00']), 'ambiguous-invoice.pdf')
source = native(LINES)
png = source[0].get_pixmap(dpi=110).tobytes('png')
(OUT / 'invoice-page.png').write_bytes(png)
scanned = fitz.open()
scanned.new_page(width=595, height=842).insert_image(fitz.Rect(0, 0, 595, 842), stream=png)
save(scanned, 'scanned-invoice.pdf')
mixed = native(LINES[:5])
table = native(['Scanned table', 'Office chairs  2 x 50.00', 'Total: USD 100.00'])
table_png = table[0].get_pixmap(dpi=110, clip=fitz.Rect(40, 40, 550, 180)).tobytes('png')
mixed[0].insert_image(fitz.Rect(50, 300, 550, 440), stream=table_png)
save(mixed, 'mixed-invoice.pdf')
# Two pages: native first, scanned second. With OCR unset/failing, second page is skipped.
combined = native(LINES)
combined.new_page(width=595, height=842).insert_image(fitz.Rect(0, 0, 595, 842), stream=png)
save(combined, 'skipped-page.pdf')
source.close()
table.close()
print(f'Created synthetic fixtures in {OUT}')
