# Text-quality corpus

Fetched by `fetch.sh` (not committed), then `make-synthetic.sh` adds generated files and `make-expected.sh` records
what today's readers (unpdf 2.1.0 = pdf.js, mammoth 1.13.0) extract, which `tests/quality.rs` compares against.

| file | source | licence | why |
|---|---|---|---|
| irs-fw4.pdf | https://www.irs.gov/pub/irs-pdf/fw4.pdf | US government, public domain | a form |
| irs-p17.pdf | https://www.irs.gov/pub/irs-pdf/p17.pdf | public domain | long (timing) |
| irs-p334.pdf | https://www.irs.gov/pub/irs-pdf/p334.pdf | public domain | long, tables |
| nist-sp800-63b.pdf | https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-63b.pdf | public domain | a standard |
| nist-fips197.pdf | https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.197-upd1.pdf | public domain | maths, tables |
| us-constitution.pdf | https://www.govinfo.gov/content/pkg/CDOC-110hdoc50/pdf/CDOC-110hdoc50.pdf | public domain | old layout |
| cdc-mmwr-7201.pdf | https://www.cdc.gov/mmwr/volumes/72/wr/pdfs/mm7201-H.pdf | public domain | two columns |
| wiki-en-photosynthesis.pdf | https://en.wikipedia.org/api/rest_v1/page/pdf/Photosynthesis | CC BY-SA 4.0 | English |
| wiki-ja-photosynthesis.pdf | https://ja.wikipedia.org/api/rest_v1/page/pdf/%E5%85%89%E5%90%88%E6%88%90 | CC BY-SA 4.0 | Japanese |
| wiki-ru-photosynthesis.pdf | https://ru.wikipedia.org/api/rest_v1/page/pdf/%D0%A4%D0%BE%D1%82%D0%BE%D1%81%D0%B8%D0%BD%D1%82%D0%B5%D0%B7 | CC BY-SA 4.0 | Russian |
| wiki-ar-photosynthesis.pdf | https://ar.wikipedia.org/api/rest_v1/page/pdf/%D8%AA%D8%B1%D9%83%D9%8A%D8%A8_%D8%B6%D9%88%D8%A6%D9%8A | CC BY-SA 4.0 | Arabic (right to left) |
| wiki-zh-photosynthesis.pdf | https://zh.wikipedia.org/api/rest_v1/page/pdf/%E5%85%89%E5%90%88%E4%BD%9C%E7%94%A8 | CC BY-SA 4.0 | Chinese |
| arxiv-1706.03762.pdf | https://arxiv.org/pdf/1706.03762 | arXiv licence (fetch only) | two-column paper |

Local, when the system has them: CUPS test forms (English, Russian; Apache-2.0) and the shared-mime-info spec.
Generated (`make-synthetic.sh`): slides, a scanned page (no text), an encrypted PDF, a 1001-page PDF, and 11 .docx files.
