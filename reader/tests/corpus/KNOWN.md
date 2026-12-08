# Known differences from pdf.js (checked by hand)

- us-constitution.pdf page 1: the title page's spaced-out "U N U M / E P L U R I B U S" — pdf.js gives single
  letters, PDFium gives the words "UNUM" and "E PLURIBUS". PDFium is the better of the two.
- wiki-ar-photosynthesis.pdf (every page): pdf.js gives Arabic as presentation forms with letters reversed and words
  split; PDFium gives normal Arabic letters, mostly in the right order. Scored instead against the article's own
  text (`<file>.truth.txt`, fetched by fetch.sh): PDFium must find at least as much of it as pdf.js does.
- gen-docx-breaks.docx, gen-docx-code.docx: Word line breaks (`w:br`) — mammoth drops them and runs the lines
  together ("First linesecond line"); the reader keeps them as new lines. Same words otherwise.
