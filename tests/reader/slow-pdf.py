"""Writes a PDF of dense text, 1000 pages (the most allowed) unless a count is given: slow to read, small to send.
Usage: slow-pdf.py OUT [PAGES]"""
import sys, zlib

line = "Spaced practice beats cramming: you remember more, for longer, when you come back to it. "
text = "BT /F1 5 Tf 20 800 Td 6 TL " + " ".join(f"({line}) '" for _ in range(130)) + " ET"
stream = zlib.compress(text.encode())
pages = int(sys.argv[2]) if len(sys.argv) > 2 else 1000
objs = {1: b"<< /Type /Catalog /Pages 2 0 R >>",
        3: b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        4: b"<< /Length %d /Filter /FlateDecode >>\nstream\n" % len(stream) + stream + b"\nendstream"}
kids = []
for i in range(pages):
    n = 5 + i
    kids.append(b"%d 0 R" % n)
    objs[n] = b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 3 0 R >> >> /Contents 4 0 R >>"
objs[2] = b"<< /Type /Pages /Count %d /Kids [%s] >>" % (pages, b" ".join(kids))
out = bytearray(b"%PDF-1.4\n")
offsets = {}
for n in sorted(objs):
    offsets[n] = len(out)
    out += b"%d 0 obj\n" % n + objs[n] + b"\nendobj\n"
xref = len(out)
count = max(objs) + 1
out += b"xref\n0 %d\n0000000000 65535 f \n" % count
for n in range(1, count):
    out += b"%010d 00000 n \n" % offsets[n]
out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (count, xref)
open(sys.argv[1], "wb").write(out)
