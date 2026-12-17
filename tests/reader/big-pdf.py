"""Writes a PDF of 5,000 pages and about 95 MB, each page with text and a picture. Usage: big-pdf.py OUT"""
import os, sys

PAGES, ROWS = 5000, 70  # a picture 80 pixels wide and this high, three bytes a pixel
offsets = []
with open(sys.argv[1], "wb") as f:
    def obj(body):
        offsets.append(f.tell())
        f.write(b"%d 0 obj\n" % len(offsets) + body + b"\nendobj\n")
    f.write(b"%PDF-1.5\n")
    obj(b"<< /Type /Catalog /Pages 2 0 R >>")
    obj(b"<< /Type /Pages /Count %d /Kids [%s] >>" % (PAGES, b" ".join(b"%d 0 R" % (4 + 3 * i) for i in range(PAGES))))
    obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    for i in range(PAGES):
        lines = b"".join(b"(Page %d, line %d: cells turn light into sugar.) Tj 0 -14 Td " % (i + 1, k) for k in range(28))
        text = b"q 200 0 0 200 300 50 cm /I Do Q BT /F 10 Tf 50 750 Td " + lines + b"ET"
        obj(b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents %d 0 R /Resources << /Font << /F 3 0 R >> /XObject << /I %d 0 R >> >> >>" % (5 + 3 * i, 6 + 3 * i))
        obj(b"<< /Length %d >>\nstream\n" % len(text) + text + b"\nendstream")
        obj(b"<< /Type /XObject /Subtype /Image /Width 80 /Height %d /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length %d >>\nstream\n" % (ROWS, ROWS * 240) + os.urandom(ROWS * 240) + b"\nendstream")
    xref = f.tell()
    f.write(b"xref\n0 %d\n0000000000 65535 f \n" % (len(offsets) + 1) + b"".join(b"%010d 00000 n \n" % o for o in offsets))
    f.write(b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(offsets) + 1, xref))
