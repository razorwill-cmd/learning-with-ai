#!/bin/sh
# Makes the corpus files that weren't downloaded (slides, a scanned page, an encrypted PDF, a 1001-page PDF and
# .docx files of every shape the reader must handle), into $1, in a throwaway container. Needs the downloaded
# irs-fw4.pdf already in $1 (see fetch.sh).
set -eu
dir=$(cd "${1:?usage: make-synthetic.sh DIR}" && pwd); here=$(cd "$(dirname "$0")" && pwd)
docker run --rm -v "$dir:/c" -v "$here/synthetic:/s:ro" debian:trixie-slim sh -c '
set -e
apt-get update -qq >/dev/null && apt-get install -y -qq --no-install-recommends pandoc libreoffice-impress libreoffice-writer qpdf img2pdf imagemagick fonts-dejavu fonts-noto-cjk >/dev/null 2>&1
cd /tmp
pandoc /s/slides.md -o slides.pptx && soffice --headless --convert-to pdf slides.pptx >/dev/null 2>&1 && cp slides.pdf /c/gen-slides.pdf
set -e; convert -size 1700x2200 xc:white -font DejaVu-Serif -pointsize 34 -fill black -annotate +120+200 "$(cat /s/scanned.txt)" -rotate 0.7 -attenuate 0.3 +noise Gaussian -depth 8 -type Grayscale scanned.png && img2pdf scanned.png -o /c/gen-scanned.pdf
qpdf --encrypt secret owner 256 -- /c/irs-fw4.pdf /c/gen-encrypted.pdf
convert -size 200x200 xc:white -depth 8 -type Grayscale blank.png && img2pdf blank.png -o blank.pdf && qpdf --empty --pages $(for i in $(seq 1001); do printf "blank.pdf 1 "; done) -- /c/gen-pages-1001.pdf
for m in /s/docx-*.md; do n=$(basename "$m" .md); pandoc "$m" -o "/c/gen-$n.docx"; done
pandoc /s/docx-lists.md -o w.odt && soffice --headless --convert-to docx w.odt >/dev/null 2>&1 && cp w.docx /c/gen-docx-libreoffice.docx
chown -R '"$(id -u):$(id -g)"' /c'
